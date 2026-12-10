/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../../../telement/tokens.css";
import React, { type JSX } from "react";
import { render, screen } from "@test-utils";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { RoomListItemView, type RoomListItemViewSnapshot } from "./RoomListItemView";
import { useMockedViewModel } from "../../../../core/viewmodel";
import { defaultSnapshot } from "./default-snapshot";
import { mockedActions } from "./mocked-actions";
import styles from "./RoomListItemView.module.css";

const TWO_LINES =
    "Has anyone tried the new release? The room list looks very different now, with two lines of preview and more";

/** A preview with no spaces, which can only break between letters. */
const UNBROKEN = "abcdefghij".repeat(30);

const unread = {
    ...defaultSnapshot.notification,
    hasAnyNotificationOrActivity: true,
    isNotification: true,
    hasUnreadCount: true,
    count: 3,
};

interface RowProps extends Partial<RoomListItemViewSnapshot> {
    isSelected?: boolean;
    /** What the app draws as the avatar, instead of a 48px box */
    avatar?: JSX.Element;
}

function Row({ isSelected = false, avatar, ...overrides }: RowProps): JSX.Element {
    const vm = useMockedViewModel({ ...defaultSnapshot, ...overrides }, mockedActions);
    return (
        <RoomListItemView
            vm={vm}
            isSelected={isSelected}
            isFocused={false}
            onFocus={() => {}}
            renderAvatar={() => avatar ?? <div data-testid="avatar" style={{ width: "48px", height: "48px" }} />}
            role="option"
        />
    );
}

/** A row in a 370px room list panel, the default width. */
function renderRow(props: RowProps = {}, dir: "ltr" | "rtl" = "ltr"): HTMLElement {
    render(
        <div role="listbox" aria-label="Rooms" dir={dir} style={{ width: "370px" }}>
            <Row {...props} />
        </div>,
    );
    return screen.getByRole("option");
}

function rect(element: Element): DOMRect {
    return element.getBoundingClientRect();
}

function part(row: HTMLElement, className: string): HTMLElement {
    return row.querySelector<HTMLElement>(`.${className}`)!;
}

/** The color a token resolves to in `scope`, such as a theme's container. */
function colorOf(token: string, scope: Element = document.body): string {
    const probe = document.createElement("div");
    probe.style.color = `var(${token})`;
    scope.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
}

/**
 * What `read` returns while the left mouse button is held on `target`. Through CDP, because userEvent can only click,
 * which releases the button before the test can look at it. The test runs in an iframe of the page CDP drives.
 */
async function whilePressed<T>(target: HTMLElement, read: () => T): Promise<T> {
    const frame = window.frameElement!.getBoundingClientRect();
    const scale = frame.width / document.documentElement.clientWidth;
    const box = target.getBoundingClientRect();
    const x = frame.left + (box.left + box.width / 2) * scale;
    const y = frame.top + (box.top + box.height / 2) * scale;
    await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp().send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    try {
        expect(target.matches(":active")).toBe(true);
        return read();
    } finally {
        await cdp().send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    }
}

/** The background of `element` while the left mouse button is held on `target`. */
async function pressedFill(target: HTMLElement, element: HTMLElement): Promise<string> {
    return whilePressed(target, () => getComputedStyle(element).backgroundColor);
}

/** WCAG's contrast ratio between the opaque `color` and `fill`, which may be translucent, drawn over `under`. */
function contrastOn(color: string, fill: string, under: string): number {
    const channels = (value: string): number[] => value.match(/[\d.]+/g)!.map(Number);
    const [red, green, blue, alpha = 1] = channels(fill);
    const below = channels(under);
    const background = [red, green, blue].map((channel, i) => channel * alpha + below[i] * (1 - alpha));
    const luminance = (rgb: number[]): number => {
        const [r, g, b] = rgb.map((channel) => {
            const value = channel / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [lighter, darker] = [luminance(channels(color)), luminance(background)].sort((a, b) => b - a);
    return (lighter + 0.05) / (darker + 0.05);
}

/** The vertical center of the n-th line (from 0) of an element whose lines are `lineHeight` tall. */
function lineCenter(element: Element, line: number, lineHeight: number): number {
    return rect(element).top + (line + 0.5) * lineHeight;
}

function center(element: Element): number {
    const { top, height } = rect(element);
    return top + height / 2;
}

/** The height of one preview line at the default font size. */
const PREVIEW_LINE = 16.25;

/** The height of the preview's lines, without the padding that keeps the badges' overflow inside its clip. */
function linesHeight(preview: HTMLElement): number {
    return rect(preview).height - parseFloat(getComputedStyle(preview).paddingBottom);
}

interface TextLine {
    top: number;
    left: number;
    right: number;
}

/**
 * Where each line of the preview's own text starts and ends, from its text alone: neither the badges floated into it
 * nor the full-width float that starts the lines the clamp hides.
 */
function textLines(preview: Element): TextLine[] {
    const decoration = preview.querySelector(`.${styles.notificationDecoration}`)!;
    const walker = document.createTreeWalker(preview, NodeFilter.SHOW_TEXT);
    const lines = new Map<number, TextLine>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (decoration.contains(node)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) {
            if (box.width < 1) continue;
            // A line's boxes (the sender's name, the text) can start a fraction of a pixel apart
            const key = Math.round(box.top / 8);
            const line = lines.get(key) ?? { top: Infinity, left: Infinity, right: -Infinity };
            lines.set(key, {
                top: Math.min(line.top, box.top),
                left: Math.min(line.left, box.left),
                right: Math.max(line.right, box.right),
            });
        }
    }
    return [...lines.entries()].sort(([a], [b]) => a - b).map(([, line]) => line);
}

/** The vertical center of the plate's bottom line: the second of the two preview lines. */
function bottomLineCenter(row: HTMLElement, scale = 1): number {
    return rect(part(row, styles.text)).bottom - (PREVIEW_LINE * scale) / 2;
}

/** The baseline of a badge's digits: the bottom of an empty inline block put on their line. */
function baselineOf(badge: Element): number {
    const probe = document.createElement("span");
    probe.style.display = "inline-block";
    badge.append(probe);
    const baseline = rect(probe).bottom;
    probe.remove();
    return baseline;
}

/** The cap height of an element's font. */
function capHeightOf(element: Element): number {
    const probe = document.createElement("span");
    probe.style.cssText = "position: absolute; display: block; block-size: 1cap;";
    element.append(probe);
    const height = rect(probe).height;
    probe.remove();
    return height;
}

const none = defaultSnapshot.notification;

describe("Room list item layout", () => {
    beforeAll(async () => {
        await document.fonts.load("500 15px Inter");
        await document.fonts.load("400 13px Inter");
        await document.fonts.load("600 11px Inter");
    });

    afterEach(() => {
        document.documentElement.style.fontSize = "";
    });

    it("is a 72px row holding a 64px plate inset 4px on every side, rounded as a row", () => {
        const row = renderRow({ messagePreview: TWO_LINES });
        const plate = part(row, styles.container);

        expect(rect(row).height).toBe(72);
        expect(rect(plate).height).toBe(64);
        expect(rect(plate).top - rect(row).top).toBe(4);
        expect(rect(row).bottom - rect(plate).bottom).toBe(4);
        expect(rect(plate).left - rect(row).left).toBe(4);
        expect(rect(row).right - rect(plate).right).toBe(4);
        expect(getComputedStyle(plate).borderRadius).toBe("8px");
    });

    it("puts the 48px avatar 8px from the plate's start, top and bottom, and the text 12px after it", () => {
        const row = renderRow({ messagePreview: TWO_LINES });
        const plate = rect(part(row, styles.container));
        const avatar = rect(screen.getByTestId("avatar"));

        expect(avatar.width).toBe(48);
        expect(avatar.left - plate.left).toBe(8);
        expect(avatar.top - plate.top).toBe(8);
        expect(plate.bottom - avatar.bottom).toBe(8);
        expect(rect(part(row, styles.text)).left - avatar.right).toBe(12);
    });

    it.each([
        ["a two-line preview", { messagePreview: TWO_LINES }],
        ["a one-line preview", { messagePreview: "bump" }],
        ["no preview", { messagePreview: undefined, messagePreviewSender: undefined }],
    ])("keeps the name, time and two preview lines centered in the plate with %s", (_, props) => {
        const row = renderRow({ ...props, notification: unread });
        const plate = rect(part(row, styles.container));
        const text = rect(part(row, styles.text));

        expect(rect(row).height).toBe(72);
        // 18.75px of name and 2 × 16.25px of preview
        expect(text.height).toBe(51.25);
        expect(text.top - plate.top).toBeCloseTo(plate.bottom - text.bottom, 5);
        // The name sits at the top of the block, so names line up from row to row
        expect(rect(screen.getByTestId("room-name")).top).toBe(text.top);
        expect(center(screen.getByText("12:41"))).toBeCloseTo(center(part(row, styles.titleRow)), 5);
    });

    it("keeps the name's line and the row at their height with a user status emoji after the name", () => {
        const row = renderRow({ messagePreview: TWO_LINES, userStatus: { emoji: "🌴", text: "On holiday" } });
        const plate = rect(part(row, styles.container));
        const avatar = rect(screen.getByTestId("avatar"));

        expect(screen.getByText("🌴")).toBeVisible();
        expect(rect(part(row, styles.titleRow)).height).toBe(18.75);
        expect(rect(part(row, styles.text)).height).toBe(51.25);
        expect(rect(row).height).toBe(72);
        expect(plate.height).toBe(64);
        expect(avatar.top - plate.top).toBe(8);
        expect(plate.bottom - avatar.bottom).toBe(8);
    });

    it("centers the badges on the second preview line when the preview wraps", () => {
        const row = renderRow({ messagePreview: TWO_LINES, notification: unread });
        const preview = part(row, styles.preview);

        expect(linesHeight(preview)).toBe(32.5);
        expect(center(screen.getByText("3"))).toBeCloseTo(lineCenter(preview, 1, PREVIEW_LINE), 5);
    });

    it.each([
        ["a one-line preview", { messagePreview: "bump" }],
        ["someone typing", { typing: "Grace is typing …" }],
        ["no preview", { messagePreview: undefined, messagePreviewSender: undefined }],
    ])("puts the badges on the plate's bottom line, not under the time, with %s", (_, props) => {
        const row = renderRow({ ...props, notification: unread });

        expect(center(screen.getByText("3"))).toBeCloseTo(bottomLineCenter(row), 5);
        // The preview stays on the line under the name
        const preview = part(row, styles.preview);
        if (preview) expect(rect(preview).top).toBe(rect(part(row, styles.titleRow)).bottom);
    });

    it.each([
        [
            "the @ of a mention without a count",
            { notification: { ...none, hasAnyNotificationOrActivity: true, isMention: true } },
            (row: HTMLElement) => row.querySelector("[data-badge]")!,
        ],
        [
            "a muted room's count",
            { notification: { ...unread, muted: true } },
            (row: HTMLElement) => row.querySelector("[data-badge]")!,
        ],
        [
            "an invite",
            { notification: { ...none, hasAnyNotificationOrActivity: true, invited: true } },
            (row: HTMLElement) => row.querySelector("[data-testid='notification-decoration'] svg")!,
        ],
        [
            "a call",
            { notification: { ...none, callType: "video" as const } },
            (row: HTMLElement) => row.querySelector("[data-testid='notification-decoration'] svg")!,
        ],
        [
            "the activity dot",
            { notification: { ...none, hasAnyNotificationOrActivity: true, isActivityNotification: true } },
            (row: HTMLElement) => row.querySelector("[data-unread-dot]")!,
        ],
        ["a pinned room's pin", { isFavourite: true }, () => screen.getByTestId("pinned-icon")],
    ])("puts %s on the plate's bottom line with a one-line preview", (_, props, find) => {
        const row = renderRow({ messagePreview: "bump", ...props });

        expect(center(find(row))).toBeCloseTo(bottomLineCenter(row), 5);
    });

    it("makes room for the badges on both preview lines, 6px before them, as in Telegram for macOS", () => {
        // Letters with nowhere else to break fill each line to within a letter of its end
        const row = renderRow({ messagePreview: UNBROKEN, messagePreviewSender: undefined, notification: unread });
        const badgeStart = rect(screen.getByText("3")).left;
        const lines = textLines(part(row, styles.preview));

        // The first line keeps clear of the badge, which is taller than the second line and reaches into the first
        expect(rect(screen.getByText("3")).top).toBeLessThan(rect(part(row, styles.preview)).top + PREVIEW_LINE);
        for (const { right } of lines.slice(0, 2)) {
            expect(right).toBeLessThanOrEqual(badgeStart - 6);
            expect(right).toBeGreaterThan(badgeStart - 6 - 20);
        }
        // The badge stays whole, and the lines the clamp hides start below it
        const preview = part(row, styles.preview);
        expect(rect(screen.getByText("3")).bottom).toBeLessThanOrEqual(rect(preview).bottom);
        expect(lines.length).toBeGreaterThan(2);
    });

    it("runs both preview lines to the plate's padding without badges", () => {
        const row = renderRow({ messagePreview: UNBROKEN, messagePreviewSender: undefined });
        const contentEnd = rect(part(row, styles.container)).right - 8;
        const [first, second] = textLines(part(row, styles.preview));

        expect(first.right).toBeGreaterThan(contentEnd - 10);
        expect(second.right).toBeGreaterThan(contentEnd - 20);
        expect(Math.max(first.right, second.right)).toBeLessThanOrEqual(contentEnd);
    });

    it.each([
        ["a one-line preview", "bump"],
        ["a two-line preview", UNBROKEN],
    ])("keeps %s in its place whether a badge or a pin is shown or not", (_, messagePreview) => {
        render(
            <div role="listbox" aria-label="Rooms" style={{ width: "370px" }}>
                <Row messagePreview={messagePreview} messagePreviewSender={undefined} />
                <Row messagePreview={messagePreview} messagePreviewSender={undefined} notification={unread} />
                <Row messagePreview={messagePreview} messagePreviewSender={undefined} isFavourite={true} />
            </div>,
        );
        const [plain, unreadRow, pinned] = screen.getAllByRole("option").map((row) => {
            const preview = part(row, styles.preview);
            const [first] = textLines(preview);
            return { preview: rect(preview).top - rect(row).top, firstLine: first.top - rect(row).top };
        });

        // The first line starts at the top of the preview, right under the name
        expect(plain.firstLine).toBeCloseTo(plain.preview, 0);
        expect(unreadRow).toEqual(plain);
        expect(pinned).toEqual(plain);
    });

    it("clamps the preview to two lines with an ellipsis", () => {
        const row = renderRow({ messagePreview: `${TWO_LINES} ${TWO_LINES} ${TWO_LINES}` });
        const preview = part(row, styles.preview);

        expect(linesHeight(preview)).toBe(32.5);
        expect(preview.scrollHeight).toBeGreaterThan(preview.clientHeight);
        expect(getComputedStyle(preview).webkitLineClamp).toBe("2");
    });

    it("shows the 24px more options button in the time's place on hover without moving the name", async () => {
        const row = renderRow({ name: "Loooooooooooooooooooooooooooooooooooooong name", notification: unread });
        const name = screen.getByTestId("room-name");
        const time = screen.getByText("12:41");
        const nameWidth = rect(name).width;
        const timeEnd = rect(time).right;

        await userEvent.hover(row);
        const button = screen.getByRole("button", { name: "More Options" });

        expect(button).toBeVisible();
        expect(getComputedStyle(time).visibility).toBe("hidden");
        expect(rect(name).width).toBe(nameWidth);
        expect(rect(button).width).toBe(24);
        // Past the time's end, as far from the plate's end as from its top
        expect(rect(button).right).toBeGreaterThan(timeEnd);
        expect(rect(part(row, styles.container)).right - rect(button).right).toBeCloseTo(
            rect(button).top - rect(part(row, styles.container)).top,
            1,
        );
        expect(center(button)).toBeCloseTo(center(part(row, styles.titleRow)), 5);
        expect(screen.getByText("3")).toBeVisible();
        expect(getComputedStyle(part(row, styles.preview)).color).toBe(colorOf("--cpd-color-text-secondary"));
        expect(getComputedStyle(part(row, styles.container)).backgroundColor).toBe(
            colorOf("--cpd-color-bg-action-tertiary-hovered"),
        );
    });

    it("draws the more options button's dots in the gray of the header's icons, darker when it is hovered", async () => {
        const row = renderRow();
        await userEvent.hover(row);
        const button = screen.getByRole("button", { name: "More Options" });
        const dots = button.querySelector("svg")!;

        expect(getComputedStyle(dots).fill).toBe(colorOf("--cpd-color-icon-secondary"));
        await userEvent.hover(button);
        expect(getComputedStyle(dots).fill).toBe(colorOf("--cpd-color-icon-primary"));
    });

    it("keeps the name 8px from the time and the plate's padding after the time", () => {
        const row = renderRow({ name: "Loooooooooooooooooooooooooooooooooooooong name" });
        const plate = rect(part(row, styles.container));
        const time = rect(screen.getByText("12:41"));

        expect(time.left - rect(screen.getByTestId("room-name")).right).toBe(8);
        expect(plate.right - time.right).toBe(8);
    });

    it("puts the check 2px before the time, centered on its line, in the accent color", () => {
        const row = renderRow({ lastMessageState: "read", messagePreviewSender: "You" });
        const plate = rect(part(row, styles.container));
        const check = screen.getByTestId("last-message-read");
        const time = rect(screen.getByText("12:41"));

        expect(rect(check).width).toBe(16);
        expect(time.left - rect(check).right).toBe(2);
        expect(plate.right - time.right).toBe(8);
        expect(center(check)).toBeCloseTo(center(part(row, styles.titleRow)), 5);
        expect(getComputedStyle(check).color).toBe(colorOf("--cpd-color-icon-accent-primary"));
    });

    it("draws the icons on the selected room's avatar in the plate's white", () => {
        renderRow({
            isSelected: true,
            avatar: (
                <div>
                    <svg data-testid="public-icon" color="var(--cpd-color-icon-info-primary)" />
                </div>
            ),
        });

        expect(getComputedStyle(screen.getByTestId("public-icon")).color).toBe(colorOf("--tl-color-on-selection"));
    });

    it("draws the sending clock at 12px in the checks' 16px slot, so it looks as big as they do", () => {
        const row = renderRow({ lastMessageState: "sending", messagePreviewSender: "You" });
        const clock = rect(screen.getByTestId("last-message-sending"));
        const time = rect(screen.getByText("12:41"));

        expect([clock.width, clock.height]).toEqual([12, 12]);
        // 2px on each side make up the 16px a check takes, 2px before the time
        expect([time.left - clock.right, clock.left]).toEqual([4, time.left - 2 - 16 + 2]);
        expect(center(screen.getByTestId("last-message-sending"))).toBeCloseTo(center(part(row, styles.titleRow)), 5);
    });

    it("hides the check with the time when the more options button takes its place", async () => {
        const row = renderRow({ lastMessageState: "sent", messagePreviewSender: "You" });

        await userEvent.hover(row);

        expect(getComputedStyle(screen.getByTestId("last-message-sent")).visibility).toBe("hidden");
    });

    it("shows the draft label in red, and on the selected plate in white", () => {
        const { unmount } = render(<Row draft="See you at nine" />);
        expect(getComputedStyle(screen.getByText("Draft:")).color).toBe(colorOf("--cpd-color-text-critical-primary"));
        unmount();

        render(<Row isSelected={true} lastMessageState="read" messagePreviewSender="You" />);
        expect(getComputedStyle(screen.getByTestId("last-message-read")).color).toBe(
            colorOf("--tl-color-on-selection"),
        );
    });

    it("fills the selected plate with the accent and puts everything on it in white", () => {
        const row = renderRow({
            isSelected: true,
            isFavourite: false,
            notification: { ...unread, isMention: true, isNotification: false, muted: true },
        });
        const plate = part(row, styles.container);
        const onSolid = colorOf("--tl-color-on-selection");
        const accent = colorOf("--tl-color-bg-selection");

        expect(onSolid).toBe("rgb(255, 255, 255)");
        expect(accent).toBe(colorOf("--cpd-color-bg-accent-rest"));

        expect(getComputedStyle(plate).backgroundColor).toBe(accent);
        for (const element of [
            screen.getByTestId("room-name"),
            screen.getByText("Alice:"),
            part(row, styles.preview),
            screen.getByText("12:41"),
        ]) {
            expect(getComputedStyle(element).color).toBe(onSolid);
        }
        expect(getComputedStyle(screen.getByTestId("muted-icon")).fill).toBe(onSolid);
        // The counter and the @ are inverted, a muted room's counter too
        const counter = screen.getByText("3");
        const mention = counter.previousElementSibling!;
        for (const badge of [counter, mention]) {
            expect(getComputedStyle(badge).backgroundColor).toBe(onSolid);
            expect(getComputedStyle(badge).color).toBe(accent);
        }
        expect(getComputedStyle(mention.querySelector("svg")!).fill).toBe(accent);
    });

    it("turns the selected plate to the hovered accent on hover", async () => {
        const row = renderRow({ isSelected: true, notification: unread });
        await userEvent.hover(row);

        const hovered = colorOf("--tl-color-bg-selection-hovered");
        expect(hovered).toBe(colorOf("--cpd-color-bg-accent-hovered"));
        expect(getComputedStyle(part(row, styles.container)).backgroundColor).toBe(hovered);
        expect(getComputedStyle(screen.getByText("3")).color).toBe(hovered);
    });

    it("presses the plate a step past its hover fill", async () => {
        const row = renderRow();
        expect(await pressedFill(row, part(row, styles.container))).toBe(
            colorOf("--cpd-color-bg-action-secondary-pressed"),
        );
    });

    it("presses the selected plate a step past its hovered accent", async () => {
        const row = renderRow({ isSelected: true });
        expect(await pressedFill(row, part(row, styles.container))).toBe(colorOf("--tl-color-bg-selection-pressed"));
        expect(colorOf("--tl-color-bg-selection-pressed")).toBe(colorOf("--cpd-color-bg-accent-pressed"));
    });

    it("presses only the more options button when it is pressed, not the row's plate", async () => {
        const row = renderRow();
        await userEvent.hover(row);
        const more = screen.getByRole("button", { name: "More Options" });

        expect(await pressedFill(more, part(row, styles.container))).toBe(
            colorOf("--cpd-color-bg-action-tertiary-hovered"),
        );
    });

    describe.each(["cpd-theme-light", "cpd-theme-dark", "cpd-theme-light-hc", "cpd-theme-dark-hc"])(
        "the more options button in %s",
        (theme) => {
            interface Button {
                /** The button, which is there while the pointer is on the row or its menu is open. */
                button: () => HTMLElement;
                row: HTMLElement;
                /** Its fill, its dots' color and the plate's under them. */
                look: () => { fill: string; dots: string; plate: string };
                token: (name: string) => string;
                counter: HTMLElement;
            }

            /** The button of a row in the theme, which the pointer is on. */
            async function renderButton(isSelected: boolean): Promise<Button> {
                const row = renderRow({ isSelected, notification: unread });
                const list = row.closest('[role="listbox"]')!;
                list.classList.add(theme);
                await userEvent.hover(row);
                const button = (): HTMLElement => screen.getByRole("button", { name: "More Options", hidden: true });
                return {
                    button,
                    row,
                    look: () => ({
                        fill: getComputedStyle(button()).backgroundColor,
                        dots: getComputedStyle(button().querySelector("svg")!).fill,
                        plate: getComputedStyle(part(row, styles.container)).backgroundColor,
                    }),
                    token: (name) => colorOf(name, list),
                    counter: screen.getByText("3"),
                };
            }

            // Radix opens the menu as the button goes down, and the pointer no longer hovers the button from then on
            async function open({ row, button }: Button): Promise<void> {
                // The menu that closed before took the button with it, until the pointer moves over the row again
                await userEvent.unhover(row);
                await userEvent.hover(row);
                await userEvent.click(button());
                expect(button()).toHaveAttribute("data-state", "open");
                expect(button().matches(":hover")).toBe(false);
            }

            afterEach(async () => {
                await userEvent.keyboard("{Escape}");
            });

            it("is translucent white on the selected plate, deeper pressed and while its menu is open", async () => {
                const row = await renderButton(true);
                const [hovered, pressed, onSelection] = [
                    row.token("--tl-color-bg-on-selection-hovered"),
                    row.token("--tl-color-bg-on-selection-pressed"),
                    row.token("--tl-color-on-selection"),
                ];
                const plate = row.token("--tl-color-bg-selection-hovered");
                expect([hovered, pressed]).toEqual(["rgba(255, 255, 255, 0.16)", "rgba(255, 255, 255, 0.24)"]);

                await userEvent.hover(row.button());
                expect(row.look()).toEqual({ fill: hovered, dots: onSelection, plate });
                expect(await whilePressed(row.button(), row.look)).toEqual({ fill: pressed, dots: onSelection, plate });
                await userEvent.keyboard("{Escape}");
                await open(row);
                expect(row.look()).toEqual({ fill: pressed, dots: onSelection, plate });

                // The white dots on it, and the counter, which keeps its inverted colors
                for (const fill of [hovered, pressed]) {
                    expect(contrastOn(onSelection, fill, plate)).toBeGreaterThanOrEqual(3);
                }
                expect(getComputedStyle(row.counter).backgroundColor).toBe(onSelection);
                expect(getComputedStyle(row.counter).color).toBe(plate);
            });

            it("takes the accent's tint and color on other plates, pressed and while its menu is open", async () => {
                const row = await renderButton(false);
                const [tint, accent] = [
                    row.token("--cpd-color-bg-badge-accent"),
                    row.token("--cpd-color-icon-accent-primary"),
                ];
                const plate = row.token("--cpd-color-bg-action-tertiary-hovered");

                await userEvent.hover(row.button());
                expect(row.look()).toEqual({
                    fill: row.token("--cpd-color-bg-subtle-primary"),
                    dots: row.token("--cpd-color-icon-primary"),
                    plate,
                });
                expect(await whilePressed(row.button(), row.look)).toEqual({ fill: tint, dots: accent, plate });
                await userEvent.keyboard("{Escape}");
                await open(row);
                expect(row.look()).toEqual({ fill: tint, dots: accent, plate });

                expect(contrastOn(accent, tint, tint)).toBeGreaterThanOrEqual(3);
                expect(getComputedStyle(row.counter).backgroundColor).toBe(row.token("--cpd-color-bg-accent-rest"));
            });
        },
    );

    it("selects in Telegram's muted night blue with white text in the dark theme", () => {
        const row = renderRow({ isSelected: true, notification: unread });
        row.closest('[role="listbox"]')!.classList.add("cpd-theme-dark");

        expect(getComputedStyle(part(row, styles.container)).backgroundColor).toBe("rgb(61, 106, 151)");
        expect(getComputedStyle(screen.getByTestId("room-name")).color).toBe("rgb(255, 255, 255)");
        expect(getComputedStyle(screen.getByText("3")).backgroundColor).toBe("rgb(255, 255, 255)");
    });

    it("draws the keyboard focus ring inside the plate, clear of the row's edges", async () => {
        const row = renderRow();
        row.tabIndex = 0;
        await userEvent.keyboard("{Tab}");
        expect(row).toHaveFocus();

        const plate = getComputedStyle(part(row, styles.container));
        expect(plate.outlineStyle).toBe("solid");
        expect(plate.outlineWidth).toBe("2px");
        expect(plate.outlineOffset).toBe("-2px");
        expect(plate.outlineColor).toBe(colorOf("--cpd-color-border-focused"));
        expect(getComputedStyle(row).outlineStyle).toBe("none");
    });

    it("draws the selected plate's focus ring in white, as Compound's focus blue would vanish on it", async () => {
        const row = renderRow({ isSelected: true });
        row.tabIndex = 0;
        await userEvent.keyboard("{Tab}");
        expect(row).toHaveFocus();

        const plate = getComputedStyle(part(row, styles.container));
        expect(plate.outlineStyle).toBe("solid");
        expect(plate.outlineColor).toBe(colorOf("--tl-color-on-selection"));
        // A ring's width inside the plate's edge, so that the plate shows on both sides of the white ring, on a light
        // page as on a dark one
        expect(plate.outlineWidth).toBe("2px");
        expect(plate.outlineOffset).toBe("-4px");
    });

    it.each([
        ["the right-click menu", (row: HTMLElement) => row],
        ["the more options menu", () => screen.getByRole("button", { name: "More Options" })],
    ])("draws no focus ring while %s is open, as the plate's hover fill marks the row", async (_, trigger) => {
        const row = renderRow();
        row.tabIndex = 0;
        await userEvent.keyboard("{Tab}");
        expect(row).toHaveFocus();

        // In the app the room list can focus the row while its menu is open; here the menu would take the focus, so
        // the trigger is marked open by hand, as Radix marks it
        trigger(row).dataset.state = "open";

        const plate = getComputedStyle(part(row, styles.container));
        expect(plate.outlineStyle).toBe("none");
        expect(plate.backgroundColor).toBe(colorOf("--cpd-color-bg-action-tertiary-hovered"));
    });

    it("mirrors the row in right-to-left languages", () => {
        const row = renderRow({ isFavourite: true }, "rtl");
        const plate = rect(part(row, styles.container));
        const avatar = rect(screen.getByTestId("avatar"));
        const time = rect(screen.getByText("12:41"));

        expect(plate.right - avatar.right).toBe(8);
        expect(time.left - plate.left).toBe(8);
        expect(rect(part(row, styles.notificationDecoration)).left - plate.left).toBe(8);
        expect(getComputedStyle(screen.getByTestId("pinned-icon")).transform).toMatch(
            /^matrix\(0\.707\d*, -0\.707\d*, 0\.707\d*, 0\.707\d*, 0, 0\)$/,
        );
    });

    it("grows the plate with a larger font instead of clipping the text", () => {
        document.documentElement.style.fontSize = "24px";
        const row = renderRow({ messagePreview: TWO_LINES, notification: unread });
        const plate = rect(part(row, styles.container));
        const text = part(row, styles.text);
        const avatar = rect(screen.getByTestId("avatar"));

        // 1.5 times the text, with the same 6px padding
        expect(rect(text).height).toBeCloseTo(51.25 * 1.5, 5);
        expect(plate.height).toBeCloseTo(51.25 * 1.5 + 12, 5);
        expect(rect(row).height).toBeCloseTo(plate.height + 8, 5);
        expect(linesHeight(part(row, styles.preview))).toBeCloseTo(2 * 16.25 * 1.5, 5);
        // The lines fit the text block; only the badge, centered on the last one, reaches into the plate's padding
        expect(rect(part(row, styles.preview)).top + linesHeight(part(row, styles.preview))).toBeCloseTo(
            rect(text).bottom,
            5,
        );
        expect(rect(screen.getByText("3")).bottom).toBeLessThan(plate.bottom);
        expect(avatar.top - plate.top).toBeCloseTo(plate.bottom - avatar.bottom, 5);
    });

    it("keeps the badges on the plate's bottom line with a larger font", () => {
        document.documentElement.style.fontSize = "24px";
        const row = renderRow({ messagePreview: "bump", notification: unread });

        expect(center(screen.getByText("3"))).toBeCloseTo(bottomLineCenter(row, 1.5), 5);
    });

    it.each([
        [16, 20, 6],
        [20, 24, 7],
        [24, 30, 9],
    ])(
        "makes a one-digit counter a circle at a %ipx base font size, %ipx wide, with the digits %ipx from its top and bottom",
        (size, diameter, inset) => {
            document.documentElement.style.fontSize = `${size}px`;
            renderRow({ notification: unread });
            const counter = screen.getByText("3");
            const box = rect(counter);
            const baseline = baselineOf(counter);

            expect(box.height).toBeCloseTo(diameter, 1);
            expect(box.width).toBeCloseTo(box.height, 5);
            // The digits' cap height is in the middle, a whole number of pixels from the top and the bottom
            expect(box.bottom - baseline).toBeCloseTo(inset, 1);
            expect(baseline - capHeightOf(counter) - box.top).toBeCloseTo(inset, 1);
        },
    );

    it.each([16, 24])("makes a longer count a pill padded evenly on every side at a %ipx base font size", (size) => {
        document.documentElement.style.fontSize = `${size}px`;
        renderRow({ notification: { ...unread, count: 128 } });
        const counter = screen.getByText("128");
        const style = getComputedStyle(counter);

        expect(new Set([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]).size).toBe(1);
        expect(rect(counter).width).toBeGreaterThan(rect(counter).height);
        expect(rect(counter).bottom - baselineOf(counter)).toBeCloseTo(parseFloat(style.paddingBottom), 1);
        expect(style.borderRadius).toBe("9999px");
    });

    it("makes the @ the counter's size, its icon a whole number of pixels from every side, at a 24px base font size", () => {
        document.documentElement.style.fontSize = "24px";
        renderRow({ notification: { ...unread, isMention: true, isNotification: false, count: 2 } });
        const counter = screen.getByText("2");
        const mention = rect(counter.previousElementSibling!);
        const icon = rect(counter.previousElementSibling!.querySelector("svg")!);

        expect(mention.height).toBeCloseTo(rect(counter).height, 5);
        expect(mention.width).toBeCloseTo(mention.height, 5);
        expect(icon.top - mention.top).toBe(5);
        expect(icon.left - mention.left).toBe(5);
        expect(mention.bottom - icon.bottom).toBeCloseTo(5, 5);
        expect(mention.right - icon.right).toBeCloseTo(5, 5);
    });
});
