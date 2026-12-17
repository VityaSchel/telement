# Stickers, GIFs and custom emoji

This area covers Telement's own sticker packs, which replace Element's integration-manager sticker widget: where packs
come from (rooms, spaces, account data), the Stickers tab, the pack preview sheet, the pack editor, a room's own packs,
sharing packs, recent and favorite stickers, sticker files (still, animated, WebM video and converted TGS) and stickers
in the timeline. It also covers GIF search on GIPHY, sending GIFs, the user's saved GIFs, and what Telement does with
custom emoji (emoticon) packs. The main Telegram references are Telegram for macOS's sticker panel, its sticker pack
sheet and its GIF panel (three columns, Saved GIFs), with Telegram's limits: 120 stickers a pack, 20 emoji a sticker,
200 saved GIFs (400 with Premium), 512px stickers, and video stickers of 3 seconds and 256 KB. Related entries in
other areas: the drawer and its tabs (TL-CMP-007, TL-CMP-008, TL-CMP-009), sticker suggestions while typing
(TL-CMP-014), Settings › Stickers (TL-SET-017), pack rooms kept out of the chat list (TL-LST-023), sticker text in the
chat list and notifications (TL-LST-006, TL-NTF-001), the message menu (TL-TML-019), GIF autoplay and compression
(TL-MED-010, TL-MED-012), the Telegram imports (TL-TGM-001 to TL-TGM-007) and the wire formats (TL-DAT-001 to
TL-DAT-008, TL-DAT-011).

### TL-STK-001 Integration-manager sticker picker removed

**What:** Element's only way to send stickers, the integration manager's sticker widget, is gone. Telement's own packs
replace it.

**Behavior:**

- Deleted for good on 2026-11-29, not hidden behind a setting:
    - `Stickerpicker.tsx`, its styles (`_Stickers.pcss`) and its placeholder;
    - the composer's state for it and the Ctrl/Cmd+; shortcut (`KeyBinding.showStickerPicker`);
    - `WidgetUtils`' sticker picker helpers and `WidgetType.STICKERPICKER`;
    - the "Show stickers button" setting (`MessageComposerInput.showStickersButton`), which had already gone on
      2026-11-13, when the button was made to show whenever widgets were enabled.
- The `m.stickerpicker` account widget no longer gets its automatic grants (sending `m.sticker`, the legacy
  sticker-sending capability, `visibility`) or its "open integration manager" action.
- Kept: the widget API's `SendSticker` action. A room widget the user granted sticker sending still sends stickers into
  its room and thread.
- Differs from upstream: there is no sticker button, shortcut or integration-manager flow. The composer drawer's
  Stickers tab (TL-STK-002) is the only picker.

**Data and interop:** An `m.stickerpicker` widget in the user's `m.widgets` account data is left as it is and never
shown, so other clients that use it keep it. Stickers that room widgets send are ordinary `m.sticker` events.

**Settings:** Removed: `MessageComposerInput.showStickersButton` ("Show stickers button") and the key binding
`KeyBinding.showStickerPicker`.

**Desktop reference:**

- Code: [ElementWidgetDriver.ts](../apps/web/src/stores/widgets/ElementWidgetDriver.ts),
  [WidgetMessaging.ts](../apps/web/src/stores/widgets/WidgetMessaging.ts) (`SendSticker`),
  [AppTile.tsx](../apps/web/src/components/views/elements/AppTile.tsx) (`m.sticker` action),
  [KeyboardShortcuts.ts](../apps/web/src/accessibility/KeyboardShortcuts.ts),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Deleted from Element, to stay deleted"),
  [Behavior changes](../TELEMENT.md#behavior-changes) ("Stickers"), decision log 2026-11-29.
- Tests: [WidgetMessaging.test.ts](../apps/web/src/stores/widgets/WidgetMessaging.test.ts) (the `SendSticker` action).

**Mobile notes:** Element X has no widgets and no integration-manager sticker picker, so there is nothing to remove. A
port must not add one. If a port ever supports room widgets, keep `SendSticker` for them only.

**Priority:** P2 (nothing to build).

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-002 Stickers tab in the drawer

**What:** The composer drawer's Stickers tab: the user's favorite and recent stickers and every pack they can use in
the chat, searchable, each sent with one click, as in Telegram for macOS.

**Behavior:**

- Layout, inside the drawer's 340px × min(450px, 80vh) panel (TL-CMP-007): the pack strip at the top (TL-CMP-008's
  36px tabs), then an optional notice, the search pill (placeholder "Search") and the grid. The notice and the search
  scroll away with the stickers.
- The strip, in order:
    - Favorites (star glyph) when there are favorites, Recent (clock glyph) when there are recent stickers;
    - this room's packs and its spaces' packs, then the user's own packs and the packs they enabled, then the legacy
      pack (TL-STK-006); within each group, the store's order (TL-STK-003);
    - "+" ("Create a pack"), which stays in view at the strip's end and opens the pack editor (TL-STK-011) with no menu.
- Pack tabs show the pack's icon at 28px, fitted without cropping; an icon that is the room's avatar is round and
  fills its circle. A tab's tooltip and accessible name are the pack's name.
- Picking a tab scrolls its section to the top and keeps that tab selected until the user scrolls; otherwise the
  selected tab follows the topmost section in view. Picking a tab during a search clears the search first.
- The grid: sections with a 16px semibold header ("Favorites", "Recent", the pack's name), five 64px cells a row spread
  across the width so the first and last line up with the search's 8px inset, each sticker 60px and fitted without
  cropping. Hover fills the cell (8px radius); a pressed sticker shrinks to 95% (0.1s ease-out, none under reduced
  motion). The list is virtualized. A sticker can show three times: in Favorites, in Recent and in its pack.
- Recent's header ends with an × (24px box, 16px glyph, tooltip and label "Clear recent stickers"). It clears the
  recent stickers on every device without asking, with the toast "Recent stickers cleared" or "Couldn't clear your
  recent stickers".
- Sending: a click, Enter or Space sends the sticker at once where the composer would send a message: its room, its
  thread, replying to what the composer replies to (TL-DAT-007). Like sending a message, it clears the composer's reply
  and, with upstream's "Jump to the bottom of the timeline when you send a message" on (the default), scrolls to the
  bottom; the sticker goes first among the recent ones (TL-STK-007); a chat not created yet gets it once it exists. The
  drawer then closes, unless it is docked (TL-CMP-009).
- The sticker menu: right-click a sticker (or the context menu key; Shift+F10 too, except on macOS, a known gap) for
  "View pack", "Add to favorites" or "Remove from favorites", and in Recent "Remove from recent" (no toast).
  Right-clicking elsewhere in the grid opens nothing, not even the browser's menu.
- View pack closes the drawer and opens the pack's sheet (TL-STK-008), whose stickers go to the same composer target.
  For a favorite or recent sticker whose pack Telement can't read, the sheet shows the sticker alone.
- Search (typing anywhere in the tab goes into it, TL-CMP-008):
    - A query holding emoji finds the stickers carrying any of them, compared without skin tones and U+FE0F.
    - Any other query finds the stickers carrying any of the 40 emoji whose names and keywords match it best (the emoji
      picker's own search), and the stickers whose text (body or shortcode) contains it, ignoring case.
    - Each sticker found shows once (by image URL), in one section without a header, followed by each pack whose name
      contains the query, whole, with its header.
    - Nothing found: a compact empty state with a magnifier and "No stickers found". Clearing the search shows every
      section again.
- In a room with an `m.room.encryption` state event, until the user dismisses it once for their account, a notice
  (lock-off icon, 13px secondary text) says "Stickers aren't end-to-end encrypted. Your server can see which ones you
  send." with a "Dismiss" ×.
- Empty (no packs, favorites or recent stickers): a sticker glyph, "No sticker packs yet", "Create a pack from your own
  pictures, or click a sticker in a chat to add its pack." and a primary "Create a pack" button.
- Accessibility: the tab is a region named "Stickers", the strip a tab list named "Sticker packs", the grid a grid of
  rows; each sticker is a button named by its emoji (space-separated), else its body, else "Sticker". Arrow keys move
  through the grid, and focus follows the pointer. The tab's content isn't text-selectable.
- Animated and video stickers move as TL-STK-010 says.
- Differs from upstream: Element had no picker of its own, only the widget (TL-STK-001).

**Data and interop:**

- Reads packs as TL-STK-003 says and the recent and favorite stickers as TL-STK-007 says.
- Sends an `m.sticker` as TL-DAT-007 says, for example:

```json
{
    "body": "😺",
    "url": "mxc://example.org/cat",
    "info": {
        "w": 256,
        "h": 256,
        "mimetype": "image/webp",
        "size": 31234,
        "is_animated": false,
        "org.matrix.msc4230.is_animated": false,
        "thumbnail_url": "mxc://example.org/cat",
        "thumbnail_info": { "w": 256, "h": 256, "mimetype": "image/webp", "size": 31234 },
        "dev.hloth.telement.emoji": ["😺", "😸"]
    },
    "m.mentions": {}
}
```

- `m.mentions` is always there, as upstream's `attachMentions` sets it: empty, or naming the replied-to sender. A
  sticker from a pack that carries no animated flag (another client's) is sent without either flag, unless it is a
  video.
- The dismissed notice is `Stickers.encryptionNoticeDismissed: true` in the `im.vector.web.settings` account data,
  which Element Web shares (TL-DAT-013).

**Settings:** `Stickers.encryptionNoticeDismissed` (account, default false, not shown in Settings).

**Desktop reference:**

- Code: [StickersTab.tsx](../apps/web/src/telement/composer/StickersTab.tsx),
  [StickerPickerViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPickerViewModel.ts),
  [stickerItem.ts](../apps/web/src/viewmodels/telement/stickers/stickerItem.ts),
  [StickerPickerView.tsx](../packages/shared-components/src/telement/stickers/StickerPickerView/StickerPickerView.tsx),
  [StickerPackStrip.tsx](../packages/shared-components/src/telement/stickers/StickerPickerView/StickerPackStrip.tsx),
  [StickerPickerView.module.css](../packages/shared-components/src/telement/stickers/StickerPickerView/StickerPickerView.module.css),
  [sendSticker.ts](../apps/web/src/telement/stickers/sendSticker.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("The Stickers tab", picks D2 a, D11 a, D12 a, D13 a,
  D18 a, page 2 3 a and 10 a), [GIFs](../TELEMENT.md#gifs) (the Shift+F10 gap), decision log 2026-11-29 and
  2026-11-30.
- Unit tests:
  [StickerPickerViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPickerViewModel.test.ts),
  [StickerPickerView.test.tsx](../packages/shared-components/src/telement/stickers/StickerPickerView/StickerPickerView.test.tsx),
  [stickerItem.test.ts](../apps/web/src/viewmodels/telement/stickers/stickerItem.test.ts),
  [sendSticker.test.ts](../apps/web/src/telement/stickers/sendSticker.test.ts).
- Stories: Telement/Stickers/StickerPickerView: Default, EncryptionNotice, LegacyPack, SearchResults, NoResults, Empty,
  VideoStickers.
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts), "creates a pack, sends from the
  Stickers tab, its preview and the suggestions, and deletes it" (screenshot `drawer.png`).

**Mobile notes:**

- Telegram's phone apps open emoji, stickers and GIFs in one panel from the smiley next to the field, in place of the
  keyboard. On iOS the Stickers button turns into an Emoji button while typing; Android's sticker sections are named
  "Recently Used" and "Favorites". Telegram for macOS switches the panel's tabs by swiping sideways.
- Android: a `LazyVerticalGrid(GridCells.Fixed(5))` with section headers and a `LazyRow` strip. iOS: a `LazyVGrid` of
  five columns and a horizontal `ScrollView` strip. Use a long press for the sticker menu (Telegram's phone apps show
  the sticker large on a long press, with its actions; not checked for this document).
- Without hover, "plays while hovered" becomes "plays while pressed or shown large"; Enter and the arrow keys apply only
  with a hardware keyboard.
- Element X iOS sends stickers from "the room's sticker packs" through a Sticker option in the attachment menu (PR
  #6565, 26.12.1) and lists the room's packs (#6567, 26.12.0), leaving out empty packs and packs disabled elsewhere.
  Element X Android has no picker (issue #4162 is open). research.md found no pack creation in either app; it didn't
  look for favorites, recent stickers or sticker search.
- matrix-rust-sdk's `Timeline::send_sticker` takes no extra content, so it can't carry the MSC4459 pack reference
  (TL-DAT-007) without an SDK change.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-003 Reading image packs: sources and order

**What:** Which packs Telement offers in a chat and in which order, and how it reads each pack, so that every device
and every client that reads image packs shows the same packs.

**Behavior:**

- Sources, in the spec's order:
    1. Packs enabled for every room under either account data name, merged, sorted by MSC4377's order (compared as
       text, packs with an order first), then by name (locale compare), with packs Telement can't read last.
    2. The packs of the room being viewed, by name.
    3. The packs of the room's canonical space chain, by name within each space. A canonical parent is an
       `m.space.parent` event with `canonical: true` and a non-empty `via`; of several, the lowest room ID the user is
       joined to wins. The chain goes up at most 3 levels, each space once (it stops at a cycle), and only through
       spaces the user is joined to.
    4. The legacy personal pack, until the user moves it (TL-STK-006).
- Each pack shows once, by room ID and state key. A pack the user has a copy of shows only as that copy (TL-STK-005).
- Packs without stickers aren't offered. An image is a sticker when its own `usage` (which only unstable copies have),
  else the pack's `usage`, is missing, empty or includes `sticker` (see TL-STK-021 for emoticons).
- A pack without `pack.display_name` takes its room's name. A pack without `pack.avatar_url` takes its room's avatar,
  else its first sticker's image (for a video sticker, the still it carries, or no icon).
- Reading one pack (TL-DAT-001): of its stable and unstable copies the newer by `origin_server_ts` counts, the stable
  one on a tie; content without an `images` object, or a redacted event, is a deleted pack; images whose `url` isn't
  `mxc://` are skipped; malformed shortcodes are kept; images sort by `fi.mau.msc4389.order` (missing is 0), then by
  shortcode. Each image's emoji are read as TL-DAT-006 says.
- Room state can't be read from outside, so packs in rooms the user isn't joined to are unreadable: an enabled one
  gives no stickers and shows in Settings › Stickers as unreadable ("This pack is in a room you're not in.", named
  after its room, else "Unavailable pack"). Rejoining the room brings its stickers back.
- The user's own packs are the packs in image pack rooms (MSC4476, room type `m.image_pack` or
  `com.beeper.image_pack`) that the user created and is joined to, oldest room first, shared packs' rooms included.
- Everything updates live: on either enabled-packs list, the legacy pack, the recent and favorite lists and
  `im.vector.web.settings`; on pack state events, `m.space.parent` and `m.room.create`; on a room's name or avatar in
  rooms holding packs; and on membership changes.
- The Stickers tab's strip reorders these sources: room and space packs before the user's (TL-STK-002).

**Data and interop:**

- Room state `m.room.image_pack` and `im.ponies.room_emotes` (state key = pack ID), account data `m.image_pack.rooms`
  and `im.ponies.emote_rooms`, legacy account data `im.ponies.user_emotes`, `m.space.parent`, and the `type` in
  `m.room.create`. Formats: TL-DAT-001, TL-DAT-002, TL-DAT-006.
- An enabled-packs list as Telement reads it, the union of both names, with the stable entry's keys winning:

```json
{
    "rooms": {
        "!packs:example.org": {
            "cats-x7k2qa": { "com.enovale.msc4377.order": "0" },
            "dogs-p3m9zt": { "com.enovale.msc4377.order": "1" }
        },
        "!cinny-room:example.org": { "blobs": {} }
    }
}
```

- A room listed without packs enables none, as the spec dropped MSC2545's "every pack of the room".
- Cinny, FluffyChat and Nheko read and write only the unstable names; their packs show in Telement and Telement's in
  them.

**Settings:** None of its own; `Stickers.legacyPackMoved` hides the legacy pack (TL-STK-006).

**Desktop reference:**

- Code: [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`getStickerPacks`,
  `compareEnabledPacks`, `canonicalSpaceChain`, `MAX_SPACE_DEPTH`),
  [parseImagePack.ts](../apps/web/src/telement/stickers/parseImagePack.ts),
  [enabledPacks.ts](../apps/web/src/telement/stickers/enabledPacks.ts),
  [imagePackRoom.ts](../apps/web/src/telement/stickers/imagePackRoom.ts) (`findOwnPackRooms`),
  [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts),
  [stickerEmoji.ts](../apps/web/src/telement/stickers/stickerEmoji.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Spec and other clients", "Reading packs").
- Unit tests: [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts) (enabled packs, the
  room's packs, space packs, membership, own pack rooms, the legacy pack),
  [parseImagePack.test.ts](../apps/web/src/telement/stickers/parseImagePack.test.ts),
  [enabledPacks.test.ts](../apps/web/src/telement/stickers/enabledPacks.test.ts),
  [stickerEmoji.test.ts](../apps/web/src/telement/stickers/stickerEmoji.test.ts).

**Mobile notes:**

- matrix-rust-sdk's `Room::image_packs()` (PR #7497) returns enabled packs, then the room's, then its spaces', but:
    - it reads only the stable names, never `im.ponies.*`;
    - it walks every joined ancestor space rather than the canonical chain, with no 3-level limit;
    - it has no live updates;
    - its FFI `ImagePackImage` has only `shortcode`, `url`, `body` and a typed `info`, which, by research.md's reading
      of the struct, drops Telement's `dev.hloth.telement.emoji` list.
- Raw state through `Room::state_events()` (`content_json`) works only for types in sliding sync's `required_state`:
  the room list asks for `m.room.image_pack` but not `im.ponies.room_emotes`, and no FFI setting adds types. Ports need
  an SDK change (or a `/state` request) to read the unstable copies.
- Write one pack reader with Telement's rules (a Rust module in the SDK fork, or ports of `parseImagePack.ts` and
  `ImagePackStore.ts`) and test it against the same fixtures as the desktop tests.
- Element X iOS lists the room's packs (#6567) but leaves out empty packs and packs disabled elsewhere "until the SDK
  exposes the full list". FluffyChat's matrix-dart-sdk reads `im.ponies.room_emotes` but not `m.image_pack.rooms`, by a
  code search research.md calls incomplete.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-004 Private sticker pack room

**What:** The user's packs live in one hidden room of pack state events, created when first needed, so they sync to
every device and to every client that reads image packs.

**Behavior:**

- Created with the first pack the user makes or adds (Create a pack, Add N stickers, Add to my stickers, Move to
  Telement's packs, an import), never at login. Calls made at the same time share one creation, and Telement waits for
  the room to come down the sync before writing to it.
- Created with:
    - name "Telement stickers" and topic "Your sticker packs from Telement. Leaving this room deletes them.", always in
      English, as the room is created once and other clients show it on every device;
    - preset `private_chat` (invite only), visibility `private` (not in the server's directory);
    - creation content `type: com.beeper.image_pack` (MSC4476's unstable type, set from the start, as a room's type
      can't change);
    - guest access `forbidden`, history visibility `joined`;
    - power levels that let nobody but its creator send anything: `events_default`, `state_default` and `invite` all
      100;
    - no encryption setting (the server's default; pack state isn't encrypted either way), no creator level (room
      version 12 doesn't list creators), no avatar, no invites.
- Then tagged `m.lowpriority`; a failure is only logged, as only other clients show the room.
- Found again as the oldest (by its `m.room.create` time) image pack room the user created and is joined to whose
  creation content doesn't mark it as a shared pack room (TL-STK-016). If two devices raced and made two, new packs go
  to the oldest, and the packs in both are the user's own.
- Packs created in it are enabled for every room (TL-DAT-002).
- Telement keeps the room out of the chat list, searches and pickers (TL-LST-023). Other clients list it as a chat.
  Leaving it loses the packs, as an invite-only room can't be joined again; the topic says so.

**Data and interop:** The `createRoom` request:

```json
{
    "name": "Telement stickers",
    "topic": "Your sticker packs from Telement. Leaving this room deletes them.",
    "preset": "private_chat",
    "visibility": "private",
    "creation_content": { "type": "com.beeper.image_pack" },
    "initial_state": [
        { "type": "m.room.guest_access", "state_key": "", "content": { "guest_access": "forbidden" } },
        { "type": "m.room.history_visibility", "state_key": "", "content": { "history_visibility": "joined" } }
    ],
    "power_level_content_override": { "events_default": 100, "state_default": 100, "invite": 100 }
}
```

Then `PUT /user/{userId}/rooms/{roomId}/tags/m.lowpriority` with `{}`. Telement also recognizes the stable room type
`m.image_pack`. A room whose `m.room.create` content has `dev.hloth.telement.shared_pack: true` is never taken for the
private room.

**Settings:** None.

**Desktop reference:**

- Code: [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`PACK_ROOM_NAME`,
  `PACK_ROOM_TOPIC`, `getOrCreatePackRoom`, `createPackRoom`, `createOwnRoom`),
  [imagePackRoom.ts](../apps/web/src/telement/stickers/imagePackRoom.ts) (`ImagePackRoomType`, `isSharedPackRoom`,
  `findOwnPackRooms`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Where the library lives", "The pack room", pick D1 c),
  decision log 2026-11-11 and 2026-11-29.
- Unit tests: [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("the pack room":
  "creates a private pack room where only the user may send anything, its encryption left to the server", "makes the
  room low priority, and still creates it when that fails", "reuses the user's pack room, and creates only one when
  asked twice at once"), [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts) ("own pack
  rooms").

**Mobile notes:**

- matrix-rust-sdk's FFI `CreateRoomParameters` can't set a room type or custom creation content (only `is_space`), so a
  port needs an SDK change, or a raw `/createRoom` request, to create this room. `set_is_low_priority` covers the tag.
- Of the room type, joined rooms' `RoomInfo` exposes only `is_space` (`RoomPreview` and space children do give
  `RoomType::Custom`), so finding the user's pack rooms also needs an SDK change. Whether `RoomInfo` gives the creator,
  which Telement also checks, wasn't looked at. The room list has no room-type filter for hiding them (TL-LST-023).
- A port must find and reuse the desktop's room: create one only after the first full sync shows none, as a second
  room splits the user's packs across rooms until both are read.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-005 Adding and removing sticker packs

**What:** Adding someone else's pack saves a copy among the user's packs; removing a pack takes it out in the way its
status calls for.

**Behavior:**

- What a pack is to the user (its status):
    - Created: in the user's pack room, made by them;
    - Copy: in the user's pack room, copied from elsewhere (it names its source);
    - Added: a pack elsewhere that the user has a copy of;
    - Enabled: a pack elsewhere enabled for every room, as other clients enable packs;
    - Available: a pack the user can read and hasn't added;
    - Legacy: the legacy personal pack (TL-STK-006).
- Add (the sheet's "Add N stickers", Room settings › Stickers' "Add to my stickers") writes a copy into the user's
  pack room (TL-STK-004) under a new state key, then enables it:
    - its sticker images, without the per-image `usage` of unstable copies, renumbered 0 to n (MSC4389);
    - the original's other `pack` keys and its `attribution`, its name as `display_name`, `usage: ["sticker"]`, and
      `avatar_url` when the pack had its own icon or showed its room's avatar (not when its icon was only its first
      sticker);
    - `dev.hloth.telement.source` naming the original, with its servers and snapshot when the original is shared
      (TL-STK-016).
- A copy larger than 60,000 bytes is refused before the pack is written: toast "This pack is too large to add". The
  user's first add still creates their pack room before the size check (TL-STK-004). Other failures: "Couldn't add the
  pack". Success: "<name> has been added to your stickers.", and the sheet closes.
- The sheet says so before adding (TL-STK-008): the owner's later changes don't reach the copy, and the copy survives
  the owner deleting theirs. Afterwards the original shows as added, and the Stickers tab shows the copy once, among the
  user's packs.
- Remove, without asking, with the toast "<name> is no longer in your stickers." ("Couldn't remove the pack" on
  failure):
    - a Copy is deleted;
    - an Added pack loses the user's copy;
    - an Enabled pack is disabled: its entry leaves both enabled lists, and its room leaves them when no pack of it is
      left.
- A Created pack is deleted only after a confirmation: "Delete <name>?", "This deletes the pack and its N stickers on
  all your devices. Stickers you already sent stay in their chats." and a red "Delete pack". There is no archive.
- Deleting writes `{}` under both names and disables the pack (TL-DAT-001, TL-DAT-002).
- Each button is disabled while its action runs, and a list runs one action at a time.

**Data and interop:** The `pack` part of a copy of a room's pack (the stickers are copied with their `info`, including
`dev.hloth.telement.emoji`):

```json
{
    "display_name": "Party time",
    "attribution": "Drawn by Ana",
    "usage": ["sticker"],
    "avatar_url": "mxc://example.org/icon",
    "dev.hloth.telement.source": { "room_id": "!friends:example.org", "state_key": "party-4hd8qe" }
}
```

Other clients see the copy as one of the user's packs in a room of theirs, and ignore the source field (TL-DAT-003).

**Settings:** None.

**Desktop reference:**

- Code: [stickerPackActions.ts](../apps/web/src/telement/stickers/stickerPackActions.ts),
  [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`copyPack`, `deletePack`,
  `enablePack`, `disablePack`), [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts)
  (`StickerPackStatus`, `getPackStatus`, `findCopy`),
  [confirmPackDeletion.ts](../apps/web/src/telement/stickers/confirmPackDeletion.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Adding and removing packs", picks D8 c, D9 a, page 2
  1 a, 2 a, 6 a), decision log 2026-11-29 and 2026-11-30.
- Unit tests: [stickerPackActions.test.ts](../apps/web/src/telement/stickers/stickerPackActions.test.ts),
  [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("copyPack", "enabled packs"),
  [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts) ("copies and what each pack is to
  the user"),
  [StickerPackSheetViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackSheetViewModel.test.ts).
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts), "shares a pack, which Bob adds
  from a sticker and opens from its link without joining its room".

**Mobile notes:**

- research.md found no pack creation or editing in either Element X app; it didn't check adding, enabling or removing
  packs.
- matrix-rust-sdk's `Account::set_image_pack_enabled_globally()` (#7553) may not write `im.ponies.emote_rooms` or keep
  MSC4377's order (unconfirmed). Write both lists with Telement's read-modify-write (TL-DAT-002), and the copy with
  `send_state_event_raw` under both names.
- Use a native alert with a destructive button for the deletion question, and the platform's snackbar or toast for the
  results.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-006 Legacy personal pack migration

**What:** A personal pack that older MSC2545 apps kept in account data shows as "From other apps" and can be moved,
once, into Telement's packs.

**Behavior:**

- Read from the `im.ponies.user_emotes` account data, whose content has a pack event's shape. It is offered last among
  the sources while it has stickers and `Stickers.legacyPackMoved` is off.
- Where it shows: in the Stickers tab as a section named after its `display_name`, else "From other apps", whose header
  has a "Move to Telement's packs" text button; in its sheet with an accent "Move to Telement's packs" pill; as the last
  row of Settings › Stickers, which can't be dragged, with a "Move to Telement's packs" button. Its icon is never round.
- Moving copies it into the user's pack room (TL-STK-005, with no source field) under its `display_name`, else "My
  stickers", enables the copy, then turns `Stickers.legacyPackMoved` on, which hides the legacy pack everywhere. Toasts:
  "Stickers moved to Telement's packs" or "Couldn't move the stickers".
- `im.ponies.user_emotes` is never written or deleted, so the apps that use it keep it.

**Data and interop:** Account data `im.ponies.user_emotes`, read only, with a pack event's content, for example:

```json
{
    "images": { "blob": { "url": "mxc://example.org/blob", "body": "blob" } },
    "pack": { "display_name": "Mine" }
}
```

`Stickers.legacyPackMoved: true` goes in `im.vector.web.settings`.

**Settings:** `Stickers.legacyPackMoved` (account, default false, not shown in Settings).

**Desktop reference:**

- Code: [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`legacyPack`, `LEGACY_PACK_KEY`),
  [stickerPackActions.ts](../apps/web/src/telement/stickers/stickerPackActions.ts) (`moveLegacyPack`),
  [StickerPacksSettingsViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.ts)
  (`legacyRow`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Adding and removing packs"), decision log 2026-11-29.
- Unit tests: [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts) ("the legacy personal
  pack"), [StickerPickerViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPickerViewModel.test.ts)
  ("offers to move the legacy personal pack into Telement's packs"),
  [StickerPacksSettingsViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.test.ts).
- Stories: Telement/Stickers/StickerPickerView LegacyPack, Telement/Stickers/StickerPackSheetView LegacyPack,
  Telement/Stickers/StickerPackListView UnavailableAndLegacy.

**Mobile notes:** matrix-rust-sdk reads no `im.ponies.*` data; read the account data with `Client::account_data`. A port
must honor `Stickers.legacyPackMoved` so it never offers a pack the user already moved on desktop.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-007 Recent and favorite stickers

**What:** The stickers the user sent last and the ones they marked as favorites, synced across devices and usable even
after their pack is gone.

**Behavior:**

- Recent: every sticker sent (from the Stickers tab, a sheet or the suggestions) goes first, once by image URL, keeping
  the 20 newest. One can be removed from Recent's menu (no toast); the × on Recent's header clears them all on every
  device (TL-STK-002).
- Favorites, newest first, 20 at most:
    - added or removed from a sticker's message menu (TL-TML-019), the Stickers tab's menu, or a lone sticker's sheet;
    - the item toggles: a sticker already a favorite (by image URL) is removed;
    - toasts: "Sticker added to favorites", "Sticker removed from favorites", "Couldn't change your favorite stickers";
    - a 21st drops the oldest, with "Sticker added to favorites in place of the oldest one".
- Each entry keeps the whole image (URL, text and `info`), so it shows and sends without its pack, and where it came
  from when it was picked from a pack. A favorite made from a sticker in a chat keeps no source.
- Favorites imported from Telegram keep their origin (`telegram:` and the document ID), go after the user's own, never
  push them out, and are left out past 20 (TL-TGM-001).
- Sharing a pack points its recent and favorite stickers at its new room (TL-STK-016).
- These lists stay out of `m.recent_emoji`, so other clients don't show stickers among recent emoji.
- Writes follow TL-DAT-011: each starts from the newest synced list, keeps the event's other keys, and waits for the
  previous write of the same type to sync back, so two quick changes never undo each other. Entries without an
  `mxc://` URL are dropped when read.

**Data and interop:** Account data `dev.hloth.telement.recent_stickers` and `dev.hloth.telement.favorite_stickers`,
both `{"stickers": [...]}`, newest first:

```json
{
    "stickers": [
        {
            "url": "mxc://example.org/cat",
            "body": "😺",
            "info": { "w": 256, "h": 256, "mimetype": "image/webp", "dev.hloth.telement.emoji": ["😺"] },
            "source": { "room_id": "!packs:example.org", "state_key": "cats-x7k2qa", "shortcode": "smiley_cat" }
        },
        {
            "url": "mxc://example.org/dog",
            "body": "🐶",
            "info": { "w": 256, "h": 256, "mimetype": "image/webp" },
            "origin": "telegram:5368324170671202286"
        }
    ]
}
```

Limits: `MAX_RECENT_STICKERS` 20, `MAX_FAVORITE_STICKERS` 20. Other clients don't read these types.

**Settings:** None.

**Desktop reference:**

- Code: [stickerCollections.ts](../apps/web/src/telement/stickers/stickerCollections.ts) (`addRecentSticker`,
  `addFavoriteSticker`, `importFavoriteStickers`, `moveStickerSources`),
  [toggleFavoriteSticker.ts](../apps/web/src/telement/stickers/toggleFavoriteSticker.ts),
  [accountDataList.ts](../apps/web/src/telement/accountData/accountDataList.ts),
  [StickerMenuOptions.tsx](../apps/web/src/telement/message-context-menu/StickerMenuOptions.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Limits", pick D10 a), decision log
  2026-11-30 and 2026-12-11.
- Unit tests: [stickerCollections.test.ts](../apps/web/src/telement/stickers/stickerCollections.test.ts),
  [toggleFavoriteSticker.test.ts](../apps/web/src/telement/stickers/toggleFavoriteSticker.test.ts),
  [StickerMenuOptions.test.tsx](../apps/web/src/telement/message-context-menu/StickerMenuOptions.test.tsx); the write
  discipline is tested through stickerCollections.test.ts ("while writes wait for their sync") and savedGifs.test.ts.

**Mobile notes:**

- matrix-rust-sdk's `Client::account_data(type)` and `set_account_data(type, json)` read and write any type, but
  `observe_account_data_event` covers only a fixed list of types, so a port can't watch these live through the FFI
  without an SDK change; until then, read them again after each sync.
- Telegram's phone apps have the same two sections ("Recently Used" and "Favorites" on Android); Telegram keeps 5
  favorites without Premium and 10 with it (`stickers_faved_limit_default` and `_premium` in its client configuration).

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-008 Sticker pack preview sheet

**What:** Telegram's sticker pack sheet: a pack's stickers with what the user can do with the pack, or a lone sticker
with why its pack can't be shown.

**Behavior:**

- Opens from a sticker in a chat, View pack (message menu, Stickers tab), Room settings › Stickers, Settings › Stickers
  (packs the user didn't make; theirs open the editor) and pack links (TL-DAT-005). It is a dialog that keeps the focus
  and closes on Escape, its × or a click beside it.
- Geometry: 352px wide (at most the window), at most min(600px, 85vh) tall; corners concentric with its controls (26px
  at the top, 34px at the bottom); no frame or padding of its own.
- Header (8px padding, a separator under it): a 36px × ("Close") at the start, the title centered (17px semibold, at
  most 2 lines), and a 36px "…" menu ("Pack options") at the end when it has items, else an empty space.
- Body: the pack's stickers in five 64px columns (60px stickers), 8px/16px/12px padding, scrolling; no sticker count.
  Loading (a shared pack's snapshot): title "Sticker pack" and a spinner ("Loading…") at least 200px tall.
- Footer (under a 24px fade where the stickers scroll away), by the pack's status (TL-STK-005):
    - Available: an accent pill "Add N stickers" ("Add 1 sticker"), with a 13px note above it: "Saved to your own packs.
      Later changes in <room> won't reach your copy." (a room pack) or "Saved to your own packs. Later changes to the
      pack won't reach your copy." (a pack seen from its snapshot);
    - Copy, Added or Enabled: a red text button "Remove N stickers";
    - Legacy: an accent pill "Move to Telement's packs";
    - Created: an accent text button "Edit pack", which closes the sheet and opens the editor.
- The "…" menu of a pack the user made: "Share pack" (not yet shared), "Copy link" (shared), "Stop sharing" (shared)
  and a red "Delete pack" (asks first, TL-STK-005). Any shared pack with a snapshot, someone else's too, offers "Copy
  link" (toast "Link copied").
- Results: Add, Remove and Move show a toast and close the sheet; Share and Stop sharing keep it open on the pack
  (TL-STK-016). While one runs, the main button is disabled and marked busy.
- Clicking a sticker sends it to the chat and thread the sheet was opened from, replying to what that chat's composer
  replies to, and closes the sheet. Opened from a pack link, stickers go to the chat being viewed (with no chat open,
  they can't be sent). Opened from Settings or Room settings, stickers are shown as images and can't be sent.
- A sticker whose pack can't be shown appears alone: title "Sticker", the sticker at 160px, its first emoji (28px) under
  it, and the reason in secondary text:
    - "This pack is in a room you're not in." (the sticker names a pack in a room the user isn't in, and no snapshot
      loaded);
    - "This sticker comes from a pack outside Matrix." (a sticker bridged from Telegram), with an "Open the pack" link
      to its `pack_url`;
    - "This pack isn't shared. Ask <sender> to share it." (someone else's sticker), else "This pack isn't shared.";
    - with "Add to favorites" or "Remove from favorites" as a text button at the bottom.
- A pack link whose snapshot can't be loaded shows only "This pack couldn't be loaded." under the title "Sticker pack".
- The sheet follows the pack as it changes (added elsewhere, it offers Remove); a pack deleted meanwhile keeps showing
  as it was until the sheet closes.
- Because Element shows one dialog at a time, a question asked over the sheet hides it until answered; the sheet's view
  model lives as long as the sheet is open, so it comes back as it was.
- Accessibility: the dialog is named by its title; sendable stickers are buttons, others images, each named like the
  Stickers tab's.

**Data and interop:** Reads the pack (TL-STK-003), or a shared pack's snapshot (TL-DAT-004), and the MSC4459 reference
or the bridge's `fi.mau.bridged_sticker.pack_url` of the sticker it was opened from (TL-STK-009). Writes through
TL-STK-005 and TL-STK-016.

**Settings:** None.

**Desktop reference:**

- Code: [StickerPackSheet.tsx](../apps/web/src/telement/stickers/StickerPackSheet.tsx),
  [StickerPackSheetViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackSheetViewModel.ts),
  [StickerPackSheetView.tsx](../packages/shared-components/src/telement/stickers/StickerPackSheetView/StickerPackSheetView.tsx),
  [StickerPackSheetView.module.css](../packages/shared-components/src/telement/stickers/StickerPackSheetView/StickerPackSheetView.module.css),
  [_StickerPackSheet.pcss](../apps/web/res/css/telement/_StickerPackSheet.pcss),
  [tokens.css](../packages/shared-components/src/telement/tokens.css) (`--tl-radius-sheet`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("The pack preview", picks D16 a, page 2 4 a and 5 a),
  decision log 2026-11-29 and 2026-11-30.
- Unit tests:
  [StickerPackSheetViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackSheetViewModel.test.ts),
  [StickerPackSheetView.test.tsx](../packages/shared-components/src/telement/stickers/StickerPackSheetView/StickerPackSheetView.test.tsx),
  [StickerPackSheet.test.tsx](../apps/web/src/telement/stickers/StickerPackSheet.test.tsx).
- Stories: Telement/Stickers/StickerPackSheetView: NotAdded, Added, OwnPack, LegacyPack, SharedOwnPack, SharedPack,
  Loading, LinkFailed, PackNotShared, PackElsewhere, VideoStickers.
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts) (screenshot `sheet.png`).

**Mobile notes:**

- Use a bottom sheet: Material 3 `ModalBottomSheet` on Android, `.sheet` with `presentationDetents` on iOS, the grid
  scrolling and the main action pinned at the bottom. Keep × at the start and "…" at the end.
- Telegram for iOS redesigned its sticker and emoji pack preview panels on 2026-02-09; compare against it rather than
  the macOS sheet for touch spacing.
- research.md doesn't say whether Element X has a pack preview; it found no pack creation or editing.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-009 Stickers in the timeline

**What:** Stickers show at Telegram's size without a bubble, open their pack on a click, and work in replies.

**Behavior:**

- Size: every sticker is fitted into Telegram's 208px box (its longest side 208px, scaled up or down from `info.w/h`,
  else the loaded size), at least 40px on its shortest side, without stretching or cropping (`object-fit: contain`),
  and without the rounded corners of bubble media. Element's 12px of padding above and below stay.
- Upstream showed the sticker's body in a tooltip on hover; Telement shows none.
- Before it loads: its blurhash if it has one, else Element's 80px sticker placeholder.
- Validation: upstream's `validateStickerMimetype` showed a file tile for anything but `image/*`. Telement accepts
  `image/*`, `video/*` or no mimetype, as long as a thumbnail, if any, is an image.
- Clicking a sticker opens its pack's sheet (TL-STK-008), once the media visibility setting (upstream's "Show media")
  lets it show; while hidden, the first click shows it. Not in exports.
- The pack a sticker opens, in this order:
    1. the pack it names (MSC4459, under the stable or the unstable name, keyed by the sticker's URL); in a room the
       user isn't in, it is shown from the snapshot the reference names, if any, else the lone sticker says why;
    2. else the first readable pack holding the same image URL: the chat's sources, then the user's own packs, then the
       packs of every room the user is in;
    3. else, for a sticker bridged from Telegram, its `t.me` pack link (`http` or `https` only);
    4. else the sticker alone, "This pack isn't shared".
- The sticker's message menu has "View pack" and "Add to favorites" or "Remove from favorites" after the reply items
  (TL-TML-019); Copy image skips a video sticker's still.
- Animation follows TL-STK-010. An animated sticker's still is the `thumbnail_url` it carries when that isn't the
  sticker itself. Video stickers play as TL-STK-013 says.
- In a reply's quote a sticker shows as a small picture, 44px tall, through upstream's reply image body; a video
  sticker plays there too. Its animation there follows "Autoplay GIFs", not the sticker setting (TL-STK-010). A sticker
  that replies keeps the quote above it (pick D15 b).
- On a chat wallpaper, the sticker's time sits on a frosted pill (TL-TML-032). The chat list and notifications show
  "<first emoji> Sticker" (TL-LST-006, TL-NTF-001).
- Accessibility: the sticker is a button; the image's alt text is the body; a video sticker's button is named by its
  body.

**Data and interop:**

- Reads `m.sticker` (TL-DAT-007): `url`, `info.w/h`, `info.mimetype`, `info.thumbnail_url`, the animated flags
  (TL-DAT-008), and MSC4459's `m.image_source_packs` or `com.beeper.msc4459.image_source_packs`:

```json
{
    "com.beeper.msc4459.image_source_packs": {
        "mxc://example.org/cat": {
            "room_id": "!shared:example.org",
            "via": ["example.org"],
            "state_key": "cats-x7k2qa",
            "shortcode": "smiley_cat",
            "dev.hloth.telement.snapshot": "mxc://example.org/snapshot"
        }
    }
}
```

- A sticker bridged by mautrix has `info.fi.mau.bridged_sticker.pack_url` (TL-TGM-007).

**Settings:** Upstream's media visibility setting ("Show media") hides stickers too; `Stickers.loopAnimated`
(TL-STK-010).

**Desktop reference:**

- Code: [MStickerBody.tsx](../apps/web/src/components/views/messages/MStickerBody.tsx),
  [MImageReplyBody.tsx](../apps/web/src/components/views/messages/MImageReplyBody.tsx),
  [stickerSize.ts](../apps/web/src/telement/stickers/stickerSize.ts) (`stickerTimelineSize`),
  [validateMediaMimetype.ts](../apps/web/src/telement/media/validateMediaMimetype.ts) (`validateStickerMimetype`),
  [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`findPackForSticker`,
  `readPackReference`, `readPackLink`), [StickerPackSheet.tsx](../apps/web/src/telement/stickers/StickerPackSheet.tsx)
  (`stickerSheetForEvent`),
  [StickerMenuOptions.tsx](../apps/web/src/telement/message-context-menu/StickerMenuOptions.tsx),
  [_MStickerBody.pcss](../apps/web/res/css/views/messages/_MStickerBody.pcss).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("In chats", picks D5 a, D15 b, D17 a), decision log
  2026-11-29.
- Unit tests: [MStickerBody.test.tsx](../apps/web/src/components/views/messages/MStickerBody.test.tsx) ("shows no
  tooltip, and opens the sticker's pack when clicked", "fits every sticker in Telegram's 208px box, whatever its info
  says"), [MImageReplyBody.test.tsx](../apps/web/src/components/views/messages/MImageReplyBody.test.tsx),
  [stickerSize.test.ts](../apps/web/src/telement/stickers/stickerSize.test.ts),
  [validateMediaMimetype.test.ts](../apps/web/src/telement/media/validateMediaMimetype.test.ts),
  [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts),
  [StickerMenuOptions.test.tsx](../apps/web/src/telement/message-context-menu/StickerMenuOptions.test.tsx).
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts).

**Mobile notes:**

- Element X Android renders `m.sticker`, and SchildiChat Next draws stickers bigger. Whether Element X iOS opens a
  sticker's pack on a tap is unchecked.
- Telegram's phone apps show stickers without a bubble and open the pack's sheet on a tap; the message menu comes on a
  long press. Use 208dp/pt for the box unless that looks too large on a narrow phone (not measured against Telegram's
  phone apps).
- A port must accept `video/*` stickers (TL-STK-013); a client that treats every sticker as an image shows Telement's
  video stickers broken.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-010 Animated sticker looping

**What:** Animated and video stickers loop while visible, or play only when the user points at them, or stay still
under the system's reduced motion.

**Behavior:**

- Three modes, wherever Telement draws the sticker (chats, the Stickers tab, sheets, the editor, the suggestions):
    - loop: "Loop animated stickers" is on (the default) and the system doesn't ask for reduced motion;
    - hover: the switch is off; stickers show their first frame and play while hovered, or while focused in the
      pickers, sheets and editor;
    - still: the system asks for reduced motion (`prefers-reduced-motion: reduce`); first frame, hovered or not.
- The first frame is the still a sticker carries as its thumbnail (when that isn't the sticker itself). Without one,
  an animated image's first frame is the server's 128×128 thumbnail in the pickers and sheets, and a frame Element
  draws from the image in chats (upstream); a video sticker shows its paused first frame. Telement's own animated and
  video stickers always carry a still (TL-STK-012).
- Animated stickers don't get the "GIF" label that still GIFs get (TL-MED-010), except in reply quotes.
- Reply quotes are the exception: upstream's reply image body (`MImageReplyBody`) draws a quoted sticker and isn't
  overridden for stickers, so there it follows "Autoplay GIFs" (TL-MED-010). With that on (Telement's default) the
  sticker loops; with it off, or under reduced motion, which turns it off, the quote shows the still with Element's
  "GIF" label and plays while hovered. This looks unintended next to the rest of this entry; the owner should say
  whether ports copy it or apply the three modes to quotes too.
- Video stickers pause while off screen and resume where they were; when they stop playing (the pointer leaves in the
  hover mode) they go back to their first frame (TL-STK-013).
- Under reduced motion the switch is disabled and treated as off, with "Off while your system is set to reduce motion."
  under its label. Changes to the switch or to the system preference apply at once.
- Independent of "Autoplay GIFs", which drives GIFs, inline emoticons and, as above, quoted stickers.

**Data and interop:** `Stickers.loopAnimated` in `im.vector.web.settings` (account level), so it follows the user to
their other devices.

**Settings:** `Stickers.loopAnimated`, Settings › Stickers › Animation › "Loop animated stickers", account, default
true, disabled under reduced motion (`ReducedMotionController`).

**Desktop reference:**

- Code: [animationMode.ts](../apps/web/src/telement/media/animationMode.ts),
  [stickerAnimation.ts](../apps/web/src/telement/stickers/stickerAnimation.ts),
  [StickerImage.tsx](../packages/shared-components/src/telement/stickers/StickerImage/StickerImage.tsx),
  [MStickerBody.tsx](../apps/web/src/components/views/messages/MStickerBody.tsx),
  [MImageReplyBody.tsx](../apps/web/src/components/views/messages/MImageReplyBody.tsx) (`autoplaysAnimation`,
  `labelsAnimation`, which only MStickerBody overrides),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx),
  [StickersUserSettingsTab.tsx](../apps/web/src/telement/settings/StickersUserSettingsTab.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("In chats", pick D14 a), [GIFs](../TELEMENT.md#gifs)
  (reduced motion, D15 a), decision log 2026-11-29 and 2026-11-30.
- Unit tests: [animationMode.test.ts](../apps/web/src/telement/media/animationMode.test.ts),
  [stickerAnimation.test.ts](../apps/web/src/telement/stickers/stickerAnimation.test.ts),
  [MStickerBody.test.tsx](../apps/web/src/components/views/messages/MStickerBody.test.tsx) ("size and animation", "a
  video sticker"),
  [StickerImage.test.tsx](../packages/shared-components/src/telement/stickers/StickerImage/StickerImage.test.tsx),
  [ReducedMotionController.test.ts](../apps/web/src/settings/controllers/ReducedMotionController.test.ts),
  [MImageReplyBody.test.tsx](../apps/web/src/components/views/messages/MImageReplyBody.test.tsx) ("quotes a video
  sticker by its still, playing its video while hovered", run with "Autoplay GIFs" off).

**Mobile notes:**

- Reduced motion: Android's "Remove animations" (`Settings.Global.ANIMATOR_DURATION_SCALE` is 0), iOS's
  `UIAccessibility.isReduceMotionEnabled` with its change notification.
- There is no hover on touch screens: in the hover mode, play a sticker while it is pressed or shown large.
- Telegram's phone apps put this choice under their power saving settings (not checked for this document).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-011 Sticker pack editor

**What:** One dialog to create a pack, edit one, or review an imported one: icon, name, stickers with their emoji,
order, and Done to save.

**Behavior:**

- A 640px dialog titled "Create a pack", "Edit pack", or "Import a pack" for an imported set to review (TL-TGM-005).
  Opened from the Stickers tab's "+", its empty state, Settings › Stickers ("Create a pack", a pack the user made), the
  sheet's "Edit pack", and Room settings › Stickers (a new pack in that room, or Edit).
- Header:
    - a 64px round icon with a 24px accent pencil badge, showing the pack's icon, else its first sticker, else a sticker
      glyph; its menu ("Change the pack's icon") has "Change icon" (PNG, WebP or GIF) and "Use first sticker", which
      drops a custom icon (disabled without one, or while an icon uploads);
    - a picked icon is made still and small (TL-STK-012) and uploads at once, the last one picked winning; a failure is
      a toast with the image's reason (such as "This image can't be read"), else "Couldn't change the icon";
    - beside it a floating-label "Name" field, at most 64 characters.
- An optional note (the Stickers tab's notice style) above the grid, such as how many stickers an import left out.
- The grid, five square tiles a row, 8px apart, 12px corners:
    - first an Add tile (dashed border, accent plus and "Add"): picks PNG, WebP, GIF, WebM and TGS files, several at
      once; the whole grid takes dropped files (the Add tile lights up); disabled at 120 stickers, and files beyond 120
      are ignored;
    - then the stickers at 70% of the tile, their first emoji in a 24px badge at the corner, or a red mark and a red
      border while a sticker has none;
    - a tile uploading shows the sticker at 50% opacity under a 32px progress ring (accent on a gray track); a TGS
      file shows nothing under the ring until it is converted;
    - a failed tile shows the reason in red (such as "Unsupported file", whose tooltip gives the whole reason "Not a
      PNG, WebP, GIF, WebM or TGS file") and an × ("Remove"); failed tiles are left out of the pack.
- Tiles move by dragging (a 2px accent line marks where it lands) or with Alt+arrows (TL-FND-052); arrows alone move the
  focus, a row at a time up and down.
- Clicking a tile opens a 340px popover beside it (after it when the window has room, else before, 8px away): the
  sticker at 52px, its emoji as chips with an × each ("Remove <emoji>"), "N of 20 emoji" or "Pick up to 20 emoji this
  sticker stands for", a 36px red trash button ("Delete sticker", which removes the tile at once without asking, and
  stops its upload), and the emoji picker (no quick reactions, the user's recent emoji first, focused). Clicking an
  emoji adds it, or removes it if the sticker has it; at 20 the others are disabled. Escape or a click outside closes
  the popover (a click on another tile opens that one's).
- Files upload as soon as they are added, three at a time (TL-STK-012 says how each is prepared).
- The note under the grid (15px, polite live region), first that applies:
    - red "The pack is too large to save. Remove some stickers." over 60,000 bytes;
    - "Give every sticker an emoji to save the pack." when one has none and nothing uploads;
    - "120 of 120 stickers" when full;
    - "N stickers. The pack is nearly full, with room for only a few more." past 90% of 60,000 bytes;
    - "Add PNG, WebP, GIF, WebM or TGS files, or drop them here." when empty;
    - "Name the pack to save it." when unnamed and nothing uploads;
    - else "N of 120 stickers. Drop images or animations here, or drag a sticker to move it."
- Footer: a red "Delete pack" at the start for an existing pack, and "Done" at the end. Delete pack asks first
  (TL-STK-005) and says "<name> is no longer in your stickers."; for a room's pack the question says "This deletes the
  pack and its N stickers for everyone in this room. Stickers already sent stay in their chats." and the toast "<name>
  has been deleted.". An import under review has no Delete pack.
- Done is disabled until the pack has a name and at least one sticker, every sticker has an emoji, nothing (icon
  included) uploads, and the content fits. An existing pack emptied can't be saved; it is deleted instead.
- Done writes the pack once, as a three-way merge onto the pack as another device may have left it (TL-DAT-001): what
  the editor removed goes, emoji it changed win (a sticker whose emoji it changed comes back if another device removed
  it meanwhile), new stickers get new shortcodes, its order comes first and stickers added elsewhere meanwhile follow.
  The name and icon change only if the editor changed them. An unchanged pack closes without writing.
- The editor shows only a pack's sticker images. A mixed pack's emoticon-only images (TL-STK-021) aren't shown, count
  toward the 60,000 bytes, and are kept on Done, numbered after the stickers.
- Done's toasts: a new pack of the user's "<name> has been added to your stickers."; an import written over an older
  one "<name> has been updated."; an edit or update that wrote only one copy "Saved, but some apps won't see the
  change: you may change only one of the pack's two copies."; failures "The pack is too large to save. Remove some
  stickers.", "You can't change this room's packs" or "Couldn't save the pack". An edit, or a room's new pack, gets no
  toast of its own.
- Closing with changes (×, Escape, a click beside) asks "Discard your changes?", "Your changes to this pack haven't been
  saved." with a red "Discard". Element shows one dialog at a time, so the editor's view model outlives questions shown
  over it, keeping its changes and uploads.
- Accessibility: each tile is a button named by its emoji, with "Needs an emoji" as its description when it has none,
  marked as opening a dialog and busy while uploading; the ring is a progress bar named "Uploading" (0 to 100).

**Data and interop:** Writes the pack state event under both names (TL-DAT-001) with each sticker's emoji in
`info.dev.hloth.telement.emoji` (TL-DAT-006), its first emoji as its `body`, and its order in `fi.mau.msc4389.order`. A
new pack gets `usage:
["sticker"]`, a state key from its name plus six random characters, and shortcodes from each sticker's first emoji
(`smiley_cat`, `smiley_cat_2`). Limits: `MAX_STICKERS_PER_PACK` 120, `MAX_PACK_CONTENT_BYTES` 60,000,
`MAX_STICKER_EMOJI` 20, `NEARLY_FULL` 0.9, `IMPORT_UPLOADS_AT_ONCE` 3, icon thumbnail 128px.

**Settings:** None.

**Desktop reference:**

- Code: [StickerPackEditorDialog.tsx](../apps/web/src/telement/stickers/StickerPackEditorDialog.tsx),
  [openPackEditor.ts](../apps/web/src/telement/stickers/openPackEditor.ts),
  [packEdits.ts](../apps/web/src/telement/stickers/packEdits.ts),
  [StickerPackEditorViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackEditorViewModel.ts),
  [StickerPackEditorView.tsx](../packages/shared-components/src/telement/stickers/StickerPackEditorView/StickerPackEditorView.tsx),
  [StickerEmojiPopover.tsx](../packages/shared-components/src/telement/stickers/StickerPackEditorView/StickerEmojiPopover.tsx),
  [StickerPackEditorView.module.css](../packages/shared-components/src/telement/stickers/StickerPackEditorView/StickerPackEditorView.module.css),
  [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`stickerShortcode`, `packStateKey`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("The pack editor", "Limits", picks D3 a, D4 a, page 2
  7 a, 8 a, 9 a), decision log 2026-11-30 and 2026-12-15.
- Unit tests:
  [StickerPackEditorViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackEditorViewModel.test.ts),
  [StickerPackEditorView.test.tsx](../packages/shared-components/src/telement/stickers/StickerPackEditorView/StickerPackEditorView.test.tsx),
  [StickerPackEditorDialog.test.tsx](../apps/web/src/telement/stickers/StickerPackEditorDialog.test.tsx),
  [packEdits.test.ts](../apps/web/src/telement/stickers/packEdits.test.ts).
- Stories: Telement/Stickers/StickerPackEditorView: Default, NewPack, EmojiPopover, IconMenu, Uploading, Imported,
  NeedsEmoji, TooLarge, Full.
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts), "creates a pack, sends from the
  Stickers tab, its preview and the suggestions, and deletes it" and "imports the Telegram bot's zip from Settings,
  reviews it in the editor, and sends its video sticker".

**Mobile notes:**

- A full-screen editor fits phones better than a dialog: Android a `Scaffold` with a top app bar holding Done; iOS a
  `NavigationStack` in a sheet with Cancel and Done. Pick files with the system photo picker (`PickVisualMedia`,
  `PHPickerViewController`) plus the document picker for WebM and TGS.
- Reorder by long-press drag. Open each sticker's emoji in a bottom sheet with the emoji keyboard or picker in place of
  the popover.
- Element X has no pack creation or editing.

**Priority:** P1 (the write rules it follows, TL-DAT-001 and TL-DAT-006, are P0)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-012 Sticker files: formats, scaling and upload

**What:** How a picked file becomes a sticker: which formats are taken, how they are scaled and re-encoded, and how
they are uploaded.

**Behavior:**

- Accepted: PNG (APNG too), WebP, GIF, WebM and TGS, told apart by their first bytes, whatever type the file claims:
  PNG `89 50 4E 47`, GIF `GIF87a`/`GIF89a`, WebP `RIFF....WEBP`, WebM any EBML file (`1A 45 DF A3`, checked further in
  TL-STK-013), TGS any gzip (`1F 8B`, checked further in TL-STK-014). Anything else: "Not a PNG, WebP, GIF, WebM or TGS
  file".
- A still image is scaled, up or down, to 512px on its longest side (the spec wants stickers of at least 512×512;
  Telegram's have one side of 512) and re-encoded as WebP at quality 0.9 where the platform can (Chromium, so Desktop),
  else PNG (Safari). A WebP already at that size is kept as it is. Unreadable: "This image can't be read".
- An animated image (more than one frame, counted with the image decoder, as Chromium calls some still GIFs animated)
  is kept as it is, as browsers can't encode animations: at most 1024px on its longest side ("Too big: animated stickers
  can be 1024px at most") and 1 MB ("Too large to upload"). Its first frame is kept as a still of at most 256px.
- Imports never scale up, so a custom emoji set's 100px images stay 100px.
- Pack icons: at most 128px on the longest side, WebP (else PNG), from the first frame. The editor's icon picker takes
  PNG, WebP and GIF; an imported set's WebM or TGS icon becomes its first frame.
- Uploads: never encrypted, as pack images must show in every room; no file name; refused above the server's upload
  limit ("Too large to upload").
- `info`: the display size `w`/`h` is half the file's, at most 256px on the longest side (a 512px sticker gets 256),
  both animated flags, `mimetype`, `size`, and a thumbnail: the sticker itself when still, the uploaded first frame
  when animated.

**Data and interop:** Uploaded content types `image/webp`, `image/png`, `image/gif` and `video/webm`. A still sticker's
image `info`:

```json
{
    "w": 256,
    "h": 256,
    "mimetype": "image/webp",
    "size": 31234,
    "is_animated": false,
    "org.matrix.msc4230.is_animated": false,
    "thumbnail_url": "mxc://example.org/cat",
    "thumbnail_info": { "w": 256, "h": 256, "mimetype": "image/webp", "size": 31234 }
}
```

Constants: `STICKER_FILE_SIDE` 512, `MAX_ANIMATED_SIDE` 1024, `MAX_ANIMATED_BYTES` 1 MiB, `STILL_SIDE` 256,
`WEBP_QUALITY` 0.9, `PACK_ICON_SIDE` 128, `MAX_STICKER_DISPLAY_SIDE` 256.

**Settings:** None.

**Desktop reference:**

- Code: [prepareStickerImage.ts](../apps/web/src/telement/stickers/prepareStickerImage.ts) (`sniffStickerType`,
  `prepareStickerImage`, `preparePackIcon`), [stickerSize.ts](../apps/web/src/telement/stickers/stickerSize.ts),
  [uploadStickerImage.ts](../apps/web/src/telement/stickers/uploadStickerImage.ts),
  [stickerImageError.ts](../apps/web/src/telement/stickers/stickerImageError.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Sticker files").
- Unit and browser tests: [prepareStickerImage.test.ts](../apps/web/src/telement/stickers/prepareStickerImage.test.ts),
  [prepareStickerImage.test.browser.ts](../apps/web/src/telement/stickers/prepareStickerImage.test.browser.ts),
  [uploadStickerImage.test.ts](../apps/web/src/telement/stickers/uploadStickerImage.test.ts),
  [stickerSize.test.ts](../apps/web/src/telement/stickers/stickerSize.test.ts).

**Mobile notes:**

- Android: decode with `ImageDecoder`, where an animated file decodes to an `AnimatedImageDrawable` (which gives no
  frame count; whether a single-frame GIF counts as animated there wasn't checked), and encode with
  `Bitmap.compress(WEBP_LOSSY, 90)` (API 30+, `WEBP` before).
- iOS: decode with ImageIO (`CGImageSourceGetCount` counts frames). ImageIO isn't known to encode WebP (check
  `CGImageDestinationCopyTypeIdentifiers` on the target iOS), so send PNG as Safari does, or bundle libwebp to match
  Desktop's WebP.
- Upload with the SDK's unencrypted media upload, without a file name.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-013 Video (WebM) stickers

**What:** Telegram's video stickers (WebM, VP9, often with transparency) as stickers: added as they are, sent as
`m.sticker`, played muted and looping.

**Behavior:**

- Never converted, re-encoded or scaled.
- Refused above 512 KB (twice Telegram's 256 KB: "Too large: video stickers can be 512 KB at most"), above 512px on its
  longest side ("Too big: video stickers can be 512px at most"), longer than 3 seconds plus 0.05s of slack ("Too long:
  video stickers can be 3 seconds at most"), when its EBML header's DocType isn't `webm` (Matroska is refused), or when
  it doesn't play within 10 seconds ("This video can't be played"). A file without a duration in its header is sought
  to its end to find one.
- Its first frame is kept as a WebP still of at most 256px and uploaded as its thumbnail.
- Sent as `m.sticker` with `info.mimetype` `video/webm`, `w`/`h` as for every sticker, both animated flags, and the
  still as `thumbnail_url` and `thumbnail_info`. A video sticker flagged as still is sent as animated.
- Played in a muted, looping, inline video without controls, picture-in-picture or remote playback, hidden from
  assistive technologies (its holder names it), wherever a sticker shows (chats, reply quotes, pickers, sheets,
  editor, suggestions). It pauses while off screen (an intersection observer) and resumes where it was; when it stops
  playing (looping off and the pointer leaving), it goes back to its first frame. Without a still it shows its paused
  first frame, as the server can't make a thumbnail of a video.
- A pack's icon is never a video: a pack without one takes its first sticker's still.
- Accepted cost: Element Web shows a file tile to download, and other apps (Cinny, FluffyChat, Nheko, not checked) may
  show a broken or empty image.

**Data and interop:**

```json
{
    "body": "🎉",
    "url": "mxc://example.org/party-webm",
    "info": {
        "w": 256,
        "h": 256,
        "mimetype": "video/webm",
        "size": 201833,
        "is_animated": true,
        "org.matrix.msc4230.is_animated": true,
        "thumbnail_url": "mxc://example.org/party-still",
        "thumbnail_info": { "w": 256, "h": 256, "mimetype": "image/webp", "size": 9120 },
        "dev.hloth.telement.emoji": ["🎉"]
    }
}
```

Constants: `MAX_VIDEO_BYTES` 524,288, `MAX_VIDEO_SIDE` 512, `MAX_VIDEO_SECONDS` 3, `VIDEO_LOAD_TIMEOUT_MS` 10,000.

**Settings:** `Stickers.loopAnimated` (TL-STK-010).

**Desktop reference:**

- Code: [loadStickerVideo.ts](../apps/web/src/telement/stickers/loadStickerVideo.ts) (`ebmlDocType`, `isWebm`,
  `loadStickerVideo`), [prepareStickerImage.ts](../apps/web/src/telement/stickers/prepareStickerImage.ts)
  (`prepareVideo`),
  [StickerVideo.tsx](../packages/shared-components/src/telement/stickers/StickerImage/StickerVideo.tsx),
  [StickerImage.tsx](../packages/shared-components/src/telement/stickers/StickerImage/StickerImage.tsx),
  [stickerAnimation.ts](../apps/web/src/telement/stickers/stickerAnimation.ts) (`isVideoSticker`),
  [sendSticker.ts](../apps/web/src/telement/stickers/sendSticker.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Video stickers"), decision log 2026-12-02.
- Tests: [loadStickerVideo.test.ts](../apps/web/src/telement/stickers/loadStickerVideo.test.ts),
  [prepareStickerImage.test.browser.ts](../apps/web/src/telement/stickers/prepareStickerImage.test.browser.ts) ("keeps
  a WebM video as it is…", "takes a WebM video of 3 seconds"),
  [sendSticker.test.ts](../apps/web/src/telement/stickers/sendSticker.test.ts) ("sends a video sticker as an m.sticker
  of its WebM…"), [MStickerBody.test.tsx](../apps/web/src/components/views/messages/MStickerBody.test.tsx) ("a video
  sticker"), fixture [ball.webm](../apps/web/test/unit-tests/stickers/ball.webm).
- Stories: VideoStickers in StickerPickerView, StickerPackSheetView and StickerSuggestionsView.
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts), "imports the Telegram bot's zip
  from Settings, reviews it in the editor, and sends its video sticker".

**Mobile notes:**

- Showing these stickers is the interop part: a port that treats `m.sticker` as an image shows them broken.
- iOS: AVFoundation doesn't play WebM, so a port needs its own VP9 decoder (libvpx or FFmpeg), as Telegram for iOS has.
- Android: Media3/ExoPlayer reads WebM and MediaCodec decodes VP9, but the alpha channel is a second VP9 stream in
  `BlockAdditional`; expect to decode it with libvpx and combine it yourself, as Telegram for Android does with its own
  decoder (verify on devices).
- Element X Android renders `m.sticker`; whether either Element X app plays a `video/webm` sticker is unchecked.

**Priority:** P0 (showing them; adding WebM files in the editor is P1)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-014 Animated TGS stickers converted to video

**What:** Telegram's animated stickers (TGS, gzipped Lottie) are converted inside Telement to WebM with transparency,
then treated exactly like video stickers.

**Behavior:**

- Every input is treated as hostile (`readTgs`):
    - at most 128 KB of gzip (twice Telegram's 64 KB), unzipped in 1 KB steps and stopped past 2 MB of JSON;
    - strict UTF-8 JSON nested at most 64 levels, checked without recursion;
    - integer `w`/`h` at most 512, `fr` at most 60, at most 3 seconds plus one frame (`op - ip`);
    - layers only of types 0 (composition), 1 (solid), 3 (empty parent) and 4 (shapes); assets only compositions, so
      nothing is fetched; `fonts`, `chars`, `segments` and every expression (`x` strings) are dropped.
- Rendering: lottie-web's light canvas player (no expression engine, no `eval`) into a detached canvas, outside the
  page, at 512px on the longest side (its own size when smaller and not scaled up, as in imports), even sides.
- Encoding (WebCodecs, VP9 profile 0 level 3.1, `vp09.00.31.08`): at most 30 frames a second (half of Telegram's usual
  60), as long as the animation, 3 seconds at most. Chromium refuses `alpha: "keep"`, so the picture (alpha left out)
  and the alpha (as luma, tuned as screen content) go to two encoders, and the alpha is written as a second VP9 frame
  in each block's `BlockAdditional` (`AlphaMode` 1, `BlockAddID` 1), as libvpx and FFmpeg do.
- Key frames must match in both streams: where one encoder starts a key frame of its own (colors that switch at once),
  the animation is encoded again with those frames forced as key frames, up to 4 passes.
- Bitrates (picture/alpha, bit/s): 500k/600k, then 350k/420k, then 250k/320k, until the file is at most 256 KB; else the
  last one is kept. A smaller animation gets a share of these by its area against 512×512, at least 25%. The alpha gets
  more because fewer bits leave trails and haze in the transparent background, which show on a light chat.
- One conversion at a time, each 20 seconds at most. Failures: "This animation can't be converted"; "Too big…"/"Too
  long…" as for videos; a browser without a VP9 encoder: "This browser can't convert animated stickers".
- The WebM is written by Telement's own muxer (no unknown sizes, cues or seek head; a cluster per key frame; muxing and
  writing app "Telement").
- Rejected: MediaRecorder (real time, no duration) and the encoder's fixed-quantizer mode (4 to 7 times larger).
- The result then goes through TL-STK-013's checks (512 KB, 512px, 3s).

**Data and interop:** Input `application/x-tgsticker`; output as TL-STK-013. Constants: `CODEC` `vp09.00.31.08`,
`CONVERTED_FRAME_RATE` 30, `TARGET_VIDEO_BYTES` 256 KiB, `CONVERSION_TIMEOUT_MS` 20,000, `MAX_TGS_BYTES` 131,072,
`MAX_LOTTIE_JSON_BYTES` 2 MiB, `MAX_LOTTIE_DEPTH` 64, `MAX_LOTTIE_SIDE` 512, `MAX_LOTTIE_FRAME_RATE` 60,
`MAX_LOTTIE_SECONDS` 3, `MIN_BITRATE_SHARE` 0.25, `MAX_KEY_FRAME_PASSES` 4.

**Settings:** None.

**Desktop reference:**

- Code: [convertTgs.ts](../apps/web/src/telement/stickers/convertTgs.ts),
  [tgs.ts](../apps/web/src/telement/stickers/tgs.ts) (`ALLOWED_LAYER_TYPES`),
  [webmWriter.ts](../apps/web/src/telement/stickers/webmWriter.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Animated TGS stickers"), decision log 2026-12-02.
- Tests: [tgs.test.ts](../apps/web/src/telement/stickers/tgs.test.ts),
  [webmWriter.test.ts](../apps/web/src/telement/stickers/webmWriter.test.ts),
  [convertTgs.test.browser.ts](../apps/web/src/telement/stickers/convertTgs.test.browser.ts) ("converts an animation
  whose colors switch at once, where only the picture's encoder starts a key frame"), fixture
  [Telement_fixture.zip](../apps/web/test/unit-tests/stickers/Telement_fixture.zip) (a real TGS and WebM).

**Mobile notes:**

- Render with rlottie (what Telegram's apps use) or lottie-android / lottie-ios, keeping the same input checks.
- Encode VP9 with libvpx on both platforms: VideoToolbox has no VP9 encoder, and Android's VP9 encoders take no alpha
  plane. Port the WebM writer (about 250 lines) or share one implementation.
- A shared Rust crate (libvpx plus a Lottie renderer) could serve Desktop's Rust media helper and both phones with
  byte-for-byte the same limits.
- TELEMENT.md notes that no Matrix client renders TGS, and research.md found nothing on it in Element X. TGS only
  arrives through imports and picked files, so a port can ship without it at first and refuse TGS files with "This
  animation can't be converted".

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-015 A room's own sticker packs

**What:** Group rooms can hold their own packs, which every member sees in their Stickers tab while in the room, managed
from Room settings › Stickers.

**Behavior:**

- Group rooms only: Room settings has a "Stickers" tab after Roles & permissions; direct messages and spaces have none.
- The tab: a section "Packs in this room" whose description says who may change them ("Admins can change this room's
  packs." at 100, "Moderators can change this room's packs." at 50, else "People with power level N or more can change
  this room's packs."; the level is the lower of the two event names' levels), then either "Set who can in Roles &
  permissions. People here see these packs in their Stickers tab while they're in this room." or "Add one to use it in
  your other chats too.".
- The list (TL-SET-017's rows: 52px, 36px icons, "N stickers"):
    - whoever may send the pack event under either name gets "Create a pack for this room" at the top and "Edit" on
      every pack, empty ones included (an emoticon-only pack shows as empty, TL-STK-021), both opening the editor
      (TL-STK-011);
    - everyone else sees the packs with stickers, with "Add to my stickers" (a copy, TL-STK-005) or "Remove" once they
      have one; "This room has no sticker packs." when none;
    - clicking a pack with stickers opens its sheet.
- Members see the room's packs in their Stickers tab while they're in the room; no account data enables them. Deleting
  one deletes it for everyone in the room (the editor asks first).
- Roles & permissions has one "Change sticker packs" row, Moderator (`state_default`) by default. Changing it sets the
  level of both `m.room.image_pack` and `im.ponies.room_emotes` in one power levels change. Spaces and direct messages
  don't show the row, and the unstable name never gets a row of its own.
- The rights follow the room's power levels live, also after a gappy sync replaces the room's state.
- Packs another app put in a direct message still show in that chat's Stickers tab.

**Data and interop:** A room pack is an ordinary pack state event in the room (TL-DAT-001), created without enabling.
The permission row writes:

```json
{
    "events": {
        "m.room.image_pack": 50,
        "im.ponies.room_emotes": 50
    }
}
```

merged into the room's `m.room.power_levels`.

**Settings:** Room settings › Stickers; Roles & permissions › "Change sticker packs".

**Desktop reference:**

- Code: [RoomStickersSettingsTab.tsx](../apps/web/src/telement/settings/RoomStickersSettingsTab.tsx),
  [RoomStickerPacksViewModel.ts](../apps/web/src/viewmodels/telement/stickers/RoomStickerPacksViewModel.ts),
  [offersRoomPacks.ts](../apps/web/src/telement/stickers/offersRoomPacks.ts),
  [RolesRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/RolesRoomSettingsTab.tsx),
  [RoomSettingsDialog.tsx](../apps/web/src/components/views/dialogs/RoomSettingsDialog.tsx),
  [StickerPackListView.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("A room's own packs", picks D7 a, page 2 11 a),
  decision log 2026-11-30.
- Unit tests:
  [RoomStickerPacksViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/RoomStickerPacksViewModel.test.ts),
  [RoomStickersSettingsTab.test.tsx](../apps/web/src/telement/settings/RoomStickersSettingsTab.test.tsx),
  [RolesRoomSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/room/RolesRoomSettingsTab.test.tsx).
- Stories: Telement/Stickers/StickerPackListView: RoomPacksEditable, RoomPacksReadOnly, RoomWithoutPacks.

**Mobile notes:**

- Add a Stickers screen to the room details of group rooms, and a "Change sticker packs" row where the port sets room
  permissions, setting both event names in one power levels change.
- matrix-rust-sdk's sliding sync asks for `m.room.image_pack` but not `im.ponies.room_emotes`, so packs that Cinny,
  FluffyChat or Nheko put in a room are missing until the SDK asks for both (TL-STK-003).
- Element X iOS already lists and sends from the room's packs (#6567, #6565).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-016 Sharing sticker packs

**What:** A pack the user made can be shared: it moves into a public room of its own, and anyone who sees one of its
stickers or gets its link can preview and add it without joining that room.

**Behavior:**

- "Share pack", in the sheet's "…" menu of a pack the user made and hasn't shared, asks first: "Share <name>?", "Anyone
  who gets its link or sees a sticker sent from it can add it. The pack moves into a public room that only you can
  change, so the pack and your Matrix ID, <user ID>, become public." and "Share".
- Sharing then:
    - creates a room: preset `public_chat` (public to join, guests forbidden), visibility `private` (not in the
      directory), creation content `type: com.beeper.image_pack` and `dev.hloth.telement.shared_pack: true`, named after
      the pack, with the pack's own icon as avatar, the fixed English topic "A sticker pack shared from Telement.",
      only its creator may send (as TL-STK-004), tagged `m.lowpriority`;
    - writes the pack there under the same state key, with a new snapshot;
    - moves its entry, MSC4377 order included, in both enabled lists to the new room;
    - points the recent and favorite stickers from it at the new room;
    - deletes the old copy (`{}` under both names).
- The sheet stays open, shows the pack in its new room once it arrives, and says "<name> is shared. Copy its link from
  the … menu." The menu then has "Copy link" and "Stop sharing". Failure: "Couldn't share the pack".
- Stop sharing, without asking, makes the room invite-only and rewrites the pack without its snapshot: "<name> is no
  longer shared." ("Couldn't stop sharing the pack"). Sharing again reuses the same room (join rule back to public, new
  snapshot).
- Deleting a shared pack also makes its room invite-only and leaves it (a failure there is only logged).
- A snapshot of the pack is uploaded, unencrypted and without a file name, on sharing and on every change while shared.
- Someone else's shared pack is shown and copied from the snapshot that a sticker's MSC4459 reference or a link names,
  fetched through the user's own server, without joining its room (joining would show its members who added the pack).
  The snapshot must be at most 128 KiB (the download stops there), of version 1, and of the pack named (room ID and,
  when known, state key); each is fetched once per session. A sticker or link naming an older snapshot shows the pack
  as it was then. If the user is in the pack's room, the room's pack shows instead.
- A copy of a shared pack names the original's servers and snapshot, so stickers sent from the copy name the original
  while it is shared (checked when the user is in its room). A sticker sent from someone's pack in the sheet without
  adding it names no pack.
- A pack link opens the sheet instead of the room, from the app's URL, a message link or a permalink, and is never
  shown as a room pill.
- Other clients ignore the snapshot field and join the room as usual, where the pack is an ordinary room pack.

**Data and interop:**

- The pack part of a shared pack: `"dev.hloth.telement.snapshot": {"url": "mxc://…", "via": ["example.org"]}`
  (TL-DAT-003).
- The snapshot file (TL-DAT-004), `Content-Type: application/json`:

```json
{
    "type": "dev.hloth.telement.image_pack_snapshot",
    "version": 1,
    "room_id": "!shared:example.org",
    "state_key": "cats-x7k2qa",
    "via": ["example.org"],
    "content": { "images": {}, "pack": { "display_name": "Cats", "usage": ["sticker"] } }
}
```

- `via` comes from the room's servers, else the user's own.
- The link (TL-DAT-005), with the snapshot's `mxc://` URL encoded:

```text
https://matrix.to/#/!shared:example.org?via=example.org&dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot
```

**Settings:** None.

**Desktop reference:**

- Code: [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`createSharedPackRoom`,
  `sharePack`, `stopSharing`, `closeSharedPackRoom`, `withSnapshot`, `SHARED_PACK_ROOM_TOPIC`),
  [confirmPackSharing.ts](../apps/web/src/telement/stickers/confirmPackSharing.ts),
  [packSnapshot.ts](../apps/web/src/telement/stickers/packSnapshot.ts),
  [packLink.ts](../apps/web/src/telement/stickers/packLink.ts),
  [stickerCollections.ts](../apps/web/src/telement/stickers/stickerCollections.ts) (`moveStickerSources`),
  [sendSticker.ts](../apps/web/src/telement/stickers/sendSticker.ts) (`packReference`),
  [Permalinks.ts](../apps/web/src/utils/permalinks/Permalinks.ts),
  [MatrixChat.tsx](../apps/web/src/components/structures/MatrixChat.tsx), [pill.tsx](../apps/web/src/renderer/pill.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Sharing packs"),
  [Next version](../TELEMENT.md#next-version) (K1 a, K2 a), decision log 2026-12-13.
- Unit tests: [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("sharing"),
  [packSnapshot.test.ts](../apps/web/src/telement/stickers/packSnapshot.test.ts),
  [packLink.test.ts](../apps/web/src/telement/stickers/packLink.test.ts),
  [StickerPackSheetViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackSheetViewModel.test.ts)
  ("sharing"), [sendSticker.test.ts](../apps/web/src/telement/stickers/sendSticker.test.ts) ("of a shared pack").
- Stories: Telement/Stickers/StickerPackSheetView SharedOwnPack, SharedPack, LinkFailed.
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts), "shares a pack, which Bob adds
  from a sticker and opens from its link without joining its room".

**Mobile notes:**

- Creating the shared room needs the same SDK change as TL-STK-004 (room type and creation content).
- Upload the snapshot with the SDK's unencrypted media upload and fetch it through authenticated media on the user's
  homeserver, with the same 128 KiB cap and checks.
- Recognize matrix.to links with the snapshot parameter before treating them as room links, wherever the port opens
  matrix.to links (how Element X routes them isn't in research.md). Offer the platform share sheet
  (`Intent.ACTION_SEND`, `UIActivityViewController`) beside Copy link.
- Telegram shares a sticker set as a `t.me/addstickers/<name>` link; Telement's link is a matrix.to room link.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-017 GIF search via GIPHY

**What:** GIF search and trending GIFs from GIPHY, built for a shared, rate-limited key and for privacy.

**Behavior:**

- Always on where the build has a GIPHY key, with no setting to turn it off; a build without a key has no GIFs tab.
  GIPHY was chosen because Google shut down the public Tenor API on 2026-06-30 and Telegram's GIF search needs
  Telegram's API; Klipy was considered and dropped.
- The key is the maintainer's, in the config; users can't enter their own. It isn't secret (the config and every
  request show it) but stays out of git, so forks don't use up its quota.
- Every search sends the user's IP address and query to GIPHY. A beta key allows 100 calls an hour shared by every user
  of a build, so the tab searches only after a 450ms pause in typing or on Enter (TL-STK-018).
- Requests: plain GETs with no custom headers (a custom header triggers a CORS preflight, which GIPHY fails), cookies
  omitted, no referrer, cache `no-store`; `rating=r` always sent (everything up to R); 50 a page; the next page's
  offset is the response's offset plus its count while below `total_count`, at most 499 for trending and 4999 for
  search.
- `lang` (search only) is the app's language when GIPHY has it: en es pt id fr ar tr th vi de it ja ru ko pl nl ro hu
  sv cs hi bn da fa tl fi he ms no uk, Chinese as `zh-TW` (Hant, TW, HK, MO) or `zh-CN`; aliases nb/nn → no, fil → tl,
  iw → he, in → id.
- Caching: the first pages of Trending and of the last search stay in memory for 60 seconds, for the app's session,
  also while requests wait for a cooldown. Nothing else is kept, as GIPHY's terms forbid caching.
- Errors:
    - a 429 stops requests for 60 seconds; a 429 after a cooldown doubles it, up to 15 minutes; one during a cooldown
      doesn't count; a successful answer resets the doubling;
    - a request failing without an answer while offline is "offline"; after 5 or more requests in the last 60 seconds,
      it counts as a 429 (a 429 may come without CORS headers);
    - 401 or 403 stops every request until the app reloads (only the status is logged, as the URL holds the key);
    - GIPHY's error bodies carry their own `meta.status`, which counts as the answer's status even in a 200, so a 429,
      401 or 403 there acts as above;
    - any other error status, any other request that fails without an answer, a 200 with an empty `meta.response_id`
      (GIPHY's outage stand-in) or a body that isn't JSON is "unavailable".
- Responses: only media URLs on `https` and `giphy.com` or its subdomains are loaded, kept exactly as given; GIFs
  without a `fixed_height`, `fixed_width` or `original` rendition are dropped; GIPHY's order is kept (its terms forbid
  reordering or filtering).
- No analytics pingbacks, no `customer_id`, no GIPHY logo, though GIPHY's rules ask for "Powered By GIPHY"; GIPHY is
  named only in the empty and error states and the privacy line.

**Data and interop:**

- `GET https://api.giphy.com/v1/gifs/search?api_key=…&q=…&lang=…&limit=50&offset=0&rating=r&fields=…`
- `GET https://api.giphy.com/v1/gifs/trending?api_key=…&limit=50&offset=0&rating=r&fields=…`
- `fields` is `id,title,alt_text` and, for each rendition, `images.<name>`: `fixed_height`, `fixed_height_still`,
  `fixed_width`, `fixed_width_still`, `original`, `original_still`, `downsized_medium`, `downsized` (comma-separated,
  in that order).
- Config: `{"giphy": {"api_key": "<key>"}}` in `config.json` (`docs/config.md`, "GIF search"); Desktop release builds
  add it from `config.local.json` or `TELEMENT_GIPHY_API_KEY`, and a user's own `config.json` in the profile folder
  overrides it.
- Nothing goes to the homeserver until a GIF is sent (TL-STK-019).

**Settings:** No user setting. Config `giphy.api_key`.

**Desktop reference:**

- Code: [GiphyClient.ts](../apps/web/src/telement/gifs/GiphyClient.ts) (`API_URL`, `RATING`, `PAGE_SIZE`,
  `MAX_OFFSET`, `GIPHY_LANGUAGES`, `COOLDOWN_MS`, `BURST_REQUESTS`, `CACHE_TTL_MS`),
  [parseGiphyResponse.ts](../apps/web/src/telement/gifs/parseGiphyResponse.ts),
  [giphyConfig.ts](../apps/web/src/telement/gifs/giphyConfig.ts),
  [GiphyError.ts](../apps/web/src/telement/gifs/GiphyError.ts),
  [config.json.d.ts](../packages/shared-types/lib/config.json.d.ts), [config.md](../docs/config.md#gif-search).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Why GIPHY", "GIPHY's limits", "Requests to GIPHY", "The key"), decision
  log 2026-11-11, 2026-11-16 and 2026-11-30.
- Unit tests: [GiphyClient.test.ts](../apps/web/src/telement/gifs/GiphyClient.test.ts),
  [parseGiphyResponse.test.ts](../apps/web/src/telement/gifs/parseGiphyResponse.test.ts),
  [giphyConfig.test.ts](../apps/web/src/telement/gifs/giphyConfig.test.ts).
- Playwright: [gifs.spec.ts](../apps/web/playwright/e2e/gifs/gifs.spec.ts), "says when GIPHY has had too many
  searches".

**Mobile notes:**

- Call the plain API with OkHttp or URLSession (no cookie store, no `Referer`), not GIPHY's SDKs, which bring their own
  UI and analytics. CORS doesn't apply in an app, but keep requests free of anything naming the user.
- `docs/config.md` says GIPHY asks for a separate key on each platform: Android and iOS each need their own key,
  added at build time (Element X's `BuildTimeConfig.kt` and `Secrets.pkl` / `AppSettings.swift`) and kept out of git.
  Each key has its own 100-calls-an-hour beta quota.
- Neither Element X app has GIF search (Android issue #4125 is open). Telegram's phone apps search Telegram's own GIF
  catalog.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-018 GIFs tab

**What:** The drawer's GIFs tab: the user's GIFs, Trending and eight emoji lists, in Telegram's three-column grid, each
GIF sent with one click.

**Behavior:**

- Layout as the Stickers tab (TL-STK-002): strip, optional notice, search pill, grid; the notice and the search scroll
  away with the GIFs. Thread composers have the tab too.
- The strip: "Your GIFs" (clock glyph), only once the user has some; "Trending" (trending glyph); then eight emoji
  (24px) that each search GIPHY for an English word: 😂 laugh, 😍 love, 👍 thumbs up, 😭 cry, 🥳 party, 🔥 fire,
  🙏 thank you, 😮 wow. Emoji tabs have no tooltip; their accessible name is the word. The strip is named "GIF lists".
- Opens on Your GIFs when the user has some, else Trending; if Your GIFs empties while shown, it moves to Trending.
- Search: placeholder "Search GIFs", at most 50 characters; it replaces the list shown and searches after a 450ms
  pause, at once on Enter (which also retries a failed search), and at once for a query already loaded. Picking a tab
  clears the search and scrolls to the top.
- The grid: three equal columns (about 107px in the 340px panel) of 100px rows, 2px apart both ways, on the search's
  8px inset. Each GIF is cropped to fill its cell, square corners, gray until it loads.
- What a cell shows: GIPHY's 200px-tall rendition (`fixed_height`), or for a GIF narrower than its cell the 200px-wide
  one (`fixed_width`), as an animated WebP when GIPHY has one, else the GIF; its still from the matching `*_still`. The
  user's GIFs show from the homeserver, the still being their `thumbnail_url`, else the server's 214×200 crop.
- Each GIF is named by GIPHY's `alt_text`, else its title, else "GIF" (the user's GIFs by their body).
- Animation follows "Autoplay GIFs" (on by default in Telement, off upstream): loop; else first frames that play while
  hovered or focused; under reduced motion first frames (TL-MED-010).
- Loading: 12 gray cells (a status named "Loading…"). More loads when the grid's end comes into view: a gray row while
  it loads, "Retry" if a page fails. Lists stay loaded while the drawer is open; one first page loads at a time; closing
  the drawer stops every request. Lists that failed offline load again once the device is back online.
- States, each a compact line with an icon (GIPHY named only here):
    - "No GIFs found on GIPHY";
    - "Too many GIF searches right now. Try again in a few minutes.";
    - "You're offline." with Retry;
    - "GIPHY isn't responding." with Retry;
    - "GIF search isn't available right now." (key rejected).
- Sending: a click, Enter or Space sends at once (TL-STK-019) and closes the drawer unless docked; a failure says
  "Couldn't send the GIF.".
- Menus: GIPHY's GIFs have no menu, tooltip or browser menu (GIFs are saved from chats only). The user's GIFs have a
  menu ("GIF options") with "Remove from GIFs" (toast "GIF removed" or "Couldn't remove the GIF"), by right-click, the
  context menu key or Shift+F10 (macOS included); while it is open the grid doesn't change under it.
- Once per account, a gray line at the top: "GIFs come from GIPHY, which sees what you search for and your IP address."
  (eye icon, "Dismiss" ×).
- Accessibility: the tab is a region named "GIFs", the grid a grid of rows, each GIF a button; arrow keys and typing
  work as in the other pickers (TL-CMP-008).

**Data and interop:** GIPHY requests as TL-STK-017; the user's GIFs from `dev.hloth.telement.saved_gifs` (TL-STK-020);
`Gifs.privacyNoticeDismissed: true` in `im.vector.web.settings` once dismissed. Constants: `SEARCH_DELAY_MS` 450,
cells requested at 214×200 (2×), `MAX_QUERY_LENGTH` 50, 12 loading cells.

**Settings:** `Gifs.privacyNoticeDismissed` (account, default false, not shown); "Autoplay GIFs" (`autoplayGifs`,
Preferences, default true in Telement).

**Desktop reference:**

- Code: [GifsTab.tsx](../apps/web/src/telement/composer/GifsTab.tsx),
  [GifPickerViewModel.ts](../apps/web/src/viewmodels/telement/gifs/GifPickerViewModel.ts) (`GIF_EMOJI_SEARCHES`,
  `SEARCH_DELAY_MS`, `CELL_WIDTH`, `CELL_HEIGHT`),
  [GifPickerView.tsx](../packages/shared-components/src/telement/gifs/GifPickerView/GifPickerView.tsx),
  [GifStrip.tsx](../packages/shared-components/src/telement/gifs/GifPickerView/GifStrip.tsx),
  [GifPickerView.module.css](../packages/shared-components/src/telement/gifs/GifPickerView/GifPickerView.module.css),
  [ComposerDrawer.tsx](../apps/web/src/telement/composer/ComposerDrawer.tsx).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) (picks D1 a, D2 b, D3 d, D4 b, D8 a, D9 a, D12 a, D13 a, D14 a, D15 a,
  D16 c), decision log 2026-11-30.
- Tests: [GifPickerViewModel.test.ts](../apps/web/src/viewmodels/telement/gifs/GifPickerViewModel.test.ts),
  [GifPickerView.test.tsx](../packages/shared-components/src/telement/gifs/GifPickerView/GifPickerView.test.tsx),
  [GifsTab.test.browser.tsx](../apps/web/src/telement/composer/GifsTab.test.browser.tsx) ("lays the GIFs out in
  Telegram's three columns of 107 × 100 cells, 2px apart, on the search's 8px inset").
- Stories: Telement/GIFs/GifPickerView: Default, YourGifs, YourGifsMenu, WithoutYourGifs, PrivacyNotice, Loading,
  LoadingMore, MoreFailed, NoResults, RateLimited, Offline, Unavailable, BadKey.
- Playwright: [gifs.spec.ts](../apps/web/playwright/e2e/gifs/gifs.spec.ts), "finds GIFs on GIPHY and sends one, which
  another member sees and which joins the user's GIFs" (screenshot `drawer.png`).

**Mobile notes:**

- A `LazyVerticalGrid(GridCells.Fixed(3))` / `LazyVGrid` with 100dp/pt rows and 2dp/pt gaps. The `images.*` objects
  GIPHY returns also hold `mp4` URLs, which play more cheaply on phones (ExoPlayer, AVPlayer) than GIFs in the grid.
- Animated WebP decodes natively on Android 9+ (`ImageDecoder`) and iOS 14+ (ImageIO).
- A long press on one of the user's GIFs opens "Remove from GIFs". Telegram's phone apps open a caption field on a long
  press; Telement sends GIFs without captions.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-019 Sending a GIF

**What:** A GIF from GIPHY is downloaded and uploaded to the homeserver like any picture, so every Matrix client shows
it, without Element's upload confirmation.

**Behavior:**

- Renditions tried in order `original`, `downsized_medium`, `downsized`, skipping those GIPHY says are larger than 5 MB
  or than the server's upload limit, and each once by URL. A download must be `image/gif`, not empty, and no larger
  than the limit (by `Content-Length`, then by the file); only a larger one falls through to the next, while an error
  status, another type or an empty file stops the send. No cookies or referrer. None small enough: the GIF isn't sent.
- While it downloads, the room's (or thread's) upload bar says "Preparing GIF…" with no progress, and its × stops the
  download and sends nothing; then the bar shows the upload as usual. Telement also fixes Element's bar to drop the
  upload that ended rather than the first one listed.
- On Desktop the media helper re-encodes the GIF with gifski and sends whichever file is smaller (TL-MED-012).
- Sent as `m.image` through Element's upload path: encrypted in an encrypted room (`file`, `thumbnail_file`), with
  Element's PNG thumbnail and blurhash, plus both animated flags. The file name and body are "GIF", with no `filename`,
  so no caption.
- Where the composer would send it: replying to what the composer replies to (mentioning that sender) and clearing the
  reply; in a thread, with the thread relation and its fallback reply to the thread's latest reply, so it shows in the
  thread's upload bar; a chat not created yet gets it once it exists. The timeline scrolls to the bottom as it does for
  a message (upstream's "Jump to the bottom of the timeline when you send a message", on by default).
- Guests are asked to register instead.
- Failures: "Couldn't send the GIF." (download); an upload failure is Element's own dialog.
- The sent GIF goes first among the user's GIFs (TL-STK-020): sent unencrypted, its own upload; sent encrypted, the
  user's existing copy (matched by type, size and dimensions), else a new unencrypted upload of the same file.
- One of the user's GIFs sent again: into an unencrypted room the same `mxc://` is sent at once, without another
  upload; into an encrypted room it is downloaded from the homeserver ("Preparing GIF…") and uploaded encrypted. It
  then moves first among the user's GIFs.
- No `fi.mau.gif`.

**Data and interop:**

```json
{
    "msgtype": "m.image",
    "body": "GIF",
    "url": "mxc://example.org/gif",
    "info": {
        "mimetype": "image/gif",
        "size": 1834221,
        "w": 480,
        "h": 270,
        "org.matrix.msc4230.is_animated": true,
        "is_animated": true,
        "thumbnail_url": "mxc://example.org/gif-thumb",
        "thumbnail_info": { "w": 480, "h": 270, "mimetype": "image/png", "size": 81234 },
        "xyz.amorgan.blurhash": "LEHV6nWB2yk8pyo0adR*.7kCMdnj"
    },
    "m.mentions": {}
}
```

In an encrypted room `url` and `thumbnail_url` become `file` and `thumbnail_file`. Element uploads and includes the
thumbnail only when the GIF is over 32 KB and the thumbnail is smaller by more than 1 MiB or more than 10% (upstream's
`infoForImageFile`); otherwise `thumbnail_url`, `thumbnail_file` and `thumbnail_info` are left out, and the blurhash,
made from the thumbnail, stays. Element reads only the unstable animated flag, mautrix, gomuks and ruma only the stable
one (TL-DAT-008). `MAX_GIF_BYTES` 5 MiB.

**Settings:** "Compress images" in the upload dialog (`Media.compress`) also governs Desktop's GIF compression
(TL-CMP-015); no setting of its own.

**Desktop reference:**

- Code: [sendGif.ts](../apps/web/src/telement/gifs/sendGif.ts) (`sendGif`, `sendSavedGif`, `threadRelation`,
  `GIF_INFO`), [downloadGifFile.ts](../apps/web/src/telement/gifs/downloadGifFile.ts) (`SEND_RENDITIONS`,
  `MAX_GIF_BYTES`, `GIF_BODY`), [gifLibrary.ts](../apps/web/src/telement/gifs/gifLibrary.ts) (`keepSentGif`),
  [ContentMessages.ts](../apps/web/src/ContentMessages.ts) (`prepareUpload`, `discardPreparedUpload`),
  [RoomUpload.ts](../apps/web/src/models/RoomUpload.ts),
  [UploadBar.tsx](../apps/web/src/components/structures/UploadBar.tsx),
  [compressForSending.ts](../apps/web/src/telement/media/compressForSending.ts).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("What is sent", "Upstream files changed", picks D5 a/b, D10 a, D11 a),
  decision log 2026-11-16 and 2026-11-30.
- Unit tests: [sendGif.test.ts](../apps/web/src/telement/gifs/sendGif.test.ts),
  [downloadGifFile.test.ts](../apps/web/src/telement/gifs/downloadGifFile.test.ts),
  [gifLibrary.test.ts](../apps/web/src/telement/gifs/gifLibrary.test.ts) ("keepSentGif").
- Playwright: [gifs.spec.ts](../apps/web/playwright/e2e/gifs/gifs.spec.ts), "finds GIFs on GIPHY and sends one…" and
  "sends an encrypted copy into an encrypted room, keeping an unencrypted one in the user's GIFs".

**Mobile notes:**

- Send through Element X's send queue (`Timeline` image or attachment sending), which encrypts and shows a local echo
  with progress in place of Element Web's upload bar; show a "Preparing GIF…" state while the GIF downloads, with a way
  to cancel.
- Add the unstable animated flag through `UploadParameters.extra_content_json`, as
  `{"info": {"org.matrix.msc4230.is_animated": true}}` (objects merge recursively since matrix-rust-sdk #7136). Ruma
  has the stable `is_animated` (Matrix 1.18), but whether the SDK's upload sets it wasn't checked, so put both flags in
  the extra content.
- Make the thumbnail PNG and keep the body "GIF" with no `filename`. gifski compression is optional on phones
  (TL-MED-012).
- Telegram sends GIFs as silent MP4 animations; Telement sends `image/gif` so every Matrix client shows them.

**Priority:** P1 (the message content must match the example's keys and values, thumbnail rule included)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-020 Saved GIFs (the user's GIFs)

**What:** The user's own GIF collection, synced across devices as homeserver copies, filled by the GIFs they send and
save, and shown first in the GIFs tab.

**Behavior:**

- Newest first, at most 200; the oldest drops off, with "GIF saved in place of the oldest one" when saving from a chat.
  TELEMENT.md and `savedGifs.ts` call 200 Telegram's Premium limit and 25 its free one, but Telegram's client
  configuration defaults are 200 without Premium and 400 with it (`saved_gifs_limit_default`, `_premium`), so 200 is
  Telegram's free limit.
- A GIF in a chat is an `m.image` (not redacted, with `url` or `file`) whose animated flag says so, else whose mimetype
  is `image/gif`. Its message menu has "Save GIF" or "Remove from GIFs" first among its items (TL-TML-019), with the
  toasts "GIF saved", "GIF removed", "Couldn't save the GIF", "Couldn't remove the GIF". Clicking the GIF still opens
  the picture viewer.
- No GIPHY URL is ever stored (GIPHY's terms), so the user's GIFs show and send again without GIPHY.
- Account data isn't encrypted, so every entry is an unencrypted upload:
    - a GIF from an unencrypted chat is kept as it is (its `url` and `info`, thumbnail included);
    - a GIF from an encrypted chat is decrypted and uploaded again, unencrypted and without a file name, keeping its
      `info` without the encrypted thumbnail.
- Two entries are the same GIF when their URLs match, or their mimetype, size, width and height all match (a GIF from
  an encrypted chat has another URL than its copy, and one sent twice is uploaded twice). Adding puts the GIF first in
  place of any copy; removing removes every copy.
- GIFs sent go first (TL-STK-019). GIFs imported from Telegram record their source and are added first, in one write
  (TL-TGM-001, TL-TGM-004).
- Writes follow TL-DAT-011 (newest synced list, other keys kept, writes of the type in sequence). Entries without an
  `mxc://` URL are dropped when read.

**Data and interop:** Account data `dev.hloth.telement.saved_gifs`, about 300 bytes a GIF (about 60 KB at 200):

```json
{
    "gifs": [
        {
            "url": "mxc://example.org/gif",
            "body": "GIF",
            "info": { "mimetype": "image/gif", "size": 1834221, "w": 480, "h": 270, "is_animated": true }
        },
        {
            "url": "mxc://example.org/imported",
            "body": "GIF",
            "info": { "mimetype": "image/gif", "size": 402113, "w": 320, "h": 240 },
            "source": "telegram:5440583725812613133"
        }
    ]
}
```

`MAX_SAVED_GIFS` 200. Other clients don't read this type.

**Settings:** None.

**Desktop reference:**

- Code: [savedGifs.ts](../apps/web/src/telement/gifs/savedGifs.ts) (`SAVED_GIFS_EVENT_TYPE`, `isSameGif`,
  `addSavedGif`, `MAX_SAVED_GIFS`), [gifLibrary.ts](../apps/web/src/telement/gifs/gifLibrary.ts) (`isGifMessage`,
  `copyInfo`, `saveGifFromMessage`, `keepSentGif`),
  [toggleSavedGif.ts](../apps/web/src/telement/gifs/toggleSavedGif.ts),
  [GifMenuOption.tsx](../apps/web/src/telement/message-context-menu/GifMenuOption.tsx),
  [accountDataList.ts](../apps/web/src/telement/accountData/accountDataList.ts).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("The user's GIFs", picks D6 a, D7 a), decision log 2026-11-30 and
  2026-12-07.
- Unit tests: [savedGifs.test.ts](../apps/web/src/telement/gifs/savedGifs.test.ts),
  [gifLibrary.test.ts](../apps/web/src/telement/gifs/gifLibrary.test.ts),
  [toggleSavedGif.test.ts](../apps/web/src/telement/gifs/toggleSavedGif.test.ts),
  [GifMenuOption.test.tsx](../apps/web/src/telement/message-context-menu/GifMenuOption.test.tsx).
- Playwright: [gifs.spec.ts](../apps/web/playwright/e2e/gifs/gifs.spec.ts), "sends an encrypted copy into an encrypted
  room, keeping an unencrypted one in the user's GIFs".

**Mobile notes:**

- matrix-rust-sdk reads and writes custom account data but can't observe it live through the FFI (TL-STK-007); read it
  again after each sync.
- Saving from an encrypted chat: download the decrypted file through the SDK's media API, then upload it unencrypted.
- Telegram's phone apps keep saved GIFs too (since 2016); how they are saved there (a GIF's menu) wasn't checked.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-STK-021 Custom emoji (emoticon packs)

**What:** Telement has no custom emoji of its own: it offers no emoticon packs and sends no inline emoticons or image
reactions, but shows the custom emoji that other clients send, as upstream Element does.

**Behavior:**

- Pack images whose usage is only `emoticon` (their own usage in unstable copies, else the pack's) are never offered:
  not in the Stickers tab, the suggestions or a pack's sheet. An emoticon-only pack therefore doesn't show there or in
  Settings › Stickers (so Telement can't disable one another client enabled); a pack of both shows only its sticker
  images, and the editor keeps its emoticons when it saves (TL-STK-011).
- One exception: Room settings › Stickers lists a room's empty packs to whoever may change them (TL-STK-015), so an
  emoticon-only room pack shows there as "0 stickers" with Edit. Its editor opens empty and can't save, but its "Delete
  pack" writes `{}`, deleting the emoticons for every client in the room. A port should keep this from happening, or at
  least say what the pack holds (owner to decide).
- Every pack Telement creates, copies or imports has `usage: ["sticker"]`, and copies drop the per-image usage
  (TL-STK-005). Editing another app's pack keeps its `pack.usage` as it was.
- Inline emoticons in a message's `formatted_body` (`<img data-mx-emoticon src="mxc://…">`) render as upstream renders
  them: through the server's thumbnail at the size the tag asks (at most 800×600), animated when "Autoplay GIFs" is on.
  Telement turns that setting on by default (upstream: off), so animated emoticons move by default; with it off,
  upstream's emoticon renderer plays them while hovered.
- Image reactions (an `mxc://` URL as the reaction key) show only with upstream's Labs flag "Render custom images in
  reactions" (`feature_render_reaction_images`, off by default), unchanged. Copy image skips custom reactions
  (TL-TML-019).
- Telegram custom emoji sets: the zip import brings one in as an ordinary sticker pack, its 100px images kept at that
  size and shown at 208px in chats (TL-TGM-005); the account import lists them but doesn't import them (TL-TGM-001).
- Custom emoji are left "for a later feature" (TELEMENT.md).

**Data and interop:** `pack.usage` and `images.<shortcode>.usage` values `emoticon` and `sticker` (TL-DAT-001); inline
emoticons in `formatted_body` as MSC2545 clients such as Cinny and FluffyChat send them, for example
`<img data-mx-emoticon src="mxc://example.org/blob" alt=":blob:" title=":blob:" height="32">`.

**Settings:** "Autoplay GIFs" (`autoplayGifs`, default true in Telement) animates inline emoticons;
`feature_render_reaction_images` (Labs, default off).

**Desktop reference:**

- Code: [parseImagePack.ts](../apps/web/src/telement/stickers/parseImagePack.ts) (`isStickerImage`),
  [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`newPackContent`, `copyPack`),
  [packEdits.ts](../apps/web/src/telement/stickers/packEdits.ts) (`applyPackEdits`),
  [RoomStickerPacksViewModel.ts](../apps/web/src/viewmodels/telement/stickers/RoomStickerPacksViewModel.ts) (empty
  packs for editors),
  [Linkify.ts](../apps/web/src/Linkify.ts) (`transformTags.img`, upstream),
  [emoticon.tsx](../apps/web/src/renderer/emoticon.tsx) (upstream),
  [EventContentBodyViewModel.ts](../apps/web/src/viewmodels/message-body/EventContentBodyViewModel.ts) (upstream),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`autoplayGifs`, `feature_render_reaction_images`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Telegram import": "as Telement has no custom emoji"),
  [GIFs](../TELEMENT.md#gifs) ("Custom emoji sets are listed by the helper but not imported").
- Unit tests: [parseImagePack.test.ts](../apps/web/src/telement/stickers/parseImagePack.test.ts) ("offers an image of an
  emoticon-only pack as no sticker"),
  [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts),
  [Linkify.test.ts](../apps/web/src/Linkify.test.ts) ("requests animated thumbnails for custom emoticons when
  autoplayGifs is %s"), [emoticon.test.tsx](../apps/web/src/renderer/emoticon.test.tsx),
  [EventContentBodyViewModel.test.ts](../apps/web/src/viewmodels/message-body/EventContentBodyViewModel.test.ts).

**Mobile notes:**

- Element X iOS renders inline emoticons (PR #6503, 26.11.2) and offers the room's custom emoticons in the reaction
  picker (#6561, 26.12.0); research.md found neither in Element X Android (issue #4162 is open, and SchildiChat Next
  lists inline custom emotes among its own additions).
- Telement keeps upstream features unless they conflict with its own, so an iOS port on Element X would keep custom
  emoticons in the reaction picker while Desktop and Android have none. The owner should decide whether to keep it on
  iOS, add it to Android and Desktop, or drop it.
- Rendering other clients' inline emoticons is the part to match: without it their messages show `:blob:` text.
- Telegram's custom emoji are a Premium feature, inline in text and as reactions.

**Priority:** P1 (showing inline emoticons; sending them isn't in Telement)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
