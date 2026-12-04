//! Accès privé S3 compatible RustFS. Les clés secrètes ne quittent jamais le backend.
use crate::http::ApiError;
use chrono::Utc;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use std::{env, time::Duration};
use url::Url;

type HmacSha256 = Hmac<Sha256>;
pub struct Storage {
    endpoint: Url,
    bucket: String,
    region: String,
    access: String,
    secret: String,
    path_style: bool,
}
fn unavailable() -> ApiError {
    ApiError::new(503, "photo storage unavailable")
}
fn mac(key: &[u8], text: &str) -> Vec<u8> {
    let mut h = HmacSha256::new_from_slice(key).expect("HMAC key");
    h.update(text.as_bytes());
    h.finalize().into_bytes().to_vec()
}
fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn encode(text: &str) -> String {
    text.bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
                (b as char).to_string()
            } else {
                format!("%{b:02X}")
            }
        })
        .collect()
}
impl Storage {
    pub fn from_env() -> Result<Self, ApiError> {
        let get = |name| {
            env::var(name)
                .ok()
                .filter(|s| !s.is_empty())
                .ok_or_else(unavailable)
        };
        let endpoint = Url::parse(&get("S3_ENDPOINT")?).map_err(|_| unavailable())?;
        if !matches!(endpoint.scheme(), "https" | "http")
            || endpoint.host_str().is_none()
            || !endpoint.username().is_empty()
            || endpoint.password().is_some()
            || endpoint.query().is_some()
            || endpoint.fragment().is_some()
        {
            return Err(unavailable());
        }
        Ok(Self {
            endpoint,
            bucket: get("S3_BUCKET").unwrap_or_else(|_| "laut-app".into()),
            region: get("S3_REGION").unwrap_or_else(|_| "us-east-1".into()),
            access: get("S3_ACCESS_KEY_ID")?,
            secret: get("S3_SECRET_ACCESS_KEY")?,
            path_style: env::var("S3_FORCE_PATH_STYLE").map_or(true, |v| v != "false"),
        })
    }
    fn object_url(&self, key: &str) -> Result<Url, ApiError> {
        let mut u = self.endpoint.clone();
        if !self.path_style {
            let host = format!("{}.{}", self.bucket, u.host_str().ok_or_else(unavailable)?);
            u.set_host(Some(&host)).map_err(|_| unavailable())?;
        }
        let mut path = u.path_segments_mut().map_err(|_| unavailable())?;
        path.pop_if_empty();
        if self.path_style {
            path.push(&self.bucket);
        }
        for part in key.split('/') {
            path.push(part);
        }
        drop(path);
        Ok(u)
    }
    fn signing_key(&self, day: &str) -> Vec<u8> {
        let k = mac(format!("AWS4{}", self.secret).as_bytes(), day);
        let k = mac(&k, &self.region);
        let k = mac(&k, "s3");
        mac(&k, "aws4_request")
    }
    fn sign(
        &self,
        method: &str,
        u: &Url,
        query: &str,
        headers: &str,
        names: &str,
        payload: &str,
        stamp: &str,
    ) -> (String, String) {
        let scope = format!("{}/{}/s3/aws4_request", &stamp[..8], self.region);
        let canonical = format!(
            "{method}\n{}\n{query}\n{headers}\n{names}\n{payload}",
            u.path()
        );
        let text = format!(
            "AWS4-HMAC-SHA256\n{stamp}\n{scope}\n{}",
            hex(&Sha256::digest(canonical.as_bytes()))
        );
        (scope, hex(&mac(&self.signing_key(&stamp[..8]), &text)))
    }
    fn host(u: &Url) -> String {
        match u.port() {
            Some(p) => format!("{}:{p}", u.host_str().unwrap_or_default()),
            None => u.host_str().unwrap_or_default().into(),
        }
    }
    pub fn read_url(&self, key: &str) -> Result<String, ApiError> {
        let mut u = self.object_url(key)?;
        let stamp = Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
        let scope = format!("{}/{}/s3/aws4_request", &stamp[..8], self.region);
        let query = format!("X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential={}&X-Amz-Date={stamp}&X-Amz-Expires=300&X-Amz-SignedHeaders=host", encode(&format!("{}/{scope}", self.access)));
        let (_, signature) = self.sign(
            "GET",
            &u,
            &query,
            &format!("host:{}\n", Self::host(&u)),
            "host",
            "UNSIGNED-PAYLOAD",
            &stamp,
        );
        u.set_query(Some(&format!("{query}&X-Amz-Signature={signature}")));
        Ok(u.into())
    }
    pub fn put(&self, key: &str, bytes: &[u8]) -> Result<(), ApiError> {
        self.send("PUT", key, bytes)
    }
    pub fn delete(&self, key: &str) -> Result<(), ApiError> {
        self.send("DELETE", key, &[])
    }
    fn send(&self, method: &str, key: &str, bytes: &[u8]) -> Result<(), ApiError> {
        let u = self.object_url(key)?;
        let stamp = Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
        let hash = hex(&Sha256::digest(bytes));
        let names = "host;x-amz-content-sha256;x-amz-date";
        let headers = format!(
            "host:{}\nx-amz-content-sha256:{hash}\nx-amz-date:{stamp}\n",
            Self::host(&u)
        );
        let (scope, signature) = self.sign(method, &u, "", &headers, names, &hash, &stamp);
        let auth = format!(
            "AWS4-HMAC-SHA256 Credential={}/{scope}, SignedHeaders={names}, Signature={signature}",
            self.access
        );
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(30)))
            .max_redirects(0)
            .build()
            .into();
        let result = if method == "PUT" {
            agent
                .put(u.as_str())
                .header("Authorization", &auth)
                .header("x-amz-date", &stamp)
                .header("x-amz-content-sha256", &hash)
                .header("Content-Type", "image/jpeg")
                .header("Cache-Control", "private, max-age=300")
                .send(bytes)
        } else {
            agent
                .delete(u.as_str())
                .header("Authorization", &auth)
                .header("x-amz-date", &stamp)
                .header("x-amz-content-sha256", &hash)
                .call()
        };
        match result {
            Ok(response) if response.status().is_success() => Ok(()),
            _ => {
                eprintln!("S3 media operation failed");
                Err(unavailable())
            }
        }
    }
}
