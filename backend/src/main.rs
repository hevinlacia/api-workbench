use std::{str::FromStr, sync::Arc, time::Instant};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
};
use reqwest::{
    Client, Method, Url,
    header::{HeaderMap, HeaderName, HeaderValue},
};
use serde::{Deserialize, Serialize};
use tower_http::{
    cors::{Any, CorsLayer},
    services::{ServeDir, ServeFile},
};

#[derive(Clone)]
struct AppState {
    client: Client,
}

type SharedState = Arc<AppState>;

#[derive(Debug, Deserialize)]
struct ExecuteRequest {
    method: String,
    url: String,
    #[serde(default)]
    headers: Vec<HeaderInput>,
    body: Option<String>,
    timeout_ms: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct HeaderInput {
    key: String,
    value: String,
    #[serde(default = "enabled_by_default")]
    enabled: bool,
}

#[derive(Debug, Serialize)]
struct ExecuteResponse {
    status: u16,
    status_text: String,
    duration_ms: u128,
    headers: Vec<HeaderOutput>,
    body: String,
    size_bytes: usize,
}

#[derive(Debug, Serialize)]
struct HeaderOutput {
    key: String,
    value: String,
}

#[derive(Debug, Serialize)]
struct ErrorResponse {
    message: String,
}

fn enabled_by_default() -> bool {
    true
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::limited(10))
        .build()?;

    let state = Arc::new(AppState { client });
    let frontend_dir = std::env::var("API_WORKBENCH_FRONTEND_DIR")
        .unwrap_or_else(|_| "../frontend/dist".to_string());
    let bind_addr =
        std::env::var("API_WORKBENCH_BIND").unwrap_or_else(|_| "127.0.0.1:8787".to_string());
    let static_files = ServeDir::new(&frontend_dir)
        .not_found_service(ServeFile::new(format!("{frontend_dir}/index.html")));

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/execute", post(execute_request))
        .fallback_service(static_files)
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        )
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(&bind_addr).await?;
    println!("API Workbench listening on http://{bind_addr}");
    axum::serve(listener, app).await?;

    Ok(())
}

fn should_skip_forward_header(key: &str) -> bool {
    matches!(
        key.to_ascii_lowercase().as_str(),
        "accept-encoding"
            | "connection"
            | "content-length"
            | "host"
            | "keep-alive"
            | "proxy-authenticate"
            | "proxy-authorization"
            | "te"
            | "trailer"
            | "transfer-encoding"
            | "upgrade"
    )
}

async fn health() -> &'static str {
    "ok"
}

async fn execute_request(
    State(state): State<SharedState>,
    Json(payload): Json<ExecuteRequest>,
) -> impl IntoResponse {
    match run_request(&state.client, payload).await {
        Ok(response) => (StatusCode::OK, Json(response)).into_response(),
        Err((status, message)) => (status, Json(ErrorResponse { message })).into_response(),
    }
}

async fn run_request(
    client: &Client,
    payload: ExecuteRequest,
) -> Result<ExecuteResponse, (StatusCode, String)> {
    let method = Method::from_bytes(payload.method.trim().as_bytes()).map_err(|_| {
        (
            StatusCode::BAD_REQUEST,
            format!("Unsupported HTTP method: {}", payload.method),
        )
    })?;

    let url = Url::parse(payload.url.trim())
        .map_err(|error| (StatusCode::BAD_REQUEST, format!("Invalid URL: {error}")))?;

    if !matches!(url.scheme(), "http" | "https") {
        return Err((
            StatusCode::BAD_REQUEST,
            "Only http:// and https:// URLs are supported".to_string(),
        ));
    }

    let mut headers = HeaderMap::new();
    for header in payload.headers.into_iter().filter(|header| header.enabled) {
        let key = header.key.trim();
        if should_skip_forward_header(key) {
            continue;
        }

        let name = HeaderName::from_str(key).map_err(|_| {
            (
                StatusCode::BAD_REQUEST,
                format!("Invalid request header name: {key}"),
            )
        })?;
        let value = HeaderValue::from_str(header.value.as_str()).map_err(|_| {
            (
                StatusCode::BAD_REQUEST,
                format!("Invalid value for request header: {key}"),
            )
        })?;
        headers.insert(name, value);
    }

    let timeout =
        std::time::Duration::from_millis(payload.timeout_ms.unwrap_or(30_000).clamp(500, 120_000));
    let mut request = client
        .request(method, url)
        .headers(headers)
        .timeout(timeout);

    if let Some(body) = payload.body {
        if !body.is_empty() {
            request = request.body(body);
        }
    }

    let started_at = Instant::now();
    let response = request
        .send()
        .await
        .map_err(|error| (StatusCode::BAD_GATEWAY, format!("Request failed: {error}")))?;

    let status = response.status();
    let headers = response
        .headers()
        .iter()
        .map(|(key, value)| HeaderOutput {
            key: key.as_str().to_string(),
            value: value.to_str().unwrap_or("<binary header>").to_string(),
        })
        .collect::<Vec<_>>();

    let body = response.text().await.map_err(|error| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read response body: {error}"),
        )
    })?;

    let size_bytes = body.as_bytes().len();

    Ok(ExecuteResponse {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("Unknown").to_string(),
        duration_ms: started_at.elapsed().as_millis(),
        headers,
        body,
        size_bytes,
    })
}
