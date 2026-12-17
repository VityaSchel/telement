# Media

This area covers how Telement shows, opens, saves and sends media: pictures and video posters in the timeline, the
picture, video and document viewers, Save as…, the download ring, compression before sending, round video messages from
the camera to the timeline, the voice and audio players, the shared playback speed, the player pane and the system's
media controls. Telegram for macOS is the main reference: its media viewer, its download ring, its player pane under the
chat header and its round video messages. Telement follows Telegram's mobile apps where the owner chose them: dragging
left to cancel a recording, and a round video message that grows while it plays with sound (Telegram for iOS). Chat
wallpapers are drawn behind the timeline and are specified in TL-TML-031 (drawing and placement), TL-TML-032
(readability) and TL-SET-015 (the picker); this file only covers media drawn on a wallpaper, such as a video message's
length pill (TL-MED-018).

Related entries in other areas: TL-DAT-008 (animated flags), TL-DAT-009 (round video message format, MSC4546),
TL-DAT-010 (voice message format), TL-CMP-010, TL-CMP-011 and TL-CMP-013 (record button, gestures, voice messages),
TL-CMP-015 (the upload dialog's Compress images), TL-NTF-009 and TL-NTF-010 (the native media helper and the Desktop
bridge), TL-FND-047 (focus ring), TL-FND-053 (reduced motion), TL-TML-011 (media bubbles and the time badge), TL-TML-019
(message menu), TL-STK-019 and TL-STK-020 (sending and saving GIFs).

### TL-MED-001 Regular videos never play inline

**What:** A video message shows in the chat as a still poster with a play button and its length. Clicking it opens the
full-window video viewer (TL-MED-002); only round video messages play in the chat.

**Behavior:**

- Poster: the video's thumbnail, decrypted first in encrypted rooms. While it loads, the message's blurhash is drawn at
  the poster's size. With neither, the frame is a dark `#1c1c1e` box in every theme, as in Telegram.
- Size: `info.w` × `info.h`, scaled by Element's image size setting (`Images.size`, upstream `suggestedSize`). Without a
  size the poster assumes a 1920px wide video shaped like its thumbnail (`thumbnail_info.w` / `h`), or 16:9. The box is
  reserved before anything loads, so the timeline doesn't jump. Corners follow the card radius: 12px in bubbles, 8px in
  the modern and IRC layouts.
- Play button: a 48px disc in the media overlay color (`rgb(0 0 0 / 55%)`) with a 28px white solid play glyph, moved 3px
  right so it looks centered. It is drawn, not a control of its own: the whole poster is one button.
- Length: `info.duration` (milliseconds) as `0:05`, `12:34` or `1:02:03`, whole seconds rounded down, in the media badge
  at the poster's top start corner (TL-MED-008). No badge when the duration is missing, 0 or not a number.
- The poster button is named `Play video: %(name)s` with the message's `body`. A click focuses it first, so focus comes
  back to it when the viewer closes. Its focus ring is drawn inside it, over the picture, in the page's focus color with
  a 1px white line inside (TL-FND-047).
- States: hidden media shows the placeholder `Show video` with an eye (TL-MED-009); a thumbnail that can't be decrypted
  shows a file error icon and `Error decrypting video`.
- A video quoted in a reply shows the same poster, but not as a button: clicking the quote jumps to the quoted message,
  as every quote does. Round video messages have their own quote (TL-MED-019).
- In a chat exported to HTML the poster links to the saved file.
- Differs from upstream: Element plays an `m.video` inline in a video element with controls and autoplays it when
  `autoplayVideo` is on. Telement removed inline playback; `autoplayVideo` now only affects round video messages.

**Data and interop:** Nothing new. Reads upstream `m.video` content: `info.w`, `info.h`, `info.duration` (ms),
`info.thumbnail_url` or `info.thumbnail_file`, `info.thumbnail_info` and `info["xyz.amorgan.blurhash"]`. Sending a video
is unchanged from Element, which makes a JPEG thumbnail from the first frame. Element's check stays: a picture or video
shows as a file tile when its file name (`filename`, else `body`) has no picture or video extension, when its
`info.mimetype` is of the other kind than the extension (a `video/*` file named `.png`), or when its
`info.thumbnail_info.mimetype` isn't `image/*` (round video messages skip the name check, TL-DAT-009).

**Settings:** `Images.size` (upstream, account) sizes the poster. `autoplayVideo` doesn't apply to regular videos.

**Desktop reference:**

- [VideoBodyViewModel.ts](../apps/web/src/viewmodels/message-body/VideoBodyViewModel.ts),
  [VideoBodyView.tsx](../packages/shared-components/src/room/timeline/event-tile/body/MVideoBodyView/VideoBodyView.tsx)
  and
  [VideoBodyView.module.css](../packages/shared-components/src/room/timeline/event-tile/body/MVideoBodyView/VideoBodyView.module.css),
  [MBodyFactory.tsx](../apps/web/src/components/views/messages/MBodyFactory.tsx) (`VideoBodyFactory`,
  `ReplyVideoBodyFactory`), [formatVideoTime.ts](../apps/web/src/telement/media/formatVideoTime.ts)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Videos; decision log 2026-11-12, 2026-12-17 (the
  focus ring inside the poster)
- Tests: `VideoBodyView.test.tsx`, `VideoBodyViewDurationBadge.test.tsx` ("is 20px tall, on the grid, with its text
  centered"), `VideoBodyViewModel.test.ts`, `formatVideoTime.test.ts`; stories `VideoBodyView` Ready, WithoutPoster,
  WithoutDuration, Hidden, ErrorState; Playwright `timeline/timeline.spec.ts` "should play a video in the video viewer,
  not in the timeline" and "should be able to hide a video"

**Mobile notes:**

- Draw the timeline's video item as the thumbnail with a centered 48dp/pt dark disc and the length badge. A tap opens
  the video viewer; never attach a player to the timeline cell.
- Element X: the research confirms a media viewer and a gallery on both platforms (Android `mediaviewer`, iOS media
  browser). Check whether its timeline video item already opens the viewer rather than playing, and restyle it.
- Decode the blurhash at the poster's size while the thumbnail loads; reserve the poster's box from `info.w` and `h`.
- Telegram for iOS and Android can autoplay videos muted in the chat (Data and Storage › Autoplay media; not confirmed
  by the research). Telement chose posters only (decision of 2026-11-12), so leave that out.
- A long press opens the message menu (TL-TML-019), not the viewer.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-002 Full-window video viewer

**What:** A video opens in a dark full-window viewer with the sender at the top, Save as…, Forward, the message menu and
Close, and Telement's own floating control bar with seeking, volume, speed and full screen.

**Behavior:**

- Look: the dark theme's tokens (dark high contrast when the app uses a high contrast theme) over Element's lightbox
  backdrop (upstream: black at 95% opacity in light themes, 85% in dark ones), whatever the app's theme. A modal dialog
  named `Video view`; focus stays inside while it is open and returns to the poster when it closes.
- Top bar: at least 68px tall (36px buttons with 16px above and below), 16px side padding, with no fill of its own (the
  picture and document viewers' bars are opaque; this one fades away while the video plays). At the start the sender
  header (TL-MED-003). At the end, 12px apart: Save as… (download glyph; absent when saving isn't allowed, disabled
  while saving), Forward (only when the message can be forwarded), Options `…` (the message menu, opening next to the
  button, as in the picture viewer) and Close. Buttons are 36px with 24px icons, all in the primary icon color, with
  tooltips below them.
- Video: plays at once. It fits inside 16px side padding and above a 24px bottom inset, centered. A click on the video
  plays or pauses it, a double-click toggles full screen, and a click on the empty stage around it closes the viewer.
- Control bar: floats centered 24px above the bottom, as wide as the window less 32px and at most 640px, with 4px
  padding, pill shaped (radius 18px + 4px), on the dark subtle gray at 90% opacity. In order: Play/Pause, the current
  time, the seek bar, the length, Mute/Unmute, the volume slider, the speed button and Full screen/Exit full screen
  (only where the page can go full screen).
    - Times: 13px medium, tabular digits, at least 4 characters wide, `0:05` or `1:02:03`.
    - Sliders: a 4px track filled up to the value in the primary icon color over alpha gray 600, with a 12px round
      thumb, filled from the right in right-to-left layouts. The seek bar is at least 96px and takes the free width; it
      is disabled (50% opacity) while the length is unknown, and its value reads `%(currentTime)s of %(duration)s`. The
      volume slider is 80px, from 0 to 1 in steps of 0.05; volume 0 mutes, and unmuting at volume 0 sets it to 1.
    - Speed: a button showing `1×` (13px semibold, at least 48px wide), named `Playback speed: 1×`. It opens a menu 8px
      above the bar, lined up with the button's end, at least 120px wide, with radio rows 0.5×, 1×, 1.25×, 1.5× and 2×.
      Focus starts on the checked row, Arrow Up and Down move through the rows, choosing one closes the menu and focus
      returns to the button. Each video starts at 1×; the choice isn't kept.
    - Narrow windows: under 560px the seek bar takes a row of its own above the buttons (Play stays at the start, the
      rest at the end); under 320px the volume slider hides.
- Hiding: while the video plays (not buffering) and the user does nothing for 3 seconds, both bars fade to transparent
  over 0.2s ease-out and the mouse pointer hides. They stay while the speed menu or the message menu is open, while the
  mouse is over a bar's controls and while a control has keyboard focus. Any pointer move, touch or key shows them again
  and restarts the wait. Hidden bars still reach screen readers but ignore the pointer, and a touch or pen press while
  they are hidden only shows them. A paused, ended, buffering or failed video keeps them shown. Reduced motion drops the
  fade.
- Loading: while the file downloads and decrypts, a 32px spinner on a 56px disc in the media overlay color, centered on
  the video. While playing waits for data, the same spinner shows after 0.5s, so short seeks don't flash it.
- Errors: a file that can't be downloaded or decrypted shows `Error decrypting video`; a file the platform can't play
  shows `This video can't be played here. Save it to watch it in another app.` Neither shows the control bar; Save as…
  stays in the top bar.
- Length: the player's own duration, else `info.duration` (as for WebM recorded in a browser, whose length the browser
  doesn't know), else 0.
- Keyboard: Space plays or pauses wherever focus is, except in the speed menu and on a button reached with the keyboard,
  which Space activates. Left and Right seek 5 seconds (not on the volume slider, which keeps its arrows). M mutes, F
  toggles full screen, Ctrl+S or Cmd+S saves (instead of the browser's Save Page). Escape closes the speed menu, else
  leaves full screen, else closes the viewer. Key presses with Alt are ignored. Focus starts on Play.
- The sender's avatar opens their profile and closes the viewer; the date shows the message highlighted in its room and
  closes the viewer.
- Forward opens the Forward dialog over the viewer and pauses the video.
- When the video starts, voice messages, audio files and a round video message playing with sound pause.
- Full screen covers the whole page, so the message menu and dialogs still show over it. Closing the viewer leaves full
  screen.
- A viewer opened without the poster's media helper makes its own and frees it (revoking the decrypted file's URL) once
  it closes and any load in progress has settled.
- Differs from upstream: Element has no video viewer; videos play inline.

**Data and interop:** None (local presentation only). `info.duration` is read as the fallback length and the poster is
the message's thumbnail.

**Settings:** None. The speed is per video and isn't kept.

**Desktop reference:**

- [VideoLightboxView.tsx](../packages/shared-components/src/telement/media/VideoLightboxView/VideoLightboxView.tsx)
  (`VIDEO_PLAYBACK_RATES`) and its
  [CSS](../packages/shared-components/src/telement/media/VideoLightboxView/VideoLightboxView.module.css),
  [VideoLightboxViewModel.ts](../apps/web/src/viewmodels/telement/media/VideoLightboxViewModel.ts) (`SEEK_STEP_SECONDS`
  5, `CONTROLS_HIDE_DELAY_MS` 3000), [VideoLightboxDialog.tsx](../apps/web/src/telement/media/VideoLightboxDialog.tsx),
  [MessageLightbox.tsx](../apps/web/src/telement/media/MessageLightbox.tsx),
  [lightboxMessage.ts](../apps/web/src/telement/media/lightboxMessage.ts),
  [getInfoDurationSeconds.ts](../apps/web/src/telement/media/getInfoDurationSeconds.ts),
  [isHighContrast.ts](../apps/web/src/telement/media/isHighContrast.ts)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Videos; decision log 2026-11-12 and 2026-11-16 (the
  video viewer gets the picture viewer's `…` menu)
- Tests: `VideoLightboxView.test.tsx`, `VideoLightboxViewModel.test.ts`, `VideoLightboxDialog.test.tsx` ("shows the
  video viewer with focus on play, and closes on Escape", "opens the message's options menu from its options button"),
  `VideoLightbox.test.browser.tsx`; stories Paused, Playing, ControlsHidden, Buffering, Muted, SpeedMenuOpen, Loading,
  ErrorState, WithoutSaveOrForward, Narrow; Playwright `timeline/timeline.spec.ts` "should play a video in the video
  viewer, not in the timeline"

**Mobile notes:**

- iOS: `AVPlayer` in an `AVPlayerLayer` with Telement's own controls (or a restyled `AVPlayerViewController`); speed via
  `rate`, with `AVPlayerItem.audioTimePitchAlgorithm` set to `.timeDomain`. Android: Media3 ExoPlayer with a custom
  controller, `setPlaybackSpeed`.
- The viewer is already full screen on a phone: the Full screen button becomes a rotate-to-landscape control or is
  dropped. Keep the speed list (0.5× to 2×), Save as…, Forward, the message menu and the sender header.
- Touch: on Desktop a touch or pen press while the bars are hidden only shows them, and a tap on the video while they
  show plays or pauses it; the bars hide again after 3 idle seconds. A phone port may instead make a tap show or hide
  the bars, the platform norm, with play and pause on the bar's button. Swipe down to close is the platform norm too.
  The research found no source for Telegram's mobile viewer gestures; Telegram for iOS redesigned its media viewer on
  2026-02-09.
- The keyboard shortcuts apply to hardware keyboards (iPad, Android tablets).
- Element X: Android's `mediaviewer` (with forwarding from the viewer, #5622) and iOS's media browser are the base to
  restyle.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-003 Picture viewer

**What:** Pictures open in Element's picture viewer, which Telement always draws dark, with an opaque top bar, Save as…
in place of Download, and the sender header that the video and document viewers share.

**Behavior:**

- Kept from Element: zoom, rotation, dragging, moving to the previous and next picture of the room or thread, the file
  name in the bar's middle and the `…` message menu.
- Changed by Telement:
    - Theme: the dark theme's tokens (dark high contrast with a high contrast app theme) in every app theme, over the
      black backdrop.
    - Top bar: 68px, filled with the dark canvas color, so the room header doesn't show between its buttons. Buttons are
      36px (Element: 32px) with 24px icons (the `…` glyph 28px), filled with the subtle gray on hover and press, 16px
      from the end. Close lost its own dark disc.
    - Save as… replaces Download (TL-MED-006): hidden when a module forbids saving, disabled while saving; Ctrl+S or
      Cmd+S saves too.
    - A click where no control is keeps the viewer's keys working (TL-MED-005).
    - `Rotate left` and `Rotate right` in sentence case (English overrides).
- Sender header, 16px from the bar's start (the shared `ViewerSender` in the video and document viewers; the picture
  viewer's own markup is styled to match):
    - A 32px avatar (Telegram's letter avatar without a photo, TL-FND-044). In the video and document viewers, when the
      room knows the sender, it is a button named `View profile`, which opens their profile and closes the viewer. In
      the picture viewer it is Element's own avatar button (named `Profile picture`, the Matrix ID as its tooltip),
      which opens the profile.
    - 12px after it, the sender's display name (or Matrix ID) in 15px semibold, one line with an ellipsis, over the send
      date in 13px secondary text, such as `Thu, Nov 12, 2026, 10:42 AM` (12-hour clock per the user's setting).
    - The date is a link to the message's permalink (`matrix.to` unless the config sets another permalink prefix),
      underlined on hover or focus, so it can be copied or opened elsewhere; a plain click shows the message highlighted
      in its room and closes the viewer.

**Data and interop:** None (local presentation only).

**Settings:** `showTwelveHourTimestamps` (upstream) formats the date.

**Desktop reference:**

- [ImageView.tsx](../apps/web/src/components/views/elements/ImageView.tsx) (`SaveAsButton`),
  [\_ImageView.pcss](../apps/web/res/css/views/elements/_ImageView.pcss),
  [ViewerSender.tsx](../packages/shared-components/src/telement/media/ViewerSender/ViewerSender.tsx) and its
  [CSS](../packages/shared-components/src/telement/media/ViewerSender/ViewerSender.module.css),
  [lightboxMessage.ts](../apps/web/src/telement/media/lightboxMessage.ts) (`getLightboxSender`, a 64px avatar thumbnail)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Saving files; decision log 2026-11-12, 2026-11-16
- Tests: `ImageView.test.tsx`, `ViewerSender.test.tsx`, `ViewerSender.test.browser.ts` ("looks the same in the image and
  the video viewer: a semibold name over a regular, secondary date"); Playwright `timeline/lightbox-navigation.spec.ts`
  (upstream), `modules/custom-component.spec.ts` (Save as… hidden or shown by the module hint)

**Mobile notes:**

- Restyle Element X's media viewer: always dark, a top bar with the sender header, Save as…, Forward, `…` and Close.
- Touch: pinch and double-tap to zoom, swipe sideways between the room's pictures, swipe down to close. Telegram for iOS
  redesigned its media viewer on 2026-02-09; the research couldn't confirm its gestures.
- A tap on the avatar opens the profile; a tap on the date jumps to the message.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-004 Full-window document viewer (PDF and Markdown)

**What:** PDF and Markdown files, and files a module previews, open in a full-window dark viewer shaped like the picture
viewer. Element's document page in the right panel is gone.

**Behavior:**

- Opening: from a file's `Open PDF` or `Open Markdown` action (upstream labels). The viewer is chosen from Element's
  list in order: PDF by mimetype `application/pdf`; Markdown by mimetype `text/markdown` or `text/x-markdown`
  (parameters such as `; charset=utf-8` ignored) or, when the mimetype is missing, `text/plain` or
  `application/octet-stream`, by a file name (`filename`, else `body`) ending in `.md` or `.markdown`. A module opens a
  file without a message through `DocumentPreviewApi.getPreviewOpener`.
- Top bar: 68px, opaque dark canvas, fading in over 300ms (no fade with reduced motion). Its three parts share the width
  equally, so the title stays centered:
    - Start, 16px in: the sender header (TL-MED-003), empty for a module's file.
    - Middle: the file's name with its size, such as `report.pdf (1.2 MB)`, 12px, centered, at most two lines, breaking
      anywhere. It names the dialog. A module's file shows its name, or `Document`.
    - End, 16px from the edge, 12px gaps: for a laid out PDF the page field, Zoom out and Zoom in; Save as…; Options `…`
      (message files only, 28px glyph); Close.
- Page field: a pill input 4 characters wide plus 8px padding on each side, 36px tall, 13px medium, followed by `|` and
  the page count in secondary text. The group is named `Page %(page)s of %(total)s` and the input `Page number`. It
  shows the page at the top of the view as the reader scrolls. Enter, or leaving the field, goes to the typed page if it
  is a whole number from 1 to the page count, else the field returns to the current page. Escape in the field abandons
  the typed page and doesn't close the viewer.
- PDF: rendered by pdf.js in Element's sandboxed iframe (upstream: opaque origin, files up to 256 MiB, a `%PDF` header
  check). It opens fitted to the window (`page-fit`), which is Telement's change: Element restored the saved zoom.
  Reopening a PDF restores the reader's page and scroll position, fitted.
- Markdown: a centered column up to 720px wide with 24px padding above and below and at least 16px at the sides,
  scrolling at the window's edge.
- Dark: the viewer, the PDF's frame and the frame's page all use `color-scheme: dark`; browsers paint an iframe whose
  scheme differs from its page's with an opaque white background around the pages. The pages themselves stay white.
- Keyboard: the viewer opens with focus on its first control (the avatar, the date when the profile can't open, or Save
  as… for a module's file). Escape closes it, unless the page field holds a typed page; Escape pressed inside the PDF's
  frame is passed out and closes it too. Ctrl+S or Cmd+S saves.
- A message redacted while its file is open shows the viewer's error state; so does a file that can't be fetched or that
  no viewer can open (upstream `DocumentViewerView`).
- Removed from upstream: the right panel's `DocumentViewerCard`, the `OpenDocumentViewerPayload` action and the shared
  `PdfViewerView`; the page field and zoom buttons moved into this top bar.

**Data and interop:** Device setting `pdfViewerState` (upstream) in local storage: `{ [mxcUri]: { page, scale, left,
top, updatedAt } }` for at most 100 PDFs, saved after 1s of quiet (at most every 5s). Telement ignores the saved `scale`
when opening. Module API `DocumentPreviewApi` (alpha) in `packages/module-api`. Nothing on the wire.

**Settings:** None.

**Desktop reference:**

- [DocumentLightboxView.tsx](../packages/shared-components/src/telement/media/DocumentLightboxView/DocumentLightboxView.tsx)
  and its [CSS](../packages/shared-components/src/telement/media/DocumentLightboxView/DocumentLightboxView.module.css),
  [DocumentLightboxDialog.tsx](../apps/web/src/telement/media/DocumentLightboxDialog.tsx),
  [DocumentViewerControls.ts](../apps/web/src/telement/media/DocumentViewerControls.ts),
  [DocumentLightboxViewModel.ts](../apps/web/src/viewmodels/telement/media/DocumentLightboxViewModel.ts),
  [documentViewer.ts](../apps/web/src/utils/documentViewer.ts),
  [PdfViewer.tsx](../apps/web/src/components/views/right_panel/PdfViewer.tsx),
  [pdfUsercontent.ts](../apps/web/src/usercontent/pdf/pdfUsercontent.ts) (`FIT_TO_PAGE`),
  [MarkdownViewerView.module.css](../packages/shared-components/src/room/right-panel/MarkdownViewerView/MarkdownViewerView.module.css),
  [document-preview.ts](../packages/module-api/src/api/document-preview.ts)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Documents; decision log 2026-11-27, 2026-11-29
- Tests: `DocumentLightboxView.test.tsx`, `DocumentLightboxViewModel.test.ts`, `DocumentLightboxDialog.test.tsx` ("moves
  focus to its first control, the date when the sender's profile can't be shown", "closes on Escape pressed in the PDF,
  which its frame passes on", "shows an error when the file is redacted while it is open", "for a file a module
  opened"), `DocumentLightbox.test.browser.ts` ("is the picture viewer's bar: as tall, on the same dark canvas"),
  `PdfFrame.test.browser.ts` ("keeps the pages white"), `PdfViewer.test.tsx`, `MarkdownViewerView.test.tsx`; stories
  Pdf, Loading, Markdown, FromModule, Saving

**Mobile notes:**

- iOS: PDFKit's `PDFView` gives paging and zoom; QuickLook's `QLPreviewController` is a faster start but brings its own
  chrome. Android: `android.graphics.pdf.PdfRenderer`, or the Jetpack `androidx.pdf` viewer. Markdown: a native renderer
  (for example Markwon on Android) or a web view styled as the 720px column.
- Keep the per-file reading position in app storage keyed by mxc URI. It is device-local, so it needn't match Desktop.
- The page field on touch opens a numeric keyboard. The module API doesn't exist on mobile.
- The research didn't check what Element X does with PDFs; check before building.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-005 Viewers keep keyboard focus after a click

**What:** In the picture, video and document viewers, a click on plain text or on the video keeps keyboard focus in the
viewer, so Escape and the viewer's other keys keep working.

**Behavior:**

- The viewer's root can take focus (`tabIndex -1`), so a click where no control is focuses the viewer rather than the
  page.
- Focused that way, the viewer draws no focus ring at the next key press, where browsers would ring the whole window.
  Scroll areas outside the tab order (`AutoHideScrollbar`), such as the timeline, also draw none after a click.
- Controls inside keep their focus ring.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- `.root:focus` in
  [VideoLightboxView.module.css](../packages/shared-components/src/telement/media/VideoLightboxView/VideoLightboxView.module.css)
  and
  [DocumentLightboxView.module.css](../packages/shared-components/src/telement/media/DocumentLightboxView/DocumentLightboxView.module.css),
  [\_ImageView.pcss](../apps/web/res/css/views/elements/_ImageView.pcss),
  [AutoHideScrollbar.module.css](../packages/shared-components/src/core/utils/Scrollbar/AutoHideScrollbar.module.css)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Focus after a click; decision log 2026-11-29,
  2026-12-01
- Tests: `VideoLightbox.test.browser.tsx` ("draws no focus ring around itself in the app's styles when a key is pressed
  after a click on the video"), `DocumentLightbox.test.browser.ts` ("draws no focus ring around itself in the app's
  styles when a key is pressed after a click on the sender's name"), `AutoHideScrollbar.test.tsx`,
  `ScrollPanel.test.browser.tsx`

**Mobile notes:** Not a touch concern. With a hardware keyboard, Escape should still close a viewer after a tap on its
content; key commands on the viewer's controller (iOS `UIKeyCommand`) or the activity's key handling (Android) do this
without focus tricks.

**Priority:** Desktop-only

**Parity:** Desktop ✓ · Android n/a · iOS n/a

### TL-MED-006 Save as… for every file

**What:** Every message with a file can be saved with Save as…, which asks where to put the file where the platform
allows it. Element's download buttons are gone.

**Behavior:**

- Where: the message menu's `Save as…` (download glyph) on any message with a file (`m.image`, `m.video`, `m.audio`
  including voice messages, `m.file`, `m.sticker`) whose content can be acted on; the save action of file tiles in the
  timeline and in the Files card; the file body's save control; the action bar's download action, which keyboard focus
  shows; and the Save as… button and Ctrl+S or Cmd+S in the picture, video and document viewers.
- The action bar's action is named `Save as…`, then `Downloading` or `Decrypting` with a spinner while it works, and is
  disabled meanwhile. The viewers' buttons are disabled while saving.
- Flow: in Chromium and Telement Desktop (File System Access API, `showSaveFilePicker`) the system's save dialog opens
  first with the suggested name, before the file is downloaded and decrypted. Browsers allow the dialog only while the
  click is handled, and a cancelled dialog costs no download. Cancelling does nothing. If the dialog can't open (the
  click is too old, the page is embedded), the file downloads instead. Other browsers download the file their usual way.
- Writing: the file is fetched, decrypted and written; a failed write discards the partial file, and Chromium deletes
  the empty file its dialog created.
- Name: the message's file name (`filename`, else `body`, else `download`). A picture, video or sound whose name has no
  extension the `mime` package knows (voice messages, stickers) gets one from `info.mimetype`: `audio/mpeg` → `mp3`,
  `audio/ogg` → `ogg`, `video/quicktime` → `mov`, else the type's first extension.
- Failure: an error dialog `Couldn't save the file`, `An error occurred while saving this file.` and the error's text.
- A module's `allowDownloadingMedia` hint for the message (module API) can forbid saving: the menu item and the viewer
  buttons are hidden while the answer is pending and when it is no; a failed check counts as no.
- An avatar opened in the picture viewer has no message: it saves from its address under the name the viewer was given
  (the person's or room's name), else `Image`.
- Removed from upstream: download buttons under media (`useDownloadMedia`, Element's `DownloadButton`), Electron's own
  picture context menu and `BasePlatform.allowOverridingNativeContextMenus()`.

**Data and interop:** None (local presentation only). Reads `filename` or `body`, `info.mimetype`, and `url` or `file`.

**Settings:** None.

**Desktop reference:**

- [saveFileAs.ts](../apps/web/src/telement/media/saveFileAs.ts),
  [saveMediaAs.ts](../apps/web/src/telement/media/saveMediaAs.ts) (`getSaveFileName`, `PREFERRED_EXTENSIONS`,
  `checkMediaSavingAllowed`), [useSaveMediaAs.ts](../apps/web/src/telement/media/useSaveMediaAs.ts),
  [MessageContextMenu.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.tsx) (`onSaveAsClick`),
  [FileBodyViewModel.ts](../apps/web/src/viewmodels/message-body/FileBodyViewModel.ts),
  [MBodyTileViewModel.tsx](../apps/web/src/viewmodels/message-body/MBodyTileViewModel.tsx),
  [EventTileActionBarViewModel.ts](../apps/web/src/viewmodels/room/EventTileActionBarViewModel.ts),
  [ActionBarView.tsx](../packages/shared-components/src/room/timeline/event-tile/actions/ActionBarView/ActionBarView.tsx)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Saving files; decision log 2026-11-12, 2026-11-23
- Tests: `saveFileAs.test.ts`, `saveMediaAs.test.ts` ("names a voice message after its type"),
  `MessageContextMenu.test.tsx`, `FileBodyViewModel.test.ts`, `EventTileActionBarViewModel.test.ts`; Playwright
  `right-panel/file-panel.spec.ts` "should save an image from the panel with the message menu's Save as…",
  `audio-player/audio-player.spec.ts` "should support downloading an audio file", `modules/custom-component.spec.ts`

**Mobile notes:**

- iOS: Save as… maps to `UIDocumentPickerViewController(forExporting:)`, where the user picks the folder in Files. Offer
  Save to Photos for pictures and videos (`PHPhotoLibrary`, which needs `NSPhotoLibraryAddUsageDescription`) and the
  share sheet (`UIActivityViewController`).
- Android: Save as… maps to `ACTION_CREATE_DOCUMENT` (Storage Access Framework) with the suggested name and mimetype;
  `MediaStore` saves straight to Pictures, Movies or Downloads; sharing uses `ACTION_SEND` with a `FileProvider` URI.
- Download and decrypt to a temporary file first, since a mobile picker needs no user gesture to be open; show progress
  and delete the temporary file afterwards.
- Keep the name rule, so voice messages save as `.ogg` and so on. Module hints don't exist on mobile.
- The item is in the long-press message menu (TL-TML-019).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-007 Download progress ring

**What:** Telegram's ring shows how far a picture, voice message or audio file has downloaded, with an × that cancels
the download and an arrow that starts it again.

**Behavior:**

- Ring: a 2px round-capped ring that fills clockwise from the top as bytes arrive (received over the response's
  `Content-Length`, rounded down to the percent), easing 0.2s linear between updates. While the size is unknown it is a
  quarter arc turning once a second, or once every 4 seconds with reduced motion (it never stops, so a stalled download
  doesn't look finished). It is a `progressbar` named `Downloading`, with the percent when known.
- Center: an × named `Cancel download` while downloading; after a cancel, a download arrow named `Download`.
- Large, over pictures: a 48px disc in the media overlay color (`rgb(0 0 0 / 55%)`, 65% hovered, 75% pressed) with a
  white ring 4px inside its edge and a 24px white glyph, centered over the picture's gray loading box or over its
  blurred preview. It takes the loading spinner's place when the picture has no blurhash. While it shows, clicking the
  picture doesn't open the viewer.
- Small, in players: a 32px disc in the play button's colors (TL-MED-008) with the ring 3px inside its edge and a 20px
  glyph, in the play button's place. The player is shown at its full size meanwhile, so the message doesn't grow when
  the real player replaces it: a voice message shows the waveform its content carries and its duration, an audio file
  its player.
- Counting: the file's `Content-Length`, else `info.size` for a part that hasn't started. An encrypted picture counts
  its file and its encrypted thumbnail together, as both are downloaded and decrypted; an unencrypted thumbnail loads
  through the browser and isn't counted. If any part's size is unknown, the ring turns instead.
- Cancel: stops every download of that file, in every view. A cancelled picture draws nothing, so the browser stops
  loading it. A cancelled download isn't an error: the ring stays with its arrow, and the file is fetched from the start
  when the arrow is pressed or the message shows again.
- When a file downloads twice at once (the timeline and Save as…), the first download's progress shows.
- Forced colors: `Canvas` fill, `CanvasText` ring and glyph, and a 1px `CanvasText` border. The focus ring is 2px, 1px
  outside the disc.

**Data and interop:** None (local presentation only). Uses `Content-Length`, `info.size` and `info.thumbnail_info.size`.

**Settings:** None.

**Desktop reference:**

- [MediaDownloadProgressView.tsx](../packages/shared-components/src/telement/media/MediaDownloadProgressView/MediaDownloadProgressView.tsx)
  and its
  [CSS](../packages/shared-components/src/telement/media/MediaDownloadProgressView/MediaDownloadProgressView.module.css),
  [MediaDownloadProgressViewModel.ts](../apps/web/src/viewmodels/telement/media/MediaDownloadProgressViewModel.ts),
  [mediaDownloads.ts](../apps/web/src/telement/media/mediaDownloads.ts) (`fetchMedia`, `getMediaDownload`,
  `cancelMediaDownload`), [MediaDownloadRing.tsx](../apps/web/src/telement/media/MediaDownloadRing.tsx),
  [AudioPlaceholder.tsx](../apps/web/src/telement/media/AudioPlaceholder.tsx),
  [VoiceMessagePlaceholder.tsx](../apps/web/src/telement/media/VoiceMessagePlaceholder.tsx),
  [getMediaDownloadParts.ts](../apps/web/src/telement/media/getMediaDownloadParts.ts),
  [Media.ts](../apps/web/src/customisations/Media.ts),
  [ImageBodyViewModel.ts](../apps/web/src/viewmodels/message-body/ImageBodyViewModel.ts) (`cancelDownload`,
  `restartDownload`), [MAudioBody.tsx](../apps/web/src/components/views/messages/MAudioBody.tsx)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Media downloads; decision log 2026-11-23
- Tests: `MediaDownloadProgressView.test.tsx`, `MediaDownloadProgressViewModel.test.ts`, `mediaDownloads.test.ts`,
  `getMediaDownloadParts.test.ts`, `AudioPlaceholderViewModel.test.ts`, `ImageBodyViewPlaceholder.test.tsx`,
  `MAudioBody.test.tsx`; stories Downloading, SizeUnknown, Cancelled, InPlayer, InPlayerCancelled

**Mobile notes:**

- Progress: iOS `URLSessionDownloadDelegate` or `Progress`; Android OkHttp or Ktor body progress. Element X loads media
  through the Rust SDK, which decrypts it; whether the SDK reports download progress is not confirmed. Without it, show
  the turning quarter arc.
- Cancel maps to cancelling the download's task or coroutine.
- Telegram's mobile apps draw the same ring. Telement downloads whenever media shows; there are no auto-download
  settings.
- Give the 32px ring a touch target of at least 44pt or 48dp.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-008 Play buttons, file icons and media badges

**What:** Media controls take Telegram's colors: accent fills with white glyphs on the page and in other people's
bubbles, white discs in the user's own bubbles, and fixed dark badges over pictures and videos.

**Behavior:**

- Color roles (`telement/tokens.css`, every theme; the accent's steps are in TL-FND-022):
    - `--tl-color-bg-media-icon`: Compound's `bg-accent-rest`. `--tl-color-on-media-icon`: `--tl-color-on-accent`,
      white.
    - `--tl-color-bg-media-play`: the icon fill; hovered `bg-accent-hovered`, pressed `bg-accent-pressed`.
      `--tl-color-on-media-play`: white.
    - `--tl-color-media-played`: `icon-accent-primary`, for the played part of a voice waveform and of an audio seek
      bar, and the seek bar's thumb.
    - In the user's own bubbles: the play button is a white disc (`--tl-color-on-bubble-own`) with the bubble's blue as
      its glyph, 90% white when hovered and the bubble's secondary white when pressed; the file icon is a translucent
      white fill with a white glyph and the bubble's separator as its border; the played part is the bubble's secondary
      white.
- Play button of voice and audio players: a 32px circle with 6px padding and a 20px glyph, a deeper accent on hover and
  press. Disabled, it fades as a whole to 50%. In forced colors the glyph is `ButtonText`.
- Voice message player in the timeline: a 48px row, its play button 8px from the top, bottom and start (counting the 1px
  border). Played waveform bars are `--tl-color-media-played`, only in the timeline: the composer's live recording marks
  every bar played.
- Audio seek bar: a gray track with the played part and the thumb in the played color; in right-to-left layouts the
  played part grows from the right.
- Over pictures and videos: `--tl-color-bg-media-overlay` `rgb(0 0 0 / 55%)` (hovered 65%, pressed 75%) with
  `--tl-color-on-media-overlay` `#ffffff`, the same in every theme so they read over any picture. Used by the video
  poster's play disc, the download ring, the time badge over media (TL-TML-011) and the media badge.
- Media badge: in the top start corner of a picture or video, 8px in, 2px by 8px padding, pill shaped, overlay fill,
  white 11px medium text on a 16px line (20px tall), ignoring the pointer. It holds the `GIF` label (TL-MED-010) and a
  video's length (TL-MED-001, tabular digits).
- Differs from upstream: Element's play buttons are gray, and its GIF badge was a bordered square 14px from the left
  with 5px padding.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [tokens.css](../packages/shared-components/src/telement/tokens.css),
  [PlayPauseButton.module.css](../packages/shared-components/src/audio/PlayPauseButton/PlayPauseButton.module.css),
  [SeekBar.module.css](../packages/shared-components/src/audio/SeekBar/SeekBar.module.css),
  [\_PlaybackContainer.pcss](../apps/web/res/css/views/audio_messages/_PlaybackContainer.pcss),
  [EventTileView.module.css](../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css)
  (own bubbles), [MediaBadge.module.css](../packages/shared-components/src/telement/media/MediaBadge.module.css)
- TELEMENT.md [Colors, type and components](../TELEMENT.md#colors-type-and-components), [Radius and
  spacing](../TELEMENT.md#radius-and-spacing) › Timeline pieces; decision log 2026-11-19
- Tests: `PlayPauseButton.test.tsx`, `ImageBodyViewGifBadge.test.tsx`, `VideoBodyViewDurationBadge.test.tsx`,
  `OwnBubbles.test.browser.ts`, `Bubbles.test.browser.ts`; Playwright `audio-player/audio-player.spec.ts` screenshots in
  the light, dark and high contrast themes

**Mobile notes:**

- Define these as color roles in the app's theme (a Compose color scheme extension, SwiftUI color assets), not per
  component, so own bubbles can repoint them.
- Element X's voice message item (Android `voicemessages`, iOS `VoiceMessage`) needs its play button, waveform and
  colors restyled.
- Keep a 44pt or 48dp touch target around the 32px button. Telegram's mobile apps also draw an accent disc, but their
  outgoing bubbles follow the chat theme (not confirmed by the research); follow Telement's roles above, a white disc
  in the user's own blue bubbles.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-009 Hidden media and Show media per room

**What:** Element's "Show media in timeline" choices still decide which media show. Telement moves where they are set,
adds Hide to the message menu, restyles the placeholder, and makes its own features obey the choice.

**Behavior:**

- Rules (upstream, kept): a choice made for one message on this device wins; then the user's own media always show; then
  the room's choice; then the account's: `Always hide`, `In private rooms` (rooms whose join rule is `invite`, `knock`,
  `restricted` or `knock_restricted`; public rooms and rooms whose join rule is unknown count as not private) or
  `Always show`, the default. Hidden media show a placeholder (`Show image`, `Show video` and so on); clicking it shows
  that message's media on this device.
- Account choice: Settings › Security & privacy, in a group of its own titled `Show media in timeline` with the help
  `Hidden media can always be shown by selecting it` and three radios. `Hide avatars of room and inviter` stays in the
  `Moderation and safety` group above it.
- Room choice: room settings › Notifications (the room's personal settings), after Sounds, as the same group with
  `Always hide` and `Always show` only. It is gone from the room's General tab. The Notifications tab's radio group lost
  its section heading.
- Message menu: `Hide` (eye with a slash) on a message whose media shows and can be hidden; it stores a hidden choice
  for that message on this device.
- Placeholder: fills the media's box in `bg-subtle-secondary`, with a 13px medium label in the accent's step for gray
  (`--tl-color-text-accent-on-gray`, TL-FND-023) and its icon 8px before it. Hover and keyboard focus switch the fill
  to the page color (`bg-canvas-default`, as upstream) and the label to the page's accent. The focus ring is drawn
  inside, following the card's corners.
- Telement's features obey it: the player skips round video messages whose media is hidden (TL-MED-023); a hidden round
  video message neither loops nor plays with sound, and one hidden while it plays stops; its reply quote is a plain
  circle (TL-MED-019); the user's own note shows while it uploads; clicking a sticker opens its pack only once its media
  may show.

**Data and interop:**

- Account data `io.element.msc4278.media_preview_config` (MSC4278, upstream), global and, for a room's choice, as room
  account data of the same type. Default when absent: `media_previews` `on`, `invite_avatars` `on`.

    ```json
    { "media_previews": "private", "invite_avatars": "off" }
    ```

    `media_previews` is `on`, `private` or `off`; `invite_avatars` is `on` or `off`. A room's account data lacking a
    key takes it from the global one, then from the default. The room setting writes only `on` or `off` for
    `media_previews`, and writes the whole object, so `invite_avatars` is copied in from the effective value.

- Device setting `showMediaEventIds` (upstream) in local storage: `{ [eventId]: boolean }`, the per-message choices.
  Never synced.
- Other MSC4278 clients read the same account data, so a choice made in Telement applies there too.

**Settings:** Settings › Security & privacy › Show media in timeline (account); room settings › Notifications › Show
media in timeline (room); `Hide avatars of room and inviter` in Moderation and safety.

**Desktop reference:**

- [MediaPreviewAccountSettings.tsx](../apps/web/src/components/views/settings/tabs/user/MediaPreviewAccountSettings.tsx)
  (`InviteAvatarsAccountSetting`),
  [SecurityUserSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/user/SecurityUserSettingsTab.tsx),
  [NotificationSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/NotificationSettingsTab.tsx),
  [MessageContextMenu.tsx](../apps/web/src/components/views/context_menus/MessageContextMenu.tsx) (`onHideMediaClick`),
  [HiddenMediaPlaceholder.module.css](../packages/shared-components/src/room/timeline/event-tile/body/HiddenMediaPlaceholder/HiddenMediaPlaceholder.module.css),
  [mediaVisibility.ts](../apps/web/src/utils/media/mediaVisibility.ts) (upstream rules),
  [media_preview.ts](../apps/web/src/@types/media_preview.ts),
  [MessagePlayer.ts](../apps/web/src/telement/player/MessagePlayer.ts) (`isPlayable`)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Settings tabs, Player
- Tests: `MediaPreviewAccountSettings.test.tsx`, `NotificationSettingsTab.test.tsx`, `HiddenMediaPlaceholder.test.tsx`,
  `MessageContextMenu.test.tsx`, `VideoNoteBodyViewModel.test.ts` ("neither loops nor decrypts on screen while media is
  hidden", "doesn't play with sound while media is hidden, and stops once it is hidden"), `MessagePlayer.test.ts`;
  Playwright `timeline/timeline.spec.ts` "should be able to hide a video"

**Mobile notes:**

- Read and write the same account data and room account data. Check what matrix-rust-sdk and Element X already offer for
  MSC4278; the research doesn't cover it.
- Keep the per-message choices in local storage only.
- The `Hide` item belongs in the long-press message menu.

**Priority:** P0 (the user's choice to hide media must hold on every device)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-010 GIFs autoplay by default

**What:** Animated pictures loop in chats unless the user turns `Autoplay GIFs` off. Element's default is off.

**Behavior:**

- On (default): animated pictures loop in the timeline. The same setting animates custom emoji and custom reactions
  (upstream).
- Off, or forced off by reduced motion: an animated picture shows a still (its thumbnail when that is a still, else its
  first frame drawn on a canvas) with the `GIF` media badge (TL-MED-008), and plays while hovered or keyboard focused,
  hiding the badge meanwhile.
- Under reduced motion the switch is disabled with `Off while your system is set to reduce motion.` (TL-FND-053).
- Animated means `info["org.matrix.msc4230.is_animated"]` is true or, without that flag, the mimetype may be animated
  (`image/gif`, `image/webp`, `image/png`, `image/apng`, `image/avif`) and the file turns out to be (upstream
  detection).
- Stickers follow `Loop animated stickers` (TL-STK-010) and never get the badge.

**Data and interop:** Account setting `autoplayGifs` in `im.vector.web.settings` (roams between Telement and Element Web
sessions). Animated flags: TL-DAT-008.

**Settings:** Settings › Preferences › `Images, GIFs and videos` › `Autoplay GIFs` (account, default true, with
`ReducedMotionController`).

**Desktop reference:**

- [Settings.tsx](../apps/web/src/settings/Settings.tsx) (`autoplayGifs`),
  [ImageBodyViewModel.ts](../apps/web/src/viewmodels/message-body/ImageBodyViewModel.ts) (`gifLabel`,
  `showAnimatedContentOnHover`),
  [ImageBodyView.tsx](../packages/shared-components/src/room/timeline/event-tile/body/MImageBodyView/ImageBodyView.tsx),
  [MImageReplyBody.tsx](../apps/web/src/components/views/messages/MImageReplyBody.tsx) (`autoplaysAnimation`,
  `playsAnimationOnHover`, `labelsAnimation`), [animationMode.ts](../apps/web/src/telement/media/animationMode.ts),
  [ReducedMotionController.ts](../apps/web/src/settings/controllers/ReducedMotionController.ts)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Defaults; decision log 2026-11-11, 2026-11-30
- Tests: `ImageBodyViewModel.test.ts`, `ImageBodyViewGifBadge.test.tsx`, `animationMode.test.ts`,
  `ReducedMotionController.test.ts`

**Mobile notes:**

- Animated pictures: Coil's animated decoders or Glide on Android; an animated image view (such as SDWebImage) on iOS,
  or whatever Element X already uses for timeline media (check whether it animates GIFs).
- Touch has no hover. With autoplay off, a tap could play the GIF in place and a second tap open the viewer, but that
  changes what a tap does; ask the owner before building it (TL-FND-053 suggests tap or press to play).
- Reduced motion: iOS `UIAccessibility.isReduceMotionEnabled`; Android "Remove animations"
  (`ValueAnimator.areAnimatorsEnabled()`).
- Telegram's mobile apps have Data and Storage › Autoplay media › GIFs, on by default (not confirmed by the research).

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-011 Picture compression before sending

**What:** Telement Desktop shrinks the still pictures the user sends, as Telegram does, and sends whichever of the
original and the copy is smaller.

**Behavior:**

- Which files: every file sent through the upload flow (picked, pasted, dropped, and the files after `Upload all`) of
  type `image/jpeg`, `image/png`, `image/webp`, `image/bmp` or `image/tiff` that isn't animated, while `Media.compress`
  is on. The upload dialog's `Compress images` checkbox sets it (TL-CMP-015). Animated PNG and WebP and unknown formats
  go as they are. The browser build has no helper and never compresses.
- Rules (the native helper's `image` command):
    - Turn the picture as its EXIF orientation says, then scale it down (never up) so its longer side is at most 2560px,
      with Lanczos3, rounding each side and keeping at least 1px.
    - Keep its ICC color profile and drop every other piece of metadata (EXIF including location, XMP and so on).
    - Opaque (no alpha channel, or one that is fully opaque everywhere, as screenshots often have): a progressive JPEG
      at quality 85 with optimized Huffman tables and the profile embedded.
    - Transparent: a PNG with the best compression and adaptive filtering, with the profile where it can be embedded.
- Keep the smaller: the copy is sent only when it is strictly smaller. It is renamed for its type when the name had an
  extension (`Screenshot.png` becomes `Screenshot.jpg`; `image/jpeg` → `jpg`, `image/png` → `png`, `image/gif` → `gif`)
  and keeps the file's modification time.
- Limits: files over 200 MiB and empty files skip the helper; the helper gives up after 60 seconds (120 for GIFs); any
  failure sends the original. Only a GIF from the GIFs tab can be cancelled while the helper runs (its × in the upload
  bar, TL-STK-019), which stops waiting for it; a picked, pasted or dropped file enters the upload bar only once it is
  compressed.
- The rest is Element's: it reads the size and makes the thumbnail and blurhash from the file that is sent, and its labs
  option `feature_strip_upload_metadata` (`Remove location and other metadata from uploads`, with a per-file choice in
  the upload dialog) still applies.

**Data and interop:** An ordinary upstream `m.image`. Only these change: the file name in `body` gets the new extension
(Element's uploads set no `filename`), and `info.mimetype` (`image/jpeg` or `image/png`), `info.size`, `info.w` and
`info.h` are the copy's. Every client shows it as any picture.

**Settings:** Device setting `Media.compress` (local storage, default true). It has no row in Settings; the upload
dialog's checkbox sets it.

**Desktop reference:**

- [still.rs](../apps/desktop/native/telement-media/src/still.rs) (`StillOptions` `max_side` 2560, `jpeg_quality` 85),
  [mediaHelper.ts](../apps/desktop/src/telement/mediaHelper.ts) (`MAX_INPUT_BYTES`, `TIMEOUTS_MS`),
  [compressForSending.ts](../apps/web/src/telement/media/compressForSending.ts) (`STILL_TYPES`, `compressedCopy`),
  [ContentMessages.ts](../apps/web/src/ContentMessages.ts), [BasePlatform.ts](../apps/web/src/BasePlatform.ts)
  (`supportsMediaCompression`, `compressMedia`), [ipc.ts](../apps/desktop/src/ipc.ts) (`compressMedia`)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Compressed pictures and GIFs, [Media
  helper](../TELEMENT.md#media-helper); decision log 2026-12-07
- Tests: `still.rs` unit tests (`scales_an_opaque_image_to_the_longest_side_as_a_jpeg`,
  `sends_an_opaque_alpha_channel_as_a_jpeg`, `keeps_transparency_as_a_png`,
  `turns_an_image_as_its_exif_orientation_says`, `leaves_animations_and_gifs_to_others`), `compressForSending.test.ts`
  ("sends a screenshot as the smaller JPEG the helper made, named for its new type"), `mediaHelper.test.ts`,
  `UploadConfirmDialog.test.tsx`

**Mobile notes:**

- Recommended: build the helper's still and GIF code as a library (UniFFI or a C ABI), since iOS can't run the helper as
  a process (TL-NTF-009); the output then matches Desktop's. The output needn't be byte for byte the same, but the rules
  must be.
- iOS natively: ImageIO's `CGImageSourceCreateThumbnailAtIndex` with `kCGImageSourceThumbnailMaxPixelSize` 2560,
  `kCGImageSourceCreateThumbnailWithTransform` and `kCGImageSourceCreateThumbnailFromImageAlways`, then
  `CGImageDestination` with `kCGImageDestinationLossyCompressionQuality` 0.85 and `kCGImagePropertyJFIFIsProgressive`,
  keeping the color space and not copying EXIF or location.
- Android natively: `ImageDecoder` with a target size (or `BitmapFactory` with `inSampleSize`), `ExifInterface` for the
  orientation, `Bitmap.compress(JPEG, 85)` (baseline rather than progressive) or PNG for transparency.
- Camera photos on iPhones are HEIC, which Desktop never sees and most other clients can't show: convert HEIC and HEIF
  to JPEG under the same rules before sending.
- Telegram mobile's choice of sending compressed or as a file maps to `Media.compress` and the upload sheet's switch.
  Check whether Element X already has a media upload optimization setting to reuse.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-012 GIF re-encoding with gifski

**What:** Telement Desktop re-encodes the GIFs the user sends with gifski, which usually shrinks them a lot, and sends
the smaller file.

**Behavior:**

- Which files: `image/gif` files from the upload flow and GIFs from GIPHY (TL-STK-019), while `Media.compress` is on, on
  Desktop only. GIFs sent again from the user's GIFs reuse the copy already uploaded and aren't compressed again
  (TL-STK-020).
- gifski settings: quality 80, lossy quality 60, motion quality 60 (measured to shrink GIPHY's originals by about 60%),
  `fast` off, with gifsicle's optimizations. The size isn't changed.
- Timing: each frame keeps its delay; a delay of 0 or 1 hundredth shows as 10 hundredths, as browsers show it, and no
  frame is shorter than 0.02s. The loop count is kept (forever or a number of times).
- Keep the smaller, as in TL-MED-011; the helper gives up after 120 seconds; the 200 MiB, empty file and failure rules
  are the same.

**Data and interop:** An ordinary `m.image` with `info.mimetype` `image/gif`; GIFs sent from the GIFs tab carry the
animated flags (TL-STK-019, TL-DAT-008).

**Settings:** `Media.compress` (device, default true).

**Desktop reference:**

- [animation.rs](../apps/desktop/native/telement-media/src/animation.rs) (`GifOptions`, `shown_delay`, `encode_gif`,
  `collect_frames`), [Cargo.toml](../apps/desktop/native/telement-media/Cargo.toml) (gifski with the `gifsicle`
  feature), [compressForSending.ts](../apps/web/src/telement/media/compressForSending.ts),
  [sendGif.ts](../apps/web/src/telement/gifs/sendGif.ts)
- TELEMENT.md [Media helper](../TELEMENT.md#media-helper) › What it does, Keep the smaller, Licenses
- Tests: `animation.rs` unit tests (frame delays and loop counts), `compressForSending.test.ts` ("re-encodes a GIF,
  keeping a name without an extension")

**Mobile notes:** gifski is a Rust crate with a C API that builds for iOS and Android; it is AGPL-3.0-or-later and its
libimagequant GPL-3.0-or-later, which an AGPL app may include. Skipping GIF compression on mobile is acceptable at
first. Telegram itself converts GIFs to MP4; Telement keeps GIF so every Matrix client shows it.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-013 Video message recording stage

**What:** While a round video message records, the camera shows as a large circle over the dimmed chat, with a ring that
fills over the one-minute limit.

**Behavior:**

- Starting: holding the record button in video mode (TL-CMP-010, TL-CMP-011), after the access check (TL-MED-015). If
  the device list has no camera or no microphone, `Connect a camera and a microphone` shows instead.
- Devices: the camera and microphone chosen in Settings › Voice & video. The camera is asked for 512 × 512 at 30fps,
  square, cropped and scaled; the microphone uses the user's automatic gain, echo cancellation and noise suppression
  settings.
- Warm-up: cameras send dark first frames, so recording (and the timer) starts once 10 frames have been drawn, or after
  1 second.
- Stage: a 264px circle with the shadow `0 6px 24px rgb(0 0 0 / 22%)`, filled with `bg-subtle-secondary` until the
  picture arrives, centered on the chat's timeline above the composer and following its size. A 4px accent ring
  (`bg-accent-rest`, round caps) whose inner edge is 4.5px outside the circle fills clockwise from the top over 60
  seconds; it is hidden at 0. The live picture is mirrored, as people expect to see themselves; the recording isn't. The
  stage is an image named `Camera preview`.
- Dim: everything behind (the header, the timeline, the room list, a thread's room beside it) is dimmed with the dialog
  backdrop color, fading in over 0.2s (no fade with reduced motion). The composer stays above it, in use. The camera
  sits under dialogs, so the discard question shows over it.
- Limit: at 60 seconds the recording stops and waits as if locked: the ring is full, the circle shows the first recorded
  frame, and the round button is Send. Nothing is sent by itself.
- Locked: the live picture stays; there is no playback of the recording before sending, as in Telegram for macOS. The
  hint reads `Click outside of circle to cancel`; a click elsewhere asks `Discard this video message?`; Escape cancels
  and Enter sends.
- A recording shorter than 0.5 seconds is thrown away with the `Hold longer to record` toast (TL-CMP-011).
- A device that goes away or a recorder error during recording discards it and shows `Unable to start the camera`. An
  encoder that doesn't stop within 5 seconds fails the same way.

**Data and interop:** None by itself; the file is TL-MED-014.

**Settings:** The camera and microphone in Settings › Voice & video (upstream).

**Desktop reference:**

- [VideoNoteRecorder.ts](../apps/web/src/telement/video-notes/VideoNoteRecorder.ts) (`WARM_UP_FRAMES` 10,
  `WARM_UP_TIMEOUT_MS` 1000, `VIDEO_NOTE_MAX_SECONDS` 60, `MIN_RECORDING_SECONDS` 0.5, `STOP_TIMEOUT_MS` 5000),
  [VideoNoteCameraView.tsx](../packages/shared-components/src/telement/room/composer/VideoNoteCameraView/VideoNoteCameraView.tsx)
  and its
  [CSS](../packages/shared-components/src/telement/room/composer/VideoNoteCameraView/VideoNoteCameraView.module.css),
  [ComposerRecorder.tsx](../apps/web/src/telement/composer/ComposerRecorder.tsx) (`useCameraPosition`),
  [ComposerRecorderViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.ts),
  [\_VideoNotes.pcss](../apps/web/res/css/telement/_VideoNotes.pcss)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › The record button, While recording;
  decision log 2026-12-02, 2026-12-11
- Tests: `VideoNoteRecorder.test.ts`, `VideoNoteRecorder.test.browser.ts` ("records a square H.264 MP4 note that plays
  with its length and seeks", "throws away a recording shorter than half a second"), `VideoNoteCameraView.test.tsx`,
  `ComposerRecorderViewModel.test.ts`; stories Starting, Recording, Stopped; Playwright
  `video-notes/video-notes.spec.ts` ("records a note by holding the record button, which another user sees as a circle
  and plays", "locks a recording dragged up, which the round button then sends", "asks over the camera whether to
  discard a locked recording", "cancels a recording dragged left")

**Mobile notes:**

- iOS: an `AVCaptureSession` with the front camera, `AVCaptureVideoDataOutput` and `AVCaptureAudioDataOutput`, an
  `AVAudioSession` in `.playAndRecord`, and a circular, mirrored preview layer. Android: CameraX `Preview` with a
  circular clip, plus frame access for encoding (TL-MED-014).
- Telegram for iOS and Android show a locked recording for review before sending (TELEMENT.md), and start on the front
  camera with a flip button (not confirmed by the research). Telement Desktop uses the camera chosen in Settings › Voice
  & video, has no flip button and no review. Ask the owner which to follow on mobile.
- Keep the 60-second ring and the stop-and-wait at the limit.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-014 Video message encoding

**What:** A round video message is a 512 × 512 MP4 that holds only the circle, so every client can play it and nothing
outside the circle leaves the device.

**Behavior:**

- Picture: each camera frame is cropped to its centered square, scaled to 512 × 512 and drawn clipped to the circle
  (radius 256) on black. This happens before encoding, so the encoder, the preview and the thumbnail never see what the
  camera saw around the circle.
- Video: H.264 Constrained Baseline, level 3.0 (`avc1.42E01E`), up to 1,000,000 bit/s, 30fps, a key frame every second.
- Audio: AAC-LC (`mp4a.40.2`) at 64,000 bit/s. Desktop falls back to Opus in MP4 only where Chromium has no AAC encoder
  (Linux).
- Container: MP4, never WebM, which Apple's players can't play. The file is flat: `ftyp`, then a `moov` that lists every
  sample, then one `mdat`. Chromium's recorder writes fragmented MP4 with empty sample tables and wrong lengths, so
  `flattenMp4` rewrites it without re-encoding; Firefox and Media3 (Element X Android) would otherwise take the first
  fragment's length for the video's and couldn't seek.
- Length: from the file's samples (the longest track), in milliseconds, for `info.duration`.
- Thumbnail: the first recorded frame (after the warm-up), the whole 512 × 512 square with its black corners, as a JPEG
  at quality 0.8.
- Blurhash: from a 32 × 32 copy of the thumbnail whose pixels outside the circle are painted the circle's average color,
  so the black corners don't darken it; 4 × 4 components.

**Data and interop:** The file and thumbnail behind TL-DAT-009's content: `info.mimetype` `video/mp4` (no codecs
parameter), `info.w` and `info.h` 512, `info.duration` in milliseconds, `info.size`, `info.thumbnail_info` `{ mimetype:
"image/jpeg", size, w: 512, h: 512 }` and `info["xyz.amorgan.blurhash"]`. Clients without MSC4546 show an ordinary
square video; the circle is in the pixels.

**Settings:** None.

**Desktop reference:**

- [VideoNoteRecorder.ts](../apps/web/src/telement/video-notes/VideoNoteRecorder.ts) (`VIDEO_NOTE_SIZE` 512,
  `VIDEO_BITS_PER_SECOND` 1000000, `AUDIO_BITS_PER_SECOND` 64000, `FRAME_RATE` 30, `KEY_FRAME_INTERVAL_MS` 1000,
  `THUMBNAIL_QUALITY` 0.8, `BLURHASH_SIZE` 32, `MIME_TYPES`, `drawCircle`, `fillAroundCircle`),
  [flattenMp4.ts](../apps/web/src/telement/video-notes/flattenMp4.ts)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › The file; decision log 2026-12-02,
  2026-12-11
- Tests: `VideoNoteRecorder.test.ts`, `VideoNoteRecorder.test.browser.ts`, `flattenMp4.test.ts`,
  `flattenMp4.test.browser.ts`

**Mobile notes:**

- iOS: `AVAssetWriter` with H.264 (`AVVideoProfileLevelH264Baseline30`, `AVVideoAverageBitRateKey` 1000000,
  `AVVideoMaxKeyFrameIntervalKey` 30, `AVVideoExpectedSourceFrameRateKey` 30) and AAC at 64 kbit/s. Draw the masked
  circle into 512 × 512 pixel buffers with Core Image or Metal before appending. Set `shouldOptimizeForNetworkUse` so
  `moov` comes first, and don't set `movieFragmentInterval`, which writes fragments.
- Android: `MediaCodec` `video/avc` with `AVCProfileBaseline`, `KEY_BIT_RATE` 1000000, `KEY_FRAME_RATE` 30 and
  `KEY_I_FRAME_INTERVAL` 1, fed through an input surface where OpenGL ES draws the masked circle; AAC-LC 64 kbit/s;
  `MediaMuxer` writes a flat MP4. CameraX's `VideoCapture` can't mask frames before encoding, so draw through GL (or use
  Media3 Transformer with an effect).
- Use AAC on both platforms. The output must match these rules and TL-DAT-009, not Desktop's bytes.
- Element X: research found no recording or circle rendering in either app.

**Priority:** P0 (other clients must be able to play the file)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-015 Camera and microphone permission first

**What:** Before recording, Telement checks whether it may use the camera and microphone without opening them, asks when
needed, and explains a refusal with where to allow them, so the recording stage never opens onto an error.

**Behavior:**

- When: switching the record button to either mode (a click, the arrow keys or the shortcut, TL-CMP-010), and pressing
  it to record. Video needs the camera and the microphone; voice the microphone. The mode switches only once its devices
  can be used.
- Checking without opening the devices: Desktop asks the system first (Electron `systemPreferences.getMediaAccessStatus`
  on macOS and Windows: `not-determined`, `granted`, `denied` or `restricted`; Linux answers `unknown`). Then the
  browser's Permissions API (`navigator.permissions.query` for `camera` or `microphone`). Where neither can tell, or the
  browser answers `prompt`, a device of that kind with a name counts as allowed, since browsers name devices only to
  pages that may use them; otherwise the user is asked.
- Outcome: all allowed, recording goes ahead. Any refused, the reason is explained without showing the recording stage.
  Otherwise the devices are opened briefly so the system or the browser asks, closed again at once, and recording starts
  only at the next press, because the system's question takes the pointer and the button never hears the release.
- Explanations for video messages (title `Allow the camera and microphone` unless noted):
    - Restricted by device management: `This device doesn't let %(brand)s use the camera or the microphone. Ask whoever
      manages it to allow them.`
    - Refused, in Telement for macOS: a question with an `Open System Settings` button, saying `%(brand)s needs your
      camera and microphone to record video messages. Allow %(brand)s in System Settings › Privacy & Security › Camera
      and Microphone, then try again.` The button opens
      `x-apple.systempreferences:com.apple.preference.security?Privacy_Camera`, or `?Privacy_Microphone` when only the
      microphone is refused (the camera is checked first). macOS asks only once, so only System Settings can allow them
      again.
    - Refused, on Windows: `… Allow desktop apps to use them in Settings › Privacy & security › Camera and Microphone,
      then try again.`; in other desktop builds: `… Allow %(brand)s to use them, then try again.`; in a browser: `…
      Allow this site to use them in your browser's site settings, then try again.`
    - No device (`NotFoundError`, `OverconstrainedError`, or none listed): `Connect a camera and a microphone`,
      `%(brand)s needs a camera and a microphone to record video messages. Connect them, or choose them in Settings ›
      Voice & video, then try again.`
    - Busy or failed: `Unable to start the camera`, `Another app may be using the camera or the microphone. Close it,
      then try again.`
    - Can't record MP4: `Video messages can't be recorded here`, `This browser can't record video as MP4. Record video
      messages in %(brand)s Desktop or a Chromium-based browser.`
- Voice messages keep Element's microphone dialogs.
- Not yet checked by hand in a signed macOS build.

**Data and interop:** None on the wire. Desktop IPC: `getMediaAccessStatus(camera | microphone)` returns
`not-determined`, `granted`, `denied`, `restricted` or `unknown`; `openMediaPrivacySettings(kind)` (macOS only). Strings
`telement|video_note|access_*`, `no_device_*`, `failed_*`, `unsupported_*`, `open_system_settings`.

**Settings:** None.

**Desktop reference:**

- [recordingAccess.ts](../apps/web/src/telement/video-notes/recordingAccess.ts),
  [showRecorderError.tsx](../apps/web/src/telement/video-notes/showRecorderError.tsx),
  [ComposerRecorderViewModel.ts](../apps/web/src/viewmodels/telement/composer/ComposerRecorderViewModel.ts)
  (`checkAccess`), [BasePlatform.ts](../apps/web/src/BasePlatform.ts) (`MediaAccessKind`, `MediaAccessStatus`,
  `canOpenMediaPrivacySettings`), [ElectronPlatform.tsx](../apps/web/src/vector/platform/ElectronPlatform.tsx),
  [ipc.ts](../apps/desktop/src/ipc.ts) (`MAC_MEDIA_PRIVACY_SETTINGS`)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › Permission first, Not yet checked by
  hand; decision log 2026-12-02, 2026-12-11
- Tests: `recordingAccess.test.ts` ("needs every device, and doesn't open any to find out", "asks by opening the
  devices, and closes them again"), `showRecorderError.test.ts`, `ComposerRecorderViewModel.test.ts`, `ipc.test.ts`

**Mobile notes:**

- iOS: `AVCaptureDevice.authorizationStatus(for: .video)` and the microphone's record permission (`AVAudioApplication`
  on iOS 17 and later); `notDetermined` → request; `denied` or `restricted` → explain, with a button that opens
  `UIApplication.openSettingsURLString` (the app's page in Settings). iOS also asks only once.
- Android: `checkSelfPermission` for `CAMERA` and `RECORD_AUDIO`, a rationale when
  `shouldShowRequestPermissionRationale` says so, and `Settings.ACTION_APPLICATION_DETAILS_SETTINGS` once the user has
  refused for good. `DevicePolicyManager.getCameraDisabled` covers managed devices.
- The wording needs mobile versions (Settings › Telement rather than System Settings): new strings.
- The next-press rule applies on mobile too: the system's prompt interrupts the hold gesture.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-016 Camera and microphone usage strings

**What:** When macOS asks the user to allow the camera and microphone, it shows Telement's own words instead of
Electron's generic ones.

**Behavior:**

- Camera: `Telement uses the camera for video messages and calls.`
- Microphone: `Telement uses the microphone for voice and video messages and calls.`

**Data and interop:** macOS `Info.plist` keys `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`, merged by
electron-builder from `config.mac.extendInfo`.

**Settings:** None.

**Desktop reference:**

- [packaging.ts](../apps/desktop/telement/packaging.ts) (`extendInfo`),
  [variant.test.ts](../apps/desktop/src/telement/variant.test.ts) ("says what the camera and microphone are for when
  macOS asks to allow them")
- TELEMENT.md [What makes it Telement](../TELEMENT.md#what-makes-it-telement)

**Mobile notes:**

- iOS requires `NSCameraUsageDescription` and `NSMicrophoneUsageDescription` in `Info.plist` (an app that opens the
  camera without them is stopped). Use the same words, and add `NSPhotoLibraryAddUsageDescription` if Save to Photos is
  offered (TL-MED-006).
- Android declares `CAMERA` and `RECORD_AUDIO` in the manifest and shows a rationale in the same words before asking.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-017 Sending a video message

**What:** A recorded note shows in the chat at once, playing from memory while it uploads, and is sent as an MSC4546
`m.video` once both of its files are up.

**Behavior:**

- Echo: the note's content, still without files, is added as a pending message (queued) in the room or thread, with an
  ID of the form `~<roomId>:<txnId>`. Its circle plays the recording from memory, and it always shows, even when the
  user hides media.
- Upload: the video and the thumbnail upload together, encrypted in encrypted rooms. Progress is the bytes sent of both
  over both sizes. The circle shows a 48px `rgb(0 0 0 / 50%)` disc with a 2.5px white ring filling clockwise from the
  top and a 20px ×, named `Cancel sending`: pressing it stops both uploads and removes the message.
- Failure: if one upload fails, the other stops and the message is marked unsent (Element's failed mark, with Resend and
  Delete). Resend uploads both files again, then sends. If the uploads succeeded and only sending failed, Resend sends
  with the files already uploaded.
- After a restart, a note left unsent has lost its recording: its circle shows `Error decrypting video` and Resend
  removes it.
- Sending: once both files are up, the echo's content gains them and goes through the client's send path; the in-memory
  recording is freed once the note is sent or cancelled and no view plays it.
- Replies and threads: the content carries Element's reply relation and `m.mentions` for the replied-to author, or the
  thread relation, as the composer does.
- A direct message not created yet shows no echo: once the room exists both files upload and the note is sent; a failure
  there is only logged.
- Until it is sent the note has no file, so it has no Save as… (`MediaEventHelper.isEligible` is false).

**Data and interop:** Normative format in TL-DAT-009. As sent in an unencrypted room:

```json
{
    "msgtype": "m.video",
    "body": "Video message.mp4",
    "url": "mxc://example.org/video",
    "info": {
        "mimetype": "video/mp4",
        "size": 482113,
        "w": 512,
        "h": 512,
        "duration": 7420,
        "thumbnail_url": "mxc://example.org/thumbnail",
        "thumbnail_info": { "mimetype": "image/jpeg", "size": 23011, "w": 512, "h": 512 },
        "xyz.amorgan.blurhash": "LKO2?U%2Tw=w]~RBVZRi};RPxuwH"
    },
    "m.mentions": {},
    "org.interferolog.circle": true
}
```

In encrypted rooms `file` (an `EncryptedFile`) replaces `url`, and `info.thumbnail_file` replaces `info.thumbnail_url`.
Element's mention handling always adds `"m.mentions"`, which stays empty unless the note replies to someone else. A
reply adds `"m.relates_to": { "m.in_reply_to": { "event_id": "$event" } }` and puts the replied-to author in
`m.mentions.user_ids`.
The body is a file name because Element shows a video only when its name's extension matches its mimetype; Telement
itself shows `Video message`.

**Settings:** None.

**Desktop reference:**

- [sendVideoNote.ts](../apps/web/src/telement/video-notes/sendVideoNote.ts),
  [VideoNoteUpload.ts](../apps/web/src/telement/video-notes/VideoNoteUpload.ts) (`addVideoNoteEcho`, `resendVideoNote`),
  [createVideoNoteContent.ts](../apps/web/src/telement/video-notes/createVideoNoteContent.ts) (`VIDEO_NOTE_BODY`,
  `withUploadedFiles`), [Resend.ts](../apps/web/src/Resend.ts),
  [MediaEventHelper.ts](../apps/web/src/utils/MediaEventHelper.ts) (`isEligible`)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › Sending; decision log 2026-12-02
- Tests: `sendVideoNote.test.ts` ("shows the note at once as a queued echo playing the recording", "cancels the upload
  and removes the echo", "leaves the echo unsent when the upload fails, and Resend uploads it again", "drops an unsent
  note left from an earlier session, whose recording is gone", "uploads into a direct message once it exists, without an
  echo"), `createVideoNoteContent.test.ts`, `VideoNoteBodyViewModel.test.ts` (uploading); story Uploading

**Mobile notes:**

- matrix-rust-sdk: send through the timeline's send queue, which gives the local echo and retries, with the thumbnail,
  and add `"org.interferolog.circle": true` through `UploadParameters.extra_content_json` (merged recursively), or set
  ruma's `VideoMessageEventContent.circle`, which matrix-sdk-ffi 0.21.0 enables with `unstable-msc4546` (research §2).
  Use the file name `Video message.mp4`.
- Check that the SDK writes the blurhash as `xyz.amorgan.blurhash` and `info.duration` in milliseconds, and whether its
  send queue reports upload progress for the ring and can abort a media upload for the ×.
- Ruma reads only the unstable key; Telement also reads `m.circle` (TL-DAT-009).

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-018 Video messages in the timeline

**What:** A round video message is a 280px circle without a bubble that loops silently while it is on screen, and plays
with sound, growing to 360px, when clicked.

**Behavior:**

- Which messages: an `m.video` whose `org.interferolog.circle` or `m.circle` is exactly `true` (TL-DAT-009). Its
  `info.mimetype` is trusted when it is `video/*` (and the thumbnail's when it is `image/*`), skipping Element's file
  name check.
- Size: 280px in every layout and whatever the image size setting; narrower timelines shrink it (at most the full width,
  square). Where pictures are capped, as in the pinned messages card (150px), the circle is capped too; under 200px the
  muted mark is 24px, 6px from the top, with a 14px glyph, and the length sits 4px from the corner.
- No bubble in any layout. The time and checks sit beside it, as frosted pills on a colored wallpaper (TL-TML-032).
- Drawing: the video fills the circle (`cover`), scaled 1.02 so the dark edge the compression leaves at the circle's rim
  doesn't show. The circle's own fill is `bg-subtle-secondary`.
- States: loading, only while an encrypted note decrypts to play, is a spinner in the gray circle; hidden is a 24px eye
  over `Show video` (13px medium) inside the circle, the whole circle being the button, with its focus ring inside;
  error is a file error icon and `Error decrypting video`; ready.
- Silent loop: with `Autoplay video messages` on (the default), the note loops muted at 1× while any part of it is in
  its timeline's view and the window isn't hidden, and stops otherwise. With the setting off, or under reduced motion,
  it shows its thumbnail and loops only while hovered or focused. It preloads the whole file while it loops, else only
  the metadata. An encrypted note decrypts its thumbnail at once and its video only once it first has to loop or play.
- Marks while looping silently: a 30px `rgb(0 0 0 / 45%)` disc with a 16px white muted glyph, centered 10px from the
  top; the note's length (`info.duration`, else the file's) in a media badge 8px from the bottom start corner.
- Playing with sound: a click (button `Play video message`, a toggle) plays it from the start, with sound, at the shared
  speed (TL-MED-022), pitch kept. The circle grows to 360px (width eases 0.2s, none with reduced motion), capped where
  pictures are capped. A 3px `rgb(255 255 255 / 80%)` round-capped ring fills clockwise from the top with the time
  played, and the badge shows the time played in whole seconds. A click pauses it (`Pause video message`): a 48px white
  play glyph with a soft shadow shows in the middle; another click plays on.
- At its end it returns to the 280px silent loop, and the player plays the next voice or video message (TL-MED-023).
- Other media: it pauses voice messages, audio files and another note as it starts, and any of them starting pauses it;
  so does a video starting in the viewer.
- While it plays with sound the player keeps it, so scrolling it away or opening another chat doesn't restart it: it
  floats (TL-MED-025) and goes back to its place when the message shows again.
- Hidden media: it neither loops nor plays with sound; hidden while playing, it stops. The user's own note shows while
  it uploads (TL-MED-017).
- Where interaction is off (reply previews, the Forward dialog) and in exports it never plays; an export links the file.
- Differs from upstream: Element shows every `m.video` as an inline video player, flag or not.

**Data and interop:** Reads TL-DAT-009's content.

**Settings:** `autoplayVideo` (account, in `im.vector.web.settings`), default true where Element's is false, labeled
`Autoplay video messages` (English override), in Settings › Preferences › `Images, GIFs and videos`, forced off under
reduced motion (`ReducedMotionController`). It affects only round video messages.

**Desktop reference:**

- [VideoNoteBodyView.tsx](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteBodyView.tsx)
  and its
  [CSS](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteBodyView.module.css),
  [useNoteVisibility.ts](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/useNoteVisibility.ts),
  [VideoNoteBodyViewModel.ts](../apps/web/src/viewmodels/telement/message-body/VideoNoteBodyViewModel.ts)
  (`VIDEO_NOTE_DIAMETER` 280, `VIDEO_NOTE_PLAYING_DIAMETER` 360),
  [VideoNoteBodyFactory.tsx](../apps/web/src/telement/video-notes/VideoNoteBodyFactory.tsx),
  [MessageEvent.tsx](../apps/web/src/components/views/messages/MessageEvent.tsx),
  [videoNotePlayback.ts](../apps/web/src/telement/video-notes/videoNotePlayback.ts),
  [validateMediaMimetype.ts](../apps/web/src/telement/media/validateMediaMimetype.ts)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › In the chat; decision log 2026-12-02,
  2026-12-12 (a note is known by its flag and shown by its video mimetype)
- Tests: `VideoNoteBodyView.test.tsx`, `VideoNoteBodyViewModel.test.ts` ("is 280px and loops silently while on screen,
  showing its length", "stops looping off screen and in a hidden window", "grows to 360px and counts the time played,
  pausing other media", "stays within the size pictures are capped at, as in the pinned messages card"),
  `VideoNoteBodyFactory.test.tsx`, `MessageEventVideoNote.test.tsx`, `validateMediaMimetype.test.ts`,
  `isVideoNote.test.ts`; stories Preview, Looping, Small, Playing, Paused, Hidden, Loading, ErrorState; Playwright
  `video-notes/video-notes.spec.ts` ("shows a note in the pinned messages card at 150px, as pictures are there", "plays
  a note at the speed voice messages share, without a speed of its own")

**Mobile notes:**

- Element X draws no circles (research), so add a timeline item for flagged videos.
- iOS: an `AVPlayerLayer` in a circular mask, `AVQueuePlayer` with `AVPlayerLooper` and `isMuted` for the silent loop.
  Android: Media3 ExoPlayer with `REPEAT_MODE_ONE` and volume 0, on a surface clipped to a circle (`clipToOutline`).
- "On screen" comes from the list's item visibility and the app being in the foreground. Loop only the visible notes and
  reuse players.
- Touch has no hover: with autoplay off a note shows its thumbnail and a tap plays it with sound as usual.
- Telegram for iOS grows a note while it plays with sound, which Telement follows; Telegram for macOS doesn't.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-019 Video messages outside the timeline

**What:** Everywhere a message is summarized, a round video message reads `Video message`, and a reply quotes it with a
small round still.

**Behavior:**

- Text: the room list's preview, system notifications, thread summaries, the pinned message banner and the threads
  activity say `Video message` instead of the body `Video message.mp4`, with no `Video:` prefix before it.
- Reply quote, in the timeline and in the composer's reply preview: a 30px round still of the note, then, 8px after it,
  `Video message` in the quote's own font and color, centered on the still, on one line with an ellipsis. The still is
  decorative, hidden from screen readers. Without one (while it loads or decrypts, when media is hidden, or when the
  note has none) it is a plain 30px disc in `bg-subtle-primary`, so the quote keeps its height. In forced colors the
  disc has a 1px `CanvasText` border inside its 30px.
- An encrypted note's still is decrypted for the quote only when its media may show.
- Search results and the Forward dialog's preview show the whole circle, which doesn't play there. The pinned messages
  card caps it at 150px (TL-MED-018).
- Chat export keeps the attachment, as for any video.

**Data and interop:** Reads the flags (TL-DAT-009). String `telement|video_note|preview` (`Video message`).

**Settings:** None.

**Desktop reference:**

- [VideoNoteQuoteView.tsx](../packages/shared-components/src/telement/room/timeline/VideoNoteQuoteView/VideoNoteQuoteView.tsx)
  and its
  [CSS](../packages/shared-components/src/telement/room/timeline/VideoNoteQuoteView/VideoNoteQuoteView.module.css),
  [VideoNoteQuoteFactory.tsx](../apps/web/src/telement/video-notes/VideoNoteQuoteFactory.tsx),
  [VideoNoteQuoteViewModel.ts](../apps/web/src/viewmodels/telement/message-body/VideoNoteQuoteViewModel.ts),
  [ReplyTileViewModel.ts](../apps/web/src/viewmodels/room/timeline/event-tile/ReplyTileViewModel.ts),
  [Notifier.ts](../apps/web/src/Notifier.ts),
  [MessageEventPreview.ts](../apps/web/src/stores/message-preview/previews/MessageEventPreview.ts),
  [EventPreviewUtils.tsx](../apps/web/src/viewmodels/room/timeline/event-tile/EventPreviewUtils.tsx)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › Elsewhere; decision log 2026-12-02
- Tests: `VideoNoteQuoteView.test.tsx`, `VideoNoteQuoteViewModel.test.ts`, `VideoNoteQuoteFactory.test.tsx`,
  `VideoNoteReplyQuote.test.tsx`, `Notifier.test.ts`, `MessagePreviewStore.test.ts`; stories Default, WithoutThumbnail,
  InReplyQuote, InComposerReplyPreview

**Mobile notes:**

- Room list previews are formatted by the app from the SDK's latest event; the circle flag needs the raw content
  (`latest_json()`) or ruma's `circle` field.
- Push: the iOS Notification Service Extension and the Android push handler build the notification text, so check the
  flag there too (TL-NTF-001).
- Element X's reply details need a case for the round still.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-020 Voice and audio keep their pitch at any speed

**What:** Voice messages and audio files sound right when played faster or slower: the speed changes, the pitch doesn't.

**Behavior:**

- Every voice message and audio file plays through a media element with pitch preservation on (`preservesPitch`), at the
  playback's speed (`defaultPlaybackRate` and `playbackRate`). Element decoded the file and played it through Web Audio
  with `playbackRate`, which raised the pitch.
- Files up to 5 MiB are still decoded (Web Audio, with Element's Ogg-to-WAV fallback for Safari) for their real waveform
  and length; larger files only load in the element, which gives the length, and keep the waveform the message carries.
- The clock, the progress and the seek bar follow the element, so at 2× the clock runs twice as fast. Seeking works at
  any speed, and at the end the clip stops at its start.
- Round video messages playing with sound keep their pitch too (TL-MED-018).
- Checked in Chromium only, not yet by hand in Firefox or Safari.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [Playback.ts](../apps/web/src/audio/Playback.ts) (`prepare`, `createElement`, `applyRate`),
  [PlaybackClock.ts](../apps/web/src/audio/PlaybackClock.ts)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Voice messages keep their pitch at any speed;
  decision log 2026-12-02
- Tests: `Playback.test.ts`, `Playback.test.browser.ts` ("plays a voice message at 2× twice as fast, its clock, progress
  and seek bar too, keeping its pitch", "changes speed while it plays, from where it is", "seeks at 2× from where it was
  sought to, and ends stopped at the start")

**Mobile notes:**

- iOS: `AVAudioPlayer` with `enableRate` (time stretching keeps the pitch), or `AVPlayer` with `audioTimePitchAlgorithm`
  `.timeDomain`; never `.varispeed`. Android: Media3 `PlaybackParameters(speed)`, which keeps the pitch.
- Element X iOS has a voice message playback speed setting (research); check that it keeps the pitch.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-021 Replying doesn't interrupt a playing voice message

**What:** Replying to, quoting or opening the thread of a playing voice message no longer pauses it and starts the next
one.

**Behavior:**

- Every view of a voice message or audio file (its timeline tile, a reply quote, a thread root, the pinned messages
  card) shares one playback per event: the first view to download the file creates it, later views take a share, and it
  is destroyed when the last view and the player have let go. Every view shows the same progress and controls the same
  clip.
- A playback counts as ended only when it stops after playing, not when it gets ready, so a view appearing doesn't start
  the next message.
- Element's per-room memory of where the user stopped in each voice message is kept, and a message resumes there. Its
  autoplay of the next message is replaced by the player (TL-MED-023).
- Element's bug [element-web#22911](https://github.com/element-hq/element-web/issues/22911); Telement's fix is proposed
  upstream as [element-web#36188](https://github.com/element-hq/element-web/pull/36188).

**Data and interop:** Local storage `mx_voice_message_clocks_<roomId>` (upstream): a JSON array of `[eventId, seconds]`
pairs, removed for a message that played to its end. Never synced.

**Settings:** None.

**Desktop reference:**

- [PlaybackManager.ts](../apps/web/src/audio/PlaybackManager.ts) (`acquireEventPlayback`, `createEventPlayback`,
  `holdPlayback`, `releasePlayback`), [clipPlayback.ts](../apps/web/src/telement/player/clipPlayback.ts),
  [PlaybackQueue.ts](../apps/web/src/audio/PlaybackQueue.ts),
  [MAudioBody.tsx](../apps/web/src/components/views/messages/MAudioBody.tsx)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Replying doesn't interrupt a voice message; decision
  log 2026-12-06
- Tests: `PlaybackManager.test.ts` ("shares an event's playback between its views and destroys it once the last share is
  given back"), `PlaybackQueue.test.ts`, `MAudioBody.test.tsx`; Playwright `voice-messages/voice-messages.spec.ts` "keep
  playing while you reply" ("when you reply to a message, to the one playing and send the reply", "when you reply in a
  thread to a message or to the one playing")

**Mobile notes:** Keep one player per event in a shared service rather than per timeline cell, so redrawing the item or
showing a reply preview doesn't reset it. Check Element X's behavior when replying to a playing voice message.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-022 One playback speed for voice and video messages

**What:** One speed applies to all voice messages and to round video messages playing with sound, kept per device and
set in the player's speed menu.

**Behavior:**

- Range: 0.2× to 2.5× in steps of 0.1. A stored value is clamped to the range and rounded to a tenth; anything that
  isn't a finite number reads as 1×.
- Set from the player's speed menu (TL-MED-023). A change applies at once to what plays and to every voice message.
- Not affected: audio files (`m.audio` without the voice flag) play at 1×; so do the composer's review of a recorded
  voice message and a note's silent loop. The video viewer has its own speeds (TL-MED-002).
- History: until 2026-12-13 each voice message had a speed pill (1×, 1.5×, 2×, 3×); the player's menu replaced it.

**Data and interop:** Device setting `VoiceMessages.playbackSpeed` (number, default 1) in local storage
(`mx_local_settings`). Never synced.

**Settings:** No Settings row; the player's speed menu sets it.

**Desktop reference:**

- [playbackSpeed.ts](../apps/web/src/telement/media/playbackSpeed.ts),
  [MessagePlayerView.tsx](../packages/shared-components/src/telement/player/MessagePlayerView/MessagePlayerView.tsx)
  (`PLAYER_SPEED_RANGE`, `formatPlayerSpeed`),
  [MVoiceMessageBody.tsx](../apps/web/src/components/views/messages/MVoiceMessageBody.tsx),
  [Settings.tsx](../apps/web/src/settings/Settings.tsx)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Playback speed, [Next
  version](../TELEMENT.md#next-version) (P2 a); decision log 2026-12-02
- Tests: `playbackSpeed.test.ts` ("reads a speed within the player's menu, 0.2× to 2.5× to a tenth, and anything else as
  1×"), `MVoiceMessageBody.test.tsx`; Playwright `voice-messages/voice-messages.spec.ts` "play faster at the speed of
  the player's menu, which the device remembers", `video-notes/video-notes.spec.ts` "plays a note at the speed voice
  messages share, without a speed of its own"

**Mobile notes:** Store it per device (`UserDefaults`, DataStore). Element X iOS has a voice playback speed setting
(research) whose values would need widening to this range. Telegram's mobile apps may also have a speed button with a
long-press menu holding a 0.2× to 2.5× slider; this is not confirmed.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-023 Message player pane

**What:** Telegram's player: while a voice message, or a round video message with sound, plays or is paused, a 64px pane
shows under the chat's header with previous, play or pause, next, who and what, the speed menu and close. The message
keeps playing in other chats, screens and spaces.

**Behavior:**

- Tracks: a voice message (content key `org.matrix.msc3245.voice`, or the legacy `org.matrix.msc2516.voice`, upstream's
  test) becomes the track as soon as it plays, from any view. A round video message is the track only while it plays
  with sound. Audio files and silent loops never are.
- Placement: in a room, under the room header and above the pinned message banner; on other screens (home, a space's
  home and so on), at the top of the main area. It stays while there is a track, and closes when Close is pressed, when
  the last message ends with nothing after it, and on logout.
- Look: 64px tall including a 1px gray (`gray-400`) bottom border, 12px side padding, 8px gaps, the canvas color and the
  pinned banner's shadow (`0 8px 24px -8px rgb(27 29 34 / 10%)`): the pinned messages banner's style (TL-ROM-007). It
  is a region named `Player`.
- From start to end:
    - Previous (`Previous message`), Play or Pause, Next (`Next message`): 36px buttons with 24px icons. Previous and
      Next are disabled when there is no voice or video message before or after the track.
    - The message: a button taking the middle, with the sender's display name (15px semibold, one line, ellipsis) over
      `Voice message` or `Video message` and, 8px later, the time played in whole seconds (`0:07`, `1:00`), 13px
      secondary text with tabular digits. Hovering it fills the whole pane with the hover fill (pressed: the selected
      fill); clicking it shows the message in its chat, highlighted and scrolled into view.
    - Speed: a pill at least 36px wide and 36px tall showing the speed with at most one decimal and a lowercase `x`
      (`1x`, `1.5x`, `0.2x`; the video viewer uses `×` instead), 13px semibold, gray (the secondary icon color) at 1x
      and the accent otherwise; named `Playback speed: 1.5x`. It opens a 220px menu (a dialog named `Playback speed`)
      4px under it, lined up with its end, on the floating surface: a row with the value (15px semibold, at least 3
      characters wide) and a slider from 0.2 to 2.5 in steps of 0.1 that takes focus (arrow keys change it; its value
      reads `1.5x`), then `Set to default`, which sets 1x and closes (disabled at 1x). Escape and `Set to default` close
      the menu with focus back on the button; a press outside closes it and leaves focus where the press went.
    - Close (`Close player`): stops the track and closes the pane.
    - Progress: a 2px accent line along the bottom edge, over the border, filled to the part played. It is a slider
      (`Position`, value text the time played; 0 to 1000) that grows to 4px on hover, while dragged and with keyboard
      focus; dragging or the arrow keys seek. In forced colors it is `Highlight`.
- No volume control, and no unplayed or listened mark: nothing records that a message was heard.
- Next: when a track that was playing ends, the next voice message or round video message (with media shown) after it in
  the same timeline plays at the same speed: the thread's when the message is in a thread, else the room's loaded live
  timeline. Other events, redacted messages and messages that can't be decrypted are skipped. It goes up to the newest
  loaded message, then the player closes. Previous and Next use the same list, which new messages in the track's room
  update.
- A next voice message that no view has downloaded is downloaded by the player, with the waveform its content carries;
  if that fails the current track stays. A next round video message plays in its place when the timeline shows it, else
  floating (TL-MED-025).
- Element's per-room autoplay of the next voice message is replaced by this.

**Data and interop:** None sent. Strings `telement|player|*` (shared components). Uses `VoiceMessages.playbackSpeed`.

**Settings:** `VoiceMessages.playbackSpeed` (TL-MED-022).

**Desktop reference:**

- [MessagePlayer.ts](../apps/web/src/telement/player/MessagePlayer.ts) (`isPlayable`, `neighbor`, `playAfter`),
  [MessagePlayerPane.tsx](../apps/web/src/telement/player/MessagePlayerPane.tsx),
  [PlayerTrack.ts](../apps/web/src/telement/player/PlayerTrack.ts),
  [VoiceTrack.ts](../apps/web/src/telement/player/VoiceTrack.ts),
  [VideoNoteTrack.ts](../apps/web/src/telement/player/VideoNoteTrack.ts),
  [clipPlayback.ts](../apps/web/src/telement/player/clipPlayback.ts),
  [MessagePlayerViewModel.ts](../apps/web/src/viewmodels/telement/player/MessagePlayerViewModel.ts),
  [MessagePlayerView.tsx](../packages/shared-components/src/telement/player/MessagePlayerView/MessagePlayerView.tsx) and
  its [CSS](../packages/shared-components/src/telement/player/MessagePlayerView/MessagePlayerView.module.css),
  [LoggedInView.tsx](../apps/web/src/components/structures/LoggedInView.tsx),
  [RoomView.tsx](../apps/web/src/components/structures/RoomView.tsx)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Player, [Next version](../TELEMENT.md#next-version)
  (P1 b, P3 a, P4 a); decision log 2026-12-02, 2026-12-11
- Tests: `MessagePlayer.test.ts` ("plays the next voice message of the chat when one ends, skipping text, up to the
  newest, then closes", "steps through the voice messages of a thread, not its room's", "skips redacted and
  undecryptable messages"), `MessagePlayerViewModel.test.ts`, `MessagePlayerView.test.tsx`; stories Playing,
  PausedFaster, LongName; Playwright `player/player.spec.ts` ("plays a voice message on in other chats and screens, then
  the next one past text, and closes", "changes the speed from its menu and closes")

**Mobile notes:**

- Telegram's mobile apps show a similar playing bar under the chat's top bar and above the chat list. Put the pane under
  the chat's top bar and at the top of the chat list and other tabs.
- Playback must survive navigation and the app going to the background: iOS needs an `AVAudioSession` in `.playback` and
  the audio background mode; Android a Media3 `MediaSessionService` (a foreground service).
- What a round video message does in the background (audio only, or pause) is a decision to ask the owner about.
- The research doesn't cover a player pane in Element X; build it in the app's shell, since it must outlive the chat
  screen.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-024 System media controls for the player

**What:** While the player has a track, the system's media keys and Now Playing control it.

**Behavior:**

- With a track: Now Playing shows the sender's display name as the title and the room's name as the artist (no artwork),
  the playing or paused state, and the duration, position and rate once the length is known. Play, pause, previous
  track, next track, seek to a position and stop (which closes the player) are handled.
- While the track is paused, every action but pause is handled; pause is left to the browser, so it pauses the audio
  file or video that paused the track.
- Without a track: no handlers and no metadata, so the browser handles the keys for audio files and videos itself.

**Data and interop:** Media Session API actions `play`, `pause`, `previoustrack`, `nexttrack`, `seekto`, `stop`;
`MediaMetadata` `{ title, artist }`; `setPositionState({ duration, playbackRate, position })`.

**Settings:** None.

**Desktop reference:**

- [MessagePlayer.ts](../apps/web/src/telement/player/MessagePlayer.ts) (`listenToMediaKeys`, `describeToSystem`)
- TELEMENT.md [Behavior changes](../TELEMENT.md#behavior-changes) › Player
- Tests: `MessagePlayer.test.ts` ("answers the system's media keys")

**Mobile notes:**

- iOS: `MPNowPlayingInfoCenter` (title, artist, duration, elapsed time, rate) with `MPRemoteCommandCenter` (play, pause,
  toggle, next, previous, change playback position).
- Android: a Media3 `MediaSession` gives the lock screen, notification and headset controls.
- Same title and artist; the sender's avatar as artwork is optional.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-MED-025 Floating video message

**What:** A round video message playing with sound keeps playing in a 200px circle floating in a corner when its message
scrolls out of view, or when the user opens another chat or screen.

**Behavior:**

- When: the note plays with sound or is paused, and its place isn't in view: scrolled out of its timeline, or its
  timeline is gone (another chat, the home screen). When the message shows again, the circle goes back to its place
  without restarting, as the same video element moves.
- Where: a corner of the message's scrolling timeline; when that isn't shown, a corner of the open chat's timeline, else
  of the main area under the player pane. 16px from the edges, top right by default. It follows the area as the layout
  changes.
- Look: a 200px circle with the shadow `0 4px 24px rgb(0 0 0 / 24%)` above the timeline's content, with the progress
  ring and the pause glyph as in the timeline and no length badge.
- Dragging: a press that moves more than 4px drags the circle; on release it snaps to the corner nearest its center,
  sliding there over 0.2s (no slide with reduced motion). The corner is kept until the app reloads, not saved. A press
  that doesn't move plays or pauses it.
- Stop: a 28px `rgb(0 0 0 / 50%)` disc with a 16px white ×, named `Stop video message`, shown while the floating circle
  is hovered or the × itself has keyboard focus. It sits 28px in from the top and right, so the circle, which clips
  it, cuts neither the × nor its focus ring (2026-12-17). It stops the note (back to its silent loop) and closes the
  player.
- A next note that no timeline shows plays floating from its start; the player disposes of it when it ends.

**Data and interop:** None (local presentation only).

**Settings:** None.

**Desktop reference:**

- [VideoNoteBodyView.tsx](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteBodyView.tsx)
  (`FLOATING_SIZE` 200, `FLOATING_MARGIN` 16, `DRAG_SLOP_PX` 4, `useFloatingPlacement`, `nearestCorner`) and its
  [CSS](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteBodyView.module.css)
  (`.floating`, `.stop`),
  [VideoNoteSlotView.tsx](../packages/shared-components/src/telement/room/timeline/VideoNoteBodyView/VideoNoteSlotView.tsx),
  [VideoNoteBodyViewModel.ts](../apps/web/src/viewmodels/telement/message-body/VideoNoteBodyViewModel.ts)
  (`floatingCorner`), [PlayingVideoNote.tsx](../apps/web/src/telement/player/PlayingVideoNote.tsx) (`floatingBounds`),
  [videoNoteAnchor.ts](../apps/web/src/telement/player/videoNoteAnchor.ts),
  [playDetachedVideoNote.ts](../apps/web/src/telement/player/playDetachedVideoNote.ts)
- TELEMENT.md [Video messages](../TELEMENT.md#video-messages-round-video-notes) › In the chat, [Behavior
  changes](../TELEMENT.md#behavior-changes) › Player; decision log 2026-12-02, 2026-12-17 ("The floating video
  message's × sits 28px in from its corner, so the circle cuts neither it nor its focus ring")
- Tests: `VideoNoteBodyViewModel.test.ts` ("floats in the corner it was last dragged to while scrolled away, and stops
  from there", "doesn't float when it isn't playing"), `VideoNoteBodyView.test.tsx` ("keeps its cross and the focus
  ring around it inside its circle, which clips them", "stops from its cross"), `playDetachedVideoNote.test.ts`;
  story Floating; Playwright `player/player.spec.ts` "plays a round video message on in another chat, floating, and back
  in its place"

**Mobile notes:**

- Draw it in an overlay at the app's root (a view in the key window or a root SwiftUI overlay on iOS, a composable in
  the root scaffold on Android), so it survives navigation; keep clear of the safe areas, the top bar and the player
  pane.
- Drag with a fling that snaps to the nearest corner. Telegram's mobile apps may float a playing round video this way;
  this is not confirmed.
- System picture in picture (`AVPictureInPictureController`, Android PiP) could extend it outside the app; not required.

**Priority:** P2

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
