// Copyright 2026 Viktor Shchelochkov
// SPDX-License-Identifier: AGPL-3.0-only

//! The JSON lines Desktop's main process and the `telegram` command exchange over stdin and stdout. IDs from Telegram
//! are 64-bit, so they travel as strings.

use serde::{Deserialize, Serialize};

use super::api::{ApiError, Document, Favorites, SetDetail, SetSummary};

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "cmd", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Command {
    Start {
        api_id: i32,
        api_hash: String,
        /// The folder Desktop made for the downloads, which it deletes when it is done with them.
        dir: String,
        #[serde(default)]
        app_version: String,
        #[serde(default)]
        lang_code: String,
    },
    Phone {
        phone: String,
    },
    Code {
        code: String,
    },
    Password {
        password: String,
    },
    Qr,
    Library,
    Thumbs {
        ids: Vec<String>,
    },
    Download {
        ids: Vec<String>,
    },
    Cancel,
    Logout,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "event", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Event {
    Ready,
    CodeSent {
        via: &'static str,
        #[serde(skip_serializing_if = "Option::is_none")]
        length: Option<i32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        next_via: Option<&'static str>,
        #[serde(skip_serializing_if = "Option::is_none")]
        timeout: Option<i32>,
    },
    PasswordNeeded {
        #[serde(skip_serializing_if = "Option::is_none")]
        hint: Option<String>,
    },
    Qr {
        url: String,
        expires: i64,
    },
    SignedIn {
        #[serde(skip_serializing_if = "Option::is_none")]
        phone: Option<String>,
    },
    Library {
        gifs: Vec<FileInfo>,
        /// The newest first.
        favorites: Vec<FileInfo>,
        sticker_sets: Vec<SetInfo>,
        emoji_sets: Vec<SetInfo>,
    },
    Set {
        set: SetInfo,
    },
    LibraryDone,
    Thumb {
        id: String,
        path: String,
        mimetype: &'static str,
    },
    Progress {
        done: usize,
        total: usize,
        bytes: u64,
        total_bytes: u64,
    },
    File {
        id: String,
        path: String,
        mimetype: String,
        size: u64,
    },
    FileFailed {
        id: String,
        error: &'static str,
    },
    Downloaded,
    /// Telegram asked to slow down: the download goes on by itself after this many seconds.
    Waiting {
        seconds: u32,
    },
    Cancelled,
    LoggedOut,
    Error {
        code: &'static str,
        #[serde(skip_serializing_if = "Option::is_none")]
        seconds: Option<u32>,
        /// Telegram's own name of the error when the dialog has no words for it; never anything of the user's.
        #[serde(skip_serializing_if = "Option::is_none")]
        detail: Option<String>,
    },
}

impl Event {
    pub fn error(error: &ApiError) -> Self {
        Self::Error {
            code: error.code(),
            seconds: match error {
                ApiError::FloodWait(seconds) => Some(*seconds),
                _ => None,
            },
            detail: match error {
                ApiError::Other(name) => Some(name.clone()),
                _ => None,
            },
        }
    }

    pub fn failure(code: &'static str) -> Self {
        Self::Error { code, seconds: None, detail: None }
    }
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub id: String,
    pub mimetype: String,
    pub size: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub emoji: Vec<String>,
    pub has_thumb: bool,
}

impl FileInfo {
    pub fn of(document: &Document, emoji: Vec<String>) -> Self {
        Self {
            id: document.id.to_string(),
            mimetype: document.mimetype.clone(),
            size: document.size,
            width: document.width,
            height: document.height,
            duration: document.duration,
            emoji,
            has_thumb: document.previewable(),
        }
    }

    pub fn of_favorites(favorites: &Favorites) -> Vec<Self> {
        Self::of_stickers(&favorites.documents, &favorites.emoji)
    }

    /// Stickers with the emoji Telegram lists for each, or else the one on its document.
    fn of_stickers(documents: &[Document], emoji: &[(i64, Vec<String>)]) -> Vec<Self> {
        documents
            .iter()
            .map(|document| {
                let listed = emoji.iter().find(|(id, _)| *id == document.id).map(|(_, emoji)| emoji.clone());
                let emoji = listed.filter(|emoji| !emoji.is_empty()).or_else(|| document.alt.clone().map(|alt| vec![alt]));
                Self::of(document, emoji.unwrap_or_default())
            })
            .collect()
    }
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SetInfo {
    pub id: String,
    pub title: String,
    pub short_name: String,
    pub count: i32,
    pub masks: bool,
    /// "static" (WEBP), "animated" (TGS), "video" (WEBM) or "mixed", once its stickers are known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<&'static str>,
    /// The sticker that stands for the set, whose preview `thumbs` downloads.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stickers: Option<Vec<FileInfo>>,
}

impl SetInfo {
    pub fn of(summary: &SetSummary) -> Self {
        Self {
            id: summary.id.to_string(),
            title: summary.title.clone(),
            short_name: summary.short_name.clone(),
            count: summary.count,
            masks: summary.masks,
            kind: None,
            cover: None,
            stickers: None,
        }
    }

    pub fn with_stickers(detail: &SetDetail) -> Self {
        Self {
            kind: Some(set_kind(&detail.documents)),
            cover: detail.documents.first().map(|document| document.id.to_string()),
            stickers: Some(FileInfo::of_stickers(&detail.documents, &detail.emoji)),
            ..Self::of(&detail.summary)
        }
    }
}

pub fn set_kind(documents: &[Document]) -> &'static str {
    let kind_of = |document: &Document| match document.mimetype.as_str() {
        "application/x-tgsticker" => "animated",
        "video/webm" => "video",
        _ => "static",
    };
    let mut kinds = documents.iter().map(kind_of);
    let Some(first) = kinds.next() else { return "static" };
    if kinds.all(|kind| kind == first) { first } else { "mixed" }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_commands_with_camel_case_fields() {
        let start: Command = serde_json::from_str(
            r#"{"cmd":"start","apiId":12,"apiHash":"abc","dir":"/tmp/x","appVersion":"1.12.37-1"}"#,
        )
        .unwrap();
        assert_eq!(
            start,
            Command::Start {
                api_id: 12,
                api_hash: "abc".into(),
                dir: "/tmp/x".into(),
                app_version: "1.12.37-1".into(),
                lang_code: String::new(),
            }
        );
        let download: Command = serde_json::from_str(r#"{"cmd":"download","ids":["1","2"]}"#).unwrap();
        assert_eq!(download, Command::Download { ids: vec!["1".into(), "2".into()] });
        assert_eq!(serde_json::from_str::<Command>(r#"{"cmd":"logout"}"#).unwrap(), Command::Logout);
    }

    #[test]
    fn writes_events_with_camel_case_fields() {
        let event = Event::CodeSent { via: "app", length: Some(5), next_via: Some("sms"), timeout: None };
        assert_eq!(
            serde_json::to_string(&event).unwrap(),
            r#"{"event":"codeSent","via":"app","length":5,"nextVia":"sms"}"#
        );
        assert_eq!(
            serde_json::to_string(&Event::error(&ApiError::FloodWait(30))).unwrap(),
            r#"{"event":"error","code":"floodWait","seconds":30}"#
        );
    }

    #[test]
    fn tells_a_set_by_its_stickers() {
        let document = |mimetype: &str| Document {
            id: 1,
            access_hash: 0,
            file_reference: vec![],
            dc_id: 2,
            mimetype: mimetype.into(),
            size: 1,
            width: None,
            height: None,
            duration: None,
            alt: None,
            preview: None,
        };
        assert_eq!(set_kind(&[document("image/webp"), document("image/webp")]), "static");
        assert_eq!(set_kind(&[document("application/x-tgsticker")]), "animated");
        assert_eq!(set_kind(&[document("video/webm"), document("image/webp")]), "mixed");
    }
}
