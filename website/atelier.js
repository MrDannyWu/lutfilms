/* ==========================================================================
   LUTFILMS · 潜影台 Official Exhibition Engine v2.5 (atelier.js)
   1. 4-Materiality Studio Themes (Titanium / Linen / Safelight / 24K Obsidian)
   2. Instant Bilingual Switcher (简体中文 / English + URL ?lang=en + SEO sync)
   3. Living Hero 81λ Durst Dichroic Enlarger Prism & Engraved Leica Lens Barrel
   4. Real WebGL2 GPU Photochemical Darkroom Shader (Halation + Grain + 6 Emulsions)
   5. 3 Inspection Modes: Split Prism · 14° 5-Step Test Strip · 250% Zeiss Loupe (Z)
   6. 3 Moving Lens Vernier Scale Drums + Real-Time RGB Parade Waveform Scope
   7. Latent Recipe Gallery with Real IEEE 802.3 CRC-32 `LutFilmsRecipe` PNG Export
   8. 5-Tab Workstation Instrument Anatomy Blueprint + Client-Side PNG Inspector
   ========================================================================== */
(function () {
  "use strict";

  // Optional external creator sponsorship page (e.g. GitHub Sponsors / Afdian / BuyMeACoffee).
  // Leave "" to default #btnSponsorCreator to the official GitHub repository.
  var SPONSOR_URL = "";

  var rootEl = document.documentElement;
  var I18N = window.LUTFILMS_I18N || { zh: {}, en: {} };
  var GALLERY_RECIPES = window.LUTFILMS_GALLERY_RECIPES || [];
  var PLATES_DATA = window.LUTFILMS_PLATES || {};

  var UI_FONT = '"MiSans VF", "MiSans", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei UI", sans-serif';
  function uiFont(weight, px) {
    return weight + " " + px + "px " + UI_FONT;
  }

  function prepareHiDpi2D(canvas, fitBoxEl) {
    var dpr = Math.min(2.25, Math.max(1, window.devicePixelRatio || 1));
    if (fitBoxEl) {
      var cw = fitBoxEl.clientWidth;
      var ch = fitBoxEl.clientHeight;
      if (cw > 20 && ch > 20) {
        canvas.__logicalW = cw;
        canvas.__logicalH = ch;
      }
    }
    if (!canvas.__logicalW) {
      canvas.__logicalW = canvas.width;
      canvas.__logicalH = canvas.height;
    }
    var lw = canvas.__logicalW;
    var lh = canvas.__logicalH;
    var targetW = Math.round(lw * dpr);
    var targetH = Math.round(lh * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    return { ctx: ctx, w: lw, h: lh };
  }

  var state = {
    lang: "zh",
    theme: "titanium",
    scene: "kyoto",
    stock: "reala-ace",
    frame: "gallery",
    inspectMode: "split", // "split" | "strip" | "loupe"
    holdRaw: false,
    zKeyLoupe: false,
    loupeX: 0.52,
    loupeY: 0.48,
    loupeInside: false,
    splitRatio: 0.48,
    exposureEv: 0.0,
    wbShift: 0, // -50 .. +50
    halationPct: 32, // 0 .. 100
    process: "c41",
    anatomyIdx: 0,
    latestSha: "d9e9864ef95bc948128c552f277088322357f31dbc3dab92829d221f8e40f1fa",
    userImage: null,
    userImageMeta: "USER PLATE · LOCAL DIRECT IMPORT"
  };

  // ==================== TOAST HELPER ====================
  var toastEl = document.getElementById("lfToast");
  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-visible");
    }, 3800);
  }

  function t(key) {
    var dict = I18N[state.lang] || I18N.zh || {};
    return dict[key] !== undefined ? dict[key] : (I18N.zh[key] || key);
  }

  // ==================== 1. THEME & BILINGUAL ENGINE ====================
  function applyTheme(themeId) {
    if (["titanium", "linen", "safelight", "obsidian"].indexOf(themeId) < 0) {
      themeId = "titanium";
    }
    state.theme = themeId;
    rootEl.setAttribute("data-theme", themeId);
    document.querySelectorAll("[data-set-theme]").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-set-theme") === themeId);
    });
    try {
      localStorage.setItem("lutfilms_web_theme", themeId);
    } catch (_) {}
    drawAllVernierDrums();
    drawSpectrumGraph();
    drawAnatomyDiagram();
    renderComparisonStage();
  }

  function applyLanguage(lang) {
    state.lang = lang === "en" ? "en" : "zh";
    rootEl.setAttribute("lang", state.lang === "en" ? "en" : "zh-CN");
    document.title = t("pageTitle");
    var metaDesc = document.getElementById("metaDescription");
    if (metaDesc) metaDesc.setAttribute("content", t("metaDesc"));

    var langBtn = document.getElementById("langToggleBtn");
    if (langBtn) {
      langBtn.textContent = state.lang === "en" ? "中文" : "EN";
      langBtn.setAttribute("data-tip", state.lang === "en" ? "切换为中文" : "Switch to English");
    }

    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (k && k !== "decoderPlaceholder") {
        el.textContent = t(k);
      }
    });
    document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
      var k = el.getAttribute("data-i18n-html");
      if (k) el.innerHTML = t(k);
    });

    var tipMap = state.lang === "en"
      ? { titanium: "Anodized Titanium · Vermilion", linen: "Museum Raw Linen · Daylight", safelight: "Ortho Darkroom Safelight", obsidian: "Warm Obsidian · 24K Brass" }
      : { titanium: "银盐钛灰 · 徕卡朱砂", linen: "美术馆亚麻 · 白昼展陈", safelight: "暗房红灯 · 正色安全光", obsidian: "黑曜流金 · 24K 黄铜" };
    document.querySelectorAll("[data-set-theme]").forEach(function (b) {
      var th = b.getAttribute("data-set-theme") || "titanium";
      if (tipMap[th]) b.setAttribute("data-tip", tipMap[th]);
    });
    ["valEv", "valWb", "valHal"].forEach(function (vid) {
      var el = document.getElementById(vid);
      if (el) el.setAttribute("data-tip", state.lang === "en" ? "Click to reset" : "点击归零");
    });

    var decOut = document.getElementById("recipeOutput");
    if (decOut && !lastDecodedRecipeObj) {
      decOut.textContent = t("decoderPlaceholder");
    }

    try {
      localStorage.setItem("lutfilms_web_lang", state.lang);
    } catch (_) {}

    updateModeBanner();
    buildRecipeGalleryCards();
    drawAnatomyDiagram();
  }

  document.querySelectorAll("[data-set-theme]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyTheme(btn.getAttribute("data-set-theme") || "titanium");
    });
  });

  var langToggleBtn = document.getElementById("langToggleBtn");
  if (langToggleBtn) {
    langToggleBtn.addEventListener("click", function () {
      applyLanguage(state.lang === "zh" ? "en" : "zh");
    });
  }

  if (SPONSOR_URL) {
    var sponsorBtn = document.getElementById("btnSponsorCreator");
    if (sponsorBtn) {
      sponsorBtn.href = SPONSOR_URL;
      sponsorBtn.target = "_blank";
      sponsorBtn.rel = "noopener noreferrer";
    }
  }

  var btnCopySha = document.getElementById("btnCopySha");
  if (btnCopySha) {
    btnCopySha.addEventListener("click", function () {
      if (navigator.clipboard && state.latestSha) {
        navigator.clipboard.writeText(state.latestSha).then(function () {
          btnCopySha.textContent = t("btnCopiedSha");
          setTimeout(function () {
            btnCopySha.textContent = t("btnCopySha");
          }, 2200);
        });
      }
    });
  }

  // ==================== 2. LIVING HERO 81λ DICHROIC ENLARGER PRISM ====================
  var heroCard = document.getElementById("heroOpticsCard") || (document.getElementById("heroOpticsCanvas") && document.getElementById("heroOpticsCanvas").parentElement);
  var heroStage = document.getElementById("heroOpticsStage");
  var heroCanvas = document.getElementById("heroOpticsCanvas");
  var prismReadout = document.getElementById("prismLiveReadout");
  var prismDmaxEl = document.getElementById("prismDmaxReadout");
  var heroPointer = {
    tx: 0.44,
    ty: 0.44,
    x: 0.44,
    y: 0.44,
    hovering: false,
    locked: false,
    active: true
  };

  function updateHeroPointerFromEvent(e) {
    var boxEl = heroStage || heroCanvas;
    if (!boxEl || heroPointer.locked) return;
    var r = boxEl.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    heroPointer.tx = Math.max(0.03, Math.min(0.97, (e.clientX - r.left) / r.width));
    heroPointer.ty = Math.max(0.04, Math.min(0.96, (e.clientY - r.top) / r.height));
  }

  var heroTargetEl = heroCard || heroCanvas;
  if (heroTargetEl && heroCanvas) {
    heroTargetEl.addEventListener("pointerenter", function (e) {
      heroPointer.hovering = true;
      updateHeroPointerFromEvent(e);
    });
    heroTargetEl.addEventListener("pointermove", function (e) {
      heroPointer.hovering = true;
      updateHeroPointerFromEvent(e);
    });
    heroTargetEl.addEventListener("pointerleave", function () {
      heroPointer.hovering = false;
    });
    heroTargetEl.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch") {
        heroPointer.locked = false;
        heroPointer.hovering = true;
        updateHeroPointerFromEvent(e);
        return;
      }
      if (!heroPointer.locked) {
        updateHeroPointerFromEvent(e);
        heroPointer.locked = true;
      } else {
        heroPointer.locked = false;
        updateHeroPointerFromEvent(e);
      }
      if (heroCard) heroCard.classList.toggle("is-locked", heroPointer.locked);
    });

    if ("IntersectionObserver" in window) {
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (ent) {
          heroPointer.active = ent.isIntersecting;
        });
      });
      obs.observe(heroTargetEl);
    }
  }

  function wavelengthToRgb(nm, alpha) {
    var r = 0, g = 0, b = 0;
    if (nm >= 380 && nm < 440) { r = -(nm - 440) / 60; b = 1; }
    else if (nm >= 440 && nm < 490) { g = (nm - 440) / 50; b = 1; }
    else if (nm >= 490 && nm < 510) { g = 1; b = -(nm - 510) / 20; }
    else if (nm >= 510 && nm < 580) { r = (nm - 510) / 70; g = 1; }
    else if (nm >= 580 && nm < 645) { r = 1; g = -(nm - 645) / 65; }
    else if (nm >= 645 && nm <= 780) { r = 1; }

    var factor = 1.0;
    if (nm < 420) factor = 0.35 + 0.65 * (nm - 380) / 40;
    else if (nm > 700) factor = 0.35 + 0.65 * (780 - nm) / 80;

    var ir = Math.round(255 * Math.pow(r * factor, 0.85));
    var ig = Math.round(255 * Math.pow(g * factor, 0.85));
    var ib = Math.round(255 * Math.pow(b * factor, 0.85));
    return "rgba(" + ir + "," + ig + "," + ib + "," + alpha + ")";
  }

  function animateHeroPrism(now) {
    requestAnimationFrame(animateHeroPrism);
    if (!heroCanvas || !heroPointer.active) return;

    var tSec = (now || 0) * 0.001;
    // Pause autonomous drift while cursor actively drives the optical bench so tracking feels 1:1 crisp
    var driftScale = (heroPointer.hovering || heroPointer.locked) ? 0.0 : 1.0;
    var breathX = Math.sin(tSec * 0.68) * 0.065 * driftScale;
    var breathY = Math.cos(tSec * 0.52) * 0.075 * driftScale;
    var lerpRate = heroPointer.hovering ? 0.22 : 0.07;
    heroPointer.x += (Math.max(0.02, Math.min(0.98, heroPointer.tx + breathX)) - heroPointer.x) * lerpRate;
    heroPointer.y += (Math.max(0.03, Math.min(0.97, heroPointer.ty + breathY)) - heroPointer.y) * lerpRate;

    var hi = prepareHiDpi2D(heroCanvas, heroStage || heroCanvas.parentElement);
    var ctx = hi.ctx;
    var W = hi.w;
    var H = hi.h;
    var isLight = state.theme === "linen";
    var isSafe = state.theme === "safelight";
    var accentHex = state.theme === "obsidian" ? "#d6a656" : (isLight ? "#a83b2d" : "#d84a38");

    ctx.clearRect(0, 0, W, H);

    // Full-bleed millimeter optical coordinate grid & corner fiducials (eliminates dead empty bands)
    var gridCol = isLight ? "rgba(30,26,20,0.065)" : isSafe ? "rgba(255,70,54,0.08)" : "rgba(230,236,248,0.045)";
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    var stepPx = 34;
    for (var gx = 18; gx < W - 8; gx += stepPx) {
      ctx.beginPath(); ctx.moveTo(gx, 8); ctx.lineTo(gx, H - 8); ctx.stroke();
    }
    for (var gy = 16; gy < H - 8; gy += stepPx) {
      ctx.beginPath(); ctx.moveTo(8, gy); ctx.lineTo(W - 8, gy); ctx.stroke();
    }

    // Precision L-shaped corner optical bench fiducial marks
    var fidCol = isLight ? "rgba(34,29,22,0.28)" : "rgba(230,236,248,0.22)";
    ctx.strokeStyle = fidCol;
    ctx.lineWidth = 1.2;
    [[10, 10, 1, 1], [W - 10, 10, -1, 1], [10, H - 10, 1, -1], [W - 10, H - 10, -1, -1]].forEach(function (c) {
      ctx.beginPath();
      ctx.moveTo(c[0], c[1] + c[3] * 11);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(c[0] + c[2] * 11, c[1]);
      ctx.stroke();
    });

    var minDim = Math.min(W, H);
    var cx = W * 0.455;
    var cy = H * 0.50;
    var ringR = Math.max(118, Math.min(168, minDim * 0.365));
    var rotAngle = (heroPointer.x - 0.5) * 1.48; // +/- 42 deg tactile lens barrel rotation
    var prismTilt = (heroPointer.x - 0.5) * 0.34 + (0.5 - heroPointer.y) * 0.14;

    // Top-center fixed Leica Vermilion index triangle for aperture ring
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(cx - 4.5, cy - ringR - 17);
    ctx.lineTo(cx + 4.5, cy - ringR - 17);
    ctx.lineTo(cx, cy - ringR - 10);
    ctx.closePath();
    ctx.fill();

    // Engraved Leica/Zeiss Rotating Mechanical Lens Barrel Ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotAngle);

    ctx.strokeStyle = isLight ? "rgba(34,29,22,0.24)" : isSafe ? "rgba(255,90,74,0.30)" : "rgba(230,236,248,0.20)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, ringR - 18, 0, Math.PI * 2);
    ctx.strokeStyle = isLight ? "rgba(34,29,22,0.11)" : "rgba(230,236,248,0.085)";
    ctx.stroke();

    // 72 Radial Barrel Degree Ticks + Aperture F-Stops (auto-faded near right-hand caustic cone to prevent collision)
    var fStops = ["1.4", "2", "2.8", "4", "5.6", "8", "11", "16"];
    for (var i = 0; i < 72; i++) {
      var ang = (i / 72) * Math.PI * 2;
      var isMajor = i % 9 === 0;
      var len = isMajor ? 10 : 5;
      var r0 = ringR - len;
      ctx.strokeStyle = isMajor
        ? (isLight ? "rgba(28,24,18,0.62)" : "rgba(238,242,248,0.64)")
        : (isLight ? "rgba(28,24,18,0.20)" : "rgba(238,242,248,0.20)");
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * ringR, Math.sin(ang) * ringR);
      ctx.stroke();

      if (isMajor) {
        var fIdx = (i / 9) % fStops.length;
        var worldAng = ang + rotAngle;
        var cosW = Math.cos(worldAng);
        var sinW = Math.sin(worldAng);
        // Smoothly attenuate f-stop labels passing right through the bright right-side dispersion fan
        var inBeamZone = (cosW > 0.72 && Math.abs(sinW) < 0.62);
        var lblAlpha = inBeamZone ? 0.16 : 0.68;
        var isBottomHalf = sinW > 0.2;
        ctx.save();
        ctx.fillStyle = isLight
          ? "rgba(28,24,18," + lblAlpha + ")"
          : "rgba(236,240,248," + lblAlpha + ")";
        ctx.font = uiFont(490, 10);
        ctx.textAlign = "center";
        if (isBottomHalf) {
          ctx.rotate(ang - Math.PI * 0.5);
          ctx.fillText("f/" + fStops[fIdx], 0, ringR + 15);
        } else {
          ctx.rotate(ang + Math.PI * 0.5);
          ctx.fillText("f/" + fStops[fIdx], 0, -(ringR + 7));
        }
        ctx.restore();
      }
    }
    ctx.restore();

    // Left Collimator Slit Rail & Movable Light Emitter
    var srcX = 24;
    var railTop = H * 0.14;
    var railBot = H * 0.86;
    var srcY = railTop + heroPointer.y * (railBot - railTop);

    ctx.strokeStyle = isLight ? "rgba(34,29,22,0.18)" : "rgba(230,236,248,0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(srcX, railTop);
    ctx.lineTo(srcX, railBot);
    ctx.stroke();

    //Prism Geometry & Physically Coupled Snell Refraction Coordinates
    var pSize = Math.max(54, Math.min(72, ringR * 0.44));
    var hitOffset = (heroPointer.y - 0.5) * pSize * 0.55;
    var hitX = cx - pSize * 0.44 + prismTilt * 14;
    var hitY = cy - 4 + hitOffset * 0.72;
    var exitX = cx + pSize * 0.44 + prismTilt * 12;
    var exitY = cy + 2 + hitOffset * 0.48;

    // Incident White Collimator Beam from Left Emitter to Prism Entry Face
    var beamGrad = ctx.createLinearGradient(srcX, srcY, hitX, hitY);
    beamGrad.addColorStop(0, isLight ? "rgba(40,35,28,0.18)" : "rgba(255,252,244,0.22)");
    beamGrad.addColorStop(1, isLight ? "rgba(40,35,28,0.88)" : "rgba(255,252,244,0.96)");
    ctx.strokeStyle = beamGrad;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(srcX, srcY);
    ctx.lineTo(hitX, hitY);
    ctx.stroke();

    // Glowing Emitter Aperture Node on Left Rail
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(srcX, srcY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(28,24,18,0.45)" : "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(srcX, srcY, 7.5, 0, Math.PI * 2);
    ctx.stroke();

    // Dispersed 81-Band Spectral Caustic Fan Exiting Prism to 35mm Negative Plane
    // Snell's Law: upward incident ray (srcY > hitY) exits higher and bends downward toward prism base
    var filmX = W - 48;
    var incidentSlope = (hitY - srcY) / Math.max(40, hitX - srcX);
    var spreadCenter = Math.max(
      H * 0.24,
      Math.min(H * 0.78, exitY + 26 + incidentSlope * (filmX - exitX) * 0.52 + prismTilt * 38)
    );
    var spreadSpan = Math.min(H * 0.62, 126 + heroPointer.x * 68);

    ctx.save();
    if (!isLight) ctx.globalCompositeOperation = "screen";
    var numBands = 36;
    for (var b = 0; b < numBands; b++) {
      var frac = b / (numBands - 1);
      var nm = 380 + frac * 400;
      var targetY = spreadCenter - spreadSpan * 0.5 + frac * spreadSpan;
      var distToActive = Math.abs(frac - heroPointer.y);
      var boost = distToActive < 0.06 ? 0.22 : 0.0;
      var alpha = (isLight ? 0.36 : (isSafe ? 0.45 : 0.48)) + boost;
      var col = isSafe
        ? "rgba(" + Math.round(160 + frac * 95) + "," + Math.round(25 + frac * 45) + ",28," + alpha + ")"
        : wavelengthToRgb(nm, Math.min(0.88, alpha));

      ctx.strokeStyle = col;
      ctx.lineWidth = distToActive < 0.045 ? 6.8 : 5.2;
      ctx.beginPath();
      ctx.moveTo(exitX, exitY + (frac - 0.5) * 15);
      ctx.quadraticCurveTo(cx + (filmX - cx) * 0.46, exitY + (targetY - exitY) * 0.42, filmX, targetY);
      ctx.stroke();
    }
    ctx.restore();

    // Internal Refraction Beam inside Crystal Prism
    var intGrad = ctx.createLinearGradient(hitX, hitY, exitX, exitY);
    intGrad.addColorStop(0, "rgba(255,255,255,0.90)");
    intGrad.addColorStop(0.5, "rgba(130,215,255,0.72)");
    intGrad.addColorStop(1, "rgba(255,145,88,0.82)");
    ctx.strokeStyle = intGrad;
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(hitX, hitY);
    ctx.lineTo(exitX, exitY);
    ctx.stroke();

    // Crystalline Triangular Dichroic Prism Geometry
    ctx.save();
    ctx.translate(cx, cy + 4);
    ctx.rotate(prismTilt);
    ctx.beginPath();
    ctx.moveTo(0, -pSize);
    ctx.lineTo(pSize * 0.92, pSize * 0.74);
    ctx.lineTo(-pSize * 0.92, pSize * 0.74);
    ctx.closePath();

    var pFill = ctx.createLinearGradient(-pSize, -pSize, pSize, pSize);
    pFill.addColorStop(0, isLight ? "rgba(255,255,255,0.66)" : "rgba(255,255,255,0.14)");
    pFill.addColorStop(1, isLight ? "rgba(190,182,168,0.28)" : "rgba(110,145,190,0.06)");
    ctx.fillStyle = pFill;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isLight ? "rgba(28,24,18,0.58)" : "rgba(235,242,255,0.62)";
    ctx.stroke();
    ctx.restore();

    // Right Target: Illuminated 35mm Perforated Silver-Halide Film Strip Receiver
    var stripTop = Math.max(18, spreadCenter - spreadSpan * 0.56);
    var stripH = Math.min(H - 36, spreadSpan * 1.12);
    ctx.fillStyle = isLight ? "rgba(28,25,21,0.88)" : "rgba(14,16,21,0.92)";
    ctx.strokeStyle = isLight ? "rgba(28,25,21,0.48)" : "rgba(236,240,248,0.32)";
    ctx.lineWidth = 1.2;
    ctx.fillRect(filmX, stripTop, 28, stripH);
    ctx.strokeRect(filmX, stripTop, 28, stripH);

    // Sprocket holes on 35mm receiver strip
    ctx.fillStyle = isLight ? "#ebe5d9" : "#0b0d10";
    for (var sy = stripTop + 8; sy < stripTop + stripH - 8; sy += 16) {
      ctx.fillRect(filmX + 4, sy, 5, 8);
      ctx.fillRect(filmX + 19, sy, 5, 8);
    }

    // Active Probed Wavelength Marker on the 35mm Film Strip + Live Cursor Crosshair
    var activeNm = Math.round(380 + heroPointer.y * 400);
    var probeY = spreadCenter - spreadSpan * 0.5 + heroPointer.y * spreadSpan;
    var probeCol = isSafe ? "#ff4a3d" : wavelengthToRgb(activeNm, 0.95);
    ctx.strokeStyle = probeCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(filmX - 7, probeY);
    ctx.lineTo(filmX + 33, probeY);
    ctx.stroke();

    if (heroPointer.hovering || heroPointer.locked) {
      var curX = heroPointer.x * W;
      var curY = heroPointer.y * H;
      ctx.save();
      ctx.strokeStyle = heroPointer.locked ? accentHex : (isLight ? "rgba(28,24,18,0.36)" : "rgba(236,240,248,0.34)");
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(curX, curY, heroPointer.locked ? 9 : 7, 0, Math.PI * 2);
      ctx.moveTo(curX - 13, curY); ctx.lineTo(curX - 4, curY);
      ctx.moveTo(curX + 4, curY); ctx.lineTo(curX + 13, curY);
      ctx.moveTo(curX, curY - 13); ctx.lineTo(curX, curY - 4);
      ctx.moveTo(curX, curY + 4); ctx.lineTo(curX, curY + 13);
      ctx.stroke();
      ctx.restore();
    }

    // Live Wavelength, Aperture & D_MAX Optical Density Telemetry Readouts
    var fIdxNow = Math.min(7, Math.max(0, Math.floor(heroPointer.x * 8)));
    if (prismReadout) {
      var lockSuffix = heroPointer.locked ? (state.lang === "en" ? " · LOCK" : " · 已锁定") : "";
      prismReadout.textContent = "λ = " + activeNm + " nm · f/" + fStops[fIdxNow] + lockSuffix;
    }
    if (prismDmaxEl) {
      var dMaxVal = (3.12 - fIdxNow * 0.11 - Math.abs(heroPointer.y - 0.42) * 0.18).toFixed(2);
      prismDmaxEl.textContent = "D_MAX " + dMaxVal;
    }
  }
  requestAnimationFrame(animateHeroPrism);

  // ==================== 3. WEBGL2 GPU PHOTOCHEMICAL DARKROOM SHADER ====================
  var STOCK_PRESETS = {
    "reala-ace": {
      id: 0,
      title: "FUJIFILM REALA ACE · RA",
      chem: "81λ FOURTH CYAN LAYER · FRONTIER SP-3000",
      exifFilm: "FUJIFILM REALA ACE 100",
      contrast: 1.18,
      sat: 1.16,
      shadowRGB: [0.95, 0.99, 1.05],
      midRGB: [1.02, 1.01, 0.99],
      highRGB: [1.03, 1.01, 0.96],
      blackLift: 0.008,
      grain: 0.18
    },
    "kodak-2383": {
      id: 1,
      title: "KODAK VISION3 500T → 2383",
      chem: "81λ ECN-2 BATH · KODAK 2383 PRINT STOCK",
      exifFilm: "KODAK 5219 / 2383 D60",
      contrast: 1.32,
      sat: 1.24,
      shadowRGB: [0.78, 0.96, 1.16],
      midRGB: [1.03, 1.00, 0.93],
      highRGB: [1.12, 1.03, 0.85],
      blackLift: 0.012,
      grain: 0.28
    },
    "classic-neg": {
      id: 2,
      title: "FUJIFILM CLASSIC NEG.",
      chem: "81λ SUPERIA C-41 · HARD CHROMA CONTRAST",
      exifFilm: "FUJIFILM SUPERIA 400",
      contrast: 1.28,
      sat: 1.06,
      shadowRGB: [0.83, 0.98, 1.02],
      midRGB: [1.12, 0.97, 0.88],
      highRGB: [1.06, 1.02, 0.93],
      blackLift: 0.022,
      grain: 0.26
    },
    "olympus-blue": {
      id: 3,
      title: "OLYMPUS E-1 · ZUIKO COBALT",
      chem: "KODAK KAF-5100CE CCD · DEEP COBALT MATRIX",
      exifFilm: "OLYMPUS ZUIKO CCD",
      contrast: 1.22,
      sat: 1.34,
      shadowRGB: [0.86, 0.96, 1.14],
      midRGB: [0.96, 1.02, 1.10],
      highRGB: [1.03, 1.03, 1.06],
      blackLift: 0.006,
      grain: 0.14
    },
    "ilford-hp5": {
      id: 4,
      title: "ILFORD HP5 PLUS · PUSH +2",
      chem: "81λ PANCHROMATIC SILVER · MULTIGRADE FB",
      exifFilm: "ILFORD HP5 PLUS 400",
      contrast: 1.38,
      sat: 0.0,
      shadowRGB: [1.0, 1.0, 0.99],
      midRGB: [1.01, 1.01, 0.99],
      highRGB: [1.03, 1.02, 0.98],
      blackLift: 0.014,
      grain: 0.44
    },
    "black-gold": {
      id: 5,
      title: "24K BLACK-GOLD · BLEACH NOIR",
      chem: "SELECTIVE OBSIDIAN & 24K SPUN GOLD · BLEACH 45%",
      exifFilm: "LUTFILMS 24K NOIR",
      contrast: 1.34,
      sat: 0.92,
      shadowRGB: [0.76, 0.80, 0.88],
      midRGB: [0.95, 0.89, 0.78],
      highRGB: [1.20, 1.03, 0.70],
      blackLift: 0.004,
      grain: 0.24
    }
  };

  var SCENE_EXIF = {
    kyoto: { cam: "FUJIFILM GFX100 II", lens: "GF 45mm f/2.8 R WR · 1/125s · ISO 160" },
    portrait: { cam: "LEICA M11-P", lens: "Summilux-M 50mm f/1.4 ASPH. · 1/160s · ISO 400" },
    alpine: { cam: "LINHOF TECHNIKA 4×5", lens: "Apo-Sironar-S 150mm f/5.6 · 1/30s · ISO 100" },
    chart: { cam: "LUTFILMS SPECTRAL LAB", lens: "24-PATCH MACBETH & 11-ZONE STEP WEDGE · D65" }
  };

  var PLATE_W = 1120;
  var PLATE_H = 700;
  var rawPlateCanvas = document.createElement("canvas");
  rawPlateCanvas.width = PLATE_W;
  rawPlateCanvas.height = PLATE_H;

  var glOutCanvas = document.createElement("canvas");
  glOutCanvas.width = PLATE_W;
  glOutCanvas.height = PLATE_H;

  // Initialize WebGL2 Photochemical Shader
  var gl = glOutCanvas.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false });
  var glProg = null;
  var glTex = null;
  var glUniforms = {};

  function initWebGL2Shader() {
    if (!gl) return false;
    var vsSrc = [
      "#version 300 es",
      "in vec2 a_pos;",
      "out vec2 v_uv;",
      "void main() {",
      "  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);",
      "  gl_Position = vec4(a_pos, 0.0, 1.0);",
      "}"
    ].join("\n");

    var fsSrc = [
      "#version 300 es",
      "precision highp float;",
      "in vec2 v_uv;",
      "out vec4 outColor;",
      "uniform sampler2D u_tex;",
      "uniform vec2 u_texel;",
      "uniform float u_ev;",
      "uniform float u_wb;",
      "uniform float u_hal;",
      "uniform float u_grain;",
      "uniform float u_contrast;",
      "uniform float u_sat;",
      "uniform float u_lift;",
      "uniform vec3 u_sh;",
      "uniform vec3 u_mid;",
      "uniform vec3 u_hi;",
      "uniform int u_stockId;",
      "uniform int u_stripMode;",
      "",
      "float hash12(vec2 p) {",
      "  vec3 p3 = fract(vec3(p.xyx) * 0.1031);",
      "  p3 += dot(p3, p3.yzx + 33.33);",
      "  return fract((p3.x + p3.y) * p3.z);",
      "}",
      "",
      "void main() {",
      "  vec3 srgb = texture(u_tex, v_uv).rgb;",
      "  float localEv = u_ev;",
      "  if (u_stripMode == 1) {",
      "    float slant = v_uv.x + (v_uv.y - 0.5) * 0.24;",
      "    float band = clamp(floor(slant * 5.0), 0.0, 4.0);",
      "    localEv += (band - 2.0) * 0.55;",
      "  }",
      "  vec3 lin = pow(max(srgb, vec3(0.0)), vec3(2.2)) * exp2(localEv);",
      "",
      "  // Dichroic enlarger Y/B head balance",
      "  lin.r *= (1.0 + u_wb * 0.0048);",
      "  lin.g *= (1.0 + u_wb * 0.0008);",
      "  lin.b *= (1.0 - u_wb * 0.0054);",
      "",
      "  // Spatial Film-Base Backscatter Halation (12-tap dual-ring bloom around bright highlights)",
      "  if (u_hal > 0.01) {",
      "    vec3 glow = vec3(0.0);",
      "    float r1 = 5.5;",
      "    float r2 = 13.5;",
      "    for (int k = 0; k < 6; k++) {",
      "      float a = float(k) * 1.0471975;",
      "      vec2 dir = vec2(cos(a), sin(a));",
      "      vec3 s1 = texture(u_tex, clamp(v_uv + dir * u_texel * r1, 0.001, 0.999)).rgb;",
      "      vec3 s2 = texture(u_tex, clamp(v_uv + dir * u_texel * r2, 0.001, 0.999)).rgb;",
      "      float l1 = dot(s1, vec3(0.299, 0.587, 0.114));",
      "      float l2 = dot(s2, vec3(0.299, 0.587, 0.114));",
      "      glow += max(0.0, l1 - 0.66) * s1 * 1.2 + max(0.0, l2 - 0.70) * s2 * 0.8;",
      "    }",
      "    glow /= 6.0;",
      "    lin += vec3(glow.r * 1.35, glow.g * 0.36, glow.b * 0.05) * u_hal * 0.85;",
      "  }",
      "",
      "  vec3 c = pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));",
      "  // H&D Sensitometric S-curve with toe & shoulder roll-off",
      "  c = clamp((c - 0.48) * u_contrast + 0.49 + u_lift * (1.0 - c), 0.0, 1.0);",
      "  c = c * c * (3.0 - 2.0 * c) * 0.34 + c * 0.66;",
      "",
      "  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));",
      "  if (u_stockId == 4) {",
      "    // Ilford HP5 Panchromatic Silver Gelatin",
      "    float pan = dot(c, vec3(0.30, 0.59, 0.11));",
      "    c = vec3(pan) * u_hi;",
      "  } else if (u_stockId == 5) {",
      "    // 24K Black-Gold Selective Obsidian & Spun Gold",
      "    float warmth = max(0.0, c.r - c.b * 0.78);",
      "    float coolMask = clamp(1.0 - warmth * 2.6, 0.0, 1.0);",
      "    vec3 obs = vec3(luma * 0.78, luma * 0.80, luma * 0.86);",
      "    c = mix(c, obs, coolMask * 0.82);",
      "    if (warmth > 0.05) {",
      "      c.r = min(1.0, c.r * 1.24);",
      "      c.g = min(1.0, c.g * 1.05);",
      "      c.b *= 0.68;",
      "    }",
      "  } else {",
      "    c = vec3(luma) + (c - vec3(luma)) * u_sat;",
      "    float shW = (1.0 - luma) * (1.0 - luma);",
      "    float hiW = luma * luma;",
      "    float midW = max(0.0, 1.0 - shW - hiW);",
      "    c *= (shW * u_sh + midW * u_mid + hiW * u_hi);",
      "  }",
      "",
      "  // Organic Silver-Halide Film Grain (midtone weighted)",
      "  float gAmt = u_grain * (0.35 + u_hal * 0.85);",
      "  if (gAmt > 0.01) {",
      "    float n = hash12(v_uv * vec2(1120.0, 700.0)) - 0.5;",
      "    float midMask = 4.0 * luma * (1.0 - luma);",
      "    c += vec3(n * gAmt * 0.13 * (0.35 + 0.65 * midMask));",
      "  }",
      "",
      "  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);",
      "}"
    ].join("\n");

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    var vs = compile(gl.VERTEX_SHADER, vsSrc);
    var fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return false;

    glProg = gl.createProgram();
    gl.attachShader(glProg, vs);
    gl.attachShader(glProg, fs);
    gl.linkProgram(glProg);
    if (!gl.getProgramParameter(glProg, gl.LINK_STATUS)) {
      glProg = null;
      return false;
    }

    gl.useProgram(glProg);
    var quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(glProg, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    glTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    [
      "u_tex", "u_texel", "u_ev", "u_wb", "u_hal", "u_grain",
      "u_contrast", "u_sat", "u_lift", "u_sh", "u_mid", "u_hi",
      "u_stockId", "u_stripMode"
    ].forEach(function (name) {
      glUniforms[name] = gl.getUniformLocation(glProg, name);
    });
    return true;
  }

  var hasWebGL2 = initWebGL2Shader();
  var stageTechEl = document.getElementById("stageTechReadout");
  if (stageTechEl && !hasWebGL2) {
    stageTechEl.textContent = "CANVAS2D OPTICAL FALLBACK";
  }

  // Image cache & deduplicated loader for master plates
  var loadedPlateImages = {};
  var pendingPlateCallbacks = {};

  function uploadSourceToRawAndTexture(img) {
    var rCtx = rawPlateCanvas.getContext("2d");
    rCtx.fillStyle = "#101215";
    rCtx.fillRect(0, 0, PLATE_W, PLATE_H);
    var iw = img.naturalWidth || img.width || 1;
    var ih = img.naturalHeight || img.height || 1;
    var scale = Math.max(PLATE_W / iw, PLATE_H / ih);
    var dw = iw * scale;
    var dh = ih * scale;
    rCtx.drawImage(img, (PLATE_W - dw) * 0.5, (PLATE_H - dh) * 0.5, dw, dh);

    if (hasWebGL2 && gl && glTex) {
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rawPlateCanvas);
    }
  }

  function runGpuGradeWithParams(opts) {
    var preset = STOCK_PRESETS[opts.stock] || STOCK_PRESETS["reala-ace"];
    var ev = opts.ev !== undefined ? opts.ev : state.exposureEv;
    var wb = opts.wb !== undefined ? opts.wb : state.wbShift;
    var hal = (opts.halation !== undefined ? opts.halation : state.halationPct) / 100.0;
    var strip = opts.stripMode ? 1 : 0;

    if (hasWebGL2 && gl && glProg) {
      gl.viewport(0, 0, PLATE_W, PLATE_H);
      gl.useProgram(glProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.uniform1i(glUniforms.u_tex, 0);
      gl.uniform2f(glUniforms.u_texel, 1.0 / PLATE_W, 1.0 / PLATE_H);
      gl.uniform1f(glUniforms.u_ev, ev);
      gl.uniform1f(glUniforms.u_wb, wb);
      gl.uniform1f(glUniforms.u_hal, hal);
      gl.uniform1f(glUniforms.u_grain, preset.grain);
      gl.uniform1f(glUniforms.u_contrast, preset.contrast);
      gl.uniform1f(glUniforms.u_sat, preset.sat);
      gl.uniform1f(glUniforms.u_lift, preset.blackLift);
      gl.uniform3fv(glUniforms.u_sh, preset.shadowRGB);
      gl.uniform3fv(glUniforms.u_mid, preset.midRGB);
      gl.uniform3fv(glUniforms.u_hi, preset.highRGB);
      gl.uniform1i(glUniforms.u_stockId, preset.id);
      gl.uniform1i(glUniforms.u_stripMode, strip);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    var gCtx = glOutCanvas.getContext("2d");
    if (gCtx) {
      gCtx.filter = "contrast(" + Math.round(preset.contrast * 100) + "%) saturate(" + Math.round(preset.sat * 100) + "%) brightness(" + Math.round(Math.pow(2, ev) * 100) + "%)";
      gCtx.drawImage(rawPlateCanvas, 0, 0);
      gCtx.filter = "none";
    }
  }

  function ensurePlateLoaded(plateKey, callback) {
    if (loadedPlateImages[plateKey]) {
      callback(loadedPlateImages[plateKey]);
      return;
    }
    if (pendingPlateCallbacks[plateKey]) {
      pendingPlateCallbacks[plateKey].push(callback);
      return;
    }
    pendingPlateCallbacks[plateKey] = [callback];
    var uri = PLATES_DATA[plateKey] || "./assets/plates/" + plateKey + ".jpg";
    var img = new Image();
    img.onload = function () {
      loadedPlateImages[plateKey] = img;
      var q = pendingPlateCallbacks[plateKey] || [];
      delete pendingPlateCallbacks[plateKey];
      q.forEach(function (fn) { fn(img); });
    };
    img.src = uri;
  }

  // ==================== 4. EXHIBITION FRAMES & STAGE COMPOSITOR ====================
  var compareCanvas = document.getElementById("compareCanvas");
  var compareViewport = document.getElementById("compareViewport");
  var splitLine = document.getElementById("splitLine");
  var badgeBefore = document.getElementById("badgeBefore");
  var afterLookBadge = document.getElementById("afterLookBadge");
  var afterChemBadge = document.getElementById("afterChemBadge");
  var modeBanner = document.getElementById("modeBanner");

  var leftMountCanvas = document.createElement("canvas");
  leftMountCanvas.width = 1280;
  leftMountCanvas.height = 800;
  var rightMountCanvas = document.createElement("canvas");
  rightMountCanvas.width = 1280;
  rightMountCanvas.height = 800;

  // Returns inner photo rect {x, y, w, h} inside W x H mounted canvas
  function drawExhibitionMount(ctx, W, H, sourceCanvas, frameId, stockKey) {
    var preset = STOCK_PRESETS[stockKey] || STOCK_PRESETS["reala-ace"];
    var exif = state.userImage
      ? { cam: "LUTFILMS LOCAL DARKROOM", lens: state.userImageMeta }
      : (SCENE_EXIF[state.scene] || SCENE_EXIF.kyoto);

    if (frameId === "none") {
      ctx.drawImage(sourceCanvas, 0, 0, W, H);
      return { x: 0, y: 0, w: W, h: H };
    }

    if (frameId === "gallery") {
      ctx.fillStyle = "#f5f1e8";
      ctx.fillRect(0, 0, W, H);
      var px = 78, pt = 50, pb = 104;
      var iw = W - px * 2, ih = H - pt - pb;
      ctx.drawImage(sourceCanvas, px, pt, iw, ih);
      ctx.strokeStyle = "rgba(25,22,18,0.16)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, pt + 0.5, iw - 1, ih - 1);

      ctx.fillStyle = "#1b1916";
      ctx.font = uiFont(540, 15);
      ctx.fillText(exif.cam, px, H - 54);
      ctx.fillStyle = "#6b655c";
      ctx.font = uiFont(430, 12.2);
      ctx.fillText(exif.lens + "  ·  " + preset.exifFilm, px, H - 32);

      ctx.textAlign = "right";
      ctx.fillStyle = "#a83b2d";
      ctx.font = uiFont(530, 12.2);
      ctx.fillText("LUTFILMS · 潜影台", W - px, H - 44);
      ctx.textAlign = "left";
      return { x: px, y: pt, w: iw, h: ih };
    }

    if (frameId === "stamp") {
      ctx.fillStyle = "#14161b";
      ctx.fillRect(0, 0, W, H);
      var sx = 82, sy = 40, sw = W - 164, sh = H - 80;
      ctx.fillStyle = "#f3eee2";
      ctx.fillRect(sx, sy, sw, sh);

      ctx.fillStyle = "#14161b";
      var step = 26;
      for (var tx = sx + 18; tx < sx + sw - 10; tx += step) {
        ctx.beginPath();
        ctx.arc(tx, sy, 6.8, 0, Math.PI * 2);
        ctx.arc(tx, sy + sh, 6.8, 0, Math.PI * 2);
        ctx.fill();
      }
      for (var ty = sy + 18; ty < sy + sh - 10; ty += step) {
        ctx.beginPath();
        ctx.arc(sx, ty, 6.8, 0, Math.PI * 2);
        ctx.arc(sx + sw, ty, 6.8, 0, Math.PI * 2);
        ctx.fill();
      }

      var ix = sx + 34, iy = sy + 30, mw = sw - 68, mh = sh - 82;
      ctx.drawImage(sourceCanvas, ix, iy, mw, mh);

      // Postmark circular cancellation stamp in bottom-right corner
      ctx.save();
      ctx.strokeStyle = "rgba(168, 59, 45, 0.42)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx + sw - 110, sy + sh - 46, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx + sw - 110, sy + sh - 46, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#221f1b";
      ctx.font = uiFont(510, 12.5);
      ctx.fillText("POSTAGE · " + preset.exifFilm, ix, sy + sh - 23);
      ctx.textAlign = "right";
      ctx.fillStyle = "#a83b2d";
      ctx.fillText("81λ AIRMAIL · LUTFILMS", sx + sw - 34, sy + sh - 23);
      ctx.textAlign = "left";
      return { x: ix, y: iy, w: mw, h: mh };
    }

    if (frameId === "hasselblad") {
      ctx.fillStyle = "#090a0c";
      ctx.fillRect(0, 0, W, H);
      var bx = 66, by = 44, bw = W - 132, bh = H - 102;
      ctx.drawImage(sourceCanvas, bx, by, bw, bh);

      // Hasselblad V-system twin triangular rebate notches
      ctx.fillStyle = "#090a0c";
      [0.26, 0.74].forEach(function (pos) {
        ctx.beginPath();
        ctx.moveTo(bx + bw * pos, by);
        ctx.lineTo(bx + bw * pos + 8, by + 11);
        ctx.lineTo(bx + bw * pos + 16, by);
        ctx.fill();
      });

      ctx.fillStyle = "#d99b43";
      ctx.font = uiFont(510, 12.2);
      ctx.fillText("▶ 01A   " + preset.exifFilm + "   81λ", bx + 8, H - 24);
      ctx.textAlign = "right";
      ctx.fillText(exif.cam + "  ·  LUTFILMS", bx + bw - 8, H - 24);
      ctx.textAlign = "left";
      return { x: bx, y: by, w: bw, h: bh };
    }

    if (frameId === "cyanotype") {
      // 1842 Prussian Blue Ferric Ferrocyanide Specimen Sheet
      ctx.fillStyle = "#0f2d4a";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(218, 234, 248, 0.28)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(36, 28, W - 72, H - 56);
      ctx.strokeStyle = "rgba(218, 234, 248, 0.14)";
      ctx.strokeRect(44, 36, W - 88, H - 72);

      var cx0 = 76, cy0 = 56, cw0 = W - 152, ch0 = H - 134;
      ctx.drawImage(sourceCanvas, cx0, cy0, cw0, ch0);
      ctx.strokeStyle = "rgba(232, 243, 252, 0.45)";
      ctx.strokeRect(cx0, cy0, cw0, ch0);

      ctx.fillStyle = "#e4eff8";
      ctx.font = uiFont(500, 12.5);
      ctx.fillText("SPECIMEN NO. 1842 · CYANOTYPE ARCHIVE · " + exif.cam, cx0, H - 44);
      ctx.textAlign = "right";
      ctx.fillText(preset.exifFilm + " · LUTFILMS", cx0 + cw0, H - 44);
      ctx.textAlign = "left";
      return { x: cx0, y: cy0, w: cw0, h: ch0 };
    }

    // kintsugi: Wabi-Sabi Charcoal Lacquer & 24K Gold Fracture Lines
    ctx.fillStyle = "#141210";
    ctx.fillRect(0, 0, W, H);

    // Subtle 24K gold kintsugi organic fracture veins in matte corners
    ctx.strokeStyle = "rgba(216, 170, 92, 0.58)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 118); ctx.lineTo(38, 96); ctx.lineTo(74, 104);
    ctx.moveTo(W, H - 120); ctx.lineTo(W - 48, H - 94); ctx.lineTo(W - 82, H - 102);
    ctx.stroke();

    var kx = 76, ky = 50, kw = W - 152, kh = H - 122;
    ctx.drawImage(sourceCanvas, kx, ky, kw, kh);
    ctx.strokeStyle = "rgba(216, 170, 92, 0.48)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(kx - 1, ky - 1, kw + 2, kh + 2);

    ctx.fillStyle = "#dfc086";
    ctx.font = uiFont(500, 12.5);
    ctx.fillText("WABI-SABI 24K KINTSUGI  ·  " + exif.cam, kx, H - 36);
    ctx.textAlign = "right";
    ctx.fillText(preset.exifFilm + "  ·  LUTFILMS 潜影台", kx + kw, H - 36);
    ctx.textAlign = "left";
    return { x: kx, y: ky, w: kw, h: kh };
  }

  var lastInnerRect = { x: 78, y: 50, w: 1124, h: 646 };

  function renderComparisonStage() {
    if (!compareCanvas) return;
    var W = compareCanvas.width;
    var H = compareCanvas.height;
    var ctx = compareCanvas.getContext("2d");
    var preset = STOCK_PRESETS[state.stock] || STOCK_PRESETS["reala-ace"];

    if (afterLookBadge) afterLookBadge.textContent = preset.title;
    if (afterChemBadge) afterChemBadge.textContent = preset.chem;

    var isStrip = state.inspectMode === "strip";
    runGpuGradeWithParams({
      stock: state.stock,
      ev: state.exposureEv,
      wb: state.wbShift,
      halation: state.halationPct,
      stripMode: isStrip
    });

    // Mount RAW on leftMountCanvas & Graded on rightMountCanvas
    var lCtx = leftMountCanvas.getContext("2d");
    lCtx.clearRect(0, 0, W, H);
    drawExhibitionMount(lCtx, W, H, rawPlateCanvas, state.frame, state.stock);

    var rCtx = rightMountCanvas.getContext("2d");
    rCtx.clearRect(0, 0, W, H);
    var rect = drawExhibitionMount(rCtx, W, H, glOutCanvas, state.frame, state.stock);
    lastInnerRect = rect;

    ctx.clearRect(0, 0, W, H);

    if (state.holdRaw) {
      ctx.drawImage(leftMountCanvas, 0, 0);
    } else if (state.inspectMode === "split") {
      ctx.drawImage(rightMountCanvas, 0, 0);
      var splitX = Math.round(W * state.splitRatio);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, H);
      ctx.clip();
      ctx.drawImage(leftMountCanvas, 0, 0);
      ctx.restore();
    } else if (isStrip) {
      ctx.drawImage(rightMountCanvas, 0, 0);
      drawTestStripDividers(ctx, rect);
    } else {
      ctx.drawImage(rightMountCanvas, 0, 0);
    }

    // Zeiss 250% Circular Optical Loupe Overlay (active in 'loupe' mode or when holding Z key)
    if ((state.inspectMode === "loupe" || state.zKeyLoupe) && state.loupeInside && !state.holdRaw) {
      drawZeissOpticalLoupe(ctx, W, H);
    }

    if (splitLine) {
      splitLine.style.display = (state.inspectMode === "split" && !state.holdRaw) ? "block" : "none";
      splitLine.style.left = (state.splitRatio * 100).toFixed(2) + "%";
    }
    if (badgeBefore) {
      badgeBefore.style.display = (state.inspectMode === "split" || state.holdRaw) ? "flex" : "none";
    }

    drawMiniRgbParade();
  }

  function drawTestStripDividers(ctx, rect) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();

    var evLabels = ["-1.1 EV", "-0.55 EV", "0.0 EV", "+0.55 EV", "+1.1 EV"];
    for (var b = 1; b < 5; b++) {
      var frac = b / 5;
      // slant = u + (v - 0.5)*0.24 == frac => u = frac - (v - 0.5)*0.24
      var xTop = rect.x + (frac - (-0.5) * 0.24) * rect.w;
      var xBot = rect.x + (frac - (0.5) * 0.24) * rect.w;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(xTop, rect.y);
      ctx.lineTo(xBot, rect.y + rect.h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    for (var s = 0; s < 5; s++) {
      var cx = rect.x + ((s + 0.5) / 5) * rect.w;
      var cy = rect.y + rect.h - 32;
      ctx.fillStyle = s === 2 ? "rgba(216, 74, 56, 0.90)" : "rgba(12, 14, 18, 0.78)";
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - 34, cy - 13, 68, 24, 5) : ctx.fillRect(cx - 34, cy - 13, 68, 24);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = uiFont(510, 11.2);
      ctx.textAlign = "center";
      ctx.fillText(evLabels[s], cx, cy + 3.5);
    }
    ctx.restore();
  }

  function drawZeissOpticalLoupe(ctx, W, H) {
    var lx = state.loupeX * W;
    var ly = state.loupeY * H;
    var R = 108;
    var zoom = 2.5;

    ctx.save();
    // Outer drop shadow
    ctx.beginPath();
    ctx.arc(lx, ly, R + 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fill();

    // Magnified circular glass aperture
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, R, 0, Math.PI * 2);
    ctx.clip();

    var sw = (R * 2) / zoom;
    var sh = (R * 2) / zoom;
    var sx = Math.max(0, Math.min(W - sw, lx - sw * 0.5));
    var sy = Math.max(0, Math.min(H - sh, ly - sh * 0.5));
    ctx.drawImage(rightMountCanvas, sx, sy, sw, sh, lx - R, ly - R, R * 2, R * 2);

    // Subtle optical glass inner vignette & crosshair gap
    ctx.strokeStyle = "rgba(216, 74, 56, 0.75)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(lx - 18, ly); ctx.lineTo(lx - 5, ly);
    ctx.moveTo(lx + 5, ly); ctx.lineTo(lx + 18, ly);
    ctx.moveTo(lx, ly - 18); ctx.lineTo(lx, ly - 5);
    ctx.moveTo(lx, ly + 5); ctx.lineTo(lx, ly + 18);
    ctx.stroke();
    ctx.restore();

    // CNC Anodized Zeiss Bezel Ring & 36 Degree Ticks
    ctx.strokeStyle = "#161920";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(lx, ly, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#d84a38";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(lx, ly, R + 4.5, 0, Math.PI * 2);
    ctx.stroke();

    for (var i = 0; i < 36; i++) {
      var a = (i / 36) * Math.PI * 2;
      var inner = i % 3 === 0 ? R - 3 : R - 1;
      ctx.strokeStyle = "rgba(240, 244, 250, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx + Math.cos(a) * inner, ly + Math.sin(a) * inner);
      ctx.lineTo(lx + Math.cos(a) * (R + 3), ly + Math.sin(a) * (R + 3));
      ctx.stroke();
    }

    // Read center pixel Ansel Adams Exposure Zone (Zone 0..X)
    var pxData = rightMountCanvas.getContext("2d").getImageData(
      Math.max(0, Math.min(W - 1, Math.round(lx))),
      Math.max(0, Math.min(H - 1, Math.round(ly))),
      1, 1
    ).data;
    var lum = (0.2126 * pxData[0] + 0.7152 * pxData[1] + 0.0722 * pxData[2]) / 255;
    var zoneNum = Math.min(10, Math.max(0, Math.round(lum * 10)));
    var romans = ["0", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

    var tagY = ly + R + 22 < H - 10 ? ly + R + 18 : ly - R - 26;
    ctx.fillStyle = "rgba(12, 14, 18, 0.90)";
    ctx.fillRect(lx - 78, tagY - 12, 156, 22);
    ctx.strokeStyle = "rgba(216, 74, 56, 0.7)";
    ctx.lineWidth = 1;
    ctx.strokeRect(lx - 78, tagY - 12, 156, 22);
    ctx.fillStyle = "#eef1f6";
    ctx.font = uiFont(510, 11);
    ctx.textAlign = "center";
    ctx.fillText("250% · ZONE " + romans[zoneNum] + " · L*" + Math.round(lum * 100), lx, tagY + 3.5);
    ctx.restore();
  }

  // ==================== 5. LIVE MINI RGB PARADE WAVEFORM SCOPE ====================
  var miniScopeCanvas = document.getElementById("miniScopeCanvas");
  var scopeSampleCanvas = document.createElement("canvas");
  scopeSampleCanvas.width = 64;
  scopeSampleCanvas.height = 36;

  function drawMiniRgbParade() {
    if (!miniScopeCanvas) return;
    var sCtx = scopeSampleCanvas.getContext("2d");
    sCtx.drawImage(glOutCanvas, 0, 0, 64, 36);
    var data = sCtx.getImageData(0, 0, 64, 36).data;

    var ctx = miniScopeCanvas.getContext("2d");
    var W = miniScopeCanvas.width;
    var H = miniScopeCanvas.height;
    ctx.clearRect(0, 0, W, H);

    var third = W / 3;
    var cols = ["rgba(235,84,72,0.52)", "rgba(82,208,126,0.52)", "rgba(86,162,248,0.56)"];
    for (var ch = 0; ch < 3; ch++) {
      ctx.fillStyle = cols[ch];
      var baseX = ch * third + 3;
      var spanW = third - 6;
      for (var x = 0; x < 64; x += 2) {
        var px = baseX + (x / 64) * spanW;
        for (var y = 0; y < 36; y += 3) {
          var v = data[(y * 64 + x) * 4 + ch] / 255;
          var py = H - 2 - v * (H - 4);
          ctx.fillRect(px, py, 1.6, 1.6);
        }
      }
    }
  }

  // ==================== 6. STAGE INTERACTIONS & 3 VERNIER DRUMS ====================
  function updateModeBanner() {
    if (!modeBanner) return;
    if (state.inspectMode === "strip") {
      modeBanner.hidden = false;
      modeBanner.textContent = t("stripHint");
    } else if (state.inspectMode === "loupe") {
      modeBanner.hidden = false;
      modeBanner.textContent = t("loupeHint");
    } else {
      modeBanner.hidden = true;
    }
  }

  document.querySelectorAll("[data-mode-btn]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var m = btn.getAttribute("data-mode-btn") || "split";
      state.inspectMode = m;
      if (compareViewport) compareViewport.setAttribute("data-mode", m);
      document.querySelectorAll("[data-mode-btn]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (m === "loupe") state.loupeInside = true;
      updateModeBanner();
      renderComparisonStage();
    });
  });

  var btnHoldOriginal = document.getElementById("btnHoldOriginal");
  if (btnHoldOriginal) {
    var setHold = function (val) {
      state.holdRaw = val;
      btnHoldOriginal.classList.toggle("is-holding", val);
      renderComparisonStage();
    };
    btnHoldOriginal.addEventListener("pointerdown", function () { setHold(true); });
    btnHoldOriginal.addEventListener("pointerup", function () { setHold(false); });
    btnHoldOriginal.addEventListener("pointerleave", function () { if (state.holdRaw) setHold(false); });
  }

  window.addEventListener("keydown", function (e) {
    if (e.key === "z" || e.key === "Z") {
      if (!state.zKeyLoupe) {
        state.zKeyLoupe = true;
        state.loupeInside = true;
        renderComparisonStage();
      }
    }
  });
  window.addEventListener("keyup", function (e) {
    if (e.key === "z" || e.key === "Z") {
      state.zKeyLoupe = false;
      renderComparisonStage();
    }
  });

  if (compareViewport) {
    var draggingSplit = false;
    var updateCoords = function (clientX, clientY) {
      var rect = compareViewport.getBoundingClientRect();
      var rx = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / Math.max(1, rect.width)));
      var ry = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / Math.max(1, rect.height)));
      state.loupeX = rx;
      state.loupeY = ry;
      state.loupeInside = true;
      if (draggingSplit && state.inspectMode === "split") {
        state.splitRatio = rx;
      }
      renderComparisonStage();
    };

    compareViewport.addEventListener("pointerdown", function (e) {
      var rect = compareViewport.getBoundingClientRect();
      var rx = (e.clientX - rect.left) / Math.max(1, rect.width);
      var ry = (e.clientY - rect.top) / Math.max(1, rect.height);

      if (state.inspectMode === "strip") {
        // Calculate which of the 5 diagonal test strip bands was clicked!
        var slant = rx + (ry - 0.5) * 0.24;
        var band = Math.max(0, Math.min(4, Math.floor(slant * 5)));
        var deltaEv = (band - 2) * 0.55;
        state.exposureEv = Math.max(-2.0, Math.min(2.0, Math.round((state.exposureEv + deltaEv) * 20) / 20));
        state.inspectMode = "split";
        compareViewport.setAttribute("data-mode", "split");
        document.querySelectorAll("[data-mode-btn]").forEach(function (b) {
          b.classList.toggle("is-active", b.getAttribute("data-mode-btn") === "split");
        });
        updateModeBanner();
        drawAllVernierDrums();
        renderComparisonStage();
        return;
      }

      if (state.inspectMode === "split") {
        draggingSplit = true;
        compareViewport.setPointerCapture(e.pointerId);
      }
      updateCoords(e.clientX, e.clientY);
    });

    compareViewport.addEventListener("pointermove", function (e) {
      if (draggingSplit || state.inspectMode === "loupe" || state.zKeyLoupe) {
        updateCoords(e.clientX, e.clientY);
      }
    });

    compareViewport.addEventListener("pointerup", function () {
      draggingSplit = false;
    });

    compareViewport.addEventListener("pointerleave", function () {
      if (state.inspectMode !== "loupe") state.loupeInside = false;
      if (state.zKeyLoupe) renderComparisonStage();
    });

    compareViewport.addEventListener("dragover", function (e) { e.preventDefault(); });
    compareViewport.addEventListener("drop", function (e) {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        loadUserPhotoFile(e.dataTransfer.files[0]);
      }
    });
  }

  function loadUserPhotoFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        state.userImage = img;
        state.userImageMeta = file.name + " · " + img.naturalWidth + "×" + img.naturalHeight;
        document.querySelectorAll("[data-scene]").forEach(function (b) { b.classList.remove("is-active"); });
        uploadSourceToRawAndTexture(img);
        renderComparisonStage();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  var userPhotoInput = document.getElementById("userPhotoInput");
  if (userPhotoInput) {
    userPhotoInput.addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) loadUserPhotoFile(e.target.files[0]);
    });
  }

  function selectScenePlate(plateKey) {
    state.userImage = null;
    state.scene = plateKey;
    document.querySelectorAll("[data-scene]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-scene") === plateKey);
    });
    ensurePlateLoaded(plateKey, function (img) {
      uploadSourceToRawAndTexture(img);
      renderComparisonStage();
    });
  }

  document.querySelectorAll("[data-scene]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      selectScenePlate(btn.getAttribute("data-scene") || "kyoto");
    });
  });

  document.querySelectorAll("[data-frame]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.frame = btn.getAttribute("data-frame") || "gallery";
      document.querySelectorAll("[data-frame]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      renderComparisonStage();
    });
  });

  document.querySelectorAll("[data-stock]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.stock = btn.getAttribute("data-stock") || "reala-ace";
      document.querySelectorAll("[data-stock]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      renderComparisonStage();
    });
  });

  // Reusable Moving Lens Vernier Scale Drum Controller
  function bindVernierDrum(cfg) {
    var drumEl = document.getElementById(cfg.drumId);
    var canvasEl = document.getElementById(cfg.canvasId);
    var valEl = document.getElementById(cfg.valId);

    function draw() {
      if (!canvasEl) return;
      var hi = prepareHiDpi2D(canvasEl);
      var ctx = hi.ctx;
      var w = hi.w;
      var h = hi.h;
      var isLight = state.theme === "linen";
      var accent = state.theme === "obsidian" ? "#cfa156" : (isLight ? "#a83b2d" : "#d84a38");

      ctx.clearRect(0, 0, w, h);
      var cur = cfg.get();
      var norm = (cur - cfg.min) / (cfg.max - cfg.min);
      var cx = w * 0.5;
      var span = 240;
      var offset = (0.5 - norm) * span;

      for (var tick = 0; tick <= 40; tick++) {
        var frac = tick / 40;
        var x = cx + (frac - 0.5) * span + offset;
        if (x < 4 || x > w - 4) continue;
        var isCenter = tick === Math.round(((cfg.def - cfg.min) / (cfg.max - cfg.min)) * 40);
        var isMajor = tick % 10 === 0;
        var isMid = tick % 5 === 0;
        var th = isCenter ? 16 : isMajor ? 13 : isMid ? 9 : 5;

        ctx.strokeStyle = isCenter
          ? accent
          : isMajor
          ? (isLight ? "rgba(26,24,21,0.75)" : "rgba(236,240,248,0.78)")
          : (isLight ? "rgba(26,24,21,0.24)" : "rgba(236,240,248,0.24)");
        ctx.lineWidth = isCenter ? 1.8 : 1.0;
        ctx.beginPath();
        ctx.moveTo(x, h - th - 2);
        ctx.lineTo(x, h - 2);
        ctx.stroke();
      }

      // Fixed Center Prism Needle
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(cx - 4.5, 0);
      ctx.lineTo(cx + 4.5, 0);
      ctx.lineTo(cx, 6.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, 5);
      ctx.lineTo(cx, h);
      ctx.stroke();

      if (valEl) valEl.textContent = cfg.format(cur);
    }

    if (drumEl) {
      var dragging = false, sx = 0, sVal = 0;
      drumEl.addEventListener("pointerdown", function (e) {
        dragging = true;
        sx = e.clientX;
        sVal = cfg.get();
        drumEl.setPointerCapture(e.pointerId);
      });
      drumEl.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        var dx = e.clientX - sx;
        var range = cfg.max - cfg.min;
        var next = Math.max(cfg.min, Math.min(cfg.max, sVal - (dx / 220) * range));
        if (Math.abs(next - cfg.def) < range * 0.018) next = cfg.def;
        cfg.set(next);
        draw();
        renderComparisonStage();
      });
      drumEl.addEventListener("pointerup", function () { dragging = false; });
      drumEl.addEventListener("dblclick", function () {
        cfg.set(cfg.def);
        draw();
        renderComparisonStage();
      });
    }
    if (valEl) {
      valEl.addEventListener("click", function () {
        cfg.set(cfg.def);
        draw();
        renderComparisonStage();
      });
    }
    return draw;
  }

  var drawEvDrum = bindVernierDrum({
    drumId: "drumEv", canvasId: "canvasDrumEv", valId: "valEv",
    min: -2.0, max: 2.0, def: 0.0,
    get: function () { return state.exposureEv; },
    set: function (v) { state.exposureEv = Math.round(v * 20) / 20; },
    format: function (v) { return (v >= 0 ? "+" : "") + v.toFixed(2) + " EV"; }
  });

  var drawWbDrum = bindVernierDrum({
    drumId: "drumWb", canvasId: "canvasDrumWb", valId: "valWb",
    min: -50, max: 50, def: 0,
    get: function () { return state.wbShift; },
    set: function (v) { state.wbShift = Math.round(v); },
    format: function (v) { return (v > 0 ? "+" : "") + v + " Y/B"; }
  });

  var drawHalDrum = bindVernierDrum({
    drumId: "drumHal", canvasId: "canvasDrumHal", valId: "valHal",
    min: 0, max: 100, def: 32,
    get: function () { return state.halationPct; },
    set: function (v) { state.halationPct = Math.round(v); },
    format: function (v) { return v + "%"; }
  });

  function drawAllVernierDrums() {
    drawEvDrum();
    drawWbDrum();
    drawHalDrum();
  }

  // ==================== 7. LATENT RECIPE GALLERY & REAL PNG STEGANOGRAPHY WRITER ====================
  var CRC32_TABLE = (function () {
    var tbl = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32Bytes(buf) {
    var c = 0xffffffff;
    for (var i = 0; i < buf.length; i++) {
      c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    var bin = atob(b64.trim());
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(out);
  }

  function embedLutFilmsRecipeIntoPng(pngBytes, pkgObj) {
    var b64 = utf8ToBase64(JSON.stringify(pkgObj));
    var keyBytes = new TextEncoder().encode("LutFilmsRecipe");
    var valBytes = new TextEncoder().encode(b64);
    var chunkData = new Uint8Array(keyBytes.length + 1 + valBytes.length);
    chunkData.set(keyBytes, 0);
    chunkData[keyBytes.length] = 0;
    chunkData.set(valBytes, keyBytes.length + 1);

    var typeBytes = new Uint8Array([116, 69, 88, 116]); // 'tEXt'
    var crcBuf = new Uint8Array(4 + chunkData.length);
    crcBuf.set(typeBytes, 0);
    crcBuf.set(chunkData, 4);
    var crc = crc32Bytes(crcBuf);

    var fullChunk = new Uint8Array(12 + chunkData.length);
    var dv = new DataView(fullChunk.buffer);
    dv.setUint32(0, chunkData.length, false);
    fullChunk.set(typeBytes, 4);
    fullChunk.set(chunkData, 8);
    dv.setUint32(8 + chunkData.length, crc, false);

    // Insert right before IEND
    var offset = 8;
    var iendOffset = pngBytes.length - 12;
    while (offset + 12 <= pngBytes.length) {
      var len = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset, 4).getUint32(0, false);
      if (
        pngBytes[offset + 4] === 73 &&
        pngBytes[offset + 5] === 69 &&
        pngBytes[offset + 6] === 78 &&
        pngBytes[offset + 7] === 68
      ) {
        iendOffset = offset;
        break;
      }
      offset += 12 + len;
    }

    var out = new Uint8Array(pngBytes.length + fullChunk.length);
    out.set(pngBytes.subarray(0, iendOffset), 0);
    out.set(fullChunk, iendOffset);
    out.set(pngBytes.subarray(iendOffset), iendOffset + fullChunk.length);
    return out;
  }

  function buildPortablePackageForRecipe(rec) {
    var dp = rec.developPkg || {};
    return {
      magic: "LUTFILMS_RECIPE_V1",
      version: "2.4.0",
      name: state.lang === "en" ? rec.titleEn : rec.titleZh,
      author: "DannyWu · www.lutfilms.com",
      createdAt: new Date().toISOString().slice(0, 10),
      recipe: {
        outputGamut: "display-p3",
        exposure: dp.exposure || 0,
        temperature: dp.temperature || 0,
        tint: 0,
        contrast: dp.contrast || 14,
        highlights: dp.highlights || -12,
        shadows: dp.shadows || 10,
        whites: 4,
        blacks: -4,
        vibrance: 8,
        saturation: rec.stock === "ilford-hp5" ? -100 : 6,
        dehaze: dp.dehaze || 10,
        halationAmount: rec.halation || 30,
        grainAmount: rec.stock === "ilford-hp5" ? 38 : 20,
        spectral: {
          enabled: true,
          filmStock: dp.filmStock || "fuji_reala_ace",
          process: dp.process || "c41",
          bleachBypass: dp.bleachBypass || 0,
          printMedium: dp.printMedium || "frontier_sp3000",
          enlargerExp: 0.0,
          filterYellow: dp.filterYellow || 0,
          filterMagenta: dp.filterMagenta || 0,
          filterCyan: 0,
          filmFormat: dp.filmFormat || "135"
        }
      },
      frameStyle: {
        enabled: true,
        styleId: dp.frameStyleId || "museum-matte"
      }
    };
  }

  function downloadExecutableRecipePng(rec) {
    ensurePlateLoaded(rec.plate, function (img) {
      // Render graded photo for this recipe
      uploadSourceToRawAndTexture(img);
      runGpuGradeWithParams({
        stock: rec.stock,
        ev: rec.ev,
        wb: rec.wb,
        halation: rec.halation,
        stripMode: false
      });

      var cardCanvas = document.createElement("canvas");
      cardCanvas.width = 1080;
      cardCanvas.height = 1520;
      var ctx = cardCanvas.getContext("2d");

      // Darkroom Titanium Archival Card Layout
      ctx.fillStyle = "#121419";
      ctx.fillRect(0, 0, 1080, 1520);
      ctx.strokeStyle = "rgba(232,238,248,0.16)";
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, 1024, 1464);

      // Header Brand
      ctx.fillStyle = "#d84a38";
      ctx.beginPath(); ctx.arc(76, 86, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#eef1f7";
      ctx.font = uiFont(550, 24);
      ctx.fillText("LUTFILMS · 潜影台", 98, 94);

      ctx.textAlign = "right";
      ctx.fillStyle = "#d84a38";
      ctx.font = uiFont(510, 17);
      ctx.fillText("STEGANOGRAPHIC RECIPE CARD · 81λ", 1004, 92);
      ctx.textAlign = "left";

      // Main Graded Photograph Plate
      ctx.fillStyle = "#f5f1e8";
      ctx.fillRect(68, 134, 944, 650);
      ctx.drawImage(glOutCanvas, 94, 160, 892, 560);
      ctx.fillStyle = "#5b554c";
      ctx.font = uiFont(490, 15.5);
      ctx.fillText(rec.formula, 96, 756);

      // 5-Color Swatch Strip
      var swW = 944 / 5;
      rec.swatches.forEach(function (hex, idx) {
        ctx.fillStyle = hex;
        ctx.fillRect(68 + idx * swW, 816, swW, 46);
      });

      // Recipe Title & Chemical Specification Ledger
      ctx.fillStyle = "#eef1f7";
      ctx.font = uiFont(540, 38);
      ctx.fillText(rec.titleZh, 68, 938);
      ctx.fillStyle = "#9aa5b5";
      ctx.font = uiFont(410, 21);
      ctx.fillText(rec.titleEn, 68, 978);

      ctx.strokeStyle = "rgba(232,238,248,0.12)";
      ctx.beginPath(); ctx.moveTo(68, 1014); ctx.lineTo(1012, 1014); ctx.stroke();

      var specs = [
        ["EMULSION & BATH", rec.formula],
        ["EXPOSURE & HEAD", (rec.ev >= 0 ? "+" : "") + rec.ev.toFixed(2) + " EV  ·  DICHROIC " + rec.wb + " Y/B"],
        ["HALATION & FORMAT", "HALATION " + rec.halation + "%  ·  GATE " + (rec.developPkg.filmFormat || "135").toUpperCase()],
        ["GAMUT & CHUNK", "16-BIT LINEAR DISPLAY-P3  ·  PNG tEXt CRC-32"]
      ];
      specs.forEach(function (row, idx) {
        var yy = 1068 + idx * 62;
        ctx.fillStyle = "#707a8a";
        ctx.font = uiFont(480, 15.5);
        ctx.fillText(row[0], 68, yy);
        ctx.fillStyle = "#e6ebf3";
        ctx.font = uiFont(510, 17.5);
        ctx.fillText(row[1], 360, yy);
      });

      // Footer Drop Instructions
      ctx.fillStyle = "rgba(216,74,56,0.14)";
      ctx.fillRect(68, 1344, 944, 96);
      ctx.strokeStyle = "rgba(216,74,56,0.55)";
      ctx.strokeRect(68, 1344, 944, 96);
      ctx.fillStyle = "#eef1f7";
      ctx.font = uiFont(470, 18.5);
      ctx.fillText("将本 PNG 原图直接拖入 LUTFILMS · 潜影台 视口，即可一键无损还原整套 81λ 暗房配方", 98, 1386);
      ctx.fillStyle = "#d84a38";
      ctx.font = uiFont(510, 14.5);
      ctx.fillText("DROP THIS PNG INTO LUTFILMS WORKSTATION OR WWW.LUTFILMS.COM INSPECTOR", 98, 1418);

      // Restore current main stage plate & render
      if (state.userImage) {
        uploadSourceToRawAndTexture(state.userImage);
      } else if (loadedPlateImages[state.scene]) {
        uploadSourceToRawAndTexture(loadedPlateImages[state.scene]);
      }
      renderComparisonStage();

      var pkg = buildPortablePackageForRecipe(rec);
      cardCanvas.toBlob(function (blob) {
        if (!blob) return;
        blob.arrayBuffer().then(function (buf) {
          var stegoBytes = embedLutFilmsRecipeIntoPng(new Uint8Array(buf), pkg);
          var outBlob = new Blob([stegoBytes], { type: "image/png" });
          var url = URL.createObjectURL(outBlob);
          var a = document.createElement("a");
          a.href = url;
          a.download = "LUTFILMS_Recipe_" + rec.id + ".png";
          a.click();
          setTimeout(function () { URL.revokeObjectURL(url); }, 2000);

          // Also live-decode our freshly generated steganographic PNG in Section 05!
          var verified = extractLutFilmsChunkFromPng(stegoBytes.buffer);
          showDecodedRecipe(verified, "LUTFILMS_Recipe_" + rec.id + ".png · Verified CRC-32 PNG tEXt");
          showToast(t("toastCardDownloaded"));
        });
      }, "image/png");
    });
  }

  function buildRecipeGalleryCards() {
    var grid = document.getElementById("recipeGalleryGrid");
    if (!grid) return;
    grid.innerHTML = "";

    GALLERY_RECIPES.forEach(function (rec) {
      var card = document.createElement("article");
      card.className = "lf-recipe-card";

      var swatchesHtml = rec.swatches.map(function (c) {
        return '<span style="background:' + c + '"></span>';
      }).join("");

      var title = state.lang === "en" ? rec.titleEn : rec.titleZh;
      var note = state.lang === "en" ? rec.noteEn : rec.noteZh;

      card.innerHTML =
        '<div class="lf-rc-thumb-wrap">' +
          '<canvas width="560" height="350"></canvas>' +
          '<span class="lf-rc-code-pill">' + rec.code + '</span>' +
        '</div>' +
        '<div class="lf-rc-palette">' + swatchesHtml + '</div>' +
        '<div class="lf-rc-body">' +
          '<h3 class="lf-rc-title lf-serif">' + title + '</h3>' +
          '<div class="lf-rc-formula">' + rec.formula + '</div>' +
          '<p class="lf-rc-note">' + note + '</p>' +
          '<div class="lf-rc-actions">' +
            '<button type="button" class="lf-rc-btn" data-act="audition">' + t("btnAuditionCard") + '</button>' +
            '<button type="button" class="lf-rc-btn lf-rc-btn-primary" data-act="download">' + t("btnDownloadCardPng") + '</button>' +
          '</div>' +
        '</div>';

      grid.appendChild(card);

      var thumbCanvas = card.querySelector("canvas");
      ensurePlateLoaded(rec.plate, function (img) {
        uploadSourceToRawAndTexture(img);
        runGpuGradeWithParams({
          stock: rec.stock,
          ev: rec.ev,
          wb: rec.wb,
          halation: rec.halation,
          stripMode: false
        });
        var tCtx = thumbCanvas.getContext("2d");
        tCtx.drawImage(glOutCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

        // Restore active stage plate
        if (state.userImage) {
          uploadSourceToRawAndTexture(state.userImage);
        } else if (loadedPlateImages[state.scene]) {
          uploadSourceToRawAndTexture(loadedPlateImages[state.scene]);
        }
        renderComparisonStage();
      });

      card.querySelector('[data-act="audition"]').addEventListener("click", function () {
        state.userImage = null;
        state.scene = rec.plate;
        state.stock = rec.stock;
        state.frame = rec.frame;
        state.exposureEv = rec.ev;
        state.wbShift = rec.wb;
        state.halationPct = rec.halation;

        document.querySelectorAll("[data-scene]").forEach(function (b) {
          b.classList.toggle("is-active", b.getAttribute("data-scene") === rec.plate);
        });
        document.querySelectorAll("[data-stock]").forEach(function (b) {
          b.classList.toggle("is-active", b.getAttribute("data-stock") === rec.stock);
        });
        document.querySelectorAll("[data-frame]").forEach(function (b) {
          b.classList.toggle("is-active", b.getAttribute("data-frame") === rec.frame);
        });

        drawAllVernierDrums();
        selectScenePlate(rec.plate);
        var stageSec = document.getElementById("darkroom-compare");
        if (stageSec) stageSec.scrollIntoView({ behavior: "smooth", block: "start" });
        showToast(t("toastCardApplied") + " · " + title);
      });

      card.querySelector('[data-act="download"]').addEventListener("click", function () {
        downloadExecutableRecipePng(rec);
      });
    });
  }

  // ==================== 8. 81-BAND SPECTRAL CURVE VISUALIZER ====================
  var spectrumCanvas = document.getElementById("spectrumCanvas");
  var PROC_PARAMS = {
    c41: { yPeak: 1.42, mPeak: 1.56, cPeak: 1.48, shift: 0, mask: 0.34, silver: 0.0 },
    ecn2: { yPeak: 1.18, mPeak: 1.28, cPeak: 1.38, shift: -4, mask: 0.26, silver: 0.0 },
    push2: { yPeak: 1.88, mPeak: 1.96, cPeak: 1.74, shift: 3, mask: 0.42, silver: 0.08 },
    xpro: { yPeak: 1.68, mPeak: 1.20, cPeak: 1.86, shift: 14, mask: 0.05, silver: 0.0 },
    bleach: { yPeak: 1.24, mPeak: 1.30, cPeak: 1.28, shift: 0, mask: 0.30, silver: 0.58 }
  };

  function drawSpectrumGraph() {
    if (!spectrumCanvas) return;
    var hi = prepareHiDpi2D(spectrumCanvas);
    var ctx = hi.ctx;
    var w = hi.w;
    var h = hi.h;
    var isLight = state.theme === "linen";
    var pp = PROC_PARAMS[state.process] || PROC_PARAMS.c41;

    ctx.clearRect(0, 0, w, h);
    var padL = 44, padR = 20, padT = 22, padB = 40;
    var gw = w - padL - padR;
    var gh = h - padT - padB;

    ctx.strokeStyle = isLight ? "rgba(32,28,22,0.10)" : "rgba(232,238,248,0.08)";
    ctx.lineWidth = 1;
    for (var gy = 0; gy <= 4; gy++) {
      var yy = padT + (gh * gy) / 4;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(padL + gw, yy); ctx.stroke();
      ctx.fillStyle = isLight ? "#7c7468" : "#6c7686";
      ctx.font = uiFont(450, 10.5);
      ctx.fillText(((2.4 * (4 - gy)) / 4).toFixed(1), 12, yy + 3);
    }

    var specGrad = ctx.createLinearGradient(padL, 0, padL + gw, 0);
    specGrad.addColorStop(0.0, "#5b2c82");
    specGrad.addColorStop(0.18, "#2d64c8");
    specGrad.addColorStop(0.38, "#2ea866");
    specGrad.addColorStop(0.55, "#d8c438");
    specGrad.addColorStop(0.75, "#dc5c32");
    specGrad.addColorStop(1.0, "#6e1818");
    ctx.fillStyle = specGrad;
    ctx.fillRect(padL, padT + gh + 5, gw, 5);

    ctx.fillStyle = isLight ? "#555047" : "#8b95a5";
    ctx.font = uiFont(450, 10.5);
    [380, 450, 500, 550, 600, 650, 700, 780].forEach(function (nm) {
      var nx = padL + ((nm - 380) / 400) * gw;
      ctx.fillText(nm + "nm", nx - 14, h - 8);
    });

    function gauss(lam, mu, sig) {
      var z = (lam - mu) / sig;
      return Math.exp(-0.5 * z * z);
    }

    function plotCurve(color, fillAlpha, fn) {
      ctx.beginPath();
      for (var i = 0; i <= 80; i++) {
        var nm = 380 + i * 5;
        var val = Math.min(2.4, Math.max(0, fn(nm)));
        var x = padL + (i / 80) * gw;
        var y = padT + gh - (val / 2.4) * gh;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.lineTo(padL + gw, padT + gh);
      ctx.lineTo(padL, padT + gh);
      ctx.closePath();
      ctx.fillStyle = fillAlpha;
      ctx.fill();
    }

    plotCurve("#d9a441", "rgba(217, 164, 65, 0.14)", function (nm) {
      return pp.silver + pp.mask * 0.8 + pp.yPeak * gauss(nm, 436 + pp.shift, 31);
    });
    plotCurve("#cf4d7a", "rgba(207, 77, 122, 0.14)", function (nm) {
      return pp.silver + pp.mask * 0.45 + pp.mPeak * gauss(nm, 546 - pp.shift * 0.5, 35);
    });
    plotCurve("#3d9bb8", "rgba(61, 155, 184, 0.15)", function (nm) {
      return pp.silver + pp.cPeak * gauss(nm, 654 + pp.shift, 43);
    });
  }

  document.querySelectorAll("[data-proc]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-proc]").forEach(function (b) { b.classList.remove("is-active"); });
      btn.classList.add("is-active");
      state.process = btn.getAttribute("data-proc") || "c41";
      drawSpectrumGraph();
    });
  });

  // ==================== 9. INTERACTIVE 5-TAB WORKSTATION ANATOMY BLUEPRINT ====================
  var anatomyCanvas = document.getElementById("anatomyCanvas");
  var anatomyTitleEl = document.getElementById("anatomyDiagramTitle");
  var ANAT_TITLES = [
    "SUBSYSTEM 01 · LIBRAW 16F BAYER DECODE & OPTIMAL TRANSPORT",
    "SUBSYSTEM 02 · 8-LAYER ON-CANVAS MASKS & DUAL-RING FEATHER BRUSH",
    "SUBSYSTEM 03 · RGB PARADE, SMPTE VECTORSCOPE & ZONE FALSE COLOR",
    "SUBSYSTEM 04 · SWIRL BOKEH, ANAMORPHIC FLARE & SCHEIMPFLUG PLANE",
    "SUBSYSTEM 05 · 34 EXHIBITION MOUNTS & 300-DPI ZINE PDF IMPOSITION"
  ];

  function drawAnatomyDiagram() {
    if (!anatomyCanvas) return;
    var hi = prepareHiDpi2D(anatomyCanvas);
    var ctx = hi.ctx;
    var W = hi.w;
    var H = hi.h;
    var isLight = state.theme === "linen";
    var accent = state.theme === "obsidian" ? "#cfa156" : (isLight ? "#a83b2d" : "#d84a38");
    var ink = isLight ? "#221e19" : "#e8edf5";
    var sub = isLight ? "rgba(34,30,25,0.25)" : "rgba(232,237,245,0.20)";

    if (anatomyTitleEl) anatomyTitleEl.textContent = ANAT_TITLES[state.anatomyIdx] || ANAT_TITLES[0];
    ctx.clearRect(0, 0, W, H);

    // Blueprint grid
    ctx.strokeStyle = isLight ? "rgba(34,30,25,0.06)" : "rgba(232,237,245,0.045)";
    ctx.lineWidth = 1;
    for (var x = 20; x < W; x += 28) { ctx.beginPath(); ctx.moveTo(x, 10); ctx.lineTo(x, H - 10); ctx.stroke(); }
    for (var y = 20; y < H; y += 28) { ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(W - 10, y); ctx.stroke(); }

    var idx = state.anatomyIdx;
    if (idx === 0) {
      // Bayer RGGB Mosaic -> 16F Linear Display-P3 -> 3D Cube Optimal Transport
      var bCols = ["#c94a3c", "#3ea66b", "#3ea66b", "#3c78c9"];
      for (var r = 0; r < 6; r++) {
        for (var c = 0; c < 6; c++) {
          ctx.fillStyle = bCols[((r % 2) * 2) + (c % 2)];
          ctx.globalAlpha = 0.78;
          ctx.fillRect(46 + c * 22, 112 + r * 22, 19, 19);
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.font = uiFont(500, 11);
      ctx.fillText("BAYER RGGB 14/16-BIT", 46, 98);

      // Flow arrows into OKLab 1.38x Matrix Box
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(192, 178); ctx.lineTo(242, 178); ctx.stroke();
      ctx.strokeRect(244, 126, 132, 104);
      ctx.fillText("LIBRAW -> P3", 264, 162);
      ctx.fillStyle = accent;
      ctx.fillText("OKLab × 1.38", 264, 184);
      ctx.fillStyle = ink;
      ctx.fillText("RGBA16F GPU", 264, 206);

      ctx.beginPath(); ctx.moveTo(378, 178); ctx.lineTo(422, 178); ctx.stroke();

      // Isometric 33^3 3D LUT Wireframe Cube
      var ox = 486, oy = 182, s = 46;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(ox - s, oy - s, s * 1.6, s * 1.6);
      ctx.strokeStyle = accent;
      ctx.strokeRect(ox - s + 22, oy - s - 22, s * 1.6, s * 1.6);
      [[-s, -s], [s * 0.6, -s], [-s, s * 0.6], [s * 0.6, s * 0.6]].forEach(function (pt) {
        ctx.beginPath();
        ctx.moveTo(ox + pt[0], oy + pt[1]);
        ctx.lineTo(ox + pt[0] + 22, oy + pt[1] - 22);
        ctx.stroke();
      });
      ctx.fillText("33³ .CUBE LUT", ox - 42, oy + 76);
    } else if (idx === 1) {
      // On-Canvas Rotatable Radial Ellipse + Linear GND Horizon + Dual-Ring Feather Brush
      ctx.strokeStyle = sub;
      ctx.strokeRect(64, 42, W - 128, H - 84);

      // Rotated GND Amber Axis
      ctx.save();
      ctx.translate(W * 0.5, H * 0.36);
      ctx.rotate(-0.14);
      ctx.strokeStyle = "#d9a441";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(-180, 0); ctx.lineTo(180, 0); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#d9a441";
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.font = uiFont(500, 10.8);
      ctx.fillText("GND -1.2 EV · 8.0°", 14, -10);
      ctx.restore();

      // Radial Mask Ellipse + Dual-Ring Brush Cursor
      ctx.save();
      ctx.translate(W * 0.42, H * 0.62);
      ctx.rotate(0.25);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(0, 0, 96, 54, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.ellipse(0, 0, 126, 74, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // Dual-ring feather brush reticle
      var bx = W * 0.72, by = H * 0.60;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(bx, by, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(bx, by, 44, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ink;
      ctx.font = uiFont(500, 10.8);
      ctx.fillText("FEATHER BRUSH [ / ]", bx - 56, by + 62);
    } else if (idx === 2) {
      // SMPTE Vectorscope with Skin-Tone I-Line + Zone 0-X Strip
      var vx = 185, vy = 172, vr = 104;
      ctx.strokeStyle = sub;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(vx, vy, vr, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(vx, vy, vr * 0.6, 0, Math.PI * 2); ctx.stroke();

      // Skin-tone axis (~123 deg)
      var sAng = -2.15;
      ctx.strokeStyle = "#e09f5a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(vx + Math.cos(sAng) * vr, vy + Math.sin(sAng) * vr);
      ctx.stroke();
      ctx.fillStyle = "#e09f5a";
      ctx.font = uiFont(500, 10.8);
      ctx.fillText("SKIN I-LINE", vx - 88, vy - vr - 10);

      // 6 Chroma Targets (R, Mg, B, Cy, G, Yl)
      var tCols = ["#e04c3e", "#cf4da8", "#4d7ccf", "#3db8c9", "#4ab868", "#d9c241"];
      tCols.forEach(function (col, i) {
        var a = (i / 6) * Math.PI * 2 - 1.8;
        ctx.strokeStyle = col;
        ctx.strokeRect(vx + Math.cos(a) * vr * 0.72 - 6, vy + Math.sin(a) * vr * 0.72 - 6, 12, 12);
      });

      // Right: Ansel Adams Zone 0..X 11-zone false color ladder
      var zx = 356, zy = 68;
      var zPalette = ["#1a1026", "#2c1d4c", "#2d4c7c", "#3a7d8c", "#4aa668", "#78b856", "#bab848", "#e0963a", "#dc5834", "#c92a2a", "#ffffff"];
      zPalette.forEach(function (zc, z) {
        ctx.fillStyle = zc;
        ctx.fillRect(zx, zy + z * 20, 46, 18);
        ctx.fillStyle = ink;
        ctx.font = uiFont(480, 10.2);
        ctx.fillText("ZONE " + z + (z === 5 ? " (18% GREY)" : z === 10 ? " (CLIP)" : ""), zx + 56, zy + z * 20 + 13);
      });
    } else if (idx === 3) {
      // Helios 8-Element Tangential Swirl Bokeh + 2x Anamorphic Streak Flare
      var ox2 = W * 0.5, oy2 = H * 0.5;
      for (var ring = 1; ring <= 3; ring++) {
        var rad = ring * 44;
        var count = ring * 7;
        for (var k = 0; k < count; k++) {
          var a2 = (k / count) * Math.PI * 2;
          var px = ox2 + Math.cos(a2) * rad;
          var py = oy2 + Math.sin(a2) * rad;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(a2 + Math.PI * 0.5);
          ctx.strokeStyle = ring === 3 ? accent : sub;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(0, 0, 14, Math.max(5, 14 - ring * 2.6), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      // 2x Anamorphic Horizontal Cyan-Cobalt Streak Flare
      var fGrad = ctx.createLinearGradient(40, oy2, W - 40, oy2);
      fGrad.addColorStop(0, "rgba(70,175,255,0)");
      fGrad.addColorStop(0.5, "rgba(95,195,255,0.88)");
      fGrad.addColorStop(1, "rgba(70,175,255,0)");
      ctx.strokeStyle = fGrad;
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(40, oy2); ctx.lineTo(W - 40, oy2); ctx.stroke();

      ctx.fillStyle = ink;
      ctx.font = uiFont(500, 11);
      ctx.fillText("TANGENTIAL CAT-EYE VIGNETTE & 2.0X ANAMORPHIC STREAK", 88, H - 22);
    } else {
      // 34 Exhibition Frames & Multi-Page 300-DPI Zine PDF Spreads
      var pages = [
        { x: 58, y: 74, w: 142, h: 196, label: "STAMP MOUNT" },
        { x: 218, y: 74, w: 142, h: 196, label: "SONG SCROLL" },
        { x: 378, y: 74, w: 142, h: 196, label: "300DPI ZINE" }
      ];
      pages.forEach(function (p, i) {
        ctx.fillStyle = i === 1 ? (isLight ? "#e6dec8" : "#221f1a") : (isLight ? "#fbf8f2" : "#181c24");
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.strokeStyle = i === 2 ? accent : sub;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(p.x, p.y, p.w, p.h);

        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.25;
        ctx.fillRect(p.x + 18, p.y + 22, p.w - 36, p.h - 74);
        ctx.globalAlpha = 1;

        ctx.fillStyle = ink;
        ctx.font = uiFont(500, 10.8);
        ctx.fillText(p.label, p.x + 22, p.y + p.h - 22);
      });
      ctx.fillStyle = ink;
      ctx.fillText("AUTO EXIF · 18 VECTOR CAMERA CRESTS · P3 ICC EMBEDDED", 88, H - 28);
    }
  }

  document.querySelectorAll(".lf-anat-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      state.anatomyIdx = parseInt(tab.getAttribute("data-anat") || "0", 10) || 0;
      document.querySelectorAll(".lf-anat-tab").forEach(function (tEl) {
        tEl.classList.toggle("is-active", tEl === tab);
      });
      drawAnatomyDiagram();
    });
  });

  // ==================== 10. CLIENT-SIDE PNG tEXt STEGANOGRAPHY INSPECTOR ====================
  var recipeDropzone = document.getElementById("recipeDropzone");
  var recipeFileInput = document.getElementById("recipeFileInput");
  var btnPickRecipeFile = document.getElementById("btnPickRecipeFile");
  var btnLoadDemoCard = document.getElementById("btnLoadDemoCard");
  var btnDownloadDecodedJson = document.getElementById("btnDownloadDecodedJson");
  var recipeOutput = document.getElementById("recipeOutput");
  var lastDecodedRecipeObj = null;

  function extractLutFilmsChunkFromPng(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    var pngSig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (var s = 0; s < 8; s++) {
      if (bytes[s] !== pngSig[s]) {
        throw new Error(state.lang === "en" ? "Not a valid PNG image." : "该文件不是有效的 PNG 图像。");
      }
    }
    var pos = 8;
    var decoder = new TextDecoder("utf-8");
    while (pos + 8 <= bytes.length) {
      var len = ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
      var type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      var dataStart = pos + 8;
      if (dataStart + len > bytes.length) break;

      if (type === "tEXt" || type === "iTXt") {
        var chunk = bytes.subarray(dataStart, dataStart + len);
        var nul = chunk.indexOf(0);
        if (nul > 0) {
          var key = decoder.decode(chunk.subarray(0, nul));
          if (key === "LutFilmsRecipe" || key === "ActinorRecipe") {
            var rest = chunk.subarray(nul + 1);
            var braceIdx = rest.indexOf(123); // '{'
            var textPayload = braceIdx >= 0 ? decoder.decode(rest.subarray(braceIdx)) : base64ToUtf8(decoder.decode(rest));
            return JSON.parse(textPayload);
          }
        }
      }
      pos = dataStart + len + 4;
    }
    throw new Error(
      state.lang === "en"
        ? "No LutFilmsRecipe steganographic tEXt chunk found in this PNG."
        : "未在该 PNG 中检测到 LutFilmsRecipe 潜影隐写配方数据块。"
    );
  }

  function showDecodedRecipe(obj, sourceLabel) {
    lastDecodedRecipeObj = obj;
    if (recipeOutput) {
      recipeOutput.textContent = "// OK (" + sourceLabel + ")\n" + JSON.stringify(obj, null, 2);
    }
    if (btnDownloadDecodedJson) btnDownloadDecodedJson.hidden = false;
  }

  function inspectRecipeFile(file) {
    if (!file) return;
    if (file.name.toLowerCase().endsWith(".json")) {
      file.text().then(function (txt) {
        showDecodedRecipe(JSON.parse(txt), file.name);
      }).catch(function (err) {
        if (recipeOutput) recipeOutput.textContent = "// JSON Error: " + err.message;
      });
      return;
    }
    file.arrayBuffer().then(function (buf) {
      var parsed = extractLutFilmsChunkFromPng(buf);
      showDecodedRecipe(parsed, file.name + " · PNG tEXt CRC-32");
    }).catch(function (err) {
      if (recipeOutput) recipeOutput.textContent = "// " + err.message;
    });
  }

  if (btnPickRecipeFile && recipeFileInput) {
    btnPickRecipeFile.addEventListener("click", function () { recipeFileInput.click(); });
    recipeFileInput.addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) inspectRecipeFile(e.target.files[0]);
    });
  }

  if (recipeDropzone) {
    recipeDropzone.addEventListener("dragover", function (e) {
      e.preventDefault();
      recipeDropzone.classList.add("is-dragover");
    });
    recipeDropzone.addEventListener("dragleave", function () {
      recipeDropzone.classList.remove("is-dragover");
    });
    recipeDropzone.addEventListener("drop", function (e) {
      e.preventDefault();
      recipeDropzone.classList.remove("is-dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        inspectRecipeFile(e.dataTransfer.files[0]);
      }
    });
  }

  if (btnLoadDemoCard) {
    btnLoadDemoCard.addEventListener("click", function () {
      var sampleRec = GALLERY_RECIPES[1] || GALLERY_RECIPES[0];
      if (sampleRec) {
        showDecodedRecipe(buildPortablePackageForRecipe(sampleRec), "Demo PNG tEXt · LutFilmsRecipe");
      }
    });
  }

  if (btnDownloadDecodedJson) {
    btnDownloadDecodedJson.addEventListener("click", function () {
      if (!lastDecodedRecipeObj) return;
      var blob = new Blob([JSON.stringify(lastDecodedRecipeObj, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "Decoded_Recipe.lutfilms.json";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // ==================== 11. HYDRATE RELEASE MANIFEST & BOOTSTRAP ====================
  fetch("./releases/latest.json", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (manifest) {
      if (!manifest || !manifest.version) return;
      var verTag = document.getElementById("navVersionTag");
      if (verTag) verTag.textContent = "v" + manifest.version;
      var winBtn = document.getElementById("btnDownloadWin");
      if (winBtn && manifest.downloadUrl) winBtn.href = manifest.downloadUrl;
      var macBtn = document.getElementById("btnDownloadMac");
      if (macBtn && manifest.releaseUrl) macBtn.href = manifest.releaseUrl;
      if (manifest.sha256) {
        state.latestSha = manifest.sha256;
        var heroSha = document.getElementById("heroShaValue");
        if (heroSha) heroSha.textContent = "SHA-256: " + manifest.sha256;
        var shaNote = document.getElementById("footerShaNote");
        if (shaNote) {
          shaNote.textContent = "v" + manifest.version + " SHA-256: " + manifest.sha256.slice(0, 28) + "... · Apache-2.0";
        }
      }
    })
    .catch(function () {});

  // Restore saved theme & language (URL ?lang=en overrides)
  var initTheme = "titanium";
  var initLang = "zh";
  try {
    var st = localStorage.getItem("lutfilms_web_theme");
    if (st) initTheme = st;
    var sl = localStorage.getItem("lutfilms_web_lang");
    if (sl === "en" || sl === "zh") initLang = sl;
  } catch (_) {}

  var params = new URLSearchParams(window.location.search || "");
  if (params.get("lang") === "en") initLang = "en";
  else if (params.get("lang") === "zh") initLang = "zh";

  applyTheme(initTheme);
  applyLanguage(initLang);
  selectScenePlate("kyoto");

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      drawAllVernierDrums();
      drawSpectrumGraph();
      drawAnatomyDiagram();
      renderComparisonStage();
    });
  }
})();
