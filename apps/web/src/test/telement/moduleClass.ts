/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Whether the element has the CSS module class `name`, which the shared components' build writes as
 * `_<name>_<hash of the stylesheet>_<line>`.
 */
export function hasModuleClass(element: Element, name: string): boolean {
    return new RegExp(`(^|\\s)_${name}_`).test(element.className);
}
