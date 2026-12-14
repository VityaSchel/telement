/*
Copyright 2024 New Vector Ltd.
Copyright 2015-2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, createRef, type ReactNode, useEffect } from "react";
import classNames from "classnames";
import {
    type IEventRelation,
    type MatrixEvent,
    type Room,
    type RoomMember,
    EventType,
    THREAD_RELATION_TYPE,
} from "matrix-js-sdk/src/matrix";
import { Tooltip } from "@vector-im/compound-web";
import { logger } from "matrix-js-sdk/src/logger";
import { SendSolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { type StickerSuggestionsHandle, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import dis from "../../../dispatcher/dispatcher";
import { type ActionPayload } from "../../../dispatcher/payloads";
import { makeRoomPermalink, type RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import SettingsStore from "../../../settings/SettingsStore";
import { aboveLeftOf, ChevronFace, type MenuProps } from "../../structures/ContextMenu";
import ReplyPreview from "./ReplyPreview";
import { UserIdentityWarning } from "./UserIdentityWarning";
import { UPDATE_EVENT } from "../../../stores/AsyncStore";
import VoiceRecordComposerTile from "./VoiceRecordComposerTile";
import { VoiceRecordingStore } from "../../../stores/VoiceRecordingStore";
import { RecordingState } from "../../../audio/VoiceRecording";
import type ResizeNotifier from "../../../utils/ResizeNotifier";
import SendMessageComposer, { type SendMessageComposer as SendMessageComposerClass } from "./SendMessageComposer";
import { type ComposerInsertPayload } from "../../../dispatcher/payloads/ComposerInsertPayload";
import { Action } from "../../../dispatcher/actions";
import type EditorModel from "../../../editor/model";
import RoomContext from "../../../contexts/RoomContext";
import { type SettingUpdatedPayload } from "../../../dispatcher/payloads/SettingUpdatedPayload";
import AccessibleButton, { type ButtonEvent } from "../elements/AccessibleButton";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";
import { type VoiceMessageRecording } from "../../../audio/VoiceMessageRecording";
import { SendWysiwygComposer, sendMessage, getConversionFunctions } from "./wysiwyg_composer/";
import {
    type MatrixClientProps,
    withMatrixClientHOC,
    useMatrixClientContext,
} from "../../../contexts/MatrixClientContext";
import { UIFeature } from "../../../settings/UIFeature";
import { formatTimeLeft } from "../../../DateUtils";
import RoomReplacedSvg from "../../../../res/img/room_replaced.svg";
import { MessageComposerUrlPreviewWrapper } from "./MessageComposerUrlPreview";
import { MessageComposerUrlPreviewViewModel } from "../../../viewmodels/composer/MessageComposerUrlPreviewViewModel";
import { useScopedRoomContext } from "../../../contexts/ScopedRoomContext";
import PlatformPeg from "../../../PlatformPeg";
import { ModuleApi } from "../../../modules/Api";
import { AttachButton } from "../../../telement/composer/AttachButton";
import { TelegramComposerActions } from "../../../telement/composer/TelegramComposerActions";
import { RecordButton, RecordingRow } from "../../../telement/composer/ComposerRecorder";
import { ComposerRecorderViewModel } from "../../../viewmodels/telement/composer/ComposerRecorderViewModel";
import { notifyDraftChanged } from "../../../telement/room-list/roomDrafts";
import { setComposerReply } from "../../../telement/composer/composerReplies";
import { StickerSuggestions } from "../../../telement/composer/StickerSuggestions";
import { type ComposerMessage } from "../../../telement/stickers/messageEmoji";
import { SWITCH_RECORD_MODE } from "../../../telement/composer/switchRecordMode";

// The prefix used when persisting editor drafts to localstorage.
export const WYSIWYG_EDITOR_STATE_STORAGE_PREFIX = "mx_wysiwyg_state_";

interface ISendButtonProps {
    onClick: (ev: ButtonEvent) => void;
    title?: string; // defaults to something generic
}

function SendButton(props: ISendButtonProps): JSX.Element {
    return (
        <AccessibleButton
            className="mx_MessageComposer_button mx_MessageComposer_sendMessage"
            onClick={props.onClick}
            title={props.title ?? _t("composer|send_button_title")}
            data-testid="sendmessagebtn"
        >
            <SendSolidIcon />
        </AccessibleButton>
    );
}

interface IProps extends MatrixClientProps {
    room: Room;
    resizeNotifier: ResizeNotifier;
    permalinkCreator?: RoomPermalinkCreator;
    replyToEvent?: MatrixEvent;
    relation?: IEventRelation;
    compact?: boolean;
    urlPreviewVm: MessageComposerUrlPreviewViewModel;
}

interface IState {
    composerContent: string;
    isComposerEmpty: boolean;
    haveRecording: boolean;
    recordingTimeLeftSeconds?: number;
    me?: RoomMember;
    showPollsButton: boolean;
    isWysiwygLabEnabled: boolean;
    isRichTextEnabled: boolean;
    initialComposerContent: string;
    /** Telement: what the composer holds, for the stickers suggested while it is emoji alone. */
    stickerMessage: ComposerMessage | null;
    /** Telement: records voice and video messages from the record button. */
    recorderVm?: ComposerRecorderViewModel;
    /** Telement: whether a voice or video message is being recorded, which replaces the composer's row. */
    recording: boolean;
}

type WysiwygComposerState = {
    content: string;
    isRichText: boolean;
    replyEventId?: string;
};

/** Telement: the thread a composer with this relation writes in, if any. */
function threadIdOf(relation?: IEventRelation): string | null {
    return relation?.rel_type === THREAD_RELATION_TYPE.name ? (relation.event_id ?? null) : null;
}

export class MessageComposer extends React.Component<IProps, IState> {
    private dispatcherRef?: string;
    private messageComposerInput = createRef<SendMessageComposerClass>();
    private voiceRecordingButton = createRef<VoiceRecordComposerTile>();
    private ref = createRef<HTMLDivElement>();
    private stickerSuggestions = createRef<StickerSuggestionsHandle>();

    private _voiceRecording?: VoiceMessageRecording;
    private unsubscribeRecorder?: () => void;

    public static contextType = RoomContext;
    declare public context: React.ContextType<typeof RoomContext>;

    public static defaultProps = {
        compact: false,
    };

    public constructor(props: IProps) {
        super(props);

        const isWysiwygLabEnabled = SettingsStore.getValue("feature_wysiwyg_composer");
        let isRichTextEnabled = true;
        let initialComposerContent = "";
        if (isWysiwygLabEnabled) {
            const wysiwygState = this.restoreWysiwygEditorState();
            if (wysiwygState) {
                isRichTextEnabled = wysiwygState.isRichText;
                initialComposerContent = wysiwygState.content;
            }
        }

        this.state = {
            isComposerEmpty: initialComposerContent?.length === 0,
            composerContent: initialComposerContent,
            haveRecording: false,
            recordingTimeLeftSeconds: undefined, // when set to a number, shows a toast
            showPollsButton: SettingsStore.getValue("MessageComposerInput.showPollsButton"),
            isWysiwygLabEnabled: isWysiwygLabEnabled,
            isRichTextEnabled: isRichTextEnabled,
            initialComposerContent: initialComposerContent,
            stickerMessage: isWysiwygLabEnabled ? { kind: "html", html: initialComposerContent } : null,
            recording: false,
        };
    }

    private get editorStateKey(): string {
        let key = WYSIWYG_EDITOR_STATE_STORAGE_PREFIX + this.props.room.roomId;
        if (this.props.relation?.rel_type === THREAD_RELATION_TYPE.name) {
            key += `_${this.props.relation.event_id}`;
        }
        return key;
    }

    private restoreWysiwygEditorState(): WysiwygComposerState | undefined {
        const json = localStorage.getItem(this.editorStateKey);
        if (json) {
            try {
                const state: WysiwygComposerState = JSON.parse(json);
                return state;
            } catch (e) {
                logger.error(e);
            }
        }
        return undefined;
    }

    private saveWysiwygEditorState = (): void => {
        if (this.shouldSaveWysiwygEditorState()) {
            const { isRichTextEnabled, composerContent } = this.state;
            const replyEventId = this.props.replyToEvent ? this.props.replyToEvent.getId() : undefined;
            const item: WysiwygComposerState = {
                content: composerContent,
                isRichText: isRichTextEnabled,
                replyEventId: replyEventId,
            };
            localStorage.setItem(this.editorStateKey, JSON.stringify(item));
            notifyDraftChanged(this.props.room.roomId);
        } else {
            this.clearStoredEditorState();
        }
    };

    // should save state when wysiwyg is enabled and has contents or reply is open
    private shouldSaveWysiwygEditorState = (): boolean => {
        const { isWysiwygLabEnabled, isComposerEmpty } = this.state;
        return isWysiwygLabEnabled && (!isComposerEmpty || !!this.props.replyToEvent);
    };

    private clearStoredEditorState(): void {
        localStorage.removeItem(this.editorStateKey);
        notifyDraftChanged(this.props.room.roomId);
    }

    private get voiceRecording(): VoiceMessageRecording | undefined {
        return this._voiceRecording;
    }

    private set voiceRecording(rec: VoiceMessageRecording | undefined) {
        if (this._voiceRecording) {
            this._voiceRecording.off(RecordingState.Started, this.onRecordingStarted);
            this._voiceRecording.off(RecordingState.EndingSoon, this.onRecordingEndingSoon);
        }

        this._voiceRecording = rec;

        if (rec) {
            // Delay saying we have a recording until it is started, as we might not yet
            // have A/V permissions
            rec.on(RecordingState.Started, this.onRecordingStarted);

            // We show a little heads up that the recording is about to automatically end soon. The 3s
            // display time is completely arbitrary.
            rec.on(RecordingState.EndingSoon, this.onRecordingEndingSoon);
        }
    }

    /** Telement: whether the record button takes the send slot: while the field is empty, unless it is too narrow. */
    private get showsRecordButton(): boolean {
        const canSendMessages = this.context.canSendMessages && !this.context.tombstone;
        const hasSomethingToSend = !this.state.isComposerEmpty || this.state.haveRecording;
        return canSendMessages && !hasSomethingToSend && !this.context.narrow;
    }

    /** Telement: the thread this composer writes in, if any. */
    private get threadId(): string | null {
        return threadIdOf(this.props.relation);
    }

    public componentDidMount(): void {
        VoiceRecordingStore.instance.on(UPDATE_EVENT, this.onVoiceStoreUpdate);
        // Telement: what is sent here from elsewhere, such as a sticker from a pack's preview, replies as this would
        setComposerReply(this.props.room.roomId, this.threadId, this.props.replyToEvent);

        window.addEventListener("beforeunload", this.saveWysiwygEditorState);
        if (this.state.isWysiwygLabEnabled) {
            const wysiwygState = this.restoreWysiwygEditorState();
            if (wysiwygState?.replyEventId) {
                dis.dispatch({
                    action: "reply_to_event",
                    event: this.props.room.findEventById(wysiwygState.replyEventId),
                    context: this.context.timelineRenderingType,
                });
            }
        }

        SettingsStore.monitorSetting("MessageComposerInput.showPollsButton", null);
        SettingsStore.monitorSetting("feature_wysiwyg_composer", null);

        this.dispatcherRef = dis.register(this.onAction);
        this.waitForOwnMember();
        this.updateRecordingState(); // grab any cached recordings

        // Telement: the record button's view model lives as long as the composer, as a recording outlives the button
        const recorderVm = new ComposerRecorderViewModel({
            client: this.props.mxClient,
            room: this.props.room,
            relation: this.props.relation,
            replyToEvent: this.props.replyToEvent,
            timelineRenderingType: this.context.timelineRenderingType,
            sendVoiceRecording: async () => this.voiceRecordingButton.current?.send(),
        });
        this.unsubscribeRecorder = recorderVm.subscribe(() => {
            const recording = recorderVm.getSnapshot().recording;
            if (recording !== this.state.recording) this.setState({ recording });
        });
        this.setState({ recorderVm });
    }

    private onAction = (payload: ActionPayload): void => {
        switch (payload.action) {
            case "reply_to_event":
                if (payload.context === this.context.timelineRenderingType) {
                    // add a timeout for the reply preview to be rendered, so
                    // that the ScrollPanel listening to the resizeNotifier can
                    // correctly measure it's new height and scroll down to keep
                    // at the bottom if it already is
                    window.setTimeout(() => {
                        this.props.resizeNotifier.notifyTimelineHeightChanged();
                    }, 100);
                }
                break;

            // Telement: the room's shortcut switches the record button between voice and video, while it shows
            case SWITCH_RECORD_MODE:
                if (payload.context === this.context.timelineRenderingType && this.showsRecordButton) {
                    this.state.recorderVm?.onSwitchShortcut();
                }
                break;

            case Action.SettingUpdated: {
                const settingUpdatedPayload = payload as SettingUpdatedPayload;
                switch (settingUpdatedPayload.settingName) {
                    case "MessageComposerInput.showPollsButton": {
                        const showPollsButton = SettingsStore.getValue("MessageComposerInput.showPollsButton");
                        if (this.state.showPollsButton !== showPollsButton) {
                            this.setState({ showPollsButton });
                        }
                        break;
                    }
                    case "feature_wysiwyg_composer": {
                        if (this.state.isWysiwygLabEnabled !== settingUpdatedPayload.newValue) {
                            this.setState({ isWysiwygLabEnabled: Boolean(settingUpdatedPayload.newValue) });
                        }
                        break;
                    }
                }
            }
        }
    };

    private waitForOwnMember(): void {
        // If we have the member already, do that
        const me = this.props.room.getMember(MatrixClientPeg.safeGet().getUserId()!);
        if (me) {
            this.setState({ me });
            return;
        }
        // Otherwise, wait for member loading to finish and then update the member for the avatar.
        // The members should already be loading, and loadMembersIfNeeded
        // will return the promise for the existing operation
        void this.props.room.loadMembersIfNeeded().then(() => {
            const me = this.props.room.getMember(MatrixClientPeg.safeGet().getSafeUserId()) ?? undefined;
            this.setState({ me });
        });
    }

    public componentDidUpdate(prevProps: Readonly<IProps>): void {
        const prevThreadId = threadIdOf(prevProps.relation);
        if (prevProps.room.roomId !== this.props.room.roomId || prevThreadId !== this.threadId) {
            setComposerReply(prevProps.room.roomId, prevThreadId);
        }
        setComposerReply(this.props.room.roomId, this.threadId, this.props.replyToEvent);
        this.state.recorderVm?.setProps({
            room: this.props.room,
            relation: this.props.relation,
            replyToEvent: this.props.replyToEvent,
            timelineRenderingType: this.context.timelineRenderingType,
        });
    }

    public componentWillUnmount(): void {
        VoiceRecordingStore.instance.off(UPDATE_EVENT, this.onVoiceStoreUpdate);
        setComposerReply(this.props.room.roomId, this.threadId);
        dis.unregister(this.dispatcherRef);

        window.removeEventListener("beforeunload", this.saveWysiwygEditorState);
        this.saveWysiwygEditorState();
        this.unsubscribeRecorder?.();
        this.state.recorderVm?.dispose();
        // clean up our listeners by setting our cached recording to falsy (see internal setter)
        this.voiceRecording = undefined;
    }

    private onTombstoneClick = (ev: ButtonEvent): void => {
        ev.preventDefault();

        const replacementRoomId = this.context.tombstone?.getContent()["replacement_room"];
        const replacementRoom = MatrixClientPeg.safeGet().getRoom(replacementRoomId);
        let createEventId: string | undefined;
        if (replacementRoom) {
            const createEvent = replacementRoom.currentState.getStateEvents(EventType.RoomCreate, "");
            if (createEvent?.getId()) createEventId = createEvent.getId();
        }

        const sender = this.context.tombstone?.getSender();
        const viaServers = sender ? [sender.split(":").slice(1).join(":")] : undefined;

        dis.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            highlighted: true,
            event_id: createEventId,
            room_id: replacementRoomId,
            auto_join: true,
            // Try to join via the server that sent the event. This converts @something:example.org
            // into a server domain by splitting on colons and ignoring the first entry ("@something").
            via_servers: viaServers,
        });
    };

    private addEmoji = (emoji: string): boolean => {
        dis.dispatch<ComposerInsertPayload>({
            action: Action.ComposerInsert,
            text: emoji,
            timelineRenderingType: this.context.timelineRenderingType,
        });
        return true;
    };

    private sendMessage = async (): Promise<void> => {
        // snapshot need to be captured before the composer is cleared
        // otherwise the send message function will think there are no URLs in
        // message and will not attach URL bundles
        const urlPreviewSnapshot = this.props.urlPreviewVm.getSnapshotForSending();
        this.props.urlPreviewVm.updateWithText({ content: "", debounced: false });
        if (this.state.haveRecording && this.voiceRecordingButton.current) {
            // There shouldn't be any text message to send when a voice recording is active, so
            // just send out the voice recording.
            await this.voiceRecordingButton.current?.send();
            return;
        }

        void this.messageComposerInput.current?.sendMessage({ urlPreviewSnapshot });

        if (this.state.isWysiwygLabEnabled) {
            const { relation, replyToEvent } = this.props;
            const composerContent = this.state.composerContent;
            this.setState({ composerContent: "", initialComposerContent: "" });
            dis.dispatch({
                action: Action.ClearAndFocusSendMessageComposer,
                timelineRenderingType: this.context.timelineRenderingType,
            });
            await sendMessage(composerContent, this.state.isRichTextEnabled, {
                mxClient: this.props.mxClient,
                roomContext: this.context,
                relation,
                replyToEvent,
                urlPreviewSnapshot,
            });
        }
    };

    private onChange = (model: EditorModel): void => {
        this.props.urlPreviewVm.updateWithText({
            content: model.contentPlainText,
            debounced: true,
        });
        this.setState({
            isComposerEmpty: model.isEmpty,
            stickerMessage: { kind: "parts", parts: model.parts.map(({ type, text }) => ({ type, text })) },
        });
    };

    private onWysiwygChange = (content: string): void => {
        this.props.urlPreviewVm.updateWithText({ content, debounced: true });
        this.setState({
            composerContent: content,
            isComposerEmpty: content?.length === 0,
            stickerMessage: { kind: "html", html: content },
        });
    };

    // Telement: a sticker sent from the suggestions takes the place of the emoji typed for it
    private clearComposer = (): void => {
        if (this.state.isWysiwygLabEnabled) this.setState({ composerContent: "", initialComposerContent: "" });
        dis.dispatch({
            action: Action.ClearAndFocusSendMessageComposer,
            timelineRenderingType: this.context.timelineRenderingType,
        });
    };

    // Telement: while stickers are suggested, the arrow keys, Enter and Escape typed in the text field are theirs first.
    // Element's autocomplete keeps its keys: it opens for text such as ":" or "@", which suggests no stickers anyway.
    private onKeyDownCapture = (event: React.KeyboardEvent): void => {
        const field = event.target instanceof Element ? event.target.closest("[contenteditable='true']") : null;
        if (!field || !this.ref.current?.contains(field) || this.ref.current.querySelector(".mx_Autocomplete")) return;
        if (this.stickerSuggestions.current?.handleKeyDown(event.nativeEvent)) {
            event.preventDefault();
            event.stopPropagation();
        }
    };

    private onRichTextToggle = async (): Promise<void> => {
        const { richToPlain, plainToRich } = await getConversionFunctions();

        const { isRichTextEnabled, composerContent } = this.state;
        const convertedContent = isRichTextEnabled
            ? await richToPlain(composerContent, false)
            : await plainToRich(composerContent, false);

        this.setState({
            isRichTextEnabled: !isRichTextEnabled,
            composerContent: convertedContent,
            initialComposerContent: convertedContent,
        });
    };

    private onVoiceStoreUpdate = (): void => {
        this.updateRecordingState();
    };

    private updateRecordingState(): void {
        const voiceRecordingId = VoiceRecordingStore.getVoiceRecordingId(this.props.room, this.props.relation);
        this.voiceRecording = VoiceRecordingStore.instance.getActiveRecording(voiceRecordingId);
        if (this.voiceRecording) {
            // If the recording has already started, it's probably a cached one.
            if (this.voiceRecording.hasRecording && !this.voiceRecording.isRecording) {
                this.setState({ haveRecording: true });
            }

            // Note: Listeners for recording states are set by the `this.voiceRecording` setter.
        } else {
            this.setState({ haveRecording: false });
        }
    }

    private onRecordingStarted = (): void => {
        // update the recording instance, just in case
        const voiceRecordingId = VoiceRecordingStore.getVoiceRecordingId(this.props.room, this.props.relation);
        this.voiceRecording = VoiceRecordingStore.instance.getActiveRecording(voiceRecordingId);
        this.setState({
            haveRecording: !!this.voiceRecording,
        });
    };

    private onRecordingEndingSoon = ({ secondsLeft }: { secondsLeft: number }): void => {
        this.setState({ recordingTimeLeftSeconds: secondsLeft });
        window.setTimeout(() => this.setState({ recordingTimeLeftSeconds: undefined }), 3000);
    };

    private getMenuPosition(): MenuProps | undefined {
        if (this.ref.current) {
            const hasFormattingButtons = this.state.isWysiwygLabEnabled && this.state.isRichTextEnabled;
            const contentRect = this.ref.current.getBoundingClientRect();
            // Here we need to remove the all the extra space above the editor
            // Instead of doing a querySelector or pass a ref to find the compute the height formatting buttons
            // We are using an arbitrary value, the formatting buttons height doesn't change during the lifecycle of the component
            // It's easier to just use a constant here instead of an over-engineering way to find the height
            const heightToRemove = hasFormattingButtons ? 36 : 0;
            const fixedRect = new DOMRect(
                contentRect.x,
                contentRect.y + heightToRemove,
                contentRect.width,
                contentRect.height - heightToRemove,
            );
            // Telement: the composer's menus open 8px above it, as the autocomplete does
            return aboveLeftOf(fixedRect, ChevronFace.None, 8);
        }
    }

    public render(): React.ReactNode {
        const controls: ReactNode[] = [];
        const menuPosition = this.getMenuPosition();

        const canSendMessages = this.context.canSendMessages && !this.context.tombstone;
        // One placeholder for every state, as in Telegram: the room header shows whether the room is encrypted
        const placeholder = _t("telement|composer|placeholder");
        let composer: ReactNode;
        if (canSendMessages) {
            if (this.state.isWysiwygLabEnabled && menuPosition) {
                composer = (
                    <SendWysiwygComposer
                        key="controls_input"
                        disabled={this.state.haveRecording}
                        onChange={this.onWysiwygChange}
                        onSend={this.sendMessage}
                        isRichTextEnabled={this.state.isRichTextEnabled}
                        initialContent={this.state.initialComposerContent}
                        placeholder={placeholder}
                        eventRelation={this.props.relation}
                    />
                );
            } else {
                composer = (
                    <SendMessageComposer
                        ref={this.messageComposerInput}
                        key="controls_input"
                        room={this.props.room}
                        placeholder={placeholder}
                        relation={this.props.relation}
                        replyToEvent={this.props.replyToEvent}
                        onChange={this.onChange}
                        disabled={this.state.haveRecording}
                        urlPreviewVm={this.props.urlPreviewVm}
                    />
                );
            }

            const isTooltipOpen = Boolean(this.state.recordingTimeLeftSeconds);
            const secondsLeft = this.state.recordingTimeLeftSeconds
                ? Math.round(this.state.recordingTimeLeftSeconds)
                : 0;
            controls.push(
                <Tooltip open={isTooltipOpen} description={formatTimeLeft(secondsLeft)} placement="bottom">
                    <VoiceRecordComposerTile
                        key="controls_voice_record"
                        ref={this.voiceRecordingButton}
                        room={this.props.room}
                        relation={this.props.relation}
                        replyToEvent={this.props.replyToEvent}
                    />
                </Tooltip>,
            );
        } else if (this.context.tombstone) {
            const replacementRoomId = this.context.tombstone.getContent()["replacement_room"];

            const continuesLink = replacementRoomId ? (
                <a
                    href={makeRoomPermalink(MatrixClientPeg.safeGet(), replacementRoomId)}
                    className="mx_MessageComposer_roomReplaced_link"
                    onClick={this.onTombstoneClick}
                >
                    {_t("composer|room_upgraded_link")}
                </a>
            ) : (
                ""
            );

            controls.push(
                <div className="mx_MessageComposer_replaced_wrapper" key="room_replaced">
                    <div className="mx_MessageComposer_replaced_valign">
                        <img
                            aria-hidden
                            alt=""
                            className="mx_MessageComposer_roomReplaced_icon"
                            src={RoomReplacedSvg}
                        />
                        <span className="mx_MessageComposer_roomReplaced_header">
                            {_t("composer|room_upgraded_notice")}
                        </span>
                        <br />
                        {continuesLink}
                    </div>
                </div>,
            );
        } else {
            controls.push(
                <div key="controls_error" className="mx_MessageComposer_noperm_error">
                    {_t("composer|no_perms_notice")}
                </div>,
            );
        }

        const hasSomethingToSend = !this.state.isComposerEmpty || this.state.haveRecording;
        const recorderVm = this.state.recorderVm;
        let sendSlot: ReactNode;
        if (recorderVm && this.state.recording) {
            // Telement: the record button stays while it records, as it holds the pointer
            sendSlot = <RecordButton vm={recorderVm} />;
        } else if (canSendMessages && hasSomethingToSend) {
            sendSlot = (
                <SendButton
                    key="controls_send"
                    onClick={this.sendMessage}
                    title={this.state.haveRecording ? _t("composer|send_button_voice_message") : undefined}
                />
            );
        } else if (this.showsRecordButton && recorderVm) {
            // Element leaves voice messages out of narrow composers, where its recording controls don't fit
            sendSlot = <RecordButton vm={recorderVm} />;
        }

        const classes = classNames({
            "mx_MessageComposer": true,
            "mx_MessageComposer--compact": this.props.compact,
            "mx_MessageComposer_wysiwyg": this.state.isWysiwygLabEnabled,
        });

        return (
            <div
                className={classes}
                ref={this.ref}
                role="region"
                aria-label={_t("a11y|message_composer")}
                onKeyDownCapture={this.onKeyDownCapture}
            >
                <div className="mx_MessageComposer_wrapper">
                    {canSendMessages && (
                        <StickerSuggestions
                            key={`${this.props.room.roomId} ${this.threadId}`}
                            ref={this.stickerSuggestions}
                            room={this.props.room}
                            threadId={this.threadId}
                            message={
                                this.state.haveRecording || this.state.recording ? null : this.state.stickerMessage
                            }
                            onSent={this.clearComposer}
                        />
                    )}
                    <MessageComposerUrlPreviewWrapper urlPreviewVm={this.props.urlPreviewVm} />
                    <UserIdentityWarning room={this.props.room} key={this.props.room.roomId} />
                    <ReplyPreview
                        replyToEvent={this.props.replyToEvent}
                        permalinkCreator={this.props.permalinkCreator}
                    />
                    <div className="mx_MessageComposer_row">
                        {canSendMessages && (
                            <AttachButton
                                key={this.props.room.roomId}
                                room={this.props.room}
                                relation={this.props.relation}
                                replyToEvent={this.props.replyToEvent}
                                menuPosition={menuPosition}
                                showPolls={this.state.showPollsButton}
                                showLocation={!window.electron && SettingsStore.getValue(UIFeature.LocationSharing)}
                            />
                        )}
                        {composer}
                        <div className="mx_MessageComposer_actions">
                            {controls}
                            {canSendMessages && (
                                <TelegramComposerActions
                                    addEmoji={this.addEmoji}
                                    menuPosition={menuPosition}
                                    room={this.props.room}
                                    relation={this.props.relation}
                                    replyToEvent={this.props.replyToEvent}
                                    isWysiwygLabEnabled={this.state.isWysiwygLabEnabled}
                                    isRichTextEnabled={this.state.isRichTextEnabled}
                                    onRichTextToggle={this.onRichTextToggle}
                                />
                            )}
                            {sendSlot}
                        </div>
                        {recorderVm && this.state.recording && <RecordingRow vm={recorderVm} />}
                    </div>
                </div>
            </div>
        );
    }
}

const MessageComposerWithMatrixClient = withMatrixClientHOC(MessageComposer);

export default function MessageComposerWrapper(props: Omit<IProps, "mxClient" | "urlPreviewVm">): JSX.Element {
    const { showUrlPreview } = useScopedRoomContext("showUrlPreview");
    const client = useMatrixClientContext();
    const urlPreviewVm = useCreateAutoDisposedViewModel(
        () =>
            new MessageComposerUrlPreviewViewModel({
                client,
                visible: showUrlPreview,
                showTooltips: PlatformPeg.get()?.needsUrlTooltips() ?? true,
                moduleUrlPreviewApi: ModuleApi.instance.urlPreviews,
            }),
    );

    useEffect(() => {
        urlPreviewVm.updateUrlPreviewVisible(showUrlPreview);
    }, [urlPreviewVm, showUrlPreview]);

    return <MessageComposerWithMatrixClient {...props} urlPreviewVm={urlPreviewVm} />;
}
