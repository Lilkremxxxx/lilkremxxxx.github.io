// Serves the portfolio (static files), the blog/admin API and uploads from one process.
// The API is a 1:1 port of the former Express server; Postgres builds the JSON, so rows are passed through untouched.
mod auth;
mod files;

use std::env;
use std::net::Ipv4Addr;
use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{HeaderMap, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{delete, get, patch, post, put};
use chrono::{DateTime, NaiveDate, SecondsFormat, Utc};
use deadpool_postgres::{Manager, ManagerConfig, Pool, RecyclingMethod, Transaction};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_postgres::NoTls;
use tokio_postgres::error::SqlState;
use tower_http::cors::{AllowHeaders, AllowOrigin, CorsLayer};

use auth::{Admin, Auth, LoginAttempts};

const POST_STATUSES: [&str; 3] = ["draft", "published", "archived"];
const SITE_SECTION_KEYS: [&str; 10] =
    ["hero", "about", "education", "skills", "projects", "tools", "papers", "contact", "social", "blog"];
const MAX_JSON_BYTES: usize = 2 * 1024 * 1024;
const MAX_SECTION_BYTES: usize = 200 * 1024;

pub struct AppState {
    pool: Pool,
    auth: Auth,
    login_attempts: tokio::sync::Mutex<LoginAttempts>,
    site_dir: PathBuf,
    upload_dir: PathBuf,
}
pub type App = Arc<AppState>;

// ---------- Errors ----------

pub struct ApiError(StatusCode, String);

pub fn api_error(status: StatusCode, message: impl Into<String>) -> ApiError {
    ApiError(status, message.into())
}

fn not_found(what: &str) -> ApiError {
    api_error(StatusCode::NOT_FOUND, format!("{what} not found"))
}

fn bad_request(message: &str) -> ApiError {
    api_error(StatusCode::BAD_REQUEST, message)
}

fn internal(error: impl std::fmt::Debug) -> ApiError {
    eprintln!("{error:?}");
    api_error(StatusCode::INTERNAL_SERVER_ERROR, "Database operation failed")
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, axum::Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<tokio_postgres::Error> for ApiError {
    fn from(error: tokio_postgres::Error) -> Self {
        if error.code() == Some(&SqlState::UNIQUE_VIOLATION) {
            return api_error(StatusCode::CONFLICT, "A post with this slug already exists");
        }
        internal(error)
    }
}

impl From<deadpool_postgres::PoolError> for ApiError {
    fn from(error: deadpool_postgres::PoolError) -> Self {
        internal(error)
    }
}

impl From<std::io::Error> for ApiError {
    fn from(error: std::io::Error) -> Self {
        internal(error)
    }
}

type ApiResult = Result<Response, ApiError>;

// ---------- Input helpers ----------

fn raw_json(status: StatusCode, body: String) -> Response {
    (status, [(header::CONTENT_TYPE, "application/json; charset=utf-8")], body).into_response()
}

pub fn parse_json(body: &Bytes) -> Result<Value, ApiError> {
    if body.is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_slice(body).map_err(|_| bad_request("Invalid JSON"))
}

/// Text of a JSON scalar; empty for null, false, 0, arrays and objects.
pub fn text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Number(number) if number.as_f64() != Some(0.0) => number.to_string(),
        Value::Bool(true) => "true".into(),
        _ => String::new(),
    }
}

fn optional(value: &Value) -> Option<String> {
    Some(text(value)).filter(|text| !text.is_empty())
}

/// Lowercase a-z0-9 words joined by single hyphens.
pub fn slugify(name: &str) -> String {
    name.to_lowercase()
        .split(|c: char| !c.is_ascii_lowercase() && !c.is_ascii_digit())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

fn normalize_blocks(blocks: &Value) -> Value {
    let Some(blocks) = blocks.as_array() else { return json!([]) };
    blocks
        .iter()
        .enumerate()
        .filter_map(|(index, block)| {
            let kind = text(&block["type"]).trim().to_string();
            if kind.is_empty() {
                return None;
            }
            let id = optional(&block["id"]).unwrap_or_else(|| format!("block-{}", index + 1));
            let data = if block["data"].is_object() { block["data"].clone() } else { json!({}) };
            Some(json!({ "id": id, "type": kind, "data": data }))
        })
        .collect()
}

#[derive(Debug)]
struct PostInput {
    slug: String,
    title: String,
    excerpt: String,
    cover_image_url: Option<String>,
    content_markdown: String,
    content_html: String,
    content_blocks: String,
    status: String,
    language: String,
    reading_time_minutes: i32,
    published_at: Option<String>,
    seo_title: Option<String>,
    seo_description: Option<String>,
    tags: Vec<String>,
}

fn read_published_at(value: &Value, status: &str) -> Result<Option<String>, ApiError> {
    let date = match optional(value) {
        Some(raw) => Some(
            DateTime::parse_from_rfc3339(&raw)
                .map(|date| date.to_utc())
                .or_else(|_| raw.parse::<NaiveDate>().map(|date| date.and_time(Default::default()).and_utc()))
                .map_err(|_| bad_request("Invalid publish date"))?,
        ),
        None if status == "published" => Some(Utc::now()),
        None => None,
    };
    Ok(date.map(|date| date.to_rfc3339_opts(SecondsFormat::Millis, true)))
}

fn read_post_input(body: &Bytes, require_slug: bool) -> Result<PostInput, ApiError> {
    let input = parse_json(body)?;
    let slug = text(&input["slug"]).trim().to_string();
    let title = text(&input["title"]).trim().to_string();
    let status = optional(&input["status"]).unwrap_or_else(|| "draft".into());

    if require_slug && (slug.is_empty() || slugify(&slug) != slug) {
        return Err(bad_request("Slug must use lowercase letters, numbers and single hyphens"));
    }
    if title.is_empty() {
        return Err(bad_request("Title is required"));
    }
    if !POST_STATUSES.contains(&status.as_str()) {
        return Err(bad_request("Unknown status"));
    }

    let mut tags: Vec<String> = Vec::new();
    for tag in input["tags"].as_array().into_iter().flatten() {
        let tag = text(tag).trim().to_string();
        if !tag.is_empty() && !tags.contains(&tag) {
            tags.push(tag);
        }
    }

    Ok(PostInput {
        slug,
        title,
        excerpt: text(&input["excerpt"]),
        cover_image_url: optional(&input["coverImageUrl"]),
        content_markdown: text(&input["contentMarkdown"]),
        content_html: text(&input["contentHtml"]),
        content_blocks: normalize_blocks(&input["contentBlocks"]).to_string(),
        published_at: read_published_at(&input["publishedAt"], &status)?,
        status,
        language: optional(&input["language"]).unwrap_or_else(|| "en".into()),
        reading_time_minutes: text(&input["readingTimeMinutes"]).trim().parse::<f64>().unwrap_or(1.0).round().max(1.0) as i32,
        seo_title: optional(&input["seoTitle"]),
        seo_description: optional(&input["seoDescription"]),
        tags,
    })
}

// ---------- Blog posts ----------

// Timestamps use the format of JavaScript's Date.toJSON().
macro_rules! iso {
    ($column:literal) => {
        concat!("to_char(", $column, " AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')")
    };
}

const POST_SELECT: &str = concat!(
    "SELECT json_build_object(
        'id', p.id, 'slug', p.slug, 'title', p.title, 'excerpt', p.excerpt, 'coverImageUrl', p.cover_image_url,
        'contentMarkdown', p.content_markdown, 'contentHtml', p.content_html, 'contentBlocks', p.content_blocks,
        'status', p.status, 'language', p.language, 'readingTimeMinutes', p.reading_time_minutes,
        'publishedAt', ", iso!("p.published_at"), ", 'updatedAt', ", iso!("p.updated_at"), ",
        'seoTitle', p.seo_title, 'seoDescription', p.seo_description,
        'tags', COALESCE(json_agg(t.name ORDER BY t.name) FILTER (WHERE t.name IS NOT NULL), '[]')
      ) AS item
      FROM blog_posts p
      LEFT JOIN blog_post_tags pt ON pt.post_id = p.id
      LEFT JOIN blog_tags t ON t.id = pt.tag_id "
);

fn post_by_slug_sql() -> String {
    format!("SELECT item::text FROM ({POST_SELECT} WHERE p.slug = $1 AND ($2 OR p.status = 'published') GROUP BY p.id) q")
}

#[derive(Deserialize)]
struct ListQuery {
    limit: Option<String>,
    offset: Option<String>,
    status: Option<String>,
}

async fn list_posts(State(app): State<App>, headers: HeaderMap, Query(query): Query<ListQuery>) -> ApiResult {
    let number = |value: Option<String>| value.and_then(|value| value.parse::<i64>().ok());
    let limit = number(query.limit).filter(|limit| *limit != 0).unwrap_or(20).clamp(1, 100);
    let offset = number(query.offset).unwrap_or(0).max(0);
    let status = query.status.filter(|status| !status.is_empty()).unwrap_or_else(|| "published".into());

    if status != "published" && !app.auth.is_admin(&headers) {
        return Err(api_error(StatusCode::UNAUTHORIZED, "Unauthorized"));
    }
    if status != "all" && !POST_STATUSES.contains(&status.as_str()) {
        return Err(bad_request("Unknown status"));
    }

    let sql = format!(
        "SELECT COALESCE(json_agg(item), '[]')::text FROM ({POST_SELECT}
           WHERE $3 = 'all' OR p.status = $3
           GROUP BY p.id
           ORDER BY p.published_at DESC NULLS LAST, p.created_at DESC
           LIMIT $1 OFFSET $2) q"
    );
    let items: String = app.pool.get().await?.query_one(&sql, &[&limit, &offset, &status]).await?.get(0);
    Ok(raw_json(StatusCode::OK, format!(r#"{{"items":{items},"limit":{limit},"offset":{offset}}}"#)))
}

async fn get_post(State(app): State<App>, headers: HeaderMap, Path(slug): Path<String>) -> ApiResult {
    let admin = app.auth.is_admin(&headers);
    let row = app.pool.get().await?.query_opt(&post_by_slug_sql(), &[&slug, &admin]).await?;
    let item: String = row.ok_or_else(|| not_found("Post"))?.get(0);
    Ok(raw_json(StatusCode::OK, format!(r#"{{"item":{item}}}"#)))
}

async fn sync_post_tags(tx: &Transaction<'_>, post_id: &str, tags: &[String]) -> Result<(), ApiError> {
    tx.execute("DELETE FROM blog_post_tags WHERE post_id = $1::text::uuid", &[&post_id]).await?;
    for name in tags {
        let slug = slugify(name);
        if slug.is_empty() {
            continue;
        }
        tx.execute(
            "WITH tag AS (
               INSERT INTO blog_tags (slug, name) VALUES ($2, $3)
               ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
               RETURNING id
             )
             INSERT INTO blog_post_tags (post_id, tag_id) SELECT $1::text::uuid, id FROM tag
             ON CONFLICT DO NOTHING",
            &[&post_id, &slug, name],
        )
        .await?;
    }
    Ok(())
}

async fn save_post(app: &App, sql: &str, slug: &str, post: &PostInput, status: StatusCode) -> ApiResult {
    let mut client = app.pool.get().await?;
    let tx = client.transaction().await?;
    let row = tx
        .query_opt(
            sql,
            &[
                &slug, &post.title, &post.excerpt, &post.cover_image_url, &post.content_markdown, &post.content_html,
                &post.content_blocks, &post.status, &post.language, &post.reading_time_minutes, &post.published_at,
                &post.seo_title, &post.seo_description,
            ],
        )
        .await?;
    let id: String = row.ok_or_else(|| not_found("Post"))?.get(0);
    sync_post_tags(&tx, &id, &post.tags).await?;
    let item: String = tx.query_one(&post_by_slug_sql(), &[&slug, &true]).await?.get(0);
    tx.commit().await?;
    Ok(raw_json(status, format!(r#"{{"item":{item}}}"#)))
}

async fn create_post(_: Admin, State(app): State<App>, body: Bytes) -> ApiResult {
    let post = read_post_input(&body, true)?;
    let sql = "INSERT INTO blog_posts (
                 slug, title, excerpt, cover_image_url, content_markdown, content_html, content_blocks,
                 status, language, reading_time_minutes, published_at, seo_title, seo_description
               )
               VALUES ($1,$2,$3,$4,$5,$6,$7::text::jsonb,$8,$9,$10,$11::text::timestamptz,$12,$13)
               RETURNING id::text";
    save_post(&app, sql, &post.slug, &post, StatusCode::CREATED).await
}

async fn update_post(_: Admin, State(app): State<App>, Path(slug): Path<String>, body: Bytes) -> ApiResult {
    let post = read_post_input(&body, false)?;
    let sql = "UPDATE blog_posts
               SET title = $2, excerpt = $3, cover_image_url = $4, content_markdown = $5, content_html = $6,
                   content_blocks = $7::text::jsonb, status = $8, language = $9, reading_time_minutes = $10,
                   published_at = $11::text::timestamptz, seo_title = $12, seo_description = $13
               WHERE slug = $1
               RETURNING id::text";
    save_post(&app, sql, &slug, &post, StatusCode::OK).await
}

async fn delete_post(_: Admin, State(app): State<App>, Path(slug): Path<String>) -> ApiResult {
    match app.pool.get().await?.execute("DELETE FROM blog_posts WHERE slug = $1", &[&slug]).await? {
        0 => Err(not_found("Post")),
        _ => Ok(StatusCode::NO_CONTENT.into_response()),
    }
}

// ---------- Tags ----------

#[derive(Deserialize)]
struct TagQuery {
    scope: Option<String>,
}

async fn list_tags(State(app): State<App>, headers: HeaderMap, Query(query): Query<TagQuery>) -> ApiResult {
    let all = query.scope.as_deref() == Some("all");
    if all && !app.auth.is_admin(&headers) {
        return Err(api_error(StatusCode::UNAUTHORIZED, "Unauthorized"));
    }
    let sql = "SELECT json_build_object('items', COALESCE(json_agg(json_build_object(
                 'slug', slug, 'name', name, 'postCount', post_count)), '[]'))::text
               FROM (
                 SELECT t.slug, t.name, COUNT(p.id) AS post_count
                 FROM blog_tags t
                 LEFT JOIN blog_post_tags pt ON pt.tag_id = t.id
                 LEFT JOIN blog_posts p ON p.id = pt.post_id AND ($1 OR p.status = 'published')
                 GROUP BY t.id
                 ORDER BY t.name
               ) q";
    Ok(raw_json(StatusCode::OK, app.pool.get().await?.query_one(sql, &[&all]).await?.get(0)))
}

async fn rename_tag(_: Admin, State(app): State<App>, Path(slug): Path<String>, body: Bytes) -> ApiResult {
    let name = text(&parse_json(&body)?["name"]).trim().to_string();
    let next_slug = slugify(&name);
    if next_slug.is_empty() {
        return Err(bad_request("Tag name must contain letters or numbers"));
    }

    let mut client = app.pool.get().await?;
    let tx = client.transaction().await?;
    let current = tx.query_opt("SELECT id::text FROM blog_tags WHERE slug = $1", &[&slug]).await?;
    let current: String = current.ok_or_else(|| not_found("Tag"))?.get(0);
    let target = tx
        .query_opt("SELECT id::text FROM blog_tags WHERE slug = $1 AND id <> $2::text::uuid", &[&next_slug, &current])
        .await?
        .map(|row| row.get::<_, String>(0));

    if let Some(target) = &target {
        // Renaming onto an existing tag merges the two.
        tx.execute(
            "INSERT INTO blog_post_tags (post_id, tag_id)
             SELECT post_id, $2::text::uuid FROM blog_post_tags WHERE tag_id = $1::text::uuid
             ON CONFLICT DO NOTHING",
            &[&current, target],
        )
        .await?;
        tx.execute("DELETE FROM blog_tags WHERE id = $1::text::uuid", &[&current]).await?;
    }
    let id = target.as_ref().unwrap_or(&current);
    tx.execute("UPDATE blog_tags SET slug = $2, name = $3 WHERE id = $1::text::uuid", &[id, &next_slug, &name]).await?;
    tx.commit().await?;

    let item = json!({ "item": { "slug": next_slug, "name": name, "merged": target.is_some() } });
    Ok(axum::Json(item).into_response())
}

async fn delete_tag(_: Admin, State(app): State<App>, Path(slug): Path<String>) -> ApiResult {
    match app.pool.get().await?.execute("DELETE FROM blog_tags WHERE slug = $1", &[&slug]).await? {
        0 => Err(not_found("Tag")),
        _ => Ok(StatusCode::NO_CONTENT.into_response()),
    }
}

// ---------- Home page sections ----------

async fn get_site(State(app): State<App>) -> ApiResult {
    let sql = concat!(
        "SELECT json_build_object('sections', COALESCE(json_object_agg(key, json_build_object(
           'data', data, 'updatedAt', ", iso!("updated_at"), ")), '{}'))::text FROM site_sections"
    );
    Ok(raw_json(StatusCode::OK, app.pool.get().await?.query_one(sql, &[]).await?.get(0)))
}

fn check_section(key: &str) -> Result<(), ApiError> {
    if SITE_SECTION_KEYS.contains(&key) { Ok(()) } else { Err(api_error(StatusCode::NOT_FOUND, "Unknown section")) }
}

async fn put_section(_: Admin, State(app): State<App>, Path(key): Path<String>, body: Bytes) -> ApiResult {
    check_section(&key)?;
    let input = parse_json(&body)?;
    if !input["data"].is_object() {
        return Err(bad_request("Section data must be an object"));
    }
    let data = input["data"].to_string();
    if data.len() > MAX_SECTION_BYTES {
        return Err(api_error(StatusCode::PAYLOAD_TOO_LARGE, "Section is too large"));
    }
    let sql = concat!(
        "INSERT INTO site_sections (key, data) VALUES ($1, $2::text::jsonb)
         ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
         RETURNING json_build_object('section', json_build_object(
           'key', key, 'data', data, 'updatedAt', ", iso!("updated_at"), "))::text"
    );
    Ok(raw_json(StatusCode::OK, app.pool.get().await?.query_one(sql, &[&key, &data]).await?.get(0)))
}

async fn delete_section(_: Admin, State(app): State<App>, Path(key): Path<String>) -> ApiResult {
    check_section(&key)?;
    app.pool.get().await?.execute("DELETE FROM site_sections WHERE key = $1", &[&key]).await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// ---------- App ----------

async fn health(State(app): State<App>) -> Response {
    let check = async { Ok::<_, ApiError>(app.pool.get().await?.simple_query("SELECT 1").await?) };
    match check.await {
        Ok(_) => axum::Json(json!({ "ok": true })).into_response(),
        Err(_) => {
            let body = json!({ "ok": false, "error": "Database connection failed" });
            (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(body)).into_response()
        }
    }
}

async fn session(_: Admin) -> Response {
    axum::Json(json!({ "ok": true })).into_response()
}

// axum answers an oversized body in plain text; the admin page expects JSON.
async fn explain_too_large(response: Response) -> Response {
    let is_json = response.headers().get(header::CONTENT_TYPE).is_some_and(|kind| kind.as_bytes().starts_with(b"application/json"));
    if response.status() == StatusCode::PAYLOAD_TOO_LARGE && !is_json {
        let message = "File or request is too large (images up to 6 MB, CV up to 10 MB)";
        return api_error(StatusCode::PAYLOAD_TOO_LARGE, message).into_response();
    }
    response
}

fn moved(request: &Request) -> Option<Redirect> {
    let header = |name: &str| request.headers().get(name)?.to_str().ok();
    let host = header("host")?;
    // Temporary on purpose: browsers must not remember it once something else lives at nblab.id.vn.
    if host == "nblab.id.vn" {
        return Some(Redirect::temporary(&format!("https://portfolio.nblab.id.vn{}", request.uri())));
    }
    // Cloudflare passes plain HTTP through; the admin password must never travel that way.
    (header("x-forwarded-proto") == Some("http"))
        .then(|| Redirect::permanent(&format!("https://{host}{}", request.uri())))
}

async fn canonical_url(request: Request, next: Next) -> Response {
    match moved(&request) {
        Some(redirect) => redirect.into_response(),
        None => next.run(request).await,
    }
}

fn router(app: App, cors_origins: &str) -> Router {
    let origins: Vec<_> = cors_origins.split(',').filter_map(|origin| origin.trim().parse().ok()).collect();
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::HEAD, Method::PUT, Method::PATCH, Method::POST, Method::DELETE])
        .allow_headers(AllowHeaders::mirror_request());

    Router::new()
        .route("/api/health", get(health))
        .route("/api/admin/login", post(auth::login))
        .route("/api/admin/session", get(session))
        .route("/api/blog/posts", get(list_posts).post(create_post))
        .route("/api/blog/posts/{slug}", get(get_post).put(update_post).delete(delete_post))
        .route("/api/blog/tags", get(list_tags))
        .route("/api/blog/tags/{slug}", patch(rename_tag).delete(delete_tag))
        .route("/api/site", get(get_site))
        .route("/api/site/{key}", put(put_section).delete(delete_section))
        .layer(DefaultBodyLimit::max(MAX_JSON_BYTES))
        .route("/api/admin/cv", get(files::list_cvs).post(files::upload_cv).layer(DefaultBodyLimit::max(files::CV_MAX_BYTES)))
        .route("/api/admin/cv/{name}", delete(files::delete_cv))
        .route(
            "/api/admin/uploads",
            get(files::list_images).post(files::upload_image).layer(DefaultBodyLimit::max(files::IMAGE_MAX_BYTES)),
        )
        .route("/api/admin/uploads/{name}", delete(files::delete_image))
        .route("/api/{*rest}", axum::routing::any(|| async { api_error(StatusCode::NOT_FOUND, "Not found") }))
        .route("/cv.pdf", get(files::active_cv))
        .fallback(files::serve)
        .layer(axum::middleware::map_response(explain_too_large))
        .layer(cors)
        .layer(axum::middleware::from_fn(canonical_url))
        .with_state(app)
}

fn var(name: &str, default: &str) -> String {
    env::var(name).ok().filter(|value| !value.is_empty()).unwrap_or_else(|| default.into())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if var("PGSSL", "") == "true" {
        return Err("PGSSL=true is not supported: this build talks to a local Postgres without TLS".into());
    }
    let database: tokio_postgres::Config = env::var("DATABASE_URL").map_err(|_| "DATABASE_URL is not set")?.parse()?;
    let manager = Manager::from_config(database, NoTls, ManagerConfig { recycling_method: RecyclingMethod::Fast });

    let app = Arc::new(AppState {
        pool: Pool::builder(manager).max_size(8).build()?,
        auth: Auth {
            api_key: var("ADMIN_API_KEY", ""),
            password_hash: var("ADMIN_PASSWORD_HASH", ""),
            token_secret: var("ADMIN_TOKEN_SECRET", ""),
            token_ttl_ms: var("ADMIN_TOKEN_TTL_HOURS", "12").parse::<u64>()? * 60 * 60 * 1000,
        },
        login_attempts: Default::default(),
        site_dir: var("SITE_DIR", "site").into(),
        upload_dir: var("UPLOAD_DIR", "uploads").into(),
    });
    let router = router(app, &var("CORS_ORIGINS", "https://lilkremxxxx.github.io,http://localhost:5500,http://127.0.0.1:5500"));

    let port: u16 = var("PORT", "8787").parse()?;
    // Localhost only: cloudflared is the single way in, which is what makes cf-connecting-ip trustworthy.
    let listener = tokio::net::TcpListener::bind((Ipv4Addr::LOCALHOST, port)).await?;
    println!("nblab-server listening on http://127.0.0.1:{port}");
    axum::serve(listener, router).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(body: Value, require_slug: bool) -> Result<PostInput, ApiError> {
        read_post_input(&Bytes::from(body.to_string()), require_slug)
    }

    #[test]
    fn redirects_to_the_canonical_url() {
        let target = |host: &str, proto: &str| {
            let request = Request::builder().uri("/blog/x?a=1").header("host", host).header("x-forwarded-proto", proto);
            let response = moved(&request.body(Default::default()).unwrap())?.into_response();
            let location = response.headers()[header::LOCATION].to_str().unwrap().to_owned();
            Some((response.status().as_u16(), location))
        };
        let url = "https://portfolio.nblab.id.vn/blog/x?a=1".to_owned();
        assert_eq!(target("nblab.id.vn", "https"), Some((307, url.clone())));
        assert_eq!(target("nblab.id.vn", "http"), Some((307, url.clone())));
        assert_eq!(target("portfolio.nblab.id.vn", "http"), Some((308, url)));
        assert_eq!(target("portfolio.nblab.id.vn", "https"), None);
        assert_eq!(target("blog-api.verbaa.pp.ua", "https"), None);
    }

    #[test]
    fn slugs() {
        assert_eq!(slugify("  LLM & RAG -- Systems! "), "llm-rag-systems");
        assert_eq!(slugify("***"), "");
    }

    #[test]
    fn rejects_bad_posts() {
        for (body, require_slug) in [
            (json!({ "title": "x", "slug": "Bad Slug" }), true),
            (json!({ "title": "x", "slug": "double--hyphen" }), true),
            (json!({ "title": "x" }), true),
            (json!({ "title": "  " }), false),
            (json!({ "title": "x", "status": "all" }), false),
            (json!({ "title": "x", "publishedAt": "tomorrow" }), false),
        ] {
            assert_eq!(input(body, require_slug).err().map(|error| error.0), Some(StatusCode::BAD_REQUEST));
        }
    }

    #[test]
    fn normalizes_posts_like_the_node_api() {
        let post = input(
            json!({
                "slug": "a-b", "title": " T ", "status": "published", "publishedAt": "2026-10-17T07:00:00+07:00",
                "readingTimeMinutes": "3.6", "tags": ["AI", " AI ", "", 7],
                "contentBlocks": [{ "type": "text", "data": { "b": 1, "a": 2 } }, { "type": "" }, null, { "type": "x", "id": 5, "data": [] }]
            }),
            true,
        )
        .ok()
        .unwrap();
        assert_eq!((post.title.as_str(), post.reading_time_minutes), ("T", 4));
        assert_eq!(post.published_at.as_deref(), Some("2026-10-17T00:00:00.000Z"));
        assert_eq!(post.tags, ["AI", "7"]);
        assert_eq!(
            post.content_blocks,
            r#"[{"id":"block-1","type":"text","data":{"b":1,"a":2}},{"id":"5","type":"x","data":{}}]"#
        );
        assert!(input(json!({ "title": "x", "status": "published" }), false).ok().unwrap().published_at.is_some());
        assert!(input(json!({ "title": "x" }), false).ok().unwrap().published_at.is_none());
    }
}
