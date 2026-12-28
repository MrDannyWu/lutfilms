# AGENTS.md — LUTFILMS · 潜影台开发规范、Git 自动提交与版本管理准则

本规范是 **LUTFILMS · 潜影台**（项目根目录：`i:\Workspace\Ai\chromalab`）的最高工程准则。所有参与本仓库开发的 AI Agent 与开发者在编写代码、修改样式、更新文档及提交版本时，**必须严格遵守以下全部条款**。

---

## 1. 品牌标识与绝对红线

1. **唯一应用名称**：中文名 **「潜影台」**，英文名 **`LUTFILMS`**（标准组合：**`LUTFILMS · 潜影台`**）。
2. **词汇禁令**：代码、注释、UI 文案、预设描述、文档与 Git 提交记录中，**严禁出现**第三方竞品或旧版残留词汇（包括但不限于索尼系专有外观商号、特定社区作者 ID 或旧工程代号）。所有色彩母本统一使用自研命名体系（如 **「α 光矩谱系 / Alpha Prism Matrix」**、**「潜影色典」**）。
3. **零 Emoji 铁律**：UI 界面、源代码、文档、日志及 Git Commit Message 中**严禁使用任何 Emoji 表情符号**，保持纯正徕卡/哈苏级精密光学仪器克制质感。
4. **工作区边界**：所有开发与 Git 操作严格限定在 `i:\Workspace\Ai\chromalab` 目录内，严禁触碰上层工作区中的其他兄弟项目目录。

---

## 2. Git 按功能点自动 Commit 规范（强制执行）

为保障版本历史清晰可追溯、随时可按功能点安全回滚，**Agent 在完成每一个独立功能点或缺陷修复后，必须主动执行原子化 Git Commit**，无需等待用户额外提醒：

### 2.1 提交粒度原则（One Feature / Fix = One Commit）
- **按功能点拆分提交**：若一次任务包含多个相对独立的功能模块，应按逻辑模块分步验证并逐个提交，或在一个完整功能闭环通过测试后立即提交；严禁长期堆积未提交修改。
- **前端构建产物同步**：由于 `backend/static/` 直接托管前端编译产物（确保用户双击 `启动.bat` 即可运行最新界面），凡涉及 `frontend/` 代码变更的功能点，**必须在 `git commit` 前运行 `npm run build --prefix frontend`**，并将更新后的 `backend/static/` 一并暂存提交。
- **严禁提交垃圾与运行时文件**：虚拟环境（`.venv/`）、依赖包（`node_modules/`）、运行日志（`backend/logs/*.log*`）、缓存（`__pycache__/`、`.pytest_cache/`）必须被 `.gitignore` 排除，提交前用 `git status --short` 核验。

### 2.2 Conventional Commits 提交消息格式
所有提交信息统一采用标准前缀（推荐使用清晰中文说明核心改动）：

```text
<type>(<scope>): <简明扼要的单行摘要（不超过 60 字，句末不加句号）>

- 关键改动点 1
- 关键改动点 2
```

标准 `<type>` 与 `<scope>` 取值：
- **`feat`**: 新增功能模块（如 `feat(darkroom): 新增16F局部遮挡加光与GND渐变滤镜`）
- **`fix`**: 缺陷修复（如 `fix(exif): 修复富士RAF多段缩略图遮蔽主拍摄EXIF问题`）
- **`perf`**: 渲染、解码或光谱矩阵求解性能优化
- **`refactor`**: 不改变外部行为的架构重整与代码解耦
- **`style`**: 暖曜石暗色主题、排版与响应式布局优化
- **`test`**: 新增或完善前后端自动化回归测试
- **`docs`**: 更新 `README.md`、`CHANGELOG.md`、`AGENTS.md` 或 `docs/*`
- **`chore(release)`**: 版本号升级与发版归档（如 `chore(release): 发布 v1.1.0 版本`）

常用 `<scope>`：`spectral`、`shader`、`darkroom`、`scopes`、`optics`、`frame`、`raw`、`export`、`ui`、`docs`、`release`。

---

## 3. 语义化版本管理规范（SemVer · 初始基线 `1.0.0`）

项目初始正式版本为 **`1.0.0`**（Git Tag：`v1.0.0`），后续严格按 `MAJOR.MINOR.PATCH` 演进：

### 3.1 版本真源同步清单（Single Source of Truth）
仓库根目录下的 **[`VERSION`](file:///i:/Workspace/Ai/lutfilms/VERSION)** 文件是全栈运行时唯一版本真源（后端 `backend/app/version.py` 与前端 `frontend/vite.config.ts` 均自动读取该文件）。每次升级版本号时，必须同步更新以下三处：
1. `VERSION`（纯文本单行版本号，如 `1.1.0`）
2. `frontend/package.json` 中的 `"version"` 字段（保持一致，如 `"1.1.0"`）
3. `CHANGELOG.md`（在顶部新增 `[X.Y.Z] - YYYY-MM-DD` 章节，按 `Added / Changed / Fixed` 归纳变更）

### 3.2 何时升级版本号与打 Git Tag
1. **日常单点修复或微调（`PATCH`: `1.0.x`）**：
   - 修复线上 Bug、微调推子灵敏度、优化边缘排版时，递增 `PATCH`（如 `1.0.0` -> `1.0.1`），提交 `fix(...)` 并在阶段收尾打轻量或附注标签（可选，里程碑必打）。
2. **重要新特性或模块交付（`MINOR`: `1.x.0`）**：
   - 新增完整的暗房子系统、新光学算法、新导出管线或多模块功能包时，递增 `MINOR` 并将 `PATCH` 归零（如 `1.0.0` -> `1.1.0`）；
   - **必须执行正式发版动作**：更新 `VERSION` + `frontend/package.json` + `CHANGELOG.md` -> 重新 `npm run build` -> 提交 `chore(release): 发布 v1.x.0 版本` -> 创建附注标签：
     ```powershell
     git -C i:\Workspace\Ai\chromalab tag -a v1.1.0 -m "Release v1.1.0: <核心特性概述>"
     ```
3. **底层架构升级与大版本里程碑（`MAJOR`: `x.0.0`）**：
   - 核心渲染架构换代、配方协议重大升级或跨代产品重构时，递增 `MAJOR`（如 `1.x.y` -> `2.0.0`），同步必须打附注 Git Tag `v2.0.0`，同时在 `colorMath.ts` 的 `normalizeDevelopRecipe` 中做好历史 `.lutfilms.json` 与旧版 `.actinor.json` 配方的向后兼容自动迁移。

---

## 4. UI 视觉、交互与色彩科学工程守则

1. **统一暗色悬停提示框与克制文案（禁止原生 `title` 与冗长 AI 腔）**：
   - 全站**严禁在任何 HTML/JSX 元素上使用原生 `title="..."` 属性**（会触发操作系统默认白色刺眼提示框）；
   - 所有悬停提示一律使用 `data-tooltip="提示文案"`，由全局 `ObsidianTooltip` 组件统一渲染；
   - **文案精炼铁律**：悬停提示、Toast 与说明文字必须短促直白（一般控制在 `4–16` 字，如 `导出无损 TIFF`、`当前版本号: 1.0.5`、`局部压暗高光`），严禁堆砌营销形容词、括号长篇解释或「基于…一键反解…绝不…」等 AI 腔句式；普通滑块行不挂重复悬停提示。
2. **响应式多端自适应**：
   - 新增任何顶栏按钮、工具条胶囊或检视器控件时，必须兼顾桌面端三栏（`> 1140px`）、紧凑窗口左侧抽屉（`861px–1140px`）与平板/手机上下同屏切换模式（`<= 860px`），不得写死破坏窄屏滚动的固定像素大宽度。
3. **16-bit 宽色域与中性灰零串色红线**：
   - 所有曝光、遮挡加光（Dodge & Burn）、光晕（Halation）与漏光必须在**场景线性空间（Scene-Linear）**以光度乘加方式运算；
   - 新增或修改 3D LUT / 光谱乳剂后，必须保证中性灰对角线严格无偏色，且导出母版绝不将视口辅助检视层（如十区伪色 `False Color` 或空间红宝石蒙版）误烙入成片。
4. **画框防碰撞与独立 EXIF 铁律**：
   - 画框内一切可变文本必须经过 `drawFittedText` 自适应缩字/截断，品牌徽标必须经过 `computeExactLogoWidth` 预测量；
   - 每张导入照片仅回填该照片自身真实识别到的 EXIF，无 EXIF 原图字段置空，严禁跨照片串用机身/镜头文本。

---

## 5. 每次 Commit 前必跑质量门禁（Pre-Commit Checklist）

在执行 `git commit` 之前，必须依次跑通以下三条命令且全部返回退出码 `0`：

```powershell
# 1. 前端严格 TypeScript 类型检查与生产静态包构建
npm run build --prefix i:\Workspace\Ai\chromalab\frontend

# 2. 后端光谱物理、色度空间、EXIF/ICC 与 PDF 导出全量回归测试
i:\Workspace\Ai\chromalab\backend\.venv\Scripts\python.exe -m pytest -c i:\Workspace\Ai\chromalab\backend\pytest.ini i:\Workspace\Ai\chromalab\backend\tests -v

# 3. 检查 Git 暂存区状态（确认无运行日志、无临时文件混入；Windows 磁盘跨权限目录附带 safe.directory 参数）
git -c safe.directory=I:/Workspace/Ai/lutfilms -C i:\Workspace\Ai\chromalab status --short
```
