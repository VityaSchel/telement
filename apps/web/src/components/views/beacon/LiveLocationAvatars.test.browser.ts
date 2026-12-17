/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Avatar } from "@vector-im/compound-web";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";

import fontSizes from "../../../../res/css/_font-sizes.pcss?raw";
import beaconListItemStyles from "../../../../res/css/components/views/beacon/_BeaconListItem.pcss?raw";
import beaconStatusStyles from "../../../../res/css/components/views/beacon/_BeaconStatus.pcss?raw";
import dialogOwnBeaconStatusStyles from "../../../../res/css/components/views/beacon/_DialogOwnBeaconStatus.pcss?raw";
import styledLiveBeaconIconStyles from "../../../../res/css/components/views/beacon/_StyledLiveBeaconIcon.pcss?raw";
import compoundOverrides from "../../../../res/css/telement/_CompoundOverrides.pcss?raw";
import liveLocationIcon from "../../../../res/img/location/live-location.svg?raw";
import { toBrowserCss } from "../../../test/telement/browserCss";
import { tokenColor } from "../../../test/telement/computedStyle";
import { renderThemed } from "../../../test/telement/dom";
import { COMPOUND_TOKENS, THEMES } from "../../../test/telement/themes";

/** In the order _components.pcss imports them. */
const APP_STYLES = [
    beaconListItemStyles,
    beaconStatusStyles,
    dialogOwnBeaconStatusStyles,
    styledLiveBeaconIconStyles,
    compoundOverrides,
];

const PHOTO =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Crect width='32' height='32' fill='%23ccc'/%3E%3C/svg%3E";

/** Which picture Tom's avatar shows. */
interface AvatarKind {
    photo?: string;
    /** Whether the photo is still loading, so that the avatar shows his letter meanwhile. */
    loading?: boolean;
}

/** The avatars a live sharer can have: his letter, his photo, or his letter while his photo loads. */
const KINDS: [string, AvatarKind][] = [
    ["letter", {}],
    ["photo", { photo: PHOTO }],
    ["photo that is still loading", { photo: PHOTO, loading: true }],
];

/**
 * Tom's avatar as MemberAvatar renders it at 32px, with the given class. While a photo loads, Avatar (shared-components)
 * marks it with his letter.
 */
function avatar(className: string, { photo, loading }: AvatarKind): string {
    return renderToStaticMarkup(
        createElement(Avatar, {
            id: "@tom:example.org",
            name: "Tom",
            src: photo,
            size: "32px",
            type: "round",
            className: `mx_BaseAvatar ${className}`,
            ...(loading && { "data-initial": "T" }),
        }),
    );
}

/** The live location icon as StyledLiveBeaconIcon renders it with the given class, in place of a sharer's avatar. */
function icon(className: string): string {
    return liveLocationIcon.replace("<svg ", `<svg class="mx_StyledLiveBeaconIcon ${className}" `);
}

/**
 * Where a live sharer's avatar shows, as the components render them while Tom shares his location: the component's
 * class, which names its avatar's and icon's classes, and its markup around the avatar or icon. The icon stands in for
 * the avatar when the share is of a place rather than of the sharer himself.
 */
const PLACES: [string, string, (avatar: string) => string][] = [
    [
        "the live location list",
        "mx_BeaconListItem",
        (avatar) => `
            <ol style="width: 280px; margin: 0; padding: 0; list-style: none">
                <li class="mx_BeaconListItem">
                    ${avatar}
                    <div class="mx_BeaconListItem_info">
                        <div class="mx_BeaconStatus mx_BeaconStatus_Active mx_BeaconListItem_status">
                            <div class="mx_BeaconStatus_description">
                                <span class="mx_BeaconStatus_label">Tom</span>
                                <span class="mx_BeaconStatus_expiryTime">Live until 21:27</span>
                            </div>
                        </div>
                        <span class="mx_BeaconListItem_lastUpdated">Updated a few seconds ago</span>
                    </div>
                </li>
            </ol>
        `,
    ],
    [
        "your own sharing status",
        "mx_DialogOwnBeaconStatus",
        (avatar) => `
            <div style="position: relative; width: 400px; height: 200px">
                <div class="mx_DialogOwnBeaconStatus">
                    ${avatar}
                    <div class="mx_BeaconStatus mx_BeaconStatus_Active mx_DialogOwnBeaconStatus_status">
                        <div class="mx_BeaconStatus_description">
                            <span class="mx_BeaconStatus_label">Live location enabled</span>
                            <span class="mx_LiveTimeRemaining">3h left</span>
                        </div>
                        <div role="button" tabindex="0" class="mx_OwnBeaconStatus_button">Stop</div>
                    </div>
                </div>
            </div>
        `,
    ],
];

let stylesheet: HTMLStyleElement;

beforeAll(() => {
    const themed = THEMES.map(
        ([theme, sources]) =>
            `.${theme} { ${APP_STYLES.map((styles) => toBrowserCss(styles, ...sources, fontSizes)).join("\n")} }`,
    ).join("\n");
    stylesheet = document.createElement("style");
    stylesheet.textContent = `
        @layer compound-tokens, compound-web, app-web;
        @layer compound-tokens { ${COMPOUND_TOKENS} }
        @layer compound-web { ${compoundStyles} }
        @layer app-web { ${themed} }
    `;
    document.head.append(stylesheet);
});

afterAll(() => {
    stylesheet.remove();
});

afterEach(() => {
    document.body.innerHTML = "";
});

/** The ring that marks a live sharer in each theme, $location-live-color. */
const RING_COLORS: [string, string][] = [
    ["cpd-theme-light", "#7a47f1"],
    ["cpd-theme-dark", "#5c56f5"],
    ["cpd-theme-light-hc", "#571cc4"],
    ["cpd-theme-dark-hc", "#5c56f5"],
];

describe.each(PLACES)("A live sharer's avatar in %s", (_, component, around) => {
    const render = (kind: AvatarKind): string => around(avatar(`${component}_avatar`, kind));

    it.each(KINDS)("is as large as MemberAvatar draws it, not squeezed to its border, with a %s", (_, kind) => {
        const avatar = renderThemed("cpd-theme-light", render(kind)).querySelector(".mx_BaseAvatar")!;

        const { width, height } = avatar.getBoundingClientRect();
        expect({ width, height }).toEqual({ width: 32, height: 32 });
    });

    it("fills the room inside the ring with a photo, centered in the ring", () => {
        const avatar = renderThemed("cpd-theme-light", render({ photo: PHOTO })).querySelector(".mx_BaseAvatar")!;

        const ring = avatar.getBoundingClientRect();
        const photo = avatar.querySelector("img")!.getBoundingClientRect();
        expect({
            left: photo.left - ring.left,
            top: photo.top - ring.top,
            width: photo.width,
            height: photo.height,
        }).toEqual({ left: 2, top: 2, width: 28, height: 28 });
    });

    describe.each(RING_COLORS)("in %s", (theme, ring) => {
        it.each(KINDS)("has the 2px ring that marks a live sharer with a %s", (_, kind) => {
            const avatar = renderThemed(theme, render(kind)).querySelector(".mx_BaseAvatar")!;

            const style = getComputedStyle(avatar);
            for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
                expect(style[`border${side}Style`]).toBe("solid");
                expect(style[`border${side}Width`]).toBe("2px");
                expect(style[`border${side}Color`]).toBe(tokenColor(ring));
            }
        });
    });
});

describe.each(PLACES)("The live location icon in %s", (_, component, around) => {
    it("is as large as the avatar it stands in for, not squeezed to its border and padding", () => {
        const stage = renderThemed("cpd-theme-light", around(icon(`${component}_avatarIcon`)));

        const { width, height } = stage.querySelector(".mx_StyledLiveBeaconIcon")!.getBoundingClientRect();
        expect({ width, height }).toEqual({ width: 32, height: 32 });
    });

    it("leaves the text beside it as far away as an avatar does", () => {
        const gapAfter = (selector: string, markup: string): number => {
            const element = renderThemed("cpd-theme-light", around(markup)).querySelector(selector)!;
            return element.nextElementSibling!.getBoundingClientRect().left - element.getBoundingClientRect().right;
        };

        expect(gapAfter(".mx_StyledLiveBeaconIcon", icon(`${component}_avatarIcon`))).toBe(
            gapAfter(".mx_BaseAvatar", avatar(`${component}_avatar`, {})),
        );
    });
});
