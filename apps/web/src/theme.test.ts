/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { enumerateThemes, getOrderedThemes, setTheme } from "./theme";
import { THEME_SWITCHING_CLASS } from "./telement/theme/suspendTransitions";

describe("theme", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("setTheme", () => {
        let lightTheme: HTMLStyleElement;
        let darkTheme: HTMLStyleElement;

        let spyQuerySelectorAll: ReturnType<typeof vi.spyOn>;
        let spyClassList: ReturnType<typeof vi.spyOn>;

        beforeAll(() => {
            const meta = document.createElement("meta");
            meta.name = "theme-color";
            document.head.appendChild(meta);
        });

        beforeEach(() => {
            const styles = ["light", "dark"].map(
                (theme) =>
                    ({
                        dataset: {
                            mxTheme: theme,
                        },
                        disabled: true,
                        href: "fake URL",
                        onload: (): void => void 0,
                    }) as unknown as HTMLStyleElement,
            );
            lightTheme = styles[0];
            darkTheme = styles[1];

            vi.spyOn(document.body, "style", "get").mockReturnValue([] as any);
            spyQuerySelectorAll = vi.spyOn(document, "querySelectorAll").mockReturnValue(styles as any);
            spyClassList = vi.spyOn(document.body.classList, "add");
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it("should switch theme on onload call", async () => {
            // When
            await new Promise((resolve) => {
                void setTheme("light").then(resolve);
                lightTheme.onload!({} as Event);
            });

            // Then
            expect(spyQuerySelectorAll).toHaveBeenCalledWith("[data-mx-theme]");
            expect(lightTheme.disabled).toBe(false);
            expect(darkTheme.disabled).toBe(true);
            expect(spyClassList).toHaveBeenCalledWith("cpd-theme-light");
        });

        it("should switch to dark", async () => {
            // When
            await new Promise((resolve) => {
                void setTheme("dark").then(resolve);
                darkTheme.onload!({} as Event);
            });

            // Then
            expect(spyClassList).toHaveBeenCalledWith("cpd-theme-dark");
        });

        it("keeps the old theme's Compound class while the new theme's stylesheet loads, then changes both at once", async () => {
            document.body.className = "cpd-theme-light";
            lightTheme.disabled = false;
            try {
                const switched = setTheme("dark");

                // Compound's tokens keep the old theme's colors, as the old stylesheet, still on, keeps the others
                expect([...document.body.classList]).toEqual(["cpd-theme-light"]);
                expect(lightTheme.disabled).toBe(false);

                darkTheme.onload!({} as Event);
                await switched;
                expect([...document.body.classList]).toEqual(["cpd-theme-dark"]);
                expect(lightTheme.disabled).toBe(true);
            } finally {
                document.body.className = "";
            }
        });

        it("keeps the old theme's Compound class when the new theme's stylesheet fails to load", async () => {
            document.body.className = "cpd-theme-light";
            try {
                await new Promise((resolve) => {
                    setTheme("dark").catch(resolve);
                    darkTheme.onerror!("call onerror");
                });

                expect([...document.body.classList]).toEqual(["cpd-theme-light"]);
            } finally {
                document.body.className = "";
            }
        });

        it("should reject promise on onerror call", () => {
            return expect(
                new Promise((resolve) => {
                    setTheme("light").catch((e) => resolve(e));
                    lightTheme.onerror!("call onerror");
                }),
            ).resolves.toBe("call onerror");
        });

        describe("transitions", () => {
            let frames: FrameRequestCallback[];

            function drawFrames(count: number): void {
                for (let i = 0; i < count; i++) frames.splice(0).forEach((callback) => callback(0));
            }

            beforeEach(() => {
                frames = [];
                vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
            });

            afterEach(() => {
                document.documentElement.classList.remove(THEME_SWITCHING_CLASS);
            });

            it("stops them from the moment the theme changes until two frames after the new one is in place", async () => {
                await new Promise((resolve) => {
                    void setTheme("dark").then(resolve);
                    expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);
                    darkTheme.onload!({} as Event);
                });

                drawFrames(1);
                expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);
                drawFrames(1);
                expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(false);
            });

            it("lets them run again when the theme's stylesheet fails to load", async () => {
                await new Promise((resolve) => {
                    setTheme("light").catch(resolve);
                    lightTheme.onerror!("call onerror");
                });

                drawFrames(2);
                expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(false);
            });
        });

        it("should switch theme if CSS are preloaded", async () => {
            // When
            vi.spyOn(document, "styleSheets", "get").mockReturnValue([lightTheme] as any);

            await setTheme("light");

            // Then
            expect(lightTheme.disabled).toBe(false);
            expect(darkTheme.disabled).toBe(true);
        });

        it("should switch theme if CSS is loaded during pooling", async () => {
            // When
            vi.useFakeTimers();
            await new Promise((resolve) => {
                void setTheme("light").then(resolve);
                vi.spyOn(document, "styleSheets", "get").mockReturnValue([lightTheme] as any);
                vi.advanceTimersByTime(200);
            });

            // Then
            expect(lightTheme.disabled).toBe(false);
            expect(darkTheme.disabled).toBe(true);
        });

        it("should reject promise if polling maximum value is reached", async () => {
            vi.useFakeTimers();
            const prom = setTheme("light");
            vi.advanceTimersByTime(200 * 10);
            await expect(prom).rejects.toBeUndefined();
        });
    });

    describe("enumerateThemes", () => {
        it("should return a list of themes", () => {
            expect(enumerateThemes()).toEqual({
                "light": "Light",
                "light-high-contrast": "Light high contrast",
                "dark": "Dark",
            });
        });
    });

    describe("getOrderedThemes", () => {
        it("should return the themes without the high contrast one", () => {
            expect(getOrderedThemes()).toEqual([
                { id: "light", name: "Light" },
                { id: "dark", name: "Dark" },
            ]);
        });
    });
});
