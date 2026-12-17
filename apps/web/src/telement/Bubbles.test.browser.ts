/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Avatar, Text } from "@vector-im/compound-web";
import { VisibilityOnIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";
import githubMarkdown from "github-markdown-css/github-markdown-light.css?raw";

// The package's built bundle needs Node's `process`, so the views' DOM is written out below and their stylesheets are
// loaded from source
// eslint-disable-next-line no-restricted-imports
import eventTileViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import messageTimestampViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/timestamp/MessageTimestampView/MessageTimestampView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import imageBodyViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/body/MImageBodyView/ImageBodyView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import hiddenMediaPlaceholderStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/body/HiddenMediaPlaceholder/HiddenMediaPlaceholder.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import videoBodyViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/body/MVideoBodyView/VideoBodyView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import textualBodyStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/body/TextualBodyView/TextualBody.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import mediaPreviewGroupViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewGroupView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import mediaPreviewTileStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewTile/MediaPreviewTile.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import mediaPreviewComponentsStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewComponents/MediaPreviewComponents.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import linkedTextStyles from "../../../../packages/shared-components/src/core/utils/LinkedText/LinkedText.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import mediaBodyStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/body/MediaBody/MediaBody.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import audioPlayerViewStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/body/AudioPlayerView/AudioPlayerView.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import reactionsRowStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/reactions/ReactionsRow/ReactionsRow.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import reactionsRowButtonStyles from "../../../../packages/shared-components/src/room/timeline/event-tile/reactions/ReactionsRowButton/ReactionsRowButton.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import flexStyles from "../../../../packages/shared-components/src/core/utils/Flex/Flex.module.css?raw";
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../packages/shared-components/src/telement/tokens.css?raw";
import fontSizes from "../../res/css/_font-sizes.pcss?raw";
import focusRing from "../../res/css/telement/FocusRing.pcss?raw";
import playbackContainerStyles from "../../res/css/views/audio_messages/_PlaybackContainer.pcss?raw";
import waveformStyles from "../../res/css/views/audio_messages/_Waveform.pcss?raw";
import baseAvatarStyles from "../../res/css/views/avatars/_BaseAvatar.pcss?raw";
import eventTileStyles from "../../res/css/views/rooms/_EventTile.pcss?raw";
import textualEventStyles from "../../res/css/views/messages/_TextualEvent.pcss?raw";
import imageReplyBodyStyles from "../../res/css/views/messages/_MImageReplyBody.pcss?raw";
import stickerBodyStyles from "../../res/css/views/messages/_MStickerBody.pcss?raw";
import lightTheme from "../../res/themes/light/css/_light.pcss?raw";
import { PLAYBACK_WAVEFORM_SAMPLES } from "../audio/consts";
import { cornerRadii, moduleCss, toBrowserCss, unglobal } from "../test/telement/browserCss";
import { contrast, tokenColor } from "../test/telement/computedStyle";
import { focusRingSides, focusRingTopCorners, screenColor } from "../test/telement/paintedPixels";
import { baselineOf } from "../test/telement/textMetrics";

const timestamp = '<div class="slotTimestamp"><a class="mx_MessageTimestamp content">12:48</a></div>';
const plain = (text: string): string => `<div class="mx_EventTile_body translate" dir="auto">${text}</div>`;

/** The padlock of a message from an unverified device, 14px square as E2ePadlock draws it. */
const PADLOCK = '<div class="slotPadlock"><div class="mx_E2ePadlock" style="width: 14px; height: 14px"></div></div>';

interface TileOptions {
    own?: boolean;
    continuation?: boolean;
    last?: boolean;
    reply?: string;
    padlock?: boolean;
    lineClass?: string;
    /** The reactions row, which ends the bubble. */
    footer?: string;
}

/** An EventTileView in the bubble layout, as the room timeline renders it. */
function tile(
    body: string,
    {
        own = false,
        continuation = false,
        last = true,
        reply,
        padlock = false,
        lineClass = "",
        footer,
    }: TileOptions = {},
): string {
    const states = [
        own && "stateOwnEvent",
        continuation && "stateContinuation",
        reply && "stateHasReply",
        last && "stateLastInSection",
    ].filter(Boolean);
    const replyChain = reply
        ? `<div class="slotReplyChain"><div class="mx_ReplyChain_wrapper">${reply}</div></div>`
        : "";
    return `
        <li class="root mx_EventTile layoutBubble ${states.join(" ")}" data-testid="event-tile">
            <div class="line mx_EventTile_line ${lineClass}">
                ${timestamp}${padlock ? PADLOCK : ""}${replyChain}
                <div class="slotBody">${body}</div>
                ${footer ? `<div class="slotFooter">${footer}</div>` : ""}
            </div>
        </li>
    `;
}

/** A picture as ImageBodyView renders it, holding `content`, such as its image. */
function picture(width: number, height: number, content = ""): string {
    return `
        <div class="mx_ImageBody ImageBodyView_root">
            <a class="ImageBodyView_link" href="#">
                <div class="mx_ImageBody_container ImageBodyView_thumbnailContainer"
                    style="width: ${width}px; max-width: 100%; max-height: ${height}px; aspect-ratio: ${width} / ${height}">
                    <div class="ImageBodyView_mediaContent">${content}</div>
                </div>
            </a>
        </div>
    `;
}

/** A video poster as VideoBodyView renders it, holding `content`, such as its picture. */
function video(width: number, height: number, content = ""): string {
    return `
        <span class="mx_MVideoBody VideoBodyView_root">
            <button type="button" class="mx_MVideoBody_container VideoBodyView_container VideoBodyView_frame"
                style="width: ${width}px; max-width: 100%; max-height: ${height}px; aspect-ratio: ${width} / ${height}">${content}</button>
        </span>
    `;
}

/** An image all of the color `fill`. */
const filled = (fill: string): string =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="100%" height="100%" fill="${fill}"/></svg>`)}`;

/** A video's picture and the play button over it, as VideoBodyView draws them in its poster, the picture all `fill`. */
const poster = (fill: string): string => `
    <img class="VideoBodyView_poster" alt="" src="${filled(fill)}" />
    <span class="VideoBodyView_playButton"></span>
`;

/** A picture's image as ImageBodyView draws it, all `fill`. */
const image = (fill: string): string => `<img class="ImageBodyView_image" alt="" src="${filled(fill)}" />`;

/** Waits until the pictures are ready to draw. */
async function decodePictures(): Promise<void> {
    await Promise.all(all("img").map((picture) => (picture as HTMLImageElement).decode()));
}

/**
 * Media that takes the keyboard's focus and draws its focus ring over its picture, with the picture all of a color:
 * its markup, the element that takes the focus, and the element whose ::after draws the ring.
 */
const FOCUSABLE_MEDIA: Array<[string, (fill: string) => string, string, string]> = [
    ["a video's poster", (fill) => video(240, 135, poster(fill)), ".VideoBodyView_frame", ".VideoBodyView_frame"],
    ["a picture", (fill) => picture(240, 160, image(fill)), ".ImageBodyView_link", ".mx_ImageBody_container"],
];

/**
 * A reactions row of the given number of reactions as ReactionsRowView renders it in a bubble, the first your own.
 * Bubbles have no add-reaction button.
 */
function reactions(count: number): string {
    const chips = Array.from(
        { length: count },
        (_, index) => `
            <button type="button" aria-label="${index + 1} reactions"
                class="ReactionsRowButton_reactionsRowButton${index === 0 ? " ReactionsRowButton_reactionsRowButtonSelected" : ""} ReactionsRowButton_reactionsRowButtonInBubble">
                <span class="ReactionsRowButton_reactionsRowButtonContent" aria-hidden="true">🔥</span>
                <span class="ReactionsRowButton_reactionsRowButtonCount" aria-hidden="true">${index + 1}</span>
            </button>`,
    );
    return `
        <div class="mx_ReactionsRow ReactionsRow_reactionsRow" role="toolbar" aria-label="Reactions">
            ${chips.join("")}
        </div>
    `;
}

const PICTURE = picture(240, 160);
const VIDEO = video(240, 135);

/** The eye before the label of hidden media's placeholder. */
const EYE = renderToStaticMarkup(createElement(VisibilityOnIcon));

/** A picture hidden by the media preview setting, as ImageBodyView renders it. */
const HIDDEN_PICTURE = `
    <div class="mx_ImageBody ImageBodyView_root">
        <div class="mx_ImageBody_container ImageBodyView_thumbnailContainer"
            style="width: 240px; max-width: 100%; max-height: 160px; aspect-ratio: 3 / 2">
            <div class="ImageBodyView_mediaContent">
                <div style="width: 240px; height: 160px">
                    <button type="button" class="ImageBodyView_hiddenButton">
                        <div class="ImageBodyView_hiddenButtonContent">${EYE}<span>Show image</span></div>
                    </button>
                </div>
            </div>
        </div>
    </div>
`;

/** A video hidden by the media preview setting, as VideoBodyView renders it. */
const HIDDEN_VIDEO = `
    <span class="mx_MVideoBody VideoBodyView_root">
        <div class="mx_MVideoBody_container VideoBodyView_container"
            style="width: 240px; max-width: 100%; max-height: 135px; aspect-ratio: 240 / 135">
            <button type="button" class="VideoBodyView_hiddenButton ImageBodyView_hiddenButton">
                <div class="VideoBodyView_hiddenButtonContent ImageBodyView_hiddenButtonContent">${EYE}<span>Show video</span></div>
            </button>
        </div>
    </span>
`;

/** A sticker hidden by the media preview setting, as MStickerBody renders it with HiddenMediaPlaceholder. */
const HIDDEN_STICKER = `
    <div class="mx_MImageBody">
        <div class="mx_MStickerBody_wrapper">
            <div class="mx_MImageBody_thumbnail_container" style="max-height: 128px; max-width: 128px; aspect-ratio: 1">
                <div></div>
                <div style="max-height: 128px; max-width: 128px">
                    <div style="width: 128px; height: 128px">
                        <button type="button" class="HiddenMediaPlaceholder_button">
                            <span class="HiddenMediaPlaceholder_content">${EYE.replace("<svg", '<svg class="HiddenMediaPlaceholder_icon"')}<span>Show image</span></span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
`;

/** A sticker as MStickerBody renders it, in its box of the given size (Telegram's 208px on its longest side). */
function sticker(width: number, height: number): string {
    const art = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}"><rect width="100%" height="100%" fill="red"/></svg>`;
    return `
        <div class="mx_MImageBody">
            <div class="mx_AccessibleButton mx_MStickerBody_wrapper" role="button" tabindex="0">
                <div class="mx_MImageBody_thumbnail_container"
                    style="max-height: ${height}px; max-width: ${width}px; aspect-ratio: ${width} / ${height}">
                    <div></div>
                    <div style="max-height: ${height}px; max-width: ${width}px">
                        <img class="mx_MImageBody_thumbnail" alt="🥳" src="data:image/svg+xml,${encodeURIComponent(art)}" />
                    </div>
                </div>
            </div>
        </div>
    `;
}

const HIDDEN_MEDIA: Array<[string, string]> = [
    ["picture", HIDDEN_PICTURE],
    ["video", HIDDEN_VIDEO],
    ["sticker", HIDDEN_STICKER],
];

/** A picture that failed to load, as ImageBodyView renders it: a line of text in place of the frame. */
const FAILED_PICTURE = `
    <span class="mx_ImageBody ImageBodyView_root ImageBodyView_error">
        <svg class="ImageBodyView_errorIcon" width="16" height="16"></svg>Error downloading image
    </span>
`;

/** Media or a card with the caption whose body markup is `body`, as MessageEvent's CaptionBody renders them. */
function captionContent(media: string, body: string): string {
    return `<div class="mx_EventTile_content">${media}<div class="mx_MTextBody mx_EventTile_caption TextualBody_root TextualBody_caption" data-event-layout="bubble">${body}</div></div>`;
}

/** Media or a card with its caption, as MessageEvent's CaptionBody renders them, in a media line. */
function captioned(media: string, caption: string, options: TileOptions = {}, body = plain(caption)): string {
    return tile(captionContent(media, body), { ...options, lineClass: "lineMedia" });
}

/** An audio player as AudioPlayerView renders it, in MAudioBody's span, for the file of the given name. */
const audio = (name: string): string => `
    <span class="mx_MAudioBody">
        <div class="mx_MediaBody MediaBody_mediaBody AudioPlayerView_audioPlayer" role="region" tabindex="0">
            <div class="Flex_flex" style="--mx-flex-display: flex; --mx-flex-align: center; --mx-flex-gap: var(--cpd-space-2x)">
                <button type="button" class="play" style="width: 32px; height: 32px; flex-shrink: 0"></button>
                <div class="Flex_flex AudioPlayerView_mediaInfo" style="--mx-flex-display: flex; --mx-flex-direction: column">
                    <span class="AudioPlayerView_mediaName">${name}</span>
                    <div class="Flex_flex AudioPlayerView_byline" style="--mx-flex-display: flex">05:00 (3.42 KB)</div>
                </div>
            </div>
            <div class="Flex_flex" style="--mx-flex-display: flex; --mx-flex-align: center; --mx-flex-gap: var(--cpd-space-1x)">
                <input type="range" style="width: 160px; margin: 0" />
                <time class="mx_Clock AudioPlayerView_clock">02:00</time>
            </div>
        </div>
    </span>
`;

const AUDIO = audio("Sample Audio");

/** A voice message as RecordingPlayback renders it in the timeline, in MVoiceMessageBody's span, with `bars` waveform bars. */
const voice = (bars = 0): string => `
    <span class="mx_MVoiceMessageBody">
        <div class="mx_MediaBody MediaBody_mediaBody mx_VoiceMessagePrimaryContainer">
            <button type="button" class="play" style="width: 32px; height: 32px; flex-shrink: 0"></button>
            <div class="mx_RecordingPlayback_timelineLayoutMiddle"><div class="mx_Waveform">${'<span class="mx_Waveform_bar"></span>'.repeat(bars)}</div></div>
            <span class="mx_Clock">0:07</span>
        </div>
    </span>
`;

const VOICE = voice();

/** The file's size as MediaPreviewComponents' Body renders it: LinkedText, in Compound's body text. */
const FILE_SIZE = renderToStaticMarkup(
    createElement(
        Text,
        { type: "body", size: "md", className: "LinkedText_container MediaPreviewComponents_body" },
        "2.3 MB",
    ),
);

/** A button of a file's card, with its 20px icon. */
const fileButton = (label: string): string =>
    `<button type="button" aria-label="${label}" class="MediaPreviewComponents_button"><svg width="20" height="20"></svg></button>`;

/**
 * A file as PreviewFileBody renders it: the media preview group of one tile, in an mx_EventTile_content, with the
 * download button, and the viewer's button too when the document viewer is on.
 */
const file = (name: string, buttons = [fileButton("Download")]): string => `
    <div class="mx_EventTile_content">
        <div class="MediaPreviewGroupView_container">
            <div class="MediaPreviewTile_tile">
                <div class="MediaPreviewTile_below">
                    <div class="MediaPreviewComponents_leftGroup">
                        <div class="MediaPreviewComponents_icon play"><button type="button" aria-label="View file"></button></div>
                        <div class="MediaPreviewComponents_textContent">
                            <div class="MediaPreviewComponents_header">${name}</div>
                            ${FILE_SIZE}
                        </div>
                    </div>
                    <div class="MediaPreviewComponents_buttonGroup">${buttons.join("")}</div>
                </div>
            </div>
        </div>
    </div>
`;

const FILE = file("annual-report.pdf");

/** The players, which keep a column at their end for the time, unlike a file. */
const PLAYERS: Array<[string, string]> = [
    ["an audio player", AUDIO],
    ["a voice message", VOICE],
];

const CARDS: Array<[string, string]> = [...PLAYERS, ["a file", FILE]];

/** What paints a card of its own outside a bubble: the media body of a player, the tile of a file. */
function cardOf(line: Element): HTMLElement {
    return line.querySelector<HTMLElement>(".mx_MediaBody, .MediaPreviewTile_tile")!;
}

/** The element that paints a media line's bubble: the line, or else the card in it. */
function paintedBubble(line: HTMLElement): HTMLElement {
    return getComputedStyle(line).backgroundColor === "rgba(0, 0, 0, 0)" ? cardOf(line) : line;
}

/** A link preview card as MediaPreviewTile renders it. */
const CARD = `
    <div class="MediaPreviewTile_tile">
        <div style="height: 100px"></div>
        <div class="MediaPreviewTile_below"><div style="height: 40px">Element 1.12: threads for everyone</div></div>
    </div>
`;

/** The button under a group of previews that shows the rest of them, as MediaPreviewGroupView renders it. */
const SHOW_MORE =
    '<button type="button" class="MediaPreviewGroupView_toggleButton" data-kind="tertiary" style="height: 36px">Show 2 more</button>';

/** A text message with link previews, as TextualBodyView renders it with MediaPreviewGroupView below the text. */
function withPreviews(text: string, cards: number, options: TileOptions = {}, showMore = false): string {
    return tile(
        `<div class="mx_MTextBody mx_EventTile_content TextualBody_root TextualBody_text" data-event-layout="bubble">${plain(text)}<div class="mx_TextualBody_urlPreviews MediaPreviewGroupView_container">${CARD.repeat(cards)}${showMore ? SHOW_MORE : ""}</div></div>`,
        options,
    );
}

/** An avatar as BaseAvatar renders it, 14px by default: a <button> when clicking it opens the user's profile. */
function avatar(clickable: boolean, size = 14): string {
    return renderToStaticMarkup(
        createElement(Avatar, {
            id: "@alice:example.org",
            name: "Alice",
            size: `${size}px`,
            type: "round",
            className: "mx_BaseAvatar",
            onClick: clickable ? (): void => {} : undefined,
        }),
    );
}

/** An informational row ("Alice joined the room"), whose time follows its text in bubbles. */
function infoRow(layout: "layoutBubble" | "layoutGroup", clickable: boolean): string {
    const body = '<div class="slotBody"><div class="mx_TextualEvent">Alice joined the room</div></div>';
    return `
        <li class="root mx_EventTile ${layout} stateInfo" data-testid="event-tile">
            <div class="slotAvatar">${avatar(clickable)}</div>
            <div class="line mx_EventTile_line">${layout === "layoutBubble" ? body + timestamp : timestamp + body}</div>
        </li>
    `;
}

/** Another person's message in the given states, the last of their run, with their 32px avatar beside its bubble. */
function lastOfRun(states: string[], thread = false): string {
    const classes = ["root", "mx_EventTile", thread && "shapeThread", "layoutBubble", "stateLastInSection", ...states];
    return `
        <li class="${classes.filter(Boolean).join(" ")}" data-testid="event-tile">
            <div class="line mx_EventTile_line">
                ${timestamp}<div class="slotBody">${plain("Can you check the dark theme as well?")}</div>
            </div>
            <div class="slotAvatar">${avatar(false, 32)}</div>
        </li>
    `;
}

function render(...tiles: string[]): void {
    renderAt(880, ...tiles);
}

/** The tiles in a timeline of the given width. */
function renderAt(width: number, ...tiles: string[]): void {
    document.body.innerHTML = `
        <ol class="cpd-theme-light" style="width: ${width}px; margin: 0; padding: 0; list-style: none; --MediaPreview-width: 478px">
            ${tiles.join("")}
        </ol>
    `;
}

/**
 * The tiles in a timeline of the given width whose message list is the query container bubbles measure, as in the
 * app, such as a thread in the right panel at its 320px.
 */
function renderInTimeline(width: number, ...tiles: string[]): void {
    renderAt(width, ...tiles);
    document.querySelector("ol")!.style.containerType = "inline-size";
}

function all(selector: string): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>(selector)];
}

function box(element: Element): DOMRect {
    return element.getBoundingClientRect();
}

/** The band behind a row, which the row draws as its ::before. */
function bandOf(row: Element): DOMRect {
    const rect = box(row);
    const { top, right, bottom, left } = getComputedStyle(row, "::before");
    return new DOMRect(
        rect.left + parseFloat(left),
        rect.top + parseFloat(top),
        rect.width - parseFloat(left) - parseFloat(right),
        rect.height - parseFloat(top) - parseFloat(bottom),
    );
}

/** The radii of the element's top left and top right corners. */
function topRadii(element: Element): [number, number] {
    const { borderTopLeftRadius, borderTopRightRadius } = getComputedStyle(element);
    return [parseFloat(borderTopLeftRadius), parseFloat(borderTopRightRadius)];
}

function timeOf(line: Element): DOMRect {
    return box(line.querySelector(".slotTimestamp > *")!);
}

/** The boxes of the text in an element, one per line of each text node. */
function textBoxes(element: Element): DOMRect[] {
    const boxes: DOMRect[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        boxes.push(...Array.from(range.getClientRects()).filter((rect) => rect.width > 0));
    }
    return boxes;
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Expects the caption under `above` padded like a text bubble's text, the time at the end of its last line. */
function expectCaptionLikeText(line: HTMLElement, above: DOMRect): void {
    const bubble = box(line);
    const caption = textBoxes(line.querySelector(".mx_EventTile_caption")!);
    const time = timeOf(line);

    // 12px padding plus the body's 1px, as in a text bubble
    expect(caption[0].left - bubble.left).toBe(13);
    expect(caption[0].top).toBeGreaterThanOrEqual(above.bottom + 8);
    expect(bubble.right - time.right).toBe(12);
    expect(bubble.bottom - time.bottom).toBe(8);
    expect(caption.some((text) => overlaps(text, time))).toBe(false);
    expect((time.top + time.bottom) / 2).toBeGreaterThan(caption.at(-1)!.top);
    expect((time.top + time.bottom) / 2).toBeLessThan(caption.at(-1)!.bottom);
}

let stylesheet: HTMLStyleElement;

describe("Bubble layout", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, shared-components, app-web;
            @layer compound-tokens { ${compoundBase} ${compoundSemantic} ${compoundLightTheme} ${focusRing} }
            @layer compound-web { ${compoundStyles} }
            @layer shared-components {
                ${telementTokens}
                ${unglobal(eventTileViewStyles)}
                ${messageTimestampViewStyles}
                ${moduleCss(imageBodyViewStyles, "ImageBodyView")}
                ${moduleCss(videoBodyViewStyles, "VideoBodyView")}
                ${moduleCss(hiddenMediaPlaceholderStyles, "HiddenMediaPlaceholder")}
                ${moduleCss(textualBodyStyles, "TextualBody")}
                ${moduleCss(mediaPreviewGroupViewStyles, "MediaPreviewGroupView")}
                ${moduleCss(mediaPreviewTileStyles, "MediaPreviewTile")}
                ${moduleCss(mediaPreviewComponentsStyles, "MediaPreviewComponents")}
                ${moduleCss(linkedTextStyles, "LinkedText")}
                ${moduleCss(mediaBodyStyles, "MediaBody")}
                ${moduleCss(audioPlayerViewStyles, "AudioPlayerView")}
                ${moduleCss(flexStyles, "Flex")}
                ${moduleCss(reactionsRowStyles, "ReactionsRow")}
                ${moduleCss(reactionsRowButtonStyles, "ReactionsRowButton")}
            }
            @layer app-web {
                ${githubMarkdown}
                ${toBrowserCss(eventTileStyles, fontSizes, lightTheme)}
                ${toBrowserCss(textualEventStyles, lightTheme)}
                ${toBrowserCss(baseAvatarStyles)}
                ${toBrowserCss(playbackContainerStyles, fontSizes, lightTheme)}
                ${toBrowserCss(waveformStyles)}
                ${toBrowserCss(imageReplyBodyStyles, lightTheme)}
                ${toBrowserCss(stickerBodyStyles)}
            }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(async () => {
        await userEvent.unhover(document.body);
        document.body.innerHTML = "";
        document.documentElement.style.fontSize = "";
    });

    describe("media hidden by the media preview setting", () => {
        const fill = (element: Element): string => getComputedStyle(element).backgroundColor;

        it.each(HIDDEN_MEDIA)(
            "fills a hidden %s's placeholder on the page a step darker while hovered, not with the page's color",
            async (_name, media) => {
                render(tile(media, { lineClass: "lineMedia lineTimestampOverMedia" }));
                const button = document.querySelector("button")!;

                expect(fill(button)).toBe(tokenColor("--cpd-color-bg-subtle-secondary", button));
                await userEvent.hover(button);
                expect(fill(button)).toBe(tokenColor("--cpd-color-bg-subtle-primary", button));
                expect(fill(button)).not.toBe(tokenColor("--cpd-color-bg-canvas-default", button));
            },
        );

        it.each(HIDDEN_MEDIA)("draws the whole focus ring of a hidden %s's placeholder", async (_name, media) => {
            render(tile(media, { lineClass: "lineMedia lineTimestampOverMedia" }));

            const { sides, ring } = await focusRingSides(document.querySelector("button")!);
            expect(sides).toEqual([ring, ring, ring, ring]);
        });

        it.each(HIDDEN_MEDIA.slice(0, 2))(
            "draws the whole focus ring of a hidden %s's placeholder over its caption, round at the bubble's top corners",
            async (_name, media) => {
                render(
                    captioned(media, "The view"),
                    captioned(media, "More", { continuation: true }),
                    captioned(media, "Mine", { own: true, continuation: true }),
                );

                for (const button of all("button")) {
                    const { sides, ring } = await focusRingSides(button);
                    expect(sides).toEqual([ring, ring, ring, ring]);
                    const { corners } = await focusRingTopCorners(button, topRadii(button.closest(".line")!));
                    expect(corners).toEqual([ring, ring]);
                }
            },
        );

        it.each(HIDDEN_MEDIA)("puts the eye of a hidden %s 8px before its label, in the accent", (_name, media) => {
            render(tile(media, { lineClass: "lineMedia lineTimestampOverMedia" }));
            const button = document.querySelector("button")!;
            const icon = button.querySelector("svg")!;

            expect(box(icon.nextElementSibling!).left - box(icon).right).toBe(8);
            expect(getComputedStyle(icon.parentElement!).color).toBe(
                tokenColor("--cpd-color-text-action-accent", button),
            );
        });

        it.each(HIDDEN_MEDIA)(
            "labels a hidden %s in the app's 13px body-sm medium type, as a hidden video note, not the browser's button font",
            (_name, media) => {
                render(tile(media, { lineClass: "lineMedia lineTimestampOverMedia" }));
                const label = document.querySelector("button svg + span")!;
                const type = document.createElement("span");
                type.style.font = "var(--cpd-font-body-sm-medium)";
                document.querySelector("ol")!.append(type);
                const [actual, expected] = [label, type].map((element) => {
                    const { fontFamily, fontSize, fontWeight, lineHeight } = getComputedStyle(element);
                    return { fontFamily, fontSize, fontWeight, lineHeight };
                });

                expect(actual).toEqual(expected);
                expect(actual.fontSize).toBe("13px");
            },
        );
    });

    describe("a captioned picture or video", () => {
        it.each([
            ["picture", PICTURE],
            ["video", VIDEO],
        ])("is a bubble with the %s across its top and the caption padded like text", (_name, media) => {
            render(captioned(media, "The view"), captioned(media, "My desk", { own: true }));
            const [others, own] = all(".line");

            expect(getComputedStyle(others).backgroundColor).toBe(
                tokenColor("--event-tile-bubble-other-background", others),
            );
            expect(getComputedStyle(own).backgroundColor).toBe(tokenColor("--event-tile-bubble-self-background", own));
            for (const line of [others, own]) {
                const frame = box(line.querySelector(".mx_ImageBody_container, .mx_MVideoBody_container")!);
                const bubble = box(line);

                expect(frame.top).toBe(bubble.top);
                expect(frame.left).toBe(bubble.left);
                expect(frame.right).toBe(bubble.right);
                expectCaptionLikeText(line, frame);
            }
        });

        it.each(FOCUSABLE_MEDIA)(
            "draws the whole focus ring of %s, alone and over its caption, inside it",
            async (_name, media, focused, drawnBy) => {
                const body = media("gray");
                render(
                    tile(body, { lineClass: "lineMedia lineTimestampOverMedia" }),
                    captioned(body, "The view"),
                    captioned(body, "More", { continuation: true }),
                    captioned(body, "My desk", { own: true }),
                    captioned(body, "Mine", { own: true, continuation: true }),
                );
                await decodePictures();

                for (const element of all(focused)) {
                    const ring = element.querySelector<HTMLElement>(drawnBy) ?? element;
                    const sides = await focusRingSides(element, ring);
                    expect(sides.sides).toEqual(Array(4).fill(sides.ring));
                    // Round at the top corners as the bubble that clips the media is
                    const { corners } = await focusRingTopCorners(element, topRadii(element.closest(".line")!), ring);
                    expect(corners).toEqual([sides.ring, sides.ring]);
                }
            },
        );

        it.each(
            FOCUSABLE_MEDIA.flatMap(([name, media, focused, drawnBy]) => [
                [name, "light", "rgb(244, 244, 244)", media, focused, drawnBy] as const,
                [name, "dark", "rgb(32, 32, 32)", media, focused, drawnBy] as const,
            ]),
        )(
            "rings %s in the page's focus color with a white line inside it, one of which stands out on a %s picture, in your own bubble too",
            async (_name, _shade, fill, media, focused, drawnBy) => {
                const body = media(fill);
                render(
                    tile(body, { lineClass: "lineMedia lineTimestampOverMedia" }),
                    captioned(body, "The view"),
                    captioned(body, "My desk", { own: true }),
                );
                await decodePictures();
                const pageFocus = tokenColor("--cpd-color-border-focused", document.querySelector("ol")!);

                for (const element of all(focused)) {
                    const ringElement = element.querySelector<HTMLElement>(drawnBy) ?? element;
                    const { sides, ring } = await focusRingSides(element, ringElement);
                    const { left, top, bottom } = box(ringElement);
                    const inside = `rgb(${(await screenColor(left + 2, (top + bottom) / 2)).join(", ")})`;

                    expect(ring).toBe(pageFocus);
                    expect(sides[0]).toBe(ring);
                    expect(inside).toBe("rgb(255, 255, 255)");
                    expect(Math.max(contrast(ring, fill), contrast(inside, fill))).toBeGreaterThanOrEqual(3);
                }
            },
        );

        it.each(FOCUSABLE_MEDIA)(
            "rounds the focus ring of %s over a caption under a reply quote as the inset media",
            async (_name, media, focused, drawnBy) => {
                const body = media("gray");
                render(
                    captioned(body, "The view", { reply: "<blockquote>Where are you?</blockquote>" }),
                    captioned(body, "Mine", {
                        own: true,
                        continuation: true,
                        reply: "<blockquote>And you?</blockquote>",
                    }),
                );
                await decodePictures();

                for (const element of all(focused)) {
                    const ringElement = element.querySelector<HTMLElement>(drawnBy) ?? element;
                    const { sides, ring } = await focusRingSides(element, ringElement);
                    expect(sides).toEqual([ring, ring, ring, ring]);
                    const { corners } = await focusRingTopCorners(element, topRadii(ringElement), ringElement);
                    expect(corners).toEqual([ring, ring]);
                }
            },
        );

        it("clips the media to the bubble's top corners and squares its bottom edge onto the caption", () => {
            render(
                captioned(PICTURE, "The view"),
                captioned(PICTURE, "More", { continuation: true }),
                captioned(PICTURE, "Mine", { own: true, continuation: true }),
            );

            for (const line of all(".line")) {
                const content = line.querySelector(".mx_EventTile_content")!;
                const frame = getComputedStyle(line.querySelector(".mx_ImageBody_container")!);
                const bubble = getComputedStyle(line);

                expect(getComputedStyle(content).overflow).not.toBe("visible");
                expect(getComputedStyle(content).borderStartStartRadius).toBe(bubble.borderStartStartRadius);
                expect(getComputedStyle(content).borderStartEndRadius).toBe(bubble.borderStartEndRadius);
                expect(frame.borderEndStartRadius).toBe("0px");
                expect(frame.borderEndEndRadius).toBe("0px");
            }
            const [first, continuation, ownContinuation] = all(".line").map((line) =>
                getComputedStyle(line.querySelector(".mx_EventTile_content")!),
            );
            // Where bubbles of a run meet, the corner on the sender's side is 4px
            expect([first.borderStartStartRadius, first.borderStartEndRadius]).toEqual(["12px", "12px"]);
            expect([continuation.borderStartStartRadius, continuation.borderStartEndRadius]).toEqual(["4px", "12px"]);
            expect([ownContinuation.borderStartStartRadius, ownContinuation.borderStartEndRadius]).toEqual([
                "12px",
                "4px",
            ]);
        });

        it("wraps a long caption within the media's width", () => {
            render(
                captioned(
                    PICTURE,
                    "The view from the fifth floor, looking west over the harbour towards the old lighthouse.",
                ),
            );
            const [line] = all(".line");
            const caption = textBoxes(line.querySelector(".mx_EventTile_caption")!);

            expect(box(line).width).toBe(240);
            expect(new Set(caption.map((text) => Math.round(text.bottom))).size).toBeGreaterThan(1);
            expect(caption.some((text) => overlaps(text, timeOf(line)))).toBe(false);
        });

        it.each([
            ["a 4:5 portrait", picture(183, 228), "Supercalifragilisticexpialidocious!"],
            ["a 1:5 picture", picture(65, 324), "Tower"],
            ["a 1:5 picture", picture(65, 324), "The tower from the street, all twelve floors of it."],
        ])("keeps every word of a caption under %s inside the bubble's padding", (_name, media, text) => {
            render(captioned(media, text));
            const [line] = all(".line");
            const bubble = box(line);
            const caption = textBoxes(line.querySelector(".mx_EventTile_caption")!);

            for (const textBox of caption) {
                expect(textBox.left).toBeGreaterThanOrEqual(bubble.left + 12);
                expect(textBox.right).toBeLessThanOrEqual(bubble.right - 12);
            }
        });

        it.each([
            ["picture", picture(65, 324)],
            ["video", video(65, 324)],
        ])("centres a %s narrower than a portrait thumbnail in a 160px bubble", (_name, media) => {
            render(captioned(media, "Tower"));
            const [line] = all(".line");
            const bubble = box(line);
            const frame = box(line.querySelector(".mx_ImageBody_container, .mx_MVideoBody_container")!);
            const caption = textBoxes(line.querySelector(".mx_EventTile_caption")!);

            expect(bubble.width).toBe(160);
            expect(frame.top).toBe(bubble.top);
            expect(frame.left - bubble.left).toBeCloseTo(bubble.right - frame.right, 1);
            expect(caption).toHaveLength(1);
        });

        it.each([
            ["a 9:16 portrait", picture(182, 324)],
            ["a 4:5 portrait", picture(183, 228)],
        ])("leaves %s thumbnail as wide as its bubble", (_name, media) => {
            render(captioned(media, "My desk"));
            const [line] = all(".line");
            const frame = box(line.querySelector(".mx_ImageBody_container")!);

            expect(frame.left).toBe(box(line).left);
            expect(frame.right).toBe(box(line).right);
        });

        it("pads a picture that failed to load like the caption below it", () => {
            render(captioned(FAILED_PICTURE, "The view from the fifth floor"));
            const [line] = all(".line");
            const bubble = box(line);
            const error = line.querySelector(".mx_ImageBody")!;
            const [text] = textBoxes(error);

            expect(box(error.querySelector("svg")!).left - bubble.left).toBe(12);
            expect(text.top - bubble.top).toBeGreaterThanOrEqual(8);
            expect(bubble.right - text.right).toBeGreaterThanOrEqual(12);
        });

        it.each([
            ["a picture", "another's", HIDDEN_PICTURE, false],
            ["a picture", "an own", HIDDEN_PICTURE, true],
            ["a video", "another's", HIDDEN_VIDEO, false],
            ["a video", "an own", HIDDEN_VIDEO, true],
        ])(
            "sets the placeholder of hidden %s apart from %s bubble, also when hovered",
            async (_kind, _name, media, own) => {
                render(captioned(media, "Hidden media", { own }));
                const [line] = all(".line");
                const button = line.querySelector("button")!;
                const bubble = getComputedStyle(line).backgroundColor;

                const rest = getComputedStyle(button).backgroundColor;
                await userEvent.hover(button);
                const hovered = getComputedStyle(button).backgroundColor;

                for (const fill of [rest, hovered]) {
                    expect(fill).not.toBe(bubble);
                    expect(fill).not.toBe("rgba(0, 0, 0, 0)");
                }
            },
        );

        it("keeps the media flush with a padlock, which sits at the start of the caption's last line", () => {
            render(
                captioned(PICTURE, "From an unverified device, with a caption long enough to wrap", { padlock: true }),
            );
            const [line] = all(".line");
            const bubble = box(line);
            const frame = box(line.querySelector(".mx_ImageBody_container")!);
            const padlock = box(line.querySelector(".mx_E2ePadlock")!);
            const caption = textBoxes(line.querySelector(".mx_EventTile_caption")!);
            const lastLine = caption.at(-1)!;

            expect([frame.top, frame.left, frame.right]).toEqual([bubble.top, bubble.left, bubble.right]);
            expect(padlock.left - bubble.left).toBe(12);
            expect(
                Math.abs((padlock.top + padlock.bottom) / 2 - (lastLine.top + lastLine.bottom) / 2),
            ).toBeLessThanOrEqual(1);
            for (const textBox of caption) expect(textBox.left).toBeGreaterThanOrEqual(padlock.right + 4);
            expect(caption.some((text) => overlaps(text, timeOf(line)))).toBe(false);
        });

        it("puts the timestamp of a caption that ends in a code block in the block's bottom margin", () => {
            const code =
                '<div class="mx_EventTile_pre_container"><pre class="mx_EventTile_collapsedCodeBlock"><code>pnpm i18n\n</code></pre></div>';
            render(
                captioned(
                    PICTURE,
                    "",
                    {},
                    `<div class="mx_EventTile_body markdown-body translate" dir="auto"><p>Run:</p>${code}</div>`,
                ),
            );
            const [line] = all(".line");
            const pre = line.querySelector("pre")!;
            const caption = getComputedStyle(line.querySelector(".mx_EventTile_caption")!);

            expect(timeOf(line).top).toBeGreaterThanOrEqual(box(pre).bottom);
            expect(box(line).bottom - box(pre).bottom).toBeCloseTo(
                parseFloat(getComputedStyle(pre).marginBottom) +
                    parseFloat(caption.paddingBottom) +
                    parseFloat(caption.marginBottom),
                1,
            );
        });

        it("insets the media like the reply quote above it, with a radius of 12 minus the inset", () => {
            const quote =
                '<blockquote class="mx_ReplyChain">Are you coming to the office tomorrow, at ten?</blockquote>';
            render(captioned(PICTURE, "Here's the view", { own: true, reply: quote }));
            const [line] = all(".line");
            const bubble = box(line);
            const frameElement = line.querySelector(".mx_ImageBody_container")!;
            const frame = box(frameElement);

            expect(frame.left - bubble.left).toBe(12);
            expect(bubble.right - frame.right).toBe(12);
            expect(box(line.querySelector(".mx_ReplyChain_wrapper")!).width).toBe(240);
            expect(cornerRadii(frameElement)).toEqual({ x: 4, y: 4 });
            expect(bubble.right - timeOf(line).right).toBe(12);
            expect(bubble.bottom - timeOf(line).bottom).toBe(8);
        });

        it("keeps the inset media's corners concentric with the bubble's when the padding changes", () => {
            const quote = '<blockquote class="mx_ReplyChain">Are you coming?</blockquote>';
            render(captioned(PICTURE, "Here's the view", { reply: quote }));
            document
                .querySelector<HTMLElement>(".root")!
                .style.setProperty("--event-tile-bubble-padding-inline", "4px");
            const [line] = all(".line");
            const frameElement = line.querySelector(".mx_ImageBody_container")!;

            expect(box(frameElement).left - box(line).left).toBe(4);
            expect(cornerRadii(frameElement)).toEqual({ x: 8, y: 8 });
        });

        it.each([
            ["another's", false],
            ["your own", true],
        ])(
            "holds reactions under the caption of %s picture, inset like it and within the picture's width, the time ending their row",
            (_name, own) => {
                render(captioned(PICTURE, "My desk", { own, footer: reactions(6) }));
                const line = all(".line")[0];
                const bubble = box(line);
                const chips = all(".ReactionsRowButton_reactionsRowButton").map(box);
                const time = timeOf(line);

                expect(bubble.width).toBe(240);
                expect(chips[0].left - bubble.left).toBe(12);
                expect(chips[0].top - box(line.querySelector(".mx_EventTile_caption")!).bottom).toBe(8);
                expect(bubble.bottom - chips.at(-1)!.bottom).toBe(8);
                expect(Math.max(...chips.map((chip) => chip.right))).toBeLessThanOrEqual(bubble.right - 12);
                expect(
                    Math.abs((time.top + time.bottom) / 2 - (chips.at(-1)!.top + chips.at(-1)!.bottom) / 2),
                ).toBeLessThanOrEqual(0.5);
                expect(chips.some((chip) => overlaps(chip, time))).toBe(false);
            },
        );

        it("leaves a picture without a caption as it was: no bubble, rounded by 12 all round", () => {
            render(tile(PICTURE, { lineClass: "lineMedia lineTimestampOverMedia" }));
            const [line] = all(".line");
            const frame = line.querySelector(".mx_ImageBody_container")!;

            expect(getComputedStyle(line).backgroundColor).toBe("rgba(0, 0, 0, 0)");
            expect(getComputedStyle(frame).borderRadius).toBe("12px");
            // Nor a tail, though it ends its sender's run
            expect(getComputedStyle(line, "::after").backgroundColor).toBe("rgba(0, 0, 0, 0)");
        });

        it.each([
            ["another's", false, "--event-tile-bubble-other-background"],
            ["your own", true, "--event-tile-bubble-self-background"],
        ])("gives %s captioned picture at the end of a run a tail in its bubble's color", (_name, own, color) => {
            render(captioned(PICTURE, "The view", { own }));
            const [line] = all(".line");
            const tail = getComputedStyle(line, "::after");

            expect(tail.content).not.toBe("none");
            expect(tail.backgroundColor).toBe(tokenColor(color, line));
            expect(own ? tail.right : tail.left).toBe("-6px");
        });
    });

    describe("a sticker", () => {
        it("takes Telegram's 208px box with no bubble and no rounded corners, the time badge over its bottom end", async () => {
            render(tile(sticker(208, 208), { lineClass: "lineMedia lineTimestampOverMedia" }));
            await document.querySelector("img")!.decode();
            const [line] = all(".line");
            const frame = line.querySelector(".mx_MImageBody_thumbnail_container")!;
            const art = box(frame);
            const time = timeOf(line);

            expect([art.width, art.height]).toEqual([208, 208]);
            expect(getComputedStyle(frame).borderRadius).toBe("0px");
            expect(getComputedStyle(line).backgroundColor).toBe("rgba(0, 0, 0, 0)");
            // The badge's text 12px inside the sticker's end, and a little below its box, in the space under it
            expect(art.right - time.right).toBe(12);
            expect(time.bottom - art.bottom).toBe(4);
        });

        it("fits a sticker into its box without stretching it", async () => {
            render(tile(sticker(208, 104), { lineClass: "lineMedia lineTimestampOverMedia" }));
            const image = document.querySelector("img")!;
            await image.decode();

            expect([box(image).width, box(image).height]).toEqual([208, 104]);
            expect(getComputedStyle(image).objectFit).toBe("contain");
        });
    });

    describe("audio, voice messages and files", () => {
        it.each(CARDS)(
            "make %s one bubble in the sender's color, without a frame of its own, the card 8px from its start, top and bottom",
            (_name, body) => {
                render(tile(body, { lineClass: "lineMedia" }), tile(body, { own: true, lineClass: "lineMedia" }));
                const [others, own] = all(".line");

                expect(getComputedStyle(others).backgroundColor).toBe(
                    tokenColor("--event-tile-bubble-other-background", others),
                );
                expect(getComputedStyle(own).backgroundColor).toBe(
                    tokenColor("--event-tile-bubble-self-background", own),
                );
                for (const line of [others, own]) {
                    const bubble = box(line);
                    const card = getComputedStyle(cardOf(line));
                    const cardBox = box(cardOf(line));
                    const time = timeOf(line);

                    expect(card.backgroundColor).toBe("rgba(0, 0, 0, 0)");
                    expect(card.borderTopWidth).toBe("0px");
                    expect(cardBox.left - bubble.left).toBe(8);
                    expect(cardBox.top - bubble.top).toBe(8);
                    expect(bubble.bottom - cardBox.bottom).toBe(8);
                    // The card's own padding and margins give way to the bubble's
                    expect(box(line.querySelector(".play")!).left).toBe(cardBox.left);
                    expect(bubble.right - time.right).toBe(12);
                }
            },
        );

        it.each(PLAYERS)("keep a column at the end of %s for the time, in its bottom corner", (_name, body) => {
            render(tile(body, { lineClass: "lineMedia" }), tile(body, { own: true, lineClass: "lineMedia" }));

            for (const line of all(".line")) {
                const time = timeOf(line);
                const contents = [...line.querySelectorAll(".slotBody *")].map(box).filter((rect) => rect.width > 0);

                expect(box(line).bottom - time.bottom).toBe(8);
                expect(contents.some((rect) => overlaps(rect, time))).toBe(false);
            }
        });

        it.each(CARDS)("put the caption of %s in the same bubble, with the time at its end", (_name, body) => {
            render(captioned(body, "The demo from Friday's rehearsal"), captioned(body, "Got it", { own: true }));

            for (const line of all(".line")) {
                const bubble = box(line);
                const card = box(cardOf(line));

                expect(getComputedStyle(line).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
                expect(card.left - bubble.left).toBe(8);
                expect(card.top - bubble.top).toBe(8);
                expectCaptionLikeText(line, card);
            }
        });

        it.each(PLAYERS)(
            "draw the whole focus ring of the play button of %s, which reaches into the bubble's padding",
            async (_name, body) => {
                render(
                    tile(body, { lineClass: "lineMedia" }),
                    tile(body, { own: true, lineClass: "lineMedia" }),
                    captioned(body, "The demo from Friday's rehearsal"),
                );

                for (const play of all(".play")) {
                    const { sides, ring } = await focusRingSides(play);
                    expect(sides).toEqual([ring, ring, ring, ring]);
                }
            },
        );

        it("draws the whole focus ring of an audio player, which takes the keyboard's focus for it", async () => {
            render(
                tile(AUDIO, { lineClass: "lineMedia" }),
                tile(AUDIO, { own: true, lineClass: "lineMedia" }),
                captioned(AUDIO, "The demo from Friday's rehearsal"),
            );

            for (const player of all("[role=region]")) {
                const { sides, ring } = await focusRingSides(player);
                expect(sides).toEqual([ring, ring, ring, ring]);
            }
        });

        it("end an audio player with a long name and a whole voice message where a text bubble of the same sender ends in a 320px timeline, inside it and clear of the time", () => {
            const body = audio(`rehearsal-${"take-".repeat(8)}final.ogg`);
            const fullVoice = voice(PLAYBACK_WAVEFORM_SAMPLES);
            const text = `<div class="mx_EventTile_content">${plain("Long enough to fill a bubble as wide as a bubble can be in a timeline this narrow")}</div>`;
            const senders = [false, true].map((own) => [
                tile(text, { own }),
                tile(body, { own, lineClass: "lineMedia" }),
                tile(fullVoice, { own, lineClass: "lineMedia" }),
                captioned(body, "The demo from Friday's rehearsal", { own }),
            ]);
            renderInTimeline(320, ...senders.flat());
            const timeline = box(document.querySelector("ol")!);
            const lines = all(".line");

            for (let i = 0; i < lines.length; i += senders[0].length) {
                const textBubble = box(lines[i]);
                for (const line of lines.slice(i + 1, i + senders[0].length)) {
                    const player = box(cardOf(line));

                    expect([box(line).left, box(line).right]).toEqual([textBubble.left, textBubble.right]);
                    expect(box(line).right).toBeLessThanOrEqual(timeline.right);
                    expect(player.right).toBeLessThanOrEqual(
                        box(line).right - parseFloat(getComputedStyle(line).paddingInlineEnd),
                    );
                    expect(overlaps(player, timeOf(line))).toBe(false);
                }
            }
        });

        it.each(CARDS)(
            "hold reactions under %s at a text bubble's inset, with the time ending their row rather than in a column",
            (_name, body) => {
                render(
                    tile(body, { lineClass: "lineMedia", footer: reactions(2) }),
                    tile(body, { own: true, lineClass: "lineMedia", footer: reactions(2) }),
                );

                for (const line of all(".line")) {
                    const bubble = box(line);
                    const card = box(cardOf(line));
                    const chip = box(line.querySelector(".ReactionsRowButton_reactionsRowButton")!);
                    const time = timeOf(line);

                    expect(getComputedStyle(line).paddingRight).toBe("12px");
                    expect(chip.left - bubble.left).toBe(12);
                    expect(chip.top - card.bottom).toBe(8);
                    expect(bubble.bottom - chip.bottom).toBe(8);
                    expect(bubble.right - time.right).toBe(12);
                    expect(Math.abs((time.top + time.bottom) / 2 - (chip.top + chip.bottom) / 2)).toBeLessThanOrEqual(
                        0.5,
                    );
                    expect(time.top).toBeGreaterThanOrEqual(card.bottom);
                }
            },
        );

        it.each(CARDS)("keep a reply quote above %s at a text bubble's inset", (_name, body) => {
            render(tile(body, { lineClass: "lineMedia", reply: "<blockquote>Are you coming?</blockquote>" }));
            const [line] = all(".line");

            expect(box(line.querySelector(".mx_ReplyChain_wrapper")!).left - box(line).left).toBe(12);
            expect(box(cardOf(line)).left - box(line).left).toBe(8);
        });

        it.each(CARDS)("round %s like a text bubble in the same place in its group", (_name, body) => {
            const places: TileOptions[] = [
                { last: false },
                { continuation: true },
                { own: true, last: false },
                { own: true, continuation: true },
            ];
            render(
                ...places.flatMap((place) => [
                    tile(body, { ...place, lineClass: "lineMedia" }),
                    tile(plain("Text"), place),
                ]),
            );
            const lines = all(".line");

            for (let i = 0; i < lines.length; i += 2) {
                expect(getComputedStyle(paintedBubble(lines[i])).borderRadius).toBe(
                    getComputedStyle(lines[i + 1]).borderRadius,
                );
            }
            // Where another's group ends, the corner by the avatar is the tail's, in the card's color
            const lastOfGroup = getComputedStyle(paintedBubble(lines[2]));
            expect([lastOfGroup.borderEndStartRadius, lastOfGroup.borderEndEndRadius]).toEqual(["0px", "12px"]);
            expect(getComputedStyle(paintedBubble(lines[2]), "::after").backgroundColor).toBe(
                lastOfGroup.backgroundColor,
            );
            expect(lastOfGroup.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
        });
    });

    describe("a file bubble", () => {
        const withCaption = (name: string): string => captionContent(file(name), plain("Ok"));

        /** How many lines the file's name takes before it's cut short to one. */
        function nameLines(line: Element): number {
            const range = document.createRange();
            range.selectNodeContents(line.querySelector(".MediaPreviewComponents_header")!);
            return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
        }

        it.each([
            ["without a caption", file],
            ["with a caption", withCaption],
        ])("is Telegram's 268px wide for a short name, %s, and the card fills it", (_name, body) => {
            render(
                tile(body("q3.pdf"), { lineClass: "lineMedia" }),
                tile(body("q3.pdf"), { own: true, lineClass: "lineMedia" }),
            );

            for (const line of all(".line")) {
                const card = box(cardOf(line));
                expect(box(line).width).toBe(268);
                expect(card.left - box(line).left).toBe(8);
                expect(box(line).right - card.right).toBe(parseFloat(getComputedStyle(line).paddingInlineEnd));
            }
        });

        it("grows with a longer name and shows it whole", () => {
            render(tile(file("annual-report-for-the-board-meeting.pdf"), { lineClass: "lineMedia" }));
            const [line] = all(".line");

            expect(box(line).width).toBeGreaterThan(268);
            expect(nameLines(line)).toBe(1);
            expect(box(line).width).toBeLessThan(box(line.closest("li")!).width * 0.7);
        });

        it("is as wide as a text bubble's widest content with an audio bubble's padding and time column for a name too long for it, and cuts the name short only there", () => {
            const name = `quarterly-report-${"and-appendix-".repeat(12)}final.pdf`;
            render(
                tile(file(name), { lineClass: "lineMedia" }),
                tile(plain(name.replaceAll("-", " "))),
                tile(AUDIO, { lineClass: "lineMedia" }),
            );
            const [fileLine, textLine, audioLine] = all(".line");
            const audio = getComputedStyle(audioLine);

            // A text bubble's widest content, with an audio bubble's padding and its column for the time
            expect(box(fileLine).width).toBeCloseTo(
                parseFloat(getComputedStyle(textLine).width) +
                    parseFloat(audio.paddingInlineStart) +
                    parseFloat(audio.paddingInlineEnd),
                2,
            );
            expect(nameLines(fileLine)).toBeGreaterThan(1);
        });

        /** The text of the file's size, its line's box, and where the line's room for text ends. */
        function sizeOf(line: Element): { text: DOMRect; line: DOMRect; textEnd: number } {
            const size = line.querySelector(".MediaPreviewComponents_body")!;
            const [text] = textBoxes(size);
            return {
                text,
                line: box(size),
                textEnd: box(size).right - parseFloat(getComputedStyle(size).paddingInlineEnd),
            };
        }

        it.each([
            ["another's", false],
            ["your own", true],
        ])(
            "puts the time at the end of the file's size in %s bubble, as at the end of a text bubble's last line",
            (_name, own) => {
                render(tile(file("annual-report.pdf"), { own, lineClass: "lineMedia" }));
                const [line] = all(".line");
                const bubble = box(line);
                const size = sizeOf(line);
                const timeSlot = box(line.querySelector(".slotTimestamp")!);
                const time = timeOf(line);

                // No column for the time: the card ends where a caption does
                expect(bubble.right - box(cardOf(line)).right).toBe(12);
                expect(bubble.right - time.right).toBe(12);
                expect(timeSlot.bottom).toBe(size.line.bottom);
                expect(timeSlot.height).toBe(size.line.height);
                // The size's line runs to the card's end and keeps the time's room and its 8px gap free
                expect(size.line.right).toBe(box(cardOf(line)).right);
                expect(time.left - size.textEnd).toBeGreaterThanOrEqual(8);
                expect(time.left - size.text.right).toBeGreaterThanOrEqual(8);
            },
        );

        it.each(["", "20px", "36px"])(
            "puts the time on the baseline of the file's size at the root font size %s",
            (fontSize) => {
                document.documentElement.style.fontSize = fontSize;
                render(tile(file("annual-report.pdf"), { lineClass: "lineMedia" }));
                const [line] = all(".line");
                const time = baselineOf(line.querySelector(".slotTimestamp > *")!);

                expect(
                    Math.abs(time - baselineOf(line.querySelector(".MediaPreviewComponents_body")!)),
                ).toBeLessThanOrEqual(0.5);
            },
        );

        it.each([
            ["the download button", [fileButton("Download")]],
            ["the viewer's and the download buttons", [fileButton("Open"), fileButton("Download")]],
        ])(
            "runs the name's line to %s, 36px and centered on it, the icons ending where the time does",
            (_name, buttons) => {
                render(tile(file("annual-report.pdf", buttons), { lineClass: "lineMedia" }));
                const [line] = all(".line");
                const name = box(line.querySelector(".MediaPreviewComponents_header")!);
                const icons = all(".MediaPreviewComponents_button svg").map(box);
                const time = timeOf(line);

                expect(icons[0].left - name.right).toBeGreaterThanOrEqual(8);
                expect(box(line.querySelector(".MediaPreviewComponents_buttonGroup")!).left - name.right).toBe(8);
                for (const element of all(".MediaPreviewComponents_button")) {
                    const button = box(element);
                    expect([button.width, button.height]).toEqual([36, 36]);
                    expect(button.top + button.height / 2).toBe(name.top + name.height / 2);
                    expect(box(line).right - button.right).toBeGreaterThanOrEqual(4);
                    // The whole of it takes a click: neither the event's content nor the time's box cuts it short
                    for (const [x, y] of [
                        [button.left + 1, button.top + 1],
                        [button.right - 1, button.top + 1],
                        [button.left + 1, button.bottom - 1],
                        [(button.left + button.right) / 2, button.bottom - 1],
                        [button.right - 1, button.bottom - 1],
                    ]) {
                        expect(document.elementFromPoint(x, y)?.closest("button")).toBe(element);
                    }
                }
                // The end of the bubble's content: the last icon and the time end 12px from the bubble's end
                expect(icons.at(-1)!.right).toBe(time.right);
                // The icons as far apart as on the card in the other layouts
                for (let i = 1; i < icons.length; i++) expect(icons[i].left - icons[i - 1].right).toBe(24);
                expect(icons.at(-1)!.bottom).toBeLessThanOrEqual(time.top);
                // The time keeps its own clicks
                const timeCenter = document.elementFromPoint(
                    (time.left + time.right) / 2,
                    (time.top + time.bottom) / 2,
                );
                expect(timeCenter?.closest(".slotTimestamp")).not.toBeNull();
            },
        );

        it("keeps the name's line and the size's centered beside the icon", () => {
            render(tile(file("annual-report.pdf"), { lineClass: "lineMedia" }));
            const [line] = all(".line");
            const icon = box(line.querySelector(".MediaPreviewComponents_icon")!);
            const name = box(line.querySelector(".MediaPreviewComponents_header")!);
            const size = sizeOf(line).line;

            expect(name.left - icon.right).toBe(12);
            expect(size.left).toBe(name.left);
            expect(size.top).toBe(name.bottom);
            expect(name.top - icon.top).toBe(icon.bottom - size.bottom);
        });

        it("keeps the icon centered beside the two lines and the time on the size's line when they outgrow the icon", () => {
            // Element's largest font size, where the name's and the size's lines are taller than the 44px icon
            document.documentElement.style.fontSize = "36px";
            render(tile(file("annual-report.pdf"), { lineClass: "lineMedia" }));
            const [line] = all(".line");
            const icon = box(line.querySelector(".MediaPreviewComponents_icon")!);
            const name = box(line.querySelector(".MediaPreviewComponents_header")!);
            const size = sizeOf(line).line;

            expect(size.bottom - name.top).toBeGreaterThan(icon.height);
            expect(icon.top - name.top).toBe(size.bottom - icon.bottom);
            expect(box(line.querySelector(".slotTimestamp")!).bottom).toBe(size.bottom);
            expect(box(line).bottom - size.bottom).toBe(8);
        });

        it.each([
            ["another's", false],
            ["your own", true],
        ])(
            "shows a name the column for the time would have cut short in %s bubble on a 420px timeline",
            (_name, own) => {
                renderAt(420, tile(file("annual-report.pdf"), { own, lineClass: "lineMedia" }));
                const [line] = all(".line");

                expect(nameLines(line)).toBe(1);
            },
        );
    });

    describe("link previews", () => {
        const SHORT = 'Notes: <a href="https://element.io/blog/">https://element.io/blog/</a>';
        const LONG =
            "Release notes are up, with everything that changed in threads and the new notification settings: " +
            '<a href="https://element.io/blog/">https://element.io/blog/</a>';

        it.each([
            ["one card under a short message", SHORT, 1, false],
            ["two cards under a short message", SHORT, 2, false],
            ["one card under a long message", LONG, 1, false],
            ["two cards under a long own message", LONG, 2, true],
        ])("put the timestamp under %s, at the bubble's end", (_name, text, cards, own) => {
            render(withPreviews(text, cards, { own }));
            const [line] = all(".line");
            const bubble = box(line);
            const lastCard = box(all(".MediaPreviewTile_tile").at(-1)!);
            const timeSlot = box(line.querySelector(".slotTimestamp")!);
            const time = timeOf(line);

            expect(time.top).toBeGreaterThanOrEqual(lastCard.bottom);
            expect(bubble.right - time.right).toBe(12);
            expect(bubble.bottom - time.bottom).toBe(8);
            expect(timeSlot.top - lastCard.bottom).toBeGreaterThanOrEqual(0);
            expect(timeSlot.top - lastCard.bottom).toBeLessThanOrEqual(1);
            expect(getComputedStyle(line).paddingInlineEnd).toBe("12px");
        });

        it("keeps a bubble with a card as wide as the card and the bubble's padding", () => {
            render(withPreviews(SHORT, 1));
            const [line] = all(".line");
            const card = box(all(".MediaPreviewTile_tile")[0]);

            // 12px padding plus the body's 1px on each side
            expect(box(line).right - card.right).toBe(13);
            expect(card.left - box(line).left).toBe(13);
        });

        it("put the timestamp beside the button that shows more of them, with no row of its own", () => {
            render(withPreviews(SHORT, 2, {}, true));
            const [line] = all(".line");
            const bubble = box(line);
            const showMore = box(line.querySelector(".MediaPreviewGroupView_toggleButton")!);
            const time = timeOf(line);

            // The group's 4px margin, the body's 1px and the bubble's 8px padding, but no line for the timestamp
            expect(bubble.bottom - showMore.bottom).toBeLessThan(22);
            expect(time.top).toBeGreaterThanOrEqual(box(all(".MediaPreviewTile_tile").at(-1)!).bottom);
            expect(bubble.right - time.right).toBe(12);
            expect(overlaps(showMore, time)).toBe(false);
        });
    });

    describe("links", () => {
        const link = '<a href="https://telegram.org">telegram.org</a>';
        const formatted = `<div class="mx_EventTile_content"><div class="mx_EventTile_body markdown-body"><p>See ${link}</p></div></div>`;
        const linked = `<div class="mx_EventTile_content"><div class="mx_EventTile_body LinkedText_container">See ${link}</div></div>`;

        it("are the accent's step for gray in other people's bubbles, in formatted text and in linkified text", () => {
            render(tile(formatted), tile(linked));
            const links = all("a[href]");

            expect(links).toHaveLength(2);
            for (const element of links) {
                expect(getComputedStyle(element).color).toBe(tokenColor("--tl-color-text-accent-on-gray", element));
            }
        });

        it("are white and underlined in your own, whose fill is the accent", () => {
            render(tile(formatted, { own: true }), tile(linked, { own: true }));
            const links = all("a[href]");

            expect(links).toHaveLength(2);
            for (const element of links) {
                expect(getComputedStyle(element).color).toBe("rgb(255, 255, 255)");
                expect(getComputedStyle(element).textDecorationLine).toBe("underline");
            }
        });
    });

    describe("the band behind a selected or highlighted message", () => {
        it.each([
            ["selected", "stateSelected"],
            ["highlighted", "stateHighlighted"],
        ])("keeps the avatar beside another person's %s bubble clear of the band's start", (_name, state) => {
            render(lastOfRun([state]));
            const row = document.querySelector(".root")!;
            const band = bandOf(row);
            const avatarBox = box(row.querySelector(".slotAvatar > *")!);

            expect(getComputedStyle(row, "::before").backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
            // At least the 8px the avatar keeps from the bubble
            expect(avatarBox.left - band.left).toBeGreaterThanOrEqual(8);
            // The bubble stays 40px into the timeline, and the band 1px above and below the row: the bubbles of a run
            // are only 2px apart
            expect(box(row.querySelector(".line")!).left - box(document.querySelector("ol")!).left).toBe(40);
            expect(box(row).top - band.top).toBe(1);
            expect(band.bottom - box(row).bottom).toBe(1);
        });

        it("mirrors the band in right-to-left text, where the avatar is on the right", () => {
            render(lastOfRun(["stateSelected"]));
            const list = document.querySelector("ol")!;
            const row = document.querySelector(".root")!;
            const avatarElement = row.querySelector(".slotAvatar > *")!;
            const leftToRight = { list: box(list), band: bandOf(row), avatar: box(avatarElement) };

            list.dir = "rtl";
            const band = bandOf(row);

            expect(band.right - box(avatarElement).right).toBe(leftToRight.avatar.left - leftToRight.band.left);
            expect(box(list).right - band.right).toBe(leftToRight.band.left - leftToRight.list.left);
            expect(band.left - box(list).left).toBe(leftToRight.list.right - leftToRight.band.right);
        });

        it("starts and ends the band of a row between the bubble columns where a message's band does", () => {
            render(
                lastOfRun(["stateSelected"]),
                `<li class="root mx_EventTile layoutBubble stateAlignedBetweenBubbles stateSelected">
                    <div class="line mx_EventTile_line"><div class="slotBody">${plain("Alice started a call")}</div></div>
                </li>`,
            );
            const [message, between] = all(".root").map(bandOf);

            expect(between.left).toBe(message.left);
            expect(between.right).toBe(message.right);
        });

        it("keeps the avatar beside another person's selected bubble in the thread view clear of the band's start", () => {
            renderAt(380, lastOfRun(["stateSelected"], true));
            const row = document.querySelector(".root")!;
            const avatarBox = box(row.querySelector(".slotAvatar > *")!);

            expect(avatarBox.width).toBe(32);
            expect(avatarBox.left - bandOf(row).left).toBeGreaterThanOrEqual(8);
            expect(box(row.querySelector(".line")!).left - box(document.querySelector("ol")!).left).toBe(40);
        });
    });

    describe("informational rows", () => {
        function initialOffset(avatarElement: Element): number {
            const range = document.createRange();
            range.selectNodeContents(avatarElement);
            const text = range.getBoundingClientRect();
            const circle = box(avatarElement);
            return (text.top + text.bottom) / 2 - (circle.top + circle.bottom) / 2;
        }

        it.each([
            ["span", "bubble", "layoutBubble" as const, false],
            ["button", "bubble", "layoutBubble" as const, true],
            ["span", "modern", "layoutGroup" as const, false],
            ["button", "modern", "layoutGroup" as const, true],
        ])(
            "draw the initial of an avatar that is a %s in the middle of its 14px circle in the %s layout",
            (_element, _name, layout, clickable) => {
                render(infoRow(layout, clickable));
                const avatarElement = document.querySelector(".slotAvatar > *")!;

                expect(avatarElement.tagName).toBe(clickable ? "BUTTON" : "SPAN");
                expect(box(avatarElement).width).toBe(14);
                expect(box(avatarElement).height).toBe(14);
                expect(Math.abs(initialOffset(avatarElement))).toBeLessThanOrEqual(0.5);
            },
        );
    });
});
