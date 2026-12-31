# LUTFILMS · 潜影台 — 81波段光谱化学显影与16F宽色域装裱母版台

<p>
  <strong>简体中文</strong> · <a href="./README_EN.md">English</a> · <a href="https://www.lutfilms.com">官方网站 (www.lutfilms.com)</a> · <a href="https://github.com/MrDannyWu/lutfilms/releases">下载桌面客户端 (.exe / .dmg)</a> · <a href="./docs/ARCHITECTURE.md">81λ 光谱架构白皮书</a>
</p>

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-B84232?style=flat-square" alt="AGPL-3.0 License" /></a>
  <a href="./ASSETS_LICENSE.md"><img src="https://img.shields.io/badge/Assets-CC_BY--NC--ND_4.0-8F6A36?style=flat-square" alt="Assets CC BY-NC-ND 4.0" /></a>
  <a href="https://github.com/MrDannyWu/lutfilms/releases"><img src="https://img.shields.io/badge/Release-v2.7.0-2C3038?style=flat-square" alt="Release v2.7.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows_x64_%7C_macOS_arm64_%26_x86__64-2C3038?style=flat-square" alt="Windows x64 and macOS arm64/x86_64" />
</p>

<p>
  <img src="./website/assets/og-cover.jpg" alt="LUTFILMS · 潜影台 — 81波段物理光谱暗房与 16F 宽色域装裱母版工作站" width="100%" />
</p>

**LUTFILMS（潜影台）** 是一套面向摄影师、暗房印相师与电影调色师设计的本地化光学色彩科学与展览装裱母版工作站。系统摒弃通用型简单 RGB 滤镜叠加，采用 **「380nm–780nm（81波段·5nm步进）全链路光谱化学印相引擎 + 16-bit Linear Display P3 宽色域 GPU 着色管线」** 双核架构，在原生独立桌面端与本地浏览器中实现零延迟的相机原生 RAW 显影、暗房药水迫冲与双色向放大机相纸互易印相、空间层间 DIR 抑制剂效应、OKLCH 感知局部留色及防碰撞艺术画框母版输出。

---

## 核心能力总览

- **81波段（380nm–780nm）物理光谱化学暗房（`02 光谱`）**：
  - **三阶解耦印相架构**：自由组合 **16 款物理标定底片乳剂**（Portra 160/400/800、Vision3 50D/250D/500T、Ektar 100、Gold 200、UltraMax 400、Pro 400H、Reala Ace、Velvia 50、Provia 100F、Tri-X 400 等）× **6 种显影冲洗药水工艺**（`C-41`、`ECN-2`、`E-6` 正片/负冲、`Push +1 / +2` 迫冲、`Pull -1` 减感 + `0–100%` 跳漂留银 Bleach Bypass）× **双色向 Y/M/C 放大机滤光头与 6 款印相/冲扫介质**（Kodak Endura、Fujicolor Crystal Archive、Kodak 2383 院线正片、Frontier SP-3000、Noritsu HS-1800、阿莱级无损平扫）。
  - **物理片门画幅缩放与 GPU 空间 DIR 效应**：内置从 `135 半格 (18×24mm)`、`135 全画幅`、`645`、`哈苏 6×6`、`理想 6×7` 到 `4×5 大画幅页片` 的真实毫米片门比例，自动联动卤化银颗粒、片基红晕与层间显影抑制剂（DIR Coupler）微反差半径；全矩阵向量化求解仅需 `~20ms`，并支持一键固化至自建库或导出标准 $33^3$ `.cube` LUT。
- **相机原生 RAW 16-bit 宽色域直解**：基于 LibRaw (`rawpy`) 原生支持 `ARW`、`RAF`、`CR3/CR2`、`NEF`、`DNG`、`ORF`、`RW2`、`PEF`、`3FR`、`IIQ` 等传感器原始文件，内置暗电流黑电平扣除、多分区矩阵测光与 `1.38x` OKLab 感知色度纯度补偿（IDT），彻底消除线性 RAW 发灰发淡问题。
- **74 款潜影色典与银盐母本库**：涵盖 **富士全系胶片模拟**（含 `REALA ACE · RA`、`Classic Neg.`、`Classic Chrome`、`Nostalgic Neg.`、`ASTIA`、`PRO Neg. Hi`、`ETERNA / 跳漂`、`Velvia`、`ACROS`）、**柯达全系**（`2383 D55·D60·D65` 院线印片、`Vision3 5207 250D`、`5219 500T`、`Portra 400`、`UltraMax 400`、`Gold 200`、`Ektar 100`、`Kodachrome 64`、`Tri-X 400`）、**索系 α 光矩谱系**（`Alpha FL / FL2 / FL3 / IN / SH / S-Cinetone`）、**奥林巴斯瑞光色彩**（`E-1 柯达 CCD 奥巴蓝`、`PEN-F 色彩/黑白转盘`）、**美能达绿袖与 α-Sweet 人像**（`MC Rokkor`、`α-7D`、`TC-1`、`CLE`）、**理光 GR 与宾得（`里び Satobi` / `雅 Miyabi`）**、**蔡司 T\* 与康泰时（`CONTAX T3 / 645`）**、**哈苏 HNCS**、**徕卡 M 系**、**佳能与尼康**、**绝版名卷与冲扫名机**（`Frontier SP-3000`、`Noritsu HS-1800`、`PRO 400H`、`CineStill 800T/400D`、`Agfa Vista 200`、`Polaroid SX-70`、`Ilford FP4/HP5`）以及 **全域昼转 24K 黑金夜景**。
- **闭环「自动最佳影调」与零训练样片吸色**：基于 `OKLab` 百分位光度测算与 `Shades-of-Gray` 白平衡估计，一键完成曝光、高光滚降、暗部提亮与光学黑场锚定，支持二次点击读取实时渲染直方图进行防溢出精调；支持通过 **Monge-Kantorovich 最优传输** 从任意参考照片即时反解 $33^3$ `.cube` 3D LUT。
- **非破坏性几何构图裁剪（含 `XPAN 65:24`）与 16F 光学锐化/高感降噪/去雾**：
  - 支持画布八向比例锁裁剪（快捷键 `C`）、`九宫格/黄金分割/对角线` 构图线、`±45°` 自动内接防黑边水平校正、两点画线「标尺拉直」、`90°` 旋转镜像及 `3:2 / 4:5 / 16:9 / XPAN 65:24 / 6×7 / 2.39:1` 画幅预设，裁切画幅实时联动全部 34 款画框装裱且手绘蒙版严格跟随主体；
  - 内置 16-bit 场景线性暗通道大气去雾（`Dehaze`）、零彩边防光晕感知明度锐化（含半径与边缘抑噪蒙版）及保边双边明度/高感彩噪分离抑制，打通相机原生 RAW 一站式精修工作流。
- **多层局部调色蒙版系统（`蒙版` 面板，快捷键 `M`）与画布在场化直接操控**：
  - 支持最多 **8 层独立局部蒙版叠加**，涵盖 **线性渐变**、**可旋转径向椭圆**、**双圈羽化自由画笔**、**明度范围（Luminance Range）** 与 **色相范围（Color Range）** 五大 GPU 选区工具（所有渐变与范围选区均支持画笔二次擦除溢出），每层独立调控局部曝光、色温、色调、对比度、高光、阴影、饱和度、清晰度、去雾与锐化十维参数；
  - **画布在场手柄与实时双圈光圈光标**：支持直接在画面拖拽移动/旋转渐变轴、椭圆半轴、GND 灰渐变地平线及沙姆移轴焦平面（松手自动柔和淡出），所有画笔工具实时显示内外双圈羽化半径准星（支持 `[ / ]` 与 `Shift + [ / ]` 快捷键盲操）。
- **暗房局部遮挡与加光（Dodging & Burning，`显影`）与五格分步印相试条（Test Strip）**：
  - 在 16-bit 线性光通量阶段提供柔边手绘遮挡提亮笔（Dodge）/ 加光压暗笔（Burn）、可旋转染色光学中灰渐变镜（GND）与径向追光/四周压暗三层无损分区曝光系统；
  - 支持传统暗房 `14° 斜切遮黑卡纸 / 竖向等分` 五格印相试条预审（曝光 EV / 黄蓝滤光 Y / 品绿滤光 M / 相纸反差号数），点击画面任意一格即刻锁定参数，亦可直接将五格试条连同画框导出为摄影作品。
- **传奇光学镜头性格与胶片有机痕迹（`04 质感`）**：
  - 模拟八枚玉/Helios 边缘切向微旋焦、Noctilux 大光圈猫眼口径蚀、老镜边缘横向色散、2x 柱面变形宽银幕蓝青/琥珀水平拉丝眩光及大画幅沙姆定律移轴焦平面；
  - 支持程序化海绵密封老化光谱漏光（暖橙/冷青/双色 + 8 组随机种子）、135 片头第一帧半烧灼与银盐微尘细痕物理合成。
- **专业审片级四合一示波器组（右上常驻监看仪）**：
  - 支持一键切换 `64阶直方图`、`三路 RGB Parade 分量波形图`、`带标准肤色基准轴 SMPTE 色度矢量示波器（Vectorscope）` 以及 `安塞尔·亚当斯 Zone 0–X 十区曝光伪色检视（False Color）`。
- **OKLCH 感知局部留色与空间画笔（`03 留色`）**：支持按画面实测色段一键留色、吸管单点/多点取色、人像肤色相角保护，以及空间擦除画笔与径向聚光遮罩，精准剔除背景同色干扰物。
- **34 款防碰撞艺术、集邮、佳节与暗房装裱画框（`05 画框`）**：涵盖 **LUTFILMS 独创与集邮系列**（镂空齿孔集邮邮票、潜影 81λ 光谱棱镜、1842 手刷古典蓝晒标本笺、侘寂 24K 金缮描金、宋代宣和装宋锦立轴、建筑测绘十字坐标框）、**五大佳节限定礼笺**（春节泥金春帖、中秋七阶月相诗笺、端午艾绿五彩缕、中国国庆山河丹青礼卷、圣诞冬夜松金火漆笺）及 **23 款经典画廊、胶片暗盒与多联蒙太奇版式**，全系支持分类胶囊筛选、小米 MiSans VF 可变字体、18 款预测量矢量品牌徽标、自动 EXIF 回填与自定义印章签名。
- **本地文件夹工作区秒开、挑片筛选与可配置磁盘 LRU 缓存底座**：
  - 支持**单张/多张快修拖入**与**打开本地文件夹工作区**双模式：原地直读百张相机 RAW 内嵌缩略图秒级铺开胶片条，点选按需懒加载 16-bit 宽色域纹理并静默预热相邻帧；内置 `P` 键精选旗标、`1–5` 星级挑片与筛选批量同步导出；
  - 独立 **「首选项」配置中心（`Ctrl+,`）** 支持自定义高速磁盘缓存目录、缓存容量上限（默认 `10 GB`，超限自动 LRU 淘汰）、视口预览精度与 18% 标准中灰审片底色；工程会话与文件夹 `.lutfilms/workspace.json` 伴生配方无感自动存盘，重启即刻恢复修图现场。
- **悬浮画廊空间架构、四套器物材质主题与镜头游标交互（`v2.2`）**：
  - **四套艺术器物主题**：内置 **银盐钛灰 · 徕卡朱砂**（新默认）、**美术馆亚麻 · 白昼展陈**、**透射灯箱 · 暗房红灯** 与 **经典曜石 · 流金** 四套完整器物级主题，配合悬浮三岛顶栏、`Tab` 一键纯净观片台与 35mm 齿孔片边号（`01A / 02A`）灯箱导片条；
  - **镜头游标刻度鼓轮、蔡司圆盘光学放大镜与平滑显影过渡**：核心光学参数采用移动游标刻度鼓轮与固定朱砂准星（支持 `0.00` 磁吸阻尼、`Alt` 微步精调与 `Alt/Shift + 滚轮`），内置按住 `Z` 键即现的 `200% / 400%` 圆盘像素放大镜、`165ms` 3D LUT GPU 平滑交叉显影过渡以及 `Ctrl + K` 瞬时光学检索台。
- **16-bit 线性空间污点修复、挑片接触灯箱、双图焦点比对与九宫格透明签名水印（`v2.5`）**：
  - **16F 线性污点与灰尘修复画笔（快捷键 `Q`）**：在反光晕、柔光与银盐颗粒上游执行非破坏性 CMOS 灰尘斑与胶片白点消除，支持智能平面边界光影融合（Heal）与纹理仿制（Clone）及实时分屏/按住对比未修复原片；
  - **外部 `.cube` 文件夹批量导入与 `3:2` 实时预览库**：支持多文件与整目录递归导入 `17³–65³` `.cube` LUT（自动归一化至 `33³` 并持久化于本地 IndexedDB 仓库）；
  - **全屏接触印相挑片灯箱（`G` 键）、双图同步放大比对（`X` 键 + `Z` 双蔡司放大镜）与 13 模块选择性参数同步（`Ctrl+Shift+S`）**；
  - **九宫格个人透明签名水印**：支持在纯净无框裸片及全部 34 款画框内画幅的九宫格任意方位压印透明 PNG/SVG 手写签名或朱砂篆印（含智能反色墨水与新导入底片自动套用记忆）。
- **强传染开源与分轨资产保护架构（`v2.7.0`）**：
  - **100% 开源全功能免费开放**：完整开放全部 16F RAW 直解、81λ 光谱乳剂与迫冲药水库、8 层局部蒙版、`6400px` 无损 PNG/TIFF 与 300 DPI 画册 PDF 导出，无任何订阅锁、云端上传或激活码门禁；
  - **分轨知识产权保护**：自 `v2.7.0` 起主程序源码采用 **`GNU AGPL-3.0`**（防止闭源改皮售卖与闭源 SaaS 部署，并支持商业双授权），74 款色典、81λ 标定表与 34 款画框素材适用 **`CC BY-NC-ND 4.0`**（`ASSETS_LICENSE.md`）；历史发行版（`<= v2.6.1`）保留原 `Apache-2.0` 协议不变；
  - **内置防倒卖与出处验证**：唯一官方免费发布渠道为 `github.com/MrDannyWu/lutfilms` 与 `www.lutfilms.com`，并在启动引导、关于页面与导出诊断包中内置官方免费出处提示，严禁任何第三方有偿搬运倒卖。
  - **Windows `.exe` / macOS `.dmg` 纯原生独立桌面架构**：提供无控制台黑框的纯原生独立桌面客户端（`dist/LUTFILMS/LUTFILMS.exe` / `启动桌面版.bat`）、单文件图形安装向导（`LUTFILMS_Setup_v2.7.0_x64.exe`）与 `Tauri v2` 原生 Sidecar 壳层（`desktop/src-tauri/`），支持单实例唤醒、原生系统「另存为」对话框、导出后一键定位成片、首次启动 30 秒聚光灯交互引导，以及便携式 **`.lutfilmsproj` 潜影工程归档**（`Ctrl+S / Ctrl+O` 或拖入画布秒级还原整套多图调色与手绘蒙版，兼容旧版 `.actinorproj`）。
- **潜影配方分享卡（隐写 PNG / `.lutfilms.json`）、摄影集 Zine PDF 与宽色域母版封装**：
  - 支持导出嵌入完整拍摄 EXIF 与 `sRGB` / `Display P3` ICC v2.4 配置文件的 **4:4:4 JPEG**、**无损 PNG**、**归档 TIFF** 及批量 **ZIP**；
  - 支持导出内嵌无损 `LutFilmsRecipe` 数据块的 `1080×1520` 配方分享卡 PNG（拖回视口即可一键还原参数）及多页 300 DPI **摄影画册 Zine PDF**。

---

## 快速启动

### 方式一：Windows 一键启动（日常使用推荐）

双击项目根目录下的 [启动.bat](./启动.bat)：
- 启动器会自动检测本地虚拟环境、寻找空闲端口（默认 `http://127.0.0.1:8765`），并在健康检查通过后自动在默认浏览器打开 **LUTFILMS · 潜影台** 工作站界面；
- 关闭命令行窗口即可安全停止本地服务。

### 方式二：启动独立桌面客户端模式 / 一键打包 `.exe` 与 `.dmg`

```powershell
# 直接以无黑框原生独立桌面窗口模式启动（支持原生另存为对话框与一键定位文件）
.\启动桌面版.bat

# 一键编译 Windows 独立桌面发行包 (dist\LUTFILMS\LUTFILMS.exe) + 单文件安装包并执行全链路自检
powershell -NoProfile -ExecutionPolicy Bypass -File packaging\build_windows.ps1 -BuildInstaller
```

在 macOS 上构建 64 位独立 `LUTFILMS.app` 与 `.dmg` 安装镜像（自动按当前芯片架构产出 `macOS-arm64.dmg` 或 `macOS-x86_64.dmg`，GitHub Releases 自动并行编译两套 64 位版本）：

```bash
chmod +x packaging/build_macos.sh && ./packaging/build_macos.sh
```

### 方式三：命令行手动运行（开发与局域网 Web 模式）

```powershell
# 启动后端与已构建静态前端服务
backend\.venv\Scripts\python.exe backend\run_server.py
```

如需进入前端热更新开发模式或重新编译打包：

```powershell
cd frontend
npm install
npm run dev      # 开发调试模式 (Vite HMR -> 代理至 127.0.0.1:8765)
npm run build    # 编译生产静态资源至 ../backend/static/
```

---

## 工程目录结构

```text
lutfilms/
├── 启动.bat                        # Windows Web/局域网模式一键启动脚本
├── 启动桌面版.bat                  # Windows 无黑框独立桌面客户端启动脚本
├── 一键打包_Windows.bat            # Windows 一键编译绿色版 + 单文件图形安装包 (.exe)
├── 一键打包_macOS.command          # macOS 一键构建 LUTFILMS.app + 拖拽式安装镜像 (.dmg)
├── LICENSE                        # GNU AGPL-3.0 开源主协议（v2.7.0+ 适用，严防闭源套壳与云端白嫖）
├── NOTICE                         # 强制保留的作者署名、防倒卖官方出处声明与双版本协议边界说明
├── ASSETS_LICENSE.md              # 74款色典、81λ标定曲线与34款画框资产 CC BY-NC-ND 4.0 分轨授权协议
├── THIRD_PARTY_NOTICES.md         # 第三方开源库许可清单、先驱致敬与商标非关联声明
├── VERSION                        # 全栈统一语义化版本真源 (当前 v2.7.0)
├── CHANGELOG.md                   # 版本迭代演进日志
├── AGENTS.md                      # 工程规范、Git 按功能点自动 Commit 与发版准则
├── README.md                      # LUTFILMS · 潜影台总览与快速入口
├── website/                       # www.lutfilms.com 展览级纯静态官网 (含前后对比台与配方解码器)
│   ├── index.html                 # 官网主页面 (双材质主题切换 / 显影对比 / 81λ 光谱仪 / 配方解析)
│   ├── atelier.css                # 毫米光学网格与银盐钛灰/白昼亚麻双主题样式
│   ├── atelier.js                 # 实时分屏前后对比渲染、游标鼓轮、PNG 隐写块解析引擎
│   └── releases/latest.json       # 自动同步的官方静态版本更新清单
├── packaging/                     # 跨平台独立桌面打包与自检流水线
│   ├── LUTFILMS.spec              # PyInstaller 独立桌面编译规格 (Windows .exe / macOS .app)
│   ├── build_native_win_installer.py # 零外部依赖 Windows 原生暗色图形单文件安装包编译器
│   ├── LUTFILMS_Setup.iss         # Inno Setup 6 Windows 单文件安装包与 .lutfilmsproj 关联脚本
│   ├── generate_release_manifest.py # 自动生成官网静态更新源 dist/latest.json 与 SHA-256 清单
│   ├── pyi_hooks/hook-pydantic.py # Pydantic v2 冻结打包兼容 Hook
│   ├── generate_icons.py          # 暖曜石 24K 金圈光圈多分辨率 .ico / .png 图标生成器
│   ├── build_windows.ps1          # Windows 一键编译 LUTFILMS.exe + 自动自检脚本
│   └── build_macos.sh             # macOS 一键构建 LUTFILMS.app + .icns + .dmg 镜像脚本
├── desktop/                       # 原生图标资产与 Tauri v2 跨平台 Rust 宿主工程
│   ├── icons/                     # 多尺寸应用图标 (lutfilms.ico / icon.png / 128x128@2x.png)
│   └── src-tauri/                 # Tauri v2 原生窗口与 Sidecar 生命周期管理 Rust 工程
├── docs/
│   ├── ARCHITECTURE.md            # 系统架构、81波段光谱化学管线与16F着色器白皮书
│   ├── DEVELOPMENT.md             # 开发者指南、REST API 契约、桌面打包与扩展手册
│   └── USER_GUIDE.md              # 全功能详解与暗房实战操作手册
├── backend/
│   ├── desktop_app.py             # 独立桌面宿主入口、单实例锁、Tauri Sidecar 与 --self-test 自检
│   ├── run_server.py              # Web/局域网端口自适应探测与浏览器唤醒启动器
│   ├── requirements.txt           # Python 依赖清单 (FastAPI, rawpy, Pillow, NumPy 等)
│   ├── pytest.ini                 # 自动化回归测试配置
│   ├── logs/
│   │   └── lutfilms.log           # 自动轮转结构化运行日志 (桌面版自动落盘至系统 AppData)
│   ├── app/
│   │   ├── runtime_paths.py       # 源码 / PyInstaller 冻结包 / Tauri Sidecar 统一路径解析器
│   │   ├── desktop_bridge.py      # 跨平台原生另存为/打开对话框、DWM 四主题同步、文件关联与回环守卫
│   │   ├── update_checker.py      # 零服务器成本双源检查更新与内置 CHANGELOG.md 解析引擎
│   │   ├── version.py             # 自动读取 VERSION 的全栈版本模块
│   │   ├── main.py                # FastAPI 路由、桌面桥接、.lutfilmsproj 工程与静态资源托管
│   │   ├── spectral_engine.py     # 380nm-780nm (81波段) 卤化银光谱化学与相纸印相求解引擎
│   │   ├── logger.py              # 轮转文件 + 控制台 + 内存环形缓冲日志引擎
│   │   ├── raw_decoder.py         # LibRaw 16-bit P3 解码、ISP 色度补偿与四层 EXIF 解析
│   │   ├── workspace_store.py     # 跨平台首选项、磁盘 LRU 缓存块、文件夹秒开与 .lutfilmsproj 归档
│   │   ├── color_analyzer.py      # OKLab 光度测算、七色段普查、五色卡聚类与最优传输 LUT 提取
│   │   ├── export_writer.py       # 4:4:4 JPEG / PNG / TIFF / 300-DPI Zine PDF 与 P3 ICC 封装
│   │   └── sample_generator.py    # 16-bit 标准 24 色卡标板与日光植物测试样张生成器
│   ├── static/                    # 前端 Vite 生产编译产物 (含 MiSans VF WOFF2 切片)
│   └── tests/
│       └── test_backend.py        # 光谱物理、色度精度、开源合规、桌面桥接与工程归档全量单测
├── frontend/
    ├── package.json               # 前端依赖配置 (lutfilms-optical-bench v2.7.0)
    ├── public/donate/             # 微信 wechat.png / 支付宝 alipay.png 赞赏码静态目录
    └── src/
        ├── aboutConfig.ts         # 作者署名、官网/GitHub、赞赏通道、开源致敬与商标声明配置
        ├── i18n.ts                # 简体中文 / English 双语导航字典与翻译辅助函数
        ├── main.tsx               # 应用入口与小米 MiSans VF 可变字体切片载入
        ├── App.tsx                # 潜影台主控状态机、光谱/蒙版/遮烧/祛斑/挑片与母版导出编排
        ├── api.ts                 # 后端二进制 Float16 / 光谱 LUT 流 / 桌面桥接 / PDF 通信层
        ├── logger.ts              # 前端客户端事件记录与异常自动回传器
        ├── types.ts               # 全局色彩配方、多层局部蒙版、污点修复、画框与配方包定义
        ├── styles.css             # 四套艺术器物主题、悬浮画廊三岛布局与多端响应式样式表
        ├── engine/
        │   ├── colorMath.ts       # sRGB/P3/OKLab 变换、向后兼容配方归一器与 .cube 三线性重采样
        │   ├── customLutStore.ts  # 外部 .cube 文件夹批量导入与本地 IndexedDB 永久仓库
        │   ├── filmProfiles.ts    # 74 款潜影色典/银盐母本/黑金夜景 33³ 3D LUT 合成与导出
        │   ├── profileThumbnails.ts # 共享离屏 WebGL2 上下文的实时真图缩略图渲染器
        │   ├── recipeCardExporter.ts # PNG tEXt CRC-32 无损配方隐写卡与画册跨页渲染器
        │   ├── spotHealEngine.ts  # 16-bit 线性空间自动寻源污点修复与平面边界光影融合求解器
        │   ├── watermarkStore.ts  # 九宫格个人透明签名水印记忆仓库与矢量手写签名生成器
        │   └── webglRenderer.ts   # RGBA16F 多通道管线 (含多层蒙版/16F遮烧/试条/旋焦移轴/伪色)
        ├── frames/
        │   ├── brandLogos.ts      # 18 款相机与胶片品牌绘制前精确测量矢量徽标引擎
        │   └── frameRenderer.ts   # 34 款防碰撞画框、九宫格裸片签名水印与五格试条叠印引擎
        └── components/
            ├── CommandPalette.tsx     # Ctrl + K 瞬时光学指令、74 色典、34 画框与主题检索台
            ├── ContactLightboxOverlay.tsx # G 键全屏网格接触印相挑片灯箱墙
            ├── CropStageOverlay.tsx   # 画布八向比例锁裁剪框、构图辅助线与两点水平拉直标尺
            ├── DirectManipulationOverlay.tsx # 画布在场控制柄 (渐变/椭圆/GND/移轴) 与双圈羽化画笔准星
            ├── DualCompareStage.tsx   # X 键双图同步缩放焦点比对台 (联动双蔡司放大镜)
            ├── FolderWorkspaceModal.tsx # 暗色本地磁盘/文件夹工作区与缓存路径浏览器
            ├── OnboardingTour.tsx     # 首次启动 30 秒四步聚光灯镂空交互引导组件
            ├── OpticalLoupeOverlay.tsx # Z 键在场 200%/400% 蔡司圆盘像素放大镜与明度检视仪
            ├── PreferencesModal.tsx   # 首选项、四套器物材质主题、开源致敬与系统诊断中心
            ├── SelectiveSyncModal.tsx # Ctrl+Shift+S 十三模块选择性参数批量同步弹窗
            ├── SpotHealStageOverlay.tsx # Q 键在场污点修复目标/取样双环交互覆盖层
            ├── LiveHistogram.tsx  # 四合一专业审片示波器 (直方图/Parade/肤色矢量/十区伪色)
            ├── ObsidianTooltip.tsx # 全局统一智能防裁切悬停提示层
            ├── ToneCurveEditor.tsx # 四通道 Fritsch-Carlson 单调三次样条交互曲线仪
            ├── ColorWheelControl.tsx # 暗部/中调/高光三路 OKLab 色相饱和度轨迹球
            └── PrecisionSlider.tsx # 镜头游标刻度鼓轮与 Y/M/C 双色向滤光渐变阻尼推子
```

---

## 文档导航

0. **[工程规范与 Git 自动提交/版本准则 (`AGENTS.md`)](./AGENTS.md)**
   规定 `LUTFILMS · 潜影台` 命名红线、按功能点原子化自动 `git commit` 规范、`1.0.0` 起步的 SemVer 版本同步机制与提交前测试门禁。
1. **[系统架构与光学色彩科学设计 (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)**
   深入解析前后端双核拓扑、81 波段朗伯-比尔光谱化学印相数学模型、GPU 空间 DIR 显影抑制剂耦合、16-bit Linear Display P3 管线、四面体 3D LUT 插值与防碰撞画框排版算法。
2. **[开发者指南与 API 参考 (`docs/DEVELOPMENT.md`)](./docs/DEVELOPMENT.md)**
   涵盖开发环境搭建、REST API 请求/响应规范（含二进制光谱求解流接口）、扩展新乳剂光谱模型与新画框版式教程、结构化日志排障及自动化测试套件说明。
3. **[功能详解与用户使用手册 (`docs/USER_GUIDE.md`)](./docs/USER_GUIDE.md)**
   面向摄影师与日常用户的完整操作手册：包含五维工作台导览、`02 光谱` 三阶化学暗房实战冲印指南、74 款潜影色典选片技巧、自动最佳影调、局部留色去杂色以及宽色域无损导出全流程。

---

## 开源许可、资产分轨授权与第三方商标声明

- **官方唯一免费渠道声明**：**LUTFILMS · 潜影台** 由独立作者 **DannyWu** 发布并永久免费提供下载，唯一官方渠道为 `https://github.com/MrDannyWu/lutfilms` 与 `https://www.lutfilms.com`。**若您从闲鱼、淘宝等非官方渠道付费购得，请立即申请退款并举报违规卖家。**
- **双轨授权体系**：
  - **主程序源码（`v2.7.0+`）**：基于 **[GNU AGPL-3.0](./LICENSE)** 发布（任何修改分发或提供网络/云端服务均须同等开源）；企业闭源或商业 OEM 集成需联系 `mrdanny1024@gmail.com` 获取商业授权。历史版本（`<= v2.6.1`）继续适用其原 `Apache-2.0` 协议。
  - **创意色彩与画框资产**：74 款潜影色典、81 波段标定参数表、34 款展览画框与官网设计资产适用 **[`ASSETS_LICENSE.md`](./ASSETS_LICENSE.md)**（`CC BY-NC-ND 4.0`），严禁提取转卖（摄影师使用本软件调色与装裱导出自己的摄影作品完全自由免费，不受限制）。
  - **归属与防篡改**：所有衍生分发必须完整保留 **[`NOTICE`](./NOTICE)** 与 **[`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)**；架构防逆向与确权清单详见 **[`docs/IP_AND_ARCHITECTURE_SECURITY.md`](./docs/IP_AND_ARCHITECTURE_SECURITY.md)**。
- **第三方商标非官方关联声明**：本软件及文档中提及的相机、镜头、胶卷、冲扫仪与相纸品牌名称（如 Fujifilm、Kodak、Leica、Hasselblad、Sony、Zeiss、Nikon、Canon、Olympus、Minolta、Ricoh、Pentax、Ilford、Polaroid 等）仅用于拍摄文件 EXIF 元数据客观指代与传统银盐感光度学术参照，相关商标均归各自权利人所有。**LUTFILMS · 潜影台** 为独立开源项目，与上述任何品牌不存在官方隶属、授权、背书或赞助关系。

---

## 赞赏与支持作者（Sponsorship & Tipping）

**LUTFILMS · 潜影台** 由独立开发者 **DannyWu** 设计与持续维护，坚持零云端上传、无广告与全功能免费开源。如果这座桌面光谱暗房曾助力过你的日常出片，欢迎点击右上角 **Star** 鼓励，或扫码请作者喝一杯暗房冲印咖啡（完全自愿）：

<table>
  <tr>
    <td align="center">
      <img src="./frontend/public/donate/wechat.png" alt="微信赞赏码" width="210" /><br />
      <strong>微信赞赏 (WeChat)</strong><br />
      <sub>扫码支持 81λ 光谱引擎与开源长期维护</sub>
    </td>
    <td align="center">
      <img src="./frontend/public/donate/alipay.png" alt="支付宝收款码" width="210" /><br />
      <strong>支付宝 (Alipay)</strong><br />
      <sub>扫码请作者喝一杯暗房冲印咖啡</sub>
    </td>
  </tr>
</table>

- **交流与商业双授权咨询**：`mrdanny1024@gmail.com` · [www.lutfilms.com](https://www.lutfilms.com) · [GitHub Issues](https://github.com/MrDannyWu/lutfilms/issues)
