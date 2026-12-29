# LUTFILMS · 潜影台 — 开发者指南、API 契约、性能基准与扩展手册

本文档面向参与 **LUTFILMS（潜影台，`v2.6.1`）** 开源贡献、81波段光谱乳剂建模、3D LUT 色彩矩阵开发、画框版式扩展及跨平台桌面打包的工程师，涵盖本地开发环境、完整 REST API 契约、性能调优规范、结构化日志事件字典、自动化测试与双分支版本架构。

---

## 1. 本地开发环境准备

### 1.1 系统与运行时要求
- **操作系统**：Windows 10 / 11（64-bit）、macOS 12+（Apple Silicon / Intel）或现代桌面 Linux
- **Python 环境**：Python `3.10+`（项目独立虚拟环境位于 `backend/.venv`）
- **Node.js 环境**：Node.js `18+` 与 `npm 9+`
- **GPU / WebView 要求**：支持 `WebGL2` 与 `EXT_color_buffer_float`（或 `HALF_FLOAT` 线性纹理）的现代浏览器内核（Edge CoreWebView2、WKWebView、Chrome 105+、Firefox 110+、Safari 16+）

### 1.2 后端初始化与启动
```powershell
cd backend

# 创建虚拟环境并安装依赖（若尚未初始化）
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 启动本地光学与光谱后端服务（默认监听 127.0.0.1:8765）
.\.venv\Scripts\python.exe run_server.py --no-browser
```

### 1.3 前端热更新开发与生产分包构建
[vite.config.ts](file:///i:/Workspace/Ai/lutfilms/frontend/vite.config.ts) 已配置 `/api` 开发代理至 `http://127.0.0.1:8765`，生产构建自动按 `vendor-react`、`vendor-jszip`、`optical-profiles` 与主工作站代码分包输出至 `backend/static/`：

```powershell
cd frontend
npm install

# 启动 Vite HMR 热更新开发服务器 (http://localhost:5173)
npm run dev

# 执行严格 TypeScript 类型检查并编译生产静态包至 ../backend/static/
npm run build
```

---

## 2. 后端 REST API 完整接口契约

所有路由定义于 [main.py](file:///i:/Workspace/Ai/lutfilms/backend/app/main.py)，经 `request_telemetry_middleware` 统一注入 `X-Request-Id` 与 `X-Process-Time-Ms` 响应头。

### 2.1 核心启动、首选项、缓存与工作区接口

| 方法 | 路径 | 请求参数 / 负载 | 响应类型 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | 无 | `application/json` | 返回服务健康状态、`VERSION` 版本号、`rawpy` 可用性、活动日志路径、支持的 19 种 RAW 扩展名与桌面运行时标识 |
| `GET` | `/api/bootstrap` | 无 | `application/json` | 单往返冷启动聚合接口：一次性返回 `settings`、`cacheStats`、`desktopInfo`、`spectralCatalog` 与上次自动保存的 `session` |
| `GET` | `/api/settings` | 无 | `application/json` | 读取持久化首选项（`settings.json`）与当前磁盘缓存统计 |
| `PUT` | `/api/settings` | `SettingsUpdatePayload` (JSON) | `application/json` | 更新缓存目录、容量上限、预览长边、四套主题（桌面端实时联动 DWM 标题栏）、界面语种、导出后缀或自动更新检测开关 |
| `GET` | `/api/cache/stats` | 无 | `application/json` | 统计 `blocks/`（16F 纹理块）、`thumbs/`（缩略图）与 `imports/` 字节占用及条目数 |
| `POST` | `/api/cache/clear` | `{"clearImports": false}` | `application/json` | 清理已解码 16F 纹理块与缩略图缓存（可选同时清理快修暂存原片）并返回释放容量 `freedMB` |
| `GET` | `/api/cache/16f/{cache_key}` | 路径参数 `cache_key` | `application/octet-stream` | 零拷贝读取磁盘 LRU 缓存中的 `RGBA16F` 线性 Display-P3 二进制纹理块（附 `X-Width`、`X-Height`、`X-Gamut`） |
| `GET` | `/api/fs/drives` | `refresh=false` | `application/json` | 列举本机挂载磁盘卷（Windows 自动屏蔽空软驱/光驱系统弹窗，缓存 TTL 提升响应速度） |
| `GET` | `/api/fs/list` | `path=...` | `application/json` | 浏览指定目录的完整子目录与可识别图像/RAW 计数（无数量截断，自然序排列） |
| `POST` | `/api/fs/pick-folder` | `{"initialDir": "...", "title": "..."}` | `application/json` | 隔离进程唤起操作系统原生文件夹选择器 |
| `POST` | `/api/fs/open-in-os` | `{"path": "..."}` | `application/json` | 在系统文件管理器（Explorer / Finder）中打开指定目录 |
| `POST` | `/api/workspace/open-folder` | `{"folderPath": "...", "limit": 500}` | `application/json` | 秒开本地图像/RAW 文件夹工作区：批量提取内嵌 360px 缩略图并合并 `.lutfilms/workspace.json` 伴生挑片与调色配方 |
| `POST` | `/api/workspace/load-photo` | `{"filePath": "...", "maxEdge": 2560}` | `application/json` | 按需将文件夹工作区中的单张原片解码升维至 16-bit 宽色域缓存块并返回光度分析结果 |
| `POST` | `/api/workspace/restore-import` | `{"importId": "...", "filename": "...", "maxEdge": 2560}` | `application/json` | 从 `imports/` 缓存恢复上次快修会话导入的原片 |
| `GET / POST / DELETE` | `/api/session` | `PersistedSessionPayload` | `application/json` | 读取、无感自动存盘或清空当前工程会话（文件夹模式下同步落盘目录内伴生文件） |
| `POST` | `/api/project/export` | `PersistedSessionPayload` | `application/json` | 导出自包含 `.lutfilmsproj` 潜影工程文件（内联引用 LUT、8 层局部蒙版笔迹与污点修复锚点） |
| `POST` | `/api/project/import` | `multipart/form-data` (`file`) | `application/json` | 导入 `.lutfilmsproj`（向后兼容 `.actinorproj`）便携工程归档 |

### 2.2 图像解码、81波段光谱求解、样片吸色与母版封装接口

| 方法 | 路径 | 请求参数 / 负载 | 响应类型 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/decode-cached` | `multipart/form-data` (`file`, `max_edge`) | `application/json` | 单次上传完成 RAW/位图解码、四层 EXIF 提取、OKLab 光度分析与 `RGBA16F` 磁盘块落盘（附 `X-Cache-Hit` 头） |
| `POST` | `/api/decode` | `multipart/form-data` (`file`, `max_edge=4096`) | `application/json` | 无状态解码图像并返回 `imageDataUrl`、`meta` 与 `analysis` |
| `POST` | `/api/decode-16f` | `multipart/form-data` (`file`, `max_edge=2560`) | `application/octet-stream` | 直接返回经 `NaN/Inf` 有限域净化的 `RGBA16F` 线性 Display-P3 半精度浮点字节流 |
| `GET` | `/api/sample/{kind}` | `botanical` 或 `chart` | `application/json` | 获取内存+磁盘双级缓存的内置日光植物样张或标准 24 色卡标板 |
| `GET` | `/api/sample-16f/{kind}` | `botanical` 或 `chart` | `application/octet-stream` | 获取内置测试标板的 `RGBA16F` 线性 Display-P3 浮点缓冲 |
| `GET` | `/api/spectral/catalog` | 无 | `application/json` | 获取 16 款物理乳剂、6 种冲洗工艺、6 款印相/冲扫介质与 6 种物理片门规格目录 |
| `POST` | `/api/spectral/solve-lut` | `SpectralSolvePayload` (JSON) | `application/octet-stream` | 求解 81 波段化学印相 $33^3$ `Float32` 3D LUT（`431,244` 字节），响应头附带 `X-Format-Scale` 及推荐颗粒/红晕/DIR 参数 |
| `POST` | `/api/match-reference` | `multipart/form-data` (`reference`, `source*`, `strength`) | `application/json` | 基于正则化 OKLab Monge-Kantorovich 最优传输从参考照片提取 $33^3$ `.cube` LUT 与五色卡 |
| `POST` | `/api/export-encode` | `multipart/form-data` (`image`, `format`, `color_space`, `quality`, `metadata_json`) | `image/jpeg` / `png` / `tiff` | 封装 `4:4:4 JPEG`、无损 `PNG` 或 `TIFF` 母版，写入二进制拍摄 EXIF 与 `sRGB` / `Display P3` ICC v2.4 配置文件 |
| `POST` | `/api/export-zine-pdf` | `multipart/form-data` (`pages[]`, `title`, `author`) | `application/pdf` | 将封面、作品跨页与冲印技术索引页合成为 300 DPI 多页高清摄影画册 PDF |

### 2.3 系统更新、桌面原生桥接与结构化日志接口

| 方法 | 路径 | 访问范围 | 响应类型 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/system/changelog` | 全局 | `application/json` | 解析内置 `CHANGELOG.md` 返回结构化历代版本更新记录 |
| `POST` | `/api/system/check-update` | 全局 | `application/json` | 双源检测 `www.lutfilms.com/releases/latest.json` 与 GitHub Releases（自动按 macOS/Windows 匹配 `.dmg` 或 `.exe`） |
| `GET` | `/api/logs` | 全局 | `application/json` | 查询内存环形缓冲区（上限 500 条）结构化日志，支持 `limit`、`min_level`、`event` 过滤并返回 `summary` 统计 |
| `GET` | `/api/logs/export` | 全局 | `text/plain` | 导出含系统环境摘要、缓存状态与最近 300 条事件的隐私路径脱敏 `.log` 诊断包（`redact=true`） |
| `POST` | `/api/client-log` | 全局 | `application/json` | 接收前端 WebGL/UI 警告与未捕获异常并统一写入 `lutfilms.log` 轮转文件 |
| `GET / POST` | `/api/desktop/*` | 仅限本机回环桌面宿主 | `application/json` | 涵盖 `info`、`heartbeat`、`launch-paths`、`save-file`、`reveal`、`open-project-dialog`、`window-theme`、`open-url`、`file-association` 与 `shortcut` |

---

## 3. 核心热路径性能优化规范与实测基准

在 `v2.6.1` 中，后端数值计算与前端 WebGL2 渲染循环遵循以下四条性能准则：
1. **严禁大数组隐式提升至 `float64`**：NumPy 中标量浮点字面量（如 `1.15 * arr` 或 `np.power(10.0, ...)`）会将百万像素 `float32` 矩阵翻倍提升为 `float64`。所有矩阵乘法权重、分式系数与指数底数必须显式使用 `np.float32`（如 `np.exp(-_LN10_F32 * x)`）。
2. **多兆像素图像分块驻留 L3 缓存**：全分辨率色彩变换（如 `_apply_raw_isp_colorimetric_base`）按 `128` 行条带分块流式执行，并采用预计算高密度 1D 查找表（`_SRGB_U8_TO_LINEAR_LUT`、`_CBRT_LUT`、`_ISP_SCURVE_LUT`）替代逐像素超越函数调用。
3. **RAW 传感器预览前置 `2×2` 整数盒式降采样**：当 `max_edge` 已知时，先保存真实传感器 `originalWidth × originalHeight` 元数据，随后在 `uint16` 空间完成 `2×2` 抗锯齿整数分箱再进入浮点色彩管线。
4. **WebGL2 零字符串查询与零每帧堆分配**：所有 Uniform Location 必须在首次绑定时缓存在 `Map` 中，Uniform 数组载体必须在引擎实例级预分配复用。

| 核心算子基准项（Windows Python 3.10 单线程实测） | `v2.6.0` 优化前 | `v2.6.1` 优化后 | 加速比 |
| :--- | :---: | :---: | :---: |
| `get_lattice_33_spectra`（$33^3$ 81波段光谱晶格构建） | `100.2 ms` | `37.2 ms` | **2.69x** |
| `solve_spectral_lut33`（81波段冷求解，未命中 LRU） | `118.8 ms` | `52.2 ms` | **2.28x** |
| `analyze_scene_photometry`（光度测算 + 七色段 + 五色卡） | `174.8 ms` | `103.6 ms` | **1.69x** |
| `extract_reference_lut`（OKLab 最优传输 $33^3$ `.cube` 提取） | `156.6 ms` | `82.2 ms` | **1.91x** |
| `_apply_raw_isp_colorimetric_base`（`2560px` 宽色域 IDT） | `994.7 ms` | `280.4 ms` | **3.55x** |
| 24MP 相机 RAW（`6000×4000` -> `2560px` 预览全链路） | `~5980 ms` | `603.1 ms` | **~9.9x** |

---

## 4. 结构化日志事件字典与故障排查指南

代码位置：[backend/app/logger.py](file:///i:/Workspace/Ai/lutfilms/backend/app/logger.py)、[frontend/src/logger.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/logger.ts)

- **开发态日志路径**：`backend/logs/lutfilms.log`
- **桌面端日志路径**：
  - Windows：`%LOCALAPPDATA%\LutFilms\logs\lutfilms.log`
  - macOS：`~/Library/Application Support/LutFilms/logs/lutfilms.log`
- **轮转策略**：单文件上限 `5 MB`，保留最近 `4` 个历史归档（最大磁盘占用 `25 MB`），内存环形缓冲区保留最近 `500` 条结构化记录。

### 4.1 关键结构化事件分类表

| 事件名 (`event`) | 来源 | 级别 | 含义与排障指引 |
| :--- | :---: | :---: | :--- |
| `app_startup` | `SRV` | `INFO` | 后端引擎启动完成，记录版本号、桌面宿主模式、`rawpy` 状态与活动日志路径 |
| `http_request` / `http_unhandled_error` | `SRV` | `INFO` / `ERROR` | API 请求耗时与状态码追踪（自动过滤 `/api/logs` 与心跳轮询噪声）；出现 `500` 时附带完整 Python Traceback |
| `raw_16bit_p3` / `raw_fallback_8bit` | `SRV` | `INFO` / `WARNING` | LibRaw 16-bit `P3D65` 解码成功（含黑电平与曝光增益）；若损坏或特殊传感器触发 `raw_fallback_8bit` 则自动降级 8-bit sRGB 保底 |
| `decode_cached` / `workspace_open_folder` | `SRV` | `INFO` | 单次解码缓存命中情况与本地文件夹工作区扫描张数及耗时 |
| `spectral_solve_lut` / `match_reference` | `SRV` | `INFO` | 81波段光谱印相求解与参考样片最优传输 3D LUT 提取耗时 |
| `cache_lru_evict` / `cache_cleared` | `SRV` | `INFO` | 磁盘缓存达到用户设定上限触发自动 LRU 最旧块淘汰或手动清理 |
| `export_master` / `export_zine_pdf` | `SRV` / `UI` | `INFO` | 母版图像（含格式、色彩空间、KB 大小）与 300 DPI 画册 PDF 导出完成记录 |
| `webgl_init` / `webgl_init_failed` | `UI` | `INFO` / `ERROR` | 前端 WebGL2 `RGBA16F` 管线初始化结果；若失败请检查显卡驱动或浏览器硬件加速开关 |
| `webgl_context_lost` / `webgl_context_restored` | `UI` | `ERROR` / `WARNING` | 操作系统显卡驱动重置或显存超限导致 WebGL2 上下文丢失及自动恢复事件 |
| `ui_uncaught_error` / `ui_unhandled_rejection` | `UI` | `ERROR` | 全局捕获的前端运行时异常或未处理异步拒绝，自动同步落盘至后端 `lutfilms.log` |

在工作站中按下 `Ctrl + ,` 打开 **`首选项 -> 系统与诊断`**，可按 `全部 / 警告+ / 仅错误` 实时筛选前后端合并日志，或点击 **「导出诊断包」** 下载已自动隐去本机用户名的 `lutfilms-diagnostics-v2.6.1.log` 文件。

---

## 5. 二次开发扩展指南

### 5.1 新增 81 波段物理胶片乳剂模型
在 [spectral_engine.py](file:///i:/Workspace/Ai/lutfilms/backend/app/spectral_engine.py) 的 `SPECTRAL_FILMS` 字典中注册新的 `SpectralFilmSpec` 数据类实例，前端 `/api/bootstrap` 与 `光谱` 面板将自动识别并生成对应乳剂选项与推荐颗粒/红晕耦合值。

### 5.2 新增内置潜影色典母本或扩展多语种
- **新增内置色典**：在 [frontend/src/profiles/](file:///i:/Workspace/Ai/lutfilms/frontend/src/profiles) 对应品牌模块中追加 `FilmProfileSpec` 并汇总至 [filmProfiles.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/filmProfiles.ts)，确保三原色校准矩阵每行权重之和恒等于 `1.0`（保证中性灰阶绝对零偏色）。
- **新增界面语言**：在 [i18n.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/i18n.ts) 的 `UI_LANGUAGE_OPTIONS` 注册新语种条目并补充导航映射，首选项「外观与主题」语言下拉框会自动加载新选项。

### 5.3 新增艺术画框版式（防碰撞三原则）
在 [types.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/types.ts) 注册 `FrameStyleId` 并在 [frameRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/frameRenderer.ts) 实现绘制逻辑时，必须严格遵守：
1. 所有动态 EXIF / 标题文本必须通过 `drawFittedText(...)` 绘制，严禁裸调 `ctx.fillText`；
2. 品牌矢量标志必须调用 `drawBrandEmblem(..., maxWidth)` 并按其返回的真实渲染宽度扣减同行文本可用宽度；
3. 画框主图绘制完毕后必须记录精确归一化画幅矩形 `lastFramedPhotoRect`，以便画布裁剪、在场手柄、污点修复与九宫格签名水印 `1:1` 精准对齐。

---

## 6. 自动化测试、双分支架构与跨平台桌面打包

### 6.1 顺序构建与全量回归测试（严禁并发抢占 `backend/static`）
```powershell
# 第一步：TypeScript 严格类型检查与生产前端分包构建
npm run build --prefix frontend

# 第二步：运行后端光谱物理、色度精度、开源纯度、日志诊断与工程归档全量单测
backend\.venv\Scripts\python.exe -m pytest -c backend\pytest.ini backend\tests -v
```

### 6.2 Open-Core 双分支仓库拓扑
- **`main` 分支（公开开源主线）**：基于 `Apache-2.0` 协议承载 100% 完整光学、光谱、蒙版、祛斑、挑片与母版导出能力，**严禁包含任何商业授权、激活码校验或分级锁代码**。
- **`commercial` 分支（独立本地商业壳层分支）**：与 `main` 共享初始根提交，日常功能演进与性能优化一律先提交至 `main`，再通过 `git checkout commercial && git merge main` 单向同步。

### 6.3 跨平台独立桌面客户端一键打包
```powershell
# Windows 一键构建免安装目录版 (dist\LUTFILMS\LUTFILMS.exe) + 单文件暗色图形安装向导 (dist\LUTFILMS_Setup_v2.6.1_x64.exe)
powershell -NoProfile -ExecutionPolicy Bypass -File packaging\build_windows.ps1 -BuildInstaller

# 校验官方网站双语绑定、隐写配方卡与静态下载清单完整性
node website_verify_or_scratch_check
```

```bash
# macOS 一键构建原生 LUTFILMS.app 与拖拽式安装镜像 LUTFILMS-v2.6.1-macOS.dmg
chmod +x packaging/build_macos.sh
./packaging/build_macos.sh
```
