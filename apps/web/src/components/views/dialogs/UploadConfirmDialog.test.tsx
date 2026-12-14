/*
Copyright 2025 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { render, screen, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { secureRandomString } from "matrix-js-sdk/src/randomstring";
import { vi, describe, it, expect, beforeEach, afterEach, type Mock } from "vitest";
import { mockPlatformPeg, unmockPlatformPeg } from "test-utils";

import UploadConfirmDialog from "./UploadConfirmDialog.tsx";
import type { CompressedMedia } from "../../../BasePlatform";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { fileSize } from "../../../utils/FileUtils";

// happy-dom has no ImageDecoder, which the animated picture check tries first
vi.mock("../../../utils/Image", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../utils/Image")>()),
    blobIsAnimated: vi.fn(async () => false),
}));

/**
 * The shared media preview tile hides the image until it has loaded it once out of band, which jsdom
 * never does: it fires neither `load` nor `error` for a real element. Stub the loader so the preview
 * settles into its loaded state.
 */
class MockImage {
    public onload: (() => void) | null = null;
    public onerror: ((error: unknown) => void) | null = null;
    public naturalWidth = 320;
    public naturalHeight = 240;
    private internalSrc = "";

    public get src(): string {
        return this.internalSrc;
    }

    public set src(value: string) {
        this.internalSrc = value;
        setTimeout(() => this.onload?.(), 0);
    }
}

/**
 * The video and audio tiles probe their source the same way, through a detached element that
 * happy-dom never loads either. Resolve the probe as soon as a source is set.
 */
function mockMediaElement(element: HTMLElement): void {
    Object.defineProperties(element, {
        videoWidth: { configurable: true, value: 320 },
        videoHeight: { configurable: true, value: 240 },
        src: {
            configurable: true,
            get: () => element.getAttribute("src") ?? "",
            set: (value: string) => {
                element.setAttribute("src", value);
                setTimeout(() => (element as HTMLMediaElement).onloadedmetadata?.(new Event("loadedmetadata")), 0);
            },
        },
    });
}

describe("<UploadConfirmDialog />", () => {
    const originalImage = window.Image;
    const createElement = document.createElement.bind(document);

    beforeEach(() => {
        window.Image = MockImage as unknown as typeof window.Image;
        vi.spyOn(document, "createElement").mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
            const element = createElement(tagName, options);
            if (tagName === "video" || tagName === "audio") mockMediaElement(element);
            return element;
        }) as typeof document.createElement);
    });

    afterEach(async () => {
        window.Image = originalImage;
        vi.mocked(document.createElement).mockRestore();
        await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, null);
    });

    it("should display image preview", async () => {
        const url = "blob:null/1234-5678-9101-1121";
        vi.spyOn(URL, "createObjectURL").mockReturnValue(url);

        const file = new File([secureRandomString(1024 * 124)], "image.png", { type: "image/png" });
        const { asFragment, getByRole } = render(
            <UploadConfirmDialog file={file} currentIndex={0} totalFiles={1} onFinished={vi.fn()} />,
        );

        // The preview labels the image with the file name.
        await waitFor(() => expect(getByRole("img", { name: "image.png" })).toHaveAttribute("src", url));
        expect(asFragment()).toMatchSnapshot();
    });
    it.each([
        ["video", "video/mp4", "clip.mp4"],
        ["audio", "audio/ogg", "voice.ogg"],
    ])("should display %s preview", async (tag, type, name) => {
        const url = "blob:null/1234-5678-9101-1121";
        vi.spyOn(URL, "createObjectURL").mockReturnValue(url);

        const file = new File([secureRandomString(1024 * 124)], name, { type });
        const { container } = render(
            <UploadConfirmDialog file={file} currentIndex={0} totalFiles={1} onFinished={vi.fn()} />,
        );

        await waitFor(() => expect(container.querySelector(tag)).toHaveAttribute("src", url));
    });

    it("should display a file with no media preview", () => {
        const file = new File(["hello"], "notes.txt", { type: "text/plain" });
        const { container, getByText } = render(
            <UploadConfirmDialog file={file} currentIndex={0} totalFiles={1} onFinished={vi.fn()} />,
        );

        expect(getByText("notes.txt")).toBeInTheDocument();
        expect(container.querySelector("img, video, audio")).toBeNull();
    });

    describe("Compress images", () => {
        const screenshot = new File([new Uint8Array(5_000_000)], "Screenshot.png", { type: "image/png" });
        const original = fileSize(screenshot.size);
        const compressMedia = vi.fn<(kind: string, file: Blob) => Promise<CompressedMedia | null>>();

        function jpeg(size: number): CompressedMedia {
            return { data: new Uint8Array(size), mimetype: "image/jpeg", width: 2560, height: 1440 };
        }

        function renderDialog(file = screenshot): Mock {
            const onFinished = vi.fn();
            render(<UploadConfirmDialog file={file} currentIndex={0} totalFiles={1} onFinished={onFinished} />);
            return onFinished;
        }

        const checkbox = (): Promise<HTMLElement> => screen.findByRole("checkbox", { name: "Compress images" });

        beforeEach(async () => {
            vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:null/1234");
            mockPlatformPeg({ compressMedia, supportsMediaCompression: () => true });
            await SettingsStore.setValue("Media.compress", null, SettingLevel.DEVICE, true);
        });

        afterEach(async () => {
            compressMedia.mockReset();
            unmockPlatformPeg();
            await SettingsStore.setValue("Media.compress", null, SettingLevel.DEVICE, null);
        });

        it("shows the original size while the helper compresses, then what the upload will weigh", async () => {
            let done!: (media: CompressedMedia) => void;
            compressMedia.mockReturnValue(new Promise((resolve) => (done = resolve)));
            renderDialog();

            expect(await checkbox()).toBeChecked();
            expect(screen.getByText(original)).toBeInTheDocument();
            expect(compressMedia).toHaveBeenCalledExactlyOnceWith("image", screenshot);

            done(jpeg(420_000));
            expect(await screen.findByText(`${original} → ${fileSize(420_000)}`)).toBeInTheDocument();
        });

        it("uploads the compressed copy without compressing it again", async () => {
            compressMedia.mockResolvedValue(jpeg(420_000));
            const onFinished = renderDialog();
            await screen.findByText(`${original} → ${fileSize(420_000)}`);

            await userEvent.click(screen.getByRole("button", { name: "Upload" }));

            expect(onFinished).toHaveBeenCalledWith(true, false, undefined, expect.any(Promise));
            const sent: File = await onFinished.mock.calls[0][3];
            expect(sent).toMatchObject({ name: "Screenshot.jpg", type: "image/jpeg", size: 420_000 });
            expect(compressMedia).toHaveBeenCalledTimes(1);
        });

        it("shows and uploads the original when the copy isn't smaller", async () => {
            compressMedia.mockResolvedValue(jpeg(6_000_000));
            const onFinished = renderDialog();
            await waitFor(() => expect(compressMedia).toHaveBeenCalled());

            await userEvent.click(screen.getByRole("button", { name: "Upload" }));

            expect(screen.getByText(original)).toBeInTheDocument();
            expect(await onFinished.mock.calls[0][3]).toBe(screenshot);
        });

        it("remembers unticking for the next uploads and sends the original, keeping the copy for ticking again", async () => {
            compressMedia.mockResolvedValue(jpeg(420_000));
            const onFinished = renderDialog();
            await screen.findByText(`${original} → ${fileSize(420_000)}`);

            await userEvent.click(await checkbox());

            expect(await checkbox()).not.toBeChecked();
            expect(SettingsStore.getValue("Media.compress")).toBe(false);
            expect(screen.getByText(original)).toBeInTheDocument();
            await userEvent.click(screen.getByRole("button", { name: "Upload" }));
            expect(await onFinished.mock.calls[0][3]).toBe(screenshot);

            await userEvent.click(await checkbox());
            expect(await screen.findByText(`${original} → ${fileSize(420_000)}`)).toBeInTheDocument();
            expect(compressMedia).toHaveBeenCalledTimes(1);
        });

        it("starts unticked when it was unticked last time, and compresses only once ticked", async () => {
            await SettingsStore.setValue("Media.compress", null, SettingLevel.DEVICE, false);
            compressMedia.mockResolvedValue(jpeg(420_000));
            renderDialog();

            expect(await checkbox()).not.toBeChecked();
            expect(compressMedia).not.toHaveBeenCalled();

            await userEvent.click(await checkbox());
            expect(await screen.findByText(`${original} → ${fileSize(420_000)}`)).toBeInTheDocument();
        });

        it("isn't offered for a video", async () => {
            renderDialog(new File([new Uint8Array(100)], "clip.mp4", { type: "video/mp4" }));
            await waitFor(() => expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument());
            expect(screen.queryByRole("checkbox", { name: "Compress images" })).not.toBeInTheDocument();
            expect(compressMedia).not.toHaveBeenCalled();
        });

        it("isn't offered in a browser, which leaves the file to the upload", async () => {
            mockPlatformPeg({ compressMedia, supportsMediaCompression: () => false });
            const onFinished = renderDialog();
            await userEvent.click(screen.getByRole("button", { name: "Upload" }));
            expect(screen.queryByRole("checkbox", { name: "Compress images" })).not.toBeInTheDocument();
            expect(onFinished).toHaveBeenCalledWith(true, false, undefined, undefined);
            expect(compressMedia).not.toHaveBeenCalled();
        });
    });

    describe("metadata option", () => {
        const image = (): File => new File(["image"], "image.jpg", { type: "image/jpeg" });
        const checkbox = (): HTMLElement =>
            screen.getByRole("checkbox", { name: "Remove location and other metadata" });

        beforeEach(async () => {
            await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, true);
        });

        it("is offered, ticked, for media whose metadata can be removed", () => {
            render(<UploadConfirmDialog file={image()} onFinished={vi.fn()} />);

            expect(checkbox()).toBeEnabled();
            expect(checkbox()).toBeChecked();
        });

        it("is not shown when the labs feature is disabled", async () => {
            await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, false);
            const onFinished = vi.fn();
            render(<UploadConfirmDialog file={image()} onFinished={onFinished} />);

            expect(screen.queryByRole("checkbox")).toBeNull();
            await userEvent.click(screen.getByRole("button", { name: "Upload" }));
            expect(onFinished).toHaveBeenCalledWith(true, false, undefined, undefined);
        });

        it.each([
            ["media whose metadata can't be removed", new File(["audio"], "voice.ogg", { type: "audio/ogg" })],
            ["files which are not media", new File(["hello"], "notes.txt", { type: "text/plain" })],
        ])("is not shown for %s", async (_, file) => {
            const onFinished = vi.fn();
            render(<UploadConfirmDialog file={file} onFinished={onFinished} />);

            expect(screen.queryByRole("checkbox")).toBeNull();
            await userEvent.click(screen.getByRole("button", { name: "Upload" }));
            expect(onFinished).toHaveBeenCalledWith(true, false, undefined, undefined);
        });

        it("passes on the choice to keep the metadata", async () => {
            const onFinished = vi.fn();
            render(<UploadConfirmDialog file={image()} onFinished={onFinished} />);

            await userEvent.click(checkbox());
            await userEvent.click(screen.getByRole("button", { name: "Upload" }));

            expect(onFinished).toHaveBeenCalledWith(true, false, false, undefined);
        });

        it("passes on the choice when uploading all files", async () => {
            const onFinished = vi.fn();
            render(<UploadConfirmDialog file={image()} currentIndex={0} totalFiles={2} onFinished={onFinished} />);

            await userEvent.click(screen.getByRole("button", { name: "Upload all" }));

            expect(onFinished).toHaveBeenCalledWith(true, true, true, undefined);
        });
    });
});
