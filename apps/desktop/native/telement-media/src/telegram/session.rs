// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::File;
use std::future::Future;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use futures_util::StreamExt;
use futures_util::stream;
use tokio::task::JoinHandle;

use super::api::{ApiError, Document, Favorites, MAX_WHOLE_PREVIEW_BYTES, Preview, QrStep, SetDetail, SignedIn, TelegramApi};
use super::protocol::{Command, Event, FileInfo, SetInfo};

/// Where events go: stdout in the helper, a list in tests.
pub trait Events {
    fn emit(&self, event: Event);
}

/// How long logging out may take before the helper exits anyway.
const LOG_OUT_TIMEOUT: Duration = Duration::from_secs(10);
/// Progress is told at most this often while files download.
const PROGRESS_STEP_BYTES: u64 = 256 * 1024;
/// Files downloaded at once, to overlap their round trips: most are one or two requests each.
const DOWNLOADS_AT_ONCE: usize = 5;
/// Sticker sets whose contents are asked for at once while the library is listed.
const SETS_AT_ONCE: usize = 3;
/// Previews downloaded at once.
const PREVIEWS_AT_ONCE: usize = 4;
/// The longest wait Telegram may ask for that the import sits out by itself; a longer one ends the step with the
/// error, which tells the user how long.
const MAX_FLOOD_WAIT_SECONDS: u32 = 60;
/// How many times one call waits out a flood wait before giving up.
const FLOOD_RETRIES: u32 = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Source {
    Gif,
    Favorite,
    Set(i64),
}

#[derive(Default)]
struct State {
    signed_in: bool,
    gifs: Vec<Document>,
    favorites: Favorites,
    details: HashMap<i64, SetDetail>,
    sources: HashMap<i64, Source>,
}

impl State {
    fn document(&self, id: i64) -> Option<(Document, Source)> {
        let source = *self.sources.get(&id)?;
        let document = match source {
            Source::Gif => self.gifs.iter().find(|document| document.id == id),
            Source::Favorite => self.favorites.documents.iter().find(|document| document.id == id),
            Source::Set(set) => self.details.get(&set)?.documents.iter().find(|document| document.id == id),
        };
        document.cloned().map(|document| (document, source))
    }

    fn keep_gifs(&mut self, gifs: Vec<Document>) {
        for gif in &gifs {
            self.sources.insert(gif.id, Source::Gif);
        }
        self.gifs = gifs;
    }

    fn keep_favorites(&mut self, favorites: Favorites) {
        for document in &favorites.documents {
            self.sources.insert(document.id, Source::Favorite);
        }
        self.favorites = favorites;
    }

    /// Its stickers' favorites are then downloaded from the set, as they are the same documents.
    fn keep_set(&mut self, detail: SetDetail) {
        for document in &detail.documents {
            self.sources.insert(document.id, Source::Set(detail.summary.id));
        }
        self.details.insert(detail.summary.id, detail);
    }
}

/// The previews asked for and not downloaded yet, which one worker downloads beside whatever command runs.
#[derive(Default)]
struct Previews {
    queue: VecDeque<String>,
    asked: HashSet<String>,
}

/// One signed-in session's state machine: it runs one command at a time in the background, so that `cancel` and
/// `logout` can stop it, and downloads previews beside it, so that a list can show them while it fills.
pub struct Session<A: TelegramApi + 'static, E: Events + 'static> {
    api: Rc<A>,
    events: Rc<E>,
    dir: PathBuf,
    state: Rc<RefCell<State>>,
    task: Option<JoinHandle<()>>,
    previews: Rc<RefCell<Previews>>,
    preview_task: Option<JoinHandle<()>>,
    /// The files the command and the previews are writing, kept apart so that `cancel` deletes only the command's.
    partial: Rc<RefCell<HashSet<PathBuf>>>,
    preview_partial: Rc<RefCell<HashSet<PathBuf>>>,
}

impl<A: TelegramApi + 'static, E: Events + 'static> Session<A, E> {
    pub fn new(api: A, events: Rc<E>, dir: PathBuf) -> Self {
        Self {
            api: Rc::new(api),
            events,
            dir,
            state: Rc::default(),
            task: None,
            previews: Rc::default(),
            preview_task: None,
            partial: Rc::default(),
            preview_partial: Rc::default(),
        }
    }

    /// Waits for the command and the previews running in the background, if any.
    #[cfg(test)]
    pub async fn idle(&mut self) {
        if let Some(task) = self.task.take() {
            let _ = task.await;
        }
        if let Some(task) = self.preview_task.take() {
            let _ = task.await;
        }
    }

    fn busy(&self) -> bool {
        self.task.as_ref().is_some_and(|task| !task.is_finished())
    }

    fn stop(&mut self) {
        if let Some(task) = self.task.take() {
            task.abort();
        }
        remove_partial(&self.partial);
    }

    pub async fn handle(&mut self, command: Command) {
        match command {
            Command::Cancel => {
                self.stop();
                self.events.emit(Event::Cancelled);
            }
            Command::Start { .. } => self.events.emit(Event::failure("alreadyStarted")),
            Command::Thumbs { ids } => self.ask_previews(ids),
            _ if self.busy() => self.events.emit(Event::failure("busy")),
            command => self.spawn(command),
        }
    }

    /// Logs out, which the helper does whenever it stops: on `logout`, when stdin closes and on a signal.
    pub async fn log_out(&mut self) {
        self.stop();
        if let Some(task) = self.preview_task.take() {
            task.abort();
        }
        remove_partial(&self.preview_partial);
        if self.state.borrow().signed_in {
            let _ = tokio::time::timeout(LOG_OUT_TIMEOUT, self.api.log_out()).await;
            self.state.borrow_mut().signed_in = false;
        }
        self.events.emit(Event::LoggedOut);
    }

    fn spawn(&mut self, command: Command) {
        let api = Rc::clone(&self.api);
        let events = Rc::clone(&self.events);
        let state = Rc::clone(&self.state);
        let partial = Rc::clone(&self.partial);
        let dir = self.dir.clone();
        self.task = Some(tokio::task::spawn_local(async move {
            let run = Run { api: &*api, events: &*events, state: &state, partial: &partial, dir: &dir };
            run.command(command).await;
        }));
    }

    /// Queues previews and starts their worker unless it runs: previews never wait for, nor hold up, other commands.
    fn ask_previews(&mut self, ids: Vec<String>) {
        if !self.state.borrow().signed_in {
            self.events.emit(Event::error(&ApiError::Unauthorized));
            return;
        }
        {
            let mut previews = self.previews.borrow_mut();
            for id in ids {
                if previews.asked.insert(id.clone()) {
                    previews.queue.push_back(id);
                }
            }
        }
        if self.preview_task.as_ref().is_some_and(|task| !task.is_finished()) {
            return;
        }
        let api = Rc::clone(&self.api);
        let events = Rc::clone(&self.events);
        let state = Rc::clone(&self.state);
        let partial = Rc::clone(&self.preview_partial);
        let previews = Rc::clone(&self.previews);
        let dir = self.dir.clone();
        self.preview_task = Some(tokio::task::spawn_local(async move {
            let run = Run { api: &*api, events: &*events, state: &state, partial: &partial, dir: &dir };
            loop {
                let batch: Vec<String> = previews.borrow_mut().queue.drain(..).collect();
                if batch.is_empty() {
                    break;
                }
                stream::iter(batch).for_each_concurrent(PREVIEWS_AT_ONCE, |id| run.preview(id)).await;
            }
        }));
    }
}

struct Run<'a, A: TelegramApi, E: Events> {
    api: &'a A,
    events: &'a E,
    state: &'a RefCell<State>,
    partial: &'a RefCell<HashSet<PathBuf>>,
    dir: &'a Path,
}

/// Where a download is, shared by the files downloading at once.
struct Tally {
    done: Cell<usize>,
    total: usize,
    bytes: Cell<u64>,
    total_bytes: u64,
    told: Cell<u64>,
}

impl<A: TelegramApi, E: Events> Run<'_, A, E> {
    async fn command(&self, command: Command) {
        let result = match command {
            Command::Phone { phone } => self.send_code(&phone).await,
            Command::Code { code } => self.signed_in(self.api.sign_in(code.trim()).await),
            Command::Password { password } => self.api.check_password(&password).await.map(|phone| self.signed(phone)),
            Command::Qr => self.qr().await,
            Command::Library => self.library().await,
            Command::Download { ids } => self.download(&ids).await,
            Command::Thumbs { .. } | Command::Start { .. } | Command::Cancel | Command::Logout => Ok(()),
        };
        if let Err(error) = result {
            self.events.emit(Event::error(&error));
        }
    }

    /// Runs a call to Telegram, sitting out a flood wait of up to [`MAX_FLOOD_WAIT_SECONDS`] and trying again, as
    /// Telegram asks, a few times; a longer wait, or one more, is the call's error.
    async fn patiently<T, F: Future<Output = Result<T, ApiError>>>(&self, mut call: impl FnMut() -> F) -> Result<T, ApiError> {
        let mut waited = 0;
        loop {
            match call().await {
                Err(ApiError::FloodWait(seconds)) if seconds <= MAX_FLOOD_WAIT_SECONDS && waited < FLOOD_RETRIES => {
                    waited += 1;
                    self.events.emit(Event::Waiting { seconds });
                    tokio::time::sleep(Duration::from_secs(seconds.into())).await;
                }
                result => return result,
            }
        }
    }

    async fn send_code(&self, phone: &str) -> Result<(), ApiError> {
        let sent = self.api.send_code(phone.trim()).await?;
        self.events.emit(Event::CodeSent {
            via: sent.via.as_str(),
            length: sent.length,
            next_via: sent.next_via.map(|via| via.as_str()),
            timeout: sent.timeout,
        });
        Ok(())
    }

    fn signed_in(&self, result: Result<SignedIn, ApiError>) -> Result<(), ApiError> {
        match result? {
            SignedIn::Done { phone } => self.signed(phone),
            SignedIn::PasswordNeeded { hint } => self.events.emit(Event::PasswordNeeded { hint }),
        }
        Ok(())
    }

    fn signed(&self, phone: Option<String>) {
        self.state.borrow_mut().signed_in = true;
        self.events.emit(Event::SignedIn { phone });
    }

    async fn qr(&self) -> Result<(), ApiError> {
        loop {
            match self.api.qr_step().await {
                Ok(QrStep::Token { token, expires }) => {
                    let url = format!("tg://login?token={}", URL_SAFE_NO_PAD.encode(token));
                    self.events.emit(Event::Qr { url, expires });
                    let left = expires - unix_now();
                    self.api.qr_scanned(Duration::from_secs(left.clamp(1, 60) as u64)).await;
                }
                Ok(QrStep::Done { phone }) => {
                    self.signed(phone);
                    return Ok(());
                }
                Ok(QrStep::PasswordNeeded { hint }) => {
                    self.events.emit(Event::PasswordNeeded { hint });
                    return Ok(());
                }
                Err(ApiError::QrExpired) => continue,
                Err(error) => return Err(error),
            }
        }
    }

    fn require_signed_in(&self) -> Result<(), ApiError> {
        if self.state.borrow().signed_in { Ok(()) } else { Err(ApiError::Unauthorized) }
    }

    async fn library(&self) -> Result<(), ApiError> {
        self.require_signed_in()?;
        let gifs = self.patiently(|| self.api.saved_gifs()).await?;
        let sets = self.patiently(|| self.api.sticker_sets(false)).await?;
        let favorites = match self.patiently(|| self.api.favorite_stickers()).await {
            Ok(favorites) => favorites,
            Err(error @ ApiError::FloodWait(_)) => return Err(error),
            Err(_) => Favorites::default(),
        };
        // Custom emoji are listed for a later feature only, so the import goes on without them
        let emoji_sets = self.api.sticker_sets(true).await.unwrap_or_default();
        self.events.emit(Event::Library {
            gifs: gifs.iter().map(|gif| FileInfo::of(gif, Vec::new())).collect(),
            favorites: FileInfo::of_stickers(&favorites.documents, &favorites.emoji),
            sticker_sets: sets.iter().map(SetInfo::of).collect(),
            emoji_sets: emoji_sets.iter().map(SetInfo::of).collect(),
        });
        {
            let mut state = self.state.borrow_mut();
            state.keep_gifs(gifs);
            state.keep_favorites(favorites);
        }
        // The sets' contents come in as they arrive, a few asked for at once
        let mut details = stream::iter(&sets)
            .map(|set| self.patiently(move || self.api.sticker_set(set)))
            .buffer_unordered(SETS_AT_ONCE);
        while let Some(result) = details.next().await {
            match result {
                Ok(detail) => {
                    self.events.emit(Event::Set { set: SetInfo::with_stickers(&detail) });
                    self.state.borrow_mut().keep_set(detail);
                }
                Err(error @ ApiError::FloodWait(_)) => return Err(error),
                Err(_) => {}
            }
        }
        self.events.emit(Event::LibraryDone);
        Ok(())
    }

    /// Downloads a document's preview, its own file when it has none and is small, and tells its type, read from the
    /// file, as previews come without one.
    async fn preview(&self, id: String) {
        let Some((document, _)) = id.parse().ok().and_then(|id| self.state.borrow().document(id)) else { return };
        let path = self.dir.join(format!("thumb-{}", document.id));
        let quiet = |_: u64| {};
        let whole = || async { self.fetch(&document, None, &path, &quiet).await.map(|_| ()) };
        let got = match &document.preview {
            Some(Preview::Inline(bytes)) => std::fs::write(&path, bytes).map_err(ApiError::from),
            Some(Preview::Download(kind)) => match self.patiently(|| self.fetch(&document, Some(kind), &path, &quiet)).await {
                Ok(_) => Ok(()),
                Err(_) if document.size <= MAX_WHOLE_PREVIEW_BYTES => whole().await,
                Err(error) => Err(error),
            },
            None if document.size <= MAX_WHOLE_PREVIEW_BYTES => whole().await,
            None => return,
        };
        if got.is_ok() {
            let mimetype = sniff(&path);
            self.events.emit(Event::Thumb { id, path: path_string(&path), mimetype });
        }
    }

    async fn download(&self, ids: &[String]) -> Result<(), ApiError> {
        self.require_signed_in()?;
        let mut wanted = Vec::new();
        for id in ids {
            match id.parse().ok().and_then(|id| self.state.borrow().document(id)) {
                Some(found) => wanted.push(found),
                None => self.events.emit(Event::FileFailed { id: id.clone(), error: "unknown" }),
            }
        }
        let tally = Tally {
            done: Cell::new(0),
            total: wanted.len(),
            bytes: Cell::new(0),
            total_bytes: wanted.iter().map(|(document, _)| document.size).sum(),
            told: Cell::new(0),
        };
        self.tell(&tally);
        // Each data center's first file goes alone, as it may copy the session's authorization there; the rest go
        // several at once
        let mut seen = HashSet::new();
        let (first, rest): (Vec<_>, Vec<_>) = wanted.into_iter().partition(|(document, _)| seen.insert(document.dc_id));
        for (document, source) in first {
            self.download_one(document, source, &tally).await?;
        }
        let mut downloads = stream::iter(rest)
            .map(|(document, source)| self.download_one(document, source, &tally))
            .buffer_unordered(DOWNLOADS_AT_ONCE);
        while let Some(result) = downloads.next().await {
            result?;
        }
        self.tell(&tally);
        self.events.emit(Event::Downloaded);
        Ok(())
    }

    fn tell(&self, tally: &Tally) {
        tally.told.set(tally.bytes.get());
        self.events.emit(Event::Progress {
            done: tally.done.get(),
            total: tally.total,
            bytes: tally.bytes.get(),
            total_bytes: tally.total_bytes,
        });
    }

    /// Downloads one file, telling progress on the shared tally. Only a flood wait too long to sit out is an error of
    /// the whole download; any other failure is the file's.
    async fn download_one(&self, document: Document, source: Source, tally: &Tally) -> Result<(), ApiError> {
        let path = self.dir.join(format!("{}.{}", document.id, extension(&document.mimetype)));
        // How far the file got, so that a retry, which writes from the start again, doesn't count its bytes twice
        let counted = Cell::new(0u64);
        let progress = |written: u64| {
            let grown = written.saturating_sub(counted.get());
            counted.set(counted.get().max(written));
            tally.bytes.set(tally.bytes.get() + grown);
            if tally.bytes.get() - tally.told.get() >= PROGRESS_STEP_BYTES {
                self.tell(tally);
            }
        };
        let mut result = self.patiently(|| self.fetch(&document, None, &path, &progress)).await;
        if result == Err(ApiError::FileReferenceExpired) {
            result = match self.refreshed(document.id, source).await {
                Some(fresh) => self.patiently(|| self.fetch(&fresh, None, &path, &progress)).await,
                None => result,
            };
        }
        // A file counts in full once it is done or failed, so the bytes reach the total
        tally.bytes.set(tally.bytes.get() - counted.get() + document.size);
        tally.done.set(tally.done.get() + 1);
        match result {
            Ok(size) => self.events.emit(Event::File {
                id: document.id.to_string(),
                path: path_string(&path),
                mimetype: document.mimetype.clone(),
                size,
            }),
            Err(error @ ApiError::FloodWait(_)) => return Err(error),
            Err(error) => self.events.emit(Event::FileFailed { id: document.id.to_string(), error: error.code() }),
        }
        if tally.bytes.get() - tally.told.get() >= PROGRESS_STEP_BYTES || tally.done.get() < tally.total {
            self.tell(tally);
        }
        Ok(())
    }

    /// Lists a document's source again, for a fresh file reference after the old one expired.
    async fn refreshed(&self, id: i64, source: Source) -> Option<Document> {
        match source {
            Source::Gif => {
                let gifs = self.api.saved_gifs().await.ok()?;
                self.state.borrow_mut().keep_gifs(gifs);
            }
            Source::Favorite => {
                let favorites = self.api.favorite_stickers().await.ok()?;
                self.state.borrow_mut().keep_favorites(favorites);
            }
            Source::Set(set) => {
                let summary = self.state.borrow().details.get(&set).map(|detail| detail.summary.clone())?;
                let detail = self.api.sticker_set(&summary).await.ok()?;
                self.state.borrow_mut().keep_set(detail);
            }
        }
        self.state.borrow().document(id).map(|(document, _)| document)
    }

    /// Downloads to `path`, removing what was written when it fails, and returns the size written.
    async fn fetch(
        &self,
        document: &Document,
        thumb: Option<&str>,
        path: &Path,
        progress: &dyn Fn(u64),
    ) -> Result<u64, ApiError> {
        let mut file = File::create(path)?;
        self.partial.borrow_mut().insert(path.to_path_buf());
        let mut written = 0u64;
        progress(0);
        let result = self
            .api
            .download(document, thumb, &mut |chunk| {
                file.write_all(chunk)?;
                written += chunk.len() as u64;
                progress(written);
                Ok(())
            })
            .await;
        // Not synced to disk: Desktop reads the file right after, from the same machine's cache, and deletes it
        drop(file);
        self.partial.borrow_mut().remove(path);
        match result {
            Ok(()) => Ok(written),
            Err(error) => {
                let _ = std::fs::remove_file(path);
                Err(error)
            }
        }
    }
}

fn remove_partial(partial: &RefCell<HashSet<PathBuf>>) {
    for path in partial.borrow_mut().drain() {
        let _ = std::fs::remove_file(path);
    }
}

fn unix_now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_secs() as i64)
}

fn path_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn extension(mimetype: &str) -> &'static str {
    match mimetype {
        "video/mp4" => "mp4",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "video/webm" => "webm",
        "application/x-tgsticker" => "tgs",
        _ => "bin",
    }
}

/// Previews come without a type, so it is read from the file's first bytes.
fn sniff(path: &Path) -> &'static str {
    let mut head = [0u8; 12];
    let read = std::fs::File::open(path).and_then(|mut file| std::io::Read::read(&mut file, &mut head)).unwrap_or(0);
    let head = &head[..read];
    if head.starts_with(&[0xff, 0xd8, 0xff]) {
        "image/jpeg"
    } else if head.starts_with(b"\x89PNG") {
        "image/png"
    } else if head.starts_with(b"GIF8") {
        "image/gif"
    } else if head.len() >= 12 && &head[..4] == b"RIFF" && &head[8..12] == b"WEBP" {
        "image/webp"
    } else if head.len() >= 8 && &head[4..8] == b"ftyp" {
        "video/mp4"
    } else if head.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        "video/webm"
    } else if head.starts_with(&[0x1f, 0x8b]) {
        "application/x-tgsticker"
    } else {
        "application/octet-stream"
    }
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use super::super::api::{CodeVia, SentCode, SetSummary};
    use super::*;

    #[derive(Default)]
    struct Recorded(RefCell<Vec<Event>>);

    impl Events for Recorded {
        fn emit(&self, event: Event) {
            self.0.borrow_mut().push(event);
        }
    }

    impl Recorded {
        fn take(&self) -> Vec<Event> {
            std::mem::take(&mut self.0.borrow_mut())
        }
    }

    fn document(id: i64, mimetype: &str, size: u64) -> Document {
        Document {
            id,
            access_hash: id * 10,
            file_reference: vec![1],
            dc_id: 2,
            mimetype: mimetype.into(),
            size,
            width: Some(320),
            height: Some(240),
            duration: Some(1.5),
            alt: Some("👍".into()),
            preview: Some(Preview::Download("m".into())),
        }
    }

    fn summary(id: i64) -> SetSummary {
        SetSummary { id, access_hash: 7, title: format!("Set {id}"), short_name: format!("set{id}"), count: 2, masks: false }
    }

    #[derive(Default)]
    struct Fake {
        password: Option<&'static str>,
        qr: RefCell<Vec<Result<QrStep, ApiError>>>,
        expire_once: Cell<bool>,
        gifs_listed: Cell<u32>,
        logged_out: Cell<bool>,
        fail_flood: Cell<bool>,
        never_scanned: bool,
        /// More saved GIFs after the two every test has.
        extra_gifs: Vec<Document>,
        /// How many stickers the set has; two by default.
        set_size: usize,
        /// How long each download takes.
        latency: Duration,
        /// A document whose download never ends.
        stall: Option<i64>,
        /// Documents whose first download Telegram answers with a flood wait of no seconds.
        flood_once: RefCell<HashSet<i64>>,
        /// Documents whose first download Telegram cuts off after one chunk with a flood wait of no seconds.
        flood_mid_file: RefCell<HashSet<i64>>,
        /// Previews that fail to download.
        fail_previews: bool,
        fail_favorites: bool,
        favorites_listed: Cell<u32>,
        in_flight: Cell<usize>,
        most_in_flight: Cell<usize>,
    }

    impl TelegramApi for Fake {
        async fn send_code(&self, phone: &str) -> Result<SentCode, ApiError> {
            if phone != "+15550100" {
                return Err(ApiError::InvalidPhone);
            }
            Ok(SentCode { via: CodeVia::App, length: Some(5), next_via: Some(CodeVia::Sms), timeout: None })
        }

        async fn sign_in(&self, code: &str) -> Result<SignedIn, ApiError> {
            match (code, self.password) {
                ("12345", None) => Ok(SignedIn::Done { phone: Some("15550100".into()) }),
                ("12345", Some(_)) => Ok(SignedIn::PasswordNeeded { hint: Some("pet".into()) }),
                _ => Err(ApiError::CodeInvalid),
            }
        }

        async fn check_password(&self, password: &str) -> Result<Option<String>, ApiError> {
            if Some(password) == self.password { Ok(Some("15550100".into())) } else { Err(ApiError::PasswordInvalid) }
        }

        async fn qr_step(&self) -> Result<QrStep, ApiError> {
            self.qr.borrow_mut().remove(0)
        }

        async fn qr_scanned(&self, _timeout: Duration) {
            if self.never_scanned {
                std::future::pending::<()>().await;
            }
        }

        async fn saved_gifs(&self) -> Result<Vec<Document>, ApiError> {
            if self.fail_flood.get() {
                return Err(ApiError::FloodWait(3600));
            }
            self.gifs_listed.set(self.gifs_listed.get() + 1);
            let mut gifs = vec![document(1, "video/mp4", 300_000), document(2, "image/gif", 40)];
            gifs.extend(self.extra_gifs.iter().cloned());
            Ok(gifs)
        }

        async fn favorite_stickers(&self) -> Result<Favorites, ApiError> {
            if self.fail_favorites {
                return Err(ApiError::Other("FAVED".into()));
            }
            self.favorites_listed.set(self.favorites_listed.get() + 1);
            // One of the installed set and one of a set that isn't
            Ok(Favorites {
                documents: vec![document(501, "image/webp", 30), document(102, "video/webm", 20)],
                emoji: vec![(501, vec!["🐱".into(), "😺".into()])],
            })
        }

        async fn sticker_sets(&self, emoji: bool) -> Result<Vec<SetSummary>, ApiError> {
            if emoji { Err(ApiError::Other("EMOJI".into())) } else { Ok(vec![summary(100)]) }
        }

        async fn sticker_set(&self, set: &SetSummary) -> Result<SetDetail, ApiError> {
            let size = if self.set_size == 0 { 2 } else { self.set_size };
            Ok(SetDetail {
                summary: set.clone(),
                documents: (0..size as i64).map(|n| document(101 + n, "video/webm", 20)).collect(),
                emoji: vec![(101, vec!["😀".into(), "😃".into()])],
            })
        }

        async fn download(
            &self,
            document: &Document,
            thumb: Option<&str>,
            write: &mut dyn FnMut(&[u8]) -> std::io::Result<()>,
        ) -> Result<(), ApiError> {
            if [1, 501].contains(&document.id) && self.expire_once.replace(false) {
                return Err(ApiError::FileReferenceExpired);
            }
            if self.flood_once.borrow_mut().remove(&document.id) {
                return Err(ApiError::FloodWait(0));
            }
            if thumb.is_some() {
                if self.fail_previews {
                    return Err(ApiError::Network);
                }
                write(&[0xff, 0xd8, 0xff, 0xe0]).unwrap();
                return Ok(());
            }
            if Some(document.id) == self.stall {
                std::future::pending::<()>().await;
            }
            self.in_flight.set(self.in_flight.get() + 1);
            self.most_in_flight.set(self.most_in_flight.get().max(self.in_flight.get()));
            tokio::time::sleep(self.latency).await;
            self.in_flight.set(self.in_flight.get() - 1);
            // The file's own first bytes, so that a whole file taken as a preview tells its type
            let size = document.size as usize;
            let mut data = vec![0u8; size];
            if document.mimetype == "video/mp4" && size >= 8 {
                data[4..8].copy_from_slice(b"ftyp");
            } else if document.mimetype == "video/webm" && size >= 4 {
                data[..4].copy_from_slice(&[0x1a, 0x45, 0xdf, 0xa3]);
            }
            let flood_mid_file = self.flood_mid_file.borrow_mut().remove(&document.id);
            for chunk in data.chunks(100_000) {
                write(chunk).unwrap();
                if flood_mid_file {
                    return Err(ApiError::FloodWait(0));
                }
            }
            Ok(())
        }

        async fn log_out(&self) -> Result<(), ApiError> {
            self.logged_out.set(true);
            Ok(())
        }
    }

    struct Harness {
        session: Session<Fake, Recorded>,
        events: Rc<Recorded>,
        _dir: TempDir,
    }

    struct TempDir(PathBuf);

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn harness(fake: Fake) -> Harness {
        static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("telement-telegram-test-{}-{n}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let events = Rc::new(Recorded::default());
        Harness { session: Session::new(fake, Rc::clone(&events), dir.clone()), events, _dir: TempDir(dir) }
    }

    impl Harness {
        async fn run(&mut self, command: Command) -> Vec<Event> {
            self.session.handle(command).await;
            self.session.idle().await;
            self.events.take()
        }

        async fn sign_in(&mut self) {
            self.run(Command::Phone { phone: "+15550100".into() }).await;
            assert_eq!(self.run(Command::Code { code: "12345".into() }).await, vec![signed()]);
        }
    }

    fn signed() -> Event {
        Event::SignedIn { phone: Some("15550100".into()) }
    }

    fn local(test: impl std::future::Future<Output = ()>) {
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        tokio::task::LocalSet::new().block_on(&runtime, test);
    }

    #[test]
    fn signs_in_with_a_code_and_tells_how_it_was_sent() {
        local(async {
            let mut h = harness(Fake::default());
            assert_eq!(
                h.run(Command::Phone { phone: "+1 555".into() }).await,
                vec![Event::Error { code: "invalidPhone", seconds: None, detail: None }]
            );
            assert_eq!(
                h.run(Command::Phone { phone: " +15550100 ".into() }).await,
                vec![Event::CodeSent { via: "app", length: Some(5), next_via: Some("sms"), timeout: None }]
            );
            assert_eq!(
                h.run(Command::Code { code: "11111".into() }).await,
                vec![Event::Error { code: "codeInvalid", seconds: None, detail: None }]
            );
            assert_eq!(h.run(Command::Code { code: "12345".into() }).await, vec![signed()]);
        });
    }

    #[test]
    fn asks_for_the_password_when_the_account_has_one() {
        local(async {
            let mut h = harness(Fake { password: Some("hunter2"), ..Fake::default() });
            h.run(Command::Phone { phone: "+15550100".into() }).await;
            assert_eq!(
                h.run(Command::Code { code: "12345".into() }).await,
                vec![Event::PasswordNeeded { hint: Some("pet".into()) }]
            );
            assert_eq!(
                h.run(Command::Password { password: "nope".into() }).await,
                vec![Event::Error { code: "passwordInvalid", seconds: None, detail: None }]
            );
            assert_eq!(h.run(Command::Password { password: "hunter2".into() }).await, vec![signed()]);
        });
    }

    #[test]
    fn shows_a_new_qr_code_until_it_is_scanned() {
        local(async {
            let fake = Fake::default();
            *fake.qr.borrow_mut() = vec![
                Ok(QrStep::Token { token: vec![0xfb, 0xff], expires: unix_now() + 30 }),
                Err(ApiError::QrExpired),
                Ok(QrStep::Token { token: vec![1, 2, 3], expires: unix_now() + 30 }),
                Ok(QrStep::Done { phone: None }),
            ];
            let mut h = harness(fake);
            let events = h.run(Command::Qr).await;
            assert_eq!(events.len(), 3);
            assert!(matches!(&events[0], Event::Qr { url, .. } if url == "tg://login?token=-_8"));
            assert!(matches!(&events[1], Event::Qr { url, .. } if url == "tg://login?token=AQID"));
            assert_eq!(events[2], Event::SignedIn { phone: None });
        });
    }

    #[test]
    fn lists_the_library_only_once_signed_in() {
        local(async {
            let mut h = harness(Fake::default());
            assert_eq!(
                h.run(Command::Library).await,
                vec![Event::Error { code: "notSignedIn", seconds: None, detail: None }]
            );
            h.sign_in().await;
            let events = h.run(Command::Library).await;
            let Event::Library { gifs, favorites, sticker_sets, emoji_sets } = &events[0] else { panic!("{events:?}") };
            assert_eq!(gifs.iter().map(|gif| gif.id.as_str()).collect::<Vec<_>>(), ["1", "2"]);
            assert_eq!(favorites.iter().map(|favorite| favorite.id.as_str()).collect::<Vec<_>>(), ["501", "102"]);
            assert_eq!(favorites[0].emoji, ["🐱", "😺"]);
            assert_eq!(favorites[1].emoji, ["👍"], "falls back to the document's own emoji");
            assert_eq!(sticker_sets[0].id, "100");
            assert!(emoji_sets.is_empty());
            let Event::Set { set } = &events[1] else { panic!("{events:?}") };
            assert_eq!(set.kind, Some("video"));
            assert_eq!(set.cover.as_deref(), Some("101"));
            let stickers = set.stickers.as_ref().unwrap();
            assert_eq!(stickers[0].emoji, ["😀", "😃"]);
            assert_eq!(stickers[1].emoji, ["👍"], "falls back to the document's own emoji");
            assert_eq!(events[2], Event::LibraryDone);
        });
    }

    #[test]
    fn downloads_files_with_progress_and_retries_an_expired_reference() {
        local(async {
            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.run(Command::Library).await;
            h.session.api.expire_once.set(true);
            let events =
                h.run(Command::Download { ids: vec!["1".into(), "101".into(), "999".into()] }).await;
            assert_eq!(events[0], Event::FileFailed { id: "999".into(), error: "unknown" });
            let files: Vec<_> = events
                .iter()
                .filter_map(|event| match event {
                    Event::File { id, path, size, .. } => Some((id.clone(), path.clone(), *size)),
                    _ => None,
                })
                .collect();
            assert_eq!(files.len(), 2);
            assert_eq!(files[0].0, "1");
            assert!(files[0].1.ends_with("1.mp4"));
            assert_eq!(std::fs::metadata(&files[0].1).unwrap().len(), 300_000);
            assert!(files[1].1.ends_with("101.webm"));
            assert_eq!(h.session.api.gifs_listed.get(), 2, "the GIFs were listed again for a fresh reference");
            assert!(events.contains(&Event::Progress { done: 0, total: 2, bytes: 0, total_bytes: 300_020 }));
            assert!(events.iter().any(|event| matches!(event, Event::Progress { done: 0, bytes, .. } if *bytes >= 256 * 1024)));
            assert_eq!(events[events.len() - 2], Event::Progress { done: 2, total: 2, bytes: 300_020, total_bytes: 300_020 });
            assert_eq!(events[events.len() - 1], Event::Downloaded);
        });
    }

    #[test]
    fn downloads_a_favorite_of_no_installed_set_and_retries_its_expired_reference() {
        local(async {
            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.run(Command::Library).await;
            h.session.api.expire_once.set(true);
            let events = h.run(Command::Download { ids: vec!["501".into(), "102".into()] }).await;
            let files: Vec<_> = events
                .iter()
                .filter_map(|event| match event {
                    Event::File { id, mimetype, .. } => Some((id.as_str(), mimetype.as_str())),
                    _ => None,
                })
                .collect();
            assert_eq!(files, [("501", "image/webp"), ("102", "video/webm")]);
            assert_eq!(h.session.api.favorites_listed.get(), 2, "listed again for a fresh reference");
        });
    }

    #[test]
    fn lists_the_rest_when_the_favorites_fail() {
        local(async {
            let mut h = harness(Fake { fail_favorites: true, ..Fake::default() });
            h.sign_in().await;
            let events = h.run(Command::Library).await;
            let Event::Library { gifs, favorites, .. } = &events[0] else { panic!("{events:?}") };
            assert_eq!(gifs.len(), 2);
            assert!(favorites.is_empty());
            assert_eq!(events.last(), Some(&Event::LibraryDone));
        });
    }

    #[test]
    fn downloads_previews_and_tells_their_type() {
        local(async {
            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.run(Command::Library).await;
            let events = h.run(Command::Thumbs { ids: vec!["101".into(), "nope".into()] }).await;
            assert_eq!(events.len(), 1);
            assert!(matches!(&events[0], Event::Thumb { id, mimetype: "image/jpeg", .. } if id == "101"));
        });
    }

    #[test]
    fn stops_on_a_flood_wait_too_long_to_sit_out_with_its_seconds() {
        local(async {
            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.session.api.fail_flood.set(true);
            assert_eq!(
                h.run(Command::Library).await,
                vec![Event::Error { code: "floodWait", seconds: Some(3600), detail: None }]
            );
        });
    }

    #[test]
    fn sits_out_a_short_flood_wait_and_goes_on() {
        local(async {
            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.run(Command::Library).await;
            h.session.api.flood_once.borrow_mut().insert(102);
            let events = h.run(Command::Download { ids: vec!["101".into(), "102".into()] }).await;
            assert!(events.contains(&Event::Waiting { seconds: 0 }));
            let files = events.iter().filter(|event| matches!(event, Event::File { .. })).count();
            assert_eq!(files, 2);
            assert_eq!(events.last(), Some(&Event::Downloaded));
        });
    }

    #[test]
    fn counts_a_file_retried_after_a_flood_wait_once() {
        local(async {
            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.run(Command::Library).await;
            h.session.api.flood_mid_file.borrow_mut().insert(1);
            let events = h.run(Command::Download { ids: vec!["1".into()] }).await;
            assert!(events.contains(&Event::Waiting { seconds: 0 }));
            let overshot = events
                .iter()
                .any(|event| matches!(event, Event::Progress { bytes, total_bytes, .. } if bytes > total_bytes));
            assert!(!overshot, "{events:?}");
            assert_eq!(
                events[events.len() - 2],
                Event::Progress { done: 1, total: 1, bytes: 300_000, total_bytes: 300_000 }
            );
        });
    }

    #[test]
    fn downloads_several_files_at_once() {
        local(async {
            let latency = Duration::from_millis(20);
            let mut h = harness(Fake { set_size: 40, latency, ..Fake::default() });
            h.sign_in().await;
            h.run(Command::Library).await;
            let ids: Vec<String> = (0..40).map(|n| (101 + n).to_string()).collect();
            let events = h.run(Command::Download { ids }).await;
            let files = events.iter().filter(|event| matches!(event, Event::File { .. })).count();
            assert_eq!(files, 40);
            assert_eq!(h.session.api.most_in_flight.get(), DOWNLOADS_AT_ONCE);
            assert_eq!(
                events[events.len() - 2],
                Event::Progress { done: 40, total: 40, bytes: 800, total_bytes: 800 }
            );
        });
    }

    #[test]
    fn downloads_previews_beside_a_running_command() {
        local(async {
            let mut h = harness(Fake { stall: Some(1), ..Fake::default() });
            h.sign_in().await;
            h.run(Command::Library).await;
            h.session.handle(Command::Download { ids: vec!["1".into()] }).await;
            h.session.handle(Command::Thumbs { ids: vec!["101".into()] }).await;
            if let Some(task) = h.session.preview_task.take() {
                let _ = task.await;
            }
            let events = h.events.take();
            assert!(!events.contains(&Event::failure("busy")), "{events:?}");
            assert!(events.iter().any(|event| matches!(event, Event::Thumb { id, .. } if id == "101")));
            h.session.handle(Command::Cancel).await;
            assert_eq!(h.events.take().last(), Some(&Event::Cancelled));
        });
    }

    #[test]
    fn keeps_the_previews_files_when_the_command_is_cancelled() {
        local(async {
            let bare = Document { preview: None, ..document(4, "video/mp4", 5_000) };
            let latency = Duration::from_millis(20);
            let mut h = harness(Fake { extra_gifs: vec![bare], stall: Some(1), latency, ..Fake::default() });
            h.sign_in().await;
            h.run(Command::Library).await;
            h.session.handle(Command::Download { ids: vec!["1".into()] }).await;
            h.session.handle(Command::Thumbs { ids: vec!["4".into()] }).await;
            tokio::task::yield_now().await;
            h.session.handle(Command::Cancel).await;
            if let Some(task) = h.session.preview_task.take() {
                let _ = task.await;
            }
            let events = h.events.take();
            let thumb = events.iter().find_map(|event| match event {
                Event::Thumb { id, path, mimetype } if id == "4" => Some((path.clone(), *mimetype)),
                _ => None,
            });
            let (path, mimetype) = thumb.expect("the preview was told");
            assert!(Path::new(&path).exists(), "{events:?}");
            assert_eq!(mimetype, "video/mp4");
        });
    }

    #[test]
    fn shows_an_inline_preview_or_a_small_file_without_one() {
        local(async {
            let inline = Document { preview: Some(Preview::Inline(vec![0xff, 0xd8, 0xff, 0xdb])), ..document(3, "video/mp4", 5_000) };
            let bare = Document { preview: None, ..document(4, "video/mp4", 5_000) };
            let large = Document { preview: None, ..document(5, "video/mp4", MAX_WHOLE_PREVIEW_BYTES + 1) };
            let mut h = harness(Fake { extra_gifs: vec![inline, bare, large], ..Fake::default() });
            h.sign_in().await;
            let events = h.run(Command::Library).await;
            let Event::Library { gifs, .. } = &events[0] else { panic!("{events:?}") };
            assert_eq!(gifs.iter().map(|gif| gif.has_thumb).collect::<Vec<_>>(), [true, true, true, true, false]);
            let events = h.run(Command::Thumbs { ids: vec!["3".into(), "4".into(), "5".into()] }).await;
            let mut thumbs: Vec<_> = events
                .iter()
                .filter_map(|event| match event {
                    Event::Thumb { id, mimetype, .. } => Some((id.as_str(), *mimetype)),
                    _ => None,
                })
                .collect();
            thumbs.sort();
            assert_eq!(thumbs, [("3", "image/jpeg"), ("4", "video/mp4")]);
        });
    }

    #[test]
    fn takes_a_small_file_when_its_preview_fails() {
        local(async {
            let mut h = harness(Fake { fail_previews: true, ..Fake::default() });
            h.sign_in().await;
            h.run(Command::Library).await;
            let events = h.run(Command::Thumbs { ids: vec!["101".into()] }).await;
            assert!(matches!(&events[..], [Event::Thumb { id, mimetype: "video/webm", .. }] if id == "101"), "{events:?}");
        });
    }

    #[test]
    fn logs_out_only_a_signed_in_account() {
        local(async {
            let mut h = harness(Fake::default());
            h.session.log_out().await;
            assert!(!h.session.api.logged_out.get());
            assert_eq!(h.events.take(), vec![Event::LoggedOut]);

            let mut h = harness(Fake::default());
            h.sign_in().await;
            h.session.log_out().await;
            assert!(h.session.api.logged_out.get());
        });
    }

    #[test]
    fn refuses_a_second_command_while_one_runs_and_cancels_it() {
        local(async {
            let fake = Fake { never_scanned: true, ..Fake::default() };
            *fake.qr.borrow_mut() = vec![Ok(QrStep::Token { token: vec![1], expires: unix_now() + 30 })];
            let mut h = harness(fake);
            h.session.handle(Command::Qr).await;
            tokio::task::yield_now().await;
            h.session.handle(Command::Library).await;
            h.session.handle(Command::Cancel).await;
            let events = h.events.take();
            assert!(events.contains(&Event::Error { code: "busy", seconds: None, detail: None }));
            assert_eq!(events.last(), Some(&Event::Cancelled));
        });
    }
}
