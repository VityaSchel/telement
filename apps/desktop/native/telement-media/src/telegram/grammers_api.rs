// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

//! The Telegram calls of the import, made with grammers on a session kept in memory only.

use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use grammers_client::client::PasswordToken;
use grammers_client::media::Downloadable;
use grammers_client::sender::{ConnectionParams, SenderPool, SenderPoolHandle};
use grammers_client::session::Session as _;
use grammers_client::session::storages::MemorySession;
use grammers_client::session::updates::UpdatesLike;
use grammers_client::{Client, InvocationError, SignInError, tl};
use tokio::sync::Notify;

use super::api::{
    ApiError, CodeVia, Document, Favorites, Preview, QrStep, SentCode, SetDetail, SetSummary, SignedIn, TelegramApi,
};
use super::stripped::stripped_to_jpeg;

/// Telegram answers a request in the wrong data center with this code and the right one's number.
const MIGRATE: i32 = 303;

pub struct GrammersApi {
    client: Client,
    session: Arc<MemorySession>,
    pool: SenderPoolHandle,
    api_id: i32,
    api_hash: String,
    login: RefCell<Option<(String, String)>>,
    password: RefCell<Option<PasswordToken>>,
    scanned: Rc<Notify>,
}

impl GrammersApi {
    /// Connects lazily: nothing goes to Telegram until the first call.
    pub fn new(api_id: i32, api_hash: String, app_version: String, lang_code: String) -> Self {
        let session = Arc::new(MemorySession::default());
        let mut params = ConnectionParams {
            device_model: "Telement Desktop".into(),
            ..ConnectionParams::default()
        };
        if !app_version.is_empty() {
            params.app_version = app_version;
        }
        if !lang_code.is_empty() {
            params.lang_code = lang_code;
        }
        let SenderPool { runner, handle, mut updates } =
            SenderPool::with_configuration(Arc::clone(&session), api_id, params);
        tokio::task::spawn_local(runner.run());
        let scanned = Rc::new(Notify::new());
        let notify = Rc::clone(&scanned);
        // Only the QR sign-in listens to updates: Telegram says there that the code was scanned
        tokio::task::spawn_local(async move {
            while let Some(update) = updates.recv().await {
                if is_login_token(&update) {
                    notify.notify_one();
                }
            }
        });
        let pool = handle.thin.clone();
        Self {
            client: Client::new(handle),
            session,
            pool,
            api_id,
            api_hash,
            login: RefCell::new(None),
            password: RefCell::new(None),
            scanned,
        }
    }

    /// Makes `dc_id` the home data center, as Telegram asks for when the account lives in another one.
    async fn move_home(&self, dc_id: i32) -> Result<(), ApiError> {
        let old = self.session.home_dc_id().map_err(|_| ApiError::Other("SESSION".into()))?;
        self.session.set_home_dc_id(dc_id).await.map_err(|_| ApiError::Other("SESSION".into()))?;
        if old != dc_id {
            self.pool.disconnect_from_dc(old);
        }
        Ok(())
    }

    async fn password_needed(&self) -> Result<Option<String>, ApiError> {
        let tl::enums::account::Password::Password(password) =
            self.client.invoke(&tl::functions::account::GetPassword {}).await.map_err(map_error)?;
        let hint = password.hint.clone().filter(|hint| !hint.is_empty());
        *self.password.borrow_mut() = Some(PasswordToken::new(password));
        Ok(hint)
    }

    fn input_set(set: &SetSummary) -> tl::enums::InputStickerSet {
        tl::types::InputStickerSetId { id: set.id, access_hash: set.access_hash }.into()
    }
}

impl TelegramApi for GrammersApi {
    async fn send_code(&self, phone: &str) -> Result<SentCode, ApiError> {
        let request = tl::functions::auth::SendCode {
            phone_number: phone.to_owned(),
            api_id: self.api_id,
            api_hash: self.api_hash.clone(),
            settings: tl::types::CodeSettings {
                allow_flashcall: false,
                current_number: false,
                allow_app_hash: false,
                allow_missed_call: false,
                allow_firebase: false,
                logout_tokens: None,
                token: None,
                app_sandbox: None,
                unknown_number: false,
            }
            .into(),
        };
        let sent = match self.client.invoke(&request).await {
            Err(InvocationError::Rpc(error)) if error.code == MIGRATE => {
                self.move_home(error.value.unwrap_or_default() as i32).await?;
                self.client.invoke(&request).await
            }
            other => other,
        }
        .map_err(map_error)?;
        let tl::enums::auth::SentCode::Code(sent) = sent else {
            return Err(ApiError::Other("SENT_CODE_UNEXPECTED".into()));
        };
        let (via, length) = code_via(&sent.r#type);
        *self.login.borrow_mut() = Some((phone.to_owned(), sent.phone_code_hash));
        Ok(SentCode {
            via,
            length,
            next_via: sent.next_type.as_ref().map(next_via),
            timeout: sent.timeout,
        })
    }

    async fn sign_in(&self, code: &str) -> Result<SignedIn, ApiError> {
        let Some((phone_number, phone_code_hash)) = self.login.borrow().clone() else {
            return Err(ApiError::CodeExpired);
        };
        let request = tl::functions::auth::SignIn {
            phone_number,
            phone_code_hash,
            phone_code: Some(code.to_owned()),
            email_verification: None,
        };
        match self.client.invoke(&request).await {
            Ok(tl::enums::auth::Authorization::Authorization(authorization)) => {
                self.login.borrow_mut().take();
                Ok(SignedIn::Done { phone: phone_of(&authorization.user) })
            }
            Ok(tl::enums::auth::Authorization::SignUpRequired(_)) => Err(ApiError::SignUpRequired),
            Err(error) if error.is("SESSION_PASSWORD_NEEDED") => {
                self.login.borrow_mut().take();
                Ok(SignedIn::PasswordNeeded { hint: self.password_needed().await? })
            }
            Err(error) => Err(map_error(error)),
        }
    }

    async fn check_password(&self, password: &str) -> Result<Option<String>, ApiError> {
        let Some(token) = self.password.borrow_mut().take() else {
            return Err(ApiError::Unauthorized);
        };
        match self.client.check_password(token, password.as_bytes()).await {
            Ok(user) => Ok(user.phone().map(str::to_owned)),
            Err(SignInError::InvalidPassword(token)) => {
                *self.password.borrow_mut() = Some(token);
                Err(ApiError::PasswordInvalid)
            }
            Err(SignInError::Other(error)) => Err(map_error(error)),
            Err(_) => Err(ApiError::Other("SIGN_IN".into())),
        }
    }

    async fn qr_step(&self) -> Result<QrStep, ApiError> {
        let request = tl::functions::auth::ExportLoginToken {
            api_id: self.api_id,
            api_hash: self.api_hash.clone(),
            except_ids: Vec::new(),
        };
        let mut answer = self.client.invoke(&request).await;
        loop {
            match answer {
                Ok(tl::enums::auth::LoginToken::Token(token)) => {
                    return Ok(QrStep::Token { token: token.token, expires: token.expires.into() });
                }
                Ok(tl::enums::auth::LoginToken::MigrateTo(to)) => {
                    let imported = self
                        .client
                        .invoke_in_dc(to.dc_id, &tl::functions::auth::ImportLoginToken { token: to.token })
                        .await;
                    if imported.is_ok() || imported.as_ref().is_err_and(|e| e.is("SESSION_PASSWORD_NEEDED")) {
                        self.move_home(to.dc_id).await?;
                    }
                    answer = imported;
                }
                Ok(tl::enums::auth::LoginToken::Success(success)) => {
                    let phone = match &success.authorization {
                        tl::enums::auth::Authorization::Authorization(authorization) => phone_of(&authorization.user),
                        tl::enums::auth::Authorization::SignUpRequired(_) => None,
                    };
                    return Ok(QrStep::Done { phone });
                }
                Err(error) if error.is("SESSION_PASSWORD_NEEDED") => {
                    return Ok(QrStep::PasswordNeeded { hint: self.password_needed().await? });
                }
                Err(error) => return Err(map_error(error)),
            }
        }
    }

    async fn qr_scanned(&self, timeout: Duration) {
        let _ = tokio::time::timeout(timeout, self.scanned.notified()).await;
    }

    async fn saved_gifs(&self) -> Result<Vec<Document>, ApiError> {
        let gifs = self.client.invoke(&tl::functions::messages::GetSavedGifs { hash: 0 }).await.map_err(map_error)?;
        Ok(match gifs {
            tl::enums::messages::SavedGifs::Gifs(gifs) => gifs.gifs.into_iter().filter_map(document).collect(),
            tl::enums::messages::SavedGifs::NotModified => Vec::new(),
        })
    }

    async fn favorite_stickers(&self) -> Result<Favorites, ApiError> {
        let request = tl::functions::messages::GetFavedStickers { hash: 0 };
        Ok(match self.client.invoke(&request).await.map_err(map_error)? {
            tl::enums::messages::FavedStickers::Stickers(favorites) => Favorites {
                documents: favorites.stickers.into_iter().filter_map(document).collect(),
                emoji: emoji_by_document(favorites.packs),
            },
            tl::enums::messages::FavedStickers::NotModified => Favorites::default(),
        })
    }

    async fn sticker_sets(&self, emoji: bool) -> Result<Vec<SetSummary>, ApiError> {
        let sets = if emoji {
            self.client.invoke(&tl::functions::messages::GetEmojiStickers { hash: 0 }).await
        } else {
            self.client.invoke(&tl::functions::messages::GetAllStickers { hash: 0 }).await
        }
        .map_err(map_error)?;
        Ok(match sets {
            tl::enums::messages::AllStickers::Stickers(all) => all.sets.into_iter().map(set_summary).collect(),
            tl::enums::messages::AllStickers::NotModified => Vec::new(),
        })
    }

    async fn sticker_set(&self, set: &SetSummary) -> Result<SetDetail, ApiError> {
        let request = tl::functions::messages::GetStickerSet { stickerset: Self::input_set(set), hash: 0 };
        let tl::enums::messages::StickerSet::Set(full) = self.client.invoke(&request).await.map_err(map_error)?
        else {
            return Err(ApiError::Other("STICKER_SET_NOT_MODIFIED".into()));
        };
        Ok(SetDetail {
            summary: set_summary(full.set),
            documents: full.documents.into_iter().filter_map(document).collect(),
            emoji: emoji_by_document(full.packs),
        })
    }

    async fn download(
        &self,
        document: &Document,
        thumb: Option<&str>,
        write: &mut dyn FnMut(&[u8]) -> std::io::Result<()>,
    ) -> Result<(), ApiError> {
        let location = Location {
            location: tl::types::InputDocumentFileLocation {
                id: document.id,
                access_hash: document.access_hash,
                file_reference: document.file_reference.clone(),
                thumb_size: thumb.unwrap_or_default().to_owned(),
            }
            .into(),
            dc_id: document.dc_id,
            size: thumb.is_none().then_some(document.size as usize),
        };
        let mut download = self.client.iter_download(&location);
        while let Some(chunk) = download.next().await.map_err(map_error)? {
            write(&chunk).map_err(|e| ApiError::Other(e.kind().to_string()))?;
        }
        Ok(())
    }

    async fn log_out(&self) -> Result<(), ApiError> {
        self.client.invoke(&tl::functions::auth::LogOut {}).await.map(|_| ()).map_err(map_error)
    }
}

struct Location {
    location: tl::enums::InputFileLocation,
    dc_id: i32,
    size: Option<usize>,
}

impl Downloadable for Location {
    fn to_raw_input_location(&self) -> Option<tl::enums::InputFileLocation> {
        Some(self.location.clone())
    }

    fn size(&self) -> Option<usize> {
        self.size
    }

    fn dc_id(&self) -> Option<i32> {
        Some(self.dc_id)
    }
}

fn map_error(error: InvocationError) -> ApiError {
    match error {
        InvocationError::Rpc(rpc) => ApiError::from_rpc(&rpc.name, rpc.value),
        InvocationError::Io(_) | InvocationError::Transport(_) | InvocationError::Dropped(_) => ApiError::Network,
        InvocationError::Authentication(_) => ApiError::Network,
        _ => ApiError::Other("INVOCATION".into()),
    }
}

fn is_login_token(update: &UpdatesLike) -> bool {
    let is_token = |update: &tl::enums::Update| matches!(update, tl::enums::Update::LoginToken);
    match update {
        UpdatesLike::Updates(tl::enums::Updates::UpdateShort(short)) => is_token(&short.update),
        UpdatesLike::Updates(tl::enums::Updates::Updates(all)) => all.updates.iter().any(is_token),
        UpdatesLike::Updates(tl::enums::Updates::Combined(all)) => all.updates.iter().any(is_token),
        _ => false,
    }
}

fn phone_of(user: &tl::enums::User) -> Option<String> {
    match user {
        tl::enums::User::User(user) => user.phone.clone().filter(|phone| !phone.is_empty()),
        tl::enums::User::Empty(_) => None,
    }
}

fn code_via(kind: &tl::enums::auth::SentCodeType) -> (CodeVia, Option<i32>) {
    use tl::enums::auth::SentCodeType as T;
    match kind {
        T::App(code) => (CodeVia::App, Some(code.length)),
        T::Sms(code) => (CodeVia::Sms, Some(code.length)),
        T::Call(code) => (CodeVia::Call, Some(code.length)),
        T::FlashCall(_) => (CodeVia::FlashCall, None),
        T::MissedCall(code) => (CodeVia::MissedCall, Some(code.length)),
        T::EmailCode(code) => (CodeVia::Email, Some(code.length)),
        T::FragmentSms(code) => (CodeVia::Fragment, Some(code.length)),
        T::FirebaseSms(code) => (CodeVia::Sms, Some(code.length)),
        T::SmsWord(_) | T::SmsPhrase(_) => (CodeVia::Sms, None),
        _ => (CodeVia::Other, None),
    }
}

fn next_via(kind: &tl::enums::auth::CodeType) -> CodeVia {
    use tl::enums::auth::CodeType as T;
    match kind {
        T::Sms => CodeVia::Sms,
        T::Call => CodeVia::Call,
        T::FlashCall => CodeVia::FlashCall,
        T::MissedCall => CodeVia::MissedCall,
        T::FragmentSms => CodeVia::Fragment,
    }
}

/// Telegram lists the stickers of each emoji; this turns it into the emoji of each sticker.
fn emoji_by_document(packs: Vec<tl::enums::StickerPack>) -> Vec<(i64, Vec<String>)> {
    let mut emoji: Vec<(i64, Vec<String>)> = Vec::new();
    for tl::enums::StickerPack::Pack(pack) in packs {
        for id in pack.documents {
            match emoji.iter_mut().find(|(document, _)| *document == id) {
                Some((_, list)) => list.push(pack.emoticon.clone()),
                None => emoji.push((id, vec![pack.emoticon.clone()])),
            }
        }
    }
    emoji
}

fn set_summary(set: tl::enums::StickerSet) -> SetSummary {
    let tl::enums::StickerSet::Set(set) = set;
    SetSummary {
        id: set.id,
        access_hash: set.access_hash,
        title: set.title,
        short_name: set.short_name,
        count: set.count,
        masks: set.masks,
    }
}

fn document(document: tl::enums::Document) -> Option<Document> {
    let tl::enums::Document::Document(document) = document else { return None };
    let mut found = Document {
        id: document.id,
        access_hash: document.access_hash,
        file_reference: document.file_reference,
        dc_id: document.dc_id,
        mimetype: document.mime_type,
        size: document.size.max(0) as u64,
        width: None,
        height: None,
        duration: None,
        alt: None,
        preview: preview_of(document.thumbs.as_deref().unwrap_or_default()),
    };
    for attribute in document.attributes {
        match attribute {
            tl::enums::DocumentAttribute::ImageSize(size) => {
                found.width = Some(size.w);
                found.height = Some(size.h);
            }
            tl::enums::DocumentAttribute::Video(video) => {
                found.width = Some(video.w);
                found.height = Some(video.h);
                found.duration = Some(video.duration);
            }
            tl::enums::DocumentAttribute::Sticker(sticker) if !sticker.alt.is_empty() => found.alt = Some(sticker.alt),
            _ => {}
        }
    }
    Some(found)
}

/// A preview is picked at least this large when Telegram has one, as the dialog shows it at 40 px on a 2x screen.
const MIN_PREVIEW_SIDE: i32 = 96;

/// The preview to show for a document: the smallest of Telegram's preview files that is at least
/// [`MIN_PREVIEW_SIDE`] (else the largest), then a cached image that came with it, then its stripped preview, which is
/// blurry but better than nothing. A GIF often has only a stripped one besides files larger than a list needs.
pub fn preview_of(thumbs: &[tl::enums::PhotoSize]) -> Option<Preview> {
    let mut files: Vec<(String, i32)> = thumbs
        .iter()
        .filter_map(|size| match size {
            tl::enums::PhotoSize::Size(size) => Some((size.r#type.clone(), size.w.max(size.h))),
            tl::enums::PhotoSize::Progressive(size) => Some((size.r#type.clone(), size.w.max(size.h))),
            _ => None,
        })
        .collect();
    files.sort_by_key(|(_, side)| *side);
    if let Some((kind, _)) = files.iter().find(|(_, side)| *side >= MIN_PREVIEW_SIDE).or(files.last()) {
        return Some(Preview::Download(kind.clone()));
    }
    let cached = thumbs.iter().find_map(|size| match size {
        tl::enums::PhotoSize::PhotoCachedSize(size) if !size.bytes.is_empty() => Some(size.bytes.clone()),
        _ => None,
    });
    let stripped = || {
        thumbs.iter().find_map(|size| match size {
            tl::enums::PhotoSize::PhotoStrippedSize(size) => stripped_to_jpeg(&size.bytes),
            _ => None,
        })
    };
    cached.or_else(stripped).map(Preview::Inline)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "needs TELEMENT_TELEGRAM_API_ID, TELEMENT_TELEGRAM_API_HASH and the network"]
    fn gets_a_qr_token_with_the_app_credentials() {
        let (Ok(id), Ok(hash)) = (std::env::var("TELEMENT_TELEGRAM_API_ID"), std::env::var("TELEMENT_TELEGRAM_API_HASH"))
        else {
            return;
        };
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        tokio::task::LocalSet::new().block_on(&runtime, async {
            let api = GrammersApi::new(id.parse().unwrap(), hash, "test".into(), "en".into());
            let step = api.qr_step().await;
            assert!(matches!(step, Ok(QrStep::Token { .. })), "{step:?}");
        });
    }
}
