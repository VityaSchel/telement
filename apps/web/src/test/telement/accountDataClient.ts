/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

/** A fake client with only account data, which keeps what is written to it, for tests that read it back. */
export interface AccountDataClient {
    client: MatrixClient;
    accountData: Map<string, MatrixEvent>;
    /** Sets the content of the user's account data of a type, as synced from the server. */
    setContent: (type: string, content: object) => void;
}

export function accountDataClient(): AccountDataClient {
    const accountData = new Map<string, MatrixEvent>();
    const setContent = (type: string, content: object): void => {
        accountData.set(type, new MatrixEvent({ type, content }));
    };
    const client = {
        getAccountData: (type: string) => accountData.get(type),
        setAccountData: vi.fn(async (type: string, content: object) => {
            setContent(type, content);
            return {};
        }),
    } as unknown as MatrixClient;
    return { client, accountData, setContent };
}
