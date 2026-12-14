/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";

import { Observable } from "./Observable";

describe("Observable", () => {
    it("gives each new value to every listener", () => {
        const observable = new Observable<number>();
        const first = vi.fn();
        const second = vi.fn();
        observable.onUpdate(first);
        observable.onUpdate(second);

        observable.update(5);

        expect(first).toHaveBeenCalledWith(5);
        expect(second).toHaveBeenCalledWith(5);
    });

    it("stops only the listener whose function is called", () => {
        const observable = new Observable<number>();
        const stopped = vi.fn();
        const kept = vi.fn();
        const stop = observable.onUpdate(stopped);
        observable.onUpdate(kept);

        stop();
        stop();
        observable.update(5);

        expect(stopped).not.toHaveBeenCalled();
        expect(kept).toHaveBeenCalledWith(5);
    });

    it("drops every listener once closed", () => {
        const observable = new Observable<number>();
        const listener = vi.fn();
        observable.onUpdate(listener);

        observable.close();
        observable.update(5);

        expect(listener).not.toHaveBeenCalled();
    });
});
