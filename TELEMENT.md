# Telement

Telement is a fork of [Element Web and Element Desktop](https://github.com/element-hq/element-web) restyled after
Telegram's UX and UI. The reference clients are Telegram for macOS, Android and iOS, with Telegram Desktop
(Windows/Linux) and Telegram Web where they fit better.

Telement adds features and UX changes on top of Element without rewriting it, so upstream releases keep merging in.
Most rules below keep that merge cheap.

Telement keeps every Element feature. It changes, hides or removes one only when it conflicts with something Telement
builds, and records each case in the [decision log](#decision-log).

This file covers what is specific to the fork: workflow, decisions and upstream merge notes. Upstream documentation
([README.md](./README.md), [CONTRIBUTING.md](./CONTRIBUTING.md), [code_style.md](./code_style.md),
[developer_guide.md](./developer_guide.md), [docs/](./docs)) applies unless this file says otherwise.

## Remotes and branches

| Name             | What                                                                             |
| ---------------- | -------------------------------------------------------------------------------- |
| `origin`         | The Telement repository (Forgejo).                                               |
| `upstream`       | [element-hq/element-web](https://github.com/element-hq/element-web). Fetch only. |
| `main`           | Default branch: the latest merged upstream release plus all Telement work.       |
| `feature/<name>` | Work in progress, branched off `main`.                                           |

- `main` takes upstream **release tags** (`vX.Y.Z`) through signed merge commits, never upstream `develop`. A release
  candidate (`vX.Y.Z-rc.N`) goes in only when a Telement release shouldn't wait for the final one, as with 1.12.37-1
  (2026-12-10). Release tags form one line, so the final release later merges as the small difference from it.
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
- Two weeks of upstream is roughly 80–125 merged PRs touching about 500 files, mostly under `apps/web/src`: a
  manageable merge.
- Release tags form one line (`v1.12.33` → `v1.12.34-rc.0` → … → `v1.12.34`), so each merge brings exactly one
  release's changes.

### Why merge and not rebase

- Upstream churns the same UI code Telement changes: the room list, timeline and composer are all moving to MVVM. A
  rebase makes every Telement commit that touches a changed file conflict on its own at every sync, so the work grows
  with the number of Telement commits. A merge resolves each conflict once.
- Published history never changes: no force-pushes, Forgejo pull requests and release tags stay valid, and commits keep
  their original signatures.
- Telement's changes stay easy to list with the commands above.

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
    - English overrides: run `pnpm vitest run apps/web/src/telement/i18n/englishOverrides.test.ts`. Review each
      override whose upstream English changed: record the new text as its `upstream`, or drop it. Add new overrides to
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
- Commit messages are one line, plus any `See …` lines naming upstream pull requests (see
  [upstream pull requests](#upstream-pull-requests)). Keep history linear; fold a fix into the commit it fixes unless
  that commit is already pushed.
- Sign every commit and tag with an explicit key: `git commit -S<key-id>`, `git tag -s -u <key-id>`.
- New files need a copyright header with your own name as the holder (`Element Creations Ltd.` is only for work done
  as part of Element) and the package's open-source licenses, without Element's commercial option, which covers only
  agreements with Element. Upstream files almost all use
  `AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial`, so Telement files use `AGPL-3.0-only OR GPL-3.0-only`.
  The app as a whole is AGPL-3.0-only (2026-11-24, see [What makes it Telement](#what-makes-it-telement)).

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
  `v1.12.37-rc.1`); 1.12.37-2 is the second. The version goes in the `version` fields of `apps/web/package.json` and
  `apps/desktop/package.json`, which Help & about, the packages and the updaters read. An upstream merge brings
  upstream's bare version; a release replaces it. Releases up to 1.12.36-3 left the first release on an upstream
  version unnumbered (1.12.36, then 1.12.36-2), but semver ranks a bare 1.12.37 above 1.12.37-2, so the
  [Windows updater](#updates) would never go from one to the other. `apps/desktop/telement/release.ts` refuses a
  version without the number.
- In the deb, the release number is the Debian revision (1.12.37-1), which apt sorts after a bare 1.12.37 (Telement
  1.12.36 was bare). electron-builder would write 1.12.37~1, which apt treats as a prerelease of 1.12.37, so
  `packaging.ts` sets the revision.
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
merges small fixes tied to one issue each. The first round (2026-11-16) grouped fixes by area; Element asked for one of
those to be split, and every pull request since fixes one problem.

- Each fix is prepared on a branch `fix/<name>` in a separate clone, `~/Documents/element-web`, which holds only
  upstream history and can't push to Element, keeping Telement out of Element's fork network. Branches are written
  against upstream's code, without Telement's tokens, and pushed to the maintainer's GitHub fork. Notes, drafts and
  images are in `~/Documents/element-web-prs`.
- Agents prepare the commits, tests, Linux screenshot baselines (regenerated in Docker) and before/after images, and
  draft the issue, title and description. The maintainer rewrites the text in his own words, files the issue, opens
  the pull request and ticks the template's "AI assistance" box: since 2026-10-02 Element closes pull requests with
  AI-written descriptions (CONTRIBUTING.md), and its AGENTS.md tells agents not to open them.
- Each pull request needs the Element CLA signed through cla-assistant (the commit email must belong to the signing
  GitHub account), a linked issue (`Fixes #…`; if none exists, file a bug report first, which adds T-Defect), a
  before/after table (screenshots, or an accessibility tree or performance trace when nothing visible changes), and
  the Linux screenshot baselines it moves. Once it is open, never force-push; catch up by merging `upstream/develop`.
- Accessibility-only fixes get pull requests of their own, never inside a layout fix. Interface-only right-to-left
  fixes stay out: Element never sets the page's direction.
- A Telement commit carrying the same fix keeps a plain subject and names each pull request on a body line of its own:
  `See https://github.com/element-hq/element-web/pull/35983`, which `git log --grep pull/35983` finds. When an
  upstream release brings one of these fixes, the merge meets Telement's version; keep the one Telement needs and note
  it in the upstream merge log.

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
   Telement's (`telement`). `englishOverrides.ts` registers them over the English strings of `apps/web` and
   `packages/shared-components` at startup and after every language change. Other languages keep their translations,
   and a deployment's custom translations still win. The file must not be named like the module: webpack resolves
   `.json` before `.ts`, which once hid the overrides from every build (`webpackResolution.test.ts` guards it).
   `englishOverrides.test.ts` fails when upstream's English for a key changes, when an override adds placeholders or
   tags or changes plural forms, or when it names a string upstream has dropped or repeats upstream's text.
7. **Extension points.** The module API (`packages/module-api`) offers custom message renderers, composer upload
   options and component visibility; use it where it fits.

## Behavior changes

Changes to Element's behavior, apart from the features described below:

- **Room list:** one flat list. Message previews are always shown and there are no sections: the settings
  `RoomList.showMessagePreview`, `RoomList.showSections` and `RoomList.showPeopleSection` are gone, as is the sections
  code (custom sections, section headers, drag and drop, the "Introducing Sections" announcement). People and low
  priority remain as filters. Pinning a room or marking it low priority no longer clears a custom section tag Element
  set.
- **Room list rows** follow Telegram for macOS: a 48px avatar, the name with the time of the room's last activity at the
  end of its line, and two lines of message preview. The time follows Telegram Desktop: the time of day if today or
  under 20 hours ago, the short weekday within 7 days, else the locale's short date; it updates at midnight. In group
  rooms the preview starts with "Sender:", or "You:" for your own messages; one-to-one chats show only the text (Element
  showed the sender there too). Emotes, calls and reactions keep Element's sentence. Someone typing replaces the
  preview, in the accent color. Names are always medium weight: Element's bold and gray names are gone, and only the
  badges show unread rooms. Badges, the pin and the call, invite and unsent icons sit on the row's bottom line, as in
  Telegram, whatever the preview's length, and stay while hovering. Both preview lines end 6px before them, as Telegram
  for macOS narrows the whole preview by a badge (a 20px badge would otherwise touch the first line); without them both
  lines run to the row's edge. The selected room is a solid plate with white text, icons (the avatar's public, video and
  presence icons too) and inverted badges, replacing Element's marker at the panel's edge: the accent in light themes,
  Telegram's night selection blue #3d6a97 in dark ones. The selected space in the space panel and the selected tab of
  every settings dialog use the same plate, and hovered ones the room list's gray hover fill (2026-11-18).
- **Drafts and read checks in the room list:** a draft left in a room replaces its preview with a red "Draft:" and the
  draft's text, except in the open room, whose draft is in the composer. The composers save drafts in local storage when
  the user leaves the room and now tell the room list (`telement/room-list/roomDrafts.ts`), which also hears other tabs.
  When the last message is the user's own, a check before the time shows its state, as in Telegram: a clock while
  sending, one check once the server confirms it, two once any other member has read it. Failed messages keep Element's
  unsent icon.
- **Pinned chats:** Element's favourites are called "Pinned" (room menus say "Pin"/"Unpin", room info says "Pin to
  top"). They always sit at the top of the list under every sort, ordered among themselves by the active sort; the
  `m.favourite` order value is ignored and there is no Pinned filter. A pin tilted 45° sits at the end of the row's
  bottom line, where any unread, mention, invite, call or unsent decoration replaces it. A muted room's bell sits right
  after its name. A previewed, unjoined room appears below the pinned rooms. The store's sorted lists, which modules and
  the Home button's "jump to unread" use, return pinned rooms first.
- **Muted chats:** show their unread messages in a gray counter, as in Telegram, counted from the loaded timeline
  (`countUnreadMessages`), as the mute push rule gives them no notification count. A message Element would highlight if
  the chat weren't muted adds the accent @: the user's push rules are evaluated without the chat's mute rule, so direct
  mentions and replies, the display name or user name, `@room` from a sender allowed to notify the room, and keywords
  count, and turning all notifications off stops them. Muted counts don't feed the Unread filter or the space and app
  badges.
- **Room menus:** hovering a room shows only the "…" button, in the time's place, and the badges stay; the bell button
  is gone. The notification options are a "Notifications" submenu in the "…" and right-click menus, which marks the
  room's setting with a trailing check, as the sort menu marks its option (2026-11-21). Room menus have the message
  menu's size (16px icons, 15px text, 4px padding, 8px item highlights, 12px corners). On the selected plate the "…"
  button is filled with translucent white, 16% hovered and 24% pressed or with its menu open
  (`--tl-color-bg-on-selection-hovered`, `-pressed`); on other rows it keeps its gray hover and takes the accent's tint
  pressed or open (`--cpd-color-bg-badge-accent`, 2026-11-24).
- **Room list status, toasts and filters** (2026-11-23): while the client catches up after starting or reconnecting, a
  16px spinner and "Updating…" replace the room list's title, or "Waiting for network…" while sync fails, in 15px
  secondary text 8px after the spinner; the heading stays for screen readers and the status is announced.
  TimelinePanel's sync spinner, which made the timeline jump 32px, is gone. Toasts dock between the filters and the
  list, 20px under the chips, 12px from the sides and 12px above the first row, with a 1px border, 12px corners, no
  shadow and 12 × 16 padding; their buttons wrap in a room list at its narrowest. They float only beside a module's
  full-screen view.
  An empty filter (People, Rooms, Unread, Mentions, Invites, Low priority) offers an outline "Clear filters" button with
  the filter icon in place of "Show all chats" and "See all activity"; without a filter, "No chats yet" keeps New
  message and New room.
- **Opening chats** (2026-11-23): a chat or a space opens as the primary mouse button goes down, as in Telegram, and the
  click after it is skipped; the "…" button, the badges and a space's collapse toggle still act on click, and the
  keyboard works as before. A printable character typed on a room or the room list moves into the chat list's search
  field (the search dialog until 2026-12-12).
- **Search fields:** `SearchFieldView` (shared) is Telegram's search field: centered at rest, sliding left on focus,
  with a clear button. The emoji and reaction pickers use it; it scrolls away with the emoji while the category bar
  sticks. Pickers open with focus on the selected category, not on the search field. The room list's search is a real
  field since 2026-12-12 (see Chat list search below); Settings' search button still uses `SearchFieldButtonView`, a
  36px circle around the magnifier. Typing in a picker searches (2026-11-23): a character typed without Ctrl, Alt or
  Meta, or Backspace while there is a query, moves focus to the search field, which takes the key; Space is left to the
  focused tab or emoji. Clearing a field with the pointer (2026-11-24) also moves focus to what a click beside the field
  would focus (in a picker, the selected category), and clearing an empty field starts no search; cleared with the
  keyboard, the field keeps focus.
- **Chat list search** (2026-12-12, the user's pick S2 a): the room list's "Search (⇧⌘F)" is a real field
  (`RoomListSearchView` with `SearchFieldView`, a combobox). Its results (`ChatListSearchView`,
  `ChatListSearchViewModel`, `telement/room-list/ChatListSearchResults.tsx`) cover the chat list while the search is in
  use; the list keeps its place under them (inert) and shows the chat opened from them (`show_room_tile`). A click,
  typing, the down arrow, ⇧⌘F, Edit › Search All Chats in Desktop, ⌘F with no chat open and a character typed on the
  chat list open them; focus alone, as from landmark navigation, doesn't. Before anything is typed: the chats opened
  last (breadcrumbs) as a strip of avatars, then the recent searches (`SpotlightSearch.recentSearches`, shared with the
  search dialog) with Clear. While typing: at once, the user's chats whose name, address or, for a direct chat, the
  other person matches, latest first; 350ms after the last key, people of the server's directory and its public rooms
  the user has no chat with (five, then Show more), and the messages and stickers of all chats from `eventSearch` (the
  server's, merged with the desktop app's index for encrypted chats), loading older ones as the list's end comes into
  view. An answer to an older query is dropped. In a browser, with encrypted chats, the messages section says they are
  searched only in Telement Desktop. The arrow keys move through the results (the field keeps focus,
  `aria-activedescendant`), and Enter opens the one they reached, or the first one. A chat, person or room closes the
  search; a message opens its chat at it and leaves the results open. Escape clears the field, then closes the search
  and leaves the field. ⌘K still opens Element's search dialog, as Telegram's ⌘K opens its quick switcher.
- **Timestamps:** always shown; the "Always show message timestamps" setting is gone. Modern layout: at the right of the
  last line, in a reserved gutter. Bubbles: in the bottom-right corner, sharing the last line when it fits. Pictures,
  stickers and videos without a caption show the time as a dark pill over the media's bottom-right corner. The filename
  and size banner on a hovered picture is gone.
- **Message menu:** right-clicking anywhere on a message row (margins, avatar, sender, reply quote, reactions, receipts)
  opens the message menu, with "Copy image" on pictures and "Copy link" on links. Above it sit Telegram's quick
  reactions: a capsule of six emoji, inset 4px from every edge, and a chevron in an emoji's 32px round cell that opens
  the full picker. The emoji are the user's most used ones from the emoji picker's history, which also records emoji
  inserted in the composer and status emoji; Telegram's 👍 ❤️ 🔥 🥰 👏 😁 fill the rest. Choosing one adds or removes the
  user's reaction, in place of the menu's React item. "Copy text" copies a message's plain text or a file's caption, and
  "View source" shows only in developer mode (2026-11-18). Every message with a file has "Save as…", which opens the
  system save dialog in Chromium and Telement Desktop (File System Access API) and downloads elsewhere; the picture
  viewer's Download is "Save as…" too. Since 2026-11-23 the file tiles of the timeline and the Files card, a legacy file
  body's name and icon, and the keyboard toolbar's button save the same way, and no media has a download button under
  it. Electron's own picture menu is gone, and so is `BasePlatform.allowOverridingNativeContextMenus()`.
- **Replying** (2026-11-23): double-clicking a message outside its text and controls (the bubble's padding, beside it or
  between messages; not links, buttons, media, fields or the avatar) replies to it without selecting the nearest word,
  in the room and thread timelines when the user can send. Ctrl+Up and Ctrl+Down (Cmd on macOS) in the room's plain
  composer choose the message to reply to and mark it with the selected band, only while the composer is empty or a
  message is already being chosen; with text in it, and in threads, they move the caret as usual. The Keyboard tab lists
  them under Composer.
- **Failed messages** (2026-11-23): the red mark of a message that failed to send is a button opening a menu with Resend
  and a red Delete with a trash icon; the unsent bar stays.
- **Media downloads** (2026-11-23): while media downloads, Telegram's 48px ring (a dark disc with a white ring and a ×)
  sits over the gray placeholder or the blurhash, and a 32px one replaces a voice or audio player's play button, with
  the player at full size (audio files get a full-size placeholder too). It fills as the file arrives when its size is
  known and spins otherwise, one turn in 4s with reduced motion; × cancels the download and an arrow restarts it
  (`telement/media/mediaDownloads.ts`, through `Media.downloadSource`).
- **Videos:** regular videos never play in the timeline. They show a poster with a play button, the length at the top
  left and the time at the bottom right, and open in a full-window viewer (`VideoLightboxView`) with play/pause, a seek
  bar, volume, speed (0.5–2×), full screen (the whole page), Save as…, Forward, and keys Space, ←/→, M, F and Escape.
  The controls float in a bar up to 640px wide at the bottom and hide with the pointer after 3 s of playback without
  input; they stay while paused, loading or hovered. Round video notes still play inline (see [Video
  messages](#video-messages-round-video-notes)), and the `autoplayVideo` setting, "Autoplay video messages", only
  affects them.
- **Documents** (2026-11-27): PDF and Markdown files open in a full-window viewer like pictures'
  (`DocumentLightboxView`); the right pane has no document page anymore. It opens from Open PDF or Open Markdown on a
  file in the timeline, a thread, the Files card or search results, and from a module's document preview. It has the
  picture viewer's top bar, holding the sender and date, the file's name and size, a PDF's page field, zoom out and in
  (without a percentage, as the picture viewer shows none), Save as…, the message's "…" menu and close; a module's file
  has no sender and no menu. A PDF opens fitted to the window, at the page it was last read at, and scrolls; Markdown
  reads in a column up to 720px wide, light text on the viewer's dark backdrop. Escape closes the viewer, also from
  inside the PDF, whose frame passes the key on, and Ctrl+S or Cmd+S saves, as in the picture viewer. Focus starts on
  its first control, as in the picture viewer, stays inside and returns to what opened it. A click on plain text, such
  as the title or the sender's name, focuses the viewer itself rather than the page, in the picture and video viewers
  too, so Escape still closes them (2026-11-29). In the video viewer a click on the video does the same, so Space, ←/→,
  M and F keep working. Focused this way, none of the three draws a focus ring around the whole window at the next key
  press, as browsers would. Nor does a scroll area outside the tab order that a click focused (2026-12-01): a room's, a
  thread's or a side panel's timeline, the edit history, a settings tab, a right panel card, the room and space lists
  and the emoji, sticker and GIF pickers, all `AutoHideScrollbar`s; the controls in them keep their ring. The PDF's
  frame and its page have the dark viewer's color scheme: browsers paint a frame whose scheme differs from its page's
  opaque, which showed white around the pages in dark themes.
- **Reply preview:** the composer shows "Reply to <name>" in the sender's color with the quote's vertical line and a
  one-line excerpt, like the reply quote in messages; Element's "Replying" header is gone.
- **Floating date** (2026-11-23): while the main timeline scrolls, the date of the first message in view floats in the
  timeline's own date pill, 8px under its top and centered on the content. It fades out over 200ms a second after
  scrolling stops (with reduced motion it hides without a transition), hides at the bottom, gives way to a real date
  separator, and takes no input.
- **Unread mentions** (2026-11-23): Telegram's unread mentions button replaces Element's "Jump to first unread message"
  bar (`TopUnreadMessagesBar`): a 36px outlined circle with the room list's accent counter, 8px above jump to bottom or
  in its place. It counts the unread mentions in the loaded main timeline and goes once the room is read, as Escape
  marks it. Each press jumps to the next mention, oldest first, starting over after the newest. Jumping to the first
  unread message is now only Shift+Page Up. Jump to bottom's count is the room list's accent counter, with or without
  mentions, gray only in a muted room without them, never red.
- **Unread line** (2026-11-24): a message arriving at the bottom of a focused, visible window draws no line, and an
  existing line goes on its own in a focused window (3s at the bottom, the off-screen time above) without mouse or key
  input. Read receipts and fully_read still wait for input. A line that was never drawn no longer leaves a fading ghost.
- **Presence** (2026-11-24): someone offline, or with unknown presence, has no dot and no notch anywhere (the room list,
  the header, the member list and the dialogs), as in Telegram. Online, away and busy keep theirs. In the search dialog,
  Forward, Add existing rooms and the threads list, a public room's globe is in the accent, as in the room list.
- **Jumping back** (2026-11-23): after a jump from a reply's quote, a pin, "View in timeline" or a search result, jump
  to bottom says "Back to where you were" and first returns to the message the jump started from, flashing it. It keeps
  up to 10 such places; reaching the bottom or pressing Escape clears them. The message a jump lands on lights up in the
  selected band and fades back over 1.5s (ease-in), or holds for 2s and drops with reduced motion; a message chosen with
  right-click keeps the band, the same accent tint, while its menu is open.
- **Search in a room** (2026-11-23): the search bar steps through the room's results with Older and Newer buttons and "N
  of M"; the timeline shows each hit in place with the term highlighted, and "Show results" returns to the list. Since
  2026-11-24 the room header's Search messages button, between the call and threads buttons, opens and closes the bar,
  with its field, over the timeline, replacing room info's search field. Escape and the bar's close button (×, "Close
  search", after the step arrows; 2026-11-26) close it too; the field's own clear button only empties it, and an emptied
  field shows the timeline again and keeps the bar.
  The bar searches only its room: its "Search all rooms / Search this room" switch was removed on 2026-12-12, as the
  chat list's search field finds messages of all chats (see Chat list search).
- **Side panes** (2026-11-24): the right panel shows one pane at a time, Room info, Threads or People, and the pane's
  button in the room header opens and closes it. The button is in the accent and `aria-expanded` on all of its pane's
  pages, and goes back from them to the pane (`telement/right-panel/panes.ts`): Files, Pinned messages, Extensions and a
  widget are pages of Room info, a thread of Threads, and a profile and a verification of People. In a DM, whose header
  has no people button, the people and profiles are pages of Room info. Notifications (a lab) and a video room's Chat
  keep their own buttons. No pane has a back or a close button. Escape in a pane closes it and returns focus to its
  button; elsewhere it closes the pane only if nothing else took the key (a menu, a dialog, the composer, a timeline
  that has unread messages, is scrolled up or has a place to jump back to). When the row that opened a page goes with
  the pane that held it, focus goes to the page's title. A pending verification has a Cancel button, and Escape in it
  cancels it too. Room info's search, Threads and (except in DMs) People rows are gone, as the header's buttons open the
  same, and a space's face pile and "N members" open and close its people. Space info, under Space home in both of a
  space's menus (in the space panel and the room list header), opens the space's own room info beside its home from any
  room (2026-11-26). For a space the pane is titled "Space info", as are the room header's buttons that open it in the
  space's timeline (developer mode).
- **People** (2026-11-24): the pane is titled "People (N)", counting who joined or is invited, by email too, as it
  changes; its list has no group titles. Its search and Invite button sit in a second header over the list, which
  scrolls alone. Escape empties the search, then closes the pane. Pressing the list's scrollbar leaves focus where it
  is. Room info shows no encryption badge until RoomView knows it, rather than Not trusted or Not encrypted at first,
  and keeps the badge's place.
- **Cursors:** the arrow on every control (`apps/web/res/css/telement/_Cursor.pcss`); the hand only on links in message
  text and link preview headers; the I-beam over the whole text of a message; not-allowed on disabled controls. The left
  panel's separator shows its own resize cursor, and while it is dragged a window-wide layer keeps it. The panels
  library's cursor rule on every element (`disableCursor`) and any cursor rule conditioned on the separator's state are
  gone, as each restyled the whole page on hover, grab, release and at the panel's limits.
- **Text selection:** as in a native app, the text of controls (buttons, labels, menu items, tabs, chips, options,
  switches and the like) can't be selected, so a double click or a drag across the app highlights none of it; message
  text, links in messages and quotes, fields and composers stay selectable
  (`apps/web/res/css/telement/_UserSelect.pcss`, 2026-11-20).
- **Keyboard:** Tab follows the order things are drawn in (2026-11-21). The room info panel is one Tab stop that the
  arrow keys, Home and End move through; the room list filters are one Tab stop that the arrow keys move through, with
  their chevron after them. The room list's and the member list's containers are a Tab stop, so Tab reaches an item
  scrolled out of view, except while one of their items has focus, so Shift+Tab leaves the list. A message's time comes
  after its links and reactions. Tab and Shift+Tab close a legacy context menu and return focus to what opened it. Tab
  leaves an empty composer at once, as there is no name to complete. The Forward dialog's preview is inert: none of it
  is a Tab stop and it never shows the action bar. The arrow key that edits your last message skips polls, which have no
  inline editor. In the Forward dialog and the search dialog the pointer moves the same selection as the arrow keys, so
  only one row is ever highlighted; the Forward dialog's paper plane shows on the selected row (2026-11-23). A dialog
  ignores a key that something inside it already acted on (`defaultPrevented`), so Escape in a menu closes only the
  menu, with reduced motion too, where the menu fades out (2026-11-23). A name is a button only where clicking it does
  something (2026-11-24): a reply quote is one Tab stop, the link that jumps to its message, and the member list's names
  are no Tab stops. A thread's message takes focus on right-click as the room's do, so closing its menu doesn't put a
  focus ring on the whole room.
- **Dialogs with tabs** (user, room and space settings) focus the selected tab when they open, so Escape works at once.
  Before, focus could fall to the page when React replaced the first focused element. The room settings dialog is titled
  "<room name>: <tab>" like the user settings' "Settings: <tab>" (the room's name semibold, the tab's regular), and its
  tabs no longer open with a heading repeating the tab's name.
- **Create a space** is a popover beside its button (2026-11-24), floating with a shadow as the other menus do: it dims
  nothing, leaves the desktop app's title bar free and has no close button, as Escape or a click outside closes either
  of its steps.
- **Explore rooms:** a public room's result shows its address only when it has one, never the raw room ID.
- **English text** is in sentence case: Telement overrides the English of 245 upstream strings (see
  [Strings](#changing-upstream-code)), mostly titles and labels in Title Case, for example "Security & privacy" and
  "Voice & video". Since 2026-11-23 the overrides also fix wording and punctuation: both leave dialogs ask "Leave
  <name>?", the search hint's quotes are curly, "typing…" has no space before its ellipsis, Upgrade room no longer asks
  for a bug report, the Report message dialog's Ignore user switch says what it does ("Hide all current and future
  messages from this user."), the "Set timezone" row is "Time zone", as the setting that publishes it spells it, and
  starting a chat is "New message", as in Telegram (the menu item, the tooltip, the empty room list and the dialog's
  title). Since 2026-11-24 signing out of this device is "Sign out" in the settings, the menus and the dialogs that said
  "Remove this device" (other devices keep "Remove this session"), and media devices are the microphone, the speaker and
  the camera where upstream says input and output devices and webcam.
- **Stickers:** Element's integration-manager sticker picker is gone (2026-11-29): the sticker widget's popover, its
  Ctrl/Cmd+; shortcut and the "Show stickers button" setting. Telement's own sticker packs replace it (see [Stickers
  pane](#stickers-pane)) in the composer drawer's Stickers tab, which every room has, whatever its widgets, and which
  the drawer reopens on when it was used last. Room widgets allowed to send stickers still send them through the widget
  API. In chats, every sticker takes Telegram's 208px box, whatever size it says it is, without the bubble's rounded
  corners or a tooltip; clicking it opens its pack's preview, and its message menu has View pack and Add to favorites.
  The chat list shows a sticker as "😀 Sticker", from its emoji, else "Sticker", rather than its text. Rooms that hold
  sticker packs (MSC4476's room types `m.image_pack` and `com.beeper.image_pack`), such as the user's own pack room,
  aren't chats: they show in neither the chat list (nor its badges and the threads activity), Search, Forward, `#`
  autocomplete nor a space's Add existing room. Settings has a Stickers tab after Appearance, and a group room's
  settings one after Roles & permissions, which has a "Change sticker packs" row. A message of emoji alone gets the
  user's stickers carrying those emoji suggested above the composer, where the arrow keys pick one, Enter sends it in
  place of the emoji and Escape hides them.
- **GIFs** (2026-11-30): where the build has a GIPHY key, the composer drawer has a GIFs tab after Stickers, in threads
  too, which searches GIPHY and sends a GIF as an uploaded picture without asking (see [GIFs](#gifs)). While the GIF
  downloads, the room's upload bar says "Preparing GIF…" and its × stops it; then it shows the upload as for any file.
  The message menu of a GIF in a chat starts with Save GIF or Remove from GIFs, which add it to or take it out of the
  GIFs tab's list of the user's GIFs; in that list, right-clicking a GIF, or Shift+F10 or the context menu key on it,
  opens a menu with Remove from GIFs too. When one of several uploads ends, the upload bar drops that one; Element
  dropped the first one listed.
- **Compressed pictures and GIFs** (2026-12-07): Desktop compresses what the user sends as Telegram does, in a native
  helper (see [media helper](#media-helper)): a still picture is scaled down to at most 2560 pixels and re-encoded, and
  a GIF, from GIPHY or sent as a file, is re-encoded with gifski. The smaller file goes, so a picture or GIF that
  wouldn't shrink is sent as it is. The browser build has no helper and sends files as they are. The upload dialog of a
  picture or a GIF has a "Compress images" checkbox at the start of its button row, ticked by default, and shows what
  the upload will weigh ("4.82 MB → 412 KB"); unticking it sends the original, and the next uploads on that device start
  as it was left.
- **Defaults:** GIFs and video messages autoplay (video messages since 2026-12-02); the message layout is bubbles. With
  reduced motion (2026-11-30), "Autoplay GIFs", "Autoplay video messages", "Show chat effects" and the sticker looping
  switch are forced off, each with "Off while your system is set to reduce motion." under its label (Element said
  nothing), and GIFs and video messages in chats show their first frame and play while hovered.
- **Voice messages** (2026-12-02): hold the composer's record button to record, as for
  [video messages](#video-messages-round-video-notes); release sends, drag left cancels, drag up locks. Stop on a locked
  recording opens it for review in Element's player, with Delete and Send. Element's click to start and live recording
  waveform are gone.
- **Playback speed**: one speed for voice and video messages (`telement/media/playbackSpeed.ts`), kept in the
  `VoiceMessages.playbackSpeed` device setting, 0.2× to 2.5× in steps of 0.1, set in the player's speed menu (see Player
  below). The next voice or video message played after one ends keeps it. From 2026-12-02 to 2026-12-13 a pill after
  each voice message's length, and a playing video message's, cycled 1×, 1.5×, 2× and 3×, as on Telegram's phones; the
  player replaced it (the user's pick P2 a), and the voice player is back to 243px. Audio files and the composer's
  review of a recording play at their own speed. `playwright/e2e/voice-messages` and the video messages spec time the
  progress at 1.5×.
- **Voice messages keep their pitch at any speed** (2026-12-02). Element played them from a decoded buffer through an
  `AudioContext`, which raises the pitch to play faster. Every voice message and audio file now plays through an
  `<audio>` element with `preservesPitch` (`audio/Playback.ts`); files up to 5 MB are still decoded for their waveform.
  The clock, waveform progress, seek bar and shown length follow the element's position, so they move at the speed
  (`audio/PlaybackClock.ts`). As the element is the browser's media, media keys and the browser's or system's media
  controls can pause and play it, and the message's player follows. Checked in Chromium, where a browser test hears a
  440 Hz tone stay at 440 Hz at 2×; not yet by hand in Firefox or Safari.
- **Replying doesn't interrupt a voice message** (2026-12-06), Element's bug
  [element-web#22911](https://github.com/element-hq/element-web/issues/22911), open since 2022: with two voice messages,
  playing the first and clicking Reply or Reply in thread paused it and played the second. The composer's reply quote,
  the thread's root and the sent reply's quote each loaded the message into its own playback, and the voice message
  queue took that playback getting ready as the message's end. Now every view of a voice message or audio file shares
  one playback (`PlaybackManager.acquireEventPlayback`), dropped with the last view, so a quote or thread shows the
  message playing at its position and its own player pauses it. Only the end of a message that was playing plays the
  next one; a playback whose views all went (the timeline scrolled far away) stops without saying so and resumes where
  it was when shown again (`PlaybackQueue`). A video message's other views, such as its thread's root or the pinned
  messages card, no longer take it off the list of notes that play after a voice message. Since 2026-12-13 the player
  (`telement/player/MessagePlayer.ts`) plays the next voice or video message instead of the queue's autoplay, holding a
  share of the playback so it plays on in other chats. `playwright/e2e/voice-messages` replies, quotes, sends and
  replies in a thread while one plays. Proposed upstream as
  [element-web#36188](https://github.com/element-hq/element-web/pull/36188).
- **Player** (2026-12-13, the user's picks P1 b, P2 a, P3 a, P4 a; see [Next version](#next-version)): a pane under the
  chat's header (`MessagePlayerView`, `MessagePlayerViewModel`, `telement/player/MessagePlayerPane.tsx`), above the
  pinned messages banner and styled like it (64px with its bottom border; same padding, background, border, shadow and
  hover fill), or at the top of the main area on other screens. For the message that plays or is paused it shows
  previous and next voice or video message of the chat (disabled at the ends), play or pause, the sender in semibold
  over "Voice message", how far it has played (which shows the message in its chat, highlighted), speed and close. A 2px
  accent line on its bottom edge (4px on hover) seeks by drag or arrow keys. The speed is Telegram's menu: a slider from
  0.2x to 2.5x in steps of 0.1 showing the value as "1.5x", focused on open, and Set to default; the button shows "1x"
  in gray, other speeds in the accent. No volume control. The player (`MessagePlayer`) takes a voice message once it
  plays, from any view, holding a share of its playback (`PlaybackManager.holdPlayback`) so it plays on in other chats
  and screens. At the end it plays the next voice or video message of the room or thread, up to the newest, skipping
  other messages and round video messages whose media the user hides ("Show media in timeline", as in public rooms or
  from strangers), loading voice messages whose tile isn't shown; then it closes. Previous and next skip the same, and
  update as messages arrive or decrypt while the track is paused. Close or starting another message cancels a next
  message still loading. Close stops the track; logout closes the player. While there is a track, the system's media
  keys and Now Playing (sender and room) play, pause, step, seek and stop it; without one the keys go to the browser,
  which plays and pauses audio files and videos itself. While the track is paused, pause also goes to the browser, so it
  pauses the audio file or video that paused the track. A round video message that plays with sound is also a track
  ("Video message"); one whose media is hidden doesn't play with sound or loop, and hiding a playing note's media stops
  it. The player keeps the note's view model (`VideoNoteTrack`) and renders it outside the timeline (`PlayingVideoNote`
  in `LoggedInView`, the view's `host`): in the message's place while it shows (`VideoNoteSlotView`, which the tile
  shows while the player plays its note), otherwise floating in a corner of the open chat's timeline or the main area.
  So it plays on in other chats and screens and returns to its message, still playing, when its chat opens again. A tile
  showing the message again reuses that view model; the next video message of a chat that isn't open plays from the
  player's own view model (`playDetachedVideoNote`). The pane's line seeks it (`seek` in the note's snapshot). An ended
  note stays the track, back in its silent loop, until the next voice or video message replaces it or the player closes,
  as a voice message does; meanwhile the pane's play button replays it from the start.
- **Settings tabs** (2026-11-23): user settings keep Element's tab names, reordered: Account, Notifications, Appearance
  (with a theme icon), Sidebar, Preferences, Voice & video, Security & privacy, Encryption, Devices, Keyboard, Labs,
  Ignored users (a lab) and Help & about. In Preferences, the five desktop toggles moved to the "Start-up and window
  behaviour" group, Ctrl/Cmd+Enter to "Keyboard shortcuts" after Ctrl+F, and "General" became "Advanced". Security &
  privacy holds the warning, Presence (read receipts, typing, publishing the time zone), Moderation and safety, Show
  media in timeline, How to find you, Message search, Advanced and, last, Manage integrations. Devices gained the
  offline-device notice (Secure backup) and the client information toggle. Room settings put the room's own settings
  first: General (profile, Leave room), Notifications (with this room's Show media), Security & privacy (access, room
  addresses, history), People (a lab), Roles & permissions, Voice & video, Bridges (a lab) and Advanced. The room Polls
  tab is gone, as room info's Polls opens the same history (`PollHistoryDialog`). Space settings keep their tabs. No tab
  id changed. Since 2026-11-24 the Notifications tab's columns are Off, Silent and On, which makes a sound (upstream's
  On made none; its Noisy did). Voice & video groups Microphone (device, automatic volume, noise suppression, echo
  cancellation), Speaker (device), Camera (device, mirroring) and Calls (legacy calls, with peer-to-peer and the
  fallback server indented under it). Each device has its row from the start, from the list the browser last gave
  (`telement/media/mediaDevices.ts`). Without legacy calls the speaker and camera settings stay in place, disabled,
  while the microphone's apply to voice messages.
- **Settings search and exceptions** (2026-11-23): a search pill above the user settings tabs finds settings by name,
  listing results as a menu of "Tab › Group › Setting" rows, moved by the arrow keys and pointer. Choosing one opens the
  tab scrolled to the setting, its row flashing an accent tint (`--tl-accent-500`, held 2s with reduced motion;
  secondary, accent and red text deepen on it), since the gray hover fill is the pane's own color in light themes
  (2026-11-24). Settings are declared in `telement/settings/settingsSearchIndex.ts`. In windows up to 1024px wide, where
  tabs are icons with their names in tooltips, the search is a 36px round filled button 16px above them ("Search
  settings"). It opens the same 220px pill and results on a floating surface over the tabs and pane, so nothing moves.
  Escape empties the pill, then turns it back into the button, as choosing a result or leaving it does. The
  Notifications tab has a "Rooms with their own setting" row with their count, on its own card, hidden at 0. It opens a
  640px list of rooms whose level isn't the default, each with its level as a menu, so a muted room can be found again.
- **Preferences:** the "Room list" subsection appears only when its settings list in `PreferencesUserSettingsTab` isn't
  empty; today it is empty. "Show all rooms" in Home is only in the Sidebar tab, indented under Home, so the Preferences
  tab's Spaces subsection, which held only that setting, is gone.
- **Sidebar:** the spaces to show (Home, Rooms outside of a space, Video rooms and conferences) are toggles like every
  other on/off setting, with their icon in the label and their description under it. Element used checkboxes.
- **Settings button:** the space panel's bottom gear opens Settings directly. Element's "Quick settings" popup (only
  "All settings", a theme switcher and, in developer mode, a developer tools shortcut) is gone. Themes are in Settings ›
  Appearance; developer tools stay reachable with `/devtools`.
- **Update banner:** "What's new" no longer fetches Element's commit log from riot.im; the changelog dialog is gone.
  Desktop release notes from an update feed still show.

## Branding

Telement presents itself as one Matrix client among many. Where Element's apps or pages are the useful pointer, it names
them and says any Matrix client works.

- **Name:** the default `brand` is Telement (SdkConfig defaults, `config.sample.json`, Desktop's config). The page
  title, web app manifest, error pages and unsupported-browser screen say Telement. Upstream strings that hardcode
  "Element" in every language moved to `telement|…` keys; other languages show them in English until Telement has
  translations.
- **Logos:** the icon script overwrites Element's logo files in place (see [Icons](#icons)); the static error pages
  embed the same round logo. Link previews (`og:image`) use `https://telement.hloth.dev/logo.png`; Element's
  `opengraph.png` is deleted.
- **Links:** help links still go to Element's help pages, which describe the same features. The logo links to
  `https://telement.hloth.dev`. The login footer shows "Source code" (the Telement repository) and "Powered by Matrix".
- **Downloads:** "Use Telement Desktop" prompts link to the repository until there are public builds. Telement has no
  mobile app, so mobile prompts recommend Element X, and the mobile guide links to
  [matrix.org's client list](https://matrix.org/ecosystem/clients/); its sign-in button still opens Element X through
  mobile.element.io.
- **Wording:** QR login says "Open your Matrix client on your mobile device"; DMs started by email wait for users to
  "join Matrix". The "Go to element.io" link on the loading error page is gone.
- **Unchanged on purpose:** "Element Call" (a product name), the Jitsi default `meet.element.io`, and the identity
  server and integration manager, which will be revisited.

## Local development

Prerequisites:

- Node.js at the version in `.node-version`; `fnm` and `nvm` pick it up.
- pnpm 12 (`pnpm self-update 12` or `npm install -g pnpm@12`). It downloads and runs the exact version pinned in
  `devEngines` in `package.json`, so upstream's version bumps need no action. pnpm 8 and older can't read the lockfile
  (format 9.0) or the workspace catalogs. Node 25+ no longer ships corepack.
- A container runtime (Docker, Podman or Colima), only for the Playwright end-to-end tests.

```sh
pnpm install
cp apps/web/config.sample.json apps/web/config.json   # then edit it, see docs/config.md
cd apps/web && pnpm start                             # http://127.0.0.1:8080
```

- `pnpm start` runs the webpack dev server with hot reload, plus watch builds of `shared-components`, `shared-utils` and
  `module-api`. An edit under `apps/web/src` recompiles in about 2 seconds.
- For views in `packages/shared-components`, Storybook is the fastest loop:
  `cd packages/shared-components && pnpm storybook`.
- To run Desktop against the local web build: `cd apps/desktop && ln -s ../web/webapp ./ && pnpm start`.
- GIF search needs a GIPHY key: add `"giphy": { "api_key": "<key>" }` to `apps/web/config.json` (git ignores it) and
  reload. Desktop run against the local web build reads the same file, which webpack copies into `apps/web/webapp`. See
  [GIFs](#gifs).
- Run single unit test files as described in [AGENTS.md](./AGENTS.md#running-unit-tests).

### Build cost

Measured 2026-11-10 on a MacBook Pro (M1 Pro, 10 cores, 16 GB RAM), Node 26.13.0, pnpm 12.18.0, upstream `develop` at
`b9ce553db6`. Memory figures are approximate because macOS compresses idle memory.

| Task                                                                          | Wall time                        | Peak memory |
| ----------------------------------------------------------------------------- | -------------------------------- | ----------- |
| `pnpm install`, empty pnpm store                                              | 89 s (network-bound)             | 0.9 GB      |
| Production build, cold caches (`nx build element-web --skip-nx-cache`)        | 107 s (webpack 84 s)             | 2.0 GB      |
| Production build, warm caches                                                 | 65 s (webpack 50 s)              | 2.6 GB      |
| `pnpm start` until the first compile finishes                                 | 40 s                             | 1.1 GB      |
| Dev server alone on Node, first compile (cold / warm Babel cache)             | 25 s / 18 s                      | 1.2 GB      |
| Dev server alone on Bun 1.4.4 (`bun --bun`), first compile                    | 33 s                             | 2.1 GB      |
| Recompile after editing one `.tsx` file (Node / Bun)                          | 1.2–1.9 s / 2.7 s                |             |
| Telement Desktop, unpacked macOS app (`apps/desktop/telement/build.sh --dir`) | 115 s (web 72 s, packaging 28 s) | 2.0 GB      |

- The cold production build used 178 s of CPU time, about three cores on average.
- Disk: `node_modules` takes 1.6 GB, the git history 0.6 GB, and `apps/web/webapp` 189 MB (including source maps).
- 16 GB of RAM is comfortable for development with an IDE and a browser open.

### Bun

Bun was measured and is not used:

- **As the runtime** for the dev server it works but is slower than Node (33 s against 18 s to the first compile, 2.7 s
  against 1.2–1.9 s per recompile) and uses about twice the memory.
- **As the package manager** it would replace pnpm features the repository depends on (catalogs, `patchedDependencies`,
  `allowBuilds`, `packageExtensions`, `devEngines`) and the pnpm lockfile, which upstream changes several times a week,
  so every upstream dependency update would conflict.
- Repository scripts, Telement's included, run as `node scripts/*.ts` with Node's built-in TypeScript support, so
  contributors need only Node and pnpm.

Faster builds would all mean editing upstream's `apps/web/webpack.config.ts`: webpack's filesystem cache for faster dev
server restarts, or swc/esbuild loaders or Rspack in place of Babel. The current numbers don't justify the divergence.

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

The script builds the web app, copies it to `apps/desktop/webapp` with Telement's `config.json` (and the GIPHY key, see
below), generates the third-party notices from it, deletes its source maps, packs it into `webapp.asar`, and runs
electron-builder with `VARIANT_PATH=telement/release/build.json`. Extra arguments go to electron-builder.

- **GIPHY key** (2026-11-30): GIF search uses the maintainer's GIPHY key, which git must not have (see [GIFs](#gifs)).
  To build with it:
    1. Copy the key from GIPHY's [developer dashboard](https://developers.giphy.com/dashboard/). GIPHY wants one key per
       platform: use Telement Desktop's, not a web deployment's.
    2. Create `apps/desktop/telement/release/config.local.json` (git ignores it) with
       `{ "giphy": { "api_key": "<key>" } }`, or set `TELEMENT_GIPHY_API_KEY` for the build (for a CI secret), which
       wins over the file.
    3. Build as above. `webapp.ts config` writes `webapp/config.json`: `release/config.json`, with `config.local.json`
       merged over it (objects key by key, anything else replaced) and the variable's key over both. It prints "GIF
       search is on in this build" with the key's source, or warns that GIF search is off and builds anyway, so forks
       and contributors can build without a key. `apps/desktop/webapp/config.json` is what went into `webapp.asar`.
    4. `git status` must show neither `config.local.json` nor a change to `release/config.json`. `variant.test.ts` fails
       if the tracked config ever holds a GIPHY key.
- **Third-party notices** (2026-11-24): `apps/desktop/telement/notices/generate.ts` writes
  `telement/release/THIRD-PARTY-NOTICES.txt` (ignored by git) from what the web and desktop apps bundle, and ends the
  build if anything would ship without a license text. Packing stops without the file (`beforePack` in `packaging.ts`),
  also in the Linux container, which uses the one generated on the host.
- **Size** (2026-11-29): webpack never clears `apps/web/webapp`, so `apps/desktop/telement/webapp.ts` copies only the
  current build: the bundle `index.html` loads, the translations `i18n/languages.json` names, and in
  `widgets/element-call` the files the installed `@element-hq/element-call-embedded` has (`webapp.test.ts` fails if
  webpack's copy of it moves). The notices are found through the source maps; the script then deletes them and the
  `sourceMappingURL` comments pointing to them, so DevTools asks for no missing files. A Mac app of one architecture
  keeps only that architecture's seshat build, and the DMG is LZFSE (`ULFO`). On 1.12.36 arm64 this took `webapp.asar`
  from 243 to 106 MB, the installed app from 592 to 455 MB (564 to 434 MiB), and the DMG from 209 to 169 MB (UDZO would
  be 171 MB). The zip stays at `normal` compression: `maximum` saved 0.3% and took eight times as long.
- **ASCII** (2026-11-24): stylesheets and scripts are built in ASCII (the `asciiCss` PostCSS plugin and Terser's
  `ascii_only`), so they read the same in any encoding. Nothing states the encoding of a file inside the `.asar`, and a
  zero-width space in the shared components' stylesheet showed as "â€‹" before a message's checks.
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
- **Windows** (2026-11-29): built on a Mac, unsigned. Once,
  `pnpm install --filter=element-desktop --frozen-lockfile --os win32 --os darwin --cpu x64 --cpu arm64` adds seshat's
  Windows builds, which a Mac install skips. Then
  `apps/desktop/telement/build.sh --reuse-web --win nsis zip --x64 -c.npmRebuild=false` makes the installer and the
  portable zip; native modules can't be rebuilt for Windows on a Mac. Upstream's `afterPack` keeps only
  `seshat-win32-x64`, which loads `VCRUNTIME140.dll`. Electron doesn't ship it and a clean Windows lacks it; without it
  the app starts without search in encrypted rooms, as releases before 1.12.37-1 did. For `--win`, `build.sh` extracts
  it from Microsoft's Visual C++ Redistributable (`telement/windowsRuntime.ts`, both pinned by checksum), and
  `packaging.ts` puts it next to the search module, where Node looks for it (2026-12-11). It is Microsoft's file under
  Microsoft's terms: it may ship unmodified as part of the app, from someone with a Visual Studio license (the free
  Community edition covers open source and individuals), so git doesn't have it and the third-party notices state its
  terms. `pkcs11js` is compiled on install for the installing system, so `packaging.ts` removes it from apps for another
  platform; the app starts without it but can't sign the user's identity with a smart card (X.509, which needs an `x509`
  section in the config; Telement's has none). Upstream signs with signtool only when `ED_SIGNTOOL_SUBJECT_NAME` and
  `ED_SIGNTOOL_THUMBPRINT` are set, so nothing is signed and SmartScreen warns. The installer uses electron-builder's
  NSIS 3.12 toolset (`toolsets.nsis` `1.2.1`, still marked beta), whose `makensis` has an arm64 build; the default
  toolset's NSIS 3.0.4 is x86_64 only and needs Rosetta. electron-builder writes the exe's icon and version information
  itself, so the `winCodeSign` toolset, only for signing, isn't downloaded.

### What makes it Telement

- `apps/desktop/telement/release/build.json` is the build variant: app ID `dev.hloth.telement`, product name Telement,
  Linux package `telement-desktop`, and the single URL scheme `dev.hloth.telement`. Electron derives the profile
  directory from the product name (`~/Library/Application Support/Telement` on macOS).
- Desktop used to register `element://` at runtime whatever its variant said. It now registers only the variant's
  schemes; the second counts as the legacy `scheme://` form, and Telement has none.
- `apps/desktop/telement/release/config.json` is the web app config embedded in Desktop. Compared with Element's
  (`element.io/release/config.json`) it keeps the matrix.org homeserver, Element's identity server (`vector.im`) and
  integration manager (Scalar), replaces Element's update feed with Telement's (`update_base_url`, see
  [updates](#updates)), and drops crash report upload (`bug_report_endpoint_url`, so no "submit debug logs"), PostHog
  analytics, the map tile key (location sharing maps then only work on homeservers that advertise a tile server),
  Element's terms and privacy links, and two entries that change nothing (`show_labs_settings: false`, the default, and
  `setting_defaults`' `RustCrypto.staged_rollout_percent`, which nothing reads). Like Element's, it names the homeserver
  with both `default_server_name` and `default_server_config` (2026-11-29). The first is deprecated and logs a developer
  console warning on every start, but without it a start with no session and no network names the server
  `matrix-client.matrix.org` on the login page instead of matrix.org: the app takes a `server_name` from the server
  config only once the homeserver has answered.
- `web_base_url` and `help_url` keep Element's defaults (`app.element.io`, Element's help center) until Telement hosts
  its own. `web_base_url` is used for Jitsi widget links and links copied from inside the app.
- `apps/desktop/package.json` sets the product name, so `pnpm start` in `apps/desktop` uses the Telement profile and
  never opens Element Desktop's data. It also sets the publisher (`Viktor Shchelochkov <hi@hloth.dev>`), homepage and
  repository shown in installer metadata.
- `apps/desktop/telement/packaging.ts`, called from `electron-builder.ts` for the `telement-desktop` variant, sets what
  the variant JSON can't: the deb's recommendations (none), synopsis, description, copyright file and the version of
  another release on an upstream version (see [versions](#versions-and-release-tags)), the license files in `resources`,
  what only the tar.gz holds (`install.txt` with a desktop file and icon, since the tarball has no installer), the DMG's
  format, the NSIS toolset, and an `afterPack` that removes the other Mac architecture's seshat build before upstream's
  `afterPack` removes other platforms' (it keeps both Mac ones for universal apps), removes `pkcs11js` from apps for
  another platform than the building system's, and adds the [media helper](#media-helper). The deb depends on
  `libasound2t64 | libasound2`; otherwise apt takes OSS's emulation on Ubuntu 24.04 and the app doesn't start.
- macOS asks for the camera and the microphone in Telement's words (2026-12-02): `packaging.ts` sets the app's
  `NSCameraUsageDescription`, "Telement uses the camera for video messages and calls.", and
  `NSMicrophoneUsageDescription`, "Telement uses the microphone for voice and video messages and calls.", in place of
  Electron's "This app needs access to the camera". The entitlements were already there for calls. Two `ipcCall`s let
  the web app explain a refused camera: `getMediaAccessStatus` (macOS and Windows, from `systemPreferences`; "unknown"
  on Linux) and `openMediaPrivacySettings`, which opens System Settings › Privacy & Security › Camera or Microphone on
  macOS (see [video messages](#video-messages-round-video-notes)).
- The deb's synopsis is "Telegram-style Matrix client based on Element", with two sentences under it (2026-11-29).
  electron-builder takes the deb's description from the variant's, which is also the desktop file's `Comment`, so the
  longer one goes to fpm as a second `--description`, the one fpm keeps.
- Telement as a whole is licensed under AGPL-3.0-only (2026-11-24): many upstream files are "AGPL-3.0-only OR
  LicenseRef-Element-Commercial", so the GPL-3.0 option of other files isn't available for the app. The packages ship
  `LICENSE-AGPL-3.0`, `COPYRIGHT`, `THIRD-PARTY-NOTICES.txt` (about 750 KB: the npm packages, 522 Rust crates, under
  Apache-2.0 where they offer it, the fonts, SQLCipher, OpenSSL and data) and `THIRD-PARTY-LICENSES` with the LGPL-3.0
  and GPL-3.0 that diff-dom needs, which the credits in Help & about name (LGPL-3.0 section 4c).
- `apps/desktop/src/telement/variant.test.ts` checks the variant, the config and the packaging: no Element URL schemes
  or services, the homeserver config, the OAuth rules below, the deb's dependencies and description, the license files,
  the tar.gz files, the DMG's format, the NSIS toolset, no electron-updater configuration for Windows, the seshat builds
  each app keeps, the apps that keep `pkcs11js` and the media helper each app gets. The upstream merge must keep
  `electron-builder.ts`'s `libasound2` line, its `afterPack` and the call to `configureTelementPackaging`, and
  `updater.ts`'s and `ipc.ts`'s updater from `src/telement/autoUpdater.ts`; the desktop file in `telement/release` must
  follow the one electron-builder makes for the deb.

### Updates

From 1.12.37-1 (2026-12-07), Desktop updates itself from Forgejo's latest release; earlier versions have no feed and
are updated by hand once. From the version after 1.12.37-1 (decided 2026-12-12, the user's design), it installs only
releases signed with Telement's own minisign key.

- **Finding a release:** `update_base_url` in `telement/release/config.json` is Forgejo's latest release API,
  `https://git.hloth.dev/api/v1/repos/valegram/telement/releases/latest` (the newest non-draft, non-prerelease).
  `src/telement/forgejoUpdater.ts` reads its tag (`telement-v<version>`) and, when that version is above the app's by
  its four numbers, takes this platform's file: `telement-v<version>-macos-arm64.zip`, `-macos-x86_64.zip` or
  `-windows-x86_64-setup.exe`. A release whose file has no `.minisig` beside it is refused.
- **Checking it:** the file and its `.minisig` download to the profile folder's `Updates`, checked against the sizes
  Forgejo lists. The media helper's `verify` command (`native/telement-media/src/verify.rs`, the `minisign-verify`
  crate, as Electron's BoringSSL lacks BLAKE2b for minisign's signatures) checks the signature against the app's
  built-in public key (`src/telement/updateKey.ts`, the second line of `telement/release/minisign.pub`) and that its
  trusted comment names the file (`file:<name>`), so a release signed under another version's name fails. A failing
  file is deleted and reported as an error; nothing else installs it. Forgejo alone can't push an update: a stolen
  account or token has no signing key. A tag's signature would prove nothing about the binaries, as the builds aren't
  reproducible.
- **macOS:** the verified zip goes to Electron's updater (Squirrel.Mac) from a server on 127.0.0.1 that serves only a
  feed in Squirrel's JSON format and that zip, so Squirrel still checks that the new app is signed with the same
  Developer ID. The update counts as downloaded once Squirrel has it ready.
- **Windows:** the installer is NSIS, which Electron's updater doesn't know. After the app quits, the updater runs the
  verified installer silently (`--updated /S --force-run`), as electron-updater did up to 1.12.37-1; it installs per
  user, so nothing asks for admin rights. Only an app with `Uninstall Telement.exe` beside it updates: the app unpacked
  from the zip doesn't, as the installer would add a second copy.
- Both check 30 seconds after start, then hourly, and at once on "Check for update" in Settings › Help & about. The
  update downloads in the background, then the update toast offers it; "What's new?" shows the release's notes (its
  text above the checksums). Update restarts into it; quitting also installs it.
- **Installs up to 1.12.37-1** read the latest release's feeds `telement-macos-arm64.json`, `telement-macos-x86_64.json`
  and `telement-windows-x86_64.yml` under `https://git.hloth.dev/valegram/telement/releases/download/latest/`
  (Squirrel.Mac on macOS; on Windows electron-updater, which checks the installer's SHA-512 in the feed). Every release
  keeps these feeds until nobody runs those versions, so they update once, to a version that checks signatures.
  `src/telement/updateFeed.ts` and `release.test.ts` keep how they read them.
- **Linux:** Electron has no updater there. The deb is in the valegram organization's Forgejo apt repository
  (distribution `stable`, component `main`), which apt updates with the rest of the system:

    ```sh
    sudo curl -fsSL https://git.hloth.dev/api/packages/valegram/debian/repository.key -o /etc/apt/keyrings/telement.asc
    echo "deb [signed-by=/etc/apt/keyrings/telement.asc] https://git.hloth.dev/api/packages/valegram/debian stable main" | sudo tee /etc/apt/sources.list.d/telement.list
    sudo apt update && sudo apt install telement-desktop
    ```

    Forgejo signs the repository with a key it keeps for the organization. The tar.gz doesn't update.

    From 2026-12-12, publishing a release adds its deb, as zgz-transport publishes its packages:
    `.forgejo/workflows/apt.yml` runs on a single-use Hetzner machine of the
    [Forgejo Actions orchestrator](https://git.hloth.dev/hloth/forgejo-actions-orchestrator) (its config on
    git.hloth.dev lists `valegram/telement`, `max_vms = { hetzner = 1 }` and the machine
    `["debian", "4c8g", "hetzner"]`). It builds nothing: it reads the release's PGP-signed checksums from the release
    text (`.forgejo/scripts/release-checksums.py`), checks them against the key pinned by fingerprint in
    `.forgejo/release-signing-key.asc`, downloads the deb, checks its SHA-256 and that it is `telement-desktop` of the
    tag's version, and uploads it unless the repository's index lists that version. Its shell drops the runner's
    tokens; only the upload step gets `PACKAGES_TOKEN`, the `write:package` token of a bot user in valegram (the user's
    choice, as Configs advised: a token of the user's own account could write to every package namespace they reach).
    Rerun it for a tag with the workflow's Run workflow button.

- **Releasing:** put the release's files, under release names (`telement-v<version>-macos-arm64.zip` and so on), in
  one directory and run `node apps/desktop/telement/release.ts <directory> --notes <file>`. It refuses a version
  without the release number or a missing file, signs every file with minisign (`--minisign-key`, default
  `~/.minisign/telement.key`, password asked once), checks each signature against `telement/release/minisign.pub`, and
  writes the three feeds for older installs (the files' URLs under the release's tag, the installer's SHA-512 and size,
  the notes). It lists what to attach: the files and their `.minisig`s, then the feeds last, so `latest` never names a
  file that isn't there yet. Attach electron-builder's `<setup>.exe.blockmap`, if any, as
  `telement-v<version>-windows-x86_64-setup.exe.blockmap`. The apt workflow uploads the deb once the release is
  published; the script ends with the `curl` that does it by hand.
- **The signing key** (2026-12-12, as Configs advised): a password-protected minisign key for Telement only, kept
  offline on the Mac that makes releases next to the PGP key, backed up beside the PGP key's backup, never in CI.
  `telement/release/minisign.pub` holds the public key and its key ID, 3CA35A5A2B6C2ACC, which `updateKey.ts` must
  match (a test checks it). Installed apps trust only their own key, so a new key ships in a release signed with the
  old one.
- **Testing an update before publishing it:** build and install the release. Build the same commit as the next version
  (both `package.json` versions, uncommitted), put its files in a directory under release names, sign them with
  `minisign -S -s ~/.minisign/telement.key -m <files>` and serve the directory with a `latest` file shaped like
  Forgejo's answer (`tag_name`, `body`, `published_at`, and `assets` with each file's `name`, `browser_download_url`
  under the server, and `size`). Put `{ "update_base_url": "http://<address>:8765/latest" }` in the installed app's
  local config (`config.json` in `~/Library/Application Support/Telement` or `%APPDATA%\Telement`), which Desktop
  applies over its own. Start the installed app: within a minute the update toast offers the next version; Update
  restarts into it, and Help & about shows it. Use `localhost` on the Mac and the Mac's address from Windows; sign the
  Mac test build (notarizing isn't needed). Delete the local config afterwards. Update starts the new app without
  command line options, in its default profile; with `--profile-dir`, quit instead, which also installs the update, and
  start it again. For older installs' feeds, `release.ts <directory> --file-base http://<address>:8765/` writes feeds
  pointing at the server, without signing. Tried on 2026-12-11 with the feeds: the signed 1.12.37-1 for macOS and the
  installed one on a clean Windows 11 each found, downloaded and installed a local 1.12.37-2; on Windows it took half a
  minute from Update to the new version, with no SmartScreen or admin prompt, and Defender found nothing. Tried on
  2026-12-12 with signatures, on the Mac: a signed 1.12.37-90 refused a 1.12.37-91 with a garbled signature ("Invalid
  encoding") or a well-formed wrong one ("The signature verification failed"), deleting the download each time. It then
  took the one signed with the release key, reported it ready once Squirrel had it, and was 1.12.37-91, still signed,
  two seconds after quitting. The signed updater's Windows path hasn't run on Windows yet. An update downloaded while
  nobody is signed in shows its toast at the next hourly check, as signing in clears the toasts.

### Media helper

Since 2026-12-07, Desktop compresses pictures and GIFs before sending with `telement-media`, a Rust program in
`apps/desktop/native/telement-media`, instead of the web app's JavaScript or WebAssembly.

- **What it does:** `telement-media image <in> <out>` applies a still picture's EXIF orientation, scales it to at most
  2560 pixels on the longer side (Lanczos3) and re-encodes it as a progressive JPEG at quality 85 when opaque (also
  when its alpha channel is opaque everywhere, as screenshots' often is), else as a PNG. It keeps the color profile and
  drops other metadata. Animated PNGs and WebPs, GIFs and unknown formats exit with 3, so the file goes as it is.
  `telement-media gif <in> <out>` re-encodes a GIF with gifski (quality 80, lossy 60, motion 60), keeping each frame's
  delay (0 or 1 hundredths becomes 10, as browsers play it) and the loop count. `telement-media frames <in> <out>`
  encodes raw RGBA frames with their durations as a GIF, for animations that Chromium decodes, such as the MP4s
  Telegram sends as GIFs (format in `src/frames.rs`). Each prints the output's width, height, size and type as JSON;
  exit 1 is a failure, 2 wrong arguments.
- **Measured** on six trending GIPHY originals: 5.9 MB → 2.3 MB, 3.3 MB → 1.3 MB, 577 KB → 163 KB, 388 KB → 241 KB and
  236 KB → 49 KB, each under 0.4 s on an M-series Mac; a 779 KB one came out at 803 KB and goes as it is. A 1280 × 720
  screenshot of about 1.1 MB becomes a JPEG of about 190 KB; an already compressed JPEG photo and a PNG with
  transparency came out larger and go as they are.
- **Keep the smaller:** the web app's `src/telement/media/compressForSending.ts` calls the platform's `compressMedia`
  (an `ipcCall` that `src/telement/mediaHelper.ts` answers in the main process through a temporary directory; 60 s for
  a picture, 120 s for a GIF, files over 200 MB skipped) and sends the helper's file only when it is smaller, renamed
  for its type (`Screenshot.png` → `Screenshot.jpg`). Files the user sends are compressed before their upload starts
  (see Compress images). A GIF from GIPHY is compressed while the upload bar says "Preparing GIF…", and the user's GIFs
  keep the sent copy; GIFs resent from the user's GIFs aren't compressed again. The device setting `Media.compress`
  (on) turns it off.
- **Compress images** (2026-12-07, the user's picks from the media compression picks page): `UploadConfirmDialog`
  shows a "Compress images" checkbox (`StyledCheckbox`, Compound's) in the footer's start slot, as Telegram Desktop's
  send dialog does, for a still picture or a GIF on Desktop (`canCompress`: not in a browser, not for video, audio and
  other files, not for an animated PNG or WebP). It reads and sets `Media.compress`, so each device remembers the last
  choice. While it is ticked, `useUploadCompression` has the helper compress the file as the dialog opens; the file
  line shows its size, then "4.82 MB → 412 KB" once the copy is ready, or only the size if the copy isn't smaller.
  Upload passes the dialog's file to `ContentMessages` (the fourth value of its `onFinished`): the copy, awaited if
  Upload comes first, or the original when unticked, so nothing is compressed twice. Unticking shows the original's
  size again and keeps the copy for ticking again. Files after "Upload all" skip the dialog and follow `Media.compress`.
- **Building:** `build.sh` runs `node telement/native.ts`, which builds the helper for every target Telement releases
  into `native/bin/<os>-<arch>` (ignored by git): `mac-arm64` and `mac-x64` with cargo (macOS 12 and later);
  `win-x64` (`x86_64-pc-windows-gnu`) and `linux-x64` (`x86_64-unknown-linux-musl`, a static binary for any
  distribution) cross-compiled on the Mac with cargo-zigbuild. It needs rustup's four targets,
  `cargo install cargo-zigbuild` and zig, and takes about six minutes the first time, seconds after. The `afterPack`
  in `packaging.ts` puts the build for the app's platform and architecture in its `resources`, where the Mac app's
  signing signs it with the app. Packing stops if the build is missing, also in the Linux container, which uses the
  host's build. `TELEMENT_NATIVE_BIN_DIR` points packing at other builds. `pnpm start` finds the helper in
  `native/bin` or the crate's `target/release`.
- **Licenses:** gifski is AGPL-3.0-or-later and its libimagequant GPL-3.0-or-later. Both fit Telement, AGPL-3.0-only
  as a whole (see [what makes it Telement](#what-makes-it-telement)); a fork wanting another license for its Desktop
  builds must leave the helper out. The helper's 127 crates are in `crates.json` under `telement-media@<version>`,
  recorded with `node telement/notices/crates.ts telement-media@<version>` (which replaces only the packages given).
  gifski's license text, missing from its crate, is `telement/notices/texts/gifski.txt`, from gifski's repository.

### Keychain on macOS

- Electron keeps the safeStorage key (for the session and encryption keys) and Chromium's cookie key in the keychain
  item "Telement Safe Storage". Only the build that created it reads it without a password prompt; a differently
  signed build, such as a local unsigned one, gets one.
- Upstream handles a denied prompt badly: the prompt repeats, its Linux keyring dialog then offers only "Use no
  encryption", and its "Clear data and reload?" keeps the unreadable item, which prompts on every launch. Reported as
  [element-web#35886](https://github.com/element-hq/element-web/issues/35886), fix proposed in
  [element-web#35995](https://github.com/element-hq/element-web/pull/35995).
- When encryption is unavailable on macOS, Telement checks whether its keychain item exists, reading only its
  attributes, which never prompts. If so, a dialog offers Quit or "Clear data and restart", which deletes the item with
  `security delete-generic-password` (allowed without read access) and the app's data, then relaunches with a new key
  (`src/telement/safeStorageKeychain.ts`).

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

- `telement/branding/generate-icons.sh` renders every app icon from `telement/branding/icon.svg` (needs `rsvg-convert`
  and ImageMagick 7), byte-for-byte reproducibly.
- The icon is a white "T" on a blue gradient. To change it, edit `icon.svg` and run the script.
- The script overwrites upstream's icon files in place: `apps/desktop/build/icon.*`, `install-spinner.gif`,
  `apps/web/res/vector-icons/*.png`, `element-app-logo.png`, and both `element-logo.svg` files (the web theme's and the
  mobile guide's). If an upstream merge conflicts on one, keep ours and rerun the script.
- Round icons have transparent corners everywhere, like upstream's. Only the macOS icon (`icon.icon`) is a full
  square, as macOS cuts its own shape.
- The login page shows `vector-icons/1024.png` through `branding.auth_header_logo_url` in the config.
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
- Built and checked on 2026-11-17: the signed and notarized macOS arm64 app, and Linux x64 `deb` and `tar.gz`. Windows
  has only the unsigned installer and zip built on a Mac (2026-11-29), checked by their files. The installer has run on
  Windows only in the 2026-12-11 update test on a clean Windows 11 (see [Updates](#updates)); the zip has never run on
  Windows.
- [Updates](#updates) (2026-12-07) are covered by unit tests, which read the feeds as electron-updater does, and by
  local update tests: with the feeds on macOS and Windows (2026-12-11), with signatures on macOS only (2026-12-12). No
  published release has updated an installed app yet. The apt repository serves 1.12.37-1.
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
1.11.102 (2025-05-30 to 2025-06-06). Upstream has since replaced most of the code it changed: the legacy room list was
removed in 2026-07 ([element-web#34040](https://github.com/element-hq/element-web/pull/34040)), and
`MessageActionBar`, the event tile and the emoji picker moved to shared-components.
It is a source of ideas, not of code.

Already possible without code changes:

- One mixed chat list without sections: built in, as Telement removed the sections settings. Sorting defaults to
  recent activity.
- A "new chat" button next to search: the new room list header has a compose menu. The `UIComponent.exploreRooms`
  customisation hides Explore.
- Bubble layout, large images, all rooms in Home: the `layout`, `Images.size` and `Spaces.allRoomsInHome` settings.

Worth re-implementing on current code:

| Feature                                                       | Code now                                                                                                                                                                  | Estimate | Upstream churn |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------- |
| Telegram-style chat tile (50 px avatar, 2-line preview, time) | `packages/shared-components/src/room-list/VirtualizedRoomListView/`, `apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts`                                         | 4–8 h    | high           |
| Chat wallpaper pattern                                        | `apps/web/res/css/structures/_RoomView.pcss`, plus `TimelineView.module.css` for the labs timeline                                                                        | 2–4 h    | low            |
| Context menu on right-click anywhere in a message             | `EventTileView.tsx` in shared-components                                                                                                                                  | 1 h      | high           |
| Bubbles: own messages on the right without an avatar          | `EventTileView.module.css` custom properties                                                                                                                              | 1–2 h    | high           |
| Composer: attachments on the left, mic in place of Send       | `apps/web/src/components/views/rooms/MessageComposer.tsx`; `AttachButton.tsx`, `TelegramComposerActions.tsx`, `ComposerRecorder.tsx` in `apps/web/src/telement/composer/` | 8–12 h   | medium         |
| Emoji/stickers tabs in one popover                            | `ComposerDrawerButton.tsx`, `ComposerDrawer.tsx` in `apps/web/src/telement/composer/`                                                                                     | in above | medium         |
| Shortcode tooltip on emoji in the picker                      | `packages/shared-components/src/core/EmojiPicker/Emoji.tsx`                                                                                                               | 0.5 h    | low            |

Matrogram's `src/utils/Reaction.ts` (commit `cfcb1f0b78`) can be reused nearly as-is. Its other code is reference
only.

Do not repeat:

- Deleting the message action bar or the chat tile hover menus, the keyboard and touch path to reply, react and edit.
  Restyle them instead.
- Removing encryption indicators or presence badges without showing them elsewhere.
- Replacing the voice recorder with the video recorder; untranslated strings; missing copyright headers.
- Adding Telegram's wallpaper images without a source and license notice (see [chat wallpapers](#chat-wallpapers)).

## Roadmap notes

### Next version

Asked for on 2026-12-11 for the version after 1.12.37-1. The user's picks of 2026-12-12 on
https://claude.ai/artifact/B77Bpn4Arj95B1PLDnEvgj (P1 b, P2 a, P3 a, P4 a, S1 a, S2 a, K1 a, K2 a, with notes):

- **Player** (P1 b, "the same as any other Telement sticky pane"): a pane under the chat's header, styled like the
  pinned messages banner (height, padding, background, border, shadow, hover gray while hovered), with play/pause,
  previous, next, the sender and "Voice message" or "Video message", the speed, close, and a thin draggable progress
  line; the sender opens the message. Voice and round video messages keep playing in other chats, screens and spaces,
  where the pane sits at the top of the main area; a round video whose message is out of view floats as a 200px circle
  that can be dragged to a corner. The speed is Telegram's menu (P2 a): a slider from 0.2× to 2.5×, the value as "1.5x",
  Set to default, gray at 1×; the pills on the messages go. After one ends, the chat's next voice or round video message
  plays, skipping text, up to the newest, each counted as listened to (P3 a). No volume control (P4 a). Media keys and
  Now Playing control it; close stops it.
- **⌘F** always opens and focuses the chat's search bar; with no chat open it does what ⇧⌘F does. Element's "Ctrl+F
  searches the room" setting goes, and in a browser ⌘F no longer opens the browser's find (S1 a). **⇧⌘F**, also
  Edit › Find in Desktop's menu, focuses the chat list's search field.
- **Search field** (S2 a): a real field over the chat list. Focusing it swaps the list for results: before typing,
  recent chats and searches; while typing, chats and contacts, then public rooms and people (5, more on click), then
  messages from all chats, each opening its chat at the message. Escape clears, then closes. The "Search all rooms /
  Search this room" toggle goes; ⌘K stays the quick switcher; no media tabs, as Matrix search can't filter by type.
- **Sharing sticker packs** (K1 a): Share pack in the pack sheet's "…" menu, after a confirmation that the pack and the
  owner's Matrix ID become public, moves the pack into its own public room that only its owner can change. Stickers
  sent from it name it (MSC4459), Copy link gives a matrix.to link, Stop sharing makes the room invite-only. Opening
  someone's shared pack doesn't join its room (K2 a; the user's note: joining would show who added it): sharing also
  uploads a snapshot of the pack to the media repository, which stickers and links name, so Telement previews and
  copies the pack from the snapshot; only the sharer's server sees the viewer's server fetch it. Other clients join
  the room as usual. Stickers already sent keep saying the pack isn't shared, now "Ask <name> to share this pack"; a
  sticker sent from a copy of a public pack names the original.

### Chat wallpapers

- Matrogram's images are byte-identical to `src/assets/chat-bg-pattern-light.png`, `chat-bg-pattern-dark.png` and
  `chat-bg-br.png` in Telegram Web A ([Ajaxy/telegram-tt](https://github.com/Ajaxy/telegram-tt)) at commit `dc69997bd3`
  (2022-05-30). Telegram Web A replaced them on 2026-01-13 with `src/assets/pattern.svg`.
- That repository is GPL-3.0-or-later (its `package.json`; its LICENSE file is the GPL-3.0 text), with no separate
  license for its assets, so Telement uses them under GPL-3.0-or-later. GPL-3.0 section 13 allows combining them with
  Telement's AGPL-3.0 code; the image files stay GPL-3.0-or-later. The packages already ship LICENSE-GPL-3.0 in
  `THIRD-PARTY-LICENSES` (2026-11-24).
- The GPL grants no trademark rights: Telement's branding has no Telegram name or logos, and the UI says "wallpaper".
- Shipped (2026-12-02): `pattern.svg` from master `f67802b364` (added in `195fce1865`, unchanged since), unmodified, in
  `apps/web/res/img/telement/wallpaper/` with `NOTICE.md` (source, commits, SHA-256, license, no changes). Webpack emits
  it as `img/telement/wallpaper/pattern.<hash>.svg` (507 KB, 181 KB gzipped). The desktop notices generator doesn't find
  vector images itself, so `overrides.ts` names it: a "Chat wallpaper pattern" entry in `VENDORED_WORKS`
  (GPL-3.0-or-later, `texts/chat-wallpaper-pattern.txt` and the GPL) and an `origins` pattern.
- Built (2026-12-02), as picked on the picks page (`.telement-picks/wallpapers/`, ids `wp-*`):
    - **Choosing:** Settings › Appearance has a "Chat wallpaper" group under Theme: six tiles (Blue, Meadow, Lavender,
      Peach, Pattern only, None), each previewed in the current theme, in a keyboard radio group
      (`ChatWallpaperPickerView`). The device-level setting `ChatWallpaper.preset` starts at `none`, so nothing changes
      until a wallpaper is chosen. Settings search finds the group.
    - **Presets** (`packages/shared-components/src/telement/wallpaper/presets.ts`): light versions blend the pattern in
      black into a four-color gradient at 50% (soft light): Blue `#d9e8f7 #9fc3ea #c9def3 #b4cbe9`, Meadow (Telegram's
      `#dbddbb #6ba587 #d5d88d #88b884`), Lavender and Peach. Dark versions cut the doodles out of the page's color over
      the gradient dimmed to 70% (Blue `#1c3a5c #2b5784 #12263d #3d6a97`, Lavender, Peach); Meadow's is Telegram Web A's
      purple-pink gradient through black at 50%. Pattern only draws the doodles over the page's color, black at 7% or
      white at 5%.
    - **Where:** behind the room's timeline, its search results and the thread panel, whose messages lose their card
      color. Not behind the header, composer, room list or the right panel's other cards. Bubble layout only: modern and
      IRC messages have no bubbles to stay readable on it (the group's description says so).
    - **Drawing:** `ChatWallpaperView` is the timeline container's first child, under its content (`:has()` isolates the
      container), so messages scroll over a still wallpaper. The gradient is Telegram's four-point blend (weights
      `(0.92 − distance)³` after a slight swirl, eight places the colors step around), painted into a 64 × 64 canvas
      and stretched. Both the light and dark versions are painted and the theme's class picks one, so a theme switch
      costs nothing. The pattern is a CSS mask, a fixed 760px tile repeated from the middle, rasterized once per screen
      density.
    - **Readability** on the colored presets: dates (and the floating date), informational rows, collapsed event
      summaries and their "Collapse", the typing notice, the new room's intro text and the end of search results sit on
      frosted pills: the page's color at 60% (55% in dark themes) over `blur(12px) saturate(160%)`. Pills are 24px tall
      for 13px text (4px above and below the line, 8px at the end; a 14px avatar is 5px from the start, top and bottom),
      rounded by half their height, start on the bubble column and are 4px apart. Text is the primary color, times
      `gray-1100`, links underlined in the text's color, all 4.5:1 or more over each preset's darkest color under a
      doodle (its brightest in dark themes). The typing notice keeps its avatars in the avatar column. Other people's
      bubbles are white in light themes. Pattern only keeps the plain page's look.
    - **Marks on the wallpaper** (2026-12-02): times on the wallpaper (beside a video message, under a sticker, under
      large emoji) and a video message's length use the same pills in place of the dark badges (black at 55%, which
      nearly vanished on dark Blue): 24px tall, the text 4px from the top and bottom and 8px from the ends, in the
      primary color, opaque with Reduce transparency. A picture's time stays a dark badge over the picture.
    - **Motion:** sending a message, sticker or poll in a timeline moves its gradient one step over 0.5 s (ease-out,
      repainted only while it moves); reactions, edits and redactions don't, and reduced motion keeps it still.
    - **Accessibility:** high contrast themes and forced colors draw no wallpaper and keep the default pills and
      bubbles; Reduce transparency keeps the wallpaper and makes the pills opaque (the page's color, the raised gray in
      dark themes).
    - **Tests:** presets, gradient math and both views (shared-components, with stories), the view models (unit),
      `ChatWallpaper.test.browser.ts` (pills' and marks' geometry, contrast, themes, high contrast, forced colors,
      Reduce transparency) and `playwright/e2e/wallpapers/wallpapers.spec.ts` (choosing Blue, room and thread, one step
      on send, a video message's and a sticker's marks).
- Later: sender names sit on the wallpaper above the bubbles (Telegram draws them inside); the right panel's timeline of
  video rooms and the labs timeline have no wallpaper; per-chat wallpapers would need a Telement account data event;
  dark pills are nearly the canvas's color, as picked; the mention band is opaque over the wallpaper.

### Video messages (round video notes)

- Matrogram's prototype (`00a36c621c`, `416351657b`) is not a usable base: it labels WebM recordings as `video/mp4`,
  mixes up seconds and milliseconds in the duration, doesn't crop to a square, sends no thumbnail or size, and renders
  received notes as ordinary videos.
- [MSC4546 "Circles"](https://github.com/matrix-org/matrix-spec-proposals/pull/4546), open since 2026-09-17, marks an
  `m.video` with `"org.interferolog.circle": true` (stable key `m.circle`). The video must be 1:1, 512×512 recommended.
  Clients without support show a normal video. No other shipping client reads or sends either key (2026-12-02):
  Element X, Cinny, FluffyChat and gomuks show a note as an ordinary video, and the Telegram bridge sends it to Telegram
  as one.
- mautrix-telegram marks bridged Telegram round videos with `info["fi.mau.telegram.round_message"]: true`.
- Decided (2026-11-11): Telement sends `"org.interferolog.circle": true` and renders a video as a circle when it carries
  either MSC4546 key. It ignores the mautrix-telegram flag, so bridged Telegram notes stay ordinary videos. Recording
  works like Telegram: a click on the composer's voice button toggles between microphone and camera; pressing and
  holding records, dragging up locks, dragging left cancels and releasing sends, up to 60 seconds.
- Decided (2026-12-12, the user): a note is known by its flag on an `m.video` alone, whatever file its body names, and
  its `info.mimetype` is trusted when it is a video's (and its thumbnail's a picture's). Element shows a video whose
  body names no file of a video type as a file, and other clients may send a note's body as "Video message"; Telement's
  own say "Video message.mp4". `validateImageOrVideoMimetype` lets such a note through (`telement/media`).
- Decided (2026-12-02, the user's picks on https://claude.ai/artifact/2SPg7H6WwATJEvyEjVbG9Z, see the decision log):
  Telegram for macOS's interface where it has one, with two exceptions. Cancelling stays Telegram mobile's drag to the
  left (Telegram for macOS cancels by letting go outside the round button), and a locked recording has no preview
  (Telegram for iOS and Android show one). A note playing with sound grows, as on Telegram for iOS.
- Decided (2026-12-02, follow-ups the user left to the defaults): the record button switches from the keyboard too, the
  pinned messages card shows video messages at 150px, and letting go too early says so. The shortcut is Ctrl+Alt+V,
  Cmd+Option+V on macOS: the "Alt+V" the user agreed to, with Ctrl or Cmd added. Alt+V alone types "√" on macOS and
  opens the desktop app's View menu on Windows and Linux (its menu's access key), Ctrl/Cmd+Shift+V pastes as plain text,
  Ctrl+Option is VoiceOver's modifier on macOS, and nothing in Element, Chromium or Electron uses Ctrl/Cmd+Alt+V. With
  Cmd held, macOS types nothing, but Option still changes the key's character ("√"), so `KeyBindingsManager` matches a
  letter typed with Option on macOS by the key's position. On Windows Ctrl+Alt is AltGr: layouts where AltGr+V types a
  character, such as "@" in Hungarian, Czech and Slovak, keep typing it and don't get the shortcut; the arrow keys on
  the button work everywhere.
- Built (2026-12-02):
    - **The record button** (`ComposerRecorderViewModel`, with the shared `RecordButtonView`, `RecordingRowView` and
      `VideoNoteCameraView`, hosted by `telement/composer/ComposerRecorder.tsx`) takes the send slot while the field is
      empty. A click switches between voice and video, which each device remembers (`VideoNotes.recordVideo`, voice
      first), and shows "Hold to record video. Click to switch to voice." (or the voice twin) for 3 seconds. Holding it
      0.35s without moving more than 4px records: an 80px accent disc in a 120px area replaces it, its center 18px up
      and left of the button's, 43px from the window's edges as in Telegram, with a ring growing with the microphone's
      level and a lock capsule 135px above it. Letting go sends. Dragging left moves the disc and the composer row's
      "‹ Slide to cancel", fading it, and cancels at 120px. Dragging up locks at 100px; the lock rises with the
      pointer while its capsule closes around it into a circle, always 6px from the icon (2026-12-11, the user's wish;
      it shrank in place before). A locked recording's disc is Send, and a click anywhere else asks "Discard this video
      message?" with Discard. Escape cancels and Enter sends a locked recording; Enter or Space on the focused button
      starts a locked recording. The arrow keys on the focused button switch between voice and video, as its tooltip and
      a status message say ("Press Enter to record video. Press an arrow key to switch to voice." or the voice twin).
      Ctrl+Alt+V, Cmd+Option+V on macOS (Settings › Keyboard › Room), switches from anywhere in the room or the thread
      while the button shows; the tooltip names the mode and screen readers hear "Switched to video messages". A
      recording under half a second is thrown away. Letting go before anything was recorded (camera or microphone still
      starting, or under half a second) shows a "Hold longer to record" toast, which quick presses keep up without
      repeating it. At 60 seconds a video message stops and waits, as if locked, for Send or a discard; nothing sends by
      itself.
    - **While recording** the composer's row shows Telegram's 14px accent dot, pulsing (steady with reduced motion and
      once stopped), the length as `0:05,42` and the hint in the middle; screen readers hear what is recorded and, every
      10 seconds, its length. A video message shows the camera centered over the timeline (not the composer), with the
      chat dimmed behind it as behind a dialog and the composer above the dimming (2026-12-11; not dimmed before): a
      264px circle on a soft shadow with a 4px accent ring 4.5px outside it, filling clockwise from the top over the 60
      seconds. The preview is mirrored; the recording isn't.
    - **Voice messages** use the same button, row, disc and lock, with the microphone. A locked one has Stop in the
      lock's place, which hands it to Element's voice tile for review (waveform, Delete, Send); Element's recorder still
      records, uploads and sends it, and its 15-minute limit also ends in the review.
    - **Recording** (`VideoNoteRecorder`) uses the camera and microphone chosen in Settings › Voice & video, with
      their automatic volume, echo cancellation and noise suppression. It asks the camera for a 512px square
      (`resizeMode: "crop-and-scale"`) and draws the circle in the middle of each frame on a black 512px square itself
      (2026-12-11): only the circle shows, so nothing around it may reach the file, and the encoder, the preview and the
      thumbnail never get it. The timeline shows notes 2% larger than their circle, as compression darkens the rim.
      Frames go through Chromium's breakout box (`MediaStreamTrackProcessor`, `MediaStreamTrackGenerator`, an
      `OffscreenCanvas`): Chromium's own crop only marks the square, and its encoder records the camera's size (720×720
      from a 1280×720 camera). The frames flow without the page drawing, so recording goes on in a hidden window; a
      browser without the breakout box gets a canvas drawn on each video frame. Recording starts after the camera's
      first 10 frames, which are often dark, or after a second at most. `MediaRecorder` records MP4 with H.264 at
      1 Mbit/s and a key frame every second, and AAC at 64 kbit/s, or Opus where Chromium has no AAC encoder (Linux). It
      never records WebM, which Apple's players can't play. The thumbnail is the first frame as a 512px JPEG, with a
      blurhash made with the circle's average color in the corners so the black doesn't darken it.
    - **Permission first** (2026-12-11, `recordingAccess`): switching to a mode and recording check whether its devices
      can be used, from the system on macOS and Windows and from the browser elsewhere, without opening them. A user not
      asked yet is asked then: the button switches once they allow it, and a recording starts only at the next press,
      after the hint about holding, as the system's question takes the pointer. A refusal is explained without the
      recording stage showing.
    - **Chromium's MP4 is fragmented**, with lengths only Chromium reads right: Firefox, Media3 (Element X Android) and
      others take the first fragment's length for the whole and can't seek. `flattenMp4` rewrites it without re-encoding
      into `ftyp moov mdat`, with each track's sample tables and lengths taken from the fragments (about 2ms for a
      minute; a few hundred bytes larger). AVFoundation, Firefox and ffprobe play and seek the rewritten files with
      their exact length. The event's duration comes from its samples.
    - **Can't record**: a refused camera or microphone shows "Allow the camera and microphone" with where to allow them:
      in Telement for macOS, System Settings › Privacy & Security, with Open System Settings (macOS asks only once);
      on Windows, the switch for desktop apps; in a browser, the site's settings. A restriction by something other than
      the user gets "Ask whoever manages it". No camera or microphone, a browser without MP4 recording and a busy camera
      have their own messages. Telement for macOS asks in its own words (see
      [what makes it Telement](#what-makes-it-telement)). Voice messages keep Element's dialogs.
    - **Sending** (`sendVideoNote`, `VideoNoteUpload`): an `m.video` with body "Video message.mp4" (a file name, which
      Element needs to show a video), `info` with `video/mp4`, the size, 512×512, the duration in milliseconds, the
      thumbnail and its blurhash, and `"org.interferolog.circle": true`; replies and threads as for any message, and
      `file`/`thumbnail_file` in encrypted rooms. The note shows in the chat at once as a local echo playing the
      recording from memory, with Telegram's 48px ring filling as it uploads and a cross, "Cancel sending", which stops
      the upload and removes it. A failed upload leaves it unsent, with Telement's failed mark; Resend uploads it again.
      One left unsent by an earlier session has lost its recording, and Resend removes it. A direct message not created
      yet gets the note once it exists, without an echo.
    - **In the chat** (`VideoNoteBodyView`, `VideoNoteBodyViewModel`) a note is a 280px circle without a bubble in every
      layout and whatever the size of pictures (narrower timelines shrink it). The pinned messages card caps it at
      150px, as it caps pictures; it plays there too, with a 24px muted mark and the length 4px from the corner. Its
      length is in a pill at its bottom left, the time and checks at its bottom right, and a 30px muted mark at its top
      while it loops. With "Autoplay video messages" on (the default), it loops silently while it is in the visible part
      of the timeline and the window is visible; otherwise, and under reduced motion, it shows its first frame and loops
      while hovered or focused. A click plays it with sound from the start: it grows to 360px, a thin white ring (3px,
      80%) fills from the top, and its pill counts up. It plays at the speed of voice messages (see
      [Behavior changes](#behavior-changes)) with its pitch kept, and loops silently at its own speed. Another click
      pauses it. Other audio, a voice message included, pauses it, and it pauses them. When it ends, the next voice or
      video message in the room or thread plays at the same speed, skipping other messages, up to the newest (the
      player, 2026-12-13; until then the chain stopped at a message of another kind). There is no unplayed mark. Since
      2026-12-13 the player renders the playing note (see [Behavior changes](#behavior-changes)), so it also plays on,
      floating, in other chats. Scrolled out of the timeline while it plays, it floats as a 200px circle 16px inside the
      timeline's top right corner and keeps playing; a click pauses it, dragging drops it in the nearest corner, which
      the next floating note takes too, and a cross on hover stops it. The circle's element moves to the page while it
      floats, as the timeline holds anything fixed in it (`container-type`) and a new element would restart the video.
    - **Elsewhere**: the room list, notifications, thread summaries, the pinned banner and the threads activity say
      "Video message" ("Leo: Video message" in groups). A reply quotes a note with a 30px round still and "Video
      message", in the timeline and in the composer's "Reply to" bar (a plain circle while media is hidden). Search
      results and the Forward dialog show the whole circle, the pinned messages card at 150px; export keeps the
      attachment.
- Measured (2026-12-02, Chromium's fake camera playing a drawn scene): a 16-second note is 302 KB (about 150 kbit/s); a
  real camera's noise pushes it toward the 1 Mbit/s cap, about 7.5 MB a minute. Not yet checked by hand: playback in
  Element X iOS and Android and FluffyChat, the macOS permission prompt's words and the Open System Settings button in a
  signed build, and recording on Linux (Opus) and Windows.
- Tests: unit tests for the recorder, the MP4 rewrite (with two Chromium recordings in `test/unit-tests/video-notes`),
  sending, the view models and the dialogs; browser tests recording from Chromium's fake camera and microphone and
  playing the rewritten files; shared-component view tests with real pointer drags; and
  `playwright/e2e/video-notes/video-notes.spec.ts` (record by holding, lock, cancel, keyboard, switching by the arrow
  keys and the shortcut, the toast after letting go too early, the pinned messages card; another user sees and plays the
  note). Element's voice message e2e tests hold the button.

### Stickers pane

- Element's only stickers came from the integration manager's sticker widget (`Stickerpicker.tsx`), which Telement
  deleted (2026-11-29) for its own packs. Neither Element Web nor matrix-js-sdk 45 supports image packs.
- [Spec v1.19](https://spec.matrix.org/v1.19/client-server-api/#image-packs) (2026-07) standardized MSC2545 image packs:
    - An `m.room.image_pack` state event holds one pack: the `state_key` is the pack ID, `images` maps shortcodes to an
      `mxc` URL plus image info, and `pack` holds the name, avatar and `usage` (`sticker`, `emoticon`).
    - `m.image_pack.rooms` account data enables packs from the listed rooms in every room.
    - No personal pack exists outside a room. The spec dropped account-data packs on purpose: a personal library is a
      private room of pack events. [MSC4476](https://github.com/matrix-org/matrix-spec-proposals/pull/4476) (open) adds
      a room type so clients can hide such rooms;
      [MSC4459](https://github.com/matrix-org/matrix-spec-proposals/pull/4459) (open) adds "add this sticker's pack"
      links.
- Cinny, FluffyChat and Nheko support packs only under the unstable names (`im.ponies.room_emotes`,
  `im.ponies.emote_rooms`, `im.ponies.user_emotes`), so Telement writes both the stable and the unstable names.
- One state event holds up to 64 KiB, about 430 stickers with size info, more than a Telegram pack.
- Pack images, pack events and account data aren't end-to-end encrypted, and `m.sticker` has no encrypted-file field, so
  stickers sent in encrypted rooms are unencrypted media, as with Element's sticker widget.
- No Matrix client renders Telegram's animated stickers (TGS/Lottie and WebM). Importing them means converting to
  animated WebP or GIF, which Element already plays, or keeping video, which only Telement plays (decided 2026-12-02,
  below).
- Options, with estimates that include tests and assume the emoji/stickers/GIF drawer exists:

    | Option                                                                       | Estimate | Sync and sharing                                                                                  | Trade-offs                                                                                                                                     |
    | ---------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
    | Native: one hidden private room of pack events, enabled through account data | 45–65 h  | All devices; packs shared with Cinny, FluffyChat and Nheko, whose packs show in Telement for free | Clients without MSC4476 list the pack room as a chat; stable and unstable names written twice; edits from two devices can overwrite each other |
    | Device-only library with zip export and import                               | 35–50 h  | None                                                                                              | Browser storage can be evicted; Telement-only format                                                                                           |
    | Custom account data                                                          | 30–40 h  | Telement only                                                                                     | Against the spec's direction; every change rewrites the whole library, racing between devices                                                  |

- Decided (2026-11-11): native, with zip export and import added later on top as a backup format (about 6 h).
- Decided (2026-11-29): the integration-manager sticker picker is removed from the composer and its code deleted.
- Decided (2026-11-29, the user's picks from the stickers design brief, by its decision numbers):
    - The pack room (D1 c): always named "Telement stickers" in English, with its topic, no avatar, tagged
      `m.lowpriority`; its encryption is left to the server.
    - Adding a pack (D8 c) copies it into the user's pack room instead of following it, so the owner's later edits don't
      arrive. Defaults set with the picks: a copy names its source in a namespaced `pack` field, so the source's sheet
      shows it as added; removing a copy deletes it with a toast and no confirmation; packs the user made have Delete
      pack with a confirmation; packs other clients enabled through `m.image_pack.rooms` still show, and Remove disables
      them; a pack Telement can't read shows only the sticker, with Add to favorites and "This pack isn't shared" (as
      D8 a).
    - Removing packs (D9 a): others' packs are removed with a toast and no confirmation, your own deleted after a
      confirmation; there is no archive.
    - The legacy personal pack of `im.ponies.user_emotes`: offered once as "Move to Telement's packs", which copies it
      into the pack room and then hides it, leaving its account data for other apps.
    - The Stickers tab: the strip holds Favorites, Recent, this room's packs, your packs, then "+" (D11 a); that "+" and
      a "Create a pack" row at the top of Settings › Stickers' pack list create packs (D2 a); five columns of 60px
      stickers in 64px cells (D13 a); without packs, a sticker glyph, "No sticker packs yet", a help line and Create a
      pack (D12 a); in an encrypted room, once per account, a dismissible line saying stickers aren't end-to-end
      encrypted (D18 a).
    - In chats (D5 a): Telegram's 208px box for every sticker, aspect-fit, at least 40px, without the bubble's rounded
      corners. A sticker replying to a message keeps the quote above it, as before (D15 b). The chat list shows
      "🥶 Sticker" from a sticker's emoji, else "Sticker" (D17 a).
    - The pack preview (D16 a): Telegram's 350px sheet, × at the start, the name centered, "…" at the end, five columns,
      an accent "Add N stickers" pill or a red Remove when added, Edit pack for your own packs; no count.
    - Animation (D14 a): animated stickers loop while visible in chats and the picker; with looping off they show their
      first frame and play while hovered; with reduced motion they stay on their first frame, hovered or not.
    - Recent and favorite stickers (D10 a): synced in account data, 20 of each, as built.
    - Suggestions (D6, setting a): one switch, "Suggest stickers by emoji", on by default, as Telement has no
      server-wide pack search that would make Telegram's three values differ.
    - A room's own packs (D7 a): room settings › Stickers, after Roles & permissions, lists them. Whoever may send the
      pack events (Moderator by default, set by a "Change sticker packs" row in Roles & permissions) gets "Create a pack
      for this room" and Edit (the same editor); the others see the list with Add to my stickers, a copy (as D8 c).
    - The pack editor (D3 a): a 640px dialog with the pack's 64px icon (click to change) beside its name, a grid of five
      stickers a row after an Add tile that also takes dropped images, and Delete pack in red and Done at the bottom.
      Emoji (D4 a): each tile shows its sticker's first emoji in its corner; a click opens a popover with the sticker,
      its emoji as removable chips and the emoji picker to add more, 20 at most.
- Decided (2026-11-30, the user's picks on a second picks page, by its item numbers):
    - Toasts for sticker actions stay Element's, at the bottom left of the window (1 a).
    - The preview of a pack the user can add keeps the note that adding saves a copy the room's later changes don't
      reach (2 a), and a sticker bridged from Telegram keeps Open the pack, its t.me link (4 a).
    - The drawer closes once a sticker is sent from the Stickers tab (3 a).
    - A sticker sent from a pack's preview replies to the message that chat's composer is replying to (5 a).
    - A pack copied from a room shows once in the Stickers tab, as the user's copy among their packs (6 a).
    - Closing the pack editor with unsaved changes first asks "Discard your changes?" (7 a).
    - The pack editor's Done stays disabled until every sticker has an emoji, with a note saying so and each sticker
      without one marked (8 a).
    - Clicking the pack's icon in the editor opens a menu with Change icon and Use first sticker, which drops a custom
      icon so the pack shows its first sticker (9 a).
    - An × on the Stickers tab's Recent header clears the recent stickers on every device, with a toast (10 a).
    - Room settings › Stickers exists only in group rooms, not in direct messages (11 a).
    - No suggestion is preselected, so Enter sends the emoji as text until an arrow key picks a sticker (12 a); Escape
      hides them until the message changes, and a second Escape cancels a reply (13 a).
- Decided (2026-12-01): Telegram packs are imported from the zip the user's
  [telegram-stickers-zip](https://git.hloth.dev/valegram/telegram-stickers-zip) bot sends (format in its `FORMAT.md`):
  Telegram's original files, named by a counter and stored with their sizes and CRC-32 in the local headers (no data
  descriptors), plus a `manifest.json`. Stickers over Telegram's size limits are left out, so the zip can hold fewer
  stickers than the set. The bot never converts media. Telement converts what it imports, still stickers first, so
  animated (TGS) and video (WebM) ones can come later as animated WebP without changing the bot or the format. A mask
  set comes in as regular stickers and a custom emoji set as a sticker pack, as Telement has no custom emoji.
- Decided (2026-12-01, the import picks page https://claude.ai/artifact/2zaU4pCX9wnyap9Mpfe9fh):
    - Import starts only from an "Import from Telegram" row under "Create a pack" in Settings › Stickers; the Stickers
      tab's "+" still opens the editor, without a menu (1 b).
    - Only that row's line explains the bot: "Send a sticker to @<bot> in Telegram, then import the zip it sends you.",
      the bot's name linking to `t.me/<bot>` (3 b). The bot is @stickerszipbot, one constant (`STICKER_ZIP_BOT` in
      `importStickerZip.tsx`).
    - After the zip is picked, the pack editor opens on the set for review, titled "Import a pack", without Delete pack;
      Done saves it (2 a). It opens at once, each tile showing its own upload ring (6 a).
    - The editor names the animated and video stickers left out, in the Stickers tab's notice style: "12 animated
      stickers can't be imported yet." (4 a).
    - A set imported before asks "Update <title>?": Update writes the zip's stickers, name and icon over its pack, and
      Import as new adds another pack (5 a). The dialog also has Cancel, as every question has; the preview showed its
      two buttons and its ×.
    - Files the manifest doesn't name are ignored; odd names, folders, `../` paths, repeats and unknown compression
      still refuse the zip. Custom emoji keep their own size. A set over 120 stickers is split in order, "Title (1)"
      with the first 120, reviewed one pack at a time. Done stays off until every sticker has an emoji.
- Decided (2026-12-01, the user's question "how do we know the leftover 2 is actually the leftover? if we can be sure,
  then delete"): every imported pack records the import that made it (a random ID its parts share), its part number and
  the part count. Update uses them to tell the parts of one import from another import of the same set ("Import as
  new"), a pack the user made and a pack recorded before IDs. Update writes over one import, the one written last, and
  once every part is saved deletes its parts the set no longer fills, only packs carrying that import's ID; its question
  names them ("Trail days (2) is no longer part of the set and will be deleted."). Packs recorded before IDs (none were
  released) are each an import of their own, which Update writes over and never deletes.
- Decided (2026-12-02, the user's decisions on animated and video stickers):
    - Video stickers stay WebM, not converted to WebP. They are sent as `m.sticker` whose file is the WebM
      (`info.mimetype` `video/webm`, `w`/`h` as for every sticker, both animated flags), with a WebP still of the first
      frame as `thumbnail_url` and `thumbnail_info`, so pickers and still modes have an image. Accepted cost: other
      Matrix apps may show them as broken images; Element Web 1.12.36 shows them as a file to download (see Video
      stickers under Progress).
    - Animated TGS stickers are converted to WebM inside Telement, then treated exactly as video stickers: lottie-web's
      light canvas player draws the frames and the browser's own encoder encodes them through WebCodecs as VP9 with
      transparency, 512px on the long side like Telegram, 30 frames a second (Telegram's often play at 60), 3 seconds at
      most, aiming at 256 KB and lowering the bitrate before giving up.
    - Video stickers play in a muted, looping, inline video wherever a sticker shows, following "Loop animated stickers"
      and reduced motion as animated images do; in grids only the stickers on screen play. The chat list keeps
      "<emoji> Sticker".
    - Imports take animated and video stickers too, each tile showing its progress (a failed conversion shows as a
      failed tile); the editor's note now counts only the zip's stickers that couldn't be read. The pack editor takes
      WebM and TGS files added by hand, through the same checks.
    - Every file of a zip is treated as hostile: the Lottie player never runs expressions or code and never fetches
      anything, with caps on each file, its JSON, its frames, its size and its conversion time (see Video stickers).
- Progress:
    - Element's sticker picker is deleted: `Stickerpicker.tsx` with its styles and placeholder, the composer's state for
      it, the Ctrl/Cmd+; shortcut, `WidgetUtils`' sticker picker helpers, the `m.stickerpicker` account widget's
      capabilities, its "open integration manager" action and `WidgetType.STICKERPICKER`. The widget API's `SendSticker`
      action stays, as room widgets granted sticker sending use it (`AppTile` → `RoomView` →
      `ContentMessages.sendStickerContentToRoom`).
    - Pack model (`apps/web/src/telement/stickers/`): a pack is read from `m.room.image_pack` or
      `im.ponies.room_emotes`, whichever copy is newer, as a client that knows one name edits only that copy; content
      without `images` is a deleted pack. It keeps what it doesn't know (other clients' keys in the pack, its images and
      their `info`), keeps malformed shortcodes, skips images that aren't `mxc://`, honors an unstable copy's per-image
      `usage`, and orders images by MSC4389's `fi.mau.msc4389.order`, then by shortcode.
    - A sticker's emoji (no spec or MSC has them) are a list in its `info`, `dev.hloth.telement.emoji`, 1 to 20 as in
      Telegram, the first one also its `body`: `info` is copied into every `m.sticker` sent and Cinny's editor keeps it
      whole, and other clients show the body as the sticker's text. Telement also reads the emoji of stickers bridged by
      mautrix (`fi.mau.bridged_sticker`), of maunium's Telegram importer and of a body of emoji alone, and compares
      emoji without skin tones and presentation selectors.
    - `ImagePackStore.of(client)` keeps the packs to offer up to date and reports every change. Its sources, in the
      spec's order: packs enabled under either account data name (the union, so Cinny's list counts too; a room listed
      without packs counts for none, as the spec dropped MSC2545's "all packs"), ordered by MSC4377's
      `com.enovale.msc4377.order`, then by name; the room being viewed; its canonical space chain, at most three levels
      up, each space once and only while the user is in it; and the legacy personal pack of `im.ponies.user_emotes`,
      read-only. Each pack shows once, packs without stickers not at all, and a pack without a name or icon takes its
      room's, else its first sticker as icon. Packs in rooms the user isn't in are listed as unreadable, as room state
      can't be read from outside. The user's own packs are those in image pack rooms (MSC4476) they created and are in.
      `findPackForSticker` finds a timeline sticker's source: the pack it names (MSC4459), else the first readable pack
      with its image, else the Telegram link of a bridged sticker.
    - One helper, `isImagePackRoom`, hides image pack rooms from the chat list and the room pickers: in `isRoomVisible`
      (the list, its badges and the threads activity), Spotlight's `findVisibleRooms`, the chat list's search
      (`ChatListSearchViewModel`), `ForwardDialog`, `AddExistingToSpaceDialog` and `RoomProvider`. It hides every
      MSC4476 room, public pack rooms joined later too.
    - `ImagePackWriter.of(client)` writes packs and the enabled list. The user's pack room is created with the first
      pack they make or add (never at login): MSC4476's unstable type `com.beeper.image_pack` (a room's type can't
      change later), private and invite-only, guests forbidden, history visible from joining, its encryption left to the
      server (packs are state events, unencrypted either way, and pack images are uploaded unencrypted so they show in
      every room), and nobody but its creator may send anything (`events_default`, `state_default` and `invite` 100; the
      creator's own level is left to the server, as room version 12 doesn't let creators be listed). Other clients show
      the room as a chat, and once left it can't be joined again, so it is named "Telement stickers" with the topic
      "Your sticker packs from Telement. Leaving this room deletes them." (D1 c). Both are always in English, as the
      room is created once and shown on every device, where a translation would stay in the language it was created
      in. It has no avatar, and its `m.lowpriority` tag puts it in Element's Low priority. A new pack's state key is its
      name made safe plus six random characters. A new sticker's shortcode is its first emoji's emojibase shortcode,
      numbered when taken (`smiley_cat_2`), or random without emoji.
    - Adding a pack Telement can read copies it into the pack room (`copyPack`, D8 c): its stickers (without the
      per-image `usage` only unstable copies have), name, icon and attribution, with its source in the copy's `pack`
      part as `dev.hloth.telement.source` (`{room_id, state_key}`), so the source shows as added. The owner's later
      edits don't reach the copy, which survives the owner deleting theirs. The Stickers tab offers a copy in place of
      its source. `ImagePackStore.getPackStatus` tells what a pack is to the user: a pack they made, their copy, a pack
      they have a copy of, a pack another client enabled through `m.image_pack.rooms`, one they can add, or the legacy
      personal pack. Removing (`removeStickerPack`) deletes a pack the user made or copied (only a pack they made asks
      first), deletes the copy of an added pack, and disables a pack another client enabled. "Move to Telement's packs"
      (`moveLegacyPack`), offered once, copies the legacy personal pack of `im.ponies.user_emotes` into the pack room
      and sets the account setting `Stickers.legacyPackMoved`, so Telement stops offering it; its account data stays for
      the apps that read it.
    - The Stickers tab (`StickerPickerView`, `StickerPickerViewModel`, opened from the composer drawer by `StickersTab`)
      is the emoji picker's size (340 × min(450px, 80vh)). A strip of 36px tabs at its top, 8px from the edges so the
      drawer's corners are concentric with them, holds Favorites (a star), Recent (a clock), this room's packs (and its
      spaces'), then the user's own and those they enabled, then the legacy pack, each pack by its icon (a room's avatar
      round), scrolling sideways when they don't fit (D11 a). The emoji picker's line marks the tab of the section at
      the top; a picked tab stays marked until the user scrolls. Below the strip, in an encrypted room, a gray line says
      once per account "Stickers aren't end-to-end encrypted. Your server can see which ones you send." with a dismiss
      button (D18 a, the account setting `Stickers.encryptionNoticeDismissed`), then the search field, which scrolls
      away with the stickers. The grid (Virtuoso, rendering only the rows in view) groups the stickers under the emoji
      picker's section headers: Favorites, Recent, then each pack, five 60px stickers in 64px cells a row, spread across
      the search's width (D13 a). Clicking a sticker, or Enter or Space on it, sends it as the composer sends a message,
      in its thread and replying to what it replies to, and closes the drawer; pressed, it shrinks to 95% as in
      Telegram. Right-clicking it opens a menu with Add to favorites or Remove from favorites (a toast says which, and
      when the oldest favorite made room), Remove from recent for a recent sticker, and View pack, which opens the
      sticker's pack in the pack preview (below). Recent's header ends with a gray × (16px, ending where the stickers
      do) that empties the recent stickers on every device, as they are account data, and says "Recent stickers
      cleared" (`clearRecentStickers`, 10 a). Arrow keys move through the grid, down from the strip and up to the
      search. Typing anywhere searches: emoji find the stickers carrying them; words find the stickers whose emoji match
      them (the emoji picker's search over emojibase's names and shortcodes, its first 40 matches) or whose text holds
      them, shown first without a header, then the packs whose name holds the query, in full; nothing found says "No
      stickers found". Without packs, favorites or recent stickers, the tab shows the sticker glyph, "No sticker packs
      yet" and "Create a pack from your own pictures, or click a sticker in a chat to add its pack." with Create a pack
      (D12 a), and the strip ends with "+", which creates a pack too (D2 a). The legacy pack's header has "Move to
      Telement's packs".
    - The pack preview (`StickerPackSheetView`, `StickerPackSheetViewModel`, opened by `openStickerPackSheet`) is
      Telegram's sheet, 352px wide: × at the start of its header, filled like the right panel's header buttons, the
      pack's name centered in 17px semibold, "…" at the end, and the stickers in the picker's five columns, without a
      count (D16 a). The dialog keeps its floating surface without Glass's frame, its corners concentric with the
      header's buttons (26px) and the bottom pill (34px). The bottom follows the pack's status: a pack the user can read
      but hasn't added has the accent pill "Add N stickers", which copies it (D8 c), under the line "Saved to your own
      packs. Later changes in <room> won't reach your copy."; a pack added, a copy, or a pack another client enabled has
      "Remove N stickers" in red, with no confirmation; a pack the user made has Edit pack, which opens the editor, and
      Delete pack in its "…" menu, which asks first in the 400px confirmation ("This deletes the pack and its N stickers
      on all your devices. Stickers you already sent stay in their chats.", D9 a); the legacy pack has "Move to
      Telement's packs". Each reports the result in a toast ("<pack> has been added to your stickers.", "<pack> is no
      longer in your stickers.") and closes the sheet; the sheet follows the pack as it changes elsewhere. Clicking a
      sticker sends it to the chat the sheet was opened from, as the composer would, and closes the sheet. A sticker
      whose pack Telement can't read shows alone at 160px, with its emoji, the reason ("This pack isn't shared. Ask
      <sender> to share it.", "This pack is in a room you're not in.", or for a sticker bridged from Telegram "This
      sticker comes from a pack outside Matrix." with Open the pack) and Add to favorites (D8 a). Toasts are Element's
      non-urgent toasts, at the bottom of the window for three seconds.
    - In the timeline (`MStickerBody`, with hooks in Element's `ImageBodyBaseInner` for the box, the animation and the
      still, and since 2026-12-02 a video sticker's video, see Video stickers), every sticker is fitted, unstretched,
      into Telegram's 208px box on its longest side, at least 40px on its shortest, whatever its `info.w/h` say (D5 a;
      Element showed `info.w/h` up to 324px), without the bubble's rounded corners. The time badge stays over its bottom
      end, and a sticker that replies keeps the quote above it, as pictures do (D15 b). Animated stickers follow the
      tab's setting: they loop, or show the still they carry as their thumbnail (else a still made from their first
      frame) and play while hovered, or stay still under reduced motion (D14 a); they have no "GIF" label. The tooltip
      with the sticker's text is gone. Clicking a sticker opens its pack's preview once the media preview setting lets
      it show: the pack it names, else the first readable pack with its image, else alone; stickers sent from that
      preview go to the same chat and thread, as a reply to the message that chat's composer is replying to
      (`composerReplies`), as from the Stickers tab. A sticker's message menu has View pack and Add to favorites or
      Remove from favorites after the reply items, as in Telegram. The chat list shows a sticker as its first emoji and
      "Sticker" ("Ana: 🥶 Sticker"), or "Sticker" when it has none (D17 a), in place of its text, which widget stickers
      make a long description.
    - The pack editor (`StickerPackEditorView`, `StickerPackEditorViewModel`, `StickerPackEditorDialog`, opened by
      `openPackEditor`) opens for every Create a pack and Edit pack: the strip's "+", the empty state's Create a pack
      and the sheet's Edit pack. Its view model lasts as long as the dialog is open (`openEditorDialog`), as the sheet's
      does, so a question asked over it keeps its changes and a draft's uploads. It is a 640px dialog titled Create a
      pack or Edit pack (D3 a). The pack's icon is a 64px circle with a pencil in the accent; its menu, the app's
      Compound menu under it, has Change icon, which picks an image (its first frame, 128px at most, as WebP,
      `preparePackIcon`), and Use first sticker, which drops the pack's own icon so that it shows its first sticker,
      disabled while it has none (9 a). Beside the icon is the name in the app's 36px field; then come five 112px tiles
      a row, 8px apart, after a dashed Add tile that picks PNG, WebP and GIF images, and since 2026-12-02 WebM videos
      and TGS animations (the icon's picker keeps to images); files can also be dropped anywhere on the grid. Each file
      is made a sticker and uploaded at once (`prepareStickerImage`, `uploadStickerImage`), its tile showing the image,
      or the video once ready, under a ring that fills as it uploads, or why it failed in red ("Too large to upload", …)
      with × to drop it. A reason too long for the tile is shortened, with its whole text in the tile's tooltip and in
      the description of its ×: "Unsupported file" for "Not a PNG, WebP, GIF, WebM or TGS file" (2026-12-02). A tile
      shows its first emoji on a 24px circle in its bottom end corner (D4 a). A click opens a 340px popover beside it
      with the sticker, its emoji as chips with ×, "N of 20 emoji", Delete sticker, and the emoji picker, where clicking
      an emoji adds it, or removes it if the sticker has it, 20 at most as in Telegram; Escape or a click outside closes
      it. Stickers move by dragging, dropped before or after a tile by the half the pointer is over, or with Alt and the
      arrow keys (up and down move a row); the arrow keys alone move the focus between tiles. A line under the grid
      gives the sticker count of the 120 a pack may hold, says the pack is nearly full past 90% of the 60 000 bytes its
      content may take, or says in red that it is too large to save. A sticker without emoji, such as an image just
      added or one from another app, has a red border and a red mark in place of its first emoji, and Done stays
      disabled until every sticker has one (8 a), which the line says first once nothing uploads: "Give every sticker an
      emoji to save the pack.", as suggestions and search find stickers by their emoji. Done saves once, in one state
      event under both names, and waits for a name and a sticker, as a pack is deleted rather than emptied: a new pack
      with its stickers (in the user's pack room, enabled), or the editor's changes applied to the pack as it is by then (`applyPackEdits`, a three-way merge by
      shortcode where the editor wins on what it changed, and stickers another device added meanwhile stay, after the
      editor's). Delete pack, in red for a pack that exists, asks first, as does closing with changes from ×, Escape or
      a click beside the dialog ("Discard your changes?").
    - Settings › Stickers (`StickersUserSettingsTab`, after Appearance, D2 a), in Telement's settings style, has three
      groups. Suggestions: the switch "Suggest stickers by emoji" (`Stickers.suggestByEmoji`, an account setting, on by
      default, see the suggestions below), with "Shows your matching stickers above the composer while you type emoji."
      under the card. Animation: the switch "Loop animated stickers", no line under the card (under reduced motion it is
      off and disabled, with "Off while your system is set to reduce motion." under its label, see [GIFs](#gifs)).
      Sticker packs (`StickerPackListView`, `StickerPacksSettingsViewModel`): "Create a pack" in the accent, then the
      user's own packs the Stickers tab offers, in its order: packs they made, their copies
      ("10 stickers · From <room>"), packs other clients enabled, a pack in a room they're not in ("This pack is in a
      room you're not in."), then the legacy pack with "Move to Telement's packs". Rows are 52px: a 36px icon (round
      for a room's avatar), the name, the sticker count and a text button at the end, Delete in red for packs the user
      made, after the confirmation (D9 a), else Remove in the accent, at once, with a toast. Clicking a pack opens the
      editor if the user made it, else the pack preview. Packs move by dragging (dropped before or after a row by the
      half under the pointer) or with Alt and the up and down arrows, as "Drag a pack to change its place in the
      Stickers tab." under the card says. Moving writes every enabled pack's place in both account data lists (MSC4377's
      `com.enovale.msc4377.order`, `reorderEnabledPacks`); the list keeps the new order until the account data comes
      back. Settings search finds the groups, both switches and Create a pack.
    - Room settings › Stickers (`RoomStickersSettingsTab`, `RoomStickerPacksViewModel`, D7 a) lists the room's own
      packs (`ImagePackStore.getRoomPacks`) under "Packs in this room", in the pack list of Settings › Stickers. Users
      who may send the room's pack events under either name (`state_default`, Moderator, unless the power levels name
      them) get "Create a pack for this room" and Edit on each pack, empty ones too, both in the pack editor. A room's
      pack lives in the room: members see it in their Stickers tab while they're in it, and no account data enables
      it. Deleting one there warns that it goes for everyone in the room. Others get Add to my stickers, a copy in
      their own packs (D8 c), or Remove once they have one. A room without packs says "This room has no sticker
      packs.". Clicking a pack opens its preview. Under the card: who may change the packs ("Moderators can change this
      room's packs.", Admins, or "People with power level N or more"), then "Set who can in Roles & permissions. People
      here see these packs in their Stickers tab while they're in this room." or "Add one to use it in your other chats
      too.". Roles & permissions has one "Change sticker packs" row, Moderator by default, which sets the level of both
      `m.room.image_pack` and `im.ponies.room_emotes` in one change; spaces don't offer it. Only group rooms have the
      tab and the row (`offersRoomPacks`, 11 a). Direct messages (as `DMRoomMap` tells them) have neither, though packs
      another app put in one still show in its Stickers tab.
    - Suggestions while typing (`StickerSuggestionsView`, `StickerSuggestionsViewModel`, placed by
      `StickerSuggestions` in `MessageComposer`, D6 a): when the message is emoji alone, Telegram's panel docks on the
      composer's top line, full width, over the timeline. Skin tones, presentation selectors and ZWJ sequences belong
      to their emoji and spaces between emoji are ignored, as in Element's big-emoji messages; other text, a pill or
      formatting shows nothing. Square cells of at least 80px share each row (Telegram's `width / floor(width / 80)`),
      each sticker 8px smaller, the first one's edge under the paperclip's glyph. The panel takes at most half the
      timeline's height and scrolls beyond it. It covers the timeline's floating buttons and leaves the reply preview,
      part of the composer, clear. It shows the stickers carrying any of the emoji, each once, matched without skin
      tones and presentation selectors, in the Stickers tab's search order (favorites, recent stickers, this room's
      packs and its spaces', then the user's own), those carrying more of the distinct emoji first; the brief left the
      order open. Focus stays in the text field. Up picks the first sticker of the nearest row and down the very
      first, as in Telegram; then the arrows move by row or sticker (left and right move the caret until one is picked;
      down from the last row returns to typing). The picked sticker gets the hover's gray fill and Enter sends it (with
      none picked, Enter sends the text as before). Escape hides the panel until the message changes (a second Escape
      cancels the reply, as before). Clicking a sticker sends it too. A sent sticker goes where the composer would send
      the message, in its thread and as a reply to its reply target (`composerReplies`), and replaces the emoji: the
      composer is cleared, the plain one through `ClearAndFocusSendMessageComposer`, which before only the rich text
      one handled. It works in the plain composer and the rich text lab, threads included, and hides while "Suggest
      stickers by emoji" is off or a voice message is recorded. Element's autocomplete keeps its keys and comes first;
      it opens for text such as ":", "@" or "#", never emoji alone, so the two never show together. Animated stickers
      move as in the Stickers tab.
    - Animated stickers loop in the tab (only rows in view are drawn) while `Stickers.loopAnimated` ("Loop animated
      stickers", an account setting, on by default, its switch in Settings › Stickers) is on. Off, they show their first
      frame and play while hovered or focused. Under reduced motion they stay on their first frame (D14 a). The first
      frame is the still an animated sticker carries as its thumbnail, else the server's thumbnail of it.
    - Every pack write goes under both names, the stable copy first and the unstable one retried once, and reports
      which copies it reached. In other rooms both need `state_default` (Moderator) unless the power levels name them;
      a copy the user may not change is skipped. Content above 60 000 bytes (an event may carry 64 KiB with its
      envelope) is refused before sending; Telement's editor caps packs at 120 stickers, as Telegram does. Edits start
      from the newest copy, read right before writing, so another device's change that already arrived is kept, and
      number every image in order (MSC4389). Deleting a pack writes `{}` under both names and disables it. Enabling and
      disabling write the merged list under both account data names, read right before writing, keeping the other
      fields of each entry and list; a room with no enabled pack left leaves the list.
    - `sendSticker(room, sticker, { threadId, replyTo, context })` sends an `m.sticker` as the spec says: the image's
      `body` (else its shortcode) and `info`, so the emoji go along. It fills in a missing size from the loaded image
      (Element would assume 500×500), sets both animated flags (`is_animated` and MSC4230's, the only one Element
      reads), and uses the sticker as its own thumbnail unless it is animated. It replies with `m.in_reply_to` and the
      replied-to sender in `m.mentions` (`sendStickerMessage` can carry neither), lets matrix-js-sdk add a thread's
      relation, waits for a local room to be created, then clears the reply being written and scrolls to the bottom as
      the composer does. It names the pack (MSC4459, `com.beeper.msc4459.image_source_packs`, with up to three servers
      to join through) only for a pack in a public or knockable room, as the MSC asks, so never for the private pack
      room. Since 2026-12-13 it names a shared pack's snapshot too, and a sticker from the user's copy of a shared
      pack names the original (see Sharing packs).
    - **Sharing packs** (2026-12-13, K1 a and K2 a, see [Next version](#next-version)): the sheet's "…" menu of a pack
      the user made has Share pack. It asks first ("Share <pack>?": anyone who gets its link or sees a sticker sent from
      it can add it, and the pack and the user's Matrix ID become public), then moves the pack
      (`ImagePackWriter.sharePack`) into a room of its own: MSC4476's type with `dev.hloth.telement.shared_pack` in its
      creation content (so it is never taken for the private pack room, `isSharedPackRoom`), public to join but not in
      the server's directory, guests forbidden, named after the pack with its icon as avatar, a fixed English topic,
      low priority, and only its creator may send anything. The pack keeps its state key and its place among the
      enabled packs, its recent and favorite stickers follow it (`moveStickerSources`), and its old copy is deleted.
      The sheet stays open on the pack ("<pack> is shared. Copy its link from the … menu."); its menu then has Copy
      link and Stop sharing. Stop sharing makes the room invite-only and the pack name no snapshot, without asking, as
      sharing again (in the same room) is one click away. Deleting a shared pack also makes its room invite-only and
      leaves it. The sheet's view model lives while the sheet is open (`openStickerPackSheet`), as Element shows one
      dialog at a time: the confirmation hides the sheet until it closes, then the sheet returns on the moved pack.
    - A shared pack's **snapshot** (`packSnapshot.ts`) is a JSON file in the media repository
      (`{type: "dev.hloth.telement.image_pack_snapshot", version: 1, room_id, state_key, via, content}`), uploaded
      unencrypted on sharing and on every change to the pack. The pack names the latest in its `pack` part
      (`dev.hloth.telement.snapshot: {url, via}`), stickers sent from it name it in their MSC4459 reference
      (`dev.hloth.telement.snapshot`), and Copy link gives
      `https://matrix.to/#/<room>?via=…&dev.hloth.telement.snapshot=<mxc>` (`packLink.ts`). Telement shows someone
      else's shared pack from the snapshot a sticker or link names (a spinner meanwhile), through the user's server,
      without joining its room (K2 a; the user's note: joining would show the room's members who added the pack). The
      snapshot must be of the pack named and at most 128 KiB, and is fetched once per session. Add copies it as any
      pack, with "Saved to your own packs. Later changes to the pack won't reach your copy.". The copy's source keeps
      the original's servers and snapshot, so stickers sent from the copy name the original while it is shared
      (checked when the user is in its room). A sticker or link naming an older snapshot shows the pack as it was then.
      Other clients ignore the field and join the room as usual. A pack link opens the sheet instead of the room
      (`MatrixChat`'s room screen; `tryTransformPermalinkToLocalHref` keeps the snapshot) and isn't shown as a room
      pill, which would show the room's ID. When the snapshot can't be loaded, the sheet says "This pack couldn't be
      loaded.". A sticker sent from someone's pack in the sheet without adding it names no pack.
    - Recent and favorite stickers sync in account data, `dev.hloth.telement.recent_stickers` and
      `dev.hloth.telement.favorite_stickers` (`{"stickers": [...]}`, newest first, one entry per image), 20 of each
      (D10's recommendation; Telegram keeps 5 favorites without Premium). An entry keeps the whole image and its pack
      (`{url, body, info, source: {room_id, state_key, shortcode}}`), so it stays usable after the pack is gone. They
      avoid `m.recent_emoji`, where other clients would show stickers among recent emoji. A sent sticker goes first
      among the recent ones. A favorite imported from Telegram also keeps its `origin`. A new favorite beyond 20
      replaces the oldest, which is returned so the user can be told.
    - `prepareStickerImage(file)` takes PNG (APNG too), WebP and GIF, and since 2026-12-02 WebM videos and TGS
      animations (see Video stickers, below), by their first bytes, whatever type the file claims. A still image is
      scaled, up or down, to 512px on its longest side (the spec wants stickers of at least 512×512; Telegram's have one
      side of 512) and re-encoded as WebP at 0.9 where the browser can (Chromium, so the desktop app; Safari gives
      PNG), unless it already is a 512px WebP. With `{ upscale: false }`, as imports use it, a smaller image keeps its
      size (a WebP then goes up as it is). Browsers can't encode animations, so an animated image stays as it is,
      within 1024px on its longest side and 1 MB, and its first frame is kept as a still of 256px at most. Animation is
      told by counting frames, as Chromium's decoder calls some still GIFs animated.
      `uploadStickerImage(client, prepared)` uploads with `uploadContent` directly, never encrypted (pack images must
      be readable in every room), without a file name, within the server's upload limit. It returns the pack's `info`:
      the display size (half the file's, 256px at most; Element then shows a 512px sticker at 256), the type and size,
      both animated flags, and as thumbnail the sticker itself when still or its uploaded first frame when animated.
    - Video stickers (2026-12-02): a sticker whose file is a video (`isVideoSticker`, by `info.mimetype`), Telegram's
      WebM or an animation Telement converted, is sent as `m.sticker` of the WebM with both animated flags and the WebP
      still of its first frame as `thumbnail_url`, as `uploadStickerImage` makes it.
        - A WebM (`prepareStickerImage`, `loadStickerVideo`) above 512 KB, twice Telegram's 256 KB (`MAX_VIDEO_BYTES`,
          "Too large: video stickers can be 512 KB at most"), is refused before it is read. Its EBML header must name
          the document type `webm`, so a Matroska file is refused as unsupported. It plays in a muted, inline video
          element outside the page, 10 s at most ("This video can't be played" otherwise), sought to its end when its
          header has no length (as recorders write them) so that the browser finds it. It is refused above 512px on
          its longest side ("Too big: video stickers can be 512px at most") or longer than 3 s and a twentieth ("Too
          long: video stickers can be 3 seconds at most"). It uploads as it is, never encoded again or scaled; its
          first frame, sought to and drawn into a canvas, becomes the still, a WebP of 256px at most that keeps its
          transparency.
        - A TGS animation is converted (`convertTgs.ts`, loaded with lottie-web only when an animation is converted, in
          the chunk `tgs-converter`) after `readTgs` (`tgs.ts`) checks it: 128 KB at most (twice Telegram's 64 KB),
          gzip, ungzipped in 1 KB steps and stopped past 2 MB of JSON, strict UTF-8 JSON nested 64 levels at most
          (walked without recursion), whole `w` and `h` up to 512, `fr` up to 60 and `op − ip` within 3 s and a frame.
          Its layers, in its compositions too, may only be shapes, solids, empty parents and compositions (images, text,
          sound, video, cameras and data are refused), and its assets only compositions (an image or data file is
          refused). `fonts`, `chars` and `segments`, which make lottie-web load fonts, scripts and JSON, are dropped, as
          are expressions (string `x`), though lottie-web's light canvas player has no expression engine and no `eval`
          or `Function` (checked in 5.13.0's `lottie_light_canvas.js`). The player draws into a detached canvas's
          context, without a container, so it never touches the page; the page-wide scan it runs on load, for elements
          of the class `lottie` or `bodymovin`, finds none, as Element's sanitizer keeps no classes but code languages.
          Frames are drawn at 512px on the longest side (without upscaling, as imports do, at the animation's own size
          up to 512, so a custom emoji set's 100px), with even sides, at 30 frames a second or the animation's own rate
          when lower, for the animation's length (3 s at most).
        - The encoder: Chromium's WebCodecs refuses `alpha: "keep"` ("Alpha encoding is not currently supported.", in
          Playwright's Chromium 158 and Electron 44's Chromium 152 alike). So each frame's pixels go to one VP9 encoder
          (`vp09.00.31.08`) as RGBX and its alpha, as the luma of an I420 picture, to a second one with the same key
          frames; libvpx and FFmpeg keep VP9's alpha this way, as a second picture in each block's `BlockAdditional`.
          Each encoder may start a key frame of its own where the picture changes at once, such as colors that switch,
          which the alpha's encoder doesn't follow; those frames then become key frames in both and the animation is
          encoded again, four times at most (2026-12-13: Telegram Desktop's waving hand failed). MediaRecorder isn't
          used: it records in real time and writes WebM without a length. The alpha encoder is tuned for screen
          content and gets more bits than the picture, 600 kbit/s against 500 (scaled by the area against 512×512's, a
          quarter at least). Below that, Chromium's real-time encoder leaves trails of moving shapes and blocks of haze
          in the transparent background, which show on a light chat; its fixed quantizer mode avoids them but makes
          files four to seven times larger. A file above 256 KB is encoded again at 350/420, then 250/320 kbit/s,
          keeping the last. Conversions run one at a time, 20 s at most each ("This animation can't be converted", as
          for a file the checks refuse; "This browser can't convert animated stickers" without VP9 in WebCodecs), and
          the WebM then goes through the checks above.
        - The muxer is Telement's own (`webmWriter.ts`, about 250 lines): the EBML header (`webm`, version 4), the
          length, one VP9 track with its frame duration and, with alpha, `AlphaMode` 1 and `MaxBlockAdditionID` 1,
          clusters from each key frame, block groups with the alpha as `BlockAdditional` 1 and a `ReferenceBlock` for
          frames that aren't key frames (simple blocks without alpha), every size known, no cues. Chosen over a
          library: webm-muxer (MIT) is deprecated in favor of Mediabunny, which is MPL-2.0 and 12 MB unpacked. Unit
          tests read its output back, and browser tests play it.
        - Measured (2026-12-02, Electron 44 on Apple silicon): two real Telegram TGS of 3 and 2.9 s at 60 frames a
          second (15 and 26 KB) became 512px WebM of 222 and 220 KB at the first bitrates, in 1.7 and 1.4 s.
          Telement's hand-made test animation, a ball bouncing over its shadow inside a stroke running around them,
          gives 152 KB for 2 s and 232 KB for 3 s, each in 0.6 s, and 20 KB for a second at 100×100, in 0.15 s. The
          stills are 2 to 6 KB.
        - Playback: `StickerItem.video` makes `StickerImage` play the sticker in `StickerVideo` (shared-components): a
          muted, looping, inline video without controls, picture-in-picture or remote playback, hidden from assistive
          technologies (its cell names the sticker), with its still as poster. It plays only while an intersection
          observer says it is on screen (paused once scrolled out of any scroll area) and shows its first frame when it
          isn't to move. Looping off and reduced motion act as for animated stickers (above), the still showing in
          place of the first frame. A video sticker without a still shows its paused first frame, as the server can't
          make a thumbnail of a video. `validateStickerMimetype`, which shows stickers of other types as files, lets a
          sticker be a video when its thumbnail is an image. In the timeline and reply quotes, `ImageBodyBaseInner`
          (`isVideoSticker`) takes a video sticker's still from its `thumbnail_url` instead of the server, never makes
          a still of it in an image, counts it as animated whatever its flags say, and shows its file in
          `StickerVideo` where an animated image would show its file. The message menu offers no Copy image for its
          still (`.mx_MStickerBody_video`), as for a video's poster; Save as saves the WebM; the sticker's button is
          named by its text, as its video has none. A pack's icon is never a video: a pack without an icon or room
          avatar takes its first sticker's still (`stickerImageUrl`), and the editor's icon its first video tile's
          still. `sendSticker` marks a video sticker from another app as animated in both flags whatever its flags
          say, and never makes the video its own thumbnail.
        - Elsewhere: Element Web 1.12.36's `MessageEvent` shows a sticker whose `info.mimetype` isn't an image as a
          file (`validateStickerMimetype`), so a video sticker is a file tile with its emoji as name, its size and a
          download button, as Telement showed it before allowing videos there (seen in the running app). Had it reached
          `MStickerBody`, it would have shown "Unable to show image due to error" ("Autoplay GIFs" off, its default) or
          the sticker placeholder's glyph, as `ImageBodyBaseInner` loads the file into an image (read from its code).
          Cinny, FluffyChat and Nheko weren't checked; as they show stickers as images, a broken or empty image is
          likely.
    - Telegram import: `parseStickerZip(file)` reads the bot's zip with fflate, added for it: jszip, the chat export's,
      merges same-name entries and hides entry sizes and compression, which the checks need before extracting
      anything; fflate 0.8.3 was already in the lockfile, through Vitest's UI. The zip is read into memory once, 64 MB
      at most (the bot's are 50 MB at most), and every entry is checked before any is extracted: only the bot's names
      (`manifest.json`, `icon.webp`, `.tgs` or `.webm`, and three-digit counters such as `001.webp`), each once, stored
      as the bot writes them or deflated as an archiver might, 256 at most, each 1 MB at most (Telegram's largest files
      are 512 KB) and 64 MB together. Anything else, folders and `../` names included, refuses the whole zip; files the
      manifest doesn't name stay in the zip unread, as a later bot may add some. A manifest of another format or
      source, or of a version other than 1, is refused with its own reason; fields the format may gain are ignored.
      Only the manifest, the stickers it names and its icon are extracted, each checked by its first bytes against the
      kind it claims (WebP, TGS's gzip or WebM's EBML; the content is checked as it becomes a sticker). Stickers the
      manifest describes wrongly, or whose file isn't what it claims, are counted and left out (before 2026-12-02 only
      still stickers and a still icon were extracted, and animated and video ones counted and left in the zip). The
      title loses control characters and direction overrides and keeps Telegram's 64 characters, else the set's short
      name names the pack. A sticker's emoji are kept as the editor keeps them (emoji only, no repeats, 20 at most).
      Each refusal has its reason (`StickerZipErrorReason`, on a `StickerZipError`: not a zip, no manifest, a bad
      manifest, an unknown format, an unsupported version, too large, a bad entry, or no sticker that can be read).
    - The import streams into the editor instead of uploading first (user's pick, 2026-12-01: each tile shows its own
      upload). `planStickerPackImport(client, parsed)` makes the set into the packs to review, uploading and saving
      nothing. Its stickers go in one pack named after the set when they fit, else in order into as many packs as they
      fill, "Title (1)", "Title (2)" and so on, each up to 120 stickers (custom emoji sets hold up to 200) and 60 000
      bytes of content once uploaded. As nothing is uploaded yet, the size is told from what each sticker's entry will
      hold, with media IDs of 32 characters on the user's server (Synapse's are 24) and file sizes of seven digits (an
      animated or video sticker's entry takes no more than a still one's); the editor's own check has the last word.
      Only the first pack keeps the set's icon and the count of stickers that couldn't be read. Each names the set in
      its `pack` part as `dev.hloth.telement.imported_from`, with the import's ID (16 random bytes as unpadded
      base64url, the same on all its parts) and its part: `{"source": "telegram", "name": <set name>, "import": <ID>,
      "part": 2, "parts": 2}`. `findImportedPacks` finds a set imported before among the user's own packs by its short
      name, ignoring case, and groups the packs by import, each group in the order of its parts (then of their names);
      a pack whose record has no ID is a group of its own. The group whose packs were written last comes first, by the
      newest `origin_server_ts` of their pack state events. A pack's state event is replaced on every write, so an
      update or an edit in the editor makes its import the most recent, as the import itself does. A mask set comes in
      as regular stickers and a custom emoji set as a sticker pack.
    - `openImportEditor(client, draft)` opens the editor on one such pack and resolves, once it closes, with whether
      Done saved it. The pack's stickers show at once with their emoji and upload from there, three at a time, each
      tile under a ring that fills as it uploads, through `uploadImportedSticker`. It makes a sticker as the editor
      does (`prepareStickerImage`, then `uploadStickerImage`) but never scales one up, and tries a failed upload once
      more, after the time a rate-limiting server asks for (else 2 s, 30 s at most). A custom emoji set's 100px images
      thus go up as they are, Telegram's own files, instead of growing blurred and heavier at 512 (user's pick,
      2026-12-01). Their `info` follows every sticker's halving rule, so they show at 50px in apps that size stickers
      by it, sharp on a 2× screen and close to Telegram's own emoji size; Telement's timeline shows every sticker at
      208px whatever its `info`. A video sticker shows its video at once. An animated one shows only its ring until it
      is converted (`uploadImportedSticker` tells once a sticker is ready, `onPrepared`), then its video. A sticker
      whose file can't be read or converted, or whose upload failed twice, shows as a failed tile saying why, which
      Done leaves out. The set's icon shows at once when it is an image and uploads as the editor's Change icon does
      (`preparePackIcon`, which takes a video's or an animation's first frame), else the pack shows its first sticker
      (a video sticker's still). Done waits for every upload, the icon's included, and for every sticker to have an
      emoji, then saves the pack with its source in the user's pack room, enabled; closing asks first. Images added in
      the editor now upload three at a time too.
    - Updating a set imported before (user's picks, 2026-12-01): `planStickerPackImport(client, parsed, group)` takes
      the import written last and gives each of the set's packs, in order, that import's pack in its place to write
      over. Packs past those are created, and every part keeps the import's ID (a pack recorded without one gets a new
      ID). Done then calls `ImagePackWriter.replacePack`, which writes the new pack's content under the old state key
      (its stickers, name and icon become the zip's; its place in the enabled list and in the Stickers tab's order
      stays, as do other apps' fields in its `pack` part), enables it again if it was disabled, and says "<name> has
      been updated." The import's packs past the set's (`leftoverImportedPacks`), as when a set split in two now fits
      in one, are deleted once the last part is saved (`deleteLeftoverImportedPacks`), and not at all when a part is
      closed without saving. Each is read again first and kept unless it is still the user's and its record still
      carries that import's ID, so packs the user made, other imports and packs recorded without an ID are never
      deleted. A pack that can't be deleted gets the toast "Couldn't remove the pack". Stickers already sent stay in
      their chats, as their events hold their own copy.
    - The import in the app: Settings › Stickers has an "Import from Telegram" row under "Create a pack", in its style
      (a download icon and the label in the accent, semibold), over a line in secondary text, "Send a sticker to
      @stickerszipbot in Telegram, then import the zip it sends you.". The bot name links to
      `https://t.me/stickerszipbot` like every link that leaves the app, underlined in the accent and the line's
      weight, with the external icon (shared-components' `ExternalLink`). The line wraps on a narrow card, and the
      label's button takes the whole row's clicks except the link's. It opens the file picker for a `.zip`, then
      `importStickerZip(client, file)` takes over. A zip that can't be imported is refused in a one-line toast saying
      why: not a zip (or damaged), not a sticker set from the bot (no manifest, another format or source), damaged (a
      bad manifest or entry), a newer format ("This zip needs a newer version of Telement."), too large, or a set none
      of whose stickers can be read ("None of this set's stickers can be read."; until 2026-12-02 a set of only
      animated and/or video stickers was refused too). For a set imported before, `QuestionDialog` asks "Update
      <name>?" (named by its title, as the other sticker questions are), with Cancel, Import as new and Update; the
      name is the import's pack's when it made one, else the set's title. When Update would delete parts, the question
      ends by naming them: "Trail days (2) is no longer part of the set and will be deleted.", or "… (2) and … (3) are
      no longer part of the set and will be deleted." Then the set's packs open in turn in the editor
      (`openImportEditor`), each once the one before is saved; closing one without saving stops there. The editor is
      titled "Import a pack", has no Delete pack, and says above the stickers, in the Stickers tab's notice style with
      an info icon, how many of the zip's stickers couldn't be read and were left out ("1 sticker couldn't be read and
      was left out.", "3 stickers couldn't be read and were left out.", the first pack of a split set only;
      2026-12-02, replacing "12 animated stickers can't be imported yet." and its kin). Stickers that fail later, as an
      animation that can't be converted, aren't counted there, as each shows as a failed tile; nor are mask and custom
      emoji sets, which come in as sticker packs.
    - Tests: unit tests in `apps/web/src/telement/stickers/` cover the pack model, `ImagePackStore`, `ImagePackWriter`,
      the enabled list, pack edits, sending, recent and favorite stickers, emoji, sizes, uploads and the Telegram
      import, with its flow from the zip to the editors and its import groups (two imports of a set, a set that shrank
      or grew, packs made by hand or recorded without an ID left alone). Browser tests there run `prepareStickerImage`
      on real PNG, WebP, GIF and WebM files and TGS animations, and the import on real WebP, TGS and WebM. The import's
      zips are built in the tests; one holds the bot's golden manifest byte for byte, and
      `apps/web/test/unit-tests/stickers/Telement_fixture.zip` was made by the bot's own `stickerzip.Build` and
      `WriteZip` (again on 2026-12-02, with a real TGS and WebM in place of stand-ins). Further tests cover the toasts
      (`apps/web/src/telement/toast/`), the TGS checks and caps, the WebM writer (read back), the EBML header, the
      conversion in a browser (a hand-made Lottie animation, `__mocks__/handmadeLottie.ts`, gzipped as TGS, converted
      and played in a video element for its length, size, frames and transparency, drawn into a canvas; the refusals;
      stopping), each view model (`apps/web/src/viewmodels/telement/stickers/`), the timeline sticker and reply quote
      (video stickers too), the chat list preview, the message menu, the composer's suggestions (with a browser test of
      the panel's place over the timeline), room settings and Roles & permissions. View tests, run in a browser with
      layout checks, and stories cover the Stickers tab, the pack preview, the pack editor, the pack list and the
      suggestions, each with video stickers (`packages/shared-components/src/telement/stickers/`; `StickerImage`'s
      tests play a real WebM and pause it when scrolled out of view; the stories' WebM, `static/videoSticker.webm`, is
      the hand-made animation as Telement converts it). The Playwright happy path
      (`apps/web/playwright/e2e/stickers/stickers.spec.ts`) creates a pack from two PNGs, giving each an emoji, sends
      its stickers from the Stickers tab, the pack's preview and the suggestions, checks that another member sees them
      and that the pack room is in neither the chat list nor Search, and deletes the pack in Settings, with screenshots
      of the drawer and the pack's preview. A second test imports the bot's fixture zip from Settings, reviews it in
      the editor (no note, no Delete pack, the uploads and the TGS converted to a video, the emoji, giving the video
      one), saves it, sends the video sticker and checks that it loops in the chat and what its event carries. The
      sticker stories and both screenshots have Linux baselines (2026-11-30; the pack list's Default story with the
      import row and the editor's Imported story 2026-12-01, the Default story again for the bot's external link the
      same day; on 2026-12-02 the VideoStickers stories of the Stickers tab, the pack preview and the suggestions, and
      the editor's Imported and Uploading stories again), made in the playwright-server image with
      `pnpm test:playwright:screenshots` and, for the sticker stories only,
      `CI=1 playwright-screenshots vitest --project=storybook --run src/telement/stickers --update=all` in
      `packages/shared-components`.

### GIFs

- Google shut down the public Tenor API on 2026-06-30. Telegram's GIF search runs through its servers and `@gif` bot,
  so it needs Telegram's API. Other apps moved to GIPHY and Klipy.
- Every provider needs an API key (searched 2026-11-11: GIPHY, Klipy, gifs.chat, Imgur, Tumblr, Openverse, Wikimedia
  Commons and others). Keyless ones lack reaction GIFs or have tiny anonymous quotas; keyless GIPHY tools reuse GIPHY's
  website key without permission. GIPHY's free key allows 100 searches per hour, Klipy's free test key
  [100 requests per hour](https://docs.klipy.com/getting-started); Klipy's free unlimited key needs a request in its
  Partner Panel.
- Decided (2026-11-11): GIF search is always on, with no setting to turn it off. Every search sends the user's IP
  address and query to the provider.
- Decided (2026-11-16), replacing the earlier choice of Klipy:
    - Provider: [GIPHY](https://developers.giphy.com/docs/api/), with the maintainer's key in `config.json`. Users
      can't enter their own.
    - Search returns everything up to the R rating (`rating=r`).
    - A sent GIF is uploaded to the homeserver like any picture, so every Matrix client shows it. The maintainer chose
      this despite GIPHY's API rules: "Do not cache API responses or media URLs or cache or store copies of GIPHY's
      media assets".
    - No analytics pingbacks, which GIPHY recommends but doesn't require.
- GIPHY's rules and limits that shape the design:
    - Every key starts as a beta key: 100 API calls per hour shared by all users of the build, at most 50 results per
      search. A production key lifts the limit after GIPHY reviews the app (screenshots or a video) and quotes a fee.
      So the GIFs tab searches after a pause in typing.
    - The "Powered By GIPHY" mark must be conspicuous wherever search is used; GIPHY's
      [logo files](https://developers.giphy.com/docs/api/) are the only allowed marks.
- Klipy, considered first: the search placeholder had to read "Search KLIPY", and its API rules forbid storing or
  re-hosting media without written approval.
- The key (2026-11-30) is `giphy.api_key` in the config (`docs/config.md`, "GIF search"). The maintainer's key stays
  out of git so forks and copies don't use up its quota: Desktop release builds add it from an ignored file or the
  environment (see [building](#building)); the dev server reads the ignored `apps/web/config.json` (see
  [local development](#local-development)). It isn't secret: the packed config and every GIPHY request show it.
  Desktop merges the user's own config (`~/Library/Application Support/Telement/config.json` on macOS) over the packed
  one, so forks can offer GIF search without the app asking users for a key.
- Decided (2026-11-30, the user's picks from the GIFs design brief, by decision number):
    - The grid (D1 a): Telegram's three columns of 107 × 100 cells, 2px apart, each GIF cropped to fill its cell,
      square corners.
    - The strip (D2 b): a clock for the user's GIFs (once they have some), Trending, then eight emoji, each a list
      searching GIPHY for an English word; a search replaces the list. The tab opens on the user's GIFs, else Trending.
    - No GIPHY logo anywhere (D3 d, and neither mark): GIPHY is named only in the empty and error states ("No GIFs
      found on GIPHY", "GIPHY isn't responding.") and the privacy line. The search says "Search GIFs" (D4 b).
    - Once per account, a gray line atop the tab, closed with ×: "GIFs come from GIPHY, which sees what you search for
      and your IP address." (D14 a).
    - States (D8 a): gray cells while a list loads, else the compact empty state (a glyph and one line): no results,
      too many searches, offline (Retry), GIPHY not responding (Retry), key rejected.
    - No menu or tooltip on a GIF in the tab (D16 c); GIFs are saved from chats only. A click sends at once and closes
      the drawer (D12 a). Changed for the user's GIFs (2026-11-30, the user's follow-up): right-clicking one opens the
      Stickers tab's menu with Remove from GIFs, which toasts "GIF removed" as the message menu does. Trending, the
      emoji and searches have no menu, nor the browser's.
    - A build without a key has no GIFs tab (D13 a); thread composers have it (D9 a).
    - While a GIF downloads, the upload bar says "Preparing GIF…" at once, then shows the usual upload.
    - What is sent stays as built (D5 a, D10 a, D11 a): GIPHY's original GIF as `image/gif` with both animated flags,
      the body "GIF", Element's size rule and its PNG thumbnail; no `fi.mau.gif` (D5 b).
    - The user's GIFs (D6 a): homeserver copies synced in account data, newest first, 50 at most (200 since
      2026-12-07), the oldest dropping off past that; GIFs the user sends go first. A GIF in a chat has Save GIF /
      Remove from GIFs in its message menu (D7 a); clicking it still opens the picture viewer. Since 2026-11-30 the
      GIF's menu in the tab removes it too.
    - Reduced motion (D15 a): the tab shows first frames, and "Autoplay GIFs" follows reduced motion, so GIFs in chats
      stay still and play while hovered. The disabled switch says "Off while your system is set to reduce motion."
      under its label (2026-11-30, the user's follow-up), as do "Show chat effects" and "Loop animated stickers", also
      disabled under reduced motion, replacing the line Settings › Stickers' Animation card had.
- What the GIFs tab builds on (2026-11-30, `apps/web/src/telement/gifs/`):
    - `GiphyClient` asks GIPHY's trending and search endpoints for 50 GIFs at a time, rated up to R, searching in the
      app's language when GIPHY has it, with `fields` naming only what Telement reads. Requests are plain GETs without
      cookies or a referrer, since a custom header needs a CORS preflight, which GIPHY fails. No pingbacks, no
      `customer_id`.
    - After a 429 every client waits a minute, doubling with each further 429 up to 15 minutes, until GIPHY answers.
      After five requests in a minute, one failing without an answer counts as a 429, as a 429 may lack CORS headers. A
      rejected key (401 or 403) stops requests until the app reloads. Errors are a `GiphyError` whose `reason`
      (`GiphyErrorReason`) is the state the tab shows: rate limited, offline, unavailable (also GIPHY's outage
      stand-in, a 200 with an empty response ID) or bad key.
    - The first pages of Trending and of the last search stay in memory for a minute, as in GIPHY's own fetch library,
      so reopening the drawer costs no call. Nothing else is kept.
    - `sendGif` downloads the GIF and sends it with Element's `sendContentToRoom` inside `doMaybeLocalRoomAction`,
      without Element's upload confirmation. That brings the upload bar, encryption in encrypted rooms (`file` and
      `thumbnail_file`), the size, thumbnail and blurhash, threads, replies with mentions and Element's "Upload Failed"
      dialog. A failed download rejects with a `GifDownloadError` for the tab to show.
    - As decided (D5 a), a GIF is sent as GIPHY's `original` (at most 480px on its longer side), an `m.image`
      `image/gif` with both animated flags (Element reads only MSC4230's; mautrix, gomuks and ruma only the stable one),
      the body "GIF" and no `filename`, so no caption. Above 5 MB or the server's upload limit, GIPHY's copies downsized
      to 5 MB, then 2 MB, are taken, going by GIPHY's sizes, then the file's own. A response that isn't a GIF fails the
      send: GIPHY answers some requests with its web page.
    - Upstream changes in `ContentMessages.ts`, each marked "Telement": `sendContentToRoom` takes an optional
      `extraInfo` merged into the info read from the file and returns the content sent (undefined when the upload
      failed), so the user's GIFs can reuse an upload; `ensureMediaConfigFetched` is public, so the download knows the
      server's upload limit.
- Progress (2026-11-30):
    - The GIFs tab (`GifPickerView`, `GifPickerViewModel`, opened from the composer drawer by `GifsTab`) has the emoji
      picker's size (340 × min(450px, 80vh)), after Stickers in the drawer's tabs only when `giphy.api_key` is set
      (`giphyApiKey`); a drawer remembering a GIFs tab it lacks falls back to Emoji. On top are the sticker strip's 36px
      tabs: the clock (the user's GIFs, once they have some), Trending (`TrendingIcon`, a circle around a rising zigzag
      in Compound's style, as Compound has none), then 😂 laugh, 😍 love, 👍 thumbs up, 😭 cry, 🥳 party, 🔥 fire, 🙏 thank you
      and 😮 wow in the mockups' order, in the app's emoji font, the English word as accessible name. They scroll
      sideways when they don't fit, as once the clock appears. Below, scrolling with the GIFs: the privacy line (account
      setting `Gifs.privacyNoticeDismissed`), the search field ("Search GIFs", 50 characters at most, GIPHY's limit) and
      the grid in Virtuoso rows (only rows in view are drawn), 8px from the edges and the search. Each cell is a
      100px-tall third of the width, 2px apart, the GIF cropped to fill it over a gray shown until it loads.
    - Lists: GIPHY's Trending, an emoji's word and a search each load when shown, 50 GIFs a page, the next page once the
      grid's end is in view (gray cells while loading, Retry on failure), and stay while the drawer is open. Showing
      another list aborts the loading one; closing the drawer aborts all. A search goes to GIPHY 450ms after typing
      stops or at once on Enter, never twice for the same query; Enter sends a GIF the arrow keys marked instead. A list
      that failed offline reloads when the device is back online. GIFs show GIPHY's 200px-tall WebP (its 200px-wide one
      for a GIF narrower than its cell), or that size's first frame when not playing; their accessible name is GIPHY's
      description, else its title, else "GIF".
    - The user's GIFs (`savedGifs.ts`, `gifLibrary.ts`) are `dev.hloth.telement.saved_gifs` in account data,
      `{"gifs": [{url, body, info}]}`, newest first, written from the newest synced list, keeping other keys. A copy
      matches a GIF with the same URL, or the same type, size and dimensions, since a GIF from an encrypted chat has
      another URL than its copy and one sent twice is uploaded twice. A GIF sent unencrypted is kept as uploaded; one
      sent encrypted gets a single unencrypted upload of the file, without its encrypted thumbnail (the tab shows the
      server's still). Save GIF in a chat decrypts an encrypted GIF and uploads the copy, or keeps an unencrypted one's
      file. The grid shows the homeserver copies. `sendSavedGif` sends one into an unencrypted room as is, at once,
      without the upload bar; into an encrypted one it downloads it from the homeserver and uploads an encrypted copy,
      as for a GIPHY GIF. Either way it goes first in the list. Toasts say "GIF saved", "GIF saved in place of the
      oldest one", "GIF removed" or that it couldn't be done.
    - Sending: the tab closes the drawer at once; `sendGif` puts "Preparing GIF…" in the room's (or thread's) upload
      bar before downloading, its × aborting the download, then the upload takes the bar over. Upstream changes in
      `ContentMessages.ts`, `RoomUpload.ts` and `UploadBar.tsx`, each marked "Telement": `prepareUpload` and
      `discardPreparedUpload`, an optional prepared upload for `sendContentToRoom`, the bar's `preparingLabel`, and an
      ended upload removing itself from the list (Element removed the first upload, as no upload's `promise` is ever
      set). A GIF that can't be downloaded or is too large toasts "Couldn't send the GIF." (`showShortToast` in
      `apps/web/src/telement/toast/showShortToast.tsx`); Element's dialog still reports failed uploads.
    - Animation (`animationMode("autoplayGifs")` in `apps/web/src/telement/media/animationMode.ts`, shared with
      stickers' `animationMode("Stickers.loopAnimated")`): GIFs loop in the tab while "Autoplay GIFs" is on, else show
      their first frame and play while hovered or focused; with reduced motion they stay on their first frame.
      `autoplayGifs`, like `Stickers.loopAnimated`, has Element's `ReducedMotionController`, which (upstream, marked
      "Telement") gives the caption as its `settingDisabled`. Element's `SettingsFlag` shows it under a disabled switch,
      as for Element's own disabled switches with a reason; Element's controller returned `true`.
    - The menu (2026-11-30): while the user's GIFs are shown (`showsSavedGifs`), the grid triggers Compound's
      `ContextMenu`, as in the Stickers tab, with Remove from GIFs (`removeSavedGif`, calling `unsaveGif` in
      `toggleSavedGif.ts`, the message menu's removal and toasts). Right-clicking beside the GIFs, or anywhere in
      GIPHY's lists, opens neither a menu nor the browser's. The context menu key opens the focused GIF's menu by
      itself. The grid handles Shift+F10, which Chromium on macOS doesn't turn into a context menu: it cancels the key
      (so other systems don't open a second menu) and opens the menu from the GIF's middle. While the menu is open the
      grid keeps the GIFs it showed, so nothing moves if the list changes on another device, and saved GIFs are keyed by
      URL, not position, so the menu removes the right-clicked GIF even then. The removed GIF leaves the grid once the
      account data comes back. The Stickers tab's menu still opens from the keyboard only as the browser does: the
      context menu key, and Shift+F10 except on macOS. Opening either menu from the keyboard froze the app until the
      drawer got its own focus lock (see [the drawer](#one-emoji--stickers--gif-drawer-and-the-composer)).
    - React's development StrictMode makes the drawer's view model three times, so a dev build asks GIPHY for Trending
      up to three times on opening; a production build asks once, and reopening within a minute asks nothing.
- Tests: unit tests of the user's GIFs, their copies, sending from them and saving from chats
  (`apps/web/src/telement/gifs/`), the tab's view model (`apps/web/src/viewmodels/telement/gifs/`), the drawer, the
  message menu, the upload bar, `ContentMessages`, the reduced motion controller and its caption in Preferences; a
  browser test of the grid's geometry in the 340px drawer (`GifsTab.test.browser.tsx`); view tests in a browser with
  layout checks (the user's GIFs' menu from a right-click, Shift+F10 and the context menu key as the browser sends
  them, none on GIPHY's GIFs, the grid kept while the menu is open); and stories of the tab, its menu and the compact
  empty state with Retry (`packages/shared-components/src/telement/gifs/`). The Playwright test
  (`apps/web/playwright/e2e/gifs/gifs.spec.ts`) mocks GIPHY with route interception, a fake key and two generated
  sample GIFs (`gif-bounce.gif` and its still). It searches once after a pause with `rating=r`, sends a GIF, sees
  "Preparing GIF…", checks the message and that another member sees it, finds it among the user's GIFs and removes it
  there from its menu, sends into an encrypted room (`file`, not `url`, and an unencrypted copy kept) and shows the
  rate-limited line on a 429 from GIPHY. The GIF stories, the empty state with Retry and the test's drawer screenshot
  have Linux baselines (2026-11-30), made as the sticker ones were. Retry is accent text, so its stories turn off
  axe's contrast rule (the accent's accepted 4.1:1).

- **Importing from a Telegram account** (2026-12-07, the user's decision after pick 4 a of the media compression
  picks): Desktop signs in to the user's own Telegram account with Telegram's user API and imports their saved GIFs,
  favorite stickers (2026-12-11) and installed sticker sets. The bot route for GIFs (forwarded GIFs returned as a zip)
  was dropped before shipping.
    - Dialog (the user's picks of 2026-12-07, https://claude.ai/artifact/MV5PFuTAqYDBrqfUk7mbBe): Settings › Stickers
      has two rows under Create a pack: "Import from your Telegram account" ("Sign in to import your stickers and saved
      GIFs.", only in a desktop app with the helper and the credentials) and "Import a zip from @stickerszipbot" (the
      bot's row, renamed). The first opens "Import from Telegram" (560px) on a QR code on a white tile beside three
      steps (Open Telegram on your phone, Settings › Devices › Link Desktop Device, point the phone at the code), with
      "Sign in with phone number" at the start of the button row and Cancel at its end. That way asks for the phone
      number (calling code first, from the locale's country), the code and the 2FA password, with "Sign in with a QR
      code" back. Under sign-in: "Telement signs in only to read your stickers and saved GIFs. The session stays in
      memory and ends when the import does." Signed in, "Signed in as +49 151 •••• 4417. Choose what to import." heads
      a checklist: Saved GIFs (the first GIF's frame with a GIF badge, "124 GIFs"), Favorite stickers (the newest one's
      preview and their count), then each sticker set (its first sticker's preview, title, "18 stickers" and
      "· Animated" or "· Video"). New items are ticked; ones imported before are unticked and marked Imported. Then
      "Import N"; with two items or more, "Select all" sits above the list's end (2026-12-07, the user's ask after the
      first real import), "Deselect all" once everything new is ticked. Then the download's and the import's progress
      and what was added, ending "Telement signed out of Telegram." Closing the dialog at any point signs out (the
      user's pick: always) and stops a running import before its next set or the favorites. Sets go in at once as new
      packs, without the pack editor's review a zip's set gets (the user's decision of 2026-12-07: they are the user's
      own Telegram sets, editable later in Settings › Stickers). The dialog owns the import, not its view
      (`openTelegramImportDialog` makes it and ends it on close), since a dialog opened over this one unmounts the view:
      in the first real import, the pack editor opened per set unmounted it, ending the session and returning to the
      QR code after the first set. The view is `TelegramImportView` in shared-components; the view model
      (`viewmodels/telement/telegram-import/TelegramImportViewModel.ts`) draws the QR code with `qrcode` and masks the
      phone number; `static/telegramLoginQr.png` is only the stories' stand-in QR code.
    - Native: the media helper's `telegram` command (grammers 0.12, MIT or Apache-2.0) speaks JSON lines on stdin and
      stdout (`native/telement-media/src/telegram/protocol.rs`): `start` (the app's API ID and hash, the download
      folder); sign-in by phone number, code and 2FA password (SRP), or by QR code (`tg://login?token=…`, renewed on
      expiry, moving to the account's data center); `library` (`messages.getSavedGifs`; `messages.getFavedStickers`,
      without which the rest still lists; `messages.getAllStickers`, then `messages.getStickerSet` for each set's
      stickers and emoji, three sets at once; custom emoji sets from `messages.getEmojiStickers` are only listed, for a
      later feature); `thumbs`; `download` (five files at once, with progress, and one retry with a fresh file
      reference when Telegram says it expired); `cancel` and `logout`. Previews download alongside any command (four
      at once), so the list fills while sets still load and Import is never refused as busy. A preview is the smallest
      Telegram preview file of at least 96px (else the largest), else a cached image, else the stripped preview
      rebuilt as a whole JPEG (`stripped.rs`), else the document itself when at most 1 MB, typed by its first bytes: a
      GIF's MP4 then shows its first frame (`videoStill.ts`, the browser's decoder), a TGS nothing. The first file from
      each data center goes alone, as it copies the session's authorization there. A flood wait of up to 60 seconds is
      sat out (a `waiting` event, up to three times per call); a longer one ends the step with its seconds. grammers
      asks for 512 KB per request, its largest, enough for a sticker or most GIFs in one request. Errors are codes the
      dialog can word: `invalidPhone`, `codeInvalid`, `codeExpired`, `passwordInvalid`, `floodWait` with its seconds,
      `network` and so on. The Telegram calls sit behind a trait, so `cargo test` drives the whole protocol with a
      fake; one ignored test, which needs `TELEMENT_TELEGRAM_API_ID` and `_HASH`, asks Telegram for a QR token.
    - Privacy: the session lives in memory only (grammers' `MemorySession`), never on disk, and logs out
      (`auth.logOut`) on `logout`, when its stdin closes and on SIGTERM, SIGHUP or Ctrl-C. The helper never logs phone
      numbers, codes, passwords, tokens or file contents; its output to Desktop carries only the account's phone number
      (for the masked "Signed in as") and an unknown error's name as Telegram gives it. Telegram shows the user a new
      login from "Telement Desktop", which ends with the import.
    - The app's API ID and hash come from my.telegram.org, as `telegram_api_id` and `telegram_api_hash` in
      `release/config.local.json` or `TELEMENT_TELEGRAM_API_ID` and `TELEMENT_TELEGRAM_API_HASH`, like the GIPHY key; a
      build without them says so, and Desktop answers `notConfigured`.
    - Desktop: `TelegramBridge` (`src/telement/telegramSession.ts`) runs one session at a time in a temporary folder.
      The web app may send only the sign-in, library, thumbs, download and cancel commands (checked field by field;
      `start` and `logout` are the bridge's own). It passes the helper's events on the `telegramEvent` channel without
      file paths and hands each downloaded file or preview over once (`telegramTakeFile`), deleting it. Ending writes
      `logout` and waits up to 12 seconds; on app quit it writes `logout`, closes the helper's input and deletes the
      folder at once, and the helper logs out on its own.
    - Web: `TelegramImport` (`src/telement/telegram-import/`) is the state machine the view model drives and alone
      subscribes to. Its states (`TelegramImportState`): idle, unsupported, starting, phone, qr, code, password,
      loading, choosing (each set's stickers fill in as they come, then `complete`), downloading, importing, done and
      error. It goes from starting to qr by itself once the helper says it is ready. Saved GIFs go through
      `importTelegramGifs`: an MP4 is decoded with WebCodecs (`mp4Samples.ts`, `decodeMp4Frames.ts`) and the helper's
      `frames` command makes the GIF; a GIF Telegram kept as a GIF is re-encoded, kept as it was when that isn't
      smaller. Each is uploaded unencrypted and recorded with `source` `telegram:` and the document's ID, so a later
      import skips it before downloading; the new ones join the user's GIFs first, in one write (200 kept, as Telegram
      does with Premium). A sticker set becomes the parsed set a zip gives (`telegramStickerSet`) and is saved by
      `saveImportedSet` (`stickers/saveImportedSet.ts`): split into packs as a zip's set is, its stickers made ready and
      uploaded three at a time as the editor does, failing stickers left out, each pack written new. Favorite stickers
      (`telegramFavorites.ts`, 2026-12-11, the user's wish) come last, as they may be of those sets. A favorite of a set
      imported now becomes a favorite of the new pack's sticker, with its `source`. One of a set imported before becomes
      a favorite of that pack's sticker, matched by position, as packs don't record Telegram's documents, and only while
      the packs' emoji still match the set's one for one. Any other, of a set not installed or changed since, is
      uploaded as a sticker of its own. They go after the user's own favorites, which never make room for them: what
      doesn't fit in the 20 is left out and reported. Each keeps `origin`, `telegram:` and the document's ID, so a later
      import skips it, and the row says Imported once the user has them all. The importing progress counts GIFs and
      stickers. The session logs out when the import is done.
    - Tests: `cargo test` (the protocol and the session with a fake Telegram), Desktop tests of the bridge with a
      stand-in helper (`telegramSession.test.ts`) and of the config, unit tests of the state machine
      (`TelegramImport.test.ts`), the sets (`telegramStickerSet.test.ts`), the favorites (`telegramFavorites.test.ts`),
      the GIFs (`importGifs.test.ts`), the view model and the settings rows, browser tests of `TelegramImportView` and
      the rows, and Storybook baselines of every dialog step. The MP4 decode's browser test and the frame sessions'
      tests remain from the GIF zip work.

### One emoji / stickers / GIF drawer and the composer

- The composer is still a legacy class component (`MessageComposer.tsx`); upstream has no composer MVVM rewrite under
  way as of 2026-11. The emoji picker already lives in shared-components (props-based, not MVVM).
- Build the drawer as new MVVM views in Telement folders and hook it into the composer in one place.
- Decided (2026-11-11):
    - Telegram layout: a paperclip on the left opens the attachment menu, the emoji/stickers/GIF button sits inside
      the field at its right edge, and the far right shows the mic/camera record button while the field is empty, Send
      while typing. Element's "+" overflow menu is removed.
    - The paperclip menu holds Photo or video, File, Poll and Location; Element's integration-manager sticker widget
      stays reachable from the Stickers tab (deleted 2026-11-29 for Telement's own packs, see
      [Stickers pane](#stickers-pane)).
    - The drawer opens on click as a popover above the composer, with Emoji, Stickers and GIFs tabs.
    - The composer shows no encryption indicators: the "room is not encrypted" lock and the verification shields move
      to the room header (corrected 2026-11-11 after the first version kept the shields in the composer).
- Build order: the layout and attachment menu, the encryption indicator in the room header, the drawer with the
  existing emoji picker, the record button with the video note overlay (merging `feature/video-notes`), then the
  Stickers and GIFs tabs.
- Implementation:
    - The Telegram layout is the only layout. Element's `MessageComposerButtons`, `EmojiButton`, `LocationButton` and
      the rich-text composer's built-in emoji button and lock were deleted, with upstream's tests adapted or deleted.
    - Element's rich-text composer lab (off by default) keeps its "Show formatting" button, now in
      `TelegramComposerActions`.
    - The room header's `RoomEncryptionStatusIcon` shows the unencrypted lock for every room and the verified or
      untrusted state for group rooms; the header already showed it for DMs.
    - Styling: the composer has a visible top border (the light theme's hairline color is transparent) and 20px icons
      on 36px targets (the rich-text lab's formatting button keeps 24px). The buttons stay beside the last line of text
      as it wraps; the attach button has no native tooltip. Upstream's 16px padding under the composer and 55px
      minimum height are gone: one line is 51px tall, and multi-line text keeps 16px from top and bottom. The rich-text
      lab's field is as tall as the buttons (36px for one line, in a 52px row) with 6px above and below its text, its
      buttons on the last line as in the plain composer. The composer bar is docked across the thread panel and the
      timeline card as across the room (2026-11-21).
    - The drawer's Emoji/Stickers tabs sit at its bottom, as in Telegram for macOS; the picker's text can't be
      selected except in its search field. The picker's category tabs sit at its top, 8px from the top and sides, with
      the search field below, scrolling away with the emoji. The drawer's corners are concentric with the category
      tabs and tab pills (27px top, 25px bottom); reaction pickers get 27px corners all round. Where scrollbars take up
      width (Windows, Linux, macOS with scrollbars always shown), the search field and the emoji end 8px from the
      scrollbar, a scrollbar's width inside the category tabs and the quick reactions.
- Progress:
    - Done: the paperclip menu (`AttachButton`, `AttachMenuViewModel`, reusing the shared `UploadButton` view),
      encryption state in the room header, and the drawer (`ComposerDrawerView`, `ComposerDrawerViewModel`,
      `ComposerDrawerButton`). The drawer has an Emoji tab with Element's picker (without its quick reactions bar); a
      Stickers tab with Telement's own packs (2026-11-29, see [Stickers pane](#stickers-pane)), replacing the tab that
      opened Element's integration-manager sticker picker; and, where the build has a GIPHY key, a GIFs tab
      (2026-11-30, see [GIFs](#gifs)). As in Telegram, it reopens on the tab used last in the session.
    - **Docked** (2026-12-13, the user's picks: one pane at a time, a dock button, the standard header, open until
      closed): the drawer above the room's composer has a button after its tabs, Keep on the side (a sidebar icon),
      that docks it in the right panel, like Telegram Desktop's sidebar toggle; each device remembers it
      (`ComposerDrawer.docked`). Docked, the composer's emoji button opens and closes it there as a fourth side pane
      (`RightPanelPhases.ComposerDrawer`, `ComposerDrawerCard`) in place of Room info, Threads or People, which in turn
      replace it. The pane has the standard card header, titled after the open tab (Emoji, Stickers or GIFs), with a
      button, Show above the composer (a pop-out icon), that undocks it; the drawer fills the pane below, tabs along
      the bottom. Emoji go where the room's composer has its caret; stickers and GIFs go to the room, replying to what
      its composer replies to when sent (`getComposerReply`). It stays open after sending and from chat to chat, and
      closed once closed (`RightPanelStore.handleViewedRoomChange`), until the emoji button, Escape (which returns the
      focus to that button), another pane or undocking closes it; a chat left with it open keeps it closed once it is
      undocked. A thread's composer, whose thread fills the right panel, always opens the drawer above itself, without
      the dock button. The pane has its own drawer per room, reopening on the tab used last.
    - The drawer keeps the focus inside with its own focus lock (2026-11-30) in place of Element's `ContextMenu` one,
      as the lock must leave alone Compound's menus opened from the drawer (a sticker's, a GIF's). They sit outside it,
      under the page's body, and hold the focus themselves while open. Element's lock pulled the focus back when such a
      menu opened from the keyboard (which focuses its first item), and the menu pulled it back in turn, endlessly,
      freezing the app (as the Stickers tab's menu did with the context menu key, before GIFs had one).
    - The composer's placeholder is "Write a message…" in every state (the encryption state is in the room header).
      While the field is empty, the send slot holds the record button: a microphone or a camera, switched by a click,
      recording while held (2026-12-02, see [Video messages](#video-messages-round-video-notes); not in narrow
      composers, where its controls don't fit). Once there is something to send it becomes Send, a bare paper plane in
      the accent, mirrored in RTL (2026-11-18). The voice player's box is never taller than the field's one line (46px,
      36px in the rich text composer) and has no vertical margin, so the composer keeps its height while a voice
      message plays back and sends (2026-11-29).
    - A message of emoji alone gets stickers carrying them suggested in a panel docked on the composer's top line
      (2026-11-30, see [Stickers pane](#stickers-pane)). While it shows, the arrow keys, Enter and Escape typed in the
      text field go to it first (`onKeyDownCapture` on `MessageComposer`'s region), in the plain composer and the rich
      text lab alike.

### Radius and spacing

Decided 2026-11-12 after an app inventory: 380 radius declarations with 23 different values (10% tokens, 20% off the 4px
grid), 9 of 31 nested rounded pairs concentric, and three button systems (Compound, `AccessibleButton` kinds, legacy
dialog buttons) giving about 17 button specs in 8 visible families.

- **Spacing:** Compound's `--cpd-space-Nx` is already a 4px scale (Tailwind's), so there is no new spacing scale. 10px
  and 14px have no token: round them to 8/12 and 12/16.
- **Leaf elements have fixed radii** (`--tl-radius-*`, named by role, aliasing Compound tokens). Docked surfaces (room
  list, timeline, panels, headers, composer bar, the video stage) have none.

    | Token                 | Value       | For                                                                                               |
    | --------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
    | `--tl-radius-inline`  | 4px (`1x`)  | `kbd`, inline code, code blocks, checkboxes, emoji cells, search highlights, icon tiles in cards  |
    | `--tl-radius-row`     | 8px (`2x`)  | Rows (list and menu items, room list rows, search results, settings rows), text fields, dropdowns |
    | `--tl-radius-bubble`  | 12px (`3x`) | Message bubbles and media flush with their edge; standalone cards (toasts, home page tiles)       |
    | `--tl-radius-control` | full (pill) | Single-line controls: buttons, icon buttons, badges, chips, tabs, search fields, toggles          |

    Inset and size tokens: `--tl-inset-menu` (4px, a row highlight's distance from the edge of its menu or panel),
    `--tl-inset-surface` (16px) and `--tl-control-size` (36px). `--tl-radius-menu` (12px) and `--tl-radius-surface`
    (24px) are computed from them.

- **Containers compute their radius** from what they hold: child radius + the padding between them (+ an outside
  border), with **no cap**. If a container looks too round, reduce its padding. Examples: menus 8 + 4 = 12, the search
  dialog 8 + 16 = 24, the emoji picker and drawer 18 + 8 = 26 around their 36px category tabs, the video controls
  18 + 4 = 22, the invite dialog's address bar 12 + 6 = 18 around its 24px pills, dialogs 14 + 16 = 30 around their 28px
  close button, in a Glass frame of 30 + 12 = 42. Bars and fields that can wrap keep their one-line radius,
  `calc(control height / 2 + inset)`, instead of full: a wrapped date pill has 12px corners, and the rich-text
  composer's field, a 36px pill, keeps 18 as it grows. Bubbles push inward: a child inset in a bubble gets
  `max(12 − inset, 4px)`, so a link preview in a bubble, or media under a reply quote, is 4. Circles (avatars) in rows
  are exempt.
- **Timeline cards round by layout** through one property: 12 in the bubble layout, 8 in the modern and IRC layouts.
  Pictures, videos, players, maps, poll options, link previews, file cards and call cards read it, so a new card only
  has to read it too.
- **Controls are 36px** (Compound md), so some computed radii (22, 26) are off the 4px grid. Two kinds are smaller. Room
  list filter chips are 28px with Compound's 8px inset, beside a 28px chevron, so four filters fit at the room list's
  default width; the Polls dialog's filter, the Threads popup's tabs and the Threads pane's filter match them
  (`filterChip` in `_common.pcss`, 2026-11-24). Reaction chips stay 24px, as in Telegram, with a 24px add-reaction
  button. Icon buttons in the room header, room list header, card headers and media viewers hold 24px icons (Compound's
  own 36px icon button would draw 27px ones); legacy call buttons hold 20px icons. An icon that fills its whole box,
  unlike Compound's, gets a 20px box so it looks as big as its neighbors.
- **Equal insets:** an icon or avatar sits as far from its box's start as from its top and bottom: room list avatars
  8px, a voice message's play button 8px, an SSO logo 6px, the room list row's "…" button equally far from the plate's
  end and top. Menu rows are the exception (below).
- **One content edge per container:** everything starts and ends on one inset, in both writing directions: 12px in the
  room list, the room header, right panel cards and their headers; 16px in menus; 24px in the search dialog. Row
  highlights are rounded by 8 and sit 4px from the edge of a menu or panel (16px in the search dialog, concentric with
  its 24px corners), so row content stays on the edge. A control puts its box on the edge.
- **Menus share one geometry:** 12px corners, 32px rows with no gaps (Telegram for macOS's 28px rows at 13px text,
  scaled to our 15px), highlights inset 4px and rounded by 8, 16px icons, regular text. An item's content starts 16px
  from the menu's edge: an icon sits 12px from its row's start, centered on the row, 10px before its label, as do
  avatars in dense lists (autocomplete, receipts). Icons, checks, toggles and chevrons sit on the label's first line,
  and an item's trailing content ends 16px from the edge, measured on what is drawn. Separators span the highlights with
  2px above and below. Two-line rows (filters with a description) are 52px. Keyboard focus is Compound's 2px ring inside
  the highlight plus the hover fill, both only while the keyboard is in use: Compound's menus focus the item under the
  pointer, which the browser would otherwise ring after a key press (2026-11-21). Tokens: `--tl-menu-row-size`,
  `--tl-menu-icon-gap`, `--tl-menu-separator-spacing`.
- **Legacy fields and dropdowns** are 36px, their 15px text 12px inside the 1px border, with block padding computed to
  center the 22.5px line. A text field's floated label is centered on the top border. Stacked fields are 16px apart at
  every font size, and a field at a settings card's top is 16px from the card's edge too (2026-11-23). A dropdown looks
  like a field in every state: its arrow sits 9px from the end, as from the top and bottom; focused, it gets the accent
  border, plus a 1px accent ring on that border from the keyboard. Its menu opens 4px below the field as a 12px menu
  with the shared menu rows, its text on the field's text edge, showing about five and a half rows before it scrolls,
  its scrollbar clipped to the corners.
- **Centering by painted pixels:** text and icons are centered on what is drawn, measured on screenshots, within 0.5px.
  Chrome rounds the space above a line down to a whole pixel and draws glyphs and inline icons on whole pixels. So
  labels in pills use `line-height: normal` or a whole-pixel line height; text in a fixed-height pill (counters, chips)
  is trimmed to its cap height (`text-box: trim-both cap alphabetic`, or `line-height: 1cap` where that isn't
  supported); icons sit a whole number of pixels inside their box.
- **Right to left:** Element Web sets only `lang`, never a page direction, so right-to-left work covers message content:
  quotes, code blocks, captions and other right-to-left text. Lines Telement changes use logical properties so they
  would mirror, but Telement adds no code only to mirror the interface.
- **Buttons:** five styles mapped to Compound (filled, outline, plain, inline link, icon), plus menu-row and chip/tab
  specs. `AccessibleButton`'s pill kinds and the legacy dialog buttons take Compound's md geometry in
  `_AccessibleButton.pcss` and `_common.pcss`; Compound Button's lg size takes it through one override, so its callers
  don't change. Component code changes only where Telement edits it anyway. Text buttons lose their underline; inline
  links keep it, in the weight of the surrounding sentence.
- **Where tokens live:** one `:root` file in shared-components, imported by its index and Storybook and registered in
  `apps/web/.stylelintrc.cjs` so `.pcss` files may use it. Compound tokens and components aren't redefined, except
  single overrides where Compound has no variable: tooltip radius and arrow, text-button underline, Button's lg size,
  and the geometry of menus made only of items, separators and titles, or of a group of items under something else, such
  as a search pill.
- **Rollout:** a first pass on 2026-11-12 covered Telement's own styles, menus, the search dialog, the reply bar and
  quote, buttons, tooltips, dialogs, bubbles, media, the action bar, toasts and the legacy jump buttons (among them the
  top bar, replaced on 2026-11-23 by the unread mentions button). A second pass on 2026-11-12 and 2026-11-13, after
  audits of the app and the timeline and the maintainer's review, covered every menu, the rich-text composer and the
  Markdown viewer, code blocks and the IRC layout, bubbles, cards and media, small timeline pieces, buttons and legacy
  fields, the right panel, settings and spaces, headers and media viewers, the emoji pickers, legacy search boxes and
  the room list. Other upstream styles change only when a file is touched for another reason. Browser tests
  (`*.test.browser.ts`) measure radii, sizes and painted pixels with the real stylesheets and the app's font, so a merge
  that undoes one fails. In shared-components unit tests Compound's stylesheet loads after Telement's and outside the
  app's cascade layers, so a Telement rule that overrides Compound at equal specificity wins in the app and loses there;
  give such a rule a more specific selector.
- **Visible results**, by area:
    - **Menus and search dialog:** the shared menu geometry covers the message and room menus with their Notifications
      submenu, the user menu, the legacy call menu, the Threads Activity Centre, the video viewer's speed menu and
      Compound's menus (paperclip, sort, compose, space, room header, pinned message, avatar). The space menu opens from
      the space's name, so it has no title row. The user menu's name, status and Matrix ID are 4px apart, 8px under the
      64px avatar. With no threads, the Threads Activity Centre shows the shared empty state's compact size: Compound's
      threads icon centered in a 56px tile, 16px above its caption. The space menu's Add group has a 32px menu title row
      under a separator, and the autocomplete names its sections without an emoji, so every heading starts on its rows'
      edge. The search dialog lines up its text, section headers, hints and avatars 24px in; its rows are 40px with the
      avatar 8px from every side. Explore rooms lists public rooms as 52px two-line rows: a 36px avatar 8px from the
      row's start, top and bottom, and the name over 13px details, centered on the row with its button. Its recently
      viewed tiles keep upstream's 58px width and are 67px tall, the avatar centered 8px from the top and the name 8px
      from the bottom. The strip scrolls sideways with a trackpad or mouse wheel, without a scrollbar; it runs to the
      dialog's edges and starts and ends on the 16px edge (2026-11-24). The keyboard hint is a pill of four 19px keys,
      their arrow icons 2px inside them at every font size.
    - **Composer and editor:** the composer's text field sits 8px from its buttons. The rich-text field is a 36px pill
      that keeps 18px corners as it grows, its buttons on its last line and the formatting bar starting at its edge.
      Code blocks in the editor and the Markdown viewer match sent ones, and the Markdown viewer's quote line is the
      message quote's 2px pill. The reply bar's quote line sits on the paperclip's drawn glyph, 5px into its 20px icon.
    - **Code:** blocks round to 4 in every layout. Their text and line numbers sit 12px inside the edge, the numbers 8px
      from the code on the start side (the right in right-to-left messages). Since 2026-11-23 a 28px header line at the
      block's top, as in Telegram, names the code's language in 13px secondary text on that edge and holds the expand
      and copy buttons at its end, the copy icon 8px from the end (the left in right-to-left blocks). Copy always shows;
      expand (the same icon button, 2026-11-24) shows only when the collapsed height, 30% of the window, hides lines. A
      1px line separates the header from the code, and the fill and corners are the whole block's. With the buttons out
      of its way, the code ends 12px from the block's end, and the side it is scrolled out of fades over 24px, mirrored
      in right-to-left blocks. A reply's quote shows the code alone, without the header or the fade. A numbered block in
      a bubble fits its longest line. Inline code is 22px tall with 4px side padding on a 24px line, and stays open
      where it breaks across lines. A code block quoted in a reply keeps 4px under it. Quote lines in formatted text are
      pills like the reply quote. IRC messages are 4px apart; state events stay together.
    - **Bubbles:** text bubbles pad 8 × 12, sections 12px apart. Since 2026-11-23 their text stops at 480px, Telegram's
      measure (a bubble is at most 504px), and a bubble ends at least 64px from the timeline's far side, measured on the
      message list, a query container. Bubble text and its quotes have Telegram's 20px line height; code keeps 22px.
      Reactions sit at the bubble's bottom, 8px under the message and starting on its padding, as in Telegram; the time
      ends their last line, centered on it, when it fits there, and takes a line of its own when it doesn't. Messages
      drawn without a bubble (pictures without a caption, stickers, emotes, maps) keep their reactions 8px under them.
      Messages of only emoji, which Element draws large, have no bubble (2026-11-20). Like a picture without a caption,
      the emoji are the message's whole box, standing where the bubble would start (your own, and their reactions, end
      at the row's end), 2px from the bubbles of their run, their reactions 8px under them. The time is the pictures'
      20px dark badge after them or after their reactions, its bottom level with the emoji's. A quoted reply keeps the
      bubble. Hovering draws no band; selected and highlighted messages keep theirs. Since 2026-11-23 every layout has
      one selected band, an accent tint (`--tl-color-bg-message-selected`). It marks a message while its right-click
      menu is open, the one a jump lands on as it fades back (see [behavior changes](#behavior-changes)) and, except in
      the side panels' lists, the one with keyboard focus or chosen to reply to with the composer's keys. The band alone
      marks a focused message, with no ring, except in forced colors, while it is edited and in the side panels' lists
      (2026-11-24). It covers a mention's highlight, and secondary text on it turns Compound's gray 1000. Your own
      bubble takes its muted blue highlighted fill when right-clicked or jumped to, and keeps its plain blue for the
      keyboard. A message being edited in the group and IRC layouts stays gray. Your own messages have no avatar. Your
      own bubbles are filled as in Telegram's Day and Night themes: the accent (#2481cc) in light themes and #3d6a97 in
      dark ones, deeper blues in high contrast, with white text. Times and other secondary content are Telegram's 80%
      white (`#effaff`); what the bubble holds (links, code, quotes, reactions, polls, players) is re-pointed to white
      or translucent white (`--tl-color-bg-bubble-own*`, `--tl-color-on-bubble-own*`). A quote's line in formatted text
      is solid white like the reply quote's, its text the 80% white. Only the mark of a message that failed to send
      stays red, a red disc with a white "!" ringed in white, so it doesn't look sent. Bubbles show no read receipts:
      your own carry Telegram's checks after the time, one when sent and two once someone has read it, and the message
      menu lists who has under "Seen by N". Group and IRC layouts keep Element's receipts. A pinned message shows the
      room list's tilted pin before its time. Bubbles have no add-reaction button (reactions come from the message
      menu). Other people's 32px avatar, with no ring, sits 8px outside the last bubble of their run, its bottom level
      with the bubble's; the sender's name stays on the run's first bubble, and an emote's avatar centers on its last
      line. Bubbles of a run meet with 4px corners on the sender's side, and the last one has a Telegram tail there
      (bottom start for other people, bottom end for your own, mirrored in RTL). The room and thread timelines are inset
      12px, so avatars start 12px in and other people's bubbles 52px in. The selected or highlighted band reaches one
      avatar gap (8px) past the row's start, so the avatar beside the bubble stays clear of its edge. In the settings
      previews your own bubble sits at the end, its tail ending at the card's inset. The previews show no time, so their
      bubble keeps no room for one and its text ends on its 12px padding as it starts (a text bubble keeps room for its
      time only where it shows one; 2026-11-29). Informational rows are 20px with a 14px avatar 3px from their edges, so
      the read marker clears every avatar by at least 2px. In bubbles they start on the bubble column, the avatar on
      their first line, and their time follows the text by 8px at the end of the last line, in the bubble time style; a
      summary's Expand takes that place, 8px after its text in 13px accent semibold, and its Collapse starts the
      expanded rows' column (2026-11-23). Since 2026-11-24 the rows in a summary, which holds even a single join, are
      20px too, and in every layout the avatar, the padlock and a picture in the text are centered on the text's line,
      as the time is, trimmed to its digits (up to 1.5px off in the IRC layout at font sizes other than 16 and 24).
      Times of emotes center on their last line. Message search results start on the timeline's edges, without the
      browser's list padding. Link preview titles are in the text's color (white in your own bubbles), underlined when
      hovered. The typing notice is 13px secondary text, centered on its 24px avatars, which are ringed in the page's
      color. When the notice hides, the timeline gives its row back; Element kept that space, which could leave a gap
      above the composer until the timeline reloaded (2026-11-30).
    - **Cards and media:** a captioned picture or video is one bubble: the media across the top, clipped to the bubble's
      corners, the caption below it. Media under 160px wide is centered in a 160px bubble. Files, audio and voice
      messages are bubbles in the sender's color, with or without a caption: the card or player sits 8px from the
      bubble's start, top and bottom, and captions and quotes 12px. File bubbles fit the file name, from 268px up to a
      bubble's maximum, and keep no time column: the time ends the size line, under 36px buttons centered on the name's
      line. Polls are drawn in a bubble, with options, bars and counts 12px from both ends and the time at the end of
      the vote summary. Pointed at, an option's radio gets a 2px accent ring (white in your own bubbles), and pressed, a
      light fill as well; the option itself is never filled (2026-11-23). The modern and IRC layouts keep 8px option
      cards. File and link icons are 44px squares with 24px glyphs. The time over pictures, GIFs, stickers and maps is a
      20px dark badge 8px from the corner, like a GIF's label and a video's length. Link previews end with a row for the
      time under the last card. A picture's box is filled with the bubble gray while it loads, and a voice message shows
      its player, disabled, at full size while its file downloads. Hidden media's placeholder takes the next gray when
      hovered, its eye 8px from its 13px medium label. In bubbles, a legacy 1:1 call card is a stacked 290px card, its
      type, state and buttons on rows of their own and the time 12px from its bottom and end; in IRC the card leaves the
      caller's avatar and name to the row. Ongoing call cards are 60px, their content 12px from every edge.
    - **Timeline pieces:** reaction chips are 24px pills with their content 8px from each edge, custom emoji included,
      and the add-reaction button (group and IRC layouts) is a 24px circle. In bubbles the chips have no outline (a
      transparent border keeps their shape in forced colors): your own is the accent with white
      (`--cpd-color-bg-accent-rest`, `--tl-color-on-accent`), other people's an accent tint
      (`--cpd-color-bg-badge-accent`, `--cpd-color-text-badge-accent`). Hovered and pressed, yours takes the accent's
      hover and pressed fills, other people's a deeper tint (`--tl-color-bg-badge-accent-hovered`, `-pressed`). The
      count is body-sm medium (13px) in tabular digits trimmed to their cap height. The modern and IRC layouts keep
      Element's outlined chips and the 24px pinned badge. A reaction's tooltip names its emoji ("reacted with 👍"). While
      three or fewer people reacted, in DMs too, a bubble's chip shows their 16px avatars in place of the count: each
      4px under the next, cut away around it with a 1.5px gap, and the last one 4px from the chip's end, as from its top
      and bottom. The summary of the thread open in the right panel is drawn as selected (`aria-current`): a 2px accent
      border, its reply count and icon in the accent (2026-11-23). Voice and audio play buttons, their played part, poll
      choices and result bars, and file and link icon tiles are in the accent in other people's bubbles
      (`--tl-color-bg-media-icon`, `--tl-color-media-played`) and white in your own, where the play button is a white
      circle holding the bubble's blue glyph, as in Telegram's Day and Night themes (`--tl-color-bg-media-play`,
      `--tl-color-on-media-play`). Hovered and pressed, the play button takes the accent's deeper fills, or a
      translucent white in your own bubbles. Every separator (dates, jump to date, "Originally sent …", search results,
      edit history, export) is a 24px gray pill with 13px medium text and no lines; the jump-to-date chevron sits on the
      middle of the date's lowercase letters. Search highlights round to 4. The end of message search results ("No more
      results", "No results") is a centered line of 13px secondary text with 8px above and below, in place of a heading;
      a room search that found nothing has none, as its bar already says so (2026-11-23). The jump-to-bottom count is a
      20px circle for one digit and a pill for more, centered on the button's bottom edge; it is the room list's accent
      counter, gray only in a muted room without mentions (2026-11-23).
    - **Controls and fields:** buttons, including the older 40 to 52px ones, are 36px pills with Compound's hover and
      pressed colors; tooltips have no arrow. Notification keywords are 36px chips; the keyword field, or its chips once
      there are keywords, end the Mentions and keywords card 16px above its edge, as a bordered box at a card's bottom
      does (2026-11-29). The sessions filter is a 36px chip, transparent until hovered, with a 264px menu. The invite
      dialog's address bar is a 36px pill field that grows by 32px per row of 24px pills, the Invite button beside its
      first row. A labeled SSO button's logo sits 6px from its start, top and bottom; several providers form a row of
      36px circles 16px apart. Beta cards and the verification options round to 12, and the verification panel's buttons
      sit 16px under their text; beta cards pad 12 × 16 and leave out the illustration column when they have no
      illustration. Dialogs are 30 inside a 42 Glass frame and clip their scrollbars to their corners. A radio's label
      starts 12px after it, and radios stack 12px apart everywhere: settings, dialogs (export, the server picker,
      leaving a space) and polls (2026-11-23).
    - **Right panel and panels:** every right panel card keeps its content 12px from both edges, like its header. Room
      info, member info, the member list, the threads list and the notifications card highlight their rows 4px from the
      edge with the content 8px inside; the member list's 56px tiles have no dividers and hold the avatar 12px from the
      start, top and bottom. The document, PDF and Markdown viewers use the cards' 12px edge. Settings tabs are 36px
      pills with the 20px icon on the dialog title's edge (circles in a narrow dialog). Theme choices are 44px pills
      with the radio 12px from their top, bottom and start; a click anywhere on a pill chooses its theme, and the pill
      hovers, presses and is ringed as a whole, as the layout and image size cards are (2026-11-24). Those cards have a
      44px header, the radio 12px from their top and start and its label 12px after it, and under a separator the
      layout's preview or the drawing, flush with the card. Layouts stretch across the settings card, image sizes are
      two equal columns 16px apart, and the boxes of every group are 16px from the settings card's edges (2026-11-24).
      Previews pad 12px and are drawn in the regular weight. Home page tiles are 12px cards; space home tiles pad 16
      (76px tall). Cards inside a settings card, such as a session's details, pad 12 × 16 like it and round to 4: its 12
      pushed inward by their 16px inset, kept at the floor (2026-11-20). Bordered boxes there (the session security box,
      the microphone alert, the versions box, the layout and image size choices) round to a row's 8 (2026-11-23; the
      session security box was 4). Media in the Files card has no download button under it (the message menu saves it),
      and the card's voice players span it. The People pane's search and Invite button and the Threads pane's filter sit
      in a second header under the card's (`mx_BaseCard_controls`, 2026-11-24): 64px, inset 12px, over a line as wide as
      the card. In the people list the line before those invited is drawn on the first of their tiles, so each tile is
      56px and the list keeps its height as it scrolls. The Pinned card's Unpin all is a row docked at its bottom, all
      of it the button, its accent label under the composer's 1px line: 51px in all, as tall as the composer beside it
      with one line of text, inset 8px (2026-11-24). Destructive rows (Leave room, Report, Ignore, the admin tools)
      hover and press in the menus' red (2026-11-23). In the space panel, Threads and Settings are 40px circles when
      collapsed and 40px rows when expanded, like the space buttons. In light themes, where the panel is as white as the
      selected space's inverted badge, that badge is ringed in the plate's color. The space panel's counters stay 20px
      (24px with their 2px ring), with 11px digits, at every font size, as its tiles don't grow (2026-11-23). The list's
      scroll area starts 4px above the first space, so neither a badge's ring nor the focus ring is clipped, and what
      the focus scrolls to stops 16px from the list's ends (2026-11-24). The room intro's avatar upload badge is filled
      with the accent and holds a white camera, like the settings avatar's badge. The widget picture-in-picture is 25
      around its 12px widget, with a 36px back button.
    - **Empty states** (2026-11-23): one shared view, `EmptyStateView` (shared-components `telement/core`), centered
      both ways in its area. Its panel size, for the right panel and the room list, is a 56px icon tile, a 20px semibold
      title 16px under it, a 15px secondary description 8px under the title, and buttons 24px below, 16px apart, the
      text no wider than 360px. Its compact size, for popovers, is the tile over a 13px secondary caption. Right panel
      cards keep the accent glow behind the tile, and the room list's states have an icon tile per filter. The Files
      card centers its empty state like the Threads and Pins cards, and the empty Threads and Pins cards point to a
      message's right-click menu. An empty space's home shows "No rooms yet" in the panel size, 44px under the header's
      buttons, with Add existing room and New room for people who may add rooms and the text alone for others; its bulk
      buttons hide while nothing can be selected. Explore hides its Suggestions title while there are none and keeps the
      server picker.
    - **Headers and viewers:** icon buttons in the room header, right panel card headers, the thread list and both media
      viewers are 36px circles around 24px icons; the legacy call header's hold 20px icons, as does the thread list's
      mark-all-read button. Every right panel card header button (the options of a thread and of a widget; since
      2026-11-24 there is no back or close) is filled at rest with the fill of Compound's secondary icon buttons
      (`bg-subtle-secondary`), and `bg-subtle-primary` when hovered or pressed. The card's title is 17px semibold in the
      primary text color, the size, weight and color of the room's name in the room header (2026-11-29). The room header
      and card headers inset their content 12px, and the room's name runs up to the header's 12px gap before its
      buttons. The face pile is a 36px pill, marked open on every page of the People pane, as each pane's button is. The
      image and video viewers share a 68px top bar, filled, in the dark theme's colors, with the sender and the buttons
      16px from the edges; both show the sender as a semibold name over a gray date. The video viewer's speed menu is a
      12px menu with 8px items inset 4px, and the PDF viewer's zoom buttons and page field are 36px. The room header's
      call buttons are named by their tooltips alone, which label them through `aria-labelledby`
      ([element-web#35984](https://github.com/element-hq/element-web/pull/35984), 2026-11-23).
    - **Pickers and chrome:** the emoji picker's category tabs sit at its top above the search field, highlight as 36px
      circles, and mark the selected tab with a 20px line with round ends; headers, emoji, quick reactions and the
      search field share an 8px inset. The Frequently used tab is Compound's 24px history icon in place of a clock
      emoji, in an icon button's colors, and in the disabled icon color while there are no recent emoji. Emoji cells are
      38px squares rounded by 4 (rows 2px shorter). The reaction menu rounds all four corners to 27 and clips the picker
      along its 26px inner edge. Legacy search boxes (Forward, Add existing rooms, space home) match the room list's
      search field. Small toasts center their icon on the first line, so a one-line toast is 36px. The action bar's
      label items are 28px like its icon items.
    - **Room list:** rows are 72px, with a 64px plate inset 4px and rounded by 8, holding a 48px avatar 8px from its
      start, top and bottom. The search field, header, filters and rows share a 12px edge; header buttons are 36px with
      24px icons, and filter chips 28px with their labels centered by cap height. The sort and compose menus open over
      the list, aligned to their button's end, and a header button draws its glyph in the accent while its menu is open.
      The filters' 28px chevron follows the chips, outlined like them, with their hover border. Badges sit on the row's
      bottom line; unread counters and the @ are 20px at the default font size and grow with it (30px at 24px), so one
      digit is a circle and longer counts are pills.

    Linux screenshot baselines that show these surfaces are out of date until regenerated in Docker (see
    [open questions](#open-questions)).

### Colors, type and components

Decided 2026-11-17 after a second inventory (five audits: fields, menus, icons and buttons, dialogs, colors and type)
for what the existing [Radius and spacing](#radius-and-spacing) rules didn't cover. Review page with the findings:
https://claude.ai/artifact/BVZ6pyrzyasmRRAVMFxxB7.

- **Accent:** Telegram blue by default instead of Compound's green: Telegram for macOS's #2481cc in light themes and
  #2ea6ff in dark ones, step 900 of a 14-step `--tl-accent-*` scale in `telement/tokens.css` that Compound's accent
  tokens point at (success stays green). White text on #2481cc is 4.1:1, under the 4.5:1 guideline for small text; kept
  by choice, as in Telegram. Links use the accent. What sits on an accent fill (counter digits, the @, checks, radio
  dots, switch knobs) is white in every theme (`--tl-color-on-accent`); dark themes fill with step 800 (#0183d3,
  4.05:1), dark high contrast with step 600 (7:1). Compound's dark primary buttons keep their light fill and dark text.
  Compound's info blue follows the accent, so the accent is the only blue; the status glyphs next to the room name are
  secondary gray, as they aren't actions (2026-11-18). To come: overriding it with the system accent color where the OS
  has one (macOS sets it system-wide; CSS exposes it as `AccentColor`). Element's custom themes and the legacy-light
  and legacy-dark themes they were built on are removed (2026-12-15): an account that chose one gets the light theme.
- **Letter avatars** are Telegram's: a gradient from its avatar palette with white initials in both themes
  (`_CompoundOverrides.pcss`), as Compound's pastel and dark circles had no contrast with hovered rows (1.0:1). The
  gradient runs under the transparent border (`background-origin: border-box`), so its top and bottom pixel rows don't
  show the other end's color. As in Telegram, an avatar shows its letters until its photo loads and keeps them if the
  photo fails, with no flash for a photo already shown (`Avatar` in shared-components `telement/core`, 2026-11-23).
- **Color roles:** one Compound token per role, light and dark from Compound, named `--tl-color-*` in
  `telement/tokens.css`: one secondary text color (`text-secondary`) for meta, previews, captions, timestamps and
  placeholders; one divider (`separator-primary`); one hover fill (Compound's secondary hover); one pressed fill, also
  for keyboard selection in lists; one media overlay. Rows, menu items and tabs hover and press as strongly as the room
  list: the secondary hover and pressed fills take the next steps of Compound's translucent gray (`alpha-gray-300` and
  `alpha-gray-400`, about 1.12:1 and 1.3:1 on the page). Every control is a step deeper pressed than hovered, including
  icon buttons and chips (`--tl-color-bg-subtle-pressed`) and the selected room's plate and filter (2026-11-21). Unread
  counters and mentions look like the room list's everywhere: accent counter, gray when muted, accent @; red is left for
  messages that failed to send (2026-11-21).
- **Type:** Compound's eight sizes only: 12px becomes 13 (11 in badges), 18 becomes 20, 10 becomes 11, bold becomes
  semibold. Settings and their dialogs use 11, 13, 15 and 20, with `strong` at 600 (2026-11-20). Identifiers (Matrix
  user and room IDs, room addresses, server names, usernames, copyable values and code) are drawn as typed:
  `--tl-font-feature-settings-identifier` turns off Inter's contextual alternates, which draw an "x" between digits as a
  multiplication sign ([element-web#25538](https://github.com/element-hq/element-web/issues/25538), fix proposed
  upstream in [element-web#35996](https://github.com/element-hq/element-web/pull/35996)), and keeps kerning and
  ligatures.
- **Dialogs:** one anatomy. Content, title, body and footer on a 24px edge; a close button on the title's line in every
  dialog; titles 20 semibold (Compound heading-sm), start-aligned except hero cards (security flows, big icon), which
  center. Footer: Telegram-style flat accent text buttons at the bottom right, Cancel before the action, red for
  destructive, in one shared component, `DialogFooterView` (shared-components `telement/core`, since 2026-11-23): 36px
  pill text buttons with labels 24px from the dialog's end and bottom and from the content above, their boxes hanging
  12px past those edges, concentric with the corner (18 in 30); 8px apart, also when they wrap and stack; accent labels,
  red for destructive, the disabled color when disabled; a gray hover, red for destructive. A button with
  `aria-disabled` looks disabled but can still show a tooltip saying why; a spinner sits 8px before its label. The link
  dialog's Remove sits at the footer's start. Hero cards use the footer too, their filled first button now the last text
  button, without icons. So do the encryption cards: in the Encryption tab, the login flow's steps (Sign out, Can't
  confirm?, Use recovery key, Use another device), resetting the identity and the auth dialog's cross-signing step. In
  those two dialogs the card is the dialog's body, without a border, 16px under the auth dialog's title. Unpin all and
  Share (Copy link alone) end in it as well. Widths: 400 confirmations, 480 forms, 640 lists, 980 tabbed settings. Image
  and video viewers, the search dialog, spinner, maps and dial pad are unchanged. The Create a space popover is laid out
  as a 480px dialog without a close button: its title on a line 16px from the top, beside the back button after the
  first step; the rest on the 24px edge; corners of 32 around its 8px cards. It opens beside the space panel, level with
  its button, and stays inside a small window, scrolling there (`usePlacementBesideSpacePanel`, 2026-11-24). Since
  2026-11-21:
    - A fixed-width dialog nobody sized is a 480px form. Alerts and confirmations are 400 (error, question, text input,
      confirm user action, sign out and, since 2026-11-23, Unpin all); lists are 640 (view source, poll history, edit
      history, add existing rooms, invite), as are developer tools, a widget's own dialog and the screen sharing picker
      (2026-11-23; upstream's 752 until then).
    - Destructive confirmations draw their action red (ignore, remove message, deactivate account). A confirmation's
      password step has the dialog footer, Cancel before the action at the bottom end, which moved Deactivate account's
      button to the footer's end. Disabled legacy dialog buttons use Compound's disabled look.
    - Dialog text is primary, help and subtitles secondary. Create poll and Leave space follow the anatomy. Content
      scrolling above the footer keeps whole focus rings: Create poll's ends 24px above the footer's line, as its labels
      are 24px under it; Leave space, removing or banning from a space and developer tools let their scroll area reach
      4px past the content edge and 12px toward the footer's labels, which stay 24px under the last line (2026-11-29;
      Leave space and developer tools through `dialogScrollArea` in `_common.pcss`). Developer tools' content is on the
      24px edge. Create a space titles on its back button's line and Add existing rooms on the close button's, in 20px
      semibold, with the space's avatar on the dialog's edge. The text input dialog's field is the shared 36px field;
      Create room's address spans the dialog; Add existing rooms lists in the Forward dialog's 52px rows; View source
      labels its event like a settings group, with its copy button at the top; the Polls dialog is titled like every
      dialog, with 16px poll icons, and filters with the room list's 28px chips, the polls 20px under them without a
      card (2026-11-23); the space type choices are titled in 15px semibold.
    - The loading screen says "Sign out" rather than "Logout".
    - Both report dialogs (a message, a room) share one form (2026-11-23): the reason in the shared field with its label
      on its border, help 4px under it, then the option as a switch row, the blocks 16px apart.
- **Settings** are grouped as in Telegram (`settingsGroupLabel`, `settingsGroupCard` and `settingsGroupHelp` in
  `_common.pcss`): each group's rows sit on a card rounded by 12 with 12 × 16 padding, under a 13px secondary label and
  over 13px secondary help, both 8px from the card and on its 16px content edge. Groups are 24px apart, with no
  separators between them and no lines under headings or profiles; a fieldset inside a card keeps its label and help
  without a card of its own. The dialog title is the only large heading: section and subsection headings are group
  labels, a section's subheading is help under its card, and room settings tabs leave their name to the title. The
  cards sit on a gray pane from the tabs' top to the dialog's end and bottom edges, starting 16px before the cards, with
  a 12px corner by the tabs. Light themes put cards in the dialog's white on Compound's gray 300; dark themes put the
  pane in the page canvas and the cards in the raised dialog color, as Telegram's night theme does; high contrast themes
  also outline the cards (`--tl-color-bg-settings-pane`, `--tl-color-bg-settings-card`,
  `--tl-color-border-settings-card`). Fields and dropdowns span their card. Since 2026-11-23 a field at a card's top
  sits 16px under its edge, keeping the floated label at least 8px inside; a fieldset in a card still has no padding;
  the Encryption tab's hero cards pad 24px all round, so their content and footer labels share an edge, as do the login
  card's, 24px from its sides. The room Notifications options are rows like the Security tab's join rules: the radio on
  the card's content edge, a 15px semibold label 12px after it, a 13px secondary description 4px under the label, 16px
  above and below each row, separators between rows. The Sounds block shows the sound's name in regular secondary text
  and "Set a new custom sound" as a 15px semibold label 8px above an outline "Browse…" button. Beta cards are settings
  cards; in dark themes the Video rooms beta shows a dark illustration, loaded only there. Since 2026-11-20:
    - Tabs end on the dialog's 24px bottom edge rather than 100px below the last card. Space settings are titled and
      laid out like room settings ("Studio: General", a lock icon, the profile editor), leaving their tab's name to the
      title. The room Polls tab, which drew its filter as the room list's 28px chips, is gone; the Polls dialog draws it
      so now (2026-11-23).
    - Intros are help under their cards, as is the language's reload hint since 2026-11-23; the notification grids are
      subsections labeled above their cards, with Mark all as read on its own card. Disclosures are accent semibold text
      buttons without an underline. Legacy radios have their label 12px after them and rows 12px apart, like Compound's,
      in settings and, since 2026-11-23, everywhere. The phone number's country code sits inside the field without a
      divider. The keyboard tab draws arrow keys with Compound's arrows in 24px keys, their hidden text kept inside the
      key (`visuallyHidden` in `_common.pcss`), so the tab scrolls alone and its pane runs to the dialog's bottom
      (2026-11-29).
    - The encryption details are menu rows on the card. Unselected theme chips, layout cards and image size drawings
      take Compound's darker outline gray, 3:1 or more against the card. Dark high contrast's deeper accent fill is
      under 3:1 on the cards, so there a checked radio is ringed in the accent's border color
      (`--tl-color-border-radio-checked`), poll options in bubbles included.
    - The Account tab opens with the profile text and controls of the client's cached capabilities, so nothing changes
      or moves once the server answers. Since 2026-11-24 the email addresses, phone numbers and account page load as the
      client starts (`OwnAccount`); Appearance's previews and the Account tab show the name and photo the client has
      (`useOwnProfile`); Preferences shows the spell checker as the desktop app last had it (local storage
      `mx_spell_check`) and the app's language from the first render.
    - Rooms' and spaces' profiles share one layout (`.mx_RoomProfileSettings_profile` in `_RoomProfileSettings.pcss`,
      2026-11-24): the photo at the start, 16px from the card's edges, the fields 16px after it, wrapping under it where
      they would be narrower than 240px. Since 2026-11-29 the account's is a header like Telegram's settings
      (`ProfileHeaderView`): a 64px photo 16px from the card's top and start, with a 24px camera badge; 16px after it
      the name, 20px semibold, cut short on one line, and 2px under it the username, 13px secondary, with its copy
      button 4px after it, both centered on the photo; a 36px pencil (Compound's edit icon at 20px) with its box on the
      content edge. The pencil turns the name into the field, with Save and Cancel: Enter saves; Escape, Cancel or
      leaving it unchanged closes it; focus goes into the field, after the name, and back to the pencil. An error under
      the field grows the card downwards. Settings search's Display name finds the pencil.
    - Email addresses and phone numbers are 44px rows (2026-11-24, `settingsRow` and `settingsRowText` in
      `_common.pcss`), 52px with a second line, as for one yet to be verified, with Remove as red text at the end.
      Remove asks in the 400px confirmation dialog ("Remove <address>?", what removing unlinks, Cancel and a red Remove;
      2026-11-26). An accent row under them opens the form that adds one, which was always there.
    - A row's text buttons (Remove, Share, Revoke, Unban, Unignore, View rules, Unsubscribe) put their 36px hover pill
      8px from the card's side, as far as from the card's top in a 44px row at the top, with their labels on the 16px
      edge (`settingsRowActions` in `_common.pcss`, 2026-11-29). The spell check languages (Windows and Linux) and the
      ban list lab's rules and lists are 44px rows with such buttons: Remove and Unsubscribe in red, View rules in the
      accent. A room address's × asks in the same 400px dialog ("Remove <address>?": a published address stops being
      published, a local one is deleted from the server; Cancel and a red Remove) instead of "Are you sure?" in its row
      (2026-11-29).
    - Since 2026-11-23 each group has one label: a section's heading is hidden when its first group has its own label,
      and names the group for assistive technologies instead; "Account management" over Deactivate account is gone. Show
      media in timeline is its own group, labeled above its card with help under it; the invite avatars toggle stays in
      Moderation and safety. A notification toggle that needs the one above it is indented 24px under it and disabled
      while that one is off, as Sidebar's are.
    - Single-choice settings are Telegram's value rows (2026-11-23; `ValueRowView` and `SettingsRowList` in
      shared-components): 44px rows with the label on the card's 16px content edge, the value in secondary text at the
      end, cut before half the row, and a 16px chevron 4px after it, opening Compound's menu aligned to the row's end
      with a trailing check. The hover fill sits 4px inside the card's sides, rounded by 8; rows touch, and the card
      pads 4px where a row comes first or last. They replace dropdowns with labels above for Roles & permissions (22
      rows; a custom level shows its number, and "Custom…" opens a 36px number field), the level for adding privileged
      users, the language, the time zone, the microphone, the speaker and the camera. The notification targets are such
      rows without a menu, the device with its app at the end (2026-11-24). A menu of more than 20 options (the time
      zone's and the language's) starts with the 36px search pill, 8px from its edges, over a list 8.5 rows tall that
      keeps its height and width while filtered and opens scrolled to the checked choice. Focus stays in the pill; the
      arrow keys and the pointer move one highlight; Escape empties the pill, then closes the menu. On the pressed fill,
      which a row keeps while its menu is open, its secondary text is gray 1000, gray 1100 in dark themes
      (`--tl-color-text-secondary-on-pressed`); on the hover and keyboard focus fill the dark theme alone takes gray
      1000 (`--tl-color-text-secondary-on-hovered`). Both are 4.5:1 or more in every theme.
    - The font size is a slider (2026-11-24, `SliderRowView`), like Telegram for macOS's Text Size: the label, with the
      size at the row's end, over a slider between a small and a large A with a step for each of the 19 sizes. Dragging
      scales the preview alone; the app takes the size where it is let go.
    - One-off and destructive buttons are text rows on the card's edge (2026-11-23, `ActionRowView`), like Telegram's
      Log Out and Clear Cache: Leave room, Leave space, Deactivate account, Sign out and Clear cache and reload in red
      with the menus' red hover; Mark all as read, Check for update and Show advanced in the accent with the gray hover;
      all semibold since 2026-11-24. Added 2026-11-29: in red, Disconnect from the identity server (with what
      disconnecting means as help under it), Reject all invites, message search's Reset (which ends its open Advanced
      disclosure 4px from the card's bottom) and the notifications lab's Reset to default settings; in the accent,
      Accept all invites and the lab's Mark all as read. A row whose action is under way shows a spinner at its end. A
      row that opens a list or shows more under it is regular weight, in the text color, with a chevron, like Help &
      about's Access token, which opens its warning and copy field. No settings card has a filled or outlined red button
      anymore (2026-11-29).
    - Privileged and muted users are 52px person rows (2026-11-23): a 36px avatar on the content edge, the name over the
      Matrix ID in 13px secondary text, and the role as a value menu at the end, applied as soon as it is chosen, after
      the member info's warnings for demoting yourself or promoting someone to your own level. Banned users are such
      rows without a menu (2026-11-29): under the Matrix ID, who banned them and why on one line of 13px secondary text
      ("Banned by Alice · Reason: spam", instead of a tooltip), which keeps the row 70px tall where a separate line for
      the reason would make it 89px; Unban is red text at the end. Ignored users are 44px rows: the Matrix ID drawn as
      typed and Unignore as accent text at the end.
    - Room and space settings' Advanced tab is one Room (Space) information card (2026-11-29, `SettingsInfoRow`):
      Internal room ID as a 44px row, the ID in secondary text drawn as typed, cut short with the whole ID in a tooltip,
      and a copy button whose glyph ends on the content edge; Room version with its value; the older room ("View older
      messages in <room>", without upstream's period) and the upgrade as accent rows; the unfederated note and the
      upgrade warning as help under the card. Copy fields no longer float a label.
- **Menus:** one menu spec for every floating menu and dropdown (the geometry in Radius and spacing) and one dense list
  spec for autocomplete, receipts and search results; the right panel lists keep their larger 24px icons and medium
  labels. The selected option has a 16px check at the row's end in the text color, as in Telegram's menus, and a menu
  title is a 32px row; since the room Notifications submenu took the check (2026-11-21), no menu has radios. Only
  submenus have chevrons. Destructive items are red with a red hover everywhere, as strong as the gray one and a step
  deeper when pressed: Compound's red 300 and 400 in light themes, where its lightest red barely shows on white, and a
  translucent red over the raised gray in dark ones (2026-11-21). Upstream menus no one had restyled (jump to date,
  server picker, read-receipt popup, autocomplete, which floats above the composer) follow the spec too. In dark themes,
  where shadows don't show, menus, pickers, the autocomplete, dropdowns and dialogs are one gray step lighter than the
  page (Compound's raised canvas), and the hover, pressed, subtle and disabled fills and separators inside them one step
  further (`floatingSurface` in `_common.pcss`, 2026-11-18). Raised that way, they share the color of other people's
  bubbles, so dark themes give them a stronger shadow (`--tl-shadow-floating`), and a dialog's glass frame stays one
  step lighter than its body. The user menu opens at the space panel's edge, clear of the space badges.
- **Fields:** one field spec (36px, 1px border, 8 radius, 15px text 12px inside, floated label) for legacy and Compound
  fields alike: a hover border; the accent as the focus color (`border-focused`) for borders and rings, a step deeper in
  light themes so a focused field's label stays 4.5:1; one invalid and one disabled look. Every search is the filled
  pill, with a visible focus ring.
- **Switches** are Telegram's, for Compound's switch and the legacy `ToggleSwitch` alike (`_CompoundOverrides.pcss`,
  `_ToggleSwitch.pcss`): the off track is filled with the separator gray of its surface instead of outlined, and the
  knob is white with a soft shadow (`--tl-shadow-switch-knob`) in both states. That gray is under 3:1 against the page,
  as in Telegram, so high contrast themes fill the off track with Compound's outline color (`--tl-color-bg-switch-off`).
  Disabled switches keep Compound's disabled knob and checked track, with the separator gray off track and a flat knob.
- **Icons:** 16 (menus, inline status, 24px buttons), 20 (composer, buttons with labels, 28px buttons, toasts, tabs,
  badges), 24 (header-class icon buttons including media viewer controls, right panel rows) and 48 (media play), as
  tokens. The image viewer's ··· and the video controls become 24, status glyphs a fixed 16, space panel tiles 24, and
  the room list's dial-pad and explore buttons plain 24px icon buttons. One icon family: Compound's outline icons in
  menus, lists, headers and tabs (Solid only for badges, toasts and status), no legacy `res/img` icons. Where Compound's
  glyph is much smaller than its neighbors, its larger variant is used: End poll `polls-end`, Collapse reply thread
  `collapse`, Share `share-ios`, Save as and download `download-ios`, external URL `pop-out`, the room list's compose
  button `compose`. The sending clock in room rows is 12px in the checks' 16px slot. Mark as read keeps Compound's
  filled envelope, which has no outline variant.
- **Buttons:** filled, outline and plain (each with a destructive variant), inline links, icon buttons at 24/28/36. The
  32px icon buttons become 36, the `_sm` kinds and the 156px minimum go, every button uses Compound's disabled look, and
  standalone link buttons lose the underline. Inline links are underlined in the weight of the sentence around them.
  Every link that leaves the app is an underlined `ExternalLink` with its external icon (bridges, Labs, key storage
  help, managing a session on the account's page, the sticker bot in Settings › Stickers), which stays on the line of
  its last word. Views in shared-components use its counterpart there, `ExternalLink` in `telement/core`: Compound's
  `Link` drawn the same way, as the app's styles for plain links leave Compound's alone.
- **Focus** (2026-11-21): one keyboard focus ring for the whole app, Compound's 2px ring in the focus color, 1px outside
  the element, following its corners (`apps/web/res/css/telement/FocusRing.pcss`). It replaces the browser's ring, so
  buttons, links, tabs and avatars without their own ring get it; it sits in the lowest cascade layer, so a component
  that draws its own ring, an inset one or none keeps it. Upstream's transparent outlines "for enhanced visibility under
  contrast control" apply only in forced colors, where they are drawn, and never to a focused element, as elsewhere they
  took the ring's place (`forcedColorsOutline` in `_common.pcss`). A focused message is marked by its band instead
  (2026-11-24, see [radius and spacing](#radius-and-spacing)). Rings follow the shape of what they ring: the room's name
  in the header gets a row's ring inside the header. A focused panel separator is drawn in the focus color, as its hover
  gray is under 3:1.
- **The rest:** four shadows (floating, raised, edge, on media), Compound's tooltip only, two toasts on tokens, eleven
  avatar sizes (14, 16, 20, 24, 32, 36, 40, 48, 64, 80, 120), three durations (100ms, 200ms ease-out, 300ms), with the
  jump highlight's 1.5s fade the one exception (2026-11-23). A theme switch is instant (2026-11-29). `setTheme` turns
  every transition off (`mx_TelementThemeSwitching` on the root, `telement/theme/suspendTransitions.ts`,
  `_ThemeSwitch.pcss`) until two frames after the new theme is in place, so hover and press transitions don't fade
  controls from the old theme's colors. It changes Compound's theme class on the body only once the new theme's
  stylesheet has loaded, as it turns the old ones off, so Compound's colors and the stylesheet's change in one frame.

### Floating toolbar

Checked 2026-11-11 whether the hover toolbar can go. The message menu lacked these toolbar actions: resend and cancel a
failed or pending send, download media, hide media, expand or collapse a quote, and reply in thread on a deleted message
that has a thread. The thread list and notification tiles have no message menu, so "View in room" and "Copy link to
thread" existed only in their toolbar. These had to reach the menu before the toolbar could go.

Decided (2026-11-16): hovering a message shows no toolbar, as in Telegram; the right-click menu has all its actions.
Keyboard focus on a message still shows it, as keyboard users reach the actions that way (macOS keyboards have no
context menu key). The message menu gained Retry and Cancel for a message, edit or removal that is sending or failed,
Hide for shown media, Expand and Collapse for quotes, and Reply in thread on a removed message with a thread. A thread
in the thread list opens its own right-click menu with "View in room" and "Copy link to thread". "Save as…" already
covered the toolbar's Download, and since 2026-11-23 the toolbar's own button saves the same way. Upstream's Playwright
specs that hovered a message to click its toolbar now right-click it and choose from the menu.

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
  could add a key claiming to be someone's and forge their history. Emoji verification proves who the devices are; it
  doesn't prove who wrote each entry.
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
go to the public issue tracker; security reports are written by hand. Removed on 2026-11-11:

- **PostHog:** `PosthogAnalytics`, `PosthogTrackers` and every tracking call, the opt-in toast, settings and "learn
  more" dialog, `DecryptionFailureTracker`, and the `posthog-js` and `@matrix-org/analytics-events` packages (including
  the `metricsTrigger` fields on dispatcher actions).
- **Sentry:** `sentry.ts`, the webpack plugin and Desktop's `@sentry/electron`. Five view models that took `logger` from
  `@sentry/browser` now use matrix-js-sdk's.
- **Bug reports and feedback:** rageshake log capture and upload, the bug report and feedback dialogs, the user menu's
  Feedback entry, beta feedback, `/rageshake`, and the "submit debug logs" buttons and links.
- **Element Call and timing metrics:** the analytics and log settings passed to Element Call, the rageshake capability,
  and the `io.element.performance_metric` events sent into rooms.
- **Desktop's log (2026-12-10):** Element Desktop keeps its main process's log in the app's data folder (`main.log` and
  the one before it, 5 MB each at most) to send with bug reports. Telement keeps the files, for attaching to an issue by
  hand, without the code that reads them into a report.
- **Config keys:** `posthog`, `analytics_owner`, `sentry`, `bug_report_endpoint_url`, `uisi_autorageshake_app`.
- The Security tab's "Sessions" toggle, which records the client's name, version and URL in the user's own account data,
  moved out of the analytics section and always shows under Privacy.

Still contacting Element by design, to revisit: the identity server and integration manager (Scalar) defaults, and the
Jitsi default `meet.element.io`.

## Open questions

Answered on 2026-11-23: developer tools, a widget's own dialog and the screen sharing picker hold neither a form nor
a list and kept upstream's 752px width; they are 640px wide, a list's width (see
[colors, type and components](#colors-type-and-components)).

Answered on 2026-11-16 (see the decision log):

- Typing in one-to-one chats keeps Element's "Alice is typing …".
- Narrow media in bubbles keeps the plain fill.
- The map in reply quotes has no attribution. Telement didn't change it, so it is an upstream bug for the list of
  [upstream pull requests](#upstream-pull-requests), and Telement doesn't fix it.
- The identity server, integration manager and Jitsi keep Element's services as defaults for now.

Raised and answered on 2026-12-02 by [video messages](#video-messages-round-video-notes):

- Enter and Space on the record button start a recording and a click, assistive technology's too, switches voice and
  video. The arrow keys on the button and Ctrl+Alt+V (Cmd+Option+V on macOS) switch them as well.
- The pinned messages card shows a video message at 150px, as large as pictures there get, instead of its full 280px.

Deferred work:

- [Authenticated key backup (MSC4048)](#authenticated-key-backup-msc4048), so history restored from key backup stops
  showing the authenticity warning.
- About 180 Linux screenshot baselines (Playwright and the shared-components visual tests) show surfaces changed by
  [radius and spacing](#radius-and-spacing) and the room list rows. The stories of upstream views Telement restyled
  still have upstream's baselines: `ImageBodyView`, `VideoBodyView` (its `ready-auto.png` shows the native `<video>`),
  `ReactionsRowButton`, `NotificationBadgeView`, `UserMenu`, `DmOngoingCallTileView`, `PlayPauseButton`, `SeekBar`
  and `DeleteKeyStorageView`. New stories have none: `VideoBodyView`'s `WithoutPoster` and `WithoutDuration`,
  `ImageBodyView`'s `LoadingWithProgress` and `LoadingWithProgressOverBlurhash`, and `ReactionsRowButton`'s
  `WithReactors` and `WithReactorsSelected`. All are out of date until regenerated in Docker in one batch, and each
  needs a look before it is committed.

## Decision log

| Date       | Decision                                                                                                                                        | Details                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 2026-11-10 | `main` follows upstream release tags through signed merge commits.                                                                              | [Remotes and branches](#remotes-and-branches)                                        |
| 2026-11-10 | Node and pnpm stay; the toolchain has no Bun.                                                                                                   | [Bun](#bun)                                                                          |
| 2026-11-10 | Matrogram is a source of ideas, not code.                                                                                                       | [Matrogram review](#matrogram-review)                                                |
| 2026-11-10 | No CI workflows for now; upstream's GitHub workflows are disabled.                                                                              | [CI](#ci)                                                                            |
| 2026-11-10 | Keep all Element features; change one only when it conflicts with Telement's.                                                                   | [Telement](#telement)                                                                |
| 2026-11-10 | Element's version numbers; release tags are `telement-vX.Y.Z`.                                                                                  | [Versions and release tags](#versions-and-release-tags)                              |
| 2026-11-10 | Desktop app ID is `dev.hloth.telement`.                                                                                                         | [Desktop](#desktop)                                                                  |
| 2026-11-10 | Telegram Web A wallpapers may be used under GPL-3.0 with a notice.                                                                              | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-11-11 | Stickers sync natively through spec image packs in a hidden pack room.                                                                          | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-11 | Desktop keeps matrix.org, `vector.im` and Scalar; drops Element's updates, crash reports, analytics, maps key and policy links.                 | [Desktop](#desktop)                                                                  |
| 2026-11-11 | OAuth client URI is `https://telement.hloth.dev`.                                                                                               | [OAuth login](#oauth-login)                                                          |
| 2026-11-11 | Installer publisher is Viktor Shchelochkov; macOS builds are signed and notarized under his Developer ID.                                       | [Building](#building)                                                                |
| 2026-11-11 | The app icon is the white "T" on a blue gradient.                                                                                               | [Icons](#icons)                                                                      |
| 2026-11-11 | The name stays Telement, though Element's trademark policy discourages names incorporating its marks.                                           | [Element trademarks](#element-trademarks)                                            |
| 2026-11-11 | Telement's own files: author as holder, package licenses without Element's commercial option.                                                   | [Commits, tags and upstream contributions](#commits-tags-and-upstream-contributions) |
| 2026-11-11 | Video notes send MSC4546's flag and only MSC4546 flags render as circles; Telegram-style recording toggle.                                      | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-11-11 | GIF search is always on, through Klipy with each user's own key for now.                                                                        | [GIFs](#gifs)                                                                        |
| 2026-11-11 | The video note record button lands with the composer redesign.                                                                                  | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-11-11 | Telegram composer layout, click-to-open emoji/stickers/GIF popover, extras in the paperclip menu, all encryption indicators in the room header. | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-11 | Unused upstream code is deleted, not isolated; Telement's choices are hardcoded.                                                                | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-11 | Room list previews always on, no sections; stickers follow widgets; GIFs autoplay; bubbles by default.                                          | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | The settings button opens Settings directly; the quick settings popup is gone.                                                                  | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | No Apple emoji and no Telegram animated emoji; Noto Animated Emoji is the candidate for animated emoji.                                         | [Emoji artwork](#emoji-artwork)                                                      |
| 2026-11-11 | No analytics, crash reporting or bug reporting, not even as an option.                                                                          | [Analytics and phoning home](#analytics-and-phoning-home)                            |
| 2026-11-11 | Branding says Telement; help stays with Element; mobile users are pointed to Element X or any Matrix client.                                    | [Branding](#branding)                                                                |
| 2026-11-11 | Favourites become pinned chats at the top of the list, ordered by the active sort.                                                              | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | Timestamps always show, Telegram-style; right-click anywhere on a message opens its menu.                                                       | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | Arrow cursor on controls, hand only on message links, I-beam on text.                                                                           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | The room list search stays a button to Element's search dialog, with Telegram's look.                                                           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-11 | The Security tab's Sessions toggle stays visible.                                                                                               | [Analytics and phoning home](#analytics-and-phoning-home)                            |
| 2026-11-12 | Regular videos open in a full-window viewer and never play inline; length top-left, time bottom-right.                                          | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | "Save as…" for every file in the message menu and viewers, with the system save dialog where available.                                         | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | No Pinned filter; Pin/Unpin wording; mute bell next to the name; tilted 16px pin.                                                               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Pickers don't focus their search on open; 20px composer icons; buttons follow the last line.                                                    | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-12 | Radius and spacing tokens: fixed leaf radii (row 8px), containers computed concentrically without a cap, 36px controls.                         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Button pill kinds retuned to Compound md; text buttons lose the underline.                                                                      | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Muted chats show a gray unread count; notification options move from the hover bell to a "Notifications" submenu.                               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Video viewer controls auto-hide and float in a bar up to 640px wide; the reply preview reads "Reply to <name>".                                 | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Mentions in muted chats follow Element's push rules, evaluated without the room's mute rule; no reply arrow in the reply bar.                   | [Behavior changes](#behavior-changes)                                                |
| 2026-11-12 | Dialogs follow the container rule without a cap: body 30, Glass frame 42.                                                                       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Tooltips have no arrow; the composer's text field sits 8px from its buttons.                                                                    | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Quote lines in formatted text are pills like the reply quote; dialogs clip their scrollbars to the corners.                                     | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Export and Import room keys put Cancel before the primary button, like other dialogs.                                                           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | In bubbles, hovering draws no band (selection and highlights keep theirs) and your own avatar is hidden.                                        | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Date separators are a Telegram-style pill without lines.                                                                                        | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Compound Button's lg size takes the 36px md geometry through one override; legacy text fields are 36px.                                         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Header icon buttons and legacy call buttons are 36px.                                                                                           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Cards round to 12 in bubbles and 8 in the modern and IRC layouts.                                                                               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-12 | Files, audio and voice messages are bubbles, with or without a caption.                                                                         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Telegram-style room list rows: 72px, 48px avatars, time, "Sender:"/"You:" previews, typing, medium names, an accent plate when selected.        | [Behavior changes](#behavior-changes)                                                |
| 2026-11-13 | In bubbles, the selected band was a gray step darker than other people's bubbles; since 2026-11-23 it is a tint of the accent.                  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Polls are drawn in bubbles; every timeline separator is the date pill.                                                                          | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | File and player blocks sit 8px inside bubbles; file bubbles size to their name.                                                                 | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Every right panel card uses one 12px content edge, with rows inset like the room list's.                                                        | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Legacy dropdowns match the 36px text fields: text inset, font, arrow inset and menu geometry.                                                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Both media viewers show the sender the same way.                                                                                                | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Kept as they are: 24px reaction chips, 20px legacy call icons, radius 4 for URL previews in bubbles, 76px space home tiles.                     | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Room list badges always sit on the bottom line, centered and growing with the font (one digit is a circle); filter chips are 28px.              | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | The search dialog's recently viewed tiles are 58px wide again.                                                                                  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Reaction emoji, the date chevron and the keyboard hint's arrows are centered by their painted pixels.                                           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | The GIF badge matches the picture's time badge; the jump-to-bottom counter is a circle like the room list's.                                    | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Legacy fields are 16px apart and dropdown borders match theirs; legacy 1:1 call cards in bubbles are stacked.                                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-13 | Small layout fixes go upstream as about nine small PRs by component; the maintainer writes the descriptions and opens them.                     | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-16 | Upstream bugs Telement didn't cause are fixed upstream, not in Telement (the map in reply quotes).                                              | [Open questions](#open-questions)                                                    |
| 2026-11-16 | Element's identity server, integration manager and Jitsi stay the defaults for now.                                                             | [Open questions](#open-questions)                                                    |
| 2026-11-16 | One-to-one chats keep Element's typing text; narrow media keeps the plain fill.                                                                 | [Open questions](#open-questions)                                                    |
| 2026-11-16 | The search dialog's bell moves into "…"; the video viewer gets the image viewer's "…" menu.                                                     | [Open questions](#open-questions)                                                    |
| 2026-11-16 | Room list read checks: ✓✓ once any other member has read your last message.                                                                     | [Open questions](#open-questions)                                                    |
| 2026-11-16 | Hovering shows no toolbar, keyboard focus still does; its actions are in the right-click menu.                                                  | [Floating toolbar](#floating-toolbar)                                                |
| 2026-11-16 | GIFs come from GIPHY with the maintainer's key, up to R, uploaded to the homeserver when sent, without pingbacks.                               | [GIFs](#gifs)                                                                        |
| 2026-11-16 | Upstream pull requests fix one problem each, linked to one issue (Element asked to split #35844), from `fix/<name>` branches in a clean clone.  | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-17 | On macOS an unreadable keychain item leads to Quit or "Clear data and restart", which deletes it.                                               | [Keychain on macOS](#keychain-on-macos)                                              |
| 2026-11-17 | Keep the backup authenticity shield; implementing MSC4048 is on the backlog.                                                                    | [Authenticated key backup](#authenticated-key-backup-msc4048)                        |
| 2026-11-17 | Accent is Telegram blue, overridable by the system accent; custom themes are removed.                                                           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-17 | One token per color role, Compound's type scale only, one dialog anatomy with text-button footers.                                              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-17 | One menu spec (its radios have since become a trailing check), one field spec with floated labels and hover borders, icons 16/20/24.            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-17 | Menus get 32px rows, 2px separator spacing and 10px icon-to-label gaps (were 40, 4 and 12): 40px rows were too spacey.                          | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-18 | Accent #2481cc / #2ea6ff (white on #2481cc stays 4.1:1); dark themes select in #3d6a97 with white text; Telegram's gradient letter avatars.     | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-18 | In bubbles, reactions sit in the bubble before the time, your own filled with the accent; emoji-only messages lose the bubble for a time badge. | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-18 | Bubble runs: 4px joined corners, a Telegram tail and the avatar beside the last bubble.                                                         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-18 | Composer: "Write a message…", a microphone while empty, a bare accent paper plane to send; quick reactions and Copy text in the message menu.   | [Behavior changes](#behavior-changes)                                                |
| 2026-11-18 | Dark menus and dialogs one gray step above the page; white on a deeper dark accent; one blue; selected space and settings tab use the plate.    | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Your own bubbles in the accent (#2481cc light, #3d6a97 dark) with white content; times in Telegram's 80% white.                                 | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Read checks in your own bubbles and "Seen by N" in the message menu replace bubble receipts (declined 2026-11-18, chosen 2026-11-19).           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Informational rows show their time after the text; a pin before the time replaces the pinned pill; no add-reaction button in bubbles.           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Quick reactions: a capsule with 8px ends 8px above the menu, one shared shadow; menus mark the chosen option with a trailing check.             | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Accent for voice, poll and file controls, open controls, selected settings cards, the avatar edit badge and standalone text buttons.            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Forward dialog: a paper plane per row on hover; Start chat rows match its 52px rows.                                                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Settings are grouped as in Telegram: cards on a gray pane, 13px labels above and help below, no separators; room settings are "Room: Tab".      | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | English sentence case for 213 upstream strings comes from an overrides file loaded at startup, never from edits to `en_EN.json`.                | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-19 | Telegram switches: a filled gray track when off, a white knob with a soft shadow; Sidebar's spaces are toggles, Show all rooms only there.      | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Right panel card header buttons are filled circles at rest, no longer transparent until hovered; card titles are primary 15px semibold.         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Member list without dividers; space menu without a title; room list menus open at their button's end; the filters chevron is outlined.          | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-19 | Inline links keep the sentence's weight and the underline; links leaving the app show the external icon; identifiers drop Inter's alternates.   | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-19 | Your own bubbles: a white play button with a blue glyph and a white quote line; Explore rooms hides raw room IDs.                               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-20 | Agents draft upstream issues and pull request texts, which the maintainer rewrites; accessibility-only fixes go up as their own pull requests.  | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-20 | Telement commits that carry an upstream fix name its pull request in a body line, `See https://github.com/element-hq/element-web/pull/N`.       | [Upstream pull requests](#upstream-pull-requests)                                    |
| 2026-11-21 | Quick reactions sit 4px from every edge, the chevron in a 32px cell; large emoji are their message's whole box, 2px from their run.             | [Behavior changes](#behavior-changes)                                                |
| 2026-11-21 | The text of controls can't be selected; message text, links and fields can.                                                                     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-21 | Tab follows what is drawn: room info and the room list filters are one stop each; Tab closes legacy menus and leaves an empty composer.         | [Behavior changes](#behavior-changes)                                                |
| 2026-11-21 | Cards inside settings cards round to 4 (bordered boxes 8 since 2026-11-23); beta cards pad 12 × 16; alerts are 400px wide.                      | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-21 | Your own failed message keeps a red mark ringed in white; code ends 48px from its block's end, clear of its buttons.                            | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-21 | Dialogs default to 480px, confirmations 400, lists 640; developer tools, widget dialogs and the screen picker keep 752 until decided.           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Destructive confirmations act in red; password steps get the dialog footer; dialog text is primary, help and subtitles secondary.               | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Settings use 11/13/15/20 type, help under cards, accent disclosures, tabs ending on the 24px edge; space settings match rooms'.                 | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | In dark high contrast a checked radio is ringed in the accent's border color, poll options included.                                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Mention badges are in the accent everywhere, red only for messages that failed to send; no menu has radios left.                                | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | Every control's pressed fill is a step past its hover; rows and menu items hover as strongly as the room list, red items too.                   | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-21 | One app-wide focus ring under every stylesheet; menu items ring only while the keyboard is in use; forced-colors outlines only there.           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Settings keep Element's tab names in a new order; room settings put the room's own first and drop the Polls tab; one label per group.           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Single-choice settings are value rows; one-off and destructive buttons are red or accent text rows; privileged users are person rows.           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | A search pill above the user settings tabs; the Notifications tab lists the rooms with their own setting.                                       | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Radios start their label 12px after them everywhere; the session security box rounds to 8; dependent notification toggles indent 24px.          | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | One shared dialog footer, `DialogFooterView`; developer tools, widget dialogs and the screen sharing picker are 640px wide.                     | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | English overrides may change wording and punctuation and record upstream's text, so its changes get flagged; starting a chat is "New message".  | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-23 | The pointer moves the selection in the search and Forward dialogs, whose plane is on the selected row; report dialogs share one form.           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Room list: "Updating…" in place of its title, toasts above the first row, "Clear filters" in empty filters, typing opens the search dialog.     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Chats and spaces open as the mouse button goes down; letters show until an avatar's photo loads; space panel counters stay 20px.                | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | One shared empty state, in a panel and a compact size; an empty space home offers Add existing room and New room.                               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Bubble text stops at 480px, bubbles 64px from the far side, 20px lines; code gets a header line, ends 12px in and fades where it scrolls.       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Reactors' avatars in bubbles, in DMs too; reactions named by their emoji; poll radios ring on hover; the open thread's summary looks selected.  | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | A floating date while scrolling; an unread mentions button replaces the top unread bar; jump to bottom first returns to where a jump began.     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Jumped-to messages fade over 1.5s; keyboard focus, right-click and jumps share one accent tint, which covers a mention's highlight.             | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Search steps through a room's results in the timeline; double-clicking beside a message's text replies to it; typing in a picker searches.      | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | A download ring over media; the failed-send mark opens Resend and Delete; Save as… for file tiles; no download buttons under media.             | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | The jump-to-bottom count is the room list's accent counter, gray only in muted rooms; red is left for messages that failed to send.             | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Right panel destructive rows hover in the menus' red; call buttons are named by their tooltips.                                                 | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-23 | Ctrl+Up/Down (Cmd on macOS) picks the message to reply to while the room's composer is empty or already picking one, not in threads.            | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | The encryption cards, Unpin all and Share end in the shared dialog footer; the Encryption tab's hero cards pad 24px.                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | The poll history dialog filters with the room list's 28px chips; the Ignore user switch says what it does.                                      | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | A field at a settings card's top sits 16px under its edge, as far as fields are apart; the time zone's row is "Time zone".                      | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Value row menus of more than 20 options (time zone, language) start with a search pill that filters them.                                       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | In windows up to 1024px wide the settings search is a round button that opens its pill and results over the tabs.                               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-23 | Unpin all is 400px wide like the other confirmations; the setting that publishes the time zone spells it as the time zone's row does.           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | A settings row's secondary text darkens on its pressed fill to gray 1000 (1100 in dark themes), at least 4.5:1 in every theme.                  | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-23 | Your own bubble keeps its plain blue under the keyboard's band; only a right-click or a jump gives it the muted highlighted blue.               | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | A settings row's secondary text also darkens on its hover and keyboard focus fill in the dark theme, where it was 4.16:1.                       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | A focused window draws no unread line for messages arriving at its bottom; a line there goes by itself, and receipts still wait for input.      | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Space badges keep their whole ring: the list's scroll area starts 4px above the first space, and the focus scrolls to 16px from its ends.       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | A code block offers Expand only when its collapsed height (30% of the window) hides lines; Expand is the same icon button as Copy.              | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | The overrides file is overrides.en.json, not englishOverrides.json, which webpack had loaded in its place in every built app until then.        | [Changing upstream code](#changing-upstream-code)                                    |
| 2026-11-24 | The release is AGPL-3.0-only: the GPL option of some files isn't available for the whole app.                                                   | [Desktop](#what-makes-it-telement)                                                   |
| 2026-11-24 | Offline people show no dot or notch anywhere, as in Telegram; public rooms' globes in the dialogs are in the accent.                            | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | The right panel shows Room info, Threads or People, one at a time, opened and closed by its header button; no back or close buttons.            | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | A room's messages are searched from a header button, which opens the bar with its field over the timeline; room info has no search field.       | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | The people are counted in their pane's title; their search and Invite, and the Threads pane's filter, are in a second header.                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | The Threads popup's tabs and the Threads pane's filter are the app's 28px filter chips.                                                         | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | Create a space is a popover beside its button (a dialog since 2026-11-19): it dims nothing, and Escape or a click outside closes it.            | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Signing out of this device is called Sign out; devices are called microphone, speaker and camera everywhere.                                    | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Notification columns are Off, Silent and On (On has the sound); notification targets are settings rows.                                         | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Voice & video is grouped by microphone, speaker, camera and calls, with each device's row there from the start.                                 | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | A setting found by search flashes a tint of the accent, as the gray hover fill is the color of the settings pane.                               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Account, room and space profiles: the photo at the start, the username as the display name's second line; addresses are 44px rows.              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | The font size is a slider that applies the size it is let go at; until then only the preview scales.                                            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | Theme pills, layout cards and image size cards are clickable all over, and the boxes of every group are 16px from their card's edges.           | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | Action rows are semibold; Help & about's access token is a row that opens under it.                                                             | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | Settings show what the app already has from the first render: profile, addresses, devices, spell check and languages.                           | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-24 | A focused message is marked by its band, without a ring; a reply quote's author and the member list's names are no Tab stops.                   | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | Informational rows are centered on their text in every layout; Unpin all is a docked row as tall as the composer beside it.                     | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-24 | The room row's open "…" is translucent white on the selected plate; the search dialog's recently viewed rooms scroll sideways.                  | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | Clearing a search field with the pointer lets go of the focus; clearing an empty one starts no search.                                          | [Behavior changes](#behavior-changes)                                                |
| 2026-11-24 | The notices of what the apps bundle are generated, and the build ends if any lacks a license text; packages ship them, LGPL-3.0 and GPL-3.0.    | [Desktop](#what-makes-it-telement)                                                   |
| 2026-11-24 | Rust crates that offer Apache-2.0 among other licenses are used under it.                                                                       | [Desktop](#what-makes-it-telement)                                                   |
| 2026-11-24 | Stylesheets and scripts are built in ASCII, which reads the same in any encoding.                                                               | [Building](#building)                                                                |
| 2026-11-26 | The message search bar closes with an icon button (×, Close search) after the step arrows, a gap away from the field's own clear button.        | [Behavior changes](#behavior-changes)                                                |
| 2026-11-26 | Space info, under Space home in the space's menu, opens the space's own room info (topic, settings, Report room) beside its home.               | [Behavior changes](#behavior-changes)                                                |
| 2026-11-26 | Removing an email address or phone number asks in the 400px confirmation dialog, with what it unlinks, Cancel and a red Remove.                 | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-26 | Space info is in the room list header's space menu too, under Space home; a space's info pane is titled "Space info".                           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-27 | PDF and Markdown files open in a full-window viewer like pictures', under its top bar; the right pane has no document page.                     | [Behavior changes](#behavior-changes)                                                |
| 2026-11-29 | The document viewer opens focused on its first control, as the picture viewer does, instead of on close.                                        | [Behavior changes](#behavior-changes)                                                |
| 2026-11-29 | Clicking plain text in the picture, video or document viewer, or the video, focuses the viewer, not the page, so its keys still work.           | [Behavior changes](#behavior-changes)                                                |
| 2026-11-29 | Desktop ships only the current web build, without source maps; a Mac app keeps only its own architecture's seshat build; the DMG is LZFSE.      | [Building](#building)                                                                |
| 2026-11-29 | Content that scrolls above a dialog's footer keeps whole focus rings: it ends 24px above the footer's line or leaves its scroll area room.      | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | The composer keeps its height while a voice message is recorded, played back and sent: the recorder is never taller than the field's line.      | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-29 | A theme switch is instant: nothing transitions, and Compound's theme class changes once the new stylesheet has loaded, in the same frame.       | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | The Keyboard tab scrolls alone, its gray pane running to the dialog's bottom.                                                                   | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | A settings row's text buttons hover as a 36px pill 8px from the card's side, their labels on its 16px edge.                                     | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Banned users are person rows, who banned them and why on one line under the Matrix ID, Unban as red text; ignored users are 44px rows.          | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Room and space settings' Advanced tab is one information card: the ID with a copy button and the version as value rows, accent action rows.     | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | No settings card has a filled or outlined red button: Disconnect, Reject all invites and the Resets are red rows, others red text.              | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Removing a room's address asks in the 400px confirmation dialog, with what removing it does, rather than "Are you sure?" in its row.            | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | The account's settings open with a header like Telegram's: a 64px photo, the name in 20px semibold over the username, a pencil that edits it.   | [Colors, type and components](#colors-type-and-components)                           |
| 2026-11-29 | Right pane titles are 17px semibold, the size of the room's name in the room header.                                                            | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-29 | The keyword field and its chips end their card 16px above its edge; the layout previews' bubble keeps no room for a time it doesn't show.       | [Radius and spacing](#radius-and-spacing)                                            |
| 2026-11-29 | Windows packages are built on a Mac, unsigned; an app for another platform than the building system's has no pkcs11js.                          | [Building](#building)                                                                |
| 2026-11-29 | Windows installers are made with electron-builder's NSIS 3.12 toolset (1.2.1), whose makensis runs natively on Apple silicon.                   | [Building](#building)                                                                |
| 2026-11-29 | Element's integration-manager sticker picker is deleted; the drawer has only its Emoji tab until Telement's own Stickers tab lands.             | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The sticker pack room is always named in English, has no avatar, is low priority, and its encryption is left to the server.                     | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Adding a sticker pack copies it into the user's pack room, naming the pack it came from; its owner's later edits don't reach the copy.          | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Removing a copied pack or one another client enabled asks nothing; deleting a pack you made asks first; there is no archive.                    | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The legacy personal sticker pack is offered once as "Move to Telement's packs", a copy, after which it is hidden; its account data stays.       | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The composer drawer always has its Stickers tab and reopens on the tab used last.                                                               | [Composer](#one-emoji--stickers--gif-drawer-and-the-composer)                        |
| 2026-11-29 | The Stickers tab: a strip of Favorites, Recent, this room's packs and yours, then "+"; five 60px stickers a row; an empty state.                | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | In an encrypted room the Stickers tab says once per account that stickers aren't end-to-end encrypted, until dismissed.                         | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Animated stickers loop; with looping off they play while hovered; with reduced motion they stay on their first frame.                           | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Packs are created from the Stickers tab's "+" and from Settings › Stickers; both wait for the pack editor.                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The sticker pack preview is Telegram's 352px sheet with no count: Add N stickers as an accent pill, Remove N stickers in red.                   | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | A sticker whose pack Telement can't read shows alone, with its emoji, "This pack isn't shared" and Add to favorites.                            | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | Stickers in chats take Telegram's 208px box, without rounded corners or a tooltip; clicking one opens its pack's preview.                       | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | A sticker replying to a message keeps the quote above it, as pictures do.                                                                       | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-29 | The chat list shows a sticker as "😀 Sticker" from its emoji, else "Sticker", rather than its text.                                             | [Behavior changes](#behavior-changes)                                                |
| 2026-11-30 | The sticker pack editor is a 640px dialog: icon and name, five tiles a row after an Add tile that takes dropped images, Delete pack and Done.   | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | A sticker's first emoji is its tile's corner badge; a popover with removable chips and the emoji picker sets its emoji, 20 at most.             | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Closing the pack editor with changes, from its ×, Escape or a click beside it, asks before throwing them away.                                  | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Deleting a pack asks first, saying that the pack and its stickers go on all devices and that stickers already sent stay.                        | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack editor saves once, applying its changes to the pack as another device may have left it, the editor winning on what it changed.         | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Settings has a Stickers tab after Appearance: suggestions and looping switches, then the packs with Create a pack at the top.                   | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Stickers are suggested by emoji unless the user turns one switch off; there is no My packs or All packs choice.                                 | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | In Settings, packs you made say Delete (asked first) and others Remove (at once); a pack opens in the editor or the preview.                    | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Packs are reordered in Settings by dragging or with Alt and the arrow keys; the order is MSC4377's, in both account data lists.                 | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Room settings have a Stickers tab after Roles & permissions: the room's packs, created and edited by Moderators by default.                     | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Members who may not change a room's packs get Add to my stickers there, which adds a copy.                                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Roles & permissions has one Change sticker packs row, which sets the level of both pack event names at once.                                    | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | A sticker sent from a pack's preview opened in a chat replies to the message that chat's composer is replying to, as from the Stickers tab.     | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Stickers are suggested whenever the message is emoji alone, in Telegram's panel on the composer's top line, up to half the timeline.            | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Arrow keys pick a suggested sticker, Enter or a click sends it in place of the emoji, and Escape hides them until the message changes.          | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Sticker toasts stay Element's, the drawer closes after sending, and a pack copied from a room shows once, as the user's copy.                   | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack preview keeps the note that adding saves a copy, and a sticker bridged from Telegram keeps the link to its pack.                       | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | No suggested sticker is picked as they appear: Enter sends the emoji as text until an arrow key picks one.                                      | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The pack editor's Done stays disabled until every sticker has an emoji; a note says so, and each sticker without one is marked.                 | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Clicking the pack's icon in the editor opens a menu: Change icon, and Use first sticker, which drops a custom icon.                             | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | An × on the Stickers tab's Recent header clears the recent stickers on every device, with a toast.                                              | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | Room settings › Stickers is only in group rooms, not in direct messages, and so is Roles & permissions' Change sticker packs row.               | [Stickers pane](#stickers-pane)                                                      |
| 2026-11-30 | The GIPHY key stays out of git: Desktop builds add it from an ignored `config.local.json` or `TELEMENT_GIPHY_API_KEY`.                          | [GIFs](#gifs)                                                                        |
| 2026-11-30 | The GIFs tab: Telegram's three columns of 107 × 100 cells 2px apart, each GIF cropped to fill, with square corners.                             | [GIFs](#gifs)                                                                        |
| 2026-11-30 | The GIFs strip: the user's GIFs (once they have some), Trending, then eight emoji, each searching GIPHY for an English word.                    | [GIFs](#gifs)                                                                        |
| 2026-11-30 | No GIPHY logo: GIPHY is named only in the GIFs tab's empty and error states and its privacy line; the search says "Search GIFs".                | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Once per account, a dismissible line says GIFs come from GIPHY, which sees what the user searches for and their IP address.                     | [GIFs](#gifs)                                                                        |
| 2026-11-30 | The GIFs tab shows gray cells while loading, else one line saying why there are none, with Retry where it helps.                                | [GIFs](#gifs)                                                                        |
| 2026-11-30 | No menu or tooltip on GIFs in the tab; a click sends at once and closes the drawer. Threads have the tab; keyless builds don't.                 | [GIFs](#gifs)                                                                        |
| 2026-11-30 | "Preparing GIF…" shows in the upload bar while a GIF downloads; its × stops the download.                                                       | [GIFs](#gifs)                                                                        |
| 2026-11-30 | The user's GIFs sync in account data as homeserver copies, 50 at most; sent GIFs go first; chats' GIFs have Save GIF.                           | [GIFs](#gifs)                                                                        |
| 2026-11-30 | A GIF is sent as built: GIPHY's original image/gif, body "GIF", Element's size and PNG thumbnail, and no fi.mau.gif.                            | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Under reduced motion the GIFs tab shows first frames and Autoplay GIFs is off, so GIFs in chats play while hovered.                             | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Right-clicking one of the user's GIFs in the GIFs tab, or Shift+F10 on it, opens a menu with Remove from GIFs; GIPHY's GIFs have none.          | [GIFs](#gifs)                                                                        |
| 2026-11-30 | Switches disabled under reduced motion (Autoplay GIFs, sticker looping, chat effects) say "Off while your system is set to reduce motion."      | [GIFs](#gifs)                                                                        |
| 2026-12-01 | No focus ring on the timeline itself, or any other scroll area, after a click and a key press.                                                  | [Behavior changes](#behavior-changes)                                                |
| 2026-12-01 | Telegram packs are imported from the telegram-stickers-zip bot's zip; the bot never converts media; Telement imports still stickers first.      | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-01 | Import from Telegram is a Settings › Stickers row; the editor reviews a set as it uploads; Update or Import as new; extras ignored; no upscale. | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-01 | Imported packs record a random import ID and their part; Update writes over the latest import and deletes only that import's leftover parts.    | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Video stickers stay WebM, sent as `m.sticker` with a WebP still as thumbnail; other apps show a file or a broken image.                         | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Animated TGS stickers become VP9 WebM with alpha in Telement: lottie-web's light player, two WebCodecs encoders, 512px, 30 fps.                 | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Imports take animated and video stickers; a failed conversion is a failed tile; the editor's note counts unreadable ones.                       | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-02 | Video and voice messages record while the record button is held; a click switches the two, as each device remembers, with a hint.               | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Dragging left past 120px cancels a recording, "‹ Slide to cancel" following the pointer; dragging up 100px locks it.                            | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A locked recording's round button sends it and a click elsewhere asks to discard it; no preview, as in Telegram for macOS.                      | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | At 60 seconds a video message stops and waits for Send or a discard; nothing is sent by itself.                                                 | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Voice messages use the same hold, row and lock; a locked one's Stop shows it in Element's player for review.                                    | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | The camera shows as a 264px circle over the chat, a 4px accent ring filling over the 60 seconds; only the preview is mirrored.                  | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages are 512px H.264 at up to 1 Mbit/s with AAC (Opus on Linux), in an MP4 rewritten flat before upload; no WebM.                     | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A refused camera says how to allow it, with Open System Settings on macOS; macOS asks for it in Telement's words.                               | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A video message being sent shows in the chat at once, from memory, with a ring that fills as it uploads and a cross that stops it.              | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages are 280px in every layout, the length at the bottom left and a muted mark on top, looping silently on screen.                    | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | A clicked video message plays with sound and grows to 360px; scrolled away it floats as a 200px circle, dragged to a corner.                    | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | After a voice or video message ends, the next one plays; there is no unplayed mark.                                                             | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages read "Video message" in the room list and summaries, and replies quote them with a small round still.                            | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages are sent with the body "Video message.mp4", the file name other apps show.                                                       | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Chat wallpaper: Blue, Meadow, Lavender, Peach, Pattern only or None in Settings › Appearance; None until chosen, kept per device.               | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | The wallpaper's pattern is a fixed 760px tile at 50%, still while messages scroll; dark themes cut the doodles out over a 70% gradient.         | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | On a colored wallpaper dates, informational rows and the typing notice sit on frosted pills; others' bubbles are white in light themes.         | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Wallpapers go behind the room, its search results and the thread panel, in the bubble layout only; none in high contrast or forced colors.      | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | A wallpaper's gradient moves one step over 0.5 s when you send a message in its timeline; reduced motion keeps it still.                        | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | With Reduce transparency the wallpaper's pills are opaque and the wallpaper stays.                                                              | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Telegram Web A's pattern.svg ships unmodified under GPL-3.0-or-later with a NOTICE.md and a desktop notices entry.                              | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Ctrl+Alt+V, Cmd+Option+V on macOS, switches voice and video messages (Settings › Keyboard › Room); so do arrow keys on the record button.       | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Letting go of the record button before anything was recorded says "Hold longer to record" in one toast, however often it happens.               | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Video messages in the pinned messages card are 150px, as pictures there are, with a 24px muted mark and the length nearer the corner.           | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | On a colored wallpaper the times beside video messages and under stickers and large emoji, and a note's length, are frosted pills like dates.   | [Chat wallpapers](#chat-wallpapers)                                                  |
| 2026-12-02 | Voice messages have a speed pill after their length: 1×, 1.5×, 2×, 3×; one speed for voice and video messages, kept per device.                 | [Behavior changes](#behavior-changes)                                                |
| 2026-12-02 | A video message playing with sound shows the same speed pill after its length, frosted on a wallpaper; it loops silently at its own speed.      | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-02 | Voice messages and audio files play through an audio element, which keeps their pitch at any speed; the clock follows it.                       | [Behavior changes](#behavior-changes)                                                |
| 2026-12-06 | Every view of a voice message shares its playback, so replying, quoting or opening its thread keeps it playing; only its end plays the next.    | [Behavior changes](#behavior-changes)                                                |
| 2026-12-07 | Releases are numbered on Element's version from 1 (1.12.37-1): the updaters rank a bare 1.12.37 above 1.12.37-2.                                | [Versions and release tags](#versions-and-release-tags)                              |
| 2026-12-07 | Desktop updates from the latest Forgejo release: Squirrel.Mac on macOS, electron-updater on Windows, apt from Forgejo for the deb.              | [Updates](#updates)                                                                  |
| 2026-12-07 | Desktop compresses pictures and GIFs (gifski) in a native Rust helper before sending them; the original goes when it is smaller.                | [Media helper](#media-helper)                                                        |
| 2026-12-07 | Upload dialog: ticked "Compress images", "4.82 MB → 412 KB", last choice kept per device; Telegram import in Settings › Stickers.               | [Media helper](#media-helper)                                                        |
| 2026-12-07 | Saved GIFs and sticker sets import from the user's own Telegram account, signed in in memory in Desktop's helper; no bot zip.                   | [GIFs](#gifs)                                                                        |
| 2026-12-07 | Sets from the Telegram account import go in at once as new packs, without the pack editor; the checklist has Select all.                        | [GIFs](#gifs)                                                                        |
| 2026-12-10 | 1.12.37-1 goes out on Element's release candidate `v1.12.37-rc.1` instead of waiting for the final 1.12.37.                                     | [Remotes and branches](#remotes-and-branches)                                        |
| 2026-12-10 | The offline device is in Settings › Encryption, where Element moved it, and no longer at the end of the Devices tab.                            | [Upstream merge log](#upstream-merge-log)                                            |
| 2026-12-11 | The Windows app comes with Microsoft's `VCRUNTIME140.dll`, so that search in encrypted rooms works on a clean Windows.                          | [Building](#building)                                                                |
| 2026-12-11 | Video messages hold only the circle people see, on black: what the camera sees around it never reaches a file.                                  | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-11 | The camera and microphone are asked for before switching to video or recording, which then starts at the next press.                            | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-11 | While a video message records, the chat behind the camera is dimmed, and the lock follows the pointer up.                                       | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-11 | Favorite stickers import from Telegram too: of a set's pack where there is one, else as stickers on their own.                                  | [GIFs](#gifs)                                                                        |
| 2026-12-11 | 1.12.37-1's tag, pushed but never published, moves to the release with these changes instead of a 1.12.37-2.                                    | [Versions and release tags](#versions-and-release-tags)                              |
| 2026-12-11 | Next version: a top panel player, search shortcuts per room and for all rooms, a search field, sticker pack sharing.                            | [Next version](#next-version)                                                        |
| 2026-12-12 | Desktop installs only releases signed with Telement's minisign key, found through Forgejo's API.                                                | [Updates](#updates)                                                                  |
| 2026-12-12 | A Forgejo workflow puts each published release's deb in apt, after checking its signed checksum.                                                | [Updates](#updates)                                                                  |
| 2026-12-12 | The message search bar searches only its room; the chat list's search field finds messages of all chats.                                        | [Behavior changes](#behavior-changes)                                                |
| 2026-12-12 | A round video note is known by its flag and shown by its video mimetype, whatever its body names.                                               | [Video messages](#video-messages-round-video-notes)                                  |
| 2026-12-13 | Sticker packs can be shared from their own public room; others add them from a snapshot without joining it.                                     | [Stickers pane](#stickers-pane)                                                      |
| 2026-12-13 | The emoji, stickers and GIFs drawer can be docked as a side pane that stays open, as Telegram's sidebar.                                        | [One drawer](#one-emoji--stickers--gif-drawer-and-the-composer)                      |
| 2026-12-14 | A review of all the fork's commits: one tidy commit (shared helpers, dead code, comments, tests) and 41 bug fixes.                              | [Changing upstream code](#changing-upstream-code)                                    |

## Upstream merge log

| Date       | Upstream        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-10 | `v1.12.33`      | Fork point: `main` created from the tag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-26 | `v1.12.34`      | 41 conflicts, mostly tests where upstream's new teardown (`tearDownAfterTest`, the room list store's `createStore()`) met Telement's edits, and code Telement deleted (PostHog, the decryption failure tracker, room list sections, `RoomPickerView`, `SectionCreationView`). That code stays deleted, as do the new toast tracking call and MatrixChat's analytics watcher. Adapted: the persisted room list filter (#35420) to the flat list, ignoring a stored filter it lacks, such as Element's favourites; the shared read receipt helpers (#35276) under Telement's "Seen by"; the sign out dialog's inline recovery key steps (#35401) and the delete key storage dialog that replaced `DeleteKeyStoragePanel` (#35474) to the shared dialog footer, the latter a 400px confirmation with a red Delete; the Document PiP header button (#35002, labs) beside Telement's outline call icons. Kept Telement's: a captioned picture or video stays a media line, as its one-bubble layout needs, so `EventTile` skips upstream's caption timestamp fix (#35644); Telement drops `metricsTrigger` and `alwaysShowTimestamps` from new upstream code. Upstream's new `require-test-teardown` lint rule flagged 20 Telement tests (fixed in a follow-up commit). matrix-sdk-crypto-wasm went to 18.9.2, so `crates.json` was regenerated. None of Telement's upstream pull requests (#35834–#35996) is in this release.                                                                                                                                        |
| 2026-11-26 | `v1.12.35`      | No conflicts. Upstream's fallback to the synchronous safeStorage API on Linux (#35804) is separate from Telement's macOS keychain check, which runs when the store is prepared.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-11-26 | `v1.12.36`      | 44 conflicts. Kept deleted: PostHog and Sentry, which upstream now loads lazily, `posthog-js`, the search dialog's metrics, the Introducing Sections screenshot. Adapted to the shared dialog footer: the sign out dialog's Check recovery key, which now checks the key in the dialog instead of opening Settings (#35404), and the recovery key dialog's new confirmation (#35553), the dialog now 400px like sign out; the dialog rules upstream moved to `mx_EncryptionCard_dialog` keep Telement's 0 bottom margin. The Encryption tab's Export keys panel in its verify and out of sync states (#35707) has no separators, as on Telement's cards. The document viewer for module files (#35440) and documents out of labs (#35869) keep the pane without a close button; the knocked room fix (#35791) refreshes the flat list's room ids; module credits (#35683) follow Telement's diff-dom credit. Upstream's loading encryption badge (#35708) yields to Telement's, which keeps its place. New upstream e2e tests no longer set the removed message preview setting. Upstream dropped Security Phrases from the restore dialog (#35885), so three English overrides went (245 left). Follow-up commits fix tests. Our #35834, #35852 (6941fa855b) and #35853 (15cf3387ba) are in this release; Telement keeps its own rules for all three, as its layouts differ. No wasm or seshat bump.                                                                                                                                                            |
| 2026-12-10 | `v1.12.37-rc.1` | 144 conflicts in 219 commits; the first release candidate merged. Kept deleted: room list sections and their release announcement, the composer's location and emoji buttons, rageshake with its new worker and Desktop log collection, the analytics toast, PostHog's calls. Adapted: the room list store is a prop now that its singleton is gone (#34089); a room row's "…" button and the avatar badges' tooltips exist only while hovered (#34662), as Telement's one button now does; Compound 10.8's menu items always end with a hidden chevron and make icons 24px, so Telement's menu rules reset the size and color and no longer look for an item's last `svg`; the upload dialog's metadata option (#35639) sits beside Compress images, so `onFinished` takes both; the widget permission dialog (#36147) and the recovery key's confirmation (#35931) use the shared dialog footer; the recovery key dialogs have no X (#35777); the search boxes' icon is an element instead of a mask; a location sent while replying goes as the reply (#36156), from Telement's attach button too. The offline device moved to the Encryption tab. Dropped on our side: what 15 of our own pull requests now bring. Also new: previous and next in the picture viewer, the redesigned link preview in the composer, rooms that people in a space can join and others ask to join, Electron 45. `matrix-sdk-crypto-wasm` 19.1.0 and Element Call 0.30.1 needed new third-party notices; Element Call's background blur is now in the web app's own bundle too. |
