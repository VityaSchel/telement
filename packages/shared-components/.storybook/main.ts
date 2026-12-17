/*
Copyright 2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import type { StorybookConfig } from "@storybook/react-vite";
import fs from "node:fs";
import { mergeConfig, normalizePath, type Plugin } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = normalizePath(path.join(__dirname, "..", "src"));
const sharedComponentsLayer = "shared-components";
const appCssRoot = path.join(__dirname, "..", "..", "..", "apps", "web", "res", "css");
const appCompoundOverrides = normalizePath(path.join(appCssRoot, "telement", "_CompoundOverrides.pcss"));

// Get a list of available languages so the language selector can display them at runtime
const languageFiles = fs.readdirSync(path.join(__dirname, "..", "src", "i18n", "strings")).map((f) => f.slice(0, -5));

const languages: Record<string, string> = {};
for (const lang of languageFiles) {
    const normalizedLanguage = lang.toLowerCase().replace("_", "-");
    const languageParts = normalizedLanguage.split("-");
    if (languageParts.length === 2 && languageParts[0] === languageParts[1]) {
        languages[languageParts[0]] = `${lang}.json`;
    } else {
        languages[normalizedLanguage] = `${lang}.json`;
    }
}

/**
 * This function is used to resolve the absolute path of a package.
 * It is needed in projects that use Yarn PnP or are set up within a monorepo.
 */
function getAbsolutePath(value: string): any {
    return path.dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}

function layerSharedComponentCssModules(): Plugin {
    return {
        name: "element-web-shared-components-storybook-css-layer",
        enforce: "pre",
        transform(code, id) {
            const cssPath = normalizePath(id.split("?")[0]);
            if (!cssPath.startsWith(srcRoot) || !cssPath.endsWith(".module.css")) {
                return;
            }

            return {
                code: `@layer ${sharedComponentsLayer} {\n${code}\n}\n`,
                map: null,
            };
        },
    };
}

/** The body of a mixin without parameters that `@define-mixin` declares in `source`, or undefined if there is none. */
function mixinBody(source: string, name: string): string | undefined {
    const start = source.match(new RegExp(`@define-mixin\\s+${name}\\s*\\{`));
    if (start?.index === undefined) return undefined;
    let depth = 1;
    let end = start.index + start[0].length;
    for (; depth > 0 && end < source.length; end++) {
        if (source[end] === "{") depth++;
        else if (source[end] === "}") depth--;
    }
    return source.slice(start.index + start[0].length, end - 1);
}

/**
 * Telement: the app's overrides of Compound's styles (TELEMENT.md, "Radius and spacing"), so that the stories draw
 * Compound's menus, letter avatars and fields as the app does. They load in the app's layer, as in the app, with the
 * app's mixins (`_common.pcss`) expanded as its build does.
 */
function appCompoundOverridesLayer(): Plugin {
    return {
        name: "telement-app-compound-overrides",
        enforce: "pre",
        transform(code, id) {
            if (normalizePath(id.split("?")[0]) !== appCompoundOverrides) {
                return;
            }

            const common = fs.readFileSync(path.join(appCssRoot, "_common.pcss"), "utf8");
            const expanded = code.replace(/@mixin\s+([\w-]+)\s*;/g, (_, name: string) => {
                const body = mixinBody(common, name);
                if (body === undefined) {
                    throw new Error(`${id} uses the mixin ${name}, which _common.pcss doesn't declare`);
                }
                return body;
            });

            return {
                code: `@layer app-web {\n${expanded}\n}\n`,
                map: null,
            };
        },
    };
}

const config: StorybookConfig = {
    stories: ["../src/**/*.stories.@(js|jsx|mjs|ts|tsx)"],
    addons: [
        "@storybook/addon-docs",
        "@storybook/addon-designs",
        "@storybook/addon-a11y",
        "@storybook/addon-vitest",
        getAbsolutePath("storybook-addon-vis"),
    ],
    framework: "@storybook/react-vite",
    core: {
        disableTelemetry: true,
    },
    typescript: {
        reactDocgen: "react-docgen-typescript",
        reactDocgenTypescriptOptions: {
            // The default exclude is ["**/**.stories.tsx"] which prevents
            // docgen from extracting snapshot field descriptions from wrapper
            // components defined in story files.
            exclude: [],
        },
    },
    async viteFinal(config) {
        return mergeConfig(config, {
            plugins: [
                layerSharedComponentCssModules(),
                appCompoundOverridesLayer(),
                {
                    name: "language-middleware",
                    configureServer(server) {
                        server.middlewares.use((req, res, next) => {
                            if (req.url?.split("?")[0] === "/i18n/languages.json") {
                                // Dynamically generate a languages.json file based on what files are available
                                res.setHeader("Content-Type", "application/json");
                                res.end(JSON.stringify(languages));
                            } else if (req.url === "/usercontent/" || req.url === "/usercontent") {
                                // Mock usercontent endpoint used by encrypted download iframes.
                                res.end("This is where /usercontent/ is loaded.");
                            } else if (req.url?.startsWith("/i18n/")) {
                                // Serve the individual language files, which annoyingly can't be a simple
                                // static dir because the directory structure in src doesn't match what
                                // the app requests.
                                const langFile = req.url.split("/").pop();
                                res.setHeader("Content-Type", "application/json");
                                fs.createReadStream(path.join(srcRoot, `i18n/strings/${langFile}`)).pipe(res);
                            } else {
                                next();
                            }
                        });
                    },
                },
            ],
            // @matrix-org/emojibase-bindings reads process.env.MAX_EMOJI_VERSION when it loads,
            // and there is no `process` in the browser. Leave it unset, as it is for the web app.
            define: { "process.env.MAX_EMOJI_VERSION": "undefined" },
            server: {
                allowedHosts: ["localhost", ".docker.internal"],
            },
        });
    },
    refs: {
        "compound-web": {
            title: "Compound Web",
            url: "https://element-hq.github.io/compound-web/",
        },
    },
    env: (config) => ({
        ...config,
        STORYBOOK_LANGUAGES: JSON.stringify(Object.keys(languages)),
    }),
};
export default config;
