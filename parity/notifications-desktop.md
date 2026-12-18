# Notifications, sounds, unread counts and desktop integration

This area covers how Telement tells the user about new messages outside the open chat (system notifications, their
sound, the unread count on the app icon) and everything the desktop app adds around the web app: the tray and window
title, the Edit menu's Search All Chats, deep links through its URL scheme, signed self-updates from Forgejo and the
release pipeline behind them, packaging, the native media helper and the bridges the web app calls through, the user
config override and the local log. Telement changes little in the notification pipeline itself, which stays Element's
(push rules evaluated on the client in `Notifier.ts`, shown through `BasePlatform`). A port must keep that pipeline's
behavior, because Telement's Off, Silent and On columns, the muted chats' gray counter and the per-chat Notifications
submenu are all built on Element's push rules. The main Telegram references are Telegram for macOS's notification
settings (Badge Counter with Include Muted Chats and Count Unread Messages, Bounce Dock Icon, Notification Tone,
Message Preview), its Edit › Find, and the push texts of Telegram for iOS and Android ("sent you a video message",
"sent you a 😀 sticker"). Related entries elsewhere: the muted chats' gray counter (TL-LST-012), badge looks
(TL-LST-013), the Notifications submenu (TL-LST-014), the chat list's connection status (TL-LST-015), the
Notifications tab and its exceptions (TL-SET-011, TL-SET-012), the desktop app's Preferences toggles (TL-SET-019),
Help & about (TL-SET-022), app identity and versions (TL-FND-004, TL-FND-012), OAuth and the URL scheme (TL-SEC-001,
TL-SEC-002), the Telegram import session (TL-TGM-002), the system media controls (TL-MED-024) and the removed bug
reports (TL-FND-017). Most entries from TL-NTF-003 on are Desktop-only: on phones the app stores, the system and the
SDK do these jobs, and each entry's mobile notes say what takes its place.

### TL-NTF-001 Notifications for Telement content

**What:** While Telement runs, each new message that the user's push rules say to notify about shows as a system
notification titled with the sender and the chat. A round video note reads "Video message" rather than its file name.

**Behavior:**

- Pipeline (Element's, kept): Desktop and the browser build evaluate the user's push rules on the client for each live
  event (`Notifier.ts`); Telement Desktop has no push. An event notifies when its push actions include `notify`.
- Never notified:
    - the user's own events, and anything before the first sync has finished;
    - events of the thread list timelines, and the notification timeline set's second copy of a highlight;
    - an event in the room, and thread, the user is viewing, when the user was active recently and no dialog is open.
- Encrypted events wait for decryption, at most 20 at a time (the oldest is dropped); one that fails to decrypt
  doesn't notify. An invite notifies once, after the sync response that carried it has been applied
  (`.m.rule.invite_for_me`).
- Shown only when the platform supports notifications and may send them, desktop notifications are on for this device
  (`notificationsEnabled`) and this device isn't silenced (`is_silenced`, set by its own "Enable notifications for this
  device" or from another session, see Data).
- Title: the room's name when the room is named after the sender (as one-to-one chats are), when the event has no
  sender, or for member events (an invite, or a knock with the ask-to-join lab, whose body is Element's sentence for
  it); else `<sender> (<room>)`, such as "Alice (Design)".
- Body: with a non-empty `formatted_body`, its text content with each `data-mx-spoiler` element replaced by
  "[Spoiler]"; otherwise the plain `body`. The reply fallback is stripped. Element's special cases are kept:
    - a verification request: "`<name>` is requesting verification";
    - a location: "`<sender>` has shared their location";
    - an audio file or voice message: Element's event text, "`<sender>`: `<body>`";
    - an event without a body: Element's sentence for it, such as "`<sender>` sent a sticker.".
- Everything else shows its body as it is: an image or file its file name, an emote its text without the sender, a
  sticker its `body` (the pack image's body, else its shortcode, TL-DAT-007).
- Telement's change: a round video note (`m.video` with `org.interferolog.circle` or `m.circle` true) reads "Video
  message" (`telement|video_note|preview`) instead of its body "Video message.mp4". A video whose flag is false keeps
  its body. The room list, thread summaries and the pinned banner say "Video message" too.
- Not changed, though the room list changed them (TL-LST-006): a sticker's notification shows its body where the room
  list shows "`<first emoji>` Sticker", and a verification request's shows "`<name>` is requesting verification" where
  the room list shows "Verification request". Telegram's push texts name the sticker's emoji ("sent you a 😀 sticker").
  Whether notifications should follow the room list's wording is an open question for the owner; until it is decided,
  a port matches Desktop, and should build both texts with one function so they change together.
- "Show message in desktop notification" (`notificationBodyEnabled`) off: the body is empty and only the title shows.
  Telement disables that toggle while desktop notifications are off and keeps its value; upstream let it change.
- Icon: the sender's avatar, cropped to 40×40, unless low bandwidth mode is on.
- The system notification is created silent (`silent: true`); Telement plays its own sound (TL-NTF-014).
- Linux: `<` and `>` in the body are escaped, as notification daemons read markup.
- Click: opens the room (with the event's ID when the event is in a thread) and brings the window forward: Desktop
  restores it when minimized, else shows and focuses it. Upstream's `metricsTrigger: "Notification"` analytics field is
  gone (TL-FND-015).
- Closing: when a read receipt leaves a room with no unread notifications, all of its notifications close; a
  notification closes when its event is redacted.
- Windows and Linux flash the window frame on an audible notification while the window is unfocused (TL-NTF-014).
- Asking for permission (in practice the browser build only): Element's toast, titled "Notifications" with "Enable
  desktop notifications", shows after the first sync (not within 24 hours of registering), and as "Don't miss a reply"
  when the user sends a message in a chat with others (joined plus invited members above 1). It shows only while
  desktop notifications are off, the account's master push rule allows notifications and the prompt wasn't answered;
  answering sets `notifications_hidden` in local storage, and Enable also writes `is_silenced: false` for this device.
  A browser that denies permission gets "Telement does not have permission to send you notifications - please check
  your browser settings". Electron grants permission without asking, so Desktop has desktop notifications on from the
  start (see Settings) and never shows the toast.
- Windows attributes the notifications to the App User Model ID `dev.hloth.telement`, the variant's app ID, which must
  match the installer's for the app's name and icon to show on them.
- Incoming calls keep Element's ringing toast and sounds.

**Data and interop:**

- Reads the user's push rules (`m.push_rules` global account data) and the server's unread counts; the only thing it
  writes is the per-device silence below.
- Per-device silence (MSC3890): account data `m.local_notification_settings.<device_id>` with
  `{ "is_silenced": false }`. A session without it writes it after its first sync from the server (not from cache),
  with `true` only if all three device toggles (`notificationsEnabled`, `notificationBodyEnabled`,
  `audioNotificationsEnabled`) are off. "Enable notifications for this device" writes it for this session, and other
  sessions' device managers toggle it to silence a session that has no pusher.
- Round video note detection (MSC4546, TL-DAT-009): `{"msgtype": "m.video", "body": "Video message.mp4", "url":
  "mxc://…", "org.interferolog.circle": true}` shows "Video message"; `"m.circle": true` counts too.
- Local storage `notifications_hidden` (`"true"` once the permission toast was answered).
- Notification text is local: other clients aren't affected.

**Settings:** In Settings › Notifications (TL-SET-011), all device-level: `deviceNotificationsEnabled` "Enable
notifications for this device" (default true; writes `is_silenced`), and, shown only while it is on,
`notificationsEnabled` "Enable desktop notifications for this device", `notificationBodyEnabled` "Show message in
desktop notification" (default true, indented under it and disabled while it is off) and `audioNotificationsEnabled`
"Enable audible notifications for this device" (default true). Until the user sets it, `notificationsEnabled` follows
the account: on unless the master push rule (`.m.rule.master`) turns all notifications off, wherever the platform may
notify (always in Desktop; in a browser once permission is granted, else off). `notificationBodyEnabled` also reads
false where the platform can't notify.

**Desktop reference:**

- Code: [Notifier.ts](../apps/web/src/Notifier.ts) (`getNotificationBodyWithoutSpoilers`, `displayPopupNotification`,
  `evaluateEvent`), [BasePlatform.ts](../apps/web/src/BasePlatform.ts) (`displayNotification`),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`displayNotification`),
  [isVideoNote.ts](../apps/web/src/telement/video-notes/isVideoNote.ts),
  [NotificationControllers.ts](../apps/web/src/settings/controllers/NotificationControllers.ts),
  [notifications.ts](../apps/web/src/utils/notifications.ts) (`localNotificationsAreSilenced`,
  `createLocalNotificationSettingsIfNeeded`),
  [DesktopNotificationsToast.ts](../apps/web/src/toasts/DesktopNotificationsToast.ts),
  [Notifications.tsx](../apps/web/src/components/views/settings/Notifications.tsx) (`renderTopSection`),
  [ipc.ts](../apps/desktop/src/ipc.ts) (`focusWindow`)
- TELEMENT.md: [Video messages](../TELEMENT.md#video-messages-round-video-notes); decision log 2026-12-02 ("Telement
  says 'Video message'").
- Tests: `Notifier.test.ts` "round video notes" ("names a note a video message, under its sender and room", "names a
  note a video message under the name of a chat named after its sender", "keeps the file name of a video with the flag
  false"); `Notifications.test.tsx` ("disables Show message in desktop notification, indented under desktop
  notifications, while they are off", "lets Show message in desktop notification change while desktop notifications
  are on"); `ElectronPlatform.test.ts` "notifications".

**Mobile notes:**

- On phones, notifications arrive by push while the app is in the background or not running (TL-NTF-016). In the
  foreground, follow Desktop's rules: nothing for the chat on screen, the usual notification for other chats.
- Build the text where the push lands: the iOS Notification Service Extension and the Android push receiver, with the
  SDK's notification client giving the decrypted event. Apply the same title and body rules there, including the
  circle flag: ruma reads only `org.interferolog.circle`, so also read `m.circle` from the raw JSON (research §2).
- iOS: `UNMutableNotificationContent` with `threadIdentifier` set to the room ID so each chat's notifications group,
  and a communication notification (donate an `INSendMessageIntent` in the extension) to show the sender's avatar as
  Desktop's icon does. Android: `NotificationCompat.MessagingStyle` with a `Person` per sender (avatar as its icon),
  one notification per room, a group summary, and conversation shortcuts so chats show in the conversations section.
- "Show message" off: keep only the title, as Desktop does. Lock-screen privacy comes on top: iOS
  `hiddenPreviewsBodyPlaceholder`, Android `VISIBILITY_PRIVATE` with a public version.
- Permission: Android 13+ needs the `POST_NOTIFICATIONS` runtime permission and iOS `requestAuthorization` with
  `.alert`, `.sound` and `.badge`. Ask once after sign-in, when the browser build shows its toast (Desktop needs no
  permission), and again in context after the first message sent in a chat with others if it was dismissed.
- Tapping a notification opens the room (and the thread for a thread event), routed like a deep link (TL-NTF-015).
  Remove a room's delivered notifications when it is read on any device (iOS `removeDeliveredNotifications`, Android
  `NotificationManagerCompat.cancel`), and a notification whose event is redacted.
- Element X already has push and a notification extension (research §1.2); a port built on it changes the body text
  for the cases above. The research didn't survey Element X's notification wording.
- Telegram for iOS and Android: "sent you a video message", "sent you a 😀 sticker", plus switches Telement lacks
  (Names on lock-screen, In-App Preview, In-App Sounds, In-App Vibrate on iOS).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-NTF-002 App badge, tray and window title

**What:** The Dock or taskbar icon, the tray icon and the window title show how many chats are unread, from Element's
notification counts. Muted chats and sticker pack rooms never add to it.

**Behavior:**

- The number is the count of chats, not messages: visible rooms whose notification state has a count or symbol at the
  Notification level or above (`SummarizedNotificationState.numUnreadStates`). That is rooms with unread notifications
  or mentions, pending invites and rooms with unsent messages (and, with the ask-to-join lab, denied knocks).
- Left out:
    - rooms that aren't chats: spaces, local rooms and Telement's sticker pack rooms (room types `m.image_pack` and
      `com.beeper.image_pack`, `isRoomVisible`), which upstream counted;
    - low priority rooms with only activity;
    - muted rooms: the mute push rule gives them no notification count, and Telement's gray counter (TL-LST-012) is
      counted in the room list only, so it never reaches the app badge, the space badges or the Unread filter. A muted
      room still counts while it holds an unsent message or an invite;
    - a room marked as unread with no count.
- The summary is recomputed with each sync and at most every 100 ms after a room's state changes. Signing out, or a
  client that can't run, sets it to 0.
- macOS: the Dock badge (`app.badgeCount`), hidden at 0. Linux: `app.badgeCount`, where the launcher supports it.
  Windows: the taskbar overlay icon, a 16×16 red (`#d00`) circle with the count in white bold sans-serif, "99+" above
  99, described as "You have N unread notification(s)."; no overlay at 0.
- Sync failing: the Windows overlay shows the count, or "×" without one, on `#f00`, described as "Error". macOS and
  Linux show only the count. `BasePlatform.updateFavicon` also asks the favicon for that error badge but draws the
  normal one straight after (an upstream bug), so the favicon, and the tray icon made from it, never show the error.
- A count of 0 stops the window frame flashing (TL-NTF-014).
- Window title: `<brand> <status> | <room name>` with a chat open, else `<brand> <status>`. The status is
  `[Offline] ` while sync fails, then `[N]` for N unread chats, or `*` when there is only activity, as in
  `Telement [3] | Design`.
- Tray (Windows and Linux; macOS has none), shown while "Show tray icon and minimise window to it on close" is on:
    - Tooltip: the brand at first, then the window title.
    - Icon: the app icon, replaced by the page's favicon with its unread badge whenever the page draws one; Windows
      converts it to `.ico`, and Linux also uses it as the window icon.
    - Click: hides the window when it is visible and focused, else restores, shows and focuses it.
    - Menu: "Show/Hide", a separator, "Quit".
- Closing the window: macOS hides the app, as ⌘H does; Windows and Linux hide the window to the tray while the tray
  icon is on, and quit otherwise.
- Browser build: the favicon badge and the page title, as above; an installed PWA sets the same number with
  `navigator.setAppBadge` instead of the favicon badge, where the browser has it (`PWAPlatform`).
- Telement didn't restyle the overlay or favicon badge: it stays Element's red, while Telement's own counters use the
  accent (TL-LST-013). The macOS Dock badge is the system's red, as Telegram's is.

**Data and interop:** Derived from the server's unread counts (`unread_notifications` and
`unread_thread_notifications` in sync), the user's `m.push_rules`, invites, local unsent messages, and the room type in
`m.room.create` (`m.image_pack`, `com.beeper.image_pack`). Nothing is written.

**Settings:** `Electron.showTrayIcon` (platform level, default true, Windows and Linux only; Desktop stores it as
`minimizeToTray`, default true) in Settings › Preferences › Start-up and window behaviour (TL-SET-019). There is no
setting for the badge.

**Desktop reference:**

- Code: [MatrixChat.tsx](../apps/web/src/components/structures/MatrixChat.tsx) (`onUpdateStatusIndicator`,
  `setPageSubtitle`),
  [RoomNotificationStateStore.ts](../apps/web/src/stores/notifications/RoomNotificationStateStore.ts),
  [SummarizedNotificationState.ts](../apps/web/src/stores/notifications/SummarizedNotificationState.ts),
  [RoomNotifs.ts](../apps/web/src/RoomNotifs.ts) (`determineUnreadState`),
  [isRoomVisible.ts](../apps/web/src/stores/room-list-v3/isRoomVisible.ts),
  [countUnreadMessages.ts](../apps/web/src/telement/room-list/countUnreadMessages.ts),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`setNotificationCount`,
  `setErrorStatus`), [BasePlatform.ts](../apps/web/src/BasePlatform.ts) (`updateFavicon`),
  [PWAPlatform.ts](../apps/web/src/vector/platform/PWAPlatform.ts), [favicon.ts](../apps/web/src/favicon.ts)
  (`BadgeOverlayRenderer`),
  [badge.ts](../apps/desktop/src/badge.ts), [tray.ts](../apps/desktop/src/tray.ts),
  [window-close.ts](../apps/desktop/src/window-close.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Muted chats, Stickers (pack rooms aren't chats);
  decision log 2026-11-12.
- Tests: `RoomNotificationStateStore.test.ts` ("Leaves a low priority room out of the global state while it only has
  activity", "Counts a low priority room once it actually notifies", "Reports the client as still offline when a room
  state updates during an outage"); `isRoomVisible.test.ts` ("should return false for a room of type %s" for both pack
  room types); `ElectronPlatform.test.ts` "Notification overlay badges" ("should send a badge with a notification
  count", "should show an error badge when the application errors", "should restore after error is resolved");
  `favicon.test.ts`; `tray.test.ts`; `window-close.test.ts`.

**Mobile notes:**

- iOS: set the app icon badge to the same number, from the Notification Service Extension (`content.badge`) or with
  `UNUserNotificationCenter.setBadgeCount(_:)` (iOS 16+) once the app has synced; it needs the `.badge` authorization.
  The push's `counts.unread` is close: Synapse by default (`push.group_unread_count_by_room: true`) counts rooms with
  unread notifications plus invites, which leaves muted rooms out as Telement does, but it can't know about unsent
  messages. Recompute from the SDK's rooms after a sync.
- Leaving pack rooms out needs the room type, which matrix-sdk-ffi's `RoomInfo` doesn't expose for joined rooms
  (research §2); pack rooms rarely notify, so the push count is a fair stand-in until the SDK can tell.
- Android has no API for a launcher number: launchers show a dot, and some a number, from the active notifications
  (`NotificationCompat.Builder.setNumber`, `setBadgeIconType`). Keep one notification per unread room so the dot
  matches, and post none for muted rooms (the push rules already stop them).
- The tray, the window title and close-to-tray have no phone counterpart. On iPad with several windows, a scene title
  could carry the room name (P2).
- Telegram for macOS, iOS and Android each have a Badge Counter section: Include Muted Chats and Count Unread Messages
  ("Switch off to show the number of unread chats instead of messages."), plus Include Channels and Include Public
  Groups on iOS, and Enabled, Include Groups and Include Channels on macOS, which also has Bounce Dock Icon. Telement
  has none of these: it always counts chats, never muted ones, as Telegram does with both main switches off. Adding
  them would be a new feature on every platform.
- The research didn't survey how Element X sets its badge.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-NTF-003 Edit › Search All Chats menu item

**What:** Desktop's Edit menu has "Search All Chats" on ⇧⌘F (Ctrl+Shift+F on Windows and Linux), like Telegram's
Edit › Find, which opens the chat list's search.

**Behavior:**

- The Edit menu ends with Select All, a separator, then "Search All Chats" (`telement|menu|search_all_chats`) with the
  accelerator `CmdOrCtrl+Shift+F`.
- The menu takes the key before the page sees it, so choosing the item or pressing the key sends `search_all_chats`
  to the window, and the web app focuses the chat list's search field and opens its results
  (`Action.FocusChatListSearch`, TL-LST-020).
- In a browser there is no menu, and the web app handles the key itself (`KeyBinding.telementSearchAllChats`,
  TL-FND-049). Ctrl/Cmd+F with no chat open does the same.
- Upstream's Edit menu had no search item.

**Data and interop:** IPC event channel `search_all_chats` (main process to window, allowed in the preload's channel
list). Desktop string `telement|menu|search_all_chats` "Search All Chats". No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [vectormenu.ts](../apps/desktop/src/vectormenu.ts), [preload.cts](../apps/desktop/src/preload.cts),
  [en_EN.json](../apps/desktop/src/i18n/strings/en_EN.json),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx),
  [LoggedInView.tsx](../apps/web/src/components/structures/LoggedInView.tsx),
  [ChatListSearchViewModel.ts](../apps/web/src/viewmodels/telement/room-list/ChatListSearchViewModel.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Chat list search (2026-12-12, S2 a).
- Tests: `vectormenu.test.ts` ("has Search All Chats in the Edit menu on ⇧⌘F, which asks the app to search all
  chats"); `ElectronPlatform.test.ts` ("searches all chats from the menu's Search All Chats").

**Mobile notes:**

- Phones: the search field atop the chat list is the entry point (Telegram's mobile apps reveal it by pulling the list
  down).
- Hardware keyboards: register ⇧⌘F on iPad (`UIKeyCommand` or SwiftUI `keyboardShortcut`) and Ctrl+Shift+F on Android
  (TL-FND-049).
- iPadOS 26's menu bar can carry the same item in an Edit menu (`UIMenuBuilder`, or SwiftUI `.commands`).

**Priority:** Desktop-only. Its phone counterparts belong to other entries: the search field atop the chat list
(TL-LST-019) and the shortcut on a hardware keyboard (TL-FND-049).

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-004 Signed self-updates from Forgejo releases

**What:** On macOS and Windows, Desktop finds new releases on Telement's Forgejo, downloads the one for its platform in
the background, and installs only a file signed with Telement's own minisign key.

**Behavior:**

- History: from 1.12.37-1 (2026-12-07) Desktop updates from Forgejo; earlier versions have no feed and are updated by
  hand once. Signature checks start with the version after 1.12.37-1 (decided 2026-12-12); 1.12.37-1 reads the legacy
  feeds (TL-NTF-005). Element's update feed (packages.element.io) is gone.
- Finding a release: a GET of `update_base_url`, Forgejo's latest release API (the newest release that is neither a
  draft nor a prerelease), with `accept: application/json`. 404 means no update; any other failure is an error
  ("Forgejo answered `<status>` for the latest release").
- A release counts when its tag is `telement-v<version>`, the version matches `^(\d+)\.(\d+)\.(\d+)-([1-9]\d*)$`, it
  isn't a draft or prerelease, and it is newer than the running version, or than the update already downloaded,
  comparing the four numbers in order. 1.12.37-10 is newer than 1.12.37-9; a bare 1.12.37 never counts.
- The file for this platform: `telement-v<version>-macos-arm64.zip`, `-macos-x86_64.zip` or
  `-windows-x86_64-setup.exe`; other platforms and architectures have none.
- Refusals, each an error shown in Help & about:
    - the file, or the `<file>.minisig` beside it, not listed: "The release `<version>` has no signed `<file>`";
    - a download that answers with an error: "Downloading `<url>` failed with `<status>`";
    - no media helper to check signatures: "Updates can't be checked without the media helper" (reported only once a
      newer release is found);
    - a download whose size differs from what Forgejo lists ("Downloaded X bytes of `<url>`, not Y");
    - a signature that fails (the helper's message, such as "failed: the update's signature is refused: …").
- Downloading: `<userData>/Updates` is removed and created again, the signature is downloaded, then the file.
- Checking: the media helper's `verify <file> <file.minisig> <public key> <name>` (120 s timeout) checks the minisign
  signature against the key built into the app (key ID 3CA35A5A2B6C2ACC) and that the signature's trusted comment has a
  tab-separated field `file:<name>`, so a file signed under another name, such as an older release's, fails.
  Electron's BoringSSL can't check minisign signatures, as it lacks BLAKE2b. A failing file and its signature are
  deleted.
- macOS: the verified zip is handed to Squirrel.Mac through a server on 127.0.0.1 (a random port) that serves only
  `/feed.json` (`{"currentRelease": v, "releases": [{"version": v, "updateTo": {"version", "name", "url",
  "pub_date"}}]}`) and `/update.zip`. Squirrel downloads it, checks that the new app is signed with the same Developer
  ID, and the server closes once Squirrel has it ready.
- Windows: only an installed copy updates, recognized by `Uninstall Telement.exe` beside the executable; the app from
  the portable zip doesn't, as the installer would add a second copy. Installing runs the downloaded NSIS installer
  detached with `--updated /S --force-run` and quits the app; the installer is per user, so nothing asks for admin
  rights, and it starts the new version.
- Linux: no updater. The deb comes from Forgejo's apt repository (TL-NTF-007) and updates with the system; the tar.gz
  doesn't update.
- Schedule: 30 s after start, then hourly, and at once on "Check for update" in Help & about. A check doesn't start
  while one runs. Once an update has downloaded, later polls don't check again; they show the downloaded update again.
- Help & about's "Check for update" shows only where the updater runs: macOS 12 and later, and an installed Windows
  copy, with `update_base_url` set and the app not started with `--no-update` (which turns the updater off).
- Old macOS (upstream rule): Darwin below 21 (macOS 11 or older) gets no updates and the toast "System unsupported" /
  "You are running an unsupported version of macOS. Please upgrade to receive Telement updates."; macOS 12, which is
  Darwin 21, keeps updating and gets the toast "System unsupported" / "You are running an unsupported version of
  macOS. Please upgrade to ensure Telement keeps working." at each start.
- Security model: Forgejo alone can't push an update, as a stolen account or token has no signing key. Tag signatures
  aren't used, as the builds aren't reproducible.
- Known gaps (TELEMENT.md): the signing updater's Windows path hasn't run on Windows yet; no published release has
  updated an installed app yet.

**Data and interop:**

- Feed: `https://git.hloth.dev/api/v1/repos/telement/telement-desktop/releases/latest`. Forgejo fields read:
  `tag_name`, `body`, `published_at`, `draft`, `prerelease`, and `assets[]` with `name`, `browser_download_url` and
  `size`.
- Release notes are the `body` above its first line of exactly `---` (where the PGP-signed checksums start), trimmed.
- Public key `RWTMKmwrWlqjPD4/IFkym2rXNdY5Nf0Q6xHQAIZTUMV86N0My59MNsHr` (`updateKey.ts`, the second line of
  `telement/release/minisign.pub`).
- No Matrix data.

**Settings:** Config `update_base_url` (Telement's embedded config; a user config can point it elsewhere for testing,
TL-NTF-011). `INITIAL_UPDATE_DELAY_MS` 30000 and `UPDATE_POLL_INTERVAL_MS` 3600000 in `updater.ts`.

**Desktop reference:**

- Code: [forgejoUpdater.ts](../apps/desktop/src/telement/forgejoUpdater.ts),
  [autoUpdater.ts](../apps/desktop/src/telement/autoUpdater.ts),
  [updateFeed.ts](../apps/desktop/src/telement/updateFeed.ts) (`updateFileName`),
  [updateKey.ts](../apps/desktop/src/telement/updateKey.ts), [updater.ts](../apps/desktop/src/updater.ts),
  [verify.rs](../apps/desktop/native/telement-media/src/verify.rs),
  [minisign.pub](../apps/desktop/telement/release/minisign.pub),
  [config.json](../apps/desktop/telement/release/config.json)
- TELEMENT.md: [Updates](../TELEMENT.md#updates), [Known gaps](../TELEMENT.md#known-gaps); decision log 2026-12-07,
  2026-12-12.
- Tests: `forgejoUpdater.test.ts` ("downloads a newer release's zip and signature, verifies them, then lets Squirrel
  take it from 127.0.0.1", "installs nothing that doesn't verify, and deletes it", "refuses a release without a
  signature for this platform's file", "refuses a file of another size than Forgejo lists", "finds nothing to update
  to in %s", "doesn't download a release it already has ready", "reports an error when the helper that checks
  signatures is missing", "runs the Windows installer silently, starting the app again, once the app quits", "ranks %s
  against %s", "reads the version from the tag and the notes above the signature", `isInstalledByNsis`);
  `autoUpdater.test.ts` ("is Electron's on Linux, where apt updates the app", "trusts the public key whose file the
  release script checks signatures against"); `updateFeed.test.ts` (`updateFileName`); `verify.rs`
  (`accepts_the_signed_file_under_its_name`, `refuses_a_changed_file`, `refuses_the_file_under_another_name`,
  `refuses_another_key`); `variant.test.ts` ("takes updates from Telement's releases, not Element's").

**Mobile notes:**

- The App Store and Google Play update the apps; nothing here carries over to store builds.
- A sideloaded Android channel (an APK attached to Forgejo releases) could reuse the latest-release API and install
  through `PackageInstaller`, with the `REQUEST_INSTALL_PACKAGES` permission. Android already refuses an update APK
  signed with another certificate, which gives what minisign gives Desktop, so the minisign check would be optional
  there.
- iOS can't update itself outside the App Store or TestFlight.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-005 Legacy update feeds

**What:** Installs of 1.12.37-1, which predate the signing updater, still find updates through per-platform feeds
attached to the latest release, so they update once to a version that checks signatures.

**Behavior:**

- Every release keeps attaching three feeds until nobody runs those versions:
    - `telement-macos-arm64.json` and `telement-macos-x86_64.json`, Squirrel.Mac's JSON:
      `{"currentRelease": "<version>", "releases": [{"version": "<version>", "updateTo": {"version", "name", "url",
      "pub_date", "notes"?}}]}`, with `url` pointing at that release's zip for the architecture;
    - `telement-windows-x86_64.yml`, electron-updater's YAML for the channel `telement-windows-x86_64`: `version`,
      `files` (one entry with `url`, `sha512` and `size`), `path`, `sha512` (the installer's SHA-512 in base64),
      `releaseDate`, `releaseName` and, with notes, `releaseNotes`.
- Old installs read them at `https://git.hloth.dev/valegram/telement/releases/download/latest/<feed>`, the
  repository's address before it moved to `telement/telement-desktop` (2026-12-18), which they reach only through a
  301 from git.hloth.dev's Caddy that keeps the path and query (the valegram organization is being deleted there). A
  feed's file URL is that release's own
  download (`…/releases/download/telement-v<version>/<file>`), which newer releases don't replace.
- Feeds are attached last, after the files and their signatures, so `latest` never names a file that isn't there yet.
- `release.ts --file-base <URL>` writes test feeds that point at a local server, only for the files present, and signs
  nothing.
- Tested 2026-12-11: 1.12.37-1 on macOS and on a clean Windows 11 updated to a local 1.12.37-2 through these feeds.

**Data and interop:** The feed files and URLs above; `WINDOWS_CHANNEL` `telement-windows-x86_64`. No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [updateFeed.ts](../apps/desktop/src/telement/updateFeed.ts) (`macFeedAsset`, `WINDOWS_FEED_ASSET`,
  `updateFeedUrl`), [release.ts](../apps/desktop/telement/release.ts) (`writeFeeds`, `macFeed`, `windowsFeed`)
- TELEMENT.md: [Updates](../TELEMENT.md#updates) (installs up to 1.12.37-1), [Known gaps](../TELEMENT.md#known-gaps).
- Tests: `release.test.ts` ("gives Squirrel.Mac the latest version and its zip, under its own version", "gives
  electron-updater the latest version and its installer, where the app looks for them", "writes a feed for each Mac
  architecture and one for Windows, with the installer's size and SHA-512", "points a test's feeds at the files under
  another URL, and writes feeds only for the files there"); `updateFeed.test.ts` (`updateFeedUrl`).

**Mobile notes:** Not applicable: store apps have no feeds.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-006 Update toast and release notes

**What:** Once an update has downloaded, a toast offers it, with the release's own notes behind "What's new?";
Element's changelog fetched from riot.im is gone.

**Behavior:**

- Toast "Update Telement", "New version of Telement is available" (toast priority 20). Its buttons:
    - "What's new?" when the release has notes: a dialog titled "What's new" (Telement's sentence case; upstream
      "What's New") showing the notes as preformatted text, with an Update button;
    - "Update" when there are no notes;
    - "Dismiss", which defers that version until 8:00 the next morning (local time). A newer version shows anyway.
- No toast while the user registered on this client within the last 24 hours.
- Update restarts into the new version (macOS through Squirrel.Mac, Windows through the installer, TL-NTF-004).
  Quitting on macOS also installs a downloaded update (Squirrel.Mac's behavior). On Windows the code runs the installer
  only from Update; TELEMENT.md says quitting installs it too, which the code doesn't show.
- With `--profile-dir`, Update starts the new app without command line options, in its default profile; quit and start
  it again instead.
- An update downloaded while nobody is signed in shows its toast at the next hourly check.
- Help & about's "Check for update" is an accent action row (TL-SET-022), disabled while busy. Clicking hides the toast
  and clears the deferral. Its status sits at the row's end: "Checking for an update…" or "Downloading update…" with a
  spinner, "No update available.", or "Error encountered (`<detail>`).". A ready update instead shows "New version
  available. Update now." under the row, "Update now." being a link that installs it, as a link can't sit inside the
  row's button.
- Browser build (upstream, kept): it fetches the deployment's `version` file at start and every 10 minutes; at start
  an out-of-date page reloads once with `?updated=<version>`, later a new version shows the same toast with "Update",
  which reloads the page. It has no release notes, so "What's new?" never shows there.
- Removed: `ChangelogDialog`, which fetched Element's commit log from riot.im for "What's new?" when the versions
  looked like Element's.

**Data and interop:** Local storage `mx_defer_update` = `["<version>", <time in ms>]`. Release notes come from the
Forgejo release text (TL-NTF-004). No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [UpdateToast.tsx](../apps/web/src/toasts/UpdateToast.tsx),
  [UpdateCheckButton.tsx](../apps/web/src/components/views/settings/UpdateCheckButton.tsx),
  [BasePlatform.ts](../apps/web/src/BasePlatform.ts) (`shouldShowUpdate`, `deferUpdate`, `startUpdateCheck`),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`onUpdateDownloaded`),
  [WebPlatform.ts](../apps/web/src/vector/platform/WebPlatform.ts) (`startUpdater`, `pollForUpdate`),
  [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json) (`update|release_notes_toast_title`); deleted
  `apps/web/src/components/views/dialogs/ChangelogDialog.tsx`
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Update banner; [Updates](../TELEMENT.md#updates).
- Tests: `ElectronPlatform.test.ts` "updates" and "versions"; Playwright `update/update.spec.ts` (upstream, the
  browser build's reload: "should navigate to ?updated=$VERSION if realises it is immediately out of date on load").

**Mobile notes:** The stores show their own update prompts and release notes. A port may show the release's notes
once after an update, but Desktop has no such screen.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-007 Release signing and publishing

**What:** Every release file is signed with Telement's offline minisign key and its checksums with the maintainer's PGP
key; publishing a release puts its deb in Telement's apt repository after checking that signature.

**Behavior:**

- The key (2026-12-12): a password-protected minisign key for Telement only, kept offline on the Mac that makes
  releases (default `~/.minisign/telement.key`), backed up beside the PGP key's backup, never in CI. Installed apps
  trust only their built-in public key, so a new key must ship in a release signed with the old one.
- Release files: `telement-v<version>-macos-arm64.dmg`, `-macos-arm64.zip`, `-macos-x86_64.zip`,
  `-windows-x86_64-setup.exe` (plus its `.blockmap` when electron-builder made one), `-windows-x86_64.zip`,
  `-linux-x86_64.deb` and `-linux-x86_64.tar.gz`.
- `node apps/desktop/telement/release.ts <directory> [--notes <file>] [--minisign-key <file>]`:
    - refuses when the web and desktop `package.json` versions differ, or the version lacks the release number;
    - names every missing file before it writes or signs anything;
    - writes the legacy feeds (TL-NTF-005);
    - signs all files with `minisign -S` (password asked once) and checks each with `minisign -V` against
      `telement/release/minisign.pub`;
    - prints what to attach (files, then signatures, then feeds last) and the `curl` that uploads the deb by hand.
- The release text carries the notes, a line `---`, then PGP-signed checksums.
- Publishing a release runs `.forgejo/workflows/apt.yml` (also runnable by hand for a tag) on a single-use Hetzner
  machine (`["debian", "4c8g", "hetzner"]`, 20 minute timeout). It builds nothing:
    - refuses a tag not matching `^telement-v[0-9]+\.[0-9]+\.[0-9]+-[1-9][0-9]*$`, and stops if any token or secret is
      reachable from the job's environment;
    - takes the PGP-signed block from the release text (`.forgejo/scripts/release-checksums.py`, refusing drafts and
      prereleases) and checks it against `.forgejo/release-signing-key.asc` for the signer
      036F7D224297D873A4FCE9DA299E9A450132A28C;
    - downloads the deb, checks its SHA-256 against the signed list, and that its package is `telement-desktop` at the
      release's version;
    - skips the upload when the repository already lists that version; else uploads it with `PACKAGES_TOKEN` (the
      `write:package` token of a bot user in the telement organization, given only to that step) and checks it is
      listed.
- Platform signing: macOS apps are signed with a Developer ID, notarized and stapled, and since 1.12.37 so is the DMG.
  Windows builds are unsigned, so SmartScreen warns.

**Data and interop:**

- Apt: `deb [signed-by=/etc/apt/keyrings/telement.asc] https://git.hloth.dev/api/packages/telement/debian stable
  main`, key `https://git.hloth.dev/api/packages/telement/debian/repository.key` (Forgejo signs the repository with a
  key it keeps for the organization), package `telement-desktop`. Upload endpoint
  `https://git.hloth.dev/api/packages/telement/debian/pool/stable/main/upload`. Releases after 1.12.37-1 go there
  (2026-12-18). Up to 1.12.37-1 they went to the valegram organization's repository,
  `https://git.hloth.dev/api/packages/valegram/debian`, which is being deleted with that organization (there were no
  apt users); an install with that source line needs the new key and source line.
- No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [release.ts](../apps/desktop/telement/release.ts), [apt.yml](../.forgejo/workflows/apt.yml),
  [release-checksums.py](../.forgejo/scripts/release-checksums.py),
  [release-signing-key.asc](../.forgejo/release-signing-key.asc)
- TELEMENT.md: [Updates](../TELEMENT.md#updates) › Releasing, The signing key; [Building](../TELEMENT.md#building) ›
  Signing, Notarization; [CI](../TELEMENT.md#ci); decision log 2026-12-12, 2026-12-18.
- Tests: `release.test.ts` ("takes %s", "refuses %s", "points at a file of the release itself, which a newer release
  doesn't replace", "prints the upload of the deb to the stable main component of the apt repository, without a token",
  "names every file the release lacks before it writes a feed or signs anything", `signFiles`).

**Mobile notes:**

- Store apps are signed by the stores' own schemes: Google Play App Signing with an upload key, and Apple distribution
  certificates. Keep those keys offline like the minisign key, and never in CI without a separate decision.
- A sideloaded APK, if offered, can go in the same release with its checksum in the signed list.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-008 Desktop packaging

**What:** `apps/desktop/telement/build.sh` builds Telement Desktop for macOS, Windows and Linux with its own identity,
licenses and native parts, shipping only what the current build needs.

**Behavior:**

- `build.sh` builds the web app (unless `--reuse-web`), copies the current build into `webapp`, writes its config
  (TL-FND-011), builds the media helper for every target, gets the Windows C runtime for `--win`, generates the
  third-party notices, deletes source maps, packs `webapp.asar`, then runs electron-builder with
  `VARIANT_PATH=telement/release/build.json` and `NX_SKIP_NX_CACHE=true`. Extra arguments go to electron-builder.
- Size: only the bundle that `index.html` loads (webpack never clears `apps/web/webapp`), only the translations
  `languages.json` names, only the installed Element Call widget's files, no source maps (deleted after the notices,
  which are found through them).
- Nothing tied to Element's apps (2026-12-17): no hidden files or folders of the web build, so no `.well-known` (whose
  `assetlinks.json` listed Element's Android apps) and no `.DS_Store`, and no `apple-app-site-association`, which web
  builds before then copied into `apps/web/webapp` and which stays there until the folder is cleared (TL-FND-007).
- Stylesheets and scripts are built in ASCII (the `asciiCss` PostCSS plugin and Terser's `ascii_only`), because nothing
  states the encoding of a file inside the `.asar`: a zero-width space once showed as "â€‹".
- Packing stops without the third-party notices or the media helper build.
- macOS: DMG (LZFSE, `ULFO`) and zip, signed with the first "Developer ID Application" identity (`CSC_NAME` picks one,
  `CSC_IDENTITY_AUTO_DISCOVERY=false` builds unsigned) and notarized when `APPLE_KEYCHAIN_PROFILE` and `APPLE_TEAM_ID`
  are set. A single-architecture app keeps only its own Seshat build. Camera and microphone prompts: "Telement uses the
  camera for video messages and calls." and "Telement uses the microphone for voice and video messages and calls.".
- Windows: built unsigned on a Mac (`--win nsis zip --x64 -c.npmRebuild=false`) with electron-builder's NSIS 3.12
  toolset (`1.2.1`). `vcruntime140.dll`, extracted from Microsoft's Visual C++ Redistributable (both pinned by
  SHA-256), ships next to `seshat-win32-x64`; without it a clean Windows starts without search in encrypted rooms. Apps
  built for another platform than the building system's lack `pkcs11js`, so they can't sign the user's identity with a
  smart card (Telement's config has no `x509` section).
- Linux: deb and tar.gz built in upstream's Debian container (`INDOCKER_VARIANT_PATH`). The deb:
    - depends on `libasound2t64 | libasound2` (otherwise apt picks OSS's emulation on Ubuntu 24.04 and the app doesn't
      start) and recommends nothing;
    - has the synopsis "Telegram-style Matrix client based on Element" and a longer description under it;
    - is versioned 1.12.37 with Debian revision 1 for release 1.12.37-1, so apt sorts it after 1.12.37;
    - puts the copyright notice at `/usr/share/doc/telement-desktop/copyright`.
- The tar.gz adds `install.txt`, `share/applications/telement-desktop.desktop`
  (`MimeType=x-scheme-handler/dev.hloth.telement;`, `StartupWMClass=telement-desktop`) and a 512px icon;
  `install.txt` explains adding it to the applications menu and the SUID sandbox fix on Ubuntu 24.04.
- Every package ships `LICENSE-AGPL-3.0`, `COPYRIGHT`, `THIRD-PARTY-NOTICES.txt` and `THIRD-PARTY-LICENSES`
  (TL-FND-013).
- Verified (TELEMENT.md Known gaps): the signed, notarized macOS arm64 app and the Linux deb and tar.gz (2026-11-17);
  the Windows installer ran only in the 2026-12-11 update test, and the zip has never run on Windows.

**Data and interop:** Environment variables `CSC_IDENTITY_AUTO_DISCOVERY`, `CSC_NAME`, `APPLE_KEYCHAIN_PROFILE`,
`APPLE_TEAM_ID`, `ED_SIGNTOOL_SUBJECT_NAME` and `ED_SIGNTOOL_THUMBPRINT` (unset, so Windows isn't signed),
`INDOCKER_VARIANT_PATH`, `TELEMENT_NATIVE_BIN_DIR`. Variant `build.json`: app ID `dev.hloth.telement`, name
`telement-desktop`, product name Telement, protocol `dev.hloth.telement` (TL-FND-004). No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [build.sh](../apps/desktop/telement/build.sh), [packaging.ts](../apps/desktop/telement/packaging.ts)
  (`configureTelementPackaging`), [webapp.ts](../apps/desktop/telement/webapp.ts),
  [windowsRuntime.ts](../apps/desktop/telement/windowsRuntime.ts),
  [electron-builder.ts](../apps/desktop/electron-builder.ts),
  [telement-desktop.desktop](../apps/desktop/telement/release/telement-desktop.desktop),
  [install.txt](../apps/desktop/telement/release/install.txt),
  [asciiCss.ts](../apps/web/src/telement/build/asciiCss.ts)
- TELEMENT.md: [Building](../TELEMENT.md#building), [What makes it Telement](../TELEMENT.md#what-makes-it-telement),
  [Known gaps](../TELEMENT.md#known-gaps), [Branding](../TELEMENT.md#branding) (Downloads: the files tied to Element's
  apps); decision log 2026-11-11, 2026-11-24, 2026-11-29, 2026-12-11.
- Tests: `variant.test.ts` "packaging" ("depends on ALSA's own library by its current name first", "does not recommend
  the keyring of Element's apt repository", "takes the number of another release on an upstream version as the Debian
  revision, sorted after it", "compresses the disk image with LZFSE", "makes Windows installers with NSIS 3.12, whose
  makensis runs natively on either Mac architecture", "leaves in each app only the search module of its platform and
  architecture, or both Mac ones if universal", "says what the camera and microphone are for when macOS asks to allow
  them"); `webapp.test.ts` ("takes only the bundle that index.html loads of the bundles of earlier builds", which also
  checks that hidden files and an old `apple-app-site-association` stay out, "takes only the translations that
  languages.json names", source maps); `asciiCss.test.ts`.

**Mobile notes:** Nothing carries over: Gradle and Xcode build, sign and package the apps. Keep the same rules where
they have a counterpart: ship only the translations Telement has, the license screen generated from the dependency tree
(TL-FND-013), the camera and microphone usage strings (TL-MED-016), and build-time keys outside git (TL-FND-011).

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-009 Native media helper (telement-media)

**What:** A Rust program bundled with Desktop does what the web app can't or shouldn't in JavaScript: picture and GIF
compression, GIFs from decoded video frames, the Telegram account session and update signature checks.

**Behavior:**

- Commands:
    - `gif <in> <out>`: re-encodes a GIF with gifski (quality 80, lossy 60, motion 60), keeping each frame's delay and
      the loop count;
    - `frames <in> <out>`: makes a looping GIF of raw RGBA frames (file header `TMF1`, width and height as
      little-endian u32, then per frame its duration in seconds as a little-endian f64 and its pixels);
    - `image <in> <out>`: scales a still picture to at most 2560 px on its longer side, turns it upright by its EXIF
      orientation, and writes a progressive JPEG (quality 85) when opaque, else a PNG, keeping the color profile;
    - `telegram`: JSON lines on stdin and stdout (TL-TGM-002);
    - `verify <file> <sig> <public key> <name>`: TL-NTF-004;
    - `--version`.
- Output: JSON `{"width", "height", "size", "mimetype"}` on stdout. Exit 1 on failure, 2 on wrong arguments, 3 for an
  input it leaves as it is (animated PNG or WebP, unknown formats). The output file is deleted on failure.
- Desktop's side: files over 200 MB, empty files and a missing helper skip compression; timeouts are 120 s for a GIF,
  60 s for a picture and 180 s for frames; the web app sends the helper's result only when it is smaller (TL-MED-011,
  TL-MED-012, TL-CMP-015).
- Finding it: `telement-media` (`.exe` on Windows) in the packaged app's resources; unpackaged, in
  `native/bin/<os>-<arch>` or the crate's `target/release`.
- Building (`telement/native.ts`): `mac-arm64` and `mac-x64` with cargo (`MACOSX_DEPLOYMENT_TARGET=12.0`), `win-x64`
  (`x86_64-pc-windows-gnu`) and `linux-x64` (`x86_64-unknown-linux-musl`, static) with cargo-zigbuild, all from the
  Mac; about six minutes the first time. `TELEMENT_NATIVE_BIN_DIR` points packing at other builds.
- Without the helper: no compression (files go as they are), no Telegram import ("noHelper"), no updates.
- Only the macOS arm64 build has run; the Windows, Linux and macOS x86_64 builds never have (TELEMENT.md Known gaps).
- License: the crate is AGPL-3.0-only; gifski (AGPL-3.0-or-later) and libimagequant (GPL-3.0-or-later) fit Telement's
  AGPL-3.0-only. A fork wanting another license for its Desktop builds must leave the helper out.

**Data and interop:** Cargo dependencies: `fast_image_resize` 6.2, `gifski` 1.34 (`gifsicle` feature), `gif` 0.14,
`image` 0.25 (bmp, gif, jpeg, png, tiff, webp), `jpeg-encoder` 0.7, `grammers-client` 0.12, `tokio` 1,
`minisign-verify` 0.3; release profile `lto`, `codegen-units = 1`, `panic = "abort"`, `strip`. No Matrix data.

**Settings:** None (the upload dialog's "Compress images", `Media.compress`, is TL-CMP-015).

**Desktop reference:**

- Code: [Cargo.toml](../apps/desktop/native/telement-media/Cargo.toml),
  [main.rs](../apps/desktop/native/telement-media/src/main.rs),
  [lib.rs](../apps/desktop/native/telement-media/src/lib.rs),
  [still.rs](../apps/desktop/native/telement-media/src/still.rs),
  [animation.rs](../apps/desktop/native/telement-media/src/animation.rs),
  [frames.rs](../apps/desktop/native/telement-media/src/frames.rs),
  [error.rs](../apps/desktop/native/telement-media/src/error.rs), [native.ts](../apps/desktop/telement/native.ts),
  [mediaHelper.ts](../apps/desktop/src/telement/mediaHelper.ts) (`helperCandidates`, `findMediaHelper`),
  [packaging.ts](../apps/desktop/telement/packaging.ts) (`copyMediaHelper`)
- TELEMENT.md: [Media helper](../TELEMENT.md#media-helper), [Known gaps](../TELEMENT.md#known-gaps); decision log
  2026-12-07.
- Tests: `mediaHelper.test.ts` ("looks in the resources of a packaged app, and in the checkout otherwise", "sends files
  as they are without a helper, empty or too large", "sends the file as it is when the helper leaves it, fails or says
  something unexpected", "re-encodes a GIF", "makes a GIF of raw frames"); Rust `still.rs`
  (`scales_an_opaque_image_to_the_longest_side_as_a_jpeg`, `keeps_transparency_as_a_png`,
  `turns_an_image_as_its_exif_orientation_says`, `leaves_animations_and_gifs_to_others`), `animation.rs`
  (`keeps_each_frames_delay_including_the_last`), `frames.rs`; `variant.test.ts` "media helper" ("stops packing an app
  whose helper wasn't built, naming the command that builds it").

**Mobile notes:**

- iOS can't start processes and Android shouldn't, so build the crate as a library (`staticlib` for iOS, `cdylib` for
  Android, through UniFFI or a C ABI) or reimplement each command natively. gifski also ships a C API.
- Natively: ImageIO (`CGImageSourceCreateThumbnailAtIndex`) and `CGImageDestination` on iOS, `ImageDecoder` and
  `Bitmap.compress` on Android, for the same 2560 px, JPEG-or-PNG rules (TL-MED-011).
- The Telegram session can run in-process (this crate's code, or TDLib) with the app's own `api_id` (TL-TGM-002).
- `verify` isn't needed on store builds (TL-NTF-004).
- Keep the AGPL-compatible licenses in mind if the crate's GIF encoder ships in a store app.

**Priority:** Desktop-only (the compression rules have their mobile priority under TL-MED-011 and TL-MED-012).

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-010 Desktop bridges the web app calls

**What:** New IPC between the web app and Electron for the recording permission flow, media compression, GIF making,
the Telegram import and the Search All Chats menu item; on mobile these become in-process platform methods.

**Behavior:**

- Camera and microphone (TL-MED-015):
    - `getMediaAccessStatus(kind)`, kind `camera` or `microphone`: the system's answer on macOS and Windows
      (`not-determined`, `granted`, `denied`, `restricted`), `unknown` elsewhere or when the call fails;
    - `openMediaPrivacySettings(kind)`: on macOS opens
      `x-apple.systempreferences:com.apple.preference.security?Privacy_Camera` (or `?Privacy_Microphone`) and returns
      whether it could; `false` elsewhere. The web app offers it only on macOS.
- Compression: `compressMedia(kind, bytes)`, kind `gif` or `image`, returns `{data, mimetype, width, height}` or
  `null` (TL-NTF-009).
- GIFs from frames: `beginGifFrames(width, height)` returns a session ID such as `frames-1`, or `null` without a
  helper (each side at most 4096); `appendGifFrames(id, records)` takes whole frame records only, at most 640 MB in
  all, and drops the session otherwise; `finishGifFrames(id)` returns the GIF or `null`; `cancelGifFrames(id)`. A
  session the web app stops feeding is dropped 120 s after its last frames.
- Telegram import (TL-TGM-001, TL-TGM-002): `telegramAvailability` (`available`, `noHelper` or `notConfigured`),
  `telegramStart` (passing the app version and the system language), `telegramCommand` (only `phone`, `code`,
  `password`, `qr`, `library`, `thumbs`, `download` and `cancel`, checked field by field; `start` and `logout` are
  Desktop's own), `telegramTakeFile(kind, id)` (each downloaded file or preview handed over once, then deleted),
  `telegramEnd`, and the event channel `telegramEvent`.
- `search_all_chats`, a menu event (TL-NTF-003).
- Failures: a call that throws answers with an error rather than no answer, and the web app falls back (no compression,
  `unknown`, `noHelper`). The web app never sees file paths.
- Removed: `getMainProcessLogs` and the web app's rageshake log flush on `before-quit` (TL-FND-017). Kept and relied
  on: the Seshat event index IPC, merged into chat list search (TL-LST-022).

**Data and interop:** Preload channels added: `telegramEvent`, `search_all_chats`. No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [ipc.ts](../apps/desktop/src/ipc.ts) (`settle`, the `ipcCall` cases),
  [preload.cts](../apps/desktop/src/preload.cts), [mediaHelper.ts](../apps/desktop/src/telement/mediaHelper.ts)
  (`FrameSessions`), [telegramSession.ts](../apps/desktop/src/telement/telegramSession.ts) (`toCommand`,
  `TelegramBridge`), [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx),
  [BasePlatform.ts](../apps/web/src/BasePlatform.ts), [global.d.ts](../apps/web/src/@types/global.d.ts)
- Tests: `ElectronPlatform.test.ts` "camera and microphone access" ("gets whether the system allows the camera over
  ipc", "opens the system's privacy settings for the microphone over ipc", "compresses a file in the desktop app's
  media helper over ipc", "sends a file as it is when the desktop app can't compress it") and "GIF making and Telegram
  import" ("makes a GIF in the desktop app's media helper, sending it the frames", "cancels the GIF when the media
  helper doesn't take the frames", "hands the desktop app's Telegram events to the import until it ends");
  `mediaHelper.test.ts` (frames sessions); `telegramSession.test.ts`; `ipc.test.ts`.

**Mobile notes:**

- These are `BasePlatform` methods: `getMediaAccessStatus`, `canOpenMediaPrivacySettings`, `openMediaPrivacySettings`,
  `supportsMediaCompression`, `compressMedia`, `makeGifFromFrames`, `telegramImportAvailability`,
  `startTelegramImport`. On mobile they are plain in-process calls.
- Permissions: iOS `AVCaptureDevice.authorizationStatus(for:)` and `UIApplication.openSettingsURLString`; Android
  `ContextCompat.checkSelfPermission` and an `ACTION_APPLICATION_DETAILS_SETTINGS` intent.
- Frames: decode with AVFoundation or MediaCodec and stream frames to the encoder, without holding them all in memory.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-011 User config override in the profile folder

**What:** Upstream behavior Telement relies on: Desktop applies a `config.json` from the profile folder over its
embedded config.

**Behavior:**

- Desktop reads `config.json` in its user data folder (`~/Library/Application Support/Telement` on macOS,
  `%APPDATA%\Telement` on Windows, `~/.config/Telement` on Linux; `--profile-dir <path>`, `--profile <name>` or
  `ELEMENT_PROFILE_DIR` move it), or the file named by `--config <path>` or `ELEMENT_DESKTOP_CONFIG_JSON`.
- The merge is shallow: each top-level key replaces the embedded one, so a local `giphy` object replaces the embedded
  `giphy` as a whole. A local file naming any homeserver key (`default_is_url`, `default_hs_url`,
  `default_server_name`, `default_server_config`) drops all four embedded ones.
- Invalid JSON shows "Your Telement is misconfigured" and the app goes on with its own config; a missing file is
  ignored.
- Telement uses it for two things: forks add their own GIPHY key (`giphy.api_key`) without the app asking users, and
  testing an update points `update_base_url` at a local server (TL-NTF-004).

**Data and interop:** File `config.json` in the user data folder; config keys as in TL-DAT-014.

**Settings:** The file itself; no UI.

**Desktop reference:**

- Code: [config.ts](../apps/desktop/src/config.ts) (`loadConfig`, `loadLocalConfigFile`, upstream),
  [args.ts](../apps/desktop/src/args.ts)
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) › The key; [Updates](../TELEMENT.md#updates) › Testing an update.
- Tests: `config.test.ts` (upstream).

**Mobile notes:** Store apps have no user-editable config. At most a debug build reads an override (for example from
the app's documents folder or a developer setting) to test against another server or update feed.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-012 Desktop local log kept

**What:** Desktop keeps its main process's log on disk so the user can attach it to an issue by hand; nothing reads it
into a report any more.

**Behavior:**

- Files: `logs/main.log` in the user data folder and the one before it, `logs/main.1.log`, at most 5 MB each.
- Each run starts with a line naming the app, version, process ID, platform, architecture, Electron version and the
  names of command line flags only (deep links and flag values can hold secrets). Values of `token=` parameters are
  removed before writing.
- Only the instance holding the single-instance lock writes. Clearing the app's data empties the log.
- Removed (2026-12-10): the `getMainProcessLogs` IPC and `MainProcessLog.read()`, which read it into bug reports
  (TL-FND-017). The web app's own rageshake log, which it flushed to IndexedDB on `before-quit`, is gone with rageshake.

**Data and interop:** The two log files. No Matrix data.

**Settings:** None.

**Desktop reference:**

- Code: [main-process-log.ts](../apps/desktop/src/main-process-log.ts),
  [electron-main.ts](../apps/desktop/src/electron-main.ts), [store.ts](../apps/desktop/src/store.ts) (`clearData`)
- TELEMENT.md: [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) › Kept (Desktop's log,
  2026-12-10); decision log 2026-11-11 ("No analytics, crash reporting or bug reporting").
- Tests: `main-process-log.test.ts` (upstream).

**Mobile notes:**

- Keep logs on the device only, with an action that exports them through the share sheet for an issue.
- Element X's bug report URL is a build-time setting (Android `BuildTimeConfig.kt`, research §1.3): leave it empty so
  nothing is uploaded, along with PostHog and Sentry.

**Priority:** Desktop-only. Its phone counterpart, a local log the user can export by hand, is part of TL-FND-017.

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-013 Upstream desktop shell kept

**What:** The parts of Element Desktop's shell that Telement keeps as they are and relies on.

**Behavior:**

- Single instance: a second start brings the window forward (unless started with `--hidden`) and hands over its deep
  link (TL-NTF-015); window position and size are remembered.
- Menus: the macOS app menu with About Telement, Preferences… (⌘,), Services, Hide, Hide Others, Unhide and Quit; Edit
  (with TL-NTF-003); View with zoom, full screen and developer tools; Window; Help with "Telement Help", which opens
  `help_url`, still Element's help center (`https://element.io/help`).
- The tray, close to tray and the badge (TL-NTF-002); on Windows and Linux the menu bar hides until Alt is pressed,
  unless "Always show the window menu bar" is on (TL-SET-019).
- Quitting: ⌘Q on macOS, Ctrl+Q and Alt+F4 elsewhere, with "Warn before quitting" (TL-SET-019); start at login.
- The system spell checker with a choice of languages, the screen-share source picker, the "download complete" toast,
  the Seshat event index for search in encrypted rooms (TL-LST-022), and the keyring and keychain for the stored keys
  (Telement's recovery dialog is TL-SEC-012).
- OIDC and SSO returns through the URL scheme, with per-profile session IDs (TL-SEC-002, TL-NTF-015).
- macOS title bar: hidden, with the traffic lights at 12, 8. Telement's layouts leave it free: the space panel sits
  under it, and the Create a space popover doesn't cover it.
- Call state keeps the display awake during a connected call.

**Data and interop:** None (local presentation only).

**Settings:** The desktop toggles of TL-SET-019 (`Electron.autoLaunch`, `Electron.showTrayIcon`,
`Electron.enableHardwareAcceleration`, `Electron.enableContentProtection`, `Electron.alwaysShowMenuBar`,
`Electron.warnBeforeExit`).

**Desktop reference:**

- Code (upstream): [electron-main.ts](../apps/desktop/src/electron-main.ts),
  [vectormenu.ts](../apps/desktop/src/vectormenu.ts), [tray.ts](../apps/desktop/src/tray.ts),
  [badge.ts](../apps/desktop/src/badge.ts), [spellcheck.ts](../apps/desktop/src/spellcheck.ts),
  [displayMediaCallback.ts](../apps/desktop/src/displayMediaCallback.ts), [seshat.ts](../apps/desktop/src/seshat.ts),
  [webcontents-handler.ts](../apps/desktop/src/webcontents-handler.ts),
  [macos-titlebar.ts](../apps/desktop/src/macos-titlebar.ts), [auto-launch.ts](../apps/desktop/src/auto-launch.ts);
  Telement's [usePlacementBesideSpacePanel.ts](../apps/web/src/telement/spaces/usePlacementBesideSpacePanel.ts)
- TELEMENT.md: [Desktop](../TELEMENT.md#desktop); [Behavior changes](../TELEMENT.md#behavior-changes) › Create a space.
- Tests (upstream): `vectormenu.test.ts` ("should include expected `help` menu"), `window-close.test.ts`,
  `macos-titlebar.test.ts`, `spellcheck.test.ts`, `seshat-index.test.ts`.

**Mobile notes:**

- Mostly not applicable. Where Desktop keeps clear of the title bar, mobile respects the safe-area insets.
- Counterparts where they exist: the system spell checker, the system screen-share picker (ReplayKit broadcast
  extension on iOS, `MediaProjection` on Android), a local search index for encrypted chats (matrix-sdk-search,
  TL-LST-022), the system download notification, `ASWebAuthenticationSession` or Custom Tabs for OAuth, and keeping the
  screen on during calls (`isIdleTimerDisabled`, `FLAG_KEEP_SCREEN_ON`).

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-NTF-014 Notification sounds

**What:** A notification makes Element's message sound when the matching push rule asks for one; in Telement's
settings that is the On column, while Silent notifies without it.

**Behavior:**

- Desktop plays the sound itself, once per notifying event, when:
    - the event's push actions include `notify` and the `sound` tweak;
    - "Enable audible notifications for this device" is on;
    - this device isn't silenced (`is_silenced`, TL-NTF-001);
    - the user isn't viewing that chat while active (the same rule as notifications).
- It plays even when desktop notifications are off, as upstream does.
- The sound: Element's `media/message.mp3`, or `.ogg` where MP3 can't play, unchanged by Telement; played through the
  web app's audio (the system notification itself is silent).
- A burst of the same sound, such as a backlog delivered at once after waking from sleep, plays at most once per
  1000 ms; two different sounds within that time both play.
- Per-chat custom sound (upstream, kept): in the room's settings › Notifications › Sounds, "Browse…" picks an audio
  file (`audio/*`) and "Save" uploads it and stores it for that room; "Notification sound: `<name>`" names the current
  one, and "Reset" returns to the default. Only an `mxc://` URL plays.
- Windows and Linux: an audible notification flashes the window frame while the window is unfocused, until it gets
  focus or the badge count reaches 0. macOS doesn't bounce the Dock icon.
- Telement's change is in the controls, not the sound: the Notifications tab's columns are Off, Silent and On, where On
  makes a sound (TL-SET-011; upstream's On made none and its Noisy did). In the chat menus' Notifications submenu
  (TL-LST-014), "All messages" is Element's loud level and "Match default settings" follows the account's rules.
- Calls keep Element's ring, ringback, busy and call-end sounds.

**Data and interop:**

- Push rules (`m.push_rules`): the sound comes from the action `{"set_tweak": "sound", "value": "default"}`. The chat
  levels write, as Element does (each also deletes the room's mute rule unless it is Mute):
    - "All messages" (`all_messages_loud`): a room rule (`room` kind, rule ID = room ID) with `["notify",
      {"set_tweak": "sound", "value": "default"}]`;
    - "Match default settings" (`all_messages`): deletes the room rule;
    - "Mentions and keywords" (`mentions_only`): a room rule with `["dont_notify"]`;
    - "Mute room" (`mute`): deletes the room rule and adds an override rule (rule ID = room ID) with the single
      condition `event_match` on `room_id` and `["dont_notify"]`, which also leaves the room without server counts.
- Silent and On in the Notifications tab change the actions of the predefined rules: notify without, or with, the sound
  tweak (Element's `VectorState` On and Loud).
- Custom sound: room account data `im.vector.web.settings` with `notificationSound: {"name", "type", "size", "url":
  "mxc://…"}`, or `null` after Reset. Element Web reads the same; other clients ignore it.
- Other Matrix clients read the same push rules, so a port must write identical rules for the levels to show the same
  on every device (P0 for the rule writes).

**Settings:** `audioNotificationsEnabled` (device, default true, "Enable audible notifications for this device") in
Settings › Notifications; `notificationSound` (room account level, default none) in the room's settings ›
Notifications › Sounds.

**Desktop reference:**

- Code: [Notifier.ts](../apps/web/src/Notifier.ts) (`playAudioNotification`, `getSoundForRoom`,
  `NOTIFICATION_SOUND_THROTTLE_MS`), [RoomNotifs.ts](../apps/web/src/RoomNotifs.ts) (`setRoomNotifsState`,
  `isRuleRoomMuteRuleForRoomId`),
  [NotificationSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/NotificationSettingsTab.tsx),
  [ipc.ts](../apps/desktop/src/ipc.ts) (`loudNotification`), [badge.ts](../apps/desktop/src/badge.ts),
  [message.mp3](../apps/web/res/media/message.mp3)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs (Off, Silent and On); decision log
  2026-11-24.
- Tests: `Notifier.test.ts` (upstream: "creates a loud notification when enabled", "does not create loud notification
  when event does not have sound tweak in push actions", "playAudioNotification throttle (macOS wake-from-sleep
  stacking)"); `Notifications.test.tsx` ("names the columns Off, Silent and On, as each radio");
  `RoomListItemNotificationMenu.test.tsx` ("should call onSetRoomNotifState when %s is selected and close the menus");
  `ElectronPlatform.test.ts` ("creates a loud notification").

**Mobile notes:**

- Decide noisy or silent from the push actions the SDK evaluates for the event (the sound tweak), not from the app's
  own settings, so On and Silent mean the same everywhere.
- Android: since Android 8 a channel's sound is fixed once created, so use (at least) a noisy and a silent channel and
  post to one by the tweak. Let users change the sound in the system's channel settings.
- iOS: in the Notification Service Extension set `content.sound = .default` for noisy and leave it unset for silent.
  Custom sounds must be files the app owns (the app group's `Library/Sounds`, up to 30 s, in aiff, wav or caf), so a
  chat's uploaded `mxc://` sound needs downloading and converting before use; support it as P2.
- In the foreground, play the sound for other chats as Desktop does (iOS `willPresent` with `.sound`); no sound for the
  chat on screen.
- Vibration: Desktop has none; follow the system's settings for noisy notifications.
- Telegram has a Notification Tone picker (macOS, and Text Tone on iOS), per-chat Custom Sound exceptions and In-App
  Sounds; Telement has only the per-chat upload. The research didn't survey Element X's sound handling.

**Priority:** P1 (the push rule writes are P0; the per-chat custom sound is P2)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-NTF-015 Deep links through the dev.hloth.telement scheme

**What:** Links with Telement's own URL scheme open in the running app at a given screen, and carry OAuth and SSO
logins back from the browser. Element's `element://` scheme is no longer claimed.

**Behavior:**

- The scheme is `dev.hloth.telement` only (TL-FND-004). Upstream always registered `element://` too; Telement
  registers only the variant's schemes, and a second one in the variant would count as the legacy `scheme://` form,
  which Telement has none of.
- Accepted forms: `dev.hloth.telement:/…` and `dev.hloth.telement://…`.
- Opening one loads the web app at `vector://vector/webapp/` with only the link's query and fragment; its path is
  ignored, so a link can't load other pages, such as the Jitsi wrapper. For example,
  `dev.hloth.telement:/#/room/#matrix:matrix.org` opens `vector://vector/webapp/#/room/#matrix:matrix.org`.
- Fragment routes are the web app's screens: `#/room/<room ID or alias>[/<event ID>]`, `#/user/<user ID>`, `#/home`,
  `#/settings`, `#/directory`, `#/new`, `#/dm`, `#/share`, `#/login`, `#/register` and others.
- Delivery: macOS sends the `open-url` event; Windows and Linux pass the link as an argument to a second start, which
  the running app takes over; a link at first start is opened once the window is ready. Links of any other scheme are
  ignored.
- Registration: packaged apps register themselves as the scheme's handler at every start; unpackaged runs only on
  Windows. The deb's desktop file declares `MimeType=x-scheme-handler/dev.hloth.telement;`; the tar.gz needs the steps
  in `install.txt`.
- Logins: the OAuth redirect is `dev.hloth.telement:/vector/webapp/` with a single slash (RFC 8252 §7.1). Single
  sign-on in the browser (legacy SSO and CAS) returns through the same scheme with a double slash,
  `dev.hloth.telement://vector/webapp/?element-desktop-ssoid=<id>#<fragment after login>`, since 2026-12-17; upstream
  sent it to `element://`, which Telement doesn't register (TL-SEC-002). SSO returns carry `element-desktop-ssoid` in
  the query and OAuth returns in the `state`; `sso-sessions.json` maps it to the profile that started the login, so the
  right profile opens.
- Links inside messages: `matrix.to` links open in the app (upstream permalinks); a shared sticker pack link is a
  `matrix.to` room link with the `dev.hloth.telement.snapshot` query, which opens the pack without joining
  (TL-STK-016).

**Data and interop:**

- Scheme `dev.hloth.telement`; query parameter `element-desktop-ssoid`; store file `sso-sessions.json` in the user data
  folder; `package.json` `electron_protocol` and `electron_legacy_protocol` (absent).
- Links Telement writes into messages are `https://matrix.to/#/…`, which every Matrix client reads; the app's own
  scheme never goes into messages.

**Settings:** None.

**Desktop reference:**

- Code: [protocol.ts](../apps/desktop/src/protocol.ts) (`registeredProtocols`, `isOwnProtocol`, `handleDeeplink`),
  [build-config.ts](../apps/desktop/src/build-config.ts), [electron-builder.ts](../apps/desktop/electron-builder.ts),
  [build.json](../apps/desktop/telement/release/build.json),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`getOAuthCallbackUrl`,
  `getSSOCallbackUrl`), [MatrixChat.tsx](../apps/web/src/components/structures/MatrixChat.tsx) (`showScreen`),
  [packLink.ts](../apps/web/src/telement/stickers/packLink.ts)
- TELEMENT.md: [What makes it Telement](../TELEMENT.md#what-makes-it-telement) (single sign-on in the browser, since
  2026-12-17), [OAuth login](../TELEMENT.md#oauth-login).
- Tests: `protocol.test.ts` ("should handle deeplink on %s", "should safely deal with wrong protocol deeplinks",
  "should handle legacy protocol deeplinks only when the build has a legacy protocol", "should not register a legacy
  protocol when the build has none", "should ignore legacy SSO URIs when there is no legacy protocol", "should handle
  legacy SSO URIs in the build's own scheme when it has no legacy scheme"); `ElectronPlatform.test.ts` ("returns from
  single sign-on in the browser through the scheme the desktop app registers"); `variant.test.ts` ("does not claim
  Element's identity or URL schemes").

**Mobile notes:**

- Register `dev.hloth.telement` (iOS `CFBundleURLTypes`, Android an intent filter) for the OAuth redirect
  (`ASWebAuthenticationSession` with that callback scheme, or AppAuth with Custom Tabs on Android) and for deep links.
  Never register `element`, `io.element.*` or Element X's schemes (TL-SEC-002).
- Route the same fragment paths, at least `#/room/…` (with an event ID) and `#/user/…`, so a desktop-style link opens
  the same screen; notification taps can use the same router (TL-NTF-001).
- `matrix.to` links tapped inside the app open in the app. Links from other apps reach it only through its scheme or
  through `https` links on a domain Telement controls: `telement.hloth.dev` could serve `apple-app-site-association`
  and `assetlinks.json` if the owner wants web links to open the app.
- The per-profile SSO mapping has no counterpart: a phone has one profile per app.

**Priority:** P0 for the OAuth redirect scheme (a wrong one breaks login, TL-FND-004); P2 for the other routes.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-NTF-016 Background push on mobile

**What:** Phones get notifications while Telement is in the background or not running, through Matrix push to
Telement's own push gateway. The gateway holds Telement's Apple and Google credentials and encrypts what it forwards,
so Apple and Google learn only that a push arrived and when.

**Behavior:**

- Status: this is the recommended design discussed with the owner, awaiting the owner's confirmation
  ([porting guide › Push notifications](porting-guide.md#push-notifications)). Both ports build the pusher fields and
  the payload format below together, with the gateway, and change them only through this entry.
- Desktop and the browser build have no push: they notify only while they run and sync (TL-NTF-001). This entry is
  what the ports add so the same notifications reach a phone.
- Register an HTTP pusher for each signed-in device, and remove it at sign-out:
    - `app_id`: Telement's own, never Element's (for example `dev.hloth.telement.ios.prod`, following Element X's
      `<bundle ID>.ios.prod`, research §1.2);
    - `pushkey`: the APNs device token, the FCM registration token or the UnifiedPush endpoint;
    - `app_display_name` "Telement" and `device_display_name` the session's name: Desktop's Settings › Notifications
      lists each pusher as a row with the device's name and the app's name at its end (TL-SET-011);
    - `data.url`: Telement's gateway's `/_matrix/push/v1/notify`, and `data.format` `event_id_only`, so no message
      content leaves the homeserver;
    - the device's public push key in `data` (see "Encrypted payload" below);
    - `device_id` (MSC3881) so the device manager links the pusher to its session and can turn it off.
- Gateway: Telement runs its own, Sygnal (now element-hq/sygnal, AGPL-3.0) or an equivalent, with an APNs key and a
  Firebase project for Telement's app IDs. Element's gateway on matrix.org holds the credentials of Element's app IDs
  only, so it can't deliver to Telement's apps; SchildiChat runs its own FCM gateway for the same reason (research
  §1.2). The gateway logs no push keys, pushkeys, room IDs or event IDs.
- Encrypted payload:
    - Each device makes a key pair for push when it registers its pusher. The private key stays in the platform's
      secure storage, where the push receiver can read it (on iOS, a keychain access group shared with the
      Notification Service Extension); the public key goes into the pusher's `data`.
    - The homeserver copies the pusher's `data`, except `url`, into every notify request as `devices[].data` (Push
      Gateway API), so the gateway gets the key with each notification, from any homeserver, without a homeserver
      change.
    - The gateway encrypts the room ID, the event ID and the unread count to that key, pads the plaintext to one fixed
      size first, and sends only the ciphertext to APNs, FCM or the UnifiedPush endpoint. Apple and Google see the
      token, the time and a constant size, not which chat or how many messages.
    - The phone decrypts it, then fetches and decrypts the event through the SDK and builds the notification as before
      (TL-NTF-001).
    - MSC3013 (Encrypted Push) proposes the same encryption done by the homeserver, which would also hide the IDs from
      Telement's gateway once homeservers support it. Take the device key's algorithm and field names from MSC3013, so
      the same key serves both; check the MSC's current text when the format is fixed.
- iOS: the gateway sends an alert push with `mutable-content: 1`, a placeholder alert (a localized "Notification" in
  the app's strings) and the ciphertext in a custom key. iOS runs the Notification Service Extension only for such a
  push; the extension decrypts the payload, reads the event through the SDK (with its store in the app group), and
  replaces the placeholder with the notification (TL-NTF-001), its sound (TL-NTF-014) and the badge (TL-NTF-002). It
  has about 30 seconds and a tight memory limit; if it runs out, iOS shows the placeholder.
- Android: FCM data messages (not notification messages) carry the ciphertext, at high priority for pushes that notify.
  The receiver decrypts, fetches and decrypts the event, then posts the notification. Element X also has a default-on
  "Sync on push" flag.
- UnifiedPush on Android, for devices without Google services and for users who want Google out of the loop entirely:
  the pusher's `data.url` is still Telement's gateway, which posts the same encrypted payload to the UnifiedPush
  endpoint, so the distributor's server sees no more than Google would. Element X's default, the public gateway at
  `https://matrix.gateway.unifiedpush.org/_matrix/push/v1/notify`, forwards the homeserver's notify body to the
  distributor as it is; don't use it. Check what current distributors require of senders (UnifiedPush has moved
  toward Web Push encryption, RFC 8291) when building this.
- Count-only updates: Synapse also sends a notify with only counts when the unread count changes, as after reading on
  another device. On Android it goes as the same padded data message at normal priority. On iOS an alert push always
  shows something unless the app holds the notification filtering entitlement
  (`com.apple.developer.usernotifications.filtering`), which Apple grants on request after a long review; until then
  the gateway sends count-only updates as background pushes (`content-available: 1`), which iOS throttles, so the badge
  may lag until the next notification or until the app opens. Apple and Google can tell these from message pushes by
  their push type and priority, but not which chat they concern.
- No cover traffic (dummy pushes) in the first version: Firebase lowers the priority of an app's high-priority
  messages when they don't show a notification, iOS can't drop a push without the filtering entitlement and throttles
  silent pushes, and random dummies don't hide the bursts a conversation makes.
- Honor the switches other sessions set: a pusher turned off (`enabled` false, MSC3881) and `is_silenced` in
  `m.local_notification_settings.<device_id>` (TL-NTF-001).
- Telegram for Android also offers a Keep-Alive Service and Background Connection instead of push; Telement doesn't
  need them where UnifiedPush is available.

**Data and interop:**

- `POST /_matrix/client/v3/pushers/set` with `kind: "http"`, `app_id`, `pushkey`, `app_display_name`,
  `device_display_name`, `lang`, `data: {"url": "https://<gateway>/_matrix/push/v1/notify", "format":
  "event_id_only", …}` plus the public push key under MSC3013's field names, and `device_id` and `enabled` (stable
  names, or `org.matrix.msc3881.*` while unstable).
- The gateway receives `{"notification": {"event_id", "room_id", "counts": {"unread"}, "prio", "devices": [{"app_id",
  "pushkey", "pushkey_ts", "data"}]}}`, where each device's `data` is its pusher's `data` without `url`.
- What reaches APNs, FCM or the UnifiedPush endpoint: the ciphertext of `{"room_id", "event_id", "unread"}` padded to
  one fixed size, for example 1024 bytes of plaintext (a room ID and an event ID are each at most 255 bytes), which
  fits the 4 KB payload limits of APNs and FCM. On iOS the APNs payload adds only the constant placeholder alert and
  `mutable-content`.
- The gateway is Telement's second server of its own besides Forgejo; where it runs is the owner's decision
  (TL-DAT-018).

**Settings:** On Desktop, "Enable notifications for this device" (`deviceNotificationsEnabled`) writes `is_silenced`
for its own session, and the Devices tab's push notification toggle for another session sets its pusher's `enabled`
(found by the pusher's `device_id`), or its `is_silenced` when it has no pusher (upstream). On a phone the same switch
should also turn its own pusher off.

**Desktop reference:**

- Code (what Desktop shows of pushers):
  [NotificationTargets.tsx](../apps/web/src/telement/settings/NotificationTargets.tsx),
  [NotificationPusherSettings.tsx](../apps/web/src/components/views/settings/notifications/NotificationPusherSettings.tsx),
  [useOwnDevices.ts](../apps/web/src/components/views/settings/devices/useOwnDevices.ts),
  [notifications.ts](../apps/web/src/utils/notifications.ts)
- TELEMENT.md: none (Desktop has no push).
- Tests: `Notifications.test.tsx` "notification targets" ("lists where notifications are sent as rows of a group's
  card: the device, and its app at the end", "has no group without any"); `SettingsRows.test.browser.ts`
  "notification targets" ("are 44px rows one after another on a card labelled like the others, the app at the end in
  secondary text").

**Mobile notes:** See Behavior. Element X already has the push providers and the extension (research §1.2, §1.4); a
fork changes the app IDs (`BuildTimeConfig.kt` on Android with `PUSH_CONFIG_INCLUDE_FIREBASE`,
`PUSH_CONFIG_INCLUDE_UNIFIED_PUSH` and the pusher app IDs per build type; `AppSettings.swift` on iOS, research §1.3),
points them at Telement's gateway, supplies its own Firebase project and APNs key, and adds the push key pair and the
decryption step to the Android receiver and the iOS extension. A build without Firebase (for F-Droid) keeps only
UnifiedPush.

**Priority:** P0 (the pusher fields and the payload format are one contract between both ports and Telement's gateway,
and a phone app without background notifications isn't usable)

**Parity:** Desktop n/a · Android ☐ · iOS ☐
