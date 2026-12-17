# Settings

This area covers Telement's settings: the user settings dialog and every tab Telement changed, the room and space
settings dialogs, the rows all of them are built from (grouped cards, value rows, action rows, info rows, the slider row
and the profile header), settings search, the defaults Telement changed and the settings it removed. The main reference
is Telegram for macOS's Settings: a search field above the sections, rows grouped on rounded cards on a gray pane, a
"label … value" row for each choice, Log Out as a red text row, Text Size as a slider, Chat Wallpaper, Stickers and
Emoji, and the notification Exceptions list. Telegram for iOS and Android guide the touch versions; what the mobile
notes say of their settings screens comes from general knowledge, not from the research, unless it cites the research
by section. Element Web's
settings are the baseline: any setting not named here keeps Element's behavior and storage. Account-level settings roam
in the `im.vector.web.settings` account data event, which Element Web shares; device-level settings stay in local
storage (`mx_local_settings`); see TL-DAT-012 and TL-DAT-013. Related entries elsewhere: Encryption and Devices tabs
(TL-SEC-005, TL-SEC-006), the client information toggle (TL-SEC-009), identity server rows (TL-SEC-010), sign-out
wording (TL-SEC-004), the Keyboard tab and shortcuts (TL-FND-049), switches and radios (TL-FND-043), the search field
(TL-FND-040), search normalization (TL-FND-041), reduced motion (TL-FND-053), the instant theme switch (TL-FND-046),
how wallpapers are drawn (TL-TML-031, TL-TML-032), a room's own sticker packs (TL-STK-015) and the enabled packs account
data (TL-DAT-002).

### TL-SET-001 User settings tab order

**What:** User settings keep Element's tabs, with their names and ids, in a new order that puts what people look for
first, and gain a Stickers tab after Appearance.

**Behavior:**

- Order, with each tab's id (`UserTab`) and when it shows:
    - Account (`USER_ACCOUNT_TAB`), the tab the dialog opens on by default.
    - Notifications (`USER_NOTIFICATIONS_TAB`).
    - Appearance (`USER_APPEARANCE_TAB`).
    - Stickers (`USER_STICKERS_TAB`), Telement's own (TL-SET-017).
    - Sidebar (`USER_SIDEBAR_TAB`).
    - Preferences (`USER_PREFERENCES_TAB`).
    - Voice & video (`USER_VOICE_TAB`), only while `UIFeature.Voip` is on.
    - Security & privacy (`USER_SECURITY_TAB`).
    - Encryption (`USER_ENCRYPTION_TAB`).
    - Devices (`USER_SESSION_MANAGER_TAB`).
    - Keyboard (`USER_KEYBOARD_TAB`).
    - Labs (`USER_LABS_TAB`), only when labs flags are shown or some feature is in beta.
    - Ignored users (`USER_MJOLNIR_TAB`), only with the `feature_mjolnir` lab.
    - Help & about (`USER_HELP_TAB`).
- Upstream's order was Account, Devices, Appearance, Notifications, Preferences, Keyboard, Sidebar, Voice & video,
  Security & privacy, Encryption, Labs, Ignored users, Help & about.
- Groups that moved with the new order (2026-11-23): the privacy settings (Presence, Moderation and safety, media
  previews) from Preferences to Security & privacy (TL-SET-021); the client information toggle from Security & privacy
  to Devices (TL-SEC-009); the desktop app's toggles into one Preferences group (TL-SET-019).
- The offline device (dehydrated device) status is on the Encryption tab, where Element moved it (decision log
  2026-12-10). The "Settings tabs" bullet of TELEMENT.md's Behavior changes still says Devices; that line is outdated
  and the code wins.
- The Encryption tab keeps Element's red dot while recovery isn't set up (no `m.secret_storage.default_key`); the dot is
  white on the selected tab (TL-SET-002).
- Tab names are sentence case through the English overrides: "Voice & video", "Security & privacy", "Help & about".
- Upstream's analytics screen name per tab (`UserSettingsLabs` and the like) is gone with analytics (TL-FND-015).
- Labs: a beta's card has no Feedback button (TL-FND-017), a beta without a picture has no image column, and the Video
  rooms beta shows a dark version of its picture in dark themes (`betaInfo.darkImage`).

**Data and interop:** None (local presentation only). The tab ids only address tabs inside the app, as when another
screen opens Settings on Notifications or Keyboard.

**Desktop reference:**

- Code: [UserSettingsDialog.tsx](../apps/web/src/components/views/dialogs/UserSettingsDialog.tsx),
  [UserTab.ts](../apps/web/src/components/views/dialogs/UserTab.ts),
  [EncryptionUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/EncryptionUserSettingsTab.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs; decision log 2026-11-23,
  2026-12-10.
- Unit: [UserSettingsDialog.test.tsx](../apps/web/src/components/views/dialogs/UserSettingsDialog.test.tsx) "orders the
  tabs: account, notifications, look and behavior, calls, privacy, encryption and devices, then the shortcuts, labs and
  help", "displays an indicator when user needs to set up recovery".

**Mobile notes:**

- Phones: the tabs become the rows of the root Settings screen, under the profile header (TL-SET-009), in this order;
  each row pushes a screen titled with the tab's name (SwiftUI `NavigationStack`, Compose Navigation). Tablets and
  unfolded foldables: list beside detail (SwiftUI `NavigationSplitView`, Material 3 `ListDetailPaneScaffold`), the
  closest match to the desktop dialog.
- Leave out or fold away on phones: Keyboard, shown only while a hardware keyboard is attached (TL-FND-049); Sidebar,
  as there is no space bar (TL-SET-018); most of Voice & video, which the system manages (TL-SET-020).
- Telegram for iOS and Android order their Settings root their own way (account, notifications, privacy, data,
  appearance, language, stickers). Keep Telement's order so that desktop and mobile match.
- The research didn't survey Element X's settings screens. A port built on Element X reorders its root Settings screen
  into this order and adds the rows Element X lacks.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-002 Settings dialog titles and tab focus

**What:** Each settings dialog says where the user is in its title ("Settings: Account", "Studio: General") and opens
with keyboard focus on its selected tab, which is drawn as the room list's selection plate.

**Behavior:**

- User settings title: `<strong>Settings:</strong> <tab>`, such as "**Settings:** Account", with "Settings:" semibold
  and the tab's name regular, at the dialog title's 20px. Strings `settings|<tab>|dialog_title`, and
  `telement|stickers|settings_dialog_title` for Stickers.
- Room and space settings title: `telement|room_settings|dialog_title` = `<strong>%(roomName)s:</strong> %(tabName)s`,
  such as "**Studio:** General". A space without a name is "Unnamed space". When the dialog opens on a tab the room
  doesn't have, the title is the name alone. Upstream titled them "Room Settings - %(roomName)s" and "Settings -
  %(spaceName)s".
- The dialog title is the only large heading: room and space tabs don't open with a heading repeating the tab's name
  (General, Security & privacy, Roles & permissions, Advanced). Settings text uses only 11, 13, 15 and 20px, and bold
  text is semibold (600).
- Space settings: the Visibility tab, labelled "Security & privacy", has the lock icon the room and user tabs have
  (upstream: an eye); General has the outline settings icon (upstream: the solid one).
- Focus: user, room and space settings put focus on the selected tab as they open, so Escape closes the dialog at once
  and a tab panel that is still loading can't take focus out of the dialog. The tab's focus ring appears only once a
  key is pressed; a click or tap that opened the dialog leaves it unringed (`data-whatinput`).
- Tabs are 36px pills with the icon 8px from their start, on the title's 24px edge. Hovered: the room list's hover
  gray; pressed: the pressed fill. The selected tab is the room list's selection plate (`--tl-color-bg-selection`):
  the accent's step 900 in light themes (#2481cc in light, #015d9c in light high contrast), #3d6a97 in dark, #2b5784
  in dark high contrast, a step deeper hovered and pressed, with a white label and icon and a 2px white focus ring
  inset 4px from the plate's edge, so the plate shows on both sides of it.
- In windows up to 1024px wide the tabs are 36px circles holding only their icons, and only then does a tab show its
  name as a tooltip (upstream showed tooltips below 1024px, one pixel off the stylesheet).
- The Encryption tab's alert dot is white on the selected plate and red elsewhere.

**Data and interop:** None (local presentation only).

**Desktop reference:**

- Code: [settingsDialogTitle.tsx](../apps/web/src/telement/settings/settingsDialogTitle.tsx),
  [TabbedView.tsx](../apps/web/src/components/structures/TabbedView.tsx),
  [\_TabbedView.pcss](../apps/web/res/css/structures/_TabbedView.pcss),
  [\_SettingsDialog.pcss](../apps/web/res/css/views/dialogs/_SettingsDialog.pcss),
  [RoomSettingsDialog.tsx](../apps/web/src/components/views/dialogs/RoomSettingsDialog.tsx),
  [SpaceSettingsDialog.tsx](../apps/web/src/components/views/dialogs/SpaceSettingsDialog.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Dialogs with tabs, Room list rows (selection
  plate); decision log 2026-11-19, 2026-11-21.
- Unit: [RoomSettingsDialog.test.tsx](../apps/web/src/components/views/dialogs/RoomSettingsDialog.test.tsx) "titles
  itself like the user settings dialog: the room's name in the strong part, then the tab's name", "titles itself with
  the room's name alone when it opens on a tab the room doesn't have";
  [SpaceSettingsDialog.test.tsx](../apps/web/src/components/views/dialogs/SpaceSettingsDialog.test.tsx) "titles itself
  as the room settings do", "marks the Security & privacy tab with the lock, as the room and user settings do";
  [TabbedView.test.tsx](../apps/web/src/components/structures/TabbedView.test.tsx) "asks a dialog's focus lock to focus
  the active tab", "with the tabs' labels hidden in narrow windows".
- Browser: [SettingsDialog.test.browser.ts](../apps/web/src/telement/SettingsDialog.test.browser.ts) "tabs" ("are 36px
  pills with the icon centered in their rounded start, on the title's edge"), "Settings dialog tab selection" ("marks
  the selected tab with the room list's selection plate, its label and icon in white", "draws the alert dot in white on
  the selected tab, and red on the others").

**Mobile notes:**

- The title becomes each screen's navigation title: "Account" under the root "Settings"; in room settings, the room's
  name with the section's name (iOS: `navigationTitle` with the room's name in the back button or a subtitle; Android:
  `TopAppBar` title with the room's name as a subtitle).
- Screen readers already focus the new screen's title on a push. For hardware keyboards (iPad, Android with a
  keyboard), make the rows focusable and let Escape go back (`UIKeyCommand` or `.onKeyPress`; Compose `onKeyEvent`).
- Tooltips and hover fills don't apply to touch. In a tablet's split view, mark the selected section with the
  selection plate (accent fill, white text), as the chat list marks the open chat (TL-LST-005).

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-003 Settings grouped like Telegram

**What:** Every tab draws its settings in Telegram's groups: a small gray label, the group's rows on a rounded card,
help under the card, all on a gray pane, with no separator lines.

**Behavior:**

- Pane: the tab's content sits on a gray pane running from the tabs' top to the dialog's end and bottom edges, its
  corner beside the tabs rounded 12px. Light themes use Compound's gray-300 (#f0f2f5 in light); dark and dark high
  contrast use the page's theme background (#101317 in dark), as Telegram's night theme. Content starts 16px inside the
  pane and ends on the dialog's 24px edge; upstream's 100px under the last card is gone, so a tab that fits doesn't
  scroll.
- Card: the dialog's own surface color (#ffffff in light; canvas level 1, #1d1f24, in dark), radius 12px, padding 12px
  top and bottom and 16px at the sides. Where a row is the card's first or last item the card's padding there is 4px,
  so the row's hover fill is 4px from every edge; where a text field is first it is 16px. In light and dark high
  contrast the card has a 1px inside outline in Compound's `border-interactive-secondary`, which forced colors also
  show. Fields and other controls drawn in the dialog's color take the card's color.
- Label: 13px regular in the secondary text color, 8px above its card, on the card's 16px content edge. Help: the same
  style, 8px under the card; paragraphs of help 8px apart. A group with no content of its own, such as Help & about's
  FAQ, puts its text on the card in 15px.
- Accent text and links in help on the pane take the accent's step for gray (`--tl-color-text-accent-on-gray`): #1470b5
  in the light theme, 4.7:1 on #f0f2f5, where #2481cc is 3.7:1; inside a card they keep #2481cc. Dark and both high
  contrast themes keep their own accent on the pane (TL-FND-023).
- Spacing: groups 24px apart, and sections too (upstream 32px; the 32px Telement first used on 2026-11-18 became 24px
  the next day). Items on a card are 16px apart; rows in a row list touch (TL-SET-004).
- No separators between groups and no lines under headings or profiles.
- One label per group: a section's heading is hidden when its first group has its own label, and still names the
  section for assistive technologies (`role="group"` with `aria-labelledby` pointing at the hidden heading). A
  section's subheading is help under its card.
- Fields and dropdowns span their card; fields one under another are 16px apart.
- A toggle that only applies while the one above it is on is indented 24px under it and disabled while that one is off,
  keeping its value. Instances: "Show message in desktop notification" under "Enable desktop notifications for this
  device"; "Consider all new activity as an unread message" under "Show all activity in the room list (dots or number
  of unread messages)"; "Show all rooms" under Home (TL-SET-018); "Enable previews in encrypted rooms" under "Enable
  previews", with its bundled-previews option 48px in; the legacy calls' settings under "Enable legacy voice/video
  calls"; the same toggles in the labs notification settings.
- Bordered boxes on a card (theme pills, layout and image size cards) sit 16px from its top and bottom edges, as from
  its sides. A card inside a card rounds to 4px; a bordered box inside a card to 8px.
- Disclosures, such as message search's Advanced, are semibold accent text buttons without the browser's marker.

**Data and interop:** None (local presentation only).

**Settings:** Tokens: `--tl-color-bg-settings-pane`, `--tl-color-bg-settings-card`, `--tl-color-border-settings-card`
(transparent except in high contrast).

**Desktop reference:**

- Code: [tokens.css](../packages/shared-components/src/telement/tokens.css) (settings pane block),
  [\_common.pcss](../apps/web/res/css/_common.pcss) (`settingsGroupLabel`, `settingsGroupCard`, `settingsGroupHelp`,
  `settingsGroupBox`), [\_SettingsSection.pcss](../apps/web/res/css/views/settings/tabs/_SettingsSection.pcss),
  [\_SettingsSubsection.pcss](../apps/web/res/css/components/views/settings/shared/_SettingsSubsection.pcss),
  [\_SettingsTab.pcss](../apps/web/res/css/views/settings/tabs/_SettingsTab.pcss),
  [SettingsSection.tsx](../apps/web/src/components/views/settings/shared/SettingsSection.tsx)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › Settings;
  [Radius and spacing](../TELEMENT.md#radius-and-spacing); decision log 2026-11-19, 2026-11-21, 2026-11-23.
- Unit: [SettingsSection.test.tsx](../apps/web/src/components/views/settings/shared/SettingsSection.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "puts the tab on a
  gray pane from the tabs' top, its first corner rounded like the cards, 16px around them", "draws a subsection as a
  13px secondary label 8px over its card, with its help 8px under the card", "one label per group", "outlines the cards
  only in high contrast themes, where the fills are closer", "writes links in help on the pane in the accent's step for
  gray, and keeps the accent on a card", "indents Show all rooms under Home's toggle in the Sidebar tab".
- Stories draw rows on [SettingsStoryCard.tsx](../packages/shared-components/src/telement/settings/SettingsStoryCard.tsx)
  in the app's colors.

**Mobile notes:**

- iOS: a SwiftUI `Form` or `List` in the `.insetGrouped` style is this layout: a small header, a rounded card, a footer
  for help. Set the pane and card colors (`.scrollContentBackground(.hidden)` with the pane behind,
  `.listRowBackground` for the card) and remove row separators inside cards (`.listRowSeparator(.hidden)`) to match.
  Telegram for iOS groups its settings the same way.
- Android: Material 3 has no grouped list; draw each group as a `Surface` with a 12dp rounded shape in a `LazyColumn`,
  with a 13sp label above and help below. Telegram for Android uses full-width sections instead; follow Telement's
  cards so both platforms look alike.
- High contrast: outline the cards when the system asks for more contrast (iOS `colorSchemeContrast == .increased`;
  Android's high contrast text, or the app's high contrast theme).
- Sizes in px map 1:1 to pt and dp at the default text size; text sizes follow Dynamic Type and the font scale.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-004 Value rows and info rows

**What:** Each single-choice setting is a Telegram value row: its label at the start and its current value at the end,
opening a menu of the choices. Read-only details are info rows with their value at the end.

**Behavior:**

- Value row (`ValueRowView`): at least 44px tall (a 36px control plus 4px above and below), the label 15px on the card's
  content edge, the value at the end in secondary text followed 4px later by a 16px down chevron. The value is cut short
  with an ellipsis before it takes more than half the row. An optional second line in 13px secondary text, such as a
  Matrix ID (drawn as typed, TL-FND-028), sits under the label.
- Person row: with an avatar the row is 52px and two lines, a 36px avatar (decorative, hidden from assistive
  technologies) before the label, 8px from the row's top and bottom.
- Rows one under another touch (`SettingsRowList`). Each row reaches 12px past the card's content edge, so its hover
  fill is 4px from the card's sides, with an 8px radius.
- A click, Enter or Space opens a Compound menu aligned with the row's end, named by the row's label. Its items are
  `menuitemradio`s with no radio; the chosen one has a 16px check at its end in the text color.
- Choosing applies at once and the row shows the new value immediately; if applying fails, the previous value comes
  back. The row never waits on the server.
- Long menus: with more than 20 options the menu starts with a search pill that keeps focus while the menu is open.
  Typing filters; the arrow keys and the pointer move one highlight; Enter chooses it; Escape empties the pill, then
  closes the menu without closing the dialog; input-method composition is left alone. Filtering normalizes case and
  accents and splits words on anything but letters and digits (TL-FND-041); every word must appear in the label or in
  extra search terms, such as a language's name in the user's own language. The list stays 8.5 rows tall and as wide as
  its longest option whatever the filter leaves, opens with the current choice in its middle, and says "No results" when
  nothing matches.
- Custom value: an optional last item, "Custom…" (`telement|power_level|custom`), checked while no option is. Choosing
  it replaces the value with a 108px numeric field (36px tall, text at its end, no spin buttons) and moves focus into
  it. Enter or leaving the field applies; Escape cancels; after Enter or Escape focus returns to the row. A value that
  isn't a number puts the previous one back.
- Disabled rows show the value without a chevron or a menu (`aria-disabled`) and take no fill.
- On the hover, keyboard focus, pressed and menu-open fills the secondary text darkens to stay at 4.5:1 or more
  (light: #656d77 hovered, #595e67 pressed; dark: #9199a4 hovered, #a3aab4 pressed). The keyboard ring, 2px in the focus
  color inside the fill, shows only while the keyboard is in use.
- Where they are used: Language and Time zone (TL-SET-019), each media device (TL-SET-020), notification targets
  (TL-SET-011), the room notification exceptions (TL-SET-012) and every power level in Roles & permissions
  (TL-SET-023). The desktop app's start-up choice stays a dropdown labelled above (TL-SET-019).
- Info row (`SettingsInfoRow`): the label at the start and the value at the end in secondary text, as a value row
  without its menu. A copyable value (an identifier) is drawn as typed, cut short with the whole value in a tooltip, and
  followed by a 28px copy button ("Copy", then "Copied!"). Room Advanced uses it for "Internal room ID" (copyable) and
  "Room version" (TL-SET-023).
- Upstream drew these as dropdowns with a label above them, and power levels as a dropdown with an Apply button.

**Data and interop:** None (local presentation only). Each row writes the setting it shows as Element does (language,
time zone, media devices, push rules, power levels).

**Desktop reference:**

- Code: [ValueRowView.tsx](../packages/shared-components/src/telement/settings/ValueRowView/ValueRowView.tsx),
  [FilterableChoices.tsx](../packages/shared-components/src/telement/settings/ValueRowView/FilterableChoices.tsx),
  [filterChoices.ts](../packages/shared-components/src/telement/settings/ValueRowView/filterChoices.ts),
  [SettingsRow.module.css](../packages/shared-components/src/telement/settings/SettingsRow.module.css),
  [SettingsRowList.tsx](../packages/shared-components/src/telement/settings/SettingsRowList.tsx),
  [ValueRowViewModel.ts](../apps/web/src/viewmodels/telement/settings/ValueRowViewModel.ts),
  [SettingsValueRow.tsx](../apps/web/src/telement/settings/SettingsValueRow.tsx),
  [SettingsInfoRow.tsx](../apps/web/src/telement/settings/SettingsInfoRow.tsx),
  [PowerLevelRow.tsx](../apps/web/src/telement/settings/PowerLevelRow.tsx)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › Single-choice settings are
  value rows; decision log 2026-11-23, 2026-11-24.
- Unit: [ValueRowView.test.tsx](../packages/shared-components/src/telement/settings/ValueRowView/ValueRowView.test.tsx),
  [filterChoices.test.ts](../packages/shared-components/src/telement/settings/ValueRowView/filterChoices.test.ts),
  [ValueRowViewModel.test.ts](../apps/web/src/viewmodels/telement/settings/ValueRowViewModel.test.ts),
  [PowerLevelRow.test.tsx](../apps/web/src/telement/settings/PowerLevelRow.test.tsx),
  [SettingsInfoRow.test.tsx](../apps/web/src/telement/settings/SettingsInfoRow.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "value rows" (the
  4.5:1 cases); [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "the room
  information".
- Stories: Telement/Settings/ValueRowView: Default, Disabled, CustomValue, EditingCustomValue, Person, LongValue,
  ManyOptions, FilteredOptions, List.

**Mobile notes:**

- iOS: SwiftUI's `Picker` with the `.menu` style in a `Form` row is the native "label … value" row with a menu; the
  system draws an up-and-down chevron where Telement draws a down chevron. For long lists (language, time zone) push a
  list with a check on the chosen item and `.searchable`, as Telegram for iOS does for its own long lists.
- Android: a `ListItem` whose trailing value opens a `DropdownMenu` anchored at the row's end, or
  `ExposedDropdownMenuBox`; for long lists a full-screen list with a search field. Telegram for Android picks from
  dialogs with radio lists; prefer menus with a trailing check, as on desktop.
- Custom value: an inline numeric `TextField` (iOS `.keyboardType(.numberPad)`, Android `KeyboardType.Number`) with a
  Done action, and a Cancel action where Escape cancels on desktop.
- Info rows: iOS `LabeledContent`; Android a `ListItem` with trailing text. Offer copy both as a button and as a
  long-press context menu, then a short "Copied" toast (TL-FND-034).
- Screen readers read a value row as "label, value, button" and a disabled one as dimmed.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-005 Action rows and row buttons

**What:** One-off and destructive actions are 44px text rows, like Telegram's Log Out, instead of drawn buttons; a row's
own actions, such as Remove, are text buttons at its end.

**Behavior:**

- Action row (`ActionRowView`): a 44px button on the card's content edge, its label at the start, with an optional 20px
  icon before it. Three kinds:
    - accent (the default): semibold in the accent, for one-off actions: Mark all as read, Check for update, Show
      advanced and Hide advanced, Create a pack, Add email address, Add phone number, Accept all invites, View older
      messages, Upgrade this room.
    - critical: semibold red, with the menus' red hover and pressed fills (light: Compound red-300 and red-400; dark:
      red-900 at 12% and 24%), for actions that destroy something or can't be undone: Leave room, Leave space,
      Deactivate account, Sign out, Clear cache and reload, Reset (message search), Reject all invites, Reset digital
      identity, Reset to default settings (labs notifications), and the identity server's Disconnect ("Do not use an
      identity server" while its terms aren't accepted), with a spinner at its end while it works.
    - default: regular weight in the text color with a chevron, for rows that open something: a right chevron for a
      list or dialog (Rooms with their own setting), a down chevron turning up with `aria-expanded` for a disclosure
      (Access token).
- An optional value sits at the row's end in secondary text, at most half the row, such as a count or an update's
  status.
- On the hover, focus and pressed fills an accent label takes the accent's step for gray (#1470b5 in the light theme;
  the other themes keep their accent), so it stays at 4.5:1 hovered and 4.1:1 pressed; a value darkens as on value
  rows. Disabled rows are in the disabled text color without a fill. The keyboard ring sits inside the fill and shows
  only while the keyboard is in use.
- No settings card has a filled or outlined red button (2026-11-29).
- A row's own buttons are Telegram text buttons at its end (`DialogFooterView` with `DialogFooterButton`), red when
  destructive. Their labels end on the card's 16px content edge, and hovered or pressed their 36px pill is 8px from the
  card's side. Each is described by its row's text (`aria-describedby`), so a screen reader says what it acts on.
  Examples: an email address's or phone number's Remove (red), an identity server address's Share or a red Revoke,
  Complete for a pending verification, an ignored user's Unignore, a banned user's Unban (red), a spell check
  language's Remove (red), a ban list rule's Remove (red), a ban list's View rules and Unsubscribe (red).
- Removing an email address, a phone number or a room address asks in a 400px confirmation dialog instead of "Are you
  sure?" in the row (TL-SET-010, TL-SET-024).

**Data and interop:** None (local presentation only).

**Desktop reference:**

- Code: [ActionRowView.tsx](../packages/shared-components/src/telement/settings/ActionRowView/ActionRowView.tsx),
  [ActionRowView.module.css](../packages/shared-components/src/telement/settings/ActionRowView/ActionRowView.module.css),
  [SettingsRow.module.css](../packages/shared-components/src/telement/settings/SettingsRow.module.css),
  [\_common.pcss](../apps/web/res/css/_common.pcss) (`settingsRow`, `settingsRowText`, `settingsRowActions`)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › One-off and destructive
  buttons are text rows, A row's own buttons; decision log 2026-11-23, 2026-11-24, 2026-11-29.
- Unit: [ActionRowView.test.tsx](../packages/shared-components/src/telement/settings/ActionRowView/ActionRowView.test.tsx).
- Browser: [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "an accent row" ("keeps
  its label at 4.5:1 on the hover fill", "keeps its label at 4.1:1 on the pressed fill");
  [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "ignored users", "banned
  users", "the ban lists lab".
- Stories: Telement/Settings/ActionRowView: Critical, CriticalWithIcon, Accent, AccentWithStatus, Disabled, Navigation,
  Disclosure, DisclosureExpanded.

**Mobile notes:**

- iOS: `Button` rows in a `Form`, tinted with the accent; destructive ones with `role: .destructive`; rows that open a
  list are `NavigationLink`s with the system chevron; disclosures are `DisclosureGroup`s.
- Android: `ListItem`s with colored, semibold headline text; the ripple replaces the hover fill; a trailing chevron
  icon for navigation.
- Touch targets: keep rows at least 44pt on iOS and 48dp on Android.
- A row's Remove: keep the visible text button. iOS lists may add swipe-to-delete (`.swipeActions`) as a shortcut, but
  not instead of the button, which assistive technologies and discoverability need.
- Confirmations: iOS `alert` or `confirmationDialog` with a destructive button; Android `AlertDialog` with a red
  confirm button (TL-FND-037).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-006 Settings search

**What:** A "Search settings" field above the user settings tabs finds tabs, groups and settings in the current
language and opens the one chosen, scrolled into view and flashed, as Telegram's settings search does.

**Behavior:**

- The field is the shared 36px search pill (TL-FND-040), placeholder "Search settings", above the tabs at their width,
  the tabs 16px under it. In windows up to 1024px wide, where the tabs are only icons, it is a 36px round button with a
  "Search settings" tooltip; it opens a 220px field over what is beside it, on a floating surface, and becomes the
  button again on Escape in the empty field, after a choice, or when focus leaves.
- What it finds: every tab the dialog shows, by name, then the entries of `SETTINGS_SEARCH_INDEX` on those tabs. Each
  entry is `{tab, group?, label?, setting?}`: a group's label, a setting's label, or a setting key whose display name is
  the label, all read through translations at the time of the search. Search finds only what the index declares
  besides the tab names. Today the index has 88 entries, covering Account (Profile, Display name, Sign out, Account,
  Email addresses, Phone numbers, Deactivate account), Notifications, Appearance, Stickers, Sidebar, Preferences,
  Voice & video, Security & privacy, Encryption, Devices and Help & about; Keyboard, Labs and Ignored users are found
  only by their tab names. A unit test renders the tabs and fails when an indexed label no longer shows.
- Matching: the query is normalized and split into words (TL-FND-041); a target matches when every query word starts a
  word of its path (Tab › Group › Setting). Rank 0: the target's own label starts with the whole query; rank 1: every
  word starts a word of its own label; rank 2: the rest. Ties keep index order (tabs first). At most 50 results
  (`MAX_RESULTS`). Typing only spaces shows nothing; typing only punctuation has no words to match, so it shows "No
  results".
- Results: while the field has focus and text, a menu 4px under it with 12px corners and 32px rows without gaps, text
  16px from its edges; at least the field's width, growing with the longest result to min(480px, 80vw) and cutting
  longer ones short; it scrolls after 8.5 rows. Each row reads "Tab › Group › Setting", the tab and group in secondary
  text. The field is a combobox (`aria-expanded`, `aria-activedescendant`); the list is a listbox labelled "Settings
  found". The arrow keys and the pointer move one highlight (wrapping around), Enter or a click opens it. With no
  match, "No results" shows in the menu's place as a `role="status"`, not as an empty list.
- Escape empties the field; in an empty field it is left to the dialog, which closes (in the narrow button mode it
  first turns the field back into the button and returns focus to it).
- Choosing a tab's name only opens the tab. Choosing a group or a setting opens its tab, then waits up to 3s
  (`WAIT_MS`, polling every 100ms) for the setting to render, as some tabs load first. It scrolls the setting's row to
  the middle of the tab (smoothly, or at once under reduced motion), fills it with an accent tint for 2s
  (`FOUND_DURATION_MS`; the accent's step 500: #c1dbf4 in light, #a6cdf4 in light high contrast, #013f69 in dark,
  #034979 in dark high contrast, with the row's secondary, accent and red text a step deeper to stay readable on it)
  reaching 4px from the card's sides with an 8px radius, or the whole card for a group found by its label, and focuses
  its control
  (for Display name, the pencil after the hidden label). The tint flashes twice and then fades; under reduced motion it
  holds without animating and goes after 2s. Finding the same row again restarts the flash; finding another takes the
  first one's tint off. In forced colors the row is outlined in Highlight instead.
- The tint is the accent's, not the gray hover fill, because that gray is the pane's own color in light themes.
- Upstream Element has no settings search.

**Data and interop:** None (local presentation only).

**Settings:** Strings `telement|settings_search|placeholder` ("Search settings"), `|results` ("Settings found"),
`|no_results` ("No results"). Constants `MAX_RESULTS = 50`, `FOUND_DURATION_MS = 2000`, `WAIT_MS = 3000`.

**Desktop reference:**

- Code: [settingsSearchIndex.ts](../apps/web/src/telement/settings/settingsSearchIndex.ts),
  [settingsSearchTargets.ts](../apps/web/src/telement/settings/settingsSearchTargets.ts),
  [revealSetting.ts](../apps/web/src/telement/settings/revealSetting.ts),
  [SettingsSearchViewModel.ts](../apps/web/src/viewmodels/telement/settings/SettingsSearchViewModel.ts),
  [SettingsSearchView.tsx](../packages/shared-components/src/telement/settings/SettingsSearchView/SettingsSearchView.tsx),
  [\_SettingsSearch.pcss](../apps/web/res/css/telement/_SettingsSearch.pcss)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings search and exceptions; decision log
  2026-11-23, 2026-11-24.
- Unit: [settingsSearchIndex.test.tsx](../apps/web/src/telement/settings/settingsSearchIndex.test.tsx) ("names only
  strings and settings that exist", "on the tabs it names");
  [revealSetting.test.ts](../apps/web/src/telement/settings/revealSetting.test.ts) ("waits for the tab to show the
  setting, then scrolls to it, fills it for two seconds and focuses it", "gives up after three seconds");
  [SettingsSearchViewModel.test.ts](../apps/web/src/viewmodels/telement/settings/SettingsSearchViewModel.test.ts);
  [SettingsSearchView.test.tsx](../packages/shared-components/src/telement/settings/SettingsSearchView/SettingsSearchView.test.tsx);
  [UserSettingsDialog.test.tsx](../apps/web/src/components/views/dialogs/UserSettingsDialog.test.tsx) "searches the
  settings from a field above the tabs and opens the tab of what is chosen", "opens the search from a button where the
  tabs are only icons, and makes it the button again on Escape".
- Browser: [SettingsDialog.test.browser.ts](../apps/web/src/telement/SettingsDialog.test.browser.ts) "search";
  [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "a setting search opened".
- Stories: Telement/Settings/SettingsSearchView: Empty, WithResults, NoResults, Compact, CompactOpen.

**Mobile notes:**

- iOS: put the field at the top of the root Settings list (`.searchable`), where Telegram for iOS has its settings
  search. Show results as rows with the tab and group in secondary text; a tap pushes the tab, scrolls to the row
  (`ScrollViewReader.scrollTo(id, anchor: .center)`), tints it for 2s (no animation with Reduce Motion) and moves
  VoiceOver focus to its control (`AccessibilityFocusState`). Announce "No results" (`AccessibilityNotification`).
- Android: a search action in the Settings top app bar (Telegram for Android has one there) opening a `SearchBar`;
  scroll with `LazyListState.animateScrollToItem`, and announce "No results" through a polite live region.
- Desktop finds the row by its visible text; a port should give each index entry a stable id on its row instead, while
  keeping the same index, ranking, normalization and 50-result cap so that the same query finds the same settings.
- The narrow-window button mode has no mobile counterpart.
- The research didn't check whether Element X has a settings search.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-007 Settings render without layout shift

**What:** Settings show what the client already knows from their first frame, so nothing moves when the server
answers.

**Behavior:**

- The Account tab opens with the cached profile (display name and avatar from `OwnProfileStore`), the cached server
  capabilities (`m.change_password`, `m.3pid_changes`, `m.set_displayname`, `m.set_avatar_url`) and then refetches
  them; a missing capability means allowed, as the spec says.
- Email addresses, phone numbers and the account management page URL are loaded once as the client starts
  (`OwnAccount`), not each time the tab opens. Guests and low-bandwidth mode skip it; email and phone only load where
  `UIFeature.ThirdPartyID` is on. A reload keeps the previous list while loading and when it fails; the error state
  shows only when there is nothing to show.
- The message layout and font size previews show the user's own name and avatar from the start (upstream fetched the
  profile and filled them in).
- Preferences shows the current language before the list of languages loads, and the desktop app's spell check state
  as it last was (`mx_spell_check` in local storage, `{enabled, languages}`, on by default) until the desktop app
  answers; a change made meanwhile wins over the late answer.
- Voice & video opens with the media devices the app already listed, which Settings asks for as it opens; a browser
  that hides device names again keeps the last names (TL-SET-020).
- An avatar's thumbnail is used from the first render, so a photo never replaces the letter avatar after a moment.

**Data and interop:** Local storage `mx_spell_check` (desktop only). Server calls are Element's (`GET /account/3pid`,
the auth metadata's `account_management_uri`, `GET /capabilities`), only made at different times.

**Desktop reference:**

- Code: [OwnAccount.ts](../apps/web/src/telement/settings/OwnAccount.ts),
  [useOwnProfile.ts](../apps/web/src/telement/settings/useOwnProfile.ts),
  [Lifecycle.ts](../apps/web/src/Lifecycle.ts) (`OwnAccount.of(client).load()`),
  [AccountUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/AccountUserSettingsTab.tsx),
  [UserPersonalInfoSettings.tsx](../apps/web/src/components/views/settings/UserPersonalInfoSettings.tsx),
  [PreferencesUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/PreferencesUserSettingsTab.tsx),
  [mediaDevices.ts](../apps/web/src/telement/media/mediaDevices.ts)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › Nothing moves once the server
  answers; decision log 2026-11-24.
- Unit: [OwnAccount.test.ts](../apps/web/src/telement/settings/OwnAccount.test.ts);
  [AccountUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/AccountUserSettingsTab.test.tsx)
  "opens with the account management link the app already has, and without what it replaces", "opens with the profile
  text and controls of the capabilities the client already has";
  [PreferencesUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/PreferencesUserSettingsTab.test.tsx)
  "the spell check toggle", "should show the language from the first render, before the list of languages is loaded".
- Browser: [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "opens with a device's
  row as tall and in the same place as once the devices are known".

**Mobile notes:**

- Keep the same rule: render settings from the SDK's cached state (own profile, capabilities, account management URL)
  and refresh in the background, without spinners that change the layout. Prefetch the account page URL and the
  capabilities after login.
- Keep each row's identity stable across the refresh (SwiftUI `id`, Compose `key`) so that updates don't animate rows
  in and out.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-008 Settings button opens Settings; Quick settings removed

**What:** The gear at the bottom of the space panel opens Settings directly; Element's Quick settings popup and its
theme switcher are gone.

**Behavior:**

- The space panel's gear button, labelled "Settings" (beside its icon when the panel is expanded, as a tooltip when it
  is collapsed), opens the user settings dialog on its default tab.
- Removed: Element's "Quick settings" popup, which held "All settings", "Developer tools" (in developer mode) and the
  theme switcher (`QuickThemeSwitcher`). Themes are in Settings › Appearance (TL-SET-013); developer tools stay
  reachable with the `/devtools` command.
- The code is deleted, not hidden (TL-FND-002, TL-FND-018).

**Data and interop:** None (local presentation only).

**Desktop reference:**

- Code: [QuickSettingsButton.tsx](../apps/web/src/components/views/spaces/QuickSettingsButton.tsx); deleted
  `QuickThemeSwitcher.tsx`, `_QuickThemeSwitcher.pcss`, `DeveloperToolsOption.tsx`.
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings button; decision log 2026-11-11.
- Unit: [QuickSettingsButton.test.tsx](../apps/web/src/components/views/spaces/QuickSettingsButton.test.tsx).

**Mobile notes:**

- Reach Settings in one step from the app's root. Telegram for Android moved to a bottom bar with settings on
  2026-02-09 (research, section 4). Telegram for iOS has long had a Settings tab in its bottom bar, but the research
  couldn't confirm that bar's current tabs (research, section 5).
- Don't add a quick settings sheet or a theme switcher outside Appearance.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-009 Account profile header

**What:** The Account tab opens with a header like Telegram's settings: the photo, the name and the Matrix ID, a pencil
that turns the name into a field, and a red Sign out row ending the profile's card.

**Behavior:**

- Layout: a 64px photo 16px from the card's top and start, then 16px after it the display name as a 20px semibold
  title on one line (cut short with an ellipsis; the Matrix ID when there is no name), over the Matrix ID in 13px
  secondary text 2px under it, both centered on the photo. The Matrix ID breaks anywhere rather than running past the
  card and is followed 4px later by a 28px copy button ("Copy", then "Copied!") that doesn't make its line taller; the
  line is a group named "Username" for assistive technologies.
- The photo: round, with a 24px accent badge holding a 16px white camera in its corner, ringed 2px in the card's color.
  The badge ("Open avatar menu") opens a "Set profile picture" menu with "Upload file" and, when there is a photo,
  "Remove". Its hover fill is the accent's hovered step. The photo's focus ring follows its round shape. The photo
  control is disabled when the server forbids avatar changes (`m.set_avatar_url`).
- The user's status (the `feature_user_status` lab, `SetStatusView`) sits 16px under the Matrix ID.
- A 36px pencil with a 20px icon ends the header, tooltip "Edit name". A visually hidden "Display name" label sits just
  before it, so settings search finds the pencil (TL-SET-006). There is no pencil when the server forbids name changes
  (`m.set_displayname`).
- Editing: the pencil turns the name into Compound's in-place field labelled "Display name", with Save and Cancel
  buttons; focus moves into it with the caret at the end. Enter saves, or closes the field when nothing changed;
  Escape cancels without closing the dialog; leaving an unchanged field closes it. Focus goes back to the pencil when
  the field closes, except when focus itself left the field. While saving it says "Updating...". If saving fails the
  field stays, takes focus back and says "Unable to set display name" under it. After a save the new name shows at
  once (the Matrix ID for an empty name), before the server's echo arrives.
- The name follows profile changes from other devices; a name being typed is kept.
- "Manage account" (Element's primary button with its pop-out icon) shows under the header only when the homeserver
  has an account management page. A red "Sign out" row with its 20px icon ends the card, 16px under what is above it;
  it opens Element's sign-out dialog when keys need saving first (TL-SEC-004).
- Help under the card: "This is how you appear to others on the app.", or "Your account is managed separately by an
  identity provider and so some of your personal information can't be changed here." when the name or photo can't be
  changed.
- Right-to-left: the header mirrors. In a narrow dialog the name stays beside the photo, cut short.
- Upstream drew a 120px photo with an edit badge, an always-visible name field, the username in a separate copyable
  box under a "Username" label, and Sign out as an outlined red button.
- Room and space profile cards also put the photo at the card's start (TL-SET-023, TL-SET-025).

**Data and interop:** Element's: the display name through `PUT /_matrix/client/v3/profile/{userId}/displayname` and the
photo through a media upload then `PUT …/profile/{userId}/avatar_url`; the server updates the member events. Other
clients see a normal profile change.

**Settings:** Server capabilities `m.set_displayname` and `m.set_avatar_url` decide the pencil and the badge. String
`telement|profile_header|edit_name` ("Edit name").

**Desktop reference:**

- Code: [ProfileHeaderView.tsx](../packages/shared-components/src/telement/settings/ProfileHeaderView/ProfileHeaderView.tsx),
  [ProfileHeaderViewModel.ts](../apps/web/src/viewmodels/telement/settings/ProfileHeaderViewModel.ts),
  [UserProfileSettings.tsx](../apps/web/src/components/views/settings/UserProfileSettings.tsx),
  [AvatarSetting.tsx](../apps/web/src/components/views/settings/AvatarSetting.tsx)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › The account's profile;
  decision log 2026-11-24, 2026-11-29.
- Unit: [ProfileHeaderView.test.tsx](../packages/shared-components/src/telement/settings/ProfileHeaderView/ProfileHeaderView.test.tsx),
  [ProfileHeaderViewModel.test.ts](../apps/web/src/viewmodels/telement/settings/ProfileHeaderViewModel.test.ts),
  [UserProfileSettings.test.tsx](../apps/web/src/components/views/settings/UserProfileSettings.test.tsx),
  [AvatarSetting.test.tsx](../apps/web/src/components/views/settings/AvatarSetting.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "profiles" ("heads
  the account's card with its 64px photo 16px from the card's start and top, its badge 24px", "turns the name into a
  36px field, its label on its border, centered with the username on the photo", "ends the account's card with the Sign
  out row, 16px under the photo and 4px over the card's edge").
- Playwright: [account-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/account-user-settings-tab.spec.ts)
  "should be rendered properly" (@screenshot), "should support changing a display name", "should support adding and
  removing a profile picture".
- Stories: Telement/Settings/ProfileHeaderView: Default, Editing, EditingWithError, NameNotEditable, LongNames.

**Mobile notes:**

- Keep the header at the top of the root Settings screen. Telegram for iOS centers a large photo over the name and
  username with Edit in the navigation bar; Telegram for Android uses a collapsing header with the photo. Either is
  fine on phones, as long as the photo, name, Matrix ID with copy, the photo menu and Sign out are there.
- Photo menu: iOS `Menu` or `confirmationDialog` with Take Photo, Choose Photo (`PhotosPicker`) and Remove; Android a
  bottom sheet with Camera, Photo Picker (`PickVisualMedia`) and Remove.
- Name editing: inline as on desktop, or a pushed Edit screen with Save and Cancel; keep the same rules (no change
  closes, a failure keeps the field with its error).
- Copy the Matrix ID from a button and from a long-press context menu.
- The research didn't survey Element X's profile screens.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-010 Email addresses, phone numbers and account deletion

**What:** Email addresses and phone numbers are settings rows with a red Remove, added from a row that opens the form,
removed after a confirmation that says what removing does; Deactivate account is a red row alone on its card.

**Behavior:**

- Groups on the Account tab, under the profile (TL-SET-009), in Element's order: "Email addresses" and "Phone numbers"
  (only with `UIFeature.ThirdPartyID`, and hidden when the account has a management page and the server forbids
  changes), then "Account" with the password change form and "Set a new account password…" as help under its card
  (only while the server allows password changes, `m.change_password`), then Deactivate account (only with
  `UIFeature.Deactivate` and when the account has no management page).
- Each address is a 44px row: the address at the start (a phone number with a "+" added, as the server stores it
  without), a red Remove text button at its end. A long address breaks rather than running under the button. Buttons
  are disabled when the server forbids changes (`m.3pid_changes`).
- Adding: an accent row with a plus icon, "Add email address" or "Add phone number", opens the form (its field focused);
  the form has Cancel (outline) and Add (primary) buttons 8px apart, 16px under the card's top and 12px over its bottom.
  Cancel closes the form and returns focus to the row. While verifying, the new address shows as a 52px row with
  "Unverified" under it, over Element's instructions ("We've sent you an email to verify your address…" with Cancel and
  Continue; for a phone, the code field with Cancel and Continue).
- Removing asks in a 400px confirmation dialog titled "Remove %(email)s?" or "Remove %(phone)s?", saying "This email
  address will no longer be linked to your account. You won't be able to use it to reset your password." or "This phone
  number will no longer be linked to your account.", with Cancel and a red Remove (upstream asked "Are you sure?" in
  the row). An error opens Element's error dialog.
- The discovery lists of the identity server (Security & privacy) use the same rows with Share in the accent or Revoke
  in red, and show nothing when empty (TL-SEC-010).
- Deactivate account: a red "Deactivate account" row alone on its card, with "Deactivating your account is a permanent
  action — be careful!" as help under the card; the "Account management" heading over it is gone. The deactivation
  dialog's red action sits at its footer's end (TL-FND-037).

**Data and interop:** Element's: `GET /account/3pid`, `POST /account/3pid/add` (with user-interactive auth),
`POST /account/3pid/delete`, the request-token endpoints, `POST /account/deactivate`; capability `m.3pid_changes`.
Strings `telement|settings|remove_email_description`, `telement|settings|remove_msisdn_description`.

**Desktop reference:**

- Code: [AddRemoveThreepids.tsx](../apps/web/src/components/views/settings/AddRemoveThreepids.tsx),
  [UserPersonalInfoSettings.tsx](../apps/web/src/components/views/settings/UserPersonalInfoSettings.tsx),
  [AccountUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/AccountUserSettingsTab.tsx)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › A row's own buttons; decision
  log 2026-11-26, 2026-11-29; commits f83eb2b87e, cad5404c2c, 37a407634e, be528c5357, 156009cca1.
- Unit: [AddRemoveThreepids.test.tsx](../apps/web/src/components/views/settings/AddRemoveThreepids.test.tsx) "should
  open the form from its row, with the focus in its field, and give the focus back to the row", "should ask in the app's
  confirmation dialog, with Cancel and a red Remove";
  [AccountUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/AccountUserSettingsTab.test.tsx)
  "should draw Deactivate account as a red row alone on its card, without a label saying it again".
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "email addresses
  and phone numbers".
- Playwright: [account-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/account-user-settings-tab.spec.ts)
  "should display an error if the code is incorrect when adding a phone number".

**Mobile notes:**

- On homeservers using next-generation auth (TL-SEC-001) these are managed on the account page; offer "Manage account"
  opening it in `ASWebAuthenticationSession` (iOS) or Custom Tabs (Android), and hide the groups the server's
  capabilities forbid, as desktop does.
- Where they are shown: the same rows, a Remove text button, and the same confirmation text (iOS `alert` with a
  destructive Remove; Android `AlertDialog`).
- Deactivate account: a red row at the end of the account screen, with the warning as its footer.
- The research didn't check whether Element X manages email addresses, phone numbers or deactivation in the app.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-011 Notifications tab: Off, Silent, On

**What:** The notification grid's columns read Off, Silent and On, where On makes a sound; the tab's groups, targets and
actions are settings cards and rows.

**Behavior:**

- Column names: Off, Silent, On (2026-11-24). They are Element's push rule states relabeled: Off is `VectorState.Off`,
  Silent is `VectorState.On` (notify, no sound), On is `VectorState.Loud` (notify with sound). Upstream named them Off,
  On and Noisy.
- The grid's categories are group labels above their cards: "Global", "Mentions and keywords", "Other"; the column names
  are the card's first row, and each radio is named by its column. The keyword field sits 16px under the table, and
  the card ends 16px under the field or under the keyword chips.
- Order on the tab: the toggles' card; "Rooms with their own setting" (TL-SET-012); the Global, Mentions and keywords
  and Other cards; Notification targets; the room list activity toggles; Mark all as read. While account notifications
  are off (the `.m.rule.master` rule enabled), the toggles' card holds only its first toggle, and the exceptions row,
  the three cards and the targets are hidden.
- Toggles keep Element's labels: "Enable notifications for this account", "Enable notifications for this device",
  "Enable desktop notifications for this device", "Show message in desktop notification" (indented 24px and disabled
  while desktop notifications are off, keeping its value; upstream let it change), "Enable audible notifications for
  this device", and Element's "Enable email notifications for <address>" per email address; then, on a card of their
  own, "Show all activity in the room list (dots or number of unread messages)" with "Consider all new activity as an
  unread message" indented under it, and "In the Other threads tab, only show notifications".
- "Notification targets": the devices and emails that get push notifications are disabled value rows on a labelled
  card: the device's name (or the app's, without one) with the app's name at the end in secondary text. The group is
  hidden when there are none.
- "Mark all as read" is an accent text row alone on its card (upstream: a red filled button), disabled while it works.
  As upstream, it shows only while some room has unread messages.
- The labs notification settings (`feature_notification_settings2`) follow the same rules: the dependent toggles are
  indented, "Mark all as read" (accent) and "Reset to default settings" (red) are text rows one under the other, and the
  banner's link takes the accent's step for gray.

**Data and interop:** Push rules in the `m.push_rules` account data, written exactly as Element writes them; only the
labels changed, so Element Web and other clients show the same choices under their own names. Actions per state come
from upstream's rule definitions (`VectorPushRulesDefinitions`, built from `StandardActions` by
`NotificationUtils.encodeActions`, which adds `{"set_tweak": "highlight", "value": false}` to every action list that
notifies without highlighting). A rule whose state has no actions is disabled (`enabled: false`); otherwise its actions
are set and it is enabled. The same actions go to the rule's synced rules (`.m.rule.is_user_mention` with
`.m.rule.contains_user_name`, `.m.rule.is_room_mention` with `.m.rule.roomnotif`, the poll rules with the message
rules).

- Off: disabled for the mention rules, `.m.rule.invite_for_me`, `.m.rule.call` and `.m.rule.tombstone`;
  `["dont_notify"]` for `.m.rule.message`, `.m.rule.encrypted`, `.m.rule.room_one_to_one`,
  `.m.rule.encrypted_room_one_to_one` and `.m.rule.suppress_notices`.
- Silent (`VectorState.On`): `["notify", {"set_tweak": "highlight", "value": false}]`, except
  `.m.rule.suppress_notices`, which Silent disables.
- On (`VectorState.Loud`):
    - messages, encrypted messages, one-to-one rooms, invites and bot notices:
      `["notify", {"set_tweak": "sound", "value": "default"}, {"set_tweak": "highlight", "value": false}]`;
    - the user's display name and Matrix ID (`.m.rule.contains_display_name`, `.m.rule.contains_user_name`,
      `.m.rule.is_user_mention`): `["notify", {"set_tweak": "sound", "value": "default"}, {"set_tweak": "highlight"}]`;
    - `@room` (`.m.rule.roomnotif`, `.m.rule.is_room_mention`) and room upgrades (`.m.rule.tombstone`):
      `["notify", {"set_tweak": "highlight"}]`, with no sound;
    - calls (`.m.rule.call`):
      `["notify", {"set_tweak": "sound", "value": "ring"}, {"set_tweak": "highlight", "value": false}]`.
- Keywords are one `content` rule per keyword, changed together: Off disables them, Silent and On enable them with
  `PushRuleVectorState.actionsFor`'s actions (Silent as above; On with the default sound and a highlight).

Device-level settings stay local: `deviceNotificationsEnabled`, `notificationsEnabled`, `notificationBodyEnabled`,
`audioNotificationsEnabled`, `Notifications.showbold`, `Notifications.activityIsUnread`,
`Notifications.tac_only_notifications`. Email notifications are `email` pushers (`POST /pushers/set`), as in Element.

**Settings:** `notificationBodyEnabled` is disabled while `notificationsEnabled` is off
(`NotificationBodyEnabledController`). String `telement|settings|notification_silent` ("Silent").

**Desktop reference:**

- Code: [Notifications.tsx](../apps/web/src/components/views/settings/Notifications.tsx),
  [NotificationSettings2.tsx](../apps/web/src/components/views/settings/notifications/NotificationSettings2.tsx),
  [NotificationTargets.tsx](../apps/web/src/telement/settings/NotificationTargets.tsx),
  [NotificationControllers.ts](../apps/web/src/settings/controllers/NotificationControllers.ts),
  [StandardActions.ts](../apps/web/src/notifications/StandardActions.ts) (upstream)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs; decision log 2026-11-23,
  2026-11-24.
- Unit: [Notifications.test.tsx](../apps/web/src/components/views/settings/Notifications.test.tsx) "names the columns
  Off, Silent and On, as each radio", "disables Show message in desktop notification, indented under desktop
  notifications, while they are off", "notification targets", "offers to mark everything read as an accent text row
  alone on its card";
  [NotificationSettings2.test.tsx](../apps/web/src/components/views/settings/notifications/NotificationSettings2.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "the user
  Notifications tab"; [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts)
  "notification targets".
- Playwright:
  [notifications-settings-2-tab.spec.ts](../apps/web/playwright/e2e/settings/notifications/notifications-settings-2-tab.spec.ts).

**Mobile notes:**

- Silent maps to a notification without sound (iOS: no `sound` on the `UNNotificationContent` the Notification Service
  Extension builds; Android: a silent notification channel), On to one with the default sound. The sound tweak in the
  rule's actions decides which.
- Write rules exactly as Element does, so Element Web and Telement Desktop show the same states. Element X presents
  notifications as defaults per chat type (all messages or mentions and keywords) instead of this grid (not confirmed in
  the research); a port may keep Element X's screen as long as what it writes matches.
- "Show message in desktop notification" maps to hiding message content in notifications (iOS: a generic body;
  Android: `VISIBILITY_PRIVATE` with a public version).
- Telegram's mobile apps group this as "Notifications and Sounds" with per-category switches and Exceptions.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-012 Rooms with their own notification setting

**What:** Telegram's notification Exceptions: a row on the Notifications tab lists the rooms whose notification level
isn't the default, so a muted room can be found and unmuted again.

**Behavior:**

- The row: "Rooms with their own setting" (default kind, right chevron), with the number of such rooms at its end,
  alone on its card. It shows only while at least one joined room that isn't a space has a level other than the
  default, and while account notifications are on. It recounts when push rules change and when rooms are joined or
  left.
- It opens a 640px dialog with the same title, listing the rooms sorted by name (`Intl.Collator`), each a 52px value row
  with its 36px room avatar, its name and its level at the end. The level menu offers Default (`all_messages`), All
  messages (`all_messages_loud`), Mentions and keywords (`mentions_only`) and Mute (`mute`), the same choices as the
  room's settings and the room list's Notifications submenu (TL-LST-014). A change applies at once.
- A room set back to Default stays in the list until the dialog closes, so the list doesn't move under the pointer.
- Upstream Element has no such list.

**Data and interop:** Element's per-room push rules in `m.push_rules`: Mute is an `override` rule with id = room ID, an
`event_match` condition on `room_id`, and `["dont_notify"]`; Mentions and keywords is a `room` rule with
`["dont_notify"]`; All messages is a `room` rule with `["notify", {"set_tweak": "sound", "value": "default"}]`; Default
removes them. Other clients see the same per-room settings.

**Settings:** String `telement|settings|notification_exceptions` ("Rooms with their own setting").

**Desktop reference:**

- Code: [RoomNotificationExceptionsRow.tsx](../apps/web/src/telement/settings/RoomNotificationExceptionsRow.tsx),
  [RoomNotificationExceptionsDialog.tsx](../apps/web/src/telement/settings/RoomNotificationExceptionsDialog.tsx),
  [RoomNotifs.ts](../apps/web/src/RoomNotifs.ts) (upstream)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings search and exceptions; decision log
  2026-11-23.
- Unit: [RoomNotificationExceptions.test.tsx](../apps/web/src/telement/settings/RoomNotificationExceptions.test.tsx)
  "lists the joined rooms whose level isn't the default, by name", "shows how many there are on a row that opens their
  list", "counts again when the push rules change, and goes when no room has a level of its own", "lists each room with
  its level as a value to change in place".

**Mobile notes:**

- iOS: a `NavigationLink` row with the count as its value, pushing a list of rooms with a `Picker` (menu style) per
  room. Android: a `ListItem` with a trailing count and chevron, opening a screen of rooms with a dropdown per room.
- Keep rooms set back to Default listed until the screen closes.
- Telegram's mobile apps keep Exceptions per category (private chats, groups, channels) with "Add an exception";
  Telement has one list and no add button, as rooms get their level from their own menus.
- Element X's default notification settings may list chats with custom settings (not confirmed in the research); reuse
  that if it fits.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-013 Appearance tab

**What:** Appearance holds the theme, the chat wallpaper, the message layout, the font size, advanced options and the
image size, with every choice a card or pill that is clickable all over.

**Behavior:**

- Groups in order: Theme; Chat wallpaper (TL-SET-015); Message layout; the font size slider (TL-SET-014), without a
  group label as its row is labelled; "Show advanced" / "Hide advanced" as an accent text row (with `aria-expanded`,
  only with `UIFeature.AdvancedSettings`) revealing "Use bundled emoji font", "Use a system font" and "System font
  name"; Image size in the timeline.
- Theme: "Match system theme" toggle (where the system has a theme), then pills for Light, Dark and High contrast (the
  light high contrast theme). Each pill is 44px with the 20px radio 12px from its top, bottom and start and the label
  12px after it; the whole pill is the control. As upstream, each pill is drawn in the colors of the theme it offers
  (the Dark pill is dark in the light theme), and the pills are disabled while Match system theme is on.
- Message layout: three cards one under another, 16px apart, each spanning the group's card: Modern (group), Message
  bubbles (bubble) and IRC (experimental). Each card has a 44px header (radio 12px from its top and start, then the
  name, a 1px line under it) over a preview message ("Hey you. You're the best!") drawn with the user's own name and
  photo from the first render, the user's own bubble at the end in the bubble layout. "Show compact text and messages"
  follows, disabled while another layout is chosen; its hint "Modern layout must be selected to use this feature."
  shows only then, in secondary text, 5.2:1 on the light card and 4.65:1 on the dark one (upstream always showed it,
  in Compound's disabled gray, under 4.5:1; decision log 2026-12-17).
- Image size in the timeline: two equal cards side by side (Default and Large), drawn like the layouts' cards: a 44px
  header over a drawing of the size (upstream: two radios under drawings).
- Theme pills, layout cards and image size cards are clickable all over and take the rows' hover and pressed fills over
  their own, none while disabled; the keyboard ring goes around the whole card, 1px outside it, not around the radio.
  Unselected ones are outlined 1px in Compound's darker outline gray (`border-interactive-primary`, 3:1 or more against
  the card); the selected one has a 2px accent ring over its edge. Layout and image size cards are rounded 8px.
- Switching theme repaints in one frame (TL-FND-046).

**Data and interop:** Element's settings, written at Element's levels: `theme` and `layout` at the device level (read
from the account if another client set them there), `use_system_theme` and `useCompactLayout` device,
`Images.size` account. Telement changed the `layout` default to bubble (TL-SET-026).

**Settings:** `theme` (light, dark, light-high-contrast; default light), `use_system_theme` (default true), `layout`
(default bubble in Telement), `useCompactLayout`, `Images.size` (normal, large), `useBundledEmojiFont`,
`useSystemFont`, `systemFont`.

**Desktop reference:**

- Code: [AppearanceUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/AppearanceUserSettingsTab.tsx),
  [ThemeChoicePanel.tsx](../apps/web/src/components/views/settings/ThemeChoicePanel.tsx),
  [LayoutSwitcher.tsx](../apps/web/src/components/views/settings/LayoutSwitcher.tsx),
  [ImageSizePanel.tsx](../apps/web/src/components/views/settings/ImageSizePanel.tsx),
  [\_common.pcss](../apps/web/res/css/_common.pcss) (`choiceCard`, `selectedChoiceRing`)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › Choices in settings;
  [Radius and spacing](../TELEMENT.md#radius-and-spacing); decision log 2026-11-20, 2026-11-24, 2026-12-17 ("The
  compact layout's switch stays, disabled, with its hint in the secondary text"); commits 81e039b43c,
  55aa0ad417, 23bff87e7f, 2995125f15.
- Unit: [ThemeChoicePanel.test.tsx](../apps/web/src/components/views/settings/ThemeChoicePanel.test.tsx),
  [LayoutSwitcher.test.tsx](../apps/web/src/components/views/settings/LayoutSwitcher.test.tsx),
  [ImageSizePanel.test.tsx](../apps/web/src/components/views/settings/ImageSizePanel.test.tsx).
- Browser: [LayoutSwitcher.test.browser.ts](../apps/web/src/components/views/settings/LayoutSwitcher.test.browser.ts);
  [SettingsDialog.test.browser.ts](../apps/web/src/telement/SettingsDialog.test.browser.ts) "theme choices";
  [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "the Appearance tab" ("draws
  the layouts and the image sizes as the same cards: 1px outlines rounded by 8 under a 44px header", "writes why the
  compact layout is off in the secondary text, at 4.5:1 on the card, not the disabled gray").
- Playwright:
  [appearance-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/appearance-user-settings-tab/appearance-user-settings-tab.spec.ts)
  "should be rendered properly" (@screenshot);
  [theme-choice-panel.spec.ts](../apps/web/playwright/e2e/settings/appearance-user-settings-tab/theme-choice-panel.spec.ts);
  [message-layout-panel.spec.ts](../apps/web/playwright/e2e/settings/appearance-user-settings-tab/message-layout-panel.spec.ts)
  "should change the message layout from modern to bubble" (@screenshot; its bubble screenshot shows the hint in the
  secondary text).

**Mobile notes:**

- Theme: System, Light, Dark and High contrast as a segmented or card choice (iOS: follow `colorScheme` and Increase
  Contrast while System is on; Android: `isSystemInDarkTheme()` and the high contrast setting). Telegram's mobile apps
  show theme previews as tappable cards, close to Telement's pills and cards.
- Message layout: on phones offer bubbles as the default; whether Modern and IRC layouts are worth porting is a
  product call (the bubble layout is Telement's own and the wallpaper needs it). Element X's timelines draw message
  bubbles (research, section 1.4); the research doesn't say whether they offer any other layout.
- Image size: keep Default and Large as two cards if the timeline supports both.
- "Use a system font" and the bundled emoji font are desktop concerns; mobile uses the system fonts and emoji.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-014 Font size slider

**What:** The font size is Telegram's Text Size slider between a small and a large "A", over a preview message, applied
when the slider is let go.

**Behavior:**

- A slider row (`SliderRowView`): "Font size" at the start and the value at the end in secondary text with digits of
  one width, over a slider across the card between a small "A" (13px) and a large "A" (20px) in secondary text.
- Steps, in px: 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36 (`FONT_SIZES`, 19 steps).
  The browser's default size is labelled "%(fontSize)s (default)", such as "16 (default)".
- Dragging shows each step in the row's value and scales only the preview message (CSS zoom = shown size / applied
  size); the app takes the size where the slider is let go, or after a key moves it. The arrow keys, Page Up, Page Down,
  Home and End move it (the native range input). Letting go where it was applies nothing. If applying fails the slider
  returns to the applied size. A size set elsewhere moves the slider.
- A size that isn't a step, such as one an older version set, keeps its value and shows the slider at the nearest step
  until the user moves it.
- The track is 4px and pill-shaped: accent up to the 16px accent thumb (hovered: the accent's hovered step), the
  off-switch gray after it. Screen readers read the value text (`aria-valuetext`).
- The preview is a message in the current layout with the user's name and photo, the user's own bubble at the card's
  end in the bubble layout, rounded 8px like the layout cards.
- It replaced Element's dropdown of sizes; Element's "Use custom size" switch (`useCustomFontSize`) is removed.

**Data and interop:** None beyond the device: `fontSizeDelta` (device level) = chosen size − the browser's default
size; never synced.

**Settings:** `fontSizeDelta` (device, default 0). Removed: `useCustomFontSize`.

**Desktop reference:**

- Code: [FontSizeViewModel.ts](../apps/web/src/viewmodels/telement/settings/FontSizeViewModel.ts),
  [SliderRowView.tsx](../packages/shared-components/src/telement/settings/SliderRowView/SliderRowView.tsx),
  [FontScalingPanel.tsx](../apps/web/src/components/views/settings/FontScalingPanel.tsx),
  [FontWatcher.ts](../apps/web/src/settings/watchers/FontWatcher.ts)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › The font size; decision log
  2026-11-24.
- Unit: [FontSizeViewModel.test.ts](../apps/web/src/viewmodels/telement/settings/FontSizeViewModel.test.ts) ("has a
  step for every size the dropdown had", "shows a size that has no step, such as one an older version set, at the
  nearest one", "applies the size it is let go at, and drops the preview's scale once the app's text has it");
  [SliderRowView.test.tsx](../packages/shared-components/src/telement/settings/SliderRowView/SliderRowView.test.tsx);
  [FontScalingPanel.test.tsx](../apps/web/src/components/views/settings/FontScalingPanel.test.tsx).
- Browser: [FontScalingPanel.test.browser.ts](../apps/web/src/components/views/settings/FontScalingPanel.test.browser.ts)
  "The font size preview".
- Stories: Telement/Settings/SliderRowView: Default, WithEnds, AtTheStart, AtTheEnd.

**Mobile notes:**

- Follow the system text size first (iOS Dynamic Type, Android font scale) and treat the slider as an in-app factor on
  top of it, stored per device. Telegram for iOS has a Text Size slider with a small and a large "A" and an option to
  use the system size; Telegram for Android has a message text size slider in Chat Settings.
- iOS `Slider` with `step`, `minimumValueLabel` and `maximumValueLabel`; Android Material 3 `Slider` with `steps`. Apply
  on release (`onEditingChanged` false; `onValueChangeFinished`), scaling only the preview while dragging.
- The 19 desktop steps are px of the web root size; on mobile use the same number of steps around the system size, or
  map 16px to the system's default.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-015 Chat wallpaper picker

**What:** Settings › Appearance › Chat wallpaper offers six wallpapers as tiles previewing each in the current theme;
None is the default, and the choice is kept per device.

**Behavior:**

- Group label "Chat wallpaper", help under the card: "Behind the messages in every chat, in the message bubbles layout.
  Each one has a light and a dark version."
- Tiles, in order: Blue, Meadow, Lavender, Peach, Pattern only, None. Each tile is 84px wide: a 112px preview with 8px
  corners and the name under it, 8px apart; tiles 12px apart in a row, rows 16px apart.
- The previews draw each wallpaper as the timeline would in the current theme, on the timeline's own color (in dark
  Settings too), with the pattern tile at 320px so several doodles show; a hairline keeps a pale preview apart from the
  card. None shows a 28px block icon in the tertiary icon color.
- It is one radio group named "Chat wallpaper"; each tile holds a visually hidden radio, so arrow keys move the choice.
  The chosen tile has a 2px accent outline 2px outside the preview and a 20px accent check ringed in white in its
  corner; the keyboard ring goes around the whole tile, clear of the chosen ring.
- Choosing applies at once (optimistic, put back on failure) and follows changes made elsewhere on the device.
- The default None changes nothing until the user picks one.
- Wallpapers show only in the message bubbles layout and never in high contrast or forced colors; how they are drawn,
  their motion and readability are TL-TML-031 and TL-TML-032.
- Per-chat wallpapers are not built; they would need a Telement account data event.

**Data and interop:** None (local presentation only): a device setting, not synced; other clients and other devices
don't see it. Preset colors, in `presets.ts` (light: four gradient colors blended with the pattern at strength 0.5;
dark: the pattern cut out of a fill so the doodles show the gradient at 0.7):

- Blue: light #d9e8f7, #9fc3ea, #c9def3, #b4cbe9; dark #1c3a5c, #2b5784, #12263d, #3d6a97 on the page color.
- Meadow (Telegram's default): light #dbddbb, #6ba587, #d5d88d, #88b884; dark #4f5bd5, #962fbf, #dd6cb9, #fec496 on
  #000000 at 0.5.
- Lavender: light #e6def6, #c4b3ec, #ddd2f3, #b9a6e8; dark #3a2d5c, #5a4390, #241b3d, #6d58a8 on the page color.
- Peach: light #fbe3d0, #f2bc9b, #f8d8c3, #eeaa86; dark #5c3a2d, #8f5a43, #3d241b, #a86d58 on the page color.
- Pattern only: the page color with the pattern in #000000 at 0.07 (light) or #ffffff at 0.05 (dark).

The pattern is Telegram Web A's `pattern.svg` under GPL-3.0-or-later with a notice (TL-TML-031).

**Settings:** `ChatWallpaper.preset` (device level only, default `none`; values `blue`, `meadow`, `lavender`, `peach`,
`pattern`, `none`; any other stored value reads as `none`). Strings `telement|settings|chat_wallpaper`,
`telement|settings|chat_wallpaper_description`, `telement|wallpaper|*`.

**Desktop reference:**

- Code: [presets.ts](../packages/shared-components/src/telement/wallpaper/presets.ts) (`CHAT_WALLPAPER_PRESET_IDS`,
  `CHAT_WALLPAPER_PRESETS`),
  [ChatWallpaperPickerView.tsx](../packages/shared-components/src/telement/wallpaper/ChatWallpaperPickerView/ChatWallpaperPickerView.tsx),
  [ChatWallpaperPanel.tsx](../apps/web/src/telement/settings/ChatWallpaperPanel.tsx),
  [ChatWallpaperPickerViewModel.ts](../apps/web/src/viewmodels/telement/settings/ChatWallpaperPickerViewModel.ts),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`ChatWallpaper.preset`)
- TELEMENT.md: [Chat wallpapers](../TELEMENT.md#chat-wallpapers); decision log 2026-12-02.
- Unit: [ChatWallpaperPickerView.test.tsx](../packages/shared-components/src/telement/wallpaper/ChatWallpaperPickerView/ChatWallpaperPickerView.test.tsx),
  [presets.test.ts](../packages/shared-components/src/telement/wallpaper/presets.test.ts),
  [ChatWallpaperPickerViewModel.test.ts](../apps/web/src/viewmodels/telement/settings/ChatWallpaperPickerViewModel.test.ts).
- Browser: [ChatWallpaper.test.browser.ts](../apps/web/src/telement/ChatWallpaper.test.browser.ts).
- Playwright: [wallpapers.spec.ts](../apps/web/playwright/e2e/wallpapers/wallpapers.spec.ts) "are off until one is
  chosen in Settings, and then drawn behind the room and its threads".
- Stories: Telement/Settings/ChatWallpaperPickerView: Default, BlueChosen, Dark.

**Mobile notes:**

- A row "Chat wallpaper" with the chosen name as its value, pushing a grid of the six tiles (iOS `LazyVGrid`; Android
  `LazyVerticalGrid`), each previewing the wallpaper in the current theme; or the tiles inline in a horizontal scroller
  on the Appearance screen. Telegram's mobile apps push a wallpaper grid from Chat Settings or Appearance.
- Keep it a single-choice group for accessibility (iOS `.accessibilityAddTraits(.isSelected)` on the chosen tile;
  Android `Modifier.selectable` with `Role.RadioButton` inside `selectableGroup()`).
- Store it per device (iOS `UserDefaults`, Android DataStore) under the same name and values.
- The research found no wallpaper code in Element X (section 1.4; section 5 notes the search may have missed some).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-016 Custom and legacy themes removed

**What:** Only Telement's light, dark and light high contrast themes (and matching the system) remain; Element's custom
themes and its legacy light and dark themes are gone.

**Behavior:**

- Themes offered: Light (`light`), Dark (`dark`), High contrast (`light-high-contrast`), plus "Match system theme".
  With the system asking for more contrast, light becomes light high contrast and dark uses Compound's dark high
  contrast class, as upstream.
- Removed on 2026-12-15: custom themes from config (`setting_defaults.custom_themes`) and the developer tools' Custom
  themes page, and the `legacy-light` and `legacy-dark` themes they were built on.
- An account or device whose `theme` names a theme that no longer exists (`custom-<name>`, `legacy-light`,
  `legacy-dark`) gets the light theme (`DEFAULT_THEME`); nothing is rewritten.

**Data and interop:** The `theme` setting may come from `im.vector.web.settings` if Element Web wrote it there; Element
Web on the same account can still pick a custom theme, which Telement shows as light. Telement never writes the removed
values.

**Settings:** Removed `custom_themes`. `theme` values: `light`, `dark`, `light-high-contrast`; fallback `light`.

**Desktop reference:**

- Code: [theme.ts](../apps/web/src/theme.ts),
  [ThemeController.ts](../apps/web/src/settings/controllers/ThemeController.ts),
  [ThemeWatcher.ts](../apps/web/src/settings/watchers/ThemeWatcher.ts); deleted `res/themes/legacy-*`, `light-custom`,
  `dark-custom`, `components/views/dialogs/devtools/CustomThemes.tsx`, `viewmodels/devtools/CustomThemesViewModel.ts`,
  shared-components `devtools/CustomThemesView`.
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › Themes; decision log
  2026-11-17, 2026-12-15.
- Unit: [ThemeController.test.ts](../apps/web/src/settings/controllers/ThemeController.test.ts),
  [theme.test.ts](../apps/web/src/theme.test.ts) "should return the themes without the high contrast one".

**Mobile notes:**

- Offer only System, Light, Dark and High contrast. Read the same `theme` key when the port reads Element's account
  settings, and treat unknown values as light.
- Don't port custom themes.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-017 Settings › Stickers tab

**What:** A Stickers tab after Appearance, like Telegram's Stickers and Emoji settings: suggestion and looping switches,
then the user's sticker packs with Create, two import rows, and reordering.

**Behavior:**

- Groups: "Suggestions" with "Suggest stickers by emoji" and its help "Shows your matching stickers above the composer
  while you type emoji."; "Animation" with "Loop animated stickers", off and disabled under reduced motion with "Off
  while your system is set to reduce motion." (TL-FND-053); "Sticker packs" with the help "Drag a pack to change its
  place in the Stickers tab."
- The pack list card starts with rows, one under another:
    - "Create a pack", an accent row with a plus icon, opening the pack editor (TL-STK-011).
    - "Import from your Telegram account" with "Sign in to import your stickers and saved GIFs." under it, only in the
      desktop app where the media helper and Telegram credentials make it available (TL-TGM-001).
    - "Import a zip from @stickerszipbot" with "Send a sticker to @stickerszipbot in Telegram, then import the zip it
      sends you.", the bot's name an external link to https://t.me/stickerszipbot; the row picks a `.zip`
      (TL-TGM-005). The import rows' labels are accent buttons with a download icon.
- Each pack is a 52px row with a 36px icon (round for a room's pack, as avatars are; a sticker placeholder when it
  can't be read), its name and a second line: "24 stickers", "10 stickers · From Ana" for a copy or a pack in another
  room, or "This pack is in a room you're not in." for one that can't be read. Clicking a pack the user made opens the
  editor; another pack opens its preview sheet (TL-STK-008); an unreadable one doesn't open.
- The text button at a pack's end: Delete (red, the user's own packs, after a confirmation), Remove (others' packs,
  copies, unreadable packs; a toast, no confirmation), or "Move to Telement's packs" for the legacy pack (shown as
  "From other apps"; TL-STK-006). It is disabled while its action runs, and only one action runs at a time. Its name for
  screen readers is the action and the pack's name.
- Reordering: drag a pack, or move the focused pack with Alt and the up or down arrow (TL-FND-052). The new order shows
  at once and is written to the account data; on failure the old order comes back with "Couldn't move the pack". The
  legacy pack doesn't move.
- The Stickers tab of the composer drawer shows the packs in this order (TL-STK-003).

**Data and interop:** Reordering writes MSC4377 order strings (`com.enovale.msc4377.order`, zero-padded indexes) into
both enabled-pack lists, `m.image_pack.rooms` and `im.ponies.emote_rooms`, keeping other keys (TL-DAT-002, P0). The
switches are account settings in `im.vector.web.settings`.

**Settings:** `Stickers.suggestByEmoji` (account, default true); `Stickers.loopAnimated` (account, default true, forced
off under reduced motion).

**Desktop reference:**

- Code: [StickersUserSettingsTab.tsx](../apps/web/src/telement/settings/StickersUserSettingsTab.tsx),
  [StickerPacksSettingsViewModel.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.ts),
  [StickerPackListView.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.tsx)
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) › Settings › Stickers; decision log 2026-11-30,
  2026-12-01, 2026-12-07.
- Unit: [StickerPacksSettingsViewModel.test.ts](../apps/web/src/viewmodels/telement/stickers/StickerPacksSettingsViewModel.test.ts),
  [StickerPackListView.test.tsx](../packages/shared-components/src/telement/stickers/StickerPackListView/StickerPackListView.test.tsx).
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts) "imports the Telegram bot's zip
  from Settings, reviews it in the editor, and sends its video sticker".
- Stories: Telement/Stickers/StickerPackListView: Default, UnavailableAndLegacy, RoomPacksEditable, RoomPacksReadOnly,
  RoomWithoutPacks.

**Mobile notes:**

- A "Stickers" row on the root Settings screen pushing this screen. Reorder in edit mode with drag handles (iOS `List`
  with `.onMove` in `EditMode`; Android a reorderable `LazyColumn`), and offer Move up and Move down as accessibility
  actions (iOS `accessibilityAction(named:)`, Android `CustomAccessibilityAction`) in place of Alt and the arrows.
- Telegram's mobile apps reorder sticker sets the same way, and their "Suggest stickers by emoji" has three values (all
  sets, my sets, none); Telement keeps one switch.
- The account-import row is desktop-only (it needs the desktop media helper); the zip import can use the system file
  picker (iOS `fileImporter` with `.zip`; Android `OpenDocument`).
- matrix-rust-sdk's `set_image_pack_enabled_globally` may not write the legacy list or keep MSC4377 order (research,
  section 2); until that is confirmed, write both lists through `set_account_data` as TL-DAT-002 describes.
- Element X iOS lists a room's emoji and sticker packs and sends stickers from them, Element X Android has no
  image-pack code, and the research found no pack creation or editing in either app (research, section 1.4).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-018 Sidebar tab

**What:** The spaces to show in the space bar are switches like every other on/off setting, and "Show all rooms" lives
only here, indented under Home.

**Behavior:**

- One group, "Spaces to show", with Element's help under the card ("Spaces are ways to group rooms and people.
  Alongside the spaces you're in, you can use some pre-built ones too.").
- Switches, each described under its label:
    - Home, with the space bar's home icon at the start of its label: "Home is useful for getting an overview of
      everything." As upstream, it can't be turned off while on (shown disabled).
    - "Show all rooms", indented 24px under Home and disabled while Home is off: "Show all your rooms in Home, even if
      they're in a space."
    - "Rooms outside of a space", with the space bar's room icon: "Group all your rooms that aren't part of a space in
      one place."
    - "Video rooms and conferences", with the space bar's video call icon, only with the `feature_video_rooms` lab.
- Upstream drew checkboxes. This Element release has no Favourites or People meta-spaces, so neither has a switch.
- "Show all rooms in Home" is no longer in Preferences or anywhere else (TL-SET-019).

**Data and interop:** Element's account settings in `im.vector.web.settings`: `Spaces.enabledMetaSpaces`
(`{"home-space": true, "orphans-space": …, "video-rooms-space": …}`, default `{"home-space": true}`) and
`Spaces.allRoomsInHome` (default false).

**Settings:** `Spaces.enabledMetaSpaces`, `Spaces.allRoomsInHome` (account).

**Desktop reference:**

- Code: [SidebarUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/SidebarUserSettingsTab.tsx),
  [\_SidebarUserSettingsTab.pcss](../apps/web/res/css/views/settings/tabs/user/_SidebarUserSettingsTab.pcss)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Sidebar, Preferences; decision log 2026-11-19.
- Unit: [SidebarUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/SidebarUserSettingsTab.test.tsx)
  "shows every space as a switch, described by what it shows, like every other on/off setting", "starts the label of
  each space's switch with the space's icon, as the space bar draws it".
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "indents Show all
  rooms under Home's toggle in the Sidebar tab".

**Mobile notes:**

- Phones have no space bar. Element X shows spaces as a tab and a chat list filter (research, section 1.4). Map "Show
  all rooms" to whether the unfiltered chat list includes rooms that are in spaces, and "Rooms outside of a space" to a
  filter or space entry; read and write the same account settings so desktop and mobile agree.
- If none of this applies to the port's navigation, leave the screen out but keep the stored values untouched.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-019 Preferences tab

**What:** Preferences keeps Element's settings in tidier groups: language and the time zone as value rows, the desktop
app's start-up and window toggles together, Ctrl/Cmd+Enter with the shortcuts, and privacy moved to Security & privacy.

**Behavior:**

- Groups in order:
    - Language: "Application language" as a value row listing each language in its own name, its menu also finding a
      language by its name in the user's language; "Allow spell check" and, except on macOS, the spell check languages
      as 44px rows with a red Remove (desktop only). The reload hint "The app will reload after selecting another
      language" is help under the card. Choosing a language reloads the app.
    - Start-up and window behaviour (desktop only, shown when any of its settings can be set): "Open Telement when you
      log in to your computer" (a dropdown labelled above: Yes, No, Minimised), "Show tray icon and minimise window to
      it on close", "Enable hardware acceleration (restart Telement to take effect)", "Prevent the window contents from
      being captured by other apps", "Always show the window menu bar" (Windows and Linux), "Warn before quitting".
      Upstream had the start-up dropdown here and the other toggles under General.
    - Room list: shown only when its list of settings isn't empty; it is empty now (TL-SET-026).
    - Keyboard shortcuts: Ctrl/Cmd+Enter to send (moved from Composer), with Element's link to the Keyboard tab as help.
      Upstream's "Use Ctrl + F to search timeline" is removed (TL-SET-026).
    - Displaying time: "Time zone" (upstream "Set timezone") as a value row ("Browser default (<zone>)" first, stored
      as an empty `userTimezone`, then every IANA time zone by its id; filtered by search as a long menu), then "Show
      timestamps in 12 hour format". "Always show message timestamps" is removed. "Publish time zone on public profile"
      moved to Security & privacy.
    - Composer, Code blocks, Link previews (encrypted rooms' previews indented under "Enable previews"), Images, GIFs
      and videos ("Autoplay GIFs", "Autoplay video messages"; TL-SET-026), Timeline, Room directory: Element's
      settings, minus the removed ones.
    - Advanced (upstream "General"): "Prompt before sending invites to potentially invalid matrix IDs", the autocomplete
      delay and the two read marker lifetime fields.
- Removed groups: Spaces (it held only "Show all rooms in Home", now only in Sidebar), Presence (moved to Security &
  privacy), Moderation and safety (moved to Security & privacy).

**Data and interop:** Element's settings and levels, unchanged. `language` (device), `userTimezone` (device);
desktop toggles at the platform level (stored by Telement Desktop, not in the web app). Spell check state cached in
`mx_spell_check` (TL-SET-007).

**Settings:** Desktop: `Electron.autoLaunch` (`enabled`, `minimised`, `disabled`; default `disabled`),
`Electron.showTrayIcon` (true), `Electron.enableHardwareAcceleration` (true), `Electron.enableContentProtection`
(false), `Electron.alwaysShowMenuBar` (false), `Electron.warnBeforeExit` (true), all `SettingLevel.PLATFORM`.

**Desktop reference:**

- Code: [PreferencesUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/PreferencesUserSettingsTab.tsx)
  (`DESKTOP_SETTINGS`, `ROOM_LIST_SETTINGS`, `KEYBINDINGS_SETTINGS`),
  [SpellCheckSettings.tsx](../apps/web/src/components/views/settings/SpellCheckSettings.tsx),
  [settings.ts](../apps/desktop/src/settings.ts)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Preferences; decision log 2026-11-19, 2026-11-23.
- Unit: [PreferencesUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/PreferencesUserSettingsTab.test.tsx)
  "shows the language and the time zone as value rows, the label at the start and the value at the end", "finds a
  language by its own name and by its name in the user's language", "groups" ("puts the desktop app's toggles under
  Start-up and window behaviour, shown when any of them can be set", "puts sending with Ctrl + Enter under Keyboard
  shortcuts rather than Composer", "calls the last group Advanced, and leaves privacy to the Security & privacy tab"),
  "leaves showing all rooms in Home to the Sidebar tab, where the other spaces to show are";
  [SpellCheckSettings.test.tsx](../apps/web/src/components/views/settings/SpellCheckSettings.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "spell check
  languages"; [SettingsContent.test.browser.ts](../apps/web/src/telement/SettingsContent.test.browser.ts) "puts a
  labelled settings dropdown, such as the desktop app's start-up one, 8px under its label".
- Playwright: [preferences-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/preferences-user-settings-tab.spec.ts)
  "should be able to change the timezone".

**Mobile notes:**

- Language: prefer the system's per-app language (iOS: open the app's page in Settings; Android 13+:
  `LocaleManager` / `AppCompatDelegate.setApplicationLocales`). Telegram's mobile apps pick the language in the app; if
  the port does too, use a pushed searchable list with each language in its own name.
- Time zone: a pushed searchable list, "Browser default" becoming the device's time zone.
- Of the desktop toggles only content protection maps: Android `FLAG_SECURE` on the window; on iOS, hiding content in
  the app switcher snapshot and while the screen is captured (`UIScreen.isCaptured`). The others are Desktop-only.
- Spell check is the system keyboard's on mobile.
- The remaining groups are Element's settings; port those the mobile timeline and composer support.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-020 Voice & video tab

**What:** Voice & video is grouped by device (microphone, speaker, camera) and calls, each device a value row there from
the first frame, in plainer words than Element's.

**Behavior:**

- Groups in order (2026-11-24):
    - Microphone: the "Device" value row, "Automatically adjust the microphone volume", "Noise suppression", "Echo
      cancellation"; help under the card: "The microphone chosen here is used for voice messages and legacy calls."
    - Speaker: the "Device" value row; help "The speaker chosen here is used for legacy calls."
    - Camera: the "Device" value row and "Mirror local video feed"; help "The camera chosen here is used for legacy
      calls."
    - Calls: "Enable legacy voice/video calls" (only when Element Call is on), then "Allow peer-to-peer for 1:1 calls"
      and the fallback call assist server option, indented 24px under it when it is there.
- Without legacy calls the speaker and camera rows and the calls' options stay in place but disabled. Where config
  allows only Element Call (`element_call.use_exclusively`), only Microphone shows.
- Each device row is there from the start and always as tall: the devices the app already listed show at once (the
  settings dialog lists them as it opens); an empty kind says "No microphones detected", "No speakers detected" or "No
  cameras detected" in the row; while the browser hides device names the row says "Default device" and an info alert
  "Allow microphone and camera access" offers Request. A browser that hides the names again keeps the last names.
- Wording: microphone, speaker and camera where upstream said audio input, audio output and webcam.

**Data and interop:** None beyond Element's device settings (chosen device ids and the audio processing switches in
local storage); unchanged.

**Settings:** Strings `telement|settings|speaker_description`, `telement|settings|camera_description`; English
overrides for the device wording.

**Desktop reference:**

- Code: [VoiceUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/VoiceUserSettingsTab.tsx),
  [mediaDevices.ts](../apps/web/src/telement/media/mediaDevices.ts),
  [UserSettingsDialog.tsx](../apps/web/src/components/views/dialogs/UserSettingsDialog.tsx) (`refreshMediaDevices` on
  open)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs, English text; decision log
  2026-11-24.
- Unit: [VoiceUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/VoiceUserSettingsTab.test.tsx)
  "groups" ("are the microphone, the speaker, the camera and the calls, each with what belongs to it", "keep what only
  legacy calls use in place, disabled, while those are off"), "opens with the devices the app already knows", "offers
  to ask for permission while the browser hides the devices' names, and uses its default ones".
- Browser: [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "the Voice & video
  tab".
- No end-to-end test covers this tab.

**Mobile notes:**

- Phones route audio and pick cameras through the system (iOS `AVAudioSession` and the route picker; Android
  `AudioManager`/`CallAudioState`), so the device rows mostly don't apply. Keep the microphone's processing switches
  only if the port records voice and video messages itself and can honor them.
- Ask for microphone and camera permission at first use, with the explanation TL-MED-015 describes.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-021 Security & privacy tab

**What:** Every privacy setting is on Security & privacy, first; then message search, advanced options with ignored
users and invites as rows, and the integration manager last.

**Behavior:**

- Order: Privacy, then Message search, then Advanced, then Manage integrations. Upstream put Manage integrations
  first, then Encryption (message search), then Privacy (Discovery, Analytics and the client information toggle), then
  Advanced.
- Privacy:
    - Presence (moved from Preferences), help "Share your activity and status with others.": "Send read receipts",
      "Send typing notifications", "Publish time zone on public profile".
    - Moderation and safety (moved from Preferences): "Hide avatars of room and inviter" and the invite rules.
    - Show media in timeline, its own group with its help, Element's media preview choices (TL-MED-009).
    - Discovery: the identity server and the addresses shared with it (TL-SEC-010).
- Message search: Element's event index panel. When the index failed to start (desktop app only), its "Advanced" is an
  accent disclosure showing the error, and Reset is a red row ending it, 4px from the card's sides and bottom.
- Advanced: "Ignored users" as 44px rows, the Matrix ID then an accent Unignore (empty: "You have no ignored users.");
  "Bulk options" with "Accept all %(invitedRooms)s invites" (accent row) and "Reject all %(invitedRooms)s invites" (red
  row) one under the other, both disabled while one runs, with a spinner at the end of the running one.
- Manage integrations: its toggle on a card, its texts as help.
- Removed: Analytics ("Send analytics data") with analytics. The client information toggle moved to Devices
  (TL-SEC-009); the offline device is on Encryption, where Element moved it (TL-SET-001).
- The Ignored users lab tab (`feature_mjolnir`) draws its rules and lists the same way: rules as rows with a red
  Remove, lists with "View rules" in the accent and a red Unsubscribe.

**Data and interop:** Element's, unchanged: read receipts and typing (`sendReadReceipts`, `sendTypingNotifications`,
account), time zone publishing (`userTimezonePublish`, device; while on, the app writes the time zone to the profile
fields `m.tz` and `us.cloke.msc4175.tz` (the chosen time zone, or the system's), and deletes both when it is turned
off), media previews and invite avatars
(`mediaPreviewConfig`, account data `io.element.msc4278.media_preview_config`), invite rules (`inviteRules`, account
data `org.matrix.msc4155.invite_permission_config`), ignored users (`m.ignored_user_list` account data).

**Desktop reference:**

- Code: [SecurityUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/SecurityUserSettingsTab.tsx),
  [MediaPreviewAccountSettings.tsx](../apps/web/src/components/views/settings/tabs/user/MediaPreviewAccountSettings.tsx)
  (`InviteAvatarsAccountSetting`), [EventIndexPanel.tsx](../apps/web/src/components/views/settings/EventIndexPanel.tsx),
  [MjolnirUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/MjolnirUserSettingsTab.tsx),
  [SetIntegrationManager.tsx](../apps/web/src/components/views/settings/SetIntegrationManager.tsx)
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs; decision log 2026-11-23; commits
  e13c3e8eca, 2c45263f66.
- Unit: [SecurityUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/SecurityUserSettingsTab.test.tsx)
  "gathers what you share and what others can show you under Privacy, moved here from Preferences", "puts Privacy first,
  then message search, the ignored users and the integration manager last", "lists each ignored user as a row on the
  card, the Matrix ID then Unignore about it", "bulk options";
  [MediaPreviewAccountSettings.test.tsx](../apps/web/src/components/views/settings/tabs/user/MediaPreviewAccountSettings.test.tsx);
  [MjolnirUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/MjolnirUserSettingsTab.test.tsx);
  [EventIndexPanel.test.tsx](../apps/web/src/components/views/settings/EventIndexPanel.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "draws the media
  choices as a group of their own", "labels the integration manager with its heading and name";
  [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "message search's error".
- Playwright: [security-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/security-user-settings-tab.spec.ts)
  "should render the security tab" (@screenshot);
  [media-preview-settings.spec.ts](../apps/web/playwright/e2e/timeline/media-preview-settings.spec.ts).

**Mobile notes:**

- One "Privacy and security" screen, as Telegram's mobile apps have, holding Presence, Moderation and safety, Show
  media in timeline and Discovery, then Blocked (ignored) users as a pushed list with Unignore.
- Message search on mobile is the SDK's local index (research, sections 1.4 and 2); show its state and a reset here if
  the port has one.
- Integrations and the ban-list lab are desktop features unless the port has widgets (Element X has none; research,
  section 1.4).
- Write the same account data as Element so that privacy choices hold on every device.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-022 Help & about tab

**What:** Help & about has no bug reporting, shows Telement's version, checks for updates from an accent row, credits
diff-dom as its license requires, and ends with the access token and Clear cache and reload as rows.

**Behavior:**

- No "Bug reporting" section (TL-FND-017).
- Versions: "Telement version: <version>" in Telement's numbering, Element's version plus the release number, such as
  1.12.37-1 (TL-FND-012), then the crypto version.
- "Check for update" (desktop app only) is an accent row 16px under the versions, its status at the row's end; a ready
  update's status, which holds a link to install it, goes under the row instead (TL-NTF-004).
- Credits add: "The diff-dom library is © Johannes Wilm and other contributors used under the terms of LGPL 3.0. Its
  license texts are in THIRD-PARTY-LICENSES, and those of other libraries, fonts and data in THIRD-PARTY-NOTICES.txt,
  in the app's resources folder.", each name a link (TL-FND-013).
- Advanced ends with rows one under another: "Access token", a default row with a chevron that shows under it the
  warning "Your access token gives full access to your account. Do not share it with anyone." and the token in a
  copyable field (wrapping within the card, selectable), and "Clear cache and reload" as a red row.

**Data and interop:** None (local presentation only).

**Settings:** String `telement|credits|diff_dom`.

**Desktop reference:**

- Code: [HelpUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/HelpUserSettingsTab.tsx),
  [UpdateCheckButton.tsx](../apps/web/src/components/views/settings/UpdateCheckButton.tsx)
- TELEMENT.md: [Versions and release tags](../TELEMENT.md#versions-and-release-tags);
  [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home); commits 8f734073c8, b87852dba8.
- Unit: [HelpUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/HelpUserSettingsTab.test.tsx)
  "Telement" ("credits diff-dom, as its license requires, and tells where the texts of third parties' licenses are",
  "shows the access token under its row, with its warning and a copy button, while the row is expanded", "ends the
  Advanced card with the access token's row and a red Clear cache and reload row, one under the other").
- Browser: [SettingsContent.test.browser.ts](../apps/web/src/telement/SettingsContent.test.browser.ts) "Help & About";
  [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "the access token".
- Playwright: [help-user-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/help-user-settings-tab.spec.ts)
  "should be rendered properly" (@screenshot).

**Mobile notes:**

- An "About" screen with the version in Telement's numbering, the credits and the licenses of the mobile app's own
  dependencies (they differ from desktop's: generate them from the build), and no bug reporting.
- Updates come from the app stores, so there is no Check for update.
- Keep the access token behind a disclosure with its warning, or leave it to a developer screen; keep "Clear cache and
  reload" as a red row if the SDK can clear its caches.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-023 Room settings tabs

**What:** Room settings put the member's own settings first, then the room's setup, use value rows and person rows for
roles, and drop the Polls tab.

**Behavior:**

- Tabs in order: General; Notifications; Security & privacy; People (only with `feature_ask_to_join` on a knock room);
  Roles & permissions; Stickers (group rooms only, not DMs or spaces; TL-STK-015); Voice & video (unless Element Call
  is disabled); Bridges (`feature_bridge_state` lab); Advanced (`UIFeature.AdvancedSettings`). Upstream: General,
  People, Voice & video, Security & privacy, Roles & permissions, Notifications, Bridges, Polls, Advanced.
- The Polls tab is removed; room info's Polls opens the same history (TL-ROM-016).
- General: the room's profile with its photo at the card's start (fields beside it, wrapping under it in a narrow
  dialog, 16px apart, buttons 16px under them), then "Leave room" as a red row alone on its card when the user is in
  the room. The addresses moved to Security & privacy (TL-SET-024) and the room's "Show media in timeline" to
  Notifications.
- Notifications: Element's options between separators on a card, the sound's name in regular secondary text with the
  prompt as a 15px label 8px over "Browse…" (outline button), then the room's "Show media in timeline".
- Security & privacy: Encryption (the "can't be disabled" warning as the toggle's own description), Access (who can
  join), Room addresses, then "Who can read history?". "Show advanced" is an accent row.
- Roles & permissions: privileged and muted users as 52px person rows (36px avatar, name over the Matrix ID) with
  their role as a value at the row's end; a change applies as soon as it is chosen, after the member info's warnings
  (demoting oneself; promoting someone to one's own level), and is put back if it fails. Banned users are person rows
  with "Banned by <name> · Reason: <reason>" on one line under the Matrix ID and a red Unban at the end. Every
  permission is a value row (roles up to the user's own level, plus "Custom…" for a number; TL-SET-004), the rows
  touching. Group rooms add "Change sticker packs", which shows the level of `m.room.image_pack` (the room's state
  default, Moderator unless the room changed it, while unset) and sets the level of both `m.room.image_pack` and
  `im.ponies.room_emotes` (TL-STK-015). The level for `im.ponies.room_emotes` has no row of its own.
- People, Voice & video and Bridges keep Element's content, without a heading repeating the tab's name.
- Advanced: one card, "Room information" ("Space information" in a space): "Internal room ID" (copyable info row),
  "Room version" (info row), then accent rows "View older messages in <room>" or "View older version of <space>" (no
  trailing period) and "Upgrade this room to the recommended room version"; the federation note and upgrade warning are
  help under the card.

**Data and interop:** Element's room state, unchanged (`m.room.power_levels`, `m.room.join_rules`,
`m.room.history_visibility`, `m.room.encryption`, `m.room.name`, `m.room.avatar`, `m.room.topic`), plus the sticker
packs' power level set under both event names in one `m.room.power_levels` change.

**Desktop reference:**

- Code: [RoomSettingsDialog.tsx](../apps/web/src/components/views/dialogs/RoomSettingsDialog.tsx),
  [GeneralRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/GeneralRoomSettingsTab.tsx),
  [NotificationSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/NotificationSettingsTab.tsx),
  [SecurityRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/SecurityRoomSettingsTab.tsx),
  [RolesRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/RolesRoomSettingsTab.tsx),
  [AdvancedRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/AdvancedRoomSettingsTab.tsx),
  [PowerLevelSelector.tsx](../apps/web/src/components/views/settings/PowerLevelSelector.tsx),
  [RoomProfileSettings.tsx](../apps/web/src/components/views/room_settings/RoomProfileSettings.tsx),
  [PowerLevelRow.tsx](../apps/web/src/telement/settings/PowerLevelRow.tsx),
  [SettingsInfoRow.tsx](../apps/web/src/telement/settings/SettingsInfoRow.tsx); deleted `PollHistoryTab.tsx`.
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs;
  [Colors, type and components](../TELEMENT.md#colors-type-and-components) › People; decision log 2026-11-23,
  2026-11-29.
- Unit: [RoomSettingsDialog.test.tsx](../apps/web/src/components/views/dialogs/RoomSettingsDialog.test.tsx) "puts a
  member's own settings first, then the room's setup, with no Polls tab", "has no Stickers tab in a direct message";
  [RolesRoomSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/room/RolesRoomSettingsTab.test.tsx)
  "Sticker packs", "draws a banned user as a person row", "should apply a user's power level as soon as it is chosen,
  and roll it back on error";
  [PowerLevelSelector.test.tsx](../apps/web/src/components/views/settings/PowerLevelSelector.test.tsx);
  [AdvancedRoomSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/room/AdvancedRoomSettingsTab.test.tsx);
  [SecurityRoomSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/room/SecurityRoomSettingsTab.test.tsx);
  [NotificationSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/room/NotificationSettingsTab.test.tsx).
- Browser: [SettingsGroups.test.browser.ts](../apps/web/src/telement/SettingsGroups.test.browser.ts) "banned users",
  "the room Notifications tab", "profiles";
  [SettingsRows.test.browser.ts](../apps/web/src/telement/SettingsRows.test.browser.ts) "the room information".
- Playwright: [roles-permissions-room-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/room-settings/roles-permissions-room-settings-tab.spec.ts)
  "should be able to change the role of a user";
  [room-security-tab.spec.ts](../apps/web/playwright/e2e/settings/room-settings/room-security-tab.spec.ts);
  [general-room-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/general-room-settings-tab.spec.ts) "should be
  rendered properly" (@screenshot);
  [room-video-tab.spec.ts](../apps/web/playwright/e2e/settings/room-settings/room-video-tab.spec.ts) (Voice & video).

**Mobile notes:**

- Room details on mobile (Element X has room details and member screens, though the research didn't survey them) gain
  the same sections in the same order:
  the member's own Notifications and Show media first, then Security & privacy, Roles & permissions, Stickers and
  Advanced, each a pushed screen; Leave room as a red row at the end of the details.
- Roles: person rows with the role as a menu value (iOS `Picker` in `.menu` style; Android a dropdown), the same
  warnings before demoting oneself or promoting to one's own level, applied at once.
- Advanced: the room ID with copy (button and long-press), the version, and the upgrade as an accent row.
- Telegram's group settings list administrators with their titles and banned users ("Removed users") with who removed
  them, the same person-row pattern.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-024 Room addresses

**What:** A room's addresses are settings rows on the Security & privacy tab, after who can join, and removing one asks
in a confirmation that says what removing it does.

**Behavior:**

- The "Room addresses" section sits on Security & privacy after Access, so making a room public is on one tab: the join
  rule, the address it needs and its place in the directory. Upstream had it on General.
- Published and local addresses are rows with a red Remove at their end (TL-SET-005).
- Removing asks in a 400px confirmation dialog titled "Remove %(item)s?" with a red Remove: a local address says "This
  address will be deleted from %(server)s, and people won't be able to join with it anymore."; a published one says
  "This address won't be published anymore. It isn't deleted from its server." Upstream asked "Are you sure?" with Yes
  and No in the row.
- Publishing the room to the directory becomes possible as soon as the join rule stops being invite-only, without
  reopening the settings (upstream read the join rule once).
- Space settings use the same addresses, rows and confirmations in an "Address" group at the end of their Visibility
  tab, shown, as upstream, only while the space is public.

**Data and interop:** Element's: local addresses through the room directory API (`PUT/DELETE
/directory/room/{alias}`), published addresses in `m.room.canonical_alias` (`alias`, `alt_aliases`), the directory
listing through `PUT /directory/list/room/{roomId}`. Strings `telement|settings|remove_item_prompt`,
`telement|room_settings|remove_local_address_description`,
`telement|room_settings|remove_published_address_description`.

**Desktop reference:**

- Code: [SecurityRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/SecurityRoomSettingsTab.tsx),
  [AliasSettings.tsx](../apps/web/src/components/views/room_settings/AliasSettings.tsx),
  [EditableItemList.tsx](../apps/web/src/components/views/elements/EditableItemList.tsx),
  [RoomPublishSetting.tsx](../apps/web/src/components/views/room_settings/RoomPublishSetting.tsx)
- TELEMENT.md: [Colors, type and components](../TELEMENT.md#colors-type-and-components) › A row's own buttons; decision
  log 2026-11-24, 2026-11-29; commits 257ccd1569 and "Let a room be published as soon as it stops being invite-only,
  without reopening its settings".
- Unit: [AliasSettings.test.tsx](../apps/web/src/components/views/room_settings/AliasSettings.test.tsx) "asks in the
  app's confirmation dialog before unpublishing an address, not in its row", "asks before deleting a local address,
  saying it is deleted from the server, and deletes it".
- Browser: [SettingsContent.test.browser.ts](../apps/web/src/telement/SettingsContent.test.browser.ts) "draws the
  publish toggle 12px under the main address field".
- Playwright: [general-room-settings-tab.spec.ts](../apps/web/playwright/e2e/settings/general-room-settings-tab.spec.ts)
  "shows and hides the local addresses on the Security & privacy tab".

**Mobile notes:**

- On the room's Security & privacy screen, after who can join: addresses as rows with Remove, and the same
  confirmation text (iOS `alert` with a destructive Remove; Android `AlertDialog`).
- Update the directory toggle's availability live as the join rule changes.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-025 Space settings

**What:** Space settings keep their tabs but look and behave like room settings: titled with the space's name and tab,
the profile with its photo first, Leave space as a red row, and a lock on the Visibility tab.

**Behavior:**

- Tabs: General, Visibility (labelled "Security & privacy", lock icon), Roles & permissions, Advanced (with
  `UIFeature.AdvancedSettings`). The dialog always opens on General, with focus on its tab.
- Title "**<space>:** <tab>" (TL-SET-002); no heading repeats the tab's name, and General has no intro line.
- General: the room profile form with the space's square avatar (as the space bar draws it) at the card's start, then
  "Name" and "Description" fields, then Cancel (outline) and "Save changes" (primary), both off until something changed
  and off again once the change arrives by sync; a new avatar shows once it arrives. Then "Leave space" as a red row
  alone on its card.
- Visibility: Access (who can join) with, for a public space, "Show advanced" as an accent row revealing "Enable guest
  access", then a
  "Preview" group (Telement's label) with "Preview space", as preview is about history rather than who can join; its
  recommendation is part of the switch's description (upstream: a bold paragraph under it). Then, while the space is
  public, the "Address" group (TL-SET-024).
- Roles & permissions: as rooms', without the "Change sticker packs" row.
- Radios: the label 12px after the radio, rows 12px apart.

**Data and interop:** Element's room state for the space, unchanged. String `telement|space_settings|preview`
("Preview").

**Desktop reference:**

- Code: [SpaceSettingsDialog.tsx](../apps/web/src/components/views/dialogs/SpaceSettingsDialog.tsx),
  [SpaceSettingsGeneralTab.tsx](../apps/web/src/components/views/spaces/SpaceSettingsGeneralTab.tsx),
  [SpaceSettingsVisibilityTab.tsx](../apps/web/src/components/views/spaces/SpaceSettingsVisibilityTab.tsx)
- TELEMENT.md: decision log 2026-11-21 ("space settings match rooms'"); commits 1663480e99 and "Turn off space
  settings' Save once a change is saved, open them on the General tab, and switch thread tabs only on plain arrow
  keys".
- Unit: [SpaceSettingsDialog.test.tsx](../apps/web/src/components/views/dialogs/SpaceSettingsDialog.test.tsx) "General
  tab" ("doesn't repeat the tab's name as a heading, nor open with an intro that says nothing");
  [SpaceSettingsGeneralTab.test.tsx](../apps/web/src/components/views/spaces/SpaceSettingsGeneralTab.test.tsx) "turns
  Cancel and Save off once a new avatar is saved, and shows it once it arrives by sync";
  [SpaceSettingsVisibilityTab.test.tsx](../apps/web/src/components/views/spaces/SpaceSettingsVisibilityTab.test.tsx).
- Playwright: [spaces.spec.ts](../apps/web/playwright/e2e/spaces/spaces.spec.ts).

**Mobile notes:**

- Element X has space administration (research, section 1.4); give its space settings the same sections, the square
  avatar first, and Leave space as a red row at the end.
- Save and Cancel in the navigation bar (iOS) or top app bar (Android), enabled only while something changed.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-SET-026 Removed settings and changed defaults

**What:** The settings Telement removed from Element's Settings, and the defaults it changed, in one list, so a port
neither shows removed switches nor writes Element's defaults.

**Behavior:**

- Removed from Settings (the code is deleted; behavior is fixed as noted):
    - Preferences › Room list: "Show message previews" (`RoomList.showMessagePreview`), "Show sections"
      (`RoomList.showSections`), "Show People as a section" (`RoomList.showPeopleSection`): previews are always shown
      and there are no sections (TL-LST-001, TL-LST-006).
    - Preferences › Displaying time: "Always show message timestamps" (`alwaysShowTimestamps`): timestamps are always
      shown (TL-TML-005).
    - Preferences › Keyboard shortcuts: "Use Ctrl + F to search timeline" / "Use Command + F to search timeline"
      (`ctrlFForSearch`): Ctrl/Cmd+F always searches the open chat (TL-FND-049).
    - Preferences › Composer: "Show stickers button" (`MessageComposerInput.showStickersButton`), with the
      integration-manager sticker picker (TL-STK-001).
    - Preferences › Spaces: the group (its only setting, "Show all rooms in Home", is in Sidebar).
    - Appearance: "Use custom size" (`useCustomFontSize`; TL-SET-014) and custom themes (`custom_themes`; TL-SET-016).
    - Security & privacy › Analytics: "Send analytics data" (`pseudonymousAnalyticsOptIn`) (TL-FND-015).
    - Help & about › Bug reporting, and the Feedback button on Labs' beta cards (TL-FND-017).
    - The Quick settings popup (TL-SET-008).
- Setting keys deleted with them that Settings never showed: the room list's section data
  (`RoomList.CustomSectionData`, `RoomList.OrderedCustomSections`, `RoomList.SectionExpansionState`), the legacy
  `analyticsOptIn`, `UIFeature.Feedback`, and the config-level `Performance.addSendMessageTimingMetadata`
  (TL-DAT-015).
- Changed defaults, applied only when no value is stored at any level:
    - `layout`: `bubble` (Element: `group`, "Modern") (TL-TML-001).
    - `autoplayGifs`: true (Element: false), and forced off under reduced motion (`ReducedMotionController`; Element
      didn't force it) (TL-MED-010).
    - `autoplayVideo`: true (Element: false), labelled "Autoplay video messages" (Element: "Autoplay videos"), and now
      affecting only round video messages, as regular videos never play in the timeline; forced off under reduced
      motion, which Element didn't do (TL-MED-018).
- Reduced motion: `autoplayGifs`, `autoplayVideo`, `showChatEffects` (which Element already forced off) and
  `Stickers.loopAnimated` show their switch off and disabled while the system asks for reduced motion, with "Off while
  your system is set to reduce motion." under its label (`telement|settings|off_for_reduced_motion`; Element showed no
  reason). The stored value is kept and applies again once reduced motion is off (TL-FND-053).
- New settings shown in Settings: `ChatWallpaper.preset` (TL-SET-015), `Stickers.suggestByEmoji` and
  `Stickers.loopAnimated` (TL-SET-017). The other new keys are not settings rows (TL-DAT-012).
- Stored values of removed settings are ignored and left alone.

**Data and interop:** Account-level values live in `im.vector.web.settings`, shared with Element Web; a changed default
applies only while the key is absent, so Element Web on the same account keeps Element's defaults for keys never set.
Like Element, Telement writes a key only when the user changes that setting, never to store a default. `layout` is
written at the device level, so choosing a layout on one device doesn't move others. Keep unknown and removed keys when
writing the event (TL-DAT-013).

**Settings:** See above; full table in TL-DAT-012.

**Desktop reference:**

- Code: [Settings.tsx](../apps/web/src/settings/Settings.tsx); diff against upstream: `git diff v1.12.37-rc.1 main --
  apps/web/src/settings/Settings.tsx`.
- TELEMENT.md: [Changing upstream code](../TELEMENT.md#changing-upstream-code) rules 1 and 2;
  [Behavior changes](../TELEMENT.md#behavior-changes) › Room list, Timestamps, Defaults, Stickers;
  [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home).
- Unit: [PreferencesUserSettingsTab.test.tsx](../apps/web/src/components/views/settings/tabs/user/PreferencesUserSettingsTab.test.tsx)
  "says under Autoplay GIFs, Autoplay video messages and Show chat effects why they are off while the system reduces
  motion".

**Mobile notes:**

- Don't show the removed switches; hard-code their fixed behavior (TL-FND-002).
- Read account settings from `im.vector.web.settings` with Telement's defaults for absent keys. matrix-rust-sdk can read
  and write any account data type (`account_data(type)`, `set_account_data(type, json)`), but its FFI can't watch custom
  types live (research, section 2): re-read the event on launch and on resume until the SDK can observe it.
- Map "forced off under reduced motion" to iOS `UIAccessibility.isReduceMotionEnabled` and Android's animator duration
  scale or "Remove animations" setting.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
