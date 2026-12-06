// src-tauri/src/licensing.rs
//! BoltGrab licensing, handled by Dodo Payments.
//!
//! Dodo generates the license key and emails it when someone pays, enforces the activation limit (set on the
//! License Key entitlement in the Dodo dashboard: 2 PCs), and turns the key off on a refund or lost dispute. The app
//! only talks to Dodo's three public license endpoints, which need no API key:
//!   POST /licenses/activate    { license_key, name }                          -> 201 { id: "lki_...", customer, product }
//!   POST /licenses/validate    { license_key, license_key_instance_id }       -> 200 { valid }
//!   POST /licenses/deactivate  { license_key, license_key_instance_id }       -> 200
//! Docs: https://docs.dodopayments.com/features/license-keys
//!
//! Dodo's license endpoints work for EVERY merchant's keys, so activation checks that the key belongs to this
//! product (`DODO_PRODUCT_ID`), or a key bought for some other app would unlock BoltGrab.

use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::db::Db;

/// The Dodo product that sells BoltGrab Pro (`pdt_...`, Dodo dashboard > Products). A license key is accepted only if it
/// belongs to this product. Test-mode and live-mode products have different ids: put the LIVE one here for releases
/// (debug builds can override it with `FLOWGET_DODO_PRODUCT_ID`). While it is empty, activation refuses every key.
pub const DODO_PRODUCT_ID: &str = "pdt_0NtUNXJwvDMGQHlxEOyer";

/// Dodo's live API host (license keys bought for real). Test-mode keys live on https://test.dodopayments.com.
pub const DODO_LIVE_API: &str = "https://live.dodopayments.com";

pub const TRIAL_DURATION_SECS: u64 = 30 * 86400; // 30 Days

/// How long a license keeps working without Dodo confirming it. A genuine key is confirmed at activation and then
/// re-confirmed regularly while the PC is online, so honest users never notice; a PC that stays offline longer than this
/// drops back to the free mode until it connects again. Change here to taste.
pub const LICENSE_GRACE_SECS: u64 = 14 * 86400;

/// Mixed into the seal on the "last confirmed" stamp. It stops people editing the database to extend the grace
/// period; it cannot stop someone who patches the program itself (nothing running on their PC can).
const SEAL_SECRET: &[u8] = b"flowget-license-seal-v1/6c1e0a52b7f84d39a0b2c5e18f7d3a94";

/// The only plan: one payment, lifetime.
const LICENSE_TIER: &str = "lifetime";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrialAndLicenseStatus {
    pub is_licensed: bool,
    pub is_trial: bool,
    pub is_expired: bool,
    pub days_remaining: u32,
    pub trial_started_at: u64,
    pub max_connections: u32,
    pub turbo_mode_allowed: bool,
    pub media_download_allowed: bool,
    pub license_key: Option<String>,
    pub license_email: Option<String>,
    pub license_tier: Option<String>,
    /// Why the license stopped working on its own (refunded, or not confirmed for a while). Shown in the UI.
    #[serde(default)]
    pub license_notice: Option<String>,
}

fn current_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/// Decode hex string into byte vector
fn decode_hex(hex_str: &str) -> Result<Vec<u8>, String> {
    (0..hex_str.len())
        .step_by(2)
        .map(|i| {
            u8::from_str_radix(&hex_str[i..i + 2], 16)
                .map_err(|e| format!("Invalid hex character at {i}: {e}"))
        })
        .collect()
}

// ----------------- Multi-Location Trial Persistence -----------------

/// Path to redundant hidden machine seed file
fn get_machine_seed_file() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(|dir| PathBuf::from(dir).join("FlowGet").join(".sys_trial_seed"))
}

/// Read seed from file
fn read_file_seed() -> Option<u64> {
    let path = get_machine_seed_file()?;
    let content = fs::read_to_string(path).ok()?;
    let trimmed = content.trim();
    trimmed.parse::<u64>().ok()
}

/// Write seed to file
fn write_file_seed(ts: u64) {
    if let Some(path) = get_machine_seed_file() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(path, ts.to_string());
    }
}

/// Read seed from Windows Registry
#[cfg(target_os = "windows")]
fn read_registry_seed() -> Option<u64> {
    let output = crate::tools::hide_window(&mut Command::new("reg"))
        .args(["query", "HKCU\\Software\\FlowGet", "/v", "TrialSeed"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        if line.contains("TrialSeed") {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() >= 3 {
                return parts[2].parse::<u64>().ok();
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn read_registry_seed() -> Option<u64> {
    None
}

/// Write seed to Windows Registry
#[cfg(target_os = "windows")]
fn write_registry_seed(ts: u64) {
    let _ = crate::tools::hide_window(&mut Command::new("reg"))
        .args([
            "add",
            "HKCU\\Software\\FlowGet",
            "/v",
            "TrialSeed",
            "/t",
            "REG_SZ",
            "/d",
            &ts.to_string(),
            "/f",
        ])
        .output();
}

#[cfg(not(target_os = "windows"))]
fn write_registry_seed(_ts: u64) {}

/// Get securely established trial start timestamp using multi-location redundancy
pub async fn get_or_init_trial_start(db: &Db) -> u64 {
    let db_ts = db
        .get_setting("trial_started_at")
        .await
        .and_then(|s| s.parse::<u64>().ok());
    let file_ts = read_file_seed();
    let reg_ts = read_registry_seed();

    let mut timestamps = Vec::new();
    if let Some(ts) = db_ts {
        if ts > 0 {
            timestamps.push(ts);
        }
    }
    if let Some(ts) = file_ts {
        if ts > 0 {
            timestamps.push(ts);
        }
    }
    if let Some(ts) = reg_ts {
        if ts > 0 {
            timestamps.push(ts);
        }
    }

    if timestamps.is_empty() {
        // First install! Create fresh trial starting now
        let now = current_timestamp();
        let _ = db.set_setting("trial_started_at", &now.to_string()).await;
        write_file_seed(now);
        write_registry_seed(now);
        now
    } else {
        // Take the MINIMUM (oldest) timestamp detected across all stores to prevent rollback
        let oldest = *timestamps.iter().min().unwrap();

        // Self-heal any location that was deleted or tampered forward
        if db_ts != Some(oldest) {
            let _ = db.set_setting("trial_started_at", &oldest.to_string()).await;
        }
        if file_ts != Some(oldest) {
            write_file_seed(oldest);
        }
        if reg_ts != Some(oldest) {
            write_registry_seed(oldest);
        }

        oldest
    }
}

/// Evaluate current trial and license status
pub async fn get_status(db: &Db) -> TrialAndLicenseStatus {
    get_status_with(db).await
}

/// Settings the license decides. They change only through their own commands (which look at the license): letting
/// the generic `set_setting` write them would let anyone, from the webview or by editing the database, switch on
/// Turbo or 32 connections, or overwrite the license bookkeeping.
pub const PROTECTED_SETTINGS: &[&str] = &[
    "license_key",
    "license_instance_id",
    "license_email",
    "license_tier",
    "license_notice",
    "license_checked_at",
    "machine_id",
    "trial_started_at",
    "turbo_mode",
    "default_connections",
];

pub fn is_protected_setting(key: &str) -> bool {
    let k = key.trim();
    PROTECTED_SETTINGS.iter().any(|p| p.eq_ignore_ascii_case(k))
}

/// Gives the download engine the limits that the *verified* license allows (connection ceiling, Turbo permission).
/// The engine enforces them itself, so saved settings, restored downloads and any caller stay inside them. Call it at
/// start-up and whenever the license changes.
pub async fn enforce_on_engine(db: &Db, engine: &flowget_engine::Engine) -> TrialAndLicenseStatus {
    enforce_with(db, engine).await
}

async fn enforce_with(db: &Db, engine: &flowget_engine::Engine) -> TrialAndLicenseStatus {
    let st = get_status_with(db).await;
    engine.set_limits(st.max_connections, st.turbo_mode_allowed);
    st
}

async fn get_status_with(db: &Db) -> TrialAndLicenseStatus {
    let now = current_timestamp();
    let trial_start = 0u64;

    let saved_key: Option<String> = db.get_setting("license_key").await.filter(|k| !k.is_empty());
    let instance: Option<String> = db.get_setting("license_instance_id").await.filter(|k| !k.is_empty());
    let mut is_licensed = false;
    let mut needs_online_check = false;
    let mut needs_new_key = false;

    if let Some(ref key) = saved_key {
        if instance.is_some() {
            // A stored key is not enough: Dodo must have confirmed it on this PC within the grace period
            // (see LICENSE_GRACE_SECS). The stamp is sealed to this PC and key, so editing the database cannot fake it.
            if confirmed_recently(db, key, now).await {
                is_licensed = true;
            } else {
                needs_online_check = true;
            }
        } else {
            // A key from before licensing moved to Dodo (it was never activated with an instance id).
            needs_new_key = true;
        }
    }

    // Paid-only: there is no free trial. Without a license the app runs in
    // limited basic mode (2 connections, no Turbo, no media streams).
    let _ = now;
    let days_remaining = 0u32;
    let is_expired = !is_licensed;
    let is_trial = false;

    let max_connections = if is_licensed { 32 } else { 2 };
    let turbo_mode_allowed = is_licensed;
    let media_download_allowed = is_licensed;

    let license_email = if is_licensed { db.get_setting("license_email").await.filter(|e| !e.is_empty()) } else { None };
    let license_tier = if is_licensed { Some(LICENSE_TIER.to_string()) } else { None };

    TrialAndLicenseStatus {
        is_licensed,
        is_trial,
        is_expired,
        days_remaining,
        trial_started_at: trial_start,
        max_connections,
        turbo_mode_allowed,
        media_download_allowed,
        license_key: if is_licensed { saved_key } else { None },
        license_email,
        license_tier,
        license_notice: db.get_setting("license_notice").await.filter(|n| !n.is_empty()).or_else(|| {
            if needs_new_key {
                Some("BoltGrab licensing has moved to a new system. Enter the license key from your purchase email to continue.".to_string())
            } else {
                needs_online_check.then(|| {
                    "Your license could not be confirmed online for a while. Connect to the internet and it will be checked again automatically.".to_string()
                })
            }
        }),
    }
}

// ----------------- The sealed "last confirmed by the server" stamp -----------------

fn seal_hmac_key(machine_id: &str) -> ring::hmac::Key {
    let mut material = SEAL_SECRET.to_vec();
    material.extend_from_slice(machine_id.as_bytes());
    ring::hmac::Key::new(ring::hmac::HMAC_SHA256, &material)
}

/// `"<unix seconds>.<hmac hex>"`, bound to this license key and this PC.
fn seal_stamp(machine_id: &str, license_key: &str, ts: u64) -> String {
    let tag = ring::hmac::sign(&seal_hmac_key(machine_id), format!("{license_key}|{ts}").as_bytes());
    format!("{ts}.{}", to_hex(tag.as_ref()))
}

/// The time inside a stamp, only if the seal is genuine. Never panics on garbage from the database.
fn open_stamp(machine_id: &str, license_key: &str, value: &str) -> Option<u64> {
    let (ts_text, tag_hex) = value.trim().split_once('.')?;
    let ts = ts_text.parse::<u64>().ok()?;
    if tag_hex.len() != 64 || !tag_hex.is_ascii() {
        return None;
    }
    let tag = decode_hex(tag_hex).ok()?;
    ring::hmac::verify(&seal_hmac_key(machine_id), format!("{license_key}|{ts}").as_bytes(), &tag).ok()?;
    Some(ts)
}

/// Records "the server (or a fresh activation) vouched for this key now".
async fn stamp_confirmed(db: &Db, license_key: &str) {
    let id = machine_id(db).await;
    let _ = db.set_setting("license_checked_at", &seal_stamp(&id, license_key, current_timestamp())).await;
}

/// True when a genuine stamp for this key and PC is not in the future (a clock set back, or a stamp edited forward)
/// and not older than the grace period.
async fn confirmed_recently(db: &Db, license_key: &str, now: u64) -> bool {
    let id = machine_id(db).await;
    let Some(raw) = db.get_setting("license_checked_at").await else { return false };
    match open_stamp(&id, license_key, &raw) {
        Some(t) => t <= now + 300 && now.saturating_sub(t) <= LICENSE_GRACE_SECS,
        None => false,
    }
}

fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(target_os = "windows")]
fn windows_machine_guid() -> Option<String> {
    let out = crate::tools::hide_window(&mut Command::new("reg"))
        .args(["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"])
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .find(|l| l.contains("MachineGuid"))
        .and_then(|l| l.split_whitespace().last().map(str::to_string))
        .filter(|g| g.len() >= 8)
}

#[cfg(not(target_os = "windows"))]
fn windows_machine_guid() -> Option<String> {
    None
}

/// A stable, anonymous id for this PC: a hash of Windows' machine GUID (never sent as is), or a random id that is
/// remembered in the database when the GUID cannot be read.
async fn machine_id(db: &Db) -> String {
    if let Some(id) = db.get_setting("machine_id").await.filter(|s| s.len() >= 16) {
        return id;
    }
    let seed = windows_machine_guid().unwrap_or_else(|| {
        let mut b = [0u8; 16];
        let _ = ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut b);
        to_hex(&b)
    });
    let digest = ring::digest::digest(&ring::digest::SHA256, format!("flowget-machine:{seed}").as_bytes());
    let id = to_hex(digest.as_ref());
    let _ = db.set_setting("machine_id", &id).await;
    id
}

fn machine_name() -> String {
    std::env::var("COMPUTERNAME").ok().filter(|n| !n.trim().is_empty()).unwrap_or_else(|| "Windows PC".to_string())
}

// ----------------- Talking to Dodo: activation, validation, deactivation -----------------
//
// Only a clear answer from Dodo changes anything. Being offline, a timeout, a 5xx or a rate limit never takes a
// license away: the grace period simply keeps counting.

/// Where to call, and which product a key must belong to.
struct Endpoint {
    base: String,
    product_id: String,
}

/// In DEBUG builds `FLOWGET_LICENSE_API` (e.g. https://test.dodopayments.com, or a local fake) and
/// `FLOWGET_DODO_PRODUCT_ID` may point the app at a test setup. A release build ignores both: otherwise one
/// environment variable pointing at a fake server that always says "valid" would switch the checks off.
fn endpoint() -> Endpoint {
    #[allow(unused_mut)]
    let mut ep = Endpoint { base: DODO_LIVE_API.to_string(), product_id: DODO_PRODUCT_ID.to_string() };
    #[cfg(debug_assertions)]
    {
        let env = |k: &str| std::env::var(k).ok().map(|s| s.trim().trim_end_matches('/').to_string()).filter(|s| !s.is_empty());
        if let Some(b) = env("FLOWGET_LICENSE_API") {
            ep.base = b;
        }
        if let Some(p) = env("FLOWGET_DODO_PRODUCT_ID") {
            ep.product_id = p;
        }
    }
    ep
}

/// POST JSON, return the HTTP status and the parsed body, or None when Dodo could not be reached.
async fn post_json(base: &str, path: &str, body: serde_json::Value, secs: u64) -> Option<(u16, serde_json::Value)> {
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(secs)).build().ok()?;
    let resp = client.post(format!("{base}{path}")).json(&body).send().await.ok()?;
    let status = resp.status().as_u16();
    let json = resp.json::<serde_json::Value>().await.unwrap_or(serde_json::Value::Null);
    Some((status, json))
}

enum Activation {
    Done { instance_id: String, email: String },
    /// Dodo said no. Carries a message for the person.
    Refused(String),
    Unreachable,
}

async fn dodo_activate(ep: &Endpoint, key: &str) -> Activation {
    let Some((status, body)) = post_json(&ep.base, "/licenses/activate", serde_json::json!({ "license_key": key, "name": machine_name() }), 10).await else {
        return Activation::Unreachable;
    };
    match status {
        200 | 201 => {
            let instance_id = body.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let product = body.pointer("/product/product_id").and_then(|v| v.as_str()).unwrap_or("");
            let email = body.pointer("/customer/email").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if instance_id.is_empty() {
                return Activation::Unreachable;
            }
            // Dodo licenses every merchant's keys through these same endpoints: refuse keys for any other product, and give
            // the activation we just used back, so the key's owner does not lose a slot to us.
            if product != ep.product_id {
                let _ = post_json(&ep.base, "/licenses/deactivate", serde_json::json!({ "license_key": key, "license_key_instance_id": instance_id }), 4).await;
                return Activation::Refused("This license key is not for BoltGrab. Use the key from your BoltGrab purchase email.".to_string());
            }
            Activation::Done { instance_id, email }
        }
        403 => Activation::Refused("This license key is not active. It may have been refunded, turned off or expired. Contact support@boltgrab.online if you think this is a mistake.".to_string()),
        404 => Activation::Refused("That license key was not found. Check it for typos, or copy it again from your purchase email.".to_string()),
        422 => Activation::Refused("This key is already active on the maximum number of PCs. Open BoltGrab on one of them, use Deactivate in the License dialog, then try again.".to_string()),
        _ => Activation::Unreachable,
    }
}

enum Validity {
    Valid,
    /// Dodo answered and the key (or this PC's activation of it) is no longer good.
    Invalid,
    Unreachable,
}

async fn dodo_validate(base: &str, key: &str, instance_id: &str) -> Validity {
    let Some((status, body)) = post_json(base, "/licenses/validate", serde_json::json!({ "license_key": key, "license_key_instance_id": instance_id }), 8).await else {
        return Validity::Unreachable;
    };
    if status != 200 {
        return Validity::Unreachable;
    }
    match body.get("valid").and_then(|v| v.as_bool()) {
        Some(true) => Validity::Valid,
        Some(false) => Validity::Invalid,
        None => Validity::Unreachable,
    }
}

async fn clear_local_license(db: &Db) {
    for k in ["license_key", "license_instance_id", "license_email", "license_tier", "license_checked_at"] {
        let _ = db.set_setting(k, "").await;
    }
}

/// Activate a license key on this PC.
pub async fn activate_license(db: &Db, key: &str) -> Result<TrialAndLicenseStatus, String> {
    activate_license_with(db, key, &endpoint()).await
}

async fn activate_license_with(db: &Db, key: &str, ep: &Endpoint) -> Result<TrialAndLicenseStatus, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Enter your license key.".to_string());
    }
    if key.len() > 200 || key.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("That does not look like a license key. Copy it again from your purchase email.".to_string());
    }
    if ep.product_id.is_empty() {
        return Err("This build of BoltGrab is not set up for licensing yet. Please update the app or contact support@boltgrab.online.".to_string());
    }

    match dodo_activate(ep, key).await {
        Activation::Refused(msg) => Err(msg),
        // Unlike the old signed keys, a Dodo key can only be checked online.
        Activation::Unreachable => Err("Could not reach the license server. Check your internet connection and try again.".to_string()),
        Activation::Done { instance_id, email } => {
            stamp_confirmed(db, key).await;
            db.set_setting("license_key", key).await.map_err(|e| format!("Failed to save license: {e}"))?;
            db.set_setting("license_instance_id", &instance_id).await.map_err(|e| format!("Failed to save license: {e}"))?;
            db.set_setting("license_email", &email).await.map_err(|e| format!("Failed to save license metadata: {e}"))?;
            db.set_setting("license_tier", LICENSE_TIER).await.map_err(|e| format!("Failed to save license metadata: {e}"))?;
            let _ = db.set_setting("license_notice", "").await;
            Ok(get_status_with(db).await)
        }
    }
}

/// Deactivate current license (for moving it to another PC). Frees this PC's activation at Dodo when it can.
pub async fn deactivate_license(db: &Db) -> Result<TrialAndLicenseStatus, String> {
    deactivate_license_with(db, &endpoint()).await
}

async fn deactivate_license_with(db: &Db, ep: &Endpoint) -> Result<TrialAndLicenseStatus, String> {
    let key = db.get_setting("license_key").await.filter(|k| !k.is_empty());
    let instance = db.get_setting("license_instance_id").await.filter(|k| !k.is_empty());
    if let (Some(key), Some(instance)) = (key, instance) {
        // Best effort and quick: being offline must not stop the user from deactivating.
        let _ = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            post_json(&ep.base, "/licenses/deactivate", serde_json::json!({ "license_key": key, "license_key_instance_id": instance }), 4),
        )
        .await;
    }
    clear_local_license(db).await;
    let _ = db.set_setting("license_notice", "").await;
    Ok(get_status_with(db).await)
}

/// Asks Dodo again whether this PC's activation is still good. Returns true when the licensed state changed (taken
/// away, or restored), so the UI should refresh. Run at start-up and then every few hours.
pub async fn recheck_license(db: &Db) -> bool {
    recheck_with(db, &endpoint()).await
}

async fn recheck_with(db: &Db, ep: &Endpoint) -> bool {
    let Some(key) = db.get_setting("license_key").await.filter(|k| !k.is_empty()) else { return false };
    let Some(instance) = db.get_setting("license_instance_id").await.filter(|k| !k.is_empty()) else { return false };
    let before = get_status_with(db).await.is_licensed;
    match dodo_validate(&ep.base, &key, &instance).await {
        Validity::Invalid => {
            // Refunded, disputed, turned off in the dashboard, expired, or this PC was deactivated elsewhere.
            clear_local_license(db).await;
            let _ = db
                .set_setting("license_notice", "Your license is no longer valid. It may have been refunded, turned off, or deactivated on this PC. Enter a valid license key to continue.")
                .await;
            return true;
        }
        Validity::Valid => {
            stamp_confirmed(db, &key).await;
            let _ = db.set_setting("license_notice", "").await;
        }
        // Offline or a hiccup: nothing changes; the grace period keeps counting.
        Validity::Unreachable => {}
    }
    get_status_with(db).await.is_licensed != before
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    const PRODUCT: &str = "pdt_TEST";
    const KEY: &str = "DODO-TEST-KEY-0001";
    /// What Dodo answers to POST /licenses/activate for a key of our product.
    const ACTIVATED: &str = r#"{"id":"lki_123","license_key_id":"lic_1","name":"PC","business_id":"bus_1","created_at":"2026-01-01T00:00:00Z","customer":{"customer_id":"cus_1","name":"Me","email":"me@x.co"},"product":{"product_id":"pdt_TEST","name":"BoltGrab Pro"}}"#;
    const ACTIVATED_OTHER_PRODUCT: &str = r#"{"id":"lki_999","license_key_id":"lic_9","name":"PC","business_id":"bus_9","created_at":"2026-01-01T00:00:00Z","customer":{"customer_id":"cus_9","name":"Eve","email":"eve@x.co"},"product":{"product_id":"pdt_SOMEONE_ELSES_APP"}}"#;
    const VALID: &str = r#"{"valid":true}"#;
    const INVALID: &str = r#"{"valid":false}"#;

    fn ep(base: &str) -> Endpoint {
        Endpoint { base: base.to_string(), product_id: PRODUCT.to_string() }
    }

    /// A tiny fake Dodo: answers every request with `status`/`body` and remembers the request lines.
    async fn mock_server(status: u16, body: &'static str) -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let seen2 = seen.clone();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else { return };
                let seen = seen2.clone();
                tokio::spawn(async move {
                    let mut buf = Vec::new();
                    let mut tmp = [0u8; 2048];
                    // read headers, then the declared body
                    loop {
                        let n = sock.read(&mut tmp).await.unwrap_or(0);
                        if n == 0 {
                            break;
                        }
                        buf.extend_from_slice(&tmp[..n]);
                        let text = String::from_utf8_lossy(&buf).to_string();
                        if let Some(h) = text.find("\r\n\r\n") {
                            let len = text[..h]
                                .lines()
                                .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap_or(0)))
                                .unwrap_or(0);
                            if buf.len() >= h + 4 + len {
                                break;
                            }
                        }
                    }
                    let text = String::from_utf8_lossy(&buf).to_string();
                    seen.lock().unwrap().push(text.lines().next().unwrap_or("").to_string());
                    let reply = format!(
                        "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                    let _ = sock.write_all(reply.as_bytes()).await;
                });
            }
        });
        (base, seen)
    }

    async fn test_db() -> (Db, tempfile::TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let db = Db::open(&dir.path().join("t.db"), dir.path()).await.unwrap();
        (db, dir)
    }

    /// An address nothing listens on, so connecting fails at once.
    async fn dead_server() -> String {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = l.local_addr().unwrap();
        drop(l);
        format!("http://{addr}")
    }

    /// Cleared settings are stored as an empty string, so "gone" means missing or empty.
    async fn is_blank(db: &Db, key: &str) -> bool {
        db.get_setting(key).await.map_or(true, |v| v.is_empty())
    }

    /// A PC that has activated a genuine key.
    async fn activated() -> (Db, tempfile::TempDir) {
        let (db, d) = test_db().await;
        let (base, _s) = mock_server(201, ACTIVATED).await;
        activate_license_with(&db, KEY, &ep(&base)).await.unwrap();
        (db, d)
    }

    #[tokio::test]
    async fn activation_saves_the_license_the_instance_and_the_buyers_email() {
        let (base, seen) = mock_server(201, ACTIVATED).await;
        let (db, _d) = test_db().await;
        let st = activate_license_with(&db, &format!("  {KEY}  "), &ep(&base)).await.unwrap();
        assert!(st.is_licensed && st.license_email.as_deref() == Some("me@x.co") && st.license_tier.as_deref() == Some("lifetime"));
        assert_eq!(st.license_key.as_deref(), Some(KEY));
        assert_eq!(db.get_setting("license_instance_id").await.as_deref(), Some("lki_123"));
        assert!(db.get_setting("license_checked_at").await.is_some());
        assert!(seen.lock().unwrap()[0].starts_with("POST /licenses/activate"));
        let id = machine_id(&db).await;
        assert_eq!(id.len(), 64, "sha-256 hex");
        assert_eq!(id, machine_id(&db).await, "stable between calls");
    }

    #[tokio::test]
    async fn dodos_refusals_block_activation_with_a_clear_message_and_save_nothing() {
        for (code, needle) in [(403u16, "not active"), (404, "not found"), (422, "maximum number of PCs")] {
            let (base, _s) = mock_server(code, r#"{"message":"x"}"#).await;
            let (db, _d) = test_db().await;
            let err = activate_license_with(&db, KEY, &ep(&base)).await.unwrap_err();
            assert!(err.contains(needle), "HTTP {code}: {err}");
            assert!(!get_status_with(&db).await.is_licensed);
            assert!(db.get_setting("license_key").await.is_none(), "HTTP {code} must not save the key");
        }
    }

    #[tokio::test]
    async fn a_key_for_somebody_elses_app_is_refused_and_its_activation_handed_back() {
        let (base, seen) = mock_server(201, ACTIVATED_OTHER_PRODUCT).await;
        let (db, _d) = test_db().await;
        let err = activate_license_with(&db, KEY, &ep(&base)).await.unwrap_err();
        assert!(err.contains("not for BoltGrab"), "{err}");
        assert!(db.get_setting("license_key").await.is_none());
        assert!(seen.lock().unwrap().iter().any(|l| l.starts_with("POST /licenses/deactivate")), "the borrowed slot is freed");
    }

    #[tokio::test]
    async fn a_build_without_a_product_id_refuses_every_key_without_calling_dodo() {
        let (base, seen) = mock_server(201, ACTIVATED).await;
        let (db, _d) = test_db().await;
        let err = activate_license_with(&db, KEY, &Endpoint { base, product_id: String::new() }).await.unwrap_err();
        assert!(err.contains("not set up"), "{err}");
        assert!(seen.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn no_internet_or_a_dodo_hiccup_means_no_activation_not_a_free_license() {
        let (db, _d) = test_db().await;
        let err = activate_license_with(&db, KEY, &ep(&dead_server().await)).await.unwrap_err();
        assert!(err.contains("Could not reach"), "{err}");
        for code in [500u16, 502, 429] {
            let (base, _s) = mock_server(code, "{}").await;
            assert!(activate_license_with(&db, KEY, &ep(&base)).await.is_err(), "HTTP {code}");
        }
        assert!(!get_status_with(&db).await.is_licensed && db.get_setting("license_key").await.is_none());
    }

    #[tokio::test]
    async fn garbage_keys_are_rejected_before_anything_is_sent() {
        let (base, seen) = mock_server(201, ACTIVATED).await;
        let (db, _d) = test_db().await;
        for bad in ["", "   ", "two words", "tab\tinside", "nul\0byte", &"A".repeat(500)] {
            assert!(activate_license_with(&db, bad, &ep(&base)).await.is_err(), "accepted {:?}", bad.chars().take(20).collect::<String>());
        }
        assert!(seen.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn recheck_removes_a_refunded_license_and_explains_why() {
        let (db, _d) = activated().await;
        let (base, seen) = mock_server(200, INVALID).await;
        assert!(recheck_with(&db, &ep(&base)).await);
        let st = get_status_with(&db).await;
        assert!(!st.is_licensed);
        assert!(st.license_notice.unwrap().contains("no longer valid"));
        assert!(is_blank(&db, "license_key").await && is_blank(&db, "license_instance_id").await);
        assert!(seen.lock().unwrap()[0].starts_with("POST /licenses/validate"));
    }

    #[tokio::test]
    async fn recheck_keeps_the_license_when_offline_or_dodo_errors() {
        let (db, _d) = activated().await;
        assert!(!recheck_with(&db, &ep(&dead_server().await)).await);
        for code in [500u16, 502, 429, 404, 400, 422] {
            let (base, _s) = mock_server(code, r#"{"error":"x"}"#).await;
            assert!(!recheck_with(&db, &ep(&base)).await, "HTTP {code} must not remove a license");
        }
        let (odd, _s) = mock_server(200, r#"{"unexpected":true}"#).await;
        assert!(!recheck_with(&db, &ep(&odd)).await, "an answer without `valid` changes nothing");
        assert!(get_status_with(&db).await.is_licensed);
    }

    // ---- bypass attempts: every one of these must leave the app in free (limited) mode --------------------------

    fn test_engine() -> flowget_engine::Engine {
        let (tx, _rx) = tokio::sync::mpsc::unbounded_channel();
        flowget_engine::Engine::new(flowget_engine::EngineConfig::new(std::env::temp_dir()), tx)
    }

    /// What `lib.rs` does at start-up with whatever the database says.
    fn apply_saved_settings(engine: &flowget_engine::Engine, conns: &str, turbo: &str) {
        if let Ok(v) = conns.parse::<u32>() {
            engine.set_default_connections(v);
        }
        engine.set_turbo_mode(turbo == "1");
    }

    #[tokio::test]
    async fn editing_the_database_cannot_unlock_turbo_or_32_connections() {
        let (db, _d) = test_db().await;
        db.set_setting("turbo_mode", "1").await.unwrap();
        db.set_setting("default_connections", "32").await.unwrap();
        let engine = test_engine();
        let st = enforce_with(&db, &engine).await; // first, as in lib.rs
        apply_saved_settings(&engine, "32", "1");
        assert!(!st.is_licensed);
        assert!(!engine.turbo_mode(), "tampered turbo_mode=1 must not switch Turbo on");
        assert_eq!(engine.default_connections(), 2);
        assert_eq!(engine.connection_cap(), 2);
    }

    #[tokio::test]
    async fn a_key_written_straight_into_the_database_unlocks_nothing() {
        let (db, _d) = test_db().await;
        // Bypasses activate_license entirely: the attacker edits the settings table himself, with no sealed stamp.
        db.set_setting("license_key", "ANY-KEY-FROM-ANYWHERE").await.unwrap();
        db.set_setting("license_instance_id", "lki_fake").await.unwrap();
        db.set_setting("license_email", "pirate@x.co").await.unwrap();
        db.set_setting("license_tier", "lifetime").await.unwrap();
        let engine = test_engine();
        let st = enforce_with(&db, &engine).await;
        assert!(!st.is_licensed && st.license_key.is_none() && st.license_email.is_none());
        assert!(!st.turbo_mode_allowed && !st.media_download_allowed);
        assert_eq!(engine.connection_cap(), 2);
    }

    #[tokio::test]
    async fn garbage_license_values_in_the_database_are_free_mode() {
        for bad in ["", " ", "\0", "FG1.a.b.c", "DODO", &"A".repeat(100_000)] {
            for instance in ["", "lki_x"] {
                let (db, _d) = test_db().await;
                db.set_setting("license_key", bad).await.unwrap();
                db.set_setting("license_instance_id", instance).await.unwrap();
                let st = get_status_with(&db).await;
                assert!(!st.is_licensed, "accepted {:?} / {instance:?}", bad.chars().take(30).collect::<String>());
            }
        }
    }

    #[tokio::test]
    async fn an_old_fg1_key_in_the_database_is_free_mode_with_a_note_to_enter_the_new_key() {
        let (db, _d) = test_db().await;
        db.set_setting("license_key", "FG1.eyJrZXlJZCI6IngifQ.c2ln").await.unwrap();
        db.set_setting("license_email", "old@x.co").await.unwrap();
        let st = get_status_with(&db).await;
        assert!(!st.is_licensed && st.license_key.is_none());
        assert!(st.license_notice.unwrap().contains("new system"));
    }

    #[tokio::test]
    async fn a_refund_ends_pro_limits_in_the_engine_at_once() {
        let (db, _d) = activated().await;
        let engine = test_engine();
        enforce_with(&db, &engine).await;
        assert_eq!(engine.connection_cap(), 32);
        engine.set_turbo_mode(true);
        assert!(engine.turbo_mode());
        let (base, _s) = mock_server(200, INVALID).await;
        assert!(recheck_with(&db, &ep(&base)).await);
        enforce_with(&db, &engine).await;
        assert_eq!(engine.connection_cap(), 2);
        assert!(!engine.turbo_mode(), "Turbo must stop when the license is revoked");
    }

    #[tokio::test]
    async fn a_valid_license_unlocks_the_limits() {
        let (db, _d) = activated().await;
        let engine = test_engine();
        let st = enforce_with(&db, &engine).await;
        assert!(st.is_licensed && st.turbo_mode_allowed && st.media_download_allowed);
        assert_eq!(engine.connection_cap(), 32);
        engine.set_turbo_mode(true);
        assert!(engine.turbo_mode());
    }

    // ---- grace period and the sealed "last confirmed" stamp --------------------------------------------------

    const DAY: u64 = 86400;

    /// Writes a genuine (correctly sealed) stamp for `ts`, as the app itself would have at that time.
    async fn stamp_at(db: &Db, key: &str, ts: u64) {
        let id = machine_id(db).await;
        db.set_setting("license_checked_at", &seal_stamp(&id, key, ts)).await.unwrap();
    }

    #[tokio::test]
    async fn a_key_dodo_has_not_confirmed_stops_working_after_the_grace_period() {
        let (db, _d) = activated().await;
        let now = current_timestamp();
        stamp_at(&db, KEY, now - (LICENSE_GRACE_SECS - DAY)).await; // 1 day of grace left
        assert!(get_status_with(&db).await.is_licensed);
        stamp_at(&db, KEY, now - (LICENSE_GRACE_SECS + DAY)).await; // 1 day over
        let st = get_status_with(&db).await;
        assert!(!st.is_licensed && !st.turbo_mode_allowed && st.max_connections == 2);
        assert!(st.license_notice.unwrap().contains("internet"), "the user is told what to do");
        assert_eq!(db.get_setting("license_key").await.as_deref(), Some(KEY), "key kept, so going online fixes it");
    }

    #[tokio::test]
    async fn going_online_brings_an_expired_license_back() {
        let (db, _d) = activated().await;
        stamp_at(&db, KEY, current_timestamp() - 40 * DAY).await;
        assert!(!get_status_with(&db).await.is_licensed);
        let (base, _s) = mock_server(200, VALID).await;
        assert!(recheck_with(&db, &ep(&base)).await, "state changed, so the UI refreshes");
        let st = get_status_with(&db).await;
        assert!(st.is_licensed && st.license_notice.is_none());
    }

    #[tokio::test]
    async fn editing_the_stamp_in_the_database_does_not_extend_the_grace_period() {
        let (db, _d) = activated().await;
        let now = current_timestamp();
        let id = machine_id(&db).await;
        let old = now - (LICENSE_GRACE_SECS + 5 * DAY);
        stamp_at(&db, KEY, old).await;
        let sealed = db.get_setting("license_checked_at").await.unwrap();
        let tag = sealed.split_once('.').unwrap().1.to_string();
        let other_machine = seal_stamp("some-other-pc", KEY, now);
        let other_key = seal_stamp(&id, "SOME-OTHER-KEY", now);
        let future = seal_stamp(&id, KEY, now + 2 * DAY); // genuine seal, but from the future (clock games)
        for (why, forged) in [
            ("plain number", now.to_string()),
            ("old seal, new time", format!("{now}.{tag}")),
            ("seal copied from another PC", other_machine),
            ("seal made for another key", other_key),
            ("stamp from the future", future),
            ("empty", String::new()),
            ("garbage", "x.y".to_string()),
            ("non-ascii", format!("{now}.{}", "é".repeat(32))),
            ("huge", "9".repeat(100_000)),
        ] {
            db.set_setting("license_checked_at", &forged).await.unwrap();
            assert!(!get_status_with(&db).await.is_licensed, "accepted: {why}");
        }
    }

    #[tokio::test]
    async fn the_engine_loses_pro_limits_when_the_grace_period_runs_out() {
        let (db, _d) = activated().await;
        let engine = test_engine();
        enforce_with(&db, &engine).await;
        assert_eq!(engine.connection_cap(), 32);
        stamp_at(&db, KEY, current_timestamp() - (LICENSE_GRACE_SECS + DAY)).await;
        enforce_with(&db, &engine).await;
        assert_eq!(engine.connection_cap(), 2);
        assert!(!engine.turbo_mode());
    }

    #[test]
    fn license_bookkeeping_and_limit_settings_are_protected_from_the_generic_writer() {
        for k in ["license_key", "License_Key", "license_instance_id", " license_tier ", "LICENSE_EMAIL", "license_notice", "license_checked_at",
                  "machine_id", "trial_started_at", "turbo_mode", "TURBO_MODE", "default_connections"] {
            assert!(is_protected_setting(k), "{k}");
        }
        for k in ["theme", "language", "proxy", "download_dir", "auto_extract", ""] {
            assert!(!is_protected_setting(k), "{k}");
        }
    }

    #[tokio::test]
    async fn deactivate_frees_the_activation_at_dodo_and_works_offline() {
        let (db, _d) = test_db().await;
        let (base, seen) = mock_server(201, ACTIVATED).await;
        activate_license_with(&db, KEY, &ep(&base)).await.unwrap();
        let st = deactivate_license_with(&db, &ep(&base)).await.unwrap();
        assert!(!st.is_licensed);
        assert!(seen.lock().unwrap().iter().any(|l| l.starts_with("POST /licenses/deactivate")));
        assert!(is_blank(&db, "license_instance_id").await, "nothing left to reuse");

        activate_license_with(&db, KEY, &ep(&base)).await.unwrap();
        let st = deactivate_license_with(&db, &ep(&dead_server().await)).await.unwrap();
        assert!(!st.is_licensed, "offline deactivation still clears the local license");
    }
}
