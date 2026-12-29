"""Zero-server-cost dual-source update checker and built-in CHANGELOG.md parser for LUTFILMS."""

from __future__ import annotations

import json
import os
import platform
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .runtime_paths import get_bundle_root
from .version import APP_VERSION

DEFAULT_PRIMARY_MANIFEST_URL = "https://www.lutfilms.com/releases/latest.json"
DEFAULT_GITHUB_RELEASE_API_URL = "https://api.github.com/repos/MrDannyWu/lutfilms/releases/latest"
DEFAULT_DOWNLOAD_PAGE_URL = "https://github.com/MrDannyWu/lutfilms/releases"


def parse_semver_tuple(version_str: str) -> tuple[int, int, int]:
    """Extract (major, minor, patch) integers from a SemVer tag such as 'v2.3.0' or '2.3.0-rc1'."""
    cleaned = (version_str or "").strip().lstrip("vV")
    match = re.match(r"^(\d+)(?:\.(\d+))?(?:\.(\d+))?", cleaned)
    if not match:
        return (0, 0, 0)
    major = int(match.group(1) or 0)
    minor = int(match.group(2) or 0)
    patch = int(match.group(3) or 0)
    return (major, minor, patch)


def compare_semver(ver_a: str, ver_b: str) -> int:
    """Return -1 if ver_a < ver_b, 0 if equal, +1 if ver_a > ver_b."""
    ta = parse_semver_tuple(ver_a)
    tb = parse_semver_tuple(ver_b)
    if ta < tb:
        return -1
    if ta > tb:
        return 1
    return 0


def find_changelog_file() -> Path | None:
    """Locate CHANGELOG.md in frozen bundle root (`sys._MEIPASS`) or repository root."""
    candidates = [
        get_bundle_root() / "CHANGELOG.md",
        Path(__file__).resolve().parents[2] / "CHANGELOG.md",
    ]
    for cand in candidates:
        if cand.is_file():
            return cand
    return None


def parse_changelog_markdown(markdown_text: str) -> list[dict[str, Any]]:
    """Parse Keep-a-Changelog style `CHANGELOG.md` into structured release records."""
    releases: list[dict[str, Any]] = []
    cur_release: dict[str, Any] | None = None
    cur_section: dict[str, Any] | None = None

    header_re = re.compile(r"^##\s+\[([^\]]+)\](?:\s*-\s*(\S+))?")
    section_re = re.compile(r"^###\s+(.+)$")

    for raw_line in (markdown_text or "").splitlines():
        line = raw_line.rstrip()
        stripped = line.strip()
        if not stripped or stripped == "---":
            continue

        m_rel = header_re.match(stripped)
        if m_rel:
            cur_release = {
                "version": m_rel.group(1).strip(),
                "date": (m_rel.group(2) or "").strip(),
                "sections": [],
            }
            releases.append(cur_release)
            cur_section = None
            continue

        if cur_release is None:
            continue

        m_sec = section_re.match(stripped)
        if m_sec:
            cur_section = {
                "title": m_sec.group(1).strip(),
                "items": [],
            }
            cur_release["sections"].append(cur_section)
            continue

        if stripped.startswith("- "):
            item_text = stripped[2:].strip()
            item_text = re.sub(r"\*\*([^*]+)\*\*", r"\1", item_text)
            item_text = re.sub(r"`([^`]+)`", r"\1", item_text)
            if cur_section is None:
                cur_section = {"title": "Highlights", "items": []}
                cur_release["sections"].append(cur_section)
            # Top-level bullet vs nested sub-bullet
            indent = len(line) - len(line.lstrip(" "))
            if indent >= 2 and cur_section["items"]:
                cur_section["items"][-1] = f"{cur_section['items'][-1]} {item_text}"
            else:
                cur_section["items"].append(item_text)

    return releases


def load_builtin_changelog(limit: int = 20) -> dict[str, Any]:
    """Load and parse the bundled CHANGELOG.md file."""
    path = find_changelog_file()
    if path is None:
        return {
            "currentVersion": APP_VERSION,
            "available": False,
            "releases": [],
        }
    text = path.read_text(encoding="utf-8", errors="replace")
    parsed = parse_changelog_markdown(text)
    return {
        "currentVersion": APP_VERSION,
        "available": True,
        "releases": parsed[: max(1, int(limit))],
    }


def _detect_macos_arch() -> str:
    """Return 'arm64' on Apple Silicon Macs and 'x86_64' on 64-bit Intel Macs."""
    mach = (platform.machine() or "").strip().lower()
    if mach in ("arm64", "aarch64"):
        return "arm64"
    return "x86_64"


def _resolve_manifest_download_url(raw: dict[str, Any], release_url: str) -> str:
    """Pick the matching 64-bit installer URL from a `latest.json` static manifest."""
    default_dl = str(raw.get("downloadUrl") or raw.get("url") or release_url).strip()
    downloads = raw.get("downloads")
    is_mac = sys.platform == "darwin"

    if isinstance(downloads, dict):
        if is_mac:
            mac_key = "macos_arm64" if _detect_macos_arch() == "arm64" else "macos_x86_64"
            cand = str(downloads.get(mac_key) or downloads.get("macos") or "").strip()
            if cand:
                return cand
        else:
            cand = str(downloads.get("windows_x64") or downloads.get("windows") or "").strip()
            if cand:
                return cand

    if is_mac and default_dl.lower().endswith((".exe", ".msi")):
        return release_url
    if not is_mac and default_dl.lower().endswith((".dmg", ".pkg")):
        return release_url
    return default_dl or release_url


def _select_github_release_asset_url(assets: list[Any], fallback_url: str) -> str:
    """Select the exact OS & 64-bit CPU architecture installer from GitHub Releases assets."""
    is_mac = sys.platform == "darwin"
    if is_mac:
        mac_arch = _detect_macos_arch()
        arm_tokens = ("arm64", "aarch64", "apple-silicon", "applesilicon")
        intel_tokens = ("x86_64", "x64", "amd64", "intel")
        target_tokens = arm_tokens if mac_arch == "arm64" else intel_tokens
        opposite_tokens = intel_tokens if mac_arch == "arm64" else arm_tokens

        arch_dmg = ""
        universal_dmg = ""
        generic_dmg = ""
        any_dmg = ""
        mac_zip = ""

        for asset in assets:
            if not isinstance(asset, dict):
                continue
            burl = str(asset.get("browser_download_url") or "").strip()
            name_low = str(asset.get("name") or "").lower()
            if not burl:
                continue
            if name_low.endswith((".dmg", ".pkg")):
                if not any_dmg:
                    any_dmg = burl
                if any(tok in name_low for tok in target_tokens):
                    arch_dmg = burl
                    break
                if "universal" in name_low and not universal_dmg:
                    universal_dmg = burl
                elif not any(tok in name_low for tok in opposite_tokens) and not generic_dmg:
                    generic_dmg = burl
            elif name_low.endswith(".zip") and ("mac" in name_low or "darwin" in name_low or "osx" in name_low):
                if any(tok in name_low for tok in target_tokens) or not mac_zip:
                    mac_zip = burl

        return arch_dmg or universal_dmg or generic_dmg or any_dmg or mac_zip or fallback_url

    win_x64_exe = ""
    any_exe = ""
    win_zip = ""
    for asset in assets:
        if not isinstance(asset, dict):
            continue
        burl = str(asset.get("browser_download_url") or "").strip()
        name_low = str(asset.get("name") or "").lower()
        if not burl:
            continue
        if name_low.endswith((".exe", ".msi")):
            if not any_exe:
                any_exe = burl
            if any(tok in name_low for tok in ("x64", "x86_64", "amd64", "win64")):
                win_x64_exe = burl
                break
        elif name_low.endswith(".zip") and not win_zip:
            if "mac" not in name_low and "darwin" not in name_low and "osx" not in name_low:
                win_zip = burl

    return win_x64_exe or any_exe or win_zip or fallback_url


def _normalize_remote_payload(raw: dict[str, Any], source_url: str) -> dict[str, Any] | None:
    """Normalize either `latest.json` static manifest or GitHub Releases API JSON."""
    if not isinstance(raw, dict):
        return None

    # Format A: LUTFILMS static manifest (`latest.json`)
    if "version" in raw and isinstance(raw.get("version"), str):
        ver = raw["version"].strip().lstrip("vV")
        if parse_semver_tuple(ver) == (0, 0, 0):
            return None
        release_url = str(raw.get("releaseUrl") or raw.get("htmlUrl") or DEFAULT_DOWNLOAD_PAGE_URL).strip()
        return {
            "version": ver,
            "publishedAt": str(raw.get("publishedAt") or raw.get("pub_date") or "").strip()[:10],
            "downloadUrl": _resolve_manifest_download_url(raw, release_url),
            "releaseUrl": release_url,
            "notes": str(raw.get("notes") or "").strip(),
            "sha256": str(raw.get("sha256") or "").strip(),
            "source": "lutfilms.com" if "lutfilms.com" in source_url else "manifest",
        }

    # Format B: GitHub Releases REST API (`/repos/MrDannyWu/lutfilms/releases/latest`)
    if "tag_name" in raw and isinstance(raw.get("tag_name"), str):
        if raw.get("draft") or raw.get("prerelease"):
            return None
        ver = raw["tag_name"].strip().lstrip("vV")
        if parse_semver_tuple(ver) == (0, 0, 0):
            return None
        html_url = str(raw.get("html_url") or DEFAULT_DOWNLOAD_PAGE_URL).strip()
        assets = raw.get("assets")
        dl_url = _select_github_release_asset_url(assets, html_url) if isinstance(assets, list) else html_url
        pub_raw = str(raw.get("published_at") or "").strip()
        return {
            "version": ver,
            "publishedAt": pub_raw[:10] if pub_raw else "",
            "downloadUrl": dl_url,
            "releaseUrl": html_url,
            "notes": str(raw.get("body") or "").strip()[:1200],
            "sha256": "",
            "source": "github",
        }

    return None


def check_for_updates(
    current_version: str = APP_VERSION,
    timeout_sec: float = 4.0,
    manifest_urls: list[str] | None = None,
) -> dict[str, Any]:
    """Query static release manifest and GitHub Releases fallback with zero cloud server dependency."""
    t0 = time.perf_counter()
    checked_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    env_override = os.environ.get("LUTFILMS_UPDATE_URL", "").strip()
    if manifest_urls is not None:
        urls = [u.strip() for u in manifest_urls if u and u.strip()]
    elif env_override:
        urls = [u.strip() for u in env_override.split(",") if u.strip()]
    else:
        urls = [DEFAULT_PRIMARY_MANIFEST_URL, DEFAULT_GITHUB_RELEASE_API_URL]

    saw_http_not_found = False
    last_error = ""

    for url in urls:
        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/json, application/vnd.github+json",
                "User-Agent": f"LUTFILMS-Workstation/{current_version}",
                "Cache-Control": "no-cache",
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                if resp.status != 200:
                    continue
                body = resp.read(262_144).decode("utf-8", errors="replace")
                parsed_json = json.loads(body)
                norm = _normalize_remote_payload(parsed_json, url)
                if not norm:
                    continue

                has_update = compare_semver(current_version, norm["version"]) < 0
                elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                if has_update:
                    return {
                        "ok": True,
                        "status": "update_available",
                        "hasUpdate": True,
                        "currentVersion": current_version,
                        "latestVersion": norm["version"],
                        "publishedAt": norm["publishedAt"],
                        "downloadUrl": norm["downloadUrl"],
                        "releaseUrl": norm["releaseUrl"],
                        "notes": norm["notes"],
                        "sha256": norm["sha256"],
                        "source": norm["source"],
                        "checkedAt": checked_at,
                        "durationMs": elapsed_ms,
                        "message": f"发现新版本 v{norm['version']} 可供下载更新",
                    }
                return {
                    "ok": True,
                    "status": "up_to_date",
                    "hasUpdate": False,
                    "currentVersion": current_version,
                    "latestVersion": norm["version"],
                    "publishedAt": norm["publishedAt"],
                    "downloadUrl": norm["downloadUrl"],
                    "releaseUrl": norm["releaseUrl"],
                    "notes": norm["notes"],
                    "sha256": norm["sha256"],
                    "source": norm["source"],
                    "checkedAt": checked_at,
                    "durationMs": elapsed_ms,
                    "message": f"当前已是最新版本 (v{current_version})",
                }
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                saw_http_not_found = True
            last_error = f"HTTP {exc.code}"
        except Exception as exc:
            last_error = str(exc)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    if saw_http_not_found:
        return {
            "ok": True,
            "status": "up_to_date",
            "hasUpdate": False,
            "currentVersion": current_version,
            "latestVersion": current_version,
            "publishedAt": "",
            "downloadUrl": DEFAULT_DOWNLOAD_PAGE_URL,
            "releaseUrl": DEFAULT_DOWNLOAD_PAGE_URL,
            "notes": "",
            "sha256": "",
            "source": "local",
            "checkedAt": checked_at,
            "durationMs": elapsed_ms,
            "message": f"当前已是最新发行版本 (v{current_version})",
        }

    return {
        "ok": False,
        "status": "offline",
        "hasUpdate": False,
        "currentVersion": current_version,
        "latestVersion": current_version,
        "publishedAt": "",
        "downloadUrl": DEFAULT_DOWNLOAD_PAGE_URL,
        "releaseUrl": DEFAULT_DOWNLOAD_PAGE_URL,
        "notes": "",
        "sha256": "",
        "source": "offline",
        "checkedAt": checked_at,
        "durationMs": elapsed_ms,
        "error": last_error[:180],
        "message": f"当前无法连接远端更新源，本地 v{current_version} 离线引擎运行正常",
    }

