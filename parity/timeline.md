# Timeline and messages

This area covers the room and thread timelines: the message layouts (bubbles by default), bubble geometry and colors,
runs, tails and avatars, times and read checks, date pills and informational rows, replies, edits, removed messages,
reactions, pins, link previews, polls, thread summaries, the message menu, the selection band, the jump buttons, the
read marker, failed messages and the chat wallpaper behind it all. The look and the desktop gestures follow Telegram for
macOS in its Day and Night themes with the "Bubbles" chat view; the touch counterparts under each entry's mobile notes
follow Telegram for iOS and Android. The baseline is Element Web `v1.12.37-rc.1`, the last upstream release merged into
`main`. Sizes are CSS pixels at the default 15px font size; use them 1:1 as dp (Android) or pt (iOS), and let the
values the desktop sets in rem grow with the user's text size.

### TL-TML-001 Bubble layout is the default

**What:** Messages show as Telegram-style bubbles from the first start. Element's modern ("group") and IRC layouts stay
selectable on Desktop.

**Behavior:**

- The `layout` setting defaults to `bubble`; upstream's default is `group` (shown as "Modern").
- Settings > Appearance > Message layout offers the three cards. Their previews show the user's own name and photo from
  the first render (upstream fetched the profile after opening, so the previews changed once it arrived).
- Only the bubble layout has: the chat wallpaper, reactions inside the bubble, reactors' avatars on chips, read checks
  and "Seen by", the pin before the time, and no add-reaction button.
- The modern and IRC layouts keep Element's read receipt avatars, the "Pinned message" badge, outlined reaction chips
  and the add-reaction button. Everything else in this area that isn't bubble geometry applies to them too: times always
  shown, the selection band, no hover toolbar, the message menu, date pills, code blocks and the jump buttons.
- "Show compact text and messages" (`useCompactLayout`) works only in the modern layout; in the others its switch stays,
  disabled. Its hint, "Modern layout must be selected to use this feature.", now shows only while another layout is
  chosen, in secondary text (5.2:1 on the light settings card, 4.65:1 on the dark one) rather than Compound's disabled
  gray, which is under 4.5:1; upstream showed it always (TL-SET-013).
- The bubble layout keeps upstream's limit of 1200px for the width of the timeline, the status area and the composer,
  centered in the room.

**Data and interop:** None (local presentation only). The Appearance tab writes `layout` at device level
(`mx_local_settings`), so it never syncs.

**Settings:** `layout` (device; `group` | `bubble` | `irc`; default `bubble`), in Settings > Appearance > Message
layout. `useCompactLayout` (device, default `false`), under the layout cards.

**Desktop reference:**

- Code:
    - [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`layout`)
    - [LayoutSwitcher.tsx](../apps/web/src/components/views/settings/LayoutSwitcher.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (Defaults); [Colors, type and
  components](../TELEMENT.md#colors-type-and-components) (the compact layout's switch); decision log 2026-11-11,
  2026-12-17 ("The compact layout's switch stays, disabled, with its hint in the secondary text").
- Tests: [LayoutSwitcher.test.tsx](../apps/web/src/components/views/settings/LayoutSwitcher.test.tsx);
  Playwright `settings/appearance-user-settings-tab/message-layout-panel.spec.ts`; stories `EventTileView`
  `RoomBubbleDefault`, `RoomGroupDefault`, `RoomIrcDefault`.

**Mobile notes:**

- Build only the bubble layout and ignore `layout`. Telegram for iOS and Android have no layout choice: iOS shows a
  "Bubble Mode" switch only when the server's app configuration allows a bubble-free mode, and the Android strings have
  none. Telegram for macOS offers "Bubbles" or "Minimalist".
- Element X already draws bubbles on both platforms (`MessageEventBubble.kt` and `timeline/model/bubble/` on Android,
  `TimelineBubbleLayout.swift` and `TimelineItemBubbleBackground.swift` on iOS), so a port on Element X restyles them
  rather than adding a layout.

**Priority:** P1 for bubbles; the modern and IRC layouts are Desktop-only.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-002 Bubble runs, tails, avatars and sender names

**What:** Consecutive messages from one person form a run of bubbles that meet with small corners. The run's last
bubble ends in Telegram's tail, with the sender's avatar beside it.

**Behavior:**

- Runs follow Element's continuation rules (`shouldFormContinuation`), which Telement keeps: the same sender with the
  same display name and avatar as the previous message, sent no more than 5 minutes after it, no separator (date or
  late event) between them, both removed or both not, the same event type or both `m.room.message` / `m.sticker` (so
  two polls in a row join too), no thread summary on either in the main timeline, and a previous event that has a tile
  of its own (not one shown only by "Show hidden events"). An informational row or a message from someone else ends a
  run. The thread list never groups.
- Spacing: the bubbles of a run are 2px apart; runs are 12px apart (6px above a run's first bubble, 6px under its last).
- Corners are 12px. On the sender's side (the start for other people, the end for the user's own) the corners where two
  bubbles of a run meet are 4px, and the last bubble's bottom corner there is square and runs into the tail. A message
  alone in its run has three 12px corners and the tail.
- The tail is 6px wide and 16px tall, drawn with the path `M6 0C6 7.5 4.5 12.5.9 14.9a.6.6 0 0 0 .3 1.1H6Z` in a
  `0 0 6 16` box. It sits outside the bubble on the sender's side, its bottom level with the bubble's, and takes the
  bubble's own fill. It is mirrored for the user's own messages and for right-to-left text. A message that paints no
  fill (a picture without a caption, a sticker, emoji alone, an emote) has no tail. The tail doesn't take clicks.
- Other people's 32px avatar sits on the last bubble of their run only, outside it, 8px before the bubble's start, with
  its bottom on the bubble's bottom. Beside text without a bubble (an emote, the text of a location whose map failed),
  the avatar's middle is on the last line instead. The user's own messages have no avatar. Clicking an avatar opens the
  user's info, as upstream.
- The sender's name heads other people's runs: above the first bubble, 15px semibold in Element's username color, its
  start level with the text inside the bubble. The user's own runs have no name. A name is a button, with the pointer
  cursor, only where clicking it does something.
- The timeline's content is inset 12px from both sides, in the room and in the thread panel. Other people's avatars
  start on that inset and their bubbles 40px further in; the tails of the user's own bubbles end on it.
- Hovering a message draws no band behind it (upstream draws a gray band).

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (Bubble layout: geometry, "Section state", the tail, the avatar slot)
    - [\_EventBubbleTile.pcss](../apps/web/res/css/views/rooms/_EventBubbleTile.pcss) (12px inset)
    - [EventTileDerivedState.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.ts)
      (`getEventTileSenderProfileState`)
    - [MessagePanel.tsx](../apps/web/src/components/structures/MessagePanel.tsx) (`shouldFormContinuation`,
      `lastInSection`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Bubble runs; decision log
  2026-11-12 and 2026-11-18.
- Tests: [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("puts 12px between
  sections and 2px between the bubbles of one", "insets the timeline's content 12px from its sides"),
  [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts),
  [EventTileDerivedState.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.test.ts),
  [MessagePanel.test.tsx](../apps/web/src/components/structures/MessagePanel.test.tsx); stories `EventTileView`
  `BubbleBoundariesBubble`, `RoomBubbleDefault`.

**Mobile notes:**

- Draw the bubble as one shape with per-corner radii plus the tail path: a custom `Shape` built from a `Path` in
  Compose, and `UnevenRoundedRectangle` (iOS 16 and later; Element X targets iOS 18) joined with a `Path` in SwiftUI.
- Telegram for iOS draws the tail the same way: only on a message alone or the last of a group
  (`messageBubbleArguments`), with smaller corners between grouped messages on the sender's side.
- Telegram's mobile apps put the sender's name inside the first bubble. Telement Desktop puts it above the bubble, and
  TELEMENT.md lists moving it inside as later work; follow Desktop unless the owner decides otherwise.
- Element X groups messages too, but the research didn't check its rules; make them match the ones above so that a run
  breaks in the same places on every Telement client.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-003 Bubble size and line height

**What:** Bubbles use Telegram's measure and spacing, so lines stop growing in a wide window and a bubble always leaves
the avatar column free on the far side.

**Behavior:**

- A bubble has 12px corners and 8px block and 12px inline padding. Text sits 1px further in (13px from the side), so
  tall glyphs don't touch the edge.
- Text in a bubble grows to at most 480px, Telegram's measure, and the bubble keeps the avatar column plus a 12px gutter
  free on the far side: it ends at least 52px from the timeline's content edge, 64px from its side. The limit on a
  text bubble's text is `min(content width - 40px - 52px - 24px, 480px)` for other people and
  `min(content width - 6px - 52px - 24px, 480px)` for the user's own, whose bubble ends 6px before the content edge and
  whose tail fills those 6px. A narrow timeline (a thread, or the room beside the right panel) fills to that limit.
- An audio or voice bubble is never wider than a text bubble of the same sender at its widest, its padding and the
  time's column included. File bubbles have a limit of their own. Both are in TL-TML-011.
- Bubble text and quotes are 15px on a 20px line (upstream 18px); code keeps its 22px line.

**Data and interop:** None (local presentation only).

**Settings:** None. The font size slider (Settings > Appearance) scales the text and every rem-based value.

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`--event-tile-bubble-*`, `--event-tile-bubble-line-max-width`)
    - [\_EventBubbleTile.pcss](../apps/web/res/css/views/rooms/_EventBubbleTile.pcss) (the message list is the size
      container)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Bubble size and contents;
  decision log 2026-11-23 and 2026-12-17.
- Tests: [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("the width of a
  bubble"); [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts) ("end an audio player with a
  long name and a whole voice message where a text bubble of the same sender ends in a 320px timeline, inside it and
  clear of the time").

**Mobile notes:**

- On a phone the far-side gap decides the width: on a 390pt screen a text bubble's text gets about 250pt. Telegram's
  phone bubbles are wider; compare on a 360dp Android phone and a 390pt iPhone and ask the owner before changing the
  rule.
- Set the line height explicitly: `lineHeight = 20.sp` in Compose; a paragraph style with `minimumLineHeight` and
  `maximumLineHeight` of 20 on iOS, scaled with Dynamic Type.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-004 The user's own bubbles in the accent

**What:** The user's own bubbles are filled as in Telegram's Day and Night themes, and everything inside them is drawn
for that fill.

**Behavior:**

- Fills: light `#2481cc` (accent 900), dark `#3d6a97` (Telegram's night selection blue), light high contrast accent 1000
  (`#05538a`), dark high contrast `#2b5784`. Other people's bubbles are Compound `gray-300` (`#f0f2f5` in light).
- Inside the user's own bubble:
    - text is white (`#ffffff`, 4.1:1 on `#2481cc`, accepted as in Telegram); times and other secondary text are
      Telegram's 80% white, `rgb(239 250 255 / 80%)` (3.06:1), or opaque `#effaff` in the high contrast themes;
    - links are white and underlined; code is plain white without syntax colors; a quote's line is white and its text
      the secondary white; table rows have no stripes and their lines and rules are 35% white;
    - a reply quote's sender, line and text are all white;
    - a mention of the user is a white pill with the bubble's blue text, not red;
    - accent fills turn white with the bubble's color on them (the user's own reaction chip, radio dots, checks);
      translucent fills are `rgb(255 255 255 / 12%)` (dark 10%, high contrast 8%), hovered or pressed 20% (16%, 14%);
    - the play button is a white circle with the bubble's blue glyph, and file icons are translucent white with a white
      glyph;
    - on a translucent fill (a code block's language, line numbers and buttons, a link preview's description) secondary
      text turns fully white, as the 80% white drops under 3:1 there;
    - the edit composer's field takes the translucent fill, and its disabled Save label the secondary white;
    - selected text is highlighted in `#6da8d6` (dark `#355a80`, light high contrast accent 1300, dark high contrast
      `#1e4266`).
- What floats out of the bubble keeps the page's colors: the keyboard toolbar, the edit composer's autocomplete and
  formatting bar, and messages drawn without a bubble (large emoji, a picture without a caption, an emote, a map).
- The focus ring of a picture or a video's poster keeps the page's focus color, with a 1px white line inside it, so it
  shows on any picture.
- Only the mark of a failed message stays red: a red disc with a white "!", ringed in white (see TL-TML-009).
- States: a right-clicked own bubble takes the highlighted fill (light `#4b7bad`, dark `#5079a1`, light high contrast
  accent 1100, dark high contrast `#33608c`); one jumped to takes it and fades back to its own fill with the jump (see
  TL-TML-023). Under the keyboard's selection band it keeps its plain fill.

**Data and interop:** None (local presentation only).

**Settings:** None. The fill follows the theme (Settings > Appearance).

**Desktop reference:**

- Code:
    - [tokens.css](../packages/shared-components/src/telement/tokens.css) (`--tl-color-bg-bubble-own*`,
      `--tl-color-on-bubble-own*`, `--tl-color-separator-bubble-own`)
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      ("Own-event modifiers" and the block that repoints Compound's colors)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Your own bubbles;
  [Colors, type and components](../TELEMENT.md#colors-type-and-components) > Accent; decision log 2026-11-18,
  2026-11-19, 2026-11-21, 2026-12-17 (the focus ring of pictures and video posters).
- Tests: [OwnBubbles.test.browser.ts](../apps/web/src/telement/OwnBubbles.test.browser.ts),
  [MessageAccents.test.browser.ts](../apps/web/src/telement/MessageAccents.test.browser.ts),
  [AppAccents.test.browser.ts](../apps/web/src/telement/AppAccents.test.browser.ts).

**Mobile notes:**

- Define the own-bubble palette as theme roles (a `CompositionLocal` of colors in Compose, an environment value or
  asset catalog colors in SwiftUI) that every message part reads, rather than recoloring each part. The desktop
  repoints Compound's roles inside the bubble the same way.
- Selected text: `TextSelectionColors` in Compose; the text view's `tintColor` on iOS.
- The high contrast fills map to Android's high contrast text setting and iOS's Increase Contrast
  (`UIAccessibility.isDarkerSystemColorsEnabled`).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-005 Timestamps always shown

**What:** Every message shows its time, as in Telegram, without hovering.

**Behavior:**

- The time shows at the end of the last line in the modern layout, in the bubble's bottom end corner (see TL-TML-006),
  and as a badge over a picture, video or sticker without a caption (see TL-TML-011).
- Upstream showed times only on hover, on focus, with the menu open or on the last message, unless "Always show message
  timestamps" was on. That setting is removed, and so is the banner with the file name and size over a hovered picture.
- Times use Element's format: 24-hour (`14:05`) by default, or 12-hour with "Show timestamps in 12 hour format"
  (`showTwelveHourTimestamps`). Hovering a time shows the full date (upstream). The time is a link to the message's
  permalink: clicking it jumps to the message in its room and highlights it, and right-clicking it opens the message
  menu with that link as "Copy link" (upstream).
- A message's time keeps the width of "00:00", or of "12:00 PM" on the 12-hour clock (30px or 50px at the default
  size), so times line up.

**Data and interop:** None (local presentation only).

**Settings:** Removed `alwaysShowTimestamps`; a stored value is ignored. `showTwelveHourTimestamps` (account, default
`false`) stays in Settings > Preferences.

**Desktop reference:**

- Code:
    - [EventTileDerivedState.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.ts)
      (`getShouldShowTimestamp`)
    - [TimelinePanel.tsx](../apps/web/src/components/structures/TimelinePanel.tsx)
    - [Settings.tsx](../apps/web/src/settings/Settings.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Timestamps; decision log 2026-11-11; upstream merge
  log `v1.12.34`.
- Tests: [EventTileDerivedState.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.test.ts),
  [EventTile.test.tsx](../apps/web/src/components/views/rooms/EventTile.test.tsx).

**Mobile notes:**

- Touch screens have no hover, so times must always show anyway. Element X's bubbles already carry a time (not in the
  research; check its layout against TL-TML-006).
- Follow the system's 12 or 24-hour clock only where the user hasn't set `showTwelveHourTimestamps`; the setting syncs
  through `im.vector.web.settings` at account level.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-006 Time, checks and pin inside the bubble

**What:** A bubble's time sits in its bottom end corner, level with the last line, with Telegram's checks after it and
the pin of a pinned message before it.

**Behavior:**

- The time is 11px regular secondary text in a box one line tall (20px), 8px from the bubble's bottom and 12px from its
  end, aligned to the bottom of that line.
- Order inside the box: the pin (12px box) 4px before the time, the time, then the status (16px box) 2px after it. The
  pin and the status are centered on the middle of the time's digits and take its color.
- Text bubbles keep room for the time only at the end of their last line, as Telegram does: a float as wide as the time,
  pin and status plus an 8px gap. When the last line is too long, the time moves to a line of its own. The room is on
  the timestamp's side even for right-to-left text, and an edited message's "(edited)" keeps it as padding.
- Formatted text that ends in a paragraph keeps the room at the end of that paragraph's last line. Text that ends in a
  code block needs none: the time sits in the block's bottom margin.
- Captions keep the same room. A poll keeps it on its vote summary line (see TL-TML-037). A file card has the time at
  the end of its size line. Text that ends in link previews gets a row under the last card (see TL-TML-035), except
  that previews ending in their "Show N other previews" button keep the time beside that button. Other bubbles keep a
  column for the time on their end side.
- With reactions in the bubble, the time ends their last row, centered on it, or moves to a row of its own under them
  when it doesn't fit (see TL-TML-013).
- Text without a bubble (an emote, the text of a location whose map failed) has its time centered on its last line. An
  informational row has its time 8px after its text on its last line (see TL-TML-016).
- The time is hidden while the message is edited in place.
- In the Tab order the time comes after the message's links and reactions, where it is drawn.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`.slotTimestamp`, `.hasStatusSlot`, `.hasPinSlot` and the float rules)
    - [EventTile.tsx](../apps/web/src/components/views/rooms/EventTile.tsx) (the `status` and `pin` slots)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Timestamps.
- Tests: [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("Telegram's checks on
  your own messages", "Telegram's pin on pinned messages"),
  [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts).

**Mobile notes:**

- The time after the last line needs the width of the last laid-out line: `TextLayoutResult.getLineRight(lineCount - 1)`
  from `onTextLayout` in Compose; the last line fragment from TextKit 2's `NSTextLayoutManager`, or a custom SwiftUI
  `Layout`, on iOS. Element X's `TimelineBubbleLayout.swift` is such a layout and the place to start.
- Telegram's mobile apps place the time and checks the same way.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-007 Status checks on the user's own messages

**What:** The user's own messages carry Telegram's status after the time: a clock while sending, one check once sent,
two once someone else has read it, and a red mark when it failed.

**Behavior:**

- Shown only in the bubble layout, in the room and thread timelines, on the user's own messages. Nothing on other
  people's messages, state events, removed messages, cancelled sends, or in lists such as search results, the thread
  list, notifications or pins.
- States and glyphs, in a 16px box in the time's color:
    - `sending`: Compound's clock, drawn 12px, while the message, its edit or its removal is queued, encrypting or
      sending;
    - `sent`: one check, once the server has the message and nobody else has read it;
    - `read`: Telement's double check, once anyone other than the user has read up to the message or past it;
    - `failed`: Compound's error mark, drawn 12px, in the critical red, when the message, its edit or its removal failed
      (white "!" and a white ring in the user's own bubbles); it is a button (see TL-TML-009).
- Each is `role="img"` with the label "Sending", "Sent", "Read" or "Failed to send".
- "Read" counts a reader whose read receipt is on the message or on any later message, including receipts on messages
  loaded after the newest one shown (as when the room opens at the first unread message). A receipt on a later message
  means the reader read past this one, as Telegram counts it.
- Readers come from the read receipts the timeline shows, so with "Show read receipts sent by other users" off the
  checks stop at one and the message menu has no "Seen by".
- Bubbles show no read receipt avatars; upstream drew them at the end of the row.

**Data and interop:** Reads `m.receipt` events (`m.read` receipts of other users; private `m.read.private` receipts are
never visible, so those readers don't count) and, in threads, threaded receipts (`thread_id`). Nothing new is sent.
Strings `telement|message_status|sending`, `sent`, `read`, `failed` (shared-components).

**Settings:** `showReadReceipts` (account, default `true`), "Show read receipts sent by other users" in Settings >
Preferences > Timeline.

**Desktop reference:**

- Code:
    - [messageStatus.ts](../apps/web/src/telement/timeline/messageStatus.ts) (`getEventTileMessageStatus`)
    - [seenBy.ts](../apps/web/src/telement/timeline/seenBy.ts) (`getSeenByOwnEvents`)
    - [MessagePanel.tsx](../apps/web/src/components/structures/MessagePanel.tsx) (`getReadReceiptsAfter`)
    - [MessageStatusView.tsx](../packages/shared-components/src/telement/room/timeline/MessageStatusView/MessageStatusView.tsx)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Bubble status; decision log
  2026-11-19.
- Tests: [messageStatus.test.ts](../apps/web/src/telement/timeline/messageStatus.test.ts),
  [seenBy.test.ts](../apps/web/src/telement/timeline/seenBy.test.ts),
  [MessagePanel.test.tsx](../apps/web/src/components/structures/MessagePanel.test.tsx),
  [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("Telegram's checks on your
  own messages"); stories `MessageStatusView` `Sending`, `Sent`, `Read`, `Failed`.

**Mobile notes:**

- matrix-rust-sdk's timeline items carry their send state (not yet sent, failed, sent) and the read receipts on each
  event (from the SDK's API, not in the research; check). Map the send state to the clock, the check and the failed
  mark, and mark an own message read when any later item, or the item itself, has another user's receipt.
- Use the same rule as the chat list's checks (TL-LST-009), so a chat row and its last bubble never disagree.
- Telegram's mobile apps draw the same clock, one check and two checks.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-008 Seen by (who read the user's message)

**What:** The menu of the user's own message that others have read starts with "Seen by N", which lists every reader
and when they read it.

**Behavior:**

- Shown when the message's status is `read` (TL-TML-007), as the menu's first group under the quick reactions.
- The item reads "Seen by 1 person" or "Seen by N people" (upstream's `timeline|read_receipt_title`), with the double
  check icon, and ends with a face pile of the 3 latest readers' 20px avatars, 8px after the label, on the menu's 16px
  content edge.
- Hovering it, clicking it, Right arrow, Enter or Space open a submenu beside the message menu; Left arrow or Escape
  close it, and pointing at another item of the message menu closes it too. The item keeps its hover fill while the
  submenu is open.
- The submenu lists every reader, most recent first: 32px rows with the reader's 20px avatar, their name and, at the
  row's end, when they read it, in Element's date format with the 12 or 24-hour clock setting. It is at most 320px wide
  and `min(420px, 60vh)` tall, and opens on whichever side of the menu has room.
- Choosing a reader opens their user info in the right panel and closes the menus.
- A reader counts as in TL-TML-007: their receipt is on the message or on any later one.
- In the modern and IRC layouts Element's read receipts popup stays; it now uses the menus' corners and the dense list
  spec, with the time at each row's end.

**Data and interop:** Reads `m.receipt` (`m.read`), with each receipt's `ts` as the time shown. Nothing is sent.

**Settings:** `showReadReceipts`, as in TL-TML-007.

**Desktop reference:**

- Code:
    - [SeenByMenuItem.tsx](../apps/web/src/telement/message-context-menu/SeenByMenuItem.tsx) (`FACE_PILE_SIZE = 3`)
    - [getSeenBySubmenuPosition.ts](../apps/web/src/telement/message-context-menu/getSeenBySubmenuPosition.ts)
    - [\_SeenByMenu.pcss](../apps/web/res/css/telement/_SeenByMenu.pcss)
    - [MessageContextMenu.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.tsx)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Bubble status; decision log
  2026-11-19.
- Tests: [SeenByMenuItem.test.tsx](../apps/web/src/telement/message-context-menu/SeenByMenuItem.test.tsx),
  [SeenByMenu.test.browser.ts](../apps/web/src/telement/message-context-menu/SeenByMenu.test.browser.ts),
  [getSeenBySubmenuPosition.test.ts](../apps/web/src/telement/message-context-menu/getSeenBySubmenuPosition.test.ts),
  [ContextMenus.test.browser.ts](../apps/web/src/telement/ContextMenus.test.browser.ts) ("the read receipts popup").

**Mobile notes:**

- Put "Seen by N" first in the long-press menu. Tapping it replaces the menu with the list of readers (iOS) or opens it
  as a sheet (Android), as Telegram's mobile apps list readers from an own message's long-press menu in groups (not in
  the research; check).
- Build the list from the SDK's per-event receipts with the same "this message or later" rule.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-009 Failed message mark and menu

**What:** The red mark of a message that failed to send is a button that offers Resend and Delete, as in Telegram.

**Behavior:**

- The mark (TL-TML-007's `failed` status) is a button with no frame of its own, named by the mark inside it ("Failed to
  send"). Keyboard focus draws a 2px ring 1px outside it.
- It opens a menu above the mark, aligned to its end, with Resend (restart icon) and Delete (trash icon, red).
- Resend sends again every part that failed, the message first, then its edit, then its removal, as the others can't go
  before it. A round video message whose files failed to upload uploads them again first.
- Delete takes every part still unsent out of the queue (queued, encrypting or failed): the removal, the edit, then the
  message. Nobody else received them, so nothing is redacted.
- The message menu also has Retry and Cancel, in their own group, for a message, edit or removal that failed or is
  waiting (see TL-TML-019).
- Element's unsent messages bar under the timeline stays: "Some of your messages have not been sent" with "Delete all"
  and "Retry all".

**Data and interop:** None beyond resending the same events. Upstream's local echo statuses are kept: `queued`,
`encrypting`, `sending`, `not_sent`, `cancelled`. Strings `telement|message_status|failed` (the mark's name) and
`telement|message_status|resend`; Delete is upstream's `action|delete`.

**Settings:** None.

**Desktop reference:**

- Code:
    - [FailedMessageMark.tsx](../apps/web/src/telement/timeline/FailedMessageMark.tsx)
    - [pendingEvents.ts](../apps/web/src/telement/timeline/pendingEvents.ts) (`resendFailed`, `cancelPending`)
    - [FailedMessageMarkViewModel.ts](../apps/web/src/viewmodels/telement/timeline/FailedMessageMarkViewModel.ts)
    - [FailedMessageMarkView.tsx](../packages/shared-components/src/telement/room/timeline/FailedMessageMarkView/FailedMessageMarkView.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Failed messages; decision log 2026-11-21 and
  2026-11-23.
- Tests: [pendingEvents.test.ts](../apps/web/src/telement/timeline/pendingEvents.test.ts),
  [FailedMessageMarkViewModel.test.ts](../apps/web/src/viewmodels/telement/timeline/FailedMessageMarkViewModel.test.ts),
  [FailedMessageMarkView.test.tsx](../packages/shared-components/src/telement/room/timeline/FailedMessageMarkView/FailedMessageMarkView.test.tsx);
  stories `FailedMessageMarkView` `Default`, `MenuOpen`.

**Mobile notes:**

- A tap on the mark opens the menu: a SwiftUI `Menu` on the mark, or an anchored `DropdownMenu` in Compose. Make the
  touch target at least 44pt or 48dp around the 16px mark.
- matrix-rust-sdk sends through its send queue, which keeps a failed local echo; Resend and Delete map to retrying and
  aborting that echo. Check how the queue handles a room it stopped after a failure.
- Telegram's mobile apps offer the same choice from the failed mark.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-010 Pinned message mark

**What:** A pinned message in bubbles shows Telegram's small tilted pin before its time, in place of Element's
"Pinned message" pill.

**Behavior:**

- The pin is the room list's pin glyph (Compound `PinSolidIcon`) in a 12px box, rotated 45 degrees toward the text that
  follows it (-45 degrees in right-to-left text), in the time's color, 4px before the time (see TL-TML-006).
- It is `role="img"` with the label "Pinned message".
- It appears or disappears as soon as the room's pinned events change, without waiting for a redraw.
- The modern and IRC layouts keep Element's "Pinned message" badge among the reactions.
- Pinning and unpinning stay in the message menu ("Pin" or "Unpin") for people allowed to change the room's pins. The
  pinned messages banner and card are TL-ROM-007.

**Data and interop:** Reads `m.room.pinned_events` state (`{"pinned": ["$event_id", ...]}`), upstream. Pin and Unpin
rewrite that list.

**Settings:** None.

**Desktop reference:**

- Code:
    - [PinnedMarkView.tsx](../packages/shared-components/src/telement/room/timeline/PinnedMarkView/PinnedMarkView.tsx)
    - [EventTileDerivedState.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.ts)
      (`getFooterDisplayState`, `showPinBeforeTimestamp`)
    - [EventTile.tsx](../apps/web/src/components/views/rooms/EventTile.tsx) (`onRoomStateEvents`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Bubble status; decision log
  2026-11-19.
- Tests: [PinnedMarkView.test.tsx](../packages/shared-components/src/telement/room/timeline/PinnedMarkView/PinnedMarkView.test.tsx),
  [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("Telegram's pin on pinned
  messages"), [EventTileDerivedState.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.test.ts);
  story `PinnedMarkView` `Default`.

**Mobile notes:**

- SF Symbol `pin.fill` or Material `PushPin`, rotated 45 degrees. Watch the room's pinned events through the SDK's room
  info so the mark updates live.
- Element X has pinned messages with a banner (not in the research; check), so the data side is there.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-011 Media, file and card bubbles

**What:** Pictures, videos, files, audio, maps and cards sit in bubbles as in Telegram, with their time over the media
or in the bubble's corner.

**Behavior:**

- A captioned picture or video is one bubble: the media spans its top, clipped to the bubble's corners (4px where the
  run joins), with the caption below in a text bubble's padding and time. The caption and the reactions wrap within the
  media's width. Media narrower than 160px is centered in a bubble 160px wide, so the caption doesn't wrap one word per
  line. Under a reply quote the media is inset like the quote, with corners of 4px.
- Pictures, videos and stickers without a caption have no bubble and carry their time as a badge over the media's
  bottom end corner, 8px in: a pill with 2px 8px padding on `rgb(0 0 0 / 55%)`, 11px medium white text on a 16px line,
  20px tall. A small picture grows to fit the badge. Location maps carry the badge too; the text shown when a map fails
  keeps the plain time.
- Files, audio and voice messages are bubbles with or without a caption; their card drops its own frame, so the bubble
  is the card, and sits as far from the bubble's start as from its top and bottom.
- An audio or voice bubble (`m.audio`, voice messages included, with or without a caption) is no wider than a text
  bubble of the same sender at its widest (TL-TML-003): the text limit plus 12px of padding on each side. In a narrow
  timeline (a thread, or the room beside the right panel) a long name or a whole waveform fills it, so the bubble
  starts and ends where that text bubble would. The limit includes all of the bubble's padding: 8px before the player,
  and after it the time's column (an 8px gap, the time with its pin and checks, then 12px), or 12px when a caption or
  reactions below carry the time. When the player doesn't fit, the player shrinks and the bubble keeps its width: an
  audio file's name is cut short with an ellipsis and its seek bar shortens, and a voice message's waveform is clipped
  at its end. The play button and the voice message's duration keep their size. The player never runs under the time,
  and the bubble never runs past the timeline's end. Upstream keeps the player itself at most 243px wide (`MediaBody`),
  so the limit changes nothing in a wide room.
- A file bubble is as wide as the file's name needs, at least Telegram's 268px minimum (`msgFileMinWidth`) and at most
  a text bubble's widest text plus 8px before the card and the time's column after it, where the name is cut short.
  That is the time's width plus 4px wider than the audio and voice limit, so a file bubble at its widest reaches into
  the far-side gap of TL-TML-003. It keeps no column for the time: its end padding is 12px, and the time ends the
  file's size line or the caption. A file's buttons are 36px.
- Known gap, deferred on 2026-12-17: with audio and voice bubbles capped at a text bubble's width, a file bubble can
  be the wider one. Someone else's file bubble with a long name ends 34px past their text and audio bubbles, and the
  user's own file bubble runs past the end of a timeline narrower than 317px: by 7px at 310px and by 25px at 280px.
  How wide a file bubble may be is still to decide; it will then fit the timeline as audio does.
- Link previews sit inside the bubble's padding with 4px corners (TL-TML-035). Polls are drawn in bubbles (TL-TML-037).
- Legacy 1:1 call cards are as wide as their content, always in their stacked layout, with the time in their bottom end
  corner.
- Cards and media round to 12px in bubbles and 8px in the modern and IRC layouts (one variable,
  `--MBody-border-radius`).
- Narrow media keeps a plain fill around it, and a loading picture's box takes the bubble gray.
- Hidden media's placeholder takes the next gray up, so it stays visible on the bubble and on the page.
- Element's captioned-media timestamp change (`v1.12.34`, #35644) is skipped, so a captioned picture stays one media
  line.

**Data and interop:** None (local presentation only). Media events stay upstream's `m.image`, `m.video`, `m.file`,
`m.audio` and `m.location`, with captions as `body` plus `filename` (MSC2530). A voice message is an `m.audio` event
with `org.matrix.msc3245.voice` (TL-DAT-010) and takes the audio bubble's width rule.

**Settings:** None here. "Image size" (Settings > Appearance) and media visibility are in the media area.

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (captioned media, audio and file bubbles, the audio and voice bubble's `max-inline-size`, file bubble width, the
      media badge)
    - [MediaBody.module.css](../packages/shared-components/src/room/timeline/event-tile/body/MediaBody/MediaBody.module.css)
      (upstream's 243px player)
    - [EventTile.tsx](../apps/web/src/components/views/rooms/EventTile.tsx) (`isProbablyMedia`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Cards and media, and Bubble
  size and contents; [Open questions](../TELEMENT.md#open-questions) > Deferred work (file bubbles in a narrow
  timeline); decision log 2026-11-12, 2026-11-13 and 2026-12-17 ("An audio or voice bubble is no wider than a text
  bubble, its time column included"); [upstream merge log](../TELEMENT.md#upstream-merge-log) `v1.12.34`.
- Tests: [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts) ("a captioned picture or video",
  "audio, voice messages and files", "end an audio player with a long name and a whole voice message where a text
  bubble of the same sender ends in a 320px timeline, inside it and clear of the time", "a file bubble": "is as wide
  as a text bubble's widest content with an audio bubble's padding and time column for a name too long for it, and
  cuts the name short only there"),
  [TimelineCards.test.browser.ts](../apps/web/src/telement/TimelineCards.test.browser.ts) ("round every card kind by the
  layout", "a legacy call card", "the time over a location map"); stories `EventTileView` `MediaBubble`, `VideoBubble`,
  `MediaReplyBubble`, `StickerBubble`.

**Mobile notes:**

- Clip media with the bubble's shape (`Modifier.clip(shape)`, `.clipShape`), and draw the badge as an overlay pinned to
  the media's bottom end corner.
- Media players, viewers and the download ring are in the media area (TL-MED-*); this entry only places them.
- The audio and voice limit applies on a phone even in the room. On a 390pt iPhone a text bubble is at most 274pt wide
  (TL-TML-003), which leaves the player of another person's voice message about 216pt once the 8pt before it and the
  time's column of about 50pt are taken, less than upstream's 243pt. Work out the bubble's limit first and give the
  player what remains.
- Desktop clips the waveform's end because upstream's player draws a fixed 39 bars. Ask the owner before fitting the
  bars to the width instead, which would keep the whole recording visible.
- Don't copy the file bubble's overrun: a file bubble on a phone must end inside the screen. Ask the owner how wide it
  may be, the open point in the known gap above.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-012 Emoji-only messages

**What:** A message of only emoji has no bubble: the large emoji stand on the timeline with the time badge of a
picture.

**Behavior:**

- Which messages count is Element's rule (`bodyToNode` in `HtmlUtils.tsx`), kept: with "Enable big emoji in chat" on,
  the message's text (its sanitized `formatted_body` if it has one, else its `body`), trimmed and with every
  whitespace character and zero-width space (U+200B) removed, must match one or more emoji from Element's emoji regex
  and nothing else, and a `formatted_body` must not contain `http:` or `https:`, so a pill of a user whose name is
  emoji doesn't count. There is no limit on how many emoji. Element draws them at 48px on a 57px line.
- The emoji are the message's whole box, as a picture without a caption is: they start and end where a bubble would,
  without the text's 1px inset, and the leading of their line goes above the first line and under the last. They sit
  2px from the bubbles of their run and 8px above their reactions.
- The time is the dark badge of pictures (TL-TML-011) at the end of the last line, or of the reactions' row, centered on
  its 24px height. Over a colored wallpaper it is a frosted pill (TL-TML-032).
- The user's own emoji and their reactions end at the row's end, with the time last.
- A quoted reply keeps the bubble around the emoji.

**Data and interop:** None (local presentation only).

**Settings:** `TextualBody.enableBigEmoji` (account, default `true`), "Enable big emoji in chat" in Settings >
Preferences > Timeline.

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      ("A message of only emoji")
    - [HtmlUtils.tsx](../apps/web/src/HtmlUtils.tsx) (upstream's big emoji rule)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Bubble size and contents;
  decision log 2026-11-18 and 2026-11-21.
- Tests: [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("keeps %s large emoji
  2px from the bubbles of their run, as bubbles are", "puts reactions 8px under large emoji, as under a bubble's text,
  with the badge centered on their row");
  [OwnBubbles.test.browser.ts](../apps/web/src/telement/OwnBubbles.test.browser.ts) ("keeps the page's colors where
  there is no bubble: large emoji and their reactions, and an emote").

**Mobile notes:**

- Use the same detection as Element so a message is large on every Telement client. Telegram's mobile apps also drop
  the bubble for emoji-only messages, but only for a few emoji (up to three; not in the research, check); keep
  Element's rule, which has no limit.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-013 Reactions in bubbles

**What:** Reactions sit inside the bubble as Telegram's borderless pills, with the reactors' avatars in place of a small
count.

**Behavior:**

- They sit at the bubble's bottom, 8px under the message, starting on its padding; the bubble is as wide as the wider of
  the message and the reactions. The time ends their last row when it fits, else gets a row of its own.
- Messages drawn without a bubble (stickers, emotes, maps, pictures without a caption, large emoji) keep the reactions
  underneath, 8px away; under the user's own, they end where the message does.
- Chips are 24px pills without a border: other people's reactions in an accent tint (`bg-badge-accent`), the user's own
  in the solid accent with white text. Hovered: accent 500 (own: accent hovered); pressed: accent 600 (own: accent
  pressed). Counts are 13px medium tabular digits trimmed to their cap height.
- While three or fewer people reacted with an emoji, in DMs too, up to three 16px avatars of the reactors replace the
  count, each overlapping the next by 4px with a 1.5px gap cut around it. Low bandwidth mode shows initials only.
- The tooltip names the reaction itself ("reacted with" and the emoji, upstream used the shortcode); a custom image
  reaction shows its shortcode.
- Bubbles have no add-reaction button; reactions come from the message menu's quick reactions (TL-TML-020). The modern
  and IRC layouts keep Element's outlined chips, counts and add-reaction button.
- Element's other reaction behavior stays: clicking a chip adds or removes the user's reaction, and a message with more
  than nine different reactions shows the first eight and a "Show all" button (`MAX_ITEMS_WHEN_LIMITED = 8` in
  `ReactionsRowViewModel.ts`).

**Data and interop:** `m.reaction` with
`{"m.relates_to": {"rel_type": "m.annotation", "event_id": "$target", "key": "👍"}}`; removing one redacts the user's
own reaction event. Custom image reactions use an `mxc://` key and render only with the labs flag
`feature_render_reaction_images` (upstream). Avatars are 16px `crop` thumbnails of the reactors' room avatars.

**Settings:** None. `lowBandwidth` (upstream) turns the avatars into initials.

**Desktop reference:**

- Code:
    - [ReactionsRowButton.module.css](../packages/shared-components/src/room/timeline/event-tile/reactions/ReactionsRowButton/ReactionsRowButton.module.css)
    - [ReactionsRowButtonView.tsx](../packages/shared-components/src/room/timeline/event-tile/reactions/ReactionsRowButton/ReactionsRowButtonView.tsx)
    - [ReactionsRowButtonViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/reactions/ReactionsRowButtonViewModel.ts)
      (`MAX_REACTORS_SHOWN = 3`, `REACTOR_AVATAR_SIZE_PX = 16`)
    - [ReactionsRowButtonTooltipViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/reactions/ReactionsRowButtonTooltipViewModel.ts)
    - [ReactionsRowViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/reactions/ReactionsRowViewModel.ts)
      (`hasAddReactionButton`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Timeline pieces; decision log
  2026-11-18, 2026-11-19 and 2026-11-23.
- Tests: [ReactionsRowButtonViewModel.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/reactions/ReactionsRowButtonViewModel.test.ts),
  [ReactionsRowButtonTooltipViewModel.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/reactions/ReactionsRowButtonTooltipViewModel.test.ts),
  [ReactionsRowShape.test.tsx](../packages/shared-components/src/room/timeline/event-tile/reactions/ReactionsRow/ReactionsRowShape.test.tsx);
  stories `ReactionsRowButton` `WithReactors`, `WithReactorsSelected`.

**Mobile notes:**

- Lay chips out with Compose's `FlowRow` or a SwiftUI flow `Layout`, leaving room for the time on the last row.
- Touch has no tooltip: a long press on a chip should list who reacted, as Telegram's mobile apps and Element X do (not
  in the research; check Element X).
- matrix-rust-sdk's timeline groups reactions by key with their senders, and toggles the user's own.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-014 Date pills

**What:** Date separators, and every other timeline separator, are Telegram's centered pills without lines.

**Behavior:**

- A pill is at least 24px tall (the compact modern layout too), with 4px 8px padding, corners of 12px (half a line, so a
  wrapped label is a rounded box), 13px medium primary text on the opaque `bg-badge-secondary`, and 8px above and below.
- Upstream drew the date between two lines in 15px text. Search results, the edit history, exports and the late event
  separator use the same pill, and the quote lines of formatted text and reply quotes are 2px pills too.
- Labels are Element's: "Today", "Yesterday" (`Intl.RelativeTimeFormat` with `numeric: "auto"`, capitalized), the
  long weekday name for a day less than 6 × 24 hours ago, else the full date (`Intl.DateTimeFormat` with short
  weekday, short month, day and year, such as "Thu, Nov 17, 2026", in the user's language and time zone), or always
  the full date when the config turns relative dates off and in exports.
- With Element's labs jump to date (`feature_jump_to_date`) on, the whole pill opens its menu, with the chevron 4px
  from the pill's end. Its menu uses the shared menu geometry, with rows inset 4px from both sides.
- Over a colored wallpaper the pills are frosted (TL-TML-032).

**Data and interop:** None (local presentation only). Jump to date calls `/timestamp_to_event` (MSC3030, spec v1.6),
upstream.

**Settings:** `UIFeature.timelineEnableRelativeDates` (config, upstream); labs `feature_jump_to_date` (upstream, default
off).

**Desktop reference:**

- Code:
    - [TimelineSeparator.module.css](../packages/shared-components/src/room/timeline/TimelineSeparator/TimelineSeparator.module.css)
    - [DateSeparatorView.module.css](../packages/shared-components/src/room/timeline/DateSeparatorView/DateSeparatorView.module.css)
    - [DateSeparatorViewModel.tsx](../apps/web/src/viewmodels/room/timeline/DateSeparatorViewModel.tsx)
      (`computeLabel`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Timeline pieces; decision log
  2026-11-12 and 2026-11-13.
- Tests: [TimelineSeparatorPill.test.tsx](../packages/shared-components/src/room/timeline/TimelineSeparator/TimelineSeparatorPill.test.tsx),
  [DateSeparatorPill.test.tsx](../packages/shared-components/src/room/timeline/DateSeparatorView/DateSeparatorPill.test.tsx),
  [DateSeparatorViewModel.test.ts](../apps/web/src/viewmodels/room/timeline/DateSeparatorViewModel.test.ts),
  [MarkdownQuote.test.browser.ts](../apps/web/src/telement/MarkdownQuote.test.browser.ts); stories `TimelineSeparator`
  `Default`, `WithDateEvent`, `WithLateEvent`.

**Mobile notes:**

- Telegram's mobile apps draw the same centered date pills.
- Format dates with the platform's localized formatters (`DateTimeFormatter`, `Date.FormatStyle`) and the same Today,
  Yesterday and weekday thresholds.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-015 Floating date while scrolling

**What:** While the timeline scrolls, the date of the first message in view floats at its top, as in Telegram.

**Behavior:**

- Main room timeline only. The pill (a date pill, TL-TML-014) sits 8px under the top of the timeline, which starts under
  the room header or the pinned message banner, centered on the timeline's content and moved in by the scrollbar's
  width. It sits above the messages and under the jump buttons.
- It shows while the timeline scrolls and hides 1 second after scrolling stops, fading over 200ms (at once with reduced
  motion).
- It doesn't show at the bottom of the timeline, where arriving messages scroll it, and hides while one of the
  timeline's own date pills is under it.
- The label follows the relative dates rule of TL-TML-014.
- It ignores the pointer and is hidden from screen readers (`aria-hidden`).

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- Code:
    - [TimelineFloatingDate.tsx](../apps/web/src/telement/room/TimelineFloatingDate.tsx)
    - [FloatingDateScrollPosition.ts](../apps/web/src/telement/room/FloatingDateScrollPosition.ts)
    - [measureTimelinePosition.ts](../apps/web/src/telement/room/measureTimelinePosition.ts)
    - [FloatingDateViewModel.ts](../apps/web/src/viewmodels/telement/room/FloatingDateViewModel.ts)
      (`FLOATING_DATE_IDLE_MS = 1000`)
    - [FloatingDateView.tsx](../packages/shared-components/src/telement/room/timeline/FloatingDateView/FloatingDateView.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Floating date; decision log 2026-11-23.
- Tests: [FloatingDateViewModel.test.ts](../apps/web/src/viewmodels/telement/room/FloatingDateViewModel.test.ts),
  [TimelineFloatingDate.test.tsx](../apps/web/src/telement/room/TimelineFloatingDate.test.tsx),
  [measureTimelinePosition.test.browser.ts](../apps/web/src/telement/room/measureTimelinePosition.test.browser.ts),
  [FloatingDateView.test.tsx](../packages/shared-components/src/telement/room/timeline/FloatingDateView/FloatingDateView.test.tsx);
  stories `FloatingDateView` `Visible`, `LongDate`, `Hidden`.

**Mobile notes:**

- Telegram's mobile apps show the same floating date while scrolling.
- Compose: derive the date from `LazyListState`'s first visible item and show it while `isScrollInProgress`, with a
  1-second delay before `AnimatedVisibility` hides it. SwiftUI or UIKit: observe the scroll offset and the visible rows.
- Hide it from TalkBack and VoiceOver, as on Desktop. Reduced motion: Android's "Remove animations"
  (`ANIMATOR_DURATION_SCALE` 0), iOS `UIAccessibility.isReduceMotionEnabled`.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-016 Informational rows

**What:** Membership changes and other informational rows are small centered-on-text rows that start on the bubble
column and end with their time, as a bubble's last line does.

**Behavior:**

- In every layout and at every font size the row's text, its avatar, pictures and the time are centered on the text's
  lines.
- In bubbles a row starts on the bubble column with a 14px avatar centered on the first line, then the text, then the
  time 8px after it on its last line; rows formatted by modules do the same. Rows stay at the start for the user's own
  events too. The text runs to the timeline's content edge. Rows have 2px above and below.
- A collapsed summary ("Alice and 3 others joined") ends its text with a text button reading Expand or Collapse, 8px
  after it, where a row has its time (upstream put the toggle at the row's far end). The message after a collapsed
  summary keeps a 20px gap, also when the read marker sits between them.
- The encryption, room creation and verification cards are centered under the date pills.
- In the modern layout informational avatars and padlocks center on the first line of text, and a room avatar change
  centers its small avatar on the text line.
- An undecryptable informational row ends with its time 8px after the text too.
- The room's intro at its start begins where a message's text does (the bubble column plus its padding), its warning
  card rounds like the cards in bubbles, and its "(edit)" is an "Edit" link with the period outside the encryption link.
- Over a colored wallpaper rows become frosted pills (TL-TML-032).

**Data and interop:** None (local presentation only).

**Settings:** Upstream's `showJoinLeaves`, `showDisplaynameChanges`, `showAvatarChanges` (Settings > Preferences >
Timeline), unchanged.

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`.stateInfo`, `.stateBubbleContainer`)
    - [GenericEventListSummary.tsx](../apps/web/src/components/views/elements/GenericEventListSummary.tsx)
    - [RoomAvatarEventView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/RoomAvatarEventView/RoomAvatarEventView.module.css)
    - [\_NewRoomIntro.pcss](../apps/web/res/css/views/rooms/_NewRoomIntro.pcss)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results; decision log 2026-11-24.
- Tests: [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("informational rows",
  "an informational row"), [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts) ("informational
  rows"); Playwright `timeline/event-list-summary.spec.ts`; stories `EventTileView` `InformationalBubble`,
  `BubbleContainerBubble`.

**Mobile notes:**

- Telegram's mobile apps center service messages as pills. Telement Desktop starts them on the bubble column with an
  avatar, and makes them pills only over a colored wallpaper; follow Desktop.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-017 Typing notice

**What:** The typing notice under the last message is informational text centered on small avatars, and it gives its
space back when it hides.

**Behavior:**

- 13px regular secondary text (upstream 15px semibold) beside 24px avatars, centered on them. A 1px ring in the page's
  color, drawn outside each avatar, sets overlapping avatars apart.
- In bubbles the text starts where text in a bubble does, and the last avatar is centered on the column of the message
  avatars; more avatars stack toward the start. In IRC the text starts where a message's text does.
- When it hides, the timeline gives its row back and the last message stays just above the composer. Element kept the
  space, which could leave a gap until the timeline reloaded.
- One-to-one chats keep Element's "Alice is typing…" text; the English overrides drop the space before the ellipsis in
  every typing string.

**Data and interop:** Reads `m.typing` ephemeral events, upstream. Sending them follows "Send typing notifications".

**Settings:** Upstream's `showTypingNotifications` and `sendTypingNotifications` (account, both default `true`, in
Settings > Preferences), unchanged.

**Desktop reference:**

- Code:
    - [\_WhoIsTypingTile.pcss](../apps/web/res/css/views/rooms/_WhoIsTypingTile.pcss)
    - [MessagePanel.tsx](../apps/web/src/components/structures/MessagePanel.tsx) (`onTypingShownOrHidden`)
    - [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json) (`timeline|typing_indicator|*`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Typing notice;
  [Open questions](../TELEMENT.md#open-questions); decision log 2026-11-16.
- Tests: [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("the start of a room
  and the typing notice").

**Mobile notes:**

- Telegram's mobile apps show typing in the chat header ("typing…") rather than in the timeline. Desktop parity is the
  timeline row; showing it in the header as well is an owner decision.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-018 Code blocks with a header line

**What:** A code block has Telegram's header line with its language and always-visible copy and expand buttons, so the
buttons never cover the code.

**Behavior:**

- The header is 28px tall with a 1px line under it: the language at the start (13px secondary text, from the fence's
  `language-…` class, drawn as typed), then the expand button (only when needed), then the copy button.
- Expand is offered only when the collapsed height, 30% of the window's height, hides lines (upstream: five lines or
  more).
- The code scrolls sideways, and fades out over 24px on each side that is scrolled out of view.
- The block's fill is one translucent gray step over what is behind it, with no outline. Code is drawn without the body
  font's contextual alternates. Line numbers, when shown, start at the block's padding.
- A reply's quote shows the code alone, without the header, clamped.
- Inline code is a chip on a 24px line; a link on inline code or in a block takes the accent's step for gray.
- Blocks in the editor and the Markdown viewer match sent ones.

**Data and interop:** Reads the language from `formatted_body` (`<pre><code class="language-ts">`), as the Matrix spec
recommends. Nothing new is sent.

**Settings:** Upstream's `expandCodeByDefault` (account, default `false`) and `showCodeLineNumbers` (account, default
`true`), Settings > Preferences > Code blocks, unchanged.

**Desktop reference:**

- Code:
    - [CodeBlock.tsx](../apps/web/src/components/views/messages/CodeBlock.tsx)
    - [getCodeBlockLanguage.ts](../apps/web/src/telement/code-block/getCodeBlockLanguage.ts)
    - [useCollapsible.ts](../apps/web/src/telement/code-block/useCollapsible.ts) (`COLLAPSED_HEIGHT_SHARE = 0.3`)
    - [useScrollEdges.ts](../apps/web/src/telement/code-block/useScrollEdges.ts)
    - [\_EventTile.pcss](../apps/web/res/css/views/rooms/_EventTile.pcss) (`.mx_EventTile_codeBlockHeader`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Code; decision log
  2026-11-23 and 2026-11-24.
- Tests: [CodeBlock.test.tsx](../apps/web/src/components/views/messages/CodeBlock.test.tsx),
  [getCodeBlockLanguage.test.ts](../apps/web/src/telement/code-block/getCodeBlockLanguage.test.ts),
  [useCollapsible.test.browser.tsx](../apps/web/src/telement/code-block/useCollapsible.test.browser.tsx),
  [useScrollEdges.test.browser.tsx](../apps/web/src/telement/code-block/useScrollEdges.test.browser.tsx).

**Mobile notes:**

- A horizontally scrolling text view with gradient masks on the scrolled sides (`drawWithContent` in Compose, a
  `CAGradientLayer` mask or SwiftUI `.mask` on iOS). Copy with `ClipboardManager` or `UIPasteboard`.
- Base the collapsed height on the screen's height (30%).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-019 Message menu (right-click, long press on mobile)

**What:** Right-clicking anywhere on a message opens Telegram-style actions: quick reactions above, then the message's
items in a fixed order.

**Behavior:**

- Right-clicking anywhere on a message row opens the menu, including on pictures and links (upstream left those to the
  browser). Text fields keep the browser's menu. The row takes focus on right-click, thread messages too, so closing the
  menu returns focus to the row without a ring around the whole room. The right-clicked message takes the selection
  band (TL-TML-023). No menu opens while the message is edited.
- Order, each group separated:
    1. header: the quick reactions capsule (TL-TML-020), in place of Element's "React" item;
    2. "Seen by N" (TL-TML-008);
    3. Retry and Cancel, for a message, edit or removal that failed or waits to send;
    4. "Save GIF" or "Remove from GIFs" (GIFs), Copy (selected text) or "Copy text", Quote, "Copy image",
       "Save as…", "Copy link" (the link under the pointer);
    5. Reply, "Reply in thread", Edit, Pin or Unpin;
    6. for stickers, "View pack" and "Add to favorites" or "Remove from favorites";
    7. "View in room", "Open in OpenStreetMap", "End poll", Forward, Share, Report, "Source URL", "View related event"
       (developer mode), "Show preview", Hide (shown media), "View source", "Resend N reaction(s)", "Expand quotes" or
       "Collapse quotes", "Collapse reply thread";
    8. Remove, in red.
- "Copy text" copies the whole message or caption without selecting it first: the plain `body` (of the latest edit)
  of an `m.text`, `m.notice` or `m.emote` message or of a captioned file, leaving out the quoted text of an old reply
  fallback. It is absent for other events (polls, locations, stickers), a file without a caption and a removed
  message. With text selected the item is Element's Copy.
- "Copy image" copies the picture under the pointer as PNG (an animated picture as its first frame), the full file for
  the message's own picture. Avatars, custom reactions, reply quotes, video posters and video sticker stills are not
  offered. It shows only where the browser can put PNG on the clipboard.
- "Copy link" is never offered for media download paths (`/_matrix/media/`, `/_matrix/client/v1/media/`) or `blob:`
  addresses.
- "Save as…" asks where to save (TL-MED-006). "Hide" hides shown media (TL-MED-009).
- "Reply in thread" also shows on a removed message that has a thread, in the room's timeline.
- "Expand quotes" and "Collapse quotes" show only while the reply quote is long enough to collapse; they do what Shift
  and a click on the quote do.
- "View source" shows only in developer mode (upstream always showed it).
- Electron's own picture context menu and `BasePlatform.allowOverridingNativeContextMenus()` are gone.
- Element's icons changed: Share uses `share-ios`, End poll the poll-end icon, Report the outline error icon, Source URL
  the pop-out icon, Collapse reply thread the collapse icon. "End Poll" reads "End poll".

**Data and interop:** Upstream's events for every action. Strings: `telement|timeline|context_menu|copy_text`,
`copy_image`, `hide_media`, `expand_quotes`, `collapse_quotes`, `quick_reactions`; `telement|media|save_as`.

**Settings:** "View source" needs `developerMode` (Settings > Help & about, or `/devtools`).

**Desktop reference:**

- Code:
    - [MessageContextMenu.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.tsx)
    - [getMessageContextMenuTarget.ts](../apps/web/src/telement/message-context-menu/getMessageContextMenuTarget.ts)
    - [getMessageText.ts](../apps/web/src/telement/message-context-menu/getMessageText.ts)
    - [copyImageToClipboard.ts](../apps/web/src/telement/message-context-menu/copyImageToClipboard.ts)
    - [GifMenuOption.tsx](../apps/web/src/telement/message-context-menu/GifMenuOption.tsx),
      [StickerMenuOptions.tsx](../apps/web/src/telement/message-context-menu/StickerMenuOptions.tsx)
    - [EventTile.tsx](../apps/web/src/components/views/rooms/EventTile.tsx) (`showContextMenu`,
      `loadContextMenuImage`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Message menu, Saving files;
  [Floating toolbar](../TELEMENT.md#floating-toolbar); decision log 2026-11-11 and 2026-11-18.
- Tests: [MessageContextMenu.test.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.test.tsx),
  [getMessageContextMenuTarget.test.ts](../apps/web/src/telement/message-context-menu/getMessageContextMenuTarget.test.ts),
  [getMessageText.test.ts](../apps/web/src/telement/message-context-menu/getMessageText.test.ts),
  [copyImageToClipboard.test.browser.ts](../apps/web/src/telement/message-context-menu/copyImageToClipboard.test.browser.ts),
  [EventTile.test.tsx](../apps/web/src/components/views/rooms/EventTile.test.tsx).

**Mobile notes:**

- Long press opens the menu, with a haptic tick. Telegram for iOS lifts the message over a blurred chat with the
  reactions capsule above it and the actions below, and Telegram for Android shows a popup with the same parts. UIKit's
  `UIContextMenuInteraction` has no public way to hang a reactions bar above the preview, so build the menu as a custom
  overlay on both platforms. Element X's long-press menu also leads with reactions (not in the research; check).
- Copy image: `UIPasteboard.general.image` on iOS; a `ClipData` with a `FileProvider` content URI on Android.
- Save as…: `UIDocumentPickerViewController(forExporting:)` on iOS, the Storage Access Framework's
  `ACTION_CREATE_DOCUMENT` on Android.
- Touch can't drag-select text inside a list row easily. Telegram's mobile "Select" menu item selects whole messages
  for bulk actions, not text; Telegram lets the user select part of a message's text in the long-press preview instead
  (not in the research; check). How Telement's mobile apps offer partial text selection, if at all, is an owner
  decision; "Copy text" covers copying the whole message.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-020 Quick reactions above the message menu

**What:** A capsule of six reactions sits above the message menu: the user's most used emoji, filled up with Telegram's
defaults, and a chevron that opens the full picker.

**Behavior:**

- Six reactions: the most used emoji from the emoji history, then Telegram's defaults, `👍` (U+1F44D), `❤️` (U+2764
  U+FE0F), `🔥` (U+1F525), `🥰` (U+1F970), `👏` (U+1F44F), `😁` (U+1F601), without duplicates.
- The capsule is a pill 8px above the menu, which is at least as wide as the capsule; its 32px round buttons are inset
  4px from every edge, and the emoji are 20px. The capsule and the menu cast one shadow together. The user's own
  reactions among them have the accent 300 fill (400 hovered); one the user may not remove is dimmed to 50%.
- Choosing an emoji adds the reaction and records the emoji in the history, or, when it is already the user's reaction
  and self-redaction is allowed, redacts it. Either way the menu closes and focus returns to the timeline's composer.
- The chevron ("React") opens the full reaction picker in the capsule's place, without Element's own quick reactions
  bar, and the menu is hidden while the picker is open.
- The capsule follows reactions made from other sessions while it is open.
- Keys: Left and Right move along the capsule in reading order, Down moves to the menu's first item, Up does nothing.
- The history also records emoji inserted in the composer and status emoji (TL-SEC-011).

**Data and interop:**

- Reactions: `m.reaction` as in TL-TML-013.
- History: account data `m.recent_emoji`, `{"recent_emoji": [{"emoji": "👍", "total": 12}, ...]}`, most recent first,
  at most 100 entries. Using an emoji moves it to the front and adds 1 to its `total`; the quick reactions take the
  highest totals, ties in recency order. The legacy `io.element.recent_emoji` (`[["👍", 12], ...]`) is read and
  merged, keeping the higher count, and never written: Element Web, and so Telement Desktop, writes only
  `m.recent_emoji`.
- matrix-rust-sdk's recent emoji API (`add_recent_emoji`, `get_recent_emojis`) uses `io.element.recent_emoji`; a port
  on it must write `m.recent_emoji` itself (`set_account_data`) and read the legacy type only to merge.

**Settings:** None.

**Desktop reference:**

- Code:
    - [getQuickReactions.ts](../apps/web/src/telement/message-context-menu/getQuickReactions.ts)
      (`QUICK_REACTION_COUNT = 6`)
    - [MessageQuickReactions.tsx](../apps/web/src/telement/message-context-menu/MessageQuickReactions.tsx)
    - [\_MessageQuickReactions.pcss](../apps/web/res/css/telement/_MessageQuickReactions.pcss)
    - [recent.ts](../apps/web/src/emojipicker/recent.ts) (upstream history, `STORAGE_LIMIT = 100`)
    - [AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Message menu; decision log 2026-11-18 and
  2026-11-19.
- Tests: [getQuickReactions.test.ts](../apps/web/src/telement/message-context-menu/getQuickReactions.test.ts),
  [MessageQuickReactions.test.tsx](../apps/web/src/telement/message-context-menu/MessageQuickReactions.test.tsx),
  [MessageQuickReactions.test.browser.ts](../apps/web/src/telement/message-context-menu/MessageQuickReactions.test.browser.ts).

**Mobile notes:**

- The capsule is part of the long-press overlay (TL-TML-019); the chevron opens the emoji picker as a sheet.
- Telegram's mobile apps also react on a double tap, with the "Quick Reaction" the user picks ("DOUBLE TAP ON A MESSAGE
  TO REACT" on iOS, "Quick Reactions" on Android). Which emoji a double tap sends in Telement is an owner decision; the
  first quick reaction is the obvious candidate.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-021 No hover toolbar

**What:** Hovering a message shows no action toolbar, as in Telegram; the right-click menu has every action.

**Behavior:**

- Element's floating toolbar shows only for keyboard focus inside the message (macOS keyboards have no context menu
  key), never on hover, and never on previews such as the Forward dialog's.
- Its download button saves through "Save as…".
- The empty Threads and Pinned messages cards tell people to right-click a message (TL-ROM-004, TL-ROM-007).
- In the thread list a thread has its own right-click menu with "View in room" and "Copy link to thread", and its
  toolbar shows only for keyboard focus. The edit history dialog keeps the toolbar on hover, as it has no menu.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- Code:
    - [EventTileDerivedState.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.ts)
      (`getShouldShowMessageActionBar`)
    - [EventTileActionBarViewModel.ts](../apps/web/src/viewmodels/room/EventTileActionBarViewModel.ts)
    - [ThreadListTileContextMenu.tsx](../apps/web/src/telement/message-context-menu/ThreadListTileContextMenu.tsx)
    - [ThreadPanel.tsx](../apps/web/src/components/structures/ThreadPanel.tsx)
- TELEMENT.md: [Floating toolbar](../TELEMENT.md#floating-toolbar); decision log 2026-11-16.
- Tests: [EventTileDerivedState.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/EventTileDerivedState.test.ts),
  [ThreadListTileContextMenu.test.tsx](../apps/web/src/telement/message-context-menu/ThreadListTileContextMenu.test.tsx),
  [ThreadsMenus.test.browser.ts](../apps/web/src/telement/ThreadsMenus.test.browser.ts); Playwright
  `threads/threads.spec.ts`.

**Mobile notes:**

- Touch has no hover; the long-press menu is the only action surface. The thread list's menu becomes a long press on a
  thread with the same two items.
- With a hardware keyboard on iPad or Android, a focused message may show the actions, as on Desktop.

**Priority:** Desktop-only. Its phone counterpart, the thread list's long-press menu, is part of TL-ROM-004.

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-TML-022 Double-click a message to reply

**What:** Double-clicking a message outside its text and controls starts a reply to it, as Telegram for macOS does.

**Behavior:**

- Counts: the bubble's padding, the space beside the bubble and between messages. The second press doesn't select the
  nearest word.
- Doesn't count: text (where a double click still selects a word), links, buttons (avatars, reactions, names), fields,
  media and anything with a button, link, slider, checkbox, radio, switch or menu item role.
- Works in the room's and a thread's timeline only, when the user may send messages there, the message isn't being
  edited and the message is actionable (the message menu would offer Reply). It does what the menu's Reply does.

**Data and interop:** The reply itself is TL-TML-034.

**Settings:** None.

**Desktop reference:**

- Code:
    - [isReplyDoubleClick.ts](../apps/web/src/telement/timeline/isReplyDoubleClick.ts) (`CONTROL_SELECTOR`,
      `isOverText`)
    - [canReplyOnDoubleClick.ts](../apps/web/src/telement/timeline/canReplyOnDoubleClick.ts)
    - [EventTile.tsx](../apps/web/src/components/views/rooms/EventTile.tsx) (`onMouseDown`, `onDoubleClick`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Replying; decision log 2026-11-23.
- Tests: [isReplyDoubleClick.test.browser.ts](../apps/web/src/telement/timeline/isReplyDoubleClick.test.browser.ts),
  [canReplyOnDoubleClick.test.ts](../apps/web/src/telement/timeline/canReplyOnDoubleClick.test.ts),
  [EventTile.test.tsx](../apps/web/src/components/views/rooms/EventTile.test.tsx).

**Mobile notes:**

- The mobile counterpart is swiping a message from right to left to reply ("Swipe left on any message to reply to it"
  in both Telegram mobile apps), with the same eligibility rules; Telegram for macOS also replies with "Swipe From Right
  To Left" on a trackpad. Element X has swipe to reply (not in the research; check).
- A double tap reacts on mobile (TL-TML-020), so it must not also reply.

**Priority:** Desktop-only. Its phone counterpart, swiping a message to reply, is P1 and is tracked here.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-023 Selection band

**What:** Every layout has one selection band, an accent tint behind the message being acted on.

**Behavior:**

- The band marks the message whose menu is open, the message a jump lands on, and, in place of a focus ring, the message
  with keyboard focus or the one chosen as the reply target with the composer's keys (TL-CMP-005).
- Color: `--tl-color-bg-message-selected`, `color-mix(in srgb, accent-400 40%, accent-500)` in light themes and
  `color-mix(in srgb, accent-300 60%, accent-400)` in dark ones. It covers the highlight of a message that mentions the
  user. Upstream used a gray band for the right-clicked and jumped-to message and a focus ring for keyboard focus.
- In bubbles the band spans the row: from one avatar gap (8px) before the start margin to the end margin, 1px past the
  row at the top and bottom, with 4px corners. The avatar beside a selected message stays above the band, in threads
  too. In the modern and IRC layouts the band fills the message's line.
- Secondary text drawn on the band (informational rows, messages without a bubble, the modern and IRC lines) takes a
  deeper gray (`gray-1000`), to stay 4.5:1.
- A jumped-to message lights up and fades back over 1.5s (ease-in); with reduced motion it holds for 2s, then goes. The
  user's own bubble fades from its highlighted fill the same way (TL-TML-004).
- The keyboard focus ring stays in forced colors (which draw no band), while a message is edited and in the side panels'
  lists. A message being edited in the modern and IRC layouts keeps its gray.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- Code:
    - [tokens.css](../packages/shared-components/src/telement/tokens.css) (`--tl-color-bg-message-selected`)
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`jumpFlash`, `.stateSelected`, `.stateKeyboardTarget`)
    - [EventTile.tsx](../apps/web/src/components/views/rooms/EventTile.tsx) (`isKeyboardTarget`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Selected band;
  [Colors, type and components](../TELEMENT.md#colors-type-and-components) > Focus; decision log 2026-11-23 and
  2026-11-24.
- Tests: [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts) ("the band behind a selected or
  highlighted message"), [TimelineNavigation.test.browser.ts](../apps/web/src/telement/TimelineNavigation.test.browser.ts)
  ("the message the keyboard is on", "a message being edited"),
  [FocusRings.test.browser.ts](../apps/web/src/telement/FocusRings.test.browser.ts); stories `EventTileView`
  `SelectedRoom`, `ThreadBubbleSelected`.

**Mobile notes:**

- Show the band behind the message while its long-press menu is open, unless the overlay already lifts the message over
  a blurred chat as Telegram for iOS does; then the jump highlight is the band's main use.
- Keep the 1.5s fade for jumps and the 2s hold under reduced motion.
- Keyboard focus applies to hardware keyboards and, as an accessibility focus indicator, to switch control.

**Priority:** P1 for menus and jumps; P2 for the keyboard parts.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-024 Jump to bottom: counter and "Back to where you were"

**What:** The jump to bottom button counts unread messages like the chat list and, after a jump, first returns to the
message the jump started from.

**Behavior:**

- A 36px outlined circle (upstream 38px) with a 24px chevron, 24px from the timeline's end and bottom, filled while
  hovered and a step deeper while pressed.
- Its count is the room list's counter, centered on the circle's bottom edge: white on the accent with or without
  mentions, gray only in a muted room without mentions, never red (upstream used gray, and red for highlights).
- After a jump from a reply's quote, a pinned message (banner or card), "View in timeline" or a search result, the
  button's label is "Back to where you were", and a press returns to the message the jump started from (the replying
  message for a quote, else where the timeline was being read), highlighted as a jump (TL-TML-023). A second press goes
  on to the previous place, then to the bottom.
- Up to 10 places are kept, the oldest dropped first. A jump whose starting place is its target, or the place recorded
  last, adds nothing; a jump that starts from the bottom of the timeline records no reading position. Scrolling to the
  bottom or pressing Escape clears them.

**Data and interop:** None (local presentation only). String `telement|timeline|jump_back` ("Back to where you were").

**Settings:** None.

**Desktop reference:**

- Code:
    - [JumpToBottomButton.tsx](../apps/web/src/components/views/rooms/JumpToBottomButton.tsx)
    - [\_JumpToBottomButton.pcss](../apps/web/res/css/views/rooms/_JumpToBottomButton.pcss)
    - [TimelineReturns.ts](../apps/web/src/telement/room/TimelineReturns.ts) (`MAX_RETURNS = 10`)
    - [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx) (`recordTimelineJump`, `onJumpToBottomClick`)
    - [ReplyTileViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/ReplyTileViewModel.ts)
      (`telement_jump_origin`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Jumping back, Unread mentions; decision log
  2026-11-23.
- Tests: [JumpToBottomButton.test.tsx](../apps/web/src/components/views/rooms/JumpToBottomButton.test.tsx),
  [TimelineReturns.test.ts](../apps/web/src/telement/room/TimelineReturns.test.ts),
  [RoomView.test.tsx](../apps/web/src/components/structures/RoomView.test.tsx).

**Mobile notes:**

- Telegram's mobile apps have the same round down button with a counter, and it also goes back after a jump to a
  replied message (not in the research; check).
- Keep the 36px look but a 44pt or 48dp touch target, and use "Back to where you were" as the accessibility label while
  places are kept.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-025 Unread mentions button

**What:** Telegram's @ button jumps through the unread messages that mention the user, oldest first.

**Behavior:**

- A 36px outlined circle (1.3px border in the tertiary icon color, canvas fill, hover and pressed fills) with a 24px @,
  24px from the timeline's end and bottom, or 8px above jump to bottom while that shows. The room list's accent counter
  sits on its top end edge. It shows only while there is at least one unread mention.
- It counts the unread messages in the loaded main timeline that mention the user: the messages after the user's read
  receipt, stopping at the user's own last message, that aren't hidden and count as unread, and that the user's push
  rules highlight, evaluated without the room's mute rule (as in TL-LST-012).
- Each press jumps to the next unread mention after the one it jumped to last, oldest first, wrapping after the newest,
  highlighted as a jump. A mention stops counting once it is read, so the button goes once the room is read.
- It updates on new messages, timeline resets, receipts, redactions and decryption.
- Tooltip "Next unread mention"; accessible label "1 unread mention" or "N unread mentions".
- It replaces Element's "Jump to first unread message" bar (`TopUnreadMessagesBar`, deleted). Jumping to the first
  unread message is now only Shift+Page Up.

**Data and interop:** Reads `m.receipt` and the user's push rules (`m.push_rules`); writes nothing. Strings
`telement|timeline|next_unread_mention` and `telement|timeline|unread_mentions` (shared-components).

**Settings:** None.

**Desktop reference:**

- Code:
    - [UnreadMentionsButton.tsx](../apps/web/src/telement/room/UnreadMentionsButton.tsx)
    - [findUnreadMentions.ts](../apps/web/src/telement/room/findUnreadMentions.ts)
    - [countUnreadMessages.ts](../apps/web/src/telement/room-list/countUnreadMessages.ts) (`getUnreadMessages`,
      `createUnmutedPushProcessor`)
    - [UnreadMentionsButtonViewModel.ts](../apps/web/src/viewmodels/telement/room/UnreadMentionsButtonViewModel.ts)
    - [UnreadMentionsButtonView.tsx](../packages/shared-components/src/telement/room/timeline/UnreadMentionsButtonView/UnreadMentionsButtonView.tsx)
    - [\_UnreadMentionsButton.pcss](../apps/web/res/css/telement/_UnreadMentionsButton.pcss)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Unread mentions; decision log 2026-11-23.
- Tests: [findUnreadMentions.test.ts](../apps/web/src/telement/room/findUnreadMentions.test.ts),
  [UnreadMentionsButtonViewModel.test.ts](../apps/web/src/viewmodels/telement/room/UnreadMentionsButtonViewModel.test.ts),
  [UnreadMentionsButtonView.test.tsx](../packages/shared-components/src/telement/room/timeline/UnreadMentionsButtonView/UnreadMentionsButtonView.test.tsx),
  [TimelineNavigation.test.browser.ts](../apps/web/src/telement/TimelineNavigation.test.browser.ts) ("the unread mentions
  button"); stories `UnreadMentionsButtonView` `OneDigit`, `TwoDigits`.

**Mobile notes:**

- Telegram's mobile apps stack the same @ button above the down button.
- Evaluate the user's push rules for each unread message with the room's mute rule left out, as the chat list does.
  matrix-rust-sdk has a push rule evaluator; check what its FFI exposes for this.
- Shift+Page Up applies to hardware keyboards only.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-026 Unread line and read marker while watching

**What:** Someone watching the chat without touching the mouse or keyboard doesn't see an unread line for messages that
arrive in front of them, and an old line goes away on its own.

**Behavior:**

- A message from someone else that arrives at the bottom of a focused, visible window draws no unread line: the read
  marker moves past it. Upstream drew the line unless the user had moved the mouse or typed recently.
- An existing line goes away on its own while the window stays focused and visible for the read marker's timeout (3s
  while the marker is in view, 30s while it is out of view), without any input. It fades out only where it was drawn, so
  no line flashes as the marker moves on from the last message.
- Only the marker moves: read receipts and the fully read marker are still sent only once the user is active (mouse or
  keyboard input), as upstream. A marker moved while the user only watched is sent when they next act.
- A timeline too short to scroll manages the marker too.

**Data and interop:** `m.read` receipts (or `m.read.private` when "Send read receipts" is off) and `m.fully_read` room
account data, as upstream; Telement changes only when the line is drawn, not when they are sent. Threads use threaded
receipts and have no fully read marker.

**Settings:** Upstream's `readMarkerInViewThresholdMs` (device, default 3000) and `readMarkerOutOfViewThresholdMs`
(device, default 30000), the two read marker lifetime fields in Settings > Preferences > Advanced (TL-SET-019);
`sendReadReceipts` (account, default `true`, Settings > Security & privacy).

**Desktop reference:**

- Code:
    - [AppFocusTimer.ts](../apps/web/src/telement/timeline/AppFocusTimer.ts) (`isAppFocused`)
    - [TimelinePanel.tsx](../apps/web/src/components/structures/TimelinePanel.tsx) (`isUserWatching`,
      `updateReadMarkerWhileAppFocused`, `rememberWatchedReadMarker`, `updateReadMarker`)
    - [MessagePanel.tsx](../apps/web/src/components/structures/MessagePanel.tsx) (`getSnapshotBeforeUpdate`, ghost
      markers)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Unread line; decision log 2026-11-24.
- Tests: [AppFocusTimer.test.ts](../apps/web/src/telement/timeline/AppFocusTimer.test.ts),
  [TimelinePanel.test.tsx](../apps/web/src/components/structures/TimelinePanel.test.tsx),
  [TimelineShell.test.browser.ts](../apps/web/src/telement/TimelineShell.test.browser.ts) ("the read marker");
  Playwright `read-receipts/read-receipts.spec.ts`.

**Mobile notes:**

- "Focused and visible" is the app in the foreground with the chat on screen: `Lifecycle.State.RESUMED` and window focus
  on Android, `scenePhase == .active` with the chat view visible on iOS.
- On a phone, any touch or scroll is the activity that sends receipts. Whether simply having the chat open in the
  foreground counts as reading is an owner decision; Desktop says no.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-027 Escape in a room

**What:** Escape closes what is open in the room in a fixed order before it marks the room read.

**Behavior:**

- First it closes the in-room search bar and returns focus to the composer.
- If the right panel is open and the timeline has nothing to dismiss (no unread line in view or above it, no highlighted
  message, no places to jump back to, not scrolled up), the key is left for the panel, which closes.
- Otherwise it clears the places to jump back to (TL-TML-024), dismisses the unread line (moves the fully read marker
  to the user's read receipt and sends both at once) and jumps to the live timeline, which then reads the room, as
  upstream's Escape did.

**Data and interop:** Marking read sends the receipts and fully read marker of TL-TML-026.

**Settings:** None.

**Desktop reference:**

- Code: [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx) (`onReactKeyDown`, `hasTimelineToDismiss`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Side panes, Search in a room.
- Tests: [RoomView.test.tsx](../apps/web/src/components/structures/RoomView.test.tsx).

**Mobile notes:**

- Android's back gesture should close the search bar first, then leave the chat; it must not jump or mark read
  (TL-TML-028). A hardware keyboard's Escape on iPad or Android can follow Desktop.

**Priority:** Desktop-only. Its phone counterpart, the back gesture closing the in-room search before it leaves the
chat, is part of TL-TML-028.

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-TML-028 In-room message search bar

**What:** A search bar over the timeline searches the open chat and steps through the results in the timeline, as
Telegram's in-chat search does.

**Behavior:**

- The room header's "Search messages" button opens and closes the bar; Ctrl+F (Cmd+F on macOS) always opens and focuses
  it, with no setting, and in a browser no longer opens the browser's find. Room info has no search field.
- Typing searches this room only, 300ms after the last key. The "Search all rooms / Search this room" switch was removed
  on 2026-12-12; the chat list's search covers all chats (TL-LST-020).
- Results show as a list in the timeline's place. Opening one shows it in the timeline under the bar, highlighted, with
  the term marked. "Older result" and "Newer result" (up and down chevrons) step through the results, loading more as
  needed, with "N of M" beside them; "Show results" returns to the list.
- The bar's × ("Close search") closes it and returns focus to the composer, and Escape in it does the same; the field's
  own clear button only empties it, and an empty field shows the timeline again.
- Opening a result from the list records the reading position for "Back to where you were" (TL-TML-024).
- In results and in the timeline a matched word is filled with the accent and written in white, with 4px corners.
- The bar says how many results were found ("N results found for “term”", upstream's `room|search|summary`), shows a
  spinner while searching or the error if the search failed.
- The end of the results, "No more results", is centered 13px secondary text. A search that found nothing has no end
  marker: the bar's "0 results found" already says so above the empty list. Results line up with the timeline's
  edges.

**Data and interop:** Server search (`POST /_matrix/client/v3/search`, `room_events` filtered to the room) and, in
Telement Desktop, the local Seshat index for encrypted rooms, as upstream. Strings
`telement|search|search_messages`, `older_result`, `newer_result`, `result_position`, `show_results`, `close_search`.

**Settings:** Removed `ctrlFForSearch` ("Use Ctrl + F to search timeline"); a stored value is ignored.

**Desktop reference:**

- Code:
    - [RoomSearchAuxPanel.tsx](../apps/web/src/components/views/rooms/RoomSearchAuxPanel.tsx)
    - [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx) (`onSearchChange`, `closeSearch`,
      `leaveSearch`, `onToggleSearch`)
    - [RoomSearchView.tsx](../apps/web/src/components/structures/RoomSearchView.tsx)
    - [searchHits.ts](../apps/web/src/telement/room/searchHits.ts)
    - [Searching.ts](../apps/web/src/Searching.ts)
    - [\_EventTile.pcss](../apps/web/res/css/views/rooms/_EventTile.pcss) (`.mx_EventTile_searchHighlight`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Search in a room;
  [Next version](../TELEMENT.md#next-version) (S1 a); decision log 2026-11-23, 2026-11-24, 2026-11-26 and 2026-12-12.
- Tests: [RoomSearchAuxPanel.test.tsx](../apps/web/src/components/views/rooms/RoomSearchAuxPanel.test.tsx),
  [searchHits.test.ts](../apps/web/src/telement/room/searchHits.test.ts),
  [RoomView.test.tsx](../apps/web/src/components/structures/RoomView.test.tsx),
  [SearchHighlight.test.browser.ts](../apps/web/src/telement/SearchHighlight.test.browser.ts),
  [EventContentBodySearchHighlight.test.tsx](../packages/shared-components/src/room/timeline/event-tile/body/EventContentBodyView/EventContentBodySearchHighlight.test.tsx).

**Mobile notes:**

- A search button in the chat header turns the header into a search field. Telegram's mobile apps step through results
  with up and down arrows and an "N of M" count in a bar at the bottom, and switch to a list; match that.
- Element X searches through matrix-sdk-search, a local encrypted index (its backfill goes back about three months),
  plus `Client::run_search_backfill`. Check whether it can filter to one room; the server's `/search` covers unencrypted
  rooms.
- Android's back gesture closes the search first and only then leaves the chat. Closing the search neither jumps the
  timeline nor marks the room read, as Desktop's first Escape doesn't (TL-TML-027).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-029 Open thread summary marked as selected

**What:** The thread summary of the thread open in the right panel looks selected, as Telegram keeps the open topic
marked beside the conversation.

**Behavior:**

- The summary is a 40px row with 8px corners and a 24px thread icon 8px from its start (upstream 12px).
- While its thread is open in the room's right panel: a 2px accent border (the 1px border plus a 1px inset ring, so the
  size doesn't change) and the reply count and icon in the accent's step for gray. It updates as the right panel
  changes.
- The preview text fades into the summary's own fill under its chevron, not into the page's.
- In bubbles the summary lines up with the edge of the bubble above it, at the end for the user's own messages.

**Data and interop:** None (local presentation only). Threads are upstream's `m.thread` relations.

**Settings:** None.

**Desktop reference:**

- Code:
    - [ThreadSummary.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/ThreadSummary/ThreadSummary.module.css)
    - [ThreadSummaryViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/ThreadSummaryViewModel.ts)
      (`computeIsOpen`)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results; decision log 2026-11-23.
- Tests: [ThreadSummaryViewModel.test.ts](../apps/web/src/viewmodels/room/timeline/event-tile/ThreadSummaryViewModel.test.ts),
  [ThreadSummaryInsets.test.tsx](../packages/shared-components/src/room/timeline/event-tile/EventTileView/ThreadSummary/ThreadSummaryInsets.test.tsx);
  story `ThreadSummary` `Open`.

**Mobile notes:**

- On phones a thread opens full screen, so no summary is visible beside it; the selected look applies to tablets and
  iPad with the thread beside the chat.
- Element X keeps threads behind Labs (Android `feature.thread_timeline` defaults to false, iOS `threadsEnabled` to
  false); a port must turn them on.

**Priority:** P2 (tablets only)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-030 Editing messages

**What:** Edits keep Element's format; on Desktop the edit-in-place composer fits the bubble.

**Behavior:**

- The edit composer sits on the bubble's own padding: the field (the app's field spec: 1px border, 8px corners, one line
  36px tall with text 12px in, a darker border hovered, the focus color focused) and its buttons are 8px apart, and the
  link previews' bar sits 8px above the field. The bubble keeps no column for the time, which is hidden while editing.
- In the user's own bubble the field takes the translucent fill, and Save, disabled until the text changes, keeps a
  legible secondary white label (TL-TML-004).
- The Up arrow in an empty composer, which edits the user's last message, skips polls, which have no inline editor.
- "(edited)" stays after the text, in secondary text, polls included (TL-TML-037); an edited right-to-left message keeps
  its time clear of the text. The edit history dialog uses date pills.
- While an edit sends or fails, the message's status shows it (TL-TML-007); Resend and Delete apply to it (TL-TML-009).

**Data and interop:** Upstream's edits: an `m.room.message` with
`{"m.relates_to": {"rel_type": "m.replace", "event_id": "$original"}, "m.new_content": {...}}` and a `body` starting
`"* "`. Mentions (`attachMentions` in `utils/messages.ts`): `m.new_content` carries the edited message's full
`m.mentions`, while the edit event's own `m.mentions` lists only users (or `room`) the original didn't mention, so an
edit notifies only the newly mentioned. URL preview bundles (MSC4095, TL-TML-035) are attached to the new content when
enabled.

**Settings:** None.

**Desktop reference:**

- Code:
    - [\_EditMessageComposer.pcss](../apps/web/res/css/views/rooms/_EditMessageComposer.pcss)
    - [EventUtils.ts](../apps/web/src/utils/EventUtils.ts) (`findEditableEvent` skips polls)
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`.stateEditing`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Keyboard.
- Tests: [EventUtils.test.ts](../apps/web/src/utils/EventUtils.test.ts) (`findEditableEvent`),
  [EditComposer.test.browser.ts](../apps/web/src/telement/EditComposer.test.browser.ts); Playwright
  `editing/editing.spec.ts`; stories `EventTileView` `EditingBubble`.

**Mobile notes:**

- Telegram's mobile apps edit in the composer, with an "Edit message" bar above it, rather than inside the bubble, and
  so does Element X (not in the research; check). Do the same; the in-bubble editor is Desktop look.
- matrix-rust-sdk's timeline edits through the same `m.replace` format.
- The Up arrow edit applies to hardware keyboards; skip polls there too.

**Priority:** P1 (the edit format is P0, and the SDK provides it)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-031 Chat wallpaper: drawing and placement

**What:** The chosen wallpaper, Telegram's four-color gradient with a doodle pattern, is drawn behind the room's
timeline, and its gradient moves one step each time the user sends a message.

**Behavior:**

- Where: behind the room's timeline, its search results and the thread panel. Not behind the room header, the
  composer, the room list or the right panel's other cards. Only in the bubble layout.
- The gradient blends four colors placed on four of eight places (every other one). The places, as fractions of the
  width and height from the top start corner, are P0 `(0.8, 0.9)`, P1 `(0.6, 0.8)`, P2 `(0.35, 0.75)`, P3
  `(0.25, 0.4)`, P4 `(0.2, 0.1)`, P5 `(0.4, 0.2)`, P6 `(0.65, 0.25)`, P7 `(0.75, 0.6)`; at step `n`, color `i` (0 to
  3, in the preset's order) sits on place `(n + 2i) mod 8`, and between steps it moves in a straight line to the next
  place. The gradient is painted as a 64x64 image, stretched to the timeline with smoothing; for each pixel
  (`gradient.ts`, `paintGradient`):
    - `cx = x / 64 - 0.5`, `cy = y / 64 - 0.5`; `angle = (0.35 * hypot(cx, cy))^2 * 6.4` radians;
    - `sx = clamp(cx * cos(angle) - cy * sin(angle) + 0.5, 0, 1)`, `sy = clamp(cx * sin(angle) + cy * cos(angle) + 0.5,
      0, 1)`;
    - each color weighs `max(0, 0.92 - hypot(sx - px, sy - py))^3` for its point `(px, py)`, and the pixel is the
      weighted average of the four colors, opaque.
- The pattern is Telegram Web A's doodle SVG, used as a mask tiled 760px tall from the timeline's center, still while
  the messages scroll. Both versions are painted and the theme picks one, so a theme switch costs nothing. The layers,
  with the colors and strengths of TL-SET-015:
    - light versions: the average of the four colors (shown until the gradient is painted), the gradient, then the
      pattern in black at the preset's strength (0.5) blended with soft light;
    - dark versions: black, the gradient at the preset's strength (0.7; Meadow 0.5), then a cover in the page's canvas
      color (Meadow: black) with the doodles cut out of it, so the gradient shows only through the doodles;
    - "Pattern only": the page's canvas with the doodles in black at 7% (light) or white at 5% (dark).
- Motion: when a message, sticker or poll the user sends in that timeline (room or thread) starts sending (its local
  echo), the gradient moves one step, each color on to the next place, over 500ms with an ease-out cubic
  (`1 - (1 - t)^3`). Reactions, edits and redactions don't move it, and nothing moves under reduced motion. The step
  isn't stored: each timeline view starts at step 0. A gradient chosen after "Pattern only" doesn't sweep through past
  steps.
- High contrast themes and forced colors draw no wallpaper. The wallpaper is decorative and hidden from screen readers.
- Not built: a wallpaper behind the right panel's video room timeline and the labs timeline, and per-chat wallpapers.
- The presets and the picker are TL-SET-015; readability on the wallpaper is TL-TML-032.

**Data and interop:** None (local presentation only). The pattern
`apps/web/res/img/telement/wallpaper/pattern.svg` is GPL-3.0-or-later, from Ajaxy/telegram-tt at `f67802b364`,
unmodified, with its `NOTICE.md`. The timeline root carries `data-tl-wallpaper` `gradient` or `pattern`.

**Settings:** `ChatWallpaper.preset` (device, default `none`; `blue` | `meadow` | `lavender` | `peach` | `pattern` |
`none`), Settings > Appearance > Chat wallpaper.

**Desktop reference:**

- Code:
    - [gradient.ts](../packages/shared-components/src/telement/wallpaper/gradient.ts) (`PLACES`, `REACH`, `SWIRL`,
      `GRADIENT_STEP_DURATION_MS`, `GRADIENT_SIZE`)
    - [WallpaperLayer.module.css](../packages/shared-components/src/telement/wallpaper/WallpaperLayer/WallpaperLayer.module.css)
    - [ChatWallpaperView.tsx](../packages/shared-components/src/telement/wallpaper/ChatWallpaperView/ChatWallpaperView.tsx)
    - [ChatWallpaper.tsx](../apps/web/src/telement/wallpaper/ChatWallpaper.tsx),
      [patternUrl.ts](../apps/web/src/telement/wallpaper/patternUrl.ts)
    - [ChatWallpaperViewModel.ts](../apps/web/src/viewmodels/telement/wallpaper/ChatWallpaperViewModel.ts)
    - [\_ChatWallpaper.pcss](../apps/web/res/css/telement/_ChatWallpaper.pcss)
- TELEMENT.md: [Chat wallpapers](../TELEMENT.md#chat-wallpapers) (Where, Drawing, Motion, Accessibility, Image and
  license); decision log 2026-11-10 and 2026-12-02.
- Tests: [gradient.test.ts](../packages/shared-components/src/telement/wallpaper/gradient.test.ts),
  [ChatWallpaperViewModel.test.ts](../apps/web/src/viewmodels/telement/wallpaper/ChatWallpaperViewModel.test.ts),
  [ChatWallpaperView.test.tsx](../packages/shared-components/src/telement/wallpaper/ChatWallpaperView/ChatWallpaperView.test.tsx),
  [ChatWallpaper.test.browser.ts](../apps/web/src/telement/ChatWallpaper.test.browser.ts); Playwright
  `wallpapers/wallpapers.spec.ts` ("moves its gradient one step when you send a message").

**Mobile notes:**

- Element X has no wallpaper code (research). Telegram's mobile apps draw the same moving gradient, but their code is
  GPL (research: GPL-2.0); rather than settle whether and how it may combine with Telement's AGPL-3.0, port
  `gradient.ts`, which is Telement's own, with the formula above.
- Paint the gradient into a 64x64 bitmap (`Bitmap` on Android, `CGContext` or a Core Image kernel on iOS) and scale it
  with filtering. Draw the pattern from the SVG, converted to a vector drawable or a PDF asset, with a soft light blend:
  `BlendMode.SOFT_LIGHT` needs Android 10 (API 29) while Element X supports Android 7, so older devices need a fallback
  such as a pre-blended bitmap; SwiftUI `.blendMode(.softLight)` on iOS.
- Keep the pattern still behind the scrolling list, and animate the step with the app's reduced motion check.
- Keep `NOTICE.md` and the GPL-3.0-or-later notice for the pattern in the app's licenses screen.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-032 Wallpaper readability: frosted pills and white bubbles

**What:** On a colored wallpaper, everything that sits directly on it becomes a frosted pill, and other people's
bubbles turn white in light themes.

**Behavior:**

- Frosted pills: date pills, informational rows (24px tall, 4px apart, rounded by half their height, primary text,
  links underlined in the text's color as the accent falls under 4.5:1 there), the typing notice, times on the wallpaper
  (beside a video message, under a sticker or large emoji, 24px tall with 4px 8px padding, in primary text) and a video
  message's length.
- Fill `color-mix(in srgb, bg-canvas-default 60%, transparent)` (55% in dark themes) behind `blur(12px) saturate(160%)`.
  Times on the pills use `gray-1100`, stronger than secondary text.
- With Reduce transparency the wallpaper stays and the pills turn opaque (the canvas, or the canvas one level up in dark
  themes).
- In light themes other people's bubbles turn white and keep the page's accent (`#2481cc`) for their links.
- Text must keep at least 4.5:1 over each preset's darkest color under a doodle (its brightest in dark themes).
- A picture's time stays the dark badge over the picture. "Pattern only" keeps the plain page's look, with no pills.
- Known accepted gaps: dark pills are nearly the canvas's color, and the mention band is opaque over the wallpaper.

**Data and interop:** None (local presentation only).

**Settings:** As TL-TML-031.

**Desktop reference:**

- Code:
    - [tokens.css](../packages/shared-components/src/telement/tokens.css) (`--tl-color-bg-wallpaper-pill`,
      `--tl-wallpaper-pill-backdrop-filter`, `--tl-color-text-wallpaper-pill-secondary`)
    - [TimelineSeparator.module.css](../packages/shared-components/src/room/timeline/TimelineSeparator/TimelineSeparator.module.css)
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (the two wallpaper blocks)
    - [VideoNoteBodyView.module.css](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteBodyView.module.css)
    - [\_ChatWallpaper.pcss](../apps/web/res/css/telement/_ChatWallpaper.pcss) (`wallpaperPill`: event summaries,
      Expand and Collapse, white bubbles)
- TELEMENT.md: [Chat wallpapers](../TELEMENT.md#chat-wallpapers) > Readability, Accessibility, Later; decision log
  2026-12-02.
- Tests: [ChatWallpaper.test.browser.ts](../apps/web/src/telement/ChatWallpaper.test.browser.ts) ("Chat wallpapers in
  the timeline", "without a wallpaper").

**Mobile notes:**

- iOS: a material (`.ultraThinMaterial`, `UIVisualEffectView`) or a blurred snapshot; check
  `UIAccessibility.isReduceTransparencyEnabled` and draw opaque pills when it is on.
- Android: no view blurs what lies behind it; `RenderEffect.createBlurEffect` (Android 12, API 31) blurs a view's own
  content. As the wallpaper is a still layer behind the list, draw under each pill the part of the wallpaper behind
  it, blurred as CSS `blur(12px)` does (a 12px standard deviation) and saturated to 160%, then the pill's translucent
  fill; below API 31, draw the opaque pills.
  Android has no system Reduce transparency setting.
- Telegram's mobile apps draw service messages and dates on wallpapers the same way.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-033 Other timeline styling

**What:** Smaller restyles of upstream timeline pieces.

**Behavior:**

- Sender names show the pointer cursor only when clickable. The Matrix ID that follows a name two members share (13px
  secondary text, upstream) is drawn as typed, without Inter's contextual alternates (TL-FND-028); the display name
  itself is not.
- In the modern and IRC layouts the hover and edit bands switch accent text to the accent's step for gray.
- Notices on gray ("Enable encryption in settings") and link preview cards use the accent's step for gray (`#1470b5` in
  light themes); notices round with the layout's card radius, with their icon centered on the title's first line.
- "Show N other previews" under link previews is regular-weight accent text, the accent's step for gray when hovered or
  pressed.
- Pinned messages in the Pinned card sit 8px from their avatar.
- Hidden media's placeholder stays filled while hovered and uses the 13px type scale.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- Code:
    - [DisambiguatedProfile.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/DisambiguatedProfile/DisambiguatedProfile.module.css)
    - [EventTileBubble.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileBubble/EventTileBubble.module.css)
    - [MediaPreviewGroupView.module.css](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewGroupView.module.css)
    - [MediaPreviewTile.module.css](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewTile/MediaPreviewTile.module.css)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) > Accent on gray; decision log
  2026-12-17.
- Tests: [DisambiguatedProfile.test.tsx](../packages/shared-components/src/room/timeline/event-tile/EventTileView/DisambiguatedProfile/DisambiguatedProfile.test.tsx),
  [EventTileBubbleInsets.test.tsx](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileBubble/EventTileBubbleInsets.test.tsx),
  [MessageAccents.test.browser.ts](../apps/web/src/telement/MessageAccents.test.browser.ts),
  [IRCLayout.test.browser.ts](../apps/web/src/telement/IRCLayout.test.browser.ts).

**Mobile notes:**

- Cursor rules don't apply to touch. The accent's step for gray (TL-FND-023) applies wherever accent text sits on a gray
  fill.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-034 Reply quotes in messages

**What:** A reply quotes the message it answers above its text, with Telegram's rounded line in the sender's color, and
the quote jumps to the original.

**Behavior:**

- The quote shows its sender and up to two lines of the quoted message in secondary text (upstream), with a 2px
  pill-shaped line in the sender's username color along its whole height and the text 12px after it (upstream: a 2px
  border with 2px corners and 10px padding). In right-to-left text the line is on the right. Forced colors keep the
  line; the loading placeholder's line takes the placeholder's color, and a quote that failed to load has no line.
- In the user's own bubble the quote's name, line and text are all white (TL-TML-004).
- Media in a quote is a small thumbnail: pictures and stickers as Element's reply picture (video stickers play in it),
  a video as its poster, which doesn't open the video (a click on the quote jumps instead), and a round video message as
  a small round still with "Video message" (TL-MED-018). In the composer's reply preview a video is 44px tall, without
  its length (TL-CMP-003). A quoted code block shows the code alone, without its header (TL-TML-018).
- The quote is one Tab stop, the link to the quoted message; the author's name inside it is not a separate button.
- Clicking the quote jumps to the quoted message, highlighted, and records the replying message as the place to come
  back to (TL-TML-024). Shift and a click expand or collapse a quote too long to show, as upstream; the message menu
  offers the same as "Expand quotes" and "Collapse quotes" (TL-TML-019), and the choice survives a switch to or from the
  IRC layout (upstream lost it there).
- In bubbles a captioned picture under a quote is inset like the quote (TL-TML-011), and emoji-only replies keep their
  bubble (TL-TML-012).
- "Copy text" leaves out an old client's reply fallback (TL-TML-019).

**Data and interop:**

- Replies are upstream's: `{"m.relates_to": {"m.in_reply_to": {"event_id": "$quoted"}}}`, with the quoted message's
  sender in `m.mentions.user_ids` unless that is the user (`m.mentions` is always present, `{}` when nobody is
  mentioned, which turns off the legacy body-matching push rules). No reply fallback is sent in `body` or
  `formatted_body` (MSC2781); incoming fallbacks (`> <@alice:example.org> ...` lines and `<mx-reply>`) are stripped
  before display.
- A reply inside a thread adds `m.in_reply_to` to the `m.thread` relation and sets `is_falling_back` to `false`. A
  thread message whose `is_falling_back` is `true` carries `m.in_reply_to` only for older clients and shows no quote;
  neither does a removed message.
- Stickers, GIFs and video messages sent from the composer's drawer reply the same way (TL-CMP-004).

**Settings:** None.

**Desktop reference:**

- Code:
    - [\_ReplyChain.pcss](../apps/web/res/css/views/elements/_ReplyChain.pcss) and the `quoteLine` mixin in
      [\_common.pcss](../apps/web/res/css/_common.pcss)
    - [ReplyTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/ReplyTileView/ReplyTileView.module.css)
    - [ReplyTileViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/ReplyTileViewModel.ts)
    - [MImageReplyBody.tsx](../apps/web/src/components/views/messages/MImageReplyBody.tsx)
    - [Reply.ts](../apps/web/src/utils/Reply.ts), [messages.ts](../apps/web/src/utils/messages.ts)
      (`attachMentions`)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) > Keyboard, Jumping back; decision log 2026-11-12
  and 2026-11-24.
- Tests: [ReplyChain.test.browser.ts](../apps/web/src/components/views/elements/ReplyChain.test.browser.ts),
  [ReplyChain.test.tsx](../apps/web/src/components/views/elements/ReplyChain.test.tsx),
  [ReplyTileViewModel.test.tsx](../apps/web/src/viewmodels/room/timeline/event-tile/ReplyTileViewModel.test.tsx),
  [ReplyTileView.test.tsx](../packages/shared-components/src/room/timeline/event-tile/EventTileView/ReplyTileView/ReplyTileView.test.tsx),
  [MImageReplyBody.test.tsx](../apps/web/src/components/views/messages/MImageReplyBody.test.tsx); stories
  `EventTileView` `ReplyChainBubble`, `VideoNoteQuoteView` `InReplyQuote`.

**Mobile notes:**

- matrix-rust-sdk's timeline resolves `in_reply_to` details and sends replies; check that it puts the quoted sender in
  `m.mentions` and sends no fallback.
- Telegram's mobile apps draw the same quote with a colored line and a tap that jumps to the original.
- Element X renders reply quotes (not in the research); restyle them to this spec.

**Priority:** P0 for the format and stripping old fallbacks; P1 for the look.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-035 Link previews in messages

**What:** Link previews sit inside the message's bubble as Telegram's cards, with the time on a row of its own under
them.

**Behavior:**

- Cards sit inside the bubble's padding, under the message or caption, with corners of 4px (`max(12 - 12, 4)`),
  concentric with the bubble.
- The title reads as the card's title, in the text's color (white in the user's own bubbles) rather than link blue,
  underlined while hovered. Links in the description take the accent's step for gray, as the card is gray.
- A preview of a file or media link shows Telegram's file icon: a 44px tile with 4px corners in the accent, with a 24px
  white glyph (translucent white in the user's own bubble; the glyph in the text color under forced colors).
- A text bubble that ends in previews has a row for the time under the last card, rather than a column beside the cards.
  Reactions under the cards are that row.
- Two previews show at first; "Show N other previews" reveals the rest (upstream's limit,
  `MAX_PREVIEWS_WHEN_LIMITED = 2`), as regular-weight accent text.
- The keyboard toolbar never shows on previews (TL-TML-021); "Show preview" in the message menu brings back a preview
  the user hid (upstream).

**Data and interop:** Upstream's: previews come from the homeserver
(`GET /_matrix/client/v1/media/preview_url`) or from bundles on the event (MSC4095).

- Bundles: `m.url_previews`, an array of entries, each with `matrix:matched_url`, the `og:*` fields and, in encrypted
  rooms, the image as an encrypted file in `matrix:image:encrypted`. An empty array means the sender asked for no
  previews. The older unstable `com.beeper.linkpreviews` (entries with `matched_url` and `beeper:image:encryption`) is
  still read, never sent; the stable field wins when an event has both (`utils/bundledUrlPreviews.ts`).
- Element sends bundles from the composer's previews (`attachUrlPreviews` in `utils/messages.ts`), only while the
  sender has previews on: a loaded preview in full, a link whose preview hasn't loaded as its URL alone, and nothing
  for a link whose preview the user removed. In an encrypted room the preview image is uploaded encrypted first, with
  the message shown as sending meanwhile.
- Turning previews off account-wide writes account data `org.matrix.preview_urls` (`{"disable": true}`). A homeserver
  can disable previews through the `m.preview_url` capability (unstable `io.element.msc4452.preview_url`).

**Settings:** Upstream's, unchanged in value: `urlPreviewsEnabled` (default `true`, unencrypted rooms),
`urlPreviewsEnabled_e2ee` (device, default `false`) and `urlPreviewsEnabled_e2ee_bundled_only` (device, default
`true`, which keeps encrypted rooms to bundled previews so no address goes to the homeserver), in Settings >
Preferences > Link previews (TL-SET-019). The encrypted-room toggles are indented under the toggles they need
(TL-SET-003).

**Desktop reference:**

- Code:
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`mx_TextualBody_urlPreviews` rules)
    - [MediaPreviewComponents.module.css](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewComponents/MediaPreviewComponents.module.css)
    - [MediaPreviewTile.module.css](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewTile/MediaPreviewTile.module.css)
    - [icons.tsx](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/icons.tsx)
    - [UrlPreviewGroupViewModel.ts](../apps/web/src/viewmodels/message-body/UrlPreviewGroupViewModel.ts)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) (bubbles push inward);
  [Colors, type and components](../TELEMENT.md#colors-type-and-components) > Accent on gray; decision log 2026-11-13 and
  2026-12-17.
- Tests: [Bubbles.test.browser.ts](../apps/web/src/telement/Bubbles.test.browser.ts) ("link previews", "links"),
  [MediaPreviewIcon.test.tsx](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewComponents/MediaPreviewIcon.test.tsx),
  [MediaPreviewTile.test.tsx](../packages/shared-components/src/room/timeline/event-tile/MediaPreviewGroupView/MediaPreviewTile/MediaPreviewTile.test.tsx).

**Mobile notes:**

- Element X iOS has previews off by default: encrypted rooms use a `LinkPreviewMode` that defaults to `.off`, and
  homeserver previews for unencrypted rooms are a developer option. Element X Android has none (issue #6844 is open).
- Keep upstream's privacy defaults: no previews in encrypted rooms unless the user turns them on, only bundled ones
  there by default, and honor the homeserver's capability.
- Telegram's mobile apps draw previews inside the bubble with a colored bar; follow Telement's card instead.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-036 Removed messages

**What:** Removed messages keep Element's placeholder and rules; Telement adds a few behaviors around them.

**Behavior:**

- With "Show a placeholder for removed messages" on (the default), a removed message shows Element's placeholder, its
  icon 8px from the text (upstream 6px), in a bubble like other text. With it off, removed messages are hidden.
- A removed message never joins a run with a message that isn't removed, and vice versa (TL-TML-002).
- A removed message has no status checks and no "Seen by" (TL-TML-007), no quick reactions and no Copy text.
- Its menu still offers "Reply in thread" when it has a thread, in the room's timeline (TL-TML-019).
- Remove is the menu's last item, in red, for people who may redact; it asks for confirmation and an optional reason, as
  upstream.
- While a removal is sending or has failed, the message shows the clock or the failed mark, and Resend or Delete apply
  to the removal (TL-TML-009).
- Removing a message doesn't move the wallpaper's gradient (TL-TML-031).

**Data and interop:** Upstream's `m.room.redaction`, `redacts` in the content for room versions 11 and later and at the
top level before them, with an optional `reason`. A port must apply redactions it receives and drop the removed
content, or deleted messages would still show.

**Settings:** `showRedactions` (account, default `true`), "Show a placeholder for removed messages" in Settings >
Preferences > Timeline.

**Desktop reference:**

- Code:
    - [RedactedBodyView.module.css](../packages/shared-components/src/room/timeline/event-tile/body/RedactedBodyView/RedactedBodyView.module.css)
    - [MessagePanel.tsx](../apps/web/src/components/structures/MessagePanel.tsx) (`shouldFormContinuation`)
    - [messageStatus.ts](../apps/web/src/telement/timeline/messageStatus.ts)
    - [MessageContextMenu.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.tsx)
      (`threadOfRemovedMessage`)
- TELEMENT.md: [Floating toolbar](../TELEMENT.md#floating-toolbar);
  [Open questions](../TELEMENT.md#open-questions) (deferred: a thread reply removed while in the room).
- Tests: [messageStatus.test.ts](../apps/web/src/telement/timeline/messageStatus.test.ts),
  [MessageContextMenu.test.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.test.tsx),
  [pendingEvents.test.ts](../apps/web/src/telement/timeline/pendingEvents.test.ts).

**Mobile notes:**

- matrix-rust-sdk applies received redactions to timeline items and can redact from the timeline.
- Known Element bug, shared by Telement until a matrix-js-sdk fix: after a restart a room can show the activity dot
  when a thread reply was removed while the user was in the room. A Rust SDK port may not have it; check.

**Priority:** P0 (applying and sending redactions; the SDK provides it)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TML-037 Polls in bubbles

**What:** Polls are drawn in bubbles as in Telegram: the bubble is the options' card. This entry is the bubble's look;
the poll feature as a whole (creation dialog, limits, full event content) is TL-ROM-021.

**Behavior:**

- The question starts on the bubble's padding, with its icon centered on the question's first line (it drew 2px in;
  pulled out by that, it starts on the text edge with the radios and bars).
- Options have no border or fill of their own. Pointing at an option, anywhere a click votes, deepens its radio's ring
  to 2px in the accent (white in the user's own bubble) without Compound's dot and shadow; pressing also fills the ring
  with the accent's light tint (translucent white in the user's own bubble). The option itself is never filled.
- Result bars sit on a translucent track (`alpha-gray-400`), so they read in either bubble.
- The vote summary is the bubble's last line, with the time at its end; the bubble keeps no column for the time, so
  options are as far from its end as from its start.
- An edited poll's "(edited)" is secondary text, like an edited message's.
- Radios and their labels are 12px apart, and radios stacked 12px apart. In dark high contrast a checked radio, and an
  ended poll's winning check, are ringed in the accent's border color.
- Polls and voice, audio and file controls use the accent in other people's bubbles, white in the user's own.
- The Up arrow edit skips polls (TL-TML-030). End poll is in the message menu (TL-TML-019); the poll history dialog is
  TL-ROM-016.

**Data and interop:** Upstream's MSC3381 polls. Element sends them under the unstable names
`org.matrix.msc3381.poll.start`, `org.matrix.msc3381.poll.response` and `org.matrix.msc3381.poll.end` (matrix-js-sdk's
`UnstableValue.name`), and reads the stable `m.poll.*` names too. A port must read both and send what Element sends,
or votes split.

**Settings:** Upstream's `MessageComposerInput.showPollsButton` (account, default `true`), unchanged; it governs the
composer's Poll item, not how polls are drawn.

**Desktop reference:**

- Code:
    - [\_MPollBody.pcss](../apps/web/res/css/views/messages/_MPollBody.pcss)
    - [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
      (`mx_MPollBody` rules)
    - [EventRenderingUtils.ts](../apps/web/src/utils/EventRenderingUtils.ts) (a poll is drawn in a bubble)
- TELEMENT.md: [Radius and spacing](../TELEMENT.md#radius-and-spacing) > Visible results > Cards and media; decision log
  2026-11-13, 2026-11-19 and 2026-11-23.
- Tests: [TimelinePieces.test.browser.ts](../apps/web/src/telement/TimelinePieces.test.browser.ts) ("A poll in the
  bubble layout"), [TimelineCards.test.browser.ts](../apps/web/src/telement/TimelineCards.test.browser.ts) ("a poll
  option"), [MessageAccents.test.browser.ts](../apps/web/src/telement/MessageAccents.test.browser.ts); Playwright
  `polls/polls.spec.ts`.

**Mobile notes:**

- Both Element X apps have polls (Android added radio and checkbox answers and fixed vote changing in December 2026; iOS
  has `CreatePollScreen` and `RoomPollsHistoryScreen`). Restyle them into the bubble.
- Check which event type names Element X sends; votes in the unstable and stable namespaces must count together.

**Priority:** P1 (the poll event types are P0)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
