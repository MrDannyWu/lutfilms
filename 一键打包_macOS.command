#!/usr/bin/env bash
# macOS Finder 双击一键打包 LUTFILMS.app 与 .dmg 安装镜像 (Apache-2.0 开源版)
set -euo pipefail
cd "$(dirname "$0")"
chmod +x ./packaging/build_macos.sh
./packaging/build_macos.sh
