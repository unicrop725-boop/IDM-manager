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

/// The free trial: full Pro for this long from the first launch on a PC. After it, the activation screen returns
/// (see `get_status_with`). Change here to taste.
pub const TRIAL_DURATION_DAYS: u64 = 3;
pub const TRIAL_DURATION_SECS: u64 = TRIAL_DURATION_DAYS * 86400;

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

impl TrialAndLicenseStatus {
    /// Whether downloading is open on this PC: a confirmed license, or a free trial that has not run out.
    pub fn can_download(&self) -> bool {
        self.is_licensed || self.is_trial
    }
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
    if cfg!(test) {
        return None; // tests use only their own temporary database, never this PC's real seed
    }
    let path = get_machine_seed_file()?;
    let content = fs::read_to_string(path).ok()?;
    let trimmed = content.trim();
    trimmed.parse::<u64>().ok()
}

/// Write seed to file
fn write_file_seed(ts: u64) {
    if cfg!(test) {
        return;
    }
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
    if cfg!(test) {
        return None;
    }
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
    if cfg!(test) {
        return;
    }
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

/// The trial start to believe, given what each store holds: the OLDEST non-zero value (so deleting or editing one
/// store forward does not restart the trial), but never a moment in the future (a start edited forward would extend
/// the trial). `None` when no store holds a start, i.e. the first launch.
fn pick_trial_start(db_ts: Option<u64>, file_ts: Option<u64>, reg_ts: Option<u64>, now: u64) -> Option<u64> {
    let oldest = [db_ts, file_ts, reg_ts].into_iter().flatten().filter(|t| *t > 0).min()?;
    Some(if oldest > now + 300 { now } else { oldest })
}

/// The trial start, once per run of the program in release builds (three stores are read, one of them by starting
/// `reg.exe`, which is too slow to repeat on every status check). Tests skip the cache and the file/registry stores.
static TRIAL_START_CACHE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Get securely established trial start timestamp using multi-location redundancy
pub async fn get_or_init_trial_start(db: &Db) -> u64 {
    use std::sync::atomic::Ordering;
    if !cfg!(test) {
        let cached = TRIAL_START_CACHE.load(Ordering::Relaxed);
        if cached > 0 {
            return cached;
        }
    }

    let now = current_timestamp();
    let db_ts = db.get_setting("trial_started_at").await.and_then(|s| s.parse::<u64>().ok());
    let file_ts = read_file_seed();
    let reg_ts = read_registry_seed();

    // First launch: no store has a start yet, so the trial begins now. Otherwise believe the oldest one, and put it
    // back into any store that was deleted or edited, so all three agree again.
    let start = pick_trial_start(db_ts, file_ts, reg_ts, now).unwrap_or(now);
    if db_ts != Some(start) {
        let _ = db.set_setting("trial_started_at", &start.to_string()).await;
    }
    if file_ts != Some(start) {
        write_file_seed(start);
    }
    if reg_ts != Some(start) {
        write_registry_seed(start);
    }

    if !cfg!(test) {
        TRIAL_START_CACHE.store(start, Ordering::Relaxed);
    }
    start
}

/// The time to judge the trial by, or `None` when this PC's clock is earlier than a moment it was already seen at
/// inside the trial: someone set the date back to stretch the trial. While the clock is behind, the trial is off
/// (the activation screen asks for the right date); fixing the clock brings it straight back, so a legitimate clock
/// correction costs nothing. The "last seen" moment is saved sealed to this PC (editing the database cannot move it),
/// at most every 10 minutes, and only while the trial is running: a clock that wrongly jumps far ahead and is then
/// fixed must not end the trial for good.
async fn trial_clock(db: &Db, now: u64, trial_end: u64) -> Option<u64> {
    let id = machine_id(db).await;
    let seen = db
        .get_setting("trial_seen_at")
        .await
        .and_then(|v| open_stamp(&id, "trial", &v))
        .unwrap_or(0);
    if seen > now + 300 {
        return None;
    }
    if now < trial_end && now.saturating_sub(seen) >= 600 {
        let _ = db.set_setting("trial_seen_at", &seal_stamp(&id, "trial", now)).await;
    }
    Some(now)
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
    "trial_seen_at",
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
    get_status_at(db, current_timestamp()).await
}

/// `get_status_with` for a given wall-clock time (tests move the clock; the program always passes the real one).
async fn get_status_at(db: &Db, now: u64) -> TrialAndLicenseStatus {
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

    // Free trial: a PC without a license gets full Pro for TRIAL_DURATION_DAYS from its first launch. When it runs out
    // the activation screen comes back, and the limited mode below (2 connections, no Turbo, no media) applies.
    let mut is_trial = false;
    let mut trial_over = false;
    let mut clock_behind = false;
    let mut days_remaining = 0u32;
    let mut trial_start = 0u64;
    if !is_licensed {
        trial_start = get_or_init_trial_start(db).await;
        let trial_end = trial_start.saturating_add(TRIAL_DURATION_SECS);
        match trial_clock(db, now, trial_end).await {
            None => clock_behind = true,
            Some(t) if t < trial_end => {
                is_trial = true;
                days_remaining = (trial_end - t).div_ceil(86400) as u32;
            }
            Some(_) => trial_over = true,
        }
    }
    let is_expired = !is_licensed && !is_trial;

    let pro = is_licensed || is_trial;
    let max_connections = if pro { 32 } else { 2 };
    let turbo_mode_allowed = pro;
    let media_download_allowed = pro;

    let license_email = if is_licensed { db.get_setting("license_email").await.filter(|e| !e.is_empty()) } else { None };
    let license_tier = if is_licensed { Some(LICENSE_TIER.to_string()) } else { None };

    let license_notice = match db.get_setting("license_notice").await.filter(|n| !n.is_empty()) {
        Some(n) => Some(n),
        None if needs_new_key => Some("BoltGrab licensing has moved to a new system. Enter the license key from your purchase email to continue.".to_string()),
        None if needs_online_check => Some("Your license could not be confirmed online for a while. Connect to the internet and it will be checked again automatically.".to_string()),
        None if clock_behind => Some("Your PC's clock is earlier than it was before. Set the correct date and time to continue your free trial.".to_string()),
        None if trial_over => Some(format!("Your {TRIAL_DURATION_DAYS}-day free trial has ended. Enter your license key, or buy BoltGrab Pro, to keep downloading.")),
        None => None,
    };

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
        license_notice,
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

    /// A PC whose free trial ended long ago: the "no license" state most tests are about (limited mode, activation gate).
    async fn test_db() -> (Db, tempfile::TempDir) {
        let (db, dir) = fresh_db().await;
        db.set_setting("trial_started_at", &(current_timestamp() - 10 * 86400).to_string()).await.unwrap();
        (db, dir)
    }

    /// A PC on its first launch: nothing stored yet, so the trial starts the first time the status is read.
    async fn fresh_db() -> (Db, tempfile::TempDir) {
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

    /// "I entered the key, closed the app, opened it again and had to enter it again": the license must come back
    /// from the database file after a restart, with no network (and with Dodo failing) at start-up.
    #[tokio::test]
    async fn an_activated_license_survives_closing_and_reopening_the_app() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("flowget.db");
        {
            let db = Db::open(&path, dir.path()).await.unwrap();
            let (base, _s) = mock_server(201, ACTIVATED).await;
            assert!(activate_license_with(&db, KEY, &ep(&base)).await.unwrap().is_licensed);
            drop(db);
        }
        for round in 1..=3 {
            let db = Db::open(&path, dir.path()).await.unwrap();
            let st = get_status_with(&db).await;
            assert!(st.is_licensed, "restart {round}: the license was lost");
            assert_eq!(st.license_key.as_deref(), Some(KEY));
            assert_eq!(st.license_email.as_deref(), Some("me@x.co"));
            // The start-up re-check with no internet must not remove it either.
            assert!(!recheck_with(&db, &ep(&dead_server().await)).await);
            assert!(get_status_with(&db).await.is_licensed, "restart {round}: lost after the re-check");
            drop(db);
        }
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
                  "machine_id", "trial_started_at", "trial_seen_at", "turbo_mode", "TURBO_MODE", "default_connections"] {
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

    // ---- the free trial ------------------------------------------------------------------------------------------

    /// Starts a trial that began at `start` (what the first launch would have stored).
    async fn trial_began_at(db: &Db, start: u64) {
        db.set_setting("trial_started_at", &start.to_string()).await.unwrap();
    }

    #[tokio::test]
    async fn a_new_install_gets_a_three_day_trial_with_pro_limits() {
        let (db, _d) = fresh_db().await;
        let before = current_timestamp();
        let st = get_status_with(&db).await;
        assert!(st.is_trial && !st.is_licensed && !st.is_expired && st.can_download());
        assert_eq!(st.days_remaining, 3);
        assert!(st.max_connections == 32 && st.turbo_mode_allowed && st.media_download_allowed);
        assert!(st.license_key.is_none() && st.license_notice.is_none());
        assert!(st.trial_started_at >= before && st.trial_started_at <= current_timestamp());
        assert_eq!(db.get_setting("trial_started_at").await.unwrap(), st.trial_started_at.to_string(), "the start is remembered");

        let engine = test_engine();
        enforce_with(&db, &engine).await;
        assert_eq!(engine.connection_cap(), 32);
        engine.set_turbo_mode(true);
        assert!(engine.turbo_mode(), "Turbo works during the trial");
    }

    #[tokio::test]
    async fn the_trial_start_does_not_move_when_the_app_is_opened_again() {
        let (db, _d) = fresh_db().await;
        let first = get_status_with(&db).await.trial_started_at;
        for _ in 0..3 {
            assert_eq!(get_status_with(&db).await.trial_started_at, first);
        }
    }

    #[tokio::test]
    async fn the_trial_counts_down_and_ends_after_exactly_three_days() {
        let t0 = 1_700_000_000u64;
        for (elapsed, days, trial) in [
            (0, 3, true),
            (DAY - 100, 3, true),
            (DAY + 10, 2, true),
            (2 * DAY + 10, 1, true),
            (3 * DAY - 60, 1, true),
            (3 * DAY, 0, false),
            (3 * DAY + 1, 0, false),
            (30 * DAY, 0, false),
        ] {
            let (db, _d) = fresh_db().await;
            trial_began_at(&db, t0).await;
            let st = get_status_at(&db, t0 + elapsed).await;
            assert_eq!(st.is_trial, trial, "{elapsed}s in");
            assert_eq!(st.days_remaining, days, "{elapsed}s in");
            assert_eq!(st.can_download(), trial);
            assert_eq!(st.is_expired, !trial);
            assert_eq!(st.max_connections, if trial { 32 } else { 2 }, "{elapsed}s in");
            assert_eq!(st.turbo_mode_allowed || st.media_download_allowed, trial, "{elapsed}s in");
        }
    }

    #[tokio::test]
    async fn when_the_trial_ends_the_gate_says_so_and_the_engine_drops_to_basic() {
        let (db, _d) = test_db().await; // trial ended 10 days ago
        let st = get_status_with(&db).await;
        assert!(!st.is_trial && st.is_expired && !st.can_download());
        let notice = st.license_notice.unwrap();
        assert!(notice.contains("3-day free trial has ended"), "{notice}");
        let engine = test_engine();
        engine.set_turbo_mode(true);
        enforce_with(&db, &engine).await;
        assert_eq!(engine.connection_cap(), 2);
        assert!(!engine.turbo_mode());
    }

    #[tokio::test]
    async fn a_license_replaces_the_trial_and_survives_its_end() {
        let (db, _d) = fresh_db().await;
        assert!(get_status_with(&db).await.is_trial);
        let (base, _s) = mock_server(201, ACTIVATED).await;
        let st = activate_license_with(&db, KEY, &ep(&base)).await.unwrap();
        assert!(st.is_licensed && !st.is_trial && !st.is_expired && st.days_remaining == 0 && st.can_download());
        // Long after the trial would have ended the license still opens everything.
        let st = get_status_at(&db, current_timestamp() + 5 * DAY - 1).await;
        assert!(st.is_licensed && st.max_connections == 32 && st.license_notice.is_none());
        // Deactivating after the trial's end leaves no trial to fall back on.
        deactivate_license_with(&db, &ep(&base)).await.unwrap();
        let st = get_status_at(&db, current_timestamp() + 5 * DAY).await;
        assert!(!st.is_licensed && !st.is_trial && st.is_expired);
    }

    #[tokio::test]
    async fn setting_the_clock_back_does_not_extend_the_trial() {
        let t0 = 1_700_000_000u64;
        let (db, _d) = fresh_db().await;
        trial_began_at(&db, t0).await;
        let st = get_status_at(&db, t0 + 2 * DAY).await; // day 2: the PC is seen here
        assert!(st.is_trial && st.days_remaining == 1);
        // The user sets the date back to day 0 (or day 1): no trial while the clock is behind.
        for back in [t0, t0 + DAY, t0 + 2 * DAY - 400] {
            let st = get_status_at(&db, back).await;
            assert!(!st.is_trial && !st.can_download() && st.max_connections == 2, "clock at {back}");
            assert!(st.license_notice.unwrap().contains("clock"));
        }
        // Setting it right again brings the rest of the trial back, no more and no less.
        let st = get_status_at(&db, t0 + 2 * DAY + 60).await;
        assert!(st.is_trial && st.days_remaining == 1);
        assert!(!get_status_at(&db, t0 + 3 * DAY).await.is_trial, "the end date did not move");
    }

    #[tokio::test]
    async fn a_clock_that_jumped_ahead_and_was_fixed_does_not_end_the_trial() {
        let t0 = 1_700_000_000u64;
        let (db, _d) = fresh_db().await;
        trial_began_at(&db, t0).await;
        assert!(!get_status_at(&db, t0 + 400 * DAY).await.is_trial, "the clock says the trial is long over");
        let st = get_status_at(&db, t0 + DAY).await;
        assert!(st.is_trial && st.days_remaining == 2, "back to the real date: the trial is still there");
    }

    #[tokio::test]
    async fn the_last_seen_moment_cannot_be_forged_in_the_database() {
        let t0 = 1_700_000_000u64;
        let id = {
            let (db, _d) = fresh_db().await;
            machine_id(&db).await
        };
        for (why, forged) in [
            ("plain far-future number", (t0 + 90 * DAY).to_string()),
            ("seal from another PC", seal_stamp("some-other-pc", "trial", t0 + 90 * DAY)),
            ("seal for another purpose", seal_stamp(&id, "SOME-KEY", t0 + 90 * DAY)),
            ("garbage", "x.y".to_string()),
            ("huge", "9".repeat(100_000)),
        ] {
            let (db, _d) = fresh_db().await;
            trial_began_at(&db, t0).await;
            db.set_setting("trial_seen_at", &forged).await.unwrap();
            // A forged "seen" must not switch the trial off (that would be a way to lock someone out) ...
            let st = get_status_at(&db, t0 + DAY).await;
            assert!(st.is_trial, "forged value accepted: {why}");
        }
    }

    #[test]
    fn the_oldest_trial_start_wins_and_a_start_in_the_future_is_not_believed() {
        let now = 1_700_000_000u64;
        assert_eq!(pick_trial_start(None, None, None, now), None, "first launch");
        assert_eq!(pick_trial_start(Some(now - 100), None, None, now), Some(now - 100));
        assert_eq!(pick_trial_start(Some(now - 100), Some(now - 5 * DAY), Some(now - 9), now), Some(now - 5 * DAY), "a deleted or reset store cannot restart the trial");
        assert_eq!(pick_trial_start(Some(0), None, Some(now - 50), now), Some(now - 50), "zero means empty");
        assert_eq!(pick_trial_start(Some(now + 30 * DAY), Some(now + 30 * DAY), None, now), Some(now), "edited forward: no longer trial");
        assert_eq!(pick_trial_start(Some(now + 200), None, None, now), Some(now + 200), "a few minutes of clock skew is fine");
    }

    #[tokio::test]
    async fn a_trial_start_edited_into_the_future_is_pulled_back_to_now() {
        let (db, _d) = fresh_db().await;
        let now = current_timestamp();
        trial_began_at(&db, now + 30 * DAY).await;
        let st = get_status_with(&db).await;
        assert!(st.trial_started_at <= current_timestamp(), "start must not stay in the future");
        assert_eq!(st.days_remaining, 3, "still just three days, not thirty-three");
        assert_eq!(db.get_setting("trial_started_at").await.unwrap(), st.trial_started_at.to_string(), "the store is repaired");
    }

    #[tokio::test]
    async fn a_trial_that_started_in_an_older_build_is_not_restarted() {
        let (db, _d) = fresh_db().await;
        trial_began_at(&db, current_timestamp() - 2 * DAY - 3600).await;
        let st = get_status_with(&db).await;
        assert!(st.is_trial && st.days_remaining == 1);
    }
}
