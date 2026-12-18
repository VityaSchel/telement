# Telegram integration

This area covers what Telement does with Telegram itself, beyond looking like it: importing the user's saved GIFs,
favorite stickers and installed sticker sets by signing in to their own Telegram account from Telement Desktop; the
Telegram session that Desktop's native helper runs for that import, and how it keeps the user's Telegram credentials
private; turning the MP4s Telegram keeps GIFs as into GIFs; importing a sticker set from the zip the @stickerszipbot
bot sends, which works in every build; the record an imported pack keeps so that its set can be updated later; and
stickers and round videos bridged from Telegram by mautrix. The main Telegram references are Telegram's own sign-in
(Telegram Desktop's QR login screen, and the phone number, login code and two-step verification password of Telegram's
apps), the saved GIFs, favorite stickers and sticker sets of a Telegram account as Telegram's API gives them, and
`t.me/addstickers` links. Upstream Element has none of this. Related entries in other areas: build-time keys
(TL-FND-011), the native media helper (TL-NTF-009), Settings › Stickers (TL-SET-017), the private sticker pack room
(TL-STK-004), adding packs (TL-STK-005), recent and favorite stickers (TL-STK-007), the pack preview sheet (TL-STK-008),
the pack editor (TL-STK-011), sticker files and conversions (TL-STK-012 to TL-STK-014), the user's GIFs (TL-STK-020),
GIF re-encoding (TL-MED-012), pack state events (TL-DAT-001), pack provenance fields (TL-DAT-003), sticker emoji
(TL-DAT-006), round video messages (TL-DAT-009), account data list writes (TL-DAT-011) and the wire keys index
(TL-DAT-016).

### TL-TGM-001 Import from a Telegram account: entry and sign-in

**What:** In Telement Desktop, Settings › Stickers offers "Import from your Telegram account": a dialog that signs in
to the user's own Telegram account, by QR code or by phone number, only to read their stickers and saved GIFs. Choosing
what to import and importing it is TL-TGM-008.

**Behavior:**

- The entry is a row in Settings › Stickers, under "Create a pack" and above the zip row (TL-SET-017): the accent label
  "Import from your Telegram account" with a download icon, over "Sign in to import your stickers and saved GIFs." The
  label is the button. The row shows only when the platform reports the import available: Telement Desktop with its
  media helper and valid Telegram API credentials (TL-TGM-010). A browser, a build without credentials and a Desktop
  without the helper show no row.
- The row opens the dialog "Import from Telegram", 560px wide, whose accessible name is its own title rather than the
  Settings dialog's. Every opening starts a new import with a new Telegram session; starting one ends any other.
- When the platform refuses as the session starts, the dialog says why, with Close: "Importing from a Telegram account
  needs the Telement desktop app." (no helper) or "This build of Telement can't sign in to Telegram." (no credentials).
  A start that fails otherwise shows "Something went wrong with Telegram. Try again."
- The steps, each with Cancel at the end of its footer:
    - "Connecting to Telegram…" with a spinner while the helper starts.
    - The QR code, first, as soon as the helper is ready:
        - a 184px white tile (white in both themes, 12px padding, 12px corners) holding the code, drawn at 320px with
          no quiet zone and error correction level M, scaled without smoothing;
        - until Telegram gives the first token, a spinner labeled "Getting a QR code from Telegram"; the image's text is
          "QR code to sign in to Telegram";
        - beside the tile, numbered: "Open Telegram on your phone", "Go to Settings › Devices › Link Desktop Device",
          "Point your phone at this code";
        - a new code replaces the old one as each token expires; the step ends when Telegram reports the scan, or goes
          to the password step for an account that has one;
        - "Sign in with phone number" at the start of the footer.
    - Phone number:
        - the lead "Telegram sends a code to your Telegram app.";
        - a country code field, 88px wide, labeled "Country code", starting as the calling code of the country of
          the browser's language (`navigator.language`, in Desktop the system's language, not Telement's language
          setting), expanded to its likely region when it has none ("+49" for de-DE or de, "+1" for en), else "+";
        - the "Phone number" field, focused;
        - the two are joined and everything but digits and "+" is dropped before sending;
        - "Sign in with a QR code" at the start of the footer drops the old code and asks Telegram for a new one.
    - Code:
        - the lead says how Telegram sent it: "Telegram sent a code to your Telegram app." (app); "Telegram sent a code
          by SMS." (SMS, Firebase SMS, and Telegram's word and phrase SMS); "Telegram is calling you with the code."
          (call, flash call, missed call); "Telegram sent a code to your email." (email); else "Enter the code
          Telegram sent you." (Fragment and unknown ways);
        - one field, "Code", numeric, at most as long as Telegram says the code is (else 16), trimmed before sending;
        - "Change phone number" at the start of the footer goes back to the phone number;
        - there is no resend: Telegram's next way and its timeout reach the web app and aren't shown.
    - Password (two-step verification): the lead "Your account is protected with a password." and one password field,
      its placeholder "Password (hint: <hint>)" when the account has a hint, else "Password". There is no way back.
    - Signed in: "Reading your stickers and saved GIFs…" with a spinner, then the checklist (TL-TGM-008).
- Each sign-in step is one form: Enter in any field submits it as Next does. While Telegram checks it, Next shows a
  spinner and is marked disabled, and another submit is ignored.
- Known gap: Next is never disabled for an empty field. An empty code or password (or a phone number left empty with
  the country code cleared) is sent as an empty string, which Desktop's main process refuses (TL-TGM-010); the web app
  takes the refusal for a stopped helper, and the dialog shows "Something went wrong with Telegram. Try again." with
  Close, ending the import. A port should keep Next disabled while the step's field is empty.
- Under the fields of every sign-in step: the error, when there is one, then the privacy line "Telement signs in only to
  read your stickers and saved GIFs. The session stays in memory and ends when the import does."
- Errors, one line on the step they belong to, cleared by the next submit (the helper's code and Telegram's error names
  in brackets):
    - "That phone number isn't valid." (`invalidPhone`: `PHONE_NUMBER_INVALID`, `PHONE_NUMBER_UNOCCUPIED`)
    - "Telegram has banned this phone number." (`phoneBanned`: `PHONE_NUMBER_BANNED`)
    - "This phone number has no Telegram account." (`signUpRequired`: Telegram answers the code with sign-up required)
    - "That code isn't right." (`codeInvalid`: `PHONE_CODE_INVALID`, `PHONE_CODE_EMPTY`)
    - "That code expired. Change the phone number to get a new one." (`codeExpired`: `PHONE_CODE_EXPIRED`)
    - "That password isn't right." (`passwordInvalid`: `PASSWORD_HASH_INVALID`; the password can be tried again)
    - "Too many attempts. Try again later." (`tooManyAttempts`: `PHONE_NUMBER_FLOOD`, `PHONE_PASSWORD_FLOOD`)
    - "Too many attempts. Try again in N seconds.", or from 120 seconds "Try again in N minutes." rounded up
      (`floodWait`: `FLOOD_WAIT`, `FLOOD_PREMIUM_WAIT`, `SLOWMODE_WAIT`; sign-in steps never wait by themselves)
    - "Can't reach Telegram. Check your connection." (`network`)
    - "This build of Telement can't sign in to Telegram." (`notConfigured`: `API_ID_INVALID`, `API_ID_PUBLISHED_FLOOD`)
    - "Something went wrong with Telegram. Try again." (anything else). When the helper stops, the dialog shows this
      alone, with Close.
- Closing the dialog at any step, by Cancel, its ×, Escape or Done, ends the import and signs out (TL-TGM-010). The
  dialog owns the import, not its view: another dialog opened over it unmounts the view, and the view made again when
  that one closes picks the import up where it is, without starting another session.
- Accessibility: errors are alerts; "Connecting…", "Reading…", the progress line and the summary are status messages;
  the progress bar is a progressbar from 0 to 100 named by its line (TL-TGM-008); the country code, phone number, code
  and password fields have labels, the input mode `tel` (country code and phone number) or `numeric` (code), and the
  autocomplete hints `tel-country-code`, `tel-national`, `one-time-code` and `current-password`.
- Differs from upstream: Element has no Telegram sign-in.

**Data and interop:** None on Matrix: signing in writes nothing (the import's data is in TL-TGM-004, TL-TGM-008 and
TL-TGM-009). On Telegram's side (MTProto): `auth.sendCode` with every code setting off (no flash call, missed call, app
hash, Firebase or current number), `auth.signIn`, `account.getPassword` and the SRP password check, so the password
never goes to Telegram as text, and `auth.exportLoginToken` with `auth.importLoginToken` in the account's data center
and the `updateLoginToken` update. The QR code encodes `tg://login?token=<token as base64url without padding>`.
Strings: `telement|telegram_import|*` and the row's `telement|stickers|import_from_account` and
`telement|stickers|import_from_account_description` in shared components; only the dialog's title,
`telement|telegram_import|title`, in the web app.

**Settings:** None. The row depends on the build's `telegram_api_id` and `telegram_api_hash` (TL-TGM-010).

**Desktop reference:**

- Code: [TelegramImportDialog.tsx](../apps/web/src/telement/telegram-import/TelegramImportDialog.tsx)
  (`openTelegramImportDialog`), [TelegramImport.ts](../apps/web/src/telement/telegram-import/TelegramImport.ts),
  [TelegramImportState.ts](../apps/web/src/telement/telegram-import/TelegramImportState.ts),
  [TelegramImportViewModel.ts](../apps/web/src/viewmodels/telement/telegram-import/TelegramImportViewModel.ts)
  (`localeCallingCode`, `maskPhone`),
  [TelegramImportView.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.tsx)
  [TelegramImportView.module.css](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.module.css),
  [StickerPacksSettingsViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.ts)
  (`offerAccountImport`),
  [StickerPackListView.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.tsx)
  (`ImportRow`), [BasePlatform.ts](../apps/web/src/BasePlatform.ts) (`TelegramImportAvailability`),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx), the dialog's width in
  [\_common.pcss](../apps/web/res/css/_common.pcss).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Importing from a Telegram account"), decision log 2026-12-07.
- Unit tests: [TelegramImport.test.ts](../apps/web/src/telement/telegram-import/TelegramImport.test.ts) ("signs in with
  the phone number, the code and the password, showing each step's errors", "opens on a QR code that refreshes, and goes
  to the phone number", "shows an error on the QR code and on the choice, keeping them", "says why a platform can't
  import", "shows an error when the session can't start"),
  [TelegramImportDialog.test.ts](../apps/web/src/telement/telegram-import/TelegramImportDialog.test.ts) ("keeps one
  import for as long as the dialog is open and ends it, signing out, when the dialog closes"),
  [TelegramImportViewModel.test.ts](../apps/web/src/viewmodels/telement/telegram-import/TelegramImportViewModel.test.ts)
  ("switches to the phone number, starting with the locale's calling code, and sends it whole", "shows no QR code of the
  cancelled sign-in on going back to the QR code", "ends the session when it closes, but not when another dialog over it
  unmounts it"),
  [TelegramImportView.test.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.test.tsx)
  ("opens on a QR code on a white tile beside the three steps, with the phone number as a link", "asks for the code as
  Telegram sent it, and doesn't send twice while it is checked", "words Telegram's waits in seconds or minutes"),
  [StickerPacksSettingsViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.test.ts)
  ("offers Import from your Telegram account only where the desktop app can sign in to Telegram"),
  [StickerPackListView.test.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.test.tsx)
  ("puts the account's row under Create a pack, in its style, saying it signs in, and opens the dialog").
- Stories:
  [TelegramImportView.stories.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.stories.tsx)
  (`QrCode`, `QrCodeLoading`, `PhoneNumber`, `PhoneNumberInvalid`, `Code`, `CodeFloodWait`, `Password`, `Unsupported`).
- No Playwright spec: the import needs a real Telegram account.

**Mobile notes:**

- Element X has no Telegram integration, so there is nothing to reuse.
- A QR code needs a second device signed in to Telegram, and on a phone that device is usually the phone itself. Lead
  with the phone number, as Telegram's own phone apps sign in, and keep the QR code as the other way (a tablet whose
  code a phone scans). Whether Telegram's phone apps accept the `tg://login?token=…` link opened on the same device,
  which would spare the second device, is unconfirmed; test it before offering it.
- The code usually goes to the Telegram app on the same phone, so the user leaves Telement and comes back: the session
  must outlive a short stay in the background (TL-TGM-010). Telegram's apps submit a code once all its digits are
  typed; a port can do the same when Telegram gives the length, keeping Next otherwise. Use `.oneTimeCode` and
  `.telephoneNumber` content types on iOS, and the phone and one-time-code autofill hints on Android.
- Present the import as a full-screen modal: an iOS sheet with a navigation stack, an Android full-screen dialog or a
  destination of Settings. Swiping the sheet down and Android's back gesture close it, and must sign out as Cancel does.
- Start the country code from the system region (`Locale.current.region`, `Locale.getDefault().country`), as Desktop
  does from `navigator.language`, the system's language in Electron. Keep the QR tile white in dark themes.

**Priority:** P2 (packs and GIFs imported on Desktop already reach the phones through sync).

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-002 Telegram session in the media helper

**What:** Desktop runs the Telegram client inside its native helper, `telement-media telegram`, one session at a time,
driven by Desktop's main process over JSON lines. The web app never talks to Telegram itself.

**Behavior:**

- Starting: the main process makes a folder `telement-telegram-XXXXXX` in the system's temp folder, spawns the helper
  with the `telegram` argument and writes `start` with the app's API ID and hash, the folder, the app version
  (`app.getVersion()`, such as "1.12.37-1") and the language (the part of `app.getLocale()` before "-", else "en").
  Starting a session ends the one running.
- The client: grammers-client 0.12 (MIT or Apache-2.0) on a single-threaded tokio runtime, with grammers'
  `MemorySession`, so the session's keys live in memory only. It connects lazily: nothing goes to Telegram until the
  first call, which is the QR token. It tells Telegram the device model "Telement Desktop", the app version and the
  language code.
- `start` answers `ready`, or the error `notConfigured` when the API ID isn't positive, the hash is empty or the folder
  doesn't exist. A command before `start` gets `notStarted`; a second `start` gets `alreadyStarted`; a line that isn't
  a command gets `badCommand`.
- One command runs at a time, in the background, so that `cancel` and `logout` can stop it. Another command meanwhile
  gets `busy`, which the web app ignores. `thumbs` never waits: previews download beside any command (TL-TGM-003).
  `cancel` aborts the running command, deletes the files it was writing and answers `cancelled`.
- Data centers: when `auth.sendCode` is answered with error 303, the helper makes the named data center its home and
  sends the code again; when a QR token must move (`MigrateTo`), it imports the token in that data center and moves
  there.
- QR sign-in loop: export a token and send `qr {url, expires}`; wait until Telegram's `updateLoginToken` says it was
  scanned or the token expires (the wait kept within 1 to 60 seconds); export again, which gives a new token or the
  result. `AUTH_TOKEN_EXPIRED` asks for a new token; success sends `signedIn`; `SESSION_PASSWORD_NEEDED` fetches the
  password's settings and sends `passwordNeeded {hint}`.
- Flood waits: while listing and downloading, a wait Telegram asks for of up to 60 seconds is sat out, telling
  `waiting {seconds}`, up to 3 times for one call; a longer wait, or a fourth, ends the step with `floodWait` and its
  seconds. Sign-in calls don't wait: their flood waits go to the dialog (TL-TGM-001).
- Ending: on `logout`, when stdin closes (also when Desktop crashes, which closes the pipe), and on Ctrl-C or, on
  macOS and Linux, SIGTERM or SIGHUP, the helper aborts
  the command and the previews, deletes partial files, calls `auth.logOut` with a 10-second limit when signed in,
  sends `loggedOut` and exits. Desktop ends a session by writing `logout`, closing stdin and waiting for the exit; it
  stops the helper 12 seconds after asking, then deletes the folder. As the app quits, also before an update installs,
  it doesn't wait: it writes `logout`, closes stdin and deletes the folder at once, and the helper logs out by itself.
- A helper that stops by itself, or can't start, reaches the web app as `exited {code, signal}`, and the dialog shows
  "Something went wrong with Telegram. Try again."
- Between the web app and Desktop: the platform's `startTelegramImport` gives the one import that listens a connection
  with `send(command)`, `takeFile(kind, id)` and `end()`; IPC calls `telegramAvailability`, `telegramStart`,
  `telegramCommand`, `telegramTakeFile` and `telegramEnd`, and the event channel `telegramEvent`.

**Data and interop:** JSON lines over the helper's stdin and stdout. Telegram's 64-bit IDs travel as strings. A sign-in
by phone number:

```text
{"cmd":"start","apiId":12345,"apiHash":"0123456789abcdef0123456789abcdef","dir":"/tmp/telement-telegram-Ab12Cd","appVersion":"1.12.37-1","langCode":"de"}
{"event":"ready"}
{"cmd":"phone","phone":"+4915112344417"}
{"event":"codeSent","via":"app","length":5,"nextVia":"sms"}
{"cmd":"code","code":"12345"}
{"event":"passwordNeeded","hint":"cat"}
{"cmd":"password","password":"…"}
{"event":"signedIn","phone":"4915112344417"}
{"cmd":"logout"}
{"event":"loggedOut"}
```

- Commands (`cmd`): `start {apiId, apiHash, dir, appVersion, langCode}`, `phone {phone}`, `code {code}`,
  `password {password}`, `qr`, `library`, `thumbs {ids}`, `download {ids}`, `cancel`, `logout`. Only Desktop sends
  `start` and `logout`; what the web app may send is in TL-TGM-010.
- Events (`event`): `ready`; `codeSent {via, length?, nextVia?, timeout?}`, `via` one of `app`, `sms`, `call`,
  `flashCall`, `missedCall`, `email`, `fragment`, `other`; `passwordNeeded {hint?}`; `qr {url, expires}`, `expires` a
  Unix time in seconds; `signedIn {phone?}`, digits only; `library`, `set`, `libraryDone`, `thumb`, `progress`, `file`,
  `fileFailed`, `downloaded` (TL-TGM-003); `waiting {seconds}`; `cancelled`; `loggedOut`;
  `error {code, seconds?, detail?}`; and from Desktop, `exited {code, signal}`.
- Error codes: `invalidPhone`, `phoneBanned`, `codeInvalid`, `codeExpired`, `passwordInvalid`, `signUpRequired`,
  `tooManyAttempts`, `floodWait` (with `seconds`), `notConfigured`, `notSignedIn` (`AUTH_KEY_UNREGISTERED`,
  `SESSION_REVOKED`, `SESSION_EXPIRED`, `USER_DEACTIVATED`), `fileExpired` (`FILE_REFERENCE_EXPIRED`,
  `FILE_REFERENCE_INVALID`), `qrExpired` (`AUTH_TOKEN_EXPIRED`), `network` (connection, transport and authentication
  failures), `unknown` (with `detail`, Telegram's error name), `badCommand`, `notStarted`, `alreadyStarted`, `busy`.
- MTProto methods the helper calls: `auth.sendCode`, `auth.signIn`, `account.getPassword`, `auth.checkPassword` (SRP),
  `auth.exportLoginToken`, `auth.importLoginToken`, `messages.getSavedGifs`, `messages.getAllStickers`,
  `messages.getFavedStickers`, `messages.getStickerSet`, `messages.getEmojiStickers`, file downloads (grammers'
  `iter_download`, `upload.getFile`), `auth.logOut`. Besides these, grammers itself sends what any client sends to
  connect: `initConnection` with the device model, app version and language, and copying the login to another data
  center (`auth.exportAuthorization`, `auth.importAuthorization`) before a download there. No chats, contacts or
  messages are read.
- Constants: `LOG_OUT_TIMEOUT` 10 s, `MAX_FLOOD_WAIT_SECONDS` 60, `FLOOD_RETRIES` 3, Desktop's `END_TIMEOUT_MS` 12,000.

**Settings:** None (credentials in TL-TGM-010).

**Desktop reference:**

- Code: [mod.rs](../apps/desktop/native/telement-media/src/telegram/mod.rs) (`run`, `serve`, `stop_signal`),
  [protocol.rs](../apps/desktop/native/telement-media/src/telegram/protocol.rs),
  [api.rs](../apps/desktop/native/telement-media/src/telegram/api.rs) (`TelegramApi`, `ApiError::from_rpc`),
  [session.rs](../apps/desktop/native/telement-media/src/telegram/session.rs) (`Session`, `patiently`, `qr`,
  `log_out`), [grammers_api.rs](../apps/desktop/native/telement-media/src/telegram/grammers_api.rs),
  [telegramSession.ts](../apps/desktop/src/telement/telegramSession.ts) (`TelegramSession`, `TelegramBridge`),
  [ipc.ts](../apps/desktop/src/ipc.ts), [preload.cts](../apps/desktop/src/preload.cts) (the `telegramEvent`
  channel), [electron-main.ts](../apps/desktop/src/electron-main.ts) (`beforeQuit`),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`startTelegramImport`).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Importing from a Telegram account": privacy, trust, grammers),
  [Media helper](../TELEMENT.md#media-helper), decision log 2026-12-07.
- Rust tests, run with `cargo test` in `apps/desktop/native/telement-media` against a fake Telegram, in session.rs:
  `signs_in_with_a_code_and_tells_how_it_was_sent`, `asks_for_the_password_when_the_account_has_one`,
  `shows_a_new_qr_code_until_it_is_scanned`, `stops_on_a_flood_wait_too_long_to_sit_out_with_its_seconds`,
  `sits_out_a_short_flood_wait_and_goes_on`, `logs_out_only_a_signed_in_account`,
  `refuses_a_second_command_while_one_runs_and_cancels_it`; in protocol.rs `reads_commands_with_camel_case_fields`,
  `writes_events_with_camel_case_fields`; in grammers_api.rs the ignored `gets_a_qr_token_with_the_app_credentials`,
  which needs `TELEMENT_TELEGRAM_API_ID`, `TELEMENT_TELEGRAM_API_HASH` and the network.
- Unit tests: [telegramSession.test.ts](../apps/desktop/src/telement/telegramSession.test.ts) ("starts the helper with
  the credentials and a folder of its own", "logs out and deletes its folder when it ends, without telling the web app
  the helper exited", "deletes its folder at once when the app quits, and the helper still logs out", "tells the web app
  when the helper stops by itself", "runs one session at a time through the bridge, refusing commands the web app
  mayn't send"), [ElectronPlatform.test.ts](../apps/web/src/vector/platform/ElectronPlatform.test.ts) ("hands the
  desktop app's Telegram events to the import until it ends", "hands no Telegram events over when the desktop app
  can't import"), [TelegramImport.test.ts](../apps/web/src/telement/telegram-import/TelegramImport.test.ts) ("logs out
  once when it ends, ignoring the helper after", "tells a session that stopped by itself").

**Mobile notes:**

- No helper process and no JSON lines: run the client in the app's process, behind an interface like `TelegramApi`, so
  that the session's rules can be tested against a fake Telegram as Desktop's are.
- Two ways to get a client:
    - the same Rust code (grammers and `session.rs`) through UniFFI, the way Element X already ships matrix-rust-sdk:
      the same memory-only session, flood-wait rules and tests on all three platforms;
    - TDLib, Telegram's own library: it keeps its session in a database folder by design, and a mode that keeps it in
      memory only is unconfirmed, so a TDLib port would have to delete that folder whenever it logs out.
- Name the device "Telement Android" or "Telement iOS" so that the user can tell the login apart in Telegram's Devices
  list, and take the language code from the system locale.
- Phones suspend and kill apps in the background. Keep the session while the app is suspended (the user leaves to read
  the code), and log out when the import ends or the screen closes. On iOS, ask for background time
  (`beginBackgroundTask`) when the app leaves the foreground during an import, so that a logout can still go out; on
  Android, run the import in a foreground service so that the process isn't killed halfway.

**Priority:** P2 for the session's rules, with TL-TGM-001. The helper process, its JSON lines and the IPC are
Desktop-only.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-003 Telegram library listing and downloads

**What:** Once signed in, the session lists what the account has to import (saved GIFs, favorite stickers, installed
sticker sets and custom emoji sets), downloads small previews for the checklist, and downloads the files chosen.

**Behavior:**

- Listing (`library`), in this order: saved GIFs (`messages.getSavedGifs`), installed sticker sets
  (`messages.getAllStickers`), favorite stickers, newest first (`messages.getFavedStickers`; when this fails for any
  reason but a flood wait, the favorites are empty and the rest goes on), and installed custom emoji sets
  (`messages.getEmojiStickers`; a failure means none). Each call asks with hash 0, so Telegram always sends the whole
  list.
- The `library` event comes at once with the GIFs and favorites, each with its file's details, and the sets as
  summaries without stickers. Then each set's contents (`messages.getStickerSet`), three asked at once, each sent as a
  `set` event as it arrives, with its stickers, kind and cover. A set that fails, for any reason but a flood wait, stays
  without stickers: the checklist shows Telegram's count for it, and ticking it imports nothing and counts it as failed
  (TL-TGM-008). `libraryDone` ends the listing; the checklist's Import button waits for it.
- A flood wait too long to sit out while listing ends the listing with `floodWait`: before the `library` event the
  dialog shows only the wait's line with Close; after it, the line shows under the checklist and Import stays disabled
  with its spinner, as `libraryDone` never comes, so the user can only close.
- A file's details: Telegram's document ID, mimetype, size, width and height (from the image size or video attribute),
  duration (video), emoji (stickers), and `hasThumb`, true when the document has a Telegram preview or is at most 1 MB
  (so that the document itself can stand in, see below).
- A sticker's emoji are those Telegram lists for it in its set's emoji packs (or the favorites'), in their order, else
  the one on the sticker itself. The web app keeps emoji alone, without repeats, at most 20, in fully qualified form
  (TL-DAT-006).
- A set's kind is `animated` when all its stickers are `application/x-tgsticker`, `video` when all are `video/webm`,
  `static` when none is either (normally `image/webp`; also a set without stickers), else `mixed`; its cover is its
  first sticker. Sets also carry `masks`, which nothing uses.
- Custom emoji sets are listed for a later feature and never shown or imported.
- Previews (`thumbs` with IDs), which the checklist asks for: the first saved GIF's and the newest favorite's when they
  have one, and each set's cover once the set is known.
    - Up to 4 download at once, beside any command; each ID is downloaded once per session.
    - Which preview: the smallest of Telegram's preview sizes at least 96px on its longer side, else the largest of
      them; for a document with none, the cached preview's bytes, else its stripped preview rebuilt into a JPEG with
      Telegram's shared header; when the preview fails or there is none and the document is at most 1 MB, the document
      itself. A preview's download sits out short flood waits as the listing does.
    - The type is read from the file's first bytes (JPEG, PNG, GIF, WebP, MP4, WebM, or gzip for TGS) and sent as
      `thumb {id, mimetype}`.
    - In the web app, a video preview (a saved GIF's MP4 sent whole) shows its first frame: the browser loads it muted,
      seeks to its start, waits until that frame is drawn and draws it at most 96px on its longer side as WebP
      (quality 0.9), giving up after 5 seconds. An image shows as it is; a TGS shows nothing.
- Downloads (`download` with IDs), of documents known from the listing (an unknown ID gets `fileFailed` with
  `unknown`):
    - each data center's first file goes alone, as it may need the session's authorization copied there; the rest go
      five at a time;
    - each file is written to `<id>.<ext>` in the session's folder (`mp4`, `gif`, `webp`, `png`, `jpg`, `webm`, `tgs`,
      else `bin`) and sent as `file {id, mimetype, size}`;
    - progress `{done, total, bytes, totalBytes}` goes at the start, every 256 KB, after each file but the last, and at
      the end; a file counts its whole size once done or failed, and a retried file counts once;
    - an expired file reference: the file's source (the saved GIFs, the favorites or its set) is listed again for a new
      one, and the file is tried once more;
    - any other failure but a long flood wait sends `fileFailed {id, error}` and the rest go on; a flood wait too long
      to sit out stops the download with its error;
    - `downloaded` ends it.
- Handing over: Desktop drops a `file` or `thumb` event whose path isn't inside the session's folder, keeps the path,
  and passes the event on without it. The web app takes each file or preview once, by ID, and Desktop deletes it as it
  reads it. Downloads aren't synced to disk, as they are read right away. `cancel` deletes the command's partial files;
  previews being downloaded go on.

**Data and interop:** None on Matrix. A `library` event and a `set` event:

```json
{
    "event": "library",
    "gifs": [
        {
            "id": "5440583725812613133",
            "mimetype": "video/mp4",
            "size": 402113,
            "width": 320,
            "height": 240,
            "duration": 2.4,
            "hasThumb": true
        }
    ],
    "favorites": [
        {
            "id": "5368324170671202286",
            "mimetype": "image/webp",
            "size": 30212,
            "width": 512,
            "height": 512,
            "emoji": ["🐸"],
            "hasThumb": true
        }
    ],
    "stickerSets": [
        { "id": "773947703670341676", "title": "Trail days", "shortName": "TrailDays", "count": 130, "masks": false }
    ],
    "emojiSets": []
}
```

```json
{
    "event": "set",
    "set": {
        "id": "773947703670341676",
        "title": "Trail days",
        "shortName": "TrailDays",
        "count": 130,
        "masks": false,
        "kind": "animated",
        "cover": "5368324170671202001",
        "stickers": [
            {
                "id": "5368324170671202001",
                "mimetype": "application/x-tgsticker",
                "size": 21877,
                "width": 512,
                "height": 512,
                "emoji": ["🥾"],
                "hasThumb": true
            }
        ]
    }
}
```

Constants: `DOWNLOADS_AT_ONCE` 5, `SETS_AT_ONCE` 3, `PREVIEWS_AT_ONCE` 4, `PROGRESS_STEP_BYTES` 256 KB,
`MIN_PREVIEW_SIDE` 96, `MAX_WHOLE_PREVIEW_BYTES` 1 MB; the web app's `STILL_SIDE` 96 and `STILL_TIMEOUT_MS` 5,000.

**Settings:** None.

**Desktop reference:**

- Code: [session.rs](../apps/desktop/native/telement-media/src/telegram/session.rs) (`library`, `preview`, `download`,
  `download_one`, `refreshed`, `sniff`),
  [grammers_api.rs](../apps/desktop/native/telement-media/src/telegram/grammers_api.rs)
  (`preview_of`, `emoji_by_document`), [protocol.rs](../apps/desktop/native/telement-media/src/telegram/protocol.rs)
  (`FileInfo`, `SetInfo`, `set_kind`), [api.rs](../apps/desktop/native/telement-media/src/telegram/api.rs),
  [stripped.rs](../apps/desktop/native/telement-media/src/telegram/stripped.rs),
  [telegramSession.ts](../apps/desktop/src/telement/telegramSession.ts) (`take`, `inDir`),
  [TelegramImport.ts](../apps/web/src/telement/telegram-import/TelegramImport.ts) (`onThumb`, `onSet`),
  [videoStill.ts](../apps/web/src/telement/telegram-import/videoStill.ts).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Importing from a Telegram account"), decision log 2026-12-07.
- Rust tests in session.rs: `lists_the_library_only_once_signed_in`,
  `downloads_files_with_progress_and_retries_an_expired_reference`,
  `downloads_a_favorite_of_no_installed_set_and_retries_its_expired_reference`,
  `lists_the_rest_when_the_favorites_fail`, `downloads_previews_and_tells_their_type`,
  `counts_a_file_retried_after_a_flood_wait_once`, `downloads_several_files_at_once`,
  `downloads_previews_beside_a_running_command`, `keeps_the_previews_files_when_the_command_is_cancelled`,
  `shows_an_inline_preview_or_a_small_file_without_one`, `takes_a_small_file_when_its_preview_fails`; in stripped.rs
  `puts_the_size_into_the_shared_header`; in protocol.rs `tells_a_set_by_its_stickers`.
- Unit tests: [telegramSession.test.ts](../apps/desktop/src/telement/telegramSession.test.ts) ("hands downloaded files
  over once, without their paths, and drops files outside its folder"),
  [TelegramImport.test.ts](../apps/web/src/telement/telegram-import/TelegramImport.test.ts) ("lists the library, fills
  in each set's stickers and gets previews", "shows a video's first frame for a preview that came as the file itself,
  and nothing for an animation"); browser test
  [videoStill.test.browser.ts](../apps/web/src/telement/telegram-import/videoStill.test.browser.ts).

**Mobile notes:**

- The same listing through the in-process client (TL-TGM-002). Keep downloads in memory or in the app's private cache
  (`FileManager`'s caches folder, Android's `cacheDir`), delete each once it is used and everything when the import
  ends.
- First frames of MP4 previews: `AVAssetImageGenerator` on iOS, `MediaMetadataRetriever.getFrameAtTime(0)` on Android.
  A port with a Lottie renderer (TL-STK-014) may draw TGS covers, where Desktop shows nothing.
- Telegram's apps list the same sets in Settings › Stickers and Emoji; the import shows them in Telegram's order.

**Priority:** P2, with TL-TGM-001. The file hand-over between processes is Desktop-only.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-004 GIFs made from Telegram's MP4s

**What:** Telegram keeps saved GIFs as silent H.264 MP4s, while the user's GIFs in Telement are `image/gif`
(TL-STK-020), so the import makes a GIF of each one before uploading it.

**Behavior:**

- A saved GIF that is already `image/gif` (some old ones) is re-encoded by the helper's `gif` command (gifski,
  TL-MED-012) and the smaller of the two is kept. When the original is kept and Telegram gave no width or height, the
  GIF fails.
- An MP4:
    - The web app reads it itself: a flat MP4 whose `moov` lists every sample, H.264 only (`avc1` or `avc3`), at most
      20,000 samples, every box and table checked against the file's bounds.
    - It checks that the browser's decoder (WebCodecs `VideoDecoder`) supports the stream, fits the size within 480px
      on the longer side keeping its shape (never larger), and refuses a video whose frames would be more than
      160 × 1024 × 1024 decoded pixels together, about 40 seconds of 480 × 270 at 30 frames a second. This counts
      every sample of the file at the scaled size, before frames above 30 a second are dropped.
    - Frames are decoded as they are taken, at most 8 waiting in the queue and 8 in the decoder. At most 30 a second
      are kept: a frame less than 1/30 s minus 0.5 ms after the last one kept is dropped. Each kept frame shows until
      the next kept one, the last until the video ends (0.1 s when the video doesn't say).
    - The frames go to Desktop in parts of about 16 MB, each part whole records: the frame's duration in seconds as a
      little-endian f64, then its straight-alpha RGBA pixels, row by row.
    - Desktop writes them to one raw frames file in a temp folder (`telement-frames-*`): width and height must be whole
      numbers from 1 to 4096, records must be whole, and all together at most 640 MB. A session not fed for 120 seconds
      is dropped. Finishing runs `telement-media frames <input> <output>` with a 180-second limit and returns the GIF;
      the folder goes whatever happens.
    - The helper encodes the GIF with gifski (quality 80, lossy 60 through gifsicle, motion 60), looping forever.
- Upload: unencrypted, as account data can't hold encrypted media; type `image/gif`, no file name. The entry in the
  user's GIFs: the URL, body "GIF", `info` with `mimetype`, `w`, `h` and `size` (no thumbnail or animated flags), and
  `source` "telegram:" with the document's ID.
- One GIF at a time, in Telegram's order. GIFs whose source is already among the user's GIFs (the whole stored list,
  not only the 200 shown) are left out before downloading and again before their file is taken; a GIF that fails
  anywhere is counted as failed and left out. The new ones go first among the user's GIFs in one write, as a list
  write (TL-DAT-011), each replacing any copy the user had of the same GIF (the same URL, or the same type, size, width
  and height, as TL-STK-020 matches copies); past 200 the oldest drop off, as for any GIF added (TL-STK-020). A failed
  write stops the import with an error (TL-TGM-008).
- The checklist's GIF thumbnail is the first GIF's preview (TL-TGM-003).
- The bot route for GIFs (forwarded GIFs returned as a zip) was dropped before shipping.

**Data and interop:** A saved GIF entry in `dev.hloth.telement.saved_gifs` (TL-STK-020):

```json
{
    "url": "mxc://example.org/AbCdEfGhIjKl",
    "body": "GIF",
    "info": { "mimetype": "image/gif", "w": 480, "h": 270, "size": 402113 },
    "source": "telegram:5440583725812613133"
}
```

- Raw frames file: the magic `TMF1`, the width and height as little-endian u32, then per frame its duration in seconds
  as a little-endian f64 and width × height × 4 straight-alpha RGBA bytes, row by row. The helper reads the last
  frame's duration first.
- IPC: `beginGifFrames(width, height)` returns a session ID ("frames-N") or null without a helper;
  `appendGifFrames(id, records)` returns false, dropping the session, for records that aren't whole or too many bytes;
  `finishGifFrames(id)` returns `{data, mimetype, width, height}` or null; `cancelGifFrames(id)`.
- Constants: `GIF_MAX_SIDE` 480, `GIF_MAX_FPS` 30, `GIF_MAX_PIXELS` 160 × 1024 × 1024, `MAX_SAMPLES` 20,000,
  `QUEUE_LENGTH` 8, `FRAME_PART_BYTES` 16 MiB, `MAX_FRAMES_BYTES` 640 MiB, `MAX_FRAME_SIDE` 4096, `FRAMES_IDLE_MS`
  120,000, `FRAMES_TIMEOUT_MS` 180,000.
- Other clients see an ordinary `image/gif` when the GIF is sent (TL-STK-019); the entry itself is Telement's alone.

**Settings:** None.

**Desktop reference:**

- Code: [importGifs.ts](../apps/web/src/telement/gifs/importGifs.ts) (`importTelegramGifs`, `makeGif`),
  [decodeMp4Frames.ts](../apps/web/src/telement/gifs/decodeMp4Frames.ts),
  [mp4Samples.ts](../apps/web/src/telement/gifs/mp4Samples.ts),
  [gifFrameRecords.ts](../apps/web/src/telement/media/gifFrameRecords.ts),
  [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx) (`makeGifFromFrames`),
  [mediaHelper.ts](../apps/desktop/src/telement/mediaHelper.ts) (`FrameSessions`),
  [frames.rs](../apps/desktop/native/telement-media/src/frames.rs),
  [main.rs](../apps/desktop/native/telement-media/src/main.rs) (`frames`),
  [animation.rs](../apps/desktop/native/telement-media/src/animation.rs) (`GifOptions`),
  [savedGifs.ts](../apps/web/src/telement/gifs/savedGifs.ts) (`addSavedGifs`, `savedGifSources`).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Importing from a Telegram account", "Saved GIFs"),
  [Media helper](../TELEMENT.md#media-helper), decision log 2026-12-07; commits 09ca64ddaf, 5dd7e0cbba and 2f39e6b6d9.
- Unit tests: [importGifs.test.ts](../apps/web/src/telement/gifs/importGifs.test.ts) ("makes GIFs of the MP4s, keeps a
  GIF that doesn't get smaller, and adds them first in one write", "skips GIFs imported before without taking their
  files, and counts the ones that fail"), [mp4Samples.test.ts](../apps/web/src/telement/gifs/mp4Samples.test.ts),
  [gifFrameRecords.test.ts](../apps/web/src/telement/media/gifFrameRecords.test.ts),
  [mediaHelper.test.ts](../apps/desktop/src/telement/mediaHelper.test.ts) ("writes frames sent in parts to one raw
  frames file for the helper, and cleans up", "drops a session the web app stops feeding, two minutes after the last
  frames came"), [ElectronPlatform.test.ts](../apps/web/src/vector/platform/ElectronPlatform.test.ts) ("makes a GIF in
  the desktop app's media helper, sending it the frames").
- Browser test: [decodeMp4Frames.test.browser.ts](../apps/web/src/telement/gifs/decodeMp4Frames.test.browser.ts)
  ("drops frames above 30 a second, each kept frame showing until the next kept one", "refuses a video too long for a
  GIF"), with the fixture [telegram-gif.mp4](../apps/web/test/unit-tests/gifs/telegram-gif.mp4).
- Rust tests in frames.rs: `reads_frames_and_the_last_duration_first`, `encodes_frames_as_a_gif_with_their_durations`,
  `refuses_a_cut_short_file`.

**Mobile notes:**

- Decode in-process: `MediaExtractor` and `MediaCodec` on Android, `AVAssetReader` with a 32BGRA track output on iOS.
  Keep the 480px, 30-frames-a-second and total-pixel limits, which bound memory as much as file size; no IPC, parts or
  temp file are needed.
- Encode with gifski through the same Rust crate as Desktop for the same output. iOS's ImageIO writes GIFs without
  gifski's palettes, and Android has no GIF encoder. gifski is AGPL-3.0-or-later and its libimagequant GPL-3.0-or-later
  (TELEMENT.md "Media helper"); check those terms against App Store distribution before shipping them on iOS.
- Telegram's own apps keep and send GIFs as looping silent MP4s; Telement makes GIFs because Matrix clients show
  `image/gif` animated inline.

**Priority:** P2, with TL-TGM-001. The frames IPC and raw frames file are Desktop-only.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-005 Sticker zip import from @stickerszipbot

**What:** In every build, the browser included, the user can import a Telegram sticker set from the zip that
@stickerszipbot sends them in Telegram, review it in the pack editor and save it as their own pack.

**Behavior:**

- The only entry is the Settings › Stickers row "Import a zip from @stickerszipbot" (accent label, download icon), over
  "Send a sticker to @stickerszipbot in Telegram, then import the zip it sends you.", whose bot name links to
  https://t.me/stickerszipbot as an external link. The label is the button; the whole row but the link picks a file
  (`.zip`, `application/zip`). The Stickers tab's "+" still opens the editor at once, without an import menu.
- The bot, the maintainer's telegram-stickers-zip, sends Telegram's original files, named by a counter and stored with
  their sizes and CRC-32 in the local headers (no data descriptors), plus `manifest.json`. It leaves out stickers over
  Telegram's size limits, so a zip can hold fewer stickers than the set, and never converts media: Telement does.
- The whole zip is checked before anything is extracted (read with fflate rather than jszip, which merges entries of
  the same name and hides the sizes and compression the checks need):
    - the file at most 64 MB; at most 256 entries; each entry at most 1 MB both compressed and extracted; all entries
      together at most 64 MB extracted;
    - only the bot's names: `manifest.json`, a three-digit counter with `.webp`, `.tgs` or `.webm`, and `icon` with one
      of those; each name once, so folders, `../` paths and repeats refuse the zip;
    - only stored or deflated entries, and a stored entry's two sizes must agree.
- Files the manifest doesn't name are never extracted, as a later bot may add some.
- The manifest must be a UTF-8 JSON object with `format` "telegram-stickers-zip", `version` 1 (checked before anything
  else a later version may change), `source` "telegram", a `name` matching `^[A-Za-z][A-Za-z0-9_]{0,63}$`, a string
  `title` and a `stickers` array of at most 256. Fields it doesn't know are ignored.
- A sticker is read when its `file` is a counter name whose extension matches its `kind` (`still` .webp, `animated`
  .tgs, `video` .webm), it has an `emoji` array and positive whole `width` and `height`, the zip has the file, and no
  other sticker names it. Once extracted, its size must match and its first bytes must be its kind's (WebP
  `RIFF`…`WEBP`, TGS gzip `1F 8B`, WebM EBML `1A 45 DF A3`). Other stickers are left out and counted. Emoji are kept
  alone, without repeats, at most 20, qualified (TL-DAT-006).
- The icon is the entry the manifest's `icon` names, only when that is `icon.webp`, `icon.tgs` or `icon.webm` and in
  the zip, checked the same way (size and first bytes) by its extension. An icon that fails is dropped without a word;
  without one, the pack shows its first sticker.
- In the title, control characters and direction overrides (U+202A to U+202E, U+2066 to U+2069) become spaces, runs of
  white space become one space, the ends are trimmed, and it is cut to 64 code points; an empty title becomes the set's
  short name. The account import cleans its sets' titles the same way (TL-TGM-008).
- A zip that can't be imported is refused in a toast, and nothing is imported:
    - "This file isn't a zip, or it's damaged."
    - "This zip isn't a sticker set from @stickerszipbot." (no manifest, another format or another source)
    - "This sticker zip is damaged and can't be imported." (a manifest that isn't valid, an odd or repeated entry, an
      unknown compression)
    - "This zip needs a newer version of Telement." (another version)
    - "This zip is too large to be a sticker set."
    - "None of this set's stickers can be read."
    - "Couldn't import the stickers" (anything else)
- A set imported before first asks "Update <name>?" (TL-TGM-006).
- Review: the pack editor (TL-STK-011) opens at once on the set, titled "Import a pack", with the set's title as the
  name, its icon and its stickers with their emoji, and without Delete pack. Each tile shows its own upload ring, three
  uploading at a time. When stickers were left out, the first pack notes "N stickers couldn't be read and were left
  out." A sticker whose conversion or upload fails shows as a failed tile, which Done leaves out; stickers without emoji
  keep Done disabled, as in the editor. Done saves the pack in the user's pack room (TL-STK-004), enabled, with the
  toast "<name> has been added to your stickers." (the name as the user left it in the editor).
- Files: still stickers are kept or re-encoded as WebP, animated TGS ones converted to WebM, video ones checked
  (TL-STK-012 to TL-STK-014). Imports never scale a sticker up, so a custom emoji set's 100px images stay 100px; chats
  still show them in the 208px box.
- Mask sets come in as regular stickers, and custom emoji sets as a sticker pack, as Telement has no custom emoji.
- Splitting: a set over 120 stickers, or over 60,000 bytes of pack content as estimated before any upload (32-character
  media IDs, seven-digit sizes), is split in order into "Title (1)", "Title (2)" and so on. The first part has the icon
  and the note; each part opens in its own editor once the one before is saved, and closing one without saving stops
  the import there.
- Every pack records where it came from (TL-TGM-006).
- Differs from upstream: Element has no sticker import.

**Data and interop:** The manifest, as the parser reads it (format spec `FORMAT.md` in the bot's repository,
https://git.hloth.dev/telement/telegram-stickers-zip):

```json
{
    "format": "telegram-stickers-zip",
    "version": 1,
    "source": "telegram",
    "name": "TrailDays",
    "title": "Trail days",
    "icon": "icon.webp",
    "stickers": [
        { "file": "001.webp", "kind": "still", "emoji": ["🥾"], "width": 512, "height": 512 },
        { "file": "002.tgs", "kind": "animated", "emoji": ["⛰️", "🏕️"], "width": 512, "height": 512 },
        { "file": "003.webm", "kind": "video", "emoji": ["🔥"], "width": 512, "height": 288 }
    ]
}
```

Constants: `STICKER_ZIP_BOT` "stickerszipbot", `MAX_STICKER_ZIP_BYTES` 64 MiB, `MAX_STICKER_ZIP_ENTRIES` 256,
`MAX_STICKER_ZIP_ENTRY_BYTES` 1 MiB, total extracted 64 MiB, title 64 characters, `MAX_STICKERS_PER_PACK` 120,
`MAX_PACK_CONTENT_BYTES` 60,000, `IMPORT_UPLOADS_AT_ONCE` 3. The saved pack is an ordinary image pack, a state event
under both `m.room.image_pack` and `im.ponies.room_emotes` (TL-DAT-001), which other clients read; its provenance
field is TL-DAT-003. Strings `telement|stickers|import_*`.

**Settings:** None.

**Desktop reference:**

- Code: [importStickerZip.tsx](../apps/web/src/telement/stickers/importStickerZip.tsx) (`STICKER_ZIP_BOT`,
  `importStickerZip`, `importStickerSet`), [parseStickerZip.ts](../apps/web/src/telement/stickers/parseStickerZip.ts),
  [importStickerPack.ts](../apps/web/src/telement/stickers/importStickerPack.ts) (`planStickerPackImport`),
  [openPackEditor.ts](../apps/web/src/telement/stickers/openPackEditor.ts) (`openImportEditor`),
  [StickerPackEditorViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackEditorViewModel.ts),
  [StickerPackListView.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.tsx)
  (`BotImportRow`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Telegram import", picks import 1 b to 6 a; animated
  and video stickers since 2026-12-02), decision log 2026-12-01.
- Unit tests: [parseStickerZip.test.ts](../apps/web/src/telement/stickers/parseStickerZip.test.ts) ("reads a zip the bot
  made: the set, its icon and its still, animated and video stickers", "reads the manifest of the bot's golden test byte
  for byte, a custom emoji set without an icon", and the "refuses" cases),
  [importStickerZip.test.ts](../apps/web/src/telement/stickers/importStickerZip.test.ts) ("opens the editor on the set
  at once, to review before saving", "reviews a set split in two one pack at a time, the second once the first is
  saved", "stops at a part of a split set closed without saving", "refuses in a toast, saying why,"),
  [importStickerPack.test.ts](../apps/web/src/telement/stickers/importStickerPack.test.ts) ("splits a set of more than
  120 stickers in order, Title (1) first with the icon and what was left out", "splits by the room the stickers will
  take once uploaded too, so that each pack can be saved"),
  [StickerPackListView.test.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.test.tsx)
  ("picks a zip from anywhere on the bot's row but the bot's link, and imports it"),
  [StickerPacksSettingsViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.test.ts)
  ("offers to import a pack from the zip the Telegram bot sends, and imports the zip picked").
- Browser test: [importStickerPack.test.browser.ts](../apps/web/src/telement/stickers/importStickerPack.test.browser.ts)
  ("imports a zip the bot made: still and video stickers as they are, animated ones converted"), with the fixture
  [Telement_fixture.zip](../apps/web/test/unit-tests/stickers/Telement_fixture.zip), made by the bot's own code.
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts), "imports the Telegram bot's zip
  from Settings, reviews it in the editor, and sends its video sticker".
- Stories:
  [StickerPackEditorView.stories.tsx](../packages/shared-components/src/telement/stickers/StickerPackEditorView/StickerPackEditorView.stories.tsx)
  (`Imported`).

**Mobile notes:**

- The zip arrives in the Telegram app on the same phone, so accept it from there: on iOS declare zip documents
  (`public.zip-archive`) so that Telegram's share sheet offers Telement, plus `UIDocumentPickerViewController`; on
  Android an intent filter for `ACTION_VIEW` and `ACTION_SEND` of `application/zip`, plus `ACTION_OPEN_DOCUMENT`. Keep
  the Settings row as the in-app entry.
- Use a zip reader that shows every entry's name, compression method and both sizes before extracting
  (`java.util.zip.ZipFile` on Android, a Swift zip library on iOS), keep every check above, and compare each extracted
  length with its declared size.
- Element X has no pack creation or editing (Element X iOS only lists and sends from a room's packs), so the editor
  (TL-STK-011) comes first. Without TGS conversion (TL-STK-014), animated stickers become failed tiles that Done leaves
  out.
- On a phone, the bot's link opens the Telegram app directly.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-006 Imported pack provenance and re-import Update

**What:** Every pack made from a Telegram set records the set and the import that made it, so that importing the set
again can update the old packs in place instead of adding duplicates, and delete only parts that import no longer
needs.

**Behavior:**

- The record, in the pack's `pack` part: the source "telegram", the set's short name, the import's ID (16 random bytes
  as unpadded base64url, the same on every part of one import), the pack's part (from 1) and the number of parts. Both
  the zip import and the account import (TL-TGM-008) write it.
- Earlier imports of a set are found among the user's own packs (those in image pack rooms they created and are in,
  TL-STK-004) whose record names "telegram" and the same short name, both lowercased before comparing, as Telegram
  ignores case in short names.
  They are grouped by import ID, each pack without an ID a group of its own, parts in order (by part number, else by
  name, numerically). The group written last comes first, by the newest `origin_server_ts` of its packs' state events,
  so an edit in the editor counts as a write.
- The account checklist marks a set "Imported" when any such pack exists, whichever route made it; the account import
  never updates a set (TL-TGM-008).
- Importing a set's zip again asks "Update <name>?": the pack's own name when the latest import is one pack, else the
  set's title. The text: "You imported this pack from Telegram before. Update replaces its stickers with the N in this
  zip. Stickers you already sent stay in their chats." (N is the zip's readable stickers; "with the one in this zip"
  for one). When the set now fills fewer packs, it adds "<names> is no longer
  part of the set and will be deleted." ("are" for several), such as "Trail days (2) is no longer part of the set and
  will be deleted." Buttons: Cancel, Import as new, Update. Cancel and the × import nothing.
- Import as new: a new import with a new ID, its packs beside the old ones.
- Update writes over the import written last:
    - part n replaces that import's pack n in place: its name, icon and stickers become the part's as saved from the
      editor (none of the old stickers are kept), in the same room and state key, at the same place in the list, the
      other fields of its `pack` part kept (another app's included), and enabled again if it was disabled, with the
      toast "<name> has been updated.";
    - parts past the old ones are created as new packs with the same import ID;
    - each part is still reviewed in the editor (TL-TGM-005).
- Once every part is saved, Update deletes the import's packs past the new parts. Each is read again right before and
  deleted only while it is still one of the user's own packs and still carries that import's ID, so a pack changed
  meanwhile, as on another device, is kept. Deleting writes empty content under both event types and disables the
  pack. A failure shows "Couldn't remove the pack". Closing any part without saving stops there: the parts after it
  aren't offered, and nothing is deleted.
- A pack recorded without an import ID (none were released) is an import of its own: Update writes over it, giving it
  an ID, and never deletes it.
- Uploads of imported stickers, from a zip or the account, are retried once after 2 seconds, or after the wait a
  rate-limiting server asks for, at most 30 seconds. A file that can't become a sticker isn't retried, and cancelling
  stops the wait.

**Data and interop:** The `pack` part of the second pack of an import (TL-DAT-001 has the full pack content, TL-DAT-003
the provenance fields):

```json
{
    "display_name": "Trail days (2)",
    "usage": ["sticker"],
    "dev.hloth.telement.imported_from": {
        "source": "telegram",
        "name": "TrailDays",
        "import": "q3Yb0dXnKkWl8f2mV9tH1A",
        "part": 2,
        "parts": 2
    }
}
```

Constants: `IMPORT_ID_BYTES` 16, `RETRY_DELAY_MS` 2,000, `MAX_RETRY_DELAY_MS` 30,000. Other clients ignore the field.
A client that rewrites the pack without it makes the pack look never imported, so the next import of the set adds a
new pack. Pack state isn't encrypted: the homeserver sees which Telegram sets the user imported. Strings
`telement|stickers|import_again_*`.

**Settings:** None.

**Desktop reference:**

- Code: [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts) (`PACK_IMPORT_FIELD`,
  `PackImportReference`), [importStickerPack.ts](../apps/web/src/telement/stickers/importStickerPack.ts)
  (`findImportedPacks`, `planStickerPackImport`, `leftoverImportedPacks`, `deleteLeftoverImportedPacks`,
  `uploadImportedSticker`), [importStickerZip.tsx](../apps/web/src/telement/stickers/importStickerZip.tsx)
  (`askToImportAgain`), [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`replacePack`,
  `deletePack`), [saveImportedSet.ts](../apps/web/src/telement/stickers/saveImportedSet.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Telegram import"), decision log
  2026-12-01.
- Unit tests: [importStickerZip.test.ts](../apps/web/src/telement/stickers/importStickerZip.test.ts) ("a set imported
  before": "asks whether to update its pack, which Update writes over, named by the pack's own title", "imports it as
  another pack, a new import, on Import as new", "imports nothing on Cancel", "updates a split set's parts in their
  order, creating those past them in the same import", "says Update deletes the import's parts the set no longer needs,
  and deletes them once saved", "deletes nothing when the update isn't saved", "says when a part couldn't be deleted",
  "updates the import written last, of two imports of the set", "updates a pack recorded without an import ID on its
  own, giving it one, and deletes nothing"),
  [importStickerPack.test.ts](../apps/web/src/telement/stickers/importStickerPack.test.ts) (`findImportedPacks`,
  `deleteLeftoverImportedPacks` and `uploadImportedSticker` cases, "gives each import a new random ID"),
  [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts).

**Mobile notes:**

- A port's pack editor must keep `dev.hloth.telement.imported_from`, and every `pack` key it doesn't know, whenever it
  writes a pack. matrix-rust-sdk's image pack types don't carry it, so read and write the raw state event (TL-DAT-001).
- The question has three answers: `UIAlertController` with three actions on iOS, an `AlertDialog` with Import as new as
  its neutral button on Android. Make the ID with `SecRandomCopyBytes` or `SecureRandom`.

**Priority:** P1 (keeping the record on every pack write); the Update question is P2, with TL-TGM-005.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-007 Bridged Telegram stickers

**What:** Stickers that the mautrix Telegram bridge brings into Matrix keep their emoji and a link to their pack in
Telegram, and Telegram round videos it bridges stay ordinary videos.

**Behavior:**

- A sticker's emoji are read from the first of these that has any: Telement's list in `info`
  (`dev.hloth.telement.emoji`), the bridge's `info["fi.mau.bridged_sticker"].emoji`, maunium's sticker importer's
  `net.maunium.telegram.sticker.emoticons` (on the content or in `info`), then a body made of emoji alone. So a bridged
  sticker shows "🐸 Sticker" in the chat list, its emoji in the pack preview, and matches emoji suggestions
  (TL-DAT-006, TL-LST-006, TL-CMP-014).
- Telegram sends some emoji without their presentation selector: those read gain U+FE0F (✌ becomes ✌️, 👁 becomes 👁️, 1⃣
  becomes 1️⃣), except before a skin tone; a pictograph with the text selector U+FE0E isn't an emoji. Matching ignores
  skin tones and U+FE0F.
- The pack of a sticker in a chat: the one it names (MSC4459), else the first readable pack with the same image (the
  room's sources, then the user's own packs, then any room the user is in), else the bridge's link,
  `info["fi.mau.bridged_sticker"].pack_url`, only when it parses as a URL whose scheme is `https` or `http`. A sticker
  naming a pack in a room the user isn't in shows that reason instead and never reaches the link.
- With a link, the sticker's preview (TL-STK-008) shows the title "Sticker", the sticker alone with its first emoji,
  "This sticker comes from a pack outside Matrix.", "Open the pack" as an accent text link that opens the link in the
  browser (a new window, no referrer), and Add to favorites or Remove from favorites. Without one, it says the pack
  isn't shared (naming the sender when someone else sent it) or is in a room the user isn't in.
- Round videos: mautrix-telegram marks a bridged round video with `info["fi.mau.telegram.round_message"]: true`, which
  Telement ignores. A video is a circle only with MSC4546's `org.interferolog.circle` or `m.circle` set to true
  (TL-DAT-009).
- Differs from upstream: Element ignores the bridge's fields and has no pack preview, so it never offers the link.

**Data and interop:** A bridged sticker:

```json
{
    "type": "m.sticker",
    "content": {
        "body": "🐸",
        "url": "mxc://example.org/frog",
        "info": {
            "w": 256,
            "h": 256,
            "mimetype": "image/webp",
            "fi.mau.bridged_sticker": {
                "network": "telegram",
                "id": "5368324170671202286",
                "emoji": "🐸",
                "pack_url": "https://t.me/addstickers/frogs"
            }
        }
    }
}
```

Read only: `info["fi.mau.bridged_sticker"]` `{network, id, emoji, pack_url}`, `net.maunium.telegram.sticker`
`{emoticons}`. Ignored: `info["fi.mau.telegram.round_message"]`. Strings `telement|stickers|open_pack_elsewhere`,
`telement|stickers|pack_elsewhere`.

**Settings:** None.

**Desktop reference:**

- Code: [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`readPackLink`, `findPackForSticker`),
  [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts) (`BRIDGED_STICKER_FIELD`,
  `TELEGRAM_STICKER_FIELD`), [stickerEmoji.ts](../apps/web/src/telement/stickers/stickerEmoji.ts) (`readStickerEmoji`,
  `qualifyEmoji`, `normalizeEmoji`),
  [StickerPackSheetViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPackSheetViewModel.ts),
  [StickerPackSheetView.tsx](../packages/shared-components/src/telement/stickers/StickerPackSheetView/StickerPackSheetView.tsx),
  [isVideoNote.ts](../apps/web/src/telement/video-notes/isVideoNote.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Reading packs", "The pack preview", page 2 4 a),
  [Video messages](../TELEMENT.md#video-messages-round-video-notes), decision log 2026-11-30.
- Unit tests: [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts) ("links to the pack of
  a sticker bridged from Telegram, and finds nothing for others"),
  [stickerEmoji.test.ts](../apps/web/src/telement/stickers/stickerEmoji.test.ts) ("reads the emoji of a sticker bridged
  by mautrix", "keeps emoji written without their emoji presentation selector, as Telegram sends some, in the qualified
  form"), [isVideoNote.test.ts](../apps/web/src/telement/video-notes/isVideoNote.test.ts) ("mautrix-telegram's round
  message flag").
- Stories:
  [StickerPackSheetView.stories.tsx](../packages/shared-components/src/telement/stickers/StickerPackSheetView/StickerPackSheetView.stories.tsx)
  (`PackElsewhere`).

**Mobile notes:**

- Element X Android only renders `m.sticker`; Element X iOS lists and sends from a room's packs. Neither is known to
  read the bridge's fields, so parse the event's raw JSON (matrix-rust-sdk's `latest_json()`, "the full raw JSON
  string of the latest version of the event").
- Open the link with the system (`UIApplication.open`, `Intent.ACTION_VIEW`), not an in-app browser: with Telegram
  installed, `t.me` links open the Telegram app on the pack.
- Qualify emoji with the platform's Unicode properties (ICU's `Emoji_Presentation` and `Extended_Pictographic`) so that
  matching agrees with Desktop's.

**Priority:** P1 (the emoji and the round-video rule); Open the pack is P2.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-008 Account import: choosing and importing

**What:** Once signed in (TL-TGM-001), the dialog lists the account's saved GIFs, favorite stickers and sticker sets as
a checklist, imports what the user ticks, signs out and says how it went.

**Behavior:**

- The lead: "Signed in as +49 151 •••• 4417. Choose what to import." The number is masked: the calling code, the first
  three digits after it when the rest has 8 digits or more, "••••" and the last four. It is the account's number as
  Telegram gives it, else the number typed; without either, "Choose what to import."
- The items, in this order:
    - "Saved GIFs", "N GIFs", when the account has any; its thumbnail is the first GIF's preview, cropped to fill the
      40px box with rounded corners, with a "GIF" badge at its bottom left;
    - "Favorite stickers", "N stickers", when it has any; its thumbnail is the newest favorite's preview;
    - each installed sticker set, in Telegram's order: its title (else its short name), "N stickers" (the stickers
      listed once known, else Telegram's count), with " · Animated" or " · Video" for a set all TGS or all WebM; its
      thumbnail is its cover, fitted into the 40px box.
- A missing preview leaves the box empty. Previews fill in as they come (TL-TGM-003).
- Rows are at least 56px; the whole row toggles its item, and each checkbox is named by the item's title. The list,
  named "What to import", scrolls past 360px.
- Imported before:
    - the saved GIFs, when every one's `telegram:` source is already among the user's GIFs;
    - the favorites, when every one's `telegram:` origin is already among the user's favorites;
    - a set, when any of the user's packs records it (TL-TGM-006), whichever route imported it.
- An item imported before has no checkbox, can't be ticked and says "Imported" at its end; every other item starts
  ticked. "Select all" shows when two or more items can be ticked, and turns into "Deselect all" once all are.
- The footer: Cancel and "Import N" for N ticked items, disabled with nothing ticked, and disabled with a spinner until
  every set's stickers are listed. An account with nothing to import says "Your Telegram account has no stickers or
  saved GIFs." with Close only. When everything was imported before, every row says "Imported", there is no Select
  all, and "Import 0" stays disabled.
- Importing:
    - Downloading: everything needed is downloaded at once: the saved GIFs not imported before, every sticker of the
      ticked sets, and the favorites that are of no ticked or earlier imported set (TL-TGM-009). "Downloading from
      Telegram… X of Y" over a 4px bar that follows the bytes.
    - Importing: "Importing… X of Y", counting GIFs, the sets' stickers and favorites uploaded on their own, the bar
      following the count.
    - Saved GIFs first (TL-TGM-004).
    - Then each ticked set, saved at once as new packs, without the pack editor (the user's decision of 2026-12-07:
      they are the user's own Telegram sets, editable later in Settings › Stickers): named and split as a zip's set is
      (TL-TGM-005, title cleaned the same way); its stickers made ready as the editor does (TL-STK-012 to
      TL-STK-014), never scaled up, three uploading at a time, each retried once (TL-TGM-006). A sticker that isn't
      WebP, TGS or WebM by Telegram's mimetype, whose file doesn't start as that type does, that wasn't downloaded or
      that fails to convert or upload is left out without a word; a pack none of whose stickers uploaded isn't
      written. The packs have no icon, so they show their first sticker. They go into the user's pack room, enabled
      (TL-STK-004), with a new import ID. The set counts as imported only when every one of its packs was written;
      otherwise (no readable sticker, a pack with nothing uploaded, a failed write) it counts as failed, even when some
      of its packs were saved.
    - Favorite stickers last (TL-TGM-009).
    - Then it signs out and shows the summary.
- The summary, one line each, only those that apply: "N GIFs added to your GIFs.", "N stickers added to your
  favorites.", "N sticker sets imported.", "N favorite stickers didn't fit: Telement keeps 20.", "N items couldn't be
  imported." (failed GIFs, failed favorites and sets that couldn't be read or saved), else "Nothing new to import."; and
  always "Telement signed out of Telegram." Done closes the dialog.
- Failures:
    - a download that stops with an error (a flood wait over 60 seconds or the fourth for one call, which says how
      long to wait; or the session revoked meanwhile, `notSignedIn`, which says "Something went wrong with Telegram.
      Try again.") goes back to the checklist with its error line, the ticks kept, so Import can be pressed again;
    - a single file that fails to download is only left out (TL-TGM-003);
    - the helper stopping during sign-in, the listing or the download shows the error alone with Close (once the
      download is done the import no longer needs the helper: Desktop still hands over the files already on disk, and
      the import's next progress replaces the error);
    - anything that throws while importing, such as a failed write of the user's GIFs, signs out and shows "Something
      went wrong with Telegram. Try again." with Close.
- Cancel, during the download or the import, closes the dialog. Closing stops the import before the next set or the
  favorites, and a set still being read isn't saved; what was saved stays, and GIFs already made when the dialog
  closed are still added, as the remaining ones fail at once and the GIFs' one write follows.
- Differs from upstream: Element has nothing like it.

**Data and interop:** What the import writes, none of it end-to-end encrypted: saved GIF entries with `source`
(TL-TGM-004) and favorites with `origin` (TL-TGM-009), in Telement's own account data, and packs with
`dev.hloth.telement.imported_from` (TL-TGM-006), which are ordinary image packs other clients read (TL-DAT-001).
Strings `telement|telegram_import|*`.

**Settings:** None.

**Desktop reference:**

- Code: [TelegramImport.ts](../apps/web/src/telement/telegram-import/TelegramImport.ts) (`importChosen`, `end`),
  [TelegramImportViewModel.ts](../apps/web/src/viewmodels/telement/telegram-import/TelegramImportViewModel.ts) (`items`,
  `screen`, `maskPhone`),
  [TelegramImportView.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.tsx)
  (`Choose`, `Progress`, `Done`),
  [telegramStickerSet.ts](../apps/web/src/telement/telegram-import/telegramStickerSet.ts),
  [saveImportedSet.ts](../apps/web/src/telement/stickers/saveImportedSet.ts).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Importing from a Telegram account"), decision log 2026-12-07 ("Sets from
  the Telegram account import go in at once as new packs, without the pack editor").
- Unit tests: [TelegramImport.test.ts](../apps/web/src/telement/telegram-import/TelegramImport.test.ts) ("downloads what
  was chosen, skipping GIFs imported before, imports it and logs out", "saves the chosen sets at once, without the pack
  editor, counting progress by sticker", "counts sets it couldn't read or save", "goes back to the choice when a
  download fails, and to an error when the helper stops", "logs out and shows an error when a step of the import
  throws", "stops before the next set and the favorites once it ends while saving a set", "saves no set that it was
  reading when it ended"),
  [TelegramImportViewModel.test.ts](../apps/web/src/viewmodels/telement/telegram-import/TelegramImportViewModel.test.ts)
  ("lists the saved GIFs first, then the favorites and the sets, ticking what is new and marking what was imported",
  "selects every set and the GIFs, or none, leaving what was imported before alone", "shows the download and import
  progress, the result and a failure", `maskPhone`),
  [TelegramImportView.test.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.test.tsx)
  ("ticks and unticks an item from anywhere on its row, and can't import nothing", "offers no Select all for a single
  item", "shows how the import went, and that it signed out"),
  [telegramStickerSet.test.ts](../apps/web/src/telement/telegram-import/telegramStickerSet.test.ts),
  [saveImportedSet.test.ts](../apps/web/src/telement/stickers/saveImportedSet.test.ts) ("uploads three stickers at once,
  as the pack editor does").
- Stories:
  [TelegramImportView.stories.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.stories.tsx)
  (`Loading`, `Choose`, `ChooseNothing`, `Downloading`, `Done`, `Failed`).

**Mobile notes:**

- A native list with a check on each row (SwiftUI `List`, Compose `LazyColumn` with checkbox rows), the whole row the
  touch target. The 56px rows already clear the 44pt and 48dp minimums.
- Imports can take minutes: keep the screen awake while it runs (`isIdleTimerDisabled`, `FLAG_KEEP_SCREEN_ON`) and keep
  the process alive as TL-TGM-002 says. Uploads go through the Matrix SDK's media upload, unencrypted.
- Telegram's apps have no import like this; their Settings › Stickers and Emoji list is the closest look for the
  checklist.

**Priority:** P2, with TL-TGM-001.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-009 Favorite stickers from Telegram

**What:** The account import brings over the user's favorite Telegram stickers: a favorite from a set that is or was
imported becomes a favorite of that pack's sticker, any other is uploaded on its own, and none pushes out the user's own
favorites.

**Behavior:**

- New favorites are those whose `telegram:` origin isn't already among the user's favorites. The plan is made before
  anything is downloaded, for each new favorite, newest first:
    - of a set ticked now: it becomes a favorite of the sticker that set's pack gets, with nothing more to download
      (when that sticker isn't saved, the favorite counts as failed);
    - else of an installed set imported before: found by its position in the set, in the packs of the set's latest
      import (TL-TGM-006), as packs don't record Telegram's documents, and only while those packs' stickers, all parts
      in order, have exactly the set's emoji lists in the same order; nothing to download;
    - else (its set not installed, or installed and never imported), or when the packs changed: downloaded and
      uploaded as a sticker of its own, made ready as the editor does (TL-STK-012 to TL-STK-014) and never scaled up,
      with its emoji (TL-DAT-006) and no pack.
- They come last in the import, as they may be of the sets imported just before, and keep Telegram's order.
- Each entry keeps its origin, `telegram:` and the document's ID, so a later import skips it. An entry of a pack keeps
  its pack as `source`; an entry on its own has none, and its body is its first emoji (empty without emoji).
- One write adds them after the user's own favorites, which keep their places: none makes room for an import. What
  doesn't fit in the 20 favorites is left out and reported ("N favorite stickers didn't fit: Telement keeps 20."). A
  favorite whose image is already one of the user's favorites only gets the origin.
- A favorite that can't be read or uploaded is counted as failed; when the write fails, all of them are.
- Telegram keeps 5 favorites without Premium; Telement keeps 20 (TL-STK-007).

**Data and interop:** Favorites in `dev.hloth.telement.favorite_stickers` (TL-STK-007): the user's own first, then one
from an imported set, then one on its own:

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
            "url": "mxc://example.org/boot",
            "body": "🥾",
            "info": { "w": 256, "h": 256, "mimetype": "image/webp", "dev.hloth.telement.emoji": ["🥾"] },
            "source": { "room_id": "!packs:example.org", "state_key": "trail-days-q8n3vb", "shortcode": "hiking_boot" },
            "origin": "telegram:5368324170671202001"
        },
        {
            "url": "mxc://example.org/fire",
            "body": "🔥",
            "info": { "w": 256, "h": 256, "mimetype": "image/webp", "dev.hloth.telement.emoji": ["🔥"] },
            "origin": "telegram:5368324170671202287"
        }
    ]
}
```

`origin` is never sent in an `m.sticker`, and a favorite added from a sticker in a chat never takes one from the
event's content (`stickerEntryFromContent` drops it): only an import says where a favorite is from.
`MAX_FAVORITE_STICKERS` 20. Other clients don't read this type.

**Settings:** None.

**Desktop reference:**

- Code: [telegramFavorites.ts](../apps/web/src/telement/telegram-import/telegramFavorites.ts) (`newTelegramFavorites`,
  `planTelegramFavorites`, `importTelegramFavorites`),
  [stickerCollections.ts](../apps/web/src/telement/stickers/stickerCollections.ts) (`importFavoriteStickers`,
  `favoriteStickerOrigins`, `stickerEntryFromContent`),
  [saveImportedSet.ts](../apps/web/src/telement/stickers/saveImportedSet.ts) (the saved stickers by document).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Favorite stickers", 2026-12-11), decision log 2026-12-11.
- Unit tests: [telegramFavorites.test.ts](../apps/web/src/telement/telegram-import/telegramFavorites.test.ts) ("uploads
  only a favorite of no imported set, and keeps Telegram's order", "finds the sticker of a set imported before, without
  downloading it", "skips those imported before", "counts those that can't be read or uploaded, and adds the rest",
  "counts all as failed when the favorites can't be saved"),
  [TelegramImport.test.ts](../apps/web/src/telement/telegram-import/TelegramImport.test.ts) ("downloads only the
  favorites of no chosen set, and imports them all after the sets"),
  [stickerCollections.test.ts](../apps/web/src/telement/stickers/stickerCollections.test.ts),
  [saveImportedSet.test.ts](../apps/web/src/telement/stickers/saveImportedSet.test.ts) ("gives the saved stickers of an
  account's set by their documents, with their place in the pack"),
  [TelegramImportView.test.tsx](../packages/shared-components/src/telement/telegram-import/TelegramImportView/TelegramImportView.test.tsx)
  ("says which favorites found no room, rather than that there was nothing to import").

**Mobile notes:**

- matrix-rust-sdk reads and writes custom account data but can't watch it live through the FFI (TL-STK-007): read the
  favorites again right before the write, as Desktop does.
- Compare emoji lists after the same normalization as Desktop (emoji alone, no repeats, at most 20, qualified), or a
  set imported on Desktop won't match on the phone.

**Priority:** P2, with TL-TGM-001. Keeping `origin` when rewriting the favorites is part of TL-STK-007 (P0).

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-TGM-010 Privacy of Telegram credentials and the session

**What:** The rules that keep the import from exposing the user's Telegram account: what is never stored or logged,
what crosses each boundary, how the session always ends, and how the app's own Telegram API credentials are handled.

**Behavior:**

- Scope: the session reads only saved GIFs, favorite stickers, installed sticker sets and the list of custom emoji sets
  (TL-TGM-002 lists every call). It reads no chats, contacts or messages, and handles no update but the QR login's.
- The session lives in memory only (grammers' `MemorySession`): its keys and the login are never written to disk.
  Downloads go to a temp folder of the session's own, each file deleted as the web app takes it and the folder deleted
  when the session ends.
- It always logs out (`auth.logOut`): when the import is done or fails while importing, when the dialog closes in any
  way (also from an error screen), when the helper's stdin closes (also if Desktop crashes), on Ctrl-C and (on macOS
  and Linux) SIGTERM or SIGHUP, and when Desktop quits. A session closed before anyone signed in has nothing to log
  out. The summary always ends "Telement signed out of Telegram."
- Telegram shows the user a new login from "Telement Desktop", which ends with the import.
- Nothing is logged: the helper never logs phone numbers, codes, passwords, QR tokens or file contents. The password is
  checked with Telegram's SRP exchange, so it never goes to Telegram as text.
- What reaches the web app from the session: the events without file paths; the account's phone number (digits only),
  which the dialog shows masked; the QR token inside the code's URL, to draw it; and for an unknown error Telegram's
  error name, which the dialog doesn't show.
- What the web app may send: only `phone` (a string of 1 to 32 characters), `code` (1 to 16), `password` (1 to 1024),
  `qr`, `library`, `cancel`, `thumbs` and `download` (at most 5000 IDs, each matching `^-?\d{1,20}$`), checked field by
  field and passed on with those fields only. `start` and `logout` are Desktop's own, so the web app never handles the
  API credentials or the folder. Desktop ignores files the helper reports outside the session's folder. A refused
  command (an empty or too long field, an unknown command) gets `false`, which the web app treats as a stopped helper
  and ends the import on its error screen (the empty-field gap in TL-TGM-001).
- The app's credentials: Telement's own API ID and hash from my.telegram.org, never in git. A build takes them from
  `telegram_api_id` and `telegram_api_hash` in the untracked `apps/desktop/telement/release/config.local.json`, or from
  `TELEMENT_TELEGRAM_API_ID` and `TELEMENT_TELEGRAM_API_HASH`, which count only together and win over the file
  (TL-FND-011). They are packed into the app's `config.json`, which the web app loads too and anyone with the app can
  read, as with every Telegram client; only Desktop's main process uses them. A user's own `config.json` in the app's
  data folder can set them, as it can any key (upstream Element Desktop's local config).
- The ID must be a positive safe integer (a string that converts to one counts) and the hash 32 hexadecimal
  characters, either case; anything else counts as none, which hides the Settings row and makes the dialog say "This
  build of Telement can't sign in to Telegram." The build says whether it has them, without printing them.
- On Matrix: the imported GIFs and stickers are unencrypted uploads, and the user's GIFs, favorites and pack state
  aren't end-to-end encrypted, so the homeserver can see Telegram document IDs in `source` and `origin` and the short
  names of the sets imported.
- Known gap: when the logout can't reach Telegram, as without a network or in its 10 seconds, or the helper crashed or
  was killed, the login stays in the user's Telegram Devices list until they end it there. The key is gone with the
  helper's memory, so nobody can use it, and the summary still says Telement signed out.

**Data and interop:** Config keys `telegram_api_id` (a positive safe integer, or a string of one) and
`telegram_api_hash` (32 hexadecimal characters, either case); environment variables `TELEMENT_TELEGRAM_API_ID` and
`TELEMENT_TELEGRAM_API_HASH`; device model "Telement Desktop". Command limits: phone 32, code 16, password 1024
characters, `MAX_IDS` 5000.

**Settings:** None for the user. Build configuration as above.

**Desktop reference:**

- Code: [telegramCredentials.ts](../apps/desktop/src/telement/telegramCredentials.ts),
  [telegramSession.ts](../apps/desktop/src/telement/telegramSession.ts) (`toCommand`, `inDir`, `take`, `end`),
  [webapp.ts](../apps/desktop/telement/webapp.ts) (`buildConfig`, `writeConfig`),
  [config.ts](../apps/desktop/src/config.ts), [ipc.ts](../apps/desktop/src/ipc.ts),
  [mod.rs](../apps/desktop/native/telement-media/src/telegram/mod.rs),
  [grammers_api.rs](../apps/desktop/native/telement-media/src/telegram/grammers_api.rs),
  [protocol.rs](../apps/desktop/native/telement-media/src/telegram/protocol.rs) (`Event::Error`'s `detail`),
  [TelegramImportViewModel.ts](../apps/web/src/viewmodels/telement/telegram-import/TelegramImportViewModel.ts)
  (`maskPhone`).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Importing from a Telegram account": Privacy, Trust, the app's API ID and
  hash), decision log 2026-12-07.
- Unit tests: [telegramSession.test.ts](../apps/desktop/src/telement/telegramSession.test.ts) ("passes the commands the
  web app may send, with their fields only", "refuses the bridge's own commands, unknown ones and malformed fields",
  "hands downloaded files over once, without their paths, and drops files outside its folder", "deletes its folder at
  once when the app quits, and the helper still logs out"),
  [telegramCredentials.test.ts](../apps/desktop/src/telement/telegramCredentials.test.ts) ("reads the API ID and hash
  from the config", "has none without both or with malformed ones"),
  [webapp.test.ts](../apps/desktop/src/telement/webapp.test.ts) ("takes the Telegram API ID and hash from the
  environment over config.local.json, and says where from", "warns, without failing, that a build without Telegram
  credentials can't import from a Telegram account"),
  [TelegramImport.test.ts](../apps/web/src/telement/telegram-import/TelegramImport.test.ts) ("logs out of a session
  that started after the import ended"),
  [TelegramImportViewModel.test.ts](../apps/web/src/viewmodels/telement/telegram-import/TelegramImportViewModel.test.ts)
  ("keeps the calling code, three digits and the last four"); Rust `logs_out_only_a_signed_in_account`.

**Mobile notes:**

- Credentials: inject them at build time from files outside git or CI secrets, never into the repository: on Android a
  Gradle property into `BuildConfig`, beside the MapTiler, PostHog and Sentry keys Element X Android keeps in
  `plugins/src/main/kotlin/config/BuildTimeConfig.kt`; on iOS an xcconfig or the `Secrets.pkl` file Element X iOS uses
  for its map key.
  Telegram asks every third-party app to use its own API ID; whether one Telement ID may serve all three platforms is
  unconfirmed.
- Keep the session in memory only. With grammers through FFI that is `MemorySession`; with TDLib, delete its database
  folder at every logout (TL-TGM-002). Keep downloads in memory or the app's private cache and delete them after use.
- Log out on every way the screen ends: Cancel, Done, swiping the sheet away, the back gesture, the app going to the
  background for good. iOS can kill a suspended app without warning, so ask for background time to finish the logout;
  a killed app leaves the login in Telegram's Devices list as the known gap above says.
- Never log the phone number, code, password or token, also in crash reports and analytics breadcrumbs. Mark the code
  and password fields so that the system doesn't offer to save them as Telement's password.
- Show the account's number masked as Desktop does.

**Priority:** P1 wherever TL-TGM-001 ships: a port must not ship the import without these rules.

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
