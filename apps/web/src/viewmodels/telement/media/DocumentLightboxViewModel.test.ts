/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { type MouseEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { EventType, MatrixEvent, MsgType, type RoomMember } from "matrix-js-sdk/src/matrix";
import { stubClient } from "test-utils";

import dis from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import { type RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import { checkMediaSavingAllowed, saveAs, saveMediaAs } from "../../../telement/media/saveMediaAs";
import { type DocumentViewerControls } from "../../../telement/media/DocumentViewerControls";
import { DocumentLightboxViewModel, type DocumentLightboxViewModelProps } from "./DocumentLightboxViewModel";

vi.mock("../../../dispatcher/dispatcher");
vi.mock("../../../telement/media/saveMediaAs", () => ({
    checkMediaSavingAllowed: vi.fn(),
    saveAs: vi.fn(),
    saveMediaAs: vi.fn(),
}));

function createEvent(content: Record<string, unknown> = {}): MatrixEvent {
    return new MatrixEvent({
        type: EventType.RoomMessage,
        room_id: "!room:server",
        event_id: "$pdf:server",
        sender: "@alice:server",
        origin_server_ts: new Date(2026, 10, 26, 10, 5).getTime(),
        content: {
            msgtype: MsgType.File,
            body: "report.pdf",
            url: "mxc://server/report",
            info: { mimetype: "application/pdf", size: 66355 },
            ...content,
        },
    });
}

function createControls(overrides: Partial<DocumentViewerControls> = {}): DocumentViewerControls {
    return { currentPage: 1, pageCount: 12, goToPage: vi.fn(), zoomIn: vi.fn(), zoomOut: vi.fn(), ...overrides };
}

describe("DocumentLightboxViewModel", () => {
    let onFinished: Mock<() => void>;
    let vm: DocumentLightboxViewModel | undefined;

    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

    function createVm(overrides: Partial<DocumentLightboxViewModelProps> = {}): DocumentLightboxViewModel {
        vm = new DocumentLightboxViewModel({ mxEvent: createEvent(), onFinished, ...overrides });
        return vm;
    }

    beforeEach(() => {
        stubClient();
        onFinished = vi.fn<() => void>();
        vi.mocked(checkMediaSavingAllowed).mockReturnValue(undefined);
        vi.mocked(saveMediaAs).mockResolvedValue(undefined);
        vi.mocked(saveAs).mockResolvedValue(undefined);
    });

    afterEach(() => {
        vm?.dispose();
        vm = undefined;
        document.body.className = "";
        vi.restoreAllMocks();
        vi.mocked(dis.dispatch).mockClear();
        vi.mocked(saveMediaAs).mockReset();
        vi.mocked(saveAs).mockReset();
    });

    describe("top bar", () => {
        it("shows the sender, the date, a link to the message and the file's name and size", () => {
            const forEvent = vi.fn().mockReturnValue("https://matrix.to/#/!room:server/$pdf:server");
            const mxEvent = createEvent();
            mxEvent.sender = {
                name: "Alice",
                getMxcAvatarUrl: () => undefined,
            } as unknown as RoomMember;

            const current = createVm({
                mxEvent,
                permalinkCreator: { forEvent } as unknown as RoomPermalinkCreator,
            }).getSnapshot();

            expect(current).toMatchObject({
                senderName: "Alice",
                senderId: "@alice:server",
                canViewSender: true,
                dateHref: "https://matrix.to/#/!room:server/$pdf:server",
                title: "report.pdf (64.8 KB)",
                canSave: true,
                hasOptions: true,
                optionsOpen: false,
            });
            expect(current.dateLabel).toContain("2026");
            expect(forEvent).toHaveBeenCalledWith("$pdf:server");
        });

        it("makes the links to the message itself when it isn't given any", () => {
            createVm();

            expect(vm!.permalinkCreator).toBeDefined();
            expect(vm!.getSnapshot().dateHref).toContain("$pdf:server");
        });

        it("names a module's file and shows no sender or options for it", () => {
            const current = createVm({
                mxEvent: undefined,
                file: { mimetype: "text/markdown", name: "notes.md", blob: vi.fn() },
            }).getSnapshot();

            expect(current).toMatchObject({ title: "notes.md", canSave: true, hasOptions: false });
            expect(current.senderName).toBeUndefined();
            expect(vm!.media).toMatchObject({ name: "notes.md" });
        });

        it("titles a module's file without a name generically", () => {
            createVm({ mxEvent: undefined, file: { mimetype: "text/markdown", blob: vi.fn() } });

            expect(vm!.getSnapshot().title).toBe("Document");
        });

        it("hands the document viewer the message's file", () => {
            createVm();

            expect(vm!.media).toMatchObject({ uri: "mxc://server/report", name: "report.pdf", size: 66355 });
        });

        it("uses the high contrast theme when the app does", () => {
            document.body.classList.add("cpd-theme-dark-hc");

            expect(createVm().getSnapshot().highContrast).toBe(true);
        });

        it("asks a module whether the file may be saved", async () => {
            vi.mocked(checkMediaSavingAllowed).mockReturnValue(Promise.resolve(false));
            createVm();

            expect(vm!.getSnapshot().canSave).toBe(false);
            await flush();
            expect(vm!.getSnapshot().canSave).toBe(false);
        });
    });

    describe("actions", () => {
        it("closes", () => {
            createVm().onClose();

            expect(onFinished).toHaveBeenCalledTimes(1);
        });

        it("saves the message's file with Telement's Save as…", async () => {
            const mxEvent = createEvent();
            createVm({ mxEvent });

            const saving = vm!.onSaveClick();
            expect(vm!.getSnapshot().saving).toBe(true);
            await saving;

            expect(saveMediaAs).toHaveBeenCalledWith(mxEvent, expect.anything());
            expect(vm!.getSnapshot().saving).toBe(false);
        });

        it("saves a module's file under its name", async () => {
            const blob = vi.fn();
            createVm({ mxEvent: undefined, file: { mimetype: "application/pdf", name: "spec.pdf", blob } });

            await vm!.onSaveClick();

            expect(saveAs).toHaveBeenCalledWith("spec.pdf", blob);
            expect(saveMediaAs).not.toHaveBeenCalled();
        });

        it("doesn't save a file a module forbids saving", async () => {
            vi.mocked(checkMediaSavingAllowed).mockReturnValue(Promise.resolve(false));
            createVm();
            await flush();

            await vm!.onSaveClick();

            expect(saveMediaAs).not.toHaveBeenCalled();
        });

        it("opens the message's options next to the button and closes them", () => {
            createVm();
            const rect = new DOMRect(10, 20, 36, 36);
            const button = { getBoundingClientRect: () => rect } as unknown as HTMLElement;

            vm!.onOptionsClick(button);
            expect(vm!.getSnapshot().optionsOpen).toBe(true);
            expect(vm!.optionsAnchor).toBe(rect);

            vm!.closeOptions();
            expect(vm!.getSnapshot().optionsOpen).toBe(false);
            expect(vm!.optionsAnchor).toBeUndefined();
        });

        it("shows the sender's profile and closes", () => {
            const mxEvent = createEvent();
            const sender = { name: "Alice", getMxcAvatarUrl: () => undefined } as unknown as RoomMember;
            mxEvent.sender = sender;
            createVm({ mxEvent });

            vm!.onSenderClick();

            expect(dis.dispatch).toHaveBeenCalledWith({ action: Action.ViewUser, member: sender });
            expect(onFinished).toHaveBeenCalledTimes(1);
        });

        it("shows the message in its room from the date and closes", () => {
            createVm();
            const event = { preventDefault: vi.fn() } as unknown as MouseEvent<HTMLAnchorElement>;

            vm!.onDateClick(event);

            expect(event.preventDefault).toHaveBeenCalled();
            expect(dis.dispatch).toHaveBeenCalledWith({
                action: Action.ViewRoom,
                event_id: "$pdf:server",
                highlighted: true,
                room_id: "!room:server",
            });
            expect(onFinished).toHaveBeenCalledTimes(1);
        });
    });

    describe("document controls", () => {
        it("shows no page field or zoom until the document offers them, and again once it takes them back", () => {
            createVm();
            expect(vm!.getSnapshot()).toMatchObject({ pageCount: 0, canZoom: false });

            vm!.setControls(createControls({ currentPage: 3 }));
            expect(vm!.getSnapshot()).toMatchObject({
                pageCount: 12,
                currentPage: 3,
                pageInput: "3",
                canZoom: true,
            });

            vm!.setControls();
            expect(vm!.getSnapshot()).toMatchObject({ pageCount: 0, canZoom: false });
        });

        it("zooms the document", () => {
            const controls = createControls();
            createVm().setControls(controls);

            vm!.zoomIn();
            vm!.zoomOut();

            expect(controls.zoomIn).toHaveBeenCalledTimes(1);
            expect(controls.zoomOut).toHaveBeenCalledTimes(1);
        });

        it("follows the document as it scrolls", () => {
            createVm().setControls(createControls());

            vm!.setControls(createControls({ currentPage: 5 }));

            expect(vm!.getSnapshot()).toMatchObject({ currentPage: 5, pageInput: "5" });
        });

        it("goes to the page typed into the field on Enter", () => {
            const controls = createControls();
            createVm().setControls(controls);

            vm!.onPageInputChange("7");
            vm!.onPageSubmit();

            expect(controls.goToPage).toHaveBeenCalledWith(7);
        });

        it("keeps a typed page while the document scrolls", () => {
            createVm().setControls(createControls());

            vm!.onPageInputChange("12");
            vm!.setControls(createControls({ currentPage: 2 }));

            expect(vm!.getSnapshot()).toMatchObject({ currentPage: 2, pageInput: "12" });
        });

        it("goes to a typed page when the field loses focus, and nowhere when nothing was typed", () => {
            const controls = createControls();
            createVm().setControls(controls);

            vm!.onPageInputBlur();
            expect(controls.goToPage).not.toHaveBeenCalled();

            vm!.onPageInputChange("4");
            vm!.onPageInputBlur();
            expect(controls.goToPage).toHaveBeenCalledWith(4);
        });

        it.each(["0", "13", "abc", "2.5", ""])("puts the current page back instead of going to %j", (typed) => {
            const controls = createControls({ currentPage: 3 });
            createVm().setControls(controls);

            vm!.onPageInputChange(typed);
            vm!.onPageSubmit();

            expect(controls.goToPage).not.toHaveBeenCalled();
            expect(vm!.getSnapshot().pageInput).toBe("3");
        });

        it("abandons a typed page on Escape, and follows the document again", () => {
            const controls = createControls({ currentPage: 3 });
            createVm().setControls(controls);

            vm!.onPageInputChange("9");
            vm!.onPageInputCancel();
            expect(vm!.getSnapshot().pageInput).toBe("3");

            vm!.onPageInputBlur();
            vm!.setControls(createControls({ currentPage: 4 }));
            expect(controls.goToPage).not.toHaveBeenCalled();
            expect(vm!.getSnapshot().pageInput).toBe("4");
        });
    });
});
