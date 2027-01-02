// Masters from WaveLab: watches the mastering jobs' Dropbox folders for new renders in
// "03 Masters" and puts them on review.quiet.house (new tracks, or new versions of tracks that are
// already there), with one share link per project. Nothing is sent to a client from here: the CRM
// is told the link, and Dereck checks it and emails the client himself.
//
// This file has no Tauri code so it can be tested on its own (see the tests at the bottom).

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// The job subfolder WaveLab renders into (JOB_FOLDERS[2] in the CRM's lib/mastering.ts).
pub const MASTERS_FOLDER: &str = "03 Masters";
pub const REVIEW_SITE: &str = "https://review.quiet.house";
const AUDIO: &[&str] = &["wav", "aif", "aiff", "flac"];
/// A render counts as finished once no file in the job's masters folder changed for this long,
/// so a whole album renders before anything uploads.
pub const QUIET_SECS: u64 = 45;

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn mtime_secs(m: &fs::Metadata) -> u64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0)
}

// ---------- settings and what has already been handled ----------

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    /// The local copy of the Dropbox folder the CRM makes jobs in (DROPBOX_ROOT, "CLIENTS" by default).
    pub root: Option<PathBuf>,
    pub enabled: bool,
    /// path -> "size:mtime" of every render already uploaded or set aside.
    #[serde(default)]
    pub seen: HashMap<String, String>,
    /// job folder (relative to root) -> review-site project id.
    #[serde(default)]
    pub projects: HashMap<String, String>,
}

impl Saved {
    pub fn load(path: &Path) -> Saved {
        fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }
    pub fn save(&self, path: &Path) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(b) = serde_json::to_vec_pretty(self) {
            let tmp = path.with_extension("tmp");
            if fs::write(&tmp, b).is_ok() {
                let _ = fs::rename(tmp, path);
            }
        }
    }
}

// ---------- finding finished renders ----------

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Render {
    pub path: PathBuf,
    pub name: String,
    pub stamp: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Batch {
    /// The job folder relative to the root, e.g. "Band/2027-01 Record". Also the batch's id.
    pub folder: String,
    pub files: Vec<Render>,
}

fn is_audio(p: &Path) -> bool {
    let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    if name.starts_with('.') || name.starts_with('~') {
        return false;
    }
    p.extension().map(|e| AUDIO.contains(&e.to_string_lossy().to_lowercase().as_str())).unwrap_or(false)
}

/// Every "03 Masters" folder up to four levels under the root (root/Artist/Job/03 Masters).
fn masters_dirs(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            if !ft.is_dir() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            if name.eq_ignore_ascii_case(MASTERS_FOLDER) {
                out.push(e.path());
            } else if depth < 3 {
                stack.push((e.path(), depth + 1));
            }
        }
    }
    out.sort();
    out
}

/// Audio files in a masters folder and one level of subfolders under it.
fn audio_in(dir: &Path) -> Vec<(PathBuf, fs::Metadata)> {
    let mut out = Vec::new();
    let mut stack = vec![(dir.to_path_buf(), 0usize)];
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            let Ok(m) = e.metadata() else { continue };
            if m.is_dir() {
                if depth < 1 && !e.file_name().to_string_lossy().starts_with('.') {
                    stack.push((p, depth + 1));
                }
            } else if m.is_file() && m.len() > 0 && is_audio(&p) {
                out.push((p, m));
            }
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

fn rel(root: &Path, p: &Path) -> String {
    p.strip_prefix(root).unwrap_or(p).components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/")
}

/// Renders not handled yet, grouped by job, for jobs whose masters folder has been quiet for
/// `quiet` seconds. `last_sizes` carries file sizes between scans so a file still being written
/// (same mtime resolution, growing size) holds its job back.
pub fn scan(root: &Path, saved: &Saved, last_sizes: &mut HashMap<String, u64>, quiet: u64) -> Vec<Batch> {
    let now = now_secs();
    let mut batches = Vec::new();
    let mut sizes = HashMap::new();
    for dir in masters_dirs(root) {
        let Some(job) = dir.parent() else { continue };
        let files = audio_in(&dir);
        let mut fresh = Vec::new();
        let mut busy = false;
        for (p, m) in &files {
            let key = p.to_string_lossy().to_string();
            let mt = mtime_secs(m);
            let stamp = format!("{}:{}", m.len(), mt);
            if now.saturating_sub(mt) < quiet || last_sizes.get(&key).is_some_and(|s| *s != m.len()) || !last_sizes.contains_key(&key) {
                busy |= saved.seen.get(&key) != Some(&stamp);
            }
            sizes.insert(key.clone(), m.len());
            if saved.seen.get(&key) != Some(&stamp) {
                fresh.push(Render { path: p.clone(), name: p.file_name().unwrap().to_string_lossy().to_string(), stamp });
            }
        }
        if !fresh.is_empty() && !busy {
            batches.push(Batch { folder: rel(root, job), files: fresh });
        }
    }
    *last_sizes = sizes;
    batches
}

/// Marks every render under the root as handled, so choosing a folder doesn't upload old jobs.
pub fn mark_all_seen(root: &Path, saved: &mut Saved) {
    for dir in masters_dirs(root) {
        for (p, m) in audio_in(&dir) {
            saved.seen.insert(p.to_string_lossy().to_string(), format!("{}:{}", m.len(), mtime_secs(&m)));
        }
    }
}

// ---------- matching renders to tracks already on the review site ----------

const NOISE: &[&str] = &["master", "masters", "mastered", "final", "finals", "mix", "wav", "24bit", "16bit", "44k", "48k", "96k", "441", "48", "96", "24", "16"];

fn words(s: &str) -> Vec<String> {
    s.to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '\'' { c } else { ' ' })
        .collect::<String>()
        .replace('\'', "")
        .split_whitespace()
        .map(String::from)
        .collect()
}

fn is_version(w: &str) -> bool {
    let rest = w.strip_prefix("rev").or_else(|| w.strip_prefix('v')).or_else(|| w.strip_prefix('r'));
    matches!(rest, Some(r) if !r.is_empty() && r.chars().all(|c| c.is_ascii_digit())) || w == "version"
}

/// A song's name without track numbers, the artist, version tags or "master":
/// "03_Band Name_Song Title_MASTER_v2.wav" -> "song title".
pub fn song_key(file_or_track: &str, artist: &str) -> String {
    let stem = Path::new(file_or_track).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| file_or_track.to_string());
    let mut w = words(&stem);
    while w.first().is_some_and(|x| x.chars().all(|c| c.is_ascii_digit())) {
        w.remove(0);
    }
    let a = words(artist);
    if !a.is_empty() && w.len() > a.len() && w[..a.len()] == a[..] {
        w.drain(..a.len());
    }
    while w.len() > 1 && w.last().is_some_and(|x| NOISE.contains(&x.as_str()) || is_version(x)) {
        w.pop();
    }
    w.join(" ")
}

// ---------- review.quiet.house ----------

pub struct Review {
    base: String,
    http: reqwest::blocking::Client,
    password: String,
    signed_in: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Uploaded {
    pub share_url: String,
    pub project_url: String,
    pub new_tracks: Vec<String>,
    pub new_versions: Vec<String>,
}

fn id_str(v: &Value) -> Option<String> {
    match v {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// Ids go back the way they came: numbers as numbers, anything else as text.
fn id_json(id: &str) -> Value {
    if !id.is_empty() && id.len() < 16 && id.chars().all(|c| c.is_ascii_digit()) {
        id.parse::<u64>().map(Value::from).unwrap_or_else(|_| Value::from(id))
    } else {
        Value::from(id)
    }
}

fn text(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").trim().to_lowercase()
}

impl Review {
    pub fn new(base: &str, password: &str) -> Result<Review, String> {
        let http = reqwest::blocking::Client::builder()
            .cookie_store(true)
            .connect_timeout(Duration::from_secs(20))
            .timeout(Duration::from_secs(60 * 60))
            .user_agent("QuiethouseCRM-Mac")
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Review { base: base.trim_end_matches('/').to_string(), http, password: password.to_string(), signed_in: false })
    }

    fn url(&self, path: &str) -> String {
        format!("{}/api{}", self.base, path)
    }

    pub fn sign_in(&mut self) -> Result<(), String> {
        let r = self.http.post(self.url("/login")).json(&json!({ "password": self.password })).send().map_err(|e| format!("Couldn't reach the review site ({e})"))?;
        if r.status().is_success() {
            self.signed_in = true;
            return Ok(());
        }
        let status = r.status();
        let msg = r.json::<Value>().ok().and_then(|v| v.get("error").and_then(|e| e.as_str()).map(String::from));
        Err(match status.as_u16() {
            401 | 403 => "The review site didn't accept the password. Set it again under Masters from WaveLab.".into(),
            429 => "The review site is blocking sign-ins for a while after too many tries.".into(),
            _ => msg.unwrap_or_else(|| format!("The review site answered {status} to the sign-in")),
        })
    }

    fn send(&mut self, make: &dyn Fn(&reqwest::blocking::Client) -> Result<reqwest::blocking::RequestBuilder, String>) -> Result<Value, String> {
        if !self.signed_in {
            self.sign_in()?;
        }
        for attempt in 0..2 {
            let r = make(&self.http)?.send().map_err(|e| format!("Couldn't reach the review site ({e})"))?;
            let status = r.status();
            if status.as_u16() == 401 && attempt == 0 {
                self.sign_in()?;
                continue;
            }
            let body: Value = r.json().unwrap_or(Value::Null);
            if !status.is_success() {
                return Err(body.get("error").and_then(|e| e.as_str()).map(String::from).unwrap_or_else(|| format!("The review site answered {status}")));
            }
            return Ok(body);
        }
        Err("The review site keeps asking to sign in again".into())
    }

    fn get(&mut self, path: &str) -> Result<Value, String> {
        let u = self.url(path);
        self.send(&|h| Ok(h.get(&u)))
    }

    fn post(&mut self, path: &str, body: Value) -> Result<Value, String> {
        let u = self.url(path);
        self.send(&|h| Ok(h.post(&u).json(&body)))
    }

    /// The review project for this job: the one used last time, else one with the same title and
    /// artist, else a new one.
    pub fn project_for(&mut self, known: Option<&str>, title: &str, artist: &str) -> Result<String, String> {
        if let Some(id) = known {
            if self.get(&format!("/projects/{id}")).is_ok() {
                return Ok(id.to_string());
            }
        }
        let list = self.get("/projects")?;
        let (t, a) = (title.trim().to_lowercase(), artist.trim().to_lowercase());
        if let Some(arr) = list.get("projects").and_then(|p| p.as_array()) {
            let hit = arr.iter().find(|p| text(p, "name") == t && (a.is_empty() || text(p, "artist") == a));
            if let Some(id) = hit.and_then(|p| p.get("id")).and_then(id_str) {
                return Ok(id);
            }
        }
        let made = self.post("/projects", json!({ "name": title, "artist": artist, "clientId": null }))?;
        made.get("id").or_else(|| made.get("project").and_then(|p| p.get("id"))).and_then(id_str).ok_or_else(|| "The review site made the project but didn't say its id".into())
    }

    fn tracks(&mut self, project: &str) -> Result<Vec<(String, String)>, String> {
        let d = self.get(&format!("/projects/{project}"))?;
        let arr = d.get("tracks").or_else(|| d.get("project").and_then(|p| p.get("tracks"))).and_then(|t| t.as_array()).cloned().unwrap_or_default();
        Ok(arr.iter().filter_map(|t| Some((t.get("id").and_then(id_str)?, t.get("name").and_then(|n| n.as_str()).unwrap_or("").to_string()))).collect())
    }

    fn upload(&mut self, project: &str, files: &[&Render], track: Option<&str>) -> Result<(), String> {
        let u = self.url(&format!("/projects/{project}/upload"));
        let paths: Vec<PathBuf> = files.iter().map(|f| f.path.clone()).collect();
        let track = track.map(String::from);
        self.send(&|h| {
            let mut form = reqwest::blocking::multipart::Form::new();
            if let Some(t) = &track {
                form = form.text("trackId", t.clone());
            }
            for p in &paths {
                form = form.file("files", p).map_err(|e| format!("Couldn't read {} ({e})", p.display()))?;
            }
            Ok(h.post(&u).multipart(form))
        })
        .map(|_| ())
    }

    /// A project link with no passcode that never expires, reusing one that already exists.
    fn share(&mut self, project: &str) -> Result<String, String> {
        let list = self.get(&format!("/shares?projectId={}", urlencoding(project)))?;
        let now_ms = now_secs() as f64 * 1000.0;
        let usable = |s: &&Value| {
            let whole = s.get("trackId").map(|t| t.is_null()).unwrap_or(true);
            let revoked = ["revoked", "revokedAt", "disabled"].iter().any(|k| s.get(*k).is_some_and(|v| !v.is_null() && v != &Value::Bool(false)));
            let expired = s.get("expiresAt").and_then(|e| e.as_f64().or_else(|| e.as_str().and_then(|x| x.parse::<f64>().ok()))).is_some_and(|e| e < now_ms);
            let locked = s.get("hasPasscode").and_then(|v| v.as_bool()).unwrap_or(false);
            whole && !revoked && !expired && !locked && s.get("token").and_then(|t| t.as_str()).is_some()
        };
        let token = match list.get("shares").and_then(|s| s.as_array()).and_then(|a| a.iter().find(usable)) {
            Some(s) => s["token"].as_str().unwrap().to_string(),
            None => {
                let s = self.post("/shares", json!({ "projectId": id_json(project), "trackId": null, "label": "Client (from WaveLab)", "passcode": "", "expiresDays": 0, "allowDownload": false }))?;
                s.get("token").or_else(|| s.get("share").and_then(|x| x.get("token"))).and_then(|t| t.as_str()).map(String::from).ok_or("The review site made the link but didn't say its address")?
            }
        };
        Ok(format!("{}/s/{}", self.base, token))
    }

    /// Uploads a job's new renders: a file whose song is already a track becomes its next version,
    /// the rest become new tracks. Returns the project's share link.
    pub fn deliver(&mut self, project: &str, files: &[Render], artist: &str) -> Result<Uploaded, String> {
        let tracks = self.tracks(project)?;
        let mut by_key: HashMap<String, String> = HashMap::new();
        for (id, name) in &tracks {
            by_key.entry(song_key(name, artist)).or_insert_with(|| id.clone());
        }
        let mut used = HashSet::new();
        let (mut versions, mut new) = (Vec::new(), Vec::new());
        for f in files {
            match by_key.get(&song_key(&f.name, artist)) {
                Some(id) if used.insert(id.clone()) => versions.push((f, id.clone())),
                _ => new.push(f),
            }
        }
        for (f, id) in &versions {
            self.upload(project, &[f], Some(id))?;
        }
        if !new.is_empty() {
            self.upload(project, &new, None)?;
        }
        Ok(Uploaded {
            share_url: self.share(project)?,
            project_url: format!("{}/#/p/{}", self.base, project),
            new_tracks: new.iter().map(|f| f.name.clone()).collect(),
            new_versions: versions.iter().map(|(f, _)| f.name.clone()).collect(),
        })
    }
}

fn urlencoding(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn song_keys() {
        assert_eq!(song_key("03_Band Name_Song Title_MASTER_v2.wav", "Band Name"), "song title");
        assert_eq!(song_key("01 - Song Title (Master).wav", "Other"), "song title");
        assert_eq!(song_key("Song Title", "Band Name"), "song title");
        assert_eq!(song_key("02 Mix Tape Master 24bit 44k.aif", ""), "mix tape");
        assert_eq!(song_key("Final.wav", ""), "final");
        assert_eq!(song_key("Don't Stop_rev3.wav", ""), "dont stop");
    }

    #[test]
    fn scans_finished_jobs_only() {
        let root = std::env::temp_dir().join(format!("masters-test-{}", now_secs()));
        let job = root.join("Band/2027-01 Record/03 Masters");
        fs::create_dir_all(&job).unwrap();
        fs::write(job.join("01 Song.wav"), b"RIFF....").unwrap();
        fs::write(job.join(".hidden.wav"), b"x").unwrap();
        fs::write(job.join("notes.txt"), b"x").unwrap();
        let mut saved = Saved::default();
        let mut sizes = HashMap::new();
        // First sight: sizes unknown, so it waits one scan.
        assert!(scan(&root, &saved, &mut sizes, 0).is_empty());
        let b = scan(&root, &saved, &mut sizes, 0);
        assert_eq!(b.len(), 1);
        assert_eq!(b[0].folder, "Band/2027-01 Record");
        assert_eq!(b[0].files.len(), 1);
        // Still inside the quiet period: nothing yet.
        assert!(scan(&root, &saved, &mut sizes, 3600).is_empty());
        // Once handled it isn't offered again, until it's rendered again.
        mark_all_seen(&root, &mut saved);
        assert!(scan(&root, &saved, &mut sizes, 0).is_empty());
        fs::remove_dir_all(root).unwrap();
    }
}
