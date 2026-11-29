/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { copyWebapp, removeSourceMaps } from "../../telement/webapp.ts";

const telementDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "telement");
const script = path.join(telementDir, "webapp.ts");
const buildScript = fs.readFileSync(path.join(telementDir, "build.sh"), "utf8");

describe("web app of Desktop", () => {
    let directory: string;
    let webDir: string;
    let destination: string;

    beforeEach(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "webapp-"));
        webDir = path.join(directory, "web");
        destination = path.join(directory, "desktop", "webapp");
    });

    afterEach(() => {
        fs.rmSync(directory, { recursive: true });
    });

    function write(file: string, content: string | Buffer | object = ""): void {
        const target = path.join(directory, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const isData = typeof content === "string" || Buffer.isBuffer(content);
        fs.writeFileSync(target, isData ? content : JSON.stringify(content));
    }

    function read(file: string): string {
        return fs.readFileSync(path.join(directory, file), "utf8");
    }

    /** Lists the files in a directory, relative to it. */
    function list(root: string): string[] {
        return fs
            .readdirSync(root, { recursive: true, withFileTypes: true })
            .filter((entry) => entry.isFile())
            .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, "/"))
            .sort();
    }

    describe("copy", () => {
        beforeEach(() => {
            write("web/webapp/index.html", '<script src="bundles/0b3e/bundle.js"></script>');
            write("web/webapp/bundles/0b3e/bundle.js");
            write("web/webapp/bundles/1d91/bundle.js");
            write("web/webapp/.well-known/matrix/client");
            write("web/webapp/.DS_Store");
            write("web/webapp/fonts/Inter.2a6b0f1.woff2");
            write("web/webapp/i18n/languages.json", { "en": "en_EN.8fd7681.json", "zh-hans": "zh_Hans.14cae28.json" });
            write("web/webapp/i18n/en_EN.8fd7681.json");
            write("web/webapp/i18n/en_EN.0176683.json");
            write("web/webapp/i18n/zh_Hans.14cae28.json");

            write("web/package.json", { name: "element-web" });
            write("web/node_modules/@element-hq/element-call-embedded/package.json", {});
            for (const file of ["index.html", "assets/index-CqnG6OLe.js", "assets/index-CqnG6OLe.js.map"]) {
                write(`web/node_modules/@element-hq/element-call-embedded/dist/${file}`);
                write(`web/webapp/widgets/element-call/${file}`);
            }
            write("web/webapp/widgets/element-call/assets/index-DG89ryiZ.js");
            write("web/webapp/widgets/element-call/config.json");
        });

        it("takes only the bundle that index.html loads of the bundles of earlier builds", () => {
            copyWebapp(webDir, destination);
            expect(list(destination).filter((file) => !/^(i18n|widgets)\//.test(file))).toEqual([
                ".well-known/matrix/client",
                "bundles/0b3e/bundle.js",
                "fonts/Inter.2a6b0f1.woff2",
                "index.html",
            ]);
        });

        it("takes only the translations that languages.json names", () => {
            copyWebapp(webDir, destination);
            expect(list(path.join(destination, "i18n"))).toEqual([
                "en_EN.8fd7681.json",
                "languages.json",
                "zh_Hans.14cae28.json",
            ]);
        });

        it("takes only the files that the installed version of the Element Call widget has", () => {
            copyWebapp(webDir, destination);
            expect(list(path.join(destination, "widgets", "element-call"))).toEqual([
                "assets/index-CqnG6OLe.js",
                "assets/index-CqnG6OLe.js.map",
                "index.html",
            ]);
        });

        it("finds the Element Call widget where the web app's webpack configuration copies it from", () => {
            const webpackConfig = fs.readFileSync(
                path.join(telementDir, "..", "..", "web", "webpack.config.ts"),
                "utf8",
            );
            expect(webpackConfig).toMatch(
                /context: path\.join\(getPackageRoot\("@element-hq\/element-call-embedded"\), "dist"\),\s*to: path\.join\(__dirname, "webapp", "widgets", "element-call"\),/,
            );
        });

        it("fails if index.html loads no bundle", () => {
            write("web/webapp/index.html", "<p></p>");
            expect(() => copyWebapp(webDir, destination)).toThrow("No bundle referenced by");
        });

        it("is run by build.sh, before Telement's config replaces the web app's", () => {
            const commands = buildScript.split("\n");
            const copy = commands.indexOf(
                'node "$desktop_dir/telement/webapp.ts" copy "$web_dir" "$desktop_dir/webapp"',
            );
            expect(copy).toBeGreaterThan(commands.indexOf('rm -rf "$desktop_dir/webapp" "$desktop_dir/webapp.asar"'));
            expect(commands.findIndex((command) => command.includes("/webapp/config.json"))).toBeGreaterThan(copy);

            const { status, stderr } = spawnSync(process.execPath, [script, "copy", webDir, destination], {
                encoding: "utf8",
            });
            expect(stderr).toBe("");
            expect(status).toBe(0);
            expect(list(destination)).toContain("bundles/0b3e/bundle.js");
        });
    });

    describe("source maps", () => {
        beforeEach(() => {
            write("webapp/bundles/0b3e/bundle.js", "console.log(1);\n//# sourceMappingURL=bundle.js.map");
            write("webapp/bundles/0b3e/bundle.js.map", { sources: [] });
            write("webapp/bundles/0b3e/theme-light.css", "a{color:red}\n/*# sourceMappingURL=theme-light.css.map*/");
            write("webapp/bundles/0b3e/theme-light.css.map", { sources: [] });
            write("webapp/sw.js", "self.a=1;\n//# sourceMappingURL=sw.js.map\n");
            write("webapp/sw.js.map", { sources: [] });
        });

        it("are deleted, with the comments at the end of scripts and stylesheets that point to them", () => {
            removeSourceMaps(path.join(directory, "webapp"));
            expect(list(path.join(directory, "webapp"))).toEqual([
                "bundles/0b3e/bundle.js",
                "bundles/0b3e/theme-light.css",
                "sw.js",
            ]);
            expect(read("webapp/bundles/0b3e/bundle.js")).toBe("console.log(1);");
            expect(read("webapp/bundles/0b3e/theme-light.css")).toBe("a{color:red}");
            expect(read("webapp/sw.js")).toBe("self.a=1;");
        });

        it("leave the rest of a script as it is, whatever its encoding", () => {
            const script = Buffer.concat([Buffer.from("x='\u00e9';"), Buffer.from([0xff, 0x0a])]);
            write("webapp/a.js", Buffer.concat([script, Buffer.from("//# sourceMappingURL=a.js.map")]));
            write("webapp/a.js.map", { sources: [] });

            removeSourceMaps(path.join(directory, "webapp"));
            expect(fs.readFileSync(path.join(directory, "webapp", "a.js"))).toEqual(script.subarray(0, -1));
        });

        it("leave comments that point outside the app, or that aren't at the end", () => {
            const inline = "const worker=`f();\n//# sourceMappingURL=worker.js.map`;\nnew Worker(worker);";
            write("webapp/index.js", inline);
            write("webapp/worker.js.map", { sources: [] });
            const external = "f();\n//# sourceMappingURL=https://example.org/f.js.map";
            write("webapp/f.js", external);

            removeSourceMaps(path.join(directory, "webapp"));
            expect(read("webapp/index.js")).toBe(inline);
            expect(read("webapp/f.js")).toBe(external);
            expect(fs.existsSync(path.join(directory, "webapp", "worker.js.map"))).toBe(false);
        });

        // As in Jitsi's script, which comes without its source map
        it("remove the comments of scripts whose source maps were never there", () => {
            write("webapp/jitsi_external_api.min.js", "f();//# sourceMappingURL=external_api.min.js.map");
            removeSourceMaps(path.join(directory, "webapp"));
            expect(read("webapp/jitsi_external_api.min.js")).toBe("f();");
        });

        it("are deleted by build.sh after the notices are generated from them, and before the web app is packed", () => {
            const commands = buildScript.split("\n");
            const generation = commands.indexOf("node telement/notices/generate.ts");
            expect(generation).toBeGreaterThan(-1);
            expect(commands.slice(generation + 1, generation + 4)).toEqual([
                "# The notices are found through the source maps, which aren't shipped",
                "node telement/webapp.ts remove-source-maps webapp",
                "pnpm run asar-webapp",
            ]);

            const { status, stderr } = spawnSync(process.execPath, [script, "remove-source-maps", "webapp"], {
                cwd: directory,
                encoding: "utf8",
            });
            expect(stderr).toBe("");
            expect(status).toBe(0);
            expect(list(path.join(directory, "webapp"))).toEqual([
                "bundles/0b3e/bundle.js",
                "bundles/0b3e/theme-light.css",
                "sw.js",
            ]);
            expect(read("webapp/sw.js")).toBe("self.a=1;");
        });
    });
});
