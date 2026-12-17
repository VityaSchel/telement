# Rooms, spaces, threads and calls

This area covers everything around a chat: the room header and the right-hand info pane (room info, people, threads,
pinned messages, files), spaces and the space panel, the search, forward, invite and report dialogs, creating and
leaving rooms and spaces, polls, location sharing, calls and widgets, and presence and custom status. Room and space
settings are in the settings area (TL-SET-023 to TL-SET-025), the in-room message search bar in the timeline area
(TL-TML-028), the attachment menu that starts polls and location shares in the composer area (TL-CMP-002) and the docked
composer drawer pane in TL-CMP-009. The main Telegram references are Telegram for macOS's chat header and its info
column beside the chat, its pinned message bar and pinned message list, its folder sidebar ("Tabs on the left") for
spaces, its ⌘K quick switcher and its Forward picker. On phones the natural references are Telegram for iOS and Android:
the chat info page opened by tapping the chat header, folder tabs over the chat list, and the same pinned message bar.

### TL-ROM-001 Right panel shows one pane at a time

**What:** The right panel shows one pane at a time, Room info, Threads or People, each opened and closed by its own
button in the room header, like the info column Telegram for macOS opens beside a chat. No pane has a back or close
button.

**Behavior:**

- Panes and their pages (`panes.ts`). The first phase is the pane; the others are pages that replace it:
    - Room info (`ROOM_INFO_PANE`): `RoomSummary`; pages `FilePanel` (Files), `PinnedMessages`, `Extensions`, `Widget`.
    - Threads (`THREADS_PANE`): `ThreadPanel` (the thread list); page `ThreadView` (one thread).
    - People (`PEOPLE_PANE`): `MemberList`; pages `MemberInfo` (a person's profile), `ThreePidMemberInfo` (an email
      invite) and `EncryptionPanel` (verifying someone).
    - In a DM, whose header has no People button, Room info has a People row, and the people list and profiles are pages
      of Room info (`DM_INFO_PANE` = Room info's phases plus People's).
    - Kept from upstream: the Notifications pane (`NOTIFICATIONS_PANE`, labs `feature_notifications`) and a video room's
      or a maximized call's chat (`CHAT_PANE`, phase `Timeline`). Telement adds the docked composer drawer
      (`RightPanelPhases.ComposerDrawer`, TL-CMP-009), which takes the panel's place like a fourth pane.
    - Removed: upstream's document viewer page (`RightPanelPhases.DocumentViewer`, `DocumentViewerCard`); documents
      open in the full-window viewer instead (TL-MED-004).
- A pane's header button (`RightPanelStore.showOrHidePhase`):
    - while the pane itself shows, closes the panel;
    - while one of its pages shows, goes back to the pane;
    - otherwise opens the pane, replacing whatever pane was open.
- The button stays marked open on every page of its pane: `aria-expanded="true"`, `aria-controls="mx_RightPanel"`, and
  its glyph in the accent with no fill (TL-ROM-005). For example People stays marked while a profile or a verification
  opened from the list shows.
- The member count link in the room's info line (`RoomInfoLine`) and the people face pile on a space's home toggle the
  People pane the same way; upstream's link only opened it.
- No card has a back or close button (`BaseCard` lost both; upstream had a chevron back button named after the card it
  returns to, such as "Room info", and an × close button).
- Escape:
    - Inside the panel, an unmodified Escape that nothing inside took (a field clearing itself, a menu closing) and that
      isn't ending an input method composition closes the panel and returns the focus to the header button that opened
      it (the one with `aria-expanded="true"`).
    - Inside a pending verification (encryption panel), Escape cancels the verification instead; the panel stays to show
      it was canceled.
    - Anywhere else in the app, Escape closes the panel only if nothing took the key (`defaultPrevented` is false), no
      dialog is open and no verification is pending.
    - Closing a profile opened without a room (the user page) goes to the home page, as upstream's close button did.
- Focus: when a page replaces the pane while the focus was inside it (the row that opened the page is gone), the focus
  moves to the new card's title (`tabIndex = -1`, without scrolling), unless the page took the focus itself, as a
  thread's composer does.
- Room info no longer has upstream's message search field (the header's Search messages button opens the in-room search
  bar, TL-TML-028), its Threads row, or its People row except in DMs. Its Favourite toggle reads "Pin to top" with the
  pin icon (TL-LST-011).
- Room info's rows are one Tab stop (`role="menubar"`, vertical): Up and Down move between rows, Home and End jump to
  the first and last, and disabled rows (Invite without permission) are skipped (`RovingMenu.tsx`). Order, with a
  separator between groups: the summary (avatar, name, badges, topic); Pin to top (a switch) and Invite; People (DMs
  only), then Pinned messages with its count, Files and Extensions (these three not in video rooms); Copy link, Polls
  and Export chat (these two not in video rooms) and Settings; Report room and Leave room in red.
- The pane remembered per room is upstream's: each room reopens with the pane it last showed.
- Differences from upstream: upstream stacked cards with back navigation (room info → people → profile) and every card
  had a close button; the header buttons were marked only on their exact card.

**Data and interop:** None (local presentation only). The pane last shown is kept in upstream's device-level settings
`RightPanel.phases` (per room) and `RightPanel.phasesGlobal`, in local storage, never synced.

**Settings:** None.

**Desktop reference:**

- [panes.ts](../apps/web/src/telement/right-panel/panes.ts),
  [RovingMenu.tsx](../apps/web/src/telement/right-panel/RovingMenu.tsx),
  [getRoomInfoTitle.ts](../apps/web/src/telement/right-panel/getRoomInfoTitle.ts)
- [RightPanel.tsx](../apps/web/src/components/structures/RightPanel.tsx),
  [RightPanelStore.ts](../apps/web/src/stores/right-panel/RightPanelStore.ts),
  [RightPanelStorePhases.ts](../apps/web/src/stores/right-panel/RightPanelStorePhases.ts),
  [BaseCard.tsx](../apps/web/src/components/views/right_panel/BaseCard.tsx)
- [RoomHeader.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.tsx),
  [useToggled.ts](../apps/web/src/components/views/rooms/RoomHeader/toggle/useToggled.ts),
  [RoomInfoLine.tsx](../apps/web/src/components/views/rooms/RoomInfoLine.tsx),
  [FacePile.tsx](../apps/web/src/components/views/elements/FacePile.tsx),
  [SpaceRoomView.tsx](../apps/web/src/components/structures/SpaceRoomView.tsx)
- [RoomSummaryCardView.tsx](../apps/web/src/components/views/right_panel/RoomSummaryCardView.tsx),
  [RoomSummaryCardViewModel.ts](../apps/web/src/components/viewmodels/right_panel/RoomSummaryCardViewModel.ts)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Side panes, Keyboard);
  [decision log](../TELEMENT.md#decision-log) 2026-11-24.
- Tests: [RightPanel.test.tsx](../apps/web/src/components/structures/RightPanel.test.tsx) "panes (Telement)";
  [RoomHeader.test.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.test.tsx) "the right panel's
  panes"; [RoomSummaryCardView.test.tsx](../apps/web/src/components/views/right_panel/RoomSummaryCardView.test.tsx)
  "keyboard" and "leaves the people and the threads to their own buttons in the room header";
  [RightPanelStore.test.ts](../apps/web/src/stores/right-panel/RightPanelStore.test.ts) "showOrHidePhase"; Playwright
  [right-panel.spec.ts](../apps/web/playwright/e2e/right-panel/right-panel.spec.ts) "should close on Escape, also from a
  page of room info".

**Mobile notes:**

- Phones have no room for a side pane. Each pane becomes a pushed screen from the chat header (Jetpack Compose
  navigation on Android, `NavigationStack` on iOS), and its pages push on top of it. The system back gesture (Android
  back, iOS edge swipe) replaces Escape and the header button's "go back to the pane".
- Telegram for iOS and Android open the chat's info page by tapping the header's title or avatar; Telegram for macOS
  shows the same info in a column beside the chat. Keep the header's buttons for Threads and Search where they fit, and
  put Room info behind a tap on the title, as Telegram does.
- Tablets in landscape (iPad, Android large screens) can keep the desktop model: a trailing column
  (`NavigationSplitView` on iOS, Compose's list-detail adaptive layout on Android) showing one pane at a time, toggled
  by the header buttons, with Escape on a hardware keyboard.
- Element X has, behind Labs, a thread list (Android `threads/list`, iOS `RoomThreadListScreen`, both off by default;
  see TL-ROM-004). It also has a room details screen and a member list (general knowledge, not covered by the
  research; check them before building on them).
- Accessibility: expose the open state of each header button (Android `stateDescription` or `Role.Tab` selection, iOS
  `accessibilityAddTraits(.isSelected)`), and move accessibility focus to the new screen's title, as Desktop moves
  keyboard focus.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-002 Right panel cards

**What:** Every right panel card shares one look: a header as tall as the room header with a title like the room's name,
a second header for list controls, a 12px content edge and Telegram-like rows without dividers.

**Behavior:**

- Card header: 64px tall like the room header, 12px from the panel's sides (upstream 16px), so the two headers side by
  side end their buttons alike. The title is 17px semibold (Compound `body-lg-semibold`) in the primary text color on
  one line with an ellipsis, as the room's name in the room header (upstream: 15px medium in the secondary color).
- Card header buttons (a thread's and a widget's "…" options) are 36px filled circles at rest (`bg-subtle-secondary`,
  pill radius) around 24px icons, filled `bg-subtle-primary` on hover and press, like Compound's secondary icon buttons.
- Second header (`mx_BaseCard_controls`): a row under the card's header and over what scrolls, for the controls of a
  list: the People pane's search field and Invite button (TL-ROM-003) and the Threads pane's filter chips and Mark all
  as read (TL-ROM-004). At least 64px tall, growing only where chips wrap; 8px top and bottom and 12px side padding;
  12px between controls; a full-width divider under it like the one under the title.
- Content edge: 12px for the room summary, topic, member profile, pinned messages, files and every row's content. Menu
  rows (room info, a member's profile) highlight 4px from the panel's edges with an 8px radius, their icons on the 12px
  edge; a row focused with the keyboard gets the hover fill and a focus ring inside it.
- Room info's summary: "Add topic" and the topic's "Edit" are accent text buttons without an underline (accent on gray
  while pressed). The green "Encrypted" badge keeps its place but stays invisible until both the room's encryption state
  and its members' verification are known, taking the room view's answer when the card's own check hasn't finished, so
  it never shows "Not trusted" or "Not encrypted" for a moment first.
- Files card: media has no download button under it (Save as… is in the message menu, TL-MED-006); voice message players
  span the card instead of upstream's 243px; files sit on the 12px edge instead of the timelines' 18px; the empty state
  is centered on the card.
- Pinned messages card: see TL-ROM-007.
- Empty states (Files, Pinned messages, Threads, Extensions, Notifications) use the shared panel-size `EmptyStateView`
  (TL-FND-038) behind a radial glow in the accent at 12%.
- Destructive rows (Report room, Leave room, a member's Ban or Remove) are red and hover and press in the menus' red
  fills, as strongly as gray rows do.
- A member's profile (`UserInfo`): content on the 12px edge, the Matrix ID drawn as typed (TL-FND-028), and Verify as an
  accent text button.
- Thread and notification lists: their rows 4px from the card's edges, without upstream's 6px scrollbar stretch. A
  thread in the bubble layout keeps the room's 12px inset and shows the chat wallpaper (TL-TML-031).
- Upstream differences: dividers, 16px edges, outlined icon buttons and the secondary-colored 15px titles are gone.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [BaseCard.tsx](../apps/web/src/components/views/right_panel/BaseCard.tsx),
  [_BaseCard.pcss](../apps/web/res/css/views/right_panel/_BaseCard.pcss),
  [_RoomSummaryCard.pcss](../apps/web/res/css/views/right_panel/_RoomSummaryCard.pcss),
  [_UserInfo.pcss](../apps/web/res/css/views/right_panel/_UserInfo.pcss),
  [_FilePanel.pcss](../apps/web/res/css/structures/_FilePanel.pcss),
  [_ThreadPanel.pcss](../apps/web/res/css/views/right_panel/_ThreadPanel.pcss),
  [_EmptyState.pcss](../apps/web/res/css/views/right_panel/_EmptyState.pcss),
  [EmptyState.tsx](../apps/web/src/components/views/right_panel/EmptyState.tsx),
  [_CompoundOverrides.pcss](../apps/web/res/css/telement/_CompoundOverrides.pcss)
- [RoomSummaryCardView.tsx](../apps/web/src/components/views/right_panel/RoomSummaryCardView.tsx),
  [RoomSummaryCardViewModel.ts](../apps/web/src/components/viewmodels/right_panel/RoomSummaryCardViewModel.ts)
- TELEMENT.md [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Right panel, Headers and viewers),
  [Colors, type and components](../TELEMENT.md#colors-type-and-components);
  [Behavior changes](../TELEMENT.md#behavior-changes) (People); decision log 2026-11-13, 2026-11-19, 2026-11-23,
  2026-11-24, 2026-11-29.
- Tests: [RightPanel.test.browser.ts](../apps/web/src/telement/RightPanel.test.browser.ts) ("room info", "member info",
  "files", "empty states and other cards"); [Headers.test.browser.ts](../apps/web/src/telement/Headers.test.browser.ts)
  "right panel card header" and "card's second header";
  [RoomSummaryCardView.test.tsx](../apps/web/src/components/views/right_panel/RoomSummaryCardView.test.tsx) "encryption
  badge"; [ControlFills.test.browser.ts](../apps/web/src/telement/ControlFills.test.browser.ts);
  [EmptyStateView.test.tsx](../packages/shared-components/src/telement/core/EmptyStateView/EmptyStateView.test.tsx) and
  stories "Telement/Core/EmptyStateView" (Panel, PanelWithActions); Playwright
  [file-panel.spec.ts](../apps/web/playwright/e2e/right-panel/file-panel.spec.ts) "should save an image from the panel
  with the message menu's Save as…".

**Mobile notes:**

- On phones these cards are full screens: use the platform's navigation bar for the title (iOS's inline title is already
  17pt semibold; on Android use a `TopAppBar` with Telement's 17sp semibold title) and grouped lists (`List` with
  `.insetGrouped` on iOS, Compose `LazyColumn` with `ListItem` rows on Android), as Telegram's mobile info pages do.
- The second header becomes a pinned header in the list (iOS `.searchable` or a `safeAreaInset` bar, Compose
  `stickyHeader`).
- Keep the encryption badge hidden until both states are known, on every platform.
- Touch rows need 44pt (iOS) and 48dp (Android) targets; keep the inset highlight shape for pressed rows.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-003 People pane

**What:** The member list is titled "People (N)" with a stable count, has no group titles or dividers, and keeps its
search field and Invite button in a second header over the scrolling list.

**Behavior:**

- Title: "People (%(total)s)" (`telement|right_panel|people_count`), with N formatted in full with the locale's grouping
  (`formatCountLong`, for example "People (1,204)"). N counts members who joined or are invited (`useRoomMemberCount`
  with `includeInvited`) plus pending email invites (`m.room.third_party_invite` without a member yet). It is known
  before the list loads, so the title doesn't change once the members arrive, and it doesn't change while searching.
- Upstream showed "People" as the title and a "N members" line, or "Loading…" with a spinner, or "No matches", above the
  list.
- Search field: the shared Telegram search field (TL-FND-040), placeholder "Search room members", shown when N is 20 or
  more (upstream counted only the members already loaded, so the field could appear late). Escape in the field with text
  empties it and keeps the panel open; Escape in the empty field closes the panel (TL-ROM-001).
- Invite button: beside the search field in the second header, spanning it when there is no search field; disabled with
  a tooltip saying why when the user can't invite (upstream).
- List: joined members, then a 2px line (`bg-subtle-primary`) drawn by the first invitee over the top of its own row,
  then invited people and email invites. There are no group titles and no dividers between rows. Every item is a 56px
  row, so the scrollbar doesn't jump.
- Rows: 56px, inset 4px from the panel's edges, 8px radius, content 8px inside (on the card's 12px edge), avatar 12px
  from the top and bottom; hover and pressed fills as room info's rows; keyboard focus gets the hover fill with the ring
  inside.
- While loading: a spinner. A search that finds nobody: "No matches", centered 13px secondary text with `role="status"`.
- Keyboard: the list is a `listbox` with one Tab stop. Member names are not Tab stops of their own (TL-FND-048).
  Pressing the list's scrollbar leaves the focus where it was, for example in the search field, and doesn't scroll the
  list back to its focused row; Tab still reaches the list's row scrolled out of view.
- Presence: online, unavailable and busy members show their icon; offline and unknown show none (TL-FND-045 and
  TL-ROM-019).
- Room header: the People button is the face pile (TL-ROM-005).

**Data and interop:** Upstream data only: room members and `m.room.third_party_invite` state events. New string
`telement|right_panel|people_count`.

**Settings:** None.

**Desktop reference:**

- [MemberListViewModel.ts](../apps/web/src/components/viewmodels/memberlist/MemberListViewModel.ts),
  [MemberListView.tsx](../apps/web/src/components/views/rooms/MemberList/MemberListView.tsx),
  [MemberListHeaderView.tsx](../apps/web/src/components/views/rooms/MemberList/MemberListHeaderView.tsx),
  [RoomMemberTileView.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/RoomMemberTileView.tsx),
  [PresenceIconView.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/common/PresenceIconView.tsx),
  [RoomInfoLine.tsx](../apps/web/src/components/views/rooms/RoomInfoLine.tsx)
- [_MemberListView.pcss](../apps/web/res/css/views/rooms/_MemberListView.pcss),
  [_MemberListHeaderView.pcss](../apps/web/res/css/views/rooms/_MemberListHeaderView.pcss),
  [_MemberTileView.pcss](../apps/web/res/css/views/rooms/_MemberTileView.pcss)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (People, Keyboard); decision log 2026-11-19,
  2026-11-24.
- Tests: [MemberListHeaderView.test.ts](../apps/web/src/components/views/rooms/MemberList/MemberListHeaderView.test.ts)
  (count in the title, search field, Escape);
  [MemberListView.test.ts](../apps/web/src/components/views/rooms/MemberList/MemberListView.test.ts) "are set apart by a
  line that the first of them draws, so that every item is a tile";
  [MemberTileView.test.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/MemberTileView.test.tsx);
  [MemberListScroll.test.browser.tsx](../apps/web/src/telement/right-panel/MemberListScroll.test.browser.tsx);
  [RightPanel.test.browser.ts](../apps/web/src/telement/RightPanel.test.browser.ts) "member list"; Playwright
  [memberlist.spec.ts](../apps/web/playwright/e2e/right-panel/memberlist.spec.ts).

**Mobile notes:**

- Element X has a room member list screen (general knowledge, not covered by the research); restyle it rather than
  rebuild it. Use a lazy list (`LazyColumn`, SwiftUI `List`) with the joined members, then the invited ones under a
  thin line rather than a section title.
- The search field becomes the screen's search bar (iOS `.searchable`, Android a `SearchBar` pinned under the top bar),
  shown from 20 people. Telegram's mobile group info shows members in the info page itself with "Add members" first; a
  port may put People inside the info screen on phones, keeping "People (N)" as its heading.
- Count with the matrix-rust-sdk room's joined and invited member counts plus pending third-party invites read from room
  state, so the number is right before the member list loads.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-004 Threads pane and popup

**What:** Threads keep Element's thread list and thread view, with Telegram-style filter chips instead of a dropdown, a
right-click menu on threads in the list, and help text that points to the message menu.

**Behavior:**

- Threads pane filter: "All threads" and "My threads" as the app's 28px filter chips (`FilterTabGroup`, a radio group
  labeled "Threads"), 8px apart, the selected one filled, in the card's second header with Mark all as read
  (`MarkThreadsAsReadIcon`, 24px icon in a 36px button) at its end. Upstream used a "Show: All threads" dropdown menu.
  The controls show only when the room has threads.
- Empty Threads pane: title "Threads help keep your conversations on-topic and easy to track.", description "Right-click
  a message and choose “Reply in thread”." (`telement|threads|empty_description`; upstream said to use it "when hovering
  over a message", as Telement has no hover toolbar, TL-TML-021).
- A thread in the list opens its own right-click menu (`ThreadListTileContextMenu`) with "View in room" and "Copy link
  to thread" (the latter only when the tile can make a link), what its hover toolbar offered; the toolbar still shows on
  keyboard focus.
- A thread's message takes the focus when right-clicked, as the room's messages do, so closing its menu doesn't put a
  focus ring on the whole room.
- Thread view: in the bubble layout it uses bubbles and shows the chat wallpaper; its composer has the room composer's
  record button switch (Ctrl+Alt+V, Cmd+Option+V on macOS, TL-FND-049). The open thread's summary in the timeline looks
  selected (TL-TML-029).
- Threads popup (the space panel's Threads button, "Threads activity"):
    - Tabs "My threads" and "Other threads" are the same 28px chips with their labels centered, 16px inside the menu.
    - Left and Right switch the tabs only without modifiers (Alt+Left stays the browser's Back), and the menu stays
      open.
    - Rows are inset 4px from the menu's edges, avatars 12px inside, starting 12px under the tabs; the last row stays
      4px from the bottom when scrolled to the end.
    - Empty: the popup keeps its height and shows the compact empty state, a 56px tile with Compound's outline threads
      icon over the caption "You don't have unread threads you've participated in." or "No unread threads from other
      people.".
    - The space panel's Threads button uses the outline threads icon.
- Polls can't be started in a thread (upstream; TL-CMP-002).
- Sticker pack rooms are left out of the threads activity (TL-LST-023).

**Data and interop:** Upstream threads: `m.thread` relations, the server's thread list, and per-thread read receipts
(Mark all as read). New string `telement|threads|empty_description`.

**Settings:** None.

**Desktop reference:**

- [ThreadPanel.tsx](../apps/web/src/components/structures/ThreadPanel.tsx),
  [ThreadView.tsx](../apps/web/src/components/structures/ThreadView.tsx),
  [ThreadsActivityCentre.tsx](../apps/web/src/components/views/spaces/threads-activity-centre/ThreadsActivityCentre.tsx),
  [ThreadsActivityCentreButton.tsx](../apps/web/src/components/views/spaces/threads-activity-centre/ThreadsActivityCentreButton.tsx),
  [ThreadListTileContextMenu.tsx](../apps/web/src/telement/message-context-menu/ThreadListTileContextMenu.tsx)
- [_ThreadPanel.pcss](../apps/web/res/css/views/right_panel/_ThreadPanel.pcss),
  [_ThreadsActivityCentre.pcss](../apps/web/res/css/structures/_ThreadsActivityCentre.pcss),
  [_FilterTabGroup.pcss](../apps/web/res/css/components/views/elements/_FilterTabGroup.pcss)
- TELEMENT.md [Floating toolbar](../TELEMENT.md#floating-toolbar);
  [Radius and spacing](../TELEMENT.md#radius-and-spacing); decision log 2026-11-16, 2026-11-24.
- Tests: [ThreadPanel.test.tsx](../apps/web/src/components/structures/ThreadPanel.test.tsx);
  [ThreadView.test.tsx](../apps/web/src/components/structures/ThreadView.test.tsx);
  [ThreadsActivityCentre.test.tsx](../apps/web/src/components/views/spaces/threads-activity-centre/ThreadsActivityCentre.test.tsx)
  "should switch its tabs with the arrow keys, as the menu keeps Tab from reaching them";
  [ThreadListTileContextMenu.test.tsx](../apps/web/src/telement/message-context-menu/ThreadListTileContextMenu.test.tsx);
  [ThreadsMenus.test.browser.ts](../apps/web/src/telement/ThreadsMenus.test.browser.ts);
  [Headers.test.browser.ts](../apps/web/src/telement/Headers.test.browser.ts) "filters the threads with the app's 28px
  chips 8px apart"; Playwright [threads.spec.ts](../apps/web/playwright/e2e/threads/threads.spec.ts).

**Mobile notes:**

- Element X has thread timelines and a room thread list on both platforms, but behind Labs and off by default (Android
  `feature.thread_timeline`, iOS `threadsEnabled`). A Telement port must turn threads on for everyone, or users lose
  replies that other clients send in threads.
- matrix-rust-sdk offers `TimelineFocus::Thread`, `ThreadListService` and MSC4306 thread subscriptions.
- The empty-state text must change on touch screens: "Long-press a message and choose “Reply in thread”." (iOS may say
  "Touch and hold"). The same applies to TL-ROM-007.
- The thread list's right-click menu becomes a long-press menu (Compose `DropdownMenu` or a bottom sheet; SwiftUI
  `contextMenu`).
- Telegram has no threads in ordinary groups; its nearest UI is the replies view of channel comments and forum topics.
  Keep Element's threads and draw the thread view as Desktop does: the room's own message layout (bubbles by default),
  the chat wallpaper behind it, and the room composer with its record button, so a thread looks like a chat of its own,
  as Telegram's comment view does.
- Use a segmented filter (iOS `Picker` with `.segmented`, Android `FilterChip` row) for All and My threads.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-005 Room header buttons

**What:** The room header holds Search messages, Threads, Room info and People buttons beside the call buttons, all as
36px buttons with outline icons; an open pane's button shows an accent glyph.

**Behavior:**

- Layout: 64px tall, 12px from both ends; the avatar 12px from the start, top and bottom; 12px between items; the last
  button ends 12px from the end. The room's name runs up to the 12px gap before the first button (upstream reserved 52px
  more).
- The whole header no longer tints on hover (upstream used a hover background with a 0.2s transition); only its buttons
  react.
- Order from the start of the buttons: module buttons; the call's guest link button while viewing a call; the call
  buttons, or Join while a call is on that the user hasn't joined; a video room's chat toggle; Search messages; Threads;
  Notifications (labs `feature_notifications` only); Room info; the People face pile (not in DMs).
- Buttons are 36px with 24px outline Compound icons (video-call, voice-call, search, threads, info, notifications, chat;
  upstream used solid icons). A button whose pane, call or menu is open draws its glyph in the accent with no fill of
  its own, and keeps it on the gray hover fill; in forced colors it gets an outline.
- Search messages: tooltip "Search messages" (`telement|search|search_messages`), `aria-expanded` while the search bar
  is open; opens and closes the in-room search bar (TL-TML-028).
- Threads: tooltip "Threads", with upstream's unread indicator dot.
- Room info: tooltip and label "Room info", or "Space info" in a space (TL-ROM-009). The name area is also a button that
  opens Room info; its keyboard focus ring is a row-shaped ring inside the header (8px from the top and bottom, 8px past
  the sides, 8px radius) rather than around the header-high button.
- People face pile: a 36px pill with up to three 20px avatars 8px from its top, bottom and start, then the member count
  (`formatCount`, compact), labeled "N members"; while the People pane is open the count turns accent semibold with no
  fill.
- Call buttons:
    - Video call and Voice call, each named only by its tooltip, which labels it through `aria-labelledby` ("Video
      call", "Voice call", or the reason the call can't start). The voice button shows its own disabled reason; Element
      before v1.12.37 showed the video call's reason on both.
    - Tooltips anchor on the button rather than its icon, so they keep clear of the hover circle.
    - These three call button changes are Telement's, merged upstream as element-web#35984 and shipped in
      v1.12.37-rc.1, so they are now upstream behavior that Telement depends on.
    - With several ways to call (Element Call, Jitsi, a legacy call) each button opens a menu "Video call using" or
      "Voice call using" (upstream).
    - In a connected call the video button minimizes or maximizes the call (accent glyph while the call shows), or pops
      the call out to the browser's document picture-in-picture where available, and the voice button is hidden. In a
      call's lobby the button closes the lobby. A call on in the room that the user hasn't joined shows a "Join" button
      (upstream).
    - Video rooms have no call buttons; their chat toggle opens the room's chat as a pane.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [RoomHeader.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.tsx),
  [VideoRoomChatButton.tsx](../apps/web/src/components/views/rooms/RoomHeader/VideoRoomChatButton.tsx),
  [ToggleableIcon.tsx](../apps/web/src/components/views/rooms/RoomHeader/toggle/ToggleableIcon.tsx),
  [_RoomHeader.pcss](../apps/web/res/css/views/rooms/_RoomHeader.pcss)
- TELEMENT.md [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Headers and viewers); decision log 2026-11-23;
  commits 03efe68616, 8c81b3dcdc, 6d9bd0390c, 150004c37e, c005f0f2cc.
- Tests: [RoomHeader.test.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.test.tsx) ("message search",
  "labels a disabled call button's tooltip with the reason it gives");
  [Headers.test.browser.ts](../apps/web/src/telement/Headers.test.browser.ts) "room header"; Playwright
  [room-header.spec.ts](../apps/web/playwright/e2e/room/room-header.spec.ts).

**Mobile notes:**

- A phone's navigation bar fits two or three actions. Telegram for iOS shows the avatar at the end and the name in the
  middle, with calls and search in the info page and the "…" menu; Telegram for Android shows call and "⋮" actions.
  Proposal: the title and avatar open Room info; the bar shows the call button and an overflow menu with Search, Threads
  and People. Confirm the order with the owner.
- Use `toolbar` items on iOS and `TopAppBar` actions on Android, with 24dp/pt outline icons and the accent for an active
  state.
- Name every icon button (`contentDescription`, `accessibilityLabel`), including the disabled reason, which Android can
  announce through `stateDescription` and iOS through `accessibilityHint`.
- Document picture-in-picture is a browser API; on mobile, use the platform's picture-in-picture for calls (Android
  `PictureInPictureParams`, iOS `AVPictureInPictureController`); check how Element X shows Element Call in
  picture-in-picture.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-006 Room header encryption status

**What:** Because Telement's composer shows no encryption indicators, the room header shows them all: a gray lock for
unencrypted rooms and, in encrypted group rooms, whether the members are verified.

**Behavior:**

- After the room's name, in this order (`RoomEncryptionStatusIcon` and upstream icons):
    - DMs: the person's custom status text (TL-ROM-019), then upstream's verified shield or untrusted warning for the
      DM.
    - Public group rooms: upstream's globe, now gray.
    - Encrypted rooms whose history is shared: upstream's 16px history icon, now gray, tooltip from
      `room|header|shared_history_tooltip`; world-readable: upstream's 16px solid user-profile icon, now gray, tooltip
      from `room|header|world_readable_history_tooltip`.
    - Any unencrypted room: a 16px "lock off" icon in the secondary icon gray with the tooltip "Messages in this room
      are not end-to-end encrypted" (on the right).
    - Encrypted group rooms whose members are all verified: a 16px verified shield (upstream's verified green) with the
      tooltip "Verified"; with an unverified identity: a 16px solid error icon in the warning color with the tooltip
      "Untrusted".
    - Nothing while the encryption state is still unknown, and nothing for an encrypted group room in the normal state.
- Status icons that aren't actions are gray (`icon-secondary`): upstream drew the globe and the two history icons in
  the info blue.
- In an encrypted room, the user's own message that is queued, encrypting, sending, failed or cancelled is never marked
  as not encrypted: it is encrypted only when its turn to send comes, so until then it carries no encryption shield.
- The composer's lock and Element's composer encryption hints are gone (TL-CMP-001).

**Data and interop:** None (local presentation only); the states come from upstream's encryption and verification state.

**Settings:** None.

**Desktop reference:**

- [RoomEncryptionStatusIcon.tsx](../apps/web/src/telement/room/RoomEncryptionStatusIcon.tsx),
  [RoomHeader.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.tsx),
  [EventTileE2eState.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileE2eState.ts)
- TELEMENT.md
  [One emoji / stickers / GIF drawer and the composer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer)
  (Layout); decision log 2026-11-11; [upstream merge log](../TELEMENT.md#upstream-merge-log) v1.12.36.
- Tests: [RoomEncryptionStatusIcon.test.tsx](../apps/web/src/telement/room/RoomEncryptionStatusIcon.test.tsx);
  [RoomHeader.test.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.test.tsx) "shows a globe in the
  secondary gray, as it is a status rather than an action".

**Mobile notes:**

- Put the icons after the title in the navigation bar (a custom `principal` toolbar item on iOS, the `TopAppBar` title
  slot on Android), 16pt/dp, with accessibility labels that read the tooltip text.
- Element X shows encryption and verification in room details and on messages (general knowledge, not covered by the
  research); a Telement port should add the header icons, since its composer shows none either.
- Long-pressing or tapping an icon can show the tooltip text as a short toast or popover, since touch has no hover.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-007 Pinned messages banner and card

**What:** Pinned messages keep Element's banner and list, restyled after Telegram's pinned bar and pinned list: a banner
on the header's edge with a tilted pin, and a list whose "Unpin all messages" is a row docked at its bottom.

**Behavior:**

- Pinning and unpinning are in the message menu (right-click, TL-TML-019) as "Pin" and "Unpin"; a pinned message in
  bubbles shows the tilted pin before its time (TL-TML-010).
- Banner, under the room header (and under the message player pane when it shows, TL-MED-023):
    - 12px side padding, so its accent position line sits under the header's avatar.
    - The pin is 16px (upstream 20px), tilted 45° (−45° right to left) like the room list's pinned mark, padded to the
      20px box of the other icons.
    - While the message it shows is hovered the banner fills with the rows' hover gray, and a step deeper while pressed;
      its accent title takes the accent's step for gray on those fills.
    - A click jumps to the pinned message, highlighted, and records the jump so jump to bottom first offers "Back to
      where you were" (TL-TML-024); the banner then moves on to the next pin, as upstream cycles.
    - Its end button opens or closes the Pinned messages page of Room info (upstream "View all" and "Close list").
- Pinned messages card (a page of Room info):
    - Title "1 pinned message", "N pinned messages" or, with none, "Pinned messages" (sentence case,
      `right_panel|pinned_messages|header` in `overrides.en.json`), on the card header (TL-ROM-002).
    - Each pin: the sender's 32px avatar, the name 8px after it (as in the member list), and a "…" menu as a 24px icon
      in a 36px button that hangs 6px above and below the sender's line so the text doesn't move. Its menu's "View in
      timeline" jumps like the banner, recording "Back to where you were".
    - Pictures and round video messages in the card are at most 150px (video notes otherwise 280px, TL-MED-018).
    - Empty: title "Pin important messages so that they can be easily discovered", description "Right-click a message
      and choose “Pin” to add it here." (`telement|right_panel|pinned_messages|empty_description`).
    - "Unpin all messages", shown to people who may unpin: a full-width row docked at the card's bottom, as tall as the
      composer beside it with one line of text (1px plus the composer's one-line height, 51px at the default font size,
      following the font size), with a 1px line above it, its label 15px semibold in the accent. It fills gray on hover
      and press (label in the accent's step for gray) and draws its focus ring inside itself. The list of pins scrolls
      above it.
    - Its confirmation is a 400px dialog, "Unpin all messages?", "Make sure that you really want to remove all pinned
      messages. This action can’t be undone.", with the shared footer: Cancel, then Continue in red (TL-FND-037).
      Upstream stacked two full-width buttons.

**Data and interop:** Upstream: the room state event `m.room.pinned_events` with `{"pinned": ["$eventId", …]}`, which
needs the power level to send that state event. Unpin all writes an empty `pinned` list. New string
`telement|right_panel|pinned_messages|empty_description`.

**Settings:** None.

**Desktop reference:**

- [PinnedMessageBanner.tsx](../apps/web/src/components/views/rooms/PinnedMessageBanner.tsx),
  [PinnedMessagesCard.tsx](../apps/web/src/components/views/right_panel/PinnedMessagesCard.tsx),
  [PinnedEventTile.tsx](../apps/web/src/components/views/rooms/PinnedEventTile.tsx),
  [UnpinAllDialog.tsx](../apps/web/src/components/views/dialogs/UnpinAllDialog.tsx)
- [_PinnedMessageBanner.pcss](../apps/web/res/css/views/rooms/_PinnedMessageBanner.pcss),
  [_PinnedMessagesCard.pcss](../apps/web/res/css/views/right_panel/_PinnedMessagesCard.pcss),
  [_PinnedEventTile.pcss](../apps/web/res/css/views/rooms/_PinnedEventTile.pcss),
  [_UnpinAllDialog.pcss](../apps/web/res/css/views/dialogs/_UnpinAllDialog.pcss)
- TELEMENT.md [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Right panel),
  [Video messages](../TELEMENT.md#video-messages-round-video-notes); decision log 2026-11-19, 2026-11-24, 2026-12-02.
- Tests: [PinnedMessageBanner.test.tsx](../apps/web/src/components/views/rooms/PinnedMessageBanner.test.tsx) "draws the
  pin at 16px, as the room list does";
  [PinnedMessagesCard.test.tsx](../apps/web/src/components/views/right_panel/PinnedMessagesCard.test.tsx);
  [UnpinAllDialog.test.tsx](../apps/web/src/components/views/dialogs/UnpinAllDialog.test.tsx) "ends in the dialog
  footer, Cancel before the action";
  [UnpinAll.test.browser.ts](../apps/web/src/telement/right-panel/UnpinAll.test.browser.ts);
  [PinnedBanner.test.browser.ts](../apps/web/src/telement/PinnedBanner.test.browser.ts);
  [RightPanel.test.browser.ts](../apps/web/src/telement/RightPanel.test.browser.ts) "pinned messages"; Playwright
  [pinned-messages.spec.ts](../apps/web/playwright/e2e/pinned-messages/pinned-messages.spec.ts) "should be able to pin
  and unpin from the message menu".

**Mobile notes:**

- Telegram for iOS and Android have the same model (general knowledge, not covered by the research): a pinned bar
  under the chat header whose tap jumps to the pin and moves to the previous one, a list button that opens all pins,
  and "Unpin All Messages" as a bar at the bottom of that list. Follow it closely.
- Element X has a pinned messages banner and list (not covered by the research; check the current state before building
  on it).
- The empty-state text must say "Long-press a message and choose “Pin” to add it here." on touch screens.
- The docked Unpin all row should match the height of the mobile composer bar beside it, and respect the bottom safe
  area.
- Map the confirmation to a native alert (`AlertDialog`, SwiftUI `.alert`/`confirmationDialog`) with Cancel and a
  destructive "Unpin all".

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-008 Space panel

**What:** The space panel (the column of spaces at the far start) takes the room list's selection plate, Telegram's
folder sidebar look, and a user menu that keeps clear of the space badges.

**Behavior:**

- Hovering a space, or opening its "…" menu, fills it in the room list's hover gray (`bg-action-tertiary-hovered`);
  pressing fills it a step deeper (`bg-action-secondary-pressed`), and pressing its "…" presses only that.
- The selected space is a solid plate in the selection color (`--tl-color-bg-selection`, `-hovered`, `-pressed` in
  `tokens.css`: light #2481cc, #1470b5, #045f9f; light high contrast #015d9c, #05538a, #034474; dark #3d6a97, #46739f,
  #4f7ca7; dark high contrast #2b5784, #33608c, #3b6994), with its name and icons white, as the selected chat
  (TL-LST-005). Upstream used a gray background or a 3px border around the collapsed avatar.
- The selected space's unread badge is inverted: white with the plate's color for its text, ringed in the plate's color
  in light themes and in the panel's color in dark themes, so it doesn't vanish on the plate.
- Home, the other meta spaces and "+" (Create a space) draw 24px icons in 32px tiles (upstream about 18px). The "+" is
  in the secondary icon gray, darkening on hover.
- Counters are the room list's 20px badges with 11px digits and a 2px ring cut out of the avatar in the panel's color,
  2px inside the avatar's corner. They don't grow with the font size, since the 32px tiles don't; the room list's do.
- The user avatar (36px) is centered on the 68px collapsed panel's axis, 16px from its edge, and gets a 40px circle of
  the hover gray on hover and while its menu is open (the pressed fill while pressed); its focus ring goes around the
  avatar outside that circle.
- The user menu opens at the collapsed panel's edge, 8px further than Compound puts it, clear of the space badges, and
  hides the display name it would cover. In the menu the name, status (TL-ROM-019) and Matrix ID sit 4px apart, the ID
  drawn as typed; its rows are the app's 32px menu rows with 16px icons and 4px insets; its separators span the row
  highlights. Its Feedback item is gone (TL-FND-017).
- The Threads and Settings rows under the spaces end where the spaces' highlights end, leaving room for the scrollbar;
  collapsed, their circles stay centered.
- The spaces' scroll area starts 4px higher so the first space's focus ring and its badge's ring aren't clipped, and
  keeps 16px scroll padding so a space scrolled into view by the keyboard stays clear of the fades.
- A space opens as the primary mouse button goes down (TL-LST-017); buttons with their own action, such as "+", act on
  click.
- The Settings button at the bottom opens Settings directly (TL-SET-008).
- The space panel's and the home button's context menus use the app's standard menu geometry rather than upstream's
  compact one.

**Data and interop:** None (local presentation only).

**Settings:** Upstream's Sidebar settings (which spaces to show, "Show all rooms" in Home), shown as switches
(TL-SET-018).

**Desktop reference:**

- [_SpacePanel.pcss](../apps/web/res/css/structures/_SpacePanel.pcss),
  [SpacePanel.tsx](../apps/web/src/components/views/spaces/SpacePanel.tsx),
  [SpaceTreeLevel.tsx](../apps/web/src/components/views/spaces/SpaceTreeLevel.tsx),
  [UserMenu.tsx](../packages/shared-components/src/menus/UserMenu/UserMenu.tsx),
  [UserMenu.module.css](../packages/shared-components/src/menus/UserMenu/UserMenu.module.css),
  [tokens.css](../packages/shared-components/src/telement/tokens.css) (the selection colors)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Room list rows, Opening chats, Settings button);
  [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Space panel); decision log 2026-11-13, 2026-11-18,
  2026-11-23; commits ccd86bbb0e, e99a1eb88d, 6060d64885, 2b9e114311 and "End the space panel's Threads and Settings
  rows where the spaces' highlights end".
- Tests: [SpacePanel.test.browser.ts](../apps/web/src/components/views/spaces/SpacePanel.test.browser.ts);
  [SpacePanel.test.tsx](../apps/web/src/components/views/spaces/SpacePanel.test.tsx);
  [UserMenuInsets.test.tsx](../packages/shared-components/src/menus/UserMenu/UserMenuInsets.test.tsx); stories
  "Menus/UserMenu" (Open, WithStatusOpen); Playwright
  [spaces.spec.ts](../apps/web/playwright/e2e/spaces/spaces.spec.ts).

**Mobile notes:**

- Element X shipped spaces: a Spaces tab with discovery, creating spaces, admin management and a space filter in the
  chat list.
- Telegram's mobile apps show folders as tabs over the chat list (Telegram for Android moved its main navigation to a
  bottom bar in February 2026); only desktop offers the sidebar. A phone port should show spaces as a horizontal tab
  strip or filter over the chat list, with the selected one in the selection color, and keep the badges inverted on it.
  This is a design choice to confirm with the owner.
- Tablets can keep a narrow space rail (Compose `NavigationRail`, iPad sidebar).
- On touch, open a space on tap; the "…" menu becomes a long-press menu.
- Counters on tabs should keep a fixed size, as here, even with large Dynamic Type or font scale, or the strip
  overflows.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-009 Space info

**What:** "Space info" in a space's menus shows the space's own room info (topic, settings, Report room) beside the
space's home, from any room.

**Behavior:**

- "Space info" (`telement|space_menu|space_info`, info icon) sits right under "Space home" in both of a space's menus:
  the space panel's context menu and the room list header's space menu.
- Choosing it opens the space's home and opens Room info for the space in the right panel beside it (`showSpaceInfo`),
  replacing the space's People pane if it was open, and keeping Room info open if it already was.
- The pane, its header buttons and the name button's label are titled "Space info" (`telement|right_panel|space_info`)
  for a space, "Room info" otherwise (`getRoomInfoTitle`).
- The room list header's space menu has no title row repeating the space's name it opens from; it is named only for
  assistive technology. Order: Space home, Space info, Invite, Preferences, Space settings.
- The space panel's context menu order: Space home, Space info, Invite, Explore rooms (or "Manage & explore rooms"),
  Preferences, developer tools when enabled, Settings, Leave space; then a group titled "Add" under a separator, its
  title a 32px row in 13px semibold secondary text, holding Room, Video room (where video rooms are on) and Space.
  Upstream's menu had a compact layout and no Space info.
- Keyboard: Space info is reached from Space home with the down arrow and chosen with Enter.

**Data and interop:** None (local presentation only). New strings `telement|space_menu|space_info`,
`telement|right_panel|space_info`.

**Settings:** None.

**Desktop reference:**

- [showSpaceInfo.ts](../apps/web/src/telement/spaces/showSpaceInfo.ts),
  [SpaceContextMenu.tsx](../apps/web/src/components/views/context_menus/SpaceContextMenu.tsx),
  [SpaceMenuView.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/menu/SpaceMenuView.tsx),
  [getRoomInfoTitle.ts](../apps/web/src/telement/right-panel/getRoomInfoTitle.ts),
  [_SpacePanel.pcss](../apps/web/res/css/structures/_SpacePanel.pcss) (the Add group's title)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Side panes); decision log 2026-11-19, 2026-11-26.
- Tests: [SpaceContextMenu.test.tsx](../apps/web/src/components/views/context_menus/SpaceContextMenu.test.tsx) "Space
  info (Telement)";
  [SpaceMenuView.test.tsx](../packages/shared-components/src/room-list/RoomListHeaderView/menu/SpaceMenuView.test.tsx);
  [RoomHeader.test.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.test.tsx) "names its room info
  buttons Space info in a space, as the pane is titled there";
  [RoomSummaryCardView.test.tsx](../apps/web/src/components/views/right_panel/RoomSummaryCardView.test.tsx) "is titled
  Space info for a space".

**Mobile notes:**

- On phones, Space info is the space's details screen, reached from the space's long-press menu or a tap on its header.
  Element X has space administration screens to restyle.
- Keep the menu order above, with Space info right under Space home.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-010 Empty space home

**What:** A space with no rooms shows the shared empty state instead of an empty list, offering to add or create rooms
to people who may.

**Behavior:**

- Shown under the space home's header when the space has no rooms besides itself, there is no search text, nothing more
  can be loaded and there is no error.
- The panel-size empty state (TL-FND-038): the room icon in a 56px tile, the title "No rooms yet"
  (`telement|space_home|empty_title`), then:
    - for people who may add rooms: "Add an existing room or create a new one." with two secondary 36px buttons stacked
      at the text's width, "Add existing room" (plus icon) and "New room" (room icon, only where creating rooms isn't
      disabled by `UIComponent.CreateRooms`);
    - for others: "Rooms added to this space will appear here." without buttons.
- The hierarchy's bulk buttons (Remove, Mark as suggested) are hidden while the list has no rooms to select. A search
  that finds nothing keeps upstream's "No results" text, also without the bulk buttons.
- The empty state sits centered under the header, its tile 44px below the header's buttons.
- New room creates the room in the space and refreshes the hierarchy.

**Data and interop:** None beyond upstream's space hierarchy (`m.space.child` / `m.space.parent`). New strings
`telement|space_home|empty_title`, `empty_description`, `empty_description_no_rights`.

**Settings:** None.

**Desktop reference:**

- [SpaceHomeEmptyState.tsx](../apps/web/src/telement/spaces/SpaceHomeEmptyState.tsx),
  [_SpaceHomeEmptyState.pcss](../apps/web/res/css/telement/_SpaceHomeEmptyState.pcss),
  [SpaceHierarchy.tsx](../apps/web/src/components/structures/SpaceHierarchy.tsx)
- TELEMENT.md [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Empty states); decision log 2026-11-23.
- Tests: [SpaceHierarchy.test.tsx](../apps/web/src/components/structures/SpaceHierarchy.test.tsx) "in a space without
  rooms"; [SpaceHome.test.browser.ts](../apps/web/src/telement/SpaceHome.test.browser.ts) "centers an empty space's
  empty state under the header, its tile 44px below the header's buttons"; story "Telement/Core/EmptyStateView"
  PanelWithActions.

**Mobile notes:**

- Use the same empty state on the space's screen, with full-width buttons on phones. SwiftUI's `ContentUnavailableView`
  and a Compose column with an icon tile, title and buttons map directly.
- Element X lets admins manage spaces (research: Element's 2026-03-30 spaces post); whether it has an "add existing
  room" flow to reuse for the two buttons is not covered by the research.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-011 Create a space as a popover

**What:** "Create a space" opens as a popover beside the space panel's "+" button rather than a dimming modal, laid out
like a dialog.

**Behavior:**

- A popover beside the "+" (`SpaceCreateMenu`): 4px from the panel's end, level with the button, moved up as far as it
  takes to fit the window with at least 8px from its edges, and scrolling inside when the window is too short. Width:
  480px, or less in a narrow window. It follows the button as the window resizes.
- It dims nothing and leaves the macOS title bar free: the area that closes it on an outside click starts under the
  space panel's top (`--space-panel-top`), so the title bar still drags the window.
- Escape or a click outside closes it at either step; it has no close button. While it is open the "+" is labeled
  "Cancel" (upstream).
- Laid out as a dialog: 24px content edges, the title (Compound `heading-sm`, 20px semibold) 16px from the top, corners
  of 8px plus 24px.
- Step 1, "Create a space": an explainer, then two option cards, "Public" and "Private" (`SpacePillButton`), as wide as
  the content, their titles 15px semibold (upstream 17px), outlined in the field border color; then "Search for public
  spaces" where the server supports it.
- Step 2: a back button (chevron) 16px from the top and start on the title's line, the title 8px after it ("Your public
  space" or "Your private space"), the form (avatar, name, address for public spaces, topic), and "Create" as a primary
  button at the end.

**Data and interop:** Upstream space creation (`m.room.create` with `type: "m.space"`, and the join rule and visibility
chosen).

**Settings:** None.

**Desktop reference:**

- [SpaceCreateMenu.tsx](../apps/web/src/components/views/spaces/SpaceCreateMenu.tsx),
  [usePlacementBesideSpacePanel.ts](../apps/web/src/telement/spaces/usePlacementBesideSpacePanel.ts),
  [_SpaceCreateMenu.pcss](../apps/web/res/css/views/spaces/_SpaceCreateMenu.pcss),
  [_SpacePillButton.pcss](../apps/web/res/css/structures/_SpacePillButton.pcss),
  [SpacePanel.tsx](../apps/web/src/components/views/spaces/SpacePanel.tsx)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Create a space); decision log 2026-11-24.
- Tests: [SpaceCreateMenu.test.tsx](../apps/web/src/components/views/spaces/SpaceCreateMenu.test.tsx) "closes on Escape
  or a click outside, as the other menus do, at either step" and "opens beside the button of the space panel that opened
  it, and follows it as the window resizes";
  [SpaceCreateMenu.test.browser.ts](../apps/web/src/components/views/spaces/SpaceCreateMenu.test.browser.ts);
  [SpacePanel.test.tsx](../apps/web/src/components/views/spaces/SpacePanel.test.tsx) "opens the menu beside the create
  space button"; Playwright [spaces.spec.ts](../apps/web/playwright/e2e/spaces/spaces.spec.ts).

**Mobile notes:**

- A popover beside a sidebar button has no phone equivalent: present the two steps as a sheet (iOS `.sheet` with a
  `NavigationStack` for the back step and medium/large detents; Android `ModalBottomSheet` or a full-screen dialog).
  Swipe down or the system back closes it, matching Escape.
- Element X can create spaces; restyle its flow with the Public/Private cards and the 15pt/sp semibold titles.
- Telegram's nearest flow is "New Channel"/"New Group" from the compose menu.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-012 Explore rooms

**What:** Explore rooms (the search dialog's public rooms filter) lists public rooms as Telegram-style two-line rows and
never shows a raw room ID.

**Behavior:**

- Each public room or space is a 52px two-line row: a 36px avatar 8px from the row's edges (upstream 24px), the name
  over the room's address.
- The second line shows the room's canonical alias only when it has one; a room without one shows no second line rather
  than its `!roomId:server`. The row's `aria-describedby` points at the alias only when there is one.
- The "Suggestions" title above the public rooms is hidden while the search finds none (and there is no error), but
  still names the group for assistive technology; the server picker stays at the end of the line.
- Results get the same pointer and keyboard selection as the rest of the search dialog (TL-ROM-013).

**Data and interop:** Upstream room directory (`/publicRooms`) on the servers in the server picker; Desktop's config
lists `matrix.org` and `gitter.im` (`room_directory.servers`).

**Settings:** None.

**Desktop reference:**

- [PublicRoomResultDetails.tsx](../apps/web/src/components/views/dialogs/spotlight/PublicRoomResultDetails.tsx),
  [SpotlightDialog.tsx](../apps/web/src/components/views/dialogs/spotlight/SpotlightDialog.tsx),
  [_SpotlightDialog.pcss](../apps/web/res/css/views/dialogs/_SpotlightDialog.pcss),
  [config.json](../apps/desktop/telement/release/config.json)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Explore rooms); decision log 2026-11-19; commits
  4bca23bd78, 43009ef606.
- Tests:
  [PublicRoomResultDetails.test.tsx](../apps/web/src/components/views/dialogs/spotlight/PublicRoomResultDetails.test.tsx);
  [SpotlightDialog.test.tsx](../apps/web/src/components/views/dialogs/spotlight/SpotlightDialog.test.tsx) "draws a
  public room as a two-line row with a 36px avatar, described by no raw room ID" and "hides the public rooms'
  Suggestions title when the search finds none, keeping the server picker";
  [SpotlightDialog.test.browser.ts](../apps/web/src/components/views/dialogs/spotlight/SpotlightDialog.test.browser.ts);
  Playwright [room-directory.spec.ts](../apps/web/playwright/e2e/room-directory/room-directory.spec.ts).

**Mobile notes:**

- On phones Explore rooms is a full-screen search (the chat list search's public rooms results, TL-LST-020). Use the
  same two-line rows with 36pt/dp avatars and the alias only when present.
- Element X has room directory search (not covered by the research; check it); restyle its rows.
- Server choice can live in a menu in the navigation bar.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-013 Search dialog (Ctrl/Cmd+K)

**What:** Element's search dialog stays on Ctrl/Cmd+K as Telegram's quick switcher, with the room list's room menu, one
shared highlight for the pointer and the keyboard, and a recently viewed strip that scrolls sideways.

**Behavior:**

- Ctrl+K (Cmd+K on macOS) opens it, as Telegram's ⌘K opens its quick switcher; the chat list's own search field is
  separate (TL-LST-019).
- A room result's "…" button opens the room list's menu (TL-LST-014), Notifications submenu included, so the result has
  no bell of its own. Clicking the "…" doesn't open the room. A space result keeps the space menu (TL-ROM-009).
- The pointer moves the selection: moving over an option selects it, so only the selected option is ever filled and
  Enter opens the option under the pointer; the arrow keys continue from there.
- Public rooms are 52px two-line rows (TL-ROM-012).
- Recently viewed: the rooms viewed lately other than the open one, as 58px tiles in one row that scrolls sideways with
  a trackpad or a mouse wheel (the wheel's vertical movement scrolls it, until it reaches its end; Shift and Ctrl keep
  their browser meaning) without a scrollbar; it isn't a Tab stop of its own, and the arrow keys move through it. The
  section is left out when it would be empty.
- Avatars show no offline notch (TL-FND-045).
- Rooms that hold sticker packs are never results (TL-LST-023).
- The keyboard hint's arrow keys are drawn as icons in square keys.
- The dialog keeps its own size (60vw, at most 704px), with corners concentric with its options and a 16px inset.

**Data and interop:** Upstream data only, shared with the chat list search (TL-LST-020):

- Recently viewed is upstream's breadcrumbs (`BreadcrumbsStore`, the `breadcrumb_rooms` setting): global account data
  `im.vector.setting.breadcrumbs` with `{"recent_rooms": ["!roomId", …]}`, read from the legacy
  `im.vector.riot.breadcrumb_rooms` (`{"rooms": […]}`) when the new type is missing.
- Recent searches are upstream's `SpotlightSearch.recentSearches` (account level, room IDs, most recent first),
  stored as that key inside the `im.vector.web.settings` account data.

**Settings:** None.

**Desktop reference:**

- [SpotlightDialog.tsx](../apps/web/src/components/views/dialogs/spotlight/SpotlightDialog.tsx),
  [Option.tsx](../apps/web/src/components/views/dialogs/spotlight/Option.tsx),
  [TooltipOption.tsx](../apps/web/src/components/views/dialogs/spotlight/TooltipOption.tsx),
  [RoomResultContextMenus.tsx](../apps/web/src/components/views/dialogs/spotlight/RoomResultContextMenus.tsx),
  [scrollSidewaysOnWheel.ts](../apps/web/src/telement/search-dialog/scrollSidewaysOnWheel.ts),
  [_SpotlightDialog.pcss](../apps/web/res/css/views/dialogs/_SpotlightDialog.pcss)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Chat list search, Keyboard); decision log 2026-11-16,
  2026-11-23, 2026-11-24.
- Tests: [SpotlightDialog.test.tsx](../apps/web/src/components/views/dialogs/spotlight/SpotlightDialog.test.tsx)
  ("recently viewed rooms", "should select the option the pointer moves over, so the arrow keys and Enter go on from the
  one selection", "should not find rooms that hold sticker packs");
  [RoomResultContextMenus.test.tsx](../apps/web/src/components/views/dialogs/spotlight/RoomResultContextMenus.test.tsx);
  [scrollSidewaysOnWheel.test.browser.ts](../apps/web/src/telement/search-dialog/scrollSidewaysOnWheel.test.browser.ts);
  Playwright [spotlight.spec.ts](../apps/web/playwright/e2e/spotlight/spotlight.spec.ts).

**Mobile notes:**

- Phones have no quick switcher; the chat list's search (TL-LST-019, TL-LST-020) covers it. Telegram's mobile search
  shows a sideways-scrolling row of frequent chats above the results, which matches this dialog's recently viewed strip;
  reuse the same strip there.
- With a hardware keyboard (iPad, Android tablets and Chromebooks), register Cmd/Ctrl+K to focus the chat list search
  (`UIKeyCommand` or SwiftUI `.keyboardShortcut`, Compose `onKeyEvent`).
- Element X's global search uses a local index (TL-LST-022); its room results need the long-press room menu of
  TL-LST-014.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-014 Forward and New message dialogs

**What:** The Forward dialog, the New message (start chat) and invite dialogs and Add existing rooms share Telegram-like
52px two-line rows with 36px avatars; Forward sends with a paper plane on the selected row.

**Behavior:**

- Forward dialog (640px list dialog, 24px content edge):
    - Rows: 52px, the 36px avatar 8px from the row's start, top and bottom, the room's name (15px) over its details
      (13px secondary, such as its space), the row highlight reaching 8px outside the content edge.
    - The pointer and the arrow keys move one selection: moving over a row selects it, and a row with keyboard focus
      passes the focus along. Only the selected row is filled (the pressed fill); Enter sends to it.
    - The send button is a 36px circle around a 24px accent paper plane (mirrored right to left), named "Send" by its
      tooltip; where a pointer can hover it shows only on the selected or focused row, and always for keyboard and
      screen reader users. After sending, the row's state ("Sent", or the failure) takes its place and stays.
    - The message preview above the list is inert (no Tab stops, no action bar), drawn in the timeline's layout so a
      bubble preview looks as in the room.
    - Lists only joined rooms that aren't spaces or sticker pack rooms (TL-LST-023).
- New message (Element's Start chat; the compose menu's item is also "New message", TL-LST-018):
    - Titled "New message", the same text as the room list's item that opens it (upstream "Direct Messages").
    - 640px wide; as tall as its content up to 600px, fixed at 600px while it lists suggestions or shows the invites'
      progress, so it doesn't jump.
    - Suggestions are 52px rows with 36px avatars (upstream 32px), 8px padding, no dividers, highlights 8px outside the
      content edge; section headers 13px semibold secondary; addresses drawn as typed. The Go button stays beside the
      editor's first row as the picked people wrap.
    - The same rows serve inviting people to a room.
- Add existing rooms (to a space): the same 52px rows with 36px avatars, under a 19.5px heading line; it ends in the
  shared dialog footer (TL-FND-037) with its prompt at the start and "Add" as a text button, disabled until a room is
  chosen; sticker pack rooms are left out.

**Data and interop:** Upstream: forwarding sends the message's content again as a new event in the chosen room; New
message creates a DM (`m.direct` account data) or reuses one; invites are `m.room.member` with `membership: "invite"`.

**Settings:** None.

**Desktop reference:**

- [ForwardDialog.tsx](../apps/web/src/components/views/dialogs/ForwardDialog.tsx),
  [_ForwardDialog.pcss](../apps/web/res/css/views/dialogs/_ForwardDialog.pcss),
  [InviteDialog.tsx](../apps/web/src/components/views/dialogs/InviteDialog.tsx),
  [DMRoomTile.tsx](../apps/web/src/components/views/dialogs/invite/DMRoomTile.tsx),
  [_InviteDialog.pcss](../apps/web/res/css/views/dialogs/_InviteDialog.pcss),
  [AddExistingToSpaceDialog.tsx](../apps/web/src/components/views/dialogs/AddExistingToSpaceDialog.tsx),
  [_AddExistingToSpaceDialog.pcss](../apps/web/res/css/views/dialogs/_AddExistingToSpaceDialog.pcss),
  [RichItem.module.css](../packages/shared-components/src/core/rich-list/RichItem/RichItem.module.css)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Keyboard, English text); decision log 2026-11-19,
  2026-11-21, 2026-11-23.
- Tests: [ForwardDialog.test.tsx](../apps/web/src/components/views/dialogs/ForwardDialog.test.tsx);
  [ForwardDialog.test.browser.ts](../apps/web/src/telement/ForwardDialog.test.browser.ts);
  [InviteDialog.test.tsx](../apps/web/src/components/views/dialogs/InviteDialog.test.tsx) "should title a new chat like
  the room list's item that opens it";
  [AddExistingToSpaceDialog.test.tsx](../apps/web/src/components/views/dialogs/AddExistingToSpaceDialog.test.tsx);
  [RichItem.test.tsx](../packages/shared-components/src/core/rich-list/RichItem/RichItem.test.tsx);
  [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts); stories "Core/RichItem" (Default,
  Selected); Playwright [invite-dialog.spec.ts](../apps/web/playwright/e2e/invite/invite-dialog.spec.ts).

**Mobile notes:**

- Telegram's mobile Forward is a sheet listing chats with a search bar; tapping a chat selects it and a send button
  appears, with multi-select. Map the Forward dialog to that sheet (`ModalBottomSheet`, SwiftUI `.sheet` with detents),
  tap to select and a paper-plane send button.
- Element X can forward messages (the research confirms forwarding media from Android's viewer, #5622) and start chats
  (general knowledge); restyle its pickers with 52pt/dp rows and 36pt/dp avatars.
- The preview stays non-interactive.
- "New message" should open from the chat list's compose button, as in Telegram ("New Message" on iOS).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-015 Report dialogs

**What:** Report message and Report room share one form: the reason in the shared field with its label on its border,
help under it, and the extra option as a switch row.

**Behavior:**

- Report message: the reason in the shared field (TL-FND-039) as a textarea labeled "Reason" on its top border, then a
  switch row "Ignore user" with the help "Hide all current and future messages from this user." (upstream: a checkbox
  with "Check if you want to …"). Off by default.
- Report room: the reason field labeled "Describe the reason", the help "Report this chat to your account provider. If
  the messages are encrypted, your account provider will not be able to read them." 4px under it in 13px secondary text,
  then the switch row "Leave room".
- Spacing: each part 16px under the one before, as stacked fields; an error sits 4px under the field or help.
- Both end in the shared footer with Cancel and "Send report".

**Data and interop:** Upstream: Report message calls `POST /rooms/{roomId}/report/{eventId}` (score −100, the reason)
and, with the switch on, adds the sender to `m.ignored_user_list`; Report room calls `POST /rooms/{roomId}/report` with
the reason (MSC4151) and, with the switch on, leaves the room.

**Settings:** None.

**Desktop reference:**

- [ReportEventDialog.tsx](../apps/web/src/components/views/dialogs/ReportEventDialog.tsx),
  [ReportRoomDialog.tsx](../apps/web/src/components/views/dialogs/ReportRoomDialog.tsx),
  [_ReportRoomDialog.pcss](../apps/web/res/css/views/dialogs/_ReportRoomDialog.pcss)
- TELEMENT.md decision log 2026-11-23 ("report dialogs share one form").
- Tests: [ReportEventDialog.test.tsx](../apps/web/src/components/views/dialogs/ReportEventDialog.test.tsx);
  [ReportRoomDialog.test.tsx](../apps/web/src/components/views/dialogs/ReportRoomDialog.test.tsx).

**Mobile notes:**

- Use a form screen or sheet with a multi-line text field and a `Toggle`/`Switch` row, as Telegram's report flow uses a
  reason list and a comment field.
- Element X has report content and report room flows (general knowledge, not covered by the research); restyle them to
  this order.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-016 Poll history dialog

**What:** Room info's Polls opens the poll history dialog, which replaces the removed room settings Polls tab and
filters with the room list's chips.

**Behavior:**

- Opened from Room info's "Polls" row (TL-ROM-001); the room settings dialog has no Polls tab any more (TL-SET-023).
- Titled "Polls" on the close button's line like every dialog (upstream had no dialog title and a larger heading of its
  own); the list starts 16px under the title.
- 640px list dialog (TL-FND-036).
- Filter: "Active polls" and "Past polls" as the room list's 28px chips (outlined, 8px apart, the selected one filled),
  20px above the polls, instead of underlined labels.
- Each poll is marked with a 16px poll icon in the secondary icon gray (upstream 14px in a faint gray).
- Opening a poll shows its detail with a heading and the way back to the list (upstream).

**Data and interop:** Upstream: the dialog reads `m.poll.start` (`org.matrix.msc3381.poll.start`) events and their
responses and ends from the room's timeline (TL-ROM-021).

**Settings:** None.

**Desktop reference:**

- [PollHistoryDialog.tsx](../apps/web/src/components/views/dialogs/PollHistoryDialog.tsx),
  [PollHistory.tsx](../apps/web/src/components/views/polls/pollHistory/PollHistory.tsx),
  [_FilterTabGroup.pcss](../apps/web/res/css/components/views/elements/_FilterTabGroup.pcss),
  [_PollListItem.pcss](../apps/web/res/css/components/views/dialogs/polls/_PollListItem.pcss),
  [_PollHistory.pcss](../apps/web/res/css/views/polls/pollHistory/_PollHistory.pcss),
  [_common.pcss](../apps/web/res/css/_common.pcss) (640px list dialogs)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Settings tabs); decision log 2026-11-23; commits
  b62ea39587, dd3d929099.
- Tests: [PollHistory.test.tsx](../apps/web/src/components/views/polls/pollHistory/PollHistory.test.tsx);
  [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) "polls"; Playwright
  [polls.spec.ts](../apps/web/playwright/e2e/polls/polls.spec.ts).

**Mobile notes:**

- iOS Element X has `RoomPollsHistoryScreen`; restyle it with a segmented control or chips for Active and Past.
- On phones the dialog is a pushed screen from Room info.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-017 Leave dialogs

**What:** Leaving a room or a space asks "Leave <name>?" without quotes, and Leave room and Leave space are red rows
wherever they appear.

**Behavior:**

- The room leave confirmation is titled "Leave %(roomName)s?" and the space one "Leave %(spaceName)s?", without
  upstream's quotes (`leave_room_dialog|leave_room_title`, `leave_space_title`); the space leave dialog's own title
  gains the question mark (`space|leave_dialog_title`).
- The room confirmation keeps upstream's warnings (the last person here, the only administrator or moderator, a private
  or restricted room that can't be rejoined without an invite) and its "Leave" button, which is red when there is a
  warning; it uses the shared footer (TL-FND-037).
- The space leave dialog is a 480px form as tall as its content: its list of rooms to leave too scrolls between the
  title and the footer; its notes are 13px with the icon on the first line; its primary button is red.
- Leave room and Leave space are red text rows alone on their card in room and space settings (TL-SET-005, TL-SET-023,
  TL-SET-025), red rows in Room info (TL-ROM-002), and the last red item of the room list's menus (TL-LST-014).

**Data and interop:** Upstream leaving (`m.room.member` with `membership: "leave"`). English text in
`overrides.en.json`.

**Settings:** None.

**Desktop reference:**

- [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json),
  [MatrixChat.tsx](../apps/web/src/components/structures/MatrixChat.tsx) (the room leave confirmation),
  [LeaveSpaceDialog.tsx](../apps/web/src/components/views/dialogs/LeaveSpaceDialog.tsx),
  [_LeaveSpaceDialog.pcss](../apps/web/res/css/views/dialogs/_LeaveSpaceDialog.pcss),
  [DialogButtons.tsx](../apps/web/src/components/views/elements/DialogButtons.tsx)
- TELEMENT.md [Changing upstream code](../TELEMENT.md#changing-upstream-code) (Strings); decision log 2026-11-23;
  commits c13a1e28f9, f01b7958d5.
- Tests: [englishOverrides.test.ts](../apps/web/src/telement/i18n/englishOverrides.test.ts);
  [LeaveSpaceDialog.test.tsx](../apps/web/src/components/views/dialogs/LeaveSpaceDialog.test.tsx).

**Mobile notes:**

- Use the native destructive confirmation (iOS `confirmationDialog` or `.alert` with a `.destructive` button; Android
  `AlertDialog` with the error color for the confirm button), titled "Leave <name>?".
- Telegram's mobile apps confirm with "Leave group"/"Delete and leave" in red; keep Element's wording and warnings.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-018 Widgets and Element Call

**What:** Element Call and widgets work as in Element, minus everything that reports to Element: no analytics, crash
reporting or bug report settings reach Element Call, and its bug report capability is refused without asking.

**Behavior:**

- Element Call (embedded package `@element-hq/element-call-embedded` 0.30.1, brand "Element Call"): its widget URL
  carries none of upstream's `posthogUserId`, `posthogApiHost`, `posthogApiKey`, `sentryDsn`, `sentryEnvironment` or
  `rageshakeSubmitUrl` parameters, and the in-app React component gets no `posthog`, `sentry` or `rageshake` options.
- Element Call still asks for the capability to send and receive bug report requests. Upstream approved it for Element
  Call; Telement took it off that list and its widget driver drops it from both what was approved and what is missing,
  so it is refused without the permission prompt, which would otherwise hold up every call.
- `io.element.performance_metric` events are not sent into rooms (TL-DAT-015).
- Widget permission prompt: the "Remember my selection for this widget" switch on its own line, above the shared footer
  with "Decline all" and "Approve" (TL-FND-037); upstream put the switch and two filled buttons on one row.
- A widget's own dialog and the screen sharing picker are 640px wide (upstream 752px).
- Element's integration-manager sticker picker widget (`m.stickerpicker`) is gone, with its automatic approvals and its
  "open the integration manager" action (TL-STK-001). Room widgets granted the capability to send `m.sticker` still send
  stickers through the widget API.
- Jitsi: preferred domain `meet.element.io` (upstream's default, unchanged, to revisit). It is told only "light" or
  "dark" as the theme, as upstream does (Telement dropped the custom theme lookup along with custom themes). Its logs
  are no longer collected for bug reports.
- Video rooms and Element Call video rooms are enabled in Desktop's config (`feature_video_rooms`,
  `feature_element_call_video_rooms`), as in Element's.
- The status "On a call" (`org.matrix.msc4426.call`) is set while connected to an Element Call or Jitsi call
  (upstream `CallStatusListener`; TL-ROM-019).

**Data and interop:** Refused capabilities: `org.matrix.msc2762.send.event:org.matrix.rageshake_request` and
`org.matrix.msc2762.receive.event:org.matrix.rageshake_request`. Element Call itself is upstream MatrixRTC (call member
state events) and interoperates with Element Web, Element X and other Element Call clients. Config: upstream's
`SdkConfig` defaults `jitsi.preferred_domain` `meet.element.io` and `element_call.brand` "Element Call"; Telement
Desktop's `config.json` sets neither `jitsi` nor `element_call`, so the defaults apply.

**Settings:** None. Calls follow Settings › Voice & video (TL-SET-020).

**Desktop reference:**

- [ElementWidgetDriver.ts](../apps/web/src/stores/widgets/ElementWidgetDriver.ts) (`BUG_REPORT_CAPABILITIES`),
  [Call.ts](../apps/web/src/models/Call.ts), [WidgetMessaging.ts](../apps/web/src/stores/widgets/WidgetMessaging.ts),
  [WidgetCapabilitiesPromptView.tsx](../packages/shared-components/src/widgets/WidgetCapabilitiesPromptView/WidgetCapabilitiesPromptView.tsx),
  [jitsi/index.ts](../apps/web/src/vector/jitsi/index.ts), [SdkConfig.ts](../apps/web/src/SdkConfig.ts),
  [config.json](../apps/desktop/telement/release/config.json), [_common.pcss](../apps/web/res/css/_common.pcss)
- TELEMENT.md [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) (Element Call and timing metrics);
  decision log 2026-11-11, 2026-11-16, 2026-11-23; [upstream merge log](../TELEMENT.md#upstream-merge-log) v1.12.37-rc.1
  (#36147).
- Tests: [ElementWidgetDriver.test.ts](../apps/web/src/stores/widgets/ElementWidgetDriver.test.ts) "refuses to exchange
  bug report requests without asking the user"; [Call.test.ts](../apps/web/src/models/Call.test.ts);
  [WidgetCapabilitiesPromptView.test.tsx](../packages/shared-components/src/widgets/WidgetCapabilitiesPromptView/WidgetCapabilitiesPromptView.test.tsx)
  "puts the toggle on a line of its own, above the footer rather than at its start" and stories
  "Widgets/WidgetCapabilitiesPromptView" (Default, SomeDeclined, NotRemembered); Playwright
  [permissions-dialog.spec.ts](../apps/web/playwright/e2e/widgets/permissions-dialog.spec.ts),
  [element-call.spec.ts](../apps/web/playwright/e2e/voip/element-call.spec.ts).

**Mobile notes:**

- Element X embeds Element Call: Android loads a copy from its app assets at
  `https://appassets.androidplatform.net/element-call/index.html` (both apps updated it to 0.30.2 on 2026-12-17); native
  MatrixRTC calls are experimental behind Labs. A port should keep the embedded Element Call and make sure it passes no
  analytics, Sentry or rageshake settings: Element X Android's `BuildTimeConfig.kt` has PostHog and Sentry keys and a
  bug report URL to blank out. Where iOS keeps its analytics and Sentry settings is not covered by the research (iOS's
  fork guide skips them; its runtime settings are in `AppSettings.swift`), so check before forking.
- Refuse the `org.matrix.rageshake_request` capabilities in the port's widget driver for Element Call.
- Element X has no general widgets; room widgets and the permission prompt are Desktop-only until a port adds them.
- Element Call doesn't interoperate with Element Classic's Jitsi calls; Jitsi conferences stay Desktop-only.
- Ringing and in-call integration: iOS CallKit and Android `ConnectionService`/Telecom, as Element X does (check its
  current state).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-019 Presence and custom status

**What:** People's presence and custom status show as in Element, with Telegram's rule that offline people have no
presence mark; custom status is Element's MSC4426 status, which a port must read and write with the same profile fields.

**Behavior:**

- Presence (TL-FND-045): only people who are online, away (`unavailable`) or busy get a dot or notch (the member list
  also marks Element's `io.element.unreachable`), in the chat list, DM avatars, the room header, the member list, the
  search dialog and other dialogs. Offline and unknown presence show nothing; an offline DM avatar stays wrapped so
  coming online doesn't reload the image. The member list's presence icon renders nothing for an unknown state instead
  of throwing.
- Custom status (upstream, labs `feature_user_status`, on by default where the server supports MSC4429):
    - An emoji and a text, both required (upstream). The form starts on 😄, trims the text and stops typing at 30
      graphemes or 256 UTF-8 bytes, whichever comes first, keeping whole graphemes (`limitUserStatusInputText`).
      Reading another client's status, one with an empty or missing emoji or text counts as no status, the emoji is
      cut to its first grapheme, and text over 256 bytes is cut to its first 256 characters (UTF-16 code units, as
      `String.slice` counts) followed by "…".
    - Shown after a DM's name in the room header (TL-ROM-006) and in the chat list; beside senders' names in the
      timeline and in reply quotes; as the emoji in user pills; in member tiles, a member's profile and room info; and
      in the user menu, where the name, status and Matrix ID sit 4px apart (TL-ROM-008). All of this is upstream.
    - While someone is in a call, their status shows "On a call" with 🎧 (from `org.matrix.msc4426.call` with a
      positive `call_joined_ts`), unless they set a custom status. The app sets and clears its own user's field as it
      connects to and leaves an Element Call or Jitsi call (`CallStatusListener`); legacy 1:1 calls don't set it.
    - Set from the user menu. The emoji picker of the status form takes keyboard focus when it opens, on its selected
      category rather than its search field (Telement; Compound's menu only focused itself), Up reaches the search
      field, and the emoji button keeps Compound's hovered border while the picker is open.
    - The emoji chosen for a status goes into the emoji history (upstream), which feeds Telement's quick reactions
      (TL-TML-020).
- Presence is off for matrix.org in Desktop's config (`enable_presence_by_hs_url`), as in Element's.

**Data and interop:** Extended profile fields (MSC4133): `org.matrix.msc4426.status` with
`{"emoji": "🌴", "text": "On holiday"}`, and `org.matrix.msc4426.call` with `{"call_joined_ts": 1765900000000}` (cleared
by deleting the field). Both are synced through MSC4429 (`unstableMSC4429SyncUserProfileFields`), which needs the server
to advertise `org.matrix.msc4429` or `org.matrix.msc4429.stable` in `/versions`. Presence is upstream `m.presence`;
busy is MSC3026's `org.matrix.msc3026.busy` (or `busy`).

**Settings:** Labs "User status" (`feature_user_status`, device, default on, needs MSC4429).

**Desktop reference:**

- [userStatus.ts](../apps/web/src/utils/userStatus.ts), [MatrixClientPeg.ts](../apps/web/src/MatrixClientPeg.ts),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`feature_user_status`),
  [SetStatusViewModel.ts](../apps/web/src/viewmodels/status/SetStatusViewModel.ts),
  [CustomStatusView.tsx](../packages/shared-components/src/status/CustomStatusView.tsx),
  [userStatus.ts (shared)](../packages/shared-components/src/core/userStatus.ts),
  [CallStatusListener.ts](../apps/web/src/CallStatusListener.ts)
- [PresenceIconView.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/common/PresenceIconView.tsx),
  [RoomAvatarViewModel.ts](../apps/web/src/components/viewmodels/avatars/RoomAvatarViewModel.ts),
  [DecoratedRoomAvatarView.tsx](../apps/web/src/components/views/avatars/DecoratedRoomAvatarView.tsx),
  [RoomHeader.tsx](../apps/web/src/components/views/rooms/RoomHeader/RoomHeader.tsx),
  [UserMenu.module.css](../packages/shared-components/src/menus/UserMenu/UserMenu.module.css)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) (Presence, Message menu); decision log 2026-11-24.
- Tests:
  [PresenceIconView.test.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/common/PresenceIconView.test.tsx)
  "renders nothing for presence=%s";
  [MemberTileView.test.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/MemberTileView.test.tsx);
  [CustomStatusView.test.tsx](../packages/shared-components/src/status/CustomStatusView.test.tsx) "lets the user pick an
  emoji with the keyboard"; stories "Status/CustomStatusView", "Status/SetStatusView", "Menus/UserMenu" (WithStatus,
  WithStatusOpen); Playwright [presence.spec.ts](../apps/web/playwright/e2e/presence/presence.spec.ts).

**Mobile notes:**

- matrix-rust-sdk: check that the port can read and write the two extended profile fields and receive their MSC4429
  updates; if the FFI lacks them, they need SDK work or raw requests. This was not covered by the research.
- Telegram's mobile apps show "online" or "last seen" under a chat's title and an emoji status next to the name (for
  Premium users); Telement shows the custom status after the name and no "last seen", as Desktop does.
- The emoji picker for the status should be the same picker as the composer's (TL-CMP-007), so the history is shared.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-020 Room creation dialogs

**What:** Creating a room or a subspace uses Element's dialogs, sized and finished like Telement's other dialogs, and a
new room's intro lines up with the bubbles.

**Behavior:**

- Create room (from the chat list's compose menu, a space's Add group, or a space home's New room): a 480px form dialog
  (upstream 450px) with the shared footer (Cancel, then Create room). "Show advanced" is a disclosure in the accent
  without an underline, with a 20px chevron after its label that turns over (0.1s) while the details are open. Help text
  runs across the fields' width in 13px secondary text.
- Create a subspace: ends in the shared footer with the prompt "Want to add an existing space instead?" and its "Add
  existing space" link at the start, then Cancel and Add (TL-FND-037).
- New room intro, at the start of a new room's timeline:
    - The room's avatar is 48px (upstream 52px).
    - A topic reads "Topic: <topic>" followed by an "Edit" link, rather than "(edit)" inside the sentence.
    - In an unencrypted room the warning card ends its sentence after the link: "Enable encryption in settings." with
      "Enable encryption in settings" as the link (`telement|room|enable_encryption_prompt`).
    - The card is centered on the timeline like the date separators; in the bubble layout the intro starts where message
      text does, and its card rounds like the bubbles' cards.
- A DM started with an email address that hasn't joined yet says "Waiting for users to join Matrix" and "Once invited
  users have joined Matrix, you will be able to chat and the room will be end-to-end encrypted"
  (`telement|room|waiting_for_join_*`; upstream named the app's brand, which is wrong for a Matrix-wide invite).
- No analytics event is sent when a room is created.

**Data and interop:** Upstream `createRoom` (presets, join rules, `m.room.encryption` by default for private rooms, the
space's `m.space.child`). Strings `telement|room|enable_encryption_prompt`, `telement|room|waiting_for_join_title`,
`telement|room|waiting_for_join_subtitle`.

**Settings:** None.

**Desktop reference:**

- [CreateRoomDialog.tsx](../apps/web/src/components/views/dialogs/CreateRoomDialog.tsx),
  [_CreateRoomDialog.pcss](../apps/web/res/css/views/dialogs/_CreateRoomDialog.pcss),
  [CreateSubspaceDialog.tsx](../apps/web/src/components/views/dialogs/CreateSubspaceDialog.tsx),
  [NewRoomIntro.tsx](../apps/web/src/components/views/rooms/NewRoomIntro.tsx),
  [_NewRoomIntro.pcss](../apps/web/res/css/views/rooms/_NewRoomIntro.pcss),
  [WaitingForThirdPartyRoomView.tsx](../apps/web/src/components/structures/WaitingForThirdPartyRoomView.tsx),
  [createRoom.ts](../apps/web/src/createRoom.ts),
  [DialogButtons.tsx](../apps/web/src/components/views/elements/DialogButtons.tsx)
- TELEMENT.md [Colors, type and components](../TELEMENT.md#colors-type-and-components) (Dialogs);
  [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home); decision log 2026-11-21.
- Tests: [CreateSubspaceDialog.test.tsx](../apps/web/src/components/views/dialogs/CreateSubspaceDialog.test.tsx) "ends
  in the dialogs' shared footer, the prompt at its start, then Cancel and Add";
  [NewRoomIntro.test.tsx](../apps/web/src/components/views/rooms/NewRoomIntro.test.tsx) "should end the sentence after
  the link to the encryption settings";
  [CreateRoomDialog.test.tsx](../apps/web/src/components/views/dialogs/CreateRoomDialog.test.tsx); Playwright
  [create-room.spec.ts](../apps/web/playwright/e2e/room/create-room.spec.ts).

**Mobile notes:**

- Element X has create-room flows on both platforms (general knowledge, not covered by the research); restyle them as
  a form screen with grouped sections and an "Advanced" disclosure (`DisclosureGroup` on iOS, an expandable row on
  Android).
- Telegram's mobile "New Group" asks for members first, then the name and photo. Keep Element's order (name, topic,
  privacy, then invite) unless the owner chooses otherwise.
- The new room intro is a timeline header; keep it aligned with the bubble column.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-021 Polls

**What:** Polls are Element's MSC3381 polls: started from the paperclip menu, drawn in a bubble with accent controls,
and listed in the poll history dialog.

**Behavior:**

- Starting: "Poll" in the paperclip menu (TL-CMP-002) opens Element's poll creation dialog. It isn't offered in threads,
  and without permission to send poll start events it shows "Permission required" with the reason. The account setting
  `MessageComposerInput.showPollsButton` (default on, no UI) hides it.
- Creation dialog: Cancel and "Create poll" in the shared footer, 8px apart, which keeps 24px from the last line of
  content; an option's remove button fades when disabled, while "Add option" keeps Compound's disabled look. Its limits
  are upstream's: an open (disclosed) or closed (undisclosed) poll, 2 options to start and at most 20, a question and
  options of at most 340 characters each, one answer per vote (`max_selections` 1).
- In the timeline (TL-TML-011, TL-TML-006):
    - The poll is a bubble: the question starts at the bubble's padding with its icon on the question's first line; the
      options sit in the bubble.
    - Each option: a 20px radio centered on the label's first line, the label, the vote count ending where the bar ends,
      and a bar in the accent on a translucent track. Your choice keeps the radio's accent fill with a white check.
    - Pointing at an option you may still vote for never fills the option: its radio's ring turns 2px in the accent
      (white in your own bubbles), and while pressed the ring also fills with the accent's light tint (a translucent
      white in your own bubbles).
    - The vote summary is the bubble's last line with the time and checks at its end, as on a text bubble.
    - An ended poll's winning check and every result bar stay in the accent although its radios are disabled. "(edited)"
      is secondary text.
    - In your own (accent) bubbles the check, bars and counts are white. In dark high contrast a checked radio is ringed
      in the accent's border color.
- "End poll" (sentence case, also "Create poll") ends a poll you may end; the Up arrow that edits your last message
  skips polls, which have no inline editor (TL-TML-030).
- Poll history: TL-ROM-016.

**Data and interop:** Upstream MSC3381 through matrix-js-sdk, which writes the unstable names and reads both. A poll
starts with an `org.matrix.msc3381.poll.start` event (an undisclosed poll has the `kind`
`org.matrix.msc3381.poll.undisclosed`):

```json
{
    "org.matrix.msc3381.poll.start": {
        "question": { "org.matrix.msc1767.text": "Lunch?" },
        "kind": "org.matrix.msc3381.poll.disclosed",
        "max_selections": 1,
        "answers": [{ "id": "a1", "org.matrix.msc1767.text": "Pizza" }]
    },
    "org.matrix.msc1767.text": "Lunch?\n1. Pizza"
}
```

A vote is an `org.matrix.msc3381.poll.response` event:

```json
{
    "m.relates_to": { "rel_type": "m.reference", "event_id": "$pollStart" },
    "org.matrix.msc3381.poll.response": { "answers": ["a1"] }
}
```

- Ending: an `org.matrix.msc3381.poll.end` event related to the start by `m.reference`. Who may end a poll is upstream's
  rule.
- The stable names `m.poll.start`, `m.poll.response`, `m.poll.end` and `m.text` must be read too.

**Settings:** `MessageComposerInput.showPollsButton` (account, default true, not shown in Settings).

**Desktop reference:**

- [AttachButton.tsx](../apps/web/src/telement/composer/AttachButton.tsx),
  [PollCreateDialog.tsx](../apps/web/src/components/views/elements/PollCreateDialog.tsx),
  [_PollCreateDialog.pcss](../apps/web/res/css/views/dialogs/_PollCreateDialog.pcss),
  [_MPollBody.pcss](../apps/web/res/css/views/messages/_MPollBody.pcss),
  [_PollOption.pcss](../apps/web/res/css/components/views/polls/_PollOption.pcss)
- TELEMENT.md [Radius and spacing](../TELEMENT.md#radius-and-spacing) (Cards and media, Timeline pieces);
  [Colors, type and components](../TELEMENT.md#colors-type-and-components); decision log 2026-11-13, 2026-11-19,
  2026-11-21.
- Tests: [AttachButton.test.tsx](../apps/web/src/telement/composer/AttachButton.test.tsx) "says so when polls can't be
  started in the room";
  [AttachMenuViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/AttachMenuViewModel.test.ts);
  [TimelinePieces.test.browser.ts](../apps/web/src/telement/TimelinePieces.test.browser.ts) "A poll in the bubble
  layout"; [TimelineCards.test.browser.ts](../apps/web/src/telement/TimelineCards.test.browser.ts) "a poll option";
  [MessageAccents.test.browser.ts](../apps/web/src/telement/MessageAccents.test.browser.ts);
  [OwnBubbles.test.browser.ts](../apps/web/src/telement/OwnBubbles.test.browser.ts);
  [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) "create poll"; Playwright
  [polls.spec.ts](../apps/web/playwright/e2e/polls/polls.spec.ts).

**Mobile notes:**

- Both Element X apps have polls (Android fixed changing votes and added radio and checkbox answers in December 2026;
  iOS has `CreatePollScreen` and `RoomPollsHistoryScreen`). Check which event names they write; a port must read both
  the unstable and stable names and keep writing names Element Web reads.
- Restyle Element X's poll bubble after this entry; Telegram's mobile polls are close (radio rows, then bars after
  voting).
- Start polls from the attachment sheet, not in threads, as here.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-022 Location and live location

**What:** Location sharing is Element's: a static location or pin from the paperclip menu, and live location behind a
Labs switch, drawn in bubbles, with Element's live location viewer (a map of every live share, the list of sharers and
your own sharing status); Telement ships no map key, so maps need the homeserver's tile server.

**Behavior:**

- Sharing: "Location" in the paperclip menu (TL-CMP-002) opens Element's location menu: "My current location", "My live
  location" and "Drop a pin". The live option is left out in a thread's composer, the only composer with a relation, as
  a live location can't have one; in the room it stays offered while replying, and the live share isn't sent as a
  reply. A static location replies to what the composer replies to and goes into its thread. It shows only where
  location sharing is available and the user is a member; like Element, the desktop app doesn't offer it (it is hidden
  under Electron), so only Telement in a browser shares locations. Element's separate location button in the composer
  is deleted.
- Live location is upstream's Labs feature "Live location sharing" (`feature_location_share_live`, off by default);
  without it, the live option offers to turn it on. A live share lasts 15 minutes (the default), 1 hour or 8 hours
  (upstream `LiveDurationDropdown`).
- Maps: the style comes from the homeserver's `.well-known` `m.tile_server` (`org.matrix.msc3488.tile_server`)
  `map_style_url`, else from config `map_style_url`, which Telement Desktop's config doesn't set (Element's MapTiler key
  was dropped). Without either, maps show upstream's error.
- In the timeline: a location map in a bubble carries the time badge like media; a live location body sizes itself in
  bubbles (`mx_MBeaconBody_bubble`); maps and beacon list items use the arrow cursor; the zoom buttons are round.
- Live location viewer (upstream `BeaconViewDialog`): clicking the map of an active live location in the timeline opens
  a dialog with every live share in the room on one map, a "View list" button, and the user's own sharing status while
  they share in that room. If the map fails to load, the list opens by itself; with no live shares left, the map gives
  way to "No live locations" and Close.
- Live location list (upstream `DialogSidebar` with `BeaconListItem`): a 265px panel over the map's left edge, headed
  "View list", with a close button ("Close sidebar"). Each live share is a row: the sharer's avatar; the name in
  semibold with "Live until <time>"; a link that opens the latest position in OpenStreetMap and a button that copies
  it as `lat,lon`; then "Updated <relative time>" in 10px tertiary text. Clicking a row outside the two buttons centers
  the map on that share. An empty list reads "No live locations". Rows use the arrow cursor (upstream a pointer).
- Own sharing status (upstream `DialogOwnBeaconStatus`): a 300px card centered 32px above the dialog's bottom edge, with
  the user's avatar, "Live location enabled", the time left ("3h left", ticking every second in the last minute) and
  Stop. If publishing a position or stopping fails, the status turns to an error and offers Retry.
- Avatars in the list and the own status (Telement change, 2026-12-17):
    - A share of the sharer's own position (asset `m.self`) shows their avatar at 32px with a 2px ring in
      `$location-live-color`, the purple that marks a live sharer: #7a47f1 in light, #5c56f5 in dark and dark high
      contrast, #571cc4 in light high contrast. A dropped pin (`m.pin`) shows the live location icon instead, a
      32px purple circle with a white pin.
    - Upstream gives the avatar and the icon `flex: 0 0`, a basis of 0; as Compound's avatar and an svg clip their
      content, that squeezed the avatar to its 4px of border, a purple dot, and the icon to an 8px sliver of its border
      and padding. Telement uses `flex: 0 0 auto`, so both keep their 32px: the avatar with a photo, a letter avatar,
      or a letter avatar shown while the photo loads.
    - A photo fills the inside of the ring: 28px, 2px in from the avatar's edge on every side. Compound draws the photo
      as large as the whole avatar, so inside the ring it overran it by 4px and sat 2px off the ring's center.
    - In the list the icon sits 8px from the sharer's name (`--cpd-space-2x`), as far as an avatar does; at its full
      32px it would touch the name.
    - Letter avatars (TL-FND-044) keep the purple ring here, as photos do. Elsewhere their border is transparent so
      that the gradient runs to the edge.
- Reply previews say "Reply to <name>" (TL-CMP-003) for locations too.

**Data and interop:** Upstream, through matrix-js-sdk (writes the unstable names, reads both):

- Static location: `m.room.message` with `msgtype: "m.location"`, `body` and `geo_uri` (`geo:51.5,-0.12;u=35`), plus
  `org.matrix.msc3488.location` `{"uri", "description"}`, `org.matrix.msc3488.asset` `{"type": "m.self"}` (or `m.pin`),
  `org.matrix.msc3488.ts` and `org.matrix.msc1767.text`.
- Live location (MSC3672): a state event `org.matrix.msc3672.beacon_info` whose state key is the sharer's own Matrix
  ID, with `{"description", "timeout", "live": true, "org.matrix.msc3488.ts", "org.matrix.msc3488.asset"}` (`timeout`
  in milliseconds: 900000, 3600000 or 28800000), and position events `org.matrix.msc3672.beacon` with
  `org.matrix.msc3488.location`, `org.matrix.msc3488.ts` and an `m.reference` relation to the beacon info.
- Stable names (`m.location`, `m.asset`, `m.ts`, `m.beacon_info`, `m.beacon`) must be read too.
- The live location list and the own status read the beacon info: its asset type picks the avatar (`m.self`) or the
  icon (`m.pin`); the name is the sharer's room member name, else the beacon info's `description`, else the owner's
  Matrix ID; "Live until" and the time left are its `org.matrix.msc3488.ts` plus `timeout`. "Updated" is the latest
  position's `org.matrix.msc3488.ts`. Stop sends a new `beacon_info` state event with `live: false`.

**Settings:** Labs `feature_location_share_live` (device, default off). `UIFeature.LocationSharing` (default on).

**Desktop reference:**

- [AttachButton.tsx](../apps/web/src/telement/composer/AttachButton.tsx),
  [MessageComposer.tsx](../apps/web/src/components/views/rooms/MessageComposer.tsx) (the Electron check),
  [LocationShareMenu.tsx](../apps/web/src/components/views/location/LocationShareMenu.tsx) (the live option and its
  relation rule), [LiveDurationDropdown.tsx](../apps/web/src/components/views/location/LiveDurationDropdown.tsx),
  [MBeaconBody.tsx](../apps/web/src/components/views/messages/MBeaconBody.tsx),
  [_MBeaconBody.pcss](../apps/web/res/css/components/views/messages/_MBeaconBody.pcss),
  [_MLocationBody.pcss](../apps/web/res/css/views/messages/_MLocationBody.pcss),
  [findMapStyleUrl.ts](../apps/web/src/utils/location/findMapStyleUrl.ts),
  [WellKnownUtils.ts](../apps/web/src/utils/WellKnownUtils.ts),
  [config.json](../apps/desktop/telement/release/config.json)
- Live location viewer: [BeaconViewDialog.tsx](../apps/web/src/components/views/beacon/BeaconViewDialog.tsx),
  [DialogSidebar.tsx](../apps/web/src/components/views/beacon/DialogSidebar.tsx),
  [BeaconListItem.tsx](../apps/web/src/components/views/beacon/BeaconListItem.tsx),
  [DialogOwnBeaconStatus.tsx](../apps/web/src/components/views/beacon/DialogOwnBeaconStatus.tsx),
  [OwnBeaconStatus.tsx](../apps/web/src/components/views/beacon/OwnBeaconStatus.tsx),
  [_BeaconListItem.pcss](../apps/web/res/css/components/views/beacon/_BeaconListItem.pcss) and
  [_DialogOwnBeaconStatus.pcss](../apps/web/res/css/components/views/beacon/_DialogOwnBeaconStatus.pcss) (the
  `flex: 0 0 auto` avatars and icons, the photo that fills the ring, the icon's margin in the list),
  [_StyledLiveBeaconIcon.pcss](../apps/web/res/css/components/views/beacon/_StyledLiveBeaconIcon.pcss) (upstream, the
  icon), [_CompoundOverrides.pcss](../apps/web/res/css/telement/_CompoundOverrides.pcss) (the ring around letter
  avatars there)
- TELEMENT.md [What makes it Telement](../TELEMENT.md#what-makes-it-telement) (the dropped map key);
  [Open questions](../TELEMENT.md#open-questions) (the map in reply quotes);
  [Colors, type and components](../TELEMENT.md#colors-type-and-components) (Letter avatars: the live location list
  and your own sharing status); decision log 2026-11-11, 2026-11-16, 2026-12-17 ("The live location list and your own
  sharing status draw avatars at 32px; letter avatars there keep upstream's purple ring").
- Tests: [TelegramComposerLayout.test.tsx](../apps/web/src/telement/composer/TelegramComposerLayout.test.tsx) "lists
  photos and videos, files, polls and location in the paperclip menu";
  [AttachMenuViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/AttachMenuViewModel.test.ts) "leaves out
  polls and location when they aren't available";
  [LiveLocationAvatars.test.browser.ts](../apps/web/src/components/views/beacon/LiveLocationAvatars.test.browser.ts)
  "A live sharer's avatar in the live location list" and "… in your own sharing status": "is as large as MemberAvatar
  draws it, not squeezed to its border" and "has the 2px ring that marks a live sharer", each with a letter, a photo,
  and a photo that is still loading, the ring in all four themes, and "fills the room inside the ring with a photo,
  centered in the ring"; "The live location icon in the live location list" and "… in your own sharing status": "is
  as large as the avatar it stands in for, not squeezed to its border and padding" and "leaves the text beside it as
  far away as an avatar does"; upstream
  [BeaconListItem.test.tsx](../apps/web/src/components/views/beacon/BeaconListItem.test.tsx) and
  [BeaconViewDialog.test.tsx](../apps/web/src/components/views/beacon/BeaconViewDialog.test.tsx); Playwright
  [location.spec.ts](../apps/web/playwright/e2e/location/location.spec.ts).

**Mobile notes:**

- Mobile is where location sharing matters: offer it in the attachment sheet, with the platform's location permission
  (Android `ACCESS_FINE_LOCATION`, and background location for live sharing with a foreground service; iOS
  `NSLocationWhenInUseUsageDescription`, and "Always" or background updates for live sharing).
- Element X shares live location on both platforms (Android #6741, iOS's flag removed in #5498), blocks it inside
  threads, and uses MapLibre with a MapTiler key from its build config. A port needs its own tile key or must rely on
  the homeserver's tile server, as Desktop does.
- Check which event names Element X writes for beacons; a port must read both unstable and stable names.
- Element's three live share durations (15 minutes, 1 hour, 8 hours) are the ones Telegram's mobile apps have long
  offered (general knowledge; check whether current Telegram also offers an open-ended share). Keep Element's three.
- The live location viewer needs the same pieces on a phone: one map with every live share in the room, a list of
  sharers, and the user's own status with Stop. A bottom sheet over a full-screen map fits the list, much as Telegram's
  mobile apps list live sharers under the map with avatar, name and "updated … ago" (general knowledge). The research
  doesn't say whether Element X shows a viewer for several sharers; check before reusing its screen.
- Draw sharer avatars and the live location icon at their full size, 32, with the 2px purple live ring, letter avatars
  included, and keep row layouts from shrinking them: the Desktop bug was a flex basis of 0 around an avatar or icon
  that clips its content (a Compose `weight` or a SwiftUI frame without a fixed size can do the same). Draw a photo
  inside the ring, 28 across and centered, not under it.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-023 Legacy calls and call cards

**What:** Element's legacy one-to-one calls and their timeline cards stay, restyled: call cards stack inside bubbles,
call controls use the 36px icon buttons, and the incoming call toast fits the chat list.

**Behavior:**

- Legacy call cards in the timeline (`LegacyCallEvent`):
    - Rounded by the timeline's card radius (12px in bubbles, 8px in the modern and IRC layouts) with 12px padding
      (upstream 12px and 24px), keeping a column free for the time in bubbles.
    - In bubbles a card is stacked: the call's state on one row (after a failure's warning), then what can be done on
      the next row (Call back, or Decline and Accept for a ringing call), the card only as wide as the wider of the two.
      The caller's avatar and name are hidden in the card, as the bubble row already shows them.
- Legacy call view: its header buttons are 36px circles around 20px icons ending on the header's edge (upstream inline
  icons 5px apart); its call control buttons are 36px with 20px icons (upstream 40px with 24px).
- Incoming call toast (Element Call ringing), docked in the chat list (TL-LST-016): Decline and Join share the toast's
  width equally and wrap one under the other where the chat list is too narrow for both.
- English: devices are the microphone, the speaker and the camera ("Unable to access camera / microphone", not
  "webcam"); titles in sentence case ("Call failed", "User busy", "Too many calls").
- Settings › Voice & video groups the microphone, speaker, camera and calls (TL-SET-020).

**Data and interop:** Upstream legacy VoIP (`m.call.invite`, `m.call.answer`, `m.call.candidates`, `m.call.hangup`,
`m.call.reject`, `m.call.select_answer`, `m.call.negotiate`) through matrix-js-sdk.

**Settings:** Upstream "Allow peer-to-peer for 1:1 calls" and the call settings in Voice & video.

**Desktop reference:**

- [LegacyCallEvent.tsx](../apps/web/src/components/views/messages/LegacyCallEvent.tsx),
  [_LegacyCallEvent.pcss](../apps/web/res/css/views/messages/_LegacyCallEvent.pcss),
  [_LegacyCallViewHeader.pcss](../apps/web/res/css/views/voip/_LegacyCallViewHeader.pcss),
  [_LegacyCallViewButtons.pcss](../apps/web/res/css/views/voip/LegacyCallView/_LegacyCallViewButtons.pcss),
  [_IncomingCallToast.pcss](../apps/web/res/css/views/toasts/_IncomingCallToast.pcss),
  [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json)
- TELEMENT.md [Radius and spacing](../TELEMENT.md#radius-and-spacing) (legacy call buttons hold 20px icons); decision
  log 2026-11-13 ("Legacy 1:1 call cards in bubbles are stacked", "20px legacy call icons"), 2026-11-24.
- Tests: [LegacyCallEvent.test.tsx](../apps/web/src/components/views/messages/LegacyCallEvent.test.tsx) "puts the
  call-back button in a row of its own after the call's state, which a stacked card lays out under it" and "puts the
  decline and accept buttons of a ringing call in one row";
  [Headers.test.browser.ts](../apps/web/src/telement/Headers.test.browser.ts) "legacy call header".

**Mobile notes:**

- Element X has no legacy one-to-one VoIP (not covered by the research; Element's mobile calls are Element Call). A port
  only needs to render legacy call events as cards in the timeline (read-only, with "Call back" starting an Element Call
  or hidden).
- Ringing for Element Call on mobile goes through push and CallKit or Android's Telecom framework, not a toast.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-ROM-024 Share and invite warning dialogs

**What:** The Share dialog (for a room, space, person or message link) and the warning about inviting unknown Matrix IDs
end in the shared dialog footer.

**Behavior:**

- Share dialog: upstream's link, QR code, social links and the "Link to most recent message" / "Link to selected
  message" checkbox stay; "Copy link" becomes the footer's action, a text button after the other ways to share, reading
  "Link copied" for 2 seconds after a click (upstream: a filled button with a link or check icon). Opened from Room
  info's Copy link, a profile's share action, the message menu's Share and, while viewing a call, the room header's
  guest link button (titled "Conference invite link").
- "The following users may not exist" (inviting Matrix IDs whose profiles can't be found): the footer reads Close,
  "Invite anyway and never warn me again" and "Invite anyway" (focused), as text buttons (upstream: legacy outlined
  buttons).

**Data and interop:** Upstream: share links are matrix.to permalinks (with `via` servers); invites as in TL-ROM-014.

**Settings:** Upstream's "never warn" choice (`promptBeforeInviteUnknownUsers`, account, default true).

**Desktop reference:**

- [ShareDialog.tsx](../apps/web/src/components/views/dialogs/ShareDialog.tsx),
  [_ShareDialog.pcss](../apps/web/res/css/views/dialogs/_ShareDialog.pcss),
  [AskInviteAnywayDialog.tsx](../apps/web/src/components/views/dialogs/AskInviteAnywayDialog.tsx)
- TELEMENT.md [Colors, type and components](../TELEMENT.md#colors-type-and-components) (Dialogs); decision log
  2026-11-23 ("One shared dialog footer … also for … Share").
- Tests: [ShareDialog.test.tsx](../apps/web/src/components/views/dialogs/ShareDialog.test.tsx) "ends in the dialog
  footer, copying the link being its action, after the social links"; Playwright
  [share-dialog.spec.ts](../apps/web/playwright/e2e/share-dialog/share-dialog.spec.ts).

**Mobile notes:**

- On mobile, use the system share sheet (`ShareLink`/`UIActivityViewController` on iOS, `Intent.ACTION_SEND` chooser on
  Android) for the link, with Copy link as one of its actions, plus the QR code where Element X shows one.
- The invite warning maps to a native alert with the same three choices.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
