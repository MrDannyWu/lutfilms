# LUTFILMS · 潜影台 — 系统架构、81波段光谱物理与16F光学管线白皮书

本文档系统阐述 **LUTFILMS（潜影台，`v2.6.1`）** 本地光学工作站的整体双核拓扑、380nm–780nm（81波段·5nm步进）物理光谱化学印相模型、相机原生 RAW 16-bit 宽色域输入变换（IDT）与 L3 缓存分块加速架构、16-bit 线性空间污点修复方程、WebGL2 十一阶实时多通道空间着色器、外部 `.cube` 三线性重采样与 IndexedDB 永久库、防碰撞矢量装裱及结构化日志诊断体系。

---

## 1. 整体全栈双核架构拓扑

LUTFILMS 采用 **「Python Float32 向量化光谱物理与重资产编解码内核 + WebGL2 RGBA16F 60fps 空间光学渲染内核」** 双核解耦架构，在保持纯离线零云端上传隐私安全的前提下，兼顾 5nm 波长积分精度与毫秒级 60fps 在场交互响应：

```mermaid
flowchart LR
    subgraph Sources["多模态输入源"]
        RAW["相机原生 RAW<br/>ARW/RAF/CR3/NEF/DNG/ORF/RW2"]
        STD["标准图像位图<br/>JPEG/PNG/TIFF/WebP"]
        CUBE["外部 3D LUT 目录<br/>17³-65³ .cube / 配方卡 PNG"]
        PROJ["便携潜影工程<br/>.lutfilmsproj / 本地文件夹工作区"]
    end

    subgraph Backend["Python 光谱物理与高速缓存后端 (FastAPI)"]
        BOOT["/api/bootstrap<br/>单往返冷启动聚合握手"]
        DEC["raw_decoder.py<br/>LibRaw 16-bit P3D65 + 2x2 整数分箱 + L3 分块 Float32 IDT"]
        EXIF["四层容错 EXIF 扫描器<br/>exifread + Pillow IFD + CR3/RAF 容器切片"]
        SPEC["spectral_engine.py<br/>81波段 (380-780nm) 卤化银显影与双色向相纸印相求解器"]
        ANA["color_analyzer.py<br/>余弦投影色段普查 + OKLab 测光 + 最优传输 LUT"]
        STORE["workspace_store.py<br/>可配置磁盘 LRU 16F 缓存块 + 伴生配方自动存盘"]
        ENC["export_writer.py<br/>4:4:4 JPEG / PNG / 16-bit TIFF / 300-DPI Zine PDF + P3 ICC"]
        BLOG["logger.py<br/>5MBx4 轮转日志 + 500 条环形缓冲 + 脱敏诊断包导出"]
    end

    subgraph Frontend["前端 GPU 实时暗房工作站 (React 18 + WebGL2 + Canvas2D)"]
        VAULT["customLutStore.ts + watermarkStore.ts<br/>IndexedDB .cube 永久库 + 九宫格签名记忆"]
        HEAL["spotHealEngine.ts<br/>16F 线性双环寻源污点修复 + 最小二乘平面光影拟合"]
        TEX["RGBA16F HALF_FLOAT 双纹理<br/>u_image (修复后) + u_origImage (未修复原片)"]
        DIFF["Pass 1A / 1B 分离 13-Tap 高斯漫射<br/>片门毫米缩放 Halation 红晕 + HDF 柔光"]
        GRADE["Pass 2 十一阶主显影着色器<br/>WB/遮烧/去雾 -> 8层局部蒙版 -> OKLab 分区/空间 DIR -> 样条/四面体 33³ LUT -> 留色/锐化 -> 像差/CMY 颗粒/十区伪色"]
        SCOPE["LiveHistogram.tsx<br/>节流尾沿同步四合一示波器 (直方图/Parade/肤色矢量/伪色)"]
        FRAME["frameRenderer.ts + brandLogos.ts<br/>34 款防碰撞画框 + 18 款预测量矢量徽标 + 九宫格裸片水印"]
        CULL["ContactLightbox (G) + DualCompare (X)<br/>全屏接触挑片墙 + 双联 WebGL2 焦点比对与双蔡司放大镜 (Z)"]
    end

    RAW --> DEC
    STD --> DEC
    RAW --> EXIF
    STD --> EXIF
    PROJ --> STORE
    DEC --> STORE
    DEC --> ANA
    STORE -->|"IEEE-754 Float16 P3 二进制块"| HEAL
    CUBE --> VAULT
    VAULT --> GRADE
    SPEC -->|"Float32 33³ 光谱流 + LRU"| GRADE
    ANA -->|"autoParams / 七色段 / 五色卡"| GRADE
    HEAL --> TEX
    TEX --> DIFF
    TEX --> GRADE
    DIFF --> GRADE
    GRADE --> SCOPE
    GRADE --> FRAME
    GRADE --> CULL
    FRAME -->|"6400px 母版画布流"| ENC
    BOOT --> Frontend
    BLOG <-->|"统一异常回传与诊断聚合"| Frontend
```

### 1.1 核心子系统职责矩阵

| 层级 | 核心模块 | 关键技术职责 |
| :--- | :--- | :--- |
| **宿主与桥接层** | [desktop_app.py](file:///i:/Workspace/Ai/lutfilms/backend/desktop_app.py) / [desktop_bridge.py](file:///i:/Workspace/Ai/lutfilms/backend/app/desktop_bridge.py) | Win32 `CoreWebView2` / macOS `WKWebView` 原生窗口宿主、单实例互斥与命令行文件转发、Win32 DWM 四主题标题栏同步、原生文件对话框与 `.lutfilmsproj` 注册表关联 |
| **解码与缓存层** | [raw_decoder.py](file:///i:/Workspace/Ai/lutfilms/backend/app/raw_decoder.py) / [workspace_store.py](file:///i:/Workspace/Ai/lutfilms/backend/app/workspace_store.py) | LibRaw 16-bit `P3D65` 解拜耳、`uint16` `2×2` 抗锯齿整数盒式分箱、L3 缓存驻留分块 OKLab IDT、`NaN/Inf` 有限域净化、10 GB 默认磁盘 LRU 缓存块与秒开文件夹懒加载 |
| **光谱与色度层** | [spectral_engine.py](file:///i:/Workspace/Ai/lutfilms/backend/app/spectral_engine.py) / [color_analyzer.py](file:///i:/Workspace/Ai/lutfilms/backend/app/color_analyzer.py) | 81波段朗伯-比尔卤化银与双色向相纸印相积分、Shades-of-Gray 白平衡估计、余弦点积七色段普查、OKLab K-Means 五色卡提取、正则化 Monge-Kantorovich 最优传输 LUT 反解 |
| **GPU 显影层** | [spotHealEngine.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/spotHealEngine.ts) / [webglRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/webglRenderer.ts) | 16F 线性空间非破坏性灰尘祛斑、`RGBA16F` 多通道帧缓冲、8 层 `TEXTURE_2D_ARRAY` 局部蒙版、宽色域保持型四面体 $33^3$ 3D LUT 插值、Uniform 句柄哈希缓存与零堆分配渲染循环 |
| **装裱与母版层** | [frameRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/frameRenderer.ts) / [export_writer.py](file:///i:/Workspace/Ai/lutfilms/backend/app/export_writer.py) | 34 款防碰撞画框排版、18 款字形预测量矢量徽标、九宫格透明签名水印、PNG `tEXt` CRC-32 无损配方隐写、`4:4:4 JPEG / PNG / TIFF` Bradford D50 `Display P3` ICC 与 300 DPI 画册 PDF 封装 |
| **可观测性层** | [backend/app/logger.py](file:///i:/Workspace/Ai/lutfilms/backend/app/logger.py) / [frontend/src/logger.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/logger.ts) | `5 MB × 4` 自动轮转结构化文件日志、前后端双环形缓冲区时序去重聚合、WebGL 上下文丢失与未捕获异常自动回传、路径脱敏一键诊断包导出 |

---

## 2. 81波段（380nm–780nm）物理光谱化学印相引擎

代码位置：[spectral_engine.py](file:///i:/Workspace/Ai/lutfilms/backend/app/spectral_engine.py)

传统静态 LUT 将「底片 + 药水 + 冲扫」固化为不可拆分的黑盒映射，无法还原真实暗房中迫冲显影、跳漂留银或拧动放大机双色向滤光头时的非对角光谱交叉吸收。LUTFILMS 对 $33^3 = 35,937$ 个三维色度格点（外加第 `35,938` 号 `18%` 中灰自动校平基准点）在纯 `Float32` 矩阵流形上执行 81 波段物理积分：

1. **单位分解无偏光谱升维（Partition-of-Unity Spectral Upsampling）**：
   在 `492nm`（蓝绿交界）与 `586nm`（绿红交界）构建平滑 Sigmoid 单位分解三基函数 $B \in \mathbb{R}^{3 \times 81}$，严格满足 $\sum_{i=1}^3 B_{i}(\lambda) \equiv 1.0$。结合 CIE 1931 $2^\circ$ 标准观察者与 D65 光源功率谱求逆构造精确色度升维矩阵 `UPSAMPLE_MAT`，使得任意中性灰输入 $(v, v, v)$ 升维后在浮点机器精度下恒为平坦常数反射谱 $S(\lambda) \equiv v$，彻底消除合成同色异谱偏色。
2. **三层卤化银感光积分与富士第四感色层（4th Cyan Layer）交叉抑制**：
   计算场景反射谱与光源谱在红、绿、蓝三层卤化银光谱灵敏度 $Q_R(\lambda), Q_G(\lambda), Q_B(\lambda)$ 上的对数曝光量 $H = \log_{10}(E / 0.184)$。针对 `Fujicolor PRO 400H / Reala Ace / Superia`，在 `496nm` 处引入第四青敏乳剂层对红敏层的负向耦合抑制，精准还原富士胶片特有的薄荷青绿空气感与纯净肤色分离。
3. **显影药水化学动力学与跳漂留银（Chemistry & Bleach Bypass）**：
   支持 `C-41`、`ECN-2`（低反差电影原汤）、`E-6`（支持彩色负片正冲交叉偏色 Cross-Processing）、`Push +1 / +2`（表层蓝绿乳剂较底层红敏乳剂更快显影导致的真实迫冲交叉偏色与本底灰雾 $D_{\text{fog}}$ 抬升）、`Pull -1` 减感冲洗，以及层间化学 DIR 耦合矩阵与 `0–100%` 跳漂留银（残留金属银产生宽光谱消色差密度叠加）。
4. **纯 `Float32` 朗伯-比尔定律（Beer-Lambert Law）81波段透射求解**：
   将 CMY 三层染料浓度乘以包含副吸收峰的消光矩阵 `DYE_NEG_MATRIX` 并叠加负片耦合剂橙色片基遮罩 `ORANGE_MASK_BASE` 后，利用纯单精度自然指数恒等式计算光谱透射率：
   $$T_{\text{film}}(\lambda) = 10^{-D(\lambda)} = \exp\bigl(-\ln(10)\cdot D(\lambda)\bigr)$$
   避免双精度 `np.power(10.0, ...)` 类型提升，使 `35,938 × 81`（291 万次波长指数运算）在单核 CPU 上仅需约 `50ms`（命中 LRU 缓存时 `< 0.02ms`）。
5. **双色向放大机滤光头与银盐相纸 / 冲扫仪互易印相**：
   模拟 `3100K` 卤素放大机光束穿过底片与 Durst/Omega 双色向 `Yellow / Magenta / Cyan` 滤光片后的光谱分布，先在 `18%` 中灰曝光帧自动校平放大机滤光头白平衡（彻底反演橙色片基遮罩），再送入 `Kodak Endura`、`Fuji Crystal Archive`、`Kodak Vision 2383` 院线印片胶片（通过 $3\times 3$ CIE XYZ D65 线性方程组动态配平减色法印片染料中性灰密度）或 `Frontier SP-3000 / Noritsu HS-1800` 窄带光学扫描仪完成二次 H-D 映射，最后经 `OKLCH` 保相角软色域压缩输出紧凑二进制 `Float32` LUT 流。

---

## 3. 相机原生 RAW 16-bit 宽色域解码与 L3 缓存分块 IDT 架构

代码位置：[raw_decoder.py](file:///i:/Workspace/Ai/lutfilms/backend/app/raw_decoder.py)

1. **高光无损解拜耳与 `uint16` 抗锯齿整数金字塔降采样**：
   调用 `raw.postprocess(use_camera_wb=True, no_auto_bright=True, output_bps=16, output_color=rawpy.ColorSpace.P3D65, gamma=(1, 1), highlight_mode=rawpy.HighlightMode.Clip)` 直接获取全传感器分辨率 16-bit 线性 `Display P3` 数据（避免 `HighlightMode.Blend` 造成亮部去饱和发灰）。在记录真实传感器原始宽高 `originalWidth × originalHeight` 后，当目标预览边长 `max_edge` 小于原片尺寸一半时，直接在 `uint16` 域执行 `2×2` 无损整数盒式分箱（`uint32` 累加右移 2 位），将 24MP–60MP RAW 预览解码耗时降低近一个数量级。
2. **跨步采样暗耀斑扣除与多分区矩阵测光**：
   在跨步子采样亮度视图上单次求取 `P0.35 / P50 / P85 / P99.2` 分位数，以 `0.86` 安全系数扣除传感器光学暗电流黑电平，并联合中调 `P50`、亮部 `P85` 与高光保护锚点 `P99.2` 计算曝光增益，完整保留 `[0.0, 2.2]` 超白高光浮点余量。
3. **L3 缓存驻留分块 OKLab 色度基准还原（`_apply_raw_isp_colorimetric_base`）**：
   将 `Linear Display-P3 -> Linear sRGB -> LMS` 与逆变换预先融合为单精度 $3\times 3$ 矩阵 `_P3_TO_LMS_T` 和 `_LMS_TO_P3_T`，配合 `32,769` 阶单精度立方根查找表 `_CBRT_LUT` 与 `4,097` 阶相机感光 S 曲线表 `_ISP_SCURVE_LUT`，按 **每次 128 行像素条带** 流式分块处理。单块工作集严格控制在 CPU L3 高速缓存（`< 4 MB`）内，消除多张全图浮点临时数组引发的主存带宽抖动，在严格保持中性灰零偏色的前提下完成 `1.38x` 亨特效应（Hunt Effect）色纯度还原。
4. **IEEE-754 `RGBA16F` 有限域净化守卫**：
   所有写入磁盘缓存块（`workspace_store._pack_16f_binary`）或直传前端 WebGL2 `HALF_FLOAT` 纹理的线性 P3 缓冲均经过 `np.clip(np.nan_to_num(lin_p3, nan=0.0, posinf=16.0, neginf=0.0), 0.0, 16.0)` 净化，防止极端损坏 HDR 像素向 GPU 多抽头高斯模糊核传播 `NaN / Inf` 黑斑。
5. **四层容错 EXIF 提取与 18 厂牌规范化**：
   依次融合 `exifread`、`Pillow getexif() + Exif IFD 0x8769 + tag_v2`、二进制 `.CR3 (CMT1/CMT2)` / `.RAF` 多段 `Exif\x00\x00` 容器扫描器，并精确区分 `OM Digital Solutions / OM System` 与传统 `Olympus` 等机身厂牌名称及对应矢量徽标。

---

## 4. 16-Bit 线性空间非破坏性污点与灰尘修复架构

代码位置：[spotHealEngine.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/spotHealEngine.ts)、[SpotHealStageOverlay.tsx](file:///i:/Workspace/Ai/lutfilms/frontend/src/components/SpotHealStageOverlay.tsx)

与传统在最终 8-bit sRGB 成片上涂抹的修补工具不同，LUTFILMS 将污点修复严格置于 **16-bit `Linear Display-P3 Float16` 上游（所有光学漫射与颗粒之前）**：
1. **双层同心环 16 方向梯度连续自动寻源**：用户点击灰尘斑 $(x_t, y_t)$ 时，算法在 `2.4r` 与 `3.8r` 双层同心环共 32 个候选邻域采样周界像素，综合评估周界均方色差、内部梯度平滑度（避开强边缘线条跨接）与已有修复斑块冲突惩罚，自动锁定最优无尘采样源 $(x_s, y_s)$。
2. **最小二乘平面边界照明拟合（Planar Illumination Solver）**：在 `Heal` 模式下，收集圆形补丁边界环带上的全部有效像素对，对每个色彩通道独立求解线性平面照明差方程：
   $$\Delta I(u, v) = \alpha \cdot u + \beta \cdot v + \gamma$$
   其中 $(u, v)$ 为归一化补丁局部坐标。将采样源高频无尘纹理叠加平滑线性照明梯度并以三次 Hermite 羽化环融合进目标区域，即使在渐变天空或大光比墙面上点除 CMOS 灰尘亦完全无接缝色块；下游 WebGL2 随后统一施加胶片红晕与银盐颗粒，纹理过渡浑然天成。
3. **双纹理通道原片实时对比（`u_image` vs `u_origImage`）**：当存在污点修复点时，`ChromaWebGLEngine` 将修复后纹理绑定至 `TEXTURE0`（`u_image`），同时将未修复原始纹理绑定至 `TEXTURE8`（`u_origImage`），确保按住 `\` 键、按住「原片」按钮或拖拽分屏棱镜时，`ORIGINAL` 侧真实呈现未祛斑前的原始灰尘瑕疵。

---

## 5. WebGL2 十一阶实时多通道空间光学着色管线

代码位置：[webglRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/webglRenderer.ts)

```mermaid
flowchart TD
    SRC["输入纹理: RGBA16F Linear P3 (u_image / u_origImage)"] --> GEOM["Stage 0: 几何旋转内接裁剪映射 + 边缘横向色散 CA + 八枚玉切向旋焦 + 沙姆移轴散焦"]
    SRC --> DIFF["Pass 1A & 1B (1/3 分辨率 RGBA16F FBO):<br/>片门毫米缩放 13-Tap 红橙防光晕散射 (Halation) + HDF 柔光弥散 (Bloom)"]
    GEOM --> S1["Stage 1: Bradford 白平衡 + 传感器三原色校准矩阵 + 16F 线性遮烧 (GND/径向/手绘) + 五格印相试条 + 暗通道大气去雾 + 中调清晰度"]
    S1 --> S1E["Stage 1E: 8 层局部调色蒙版并发求值 (TEXTURE_2D_ARRAY 512x512x8)<br/>线性渐变 / 可旋转椭圆 / 双圈画笔 / OKLab 明度范围 / 色相范围"]
    S1E --> S2["Stage 2: >1.0 超白软膝压缩 + OKLab 感知分区影调映射 (高光/阴影/黑白场/暗角趾部/高光肩部) + 空间层间 DIR 显影抑制剂耦合"]
    S2 --> S3["Stage 3: 四通道 Fritsch-Carlson 单调三次样条曲线 (256x1 RGBA16F) + 宽色域保持型四面体 33³ 3D LUT 插值"]
    DIFF --> S4["Stage 4: 线性光子空间叠加 Halation 红晕 + HDF 柔光 + 2x 柱面变形拉丝眩光 + 海绵老化光谱漏光 + 135 片头第一帧烧灼"]
    S3 --> S4
    S4 --> S5["Stage 5-7: 人像肤色相角保护 -> OKLCH 八色段混色器 -> 自然饱和度 -> 暗部/中调/高光三路平衡色轮"]
    S5 --> S8["Stage 8: OKLCH 感知局部留色 x 空间擦除遮罩 + 非对称防白边 Mackie 纯明度光学锐化 (USM)"]
    S8 --> S9["Stage 9-11: cos⁴ 镜头暗角 + Noctilux 双圆瞳口径蚀 -> sRGB / Display-P3 目标色域映射 -> 片门缩放三层 CMY 染料云颗粒与银盐微尘 -> 安塞尔·亚当斯十区伪色"]
```

### 5.1 WebGL2 渲染热路径性能工程
1. **Uniform 句柄哈希缓存（Zero Per-Frame Driver String Lookup）**：`ChromaWebGLEngine` 在实例生命周期内通过 `masterUniforms` 与 `diffusionUniforms` 双 `Map` 缓存全部 `~98` 个着色器 Uniform 位置句柄，首帧之后每帧 `gl.getUniformLocation` 驱动字符串查询次数降为 **`0`**。
2. **预分配零 GC 渲染缓冲**：局部蒙版元数据矩阵（`lmMetaBuf`、`lmShapeABuf` 等 6 组缓冲）、8 色段混色器数组 `mixerFlatBuf`、局部留色目标数组 `selTargetFlatBuf` 以及 $33^3$ `RGBA32F` 3D LUT 转换缓冲 `lutRgba33Buf` 全部在引擎构造期一次性预分配复用，60fps 连续拖拽推子期间实现零 `TypedArray` 堆内存分配与零 GC 卡顿。
3. **示波器 GPU 回读节流与尾沿精算（Throttled & Trailing-Edge Scope Readback）**：连续 60fps 拖拽参数期间，将同步 `drawImage + getImageData` 像素回读节流至 `>= 44ms`（约 22Hz）并在松手后 `52ms` 自动触发尾沿精确采样，彻底消除同步 GPU->CPU 回读对 60fps 主画布渲染队列的阻塞。

---

## 6. 外部 `.cube` 永久仓库、文件夹工作区与便携工程持久化

代码位置：[customLutStore.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/customLutStore.ts)、[colorMath.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/colorMath.ts)、[workspace_store.py](file:///i:/Workspace/Ai/lutfilms/backend/app/workspace_store.py)

1. **任意尺寸 `.cube` 三线性重采样与 IndexedDB 永久仓库**：
   `parseCubeLutFile` 支持解析含 `DOMAIN_MIN / DOMAIN_MAX` 的 `17³`–`65³` 标准 `.cube` 文件，并通过精确三线性插值统一归一化至标准 `33³` 浮点晶格，持久化存储于本地 `IndexedDB`（`lutfilms_custom_lut_vault_v1`）。应用冷启动时通过 `Promise.allSettled([apiFetchBootstrap(), loadAllCustomLutsFromVault()])` 并行水合服务端会话与本地 LUT 仓库，确保恢复工作现场与生成 `192×128` 接触印相缩略图时零时序竞态。
2. **秒开本地文件夹懒加载与跨视图自动升维**：
   打开包含数百张相机 RAW 的本地目录时，后端仅快速提取内嵌预览生成 `360px` 轻量胶片条占位帧（`isLazyStub: true`）；当用户在主暗房选中、相邻帧预热或进入 `X` 键双图同屏比对台检视尚未访问的候选底片时，自动按需异步升级为完整 `16-bit Linear Display-P3` 宽色域缓存块并无缝热替换画布。
3. **双层自动存盘与 `.lutfilmsproj` 便携工程归档**：
   快速导入模式自动持久化至 `AppData/LutFilms/session.json`；文件夹工作区模式同步写入目录内 `.lutfilms/workspace.json` 伴生文件；导出 `.lutfilmsproj` 时自动内联所有照片当前引用的自建 LUT、8 层局部蒙版笔迹（Base64 PNG）、遮烧涂层与污点修复坐标，跨设备双击即可完整复现修图现场。

---

## 7. 防碰撞矢量装裱、九宫格签名水印与宽色域母版封装

代码位置：[brandLogos.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/brandLogos.ts)、[frameRenderer.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/frames/frameRenderer.ts)、[watermarkStore.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/engine/watermarkStore.ts)、[export_writer.py](file:///i:/Workspace/Ai/lutfilms/backend/app/export_writer.py)

1. **绘制前字形精确测量（`computeExactLogoWidth` & `drawFittedText`）**：18 款相机与胶片矢量徽标在绘制前精确计算真实像素总宽并动态扣减邻近参数栏文字预算；超长镜头名先在 `100% -> 62%` 平滑缩字再二分截断，34 款单图与多联画框（双联/三联/马格南接触印相表，均完整联动各副片自身的污点修复与局部蒙版）在任意纵横比下零重叠碰撞。
2. **九宫格个人透明签名水印（`drawSignatureWatermarkOverlay`）**：无论是否启用外围艺术画框，均可在裸片直出或画框内画幅的九宫格任意方位压印透明 `PNG/SVG` 签名（内置矢量手写签名与朱砂篆印生成器），支持采样局部底图亮度自动反色的「智能明暗反色墨水」与新片导入自动套用记忆。
3. **PNG `tEXt` CRC-32 无损配方隐写与宽色域 ICC 母版输出**：`1080×1520` 配方分享卡在 `IEND` 块前写入标准 IEEE 802.3 CRC-32 校验的 `LutFilmsRecipe` JSON 块；母版导出强制使用 `4:4:4` 全色度 JPEG、无损 PNG 或 16-bit/8-bit TIFF，手工注入 Bradford D50 适应 `Display P3` ICC v2.4 配置文件、完整拍摄 EXIF 与 300 DPI 多页摄影集 Zine PDF。

---

## 8. 跨平台原生独立桌面宿主与零依赖安装包架构

代码位置：[desktop_app.py](file:///i:/Workspace/Ai/lutfilms/backend/desktop_app.py)、[build_native_win_installer.py](file:///i:/Workspace/Ai/lutfilms/packaging/build_native_win_installer.py)、[update_checker.py](file:///i:/Workspace/Ai/lutfilms/backend/app/update_checker.py)

1. **同进程低延迟原生 GUI 宿主**：Windows 采用 `pywebview + Edge CoreWebView2` 原生 Win32 窗体（冷启动读取 `SPI_GETWORKAREA` 智能适配屏幕工作区尺寸，并通过 `DwmSetWindowAttribute` 实时同步 `银盐钛灰 / 美术馆亚麻 / 透射灯箱 / 经典曜石` 四套主题的原生系统标题栏底色与明暗按钮）；macOS 采用 `Cocoa NSWindow + WKWebView` 原生 `.app` 包；同时提供 `Tauri v2` Rust 原生宿主兼容层。
2. **零外部依赖单文件图形安装向导**：`build_native_win_installer.py` 调用 Windows 系统内置 C# 编译器将 `PyInstaller` 产物与 `LICENSE / THIRD_PARTY_NOTICES.md` 编译为自带 SHA-256 自校验、`.lutfilmsproj` 文件关联、桌面快捷方式与干净卸载器的单文件暗色安装程序 `LUTFILMS_Setup_v2.6.1_x64.exe`。
3. **平台感知双源静态更新检测**：`update_checker.py` 优先请求 `www.lutfilms.com/releases/latest.json` 静态清单，失败时自动回退至 `GitHub Releases API` 并按运行平台（macOS 优先匹配 `.dmg/.pkg`，Windows 优先匹配 `.exe/.msi`）精准定位安装包链接。

---

## 9. 结构化可观测性、前后端日志聚合与隐私脱敏诊断体系

代码位置：[backend/app/logger.py](file:///i:/Workspace/Ai/lutfilms/backend/app/logger.py)、[frontend/src/logger.ts](file:///i:/Workspace/Ai/lutfilms/frontend/src/logger.ts)

1. **三级后端日志管线**：统一挂载 `5 MB × 4` 自动轮转 UTF-8 文件处理器（`lutfilms.log` ~ `lutfilms.log.4`）、标准错误流处理器与容量 `500` 条带单调递增序号 `seq` 及异常堆栈捕获的内存环形缓冲区（`RingBufferHandler`）。
2. **前端异常捕获与时序去重聚合**：`installGlobalClientErrorHandlers` 自动监听全局 `error`、`unhandledrejection` 以及 WebGL2 画布的 `webglcontextlost / webglcontextrestored` 驱动事件；所有 `WARNING / ERROR` 级前端事件异步回传至 `/api/client-log` 落盘，并通过 `mergeDiagnosticLogs` 在首选项诊断面板与底部停靠日志抽屉中执行跨端去重与毫秒级倒序聚合。
3. **隐私路径脱敏诊断包导出（`GET /api/logs/export`）**：支持一键生成包含操作系统架构、Python/LibRaw 状态、磁盘缓存统计、错误摘要与最近 300 条结构化事件流的纯文本 `.log` 诊断包，默认自动将本机用户主目录用户名段脱敏替换为 `<USER_HOME>` / `<USER>`，方便用户安全提交 GitHub Issue 排障。
