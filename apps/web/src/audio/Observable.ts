/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

export type ObservableListener<T> = (value: T) => void;

/**
 * A value that changes over time, whose listeners can stop listening.
 */
export class Observable<T> {
    private listeners: ObservableListener<T>[] = [];

    /**
     * Calls `listener` with each new value.
     * @returns a function that stops calling it.
     */
    public onUpdate(listener: ObservableListener<T>): () => void {
        this.listeners.push(listener);
        return () => {
            const index = this.listeners.indexOf(listener);
            if (index >= 0) this.listeners.splice(index, 1);
        };
    }

    public update(value: T): void {
        // A copy, as a listener may stop listening as it is called
        for (const listener of this.listeners.slice()) listener(value);
    }

    /** Drops every listener. */
    public close(): void {
        this.listeners = [];
    }
}
