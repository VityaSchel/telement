/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Prepares the build of the web app that Desktop packs.
 * Usage: node webapp.ts copy <directory of apps/web> <destination>
 *        node webapp.ts config <directory of Telement's config.json> <destination>
 *        node webapp.ts remove-source-maps <directory>
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { telegramCredentials } from "../src/telement/telegramCredentials.ts";

/** The file that web builds before 2026-12-17 copied into the build to tie the web app's domain to Element's apps. */
const ELEMENT_APP_ASSOCIATION = "apple-app-site-association";

/** Where the web app's build has the Element Call widget, which its webpack configuration copies from a package. */
const ELEMENT_CALL = path.join("widgets", "element-call");

/** The comment at the end of a script or stylesheet that tells developer tools where its source map is. */
const SOURCE_MAP_COMMENT = /\n?(?:\/\/# sourceMappingURL=(\S+)|\/\*# sourceMappingURL=(\S+?) ?\*\/)\s*$/;

/** The file next to Telement's config.json with what a build adds to it and git must not have, such as the GIPHY key. */
const LOCAL_CONFIG = "config.local.json";

/** The environment variable that sets the build's GIPHY key, over the one in config.local.json. */
const GIPHY_KEY_VARIABLE = "TELEMENT_GIPHY_API_KEY";

/** The environment variables that set the app's Telegram API ID and hash, over the ones in config.local.json. */
const TELEGRAM_ID_VARIABLE = "TELEMENT_TELEGRAM_API_ID";
const TELEGRAM_HASH_VARIABLE = "TELEMENT_TELEGRAM_API_HASH";

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Merges `changes` into `config`: objects key by key, anything else, arrays included, replaced. */
function mergeConfig(config: JsonObject, changes: JsonObject): JsonObject {
    const merged = { ...config };
    for (const [key, value] of Object.entries(changes)) {
        const current = merged[key];
        merged[key] = isJsonObject(current) && isJsonObject(value) ? mergeConfig(current, value) : value;
    }
    return merged;
}

function readJsonObject(file: string): JsonObject {
    const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!isJsonObject(value)) throw new Error(`${file} doesn't hold a JSON object`);
    return value;
}

/** The GIPHY key that a config gives the app, if any. */
function giphyApiKey(config: JsonObject): string | undefined {
    const key = isJsonObject(config.giphy) ? config.giphy.api_key : undefined;
    return typeof key === "string" && key.trim() ? key : undefined;
}

/** What the environment sets over config.local.json: the GIPHY key, and the Telegram API ID and hash only together. */
function environmentConfig(env: NodeJS.ProcessEnv): { giphy?: JsonObject; telegram?: JsonObject } {
    const key = env[GIPHY_KEY_VARIABLE]?.trim();
    const telegramId = env[TELEGRAM_ID_VARIABLE]?.trim();
    const telegramHash = env[TELEGRAM_HASH_VARIABLE]?.trim();
    return {
        giphy: key ? { giphy: { api_key: key } } : undefined,
        telegram:
            telegramId && telegramHash ? { telegram_api_id: telegramId, telegram_api_hash: telegramHash } : undefined,
    };
}

/**
 * The config that Desktop packs: Telement's config.json in `releaseDir`, with the untracked config.local.json there
 * merged over it, and the GIPHY key and the Telegram API ID and hash from the environment over both. Git has only the
 * first, so that the keys don't get into the repository, from which forks would use up their quotas.
 */
export function buildConfig(releaseDir: string, env: NodeJS.ProcessEnv = process.env): JsonObject {
    let config = readJsonObject(path.join(releaseDir, "config.json"));
    const localConfig = path.join(releaseDir, LOCAL_CONFIG);
    if (fs.existsSync(localConfig)) config = mergeConfig(config, readJsonObject(localConfig));

    const { giphy, telegram } = environmentConfig(env);
    if (giphy) config = mergeConfig(config, giphy);
    if (telegram) config = mergeConfig(config, telegram);
    return config;
}

/** Writes the config that Desktop packs to `destination`, saying whether the build has GIF search and Telegram import. */
export function writeConfig(releaseDir: string, destination: string, env: NodeJS.ProcessEnv = process.env): void {
    const config = buildConfig(releaseDir, env);
    fs.writeFileSync(destination, JSON.stringify(config, null, 4) + "\n");
    const fromEnvironment = environmentConfig(env);

    if (giphyApiKey(config) === undefined) {
        console.warn(
            `Warning: GIF search is off in this build, as it has no GIPHY key. ` +
                `Put one in ${path.join(releaseDir, LOCAL_CONFIG)} or ${GIPHY_KEY_VARIABLE}.`,
        );
    } else {
        const source = fromEnvironment.giphy ? GIPHY_KEY_VARIABLE : LOCAL_CONFIG;
        console.log(`GIF search is on in this build, with the GIPHY key from ${source}.`);
    }

    if (telegramCredentials(config) === null) {
        console.warn(
            `Warning: importing from a Telegram account is off in this build, as it has no Telegram API ID and hash. ` +
                `Put them in ${path.join(releaseDir, LOCAL_CONFIG)} or ${TELEGRAM_ID_VARIABLE} and ${TELEGRAM_HASH_VARIABLE}.`,
        );
    } else {
        const source = fromEnvironment.telegram
            ? `${TELEGRAM_ID_VARIABLE} and ${TELEGRAM_HASH_VARIABLE}`
            : LOCAL_CONFIG;
        console.log(`Importing from a Telegram account is on in this build, with the API ID and hash from ${source}.`);
    }
}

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
 * languages.json names, and the files of the Element Call widget that the installed version has. It leaves out hidden
 * files and folders, and the apple-app-site-association that earlier builds left behind.
 */
export function copyWebapp(webDir: string, destination: string): void {
    const build = path.join(webDir, "webapp");
    const bundle = findBundle(build);
    const translations = listTranslations(build);
    const elementCall = findElementCall(webDir);

    function isCurrent(source: string): boolean {
        const file = path.relative(build, source);
        const [entry, child] = file.split(path.sep);
        if (entry.startsWith(".")) return false;
        if (child === undefined) return entry !== ELEMENT_APP_ASSOCIATION;
        if (entry === "bundles") return child === bundle;
        if (entry === "i18n") return translations.has(child);
        const fileInElementCall = path.relative(ELEMENT_CALL, file);
        return fileInElementCall.startsWith("..") || fs.existsSync(path.join(elementCall, fileInElementCall));
    }

    fs.cpSync(build, destination, { recursive: true, filter: isCurrent });
}

/** Removes the comment at the end of a script or stylesheet that points to a source map in the app, not on the web. */
function removeSourceMapComment(file: string): void {
    // Read as Latin-1, which maps every byte to a character and back, so the rest of the file stays as it is
    const content = fs.readFileSync(file, "latin1");
    const end = Math.max(0, content.length - 1024);
    const comment = SOURCE_MAP_COMMENT.exec(content.slice(end));
    if (comment && new URL(comment[1] ?? comment[2], pathToFileURL(file)).protocol === "file:") {
        fs.writeFileSync(file, content.slice(0, end + comment.index), "latin1");
    }
}

/**
 * Deletes the source maps in `directory`, which the app doesn't need. Scripts and stylesheets that end with a comment
 * pointing to a source map in the app lose it, so that developer tools don't ask for files that aren't there.
 */
export function removeSourceMaps(directory: string): void {
    const files = fs
        .readdirSync(path.resolve(directory), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name));

    for (const file of files.filter((name) => name.endsWith(".map"))) fs.rmSync(file);
    for (const file of files.filter((name) => /\.([cm]?js|css)$/.test(name))) removeSourceMapComment(file);
}

// Whether this is run, rather than imported
if (fs.realpathSync(process.argv[1]) === import.meta.filename) {
    const { positionals } = parseArgs({ allowPositionals: true });
    const [command, ...paths] = positionals;
    if (command === "copy" && paths.length === 2) {
        copyWebapp(paths[0], paths[1]);
    } else if (command === "config" && paths.length === 2) {
        writeConfig(paths[0], paths[1]);
    } else if (command === "remove-source-maps" && paths.length === 1) {
        removeSourceMaps(paths[0]);
    } else {
        console.error("Usage: node webapp.ts copy <directory of apps/web> <destination>");
        console.error("       node webapp.ts config <directory of Telement's config.json> <destination>");
        console.error("       node webapp.ts remove-source-maps <directory>");
        process.exitCode = 1;
    }
}
