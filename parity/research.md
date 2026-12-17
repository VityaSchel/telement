# Research for the Telement Android and iOS ports

What the ports would build on, as of 2026-12-17.

Bracketed numbers point to the reference list at the end, which gives each source's URL and date. "Read 2026-12-17" means a file on a repository's default branch as it was on that day.

## 1. Element X Android and Element X iOS

### 1.1 Repositories, licenses and platforms

- **Element X Android** is element-hq/element-x-android. Its README calls it "a total rewrite" of Element Classic, built on the Matrix Rust SDK, "targeting devices running Android 7+". The UI is Jetpack Compose and navigation uses Appyx. The minimum SDK is 24; the Enterprise build needs SDK 33 [1]. The latest release is v26.12.3, published 2026-12-17 [1].
- **Element X iOS** is element-hq/element-x-ios: "a total rewrite using the Matrix Rust SDK underneath and targeting devices running iOS 18+", with a SwiftUI UI [2]. The latest release is release/26.12.3, also 2026-12-17 [2].
- **Licenses.** Both apps are dual-licensed by Element Creations Ltd [1][2]:
    - free under the AGPL "version 3 of the License, or (at your option) any later version";
    - or under a paid Element Commercial License.
    - The Android source headers say `AGPL-3.0-only OR LicenseRef-Element-Commercial` [4].
    - The SDKs stay Apache-2.0: matrix-rust-sdk and matrix-rust-components-swift [24][56].
- **SDK versions in use.** Both apps pin the SDK bindings at calendar version 26.12.17 [56]:
    - Android: `org.matrix.rustcomponents:sdk-android:26.12.17`.
    - iOS: `element-hq/matrix-rust-components-swift`, exactVersion 26.12.17.
- **Element Classic** is end of life. Element's documentation says Classic mobile "will be sunset on 31.12.2026": the app is removed from the stores and gets no further updates, including security updates. Since 15.11.2026 it has shown a banner asking users to move to Element X [14][15].

### 1.2 Architecture

- **One shared SDK.** matrix-rust-sdk is reached through a UniFFI layer, matrix-sdk-ffi [24][30]:
    - Android gets it as the Kotlin artifact from matrix-rust-components-kotlin.
    - iOS gets it as a Swift package, which the README calls "a way to share code between platforms" [2].
- **Sync.** Element X needs native Simplified Sliding Sync (MSC4186). It stopped supporting the old proxy API (MSC3575) on 2025-01-17 [18]. The FFI gained a stable MSC4186 option in PR #7479 [25].
- **Calls.**
    - Android embeds a copy of Element Call in its app assets and loads it from `https://appassets.androidplatform.net/element-call/index.html`. A developer option can point it at another deployment [11]. Both apps updated the embedded Element Call to 0.30.2 on 2026-12-17 [8][9][56].
    - Native MatrixRTC calls are experimental: element-call-android and element-call-ios are AGPL-3.0 repositories. They sit behind a Labs flag on Android and in Labs on iOS since 26.12.1 (2026-12-15) [6][9][22].
    - Element Call does not interoperate with Classic's Jitsi calls [14].
- **Push.**
    - Android has two push providers: Firebase, which by default posts to `https://matrix.org/_matrix/push/v1/notify`, and UnifiedPush, whose default gateway is `https://matrix.gateway.unifiedpush.org/_matrix/push/v1/notify` [12].
    - iOS registers with APNs. The pusher app ID is the base bundle ID plus `.ios.prod` (`.ios.dev` in debug), the gateway base URL is `https://matrix.org`, and a Notification Service Extension handles notifications [7][2].
    - The reference gateway, Sygnal, is archived at matrix-org/sygnal. Its README says it is "now actively maintained at element-hq/sygnal", which is AGPL-3.0 [13].
    - A fork with its own app ID needs its own gateway holding its own FCM and APNs credentials. SchildiChat already does this: it runs "schildi.chat servers for ... FCM push gateway server" [19].

### 1.3 How forks and white-labeled builds are made

- **iOS.** The fork guide is docs/FORKING.md [3]:
    - Set `APP_DISPLAY_NAME`, `APP_GROUP_IDENTIFIER`, `BASE_BUNDLE_IDENTIFIER` and `DEVELOPMENT_TEAM` in `app.yml`, then run `xcodegen`.
    - Adjust the runtime settings in `AppSettings.swift`.
    - For OAuth through MAS, all hosts in `OIDCConfiguration` must be on one domain. The domain must serve `apple-app-site-association` with the app under `webcredentials`, and the entitlement must match.
    - Add your own MapLibre/MapTiler key through `Secrets.pkl`, generated into `Secrets.swift`.
    - The guide does not cover push, analytics, Sentry or licensing [3]. The push settings are in AppSettings.swift [7].
- **Android.** There is no fork guide in docs/ [1]. The fork surface is `plugins/src/main/kotlin/config/BuildTimeConfig.kt` [4]. It holds:
    - `APPLICATION_ID` and `APPLICATION_NAME`;
    - the OAuth client URL path;
    - MapTiler, PostHog and Sentry keys and the bug report URL;
    - `PUSH_CONFIG_INCLUDE_FIREBASE`, `PUSH_CONFIG_INCLUDE_UNIFIED_PUSH`, and the pusher app IDs per build type.
    - `appconfig/` holds the in-app names and other app-level config [4].
- **Enterprise code is private.** On Android, `enterprise` is a git submodule at the private `git@github.com:element-hq/element-android-enterprise.git`, and the open source build uses `features/enterprise/impl-foss` [5]. The iOS changelog also mentions "the Enterprise submodule" [9].
- **Existing long-lived forks:**
    - Tchap X iOS and Tchap X Android, both AGPL-3.0, are GitHub forks of the Element X repositories and were pushed on 2026-12-17 [20].
    - SchildiChat Next forks Element X Android, keeps merging upstream, and lists its changes in FEATURES.md [19]. These include bubble colors, bigger stickers, inline custom emotes, URL previews in encrypted chats, a bottom space bar, and the FOSS embedded FCM distributor in place of Google's FCM library. It says it will keep getting upstream merges but "likely will not gain any significant new Schildi-specific features" [19].
- **Element's own white-label offer.** Element sells self-branded Element Pro apps with the customer's name, logo and colors (announced 2025-11-12) [17]. That is a commercial product, not something a fork uses.

### 1.4 Feature status (develop branches and release notes, read 2026-12-17)

- **Bubbles.**
    - Both timelines draw message bubbles: Android has `MessageEventBubble.kt` and `timeline/model/bubble/`, and iOS has `TimelineBubbleLayout.swift` and `TimelineItemBubbleBackground.swift` [54][55].
    - I found no wallpaper code in either repository [54][55].
- **Threads.** Both apps have thread timelines and a room thread list (Android `threads/list`, iOS `RoomThreadListScreen`), but both are off by default:
    - Android: `Threads` (key `feature.thread_timeline`) has `defaultValue = { false }` and is in Labs [6].
    - iOS: `threadsEnabled` defaults to false [7].
    - Element's FAQ: "Support is in progress and must be enabled in Labs" [14].
- **Spaces.** Shipped. Element's blog post of 2026-03-30 covers a Spaces tab with discovery, creating spaces, admin management, and a space filter in the chat list [16]. Android removed its spaces feature flags (#6560) [8].
- **Stickers, image packs and custom emoji (MSC2545).**
    - Android only renders `m.sticker` events [8]. I found no image-pack code [54], and issue #4162, "Can't add stickers or custom emojis", is open [23].
    - iOS:
        - renders inline custom emotes (`<img data-mx-emoticon>`): PR #6503, merged 2026-11-12, shipped in 26.11.2;
        - offers the room's custom emoticons in the reaction picker: #6561, in 26.12.0 (2026-12-02);
        - lists the room's emoji and sticker packs: #6567, in 26.12.0. Its description says: "Empty packs and packs disabled elsewhere aren't included until the SDK exposes the full list";
        - sends stickers from "the room's sticker packs" through a Sticker option in the attachment menu: #6565, in 26.12.1 (2026-12-15) [9][10].
    - I found no pack creation or editing in either app.
- **GIFs.** Neither app has GIF search. Android issue #4125, "Gif picker button", is open [23].
- **Voice messages.** Both apps record and play them: Android has `voicemessages` modules and `VoiceMessageConfig.kt`, and iOS has `VoiceMessage` services and a playback-speed setting [54][7].
- **Video messages (round notes).** I found no recording or circle rendering in either app; a GitHub code search for `org.interferolog.circle` matched nothing in the Element X repositories. The SDK does support the flag (section 2).
- **Polls.** Both apps have them. Android fixed vote changing and added radio and checkbox answers in December 2026, and iOS has `CreatePollScreen` and `RoomPollsHistoryScreen` [8][55].
- **Live location.**
    - Android: "Feature: share live location", #6741, merged 2026-05-11 [22].
    - iOS: removed the live-location feature flag in #5498, merged 2026-04-27 [22].
    - Both block live location sharing inside threads [8][9].
- **Verification and recovery.**
    - Verifying the device is mandatory at sign-in [14].
    - Inline recovery key flows shipped on iOS in 26.11.2 [9] and on Android in #8161 [8].
- **Notifications.** Covered in 1.2: FCM and UnifiedPush on Android, APNs with a Notification Service Extension on iOS. Android also has a default-on "Sync on push" flag [6].
- **Media viewer.** Both have a viewer and a media gallery:
    - Android: the `mediaviewer` library and the gallery, with forwarding media from the viewer (#5622) [8];
    - iOS: the media browser and swiping away a preview while it loads (26.12.0) [9].
    - Sending gallery (multi-media, MSC4274) messages is behind a flag on both [6][7].
- **Link previews.**
    - iOS: off by default. Encrypted rooms use a `LinkPreviewMode` that defaults to `.off` (the old toggle used Apple's fetcher). Homeserver previews for unencrypted rooms are a developer option (#6526, 2026-12-04) [7][22].
    - Android: none found; issue #6844, "Link preview", is open [23].
- **Room list filters.**
    - Android: Unread, People, Rooms, Favourites, Invites [57].
    - iOS: similar, with low-priority and mentions filters behind flags that default off [7].
    - Plus the per-space filter [16].
- **Message search.** Both search all chats through a local, encrypted, tantivy-based index (matrix-sdk-search):
    - Android: "Index messages locally in an encrypted on-device store..." (#7249, 2026-07-30), "Feature: global search" (#7410, 2026-08-24), flag enabled (#7890, 2026-10-09). Its description reads "Only messages received while enabled are indexed" [6][22].
    - iOS: a Search tab (#5754, 2026-06-19) with messages (#5829, 2026-07-03), and `globalSearchEnabledV2` defaults to true [7][22].
    - The SDK's backfill goes back "~3 months" [25].
- **Missing in Element X:**
    - widgets and slash commands [14]; Android has a `SlashCommand` flag, off by default [6];
    - multi-account is still in development on both [6][9].

## 2. matrix-rust-sdk support for what Telement uses

The protocol details come from TELEMENT.md in this repository. The SDK facts are from the FFI sources on main and from the changelogs, read 2026-12-17 [25][30].

- **Image packs, reading.**
    - `Room::image_packs()` returns the packs usable in a room: first those enabled in `m.image_pack.rooms`, then the room's own, then those of its spaces (PR #7497, merged 2026-11-23) [26].
    - Only the stable names are read, with no legacy `im.ponies.*` [26]. It walks every joined ancestor space rather than the canonical space, and has no live updates [26].
    - `room_image_packs()` / `available_image_packs()` came in #7561 (2026-12-02) [26].
    - The FFI `ImagePackImage` has only `shortcode`, `url`, `body` and a typed `info` [30]. Telement's per-image emoji list (`dev.hloth.telement.emoji` inside `info`) would therefore not come through; this is my reading of the struct. It can still be read from raw state through `Room::state_events()`, which returns `content_json` [30].
- **Image packs, enabling.**
    - `Account::set_image_pack_enabled_globally()` (#7553) and `ImagePack::is_enabled_globally` (#7554), both merged 2026-11-25 [26].
    - I could not confirm whether these write `im.ponies.emote_rooms` as well, or keep MSC4377's `com.enovale.msc4377.order`. Telement writes both names and that order.
- **Stickers, sending.** `Timeline::send_sticker(body, url, info)` sends through the send queue, with local echo and the current thread (#7543, 2026-11-24) [26]. It takes no extra content, so a Telement sticker could not carry MSC4459's `com.beeper.msc4459.image_source_packs` or `dev.hloth.telement.snapshot` without an SDK change. The alternative, `Room::send_raw`, skips the send queue's retries and the local echo [27][30].
- **Custom fields on messages and media.**
    - `Timeline::send_with_extra_content` and `UploadParameters.extra_content_json` add top-level fields to messages and to uploaded media (#6812, merged 2026-07-30).
    - Objects merge recursively (#7136, 2026-09-28) [27].
    - This covers the circle flag and GIF fields on media.
    - Reading custom fields back: `latest_json()` returns "the full raw JSON string of the latest version of the event", and `debug_info` exposes `original_json` [30].
- **Round video (MSC4546).**
    - Ruma's `VideoMessageEventContent.circle` serializes as `org.interferolog.circle` [28].
    - matrix-sdk-ffi enables `unstable-msc4546` by default (#7402, merged 2026-11-02; released in 0.21.0 on 2026-12-17) [25][28][30].
    - Ruma reads only the unstable key, while Telement also reads the stable `m.circle` [28].
- **Animated images (MSC4230).** Ruma stabilized `is_animated` per Matrix 1.18 [32]. `Client::get_media_thumbnail(animated)` was added in #7503 [25].
- **Global account data.**
    - `Client::account_data(type)` and `set_account_data(type, json)` work for any type, so `dev.hloth.telement.recent_stickers`, `favorite_stickers` and `saved_gifs` are readable and writable [30].
    - `observe_account_data_event` only covers a fixed enum: m.direct, identity server, ignored users, push rules and secret storage. Custom types cannot be watched live through the FFI [30].
- **Custom room state.** `send_state_event_raw` and `state_events` / `subscribe_to_state_events` exist [30]. However, "for a custom event type this is empty unless that type is part of the sliding sync required_state" [30]. The room list requests `m.room.image_pack` [26], but nothing requests `im.ponies.room_emotes`, and I found no FFI setting to add types to required_state.
- **Pack rooms (MSC4476).**
    - `CreateRoomParameters` has no room type or creation content beyond `is_space` [30]. A Telement pack room needs `com.beeper.image_pack` and `dev.hloth.telement.shared_pack`, so it cannot be created through the FFI today.
    - Joined rooms' `RoomInfo` exposes only `is_space`. `RoomPreview` and space children do expose `RoomType::Custom` [30].
    - The room list filters (`RoomListEntriesDynamicFilterKind`) have no room-type filter [30], so hiding pack rooms from the chat list needs SDK work.
- **Custom msgtypes.** Sending works through `MessageType::Other { msgtype, body }` [30]. The timeline's default filter hides unknown msgtypes; PR #7512, which would let clients opt in, is still open [29]. Telement sends standard msgtypes, so this matters little.
- **Threads.** `TimelineFocus::Thread`, `ThreadListService`, and MSC4306 thread subscriptions [30].
- **Other Telement chat list needs:**
    - drafts: `save_composer_draft` / `load_composer_draft` / `clear_composer_draft`;
    - pinned and low priority: `set_is_favourite` / `set_is_low_priority`, with matching filters;
    - `set_unread_flag` and `mark_as_read` [30].
- **Recent emoji (a mismatch).**
    - The SDK uses `io.element.recent_emoji` (`add_recent_emoji` / `get_recent_emojis`) [30].
    - Element Web in this repository writes `m.recent_emoji` and reads `io.element.recent_emoji` only as legacy (`apps/web/src/settings/handlers/AccountSettingsHandler.ts`).
    - Telement's quick reactions are built from this history.
- **Search.** The `matrix-sdk-search` crate, a local index [31], plus `Client::run_search_backfill` [25].

## 3. The other routes

- **Element Classic.** The READMEs say Classic Android (MatrixSDK2, Kotlin) and Classic iOS (MatrixSDK, ObjC/Swift) are "still supported and receives security updates but no new features". The last releases were v1.6.66 on 2026-09-25 (Android) and v1.11.41 on 2026-09-24 (iOS) [33][34]. Both go out of the stores on 2026-12-31 [14]. They are not a viable base.
- **Flutter with matrix-dart-sdk (as FluffyChat does).**
    - FluffyChat is AGPL-3.0-or-later. Its latest tag is rc2.12.0-6 (2026-12-17). Its README lists custom emotes and stickers, voice messages, location sharing, Matrix RTC video calls, spaces, E2EE and key backup, and MDM configuration [35].
    - matrix-dart-sdk is AGPL-3.0-or-later, at v20.0.0 (2026-12-08), with E2EE through vodozemac via `flutter_vodozemac` [36].
    - A code search found its image-pack code (`lib/src/utils/image_pack_extension.dart`) matching `im.ponies.room_emotes` but not `m.image_pack.rooms` [36].
    - Trade-offs:
        - For: one codebase for both platforms. Flutter draws its own widgets, which suits a custom Telegram look that should match on both.
        - Against: none of Element X's calls, search index, notification extension or MSC4546 work carries over, and the Dart SDK's newer spec support is unconfirmed.
- **React Native.**
    - `@unomed/react-native-matrix-sdk` wraps the matrix-rust-sdk FFI through uniffi-bindgen-react-native. It is Apache-2.0, at 0.10.2 (2026-09-30), with 68 stars [37].
    - Using matrix-js-sdk instead is a problem because its Rust crypto ships as WebAssembly. A 2023 forum thread says Hermes lacks full WebAssembly support [38]; I could not confirm the current status.
    - Telement's React components render DOM elements, so they would not carry over to React Native; only some logic might.
- **Kotlin with Compose Multiplatform.**
    - Compose for iOS is stable since 1.8.0 (May 2025) [39].
    - SchildiChat Revenge is a Kotlin/Compose client on matrix-rust-sdk for desktop and Android, GPL-3.0, created 2025-11-25. It sends sticker packs and custom emotes with stable identifiers, and has threads [40]. It lists no iOS build.
    - I could not confirm that matrix-rust-components-kotlin works in an iOS Kotlin target.

## 4. Telegram for iOS and Android conventions, and how they differ from Telegram for macOS

- **Source code.** Telegram-iOS, Telegram-Android (GPL-2.0) and telegram-macos (GPL-2.0) are separate native codebases [53]. Telegram-iOS's README asks third-party apps to use their own api_id and not to use the Telegram name or the paper-plane logo [52].
- **Chat list.**
    - Folders "add tabs to your chat list" on all platforms [41][49].
    - On desktop and macOS, folders can also be a sidebar: the 2020-03-30 blog post [43], and the macOS strings "Tabs at the top" / "Tabs on the left" [50].
    - "Swipe a chat to archive it"; pin by holding a chat and choosing "Pin" [41].
    - Android has a setting, "Chat list swipe gesture", with the choices Pin, Read, Archive, Mute, Delete and Change Folder. Its archive hints read "Swipe left on the archive to hide it" and "Swipe down to see the archive" [48].
    - On iOS, swiping right on the chat list opens the story camera; Android uses a camera button instead [41].
    - Android moved to a bottom bar (chats, settings, profile and more) on 2026-02-09 [47].
    - iOS adopted Liquid Glass on 2026-01-03 [46], and on 2026-02-09 got a redesigned media viewer, new sticker and emoji pack preview panels, and new context menus [47].
    - On macOS, the swipe on the chat list is "Chat List Actions: Swipe Left or Right" [50].
- **Bubbles and tails.**
    - In Telegram-iOS, `messageBubbleArguments` draws the tail only on a lone message (`.none`) or the last message of a group (`.bottom`). The corners between grouped messages are smaller on the sender's side [51].
    - macOS has a "Chat view" choice between "Bubbles" and "Minimalist" [50].
    - iOS has a "Bubble Mode" switch, but it shows only when the server's app configuration allows a bubble-free mode [51].
    - I found no such option in the Android strings [48].
- **Composer and recording.**
    - The FAQ: "Tap and hold the microphone icon to record a voice message. Tap the icon once to switch to the camera and record a round video message. Swipe up while recording to lock it". It also lists pause and continue, trimming, the front flash and view-once [41].
    - "Slide to cancel" appears in both mobile apps' strings [48][49].
    - The mobile hint reads "Hold to record audio. Tap to switch to video." [49]. The macOS hint reads "Hold to record voice. Click to switch to video." [50].
    - Round video messages are up to one minute according to the 2017 post [42]. I could not confirm the current limit.
- **Sticker, emoji and GIF panel.**
    - "Tap the smiley icon next to the message field to open the panel with emoji, stickers and GIFs" [41].
    - iOS got separate tabs "just like on the Android, desktop and web apps" on 2022-08-12; the Stickers button turns into an Emoji button while typing [44].
    - Typing a single emoji shows matching stickers above the keyboard. The GIF tab searches Telegram's own catalog, and holding a GIF adds a caption or edits it [41].
    - Saved GIFs date from 2016 [45]. The Android sticker sections are "Recently Used" and "Favorites" [48].
    - On macOS, you swipe left or right to switch between the panel's tabs [50].
- **Reply and react.**
    - On mobile, "Swipe left on any message to reply to it." [48][49]. Double tap is the quick reaction: iOS says "DOUBLE TAP ON A MESSAGE TO REACT" [49], and Android calls the setting "Quick Reactions" [48].
    - On macOS, "Fast Reply" is "Double Click", and the reply gesture is "Swipe From Right To Left" [50].
    - So Telement's double-click-to-reply, taken from Telegram for macOS, becomes double-tap-to-react on mobile.

## 5. What I could not confirm

- Whether matrix-dart-sdk supports native sliding sync, or the stable image pack names (code search is incomplete).
- Current Hermes WebAssembly support.
- Whether `set_image_pack_enabled_globally` keeps MSC4377 order or writes the legacy name.
- The Telegram mobile media viewer's gestures, such as swipe to dismiss; I found no source.
- The current length limit for round videos.
- The tabs in Telegram iOS's bottom bar.
- Whether matrix-rust-components-kotlin can target iOS.
- That Element X has no hidden wallpaper or circle code: I searched file names and GitHub code search, which may miss some.

## References

- [1] https://github.com/element-hq/element-x-android, README and releases, read 2026-12-17 (v26.12.3, 2026-12-17)
- [2] https://github.com/element-hq/element-x-ios, README and releases, read 2026-12-17 (release/26.12.3, 2026-12-17)
- [3] https://github.com/element-hq/element-x-ios/blob/develop/docs/FORKING.md, read 2026-12-17
- [4] https://github.com/element-hq/element-x-android/blob/develop/plugins/src/main/kotlin/config/BuildTimeConfig.kt and appconfig/ApplicationConfig.kt, read 2026-12-17
- [5] https://github.com/element-hq/element-x-android/blob/develop/.gitmodules, read 2026-12-17
- [6] https://github.com/element-hq/element-x-android/blob/develop/libraries/featureflag/api/src/main/kotlin/io/element/android/libraries/featureflag/api/FeatureFlags.kt, read 2026-12-17
- [7] https://github.com/element-hq/element-x-ios/blob/develop/ElementX/Sources/Application/Settings/AppSettings.swift, read 2026-12-17
- [8] https://github.com/element-hq/element-x-android/blob/develop/CHANGES.md, read 2026-12-17
- [9] https://github.com/element-hq/element-x-ios/blob/develop/CHANGES.md, read 2026-12-17
- [10] https://github.com/element-hq/element-x-ios/pull/6503 (2026-11-12), /pull/6561 (2026-11-26), /pull/6567 (2026-11-27), /pull/6565 (2026-12-03)
- [11] https://github.com/element-hq/element-x-android/blob/develop/docs/element_call.md, read 2026-12-17
- [12] https://github.com/element-hq/element-x-android/tree/develop/libraries/pushproviders (FirebaseConfig.kt, UnifiedPushConfig.kt), read 2026-12-17
- [13] https://github.com/element-hq/sygnal (pushed 2026-12-16); https://github.com/matrix-org/sygnal (archived)
- [14] https://docs.element.io/latest/element-server-suite-pro/migration/classic-to-pro-mobile-apps-faq/, read 2026-12-17
- [15] https://docs.element.io/latest/element-server-suite-pro/migration/, read 2026-12-17
- [16] https://element.io/blog/spaces-has-landed-on-element-x/ (2026-03-30)
- [17] https://element.io/blog/element-x-and-pro-updates-a-glimpse-into-the-future/ (2025-11-12)
- [18] https://matrix.org/blog/2024/11/14/moving-to-native-sliding-sync/ (2024-11-14)
- [19] https://github.com/SchildiChat/schildichat-android-next and its FEATURES.md, read 2026-12-17
- [20] https://github.com/tchapgouv/tchap-x-ios, https://github.com/tchapgouv/tchap-x-android, read 2026-12-17
- [22] Element X pull requests: android #6741 (2026-05-11), #7249 (2026-07-30), #7410 (2026-08-24), #7890 (2026-10-09), #5462 (2025-10-06); ios #5498 (2026-04-27), #5754 (2026-06-19), #5829 (2026-07-03), #6526 and #6633 (2026-12-04)
- [23] https://github.com/element-hq/element-x-android/issues/6844, /issues/4125, /issues/4162, read 2026-12-17
- [24] https://github.com/matrix-org/matrix-rust-sdk (Apache-2.0), read 2026-12-17
- [25] https://github.com/matrix-org/matrix-rust-sdk/blob/main/bindings/matrix-sdk-ffi/CHANGELOG.md (0.21.0, 2026-12-17)
- [26] https://github.com/matrix-org/matrix-rust-sdk/pull/7497 (2026-11-23), /7543 (2026-11-24), /7553 and /7554 (2026-11-25), /7561 (2026-12-02)
- [27] https://github.com/matrix-org/matrix-rust-sdk/pull/6812 (2026-07-30), /7136 (2026-09-28)
- [28] https://github.com/matrix-org/matrix-rust-sdk/pull/7402 (2026-11-02); https://github.com/ruma/ruma/blob/main/crates/ruma-events/src/room/message/video.rs, read 2026-12-17
- [29] https://github.com/matrix-org/matrix-rust-sdk/pull/7512 (open, read 2026-12-17)
- [30] https://github.com/matrix-org/matrix-rust-sdk/tree/main/bindings/matrix-sdk-ffi/src (timeline/mod.rs, room/mod.rs, client.rs, room/image_packs.rs, room_list.rs, room/room_info.rs, room_preview.rs, ruma.rs) and Cargo.toml, read 2026-12-17
- [31] https://github.com/matrix-org/matrix-rust-sdk/tree/main/crates/matrix-sdk-search, read 2026-12-17
- [32] https://github.com/ruma/ruma/blob/main/crates/ruma-events/CHANGELOG.md, read 2026-12-17
- [33] https://github.com/element-hq/element-android (v1.6.66, 2026-09-25)
- [34] https://github.com/element-hq/element-ios (v1.11.41, 2026-09-24)
- [35] https://github.com/krille-chan/fluffychat (rc2.12.0-6, 2026-12-17)
- [36] https://github.com/famedly/matrix-dart-sdk (v20.0.0, 2026-12-08)
- [37] https://github.com/unomed-dev/react-native-matrix-sdk (0.10.2, 2026-09-30)
- [38] https://clojurians-log.clojureverse.org/cljsrn/2023-07-25 (2023-07-25)
- [39] https://blog.jetbrains.com/kotlin/2025/05/compose-multiplatform-1-8-0-released-compose-multiplatform-for-ios-is-stable-and-production-ready/ (May 2025)
- [40] https://github.com/SchildiChat/schildi-revenge, read 2026-12-17
- [41] https://telegram.org/faq, read 2026-12-17
- [42] https://telegram.org/blog/video-messages-and-telescope (2017-05-18)
- [43] https://telegram.org/blog/folders (2020-03-30)
- [44] https://telegram.org/blog/telemoji (2022-08-12)
- [45] https://telegram.org/blog/gif-revolution (2016-01-04)
- [46] https://telegram.org/blog/new-design-ai-summaries (2026-01-03)
- [47] https://telegram.org/blog/crafting-android-design-and-more (2026-02-09)
- [48] https://github.com/TelegramMessenger/Telegram-Android/blob/master/TMessagesProj/src/main/res/values/strings.xml, read 2026-12-17
- [49] https://github.com/TelegramMessenger/Telegram-iOS/blob/master/Telegram/Telegram-iOS/en.lproj/Localizable.strings, read 2026-12-17
- [50] https://github.com/TelegramMessenger/telegram-macos/blob/master/Telegram-Mac/en.lproj/Localizable.strings, read 2026-12-17
- [51] https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/TelegramPresentationData/Sources/ChatMessageBubbleImages.swift and submodules/SettingsUI/Sources/Themes/ThemeSettingsController.swift, read 2026-12-17
- [52] https://github.com/TelegramMessenger/Telegram-iOS (README), read 2026-12-17
- [53] https://telegram.org/apps, read 2026-12-17
- [54] element-x-android develop tree (git/trees API), read 2026-12-17
- [55] element-x-ios develop tree (git/trees API), read 2026-12-17
- [56] https://github.com/element-hq/element-x-ios/blob/develop/project.yml; https://github.com/element-hq/element-x-android/blob/develop/gradle/libs.versions.toml; https://github.com/element-hq/matrix-rust-components-swift (Apache-2.0), read 2026-12-17
- [57] https://github.com/element-hq/element-x-android/blob/develop/features/home/impl/src/main/kotlin/io/element/android/features/home/impl/filters/RoomListFilter.kt, read 2026-12-17

Reference [21] is not used in the report.

### Repository sources

- [TELEMENT.md](../TELEMENT.md) (the protocol identifiers)
- [AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts) (the recent emoji types)

Nothing in the repository was edited.
