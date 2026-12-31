#!/usr/bin/env bash
# One-click 64-bit macOS (.app + drag-to-Applications .dmg) builder for LUTFILMS · 潜影台 (AGPL-3.0 Open Source).
# Produces architecture-tagged 64-bit DMG:
#   - Apple Silicon (M1/M2/M3/M4): dist/LUTFILMS-v<VER>-macOS-arm64.dmg
#   - Intel 64-bit:                dist/LUTFILMS-v<VER>-macOS-x86_64.dmg
# Usage:
#   ./packaging/build_macos.sh [--skip-frontend]
set -euo pipefail

SKIP_FRONTEND=0
for arg in "$@"; do
  case "${arg}" in
    --skip-frontend)
      SKIP_FRONTEND=1
      ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${REPO_ROOT}/backend/.venv/bin/python"
APP_VER="$(tr -d '[:space:]' < "${REPO_ROOT}/VERSION")"

RAW_ARCH="${LUTFILMS_MACOS_ARCH:-$(uname -m)}"
case "${RAW_ARCH}" in
  arm64|aarch64)
    ARCH_TAG="arm64"
    ;;
  x86_64|amd64)
    ARCH_TAG="x86_64"
    ;;
  *)
    ARCH_TAG="${RAW_ARCH}"
    ;;
esac

if [[ ! -x "${PYTHON_BIN}" ]]; then
  echo "Initializing macOS Python virtual environment..."
  python3 -m venv "${REPO_ROOT}/backend/.venv"
  "${PYTHON_BIN}" -m pip install --upgrade pip pyinstaller
  "${PYTHON_BIN}" -m pip install -r "${REPO_ROOT}/backend/requirements.txt"
fi

echo "================================================================"
echo "  LUTFILMS v${APP_VER} - macOS 64-bit (${ARCH_TAG}) .app & .dmg"
echo "================================================================"

if [[ "${SKIP_FRONTEND}" -eq 1 ]]; then
  echo "[1/5] Using prebuilt WebGL2 production frontend bundle..."
else
  echo "[1/5] Building WebGL2 production frontend bundle..."
  npm run build --prefix "${REPO_ROOT}/frontend"
fi

echo "[2/5] Generating optical icons & macOS .icns bundle..."
"${PYTHON_BIN}" "${REPO_ROOT}/packaging/generate_icons.py"

ICONSET_DIR="${REPO_ROOT}/build/lutfilms.iconset"
rm -rf "${ICONSET_DIR}"
mkdir -p "${ICONSET_DIR}"
MASTER_PNG="${REPO_ROOT}/desktop/icons/icon.png"
for sz in 16 32 128 256 512; do
  sips -z "${sz}" "${sz}" "${MASTER_PNG}" --out "${ICONSET_DIR}/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z "${sz2}" "${sz2}" "${MASTER_PNG}" --out "${ICONSET_DIR}/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "${ICONSET_DIR}" -o "${REPO_ROOT}/desktop/icons/lutfilms.icns"

echo "[3/5] Freezing standalone 64-bit LUTFILMS.app via PyInstaller..."
cd "${REPO_ROOT}"
"${PYTHON_BIN}" -m PyInstaller --noconfirm --clean "${REPO_ROOT}/packaging/LUTFILMS.spec"

APP_BUNDLE="${REPO_ROOT}/dist/LUTFILMS.app"
APP_BIN="${APP_BUNDLE}/Contents/MacOS/LUTFILMS"

echo "[4/5] Verifying Mach-O 64-bit architecture & running frozen binary self-test..."
BIN_INFO="$(file "${APP_BIN}")"
echo "  Mach-O binary: ${BIN_INFO}"
if [[ "${BIN_INFO}" != *"64-bit"* ]]; then
  echo "ERROR: Expected a 64-bit Mach-O executable, got: ${BIN_INFO}" >&2
  exit 1
fi
"${APP_BIN}" --self-test

DMG_STAGE="${REPO_ROOT}/build/dmg_stage"
rm -rf "${DMG_STAGE}"
mkdir -p "${DMG_STAGE}"
cp -R "${APP_BUNDLE}" "${DMG_STAGE}/LUTFILMS.app"
cp "${REPO_ROOT}/LICENSE" "${DMG_STAGE}/LICENSE"
cp "${REPO_ROOT}/NOTICE" "${DMG_STAGE}/NOTICE"
cp "${REPO_ROOT}/ASSETS_LICENSE.md" "${DMG_STAGE}/ASSETS_LICENSE.md"
cp "${REPO_ROOT}/THIRD_PARTY_NOTICES.md" "${DMG_STAGE}/THIRD_PARTY_NOTICES.md"
ln -s /Applications "${DMG_STAGE}/Applications"

DMG_PATH="${REPO_ROOT}/dist/LUTFILMS-v${APP_VER}-macOS-${ARCH_TAG}.dmg"
rm -f "${DMG_PATH}"
echo "[5/5] Packaging drag-to-Applications macOS disk image (${DMG_PATH})..."
HDI_OK=0
for attempt in 1 2 3; do
  if hdiutil create -volname "LUTFILMS ${APP_VER}" -srcfolder "${DMG_STAGE}" -ov -format UDZO "${DMG_PATH}"; then
    HDI_OK=1
    break
  fi
  echo "  hdiutil busy (attempt ${attempt}/3), retrying in 3s..."
  rm -f "${DMG_PATH}"
  sleep 3
done
if [[ "${HDI_OK}" -ne 1 ]]; then
  echo "ERROR: Failed to create macOS DMG image at ${DMG_PATH}" >&2
  exit 1
fi
rm -rf "${DMG_STAGE}"

"${PYTHON_BIN}" "${REPO_ROOT}/packaging/generate_release_manifest.py" --artifact "${DMG_PATH}"

echo "================================================================"
echo "  SUCCESS: macOS 64-bit (${ARCH_TAG}) DMG ready at ${DMG_PATH}"
echo "================================================================"
