// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

use std::time::Duration;

/// A file in the user's Telegram account: a saved GIF or a sticker, with what is needed to download it.
#[derive(Clone, Debug, PartialEq)]
pub struct Document {
    pub id: i64,
    pub access_hash: i64,
    pub file_reference: Vec<u8>,
    pub dc_id: i32,
    pub mimetype: String,
    pub size: u64,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub duration: Option<f64>,
    /// The emoji a sticker stands for, as Telegram gives it on the document.
    pub alt: Option<String>,
    /// The document's small preview, if it has one.
    pub preview: Option<Preview>,
}

/// The largest document downloaded whole as its own preview, when it has none or its preview fails, as a GIF's MP4
/// can be.
pub const MAX_WHOLE_PREVIEW_BYTES: u64 = 1024 * 1024;

impl Document {
    /// Whether there is something to show for it in a list: its preview, else the document itself when small enough.
    pub fn previewable(&self) -> bool {
        self.preview.is_some() || self.size <= MAX_WHOLE_PREVIEW_BYTES
    }
}

/// A document's small preview.
#[derive(Clone, Debug, PartialEq)]
pub enum Preview {
    /// One Telegram keeps as a file of its own, by its size type, such as "m".
    Download(String),
    /// One that came with the document: a cached image, or a stripped JPEG made whole again.
    Inline(Vec<u8>),
}

/// A sticker set as the list of installed sets gives it, without its stickers.
#[derive(Clone, Debug, PartialEq)]
pub struct SetSummary {
    pub id: i64,
    pub access_hash: i64,
    pub title: String,
    pub short_name: String,
    pub count: i32,
    pub masks: bool,
}

/// A sticker set with its stickers and the emoji of each.
#[derive(Clone, Debug, PartialEq)]
pub struct SetDetail {
    pub summary: SetSummary,
    pub documents: Vec<Document>,
    /// The emoji Telegram lists for each sticker, by document ID.
    pub emoji: Vec<(i64, Vec<String>)>,
}

/// The stickers the user marked as favorites, the newest first, with the emoji of each. Their sets may not be installed.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Favorites {
    pub documents: Vec<Document>,
    /// The emoji Telegram lists for each sticker, by document ID.
    pub emoji: Vec<(i64, Vec<String>)>,
}

/// How Telegram sent the login code.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CodeVia {
    App,
    Sms,
    Call,
    FlashCall,
    MissedCall,
    Email,
    Fragment,
    Other,
}

impl CodeVia {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::App => "app",
            Self::Sms => "sms",
            Self::Call => "call",
            Self::FlashCall => "flashCall",
            Self::MissedCall => "missedCall",
            Self::Email => "email",
            Self::Fragment => "fragment",
            Self::Other => "other",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct SentCode {
    pub via: CodeVia,
    pub length: Option<i32>,
    pub next_via: Option<CodeVia>,
    pub timeout: Option<i32>,
}

/// Where a sign-in step got to.
#[derive(Clone, Debug, PartialEq)]
pub enum SignedIn {
    /// Signed in, with the account's phone number as Telegram gives it (digits only), for the dialog to show masked.
    Done { phone: Option<String> },
    PasswordNeeded { hint: Option<String> },
}

/// A step of signing in with a QR code.
#[derive(Clone, Debug, PartialEq)]
pub enum QrStep {
    /// A token to show as `tg://login?token=…` until it expires, at this Unix time.
    Token { token: Vec<u8>, expires: i64 },
    Done { phone: Option<String> },
    PasswordNeeded { hint: Option<String> },
}

/// Why a call to Telegram failed, as the dialog tells the user.
#[derive(Clone, Debug, PartialEq)]
pub enum ApiError {
    InvalidPhone,
    PhoneBanned,
    CodeInvalid,
    CodeExpired,
    PasswordInvalid,
    SignUpRequired,
    TooManyAttempts,
    FloodWait(u32),
    ApiIdInvalid,
    Unauthorized,
    FileReferenceExpired,
    QrExpired,
    Network,
    Other(String),
}

impl ApiError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidPhone => "invalidPhone",
            Self::PhoneBanned => "phoneBanned",
            Self::CodeInvalid => "codeInvalid",
            Self::CodeExpired => "codeExpired",
            Self::PasswordInvalid => "passwordInvalid",
            Self::SignUpRequired => "signUpRequired",
            Self::TooManyAttempts => "tooManyAttempts",
            Self::FloodWait(_) => "floodWait",
            Self::ApiIdInvalid => "notConfigured",
            Self::Unauthorized => "notSignedIn",
            Self::FileReferenceExpired => "fileExpired",
            Self::QrExpired => "qrExpired",
            Self::Network => "network",
            Self::Other(_) => "unknown",
        }
    }

    /// Maps an error Telegram names, such as `PHONE_CODE_INVALID`, with its number, such as the seconds of a flood
    /// wait.
    pub fn from_rpc(name: &str, value: Option<u32>) -> Self {
        match name {
            "PHONE_NUMBER_INVALID" | "PHONE_NUMBER_UNOCCUPIED" => Self::InvalidPhone,
            "PHONE_NUMBER_BANNED" => Self::PhoneBanned,
            "PHONE_NUMBER_FLOOD" | "PHONE_PASSWORD_FLOOD" => Self::TooManyAttempts,
            "PHONE_CODE_INVALID" | "PHONE_CODE_EMPTY" => Self::CodeInvalid,
            "PHONE_CODE_EXPIRED" => Self::CodeExpired,
            "PASSWORD_HASH_INVALID" => Self::PasswordInvalid,
            "FLOOD_WAIT" | "FLOOD_PREMIUM_WAIT" | "SLOWMODE_WAIT" => Self::FloodWait(value.unwrap_or(0)),
            "API_ID_INVALID" | "API_ID_PUBLISHED_FLOOD" => Self::ApiIdInvalid,
            "AUTH_KEY_UNREGISTERED" | "SESSION_REVOKED" | "SESSION_EXPIRED" | "USER_DEACTIVATED" => Self::Unauthorized,
            "FILE_REFERENCE_EXPIRED" | "FILE_REFERENCE_INVALID" => Self::FileReferenceExpired,
            "AUTH_TOKEN_EXPIRED" => Self::QrExpired,
            other => Self::Other(other.to_owned()),
        }
    }
}

impl From<std::io::Error> for ApiError {
    fn from(error: std::io::Error) -> Self {
        Self::Other(error.kind().to_string())
    }
}

/// The calls the import makes to Telegram, behind a trait so that the session can be tested without a network.
pub trait TelegramApi {
    async fn send_code(&self, phone: &str) -> Result<SentCode, ApiError>;
    async fn sign_in(&self, code: &str) -> Result<SignedIn, ApiError>;
    /// Returns the account's phone number, as [`SignedIn::Done`] does.
    async fn check_password(&self, password: &str) -> Result<Option<String>, ApiError>;
    async fn qr_step(&self) -> Result<QrStep, ApiError>;
    /// Waits until Telegram says the QR code was scanned, or until `timeout` passes.
    async fn qr_scanned(&self, timeout: Duration);
    async fn saved_gifs(&self) -> Result<Vec<Document>, ApiError>;
    async fn favorite_stickers(&self) -> Result<Favorites, ApiError>;
    /// The installed sticker sets, or the installed custom emoji sets.
    async fn sticker_sets(&self, emoji: bool) -> Result<Vec<SetSummary>, ApiError>;
    async fn sticker_set(&self, set: &SetSummary) -> Result<SetDetail, ApiError>;
    /// Downloads a document, or its preview of the size type `thumb`, handing each part to `write`. Several downloads may
    /// run at once.
    async fn download(
        &self,
        document: &Document,
        thumb: Option<&str>,
        write: &mut dyn FnMut(&[u8]) -> std::io::Result<()>,
    ) -> Result<(), ApiError>;
    async fn log_out(&self) -> Result<(), ApiError>;
}
