/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const APP_ROOT = path.resolve(import.meta.dirname, "../..");

/** The App Store and Play Store IDs of Element Classic and Element Pro. */
const OTHER_ELEMENT_APPS = ["id1083446067", "im.vector.app", "id6502951615", "io.element.enterprise"];

/** The files of `directory` that go into the web app, which leaves out tests and their mocks. */
function listShippedFiles(directory: string): string[] {
    return readdirSync(path.join(APP_ROOT, directory), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(APP_ROOT, path.join(entry.parentPath, entry.name)))
        .filter((file) => !/\.test\.|\/__mocks__\/|\/__snapshots__\//.test(file));
}

describe("Element's mobile apps", () => {
    it("are named only as Element X, which Telement recommends, in the files the web app ships", () => {
        const mentions = [...listShippedFiles("res"), ...listShippedFiles("src")].flatMap((file) => {
            const content = readFileSync(path.join(APP_ROOT, file));
            return OTHER_ELEMENT_APPS.filter((app) => content.includes(app)).map((app) => `${file}: ${app}`);
        });
        expect(mentions).toEqual([]);
    });
});
