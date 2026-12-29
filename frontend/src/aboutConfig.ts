export interface QrTippingChannel {
  id: 'wechat' | 'alipay';
  label: string;
  badge: string;
  qrImagePath: string;
  accentColor: string;
  caption: string;
}

export interface LinkTippingChannel {
  id: string;
  label: string;
  badge: string;
  url: string;
  desc: string;
}

export interface OpenSourceTributeItem {
  name: string;
  license: string;
  url: string;
  role: string;
}

/**
 * Centralized brand, author, repository, and sponsorship configuration for LUTFILMS · 潜影台.
 * Edit URLs here or drop `wechat.png` / `alipay.png` into `frontend/public/donate/` before building.
 */
export const ABOUT_INFO = {
  brandEn: 'LUTFILMS',
  brandCn: '潜影台',
  tagline: '81波段物理光谱化学显影 · 16-bit Linear P3 宽色域装裱母版台',
  licenseName: 'Apache-2.0',
  author: 'DannyWu',
  email: 'mrdanny1024@gmail.com',
  websiteLabel: 'www.lutfilms.com',
  websiteUrl: 'https://www.lutfilms.com',
  githubLabel: 'github.com/MrDannyWu/lutfilms',
  githubUrl: 'https://github.com/MrDannyWu/lutfilms',
  copyright: 'Copyright © 2026 DannyWu (www.lutfilms.com). Licensed under Apache-2.0.',
  trademarkDisclaimerCn:
    '本软件中提及的相机、镜头、胶卷与相纸品牌名称（如 Fujifilm、Kodak、Leica、Hasselblad、Sony、Zeiss、Nikon、Canon、Olympus、Minolta、Ricoh、Ilford、Polaroid 等）仅用于拍摄 EXIF 元数据指代与传统银盐感光度学术参照，相关商标与商号均归各自权利人所有。LUTFILMS · 潜影台是基于 Apache-2.0 协议发布的独立开源项目，与上述任何品牌不存在官方隶属、授权、背书或赞助关系。',
  trademarkDisclaimerEn:
    'All camera, lens, film stock, and photographic paper names referenced in LUTFILMS (including Fujifilm, Kodak, Leica, Hasselblad, Sony, Zeiss, Nikon, Canon, Olympus, Minolta, Ricoh, Ilford, and Polaroid) are used solely for nominative EXIF metadata identification and sensitometric color-science reference. All trademarks belong to their respective owners. LUTFILMS is an independent Apache-2.0 open-source project and is not affiliated with, endorsed by, or sponsored by any of the aforementioned trademark holders.',
} as const;

export const QR_TIPPING_CHANNELS: readonly QrTippingChannel[] = [
  {
    id: 'wechat',
    label: '微信赞赏',
    badge: '微信支付',
    qrImagePath: '/donate/wechat.png',
    accentColor: '#49B36B',
    caption: '微信扫一扫 · 支持作者持续打磨光谱暗房与开源生态',
  },
  {
    id: 'alipay',
    label: '支付宝',
    badge: '支付宝',
    qrImagePath: '/donate/alipay.png',
    accentColor: '#4A9AF5',
    caption: '支付宝扫一扫 · 请作者喝一杯暗房冲印咖啡',
  },
];

/**
 * External sponsorship & tipping platforms.
 * Fill in your personal profile URLs below (`url: 'https://...'`); channels left empty (`''`)
 * are automatically hidden in the About dialog until configured.
 */
export const LINK_TIPPING_CHANNELS: readonly LinkTippingChannel[] = [
  {
    id: 'afdian',
    label: '爱发电 · Afdian',
    badge: '国内赞助',
    url: '',
    desc: '国内创作者单次打赏或持续发电主页',
  },
  {
    id: 'github-sponsors',
    label: 'GitHub Sponsors',
    badge: '开源赞助',
    url: '',
    desc: '通过 GitHub 官方开源赞助计划支持项目演进',
  },
  {
    id: 'buymeacoffee',
    label: 'Buy Me a Coffee',
    badge: '国际打赏',
    url: '',
    desc: '支持国际信用卡与 Apple Pay 轻量打赏',
  },
  {
    id: 'kofi',
    label: 'Ko-fi / PayPal',
    badge: '免抽成',
    url: '',
    desc: '海外创作者零平台抽成与 PayPal 赞助通道',
  },
];

export const OPEN_SOURCE_TRIBUTES: readonly OpenSourceTributeItem[] = [
  {
    name: 'LibRaw & rawpy',
    license: 'LGPL-2.1 / CDDL-1.0 / MIT',
    url: 'https://www.libraw.org',
    role: '全厂牌相机原生传感器 16-bit RAW 解拜耳与线性宽色域解码基石',
  },
  {
    name: 'NumPy',
    license: 'BSD-3-Clause',
    url: 'https://numpy.org',
    role: '380–780nm (81波段) 全矩阵向量化光谱积分与协方差谱分解运算',
  },
  {
    name: 'FastAPI · Starlette · Uvicorn · Pydantic',
    license: 'MIT / BSD-3-Clause',
    url: 'https://fastapi.tiangolo.com',
    role: '本地低延迟异步光学服务、严谨数据契约与 16F 浮点二进制流传输',
  },
  {
    name: 'Pillow · piexif · ExifRead',
    license: 'HPND / MIT / BSD',
    url: 'https://python-pillow.org',
    role: '4:4:4 全色度母版编码、Display P3 ICC 封装、四层 EXIF 与 300 DPI PDF 合成',
  },
  {
    name: 'pywebview & Python.NET',
    license: 'BSD-3-Clause / MIT',
    url: 'https://pywebview.flowrl.com',
    role: '跨平台纯原生桌面暗色窗体与 CoreWebView2 / WKWebView 系统宿主桥接',
  },
  {
    name: 'React · TypeScript · Vite',
    license: 'MIT / Apache-2.0',
    url: 'https://react.dev',
    role: '60fps WebGL2 实时在场调色界面、严格类型安全与高性能构建工具链',
  },
  {
    name: 'JSZip',
    license: 'MIT',
    url: 'https://stuk.github.io/jszip',
    role: '本地多图挑片与批量冲印母版 ZIP 归档封装',
  },
  {
    name: 'Xiaomi MiSans VF',
    license: 'MiSans Font License',
    url: 'https://hyperos.mi.com/font/zh',
    role: '小米开源可变字体，赋予暗房界面温润几何字形与精密等宽光学刻度读数',
  },
  {
    name: 'OKLab (Björn Ottosson) · CIE 1931',
    license: 'Public Domain / Open Standards',
    url: 'https://bottosson.github.io/posts/oklab/',
    role: '现代感知均匀色彩空间数学模型与 CIE 1931 2° 标准色度观察者光谱数据',
  },
  {
    name: 'spektrafilm / agx-emulsion (Andrea Volpato)',
    license: 'Prior-Art Inspiration (Zero GPL Code/Data Used)',
    url: 'https://github.com/andreavolpato/spektrafilm',
    role: '传统银盐负片—放大机滤色头—相纸物理暗房工作流先驱灵感致敬（本软件 81 波段引擎与乳剂参数均独立自研实现，零代码与数据集引用）',
  },
];
