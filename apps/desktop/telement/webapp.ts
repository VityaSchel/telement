/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Prepares the build of the web app that Desktop packs.
 * Usage: node webapp.ts copy <directory of apps/web> <destination>
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";

/** Where the web app's build has the Element Call widget, which its webpack configuration copies from a package. */
const ELEMENT_CALL = path.join("widgets", "element-call");

/** Finds the directory of the bundle that index.html loads. */
function findBundle(build: string): string {
    const indexFile = path.join(build, "index.html");
    const bundle = /"bundles\/([0-9a-f]+)\//.exec(fs.readFileSync(indexFile, "utf8"))?.[1];
    if (!bundle) throw new Error(`No bundle referenced by ${indexFile}`);
    return bundle;
}

/** Lists the translation files that the app loads, which are the ones languages.json names, and languages.json. */
function listTranslations(build: string): Set<string> {
    const languagesFile = path.join(build, "i18n", "languages.json");
    const languages: Record<string, string> = JSON.parse(fs.readFileSync(languagesFile, "utf8"));
    return new Set([path.basename(languagesFile), ...Object.values(languages)]);
}

/** Finds the build of the Element Call widget that the web app's dependencies have, which the web app copies. */
function findElementCall(webDir: string): string {
    const packageFile = createRequire(path.resolve(webDir, "package.json")).resolve(
        "@element-hq/element-call-embedded/package.json",
    );
    return path.join(path.dirname(packageFile), "dist");
}

/**
 * Copies the web app that `webDir` has built to `destination`. Webpack never clears the build's directory, so it keeps
 * what every earlier build has written there. This copies only the bundle that index.html loads, the translations that
 * languages.json names, and the files of the Element Call widget that the installed version has.
 */
export function copyWebapp(webDir: string, destination: string): void {
    const build = path.join(webDir, "webapp");
    const bundle = findBundle(build);
    const translations = listTranslations(build);
    const elementCall = findElementCall(webDir);

    function isCurrent(source: string): boolean {
        const file = path.relative(build, source);
        const [entry, child] = file.split(path.sep);
        if (entry.startsWith(".")) return entry === ".well-known";
        if (child === undefined) return true;
        if (entry === "bundles") return child === bundle;
        if (entry === "i18n") return translations.has(child);
        const fileInElementCall = path.relative(ELEMENT_CALL, file);
        return fileInElementCall.startsWith("..") || fs.existsSync(path.join(elementCall, fileInElementCall));
    }

    fs.cpSync(build, destination, { recursive: true, filter: isCurrent });
}

// Whether this is run, rather than imported
if (fs.realpathSync(process.argv[1]) === import.meta.filename) {
    const { positionals } = parseArgs({ allowPositionals: true });
    const [command, ...paths] = positionals;
    if (command === "copy" && paths.length === 2) {
        copyWebapp(paths[0], paths[1]);
    } else {
        console.error("Usage: node webapp.ts copy <directory of apps/web> <destination>");
        process.exitCode = 1;
    }
}
