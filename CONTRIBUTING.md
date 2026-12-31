# Contributing to LUTFILMS · 潜影台

Thank you for your interest in contributing to **LUTFILMS (`潜影台`)**! We welcome contributions from photographers, darkroom printers, color scientists, and software engineers worldwide.

---

## 1. Ways to Contribute

- **81-Band Spectral Emulsion & Paper Models**: Propose or refine analytical spectral sensitivity, dye density, or print paper curves in [backend/app/spectral_engine.py](./backend/app/spectral_engine.py).
- **Master 3D LUT Profiles**: Contribute calibrated film/sensor matrix looks in [frontend/src/profiles/](./frontend/src/profiles) (ensuring strict neutral-axis invariance where calibration matrix rows sum to `1.0`).
- **Exhibition Framing Mounts**: Design new collision-free gallery, darkroom, or editorial frame layouts in [frontend/src/frames/frameRenderer.ts](./frontend/src/frames/frameRenderer.ts).
- **Camera RAW Compatibility & Performance**: Improve multi-layer EXIF parsing or Float32 SIMD/WebGL2 performance across diverse camera bodies.
- **Internationalization (i18n)**: Expand UI language coverage via `UI_LANGUAGE_OPTIONS` in [frontend/src/i18n.ts](./frontend/src/i18n.ts).

---

## 2. Clean-Room & Engineering Hygiene Rules

To keep LUTFILMS legally clean, visually refined, and rock-solid across Windows and macOS, every Pull Request must adhere to these project rules:

1. **Clean-Room & Dual-Track License Compliance**:
   - Do **not** copy third-party proprietary LUT datasets or incompatible third-party code into the repository. All spectral curves and LUT matrices must be independently authored or derived from public color-science standards (CIE 1931, IEC 61966-2-1, OKLab). Contributions from `v2.7.0+` are accepted under the project's `GNU AGPL-3.0` + `ASSETS_LICENSE.md` terms.
2. **UI & Code Typography Standards**:
   - **Zero Emojis**: Do not introduce emoji characters in UI labels, comments, logs, documentation, or commit messages. Use clean geometric vector SVGs and typographic hierarchy instead.
   - **Zero Native HTML `title="..."` Tooltips**: Never use native browser `title` attributes in `frontend/src/`; use `data-tooltip="..."` (handled by `ObsidianTooltip.tsx`) for flicker-free studio tooltips.
3. **Sequential Verification Gate Before Submitting PRs**:
   Always build the frontend **first** and run the backend test suite **second** (never concurrently, as `pytest` verifies the compiled static assets in `backend/static/`):

   ```powershell
   npm run build --prefix frontend
   backend\.venv\Scripts\python.exe -m pytest -c backend\pytest.ini backend\tests -v
   ```

4. **Conventional Commits**:
   Format commit titles cleanly as `feat(<scope>): ...`, `fix(<scope>): ...`, `perf(<scope>): ...`, or `docs(<scope>): ...` (scopes: `spectral`, `shader`, `darkroom`, `raw`, `frame`, `export`, `ui`, `desktop`, `docs`).

---

## 3. Reporting Bugs with Sanitized Diagnostic Logs

When reporting a RAW decoding, WebGL2 shader, or desktop window issue:
1. Open LUTFILMS -> press `Ctrl + ,` (**Preferences**) -> **System & Diagnostics (`系统与诊断`)**.
2. Click **Export Diagnostic Bundle (`导出诊断包`)** to download `lutfilms-diagnostics-v*.log` (OS home-directory usernames are automatically redacted to `<USER_HOME>` / `<USER>`).
3. Attach the `.log` file and your camera model / OS details to your GitHub Issue.

