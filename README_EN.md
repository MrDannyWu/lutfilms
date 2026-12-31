# LUTFILMS — 81-Band Spectral Photochemical Darkroom & 16F Wide-Gamut Mastering Workstation

<p>
  <a href="./README.md">简体中文</a> · <strong>English</strong> · <a href="https://www.lutfilms.com/?lang=en">Official Website (www.lutfilms.com)</a> · <a href="https://github.com/MrDannyWu/lutfilms/releases">Download Desktop App (.exe / .dmg)</a> · <a href="./docs/ARCHITECTURE.md">Architecture Whitepaper</a>
</p>

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-B84232?style=flat-square" alt="AGPL-3.0 License" /></a>
  <a href="./ASSETS_LICENSE.md"><img src="https://img.shields.io/badge/Assets-CC_BY--NC--ND_4.0-8F6A36?style=flat-square" alt="Assets CC BY-NC-ND 4.0" /></a>
  <a href="https://github.com/MrDannyWu/lutfilms/releases"><img src="https://img.shields.io/badge/Release-v2.7.0-2C3038?style=flat-square" alt="Release v2.7.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows_x64_%7C_macOS_arm64_%26_x86__64-2C3038?style=flat-square" alt="Windows x64 and macOS arm64/x86_64" />
</p>

<p>
  <img src="./website/assets/og-cover.jpg" alt="LUTFILMS — 81-Band Spectral Photochemical Darkroom & 16F Wide-Gamut Mastering Workstation" width="100%" />
</p>

> *"Sensors record only where photons arrive; latent silver endows time with physical density."*

**LUTFILMS (`潜影台`)** is an offline, native desktop optical color-science, silver-halide photochemical darkroom, and museum framing workstation built for photographers, darkroom printers, and colorists. Instead of stacking generic 8-bit RGB filters, LUTFILMS pairs a **vectorized 380nm–780nm (81-band, 5nm step) Beer-Lambert photochemical engine** with a **60fps WebGL2 `RGBA16F` Linear Display-P3 spatial optical pipeline** — running 100% locally on your GPU and disk with zero cloud uploads, zero accounts, and zero subscriptions (code licensed under **GNU AGPL-3.0** from `v2.7.0+`, with commercial dual-licensing available and color/frame assets under `CC BY-NC-ND 4.0`).

---

## Key Capabilities

- **81-Band (`380nm–780nm`) Physical Spectral Photochemical Darkroom**:
  - **Three-Stage Decoupled Printing Chain**: Freely combine **16 physically modeled film emulsions** (`Portra 160/400/800`, `Vision3 50D/250D/500T`, `Ektar 100`, `Gold 200`, `UltraMax 400`, `Fuji Pro 400H` with 4th cyan-layer crosstalk inhibition, `Reala Ace`, `Velvia 50`, `Provia 100F`, `Tri-X 400`, etc.) × **6 chemical development baths** (`C-41`, `ECN-2`, `E-6` slide / cross-processing, `Push +1 / +2`, `Pull -1`, plus `0–100%` **Bleach Bypass** metallic silver retention) × **Durst-style dichroic Y/M/C enlarger colorhead filtration & 6 print/scanner media** (`Kodak Endura`, `Fuji Crystal Archive`, `Kodak 2383` cinema print stock, `Frontier SP-3000`, `Noritsu HS-1800`, and neutral optical inversion).
  - **Physical Film-Gate Millimeter Coupling & Spatial DIR Couplers**: Scales silver-halide grain, anti-halation red scatter (`Halation`), and inter-layer Development Inhibitor Releasing (`DIR`) Eberhard edge micro-contrast across real gate formats (`135 Half-Frame`, `135 Full-Frame`, `645`, `6×6`, `6×7`, `4×5 Sheet Film`). Vectorized Float32 $33^3$ spectral solving completes in `~50ms` cold (`<0.02ms` cached) and exports standard `.cube` 3D LUTs for DaVinci Resolve / Premiere.
- **Native 16-Bit Camera RAW Wide-Gamut Decoding (`LibRaw` / `rawpy`)**:
  - Directly develops `ARW`, `RAF`, `CR3/CR2`, `NEF`, `DNG`, `ORF`, `RW2`, `PEF`, `3FR`, and `IIQ` files in `16-bit Linear Display-P3` with flare black-pedestal subtraction, multi-zone matrix metering, L3-cache-tiled `Float32` OKLab Hunt-effect colorimetric compensation, and 4-layer container EXIF extraction.
- **74 Master Film Profiles + Persistent External `.cube` Vault**:
  - Curated library spanning Fujifilm, Kodak, Sony Alpha, Olympus Zuiko, Minolta Rokkor, Ricoh GR / Pentax, Zeiss / Contax, Hasselblad, Leica, Canon/Nikon, lab scanners, and 24K Black-Gold Nocturne looks — plus recursive folder import of external `17³–65³` `.cube` LUTs (trilinearly normalized to `33³` in IndexedDB with live `3:2` contact thumbnails and `165ms` GPU cross-dissolve transitions).
- **Non-Destructive 16F Spot Healing (`Q`), Horizon/XPAN Crop (`C`) & 8-Layer On-Canvas Masking (`M`)**:
  - **16-Bit Linear Spot Healing (`Q`)**: Eliminates CMOS dust spots and film blemishes upstream of halation, bloom, and grain using dual-ring 16-direction source search and least-squares planar boundary illumination fitting (`Heal` & `Clone` modes with live `u_origImage` split comparison).
  - **8-Layer Local Adjustment Masks (`M`)**: Combine Linear Gradient, Rotatable Radial Ellipse, Dual-Ring Feathered Brush, Luminance Range, and OKLab Color Range masks with on-canvas direct manipulation handles.
  - **Scene-Linear Dodging & Burning, 5-Step Darkroom Test Strip, Character Lens Optics & 4-in-1 Broadcast Scopes** (`64-Bin Histogram`, `RGB Parade`, `SMPTE Vectorscope` with Skin I-Line, and `Ansel Adams 11-Zone False Color`).
- **Fast Folder Workspace Culling, Contact Lightbox (`G`), Synchronized Dual Compare (`X`) & Selective Sync (`Ctrl+Shift+S`)**:
  - Instant RAW thumbnail folder opening with background 16F lazy upgrade, full-screen Contact Sheet Lightbox (`G`), dual-pane synchronized focus/tone comparison (`X`) with dual `200%/400%` Zeiss optical loupes (`Z`), and 13-module selective batch sync.
- **34 Collision-Free Exhibition Frames, 9-Grid Signature Watermark, Steganographic Recipe PNGs & 300-DPI Zine PDF**:
  - Pre-measured collision-free typography (`Xiaomi MiSans VF`) with 18 vector camera/film crests, 9-grid transparent photographer signature overlay (with auto-contrast ink), lossless `CRC-32` `LutFilmsRecipe` PNG steganography cards, `4:4:4 JPEG / PNG / 16-bit TIFF` export with Bradford D50 `Display P3` ICC v2.4 profiles, portable `.lutfilmsproj` archives, and multi-page 300-DPI Monograph Zine PDF generation.

---

## Quick Start

### 1. Standalone Native Desktop App (Recommended)
Download the latest prebuilt **64-bit Windows Single-File Setup Installer (`LUTFILMS_Setup_v2.6.1_x64.exe`)** or **64-bit macOS Disk Images (`LUTFILMS-v2.6.1-macOS-arm64.dmg` for Apple Silicon M1–M4 / `LUTFILMS-v2.6.1-macOS-x86_64.dmg` for Intel Macs)** from **[GitHub Releases](https://github.com/MrDannyWu/lutfilms/releases)**.

### 2. Run or Package from Source

**Requirements**: Python `3.10+`, Node.js `18+`, and a WebGL2-capable GPU.

```powershell
# 1. Initialize Python backend virtual environment
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Build production frontend bundle into backend/static/
cd ..\frontend
npm install
npm run build

# 3. Launch native standalone desktop window (Windows)
cd ..
.\启动桌面版.bat

# Or launch local Web workstation mode (http://127.0.0.1:8765)
backend\.venv\Scripts\python.exe backend\run_server.py
```

To compile native desktop installers locally:

```powershell
# Windows standalone bundle + single-file graphical Setup .exe
powershell -NoProfile -ExecutionPolicy Bypass -File packaging\build_windows.ps1 -BuildInstaller
```

```bash
# macOS native LUTFILMS.app + drag-to-Applications .dmg
chmod +x packaging/build_macos.sh && ./packaging/build_macos.sh
```

---

## Documentation

- **[System Architecture & 81-Band Color Science Whitepaper (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)**
- **[Developer Guide, REST API Contract & Benchmarks (`docs/DEVELOPMENT.md`)](./docs/DEVELOPMENT.md)**
- **[Full User Manual & Darkroom Workflow Guide (`docs/USER_GUIDE.md`)](./docs/USER_GUIDE.md)**
- **[IP Protection, Dual-Track Licensing & Native Security Guide (`docs/IP_AND_ARCHITECTURE_SECURITY.md`)](./docs/IP_AND_ARCHITECTURE_SECURITY.md)**
- **[Contributing Guidelines (`CONTRIBUTING.md`)](./CONTRIBUTING.md)** · **[Security Policy (`SECURITY.md`)](./SECURITY.md)**

---

## License, Asset Protection & Trademark Disclaimer

- **Official Free Source Notice**: **LUTFILMS · 潜影台** is officially free and open-source ONLY at **[github.com/MrDannyWu/lutfilms](https://github.com/MrDannyWu/lutfilms)** and **[www.lutfilms.com](https://www.lutfilms.com)**. If you paid any third-party reseller, request a refund immediately and report the listing.
- **Dual-Track Open-Source & Asset Licensing**:
  - **Application Code (`v2.7.0+`)**: Licensed under **[GNU AGPL-3.0](./LICENSE)** (modified forks or hosted network services must publish source under AGPL-3.0; commercial dual-licensing available via `mrdanny1024@gmail.com`). Earlier releases (`<= v2.6.1`) remain governed by `Apache-2.0`.
  - **Color Datasets & 34 Exhibition Frames**: Governed separately under **[`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)** (`CC BY-NC-ND 4.0`, prohibiting commercial LUT-pack extraction or template reselling while keeping photographers' own photo exports 100% unrestricted).
  - **Required Attribution**: All distributions must retain **[`NOTICE`](./NOTICE)** and **[`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)**.
- **Author**: Designed and engineered by **DannyWu** (`mrdanny1024@gmail.com` · [https://www.lutfilms.com](https://www.lutfilms.com) · [https://github.com/MrDannyWu/lutfilms](https://github.com/MrDannyWu/lutfilms)).
- **Trademark Non-Affiliation Disclaimer**: All camera, lens, film stock, scanner, and photographic paper names referenced in LUTFILMS (including Fujifilm, Kodak, Leica, Hasselblad, Sony, Zeiss, Nikon, Canon, Olympus, OM System, Minolta, Ricoh, Pentax, Ilford, and Polaroid) are used solely for nominative EXIF metadata identification and sensitometric color-science reference. All trademarks belong to their respective owners. LUTFILMS is an independent open-source project and is not affiliated with, endorsed by, or sponsored by any of the aforementioned trademark holders.

---

## Support & Sponsorship

**LUTFILMS** is independently crafted and maintained by **DannyWu** with zero ads, zero cloud tracking, and full darkroom features unlocked for free. If this workstation helps your photography workflow, consider starring the repository or leaving a voluntary tip below:

<table>
  <tr>
    <td align="center">
      <img src="./frontend/public/donate/wechat.png" alt="WeChat Tipping QR" width="210" /><br />
      <strong>WeChat Pay (微信赞赏)</strong><br />
      <sub>Scan to support ongoing 81-band darkroom R&amp;D</sub>
    </td>
    <td align="center">
      <img src="./frontend/public/donate/alipay.png" alt="Alipay Tipping QR" width="210" /><br />
      <strong>Alipay (支付宝)</strong><br />
      <sub>Scan to buy the author a darkroom coffee</sub>
    </td>
  </tr>
</table>

- **Contact & Commercial Dual-Licensing**: `mrdanny1024@gmail.com` · [www.lutfilms.com](https://www.lutfilms.com) · [GitHub Issues](https://github.com/MrDannyWu/lutfilms/issues)

