# Navigation and chat list

This area covers the left side of Telement: the chat list panel and its order (search row, header, filters, docked
toasts, rows), the rows themselves (previews, typing, drafts, checks, times, avatars), badges and unread states for
normal and muted chats, pinned chats and sorting, the filters, the chat list search and its entry points, the header's
sync states ("Updating…", "Waiting for network…") and the room menus. The space bar beside the list is specified in
TL-ROM-008, Space info in TL-ROM-009, the Ctrl/Cmd+K search dialog in TL-ROM-013, the New message dialog in TL-ROM-014,
the Sidebar settings in TL-SET-018 and the app badge in TL-NTF-002; entries here point to them where they meet. The main
reference is Telegram for macOS's chat list, with Telegram Desktop's time format. For touch, Telegram for iOS and
Android are the references (long press, swipe actions, folder tabs, search at the top of the list). Sizes are CSS
pixels at the default 16px root font size; on mobile read them as dp or pt.

### TL-LST-001 Flat chat list without sections

**What:** One flat list of chats with message previews always on. Element's custom sections, section headers and
their settings are gone.

**Behavior:**

- The list is one virtualized list: pinned chats first, then all others, each group in the active sort (TL-LST-011,
  TL-LST-025). No headers, no collapsing, no drag and drop.
- Message previews always show. Upstream's device setting `RoomList.showMessagePreview` defaulted to off, and the sort
  menu had an "Appearance › Show message previews" checkbox; both are gone.
- Removed from upstream: custom sections (create, rename and remove dialogs, "Move to section" items), section headers
  and sticky headers, dragging rooms and sections, the "Chat moved" and "Section created" toasts, the "Introducing
  Sections" release announcement (`room_list_section`), and the Favourites and People sections. People and Low
  priority remain as filters (TL-LST-002).
- Pinning a chat or marking it low priority swaps only `m.favourite` and `m.lowpriority` (TL-LST-011). Element
  replaced any section tag; Telement never removes a custom section tag (`element.io.section.<uuid>`) that Element set
  on another device.
- Rooms that Element put in custom sections show in the flat list like any other room.

**Data and interop:**

- Never read or write the removed settings: account level `RoomList.showSections`, `RoomList.showPeopleSection`,
  `RoomList.CustomSectionData`, `RoomList.OrderedCustomSections` (keys of `im.vector.web.settings`); device level
  `RoomList.showMessagePreview`, `RoomList.SectionExpansionState`.
- Leave those keys in place. `im.vector.web.settings` is shared with Element Web (TL-DAT-013), so a write must keep
  keys the port doesn't know.
- Leave room tags named `element.io.section.<uuid>` in `m.tag` untouched, so Element Web keeps its sections.

**Settings:** None. Removed: "Show message previews", "Show sections" and the People section toggle.

**Desktop reference:**

- [RoomListStoreV3.ts](../apps/web/src/stores/room-list-v3/RoomListStoreV3.ts) (`getSortedRoomsInActiveSpace` returns
  one `rooms` array)
- [tagRoom.ts](../apps/web/src/utils/room/tagRoom.ts)
- [RoomListView.tsx](../packages/shared-components/src/room-list/RoomListView/RoomListView.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list); decision log 2026-11-11; merge log
  `v1.12.34` and `v1.12.37-rc.1` ("Stays deleted: room list sections").
- Tests: `RoomListStoreV3.test.ts`, `RoomListViewModel.test.ts`; stories "Room List/RoomListView" `SmallFlatList`,
  `LargeFlatList`.

**Mobile notes:**

- Build one flat list on the SDK's room list. Element X's list is already flat with filter chips (research §1.4).
- When pinning or marking low priority through matrix-rust-sdk (`set_is_favourite`, `set_is_low_priority`), check
  that the SDK touches only those two tags.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-002 Primary filters

**What:** Single-choice filter chips above the list: Unread, People, Rooms, Mentions, Invites and Low priority.

**Behavior:**

- Order: Unread, People, Rooms, Mentions, Invites, Low priority. At most one is active; choosing the active chip again
  turns it off. There is no Favourites filter (pinned chats always sit at the top) and no Pinned filter.
- Each filter applies within the active space (Home or a space). What matches (upstream filters, kept):
    - Unread: a room marked as unread (`m.marked_unread`), the open room, or a room with an unread count; with
      "Consider all new activity as an unread message" on, any notification or activity. Invitations and rooms with
      an unsent message match too, as Element gives them a "!" count. A muted room's gray count (TL-LST-012) doesn't
      count, but a muted room marked as unread does.
    - People: rooms listed in `m.direct`. Rooms: rooms not in `m.direct`.
    - Mentions: rooms whose notification state is a mention (server highlight count). A muted room's accent @
      (TL-LST-012) doesn't count.
    - Invites: rooms the user is invited to. Low priority: rooms tagged `m.lowpriority`.
- The active filter is kept per device and restored on launch. A stored id Telement lacks, such as Element's
  `favourite`, is ignored and no filter is active.
- Look: 28px chips (Compound `ChatFilter`), 8px apart, labels centered by their cap height, on the panel's 12px content
  edge, with 20px below the row. The selected chip is filled with the primary action color; hover and pressed fills are
  a step apart. Four chips fit at the panel's default width.
- When the chips don't fit on one line, only the first line shows and a 28px outlined chevron button (20px icon) after
  them expands the rest; it turns 180° when expanded. While collapsed, an active chip that would be hidden moves to the
  front. The chevron is named "Expand filter list" or "Collapse filter list".
- Accessibility: a horizontal listbox named "Room list filters" whose options carry `aria-selected`. The chips are one
  Tab stop, moved through with Left, Right, Home and End; the chevron is the next Tab stop. When the chip holding the
  Tab stop is hidden by collapsing, the first visible chip takes it.
- Differences from upstream: Favourites filter removed; the chevron moved after the chips; chips are 28px.

**Data and interop:**

- Device setting `RoomList.activeFilter` (local storage): `"unread"`, `"people"`, `"rooms"`, `"mentions"`,
  `"invites"`, `"low_priority"` or `null`.
- Reads `m.direct`, room tags (`m.lowpriority`) and room account data `m.marked_unread` (also the unstable
  `com.famedly.marked_unread`).

**Settings:**

- `Notifications.activityIsUnread` (device, default off), Settings › Notifications, "Consider all new activity as an
  unread message", indented under `Notifications.showbold` (device), "Show all activity in the room list (dots or
  number of unread messages)", and disabled while that is off. `Notifications.showbold` is on by default: it is stored
  inverted as the device setting `feature_hidebold` (default `false`), so its own declared default of `false` never
  applies. Both upstream.

**Desktop reference:**

- [RoomListPrimaryFilters.tsx](../packages/shared-components/src/room-list/RoomListPrimaryFilters/RoomListPrimaryFilters.tsx),
  [RoomListPrimaryFilters.module.css](../packages/shared-components/src/room-list/RoomListPrimaryFilters/RoomListPrimaryFilters.module.css),
  [useCollapseFilters.ts](../packages/shared-components/src/room-list/RoomListPrimaryFilters/useCollapseFilters.ts),
  [useVisibleFilters.ts](../packages/shared-components/src/room-list/RoomListPrimaryFilters/useVisibleFilters.ts)
- [filters/index.ts](../apps/web/src/stores/room-list-v3/skip-list/filters/index.ts) and the filter classes beside it;
  [RoomListViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListViewModel.ts) (`filterKeyToIdMap`,
  `getPersistedFilter`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list, Keyboard),
  [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Controls are 36px); decision log 2026-11-12, 2026-11-13;
  merge log `v1.12.34` (persisted filter).
- Tests: `RoomListPrimaryFilters.test.tsx` ("makes the filters one Tab stop, which the arrow keys, Home and End move
  through, as a listbox is", "puts the chevron after the filters…", "should move active filter to front when collapsed
  and wrapping"); `RoomListPanelEdge.test.tsx` ("makes the filters 28px chips on the content edge, four of them fitting
  at the default width"); `RoomListViewModel.test.ts` › Filters ("ignores a persisted filter that isn't one of the
  filters", "shows the filters in order, with none for pinned rooms"); Playwright `room-list-filter-sort.spec.ts`
  ("should filter the list (with primary filters)", "should keep the selected primary filter across a reload");
  stories "Room List/RoomListPrimaryFilters" `Default`, `PeopleSelected`, `NarrowContainer`,
  `NarrowWithActiveWrappingFilter`.

**Mobile notes:**

- Element X Android has Unread, People, Rooms, Favourites and Invites; Element X iOS is similar, with Low priority and
  Mentions behind flags that default off (research §1.4). Telement drops Favourites, adds Mentions and Low priority,
  and keeps the order above.
- Use one horizontally scrolling row of chips (Compose `FilterChip` in a `LazyRow`; SwiftUI buttons in a horizontal
  `ScrollView`). The expand chevron is a desktop answer to a narrow panel; drop it on phones.
- matrix-rust-sdk's room list has filters for favourite and low priority (research §2). Its filter kinds are also
  believed to include unread, invites and a people or group category, which research.md doesn't confirm: check them
  against the FFI in use. Compute Mentions from the room's unread mention count if the SDK has no such filter.
- Telegram's mobile apps show user-made folders as tabs at the top of the chat list (research §4); Telement's filters
  are fixed and are not folders. Keep chips unless the owner decides otherwise.
- Keep touch targets at least 48dp / 44pt around the 28px chips. Persist the active filter per device (DataStore,
  `UserDefaults`).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-003 Empty filter offers Clear filters

**What:** An empty list or empty filter shows the shared empty state centered in the list. An empty filter always
offers "Clear filters", so it is never a dead end.

**Behavior:**

- Empty list without a filter: chat icon, "No chats yet", and a description by what the user may do: "Get started by
  messaging someone or by creating a room", "Get started by messaging someone" (no room rights), "Get started by
  creating a room" (cannot start chats), or none. Outline buttons "New message" (chat icon) and "New room" (room
  icon), each only when allowed.
- Empty filter: the tile shows the filter's icon, then:
    - People: user icon, "You don’t have direct chats with anyone yet", "You can deselect filters in order to see your
      other chats".
    - Rooms: room icon, "You’re not in any room yet", with the same description.
    - Unread: mark-as-unread icon, "Congrats! You don’t have any unread messages".
    - Invites: envelope icon, "You don't have any unread invites".
    - Mentions: @ icon, "You don't have any unread mentions".
    - Low priority: arrow-down icon, "No chats yet", "Get started by messaging someone or by creating a room".
- Every empty filter has an outline (secondary, md) "Clear filters" button with a filter icon, which turns the active
  filter off. It replaces upstream's filter-specific "Show all chats" and "See all activity".
- The view is the panel size of the shared empty state (TL-FND-038): 56px icon tile, 20px semibold title, 15px
  secondary description, buttons stacked at the text width, centered both ways in the list.

**Data and interop:** None (local presentation only). String: shared `telement|room_list|clear_filters` ("Clear
filters").

**Settings:** None.

**Desktop reference:**

- [RoomListEmptyStateView.tsx](../packages/shared-components/src/room-list/RoomListView/RoomListEmptyStateView.tsx)
- [EmptyStateView](../packages/shared-components/src/telement/core/EmptyStateView)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list status, toasts and filters),
  [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Empty states); decision log 2026-11-23.
- Tests: Playwright `room-list-filter-sort.spec.ts` › Empty room list (clicks "Clear filters"); stories "Room
  List/RoomListView" `Empty`, `EmptyWithoutCreatePermission`, `EmptyPeopleFilter`, `EmptyRoomsFilter`,
  `EmptyUnreadFilter`, `EmptyInvitesFilter`, `EmptyMentionsFilter`.

**Mobile notes:**

- iOS: `ContentUnavailableView` (iOS 17+, within Element X's iOS 18 floor) with the same icon, text and button.
  Android: a centered Compose column.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-004 Chat row layout (Telegram for macOS)

**What:** Each chat is a Telegram for macOS row: a 48px avatar, the name and time on the first line, two lines of
preview under it, and the badges at the end of the preview.

**Behavior:**

- Geometry: a 72px row holding a 64px plate inset 4px on every side, so plates are 8px apart. The plate has an 8px
  radius and 6px × 8px padding. The 48px avatar sits 8px from the plate's start, top and bottom, which puts it 12px
  from the panel's edge, on the content edge of the header, search field and filters. The text starts 12px after the
  avatar.
- The name line (15px, line height 1.25) and two preview lines (13px, line height 1.25) are always reserved, 51.25px in
  all, so names line up whether or not there is a preview. Avatar and text are centered in the plate. With a larger
  font the plate grows rather than clipping.
- Name: 15px medium (500), primary text color, one line with an ellipsis and the full name as tooltip. It never turns
  bold or gray: Element's bold unread names and gray names are gone, and only the badges show what is unread.
- After the name: the user status emoji of a DM partner (MSC4426, upstream labs `feature_user_status`), then for a
  muted chat a 16px bell-off icon in the tertiary icon color, which stays visible when the name truncates.
- At the end of the name line: the time (13px, secondary) with the check of the user's own last message before it
  (TL-LST-009, TL-LST-010), at least 8px from the name. The time and the "…" button share one cell as wide as the wider
  of them, so the name doesn't move on hover.
- Preview: 13px secondary text, at most two lines with an ellipsis, breaking long links and IDs anywhere; full text as
  tooltip. The sender is in the primary text color (TL-LST-006). Who is typing (TL-LST-007) or the draft (TL-LST-008)
  takes the preview's place.
- Badges (TL-LST-013) float at the end of both preview lines, centered on the second line, 6px after the text. Both
  lines end before them, as Telegram for macOS narrows the whole preview by a badge. Without badges both lines run to
  the plate's padding, and a pinned chat shows its pin there (TL-LST-011).
- States: hover, keyboard focus and an open menu show the plate in the gray hover fill
  (`--cpd-color-bg-action-tertiary-hovered`). Pressed is a step deeper (`--cpd-color-bg-action-secondary-pressed`).
  Pressing the "…" button presses only that button. On the gray plate, "typing…" takes the accent's step for gray
  (`--tl-color-text-accent-on-gray`: #1470b5 in the light theme; dark and high contrast themes keep their accent).
  Selected: TL-LST-005.
- On hover, keyboard focus or an open menu, the time hides and the 24px "…" button takes its place (TL-LST-014); the
  badges stay.
- Keyboard focus draws a 2px ring inside the plate (offset −2px), not while one of the row's menus is open.
- Accessible name, from upstream, the first that applies: "Open room `name` with an unsent message.", "… invitation.",
  "… with 3 unread mentions." (a mention with a count; the number is the room's whole count), "… with 3 unread
  messages.", "…, voice call in progress.", "…, video call in progress.", else "Open room `name`". A muted chat's gray
  count is announced the same way. A pinned row also has the description "Pinned". Badges and the pin are hidden from
  assistive technologies.
- Right to left: the row is mirrored. While the list loads, a skeleton repeats 72px items (48px avatar, name, two
  preview lines), mirrored in right-to-left languages.
- Upstream drew 32px avatars in shorter rows, with bold unread names and no time.

**Data and interop:** None (local presentation only).

**Settings:** None. The font size setting (TL-SET-014) scales the row.

**Desktop reference:**

- [RoomListItemView.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemView.tsx),
  [RoomListItemContent.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemContent.tsx),
  [RoomListItemView.module.css](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemView.module.css)
- [RoomListItemViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts),
  [RoomListLoadingSkeleton.module.css](../packages/shared-components/src/room-list/RoomListView/RoomListLoadingSkeleton.module.css)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list rows); decision log 2026-11-13.
- Tests: `RoomListItemLayout.test.tsx` ("is a 72px row holding a 64px plate inset 4px on every side, rounded as a row",
  "puts the 48px avatar 8px from the plate's start, top and bottom, and the text 12px after it", "makes room for the
  badges on both preview lines, 6px before them, as in Telegram for macOS", "grows the plate with a larger font instead
  of clipping the text", "mirrors the row in right-to-left languages"); `RoomListItemView.test.tsx`; Playwright
  `room-list.spec.ts` ("should render the room list", with axe); stories "Room List/RoomListItemView" `Default`,
  `LongContent`, `WithLargeFont`, `WithZoom`, `WithUserStatus`, `MutedWithLongName`.

**Mobile notes:**

- Android: rows in a Compose `LazyColumn`; iOS: SwiftUI `List` rows or a `UICollectionView` list. Scale with the
  system font size (Dynamic Type, Android font scale), as the desktop plate grows with the font.
- On phones, opening a chat pushes it full screen, so the row needs pressed and focused states but no lasting
  selection (TL-LST-005). Whether phones keep the inset plate or use a full-width press highlight is a UX choice for
  the owner.
- Keep the 72 / 48 proportions in dp and pt unless the owner picks Telegram's mobile metrics; the 72 row already meets
  the 48dp / 44pt touch minimum.
- Announce the same sentence with TalkBack and VoiceOver, add "Pinned" as an accessibility value, and expose the
  row's menu actions as accessibility custom actions, since there is no hover button.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-005 Selected chat as a solid plate

**What:** The open chat is a solid plate in the selection color with everything on it in white, as in Telegram's day
themes, replacing Element's marker at the panel's edge.

**Behavior:**

- Plate colors (rest / hovered / pressed):
    - Light: #2481cc / #1470b5 / #045f9f (accent steps 900, 1000, 1100).
    - Light high contrast: #015d9c / #05538a / #034474 (the same steps of the high contrast scale).
    - Dark, and the system dark scheme: #3d6a97 / #46739f / #4f7ca7, Telegram's night selection blue.
    - Dark high contrast: #2b5784 / #33608c / #3b6994.
- Everything on the plate is white (`--tl-color-on-selection`): name, sender, typing, time, checks, preview, the
  bell, the pin, badge icons and the icons on the avatar (TL-LST-026).
- Badges are inverted: a white fill with digits or icon in the plate's color, a muted chat's counter included. The
  activity dot is white.
- The keyboard focus ring is white, 2px, drawn 4px inside the plate's edge so a band of the plate shows on both sides
  of it; it hides while one of the row's menus is open.
- The "…" button keeps white dots: transparent at rest, rgb(255 255 255 / 16%) hovered, 24% pressed or while its menu
  is open. On other rows, pressed or open is the accent's tint (`--cpd-color-bg-badge-accent`, #dceaf9 light) with
  accent dots.
- White on #2481cc is 4.1:1, an accepted exception (TL-FND-026). In forced colors the plate gets a 1px transparent
  outline, which the system draws.
- The same plate marks the selected space in the space bar (TL-ROM-008) and the selected tab of every settings dialog.

**Data and interop:** None (local presentation only).

**Settings:** None. Follows the theme (Settings › Appearance).

**Desktop reference:**

- [tokens.css](../packages/shared-components/src/telement/tokens.css) (`--tl-color-bg-selection*`,
  `--tl-color-on-selection`, `--tl-color-bg-on-selection-*`)
- [RoomListItemView.module.css](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemView.module.css)
  (`.selected`)
- [\_SpacePanel.pcss](../apps/web/res/css/structures/_SpacePanel.pcss),
  [\_TabbedView.pcss](../apps/web/res/css/structures/_TabbedView.pcss)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list rows),
  [Colors, type and components](../TELEMENT.md#colors-type-and-components) (Accent); decision log 2026-11-13,
  2026-11-18.
- Tests: `RoomListItemLayout.test.tsx` ("fills the selected plate with the accent and puts everything on it in white",
  "selects in Telegram's muted night blue with white text in the dark theme", "draws the selected plate's focus ring in
  white, as Compound's focus blue would vanish on it", "is translucent white on the selected plate, deeper pressed and
  while its menu is open"); `SpacePanel.test.browser.ts` › SpacePanel selection; `SettingsDialog.test.browser.ts`
  ("marks the selected tab with the room list's selection plate, its label and icon in white"); stories "Room
  List/RoomListItemView" `Selected`, `SelectedWithNotification`, `SelectedOwnMessageRead`.

**Mobile notes:**

- Phones have no lasting selection. Use the plate where a list and a chat show side by side: tablets and foldables
  (Compose `ListDetailPaneScaffold`, SwiftUI `NavigationSplitView`), and for the selected space or filter if the owner
  wants the same look there.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-006 Chat list preview text

**What:** Two lines of the latest message, with the sender before it in group chats, as Telegram writes it. Stickers,
round video messages and verification requests get Telegram's short names instead of their fallback text.

**Behavior:**

- The previewed event is the one Element's message preview store picks (upstream, kept): edits show the edited text
  (`m.new_content`), replies drop their quoted fallback, HTML is turned into text, and a message that couldn't be
  decrypted reads "Unable to decrypt message".
- Sender: in group chats the preview starts with "Alice:" in the primary text color, or "You:" for the user's own
  message, for `m.room.message` (except emotes), `m.sticker` and poll starts (`m.poll.start`,
  `org.matrix.msc3381.poll.start`).
- A one-to-one chat (a room in `m.direct` with exactly two joined members) shows only the text; Element's room list
  showed the sender there too. A direct chat with more joined members counts as a group.
- Emotes, calls, reactions, membership changes and other sentences keep Element's whole sentence, which already names
  who did it, for example "\* Alice waves".
- Telement's names:
    - Sticker: its first emoji and "Sticker", such as "🥶 Sticker", or "Sticker" alone without emoji; never its body,
      which widget stickers fill with long descriptions. In a group: "Alice: 😄 Sticker". The emoji come from the first
      place that has any: `info["dev.hloth.telement.emoji"]`, `info["fi.mau.bridged_sticker"].emoji`,
      `["net.maunium.telegram.sticker"].emoticons` (top level or in `info`), then the body when it is only emoji.
    - Round video message (`m.video` with `org.interferolog.circle` or `m.circle` set to `true`): "Video message"
      rather than its body, "Video message.mp4". The flag on another msgtype, or set to `false`, keeps the body.
    - Verification request (msgtype `m.key.verification.request`): "Verification request".
- Pictures, files, voice messages and GIFs keep Element's preview: their body, usually the file name ("GIF" for GIFs
  Telement sends, TL-STK-019).

**Data and interop:**

- Reads only. Example of a round video message that previews as "Video message":

    ```json
    { "msgtype": "m.video", "body": "Video message.mp4", "url": "mxc://example.org/a", "org.interferolog.circle": true }
    ```

- Example of a sticker that previews as "😺 Sticker":

    ```json
    { "body": "a waving cat", "url": "mxc://example.org/def", "info": { "dev.hloth.telement.emoji": ["😺", "👋"] } }
    ```

- Strings: `telement|room_list|you` ("You"), shared `telement|room_list|message_preview`
  (`<sender>%(senderName)s:</sender> %(message)s`), `telement|stickers|sticker` ("Sticker"),
  `telement|video_note|preview` ("Video message"), `telement|room_list|verification_request_preview`.
- Other clients see nothing different: this changes only how Telement shows their events.

**Settings:** None.

**Desktop reference:**

- [MessageEventPreview.ts](../apps/web/src/stores/message-preview/previews/MessageEventPreview.ts),
  [StickerEventPreview.ts](../apps/web/src/stores/message-preview/previews/StickerEventPreview.ts)
- [splitMessagePreview.ts](../apps/web/src/telement/room-list/splitMessagePreview.ts),
  [stickerEmoji.ts](../apps/web/src/telement/stickers/stickerEmoji.ts),
  [isVideoNote.ts](../apps/web/src/telement/video-notes/isVideoNote.ts),
  [RoomListItemViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts) (`getMessagePreviewTag`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list rows),
  [Stickers pane](../TELEMENT.md#stickers-pane) (In chats, D17 a),
  [Video messages](../TELEMENT.md#video-messages-round-video-notes) (Elsewhere); decision log 2026-11-29, 2026-12-02.
- Tests: `splitMessagePreview.test.ts`; `MessageEventPreview.test.ts` ("names a verification request instead of
  showing its fallback text", › round video notes); `StickerEventPreview.test.ts` › in Telegram's words;
  `MessagePreviewStore.test.ts`; Playwright `stickers.spec.ts` (expects "Alice: 😄 Sticker") and
  `video-notes.spec.ts` ("records a note by holding the record button…", expects "Alice: Video message"); stories
  "Room List/RoomListItemView" `OwnMessage`, `DirectMessage`, `Invitation`.

**Mobile notes:**

- Build the text from the SDK's latest event with the same rules. The sticker emoji and the circle flag are custom
  content fields, so read the raw content (research §2: `latest_json()` gives an event's full JSON on timeline items;
  check what the room list's latest event exposes).
- Telegram for iOS puts a group message's author on a line of its own above the text; Telegram for macOS and Android
  write "Name:" inline. Telement keeps the inline form on both mobile platforms.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-007 Typing shown in chat rows

**What:** While people type in a chat, its row says who, in the accent color, in place of the preview.

**Behavior:**

- Uses Element's typing sentence with at most two names: "Alice is typing…", "Alice and Bob are typing…", "Alice and 2
  others are typing…". The user and ignored users are left out. English drops upstream's space before the ellipsis.
- Accent text (`--cpd-color-text-action-accent`); the accent's step for gray on the hovered plate; white on the
  selected plate. The preview's tooltip is dropped while it shows.
- Takes precedence over the draft (TL-LST-008) and the preview, and disappears when typing stops.
- One-to-one chats also show the name ("Alice is typing…"), where Telegram writes only "typing…". The owner chose this
  on 2026-11-16 (TELEMENT.md, Open questions).
- A Telement addition (upstream's room list shows no typing) that TELEMENT.md's behavior list doesn't describe.

**Data and interop:** Reads the `m.typing` ephemeral event's `user_ids`. Sending typing notifications is upstream and
unchanged.

**Settings:** None. Upstream's "Send typing notifications" affects only what the user sends.

**Desktop reference:**

- [RoomListItemViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts) (`getTyping`, `onTyping`),
  [WhoIsTyping.ts](../apps/web/src/WhoIsTyping.ts) (`whoIsTypingString` with a limit of 2)
- TELEMENT.md: [Open questions](../TELEMENT.md#open-questions); decision log 2026-11-16; English overrides
  `timeline|typing_indicator|*` in [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json).
- Tests: `RoomListItemViewModel.test.ts` › Typing ("should show who is typing in place of the message preview, until
  they stop", "should not show the user's own typing nor typing in other rooms"); story "Room List/RoomListItemView"
  `Typing`.

**Mobile notes:**

- Subscribe to the room's typing users through matrix-rust-sdk's typing notification stream rather than the timeline.
- Telegram's mobile apps animate the typing indicator in the chat list; an animation is optional polish and must stop
  under reduced motion (TL-FND-053).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-008 Drafts shown in the chat list

**What:** A message left unsent in a chat's composer shows in its row as a red "Draft:" with the draft's text, as in
Telegram.

**Behavior:**

- Rooms other than the open one show "Draft:" in the critical text color, then the draft's text in the preview's
  place. Runs of whitespace collapse to single spaces, so the draft reads as one line wrapped into the two preview
  lines. The tooltip shows the draft.
- The open room shows its normal preview, as its draft is in its composer. Typing (TL-LST-007) outranks the draft.
- What counts: the main timeline's draft from either composer. The plain composer's parts are joined; the rich text
  composer's HTML is turned into text, or its Markdown kept in plain text mode. A draft that only holds a reply,
  thread drafts and drafts that don't parse don't count.
- The row updates when either composer saves or clears the draft, including from another browser tab.
- Drafts stay on the device; they are not synced (Telegram syncs drafts across devices; Matrix has no standard for it).

**Data and interop:**

- Local storage, written by the upstream composers: `mx_cider_state_<roomId>` holds
  `{"parts": [{"type": "plain", "text": "See you"}], "replyEventId": "$event"}`; `mx_wysiwyg_state_<roomId>` holds
  `{"content": "<p>See you</p>", "isRichText": true}`. Thread drafts append `_<threadRootId>` to the key and are
  ignored. The plain composer's key is read first.
- Nothing on the server; other clients never see these drafts.
- String: shared `telement|room_list|draft_preview` (`<label>Draft:</label> %(draft)s`).

**Settings:** None.

**Desktop reference:**

- [roomDrafts.ts](../apps/web/src/telement/room-list/roomDrafts.ts) (`getDraftPreview`, `onDraftChanged`,
  `notifyDraftChanged`), called from
  [SendMessageComposer.tsx](../apps/web/src/components/views/rooms/SendMessageComposer.tsx) and
  [MessageComposer.tsx](../apps/web/src/components/views/rooms/MessageComposer.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Drafts and read checks in the room list).
- Tests: `roomDrafts.test.ts` ("ignores a draft that only holds a reply", "ignores thread drafts and drafts that don't
  parse", "hears drafts that another tab saves"); `RoomListItemViewModel.test.ts` › Draft; `RoomListItemLayout.test.tsx`
  ("shows the draft label in red"); stories "Room List/RoomListItemView" `Draft`, `SelectedWithDraft`.

**Mobile notes:**

- Use matrix-rust-sdk's per-room composer drafts (`save_composer_draft`, `load_composer_draft`,
  `clear_composer_draft`, research §2) and keep the same rules: main timeline only, text required.
- Drafts won't move between desktop and mobile, as on desktop between devices.
- Telegram's mobile apps show the same red "Draft:".

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-009 Sent and read checks on the user's last message

**What:** When a chat's last message is the user's own, a mark before the time shows its state, as in Telegram: a
clock while sending, one check once sent, two once someone else has read it.

**Behavior:**

- Only when the previewed event (TL-LST-006) was sent by the user.
- Sending (local echo encrypting, queued or sending): Compound's clock drawn 12px in a 16px slot, gray (tertiary icon
  color).
- Sent (confirmed by the server, nobody else has read it): one 16px check in the accent.
- Read (any other member's read receipt is at or after it): two checks, 16px, in the accent.
- Nothing for someone else's message, nor for one that failed to send or was cancelled: the red unsent badge covers
  those (TL-LST-013).
- 2px before the time, centered on its line; hidden with the time when the "…" button takes its place; white on the
  selected plate.
- Updates on new read receipts and when the local echo's state changes. Members who send only private read receipts
  never turn it into two checks.

**Data and interop:** Reads `m.receipt` (public `m.read` of other members) and the local echo's send state. No writes.

**Settings:** None.

**Desktop reference:**

- [getLastMessageState.ts](../apps/web/src/telement/room-list/getLastMessageState.ts),
  [RoomListItemContent.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemContent.tsx)
  (`LastMessageStateIcon`), [DoubleCheckIcon.tsx](../packages/shared-components/src/telement/core/icons/DoubleCheckIcon.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Drafts and read checks); decision log 2026-11-16.
- Tests: `getLastMessageState.test.ts`; `RoomListItemViewModel.test.ts` › Read checks ("should turn the clock into a
  check once the server confirms the user's own last message"); `RoomListItemLayout.test.tsx` ("puts the check 2px
  before the time…", "draws the sending clock at 12px in the checks' 16px slot…"); stories "Room
  List/RoomListItemView" `OwnMessageSending`, `OwnMessageSent`, `OwnMessageRead`.

**Mobile notes:**

- Take the send state from the SDK's local echo of the latest event and the read state from the room's read receipts
  for that event.
- The same checks show in the user's own bubbles (TL-TML-007); share one icon set.
- Telegram for iOS and Android show the same clock, check and double check before the time.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-010 Chat list time format

**What:** The time of a chat's last activity at the end of its name line, in Telegram Desktop's format.

**Behavior:**

- The time is the one the recency sort uses (upstream `getLastTimestamp`): the MSC4186 bump stamp when the server
  sends one; for a room not joined, the user's membership event; otherwise the newest main-timeline event the user
  sent (not counting display name and avatar changes) or that counts as unread, else the oldest loaded event; or the
  newest thread reply (or thread root), if later. Upstream's room list showed no time.
- Format, in the user's time zone and language:
    - Today, or less than 20 hours ago: the time of day, numeric hour and two-digit minutes, in 12 or 24 hours as set
      ("14:05", "2:05 PM").
    - Otherwise, when the calendar day is less than 7 days back: the short weekday ("Tue").
    - Otherwise: the locale's short date (`dateStyle: "short"`, "12/3/26" in US English).
- Tooltip: the full date and time with seconds (short weekday, short month, day, year, hour, minutes, seconds), such
  as "Thu, Dec 17, 2026, 14:05:09".
- One timer, for the rows in view, formats the times again at the next midnight (moving to the nearest midnight across
  a daylight saving change) or earlier, when a time from yesterday reaches 20 hours. Changing the 12-hour setting or
  the time zone reformats at once.
- A row reads its time again when a live event arrives in its main timeline (not older events loaded by scrolling
  back), when its preview changes and when the timer fires.

**Data and interop:** None (local presentation only). Constant `RECENT_MS` = 20 hours.

**Settings:**

- `showTwelveHourTimestamps` (account, roams in `im.vector.web.settings`, default off), Settings › Preferences ›
  Displaying time, "Show timestamps in 12 hour format (e.g. 2:30pm)".
- `userTimezone` (device, default the system's), Settings › Preferences, "Time zone".

**Desktop reference:**

- [formatChatListTimestamp.ts](../apps/web/src/telement/room-list/formatChatListTimestamp.ts) (`getNextMidnight`,
  `getChatListTimestampExpiry`)
- [RoomListViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListViewModel.ts) (`scheduleTimestampRefresh`),
  [RoomListItemViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts) (`onTimeline`,
  `getTimestamp`), [getLastTimestamp.ts](../apps/web/src/stores/room-list-v3/skip-list/sorters/utils/getLastTimestamp.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list rows).
- Tests: `formatChatListTimestamp.test.ts` ("keeps showing the time of a message from yesterday for 20 hours, like
  Telegram Desktop", "finds midnight across a daylight saving change"); `RoomListViewModel.test.ts` › Times;
  `RoomListItemViewModel.test.ts` › Time ("should not move the time for older events loaded by scrolling back…").

**Mobile notes:**

- Format with the platform: Android `java.time` with `DateTimeFormatter.ofLocalizedDate(FormatStyle.SHORT)` and the
  12/24-hour choice; iOS `Date.FormatStyle` (`.dateTime.weekday(.abbreviated)`, `.numeric` date). Apply the account's
  `showTwelveHourTimestamps` when set, else the system's 12/24-hour choice; this is a choice for the owner.
- With native sliding sync (MSC4186, which Element X requires, research §1.2) the time is the server's bump stamp,
  which desktop also prefers when present. Schedule one refresh at the next local midnight, as desktop does.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-011 Pinned chats (Element favourites renamed)

**What:** Element's favourites are Telegram's pinned chats: they always sit at the top of the list.

**Behavior:**

- Naming: room menus say "Pin" and "Unpin" (actions with pin and unpin icons, not a checkbox); room info says "Pin to
  top"; errors read "Failed to pin room" and "Failed to unpin room". There is no Pinned or Favourites filter.
- Pinned chats come first in every sort, space and filter, ordered among themselves by the active sort (Latest
  activity, Unread first or A-Z, TL-LST-025), so a muted pinned chat sorts below the other pinned chats but above all
  unpinned ones.
- A pinned row without any badge, activity or call shows a tilted pin (16px, turned 45°, −45° in right-to-left) in a
  20px box where badges go, in the tertiary icon color; screen readers hear the description "Pinned".
- The open room when it isn't in the list (a room being previewed or one the user left) is listed just below the
  pinned chats, where upstream put it at the very top. Spaces are not listed this way, nor a joined room that the
  filter or space hides.
- Keeping the selected room still: Element keeps the open room at its index when the list reorders. Telement keeps it
  there only while that index stays within its own group (pinned or not); pinning moves it up, unpinning moves it
  down.
- Pinning and low priority replace each other: setting one removes the other. A room with a pending invitation has
  neither item in its menus.
- The store's sorted lists, which modules, the Home button's jump to the next unread room and the keyboard's
  next/previous room shortcuts use, return pinned rooms first.

**Data and interop:**

- Room tag `m.favourite` means pinned. Telement writes it without an order: `PUT
  /_matrix/client/v3/user/{userId}/rooms/{roomId}/tags/m.favourite` with body `{}`, and `DELETE …/tags/m.lowpriority`
  in the same action when present. An `order` written by other clients is ignored.
- Element and other clients see Telement's pins as favourites, and their favourites show as pinned in Telement.
- Strings: `telement|right_panel|pin_to_top`, `telement|room_list|failed_pin`, `telement|room_list|failed_unpin`,
  shared `telement|room_list|a11y|pinned`.

**Settings:** None.

**Desktop reference:**

- [isPinnedRoom.ts](../apps/web/src/telement/room-list/isPinnedRoom.ts),
  [PinnedFirstSorter.ts](../apps/web/src/telement/room-list/PinnedFirstSorter.ts),
  [RoomListStoreV3.ts](../apps/web/src/stores/room-list-v3/RoomListStoreV3.ts) (`getPreferredSorter`, `resort`)
- [RoomListViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListViewModel.ts) (`withPreviewRoom`,
  `applyStickyRoom`), [tagRoom.ts](../apps/web/src/utils/room/tagRoom.ts),
  [RoomListActions.ts](../apps/web/src/actions/RoomListActions.ts)
- [RoomListItemMoreOptionsMenu.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemMoreOptionsMenu.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Pinned chats); decision log 2026-11-11,
  2026-11-12.
- Tests: `PinnedFirstSorter.test.ts` ("sorts a muted pinned room below the other pinned rooms but above the unpinned
  rooms"); `RoomListStoreV3.test.ts` › Pinned rooms; `RoomListViewModel.test.ts` › Preview item ("shows the room below
  the pinned rooms"), › Sticky room behavior › with pinned rooms; Playwright `room-list.spec.ts` ("should pin a room to
  the top of the list"); `PinnedBanner.test.browser.ts` ("tilts its 16px pin as the room list does…"); stories "Room
  List/RoomListItemView" `Pinned`, `PinnedWithNotification`, `PinnedAndMuted`.

**Mobile notes:**

- matrix-rust-sdk: `set_is_favourite` and `set_is_low_priority`, with matching room list filters (research §2). The
  SDK's sorters are not known to put favourites first (research.md doesn't cover them); if they don't, sort pinned
  first in the client or add a sorter to the SDK.
- Telegram's mobile apps pin a chat by holding it and choosing "Pin" (research §4), and Telegram for iOS also offers
  Pin in a swipe action. Telegram lets the user reorder pinned chats by dragging; Telement doesn't, as the tag's order
  is ignored.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-012 Muted chats keep a gray unread counter

**What:** A muted chat still shows how many messages are unread, in a gray counter, with the accent @ when one of them
mentions the user, as in Telegram.

**Behavior:**

- Applies to joined rooms whose own notification setting is Mute and that have no unsent message: the mute push rule
  gives them no server count, so Telement counts in the client.
- Count: walk the loaded main timeline from the newest event back, stopping at the event of the user's read receipt
  or at the user's own last message. Skip events hidden by the user's timeline settings and events that don't count as
  unread (the user's own; membership, third-party invites, call answers and hangups, canonical alias, server ACL,
  beacons; redacted events; events Element can't render).
- Gray counter: fill `--cpd-color-icon-secondary`, digits in `--cpd-color-text-on-solid-primary`. A muted room marked
  as unread with nothing counted shows an empty gray counter circle.
- @: when any counted event would be highlighted by the user's push rules applied without the room's mute rule, the
  accent @ badge shows before the gray counter. With all notifications off (the master rule on), nothing highlights.
- Mark as read is offered while the count is above zero or the room is marked unread.
- Muted counts don't feed the Unread filter (a muted room marked as unread does match it), the Mentions filter, the
  space badges, the app badge (TL-NTF-002) or the "Unread messages" pill (TL-LST-024). Sorting still treats the room
  as muted: the gray count never lifts it (TL-LST-025).
- The row recounts on new events, redactions, receipts, room account data, decryption of the room's events and push
  rule changes. Only the loaded part of the timeline is counted, so unread history older than the sync window doesn't
  add to it.
- Screen readers hear the count: "Open room `name` with 2 unread messages." or "… with 1 unread mention.".

**Data and interop:**

- Reads `m.push_rules`. A room's mute rule, as Element writes it: an override rule with `rule_id` equal to the room ID,
  `"conditions": [{"kind": "event_match", "key": "room_id", "pattern": "!room:example.org"}]` and `"actions":
  ["dont_notify"]`; an empty `actions` array means the same.
- Reads `m.receipt` and the timeline. No writes.

**Settings:** None of its own. The room's level comes from the Notifications submenu (TL-LST-014) or Settings ›
Notifications (TL-SET-011, TL-SET-012).

**Desktop reference:**

- [countUnreadMessages.ts](../apps/web/src/telement/room-list/countUnreadMessages.ts) (`getUnreadMessages`,
  `countUnreadMessages`, `createUnmutedPushProcessor`)
- [RoomListItemViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts) (`generateItemSync`),
  [Unread.ts](../apps/web/src/Unread.ts) (`eventTriggersUnreadCount`), [RoomNotifs.ts](../apps/web/src/RoomNotifs.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Muted chats); decision log 2026-11-12.
- Tests: `countUnreadMessages.test.ts` ("finds a mention that the room's mute rule silences", "finds no mentions when
  the user has turned off all notifications"); `RoomListItemViewModel.test.ts` › Muted rooms;
  `NotificationDecoration.test.tsx` ("should keep the @ in the accent color and the counter gray in a muted room");
  Playwright `room-list.spec.ts` ("should render a grey unread count for a muted room"); stories "Room
  List/RoomListItemView" `Muted`, `MutedWithNotification`.

**Mobile notes:**

- matrix-rust-sdk computes unread message and mention counts in the client from read receipts; check whether they
  include muted rooms and match the rules above before using them. Otherwise count from the timeline as desktop does.
- To find the @, evaluate the user's push rules without the room's mute rule (Ruma's push rule evaluation can do this
  on a copy of the ruleset).
- Telegram for iOS and Android draw a muted chat's counter gray too.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-013 Unread badges and counters

**What:** Telegram's badges at the end of a row's preview: an accent counter, an accent @ for mentions, gray for muted
chats and red only for messages that failed to send.

**Behavior:**

- What a row can show, in this order: a red error icon for an unsent message (20px, critical); a voice or video call
  icon (20px, accent) while a call in the room has participants; an envelope (20px, accent) for an invitation; the @
  badge for a mention; the counter for notifications, also next to the @ when the mention has a count; the activity
  dot (Compound's 8px gray dot, `--cpd-color-icon-secondary`, in a 20px box) for unread messages that don't notify.
  The dot shows unless the user turns off "Show all activity in the room list" (upstream, on by default).
- Counter: 20px tall at the default font size and growing with it (1.25rem). Digits are 11px semibold, trimmed to their
  cap height and padded by a whole number of pixels on every side (6px by default), so one digit makes a circle and
  more make a pill with even ends. White digits on the accent fill: #2481cc light, #015d9c light high contrast, #0183d3
  dark, #015d97 dark high contrast.
- @: a badge of the counter's size, shape and color around a 14px @ icon, padded 3px.
- Muted chats: gray counter (TL-LST-012).
- Red is only for messages that failed to send; Element's red mention badge is gone.
- Badges float at the end of both preview lines, centered on the second, 6px after the text (TL-LST-004). On the
  selected plate they are inverted (TL-LST-005).
- Everywhere else counters look the same: the jump to bottom count (TL-TML-024), the unread mentions button
  (TL-TML-025), and Element's other notification badges (space bar, threads). Their dots are 8px: in the accent for
  unread messages and mentions, in the primary icon color (`--cpd-color-icon-primary`) for activity only. An unsent
  message's badge stays red.
- The space bar's badges stay 20px with 11px digits at every font size, since its tiles don't grow, and keep their
  whole 2px ring in the panel's color (TL-ROM-008).
- In forced colors the badges keep their shape with a transparent outline that the system draws.

**Data and interop:** None (local presentation only). Counts come from the server's unread notification counts and
Element's notification state (upstream), apart from muted chats.

**Settings:** `Notifications.showbold` (device; upstream), Settings › Notifications, "Show all activity in the room list
(dots or number of unread messages)". On by default: it is stored inverted as `feature_hidebold` (default `false`).
Turning it off hides the activity dots, here and on Element's other badges.

**Desktop reference:**

- [NotificationDecoration.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/NotificationDecoration.tsx),
  [NotificationDecoration.module.css](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/NotificationDecoration.module.css)
- [NotificationBadgeView.module.css](../packages/shared-components/src/notifications/NotificationBadgeView/NotificationBadgeView.module.css),
  [tokens.css](../packages/shared-components/src/telement/tokens.css) (`--tl-counter-inset`)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) (Color roles),
  [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Space panel); decision log 2026-11-13, 2026-11-21,
  2026-11-24.
- Tests: `NotificationDecoration.test.tsx` ("should show the @ as a badge of the counter's size and shape, like
  Telegram", "should show only the @ badge for a mention without a count, not an empty counter after it");
  `RoomListItemLayout.test.tsx` ("keeps the badges on the plate's bottom line with a larger font", "makes a longer
  count a pill padded evenly on every side…"); `SpacePanel.test.browser.ts` › SpacePanel badges and create button;
  Playwright `room-list.spec.ts` › Notification decoration; stories "Room List/NotificationDecoration" (all) and "Room
  List/RoomListItemView" `WithNotification`, `WithMention`, `WithVoiceCall`, `WithVideoCall`, `UnsentMessage`.

**Mobile notes:**

- Compose `Badge` and SwiftUI views styled to these specs. Scale the counter with the font size in the list, not in
  the space or folder switcher.
- Telegram for iOS and Android use the same accent counter, gray muted counter and @ badge.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-014 Room row menus and Notifications submenu

**What:** One room menu, opened from the row's "…" button or by right-clicking the row, holding the read state, pin,
low priority, notification level, invite, link and leave actions.

**Behavior:**

- Hovering a row (or focusing it from the keyboard) shows only the "…" button: 24px with a 20px icon, named and
  tooltipped "More options", in the time's place, as far from the plate's end as from its top. Element's hover bell
  button is gone.
- Both menus show, in order:
    - "Mark as read" (Compound's `mark-as-read`, an open envelope) when the room has anything unread, a muted chat's
      count included; or "Mark as unread" (`mark-as-unread`, an envelope with a dot) otherwise (not for rooms the
      user left).
    - "Pin" or "Unpin" (TL-LST-011) and the "Low priority" switch (arrow-down icon), both hidden for invitations.
    - "Notifications" (bell icon, bell-off when muted) with a chevron, opening a submenu; hidden for guests and rooms
      the user left.
    - A separator.
    - "Invite" (user-add icon) when the user may invite and the room isn't a DM; "Copy link" (link icon) when the room
      isn't a DM; then a separator, only when one of these shows.
    - "Leave room" in red (leave icon); for a room the user already left, it forgets it.
- Submenu: "Match default settings", "All messages", "Mentions and keywords", "Mute room". The current one has a
  trailing 16px check in the text color; there are no radios. Right arrow or Enter opens it; Left arrow or Escape
  closes only the submenu and returns focus to "Notifications".
- Geometry is the shared menu spec (TL-FND-035): 32px rows, 16px icons, labels 10px after the icon, 4px inset,
  12px corners, at least 146px wide, separators spanning the menu 2px from the rows. The "…" menu opens aligned to the
  button's start.
- While pressed or while its menu is open, the "…" button is filled with the accent's tint and its dots take the
  accent; on the selected plate it uses translucent white (TL-LST-005).
- Choosing an item doesn't open the room under the menu. The search dialog's rooms use the same menu (TL-ROM-013).
- A room the user knocked on, or whose knock was denied, has no "…" button (upstream), and neither does any room when
  a module hides the room options menu (`UIComponent.RoomOptionsMenu`). The right-click menu still opens on them.

**Data and interop:**

- Mark as unread writes room account data `m.marked_unread` `{"unread": true}` (MSC2867; also reads
  `com.famedly.marked_unread`). Mark as read clears it (`{"unread": false}` when it was set) and sends an unthreaded
  read receipt on the last live event: `m.read`, or `m.read.private` when the user turned off sending read receipts
  (`sendReadReceipts`). It also zeroes the room's and its threads' local notification counts at once.
- Notification levels write push rules in `global`, as Element does. Every level but Mute first deletes the room's
  mute override:
    - Match default settings: delete the room rule (kind `room`, `rule_id` the room ID).
    - All messages: room rule `{"actions": ["notify", {"set_tweak": "sound", "value": "default"}]}`.
    - Mentions and keywords: room rule `{"actions": ["dont_notify"]}`.
    - Mute room: delete the room rule; add the override shown in TL-LST-012.
- Reading the level back: an enabled override that mutes the room means Mute; else no enabled room rule means Match
  default settings, a room rule with `dont_notify` (or no actions) means Mentions and keywords, and one with a sound
  tweak means All messages. Any other room rule shows as Match default settings.
- Pin and Low priority write room tags (TL-LST-011). Invite opens the invite dialog; Copy link copies the room's
  permalink; Leave room opens the leave dialog (TL-ROM-017).
- String: shared `telement|room_list|more_options|notifications` ("Notifications").

**Settings:** None. The same levels appear in Settings › Notifications › Rooms with their own setting (TL-SET-012).

**Desktop reference:**

- [RoomListItemMoreOptionsMenu.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemMoreOptionsMenu.tsx),
  [RoomListItemNotificationMenu.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemNotificationMenu.tsx),
  [RoomListItemContextMenu.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemContextMenu.tsx),
  [RoomListItemHoverMenu.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemHoverMenu.tsx)
- [RoomListItemViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListItemViewModel.ts) (actions),
  [notifications.ts](../apps/web/src/utils/notifications.ts), [RoomNotifs.ts](../apps/web/src/RoomNotifs.ts)
- Deleted upstream: `RoomNotificationContextMenu.tsx`, `RoomGeneralContextMenu.tsx`.
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room menus); decision log 2026-11-12, 2026-11-21.
- Tests: `RoomListItemMoreOptionsMenu.test.tsx`, `RoomListItemNotificationMenu.test.tsx`,
  `RoomListItemMenuInsets.test.tsx` ("ends the Low priority toggle and the Notifications chevron 16px from the menu's
  edge"); `RoomListItemLayout.test.tsx` ("shows the 24px more options button in the time's place on hover without
  moving the name"); Playwright `room-list.spec.ts` ("should open the more options menu", "should open the
  notification options menu", "should offer the notification options in the context menu", "should navigate to the
  notification options", "should reveal the options menu when a room is focused with the keyboard"); stories "Room
  List/RoomListItemView" `WithHoverMenu`, `WithoutHoverMenu`.

**Mobile notes:**

- Long press opens the same actions in the same order: iOS `.contextMenu` (Telegram for iOS shows a preview of the chat
  above its menu), Android a dropdown or bottom sheet. Telegram for Android instead selects the chat on long press and
  shows actions in the toolbar; pick one with the owner.
- The Notifications submenu becomes a nested menu (iOS `Menu` inside the context menu) or a second sheet, with a check
  on the current level.
- Swipe actions are Telegram's addition on mobile: "Swipe a chat to archive it", and Telegram for Android lets the user
  choose the swipe among Pin, Read, Archive, Mute, Delete and Change Folder (research §4). Telement has no archive;
  sensible swipes are Mark as read or unread, Pin, and Mute. Confirm with the owner.
- matrix-rust-sdk has `set_unread_flag` and `mark_as_read` (research §2) and notification settings for room levels;
  check that they write the same tags, `m.marked_unread` and push rules as above.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-015 Connection status in the chat list title

**What:** While the chat list may be out of date, the header says "Updating…" or "Waiting for network…" in place of its
title, as Telegram does.

**Behavior:**

- Sync states to status: `Prepared` (rooms from the last session's cache before the first sync finishes),
  `Reconnecting` (checking whether the server is reachable after a failed sync) and `Catchup` (catching up once it is)
  show "Updating…"; `Error` (syncs keep failing) shows "Waiting for network…". Any other state shows the title.
- A 16px spinner (hidden from assistive technologies) and the label in 15px regular secondary text, truncated with an
  ellipsis, on the title's line and content edge; the space menu's chevron and the header's buttons don't move. The
  status has `role="status"`. The title stays in the page, visually hidden, for screen readers.
- Upstream's spinner under the timeline while sync implied forward pagination, which made the timeline jump, is
  removed.

**Data and interop:** None (local presentation only). Strings: shared `telement|room_list|sync_status|updating`
("Updating…") and `…|waiting_for_network` ("Waiting for network…").

**Settings:** None.

**Desktop reference:**

- [getRoomListSyncStatus.ts](../apps/web/src/telement/room-list/getRoomListSyncStatus.ts),
  [RoomListHeaderViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListHeaderViewModel.ts) (`onSync`)
- [RoomListSyncStatusView.tsx](../packages/shared-components/src/telement/room-list/RoomListSyncStatusView/RoomListSyncStatusView.tsx),
  [RoomListHeaderView.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/RoomListHeaderView.tsx)
- [TimelinePanel.tsx](../apps/web/src/components/structures/TimelinePanel.tsx) (removed `syncImpliesForwardPaginating`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list status, toasts and filters); decision
  log 2026-11-23.
- Tests: `RoomListHeaderViewModel.test.ts`, `RoomListHeaderView.test.tsx`; `RoomListPanelEdge.test.tsx` ("puts the
  sync status in the title's place on the content edge, the header and its buttons unmoved"); stories "Room
  List/RoomListHeaderView" `Updating`, `WaitingForNetwork`.

**Mobile notes:**

- Map matrix-rust-sdk's sync service and room list service states: setting up, recovering or catching up give
  "Updating…"; offline or error give "Waiting for network…". Check the state names in the FFI in use.
- Put the status in the navigation bar's title (Compose `TopAppBar`, SwiftUI `navigationTitle` with a custom
  principal item). Telegram for iOS and Android show it there too, and also have a "Connecting…" state, which Telement
  folds into "Updating…".

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-016 Toasts dock inside the chat list

**What:** Element's toasts (incoming calls, verification and backup prompts, updates) sit flat between the filters and
the first chat, like Telegram's chat list suggestions, instead of floating over the search field.

**Behavior:**

- The toast stack renders inside the chat list panel, under the filters and above the first row. It floats over the
  app as before only beside a module's full-screen view, where the chat list isn't shown.
- Docked: on the list's 12px content edge, 12px corners, no shadow, padded 12px × 16px (border included) like a
  settings card. The description's 272px width limit is lifted so its text spans the card. A toast stacked behind is
  outlined rather than raised.
- At the narrowest panel width the action button wraps under the other button. An incoming call toast's Decline and
  Join share the width equally (each grows from 131px) and Join wraps under Decline when both don't fit.
- Where toasts still float, the toast shown stacked behind another rounds to 12px like the toast itself (upstream:
  24px).
- While the room list panel is collapsed (0px wide and inert), the docked toasts are hidden with it, an incoming
  call's included; nothing floats them instead. Read from the code, not tried; confirm with the owner whether a port
  needs a fallback where its list can be hidden.
- Upstream's own "Unread messages" pill, which appears at the bottom of the list when a notifying chat is scrolled out
  of view and scrolls to it, is kept (TL-LST-024).

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [\_ToastContainer.pcss](../apps/web/res/css/structures/_ToastContainer.pcss),
  [\_IncomingCallToast.pcss](../apps/web/res/css/views/toasts/_IncomingCallToast.pcss),
  [GenericToast.module.css](../packages/shared-components/src/core/toast/GenericToast.module.css)
- [RoomListView.tsx (app)](../apps/web/src/components/views/rooms/RoomListPanel/RoomListView.tsx),
  [RoomListView.tsx (shared)](../packages/shared-components/src/room-list/RoomListView/RoomListView.tsx) (`toasts`),
  [LoggedInView.tsx](../apps/web/src/components/structures/LoggedInView.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list status, toasts and filters); decision
  log 2026-11-23.
- Tests: `ToastContainer.test.browser.ts` › A toast docked in the room list ("lies flat in the list, rounded like a
  card, with no shadow", "keeps its buttons inside it in the room list at its narrowest…", "floats over the app as
  before where there is no room list"), › An incoming call toast; `AppControls.test.browser.ts` ("makes the incoming
  call toast's buttons 36px pills with Compound's md padding").

**Mobile notes:**

- Show prompts such as verification and backup as a card at the top of the chat list (a header item in the
  `LazyColumn` or `List`). Telegram's mobile apps show their suggestions there too.
- Incoming calls on phones belong to the system call screen (CallKit on iOS, the Android telecom framework) with the
  in-list card as a fallback; desktop update toasts have no mobile counterpart (TL-NTF-006).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-017 Chats open on pointer down

**What:** A chat or a space opens as the mouse button goes down, as in Telegram, so switching feels instant.

**Behavior:**

- A plain press of the primary mouse button on the row or space button opens it, and the click that follows is
  skipped. The press shows as the selection.
- Opening on click as before: other buttons, presses with modifier keys, touch and pen (so a swipe scrolls), and the
  keyboard (a click with no press before it).
- Buttons inside the row act on click: the "…" button, badges and a space's collapse toggle. Space panel buttons with
  an action of their own, such as the "+" that creates a space, keep acting on click.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [useOpenOnPress.ts](../packages/shared-components/src/telement/core/useOpenOnPress.ts),
  [RoomListItemView.tsx](../packages/shared-components/src/room-list/VirtualizedRoomListView/RoomListItemWrapper/RoomListItemView/RoomListItemView.tsx),
  [SpaceTreeLevel.tsx](../apps/web/src/components/views/spaces/SpaceTreeLevel.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Opening chats); decision log 2026-11-23.
- Tests: `RoomListItemView.test.tsx` ("should open the room as the primary mouse button goes down, and not again when
  it is released", "should not open the room when its more options button is pressed", "should open the room from the
  keyboard after a press elsewhere"); `SpaceTreeLevel.test.tsx` ("activates the space as the primary mouse button goes
  down, and not again on the click", "leaves a press on the space's badge to the badge"); Playwright
  `room-list.spec.ts` ("should open the room when it is clicked").

**Mobile notes:**

- Tap opens, on release, so a touch that starts a scroll doesn't open the chat. With a mouse or trackpad on iPad and
  Android tablets, opening on press can follow desktop.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-LST-018 Chat list header: New message, sort and compose

**What:** The header above the filters: the title with the space menu, a sort menu, and a compose menu whose first
item is Telegram's "New message".

**Behavior:**

- Header row: at least 60px tall, 12px side padding, content bottom-aligned 12px above the filters. The title is the
  space's name or the meta space's ("Home", or "All chats" when Show all rooms in Home is on; "Other rooms";
  "Conferences" for video rooms), one line with an ellipsis.
- In a space, a chevron after the title, "Open space menu", lists Space home, Space info (TL-ROM-009), Invite (when
  allowed), Preferences and Space settings (when allowed).
- At the end: "Room options" ("…") opens the sort menu; compose ("New") opens New message (chat icon), New room and New
  video room, each when allowed. When only starting chats is allowed, compose is one button with the tooltip "New
  message". Both are 36px buttons with 24px icons, transparent until hovered.
- Sort menu: a 32px title row "Sort", then "Latest activity", "Unread first" and "A-Z" with a trailing check on the
  current one; no radios (TL-LST-025). Upstream's "Appearance › Show message previews" is gone.
- Sort and compose menus open aligned to their button's end. While a menu is open its button's glyph turns accent,
  without a fill of its own.
- Starting a chat is called "New message" everywhere: the compose item, the empty list's button and the title of the
  dialog it opens (TL-ROM-014).
- The search row above the header holds the search field (TL-LST-019), then Dial pad (only when the server supports
  phone calls) and Explore rooms (only in Home), plain 36px icon buttons with 24px icons.

**Data and interop:** None (local presentation only). English overrides in `overrides.en.json`: `action|start_chat`
"Start chat" → "New message", `common|all_chats` "All Chats" → "All chats", `room_list|room_options` "Room Options" →
"Room options", `room_list|room|more_options` "More Options" → "More options".

**Settings:** `RoomList.preferredSorting` (TL-LST-025).

**Desktop reference:**

- [RoomListHeaderView.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/RoomListHeaderView.tsx),
  [RoomListHeaderView.module.css](../packages/shared-components/src/room-list/RoomListHeaderView/RoomListHeaderView.module.css),
  [OptionMenuView.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/menu/OptionMenuView.tsx),
  [ComposeMenuView.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/menu/ComposeMenuView.tsx),
  [SpaceMenuView.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/menu/SpaceMenuView.tsx)
- [RoomListSearchView.tsx](../packages/shared-components/src/room-list/RoomListSearchView/RoomListSearchView.tsx),
  [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (English text); decision log 2026-11-19.
- Tests: `OptionMenuView.test.tsx`, `ComposeMenuView.test.tsx`, `SpaceMenuView.test.tsx`; `RoomListPanelEdge.test.tsx`
  ("puts the header's title and its 36px buttons on the content edge"); Playwright `room-list-header.spec.ts` ("should
  render the header section", which opens "New message"); stories "Room List/RoomListHeaderView" `Default`,
  `NoSpaceMenu`, `LongTitle`, `NoComposeMenu`; "Room List/RoomListSearchView" `WithDialPad`, `AllButtons`.

**Mobile notes:**

- The header becomes the app bar: the title (or the sync status, TL-LST-015), the sort menu, and compose. Telegram for
  iOS puts compose at the top end of the bar; Telegram for Android uses a floating pencil button. Either works; the
  first item stays "New message".
- Dial pad and Explore rooms can move into the compose menu on phones; confirm with the owner.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-019 Chat list search: field and entry points

**What:** The chat list's search is a real field, as in Telegram, whose results cover the chat list while it is in use.
Upstream's field was a button that opened the search dialog.

**Behavior:**

- Telegram's search pill (TL-FND-040), placeholder and accessible name "Search (⇧⌘F)" on macOS, "Search
  (Ctrl+Shift+F)" elsewhere. It is a combobox controlling the results, with `aria-expanded`, `aria-controls`,
  `aria-activedescendant` and `aria-autocomplete="list"`, in a row that is a search landmark (`role="search"`).
- Opens the results: a click on the field; Ctrl/Cmd+Shift+F; Desktop's Edit › Search All Chats (TL-NTF-003);
  Ctrl/Cmd+F when no room is open; a character typed while the chat list has focus (TL-LST-021); typing in the field;
  an arrow key in it. Focus alone, such as from landmark navigation, doesn't open them.
- Keys in the field: Up and Down move through the results (the first press picks the first or last); Enter opens the
  active result, which is the first one until the arrows pick another (before anything is typed, Enter waits for the
  arrows). Escape clears the text; Escape in an empty field closes the search and leaves the field.
- Losing focus with an empty field (or only spaces) closes the search; with text, the results stay.
- Clicking a result doesn't take focus from the field, so typing goes on.
- Opening a chat, person or public room closes the search, and the list behind scrolls to the opened chat. Opening a
  message opens its chat at the message and leaves the results open for the next one.
- Ctrl/Cmd+K still opens Element's search dialog (TL-ROM-013), as Telegram's Cmd+K opens its quick switcher.
- The room's own message search (Ctrl/Cmd+F in a room) is separate and searches only that room (TL-TML-028).

**Data and interop:**

- Dispatcher action `telement_focus_chat_list_search` with an optional `initialText`. Desktop IPC `search_all_chats`
  (TL-NTF-003). Key binding `KeyBinding.telementSearchAllChats` (TL-FND-049).
- String: shared `telement|room_list|search_with_shortcut` ("Search (%(shortcut)s)").

**Settings:** None. Settings › Keyboard lists "Search all chats".

**Desktop reference:**

- [RoomListSearchView.tsx](../packages/shared-components/src/room-list/RoomListSearchView/RoomListSearchView.tsx),
  [RoomListSearchViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListSearchViewModel.ts),
  [ChatListSearchViewModel.ts](../apps/web/src/viewmodels/telement/room-list/ChatListSearchViewModel.ts) (`onKey`,
  `onBlur`, `select`)
- [RoomListPanel.tsx](../apps/web/src/components/views/rooms/RoomListPanel/RoomListPanel.tsx),
  [LoggedInView.tsx](../apps/web/src/components/structures/LoggedInView.tsx) (`SearchInRoom`, `SearchAllChats`),
  [FocusChatListSearchPayload.ts](../apps/web/src/dispatcher/payloads/FocusChatListSearchPayload.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Chat list search),
  [Next version](../TELEMENT.md#next-version) (S1 a, S2 a); decision log 2026-12-11, 2026-12-12.
- Tests: `RoomListSearchView.test.tsx`, `RoomListSearchViewModel.test.ts`; `ChatListSearchViewModel.test.ts` ("moves
  through the results with the arrow keys, opens one with Enter, and clears, then closes, with Escape", "asks for the
  field's focus when ⇧⌘F asks for the search…"); Playwright `room-list-search.spec.ts` ("takes the focus from ⇧⌘F, and
  the characters typed on the chat list", "should scroll a room picked from the search into view"); stories "Room
  List/RoomListSearchView" `Default`, `Searching`.

**Mobile notes:**

- A search field at the top of the chat list (SwiftUI `.searchable`, Compose Material 3 `SearchBar`). Telegram for iOS
  keeps it under the title, revealed by pulling the list down; Telegram for Android opens it from a magnifier in the
  toolbar.
- Register Cmd/Ctrl+Shift+F (and Cmd/Ctrl+F with no chat open) for hardware keyboards (`UIKeyCommand` or SwiftUI
  `.keyboardShortcut`, Android `onKeyEvent`).
- On touch, the keyboard's Search key opens the first result, and Back or Cancel closes the search.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-020 Chat list search: results and sources

**What:** Telegram's search results in the chat list's place: recent chats and searches before typing, then the
user's chats, people and public rooms from the server, and messages of all chats.

**Behavior:**

- The results cover the header, filters, toasts and list (the search row stays); the list behind is inert and hidden
  from assistive technologies and keeps its scroll position. The results region is named "Search results"; each
  section is a listbox named by its heading.
- Before anything is typed:
    - A sideways strip of the 8 chats opened most recently (52px avatars in 68px cells, names in 11px, no scrollbar),
      named "Recent chats".
    - "Recent": up to 10 chats picked from earlier searches, newest first, with a "Clear" text button in the accent.
    - With neither: the hint "Search your chats, people and messages.".
- With a query:
    - "Chats" at once: the user's joined or invited rooms and DMs whose normalized name contains the query (lower
      case, accents, hidden characters, spaces and punctuation removed), whose address contains it, or, for a DM, whose
      other member's name or Matrix ID contains it; latest activity first. Subtitle: the DM partner's Matrix ID, or
      "N members".
    - "Global search", after a pause: people from the server's user directory and public rooms from the user's own
      server's directory, 20 of each asked for, people first, 5 shown until "Show more" (an accent text button at the
      end of the heading). It leaves out the user, people the user has a DM with that the user is in or invited to (by
      `m.direct`, so a DM the user left doesn't count), and rooms the user is in or invited to. People show their
      Matrix ID; rooms "N members". A spinner shows while it loads. A failed directory search shows nothing for it.
    - "Messages", after the same pause: messages and stickers of all chats, newest first, more loading when the end of
      the list comes into view. Room names and topics the server also matches are left out. Each shows the chat's
      name, the date in the chat list format (TL-LST-010) and "Sender: text".
    - "No results" when nothing matches and nothing is loading.
- Server searches start 350ms after the last key; the sections show as loading from the first key, so "No results"
  doesn't flash. An answer to an older query is dropped.
- Rows: 42px avatar, 15px semibold name with a 13px date at the end, 13px secondary line, 8px corners, 16px from the
  panel's edge; headings are 13px semibold secondary text.
- Opening: a chat opens it; a person starts a DM that is created with the first message; a public room opens a preview
  through the user's server; a message opens its chat at it. Choosing a chat, from "Chats" or "Recent", records it
  first among the recent searches; the recent chats strip doesn't.
- Never listed: local rooms (unsent DMs) and sticker pack rooms (TL-LST-023).
- No media tabs, as Matrix search can't filter by type.

**Data and interop:**

- People: `POST /_matrix/client/v3/user_directory/search` `{"search_term": "ann", "limit": 20}`.
- Public rooms: `POST /_matrix/client/v3/publicRooms` `{"limit": 20, "filter": {"generic_search_term": "ann"}}`.
- Messages: `POST /_matrix/client/v3/search` with `room_events` (`search_term`, `filter.limit` 10, `order_by`
  `recent`, `event_context` with one event before and after and profiles); pages through `next_batch`. Results other
  than `m.room.message` and `m.sticker` are dropped. Desktop merges its local index (TL-LST-022).
- Recent searches: account setting `SpotlightSearch.recentSearches` (room IDs, newest first, at most 10) in
  `im.vector.web.settings`, shared with Element's search dialog and Element Web. "Clear" writes `[]`.
- Recent chats: Element's breadcrumbs, account data `im.vector.setting.breadcrumbs` `{"recent_rooms": [...]}`.
- Constants: `SERVER_SEARCH_DELAY_MS` 350, `GLOBAL_SHOWN` 5, `SERVER_LIMIT` 20, `RECENT_CHATS` 8,
  `MAX_RECENT_SEARCHES` 10.
- Strings: shared `telement|chat_search|*` ("Chats", "Global search", "Messages", "Recent", "Recent chats", "Search
  results", "Show more", "No results", the hint).

**Settings:** None.

**Desktop reference:**

- [ChatListSearchViewModel.ts](../apps/web/src/viewmodels/telement/room-list/ChatListSearchViewModel.ts),
  [ChatListSearchResults.tsx](../apps/web/src/telement/room-list/ChatListSearchResults.tsx)
- [ChatListSearchView.tsx](../packages/shared-components/src/telement/room-list/ChatListSearchView/ChatListSearchView.tsx),
  [ChatListSearchView.module.css](../packages/shared-components/src/telement/room-list/ChatListSearchView/ChatListSearchView.module.css)
- [Searching.ts](../apps/web/src/Searching.ts), [RoomListPanel.tsx](../apps/web/src/components/views/rooms/RoomListPanel/RoomListPanel.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Chat list search); decision log 2026-12-11,
  2026-12-12.
- Tests: `ChatListSearchViewModel.test.ts` ("shows the server's results loading from the first key, asks once typing
  stops, and leaves out the people and rooms the user already has", "drops an answer to an earlier query", "keeps the
  ten newest recent searches", "starts a direct chat with a person of the directory, also one whose direct chat the
  user left"); `ChatListSearchView.test.tsx`; Playwright `room-list-search.spec.ts` ("searches chats as the user types,
  then people, rooms and messages, Enter opening the first", "opens a found message in its room, keeping the results
  open for the next one"); stories "Telement/Room List/ChatListSearchView" `Recent`, `Results`, `Loading`, `NoResults`.

**Mobile notes:**

- Chats: filter the SDK's room list by name locally. People: matrix-rust-sdk's user directory search. Public rooms:
  the SDK's room directory search. Messages: Element X searches a local index (research §1.4); see TL-LST-022 for the
  server part.
- `im.vector.web.settings` and `im.vector.setting.breadcrumbs` are custom account data: the FFI can read and write
  them but can't watch them live (research §2), so read them again when the search opens. Write the whole
  `im.vector.web.settings` object back with unknown keys kept.
- Telegram's mobile search also starts with a strip of frequent chats and a "Recent" list with Clear, and has media
  tabs that Telement leaves out.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-021 Type to search from the chat list

**What:** A character typed while the chat list has keyboard focus goes into its search field, as in Telegram. Element
sent it to the composer.

**Behavior:**

- Applies when a room row or the list itself has focus, not a button inside a row such as "…".
- Only printable characters: Space, Enter, the arrows, Home and End keep their list meaning; Ctrl and Cmd shortcuts
  are left alone; Alt is allowed, as it types accented letters on some keyboards; keys during text composition (IME)
  are ignored. Nothing happens while a dialog is open.
- The search opens with that character as its text and the field focused, before the next key arrives.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [openSearchOnTyping.ts](../apps/web/src/telement/room-list/openSearchOnTyping.ts),
  [RoomListView.tsx (app)](../apps/web/src/components/views/rooms/RoomListPanel/RoomListView.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Chat list search); decision log 2026-11-23.
- Tests: `openSearchOnTyping.test.tsx` ("leaves a character typed on a button inside a room's row alone", "leaves a
  character typed while a dialog is open alone"); Playwright `room-list-search.spec.ts` ("takes the focus from ⇧⌘F,
  and the characters typed on the chat list").

**Mobile notes:**

- Only with hardware keyboards (iPad, Android tablets and Chromebooks); touch keyboards don't show while the list has
  focus.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-022 Encrypted-chat message search needs a local index

**What:** The chat list's message search finds encrypted messages only where a local index exists; elsewhere it says
so.

**Behavior:**

- Telement Desktop merges the server's results (unencrypted chats) with its Seshat index of decrypted events
  (encrypted chats), as Element Desktop does.
- Without an index, as in a browser, the Messages section ends with "Messages of encrypted chats can be searched only
  in Telement Desktop." when any of the user's chats is encrypted.
- Desktop keeps Seshat working on every platform: the Windows build ships Microsoft's `VCRUNTIME140.dll` for it, and
  a Mac build keeps only its own architecture's Seshat.
- The notice shows whenever there is no index, so Desktop with upstream's message search setting off shows the same
  browser wording.

**Data and interop:**

- Desktop's Seshat index is local and encrypted on disk (upstream), reached over Electron IPC.
- String: `telement|chat_search|encrypted_notice`.

**Settings:** `enableEventIndexing` (device, default on; upstream), Settings › Security & privacy › Message search,
"Enable message search in encrypted rooms" (Desktop only). Turned off, Desktop has no index and shows the notice.

**Desktop reference:**

- [ChatListSearchViewModel.ts](../apps/web/src/viewmodels/telement/room-list/ChatListSearchViewModel.ts)
  (`messagesNotice`), [EventIndexPeg.ts](../apps/web/src/indexing/EventIndexPeg.ts),
  [Searching.ts](../apps/web/src/Searching.ts) (`eventSearch`), [seshat.ts](../apps/desktop/src/seshat.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Chat list search); decision log 2026-11-29,
  2026-12-11.
- Tests: `ChatListSearchViewModel.test.ts` ("says in a browser that encrypted chats' messages are searched only in the
  desktop app"); `ChatListSearchView.test.tsx` ("shows spinners while the server answers, and says when nothing
  matches and why messages may be missing").

**Mobile notes:**

- Element X searches all chats through matrix-sdk-search, a local, encrypted, tantivy-based index. Element X Android
  says "Only messages received while enabled are indexed", and the SDK's backfill goes back about 3 months (research
  §1.4, §2). Use the same index and merge in the server's results for unencrypted chats.
- Reword the notice for mobile, for example to say that encrypted messages are found from the time indexing started;
  the owner picks the text.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-023 Sticker pack rooms are not chats

**What:** Rooms that hold sticker packs, such as the user's private pack room, never show as chats.

**Behavior:**

- A room whose create event has an image pack room type (MSC4476, stable or unstable) is left out of: the chat list,
  its row badges and the app badge's global count, the threads activity centre, the Ctrl/Cmd+K search dialog, the chat
  list search, the Forward dialog, `#` room autocomplete and a space's Add existing room.
- This covers the user's private pack room (TL-STK-004) and public shared-pack rooms joined later (TL-STK-016).
- The private pack room is named "Telement stickers" with the topic "Your sticker packs from Telement. Leaving this
  room deletes them.", has no avatar and is tagged `m.lowpriority`, so clients that list it show it at the bottom with
  a warning.

**Data and interop:**

- `m.room.create` `content.type` `"m.image_pack"` or `"com.beeper.image_pack"`, for example
  `{"type": "com.beeper.image_pack"}` in the create event's content.
- Other Matrix clients, Element X included, show these rooms as chats. Leaving the private pack room loses the user's
  packs.

**Settings:** None.

**Desktop reference:**

- [imagePackRoom.ts](../apps/web/src/telement/stickers/imagePackRoom.ts) (`isImagePackRoom`),
  [isRoomVisible.ts](../apps/web/src/stores/room-list-v3/isRoomVisible.ts)
- [SpotlightDialog.tsx](../apps/web/src/components/views/dialogs/spotlight/SpotlightDialog.tsx),
  [ForwardDialog.tsx](../apps/web/src/components/views/dialogs/ForwardDialog.tsx),
  [AddExistingToSpaceDialog.tsx](../apps/web/src/components/views/dialogs/AddExistingToSpaceDialog.tsx),
  [RoomProvider.tsx](../apps/web/src/autocomplete/RoomProvider.tsx),
  [ChatListSearchViewModel.ts](../apps/web/src/viewmodels/telement/room-list/ChatListSearchViewModel.ts)
  (`searchableRooms`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Stickers),
  [Stickers pane](../TELEMENT.md#stickers-pane) (The pack room); decision log 2026-11-29.
- Tests: `isRoomVisible.test.ts` ("should return false for a room of type %s"); Playwright `stickers.spec.ts` ("creates
  a pack, sends from the Stickers tab, its preview and the suggestions, and deletes it": the pack room is in neither
  the chat list nor its search).

**Mobile notes:**

- matrix-rust-sdk's room list filters have no room-type filter, and joined rooms' `RoomInfo` exposes only `is_space`
  (research §2). Hiding these rooms needs an SDK change (expose the room type or add a filter) or a client-side check
  of the create event.
- Apply the same exclusion to every room picker the port has (share, forward, mentions, space management) and to the
  launcher badge count.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-024 Chat list panel layout and order

**What:** The order of the chat list panel from top to bottom, and how the search results and toasts fit into it.

**Behavior:**

- Top to bottom: the search row (at least 64px tall, 12px side padding, a divider under it); the header (TL-LST-018);
  the filter chips (TL-LST-002); docked toasts (TL-LST-016); the list. Everything shares the 12px content edge.
- The list: a loading skeleton until the room list store has loaded, the empty states (TL-LST-003), or the virtualized
  rows (TL-LST-004). Upstream's "Unread messages" pill (arrow-down icon) floats at the list's bottom while a chat
  with a server count, a mention, an invitation or an unsent message is below the visible part (not one with only an
  activity dot, nor a muted chat's gray count), and scrolls the first such chat into view, without opening it, when
  clicked.
- While the chat list search is open, its results cover everything under the search row (TL-LST-020); the covered
  list stays mounted, inert, and shows the chat opened from the results.
- The panel sits between the space bar (TL-ROM-008) and the room. Its width is upstream's: 200px to 370px, 370px by
  default, collapsible, kept per device.
- Keyboard (upstream, kept): the list is one Tab stop while focus is outside it (TL-FND-048); Up, Down, Home, End,
  Page Up and Page Down move through rows; Alt+Up and Alt+Down (Option on macOS) open the previous or next chat, and
  with Shift the previous or next unread one, in the displayed order with pinned chats first.

**Data and interop:** None (local presentation only). Upstream device settings `RoomList.panelSize` and
`RoomList.isPanelCollapsed`.

**Settings:** None.

**Desktop reference:**

- [RoomListPanel.tsx](../apps/web/src/components/views/rooms/RoomListPanel/RoomListPanel.tsx),
  [\_RoomListPanel.pcss](../apps/web/res/css/views/rooms/RoomListPanel/_RoomListPanel.pcss),
  [RoomListView.tsx (shared)](../packages/shared-components/src/room-list/RoomListView/RoomListView.tsx),
  [RoomListSearchView.module.css](../packages/shared-components/src/room-list/RoomListSearchView/RoomListSearchView.module.css)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Room list status, toasts and filters, Chat list
  search, Keyboard).
- Tests: `RoomListPanelEdge.test.tsx` ("puts the search field on the content edge"); Playwright
  `room-list-panel.spec.ts` ("should render the room list panel", "should respond to small screen sizes"),
  `room-list-unread-toast.spec.ts`, `room-list.spec.ts` › Shortcuts, `room-list-collapse.spec.ts`; stories "Room
  List/RoomListView" `Default`, `Loading`, `UnreadActivityBelow`.

**Mobile notes:**

- Phones: the chat list is the root screen. Search field, app bar with title or sync status, filter chips, prompt
  cards, then the list, with the "Unread messages" pill over the list's bottom.
- The desktop space bar needs a mobile home: Element X has a Spaces tab and a space filter in the chat list (research
  §1.4); Telegram shows folders as tabs at the top of the chat list on all platforms, and Telegram for Android moved
  to a bottom bar in 2026 (research §4). The owner should choose; TL-ROM-008 holds the space bar's own rules.
- Tablets in landscape can keep the desktop arrangement: space switcher, chat list and chat side by side.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-025 Sort orders

**What:** The three sorts of the header's sort menu, from upstream, with pinned chats always first.

**Behavior:**

- "Latest activity" (default): newest activity first (the time of TL-LST-010), except that low priority chats sink
  below the rest, low priority and muted ones below those, and muted chats to the very bottom.
- "Unread first": each chat takes the first group that applies: invitations, then chats with a call (not video rooms),
  then mentions, then chats with an unread count or marked as unread, then chats with an activity dot, then the rest,
  then low priority, then muted; newest activity first within each. So a low priority chat with a mention sorts with
  the mentions, and a chat both low priority and muted with the low priority ones. A muted chat stays in the muted
  group even with Telement's gray count (TL-LST-012), but one marked as unread joins the unread group.
- "A-Z": by name, compared with the system's default collation (`Intl.Collator()`).
- Telement wraps each sort so pinned chats come first, both groups in that sort (TL-LST-011).
- The choice is kept per device and applies to every space and filter.

**Data and interop:**

- Device setting `RoomList.preferredSorting`: `"Recency"` (default), `"Unread"` or `"Alphabetic"`.
- Rank order in upstream's code: Latest activity scores normal 0, low priority 2, low priority and muted 5, muted 10;
  Unread first scores invitation 100, call 101, mention 102, count or marked unread 103, activity 104, normal 105, low
  priority 106, muted 107. Lower comes first, then newest activity.

**Settings:** `RoomList.preferredSorting`, set only from the sort menu (TL-LST-018).

**Desktop reference:**

- [RecencySorter.ts](../apps/web/src/stores/room-list-v3/skip-list/sorters/RecencySorter.ts),
  [UnreadSorter.ts](../apps/web/src/stores/room-list-v3/skip-list/sorters/UnreadSorter.ts),
  [AlphabeticSorter.ts](../apps/web/src/stores/room-list-v3/skip-list/sorters/AlphabeticSorter.ts),
  [BaseRecencySorter.ts](../apps/web/src/stores/room-list-v3/skip-list/sorters/BaseRecencySorter.ts)
- [PinnedFirstSorter.ts](../apps/web/src/telement/room-list/PinnedFirstSorter.ts),
  [RoomListHeaderViewModel.ts](../apps/web/src/viewmodels/room-list/RoomListHeaderViewModel.ts) (`sort`)
- Tests: `UnreadSorter.test.ts`, `PinnedFirstSorter.test.ts` ("puts pinned rooms first in alphabetic order too");
  `RoomListStoreV3.test.ts` › Pinned rooms ("Pinned rooms stay at the top when sorting alphabetically"); Playwright
  `room-list-filter-sort.spec.ts` ("should sort the room list alphabetically", "should move room to the top on message
  when sorting by activity").

**Mobile notes:**

- matrix-rust-sdk's room list is believed to sort by recency and name only (research.md doesn't cover its sorters;
  check the FFI in use). Pinned-first, the low priority and muted ranks, and Unread first would then need sorting in
  the client or new sorters in the SDK.
- Recency on mobile is the sliding sync bump stamp (research §1.2), so which events move a chat follows the server's
  bump event types; desktop on classic sync uses its own rule (TL-LST-010).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-LST-026 Avatar decorations on chat rows

**What:** The 48px row avatar carries at most one small mark at its bottom end: low priority, video room, public room,
or a DM partner's presence.

**Behavior:**

- Priority: low priority (16px arrow-down, tertiary gray), else video room (16px video icon, tertiary gray), else
  public room (16px globe in the accent), else the DM partner's presence: an 8px dot, accent when online, light gray
  (quaternary) when away, a struck-through dot (tertiary) when busy. Offline or unknown presence shows nothing
  (TL-FND-045).
- Placement: centered on the avatar's circle at 45° toward the bottom end, at (41px, 41px) of the 48px avatar; the
  avatar is cut out with a 2px gap around the mark (a 20px circle for icons, 12px for the dot). Upstream put the mark
  half outside a 32px avatar's corner.
- On the selected plate the icons turn white (TL-LST-005).
- Each mark has a tooltip and accessible label: "This is a low priority room", "This room is a video room", "This
  room is public", "Online", "Away", "Busy".
- A DM avatar stays wrapped while the partner is offline, so coming online doesn't reload the picture.
- Letter avatars are Telegram's gradients (TL-FND-044).

**Data and interop:** None (local presentation only). Reads `m.lowpriority`, the room type, join rules and `m.presence`
(upstream).

**Settings:** None.

**Desktop reference:**

- [\_RoomAvatarView.pcss](../apps/web/res/css/views/avatars/_RoomAvatarView.pcss),
  [room-avatar-view-icon-mask.svg](../apps/web/res/img/element-icons/roomlist/room-avatar-view-icon-mask.svg),
  [room-avatar-view-presence-mask.svg](../apps/web/res/img/element-icons/roomlist/room-avatar-view-presence-mask.svg)
- [DecoratedRoomAvatarView.tsx](../apps/web/src/components/views/avatars/DecoratedRoomAvatarView.tsx),
  [RoomAvatarViewModel.ts](../apps/web/src/components/viewmodels/avatars/RoomAvatarViewModel.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Presence); decision log 2026-11-24.
- Tests: `RoomAvatarDecorations.test.browser.ts` ("cuts the 48px avatar 2px around its %s decoration");
  `RoomListItemLayout.test.tsx` ("draws the icons on the selected room's avatar in the plate's white"); Playwright
  `room-list.spec.ts` › Avatar decoration ("should be a public room", "should be a low priority room", "should be a
  video room").

**Mobile notes:**

- Draw the mark as an overlay with a cut-out mask: Compose `Modifier.drawWithContent` with `BlendMode.Clear`, or a
  SwiftUI `.mask` / `.reverseMask`. Telegram's mobile apps cut their online dot out of the avatar the same way.
- Presence comes from matrix-rust-sdk where the server shares it; many servers turn presence off, so the dot may
  never show.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
