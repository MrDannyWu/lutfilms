"""Generate static zero-server-cost `dist/latest.json` update manifest from VERSION & CHANGELOG.md.

Host the generated `latest.json` at `https://www.lutfilms.com/releases/latest.json` (e.g. Cloudflare Pages
or GitHub Pages) and upload release binaries to GitHub Releases (`https://github.com/MrDannyWu/lutfilms/releases`).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "backend"))

from app.update_checker import parse_changelog_markdown  # noqa: E402


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as fh:
        while True:
            chunk = fh.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def build_manifest(artifact_path: Path | None = None, base_download_url: str = "") -> dict[str, object]:
    version = (REPO_ROOT / "VERSION").read_text(encoding="utf-8").strip()
    changelog_md = (REPO_ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    releases = parse_changelog_markdown(changelog_md)

    top_rel = next((r for r in releases if r["version"] == version), releases[0] if releases else None)
    pub_date = (
        top_rel["date"]
        if top_rel and top_rel.get("date")
        else datetime.now(timezone.utc).strftime("%Y-%m-%d")
    )

    notes_lines: list[str] = []
    if top_rel:
        for sec in top_rel.get("sections", []):
            for item in sec.get("items", [])[:5]:
                notes_lines.append(f"- {item}")
    notes_summary = "\n".join(notes_lines[:8])

    release_url = f"https://github.com/MrDannyWu/lutfilms/releases/tag/v{version}"
    if artifact_path and artifact_path.is_file():
        fname = artifact_path.name
        sha256 = compute_sha256(artifact_path)
    else:
        fname = f"LUTFILMS_Setup_v{version}_x64.exe"
        sha256 = ""

    dl_base = (
        base_download_url.rstrip("/")
        if base_download_url.strip()
        else f"https://github.com/MrDannyWu/lutfilms/releases/download/v{version}"
    )

    return {
        "version": version,
        "publishedAt": pub_date,
        "downloadUrl": f"{dl_base}/{fname}",
        "downloads": {
            "windows_x64": f"{dl_base}/LUTFILMS_Setup_v{version}_x64.exe",
            "windows_portable_x64": f"{dl_base}/LUTFILMS-v{version}-Windows-x64-Portable.zip",
            "macos_arm64": f"{dl_base}/LUTFILMS-v{version}-macOS-arm64.dmg",
            "macos_x86_64": f"{dl_base}/LUTFILMS-v{version}-macOS-x86_64.dmg",
        },
        "releaseUrl": release_url,
        "sha256": sha256,
        "notes": notes_summary,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate LUTFILMS static update manifest latest.json")
    parser.add_argument("--artifact", type=str, default="", help="Optional built installer/zip path for SHA-256")
    parser.add_argument("--output", type=str, default=str(REPO_ROOT / "dist" / "latest.json"))
    parser.add_argument("--base-url", type=str, default="")
    args = parser.parse_args()

    art = Path(args.artifact).resolve() if args.artifact.strip() else None
    manifest = build_manifest(artifact_path=art, base_download_url=args.base_url)

    out_file = Path(args.output).resolve()
    out_file.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    out_file.write_text(serialized, encoding="utf-8")

    # Automatically sync static website update feed (`website/releases/latest.json`) if present
    web_dir = REPO_ROOT / "website"
    if web_dir.is_dir():
        web_manifest = web_dir / "releases" / "latest.json"
        web_manifest.parent.mkdir(parents=True, exist_ok=True)
        web_manifest.write_text(serialized, encoding="utf-8")

    print(f"Generated update manifest: {out_file} (v{manifest['version']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

