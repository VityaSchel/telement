/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The renditions of a GIF that Telement asks GIPHY for: the grid's (with their first frames) and the ones to send. */
const GIPHY_RENDITIONS = [
    "fixed_height",
    "fixed_height_still",
    "fixed_width",
    "fixed_width_still",
    "original",
    "original_still",
    "downsized_medium",
    "downsized",
] as const;

/** GIPHY's name of a rendition Telement asks for. */
export type GiphyRenditionName = (typeof GIPHY_RENDITIONS)[number];

/** GIPHY's `fields` parameter naming what this parser reads, so that responses carry nothing else. */
export const GIPHY_FIELDS = [
    "id",
    "title",
    "alt_text",
    "username",
    ...GIPHY_RENDITIONS.map((name) => `images.${name}`),
].join(",");

/** The renditions a grid can show a GIF with, best first, each with its first frame: GIPHY advises its fixed sizes. */
const PREVIEWS: ReadonlyArray<[GiphyRenditionName, GiphyRenditionName]> = [
    ["fixed_height", "fixed_height_still"],
    ["fixed_width", "fixed_width_still"],
    ["original", "original_still"],
];

/** One rendition of a GIF. URLs are kept exactly as GIPHY gave them, which its terms ask for. */
export interface GiphyImage {
    /** The GIF file. */
    readonly url: string;
    readonly width: number;
    readonly height: number;
    /** The GIF file's size in bytes, which GIPHY says may be a little off. */
    readonly size?: number;
    /** The same rendition as an animated WebP, which GIPHY has for its animated renditions. */
    readonly webp?: string;
}

/** A GIF from GIPHY's search or trending results. */
export interface GiphyGif {
    readonly id: string;
    /** GIPHY's title, such as "Happy Dance GIF by Foo"; may be empty. */
    readonly title: string;
    /** A description for screen readers, which GIPHY has for popular GIFs only. */
    readonly altText?: string;
    /** The GIPHY user who made or uploaded the GIF, for crediting them. */
    readonly username?: string;
    /** The renditions Telement asked for that GIPHY has, by GIPHY's names. */
    readonly images: Readonly<Partial<Record<GiphyRenditionName, GiphyImage>>>;
    /** What a grid shows: `fixed_height`, else `fixed_width`, else `original`. */
    readonly preview: GiphyImage;
    /** The preview's first frame, for when GIFs don't play. */
    readonly still?: GiphyImage;
}

/** What a response of GIPHY's search or trending endpoints says. */
export interface GiphyResponse {
    /** The GIFs in GIPHY's order, without the ones that have no rendition to show. */
    readonly gifs: GiphyGif[];
    /** GIPHY's status, which its error responses carry too. */
    readonly status?: number;
    /** Empty in the stand-in response GIPHY sends during an outage. */
    readonly responseId?: string;
    readonly offset?: number;
    /** How many results the page has, counting any that Telement can't show. */
    readonly count?: number;
    readonly totalCount?: number;
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | undefined {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

function asText(value: unknown): string | undefined {
    return typeof value === "string" && value ? value : undefined;
}

/** A count or size, which GIPHY sends as a string of digits. */
function asNumber(value: unknown): number | undefined {
    if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
    return typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : undefined;
}

/** A URL on GIPHY's servers over HTTPS; anything else in a response isn't loaded. */
function asMediaUrl(value: unknown): string | undefined {
    const text = asText(value);
    if (!text || !URL.canParse(text)) return undefined;
    const url = new URL(text);
    const isGiphyHost = url.hostname === "giphy.com" || url.hostname.endsWith(".giphy.com");
    return url.protocol === "https:" && isGiphyHost ? text : undefined;
}

function parseImage(value: unknown): GiphyImage | undefined {
    const image = asObject(value);
    const url = asMediaUrl(image?.url);
    const width = asNumber(image?.width);
    const height = asNumber(image?.height);
    if (!image || !url || !width || !height) return undefined;

    const size = asNumber(image.size);
    const webp = asMediaUrl(image.webp);
    return { url, width, height, ...(size !== undefined && { size }), ...(webp && { webp }) };
}

function parseGif(value: unknown): GiphyGif | undefined {
    const gif = asObject(value);
    const id = asText(gif?.id);
    const images = asObject(gif?.images);
    if (!gif || !id || !images) return undefined;

    const parsedImages: Partial<Record<GiphyRenditionName, GiphyImage>> = {};
    for (const name of GIPHY_RENDITIONS) {
        const image = parseImage(images[name]);
        if (image) parsedImages[name] = image;
    }

    const shown = PREVIEWS.find(([name]) => parsedImages[name]);
    if (!shown) return undefined;
    const [previewName, stillName] = shown;
    const altText = asText(gif.alt_text);
    const username = asText(gif.username);
    return {
        id,
        title: typeof gif.title === "string" ? gif.title : "",
        ...(altText && { altText }),
        ...(username && { username }),
        images: parsedImages,
        preview: parsedImages[previewName]!,
        ...(parsedImages[stillName] && { still: parsedImages[stillName] }),
    };
}

/** Reads a response of GIPHY's search or trending endpoints, whose numbers come as strings. */
export function parseGiphyResponse(json: unknown): GiphyResponse {
    const response = asObject(json);
    const meta = asObject(response?.meta);
    const pagination = asObject(response?.pagination);
    const data = Array.isArray(response?.data) ? response.data : [];
    return {
        gifs: data.map(parseGif).filter((gif) => gif !== undefined),
        status: asNumber(meta?.status),
        responseId: typeof meta?.response_id === "string" ? meta.response_id : undefined,
        offset: asNumber(pagination?.offset),
        count: asNumber(pagination?.count),
        totalCount: asNumber(pagination?.total_count),
    };
}
