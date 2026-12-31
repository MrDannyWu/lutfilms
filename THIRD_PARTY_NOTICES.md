# Third-Party Open-Source Notices, Scientific Attribution & Trademark Disclaimer

**LUTFILMS · 潜影台** (`https://www.lutfilms.com` · `https://github.com/MrDannyWu/lutfilms`) gratefully acknowledges the following open-source libraries, fonts, public standards, and prior-art color-science projects:

---

## 1. Runtime & Build Open-Source Dependencies

| Component | License | Project URL | Usage in LUTFILMS |
| :--- | :--- | :--- | :--- |
| **LibRaw & rawpy** | LGPL-2.1 / CDDL-1.0 / MIT | https://www.libraw.org | Camera native 16-bit Bayer/X-Trans RAW decoding (linked dynamically as unmodified shared library) |
| **NumPy** | BSD-3-Clause | https://numpy.org | Vectorized 81-band (380-780nm) spectral integration & symmetric eigendecomposition |
| **FastAPI / Starlette / Uvicorn / Pydantic** | MIT / BSD-3-Clause | https://fastapi.tiangolo.com | Local loopback ASGI service, binary Float16 streaming & schema validation |
| **Pillow / piexif / ExifRead** | HPND / MIT / BSD | https://python-pillow.org | 4:4:4 JPEG, lossless PNG/TIFF, Display P3 ICC v2.4 embedding, EXIF & 300-DPI Zine PDF |
| **pywebview & Python.NET** | BSD-3-Clause / MIT | https://pywebview.flowrl.com | Native Win32 CoreWebView2 / macOS WKWebView standalone desktop window host |
| **React / TypeScript / Vite** | MIT / Apache-2.0 | https://react.dev | WebGL2 RGBA16F interactive optical darkroom user interface |
| **JSZip** | MIT | https://stuk.github.io/jszip | Local batch master ZIP archive assembly |
| **Xiaomi MiSans VF** | MiSans Font License | https://hyperos.mi.com/font/zh | Variable UI & tabular optical vernier typography |

---

## 2. Public Color-Science Standards & Clean-Room Prior-Art Tribute

- **OKLab & OKLCH Perceptual Color Space** — Björn Ottosson (`Public Domain / MIT`, https://bottosson.github.io/posts/oklab/).
- **CIE 1931 2-Degree Standard Colorimetric Observer & CIE D-Series Illuminants** — International Commission on Illumination (`Public Standard`).
- **Prior-Art Photochemical Workflow Inspiration: `spektrafilm` / `agx-emulsion` (Andrea Volpato)** — https://github.com/andreavolpato/spektrafilm. Credited with appreciation as community prior-art inspiration for modeling the negative-enlarger-paper darkroom workflow. LUTFILMS's `spectral_engine.py`, parametric Gaussian emulsion models, and 33^3 LUT + WebGL2 RGBA16F spatial decoupling architecture are 100% independently authored from classical textbook sensitometry (Beer-Lambert 1852; Hurter-Driffield 1890) with **zero GPL source code and zero CC-BY-SA measured dataset files copied, linked, or bundled**.

---

## 3. Third-Party Trademark & Non-Affiliation Disclaimer (第三方商标非官方关联声明)

- **English**: All camera, lens, film stock, scanner, and photographic paper names referenced in LUTFILMS (including Fujifilm, Kodak, Leica, Hasselblad, Sony, Zeiss, Contax, Nikon, Canon, Olympus, OM System, Minolta, Ricoh, Pentax, Agfa, Ilford, CineStill, and Polaroid) are used strictly for nominative EXIF metadata identification and historical sensitometric color-science reference. All product names, emblems, and trademarks are the property of their respective owners. **LUTFILMS · 潜影台** is an independent open-source project (`AGPL-3.0` from `v2.7.0+`; `Apache-2.0` for `<= v2.6.1`, with creative color/frame assets under `ASSETS_LICENSE.md`) and is **not affiliated with, endorsed by, certified by, or sponsored by** any of the aforementioned trademark holders.
- **中文声明**：本软件与配套文档、网站中提及的相机、镜头、胶卷、冲扫仪与相纸品牌名称（包括但不限于 Fujifilm、Kodak、Leica、Hasselblad、Sony、Zeiss、Contax、Nikon、Canon、Olympus、Minolta、Ricoh、Pentax、Agfa、Ilford、CineStill、Polaroid 等）仅用于拍摄文件 EXIF 元数据客观指代与传统银盐感光度色彩科学学术参照，相关商标、字号与标识均归各自权利人所有。**LUTFILMS · 潜影台** 是独立开源项目（自 `v2.7.0` 起主程序采用 `GNU AGPL-3.0` 协议并支持商业双授权，历史版本 `<= v2.6.1` 保持 `Apache-2.0`，原创色典与画框素材适用 `ASSETS_LICENSE.md` 非商用约束），与上述任何品牌或权利人**不存在任何官方隶属、合作、授权、背书或赞助关系**。
