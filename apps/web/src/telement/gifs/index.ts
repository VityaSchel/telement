/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Telement's GIF search on GIPHY and sending a GIF as an uploaded copy, which the composer drawer's GIFs tab builds on.
 */

export { giphyApiKey } from "./giphyConfig";
export { GiphyClient, type GiphyClientOptions, type GiphyPage, type GiphyRequestOptions } from "./GiphyClient";
export { GiphyError, type GiphyErrorKind } from "./GiphyError";
export type { GiphyGif, GiphyImage } from "./parseGiphyResponse";
export { GifDownloadError, type GifDownloadFailure } from "./downloadGifFile";
export { sendGif, type SendGifOptions } from "./sendGif";
