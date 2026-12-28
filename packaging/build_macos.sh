#!/usr/bin/env bash
# One-click macOS (.app + drag-to-Applications .dmg) builder for LUTFILMS · 潜影台 (Apache-2.0 Open Source).
# Usage:
#   ./packaging/build_macos.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${REPO_ROOT}/backend/.venv/bin/python"
APP_VER="$(tr -d '[:space:]' < "${REPO_ROOT}/VERSION")"

if [[ ! -x "${PYTHON_BIN}" ]]; then
  echo "Initializing macOS Python virtual environment..."
  python3 -m venv "${REPO_ROOT}/backend/.venv"
  "${PYTHON_BIN}" -m pip install --upgrade pip pyinstaller
  "${PYTHON_BIN}" -m pip install -r "${REPO_ROOT}/backend/requirements.txt"
fi

echo "================================================================"
echo "  LUTFILMS v${APP_VER} - macOS Standalone .app & .dmg (Apache-2.0)"
echo "================================================================"

echo "[1/5] Building WebGL2 production frontend bundle..."
npm run build --prefix "${REPO_ROOT}/frontend"

echo "[2/5] Generating optical icons & macOS .icns bundle..."
"${PYTHON_BIN}" "${REPO_ROOT}/packaging/generate_icons.py"

ICONSET_DIR="${REPO_ROOT}/build/lutfilms.iconset"
rm -rf "${ICONSET_DIR}"
mkdir -p "${ICONSET_DIR}"
MASTER_PNG="${REPO_ROOT}/desktop/icons/icon.png"
for sz in 16 32 128 256 512; do
  sips -z "${sz}" "${sz}" "${MASTER_PNG}" --out "${ICONSET_DIR}/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  if [[ "${sz2}" -le 512 ]]; then
    sips -z "${sz2}" "${sz2}" "${MASTER_PNG}" --out "${ICONSET_DIR}/icon_${sz}x${sz}@2x.png" >/dev/null
  fi
done
iconutil -c icns "${ICONSET_DIR}" -o "${REPO_ROOT}/desktop/icons/lutfilms.icns"

echo "[3/5] Freezing standalone LUTFILMS.app via PyInstaller..."
cd "${REPO_ROOT}"
"${PYTHON_BIN}" -m PyInstaller --noconfirm --clean "${REPO_ROOT}/packaging/LUTFILMS.spec"

APP_BUNDLE="${REPO_ROOT}/dist/LUTFILMS.app"
APP_BIN="${APP_BUNDLE}/Contents/MacOS/LUTFILMS"

echo "[4/5] Running frozen binary self-test..."
"${APP_BIN}" --self-test

ARCH_TAG="$(uname -m)"
DMG_STAGE="${REPO_ROOT}/build/dmg_stage"
rm -rf "${DMG_STAGE}"
mkdir -p "${DMG_STAGE}"
cp -R "${APP_BUNDLE}" "${DMG_STAGE}/LUTFILMS.app"
cp "${REPO_ROOT}/LICENSE" "${DMG_STAGE}/LICENSE"
cp "${REPO_ROOT}/THIRD_PARTY_NOTICES.md" "${DMG_STAGE}/THIRD_PARTY_NOTICES.md"
ln -s /Applications "${DMG_STAGE}/Applications"

DMG_PATH="${REPO_ROOT}/dist/LUTFILMS-v${APP_VER}-macOS-${ARCH_TAG}.dmg"
rm -f "${DMG_PATH}"
echo "[5/5] Packaging drag-to-Applications macOS disk image (${DMG_PATH})..."
hdiutil create -volname "LUTFILMS ${APP_VER}" -srcfolder "${DMG_STAGE}" -ov -format UDZO "${DMG_PATH}"
rm -rf "${DMG_STAGE}"

"${PYTHON_BIN}" "${REPO_ROOT}/packaging/generate_release_manifest.py" --artifact "${DMG_PATH}"

echo "================================================================"
echo "  SUCCESS: macOS DMG installer ready at ${DMG_PATH}"
echo "================================================================"
