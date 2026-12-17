/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";
import compoundDarkTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-base.css?raw";
import compoundDarkSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-semantic.css?raw";
import compoundLightHcTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-hc-base.css?raw";
import compoundLightHcSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-hc-semantic.css?raw";
import compoundDarkHcTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-hc-base.css?raw";
import compoundDarkHcSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-hc-semantic.css?raw";

// The package's built bundle needs Node's `process`, so the views' DOM is written out below and their stylesheets are
// loaded from source
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../packages/shared-components/src/telement/tokens.css?raw";
// eslint-disable-next-line no-restricted-imports
import eventTileViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import textualEventViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/EventTileView/TextualEventView/TextualEventView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import messageTimestampViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/timestamp/MessageTimestampView/MessageTimestampView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import timelineSeparatorStyles from "../../../../packages/shared-components/src/room/timeline/TimelineSeparator/TimelineSeparator.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import dateSeparatorStyles from "../../../../packages/shared-components/src/room/timeline/DateSeparatorView/DateSeparatorView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import videoNoteBodyViewStyles from "../../../../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteBodyView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import chatWallpaperViewStyles from "../../../../packages/shared-components/src/telement/wallpaper/ChatWallpaperView/ChatWallpaperView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import mediaPreviewTileStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewTile/MediaPreviewTile.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import linkedTextStyles from "../../../../packages/shared-components/src/core/utils/LinkedText/LinkedText.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import {
    CHAT_WALLPAPER_PRESETS,
    type ChatWallpaperLook,
} from "../../../../packages/shared-components/src/telement/wallpaper/presets";
import commonStyles from "../../res/css/_common.pcss?raw";
import fontSizes from "../../res/css/_font-sizes.pcss?raw";
import chatWallpaperStyles from "../../res/css/telement/_ChatWallpaper.pcss?raw";
import roomViewStyles from "../../res/css/structures/_RoomView.pcss?raw";
import summaryStyles from "../../res/css/views/elements/_GenericEventListSummary.pcss?raw";
import threadPanelStyles from "../../res/css/views/right_panel/_ThreadPanel.pcss?raw";
import eventBubbleTileStyles from "../../res/css/views/rooms/_EventBubbleTile.pcss?raw";
import eventTileStyles from "../../res/css/views/rooms/_EventTile.pcss?raw";
import newRoomIntroStyles from "../../res/css/views/rooms/_NewRoomIntro.pcss?raw";
import whoIsTypingTileStyles from "../../res/css/views/rooms/_WhoIsTypingTile.pcss?raw";
import lightTheme from "../../res/themes/light/css/_light.pcss?raw";
import { moduleCss, toBrowserCss, unglobal } from "../test/telement/browserCss";
import { colorChannels, compositeColor, contrastOver, sendCdp, tokenColor } from "../test/telement/computedStyle";
import { loadInter } from "../test/telement/fonts";

type Theme = "cpd-theme-light" | "cpd-theme-dark" | "cpd-theme-light-hc" | "cpd-theme-dark-hc";
type Kind = "gradient" | "pattern";

const avatar = (size: number): string =>
    `<span class="mx_BaseAvatar" style="display: inline-block; width: ${size}px; height: ${size}px; border-radius: 50%; background: #c33"></span>`;

/** An informational row, as EventTileView draws one in the bubble layout. */
const infoRow = (text: string): string => `
    <li class="root mx_EventTile stateInfo layoutBubble" data-testid="info">
        <div class="slotAvatar">${avatar(14)}</div>
        <div class="line mx_EventTile_line">
            <div class="slotBody"><div class="textualEvent mx_TextualEvent" data-event-layout="bubble">${text}</div></div>
            <div class="slotTimestamp"><a class="mx_MessageTimestamp content">16:35</a></div>
        </div>
    </li>`;

/** A message whose time is a badge over its media, as EventTileView draws a picture, a sticker or a video note. */
const mediaTile = (testId: string, media: string): string => `
    <li class="root mx_EventTile layoutBubble" data-testid="${testId}">
        <div class="line mx_EventTile_line lineMedia lineTimestampOverMedia">
            <div class="slotBody">
                ${media}
                <div class="slotTimestamp"><a class="mx_MessageTimestamp content">16:36</a></div>
            </div>
        </div>
    </li>`;

/** Media whose time sits on the wallpaper, a round video note playing with its length and a sticker, and a picture. */
const MEDIA = `
    ${mediaTile(
        "note",
        `<div class="mx_VideoNoteBody VideoNoteBodyView_root" style="width: 280px">
            <div class="VideoNoteBodyView_circle"></div>
            <span class="VideoNoteBodyView_duration" data-testid="length">0:03</span>
        </div>`,
    )}
    ${mediaTile(
        "sticker",
        `<div class="mx_MImageBody"><div class="mx_MStickerBody_wrapper" style="width: 208px; height: 208px"></div></div>`,
    )}
    ${mediaTile("picture", `<div class="mx_MImageBody" style="width: 300px; height: 200px; background: #888"></div>`)}
    <li class="root mx_EventTile layoutBubble" data-testid="emoji">
        <div class="line mx_EventTile_line">
            <div class="slotBody"><div class="mx_EventTile_content">
                <span class="mx_EventTile_body mx_EventTile_bigEmoji">🎉</span>
            </div></div>
            <div class="slotTimestamp"><a class="mx_MessageTimestamp content">16:37</a></div>
        </div>
    </li>`;

/** The pieces of a timeline that sit on the wallpaper: the new room's intro, a date, two informational rows, a summary,
 * another person's bubble and the typing notice. */
const MESSAGES = `
    <li class="mx_NewRoomIntro" data-testid="intro">
        <h2>Design team</h2>
        <p>You created this room. This is the start of Design team.</p>
        <p>Topic: Cover review <a class="mx_AccessibleButton mx_AccessibleButton_kind_link_inline">Edit</a></p>
    </li>
    <li><div class="mx_TimelineSeparator timelineSeparator dateSeparator" style="display: flex; justify-content: center">
        <div class="pill" data-testid="date" style="display: flex; align-items: center"><h2>Saturday</h2></div>
    </div></li>
    ${infoRow("Leo joined the room")}
    ${infoRow("Mira changed the topic")}
    <li class="mx_GenericEventListSummary" data-layout="bubble" data-expanded="false" data-testid="summary">
        <div class="mx_EventTile_line"><div class="mx_EventTile_info">
            <span class="mx_GenericEventListSummary_avatars">${avatar(14)}${avatar(14)}</span>
            <span class="mx_TextualEvent mx_GenericEventListSummary_summary">Nora created and configured the room.<span
                class="mx_AccessibleButton mx_GenericEventListSummary_toggle mx_AccessibleButton_kind_link"
                aria-expanded="false" role="button">Expand</span></span>
        </div></div>
    </li>
    <li class="mx_GenericEventListSummary" data-layout="bubble" data-expanded="false" data-testid="summary2">
        <div class="mx_EventTile_line"><div class="mx_EventTile_info">
            <span class="mx_GenericEventListSummary_avatars">${avatar(14)}${avatar(14)}</span>
            <span class="mx_TextualEvent mx_GenericEventListSummary_summary">Mira and 2 others joined.<span
                class="mx_AccessibleButton mx_GenericEventListSummary_toggle mx_AccessibleButton_kind_link"
                aria-expanded="false" role="button">Expand</span></span>
        </div></div>
    </li>
    <li class="root mx_EventTile layoutBubble" data-testid="bubble">
        <div class="line mx_EventTile_line"><div class="slotBody">Great work, <a href="#">everyone</a></div></div>
    </li>
    <li class="mx_WhoIsTypingTile" data-testid="typing">
        <div class="mx_WhoIsTypingTile_avatars">${avatar(24)}</div>
        <div class="mx_WhoIsTypingTile_label">Mira is typing…</div>
    </li>
    ${MEDIA}`;

/**
 * The room's timeline and an open thread's, as RoomView and ThreadView lay them out in the bubble layout, with the
 * wallpaper (ChatWallpaperView) as their first child when one is chosen.
 */
function render(theme: Theme, kind?: Kind): void {
    const wallpaper = kind ? `<div class="wallpaper" data-tl-wallpaper="${kind}" data-testid="wallpaper"></div>` : "";
    document.body.innerHTML = `
        <div class="${theme}" style="display: flex; font-family: Inter; font-size: 15px">
            <div class="mx_RoomView_body" data-layout="bubble" style="width: 800px; height: 900px">
                <main class="mx_RoomView_timeline" data-testid="room">
                    ${wallpaper}
                    <div class="mx_ScrollPanel mx_RoomView_messagePanel">
                        <ol class="mx_RoomView_MessageList">${MESSAGES}</ol>
                    </div>
                    <div class="mx_RoomView_searchResultsPanel">
                        <ol class="mx_RoomView_MessageList">
                            <h2 class="mx_RoomView_topMarker" data-testid="end">No more results</h2>
                        </ol>
                    </div>
                </main>
            </div>
            <div class="mx_ThreadPanel mx_ThreadView" style="width: 400px; height: 400px; display: flex; flex-direction: column">
                <div class="mx_ThreadView_timelinePanelWrapper" data-layout="bubble" data-testid="thread">
                    ${wallpaper}
                    <div class="mx_AutoHideScrollbar mx_ScrollPanel mx_RoomView_messagePanel" data-testid="threadMessages">
                        <ol class="mx_RoomView_MessageList">${infoRow("Jonas joined the room")}</ol>
                    </div>
                </div>
            </div>
        </div>
    `;
}

const element = (testId: string, scope: ParentNode = document): HTMLElement =>
    scope.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
const box = (target: Element): DOMRect => target.getBoundingClientRect();
const style = (target: Element, pseudo?: string): CSSStyleDeclaration => getComputedStyle(target, pseudo);
const theme = (): HTMLElement => document.body.firstElementChild as HTMLElement;
const room = (): HTMLElement => element("room");
const rows = (): HTMLElement[] => [...room().querySelectorAll<HTMLElement>("[data-testid=info]")];

/** Where the messages' content starts: the list's 12px inset from the timeline's side. */
const contentStart = (): number => box(room().querySelector(".mx_RoomView_MessageList")!).left + 12;

/** The pills of the room's timeline, by name. */
function pills(): [string, HTMLElement][] {
    return [
        ["date", element("date")],
        ["informational row", rows()[0]],
        ["summary", element("summary").querySelector<HTMLElement>(".mx_EventTile_line")!],
        ["typing notice", element("typing").querySelector<HTMLElement>(".mx_WhoIsTypingTile_label")!],
        ["intro", element("intro").querySelector("p")!],
        ["end of search results", element("end")],
    ];
}

/** What `measure` gives for each pill, by the pill's name, to compare in one assertion that names any that differs. */
function eachPill<T>(measure: (pill: HTMLElement, name: string) => T, of = pills()): Record<string, T> {
    return Object.fromEntries(of.map(([name, pill]) => [name, measure(pill, name)]));
}

/** A pill's height, corner radius and paddings. */
const pillGeometry = (pill: HTMLElement): (number | string)[] => {
    const { borderTopLeftRadius, paddingTop, paddingRight, paddingBottom, paddingLeft } = style(pill);
    return [box(pill).height, borderTopLeftRadius, paddingTop, paddingRight, paddingBottom, paddingLeft];
};

/** The height of a pill, by its name: the intro's text is a size larger than the timeline's informational text. */
const pillHeight = (name: string): number => (name === "intro" ? 27 : 24);

/** The text of each pill. */
function pillTexts(): [string, HTMLElement][] {
    return [
        ["date", element("date").querySelector("h2")!],
        ["informational row", rows()[0].querySelector<HTMLElement>(".mx_TextualEvent")!],
        ["summary", element("summary").querySelector<HTMLElement>(".mx_GenericEventListSummary_summary")!],
        ["summary's toggle", element("summary").querySelector<HTMLElement>(".mx_GenericEventListSummary_toggle")!],
        ["typing notice", element("typing").querySelector<HTMLElement>(".mx_WhoIsTypingTile_label")!],
        ["intro", element("intro").querySelector("p")!],
        ["end of search results", element("end")],
    ];
}

/**
 * The darkest the wallpaper is behind a pill in light themes, its darkest color under a doodle, and the brightest in
 * dark ones, its brightest color seen through a doodle. A pill's blur averages these with the lighter or darker page
 * around the doodles, so text there has more contrast than against these.
 */
function hardestBackdrop(look: ChatWallpaperLook): string {
    const channels = (color: string): number[] => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
    const luma = (rgb: number[]): number => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    if (look.mode === "ink") throw new Error("A pattern on the page has no pills");
    const colors = look.colors.map(channels);
    let rgb: number[];
    if (look.mode === "blend") {
        // Soft light with black at the pattern's strength turns a channel c into c - strength × c × (1 - c)
        const darkest = colors.reduce((a, b) => (luma(a) < luma(b) ? a : b));
        rgb = darkest.map((channel) => channel - look.strength * channel * (1 - channel));
    } else {
        const brightest = colors.reduce((a, b) => (luma(a) > luma(b) ? a : b));
        rgb = brightest.map((channel) => channel * look.strength);
    }
    return `rgb(${rgb.map((channel) => Math.round(channel * 255)).join(", ")})`;
}

/** The marks that sit on the wallpaper, by name: the times of a video note, a sticker and large emoji, and the note's
 * length. */
function marks(): [string, HTMLElement][] {
    const time = (testId: string): HTMLElement => element(testId).querySelector<HTMLElement>(".slotTimestamp")!;
    return [
        ["video note's time", time("note")],
        ["video note's length", element("length")],
        ["sticker's time", time("sticker")],
        ["large emoji's time", time("emoji")],
    ];
}

/** The text of each mark. */
function markTexts(): [string, HTMLElement][] {
    return marks().map(([name, mark]) => [name, mark.querySelector<HTMLElement>(".mx_MessageTimestamp") ?? mark]);
}

/** The time badge over a picture, which stays dark as it sits on the picture. */
const pictureTime = (): HTMLElement => element("picture").querySelector<HTMLElement>(".slotTimestamp")!;
const DARK_BADGE = "rgba(0, 0, 0, 0.55)";

let stylesheet: HTMLStyleElement;
let unloadInter: () => void;

describe("Chat wallpapers in the timeline", () => {
    beforeAll(async () => {
        const app = (pcss: string): string =>
            toBrowserCss(pcss, commonStyles, fontSizes, lightTheme, chatWallpaperStyles);
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, shared-components, app-web;
            @layer compound-tokens {
                ${compoundBase} ${compoundSemantic}
                ${compoundLightTheme} ${compoundLightSemantic} ${compoundDarkTheme} ${compoundDarkSemantic}
                ${compoundLightHcTheme} ${compoundLightHcSemantic} ${compoundDarkHcTheme} ${compoundDarkHcSemantic}
            }
            @layer shared-components {
                ${telementTokens}
                ${unglobal(eventTileViewStyles)}
                ${unglobal(textualEventViewStyles)}
                ${unglobal(messageTimestampViewStyles)}
                ${unglobal(timelineSeparatorStyles)}
                ${unglobal(dateSeparatorStyles)}
                ${unglobal(chatWallpaperViewStyles)}
                ${moduleCss(videoNoteBodyViewStyles, "VideoNoteBodyView")}
                ${moduleCss(mediaPreviewTileStyles, "MediaPreviewTile")}
                ${moduleCss(linkedTextStyles, "LinkedText")}
            }
            /* In the order of _components.pcss, which puts Telement's own files before the views' */
            @layer app-web {
                :root { --emoji-font-family: ""; }
                .wallpaper { position: absolute; inset: 0; background: #9fc3ea; }
                ${app(commonStyles)}
                ${app(roomViewStyles)}
                ${app(chatWallpaperStyles)}
                ${app(summaryStyles)}
                ${app(threadPanelStyles)}
                ${app(eventBubbleTileStyles)}
                ${app(eventTileStyles)}
                ${app(newRoomIntroStyles)}
                ${app(whoIsTypingTileStyles)}
            }
        `;
        document.head.append(stylesheet);
        unloadInter = await loadInter();
    });

    afterAll(() => {
        stylesheet.remove();
        unloadInter();
    });

    afterEach(async () => {
        document.body.innerHTML = "";
        await sendCdp("Emulation.setEmulatedMedia", { features: [] });
    });

    describe("without a wallpaper", () => {
        it("leaves the timeline as it is on the page", () => {
            render("cpd-theme-light");

            expect(style(room()).isolation).toBe("auto");
            expect(style(rows()[0]).backgroundColor).toBe("rgba(0, 0, 0, 0)");
            expect(box(rows()[0]).right).toBe(box(room().querySelector("ol")!).right - 12);
            expect(style(element("date")).backgroundColor).toBe(tokenColor("--cpd-color-bg-badge-secondary", theme()));
            expect(style(element("date")).backdropFilter).toBe("none");
            expect(style(element("typing").querySelector(".mx_WhoIsTypingTile_label")!).backgroundColor).toBe(
                "rgba(0, 0, 0, 0)",
            );
            expect(style(element("threadMessages")).backgroundColor).toBe(
                tokenColor("--cpd-color-bg-canvas-default", theme()),
            );
        });

        it("keeps the dark badges of video notes, stickers and large emoji", () => {
            render("cpd-theme-light");

            expect(eachPill((mark) => [style(mark).backgroundColor, style(mark).backdropFilter], marks())).toEqual(
                eachPill(() => [DARK_BADGE, "none"], marks()),
            );
            expect(eachPill((text) => style(text).color, markTexts())).toEqual(
                eachPill(() => "rgb(255, 255, 255)", markTexts()),
            );
        });
    });

    describe.each<Theme>(["cpd-theme-light", "cpd-theme-dark"])("on a colored wallpaper (%s)", (themeClass) => {
        it("puts the wallpaper under the timeline's content, the room's and the thread's", () => {
            render(themeClass, "gradient");

            for (const timeline of [room(), element("thread")]) {
                expect(style(timeline).isolation).toBe("isolate");
                expect(style(element("wallpaper", timeline)).zIndex).toBe("-1");
                expect(style(element("wallpaper", timeline)).display).toBe("block");
            }
            // The thread's messages were on the card's color
            expect(style(element("threadMessages")).backgroundColor).toBe("rgba(0, 0, 0, 0)");
        });

        it("draws dates, informational rows, summaries and the typing notice on frosted pills", () => {
            render(themeClass, "gradient");
            const pillColor = tokenColor("--tl-color-bg-wallpaper-pill", theme());

            expect(colorChannels(pillColor)[3]).toBeLessThan(1);
            expect(eachPill((pill) => [style(pill).backgroundColor, style(pill).backdropFilter])).toEqual(
                eachPill(() => [pillColor, "blur(12px) saturate(1.6)"]),
            );
            const primary = tokenColor("--cpd-color-text-primary", theme());
            expect(eachPill((text) => style(text).color, pillTexts())).toEqual(eachPill(() => primary, pillTexts()));
        });

        it("makes each pill as tall as a date pill, with its corners and its 8px end", () => {
            render(themeClass, "gradient");

            const startInset = (name: string): string =>
                ["informational row", "summary"].includes(name) ? "5px" : "8px";
            expect(eachPill(pillGeometry)).toEqual(
                eachPill((_, name) => [
                    pillHeight(name),
                    `${pillHeight(name) / 2}px`,
                    "4px",
                    "8px",
                    "4px",
                    startInset(name),
                ]),
            );
        });

        it("keeps a pill's avatars as far from its start as from its top and bottom", () => {
            render(themeClass, "gradient");

            for (const pill of [rows()[0], element("summary").querySelector(".mx_EventTile_line")!]) {
                const avatarBox = box(pill.querySelector(".mx_BaseAvatar")!);
                expect(avatarBox.left - box(pill).left).toBe(5);
                expect(avatarBox.top - box(pill).top).toBe(5);
                expect(box(pill).bottom - avatarBox.bottom).toBe(5);
            }
        });

        it("starts the pills of informational rows, summaries and the typing notice on the bubble column", () => {
            render(themeClass, "gradient");
            const bubbleColumn = contentStart() + 40;

            expect(box(rows()[0]).left).toBe(bubbleColumn);
            expect(box(element("summary").querySelector(".mx_EventTile_line")!).left).toBe(bubbleColumn);
            expect(box(element("typing").querySelector(".mx_WhoIsTypingTile_label")!).left).toBe(bubbleColumn);
            // The typing person's avatar stays centered on the avatar column, where the 32px avatars of messages are
            const avatarBox = box(element("typing").querySelector(".mx_BaseAvatar")!);
            expect(avatarBox.left + avatarBox.width / 2).toBe(contentStart() + 16);
            // Pills are as wide as what they hold, and the end of search results is centered as the date is
            expect(box(rows()[0]).width).toBeLessThan(300);
            const end = box(element("end"));
            const list = box(room().querySelector("ol")!);
            expect(Math.abs(end.left + end.width / 2 - (list.left + list.width / 2))).toBeLessThanOrEqual(0.5);
        });

        it("spaces informational pills 4px apart, and keeps the band of a row being acted on across the timeline", () => {
            render(themeClass, "gradient");
            const [first, second] = rows();

            expect(box(second).top - box(first).bottom).toBe(4);
            expect(box(element("summary")).top - box(second).bottom).toBe(4);
            expect(box(element("summary2")).top - box(element("summary")).bottom).toBe(4);
            const band = style(first, "::before");
            const list = box(room().querySelector("ol")!);
            expect(parseFloat(band.width)).toBe(list.width - 24 + 8);
        });

        it("keeps the pills' text at 4.5:1 or more over every wallpaper", () => {
            render(themeClass, "gradient");
            const scheme = themeClass === "cpd-theme-light" ? "light" : "dark";
            const pill = tokenColor("--tl-color-bg-wallpaper-pill", theme());
            const texts = {
                primary: tokenColor("--cpd-color-text-primary", theme()),
                time: style(rows()[0].querySelector(".mx_MessageTimestamp")!).color,
                mark: style(markTexts()[0][1]).color,
            };

            expect(texts.time).toBe(tokenColor("--tl-color-text-wallpaper-pill-secondary", theme()));
            const gradients = Object.values(CHAT_WALLPAPER_PRESETS).filter(({ kind }) => kind === "gradient");
            const contrasts: Record<string, number> = {};
            for (const preset of gradients) {
                const backdrop = compositeColor(hardestBackdrop(preset[scheme]), pill);
                for (const [name, text] of Object.entries(texts)) {
                    contrasts[`${name} on ${preset.id}`] = contrastOver(text, backdrop);
                }
            }
            expect(Object.entries(contrasts).filter(([, contrast]) => contrast < 4.5)).toEqual([]);
            expect(gradients.length).toBeGreaterThan(0);
            expect(Object.keys(contrasts)).toHaveLength(Object.keys(texts).length * gradients.length);
        });

        it("draws the times of video notes, stickers and large emoji, and a note's length, as frosted pills", () => {
            render(themeClass, "gradient");
            const pillColor = tokenColor("--tl-color-bg-wallpaper-pill", theme());
            const primary = tokenColor("--cpd-color-text-primary", theme());

            expect(eachPill((mark) => [style(mark).backgroundColor, style(mark).backdropFilter], marks())).toEqual(
                eachPill(() => [pillColor, "blur(12px) saturate(1.6)"], marks()),
            );
            expect(eachPill((text) => style(text).color, markTexts())).toEqual(eachPill(() => primary, markTexts()));
            // A picture's time stays a dark badge over the picture
            expect(style(pictureTime()).backgroundColor).toBe(DARK_BADGE);
            expect(style(pictureTime().firstElementChild!).color).toBe("rgb(255, 255, 255)");
        });

        it("makes each mark as tall as a date pill, with its corners and the date's paddings", () => {
            render(themeClass, "gradient");

            expect(eachPill(pillGeometry, marks())).toEqual(
                eachPill(() => [24, "12px", "4px", "8px", "4px", "8px"], marks()),
            );
            // Still in the note's bottom corners, 8px in
            const note = box(element("note").querySelector(".mx_VideoNoteBody")!);
            const [time, length] = [box(marks()[0][1]), box(element("length"))];
            expect([note.right - time.right, note.bottom - time.bottom]).toEqual([8, 8]);
            expect([length.left - note.left, note.bottom - length.bottom]).toEqual([8, 8]);
        });

        it("writes a link in a pill in the pill's text color, underlined", () => {
            render(themeClass, "gradient");
            const link = element("intro").querySelector("a")!;

            expect(style(link).color).toBe(tokenColor("--cpd-color-text-primary", theme()));
            expect(style(link).textDecorationLine).toBe("underline");
        });
    });

    it("draws others' bubbles white in light themes and keeps their gray in dark ones, each with its accent", () => {
        const bubble = (): string => style(element("bubble").querySelector(".line")!).backgroundColor;
        const link = (): string => style(element("bubble").querySelector("a")!).color;

        render("cpd-theme-light", "gradient");
        expect(bubble()).toBe(tokenColor("--cpd-color-bg-canvas-default", theme()));
        expect(link()).toBe(tokenColor("--cpd-color-text-link-external", theme()));

        render("cpd-theme-dark", "gradient");
        expect(bubble()).toBe(tokenColor("--cpd-color-gray-300", theme()));
        expect(link()).toBe(tokenColor("--tl-color-text-accent-on-gray", theme()));

        render("cpd-theme-light");
        expect(bubble()).toBe(tokenColor("--cpd-color-gray-300", theme()));
        expect(link()).toBe(tokenColor("--tl-color-text-accent-on-gray", theme()));
        expect(link()).not.toBe(tokenColor("--cpd-color-text-link-external", theme()));
    });

    it("writes the links in a link preview's description in the accent's step for gray on its card, in others' white bubbles too", () => {
        render("cpd-theme-light", "gradient");
        const line = element("bubble").querySelector(".line")!;
        line.querySelector(".slotBody")!.insertAdjacentHTML(
            "beforeend",
            `<div class="MediaPreviewTile_tile"><div class="MediaPreviewTile_below">
                <p class="LinkedText_container">Read it on <a href="https://element.io">element.io</a></p>
            </div></div>`,
        );
        const card = line.querySelector(".MediaPreviewTile_tile")!;
        const color = style(card.querySelector("a")!).color;

        expect(style(line).backgroundColor).toBe(tokenColor("--cpd-color-bg-canvas-default", theme()));
        expect(color).toBe(tokenColor("--tl-color-text-accent-on-gray", theme()));
        expect(
            contrastOver(color, compositeColor(style(line).backgroundColor, style(card).backgroundColor)),
        ).toBeGreaterThanOrEqual(4.5);
    });

    it("leaves the timeline as on the page over the pattern alone, which is nearly the page itself", () => {
        render("cpd-theme-light", "pattern");

        expect(style(rows()[0]).backgroundColor).toBe("rgba(0, 0, 0, 0)");
        expect(style(element("date")).backgroundColor).toBe(tokenColor("--cpd-color-bg-badge-secondary", theme()));
        expect(style(element("bubble").querySelector(".line")!).backgroundColor).toBe(
            tokenColor("--cpd-color-gray-300", theme()),
        );
        expect(eachPill((mark) => style(mark).backgroundColor, marks())).toEqual(eachPill(() => DARK_BADGE, marks()));
        // The pattern still shows in the thread
        expect(style(element("threadMessages")).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    });

    it.each<Theme>(["cpd-theme-light-hc", "cpd-theme-dark-hc"])("draws no wallpaper in high contrast (%s)", (hc) => {
        render(hc, "gradient");

        expect(style(element("wallpaper")).display).toBe("none");
        expect(style(rows()[0]).backgroundColor).toBe("rgba(0, 0, 0, 0)");
        expect(style(element("date")).backdropFilter).toBe("none");
        expect(style(element("bubble").querySelector(".line")!).backgroundColor).toBe(
            tokenColor("--cpd-color-gray-300", theme()),
        );
        expect(style(element("threadMessages")).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
        expect(eachPill((mark) => style(mark).backgroundColor, marks())).toEqual(eachPill(() => DARK_BADGE, marks()));
    });

    it("draws no wallpaper with forced colors", async () => {
        await sendCdp("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
        render("cpd-theme-light", "gradient");

        expect(matchMedia("(forced-colors: active)").matches).toBe(true);
        expect(style(element("wallpaper")).display).toBe("none");
        expect(style(rows()[0]).backdropFilter).toBe("none");
        expect(box(rows()[0]).right).toBe(box(room().querySelector("ol")!).right - 12);
        expect(eachPill((mark) => style(mark).backdropFilter, marks())).toEqual(eachPill(() => "none", marks()));
    });

    it.each<Theme>(["cpd-theme-light", "cpd-theme-dark"])(
        "keeps the wallpaper and makes the pills opaque when transparency is reduced (%s)",
        async (themeClass) => {
            await sendCdp("Emulation.setEmulatedMedia", {
                features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
            });
            render(themeClass, "gradient");
            const opaque =
                themeClass === "cpd-theme-light"
                    ? "--cpd-color-bg-canvas-default"
                    : "--cpd-color-bg-canvas-default-level-1";

            expect(matchMedia("(prefers-reduced-transparency: reduce)").matches).toBe(true);
            expect(style(element("wallpaper")).display).toBe("block");
            expect(eachPill((pill) => [style(pill).backgroundColor, style(pill).backdropFilter])).toEqual(
                eachPill(() => [tokenColor(opaque, theme()), "none"]),
            );
            expect(colorChannels(tokenColor(opaque, theme()))[3]).toBe(1);
            expect(eachPill((pill) => box(pill).height)).toEqual(eachPill((_, name) => pillHeight(name)));
            expect(eachPill((mark) => [style(mark).backgroundColor, style(mark).backdropFilter], marks())).toEqual(
                eachPill(() => [tokenColor(opaque, theme()), "none"], marks()),
            );
        },
    );
});
