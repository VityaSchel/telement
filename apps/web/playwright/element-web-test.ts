/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    type ExpectMatcherState,
    type MatcherReturnType,
    type Page,
    type Locator,
    type PlaywrightTestArgs,
    type Fixtures as _Fixtures,
} from "@playwright/test";
import {
    type TestFixtures as BaseTestFixtures,
    expect as baseExpect,
    type ToMatchScreenshotOptions,
    type Config,
    routeConfigJson,
} from "@element-hq/element-web-playwright-common";

import { type Credentials } from "./plugins/homeserver";
import { FEATURES } from "../src/stores/ReleaseAnnouncementFeatures";
import { ElementAppPage } from "./pages/ElementAppPage";
import { Crypto } from "./pages/crypto";
import { Bot, type CreateBotOpts } from "./pages/bot";
import { Webserver } from "./plugins/webserver";
import { type WorkerOptions, type Services, test as base } from "./services";

// Enable experimental service worker support
// See https://playwright.dev/docs/service-workers-experimental#how-to-enable
process.env["PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS"] = "1";

export interface CredentialsWithDisplayName extends Credentials {
    displayName: string;
}

export interface TestFixtures extends BaseTestFixtures {
    /**
     * The same as {@link https://playwright.dev/docs/api/class-fixtures#fixtures-page|`page`},
     * but wraps the returned `Page` in a class of utilities for interacting with the Element-Web UI,
     * {@link ElementAppPage}.
     */
    app: ElementAppPage;

    crypto: Crypto;
    room: { roomId: string };
    uut: Locator; // Unit Under Test, useful place to refer a prepared locator
    botCreateOpts: CreateBotOpts;
    bot: Bot;
    webserver: Webserver;
}

/**
 * Mark every release announcement as seen in the given config.json contents, unless it sets
 * `releaseAnnouncementData` itself. Release announcements pop up over the UI whenever no toast is showing,
 * which makes tests flaky, so they are hidden by default; a test opts in with `releaseAnnouncementData: {}`
 * in `config.setting_defaults`.
 *
 * Applied to the `config` fixture automatically. Use it when serving config.json to another context yourself.
 */
export function hideReleaseAnnouncements(config: Partial<Config>): Partial<Config> {
    return {
        ...config,
        setting_defaults: {
            releaseAnnouncementData: Object.fromEntries(FEATURES.map((feature) => [feature, true])),
            ...config.setting_defaults,
        },
    };
}

type CombinedTestFixtures = PlaywrightTestArgs & TestFixtures;
export type Fixtures = _Fixtures<CombinedTestFixtures, Services & WorkerOptions, CombinedTestFixtures>;
export const test = base.extend<TestFixtures>({
    context: async ({ context }, use, testInfo) => {
        // We skip tests instead of using grep-invert to still surface the counts in the html report
        test.skip(
            testInfo.tags.includes(`@no-${testInfo.project.name.toLowerCase()}`),
            `Test does not work on ${testInfo.project.name}`,
        );
        await use(context);
    },

    axe: async ({ axe }, use) => {
        // Exclude floating UI for now
        axe = axe.exclude("[data-floating-ui-portal]");
        /**
         * Bunch of axe violations arise from this separator not being a part of any
         * aria landmarks.
         * But fixing this involves restructuring the existing landmarks.
         * Ignore temporarily until we fix this.
         */
        axe = axe.exclude(".mx_Separator");
        // Telement: the accent's 4.1:1 with white is accepted, see TELEMENT.md › Colors, type and components.
        // axe-core reads `checks` from its run options, which its types leave out.
        axe = axe.options({
            checks: { "color-contrast": { options: { contrastRatio: { normal: { expected: 4.1 } } } } },
        } as Parameters<typeof axe.options>[0]);
        /**
         * Enabled by default since axe-core 4.14. Many of our components (e.g. room list items) use an
         * aria-label summary that cannot contain all of their visible text.
         * Ignore temporarily until we rethink those accessible names.
         */
        const disableRules = axe.disableRules.bind(axe);
        axe.disableRules = (rules: string | string[]) =>
            disableRules([...(Array.isArray(rules) ? rules : [rules]), "label-content-name-mismatch"]);
        axe = axe.disableRules([]);
        await use(axe);
    },

    page: async ({ page, context, homeserver, config, labsFlags, disablePresence }, use, testInfo) => {
        // Replace the base fixture's config.json; this route is registered later, so it takes precedence
        await routeConfigJson(
            context,
            homeserver.baseUrl,
            hideReleaseAnnouncements(config),
            labsFlags,
            disablePresence,
        );

        // Firefox and WebKit block service workers (see playwright.config.ts), so Element shows a
        // "Failed to load service worker" toast, which can cover whatever the test clicks next.
        if (testInfo.project.use.serviceWorkers === "block") {
            const toast = page.locator(".mx_Toast_toast", { hasText: "Failed to load service worker" });
            await page.addLocatorHandler(toast, () => toast.getByRole("button", { name: "OK" }).click());
        }
        await use(page);
    },

    app: async ({ page }, use) => {
        const app = new ElementAppPage(page);
        await use(app);
        await app.cleanup();
    },
    crypto: async ({ page, homeserver, request }, use) => {
        await use(new Crypto(page, homeserver, request));
    },

    botCreateOpts: {},
    bot: async ({ page, homeserver, botCreateOpts, user }, use, testInfo) => {
        const bot = new Bot(page, homeserver, botCreateOpts);
        await bot.prepareClient(); // eagerly register the bot
        await use(bot);
        await bot.onTestFinished(testInfo);
    },

    webserver: async ({}, use) => {
        const webserver = new Webserver();
        await use(webserver);
        webserver.stop();
    },
});

export interface ExtendedToMatchScreenshotOptions extends ToMatchScreenshotOptions {
    includeDialogBackground?: boolean;
    showTooltips?: boolean;
    timeout?: number;
    hideJumpToBottomButton?: boolean;
}

type Expectations = {
    toMatchScreenshot: (
        this: ExpectMatcherState,
        receiver: Page | Locator,
        name: `${string}.png`,
        options?: ExtendedToMatchScreenshotOptions,
    ) => Promise<MatcherReturnType>;
};

export const expect = baseExpect.extend<Expectations>({
    async toMatchScreenshot(receiver, name, options) {
        let css = `
            .mx_MessagePanel_myReadMarker {
                display: none !important;
            }
            /* A token rather than a color, as your own bubbles re-point it to white */
            .mx_DisambiguatedProfile_displayName {
                color: var(--cpd-color-text-decorative-1) !important;
            }
            /* Avatar colours are derived from the random MXID, so pin them. */
            /* Compound avatars rendered by shared components don't have the mx_BaseAvatar class so use a loose Compound class selector */
            /* Telement's letter avatars are a gradient, also while a photo loads, so the whole background is pinned */
            /* Light fuchsia-1200 in every theme: in dark ones the token turns light pink, under the white letter */
            .mx_BaseAvatar,
            [class*="_avatar-imageless_"],
            [class*="_avatar_"][data-initial] {
                background: #671481 !important;
                border-color: #671481 !important;
                color: white !important;
            }
            span.mx_Pill:not([style*="--avatar-letter: ''"])::before {
                background: #671481 !important;
                color: white !important;
            }
            /* The quote's line is drawn by ::before in the sender's color */
            [class*="mx_ReplyChain_color"] {
                --username-color: var(--cpd-color-text-decorative-1) !important;
            }
            /* Avoid flakiness from hover styling */
            .mx_ReplyChain_show {
                color: var(--cpd-color-text-secondary) !important;
            }
            /* Use monospace font for timestamp for consistent mask width */
            .mx_MessageTimestamp {
                font-family: "Fira Code" !important;
            }
            /* The room list shows when each room was last active, which changes from run to run */
            .mx_RoomListItemView_time {
                font-family: "Fira Code" !important;
                visibility: hidden !important;
            }
            /* The floating date shows while the timeline scrolls and for a second after */
            [data-testid="floating-date"] {
                visibility: hidden !important;
            }
        `;

        // A clip is measured on the live layout, where the list's height from ScrollPanel decides where its tiles are
        if (!options?.clip) {
            css += `
                .mx_RoomView_MessageList {
                    height: auto !important;
                }
            `;
        }

        if (!options?.showTooltips) {
            css += `
                [data-floating-ui-portal],
                [role="tooltip"] {
                    visibility: hidden !important;
                }
            `;
        }

        if (!options?.includeDialogBackground) {
            css += `
                /* Make the dialog backdrop solid so any dialog screenshots don't show any components behind them */
                .mx_Dialog_background {
                    background-color: #030c1b !important;
                }
            `;
        }

        if (options?.hideJumpToBottomButton) {
            css += `
                .mx_JumpToBottomButton,
                .mx_UnreadMentionsButton {
                    display: none !important;
                }
            `;
        }

        if (options?.css) {
            css += options.css;
        }

        await baseExpect(receiver).toMatchScreenshotDontOverride(name, {
            ...options,
            css,
        });

        return { pass: true, message: () => "", name: "toMatchScreenshot" };
    },
});

/**
 * The `clip` for `expect(page).toMatchScreenshot` that shows a message whole: its tile's rows across the whole width
 * of its timeline, as a bubble, its tail and the sender's avatar reach past the tile's own box.
 *
 * @example
 * await expect(page).toMatchScreenshot("message.png", { clip: await getMessageClip(tile) });
 */
export async function getMessageClip(tile: Locator): Promise<NonNullable<ToMatchScreenshotOptions["clip"]>> {
    await tile.scrollIntoViewIfNeeded();
    return tile.evaluate((element) => {
        const row = element.getBoundingClientRect();
        const timeline = (element.closest(".mx_RoomView_messagePanel") ?? element).getBoundingClientRect();
        return { x: timeline.x, y: row.y, width: timeline.width, height: row.height };
    });
}
