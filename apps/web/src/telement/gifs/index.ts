/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Telement's GIF search on GIPHY, sending a GIF as an uploaded copy, and the user's GIFs, which the composer drawer's
 * GIFs tab and the message menu build on.
 */

export { giphyApiKey } from "./giphyConfig";
export { GiphyClient, type GiphyPage } from "./GiphyClient";
export { GiphyError, type GiphyErrorKind } from "./GiphyError";
export type { GiphyGif, GiphyImage } from "./parseGiphyResponse";
export { sendGif, sendSavedGif } from "./sendGif";
export { getSavedGifs, SAVED_GIFS_EVENT_TYPE, type SavedGif } from "./savedGifs";
export { findSavedGifOfMessage, isGifMessage } from "./gifLibrary";
