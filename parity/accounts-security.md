# Accounts and security

This area covers how a user gets into Telement and keeps the account safe: the welcome and sign-in pages, the server
picker and registration, OAuth 2.0 (next-generation auth) and single sign-on with Telement's own client identity and URL
scheme, confirming the digital identity after sign-in, encryption setup, key storage and recovery, resetting the
identity, verifying devices and people (including how a verification request reads in the chat list), the Encryption and
Devices tabs, signing out, the client information toggle, the identity server, custom status, and Desktop's macOS
keychain recovery. Matrix's cross-signing, key backup and verification have no Telegram counterpart, so Telement keeps
Element's flows and changes only their wording and look. The Telegram references are Telegram for macOS's red "Log Out"
text row at the end of a settings card and its flat text buttons at the bottom right of every dialog (TL-FND-037).
Related entries elsewhere: the Security & privacy tab with presence, read receipts, invite rules and ignored users
(TL-SET-021), the user settings tab order (TL-SET-001), the Account tab's profile header with its Sign out row
(TL-SET-009), email addresses, phone numbers and account deletion (TL-SET-010), action rows (TL-SET-005), no analytics
or crash reporting (TL-FND-015), the default homeserver and identity server (TL-FND-009, TL-FND-010), app identity
(TL-FND-004), mobile prompts and QR sign-in wording (TL-FND-007), dialogs (TL-FND-036, TL-FND-037), the room header's
encryption status (TL-ROM-006), the right panel's panes (TL-ROM-001) and the English overrides (TL-FND-019). Links are
relative to the `parity/` folder at the repository root.

### TL-SEC-001 OAuth 2.0 (next-generation auth) client registration

**What:** On matrix.org and other servers with next-generation auth (Matrix Authentication Service), Telement signs in
as its own OAuth client: the server's consent page names Telement, shows its logo and returns to Telement, never to
Element.

**Behavior:**

- When the homeserver advertises OAuth 2.0 auth metadata, sign-in and registration happen on the server's pages in the
  browser, which ask "Continue to Telement?"; the redirect brings the user back with the authorization code (upstream
  flow).
- The app registers itself through dynamic client registration each time the sign-in or registration page prepares a
  server's OAuth flow, and when a QR sign-in needs a client ID; nothing is cached between attempts. Only a client ID for
  the server's issuer in the config's `oidc_static_clients` skips it (Telement's config has none). The request carries:
    - `client_name` "Telement" (the config's `brand`);
    - `client_uri` `https://telement.hloth.dev`;
    - `redirect_uris`: the callback below;
    - `logo_uri` `https://telement.hloth.dev/logo.png`;
    - `application_type` `native` on Desktop (`web` in a browser build);
    - no `tos_uri` and no `policy_uri`;
    - matrix-js-sdk's fixed fields: `response_types` `["code"]`, `token_endpoint_auth_method` `none`, `grant_types`
      `authorization_code` and `refresh_token` (plus the device code grant when the server offers it).
- The server enforces three rules and refuses a registration that breaks one, so login fails: `client_uri` uses https;
  the custom URL scheme starts with the `client_uri` host in reverse-DNS order (`telement.hloth.dev` gives
  `dev.hloth.telement`); `logo_uri`, `tos_uri` and `policy_uri` are https URLs on that host or a subdomain. Before
  sending, matrix-js-sdk drops any `logo_uri`, `tos_uri` or `policy_uri` not under the `client_uri`, so a logo on the
  wrong host disappears from the consent page instead of failing the login.
- Upstream falls back to the config's `terms_and_conditions_links[0]` and `privacy_policy_url` for `tos_uri` and
  `policy_uri`. Telement's config has neither, so Element's terms and privacy pages are never registered.
- Desktop's callback is `dev.hloth.telement:/vector/webapp/?no_universal_links=true`: the app's page URL with the scheme
  swapped and the double slash trimmed to one (RFC 8252, section 7.1). `no_universal_links=true` is upstream's guard
  against Element X on Apple silicon Macs claiming the callback. The OAuth `state` ends in
  `:element-desktop-ssoid:<session id>`, so the callback reaches the Desktop profile that started it (TL-SEC-002).
- `https://telement.hloth.dev/logo.png` serves `apps/web/res/vector-icons/1024.png`; it must be uploaded again when the
  icon changes. The site's root, which the consent screen links to, still returns 404.
- Unpackaged Desktop runs (`pnpm start` in `apps/desktop`) use Element's built-in scheme `io.element.desktop`, which
  doesn't match Telement's `client_uri`, so OAuth login can only be tested with a packaged build.
- Differs from upstream: Element Desktop registers the name "Element", `client_uri` `https://element.io` (its default,
  which covers `io.element.desktop`), and Element's logo, terms and privacy links.

**Data and interop:**

- Config `oidc_metadata` (in `apps/desktop/telement/release/config.json`):

```json
{
    "oidc_metadata": {
        "client_uri": "https://telement.hloth.dev",
        "logo_uri": "https://telement.hloth.dev/logo.png"
    }
}
```

- The registration request Desktop sends (MSC2966 dynamic client registration, now in the Matrix spec's OAuth API):

```json
{
    "client_name": "Telement",
    "client_uri": "https://telement.hloth.dev",
    "redirect_uris": ["dev.hloth.telement:/vector/webapp/?no_universal_links=true"],
    "logo_uri": "https://telement.hloth.dev/logo.png",
    "application_type": "native",
    "response_types": ["code"],
    "token_endpoint_auth_method": "none",
    "grant_types": ["authorization_code", "refresh_token"]
}
```

- On a server whose auth metadata lists the device authorization grant (which QR sign-in needs), `grant_types` also
  carries `urn:ietf:params:oauth:grant-type:device_code`. A grant the server doesn't list fails the registration.

- The server keeps Telement as a separate OAuth client named Telement, apart from Element's; how the account page lists
  its sessions is the server's choice (not checked for this document).

**Settings:** None. Config keys `oidc_metadata.client_uri`, `oidc_metadata.logo_uri` (and the unused `tos_uri`,
`policy_uri`), `brand`.

**Desktop reference:**

- Code: [config.json](../apps/desktop/telement/release/config.json) (`oidc_metadata`),
  [build.json](../apps/desktop/telement/release/build.json) (`protocols`),
  [BasePlatform.ts](../apps/web/src/BasePlatform.ts) (`getOAuthClientMetadata`, `getOAuthCallbackUrl`),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`getOAuthClientMetadata`,
  `getOAuthClientState`, `getOAuthCallbackUrl`), [registerClient.ts](../apps/web/src/utils/oauth/registerClient.ts).
- TELEMENT.md: [OAuth login](../TELEMENT.md#oauth-login),
  [What makes it Telement](../TELEMENT.md#what-makes-it-telement); decision log 2026-11-11 ("OAuth client URI is
  `https://telement.hloth.dev`").
- Unit: [variant.test.ts](../apps/desktop/src/telement/variant.test.ts) "OAuth client metadata": "uses an https client
  URI", "uses a URL scheme prefixed with the client URI host in reverse-DNS notation", "hosts %s on the client URI's
  host or a subdomain", "does not fall back to Element's terms or privacy links"; "does not claim Element's identity or
  URL schemes"; [registerClient.test.ts](../apps/web/src/utils/oauth/registerClient.test.ts) (client name "Telement");
  [ElectronPlatform.test.ts](../apps/web/src/vector/platform/ElectronPlatform.test.ts) "should return oidc client state
  as expected".
- Playwright: [oidc-native.spec.ts](../apps/web/playwright/e2e/oidc/oidc-native.spec.ts) "can register the oauth2 client
  and an account" (the registration page names "Telement"), "can log in to an existing MAS account" (`@screenshot`,
  expects "Continue to Telement?"), "verify dialog cannot be dismissed" (also expects "Continue to Telement?").

**Mobile notes:**

- Register as a native client with the same `client_uri` `https://telement.hloth.dev` and `client_name` "Telement", so
  the consent page names Telement on phones too. The redirect is either the custom scheme `dev.hloth.telement` (or the
  reversed name of a subdomain, such as `dev.hloth.telement.ios` for `ios.telement.hloth.dev`) with a single slash, for
  example `dev.hloth.telement:/oauth/callback`, or an https URL on `telement.hloth.dev` or a subdomain.
- iOS: run the flow in `ASWebAuthenticationSession`. Element X's fork guide (research, section 1.3) requires every host
  in `OIDCConfiguration` to be on one domain, and that domain to serve `apple-app-site-association` with the app under
  `webcredentials` and a matching entitlement. So `telement.hloth.dev` must serve
  `/.well-known/apple-app-site-association` listing Telement's iOS app ID. Upstream's
  `apps/web/res/apple-app-site-association` and `apps/web/res/.well-known/assetlinks.json` listed only Element's apps;
  Telement deleted both on 2026-12-17 (commit "Name no Element app but Element X: drop Element Classic's and Element
  Pro's store links, banners and app links", TL-FND-007), so write new ones rather than restoring upstream's.
- Android: use Custom Tabs; an https redirect needs Android App Links (`/.well-known/assetlinks.json` on
  `telement.hloth.dev`), a custom scheme only an intent filter. Element X Android sets its OAuth client URL path in
  `BuildTimeConfig.kt` (research, section 1.3).
- Fix the site root's 404 before shipping mobile, as the consent screen links to it.
- Never register Element's `client_uri`, schemes or app IDs; matrix.org would show "Element" on the consent page and the
  callback could open Element X.

**Priority:** P0 (sign-in on matrix.org fails without a valid registration)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-002 URL scheme and SSO callbacks

**What:** Desktop answers only to its own URL scheme, `dev.hloth.telement`, for sign-in callbacks and deep links, and
never claims Element's `element://` or `io.element.desktop`, so it installs and signs in beside Element Desktop.

**Behavior:**

- Desktop registers with the system only the schemes its build variant lists (`protocols` in `build.json`). The first is
  the OAuth and deep-link scheme; a second would be accepted as an older `scheme://` form. Telement lists only
  `dev.hloth.telement`. Upstream always registered `element://` as well, whatever the variant said.
- A link on the scheme loads `vector://vector/webapp/` keeping only the link's query (sign-in returns) and fragment (app
  deep links such as `dev.hloth.telement:/#/room/#matrix:matrix.org`); any other path is dropped. Links on any other
  scheme are ignored and logged.
- macOS delivers links through `open-url`; Windows and Linux through the second instance's command line. The Linux
  desktop file declares `MimeType=x-scheme-handler/dev.hloth.telement;`.
- Several Desktop profiles can be signed in at once. Each running instance writes `<session id>: <profile folder>` to
  `sso-sessions.json` in the default data folder (one entry per profile, the latest). A callback finds its profile from
  the `element-desktop-ssoid` query parameter (legacy SSO) or from the `state` suffix `:element-desktop-ssoid:<id>`
  (OAuth, in the query or the fragment, whichever `response_mode` the server used).
- Legacy SSO and CAS (servers without next-generation auth) open the identity provider in the browser and show "Go to
  your browser to complete sign in" with a spinner until the browser returns.
- The legacy SSO and CAS return comes back through the scheme Desktop reports, as OAuth does (2026-12-17, commit
  "Return from single sign-on in the browser through Telement's own URL scheme, not Element's element://"):
  `ElectronPlatform.getSSOCallbackUrl` swaps the page URL's scheme, keeping the double slash, so the `redirectUrl` is
  `dev.hloth.telement://vector/webapp/?element-desktop-ssoid=<id>#<fragment after login>`. Upstream hardcoded
  `element:`, which packaged Telement doesn't register, so the browser had no app to return to (or opened Element
  Desktop).
- Unpackaged runs (no `electron_protocol` in `package.json`) keep Element's `io.element.desktop` and `element`.
- In a browser build the SSO return is the page itself (upstream).

**Data and interop:**

- `apps/desktop/telement/release/build.json`: `"protocols": ["dev.hloth.telement"]`, which `electron-builder.ts` writes
  into `package.json` as `electron_protocol` `dev.hloth.telement`, with `electron_legacy_protocol` absent.
- Query parameter `element-desktop-ssoid` (legacy SSO, on a `dev.hloth.telement://` return); OAuth `state` suffix
  `:element-desktop-ssoid:<uuid>` (on a `dev.hloth.telement:/` return).
- `sso-sessions.json`: `{ "<uuid>": "<profile folder>" }`.
- Upstream keys kept for the SSO return: `mx_sso_hs_url`, `mx_sso_is_url` and `mx_sso_idp_id` in local storage.

**Settings:** None.

**Desktop reference:**

- Code: [protocol.ts](../apps/desktop/src/protocol.ts) (`registeredProtocols`, `isOwnProtocol`, `handleDeeplink`,
  `getProfileFromDeeplink`), [build-config.ts](../apps/desktop/src/build-config.ts) (`legacyProtocol`),
  [electron-builder.ts](../apps/desktop/electron-builder.ts) (`electron_legacy_protocol`),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`getSSOCallbackUrl`,
  `startSingleSignOn`), [telement-desktop.desktop](../apps/desktop/telement/release/telement-desktop.desktop).
- TELEMENT.md: [What makes it Telement](../TELEMENT.md#what-makes-it-telement) (the schemes, and single sign-on in the
  browser returning through Telement's scheme), decision log 2026-11-10 ("Desktop app ID is dev.hloth.telement");
  commit "Return from single sign-on in the browser through Telement's own URL scheme, not Element's element://".
- Unit: [protocol.test.ts](../apps/desktop/src/protocol.test.ts) "should ignore legacy SSO URIs when there is no legacy
  protocol", "should handle legacy SSO URIs in the build's own scheme when it has no legacy scheme", "should handle
  legacy protocol deeplinks only when the build has a legacy protocol", "should not register a legacy protocol when the
  build has none", "should handle OIDC URIs with response_mode=query" and "…=fragment";
  [ElectronPlatform.test.ts](../apps/web/src/vector/platform/ElectronPlatform.test.ts) "returns from single sign-on in
  the browser through the scheme the desktop app registers";
  [build-config.test.ts](../apps/desktop/src/build-config.test.ts) "legacyProtocol" (three cases);
  [variant.test.ts](../apps/desktop/src/telement/variant.test.ts) "has the deb's desktop file, with the variant's URL
  scheme, apart from the executable's directory".

**Mobile notes:**

- Register `dev.hloth.telement` (iOS `CFBundleURLTypes`, Android intent filter) for the OAuth redirect, and use the same
  scheme or an https app link for legacy SSO (`m.login.sso` with `redirectUrl`). Never register `element`,
  `io.element.*` or Element X's schemes.
- The profile-routing parameter is Desktop's multi-profile mechanism; a single-account phone app doesn't need it.
  Element X's multi-account support is still in development (research, section 1.4).
- Handle `dev.hloth.telement:/#/room/<id or alias>` deep links as Desktop does (P2); `matrix.to` links and `matrix:`
  URIs matter more on phones.
- Return legacy SSO to Telement's own scheme, as Desktop now does; never to `element://`.

**Priority:** P0 (sign-in callbacks must return to Telement)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-003 Sign-in pages

**What:** The welcome, sign-in, registration and server picker pages are Element's, branded Telement: Telement's logo,
"Welcome to Telement", a "Source code" footer link, and fields and dialogs on Telement's spacing and accent.

**Behavior:**

- Welcome (`#/welcome`, upstream `DefaultWelcome`): the logo (`branding.auth_header_logo_url` `vector-icons/1024.png`,
  alt text "Telement", linking to `https://telement.hloth.dev`), the heading "Welcome to Telement" (Element's "Be in
  your element" and its tagline show only under Element's brand), then "Sign in", "Create account" and, for guests,
  "Explore rooms". With the config-only feature `feature_login_with_qr` on (off by default) and a server that supports
  MSC4108, "Sign in with QR code" comes first and "Sign in" becomes "Sign in manually".
- Sign-in, registration, forgot password and soft logout keep Element's flows: password login with a "Sign in with"
  menu (Username, Email address, Phone) unless `disable_3pid_login` is set, SSO buttons, and the server block: "Account
  provider" ("Host account on" when registering) with the server's name, "Edit", which opens the server picker, and a
  help button, which opens "Server options".
- The "Sign in with" menu is a `<select>` whose label is tied to it (`id` `mx_Login_type`), so screen readers name it
  "Sign in with"; upstream's label named nothing.
- Footer: one link, "Source code" (`https://git.hloth.dev/telement/telement-desktop`), then upstream's "Powered by
  Matrix" (`https://matrix.org`). Upstream's default links were Blog, Mastodon and GitHub. A config's
  `branding.auth_footer_links` still replaces the default.
- The page is as tall as the app, not the window, so on macOS, whose hidden-inset title bar takes the window's top, the
  footer stays inside the window (upstream used `100vh` and pushed it out).
- Spacing: the page's card is padded 24px by 60px, the header 24px; fields are 16px apart, both between rows and
  between two fields in one row (8px margin on each side of a field, none before the first); the country code
  dropdown's flag starts where the option text would and has 8px after it.
- Usernames, email addresses, phone numbers, keys and the server name are drawn as typed (Inter's contextual alternates
  off, TL-FND-028).
- Server picker dialog ("Choose your account provider", or "Decide where your account is hosted" when registering): the
  Continue button spans the dialog from edge to edge, "Learn more" and its link start on the 24px edge, the help sits
  under the options' labels (after the 20px radio and its 12px gap) and the "Other account provider" field ends on the
  dialog's edge. The help button beside the server is a 24px control with the control radius.
- The check-your-email picture's dot is the accent (`#2481cc`, with a 10% tint ring) instead of Element's green, and the
  "Resend" button's hover turns its text to the accent step for gray fills (TL-FND-023).
- While the app loads a stored session, the splash's link reads "Sign out" (upstream: "Logout").
- QR sign-in steps don't name Element (TL-FND-007): the code this not-yet-signed-in device shows ("Sign in with QR
  code" on the welcome page) starts with "Open your Matrix client on your mobile device", then tells the user to open
  "Link new device" there; the code a signed-in device shows from Settings › Devices › "Link new device" starts with
  "Open your Matrix client on your other device", then to select "Sign in with QR code" there and point the camera.
- English is in sentence case through the overrides: "Sign in or create account", "Create account", "Signing in…",
  "Server options", "Single sign-on", "Go to your browser to complete sign in", "Registration successful", "Country
  dropdown", "Verification pending".
- Registration and sign-in send no analytics (upstream tagged the authentication type for PostHog).

**Data and interop:** None (local presentation only). Config `branding.auth_header_logo_url` `vector-icons/1024.png`,
`branding.logo_link_url` `https://telement.hloth.dev`, optional `branding.auth_footer_links`, `disable_3pid_login`.
Strings `telement|auth_footer|source_code` ("Source code"), `telement|qr_code_login|open_matrix_client`,
`telement|qr_code_login|open_matrix_client_other_device`, `action|sign_out_before_verify` ("Sign out").

**Settings:** None.

**Desktop reference:**

- Code: [AuthFooter.tsx](../apps/web/src/components/views/auth/AuthFooter.tsx),
  [sourceUrl.ts](../apps/web/src/telement/sourceUrl.ts),
  [AuthHeaderLogo.tsx](../apps/web/src/components/views/auth/AuthHeaderLogo.tsx),
  [DefaultWelcome.tsx](../apps/web/src/components/views/auth/DefaultWelcome.tsx) (upstream),
  [PasswordLogin.tsx](../apps/web/src/components/views/auth/PasswordLogin.tsx),
  [LoginSplashView.tsx](../apps/web/src/components/structures/auth/LoginSplashView.tsx),
  [LoginWithQRFlow.tsx](../apps/web/src/components/views/auth/LoginWithQRFlow.tsx),
  [_AuthPage.pcss](../apps/web/res/css/views/auth/_AuthPage.pcss),
  [_AuthBody.pcss](../apps/web/res/css/views/auth/_AuthBody.pcss),
  [_AuthHeader.pcss](../apps/web/res/css/views/auth/_AuthHeader.pcss),
  [_CountryDropdown.pcss](../apps/web/res/css/views/auth/_CountryDropdown.pcss),
  [_ServerPickerDialog.pcss](../apps/web/res/css/views/dialogs/_ServerPickerDialog.pcss),
  [email-prompt.svg](../apps/web/res/img/element-icons/email-prompt.svg).
- TELEMENT.md: [Branding](../TELEMENT.md#branding) (links, logos); commits 8dab6cccd2, "Mark the check-your-email
  picture's dot in the accent", 1b08db9e62, "Name the login form's Sign in with menu for screen readers" and "Line up
  the server picker's button, links, help and field with the dialog's edges".
- Unit: [AuthFooter.test.tsx](../apps/web/src/components/views/auth/AuthFooter.test.tsx) and
  [AuthHeaderLogo.test.tsx](../apps/web/src/components/views/auth/AuthHeaderLogo.test.tsx) "should match snapshot";
  [LoginSplashView.test.tsx](../apps/web/src/components/structures/auth/LoginSplashView.test.tsx) "Calls
  onLogoutClick" (button "Sign out"); [variant.test.ts](../apps/desktop/src/telement/variant.test.ts) "shows Telement's
  logo instead of Element's on the login page".
- Browser: [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) "server picker": "starts
  Continue, Learn more and the link on the 24px edge, and ends Continue and the field on it", "puts the help under the
  options' labels, after the radio".
- Playwright: [login-consent.spec.ts](../apps/web/playwright/e2e/login/login-consent.spec.ts) "Loads the welcome page by
  default; then logs in with an existing account and lands on the home screen" (heading "Welcome to Telement"), "should
  go to welcome page on logout" (Settings › Sign out, then "Sign out anyway", lands on `#/welcome`).

**Mobile notes:**

- Start from Element X's onboarding (sign in, create account, change account provider, QR sign-in) and brand it: the
  Telement icon, "Welcome to Telement", "Source code" and "Powered by Matrix" as links at the bottom, the same sentence
  case. Element X requires native sliding sync (MSC4186, research section 1.2), so servers without it can't be used;
  say so in the server picker's error rather than failing later.
- The macOS title bar rule becomes safe-area insets: keep the footer above the home indicator and below the status bar.
- Fields: use `textContentType` `.username`, `.password` and `.oneTimeCode` (iOS) and autofill hints (Android) so
  password managers work; turn off autocorrect and capitalization on usernames and server names.
- Phone apps scan a QR code rather than show one when signing in a new phone from Desktop's "Link new device"
  (TL-SEC-005).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-004 Sign out wording

**What:** Signing out of this device is called "Sign out" everywhere: in the Account tab, the Devices tab, its menus
and dialogs, while the app loads and in error dialogs. Other sessions keep "Remove this session".

**Behavior:**

- "Sign out" where upstream said "Remove this device" or "Logout":
    - the Account tab's red Sign out row with its sign-out icon at the end of the profile card (TL-SET-009);
    - the current session's "…" menu in the Devices tab, and the current session's button in its details;
    - the splash shown while a stored session loads;
    - the session restore error's red button, and the question it opens: "Sign out", "Sign out and remove this
      device's encryption keys?", Cancel and a red "Sign out".
- Already "Sign out" upstream, unchanged: the confirm-your-identity card's button (TL-SEC-014) and the reset identity
  card's cancel button when the user has nothing to verify with.
- Another session's button in its details stays "Remove this session". Signing out other sessions keeps upstream's
  "remove" wording: the current session's "…" menu has "Remove all other devices (%(otherSessionsCount)s)" under "Sign
  out"; the Other sessions "…" menu, the selection's bulk button and the confirmation they open say "Remove %(count)s
  devices" ("Are you sure you want to remove %(count)s devices?"). With next-generation auth, another session's details
  link to the account page instead, "Manage this device", drawn as a link that leaves the app.
- The sessions' destructive menu items are red with a red hover fill (`--cpd-color-bg-critical-subtle`) and a deeper
  pressed fill (`--cpd-color-bg-critical-subtle-hovered`), like every destructive menu item.
- Signing out asks first (upstream logic). Only the Account tab's row skips the dialog, when the client has no
  encryption set up at all, and signs out at once; the Devices tab always opens it.
    - If the account has another verified device, or no crypto: a 400px question "Are you sure you want to sign out?"
      with "Make sure you always have access to another verified device or your recovery key to avoid losing your
      encrypted chat history.", Cancel and a red "Sign out".
    - If this is the only device and key storage is on: "Make sure you have access to your recovery key before signing
      out" with "This is your only device. If you sign out, you'll need a recovery key in order to confirm your digital
      identity and restore your encrypted chats the next time you sign in." The footer reads "Create new recovery key",
      "Check your recovery key", then a red "Continue to sign out" last.
    - If key storage is off: "You're about to lose access to your encrypted chats" with a red "Sign out anyway" then
      "Create recovery key", the step the dialog suggests, last.
    - After checking or creating a key, the success card's footer reads "Take me back to the app", then "Continue to
      sign out".
    - The dialog is 400px wide (upstream 26rem), named "Sign out", hides its close button after the first step, and a
      click on the backdrop doesn't close it (upstream).
- The session restore error dialog offers only a red "Sign out" and "Refresh"; Element's "Send logs" is gone with bug
  reporting (TL-FND-015). The storage eviction dialog ("Missing saved data") no longer offers to send logs; its text
  says "Sign out and sign in again" (upstream: "Remove this device and sign in again") and its only button is "Sign
  out".
- Related wording through the overrides: "Sign out anyway", "Continue to sign out", "Please either downgrade to
  <version> first or sign out.", "Clearing your browser's storage may fix the problem, but will sign you out and cause
  any encrypted chat history to become unreadable."

**Data and interop:** None (local presentation only). Overrides in `overrides.en.json`: `action|sign_out` and
`action|remove_this_device` ("Sign out"), `auth|logout_dialog|description`,
`auth|logout_dialog|check_recovery_key_title`, `auth|logout_dialog|continue`,
`auth|logout_dialog|setup_secure_backup_description`, `auth|logout_dialog|skip_key_backup`,
`error|session_restore|clear_storage_button`, `error|session_restore|clear_storage_description`,
`error|session_restore|description_3`, `error|storage_evicted_description_1`, `error|legacy_crypto_unsupported|actions`.
Signing out calls `/logout` as upstream.

**Settings:** None.

**Desktop reference:**

- Code: [overrides.en.json](../apps/web/src/telement/i18n/overrides.en.json),
  [LogoutDialog.tsx](../apps/web/src/components/views/dialogs/LogoutDialog.tsx),
  [_LogoutDialog.pcss](../apps/web/res/css/views/dialogs/_LogoutDialog.pcss),
  [DeviceDetails.tsx](../apps/web/src/components/views/settings/devices/DeviceDetails.tsx),
  [CurrentDeviceSection.tsx](../apps/web/src/components/views/settings/devices/CurrentDeviceSection.tsx),
  [UserProfileSettings.tsx](../apps/web/src/components/views/settings/UserProfileSettings.tsx) (`SignOutButton`),
  [SessionRestoreErrorDialog.tsx](../apps/web/src/components/views/dialogs/SessionRestoreErrorDialog.tsx),
  [_IconizedContextMenu.pcss](../apps/web/res/css/views/context_menus/_IconizedContextMenu.pcss).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (English text); decision log 2026-11-24 ("Signing out
  of this device is called Sign out"); upstream merge log `v1.12.36` (the sign out dialog's Check recovery key takes the
  shared footer); commits 766e818f64, 1b08db9e62 and "Hover and press the sessions' Sign out items in red, and line the
  read receipts popup's title with the menus' separator".
- Unit: [englishOverrides.test.ts](../apps/web/src/telement/i18n/englishOverrides.test.ts) "says Sign out for signing
  out of this device, in what asks about it too";
  [DeviceDetails.test.tsx](../apps/web/src/components/views/settings/devices/DeviceDetails.test.tsx) "signs out of this
  device, and removes another one", "links another session to its page on the account's server as a link that leaves
  the app".
- Browser: [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) "ends Sign out's hero card on
  the edges, signing out last and in red";
  [ControlFills.test.browser.ts](../apps/web/src/telement/ControlFills.test.browser.ts) "gives a destructive item of
  $menu menu a red hover as strong as the gray one, deeper when pressed, in $theme".
- Stories: Telement/Settings/ActionRowView: Critical, CriticalWithIcon.
- Playwright: [logout.spec.ts](../apps/web/playwright/e2e/crypto/logout.spec.ts) "Ask to set up recovery on logout if
  not setup", "If recovery is set up remind the user to check their recovery key", "Get a recovery key without leaving
  the logout dialog", "Logout dialog is not closed by clicking the background", "Check the recovery key without leaving
  the logout dialog".

**Mobile notes:**

- Telegram's phone apps put Log Out at the end of the settings or profile screen as red text; do the same with "Sign
  out", and present the confirmation as an alert (iOS `.alert`, Android `AlertDialog`) with Cancel before the red
  action.
- The recovery steps (create or check a key) are full screens or sheets on a phone; keep the button order: the other
  choices first, signing out last and red.
- Element X has recovery key flows (research, section 1.4); whether it warns before signing out without recovery, as
  this dialog does, is not covered by the research. Port the three cases above and use "Sign out" in its strings.
- The Telegram phone conventions above (red Log Out at the end, alert confirmation) are general knowledge, not from the
  research.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-005 Encryption and Devices tabs

**What:** Settings › Encryption holds key storage, recovery, the offline device and the advanced details as Telement
settings cards; Settings › Devices lists the sessions on cards and ends with the client information toggle.

**Behavior:**

- Encryption tab, in order: Key storage (its toggle, with "Learn more" drawn as a link that leaves the app), Recovery
  (only while key storage is on), Offline device (only while key storage is on), then Advanced. Upstream's separators
  between the sections are gone: each section is a settings group on the gray pane (TL-SET-003). An encryption card
  shown in the tab (setting up or changing the recovery key, resetting the identity) is drawn as one of the tab's cards
  (the card fill, 12px corners, 24px padding) instead of a bordered, shadowed card of its own.
- Offline device (dehydrated device): the section's label and description always show ("The offline device feature
  allows you to receive encrypted messages even when you are not signed in to any devices."). Its card holds:
    - "Active" when the account has an offline device;
    - "Not available" when the homeserver doesn't support offline devices;
    - nothing, and no card, while that is being found out or when the server supports them but the account has none.
- Upstream put the offline device's status in the heading as an annotation and kept a commented-out "Recommended" tag.
  The section moved to this tab with Element in `v1.12.37-rc.1` (decision log 2026-12-10); TELEMENT.md's line in
  "Behavior changes" saying Devices gained it is outdated.
- Advanced: the encryption details (Session ID, Session key) are a table of rows drawn as menu rows: each row reaches
  4px from the card's edge with the row radius, pads its text back to the card's 16px content edge with 8px above and
  below, and every other row is filled with `--cpd-color-bg-subtle-secondary` (upstream gray 200). Labels inside the
  card ("Encryption details", "Other people's devices") are settings group labels without the line under them. Export
  keys and Import keys stay buttons; "Reset digital identity" is a red text row on the card's content edge (upstream: a
  red tertiary button). "In encrypted rooms, only send messages to verified users" stays (upstream).
- Devices tab, in order: Link new device, Security recommendations (when any), Current session, Other sessions, then
  the client information toggle (TL-SEC-009).
    - The current session's verification card follows its tile at the card's gap, with no line break.
    - "Link new device": its explanation ("Use a QR code to sign in to another device and set up secure messaging.")
      is help under the card rather than text at its top. Its "Show QR code" button is always there (upstream); it is
      disabled, with "Not supported by your account provider" under it, unless the server's auth metadata lists the
      OAuth device authorization grant and the server advertises `org.matrix.msc4108`, the crypto can export a secrets
      bundle and cross-signing is ready.
    - Sessions start on the card's 16px content edge; the selection header is a band drawn as a menu row, 4px from the
      card's edges with the 8px row radius. Boxes inside have a 1px `--cpd-color-separator-primary` border: the session
      details box is padded 12px by 16px with a 4px radius, the session's security card has an 8px radius and its icon
      box a 4px one. The details' text is Compound's body-sm (13px).
    - The sessions' "…" menus and Sign out items follow TL-SEC-004.
- Desktop names its session "Telement Desktop: macOS" (or Windows, Linux, FreeBSD…), upstream's "%(brand)s Desktop:
  %(platformName)s" with the brand; a browser build names it "<host/path>: <browser> on <OS>" (upstream, no brand). The
  name is sent at password and legacy SSO login; a config's `default_device_display_name` wins.
- No analytics (TL-FND-015): upstream's device listener reported the crypto session state, and the set-up-encryption
  toast its clicks, to PostHog; both calls are gone. The tabs themselves sent none upstream either.

**Data and interop:**

- Upstream data, unchanged: key backup (`m.megolm_backup.v1.curve25519-aes-sha2`), secret storage (`m.secret_storage.*`
  account data), cross-signing, dehydrated devices (MSC3814), QR sign-in (MSC4108 rendezvous, with the new device
  signing in through the OAuth device authorization grant, `urn:ietf:params:oauth:grant-type:device_code`), the setting
  `blacklistUnverifiedDevices`.
- Device names are the `display_name` of `/devices`, set at login through `initial_device_display_name`; any client
  shows them.

**Settings:** `deviceClientInformationOptIn` (TL-SEC-009). `blacklistUnverifiedDevices` (upstream, device and room).
Config `default_device_display_name` (upstream).

**Desktop reference:**

- Code:
  [EncryptionUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/EncryptionUserSettingsTab.tsx)
  (`OfflineDevice`),
  [_EncryptionUserSettingsTab.pcss](../apps/web/res/css/views/settings/tabs/user/_EncryptionUserSettingsTab.pcss),
  [AdvancedPanel.tsx](../apps/web/src/components/views/settings/encryption/AdvancedPanel.tsx),
  [_AdvancedPanel.pcss](../apps/web/res/css/views/settings/encryption/_AdvancedPanel.pcss),
  [KeyStoragePanel.tsx](../apps/web/src/components/views/settings/encryption/KeyStoragePanel.tsx),
  [_EncryptionCard.pcss](../apps/web/res/css/views/settings/encryption/_EncryptionCard.pcss),
  [SessionManagerTab.tsx](../apps/web/src/components/views/settings/tabs/user/SessionManagerTab.tsx),
  [CurrentDeviceSection.tsx](../apps/web/src/components/views/settings/devices/CurrentDeviceSection.tsx),
  [LoginWithQRSection.tsx](../apps/web/src/components/views/settings/devices/LoginWithQRSection.tsx),
  [DeviceDetails.tsx](../apps/web/src/components/views/settings/devices/DeviceDetails.tsx),
  `apps/web/res/css/components/views/settings/devices/` (`_DeviceDetails.pcss`, `_DeviceSecurityCard.pcss`,
  `_FilteredDeviceListHeader.pcss`), [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx)
  (`getDefaultDeviceDisplayName`).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (settings tabs); decision log 2026-12-10 ("The
  offline device is in Settings › Encryption"); upstream merge log `v1.12.37-rc.1`; commits c3ac1017a5, dbbd2d378d,
  f1fb1276fe, e98671dcc8 and "Make Reset digital identity a red settings row on the card's content edge".
- Unit:
  [EncryptionUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/EncryptionUserSettingsTab.test.tsx)
  "should show the offline device with %s" (four cases);
  [AdvancedPanel.test.tsx](../apps/web/src/components/views/settings/encryption/AdvancedPanel.test.tsx) (Reset digital
  identity is a settings row);
  [KeyStoragePanel.test.tsx](../apps/web/src/components/views/settings/encryption/KeyStoragePanel.test.tsx) "links to
  the key storage help as a link that leaves the app, like the other settings links";
  [CurrentDeviceSection.test.tsx](../apps/web/src/components/views/settings/devices/CurrentDeviceSection.test.tsx)
  "leaves the space between the session and its verification card to the card's gap, with no line break";
  [LoginWithQRSection.test.tsx](../apps/web/src/components/views/settings/devices/LoginWithQRSection.test.tsx) "explains
  the QR code under its card, as help, rather than at the card's top";
  [SessionManagerTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/SessionManagerTab.test.tsx) "ends
  with the setting to record each device's client information, moved here from Security & privacy".
- Playwright: [encryption-tab.spec.ts](../apps/web/playwright/e2e/settings/encryption-user-tab/encryption-tab.spec.ts),
  [encryption-tab-dehydration-enabled.spec.ts](../apps/web/playwright/e2e/settings/encryption-user-tab/encryption-tab-dehydration-enabled.spec.ts)
  "should show 'Offline device' section, and 'Active'" (`@screenshot`),
  [advanced.spec.ts](../apps/web/playwright/e2e/settings/encryption-user-tab/advanced.spec.ts) "should show the
  encryption details" (`@screenshot`),
  [other-devices.spec.ts](../apps/web/playwright/e2e/settings/encryption-user-tab/other-devices.spec.ts),
  [device-management.spec.ts](../apps/web/playwright/e2e/settings/device-management.spec.ts) "should display sessions".

**Mobile notes:**

- Two pushed screens from Settings, "Encryption" and "Devices", built from grouped rows (iOS `List` with
  `.insetGrouped`, Android grouped cards in a `LazyColumn`), with the same section order and the red "Reset digital
  identity" row at the end of Advanced.
- Element X has recovery key flows and mandatory device verification (research, section 1.4); keep their logic and
  apply Telement's order, wording and red rows. Whether Element X shows the offline device or exports and
  imports room keys is not covered by the research; Export and Import keys need the system file pickers
  (`UIDocumentPickerViewController`, Storage Access Framework).
- Telegram's phone apps list sessions under Settings › Devices with a red action ending all other sessions and "Link
  Desktop Device", which opens the camera to scan a desktop's QR code (general knowledge, not from the research). On a
  phone, "Link new device" can both show a code and scan one; sign-in on a new phone scans the code Desktop shows.
- Name the phone's session like Desktop's: "Telement iOS: <model>" or "Telement Android: <model>" (proposal; Element X's
  own default names aren't covered by the research).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-006 Encryption cards and recovery dialogs

**What:** Every encryption card and recovery dialog (setting up, changing and entering the recovery key, turning key
storage off or deleting it, resetting the identity, exporting and importing room keys, re-authenticating) ends in
Telement's shared dialog footer of flat text buttons, with the other choices first and the action last.

**Behavior:**

- Encryption cards (a hero card: a big icon, a centered title and text, then the footer) in the Encryption tab, the
  sign-in flow and the auth dialog:
    - every line of the title is centered, not only the first;
    - they end in `DialogFooterView` (TL-FND-037): accent text buttons at the end, labels 24px from the card's edges and
      24px under the content, red for destructive actions;
    - in the auth dialog the card starts 16px under the dialog's title; in a dialog whose body is the card
      (`mx_EncryptionCard_noBorder`) the footer sits on the dialog's edges.
- Footer orders:
    - Set up or change the recovery key, the key step: Cancel, then Continue. Entering the key to confirm it: Cancel,
      then the submit button (disabled until the key matches). The confirmation ("Your new recovery key is now
      active"): Done.
    - Enter your recovery key (secret storage access): Cancel, then Continue, which stays disabled until the typed key
      unlocks the account's secret storage (checked as the user types, after a short pause). The key's help sits 4px
      under the field: "If you have a security key or security phrase, this will work too." in secondary text while
      the field is empty, nothing once the key is right, and an error icon with "The recovery key you entered is not
      correct." in red while it is wrong.
    - Turn off key storage ("Are you sure you want to keep key storage turned off?"): "Yes, dismiss", then "Go to
      Settings", which has focus. The card is the dialog's body.
    - Delete key storage ("Are you sure you want to delete key storage?"): a 400px confirmation, Cancel then a red
      Delete at the bottom right; while it runs both are disabled and a spinner sits before "Delete".
    - Reset digital identity: "Go back", then a red Continue; when the user has no way to verify (no other device and
      no recovery key, after sign-in) the first button is "Sign out" and Continue isn't red, whether or not the account
      has encrypted chats. While the reset runs, Go back (or Sign out) disappears, Continue shows a spinner and "Do not
      close this window until the reset is finished" shows above the footer (upstream put it under the button).
    - Re-authenticating with a password: the field stays 300px, Cancel (when the dialog can be canceled) then Continue
      (or the caller's red action).
    - Resetting cross-signing on a next-generation auth server: Retry, then "Continue to account" (focused).
    - Export room keys and Import room keys: Cancel, then Export or Import; Enter in a passphrase field still submits.
    - Legacy "Set up secure backup" steps: their Cancel and Skip are red text buttons beside the action.
- The reset identity dialog has no close button and opens with its title focused, so a card taller than the window
  shows its top rather than scrolling to Go back.
- Recovery key fields are the standard 36px field: Compound's body-md text, padded 12px in from a 1px
  `--cpd-color-border-interactive-secondary` border that turns `--cpd-color-border-interactive-hovered` on hover and
  the accent `--cpd-color-border-focused` on focus, without Compound's hover shadow or 2px ring (upstream: a 70px field
  with no focus border). The prompt's field keeps upstream's 448px width, and its reveal button is a 28px icon button
  centered in the field.
- The setup-encryption dialog after sign-in (shown on the auth page for a new account) has the dialog's rounded corners
  and title line. The Change recovery key dialog is 400px (upstream 26rem).
- The key storage out-of-sync warning reads "Your key storage is out of sync. Use one of these buttons to fix it."
  (upstream: "Select one of the buttons below to fix the problem.", but the buttons are above it).
- The "key storage out of sync" toast's primary button uses the solid key icon (upstream: the outlined key).
- English through the overrides: "recovery key", "security phrase", "Enter recovery key", "Not a valid recovery key",
  "Set up secure backup", "New recovery method", "Recovery method removed", "Key storage".

**Data and interop:** None (local presentation only). The flows write upstream's data unchanged: secret storage keys and
`m.cross_signing.*` and `m.megolm_backup.v1` secrets in account data, key backups, and exported room keys in Element's
passphrase-encrypted megolm export format.

**Settings:** None.

**Desktop reference:**

- Code: [EncryptionCard.tsx](../apps/web/src/components/views/settings/encryption/EncryptionCard.tsx) (`focusTitle`),
  [EncryptionCardButtons.tsx](../apps/web/src/components/views/settings/encryption/EncryptionCardButtons.tsx),
  [_EncryptionCard.pcss](../apps/web/res/css/views/settings/encryption/_EncryptionCard.pcss),
  [ChangeRecoveryKeyBody.tsx](../apps/web/src/components/views/settings/encryption/ChangeRecoveryKeyBody.tsx),
  [RecoveryKeyConfirmationCard.tsx](../apps/web/src/components/views/settings/encryption/RecoveryKeyConfirmationCard.tsx),
  [ResetIdentityBody.tsx](../apps/web/src/components/views/settings/encryption/ResetIdentityBody.tsx),
  [ResetIdentityDialog.tsx](../apps/web/src/components/views/dialogs/ResetIdentityDialog.tsx),
  [AccessSecretStorageDialog.tsx](../apps/web/src/components/views/dialogs/security/AccessSecretStorageDialog.tsx),
  [ConfirmKeyStorageOffDialog.tsx](../apps/web/src/components/views/dialogs/ConfirmKeyStorageOffDialog.tsx),
  [DeleteKeyStorageDialog.tsx](../apps/web/src/components/views/dialogs/DeleteKeyStorageDialog.tsx),
  [DeleteKeyStorageView.tsx](../packages/shared-components/src/crypto/DeleteKeyStorageView/DeleteKeyStorageView.tsx),
  [InteractiveAuthEntryComponents.tsx](../apps/web/src/components/views/auth/InteractiveAuthEntryComponents.tsx),
  [ExportE2eKeysDialog.tsx](../apps/web/src/async-components/views/dialogs/security/ExportE2eKeysDialog.tsx),
  [ImportE2eKeysDialog.tsx](../apps/web/src/async-components/views/dialogs/security/ImportE2eKeysDialog.tsx),
  [CreateSecretStorageDialog.tsx](../apps/web/src/async-components/views/dialogs/security/CreateSecretStorageDialog.tsx),
  [SetupEncryptionToast.tsx](../apps/web/src/toasts/SetupEncryptionToast.tsx),
  [_CompoundOverrides.pcss](../apps/web/res/css/telement/_CompoundOverrides.pcss) (the 36px field),
  [DialogFooterView.tsx](../packages/shared-components/src/telement/core/DialogFooterView/DialogFooterView.tsx).
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) (dialogs, footer); decision log
  2026-11-12 ("Export and Import room keys put Cancel before the primary button"), 2026-11-21 ("Destructive
  confirmations act in red; password steps get the dialog footer"), 2026-11-23 ("One shared dialog footer,
  `DialogFooterView`, also for the encryption cards"); upstream merge log
  `v1.12.36` (#35404, #35553) and `v1.12.37-rc.1` (#35931); commits d62177e312, "Center every line of an encryption
  card's title", "Draw the recovery key prompt's field as every 36px field, with its help in secondary text", "Draw the
  recovery key confirmation field as every 36px field, with the accent focus border", "Open the reset identity dialog
  at its title, not scrolled down to Go back", "Put the delete key storage dialog's buttons at its bottom right",
  "Don't say the buttons that fix the key storage are below their description, which is under them" and "Round the
  encryption setup dialog after login, draw session details in the dialog's separator and drop Element's green from
  the manifest".
- Unit: [ResetIdentityDialog.test.tsx](../apps/web/src/components/views/dialogs/ResetIdentityDialog.test.tsx) "draws the
  card as the dialog's body, so its footer sits on the dialog's edges", "opens on the card's title rather than Go back,
  so a card taller than the window shows its top";
  [AccessSecretStorageDialog.test.tsx](../apps/web/src/components/views/dialogs/security/AccessSecretStorageDialog.test.tsx)
  "keeps the dialogs' legacy text field rules off the recovery key once it is shown";
  [DeleteKeyStorageView.test.tsx](../packages/shared-components/src/crypto/DeleteKeyStorageView/DeleteKeyStorageView.test.tsx)
  "puts the footer's buttons at the view's end, the last box 12px past it as in every dialog";
  [InteractiveAuthEntryComponents.test.tsx](../apps/web/src/components/views/auth/InteractiveAuthEntryComponents.test.tsx)
  "ends in text buttons, retrying before going to the account, on the dialog's edges";
  [InteractiveAuthDialog.test.tsx](../apps/web/src/components/views/dialogs/InteractiveAuthDialog.test.tsx) "ends the
  password flow in the dialog's footer, whose Cancel closes the dialog";
  [ExportE2eKeysDialog.test.tsx](../apps/web/src/async-components/views/dialogs/security/ExportE2eKeysDialog.test.tsx)
  and
  [ImportE2eKeysDialog.test.tsx](../apps/web/src/async-components/views/dialogs/security/ImportE2eKeysDialog.test.tsx)
  "ends in the shared dialog footer of text buttons rather than legacy dialog buttons", "puts Cancel first and Export
  (Import) last in the footer, as DialogButtons does", "still exports on Enter in a passphrase field, not cancels" and
  "still imports on Enter in the passphrase field, not cancels".
- Browser: [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) "draws Turn off key storage's
  card as the dialog's body, its footer on the edges", "starts the auth dialog's card 16px under its title", "centers
  every line of a card's title that wraps, as the icon and the text under it", "ends the recovery key prompt's form in
  the footer, Cancel before Continue", "keeps the body's corners and the title's line outside Modal, as E2eSetup renders
  it on the auth page".
- Stories: Crypto/DeleteKeyStorageView: Default, Busy, Failed.
- Playwright: [encryption-tab.spec.ts](../apps/web/playwright/e2e/settings/encryption-user-tab/encryption-tab.spec.ts)
  "should warn before turning off key storage" (`@screenshot`), "should display the reset identity panel when the user
  clicks on 'Forgot recovery key?'";
  [recovery.spec.ts](../apps/web/playwright/e2e/settings/encryption-user-tab/recovery.spec.ts) "should set up the
  recovery key" (`@screenshot`).

**Mobile notes:**

- Phones show these as full screens or sheets with the actions at the bottom. Keep Telegram's text-button look where the
  platform allows (iOS: plain `Button`s in a bottom bar; Android: `TextButton`s), the other choices first and the action
  last, red for destructive.
- Recovery key entry: a monospaced or identifier-styled field with paste support, no autocorrect, and the same live
  "valid key" help; iOS `textContentType` `.oneTimeCode` is wrong here, use none.
- Element X shipped inline recovery key flows (iOS 26.11.2, Android #8161; research section 1.4); port Telement's
  wording ("recovery key", "digital identity") and button order onto them.
- Exporting room keys writes a file through the system share sheet or document picker.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-007 Verification panel and Escape

**What:** Verifying a person or a device opens as a page of the People pane without a close button: Escape or Cancel
cancels a pending verification, and choosing between the QR code and emoji is a wide dialog with equal cards.

**Behavior:**

- The encryption panel (EncryptionPanel) is a page of the People pane (in a DM, of Room info; TL-ROM-001). Like every
  pane it has no back or close button; the header's People button stays marked open and goes back to the list.
- While the verification is pending, the panel in the right panel shows a secondary "Cancel" button under its content
  (16px under the text, as wide as its label), which cancels the request. It replaces upstream's close button, whose
  label became "Cancel" while pending. The verification dialog (layout "dialog") doesn't get it, as it has its own close
  button.
- Escape inside the panel cancels a pending verification and keeps the panel open, so it can say that the verification
  was canceled; once nothing is pending, Escape closes the pane and returns focus to its header button. Escape elsewhere
  (the timeline, the composer) never cancels a verification and doesn't close the pane while one is pending.
- Choosing how to verify (the QR code or "Verify by emoji"): when both are offered, the dialog is 640px with the two
  options as equal cards (12px bubble radius) around "or", and each card's title is centered; with one way or none it
  stays a 480px form. While the code loads, its spinner sits in the middle of its card, level with "or".
- After the other device scanned the code ("Confirm the green shield"), a dialog ends in the shared footer: "No, I don't
  see a green shield", then "Yes, I see a green shield"; both disable once one is clicked. In the right panel the two
  buttons stay as upstream draws them.
- The panel's buttons (Start verification, Verify by emoji, Cancel) sit 16px under the text before them, at the content
  edge and as wide as their label.
- Desktop shows QR codes but can't scan them (upstream).
- English through the overrides: "Verify user", "Start verification", "Incoming verification request", "Verification
  request", "Got it", "QR code" (alt text).

**Data and interop:** Upstream verification, unchanged: in-room requests (`m.key.verification.request` messages, see
TL-SEC-013) and to-device requests, SAS (`m.sas.v1`), QR (`m.qr_code.show.v1`, `m.reciprocate.v1`), and `cancel` with
`m.user` when the user cancels.

**Settings:** None.

**Desktop reference:**

- Code: [EncryptionPanel.tsx](../apps/web/src/components/views/right_panel/EncryptionPanel.tsx),
  [VerificationPanel.tsx](../apps/web/src/components/views/right_panel/VerificationPanel.tsx),
  [_VerificationPanel.pcss](../apps/web/res/css/views/right_panel/_VerificationPanel.pcss),
  [RightPanel.tsx](../apps/web/src/components/structures/RightPanel.tsx) (`pendingVerification`, `onKeyDown`,
  `onDocumentKeyDown`), [UserInfo.tsx](../apps/web/src/components/views/right_panel/UserInfo.tsx),
  [panes.ts](../apps/web/src/telement/right-panel/panes.ts) (`PEOPLE_PANE`).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (side panes: "Escape in a pending verification
  cancels it too"); [Colors, type and components](../TELEMENT.md#colors-type-and-components) (640px lists); decision log
  2026-11-24; commit "Widen choosing how to verify to a 640px dialog when it offers both ways, and center its option
  titles".
- Unit: [RightPanel.test.tsx](../apps/web/src/components/structures/RightPanel.test.tsx) "cancel a verification on
  Escape inside it, and leave it alone on Escape elsewhere";
  [VerificationPanel.test.tsx](../apps/web/src/components/views/right_panel/VerificationPanel.test.tsx) "'Confirm the
  green shield' step, after the other device scanned the code": "ends a dialog in the shared footer, the answer that
  confirms last", "keeps the right panel's own buttons".
- Browser: [AppControls.test.browser.ts](../apps/web/src/telement/AppControls.test.browser.ts) "makes choosing how to
  verify a 640px dialog, the code and the emoji in equal cards with centered titles", "keeps choosing how to verify a
  480px dialog when there is only one way or none";
  [RightPanel.test.browser.ts](../apps/web/src/telement/RightPanel.test.browser.ts) "verification": "puts each button
  16px under the text before it, at the content edge and as wide as its label".
- Playwright: [user-verification.spec.ts](../apps/web/playwright/e2e/crypto/user-verification.spec.ts) "can receive a
  verification request when there is no existing DM", "can abort emoji verification when emoji mismatch";
  [device-verification.spec.ts](../apps/web/playwright/e2e/crypto/device-verification.spec.ts) "Handle incoming
  verification request with SAS", "After cancelling verify with another device, I can try again #29882".

**Mobile notes:**

- On a phone the verification is a pushed screen or a sheet. Map Escape to the system back (Android back, iOS swipe
  down or Cancel): while pending, back cancels the verification and stays on the screen showing that it was canceled;
  a second back leaves. Keep a visible Cancel button too.
- A phone has a camera, so it can scan Desktop's code (`m.qr_code.scan.v1`, then Desktop confirms the green shield);
  offer "Scan QR code" and "Verify by emoji" stacked rather than side by side.
- Element X makes device verification mandatory at sign-in (research, section 1.4). Which methods it offers (emoji,
  scanning QR codes) and how it verifies other people is not covered by the research.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-008 Key backup authenticity shield kept

**What:** Messages decrypted with keys restored from server-side key backup keep Element's gray shield and its
explanation, because nothing proves who wrote a backup entry.

**Behavior:**

- Such a message shows the gray shield with "The authenticity of this encrypted message can't be guaranteed on this
  device." (upstream, every Matrix client does this, element-web#14323).
- The reason: backup entries are encrypted to the backup's public key, which needs no secret, so anyone who can write to
  the backup (the homeserver, or a stolen access token) could add a key claiming to be someone's and forge their
  history. Emoji verification proves who the devices are, not who wrote each entry.
- Decided 2026-11-17: keep the shield and its wording. Implementing MSC4048 (a MAC on each backup entry, keyed from the
  backup secret only verified devices hold) is on the backlog. It would need forks of matrix-rust-sdk (crypto crate,
  probably Ruma) and `matrix-sdk-crypto-wasm` built in Telement's pipeline, would only cover keys Telement devices
  upload after the change, and the MSC may still change. matrix-rust-sdk's implementation (#2659) was shelved in 2024.

**Data and interop:** Upstream key backup (`m.megolm_backup.v1.curve25519-aes-sha2`), unchanged; no MSC4048 MAC is
written or read.

**Settings:** None.

**Desktop reference:**

- TELEMENT.md: [Authenticated key backup (MSC4048)](../TELEMENT.md#authenticated-key-backup-msc4048),
  [Open questions](../TELEMENT.md#open-questions) (deferred work); decision log 2026-11-17.
- No Telement code or tests: the shield is upstream's.

**Mobile notes:**

- Keep the SDK's authenticity state for backup-restored keys (matrix-rust-sdk marks them as not authenticated; general
  knowledge, not from the research) and show the same gray shield and text on the message; don't hide it to make
  history look cleaner.
- If Telement later implements MSC4048, it lands in matrix-rust-sdk's crypto crate, which Element X's bindings share, so
  all three apps would get it from the same fork.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-009 Client information toggle

**What:** An account-wide toggle, off by default, that records this app's name, version and web address in the user's
own account data, so their other sessions can show which app each device runs. It always shows, at the end of the
Devices tab.

**Behavior:**

- The toggle reads "Record the client name, version, and url to recognise devices more easily in devices manager"
  (upstream text). It is the last subsection of Settings › Devices, under the sessions.
- Upstream showed it under Security & privacy, and only when PostHog analytics were enabled in the build; Telement has
  no analytics (TL-FND-015), so it would never have shown. Decision 2026-11-11: it stays visible.
- While on, each session writes its own record when it starts and when the toggle turns on; while off, it deletes its
  own record (if one has content) at start and when the toggle turns off. Opening
  the Devices tab deletes the records of devices that no longer exist, whatever the setting. The name written is the
  brand, "Telement"; Desktop writes no URL; a browser build writes the host and path without query or fragment.
- The device manager shows a session's recorded name and version in its details (upstream).
- Not in settings search.

**Data and interop:**

- Account data `io.element.matrix_client_information.<device_id>` (Element's
  [matrix_client_information](https://github.com/vector-im/element-meta/blob/develop/spec/matrix_client_information.md)
  convention), for example:

```json
{
    "type": "io.element.matrix_client_information.ABCDEFGHIJ",
    "content": { "name": "Telement", "version": "1.12.37-2" }
}
```

- Element Web reads it in its device manager, so it shows "Telement" for a Telement session when the record exists.

**Settings:** `deviceClientInformationOptIn` (account level, default false), shown in Settings › Devices.

**Desktop reference:**

- Code: [SessionManagerTab.tsx](../apps/web/src/components/views/settings/tabs/user/SessionManagerTab.tsx),
  [clientInformation.ts](../apps/web/src/utils/device/clientInformation.ts) (upstream),
  [DeviceListener.ts](../apps/web/src/device-listener/DeviceListener.ts) (upstream, records on start),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`deviceClientInformationOptIn`).
- TELEMENT.md: [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) ("Kept"; its "under Privacy" is
  outdated, the toggle is on Devices since 2026-11-23); decision log 2026-11-11 ("The Security tab's Sessions toggle
  stays visible").
- Unit: [SessionManagerTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/SessionManagerTab.test.tsx)
  "ends with the setting to record each device's client information, moved here from Security & privacy".

**Mobile notes:**

- Same toggle at the end of the Devices screen, same account-level setting in `im.vector.web.settings` (TL-DAT-013) so
  it roams, same event type. Write `name` "Telement" and the app version, and no `url`.
- matrix-rust-sdk reads and writes any account data type (research, section 2), but can't watch custom types live, so
  re-read the records when the Devices screen opens.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-010 Identity server rows

**What:** Settings › Security & privacy › Discovery shows the identity server as a field with help under it, and
disconnecting is a red text row instead of a red button.

**Behavior:**

- The fieldset's legend is "Identity server (<server>)" or "Identity server". Its help is under the field, so the three
  descriptions point up to it:
    - connected: "You are currently using <server> to discover and be discoverable by existing contacts you know. You
      can change your identity server above.";
    - terms not accepted: "If you don't want to use <server> to discover and be discoverable by existing contacts you
      know, enter another identity server above.";
    - none: "You are not currently using an identity server. To discover and be discoverable by existing contacts you
      know, add one above."
- With a server, a red action row under the field reads "Disconnect" ("Do not use an identity server" when terms are
  missing), disabled with a spinner at its end while it runs; what disconnecting means is a second paragraph of the help
  ("Disconnecting from your identity server will mean you won't be discoverable by other users and you won't be able to
  invite others by email or phone.", or the optional-use text).
- The field keeps upstream's edit-in-place with Reset; the default server stays Element's `vector.im` (TL-FND-010).
- The addresses shared with the server (discovery emails and phone numbers) follow the settings rows (TL-SET-010).

**Data and interop:** Upstream, unchanged: account data `m.identity_server` `{ "base_url": "https://vector.im" }`, the
identity server's terms. Strings `telement|identity_server|description_connected`, `…|change_server_prompt`,
`…|description_disconnected` (upstream's keys with "below" are removed).

**Settings:** Upstream's identity server (account data), shown in Settings › Security & privacy › Discovery.

**Desktop reference:**

- Code: [SetIdServer.tsx](../apps/web/src/components/views/settings/SetIdServer.tsx),
  [ActionRowView.tsx](../packages/shared-components/src/telement/settings/ActionRowView/ActionRowView.tsx).
- Commits 835ed9ac6c, e173556aa3.
- Unit: [SetIdServer.test.tsx](../apps/web/src/components/views/settings/SetIdServer.test.tsx) "points its help, which
  is under the server's field, up to the field", "with an identity server": "offers to disconnect as a red row under the
  field, what that means in the help under it".
- Playwright:
  [security-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/security-user-settings-tab.spec.ts) "should
  render the security tab" (`@screenshot`).

**Mobile notes:**

- A row in Privacy and security that pushes an identity server screen: the server field, the help under it, and a red
  "Disconnect" row. Element X has no identity server settings in the research; if the port leaves them out, keep the
  account data untouched so Desktop's choice stands.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-011 Custom status emoji feeds the emoji history

**What:** Custom status (an emoji plus text, and an "on a call" status) is upstream Element's lab. Through upstream's
wiring the chosen emoji lands in the emoji history, from which Telement's quick reactions are built; Telement makes the
status emoji picker reachable from the keyboard.

**Behavior:**

- Upstream (`feature_user_status`, a lab that is on by default but forced off unless the server advertises
  `org.matrix.msc4429` or `org.matrix.msc4429.stable` in `/versions`): a status is one emoji and a text, shown for
  example after a DM's name in the chat list; joining a call sets the call status, which shows only when no status is
  set. The text field takes at most 30 characters, counting each grapheme (a ZWJ family emoji too) as one, and stops
  before the text passes 256 bytes of UTF-8 without splitting a grapheme; a pasted longer text is cut to 30 whole
  graphemes. Whitespace is trimmed, and with no text the field's link reads Cancel instead of Save.
- Picking a status emoji records it in the emoji history (upstream #34710), which feeds Telement's quick reactions above
  the message menu (TL-TML-020).
- Telement: the status emoji picker takes focus when it opens (its selected category tab), so the keyboard can reach it:
  Up reaches the search field, the arrows move through the grid, Enter picks, Escape closes it back to its button.
  Compound's menu only focused itself.
- Telement: while the picker is open, the emoji button keeps Compound's hovered border
  (`--cpd-color-border-interactive-hovered`; upstream named a token that doesn't exist).

**Data and interop:** Extended profile fields (MSC4133), synced through MSC4429:

```json
{ "org.matrix.msc4426.status": { "emoji": "🏖️", "text": "On holiday" } }
```

- `org.matrix.msc4426.call`: `{ "call_joined_ts": 1765900000000 }` while on a call.
- `emoji` is one grapheme; `text` at most 256 bytes of UTF-8. Clearing deletes both fields.
- Emoji history: `m.recent_emoji` account data, reading `io.element.recent_emoji` as legacy (TL-TML-020).

**Settings:** `feature_user_status` (upstream lab, device level with the config taking priority, default on; its
controller forces it off on a server that doesn't advertise MSC4429).

**Desktop reference:**

- Code: [CustomStatusView.tsx](../packages/shared-components/src/status/CustomStatusView.tsx) (`autoFocus`),
  [CustomStatusView.module.css](../packages/shared-components/src/status/CustomStatusView.module.css),
  [SetStatusViewModel.ts](../apps/web/src/viewmodels/status/SetStatusViewModel.ts) (upstream `recordRecentEmoji`),
  [userStatus.ts](../apps/web/src/utils/userStatus.ts) (upstream), [recent.ts](../apps/web/src/emojipicker/recent.ts).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (message menu: the history "also records emoji
  inserted in the composer and status emoji"); commits 892bb459c5 (the picker's `autoFocus`), 15f8f2b19e (the border
  token).
- Unit: [CustomStatusView.test.tsx](../packages/shared-components/src/status/CustomStatusView.test.tsx) "lets the user
  pick an emoji with the keyboard", "outlines the emoji button in Compound's hovered border color while the picker is
  open" (Telement's); "offers the recently used emoji in the picker", "records the chosen emoji as recently used",
  "allows 30 ASCII characters and rejects a 31st", "stops before exceeding the 256-byte protocol cap without splitting
  a grapheme" (upstream).
- Stories: Status/CustomStatusView: Default.

**Mobile notes:**

- If the port shows statuses, read and write the same MSC4426 fields and add the status emoji to the same
  `m.recent_emoji` history; note that matrix-rust-sdk's recent emoji API uses `io.element.recent_emoji` (research,
  section 2).
- The status picker is a sheet with the system emoji keyboard or the app's emoji grid; the keyboard focus rule applies
  only with a hardware keyboard.

**Priority:** P2 (P0 for the field names if the port shows statuses)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-012 macOS keychain recovery dialog

**What:** When Telement Desktop on macOS can't read its encryption key from the keychain, it says so once and offers to
quit or start over, instead of upstream's repeating prompt.

**Behavior:**

- Electron keeps the safeStorage key (which protects the stored session and encryption keys) and Chromium's cookie key
  in the keychain item "Telement Safe Storage" (account "Telement Key"). Only the build that created it reads it without
  a password prompt; a differently signed build, such as a local unsigned one, gets the prompt.
- The check: on macOS, in encrypted mode, when safeStorage reports no encryption, the stored backend wasn't plaintext,
  and the keychain item exists. Existence is checked with `/usr/bin/security find-generic-password` on its attributes
  only, which never prompts.
- Then a warning dialog, "Keychain item unreadable": "Telement can't read its encryption key from your keychain." with
  the detail "Access to the "Telement Safe Storage" keychain item was denied, or another copy of Telement created it. To
  keep your data, quit, open Telement again and allow access when asked. Or start over: Telement deletes the keychain
  item and its data, and makes a new key. You will have to sign in again, and to read past encrypted messages you need
  your recovery key or another signed-in device."
- Buttons: "Quit" (default and cancel) and "Clear data and restart". Quit leaves the data untouched. Starting over
  deletes the item with `/usr/bin/security delete-generic-password` (which works even when reading was denied), clears
  the app's data and relaunches; Electron then makes a new key without asking. If the item can't be deleted, the data is
  kept and the app stops.
- Without the item, or for data the user chose to keep in plaintext, upstream's dialogs apply. Upstream's fallback to
  the synchronous safeStorage API on Linux (`v1.12.35`, #35804) is separate from this check.
- Differs from upstream: upstream's prompt repeats, its keyring dialog offers only "Use no encryption", and its "Clear
  data and reload?" keeps the unreadable item, which prompts on every launch (element-web#35886, fix proposed in
  element-web#35995).

**Data and interop:** Keychain generic password, service `<app name> Safe Storage`, account `<app name> Key`
(`Telement Safe Storage`, `Telement Key`). Strings `telement|store|keychain_unreadable_title`,
`telement|store|keychain_unreadable`, `telement|store|keychain_unreadable_detail`,
`telement|store|keychain_unreadable_reset` in Desktop's own `en_EN.json`.

**Settings:** None.

**Desktop reference:**

- Code: [safeStorageKeychain.ts](../apps/desktop/src/telement/safeStorageKeychain.ts),
  [store.ts](../apps/desktop/src/store.ts) (`consultUserKeychainItemUnreadable`),
  [en_EN.json](../apps/desktop/src/i18n/strings/en_EN.json) (`telement|store`).
- TELEMENT.md: [Keychain on macOS](../TELEMENT.md#keychain-on-macos); decision log 2026-11-17; upstream merge log
  `v1.12.35`; commit 56e1340b7b.
- Unit: [safeStorageKeychain.test.ts](../apps/desktop/src/telement/safeStorageKeychain.test.ts) "looks the item up by
  its attributes only, which never asks for access", "reports a missing item", "deletes the item and reports whether it
  worked"; [store.test.ts](../apps/desktop/src/store.test.ts) "macOS keychain item that can't be read": "quits with the
  data and the item untouched when the user declines (stored backend %s)", "deletes the item, clears the data and
  relaunches when the user starts over", "keeps the data when the item can't be deleted",
  "falls back to upstream's dialogs without a keychain item, and for data the user chose to keep plain".

**Mobile notes:**

- Desktop-only as written. The rule carries over: if the iOS Keychain item or Android Keystore key that protects the
  local store can't be read (after a device restore, a key invalidated by removing the screen lock, or a backup moved to
  another device), say so once and offer a clear start-over (wipe local data, sign in again, recover with the recovery
  key or another device) rather than looping or crashing.
- iOS: keep the store key with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` so it isn't restored to another
  device; Android: a Keystore-backed key with an explicit fallback when `KeyPermanentlyInvalidatedException` is thrown.
- Element X's own handling of an unreadable store key is not covered by the research.

**Priority:** Desktop-only. Its phone counterpart, saying once that the store's key can't be read and offering a clean
start-over, is P2 and is tracked here.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-013 Verification request in the chat list

**What:** A verification request sent in a chat shows as "Verification request" in the chat list, not as the long
fallback text other clients need.

**Behavior:**

- The preview of a message with msgtype `m.key.verification.request` is "Verification request". As for any message, a
  request with an empty or missing `body` gets no preview (upstream's rule, checked before the msgtype).
- In a one-to-one chat (where in-room user verification happens) the row shows just "Verification request"; in a group
  room it follows the usual rule: "Alice: Verification request" or "You: Verification request" (TL-LST-006).
- In an encrypted room the request is previewed once decrypted, like any message.
- Upstream showed the body, a fallback for clients that can't verify in the chat, for example "@alice:example.org is
  requesting to verify your key, but your client does not support in-chat key verification." (the text depends on the
  sender's client).
- The timeline keeps Element's verification card, centered under the date separators (TL-TML-016).
- Desktop notifications keep upstream's "<name> is requesting verification" (the Notifier's own handler for this
  msgtype); they don't use the chat list's wording.

**Data and interop:** Reads only. The request is an `m.room.message` (encrypted in encrypted rooms):

```json
{
    "msgtype": "m.key.verification.request",
    "body": "<fallback text for clients that can't verify in the chat>",
    "from_device": "ABCDEFGHIJ",
    "methods": ["m.sas.v1", "m.qr_code.show.v1", "m.reciprocate.v1"],
    "to": "@bob:example.org"
}
```

String `telement|room_list|verification_request_preview` ("Verification request").

**Settings:** None.

**Desktop reference:**

- Code: [MessageEventPreview.ts](../apps/web/src/stores/message-preview/previews/MessageEventPreview.ts),
  [splitMessagePreview.ts](../apps/web/src/telement/room-list/splitMessagePreview.ts),
  [Notifier.ts](../apps/web/src/Notifier.ts) (`msgTypeHandlers`, upstream).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) (room list rows: "A verification request reads
  "Verification request", not its fallback text"); commit "Show a verification request as "Verification request" in
  the chat list, not its fallback text" (2026-12-17).
- Unit: [MessageEventPreview.test.ts](../apps/web/src/stores/message-preview/previews/MessageEventPreview.test.ts)
  "names a verification request instead of showing its fallback text".

**Mobile notes:**

- Map the msgtype in the room list's latest-event summary. That Element X builds this summary itself from the SDK's
  latest event is general knowledge; the research covers neither that nor how it shows this msgtype. Like Desktop, show
  nothing for a request without a body. The same rule applies to push notification bodies only if the port chooses
  to; Desktop's notifications currently use upstream's sentence.
- Tapping the row opens the chat, where the verification card offers to verify (TL-SEC-007).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SEC-014 Confirm your digital identity after sign-in

**What:** After signing in on a new device, Telement asks the user to confirm their digital identity with another
device or the recovery key before using the app, in a card whose best choice is the footer's last button.

**Behavior:**

- Shown on the sign-in page after a new login when the account has cross-signing set up and this device isn't verified
  yet. `force_verification` is on by default (upstream), so the card can't be skipped; with it off, an × in its corner
  (labeled "Skip verification for now") leads to the skip warning below.
- The card: a lock icon, "Confirm your digital identity", "Choose how to verify to set up secure messaging." and a
  "Learn more" link (Element's help page). Its footer, in order: "Sign out" (when allowed), "Can't confirm?", "Use
  recovery key", "Use another device" last. Upstream stacked them as Compound buttons, "Use another device" first.
- A way that isn't available stays in the footer, `aria-disabled`, with a tooltip saying why: "This option is not
  available because you do not have any other devices" or "…because you have not set up a recovery key". Upstream made
  "Can't confirm?" the primary button when it was the only way; Telement draws all four the same.
- "Can't confirm?" opens the reset identity dialog (TL-SEC-006). While another device or the recovery key could still
  be used it reads "Can't confirm? You'll need to reset your digital identity." with "Go back" and a red Continue. When
  neither can (no other device and no recovery key) it reads "You need to reset your digital identity" with "Sign out"
  and a Continue that isn't red; without encrypted chats its text says that resetting is safe.
- Done step: the verified shield, the message and a footer with "Done". Skip warning ("Without verifying, you won't have
  access to all your messages and may appear as untrusted to others."): "Go back", then a red "I'll verify later"
  (upstream: an outlined red button first, then a primary Go back).
- The card fits its step on the sign-in page: the frame is as tall as its content, the page scrolls when the window is
  too low (upstream cut the card 24px short); the card's padding is 20px top, 24px sides, and 24px under a footer (60px
  without one).
- Using another device opens the verification request dialog, whose QR or emoji choice follows TL-SEC-007.

**Data and interop:** Upstream, unchanged: local storage `force_verification_on_at_login` marks a fresh login; config
`force_verification` (default true). Verification as in TL-SEC-007, recovery as in TL-SEC-006.

**Settings:** Config `force_verification` (upstream, default true).

**Desktop reference:**

- Code: [SetupEncryptionBody.tsx](../apps/web/src/components/structures/auth/SetupEncryptionBody.tsx),
  [CompleteSecurity.tsx](../apps/web/src/components/structures/auth/CompleteSecurity.tsx) (upstream),
  [_CompleteSecurityBody.pcss](../apps/web/res/css/views/auth/_CompleteSecurityBody.pcss),
  [_CompleteSecurity.pcss](../apps/web/res/css/structures/auth/_CompleteSecurity.pcss),
  [_common.pcss](../apps/web/res/css/_common.pcss) (`.mx_AuthPage_modalContent > &`).
- Commits d62177e312, 118d408b08.
- Unit: [CompleteSecurity.test.tsx](../apps/web/src/components/structures/auth/CompleteSecurity.test.tsx) "ends in text
  buttons with the best way to confirm last, and says why one can't be used", "Renders a warning if user hits Reset",
  "Renders without a cancel button if forceVerification true".
- Browser: [Dialogs.test.browser.ts](../apps/web/src/telement/Dialogs.test.browser.ts) "in the login flow's card": "ends
  confirming the identity on the edges, the other ways before the best one", "ends a step without a hero card on the
  edges too"; [BaseDialog.test.browser.ts](../apps/web/src/components/views/dialogs/BaseDialog.test.browser.ts) "fits
  CompleteSecurity's card to its step on the auth page, which scrolls when the window is too low".
- Playwright: [login-consent.spec.ts](../apps/web/playwright/e2e/login/login-consent.spec.ts) "Shows verification prompt
  after login if signing keys are set up, not skippable by default", "Shows unskippable verification prompt after login
  if signing keys are set up";
  [device-verification.spec.ts](../apps/web/playwright/e2e/crypto/device-verification.spec.ts) "Verify device with
  Recovery Key during login"; [oidc-native.spec.ts](../apps/web/playwright/e2e/oidc/oidc-native.spec.ts) "verify dialog
  cannot be dismissed" (`@screenshot`).

**Mobile notes:**

- Element X already makes verifying the device mandatory at sign-in (research, section 1.4); keep that and give its
  screen Telement's title, text and button order, with the best way last and closest to the thumb.
- Disabled ways stay visible with their reason as text under the button (a phone has no hover tooltips).
- "Use another device" on a phone should offer scanning Desktop's QR code (TL-SEC-007).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
