# Telement parity specification

This folder specifies Telement for the Android and iOS ports. Telement is Element Web and Element Desktop restyled and
extended after Telegram, with Telegram for macOS as its main reference. The specification lists what Telement adds to
Element, changes in it or removes from it, and the upstream behavior that Telement depends on, so that a port built on
Element's mobile code ends up with the same app. Anything it doesn't describe behaves as in the Element release Telement
last merged: Element Web `v1.12.37-rc.1`, shipped as Telement 1.12.37-1
([TL-FND-001](foundations.md#tl-fnd-001-product-goal-and-parity-rule)).

Desktop is the reference implementation, and every entry says where its code, tests and notes are. Links are relative
to this folder, so `../apps/web/…` and `../TELEMENT.md` point into this repository.

## Who reads it

- **The Android and iOS port sessions.** Each port lives in its own repository (a fork of Element X Android or Element
  X iOS, see the [porting guide](porting-guide.md)) and is built by its own agent session or developer. They build from
  these entries, follow the [milestones](porting-guide.md#milestones), and tick their parity box in an entry when they
  ship it.
- **The desktop session.** It works in this repository and keeps the specification current: every desktop change that
  adds, changes or removes a feature updates its entry in the same commit.
- **The owner.** They decide the [open questions](porting-guide.md#open-questions) and any change to what Telement is.
  Their decisions go into TELEMENT.md's decision log and the entries they affect.

## Files

- [README.md](README.md): this file. The area table and the feature matrix in it are generated.
- [porting-guide.md](porting-guide.md): how to build the ports, the interop contract (every P0 item), the milestones,
  platform conventions, how the sessions work together, push notifications and the open questions.
- Twelve area files, one per part of the app, listed under [Areas](#areas).
- [research.md](./research.md): what the ports would build on (Element X, matrix-rust-sdk, the alternatives, Telegram's
  mobile conventions), as of 2026-12-17. Entries cite it as "research §N".
- [tools/matrix.go](./tools/matrix.go): the generator for this file's tables (see
  [Regenerating the tables](#regenerating-the-tables)).

## How to read an entry

Each area file starts with a short introduction that names its Telegram references and related entries in other
areas, then lists its entries in ID order. An entry is a `### TL-<area>-<number> <name>` heading followed by these
parts:

- **What:** the feature in a sentence or two.
- **Behavior:** what the user sees and what the app does, with sizes, wording, order and edge cases.
- **Data and interop:** what goes over the wire or into storage: event types, content fields, account data, settings
  keys and what other Matrix clients see. Its examples are the contract; match their keys and values exactly.
- **Settings:** the settings that control the feature, with their keys and defaults, or "None".
- **Desktop reference:** Desktop's code, TELEMENT.md sections, decision log dates and tests (with their names, so a
  port can copy the cases).
- **Mobile notes:** how the feature maps to Element X, matrix-rust-sdk and the Telegram apps for iOS and Android,
  including SDK gaps and touch equivalents for pointer gestures. Claims the research didn't confirm say so ("not in the
  research; check"): verify them before building on them.
- **Priority:** see the legend below.
- **Parity:** whether Desktop, Android and iOS have shipped the entry.

Other conventions:

- An ID is `TL-` plus a three-letter area code and a number: FND foundations, LST chat list, TML timeline, CMP
  composer, MED media, STK stickers and GIFs, ROM rooms, spaces and calls, SET settings, SEC accounts and security, NTF
  notifications and desktop, TGM Telegram, DAT data and protocol. Entries refer to each other by ID.
- Sizes are CSS pixels at Desktop's default text size; read them as dp on Android and pt on iOS, and let text sizes
  follow the system's text size.
- "Upstream" is Element Web and Element Desktop; "Element X" is Element's current mobile apps.
- Strings are quoted in Telement's English. Telement's own strings use `telement|…` keys
  ([TL-FND-020](foundations.md#tl-fnd-020-telement-only-strings-under-telement-keys)); Element's strings keep theirs,
  with Telement's English from its overrides file
  ([TL-FND-019](foundations.md#tl-fnd-019-english-text-overrides-sentence-case-and-telement-wording)).

### Priority legend

| Priority     | Meaning                                                                                                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0           | Interop contract. Formats, identifiers and rules that must match Desktop exactly, or the port loses the user's data, breaks Desktop or other clients, or can't sign in. A port meets every P0 item before anyone uses it with a real account. Many have no UI. |
| P1           | Telement's core: what makes the app Telement rather than Element X. A port is ready for everyday use as Telement when every P0 and P1 entry has shipped.                                                                                                       |
| P2           | Polish and secondary features, built after the P1 entries. Full parity includes them.                                                                                                                                                                          |
| Desktop-only | Desktop's own: pointer and window behavior, the desktop updater, packaging. The mobile notes say what takes its place on phones, if anything; the Priority line names any counterpart a port builds.                                                           |

Some Priority lines split an entry, for example "P1 (the edit format is P0, and the SDK provides it)": each part
follows its own priority. The tables show such an entry as "P1 (also P0)". The
[interop contract](porting-guide.md#interop-contract-p0) lists every entry with a P0 part.

### Parity legend

| Mark | Meaning                                                                                               |
| ---- | ----------------------------------------------------------------------------------------------------- |
| ✓    | Shipped in a release on that platform, as the entry describes it.                                     |
| ☐    | Not shipped yet, or shipped and since changed in the specification.                                   |
| n/a  | Doesn't apply on that platform (a Desktop-only entry, or a phone-only entry such as background push). |

A Desktop-only entry is n/a on both phones unless a port builds a counterpart of it under the same entry, such as
swipe to reply for double-click to reply, or pointer effects on an iPad with a trackpad. Its Priority line then names
the counterpart and its priority, the tables show it as "Desktop-only (also P1)", and the boxes track the counterpart.
When the counterpart belongs to another entry, the Priority line names that entry and both boxes stay n/a. Leave a box
at ☐ while part of an entry is missing, unless that part has a lower priority that the Priority line names and the rest
has shipped.

## Areas

Counts are by each entry's first priority; "Partly P0" counts the other entries with a P0 part. Android and iOS show
shipped entries out of those that apply. "Next ID" is the ID a new entry in that area takes.

<!-- areas:start -->

| Area                                                         | File                                                 | Entries | P0     | Partly P0 | P1      | P2     | Desktop-only | Android   | iOS       | Next ID    |
| ------------------------------------------------------------ | ---------------------------------------------------- | ------- | ------ | --------- | ------- | ------ | ------------ | --------- | --------- | ---------- |
| Foundations                                                  | [foundations.md](foundations.md)                     | 56      | 1      | 0         | 37      | 17     | 1            | 0/56      | 0/56      | TL-FND-057 |
| Navigation and chat list                                     | [chat-list.md](chat-list.md)                         | 26      | 1      | 0         | 18      | 6      | 1            | 0/25      | 0/25      | TL-LST-027 |
| Timeline and messages                                        | [timeline.md](timeline.md)                           | 37      | 2      | 2         | 24      | 8      | 3            | 0/35      | 0/35      | TL-TML-038 |
| Composer and input                                           | [composer.md](composer.md)                           | 18      | 0      | 0         | 12      | 5      | 1            | 0/17      | 0/17      | TL-CMP-019 |
| Media                                                        | [media.md](media.md)                                 | 25      | 3      | 0         | 15      | 6      | 1            | 0/24      | 0/24      | TL-MED-026 |
| Stickers, GIFs and custom emoji                              | [stickers-gifs.md](stickers-gifs.md)                 | 21      | 6      | 1         | 11      | 4      | 0            | 0/21      | 0/21      | TL-STK-022 |
| Rooms, spaces, threads and calls                             | [rooms-spaces-calls.md](rooms-spaces-calls.md)       | 24      | 2      | 0         | 11      | 11     | 0            | 0/24      | 0/24      | TL-ROM-025 |
| Settings                                                     | [settings.md](settings.md)                           | 26      | 0      | 0         | 14      | 12     | 0            | 0/26      | 0/26      | TL-SET-027 |
| Accounts and security                                        | [accounts-security.md](accounts-security.md)         | 14      | 2      | 1         | 9       | 2      | 1            | 0/14      | 0/14      | TL-SEC-015 |
| Notifications, sounds, unread counts and desktop integration | [notifications-desktop.md](notifications-desktop.md) | 16      | 2      | 1         | 3       | 0      | 11           | 0/5       | 0/5       | TL-NTF-017 |
| Telegram integration                                         | [telegram.md](telegram.md)                           | 10      | 0      | 1         | 3       | 7      | 0            | 0/10      | 0/10      | TL-TGM-011 |
| Data and protocol contract                                   | [data-protocol.md](data-protocol.md)                 | 19      | 12     | 1         | 7       | 0      | 0            | 0/19      | 0/19      | TL-DAT-020 |
| **Total**                                                    |                                                      | **292** | **31** | **7**     | **164** | **78** | **19**       | **0/276** | **0/276** |            |

<!-- areas:end -->

## Feature matrix

Every entry, generated from the area files' headings and their Priority and Parity lines.

<!-- matrix:start -->

### Foundations

[foundations.md](foundations.md), 56 entries.

| ID                                                                                                                     | Feature                                                                        | Priority               | Desktop | Android | iOS |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------- | ------- | ------- | --- |
| [TL-FND-001](foundations.md#tl-fnd-001-product-goal-and-parity-rule)                                                   | Product goal and parity rule                                                   | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-002](foundations.md#tl-fnd-002-fork-principles-delete-what-telement-replaces-hardcode-telements-choices)       | Fork principles: delete what Telement replaces, hardcode Telement's choices    | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-003](foundations.md#tl-fnd-003-design-rules-carried-over-from-the-matrogram-review)                            | Design rules carried over from the Matrogram review                            | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-004](foundations.md#tl-fnd-004-app-identity-app-id-product-name-and-url-scheme)                                | App identity: app ID, product name and URL scheme                              | P0                     | ✓       | ☐       | ☐   |
| [TL-FND-005](foundations.md#tl-fnd-005-brand-name-and-wording)                                                         | Brand name and wording                                                         | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-006](foundations.md#tl-fnd-006-links-telement-site-repository-and-element-help)                                | Links: Telement site, repository and Element help                              | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-007](foundations.md#tl-fnd-007-download-and-mobile-prompts-point-to-telement-desktop-and-other-matrix-clients) | Download and mobile prompts point to Telement Desktop and other Matrix clients | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-008](foundations.md#tl-fnd-008-app-icon-logos-and-element-trademarks)                                          | App icon, logos and Element trademarks                                         | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-009](foundations.md#tl-fnd-009-default-client-configuration)                                                   | Default client configuration                                                   | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-010](foundations.md#tl-fnd-010-services-still-contacted-by-design)                                             | Services still contacted by design                                             | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-011](foundations.md#tl-fnd-011-build-time-keys-kept-out-of-git)                                                | Build-time keys kept out of git                                                | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-012](foundations.md#tl-fnd-012-version-numbering-and-release-tags)                                             | Version numbering and release tags                                             | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-013](foundations.md#tl-fnd-013-license-and-third-party-notices)                                                | License and third-party notices                                                | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-014](foundations.md#tl-fnd-014-ci-on-forgejo)                                                                  | CI on Forgejo                                                                  | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-015](foundations.md#tl-fnd-015-no-analytics-posthog-removed)                                                   | No analytics (PostHog removed)                                                 | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-016](foundations.md#tl-fnd-016-no-crash-reporting-sentry-removed)                                              | No crash reporting (Sentry removed)                                            | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-017](foundations.md#tl-fnd-017-no-bug-reports-rageshake-or-feedback)                                           | No bug reports, rageshake or feedback                                          | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-018](foundations.md#tl-fnd-018-upstream-pieces-removed-index)                                                  | Upstream pieces removed (index)                                                | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-019](foundations.md#tl-fnd-019-english-text-overrides-sentence-case-and-telement-wording)                      | English text overrides: sentence case and Telement wording                     | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-020](foundations.md#tl-fnd-020-telement-only-strings-under-telement-keys)                                      | Telement-only strings under telement\|… keys                                   | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-021](foundations.md#tl-fnd-021-telegram-blue-accent-scale)                                                     | Telegram blue accent scale                                                     | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-022](foundations.md#tl-fnd-022-accent-roles-on-compound-tokens-and-where-the-accent-is-used)                   | Accent roles on Compound tokens and where the accent is used                   | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-023](foundations.md#tl-fnd-023-accent-text-on-gray-fills)                                                      | Accent text on gray fills                                                      | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-024](foundations.md#tl-fnd-024-color-roles-hover-and-pressed-fills)                                            | Color roles, hover and pressed fills                                           | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-025](foundations.md#tl-fnd-025-floating-surfaces-in-dark-themes)                                               | Floating surfaces in dark themes                                               | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-026](foundations.md#tl-fnd-026-contrast-targets-and-accepted-exceptions)                                       | Contrast targets and accepted exceptions                                       | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-027](foundations.md#tl-fnd-027-type-scale-and-fonts)                                                           | Type scale and fonts                                                           | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-028](foundations.md#tl-fnd-028-identifiers-drawn-as-typed)                                                     | Identifiers drawn as typed                                                     | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-029](foundations.md#tl-fnd-029-radius-tokens-and-concentric-containers)                                        | Radius tokens and concentric containers                                        | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-030](foundations.md#tl-fnd-030-spacing-control-sizes-and-content-edges)                                        | Spacing, control sizes and content edges                                       | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-031](foundations.md#tl-fnd-031-optical-centering)                                                              | Optical centering                                                              | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-032](foundations.md#tl-fnd-032-icon-sizes-family-and-telement-glyphs)                                          | Icon sizes, family and Telement glyphs                                         | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-033](foundations.md#tl-fnd-033-shadows-tooltips-and-motion-durations)                                          | Shadows, tooltips and motion durations                                         | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-034](foundations.md#tl-fnd-034-short-toasts)                                                                   | Short toasts                                                                   | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-035](foundations.md#tl-fnd-035-menus-one-geometry-trailing-checks)                                             | Menus: one geometry, trailing checks                                           | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-036](foundations.md#tl-fnd-036-dialog-anatomy-and-widths)                                                      | Dialog anatomy and widths                                                      | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-037](foundations.md#tl-fnd-037-dialog-footer-telegram-text-buttons)                                            | Dialog footer (Telegram text buttons)                                          | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-038](foundations.md#tl-fnd-038-empty-state-view)                                                               | Empty state view                                                               | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-039](foundations.md#tl-fnd-039-form-fields)                                                                    | Form fields                                                                    | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-040](foundations.md#tl-fnd-040-telegram-search-field)                                                          | Telegram search field                                                          | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-041](foundations.md#tl-fnd-041-search-text-normalization)                                                      | Search text normalization                                                      | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-042](foundations.md#tl-fnd-042-buttons-text-buttons-and-links)                                                 | Buttons, text buttons and links                                                | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-043](foundations.md#tl-fnd-043-switches-and-radios)                                                            | Switches and radios                                                            | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-044](foundations.md#tl-fnd-044-telegram-letter-avatars)                                                        | Telegram letter avatars                                                        | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-045](foundations.md#tl-fnd-045-presence-dot-only-when-online)                                                  | Presence dot only when online                                                  | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-046](foundations.md#tl-fnd-046-instant-theme-switch)                                                           | Instant theme switch                                                           | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-047](foundations.md#tl-fnd-047-unified-keyboard-focus-ring)                                                    | Unified keyboard focus ring                                                    | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-048](foundations.md#tl-fnd-048-keyboard-navigation-and-focus-order)                                            | Keyboard navigation and focus order                                            | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-049](foundations.md#tl-fnd-049-keyboard-shortcuts-added-changed-and-removed)                                   | Keyboard shortcuts added, changed and removed                                  | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-050](foundations.md#tl-fnd-050-pointer-cursors-like-a-native-app)                                              | Pointer cursors like a native app                                              | Desktop-only (also P2) | ✓       | ☐       | ☐   |
| [TL-FND-051](foundations.md#tl-fnd-051-text-selection-like-a-native-app)                                               | Text selection like a native app                                               | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-052](foundations.md#tl-fnd-052-reorder-by-dragging-and-from-the-keyboard)                                      | Reorder by dragging and from the keyboard                                      | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-053](foundations.md#tl-fnd-053-reduced-motion)                                                                 | Reduced motion                                                                 | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-054](foundations.md#tl-fnd-054-right-to-left-scope)                                                            | Right-to-left scope                                                            | P2                     | ✓       | ☐       | ☐   |
| [TL-FND-055](foundations.md#tl-fnd-055-emoji-artwork-licensing)                                                        | Emoji artwork licensing                                                        | P1                     | ✓       | ☐       | ☐   |
| [TL-FND-056](foundations.md#tl-fnd-056-themes-light-dark-and-high-contrast)                                            | Themes: light, dark and high contrast                                          | P1                     | ✓       | ☐       | ☐   |

### Navigation and chat list

[chat-list.md](chat-list.md), 26 entries.

| ID                                                                                      | Feature                                           | Priority     | Desktop | Android | iOS |
| --------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------ | ------- | ------- | --- |
| [TL-LST-001](chat-list.md#tl-lst-001-flat-chat-list-without-sections)                   | Flat chat list without sections                   | P1           | ✓       | ☐       | ☐   |
| [TL-LST-002](chat-list.md#tl-lst-002-primary-filters)                                   | Primary filters                                   | P1           | ✓       | ☐       | ☐   |
| [TL-LST-003](chat-list.md#tl-lst-003-empty-filter-offers-clear-filters)                 | Empty filter offers Clear filters                 | P2           | ✓       | ☐       | ☐   |
| [TL-LST-004](chat-list.md#tl-lst-004-chat-row-layout-telegram-for-macos)                | Chat row layout (Telegram for macOS)              | P1           | ✓       | ☐       | ☐   |
| [TL-LST-005](chat-list.md#tl-lst-005-selected-chat-as-a-solid-plate)                    | Selected chat as a solid plate                    | P2           | ✓       | ☐       | ☐   |
| [TL-LST-006](chat-list.md#tl-lst-006-chat-list-preview-text)                            | Chat list preview text                            | P1           | ✓       | ☐       | ☐   |
| [TL-LST-007](chat-list.md#tl-lst-007-typing-shown-in-chat-rows)                         | Typing shown in chat rows                         | P2           | ✓       | ☐       | ☐   |
| [TL-LST-008](chat-list.md#tl-lst-008-drafts-shown-in-the-chat-list)                     | Drafts shown in the chat list                     | P1           | ✓       | ☐       | ☐   |
| [TL-LST-009](chat-list.md#tl-lst-009-sent-and-read-checks-on-the-users-last-message)    | Sent and read checks on the user's last message   | P1           | ✓       | ☐       | ☐   |
| [TL-LST-010](chat-list.md#tl-lst-010-chat-list-time-format)                             | Chat list time format                             | P1           | ✓       | ☐       | ☐   |
| [TL-LST-011](chat-list.md#tl-lst-011-pinned-chats-element-favourites-renamed)           | Pinned chats (Element favourites renamed)         | P1           | ✓       | ☐       | ☐   |
| [TL-LST-012](chat-list.md#tl-lst-012-muted-chats-keep-a-gray-unread-counter)            | Muted chats keep a gray unread counter            | P1           | ✓       | ☐       | ☐   |
| [TL-LST-013](chat-list.md#tl-lst-013-unread-badges-and-counters)                        | Unread badges and counters                        | P1           | ✓       | ☐       | ☐   |
| [TL-LST-014](chat-list.md#tl-lst-014-room-row-menus-and-notifications-submenu)          | Room row menus and Notifications submenu          | P1           | ✓       | ☐       | ☐   |
| [TL-LST-015](chat-list.md#tl-lst-015-connection-status-in-the-chat-list-title)          | Connection status in the chat list title          | P1           | ✓       | ☐       | ☐   |
| [TL-LST-016](chat-list.md#tl-lst-016-toasts-dock-inside-the-chat-list)                  | Toasts dock inside the chat list                  | P2           | ✓       | ☐       | ☐   |
| [TL-LST-017](chat-list.md#tl-lst-017-chats-open-on-pointer-down)                        | Chats open on pointer down                        | Desktop-only | ✓       | n/a     | n/a |
| [TL-LST-018](chat-list.md#tl-lst-018-chat-list-header-new-message-sort-and-compose)     | Chat list header: New message, sort and compose   | P1           | ✓       | ☐       | ☐   |
| [TL-LST-019](chat-list.md#tl-lst-019-chat-list-search-field-and-entry-points)           | Chat list search: field and entry points          | P1           | ✓       | ☐       | ☐   |
| [TL-LST-020](chat-list.md#tl-lst-020-chat-list-search-results-and-sources)              | Chat list search: results and sources             | P1           | ✓       | ☐       | ☐   |
| [TL-LST-021](chat-list.md#tl-lst-021-type-to-search-from-the-chat-list)                 | Type to search from the chat list                 | P2           | ✓       | ☐       | ☐   |
| [TL-LST-022](chat-list.md#tl-lst-022-encrypted-chat-message-search-needs-a-local-index) | Encrypted-chat message search needs a local index | P1           | ✓       | ☐       | ☐   |
| [TL-LST-023](chat-list.md#tl-lst-023-sticker-pack-rooms-are-not-chats)                  | Sticker pack rooms are not chats                  | P0           | ✓       | ☐       | ☐   |
| [TL-LST-024](chat-list.md#tl-lst-024-chat-list-panel-layout-and-order)                  | Chat list panel layout and order                  | P1           | ✓       | ☐       | ☐   |
| [TL-LST-025](chat-list.md#tl-lst-025-sort-orders)                                       | Sort orders                                       | P1           | ✓       | ☐       | ☐   |
| [TL-LST-026](chat-list.md#tl-lst-026-avatar-decorations-on-chat-rows)                   | Avatar decorations on chat rows                   | P2           | ✓       | ☐       | ☐   |

### Timeline and messages

[timeline.md](timeline.md), 37 entries.

| ID                                                                                         | Feature                                                | Priority               | Desktop | Android | iOS |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ---------------------- | ------- | ------- | --- |
| [TL-TML-001](timeline.md#tl-tml-001-bubble-layout-is-the-default)                          | Bubble layout is the default                           | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-002](timeline.md#tl-tml-002-bubble-runs-tails-avatars-and-sender-names)            | Bubble runs, tails, avatars and sender names           | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-003](timeline.md#tl-tml-003-bubble-size-and-line-height)                           | Bubble size and line height                            | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-004](timeline.md#tl-tml-004-the-users-own-bubbles-in-the-accent)                   | The user's own bubbles in the accent                   | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-005](timeline.md#tl-tml-005-timestamps-always-shown)                               | Timestamps always shown                                | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-006](timeline.md#tl-tml-006-time-checks-and-pin-inside-the-bubble)                 | Time, checks and pin inside the bubble                 | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-007](timeline.md#tl-tml-007-status-checks-on-the-users-own-messages)               | Status checks on the user's own messages               | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-008](timeline.md#tl-tml-008-seen-by-who-read-the-users-message)                    | Seen by (who read the user's message)                  | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-009](timeline.md#tl-tml-009-failed-message-mark-and-menu)                          | Failed message mark and menu                           | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-010](timeline.md#tl-tml-010-pinned-message-mark)                                   | Pinned message mark                                    | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-011](timeline.md#tl-tml-011-media-file-and-card-bubbles)                           | Media, file and card bubbles                           | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-012](timeline.md#tl-tml-012-emoji-only-messages)                                   | Emoji-only messages                                    | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-013](timeline.md#tl-tml-013-reactions-in-bubbles)                                  | Reactions in bubbles                                   | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-014](timeline.md#tl-tml-014-date-pills)                                            | Date pills                                             | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-015](timeline.md#tl-tml-015-floating-date-while-scrolling)                         | Floating date while scrolling                          | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-016](timeline.md#tl-tml-016-informational-rows)                                    | Informational rows                                     | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-017](timeline.md#tl-tml-017-typing-notice)                                         | Typing notice                                          | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-018](timeline.md#tl-tml-018-code-blocks-with-a-header-line)                        | Code blocks with a header line                         | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-019](timeline.md#tl-tml-019-message-menu-right-click-long-press-on-mobile)         | Message menu (right-click, long press on mobile)       | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-020](timeline.md#tl-tml-020-quick-reactions-above-the-message-menu)                | Quick reactions above the message menu                 | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-021](timeline.md#tl-tml-021-no-hover-toolbar)                                      | No hover toolbar                                       | Desktop-only           | ✓       | n/a     | n/a |
| [TL-TML-022](timeline.md#tl-tml-022-double-click-a-message-to-reply)                       | Double-click a message to reply                        | Desktop-only (also P1) | ✓       | ☐       | ☐   |
| [TL-TML-023](timeline.md#tl-tml-023-selection-band)                                        | Selection band                                         | P1 (also P2)           | ✓       | ☐       | ☐   |
| [TL-TML-024](timeline.md#tl-tml-024-jump-to-bottom-counter-and-back-to-where-you-were)     | Jump to bottom: counter and "Back to where you were"   | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-025](timeline.md#tl-tml-025-unread-mentions-button)                                | Unread mentions button                                 | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-026](timeline.md#tl-tml-026-unread-line-and-read-marker-while-watching)            | Unread line and read marker while watching             | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-027](timeline.md#tl-tml-027-escape-in-a-room)                                      | Escape in a room                                       | Desktop-only           | ✓       | n/a     | n/a |
| [TL-TML-028](timeline.md#tl-tml-028-in-room-message-search-bar)                            | In-room message search bar                             | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-029](timeline.md#tl-tml-029-open-thread-summary-marked-as-selected)                | Open thread summary marked as selected                 | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-030](timeline.md#tl-tml-030-editing-messages)                                      | Editing messages                                       | P1 (also P0)           | ✓       | ☐       | ☐   |
| [TL-TML-031](timeline.md#tl-tml-031-chat-wallpaper-drawing-and-placement)                  | Chat wallpaper: drawing and placement                  | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-032](timeline.md#tl-tml-032-wallpaper-readability-frosted-pills-and-white-bubbles) | Wallpaper readability: frosted pills and white bubbles | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-033](timeline.md#tl-tml-033-other-timeline-styling)                                | Other timeline styling                                 | P2                     | ✓       | ☐       | ☐   |
| [TL-TML-034](timeline.md#tl-tml-034-reply-quotes-in-messages)                              | Reply quotes in messages                               | P0 (also P1)           | ✓       | ☐       | ☐   |
| [TL-TML-035](timeline.md#tl-tml-035-link-previews-in-messages)                             | Link previews in messages                              | P1                     | ✓       | ☐       | ☐   |
| [TL-TML-036](timeline.md#tl-tml-036-removed-messages)                                      | Removed messages                                       | P0                     | ✓       | ☐       | ☐   |
| [TL-TML-037](timeline.md#tl-tml-037-polls-in-bubbles)                                      | Polls in bubbles                                       | P1 (also P0)           | ✓       | ☐       | ☐   |

### Composer and input

[composer.md](composer.md), 18 entries.

| ID                                                                                           | Feature                                                 | Priority     | Desktop | Android | iOS |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------ | ------- | ------- | --- |
| [TL-CMP-001](composer.md#tl-cmp-001-telegram-composer-layout)                                | Telegram composer layout                                | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-002](composer.md#tl-cmp-002-attachment-menu)                                         | Attachment menu                                         | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-003](composer.md#tl-cmp-003-reply-preview-reply-to-name)                             | Reply preview `Reply to <name>`                         | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-004](composer.md#tl-cmp-004-things-sent-beside-the-composer-reply-like-the-composer) | Things sent beside the composer reply like the composer | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-005](composer.md#tl-cmp-005-choose-the-reply-target-with-ctrlcmdup-and-down)         | Choose the reply target with Ctrl/Cmd+Up and Down       | P2           | ✓       | ☐       | ☐   |
| [TL-CMP-006](composer.md#tl-cmp-006-floating-autocomplete)                                   | Floating autocomplete                                   | P2           | ✓       | ☐       | ☐   |
| [TL-CMP-007](composer.md#tl-cmp-007-emoji-stickers-and-gifs-drawer)                          | Emoji, stickers and GIFs drawer                         | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-008](composer.md#tl-cmp-008-picker-tabs-search-and-keys)                             | Picker tabs, search and keys                            | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-009](composer.md#tl-cmp-009-docked-drawer-in-the-side-pane)                          | Docked drawer in the side pane                          | Desktop-only | ✓       | n/a     | n/a |
| [TL-CMP-010](composer.md#tl-cmp-010-record-button-and-voicevideo-mode)                       | Record button and voice/video mode                      | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-011](composer.md#tl-cmp-011-hold-to-record-gestures-release-slide-to-cancel-lock)    | Hold-to-record gestures: release, slide to cancel, lock | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-012](composer.md#tl-cmp-012-recording-row)                                           | Recording row                                           | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-013](composer.md#tl-cmp-013-voice-messages-through-the-record-button)                | Voice messages through the record button                | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-014](composer.md#tl-cmp-014-sticker-suggestions-while-typing-emoji)                  | Sticker suggestions while typing emoji                  | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-015](composer.md#tl-cmp-015-compress-images-option-in-the-upload-dialog)             | Compress images option in the upload dialog             | P2           | ✓       | ☐       | ☐   |
| [TL-CMP-016](composer.md#tl-cmp-016-text-field-and-send-button)                              | Text field and Send button                              | P1           | ✓       | ☐       | ☐   |
| [TL-CMP-017](composer.md#tl-cmp-017-formatting-rich-text-lab-and-the-format-bar)             | Formatting: rich text lab and the format bar            | P2           | ✓       | ☐       | ☐   |
| [TL-CMP-018](composer.md#tl-cmp-018-composer-keys-and-their-order)                           | Composer keys and their order                           | P2           | ✓       | ☐       | ☐   |

### Media

[media.md](media.md), 25 entries.

| ID                                                                                  | Feature                                            | Priority     | Desktop | Android | iOS |
| ----------------------------------------------------------------------------------- | -------------------------------------------------- | ------------ | ------- | ------- | --- |
| [TL-MED-001](media.md#tl-med-001-regular-videos-never-play-inline)                  | Regular videos never play inline                   | P1           | ✓       | ☐       | ☐   |
| [TL-MED-002](media.md#tl-med-002-full-window-video-viewer)                          | Full-window video viewer                           | P1           | ✓       | ☐       | ☐   |
| [TL-MED-003](media.md#tl-med-003-picture-viewer)                                    | Picture viewer                                     | P1           | ✓       | ☐       | ☐   |
| [TL-MED-004](media.md#tl-med-004-full-window-document-viewer-pdf-and-markdown)      | Full-window document viewer (PDF and Markdown)     | P2           | ✓       | ☐       | ☐   |
| [TL-MED-005](media.md#tl-med-005-viewers-keep-keyboard-focus-after-a-click)         | Viewers keep keyboard focus after a click          | Desktop-only | ✓       | n/a     | n/a |
| [TL-MED-006](media.md#tl-med-006-save-as-for-every-file)                            | Save as… for every file                            | P1           | ✓       | ☐       | ☐   |
| [TL-MED-007](media.md#tl-med-007-download-progress-ring)                            | Download progress ring                             | P2           | ✓       | ☐       | ☐   |
| [TL-MED-008](media.md#tl-med-008-play-buttons-file-icons-and-media-badges)          | Play buttons, file icons and media badges          | P1           | ✓       | ☐       | ☐   |
| [TL-MED-009](media.md#tl-med-009-hidden-media-and-show-media-per-room)              | Hidden media and Show media per room               | P0           | ✓       | ☐       | ☐   |
| [TL-MED-010](media.md#tl-med-010-gifs-autoplay-by-default)                          | GIFs autoplay by default                           | P1           | ✓       | ☐       | ☐   |
| [TL-MED-011](media.md#tl-med-011-picture-compression-before-sending)                | Picture compression before sending                 | P1           | ✓       | ☐       | ☐   |
| [TL-MED-012](media.md#tl-med-012-gif-re-encoding-with-gifski)                       | GIF re-encoding with gifski                        | P2           | ✓       | ☐       | ☐   |
| [TL-MED-013](media.md#tl-med-013-video-message-recording-stage)                     | Video message recording stage                      | P1           | ✓       | ☐       | ☐   |
| [TL-MED-014](media.md#tl-med-014-video-message-encoding)                            | Video message encoding                             | P0           | ✓       | ☐       | ☐   |
| [TL-MED-015](media.md#tl-med-015-camera-and-microphone-permission-first)            | Camera and microphone permission first             | P1           | ✓       | ☐       | ☐   |
| [TL-MED-016](media.md#tl-med-016-camera-and-microphone-usage-strings)               | Camera and microphone usage strings                | P1           | ✓       | ☐       | ☐   |
| [TL-MED-017](media.md#tl-med-017-sending-a-video-message)                           | Sending a video message                            | P0           | ✓       | ☐       | ☐   |
| [TL-MED-018](media.md#tl-med-018-video-messages-in-the-timeline)                    | Video messages in the timeline                     | P1           | ✓       | ☐       | ☐   |
| [TL-MED-019](media.md#tl-med-019-video-messages-outside-the-timeline)               | Video messages outside the timeline                | P1           | ✓       | ☐       | ☐   |
| [TL-MED-020](media.md#tl-med-020-voice-and-audio-keep-their-pitch-at-any-speed)     | Voice and audio keep their pitch at any speed      | P1           | ✓       | ☐       | ☐   |
| [TL-MED-021](media.md#tl-med-021-replying-doesnt-interrupt-a-playing-voice-message) | Replying doesn't interrupt a playing voice message | P2           | ✓       | ☐       | ☐   |
| [TL-MED-022](media.md#tl-med-022-one-playback-speed-for-voice-and-video-messages)   | One playback speed for voice and video messages    | P1           | ✓       | ☐       | ☐   |
| [TL-MED-023](media.md#tl-med-023-message-player-pane)                               | Message player pane                                | P1           | ✓       | ☐       | ☐   |
| [TL-MED-024](media.md#tl-med-024-system-media-controls-for-the-player)              | System media controls for the player               | P2           | ✓       | ☐       | ☐   |
| [TL-MED-025](media.md#tl-med-025-floating-video-message)                            | Floating video message                             | P2           | ✓       | ☐       | ☐   |

### Stickers, GIFs and custom emoji

[stickers-gifs.md](stickers-gifs.md), 21 entries.

| ID                                                                                   | Feature                                    | Priority     | Desktop | Android | iOS |
| ------------------------------------------------------------------------------------ | ------------------------------------------ | ------------ | ------- | ------- | --- |
| [TL-STK-001](stickers-gifs.md#tl-stk-001-integration-manager-sticker-picker-removed) | Integration-manager sticker picker removed | P2           | ✓       | ☐       | ☐   |
| [TL-STK-002](stickers-gifs.md#tl-stk-002-stickers-tab-in-the-drawer)                 | Stickers tab in the drawer                 | P1           | ✓       | ☐       | ☐   |
| [TL-STK-003](stickers-gifs.md#tl-stk-003-reading-image-packs-sources-and-order)      | Reading image packs: sources and order     | P0           | ✓       | ☐       | ☐   |
| [TL-STK-004](stickers-gifs.md#tl-stk-004-private-sticker-pack-room)                  | Private sticker pack room                  | P0           | ✓       | ☐       | ☐   |
| [TL-STK-005](stickers-gifs.md#tl-stk-005-adding-and-removing-sticker-packs)          | Adding and removing sticker packs          | P0           | ✓       | ☐       | ☐   |
| [TL-STK-006](stickers-gifs.md#tl-stk-006-legacy-personal-pack-migration)             | Legacy personal pack migration             | P2           | ✓       | ☐       | ☐   |
| [TL-STK-007](stickers-gifs.md#tl-stk-007-recent-and-favorite-stickers)               | Recent and favorite stickers               | P0           | ✓       | ☐       | ☐   |
| [TL-STK-008](stickers-gifs.md#tl-stk-008-sticker-pack-preview-sheet)                 | Sticker pack preview sheet                 | P1           | ✓       | ☐       | ☐   |
| [TL-STK-009](stickers-gifs.md#tl-stk-009-stickers-in-the-timeline)                   | Stickers in the timeline                   | P1           | ✓       | ☐       | ☐   |
| [TL-STK-010](stickers-gifs.md#tl-stk-010-animated-sticker-looping)                   | Animated sticker looping                   | P2           | ✓       | ☐       | ☐   |
| [TL-STK-011](stickers-gifs.md#tl-stk-011-sticker-pack-editor)                        | Sticker pack editor                        | P1 (also P0) | ✓       | ☐       | ☐   |
| [TL-STK-012](stickers-gifs.md#tl-stk-012-sticker-files-formats-scaling-and-upload)   | Sticker files: formats, scaling and upload | P1           | ✓       | ☐       | ☐   |
| [TL-STK-013](stickers-gifs.md#tl-stk-013-video-webm-stickers)                        | Video (WebM) stickers                      | P0 (also P1) | ✓       | ☐       | ☐   |
| [TL-STK-014](stickers-gifs.md#tl-stk-014-animated-tgs-stickers-converted-to-video)   | Animated TGS stickers converted to video   | P2           | ✓       | ☐       | ☐   |
| [TL-STK-015](stickers-gifs.md#tl-stk-015-a-rooms-own-sticker-packs)                  | A room's own sticker packs                 | P1           | ✓       | ☐       | ☐   |
| [TL-STK-016](stickers-gifs.md#tl-stk-016-sharing-sticker-packs)                      | Sharing sticker packs                      | P1           | ✓       | ☐       | ☐   |
| [TL-STK-017](stickers-gifs.md#tl-stk-017-gif-search-via-giphy)                       | GIF search via GIPHY                       | P1           | ✓       | ☐       | ☐   |
| [TL-STK-018](stickers-gifs.md#tl-stk-018-gifs-tab)                                   | GIFs tab                                   | P1           | ✓       | ☐       | ☐   |
| [TL-STK-019](stickers-gifs.md#tl-stk-019-sending-a-gif)                              | Sending a GIF                              | P1           | ✓       | ☐       | ☐   |
| [TL-STK-020](stickers-gifs.md#tl-stk-020-saved-gifs-the-users-gifs)                  | Saved GIFs (the user's GIFs)               | P0           | ✓       | ☐       | ☐   |
| [TL-STK-021](stickers-gifs.md#tl-stk-021-custom-emoji-emoticon-packs)                | Custom emoji (emoticon packs)              | P1           | ✓       | ☐       | ☐   |

### Rooms, spaces, threads and calls

[rooms-spaces-calls.md](rooms-spaces-calls.md), 24 entries.

| ID                                                                                  | Feature                              | Priority | Desktop | Android | iOS |
| ----------------------------------------------------------------------------------- | ------------------------------------ | -------- | ------- | ------- | --- |
| [TL-ROM-001](rooms-spaces-calls.md#tl-rom-001-right-panel-shows-one-pane-at-a-time) | Right panel shows one pane at a time | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-002](rooms-spaces-calls.md#tl-rom-002-right-panel-cards)                    | Right panel cards                    | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-003](rooms-spaces-calls.md#tl-rom-003-people-pane)                          | People pane                          | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-004](rooms-spaces-calls.md#tl-rom-004-threads-pane-and-popup)               | Threads pane and popup               | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-005](rooms-spaces-calls.md#tl-rom-005-room-header-buttons)                  | Room header buttons                  | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-006](rooms-spaces-calls.md#tl-rom-006-room-header-encryption-status)        | Room header encryption status        | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-007](rooms-spaces-calls.md#tl-rom-007-pinned-messages-banner-and-card)      | Pinned messages banner and card      | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-008](rooms-spaces-calls.md#tl-rom-008-space-panel)                          | Space panel                          | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-009](rooms-spaces-calls.md#tl-rom-009-space-info)                           | Space info                           | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-010](rooms-spaces-calls.md#tl-rom-010-empty-space-home)                     | Empty space home                     | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-011](rooms-spaces-calls.md#tl-rom-011-create-a-space-as-a-popover)          | Create a space as a popover          | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-012](rooms-spaces-calls.md#tl-rom-012-explore-rooms)                        | Explore rooms                        | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-013](rooms-spaces-calls.md#tl-rom-013-search-dialog-ctrlcmdk)               | Search dialog (Ctrl/Cmd+K)           | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-014](rooms-spaces-calls.md#tl-rom-014-forward-and-new-message-dialogs)      | Forward and New message dialogs      | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-015](rooms-spaces-calls.md#tl-rom-015-report-dialogs)                       | Report dialogs                       | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-016](rooms-spaces-calls.md#tl-rom-016-poll-history-dialog)                  | Poll history dialog                  | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-017](rooms-spaces-calls.md#tl-rom-017-leave-dialogs)                        | Leave dialogs                        | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-018](rooms-spaces-calls.md#tl-rom-018-widgets-and-element-call)             | Widgets and Element Call             | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-019](rooms-spaces-calls.md#tl-rom-019-presence-and-custom-status)           | Presence and custom status           | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-020](rooms-spaces-calls.md#tl-rom-020-room-creation-dialogs)                | Room creation dialogs                | P1       | ✓       | ☐       | ☐   |
| [TL-ROM-021](rooms-spaces-calls.md#tl-rom-021-polls)                                | Polls                                | P0       | ✓       | ☐       | ☐   |
| [TL-ROM-022](rooms-spaces-calls.md#tl-rom-022-location-and-live-location)           | Location and live location           | P0       | ✓       | ☐       | ☐   |
| [TL-ROM-023](rooms-spaces-calls.md#tl-rom-023-legacy-calls-and-call-cards)          | Legacy calls and call cards          | P2       | ✓       | ☐       | ☐   |
| [TL-ROM-024](rooms-spaces-calls.md#tl-rom-024-share-and-invite-warning-dialogs)     | Share and invite warning dialogs     | P2       | ✓       | ☐       | ☐   |

### Settings

[settings.md](settings.md), 26 entries.

| ID                                                                                         | Feature                                                | Priority | Desktop | Android | iOS |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------ | -------- | ------- | ------- | --- |
| [TL-SET-001](settings.md#tl-set-001-user-settings-tab-order)                               | User settings tab order                                | P1       | ✓       | ☐       | ☐   |
| [TL-SET-002](settings.md#tl-set-002-settings-dialog-titles-and-tab-focus)                  | Settings dialog titles and tab focus                   | P2       | ✓       | ☐       | ☐   |
| [TL-SET-003](settings.md#tl-set-003-settings-grouped-like-telegram)                        | Settings grouped like Telegram                         | P1       | ✓       | ☐       | ☐   |
| [TL-SET-004](settings.md#tl-set-004-value-rows-and-info-rows)                              | Value rows and info rows                               | P1       | ✓       | ☐       | ☐   |
| [TL-SET-005](settings.md#tl-set-005-action-rows-and-row-buttons)                           | Action rows and row buttons                            | P1       | ✓       | ☐       | ☐   |
| [TL-SET-006](settings.md#tl-set-006-settings-search)                                       | Settings search                                        | P2       | ✓       | ☐       | ☐   |
| [TL-SET-007](settings.md#tl-set-007-settings-render-without-layout-shift)                  | Settings render without layout shift                   | P2       | ✓       | ☐       | ☐   |
| [TL-SET-008](settings.md#tl-set-008-settings-button-opens-settings-quick-settings-removed) | Settings button opens Settings; Quick settings removed | P2       | ✓       | ☐       | ☐   |
| [TL-SET-009](settings.md#tl-set-009-account-profile-header)                                | Account profile header                                 | P1       | ✓       | ☐       | ☐   |
| [TL-SET-010](settings.md#tl-set-010-email-addresses-phone-numbers-and-account-deletion)    | Email addresses, phone numbers and account deletion    | P2       | ✓       | ☐       | ☐   |
| [TL-SET-011](settings.md#tl-set-011-notifications-tab-off-silent-on)                       | Notifications tab: Off, Silent, On                     | P1       | ✓       | ☐       | ☐   |
| [TL-SET-012](settings.md#tl-set-012-rooms-with-their-own-notification-setting)             | Rooms with their own notification setting              | P1       | ✓       | ☐       | ☐   |
| [TL-SET-013](settings.md#tl-set-013-appearance-tab)                                        | Appearance tab                                         | P1       | ✓       | ☐       | ☐   |
| [TL-SET-014](settings.md#tl-set-014-font-size-slider)                                      | Font size slider                                       | P2       | ✓       | ☐       | ☐   |
| [TL-SET-015](settings.md#tl-set-015-chat-wallpaper-picker)                                 | Chat wallpaper picker                                  | P1       | ✓       | ☐       | ☐   |
| [TL-SET-016](settings.md#tl-set-016-custom-and-legacy-themes-removed)                      | Custom and legacy themes removed                       | P1       | ✓       | ☐       | ☐   |
| [TL-SET-017](settings.md#tl-set-017-settings--stickers-tab)                                | Settings › Stickers tab                                | P1       | ✓       | ☐       | ☐   |
| [TL-SET-018](settings.md#tl-set-018-sidebar-tab)                                           | Sidebar tab                                            | P2       | ✓       | ☐       | ☐   |
| [TL-SET-019](settings.md#tl-set-019-preferences-tab)                                       | Preferences tab                                        | P2       | ✓       | ☐       | ☐   |
| [TL-SET-020](settings.md#tl-set-020-voice--video-tab)                                      | Voice & video tab                                      | P2       | ✓       | ☐       | ☐   |
| [TL-SET-021](settings.md#tl-set-021-security--privacy-tab)                                 | Security & privacy tab                                 | P1       | ✓       | ☐       | ☐   |
| [TL-SET-022](settings.md#tl-set-022-help--about-tab)                                       | Help & about tab                                       | P2       | ✓       | ☐       | ☐   |
| [TL-SET-023](settings.md#tl-set-023-room-settings-tabs)                                    | Room settings tabs                                     | P1       | ✓       | ☐       | ☐   |
| [TL-SET-024](settings.md#tl-set-024-room-addresses)                                        | Room addresses                                         | P2       | ✓       | ☐       | ☐   |
| [TL-SET-025](settings.md#tl-set-025-space-settings)                                        | Space settings                                         | P2       | ✓       | ☐       | ☐   |
| [TL-SET-026](settings.md#tl-set-026-removed-settings-and-changed-defaults)                 | Removed settings and changed defaults                  | P1       | ✓       | ☐       | ☐   |

### Accounts and security

[accounts-security.md](accounts-security.md), 14 entries.

| ID                                                                                              | Feature                                              | Priority               | Desktop | Android | iOS |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------- | ------- | ------- | --- |
| [TL-SEC-001](accounts-security.md#tl-sec-001-oauth-20-next-generation-auth-client-registration) | OAuth 2.0 (next-generation auth) client registration | P0                     | ✓       | ☐       | ☐   |
| [TL-SEC-002](accounts-security.md#tl-sec-002-url-scheme-and-sso-callbacks)                      | URL scheme and SSO callbacks                         | P0                     | ✓       | ☐       | ☐   |
| [TL-SEC-003](accounts-security.md#tl-sec-003-sign-in-pages)                                     | Sign-in pages                                        | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-004](accounts-security.md#tl-sec-004-sign-out-wording)                                  | Sign out wording                                     | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-005](accounts-security.md#tl-sec-005-encryption-and-devices-tabs)                       | Encryption and Devices tabs                          | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-006](accounts-security.md#tl-sec-006-encryption-cards-and-recovery-dialogs)             | Encryption cards and recovery dialogs                | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-007](accounts-security.md#tl-sec-007-verification-panel-and-escape)                     | Verification panel and Escape                        | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-008](accounts-security.md#tl-sec-008-key-backup-authenticity-shield-kept)               | Key backup authenticity shield kept                  | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-009](accounts-security.md#tl-sec-009-client-information-toggle)                         | Client information toggle                            | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-010](accounts-security.md#tl-sec-010-identity-server-rows)                              | Identity server rows                                 | P2                     | ✓       | ☐       | ☐   |
| [TL-SEC-011](accounts-security.md#tl-sec-011-custom-status-emoji-feeds-the-emoji-history)       | Custom status emoji feeds the emoji history          | P2 (also P0)           | ✓       | ☐       | ☐   |
| [TL-SEC-012](accounts-security.md#tl-sec-012-macos-keychain-recovery-dialog)                    | macOS keychain recovery dialog                       | Desktop-only (also P2) | ✓       | ☐       | ☐   |
| [TL-SEC-013](accounts-security.md#tl-sec-013-verification-request-in-the-chat-list)             | Verification request in the chat list                | P1                     | ✓       | ☐       | ☐   |
| [TL-SEC-014](accounts-security.md#tl-sec-014-confirm-your-digital-identity-after-sign-in)       | Confirm your digital identity after sign-in          | P1                     | ✓       | ☐       | ☐   |

### Notifications, sounds, unread counts and desktop integration

[notifications-desktop.md](notifications-desktop.md), 16 entries.

| ID                                                                                               | Feature                                          | Priority         | Desktop | Android | iOS |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ---------------- | ------- | ------- | --- |
| [TL-NTF-001](notifications-desktop.md#tl-ntf-001-notifications-for-telement-content)             | Notifications for Telement content               | P1               | ✓       | ☐       | ☐   |
| [TL-NTF-002](notifications-desktop.md#tl-ntf-002-app-badge-tray-and-window-title)                | App badge, tray and window title                 | P1               | ✓       | ☐       | ☐   |
| [TL-NTF-003](notifications-desktop.md#tl-ntf-003-edit--search-all-chats-menu-item)               | Edit › Search All Chats menu item                | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-004](notifications-desktop.md#tl-ntf-004-signed-self-updates-from-forgejo-releases)      | Signed self-updates from Forgejo releases        | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-005](notifications-desktop.md#tl-ntf-005-legacy-update-feeds)                            | Legacy update feeds                              | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-006](notifications-desktop.md#tl-ntf-006-update-toast-and-release-notes)                 | Update toast and release notes                   | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-007](notifications-desktop.md#tl-ntf-007-release-signing-and-publishing)                 | Release signing and publishing                   | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-008](notifications-desktop.md#tl-ntf-008-desktop-packaging)                              | Desktop packaging                                | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-009](notifications-desktop.md#tl-ntf-009-native-media-helper-telement-media)             | Native media helper (telement-media)             | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-010](notifications-desktop.md#tl-ntf-010-desktop-bridges-the-web-app-calls)              | Desktop bridges the web app calls                | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-011](notifications-desktop.md#tl-ntf-011-user-config-override-in-the-profile-folder)     | User config override in the profile folder       | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-012](notifications-desktop.md#tl-ntf-012-desktop-local-log-kept)                         | Desktop local log kept                           | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-013](notifications-desktop.md#tl-ntf-013-upstream-desktop-shell-kept)                    | Upstream desktop shell kept                      | Desktop-only     | ✓       | n/a     | n/a |
| [TL-NTF-014](notifications-desktop.md#tl-ntf-014-notification-sounds)                            | Notification sounds                              | P1 (also P0, P2) | ✓       | ☐       | ☐   |
| [TL-NTF-015](notifications-desktop.md#tl-ntf-015-deep-links-through-the-devhlothtelement-scheme) | Deep links through the dev.hloth.telement scheme | P0 (also P2)     | ✓       | ☐       | ☐   |
| [TL-NTF-016](notifications-desktop.md#tl-ntf-016-background-push-on-mobile)                      | Background push on mobile                        | P0               | n/a     | ☐       | ☐   |

### Telegram integration

[telegram.md](telegram.md), 10 entries.

| ID                                                                                    | Feature                                           | Priority     | Desktop | Android | iOS |
| ------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------ | ------- | ------- | --- |
| [TL-TGM-001](telegram.md#tl-tgm-001-import-from-a-telegram-account-entry-and-sign-in) | Import from a Telegram account: entry and sign-in | P2           | ✓       | ☐       | ☐   |
| [TL-TGM-002](telegram.md#tl-tgm-002-telegram-session-in-the-media-helper)             | Telegram session in the media helper              | P2           | ✓       | ☐       | ☐   |
| [TL-TGM-003](telegram.md#tl-tgm-003-telegram-library-listing-and-downloads)           | Telegram library listing and downloads            | P2           | ✓       | ☐       | ☐   |
| [TL-TGM-004](telegram.md#tl-tgm-004-gifs-made-from-telegrams-mp4s)                    | GIFs made from Telegram's MP4s                    | P2           | ✓       | ☐       | ☐   |
| [TL-TGM-005](telegram.md#tl-tgm-005-sticker-zip-import-from-stickerszipbot)           | Sticker zip import from @stickerszipbot           | P2           | ✓       | ☐       | ☐   |
| [TL-TGM-006](telegram.md#tl-tgm-006-imported-pack-provenance-and-re-import-update)    | Imported pack provenance and re-import Update     | P1 (also P2) | ✓       | ☐       | ☐   |
| [TL-TGM-007](telegram.md#tl-tgm-007-bridged-telegram-stickers)                        | Bridged Telegram stickers                         | P1 (also P2) | ✓       | ☐       | ☐   |
| [TL-TGM-008](telegram.md#tl-tgm-008-account-import-choosing-and-importing)            | Account import: choosing and importing            | P2           | ✓       | ☐       | ☐   |
| [TL-TGM-009](telegram.md#tl-tgm-009-favorite-stickers-from-telegram)                  | Favorite stickers from Telegram                   | P2 (also P0) | ✓       | ☐       | ☐   |
| [TL-TGM-010](telegram.md#tl-tgm-010-privacy-of-telegram-credentials-and-the-session)  | Privacy of Telegram credentials and the session   | P1           | ✓       | ☐       | ☐   |

### Data and protocol contract

[data-protocol.md](data-protocol.md), 19 entries.

| ID                                                                                                   | Feature                                                        | Priority     | Desktop | Android | iOS |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------ | ------- | ------- | --- |
| [TL-DAT-001](data-protocol.md#tl-dat-001-image-pack-state-events-under-both-names-msc2545-spec-v119) | Image pack state events under both names (MSC2545, spec v1.19) | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-002](data-protocol.md#tl-dat-002-enabled-packs-account-data-with-msc4377-order)              | Enabled packs account data with MSC4377 order                  | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-003](data-protocol.md#tl-dat-003-pack-provenance-fields)                                     | Pack provenance fields                                         | P1 (also P0) | ✓       | ☐       | ☐   |
| [TL-DAT-004](data-protocol.md#tl-dat-004-shared-pack-snapshots-in-the-media-repository)              | Shared pack snapshots in the media repository                  | P1           | ✓       | ☐       | ☐   |
| [TL-DAT-005](data-protocol.md#tl-dat-005-sticker-pack-links)                                         | Sticker pack links                                             | P1           | ✓       | ☐       | ☐   |
| [TL-DAT-006](data-protocol.md#tl-dat-006-sticker-emoji-stored-in-image-info)                         | Sticker emoji stored in image info                             | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-007](data-protocol.md#tl-dat-007-sticker-message-content-msticker)                           | Sticker message content (m.sticker)                            | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-008](data-protocol.md#tl-dat-008-animated-flags-msc4230)                                     | Animated flags (MSC4230)                                       | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-009](data-protocol.md#tl-dat-009-round-video-message-format-msc4546)                         | Round video message format (MSC4546)                           | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-010](data-protocol.md#tl-dat-010-voice-messages-keep-elements-format)                        | Voice messages keep Element's format                           | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-011](data-protocol.md#tl-dat-011-account-data-list-writes)                                   | Account data list writes                                       | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-012](data-protocol.md#tl-dat-012-settings-added-changed-and-removed)                         | Settings added, changed and removed                            | P1           | ✓       | ☐       | ☐   |
| [TL-DAT-013](data-protocol.md#tl-dat-013-imvectorwebsettings-is-shared-with-element-web)             | im.vector.web.settings is shared with Element Web              | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-014](data-protocol.md#tl-dat-014-config-keys-added-changed-and-removed)                      | Config keys added, changed and removed                         | P1           | ✓       | ☐       | ☐   |
| [TL-DAT-015](data-protocol.md#tl-dat-015-send-time-performance-events-removed)                       | Send-time performance events removed                           | P1           | ✓       | ☐       | ☐   |
| [TL-DAT-016](data-protocol.md#tl-dat-016-telement-wire-keys-index)                                   | Telement wire keys index                                       | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-017](data-protocol.md#tl-dat-017-upstream-data-telement-relies-on)                           | Upstream data Telement relies on                               | P0           | ✓       | ☐       | ☐   |
| [TL-DAT-018](data-protocol.md#tl-dat-018-external-services-and-network-endpoints)                    | External services and network endpoints                        | P1           | ✓       | ☐       | ☐   |
| [TL-DAT-019](data-protocol.md#tl-dat-019-analytics-crash-and-bug-report-data-flows-removed)          | Analytics, crash and bug-report data flows removed             | P0           | ✓       | ☐       | ☐   |

<!-- matrix:end -->

## Regenerating the tables

The area table and the feature matrix above are generated. Never edit them by hand; change the entries, then run, from
the repository root (Go 1.21 or later, no other dependencies):

```sh
go run parity/tools/matrix.go
```

- It reads every area file's `### TL-…` headings and their `**Priority:**` and `**Parity:**` lines and rewrites the
  parts of this file between the `<!-- areas:… -->` and `<!-- matrix:… -->` markers. Its tables are padded as oxfmt
  pads them, so `pnpm lint:fmt:fix` leaves them alone.
- It stops with an error if an entry has no Priority or Parity line, a Priority line doesn't start with P0, P1, P2
  or Desktop-only, a Parity line isn't `Desktop ✓ · Android ☐ · iOS ☐` with ✓, ☐ or n/a in each place, an ID is used
  twice, out of order or with another area's code, a heading doesn't match `### TL-XXX-NNN Name`, or a Markdown file
  in this folder isn't one it knows. A new area file goes into the list at the top of `tools/matrix.go`.
- It also checks that the porting guide's interop contract links every entry with a P0 part.
- `go run parity/tools/matrix.go -check` changes nothing and fails if this file is out of date; run it before
  committing a change to the specification.
- `go run parity/tools/matrix.go -list` prints every entry as ID, priority, parity, link and name, one per line, for
  scripts and agent sessions.

## Keeping it current

The specification is the contract between Desktop and the ports. It only works if it describes Desktop as it is.

- **Desktop changes update their entry in the same commit.** A desktop change that adds, changes or removes a feature
  updates the entry, or adds one, in the commit that changes the code, and records any decision in TELEMENT.md's
  decision log as usual. Fixes that don't change described behavior need no update.
- **New features get the next free ID** in their area: the "Next ID" column above, one more than the area's highest
  number. The entry goes at the end of its area file, with every part filled in and Desktop's parity box ticked. A
  feature that spans areas goes where most of it lives; the others mention its ID.
- **IDs are never reused or renumbered.** An entry keeps its ID when it is renamed, and stays in its area file even
  if another area would now fit it better; a part split off it gets a new ID. When Telement removes a feature, its
  entry stays: rewrite it to say what was removed and when, so a port that shipped it removes it too.
- **A change a port must follow resets its box.** If a change alters what a port has to do, set that port's ✓ back to
  ☐ and tell the port's session which IDs changed (see
  [how the sessions work together](porting-guide.md#how-the-sessions-work-together)).
- **Ports tick their own box when they ship.** When a release of the Android or iOS app ships an entry as described,
  that port's session changes ☐ to ✓ in its column of the entry's Parity line, runs the generator, and commits the
  area file and README.md in this repository as a commit of their own. A port that can't build an entry as written asks for the entry to
  change first; it doesn't tick a box for something different.
- **Run the checks.** `go run parity/tools/matrix.go -check` and `pnpm exec oxfmt --check parity` before committing.
