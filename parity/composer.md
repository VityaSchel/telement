# Composer and input

This area covers everything below a chat's timeline and above the keyboard: the composer's layout and text field, the
reply bar, the attachment menu, the emoji, stickers and GIFs drawer and its pickers, the autocomplete, voice and video
message recording from the record button, stickers suggested while typing emoji, the upload dialog's compression
choice, formatting, and the composer's keys. The main reference is Telegram for macOS: paperclip at the start, the
emoji button at the field's end, a record button that becomes Send, and a drawer with its tabs at the bottom. Telegram
Desktop supplies Ctrl+Up and Ctrl+Down for choosing a reply and the sidebar toggle for the docked drawer; Telegram's
mobile apps supply slide to cancel. What the drawer's tabs hold (sticker packs, GIF search) and what a recording turns
into (the camera stage, encoding, the sent event) are specified in the stickers-gifs, media and data-protocol areas;
this file links to them by ID. Links are relative to the `parity/` folder at the repository root.

### TL-CMP-001 Telegram composer layout

**What:** One composer layout, Telegram for macOS's: a paperclip before the text field, the emoji button at the field's
end, and at the far end a record button while the field is empty or Send once there is something to send. The
composer shows no encryption indicators.

**Behavior:**

- This is the only layout; there is no setting to get Element's back.
- The row, from the start edge: paperclip (TL-CMP-002), text field (TL-CMP-016), the rich text lab's "Show formatting"
  button when that lab is on (TL-CMP-017), the emoji button (TL-CMP-007), then the send slot.
- The send slot holds, in this order of precedence:
    - the record button while a recording runs, as it holds the pointer;
    - Send while there is text, or a stopped voice recording under review;
    - the record button (TL-CMP-010) while the field is empty, the user may post and the room isn't replaced, unless
      the composer is narrow. That is Element's `narrow` flag, kept as Element had it for its voice button: the room
      body is 500px wide or less, or, for a thread's composer, the thread's card is 400px wide or less. The right
      panel opens 320px wide by default, so a thread's composer has no record button until the panel is widened past
      400px;
    - nothing otherwise.
- Every button is 36px with a 20px glyph and a round gray hover fill, one gray step darker while pressed. The buttons
  stay beside the last line of text as the text wraps: the row aligns to its bottom and each button is centered on
  the one-line height (7px above the bottom in the plain composer).
- While its menu or drawer is open, the paperclip's or emoji button's glyph turns the accent, with no fill of its own;
  hovered, it gets the gray fill and keeps the accent glyph.
- The placeholder is "Write a message…" in every state: replying, in a thread, encrypted or not. Element's state
  placeholders ("Send an encrypted message…", "Reply…", "Reply to thread…" and their encrypted variants) are gone.
- No encryption indicator in the composer: Element's lock-off icon and E2E shield (plain composer and rich text lab)
  are deleted. The room header shows the room's encryption (TL-ROM-006).
- The composer bar spans the thread panel and the right panel's timeline card as it spans the room: 1px top border,
  8px side padding, 8px from the paperclip to the field and from the field to the right-hand buttons (the row's 4px
  gap plus a 4px end margin on the paperclip and on the field), 6px between those buttons.
- Menus opened from the composer (the paperclip menu, the drawer, Element's location menu) open 8px above its top
  border, as the autocomplete does.
- Kept from Element: the "You do not have permission to post to this room" row, the replaced-room notice with its
  link, the identity warning and the URL preview above the row. The composer is a region named "Message composer".
- Deleted from Element, to stay deleted: `MessageComposerButtons` (the "+" overflow menu), `EmojiButton`,
  `LocationButton`, the integration-manager sticker button (TL-STK-001) and its "Show stickers button" setting, and the
  rich text composer's built-in emoji button and lock.

**Data and interop:** None (local presentation only). String `telement|composer|placeholder` ("Write a message…").

**Settings:** None. Removed: `MessageComposerInput.showStickersButton`.

**Desktop reference:**

- [MessageComposer.tsx](../apps/web/src/components/views/rooms/MessageComposer.tsx) (`showsRecordButton`, `render`),
  [TelegramComposerActions.tsx](../apps/web/src/telement/composer/TelegramComposerActions.tsx),
  [_TelegramComposer.pcss](../apps/web/res/css/telement/_TelegramComposer.pcss),
  [_MessageComposer.pcss](../apps/web/res/css/views/rooms/_MessageComposer.pcss),
  [_EmojiButton.pcss](../apps/web/res/css/views/rooms/_EmojiButton.pcss);
  the narrow flag: [Measured.ts](../apps/web/src/components/views/elements/Measured.ts) (500px default),
  [ThreadView.tsx](../apps/web/src/components/structures/ThreadView.tsx) (`breakpoint={400}`),
  [MainSplit.tsx](../apps/web/src/components/structures/MainSplit.tsx) (320px default panel)
- [TELEMENT.md, One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer);
  decision log 2026-11-11 and 2026-11-18; upstream merge log `v1.12.37-rc.1` ("Stays deleted")
- Tests:
    - [TelegramComposerLayout.test.tsx](../apps/web/src/telement/composer/TelegramComposerLayout.test.tsx): "puts the
      paperclip before the text field and drops Element's overflow menu", "leaves the unencrypted lock to the room
      header", "asks to write a message in every state…", "shows the record button in the send slot while there is
      nothing to send, and Send once there is text", "offers the record button only in wide composers…"
    - [TelegramComposer.test.browser.ts](../apps/web/src/telement/composer/TelegramComposer.test.browser.ts): "draws
      the paperclip's glyph in the accent with no fill while its menu is open…", "spaces the %s field 8px from the
      buttons on both sides, %s"
    - Playwright [CIDER.spec.ts](../apps/web/playwright/e2e/composer/CIDER.spec.ts): "keeps its buttons next to the
      last line of text, with 20px icons on 36px targets", "renders in narrow viewports" (`@screenshot`);
      [RTE.spec.ts](../apps/web/playwright/e2e/composer/RTE.spec.ts): "keeps its buttons in line with each other and
      the last line of text"

**Mobile notes:**

- Telegram's mobile apps have the same arrangement: attach at the start, the smiley next to the field, the microphone
  or camera at the end turning into Send while typing. Telegram for iOS turns its Stickers button into an Emoji button
  while typing (research §4); Telement's button opens the drawer in every state.
- Use the platform text view (`UITextView` on iOS, Compose `BasicTextField` on Android) inside a custom bar; keep the
  glyph sizes but give every button at least a 44pt (iOS) or 48dp (Android) touch target.
- Don't port the narrow rule: a phone composer is always under 500px, and the record button must always show there.
- Element X has a composer with attachments, polls, location and voice messages (research §1.4). A port on it removes
  any encryption indicator from the composer and uses one placeholder.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-002 Attachment menu

**What:** The paperclip opens a menu of what can be attached: photos and videos, files, options that modules add,
a poll and a location.

**Behavior:**

- The paperclip is a 36px icon button with a 20px glyph and the tooltip "Attachment". Its menu opens upward, lined up
  with the paperclip's start rather than centered (so it doesn't spill over the room list), 8px above the composer's
  top border. The menu's hidden title is "Attachment".
- Items, in order, each with a 16px Compound icon:
    - "Photo or video" (image icon): the system file picker limited to `image/*,video/*`, several files at once;
      picking the same files again works.
    - "File" (document icon): Element's own local upload, any file type. It replaces Element's "Attachment" item.
    - Any upload options that modules add, as Element lists them.
    - "Poll" (polls icon): not in threads (Element doesn't allow polls there), and only while the account setting
      `MessageComposerInput.showPollsButton` is on. If the user may not send poll start events in the room, it shows
      Element's error "Permission required" / "You do not have permission to start polls in this room."; otherwise
      Element's poll dialog.
    - "Location" (location pin icon): only in browser builds (Element hides it in Electron, and Telement keeps that),
      only with `UIFeature.LocationSharing` on and when the user is a member of the room. It opens Element's location
      share menu at the composer's menu position; the shared location replies to the message the composer replies to
      and goes to the composer's thread.
- Files picked from the menu go through the same upload path as pasted and dropped ones: Element's upload confirmation
  dialog (with TL-CMP-015's compression choice on Desktop), the upload bar, encryption in encrypted rooms.
- When the user can't send messages, the menu offers nothing (the paperclip isn't shown then).
- Ctrl+click on the paperclip skips the menu and runs its first item, as Element's upload button does. In Telement
  that item is "Photo or video", where in Element it was the file upload.
- Location maps need a tile server advertised by the homeserver, as Telement's builds carry no map key.
- Differs from upstream: Element's "+" overflow menu with its Attachment, Poll, Location and Sticker items is gone;
  "Photo or video" is new; "Attachment" is renamed "File".

**Data and interop:** Nothing new on the wire. Uploads, polls and locations are Element's unchanged events (media
messages through the upload path, Element's MSC3381 poll start, Element's static and live location). Permission check
`room.currentState.maySendEvent(M_POLL_START.name, userId)`. Strings `telement|composer|photo_or_video` ("Photo or
video"), `telement|composer|file` ("File"); Element's `composer|poll_button` ("Poll"), `common|location` ("Location"),
`common|attachment` ("Attachment").

**Settings:** `MessageComposerInput.showPollsButton` (account, default true; Element's, with no row in Settings).
`UIFeature.LocationSharing` (config, Element's).

**Desktop reference:**

- [AttachButton.tsx](../apps/web/src/telement/composer/AttachButton.tsx),
  [AttachMenuViewModel.ts](../apps/web/src/viewmodels/telement/composer/AttachMenuViewModel.ts),
  [UploadButton.tsx](../packages/shared-components/src/room/composer/UploadButton/UploadButton.tsx) (`menuAlign`,
  `menuClassName`), [_TelegramComposer.pcss](../apps/web/res/css/telement/_TelegramComposer.pcss) (`.mx_AttachMenu`)
- [TELEMENT.md, One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer);
  [What makes it Telement](../TELEMENT.md#what-makes-it-telement) (no map tile key); decision log 2026-11-11
- Tests:
    - [AttachButton.test.tsx](../apps/web/src/telement/composer/AttachButton.test.tsx): "opens its menu from the
      paperclip's start…", "shares a location as a reply to the message the composer replies to", "uploads the photos
      and videos picked…", "says so when polls can't be started in the room"
    - [AttachMenuViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/AttachMenuViewModel.test.ts): "lists
      photos and videos, files, module options, polls and location", "leaves out polls and location when they aren't
      available", "offers nothing when the user can't send messages", "follows module options added later"
    - [TelegramComposerLayout.test.tsx](../apps/web/src/telement/composer/TelegramComposerLayout.test.tsx): "lists
      photos and videos, files, polls and location in the paperclip menu";
      [TelegramComposer.test.browser.ts](../apps/web/src/telement/composer/TelegramComposer.test.browser.ts): "opens
      the paperclip's menu 8px above the composer's top border, like the autocomplete"

**Mobile notes:**

- On touch, show the menu as a bottom sheet with the same items in the same order.
- "Photo or video": `PHPickerViewController` with `.any(of: [.images, .videos])` and `selectionLimit = 0` on iOS; the
  Android photo picker (`ActivityResultContracts.PickMultipleVisualMedia`). "File": `UIDocumentPickerViewController`
  and `ActivityResultContracts.OpenMultipleDocuments`.
- Location is a native feature on mobile (Core Location, Android's fused location provider), so a port shows it,
  unlike Telement Desktop. Element X has location sharing and live location; both apps block live location sharing
  inside threads (research §1.4). Element X builds take their own MapTiler key (research §1.3), which Telement's
  builds don't carry; whether Element X falls back to the homeserver's tile server isn't in the research, so check
  before relying on it.
- Element X has polls. Element X iOS has a Sticker item in its attachment menu (#6565, research §1.4); Telement sends
  stickers from the drawer instead and has no such item.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-003 Reply preview `Reply to <name>`

**What:** While replying, a flat bar above the text field says `Reply to <name>` in the sender's color, with a
one-line excerpt of the message, as Telegram's reply bar does.

**Behavior:**

- Title: `Reply to <name>` in 15px semibold, in the sender's name color, on one line with an ellipsis. The name is
  the member's display name (isolated for right-to-left text), else their user ID. A member who shares a display
  name with another is followed by their Matrix ID in 13px regular secondary text, drawn as typed (contextual
  alternates off).
- Below it, the replied message as a one-line excerpt with no second sender row, like a reply quote in a message
  (Element's reply tile in excerpt mode). Media show a 44px-high thumbnail; a location map or live location shows as a
  66 × 44px thumbnail without map controls or live status. A video message shows a 30px round still followed by
  "Video message" (a plain disc while there is no still), as in TL-MED-019. A voice message that is playing is quoted
  with the player of the message, so it keeps playing (TL-MED-021).
- A 2px quote line in the sender's color runs along title and excerpt, 12px from the title, kept in forced colors. It
  sits on the paperclip's drawn glyph: the bar's start padding is 8px plus 5px. In right-to-left text the line is on
  the right and the cancel button on the left.
- Cancel: a 20px × glyph in a round 28px target at the title row's end (keeping the row's height), labeled "Cancel
  reply"; gray, turning primary with the gray fill on hover and focus. Escape in the composer also cancels the reply
  (after Escape has hidden any sticker suggestions, TL-CMP-014).
- The bar is at most half the window's height and scrolls beyond that.
- Differs from upstream: Element's "Replying" header with its arrow and the second sender row are gone.

**Data and interop:** None (local presentation only). The reply itself is Element's `m.relates_to.m.in_reply_to` on
the message sent. Strings `telement|composer|reply_to` ("Reply to %(name)s", the name as a tag),
`telement|composer|cancel_reply` ("Cancel reply").

**Settings:** None.

**Desktop reference:**

- [ReplyPreview.tsx](../apps/web/src/components/views/rooms/ReplyPreview.tsx),
  [_ReplyPreview.pcss](../apps/web/res/css/views/rooms/_ReplyPreview.pcss),
  [ReplyTileViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/ReplyTileViewModel.ts)
  (`VideoNoteQuoteFactory`)
- [TELEMENT.md, Behavior changes](../TELEMENT.md#behavior-changes) ("Reply preview"); decision log 2026-11-12
- Tests:
    - [ReplyPreview.test.tsx](../apps/web/src/components/views/rooms/ReplyPreview.test.tsx): "titles the preview with
      the sender's name, coloured like the quote's sender", "tells apart a member who shares their name with another by
      their Matrix ID", "shows the replied message as an excerpt without a second sender row", "quotes the voice
      message playing with the player of the message…"
    - [ReplyPreview.test.browser.ts](../apps/web/src/components/views/rooms/ReplyPreview.test.browser.ts): "draws the
      quote line as a 2px pill along the quote, 12px from the title", "puts the quote line at the right and the cancel
      button at the left in right-to-left text", "shows a location map as a thumbnail as high as a picture's…"
    - [TelegramComposer.test.browser.ts](../apps/web/src/telement/composer/TelegramComposer.test.browser.ts): "puts the
      reply bar's quote line on the paperclip's drawn glyph…"
    - Playwright [messages.spec.ts](../apps/web/playwright/e2e/messages/messages.spec.ts): "should render a reply of a
      LTR message", "should render a reply of a RTL message" (`@screenshot`)

**Mobile notes:**

- Telegram's mobile apps show the same bar above the input, with a line in the sender's color and a close button.
- The way into a reply differs: on mobile, swiping left on a message replies (Telegram, research §4) where Telement
  Desktop double-clicks (TL-TML-022) or uses the message menu.
- A hardware keyboard's Escape and the Android back gesture should cancel the reply; elsewhere on iOS the × does.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-004 Things sent beside the composer reply like the composer

**What:** Stickers, GIFs and video messages sent from beside the text field go where a typed message would: the
composer's room or thread, as a reply to the message the composer replies to.

**Behavior:**

- Applies to stickers and GIFs from the drawer (popover or docked), stickers from the suggestions (TL-CMP-014) and from
  a pack's preview sheet (TL-STK-008), and video messages from the record button. Voice messages reply through
  Element's voice tile, which does the same.
- Each composer publishes the message it is replying to, keyed by room and thread, so that senders outside it (the pack
  sheet, the docked drawer) reply as it would. A thread's composer and the room's composer keep separate replies.
- A reply mentions the replied-to sender in `m.mentions` (never the user themselves); without a reply, `m.mentions` is
  `{}`, as Element always sends it.
- Inside a thread, a reply is a real reply within the thread. A GIF sent in a thread without a reply carries the
  thread's fallback reply to its latest message, as the thread's composer builds it.
- After sending, the composer's reply is cleared and, if "Jump to the bottom of the timeline when you send a message"
  (`scrollToBottomOnMessageSent`) is on, its timeline jumps to the bottom. If it is off, the timeline stays where it is.
- A direct message that doesn't exist yet (Element's local room) gets the sticker, GIF or video message once the room
  is created; nothing shows before.
- Guests sending a GIF are asked to register instead.

**Data and interop:** Standard relations, readable by every client (a sticker, abridged; Telement also fills in
the info's sizes, animated flags and thumbnail as TL-DAT-007 says):

```json
{
    "type": "m.sticker",
    "content": {
        "body": "😄",
        "url": "mxc://example.org/abc",
        "info": { "w": 256, "h": 256, "mimetype": "image/webp", "size": 18234 },
        "m.mentions": { "user_ids": ["@alice:example.org"] },
        "m.relates_to": { "m.in_reply_to": { "event_id": "$replied" } }
    }
}
```

In a thread the relation is `{"rel_type": "m.thread", "event_id": "$root", "is_falling_back": false,
"m.in_reply_to": {"event_id": "$replied"}}`; without a reply, `is_falling_back` is `true` and `m.in_reply_to` names the
thread's latest event. The sticker, GIF and video message contents themselves are in TL-DAT-007, TL-STK-019 and
TL-DAT-009.

**Settings:** `scrollToBottomOnMessageSent` (account, default true; Element's, in Settings › Preferences).

**Desktop reference:**

- [composerReplies.ts](../apps/web/src/telement/composer/composerReplies.ts) (`setComposerReply`, `getComposerReply`),
  [clearReplyAndScroll.ts](../apps/web/src/telement/composer/clearReplyAndScroll.ts),
  [useComposerTarget.ts](../apps/web/src/telement/composer/useComposerTarget.ts),
  [sendSticker.ts](../apps/web/src/telement/stickers/sendSticker.ts),
  [sendGif.ts](../apps/web/src/telement/gifs/sendGif.ts) (`threadRelation`),
  [sendVideoNote.ts](../apps/web/src/telement/video-notes/sendVideoNote.ts),
  [messages.ts](../apps/web/src/utils/messages.ts) (`attachMentions`, Element's)
- [TELEMENT.md, Stickers pane](../TELEMENT.md#stickers-pane) ("Sending"); decision log 2026-11-30 ("A sticker sent
  from a pack's preview replies to the message the chat's composer is replying to")
- Tests: [composerReplies.test.ts](../apps/web/src/telement/composer/composerReplies.test.ts);
  [sendSticker.test.ts](../apps/web/src/telement/stickers/sendSticker.test.ts) ("replies to a message, mentioning its
  sender, and clears the reply being written", "replies within a thread as a real reply, not the thread's fallback",
  "sends to a local room once it exists"); [sendGif.test.ts](../apps/web/src/telement/gifs/sendGif.test.ts) ("sends in
  a thread as its composer would…", "scrolls to the bottom when the user asked for that after sending");
  [sendVideoNote.test.ts](../apps/web/src/telement/video-notes/sendVideoNote.test.ts);
  [ComposerRecorderViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.test.ts)
  ("sends the note when let go, replying and in the thread", "stays where the timeline was after sending the note when
  the user turned off jumping to the bottom");
  [MessageComposer.test.tsx](../apps/web/src/components/views/rooms/MessageComposer.test.tsx) ("tells which message
  it replies to, so that stickers sent from a pack's preview reply to it too")

**Mobile notes:**

- Keep one reply state per room and thread composer, readable by every sender in the chat (the drawer, the suggestions,
  the pack sheet, the recorder).
- matrix-rust-sdk: `Timeline::send_sticker(body, url, info)` sends through the send queue with local echo and the
  timeline's thread, but takes no extra content (research §2), so it can't add the reply or `m.mentions`.
  `send_with_extra_content` (messages) and `UploadParameters.extra_content_json` (uploaded media) don't apply to an
  `m.sticker`. The options are an SDK change or `Room::send_raw`, which skips the send queue's retries and the local
  echo (research §2). Check how Element X iOS's sticker sending (#6565) replies.
- GIFs and video messages are uploaded media, and `UploadParameters.extra_content_json` adds fields to those
  (research §2). Whether the upload parameters also carry the reply and `m.mentions` isn't in the research; check.
- Local rooms: if the port creates a direct message only when the first message is sent, as Element Web does,
  stickers, GIFs and video messages must create it too. How Element X starts a DM isn't in the research.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-005 Choose the reply target with Ctrl/Cmd+Up and Down

**What:** From the room's empty composer, Ctrl+Up and Ctrl+Down (Cmd on macOS), Telegram Desktop's keys, step the
reply target through the timeline's messages without leaving the keyboard.

**Behavior:**

- Only in the room's own plain composer (not a thread's, and not the rich text lab's, which doesn't handle these
  keys), and only while the composer is empty or a target chosen with these keys is still the reply. With text, with
  a reply chosen another way, or in a thread, the keys do what they do in any field (move the caret). The other
  platform's modifier is left alone (Ctrl on macOS, Cmd elsewhere).
- Candidates are the loaded timeline's messages that are actionable and visible: hidden events (edits, poll ends) and
  redacted or non-actionable events are skipped.
- Up with no reply starts at the newest message; Up moves to the next older one and stays put at the oldest loaded.
  Down moves to the next newer one; Down past the newest stops replying. Down with no reply does nothing. If the
  replied message isn't in the loaded timeline, Up starts from the newest.
- The chosen message becomes the composer's reply (TL-CMP-003), scrolls into view if needed and is marked with the
  timeline's selected band in place of a focus ring (TL-TML-023). Focus stays in the composer.
- The walk ends when the reply is sent, cancelled or replaced another way.
- Settings › Keyboard lists them under Composer as "Reply to the previous message" (Ctrl+↑, ⌘↑ on macOS) and "Reply to
  the next message" (Ctrl+↓, ⌘↓). No other default binding uses Ctrl/Cmd with Up or Down.
- On macOS, Ctrl+Up/Down are Mission Control's, hence Cmd.

**Data and interop:** None (local presentation only). Key binding IDs `KeyBinding.telementReplyToPreviousMessage`,
`KeyBinding.telementReplyToNextMessage`; dispatcher action `telement_walk_reply_target`; strings
`telement|keyboard|reply_to_previous_message`, `telement|keyboard|reply_to_next_message`.

**Settings:** None (shown in Settings › Keyboard, not configurable).

**Desktop reference:**

- [replyWalk.ts](../apps/web/src/telement/room/replyWalk.ts) (`WALK_REPLY_TARGET`, `findReplyTarget`,
  `replyWalkEventId`), [SendMessageComposer.tsx](../apps/web/src/components/views/rooms/SendMessageComposer.tsx)
  (`canWalkReplyTargets`), [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx) (`walkReplyTarget`,
  `keyboardTargetEventId`), [KeyboardShortcuts.ts](../apps/web/src/accessibility/KeyboardShortcuts.ts)
- [TELEMENT.md, Behavior changes](../TELEMENT.md#behavior-changes) ("Replying"); decision log 2026-11-23
- Tests: [replyWalk.test.ts](../apps/web/src/telement/room/replyWalk.test.ts) ("starts from the newest message when
  nothing is replied to", "skips edits and poll ends, which the timeline doesn't show", "walks forward, and stops
  replying past the newest message");
  [SendMessageComposer.test.tsx](../apps/web/src/components/views/rooms/SendMessageComposer.test.tsx) ("choosing the
  message to reply to with $modifier+Up and $modifier+Down");
  [RoomView.test.tsx](../apps/web/src/components/structures/RoomView.test.tsx) ("choosing the message to reply to with
  the composer's keys (Telement)");
  [KeyboardShortcutUtils.test.ts](../apps/web/src/accessibility/KeyboardShortcutUtils.test.ts)

**Mobile notes:**

- Hardware keyboards only: `UIKeyCommand` (Cmd+↑/↓) on iPad, `Modifier.onPreviewKeyEvent` plus
  `onProvideKeyboardShortcuts` (Ctrl+↑/↓) on Android so the system shortcut list shows them.
- On touch, replying is Telegram's swipe left on a message (research §4).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-006 Floating autocomplete

**What:** The composer's suggestions for mentions, rooms, commands and emoji float above the composer as a menu with
dense rows, instead of Element's panel attached to the composer.

**Behavior:**

- Element's providers and triggers are unchanged (`@` people and @room, `#` rooms, `/` commands, `:` emoji). Only
  the look and three behaviors change.
- A floating surface: 1px border all around, the menus' 12px corners, the floating shadow, one gray step lighter than
  the page in dark themes. It spans the composer's width and sits 8px above the composer's top border (above the rich
  text field's border in that lab).
- Dense rows: at least 32px, 4px inset from the menu's edge, 8px row radius, 4px 12px padding, 15px text. The avatar
  or emoji sits 16px in and the name 10px after it. A user ID or room address ends at the row's end, in 13px secondary
  text drawn as typed; command arguments and descriptions are 13px secondary (Element's italic is gone).
- Hover takes the secondary hover fill; the row chosen with the arrow keys, and a pressed row, take the darker pressed
  fill.
- Sections are separated as menu groups (1px line, 2px from the rows). Section titles are 13px semibold secondary,
  padded 8px 12px so the text starts on the rows' edge, with no emoji: "Commands", "Emoji", "Room notification" in
  place of Element's "*️⃣ Commands", "😃 Emoji", "❗️ Room Notification".
- `#` suggestions leave out rooms that hold sticker packs (MSC4476 room types, TL-LST-023).
- Tab in an empty composer moves the focus on at once; Element opened name completion there. Once something is typed,
  Tab completes names as before.
- It never shows together with sticker suggestions: it opens only for text such as `:`, `@` or `#`, and while it is
  open the suggestions panel takes no keys.
- Accessible names are sentence case: "User autocomplete", "Room autocomplete", "Emoji autocomplete" and so on.

**Data and interop:** None (local presentation only). Mentions are Element's pills and `m.mentions`.

**Settings:** Element's, unchanged: "Enable emoji suggestions while typing" (`MessageComposerInput.suggestEmoji`),
"Insert a trailing colon after user mentions at the start of a message"
(`MessageComposerInput.insertTrailingColon`), both in Settings › Preferences › Composer.

**Desktop reference:**

- [_Autocomplete.pcss](../apps/web/res/css/views/rooms/_Autocomplete.pcss),
  [CommandProvider.tsx](../apps/web/src/autocomplete/CommandProvider.tsx),
  [EmojiProvider.tsx](../apps/web/src/autocomplete/EmojiProvider.tsx),
  [NotifProvider.tsx](../apps/web/src/autocomplete/NotifProvider.tsx) (`getName`),
  [RoomProvider.tsx](../apps/web/src/autocomplete/RoomProvider.tsx) (`getRooms`),
  [BasicMessageComposer.tsx](../apps/web/src/components/views/rooms/BasicMessageComposer.tsx) (Tab)
- [TELEMENT.md, Colors, type and components](../TELEMENT.md#colors-type-and-components) ("Menus": one dense list spec);
  [Behavior changes](../TELEMENT.md#behavior-changes) ("Keyboard", "Stickers"); commits `c9d35d180a`, `049a75438a`,
  `c01c3cadc7`
- Tests: [Autocomplete.test.browser.ts](../apps/web/src/telement/Autocomplete.test.browser.ts) ("floats 8px above the
  composer's top border…", "lists completions in 32px rows inset 4px…", "ends a user's ID 16px from the menu's edge…",
  "fills the row chosen with the arrow keys darker than a hovered one");
  [ProviderNames.test.ts](../apps/web/src/autocomplete/ProviderNames.test.ts);
  [RoomProvider.test.ts](../apps/web/src/autocomplete/RoomProvider.test.ts) ("suggests no rooms that hold sticker
  packs"); [BasicMessageComposer.test.tsx](../apps/web/src/components/views/rooms/BasicMessageComposer.test.tsx) ("lets
  Tab leave an empty composer at once, as there is nothing to complete"); Playwright
  [CIDER.spec.ts](../apps/web/playwright/e2e/composer/CIDER.spec.ts) ("can send mention", "renders emoji
  autocomplete", `@screenshot`)

**Mobile notes:**

- Show suggestions as a list floating over the timeline just above the composer, with the same row spec scaled to
  touch (at least 44pt / 48dp rows); a tap completes.
- Leave sticker pack rooms out of `#` suggestions. matrix-rust-sdk's room list has no room-type filter, and a joined
  room's `RoomInfo` exposes only `is_space`, not its room type (research §2). The port reads the type from the room's
  `m.room.create` state itself, or needs that SDK work.
- Element X has no slash commands (research §1.4). Telement adds none. Element Web's own commands are part of the
  parity baseline (TL-FND-001), so whether a port offers `/` is the owner's call.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-007 Emoji, stickers and GIFs drawer

**What:** One drawer for emoji, stickers and GIFs, opened from the emoji button and switched with tabs along its
bottom, as in Telegram for macOS.

**Behavior:**

- A click on the emoji button opens the drawer as a popover 8px above the composer, its end on the emoji button's
  end. The position is taken when it opens, so it doesn't jump when Send appears after the first emoji.
- Tabs: "Emoji", "Stickers" (always there, whatever the room and its widgets), then "GIFs" only when the build has a
  GIPHY key (`giphy.api_key`), in threads too. It opens on the tab used last in this session (default Emoji); the
  choice isn't stored.
- Size: 340px wide; each tab's picker is `min(450px, 80vh)` tall so switching tabs never resizes the drawer.
- Corners concentric with the pills inside: 26px at the top (36px pills 8px in), 24px at the bottom (32px tabs 8px
  in), 1px more on the outer menu for its border. Content isn't text-selectable; search fields are.
- The tab bar sits at the bottom under a 1px separator, 8px padding, 4px gaps. Tabs share the width, at least 32px
  tall, 13px semibold; the selected one is filled (subtle secondary fill, primary text), the others secondary text with
  a gray hover fill. Left and Right move between tabs, wrapping around. In the room's composer a "Keep on the side"
  button follows the tabs (TL-CMP-009).
- Emoji tab: Element's emoji picker with Telement's changes (TL-CMP-008), without its quick reactions bar and preview
  strip. A click inserts the emoji at the caret and leaves the drawer open; Enter inserts it and closes the drawer.
- Stickers tab: TL-STK-002. GIFs tab: TL-STK-018. Sending a sticker or GIF closes the drawer.
- Escape or a click outside closes the drawer. Closing returns focus to the emoji button.
- Focus: on open, the drawer focuses what its content marks (the emoji picker's selected category), else the selected
  drawer tab; never the search field. The drawer has its own focus lock, which leaves alone Compound menus opened from
  it (a sticker's or GIF's menu), as they live outside it. Element's `ContextMenu` lock fought with such menus and froze
  the app, so it must not come back.
- Screen readers: the emoji button ("Emoji") says it opens a popup and whether it is expanded; tabs are a tablist with
  a tabpanel labelled by the selected tab.

**Data and interop:** Emoji picked in the drawer go into Element's emoji history, account data `m.recent_emoji`
(`{"recent_emoji": [{"emoji": "😂", "total": 12}]}`, newest first, at most 100; the legacy `io.element.recent_emoji`
`[["😂", 12]]` is read and merged). The picker's "Frequently used" shows the 24 with the highest `total`, newer first
among equals. The history feeds the message menu's quick reactions (TL-TML-020). Config
`giphy.api_key` (TL-DAT-014). Strings `common|emoji` ("Emoji"), `telement|composer|stickers` ("Stickers"),
`telement|composer|gifs` ("GIFs").

**Settings:** None.

**Desktop reference:**

- [ComposerDrawerButton.tsx](../apps/web/src/telement/composer/ComposerDrawerButton.tsx) (`isOutsideMenu`),
  [ComposerDrawer.tsx](../apps/web/src/telement/composer/ComposerDrawer.tsx),
  [ComposerDrawerViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerDrawerViewModel.ts)
  (`lastActiveTab`),
  [ComposerDrawerView.tsx](../packages/shared-components/src/telement/room/composer/ComposerDrawerView/ComposerDrawerView.tsx)
  and its module CSS, [Picker.module.css](../packages/shared-components/src/telement/core/Picker.module.css),
  [_ComposerDrawer.pcss](../apps/web/res/css/telement/_ComposerDrawer.pcss),
  [_EmojiPickerMenu.pcss](../apps/web/res/css/telement/_EmojiPickerMenu.pcss),
  [EmojiPickerWithRecents.tsx](../apps/web/src/emojipicker/EmojiPickerWithRecents.tsx),
  [recent.ts](../apps/web/src/emojipicker/recent.ts)
- [TELEMENT.md, One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer)
  ("Focus"); decision log 2026-11-11, 2026-11-29 ("The composer drawer always has its Stickers tab and reopens on the
  tab used last"), 2026-11-30
- Tests:
    - [ComposerDrawerButton.test.tsx](../apps/web/src/telement/composer/ComposerDrawerButton.test.tsx): "tells
      assistive technologies that it opens the drawer, and whether it is open", "leaves the focus in a menu opened from
      the drawer…", "opens where the composer's menus do, its end on the button's end, and stays there while emoji are
      picked", "reopens on the tab used last", "has a GIFs tab after Stickers with a GIPHY key…"
    - [ComposerDrawerViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/ComposerDrawerViewModel.test.ts),
      [ComposerDrawerView.test.tsx](../packages/shared-components/src/telement/room/composer/ComposerDrawerView/ComposerDrawerView.test.tsx)
      ("shows the tabs below the active tab's content…", "rounds its corners to match the search field at the top and
      the tabs at the bottom", "moves between tabs with the arrow keys, wrapping around"),
      [ComposerDrawerButton.test.browser.ts](../apps/web/src/telement/composer/ComposerDrawerButton.test.browser.ts),
      [EmojiPickerMenus.test.browser.ts](../apps/web/src/telement/EmojiPickerMenus.test.browser.ts)
    - Stories `Telement/Composer/ComposerDrawerView`: EmojiTab, Dockable, StickersTab, SearchableTab
    - Playwright [CIDER.spec.ts](../apps/web/playwright/e2e/composer/CIDER.spec.ts): "should allow user to input emoji
      via graphical picker", "render emoji picker" (two viewport heights, `@screenshot`), "should have focus lock in
      emoji picker"

**Mobile notes:**

- Telegram's mobile panel opens from the smiley next to the field, with Emoji, Stickers and GIFs tabs (research §4).
  That it takes the keyboard's place is from Telegram's apps, not the research; check against current builds. Build
  it as the text view's alternate input: `inputView` on iOS; on Android a
  panel sized to the last keyboard height with `WindowInsetsAnimationCompat`, so switching between keyboard and panel
  doesn't move the composer.
- Telegram for macOS switches the panel's tabs with a sideways swipe (research §4); on touch, a horizontal pager
  between the three tabs fits.
- Element X has an emoji picker for reactions; Element X iOS offers the room's custom emoticons there and sends stickers
  from its attachment menu (#6561, #6565). Neither app has GIF search (research §1.4).
- Recent emoji: matrix-rust-sdk's `add_recent_emoji` / `get_recent_emojis` use `io.element.recent_emoji`, while
  Telement writes `m.recent_emoji` (research §2). A port writes `m.recent_emoji` through `set_account_data`, reading
  the legacy type only to merge.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-008 Picker tabs, search and keys

**What:** Every picker in the drawer (emoji, stickers, GIFs) and the reaction picker share Telegram's anatomy: a strip
of tabs at the top, a search pill that scrolls away with the content, then the grid, with one set of keys.

**Behavior:**

- Tab strip (stickers and GIFs; `PickerTabStrip`): 36px tabs, 8px from the top and sides and 4px from the strip's
  bottom border, scrolling sideways without a scrollbar when they don't fit; the selected tab scrolls into view.
  Outline glyph tabs (24px Compound icons in the secondary icon color, primary on hover) mix with image tabs such as
  pack icons. Each tab's label is its accessible name and, unless turned off (the GIF emoji tabs), its tooltip. An
  optional end button ("Create a pack") stays in view while the tabs scroll.
- Emoji category bar (Element's picker): the nine categories share the width in 36px tabs. "Frequently used" is a
  24px outline clock icon (Compound's history icon, in the secondary icon color) in place of Element's 🕒; the other
  eight keep their emoji (😀 🐕 🍎 ⚽️ 🚗 💡 ⁉️ 🏁). A category
  with nothing matching the search fades to 30%. The grid is 8 columns of 38px cells rounded by 4px, lined up 8px from
  the edges like the bar and the search.
- The selected tab or category is marked by a 2px accent line with round ends, 8px in from each side of the tab,
  resting on the strip's border (drawn as a border, so forced colors keep it). Hover is a round gray fill.
- Search: Telegram's 36px filled pill (TL-FND-040), 8px from the sides, inside the scrolling area, so it scrolls away
  with the content. In the emoji picker a new query scrolls back to the top, and the selected category follows what
  shows under the bar while scrolling and searching.
- A once-per-account notice line can sit above the search (stickers: not end-to-end encrypted; GIFs: GIPHY privacy):
  a 16px icon, 13px secondary text, 12px corners, subtle fill, 8px from the sides, and a 24px dismiss button ("Dismiss")
  with a 16px ×; it is a note for screen readers.
- Opening focuses the selected tab or category, never the search field, so the search rests (Element focused search).
- Keys:
    - Any character typed without Ctrl, Alt or Meta, outside an input method composition, goes into the search (the
      field takes focus with the caret at the end), and so does Backspace while there is a query. Space is left to the
      focused tab or item.
    - Left, Right, Home and End move between strip tabs, wrapping around; the emoji bar keeps Element's own keys.
    - Down from a tab enters the grid: in the emoji picker, that category's emoji (the one left there if still in
      view, else the first in view); in the other pickers, the item last marked, else the first. Up from a tab goes to
      the search field, which Tab may not reach inside a menu; in the emoji picker Tab and Shift+Tab also reach it.
    - While the search has focus, the arrows move a marked item without taking the focus; the first arrow marks the
      first item. The field points `aria-activedescendant` at the marked item, so screen readers hear it.
    - Enter in the search sends or inserts the marked item; with none marked, the picker's own submit runs, if any.
    - In the sticker and GIF grids, moving to another row scrolls it to the middle of the view.
- Clearing the search with the pointer hands the focus to the strip (the first enabled emoji category); from the
  keyboard the field keeps it.
- Differs from upstream: Element's emoji picker focused its search on open, had the search fixed above the grid, used
  🕒 for Frequently used, and showed its quick reactions bar in the composer's picker.

**Data and interop:** The notices' dismissal is stored per account (see Settings). Otherwise none (local presentation
only).

**Settings:** `Stickers.encryptionNoticeDismissed` and `Gifs.privacyNoticeDismissed` (account, default false; no row
in Settings, set by the notice's ×).

**Desktop reference:**

- [PickerTabStrip.tsx](../packages/shared-components/src/telement/core/PickerTabStrip/PickerTabStrip.tsx) and its
  module CSS, [PickerNotice.tsx](../packages/shared-components/src/telement/core/PickerNotice/PickerNotice.tsx),
  [PickerSearchField.tsx](../packages/shared-components/src/telement/core/PickerSearchField.tsx),
  [pickerSearch.ts](../packages/shared-components/src/telement/core/pickerSearch.ts) (`isSearchKey`,
  `useReleaseSearchFocus`), [usePickerGrid.ts](../packages/shared-components/src/telement/core/usePickerGrid.ts),
  [EmojiPicker.tsx](../packages/shared-components/src/core/EmojiPicker/EmojiPicker.tsx),
  [Search.tsx](../packages/shared-components/src/core/EmojiPicker/Search.tsx),
  [Tabs.tsx](../packages/shared-components/src/core/EmojiPicker/Tabs.tsx),
  [EmojiPicker.module.css](../packages/shared-components/src/core/EmojiPicker/EmojiPicker.module.css)
- [TELEMENT.md, Behavior changes](../TELEMENT.md#behavior-changes) ("Search fields"); decision log 2026-11-12
  ("Pickers don't focus their search on open"), 2026-11-23
- Tests: [EmojiPicker.test.tsx](../packages/shared-components/src/core/EmojiPicker/EmojiPicker.test.tsx) ("leaves the
  search field at rest", "takes the up arrow from the category bar to the search field…", "types into the search field
  from the category that has focus…", "takes Backspace to the search field only while it has a query", "keeps the
  category bar above the search field, which scrolls away with the emoji", "clears the query with the clear button and
  gives the focus back to the categories");
  [PickerTabStrip.test.tsx](../packages/shared-components/src/telement/core/PickerTabStrip/PickerTabStrip.test.tsx);
  [PickerNotice.test.tsx](../packages/shared-components/src/telement/core/PickerNotice/PickerNotice.test.tsx); stories
  `Core/EmojiPicker` (Default, WithRecents, WithSelected, DisabledEmoji, HideQuickReactions)

**Mobile notes:**

- Keep the order strip, search, grid, and let the search scroll away with the grid.
- Type-to-search and the arrow keys apply only to hardware keyboards; on touch, tapping the search field brings up the
  keyboard over the panel, as Telegram's mobile panel does.
- Size grids to the screen rather than the desktop's 340px: emoji cells around 40pt/dp, as many columns as fit.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-009 Docked drawer in the side pane

**What:** The drawer can be docked in the right panel, like Telegram Desktop's sidebar toggle, where it stays open
while the user sends and moves from chat to chat.

**Behavior:**

- "Keep on the side" (a 32px button with a 20px sidebar icon and that tooltip, after the drawer's tabs) docks it and
  opens it in the right panel. Only the room's composer offers it; each device remembers the choice.
- Docked, the emoji button opens and closes the drawer as a fourth side pane in place of Room info, Threads or People,
  which in turn replace it (one pane at a time, TL-ROM-001). The button then names the right panel as what it controls
  instead of saying it opens a popup.
- The pane has the standard card header, titled after the open tab ("Emoji", "Stickers", "GIFs"), with a "Show above
  the composer" button (pop-out icon) that closes the pane and undocks. The drawer fills the pane, square-cornered,
  its tabs along the pane's bottom.
- Emoji go where the room composer's caret is; stickers and GIFs go to the room, replying to what its composer replies
  to (TL-CMP-004). It stays open after sending.
- Open or closed carries from chat to chat: opening another chat opens or closes the drawer pane there to match. The
  state is remembered across the home page and spaces' pages, which have no composer and don't show it.
- It closes only from the emoji button, Escape in the pane, another pane, or undocking. A room left with the docked
  drawer open keeps it closed once the drawer is undocked.
- A thread's composer, whose thread fills the right panel, always opens the drawer above itself, without the dock
  button.

**Data and interop:** None (local presentation only). Right panel phase `RightPanelPhases.ComposerDrawer`
(`"ComposerDrawer"`), kept in Element's per-room right panel state. Strings `telement|composer|dock` ("Keep on the
side", shared components) and `telement|composer|undock_drawer` ("Show above the composer").

**Settings:** `ComposerDrawer.docked` (device, default false; no row in Settings, set by the dock and undock buttons).

**Desktop reference:**

- [ComposerDrawerCard.tsx](../apps/web/src/telement/composer/ComposerDrawerCard.tsx),
  [composerDrawerPane.ts](../apps/web/src/telement/composer/composerDrawerPane.ts),
  [ComposerDrawerButton.tsx](../apps/web/src/telement/composer/ComposerDrawerButton.tsx),
  [RightPanelStore.ts](../apps/web/src/stores/right-panel/RightPanelStore.ts) (`handleViewedRoomChange`, `isChat`,
  `isComposerDrawerOpen`), [RightPanelStorePhases.ts](../apps/web/src/stores/right-panel/RightPanelStorePhases.ts)
- [TELEMENT.md, One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer)
  ("Docked"); decision log 2026-12-13
- Tests: [ComposerDrawerCard.test.tsx](../apps/web/src/telement/composer/ComposerDrawerCard.test.tsx);
  [ComposerDrawerButton.test.tsx](../apps/web/src/telement/composer/ComposerDrawerButton.test.tsx) ("docked in the
  side pane"); [RightPanelStore.test.ts](../apps/web/src/stores/right-panel/RightPanelStore.test.ts) ("Telement: the
  docked composer drawer": "stays open from chat to chat…", "doesn't open in a space, which has no composer");
  Playwright [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts) ("docks, stays open after
  sending and from chat to chat until closed, and goes back above the composer")

**Mobile notes:**

- No phone equivalent: the drawer takes the keyboard's place there (TL-CMP-007).
- Tablets with a side panel (iPad split view, Android large screens) may offer it later; if they do, use the same
  `ComposerDrawer.docked` device setting.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-CMP-010 Record button and voice/video mode

**What:** While the field is empty, Telegram's record button takes the send slot. A click switches it between voice
and video messages; holding it records (TL-CMP-011).

**Behavior:**

- Voice is the default mode; each device remembers the last mode. The glyph is a microphone (voice) or a video camera
  (video), and the accessible name "Voice message" or "Video message", also its tooltip on hover.
- A click (press and release within 350ms without moving more than 4px) switches the mode and shows a hint tooltip
  for 3 seconds: "Hold to record voice. Click to switch to video." or "Hold to record video. Click to switch to voice."
  Screen readers aren't told, as the tooltip shows the hint.
- On the focused button, any arrow key switches the mode, and so does a click from assistive technology (a click with
  no pointer press). The hint then reads "Press Enter to record voice. Press an arrow key to switch to video." (or the
  video version), and screen readers hear it.
- Ctrl+Alt+V (Cmd+Option+V on macOS) switches the mode from anywhere in the room or the thread, for that timeline's
  composer, only while its record button shows and nothing is pressed or recording. The tooltip then shows the mode's
  name and screen readers hear "Switched to video messages" or "Switched to voice messages". Where AltGr+V types a
  character (Hungarian, Czech or Slovak layouts on Windows), the character wins; on macOS the letter is matched by key
  position, as Option changes the character. Rejected: Alt+V (types "√" on macOS, opens Desktop's View menu
  elsewhere), Ctrl/Cmd+Shift+V (paste as plain text), Ctrl+Option (VoiceOver's modifier).
- Switching checks first, without opening the devices, that the new mode's devices may be used: the microphone for
  voice, the camera and microphone for video. If the user hasn't been asked, they are asked then; a refusal keeps the
  old mode and explains (TL-MED-015 for video; Element's "Unable to access your microphone" and "No microphone found"
  dialogs for voice).
- The button suppresses the browser's context menu. It is hidden in narrow composers (TL-CMP-001) but stays while a
  recording runs, as it holds the pointer.

**Data and interop:** None (local presentation only). Key binding `KeyBinding.telementSwitchRecordMode`; dispatcher
action `telement_switch_record_mode` with the timeline as context; `MODE_HINT_MS` 3000. Strings
`telement|composer|record_voice`, `record_video`, `record_voice_hint`, `record_video_hint`,
`record_voice_keyboard_hint`, `record_video_keyboard_hint`, `switched_to_voice`, `switched_to_video`;
`telement|keyboard|switch_voice_video_messages` ("Switch between voice and video messages").

**Settings:** `VideoNotes.recordVideo` (device, default false, meaning voice first; no row in Settings). The shortcut is
listed in Settings › Keyboard under Room.

**Desktop reference:**

- [ComposerRecorderViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.ts)
  (`toggleMode`, `switchedHint`, `checkAccess`, `onSwitchShortcut`),
  [ComposerRecorder.tsx](../apps/web/src/telement/composer/ComposerRecorder.tsx),
  [switchRecordMode.ts](../apps/web/src/telement/composer/switchRecordMode.ts),
  [RecordButtonView.tsx](../packages/shared-components/src/telement/room/composer/RecordButtonView/RecordButtonView.tsx),
  [KeyboardShortcuts.ts](../apps/web/src/accessibility/KeyboardShortcuts.ts),
  [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx) and
  [ThreadView.tsx](../apps/web/src/components/structures/ThreadView.tsx) (`KeyBindingAction.SwitchRecordMode`)
- [TELEMENT.md, Video messages](../TELEMENT.md#video-messages-round-video-notes) ("The record button"); decision log
  2026-12-02, 2026-12-11
- Tests:
    - [ComposerRecorderViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.test.ts):
      "a click" ("switches between video and voice and explains how to record for 3 seconds"), "the arrow keys on the
      button, or assistive technology", "the room's shortcut", "before the user has allowed the camera and
      microphone"
    - [RecordButtonView.test.tsx](../packages/shared-components/src/telement/room/composer/RecordButtonView/RecordButtonView.test.tsx);
      [MessageComposer.test.tsx](../apps/web/src/components/views/rooms/MessageComposer.test.tsx) ("the room's
      shortcut for switching voice and video messages");
      [RoomView.test.tsx](../apps/web/src/components/structures/RoomView.test.tsx) and
      [ThreadView.test.tsx](../apps/web/src/components/structures/ThreadView.test.tsx) ("…on Ctrl+Alt+V (Telement)");
      [KeyboardShortcutUtils.test.ts](../apps/web/src/accessibility/KeyboardShortcutUtils.test.ts);
      [KeyBindingsManager.test.ts](../apps/web/src/KeyBindingsManager.test.ts) (Option letters by key position)
    - Stories `Telement/Composer/RecordButtonView`: Video, Voice, ModeHint
    - Playwright [video-notes.spec.ts](../apps/web/playwright/e2e/video-notes/video-notes.spec.ts): "switches between
      voice and video from the keyboard, and lists the shortcut in Settings"

**Mobile notes:**

- Telegram's mobile apps do the same: tap to switch, hold to record. Their hint reads "Hold to record audio. Tap to
  switch to video." where Telegram for macOS says "Hold to record voice. Click to switch to video." (research §4).
  A port needs touch versions of Telement's two pointer hints ("Tap" for "Click").
- Check access without prompting: `AVCaptureDevice.authorizationStatus(for: .video)` and `.audio` on iOS;
  `ContextCompat.checkSelfPermission` for `CAMERA` and `RECORD_AUDIO` on Android, asking with the system prompt only
  when not yet determined.
- Store the mode per device (`UserDefaults`, Android DataStore) under the same key name.
- Register the shortcut for hardware keyboards (iPad `UIKeyCommand` Cmd+Option+V; Android Ctrl+Alt+V).
- Element X records voice messages but has no video messages (research §1.4).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-011 Hold-to-record gestures: release, slide to cancel, lock

**What:** Press and hold the record button to record; let go to send, drag left to cancel, drag up to lock the
recording so it goes on hands-free.

**Behavior:**

- A press starts only while nothing records and no access check runs. Held for 350ms, it records; if the pointer moves
  more than 4px before that, the press is forgotten (neither a click nor a recording). Letting go earlier is a click
  (TL-CMP-010).
- At 350ms the access check runs (TL-CMP-010). If the user was asked just now, nothing records: the hint explains how
  to record, and recording starts at the next press, since the system prompt took the pointer. If the button was let
  go while the check ran, nothing records and "Hold longer to record" shows.
- Starting pauses what is playing (Element's playback manager).
- While holding:
    - an 80px accent disc with the white 32px mode glyph (solid microphone or video camera) and a soft shadow
      (0 2px 8px, black at 16%) covers the button's corner in a 120px area, its center 18px up and left of the
      button's center. It springs in over 0.4s (scale from 0.1 with `cubic-bezier(0.34, 1.56, 0.64, 1)`, which
      overshoots), with no motion under reduced motion;
    - a ring of the accent at 20% opacity behind the disc scales with the microphone level from 80px to 120px (0.1s
      linear);
    - the disc follows the pointer leftward; a 32px-wide lock capsule stands above the disc (its bottom 135px above the
      disc's center), 56px tall, on the canvas color with a 1px gray border and a light shadow (0 1px 4px, black at
      12%), holding a 20px accent lock 6px from its top and a 16px gray up chevron that fades out by halfway. Dragging
      up raises the lock with the pointer while the capsule closes from below to 32px.
- Releasing sends. Dragging 120px left cancels ("Slide to cancel", following Telegram's mobile apps; Telegram for
  macOS cancels by releasing outside the button). Dragging 100px up locks. The browser taking the pointer away cancels,
  and so does Escape at any point of a recording.
- Locked: the round button becomes Send ("Send voice message" or "Send video message", 32px send glyph). A click
  anywhere else asks "Discard this voice message?" or "Discard this video message?" with a red "Discard". Escape
  cancels, Enter sends, wherever the focus is (not while the discard question is open). A locked voice recording also
  has Stop (TL-CMP-013).
- From the keyboard, Enter or Space on the focused button starts a locked recording at once (no repeat; Space doesn't
  also click). Escape cancels it and Enter sends it.
- Too short: a held recording let go before anything was recorded, or under 0.5s, sends nothing and shows one short
  toast, "Hold longer to record" (3s; pressing again while it shows extends it rather than stacking). A locked
  recording under 0.5s sends nothing, silently.
- Video messages stop at 60 seconds and wait, as if locked, for Send or a discard; nothing sends by itself (TL-MED-013).
- If the camera fails mid-recording, the recording ends with an explanation. A video recording is thrown away when its
  composer goes away; a voice recording is kept for review when the user returns (Element's behavior).
- Touch: the button doesn't scroll the page or show a callout (`touch-action: none`, no touch callout) and captures
  the pointer, so drags anywhere on the page reach it.
- Differs from upstream: Element recorded voice messages with a click to start and a click to stop.

**Data and interop:** What is sent is the video message format (TL-DAT-009) or Element's voice message (TL-DAT-010).
Constants: `HOLD_MS` 350, `HOLD_SLOP_PX` 4, `CANCEL_DRAG_PX` 120, `LOCK_DRAG_PX` 100, `MIN_RECORDING_SECONDS` 0.5,
`VIDEO_NOTE_MAX_SECONDS` 60. Strings `telement|composer|hold_longer`, `slide_to_cancel`, `discard_voice_message`,
`discard_video_message`, `discard`, `send_video_message`; Element's `composer|send_voice_message`.

**Settings:** None.

**Desktop reference:**

- [ComposerRecorderViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.ts)
  (`onPressStart`, `onPressMove`, `onPressEnd`, `onKeyDown`, `onClickOutside`, `send`),
  [ComposerRecorder.tsx](../apps/web/src/telement/composer/ComposerRecorder.tsx) (window key and click capture),
  [RecordButtonView.tsx](../packages/shared-components/src/telement/room/composer/RecordButtonView/RecordButtonView.tsx)
  and [RecordButtonView.module.css](../packages/shared-components/src/telement/room/composer/RecordButtonView/RecordButtonView.module.css),
  [holdLongerToast.ts](../apps/web/src/telement/video-notes/holdLongerToast.ts),
  [VideoNoteRecorder.ts](../apps/web/src/telement/video-notes/VideoNoteRecorder.ts) (`MIN_RECORDING_SECONDS`)
- [TELEMENT.md, Video messages](../TELEMENT.md#video-messages-round-video-notes) ("The record button"); decision log
  2026-12-02 ("Dragging left cancels a recording, dragging up locks it…"), 2026-12-11
- Tests:
    - [ComposerRecorderViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.test.ts):
      "holding in video mode" ("follows the pointer left and cancels once dragged far enough", "locks when dragged far
      enough up…", "cancels when the browser takes the pointer", "sends nothing when the recording was too short…"),
      "from the keyboard", "a click elsewhere while locked", "says to hold longer when let go while access is being
      looked up"
    - [ComposerRecorder.test.tsx](../apps/web/src/telement/composer/ComposerRecorder.test.tsx): "hands Escape and Enter
      to the recording, wherever the focus is", "asks before a click elsewhere throws a locked recording away…"
    - [RecordButtonView.test.tsx](../packages/shared-components/src/telement/room/composer/RecordButtonView/RecordButtonView.test.tsx):
      "covers the corner with an 80px accent disc and the lock above it while held", "moves the lock up with the
      pointer, always 6px from the edges of the capsule closing around it"
    - Stories `Telement/Composer/RecordButtonView`: Holding, SlidingToCancel, DraggingToLock, Locked, Stopped
    - Playwright [video-notes.spec.ts](../apps/web/playwright/e2e/video-notes/video-notes.spec.ts): "records a note by
      holding the record button…" (`@screenshot`), "locks a recording dragged up…", "cancels a recording dragged
      left", "records from the keyboard: Enter starts a locked recording and sends it, Escape cancels", "says to hold
      longer when the button is let go before anything was recorded, once for quick presses"

**Mobile notes:**

- Telegram's mobile FAQ: "Tap and hold the microphone icon to record a voice message… Swipe up while recording to lock
  it", with "Slide to cancel" in both apps (research §4). Telegram's mobile apps also pause and continue, trim, and
  show a preview of a locked video; Telement doesn't (it follows Telegram for macOS: no preview of a locked video).
- iOS: a `UILongPressGestureRecognizer` with `minimumPressDuration = 0.35`, tracking translation in its `.changed`
  state. Android: Compose `pointerInput` with a custom 350ms timeout (the system long-press timeout is longer).
- Use dp/pt for the distances (120 left, 100 up). The 4px slop is a mouse value; on touch use the platform's touch
  slop (`ViewConfiguration.scaledTouchSlop` on Android) unless the owner decides otherwise.
- Haptics on start, lock and cancel would match Telegram's mobile apps; Desktop has none, so ask before adding them.
- "Click anywhere else" becomes a tap outside the round button; the Android back gesture should ask to discard as a
  click outside does.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-012 Recording row

**What:** While recording, the composer's row is replaced by Telegram's recording row: a pulsing dot, the length, and
how to cancel.

**Behavior:**

- The row covers the composer's row edge to edge (over the bar's 8px side padding too) on the canvas color, 16px
  side padding, 12px gaps, 17px text. It is not selectable. The round button stays above it.
- A 14px dot in the accent (Telegram's, not red) pulses while recording: it fades from full to 30% opacity over 1.5s
  and back over 1.5s (ease-in-out). It stops pulsing when a video message stopped at its limit, and under reduced
  motion.
- The length as `m:ss,hh`, minutes, seconds and hundredths ("0:05,42"), in tabular digits, updated about 30 times a
  second.
- Centered in the row: "‹ Slide to cancel" (a 20px left chevron and the text, secondary color) while holding, moving
  left with the pointer and fading as it nears the cancel distance; "Click outside of circle to cancel", without the
  arrow, once locked or stopped.
- Screen readers hear a status message: "Recording a voice message, 0:00" (or "a video message"), then the same every
  10 seconds ("…, 0:10"); at a video message's limit, "Recording stopped at 1:00". The dot and the length are hidden
  from them.
- The video stage over the timeline is TL-MED-013.

**Data and interop:** None (local presentation only). `ANNOUNCE_EVERY_SECONDS` 10. Strings
`telement|composer|recording_voice`, `recording_video` ("Recording a video message, %(time)s"), `recording_stopped`,
`slide_to_cancel`, `click_outside_to_cancel`.

**Settings:** None.

**Desktop reference:**

- [RecordingRowView.tsx](../packages/shared-components/src/telement/room/composer/RecordingRowView/RecordingRowView.tsx)
  and [RecordingRowView.module.css](../packages/shared-components/src/telement/room/composer/RecordingRowView/RecordingRowView.module.css),
  [ComposerRecorderViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.ts)
  (`formatRecordingTime`, `announcement`, `lockedLabels`)
- [TELEMENT.md, Video messages](../TELEMENT.md#video-messages-round-video-notes); decision log 2026-12-02
- Tests: [RecordingRowView.test.tsx](../packages/shared-components/src/telement/room/composer/RecordingRowView/RecordingRowView.test.tsx)
  ("shows Telegram's accent dot, the length and the hint in the middle of the row", "moves the slide to cancel with
  the pointer, fading it", "tells screen readers what it records");
  [ComposerRecorderViewModel.test.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.test.ts)
  ("formats the length as Telegram does"); stories `Telement/Composer/RecordingRowView`: Holding, SlidingToCancel,
  Locked, Stopped

**Mobile notes:**

- The same row fits phones. "Click outside of circle to cancel" needs a touch wording; Telegram's mobile apps put a
  Cancel button in the row once locked (not in the research; check against current Telegram builds before choosing).
- Announce with `UIAccessibility.post(notification: .announcement, …)` on iOS and a polite live region
  (`LiveRegionMode.Polite`) on Android, every 10 seconds.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-013 Voice messages through the record button

**What:** Voice messages are recorded with the same button, gestures, row and lock as video messages; a locked voice
recording can be stopped for review in Element's voice tile before sending.

**Behavior:**

- Recording uses Element's voice recorder, uploader and sender unchanged; only how recording starts and what shows
  while it runs are Telement's.
- A locked voice recording shows a round 36px Stop button ("Stop recording", 20px stop glyph) where the lock capsule
  was, settling into place over 0.25s. Stop hands the recording to Element's voice tile in the composer for review:
  waveform playback, a 24px Delete, and Send ("Send voice message") in the send slot.
- Element's 15-minute limit still applies: at 900s the recorder ends and the recording goes to review.
- While a recording waits for review, the text field is disabled, as in Element.
- Deleted from Element: the click-to-start microphone button and its click-to-stop, the live recording waveform and the
  live recording clock. The review tile no longer shows while recording.
- The composer keeps its height while a voice message records, plays back and sends: the review player is 46px tall
  (a 32px play button 6px inside a 1px border), never taller than the field's one line, with no margin above or below.
- Errors keep Element's dialogs ("No microphone found", "Unable to access your microphone").
- Sticker suggestions hide while a voice message records or waits for review (TL-CMP-014).
- A voice recording left in a room stays for review when the user comes back, as in Element.
- The review plays at the recording's own speed, not the shared voice speed (TL-MED-022).

**Data and interop:** Element's voice message, unchanged (TL-DAT-010): `m.room.message` with `msgtype` `m.audio`,
`org.matrix.msc3245.voice: {}` and `org.matrix.msc1767.audio: {duration, waveform}`; the reply and thread as Element
sends them. The file is Ogg Opus (`audio/ogg`) at 48 kHz, from Element's `opus-recorder`. Strings Element's
`composer|stop_voice_message` ("Stop recording"), `composer|send_voice_message` ("Send voice message").

**Settings:** Element's microphone choice in Settings › Voice & video.

**Desktop reference:**

- [VoiceRecordComposerTile.tsx](../apps/web/src/components/views/rooms/VoiceRecordComposerTile.tsx) (`onStoreUpdate`),
  [_VoiceRecordComposerTile.pcss](../apps/web/res/css/views/rooms/_VoiceRecordComposerTile.pcss),
  [ComposerRecorderViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.ts)
  (`startVoice`, `onStop`, `onVoiceEnded`), [VoiceRecording.ts](../apps/web/src/audio/VoiceRecording.ts)
  (`TARGET_MAX_LENGTH`, Element's); deleted `LiveRecordingWaveform.tsx` and `LiveRecordingClock.tsx`
- [TELEMENT.md, Behavior changes](../TELEMENT.md#behavior-changes) ("Voice messages"); [Video
  messages](../TELEMENT.md#video-messages-round-video-notes) ("Voice messages"); decision log 2026-11-29 ("The composer
  keeps its height while a voice message is recorded, played back and sent"), 2026-12-02
- Tests: [VoiceRecordComposerTile.test.tsx](../apps/web/src/components/views/rooms/VoiceRecordComposerTile.test.tsx)
  ("recordings started by the record button");
  [TelegramComposerLayout.test.tsx](../apps/web/src/telement/composer/TelegramComposerLayout.test.tsx) ("starts
  Element's voice message recorder when the record button is held");
  [TelegramComposer.test.browser.ts](../apps/web/src/telement/composer/TelegramComposer.test.browser.ts) ("Telegram
  composer with a voice message");
  [RecordButtonView.test.tsx](../packages/shared-components/src/telement/room/composer/RecordButtonView/RecordButtonView.test.tsx)
  ("stops a locked voice recording for review"); story `Telement/Composer/RecordButtonView` LockedVoice; Playwright
  [voice-messages.spec.ts](../apps/web/playwright/e2e/voice-messages/voice-messages.spec.ts)

**Mobile notes:**

- Element X records and plays voice messages (Android `voicemessages` modules and `VoiceMessageConfig.kt`; iOS
  `VoiceMessage` services) (research §1.4). Check its gesture and content against this entry and TL-DAT-010; replace
  its start and stop UI with the record button's.
- Record with `AVAudioRecorder` or `AVAudioEngine` (iOS) and `MediaRecorder` (Android), in the format Element sends
  (Ogg Opus, 48 kHz), with the waveform samples Element writes.
- Telegram's mobile apps also pause and resume a locked voice recording; Telement doesn't.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-014 Sticker suggestions while typing emoji

**What:** When the message being typed is only emoji, Telegram's panel above the composer offers the user's stickers
that carry those emoji; picking one sends it in place of the text.

**Behavior:**

- Shows when the message is one or more emoji and nothing else. Spaces between emoji (including zero-width spaces) are
  ignored; skin tones, presentation selectors and ZWJ sequences belong to their emoji. Any other text, a pill (user,
  room, @room) or formatting (any element but paragraphs, divs and line breaks in the rich text lab) shows nothing.
- Matching ignores skin tones and presentation selectors (👍🏽 matches 👍, ❤️ matches ❤). A sticker's emoji are read
  from the first source that has any: Telement's list in `info`, a mautrix-bridged sticker's emoji, maunium's Telegram
  importer's emoticons, then the body when it is emoji alone; at most 20 per sticker.
- Candidates, each image (URL) once, in the Stickers tab's order: favorites, recent stickers, then the packs in the
  strip's order (TL-STK-003): this room's and its spaces' packs, then the packs enabled for every room (the user's own
  among them) in the user's order, then the legacy personal pack until it is moved (TL-STK-006). A room pack the user
  has also enabled counts among the enabled ones. Stickers carrying more of the distinct typed emoji come first; ties
  keep that order.
- The panel docks above the composer's top line, across the composer's full width, over the timeline (above the
  timeline's floating buttons), leaving the reply bar visible. It is its own bar: canvas background, 1px top
  separator, 8px 12px padding. Cells are squares of at least 80px filling the row (as many as fit), 8px corners, each
  sticker 4px inside its cell; hover and the picked sticker take the gray fill; a pressed sticker shrinks to 95% (0.1s,
  none under reduced motion). The panel is at most half the timeline's height and scrolls beyond that.
- Animated stickers follow "Loop animated stickers" and play while hovered or picked when looping is off.
- Nothing is preselected: focus stays in the text field and Enter sends the emoji as text. The panel never takes
  focus from a click.
- Keys typed in the field go to the panel first while it shows (not with Shift, Ctrl, Alt or Meta, and not during an
  input method composition):
    - Up with nothing picked picks the first sticker of the last row; Down picks the very first.
    - Once one is picked, Up and Down move a row (Up stays on the first row), Left and Right move one sticker (stopping
      at the ends); Down from the last row returns to typing. Left and Right with nothing picked move the caret.
    - Enter sends the picked sticker; a click sends any sticker.
    - Escape hides the panel until the message changes; a second Escape then cancels the reply.
- Sending sends the sticker where the composer would, replying as it would (TL-CMP-004), and clears the composer (plain
  and rich text, threads included). The picked sticker scrolls into view.
- Works in the room's and threads' composers, plain and rich text. Hidden while a voice or video message records or a
  voice message waits for review. Element's autocomplete opens only for text such as `:`, `@` or `#`, never for emoji
  alone, so the two never show together; while the autocomplete is open the panel takes no keys.
- Screen readers: a listbox "Suggested stickers" of options named by their emoji (else body, else "Sticker"), the picked
  one selected; options are reachable by assistive technology and send on Enter or Space.
- A new composer view model is made per room and thread.

**Data and interop:** Reads sticker emoji from image pack images and sticker content: `info["dev.hloth.telement.emoji"]`
(list), `info["fi.mau.bridged_sticker"].emoji`, `info["net.maunium.telegram.sticker"].emoticons`, else `body`. The
shared reader (`readStickerEmoji`) also takes `net.maunium.telegram.sticker` at the top level, but the suggestions
pass it only a sticker's `body` and `info`, so for them only the copy in `info` counts. Reads favorites and recents
from account data `dev.hloth.telement.favorite_stickers` and `dev.hloth.telement.recent_stickers` (TL-STK-007) and
packs as in TL-STK-003. Sends `m.sticker` (TL-DAT-007), which also puts the sticker first among the recents. String
`telement|stickers|suggestions` ("Suggested stickers", shared components).

**Settings:** `Stickers.suggestByEmoji` (account, roams through `im.vector.web.settings`, default true): Settings ›
Stickers › Suggestions, "Suggest stickers by emoji", described "Shows your matching stickers above the composer while
you type emoji." One switch, unlike Telegram's three values, as Telement has no server-wide pack search.

**Desktop reference:**

- [StickerSuggestions.tsx](../apps/web/src/telement/composer/StickerSuggestions.tsx),
  [StickerSuggestionsPanel.tsx](../apps/web/src/telement/composer/StickerSuggestionsPanel.tsx)
  (`useHalfTimelineHeight`),
  [StickerSuggestionsViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerSuggestionsViewModel.ts)
  (`findStickers`), [stickerItem.ts](../apps/web/src/viewmodels/telement/stickers/stickerItem.ts)
  (`packsInStripOrder`), [messageEmoji.ts](../apps/web/src/telement/stickers/messageEmoji.ts) (`emojiOfMessage`),
  [stickerEmoji.ts](../apps/web/src/telement/stickers/stickerEmoji.ts) (`readStickerEmoji`, `normalizeEmoji`),
  [StickerSuggestionsView.tsx](../packages/shared-components/src/telement/stickers/StickerSuggestionsView/StickerSuggestionsView.tsx)
  (`arrowTarget`), [_StickerSuggestions.pcss](../apps/web/res/css/telement/_StickerSuggestions.pcss),
  [MessageComposer.tsx](../apps/web/src/components/views/rooms/MessageComposer.tsx) (`onKeyDownCapture`,
  `clearComposer`), [SendMessageComposer.tsx](../apps/web/src/components/views/rooms/SendMessageComposer.tsx)
  (`ClearAndFocusSendMessageComposer`)
- [TELEMENT.md, Stickers pane](../TELEMENT.md#stickers-pane) ("Suggestions while typing");
  [One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer);
  decision log 2026-11-30 (two entries)
- Tests:
    - [StickerSuggestionsViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerSuggestionsViewModel.test.ts):
      "suggests the stickers carrying an emoji typed alone: favorites, recent, this room's packs, then the user's",
      "counts an emoji with its presentation selector, skin tone or ZWJ sequence as one…", "reads the rich text
      composer's HTML…", "hides the suggestions when dismissed, until the message changes"
    - [StickerSuggestionsView.test.tsx](../packages/shared-components/src/telement/stickers/StickerSuggestionsView/StickerSuggestionsView.test.tsx):
      "picks a sticker with the arrow keys typed in the text field…", "leaves keys with modifiers and keys typed
      while composing text to the text field"
    - [StickerSuggestionsPanel.test.browser.tsx](../apps/web/src/telement/composer/StickerSuggestionsPanel.test.browser.tsx),
      [MessageComposer.test.tsx](../apps/web/src/components/views/rooms/MessageComposer.test.tsx) ("sends the sticker
      picked with the arrow keys on Enter, as a reply, and clears the emoji"),
      [stickerEmoji.test.ts](../apps/web/src/telement/stickers/stickerEmoji.test.ts)
    - Stories `Telement/Stickers/StickerSuggestionsView`: Default, Selected, ManyRows, Keys, VideoStickers
    - Playwright [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts): "creates a pack, sends
      from the Stickers tab, its preview and the suggestions, and deletes it" (`@screenshot`)

**Mobile notes:**

- Telegram's mobile apps show matching stickers above the keyboard after a single emoji (research §4); Telement
  suggests for a message of several emoji too. Place the panel above the composer, under half the visible timeline, so
  the keyboard stays up; a tap sends.
- Arrow keys and Enter apply to hardware keyboards only.
- matrix-rust-sdk: the FFI `ImagePackImage` drops `dev.hloth.telement.emoji`, so read packs' raw state through
  `Room::state_events()`; custom account data (favorites, recents) can be read but not observed live through the FFI
  (research §2).
- Research §1.4 lists no sticker suggestions among Element X's sticker features.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-015 Compress images option in the upload dialog

**What:** On Desktop, Element's upload confirmation dialog gains a ticked "Compress images" checkbox for still pictures
and GIFs, showing the size the upload will have.

**Behavior:**

- Offered only where compression exists (Telement Desktop's media helper) and only for a GIF or a still picture: JPEG,
  PNG, WebP, BMP or TIFF that isn't an animated PNG or WebP. Not for video, other files, or in a browser.
- It sits at the start of the dialog's footer, before the buttons. Its state is the device setting, so the last choice
  is kept for the next uploads on this device.
- While ticked, compression runs once, as soon as the dialog shows the file; the file's size line then reads
  "4.82 MB → 412 KB". If the copy isn't smaller, the original goes and only its size shows. Unticking shows the
  original's size and keeps the copy for ticking again in the same dialog.
- Upload sends the compressed copy without compressing it again; unticked, the original as it is.
- Picked, pasted and dropped files all go through this dialog, one at a time. Files after "Upload all" skip it and
  follow the setting: compressed when it is on (TL-MED-011). GIFs sent from the GIFs tab never show the dialog and
  follow the setting too (TL-STK-019).
- The dialog's `onFinished` passes both Element's metadata choice (`stripMetadata`) and the file to send: a promise
  of the copy or the original, or nothing when the dialog didn't offer compression, which leaves the file to the
  upload's own rule.
- "Upload all" is a footer text button (Telegram style) rather than Element's legacy button.

**Data and interop:** Nothing new on the wire: the uploaded file is a smaller JPEG or PNG (renamed for its type, such
as `Screenshot.png` to `Screenshot.jpg`) or a re-encoded GIF, sent as an ordinary image. Strings
`telement|upload|compress_images` ("Compress images"), `telement|upload|compressed_size` ("%(original)s →
%(compressed)s").

**Settings:** `Media.compress` (device, default true; set from the dialog only).

**Desktop reference:**

- [useUploadCompression.ts](../apps/web/src/telement/media/useUploadCompression.ts),
  [compressForSending.ts](../apps/web/src/telement/media/compressForSending.ts) (`canCompress`, `compressedCopy`,
  `STILL_TYPES`), [UploadConfirmDialog.tsx](../apps/web/src/components/views/dialogs/UploadConfirmDialog.tsx)
  (`setCompressedSize`), [ContentMessages.ts](../apps/web/src/ContentMessages.ts),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`Media.compress`)
- [TELEMENT.md, Media helper](../TELEMENT.md#media-helper) ("Compress images"); [Behavior
  changes](../TELEMENT.md#behavior-changes) ("Compressed pictures and GIFs"); decision log 2026-12-07
- Tests: [UploadConfirmDialog.test.tsx](../apps/web/src/components/views/dialogs/UploadConfirmDialog.test.tsx)
  ("Compress images": "shows the original size while the helper compresses, then what the upload will weigh",
  "uploads the compressed copy without compressing it again", "remembers unticking for the next uploads…", "isn't
  offered for a video", "isn't offered in a browser…");
  [compressForSending.test.ts](../apps/web/src/telement/media/compressForSending.test.ts); Playwright
  [image-upload.spec.ts](../apps/web/playwright/e2e/file-upload/image-upload.spec.ts)

**Mobile notes:**

- Telegram's mobile apps let the user send a picture compressed or as a file (not in the research; check where
  current builds offer it). A port can offer the same choice on its send sheet, backed by the same `Media.compress`
  device setting, with the size line.
- Compress natively with TL-MED-011's rules (ImageIO on iOS, `ImageDecoder`/`Bitmap` on Android) or a shared Rust crate.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-016 Text field and Send button

**What:** The text field grows with Telegram's even spacing and fades long text at its edges, and Send is a bare
accent paper plane. Split from TL-CMP-001.

**Behavior:**

- Plain composer (the default): 15px text on a fixed 18px line, 16px of space above and below whatever the line count,
  so one line is 50px and the text keeps its distance from the top border as it grows. Element's 55px minimum and 3px
  padding are gone.
- Its text grows to 140px (Element's `max-height`, on the text box without its padding, so the field is then 172px
  with the 16px above and below), then scrolls; scrolled text fades out over the 16px at the top and bottom, and the
  caret is kept out of the fade (`scroll-padding-block`).
- The field is 8px from the paperclip and 8px from the buttons on its right (TL-CMP-001).
- Rich text lab's field: a pill as tall as the buttons (36px) around one line (1px border, 6px 12px padding, 22px
  lines), keeping its 18px corners as it grows. In the lab the row has 8px above and below the field.
- Drafts: the text left in a composer is Element's saved draft, which the chat list shows (TL-LST-008).
- Send shows only while there is something to send (TL-CMP-001). It is the paper-plane glyph in the accent with no fill
  of its own, on the other composer buttons' round gray hover fill, mirrored in right-to-left text. Its label and
  tooltip are "Send message", or "Send voice message" while a voice recording is under review. Element's filled send
  disc is gone.
- Enter sends and Shift+Enter starts a new line, or Ctrl+Enter (Cmd+Enter on macOS) sends when Element's setting asks
  for it (TL-CMP-018).

**Data and interop:** None (local presentation only).

**Settings:** Element's "Use Ctrl + Enter to send a message" (`MessageComposerInput.ctrlEnterToSend`, account, default
false), moved from Preferences › Composer to Preferences › Keyboard shortcuts.

**Desktop reference:**

- [_SendMessageComposer.pcss](../apps/web/res/css/views/rooms/_SendMessageComposer.pcss),
  [_MessageComposer.pcss](../apps/web/res/css/views/rooms/_MessageComposer.pcss) (`.mx_MessageComposer_sendMessage`),
  [_SendWysiwygComposer.pcss](../apps/web/res/css/views/rooms/wysiwyg_composer/_SendWysiwygComposer.pcss),
  [MessageComposer.tsx](../apps/web/src/components/views/rooms/MessageComposer.tsx) (`SendButton`),
  [_common.pcss](../apps/web/res/css/_common.pcss) (`$MessageComposer-oneLineHeight-plain`),
  [PreferencesUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/PreferencesUserSettingsTab.tsx)
  (`KEYBINDINGS_SETTINGS`)
- [TELEMENT.md, One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer)
  ("Layout")
- Tests: [ComposerField.test.browser.ts](../apps/web/src/telement/composer/ComposerField.test.browser.ts) ("plain":
  "centers %s with 16px above and below"; "rich-text": "is a pill as tall as the composer's buttons…", "keeps the
  one-line pill's corners…");
  [TelegramComposer.test.browser.ts](../apps/web/src/telement/composer/TelegramComposer.test.browser.ts) ("spaces the
  %s field 8px from the buttons on both sides, %s");
  [MessageComposer.test.browser.ts](../apps/web/src/components/views/rooms/MessageComposer.test.browser.ts) ("draws
  Send as a bare paper plane in the accent, with no fill", "keeps the plane in the accent on the other buttons' hover
  background"); Playwright [CIDER.spec.ts](../apps/web/playwright/e2e/composer/CIDER.spec.ts) ("sends a message
  when you click send or press Enter", "only sends when you press Control+Enter")

**Mobile notes:**

- On touch, the return key inserts a new line and Send sends, as in Telegram's mobile apps; with a hardware keyboard,
  Enter sends and Shift+Enter breaks the line, following the same setting.
- Keep the 16px fades with a gradient mask (`CAGradientLayer` mask on iOS, a `drawWithContent` gradient on Android);
  choose a maximum height that suits the screen (Telegram grows the field a few lines before scrolling).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-017 Formatting: rich text lab and the format bar

**What:** Formatting keeps Element's tools, restyled: the plain composer's markdown and its format bar on a selection,
and Element's rich text composer lab with its formatting row.

**Behavior:**

- Plain composer (default): Element's markdown (`MessageComposerInput.useMarkdown`, on by default) and the floating
  format bar that appears over selected text are unchanged in behavior. The bar is a pill (control radius) and its
  buttons stay round on hover and keyboard focus, so the focus ring stays inside it.
- Rich text lab (`feature_wysiwyg_composer`, off by default, Element's):
    - its "Show formatting" / "Hide formatting" button (24px text-formatting glyph on a 36px target, as that glyph fills
      less of its box) sits before the emoji button;
    - its row of formatting buttons starts in line with the field's start edge (in both text directions) and wraps
      instead of overflowing, so the composer's own buttons stay in view in narrow rooms; the field may get narrower
      than the row;
    - active and hovered formatting buttons are 28px circles;
    - a quote in the field uses the timeline's quote line (2px pill), its text 12px in;
    - a code block looks as it will once sent: 4px corners, a gray fill, the text 12px inside its edge;
    - the link dialog's "Remove" is a red footer text button at the footer's start, before Cancel and Save (Telement's
      dialog footer);
    - its lock icon and built-in emoji button are deleted (TL-CMP-001).
- Formatting shortcuts are Element's: Ctrl/Cmd+B bold, Ctrl/Cmd+I italics, Ctrl/Cmd+Shift+> quote, Ctrl/Cmd+E code,
  Ctrl/Cmd+Shift+L link; their names in Settings › Keyboard are in sentence case ("Toggle bold").

**Data and interop:** None new: messages carry Element's `body` with markdown or `format: org.matrix.custom.html` and
`formatted_body`. Strings Element's `composer|mode_rich_text` ("Show formatting"), `composer|mode_plain` ("Hide
formatting").

**Settings:** Element's `MessageComposerInput.useMarkdown` (account, default true) and
`MessageComposerInput.surroundWith` in Settings › Preferences › Composer; Element's lab `feature_wysiwyg_composer`
(off by default).

**Desktop reference:**

- [TelegramComposerActions.tsx](../apps/web/src/telement/composer/TelegramComposerActions.tsx),
  [SendWysiwygComposer.tsx](../apps/web/src/components/views/rooms/wysiwyg_composer/SendWysiwygComposer.tsx),
  [Editor.tsx](../apps/web/src/components/views/rooms/wysiwyg_composer/components/Editor.tsx),
  [LinkModal.tsx](../apps/web/src/components/views/rooms/wysiwyg_composer/components/LinkModal.tsx),
  [_FormattingButtons.pcss](../apps/web/res/css/views/rooms/wysiwyg_composer/components/_FormattingButtons.pcss),
  [_Editor.pcss](../apps/web/res/css/views/rooms/wysiwyg_composer/components/_Editor.pcss),
  [_MessageComposerFormatBar.pcss](../apps/web/res/css/views/rooms/_MessageComposerFormatBar.pcss),
  [_TelegramComposer.pcss](../apps/web/res/css/telement/_TelegramComposer.pcss) (`.mx_FormattingButton`)
- [TELEMENT.md, One drawer](../TELEMENT.md#one-emoji--stickers--gif-drawer-and-the-composer)
  ("Deleted, to stay deleted")
- Tests: [FormattingButtons.test.browser.ts](../apps/web/src/components/views/rooms/wysiwyg_composer/components/FormattingButtons.test.browser.ts)
  ("draws the active and the hovered formatting buttons as 28px circles", "keeps the buttons beside the composer in a
  narrow room, its formatting buttons wrapping inside it");
  [ComposerField.test.browser.ts](../apps/web/src/telement/composer/ComposerField.test.browser.ts) ("sets a quote's
  line where the text starts…", "draws a code block as it looks once sent…");
  [MessageComposerFormatBar.test.browser.ts](../apps/web/src/components/views/rooms/MessageComposerFormatBar.test.browser.ts);
  [TelegramComposerLayout.test.tsx](../apps/web/src/telement/composer/TelegramComposerLayout.test.tsx) ("keeps
  Element's formatting button when the rich-text composer lab is on"); Playwright
  [RTE.spec.ts](../apps/web/playwright/e2e/composer/RTE.spec.ts) ("renders in narrow viewports", `@screenshot`)

**Mobile notes:**

- On touch, formatting lives in the system text-selection menu (bold, italic, and so on) or a toolbar above the
  keyboard; keep markdown in plain text so messages read the same on every client.
- Element X builds on the Matrix rich text editor library, the one behind Element Web's lab (not in the research;
  check its current state before reusing it).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-CMP-018 Composer keys and their order

**What:** Which key goes where while typing, with recording, the autocomplete and sticker suggestions all wanting
Escape, Enter and the arrows. Added to collect the composer's keys in one place.

**Behavior:**

- The order in which a key is offered, first to last:
    - First, a running recording (anywhere in the window, captured before other handlers): Escape cancels; Enter sends
      a locked or stopped recording. Not while the discard question is open.
    - Then Element's autocomplete, while it is open: its own arrows, Tab, Enter and Escape.
    - Then sticker suggestions, while they show and the focus is in the text field: arrows, Enter and Escape as in
      TL-CMP-014 (unmodified keys only, not during an input method composition).
    - Then the composer: Enter sends (Ctrl/Cmd+Enter with the setting on; Shift+Enter is a new line). Escape cancels
      the reply; with no reply it goes on to the room's own Escape (TL-TML-027). Up with the caret at the start edits
      the last own message, skipping polls (TL-TML-030). Ctrl/Cmd+Up and Down choose the reply target (TL-CMP-005).
      Ctrl+Alt+Up and Down (Ctrl+Option on macOS, not Cmd) step through the send history (Element's). Tab in an empty
      composer moves the focus on (TL-CMP-006).
    - Last, the room or thread: Ctrl+Alt+V (Cmd+Option+V) switches the record mode (TL-CMP-010).
- Removed: Element's Ctrl/Cmd+; sticker picker shortcut and its "Send a sticker" row.
- Settings › Keyboard, Composer category, gains "Reply to the previous message" and "Reply to the next message" after
  "Cancel replying to a message"; the Room category gains "Switch between voice and video messages" after "Upload a
  file". Preferences › Keyboard shortcuts holds "Use Ctrl + Enter to send a message" ("Command + Enter" on macOS).
- Element's Ctrl/Cmd+Shift+U "Upload a file" is still listed under Room, but it does nothing: the room and the thread
  dispatch an `upload_file` action that nothing handles, in Telement and in upstream `v1.12.37-rc.1` alike (an
  Element bug). There is no behavior for a port to match; whether to drop the row or make it open "File" is the
  owner's call.

**Data and interop:** None (local presentation only). Key binding IDs as in TL-FND-049.

**Settings:** `MessageComposerInput.ctrlEnterToSend` (account, default false).

**Desktop reference:**

- [ComposerRecorder.tsx](../apps/web/src/telement/composer/ComposerRecorder.tsx) (window capture),
  [MessageComposer.tsx](../apps/web/src/components/views/rooms/MessageComposer.tsx) (`onKeyDownCapture`),
  [SendMessageComposer.tsx](../apps/web/src/components/views/rooms/SendMessageComposer.tsx) (`onKeyDown`),
  [BasicMessageComposer.tsx](../apps/web/src/components/views/rooms/BasicMessageComposer.tsx),
  [KeyboardShortcuts.ts](../apps/web/src/accessibility/KeyboardShortcuts.ts) (`CATEGORIES`, `KEYBOARD_SHORTCUTS`),
  [KeyBindingsDefaults.ts](../apps/web/src/KeyBindingsDefaults.ts),
  [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx) and
  [ThreadView.tsx](../apps/web/src/components/structures/ThreadView.tsx) (`KeyBindingAction.UploadFile`, unhandled
  `upload_file`)
- [TELEMENT.md, Behavior changes](../TELEMENT.md#behavior-changes) ("Keyboard", "Replying"); [Video
  messages](../TELEMENT.md#video-messages-round-video-notes) ("The record button")
- Tests: [ComposerRecorder.test.tsx](../apps/web/src/telement/composer/ComposerRecorder.test.tsx) ("hands Escape and
  Enter to the recording, wherever the focus is");
  [MessageComposer.test.tsx](../apps/web/src/components/views/rooms/MessageComposer.test.tsx) ("leaves Enter to the
  composer while no sticker is picked, and hides the suggestions on Escape");
  [KeyboardShortcutUtils.test.ts](../apps/web/src/accessibility/KeyboardShortcutUtils.test.ts) ("binds nothing else to
  Ctrl or Cmd with Up or Down…");
  [BasicMessageComposer.test.tsx](../apps/web/src/components/views/rooms/BasicMessageComposer.test.tsx)

**Mobile notes:**

- With hardware keyboards (iPad, Android tablets and Chromebooks), keep the same order; register the shortcuts so
  the system's shortcut overlay lists them (`UIKeyCommand` discoverability titles, Android `KeyboardShortcutGroup`).
- On touch, the Android back gesture takes Escape's place in the same order (recording, suggestions, reply); iOS has
  no equivalent, so each of those has its visible control.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
