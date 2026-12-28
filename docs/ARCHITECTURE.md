# LUTFILMS · 潜影台 — 系统架构与81波段光谱色彩科学白皮书

本文档阐述 **LUTFILMS（潜影台）** 本地光学工作站的整体软件架构、380nm–780nm（81波段）物理光谱化学印相模型、16-bit 宽色域色彩管线、WebGL2 实时多通道空间着色器、Canvas2D 防碰撞矢量装裱机制以及母版元数据封装原理。

---

## 1. 整体双核架构拓扑

LUTFILMS 采用 **「Python 81波段光谱化学与重资产编解码层 + WebGL2 60fps 空间光学渲染层」** 解耦架构，兼顾纯物理波长积分精度与毫秒级 60fps 交互流畅度：

```mermaid
flowchart LR
    subgraph Input["输入源"]
        RAW["相机原生 RAW<br/>ARW/RAF/CR3/NEF/DNG"]
        STD["标准位图<br/>JPEG/PNG/TIFF/WebP"]
        REF["参考样片 / 外部 .cube"]
    end

    subgraph Backend["Python 光谱物理与编解码后端 (FastAPI)"]
        DEC["raw_decoder.py<br/>LibRaw 16-bit P3D65 + ISP 色度补偿"]
        SPEC["spectral_engine.py<br/>81波段 (380-780nm) 卤化银化学与相纸印相求解器"]
        EXIF["四层 EXIF 提取器<br/>exifread + Pillow + CR3/RAF 扫描"]
        ANA["color_analyzer.py<br/>OKLab 光度分析 + 5色卡 + 最优传输 LUT"]
        ENC["export_writer.py<br/>4:4:4 JPEG / PNG / TIFF + EXIF & P3 ICC"]
        LOG["logger.py<br/>lutfilms.log 轮转日志 + 环形缓冲"]
    end

    subgraph Frontend["前端 GPU 实时暗房工作站 (React + WebGL2)"]
        TEX["RGBA16F HALF_FLOAT<br/>Linear Display-P3 纹理"]
        DIFF["Pass 1A / 1B 分离高斯漫射<br/>片幅缩放 Halation 红晕 + HDF 柔焦"]
        GRADE["Pass 2 主显影着色器<br/>WB -> 空间 DIR 抑制剂效应 -> OKLab 分区影调 -> 样条曲线 -> 四面体 33³ 光谱/母本 LUT -> 局部留色 -> 片幅缩放 CMY 颗粒"]
        FRAME["frameRenderer.ts + brandLogos.ts<br/>34 款防碰撞画框 + 18 款预测量矢量徽标"]
    end

    RAW --> DEC
    STD --> DEC
    RAW --> EXIF
    STD --> EXIF
    DEC --> ANA
    DEC -->|"二进制 Float16 流"| TEX
    SPEC -->|"~20ms 二进制 Float32 33³ 光谱流"| GRADE
    ANA -->|"autoParams / 色段 / 五色卡"| GRADE
    REF --> ANA
    TEX --> DIFF
    TEX --> GRADE
    DIFF --> GRADE
    GRADE --> FRAME
    FRAME -->|"全分辨率 PNG 画布流"| ENC
```

---

## 2. 81波段（380nm–780nm）物理光谱化学印相引擎

代码位置：[spectral_engine.py](file:///i:/Workspace/Ai/lutfilms/backend/app/spectral_engine.py)

传统预设 LUT 仅将「胶卷 + 冲洗 + 扫描仪」焊死为单一静态曲线，无法模拟真实暗房中更换相纸、迫冲药水或拧动放大机双色向滤光头时的非对角光谱交叉吸收。LUTFILMS 在 `spectral_engine.py` 中对 $33^3 = 35,937$ 个三维色度格点执行全矩阵向量化物理波长积分（单次求解仅需 `~18–25ms`，并配 LRU 缓存）：

1. **单位分解无偏光谱升维（Partition-of-Unity Spectral Upsampling）**：
   在 `492nm` 与 `586nm` 构建平滑 Sigmoid 单位分解三基函数（保证在全部 81 个波长上三基之和恒等于 `1.0`），并耦合 CIE 1931 $2^\circ$ 标准观察者与 D65 光源逆算精确色度算子 `UPSAMPLE_MAT`。任意中性灰输入 `(v, v, v)` 升维后在机器精度下严格还原为平坦常数反射率谱 $S(\lambda) \equiv v$，彻底杜绝合成同色异谱偏色。
2. **三层卤化银感光积分与富士第四感色青层抑制**：
   计算场景反射光谱与光源功率谱乘积在红、绿、蓝三层卤化银光谱灵敏度曲线上的对数曝光积分 $\log_{10} E$；针对 `Fujifilm Pro 400H / Reala Ace` 额外引入 `505nm` 第四感色层交叉抑制项，精准还原青绿阴影层次并消除荧光绿偏。
3. **显影药水化学动力学与跳漂留银（Chemical Bath & Bleach Bypass）**：
   模拟 `C-41`、`ECN-2`（CD-3 低反差电影原汤，拓展高光肩部宽容度）、`E-6`（支持彩色负片正冲负/负冲正交叉偏色）、`Push +1 / +2`（各层特征曲线非对称陡峭化与本底灰雾抬升）、`Pull -1` 减感冲洗，以及层间化学 DIR 耦合矩阵与 `0–100%` 跳漂留银（残留金属银叠加高反差消色差密度）。
4. **朗伯-比尔定律（Beer-Lambert Law）81波段染料透射与片基橙色遮罩**：
   将显影生成的青（Cyan）、品红（Magenta）、黄（Yellow）染料浓度乘以包含副吸收峰的真实染料消光光谱矩阵 `DYE_NEG_MATRIX`，叠加彩色负片特有的耦合剂橙色片基遮罩光谱 `ORANGE_MASK_BASE`，求得底片透射谱 $T_{\text{film}}(\lambda) = 10^{-D(\lambda)}$。
5. **双色向放大机滤光头与银盐相纸 / 冲扫仪互易印相**：
   模拟 `3100K` 卤素放大机灯泡穿过底片与 Durst/Omega 标准双色向 `Yellow / Magenta / Cyan` 滤光玻璃后的透射光束，自动在 `18%` 中灰曝光帧完成滤光头基准校平，再送入 `Kodak Endura`、`Fuji Crystal Archive`、`Kodak 2383` 院线印片胶片或 `Frontier SP-3000 / Noritsu HS-1800` 光学传感器完成二次 H-D 密度映射，最终积分回 D65 标准观察者空间并经 OKLCH 保相角软色域压缩输出。

---

## 3. 相机原生 RAW 16-bit 宽色域解码与 IDT 色度还原

代码位置：[raw_decoder.py](file:///i:/Workspace/Ai/lutfilms/backend/app/raw_decoder.py)

LUTFILMS 在 `_decode_raw_linear_p3` 中实现了完整的 **相机标准输入设备变换（IDT）**：
1. **高光无损裁剪模式解拜耳**：调用 `raw.postprocess(output_bps=16, output_color=rawpy.ColorSpace.P3D65, gamma=(1, 1), highlight_mode=rawpy.HighlightMode.Clip)` 直接输出 16-bit 线性 `Display P3 (D65)` 数据。
2. **光学暗耀斑与黑电平扣除**：计算亮度 `0.35%` 分位数并以 `0.86` 安全系数扣除传感器本底灰雾。
3. **多分区矩阵测光**：联合评估中调 `P50`、亮部 `P85` 与高光保护点 `P99.2`，在保留 `2.2` 超白浮点余量的前提下锚定主体中灰。
4. **OKLab 感知色度基准还原（`_apply_raw_isp_colorimetric_base`）**：在 `OKLab` 空间严格保持中性灰轴零偏色的同时，施加相机标准中调反差（`gamma = 1.15`）与 `1.38x` 亨特效应色纯度补偿。

---

## 4. 四层容错 EXIF 光学参数提取机制

代码位置：[raw_decoder.py](file:///i:/Workspace/Ai/lutfilms/backend/app/raw_decoder.py#L217-L435)

系统采用四层渐进合并策略，严格只读取当前照片自身携带的元数据（无 EXIF 原图保持字段留空，绝不串用样张默认值）：
1. **第一层（`exifread` 标准流解析）**：提取常规 JPEG、TIFF、ARW、NEF、ORF、DNG 拍摄参数。
2. **第二层（`Pillow getexif()` + `Exif IFD 0x8769` + `tag_v2`）**：补齐 PNG `eXIf` 块、WebP 与归档 TIFF，并支持 APEX 光圈快门分式逆算。
3. **第三层（全段二进制容器扫描 `_scan_embedded_exif_slices`）**：针对富士 `.RAF` 多段 `Exif\x00\x00` 与佳能 `.CR3`（`CMT1 / CMT2` 盒）遍历全部内嵌 TIFF 切片，杜绝缩略图空段遮蔽主拍摄段。
4. **第四层（品牌与机身名称清洗）**：自动剥离重复品牌前缀并映射至 14 款对应矢量徽标 ID。

---

## 5. WebGL2 实时多通道空间光学管线

代码位置：[webglRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/webglRenderer.ts)

### 5.1 物理片门毫米缩放（`u_formatScale`）与双路高斯漫射
真实胶片颗粒与背散射红晕的物理尺寸恒定（微米/毫米级），因此画幅越大，单位画面视野内的颗粒与红晕越细腻。LUTFILMS 按真实底片片门对角线引入 `u_formatScale`（`135半格 1.42x`、`135全幅 1.00x`、`645 0.64x`、`6×6 0.60x`、`6×7 0.51x`、`4×5页片 0.28x`），同步缩放：
- **Pass 1A（胶片防光晕层散射 Halation）** 的双向 13-tap 高斯采样半径；
- **Pass 2 空间层间 DIR 抑制剂耦合** 的微邻域探测半径；
- **Pass 2 三层 CMY 彩色染料云颗粒** 的晶胞尺寸。

### 5.2 空间层间 DIR 显影抑制剂耦合（Spatial DIR Coupler）
真实彩色负片在显影反应剧烈的高密度边缘会向邻近像素与相邻感色层释放显影抑制剂（Development Inhibitor Releasing Coupler），产生经典的 **Eberhard 边缘锐度效应** 与高反差边界微色纯度提纯。`MASTER_GRADE_SHADER` 通过旋转四点十字邻域在 OKLab 空间实时计算局部拉普拉斯密度差与邻域色度纯度对比，赋予数字图像真正的化学胶片立体微反差。

### 5.3 16-bit 场景线性局部遮挡与加光（Dodging & Burning）与五格印相试条
- **线性光通量乘算（`exp2(localEv)`）**：在进入非线性影调曲线前，将可旋转染色中灰渐变镜（`GND`）、径向追光/压光遮罩与 `TEXTURE6` 手绘柔边涂层（`128/255 = 0.000 EV` 无损零点编码）叠加为局部曝光量偏移，高光压暗时平滑拉回超白层次，绝不产生 gamma 空间涂灰现象。
- **放大机五格分步试条（`u_testStripMode`）**：在着色器与 Canvas2D 叠印层共享严格的 `14°` 斜切卡纸坐标方程 $s = \text{clamp}((u - 0.5)\cdot 0.90 + (v - 0.5)\cdot 0.20 + 0.5, 0, 1)$，支持点击画面任一试条逆向映射回精确档位偏移。

### 5.4 传奇镜头像差、胶片有机漏光与四合一广播级示波器
- **光学像差合成**：在外场径向掩膜上执行 5-tap 切向弧度卷积模拟匹兹伐/八枚玉边缘微旋焦（Swirl Bokeh），以双圆瞳孔偏轴解析交叠面积公式模拟 Noctilux 机械口径蚀（Cat's-Eye），并以 8-tap 可旋转条带核模拟大画幅沙姆移轴焦平面（Scheimpflug Tilt-Shift）及 2x 柱面镜水平拉丝眩光。
- **零额外回读四合一示波器与十区伪色**：复用 `160×106` 缩略采样像素流直接绘制三路 `RGB Parade` 分量波形与带 `-123°` 标准人像肤色校准轴（Skin I-Line）的 `Vectorscope`；开启 `十区伪色` 时先采集真实光度分布再叠印安塞尔·亚当斯 `Zone 0–X` 光谱伪色，保证溢出统计与柱状图零失真。

### 5.5 四面体插值 $33^3$ 3D LUT 与显存上下文回收
- **宽色域保持型四面体插值（Tetrahedral Interpolation）**：沿 `[0,0,0] -> [1,1,1]` 主对角线剖分 6 个四面体，仅对 4 个顶点加权，中性灰对角线 **100% 零串色**，并通过 `wideDelta` 残差回加保留超出 sRGB 边界的 `Display P3` 色彩。
- **上下文确定性销毁（`dispose()`）**：单张、批量 ZIP 或画册 Zine PDF 导出完成后立即释放全部纹理、FBO 并调用 `WEBGL_lose_context.loseContext()` 归还浏览器上下文槽位。

---

## 6. 防碰撞矢量装裱、PNG 配方隐写与宽色域母版封装

代码位置：[brandLogos.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/brandLogos.ts)、[frameRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/frameRenderer.ts)、[recipeCardExporter.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/recipeCardExporter.ts)、[export_writer.py](file:///i:/Workspace/Ai/lutfilms/backend/app/export_writer.py)

1. **绘制前字形精确测量（`computeExactLogoWidth`）**：14 款品牌徽标在落笔前逐字符计算真实像素总宽，超宽时自动等比缩放字高，彻底杜绝色卡或参数遮挡徽标。
2. **自适应防溢出文本排版（`drawFittedText`）**：空间不足时先在 `100% -> 62%` 平滑缩字，仍超宽时二分查找精确截断。
3. **IEEE 802.3 CRC-32 PNG `tEXt` 无损配方隐写**：在 `1080×1520` 配方分享卡 PNG 的 `IEND` 块前注入 `LutFilmsRecipe` 数据块（读取时同时兼容旧版 `ActinorRecipe`），使社交分享图本身即可直接拖回视口无损复现全套光谱与曲线参数。
4. **4:4:4 无损色度、ICC v2.4 Display P3 与 300 DPI Zine PDF 封装**：JPEG 强制 `subsampling=0` 全色度采样，手工构造标准 Bradford D50 适应 `Display P3` ICC 配置文件并写回完整二进制 EXIF；多图画册按封面、图版与冲印索引跨页封装为 300 DPI PDF。

---

## 7. v2.0 跨平台独立桌面运行时与系统桥接架构

代码位置：[desktop_app.py](file:///i:/Workspace/Ai/lutfilms/backend/desktop_app.py)、[runtime_paths.py](file:///i:/Workspace/Ai/lutfilms/backend/app/runtime_paths.py)、[desktop_bridge.py](file:///i:/Workspace/Ai/lutfilms/backend/app/desktop_bridge.py)、[main.rs](file:///i:/Workspace/Ai/lutfilms/desktop/src-tauri/src/main.rs)

1. **三态统一资源寻址（`runtime_paths.py`）**：自动适配源码开发态、`PyInstaller` 冻结态（`sys._MEIPASS` 只读静态资源包）与 `Tauri v2` 原生 Sidecar 态；桌面运行时强制将轮转日志、用户配置、工程会话与 16F 纹理 LRU 缓存隔离至操作系统标准用户数据目录，确保安装于只读目录（如 `Program Files` 或 `/Applications`）时零权限冲突。
2. **回环安全系统桥接（`desktop_bridge.py`）**：通过进程内 Win32 `comdlg32` / `shell32` 与 macOS `osascript` 实现零外部依赖的原生「另存为」、工程打开及文件管理器高亮定位（`explorer.exe /select` / `open -R`），并施加严格回环与桌面会话令牌校验，防止局域网浏览端误触发宿主机系统窗口。
3. **纯原生桌面 GUI 窗口宿主（零外部浏览器依赖）**：基于 `pywebview` 在主线程直接创建原生 Win32 窗体（内嵌 `CoreWebView2` 组件并调用 `DwmSetWindowAttribute` 注入 `#0B0A09` 暖曜石暗色标题栏与 Per-Monitor V2 高分屏感知）或 macOS Cocoa `NSWindow`（内嵌 `WKWebView`），完全脱离外部浏览器进程，关窗即刻退出同进程光谱引擎；同时兼容 `Tauri v2` Rust 原生窗口通过 `LUTFILMS_SIDECAR_READY` 管道握手托管。

