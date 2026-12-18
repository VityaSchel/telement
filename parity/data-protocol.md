# Data and protocol contract

This area is the wire contract a port must keep exactly: every event type, msgtype, content field, MSC and
unstable prefix, account data key, room state, setting key, config key and external service that Telement reads or
writes beyond upstream Element; the upstream formats Telement depends on; and the upstream data flows Telement removed
(analytics, crash and bug reports, timing metrics) that ports must not bring back. The Telegram references are the
cloud-synced parts of Telegram: sticker sets, recent and favorite stickers and saved GIFs follow the user to every
device, `t.me/addstickers/<set>` links open a set, and round video messages are a message type of their own. Telement
maps them onto Matrix room state (MSC2545 image packs, spec v1.19), account data, `matrix.to` links and MSC4546
circles. Its limits follow Telegram's: 120 stickers a pack, 1 to 20 emoji a sticker, 20 recent stickers (Telegram's
panel) and 200 saved GIFs (Telegram's count with Premium). Favorites are kept to 20, which is Telement's own number:
Telegram keeps 5 without Premium. The user-facing side of these formats is in other areas: stickers and GIFs
(TL-STK-001 to TL-STK-021), video and voice messages (TL-MED-013 to TL-MED-025), settings (TL-SET-001 to TL-SET-026),
Telegram import (TL-TGM-001 to TL-TGM-010) and the removed analytics (TL-FND-015 to TL-FND-017).

Conventions: "both names" means a type's stable and unstable names, written with the same content. Examples use
`example.org`. Lengths are UTF-8 bytes of compact JSON unless stated.

### TL-DAT-001 Image pack state events under both names (MSC2545, spec v1.19)

**What:** Every sticker pack is one room state event, kept under the spec's name and MSC2545's unstable name, so packs
made in Telement show in Cinny, FluffyChat and Nheko, and theirs show in Telement.

**Behavior:**

- Types: `m.room.image_pack` (spec v1.19) and `im.ponies.room_emotes` (MSC2545, the only name Cinny, FluffyChat and
  Nheko read and write). The state key is the pack ID; the same state key under both types is the same pack.
- Reading:
    - Of the two copies the newer one (by `origin_server_ts`) counts, as a client that knows only one name edits only
      that copy. A tie goes to the stable copy. Telement's next write makes both equal again.
    - Content without an `images` object, and a redacted event, is a deleted pack (other clients delete with `{}` too).
    - An image whose `url` isn't a string starting with `mxc://` is skipped, as the spec forbids other schemes.
      Malformed shortcodes (outside `^[A-Za-z0-9_-]{1,100}$`) are kept and shown, as the spec asks.
    - Keys Telement doesn't know, in the content, the `pack` part, each image and its `info`, are kept when Telement
      rewrites the pack.
    - Usage: an image's own `usage` list (MSC2545's per-image field, which only unstable copies carry) overrides the
      pack's when it isn't empty; an empty or missing image list falls back to the pack's, and an empty or missing pack
      list means every usage. An image is a sticker when the usage that applies is empty or includes `sticker`. Packs
      without stickers (emoticon-only packs) aren't shown.
    - Images sort by MSC4389's `fi.mau.msc4389.order`, an integer where missing or non-finite counts as 0, then by
      shortcode in code-unit order.
    - Emoji come from TL-DAT-006; where packs come from (enabled, this room, its spaces, legacy) is TL-STK-003.
- Writing:
    - Every write goes under both names: the stable copy first, then the unstable one, tried once more if it fails.
      If the first write fails, nothing more is sent and the write fails. A failure in between still leaves the new
      content readable, as the newer copy wins.
    - A copy whose type the user may not send (`m.room.power_levels`) is skipped. With neither allowed the write is
      refused. Both types need the room's `state_default` (50, Moderator) unless `events` names them.
    - Size: the content's JSON must be at most 60,000 bytes (`MAX_PACK_CONTENT_BYTES`), checked before sending and
      again after the snapshot reference is added (TL-DAT-004). An event may carry 64 KiB with its envelope. The editor
      refuses a larger pack and imports split one (TL-STK-011, TL-TGM-005).
    - Edits start from the newest copy, read right before writing, and renumber every image `0..n-1` in its current
      order (MSC4389). Images Telement can't parse stay as they are.
    - The pack editor saves a three-way merge by shortcode against the pack as it opened (`applyPackEdits`):
        - stickers it removed go; stickers whose emoji it changed get them, and come back if another device removed
          them meanwhile; new stickers get new shortcodes;
        - its order comes first, then stickers another device added meanwhile, in their order;
        - the name and icon change only if the editor changed them; taking the icon away deletes `avatar_url`.
    - Deleting a pack writes `{}` under both names, then disables it (TL-DAT-002).
- A new pack:
    - State key (`packStateKey`): the name made safe plus `-` and a 6-character random string of letters and digits,
      lowercased (matrix-js-sdk's `secureRandomString(6).toLowerCase()`, so letters come up twice as often as digits).
      Safe means NFKD, combining marks (`\p{Mn}`) removed, lowercased, every run of characters outside `a-z0-9` turned
      into one `-`, leading and trailing `-` trimmed, then cut to 40 characters (a cut can leave a trailing `-`), else
      `pack`. "Café Cats!" gives `cafe-cats-k3x9qa`.
    - `pack`: `display_name`, `avatar_url` only when it has an icon, `usage: ["sticker"]`. Other `pack` fields given at
      creation (import provenance, TL-DAT-003) are kept but never override those three.
- A new sticker's shortcode (`stickerShortcode`), never typed by the user: its first emoji's first emojibase shortcode
  (looked up as given, then without skin tone and U+FE0F), every run of characters outside `[A-Za-z0-9_-]` turned into
  `_`, cut to 90 characters; `_2`, `_3`… are added while taken (`smiley_cat_2`). Without emoji or a valid name it is
  `sticker_` plus the same kind of 6-character lowercased random string, drawn again while taken.
- Adding someone's pack (TL-STK-005) writes a copy: only its stickers, each image kept whole except its per-image
  `usage`, numbered again; the `pack` part keeps every field except `display_name`, `avatar_url`, `usage`,
  `dev.hloth.telement.source` and `dev.hloth.telement.snapshot`, which are written fresh (`usage: ["sticker"]`; the
  icon only when it isn't just the first sticker; the source per TL-DAT-003). `dev.hloth.telement.imported_from` is
  not among them: a copy keeps the original's (TL-DAT-003).
- Image `info` as Telement uploads it (TL-STK-012): `w` and `h` the display size (half the file's, at most 256 on the
  longest side), `mimetype`, `size`, both animated flags (TL-DAT-008), `thumbnail_url` and `thumbnail_info` (the image
  itself, at the display size, for a still sticker; for an animated or video one, a separately uploaded still of the
  first frame, at most 256 on its longest side, WebP where the browser can encode it and PNG in Safari), and the emoji
  list, which the pack write adds (TL-DAT-006). Pack images are uploaded unencrypted and without a file name.
- Nothing here is end-to-end encrypted: pack events are state, and their images must show in every room.
- Differs from upstream: Element Web and matrix-js-sdk 45 have no image pack support at all.

**Data and interop:** A pack as Telement writes it, under both types with state key `cats-k3x9qa`:

```json
{
    "images": {
        "smiley_cat": {
            "url": "mxc://example.org/cat",
            "body": "😺",
            "info": {
                "w": 256,
                "h": 256,
                "mimetype": "image/webp",
                "size": 48400,
                "is_animated": false,
                "org.matrix.msc4230.is_animated": false,
                "thumbnail_url": "mxc://example.org/cat",
                "thumbnail_info": { "w": 256, "h": 256, "mimetype": "image/webp", "size": 48400 },
                "dev.hloth.telement.emoji": ["😺", "😸"]
            },
            "fi.mau.msc4389.order": 0
        }
    },
    "pack": {
        "display_name": "Cats",
        "avatar_url": "mxc://example.org/cats-icon",
        "usage": ["sticker"]
    }
}
```

- Other clients: Cinny, FluffyChat and Nheko read and edit the unstable copy; spec clients (Element X iOS, SchildiChat
  Revenge, anything on matrix-rust-sdk) the stable one. They show `body` as the sticker's text and ignore the
  `dev.hloth.telement.*` fields; Cinny's editor keeps `info` whole.
- The Roles & permissions row "Change sticker packs" (TL-STK-015) sets both types to one level in one
  `m.room.power_levels` write, for example `"events": {"m.room.image_pack": 50, "im.ponies.room_emotes": 50}`.
  Spaces and direct messages don't offer it.

**Settings:** None. Who may change a room's packs is the room's power levels.

**Desktop reference:**

- Code: [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts),
  [parseImagePack.ts](../apps/web/src/telement/stickers/parseImagePack.ts) (`parseImagePackContent`, `pickPackCopy`,
  `isStickerImage`, `isValidShortcode`), [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts)
  (`writePack`, `updatePack`, `deletePack`, `copyPack`, `newPackContent`, `packStateKey`, `stickerShortcode`),
  [packEdits.ts](../apps/web/src/telement/stickers/packEdits.ts) (`applyPackEdits`),
  [uploadStickerImage.ts](../apps/web/src/telement/stickers/uploadStickerImage.ts),
  [RolesRoomSettingsTab.tsx](../apps/web/src/components/views/settings/tabs/room/RolesRoomSettingsTab.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Spec and other clients", "Data formats", "Limits",
  "Reading packs", "Writing packs"), decision log 2026-11-11, 2026-11-30.
- Unit tests: [parseImagePack.test.ts](../apps/web/src/telement/stickers/parseImagePack.test.ts) ("reads a stable pack
  as the spec shows it", "lets an unstable copy's per-image usage override the pack's", "keeps keys it doesn't know in
  the pack, its images and their info", `pickPackCopy`),
  [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("changing a pack",
  "permissions and failures", `stickerShortcode`, `packStateKey`),
  [packEdits.test.ts](../apps/web/src/telement/stickers/packEdits.test.ts) ("keeps another device's changes the editor
  didn't touch, and wins on what it did").
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts) "creates a pack, sends from the
  Stickers tab, its preview and the suggestions, and deletes it".

**Mobile notes:**

- matrix-rust-sdk reads image packs under the stable names only: `Room::image_packs()` returns enabled packs, then the
  room's, then those of every joined ancestor space (Telement walks only the canonical chain, 3 levels, TL-STK-003),
  without live updates. Its FFI `ImagePackImage` has only `shortcode`, `url`, `body` and a typed `info`, so the emoji
  list and unknown keys are lost; read packs as raw JSON from `Room::state_events()` (`content_json`) instead.
- Custom state types come down sliding sync only when listed in `required_state`. The room list asks for
  `m.room.image_pack` but not `im.ponies.room_emotes`, and the research found no FFI setting to add a type, so a port
  likely needs an SDK change to see packs that only Cinny, FluffyChat or Nheko edited. Write both copies with
  `send_state_event_raw`.
- Keep unknown keys: decode packs into a JSON tree (`kotlinx.serialization.json.JsonObject`, Swift `[String: Any]` or
  an `AnyCodable` wrapper), never into fixed `Codable` or data classes, which drop what they don't name.
- Measure the 60,000 bytes on the body actually sent: Apple's `JSONSerialization` escapes `/` as `\/`, which makes
  `mxc://` URLs longer than Desktop's JSON.
- Element X iOS lists a room's sticker and emoji packs (PR #6567, 26.12.0) and sends stickers from them (PR #6565,
  26.12.1); neither Element X app creates or edits packs, and Element X Android only renders `m.sticker`.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-002 Enabled packs account data with MSC4377 order

**What:** The packs a user turned on for every room (their own packs, copies they added, packs another client enabled)
are one list in account data, kept under both names and in the order the user set, so every device and every client
offers the same packs in the same order.

**Behavior:**

- Types: `m.image_pack.rooms` (spec) and `im.ponies.emote_rooms` (MSC2545, Cinny's). Content: room ID → pack state key
  → an entry object the spec reserves for clients.
- Reading: the union of both lists. Where both name the same pack, their entries are merged with the stable entry's
  keys winning. An entry that isn't an object reads as `{}`. A room listed with no packs enables none, because the spec
  dropped MSC2545's "every pack of the room".
- Writing (enable, disable, reorder): read both events as last synced, right before writing, apply the change to the
  merged list, then write `{...that event's other keys, "rooms": merged}` under each name, skipping a name whose
  `rooms` already equals the result. Each entry's other fields stay. The two names are written at the same time, and
  unlike TL-DAT-011's lists these writes aren't queued; each resolves once its change comes back in sync.
    - Enable adds `{}` for the pack, keeping an entry it already had. Creating a pack in the user's pack room, copying
      one, importing one and updating an import enable it; a room's own packs (TL-STK-015) are never enabled.
    - Disable deletes the pack's entry, and the room's key once it has no pack left (`"rooms": {}` can remain). A pack
      not enabled writes nothing.
    - Reorder writes MSC4377's `com.enovale.msc4377.order` as the pack's index, zero-padded to the number of digits of
      the count of packs ordered: 3 packs give `"0"`, `"1"`, `"2"`; 12 give `"00"` to `"11"`. Only entries whose
      order changes are rewritten; nothing is written when none does.
- Order shown in the Stickers tab and Settings › Stickers (`compareEnabledPacks`): packs with an order first, by plain
  code-unit comparison of the order string, readable or not; then packs without one: readable packs by name (locale
  compare), then by room and state key, then packs Telement can't read (rooms the user isn't in), by room and state
  key. Packs with the same order fall back to the same name rule.
- Sharing a pack moves its entry, order included, to the new room (TL-STK-016). Removing a pack another client enabled
  disables it (TL-STK-005).

**Data and interop:**

```json
{
    "rooms": {
        "!packs:example.org": {
            "cats-k3x9qa": { "com.enovale.msc4377.order": "0" },
            "dogs-p2m7vz": { "com.enovale.msc4377.order": "1" }
        },
        "!cinnypacks:example.org": {
            "frogs": {}
        }
    }
}
```

The same content goes under `m.image_pack.rooms` and `im.ponies.emote_rooms`. Cinny's list counts; clients that read
only one name see the same packs. Clients without MSC4377 ignore the order.

**Settings:** The order is set by dragging packs, or Alt and the arrow keys, in Settings › Stickers (TL-SET-017).

**Desktop reference:**

- Code: [enabledPacks.ts](../apps/web/src/telement/stickers/enabledPacks.ts) (`readEnabledRooms`, `enabledPackRefs`),
  [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`enablePack`, `disablePack`,
  `reorderEnabledPacks`, `writeEnabledRooms`),
  [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`compareEnabledPacks`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Reading packs", "Writing packs"),
  decision log 2026-11-30 ("the order is MSC4377's, in both account data lists").
- Unit tests: [enabledPacks.test.ts](../apps/web/src/telement/stickers/enabledPacks.test.ts) ("merges both names'
  lists, the stable entry's keys winning", "lists each pack with its order, skipping rooms listed without packs"),
  [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("enabled packs": "keeps a pack
  another device enabled a moment ago", "orders the enabled packs as asked, keeping what each entry keeps, and the
  store follows", "writes nothing that doesn't change").

**Mobile notes:**

- matrix-rust-sdk has `Account::set_image_pack_enabled_globally()` and `ImagePack::is_enabled_globally`. Whether they
  write `im.ponies.emote_rooms` too or keep `com.enovale.msc4377.order` is unconfirmed, so write the list yourself with
  `set_account_data` (raw JSON) and the merge above.
- `observe_account_data_event` covers only a fixed set of types, so these can't be watched live through the FFI; read
  them again after each sync.
- Run enable, disable and reorder one at a time per account (the TL-DAT-011 queue works), so a second change starts
  from the first one's synced result.
- Element X iOS's pack list (PR #6567) says: "Empty packs and packs disabled elsewhere aren't included until the SDK
  exposes the full list".

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-003 Pack provenance fields

**What:** A pack records where it came from inside its `pack` part, so a copied pack's original shows as added,
stickers sent from a copy can name the original, and importing a Telegram set again finds the packs it made.

**Behavior:**

- `dev.hloth.telement.source`, on a copy (TL-STK-005): `{room_id, state_key}` of the pack it was copied from, plus:
    - `via` (servers to join the original's room through) and, when the original names a snapshot,
      `dev.hloth.telement.snapshot` (that snapshot's `mxc://` URL), if the copy was made from a snapshot (TL-DAT-004),
      or if the user is in the original's room and its join rule is `public`, `knock` or `knock_restricted`. That
      covers any public pack, such as one another client keeps in a public room, not only packs Telement shared;
      `via` then comes from `calculateRoomVia` (at most 3 servers), or from the snapshot.
    - Neither, for a copy of a pack in a private room or of the legacy personal pack (which has no room and gets no
      `source` at all).
    - Read only when `room_id` and `state_key` are strings; the snapshot only when it is an `mxc://` URL.
    - Effects: the original shows as added and its copy is offered once, in its place, among the user's packs; a
      sticker sent from a copy whose source has `via` names the original (TL-DAT-007).
- `dev.hloth.telement.snapshot`, on a shared pack: `{url, via}`, its latest snapshot and the servers to join its room
  through (TL-DAT-004). Removed when sharing stops.
- `dev.hloth.telement.imported_from`, on a pack imported from Telegram: `{source, name, import, part, parts}`.
    - `source` is `telegram`, `name` the set's short name (matched without case, as Telegram does), `import` 16 random
      bytes as unpadded base64url (the same on every part of one import), `part` from 1, `parts` the total. Parts and
      count are always written, `1` and `1` for a set that fits one pack.
    - Packs recorded before import IDs existed have no `import`, `part` or `parts`, and each counts as an import of its
      own. None were released.
    - Updating an import writes over its packs and keeps their state keys; afterwards it deletes that import's parts
      the set no longer fills (TL-TGM-006).
- A copy keeps the original's other `pack` fields, so it keeps an `imported_from` the original had.
    - Known gap (untested, owner to decide): finding an earlier import of a set (`findImportedPacks`) searches all the
      user's own packs, and copies live in the user's pack room too. So when the user imports a Telegram set they
      earlier added as a copy of someone else's import, Telement may offer "Update" over that copy and write over it.
      A port should match Desktop until the owner decides; dropping `imported_from` from copies is the likely fix.
- Other clients don't read these fields, but must keep them when they rewrite a pack (MSC2545 and the spec ask clients
  to keep unknown keys).

**Data and interop:**

```json
{
    "pack": {
        "display_name": "Moods",
        "usage": ["sticker"],
        "dev.hloth.telement.source": {
            "room_id": "!moods:example.org",
            "state_key": "moods-a1b2c3",
            "via": ["example.org", "other.org"],
            "dev.hloth.telement.snapshot": "mxc://example.org/snapshot-7"
        },
        "dev.hloth.telement.imported_from": {
            "source": "telegram",
            "name": "TrailDays",
            "import": "q8Zx3VbN0pLk2mWc7RtY1g",
            "part": 2,
            "parts": 2
        }
    }
}
```

A shared pack's own `pack` part instead has
`"dev.hloth.telement.snapshot": {"url": "mxc://example.org/snapshot-7", "via": ["example.org"]}`.

**Settings:** None.

**Desktop reference:**

- Code: [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts) (`PACK_SOURCE_FIELD`,
  `PACK_SNAPSHOT_FIELD`, `PACK_IMPORT_FIELD`, `PackImportReference`),
  [parseImagePack.ts](../apps/web/src/telement/stickers/parseImagePack.ts) (`readCopiedFrom`, `readSnapshot`),
  [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`copyPack`, `sharedOrigin`),
  [importStickerPack.ts](../apps/web/src/telement/stickers/importStickerPack.ts) (`newImportId`, `findImportedPacks`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Telegram import"), decision log
  2026-12-01.
- Unit tests: [parseImagePack.test.ts](../apps/web/src/telement/stickers/parseImagePack.test.ts) ("reads the pack a
  copy was made from, ignoring a malformed source", "reads where a copy of a shared pack says to join its original and
  its snapshot"), [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("copies a
  pack's stickers to the user's pack room, naming the pack it came from", "names the servers and snapshot of a public
  pack it copies, so stickers from the copy name the original", "names the servers and snapshot of a pack it copies
  from its snapshot", "names only the room of a pack it copies from a private room"),
  [importStickerPack.test.ts](../apps/web/src/telement/stickers/importStickerPack.test.ts).

**Mobile notes:** Generate the import ID from 16 bytes of `SecureRandom` (Android) or `SecRandomCopyBytes` (iOS) and
encode it as base64url without padding, 22 characters: `Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP` on
Android; on iOS, `base64EncodedString()` with `+` turned into `-`, `/` into `_` and the trailing `=` removed, as
Foundation has no base64url option. Telegram's own apps know a set by its short name, as `t.me/addstickers/<name>`
shows.

**Priority:** P1 (keeping the fields when rewriting a pack is part of TL-DAT-001's P0)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-004 Shared pack snapshots in the media repository

**What:** A shared pack can be previewed and copied without joining its room, because Telement uploads a JSON copy of
it to the media repository and names that copy in the pack, in stickers sent from it and in its links.

**Behavior:**

- Written only for a pack in a room Telement made to share it (creation content `dev.hloth.telement.shared_pack:
  true`, TL-STK-016), on sharing and on every later write of the pack while its room is public or knockable. A deleted
  pack (`{}`) gets none, and stopping sharing removes the reference.
- Upload: the JSON below, `Content-Type: application/json`, unencrypted, without a file name. Its `content` is the
  pack's content minus `pack["dev.hloth.telement.snapshot"]`, as each snapshot replaces the one before. `via` is the
  room's servers from `calculateRoomVia` (at most 3), else the user's own server name. The pack, with the reference
  added, must still fit 60,000 bytes (TL-DAT-001).
- Reading a snapshot named by a sticker (TL-DAT-007), a copy's source (TL-DAT-003) or a link (TL-DAT-005):
    - Fetched through the user's own homeserver's media API, which gets it from the sharer's server; never by joining
      the pack's room, which would show the room's members who added the pack.
    - At most 128 KiB: refused before reading when `Content-Length` says more, and the download is cancelled once it
      passes 128 KiB without one.
    - Valid only when it parses as JSON, `type` is `dev.hloth.telement.image_pack_snapshot`, `version` is exactly `1`,
      `room_id` and `state_key` are strings, and `content` is a readable pack (has `images`). `via` keeps only strings.
    - It must be of the pack that named it: the same room ID, and the same state key when the reference names one (a
      link names only the room).
    - Each URL is fetched once per signed-in session; a failed fetch is tried again next time.
- A sticker or link that names an older snapshot shows the pack as it was then.

**Data and interop:** A snapshot file:

```json
{
    "type": "dev.hloth.telement.image_pack_snapshot",
    "version": 1,
    "room_id": "!moods:example.org",
    "state_key": "moods-a1b2c3",
    "via": ["example.org", "other.org"],
    "content": {
        "images": {
            "grin": {
                "url": "mxc://example.org/grin",
                "body": "😁",
                "info": { "w": 256, "h": 256, "mimetype": "image/webp", "dev.hloth.telement.emoji": ["😁"] },
                "fi.mau.msc4389.order": 0
            }
        },
        "pack": { "display_name": "Moods", "usage": ["sticker"] }
    }
}
```

Other clients never fetch it; they see an ordinary public room and its pack state.

**Settings:** None.

**Desktop reference:**

- Code: [packSnapshot.ts](../apps/web/src/telement/stickers/packSnapshot.ts) (`PACK_SNAPSHOT_TYPE`,
  `serializePackSnapshot`, `parsePackSnapshot`, `uploadPackSnapshot`, `loadPackSnapshot`, `MAX_SNAPSHOT_BYTES`),
  [ImagePackWriter.ts](../apps/web/src/telement/stickers/ImagePackWriter.ts) (`withSnapshot`),
  [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`packFromSnapshot`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Sharing packs", picks K1 a and K2 a),
  decision log 2026-12-13.
- Unit tests: [packSnapshot.test.ts](../apps/web/src/telement/stickers/packSnapshot.test.ts) ("writes a pack's place
  and content, without the snapshot it names", "loads a snapshot once, as it never changes", "loads a snapshot again
  after it failed to load", "stops downloading a snapshot that doesn't say its size once it is too large"),
  [ImagePackWriter.test.ts](../apps/web/src/telement/stickers/ImagePackWriter.test.ts) ("sharing": "uploads a new
  snapshot whenever a shared pack changes", "checks a shared pack's size before uploading its snapshot").
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts) "shares a pack, which Bob adds
  from a sticker and opens from its link without joining its room".

**Mobile notes:**

- Upload with the SDK's media upload and download through its authenticated media API (both apps already do this for
  attachments). Cap the read at 128 KiB while streaming (OkHttp `source().read` in a loop on Android,
  `URLSession.bytes(for:)` on iOS) rather than loading the body first.
- Keep the once-per-session cache keyed by `mxc://` URL in memory only.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-005 Sticker pack links

**What:** Copy link on a shared pack gives an ordinary `matrix.to` room link with one extra query parameter, so
Telement opens the pack's preview from it while any other client just opens the room.

**Behavior:**

- Built as `matrix.to`'s room link, the room ID with `?via=` for each server to join through, then
  `dev.hloth.telement.snapshot=` and the snapshot's URL-encoded `mxc://` URL (`&` after the servers, `?` without them).
- Recognized only as a `matrix.to/#/` link (with `https://`, `http://` or no scheme) to a room ID (`!…`), never an
  alias or an event link, whose parameter is one `mxc://` URL. A value that isn't `mxc://`, or a parameter repeated
  in the app's own route, is ignored.
- Where Telement opens it: the app's own URL (`#/room/!id?…&dev.hloth.telement.snapshot=…`), a link in a message, and
  a permalink turned into a local link, which keeps the parameter. It opens the pack's sheet from the snapshot
  (TL-DAT-004) without joining or opening the room.
- A pack link in a message is never drawn as a room pill, which would show the room ID.
- Telegram's equivalent is `t.me/addstickers/<set>`; a sticker bridged from Telegram keeps that link (TL-TGM-007).

**Data and interop:**

```text
https://matrix.to/#/!moods:example.org?via=example.org&via=other.org&dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot-7
```

Other clients ignore the unknown parameter and offer to join the room, which is public, so the pack can still be
added from its state there.

**Settings:** None.

**Desktop reference:**

- Code: [packLink.ts](../apps/web/src/telement/stickers/packLink.ts) (`buildPackLink`, `parsePackLink`,
  `readPackLinkSnapshot`), [Permalinks.ts](../apps/web/src/utils/permalinks/Permalinks.ts)
  (`tryTransformPermalinkToLocalHref`), [MatrixChat.tsx](../apps/web/src/components/structures/MatrixChat.tsx),
  [pill.tsx](../apps/web/src/renderer/pill.tsx).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Sharing packs").
- Unit tests: [packLink.test.ts](../apps/web/src/telement/stickers/packLink.test.ts) ("links to a shared pack's room
  on matrix.to, naming its snapshot after the servers to join through", "reads no pack from …" for room links without
  a snapshot, event and alias links, non-media snapshots, user links and other websites).
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts) "shares a pack, which Bob adds
  from a sticker and opens from its link without joining its room".

**Mobile notes:**

- Both apps already route `matrix.to` permalinks; add the parameter check before the room route. Android: the
  `https://matrix.to` intent filter in the manifest; iOS: wherever the app turns `matrix.to` URLs into routes.
- Share the link through the system share sheet (`Intent.ACTION_SEND`, `UIActivityViewController`), as Telegram's
  phone apps share a set's link.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-006 Sticker emoji stored in image info

**What:** Each sticker carries 1 to 20 emoji, as in Telegram, so suggestions and search find stickers by emoji, the
chat list can say "😺 Sticker", and other clients show the first emoji as the sticker's text.

**Behavior:**

- Field: `info["dev.hloth.telement.emoji"]`, a list of strings, each one emoji; no spec or MSC has such a field.
  `info` is copied into every `m.sticker` sent (TL-DAT-007), so the emoji travel with the sticker.
- Writing (`withStickerEmoji`):
    - Keeps only emoji, without repeats, at most 20 (`MAX_STICKER_EMOJI`); text that isn't emoji is dropped.
    - Each emoji is stored fully qualified: U+FE0F is added after a pictograph that defaults to text presentation
      (✌ becomes ✌️, unless a U+FE0E, U+FE0F or skin tone follows) and after a keycap's base (1⃣ becomes 1️⃣), as
      Telegram sends some sticker emoji without it.
    - The first emoji also becomes the image's `body`. With no emoji left, the list is removed and the body kept.
    - The pack editor won't save until every sticker has at least one emoji (TL-STK-011).
- Reading (`readStickerEmoji`), from the first source that has any:
    1. Telement's list, taking the emoji found in each string;
    2. `info["fi.mau.bridged_sticker"].emoji`, a string, from mautrix bridges;
    3. `["net.maunium.telegram.sticker"].emoticons`, a list, from maunium's Telegram sticker importer, at the top of
       the image (or event content) or inside `info`;
    4. the `body`, when it is made of emoji alone (spaces allowed).
- The result is deduplicated and cut to 20.
- Matching a typed or searched emoji ignores skin tones (U+1F3FB to U+1F3FF) and U+FE0F on both sides, so 👍🏽 finds
  a 👍 sticker and ❤ finds ❤️.
- Differs from upstream: Element has no sticker emoji; its sticker widget put long descriptions in `body`.

**Data and interop:**

```json
{
    "url": "mxc://example.org/thumbs",
    "body": "👍",
    "info": {
        "w": 256,
        "h": 256,
        "mimetype": "image/webp",
        "dev.hloth.telement.emoji": ["👍", "✌️", "1️⃣"]
    }
}
```

Read only, from bridges: `"info": {"fi.mau.bridged_sticker": {"network": "telegram", "id": "…", "emoji": "👍",
"pack_url": "https://t.me/addstickers/Cats"}}` and `"net.maunium.telegram.sticker": {"emoticons": ["👍"]}`. Other
clients show the body, the first emoji, as the sticker's text and ignore the list.

**Settings:** None. "Suggest stickers by emoji" (`Stickers.suggestByEmoji`, TL-DAT-012) turns the suggestions off,
not the data.

**Desktop reference:**

- Code: [stickerEmoji.ts](../apps/web/src/telement/stickers/stickerEmoji.ts) (`MAX_STICKER_EMOJI`, `readStickerEmoji`,
  `normalizeEmoji`, `stickerMatchesEmoji`, `stickerEmojiList`, `withStickerEmoji`),
  [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts) (`STICKER_EMOJI_FIELD`,
  `BRIDGED_STICKER_FIELD`, `TELEGRAM_STICKER_FIELD`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats", "Reading packs", "Limits").
- Unit tests: [stickerEmoji.test.ts](../apps/web/src/telement/stickers/stickerEmoji.test.ts) ("reads Telement's own
  list first, without repeats", "keeps at most 20 emoji, as Telegram does", "reads the emoji of a sticker bridged by
  mautrix", "reads the emoticons of maunium's Telegram importer, at the top or in info", "matches emoji whatever their
  skin tone and presentation selector", "keeps emoji written without their emoji presentation selector, as Telegram
  sends some, in the qualified form").

**Mobile notes:**

- matrix-rust-sdk's FFI `ImagePackImage` has no field for this list; read it from raw state JSON (TL-DAT-001).
- Find emoji with the platform's Unicode data rather than a hand-made regex, grouping by grapheme cluster:
  `android.icu.lang.UCharacter.hasBinaryProperty` with the `UProperty` emoji properties on Android (check the API
  level each needs; Element X Android's minimum is 24), `Unicode.Scalar.Properties.isEmoji` and
  `isEmojiPresentation` on iOS.
- Telegram for iOS and Android suggest stickers above the keyboard when a single emoji is typed (TL-CMP-014), from the
  same per-sticker emoji.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-007 Sticker message content (m.sticker)

**What:** A sticker is sent as a plain spec `m.sticker` that every Matrix client shows, carrying its reply and thread,
the replied-to sender's mention, and, for a pack anyone may join, a reference to that pack.

**Behavior:**

- Sent with the client's generic event send, not matrix-js-sdk's `sendStickerMessage`, which can carry neither
  `m.in_reply_to` nor the replied-to sender in `m.mentions`.
- `body`: the image's `body`, else its shortcode, else `""`.
- `url`: the pack image's `mxc://` URL. Sticker media is never encrypted, even in encrypted rooms (`m.sticker` has no
  encrypted-file field); the event itself is encrypted like any other in an encrypted room.
- `info`: the pack image's `info`, kept whole (emoji included), with:
    - a missing `w` or `h` filled in from the image as loaded, at the display size (half, at most 256 on the longest
      side), since Element would assume 500×500;
    - both animated flags (TL-DAT-008) whenever either is known: a video sticker (`mimetype` starting `video/`) is
      always animated; otherwise the stable flag, else the unstable one. With neither known nothing is added;
    - for a sticker not known to move, without `thumbnail_url` or `thumbnail_file`, the sticker as its own
      thumbnail: `thumbnail_url` = `url`, and `thumbnail_info` with the `w`, `h`, `mimetype` and `size` it has. An
      animated or video sticker never becomes its own thumbnail.
- `m.mentions`: always present, as Element's composer does: `{}`, or `{"user_ids": [<replied-to sender>]}` when it
  replies (never the user's own ID).
- Reply and thread: it goes where the composer would send a message (TL-STK-002). A reply adds
  `m.relates_to.m.in_reply_to`; in a thread the relation is `m.thread` with the thread root, and either
  `is_falling_back: true` with the thread's latest reply (else its root) as `m.in_reply_to`, or
  `is_falling_back: false` with the real reply.
- A direct message not created yet gets the sticker once it exists.
- MSC4459 pack reference, written under the unstable name `com.beeper.msc4459.image_source_packs` only, keyed by the
  sticker's `url`:
    - Named only for a pack in a room whose join rule is `public`, `knock` or `knock_restricted` and which the user is
      in, never the private pack room, as naming a private room tells others of a room they can't join.
    - Fields: `room_id`, `via` (`calculateRoomVia`, at most 3 servers), `state_key`, `shortcode`, plus
      `dev.hloth.telement.snapshot` when the pack is shared (TL-DAT-004).
    - A sticker from the user's copy names the original instead when the copy's `dev.hloth.telement.source` has
      `via` (a copy of a public or knockable pack, or of a snapshot, TL-DAT-003), with that `via` and the snapshot the
      copy recorded, if any. It names nothing when the user is in the original's room and that room is no longer
      public or knockable; when the user isn't in it, the recorded reference is used as is. A copy of a private pack
      (no `via`) names nothing, not even the copy's own private room.
    - A sticker sent from someone's pack in its preview without adding it, when the pack shows from its snapshot and
      the user isn't in its room, names no pack.
- Video stickers (TL-STK-013) are the same `m.sticker` whose file is the WebM: `info.mimetype` `video/webm`, both
  flags `true`, and a WebP still as `thumbnail_url` and `thumbnail_info`.
- After sending, the sticker goes first among the recent stickers (TL-STK-007).
- Reading stickers in the timeline:
    - Shown when `info.mimetype`, if any, is `image/*` or `video/*`, and `thumbnail_info.mimetype`, if any, is
      `image/*`. Element Web accepts only images and shows a video sticker as a file to download.
    - Its pack is the one its MSC4459 reference names (the stable `m.image_source_packs` first, then the unstable
      name; `room_id` and `state_key` must be strings). When the user isn't in that room, the sticker's pack is
      "unreadable" with that reference (its snapshot, if named, shows the pack, TL-DAT-004) and nothing else is
      searched. When the user is in the room but the named pack lacks the image, or there is no reference: the first
      pack Telement can read that has the same image URL (this room's sources in TL-STK-003's order, then the user's
      own packs, then the packs of every room the user is in), else the Telegram link of a bridged sticker
      (`fi.mau.bridged_sticker.pack_url`, `http` or `https` only).
- Differs from upstream: Element sends stickers only through the integration manager's widget (deleted, TL-STK-001),
  as `sendStickerMessage` content without replies or mentions.

**Data and interop:** A still sticker replying in a room, from a shared pack:

```json
{
    "type": "m.sticker",
    "content": {
        "body": "😁",
        "url": "mxc://example.org/grin",
        "info": {
            "w": 256,
            "h": 256,
            "mimetype": "image/webp",
            "size": 31234,
            "is_animated": false,
            "org.matrix.msc4230.is_animated": false,
            "thumbnail_url": "mxc://example.org/grin",
            "thumbnail_info": { "w": 256, "h": 256, "mimetype": "image/webp", "size": 31234 },
            "dev.hloth.telement.emoji": ["😁"]
        },
        "m.mentions": { "user_ids": ["@alice:example.org"] },
        "m.relates_to": { "m.in_reply_to": { "event_id": "$message" } },
        "com.beeper.msc4459.image_source_packs": {
            "mxc://example.org/grin": {
                "room_id": "!moods:example.org",
                "via": ["example.org", "other.org"],
                "state_key": "moods-a1b2c3",
                "shortcode": "grin",
                "dev.hloth.telement.snapshot": "mxc://example.org/snapshot-7"
            }
        }
    }
}
```

Every client shows the image and the body; clients with MSC4459 (Beeper's) can offer the pack.

**Settings:** None.

**Desktop reference:**

- Code: [sendSticker.ts](../apps/web/src/telement/stickers/sendSticker.ts) (`packReference`, `stickerInfo`,
  `buildStickerContent`, `sendSticker`), [imagePackRoom.ts](../apps/web/src/telement/stickers/imagePackRoom.ts)
  (`isReferenceablePackRoom`), [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts)
  (`readPackReference`, `findPackForSticker`, `readPackLink`),
  [validateMediaMimetype.ts](../apps/web/src/telement/media/validateMediaMimetype.ts) (`validateStickerMimetype`),
  [stickerSize.ts](../apps/web/src/telement/stickers/stickerSize.ts) (`stickerDisplaySize`).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Sending", "Sharing packs", "Video stickers"), decision
  log 2026-11-30, 2026-12-02.
- Unit tests: [sendSticker.test.ts](../apps/web/src/telement/stickers/sendSticker.test.ts) ("sends the sticker's body
  and info, its own image as thumbnail, and no mentions", "fills in a missing size from the image as loaded", "sends
  both animated flags", "sends a video sticker as an m.sticker of its WebM", "replies within a thread as a real reply,
  not the thread's fallback", "the pack reference (MSC4459)" with its "of a shared pack" cases),
  [validateMediaMimetype.test.ts](../apps/web/src/telement/media/validateMediaMimetype.test.ts)
  (`validateStickerMimetype`), [ImagePackStore.test.ts](../apps/web/src/telement/stickers/ImagePackStore.test.ts).
- Playwright: [stickers.spec.ts](../apps/web/playwright/e2e/stickers/stickers.spec.ts): "creates a pack, sends from
  the Stickers tab, its preview and the suggestions, and deletes it" and "shares a pack, which Bob adds from a sticker
  and opens from its link without joining its room" check that a second user sees the stickers sent; "imports the
  Telegram bot's zip from Settings, reviews it in the editor, and sends its video sticker" sends a video sticker.

**Mobile notes:**

- matrix-rust-sdk's `Timeline::send_sticker(body, url, info)` (send queue, local echo, current thread) takes no extra
  content, so it can't carry the MSC4459 reference, `m.mentions` for a reply, or the snapshot. Its `info` is typed, so
  it likely drops `dev.hloth.telement.emoji` and the unstable animated flag too (not checked). A port needs an SDK
  change (extra content on `send_sticker`, as `send_with_extra_content` gives messages) or `Room::send_raw`, which
  skips the send queue's retries and the local echo.
- Element X iOS sends stickers from "the room's sticker packs" through a Sticker option in the attachment menu (PR
  #6565, 26.12.1); which SDK call it uses wasn't checked. Element X Android renders `m.sticker` only.
- On touch screens Telegram sends a sticker with one tap and previews it on long press (TL-STK-002 covers the picker).

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-008 Animated flags (MSC4230)

**What:** Every sticker and GIF Telement sends says whether it moves under both the stable and the unstable flag, so
Element and the mautrix, gomuks and Ruma family each read it.

**Behavior:**

- Writing: `info.is_animated` (spec v1.18) and `info["org.matrix.msc4230.is_animated"]`, always the same boolean, on:
    - every pack image Telement uploads (TL-DAT-001), and every `m.sticker` whose flags are known (TL-DAT-007);
    - every GIF sent, from GIPHY or from the user's GIFs (TL-STK-019): both `true`.
- Ordinary pictures sent through the upload dialog keep Element's behavior: only the unstable flag, when Element can
  tell from the file.
- Reading in Telement's own code (sticker animation, "Save GIF"): the stable flag, else the unstable one, else
  undefined. A video sticker (`video/*`) moves whatever its flags say. Undefined then falls back to the mimetype: a
  sticker of `image/gif`, `image/webp`, `image/png`, `image/apng` or `image/avif` may move; an `m.image` is a GIF
  when it is `image/gif`. Element's image body, which Telement keeps, reads only the unstable flag.
- Element reads only the unstable flag; mautrix, gomuks and Ruma read only the stable one.

**Data and interop:**

```json
{ "info": { "mimetype": "image/gif", "is_animated": true, "org.matrix.msc4230.is_animated": true } }
```

**Settings:** None. Whether animations play is TL-DAT-012's `autoplayGifs` and `Stickers.loopAnimated`.

**Desktop reference:**

- Code: [animatedFlags.ts](../apps/web/src/telement/media/animatedFlags.ts) (`readAnimatedFlag`, `animatedFlags`),
  [sendSticker.ts](../apps/web/src/telement/stickers/sendSticker.ts),
  [uploadStickerImage.ts](../apps/web/src/telement/stickers/uploadStickerImage.ts),
  [sendGif.ts](../apps/web/src/telement/gifs/sendGif.ts) (`GIF_INFO`),
  [ContentMessages.ts](../apps/web/src/ContentMessages.ts) (`extraInfo`),
  [stickerAnimation.ts](../apps/web/src/telement/stickers/stickerAnimation.ts),
  [gifLibrary.ts](../apps/web/src/telement/gifs/gifLibrary.ts) (`isGifMessage`).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("What is sent"), [Stickers pane](../TELEMENT.md#stickers-pane)
  ("Sending").
- Unit tests: [animatedFlags.test.ts](../apps/web/src/telement/media/animatedFlags.test.ts) ("are read from the stable
  flag first, else from MSC4230's", "are both written"),
  [sendSticker.test.ts](../apps/web/src/telement/stickers/sendSticker.test.ts) ("sends both animated flags, and keeps
  an animated sticker's own still or none", "marks a video sticker from another app %s as animated, and never makes
  the video its own thumbnail"), [gifLibrary.test.ts](../apps/web/src/telement/gifs/gifLibrary.test.ts) ("takes a
  picture that moves, as its flags say, else a GIF file"),
  [sendGif.test.ts](../apps/web/src/telement/gifs/sendGif.test.ts).

**Mobile notes:** Ruma stabilized `is_animated` (spec v1.18) and serializes only the stable key; add the unstable one
through `UploadParameters.extra_content_json` or the send's extra content, which merge objects recursively (SDK PRs
#6812, #7136). `Client::get_media_thumbnail(animated)` (#7503) can ask servers for animated thumbnails.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-009 Round video message format (MSC4546)

**What:** A video message (Telegram's round video note) is an ordinary `m.video` with MSC4546's circle flag, so every
client can play it and Telement draws it as a circle.

**Behavior:**

- Sending: `msgtype` `m.video`, `body` `Video message.mp4` (a file name, as Element shows a video only when the
  name's extension matches the mimetype), `org.interferolog.circle: true` (the unstable key only), and `info`:
    - `mimetype` `video/mp4` (H.264 with AAC, or Opus where Chromium has no AAC encoder), `size`, `w` and `h` 512,
      `duration` in milliseconds (60 seconds at most, TL-MED-013);
    - `thumbnail_info` (`image/jpeg`, size, 512×512) and `thumbnail_url`, or `thumbnail_file` in encrypted rooms;
    - `xyz.amorgan.blurhash` (MSC2448) when one was made.
- The file is `url` in unencrypted rooms and `file` (encrypted attachment) in encrypted ones. The MP4 is not
  fragmented (`flattenMp4`), so players that read only the first fragment's length can seek (TL-MED-014).
- The note's local echo has the content without files until the uploads finish.
- Reading: a circle when `msgtype` is `m.video` and either `org.interferolog.circle` or the future stable `m.circle` is
  exactly `true` (not `"true"`), whatever the body says. For such a note, `info.mimetype` is trusted when it is
  `video/*` and the thumbnail's when it is `image/*`, skipping Element's check that the body's file extension matches
  (other clients may send "Video message" as the body).
- Ignored: mautrix-telegram's `info["fi.mau.telegram.round_message"]: true`, so bridged round videos stay ordinary
  videos (decided 2026-11-11).
- No other shipping client reads or sends either key (checked 2026-12-02): Element X, Cinny, FluffyChat and gomuks
  show a note as an ordinary video, and the Telegram bridge sends it to Telegram as one. Playback in Element X and
  FluffyChat hasn't been checked by hand.

**Data and interop:**

```json
{
    "msgtype": "m.video",
    "body": "Video message.mp4",
    "url": "mxc://example.org/note",
    "info": {
        "mimetype": "video/mp4",
        "size": 1834000,
        "w": 512,
        "h": 512,
        "duration": 14320,
        "thumbnail_url": "mxc://example.org/note-thumb",
        "thumbnail_info": { "mimetype": "image/jpeg", "size": 24100, "w": 512, "h": 512 },
        "xyz.amorgan.blurhash": "LEHV6nWB2yk8pyo0adR*.7kCMdnj"
    },
    "org.interferolog.circle": true
}
```

**Settings:** None for the format. Recording mode, autoplay and speed are TL-DAT-012 (`VideoNotes.recordVideo`,
`autoplayVideo`, `VoiceMessages.playbackSpeed`).

**Desktop reference:**

- Code: [isVideoNote.ts](../apps/web/src/telement/video-notes/isVideoNote.ts) (`VIDEO_NOTE_UNSTABLE_KEY`,
  `VIDEO_NOTE_STABLE_KEY`, `isVideoNote`),
  [createVideoNoteContent.ts](../apps/web/src/telement/video-notes/createVideoNoteContent.ts) (`VIDEO_NOTE_BODY`,
  `withUploadedFiles`), [VideoNoteRecorder.ts](../apps/web/src/telement/video-notes/VideoNoteRecorder.ts)
  (`VIDEO_NOTE_SIZE`, `MIME_TYPES`), [flattenMp4.ts](../apps/web/src/telement/video-notes/flattenMp4.ts),
  [validateMediaMimetype.ts](../apps/web/src/telement/media/validateMediaMimetype.ts) (`validateVideoNoteMimetype`),
  [MediaEventHelper.ts](../apps/web/src/utils/MediaEventHelper.ts).
- TELEMENT.md: [Video messages](../TELEMENT.md#video-messages-round-video-notes) ("Format", "The file", "Sending"),
  decision log 2026-11-11, 2026-12-02, 2026-12-12.
- Unit tests: [isVideoNote.test.ts](../apps/web/src/telement/video-notes/isVideoNote.test.ts) (both keys, a
  non-boolean key, mautrix-telegram's flag, a non-video message),
  [createVideoNoteContent.test.ts](../apps/web/src/telement/video-notes/createVideoNoteContent.test.ts) ("builds an
  MSC4546 m.video named Video message.mp4, without files"),
  [validateMediaMimetype.test.ts](../apps/web/src/telement/media/validateMediaMimetype.test.ts),
  [flattenMp4.test.ts](../apps/web/src/telement/video-notes/flattenMp4.test.ts).
- Playwright: [video-notes.spec.ts](../apps/web/playwright/e2e/video-notes/video-notes.spec.ts) "records a note by
  holding the record button, which another user sees as a circle and plays".

**Mobile notes:**

- Ruma's `VideoMessageEventContent.circle` serializes as `org.interferolog.circle`, and matrix-sdk-ffi enables
  `unstable-msc4546` by default (#7402, released in 0.21.0). Ruma reads only the unstable key, so read `m.circle`
  from the raw JSON (`latest_json()` or `debug_info.original_json`) too.
- Record square H.264 MP4 natively: CameraX with `MediaCodec` and `MediaMuxer` on Android, `AVCaptureSession` with
  `AVAssetWriter` on iOS. Both write a non-fragmented MP4, so nothing like `flattenMp4` is needed; keep AAC audio,
  which both platforms encode. Never WebM, which Apple's players can't play.
- Element X has no recording or circle rendering (a code search for `org.interferolog.circle` found nothing).
- Telegram's phone apps switch between voice and video with a tap on the record button (TL-CMP-010); the format is
  the same.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-010 Voice messages keep Element's format

**What:** Voice messages are recorded, uploaded and sent by Element's recorder, so their content is exactly Element's
and every Element client plays them with their waveform.

**Behavior:**

- Sent content (upstream `createVoiceMessageContent`): `msgtype` `m.audio`, `body` `Voice message.ogg`, Opus in Ogg
  (`audio/ogg`), `info` with `duration` (ms), `mimetype` and `size`; MSC1767's `org.matrix.msc1767.text`,
  `org.matrix.msc1767.file` and `org.matrix.msc1767.audio` (`duration` and `waveform`); and MSC3245's
  `org.matrix.msc3245.voice: {}`, the rendering hint. `url`, or `file` in encrypted rooms, in both places.
- The waveform is the recording's thumbnail waveform as integers from 0 to 1024. Telement's player divides each sample
  by 1024 for its 0 to 1 scale.
- A message is a voice message when it has `org.matrix.msc3245.voice`, or the legacy `org.matrix.msc2516.voice`.
- Telement changes how recording starts and stops (hold to record, TL-CMP-011) and how playback works (one speed,
  pitch kept, the player, TL-MED-020 to TL-MED-024), but nothing in the event. No "listened" or "played" event or
  receipt is sent, and there is no unplayed mark.

**Data and interop:**

```json
{
    "msgtype": "m.audio",
    "body": "Voice message.ogg",
    "url": "mxc://example.org/voice",
    "info": { "duration": 5230, "mimetype": "audio/ogg", "size": 41234 },
    "org.matrix.msc1767.text": "Voice message",
    "org.matrix.msc1767.file": {
        "url": "mxc://example.org/voice",
        "name": "Voice message.ogg",
        "mimetype": "audio/ogg",
        "size": 41234
    },
    "org.matrix.msc1767.audio": { "duration": 5230, "waveform": [0, 112, 524, 1024, 380] },
    "org.matrix.msc3245.voice": {}
}
```

**Settings:** `VoiceMessages.playbackSpeed` (TL-DAT-012), which changes only how this device plays them.

**Desktop reference:**

- Code: [createVoiceMessageContent.ts](../apps/web/src/utils/createVoiceMessageContent.ts) (upstream),
  [VoiceRecording.ts](../apps/web/src/audio/VoiceRecording.ts) (`contentType`),
  [VoiceRecordComposerTile.tsx](../apps/web/src/components/views/rooms/VoiceRecordComposerTile.tsx),
  [clipPlayback.ts](../apps/web/src/telement/player/clipPlayback.ts) (`voiceWaveform`),
  [EventUtils.ts](../apps/web/src/utils/EventUtils.ts) (`isVoiceMessage`).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) ("Voice messages", "Playback speed", "Player"),
  [Video messages](../TELEMENT.md#video-messages-round-video-notes) ("Voice messages").
- Unit tests: [createVoiceMessageContent.test.ts](../apps/web/src/utils/createVoiceMessageContent.test.ts),
  [MessagePlayer.test.ts](../apps/web/src/telement/player/MessagePlayer.test.ts) ("downloads the next voice message
  that no view shows, with the waveform it carries").
- Playwright: [voice-messages.spec.ts](../apps/web/playwright/e2e/voice-messages/voice-messages.spec.ts).

**Mobile notes:** Element X records and plays voice messages on both platforms (Android's `voicemessages` modules and
`VoiceMessageConfig.kt`, iOS's `VoiceMessage` services). Check that what it sends has the fields above and a 0 to
1024 waveform before reusing it; that wasn't verified for this spec. Telegram's phone apps record on a held
microphone button, as Telement does.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-011 Account data list writes

**What:** The lists Telement keeps in account data (saved GIFs, recent and favorite stickers) never lose a change when
the user makes two quickly or uses two devices.

**Behavior:**

- Lists and their keys:
    - `dev.hloth.telement.saved_gifs`, items under `gifs` (TL-STK-020);
    - `dev.hloth.telement.recent_stickers` and `dev.hloth.telement.favorite_stickers`, items under `stickers`
      (TL-STK-007).
- Every write reads the newest synced copy of its event, applies the change to the list read from it, and writes
  `{...the event's other top-level keys, <key>: newList}`.
- Writes of one type are queued: each waits for the previous write of that type to come back in sync (matrix-js-sdk's
  `setAccountData` resolves only then), so two GIFs saved in a row both stay. A failed write doesn't stop the next one;
  its own caller is told.
- Reading keeps only items that are objects with an `mxc://` `url`. Each item is read as `url`, `body` (a string, else
  `""`) and `info` (an object, else `{}`), plus `source` and `origin` where the list has them. Other per-item keys
  are not kept: a rewrite drops them, along with unreadable items.
- Limits apply on read and when adding: 20 recent stickers, 20 favorites, 200 saved GIFs; newest first.
- Enabled packs (TL-DAT-002) use their own merge of both names, not this queue.

**Data and interop:** Item shape (`MediaEntry`), as in all three lists:

```json
{ "url": "mxc://example.org/gif", "body": "GIF", "info": { "mimetype": "image/gif", "w": 480, "h": 270 } }
```

Sticker items may add `source` (`{room_id, state_key, shortcode}`) and `origin` (`telegram:<document id>`); GIF items
may add `source` (`telegram:<document id>`). Other clients don't read these types.

**Settings:** None.

**Desktop reference:**

- Code: [accountDataList.ts](../apps/web/src/telement/accountData/accountDataList.ts) (`readMediaEntry`,
  `readAccountDataList`, `writeAccountDataList`), [json.ts](../apps/web/src/telement/json.ts),
  [stickerCollections.ts](../apps/web/src/telement/stickers/stickerCollections.ts),
  [savedGifs.ts](../apps/web/src/telement/gifs/savedGifs.ts).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("The user's GIFs": "Write from the newest synced list and keep other
  keys"), [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats").
- Unit tests: [savedGifs.test.ts](../apps/web/src/telement/gifs/savedGifs.test.ts) ("keeps every GIF saved in a row
  while the writes wait for their sync", "puts each added GIF first, in place of its copy, keeping the list's other
  keys"), [stickerCollections.test.ts](../apps/web/src/telement/stickers/stickerCollections.test.ts) ("while writes
  wait for their sync": "keeps every sticker sent in a row in Recent", "goes on with the next write when one fails";
  "keeps the account data's other keys and skips entries it can't use").

**Mobile notes:**

- matrix-rust-sdk's `Client::account_data(type)` and `set_account_data(type, json)` work for any type. If the set
  call returns before the change comes back in sync, keep the content just written as the base for the next change of
  the same type, or wait for the echo; otherwise two quick changes undo each other.
- Serialize writes per type with a coroutine `Mutex` (Android) or an `actor` (iOS).
- Custom types can't be observed live through the FFI (`observe_account_data_event` has a fixed list); re-read after
  each sync.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-012 Settings added, changed and removed

**What:** The list of setting keys Telement adds, re-defaults or drops, with their levels and defaults, so a port
stores each under the same key and it roams, or stays on one device, exactly as on Desktop.

**Behavior:**

- Levels, as in Element: device settings live in local storage under `mx_local_settings` (one JSON object) and never
  sync; account settings are keys of the `im.vector.web.settings` account data event (TL-DAT-013); config settings
  come from `setting_defaults` in `config.json`. For keys with all three (`LEVELS_ACCOUNT_SETTINGS`), a value set for
  this device wins over the account's, which wins over the config's, which wins over the default. Telement's Settings
  writes these at the account level.
- Added, device only:
    - `VideoNotes.recordVideo`, default `false`: whether the record button records video messages (`true`) or voice
      (`false`); a click, the arrow keys on the button, or Ctrl+Alt+V (Cmd+Option+V on macOS) switch it (TL-CMP-010).
    - `VoiceMessages.playbackSpeed`, default `1`: one speed for voice and video messages, 0.2 to 2.5 in steps of 0.1,
      clamped and rounded to the step on read and write; set in the player's speed menu (TL-MED-022).
    - `ComposerDrawer.docked`, default `false`: the emoji, stickers and GIFs drawer docked in the side pane
      (TL-CMP-009).
    - `ChatWallpaper.preset`, default `none`: one of `blue`, `meadow`, `lavender`, `peach`, `pattern`, `none`; Settings
      › Appearance (TL-SET-015).
    - `Media.compress`, default `true`: the upload dialog's "Compress images" (TL-CMP-015, TL-MED-011).
- Added, account level (device, account, config):
    - `Stickers.suggestByEmoji`, default `true`: "Suggest stickers by emoji" in Settings › Stickers (TL-CMP-014).
    - `Stickers.loopAnimated`, default `true`: "Loop animated stickers" in Settings › Stickers (TL-STK-010). Reads
      `false` under reduced motion.
- Added, account only (records, not switches):
    - `Stickers.encryptionNoticeDismissed`, default `false`: the Stickers tab's encryption notice was closed.
    - `Stickers.legacyPackMoved`, default `false`: the legacy `im.ponies.user_emotes` pack was moved (TL-STK-006).
    - `Gifs.privacyNoticeDismissed`, default `false`: the GIFs tab's GIPHY notice was closed (TL-STK-018).
- Upstream keys with new defaults (`LEVELS_ACCOUNT_SETTINGS`):
    - `layout`: `bubble` (Element: `group`), Settings › Appearance (TL-TML-001).
    - `autoplayGifs`: `true` (Element: `false`), "Autoplay GIFs" in Preferences.
    - `autoplayVideo`: `true` (Element: `false`), labeled "Autoplay video messages", as it now affects only round video
      messages; regular videos never play in the timeline (TL-MED-001).
    - A default applies only while the key is absent; nothing is written until the user changes it.
- Reduced motion: `autoplayGifs`, `autoplayVideo`, `showChatEffects` and `Stickers.loopAnimated` read `false` while
  the system asks for reduced motion, without changing what is stored; their switches are disabled with "Off while
  your system is set to reduce motion." (TL-FND-053).
- Upstream keys Telement uses its own way:
    - `fontSizeDelta` (device): the font size slider writes the chosen size minus the browser's default; with
      `useCustomFontSize` gone, the delta always applies (TL-SET-014).
    - `SpotlightSearch.recentSearches` (account): room IDs, newest first, shared by Element's search dialog and the
      chat list search, which keeps 10 (TL-LST-020).
    - `RoomList.activeFilter` (device): Telement's filter IDs `unread`, `people`, `rooms`, `mentions`, `invites`,
      `low_priority` (TL-LST-002). Element's `favourite` is gone: a stored `favourite`, or any other unknown ID, reads
      as no filter.
    - `theme` (account): a custom (`custom-…`) or other unknown theme reads as `light`.
    - `deviceClientInformationOptIn` (account, default `false`) and `recent_emoji`: see TL-DAT-017.
- Removed: `alwaysShowTimestamps`, `ctrlFForSearch`, `MessageComposerInput.showStickersButton`, `useCustomFontSize`,
  `custom_themes`, `RoomList.showMessagePreview`, `RoomList.showSections`, `RoomList.showPeopleSection`,
  `RoomList.CustomSectionData`, `RoomList.OrderedCustomSections`, `RoomList.SectionExpansionState`, `analyticsOptIn`,
  `pseudonymousAnalyticsOptIn`, `Performance.addSendMessageTimingMetadata` and `UIFeature.feedback` (the key of
  upstream's `UIFeature.Feedback`, set through `setting_defaults`), plus the setting property
  `shouldExportToRageshake`. Stored values are ignored and left in place, so Element Web on the same account keeps
  them.

**Data and interop:** Device: `localStorage["mx_local_settings"]`, for example
`{"VoiceMessages.playbackSpeed": 1.5, "ChatWallpaper.preset": "blue", "VideoNotes.recordVideo": true}`. Account: keys
of `im.vector.web.settings`, for example `{"layout": "bubble", "Stickers.suggestByEmoji": false}`. Element Web ignores
the `Stickers.*` and `Gifs.*` keys and applies its own defaults to keys never written.

**Settings:** As listed. Settings search finds the switches (TL-SET-006).

**Desktop reference:**

- Code: [Settings.tsx](../apps/web/src/settings/Settings.tsx),
  [DeviceSettingsHandler.ts](../apps/web/src/settings/handlers/DeviceSettingsHandler.ts),
  [AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts),
  [ReducedMotionController.ts](../apps/web/src/settings/controllers/ReducedMotionController.ts),
  [playbackSpeed.ts](../apps/web/src/telement/media/playbackSpeed.ts),
  [presets.ts](../packages/shared-components/src/telement/wallpaper/presets.ts) (`CHAT_WALLPAPER_PRESET_IDS`);
  `git diff v1.12.37-rc.1 main -- apps/web/src/settings/Settings.tsx` shows every change.
- TELEMENT.md: [Changing upstream code](../TELEMENT.md#changing-upstream-code) (rule 2, "Hardcode Telement's
  choices"), [Behavior changes](../TELEMENT.md#behavior-changes) ("Defaults", "Playback speed", "Room list"),
  [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats": account settings), decision log 2026-11-11.
- Unit tests: [ReducedMotionController.test.ts](../apps/web/src/settings/controllers/ReducedMotionController.test.ts),
  [playbackSpeed.test.ts](../apps/web/src/telement/media/playbackSpeed.test.ts).
- Playwright: [voice-messages.spec.ts](../apps/web/playwright/e2e/voice-messages/voice-messages.spec.ts) "play faster
  at the speed of the player's menu, which the device remembers",
  [wallpapers.spec.ts](../apps/web/playwright/e2e/wallpapers/wallpapers.spec.ts).

**Mobile notes:**

- Keep device settings in Jetpack DataStore (Android) or `UserDefaults` (iOS) under the same names; write account
  settings into `im.vector.web.settings` (TL-DAT-013) so they roam with Desktop. Whether Element X reads this event
  wasn't checked.
- Reduced motion: `ValueAnimator.areAnimatorsEnabled()` (false when the user removes animations; API 26 and up, so
  on API 24 and 25 read `Settings.Global.ANIMATOR_DURATION_SCALE` and treat 0 as reduced) on Android,
  `UIAccessibility.isReduceMotionEnabled` on iOS.
- `Media.compress` matches Telegram's phone apps, which compress photos unless sent as files.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-013 im.vector.web.settings is shared with Element Web

**What:** Telement's account-level settings live in the same account data event as Element Web's, so a user who opens
the account in both apps shares those settings, and neither app wipes the other's.

**Behavior:**

- Event: global account data `im.vector.web.settings`, a flat object of setting name → value.
- A write reads the current content, changes one key and writes the whole object back, keeping every key it doesn't
  know; it resolves once the change comes back in sync. This is upstream behavior that Telement keeps and depends on.
- Shared values: a key either app writes applies to both. If the user picks a layout in Telement, `layout: "bubble"`
  is written and Element Web shows bubbles too.
- Defaults are per app: Telement's changed defaults (`layout` bubble, `autoplayGifs` and `autoplayVideo` true) apply
  only while a key is absent, so an account opened in Element Web keeps Element's defaults for keys never set.
- Keys Element Web writes for settings Telement removed (TL-DAT-012) are ignored and kept. A `theme` value naming a
  custom theme reads as `light` in Telement and is not rewritten.
- Some account settings have events of their own, as in Element: `m.recent_emoji` (`recent_emoji`, TL-DAT-017),
  `im.vector.setting.breadcrumbs` (`breadcrumb_rooms`), `im.vector.setting.integration_provisioning`,
  `org.matrix.preview_urls` (`urlPreviewsEnabled`), and `io.element.msc4278.media_preview_config`.
- No longer read or written: `im.vector.analytics` (TL-DAT-019).
- The sticker store also watches this event, because `Stickers.legacyPackMoved` lives in it.

**Data and interop:**

```json
{
    "type": "im.vector.web.settings",
    "content": {
        "layout": "bubble",
        "autoplayGifs": true,
        "Stickers.suggestByEmoji": false,
        "Stickers.encryptionNoticeDismissed": true,
        "Gifs.privacyNoticeDismissed": true,
        "SpotlightSearch.recentSearches": ["!abc:example.org"],
        "alwaysShowTimestamps": true
    }
}
```

Here `alwaysShowTimestamps` came from Element Web: Telement ignores it and keeps it.

**Settings:** None of its own; it stores TL-DAT-012's account settings.

**Desktop reference:**

- Code: [AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts)
  (`DEFAULT_SETTINGS_EVENT_TYPE`, `setAccountData`), [Settings.tsx](../apps/web/src/settings/Settings.tsx),
  [ThemeController.ts](../apps/web/src/settings/controllers/ThemeController.ts),
  [ImagePackStore.ts](../apps/web/src/telement/stickers/ImagePackStore.ts) (`ACCOUNT_SETTINGS_EVENT_TYPE`).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) ("Defaults"), [Analytics and phoning
  home](../TELEMENT.md#analytics-and-phoning-home).
- Unit tests: [AccountSettingsHandler.test.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.test.ts).

**Mobile notes:** A port that writes this event changes Element Web and Telement Desktop too, so it must read the
newest content right before writing and keep unknown keys (decode into a JSON object, as in TL-DAT-001). Write only
keys the user changed; never write the whole set of defaults.

**Priority:** P0 (a careless write wipes the user's Element Web and Desktop settings)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-014 Config keys added, changed and removed

**What:** The deployment and build configuration Telement reads differs from Element's in a few keys, which a port's
build config must mirror: one key added for GIF search, Desktop's Telegram credentials, analytics and bug-report keys
gone, and Telement's names and links as defaults.

**Behavior:**

- Added:
    - `giphy.api_key`: GIF search (TL-STK-017). Trimmed; missing or blank means no GIFs tab. It isn't secret: the
      shipped config and every GIPHY request show it, and all users of a build share its rate limit (100 calls an
      hour on a new key). GIPHY wants a separate key on each platform. Telement's key stays out of git: Desktop
      release builds add it from the ignored `apps/desktop/telement/release/config.local.json` or
      `TELEMENT_GIPHY_API_KEY` (TL-FND-011).
    - Desktop only, read by the main process: `telegram_api_id` (a positive integer, possibly written as a string) and
      `telegram_api_hash` (32 hex characters), from my.telegram.org, added the same way or from
      `TELEMENT_TELEGRAM_API_ID` and `TELEMENT_TELEGRAM_API_HASH`. Without them the Telegram account import says so
      (TL-TGM-001).
- Removed, and ignored if a deployment still sets them: `posthog` (`project_api_key`, `api_host`), `analytics_owner`,
  `sentry` (`dsn`, `environment`), `bug_report_endpoint_url` (and its `local` value), `UIFeature.feedback`, and the
  config setting `Performance.addSendMessageTimingMetadata`. `uisi_autorageshake_app` is gone from Telement Desktop's
  config too, but Element Web had stopped reading it before Telement forked (upstream removed automatic rageshakes on
  decryption failures in #32778, 2026-03-13); only Element Desktop's shipped config still names it.
- Removed on 2026-12-17 (commit "Name no Element app but Element X: drop Element Classic's and Element Pro's store
  links, banners and app links"): `mobile_guide_app_variant` (`element`, `element-classic` or `element-pro`, which
  picked the app the mobile guide offers). It is gone from the `WebConfigJson` type and docs/config.md, and nothing
  reads it if a deployment still sets it: the mobile guide always offers Element X and signs in through
  `https://mobile.element.io/element`, with `?account_provider=<server name>` when the server is known (TL-FND-007).
- Removed on 2026-12-17 (commit "Drop the link to Element's issue tracker under a room that can't be opened, and the
  feedback config that pointed there"): `feedback`, whose `existing_issues_url` and `new_issue_url` defaulted to
  Element's GitHub issues (`https://github.com/vector-im/element-web/issues/new/choose` for a new one). It is gone from
  `DEFAULTS`, from the `WebConfigJson` type and from docs/config.md, and nothing reads it if a deployment still sets
  it. Its last reader was the room preview's error for a room or space that can't be opened (any error but
  `M_NOT_FOUND`), whose "submit a bug report" link went to `new_issue_url`. That error now keeps only the sentence
  naming the server's error code, `telement|room|inaccessible_errcode` ("%(errcode)s was returned while trying to
  access the room or space.", in English in every language until it is translated), with no link. No issue tracker
  link comes back until TELEMENT.md names Telement's own (TL-DAT-019).
- Changed defaults (`SdkConfig` `DEFAULTS`):
    - `brand`: `Telement`; `branding.logo_link_url`: `https://telement.hloth.dev`. `branding.auth_header_logo_url`
      keeps Element's default; Desktop's shipped config overrides it (below).
    - `desktop_builds`: available, logo `vector-icons/1024.png`, and every URL (`url`, `url_macos`, `url_win64`,
      `url_win64arm`, `url_linux`) `https://git.hloth.dev/telement/telement-desktop/releases`. `desktopBuilds`, which
      has only `available`, `logo` and `url`: the same logo and URL.
    - `mobile_builds`: Element X (`https://apps.apple.com/app/element-x-secure-chat-call/id1631335820`,
      `https://play.google.com/store/apps/details?id=io.element.android.x`,
      `https://f-droid.org/packages/io.element.android.x`). A Telement mobile app would replace these.
- Desktop's shipped config (`apps/desktop/telement/release/config.json`) against Element Desktop's: `brand`
  `Telement`; `update_base_url` changed from Element's package server to Forgejo's latest-release API,
  `https://git.hloth.dev/api/v1/repos/telement/telement-desktop/releases/latest` (TL-NTF-004); adds `branding`
  (`auth_header_logo_url` `vector-icons/1024.png`, `logo_link_url` `https://telement.hloth.dev`) and `oidc_metadata`
  (`client_uri` `https://telement.hloth.dev`, `logo_uri` `https://telement.hloth.dev/logo.png`); drops
  `bug_report_endpoint_url`, `uisi_autorageshake_app`, `posthog`, `terms_and_conditions_links`, `privacy_policy_url`,
  `map_style_url`, `show_labs_settings` and `setting_defaults`. Of the dropped keys, all but the first three are still
  read when a deployment sets them.
- OAuth client registration takes `policy_uri` from `oidc_metadata.policy_uri`, else `privacy_policy_url`, and
  `tos_uri` from `oidc_metadata.tos_uri`, else the first terms link; Telement ships none, so it registers neither
  (TL-SEC-001).
- Unchanged on purpose: `help_url` and the other help links (Element's help center), `integrations_ui_url` and
  `integrations_rest_url` (Scalar), `jitsi.preferred_domain` `meet.element.io`, `element_call.brand` `Element Call`,
  and the default homeserver and identity server (TL-FND-009).

**Data and interop:**

```json
{
    "brand": "Telement",
    "giphy": { "api_key": "<GIPHY key for this platform>" },
    "oidc_metadata": {
        "client_uri": "https://telement.hloth.dev",
        "logo_uri": "https://telement.hloth.dev/logo.png"
    }
}
```

The type is `WebConfigJson` in `packages/shared-types/lib/config.json.d.ts`. Desktop merges the user's own
`config.json` in its profile folder over the shipped one (TL-NTF-011).

**Settings:** None in the app.

**Desktop reference:**

- Code: [config.json.d.ts](../packages/shared-types/lib/config.json.d.ts), [SdkConfig.ts](../apps/web/src/SdkConfig.ts)
  (`DEFAULTS`), [IConfigOptions.ts](../apps/web/src/IConfigOptions.ts),
  [config.sample.json](../apps/web/config.sample.json), [giphyConfig.ts](../apps/web/src/telement/gifs/giphyConfig.ts),
  [telegramCredentials.ts](../apps/desktop/src/telement/telegramCredentials.ts),
  [config.json](../apps/desktop/telement/release/config.json), [BasePlatform.ts](../apps/web/src/BasePlatform.ts)
  (`getOAuthClientMetadata`), [RoomPreviewBar.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.tsx)
  (`MessageCase.OtherError`), [mobile_guide/index.ts](../apps/web/src/vector/mobile_guide/index.ts);
  [docs/config.md](../docs/config.md) ("GIF search"; its "Bug reporting" section and `mobile_guide_app_variant` are
  deleted).
- TELEMENT.md: [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) ("Config keys"),
  [What makes it Telement](../TELEMENT.md#what-makes-it-telement), [GIFs](../TELEMENT.md#gifs) ("The key"),
  [Branding](../TELEMENT.md#branding), decision log 2026-11-11, 2026-11-30.
- Unit tests: [giphyConfig.test.ts](../apps/web/src/telement/gifs/giphyConfig.test.ts),
  [telegramCredentials.test.ts](../apps/desktop/src/telement/telegramCredentials.test.ts),
  [variant.test.ts](../apps/desktop/src/telement/variant.test.ts) ("Telement desktop variant": "does not fall back to
  Element's terms or privacy links", "does not use Element's map_style_url", "takes updates from Telement's releases,
  not Element's", "GIPHY key"), [SdkConfig.test.ts](../apps/web/src/SdkConfig.test.ts) ("has no issue tracker, which
  would be Element's"), [RoomPreviewBar.test.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.test.tsx)
  ("names the error code of other errors without sending the user to Element's issue tracker"),
  [mobile_guide/index.test.ts](../apps/web/src/vector/mobile_guide/index.test.ts) ("offers Element X, which signs in
  to the configured server").

**Mobile notes:**

- Put these in the fork's build config: `BuildTimeConfig.kt` and `appconfig/` on Android, `app.yml` and
  `AppSettings.swift` on iOS (the research's fork surfaces). Keep keys out of git with Gradle properties or an
  ignored xcconfig, filled from CI secrets.
- One GIPHY key per platform, so Android, iOS and Desktop each have their own rate limit. Telegram's `api_id` and
  `api_hash` belong to an app registered at my.telegram.org; Telegram-iOS's README asks third-party apps to use their
  own.
- Element X Android's `BuildTimeConfig.kt` holds MapTiler, PostHog and Sentry keys and the bug report URL, and
  Element X iOS takes its MapTiler key from `Secrets.pkl`. A Telement port drops PostHog, Sentry and the bug report
  URL (TL-DAT-019) and uses its own map key or the homeserver's tile server.
- Nothing takes the place of `feedback`: a port's build config has no issue tracker URL, and its error screens link to
  none, until TELEMENT.md names Telement's own tracker.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-015 Send-time performance events removed

**What:** Telement never adds timing data to the messages it sends and never sends Element's timing events into
rooms, where every member's client would store them.

**Behavior:**

- Element, with the config setting `Performance.addSendMessageTimingMetadata` on (default off), added
  `io.element.performance_metrics: {"sendStartTs": <ms>}` to messages and uploads it sent, then, once the server
  answered, sent a second room event, `io.element.performance_metric`, naming the first.
- Telement deleted the module (`sendTimePerformanceMetrics.ts`), its calls in both composers (`SendMessageComposer`
  and the rich text composer's `message.ts`) and in `ContentMessages`, the setting and the event type's declaration.
  There is nothing to turn on.
- Ports must not send either, even behind a setting.

**Data and interop:** Never sent:

```json
{
    "type": "io.element.performance_metric",
    "content": {
        "io.element.performance_metrics": { "forEventId": "$sent", "responseTs": 1765980000000, "kind": "send_time" }
    }
}
```

nor the `io.element.performance_metrics` key inside a message's content.

**Settings:** Removed: `Performance.addSendMessageTimingMetadata` (config level).

**Desktop reference:**

- Code: deleted `apps/web/src/sendTimePerformanceMetrics.ts`;
  [matrix-js-sdk.d.ts](../apps/web/src/@types/matrix-js-sdk.d.ts) (the `io.element.performance_metric` type is gone);
  [ContentMessages.ts](../apps/web/src/ContentMessages.ts); [Settings.tsx](../apps/web/src/settings/Settings.tsx).
- TELEMENT.md: [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) ("Element Call and timing
  metrics"), [Changing upstream code](../TELEMENT.md#changing-upstream-code) (rule 1).
- Tests: none; the code is deleted.

**Mobile notes:** The research found no such events in Element X; check the fork's send path for any timing metadata
before release.

**Priority:** P1 (nothing to build; must never ship)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-016 Telement wire keys index

**What:** Every name Telement reads or writes on the wire beyond upstream Element, in one list, so a port can check it
handles each one. The entries named give the details.

**Behavior:**

- Room state:
    - `m.room.image_pack` and `im.ponies.room_emotes`, state key = pack ID (TL-DAT-001).
    - `m.room.power_levels`: `events` levels for both pack types, set together (TL-DAT-001, TL-STK-015). Telement's
      own pack rooms are created with `events_default`, `state_default` and `invite` at 100 (TL-STK-004).
    - `m.room.create` `content.type`: MSC4476's `com.beeper.image_pack` written, `m.image_pack` also read; a shared
      pack's room adds `"dev.hloth.telement.shared_pack": true` (TL-STK-004, TL-STK-016, TL-LST-023).
    - `m.room.join_rules` toggled between `public` and `invite` on a shared pack's room (TL-STK-016).
- Global account data:
    - `m.image_pack.rooms` and `im.ponies.emote_rooms`, entries with `com.enovale.msc4377.order` (TL-DAT-002).
    - `im.ponies.user_emotes`, read only (TL-STK-006).
    - `dev.hloth.telement.recent_stickers` and `dev.hloth.telement.favorite_stickers` (TL-STK-007, TL-DAT-011).
    - `dev.hloth.telement.saved_gifs` (TL-STK-020, TL-DAT-011).
    - `im.vector.web.settings` with Telement's keys (TL-DAT-012, TL-DAT-013).
    - `m.recent_emoji`, with `io.element.recent_emoji` read as legacy (TL-DAT-017).
- Room account data: tags `m.lowpriority` (pack rooms, TL-STK-004) and `m.favourite` without `order` (TL-DAT-017).
- Event content:
    - `m.sticker` with MSC4459's `com.beeper.msc4459.image_source_packs` (`m.image_source_packs` also read)
      (TL-DAT-007).
    - `m.video` with MSC4546's `org.interferolog.circle` (`m.circle` also read) (TL-DAT-009).
    - `m.image` GIFs: body `GIF`, `image/gif`, no `filename`, no `fi.mau.gif` (TL-STK-019).
    - In `info`: `is_animated` and `org.matrix.msc4230.is_animated` (TL-DAT-008), `dev.hloth.telement.emoji`
      (TL-DAT-006).
    - In pack images: MSC4389's `fi.mau.msc4389.order` (TL-DAT-001).
    - In a pack's `pack` part: `dev.hloth.telement.source`, `dev.hloth.telement.snapshot`,
      `dev.hloth.telement.imported_from` (TL-DAT-003).
- Media repository: snapshot files of type `dev.hloth.telement.image_pack_snapshot`, version 1 (TL-DAT-004). Pack
  images, sticker files and the copies behind saved GIFs are uploaded unencrypted and without file names.
- Links: the `matrix.to` query parameter `dev.hloth.telement.snapshot` (TL-DAT-005).
- Read from bridges and importers, never written: `fi.mau.bridged_sticker` (`network`, `id`, `emoji`, `pack_url`),
  `net.maunium.telegram.sticker` (`emoticons`); ignored on purpose: `fi.mau.telegram.round_message` (TL-TGM-007).
- Markers inside Telement's own lists: `telegram:<document id>` as a saved GIF's `source` and a favorite sticker's
  `origin` (TL-TGM-001).
- Device storage: Telement's keys in `mx_local_settings` (TL-DAT-012).
- Config: `giphy.api_key`; Desktop's `telegram_api_id` and `telegram_api_hash` (TL-DAT-014).
- OAuth client registration: `client_name` `Telement`, `client_uri` and `logo_uri` on `telement.hloth.dev`, and
  Desktop's redirect URI on the custom scheme `dev.hloth.telement`, which is also its app ID (TL-SEC-001, TL-DAT-018).
  Since 2026-12-17 (commit "Return from single sign-on in the browser through Telement's own URL scheme, not
  Element's element://") single sign-on in the browser (SSO or CAS) also returns through that scheme, where Element
  used `element://` (TL-SEC-002).
- Never sent: `io.element.performance_metric` and the `io.element.performance_metrics` content key (TL-DAT-015);
  `im.vector.analytics` (TL-DAT-019).
- `dev.hloth.telement.*` is Telement's namespace, the reverse of `telement.hloth.dev`. A port uses exactly these
  names; a new one belongs in this list before it ships.

**Data and interop:** MSCs in use: MSC2545 (image packs, stable in spec v1.19), MSC4377 (enabled pack order), MSC4389
(image order), MSC4459 (image source packs), MSC4476 (image pack room type), MSC4230 (animated flag, stable in v1.18),
MSC4546 (circles), MSC3245 and MSC1767 (voice messages), MSC2448 (blurhash), MSC4278 (media preview config). Only
MSC2545 and MSC4230 are in the spec; for the others Telement writes the unstable names above.

**Settings:** None.

**Desktop reference:**

- Code: [imagePackEvents.ts](../apps/web/src/telement/stickers/imagePackEvents.ts),
  [imagePackRoom.ts](../apps/web/src/telement/stickers/imagePackRoom.ts),
  [stickerCollections.ts](../apps/web/src/telement/stickers/stickerCollections.ts),
  [packSnapshot.ts](../apps/web/src/telement/stickers/packSnapshot.ts),
  [packLink.ts](../apps/web/src/telement/stickers/packLink.ts),
  [savedGifs.ts](../apps/web/src/telement/gifs/savedGifs.ts),
  [isVideoNote.ts](../apps/web/src/telement/video-notes/isVideoNote.ts),
  [animatedFlags.ts](../apps/web/src/telement/media/animatedFlags.ts).
- TELEMENT.md: [Stickers pane](../TELEMENT.md#stickers-pane) ("Data formats"),
  [GIFs](../TELEMENT.md#gifs), [Video messages](../TELEMENT.md#video-messages-round-video-notes) ("Format").

**Mobile notes:**

- Keep these names as constants in one module per platform, mirroring `imagePackEvents.ts`.
- Port the JSON fixtures of the Desktop unit tests named in TL-DAT-001 to TL-DAT-011 as golden tests on both
  platforms, so all three clients read and write the same bytes.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-017 Upstream data Telement relies on

**What:** Upstream Element formats that Telement keeps and builds on: a port must read and write them as Element
does, or Telement's own features (quick reactions, pinned chats, read checks, muted counters, hidden media, recent
chats) break or disagree between devices.

**Behavior:**

- `m.recent_emoji` (spec v1.18): `{"recent_emoji": [{"emoji", "total"}]}`, most recent first. Choosing an emoji in
  Element's emoji picker (for a reaction, the composer or a custom status) moves it to the front and adds 1 to its
  total; 100 entries are kept. Telement adds one writer: reacting from the message menu's quick reaction row
  (`MessageQuickReactions`) counts the same way, though removing one's own reaction there doesn't. The legacy
  `io.element.recent_emoji` (`[[emoji, count]]`) is merged on read, the higher total winning, and never written.
  Telement's quick reactions are the 6 emoji with the highest totals (ties in the list's most-recent-first order),
  filled up with 👍 ❤️ 🔥 🥰 👏 😁 in that order, skipping repeats (TL-TML-020); the sticker editor's emoji picker
  shows the same history and doesn't add to it.
- Room tags: Pinned chats are `m.favourite`, written with empty content (no `order`), and any `order` on read is
  ignored, as pinned chats follow the list's sort. Pinned and `m.lowpriority` replace each other in one change.
  Element's custom section tags (`element.io.section.*`) are no longer read or cleared (TL-LST-011). Pack rooms are
  tagged `m.lowpriority` (TL-STK-004).
- `m.direct`: tells direct messages from group rooms: a DM's chat list preview has no sender prefix (TL-LST-006), and
  only group rooms offer packs of their own (TL-STK-015).
- Read receipts: an own message shows two checks once any other member's `m.read` receipt is at or after it, one once
  the server has it, a clock while sending (TL-LST-009, TL-TML-007). `m.fully_read` and receipt timing are Element's
  (TL-TML-026).
- `m.push_rules`: semantics unchanged. Telement's per-rule columns are Off, Silent (notify, no `sound` tweak) and On
  (notify with the `sound` tweak, Element's "Noisy") (TL-SET-011). Muted chats' gray counters evaluate the user's push
  rules on the device without the room's mute override rule (TL-LST-012).
- `io.element.msc4278.media_preview_config`, global and room account data: `{"media_previews": "on" | "private" |
  "off", "invite_avatars": "on" | "off"}`. Telement's player skips video messages whose media is hidden, and a
  sticker opens its pack only once its media may show (TL-MED-009).
- `im.vector.setting.breadcrumbs` (`recent_rooms`): the chat list search's recent chats (TL-LST-020).
- `io.element.matrix_client_information.<device_id>`: `{name, version, url}`, written only when the user turns on
  the Devices tab's toggle (`deviceClientInformationOptIn`, default off); `name` is the brand, `Telement`, and
  Desktop writes no `url` (TL-SEC-009).
- Replies, threads and mentions as Element sends them: `m.relates_to.m.in_reply_to`; `rel_type: "m.thread"` with
  `is_falling_back`; `m.mentions` on every message, Telement's stickers and GIFs included (TL-DAT-007).
- Voice messages (MSC3245, MSC1767): TL-DAT-010.
- Drafts are device-local, as in Element (`mx_cider_state_<roomId>`, `mx_wysiwyg_state_<roomId>` in local storage;
  a thread's draft adds `_<thread root ID>`); Telement reads the main timeline's for the chat list's "Draft:"
  (TL-LST-008). They never sync.

**Data and interop:**

```json
{
    "type": "m.recent_emoji",
    "content": {
        "recent_emoji": [
            { "emoji": "👍", "total": 42 },
            { "emoji": "😂", "total": 17 }
        ]
    }
}
```

A pin: `PUT /_matrix/client/v3/user/{userId}/rooms/{roomId}/tags/m.favourite` with body `{}`.

**Settings:** `deviceClientInformationOptIn` (Settings › Devices); the push rule columns (Settings › Notifications);
"Show media in timeline" (Settings › Security & privacy and the room's Notifications tab).

**Desktop reference:**

- Code: [recent.ts](../apps/web/src/emojipicker/recent.ts),
  [AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts) (`m.recent_emoji`,
  legacy merge), [getQuickReactions.ts](../apps/web/src/telement/message-context-menu/getQuickReactions.ts),
  [tagRoom.ts](../apps/web/src/utils/room/tagRoom.ts),
  [RoomListActions.ts](../apps/web/src/actions/RoomListActions.ts),
  [clientInformation.ts](../apps/web/src/utils/device/clientInformation.ts),
  [media_preview.ts](../apps/web/src/@types/media_preview.ts),
  [roomDrafts.ts](../apps/web/src/telement/room-list/roomDrafts.ts),
  [ChatListSearchViewModel.ts](../apps/web/src/viewmodels/telement/room-list/ChatListSearchViewModel.ts).
- TELEMENT.md: [Behavior changes](../TELEMENT.md#behavior-changes) ("Message menu", "Pinned chats", "Muted chats",
  "Drafts and read checks in the room list", "Settings tabs"), [Analytics and phoning
  home](../TELEMENT.md#analytics-and-phoning-home) ("Kept").
- Unit tests: [recent.test.ts](../apps/web/src/emojipicker/recent.test.ts),
  [AccountSettingsHandler.test.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.test.ts), and the chat
  list entries' tests.

**Mobile notes:**

- Recent emoji mismatch: matrix-rust-sdk's `add_recent_emoji` and `get_recent_emojis` use `io.element.recent_emoji`.
  A port must read `m.recent_emoji` (merging the legacy event) and write `m.recent_emoji`, through raw account data,
  or its quick reactions and Desktop's drift apart.
- matrix-rust-sdk has `set_is_favourite`, `set_is_low_priority`, `set_unread_flag`, `mark_as_read`, and composer draft
  storage (`save_composer_draft`); check that pinning writes no `order` and clears low priority, as Desktop does.
- Element X's support for MSC4278 media preview settings wasn't checked for this spec.
- Telegram's phone apps react with a double tap (one fixed reaction) and offer the reaction row on long press; the
  history behind Telement's row is the same either way.

**Priority:** P0

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-018 External services and network endpoints

**What:** Every service Telement talks to besides the user's homeserver, and when, so a port contacts the same ones
and no others.

**Behavior:**

- The homeserver: the client-server API, its media repository (attachments, pack images, snapshots, saved GIF
  copies), URL previews, and OAuth through its issuer with Telement's client metadata (`client_name` Telement,
  `client_uri` `https://telement.hloth.dev`, `logo_uri` `https://telement.hloth.dev/logo.png`, TL-SEC-001). Default
  homeserver: matrix.org (TL-FND-009).
- Added by Telement:
    - GIPHY, only while the GIFs tab is used (TL-STK-017): `GET https://api.giphy.com/v1/gifs/trending` and
      `/v1/gifs/search`, both with `api_key`, `limit=50`, `offset`, `rating=r` and `fields`; search adds `q` and,
      when GIPHY has the app's language, `lang` (`zh-CN` or `zh-TW` for Chinese, older codes such as `nb` mapped to
      GIPHY's). No next page is asked for past offset 499 on trending or 4999 on search. No cookies, no referrer, no
      HTTP cache, no custom header (it would need a CORS preflight, which GIPHY fails), no analytics pingbacks, no
      `random_id` or `customer_id`. Media is downloaded only from `https` URLs on `giphy.com` or `*.giphy.com`. First
      pages are kept in memory for 60 seconds. A 429 (as the HTTP status or the body's `meta.status`) pauses requests
      for 60 seconds; each further 429 after a pause, before any successful answer, doubles the pause, up to 15
      minutes. A request that fails without an answer while online counts as a 429 when it is at least the fifth
      request in 60 seconds, as GIPHY's 429 can come without CORS headers. A 401 or 403 turns GIF search off until
      the app reloads. GIPHY sees the user's IP address and queries, nothing that names their Matrix account.
    - Telegram, Desktop only, during an account import: the media helper's MTProto session (grammers), kept in memory
      and logged out when the import ends (TL-TGM-002).
    - Telement's Forgejo, Desktop only: `https://git.hloth.dev/api/v1/repos/telement/telement-desktop/releases/latest`,
      30 seconds after start, then hourly, with minisign-checked downloads (TL-NTF-004).
- Kept from Element on purpose, to revisit (TL-FND-010): the identity server `https://vector.im`, the Scalar
  integration manager (`scalar.vector.im`), Jitsi at `meet.element.io`, Element Call (the embedded package unless
  `Developer.elementCallUrl` is set), Element's help pages, `web_base_url` `app.element.io`, and the mobile guide's
  sign-in through `mobile.element.io`.
- Opened in the browser, never fetched by the app: `t.me` links (a bridged sticker's pack, `t.me/stickerszipbot`),
  `matrix.to` links (Telement routes them itself, TL-DAT-005), Telement's site and releases page.
- Removed: Element's update feed (`packages.element.io`), the "What's new" changelog fetched from
  `https://riot.im/github/repos/<repo>/compare/<old>...<new>`, rageshake upload (`rageshakes.element.io`), PostHog
  (`posthog.element.io`), Sentry, and Element's MapTiler key, so location maps render only where the homeserver's
  `.well-known` names a tile server (`m.tile_server`, else the unstable `org.matrix.msc3488.tile_server`; its
  `map_style_url` wins over the config's) or a deployment's own config sets `map_style_url`. See TL-DAT-019.
- Removed on 2026-12-17 (commit "Name no Element app but Element X: drop Element Classic's and Element Pro's store
  links, banners and app links"): the web app no longer serves `apple-app-site-association` or
  `.well-known/assetlinks.json`, which tied its domain to Element's mobile apps, and its web manifest no longer lists
  Element's apps (TL-FND-007). Desktop packs neither, nor a copy that an earlier web build left in its build folder
  (TL-NTF-008). A Telement mobile app that wants verified links or OAuth on `telement.hloth.dev` needs its own files
  there (TL-SEC-001).

**Data and interop:** A GIPHY search as sent:

```text
GET https://api.giphy.com/v1/gifs/search?api_key=<key>&q=cat&lang=en&limit=50&offset=0&rating=r&fields=id,title,alt_text,images.<renditions>
```

**Settings:** None. GIF search is always on where the build has a key (decided 2026-11-11).

**Desktop reference:**

- Code: [GiphyClient.ts](../apps/web/src/telement/gifs/GiphyClient.ts) (`API_URL`, `RATING`, `PAGE_SIZE`,
  `MAX_OFFSET`, `COOLDOWN_MS`, `CACHE_TTL_MS`),
  [parseGiphyResponse.ts](../apps/web/src/telement/gifs/parseGiphyResponse.ts) (`GIPHY_FIELDS`, the host check),
  [SdkConfig.ts](../apps/web/src/SdkConfig.ts),
  [config.json](../apps/desktop/telement/release/config.json),
  [forgejoUpdater.ts](../apps/desktop/src/telement/forgejoUpdater.ts),
  [telegramSession.ts](../apps/desktop/src/telement/telegramSession.ts).
- TELEMENT.md: [GIFs](../TELEMENT.md#gifs) ("Why GIPHY", "GIPHY's limits", "Requests to GIPHY"),
  [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) ("Still contacting Element by design"),
  [Branding](../TELEMENT.md#branding), [What makes it Telement](../TELEMENT.md#what-makes-it-telement),
  [Open questions](../TELEMENT.md#open-questions), decision log 2026-11-11, 2026-11-16.
- Unit tests: [GiphyClient.test.ts](../apps/web/src/telement/gifs/GiphyClient.test.ts),
  [parseGiphyResponse.test.ts](../apps/web/src/telement/gifs/parseGiphyResponse.test.ts),
  [variant.test.ts](../apps/desktop/src/telement/variant.test.ts),
  [elementApps.test.ts](../apps/web/src/telement/elementApps.test.ts) ("are named only as Element X, which Telement
  recommends, in the files the web app ships"), [webapp.test.ts](../apps/desktop/src/telement/webapp.test.ts) ("takes
  only the bundle that index.html loads of the bundles of earlier builds", which leaves out hidden files and an old
  `apple-app-site-association`).
- Playwright: [gifs.spec.ts](../apps/web/playwright/e2e/gifs/gifs.spec.ts) (GIPHY mocked), "says when GIPHY has had
  too many searches".

**Mobile notes:**

- Services a port adds that Desktop doesn't need:
    - A push gateway. A fork with its own app ID needs its own gateway holding its own FCM (Android) and APNs (iOS)
      credentials and pusher app IDs, such as element-hq/sygnal (AGPL-3.0). UnifiedPush is the other Android option.
      This is Telement's first server of its own besides Forgejo; decide where it runs and what it logs.
    - Map tiles: Element X ships a MapTiler key; use Telement's own or only the homeserver's tile server.
- Updates come from the app stores; only a sideloaded APK channel would reuse the Forgejo API and its minisign check.
- Element X has no widgets, so Scalar and Jitsi never come up; it embeds Element Call (Android loads it from its app
  assets).
- On both platforms, give the GIPHY client its own HTTP client with no cookie storage (OkHttp's default `CookieJar`
  stores none; `URLSessionConfiguration.ephemeral` with `httpCookieStorage = nil` on iOS) and no `Referer`.

**Priority:** P1

**Parity:** Desktop ✓ · Android ☐ · iOS ☐

### TL-DAT-019 Analytics, crash and bug-report data flows removed

**What:** Telement is a private Matrix client: it sends no analytics, crash reports or bug reports anywhere, not even
as an option. This entry lists, at the wire level, what Element sent that Telement deleted, so a port, especially one
forked from Element X, removes the same.

**Behavior:**

- PostHog analytics (TL-FND-015): event capture to the configured host (`posthog.element.io` in Element's config),
  super properties, the opt-in toast and settings, `DecryptionFailureTracker`'s decryption failure events, and the
  `metricsTrigger` fields on actions. The opt-in lived in account data `im.vector.analytics`
  (`{id, pseudonymousAnalyticsOptIn}`); Telement neither reads nor writes it and leaves an existing one in place.
- Sentry crash reporting (TL-FND-016): `sentry.ts`, the webpack source map plugin, Desktop's `@sentry/electron`.
- Rageshake bug reports (TL-FND-017): log capture into IndexedDB, uploads to `bug_report_endpoint_url` (Element's
  `https://rageshakes.element.io/api/submit`) carrying the user and device IDs, homeserver, crypto status, device keys,
  settings and logs; `/rageshake`; Jitsi's logs fed into reports; Desktop's main-process logs added to reports;
  `window.mxSendRageshake`. Automatic reports on decryption failures (`uisi_autorageshake_app`) were already gone
  from Element Web before Telement forked (upstream #32778); Telement only dropped the key from Desktop's config.
- Links to Element's issue tracker: Element linked its GitHub issues from the feedback dialog (the `feedback`
  config's `existing_issues_url` and `new_issue_url`) and, through `new_issue_url` alone, from the bug report dialog,
  the crash screen's bug report section and the room preview's error for a room that can't be opened. The dialogs
  and the crash screen's section went with rageshake on 2026-11-11. The room preview's "submit a bug report"
  link stayed by oversight until 2026-12-17, when it and the `feedback` key were removed (TL-DAT-014). Nothing in the
  app links to an issue tracker now; a link comes back only once TELEMENT.md names Telement's own.
- Element Call (TL-ROM-018): no `posthogUserId`, `posthogApiHost`, `posthogApiKey`, `sentryDsn`, `sentryEnvironment`
  or `rageshakeSubmitUrl` URL parameters, and no `posthog`, `sentry` or `rageshake` options for the embedded
  component. Element Call still asks for the widget capabilities
  `org.matrix.msc2762.send.event:org.matrix.rageshake_request` and
  `org.matrix.msc2762.receive.event:org.matrix.rageshake_request`; Telement refuses both without asking the user.
- Timing metrics in rooms: TL-DAT-015.
- The "What's new" changelog fetched from riot.im's GitHub proxy (TL-NTF-006).
- Kept on purpose: Desktop's own main-process log in its data folder (`main.log` and the one before it, 5 MB each),
  which the user attaches to an issue by hand and nothing uploads (TL-NTF-012); the opt-in client information in the
  user's own account data (TL-DAT-017).
- Rule (TL-FND-002): delete such code rather than hide it behind a setting or a missing config key.

**Data and interop:** Never written: account data `im.vector.analytics`. Never sent: rageshake form posts, PostHog event
requests, Sentry envelopes, Element Call's analytics parameters, timing events. Refused:
`org.matrix.rageshake_request` in both directions.

**Settings:** Removed: `analyticsOptIn`, `pseudonymousAnalyticsOptIn`, `UIFeature.feedback`,
`Performance.addSendMessageTimingMetadata`; config keys in TL-DAT-014, `feedback` among them.

**Desktop reference:**

- Code: deleted `apps/web/src/PosthogAnalytics.ts`, `PosthogTrackers.ts`, `DecryptionFailureTracker.ts`,
  `apps/web/src/rageshake/`, `apps/web/src/vector/rageshakesetup.ts`, `apps/web/src/sentry.ts`;
  [Call.ts](../apps/web/src/models/Call.ts) (no analytics parameters),
  [ElementWidgetDriver.ts](../apps/web/src/stores/widgets/ElementWidgetDriver.ts) (`BUG_REPORT_CAPABILITIES`),
  [AccountSettingsHandler.ts](../apps/web/src/settings/handlers/AccountSettingsHandler.ts) (no
  `im.vector.analytics`), [matrix-js-sdk.d.ts](../apps/web/src/@types/matrix-js-sdk.d.ts),
  [ErrorBoundary.tsx](../apps/web/src/components/views/elements/ErrorBoundary.tsx) (no bug report section),
  [RoomPreviewBar.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.tsx) (no issue link).
- TELEMENT.md: [Analytics and phoning home](../TELEMENT.md#analytics-and-phoning-home) ("Bug reports and feedback"
  and "Config keys" date the issue link's removal 2026-12-17; the decision log has no row for it),
  [Changing upstream code](../TELEMENT.md#changing-upstream-code) (rule 1), decision log 2026-11-11.
- Unit tests: [ElementWidgetDriver.test.ts](../apps/web/src/stores/widgets/ElementWidgetDriver.test.ts) ("refuses to
  exchange bug report requests without asking the user"), [Call.test.ts](../apps/web/src/models/Call.test.ts),
  [variant.test.ts](../apps/desktop/src/telement/variant.test.ts),
  [SdkConfig.test.ts](../apps/web/src/SdkConfig.test.ts) ("has no issue tracker, which would be Element's"),
  [RoomPreviewBar.test.tsx](../apps/web/src/components/views/rooms/RoomPreviewBar.test.tsx) ("names the error code of
  other errors without sending the user to Element's issue tracker").

**Mobile notes:**

- Element X Android keeps PostHog and Sentry keys and the bug report URL in `BuildTimeConfig.kt`. Element X iOS's fork
  guide doesn't cover its analytics or Sentry, so find them, and any bug reporting, in its sources. Remove the SDK
  dependencies, the analytics opt-in screen and its settings, any shake-to-report or "Report a problem" upload, and
  crash upload; don't just blank the keys.
- Check whether the base writes `im.vector.analytics` or another analytics account data event, and remove that too.
- Keep logs local, with a way for the user to export them by hand (TL-FND-017).
- Drop links to Element's issue tracker or support from error screens too; an error that can't be explained names the
  server's error code and links nowhere, as Desktop's room preview does.

**Priority:** P0 (nothing to build; an Element X fork ships all of this by default)

**Parity:** Desktop ✓ · Android ☐ · iOS ☐
