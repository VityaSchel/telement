/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { GifPickerView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { GifPickerViewModel } from "../../viewmodels/telement/gifs/GifPickerViewModel";
import type { StickersTabProps } from "./StickersTab";
import { useComposerTarget } from "./useComposerTarget";

export interface GifsTabProps extends StickersTabProps {
    /** The GIPHY key GIF search uses. */
    apiKey: string;
}

/**
 * The composer drawer's GIFs tab, which sends GIFs where the composer would send a message: in its thread, as a reply
 * to the message it replies to.
 */
export function GifsTab({ apiKey, ...tabProps }: Readonly<GifsTabProps>): JSX.Element {
    const target = useComposerTarget(tabProps);
    const vm = useCreateAutoDisposedViewModel(() => new GifPickerViewModel({ ...target, apiKey }));
    return <GifPickerView vm={vm} />;
}
