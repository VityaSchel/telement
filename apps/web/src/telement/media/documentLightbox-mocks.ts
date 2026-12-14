/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { DocumentLightboxViewActions } from "@element-hq/web-shared-components";

const noop = (): void => {};

/** Actions of a document viewer's mock view model that do nothing. */
export const documentLightboxActions: DocumentLightboxViewActions = {
    onClose: noop,
    onSaveClick: noop,
    onOptionsClick: noop,
    onSenderClick: noop,
    onDateClick: noop,
    zoomIn: noop,
    zoomOut: noop,
    onPageInputChange: noop,
    onPageInputBlur: noop,
    onPageInputCancel: noop,
    onPageSubmit: noop,
};
