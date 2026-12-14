/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The app's own credentials for Telegram's API, from my.telegram.org, which builds take from config.local.json. */
export interface TelegramCredentials {
    apiId: number;
    apiHash: string;
}

/** Reads `telegram_api_id` and `telegram_api_hash` from the app's config. */
export function telegramCredentials(config: unknown): TelegramCredentials | null {
    if (!config || typeof config !== "object") return null;
    const { telegram_api_id: rawId, telegram_api_hash: apiHash } = config as Record<string, unknown>;
    const apiId = typeof rawId === "string" ? Number(rawId) : rawId;
    if (typeof apiId !== "number" || !Number.isSafeInteger(apiId) || apiId <= 0) return null;
    if (typeof apiHash !== "string" || !/^[0-9a-f]{32}$/i.test(apiHash)) return null;
    return { apiId, apiHash };
}
