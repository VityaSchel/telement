/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type StickerSuggestionsViewModel as StickerSuggestionsViewModelInterface,
    type StickerSuggestionsViewSnapshot,
} from "@element-hq/web-shared-components";
import type { MatrixClient, Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import SettingsStore from "../../../settings/SettingsStore";
import { type TimelineRenderingType } from "../../../contexts/RoomContext";
import { type ComposerMessage, emojiOfMessage } from "../../../telement/stickers/messageEmoji";
import { ImagePackStore, ImagePackStoreEvent } from "../../../telement/stickers/ImagePackStore";
import { normalizeEmoji, readStickerEmoji, stickerMatchesEmoji } from "../../../telement/stickers/stickerEmoji";
import { sendSticker } from "../../../telement/stickers/sendSticker";
import { type StickerEntry, stickerEntry } from "../../../telement/stickers/stickerCollections";
import { animationMode, watchAnimationMode } from "../../../telement/media/animationMode";
import { getComposerReply } from "../../../telement/composer/composerReplies";
import { packsInStripOrder, stickerItem } from "./stickerItem";

export interface StickerSuggestionsViewModelProps {
    client: MatrixClient;
    /** The room the composer writes in, where stickers go. */
    room: Room;
    /** The thread the composer writes in, if any. */
    threadId?: string | null;
    /** Where the composer is, whose reply preview goes once a sticker is sent. */
    timelineRenderingType: TimelineRenderingType;
    /** Clears the composer, as the sticker sent takes the place of the emoji typed for it. */
    onSent: () => void;
}

/** What tells one message from another, so that the panel comes back when the message changes after Escape. */
function messageKey(message: ComposerMessage | null): string {
    if (!message) return "";
    if (message.kind === "html") return `html:${message.html}`;
    return `parts:${JSON.stringify(message.parts.map(({ type, text }) => [type, text]))}`;
}

/**
 * View model of the stickers suggested above the composer, as in Telegram: while the message is emoji alone and the
 * "Suggest stickers by emoji" setting is on, the user's stickers carrying them: favorites, recent stickers, this room's
 * packs and their own, each sticker once, those carrying more of the emoji first. Escape hides them until the message
 * changes. A sticker sent goes where the composer would send the message, as a reply to the message it replies to,
 * and takes the message's place.
 */
export class StickerSuggestionsViewModel
    extends BaseViewModel<StickerSuggestionsViewSnapshot, StickerSuggestionsViewModelProps>
    implements StickerSuggestionsViewModelInterface
{
    private readonly store: ImagePackStore;
    private message: ComposerMessage | null = null;
    private lastMessageKey = "";
    private dismissed = false;
    private entries = new Map<string, StickerEntry>();

    public constructor(props: StickerSuggestionsViewModelProps) {
        super(props, { stickers: [], selectedId: null, animation: animationMode("Stickers.loopAnimated") });
        this.store = ImagePackStore.of(props.client);

        this.disposables.trackListener(this.store, ImagePackStoreEvent.Update, this.update);
        this.disposables.track(
            watchAnimationMode("Stickers.loopAnimated", () =>
                this.snapshot.merge({ animation: animationMode("Stickers.loopAnimated") }),
            ),
        );
        const settingWatcher = SettingsStore.watchSetting("Stickers.suggestByEmoji", null, this.update);
        this.disposables.track(() => SettingsStore.unwatchSetting(settingWatcher));
    }

    /**
     * Tells what the composer holds now, or nothing when it holds more than a message, such as a voice message being
     * recorded.
     */
    public setMessage = (message: ComposerMessage | null): void => {
        const key = messageKey(message);
        if (key === this.lastMessageKey) return;
        this.message = message;
        this.lastMessageKey = key;
        this.dismissed = false;
        this.snapshot.merge({ selectedId: null });
        this.update();
    };

    private update = (): void => {
        const emoji =
            !this.dismissed && SettingsStore.getValue("Stickers.suggestByEmoji") ? emojiOfMessage(this.message) : null;
        // The packs are read only for a message of emoji, not on every key typed
        this.entries = new Map(emoji ? this.findStickers(emoji).map((entry) => [entry.url, entry]) : []);
        const { selectedId } = this.snapshot.current;
        this.snapshot.merge({
            stickers: [...this.entries].map(([url, entry]) => stickerItem(this.props.client, url, entry)),
            selectedId: selectedId !== null && this.entries.has(selectedId) ? selectedId : null,
        });
    };

    /**
     * The stickers carrying any of the emoji, in the order of the Stickers tab (favorites, recent, this room's packs,
     * then the user's), each once, and those carrying more of the different emoji first.
     */
    private findStickers(emoji: string[]): StickerEntry[] {
        const wanted = [...new Set(emoji.map(normalizeEmoji))];
        const candidates = [
            ...this.store.getFavoriteStickers(),
            ...this.store.getRecentStickers(),
            ...packsInStripOrder(this.store.getStickerPacks(this.props.room.roomId)).flatMap((pack) =>
                pack.stickers.map((image) => stickerEntry(image, pack)),
            ),
        ];
        const seen = new Set<string>();
        const matches: Array<{ entry: StickerEntry; score: number }> = [];
        for (const entry of candidates) {
            if (seen.has(entry.url)) continue;
            seen.add(entry.url);
            const stickerEmoji = readStickerEmoji({ body: entry.body, info: entry.info });
            const score = wanted.filter((candidate) => stickerMatchesEmoji(stickerEmoji, candidate)).length;
            if (score > 0) matches.push({ entry, score });
        }
        return matches.sort((a, b) => b.score - a.score).map(({ entry }) => entry);
    }

    public select = (stickerId: string | null): void => {
        if (stickerId !== null && !this.entries.has(stickerId)) return;
        this.snapshot.merge({ selectedId: stickerId });
    };

    public send = (stickerId: string): void => {
        const entry = this.entries.get(stickerId);
        if (!entry) return;
        const { room, threadId, timelineRenderingType } = this.props;
        sendSticker(room, entry, {
            threadId,
            replyTo: getComposerReply(room.roomId, threadId),
            context: timelineRenderingType,
        }).catch((e) => logger.error("Failed to send a suggested sticker", e));
        this.props.onSent();
    };

    public dismiss = (): void => {
        this.dismissed = true;
        this.update();
    };
}
