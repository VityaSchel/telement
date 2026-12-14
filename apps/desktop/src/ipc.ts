/*
Copyright 2022-2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    app,
    desktopCapturer,
    ipcMain,
    powerSaveBlocker,
    TouchBar,
    nativeImage,
    session,
    shell,
    systemPreferences,
} from "electron";

import IpcMainEvent = Electron.IpcMainEvent;
import { randomArray } from "./utils.js";
import { consumeDisplayMediaCallback } from "./displayMediaCallback.js";
import Store, { clearData } from "./store.js";
import { getConfig } from "./config.js";
// Telement: the updater that installs only signed releases on macOS and Windows
import { autoUpdater } from "./telement/autoUpdater.js";
// Telement: the media helper
import { compressMedia, findMediaHelper, FrameSessions, isMediaKind } from "./telement/mediaHelper.js";
// Telement: Telegram account import
import { telegramCredentials } from "./telement/telegramCredentials.js";
import { TelegramBridge } from "./telement/telegramSession.js";

// Telement: the panes of System Settings that allow the app to use the camera or the microphone
const MAC_MEDIA_PRIVACY_SETTINGS = {
    camera: "x-apple.systempreferences:com.apple.preference.security?Privacy_Camera",
    microphone: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
} as const;

type MediaAccessKind = keyof typeof MAC_MEDIA_PRIVACY_SETTINGS;

function isMediaAccessKind(kind: unknown): kind is MediaAccessKind {
    return kind === "camera" || kind === "microphone";
}

let focusHandlerAttached = false;
function getMediaHelper(): string | null {
    return findMediaHelper(process.resourcesPath, app.isPackaged);
}
const frameSessions = new FrameSessions(getMediaHelper);
/** The app's one Telegram session, which electron-main ends as the app quits. */
export const telegramBridge = new TelegramBridge(getMediaHelper, () => telegramCredentials(getConfig()));

/** Telement: runs a call that may fail, for the web app to get the failure as an error rather than no reply. */
async function settle(call: () => Promise<unknown>): Promise<{ ret?: unknown; error?: string }> {
    try {
        return { ret: await call() };
    } catch (e) {
        console.error("An IPC call failed", e);
        return { error: e instanceof Error ? e.message : String(e) };
    }
}

ipcMain.on("loudNotification", function (): void {
    if (process.platform === "win32" || process.platform === "linux") {
        if (global.mainWindow && !global.mainWindow.isFocused() && !focusHandlerAttached) {
            global.mainWindow.flashFrame(true);
            global.mainWindow.once("focus", () => {
                global.mainWindow?.flashFrame(false);
                focusHandlerAttached = false;
            });
            focusHandlerAttached = true;
        }
    }
});

let powerSaveBlockerId: number | null = null;
ipcMain.on("app_onAction", function (_ev: IpcMainEvent, payload) {
    switch (payload.action) {
        case "call_state": {
            if (powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
                if (payload.state === "ended") {
                    powerSaveBlocker.stop(powerSaveBlockerId);
                    powerSaveBlockerId = null;
                }
            } else {
                if (powerSaveBlockerId === null && payload.state === "connected") {
                    powerSaveBlockerId = powerSaveBlocker.start("prevent-display-sleep");
                }
            }
            break;
        }
    }
});

ipcMain.on("ipcCall", async function (_ev: IpcMainEvent, payload) {
    const store = Store.instance;
    if (!global.mainWindow || !store) return;

    const args = payload.args || [];
    let ret: any;
    let error: string | { message: string; name?: string } | undefined;

    switch (payload.name) {
        case "getUpdateFeedUrl":
            ret = autoUpdater.getFeedURL();
            break;
        case "setLanguage":
            global.appLocalization.setAppLocale(args[0]);
            break;
        case "getAppVersion":
            ret = app.getVersion();
            break;
        case "focusWindow":
            if (global.mainWindow.isMinimized()) {
                global.mainWindow.restore();
            } else {
                global.mainWindow.show();
                global.mainWindow.focus();
            }
            break;

        case "navigateBack":
            if (global.mainWindow.webContents.canGoBack()) {
                global.mainWindow.webContents.goBack();
            }
            break;
        case "navigateForward":
            if (global.mainWindow.webContents.canGoForward()) {
                global.mainWindow.webContents.goForward();
            }
            break;
        case "setSpellCheckEnabled":
            if (typeof args[0] !== "boolean") return;

            session.defaultSession.setSpellCheckerEnabled(args[0]);
            store.set("spellCheckerEnabled", args[0]);
            break;

        case "getSpellCheckEnabled":
            ret = store.get("spellCheckerEnabled");
            break;

        case "setSpellCheckLanguages":
            try {
                session.defaultSession.setSpellCheckerLanguages(args[0]);
            } catch (er) {
                console.log("There were problems setting the spellcheck languages", er);
            }
            break;

        case "getSpellCheckLanguages":
            ret = session.defaultSession.getSpellCheckerLanguages();
            break;
        case "getAvailableSpellCheckLanguages":
            ret = session.defaultSession.availableSpellCheckerLanguages;
            break;

        case "getPickleKey":
            try {
                ret = (await store.getSecret(`${args[0]}|${args[1]}`)) ?? null;
            } catch (e) {
                // An error is thrown if we can't initialise safeStorage, or if a stored secret exists
                // but can't be decrypted this launch (SafeStorageDecryptionError, e.g. the OS keychain
                // is temporarily unavailable). Report this to the renderer as an error rather than as
                // an absent pickle key: the two need very different handling. An absent key means a
                // new one can safely be created, whereas here we must NOT destroy the existing secret
                // (see createPickleKey below) and the read may well succeed if retried once the
                // keychain is readable again. See element-web#32521 / #32715.
                console.error("Failed to get pickle key", e);
                error = {
                    name: e instanceof Error ? e.name : "Error",
                    message: e instanceof Error ? e.message : String(e),
                };
            }
            break;

        case "createPickleKey":
            try {
                // Never overwrite a pickle key that already exists but is currently undecryptable.
                // Overwriting it with a freshly-generated key would turn a transient keychain failure
                // into permanent session and encryption-key loss. Preserve it so the existing session
                // can be restored on a later launch once the keychain is readable again.
                if (await store.isSecretUndecryptable(`${args[0]}|${args[1]}`)) {
                    console.warn("Refusing to overwrite an existing undecryptable pickle key; preserving it");
                    ret = null;
                } else {
                    const pickleKey = await randomArray(32);
                    await store.setSecret(`${args[0]}|${args[1]}`, pickleKey);
                    ret = pickleKey;
                }
            } catch (e) {
                console.error("Failed to create pickle key", e);
                ret = null;
            }
            break;

        case "destroyPickleKey":
            try {
                await store.deleteSecret(`${args[0]}|${args[1]}`);
            } catch (e) {
                console.error("Failed to destroy pickle key", e);
            }
            break;
        case "getDesktopCapturerSources":
            try {
                ret = (await desktopCapturer.getSources(args[0])).map((source) => ({
                    id: source.id,
                    name: source.name,
                    thumbnailURL: source.thumbnail.toDataURL(),
                }));
            } catch (e) {
                console.error("Failed to get desktop capturer sources", e);
                ret = [];
            }
            break;
        case "callDisplayMediaCallback":
            consumeDisplayMediaCallback()?.({ video: args[0] });
            ret = null;
            break;

        case "clearStorage":
            await clearData(global.mainWindow.webContents.session);
            ret = null;
            break;

        // Telement: once the user denies the camera or microphone, macOS doesn't ask again and only System Settings can
        // allow them. Windows has a switch for all desktop apps.
        case "getMediaAccessStatus":
            if (!isMediaAccessKind(args[0])) {
                error = "Unknown media kind";
            } else if (process.platform === "darwin" || process.platform === "win32") {
                ret = systemPreferences.getMediaAccessStatus(args[0]);
            } else {
                ret = "unknown";
            }
            break;
        case "openMediaPrivacySettings":
            if (!isMediaAccessKind(args[0])) {
                error = "Unknown media kind";
            } else if (process.platform === "darwin") {
                try {
                    await shell.openExternal(MAC_MEDIA_PRIVACY_SETTINGS[args[0]]);
                    ret = true;
                } catch (e) {
                    console.error("Failed to open the privacy settings", e);
                    ret = false;
                }
            } else {
                ret = false;
            }
            break;

        case "compressMedia":
            if (!isMediaKind(args[0]) || !(args[1] instanceof Uint8Array)) {
                error = "Expected a media kind and the file's bytes";
            } else {
                ({ ret, error } = await settle(() => compressMedia(getMediaHelper(), args[0], args[1])));
            }
            break;

        case "beginGifFrames":
            ({ ret, error } = await settle(() => frameSessions.begin(args[0], args[1])));
            break;

        case "appendGifFrames":
            ({ ret, error } = await settle(() => frameSessions.append(args[0], args[1])));
            break;

        case "finishGifFrames":
            ({ ret, error } = await settle(() => frameSessions.finish(args[0])));
            break;

        case "cancelGifFrames":
            ({ ret, error } = await settle(() => frameSessions.cancel(args[0]).then(() => true)));
            break;

        case "telegramAvailability":
            ret = telegramBridge.availability();
            break;

        case "telegramStart":
            ({ ret, error } = await settle(() =>
                telegramBridge.start(app.getVersion(), app.getLocale().split("-")[0] || "en", (event) =>
                    global.mainWindow?.webContents.send("telegramEvent", event),
                ),
            ));
            break;

        case "telegramCommand":
            ret = telegramBridge.send(args[0]);
            break;

        case "telegramTakeFile":
            ({ ret, error } = await settle(() => telegramBridge.take(args[0], args[1])));
            break;

        case "telegramEnd":
            ({ ret, error } = await settle(() => telegramBridge.end().then(() => true)));
            break;

        case "breadcrumbs": {
            if (process.platform === "darwin") {
                const { TouchBarPopover, TouchBarButton } = TouchBar;

                const recentsBar = new TouchBar({
                    items: args[0].map((r: { roomId: string; avatarUrl: string | null; initial: string }) => {
                        const defaultColors = ["#0DBD8B", "#368bd6", "#ac3ba8"];
                        let total = 0;
                        for (let i = 0; i < r.roomId.length; ++i) {
                            total += r.roomId.charCodeAt(i);
                        }

                        const button = new TouchBarButton({
                            label: r.initial,
                            backgroundColor: defaultColors[total % defaultColors.length],
                            click: (): void => {
                                void global.mainWindow?.loadURL(`vector://vector/webapp/#/room/${r.roomId}`);
                            },
                        });
                        if (r.avatarUrl) {
                            void global.mainWindow?.webContents.session
                                .fetch(r.avatarUrl)
                                .then((resp) => {
                                    if (!resp.ok) return;
                                    return resp.arrayBuffer();
                                })
                                .then((arrayBuffer) => {
                                    if (!arrayBuffer) return;
                                    const buffer = Buffer.from(arrayBuffer);
                                    button.icon = nativeImage.createFromBuffer(buffer);
                                    button.label = "";
                                    button.backgroundColor = "";
                                });
                        }
                        return button;
                    }),
                });

                const touchBar = new TouchBar({
                    items: [
                        new TouchBarPopover({
                            label: "Recents",
                            showCloseButton: true,
                            items: recentsBar,
                        }),
                    ],
                });
                global.mainWindow.setTouchBar(touchBar);
            }
            break;
        }

        default:
            global.mainWindow.webContents.send("ipcReply", {
                id: payload.id,
                error: "Unknown IPC Call: " + payload.name,
            });
            return;
    }

    global.mainWindow?.webContents.send("ipcReply", {
        id: payload.id,
        reply: ret,
        error,
    });
});

ipcMain.handle("getConfig", getConfig);

const initialisePromiseWithResolvers = Promise.withResolvers<void>();
export const initialisePromise = initialisePromiseWithResolvers.promise;

ipcMain.once("initialise", () => {
    initialisePromiseWithResolvers.resolve();
});
