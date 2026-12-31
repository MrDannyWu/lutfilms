# Security Policy

## Local-First Zero-Cloud Security Architecture

**LUTFILMS · 潜影台** is engineered around strict local data sovereignty:
- **Zero Cloud Upload & Zero Telemetry**: All camera RAW decoding, 81-band spectral solving, WebGL2 GPU grading, and ICC/PDF mastering run 100% offline on the user's local machine. No photos, EXIF metadata, or usage analytics are ever transmitted externally.
- **Loopback-Guarded Native OS Bridge**: Host filesystem dialog, Explorer/Finder reveal, window theme, and external URL endpoints (`/api/desktop/*` in [backend/app/desktop_bridge.py](./backend/app/desktop_bridge.py)) enforce strict loopback client verification (`127.0.0.1` / `::1`) and `https / http / mailto` protocol whitelisting, returning `HTTP 403` to non-loopback LAN requests.
- **Finite Float16 & Path Redaction Guards**: All `RGBA16F` GPU texture streams sanitize non-finite `NaN / Inf` values, and exported diagnostic logs (`GET /api/logs/export`) automatically redact local OS user home directory names.

---

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `2.7.x` (Latest AGPL-3.0 + Dual-Track Assets Release) | Yes |
| `2.6.x` (Historical Apache-2.0 Release) | Security upgrade to `2.7.0+` recommended |
| `< 2.6.0` | Upgrade to `2.7.0+` recommended |

---

## Reporting a Vulnerability

If you discover a security vulnerability (for example, in local loopback boundary validation, path traversal handling, or container EXIF/PNG chunk parsing), please **do not open a public GitHub issue** immediately.

Instead, report it privately via email to:
- **Maintainer**: DannyWu (`mrdanny1024@gmail.com`)
- **Subject**: `[LUTFILMS Security] <Brief Summary>`

Please include reproduction steps, affected OS/version, and impact analysis. We aim to acknowledge reports within 72 hours and ship a verified fix promptly.

