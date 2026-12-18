# Foundations

This area covers what every other area builds on: the product rule and the fork's principles, Telement's identity
(name, app ID, URL scheme, icon, links, version, license and build-time keys), what Telement removed from Element
(analytics, crash and bug reporting), its English wording and translation keys, and the design system: the Telegram blue
accent laid over Compound's tokens, color roles, floating surfaces, type, radii, spacing, icons, shadows and motion, the
shared controls (menus, dialogs, fields, search fields, buttons, switches, letter avatars, empty states and toasts),
themes, focus, keyboard, cursors, text selection, reduced motion, right to left and emoji artwork. The main Telegram
reference is Telegram for macOS: its Day and Night themes, the accent #2481cc and #2ea6ff, 28px menu rows, flat text
buttons in dialogs, filled switches, gradient letter avatars and the centered search field. Telegram for iOS and Android
are the references for touch.

Values are CSS custom properties. `--cpd-*` names are Compound's (compound-design-tokens 11.3.0 and compound-web 10.8.0
in this tree) and `--tl-*` names are Telement's, all in
[tokens.css](../packages/shared-components/src/telement/tokens.css). Element X builds on Compound too: `compound-ios` is
a local package of element-x-ios and `libraries/compound` a module of element-x-android (both read 2026-12-17), so a
port can keep Compound's role names and repoint them as described here. A value applies to all four themes (light, dark,
light high contrast, dark high contrast) unless an entry says otherwise.

### TL-FND-001 Product goal and parity rule

**What:** Telement is Element Web and Element Desktop restyled and extended after Telegram's UX and UI. A port is
upstream Element plus every Telement change in these documents, and nothing else.

**Behavior:**

- The reference client is Telegram for macOS. Telegram for Android and iOS, Telegram Desktop (Windows and Linux) and
  Telegram Web are used where they fit better.
- Telement adds to Element without rewriting it and keeps every Element feature. It changes, hides or removes one only
  when it conflicts with something Telement builds, and records each case in TELEMENT.md's decision log.
- The baseline is the upstream release Telement last merged: Element Web `v1.12.37-rc.1`, merged on 2026-12-10, shipped
  as Telement 1.12.37-1. Anything these documents don't describe behaves as in that Element release.
- Upstream bugs Telement didn't cause are fixed upstream, not in Telement (2026-11-16). Example: the map in a reply's
  quote has no attribution, in Element and in Telement.
- The pointer gestures in these documents (right-click, double-click, hover, open as the button goes down) need touch
  equivalents; each entry's mobile notes name them.

**Settings:** None.

**Desktop reference:** [TELEMENT.md › Telement](../TELEMENT.md#telement) (lines 1-13);
[TELEMENT.md › Open questions](../TELEMENT.md#open-questions); decision log 2026-11-10 "Keep all Element features",
2026-11-16 "Upstream bugs Telement didn't cause are fixed upstream".

**Mobile notes:**

- Element X (Android: Jetpack Compose; iOS: SwiftUI; both on matrix-rust-sdk) is the natural base. "Keeps every Element
  feature" needs a decision per platform: Element X lacks some of Element Web's features (widgets, slash commands,
  multi-account; threads are off by default in Labs), so the owner should say whether the mobile baseline is Element X's
  feature set or Element Web's.
- Telegram for Android and iOS are the UX references on touch. Where they differ from Telegram for macOS (for example,
  double-click replies on macOS but double tap reacts on mobile, and swipe left replies), the entry says so.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-002 Fork principles: delete what Telement replaces, hardcode Telement's choices

**What:** The rules Telement follows when it changes upstream code, which a port follows on its own upstream.

**Behavior:**

- Remove what Telement doesn't use: when Telement replaces or drops an upstream feature, its code and tests are
  deleted, never hidden behind a switch, a flag or a config key. Analytics, metrics and anything that contacts Element's
  servers go the same way.
- Hardcode Telement's choices instead of offering settings or config defaults: chat list message previews always on,
  no room list sections, GIF search on wherever the build has a GIPHY key, no analytics. Bubbles are the default message
  layout (the layout setting stays).
- Touch no more than the change needs: no reformatting, reordering or renaming of upstream code around a change.
- Telement's own code lives in `telement` folders; its strings use `telement|…` keys; its English for upstream strings
  lives in an overrides file, never in upstream's English file (TL-FND-019, TL-FND-020).
- Every upstream merge is reviewed by hand, so unused code isn't kept to make merges easier (decision 2026-11-11).

**Settings:** None.

**Desktop reference:** [TELEMENT.md › Changing upstream code](../TELEMENT.md#changing-upstream-code) rules 1-6; decision
log 2026-11-11 "Unused upstream code is deleted, not isolated; Telement's choices are hardcoded".

**Mobile notes:**

- Apply the same rules to an Element X fork: delete replaced features instead of flagging them off, and add no toggles
  for the choices above.
- Keep Telement code in its own modules and folders (for example a `telement` Gradle module group on Android and a
  `Telement` source folder on iOS) so upstream merges stay cheap. Tchap X and SchildiChat Next are long-lived Element X
  forks that keep merging upstream (research §1.3).
- Element X ships feature flags and Labs (`FeatureFlags.kt`, `AppSettings.swift`); turn on what Telement needs in code
  rather than leaving it to a Labs switch.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-003 Design rules carried over from the Matrogram review

**What:** Lessons from Matrogram, an earlier Telegram-style fork (15 commits on Element 1.11.102), that keep Telement
usable with a keyboard, a screen reader and touch.

**Behavior:**

- Never delete the message action bar or the chat row hover menus: they are the keyboard and touch path to reply,
  react and edit. Restyle them instead. (Telement hides the action bar on hover but keeps it on keyboard focus, see the
  timeline area.)
- Never remove encryption indicators or presence badges without showing them elsewhere.
- Never replace the voice recorder with the video recorder.
- No untranslated strings and no new file without a copyright header.
- Never add Telegram's wallpaper images without a source and license notice.
- Recorded but not built: a tooltip with the shortcode on each emoji in the emoji picker.

**Settings:** None.

**Desktop reference:** [TELEMENT.md › Matrogram review](../TELEMENT.md#matrogram-review); the emoji cell the tooltip
would go on: [Emoji.tsx](../packages/shared-components/src/core/EmojiPicker/Emoji.tsx).

**Mobile notes:**

- On touch, the paths to reply, react and edit are the long-press menu and swipe to reply; keep both, and also expose
  reply, react and edit as accessibility custom actions on each message (`UIAccessibilityCustomAction` or SwiftUI
  `accessibilityAction(named:)`; Compose `semantics { customActions = … }`) so VoiceOver and TalkBack users reach them.
- The shortcode tooltip maps to a long-press preview in the emoji picker, which Telegram's mobile pickers don't have.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-004 App identity: app ID, product name and URL scheme

**What:** Telement installs and runs beside Element, with its own app ID, name, URL scheme and data folder.

**Behavior:**

- App ID `dev.hloth.telement`, product name Telement, Linux package `telement-desktop`, description "Telement: a
  Telegram-style Matrix client based on Element".
- One URL scheme, `dev.hloth.telement`, for OAuth callbacks and deep links. Upstream Desktop always registered
  `element://` too, whatever the build variant said; Telement registers only the variant's schemes, and a second scheme
  in a variant would count as the legacy `scheme://` form, which Telement doesn't have.
- Single sign-on in the browser (SSO or CAS, on a homeserver without OAuth login) returns to the app through the scheme
  Desktop reports, as OAuth login does (2026-12-17). Upstream's web app hardcoded `element://`, which Telement doesn't
  register, so the browser had no app to return to.
- Unpackaged runs (`pnpm start` in `apps/desktop`) still use Element's built-in scheme `io.element.desktop`, which
  doesn't match Telement's `client_uri`, so OAuth login is tested with a packaged build.
- Electron derives the data folder from the product name: `~/Library/Application Support/Telement` on macOS,
  `%APPDATA%\Telement` on Windows. `pnpm start` in `apps/desktop` uses it too, so it never opens Element Desktop's data.
- Installer metadata: author Viktor Shchelochkov <hi@hloth.dev>, homepage https://telement.hloth.dev, repository
  https://git.hloth.dev/telement/telement-desktop, license AGPL-3.0-only.
- macOS permission prompts: camera "Telement uses the camera for video messages and calls."; microphone "Telement uses
  the microphone for voice and video messages and calls."
- Known gap: the `ELEMENT_PROFILE_DIR` environment variable is shared with Element Desktop; when it is set, both apps
  use the same profile folder.

**Data and interop:**

- `apps/desktop/telement/release/build.json`:
  `{ "appId": "dev.hloth.telement", "name": "telement-desktop", "productName": "Telement", "description": "Telement: a
  Telegram-style Matrix client based on Element", "protocols": ["dev.hloth.telement"] }`.
- OAuth: the scheme must be the reverse-DNS form of the registered `client_uri` host (`https://telement.hloth.dev`),
  or the homeserver rejects the client registration and login fails (TL-SEC-001).
- Other clients see nothing of this, except the client name and URL recorded by the Sessions toggle (TL-SEC-009).

**Settings:** None.

**Desktop reference:** [build.json](../apps/desktop/telement/release/build.json),
[package.json](../apps/desktop/package.json), [protocol.ts](../apps/desktop/src/protocol.ts),
[packaging.ts](../apps/desktop/telement/packaging.ts),
[ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (SSO return scheme); tests in
[variant.test.ts](../apps/desktop/src/telement/variant.test.ts)
("does not claim Element's identity or URL schemes", "OAuth client metadata"),
[ElectronPlatform.test.ts](../apps/web/src/vector/platform/ElectronPlatform.test.ts) ("returns from single sign-on in
the browser through the scheme the desktop app registers"), [protocol.test.ts](../apps/desktop/src/protocol.test.ts)
("should handle legacy SSO URIs in the build's own scheme when it has no legacy scheme");
[TELEMENT.md › What makes it Telement](../TELEMENT.md#what-makes-it-telement),
[Known gaps](../TELEMENT.md#known-gaps); decision log 2026-11-10 "Desktop app ID is `dev.hloth.telement`".

**Mobile notes:**

- Android `applicationId` and the iOS bundle ID are `dev.hloth.telement`; iOS extensions take suffixes of it (for
  example the notification service extension). Never use Element's IDs, such as `io.element.android.x`.
- Element X's fork surface (research §1.3): on Android `APPLICATION_ID`, `APPLICATION_NAME` and the OAuth client URL
  path in `plugins/src/main/kotlin/config/BuildTimeConfig.kt`; on iOS `APP_DISPLAY_NAME`, `APP_GROUP_IDENTIFIER`,
  `BASE_BUNDLE_IDENTIFIER` and `DEVELOPMENT_TEAM` in `app.yml`, then `xcodegen`.
- Register the same `client_uri` (`https://telement.hloth.dev`) and a redirect URI with the `dev.hloth.telement` scheme.
  Element X's iOS fork guide also wants every host in `OIDCConfiguration` on one domain, which must serve
  `apple-app-site-association` listing the app under `webcredentials`. Universal links and Android App Links need the
  same domain to list `dev.hloth.telement` under `applinks` and in `.well-known/assetlinks.json`. Telement's web build
  ships neither file: Element's copies, which listed only Element's apps, are deleted (TL-FND-007).
- A separate app ID needs its own push gateway and credentials (TL-NTF-016).
- Reuse the macOS prompt texts for `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`.

**Priority:** P0 (a scheme that doesn't match `client_uri` breaks OAuth login)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-005 Brand name and wording

**What:** The app calls itself Telement everywhere; Element is named only where Element's apps or pages are the useful
pointer, and then the text says any Matrix client works.

**Behavior:**

- The default `brand` is Telement, so every `%(brand)s` string says Telement.
- The page title, `apple-mobile-web-app-title`, `application-name` and the web manifest's `name` and `short_name` are
  Telement. Without JavaScript: "Sorry, Telement requires JavaScript to be enabled."
- Startup errors: "Your Telement is misconfigured" with "Your Telement configuration contains invalid JSON. Please
  correct the problem and reload the page." The mobile guide's config error is headed "Error loading Telement". The
  static pages say "Telement can't load" and "Something went wrong and Telement was unable to load."; the incompatible
  browser page links "Go to telement.hloth.dev".
- The browser console's developer note: "If you know what you're doing, Telement is open-source, be sure to check out
  its source code (https://git.hloth.dev/telement/telement-desktop) and contribute!"
- Upstream strings that hardcoded "Element" moved to `telement|…` keys; other languages show those in English until
  Telement has translations.
- Kept as Element's: "Element Call" (a product name), Element X in the mobile prompts (TL-FND-007) and Element's help
  pages (TL-FND-006).
- The name stays Telement although Element's trademark policy discourages names that incorporate its marks (decision
  2026-11-11).

**Data and interop:** config `brand: "Telement"` (SdkConfig defaults and Desktop's config). Strings
`telement|error|misconfigured`, `telement|error|invalid_json`, `telement|console_dev_note`. Other clients see nothing.

**Settings:** a deployment's `config.json` may set `brand`.

**Desktop reference:** [SdkConfig.ts](../apps/web/src/SdkConfig.ts), [index.ts](../apps/web/src/vector/index.ts),
[mobile_guide/index.ts](../apps/web/src/vector/mobile_guide/index.ts), [index.html](../apps/web/src/vector/index.html),
[unable-to-load.html](../apps/web/src/vector/static/unable-to-load.html),
[incompatible-browser.html](../apps/web/src/vector/static/incompatible-browser.html),
[MatrixChat.tsx](../apps/web/src/components/structures/MatrixChat.tsx) (console note),
[manifest.json](../apps/web/res/manifest.json); [TELEMENT.md › Branding](../TELEMENT.md#branding),
[Element trademarks](../TELEMENT.md#element-trademarks); decision log 2026-11-11.

**Mobile notes:**

- Display name Telement (iOS `CFBundleDisplayName`, Android app label). Element X takes in-app names from `appconfig/`
  on Android and `APP_DISPLAY_NAME` on iOS; also search its strings for a hardcoded "Element X".
- Telegram-iOS's README asks third-party apps not to use the Telegram name or the paper-plane logo; Telement uses
  neither.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-006 Links: Telement site, repository and Element help

**What:** The app's own links go to Telement's site and repository; help links stay with Element's help pages.

**Behavior:**

- The logo links to https://telement.hloth.dev.
- The login footer has a "Source code" link to https://git.hloth.dev/telement/telement-desktop, which the console note
  names too.
- "Use Telement Desktop" and download prompts link to https://git.hloth.dev/telement/telement-desktop/releases (since
  2026-12-15), with `vector-icons/1024.png` as their logo.
- Link previews of the web app (`og:image`) use https://telement.hloth.dev/logo.png; Element's `opengraph.png` is
  deleted. The OAuth logo is the same URL, which serves `apps/web/res/vector-icons/1024.png`; the site root still
  returns 404.
- Help links still go to Element's help pages, which describe the same features: `help_url` https://element.io/help,
  `help_encryption_url` https://element.io/help#encryption, `help_key_storage_url`
  https://element.io/help#encryption5.
- `web_base_url` keeps Element's default (app.element.io) until Telement hosts its own; it is used for Jitsi widget
  links and links copied from inside the app.
- Nothing links to Element's issue tracker (since 2026-12-17). The last such link was the "submit a bug report" link
  under a room or space that can't be opened, which went to `feedback.new_issue_url`
  (https://github.com/vector-im/element-web/issues/new/choose). That message now only names the error code, and no
  link replaces it until Telement has its own issue tracker (TL-FND-017).

**Data and interop:** config `branding.logo_link_url`, `help_url`, `help_encryption_url`, `help_key_storage_url`,
`desktop_builds`; constants `TELEMENT_SOURCE_URL` and `TELEMENT_RELEASES_URL`; string
`telement|auth_footer|source_code` ("Source code"). The `feedback` config (`existing_issues_url`, `new_issue_url`) is
removed, and nothing reads it if a deployment still sets it (TL-DAT-014). Other clients see nothing.

**Settings:** None (deployment config only).

**Desktop reference:** [sourceUrl.ts](../apps/web/src/telement/sourceUrl.ts),
[SdkConfig.ts](../apps/web/src/SdkConfig.ts),
[AuthFooter.tsx](../apps/web/src/components/views/auth/AuthFooter.tsx),
[webpack.config.ts](../apps/web/webpack.config.ts) (`og_image_url`),
[RoomPreviewBar.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.tsx); test
[SdkConfig.test.ts](../apps/web/src/SdkConfig.test.ts) ("has no issue tracker, which would be Element's");
[TELEMENT.md › Branding](../TELEMENT.md#branding), [OAuth login](../TELEMENT.md#oauth-login),
[Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) (Bug reports and feedback, Config keys).

**Mobile notes:**

- Use the same URLs. Put the source code link in the app's About screen; it also serves the AGPL's source offer
  (TL-FND-013).
- Repoint Element X's own links (help, terms, privacy, bug report) the same way: help to Element's help pages, no
  Element terms or privacy links (TL-FND-009), no bug report URL (TL-FND-017).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-007 Download and mobile prompts point to Telement Desktop and other Matrix clients

**What:** Telement has no mobile app yet, so every prompt aimed at phones recommends Element X or any Matrix client,
and desktop download prompts point to Telement's releases.

**Behavior:**

- The mobile guide (`/mobile_guide/`, shown to mobile browsers) is titled "Telement Mobile Guide" and headed "Use Matrix
  on your phone.", or "Join <server> with a Matrix client" when a server is known. Its text: "Telement doesn't work in
  mobile browsers and has no mobile app yet. Use Element X, or any other Matrix client." with a link to
  https://matrix.org/ecosystem/clients/. Its first step, "Download Element X", links Element X's App Store, Google
  Play and F-Droid pages; its sign-in button still opens Element X through `https://mobile.element.io/element`, with
  `?account_provider=<server name>` when the server is known. The logo is 32×32 with the alt text "Telement Logo", and
  the page imports Telement's tokens for the accent.
- The toast in iOS and Android browsers keeps Element's title and button and says "%(brand)s doesn't fully work in
  mobile browsers. For a better experience, use a Matrix client for your phone, such as Element X."; its button opens
  the mobile guide.
- The incompatible browser page says "Use a Matrix client on your phone instead" (or "Or use a Matrix client on your
  phone" after the desktop option).
- Login with a QR code says "Open your Matrix client on your mobile device" (or "…on your other device").
- Element X is the only Element app Telement names (2026-12-17). Removed from upstream: the mobile guide's
  `mobile_guide_app_variant` config (Element Classic or Element Pro) and its `mobile-apps.ts`; the Element Classic App
  Store banner (`apple-itunes-app app-id=id1083446067`) on the static error pages; the web manifest's
  `related_applications` (Element Classic on Play, F-Droid and the App Store); and the files that tied the web app's
  domain to Element's apps, `apple-app-site-association` and `.well-known/assetlinks.json`, which Desktop no longer
  packs either, not even the copies that earlier web builds left in their build folder (TL-NTF-008). Only the mobile
  guide keeps an App Store banner, Element X's (`app-id=id1631335820`). A test fails if a file the web app ships names
  Element Classic or Element Pro (`id1083446067`, `im.vector.app`, `id6502951615`, `io.element.enterprise`).

**Data and interop:**

- `desktop_builds`: `available` true, `logo` `vector-icons/1024.png`; `url`, `url_macos`, `url_win64`, `url_win64arm`
  and `url_linux` all https://git.hloth.dev/telement/telement-desktop/releases.
- `mobile_builds`: `ios` https://apps.apple.com/app/element-x-secure-chat-call/id1631335820, `android`
  https://play.google.com/store/apps/details?id=io.element.android.x, `fdroid`
  https://f-droid.org/packages/io.element.android.x.
- Strings `telement|mobile_guide|toast_description`, `telement|incompatible_browser|use_mobile_heading`,
  `…|use_mobile_heading_after_desktop`, `telement|qr_code_login|open_matrix_client`,
  `…|open_matrix_client_other_device`.

**Settings:** None (deployment config only).

**Desktop reference:** [SdkConfig.ts](../apps/web/src/SdkConfig.ts),
[mobile_guide/index.html](../apps/web/src/vector/mobile_guide/index.html),
[mobile_guide/index.ts](../apps/web/src/vector/mobile_guide/index.ts),
[MobileGuideToast.ts](../apps/web/src/toasts/MobileGuideToast.ts),
[ErrorView.tsx](../apps/web/src/async-components/structures/ErrorView.tsx),
[LoginWithQRFlow.tsx](../apps/web/src/components/views/auth/LoginWithQRFlow.tsx),
[manifest.json](../apps/web/res/manifest.json); tests
[mobile_guide/index.test.ts](../apps/web/src/vector/mobile_guide/index.test.ts) ("offers Element X, which signs in to
the configured server"),
[mobile_guide/index.test.browser.ts](../apps/web/src/vector/mobile_guide/index.test.browser.ts),
[elementApps.test.ts](../apps/web/src/telement/elementApps.test.ts) ("are named only as Element X, which Telement
recommends, in the files the web app ships"), [webapp.test.ts](../apps/desktop/src/telement/webapp.test.ts) ("takes
only the bundle that index.html loads of the bundles of earlier builds"), Playwright `mobile-guide/mobile-guide.spec.ts`
(one screenshot, Element X's guide);
[TELEMENT.md › Branding](../TELEMENT.md#branding) (Downloads, 2026-12-17); decision log 2026-11-11; commit "Name no
Element app but Element X: drop Element Classic's and Element Pro's store links, banners and app links".

**Mobile notes:**

- Port TODO once the apps exist: repoint `mobile_builds`, the mobile guide's `apple-itunes-app` tag, its store badges
  and text, and the strings above to Telement's apps; add the manifest's `related_applications` for them; serve
  `apple-app-site-association` and `assetlinks.json` listing `dev.hloth.telement` (TL-FND-004); and decide whether the
  mobile guide's sign-in button opens Telement through its own universal link or app link.
- The mobile apps themselves never show these prompts.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-008 App icon, logos and Element trademarks

**What:** Telement's own icon, a white "T" on a blue gradient, everywhere Element's logo was.

**Behavior:**

- Artwork on a 1024 grid: a vertical linear gradient from `#3CB4F0` (top) to `#1D8BCB` (bottom), and a white `#FFFFFF`
  "T" of two rounded bars, 480×120 at (272, 272) and 120×480 at (452, 272), both with `rx` 60.
- `telement/branding/generate-icons.sh` renders every icon from `icon.svg` (needs `rsvg-convert` and ImageMagick 7) and
  overwrites upstream's files in place:
    - `apps/desktop/build/icon.icon/Assets/telement.png`: full square, 1024px (macOS Icon Composer, which masks it);
    - `install-spinner.gif` (round, 320px), `icon.png` (round, 512px), `icon.ico` (round, 256, 128, 64, 48, 32, 24
      and 16px);
    - `apps/web/res/vector-icons/{24,120,144,152,180,512,1024}.png` and `element-app-logo.png` (round, 320px);
    - both `element-logo.svg` files (the web theme's and the mobile guide's): the SVG with its square background
      replaced by a circle of radius 512.
- Round icons have transparent corners; only the macOS icon is a full square.
- The static error pages embed the logo inline. The favicon's unread badge is drawn over `vector-icons/144.png` (its
  screenshot baselines still show Element's icon). The web manifest's `theme_color` is `#ffffff` (Element's was
  `#76CFA6`).
- Element's trademark policy forbids altered or confusingly similar Element logos (so no recolored Element logo) and
  Element marks in app names; the AGPL covers copyright only (section 7(e) lets licensors withhold trademark rights).

**Data and interop:** config `branding.auth_header_logo_url` `vector-icons/1024.png` (Desktop). The OAuth `logo_uri`
https://telement.hloth.dev/logo.png serves the 1024px icon and must be uploaded again when the icon changes.

**Settings:** None.

**Desktop reference:** [icon.svg](../telement/branding/icon.svg),
[generate-icons.sh](../telement/branding/generate-icons.sh), [icon.json](../apps/desktop/build/icon.icon/icon.json),
[manifest.json](../apps/web/res/manifest.json); test [favicon.test.browser.ts](../apps/web/src/favicon.test.browser.ts);
[TELEMENT.md › Icons](../TELEMENT.md#icons), [Element trademarks](../TELEMENT.md#element-trademarks),
[Branding](../TELEMENT.md#branding); decision log 2026-11-11 "The app icon is the white "T" on a blue gradient".

**Mobile notes:**

- Android: an adaptive icon with the gradient as background layer and the white "T" as foreground, kept inside the
  66dp safe zone of the 108dp canvas; a monochrome layer (the "T") for themed icons; a white "T" silhouette as the
  notification's small icon.
- iOS: a full-square 1024px icon rendered from the same SVG (iOS masks it). Decide the dark and tinted variants (for
  example the gradient kept in dark, the "T" alone when tinted).
- Never ship Element X's icon. Add the icon script's outputs for both platforms to `generate-icons.sh` so one SVG stays
  the source.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-009 Default client configuration

**What:** The config embedded in Telement Desktop keeps Element's homeserver and service defaults and drops what
reports to Element.

**Behavior:**

- Kept: the matrix.org homeserver, named by both `default_server_name` and `default_server_config`. The first is
  deprecated and logs a console warning on every start, but without it a start with no session and no network shows
  `matrix-client.matrix.org` on the login page instead of matrix.org.
- Kept: Element's identity server (`vector.im`), the Scalar integration manager, the room directory servers matrix.org
  and gitter.im, presence turned off for matrix.org, and video rooms with Element Call video rooms on.
- Compared with Element's Desktop config, dropped: `bug_report_endpoint_url` (so no "submit debug logs"),
  `uisi_autorageshake_app`, `posthog`, `show_labs_settings` (the default is already false), Element's
  `terms_and_conditions_links` and `privacy_policy_url`, `setting_defaults` (`RustCrypto.staged_rollout_percent` 60)
  and `map_style_url`, Element's MapTiler key.
- Without a map key, location maps render only on homeservers that advertise a tile server (`m.tile_server` in
  `.well-known`).
- `update_base_url` points at Forgejo's latest release API (TL-NTF-004). Added: `branding` and `oidc_metadata`.
- On Desktop, a `config.json` in the profile folder is applied over the embedded config.

**Data and interop:** `apps/desktop/telement/release/config.json`:

```json
{
    "default_server_name": "matrix.org",
    "default_server_config": {
        "m.homeserver": { "base_url": "https://matrix-client.matrix.org" },
        "m.identity_server": { "base_url": "https://vector.im" }
    },
    "brand": "Telement",
    "update_base_url": "https://git.hloth.dev/api/v1/repos/telement/telement-desktop/releases/latest",
    "branding": {
        "auth_header_logo_url": "vector-icons/1024.png",
        "logo_link_url": "https://telement.hloth.dev"
    },
    "oidc_metadata": { "client_uri": "https://telement.hloth.dev", "logo_uri": "https://telement.hloth.dev/logo.png" },
    "integrations_ui_url": "https://scalar.vector.im/",
    "integrations_rest_url": "https://scalar.vector.im/api",
    "integrations_widgets_urls": [
        "https://scalar.vector.im/_matrix/integrations/v1",
        "https://scalar.vector.im/api",
        "https://scalar-staging.vector.im/_matrix/integrations/v1",
        "https://scalar-staging.vector.im/api",
        "https://scalar-staging.riot.im/scalar/api"
    ],
    "room_directory": { "servers": ["matrix.org", "gitter.im"] },
    "enable_presence_by_hs_url": { "https://matrix.org": false, "https://matrix-client.matrix.org": false },
    "features": { "feature_video_rooms": true, "feature_element_call_video_rooms": true }
}
```

The full list of config keys Telement added, changed and removed is TL-DAT-014.

**Settings:** the embedded `config.json`; Desktop users may add a `config.json` to their profile folder.

**Desktop reference:** [release/config.json](../apps/desktop/telement/release/config.json) against
[element.io/release/config.json](../apps/desktop/element.io/release/config.json),
[SdkConfig.ts](../apps/web/src/SdkConfig.ts); tests in [variant.test.ts](../apps/desktop/src/telement/variant.test.ts)
("does not fall back to Element's terms or privacy links", "does not use Element's map_style_url", "names the
homeserver matrix.org even when an offline start can't look it up, like Element's config"); [TELEMENT.md › What makes it
Telement](../TELEMENT.md#what-makes-it-telement), [Open questions](../TELEMENT.md#open-questions); decision log
2026-11-11, 2026-11-16.

**Mobile notes:**

- Ship the same defaults in the build config: Element X keeps them in `BuildTimeConfig.kt` and `appconfig/` (Android)
  and `AppSettings.swift` (iOS).
- Element X needs a MapTiler key for maps (iOS `Secrets.pkl`, Android `BuildTimeConfig`). Telement dropped Element's
  key: either get Telement's own key per platform, kept out of git (TL-FND-011), or show maps only where the homeserver
  advertises a tile server.
- Element X has no widgets or integration manager, so the Scalar keys have no mobile counterpart.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-010 Services still contacted by design

**What:** The outside services Telement still talks to, kept on purpose and to be revisited.

**Behavior:**

- Element's: the identity server `vector.im`, the Scalar integration manager (`scalar.vector.im`), Jitsi at
  `meet.element.io` (`jitsi.preferred_domain`), Element Call (brand "Element Call"), Element's help pages,
  `web_base_url` app.element.io, and mobile.element.io (the mobile guide's sign-in button).
- GIPHY (`api.giphy.com` and its media hosts) receives the user's IP address and search queries, only while the GIFs
  tab is used (see the stickers and GIFs area).
- Telegram's servers are contacted only during an account import on Desktop. `t.me` links open in the browser.
- Telement's own: Desktop updates from git.hloth.dev (TL-NTF-004) and the apt repository on Linux.
- Gone: Element's update feed (packages.element.io), rageshake upload, PostHog, Sentry, the MapTiler key and the
  changelog fetched from riot.im.

**Data and interop:** config `default_server_config.m.identity_server.base_url` https://vector.im,
`integrations_ui_url` https://scalar.vector.im/, `integrations_rest_url` https://scalar.vector.im/api,
`jitsi.preferred_domain` meet.element.io, `element_call.brand` "Element Call".

**Settings:** None (deployment config only).

**Desktop reference:** [SdkConfig.ts](../apps/web/src/SdkConfig.ts),
[release/config.json](../apps/desktop/telement/release/config.json);
[TELEMENT.md › Branding](../TELEMENT.md#branding) (Unchanged on purpose),
[Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home),
[Open questions](../TELEMENT.md#open-questions);
decision log 2026-11-16 "Element's identity server, integration manager and Jitsi stay the defaults for now".

**Mobile notes:**

- Element X embeds Element Call (Android loads it from app assets) and has no Jitsi; Element Call doesn't interoperate
  with Jitsi calls (research §1.2).
- A port adds one service of its own: a push gateway holding its own FCM and APNs credentials for its app ID
  (TL-NTF-001). Element X's Firebase and APNs pushers post to matrix.org's gateway, which holds Element's credentials.
  Android's UnifiedPush route needs no gateway of Telement's: its default is the public
  `https://matrix.gateway.unifiedpush.org/_matrix/push/v1/notify` (research §1.2).
- GIPHY needs a key per platform (TL-FND-011).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-011 Build-time keys kept out of git

**What:** The GIPHY API key and Telegram API credentials are added at build time and never committed, and a build
without them still works with those features off.

**Behavior:**

- Desktop's `build.sh` writes the packed `webapp/config.json` from `release/config.json`, with the git-ignored
  `release/config.local.json` merged over it (objects key by key, any other value replaced), then environment variables
  over both.
- The build reports, without printing the keys, "GIF search is on in this build, with the GIPHY key from <source>." or
  warns "GIF search is off in this build, as it has no GIPHY key." Likewise for importing from a Telegram account. It
  builds anyway.
- No GIPHY key: no GIFs tab. No Telegram credentials: the import says "This build of Telement can't sign in to
  Telegram." Forks and contributors' builds have no GIFs tab.
- The web dev server reads the git-ignored `apps/web/config.json`; Desktop run against the local web build reads the
  same file.
- GIPHY wants one key per platform: Desktop uses Telement Desktop's key, not a web deployment's.

**Data and interop:**

- Config: `giphy.api_key` (a string; blank counts as none); `telegram_api_id` (a positive safe integer, or a string of
  one); `telegram_api_hash` (32 hexadecimal characters, either case).
- Environment: `TELEMENT_GIPHY_API_KEY`, `TELEMENT_TELEGRAM_API_ID`, `TELEMENT_TELEGRAM_API_HASH` (all win over the
  file; the Telegram pair applies only when both are set); `TELEMENT_NATIVE_BIN_DIR` points packing at other media
  helper builds.
- The GIPHY key isn't secret once built: the packed config and every GIPHY request show it. It stays out of git so
  forks and copies don't use up its quota. Desktop also merges a user's own `config.json` from the profile folder over
  the packed one, so a fork can offer GIF search without a build of its own.

**Settings:** None.

**Desktop reference:** [build.sh](../apps/desktop/telement/build.sh), [webapp.ts](../apps/desktop/telement/webapp.ts),
[telegramCredentials.ts](../apps/desktop/src/telement/telegramCredentials.ts),
[giphyConfig.ts](../apps/web/src/telement/gifs/giphyConfig.ts); tests
[webapp.test.ts](../apps/desktop/src/telement/webapp.test.ts),
[telegramCredentials.test.ts](../apps/desktop/src/telement/telegramCredentials.test.ts),
[variant.test.ts](../apps/desktop/src/telement/variant.test.ts) ("GIPHY key"); [TELEMENT.md ›
Building](../TELEMENT.md#building) (GIPHY key), [GIFs](../TELEMENT.md#gifs); decision log 2026-11-30.

**Mobile notes:**

- Same pattern: Android from `local.properties`, `~/.gradle/gradle.properties` or environment variables into
  `BuildConfig` fields; iOS from an xcconfig kept out of git or Element X's `Secrets.pkl`, which generates
  `Secrets.swift`. CI reads them from secrets.
- Android and iOS each need their own GIPHY key, and the app's own Telegram `api_id` and `api_hash` from
  my.telegram.org (Telegram-iOS's README asks third-party apps to use their own).
- Builds without keys must work, with the GIFs tab and the Telegram import off as on Desktop.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-012 Version numbering and release tags

**What:** A Telement version is Element's version plus the number of the release on it, so updaters always rank a
newer Telement release higher.

**Behavior:**

- 1.12.37-1 is the first release on upstream `v1.12.37`, 1.12.37-2 the second. The number counts from 1 and is
  required: semver ranks a bare 1.12.37 above 1.12.37-2, so a version without it would never count as an update.
- Releases map one-to-one to upstream release tags, never upstream `develop`, so upstream's changelog describes what
  Telement ships. A release may ship on a release candidate (1.12.37-1 is on `v1.12.37-rc.1`).
- Git tags are `telement-v<version>` (for example `telement-v1.12.37-1`), never a bare `vX.Y.Z`, which belongs to
  upstream.
- The version is in `apps/web/package.json` and `apps/desktop/package.json`, which Help & about, the packages and the
  updaters read.
- The deb uses the release number as the Debian revision (1.12.37-1, sorted after 1.12.37); `packaging.ts` sets it, as
  electron-builder would write 1.12.37~1, a prerelease to apt.
- `release.ts` refuses a version without the number. The updater compares the four numbers in order; a version that
  doesn't match counts as lower than any release.

**Data and interop:** version regex `^(\d+)\.(\d+)\.(\d+)-([1-9]\d*)$`; tag `telement-v1.12.37-1`; release files
`telement-v<version>-macos-arm64.zip`, `-macos-x86_64.zip`, `-windows-x86_64-setup.exe`.

**Settings:** None.

**Desktop reference:** [forgejoUpdater.ts](../apps/desktop/src/telement/forgejoUpdater.ts) (`compareVersions`),
[release.ts](../apps/desktop/telement/release.ts), [packaging.ts](../apps/desktop/telement/packaging.ts); tests
[release.test.ts](../apps/desktop/src/telement/release.test.ts),
[forgejoUpdater.test.ts](../apps/desktop/src/telement/forgejoUpdater.test.ts),
[variant.test.ts](../apps/desktop/src/telement/variant.test.ts) ("version of the deb"); [TELEMENT.md › Versions and
release tags](../TELEMENT.md#versions-and-release-tags), [Remotes and branches](../TELEMENT.md#remotes-and-branches);
decision log 2026-11-10, 2026-12-07, 2026-12-10, 2026-12-11.

**Mobile notes:**

- iOS `CFBundleShortVersionString` holds at most three integers, so 1.12.37-1 becomes marketing version 1.12.37 with
  the release number in `CFBundleVersion` (which must also grow with every upload).
- Android `versionName` can be "1.12.37-1"; `versionCode` must grow, for example
  major·10⁷ + minor·10⁵ + patch·10² + release (1.12.37-1 → 11203701), valid while minor < 100, patch < 1000 and
  release < 100.
- Open decision: on an Element X base, "Element's version" is Element X's calendar version (26.12.3 as of 2026-12-17),
  which gives 26.12.3-1, not Element Web's. Keep the `telement-v` tag prefix and a platform suffix or separate
  repositories so tags don't collide.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-013 License and third-party notices

**What:** Telement as a whole is AGPL-3.0-only and ships the license texts and notices of everything it bundles.

**Behavior:**

- The app is AGPL-3.0-only (2026-11-24): many upstream files are "AGPL-3.0-only OR LicenseRef-Element-Commercial", so
  the GPL-3.0 option of other files isn't available for the whole.
- Telement's own files carry the author as holder and `SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only`, without
  Element's commercial option, which covers only agreements with Element.
- Packages ship `LICENSE-AGPL-3.0`, `COPYRIGHT`, `THIRD-PARTY-NOTICES.txt` and `THIRD-PARTY-LICENSES` (the LGPL-3.0 and
  GPL-3.0 texts diff-dom needs).
- `notices/generate.ts` builds the notices from what the web and desktop apps bundle (found through source maps, before
  they are deleted), plus works that aren't modules: Telegram Web A's `pattern.svg` (GPL-3.0-or-later, with its
  `NOTICE.md`), the default cover photo (CC-BY-SA-4.0), the Twemoji Mozilla font (Apache-2.0 and CC-BY-4.0), KaTeX and
  other fonts. Rust crates come from `crates.json` and are used under Apache-2.0 where they offer it.
- The build fails if anything would ship without a license text.
- Help & about credits diff-dom, as LGPL-3.0 section 4c requires: "The <library>diff-dom</library> library is ©
  <author>Johannes Wilm and other contributors</author> used under the terms of <terms>LGPL 3.0</terms>. Its license
  texts are in THIRD-PARTY-LICENSES, and those of other libraries, fonts and data in THIRD-PARTY-NOTICES.txt, in the
  app's resources folder."
- gifski (AGPL-3.0-or-later) and libimagequant (GPL-3.0-or-later) in the media helper fit this license.

**Data and interop:** header for Telement's files:

```
/*
Copyright 2026 Your Name

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/
```

String `telement|credits|diff_dom`. Output `apps/desktop/telement/release/THIRD-PARTY-NOTICES.txt` (git-ignored).

**Settings:** None.

**Desktop reference:** [notices/](../apps/desktop/telement/notices) (`generate.ts`, `overrides.ts`, `crates.json`,
`texts/`), [COPYRIGHT](../apps/desktop/telement/release/COPYRIGHT),
[HelpUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/HelpUserSettingsTab.tsx); tests
[notices.test.ts](../apps/desktop/src/telement/notices.test.ts),
[variant.test.ts](../apps/desktop/src/telement/variant.test.ts) ("license", "notices of third parties");
[TELEMENT.md › Commits, tags and upstream contributions](../TELEMENT.md#commits-tags-and-upstream-contributions),
[What makes it Telement](../TELEMENT.md#what-makes-it-telement), [Building](../TELEMENT.md#building),
[Media helper](../TELEMENT.md#media-helper); decision log 2026-11-11, 2026-11-24, 2026-12-02.

**Mobile notes:**

- Element X is "AGPL-3.0-or-later OR LicenseRef-Element-Commercial" (Android headers say AGPL-3.0-only OR commercial);
  matrix-rust-sdk and its Swift package are Apache-2.0. A Telement port is distributed under the AGPL.
- Generate an in-app licenses screen from the dependency tree (for example AboutLibraries on Android, LicensePlist on
  iOS), add the same non-module works the port ships (wallpaper pattern, fonts, emoji artwork) and the AGPL source offer
  with the repository link.
- Check App Store distribution of copyleft code Telement doesn't own before choosing a store channel; F-Droid and direct
  APKs have no such question.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-014 CI on Forgejo

**What:** Telement's CI runs on rented single-use machines that cost money per job, so checks run locally first and
upstream's GitHub workflows never run.

**Behavior:**

- Since 2026-12-12 a Forgejo Actions orchestrator rents a single-use cloud machine per job. Each run costs money, so
  lint and tests run locally before pushing.
- Forgejo Actions uses the first of `.forgejo/workflows/`, `.gitea/workflows/` and `.github/workflows/` that exists,
  even an empty one. `.forgejo/workflows/.gitkeep` keeps that folder present, so upstream's ~45 GitHub workflows never
  run.
- The only Telement workflow is `apt.yml`, which puts each published release's deb in the apt repository after checking
  its signed checksum (TL-NTF-004).

**Settings:** None.

**Desktop reference:** [TELEMENT.md › CI](../TELEMENT.md#ci), [Updates](../TELEMENT.md#updates);
[apt.yml](../.forgejo/workflows/apt.yml); decision log 2026-11-10 "Upstream's GitHub workflows are disabled",
2026-12-12.

**Mobile notes:**

- Port repositories need the same `.forgejo/workflows/` guard against Element X's GitHub workflows.
- Android builds run on Linux machines like the orchestrator's; iOS builds and signing need macOS, which the
  orchestrator's Hetzner machines don't offer, so iOS releases are built on the Mac or on rented macOS runners.
- Decide where store signing keys live; Telement's update signing key is never in CI.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-015 No analytics (PostHog removed)

**What:** Telement has no analytics, not even as an opt-in.

**Behavior:**

- Removed: `PosthogAnalytics`, `PosthogTrackers` and every tracking call; the opt-in toast (`AnalyticsToast`); the
  analytics settings section and its "learn more" dialog; `DecryptionFailureTracker`; the `posthog-js` and
  `@matrix-org/analytics-events` packages; the `metricsTrigger` fields on dispatcher actions (notification clicks and
  `PermissionChanged` included).
- Removed with them: the analytics and log settings passed to Element Call, and the `io.element.performance_metric`
  events sent into rooms (TL-DAT-015).
- Kept: the Security tab's "Sessions" toggle, which records the client's name, version and URL in the user's own
  account data and always shows under Privacy (TL-SEC-009).
- The embedded Element Call build (`@element-hq/element-call-embedded`) still contains PostHog and Sentry code (the
  third-party notices list `posthog-js` and `@sentry/browser` for it), but Telement passes it no analytics, Sentry or
  rageshake settings, so it sends nothing.
- Upstream merges keep these deleted, including new tracking calls (see the upstream merge log).

**Data and interop:**

- No longer read or written: account data `im.vector.analytics` (`{ "id": "…", "pseudonymousAnalyticsOptIn": true }`);
  settings `analyticsOptIn`, `pseudonymousAnalyticsOptIn`; config `posthog`, `analytics_owner`.
- Another Element client of the same account may still write `im.vector.analytics`; Telement ignores it and leaves it
  alone.

**Settings:** Removed: the analytics section in Security & privacy; settings `analyticsOptIn` and
`pseudonymousAnalyticsOptIn`.

**Desktop reference:** deleted `apps/web/src/PosthogAnalytics.ts`, `PosthogTrackers.ts`, `DecryptionFailureTracker.ts`,
`toasts/AnalyticsToast.tsx`, `components/views/dialogs/AnalyticsLearnMoreDialog.tsx`,
`settings/controllers/AnalyticsController.ts`;
[AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts);
[TELEMENT.md › Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home), [Upstream merge
log](../TELEMENT.md#upstream-merge-log); decision log 2026-11-11 "No analytics, crash reporting or bug reporting, not
even as an option".

**Mobile notes:**

- Element X iOS depends on PostHog (`posthog-ios` 3.98.2) and `matrix-analytics-events` 0.39.0 (`project.yml`, read
  2026-12-17); Element X Android keeps its PostHog key in `BuildTimeConfig.kt` (research §1.3). Remove the packages,
  every tracking call, the analytics opt-in screen and its settings.
- Element X embeds Element Call too (research §1.2): pass it no analytics, Sentry or rageshake parameters, as Desktop
  doesn't.
- Never write `im.vector.analytics`.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-016 No crash reporting (Sentry removed)

**What:** Telement sends no crash reports anywhere.

**Behavior:**

- Removed: `sentry.ts`, the webpack Sentry plugin, Desktop's `@sentry/electron` and `configureSentry`.
- View models that took a logger from `@sentry/browser` use matrix-js-sdk's logger.
- Element Call receives no Sentry parameters.

**Data and interop:** Removed config `sentry` (`{ "dsn": "…", "environment": "…" }`). None sent.

**Settings:** None.

**Desktop reference:** deleted `apps/web/src/sentry.ts`;
[electron-main.ts](../apps/desktop/src/electron-main.ts), [package.json](../apps/desktop/package.json),
[config.json.d.ts](../packages/shared-types/lib/config.json.d.ts);
[TELEMENT.md › Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) (Sentry).

**Mobile notes:**

- Element X iOS depends on Sentry (`sentry-apple-binaries` 9.36.1 in `project.yml`); Element X Android keeps a Sentry
  key in `BuildTimeConfig.kt`. Remove both.
- Open decision: the stores' own crash reports (App Store Connect, Play Console) reach the developer when the user's
  device shares them. They are not Element's, but the rule says no crash reporting at all; the owner should say whether
  store reports are acceptable.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-017 No bug reports, rageshake or feedback

**What:** Nothing in the app collects or uploads logs or feedback; bug reports go to the public issue tracker by hand.

**Behavior:**

- Removed: rageshake log capture and upload (its IndexedDB log store and worker logs); the bug report, feedback, beta
  feedback and generic feature feedback dialogs; the user menu's Feedback entry; `/rageshake`; every "submit debug
  logs" button and link; Help & about's bug reporting section; the rageshake capability Element Call asks for (refused
  without asking the user).
- Removed: requests to report a bug in messages that stay.
    - A room or space that can't be opened: when looking up its address fails with any error but `M_NOT_FOUND` (which
      has its own "not found" message), the room preview keeps upstream's title ("%(roomName)s is not accessible at
      this time.", or "This room or space is not accessible at this time." without a name) and first line ("Try again
      later, or ask a room or space admin to check if you have access."). Since 2026-12-17 the second line is only
      "%(errcode)s was returned while trying to access the room or space." with the server's error code. Upstream's
      line went on "If you think you're seeing this message in error, please submit a bug report", linking to
      Element's GitHub issues. The message has no link, and none replaces it until Telement has its own issue tracker.
    - The room upgrade warning dialog (opened by `/upgraderoom`, and by a join rule change that needs a newer room
      version) no longer ends its explanation with "If you're having problems with your %(brand)s, please report a
      bug." In English the paragraph is only "This usually only affects how the room is processed on the server." The
      variant that linked "report a bug" to the bug report dialog, shown when `bug_report_endpoint_url` was set, is
      deleted.
- The two differ in other languages. The room preview's line is a Telement string, so it shows in English until it is
  translated. The upgrade dialog's line is an English override (TL-FND-019), so other languages keep their full
  translation, which still asks for a bug report, with no link.
- Desktop: removed the `getMainProcessLogs` IPC and `MainProcessLog.read()`, which read the log into a report. Desktop
  keeps its own main process log (`main.log` and the one before it, 5 MB each at most) in the app's data folder for
  attaching to an issue by hand (TL-NTF-012).
- Security reports are written by hand.

**Data and interop:** Removed config `bug_report_endpoint_url`, `uisi_autorageshake_app`, `feedback`
(`existing_issues_url` and `new_issue_url`, which defaulted to Element's GitHub issues; TL-DAT-014); removed
`UIFeature.Feedback` and the `shouldExportToRageshake` property of setting definitions; `window.mxSendRageshake` and
`mxSendSentryReport` are gone. Strings: removed `room|inaccessible_subtitle_2` and
`room_settings|advanced|upgrade_warning_dialog_report_bug_prompt_link`; added `telement|room|inaccessible_errcode`
(placeholder `errcode`, the error's `errcode` as text); overridden in English
`room_settings|advanced|upgrade_warning_dialog_report_bug_prompt`.

**Settings:** Removed: Help & about's bug reporting section.

**Desktop reference:** deleted `apps/web/src/rageshake/*`, `vector/rageshakesetup.ts`, `BugReportDialog.tsx`,
`FeedbackDialog.tsx`, `BetaFeedbackDialog.tsx`, `GenericFeatureFeedbackDialog.tsx`, `BugReportDialogButton.tsx`,
`utils/Feedback.ts`; [ipc.ts](../apps/desktop/src/ipc.ts), [preload.cts](../apps/desktop/src/preload.cts),
[main-process-log.ts](../apps/desktop/src/main-process-log.ts);
[RoomPreviewBar.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.tsx) (`MessageCase.OtherError`),
[RoomUpgradeWarningDialog.tsx](../apps/web/src/components/views/dialogs/RoomUpgradeWarningDialog.tsx),
[overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json); tests
[RoomPreviewBar.test.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.test.tsx) ("names the error code of
other errors without sending the user to Element's issue tracker", "renders other errors"),
[englishOverrides.test.ts](../apps/web/src/telement/i18n/englishOverrides.test.ts) ("changes wording and punctuation
in English"), [SdkConfig.test.ts](../apps/web/src/SdkConfig.test.ts) ("has no issue tracker, which would be
Element's"); [TELEMENT.md › Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) (Bug reports and
feedback, Config keys, Kept).

**Mobile notes:**

- Remove Element X's bug report screen, any shake-to-report gesture and the bug report upload URL (Android
  `BuildTimeConfig.kt`, iOS app settings).
- Error and warning text keeps its explanation and the server's error code but drops any "report a bug" request,
  link or button. Check Element X's join and room preview errors, and any room upgrade prompt, for one.
- Keep local logs the user can export through the share sheet, for attaching to an issue by hand.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-018 Upstream pieces removed (index)

**What:** A checklist of upstream UI that Telement deleted, described in the areas that replace it, so a port based on
Element code knows what to drop.

**Behavior:**

- Room list: sections (headers, drag and drop, section dialogs `CreateSectionDialog` and `RemoveSectionDialog`,
  `GroupedVirtualizedList`, `RoomListAccessibilityPlugin`, `RoomPickerView`, `SectionCreationView`), the Favourites
  filter, the room row's bell (`RoomNotificationContextMenu`) and `RoomGeneralContextMenu`.
- Timeline: `TopUnreadMessagesBar`; download buttons under media (`useDownloadMedia`); Electron's native picture context
  menu (`BasePlatform.allowOverridingNativeContextMenus()`).
- Composer: `MessageComposerButtons` (the "+" menu), `EmojiButton`, `LocationButton`, the rich text composer's own emoji
  button and lock, `LiveRecordingWaveform` and `LiveRecordingClock`; the integration manager's `Stickerpicker`.
- Settings and menus: `QuickThemeSwitcher` and the Quick settings popup, `DeveloperToolsOption`, the room Polls settings
  tab (`PollHistoryTab`), custom and legacy themes (`CustomThemesView`), `ChangelogDialog`,
  `GenericElementContextMenu`.
- Right panel: `DocumentViewerCard` and `PdfViewerView` (documents open in a full-window viewer instead).
- Element's other apps (2026-12-17): the mobile guide's `mobile-apps.ts` with its Element Classic and Element Pro
  variants, the static pages' App Store banner, the web manifest's `related_applications`, and
  `apple-app-site-association` and `.well-known/assetlinks.json` (TL-FND-007).
- All analytics, crash and bug report code (TL-FND-015 to TL-FND-017), and the room preview's link to Element's issue
  tracker with the `feedback` config (2026-12-17).

**Data and interop:** Stored values of removed settings are ignored (TL-DAT-012). A persisted room list filter Telement
lacks, such as Element's Favourites, is ignored.

**Settings:** See TL-DAT-012 for the removed settings.

**Desktop reference:** `git diff --diff-filter=D v1.12.37-rc.1 HEAD -- apps/web/src packages/shared-components`;
[TELEMENT.md › Behavior changes](../TELEMENT.md#behavior-changes), [Upstream merge
log](../TELEMENT.md#upstream-merge-log).

**Mobile notes:**

- Element X counterparts to drop: the Favourites filter chip (Android's filters are Unread, People, Rooms, Favourites
  and Invites; Telement pins favourites to the top instead), analytics, Sentry and bug reporting.
- Element X has no room list sections, integration manager sticker picker, quick settings popup or custom themes, so
  those need no work.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-019 English text overrides: sentence case and Telement wording

**What:** Telement's English for upstream strings (sentence case, wording, punctuation) comes from a separate overrides
file applied at startup, so upstream's English file merges untouched.

**Behavior:**

- 246 overrides, each keyed by translation key, record the upstream English they were written against (`upstream`) and
  Telement's (`telement`). They cover apps/web's and shared-components' strings.
- They are registered over the English of both packages after every registration of `en_EN.json`, so Telement's text
  also shows where another language falls back to English, and stays after switching languages.
- Other languages keep their translations, and a deployment's custom translations still win.
- Examples:
    - starting a chat: "Start chat" → "New message";
    - signing out of this device: "Remove this device" → "Sign out" (`action|sign_out`, `action|remove_this_device`),
      "Are you sure you want to remove this device?" → "Are you sure you want to sign out?", "Remove this device
      anyway" → "Sign out anyway"; other devices keep "Remove this session";
    - case: "Change Password" → "Change password", "Create Account" → "Create account", "Single Sign On" → "Single
      sign-on", "Leave Space" → "Leave space";
    - media devices: "Input devices" → "Microphones", "Output devices" → "Speakers", "Audio Output" → "Speaker", "No
      Webcams detected" → "No cameras detected", "webcam" → "camera" everywhere;
    - "Autoplay videos" → "Autoplay video messages"; "Set timezone" → "Time zone";
    - "Leave '%(roomName)s'?" → "Leave %(roomName)s?"; "%(displayName)s is typing …" → "%(displayName)s is typing…";
    - `Use "%(query)s" to search` → `Use “%(query)s” to search`;
    - the room upgrade warning dialog no longer asks for a bug report:
      `room_settings|advanced|upgrade_warning_dialog_report_bug_prompt` keeps only "This usually only affects how the
      room is processed on the server." (TL-FND-017).
- `englishOverrides.test.ts` fails when upstream's English for an overridden key changes, or when an override adds
  placeholders or tags, changes plural forms, names a string upstream dropped or repeats upstream's text.
- The file must not be named like its module (`englishOverrides.json`): webpack resolves `.json` before `.ts`, which
  once hid the overrides from every build.

**Data and interop:** `apps/web/src/telement/i18n/overrides.en.json`:

```json
{
    "action|start_chat": { "upstream": "Start chat", "telement": "New message" },
    "settings|voip|audio_output_empty": { "upstream": "No Audio Outputs detected", "telement": "No speakers detected" }
}
```

Plural entries hold objects (`{ "one": "…", "other": "…" }`) in both fields. Other clients see nothing.

**Settings:** None.

**Desktop reference:** [englishOverrides.ts](../apps/web/src/telement/i18n/englishOverrides.ts),
[overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json),
[i18n/settings.ts](../apps/web/src/i18n/settings.ts); tests
[englishOverrides.test.ts](../apps/web/src/telement/i18n/englishOverrides.test.ts) ("keeps every override valid
against upstream's English", "changes wording and punctuation in English", "says Sign out for signing out of this
device, in what asks about it too", "lets the custom translations of a deployment win"),
[mediaTerms.test.ts](../apps/web/src/telement/i18n/mediaTerms.test.ts) ("calls them microphone, speaker and camera
everywhere"), [webpackResolution.test.ts](../apps/web/src/telement/webpackResolution.test.ts);
[TELEMENT.md › Changing upstream code](../TELEMENT.md#changing-upstream-code) rule 6, [Behavior
changes](../TELEMENT.md#behavior-changes) (English text); decision log 2026-11-19, 2026-11-23, 2026-11-24.

**Mobile notes:**

- Element X's strings have their own keys (Localazy-managed `ui-strings` on Android, `Localizable.strings` on iOS), so
  the web keys don't carry over. Apply the same rules to Element X's English: sentence case, "New message", "Sign out"
  for this device, microphone, speaker and camera, "Time zone", names without quotes, "typing…" without a space, curly
  quotes.
- Keep the overrides apart from upstream's English (an Android resource overlay module, an iOS strings table consulted
  first) and add the same test: record upstream's text and fail when it changes.
- Telegram for iOS writes many titles in title case, following iOS; Telement keeps sentence case on every platform.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-020 Telement-only strings under telement|… keys

**What:** Every string Telement adds uses a `telement|…` key, so they sit in one block of `en_EN.json` and can be
translated and shared as a set.

**Behavior:**

- apps/web: 29 groups, 239 keys (250 strings counting plural forms; 11 plural keys). shared-components: 16 groups, 170
  keys (181 strings; 11 plural keys).
- Other languages show these strings in English until Telement has translations. That includes a Telement key that
  replaces a translated upstream string: `telement|room|inaccessible_errcode` replaced `room|inaccessible_subtitle_2`
  (TL-FND-017), so its sentence, translated upstream, shows in English in every language.
- After removing code, `pnpm i18n` in both packages drops unused strings.

**Data and interop:**

- apps/web groups (keys): `auth_footer` (1), `chat_search` (1), `composer` (27), `console_dev_note` (1), `credits` (1),
  `error` (2), `gifs` (11), `identity_server` (3), `incompatible_browser` (2), `keyboard` (6), `media` (5),
  `mobile_guide` (1), `power_level` (1), `qr_code_login` (2), `right_panel` (4), `room` (4), `room_list` (4),
  `room_settings` (3), `search` (6), `settings` (10), `space_home` (3), `space_menu` (1), `space_settings` (1),
  `stickers` (110), `telegram_import` (1), `threads` (1), `timeline` (7), `upload` (2), `video_note` (18).
- shared-components groups (keys): `chat_search` (9), `composer` (1), `gifs` (11), `media` (3), `message_status` (5),
  `player` (10), `profile_header` (1), `room_list` (8), `search_field` (1), `settings_search` (3), `space_menu` (1),
  `stickers` (37), `telegram_import` (60), `timeline` (2), `video_lightbox` (11), `wallpaper` (7).
- Examples: `telement|room_list|verification_request_preview` "Verification request";
  `telement|timeline|jump_back` "Back to where you were"; `telement|settings|off_for_reduced_motion` "Off while your
  system is set to reduce motion."; `telement|search_field|clear` "Clear search"; `telement|room|inaccessible_errcode`
  "%(errcode)s was returned while trying to access the room or space." (2026-12-17).
- Placeholders use `%(name)s`; tags such as `<b>` wrap rich text; plurals are objects with `one` and `other`.

**Settings:** None.

**Desktop reference:** [apps/web en_EN.json](../apps/web/src/i18n/strings/en_EN.json) and
[shared-components en_EN.json](../packages/shared-components/src/i18n/strings/en_EN.json) (the `telement` blocks);
[TELEMENT.md › Changing upstream code](../TELEMENT.md#changing-upstream-code) rule 6,
[Branding](../TELEMENT.md#branding).

**Mobile notes:**

- Keep the key names so translations can be shared. Android resource names can't hold `|`: map
  `telement|room_list|verification_request_preview` to `telement_room_list_verification_request_preview`. iOS
  `.strings` and String Catalogs can keep the key as it is.
- Convert placeholders (`%(count)s` → `%1$d` or `%lld`, named arguments → positional), plurals (`<plurals>` on Android,
  String Catalog or `.stringsdict` variants on iOS) and tags (Android `<b>` with `Html.fromHtml` or annotated strings,
  iOS `AttributedString` with Markdown). A script that generates both formats from the `telement` blocks keeps them in
  sync.
- Only the strings a mobile screen uses need porting; desktop-only groups (`console_dev_note`, `incompatible_browser`,
  `mobile_guide`, keyboard names) don't.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-021 Telegram blue accent scale

**What:** A 14-step accent scale built on Telegram for macOS's blue replaces Compound's green in every theme.

**Behavior:**

- The accent is step 900: `#2481cc` in light themes and `#2ea6ff` in dark ones, Telegram for macOS's day and night
  accents. Each step keeps the OKLCH lightness and chroma profile of Compound's blue scale, moved to Telegram's hue and
  anchor; high contrast themes move the anchor as far as Compound moves its own blue-900.
- Success stays green.
- `:root` holds the light scale, and the dark one under `prefers-color-scheme: dark`, for pages without a theme class
  (the static pages, the mobile guide).
- Compound's action gradient uses the scale: light and light high contrast stops 500, 700, 900, 1100; dark and dark
  high contrast 1100, 900, 700, 500.
- The legacy `$accent-100` to `$accent-1400` variables of the light, dark and light high contrast theme files point
  at the scale (upstream pointed them at Compound's green).
- Planned, not built: following the system's accent color (CSS `AccentColor`) where the OS has one.

**Data and interop:** tokens `--tl-accent-100` … `--tl-accent-1400` (all Telement tokens live in one `:root` file,
`packages/shared-components/src/telement/tokens.css`). None sent (local presentation only).

| Step | Light     | Dark      | Light high contrast | Dark high contrast |
| ---- | --------- | --------- | ------------------- | ------------------ |
| 100  | `#fafcfe` | `#001c33` | `#f3f8fd`           | `#011e36`          |
| 200  | `#f4f9fd` | `#001e37` | `#e9f3fd`           | `#002440`          |
| 300  | `#ebf3fc` | `#002541` | `#d9eafb`           | `#012e4f`          |
| 400  | `#dceaf9` | `#002f51` | `#c9e1f9`           | `#01365a`          |
| 500  | `#c1dbf4` | `#013f69` | `#a6cdf4`           | `#034979`          |
| 600  | `#accef0` | `#024c7c` | `#82b9ee`           | `#015d97`          |
| 700  | `#8bbbe9` | `#08609a` | `#4c9ee7`           | `#0778c1`          |
| 800  | `#539bdd` | `#0183d3` | `#0a84d8`           | `#0097f2`          |
| 900  | `#2481cc` | `#2ea6ff` | `#015d9c`           | `#9fd1fe`          |
| 1000 | `#1470b5` | `#5ab3fe` | `#05538a`           | `#add7fe`          |
| 1100 | `#045f9f` | `#7ac1fe` | `#034474`           | `#bfe0fe`          |
| 1200 | `#044a7d` | `#a1d2fe` | `#013963`           | `#cde7ff`          |
| 1300 | `#00345b` | `#cae5fe` | `#002747`           | `#e4f2ff`          |
| 1400 | `#01223e` | `#e1effd` | `#00213c`           | `#ecf6ff`          |

**Settings:** None (hardcoded; no accent choice).

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_light.pcss`](../apps/web/res/themes/light/css/_light.pcss); test
[ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts);
[TELEMENT.md › Colors, type and components](../TELEMENT.md#colors-type-and-components) (Accent); decision log
2026-11-17, 2026-11-18.

**Mobile notes:**

- Define the 14 steps per theme as color resources (Android `Color` constants in a Compose theme; iOS asset catalog
  colors with light, dark and high contrast appearances) and point Compound's accent roles at them (TL-FND-022).
- The planned "follow the system accent" maps to Android 12+ dynamic color; iOS gives apps no system accent. Leave it
  out until Desktop has it.
- Telegram's mobile apps ship their own default blues; Telement keeps the macOS values on every platform so the brand
  matches.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-022 Accent roles on Compound tokens and where the accent is used

**What:** All of Compound's accent and info roles point at the Telegram scale, so the accent is the app's only blue,
and anything drawn on an accent fill is white.

**Behavior:**

- Accent fills: rest 900, hovered 1000, pressed 1100 in light and light high contrast. White on `#2481cc` is 4.1:1,
  kept by choice (TL-FND-026).
- Dark themes fill with step 800 (`#0183d3`, white 4.05:1; hovered 900, pressed 1000), as white on `#2ea6ff` would be
  2.6:1; text, icons, lines and focus rings keep 900. Dark high contrast fills three steps down: 600 (`#015d97`, white
  7:1), hovered 700, pressed 800.
- The focus color is a step deeper than the accent in light themes (1000, so a focused field's label is 5.2:1 on
  white) and the accent (900) in dark and dark high contrast.
- What sits on an accent fill is white in every theme: counter digits, the @, checks, radio dots and switch knobs.
  Compound's checkbox, radio and switch draw their check, dot and knob white.
- Compound's dark primary buttons keep their light fill and dark text (`bg-action-primary-rest` is gray-1400).
- Links, Compound's info blue (including its info alert, which Compound draws in its base blues) and focused field
  labels take the accent; search highlights are an accent fill with white text; the BETA pill is an accent badge with
  11px white capitals; the composer's info banner is in the accent.
- Also accented: voice, audio, poll and file controls in other people's bubbles (in right-to-left text the played part
  grows from the right); open header and composer controls (accent glyph, no fill); the ring of a selected settings
  card; the avatar's edit badge (a 28px accent circle with a white 16px camera); standalone text buttons; the empty
  state glow; home page tiles; the online presence label; the toggled face pile; mention badges and the jump to bottom
  counter.
- Gray, not accent: status glyphs next to the room name, which aren't actions. Icon buttons use Compound's
  `icon-secondary` gray at rest (upstream used `icon-tertiary`) and `icon-primary` when hovered.

**Data and interop:** token mapping (steps of `--tl-accent-*`), None sent (local presentation only):

- `bg-accent-rest` 900, `bg-accent-hovered` 1000, `bg-accent-pressed` 1100 (dark 800/900/1000; dark high contrast
  600/700/800); `bg-accent-subtle` 200; `bg-badge-accent` 400; `border-accent-primary` 900; `border-accent-subtle` 700;
  `icon-accent-primary` 900; `icon-accent-tertiary` 800; `text-action-accent` 900; `text-badge-accent` 1100;
  `text-link-external` 900.
- Info: `icon-info-primary` 900; `text-info-primary` 1100; `bg-info-subtle` 200; `border-info-subtle` 700;
  `bg-badge-info` 400; `text-badge-info` 1100; `gradient-info-stop1` 200.
- `border-focused` 1000 in light and light high contrast, 900 in dark and dark high contrast.
- `--tl-color-on-accent` `#ffffff`; Compound's `icon-on-solid-primary` is repointed to it inside checkboxes, radios and
  switches.
- All names above are `--cpd-color-…` tokens.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss); tests
[ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts) ("draws white on the accent fills,
4:1 or 7:1 in high contrast, not on Compound's primary buttons", "draws Compound's info blue in the accent, so that it
is the only blue", "rings focus in the accent, a step deeper in light themes so that a focused label is 4.5:1"),
[AppAccents.test.browser.ts](../apps/web/src/telement/AppAccents.test.browser.ts),
[OpenControls.test.browser.ts](../apps/web/src/telement/OpenControls.test.browser.ts),
[SearchHighlight.test.browser.ts](../apps/web/src/telement/SearchHighlight.test.browser.ts),
[MessageAccents.test.browser.ts](../apps/web/src/telement/MessageAccents.test.browser.ts); [TELEMENT.md › Colors, type
and components](../TELEMENT.md#colors-type-and-components) (Accent); decision log 2026-11-17, 2026-11-18, 2026-11-19.

**Mobile notes:**

- Element X's Compound exposes the same semantic roles (iOS `Color.compound.…`, Android `ElementTheme.colors.…`);
  override the accent and info roles and `borderFocused` per theme rather than recoloring individual screens. Whether
  Element X has a supported hook for brand colors isn't confirmed yet; if not, the override goes in the port's copy of
  Compound's generated tokens.
- Keep Compound's primary buttons (near-black in light themes, near-white in dark). Telegram's mobile apps fill primary
  buttons with the accent; Telement doesn't.
- Use white for checks, radio dots and switch knobs on the accent, overriding Material's and SwiftUI's defaults.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-023 Accent text on gray fills

**What:** Accent text and links on Telement's gray fills take the scale's next step in light themes, so they stay
readable.

**Behavior:**

- In light themes, accent text on a gray fill is `#1470b5` (step 1000): 4.7:1 on `#f0f2f5` and 4.2:1 on `#e1e6ec`, where
  `#2481cc` would be 3.7:1 and 3.3:1. On white the accent stays `#2481cc`.
- The darker gray `#e1e6ec` (code and hidden media in other people's bubbles, the new notification settings' banner,
  the hover fill of text buttons and the pressed fill of rows) keeps `#1470b5` too, though it stays under 4.5:1 there.
  The owner chose it over `#045f9f` (step 1100, 5.3:1) on that gray alone, which would set those spots a shade darker
  than the accent text around them (decision log 2026-12-17).
- Dark and high contrast themes keep their accent, which is 4.5:1 or more on their own grays (dark at least 4.7:1,
  light high contrast 5:1, dark high contrast 6.4:1).
- The gray fills: other people's bubbles, notices, hidden media placeholders, link previews (in messages and in the
  composer), inline code and links in code blocks, the open thread summary, settings help and the settings pane, the
  new notification settings banner, the Markdown viewer, the "typing…" preview on a chat row's gray plate (hovered,
  focused from the keyboard or with its menu open), and the hover and pressed fills of rows (including room header,
  right panel and sticker pack rows), text buttons, the email verification's Resend button, and the pinned message and
  player banners.
- The user's own bubbles turn accent text white (TL-TML-004). Other people's bubbles over a wallpaper are white, so
  they keep `#2481cc`.
- Each gray surface repoints `text-action-accent` and `text-link-external` to the token in its own CSS, including on
  hover and press.

**Data and interop:** `--tl-color-text-accent-on-gray`: `--tl-accent-1000` in light themes, `--tl-accent-900` in dark,
light high contrast and dark high contrast. None sent (local presentation only).

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css); `Telement:` comments in
[EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css),
`EventTileBubble.module.css`, `MediaPreviewTile.module.css`, `HiddenMediaPlaceholder.module.css`,
`RoomListItemView.module.css`, `ThreadSummary.module.css`,
[DialogFooterView.module.css](../packages/shared-components/src/telement/core/DialogFooterView/DialogFooterView.module.css);
test [ControlFills.test.browser.ts](../apps/web/src/telement/ControlFills.test.browser.ts) ("writes the pinned message
banner's title in the accent's step for gray on the banner's fills"); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Accent on gray); decision log 2026-12-17 ("Accent text on gray
fills is a step deeper in light themes" and "Accent text on the darker gray #e1e6ec stays #1470b5").

**Mobile notes:**

- Add an "accent on gray" color to the theme and use it wherever accent text sits on a gray fill: incoming bubbles,
  link previews, code, notices and pressed rows.
- Touch shows pressed fills briefly, but the same pair applies while they show.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-024 Color roles, hover and pressed fills

**What:** One color per role across the app, and one hover and one pressed fill, as strong as the chat list's, for
every row and control.

**Behavior:**

- One secondary text color (`text-secondary`) for meta, previews, captions, timestamps and placeholders; one divider
  (`separator-primary`); one hover fill; one pressed fill, also used for keyboard selection in lists; one media overlay
  (TL-MED-008).
- Rows, menu items and tabs hover and press as strongly as chat list rows: about 1.12:1 and 1.3:1 against the page.
  Every control is a step deeper pressed than hovered; icon buttons and chips press a step deeper still
  (`bg-subtle-primary` hovered, gray-500 pressed).
- Web only, nothing to port: the dark theme's legacy muted text reads the dark header panel gray (`#b9bec6`), not the
  light theme's, a Sass ordering fix that is also upstream since element-web#35991.
- Unread counters and mentions look like the chat list's everywhere, the jump to bottom count included: accent counter,
  gray when muted, accent @. Red is left for messages that failed to send and for destructive actions.
- Secondary text on a settings row's hover or pressed fill darkens to stay 4.5:1 or more in every theme.

**Data and interop:** None sent (local presentation only). Tokens:

- `--cpd-color-bg-action-secondary-hovered` alpha-gray-300, `--cpd-color-bg-action-secondary-pressed` alpha-gray-400.
- `--tl-color-bg-subtle-pressed` gray-500 (Compound's icon buttons take it when pressed).
- `--tl-color-bg-badge-accent-hovered` accent 500, `--tl-color-bg-badge-accent-pressed` accent 600 (reaction chips).
- `--tl-color-text-secondary-on-hovered` gray-900 (dark gray-1000); `--tl-color-text-secondary-on-pressed` gray-1000
  (dark and dark high contrast gray-1100).
- Compound roles Telement relies on (the same in every theme): `text-primary` gray-1400, `text-secondary` gray-900,
  `icon-secondary` gray-900, `icon-tertiary` gray-800, `separator-primary` gray-400, `bg-subtle-secondary` gray-300,
  `bg-subtle-primary` gray-400, `border-interactive-primary` gray-800, `border-interactive-secondary` gray-600,
  `bg-canvas-default` theme-bg; `bg-canvas-default-level-1` is theme-bg in light themes and gray-300 in dark ones.
- Compound's primitives in compound-design-tokens 11.3.0:

| Compound color | Light     | Dark      | Light high contrast | Dark high contrast |
| -------------- | --------- | --------- | ------------------- | ------------------ |
| `theme-bg`     | `#ffffff` | `#101317` | `#ffffff`           | `#101317`          |
| `gray-200`     | `#f7f9fa` | `#181a1f` | `#f0f2f5`           | `#1d1f24`          |
| `gray-300`     | `#f0f2f5` | `#1d1f24` | `#e1e6ec`           | `#26282d`          |
| `gray-400`     | `#e1e6ec` | `#26282d` | `#d7dce3`           | `#2b2e33`          |
| `gray-500`     | `#cdd3da` | `#323539` | `#bdc4cc`           | `#3c3f44`          |
| `gray-600`     | `#bdc4cc` | `#3c3f44` | `#a6adb7`           | `#4a4f55`          |
| `gray-800`     | `#818a95` | `#656c76` | `#6c737e`           | `#79818d`          |
| `gray-900`     | `#656d77` | `#808994` | `#474a51`           | `#acb4bd`          |
| `gray-1000`    | `#595e67` | `#9199a4` | `#3f4248`           | `#b8bfc7`          |
| `gray-1100`    | `#4c5158` | `#a3aab4` | `#35383d`           | `#c8ced5`          |
| `gray-1400`    | `#1b1d22` | `#ebeef2` | `#1a1c21`           | `#f2f5f7`          |
| `red-300`      | `#ffefec` | `#470000` | `#ffdfda`           | `#590000`          |
| `red-400`      | `#ffdfda` | `#590000` | `#ffd1ca`           | `#640000`          |
| `red-900`      | `#d51928` | `#fd3e3c` | `#99001a`           | `#ff968c`          |

- Alpha grays: `alpha-gray-300` light `hsla(216, 89%, 18%, 0.06)`, dark `hsla(280, 41%, 90%, 0.06)`, light high
  contrast `hsla(213, 90%, 20%, 0.12)`, dark high contrast `hsla(270, 37%, 93%, 0.1)`; `alpha-gray-400` light
  `hsla(213, 90%, 20%, 0.12)`, dark `hsla(270, 37%, 93%, 0.1)`, light high contrast `hsla(215, 88%, 17%, 0.16)`, dark
  high contrast `hsla(227, 29%, 91%, 0.13)`; `alpha-gray-600` light `hsla(212, 97%, 12%, 0.26)`, dark
  `hsla(225, 46%, 95%, 0.2)`, light high contrast `hsla(215, 96%, 10%, 0.35)`, dark high contrast
  `hsla(213, 85%, 95%, 0.27)`.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss) (icon button pressed fill), theme
files `apps/web/res/themes/{light,dark,light-high-contrast}/css/`; tests
[ControlFills.test.browser.ts](../apps/web/src/telement/ControlFills.test.browser.ts),
[ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts) ("draws icon buttons in the
secondary icon gray"), [DarkTheme.test.browser.ts](../apps/web/src/telement/DarkTheme.test.browser.ts),
[SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Color roles); decision log 2026-11-17, 2026-11-21, 2026-11-23,
2026-11-24.

**Mobile notes:**

- Compound's mobile libraries carry the same primitives; check that the Compound version Element X pins resolves them
  to the values above.
- Touch has no hover: use the pressed fill for the touch-down state (Compose `indication`, SwiftUI `ButtonStyle`
  `isPressed`) instead of Material ripples or iOS's dimming, and the hover fill for pointer hover on iPad and Android
  with a mouse.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-025 Floating surfaces in dark themes

**What:** Shadows barely show on near-black, so in dark themes menus, pickers, the autocomplete, dropdowns and dialogs
sit one gray step above the page, with their fills and separators one step further.

**Behavior:**

- A floating surface repoints Compound's canvas, subtle, action and separator roles at the floating tokens, so
  everything inside keeps its usual roles.
- Raised that way in dark themes, a floating surface shares the color of other people's bubbles, so dark themes also
  give it a stronger shadow and a lighter dialog frame (Glass).
- Raised disabled fills, dividers, search selection and radio rings stay distinct; the player's speed menu is raised
  the same way.
- Every Compound menu is a floating surface with the floating shadow.

**Data and interop:** None sent (local presentation only). Tokens `--tl-color-bg-floating*`,
`--tl-color-bg-menu-critical-hovered`, `--tl-color-bg-menu-critical-pressed`, `--tl-color-separator-floating`,
`--tl-shadow-floating`, `--tl-shadow-floating-filter`:

- Light and light high contrast: surface `theme-bg`; hovered alpha-gray-300; pressed alpha-gray-400; subtle secondary
  gray-300; subtle primary gray-400; subtle pressed gray-500; destructive hovered red-300, pressed red-400; disabled
  gray-200; frame alpha-gray-400; separator gray-400; shadow `0 4px 24px rgb(0 0 0 / 10%)` (filter
  `drop-shadow(0 4px 12px rgb(0 0 0 / 10%))`).
- Dark and dark high contrast: surface `bg-canvas-default-level-1` (gray-300); hovered gray-400; pressed gray-500;
  subtle secondary gray-400; subtle primary gray-500; subtle pressed gray-600; destructive red-900 at 12% (hovered) and
  24% (pressed); disabled gray-400; frame alpha-gray-600; separator gray-500; shadow `0 4px 16px rgb(0 0 0 / 50%)`
  (filter `drop-shadow(0 4px 8px rgb(0 0 0 / 50%))`).
- Mixin `floatingSurface` sets: `bg-canvas-default`, `bg-canvas-disabled`, `bg-action-secondary-rest/-hovered/-pressed`,
  `bg-action-tertiary-rest/-hovered/-selected`, `bg-subtle-secondary`, `bg-subtle-primary`,
  `--tl-color-bg-subtle-pressed` and `separator-primary`.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_common.pcss`](../apps/web/res/css/_common.pcss) (`floatingSurface`, `.mx_Dialog`),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss); test
[ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts) ("raises menus, the autocomplete,
dropdowns and dialogs above a dark page", "keeps a dialog's Glass frame apart from the dialog's body");
[TELEMENT.md › Colors, type and components](../TELEMENT.md#colors-type-and-components) (Floating surfaces); decision log
2026-11-18.

**Mobile notes:**

- Give sheets, menus, popovers and alerts the floating colors explicitly in dark themes (gray-300: `#1d1f24` in dark,
  `#26282d` in dark high contrast), instead of Material 3's tonal elevation or iOS's default materials, which would
  introduce other grays.
- Telegram for iOS draws its context menus on blurred materials; Telement's surfaces are opaque. Opaque surfaces keep
  contrast predictable; the owner may choose blur on iOS.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-026 Contrast targets and accepted exceptions

**What:** Text targets 4.5:1 and everything else 3:1, with two deliberate exceptions taken from Telegram.

**Behavior:**

- Targets: 4.5:1 for text, 3:1 for non-text (icons, borders, focus indicators, control states).
- Exception 1: white on the light accent `#2481cc` is 4.1:1. Storybook's axe check and the Playwright accessibility
  check expect 4.1 for normal text.
- Exception 2: secondary text in the user's own bubble is Telegram's 80% white on the accent, 3.06:1; the own-bubble
  stories turn axe's color-contrast rule off.
- Examples of fixes made to reach 3:1: a keyboard-focused panel separator is drawn in the focus color, as its hover
  gray was under 3:1; high contrast themes fill an off switch's track with Compound's outline color; unselected theme,
  layout and image size choices use Compound's darker outline gray; dark high contrast rings a checked radio in the
  accent's border color; settings row secondary text darkens on hover and press to stay 4.5:1.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [preview.tsx](../packages/shared-components/.storybook/preview.tsx) (`contrastRatio` expected
4.1), [element-web-test.ts](../apps/web/playwright/element-web-test.ts),
[EventTileView.stories.tsx](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.stories.tsx)
(`ownBubbleContrast`),
[SeparatorView.module.css](../packages/shared-components/src/resize/separator/SeparatorView.module.css); test
[AppAccents.test.browser.ts](../apps/web/src/telement/AppAccents.test.browser.ts) ("… 3:1 or more against the card");
[TELEMENT.md › Colors, type and components](../TELEMENT.md#colors-type-and-components); decision log 2026-11-18.

**Mobile notes:**

- Use the same targets and exceptions. Check them with Android's Accessibility Scanner or Espresso accessibility
  checks, and on iOS with Accessibility Inspector or `XCUIApplication.performAccessibilityAudit()` (iOS 17+),
  allowing 4.1:1 for white on the accent.
- At larger Dynamic Type or font scale sizes, text counts as large and 3:1 suffices, so both exceptions pass there.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-027 Type scale and fonts

**What:** Only Compound's eight type sizes, with semibold in place of bold.

**Behavior:**

- Compound's sizes: body-xs 11px, body-sm 13px, body-md 15px, body-lg 17px, heading-sm 20px, heading-md 24px,
  heading-lg 28px, heading-xl 32px (all in rem from a 16px root, so they follow the font size setting).
- Mapping from upstream's other sizes: 12px → 13 (11 in badges), 18 → 20, 10 → 11; bold → semibold (600).
- Settings and their dialogs use 11, 13, 15 and 20, with `strong` at 600. Right panel card titles are 17px semibold,
  like the room name in the room header. Dialog titles are 20px semibold.
- Fonts are upstream's: Inter for text (bundled at 400, 500, 600 and 700 with italics; Compound's sans stack); Fira
  Code (bundled at 400) for code in messages, the composer and developer tools (`$monospace-font-family`); Compound's
  mono stack, which names Inconsolata but falls back to the system's `ui-monospace` as the web app doesn't bundle it,
  only in a few shared views such as the Markdown viewer; and the bundled Twemoji Mozilla font for emoji while "Use
  bundled emoji font" is on (its default).

**Data and interop:** None (local presentation only). Compound tokens: `--cpd-font-size-body-xs` 0.6875rem, `-body-sm`
0.8125rem, `-body-md` 0.9375rem, `-body-lg` 1.0625rem, `-heading-sm` 1.25rem, `-heading-md` 1.5rem, `-heading-lg`
1.75rem, `-heading-xl` 2rem; line height 1.5 for body sizes and 1.25 for headings; weights regular 400, medium 500,
semibold 600; letter spacing body-xs 0.0048em, body-sm −0.0031em, body-md −0.0088em, body-lg −0.0128em, heading-sm
−0.0166em, heading-md −0.0195em, heading-lg −0.0209em, heading-xl −0.0216em.

**Settings:** upstream's font size and system font settings (Appearance); `useBundledEmojiFont` (device, default on).

**Desktop reference:** [TELEMENT.md › Colors, type and components](../TELEMENT.md#colors-type-and-components) (Type);
[`_light.pcss`](../apps/web/res/themes/light/css/_light.pcss) (`$font-family`, `$monospace-font-family`),
[theme.ts](../apps/web/src/theme.ts) (font imports); tests
[SettingsContent.test.browser.ts](../apps/web/src/telement/SettingsContent.test.browser.ts),
[RightPanel.test.browser.ts](../apps/web/src/telement/RightPanel.test.browser.ts),
[Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) ("writes the title in Compound's
heading-sm"); decision log 2026-11-17, 2026-11-21, 2026-11-29.

**Mobile notes:**

- Use Compound's sizes in points (iOS) and sp (Android) so they scale with Dynamic Type and the font scale; the
  desktop font size setting maps to the system's text size, not an in-app slider.
- Open decision: Telegram uses the platform font (SF Pro on iOS, Roboto on Android); Telement Desktop uses Element's
  Inter. Check which font Element X's Compound uses and decide whether to follow Telegram or keep Inter.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-028 Identifiers drawn as typed

**What:** Matrix IDs, addresses, server names and code turn off Inter's contextual alternates, so an "x" between digits
isn't drawn as a multiplication sign.

**Behavior:**

- Applies to Matrix user and room IDs, room addresses, server names, usernames, copyable values and code: the user
  menu's Matrix ID, a listed person's ID, the disambiguating MXID after a sender name, settings row descriptions and
  code.
- Kerning and ligatures stay on; body text keeps the alternates. `font-variant-ligatures` can't do this, as the body's
  `font-feature-settings` would override it.
- Fixes element-web#25538 (upstream fix proposed in element-web#35996).

**Data and interop:** None (local presentation only). Token `--tl-font-feature-settings-identifier:
"kern" 1, "liga" 1, "calt" 0`.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css), `UserMenu.module.css`,
`RichItem.module.css`, `DisambiguatedProfile.module.css`,
[SettingsRow.module.css](../packages/shared-components/src/telement/settings/SettingsRow.module.css),
[`_common.pcss`](../apps/web/res/css/_common.pcss) (code); tests
[Identifiers.test.browser.ts](../apps/web/src/telement/Identifiers.test.browser.ts) ("draws an x between digits as an
x"), [Identifiers.test.tsx](../packages/shared-components/src/telement/Identifiers.test.tsx); decision log 2026-11-19.

**Mobile notes:**

- Needed only with a font that has this alternate (Inter does). Android: `TextStyle(fontFeatureSettings = "calt 0")`;
  iOS: a `UIFontDescriptor` feature setting with `kContextualAlternatesType` and `kContextualAlternatesOffSelector`.
- With SF Pro or Roboto (TL-FND-027), check an ID such as `@1x2:example.org` and skip this if it draws as typed.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-029 Radius tokens and concentric containers

**What:** Leaf elements take a fixed radius by role, and containers compute theirs from what they hold, so corners stay
concentric.

**Behavior:**

- Leaf radii:
    - inline 4px: `kbd`, inline code, code blocks, checkboxes, emoji cells, search highlights, icon tiles in cards;
    - row 8px: list and menu items, chat list rows, search results, settings rows, text fields, dropdowns, sticker
      cells;
    - bubble 12px: message bubbles and media flush with their edge, standalone cards (toasts, home page tiles,
      notices);
    - control, a pill: buttons, icon buttons, badges, chips, tabs, search fields, toggles.
- A container's radius is its child's radius plus the padding between them (plus any outside border), with no cap; if
  a container looks too round, its padding shrinks. Menus 8 + 4 = 12; surfaces 8 + 16 = 24; dialogs 14 + 16 = 30
  around their 28px close button, in a Glass frame of 30 + 12 = 42; the sticker sheet 26px at the top (36px buttons
  inset 8px) and 34px at the bottom (36px pill inset 16px).
- Bars and fields that can wrap keep their one-line radius, `calc(control height / 2 + inset)`, instead of a pill.
- Docked surfaces (chat list, timeline, panels, headers, composer bar, video stage) have no radius. Avatars (circles)
  in rows are exempt.
- Inside a bubble or a settings card, an inset child gets `max(12 − inset, 4px)`: a link preview in a bubble or media
  under a reply quote is 4; bordered boxes in a settings card round to a row's 8.
- Timeline cards read one property, `--MBody-border-radius`: 12 in the bubble layout, 8 in the modern and IRC layouts.
- Kept at upstream sizes: 76px space home tiles and 58px recently viewed tiles.
- Compound's geometry isn't redefined, except single overrides where Compound has no variable: tooltip radius (half a
  line plus 6px, a pill on one line) and no arrow, text-button underline, Button's lg size, and menus made only of
  items, separators and titles.

**Data and interop:** None (local presentation only). Tokens: `--tl-radius-inline` 4px (`--cpd-space-1x`),
`--tl-radius-row` 8px, `--tl-radius-bubble` 12px, `--tl-radius-control` `--cpd-radius-pill-effect`,
`--tl-radius-menu` 12px, `--tl-radius-surface` 24px, `--tl-radius-sheet` `26px 26px 34px 34px`.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss),
[`_common.pcss`](../apps/web/res/css/_common.pcss) (`.mx_Dialog`, `--MBody-border-radius`); tests
[CompoundOverrides.test.browser.ts](../apps/web/src/telement/CompoundOverrides.test.browser.ts),
[TimelineCards.test.browser.ts](../apps/web/src/telement/TimelineCards.test.browser.ts),
[Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts),
[SearchHighlight.test.browser.ts](../apps/web/src/telement/SearchHighlight.test.browser.ts) ("takes its radius from
--tl-radius-inline"); [TELEMENT.md › Radius and spacing](../TELEMENT.md#radius-and-spacing); decision log 2026-11-12,
2026-11-13, 2026-11-21.

**Mobile notes:**

- Define the same radius constants and compute containers from them. On iOS use `RoundedRectangle(cornerRadius:,
  style: .circular)` where concentric corners matter; `.continuous` (the system's squircle) doesn't stay concentric
  under this arithmetic.
- Sheets on iOS and Android have system corner radii at the screen's edge; the 26/34 sticker sheet rule applies to a
  sheet that floats.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-030 Spacing, control sizes and content edges

**What:** Compound's 4px spacing scale, 36px controls and one content edge per container.

**Behavior:**

- No new spacing scale: Compound's `--cpd-space-*` is a 4px scale. 10px and 14px have no token and round to 8 or 12
  and 12 or 16.
- Controls are 36px (Compound md), so some computed radii (22, 26) are off the 4px grid. Buttons with a label hold
  20px icons; icon buttons in headers and media viewers hold 24px ones (below).
- Smaller kinds: filter chips are 28px, so four fit at the chat list's default width (chat list, Polls dialog, Threads
  popup and pane): 1px border in `border-interactive-secondary`, 8px side padding, 13px medium text trimmed to its cap
  height, primary text; hovered, the border darkens to `border-interactive-primary` over `bg-subtle-primary`, and
  pressed fills `--tl-color-bg-subtle-pressed`. The selected chip takes the primary button's fill and text
  (`bg-action-primary-rest`, near-black in light themes, with `text-on-solid-primary`). Reaction chips are 24px, as in
  Telegram.
- Icon buttons in headers and media viewers hold 24px icons (Compound's own 36px icon button would draw 27px ones);
  legacy call buttons hold 20px ones.
- Menu rows are 32px with 4px insets (TL-FND-035).
- One content edge per container: 12px in the chat list, the room header, right panel cards and their headers; 16px in
  menus and settings cards; 24px in dialogs and the search dialog. Row highlights are rounded by 8 and sit 4px from a
  menu's or panel's edge (16px in the search dialog), so row content stays on the edge. A control puts its box on the
  edge.
- Equal insets: an icon or avatar sits as far from its box's start as from its top and bottom (menu rows excepted).
- Fields stack 16px apart at every font size, and a field at a settings card's top is 16px from its edge.
- Unread counters are 20px tall at the default font size, and one digit is a circle.

**Data and interop:** None (local presentation only). Tokens: `--tl-control-size` 36px (`--cpd-space-9x`),
`--tl-inset-menu` 4px, `--tl-inset-surface` 16px, `--tl-menu-row-size` 32px, `--tl-menu-icon-gap` 10px,
`--tl-menu-separator-spacing` 2px, `--tl-counter-inset` `round(calc((1.25rem - 1cap) / 2), 1px)`. Compound space: 0.5x
2px, 1x 4, 1.5x 6, 2x 8, 3x 12, 4x 16, 5x 20, 6x 24, 7x 28, 8x 32, 9x 36, 10x 40, 12x 48, 16x 64. Mixin `filterChip`
in `_common.pcss`; `controlIconButtonProps` (size `var(--tl-control-size)`, padding 6px) for 36px icon buttons with
24px icons.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[controlIconButtonProps.ts](../packages/shared-components/src/telement/core/controlIconButtonProps.ts),
[`_common.pcss`](../apps/web/res/css/_common.pcss) (`filterChip`); tests
[AppControls.test.browser.ts](../apps/web/src/telement/AppControls.test.browser.ts),
[Headers.test.browser.ts](../apps/web/src/telement/Headers.test.browser.ts),
[RightPanel.test.browser.ts](../apps/web/src/telement/RightPanel.test.browser.ts); [TELEMENT.md › Radius and
spacing](../TELEMENT.md#radius-and-spacing) (Controls are 36px, Equal insets, One content edge, Fields stack); decision
log 2026-11-12, 2026-11-13, 2026-11-23.

**Mobile notes:**

- Use the same points and dp values for spacing and visual sizes, but give touch targets at least 44pt (iOS) or 48dp
  (Android): a 36px control draws at 36 and takes touches across a larger frame, and 24 or 28px chips need the same.
- Telegram's mobile chat list uses larger rows and edges than macOS; size rows to the platform and keep the one-edge
  and concentric rules.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-031 Optical centering

**What:** Text and icons are centered on the pixels actually drawn, within 0.5px, not on their boxes.

**Behavior:**

- Measured on screenshots. Chrome rounds the space above a line down to a whole pixel and draws glyphs and inline
  icons on whole pixels, so labels in pills use `line-height: normal` or a whole-pixel line height.
- Text in a fixed-height pill (counters, chips) is trimmed to its cap height (`text-box: trim-both cap alphabetic`, or
  `line-height: 1cap` where that isn't supported).
- Icons sit a whole number of pixels inside their box.
- Reaction emoji, the date chevron and the arrow-key hints are centered by their painted pixels (2026-11-13).
- Browser tests measure radii, sizes and painted pixels with the real stylesheets and the app's font, so a merge that
  undoes one fails.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [TELEMENT.md › Radius and spacing](../TELEMENT.md#radius-and-spacing) (Centering by painted
pixels, Tests); browser tests in [apps/web/src/telement/](../apps/web/src/telement) (`*.test.browser.ts`, for example
[TimelinePieces.test.browser.ts](../apps/web/src/telement/TimelinePieces.test.browser.ts) and
[AppControls.test.browser.ts](../apps/web/src/telement/AppControls.test.browser.ts)); decision log 2026-11-13.

**Mobile notes:**

- Platform text layout differs from Chrome's. Center labels in pills and counters on cap height: iOS from
  `UIFont.capHeight`, Android from `Paint.FontMetrics` or Compose `LineHeightStyle(alignment = Center, trim = Both)`.
- Verify with screenshot tests (Paparazzi or Roborazzi on Android, swift-snapshot-testing on iOS, which Element X
  already uses) at 1x and 3x.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-032 Icon sizes, family and Telement glyphs

**What:** Four icon sizes, one icon family (Compound's), and two glyphs Telement adds.

**Behavior:**

- Sizes: 16 (menus, inline status, 24px buttons), 20 (composer, buttons with labels, 28px buttons, toasts, tabs,
  badges), 24 (header-class icon buttons including media viewer controls, right panel rows) and 48 (media play).
- One family: Compound's outline icons in menus, lists, headers and tabs; Solid only for badges, toasts and status; no
  legacy `res/img` icons.
- Where Compound's glyph is much smaller than its neighbors, its larger variant is used (`share-ios` for Share). Mark as
  read keeps Compound's filled envelope, which has no outline variant. An icon that fills its whole box, unlike
  Compound's, gets a 20px box so it looks as big as its neighbors.
- `DoubleCheckIcon`: Compound's check drawn twice on a 24 grid, the first moved 2.5 units left and the second 2.5 units
  right and clipped along a diagonal so its short arm starts past the first check's long arm. Telegram's read mark.
- `TrendingIcon`: Telegram's trending glyph on Compound's 24 grid with a 2px round stroke: a circle of radius 9 around
  a rising zigzag and its arrowhead.

**Data and interop:** None (local presentation only). Glyph paths:

```
DoubleCheckIcon (viewBox 0 0 24 24, fill currentColor), Compound's check path:
  "M9.55 17.575q-.2 0-.375-.062a.9.9 0 0 1-.325-.213L4.55 13q-.274-.274-.262-.713.012-.437.287-.712a.95.95 0 0 1 " +
  ".7-.275q.425 0 .7.275L9.55 15.15l8.475-8.475q.274-.275.713-.275.437 0 .712.275.275.274.275.713 0 .437-.275.712" +
  "l-9.2 9.2q-.15.15-.325.212a1.1 1.1 0 0 1-.375.063"
  drawn once with transform translate(-2.5 0), and once with translate(2.5 0) inside a clip path
  "M0.35 25 26.35 -1H30V25Z"
TrendingIcon (viewBox 0 0 24 24, stroke currentColor, width 2, round caps and joins, no fill):
  <circle cx="12" cy="12" r="9"/> <path d="M7.5 15l3.5-3.5 2.5 2.5 3.5-4"/> <path d="M14 9.5h3.5V13"/>
```

**Settings:** None.

**Desktop reference:** [DoubleCheckIcon.tsx](../packages/shared-components/src/telement/core/icons/DoubleCheckIcon.tsx),
[TrendingIcon.tsx](../packages/shared-components/src/telement/core/icons/TrendingIcon.tsx);
[TELEMENT.md › Colors, type and components](../TELEMENT.md#colors-type-and-components) (Icons); decision log
2026-11-17.

**Mobile notes:**

- Compound ships its icons for both platforms (`compound-ios`, Element X Android's `libraries/compound`). Add the two
  Telement glyphs as vector drawables (Android) and SVG symbol assets (iOS) from the paths above.
- Use Compound's icons, not SF Symbols or Material icons, so the family matches Desktop; Telegram's own mobile icons
  are its own and aren't reused.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-033 Shadows, tooltips and motion durations

**What:** A small, fixed set of shadows, one tooltip and three animation durations.

**Behavior:**

- Four kinds of shadow: floating (menus, pickers, dialogs; TL-FND-025), raised, edge and on media. Only the floating
  shadow has a token. The other three have no shared value: each feature that draws one sets its own, such as the
  floating round video note's `0 4px 24px rgb(0 0 0 / 24%)` and its paused glyph's
  `drop-shadow(0 0 4px rgb(0 0 0 / 40%))` over the video (TL-MED-025). The switch knob's shadow
  has its own token (TL-FND-043).
- Only Compound's tooltip, with no arrow (Telegram has none; shifted along a window edge an arrow hangs off the pill's
  rounded end) and a radius of half a line plus 6px: a pill on one line, a rounded rectangle once it wraps. Compound
  still offsets it by the arrow's 6px. Compound's release announcements keep their arrow.
- Two toasts on tokens (Element's toasts and the short toast, TL-FND-034).
- Three durations: 100ms (fills, as in the dialog footer's buttons), 200ms ease-out (the search field's slide) and
  300ms. The exceptions: the jump highlight's 1.5s fade, and the settings search flash (2s: two flashes, then a fade).
- With reduced motion, transitions stop and those two hold for 2s instead (TL-FND-053).

**Data and interop:** None (local presentation only). `--tl-shadow-floating` (TL-FND-025); `--tl-shadow-switch-knob`
`0 1px 3px rgb(0 0 0 / 25%), 0 0 1px rgb(0 0 0 / 20%)`.

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss) (tooltip); test
[CompoundOverrides.test.browser.ts](../apps/web/src/telement/CompoundOverrides.test.browser.ts) ("rounds a one-line
tooltip into a pill", "keeps the arrow of Compound's release announcements"); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (The rest); decision log 2026-11-12, 2026-11-23.

**Mobile notes:**

- Tooltips are a pointer and keyboard affordance; on touch use the accessibility label and, where Telegram does, a
  long-press hint. iPadOS pointer and Android mouse hover may show the same pill tooltip.
- Map the durations to the platform's animation APIs (`withAnimation(.easeOut(duration: 0.2))`, `tween(200,
  easing = EaseOut)`); platform transitions such as sheet presentation keep their system timing.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-034 Short toasts

**What:** Confirmations and small failures appear as a short toast that goes away after 3 seconds, as long as
Telegram's.

**Behavior:**

- Shown in Element's non-urgent toast area at the bottom left of the window, with the text only.
- Disappears after 3000ms. A toast shown with a key while the same key is still up is extended, not stacked (its text
  stays the first one's).
- Used for:
    - stickers: added to or removed from favorites, and favorites failures; recent stickers cleared, or failing to
      clear; the legacy personal pack moved to Telement's packs, or failing to move; a pack added, updated, saved
      partly, moved, removed, too large to save, not allowed in this room, or failing; pack icon and sticker zip import
      problems; a pack's link copied ("Link copied", upstream's string);
    - GIFs: "GIF saved", "GIF saved in place of the oldest one" when the list is full, removed, and failing to save,
      remove or send;
    - video and voice messages: "Hold longer to record" (keyed `hold-longer`, so repeated short presses extend one
      toast).

**Data and interop:** None (local presentation only). `SHORT_TOAST_DURATION_MS = 3000`.

**Settings:** None.

**Desktop reference:** [showShortToast.tsx](../apps/web/src/telement/toast/showShortToast.tsx); test
[showShortToast.test.tsx](../apps/web/src/telement/toast/showShortToast.test.tsx); [TELEMENT.md › Stickers
pane](../TELEMENT.md#stickers-pane) (toasts for sticker actions stay Element's, at the bottom left); decision log
2026-11-30.

**Mobile notes:**

- Android's `Toast.LENGTH_SHORT` is about 2s and `LENGTH_LONG` 3.5s, so use a Snackbar (or a custom overlay) with a
  3000ms duration. iOS has no system toast: use an overlay above the composer.
- Telegram's mobile apps show these as bottom overlays (bulletins on Android, the undo overlay on iOS), often with an
  Undo action; Telement's toasts have none.
- Post the text as an accessibility announcement (`UIAccessibility.post(.announcement)`,
  `View.announceForAccessibility` or a Compose live region).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-035 Menus: one geometry, trailing checks

**What:** Every floating menu and dropdown shares one geometry taken from Telegram for macOS, and the chosen option is
marked with a check at the row's end.

**Behavior:**

- 12px corners; 32px rows with no gaps (Telegram for macOS's 28px rows at 13px text, scaled to 15px; 40 felt too
  spacey); rows inset 4px from the menu's edge with an 8px highlight radius; 12px side padding, so content sits 16px
  from the menu's edge; 16px icons with the label 10px after; regular 15px text; separators spanning the highlights, 2px
  from the rows; title rows as tall as items, their line a separator. Legacy menus keep Element's 146px minimum width.
- Icons, checks, toggles and chevrons sit on the label's first line, also when the label wraps.
- The chosen option has a check at the row's end (16px from the menu's edge), in Compound's menus, value rows, the
  chat list's notification and sort menus and every legacy dropdown. An option that runs an action shows an icon in the
  check's place.
- Exception today: two legacy menus still mark the chosen option with Compound's 20px radio at the start: the legacy
  call menu's device choice (`DeviceContextMenu`) and the room directory's server picker (`NetworkDropdown`).
  TELEMENT.md says no menu has radios, so a port uses trailing checks there too.
- Only submenus have chevrons; other items show none when hovered.
- Destructive items are red, with a red hover as strong as the gray one (Compound's red-300 and red-400 in light
  themes, red-900 at 12% and 24% in dark ones).
- The highlight and the focus ring (2px, inside the highlight) show only while the keyboard is in use, not under the
  mouse: Radix focuses the item under the pointer, which the browser would ring after a key press.
- A value menu of more than 20 options (time zone, language) starts with a search pill.
- Context menus can carry a header above their list (the message menu's quick reactions).
- Tab or Shift+Tab closes a legacy context menu and returns focus to what opened it.
- Autocomplete, read receipts and search results share one dense list spec.

**Data and interop:** None (local presentation only). Tokens `--tl-radius-menu`, `--tl-menu-row-size`,
`--tl-inset-menu`, `--tl-menu-icon-gap`, `--tl-menu-separator-spacing`, `--tl-color-bg-menu-critical-*`;
`MAX_OPTIONS_WITHOUT_FILTER = 20`; the keyboard state comes from what-input's `data-whatintent` on the root element.

**Settings:** None.

**Desktop reference:** [`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss),
[Dropdown.tsx](../apps/web/src/components/views/elements/Dropdown.tsx),
[GenericDropdownMenu.tsx](../apps/web/src/components/structures/GenericDropdownMenu.tsx),
[IconizedContextMenu.tsx](../apps/web/src/components/views/context_menus/IconizedContextMenu.tsx),
[MenuRadioMark.tsx](../apps/web/src/telement/menus/MenuRadioMark.tsx),
[ValueRowView.tsx](../packages/shared-components/src/telement/settings/ValueRowView/ValueRowView.tsx); tests
[CompoundMenus.test.browser.ts](../apps/web/src/telement/CompoundMenus.test.browser.ts) ("marks the chosen option with a
check at its end, 16px from the menu's edge, as Telegram does", "draws no ring or highlight for the focus Radix gives
the item under the mouse"), [ContextMenus.test.browser.ts](../apps/web/src/telement/ContextMenus.test.browser.ts),
[ThreadsMenus.test.browser.ts](../apps/web/src/telement/ThreadsMenus.test.browser.ts),
[EmojiPickerMenus.test.browser.ts](../apps/web/src/telement/EmojiPickerMenus.test.browser.ts),
[Dropdown.test.tsx](../apps/web/src/components/views/elements/Dropdown.test.tsx); [TELEMENT.md › Radius and
spacing](../TELEMENT.md#radius-and-spacing) (Menus share one geometry), [Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Menus); decision log 2026-11-17, 2026-11-19, 2026-11-21; legacy
dropdowns got the trailing check on 2026-12-16, which has no decision log row.

**Mobile notes:**

- Touch menus need taller rows: 44pt on iOS and 48dp on Android are the platform minimums. Keep the other proportions
  (inset highlights, concentric corners, 16px icons with a 10px gap, separators spanning the highlights).
- iOS's native menus (`UIMenu`, SwiftUI `Menu` and `contextMenu`) put the check at the start and draw their own
  geometry; Telegram for iOS draws custom context menus. Decide between native menus and a custom one that follows this
  spec. Android's `DropdownMenu` can take a trailing check through `trailingIcon`.
- Value menus of more than 20 options become a searchable list screen on mobile.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-036 Dialog anatomy and widths

**What:** Every dialog has one layout and one of four widths by kind.

**Behavior:**

- Content, title, body and footer sit on a 24px edge. The dialog's padding is 16px at the top and 24px elsewhere, so
  the title's line starts where the 28px close button does, 16px from the top.
- Titles are 20px semibold (Compound heading-sm), start-aligned on the close button's line; hero cards (security flows,
  a big icon) center theirs. Every dialog has a close button on the title's line.
- Content starts 16px under the title; the footer's labels sit 24px under the content. Body text is the primary text
  color; help and subtitles are secondary.
- Widths, including the 24px padding on each side: 400px for confirmations and alerts (`ErrorDialog`, `QuestionDialog`,
  `TextInputDialog`, `ConfirmUserActionDialog`, `DeleteKeyStorageDialog`, Unpin all, the sign out dialog, Change
  recovery key); 480px for forms and any
  fixed-width dialog nobody sized (upstream's 752px strip is gone); 640px for lists and dialogs that show as much as a
  list (Forward, Invite, Add existing room, View source, developer tools, a widget's own dialog, the screen sharing
  picker, the Polls dialog, message edit history, the sticker pack editor, the rooms with their own notification
  setting, the verification method choice when it offers both ways); 560px for Import from Telegram (QR code and steps
  side by side); 980px for tabbed settings. The secure backup and cross-signing setup dialogs keep upstream's 560px
  content width (608px with the padding).
- Content that scrolls above the footer keeps whole focus rings: it ends 24px above the footer's line, or its scroll
  area reaches a little past the content edge.
- The dialog is a floating surface (TL-FND-025) with a 30px radius in a 42px Glass frame.
- Unchanged: image and video viewers, the search dialog (60vw, at most 704px), the spinner, maps and the dial pad.

**Data and interop:** None (local presentation only). `--dialog-close-button-size` 28px; mixin `dialogScrollArea`.

**Settings:** None.

**Desktop reference:** [`_common.pcss`](../apps/web/res/css/_common.pcss) (`.mx_Dialog`, `.mx_Dialog_fixedWidth`,
`dialogScrollArea`), [`_SettingsDialog.pcss`](../apps/web/res/css/views/dialogs/_SettingsDialog.pcss),
[`_ForwardDialog.pcss`](../apps/web/res/css/views/dialogs/_ForwardDialog.pcss),
[`_InviteDialog.pcss`](../apps/web/res/css/views/dialogs/_InviteDialog.pcss),
[`_VerificationPanel.pcss`](../apps/web/res/css/views/right_panel/_VerificationPanel.pcss),
[askQuestion.ts](../apps/web/src/telement/dialogs/askQuestion.ts); tests
[Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) ("puts the title, the content and the
footer's labels on a 24px edge", "makes the unpin all dialog a 400px confirmation"),
[SettingsDialog.test.browser.ts](../apps/web/src/telement/SettingsDialog.test.browser.ts),
[ForwardDialog.test.browser.ts](../apps/web/src/telement/ForwardDialog.test.browser.ts); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Dialogs); decision log 2026-11-21, 2026-11-23, 2026-11-29.

**Mobile notes:**

- Confirmations and alerts map to native alerts (`UIAlertController` `.alert` or SwiftUI `alert`, Android
  `AlertDialog`), keeping the button order (Cancel before the action) and red destructive actions.
- Forms and lists map to sheets or full screens with a title bar; the widths don't apply. Telegram for iOS uses action
  sheets for choices among actions; Telegram for Android uses dialogs with flat text buttons, which match Telement's
  footer (TL-FND-037).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-037 Dialog footer (Telegram text buttons)

**What:** Dialogs end in one shared footer of flat accent text buttons, as Telegram draws them.

**Behavior:**

- Buttons at the end of the last line, Cancel (or the other choices) before the action; red for destructive actions;
  no filled button.
- Each button is a 36px pill with its label 12px inside. Those 12px hang outside the footer's box, so the labels sit on
  the 24px content edges and the last button's 18px radius is concentric with the dialog's 30px corner.
- Labels 15px semibold in the accent. Hover fill alpha-gray-300 and pressed alpha-gray-400 (red-300 and red-400 for a
  destructive button in light themes); on those fills the accent label takes the accent's step for gray
  (TL-FND-023). In dark themes a destructive button's fills are red-900 at 12% and 24%, as the menus' red items are.
  Fills transition over 100ms, none with reduced motion.
- Disabled buttons use the disabled text color and the not-allowed cursor. A button that can't be used but has a tooltip
  saying why takes `aria-disabled`, which looks disabled and still shows the tooltip.
- An optional start slot holds a checkbox (Remember my choice) or a button whose label sits on the start edge (a red
  Remove).
- Buttons wrap and stack 8px apart. A spinner can sit 8px before a running action's label. Buttons are plain buttons,
  not form submits, unless `type` says otherwise.
- Used by: the encryption cards, hero cards, Unpin all, Share, Create a space, Add existing room, the restricted join
  rule dialog, export and import of room keys, the green shield confirmation (No before Yes), password steps, Delete
  key storage, the widget permission prompt, alerts and upstream dialogs merged since (the sign out dialog's Check
  recovery key, the recovery key's confirmation).

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [DialogFooterView](../packages/shared-components/src/telement/core/DialogFooterView) (`.tsx`,
`.module.css`; stories Default, Destructive, DisabledAction, AloneOk, WithStart, WithStartButton, Wrapping),
[DialogButtons.tsx](../apps/web/src/components/views/elements/DialogButtons.tsx); tests
[DialogFooterView.test.tsx](../packages/shared-components/src/telement/core/DialogFooterView/DialogFooterView.test.tsx),
[Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) ("draws the footer as text buttons in the
accent, Cancel before the action, the last box concentric with the corner", "sizes footer buttons to their labels, 8px
apart"), [LegacyDialogButton.test.browser.ts](../apps/web/src/telement/LegacyDialogButton.test.browser.ts);
[TELEMENT.md › Colors, type and components](../TELEMENT.md#colors-type-and-components) (Dialogs); decision log
2026-11-12, 2026-11-21, 2026-11-23.

**Mobile notes:**

- Android: `AlertDialog` text buttons already follow this (accent text, Cancel before the action); set the
  destructive button's text red and the fills to Telement's.
- iOS: `UIAlertController` styles `.cancel` and `.destructive` give the order and the red; its buttons are full-width
  rows, not Telegram for macOS's text buttons. A custom sheet can follow the spec where a dialog holds a form.
- Keep the disabled-with-reason pattern: a disabled action explains itself through its accessibility hint.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-038 Empty state view

**What:** Every empty panel or popover uses one shared view: an icon tile, then text, then buttons.

**Behavior:**

- An icon in a 56px tile (12px padding, so a 32px icon; 8px radius; alpha-gray-300 fill; secondary icon color), then
  the text, then buttons, centered both ways in the space given, 16px apart. The description is 8px under the title.
- Panel size (right panel, chat list, space home): 16px padding at the top and bottom and 12px at the sides (the
  card's edge); 20px semibold title in the primary color; 15px description in the secondary color; text at most 360px
  wide; buttons stacked at the text's width (360px at most), 16px apart, 24px under the text.
- Compact size (popovers): 12px padding at the top and bottom and 16px at the sides; no title; a 13px secondary
  caption at most 280px wide; an optional centered text button such as Retry 16px under it.
- In the right panel's cards (such as empty Files, Pinned messages and Extensions) the view sits over upstream's glow,
  recolored to the accent: a radial gradient from the accent icon color at 12% to transparent, kept at Element's size
  and place (642 × 775px, rotated −89.69°, off the card's end).
- Example: an empty space's home shows "No rooms yet", with Add existing room and New room for people who may add
  rooms.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [EmptyStateView](../packages/shared-components/src/telement/core/EmptyStateView) (`.tsx`,
`.module.css`, stories); test
[EmptyStateView.test.tsx](../packages/shared-components/src/telement/core/EmptyStateView/EmptyStateView.test.tsx),
[SpaceHome.test.browser.ts](../apps/web/src/telement/SpaceHome.test.browser.ts),
[AppAccents.test.browser.ts](../apps/web/src/telement/AppAccents.test.browser.ts) ("tints the right panel's empty state
with the accent at the strength of Element's green"); right panel glow in
[`_EmptyState.pcss`](../apps/web/res/css/views/right_panel/_EmptyState.pcss) and
[EmptyState.tsx](../apps/web/src/components/views/right_panel/EmptyState.tsx); [TELEMENT.md › Radius and
spacing](../TELEMENT.md#radius-and-spacing) (Visible results › Empty states); decision log 2026-11-23.

**Mobile notes:**

- Build one shared empty state view with the two sizes; on phones the panel size fills the screen's content area and
  the buttons span the text's width.
- Telegram's mobile apps often use an animated sticker in empty states; Telement uses Compound icons, as it can't reuse
  Telegram's animations (TL-FND-055).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-039 Form fields

**What:** Legacy and Compound text fields share one spec: 36px, one border, a label that floats onto the border.

**Behavior:**

- 36px tall, 1px border in Compound's `border-interactive-secondary`, 8px radius, text 12px inside, 15px regular text.
- Hover darkens the border (`border-interactive-hovered`); focus turns it the focus color, without Compound's hover
  shadow or 2px ring. The focus color is a step deeper than the accent in light themes, so a focused label stays 4.5:1.
- A legacy field's label sits inside the field until focus or a value, then floats onto the middle of the top border;
  a Compound field's label sits on the border all the time. There it is 11px secondary text on the field's background,
  its text where the input's starts; it takes the focus color while focused and red when invalid.
- One invalid look (red border and label) and one disabled look (Compound's disabled border, gray fill, disabled text).
  Read-only fields have a `bg-subtle-secondary` border.
- A placeholder that only repeats the label is hidden; a field named only by an `aria-label` has no floated label.
- Copy fields are 36px read-only fields. The phone number's country code sits inside the field. The password field's
  reveal button is a 28px icon button with a 20px icon, centered in the field.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [Field.tsx](../apps/web/src/components/views/elements/Field.tsx),
[`_Field.pcss`](../apps/web/res/css/views/elements/_Field.pcss),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss) (fields, password reveal, floating
label); tests [AppControls.test.browser.ts](../apps/web/src/telement/AppControls.test.browser.ts) ("legacy text
fields"), [ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts); [TELEMENT.md › Colors,
type and components](../TELEMENT.md#colors-type-and-components) (Fields); decision log 2026-11-13 (legacy dropdowns
match the text fields), 2026-11-17 (one field spec).

**Mobile notes:**

- Android: Compose `OutlinedTextField` already floats its label onto the border; set its shape (8dp), colors and text
  style to this spec, with a 36dp visual height inside a 48dp touch target or the platform's default height.
- iOS has no floating-label field; build one, or use Telegram for iOS's style (labels above or inside grouped rows),
  as Element X does in its forms. Decide per screen.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-040 Telegram search field

**What:** Every search is Telegram's filled pill: centered at rest, sliding to the start once in use.

**Behavior:**

- A 36px pill filled with `bg-subtle-secondary`, 15px text. At rest the 20px magnifier (secondary icon color) and the
  placeholder sit in the middle, 8px apart.
- On focus or with text they slide to the start edge, 12px in (0.2s ease-out, instant with reduced motion), and a round
  clear button fades in at the end: a 28px target 4px from the end with a 16px filled circle (`icon-tertiary`,
  `icon-secondary` when hovered) under a 16px cross in `icon-on-solid-primary` (the page's color: white in light themes,
  near-black in dark ones). The placeholder is secondary text; typed text is primary.
- The placeholder defaults to "Search" and is also the field's accessible name; the clear button's is "Clear search".
  Autocomplete and spellcheck are off. The focus ring is drawn inside the pill (2px, focus color), so a container can't
  clip it.
- Clearing with the pointer also releases the focus, to what holds the field (such as the dialog, which still closes on
  Escape), so the field rests again; clearing from the keyboard keeps the focus in the field.
- A button variant draws the resting pill as a 36px circle around the magnifier (settings search in windows up to
  1024px wide), hovering in `bg-subtle-primary`.
- Compound's own search field is drawn as the same filled pill.

**Data and interop:** None (local presentation only). Strings `action|search` ("Search"), `telement|search_field|clear`
("Clear search").

**Settings:** None.

**Desktop reference:** [SearchFieldView](../packages/shared-components/src/telement/core/SearchFieldView)
(`SearchFieldView.tsx`, `SearchFieldButtonView.tsx`, `.module.css`, stories); test
[SearchFieldView.test.tsx](../packages/shared-components/src/telement/core/SearchFieldView/SearchFieldView.test.tsx);
[TELEMENT.md › Behavior changes](../TELEMENT.md#behavior-changes) (Search fields); decision log 2026-11-24.

**Mobile notes:**

- Telegram for iOS's search bar centers its placeholder at rest and slides it to the start on focus, as here; build it
  custom, as `UISearchBar` and `.searchable` start-align it. Add Telegram for iOS's Cancel button beside the active
  field, which closes the search and the keyboard.
- Telegram for Android opens search from a toolbar icon into a full-width field; a pill at the top of the chat list
  that behaves as above keeps the two ports alike. Decide per platform.
- Tapping the clear button keeps the keyboard up on mobile, as Telegram does; the pointer rule (release the focus)
  applies to a mouse.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-041 Search text normalization

**What:** Value filters and settings search compare text lower-cased and without accents, word by word.

**Behavior:**

- Text is lower-cased without the locale (so a Turkish "I" doesn't become a dotless "ı"), then decomposed (NFKD) with
  combining marks removed.
- A query splits into words on anything but letters and digits. A query of only spaces or punctuation doesn't filter.
- The search pill of value menus with more than 20 options (time zone, language): an option stays when every word of
  the query appears anywhere in its normalized label or its other names (`searchTerms`), and the options keep their
  order. "sao paulo" finds "São Paulo", "buenos aires" finds "America/Argentina/Buenos_Aires".
- Settings search (TL-SET-006) is stricter: every word of the query must start a word of the setting's path (tab,
  group, label). Settings whose label starts with the whole query come first, then those whose label alone holds every
  word, then the rest, each in the order the index lists them, at most 50.
- The emoji, sticker and GIF pickers search their own way (see the stickers and GIFs area).

**Data and interop:** None (local presentation only).

```ts
normalizeSearchText = (text) => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
searchWords = (text) =>
    normalizeSearchText(text)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);
```

**Settings:** None.

**Desktop reference:** [searchText.ts](../packages/shared-components/src/telement/core/searchText.ts),
[filterChoices.ts](../packages/shared-components/src/telement/settings/ValueRowView/filterChoices.ts),
[SettingsSearchViewModel.ts](../apps/web/src/viewmodels/telement/settings/SettingsSearchViewModel.ts); test
[searchText.test.ts](../packages/shared-components/src/telement/core/searchText.test.ts).

**Mobile notes:**

- Android: `java.text.Normalizer.normalize(text.lowercase(Locale.ROOT), Normalizer.Form.NFKD)` then remove `\p{M}`.
- iOS: `text.lowercased()` with `decomposedStringWithCompatibilityMapping` and the combining marks removed, or
  `folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)`; check that the result matches the tests'
  cases.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-042 Buttons, text buttons and links

**What:** A short set of button kinds on Compound's md geometry, standalone text buttons without underline, and inline
links that keep it.

**Behavior:**

- Kinds: filled, outline and plain (each with a destructive variant), inline links, and icon buttons at 24, 28 and
  36px. The 32px icon buttons and the `_sm` kinds are gone.
- Pill buttons take Compound's md geometry: 36px tall, 20px side padding (16px before an icon). Compound's Button at
  its default size lg (48px) takes the md geometry too, so its callers don't change.
- Every button uses Compound's disabled look rather than fading: disabled text (`text-disabled`); an outline button
  keeps its gray outline (`border-interactive-secondary`) on `bg-subtle-secondary`; a filled one, red included, turns
  `bg-subtle-primary`. Filled primary buttons are Compound's `bg-action-primary-rest` (near-black in light themes,
  near-white in dark ones) with `text-on-solid-primary`, not the accent; destructive filled ones are
  `bg-critical-primary`.
- Standalone text and link buttons have no underline and are semibold. Inline links keep their underline, regular or in
  the weight of the sentence around them, in the accent.
- Every link that leaves the app is an underlined `ExternalLink` followed by Compound's pop-out icon: 11px at the
  default font size, 4px after the last word and kept on that word's line. It opens a new tab (`target="_blank"`).
- Link preview titles use the text color.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [ExternalLink](../packages/shared-components/src/telement/core/ExternalLink) (`.tsx`,
`.module.css`), [`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss) (Button lg, tertiary
underline), [`_common.pcss`](../apps/web/res/css/_common.pcss) (legacy buttons); tests
[ExternalLink.test.tsx](../packages/shared-components/src/telement/core/ExternalLink/ExternalLink.test.tsx),
[InlineLinks.test.browser.ts](../apps/web/src/telement/InlineLinks.test.browser.ts) ("keeps a leaving link's icon on
the line of its last word"), [AppControls.test.browser.ts](../apps/web/src/telement/AppControls.test.browser.ts)
("gives a button without a size the 36px geometry of size md"); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Buttons); decision log 2026-11-12, 2026-11-19.

**Mobile notes:**

- Element X's Compound buttons exist on both platforms; set their size to the md geometry. On touch, external links
  open in an in-app browser tab (`SFSafariViewController`, Custom Tabs) or the browser; keep the pop-out icon after
  external links in text.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-043 Switches and radios

**What:** Telegram's switches, filled gray when off, and Compound's radios with one label gap everywhere.

**Behavior:**

- Switches (Compound's and the legacy `ToggleSwitch`): the off track is filled with its surface's separator gray
  instead of outlined; the knob is white in both states with a soft shadow. The border stays, in the track's color, so
  forced colors still outline the track. Compound's switch size is unchanged.
- High contrast themes fill the off track with Compound's outline color (`border-interactive-primary`), as the separator
  gray is under 3:1 against the page, as in Telegram.
- A disabled switch keeps Compound's disabled knob (flat, no shadow) and checked track; off, its track is the
  separator gray.
- Radios are Compound's 20px, filled with the accent and an 8px white dot when checked, the label 12px after, rows
  12px apart. The legacy `StyledRadioButton` is drawn the same way.
- In dark high contrast the accent fill is under 3:1 on dark cards, so a checked radio is ringed in the accent's border
  color, poll options in bubbles included; elsewhere the ring is the fill.
- Unselected theme, layout and image size choices use Compound's darker outline gray, 3:1 or more against the card.

**Data and interop:** None (local presentation only). Tokens `--tl-shadow-switch-knob`; `--tl-color-bg-switch-off`
(only in high contrast themes; elsewhere the off track falls back to `separator-primary`);
`--tl-color-border-radio-checked` (`border-accent-primary` in dark high contrast, `initial` elsewhere).

**Settings:** None.

**Desktop reference:** [tokens.css](../packages/shared-components/src/telement/tokens.css),
[`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss),
[`_ToggleSwitch.pcss`](../apps/web/res/css/views/elements/_ToggleSwitch.pcss),
[`_StyledRadioButton.pcss`](../apps/web/res/css/views/elements/_StyledRadioButton.pcss); tests
[ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts) ("fills an off switch's track with
the separator gray, Compound's outline gray in high contrast", "draws a white knob with a soft shadow on an enabled
switch"), [AppAccents.test.browser.ts](../apps/web/src/telement/AppAccents.test.browser.ts) ("ring Compound's and the
legacy radios 3:1 or more against the card"); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Switches, Choices in settings); decision log 2026-11-19,
2026-11-21, 2026-11-23.

**Mobile notes:**

- iOS's `UISwitch` and SwiftUI `Toggle` already look like Telegram's (filled gray off track, white knob with a shadow);
  tint the on track with the accent fill.
- Android's Material 3 `Switch` outlines its off track; set `uncheckedTrackColor` and `uncheckedBorderColor` to the
  separator gray (the outline color in high contrast), the thumb white in both states and no thumb icon. Telegram for
  Android draws its switch custom in the same filled style.
- Radios: Compose `RadioButton` colors to the accent fill with a white dot needs a custom drawing; iOS has no radio, so
  single choices use checkmark rows (Telegram for iOS does the same).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-044 Telegram letter avatars

**What:** Avatars without a photo use Telegram's look, a gradient with white initials, and every avatar shows its
letters until its photo has loaded.

**Behavior:**

- A top-to-bottom gradient from Telegram's avatar palette with white initials, in every theme (Compound's pastel and
  dark circles had no contrast with hovered rows, 1.0:1). The gradient runs under the avatar's transparent border to
  its edge. Exception: in the live location list and the user's own sharing status, a letter avatar keeps upstream's
  2px live-location ring (`$location-live-color`), as photos there do (TL-ROM-022).
- Each of Compound's six avatar colors maps to the nearest Telegram hue (table below). The color comes from the ID as
  Compound computes it: the sum of the ID's UTF-16 code units, modulo 6, plus 1.
- The initial is the first grapheme of the name, after a leading `@`, `#` or `+`, uppercased, in Compound's bold
  Inter at 56.25% of the avatar's size (at most 60px), centered.
- An avatar shows its letters until its photo loads and keeps them if the photo fails; nothing moves when the photo
  appears. Photos shown once in the session are remembered, so a remounted avatar (as when the chat list scrolls)
  shows its photo at once. Settings avatars request the `mxc` thumbnail from the first render.
- Eleven avatar sizes: 14, 16, 20, 24, 32, 36, 40, 48, 64, 80 and 120px.

**Data and interop:** None (local presentation only); the color is derived from the Matrix user or room ID, so every
Telement client shows the same color for the same ID.

| Compound color | Top       | Bottom    |
| -------------- | --------- | --------- |
| 1              | `#a0de7e` | `#54cb68` |
| 2              | `#53edd6` | `#28c9b7` |
| 3              | `#e0a2f3` | `#d669ed` |
| 4              | `#82b1ff` | `#665fff` |
| 5              | `#ff885e` | `#ff516a` |
| 6              | `#ffcd6a` | `#ffa85c` |

**Settings:** None.

**Desktop reference:** [`_CompoundOverrides.pcss`](../apps/web/res/css/telement/_CompoundOverrides.pcss),
[Avatar.tsx](../packages/shared-components/src/telement/core/Avatar/Avatar.tsx),
[BaseAvatar.tsx](../apps/web/src/components/views/avatars/BaseAvatar.tsx); tests
[Avatar.test.tsx](../packages/shared-components/src/telement/core/Avatar/Avatar.test.tsx),
[CompoundOverrides.test.browser.ts](../apps/web/src/telement/CompoundOverrides.test.browser.ts) ("draws letter avatars
as Telegram's gradients with white initials, one for each of Compound's colors", "an avatar whose photo is loading"),
[LiveLocationAvatars.test.browser.ts](../apps/web/src/components/views/beacon/LiveLocationAvatars.test.browser.ts) ("has
the 2px ring that marks a live sharer"); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Letter avatars, The rest); decision log 2026-11-18,
2026-11-23, 2026-12-17 ("The live location list and your own sharing status draw avatars at 32px; letter avatars there
keep upstream's purple ring").

**Mobile notes:**

- Draw the same gradients with white initials. Check that Element X's avatar color hash matches Compound Web's (sum of
  UTF-16 code units, modulo 6, plus 1); this isn't confirmed yet. If it differs, use Compound Web's so a person has the
  same color on every Telement client.
- Show the initials as the placeholder while the photo loads (Kingfisher on iOS, Coil on Android) and keep them on
  failure; cache shown photos in memory so list cells don't flash.
- Telegram's mobile apps use the same gradient style with a seven-color palette of their own.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-045 Presence dot only when online

**What:** Someone offline, or whose presence is unknown, has no presence dot and no avatar notch anywhere, as in
Telegram.

**Behavior:**

- Applies to the chat list, DM avatars, the room header, the member list, the search dialog and other dialogs.
- Online (or `currently_active`), away (`unavailable`) and busy (`busy`, or MSC3026's unstable
  `org.matrix.msc3026.busy`) keep Element's dots; offline and unknown show nothing.
- An offline DM avatar is still wrapped in its decoration, so coming online doesn't reload the image.
- A low priority, video or public room's badge still takes precedence over presence, as in Element.

**Data and interop:** reads `m.presence` as Element does; nothing sent changes. With `enable_presence_by_hs_url`
false for matrix.org (TL-FND-009), matrix.org accounts show no presence.

**Settings:** None.

**Desktop reference:** [RoomAvatarViewModel.ts](../apps/web/src/components/viewmodels/avatars/RoomAvatarViewModel.ts),
[DecoratedRoomAvatar.tsx](../apps/web/src/components/views/avatars/DecoratedRoomAvatar.tsx),
[PresenceIconView.tsx](../apps/web/src/components/views/rooms/MemberList/tiles/common/PresenceIconView.tsx); Playwright
`presence/presence.spec.ts`; [TELEMENT.md › Behavior changes](../TELEMENT.md#behavior-changes) (Presence); decision log
2026-11-24.

**Mobile notes:**

- Show the dot only for online, away and busy. Telegram's mobile apps show a dot only for people who are online.
- Check what Element X shows for presence; if it shows none, decide whether the port adds the dot.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-046 Instant theme switch

**What:** Switching theme repaints the whole app in one frame; nothing fades from the old theme's colors.

**Behavior:**

- Applies to every switch: light, dark, high contrast and match system.
- Every CSS transition is suspended while the theme changes and resumes two animation frames after the new theme is
  drawn, so hover and press transitions work again afterwards.
- Overlapping switches keep transitions off until the last one finishes.
- Compound's theme class is set only once the new stylesheet has loaded, so Compound's tokens and the app's styles
  change in the same frame.

**Data and interop:** None (local presentation only). Root class `mx_TelementThemeSwitching` while switching, under
which `transition: none !important` applies to every element and its `::before`, `::after` and `::placeholder`.

**Settings:** None.

**Desktop reference:** [suspendTransitions.ts](../apps/web/src/telement/theme/suspendTransitions.ts),
[theme.ts](../apps/web/src/theme.ts), [`_ThemeSwitch.pcss`](../apps/web/res/css/telement/_ThemeSwitch.pcss); tests
[suspendTransitions.test.ts](../apps/web/src/telement/theme/suspendTransitions.test.ts),
[ThemeSwitch.test.browser.ts](../apps/web/src/telement/ThemeSwitch.test.browser.ts) ("draws buttons, fields and
switches in the new theme's colors in the frame the theme changes"); [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (A theme switch is instant); decision log 2026-11-29.

**Mobile notes:**

- SwiftUI and Compose recolor at once when the color scheme changes. Don't animate theme colors: colors driven by
  `animateColorAsState` or `withAnimation` should snap when the theme, not the state, changes.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-047 Unified keyboard focus ring

**What:** One keyboard focus ring for the whole app, Compound's, under every stylesheet.

**Behavior:**

- Compound's 2px ring in the focus color, 1px outside the element, following its corners. It sits in the lowest
  cascade layer, so a component's own ring (inset or none) wins.
- Upstream's transparent outlines ("for enhanced visibility under contrast control") apply only in forced colors and
  never to a focused element.
- A focused message is marked by the selected band instead of a ring (TL-TML-023). A focused panel separator is drawn
  in the focus color.
- Pictures and video posters, which their bubble or frame clips, hidden media and the floating video note draw the
  ring inside themselves over the picture, in the page's focus color even in the user's own bubbles, with a 1px white
  line inside it so it shows on any picture; above a caption its top corners follow the bubble's.
- Menu items draw the ring inside their highlight, only while the keyboard is in use (TL-FND-035). The selected
  settings tab is ringed in white, a ring's width inside its plate.
- Scroll areas, timelines and viewers that a click focused draw no ring at the next key press; the controls in them
  keep theirs.
- Dialogs with tabs focus the selected tab when they open but don't ring it when a click opened them.

**Data and interop:** None (local presentation only). `:focus-visible { outline: var(--cpd-border-width-2) solid
var(--cpd-color-border-focused); outline-offset: var(--cpd-border-width-1); }` in the `compound-tokens` layer; mixin
`forcedColorsOutline`.

**Settings:** None.

**Desktop reference:** [FocusRing.pcss](../apps/web/res/css/telement/FocusRing.pcss),
[`_common.pcss`](../apps/web/res/css/_common.pcss) (`forcedColorsOutline`),
[SeparatorView.module.css](../packages/shared-components/src/resize/separator/SeparatorView.module.css); tests
[FocusRings.test.browser.ts](../apps/web/src/telement/FocusRings.test.browser.ts) ("rings what has no ring of its own
in Compound's ring, 2px in the focus color and 1px outside", "in forced colors"),
[TimelineNavigation.test.browser.ts](../apps/web/src/telement/TimelineNavigation.test.browser.ts); [TELEMENT.md ›
Colors, type and components](../TELEMENT.md#colors-type-and-components) (Focus; the picture ring since 2026-12-17),
[Behavior changes](../TELEMENT.md#behavior-changes) (Focus after a click); decision log 2026-11-21, 2026-12-01,
2026-12-17 ("A video's poster and a picture ring keyboard focus inside themselves, in the page's focus color with a
white line inside").

**Mobile notes:**

- Applies to hardware keyboards (iPad, Android tablets and Chromebooks) and to switch control, not to touch.
- iOS: Full Keyboard Access draws the system's focus ring; SwiftUI `focusable()` with a custom `focusEffect` can draw
  the 2px focus-color ring. Android: draw a 2dp border in the focus color when `onFocusChanged` reports focus from a
  keyboard (`InputMode.Keyboard`).
- VoiceOver and TalkBack draw their own cursors; leave those alone.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-048 Keyboard navigation and focus order

**What:** Tab follows what is drawn, composite widgets are one Tab stop each, and keys go to the innermost thing that
handles them.

**Behavior:**

- Tab follows the order things are drawn in.
- Room info and the chat list filters are one Tab stop each, moved through with the arrow keys, Home and End.
- Virtualized lists (chat list, member list) are a Tab stop only while the focus is outside them, so Tab reaches an
  item scrolled out of view and Shift+Tab leaves. Pressing their scrollbar keeps the focus instead of scrolling back.
- Tab leaves an empty composer at once (there is nothing to complete). Tab and Shift+Tab close a legacy context menu
  and return focus to its opener.
- A name is a button only where clicking it does something: a reply quote is one Tab stop (the link that jumps to its
  message), and member list names are not Tab stops.
- A dialog ignores a key that something inside it already handled (`defaultPrevented`), so Escape in a menu closes
  only the menu.
- Dialogs with tabs (user, room and space settings) focus the selected tab when they open, so Escape works at once.
- In the search dialog, the Forward dialog and value row menus the pointer and the arrow keys move one shared
  selection, so only one row is highlighted. The Forward dialog's preview is inert.
- A message's time comes after its links and reactions in Tab order. The arrow key that edits the last message skips
  polls. A thread's message takes focus on right-click as the room's do.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [RovingMenu.tsx](../apps/web/src/telement/right-panel/RovingMenu.tsx),
[virtualized-list.ts](../packages/shared-components/src/core/VirtualizedList/virtualized-list.ts),
[BasicMessageComposer.tsx](../apps/web/src/components/views/rooms/BasicMessageComposer.tsx), `RoomListPrimaryFilters`;
tests [TimelineNavigation.test.browser.ts](../apps/web/src/telement/TimelineNavigation.test.browser.ts),
[ForwardDialog.test.browser.ts](../apps/web/src/telement/ForwardDialog.test.browser.ts), Playwright
`accessibility/keyboard-navigation.spec.ts`; [TELEMENT.md › Behavior changes](../TELEMENT.md#behavior-changes)
(Keyboard, Dialogs with tabs); decision log 2026-11-21, 2026-11-23, 2026-11-24.

**Mobile notes:**

- The same order serves screen readers: set the accessibility order to the visual order (SwiftUI
  `accessibilitySortPriority`, Compose `traversalIndex` and `isTraversalGroup`) and group composite widgets (filter
  chips, room info rows) as one element with adjustable or custom actions.
- With hardware keyboards, make the chip row and lists focus groups that arrow keys move through (Compose
  `focusGroup`, SwiftUI `focusSection`).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-049 Keyboard shortcuts added, changed and removed

**What:** Telegram's shortcuts for searching, choosing a reply target and switching the recorder, on top of Element's.

**Behavior:**

- New: Ctrl+Shift+F (Cmd+Shift+F on macOS) "Search all chats" focuses the chat list's search field (also Edit › Search
  All Chats on Desktop).
- Changed: Ctrl/Cmd+F always opens and focuses the open chat's search bar, with no setting; in a browser it no longer
  opens the browser's find. With no chat open it does what Ctrl/Cmd+Shift+F does.
- New: Ctrl/Cmd+Up and Ctrl/Cmd+Down choose the message to reply to (the previous, or the next; past the last one
  stops replying), only in the room's plain composer while it is empty or a message is already being chosen; with text,
  and in threads, they move the caret. They are Telegram Desktop's keys (Cmd on macOS, where Ctrl+Up/Down belong to
  Mission Control).
- New: Ctrl+Alt+V (Cmd+Option+V on macOS) switches the record button between voice and video messages. Alt+V opens
  Desktop's View menu on Windows and Linux, Option+V types "√" on macOS and Ctrl/Cmd+Shift+V pastes as plain text.
  Where AltGr+V types a character, the character wins; on macOS a letter typed with Option is matched by its key
  position.
- Changed: the room list section collapse and expand keys (Left and Right arrows) now fold spaces in the space bar,
  listed under Navigation. Jumping to the first unread message is only Shift+Page Up (the top bar is gone).
- Removed: Ctrl/Cmd+; for the sticker picker, and the `ctrlFForSearch` setting.
- Kept: Ctrl/Cmd+K opens Element's search dialog, as Telegram's opens its quick switcher.
- Settings › Keyboard draws keys as flat tiles, as the search dialog does: 24px tall and at least 24px wide, 8px side
  padding, 4px radius, `bg-subtle-primary` fill, 13px medium secondary text in the app's font (not monospace); an arrow
  key is a square 24px tile around Compound's 16px arrow, with the arrow as hidden text for screen readers and copying.
  Rows are at least 32px, the keys centered on the name.

**Data and interop:** None (local presentation only). Actions `KeyBinding.telementSearchAllChats`,
`KeyBinding.telementReplyToPreviousMessage`, `KeyBinding.telementReplyToNextMessage`,
`KeyBinding.telementSwitchRecordMode`; `KeyBinding.searchInRoom` Ctrl/Cmd+F; removed `KeyBinding.showStickerPicker`.
Strings `telement|keyboard|search_all_chats` "Search all chats", `…|reply_to_previous_message` "Reply to the previous
message", `…|reply_to_next_message` "Reply to the next message", `…|switch_voice_video_messages` "Switch between voice
and video messages", `…|space_bar_collapse_space` "Collapse a space in the space bar", `…|space_bar_expand_space`
"Expand a space in the space bar".

**Settings:** Removed `ctrlFForSearch` ("Use Ctrl + F to search timeline").

**Desktop reference:** [KeyboardShortcuts.ts](../apps/web/src/accessibility/KeyboardShortcuts.ts),
[KeyboardShortcutUtils.ts](../apps/web/src/accessibility/KeyboardShortcutUtils.ts),
[KeyBindingsDefaults.ts](../apps/web/src/KeyBindingsDefaults.ts),
[KeyBindingsManager.ts](../apps/web/src/KeyBindingsManager.ts) (`isOptionLetter`),
[LoggedInView.tsx](../apps/web/src/components/structures/LoggedInView.tsx),
[`_KeyboardShortcut.pcss`](../apps/web/res/css/views/settings/_KeyboardShortcut.pcss); [TELEMENT.md › Next
version](../TELEMENT.md#next-version), [Behavior changes](../TELEMENT.md#behavior-changes) (Replying, Unread mentions,
Chat list search); decision log 2026-11-23, 2026-12-02, 2026-12-11.

**Mobile notes:**

- Register the same shortcuts for hardware keyboards: iPadOS `UIKeyCommand` or SwiftUI `keyboardShortcut` (they show
  in the Command-key overlay), Android `onKeyEvent` plus `onProvideKeyboardShortcuts` for the shortcuts helper. Use
  Cmd on iPad and Ctrl on Android, as Desktop does per platform.
- The voice and video switch on touch is a tap on the record button (see the composer area).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-050 Pointer cursors like a native app

**What:** The arrow on every control, as in a native app; the hand only on links in messages.

**Behavior:**

- Every control and what it contains shows the arrow: links, buttons, labels, options, selects, summaries, button-like
  inputs, ARIA roles of buttons, checkboxes, grid cells, links, menu items, options, radios, sliders, switches, tabs,
  toolbars and tree items, `mx_AccessibleButton`, and floating UI (tooltips). A slider's thumb too.
- The pointing hand only on links in message text and on link preview headers.
- The I-beam on text fields and composers, also inside a control, and over a message's whole text block (the browser
  would show it only over glyphs), unless the message sits inside a control such as a reply quote.
- Not-allowed on disabled controls, what they contain and their labels.
- Removed: the panels library's cursor rule on every element (`disableCursor`) and the rules that restyled the whole
  page while the left panel's separator was hovered, grabbed, released or at its limits.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [`_Cursor.pcss`](../apps/web/res/css/telement/_Cursor.pcss); test
[Cursor.test.browser.ts](../apps/web/src/telement/Cursor.test.browser.ts); [TELEMENT.md › Behavior
changes](../TELEMENT.md#behavior-changes) (Cursors); decision log 2026-11-11.

**Mobile notes:**

- Phones have no cursor. On iPad with a pointer, iPadOS's pointer effects replace cursors (`hoverEffect`); keep them
  subtle on rows. Android with a mouse: `PointerIcon.TYPE_HAND` only on message links and `TYPE_TEXT` on text.

**Priority:** Desktop-only. Its counterpart on an iPad or Android device with a mouse or trackpad, the pointer effects
and pointer icons above, is P2 and is tracked here.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-051 Text selection like a native app

**What:** The text of controls can't be selected; message text, links in messages and quotes, fields and composers can.

**Behavior:**

- Not selectable: buttons, labels, options, selects, summaries, and elements with the roles button, checkbox, grid
  cell, menu item, option, radio, slider, switch, tab or tree item, and `mx_AccessibleButton`. A triple click on a
  control selects nothing.
- Still selectable: message text with the controls inside it (such as a revealed spoiler), links (not treated as
  controls), and text fields and composers, also inside a control such as a search field's label.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [`_UserSelect.pcss`](../apps/web/res/css/telement/_UserSelect.pcss); test
[UserSelect.test.browser.ts](../apps/web/src/telement/UserSelect.test.browser.ts); [TELEMENT.md › Behavior
changes](../TELEMENT.md#behavior-changes) (Text selection); decision log 2026-11-21.

**Mobile notes:**

- Native controls aren't selectable already. Allow selection only inside message text (SwiftUI `textSelection(.enabled)`
  or a `UITextView`; Compose `SelectionContainer`) and fields. Telegram's mobile apps select message text from the
  long-press menu ("Select"), since long press opens the message menu.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-052 Reorder by dragging and from the keyboard

**What:** Reorderable lists and grids accept dragging an item onto another, and Alt with an arrow key from the
keyboard.

**Behavior:**

- Used for sticker packs in Settings › Stickers (a list) and stickers in the pack editor (a grid).
- Dragging an item onto another drops it before or after that one, by which half the pointer is over: the upper or
  lower half in a list, the start or end half in a grid. The dragged item dims to 40%, and a 2px line in the accent
  fill marks where it will land.
- From the keyboard: Alt+Up and Alt+Down move the focused item by one place (in a grid by a row); Alt+Left and
  Alt+Right move it by one place in grids. Items announce these keys in `aria-keyshortcuts`.

**Data and interop:** drag data type `application/x-telement-reorder`, used only inside the app. The resulting order is
saved by the feature that uses it (the sticker pack order in account data, see the stickers area).

**Settings:** None.

**Desktop reference:** [useReorder.ts](../packages/shared-components/src/telement/core/useReorder.ts),
[StickerPackListView.module.css](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.module.css),
[StickerPackEditorView.module.css](../packages/shared-components/src/telement/stickers/StickerPackEditorView/StickerPackEditorView.module.css).

**Mobile notes:**

- Long-press and drag: iOS `List` with `onMove` and an edit mode, or drag and drop in grids; Android has no built-in
  reorder for lazy lists, so use a reorderable list library or custom drag handling.
- Replace the Alt+arrow keys with accessibility custom actions "Move up" and "Move down" (and left and right in grids)
  for VoiceOver and TalkBack, and keep Alt+arrow for hardware keyboards.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-053 Reduced motion

**What:** When the system asks for reduced motion, every animation setting is forced off, animated media stay on their
first frame, and fades hold instead of animating.

**Behavior:**

- "Autoplay GIFs", "Autoplay video messages", "Show chat effects" and "Loop animated stickers" are forced off and shown
  disabled with "Off while your system is set to reduce motion." under their label.
- Animated media follow one mode: loop (setting on), hover (setting off: first frame, plays while hovered or focused)
  or still (reduced motion). GIFs and video messages in chats then show their first frame and play only while hovered
  or focused; animated stickers stay on their first frame even when hovered; the GIFs tab and the sticker picker show
  first frames.
- The chat wallpaper's gradient doesn't step when a message is sent; settings search scrolls without smooth animation;
  the search field's slide and button fills are instant.
- The jump highlight and the settings search flash hold for 2s instead of fading.
- Menus that fade out are handled so Escape doesn't also close the dialog behind them.
- Changes to the system preference apply at once.

**Data and interop:** media query `(prefers-reduced-motion: reduce)`; `animationMode()` returns `"loop"`, `"hover"` or
`"still"`; string `telement|settings|off_for_reduced_motion`.

**Settings:** `autoplayGifs` (account, default true; upstream false), `autoplayVideo` (account, default true; upstream
false; now only video messages), `showChatEffects` (room or account, default true), `Stickers.loopAnimated` (account,
default true); all four use `ReducedMotionController`.

**Desktop reference:** [ReducedMotionController.ts](../apps/web/src/settings/controllers/ReducedMotionController.ts),
[Settings.tsx](../apps/web/src/settings/Settings.tsx),
[animationMode.ts](../apps/web/src/telement/media/animationMode.ts),
[prefersReducedMotion.ts](../apps/web/src/telement/media/prefersReducedMotion.ts),
[MediaAnimation.ts](../packages/shared-components/src/telement/core/MediaAnimation.ts),
[useHoverOrFocus.ts](../packages/shared-components/src/telement/core/useHoverOrFocus.ts),
[EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
(`jumpFlash`); tests
[ReducedMotionController.test.ts](../apps/web/src/settings/controllers/ReducedMotionController.test.ts),
[animationMode.test.ts](../apps/web/src/telement/media/animationMode.test.ts); [TELEMENT.md › Behavior
changes](../TELEMENT.md#behavior-changes) (Defaults); decision log 2026-11-29, 2026-11-30.

**Mobile notes:**

- iOS: `UIAccessibility.isReduceMotionEnabled` and its notification, SwiftUI `accessibilityReduceMotion`. Android has
  no reduce motion flag: treat "Remove animations" (animator duration scale 0, `ValueAnimator.areAnimatorsEnabled()`
  false) as reduced motion.
- Hover maps to press: with the setting off or reduced motion on, a tap (or a press and hold) plays a GIF, a video
  message or an animated sticker. Under reduced motion, stickers stay still even then, as on Desktop.
- Telegram's mobile apps have a power saving screen with per-kind animation switches; Telement keeps its four settings.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-054 Right-to-left scope

**What:** Right-to-left support covers message content; the interface itself isn't mirrored, as Element Web never sets
a page direction.

**Behavior:**

- Element Web sets only `lang`, never `dir`, so right-to-left work covers quotes, code blocks, captions and other
  right-to-left text.
- Lines Telement changes use logical properties (`inline-start`, `inline-end`), but Telement adds no code only to mirror
  the interface.
- The component library keeps `:dir()` selectors as written: lightningcss would turn them into lists of right-to-left
  `:lang()`s for its Chrome target, which mirrored the whole interface in Hebrew or Persian and never right-to-left
  text. So mirroring such as slider and player fills, bubble tails and the pin's tilt follows the text's direction.
- An edited right-to-left message keeps its time clear of its text.
- Interface-only right-to-left fixes don't go upstream.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:** [vite.config.ts](../packages/shared-components/vite.config.ts) (`lightningcss.exclude:
Features.DirSelector`); [TELEMENT.md › Radius and spacing](../TELEMENT.md#radius-and-spacing) (Right to left),
[Upstream pull requests](../TELEMENT.md#upstream-pull-requests); test
[rightToLeftStyles.test.browser.tsx](../apps/web/src/telement/build/rightToLeftStyles.test.browser.tsx) ("mirror what
sits in right-to-left text", "leave a left-to-right page in a right-to-left language unmirrored"); commits "Keep :dir()
in the component library's build so right-to-left styles follow the text, not the interface language" (2026-12-17)
and "Keep the time of an edited right-to-left message clear of its text" (2026-12-16).

**Mobile notes:**

- iOS and Android mirror the whole interface for right-to-left languages by default (leading and trailing layout,
  `supportsRtl`). Let them: it costs nothing and is what Telegram's mobile apps do, even though Desktop doesn't mirror.
- Inside messages, follow each text's own direction, as Desktop does (bubble tails, played parts of voice messages,
  the time's placement).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-055 Emoji artwork licensing

**What:** Which emoji artwork Telement may ship: not Apple's and not Telegram's animated emoji.

**Behavior:**

- Apple's emoji can't be used outside Apple platforms: App Store Review Guideline 4.5.6 says "Apple emoji may not be
  used on other platforms or embedded directly in your app binary", the macOS license limits its fonts to Apple-branded
  systems, and Apple licenses no artwork. On macOS and iOS the system font draws Apple's emoji anyway.
- Telegram's animated emoji can't be reused: clients download them from Telegram's servers at runtime, they are in no
  GPL repository, Telegram grants no license, and their designs follow Apple's.
- Element bundles Twemoji (artwork CC-BY 4.0, as the Twemoji Mozilla font), and the text emoji font stays Element's for
  now ("Use bundled emoji font", on by default).
- Legitimate alternatives: Google Noto Color Emoji (OFL-1.1 and Apache-2.0), Microsoft Fluent Emoji (MIT), OpenMoji
  (CC BY-SA 4.0).
- Researched, not built: animated single-emoji messages with Noto Animated Emoji (CC BY 4.0, 881 emoji as Lottie, WebP
  or GIF), self-hosted rather than loaded from Google. Telegram's TGS stickers are gzipped Lottie and render the same
  way. Noto animations next to Twemoji glyphs would look inconsistent.

**Data and interop:** None (local presentation only). Emoji are sent as Unicode text, so other clients draw them with
their own fonts.

**Settings:** `useBundledEmojiFont` (device, default true).

**Desktop reference:** [TELEMENT.md › Emoji artwork](../TELEMENT.md#emoji-artwork); notices entry "Twemoji Mozilla" in
[overrides.ts](../apps/desktop/telement/notices/overrides.ts); decision log 2026-11-11 "No Apple emoji and no Telegram
animated emoji; Noto Animated Emoji is the candidate".

**Mobile notes:**

- iOS may draw Apple emoji through the system font (Apple Color Emoji), as Telegram for iOS does.
- Android must not ship Apple artwork. Its system emoji font is Noto Color Emoji on most devices, which is fine to use;
  bundling Twemoji keeps Android's emoji the same as Desktop's, at the cost of the APK's size. Decide.
- Element X iOS uses `emojibase-bindings` for emoji data; data is fine, only artwork has these limits.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-FND-056 Themes: light, dark and high contrast

**What:** Four Compound themes, light, dark and their high contrast variants, each with its own set of Telement
tokens; Element's custom and legacy themes are gone.

**Behavior:**

- Theme choices are the pills Light (`light`, the default), Dark (`dark`) and High contrast (`light-high-contrast`),
  plus "Match system" (on by default on each device), which follows the system's light or dark appearance
  (TL-SET-013).
- Compound's high contrast class (`cpd-theme-light-hc` or `cpd-theme-dark-hc`) is set for the light high contrast theme
  and whenever the system asks for more contrast (`prefers-contrast: more`), so dark high contrast appears only through
  the system preference. This is upstream's behavior, kept.
- Element's custom themes and the legacy-light and legacy-dark themes are deleted (2026-12-15); an account that chose
  one gets the light theme (TL-SET-016).
- Every Telement token is defined per Compound theme class, with the light values at `:root` and the dark ones under
  `prefers-color-scheme: dark` for pages without a theme class.
- High contrast themes differ beyond Compound's own colors: accent anchors moved as far as Compound moves its blue
  (TL-FND-021), deeper fills in dark high contrast (TL-FND-022), outlined settings cards, the off switch track in the
  outline color (TL-FND-043), a ringed checked radio in dark high contrast, deeper own bubbles (TL-TML-004) and no chat
  wallpaper (TL-TML-031).
- Forced colors (Windows' contrast themes): upstream's transparent outlines apply there and keep controls outlined; the
  focus ring stays (TL-FND-047); no chat wallpaper.
- The picture, video and document viewers always use the dark theme, and its high contrast variant when the app
  shows a high contrast theme.
- On each switch the page's `theme-color` meta tag takes the body's background color, which colors the browser's
  chrome. The switch is instant (TL-FND-046).

**Data and interop:**

- Settings `theme` (default `"light"`) and `use_system_theme` (device level, default true); Appearance writes both at
  device level, so they don't roam.
- An account-level `theme` value another Element client wrote (in `im.vector.web.settings`) that names a custom or
  legacy theme falls back to light.

**Settings:** Settings › Appearance › Theme: the Light, Dark and High contrast pills and "Match system" (TL-SET-013).

**Desktop reference:** [theme.ts](../apps/web/src/theme.ts),
[ThemeController.ts](../apps/web/src/settings/controllers/ThemeController.ts),
[ThemeWatcher.ts](../apps/web/src/settings/watchers/ThemeWatcher.ts),
[tokens.css](../packages/shared-components/src/telement/tokens.css),
[isHighContrast.ts](../apps/web/src/telement/media/isHighContrast.ts),
[preview.tsx](../packages/shared-components/.storybook/preview.tsx) (the theme toolbar: System, Light, Light (high
contrast), Dark, Dark (high contrast)); tests
[DarkTheme.test.browser.ts](../apps/web/src/telement/DarkTheme.test.browser.ts),
[ChromeColors.test.browser.ts](../apps/web/src/telement/ChromeColors.test.browser.ts),
[ThemeSwitch.test.browser.ts](../apps/web/src/telement/ThemeSwitch.test.browser.ts), Playwright
`settings/appearance-user-settings-tab/theme-choice-panel.spec.ts`; [TELEMENT.md › Colors, type and
components](../TELEMENT.md#colors-type-and-components) (Themes); decision log 2026-11-17, 2026-12-15.

**Mobile notes:**

- Follow the system by default, as Telegram's mobile apps can (auto night mode). Light and dark come from
  `userInterfaceStyle` (iOS) and `Configuration.uiMode` night bits (Android).
- High contrast: iOS's Increase Contrast (`accessibilityContrast == .high`; asset catalog colors take a High Contrast
  appearance); Android 14+ `UiModeManager.getContrast()` above 0. Offer the High contrast pill in settings as Desktop
  does.
- Telegram's mobile apps offer several themes and custom ones; Telement offers none beyond these four, and no accent
  choice.
- Check whether Element X offers an in-app theme choice; if it doesn't, the port adds the pills and "Match system".

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
