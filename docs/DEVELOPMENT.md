# LUTFILMS · 潜影台 — 开发者指南、API 规范与扩展手册

本文档面向参与 **LUTFILMS（潜影台）** 二次开发、光谱乳剂/母本色彩扩展及画框排版开发的工程师，涵盖本地环境配置、REST API 契约、扩展开发步骤、结构化日志体系与自动化测试规范。

---

## 1. 开发环境准备

### 1.1 系统与运行时依赖
- **操作系统**：Windows 10 / 11（64-bit），兼容 macOS 与 Linux
- **Python 环境**：Python `3.10+`（独立虚拟环境位于 `backend/.venv`）
- **Node.js 环境**：Node.js `18+` 与 `npm 9+`
- **浏览器要求**：支持 WebGL2 与 `EXT_color_buffer_float` / `HALF_FLOAT` 的现代浏览器（Chrome 105+、Edge 105+、Firefox 110+、Safari 16+）

### 1.2 后端环境初始化与独立启动
```powershell
cd i:\Workspace\Ai\chromalab\backend

# 如需重建虚拟环境并安装依赖
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 启动后端服务（默认监听 127.0.0.1:8765，支持 --no-browser 参数禁用自动弹窗）
.\.venv\Scripts\python.exe run_server.py --no-browser
```

### 1.3 前端热更新联调与生产构建
`frontend/vite.config.ts` 已配置 `/api` 代理转发至 `http://127.0.0.1:8765`，生产构建产物直接输出至 `../backend/static`：

```powershell
cd i:\Workspace\Ai\chromalab\frontend
npm install

# 启动 Vite HMR 开发服务器 (http://localhost:5173)
npm run dev

# 执行严格 TypeScript 类型检查并打包生产资源至 ../backend/static/
npm run build
```

---

## 2. 后端 REST API 接口契约

所有接口定义于 [main.py](file:///i:/Workspace/Ai/lutfilms/backend/app/main.py)，每个响应均自动附带 `X-Request-Id` 与 `X-Process-Time-Ms` 性能追踪头。

| 方法 | 路径 | 请求格式 | 响应格式 | 功能说明 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | 无 | `application/json` | 返回服务健康状态、统一版本号（初始基线 `1.0.0`，源自根目录 `VERSION`）、`rawpy` 可用性、日志路径与支持的 RAW 扩展名列表 |
| `GET` | `/api/spectral/catalog` | 无 | `application/json` | 返回 81 波段光谱暗房目录清单（16 款物理乳剂、6 种冲洗药水、6 款印相/冲扫介质、6 种物理片门画幅） |
| `POST` | `/api/spectral/solve-lut` | `application/json` (`SpectralSolveRequest`) | `application/octet-stream` | 向量化求解 $33^3$ 光谱化学印相 3D LUT（`431,244` 字节紧凑 `Float32` 二进制流），并在响应头返回 `X-Lut-Size`、`X-Format-Scale`、`X-Rec-Grain`、`X-Rec-Halation`、`X-Rec-Dir` |
| `POST` | `/api/decode` | `multipart/form-data` (`file`, `max_edge=4096`) | `application/json` | 解码常规图像或相机 RAW，返回 `imageDataUrl`、`meta`（四层 EXIF 识别结果）与 `analysis`（`autoParams`、7 色段占比、5 色卡及 64-bin 直方图） |
| `POST` | `/api/decode-16f` | `multipart/form-data` (`file`, `max_edge=2560`) | `application/octet-stream` | 返回 IEEE-754 半精度浮点 `RGBA16F` 线性 `Display P3` 原始字节流；响应头附带 `X-Width`、`X-Height`、`X-Gamut: linear-p3` |
| `GET` | `/api/sample/{kind}` | 路径参数 `botanical` 或 `chart` | `application/json` | 生成内置日光植物样张或标准 X-Rite 24 色参照卡及其光度分析数据 |
| `GET` | `/api/sample-16f/{kind}` | 路径参数 `botanical` 或 `chart` | `application/octet-stream` | 返回内置标准测试标板的 16-bit 线性 `Display P3` 浮点字节流 |
| `POST` | `/api/match-reference` | `multipart/form-data` (`reference`, 可选 `source`, `strength=0.82`) | `application/json` | 基于 OKLab 最优传输从参考样片反解 $33^3$ 3D LUT，返回 `lutData` 与 `.cube` 文本 |
| `POST` | `/api/export-encode` | `multipart/form-data` (`image`, `format`, `color_space`, `quality`, `metadata_json`) | 二进制图像流 (`image/jpeg`, `image/png`, `image/tiff`) | 将母版画布编码为 `4:4:4 JPEG`、`PNG` 或无损 `TIFF`，写入二进制 EXIF 与 `sRGB` / `Display P3` ICC 配置文件 |
| `POST` | `/api/export-zine-pdf` | `multipart/form-data` (`pages[]`, `title`, `author`) | `application/pdf` | 将多张画册跨页图版（封面 + 作品页 + 冲印索引页）封装为 300 DPI 多页高清摄影集 Zine PDF |
| `GET` | `/api/settings` | 无 | `application/json` | 读取跨平台持久化首选项与磁盘 LRU 缓存占用统计 |
| `PUT` | `/api/settings` | `application/json` (`SettingsUpdatePayload`) | `application/json` | 更新缓存目录、缓存容量上限、视口预览分辨率、审片底色或新手引导完成状态 |
| `GET` | `/api/desktop/info` | 无 | `application/json` | 返回独立桌面运行时状态、打包模式、系统架构与原生系统对话框可用性 |
| `POST` | `/api/desktop/heartbeat` | `application/json` (`clientId`, `action`) | `application/json` | 仅限回环调用：同步独立桌面窗口存活与关闭事件以自动回收后台引擎 |
| `POST` | `/api/desktop/save-file` | `multipart/form-data` (`file`, `suggested_filename`, `kind`, `initial_dir`) | `application/json` | 仅限回环调用：唤起 Windows/macOS 原生「另存为」系统对话框并原子化落盘 |
| `POST` | `/api/desktop/reveal` | `application/json` (`{"path": "..."}`) | `application/json` | 仅限回环调用：在 Windows Explorer / macOS Finder 中高亮定位指定文件或目录 |
| `POST` | `/api/desktop/open-project-dialog` | `application/json` (`{"initialDir": "..."}`) | `application/json` | 仅限回环调用：唤起系统文件对话框打开并恢复 `.lutfilmsproj` 潜影工程（兼容 `.actinorproj`） |
| `POST` | `/api/project/export` | `application/json` (`PersistedSessionPayload`) | `application/json` | 将当前多图工作区、8 层局部蒙版、手绘笔迹与自建 LUT 序列化为 `v2.1` `.lutfilmsproj` 工程文件 |
| `POST` | `/api/project/import` | `multipart/form-data` (`file`) | `application/json` | 解析导入 `.lutfilmsproj` / `.actinorproj` 工程归档并同步更新会话与文件夹 `.lutfilms/workspace.json` |
| `GET` | `/api/logs` | 查询参数 `limit=100`, `min_level=INFO` | `application/json` | 读取内存环形缓冲区中最新的结构化运行日志与日志文件落盘路径 |
| `POST` | `/api/client-log` | `application/json` (`level`, `event`, `message`, `context`) | `application/json` | 接收前端运行事件与异常并统一写入后端轮转日志文件 |

---

## 3. 二次开发扩展指南

### 3.1 如何新增一款 81 波段物理胶片乳剂模型
编辑 [spectral_engine.py](file:///i:/Workspace/Ai/lutfilms/backend/app/spectral_engine.py) 中的 `SPECTRAL_FILMS` 字典，注册一个新的 `SpectralFilmSpec` 实例即可自动同步至 `/api/spectral/catalog` 与前端 `02 光谱` 暗房下拉菜单：

```python
"ilford_xp2_400": SpectralFilmSpec(
    id="ilford_xp2_400",
    name="Ilford XP2 Super 400",
    subtitle="C-41 染印型高宽容黑白负片 · 丝滑银灰高光",
    brand="ilford",
    kind="bw",
    iso=400,
    balance_kelvin=5500.0,
    peaks_nm=(638.0, 546.0, 448.0),
    widths_nm=(42.0, 40.0, 38.0),
    cyan_4th_layer=0.0,
    gamma_rgb=(0.64, 0.64, 0.64),
    shoulder=0.48,
    toe=0.30,
    dir_matrix=((1.08, -0.04, -0.04), (-0.04, 1.08, -0.04), (-0.04, -0.04, 1.08)),
    orange_mask_strength=0.0,
    base_grain=18,
    base_halation=9,
    base_dir_spatial=48,
)
```

### 3.2 如何新增一款潜影色典 3D LUT 母本配方
编辑 [filmProfiles.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/filmProfiles.ts) 中的 `BUILTIN_FILM_PROFILES` 数组，追加 `FilmProfileSpec` 对象即可自动接入左侧色典库、实时缩略图渲染器与 `.cube` 导出器。请确保校准矩阵行和严格等于 `1.0`，并在完成后点击顶部 **「标准色卡试色」** 校验底排 6 块中性灰阶无异常串色。

### 3.3 如何新增艺术画框版式（防碰撞规范）
1. 在 [types.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/types.ts) 的 `FrameStyleId` 联合类型中注册新 ID；
2. 在 [frameRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/frameRenderer.ts) 的 `FRAME_STYLES` 列表中添加名称与标签；
3. 在 `renderFramedOutput` 中绘制时必须遵守三条防碰撞规范：
   - 动态文字一律通过 `drawFittedText(ctx, text, x, y, maxWidth, ...)` 绘制；
   - 品牌标志一律传入 `maxWidth` 调用 `drawBrandEmblem(..., maxWidth)` 并按返回真实宽度扣减文字预算；
   - 普通底栏结构优先复用 `renderBalancedBottomBar(...)`。

---

## 4. 结构化日志与故障排查体系

代码位置：[backend/app/logger.py](file:///i:/Workspace/Ai/lutfilms/backend/app/logger.py)、[frontend/src/logger.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/logger.ts)

- **落盘文件**：`i:\Workspace\Ai\chromalab\backend\logs\lutfilms.log`（桌面端落盘于系统用户 AppData 目录）
- **轮转机制**：单文件上限 `5 MB`，自动保留最近 `3` 个历史归档（`lutfilms.log.1` ~ `.3`），UTF-8 编码。
- **日志行示例**：
  ```text
  2026-12-20 19:30:12.104 | INFO    | lutfilms.api       | spectral_solve       [19.4ms] | Solved 81-band spectral 33^3 LUT (kodak_portra_400 -> kodak_endura)
  ```
- 点击工作站右上角 **「日志」** 按钮即可展开实时诊断抽屉查看前后端合并事件流。

---

## 5. 自动化回归测试

后端测试套件位于 [test_backend.py](file:///i:/Workspace/Ai/lutfilms/backend/tests/test_backend.py)，覆盖：
- **81波段光谱升维与化学印相单调性校验**：校验 `upsample_linear_srgb_to_spectrum` 在 `18%` 中性灰输入下的严格平坦光谱不变性（标准差 `< 1e-5`）、`solve_spectral_lut33` 灰阶单调递增性、`Push +2` 相对 `C-41` 的斜率陡峭化、`Bleach Bypass` 留银消色差效应、放大机 `+Y / -Y` 双色向互补印相色移，以及单次求解耗时与 `/api/spectral/*` 二进制流契约；
- `OKLab <-> Linear sRGB` 双向浮点往返精度（误差 `< 1e-4`）；
- 多品牌 EXIF 清洗与多段内嵌 `Exif\x00\x00` 切片扫描；
- `RAW ISP` 色度基准还原与「自动最佳影调」废片拯救校验；
- `JPG / PNG / TIFF` 三格式 `Display P3 ICC` + 二进制 `EXIF` 写入回读闭环校验；
- `/api/export-zine-pdf` 多页 300 DPI 摄影集 PDF 合成与 `VERSION` (`1.0.0`) 一致性校验。

运行全量测试命令：
```powershell
i:\Workspace\Ai\chromalab\backend\.venv\Scripts\python.exe -m pytest -c i:\Workspace\Ai\chromalab\backend\pytest.ini i:\Workspace\Ai\chromalab\backend\tests -v
```

---

## 6. Git 版本管理与发版流程

完整工程纪律详见根目录 [AGENTS.md](file:///i:/Workspace/Ai/lutfilms/AGENTS.md)：
- **按功能点自动提交**：每完成一个独立功能点或缺陷修复并通过 `npm run build` 与 `pytest` 后，立即使用 Conventional Commits（`feat / fix / perf / refactor / docs / chore(release)`）提交至本地 Git 仓库。
---

## 7. 跨平台独立桌面打包与发版指南（v2.0+）

桌面构建工程由 [LUTFILMS.spec](file:///i:/Workspace/Ai/lutfilms/packaging/LUTFILMS.spec)、[desktop_app.py](file:///i:/Workspace/Ai/lutfilms/backend/desktop_app.py) 与 [desktop/src-tauri](file:///i:/Workspace/Ai/lutfilms/desktop/src-tauri/tauri.conf.json) 组成：

```powershell
# 1. Windows 一键编译独立桌面端 (输出 dist\LUTFILMS\LUTFILMS.exe 并自动运行 --self-test 全链路校验)
pwsh -NoProfile -File i:\Workspace\Ai\chromalab\packaging\build_windows.ps1

# 2. 若本机已安装 Rust 与 Tauri CLI，可附加 -WithTauri 生成单文件 Sidecar 与 .msi / NSIS 安装包
pwsh -NoProfile -File i:\Workspace\Ai\chromalab\packaging\build_windows.ps1 -WithTauri
```

```bash
# 3. macOS 一键构建独立 LUTFILMS.app 应用包与 .dmg 磁盘安装镜像
chmod +x packaging/build_macos.sh
./packaging/build_macos.sh
```

