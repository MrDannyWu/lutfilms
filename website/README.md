# LUTFILMS · 潜影台 展览级官方网站源码 (`www.lutfilms.com`)

本目录包含 **LUTFILMS · 潜影台** 的纯静态博物馆画册级官方网站（零后端服务器成本，既支持本地双击 `index.html` 离线零跨域运行，也可直接托管至 **Cloudflare Pages**、**Vercel**、**GitHub Pages** 或任意静态 CDN）。

## 核心设计美学与交互模块

1. **摄影画册排版与四套器物材质主题**：
   - 采用思源宋体 / 衬线标题、MiSans VF 几何正文与等宽光学标尺（35mm 齿孔片边栏 + 毫米网格准星）三层排版；
   - 顶栏完整同步桌面软件标志性的四套器物材质：**银盐钛灰（Titanium）**、**白昼亚麻（Linen）**、**暗房红灯（Safelight）** 与 **黑曜流金（24K Obsidian）**。
2. **中英双语即时切换 + 全套 SEO / 社交卡片**：
   - 支持右上角 `EN / 中文` 一键切换及 `?lang=en` / `?lang=zh` 路由直达；
   - 内置 `1200×630` 实拍前后对比社交分享海报（`assets/og-cover.jpg`）、OpenGraph、Twitter Summary Large Card、`SoftwareApplication` Schema.org JSON-LD、`sitemap.xml`、`robots.txt` 与 `site.webmanifest`。
3. **首屏动态 81λ 双色向放大机色散棱镜（Durst Dichroic Prism Lightbox）**：
   - 实时响应鼠标入射角，演示 D65 传感器准直白光经放大机棱镜色散为 `380nm–780nm` 连续焦散光谱投射至 35mm 银盐底片，外圈联动旋转机械光圈环刻度（`f/1.4 – f/16`）。
4. **WebGL2 GPU 在场显影前后对比台 + 三大检视仪器**：
   - 内置 **4 幅实拍级中大画幅线性测试底片**（京都雨夜木町 / 暮色车窗肖像 / 阿尔卑斯日照金山 / 24 色卡灰阶光学标板，封装于 `plates.js` 确保本地 `file://` 与线上 `https://` 均零跨域秒开），并支持访客拖入本地照片实时显影；
   - **WebGL2 像素着色器实时运算**：12-tap 双环高光片基背散射红晕（Halation）、中间调加权有机银盐颗粒与 6 款经典胶片乳剂；
   - **三大光学检视模式**：可拖拽 **分屏朱砂棱镜**、**14° 斜切暗房五格分步曝光试条**（点击任意一格直接锁定该挡 EV）、**250% 蔡司圆盘光学放大镜**（支持按住 `Z` 键随时唤起并读取安塞尔·亚当斯 `Zone 0–X` 分区曝光值）；
   - 底部配备 **3 组镜头游标刻度鼓轮**（曝光补偿 EV / 双色向色温 Y-B / 红晕与颗粒）与 **实时三路 RGB Parade 分量波形示波器**。
5. **潜影配方长廊（Latent Recipe Gallery · 真隐写 `.PNG` 下载）**：
   - 陈列 6 款大师暗房母本卡片，点击 **「上台试色」** 即刻在上方 WebGL2 对比台联动体验；
   - 点击 **「下载隐写配方卡 .PNG」** 会在浏览器本地实时合成 `1080×1520` 分享卡并注入标准 **IEEE 802.3 CRC-32 `tEXt` (`LutFilmsRecipe`) 隐写块** —— 下载的 PNG 可直接拖入 `LUTFILMS.exe` 桌面客户端一秒复现全套 81λ 参数，也可直接拖入下方解码舱检验。
6. **五页签器物解剖蓝图 + 纯前端 PNG 隐写解码舱 + 首次安装系统放行折叠指引**。

## 部署与配置指引

- **配置创作者赞助主页（可选）**：打开 `website/atelier.js` 顶部的 `SPONSOR_URL = ""`，填入你的 GitHub Sponsors / 爱发电 / BuyMeACoffee 主页链接即可自动生效（留空默认跳转官方 GitHub 开源仓库）。
- **Cloudflare Pages / Vercel 部署**：将构建根目录（Root Directory）指向 `website`（无需构建命令，静态直出），绑定域名 `www.lutfilms.com` 即可上线。
