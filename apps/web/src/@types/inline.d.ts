/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** A stylesheet as Vite builds it, with what it imports, for a browser test to load. */
declare module "*?inline" {
    const contents: string;
    export default contents;
}
