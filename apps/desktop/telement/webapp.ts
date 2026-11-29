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
import path from "node:path";
import { parseArgs } from "node:util";

/** Finds the directory of the bundle that index.html loads. */
function findBundle(build: string): string {
    const indexFile = path.join(build, "index.html");
    const bundle = /"bundles\/([0-9a-f]+)\//.exec(fs.readFileSync(indexFile, "utf8"))?.[1];
    if (!bundle) throw new Error(`No bundle referenced by ${indexFile}`);
    return bundle;
}

/**
 * Copies the web app that `webDir` has built to `destination`. Webpack never clears the build's directory, so it keeps
 * every earlier build's bundles; this copies only the one index.html loads.
 */
export function copyWebapp(webDir: string, destination: string): void {
    const build = path.join(webDir, "webapp");
    const bundle = findBundle(build);

    function isCurrent(source: string): boolean {
        const [entry, child] = path.relative(build, source).split(path.sep);
        if (entry.startsWith(".")) return entry === ".well-known";
        return entry !== "bundles" || child === undefined || child === bundle;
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
