# Telement

Telement is a Matrix client that looks and works like Telegram for macOS. It is a fork of
[Element Web and Element Desktop](https://github.com/element-hq/element-web) 1.12.37 that keeps every Element feature
and works with any Matrix homeserver.

![A group chat in the light theme, next to the chat list](telement/readme/conversation-light.webp)

![The same chat in the dark theme](telement/readme/conversation-dark.webp)

## What's different

- **Chats:** Telegram-style bubbles with read checks and the time inside, quick reactions, double-click to reply, code
  blocks with a copy button, and a floating date while you scroll.
- **Chat list:** one flat list with message previews, pinned chats on top, drafts, muted counters and mention badges.
- **Media and files:** download progress on pictures, voice and video messages, "Save as…" everywhere, and PDF and
  Markdown files that open full-window, like pictures.
- **Panes:** Room info, Threads and People are separate panes that the room header's buttons open and close.
- **Search:** search a room from its header and step through the results in the timeline.
- **Stickers:** a Stickers tab with your packs, favorites and recent stickers, a pack editor, and stickers suggested
  as you type an emoji. Packs are Matrix image packs, which Cinny, FluffyChat and Nheko read too. Telegram sticker
  sets, animated and video ones too, import from the zip that [@stickerszipbot](https://t.me/stickerszipbot) sends.
- **GIFs:** a GIFs tab with GIPHY's trending GIFs and search, and your GIFs, saved from any chat.
- **Settings:** grouped cards with search, value rows in place of dropdowns, and a font size slider.
- **Keyboard:** arrow keys in menus, room info and filters, and one focus ring everywhere.
- **Privacy:** no analytics, no crash reports, no bug-report uploads. Telement talks to the Matrix homeserver you
  choose, plus the identity server and integration manager defaults, and to GIPHY when you use the GIFs tab.

![The emoji menu over a message being written](telement/readme/emoji-menu.webp)

![A thread open in the pane next to the chat](telement/readme/thread.webp)

![A PDF open in the full-window document viewer](telement/readme/document-viewer.webp)

![Appearance settings](telement/readme/settings-appearance.webp)

## Download

Get the latest release from the [releases page](https://git.hloth.dev/valegram/telement/releases).

| Platform             | File                                                                                       | Notes                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| macOS, Apple silicon | `telement-v1.12.37-1-macos-arm64.dmg` or `telement-v1.12.37-1-macos-arm64.zip`             | Signed and notarized                                                                        |
| macOS, Intel         | `telement-v1.12.37-1-macos-x86_64.zip`                                                     | Signed and notarized                                                                        |
| Debian, Ubuntu       | `telement-v1.12.37-1-linux-x86_64.deb`                                                     | Debian 12, Ubuntu 22.04 or newer: `sudo apt install ./telement-v1.12.37-1-linux-x86_64.deb` |
| Other Linux          | `telement-v1.12.37-1-linux-x86_64.tar.gz`                                                  | Unpack and run `telement-desktop`; `install.txt` inside adds the desktop entry              |
| Windows              | `telement-v1.12.37-1-windows-x86_64-setup.exe` or `telement-v1.12.37-1-windows-x86_64.zip` | Windows 10 or newer; unsigned, so SmartScreen asks: More info, then Run anyway              |

Each release's notes hold the files' SHA-256 checksums, signed with key `299E9A450132A28C`: save the signed block to a
file, check it with `gpg --verify`, then compare `shasum -a 256 <file>` with its line.

From 1.12.37-1, Telement updates itself on macOS and with the Windows installer: it downloads a new release in the
background and offers to restart into it. Install 1.12.37-1 by hand once; earlier versions don't look for updates.
On Debian and Ubuntu, install the deb from Telement's apt repository instead, and apt keeps it up to date:

```sh
sudo curl -fsSL https://git.hloth.dev/api/packages/valegram/debian/repository.key -o /etc/apt/keyrings/telement.asc
echo "deb [signed-by=/etc/apt/keyrings/telement.asc] https://git.hloth.dev/api/packages/valegram/debian stable main" | sudo tee /etc/apt/sources.list.d/telement.list
sudo apt update && sudo apt install telement-desktop
```

The Windows zip and the Linux tar.gz don't update. Telement installs next to Element Desktop and keeps its own data.

## Building

[TELEMENT.md](./TELEMENT.md) covers what is specific to the fork: workflow, decisions and upstream merge notes. The
desktop app is built with `apps/desktop/telement/build.sh` (`--dir` for an unpacked app, no arguments for installers).

## Licensing

Copyright (c) 2026 Viktor Shchelochkov<br>
Copyright (c) 2014-2017 OpenMarket Ltd<br>
Copyright (c) 2017 Vector Creations Ltd<br>
Copyright (c) 2017-2025 New Vector Ltd

Telement as a whole is licensed under the GNU Affero General Public License v3.0 only (AGPL-3.0-only): see [LICENSE-AGPL-3.0](LICENSE-AGPL-3.0). Each source file's SPDX header states its own license; some files, most of them from Element Web, also allow other licenses. Telement comes with no warranty; see the license for details.

Third-party notices ship with the app in `THIRD-PARTY-NOTICES.txt`.

Telement is not affiliated with Telegram, Element or the Matrix.org Foundation.
