# LUTFILMS · 潜影台 — 知识产权保护、分轨授权架构与工程加固指南

本文档汇总了 **LUTFILMS · 潜影台** 从 `v2.7.0` 起建立的四层知识产权与反搬运防线，供作者统筹版本边界、法律确权与后续核心算法原生化演进使用。

---

## 1. 协议分轨与版本边界（Layer 1: Dual-Track Licensing）

由于开源协议变更**不具有追溯效力**，项目严格执行以下历史与现行边界：

| 版本范围 | 主程序代码协议 | 创意色彩与画框资产协议 | 说明 |
| :--- | :--- | :--- | :--- |
| **`<= v2.6.1`** | `Apache-2.0` | `Apache-2.0` | 已于 GitHub Releases 发布的 `v2.6.1` 及其之前版本永久按原 Apache-2.0 协议生效，必须遵循 `NOTICE` 归属保留条款（Section 4(d)） |
| **`>= v2.7.0`** | **`GNU AGPL-3.0` + 商业双授权** | **`CC BY-NC-ND 4.0`**（见 [`ASSETS_LICENSE.md`](../ASSETS_LICENSE.md)） | 彻底堵死“闭源改皮售卖桌面端”或“闭源架设付费云端修图/调色网页”；未获授权严禁提取 74 款色典、81 波段乳剂参数表与 34 款画框设计模板用于商业用途 |

- **必留 `NOTICE` 归属文件**：根目录 [`NOTICE`](../NOTICE) 依据 AGPL-3.0 第 7(b) 条与 Apache-2.0 第 4(d) 条强制要求所有衍生分发版保留作者署名、官网及仓库出处；删除或篡改该文件即构成实质违约。
- **随包随行**：[`LUTFILMS.spec`](../packaging/LUTFILMS.spec)、[`build_windows.ps1`](../packaging/build_windows.ps1) 与 [`build_macos.sh`](../packaging/build_macos.sh) 均在构建期自动将 `LICENSE`、`NOTICE`、`ASSETS_LICENSE.md` 与 `THIRD_PARTY_NOTICES.md` 一并打包入发行产物。

---

## 2. 软件内防倒卖防线与数据微指纹（Layer 2 & 3: In-App Origin & Canary）

1. **四处显性正版出处与防倒卖声明**：
   - 首次启动引导浮层（`OnboardingTour.tsx`）底栏
   - 首选项 -> 关于与致谢（`PreferencesModal.tsx`）官方来源警示卡
   - 导出诊断日志包头部（`backend/app/logger.py`）与 `.cube` LUT 导出头注释（`frontend/src/engine/filmProfiles.ts`）
   - 官方网站 `www.lutfilms.com` 下载区与授权声明栏
   全部明确告知用户唯一官方免费开源发布地址为 `github.com/MrDannyWu/lutfilms` 与 `www.lutfilms.com`，提醒从非官方付费渠道购得的用户立即申请退款并举报违规卖家。
2. **数值表确定性微指纹（Provenance Canary）**：
   - 后端 [`spectral_engine.py`](../backend/app/spectral_engine.py) 的 `solve_spectral_lut33()` 与前端 [`filmProfiles.ts`](../frontend/src/engine/filmProfiles.ts) 的 `synthesizeCalibratedLut()` 在生成 $33^3$ LUT 时，会在 `16` 组固定非中性灰彩色格点（严格避开 `[i, i, i]` 中性灰对角线且保障黑白胶片 `R == G == B` 绝对中性）上于第 5 位小数（`1e-5` 阶、视觉不可感知量级）嵌入由 `film_id / profileId` 导出的确定性奇偶校验指纹；
   - 可通过 `verify_spectral_lut_provenance(lut_bytes, film_stock)` 对可疑第三方转卖 LUT 产物进行指纹比对核验。

---

## 3. 未来架构安全演进路线（Layer 4: Rust Native Core Isolation）

1. **原生二进制核下沉（消除 Python 字节码反编译风险）**：
   - 后续新增的私有高精度胶片实测曲线、加密配方分发器或商业双授权 Pro 算法模块，推荐下沉迁移至已配置好的 Tauri v2 Rust 宿主工程（[`desktop/src-tauri/`](../desktop/src-tauri/)）或编译为 Cython / Nuitka 原生扩展模块（`.pyd` / `.so`），避免敏感核心算法以纯 Python `.pyc` 形式打包在发行包中。
2. **资产库物理拆仓方案（若需开放独立商业扩展包）**：
   - 保持渲染引擎主仓库纯粹开源（`AGPL-3.0`），将后续新标定的商业胶片乳剂库与限定艺术画框迁移至独立的私有仓库（如 `lutfilms-pro-assets`），以受控静态签名/原生二进制资源包形态单独发布。

---

## 4. 中国区软件著作权与商标确权实操清单（供开发者自行办理）

1. **计算机软件著作权登记（个人零官费）**：
   - 入口：中国版权保护中心官网（`https://www.ccopyright.com.cn`）在线实名办理；
   - 材料：软件设计/使用说明书（可基于 [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) 与 [`docs/USER_GUIDE.md`](./USER_GUIDE.md) 整理图文手册）+ 前后各连续 `30` 页源代码文档（页眉标注软件全称与版本号，末页含完整结束段落）；
   - 维权用途：拿到证书后，遇到淘宝/闲鱼倒卖可直接通过**阿里知识产权保护平台（IPP）**提交权属与下架投诉，遇到应用商店冒名或 GitHub 侵权抄袭可配合提交权属证明与 **GitHub DMCA Takedown**。
2. **核心商标注册（第 9 类计算机软件）**：
   - 建议及时申请第 9 类「LUTFILMS」与「潜影台」文字及图形商标，防止被第三方抢注后恶意投诉或冒名上架应用商店。
3. **版本证据链留存**：
   - 始终保留完整 Git 历史记录（避免粗暴单提交 squash），每个正式发行版本均在本地保留附注签名的 `git tag -a vX.Y.Z`。
