# Telement

Telement is a fork of [Element Web and Element Desktop](https://github.com/element-hq/element-web) restyled after
Telegram's UX and UI. The reference clients are Telegram for macOS, Android and iOS, with Telegram Desktop
(Windows/Linux) and Telegram Web where they fit better.

Telement adds to Element without rewriting it, so upstream releases keep merging in; most rules below keep that merge
cheap. It keeps every Element feature. It changes, hides or removes one only when it conflicts with something Telement
builds, and records each case in the [decision log](#decision-log).

This file covers what is specific to the fork. Upstream documentation ([README.md](./README.md),
[CONTRIBUTING.md](./CONTRIBUTING.md), [code_style.md](./code_style.md), [developer_guide.md](./developer_guide.md),
[docs/](./docs)) applies unless this file says otherwise.

The Android and iOS ports are built from the parity specification in [parity/](./parity/README.md): one entry per
feature, with its behavior, data formats and tests. A change that adds, changes or removes a feature updates its entry
in the same commit; new features take the next free ID, and IDs are never reused.

## Remotes and branches

| Name             | What                                                                             |
| ---------------- | -------------------------------------------------------------------------------- |
| `origin`         | The Telement repository (Forgejo).                                               |
| `upstream`       | [element-hq/element-web](https://github.com/element-hq/element-web). Fetch only. |
| `main`           | Default branch: the latest merged upstream release plus all Telement work.       |
| `feature/<name>` | Work in progress, branched off `main`.                                           |

- `origin` is [telement/telement-desktop](https://git.hloth.dev/telement/telement-desktop)
  (`ssh://git@git.hloth.dev/telement/telement-desktop.git`), with a read-only mirror on GitHub,
  [telement-messenger/telement-desktop](https://github.com/telement-messenger/telement-desktop). Both moved from
  `valegram/telement` on 2026-12-18. The valegram organization is leaving git.hloth.dev (it moves to
  git.valegram.org), so the server's Caddy forwards `/valegram/telement…` and `/valegram/telegram-stickers-zip…` to
  `telement/…` with a 301 that keeps the path and query; Forgejo's own redirect answers for `hloth/telement` while the
  user `hloth` exists. Neither covers git over SSH. Installed 1.12.37-1 builds find their updates only through the
  `valegram/telement` forward (see [Updates](#updates)), so the Caddy rule stays for as long as they are in use, and
  nothing may ever be created at `hloth/telement`.
- `main` takes upstream **release tags** (`vX.Y.Z`) through signed merge commits, never upstream `develop`. A release
  candidate (`vX.Y.Z-rc.N`) goes in only when a Telement release shouldn't wait for the final one, as with 1.12.37-1
  (2026-12-10); the final release later merges as the small difference from it.
- No local branch mirrors upstream. Use `upstream/develop` and the tags.
- Feature branches rebase onto `main` and fast-forward, so Telement's history stays linear between upstream merges.

Useful views of the fork:

```sh
# Last upstream release merged into main
git -c versionsort.suffix=-rc tag --merged main --sort=-v:refname --list 'v[0-9]*' | head -1
# Every Telement commit, and the total Telement diff, relative to that release
git log --no-merges v1.12.37-rc.1..main
git diff v1.12.37-rc.1 main
```

### Why release tags and not upstream `develop`

- Element releases every two weeks: `develop` → `staging` (release candidates) → tag on `master`. A release pins
  `matrix-js-sdk` to a published version; `develop` pins a moving commit of the SDK's `develop` branch.
- Telement releases map one-to-one to Element releases, and upstream's changelog describes what Telement ships.
- Two weeks of upstream is roughly 80–125 merged PRs touching about 500 files, mostly under `apps/web/src`: a manageable
  merge.
- Release tags form one line (`v1.12.33` → `v1.12.34-rc.0` → … → `v1.12.34`), so each merge brings exactly one release's
  changes.

### Why merge and not rebase

- Upstream churns the same UI code Telement changes: the room list, timeline and composer are all moving to MVVM. In a
  rebase every Telement commit that touches a changed file conflicts on its own at every sync; a merge resolves each
  conflict once.
- Published history never changes: no force-pushes, Forgejo pull requests and release tags stay valid, and commits keep
  their original signatures.

## Syncing with upstream

One-time local setup:

```sh
git config rerere.enabled true          # reuse conflict resolutions across merges and trial merges
git config merge.conflictStyle zdiff3   # show the common ancestor inside conflict markers
```

For each upstream release:

```sh
git fetch upstream --tags
git switch main
git merge-tree --write-tree --name-only main vX.Y.Z   # preview conflicting files; changes nothing
git merge --no-ff -S<key-id> -m "Merge upstream vX.Y.Z" vX.Y.Z
pnpm install
pnpm -r --workspace-concurrency=1 lint:types
pnpm test:unit
```

- Regenerate generated files instead of merging them by hand:
    - `pnpm-lock.yaml`: take upstream's version, then run `pnpm install`.
    - `apps/web/res/css/_components.pcss`: run `pnpm --filter element-web rethemendex`.
    - `apps/web/src/i18n/strings/en_EN.json`: take upstream's version, then run `pnpm i18n`.
    - English overrides: run `pnpm vitest run apps/web/src/telement/i18n/englishOverrides.test.ts`. Review each override
      whose upstream English changed: record the new text as its `upstream`, or drop it. Add new overrides to
      `apps/web/src/telement/i18n/overrides.en.json` with their upstream text.
    - Third-party notices: after a bump of `matrix-sdk-crypto-wasm`, seshat or the rich text editor's wasm, the desktop
      build fails until `apps/desktop/telement/notices/crates.ts` runs again with the command the failure prints.
      Anything without license text of its own goes into `overrides.ts` beside it.
- Keep what the builds rely on: `allowImportingTsExtensions` in `apps/desktop/tsconfig.node.json` (the notices scripts),
  and in `apps/web/webpack.config.ts` the `asciiCss` plugin and Terser's `ascii_only` (see [building](#building)).
- Start the app and check the screens Telement changes.
- Add a row to the [upstream merge log](#upstream-merge-log) with the conflicts and anything surprising.

Between releases, preview the next merge's conflicts:

```sh
git fetch upstream
git merge-tree --write-tree --name-only main upstream/develop
```

## Commits, tags and upstream contributions

- Follow upstream's [code_style.md](./code_style.md): one concern per commit, short imperative subject, no
  conventional-commit prefixes, never formatting and behavior changes in one commit.
- Commit messages are one line, plus any `See …` lines naming upstream pull requests (see [upstream pull
  requests](#upstream-pull-requests)). Keep history linear; fold a fix into the commit it fixes unless that commit is
  already pushed.
- Sign every commit and tag with an explicit key: `git commit -S<key-id>`, `git tag -s -u <key-id>`.
- New files need a copyright header with your own name as the holder (`Element Creations Ltd.` is only for work done as
  part of Element) and the licenses `AGPL-3.0-only OR GPL-3.0-only`: upstream's, without Element's commercial option,
  which covers only agreements with Element. The app as a whole is AGPL-3.0-only (2026-11-24, see [What makes it
  Telement](#what-makes-it-telement)).

    ```
    /*
    Copyright 2026 Your Name

    SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
    Please see LICENSE files in the repository root for full details.
    */
    ```

    `oxlint --fix` inserts Element's header, so check what it adds. Leave headers on existing files alone.

- See [versions and release tags](#versions-and-release-tags) for tagging releases.
- Features, refactors and performance work stay in Telement. Only critical bug fixes, security fixes and small layout
  fixes may go upstream, submitted by hand by the maintainer (see [upstream pull requests](#upstream-pull-requests)).
  Keep each in its own commit, so its upstream branch is easy to prepare.

### Versions and release tags

- A Telement version is Element's version plus the number of the release on it, counted from 1 (2026-12-07). Telement
  1.12.37-1, tagged `telement-v1.12.37-1`, is the first release on upstream `v1.12.37` (here on its release candidate
  `v1.12.37-rc.1`); 1.12.37-2 is the second. Releases up to 1.12.36-3 left the first one unnumbered (1.12.36, then
  1.12.36-2), but semver ranks a bare 1.12.37 above 1.12.37-2, so the [Windows updater](#updates) would never go from
  one to the other. `apps/desktop/telement/release.ts` refuses a version without the number.
- The version goes in the `version` fields of `apps/web/package.json` and `apps/desktop/package.json`, which Help &
  about, the packages and the updaters read. An upstream merge brings upstream's bare version; a release replaces it.
- In the deb, the release number is the Debian revision (1.12.37-1), which apt sorts after a bare 1.12.37.
  electron-builder would write 1.12.37~1, which apt treats as a prerelease of 1.12.37, so `packaging.ts` sets the
  revision.
- Tag the released `main` commit with the `telement-` prefix:

    ```sh
    git tag -s -u <key-id> -m "Telement v1.12.34" telement-v1.12.34
    git push origin telement-v1.12.34
    ```

- Plain `vX.Y.Z` names belong to upstream: `git fetch upstream` puts its tags in the same local namespace, where a
  same-named Telement tag would collide. Push tags by name; `git push --tags` would also push every upstream tag to
  origin.
- The web packaging scripts (`apps/web/scripts/package.sh`, `scripts/docker-package.sh`) name the build after
  `git describe`. Pass the version explicitly, for example `DIST_VERSION=v1.12.34 pnpm --filter element-web dist`.

### Upstream pull requests

Fixes that also apply to Element go upstream one problem per pull request, each linked to its own issue, since Element
merges small fixes tied to one issue each. The first round (2026-11-16) grouped fixes by area, and Element asked for one
of those to be split.

- Each fix is prepared on a branch `fix/<name>` in a separate clone, `~/Documents/element-web`, which holds only
  upstream history and can't push to Element, keeping Telement out of Element's fork network. Branches are written
  against upstream's code, without Telement's tokens, and pushed to the maintainer's GitHub fork. Notes, drafts and
  images are in `~/Documents/element-web-prs`.
- Agents prepare the commits, tests, Linux screenshot baselines (regenerated in Docker) and before/after images, and
  draft the issue, title and description. The maintainer rewrites the text in his own words, files the issue, opens the
  pull request and ticks the template's "AI assistance" box: since 2026-10-02 Element closes pull requests with
  AI-written descriptions (CONTRIBUTING.md), and its AGENTS.md tells agents not to open them.
- Each pull request needs the Element CLA signed through cla-assistant (the commit email must belong to the signing
  GitHub account), a linked issue (`Fixes #…`; if none exists, file a bug report first, which adds T-Defect), a
  before/after table (screenshots, or an accessibility tree or performance trace when nothing visible changes), and the
  Linux screenshot baselines it moves. Once it is open, never force-push; catch up by merging `upstream/develop`.
- Accessibility-only fixes get pull requests of their own, never inside a layout fix. Interface-only right-to-left fixes
  stay out: Element never sets the page's direction.
- A Telement commit carrying the same fix keeps a plain subject and names each pull request on a body line of its own:
  `See https://github.com/element-hq/element-web/pull/35983`, which `git log --grep pull/35983` finds. When an upstream
  release brings one of these fixes, the merge meets Telement's version; keep the one Telement needs and note it in the
  upstream merge log.

Pull requests in [element-hq/element-web](https://github.com/element-hq/element-web/pulls) and the Telement commits
carrying the same fixes, as of 2026-12-10:

| Pull requests                                  | Telement commit                                                             | State                                                            |
| ---------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| #35834, #35852                                 | 6941fa855b                                                                  | merged, in `v1.12.36`                                            |
| #35835                                         | 17f8ec6213                                                                  | merged, in `v1.12.37-rc.1`; Telement places read receipts itself |
| #35836, #35837                                 | 17f8ec6213; #35836 also 89400a168f                                          | merged, in `v1.12.37-rc.1`                                       |
| #35838, #35842                                 | 17f8ec6213                                                                  | open                                                             |
| #35845                                         | 45456fb2da, 6060d64885                                                      | open                                                             |
| #35846                                         | 3522d6cdc5, 89400a168f                                                      | merged, in `v1.12.37-rc.1`                                       |
| #35849, #35850, #35855                         | 15cf3387ba                                                                  | split from #35844; merged, in `v1.12.37-rc.1`                    |
| #35853                                         | 15cf3387ba                                                                  | split from #35844; merged, in `v1.12.36`                         |
| #35847, #35848, #35851                         | 15cf3387ba                                                                  | split from #35844; open                                          |
| #35854                                         | efe6f11062                                                                  | open                                                             |
| #35983, #35986, #35989, #35992, #35994, #35995 | `git log --grep pull/<N>`                                                   | open                                                             |
| #36188                                         | fb91600666                                                                  | open                                                             |
| #35984, #35985, #35987, #35988, #35991, #35996 | `git log --grep pull/<N>`                                                   | merged, in `v1.12.37-rc.1`                                       |
| #35990                                         | "Disable every AccessibleButton kind the way Compound disables its Button…" | merged, in `v1.12.37-rc.1`; Telement keeps its own fix           |
| #35993                                         | `git log --grep pull/<N>`                                                   | merged, in `v1.12.37-rc.1`; Telement's drawer button             |

## Changing upstream code

Every upstream merge is reviewed by hand, so Telement doesn't keep unused code just to ease merges.

1. **Remove what Telement doesn't use.** When Telement replaces or drops an upstream feature, delete its code and tests
   instead of hiding them behind a switch or config. The same goes for analytics, metrics and anything that contacts
   Element's servers.
2. **Hardcode Telement's choices.** Write behavior Telement always wants into the code; don't leave it as a setting or
   a config default.
3. **Touch no more than the change needs.** Don't reformat, reorder or rename upstream code around a change.
4. **Telement's own code goes in `telement` folders**, so it's easy to find and never collides with files upstream adds:
    - views: `packages/shared-components/src/telement/<domain>/<Name>View/`
    - view models: `apps/web/src/viewmodels/telement/<domain>/`
    - other app code: `apps/web/src/telement/`
    - styles for Telement components: `apps/web/res/css/telement/`
    - Desktop: `apps/desktop/telement/` (build variant and scripts), `apps/desktop/src/telement/`
    - assets shared by several packages: `telement/` at the repository root

    New UI follows upstream's MVVM rules ([docs/MVVM.md](./docs/MVVM.md)). Telement components' class names follow
    [code_style.md](./code_style.md)'s React rule 13 without a Telement prefix (`mx_AttachButton`, not
    `mx_TelementAttachButton`); root state classes such as `mx_TelementThemeSwitching` keep it.

5. **Styles of upstream components are edited in place**, in upstream's stylesheets, using Compound design tokens or
   Telement's radius and spacing tokens (see [radius and spacing](#radius-and-spacing)). Replace a value with a token
   only on lines or in rules Telement changes anyway; never sweep upstream stylesheets.
6. **Strings.** Use `telement|…` translation keys so Telement's strings land in one block of `en_EN.json`. After
   removing code, run `pnpm i18n` in `apps/web` and `packages/shared-components` so unused strings go too. Telement's
   English for upstream strings (sentence case, wording and punctuation) lives in
   `apps/web/src/telement/i18n/overrides.en.json`, never in `en_EN.json`, which every merge takes from upstream as it
   is. Each entry, keyed by translation key, records the upstream English it was written against (`upstream`) and
   Telement's (`telement`). Other languages keep their translations, and a deployment's custom translations still win.
   The file must not be named like its module, `englishOverrides.ts`: webpack resolves `.json` before `.ts`, which once
   hid the overrides from every build. `englishOverrides.test.ts` fails when upstream's English for a key changes, when
   an override adds placeholders or tags or changes plural forms, or when it names a string upstream has dropped or
   repeats upstream's text.
7. **Extension points.** The module API (`packages/module-api`) offers custom message renderers, composer upload
   options and component visibility; use it where it fits.

## Behavior changes

Changes to Element's behavior, apart from the features described below. Paths starting with `telement/` are in
`apps/web/src`.

- **Room list:** one flat list with message previews always shown and no sections. Gone: the settings
  `RoomList.showMessagePreview`, `RoomList.showSections` and `RoomList.showPeopleSection`, and the sections code (custom
  sections, section headers, drag and drop, the "Introducing Sections" announcement). People and low priority remain as
  filters. Pinning a room or marking it low priority no longer clears a custom section tag Element set.
- **Room list rows** follow Telegram for macOS: the name and the time of the last activity over two lines of message
  preview; the time's format follows Telegram Desktop. In group rooms the preview starts with "Sender:" or "You:";
  one-to-one chats show only the text (Element showed the sender there too). A verification request reads "Verification
  request", not its fallback text. Names are always medium weight: Element's bold and gray names are gone, and only the
  badges show unread rooms. Both preview lines end before the badges, as Telegram for macOS narrows the whole preview by
  a badge. The selected room is a solid plate with white content, replacing Element's marker at the panel's edge: the
  accent in light themes, Telegram's night selection blue in dark ones. The selected space and the selected tab of every
  settings dialog use the same plate (2026-11-18).
- **Drafts and read checks in the room list:** a draft left in a room replaces its preview with a red "Draft:" and the
  draft's text (`telement/room-list/roomDrafts.ts`). When the last message is the user's own, a check before the time
  shows its state, as in Telegram: a clock while sending, one check once the server confirms it, two once any other
  member has read it.
- **Pinned chats:** Element's favourites are called "Pinned" (room menus say "Pin"/"Unpin", room info says "Pin to
  top"). They always sit at the top of the list, ordered among themselves by the active sort; the `m.favourite` order
  value is ignored and there is no Pinned filter. A previewed, unjoined room appears below them. The store's sorted
  lists, which modules and the Home button's "jump to unread" use, return pinned rooms first.
- **Muted chats** show their unread messages in a gray counter, as in Telegram, counted from the loaded timeline, as the
  mute push rule gives them no notification count. A message Element would highlight if the chat weren't muted adds the
  accent @: the user's push rules are evaluated without the chat's mute rule, and turning all notifications off stops
  them. Muted counts don't feed the Unread filter or the space and app badges.
- **Room menus:** hovering a room shows only the "…" button, in the time's place. Element's bell button is gone: the
  notification options are a "Notifications" submenu in the "…" and right-click menus (2026-11-21).
- **Room list status, toasts and filters** (2026-11-23): while the client catches up, "Updating…" replaces the room
  list's title, or "Waiting for network…" while sync fails. TimelinePanel's sync spinner, which made the timeline jump,
  is gone. Toasts dock between the filters and the list, and float only beside a module's full-screen view. An empty
  filter offers "Clear filters" in place of "Show all chats" and "See all activity".
- **Opening chats** (2026-11-23): a chat or a space opens as the primary mouse button goes down, as in Telegram, and the
  click after it is skipped; the "…" button, the badges and a space's collapse toggle still act on click.
- **Search fields:** `SearchFieldView` (shared) is Telegram's search field: centered at rest, sliding left on focus. The
  emoji and reaction pickers open with focus on the selected category, not on the search field, and typing in them
  searches, except Space, which is left to the focused tab or emoji (2026-11-23). Clearing a field with the pointer also
  takes the focus out of it; with the keyboard, the field keeps focus (2026-11-24).
- **Chat list search** (2026-12-12, S2 a): the room list's "Search (⇧⌘F)" is a real field, whose results cover the chat
  list while the search is in use (`telement/room-list/ChatListSearchResults.tsx`). ⇧⌘F, Edit › Search All Chats in
  Desktop, ⌘F with no chat open and a character typed on the chat list open it too; focus alone, as from landmark
  navigation, doesn't. It shows recent chats and searches, then finds the user's chats, people, public rooms, and the
  messages and stickers of all chats: the server's, merged with the desktop app's index for encrypted chats. In a
  browser the results say that encrypted chats are searched only in Telement Desktop. Opening a chat closes the search;
  opening a message leaves the results open. ⌘K still opens Element's search dialog, as Telegram's ⌘K opens its quick
  switcher.
- **Timestamps:** always shown: at the right of the last line in the modern layout, in the corner of bubbles and over
  pictures without a caption; the "Always show message timestamps" setting is gone, as is the filename and size banner
  on a hovered picture.
- **Message menu:** right-clicking anywhere on a message row opens the message menu. Above it sit Telegram's quick
  reactions, in place of the menu's React item: the user's six most used emoji, filled up with Telegram's 👍 ❤️ 🔥 🥰 👏 😁,
  and a chevron that opens the full picker. The emoji picker's history they come from also records emoji inserted in the
  composer and status emoji. "View source" shows only in developer mode (2026-11-18).
- **Saving files:** every message with a file has "Save as…", which opens the system save dialog in Chromium and
  Telement Desktop (File System Access API) and downloads elsewhere. No media has a download button under it
  (2026-11-23). Electron's own picture menu is gone, and so is `BasePlatform.allowOverridingNativeContextMenus()`.
- **Replying** (2026-11-23): double-clicking a message outside its text and controls replies to it. Ctrl+Up and
  Ctrl+Down (Cmd on macOS) in the room's plain composer choose the message to reply to, only while the composer is empty
  or a message is already being chosen; with text in it, and in threads, they move the caret as usual.
- **Failed messages** (2026-11-23): the red mark of a message that failed to send opens a menu with Resend and Delete;
  the unsent bar stays.
- **Media downloads** (2026-11-23): Telegram's ring shows a download's progress; its × cancels it and an arrow restarts
  it (`telement/media/mediaDownloads.ts`).
- **Videos:** regular videos never play in the timeline. They show a poster with a play button and open in a full-window
  viewer (`VideoLightboxView`). Round video notes still play inline (see [Video
  messages](#video-messages-round-video-notes)), and the `autoplayVideo` setting, "Autoplay video messages", only
  affects them.
- **Documents** (2026-11-27): PDF and Markdown files open in a full-window viewer like pictures'
  (`DocumentLightboxView`), from a module's document preview too; the right pane has no document page anymore. The PDF's
  frame and its page must have the same dark color scheme: browsers paint a frame whose scheme differs from its page's
  opaque, which showed white around the pages in dark themes.
- **Focus after a click:** in the picture, video and document viewers, a click on plain text, or on the video, focuses
  the viewer itself rather than the page, so Escape and its other keys still work (2026-11-29). Focused this way it
  draws no focus ring at the next key press, as browsers would, and neither does a scroll area (`AutoHideScrollbar`)
  outside the tab order (2026-12-01); the controls in them keep their ring.
- **Reply preview:** the composer shows "Reply to <name>" in the sender's color with a one-line excerpt, like the reply
  quote in messages; Element's "Replying" header is gone.
- **Floating date** (2026-11-23): while the main timeline scrolls, the date of the first message in view floats at its
  top. It hides at the bottom and gives way to a real date separator.
- **Unread mentions** (2026-11-23): Telegram's unread mentions button replaces Element's "Jump to first unread message"
  bar (`TopUnreadMessagesBar`). It counts the unread mentions in the loaded main timeline, and each press jumps to the
  next, oldest first. Jumping to the first unread message is now only Shift+Page Up. Jump to bottom's count is the room
  list's accent counter, with or without mentions, gray only in a muted room without them, never red.
- **Unread line** (2026-11-24): a message arriving at the bottom of a focused, visible window draws no line, and an
  existing line goes on its own in a focused window without mouse or key input. Read receipts and fully_read still wait
  for input.
- **Presence** (2026-11-24): someone offline, or with unknown presence, has no dot and no notch anywhere, as in
  Telegram.
- **Jumping back** (2026-11-23): after a jump from a reply's quote, a pin, "View in timeline" or a search result, jump
  to bottom says "Back to where you were" and first returns to the message the jump started from. It keeps up to 10 such
  places; reaching the bottom or pressing Escape clears them.
- **Search in a room** (2026-11-23): the room header's Search messages button opens and closes a search bar over the
  timeline (2026-11-24); room info has no search field. Older and Newer step through the results in the timeline, and
  "Show results" returns to the list. The bar's × ("Close search") closes it, while the field's own clear button only
  empties it (2026-11-26). The bar searches only its room: its "Search all rooms / Search this room" switch was removed
  on 2026-12-12, as the chat list's search finds messages of all chats.
- **Side panes** (2026-11-24): the right panel shows one pane at a time, Room info, Threads or People, which its button
  in the room header opens and closes; from a page of the pane the button goes back to it.
  `telement/right-panel/panes.ts` lists each pane's pages; in a DM, whose header has no people button, the people and
  profiles are pages of Room info.
    - No pane has a back or a close button. Escape in a pane closes it and returns focus to its button; elsewhere it
      closes the pane only if nothing else took the key. Escape in a pending verification cancels it too.
    - Room info's search, Threads and (except in DMs) People rows are gone, as the header's buttons open the same.
    - Space info, under Space home in both of a space's menus, opens the space's own room info beside its home from any
      room (2026-11-26).
- **People** (2026-11-24): the pane is titled "People (N)", counting who joined or is invited, by email too; its list
  has no group titles. Room info shows no encryption badge until RoomView knows it, rather than Not trusted or Not
  encrypted at first.
- **Cursors:** the arrow on every control (`apps/web/res/css/telement/_Cursor.pcss`); the hand only on links in message
  text and link preview headers; the I-beam over the whole text of a message; not-allowed on disabled controls. The
  panels library's cursor rule on every element (`disableCursor`) and any cursor rule conditioned on the left panel
  separator's state are gone, as each restyled the whole page on hover, grab, release and at the panel's limits.
- **Text selection:** as in a native app, the text of controls can't be selected; message text, links in messages and
  quotes, fields and composers stay selectable (`apps/web/res/css/telement/_UserSelect.pcss`, 2026-11-20).
- **Keyboard** (2026-11-21):
    - Tab follows the order things are drawn in. Room info and the room list filters are one Tab stop each, which the
      arrow keys move through. The room list's and the member list's containers are a Tab stop, so Tab reaches an item
      scrolled out of view, except while one of their items has focus, so Shift+Tab leaves the list.
    - Tab and Shift+Tab close a legacy context menu and return focus to what opened it. Tab leaves an empty composer at
      once. The Forward dialog's preview is inert.
    - A name is a button only where clicking it does something (2026-11-24): a reply quote is one Tab stop, the link
      that jumps to its message, and the member list's names are no Tab stops.
    - The arrow key that edits your last message skips polls, which have no inline editor.
    - In the Forward dialog and the search dialog the pointer moves the same selection as the arrow keys, so only one
      row is ever highlighted (2026-11-23).
    - A dialog ignores a key that something inside it already acted on (`defaultPrevented`), so Escape in a menu closes
      only the menu (2026-11-23).
    - A thread's message takes focus on right-click as the room's do, so closing its menu doesn't put a focus ring on
      the whole room.
- **Dialogs with tabs** (user, room and space settings) focus the selected tab when they open, so Escape works at once.
  The room settings dialog is titled "<room name>: <tab>" like the user settings' "Settings: <tab>", and its tabs don't
  open with a heading repeating the tab's name.
- **Create a space** is a popover beside its button (2026-11-24): it dims nothing, leaves the desktop app's title bar
  free and has no close button, as Escape or a click outside closes it.
- **Explore rooms:** a public room's result shows its address only when it has one, never the raw room ID.
- **English text** is in sentence case through the overrides of upstream strings (see
  [Strings](#changing-upstream-code)), which since 2026-11-23 also fix wording and punctuation. Starting a chat is "New
  message", as in Telegram. Signing out of this device is "Sign out" (other devices keep "Remove this session"), and
  media devices are the microphone, the speaker and the camera where upstream says input and output devices and webcam
  (2026-11-24).
- **Stickers:** Element's integration-manager sticker picker is gone (2026-11-29): the sticker widget's popover, its
  Ctrl/Cmd+; shortcut and the "Show stickers button" setting. Telement's own sticker packs replace it (see [Stickers
  pane](#stickers-pane)). Room widgets allowed to send stickers still send them through the widget API. Rooms that hold
  sticker packs (MSC4476's room types `m.image_pack` and `com.beeper.image_pack`) aren't chats: they show in neither the
  chat list (nor its badges and the threads activity), Search, Forward, `#` autocomplete nor a space's Add existing
  room.
- **GIFs** (2026-11-30): where the build has a GIPHY key, the composer drawer has a GIFs tab, which searches GIPHY and
  sends a GIF as an uploaded picture without asking (see [GIFs](#gifs)).
- **Compressed pictures and GIFs** (2026-12-07): Desktop compresses the pictures and GIFs the user sends, as Telegram
  does, unless "Compress images" in the upload dialog is unticked. A file that wouldn't shrink goes as it is, and the
  browser build sends files as they are (see [media helper](#media-helper)).
- **Defaults:** GIFs and video messages autoplay (video messages since 2026-12-02); the message layout is bubbles. With
  reduced motion (2026-11-30), "Autoplay GIFs", "Autoplay video messages", "Show chat effects" and the sticker looping
  switch are forced off, each with "Off while your system is set to reduce motion." under its label, and GIFs and video
  messages in chats play only while hovered.
- **Voice messages** (2026-12-02): hold the composer's record button to record, as for [video
  messages](#video-messages-round-video-notes); release sends, drag left cancels, drag up locks. A locked recording can
  be reviewed in Element's player before sending. Element's click to start and live recording waveform are gone.
- **Playback speed** (P2 a): one speed for voice and video messages, kept in the `VoiceMessages.playbackSpeed` device
  setting, 0.2× to 2.5× in steps of 0.1, set in the player's speed menu, which replaced a speed pill on each message on
  2026-12-13. Audio files and the composer's review of a recording play at their own speed.
- **Voice messages keep their pitch at any speed** (2026-12-02): every voice message and audio file plays through an
  `<audio>` element with `preservesPitch` (`audio/Playback.ts`), not from a decoded buffer through an `AudioContext` as
  in Element, which raises the pitch to play faster. Checked in Chromium; not yet by hand in Firefox or Safari.
- **Replying doesn't interrupt a voice message** (2026-12-06), Element's bug
  [element-web#22911](https://github.com/element-hq/element-web/issues/22911): replying to a playing voice message
  paused it and played the next one, as each view of a message had its own playback. Now every view of a voice message
  or audio file shares one (`PlaybackManager.acquireEventPlayback`), and only the end of a message that was playing
  plays the next. Proposed upstream as [element-web#36188](https://github.com/element-hq/element-web/pull/36188).
- **Player** (2026-12-13, P1 b, P2 a, P3 a, P4 a; see [Next version](#next-version)): a pane under the chat's header,
  above the pinned messages banner and styled like it, or at the top of the main area on other screens, for the voice or
  round video message that plays or is paused (`telement/player/`). It has no volume control.
    - A message keeps playing in other chats and screens. At its end the player plays the next voice or video message of
      the room or thread, up to the newest, then closes. It skips other messages and round video messages whose media
      the user hides ("Show media in timeline"). Close stops the track; logout closes the player.
    - While there is a track, the system's media keys and Now Playing control it; without one the keys go to the
      browser, which plays and pauses audio files and videos itself. While the track is paused, pause also goes to the
      browser, so it pauses the audio file or video that paused the track.
    - A round video message is a track only when it plays with sound; one whose media is hidden doesn't play with sound
      or loop. The player, not the timeline, renders the playing one: in the message's place while it shows, otherwise
      floating in a corner.
- **Settings tabs** (2026-11-23) keep Element's names and ids, in a new order.
    - User settings: Account, Notifications, Appearance, Stickers (Telement's), Sidebar, Preferences, Voice & video,
      Security & privacy (Manage integrations last), Encryption, Devices, Keyboard, Labs, Ignored users (a lab) and Help
      & about. Devices gained the offline-device notice (Secure backup) and the client information toggle.
    - Room settings put the room's own settings first: General, Notifications (with this room's Show media), Security &
      privacy, People (a lab), Roles & permissions, Stickers (group rooms), Voice & video, Bridges (a lab) and Advanced.
      The room Polls tab is gone, as room info's Polls opens the same history. Space settings keep their tabs.
    - The Notifications tab's columns are Off, Silent and On, which makes a sound (2026-11-24; upstream's On made none,
      its Noisy did).
    - Voice & video groups Microphone, Speaker, Camera and Calls (2026-11-24). Without legacy calls the speaker and
      camera settings stay in place, disabled, while the microphone's apply to voice messages.
- **Settings search and exceptions** (2026-11-23): a search pill above the user settings tabs, a round button in windows
  up to 1024px wide, opens the tab scrolled to the setting chosen. Its row flashes an accent tint, since the gray hover
  fill is the pane's own color in light themes (2026-11-24). Besides the tabs, search finds only what is declared in
  `telement/settings/settingsSearchIndex.ts`. The Notifications tab's "Rooms with their own setting" row lists the rooms
  whose level isn't the default, so a muted room can be found again.
- **Preferences:** the "Room list" subsection appears only when its settings list in `PreferencesUserSettingsTab` isn't
  empty; today it is empty. "Show all rooms" in Home is only in the Sidebar tab, so the Preferences tab's Spaces
  subsection, which held only that setting, is gone.
- **Sidebar:** the spaces to show are toggles like every other on/off setting. Element used checkboxes.
- **Settings button:** the space panel's bottom gear opens Settings directly. Element's "Quick settings" popup is gone:
  themes are in Settings › Appearance, and developer tools stay reachable with `/devtools`.
- **Update banner:** "What's new" no longer fetches Element's commit log from riot.im; the changelog dialog is gone.
  Desktop release notes from an update feed still show.

## Branding

Telement presents itself as one Matrix client among many. Where Element's apps or pages are the useful pointer, it names
them and says any Matrix client works.

- **Name:** the default `brand` is Telement. Upstream strings that hardcode "Element" moved to `telement|…` keys; other
  languages show them in English until Telement has translations.
- **Logos:** the icon script overwrites Element's logo files in place (see [Icons](#icons)); the static error pages
  embed the logo. Link previews (`og:image`) use `https://telement.hloth.dev/logo.png`; Element's `opengraph.png` is
  deleted.
- **Links:** help links still go to Element's help pages, which describe the same features. The logo links to
  `https://telement.hloth.dev`; the login footer links to the Telement repository.
- **Downloads:** "Use Telement Desktop" prompts link to the repository's releases page (2026-12-15). Telement has no
  mobile app, so mobile prompts recommend Element X, and the mobile guide links to
  [matrix.org's client list](https://matrix.org/ecosystem/clients/); its sign-in button still opens Element X through
  mobile.element.io. Element X is the only Element app Telement names (2026-12-17): the mobile guide's
  `mobile_guide_app_variant` (Element Classic or Element Pro) is gone, and so are the Element Classic App Store banner
  on the error pages, the web manifest's related apps and the files that tied the web app's domain to Element's apps
  (`apple-app-site-association`, `.well-known/assetlinks.json`). Desktop's copy of the web build leaves out the copies
  that earlier builds left in `apps/web/webapp`.
- **Unchanged on purpose:** "Element Call" (a product name), the Jitsi default `meet.element.io`, and the identity
  server and integration manager, which will be revisited.

## Local development

Prerequisites:

- Node.js at the version in `.node-version`; `fnm` and `nvm` pick it up.
- pnpm 12 (`pnpm self-update 12` or `npm install -g pnpm@12`). It downloads and runs the exact version pinned in
  `devEngines` in `package.json`, so upstream's version bumps need no action. pnpm 8 and older can't read the lockfile
  or the workspace catalogs. Node 25+ no longer ships corepack.
- A container runtime (Docker, Podman or Colima), only for the Playwright end-to-end tests.

```sh
pnpm install
cp apps/web/config.sample.json apps/web/config.json   # then edit it, see docs/config.md
cd apps/web && pnpm start                             # http://127.0.0.1:8080
```

- `pnpm start` hot-reloads, and also watches `shared-components`, `shared-utils` and `module-api`.
- For views in `packages/shared-components`, Storybook is the fastest loop:
  `cd packages/shared-components && pnpm storybook`.
- To run Desktop against the local web build: `cd apps/desktop && ln -s ../web/webapp ./ && pnpm start`.
- GIF search needs a GIPHY key: add `"giphy": { "api_key": "<key>" }` to `apps/web/config.json` (git ignores it) and
  reload. Desktop run against the local web build reads the same file. See [GIFs](#gifs).
- Run single unit test files as described in [AGENTS.md](./AGENTS.md#running-unit-tests).

### Build cost

Measured 2026-11-10 on a MacBook Pro (M1 Pro, 10 cores, 16 GB RAM), Node 26.13.0, pnpm 12.18.0, upstream `develop` at
`b9ce553db6`. 16 GB of RAM is comfortable for development with an IDE and a browser open.

| Task                                                                          | Wall time            | Peak memory |
| ----------------------------------------------------------------------------- | -------------------- | ----------- |
| `pnpm install`, empty pnpm store                                              | 89 s (network-bound) | 0.9 GB      |
| Production build, cold caches (`nx build element-web --skip-nx-cache`)        | 107 s                | 2.0 GB      |
| Production build, warm caches                                                 | 65 s                 | 2.6 GB      |
| `pnpm start` until the first compile finishes                                 | 40 s                 | 1.1 GB      |
| Recompile after editing one `.tsx` file                                       | 1.2–1.9 s            |             |
| Telement Desktop, unpacked macOS app (`apps/desktop/telement/build.sh --dir`) | 115 s                | 2.0 GB      |

### Test cost

- Test bodies are about 10% of the web unit run; the rest sets the app's modules up again for every file. Vitest's
  `isolate: false` and `fsModuleCache` save 6% at most, so neither is used (2026-11-20).
- Web tests get 30 s each and Testing Library's waits 5 s, as a busy machine can make a test ten times slower.
- Stories take screenshots only with `CI=1`, as only Linux baselines are committed. Elsewhere they still render, run
  their play functions and check accessibility.
- Playwright runs all five projects unless told otherwise, so pass `--project=Chrome`; `--workers=N` runs N homeservers
  side by side.

### Bun

Bun was measured and is not used:

- **As the runtime** for the dev server it works but is slower than Node (33 s against 18 s to the first compile) and
  uses about twice the memory.
- **As the package manager** it would replace pnpm features the repository depends on (catalogs, `patchedDependencies`,
  `allowBuilds`, `packageExtensions`, `devEngines`) and the pnpm lockfile, which upstream changes several times a week,
  so every upstream dependency update would conflict.
- Repository scripts, Telement's included, run as `node scripts/*.ts` with Node's built-in TypeScript support, so
  contributors need only Node and pnpm.

Faster builds would all mean editing upstream's `apps/web/webpack.config.ts` (webpack's filesystem cache, or swc/esbuild
loaders or Rspack in place of Babel). The current numbers don't justify the divergence.

### Tooling that assumes upstream branch names

- `diff-cover.toml` compares against `origin/develop`, which doesn't exist here. Pass the comparison branch explicitly,
  for example `pnpm coverage:diff --compare-branch=v1.12.37-rc.1`.
- `nx.json` sets `defaultBase` to `develop`, which only matters for `nx affected`; the scripts don't use it.

## Desktop

Telement Desktop has its own identity, so it installs and runs next to Element Desktop.

### Building

```sh
apps/desktop/telement/build.sh --dir         # unpacked app in apps/desktop/dist, quickest to test
apps/desktop/telement/build.sh               # installers (dmg and zip on macOS)
apps/desktop/telement/build.sh --reuse-web   # skip rebuilding apps/web/webapp
```

The script builds the web app, the [media helper](#media-helper) and the third-party notices, packs `webapp.asar`, and
runs electron-builder with `VARIANT_PATH=telement/release/build.json`. Extra arguments go to electron-builder.

- **GIPHY key** (2026-11-30): GIF search uses the maintainer's GIPHY key, which git must not have (see [GIFs](#gifs)).
  To build with it:
    1. Copy the key from GIPHY's [developer dashboard](https://developers.giphy.com/dashboard/). GIPHY wants one key per
       platform: use Telement Desktop's, not a web deployment's.
    2. Create `apps/desktop/telement/release/config.local.json` (git ignores it) with
       `{ "giphy": { "api_key": "<key>" } }`, or set `TELEMENT_GIPHY_API_KEY` for the build (for a CI secret), which
       wins over the file.
    3. Build as above. The build merges `config.local.json` over `release/config.json` (objects key by key, anything
       else replaced). It prints "GIF search is on in this build" with the key's source, or warns that GIF search is off
       and builds anyway, so forks and contributors can build without a key. `apps/desktop/webapp/config.json` is what
       went into `webapp.asar`.
    4. `git status` must show neither `config.local.json` nor a change to `release/config.json`.
- **Third-party notices** (2026-11-24): `apps/desktop/telement/notices/generate.ts` writes
  `telement/release/THIRD-PARTY-NOTICES.txt` (ignored by git) from what the web and desktop apps bundle, and ends the
  build if anything would ship without a license text. Packing stops without the file, also in the Linux container,
  which uses the one generated on the host.
- **Size** (2026-11-29): webpack never clears `apps/web/webapp`, so `apps/desktop/telement/webapp.ts` copies only the
  current build. Source maps are deleted after the notices, which are found through them. A Mac app of one architecture
  keeps only that architecture's seshat build, and the DMG is LZFSE (`ULFO`). The zip stays at `normal` compression:
  `maximum` saved 0.3% and took eight times as long.
- **ASCII** (2026-11-24): stylesheets and scripts are built in ASCII (the `asciiCss` PostCSS plugin and Terser's
  `ascii_only`), because nothing states the encoding of a file inside the `.asar`: a zero-width space in a stylesheet
  showed as "â€‹".
- **Signing (macOS):** electron-builder signs with the first "Developer ID Application" identity in the keychain. Set
  `CSC_IDENTITY_AUTO_DISCOVERY=false` for an unsigned local build, or `CSC_NAME` to pick an identity.
- **Notarization (macOS):** store the Apple credentials in the keychain once with
  `xcrun notarytool store-credentials <profile> --apple-id <apple-id> --team-id <team-id>` (the maintainer's profile is
  `dev.hloth.telement`), then build with `APPLE_KEYCHAIN_PROFILE=<profile> APPLE_TEAM_ID=<team-id>`. Without these
  variables electron-builder skips notarization. It notarizes and staples the app, and since 1.12.37 also signs,
  notarizes and staples the DMG (upstream's `notarise-dmg.ts`), then checks both with Gatekeeper.
- **Linux:** native modules (`pkcs11js`, and seshat's prebuilt binary) can't be cross-built from macOS, so Linux
  packages are built in upstream's Debian container: `pnpm run docker:setup`, `pnpm run docker:install`, then
  `INDOCKER_VARIANT_PATH=telement/release/build.json pnpm run docker:build -- --linux --x64` from `apps/desktop` (after
  `build.sh --reuse-web` has made `webapp.asar`). `scripts/in-docker.sh` needs a terminal (`docker run -ti`).
- **Windows** (2026-11-29): built on a Mac, unsigned.
    1. Once, `pnpm install --filter=element-desktop --frozen-lockfile --os win32 --os darwin --cpu x64 --cpu arm64` adds
       seshat's Windows builds, which a Mac install skips.
    2. `apps/desktop/telement/build.sh --reuse-web --win nsis zip --x64 -c.npmRebuild=false` makes the installer and the
       portable zip; native modules can't be rebuilt for Windows on a Mac.
    - For `--win`, `build.sh` extracts `VCRUNTIME140.dll` from Microsoft's Visual C++ Redistributable
      (`telement/windowsRuntime.ts`, both pinned by checksum), and it ships next to the search module (2026-12-11). A
      clean Windows lacks it, and without it the app starts without search in encrypted rooms, as releases before
      1.12.37-1 did. It may ship unmodified as part of the app, from someone with a Visual Studio license (the free
      Community edition covers open source and individuals), so git doesn't have it, and the third-party notices state
      its terms.
    - Apps built for another platform than the building system's have no `pkcs11js`, which is compiled on install. They
      start without it but can't sign the user's identity with a smart card (X.509, which needs an `x509` section in the
      config; Telement's has none).
    - Upstream signs with signtool only when `ED_SIGNTOOL_SUBJECT_NAME` and `ED_SIGNTOOL_THUMBPRINT` are set, so nothing
      is signed and SmartScreen warns.
    - The installer uses electron-builder's NSIS 3.12 toolset (`toolsets.nsis` `1.2.1`, still marked beta), because the
      default toolset's NSIS 3.0.4 is x86_64 only and needs Rosetta.

### What makes it Telement

- `apps/desktop/telement/release/build.json` is the build variant: app ID `dev.hloth.telement`, product name Telement,
  Linux package `telement-desktop`, and the single URL scheme `dev.hloth.telement`. Electron derives the profile
  directory from the product name (`~/Library/Application Support/Telement` on macOS).
- Desktop registers only the variant's schemes, where it used to register `element://` whatever the variant said. A
  second scheme in the variant counts as the legacy `scheme://` form, and Telement has none.
- Single sign-on in the browser (a homeserver without OAuth login, through SSO or CAS) returns to the app through the
  scheme Desktop reports, as OAuth login does (2026-12-17). Element's web app sent it to `element://`, which Telement
  doesn't register, so the browser had no app to return to.
- `apps/desktop/telement/release/config.json` is the web app config embedded in Desktop. Compared with Element's
  (`element.io/release/config.json`):
    - It keeps the matrix.org homeserver, Element's identity server (`vector.im`) and integration manager (Scalar).
    - It replaces Element's update feed with Telement's (`update_base_url`, see [updates](#updates)).
    - It drops crash report upload (`bug_report_endpoint_url`, so no "submit debug logs"), PostHog analytics, Element's
      terms and privacy links, and the map tile key, so location sharing maps only work on homeservers that advertise a
      tile server.
    - Like Element's, it names the homeserver with both `default_server_name` and `default_server_config` (2026-11-29).
      The first is deprecated and logs a console warning on every start, but without it a start with no session and no
      network names the server `matrix-client.matrix.org` on the login page instead of matrix.org.
- `web_base_url` and `help_url` keep Element's defaults (`app.element.io`, Element's help center) until Telement hosts
  its own. `web_base_url` is used for Jitsi widget links and links copied from inside the app.
- `apps/desktop/package.json` sets the product name, so `pnpm start` in `apps/desktop` uses the Telement profile and
  never opens Element Desktop's data. It also sets the publisher, homepage and repository shown in installer metadata.
- `apps/desktop/telement/packaging.ts`, called from `electron-builder.ts` for the `telement-desktop` variant, sets what
  the variant JSON can't, such as the deb's metadata and revision (see [versions](#versions-and-release-tags)), the
  license files, the text of macOS's camera and microphone prompts, and an `afterPack` that runs before upstream's and
  adds the [media helper](#media-helper).
- Telement as a whole is licensed under AGPL-3.0-only (2026-11-24): many upstream files are "AGPL-3.0-only OR
  LicenseRef-Element-Commercial", so the GPL-3.0 option of other files isn't available for the app. The packages ship
  `LICENSE-AGPL-3.0`, `COPYRIGHT`, `THIRD-PARTY-NOTICES.txt` (Rust crates are used under Apache-2.0 where they offer it)
  and `THIRD-PARTY-LICENSES` with the LGPL-3.0 and GPL-3.0 that diff-dom needs, which the credits in Help & about name
  (LGPL-3.0 section 4c).
- Upstream merges must keep `electron-builder.ts`'s `libasound2t64 | libasound2` line (otherwise apt takes OSS's
  emulation on Ubuntu 24.04 and the app doesn't start), its `afterPack` and the call to `configureTelementPackaging`,
  and `updater.ts`'s and `ipc.ts`'s updater from `src/telement/autoUpdater.ts`. The desktop file in `telement/release`
  must follow the one electron-builder makes for the deb. `apps/desktop/src/telement/variant.test.ts` checks the
  variant, the config, the OAuth rules below and the packaging.

### Updates

From 1.12.37-1 (2026-12-07), Desktop updates itself from Forgejo's latest release; earlier versions have no feed and
are updated by hand once. From the version after 1.12.37-1 (decided 2026-12-12, the user's design), it installs only
releases signed with Telement's own minisign key. The code is `src/telement/forgejoUpdater.ts`.

- **Finding a release:** `update_base_url` in `telement/release/config.json` is Forgejo's latest release API,
  `https://git.hloth.dev/api/v1/repos/telement/telement-desktop/releases/latest` (the newest non-draft,
  non-prerelease). When its tag (`telement-v<version>`) is above the app's version by its four numbers, the app takes
  this platform's file: `telement-v<version>-macos-arm64.zip`, `-macos-x86_64.zip` or `-windows-x86_64-setup.exe`. A
  release whose file has no `.minisig` beside it is refused.
- **Checking it:** the media helper's `verify` command checks the `.minisig` against the app's built-in public key
  (`src/telement/updateKey.ts`, the second line of `telement/release/minisign.pub`) and that its trusted comment names
  the file (`file:<name>`), so a release signed under another version's name fails. Electron's BoringSSL can't, as it
  lacks BLAKE2b. A failing file is deleted and reported as an error. Forgejo alone can't push an update: a stolen
  account or token has no signing key. A tag's signature would prove nothing about the binaries, as the builds aren't
  reproducible.
- **macOS:** Electron's updater (Squirrel.Mac) installs the verified zip and also checks that the new app is signed with
  the same Developer ID.
- **Windows:** the installer is NSIS, which Electron's updater doesn't know, so the updater runs it silently after the
  app quits (`--updated /S --force-run`). It installs per user, so nothing asks for admin rights. Only an app with
  `Uninstall Telement.exe` beside it updates: the app unpacked from the zip doesn't, as the installer would add a second
  copy.
- Both check 30 seconds after start, then hourly, and at once on "Check for update" in Settings › Help & about. The
  update downloads in the background, then the update toast offers it; "What's new?" shows the release's notes (its
  text above the checksums). Update restarts into it; quitting also installs it.
- **Installs up to 1.12.37-1** read the latest release's feeds `telement-macos-arm64.json`, `telement-macos-x86_64.json`
  and `telement-windows-x86_64.yml` under `https://git.hloth.dev/valegram/telement/releases/download/latest/`
  (Squirrel.Mac on macOS, electron-updater on Windows). Every release keeps these feeds until nobody runs those
  versions, so they update once, to a version that checks signatures. That address is the repository's before it moved
  (see [Remotes and branches](#remotes-and-branches)): they reach it only through Forgejo's redirect.
- **Linux:** Electron has no updater there. The deb is in the telement organization's Forgejo apt repository
  (distribution `stable`, component `main`), which apt updates with the rest of the system:

    ```sh
    sudo curl -fsSL https://git.hloth.dev/api/packages/telement/debian/repository.key -o /etc/apt/keyrings/telement.asc
    echo "deb [signed-by=/etc/apt/keyrings/telement.asc] https://git.hloth.dev/api/packages/telement/debian stable main" | sudo tee /etc/apt/sources.list.d/telement.list
    sudo apt update && sudo apt install telement-desktop
    ```

    Forgejo signs the repository with a key it keeps for the organization. The tar.gz doesn't update. Up to 1.12.37-1
    the deb was in the valegram organization's apt repository; from the next release it goes to telement's, the owner
    of the Telement repository (2026-12-18, the user's choice). The valegram organization and its apt repository are
    being deleted (2026-12-18; there were no apt users), so an install whose source line names valegram has to run the
    first two lines above again, as the README says.

    From 2026-12-12, publishing a release adds its deb: `.forgejo/workflows/apt.yml` runs on a single-use Hetzner
    machine of the [Forgejo Actions orchestrator](https://git.hloth.dev/hloth/forgejo-actions-orchestrator) (its config
    on git.hloth.dev must list `telement/telement-desktop` with `max_vms = { hetzner = 1 }` and the machine
    `["debian", "4c8g", "hetzner"]`; runner registration doesn't follow the redirect from the old `valegram/telement`).
    It builds nothing: it reads the release's PGP-signed checksums from the release text, checks them against the key
    pinned by fingerprint in `.forgejo/release-signing-key.asc`, checks the deb's SHA-256, package name and version, and
    uploads it unless the repository already lists that version. A release runs the workflow as it is at the release's
    tag, not on `main`, so the tagged commit names the apt repository the deb goes to. Only the upload step gets
    `PACKAGES_TOKEN`, the `write:package` token of a bot user in a telement team that may write packages (the user's
    choice, as Configs advised: a token of the user's own account could write to every package namespace they reach).
    Forgejo gives an account that can't sign in no access to packages, so the bot stays active, without Prohibit login,
    and with 2FA if the server requires it for everyone. Each deb, about 120 MiB, counts against the telement
    organization's quota. Rerun it for a tag with the workflow's Run workflow button, which runs it as it is on the
    branch picked there.

- **Releasing:**
    1. Put the release's files, under release names (`telement-v<version>-macos-arm64.zip` and so on), in one directory,
       with electron-builder's `<setup>.exe.blockmap`, if any, as
       `telement-v<version>-windows-x86_64-setup.exe.blockmap`.
    2. Run `node apps/desktop/telement/release.ts <directory> --notes <file>`. It refuses a version without the release
       number or a missing file, signs every file with minisign (`--minisign-key`, default `~/.minisign/telement.key`,
       password asked once), checks each signature against `telement/release/minisign.pub`, and writes the three feeds
       for older installs.
    3. Attach what it lists: the files and their `.minisig`s, then the feeds last, so `latest` never names a file that
       isn't there yet.
    4. The apt workflow uploads the deb once the release is published; the script ends with the `curl` that does it by
       hand.
- **The signing key** (2026-12-12, as Configs advised): a password-protected minisign key for Telement only, kept
  offline on the Mac that makes releases next to the PGP key, backed up beside the PGP key's backup, never in CI.
  `telement/release/minisign.pub` holds the public key and its key ID, 3CA35A5A2B6C2ACC, which `updateKey.ts` must
  match. Installed apps trust only their own key, so a new key ships in a release signed with the old one.
- **Testing an update before publishing it:**
    1. Build and install the release.
    2. Build the same commit as the next version (both `package.json` versions, uncommitted). Code-sign the
       Mac test build (notarizing isn't needed).
    3. Put its files in a directory under release names, sign them with
       `minisign -S -s ~/.minisign/telement.key -m <files>` and serve the directory with a `latest` file shaped like
       Forgejo's answer (`tag_name`, `body`, `published_at`, and `assets` with each file's `name`,
       `browser_download_url` under the server, and `size`).
    4. Put `{ "update_base_url": "http://<address>:8765/latest" }` in the installed app's local config (`config.json` in
       `~/Library/Application Support/Telement` or `%APPDATA%\Telement`), which Desktop applies over its own. Use
       `localhost` on the Mac and the Mac's address from Windows.
    5. Start the installed app: within a minute the update toast offers the next version; Update restarts into it, and
       Help & about shows it. An update downloaded while nobody is signed in shows its toast at the next hourly check.
    6. Delete the local config afterwards.
    - Update starts the new app without command line options, in its default profile; with `--profile-dir`, quit
      instead, which also installs the update, and start it again.
    - For older installs' feeds, `release.ts <directory> --file-base http://<address>:8765/` writes feeds pointing at
      the server, without signing.
    - What has been tried is in [known gaps](#known-gaps).

### Media helper

Since 2026-12-07, Desktop compresses pictures and GIFs before sending with `telement-media`, a Rust program in
`apps/desktop/native/telement-media`, instead of the web app's JavaScript or WebAssembly.

- **What it does:** a still picture is scaled to at most 2560 pixels on the longer side and becomes a progressive JPEG
  when opaque, else a PNG. It keeps the color profile and drops other metadata. A GIF is re-encoded with gifski, keeping
  each frame's delay and the loop count; `frames` encodes raw RGBA frames as a GIF, for animations that Chromium
  decodes, such as the MP4s Telegram sends as GIFs. Animated PNGs and WebPs and unknown formats go as they are.
- **Keep the smaller:** the web app's `src/telement/media/compressForSending.ts` sends the helper's file only when it is
  smaller, renamed for its type (`Screenshot.png` → `Screenshot.jpg`). Files over 200 MB are skipped. A GIF from GIPHY
  is compressed too, and the user's GIFs keep the sent copy; GIFs resent from there aren't compressed again.
- **Compress images** (2026-12-07, the user's picks): the upload dialog's checkbox, only on Desktop and for a still
  picture or a GIF, sets the device setting `Media.compress` (on by default), so each device remembers the last choice.
  Files after "Upload all" skip the dialog and follow the setting.
- **Building:** `build.sh` runs `node telement/native.ts`, which builds the helper for every target Telement releases
  into `native/bin/<os>-<arch>` (ignored by git): `mac-arm64` and `mac-x64` with cargo (macOS 12 and later);
  `win-x64` (`x86_64-pc-windows-gnu`) and `linux-x64` (`x86_64-unknown-linux-musl`, a static binary for any
  distribution) cross-compiled on the Mac with cargo-zigbuild. It needs rustup's four targets,
  `cargo install cargo-zigbuild` and zig, and takes about six minutes the first time, seconds after. Packing stops if
  the build is missing, also in the Linux container, which uses the host's build. `TELEMENT_NATIVE_BIN_DIR` points
  packing at other builds. `pnpm start` finds the helper in `native/bin` or the crate's `target/release`.
- **Licenses:** gifski is AGPL-3.0-or-later and its libimagequant GPL-3.0-or-later. Both fit Telement, AGPL-3.0-only
  as a whole (see [what makes it Telement](#what-makes-it-telement)); a fork wanting another license for its Desktop
  builds must leave the helper out. The helper's crates are in `crates.json`, recorded with
  `node telement/notices/crates.ts telement-media@<version>` (which replaces only the packages given). gifski's license
  text, missing from its crate, is `telement/notices/texts/gifski.txt`.

### Keychain on macOS

- Electron keeps the safeStorage key (for the session and encryption keys) and Chromium's cookie key in the keychain
  item "Telement Safe Storage". Only the build that created it reads it without a password prompt; a differently
  signed build, such as a local unsigned one, gets one.
- Upstream handles a denied prompt badly: the prompt repeats, its Linux keyring dialog then offers only "Use no
  encryption", and its "Clear data and reload?" keeps the unreadable item, which prompts on every launch. Reported as
  [element-web#35886](https://github.com/element-hq/element-web/issues/35886), fix proposed in
  [element-web#35995](https://github.com/element-hq/element-web/pull/35995).
- When encryption is unavailable on macOS and Telement's keychain item exists, a dialog offers Quit or "Clear data and
  restart", which deletes the item and the app's data, then relaunches with a new key
  (`src/telement/safeStorageKeychain.ts`). The check reads only the item's attributes, which never prompts.

### OAuth login

Matrix's OAuth 2.0 login (matrix.org and other servers with next-generation auth) registers every client with a
`client_uri`. The spec requires the client's custom URL scheme to start with that host in reverse-DNS order, and every
other registered URI (logo, terms, privacy policy) to be on that host or a subdomain. A server rejects a registration
that breaks these rules, and login fails.

- Telement registers `client_uri` `https://telement.hloth.dev` with the scheme `dev.hloth.telement` and the logo
  `https://telement.hloth.dev/logo.png` (`oidc_metadata` in the config).
- The logo URL serves `apps/web/res/vector-icons/1024.png`; upload it again when the icon changes. The site root, which
  the login consent screen links to, still returns 404.
- Unpackaged runs (`pnpm start` in `apps/desktop`) still use Element's built-in scheme `io.element.desktop`, which
  doesn't match Telement's client URI. Test OAuth login with a packaged build.

### Icons

- `telement/branding/generate-icons.sh` renders every app icon from `telement/branding/icon.svg`, a white "T" on a blue
  gradient (needs `rsvg-convert` and ImageMagick 7). To change the icon, edit `icon.svg` and run the script.
- The script overwrites upstream's icon files in place: `apps/desktop/build/icon.*`, `install-spinner.gif`,
  `apps/web/res/vector-icons/*.png`, `element-app-logo.png`, and both `element-logo.svg` files (the web theme's and the
  mobile guide's). If an upstream merge conflicts on one, keep ours and rerun the script.
- Round icons have transparent corners everywhere, like upstream's. Only the macOS icon (`icon.icon`) is a full
  square, as macOS cuts its own shape.
- After changing the icon, regenerate the favicon screenshot baselines, which draw the unread badge over
  `vector-icons/144.png`: `pnpm --filter element-web test:unit:screenshots apps/web/src/favicon.test.browser.ts`
  (needs Docker). The committed baselines still show Element's icon.

### Element trademarks

Element's name, logo and device are registered trademarks of Element Creations Ltd. Their
[trademark policy](https://element.io/legal/trademark-policy) asks projects not to alter Element's logos or create
confusingly similar ones, which rules out a recolored Element logo, and not to use Element trademarks in app names. The
AGPL covers copyright only; section 7(e) lets licensors withhold trademark rights. Telement uses its own icon and keeps
its name by choice.

### Known gaps

- The `ELEMENT_PROFILE_DIR` environment variable is shared with Element Desktop: when set, both apps use the same
  profile directory.
- Built and checked on 2026-11-17: the signed and notarized macOS arm64 app, and Linux x64 `deb` and `tar.gz`. The
  unsigned Windows builds (2026-11-29) were checked by their files. The installer has run on Windows only in the
  2026-12-11 update test; the zip has never run on Windows.
- [Updates](#updates): with the older installs' feeds, 1.12.37-1 on macOS and on a clean Windows 11 updated to a local
  1.12.37-2 (2026-12-11, no SmartScreen or admin prompt). With signatures (2026-12-12), the Mac app refused bad
  signatures and installed a good one; that updater's Windows path hasn't run on Windows yet. No published release has
  updated an installed app yet. Telement's apt repository has no package until the first upload to it (2026-12-18).
- The [media helper](#media-helper) (2026-12-07) has run only on macOS arm64. Its Windows and Linux builds,
  cross-compiled on the Mac, and its x86_64 Mac build have never run.

## CI

- Since 2026-12-12, CI runs on single-use cloud machines that the Forgejo Actions orchestrator rents per job, and each
  run costs money, so run lint and tests locally before pushing. The orchestrator's config on git.hloth.dev lists the
  repository and the machines it may use; Configs (the session that keeps the server's configs) changes it with the
  user's go-ahead.
- Telement's workflows: `apt.yml`, which puts each published release's deb in apt (see [Updates](#updates)).
- Forgejo Actions uses the first of `.forgejo/workflows/`, `.gitea/workflows/` and `.github/workflows/` that exists,
  even one with no workflow files. `.forgejo/workflows/.gitkeep` keeps that directory present, so upstream's ~45
  GitHub workflows never run on our runner. Add Telement workflows (`*.yml`) next to it.

## Matrogram review

[Matrogram](https://github.com/VityaSchel/matrogram) was an earlier fork with the same goal: 15 commits on Element
1.11.102 (2025-05-30 to 2025-06-06). Upstream has since replaced most of the code it changed (the legacy room list went
in [element-web#34040](https://github.com/element-hq/element-web/pull/34040)), so it is a source of ideas, not of code.
Only its `src/utils/Reaction.ts` (commit `cfcb1f0b78`) can be reused nearly as-is. The ideas worth taking are built on
current code and described in this document, except a shortcode tooltip on emoji in the picker
(`packages/shared-components/src/core/EmojiPicker/Emoji.tsx`).

Do not repeat:

- Deleting the message action bar or the chat tile hover menus, the keyboard and touch path to reply, react and edit.
  Restyle them instead.
- Removing encryption indicators or presence badges without showing them elsewhere.
- Replacing the voice recorder with the video recorder; untranslated strings; missing copyright headers.
- Adding Telegram's wallpaper images without a source and license notice (see [chat wallpapers](#chat-wallpapers)).

## Roadmap notes

### Next version

Asked for on 2026-12-11 for the version after 1.12.37-1. The user's picks of 2026-12-12 on
https://claude.ai/artifact/B77Bpn4Arj95B1PLDnEvgj, with notes:

- **Player** (see [behavior changes](#behavior-changes)): a pane under the chat's header, "the same as any other
  Telement sticky pane" (P1 b), for voice and round video messages, which keep playing in other chats, screens and
  spaces. The speed is Telegram's menu, a slider from 0.2× to 2.5×, in place of the pills on the messages (P2 a). After
  one ends, the chat's next voice or round video message plays, skipping text, up to the newest, each counted as
  listened to (P3 a). No volume control (P4 a).
- **⌘F** always opens and focuses the chat's search bar; with no chat open it does what ⇧⌘F does. Element's "Ctrl+F
  searches the room" setting goes, and in a browser ⌘F no longer opens the browser's find (S1 a). **⇧⌘F**, also in
  Desktop's Edit menu, focuses the chat list's search field.
- **Search field** (S2 a, see [behavior changes](#behavior-changes)): a real field over the chat list, whose results
  replace the list: chats and contacts, public rooms and people, then messages from all chats. The "Search all rooms /
  Search this room" toggle goes; ⌘K stays the quick switcher; no media tabs, as Matrix search can't filter by type.
- **Sharing sticker packs** (see [stickers pane](#stickers-pane)): Share pack moves the pack into its own public room
  that only its owner can change, after a confirmation that the pack and the owner's Matrix ID become public (K1 a).
  Opening someone's shared pack doesn't join its room, as joining would show who added it (K2 a): Telement reads the
  pack from a snapshot in the media repository, and other clients join the room as usual. Stickers already sent keep
  saying the pack isn't shared, now "Ask <name> to share this pack".

### Chat wallpapers

Shipped on 2026-12-02. Settings › Appearance has a "Chat wallpaper" group: Blue, Meadow, Lavender, Peach, Pattern only
and None. The device setting `ChatWallpaper.preset` starts at `none`, so nothing changes until one is chosen. The code
is in `packages/shared-components/src/telement/wallpaper/` and `apps/web/src/telement/wallpaper/`; the picks page is
`.telement-picks/wallpapers/` (ids `wp-*`).

- **Image and license:**
    - The pattern is `src/assets/pattern.svg` of Telegram Web A
      ([Ajaxy/telegram-tt](https://github.com/Ajaxy/telegram-tt)) at `f67802b364`, unmodified, in
      `apps/web/res/img/telement/wallpaper/` with `NOTICE.md`. On 2026-01-13 it replaced the images Matrogram has,
      which are byte-identical to those at commit `dc69997bd3`.
    - That repository is GPL-3.0-or-later with no separate license for its assets, so the image stays GPL-3.0-or-later;
      GPL-3.0 section 13 allows combining it with Telement's AGPL-3.0 code.
    - The GPL grants no trademark rights: Telement's branding has no Telegram name or logos, and the UI says
      "wallpaper".
    - The desktop notices generator doesn't find vector images itself, so `overrides.ts` names this one
      (`VENDORED_WORKS` and an `origins` pattern).
- **Where:** behind the room's timeline, its search results and the thread panel. Not behind the header, composer, room
  list or the right panel's other cards. Bubble layout only: modern and IRC messages have no bubbles to stay readable on
  it.
- **Drawing:** Telegram's four-point gradient with the pattern over it, still while messages scroll. Both the light and
  dark versions are painted and the theme's class picks one, so a theme switch costs nothing.
- **Readability** on the colored presets: dates, informational rows, the typing notice, times on the wallpaper (beside a
  video message, under a sticker or large emoji) and a video message's length sit on frosted pills, and other people's
  bubbles are white in light themes. Text must keep 4.5:1 or more over each preset's darkest color under a doodle (its
  brightest in dark themes). A picture's time stays a dark badge over the picture. Pattern only keeps the plain page's
  look.
- **Motion:** sending a message, sticker or poll in a timeline moves its gradient one step; reactions, edits and
  redactions don't, and reduced motion keeps it still.
- **Accessibility:** high contrast themes and forced colors draw no wallpaper; Reduce transparency keeps the wallpaper
  and makes the pills opaque.
- **Later:** sender names sit on the wallpaper above the bubbles (Telegram draws them inside); the right panel's
  timeline of video rooms and the labs timeline have no wallpaper; per-chat wallpapers would need a Telement account
  data event; dark pills are nearly the canvas's color, as picked; the mention band is opaque over the wallpaper.

### Video messages (round video notes)

Code: `apps/web/src/telement/video-notes/`, with the record button in
`apps/web/src/telement/composer/ComposerRecorder.tsx`.

- Matrogram's prototype (`00a36c621c`, `416351657b`) is not a usable base: it labels WebM recordings as `video/mp4`,
  mixes up seconds and milliseconds, doesn't crop to a square, and sends no thumbnail or size.
- **Format:** [MSC4546 "Circles"](https://github.com/matrix-org/matrix-spec-proposals/pull/4546), open since 2026-09-17,
  marks an `m.video` with `"org.interferolog.circle": true` (stable key `m.circle`). The video must be 1:1, 512×512
  recommended. No other shipping client reads or sends either key (2026-12-02): Element X, Cinny, FluffyChat and gomuks
  show a note as an ordinary video, and the Telegram bridge sends it to Telegram as one.
- Decided (2026-11-11): Telement sends `"org.interferolog.circle": true` and renders a video as a circle when it carries
  either MSC4546 key. It ignores mautrix-telegram's flag for bridged round videos,
  `info["fi.mau.telegram.round_message"]: true`, so those stay ordinary videos.
- Decided (2026-12-12, the user): a note is known by its flag on an `m.video` alone, whatever file its body names, and
  its `info.mimetype` is trusted when it is a video's (and its thumbnail's a picture's). Element shows a video whose
  body names no file of a video type as a file, and other clients may send a note's body as "Video message".
- Decided (2026-12-02, the user's picks on https://claude.ai/artifact/2SPg7H6WwATJEvyEjVbG9Z, see the decision log):
  Telegram for macOS's interface where it has one, with two exceptions. Cancelling stays Telegram mobile's drag to the
  left (Telegram for macOS cancels by letting go outside the round button), and a locked recording has no preview
  (Telegram for iOS and Android show one). A note playing with sound grows, as on Telegram for iOS.
- **The record button** takes the send slot while the field is empty:
    - A click switches between voice (first) and video, which each device remembers. Pressing and holding records,
      releasing sends, dragging left cancels, and dragging up locks, the lock rising with the pointer (2026-12-11, the
      user's wish).
    - A locked recording's round button is Send; a click anywhere else asks whether to discard it. Escape cancels and
      Enter sends it.
    - Letting go before anything was recorded, or within half a second, sends nothing and shows "Hold longer to record".
    - A video message is 60 seconds at most. It then stops and waits, as if locked, for Send or a discard; nothing sends
      by itself.
    - From the keyboard, Enter or Space on the button starts a locked recording, and the arrow keys switch between voice
      and video.
    - Ctrl+Alt+V, Cmd+Option+V on macOS, switches from anywhere in the room or thread. Rejected: Alt+V types "√" on
      macOS and opens the desktop app's View menu on Windows and Linux, Ctrl/Cmd+Shift+V pastes as plain text, and
      Ctrl+Option is VoiceOver's modifier. On Windows Ctrl+Alt is AltGr: layouts where AltGr+V types a character, such
      as "@" in Hungarian, Czech and Slovak, keep typing it and don't get the shortcut.
- **While recording** a video message, the camera shows as a circle over the timeline, the chat dimmed behind it
  (2026-12-11), with a ring filling over the 60 seconds. The preview is mirrored; the recording isn't.
- **Voice messages** use the same button, row and lock. A locked one has Stop, which hands it to Element's voice tile
  for review (waveform, Delete, Send). Element's recorder still records, uploads and sends it, and its 15-minute limit
  also ends in the review.
- **The file:**
    - It holds only the circle, on a black 512px square (2026-12-11). Only the circle shows, so nothing around it may
      reach the file: the encoder, the preview and the thumbnail never get it.
    - It is always MP4 with H.264 at 1 Mbit/s, and AAC, or Opus where Chromium has no AAC encoder (Linux). Never WebM,
      which Apple's players can't play.
    - Chromium's MP4 is fragmented: Firefox, Media3 (Element X Android) and others take the first fragment's length for
      the whole and can't seek. `flattenMp4` rewrites it without re-encoding before it is sent.
- **Permission first** (2026-12-11): switching to a mode and recording check whether its devices can be used, without
  opening them. A user not asked yet is asked then, and a recording starts only at the next press, as the system's
  question takes the pointer. A refusal is explained without the recording stage showing, saying where to allow the
  devices, with Open System Settings in Telement for macOS, as macOS asks only once. Telement for macOS asks in its own
  words (see [what makes it Telement](#what-makes-it-telement)). Voice messages keep Element's dialogs.
- **Sending:** an `m.video` with body "Video message.mp4" (a file name, which Element needs to show a video), `info`
  with `video/mp4`, the size, 512×512, the duration in milliseconds, the thumbnail and its blurhash, and
  `"org.interferolog.circle": true`; `file` and `thumbnail_file` in encrypted rooms. The note shows in the chat at once,
  playing from memory, with a ring filling as it uploads and a cross that stops the upload and removes it. After a
  failed upload, Resend uploads it again. One left unsent by an earlier session has lost its recording, and Resend
  removes it. A direct message not created yet gets the note once it exists, without showing it before.
- **In the chat** a note is a circle without a bubble, the same size in every layout and whatever the size of pictures
  (narrower timelines shrink it); the pinned messages card caps it at 150px, as it caps pictures.
    - With "Autoplay video messages" on (the default), it loops silently while it is in view and the window is visible.
      Otherwise, and under reduced motion, it shows its first frame and loops while hovered or focused.
    - A click plays it with sound from the start, at the speed of voice messages; it loops silently at its own speed. It
      and other audio pause each other.
    - When it ends, the next voice or video message in the room or thread plays at the same speed, skipping other
      messages, up to the newest. There is no unplayed mark.
    - Scrolled out of the timeline, or in other chats, it plays on in a floating circle that can be dragged to a corner
      (2026-12-13, the player, see [Behavior changes](#behavior-changes)). The circle's element moves to the page while
      it floats: the timeline holds anything fixed in it (`container-type`), and a new element would restart the video.
      Its ×, which stops it and shows while the floating circle is hovered or the × has keyboard focus, sits 28px in
      from the top and right, so the circle cuts neither the button nor its focus ring (2026-12-17).
- **Elsewhere:** the room list, notifications, thread summaries, the pinned banner and the threads activity say "Video
  message". A reply quotes a note with a small round still (a plain circle while media is hidden). Search results and
  the Forward dialog show the whole circle; export keeps the attachment.
- **Not yet checked by hand:** playback in Element X iOS and Android and FluffyChat, the macOS permission prompt's words
  and the Open System Settings button in a signed build, and recording on Linux (Opus) and Windows.

### Stickers pane

- Element's only stickers came from the integration manager's sticker widget, which Telement deleted (2026-11-29) for
  its own packs. Neither Element Web nor matrix-js-sdk 45 supports image packs. Telement's code is in
  `apps/web/src/telement/stickers/` (packs, sending, sharing, conversion, import),
  `apps/web/src/viewmodels/telement/stickers/` and `packages/shared-components/src/telement/stickers/`.
- Pick codes below: D numbers are from the stickers design brief (2026-11-29), "page 2" numbers from the second picks
  page (2026-11-30), "import" numbers from the [import picks page](https://claude.ai/artifact/2zaU4pCX9wnyap9Mpfe9fh)
  (2026-12-01), and K numbers from [Next version](#next-version).
- **Deleted from Element, to stay deleted:** `Stickerpicker.tsx` with its styles and placeholder, the composer's state
  for it, the Ctrl/Cmd+; shortcut, `WidgetUtils`' sticker picker helpers, the `m.stickerpicker` account widget's
  capabilities, its "open integration manager" action and `WidgetType.STICKERPICKER`. The widget API's `SendSticker`
  action stays, as room widgets granted sticker sending use it.
- **Spec and other clients:**
    - [Spec v1.19](https://spec.matrix.org/v1.19/client-server-api/#image-packs) (2026-07) standardized MSC2545 image
      packs. An `m.room.image_pack` state event holds one pack: the `state_key` is the pack ID, `images` maps shortcodes
      to an `mxc` URL plus image info, and `pack` holds the name, avatar and `usage` (`sticker`, `emoticon`).
      `m.image_pack.rooms` account data enables packs from the listed rooms in every room.
    - No personal pack exists outside a room. The spec dropped account-data packs on purpose: a personal library is a
      private room of pack events. [MSC4476](https://github.com/matrix-org/matrix-spec-proposals/pull/4476) (open) adds
      a room type so clients can hide such rooms;
      [MSC4459](https://github.com/matrix-org/matrix-spec-proposals/pull/4459) (open) adds "add this sticker's pack"
      links.
    - Cinny, FluffyChat and Nheko support packs only under the unstable names, so Telement writes both the stable and
      the unstable names.
    - Pack images, pack events and account data aren't end-to-end encrypted, and `m.sticker` has no encrypted-file
      field, so stickers sent in encrypted rooms are unencrypted media, as with Element's sticker widget.
    - No Matrix client renders Telegram's animated stickers (TGS/Lottie and WebM).
- **Where the library lives** (decided 2026-11-11): native, with zip export and import to be added later on top as a
  backup format. The options were:

    | Option                                                                       | Sync and sharing                                                                                  | Trade-offs                                                                                                                                     |
    | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
    | Native: one hidden private room of pack events, enabled through account data | All devices; packs shared with Cinny, FluffyChat and Nheko, whose packs show in Telement for free | Clients without MSC4476 list the pack room as a chat; stable and unstable names written twice; edits from two devices can overwrite each other |
    | Device-only library with zip export and import                               | None                                                                                              | Browser storage can be evicted; Telement-only format                                                                                           |
    | Custom account data                                                          | Telement only                                                                                     | Against the spec's direction; every change rewrites the whole library, racing between devices                                                  |

- **Data formats:**
    - Pack state event: `m.room.image_pack` and `im.ponies.room_emotes`. Deleting a pack writes `{}` under both names. A
      new pack's state key is its name made safe plus six random characters.
    - Enabled packs, account data: `m.image_pack.rooms` and `im.ponies.emote_rooms`, each entry's place in MSC4377's
      `com.enovale.msc4377.order`.
    - Legacy personal pack, account data: `im.ponies.user_emotes`, only ever read.
    - Pack room type: MSC4476's unstable `com.beeper.image_pack`. A room made to share a pack also has
      `dev.hloth.telement.shared_pack` in its creation content, so it is never taken for the private pack room.
    - In an image: its position in MSC4389's `fi.mau.msc4389.order`, and its emoji, which no spec or MSC has, as a list
      in `info`, `dev.hloth.telement.emoji`, 1 to 20 as in Telegram, the first one also its `body`. `info` is copied
      into every `m.sticker` sent and Cinny's editor keeps it whole, and other clients show the body as the sticker's
      text. A new sticker's shortcode is its first emoji's emojibase shortcode, numbered when taken (`smiley_cat_2`), or
      random without emoji.
    - In the `pack` part of a copy: its source, `dev.hloth.telement.source`, `{room_id, state_key}`, plus the original's
      servers and snapshot when that is a shared pack.
    - In the `pack` part of a shared pack: its latest snapshot, `dev.hloth.telement.snapshot: {url, via}`.
    - In the `pack` part of an imported pack: `dev.hloth.telement.imported_from`, as
      `{"source": "telegram", "name": <set name>, "import": <ID>, "part": 2, "parts": 2}`. The ID is 16 random bytes as
      unpadded base64url, the same on all parts of one import.
    - A shared pack's snapshot, a JSON file in the media repository:
      `{type: "dev.hloth.telement.image_pack_snapshot", version: 1, room_id, state_key, via, content}`.
    - A shared pack's link: `https://matrix.to/#/<room>?via=…&dev.hloth.telement.snapshot=<mxc>`.
    - In a sent `m.sticker`: the pack it came from, in MSC4459's `com.beeper.msc4459.image_source_packs`, with up to
      three servers to join through, and `dev.hloth.telement.snapshot` for a shared pack.
    - Recent and favorite stickers, account data: `dev.hloth.telement.recent_stickers` and
      `dev.hloth.telement.favorite_stickers`, `{"stickers": [...]}`, newest first, one entry per image. An entry keeps
      the whole image and its pack (`{url, body, info, source: {room_id, state_key, shortcode}}`), so it stays usable
      after the pack is gone; a favorite imported from Telegram also keeps its `origin`. They avoid `m.recent_emoji`,
      where other clients would show stickers among recent emoji.
    - Account settings: `Stickers.suggestByEmoji` and `Stickers.loopAnimated` (both on by default),
      `Stickers.encryptionNoticeDismissed` and `Stickers.legacyPackMoved`.
- **Limits:** 120 stickers a pack in the editor, as in Telegram; 60 000 bytes of pack content, refused before sending,
  as an event may carry 64 KiB with its envelope; 20 emoji a sticker; 20 recent and 20 favorite stickers, synced
  (D10 a), where a new favorite beyond 20 replaces the oldest and a toast says so.
- **Reading packs:**
    - Of a pack's two copies the newer one counts, as a client that knows one name edits only that copy. Content without
      `images` is a deleted pack.
    - Keep what Telement doesn't know (other clients' keys in the pack, its images and their `info`) and malformed
      shortcodes; skip images that aren't `mxc://`; honor an unstable copy's per-image `usage`; order images by MSC4389,
      then by shortcode.
    - Emoji are also read from stickers bridged by mautrix (`fi.mau.bridged_sticker`), from maunium's Telegram importer
      and from a body of emoji alone, and compared without skin tones and presentation selectors.
    - Sources, in the spec's order: packs enabled under either account data name, ordered by MSC4377, then by name; the
      room being viewed; its canonical space chain, at most three levels up, each space once and only while the user is
      in it; the legacy personal pack. The enabled list is the union of both names, so Cinny's list counts too; a room
      listed without packs counts for none, as the spec dropped MSC2545's "all packs".
    - Packs without stickers aren't shown. A pack without a name or icon takes its room's, else its first sticker as
      icon. Packs in rooms the user isn't in are listed as unreadable, as room state can't be read from outside.
    - The user's own packs are those in image pack rooms (MSC4476) they created and are in.
    - A timeline sticker's pack is the one it names (MSC4459), else the first readable pack with its image, else the
      Telegram link of a bridged sticker.
- **Writing packs:**
    - Every write goes under both names, the stable copy first and the unstable one retried once. In other rooms both
      need `state_default` (Moderator) unless the power levels name them; a copy the user may not change is skipped.
    - Edits start from the newest copy, read right before writing, and number every image in order (MSC4389). The
      editor's changes are merged by shortcode into the pack as it is by then: the editor wins on what it changed, and
      stickers another device added meanwhile stay.
    - Enabling, disabling and reordering write the merged list under both account data names, read right before writing,
      keeping the other fields of each entry and list. A room with no enabled pack left leaves the list.
- **The pack room** (D1 c):
    - Created with the first pack the user makes or adds, never at login. It has the MSC4476 type from the start, as a
      room's type can't change later, is private and invite-only, forbids guests, shows history from joining, and lets
      nobody but its creator send anything.
    - Its encryption is left to the server: packs are state events, unencrypted either way, and pack images are uploaded
      unencrypted so they show in every room. The creator's own power level is left to the server too, as room version
      12 doesn't let creators be listed.
    - Other clients show the room as a chat, and once left it can't be joined again, so it is named "Telement stickers"
      with the topic "Your sticker packs from Telement. Leaving this room deletes them." Both are always in English, as
      the room is created once and shown on every device. It has no avatar and is tagged `m.lowpriority`.
    - `isImagePackRoom` hides every MSC4476 room, public pack rooms joined later too, from the chat list and the room
      pickers: `isRoomVisible` (the list, its badges and the threads activity), Spotlight's `findVisibleRooms`, the chat
      list's search, `ForwardDialog`, `AddExistingToSpaceDialog` and `RoomProvider`.
- **Adding and removing packs:**
    - Adding a pack copies its stickers, name, icon and attribution into the user's pack room instead of following it
      (D8 c), so the owner's later edits don't arrive and the copy survives the owner deleting theirs. The preview says
      so before adding (page 2, 2 a). The source then shows as added, and the Stickers tab offers the copy in its place,
      once, among the user's packs (page 2, 6 a).
    - Others' packs, copies included, are removed with a toast and no confirmation; packs the user made are deleted
      after a confirmation; there is no archive (D9 a). Packs other clients enabled through `m.image_pack.rooms` still
      show, and Remove disables them.
    - The legacy personal pack is offered once as "Move to Telement's packs", which copies it into the pack room and
      then hides it, leaving its account data for the apps that read it.
    - Toasts for sticker actions stay Element's, at the bottom left of the window (page 2, 1 a).
- **The Stickers tab** of the composer drawer:
    - A strip holds Favorites, Recent, this room's packs and its spaces', the user's packs and those they enabled, the
      legacy pack, then "+", which creates a pack (D11 a, D2 a). Below it are the search and the stickers in five
      columns (D13 a). Without packs, favorites or recent stickers it shows a sticker glyph, "No sticker packs yet", a
      help line and Create a pack (D12 a).
    - In an encrypted room, once per account, a dismissible line says stickers aren't end-to-end encrypted (D18 a).
    - Sending a sticker closes the drawer (page 2, 3 a). It goes where the composer would send a message: in its thread
      and replying to what it replies to.
    - An × on the Recent header clears the recent stickers on every device, with a toast (page 2, 10 a).
- **The pack preview**, Telegram's sheet (D16 a), opens from a sticker in a chat, View pack, the pack lists and pack
  links:
    - It shows five columns and no count. At the bottom is an accent "Add N stickers", a red Remove when added, or Edit
      pack for the user's own packs, whose Delete pack is in the "…" menu.
    - Clicking a sticker sends it to the chat and thread the sheet was opened from, as a reply to the message that
      chat's composer is replying to (page 2, 5 a), and closes the sheet.
    - A sticker whose pack Telement can't read shows alone with the reason, such as "This pack isn't shared", and Add to
      favorites (as D8 a). One bridged from Telegram has Open the pack, its t.me link (page 2, 4 a).
- **In chats:**
    - Every sticker is fitted, unstretched, into Telegram's 208px box, at least 40px on its shortest side, whatever its
      `info.w/h` say, without the bubble's rounded corners (D5 a). A sticker that replies keeps the quote above it
      (D15 b).
    - The chat list shows "🥶 Sticker" from a sticker's first emoji, else "Sticker" (D17 a), in place of its text, which
      widget stickers make a long description.
    - Clicking a sticker opens its pack's preview once the media preview setting lets it show. Its message menu has View
      pack and the favorites item after the reply items.
    - Animated and video stickers loop while visible, in chats and the picker. With "Loop animated stickers" off they
      show their first frame and play while hovered (or focused in the picker); with reduced motion they stay on their
      first frame, hovered or not (D14 a).
- **The pack editor** (D3 a) is one dialog for every Create a pack and Edit pack:
    - Beside the pack's name is its icon, whose menu has Change icon and Use first sticker, which drops a custom icon so
      the pack shows its first sticker (page 2, 9 a). The grid's Add tile also takes dropped files.
    - Each tile shows its sticker's first emoji in its corner; a click opens a popover to change its emoji or delete it
      (D4 a).
    - Files upload as soon as they are added, and Done writes the pack once. Done is disabled until every sticker has an
      emoji, with a note saying so and each sticker without one marked (page 2, 8 a), as suggestions and search find
      stickers by their emoji. A pack is deleted rather than emptied, so Done also needs a name and a sticker.
    - Closing with unsaved changes first asks "Discard your changes?" (page 2, 7 a).
    - Element shows one dialog at a time, so a question hides the editor or the preview until it closes. Their view
      models must last as long as their dialog is open, or the question would lose the editor's changes and uploads.
- **Settings › Stickers**, after Appearance, has the switches "Suggest stickers by emoji" and "Loop animated stickers"
  (disabled under reduced motion, see [GIFs](#gifs)) and the pack list, with "Create a pack" at its top (D2 a) and
  "Import from Telegram" under it. Packs move by dragging or with Alt and the arrow keys, which sets their order in the
  Stickers tab.
- **A room's own packs** (D7 a):
    - Room settings › Stickers, after Roles & permissions, lists them. Whoever may send the pack events under either
      name gets "Create a pack for this room" and Edit (the same editor); the others get Add to my stickers, a copy (as
      D8 c).
    - Roles & permissions has one "Change sticker packs" row, Moderator by default, which sets the level of both
      `m.room.image_pack` and `im.ponies.room_emotes` in one change. Spaces don't offer it.
    - A room's pack lives in the room: members see it in their Stickers tab while they're in the room, no account data
      enables it, and deleting it deletes it for everyone there.
    - Only group rooms have the tab and the row, not direct messages (page 2, 11 a), though packs another app put in a
      direct message still show in its Stickers tab.
- **Suggestions while typing** (D6 a):
    - One switch, "Suggest stickers by emoji", on by default, as Telement has no server-wide pack search that would make
      Telegram's three values differ.
    - A message of emoji alone opens Telegram's panel on the composer's top line with the user's stickers carrying any
      of them. Spaces between emoji are ignored; other text, a pill or formatting shows nothing. They come in the
      Stickers tab's order (favorites, recent stickers, this room's packs and its spaces', then the user's own), those
      carrying more of the distinct emoji first; the brief left the order open.
    - None is preselected, so Enter sends the emoji as text until an arrow key picks a sticker (page 2, 12 a). Escape
      hides the panel until the message changes, and a second Escape cancels a reply (page 2, 13 a).
    - A sent sticker replaces the emoji: the composer is cleared through `ClearAndFocusSendMessageComposer`, which
      Element handles only in the rich text composer and Telement in the plain one too. The panel works in both, threads
      included, and hides while a voice message is recorded.
    - Element's autocomplete opens for text such as ":", "@" or "#", never emoji alone, so the two never show together.
- **Sending** (`sendSticker`):
    - An `m.sticker` as the spec says, with the image's `body` (else its shortcode) and `info`. It doesn't use
      matrix-js-sdk's `sendStickerMessage`, which can carry neither `m.in_reply_to` nor the replied-to sender in
      `m.mentions`.
    - A missing size is filled in, as Element would assume 500×500. Both animated flags are set, `is_animated` and
      MSC4230's, the only one Element reads. A still sticker is its own thumbnail.
    - It names its pack (MSC4459) only for a pack in a public or knockable room, as the MSC asks, so never for the
      private pack room. A sticker from the user's copy of a shared pack names the original.
- **Sharing packs** (2026-12-13, K1 a and K2 a, see [Next version](#next-version)):
    - Share pack, in the preview's "…" menu of a pack the user made, first asks, as the pack and the user's Matrix ID
      become public and anyone who gets its link or sees a sticker sent from it can add it. It then moves the pack into
      a room of its own: public to join but not in the server's directory, guests forbidden, named after the pack with
      its icon as avatar, a fixed English topic, low priority, and only its creator may send anything.
    - The pack keeps its state key and its place among the enabled packs, its recent and favorite stickers follow it,
      and its old copy is deleted. The menu then has Copy link and Stop sharing.
    - Stop sharing makes the room invite-only and the pack name no snapshot, without asking, as sharing again (in the
      same room) is one click away. Deleting a shared pack also makes its room invite-only and leaves it.
    - The snapshot is uploaded unencrypted on sharing and on every change to the pack. Telement shows and copies someone
      else's shared pack from the snapshot a sticker or link names, through the user's server, without joining its room
      (K2 a; the user's note: joining would show the room's members who added the pack). A snapshot must be of the pack
      named and at most 128 KiB, and is fetched once per session. A sticker or link naming an older one shows the pack
      as it was then.
    - Stickers sent from a copy name the original while it is shared, which is checked when the user is in its room. A
      sticker sent from someone's pack in the preview without adding it names no pack.
    - A pack link opens the preview instead of the room, and isn't shown as a room pill, which would show the room's ID.
      Other clients ignore the snapshot field and join the room as usual.
- **Sticker files** (`prepareStickerImage.ts`): PNG (APNG too), WebP, GIF, WebM and TGS, told by their first bytes,
  whatever type the file claims. The editor's icon picker takes images only.
    - A still image is scaled, up or down, to 512px on its longest side (the spec wants stickers of at least 512×512;
      Telegram's have one side of 512) and re-encoded as WebP where the browser can (Chromium, so the desktop app;
      Safari gives PNG).
    - Browsers can't encode animations, so an animated image stays as it is, within 1024px and 1 MB, with its first
      frame kept as a still. Animation is told by counting frames, as Chromium's decoder calls some still GIFs animated.
    - Uploads are never encrypted, as pack images must be readable in every room, and carry no file name. The `info`
      gives the display size, half the file's and 256px at most, as Element shows a sticker at that size.
- **Video stickers** (decided 2026-12-02):
    - They stay WebM, not converted to WebP. They are sent as `m.sticker` whose file is the WebM (`info.mimetype`
      `video/webm`, `w`/`h` as for every sticker, both animated flags), with a WebP still of the first frame as
      `thumbnail_url` and `thumbnail_info`, so pickers and still modes have an image.
    - Accepted cost: other Matrix apps may show them as broken images. Element Web 1.12.36 shows a file tile to
      download, as its `validateStickerMimetype` takes only images; Telement's lets a sticker be a video when its
      thumbnail is an image. Cinny, FluffyChat and Nheko weren't checked; as they show stickers as images, a broken or
      empty image is likely.
    - A WebM is refused above 512 KB (twice Telegram's 256 KB), 512px on its longest side or 3 seconds, or when its EBML
      header doesn't name `webm` (so Matroska is refused). It uploads as it is, never encoded again or scaled.
    - They play in a muted, looping, inline video wherever a sticker shows, only while on screen. Without a still they
      show the paused first frame, as the server can't make a thumbnail of a video. A pack's icon is never a video: a
      pack without one takes its first sticker's still.
- **Animated TGS stickers** are converted to WebM inside Telement (`convertTgs.ts`), then treated exactly as video
  stickers (decided 2026-12-02): VP9 with transparency, at most 512px, 30 frames a second (Telegram's often play at 60)
  and 3 seconds, aiming at 256 KB and lowering the bitrate before giving up.
    - **Every file of a zip is treated as hostile.** A TGS (`tgs.ts`) may be 128 KB of gzip at most (twice Telegram's 64
      KB), unzipped in steps and stopped past 2 MB, strict UTF-8 JSON nested 64 levels at most, 512px, 60 frames a
      second and 3 seconds at most, and 20 seconds to convert. Layers may only be shapes, solids, empty parents and
      compositions, and assets only compositions, so nothing is fetched.
    - `fonts`, `chars` and `segments`, which make lottie-web load fonts, scripts and JSON, are dropped, as are
      expressions. Telement uses lottie-web's light canvas player, which has no expression engine and no `eval` or
      `Function` (checked in 5.13.0's `lottie_light_canvas.js`). It draws into a detached canvas, without a container,
      so it never touches the page. The page-wide scan it runs on load, for elements of the class `lottie` or
      `bodymovin`, finds none, as Element's sanitizer keeps no classes but code languages.
    - Chromium's WebCodecs refuses `alpha: "keep"` (in Playwright's Chromium 158 and Electron 44's Chromium 152 alike),
      so the picture and its alpha go to two VP9 encoders, and the alpha is stored as a second picture in each block's
      `BlockAdditional`, as libvpx and FFmpeg do. Key frames must match in both: where one encoder starts a key frame of
      its own, the animation is encoded again with that frame a key frame in both. The alpha gets more bits than the
      picture (600 against 500 kbit/s at first), as with fewer, moving shapes leave trails and haze in the transparent
      background, which show on a light chat.
    - Rejected: MediaRecorder, which records in real time and writes WebM without a length; the encoder's fixed
      quantizer mode, which avoids the trails but makes files four to seven times larger.
    - The muxer is Telement's own (`webmWriter.ts`): webm-muxer (MIT) is deprecated in favor of Mediabunny, which is
      MPL-2.0 and 12 MB unpacked.
- **Telegram import** (decided 2026-12-01; animated and video stickers since 2026-12-02):
    - It takes the zip the user's [telegram-stickers-zip](https://git.hloth.dev/telement/telegram-stickers-zip) bot
      sends (format in its `FORMAT.md`): Telegram's original files, named by a counter and stored with their sizes and
      CRC-32 in the local headers (no data descriptors), plus a `manifest.json`. Stickers over Telegram's size limits
      are left out, so the zip can hold fewer stickers than the set. The bot never converts media; Telement does.
    - It starts only from the "Import from Telegram" row in Settings › Stickers; the Stickers tab's "+" still opens the
      editor, without a menu (import 1 b). Only that row's line explains the bot, its name linking to `t.me/<bot>`
      (import 3 b). The bot is @stickerszipbot, one constant (`STICKER_ZIP_BOT` in `importStickerZip.tsx`).
    - The zip is checked whole before anything is extracted: 64 MB at most (the bot's are 50 MB at most) zipped and
      unzipped, 256 entries, 1 MB each, only the bot's names, each once, stored or deflated. Odd names, folders, `../`
      paths, repeats and unknown compression refuse the zip; files the manifest doesn't name are ignored unread, as a
      later bot may add some.
    - A manifest of another format or source, or of a version other than 1, is refused with its own reason; fields the
      format may gain are ignored. Each file is checked by its first bytes against the kind it claims.
    - fflate reads the zip instead of jszip, the chat export's, which merges same-name entries and hides the entry sizes
      and compression the checks need.
    - The pack editor opens on the set at once for review, titled "Import a pack", without Delete pack, each tile
      showing its own upload ring; Done saves it (import 2 a, 6 a). A note says how many of the zip's stickers couldn't
      be read and were left out (import 4 a, for unreadable ones only since 2026-12-02). A sticker whose conversion or
      upload fails shows as a failed tile, which Done leaves out.
    - A mask set comes in as regular stickers and a custom emoji set as a sticker pack, as Telement has no custom emoji.
      Imports never scale a sticker up, so a custom emoji set's 100px images go up as they are instead of growing
      blurred and heavier at 512 (user's pick, 2026-12-01). Telement's timeline still shows them at 208px.
    - A set over 120 stickers or 60 000 bytes of content is split in order into "Title (1)", "Title (2)" and so on,
      reviewed one pack at a time; closing one without saving stops there.
    - A set imported before asks "Update <title>?", with Cancel, Import as new, which adds another pack, and Update,
      which writes the zip's stickers, name and icon over its pack (import 5 a) and keeps its state key and its place in
      the list.
    - The import ID tells the parts of one import from another import of the same set, a pack the user made and a pack
      recorded before IDs (2026-12-01, the user's question "how do we know the leftover 2 is actually the leftover? if
      we can be sure, then delete"). Update writes over one import, the one written last. Once every part is saved, it
      deletes that import's parts the set no longer fills, which its question names ("Trail days (2) is no longer part
      of the set and will be deleted."), and none when a part is closed without saving.
    - Only packs that are still the user's and still carry that import's ID are ever deleted. Packs recorded before IDs
      (none were released) are each an import of their own, which Update writes over and never deletes.
- **Test files:** `apps/web/test/unit-tests/stickers/Telement_fixture.zip` was made by the bot's own `stickerzip.Build`
  and `WriteZip`, with a real TGS and WebM. The stories' WebM, `static/videoSticker.webm`, is Telement's hand-made
  animation as Telement converts it. The stories' Linux baselines are made in the playwright-server image, for the
  sticker stories only with
  `CI=1 playwright-screenshots vitest --project=storybook --run src/telement/stickers --update=all` in
  `packages/shared-components`.

### GIFs

Code: `apps/web/src/telement/gifs/`, with the tab's view in `packages/shared-components/src/telement/gifs/`.

- **Why GIPHY:** Google shut down the public Tenor API on 2026-06-30, and Telegram's GIF search needs Telegram's API.
  Every provider needs an API key (searched 2026-11-11: GIPHY, Klipy, gifs.chat, Imgur, Tumblr, Openverse, Wikimedia
  Commons and others); keyless ones lack reaction GIFs, have tiny anonymous quotas, or reuse GIPHY's website key without
  permission. Klipy, considered first, limits its free test key to
  [100 requests per hour](https://docs.klipy.com/getting-started), requires the search placeholder "Search KLIPY", and
  forbids storing or re-hosting media without written approval.
- Decided (2026-11-11): GIF search is always on, with no setting to turn it off. Every search sends the user's IP
  address and query to the provider.
- Decided (2026-11-16):
    - Provider: [GIPHY](https://developers.giphy.com/docs/api/), with the maintainer's key in `config.json`. Users
      can't enter their own.
    - Search returns everything up to the R rating (`rating=r`).
    - A sent GIF is uploaded to the homeserver like any picture, so every Matrix client shows it. The maintainer chose
      this despite GIPHY's API rules: "Do not cache API responses or media URLs or cache or store copies of GIPHY's
      media assets".
    - No analytics pingbacks, which GIPHY recommends but doesn't require, and no `customer_id`.
- **GIPHY's limits:** every key starts as a beta key, with 100 API calls per hour shared by all users of the build and
  at most 50 results per search. So the tab searches after a pause in typing or on Enter, and first pages stay in memory
  for a minute; nothing else is kept. A production key lifts the limit after GIPHY reviews the app (screenshots or a
  video) and quotes a fee. A dev build spends up to three calls on opening the tab, as React's StrictMode makes the view
  model three times; a production build spends one.
- **Requests to GIPHY** are plain GETs without cookies or a referrer, searching in the app's language when GIPHY has it.
  Don't add a custom header: it needs a CORS preflight, which GIPHY fails.
- **The key** (2026-11-30) is `giphy.api_key` in the config (`docs/config.md`, "GIF search"). The maintainer's key stays
  out of git so forks and copies don't use up its quota: Desktop release builds add it from an ignored file or the
  environment (see [building](#building)); the dev server reads the ignored `apps/web/config.json` (see
  [local development](#local-development)). It isn't secret: the packed config and every GIPHY request show it. Desktop
  merges the user's own config (`~/Library/Application Support/Telement/config.json` on macOS) over the packed one, so
  forks can offer GIF search without the app asking users for a key.
- Decided (2026-11-30, the user's picks from the GIFs design brief, by decision number):
    - The grid (D1 a): Telegram's three columns, each GIF cropped to fill its cell, square corners.
    - The strip (D2 b): a clock for the user's GIFs (once they have some), Trending, then eight emoji, each a list
      searching GIPHY for an English word; a search replaces the list. The tab opens on the user's GIFs, else Trending.
    - No GIPHY logo anywhere (D3 d), though GIPHY's rules want a conspicuous "Powered By GIPHY" mark wherever search is
      used: GIPHY is named only in the empty and error states and the privacy line. The search says "Search GIFs"
      (D4 b).
    - Once per account, a gray line atop the tab, closed with ×: "GIFs come from GIPHY, which sees what you search for
      and your IP address." (D14 a; account setting `Gifs.privacyNoticeDismissed`).
    - States (D8 a): gray cells while a list loads, else one line: no results, too many searches, offline (Retry), GIPHY
      not responding (Retry), key rejected.
    - A click sends at once and closes the drawer (D12 a). GIPHY's GIFs have no menu or tooltip, nor the browser's menu
      (D16 c), as GIFs are saved from chats only; the user's GIFs have a menu with Remove from GIFs (2026-11-30, the
      user's follow-up), also from the keyboard.
    - A build without a key has no GIFs tab (D13 a); thread composers have it (D9 a).
    - While a GIF downloads, the upload bar says "Preparing GIF…", and its × stops the download.
    - The user's GIFs (D6 a): homeserver copies synced in account data, newest first, 200 at most (since 2026-12-07, as
      Telegram keeps with Premium), the oldest dropping off past that; GIFs the user sends go first. A GIF in a chat has
      Save GIF or Remove from GIFs in its message menu (D7 a); clicking it still opens the picture viewer.
    - Reduced motion (D15 a): the tab shows first frames, and "Autoplay GIFs" is off, so GIFs in chats stay still and
      play while hovered. Switches disabled under reduced motion ("Autoplay GIFs", "Show chat effects", "Loop animated
      stickers") say "Off while your system is set to reduce motion." under their label.
- **What is sent** (D5 a, D10 a, D11 a): an `m.image` from GIPHY's `original`, `image/gif` with both animated flags
  (Element reads only MSC4230's; mautrix, gomuks and ruma only the stable one), the body "GIF", no `filename`, so no
  caption, Element's PNG thumbnail, and no `fi.mau.gif` (D5 b). Above 5 MB or the server's upload limit, GIPHY's
  smaller copies are taken. In encrypted rooms the upload is encrypted (`file` and `thumbnail_file`). Element's upload
  confirmation is skipped.
- **The user's GIFs** are `dev.hloth.telement.saved_gifs` in account data, `{"gifs": [{url, body, info}]}`, newest
  first.
    - Account data isn't encrypted, so every copy is an unencrypted upload: a GIF saved from or sent into an encrypted
      chat is uploaded again, unencrypted and without its encrypted thumbnail.
    - Write from the newest synced list and keep other keys.
    - A copy matches a GIF with the same URL, or the same type, size and dimensions, since a GIF from an encrypted chat
      has another URL than its copy and one sent twice is uploaded twice.
    - One sent into an unencrypted room goes as is, without another upload; into an encrypted one, an encrypted copy is
      uploaded.
- **Upstream files changed**, each change marked "Telement": `ContentMessages.ts`, `RoomUpload.ts` and `UploadBar.tsx`
  for "Preparing GIF…", the animated flags, reusing an upload and dropping the upload that ended from the bar (Element
  drops the first one listed), and `ReducedMotionController` for the caption of a
  disabled switch.
- Known gap: the Stickers tab's menu doesn't open with Shift+F10 on macOS, where Chromium doesn't turn it into a context
  menu; the GIFs tab handles the key itself.

- **Importing from a Telegram account** (2026-12-07, the user's decision after pick 4 a of the media compression
  picks): Desktop signs in to the user's own Telegram account with Telegram's user API and imports their saved GIFs,
  favorite stickers (2026-12-11) and installed sticker sets. The bot route for GIFs (forwarded GIFs returned as a zip)
  was dropped before shipping. Code: `apps/web/src/telement/telegram-import/`,
  `apps/desktop/src/telement/telegramSession.ts` and `apps/desktop/native/telement-media/src/telegram/`.
    - Dialog (the user's picks of 2026-12-07, https://claude.ai/artifact/MV5PFuTAqYDBrqfUk7mbBe): Settings › Stickers
      has "Import from your Telegram account" (only in a desktop app with the helper and the credentials) and "Import a
      zip from @stickerszipbot". The first opens on a QR code, with "Sign in with phone number" (then the code and the
      2FA password) as the other way. Under sign-in: "Telement signs in only to read your stickers and saved GIFs. The
      session stays in memory and ends when the import does."
    - Signed in, a checklist lists Saved GIFs, Favorite stickers and each sticker set. New items are ticked; ones
      imported before are unticked and marked Imported. "Select all" shows with two items or more (2026-12-07, the
      user's ask).
    - Closing the dialog at any point signs out (the user's pick: always) and stops a running import before its next set
      or the favorites. So the dialog must own the import, not its view: another dialog opened over this one unmounts
      the view, which ended the session after the first set in the first real import.
    - Sets go in at once as new packs, without the pack editor's review a zip's set gets (the user's decision of
      2026-12-07: they are the user's own Telegram sets, editable later in Settings › Stickers). Stickers that fail
      are left out.
    - Saved GIFs: the browser decodes Telegram's MP4s and the helper's `frames` command makes GIFs of them. Each is
      uploaded unencrypted and recorded with `source`, `telegram:` and the document's ID, so a later import skips it
      before downloading; the new ones join the user's GIFs first.
    - Favorite stickers (2026-12-11, the user's wish) come last, as they may be of the sets imported:
        - One of a set imported now or before becomes a favorite of that pack's sticker. For a set imported before it is
          matched by position, as packs don't record Telegram's documents, and only while the packs' emoji still match
          the set's one for one. Any other is uploaded as a sticker of its own.
        - They go after the user's own favorites, which never make room for them: what doesn't fit in the 20 is left out
          and reported.
        - Each keeps `origin`, `telegram:` and the document's ID, so a later import skips it.
    - Custom emoji sets are listed by the helper but not imported; they are for a later feature.
    - Privacy: the session lives in memory only, never on disk, and logs out (`auth.logOut`) when the import is done,
      when the dialog closes, when the helper's stdin closes and on SIGTERM, SIGHUP or Ctrl-C. The helper never logs
      phone numbers, codes, passwords, tokens or file contents; its output to Desktop carries only the account's phone
      number, which the dialog masks, and an unknown error's name as Telegram gives it. Telegram shows the user a new
      login from "Telement Desktop", which ends with the import.
    - Trust: the web app may send Desktop only the sign-in, library, thumbs, download and cancel commands, checked field
      by field (`start` and `logout` are Desktop's own), and gets the helper's events without file paths. Each
      downloaded file is handed over once and deleted.
    - The app's API ID and hash come from my.telegram.org, as `telegram_api_id` and `telegram_api_hash` in
      `apps/desktop/telement/release/config.local.json` or `TELEMENT_TELEGRAM_API_ID` and
      `TELEMENT_TELEGRAM_API_HASH`, like the GIPHY key; a build without them says so.
    - The helper uses grammers 0.12 (MIT or Apache-2.0). `cargo test` runs against a fake Telegram; one ignored test,
      which needs the two variables, asks Telegram for a QR token.

### One emoji / stickers / GIF drawer and the composer

- The composer is still a legacy class component (`MessageComposer.tsx`); upstream has no composer MVVM rewrite under
  way as of 2026-11. So the drawer is MVVM views in Telement folders (`apps/web/src/telement/composer/`), hooked into
  the composer in one place.
- Decided (2026-11-11):
    - Telegram layout, the only layout: a paperclip on the left opens the attachment menu, the emoji/stickers/GIF button
      sits inside the field at its right edge, and the far right shows the mic/camera record button while the field is
      empty, Send while typing. Element's "+" overflow menu is removed.
    - The paperclip menu holds Photo or video, File, Poll and Location.
    - The drawer opens on click as a popover above the composer, with Emoji, Stickers (Telement's own packs, see
      [Stickers pane](#stickers-pane)) and, where the build has a GIPHY key, GIFs tabs (see [GIFs](#gifs)). It reopens
      on the tab used last in the session, as in Telegram.
    - The composer shows no encryption indicators. The room header shows the "room is not encrypted" lock for every room
      and the verified or untrusted state for group rooms (`RoomEncryptionStatusIcon`); the header already showed it for
      DMs. The placeholder is "Write a message…" in every state.
- **Deleted, to stay deleted:** Element's `MessageComposerButtons`, `EmojiButton`, `LocationButton`, the rich-text
  composer's built-in emoji button and lock, and Element's integration-manager sticker picker (2026-11-29). Element's
  rich-text composer lab (off by default) keeps its "Show formatting" button, now in `TelegramComposerActions`.
- **Layout:**
    - The buttons stay beside the last line of text as it wraps. The composer bar is docked across the thread panel and
      the timeline card as across the room (2026-11-21). The composer keeps its height while a voice message plays back
      and sends (2026-11-29).
    - The record button (2026-12-02, see [Video messages](#video-messages-round-video-notes)) doesn't show in narrow
      composers, where its controls don't fit.
    - The drawer's tabs sit at its bottom, as in Telegram for macOS. The emoji picker's category tabs sit at its top,
      with the search field below, scrolling away with the emoji; Element's quick reactions bar is left out there.
- **Docked** (2026-12-13, the user's picks: one pane at a time, a dock button, the standard header, open until closed):
  "Keep on the side" after the tabs docks the drawer in the right panel, like Telegram Desktop's sidebar toggle; each
  device remembers it (`ComposerDrawer.docked`).
    - The composer's emoji button then opens and closes it there as a fourth side pane
      (`RightPanelPhases.ComposerDrawer`), in place of Room info, Threads or People, which in turn replace it. "Show
      above the composer" in its header undocks it.
    - Emoji go where the room's composer has its caret; stickers and GIFs go to the room, replying to what its composer
      replies to when sent.
    - It stays open after sending and from chat to chat, and closed once closed, until the emoji button, Escape, another
      pane or undocking closes it.
    - A thread's composer, whose thread fills the right panel, always opens the drawer above itself, without the dock
      button.
- **Focus:** the drawer has its own focus lock (2026-11-30), which must leave alone Compound's menus opened from the
  drawer (a sticker's, a GIF's), as they sit outside it and hold the focus themselves. Don't go back to Element's
  `ContextMenu` lock: it and a menu opened from the keyboard pulled the focus from each other endlessly, freezing the
  app.
- A message of emoji alone gets stickers carrying them suggested in a panel on the composer's top line (2026-11-30, see
  [Stickers pane](#stickers-pane)). While it shows, the arrow keys, Enter and Escape typed in the text field go to it
  first, in the plain composer and the rich text lab alike.

### Radius and spacing

Decided 2026-11-12 after an app inventory found 23 different radius values and three button systems (Compound,
`AccessibleButton` kinds, legacy dialog buttons) with about 17 button specs.

- **Spacing:** Compound's `--cpd-space-Nx` is already a 4px scale, so there is no new spacing scale. 10px and 14px have
  no token: round them to 8/12 and 12/16.
- **Leaf elements have fixed radii** (`--tl-radius-*`, named by role, aliasing Compound tokens). Docked surfaces (room
  list, timeline, panels, headers, composer bar, the video stage) have none.

    | Token                 | Value       | For                                                                                               |
    | --------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
    | `--tl-radius-inline`  | 4px (`1x`)  | `kbd`, inline code, code blocks, checkboxes, emoji cells, search highlights, icon tiles in cards  |
    | `--tl-radius-row`     | 8px (`2x`)  | Rows (list and menu items, room list rows, search results, settings rows), text fields, dropdowns |
    | `--tl-radius-bubble`  | 12px (`3x`) | Message bubbles and media flush with their edge; standalone cards (toasts, home page tiles)       |
    | `--tl-radius-control` | full (pill) | Single-line controls: buttons, icon buttons, badges, chips, tabs, search fields, toggles          |

    Inset and size tokens: `--tl-inset-menu` (4px, from a row highlight to the edge of its menu or panel),
    `--tl-inset-surface` (16px) and `--tl-control-size` (36px); `--tl-radius-menu` and `--tl-radius-surface` are
    computed from them.

- **Containers compute their radius** from what they hold: child radius + the padding between them (+ an outside
  border), with **no cap**. If a container looks too round, reduce its padding. Examples: menus 8 + 4 = 12; dialogs
  14 + 16 = 30 around their 28px close button, in a Glass frame of 30 + 12 = 42. Bars and fields that can wrap keep
  their one-line radius, `calc(control height / 2 + inset)`, instead of full. Circles (avatars) in rows are exempt.
- **Bubbles and settings cards push inward:** a child inset in one gets `max(12 − inset, 4px)`, so a link preview in a
  bubble, media under a reply quote, or a card inside a settings card is 4. Bordered boxes in a settings card round to a
  row's 8 (2026-11-23).
- **Timeline cards round by layout** through one property, `--MBody-border-radius`: 12 in the bubble layout, 8 in the
  modern and IRC layouts. A new card only has to read it too.
- **Controls are 36px** (Compound md), so some computed radii (22, 26) are off the 4px grid. Two kinds are smaller. The
  room list's filter chips are 28px, so four fit at its default width, and the filters of the Polls dialog, the Threads
  popup and the Threads pane match them (`filterChip` in `_common.pcss`). Reaction chips are 24px, as in Telegram. Icon
  buttons in headers and media viewers hold 24px icons (Compound's own 36px icon button would draw 27px ones); legacy
  call buttons hold 20px ones. An icon that fills its whole box, unlike Compound's, gets a 20px box so it looks as big
  as its neighbors.
- **Equal insets:** an icon or avatar sits as far from its box's start as from its top and bottom. Menu rows are the
  exception (below).
- **One content edge per container:** everything starts and ends on one inset: 12px in the room list, the room header,
  right panel cards and their headers; 16px in menus and settings cards; 24px in dialogs and the search dialog. Row
  highlights are rounded by 8 and sit 4px from the edge of a menu or panel (16px in the search dialog), so row content
  stays on the edge. A control puts its box on the edge.
- **Menus share one geometry:** 12px corners, 32px rows with no gaps (Telegram for macOS's 28px rows at 13px text,
  scaled to our 15px), 16px icons, regular text, content starting and ending 16px from the menu's edge. Icons, checks,
  toggles and chevrons sit on the label's first line. Keyboard focus is Compound's 2px ring plus the hover fill, both
  only while the keyboard is in use: Compound's menus focus the item under the pointer, which the browser would
  otherwise ring after a key press (2026-11-21).
- **Fields stack** 16px apart at every font size, and a field at a settings card's top is 16px from its edge too
  (2026-11-23).
- **Centering by painted pixels:** text and icons are centered on what is drawn, measured on screenshots, within 0.5px.
  Chrome rounds the space above a line down to a whole pixel and draws glyphs and inline icons on whole pixels. So
  labels in pills use `line-height: normal` or a whole-pixel line height; text in a fixed-height pill (counters, chips)
  is trimmed to its cap height (`text-box: trim-both cap alphabetic`, or `line-height: 1cap` where that isn't
  supported); icons sit a whole number of pixels inside their box.
- **Right to left:** Element Web sets only `lang`, never a page direction, so right-to-left work covers message content:
  quotes, code blocks, captions and other right-to-left text. Lines Telement changes use logical properties, but
  Telement adds no code only to mirror the interface. The library build keeps `:dir()` as written (`css.lightningcss` in
  `packages/shared-components/vite.config.ts`): lightningcss would turn it into right-to-left `:lang()` lists for Chrome
  before 120, which mirrored the whole interface in Hebrew or Persian and never right-to-left text (2026-12-17).
- **Button geometry** is Compound's md for `AccessibleButton`'s pill kinds, the legacy dialog buttons and, through one
  override, Compound Button's lg size, so its callers don't change.
- **Where tokens live:** one `:root` file, `packages/shared-components/src/telement/tokens.css`, imported by the
  package's index and Storybook and registered in `apps/web/.stylelintrc.cjs` so `.pcss` files may use it. Compound's
  geometry isn't redefined, except single overrides where Compound has no variable
  (`apps/web/res/css/telement/_CompoundOverrides.pcss`): tooltip radius and arrow (there is none), text-button
  underline, Button's lg size, and the geometry of menus made only of items, separators and titles, or of a group of
  items under something else, such as a search pill. Other upstream styles change only when a file is touched for
  another reason. Storybook loads that file too, into the app's layer (`.storybook/main.ts`), so the stories draw
  Compound's menus, letter avatars and fields as the app does (2026-12-17). It stays in the app: in the library's layer
  the app's own rules would win over it.
- **Tests:** browser tests (`*.test.browser.ts`) measure radii, sizes and painted pixels with the real stylesheets and
  the app's font, so a merge that undoes one fails. In shared-components unit tests Compound's stylesheet loads after
  Telement's and outside the app's cascade layers, so a Telement rule that overrides Compound at equal specificity wins
  in the app and loses there; give such a rule a more specific selector.
- **Visible results**, by area:
    - **Code:** since 2026-11-23 a header line at the block's top, as in Telegram, names the language and holds the copy
      button and, only when the collapsed height (30% of the window) hides lines, the expand button. A reply's quote
      shows the code alone. Blocks in the editor and the Markdown viewer match sent ones.
    - **Bubble size and contents:** text stops at 480px, Telegram's measure, and a bubble ends at least 64px from the
      timeline's far side (2026-11-23). An audio or voice bubble is no wider than a text bubble at its widest, the
      column for its time included, so a narrow timeline (a thread, or the room beside the right panel) cuts the file's
      name or the waveform short rather than letting the bubble run past its edge (2026-12-17). Reactions sit inside the
      bubble at its bottom, with the time at the end of their last line; messages drawn without a bubble (stickers,
      emotes, maps, pictures without a caption) keep them underneath. Messages of only emoji have no bubble and carry
      the dark time badge of pictures (2026-11-20).
    - **Bubble runs:** other people's avatar sits beside the last bubble of their run, the sender's name on the first;
      your own messages have no avatar. Bubbles of a run meet with 4px corners on the sender's side, and the last one
      has a Telegram tail there.
    - **Your own bubbles** are filled as in Telegram's Day and Night themes: the accent (#2481cc) in light themes and
      #3d6a97 in dark ones, deeper blues in high contrast, with white text and Telegram's 80% white for times and other
      secondary content. Whatever a bubble holds (links, code, quotes, reactions, polls, players) must be re-pointed to
      white or translucent white (`--tl-color-bg-bubble-own*`, `--tl-color-on-bubble-own*`). Only the mark of a message
      that failed to send stays red, ringed in white, so it doesn't look sent.
    - **Bubble status:** bubbles show no read receipts. Your own carry Telegram's checks after the time, one when sent
      and two once someone has read it, and the message menu lists who has under "Seen by N". A pinned message shows the
      room list's tilted pin before its time. Bubbles have no add-reaction button (reactions come from the message
      menu). Group and IRC layouts keep Element's receipts, pinned badge, outlined chips and add-reaction button.
    - **Selected band:** hovering a bubble draws no band. Every layout has one selected band, an accent tint
      (`--tl-color-bg-message-selected`, 2026-11-23), which covers a mention's highlight. It marks the message whose
      right-click menu is open, the one a jump lands on (see [behavior changes](#behavior-changes)) and, in place of a
      focus ring, the one with keyboard focus or chosen to reply to with the composer's keys (2026-11-24). The ring
      stays in forced colors, while a message is edited and in the side panels' lists, which have no band for focus. A
      message being edited in the group and IRC layouts stays gray.
    - **Typing notice:** when it hides, the timeline gives its row back; Element kept that space, which could leave a
      gap above the composer until the timeline reloaded (2026-11-30).
    - **Cards and media:** a captioned picture or video is one bubble, the caption below the media. Files, audio and
      voice messages are bubbles with or without a caption, and so are polls. A poll option is never filled when pointed
      at or pressed, only its radio shows it (2026-11-23).
    - **Timeline pieces:** in bubbles your own reaction chips are the accent with white, other people's an accent tint;
      while three or fewer people reacted, in DMs too, a chip shows their avatars in place of the count. Play buttons,
      poll choices and file icon tiles are in the accent in other people's bubbles and white in your own. Every
      separator (dates, search results, edit history, export) is a gray pill without lines.
    - **Right panel:** the member list has no dividers. Media in the Files card has no download button under it, as the
      message menu saves it. The People pane's search and Invite button and the Threads pane's filter sit in a second
      header under the card's (`mx_BaseCard_controls`, 2026-11-24). Unpin all is a row docked at the Pinned card's
      bottom.
    - **Space panel:** its counters don't grow with the font size, as its tiles don't (2026-11-23); the room list's do.
    - **Empty states** (2026-11-23): one shared view, `EmptyStateView` (shared-components `telement/core`), with a panel
      size for the right panel and the room list and a compact size for popovers. An empty space's home shows "No rooms
      yet", with Add existing room and New room for people who may add rooms.
    - **Headers and viewers:** right panel card header buttons are filled at rest; since 2026-11-24 there is no back or
      close. The room header's call buttons are named by their tooltips alone, which label them through
      `aria-labelledby` ([element-web#35984](https://github.com/element-hq/element-web/pull/35984), 2026-11-23).

### Colors, type and components

Decided 2026-11-17 after a second inventory for what the existing [Radius and spacing](#radius-and-spacing) rules didn't
cover. Review page with the findings: https://claude.ai/artifact/BVZ6pyrzyasmRRAVMFxxB7.

- **Accent:** Telegram blue instead of Compound's green: Telegram for macOS's #2481cc in light themes and #2ea6ff in
  dark ones, step 900 of a 14-step `--tl-accent-*` scale in `telement/tokens.css` that Compound's accent tokens point
  at. Links and Compound's info blue follow it, so the accent is the only blue; success stays green. White text on
  #2481cc is 4.1:1, under the 4.5:1 guideline for small text; kept by choice, as in Telegram, and accepted by the contrast checks of the stories (`.storybook/preview.tsx`) and the end-to-end tests (`element-web-test.ts`). What sits on an accent
  fill (counter digits, the @, checks, radio dots, switch knobs) is white in every theme (`--tl-color-on-accent`); dark
  themes fill with step 800 (#0183d3, 4.05:1), dark high contrast with step 600 (7:1). Compound's dark primary buttons
  keep their light fill and dark text. Status glyphs next to the room name are gray, as they aren't actions
  (2026-11-18). To come: the system accent color in its place where the OS has one (CSS exposes it as `AccentColor`).
- **Accent on gray** (2026-12-17): accent text and links on Telement's gray fills (other people's bubbles, notices,
  hidden media, link previews, inline code, the open thread summary, help on the settings pane, the new notification
  settings' banner, and the hover and pressed fills of rows, text buttons and the pinned message and player banners)
  take the scale's next step in light themes, #1470b5 (`--tl-color-text-accent-on-gray`): 4.7:1 on #f0f2f5, and 4.2:1
  on the darker #e1e6ec (code and hidden media in other people's bubbles, the new notification settings' banner, the
  hover fill of text buttons and the pressed fill of rows), where #2481cc is 3.7:1 and 3.3:1. The darker gray keeps
  #1470b5, the user's pick over #045f9f there alone (5.3:1), which would set those spots a shade darker than the accent
  text around them (2026-12-17). On white the accent stays #2481cc. Dark and high contrast themes keep their accent,
  4.7:1 or more on their own grays. Each gray surface points Compound's accent text and link colors at the token in its
  own CSS; your own bubbles turn it white, and other people's bubbles over a wallpaper, which are white, keep the
  accent.
- **Themes:** Element's custom themes and the legacy-light and legacy-dark themes they were built on are removed
  (2026-12-15): an account that chose one gets the light theme.
- **Letter avatars** are Telegram's: a gradient from its avatar palette with white initials in both themes, as
  Compound's pastel and dark circles had no contrast with hovered rows (1.0:1). An avatar shows its letters until its
  photo loads and keeps them if the photo fails (`Avatar` in shared-components `telement/core`, 2026-11-23). In the
  live location list and your own sharing status, avatars and the live location icon that stands in for one when a
  place is shared keep their 32px, which upstream's `flex: 0 0` squeezed to a 4px dot and an 8px sliver, as Compound's
  avatar and an svg clip; the icon sits as far from the text as an avatar. Letter avatars there keep upstream's purple
  ring, which marks a live sharer as it does around photos (2026-12-17). A photo there fills the ring's inside:
  Compound's 32px photo overran it by 4px and sat 2px off the ring's center.
- **Color roles:** one Compound token per role, light and dark from Compound, named `--tl-color-*` in
  `telement/tokens.css`: one secondary text color (`text-secondary`) for meta, previews, captions, timestamps and
  placeholders; one divider (`separator-primary`); one hover fill; one pressed fill, also for keyboard selection in
  lists; one media overlay. Rows, menu items and tabs hover and press as strongly as the room list, about 1.12:1 and
  1.3:1 on the page, and every control is a step deeper pressed than hovered (2026-11-21). Unread counters and mentions
  look like the room list's everywhere, the jump-to-bottom count included: accent counter, gray when muted, accent @;
  red is left for messages that failed to send (2026-11-21).
- **Type:** Compound's eight sizes only: 12px becomes 13 (11 in badges), 18 becomes 20, 10 becomes 11, bold becomes
  semibold. Settings and their dialogs use 11, 13, 15 and 20, with `strong` at 600 (2026-11-20). Right panel card titles
  are 17px semibold, like the room's name in the room header (2026-11-29). Identifiers (Matrix user and room IDs, room
  addresses, server names, usernames, copyable values and code) are drawn as typed:
  `--tl-font-feature-settings-identifier` turns off Inter's contextual alternates, which draw an "x" between digits as a
  multiplication sign ([element-web#25538](https://github.com/element-hq/element-web/issues/25538), upstream fix
  [element-web#35996](https://github.com/element-hq/element-web/pull/35996)), and keeps kerning and ligatures.
- **Dialogs:** one anatomy. Content, title, body and footer on a 24px edge; a close button on the title's line in every
  dialog; titles 20 semibold, start-aligned except hero cards (security flows, big icon), which center; text primary,
  help and subtitles secondary. Image and video viewers, the search dialog, spinner, maps and dial pad are unchanged.
    - Footer: one shared component, `DialogFooterView` (shared-components `telement/core`, 2026-11-23), with
      Telegram-style flat accent text buttons at the bottom right, Cancel before the action, red for destructive. Hero
      cards, the encryption cards and a confirmation's password step use it too.
    - Widths: 400 confirmations and alerts, 480 forms and any fixed-width dialog nobody sized, 640 lists, 980 tabbed
      settings. Developer tools, a widget's own dialog and the screen sharing picker are 640 (2026-11-23; upstream's 752
      until then).
    - Content scrolling above the footer keeps whole focus rings: it ends 24px above the footer's line, or its scroll
      area reaches a little past the content edge (`dialogScrollArea` in `_common.pcss`, 2026-11-29).
- **Settings** are grouped as in Telegram (`settingsGroupLabel`, `settingsGroupCard` and `settingsGroupHelp` in
  `_common.pcss`): each group's rows sit on a card, under a 13px secondary label and over 13px secondary help, with no
  separators between groups and no lines under headings or profiles. The dialog title is the only large heading: section
  and subsection headings are group labels, a section's subheading is help under its card, and room and space settings
  tabs leave their name to the title ("Studio: General"). The cards sit on a gray pane (in dark themes the page canvas,
  as in Telegram's night theme) and are outlined in high contrast themes. What goes on a card:
    - **One label per group** (2026-11-23): a section's heading is hidden when its first group has its own label, and
      names the group for assistive technologies instead.
    - **Single-choice settings are value rows** (2026-11-23; `ValueRowView` and `SettingsRowList` in shared-components),
      not dropdowns with labels above: the value at the row's end opens Compound's menu. A menu of more than 20 options
      (time zone, language) starts with a search pill. On the hover and pressed fills the value's text darkens to stay
      4.5:1 or more in every theme (`--tl-color-text-secondary-on-hovered`, `--tl-color-text-secondary-on-pressed`).
    - **One-off and destructive buttons are text rows** (`ActionRowView`, 2026-11-23), like Telegram's Log Out: red or
      accent, semibold. A row that opens something is regular weight, in the text color, with a chevron. No settings
      card has a filled or outlined red button (2026-11-29).
    - **A row's own buttons** (Remove, Share, Unban) are text at its end, red when destructive (`settingsRow` and
      `settingsRowActions` in `_common.pcss`, 2026-11-29). Removing an email address, a phone number or a room address
      asks in the 400px dialog, which says what removing it does, rather than "Are you sure?" in its row.
    - **People** are person rows: privileged and muted users with their role as a value menu, applied as soon as it is
      chosen, after the member info's warnings; banned users with who banned them and why on one line (2026-11-29).
    - **The account's profile** is a header like Telegram's settings (`ProfileHeaderView`, 2026-11-29), with a pencil
      that turns the name into a field.
    - **Nothing moves once the server answers:** the Account tab, Appearance's previews and Preferences show what the
      client already has from the first render. Email addresses, phone numbers and the account page load as the client
      starts (`OwnAccount`, 2026-11-24).
    - **The font size** is a slider (2026-11-24). Dragging scales the preview alone; the app takes the size where it is
      let go.
    - A toggle that needs the one above it is indented under it and disabled while that one is off. The room Polls tab
      is gone; the Polls dialog has its filter.
    - **The compact layout's switch** stays, disabled, while the layout isn't Modern. Its hint saying so is in the
      secondary text (5.2:1 on the light card, 4.65:1 on the dark one), not Compound's disabled gray, which is under
      4.5:1 (2026-12-17).
- **Menus:** one menu spec for every floating menu and dropdown (the geometry under
  [Radius and spacing](#radius-and-spacing)) and one dense list spec for autocomplete, receipts and search results. The
  selected option has a check at the row's end, as in Telegram's menus; no menu has radios (2026-11-21). Only submenus
  have chevrons. Destructive items are red with a red hover everywhere, as strong as the gray one: Compound's red 300
  and 400 in light themes, as its lightest red barely shows on white, and a translucent red in dark ones (2026-11-21).
- **Floating surfaces in dark themes:** shadows don't show there, so menus, pickers, the autocomplete, dropdowns and
  dialogs are one gray step lighter than the page, and the fills and separators inside them one step further
  (`floatingSurface` in `_common.pcss`, 2026-11-18). Raised that way, they share the color of other people's bubbles, so
  dark themes also give them a stronger shadow (`--tl-shadow-floating`).
- **Fields:** one field spec (36px, 1px border, 8 radius, floated label) for legacy and Compound fields alike, with one
  invalid and one disabled look. The focus color is the accent, a step deeper in light themes so a focused field's label
  stays 4.5:1. Every search is the filled pill, with a visible focus ring.
- **Switches** are Telegram's, for Compound's switch and the legacy `ToggleSwitch` alike: the off track is filled with
  the separator gray of its surface instead of outlined, and the knob is white with a soft shadow. That gray is under
  3:1 against the page, as in Telegram, so high contrast themes fill the off track with Compound's outline color
  (`--tl-color-bg-switch-off`).
- **Choices in settings:** unselected theme, layout and image size choices take Compound's darker outline gray, 3:1 or
  more against the card. Dark high contrast's deeper accent fill is under 3:1 on the cards, so there a checked radio is
  ringed in the accent's border color (`--tl-color-border-radio-checked`), poll options in bubbles included.
- **Icons:** 16 (menus, inline status, 24px buttons), 20 (composer, buttons with labels, 28px buttons, toasts, tabs,
  badges), 24 (header-class icon buttons including media viewer controls, right panel rows) and 48 (media play), as
  tokens. One icon family: Compound's outline icons in menus, lists, headers and tabs (Solid only for badges, toasts and
  status), no legacy `res/img` icons. Where Compound's glyph is much smaller than its neighbors, its larger variant is
  used (such as `share-ios` for Share). Mark as read keeps Compound's filled envelope, which has no outline variant.
- **Buttons:** filled, outline and plain (each with a destructive variant), inline links, and icon buttons at 24/28/36.
  The 32px icon buttons and the `_sm` kinds are gone, and every button uses Compound's disabled look. Standalone text
  and link buttons have no underline; inline links keep it, in the weight of the sentence around them. Every link that
  leaves the app is an underlined `ExternalLink` with its external icon. Views in shared-components use their own
  `ExternalLink` from `telement/core`, as the app's styles for plain links leave Compound's `Link` alone.
- **Focus** (2026-11-21): one keyboard focus ring for the whole app, Compound's 2px ring in the focus color, 1px outside
  the element, following its corners (`apps/web/res/css/telement/FocusRing.pcss`). It sits in the lowest cascade layer,
  so a component's own ring, or none, wins. Upstream's transparent outlines "for enhanced visibility under contrast
  control" apply only in forced colors, as elsewhere they took the ring's place, and never to a focused element: use
  `forcedColorsOutline` in `_common.pcss`. A focused message is marked by its band instead (see
  [radius and spacing](#radius-and-spacing)). A focused panel separator is drawn in the focus color, as its hover gray
  is under 3:1. A video's poster and a picture, which their bubble or frame clips, draw the ring inside themselves over
  the picture, in the page's focus color even in your own bubbles, with a 1px white line inside it so that it shows on
  any picture; above a caption its top corners follow the bubble's (2026-12-17).
- **The rest:** four shadows (floating, raised, edge, on media), Compound's tooltip only, two toasts on tokens, eleven
  avatar sizes (14, 16, 20, 24, 32, 36, 40, 48, 64, 80, 120), three durations (100ms, 200ms ease-out, 300ms), with the
  jump highlight's 1.5s fade the one exception (2026-11-23).
- **A theme switch is instant** (2026-11-29). `setTheme` turns transitions off until the new theme is in place
  (`telement/theme/suspendTransitions.ts`) and changes Compound's theme class only once the new stylesheet has loaded,
  so both change in one frame.

### Floating toolbar

Decided (2026-11-16): hovering a message shows no toolbar, as in Telegram; the right-click menu has all its actions.
Keyboard focus on a message still shows it, as keyboard users reach the actions that way (macOS keyboards have no
context menu key). For this the message menu gained Retry and Cancel for a message, edit or removal that is sending or
failed, Hide for shown media, Expand and Collapse for quotes, and Reply in thread on a removed message with a thread. A
thread in the thread list opens its own right-click menu with "View in room" and "Copy link to thread". The menu's "Save
as…" covers the toolbar's Download, and since 2026-11-23 the toolbar's own button saves the same way. Upstream's
Playwright specs that hover a message to click its toolbar have to right-click it and choose from the menu instead.

### Emoji artwork

Researched 2026-11-11:

- **Apple's emoji can't be used outside Apple platforms.** App Store Review Guideline 4.5.6: "Apps may use Unicode
  characters that render as Apple emoji in their app and app metadata. Apple emoji may not be used on other platforms or
  embedded directly in your app binary." The macOS license limits its fonts to Apple-branded systems, and Apple offers
  no license for the artwork. Telegram ships Apple-derived images on other platforms without any license notice;
  Telement can't rely on that. On macOS and iOS the system font draws Apple's emoji anyway.
- **Telegram's animated emoji can't be reused either.** Clients download them from Telegram's servers at runtime (they
  are in no GPL repository), Telegram grants no license for them, and their designs follow Apple's.
- **Legitimate sets:** Element already bundles Twemoji (artwork CC-BY 4.0). Others: Google Noto Color Emoji (OFL-1.1 and
  Apache-2.0), Microsoft Fluent Emoji (MIT), OpenMoji (CC BY-SA 4.0).
- **Animated single-emoji messages:** [Noto Animated Emoji](https://googlefonts.github.io/noto-emoji-animation/) is CC
  BY 4.0, with 881 emoji as Lottie, WebP or GIF; Telegram's TGS stickers are gzipped Lottie, so they render the same
  way. Self-host the files instead of loading them from Google. Microsoft's animated Fluent emoji are MIT but ship as
  animated PNGs. Noto animations mixed with Twemoji glyphs would look inconsistent.

### Authenticated key backup (MSC4048)

- Messages decrypted with keys restored from server-side key backup show a gray shield: "The authenticity of this
  encrypted message can't be guaranteed on this device." Every Matrix client does this
  ([element-web#14323](https://github.com/element-hq/element-web/issues/14323)). Entries are encrypted to the backup's
  public key, which needs no secret, so anyone who can write to the backup (the homeserver, or a stolen access token)
  could add a key claiming to be someone's and forge their history. Emoji verification proves who the devices are, not
  who wrote each entry.
- [MSC4048](https://github.com/matrix-org/matrix-spec-proposals/pull/4048) adds a MAC to each entry, keyed from the
  backup secret that only verified devices hold, so restored keys would count as authenticated. It is open and
  unimplemented: matrix-rust-sdk's implementation ([#2659](https://github.com/matrix-org/matrix-rust-sdk/pull/2659)) was
  shelved in 2024.
- Decided (2026-11-17): keep Element's shield and wording for now; implementing MSC4048 is on the backlog. It needs
  forks of matrix-rust-sdk (crypto crate, probably Ruma too) and of `matrix-sdk-crypto-wasm`, built in Telement's
  pipeline, since Element Web's encryption runs in that WebAssembly module. It would only cover keys that Telement
  devices upload after the change; other clients' uploads carry no MAC, and the MSC may still change.

### Analytics and phoning home

Telement is a private Matrix client: no analytics, crash reporting or bug reporting, not even as an option. Bug reports
go to the public issue tracker; security reports are written by hand. Removed on 2026-11-11, and to stay removed:

- **PostHog:** `PosthogAnalytics`, `PosthogTrackers` and every tracking call, the opt-in toast, settings and "learn
  more" dialog, `DecryptionFailureTracker`, and the `posthog-js` and `@matrix-org/analytics-events` packages (including
  the `metricsTrigger` fields on dispatcher actions).
- **Sentry:** `sentry.ts`, the webpack plugin and Desktop's `@sentry/electron`. View models that take `logger` from
  `@sentry/browser` upstream use matrix-js-sdk's.
- **Bug reports and feedback:** rageshake log capture and upload, the bug report and feedback dialogs, the user menu's
  Feedback entry, beta feedback, `/rageshake`, and the "submit debug logs" buttons and links. Also, since 2026-12-17,
  the "submit a bug report" link to Element's GitHub issues under a room that can't be opened, which keeps only the
  sentence naming the error code (`telement|room|inaccessible_errcode`, so other languages show it in English). No link
  takes its place until this file names Telement's own issue tracker.
- **Element Call and timing metrics:** the analytics and log settings passed to Element Call, the rageshake capability (which Element Call still asks for, and `ElementWidgetDriver` refuses without asking the user),
  and the `io.element.performance_metric` events sent into rooms.
- **Config keys:** `posthog`, `analytics_owner`, `sentry`, `bug_report_endpoint_url`, `uisi_autorageshake_app`,
  `feedback` (`existing_issues_url` and `new_issue_url`, which defaulted to Element's GitHub issues; 2026-12-17).

Kept:

- **Desktop's log (2026-12-10):** the main process's log in the app's data folder (`main.log` and the one before it,
  5 MB each at most), for attaching to an issue by hand, without the code that reads it into a report.
- The Security tab's "Sessions" toggle, which records the client's name, version and URL in the user's own account data,
  always shows under Privacy.

Still contacting Element by design, to revisit: the identity server and integration manager (Scalar) defaults, and the
Jitsi default `meet.element.io`.

## Open questions

Answered on 2026-11-16 (see the decision log):

- Typing in one-to-one chats keeps Element's "Alice is typing …".
- Narrow media in bubbles keeps the plain fill.
- The map in reply quotes has no attribution. Telement didn't change it, so it is an upstream bug for the list of
  [upstream pull requests](#upstream-pull-requests), and Telement doesn't fix it.
- The identity server, integration manager and Jitsi keep Element's services as defaults for now (see
  [analytics and phoning home](#analytics-and-phoning-home)).

Deferred work:

- [Authenticated key backup (MSC4048)](#authenticated-key-backup-msc4048), so history restored from key backup stops
  showing the authenticity warning.
- The shared-components story baselines: stories of upstream views Telement restyled still have upstream's baselines,
  and new stories have none. Regenerate them in Docker in one batch and look at each before committing. The Playwright
  baselines were regenerated and reviewed on 2026-12-16.
- An Element bug Telement has too, fixed in matrix-js-sdk by a pull request still to be filed: after a restart a room
  can show the activity dot when a thread reply was deleted while the user was in the room. The sync cache keeps the
  deleted reply unredacted with its thread relation, so on restart the reply and its redaction go back to the thread and
  drop out of the room, and the main read receipt on the redaction stops counting. The end-to-end test "A thread with a
  redacted unread is still read after restart" fails on Telement until a matrix-js-sdk release has the fix.
- File bubbles in a narrow timeline: since audio and voice bubbles stop at a text bubble's width (2026-12-17), file
  bubbles can be wider than them. A file bubble keeps Telegram's 268px minimum unless its cap is less, and its cap is a
  text bubble's widest content plus the card's inset and the time's column (shared-components'
  `EventTileView.module.css`). So someone else's file bubble with a long name ends 34px past their text and audio
  bubbles, and your own file bubble runs past the end of a timeline narrower than 317px: by 7px at 310px and by 25px at
  280px. Decide how wide a file bubble may be, then fit it to the timeline as audio was.

## Decision log

| Date       | Decision                                                                                                                                    | Details                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 2026-11-10 | `main` follows upstream release tags through signed merge commits.                                                                          | [Remotes and branches](#remotes-and-branches)                                        |
| 2026-11-10 | Node and pnpm stay; the toolchain has no Bun.                                                                                               | [Bun](#bun)                                                                          |
| 2026-11-10 | Matrogram is a source of ideas, not code.                                                                                                   | [Matrogram review](#matrogram-review)                                                |
| 2026-11-10 | Upstream's GitHub workflows are disabled.                                                                                                   | [CI](#ci)                                                                            |
| 2026-11-10 | Keep all Element features; change one only when it conflicts with Telement's.                                                               | [Telement](#telement)                                                                |
| 2026-11-10 | Element's version numbers; release tags are `telement-vX.Y.Z`.                                                                              | [Versions and release tags](#versions-and-release-tags)                              |
| 2026-11-10 | Desktop app ID is `dev.hloth.telement`.                                                                                                     | [Desktop](#desktop)                                                                  |
| 2026-11-10 | Telegram Web A wallpapers may be used under GPL-3.0 with a notice.                                                                          | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-11-11 | Stickers sync natively through spec image packs in a hidden pack room.                                                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-11 | Desktop keeps matrix.org, `vector.im` and Scalar; drops Element's updates, crash reports, analytics, maps key and policy links.             | [Desktop](#desktop)                                                                  |
| 2026-11-11 | OAuth client URI is `https://telement.hloth.dev`.                                                                                           | [OAuth login](#oauth-login)                                                          |
| 2026-11-11 | Installer publisher is Viktor Shchelochkov; macOS builds are signed and notarized under his Developer ID.                                   | [Building](#building)                                                                |
| 2026-11-11 | The app icon is the white "T" on a blue gradient.                                                                                           | [Icons](#icons)                                                                      |
| 2026-11-11 | The name stays Telement, though Element's trademark policy discourages names incorporating its marks.                                       | [Element trademarks](#element-trademarks)                                            |
| 2026-11-11 | Telement's own files: author as holder, package licenses without Element's commercial option.                                               | [Commits, tags and upstream contributions](#commits-tags-and-upstream-contributions) |
| 2026-11-11 | Video notes send MSC4546's flag, and only MSC4546 flags render as circles.                                                                  | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-11-11 | GIF search is always on.                                                                                                                    | [GIFs](#gifs)                                                                        |
| 2026-11-11 | Telegram composer layout with a click-to-open drawer; all encryption indicators are in the room header.                                     | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-11 | Unused upstream code is deleted, not isolated; Telement's choices are hardcoded.                                                            | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-11 | Room list previews always on, no sections; GIFs autoplay; bubbles by default.                                                               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | The settings button opens Settings directly, without the quick settings popup.                                                              | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | No Apple emoji and no Telegram animated emoji; Noto Animated Emoji is the candidate.                                                        | [Emoji artwork](#emoji-artwork)                                                      |
| 2026-11-11 | No analytics, crash reporting or bug reporting, not even as an option.                                                                      | [Analytics and phoning home](#analytics-and-phoning-home)                            |
| 2026-11-11 | Branding says Telement; help stays with Element; mobile users are pointed to Element X or any Matrix client.                                | [Branding](#branding)                                                                |
| 2026-11-11 | Favourites become pinned chats at the top of the list, ordered by the active sort.                                                          | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | Timestamps always show; right-click anywhere on a message opens its menu.                                                                   | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | Arrow cursor on controls, hand only on message links, I-beam on text.                                                                       | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | The Security tab's Sessions toggle stays visible.                                                                                           | [Analytics and phoning home](#analytics-and-phoning-home)                            |
| 2026-11-12 | Regular videos open in a full-window viewer and never play inline.                                                                          | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Every file has "Save as…", with the system save dialog where available.                                                                     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | No Pinned filter; menus say Pin and Unpin.                                                                                                  | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Pickers don't focus their search on open.                                                                                                   | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-12 | Fixed radii for leaf elements, concentric ones without a cap for containers, 36px controls.                                                 | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Button pill kinds take Compound's md geometry; text buttons lose the underline; tooltips have no arrow.                                     | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Muted chats show a gray unread count; notification options move from the hover bell to a submenu.                                           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Mentions in muted chats follow Element's push rules, evaluated without the room's mute rule.                                                | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | The reply preview reads "Reply to <name>", without an arrow.                                                                                | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Export and Import room keys put Cancel before the primary button, like other dialogs.                                                       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | In bubbles, hovering draws no band and your own avatar is hidden.                                                                           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Date separators are a Telegram-style pill without lines; quote lines are pills too.                                                         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Cards round to 12 in bubbles and 8 in the modern and IRC layouts.                                                                           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Files, audio and voice messages are bubbles, with or without a caption.                                                                     | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Room list rows follow Telegram's, with an accent plate when selected.                                                                       | [Behavior changes](#behavior-changes)                                                |
| 2026-11-13 | Polls are drawn in bubbles; every timeline separator is the date pill.                                                                      | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Every right panel card uses one 12px content edge; legacy dropdowns match the text fields.                                                  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Kept: 24px reaction chips, 20px legacy call icons, radius 4 for URL previews in bubbles, 76px space home tiles, 58px recently viewed tiles. | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Room list badges sit on the bottom line and grow with the font; filter chips are 28px.                                                      | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Reaction emoji, the date chevron and the keyboard hint's arrows are centered by their painted pixels.                                       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Legacy 1:1 call cards in bubbles are stacked.                                                                                               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Small layout fixes go upstream; the maintainer opens the pull requests.                                                                     | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-16 | Upstream bugs Telement didn't cause are fixed upstream, not in Telement (the map in reply quotes).                                          | [Open questions](#open-questions)                                                    |
| 2026-11-16 | Element's identity server, integration manager and Jitsi stay the defaults for now.                                                         | [Open questions](#open-questions)                                                    |
| 2026-11-16 | One-to-one chats keep Element's typing text; narrow media keeps the plain fill.                                                             | [Open questions](#open-questions)                                                    |
| 2026-11-16 | The search dialog's bell moves into "…"; the video viewer gets the image viewer's "…" menu.                                                 | [Open questions](#open-questions)                                                    |
| 2026-11-16 | Room list read checks: ✓✓ once any other member has read your last message.                                                                 | [Open questions](#open-questions)                                                    |
| 2026-11-16 | Hovering shows no toolbar, keyboard focus still does; its actions are in the right-click menu.                                              | [Floating toolbar](#floating-toolbar)                                                |
| 2026-11-16 | GIFs come from GIPHY with the maintainer's key, up to R, uploaded to the homeserver when sent, without pingbacks.                           | [GIFs](#gifs)                                                                        |
| 2026-11-16 | Upstream pull requests fix one problem each, linked to one issue, from `fix/<name>` branches in a clean clone.                              | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-17 | On macOS an unreadable keychain item leads to Quit or "Clear data and restart", which deletes it.                                           | [Keychain on macOS](#keychain-on-macos)                                              |
| 2026-11-17 | Keep the backup authenticity shield; implementing MSC4048 is on the backlog.                                                                | [Authenticated key backup](#authenticated-key-backup-msc4048)                        |
| 2026-11-17 | Accent is Telegram blue, overridable by the system accent (to come); custom themes are removed.                                             | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-17 | One token per color role, Compound's type scale only, one spec each for menus, fields and dialogs, icons 16/20/24.                          | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-17 | Menu rows are 32px: 40px was too spacey.                                                                                                    | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-18 | White text stays on the light accent #2481cc at 4.1:1; dark themes select in #3d6a97; letter avatars use Telegram's gradients.              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-18 | In bubbles, reactions sit in the bubble before the time; emoji-only messages lose the bubble.                                               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-18 | Bubble runs have joined corners, a Telegram tail and the avatar beside the last bubble.                                                     | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-18 | Composer says "Write a message…", with a microphone while empty; the message menu has quick reactions and Copy text.                        | [Behavior changes](#behavior-changes)                                                |
| 2026-11-18 | Dark menus and dialogs are one gray step above the page; the accent is the only blue.                                                       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Your own bubbles are in the accent (#2481cc light, #3d6a97 dark) with white content.                                                        | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Read checks in your own bubbles and "Seen by N" in the message menu replace bubble receipts.                                                | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | A pin before the time replaces the pinned pill; no add-reaction button in bubbles.                                                          | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Menus mark the chosen option with a trailing check; quick reactions are a capsule above the menu.                                           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Accent for voice, poll and file controls, open controls, selected settings cards and standalone text buttons.                               | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Settings are grouped as in Telegram: cards on a gray pane, no separators; room settings are "Room: Tab".                                    | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | English sentence case comes from an overrides file loaded at startup, never from edits to `en_EN.json`.                                     | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-19 | Telegram switches, filled gray when off; Sidebar's spaces are toggles, Show all rooms only there.                                           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Right panel card header buttons are filled at rest; no dividers in the member list, no title in the space menu.                             | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Inline links keep the underline; links leaving the app show the external icon; identifiers drop Inter's alternates.                         | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Explore rooms hides raw room IDs.                                                                                                           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-20 | Agents draft upstream issues and pull request texts, which the maintainer rewrites; accessibility-only fixes go up on their own.            | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-20 | Telement commits that carry an upstream fix name its pull request in a body line, `See https://github.com/element-hq/element-web/pull/N`.   | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-21 | The text of controls can't be selected; message text, links and fields can.                                                                 | [Behavior changes](#behavior-changes)                                                |
| 2026-11-21 | Tab follows what is drawn, closes legacy menus and leaves an empty composer.                                                                | [Behavior changes](#behavior-changes)                                                |
| 2026-11-21 | Large emoji are their message's whole box.                                                                                                  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-21 | Cards inside settings cards round to 4 (bordered boxes 8 since 2026-11-23).                                                                 | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-21 | Your own failed message keeps a red mark ringed in white.                                                                                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-21 | Dialogs default to 480px, confirmations 400, lists 640.                                                                                     | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Destructive confirmations act in red; password steps get the dialog footer.                                                                 | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Settings use 11/13/15/20 type; space settings match rooms'.                                                                                 | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | In dark high contrast a checked radio is ringed in the accent's border color.                                                               | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Mention badges are in the accent, red only for messages that failed to send; no menu has radios.                                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Every control's pressed fill is a step past its hover; rows and menu items hover as strongly as the room list.                              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | One app-wide focus ring under every stylesheet; menu items ring only while the keyboard is in use.                                          | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Settings keep Element's tab names in a new order; room settings drop the Polls tab.                                                         | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Single-choice settings are value rows, one-off and destructive buttons text rows, privileged users person rows.                             | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | User settings have a search pill, a round button in narrow windows; Notifications lists the rooms with their own setting.                   | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Radios share one label gap everywhere; dependent notification toggles are indented.                                                         | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | One shared dialog footer, `DialogFooterView`, also for the encryption cards, Unpin all and Share.                                           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Developer tools, widget dialogs and the screen sharing picker are 640px wide, Unpin all 400px.                                              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | English overrides may change wording and punctuation and record upstream's text, so its changes get flagged.                                | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-23 | The pointer moves the selection in the search and Forward dialogs; report dialogs share one form.                                           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Room list: "Updating…" in place of its title, toasts above the first row, "Clear filters" in empty filters, typing searches.                | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Chats and spaces open as the mouse button goes down; letters show until an avatar's photo loads.                                            | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | One shared empty state; an empty space home offers Add existing room and New room.                                                          | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Bubble text stops at 480px, bubbles 64px from the far side; code blocks get a header line.                                                  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Reactors' avatars show in bubbles, in DMs too; the open thread's summary looks selected.                                                    | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | A floating date while scrolling; an unread mentions button replaces the top unread bar; jump to bottom first returns to a jump's start.     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Keyboard focus, right-click and jumps share one accent tint, but your own bubble keeps its plain blue under the keyboard's band.            | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Search steps through a room's results in the timeline; double-clicking beside a message's text replies; typing in a picker searches.        | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | A download ring over media, no download buttons under it; the failed-send mark opens Resend and Delete.                                     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | The jump-to-bottom count is the room list's accent counter, gray only in muted rooms.                                                       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Right panel destructive rows hover in the menus' red; call buttons are named by their tooltips.                                             | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Ctrl+Up/Down (Cmd on macOS) picks the message to reply to while the room's composer is empty or already picking one, not in threads.        | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | The poll history dialog filters with the room list's chips; value row menus of more than 20 options start with a search pill.               | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | A settings row's secondary text darkens on its pressed fill, to at least 4.5:1 in every theme.                                              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | A settings row's secondary text also darkens on its hover and focus fill in the dark theme.                                                 | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | A focused window draws no unread line for messages arriving at its bottom; receipts still wait for input.                                   | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | A code block offers Expand only when its collapsed height hides lines; space badges keep their whole ring.                                  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | The overrides file is `overrides.en.json`: webpack loads an `englishOverrides.json` in place of the module of that name.                    | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-24 | The release is AGPL-3.0-only: the GPL option of some files isn't available for the whole app.                                               | [Desktop](#what-makes-it-telement)                                                   |
| 2026-11-24 | Offline people show no dot or notch anywhere, as in Telegram.                                                                               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | The right panel shows Room info, Threads or People, toggled by its header button; no back or close buttons.                                 | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | A room's messages are searched from a header button, not from room info.                                                                    | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | The People pane's search and Invite and the Threads pane's filter sit in a second header.                                                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | Create a space is a popover beside its button that dims nothing.                                                                            | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Signing out of this device is called Sign out; devices are called microphone, speaker and camera everywhere.                                | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Notification columns are Off, Silent and On (On has the sound).                                                                             | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Voice & video is grouped by microphone, speaker, camera and calls.                                                                          | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | A setting found by search flashes an accent tint, as the gray hover fill is the settings pane's color.                                      | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Account, room and space profiles put the photo at the start; addresses are rows.                                                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | The font size is a slider that applies the size it is let go at.                                                                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | Theme pills, layout cards and image size cards are clickable all over.                                                                      | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | Settings show what the app already has from the first render.                                                                               | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | A focused message is marked by its band, without a ring; a reply quote's author and the member list's names are no Tab stops.               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | Informational rows are centered on their text in every layout; Unpin all is a docked row.                                                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | The search dialog's recently viewed rooms scroll sideways.                                                                                  | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Clearing a search field with the pointer lets go of the focus.                                                                              | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Notices of what the apps bundle are generated and shipped; the build ends if any lacks a license text.                                      | [Desktop](#what-makes-it-telement)                                                   |
| 2026-11-24 | Rust crates that offer Apache-2.0 among other licenses are used under it.                                                                   | [Desktop](#what-makes-it-telement)                                                   |
| 2026-11-24 | Stylesheets and scripts are built in ASCII, which reads the same in any encoding.                                                           | [Building](#building)                                                                |
| 2026-11-26 | The message search bar has its own close button, apart from the field's clear button.                                                       | [Behavior changes](#behavior-changes)                                                |
| 2026-11-26 | Space info in both of a space's menus opens the space's own room info beside its home.                                                      | [Behavior changes](#behavior-changes)                                                |
| 2026-11-26 | Removing an email address or phone number asks in a confirmation dialog.                                                                    | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-27 | PDF and Markdown files open in a full-window viewer like pictures'; the right pane has no document page.                                    | [Behavior changes](#behavior-changes)                                                |
| 2026-11-29 | The document viewer opens focused on its first control; clicking plain text in a viewer keeps its keys working.                             | [Behavior changes](#behavior-changes)                                                |
| 2026-11-29 | Desktop ships only the current web build, without source maps; a Mac app keeps only its own architecture's seshat build; the DMG is LZFSE.  | [Building](#building)                                                                |
| 2026-11-29 | Content that scrolls above a dialog's footer keeps whole focus rings.                                                                       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | The composer keeps its height while a voice message is recorded, played back and sent.                                                      | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-29 | A theme switch is instant: nothing transitions.                                                                                             | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Banned users are person rows with who banned them and why; the Advanced tab is one information card.                                        | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | No settings card has a filled or outlined red button: those are red rows or red text.                                                       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Removing a room's address asks in a confirmation dialog, not in its row.                                                                    | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | The account's settings open with a header like Telegram's, with a pencil that edits the name.                                               | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Right pane titles are the size of the room's name in the room header.                                                                       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-29 | Windows packages are built on a Mac, unsigned; an app for another platform than the building system's has no pkcs11js.                      | [Building](#building)                                                                |
| 2026-11-29 | Windows installers use electron-builder's NSIS 3.12 toolset (1.2.1), whose makensis runs natively on Apple silicon.                         | [Building](#building)                                                                |
| 2026-11-29 | Element's integration-manager sticker picker is deleted.                                                                                    | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The sticker pack room is always named in English, has no avatar, is low priority, and its encryption is left to the server.                 | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Adding a sticker pack copies it into the user's pack room; its owner's later edits don't reach the copy.                                    | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Removing a copied pack or one another client enabled asks nothing; deleting a pack you made asks first; there is no archive.                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The legacy personal sticker pack is offered once as a copy, then hidden; its account data stays.                                            | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The composer drawer always has its Stickers tab and reopens on the tab used last.                                                           | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-29 | The Stickers tab's strip: Favorites, Recent, this room's packs and yours, then "+" to create one.                                           | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | In an encrypted room the Stickers tab says once per account that stickers aren't end-to-end encrypted.                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Animated stickers loop; with looping off they play while hovered; with reduced motion they stay still.                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The sticker pack preview is Telegram's sheet, with no count.                                                                                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | A sticker whose pack Telement can't read shows alone, with Add to favorites.                                                                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Stickers in chats take Telegram's 208px box and keep a reply's quote; clicking one opens its pack's preview.                                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The chat list shows a sticker as its emoji and "Sticker", rather than its text.                                                             | [Behavior changes](#behavior-changes)                                                |
| 2026-11-30 | The sticker pack editor is a dialog of tiles; a sticker has 20 emoji at most, the first shown on its tile.                                  | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack editor saves once, onto the pack as another device may have left it; closing it with changes asks first.                           | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack editor's Done stays disabled until every sticker has an emoji.                                                                     | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack's icon opens a menu: Change icon, and Use first sticker, which drops a custom icon.                                                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Settings has a Stickers tab after Appearance, where packs are reordered; the order is MSC4377's, in both account data lists.                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | A message of emoji alone gets stickers suggested unless one switch is off; there is no My packs or All packs choice.                        | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | No suggested sticker is preselected: Enter sends the emoji as text until an arrow key picks one.                                            | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Group rooms' settings, not DMs', have a Stickers tab, edited by Moderators by default; others can add a copy.                               | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Roles & permissions has one Change sticker packs row, which sets the level of both pack event names at once.                                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | A sticker sent from a pack's preview replies to the message the chat's composer is replying to.                                             | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Sticker toasts stay Element's, the drawer closes after sending, and a pack copied from a room shows once, as the user's copy.               | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack preview notes that adding saves a copy; a sticker bridged from Telegram keeps the link to its pack.                                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | An × on the Stickers tab's Recent header clears the recent stickers on every device.                                                        | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The GIPHY key stays out of git: Desktop builds add it from an ignored `config.local.json` or `TELEMENT_GIPHY_API_KEY`.                      | [GIFs](#gifs)                                                                        |
| 2026-11-30 | The GIFs tab has Telegram's three columns; its strip has the user's GIFs, Trending and eight emoji searches.                                | [GIFs](#gifs)                                                                        |
| 2026-11-30 | No GIPHY logo: GIPHY is named only in the GIFs tab's empty and error states and its privacy line.                                           | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Once per account, a line says GIFs come from GIPHY, which sees what the user searches for and their IP address.                             | [GIFs](#gifs)                                                                        |
| 2026-11-30 | A click on a GIF sends it at once and closes the drawer; threads have the tab, keyless builds don't.                                        | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Only the user's own GIFs have a menu in the tab, with Remove from GIFs.                                                                     | [GIFs](#gifs)                                                                        |
| 2026-11-30 | "Preparing GIF…" shows in the upload bar while a GIF downloads; its × stops the download.                                                   | [GIFs](#gifs)                                                                        |
| 2026-11-30 | The user's GIFs sync in account data as homeserver copies; sent GIFs go first; chats' GIFs have Save GIF.                                   | [GIFs](#gifs)                                                                        |
| 2026-11-30 | A GIF is sent as GIPHY's original image/gif, body "GIF", without `fi.mau.gif`.                                                              | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Under reduced motion GIFs show first frames and play in chats while hovered; the switches it disables say why.                              | [GIFs](#gifs)                                                                        |
| 2026-12-01 | No focus ring on the timeline or any other scroll area after a click and a key press.                                                       | [Behavior changes](#behavior-changes)                                                |
| 2026-12-01 | Telegram packs are imported from the telegram-stickers-zip bot's zip; the bot never converts media.                                         | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-01 | Zip import is a Settings › Stickers row; the editor reviews the set; one imported before offers Update or Import as new.                    | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-01 | Imported packs record a random import ID and their part; Update writes over the latest import and deletes only its leftover parts.          | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Video stickers stay WebM, sent as `m.sticker` with a WebP still as thumbnail; other apps show a file or a broken image.                     | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Animated TGS stickers become VP9 WebM with alpha in Telement, 512px at 30 fps.                                                              | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Video and voice messages record while the button is held; a click, arrow keys on it or Ctrl+Alt+V (Cmd+Option+V on macOS) switch the two.   | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Dragging left cancels a recording, dragging up locks it; letting go too early says "Hold longer to record".                                 | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A locked video has no preview, as in Telegram for macOS; a locked voice message's Stop shows it for review.                                 | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | At 60 seconds a video message stops and waits for Send or a discard; nothing is sent by itself.                                             | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | The camera shows as a circle over the chat; only the preview is mirrored.                                                                   | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages are 512px H.264 at up to 1 Mbit/s with AAC (Opus on Linux), in an MP4 rewritten flat; no WebM.                               | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A refused camera says how to allow it, with Open System Settings on macOS.                                                                  | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A video message being sent shows in the chat at once, with a cross that stops it.                                                           | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages are 280px in every layout (150px in the pinned messages card) and loop silently.                                             | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A clicked video message plays with sound and grows; scrolled away it floats as a circle.                                                    | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | After a voice or video message ends, the next one plays; there is no unplayed mark.                                                         | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Telement says "Video message"; the body sent is "Video message.mp4", the file name other apps show.                                         | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Chat wallpaper: Blue, Meadow, Lavender, Peach, Pattern only or None in Settings › Appearance; None until chosen, kept per device.           | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | The pattern stays still while messages scroll; the gradient moves one step when you send a message, except with reduced motion.             | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | On a colored wallpaper dates, informational rows, the typing notice and times sit on frosted pills, opaque with Reduce transparency.        | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Wallpapers go behind the room, search results and thread panel, in the bubble layout only; none in high contrast or forced colors.          | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Telegram Web A's `pattern.svg` ships unmodified under GPL-3.0-or-later with a `NOTICE.md` and a desktop notices entry.                      | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Voice and video messages share one playback speed, kept per device.                                                                         | [Behavior changes](#behavior-changes)                                                |
| 2026-12-02 | Voice messages and audio files play through an audio element, which keeps their pitch at any speed.                                         | [Behavior changes](#behavior-changes)                                                |
| 2026-12-06 | Every view of a voice message shares its playback, so replying, quoting or opening its thread keeps it playing.                             | [Behavior changes](#behavior-changes)                                                |
| 2026-12-07 | Releases are numbered on Element's version from 1 (1.12.37-1): the updaters rank a bare 1.12.37 above 1.12.37-2.                            | [Versions and release tags](#versions-and-release-tags)                              |
| 2026-12-07 | Desktop updates from the latest Forgejo release: Squirrel.Mac on macOS, electron-updater on Windows, apt for the deb.                       | [Updates](#updates)                                                                  |
| 2026-12-07 | Desktop compresses pictures and GIFs in a native Rust helper before sending them; the original goes when it is smaller.                     | [Media helper](#media-helper)                                                        |
| 2026-12-07 | The upload dialog has a ticked "Compress images", its last choice kept per device.                                                          | [Media helper](#media-helper)                                                        |
| 2026-12-07 | Saved GIFs and sticker sets import from the user's own Telegram account, signed in in memory; no bot zip for GIFs.                          | [GIFs](#gifs)                                                                        |
| 2026-12-07 | Sets from the Telegram account import go in at once as new packs, without the pack editor.                                                  | [GIFs](#gifs)                                                                        |
| 2026-12-10 | 1.12.37-1 goes out on Element's release candidate `v1.12.37-rc.1` instead of waiting for the final 1.12.37.                                 | [Remotes and branches](#remotes-and-branches)                                        |
| 2026-12-10 | The offline device is in Settings › Encryption, where Element moved it, and no longer in the Devices tab.                                   | [Upstream merge log](#upstream-merge-log)                                            |
| 2026-12-11 | The Windows app comes with Microsoft's `VCRUNTIME140.dll`, so that search in encrypted rooms works on a clean Windows.                      | [Building](#building)                                                                |
| 2026-12-11 | Video messages hold only the circle people see: what the camera sees around it never reaches a file.                                        | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-11 | The camera and microphone are asked for before recording, which then starts at the next press.                                              | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-11 | While a video message records, the chat behind the camera is dimmed.                                                                        | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-11 | Favorite stickers import from Telegram too: of a set's pack where there is one, else on their own.                                          | [GIFs](#gifs)                                                                        |
| 2026-12-11 | 1.12.37-1's tag, pushed but never published, moves to the release with these changes instead of a 1.12.37-2.                                | [Versions and release tags](#versions-and-release-tags)                              |
| 2026-12-11 | Next version: a top panel player, search shortcuts per room and for all rooms, a search field, sticker pack sharing.                        | [Next version](#next-version)                                                        |
| 2026-12-12 | Desktop installs only releases signed with Telement's minisign key, found through Forgejo's API.                                            | [Updates](#updates)                                                                  |
| 2026-12-12 | A Forgejo workflow puts each published release's deb in apt, after checking its signed checksum.                                            | [Updates](#updates)                                                                  |
| 2026-12-12 | The message search bar searches only its room; the chat list's search field finds messages of all chats.                                    | [Behavior changes](#behavior-changes)                                                |
| 2026-12-12 | A round video note is known by its flag and shown by its video mimetype, whatever its body names.                                           | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-13 | Sticker packs can be shared from their own public room; others add them from a snapshot without joining it.                                 | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-13 | The emoji, stickers and GIFs drawer can be docked as a side pane that stays open.                                                           | [One drawer](#one-emoji--stickers--gif-drawer-and-the-composer)                      |
| 2026-12-14 | All the fork's commits were reviewed: one tidy commit and 41 bug fixes.                                                                     | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-12-15 | Element's custom themes and the legacy light and dark themes are deleted; an account that chose one gets the light theme.                   | [Colors, type and components](#colors-type-and-components)                           |
| 2026-12-15 | The pack editor doesn't save an existing pack without stickers; it is deleted instead.                                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-17 | Accent text on gray fills is a step deeper in light themes, #1470b5 (4.7:1 on #f0f2f5); on white it stays #2481cc.                          | [Colors, type and components](#colors-type-and-components)                           |
| 2026-12-17 | The compact layout's switch stays, disabled, with its hint in the secondary text (5.2:1 light, 4.65:1 dark), not Compound's disabled gray.  | [Colors, type and components](#colors-type-and-components)                           |
| 2026-12-17 | Accent text on the darker gray #e1e6ec stays #1470b5 (4.2:1 there), as on #f0f2f5, rather than #045f9f there alone.                         | [Colors, type and components](#colors-type-and-components)                           |
| 2026-12-17 | A video's poster and a picture ring keyboard focus inside themselves, in the page's focus color with a white line inside.                   | [Colors, type and components](#colors-type-and-components)                           |
| 2026-12-17 | The floating video message's × sits 28px in from its corner, so the circle cuts neither it nor its focus ring.                              | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-17 | An audio or voice bubble is no wider than a text bubble, its time column included, so it stays inside a narrow timeline.                    | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-12-17 | The live location list and your own sharing status draw avatars at 32px; letter avatars there keep upstream's purple ring.                  | [Colors, type and components](#colors-type-and-components)                           |
| 2026-12-18 | The repository moved to `telement/telement-desktop`; Caddy forwards `valegram/telement`, `hloth/telement` stays free.                       | [Remotes and branches](#remotes-and-branches)                                        |
| 2026-12-18 | Releases after 1.12.37-1 go to the telement organization's apt repository; valegram's is deleted.                                           | [Updates](#updates)                                                                  |

## Upstream merge log

| Date       | Upstream        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-10 | `v1.12.33`      | Fork point: `main` created from the tag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-11-26 | `v1.12.34`      | 41 conflicts. Stays deleted: PostHog, the decryption failure tracker, room list sections, `RoomPickerView`, `SectionCreationView`, the new toast tracking call, MatrixChat's analytics watcher. Drop `metricsTrigger` and `alwaysShowTimestamps` from new upstream code. The persisted room list filter (#35420) ignores a stored filter Telement lacks, such as Element's favourites. `EventTile` skips upstream's caption timestamp fix (#35644), as a captioned picture or video stays a media line for the one-bubble layout. Upstream dialogs (#35401, #35474) take the shared dialog footer. Upstream's new `require-test-teardown` lint rule covers Telement's tests too.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-11-26 | `v1.12.35`      | No conflicts. Upstream's fallback to the synchronous safeStorage API on Linux (#35804) is separate from Telement's macOS keychain check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-11-26 | `v1.12.36`      | 44 conflicts. Stays deleted: PostHog and Sentry, which upstream now loads lazily, `posthog-js`, the search dialog's metrics, the Introducing Sections screenshot. The sign out dialog's Check recovery key (#35404) and the recovery key dialog's confirmation (#35553) take the shared dialog footer. The knocked room fix (#35791) refreshes the flat list's room ids. Keep Telement's encryption badge, not upstream's loading one (#35708). New upstream e2e tests must not set the removed message preview setting. Our #35834, #35852 and #35853 are in this release; Telement keeps its own rules for all three, as its layouts differ.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-12-10 | `v1.12.37-rc.1` | 144 conflicts in 219 commits; the first release candidate merged. Stays deleted: room list sections and their release announcement, the composer's location and emoji buttons, rageshake with its new worker and Desktop log collection, the analytics toast, PostHog's calls. The room list store is a prop now that its singleton is gone (#34089). Compound 10.8's menu items always end with a hidden chevron and make icons 24px, so Telement's menu rules reset the size and color and must not look for an item's last `svg`. The upload dialog's `onFinished` takes both upstream's metadata option (#35639) and Compress images. The widget permission dialog (#36147) and the recovery key's confirmation (#35931) take the shared dialog footer. Telement's attach button must also send a location as the reply (#36156). The offline device moved to the Encryption tab. Dropped on our side: what 15 of our own pull requests now bring. Electron is now 45. `matrix-sdk-crypto-wasm` 19.1.0 and Element Call 0.30.1 needed new third-party notices; Element Call's background blur is now in the web app's own bundle too. |
