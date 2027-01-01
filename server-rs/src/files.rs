// Uploaded images and CV versions, plus the static site itself.
use std::path::Path as FsPath;

use axum::body::Bytes;
use axum::extract::{Path, Query, Request, State};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, SecondsFormat, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;
use tower::ServiceExt;
use tower_http::services::{ServeDir, ServeFile};
use unicode_normalization::UnicodeNormalization;

use crate::auth::Admin;
use crate::{ApiError, ApiResult, App, api_error, slugify};

pub const IMAGE_MAX_BYTES: usize = 6 * 1024 * 1024;
pub const CV_MAX_BYTES: usize = 10 * 1024 * 1024;

// Pages that assets/js/site.js routes on the client. Anything else unknown gets 404.html, as on GitHub Pages.
const SPA_ROUTES: [&str; 9] = ["about", "project", "projects", "research", "papers", "skill", "education", "contact", "blog"];

const REPO_CV: &str = "Nguyen_Nhat_Bang_AI_Engineer.pdf";

#[derive(Deserialize)]
pub struct NameQuery {
    name: Option<String>,
}

// ---------- Names ----------

/// Trust the bytes, not the Content-Type header.
fn sniff_image(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() < 12 {
        return None;
    }
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("png"),
        [0xff, 0xd8, 0xff, ..] => Some("jpg"),
        [b'G', b'I', b'F', b'8', ..] => Some("gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("webp"),
        _ => None,
    }
}

fn strip_accents(name: &str) -> String {
    name.nfd().filter(|c| !('\u{0300}'..='\u{036f}').contains(c)).collect()
}

fn image_base_name(original: &str) -> String {
    let stem = match original.rsplit_once('.') {
        Some((stem, extension)) if !extension.is_empty() => stem,
        _ => original,
    };
    let base: String = slugify(&strip_accents(stem)).chars().take(40).collect();
    if base.is_empty() { "image".into() } else { base }
}

fn cv_base_name(original: &str) -> String {
    let stem = match original.len().checked_sub(4).and_then(|at| original.split_at_checked(at)) {
        Some((stem, extension)) if extension.eq_ignore_ascii_case(".pdf") => stem,
        _ => original,
    };
    let mut base = String::new();
    for c in strip_accents(stem).chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
            base.push(c);
        } else if !base.ends_with('_') {
            base.push('_');
        }
    }
    let base: String = base.trim_matches('_').chars().take(80).collect();
    if base.is_empty() { "CV".into() } else { base }
}

/// [a-z0-9][a-z0-9-]{0,80}.(png|jpg|webp|gif)
fn is_image_name(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(stem, extension)| {
        matches!(extension, "png" | "jpg" | "webp" | "gif")
            && (1..=81).contains(&stem.len())
            && !stem.starts_with('-')
            && stem.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    })
}

/// CV files are stored as <yyyymmdd>-<6 hex>--<download name>.pdf ; returns the download name.
fn cv_download_name(name: &str) -> Option<&str> {
    let (stamp, download) = name.split_at_checked(17)?;
    let (date, random) = stamp.strip_suffix("--")?.split_once('-')?;
    let stem = download.strip_suffix(".pdf")?;
    let valid = date.len() == 8
        && date.bytes().all(|b| b.is_ascii_digit())
        && random.len() == 6
        && random.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        && (1..=80).contains(&stem.len())
        && stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    valid.then_some(download)
}

fn random_hex() -> Result<String, ApiError> {
    let mut bytes = [0u8; 3];
    getrandom::fill(&mut bytes).map_err(crate::internal)?;
    Ok(hex::encode(bytes))
}

// ---------- Admin: uploads ----------

async fn store(dir: &FsPath, url: &str, name: String, bytes: &[u8]) -> ApiResult {
    tokio::fs::create_dir_all(dir).await?;
    let mut file = tokio::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&name)).await?;
    file.write_all(bytes).await?;
    file.flush().await?;
    let item = json!({ "item": { "name": name, "path": format!("{url}/{name}"), "size": bytes.len() } });
    Ok((StatusCode::CREATED, axum::Json(item)).into_response())
}

async fn remove(dir: &FsPath, name: &str, valid: bool) -> ApiResult {
    if !valid {
        return Err(api_error(StatusCode::BAD_REQUEST, "Invalid file name"));
    }
    match tokio::fs::remove_file(dir.join(name)).await {
        Ok(()) => Ok(StatusCode::NO_CONTENT.into_response()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Err(api_error(StatusCode::NOT_FOUND, "File not found")),
        Err(error) => Err(error.into()),
    }
}

/// Newest first. `describe` returns the JSON of a file that belongs to the list, or None to skip it.
async fn list(dir: &FsPath, describe: impl Fn(&str) -> Option<Value>) -> ApiResult {
    let mut items = Vec::new();
    match tokio::fs::read_dir(dir).await {
        Ok(mut entries) => {
            while let Some(entry) = entries.next_entry().await? {
                let name = entry.file_name();
                let Some(mut item) = name.to_str().and_then(&describe) else { continue };
                let info = entry.metadata().await?;
                let modified = info.modified()?;
                item["size"] = info.len().into();
                item["createdAt"] = DateTime::<Utc>::from(modified).to_rfc3339_opts(SecondsFormat::Millis, true).into();
                items.push((modified, item));
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    items.sort_by_key(|(modified, _)| std::cmp::Reverse(*modified));
    let items: Vec<Value> = items.into_iter().map(|(_, item)| item).collect();
    Ok(axum::Json(json!({ "items": items })).into_response())
}

pub async fn upload_cv(_: Admin, State(app): State<App>, Query(query): Query<NameQuery>, body: Bytes) -> ApiResult {
    if !body.starts_with(b"%PDF-") {
        return Err(api_error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "The file is not a PDF"));
    }
    let base = cv_base_name(query.name.as_deref().unwrap_or("CV"));
    let name = format!("{}-{}--{base}.pdf", Utc::now().format("%Y%m%d"), random_hex()?);
    store(&app.upload_dir.join("cv"), "/uploads/cv", name, &body).await
}

pub async fn list_cvs(_: Admin, State(app): State<App>) -> ApiResult {
    list(&app.upload_dir.join("cv"), |name| {
        let download = cv_download_name(name)?;
        Some(json!({ "name": name, "downloadName": download, "path": format!("/uploads/cv/{name}") }))
    })
    .await
}

pub async fn delete_cv(_: Admin, State(app): State<App>, Path(name): Path<String>) -> ApiResult {
    remove(&app.upload_dir.join("cv"), &name, cv_download_name(&name).is_some()).await
}

pub async fn upload_image(_: Admin, State(app): State<App>, Query(query): Query<NameQuery>, body: Bytes) -> ApiResult {
    let Some(extension) = sniff_image(&body) else {
        return Err(api_error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "The file is not a PNG, JPG, WebP or GIF image"));
    };
    let base = image_base_name(query.name.as_deref().unwrap_or("image"));
    let name = format!("{}-{base}-{}.{extension}", Utc::now().format("%Y%m%d"), random_hex()?);
    store(&app.upload_dir, "/uploads", name, &body).await
}

pub async fn list_images(_: Admin, State(app): State<App>) -> ApiResult {
    list(&app.upload_dir, |name| is_image_name(name).then(|| json!({ "name": name, "path": format!("/uploads/{name}") }))).await
}

pub async fn delete_image(_: Admin, State(app): State<App>, Path(name): Path<String>) -> ApiResult {
    remove(&app.upload_dir, &name, is_image_name(&name)).await
}

// ---------- Public files ----------

/// /cv.pdf: the CV chosen in the admin, at an address that never changes. The PDF kept in the repo stands in
/// when nothing was uploaded, the file is gone or the database is down.
pub async fn active_cv(State(app): State<App>, request: Request) -> Response {
    let saved = async {
        let sql = "SELECT data->>'cvUrl' FROM site_sections WHERE key = 'social'";
        let row = app.pool.get().await?.query_opt(sql, &[]).await?;
        Ok::<_, ApiError>(row.and_then(|row| row.get::<_, Option<String>>(0)))
    };
    let url = saved.await.ok().flatten().unwrap_or_default();
    let uploaded = uploaded_cv(&url).map(|(name, download)| (app.upload_dir.join("cv").join(name), download));
    let (file, download) = match uploaded {
        Some((file, download)) if tokio::fs::try_exists(&file).await.unwrap_or(false) => (file, download),
        _ => (app.site_dir.join(REPO_CV), REPO_CV),
    };
    let mut response = ServeFile::new(file).oneshot(request).await.into_response();
    let headers = response.headers_mut();
    let value = HeaderValue::from_str(&format!("inline; filename=\"{download}\"")).expect("name is plain ASCII");
    headers.insert(header::CONTENT_DISPOSITION, value);
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    response
}

/// Stored file name and download name of a CV uploaded through the admin.
fn uploaded_cv(url: &str) -> Option<(&str, &str)> {
    let (_, name) = url.split_once("/uploads/cv/")?;
    Some((name, cv_download_name(name)?))
}

pub async fn serve(State(app): State<App>, mut request: Request) -> Response {
    let path = request.uri().path().to_string();
    let missing = || api_error(StatusCode::NOT_FOUND, "Not found").into_response();
    // Dotfiles are never public, also when percent-encoded.
    if path.contains("/.") || path.to_ascii_lowercase().contains("%2e") || !matches!(*request.method(), Method::GET | Method::HEAD) {
        return missing();
    }

    if let Some(rest) = path.strip_prefix("/uploads/") {
        *request.uri_mut() = match format!("/{rest}").parse() {
            Ok(uri) => uri,
            Err(_) => return missing(),
        };
        let mut response = ServeDir::new(&app.upload_dir).append_index_html_on_directories(false).oneshot(request).await.into_response();
        if response.status() == StatusCode::NOT_FOUND {
            return missing();
        }
        let headers = response.headers_mut();
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=2592000, immutable"));
        headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
        headers.insert("cross-origin-resource-policy", HeaderValue::from_static("cross-origin"));
        // CV versions download under their clean name instead of opening a versioned file name.
        if let Some(download) = rest.strip_prefix("cv/").and_then(cv_download_name) {
            let value = HeaderValue::from_str(&format!("attachment; filename=\"{download}\"")).expect("name is plain ASCII");
            headers.insert(header::CONTENT_DISPOSITION, value);
        }
        return response;
    }

    let first = path.trim_start_matches('/').split('/').next().unwrap_or_default();
    let mut response = if SPA_ROUTES.contains(&first) {
        ServeFile::new(app.site_dir.join("index.html")).oneshot(request).await.into_response()
    } else {
        ServeDir::new(&app.site_dir)
            .not_found_service(ServeFile::new(app.site_dir.join("404.html")))
            .oneshot(request)
            .await
            .into_response()
    };
    if response.status().is_success() || response.status() == StatusCode::NOT_MODIFIED {
        // Asset names carry no version. Pages and code are revalidated so a deploy never mixes old and new modules;
        // the edge keeps its own ten-minute copy. Needs Browser Cache TTL = Respect Existing Headers in Cloudflare.
        let file = path.rsplit('/').next().unwrap_or_default();
        let is_code = !file.contains('.') || [".html", ".js", ".css"].iter().any(|extension| file.ends_with(extension));
        let browser = if is_code { "no-cache" } else { "public, max-age=600" };
        response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static(browser));
        response.headers_mut().insert("cdn-cache-control", HeaderValue::from_static("public, max-age=600"));
    }
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upload_names() {
        assert_eq!(image_base_name("Ảnh Bìa (2).PNG"), "anh-bia-2");
        assert_eq!(image_base_name("***.png"), "image");
        assert_eq!(cv_base_name("Nguyễn Nhật Bằng - AI.PDF"), "Nguyen_Nhat_Bang_-_AI");
        assert_eq!(cv_base_name("ằ"), "a");
        assert_eq!(cv_base_name(".pdf"), "CV");
    }

    #[test]
    fn stored_names_cannot_escape_the_folder() {
        assert!(is_image_name("20261231-anh-0a1b2c.png"));
        for name in ["../x.png", "-x.png", "X.png", ".png", "a.svg", "a/b.png"] {
            assert!(!is_image_name(name), "{name}");
        }
        assert_eq!(cv_download_name("20261231-98cad8--My_CV.pdf"), Some("My_CV.pdf"));
        for name in ["20261231-98cad8--../x.pdf", "20261231-98cad8--.pdf", "20261231-98CAD8--a.pdf", "a.pdf", "ằằằằằằằằằằ.pdf"] {
            assert_eq!(cv_download_name(name), None, "{name}");
        }
    }

    #[test]
    fn finds_the_uploaded_cv() {
        let name = "20261231-98cad8--My_CV.pdf";
        assert_eq!(uploaded_cv(&format!("https://blog-api.verbaa.pp.ua/uploads/cv/{name}")), Some((name, "My_CV.pdf")));
        assert_eq!(uploaded_cv(&format!("/uploads/cv/{name}")), Some((name, "My_CV.pdf")));
        for url in ["", "/Nguyen_Nhat_Bang_AI_Engineer.pdf", "/uploads/cv/../../.env", "/uploads/cv/a/20261231-98cad8--My_CV.pdf"] {
            assert_eq!(uploaded_cv(url), None, "{url}");
        }
    }

    #[test]
    fn images_are_sniffed() {
        assert_eq!(sniff_image(b"RIFF\0\0\0\0WEBPVP8 "), Some("webp"));
        assert_eq!(sniff_image(b"<svg xmlns='http://'>"), None);
        assert_eq!(sniff_image(b"GIF8"), None);
    }
}
