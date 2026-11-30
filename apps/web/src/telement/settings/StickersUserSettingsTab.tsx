/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { StickerPackListView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { SettingLevel } from "../../settings/SettingLevel";
import SettingsFlag from "../../components/views/elements/SettingsFlag";
import SettingsTab from "../../components/views/settings/tabs/SettingsTab";
import { SettingsSection } from "../../components/views/settings/shared/SettingsSection";
import { SettingsSubsection } from "../../components/views/settings/shared/SettingsSubsection";
import { StickerPacksSettingsViewModel } from "../../viewmodels/telement/stickers/StickerPacksSettingsViewModel";

/**
 * Settings › Stickers, as Telegram's Stickers and Emoji settings: suggesting stickers by emoji and looping animated
 * stickers, then the user's packs, with "Create a pack" at the top, in the order the Stickers tab shows them.
 */
export function StickersUserSettingsTab(): JSX.Element {
    const client = useMatrixClientContext();
    const vm = useCreateAutoDisposedViewModel(() => new StickerPacksSettingsViewModel({ client }));
    return (
        <SettingsTab>
            <SettingsSection>
                <SettingsSubsection
                    heading={_t("telement|stickers|suggestions")}
                    description={_t("telement|stickers|suggest_by_emoji_description")}
                    formWrap
                >
                    <SettingsFlag name="Stickers.suggestByEmoji" level={SettingLevel.ACCOUNT} />
                </SettingsSubsection>
                <SettingsSubsection
                    heading={_t("telement|stickers|animation")}
                    description={_t("telement|stickers|loop_animated_description")}
                    formWrap
                >
                    <SettingsFlag name="Stickers.loopAnimated" level={SettingLevel.ACCOUNT} />
                </SettingsSubsection>
                <SettingsSubsection
                    heading={_t("telement|stickers|packs")}
                    description={_t("telement|stickers|packs_description")}
                >
                    <StickerPackListView vm={vm} />
                </SettingsSubsection>
            </SettingsSection>
        </SettingsTab>
    );
}
