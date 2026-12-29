import type { DevelopRecipe, LocalMaskLayer, TestStripMode } from '../types';

export interface RenderPassOptions {
  falseColor?: boolean;
  testStripMode?: TestStripMode;
  testStripStep?: number;
  testStripDiagonal?: boolean;
  bypassCrop?: boolean;
  localMaskPreviewId?: string;
}
import {
  buildBradfordWhiteBalanceGains,
  buildCameraCalibrationMatrix,
  buildCurvesTexture256,
  computeStraightenInscribedZoom,
  createDefaultGeometryConfig,
  FILM_FORMAT_SCALE_MAP,
  getCroppedOutputDimensions,
  isCurvesIdentity,
  MAX_LOCAL_MASK_LAYERS,
  MIXER_BAND_ORDER,
} from './colorMath';

const LOCAL_BRUSH_ARRAY_SIZE = 512;

const VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
out vec2 v_uv;
uniform float u_flipY;
void main() {
  vec2 uv = a_pos * 0.5 + 0.5;
  v_uv = vec2(uv.x, u_flipY > 0.5 ? 1.0 - uv.y : uv.y);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Pass 1: Dual Optical Diffusion Shader (supports both Red-Orange Film Halation AND Ricoh HDF / Black Pro-Mist Bloom)
const DIFFUSION_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform int u_inputIsLinearP3;
uniform vec2 u_texelSize;
uniform int u_passDir;       // 0 = extract + horizontal blur, 1 = vertical blur
uniform float u_threshold;
uniform float u_radius;
uniform vec3 u_tintWeights;  // (1.0, 0.31, 0.075) for Halation; (1.0, 0.98, 0.95) for HDF/Bloom

// Non-destructive geometry transform (Pass 0 matches cropped/rotated master composition)
uniform vec4 u_cropRect;
uniform float u_uprightAspect;
uniform float u_straightenRad;
uniform float u_straightenZoom;
uniform int u_rotate90;
uniform int u_flipH;
uniform int u_flipV;

const mat3 P3_TO_SRGB = mat3(
   1.2249401, -0.0420569, -0.0196376,
  -0.2249404,  1.0420571, -0.0786361,
   0.0000000,  0.0000000,  1.0982735
);

vec2 mapOutUvToSourceUv(vec2 outUv) {
  vec2 upUv = u_cropRect.xy + outUv * u_cropRect.zw;
  vec2 p = (upUv - vec2(0.5)) * vec2(u_uprightAspect, 1.0) / max(1.0, u_straightenZoom);
  if (abs(u_straightenRad) > 1e-5) {
    float c = cos(u_straightenRad);
    float s = sin(u_straightenRad);
    p = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);
  }
  vec2 uUv = p / vec2(u_uprightAspect, 1.0) + vec2(0.5);
  if (u_flipH == 1) uUv.x = 1.0 - uUv.x;
  if (u_flipV == 1) uUv.y = 1.0 - uUv.y;
  if (u_rotate90 == 1) return vec2(uUv.y, 1.0 - uUv.x);
  if (u_rotate90 == 2) return vec2(1.0 - uUv.x, 1.0 - uUv.y);
  if (u_rotate90 == 3) return vec2(1.0 - uUv.y, uUv.x);
  return uUv;
}

vec3 srgbToLinear(vec3 c) {
  bvec3 cutoff = lessThanEqual(c, vec3(0.04045));
  vec3 lower = c / 12.92;
  vec3 higher = pow((max(c, vec3(0.0)) + 0.055) / 1.055, vec3(2.4));
  return mix(higher, lower, cutoff);
}

vec3 sampleLinearSrgb(vec2 outUv) {
  vec2 srcUv = mapOutUvToSourceUv(outUv);
  vec3 raw = texture(u_tex, clamp(srcUv, vec2(0.001), vec2(0.999))).rgb;
  if (u_inputIsLinearP3 == 1) {
    return P3_TO_SRGB * raw;
  }
  return srgbToLinear(raw);
}

vec3 extractBright(vec2 uv) {
  vec3 lin = max(sampleLinearSrgb(uv), vec3(0.0));
  float luma = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  float knee = smoothstep(u_threshold * 0.72, u_threshold * 1.25 + 0.08, luma);
  return lin * knee * u_tintWeights;
}

void main() {
  float weights[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  float stepScale = max(1.0, u_radius);

  if (u_passDir == 0) {
    vec3 sum = extractBright(v_uv) * weights[0];
    for (int i = 1; i < 5; i++) {
      vec2 off = vec2(u_texelSize.x * float(i) * stepScale, 0.0);
      sum += extractBright(v_uv + off) * weights[i];
      sum += extractBright(v_uv - off) * weights[i];
    }
    outColor = vec4(sum, 1.0);
  } else {
    vec3 sum = texture(u_tex, v_uv).rgb * weights[0];
    for (int i = 1; i < 5; i++) {
      vec2 off = vec2(0.0, u_texelSize.y * float(i) * stepScale);
      sum += texture(u_tex, clamp(v_uv + off, vec2(0.001), vec2(0.999))).rgb * weights[i];
      sum += texture(u_tex, clamp(v_uv - off, vec2(0.001), vec2(0.999))).rgb * weights[i];
    }
    outColor = vec4(sum, 1.0);
  }
}
`;

// Pass 2: 16-Bit Wide-Gamut (Linear P3 / Unbounded Linear sRGB / OKLab) Master Color & Emulsion Pipeline
const MASTER_GRADE_SHADER = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler2D u_origImage;
uniform int u_inputIsLinearP3;
uniform int u_outputGamut; // 0 = sRGB, 1 = Display P3

uniform sampler2D u_halationTex;
uniform sampler2D u_bloomTex;
uniform sampler2D u_curveTex;     // 256x1 RGBA16F/32F: r,g,b = channel curves, a = master curve
uniform sampler2D u_spatialMask;  // Painted spatial mask (R channel: 1 = keep, 0 = erase)
uniform sampler2D u_dodgeBurnTex; // Painted 16-bit linear Dodge & Burn map (128/255 = 0 EV, 0 = -2EV, 1 = +2EV)
uniform mediump sampler2DArray u_localBrushArray; // 512x512x8 per-layer brush & range-refinement masks

uniform sampler3D u_lut3d;
uniform float u_lutSize;
uniform float u_lutStrength;

uniform vec2 u_resolution;
uniform float u_splitPos;
uniform int u_splitAxis; // 0 = horizontal (left/right), 1 = vertical (top/bottom)
uniform int u_showMaskOverlay;
uniform int u_falseColor; // 1 = Ansel Adams Zone 0-X False Color telemetry

// Enlarger 5-Band Test Strip Preview & Print Mode
uniform int u_testStripMode;  // 0 = off, 1 = exposure, 2 = ymc-yellow, 3 = ymc-magenta, 4 = contrast
uniform float u_testStripStep;
uniform int u_testStripDiag;

// 16-Bit Scene-Linear Darkroom Dodging & Burning
uniform int u_dbEnabled;
uniform int u_gndEnabled;
uniform float u_gndStops;
uniform float u_gndPos;
uniform float u_gndSoft;
uniform float u_gndAngle;
uniform float u_gndWarmth;

uniform int u_radDbEnabled;
uniform float u_radDbStops;
uniform vec2 u_radDbCenter;
uniform float u_radDbInner;
uniform float u_radDbOuter;
uniform int u_radDbInvert;
uniform int u_brushDbEnabled;

// Base Photometry & Calibration
uniform float u_exposureGain;
uniform vec3 u_wbGains;
uniform mat3 u_calMatrix;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;

// Sensitometric Curve
uniform float u_toe;
uniform float u_slope;
uniform float u_shoulder;
uniform float u_matteFade;

// Presence, Optical Sharpening, Bilateral NR, Dehaze & Portrait Skin Lock
uniform int u_curvesIdentity;
uniform float u_clarity;
uniform float u_dehaze;
uniform float u_sharpenAmount;
uniform float u_sharpenRadius;
uniform float u_sharpenMasking;
uniform float u_lumaDenoise;
uniform float u_chromaDenoise;
uniform float u_vibrance;
uniform float u_saturation;
uniform float u_skinProtection;

// Non-destructive 2D Crop, Straighten, 90-deg Rotate & Mirror Flip
uniform vec4 u_cropRect;
uniform float u_uprightAspect;
uniform float u_straightenRad;
uniform float u_straightenZoom;
uniform int u_rotate90;
uniform int u_flipH;
uniform int u_flipV;

// Multi-Layer Local Adjustment Masks (up to 8 active layers)
uniform int u_lmCount;
uniform ivec4 u_lmMeta[8];   // x: type(0..4), y: invert(0/1), z: sliceIdx(0..7), w: hasBrush(0/1)
uniform vec4 u_lmShapeA[8];  // linear:(x1,y1,x2,y2) | radial:(cx,cy,rx,ry) | luma:(min,max,feather,0) | color:(hue,range,feather,minC)
uniform vec4 u_lmShapeB[8];  // x: radialAngleRad, y: radialFeatherNorm, z: opacityNorm, w: 0
uniform vec4 u_lmAdjA[8];    // x: exposureEV, y: wbR, z: wbG, w: wbB
uniform vec4 u_lmAdjB[8];    // x: contrast, y: highlights, z: shadows, w: saturation
uniform vec3 u_lmAdjC[8];    // x: clarity, y: dehaze, z: sharpen
uniform int u_lmHasSpatialDetail; // bit 0: any dehaze, bit 1: any clarity, bit 2: any sharpen
uniform int u_lmPreviewIdx;       // -1 = off, 0..7 = ruby/amber overlay for selected layer

// 8-Band OKLCH Mixer
uniform vec3 u_mixer[8];

// 3-Way Grading
uniform vec3 u_gradeShadows;
uniform vec3 u_gradeMidtones;
uniform vec3 u_gradeHighlights;
uniform float u_gradeBalance;

// Selective Color + Spatial Mask
uniform int u_selEnabled;
uniform int u_selCount;
uniform vec2 u_selTargets[6];
uniform float u_selFeather;
uniform float u_selMinChroma;
uniform float u_selChromaBoost;
uniform float u_selLightness;
uniform int u_selExcludeSkin;
uniform vec3 u_bwWeights;
uniform float u_bwContrast;
uniform vec2 u_bwTintAb;

uniform int u_spatialMode; // 0 = global, 1 = paint mask, 2 = radial mask
uniform vec2 u_radialCenter;
uniform float u_radialInner;
uniform float u_radialOuter;
uniform int u_radialInvert;

// Film Emulsion Optics & Physical Spectral Format Scaling
uniform float u_halationAmount;
uniform float u_bloomAmount;
uniform int u_grainMode; // 0 = silver monochrome, 1 = 3-layer CMY dye cloud
uniform float u_grainAmount;
uniform float u_grainSize;
uniform float u_grainRoughness;
uniform float u_grainColorAmount;
uniform float u_vignetteAmount;
uniform float u_vignetteMidpoint;
uniform float u_dirCoupler;  // Spatial inter-layer chemical DIR inhibition (0..1)
uniform float u_formatScale; // Physical film gate scale relative to 135 (0.28..1.42)

// Character Optics (Swirl, Cat's-Eye, Lateral CA, Anamorphic Flare, Tilt-Shift)
uniform float u_swirlAmount;
uniform float u_catsEyeAmount;
uniform float u_caAmount;
uniform float u_anamorphicAmount;
uniform int u_anamorphicTint; // 0 = Panavision Sapphire Cyan, 1 = Vintage Amber Gold
uniform float u_tiltAmount;
uniform float u_tiltY;
uniform float u_tiltWidth;
uniform float u_tiltAngle;

// Organic Film Artifacts (Light Leak, First-Frame Burn, Silver Dust)
uniform float u_leakAmount;
uniform int u_leakStyle;   // 0 = warm-amber, 1 = cool-cyan, 2 = dual-vintage
uniform float u_leakSeed;
uniform float u_frameBurn;
uniform float u_dustAmount;

const float PI = 3.141592653589793;

// Column-major matrices between Linear Display-P3 (D65) and Linear sRGB (D65)
const mat3 P3_TO_SRGB = mat3(
   1.2249401, -0.0420569, -0.0196376,
  -0.2249404,  1.0420571, -0.0786361,
   0.0000000,  0.0000000,  1.0982735
);

const mat3 SRGB_TO_P3 = mat3(
   0.8224621,  0.0331941,  0.0170827,
   0.1775380,  0.9668058,  0.0723974,
   0.0000000,  0.0000000,  0.9105199
);

vec3 srgbToLinear(vec3 c) {
  bvec3 cutoff = lessThanEqual(c, vec3(0.04045));
  vec3 lower = c / 12.92;
  vec3 higher = pow((max(c, vec3(0.0)) + 0.055) / 1.055, vec3(2.4));
  return mix(higher, lower, cutoff);
}

vec3 linearToSrgbTransfer(vec3 c) {
  vec3 cl = max(c, vec3(0.0));
  bvec3 cutoff = lessThanEqual(cl, vec3(0.0031308));
  vec3 lower = cl * 12.92;
  vec3 higher = 1.055 * pow(max(cl, vec3(1e-7)), vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(higher, lower, cutoff), 0.0, 1.0);
}

// Sign-preserving transfer for unbounded wide-gamut colors
vec3 linearToSignedTransfer(vec3 c) {
  vec3 s = sign(c);
  vec3 a = abs(c);
  bvec3 cutoff = lessThanEqual(a, vec3(0.0031308));
  vec3 lower = a * 12.92;
  vec3 higher = 1.055 * pow(max(a, vec3(1e-7)), vec3(1.0 / 2.4)) - 0.055;
  return s * mix(higher, lower, cutoff);
}

vec3 signedTransferToLinear(vec3 c) {
  vec3 s = sign(c);
  vec3 a = abs(c);
  bvec3 cutoff = lessThanEqual(a, vec3(0.04045));
  vec3 lower = a / 12.92;
  vec3 higher = pow((a + 0.055) / 1.055, vec3(2.4));
  return s * mix(higher, lower, cutoff);
}

vec2 mapOutUvToUprightUv(vec2 outUv) {
  return clamp(u_cropRect.xy + outUv * u_cropRect.zw, vec2(0.001), vec2(0.999));
}

vec2 mapOutUvToSourceUv(vec2 outUv) {
  vec2 upUv = u_cropRect.xy + outUv * u_cropRect.zw;
  vec2 p = (upUv - vec2(0.5)) * vec2(u_uprightAspect, 1.0) / max(1.0, u_straightenZoom);
  if (abs(u_straightenRad) > 1e-5) {
    float c = cos(u_straightenRad);
    float s = sin(u_straightenRad);
    p = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);
  }
  vec2 uUv = p / vec2(u_uprightAspect, 1.0) + vec2(0.5);
  if (u_flipH == 1) uUv.x = 1.0 - uUv.x;
  if (u_flipV == 1) uUv.y = 1.0 - uUv.y;
  if (u_rotate90 == 1) return vec2(uUv.y, 1.0 - uUv.x);
  if (u_rotate90 == 2) return vec2(1.0 - uUv.x, 1.0 - uUv.y);
  if (u_rotate90 == 3) return vec2(1.0 - uUv.y, uUv.x);
  return uUv;
}

vec3 sampleSourceLinearSrgb(vec2 outUv) {
  vec2 cuv = clamp(mapOutUvToSourceUv(outUv), vec2(0.001), vec2(0.999));
  vec3 raw = texture(u_image, cuv).rgb;
  if (u_inputIsLinearP3 == 1) {
    // Unbounded Linear sRGB preserves 100% of Display P3 gamut & >1.0 RAW float highlights!
    return P3_TO_SRGB * raw;
  }
  return srgbToLinear(raw);
}

vec3 sampleOrigLinearSrgb(vec2 outUv) {
  vec2 cuv = clamp(mapOutUvToSourceUv(outUv), vec2(0.001), vec2(0.999));
  vec3 raw = texture(u_origImage, cuv).rgb;
  if (u_inputIsLinearP3 == 1) {
    return P3_TO_SRGB * raw;
  }
  return srgbToLinear(raw);
}

vec3 sampleChromaticLinear(vec2 uv) {
  if (u_caAmount <= 0.002) {
    return sampleSourceLinearSrgb(uv);
  }
  vec2 d = uv - vec2(0.5);
  float r2 = dot(d, d);
  float shift = u_caAmount * 0.014 * r2;
  float rCh = sampleSourceLinearSrgb(vec2(0.5) + d * (1.0 + shift)).r;
  float gCh = sampleSourceLinearSrgb(uv).g;
  float bCh = sampleSourceLinearSrgb(vec2(0.5) + d * (1.0 - shift * 1.15)).b;
  return vec3(rCh, gCh, bCh);
}

vec3 sampleCharacterOpticsLinear(vec2 uv) {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec3 col = sampleChromaticLinear(uv);

  // 1. Petzval / Helios / 8-Element Tangential Swirl Astigmatism in outer field
  if (u_swirlAmount > 0.002) {
    vec2 centered = (uv - vec2(0.5)) * vec2(aspect, 1.0);
    float r = length(centered);
    float outerMask = smoothstep(0.24, 0.88, r);
    if (outerMask > 0.005) {
      vec2 tang = normalize(vec2(-centered.y, centered.x)) / vec2(aspect, 1.0);
      float arc = outerMask * u_swirlAmount * 0.018;
      col =
        sampleChromaticLinear(uv - tang * arc * 2.0) * 0.12 +
        sampleChromaticLinear(uv - tang * arc) * 0.23 +
        col * 0.30 +
        sampleChromaticLinear(uv + tang * arc) * 0.23 +
        sampleChromaticLinear(uv + tang * arc * 2.0) * 0.12;
    }
  }

  // 2. Scheimpflug Tilt-Shift Focal Plane Defocus
  if (u_tiltAmount > 0.002) {
    vec2 planeNormal = vec2(-sin(u_tiltAngle), cos(u_tiltAngle));
    float dPlane = abs(dot(uv - vec2(0.5, u_tiltY), planeNormal));
    float coc = smoothstep(u_tiltWidth * 0.42, u_tiltWidth * 0.42 + 0.30, dPlane) * u_tiltAmount;
    if (coc > 0.004) {
      float rad = coc * 0.013;
      vec2 sc = vec2(1.0 / aspect, 1.0) * rad;
      vec3 acc = col * 0.20;
      acc += sampleChromaticLinear(uv + vec2( 0.92,  0.38) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2(-0.38,  0.92) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2(-0.92, -0.38) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2( 0.38, -0.92) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2( 0.52, -0.52) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2(-0.52,  0.52) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2( 0.68,  0.68) * sc) * 0.10;
      acc += sampleChromaticLinear(uv + vec2(-0.68, -0.68) * sc) * 0.10;
      col = acc;
    }
  }
  return col;
}

vec3 mapAnselAdamsFalseColor(float luma) {
  // 11-Zone Ansel Adams Exposure Scale (Zone 0 pure black -> Zone V 18% middle gray -> Zone X pure white)
  if (luma < 0.025) return vec3(0.32, 0.12, 0.52); // Zone 0: Crushed Black (Deep Violet)
  if (luma < 0.090) return vec3(0.14, 0.25, 0.68); // Zone I-II: Deep Shadow Texture (Cobalt Blue)
  if (luma < 0.220) return vec3(0.14, 0.56, 0.74); // Zone III: Textured Shadow (Cyan)
  if (luma < 0.380) return vec3(0.20, 0.54, 0.45); // Zone IV: Dark Foliage / Shadow Skin (Teal)
  if (luma < 0.530) return vec3(0.22, 0.68, 0.34); // Zone V: 18% Middle Gray Anchor (Emerald Green)
  if (luma < 0.670) return vec3(0.62, 0.80, 0.26); // Zone VI: Lit Portrait Skin Tone (Chartreuse)
  if (luma < 0.800) return vec3(0.92, 0.82, 0.22); // Zone VII: Bright Textured Surface (Warm Yellow)
  if (luma < 0.915) return vec3(0.95, 0.54, 0.18); // Zone VIII: Specular Highlight Texture (Amber Orange)
  if (luma < 0.982) return vec3(0.92, 0.28, 0.60); // Zone IX: Near-Clipping Shoulder (Magenta Pink)
  return vec3(0.92, 0.12, 0.12);                   // Zone X: Pure Specular Clipping (Warning Red)
}

// Wide-gamut safe OKLab conversion (clamps LMS cone response >= 0, NEVER clips unbounded P3 RGB!)
vec3 linearToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;

  float l_ = pow(max(l, 0.0), 1.0 / 3.0);
  float m_ = pow(max(m, 0.0), 1.0 / 3.0);
  float s_ = pow(max(s, 0.0), 1.0 / 3.0);

  return vec3(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
  );
}

vec3 oklabToLinear(vec3 lab) {
  float l_ = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m_ = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s_ = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;

  float l = l_ * l_ * l_;
  float m = m_ * m_ * m_;
  float s = s_ * s_ * s_;

  return vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

// Soft perceptual gamut compression into target RGB primary cube without hue shifts
vec3 softGamutCompress(vec3 linRgb) {
  float luma = dot(linRgb, vec3(0.2126, 0.7152, 0.0722));
  float minC = min(min(linRgb.r, linRgb.g), linRgb.b);
  vec3 c = linRgb;
  if (minC < 0.0 && luma > 1e-5) {
    // Smoothly desaturate extreme out-of-gamut negative primaries toward achromatic luma
    float t = luma / (luma - minC * 1.08);
    c = mix(vec3(luma), linRgb, clamp(t, 0.0, 1.0));
  }
  // Smooth highlight shoulder above 0.92
  vec3 over = max(c - vec3(0.92), vec3(0.0));
  c = mix(c, vec3(0.92) + 0.08 * (over / (over + vec3(0.08))), greaterThan(c, vec3(0.92)));
  return clamp(c, 0.0, 1.0);
}

vec3 fetchLattice(ivec3 p, int maxIdx) {
  ivec3 cp = clamp(p, ivec3(0), ivec3(maxIdx));
  return texelFetch(u_lut3d, cp, 0).rgb;
}

vec3 sampleLutTetrahedral(vec3 srgb) {
  vec3 c = clamp(srgb, 0.0, 1.0);
  float scale = u_lutSize - 1.0;
  int maxIdx = int(u_lutSize) - 1;
  vec3 pos = c * scale;
  ivec3 base = ivec3(floor(pos));
  vec3 f = pos - vec3(base);

  vec3 c000 = fetchLattice(base, maxIdx);
  vec3 c111 = fetchLattice(base + ivec3(1, 1, 1), maxIdx);

  vec3 res;
  if (f.r >= f.g) {
    if (f.g >= f.b) {
      vec3 c100 = fetchLattice(base + ivec3(1, 0, 0), maxIdx);
      vec3 c110 = fetchLattice(base + ivec3(1, 1, 0), maxIdx);
      res = c000 + f.r * (c100 - c000) + f.g * (c110 - c100) + f.b * (c111 - c110);
    } else if (f.r >= f.b) {
      vec3 c100 = fetchLattice(base + ivec3(1, 0, 0), maxIdx);
      vec3 c101 = fetchLattice(base + ivec3(1, 0, 1), maxIdx);
      res = c000 + f.r * (c100 - c000) + f.b * (c101 - c100) + f.g * (c111 - c101);
    } else {
      vec3 c001 = fetchLattice(base + ivec3(0, 0, 1), maxIdx);
      vec3 c101 = fetchLattice(base + ivec3(1, 0, 1), maxIdx);
      res = c000 + f.b * (c001 - c000) + f.r * (c101 - c001) + f.g * (c111 - c101);
    }
  } else {
    if (f.b >= f.g) {
      vec3 c001 = fetchLattice(base + ivec3(0, 0, 1), maxIdx);
      vec3 c011 = fetchLattice(base + ivec3(0, 1, 1), maxIdx);
      res = c000 + f.b * (c001 - c000) + f.g * (c011 - c001) + f.r * (c111 - c011);
    } else if (f.b >= f.r) {
      vec3 c010 = fetchLattice(base + ivec3(0, 1, 0), maxIdx);
      vec3 c011 = fetchLattice(base + ivec3(0, 1, 1), maxIdx);
      res = c000 + f.g * (c010 - c000) + f.b * (c011 - c010) + f.r * (c111 - c011);
    } else {
      vec3 c010 = fetchLattice(base + ivec3(0, 1, 0), maxIdx);
      vec3 c110 = fetchLattice(base + ivec3(1, 1, 0), maxIdx);
      res = c000 + f.g * (c010 - c000) + f.r * (c110 - c010) + f.b * (c111 - c110);
    }
  }
  return clamp(res, 0.0, 1.0);
}

float sampleCurveChannel(float x, int ch) {
  float u = clamp(x, 0.0, 1.0) * (255.0 / 256.0) + (0.5 / 256.0);
  vec4 c = texture(u_curveTex, vec2(u, 0.5));
  if (ch == 0) return c.r;
  if (ch == 1) return c.g;
  if (ch == 2) return c.b;
  return c.a;
}

vec3 applyToneCurves(vec3 srgbUnbounded) {
  if (u_curvesIdentity == 1) {
    return srgbUnbounded;
  }
  vec3 clamped = clamp(srgbUnbounded, 0.0, 1.0);
  vec3 excess = srgbUnbounded - clamped;
  float mr = sampleCurveChannel(clamped.r, 3);
  float mg = sampleCurveChannel(clamped.g, 3);
  float mb = sampleCurveChannel(clamped.b, 3);
  vec3 mapped = vec3(
    sampleCurveChannel(mr, 0),
    sampleCurveChannel(mg, 1),
    sampleCurveChannel(mb, 2)
  );
  return mapped + excess;
}

float angleDiffDeg(float a, float b) {
  float d = mod(a - b + 180.0, 360.0);
  if (d < 0.0) d += 360.0;
  return abs(d - 180.0);
}

// Perceptual Portrait Skin-Tone Probability Envelope in OKLCH
float computeSkinConfidence(vec3 lab) {
  float C = length(lab.yz);
  float hueDeg = mod(degrees(atan(lab.z, lab.y)) + 360.0, 360.0);
  float hDist = angleDiffDeg(hueDeg, 50.0);
  float hMask = 1.0 - smoothstep(14.0, 28.0, hDist);
  float cMask = smoothstep(0.018, 0.042, C) * (1.0 - smoothstep(0.125, 0.175, C));
  float lMask = smoothstep(0.24, 0.38, lab.x) * (1.0 - smoothstep(0.84, 0.96, lab.x));
  return hMask * cMask * lMask;
}

float computeSpatialMask(vec2 uv) {
  if (u_spatialMode == 1) {
    return texture(u_spatialMask, mapOutUvToUprightUv(uv)).r;
  }
  if (u_spatialMode == 2) {
    vec2 aspect = vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
    float d = length((uv - u_radialCenter) * aspect);
    float m = 1.0 - smoothstep(u_radialInner, max(u_radialInner + 0.02, u_radialOuter), d);
    return u_radialInvert == 1 ? 1.0 - m : m;
  }
  return 1.0;
}

float evalLocalMaskWeight(int idx, vec2 outUv, vec2 upUv, vec3 refLab, float aspect) {
  int mType = u_lmMeta[idx].x;
  int invFlag = u_lmMeta[idx].y;
  int sliceIdx = u_lmMeta[idx].z;
  int hasBrush = u_lmMeta[idx].w;
  vec4 sA = u_lmShapeA[idx];
  vec4 sB = u_lmShapeB[idx];
  float w = 0.0;

  if (mType == 0) {
    // Linear Gradient: 1.0 at start (sA.xy) -> 0.0 at end (sA.zw)
    vec2 ab = (sA.zw - sA.xy) * vec2(aspect, 1.0);
    vec2 ap = (outUv - sA.xy) * vec2(aspect, 1.0);
    float t = clamp(dot(ap, ab) / max(1e-5, dot(ab, ab)), 0.0, 1.0);
    w = 1.0 - smoothstep(0.0, 1.0, t);
    if (hasBrush == 1) {
      w *= texture(u_localBrushArray, vec3(upUv, float(sliceIdx))).r;
    }
  } else if (mType == 1) {
    // Rotatable Elliptical Radial Spotlight in physical aspect space
    vec2 dp = (outUv - sA.xy) * vec2(aspect, 1.0);
    float ang = sB.x;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 localP = vec2(dp.x * ca + dp.y * sa, -dp.x * sa + dp.y * ca);
    vec2 semiPhys = max(vec2(0.015), vec2(sA.z * aspect, sA.w));
    float rNorm = length(localP / semiPhys);
    float feather = clamp(sB.y, 0.02, 0.99);
    w = 1.0 - smoothstep(1.0 - feather, 1.0, rNorm);
    if (hasBrush == 1) {
      w *= texture(u_localBrushArray, vec3(upUv, float(sliceIdx))).r;
    }
  } else if (mType == 2) {
    // Freehand Dual-Ring Feather Brush
    w = hasBrush == 1 ? texture(u_localBrushArray, vec3(upUv, float(sliceIdx))).r : 0.0;
  } else if (mType == 3) {
    // Luminance Range Mask (pre-local-adjustment OKLab L prevents self-feedback)
    float lMin = sA.x;
    float lMax = sA.y;
    float lFea = max(0.015, sA.z);
    float L = clamp(refLab.x, 0.0, 1.0);
    float loGate = lMin <= 0.005 ? 1.0 : smoothstep(lMin - lFea, lMin + lFea * 0.35, L);
    float hiGate = lMax >= 0.995 ? 1.0 : (1.0 - smoothstep(lMax - lFea * 0.35, lMax + lFea, L));
    w = clamp(loGate * hiGate, 0.0, 1.0);
    if (hasBrush == 1) {
      w *= texture(u_localBrushArray, vec3(upUv, float(sliceIdx))).r;
    }
  } else if (mType == 4) {
    // OKLCH Perceptual Color Range Mask
    float curC = length(refLab.yz);
    float curH = mod(degrees(atan(refLab.z, refLab.y)) + 360.0, 360.0);
    float dH = angleDiffDeg(curH, sA.x);
    float hFea = max(2.0, sA.z);
    w = (1.0 - smoothstep(sA.y, sA.y + hFea, dH)) * smoothstep(sA.w * 0.6, sA.w * 1.45 + 0.006, curC);
    if (hasBrush == 1) {
      w *= texture(u_localBrushArray, vec3(upUv, float(sliceIdx))).r;
    }
  }

  if (invFlag == 1) {
    w = 1.0 - w;
  }
  return clamp(w * clamp(sB.z, 0.0, 1.0), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float filmEmulsionGrain(vec2 fragPx, float roughness, vec2 seedOffset) {
  vec2 p = fragPx + seedOffset;
  float n1 = valueNoise(p) - 0.5;
  float n2 = valueNoise(p * 2.13 + vec2(17.3, 41.9)) - 0.5;
  float n3 = valueNoise(p * 0.51 - vec2(29.1, 11.7)) - 0.5;
  return n1 * 0.58 + n2 * (0.22 + roughness * 0.24) + n3 * (0.20 + roughness * 0.15);
}

void main() {
  float splitCoord = u_splitAxis == 1 ? v_uv.y : v_uv.x;
  if (u_splitPos >= 0.0 && splitCoord < u_splitPos) {
    vec3 rawUnhealedOrigSrgb = sampleOrigLinearSrgb(v_uv);
    vec3 origOut = u_outputGamut == 1
      ? linearToSrgbTransfer(softGamutCompress(SRGB_TO_P3 * rawUnhealedOrigSrgb))
      : linearToSrgbTransfer(softGamutCompress(rawUnhealedOrigSrgb));
    outColor = vec4(origOut, 1.0);
    return;
  }

  vec3 srcLinSrgb = sampleCharacterOpticsLinear(v_uv);

  // 0B. High-ISO Edge-Preserving Bilateral Luminance & Chroma Denoise (before WB/LUT amplification)
  if (u_lumaDenoise > 0.002 || u_chromaDenoise > 0.002) {
    vec2 pxNr = 1.0 / max(u_resolution, vec2(1.0));
    vec3 superWhite = max(srcLinSrgb - vec3(1.0), vec3(0.0));
    vec3 baseClamped = clamp(srcLinSrgb, 0.0, 1.0);
    vec3 cLab = linearToOklab(baseClamped);
    float shBoost = 1.0 + 0.45 * (1.0 - smoothstep(0.06, 0.50, cLab.x));
    float inv2SigL = 1.0 / max(1e-5, 2.0 * pow((0.012 + 0.044 * u_lumaDenoise) * shBoost, 2.0));
    float inv2SigC = 1.0 / max(1e-5, 2.0 * pow(0.030 + 0.060 * u_chromaDenoise, 2.0));

    vec2 nrOffsets[8] = vec2[](
      vec2( 1.05,  0.52),
      vec2(-0.52,  1.05),
      vec2(-1.05, -0.52),
      vec2( 0.52, -1.05),
      vec2( 2.15,  2.15),
      vec2(-2.15,  2.15),
      vec2(-2.15, -2.15),
      vec2( 2.15, -2.15)
    );
    float spWeightsL[8] = float[](0.20, 0.20, 0.20, 0.20, 0.05, 0.05, 0.05, 0.05);
    float spWeightsC[8] = float[](0.14, 0.14, 0.14, 0.14, 0.11, 0.11, 0.11, 0.11);

    float accL = cLab.x * 0.26;
    float wSumL = 0.26;
    vec2 accAb = cLab.yz * 0.16;
    float wSumC = 0.16;

    for (int k = 0; k < 8; k++) {
      vec3 nLin = clamp(sampleSourceLinearSrgb(v_uv + nrOffsets[k] * pxNr), 0.0, 1.0);
      vec3 nLab = linearToOklab(nLin);
      float dL2 = (nLab.x - cLab.x) * (nLab.x - cLab.x);
      if (u_lumaDenoise > 0.002) {
        float wl = spWeightsL[k] * exp(-dL2 * inv2SigL);
        accL += nLab.x * wl;
        wSumL += wl;
      }
      if (u_chromaDenoise > 0.002) {
        float wc = spWeightsC[k] * exp(-dL2 * inv2SigC);
        accAb += nLab.yz * wc;
        wSumC += wc;
      }
    }

    if (u_lumaDenoise > 0.002) {
      cLab.x = mix(cLab.x, accL / wSumL, clamp(u_lumaDenoise * 0.92, 0.0, 0.95));
    }
    if (u_chromaDenoise > 0.002) {
      cLab.yz = mix(cLab.yz, accAb / wSumC, clamp(u_chromaDenoise * 0.96, 0.0, 0.98));
    }
    srcLinSrgb = max(vec3(0.0), oklabToLinear(cLab)) + superWhite;
  }

  // 1. Bradford White Balance + Scene-Linear Exposure + 3-Primary Calibration Matrix
  vec3 lin = srcLinSrgb * u_wbGains * u_exposureGain;
  lin = u_calMatrix * lin;

  // 1B. 16-Bit Scene-Linear Darkroom Dodging & Burning (GND + Radial Spotlight + Hand-Painted Wand)
  if (u_dbEnabled == 1) {
    float localEv = 0.0;
    vec3 localTint = vec3(1.0);

    if (u_gndEnabled == 1) {
      vec2 gndDir = vec2(sin(u_gndAngle), cos(u_gndAngle));
      float proj = dot(v_uv - vec2(0.5, u_gndPos), gndDir);
      float halfSoft = max(0.02, u_gndSoft * 0.45);
      float gMask = 1.0 - smoothstep(-halfSoft, halfSoft, proj);
      localEv += gMask * u_gndStops;
      if (abs(u_gndWarmth) > 0.002) {
        float wAmt = gMask * u_gndWarmth * 0.24;
        localTint *= vec3(1.0 + wAmt, 1.0 + wAmt * 0.18, max(0.35, 1.0 - wAmt));
      }
    }

    if (u_radDbEnabled == 1) {
      vec2 asp = vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
      float rd = length((v_uv - u_radDbCenter) * asp);
      float rMask = 1.0 - smoothstep(u_radDbInner, max(u_radDbInner + 0.02, u_radDbOuter), rd);
      if (u_radDbInvert == 1) rMask = 1.0 - rMask;
      localEv += rMask * u_radDbStops;
    }

    if (u_brushDbEnabled == 1) {
      float painted = (texture(u_dodgeBurnTex, mapOutUvToUprightUv(v_uv)).r - (128.0 / 255.0)) * 4.0;
      localEv += painted;
    }

    lin *= exp2(clamp(localEv, -3.5, 3.5)) * localTint;
  }

  // 1C. Darkroom 5-Band Enlarger Test Strip Simulation
  float stripContrastDelta = 0.0;
  if (u_testStripMode > 0) {
    float sCoord = u_testStripDiag == 1
      ? clamp((v_uv.x - 0.5) * 0.90 + (v_uv.y - 0.5) * 0.20 + 0.5, 0.0, 0.9999)
      : clamp(v_uv.x, 0.0, 0.9999);
    float stripIdx = floor(sCoord * 5.0) - 2.0; // -2, -1, 0, +1, +2
    if (u_testStripMode == 1) {
      lin *= exp2(stripIdx * u_testStripStep);
    } else if (u_testStripMode == 2) {
      // Dichroic Yellow/Blue Filtration (+Yellow filter -> cooler blue print; -Yellow -> warmer amber print)
      float fShift = stripIdx * u_testStripStep * 0.011;
      lin *= vec3(max(0.35, 1.0 - fShift * 0.85), 1.0, max(0.35, 1.0 + fShift * 1.15));
    } else if (u_testStripMode == 3) {
      // Dichroic Magenta/Green Filtration (+Magenta filter -> greener print; -Magenta -> warmer magenta print)
      float mShift = stripIdx * u_testStripStep * 0.011;
      lin *= vec3(max(0.4, 1.0 - mShift * 0.55), max(0.4, 1.0 + mShift * 0.95), max(0.4, 1.0 - mShift * 0.45));
    } else if (u_testStripMode == 4) {
      stripContrastDelta = stripIdx * u_testStripStep * 0.010;
    }
  }

  // 1D. Physical Scene-Linear Atmospheric Dehaze (Dark-Channel Transmission & Aerial Mist)
  if (abs(u_dehaze) > 0.002) {
    if (u_dehaze > 0.0) {
      vec2 pxDh = 1.0 / max(u_resolution, vec2(1.0));
      float radDh = max(2.0, min(u_resolution.x, u_resolution.y) * 0.0058);
      vec3 wbExp = u_wbGains * u_exposureGain;
      vec3 n1 = max(vec3(0.0), u_calMatrix * (sampleSourceLinearSrgb(v_uv + vec2( radDh,  radDh) * pxDh) * wbExp));
      vec3 n2 = max(vec3(0.0), u_calMatrix * (sampleSourceLinearSrgb(v_uv + vec2(-radDh,  radDh) * pxDh) * wbExp));
      vec3 n3 = max(vec3(0.0), u_calMatrix * (sampleSourceLinearSrgb(v_uv + vec2( radDh, -radDh) * pxDh) * wbExp));
      vec3 n4 = max(vec3(0.0), u_calMatrix * (sampleSourceLinearSrgb(v_uv + vec2(-radDh, -radDh) * pxDh) * wbExp));

      float dc0 = min(min(max(lin.r, 0.0), max(lin.g, 0.0)), max(lin.b, 0.0));
      float dcN = 0.25 * (
        min(min(n1.r, n1.g), n1.b) +
        min(min(n2.r, n2.g), n2.b) +
        min(min(n3.r, n3.g), n3.b) +
        min(min(n4.r, n4.g), n4.b)
      );
      // Guided dark-channel min prevents bright-edge halo blocks while estimating true local veil
      float dcGuided = mix(dc0, min(dc0, dcN), 0.65);
      const float airScalar = 0.88;
      float darkNorm = clamp(dcGuided / airScalar, 0.0, 0.94);
      float omega = clamp(u_dehaze * 0.78, 0.0, 0.84);
      float trans = clamp(1.0 - omega * darkNorm, 0.22, 1.0);
      vec3 clearRad = (lin - vec3(airScalar * (1.0 - trans))) / trans;
      lin = max(vec3(0.0), mix(lin, clearRad * (1.0 + u_dehaze * 0.12), clamp(u_dehaze, 0.0, 1.0)));
    } else {
      float mist = clamp(-u_dehaze, 0.0, 0.55);
      float yMist = clamp(dot(max(lin, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
      lin = mix(lin, vec3(0.76), mist * (0.28 + 0.22 * (1.0 - yMist)));
    }
  }

  // Local midtone micro-contrast (Clarity)
  if (abs(u_clarity) > 0.002) {
    vec2 px = 1.0 / max(u_resolution, vec2(1.0));
    float rad = max(1.5, min(u_resolution.x, u_resolution.y) * 0.0032);
    vec3 blur =
      sampleSourceLinearSrgb(clamp(v_uv + vec2( rad,  rad) * px, vec2(0.001), vec2(0.999))) * 0.25 +
      sampleSourceLinearSrgb(clamp(v_uv + vec2(-rad,  rad) * px, vec2(0.001), vec2(0.999))) * 0.25 +
      sampleSourceLinearSrgb(clamp(v_uv + vec2( rad, -rad) * px, vec2(0.001), vec2(0.999))) * 0.25 +
      sampleSourceLinearSrgb(clamp(v_uv + vec2(-rad, -rad) * px, vec2(0.001), vec2(0.999))) * 0.25;
    blur *= u_wbGains * u_exposureGain;
    float yCur = max(0.0, dot(lin, vec3(0.2126, 0.7152, 0.0722)));
    float yBlur = max(0.0, dot(blur, vec3(0.2126, 0.7152, 0.0722)));
    float midMask = 4.0 * clamp(yCur, 0.0, 1.0) * (1.0 - clamp(yCur, 0.0, 1.0));
    float detail = (yCur - yBlur) / max(yBlur + 0.06, 0.06);
    lin *= max(0.25, 1.0 + detail * u_clarity * (0.45 + 0.55 * midMask));
  }

  // Pre-Zone-mapping OKLab reference so Spatial DIR Coupler & Range Masks measure true scene tone/color
  vec3 centerPreToneLab = linearToOklab(max(lin, vec3(0.0)));

  // 1E. Multi-Layer Local Adjustment Masks: evaluate weights + apply scene-linear EV, WB, Dehaze & Clarity
  float lmWeights[8] = float[](0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  float localContrastDelta = 0.0;
  float localHighlightsDelta = 0.0;
  float localShadowsDelta = 0.0;
  float localSatFactor = 1.0;
  float localSharpenAcc = 0.0;
  float activePreviewMaskWeight = 0.0;

  if (u_lmCount > 0) {
    float outAspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 upUvForMask = mapOutUvToUprightUv(v_uv);
    float totalLocalEv = 0.0;
    vec3 totalLocalWb = vec3(1.0);
    float totalLocalDehaze = 0.0;
    float totalLocalClarity = 0.0;

    for (int m = 0; m < 8; m++) {
      if (m >= u_lmCount) break;
      float mw = evalLocalMaskWeight(m, v_uv, upUvForMask, centerPreToneLab, outAspect);
      lmWeights[m] = mw;
      if (m == u_lmPreviewIdx) {
        activePreviewMaskWeight = mw;
      }
      if (mw > 0.001) {
        vec4 adjA = u_lmAdjA[m];
        vec4 adjB = u_lmAdjB[m];
        vec3 adjC = u_lmAdjC[m];
        totalLocalEv += mw * adjA.x;
        totalLocalWb *= mix(vec3(1.0), adjA.yzw, mw);
        localContrastDelta += mw * adjB.x;
        localHighlightsDelta += mw * adjB.y;
        localShadowsDelta += mw * adjB.z;
        localSatFactor *= max(0.0, 1.0 + mw * adjB.w);
        totalLocalClarity += mw * adjC.x;
        totalLocalDehaze += mw * adjC.y;
        localSharpenAcc += mw * adjC.z;
      }
    }

    if (abs(totalLocalEv) > 0.001 || length(totalLocalWb - vec3(1.0)) > 0.001) {
      lin *= exp2(clamp(totalLocalEv, -4.0, 4.0)) * totalLocalWb;
    }

    if ((u_lmHasSpatialDetail & 1) != 0 && abs(totalLocalDehaze) > 0.002) {
      if (totalLocalDehaze > 0.0) {
        float dhAmt = clamp(totalLocalDehaze, 0.0, 1.0);
        float dcLocal = min(min(max(lin.r, 0.0), max(lin.g, 0.0)), max(lin.b, 0.0));
        float trLocal = clamp(1.0 - dhAmt * 0.74 * clamp(dcLocal / 0.88, 0.0, 0.92), 0.24, 1.0);
        vec3 clearLoc = (lin - vec3(0.88 * (1.0 - trLocal))) / trLocal;
        lin = max(vec3(0.0), mix(lin, clearLoc * (1.0 + dhAmt * 0.10), dhAmt));
      } else {
        float mistLoc = clamp(-totalLocalDehaze, 0.0, 0.55);
        lin = mix(lin, vec3(0.76), mistLoc * 0.36);
      }
    }

    if ((u_lmHasSpatialDetail & 2) != 0 && abs(totalLocalClarity) > 0.002) {
      vec2 pxLc = 1.0 / max(u_resolution, vec2(1.0));
      float radLc = max(1.5, min(u_resolution.x, u_resolution.y) * 0.0030);
      vec3 blurLc =
        sampleSourceLinearSrgb(v_uv + vec2( radLc,  radLc) * pxLc) * 0.25 +
        sampleSourceLinearSrgb(v_uv + vec2(-radLc,  radLc) * pxLc) * 0.25 +
        sampleSourceLinearSrgb(v_uv + vec2( radLc, -radLc) * pxLc) * 0.25 +
        sampleSourceLinearSrgb(v_uv + vec2(-radLc, -radLc) * pxLc) * 0.25;
      blurLc *= u_wbGains * u_exposureGain * exp2(clamp(totalLocalEv, -4.0, 4.0)) * totalLocalWb;
      float yCurLc = max(0.0, dot(lin, vec3(0.2126, 0.7152, 0.0722)));
      float yBlurLc = max(0.0, dot(blurLc, vec3(0.2126, 0.7152, 0.0722)));
      float detLc = (yCurLc - yBlurLc) / max(yBlurLc + 0.06, 0.06);
      lin *= max(0.25, 1.0 + detLc * clamp(totalLocalClarity, -0.8, 1.2) * 0.82);
    }
  }

  // Soft 16-bit highlight knee preserving >1.0 RAW super-white highlight detail (0..1 stays 100% untouched!)
  vec3 overOne = max(lin - vec3(1.0), vec3(0.0));
  vec3 softLin = mix(
    lin,
    vec3(1.0) + overOne / (1.0 + overOne * (0.65 + u_shoulder)),
    greaterThan(lin, vec3(1.0))
  );
  vec3 lab = linearToOklab(softLin);

  // 2. Perceptual Zone System Tone Mapping (calibrated studio authority)
  float L = clamp(lab.x, 0.0, 1.35);

  float shadowMask = pow(clamp(1.0 - L / 0.60, 0.0, 1.0), 1.55);
  L += (u_shadows + localShadowsDelta) * 0.36 * shadowMask * (0.22 + 0.78 * smoothstep(0.0, 0.05, L));
  float blackMask = pow(clamp(1.0 - L / 0.38, 0.0, 1.0), 1.95);
  L += u_blacks * 0.24 * blackMask;

  float hiMask = pow(clamp((L - 0.38) / 0.68, 0.0, 1.0), 1.40);
  L += (u_highlights + localHighlightsDelta) * 0.36 * hiMask;
  float whiteMask = pow(clamp((L - 0.62) / 0.44, 0.0, 1.0), 1.65);
  L += u_whites * 0.24 * whiteMask;

  L = clamp(L, 0.0, 1.0);

  float totalContrast = u_contrast + u_slope + stripContrastDelta + localContrastDelta;
  if (abs(totalContrast) > 0.001) {
    float sCurve = L - 0.50;
    float shaped = sign(sCurve) * pow(abs(sCurve) * 2.0, max(0.45, 1.0 - totalContrast * 0.52)) * 0.5;
    L = clamp(0.50 + shaped, 0.0, 1.0);
  }
  if (u_toe > 0.001) {
    float toeMask = (1.0 - L) * (1.0 - L);
    L = mix(L, L * L * (3.0 - 2.0 * L), u_toe * 0.42 * toeMask);
  }
  if (u_shoulder > 0.001 && L > 0.58) {
    float t = (L - 0.58) / 0.42;
    float rolled = 0.58 + 0.42 * (t / (1.0 + u_shoulder * 0.75 * t * (1.0 - t * 0.35))) * (1.0 + u_shoulder * 0.75 * 0.65);
    L = mix(L, clamp(rolled, 0.0, 1.0), u_shoulder * 0.65);
  }
  if (u_matteFade > 0.001) {
    L = u_matteFade * 0.18 + L * (1.0 - u_matteFade * 0.16);
  }

  // Keep full chromatic purity entering the 3D LUT (each calibrated LUT handles its own filmic shoulder roll-off)
  lab.x = L;
  if (u_lutStrength > 0.001 || abs(u_blacks) > 0.001 || u_toe > 0.001) {
    lab.yz *= smoothstep(0.0, 0.025, L);
  }

  // Save natural calibrated skin reference before 3D LUT & Custom Curves
  float skinConf = computeSkinConfidence(lab);
  vec3 preLutLab = lab;

  // 2B. Spatial Inter-Layer Chemical DIR Coupler Inhibition (Eberhard Mackie edge acutance + micro-chroma purity)
  if (u_dirCoupler > 0.005) {
    vec2 px = 1.0 / max(u_resolution, vec2(1.0));
    float dirRad = max(1.0, min(u_resolution.x, u_resolution.y) * 0.0020 * (0.45 + 0.55 * u_formatScale));
    vec3 nbLin =
      sampleSourceLinearSrgb(clamp(v_uv + vec2( dirRad,  0.42 * dirRad) * px, vec2(0.001), vec2(0.999))) * 0.25 +
      sampleSourceLinearSrgb(clamp(v_uv + vec2(-dirRad, -0.42 * dirRad) * px, vec2(0.001), vec2(0.999))) * 0.25 +
      sampleSourceLinearSrgb(clamp(v_uv + vec2(-0.42 * dirRad,  dirRad) * px, vec2(0.001), vec2(0.999))) * 0.25 +
      sampleSourceLinearSrgb(clamp(v_uv + vec2( 0.42 * dirRad, -dirRad) * px, vec2(0.001), vec2(0.999))) * 0.25;
    nbLin = u_calMatrix * (nbLin * u_wbGains * u_exposureGain);
    vec3 nbLab = linearToOklab(max(nbLin, vec3(0.0)));
    float midGate = 4.0 * clamp(lab.x, 0.03, 0.97) * (1.0 - clamp(lab.x, 0.03, 0.97));
    float dEdgeL = clamp(centerPreToneLab.x - nbLab.x, -0.22, 0.22);
    vec2 dEdgeAb = centerPreToneLab.yz - nbLab.yz;
    lab.x = clamp(lab.x + dEdgeL * u_dirCoupler * 0.46 * (0.35 + 0.65 * midGate), 0.0, 1.0);
    lab.yz += dEdgeAb * (u_dirCoupler * 0.40 * midGate) + lab.yz * min(0.28, length(dEdgeAb) * 2.4 * u_dirCoupler * midGate);
  }

  // 3. 4-Channel Monotone Spline Tone Curve + Wide-Gamut-Preserving Tetrahedral 3D LUT
  vec3 preCurveSigned = linearToSignedTransfer(oklabToLinear(lab));
  vec3 postCurveSigned = applyToneCurves(preCurveSigned);

  vec3 inCube = clamp(postCurveSigned, 0.0, 1.0);
  vec3 wideDelta = postCurveSigned - inCube; // Preserves Display P3 wide-gamut excursions!
  vec3 lutOut = sampleLutTetrahedral(inCube) + wideDelta * 0.86;
  vec3 postLutSigned = mix(postCurveSigned, lutOut, u_lutStrength);

  vec3 postLin = signedTransferToLinear(postLutSigned);

  // 4. Physical Optical Scatter: Red-Orange Film Halation + Ricoh HDF / Black Pro-Mist Highlight Bloom
  if (u_halationAmount > 0.002) {
    vec3 halo = texture(u_halationTex, v_uv).rgb;
    postLin += halo * u_halationAmount * 1.15;
  }
  if (u_bloomAmount > 0.002) {
    vec3 bloom = texture(u_bloomTex, v_uv).rgb;
    // Soft optical mist lifts veiled highlights & upper midtones without harsh clipping
    postLin = mix(postLin, postLin + bloom * 0.92, u_bloomAmount * 0.85);
  }

  // 4B. 2x Anamorphic Cinema Horizontal Flare Streak
  if (u_anamorphicAmount > 0.002) {
    vec3 streakAcc = vec3(0.0);
    float weightsA[5] = float[](0.26, 0.21, 0.15, 0.09, 0.04);
    for (int k = -4; k <= 4; k++) {
      float dx = float(k) * 0.026;
      vec3 sLin = sampleSourceLinearSrgb(vec2(v_uv.x + dx, v_uv.y)) * u_wbGains * u_exposureGain;
      float sLum = dot(max(sLin, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
      float bright = smoothstep(0.68, 1.35, sLum);
      int wk = abs(k);
      streakAcc += sLin * bright * weightsA[wk];
    }
    vec3 anaColor = u_anamorphicTint == 1 ? vec3(1.0, 0.64, 0.18) : vec3(0.16, 0.52, 1.0);
    postLin += streakAcc * anaColor * u_anamorphicAmount * 0.78;
  }

  // 4C. Organic Film Light Leak & 135 First-Frame Leader Burn (additive in linear photon space)
  if (u_leakAmount > 0.002) {
    float sd = u_leakSeed * 1.731;
    float waveY = sin(v_uv.y * 3.8 + sd * 2.1) * 0.12 + cos(v_uv.y * 7.3 - sd) * 0.05;
    float sideEdge = mod(floor(u_leakSeed), 2.0) < 0.5 ? v_uv.x : (1.0 - v_uv.x);
    float curtain1 = exp(-max(0.0, sideEdge + waveY) * 4.6) * (0.65 + 0.35 * sin(v_uv.y * 2.6 + sd));
    float cornerDist = length(vec2(1.0 - sideEdge, fract(sd * 0.37) > 0.5 ? v_uv.y : 1.0 - v_uv.y));
    float curtain2 = exp(-cornerDist * 3.4) * 0.72;

    vec3 warmSpec = vec3(1.0, 0.28, 0.045) * curtain1 + vec3(1.0, 0.58, 0.12) * curtain1 * curtain1 * 0.75;
    vec3 coolSpec = vec3(0.08, 0.46, 1.0) * curtain2 + vec3(0.24, 0.80, 0.95) * curtain2 * curtain2 * 0.5;
    vec3 leakPhoton = u_leakStyle == 1
      ? (coolSpec * 1.25 + warmSpec * 0.12)
      : u_leakStyle == 2
      ? (warmSpec * 0.85 + coolSpec * 0.85)
      : warmSpec * 1.18;
    postLin += leakPhoton * u_leakAmount * 1.35;
  }

  if (u_frameBurn > 0.002) {
    float tongue = 0.06 + u_frameBurn * 0.38
      + sin(v_uv.y * 5.2 + 0.8) * 0.045
      + sin(v_uv.y * 13.7 - 1.4) * 0.018
      + (valueNoise(v_uv * 9.5) - 0.5) * 0.045;
    float burnCore = 1.0 - smoothstep(tongue - 0.12, tongue + 0.02, v_uv.x);
    float burnFringe = smoothstep(tongue - 0.18, tongue - 0.03, v_uv.x) * (1.0 - smoothstep(tongue - 0.03, tongue + 0.08, v_uv.x));
    postLin = mix(postLin, vec3(1.18, 0.96, 0.74), clamp(burnCore * 0.96, 0.0, 1.0));
    postLin += vec3(1.0, 0.26, 0.04) * burnFringe * 1.35;
  }

  vec3 pLab = linearToOklab(postLin);

  // Portrait Skin-Tone Phase Protection (prevents cyan/green/yellow cast on faces from heavy LUTs)
  if (u_skinProtection > 0.005 && skinConf > 0.01) {
    float prot = skinConf * u_skinProtection * 0.72;
    pLab.yz = mix(pLab.yz, preLutLab.yz * 0.96, prot);
    pLab.x = mix(pLab.x, max(pLab.x, preLutLab.x), prot * 0.35);
  }

  float C = length(pLab.yz);
  float hueRad = atan(pLab.z, pLab.y);
  float hueDeg = mod(degrees(hueRad) + 360.0, 360.0);

  // 5. 8-Band OKLCH Color Mixer
  float bandCenters[8] = float[](26.0, 56.0, 96.0, 142.0, 196.0, 254.0, 298.0, 338.0);
  float bandWidths[8]  = float[](34.0, 30.0, 34.0, 44.0, 42.0, 44.0, 38.0, 36.0);

  float dHueRad = 0.0;
  float chromaMul = 1.0;
  float dLight = 0.0;
  float chromaGate = smoothstep(0.008, 0.042, C);

  for (int i = 0; i < 8; i++) {
    vec3 m = u_mixer[i];
    if (abs(m.x) + abs(m.y) + abs(m.z) > 0.0005) {
      float dist = angleDiffDeg(hueDeg, bandCenters[i]);
      if (dist < bandWidths[i]) {
        float w = 0.5 * (1.0 + cos(PI * dist / bandWidths[i])) * chromaGate;
        dHueRad += m.x * w;
        chromaMul += m.y * w;
        dLight += m.z * 0.16 * w * C * 4.5;
      }
    }
  }

  hueRad += dHueRad;
  C = max(0.0, C * max(0.0, chromaMul));
  pLab.x = clamp(pLab.x + dLight, 0.0, 1.0);

  // 6. Perceptual Vibrance + Global Saturation
  if (abs(u_vibrance) > 0.001) {
    float skinDist = angleDiffDeg(hueDeg, 52.0);
    float skinProtect = 1.0 - 0.48 * smoothstep(28.0, 0.0, skinDist);
    float lowChromaWeight = (1.0 - smoothstep(0.03, 0.22, C)) * skinProtect;
    C *= max(0.0, 1.0 + u_vibrance * (0.35 + 0.65 * lowChromaWeight));
  }
  if (abs(u_saturation) > 0.001) {
    C *= max(0.0, 1.0 + u_saturation);
  }
  if (abs(localSatFactor - 1.0) > 0.001) {
    C *= localSatFactor;
  }

  pLab.y = C * cos(hueRad);
  pLab.z = C * sin(hueRad);

  // 7. 3-Way Split Toning Wheels
  float pivotSplit = clamp(0.5 + u_gradeBalance * 0.35, 0.2, 0.8);
  float wSh = pow(clamp(1.0 - pLab.x / pivotSplit, 0.0, 1.0), 1.5);
  float wHi = pow(clamp((pLab.x - pivotSplit) / max(1.0 - pivotSplit, 0.1), 0.0, 1.0), 1.5);
  float wMid = max(0.0, 1.0 - wSh - wHi);
  float neutralGuard = smoothstep(0.0, 0.04, pLab.x) * smoothstep(1.0, 0.94, pLab.x);
  pLab.yz += (wSh * u_gradeShadows.xy + wMid * u_gradeMidtones.xy + wHi * u_gradeHighlights.xy) * neutralGuard;
  pLab.x = clamp(pLab.x + (wSh * u_gradeShadows.z + wMid * u_gradeMidtones.z + wHi * u_gradeHighlights.z) * 0.12, 0.0, 1.0);

  // 8. OKLCH Precision Selective Color × Spatial Intersection Mask
  float spatialFactor = computeSpatialMask(v_uv);
  if (u_selEnabled == 1 && u_selCount > 0) {
    float curC = length(pLab.yz);
    float curHue = mod(degrees(atan(pLab.z, pLab.y)) + 360.0, 360.0);

    float keepMask = 0.0;
    for (int t = 0; t < 6; t++) {
      if (t >= u_selCount) break;
      float d = angleDiffDeg(curHue, u_selTargets[t].x);
      float inner = u_selTargets[t].y;
      float outer = inner + max(2.0, u_selFeather);
      float m = 1.0 - smoothstep(inner, outer, d);
      keepMask = max(keepMask, m);
    }
    keepMask *= smoothstep(u_selMinChroma * 0.65, u_selMinChroma * 1.45 + 0.008, curC);
    keepMask *= spatialFactor;
    if (u_selExcludeSkin == 1) {
      keepMask *= (1.0 - skinConf * 0.92);
    }

    vec3 curSrgb = linearToSrgbTransfer(softGamutCompress(oklabToLinear(pLab)));
    float bwLuma = dot(curSrgb, u_bwWeights);
    float bwCentered = bwLuma - 0.5;
    float bwShaped = 0.5 + sign(bwCentered) * pow(abs(bwCentered) * 2.0, max(0.45, 1.0 - u_bwContrast * 0.55)) * 0.5;
    bwShaped = clamp(bwShaped, 0.0, 1.0);
    vec3 bwLab = linearToOklab(srgbToLinear(vec3(bwShaped)));
    bwLab.yz = u_bwTintAb * smoothstep(0.02, 0.18, bwLab.x) * (1.0 - 0.5 * smoothstep(0.82, 1.0, bwLab.x));

    vec3 keptLab = pLab;
    keptLab.yz *= max(0.0, 1.0 + u_selChromaBoost);
    keptLab.x = clamp(keptLab.x + u_selLightness * 0.15, 0.0, 1.0);

    pLab = mix(bwLab, keptLab, keepMask);
  }

  // 8B. Optical Luminance Unsharp Mask with Edge Masking & Halo Suppression (global + local sharpen)
  float effectiveSharpen = u_sharpenAmount + localSharpenAcc;
  if (effectiveSharpen > 0.002) {
    vec2 pxSh = (1.0 / max(u_resolution, vec2(1.0))) * max(0.4, u_sharpenRadius);
    vec3 wbExpSh = u_wbGains * u_exposureGain;
    float lC = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv) * wbExpSh)).x;
    float lN = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2(0.0, -pxSh.y)) * wbExpSh)).x;
    float lS = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2(0.0,  pxSh.y)) * wbExpSh)).x;
    float lE = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2( pxSh.x, 0.0)) * wbExpSh)).x;
    float lW = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2(-pxSh.x, 0.0)) * wbExpSh)).x;
    vec2 dSh = pxSh * 0.7071;
    float lNE = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2( dSh.x, -dSh.y)) * wbExpSh)).x;
    float lNW = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2(-dSh.x, -dSh.y)) * wbExpSh)).x;
    float lSE = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2( dSh.x,  dSh.y)) * wbExpSh)).x;
    float lSW = linearToOklab(max(vec3(0.0), sampleSourceLinearSrgb(v_uv + vec2(-dSh.x,  dSh.y)) * wbExpSh)).x;

    float lBlur = (lN + lS + lE + lW) * 0.15 + (lNE + lNW + lSE + lSW) * 0.10;
    float hp = lC - lBlur;
    float maskThresh = u_sharpenAmount > 0.002 ? (u_sharpenMasking * 0.032) : 0.006;
    float edgeGate = maskThresh <= 0.0005
      ? 1.0
      : smoothstep(maskThresh * 0.50, maskThresh * 1.85 + 0.004, abs(hp));
    // Asymmetric Mackie-style halo rolloff: crisp dark micro-contrast without white bright-edge ringing
    float shapedHp = hp >= 0.0
      ? (hp / (1.0 + hp * 8.5))
      : max(-0.14, hp / (1.0 - hp * 4.5));
    float toneGuard = smoothstep(0.01, 0.06, pLab.x) * (1.0 - 0.55 * smoothstep(0.86, 0.99, pLab.x));
    pLab.x = clamp(pLab.x + shapedHp * effectiveSharpen * 1.55 * edgeGate * toneGuard, 0.0, 1.0);
  }

  vec3 finalLinSrgb = oklabToLinear(pLab);

  // 9. Optical Lens Illumination Falloff (cos^4) + Noctilux Cat's-Eye Mechanical Barrel Clipping
  if (abs(u_vignetteAmount) > 0.002) {
    vec2 centered = (v_uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
    float r = length(centered) / 0.75;
    float falloff = smoothstep(u_vignetteMidpoint * 0.85, u_vignetteMidpoint * 0.85 + 0.72, r);
    float vFactor = 1.0 + u_vignetteAmount * falloff * falloff;
    finalLinSrgb *= max(0.06, vFactor);
  }

  if (u_catsEyeAmount > 0.002) {
    vec2 catP = (v_uv - 0.5) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
    float cr = length(catP);
    // Exact normalized overlap area of two unit entrance/exit pupils shifted off-axis by d
    float dPupil = clamp(cr * 1.16 * u_catsEyeAmount, 0.0, 1.92);
    float halfD = dPupil * 0.5;
    float overlap = (2.0 / PI) * (acos(clamp(halfD, 0.0, 1.0)) - halfD * sqrt(max(0.0, 1.0 - halfD * halfD)));
    finalLinSrgb *= mix(1.0, max(0.08, overlap), smoothstep(0.18, 0.85, cr));
  }

  // 10. Target Gamut Mapping (sRGB vs Wide-Gamut Display P3)
  vec3 targetLin = u_outputGamut == 1 ? (SRGB_TO_P3 * finalLinSrgb) : finalLinSrgb;
  vec3 finalEncoded = linearToSrgbTransfer(softGamutCompress(targetLin));

  // 11. Physical Emulsion Grain: Silver-Halide Monochrome vs 3-Layer CMY Dye-Cloud (format-gate scaled!)
  if (u_grainAmount > 0.002) {
    float grainCell = mix(1.0, 3.2, u_grainSize) * (0.42 + 0.58 * u_formatScale);
    vec2 grainCoord = (v_uv * u_resolution) / max(0.35, grainCell);
    float lumaEnc = dot(finalEncoded, vec3(0.299, 0.587, 0.114));
    float densityEnvelope = pow(4.0 * clamp(lumaEnc, 0.02, 0.98) * (1.0 - clamp(lumaEnc, 0.02, 0.98)), 0.55);
    float amp = u_grainAmount * 0.24 * (0.28 + 0.72 * densityEnvelope);

    float monoG = filmEmulsionGrain(grainCoord, u_grainRoughness, vec2(0.0));
    if (u_grainMode == 1 && u_grainColorAmount > 0.01) {
      // Independent Cyan (R), Magenta (G), Yellow (B) dye-cloud layers with optical depth dispersion
      float gC = filmEmulsionGrain(grainCoord * 0.92, u_grainRoughness * 0.85, vec2(37.2, 91.4));
      float gM = filmEmulsionGrain(grainCoord * 1.00, u_grainRoughness, vec2(113.7, 29.8));
      float gY = filmEmulsionGrain(grainCoord * 1.08, u_grainRoughness * 1.05, vec2(64.1, 157.3));
      vec3 dyeGrain = vec3(gC, gM, gY);
      vec3 blendedGrain = mix(vec3(monoG), mix(vec3(monoG), dyeGrain, 0.62), u_grainColorAmount);
      finalEncoded = clamp(finalEncoded + blendedGrain * amp, 0.0, 1.0);
    } else {
      finalEncoded = clamp(finalEncoded + vec3(monoG * amp), 0.0, 1.0);
    }
  }

  // 11B. Archival Silver-Gelatin Micro-Dust & Subtle Transport Hairline
  if (u_dustAmount > 0.002) {
    vec2 dCoord = v_uv * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0) * 420.0 + vec2(u_leakSeed * 31.7, u_leakSeed * 19.3);
    float speck = valueNoise(dCoord) * valueNoise(dCoord * 2.37 + 11.4);
    float dustHit = smoothstep(0.68 - u_dustAmount * 0.08, 0.76 - u_dustAmount * 0.06, speck);
    float lineSeed = hash12(vec2(floor(v_uv.x * 340.0), u_leakSeed));
    float hairline = lineSeed > (0.994 - u_dustAmount * 0.006)
      ? (0.35 + 0.65 * valueNoise(vec2(v_uv.y * 18.0, lineSeed * 90.0))) * 0.22 * u_dustAmount
      : 0.0;
    finalEncoded = clamp(finalEncoded + vec3(dustHit * u_dustAmount * 0.52 + hairline), 0.0, 1.0);
  }

  // Optional amber/ruby mask visualization for Selective Color OR Active Local Mask Layer
  if (u_showMaskOverlay == 1 && u_spatialMode != 0) {
    vec3 rubyOverlay = mix(vec3(finalEncoded.r * 0.45, finalEncoded.g * 0.25, finalEncoded.b * 0.25), finalEncoded, spatialFactor);
    float edge = smoothstep(0.45, 0.50, spatialFactor) * (1.0 - smoothstep(0.50, 0.55, spatialFactor));
    finalEncoded = clamp(rubyOverlay + vec3(0.95, 0.65, 0.22) * edge * 0.8, 0.0, 1.0);
  }
  if (u_lmPreviewIdx >= 0 && u_lmPreviewIdx < u_lmCount) {
    vec3 maskTint = vec3(0.94, 0.34, 0.24);
    finalEncoded = mix(finalEncoded * 0.62, mix(finalEncoded, maskTint, 0.56), activePreviewMaskWeight);
  }

  // Ansel Adams 11-Zone False Color Photometric Exposure Overlay
  if (u_falseColor == 1) {
    float yZone = dot(finalEncoded, vec3(0.2126, 0.7152, 0.0722));
    vec3 zCol = mapAnselAdamsFalseColor(yZone);
    finalEncoded = mix(vec3(yZone), zCol, 0.84);
  }

  outColor = vec4(finalEncoded, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('无法分配 WebGL2 着色器对象');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`GLSL 编译错误: ${log}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('无法创建 WebGL2 Program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`WebGL2 Program 链接失败: ${log}`);
  }
  return prog;
}

interface FboPair {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
}

export class ChromaWebGLEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private supportsFloatFbo: boolean;
  private quadVao: WebGLVertexArrayObject;
  private quadVbo: WebGLBuffer;
  private diffusionProg: WebGLProgram;
  private masterProg: WebGLProgram;

  private imageTex: WebGLTexture | null = null;
  private origImageTex: WebGLTexture | null = null;
  private inputIsLinearP3 = false;
  private imageWidth = 1;
  private imageHeight = 1;

  private lutTex: WebGLTexture | null = null;
  private currentLutId = '';
  private currentLutSize = 33;

  private curveTex: WebGLTexture;
  private spatialMaskTex: WebGLTexture;
  private dodgeBurnTex: WebGLTexture;
  private localBrushArrayTex: WebGLTexture;
  private localBrushScratchCanvas: HTMLCanvasElement | null = null;
  private uploadedLocalBrushKey = '';

  private fboScratch: FboPair | null = null;
  private fboHalation: FboPair | null = null;
  private fboBloom: FboPair | null = null;
  private fboW = 0;
  private fboH = 0;

  private histCanvas: HTMLCanvasElement | null = null;
  private histCtx: CanvasRenderingContext2D | null = null;
  private masterUniforms = new Map<string, WebGLUniformLocation | null>();
  private diffusionUniforms = new Map<string, WebGLUniformLocation | null>();
  private lmMetaBuf = new Int32Array(MAX_LOCAL_MASK_LAYERS * 4);
  private lmShapeABuf = new Float32Array(MAX_LOCAL_MASK_LAYERS * 4);
  private lmShapeBBuf = new Float32Array(MAX_LOCAL_MASK_LAYERS * 4);
  private lmAdjABuf = new Float32Array(MAX_LOCAL_MASK_LAYERS * 4);
  private lmAdjBBuf = new Float32Array(MAX_LOCAL_MASK_LAYERS * 4);
  private lmAdjCBuf = new Float32Array(MAX_LOCAL_MASK_LAYERS * 3);
  private mixerFlatBuf = new Float32Array(24);
  private selTargetFlatBuf = new Float32Array(12);
  private lutRgba33Buf = new Float32Array(33 * 33 * 33 * 4);
  private isDisposed = false;

  private getMasterLoc(name: string): WebGLUniformLocation | null {
    let loc = this.masterUniforms.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(this.masterProg, name);
      this.masterUniforms.set(name, loc);
    }
    return loc;
  }

  private getDiffusionLoc(name: string): WebGLUniformLocation | null {
    let loc = this.diffusionUniforms.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(this.diffusionProg, name);
      this.diffusionUniforms.set(name, loc);
    }
    return loc;
  }

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      throw new Error('当前浏览器未开启 WebGL2 硬件加速支持。');
    }
    this.gl = gl;
    this.supportsFloatFbo = Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );

    this.diffusionProg = createProgram(gl, VERTEX_SHADER, DIFFUSION_SHADER);
    this.masterProg = createProgram(gl, VERTEX_SHADER, MASTER_GRADE_SHADER);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('无法初始化 WebGL2 顶点缓冲');
    this.quadVao = vao;
    this.quadVbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // Initialize 256x1 RGBA16F Tone Curve 1D LUT texture
    this.curveTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Initialize default white Spatial Mask texture (1x1 = 1.0)
    this.spatialMaskTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.spatialMaskTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

    // Initialize default neutral 128/255 Dodge & Burn texture (128 = 0.0 EV)
    this.dodgeBurnTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.dodgeBurnTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));

    // Initialize 512x512x8 TEXTURE_2D_ARRAY for multi-layer local brush & range-refinement masks
    this.localBrushArrayTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.localBrushArrayTex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      gl.RGBA8,
      LOCAL_BRUSH_ARRAY_SIZE,
      LOCAL_BRUSH_ARRAY_SIZE,
      MAX_LOCAL_MASK_LAYERS,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );

    const identity2 = new Float32Array([
      0, 0, 0, 1, 0, 0,
      0, 1, 0, 1, 1, 0,
      0, 0, 1, 1, 0, 1,
      0, 1, 1, 1, 1, 1,
    ]);
    this.uploadLut3D('__identity__', 2, identity2);
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public getMaxTextureSize(): number {
    return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
  }

  public setImage(
    img: TexImageSource,
    width: number,
    height: number,
    unhealedOrigImg?: TexImageSource | null
  ): void {
    const gl = this.gl;
    if (this.imageTex) gl.deleteTexture(this.imageTex);
    if (this.origImageTex) {
      gl.deleteTexture(this.origImageTex);
      this.origImageTex = null;
    }

    const tex = gl.createTexture();
    if (!tex) throw new Error('无法分配图像纹理');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);

    if (unhealedOrigImg) {
      const oTex = gl.createTexture();
      if (oTex) {
        gl.bindTexture(gl.TEXTURE_2D, oTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, unhealedOrigImg);
        this.origImageTex = oTex;
      }
    }

    this.imageTex = tex;
    this.inputIsLinearP3 = false;
    this.imageWidth = width;
    this.imageHeight = height;
    this.ensureDiffusionBuffers(Math.max(64, Math.round(width / 3)), Math.max(64, Math.round(height / 3)));
  }

  /**
   * True 16-bit Half-Float Linear Display-P3 wide-gamut GPU upload (zero banding, preserves >1.0 RAW highlights).
   */
  public setImageFloat16P3(
    rgbaHalfFloat: Uint16Array,
    width: number,
    height: number,
    unhealedOrigHalfFloat?: Uint16Array | null
  ): void {
    const gl = this.gl;
    if (this.imageTex) gl.deleteTexture(this.imageTex);
    if (this.origImageTex) {
      gl.deleteTexture(this.origImageTex);
      this.origImageTex = null;
    }

    const tex = gl.createTexture();
    if (!tex) throw new Error('无法分配 16-bit 浮点图像纹理');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, rgbaHalfFloat);

    if (unhealedOrigHalfFloat) {
      const oTex = gl.createTexture();
      if (oTex) {
        gl.bindTexture(gl.TEXTURE_2D, oTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA16F,
          width,
          height,
          0,
          gl.RGBA,
          gl.HALF_FLOAT,
          unhealedOrigHalfFloat
        );
        this.origImageTex = oTex;
      }
    }

    this.imageTex = tex;
    this.inputIsLinearP3 = true;
    this.imageWidth = width;
    this.imageHeight = height;
    this.ensureDiffusionBuffers(Math.max(64, Math.round(width / 3)), Math.max(64, Math.round(height / 3)));
  }

  public uploadSpatialMask(maskCanvas?: HTMLCanvasElement): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.spatialMaskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    if (maskCanvas && maskCanvas.width > 1 && maskCanvas.height > 1) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, maskCanvas);
    } else {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255])
      );
    }
  }

  public uploadDodgeBurnMask(dbCanvas?: HTMLCanvasElement): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.dodgeBurnTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    if (dbCanvas && dbCanvas.width > 1 && dbCanvas.height > 1) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, dbCanvas);
    } else {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([128, 128, 128, 255])
      );
    }
  }

  public uploadLocalBrushMasks(
    layers: LocalMaskLayer[] | undefined,
    canvasMap: Record<string, HTMLCanvasElement> | undefined,
    versionKey: string
  ): void {
    if (this.uploadedLocalBrushKey === versionKey) return;
    this.uploadedLocalBrushKey = versionKey;
    if (!layers || layers.length === 0 || !canvasMap) return;

    const gl = this.gl;
    if (!this.localBrushScratchCanvas) {
      const c = document.createElement('canvas');
      c.width = LOCAL_BRUSH_ARRAY_SIZE;
      c.height = LOCAL_BRUSH_ARRAY_SIZE;
      this.localBrushScratchCanvas = c;
    }
    const scratch = this.localBrushScratchCanvas;
    const sCtx = scratch.getContext('2d')!;

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.localBrushArrayTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

    const limit = Math.min(MAX_LOCAL_MASK_LAYERS, layers.length);
    for (let slot = 0; slot < limit; slot++) {
      const layer = layers[slot];
      const cv = canvasMap[layer.id];
      if (!cv || cv.width <= 1 || cv.height <= 1) continue;
      sCtx.clearRect(0, 0, LOCAL_BRUSH_ARRAY_SIZE, LOCAL_BRUSH_ARRAY_SIZE);
      sCtx.drawImage(cv, 0, 0, LOCAL_BRUSH_ARRAY_SIZE, LOCAL_BRUSH_ARRAY_SIZE);
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        slot,
        LOCAL_BRUSH_ARRAY_SIZE,
        LOCAL_BRUSH_ARRAY_SIZE,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        scratch
      );
    }
  }

  public uploadLut3D(lutId: string, size: number, rgbFloatData: Float32Array): void {
    if (this.currentLutId === lutId && this.lutTex) return;
    const gl = this.gl;
    if (this.lutTex) gl.deleteTexture(this.lutTex);

    const tex = gl.createTexture();
    if (!tex) throw new Error('无法创建 3D LUT 纹理');
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    const count = size * size * size;
    const rgba = count === 35937 ? this.lutRgba33Buf : new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      rgba[i * 4 + 0] = rgbFloatData[i * 3 + 0];
      rgba[i * 4 + 1] = rgbFloatData[i * 3 + 1];
      rgba[i * 4 + 2] = rgbFloatData[i * 3 + 2];
      rgba[i * 4 + 3] = 1.0;
    }
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA32F, size, size, size, 0, gl.RGBA, gl.FLOAT, rgba);

    this.lutTex = tex;
    this.currentLutId = lutId;
    this.currentLutSize = size;
  }

  private ensureDiffusionBuffers(w: number, h: number): void {
    if (this.fboW === w && this.fboH === h && this.fboScratch && this.fboHalation && this.fboBloom) return;
    const gl = this.gl;
    for (const pair of [this.fboScratch, this.fboHalation, this.fboBloom]) {
      if (pair) {
        gl.deleteFramebuffer(pair.fbo);
        gl.deleteTexture(pair.tex);
      }
    }

    const makePassTarget = (): FboPair => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (this.supportsFloatFbo) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }

      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { fbo, tex };
    };

    this.fboScratch = makePassTarget();
    this.fboHalation = makePassTarget();
    this.fboBloom = makePassTarget();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.fboW = w;
    this.fboH = h;
  }

  private runDiffusionPass(
    dest: FboPair,
    threshold: number,
    radius: number,
    tint: [number, number, number],
    geomUniforms: {
      cropRect: [number, number, number, number];
      uprightAspect: number;
      straightenRad: number;
      straightenZoom: number;
      rotate90: number;
      flipH: number;
      flipV: number;
    }
  ): void {
    if (!this.fboScratch || !this.imageTex) return;
    const gl = this.gl;
    const prog = this.diffusionProg;
    const dLoc = (name: string) => this.getDiffusionLoc(name);
    gl.useProgram(prog);
    gl.viewport(0, 0, this.fboW, this.fboH);
    gl.uniform1f(dLoc('u_flipY'), 0.0);
    gl.uniform2f(dLoc('u_texelSize'), 1 / this.fboW, 1 / this.fboH);
    gl.uniform1f(dLoc('u_threshold'), threshold);
    gl.uniform1f(dLoc('u_radius'), radius);
    gl.uniform3f(dLoc('u_tintWeights'), tint[0], tint[1], tint[2]);
    gl.uniform4f(
      dLoc('u_cropRect'),
      geomUniforms.cropRect[0],
      geomUniforms.cropRect[1],
      geomUniforms.cropRect[2],
      geomUniforms.cropRect[3]
    );
    gl.uniform1f(dLoc('u_uprightAspect'), geomUniforms.uprightAspect);
    gl.uniform1f(dLoc('u_straightenRad'), geomUniforms.straightenRad);
    gl.uniform1f(dLoc('u_straightenZoom'), geomUniforms.straightenZoom);
    gl.uniform1i(dLoc('u_rotate90'), geomUniforms.rotate90);
    gl.uniform1i(dLoc('u_flipH'), geomUniforms.flipH);
    gl.uniform1i(dLoc('u_flipV'), geomUniforms.flipV);

    // Pass H: source image -> fboScratch
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboScratch.fbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.uniform1i(dLoc('u_tex'), 0);
    gl.uniform1i(dLoc('u_inputIsLinearP3'), this.inputIsLinearP3 ? 1 : 0);
    gl.uniform1i(dLoc('u_passDir'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass V: fboScratch -> dest
    gl.bindFramebuffer(gl.FRAMEBUFFER, dest.fbo);
    gl.bindTexture(gl.TEXTURE_2D, this.fboScratch.tex);
    gl.uniform1i(dLoc('u_inputIsLinearP3'), 0);
    gl.uniform1i(dLoc('u_passDir'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public render(
    recipe: DevelopRecipe,
    targetWidth?: number,
    targetHeight?: number,
    splitPos = -1,
    showMaskOverlay = false,
    splitAxis: 'horizontal' | 'vertical' = 'horizontal',
    extraOpts?: RenderPassOptions
  ): void {
    if (!this.imageTex || !this.lutTex) return;
    const gl = this.gl;
    const bypassCrop = Boolean(extraOpts?.bypassCrop);
    const geom = recipe.geometry ?? createDefaultGeometryConfig();
    const cropDims = getCroppedOutputDimensions(this.imageWidth, this.imageHeight, geom, bypassCrop);
    const outW = targetWidth ?? cropDims.width;
    const outH = targetHeight ?? cropDims.height;

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
    }

    this.ensureDiffusionBuffers(
      Math.max(64, Math.round(outW / 3)),
      Math.max(64, Math.round(outH / 3))
    );

    const effCropRect: [number, number, number, number] = bypassCrop
      ? [0, 0, 1, 1]
      : [geom.cropX, geom.cropY, geom.cropW, geom.cropH];
    const straightenRad = (geom.straighten * Math.PI) / 180;
    const straightenZoom = computeStraightenInscribedZoom(geom.straighten, cropDims.uprightAspect);
    const geomUniforms = {
      cropRect: effCropRect,
      uprightAspect: cropDims.uprightAspect,
      straightenRad,
      straightenZoom,
      rotate90: geom.rotate90,
      flipH: geom.flipH ? 1 : 0,
      flipV: geom.flipV ? 1 : 0,
    };

    // Set wide-gamut Display P3 drawing buffer if browser & monitor support it
    const glAny = gl as unknown as { drawingBufferColorSpace?: string };
    if ('drawingBufferColorSpace' in glAny) {
      try {
        glAny.drawingBufferColorSpace = recipe.outputGamut === 'display-p3' ? 'display-p3' : 'srgb';
      } catch {
        // Fallback silently on browsers without drawingBufferColorSpace
      }
    }

    // Upload 4-channel 256-sample spline curve LUT (RGBA16F is universally linear-filterable in WebGL2)
    const curveData = buildCurvesTexture256(recipe.curves);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 1, 0, gl.RGBA, gl.FLOAT, curveData);

    gl.bindVertexArray(this.quadVao);

    const spec = recipe.spectral;
    const formatScale = spec?.enabled ? (FILM_FORMAT_SCALE_MAP[spec.filmFormat] ?? 1.0) : 1.0;
    const dirCoupler = spec?.enabled ? (spec.dirCoupler ?? 0) / 100 : 0.0;

    // Pass 1A: Physical Film Halation (Red-Orange anti-halation scatter, format-gate scaled)
    if (recipe.halationAmount > 0.2 && this.fboHalation) {
      this.runDiffusionPass(
        this.fboHalation,
        recipe.halationThreshold / 100,
        (0.8 + (recipe.halationRadius / 100) * 4.5) * (0.42 + 0.58 * formatScale),
        [1.0, 0.31, 0.075],
        geomUniforms
      );
    }

    // Pass 1B: Ricoh HDF / Tiffen Black Pro-Mist Highlight Bloom
    if (recipe.bloomAmount > 0.2 && this.fboBloom) {
      this.runDiffusionPass(
        this.fboBloom,
        recipe.bloomThreshold / 100,
        1.2 + (recipe.bloomRadius / 100) * 5.8,
        [1.0, 0.97, 0.93],
        geomUniforms
      );
    }

    // Pass 2: Master Wide-Gamut Color & Emulsion Grading Pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outW, outH);
    gl.useProgram(this.masterProg);

    const loc = (name: string) => this.getMasterLoc(name);

    gl.uniform1f(loc('u_flipY'), 1.0);
    gl.uniform2f(loc('u_resolution'), outW, outH);
    gl.uniform4f(
      loc('u_cropRect'),
      geomUniforms.cropRect[0],
      geomUniforms.cropRect[1],
      geomUniforms.cropRect[2],
      geomUniforms.cropRect[3]
    );
    gl.uniform1f(loc('u_uprightAspect'), geomUniforms.uprightAspect);
    gl.uniform1f(loc('u_straightenRad'), geomUniforms.straightenRad);
    gl.uniform1f(loc('u_straightenZoom'), geomUniforms.straightenZoom);
    gl.uniform1i(loc('u_rotate90'), geomUniforms.rotate90);
    gl.uniform1i(loc('u_flipH'), geomUniforms.flipH);
    gl.uniform1i(loc('u_flipV'), geomUniforms.flipV);
    gl.uniform1f(loc('u_splitPos'), splitPos);
    gl.uniform1i(loc('u_splitAxis'), splitAxis === 'vertical' ? 1 : 0);
    gl.uniform1i(loc('u_inputIsLinearP3'), this.inputIsLinearP3 ? 1 : 0);
    gl.uniform1i(loc('u_outputGamut'), recipe.outputGamut === 'display-p3' ? 1 : 0);
    gl.uniform1i(loc('u_showMaskOverlay'), showMaskOverlay ? 1 : 0);
    gl.uniform1i(loc('u_falseColor'), extraOpts?.falseColor ? 1 : 0);

    const tsMode = extraOpts?.testStripMode ?? 'off';
    const tsModeInt =
      tsMode === 'exposure'
        ? 1
        : tsMode === 'ymc-yellow'
        ? 2
        : tsMode === 'ymc-magenta'
        ? 3
        : tsMode === 'contrast'
        ? 4
        : 0;
    gl.uniform1i(loc('u_testStripMode'), tsModeInt);
    gl.uniform1f(loc('u_testStripStep'), extraOpts?.testStripStep ?? 0.4);
    gl.uniform1i(loc('u_testStripDiag'), extraOpts?.testStripDiagonal !== false ? 1 : 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.uniform1i(loc('u_image'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboHalation?.tex ?? this.imageTex);
    gl.uniform1i(loc('u_halationTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    gl.uniform1i(loc('u_lut3d'), 2);
    gl.uniform1f(loc('u_lutSize'), this.currentLutSize);
    const hasActiveLut =
      Boolean(recipe.spectral?.enabled) || Boolean(recipe.profileId && recipe.profileId !== 'none');
    gl.uniform1f(loc('u_lutStrength'), hasActiveLut ? recipe.profileStrength / 100 : 0.0);
    gl.uniform1i(loc('u_curvesIdentity'), isCurvesIdentity(recipe.curves) ? 1 : 0);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.fboBloom?.tex ?? this.imageTex);
    gl.uniform1i(loc('u_bloomTex'), 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    gl.uniform1i(loc('u_curveTex'), 4);

    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.spatialMaskTex);
    gl.uniform1i(loc('u_spatialMask'), 5);

    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.dodgeBurnTex);
    gl.uniform1i(loc('u_dodgeBurnTex'), 6);

    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.localBrushArrayTex);
    gl.uniform1i(loc('u_localBrushArray'), 7);

    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.origImageTex ?? this.imageTex);
    gl.uniform1i(loc('u_origImage'), 8);

    // Multi-Layer Local Adjustment Masks (pack enabled layers into 0..7 pre-allocated uniform buffers)
    const rawMasks = recipe.localMasks ?? [];
    const metaFlat = this.lmMetaBuf;
    const shapeAFlat = this.lmShapeABuf;
    const shapeBFlat = this.lmShapeBBuf;
    const adjAFlat = this.lmAdjABuf;
    const adjBFlat = this.lmAdjBBuf;
    const adjCFlat = this.lmAdjCBuf;
    if (rawMasks.length > 0) {
      metaFlat.fill(0);
      shapeAFlat.fill(0);
      shapeBFlat.fill(0);
      adjAFlat.fill(0);
      adjBFlat.fill(0);
      adjCFlat.fill(0);
    }

    let activeCount = 0;
    let previewSlot = -1;
    let spatialDetailFlags = 0;
    const previewTargetId = extraOpts?.localMaskPreviewId || '';

    for (let slot = 0; slot < Math.min(MAX_LOCAL_MASK_LAYERS, rawMasks.length); slot++) {
      const m = rawMasks[slot];
      if (!m.enabled || m.opacity <= 0.1) continue;
      const idx = activeCount++;
      if (previewTargetId && m.id === previewTargetId) {
        previewSlot = idx;
      }

      const typeInt =
        m.type === 'linear'
          ? 0
          : m.type === 'radial'
          ? 1
          : m.type === 'brush'
          ? 2
          : m.type === 'luma-range'
          ? 3
          : 4;
      metaFlat[idx * 4 + 0] = typeInt;
      metaFlat[idx * 4 + 1] = m.invert ? 1 : 0;
      metaFlat[idx * 4 + 2] = slot;
      metaFlat[idx * 4 + 3] = m.hasBrushData ? 1 : 0;

      if (m.type === 'linear') {
        shapeAFlat[idx * 4 + 0] = m.linearStart[0];
        shapeAFlat[idx * 4 + 1] = m.linearStart[1];
        shapeAFlat[idx * 4 + 2] = m.linearEnd[0];
        shapeAFlat[idx * 4 + 3] = m.linearEnd[1];
      } else if (m.type === 'radial') {
        shapeAFlat[idx * 4 + 0] = m.radialCenter[0];
        shapeAFlat[idx * 4 + 1] = m.radialCenter[1];
        shapeAFlat[idx * 4 + 2] = m.radialRx;
        shapeAFlat[idx * 4 + 3] = m.radialRy;
      } else if (m.type === 'luma-range') {
        shapeAFlat[idx * 4 + 0] = Math.min(m.lumaMin, m.lumaMax);
        shapeAFlat[idx * 4 + 1] = Math.max(m.lumaMin, m.lumaMax);
        shapeAFlat[idx * 4 + 2] = m.lumaFeather;
      } else if (m.type === 'color-range') {
        shapeAFlat[idx * 4 + 0] = m.colorHue;
        shapeAFlat[idx * 4 + 1] = m.colorRange;
        shapeAFlat[idx * 4 + 2] = m.colorFeather;
        shapeAFlat[idx * 4 + 3] = m.colorMinChroma;
      }

      shapeBFlat[idx * 4 + 0] = ((m.radialAngle ?? 0) * Math.PI) / 180;
      shapeBFlat[idx * 4 + 1] = (m.radialFeather ?? 58) / 100;
      shapeBFlat[idx * 4 + 2] = (m.opacity ?? 100) / 100;

      const adj = m.adjustments;
      const lWb = buildBradfordWhiteBalanceGains(adj.temperature, adj.tint);
      adjAFlat[idx * 4 + 0] = adj.exposure;
      adjAFlat[idx * 4 + 1] = lWb[0];
      adjAFlat[idx * 4 + 2] = lWb[1];
      adjAFlat[idx * 4 + 3] = lWb[2];

      adjBFlat[idx * 4 + 0] = adj.contrast / 100;
      adjBFlat[idx * 4 + 1] = adj.highlights / 100;
      adjBFlat[idx * 4 + 2] = adj.shadows / 100;
      adjBFlat[idx * 4 + 3] = adj.saturation / 100;

      adjCFlat[idx * 3 + 0] = adj.clarity / 100;
      adjCFlat[idx * 3 + 1] = adj.dehaze / 100;
      adjCFlat[idx * 3 + 2] = adj.sharpen / 100;

      if (Math.abs(adj.dehaze) > 0.2) spatialDetailFlags |= 1;
      if (Math.abs(adj.clarity) > 0.2) spatialDetailFlags |= 2;
      if (adj.sharpen > 0.2) spatialDetailFlags |= 4;
    }

    gl.uniform1i(loc('u_lmCount'), activeCount);
    gl.uniform1i(loc('u_lmPreviewIdx'), previewSlot);
    gl.uniform1i(loc('u_lmHasSpatialDetail'), spatialDetailFlags);
    if (activeCount > 0) {
      gl.uniform4iv(loc('u_lmMeta[0]'), metaFlat);
      gl.uniform4fv(loc('u_lmShapeA[0]'), shapeAFlat);
      gl.uniform4fv(loc('u_lmShapeB[0]'), shapeBFlat);
      gl.uniform4fv(loc('u_lmAdjA[0]'), adjAFlat);
      gl.uniform4fv(loc('u_lmAdjB[0]'), adjBFlat);
      gl.uniform3fv(loc('u_lmAdjC[0]'), adjCFlat);
    }

    // 16-Bit Scene-Linear Darkroom Dodging & Burning
    const db = recipe.dodgeBurn;
    gl.uniform1i(loc('u_dbEnabled'), db?.enabled ? 1 : 0);
    gl.uniform1i(loc('u_gndEnabled'), db?.gndEnabled ? 1 : 0);
    gl.uniform1f(loc('u_gndStops'), db?.gndStops ?? -1.0);
    gl.uniform1f(loc('u_gndPos'), (db?.gndPosition ?? 42) / 100);
    gl.uniform1f(loc('u_gndSoft'), (db?.gndSoftness ?? 45) / 100);
    gl.uniform1f(loc('u_gndAngle'), ((db?.gndAngle ?? 0) * Math.PI) / 180);
    gl.uniform1f(loc('u_gndWarmth'), (db?.gndWarmth ?? 0) / 100);

    gl.uniform1i(loc('u_radDbEnabled'), db?.radialEnabled ? 1 : 0);
    gl.uniform1f(loc('u_radDbStops'), db?.radialStops ?? 0.65);
    gl.uniform2f(loc('u_radDbCenter'), db?.radialCenter?.[0] ?? 0.5, db?.radialCenter?.[1] ?? 0.45);
    gl.uniform1f(loc('u_radDbInner'), (db?.radialInner ?? 20) / 100);
    gl.uniform1f(loc('u_radDbOuter'), (db?.radialOuter ?? 62) / 100);
    gl.uniform1i(loc('u_radDbInvert'), db?.radialInvert ? 1 : 0);
    gl.uniform1i(loc('u_brushDbEnabled'), db?.brushEnabled !== false ? 1 : 0);

    // Photometry & Calibration
    gl.uniform1f(loc('u_exposureGain'), Math.pow(2, recipe.exposure));
    const wb = buildBradfordWhiteBalanceGains(recipe.temperature, recipe.tint);
    gl.uniform3f(loc('u_wbGains'), wb[0], wb[1], wb[2]);

    const calMat = buildCameraCalibrationMatrix(
      recipe.calRedHue,
      recipe.calRedSat,
      recipe.calGreenHue,
      recipe.calGreenSat,
      recipe.calBlueHue,
      recipe.calBlueSat
    );
    gl.uniformMatrix3fv(loc('u_calMatrix'), false, calMat);

    gl.uniform1f(loc('u_contrast'), recipe.contrast / 100);
    gl.uniform1f(loc('u_highlights'), recipe.highlights / 100);
    gl.uniform1f(loc('u_shadows'), recipe.shadows / 100);
    gl.uniform1f(loc('u_whites'), recipe.whites / 100);
    gl.uniform1f(loc('u_blacks'), recipe.blacks / 100);

    gl.uniform1f(loc('u_toe'), recipe.toe / 100);
    gl.uniform1f(loc('u_slope'), recipe.slope / 100);
    gl.uniform1f(loc('u_shoulder'), recipe.shoulder / 100);
    gl.uniform1f(loc('u_matteFade'), recipe.matteFade / 100);

    gl.uniform1f(loc('u_clarity'), recipe.clarity / 100);
    gl.uniform1f(loc('u_dehaze'), (recipe.dehaze ?? 0) / 100);
    gl.uniform1f(loc('u_sharpenAmount'), (recipe.sharpenAmount ?? 0) / 100);
    gl.uniform1f(loc('u_sharpenRadius'), recipe.sharpenRadius ?? 1.0);
    gl.uniform1f(loc('u_sharpenMasking'), (recipe.sharpenMasking ?? 25) / 100);
    gl.uniform1f(loc('u_lumaDenoise'), (recipe.lumaDenoise ?? 0) / 100);
    gl.uniform1f(loc('u_chromaDenoise'), (recipe.chromaDenoise ?? 0) / 100);
    gl.uniform1f(loc('u_vibrance'), recipe.vibrance / 100);
    gl.uniform1f(loc('u_saturation'), recipe.saturation / 100);
    gl.uniform1f(loc('u_skinProtection'), recipe.skinProtection / 100);

    const mixerFlat = this.mixerFlatBuf;
    MIXER_BAND_ORDER.forEach((bandId, idx) => {
      const b = recipe.mixer[bandId];
      mixerFlat[idx * 3 + 0] = (b.hue * Math.PI) / 180;
      mixerFlat[idx * 3 + 1] = b.chroma / 100;
      mixerFlat[idx * 3 + 2] = b.lightness / 100;
    });
    gl.uniform3fv(loc('u_mixer[0]'), mixerFlat);

    const wheelToVec = (w: { hue: number; sat: number; luma: number }): [number, number, number] => {
      const rad = (w.hue * Math.PI) / 180;
      const amp = (w.sat / 100) * 0.055;
      return [Math.cos(rad) * amp, Math.sin(rad) * amp, w.luma / 100];
    };
    const gSh = wheelToVec(recipe.shadowsWheel);
    const gMid = wheelToVec(recipe.midtonesWheel);
    const gHi = wheelToVec(recipe.highlightsWheel);
    gl.uniform3f(loc('u_gradeShadows'), gSh[0], gSh[1], gSh[2]);
    gl.uniform3f(loc('u_gradeMidtones'), gMid[0], gMid[1], gMid[2]);
    gl.uniform3f(loc('u_gradeHighlights'), gHi[0], gHi[1], gHi[2]);
    gl.uniform1f(loc('u_gradeBalance'), recipe.gradingBalance / 100);

    // Selective Color + Spatial Mask
    const sel = recipe.selective;
    const targets = sel.targets.slice(0, 6);
    gl.uniform1i(loc('u_selEnabled'), sel.enabled && targets.length > 0 ? 1 : 0);
    gl.uniform1i(loc('u_selCount'), targets.length);
    const targetFlat = this.selTargetFlatBuf;
    targetFlat.fill(0);
    targets.forEach((t, idx) => {
      targetFlat[idx * 2 + 0] = t.hue;
      targetFlat[idx * 2 + 1] = t.range;
    });
    gl.uniform2fv(loc('u_selTargets[0]'), targetFlat);
    gl.uniform1f(loc('u_selFeather'), sel.feather);
    gl.uniform1f(loc('u_selMinChroma'), sel.minChroma);
    gl.uniform1f(loc('u_selChromaBoost'), sel.keptChromaBoost / 100);
    gl.uniform1f(loc('u_selLightness'), sel.keptLightness / 100);
    gl.uniform1i(loc('u_selExcludeSkin'), sel.excludeSkin ? 1 : 0);

    const wSum = Math.max(0.01, sel.bwRedWeight + sel.bwGreenWeight + sel.bwBlueWeight);
    gl.uniform3f(loc('u_bwWeights'), sel.bwRedWeight / wSum, sel.bwGreenWeight / wSum, sel.bwBlueWeight / wSum);
    gl.uniform1f(loc('u_bwContrast'), sel.bwContrast / 100);
    const bwToneRad = (sel.bwToneHue * Math.PI) / 180;
    const bwToneAmp = (sel.bwToneStrength / 100) * 0.032;
    gl.uniform2f(loc('u_bwTintAb'), Math.cos(bwToneRad) * bwToneAmp, Math.sin(bwToneRad) * bwToneAmp);

    const modeInt = sel.spatialMode === 'paint' ? 1 : sel.spatialMode === 'radial' ? 2 : 0;
    gl.uniform1i(loc('u_spatialMode'), modeInt);
    gl.uniform2f(loc('u_radialCenter'), sel.radialCenter[0], sel.radialCenter[1]);
    gl.uniform1f(loc('u_radialInner'), sel.radialInner / 100);
    gl.uniform1f(loc('u_radialOuter'), sel.radialOuter / 100);
    gl.uniform1i(loc('u_radialInvert'), sel.radialInvert ? 1 : 0);

    // Emulsion & Diffusion Optics
    gl.uniform1f(loc('u_halationAmount'), recipe.halationAmount / 100);
    gl.uniform1f(loc('u_bloomAmount'), recipe.bloomAmount / 100);
    gl.uniform1i(loc('u_grainMode'), recipe.grainMode === 'color-dye' ? 1 : 0);
    gl.uniform1f(loc('u_grainAmount'), recipe.grainAmount / 100);
    gl.uniform1f(loc('u_grainSize'), recipe.grainSize / 100);
    gl.uniform1f(loc('u_grainRoughness'), recipe.grainRoughness / 100);
    gl.uniform1f(loc('u_grainColorAmount'), recipe.grainColorAmount / 100);
    gl.uniform1f(loc('u_vignetteAmount'), recipe.vignetteAmount / 100);
    gl.uniform1f(loc('u_vignetteMidpoint'), recipe.vignetteMidpoint / 100);
    gl.uniform1f(loc('u_dirCoupler'), dirCoupler);
    gl.uniform1f(loc('u_formatScale'), formatScale);

    // Character Optics & Organic Film Artifacts
    gl.uniform1f(loc('u_swirlAmount'), (recipe.swirlBokeh ?? 0) / 100);
    gl.uniform1f(loc('u_catsEyeAmount'), (recipe.catsEyeVignette ?? 0) / 100);
    gl.uniform1f(loc('u_caAmount'), (recipe.chromaticAberration ?? 0) / 100);
    gl.uniform1f(loc('u_anamorphicAmount'), (recipe.anamorphicStreak ?? 0) / 100);
    gl.uniform1i(loc('u_anamorphicTint'), recipe.anamorphicTint === 'amber' ? 1 : 0);
    gl.uniform1f(loc('u_tiltAmount'), (recipe.tiltShiftAmount ?? 0) / 100);
    gl.uniform1f(loc('u_tiltY'), (recipe.tiltShiftY ?? 50) / 100);
    gl.uniform1f(loc('u_tiltWidth'), (recipe.tiltShiftWidth ?? 26) / 100);
    gl.uniform1f(loc('u_tiltAngle'), ((recipe.tiltShiftAngle ?? 0) * Math.PI) / 180);

    gl.uniform1f(loc('u_leakAmount'), (recipe.lightLeakAmount ?? 0) / 100);
    const leakStyleInt =
      recipe.lightLeakStyle === 'cool-cyan' ? 1 : recipe.lightLeakStyle === 'dual-vintage' ? 2 : 0;
    gl.uniform1i(loc('u_leakStyle'), leakStyleInt);
    gl.uniform1f(loc('u_leakSeed'), recipe.lightLeakSeed ?? 1);
    gl.uniform1f(loc('u_frameBurn'), (recipe.firstFrameBurn ?? 0) / 100);
    gl.uniform1f(loc('u_dustAmount'), (recipe.filmDustAmount ?? 0) / 100);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  public computeLiveHistogram(): {
    r: number[];
    g: number[];
    b: number[];
    l: number[];
    clipBlack: number;
    clipWhite: number;
    sampleWidth?: number;
    sampleHeight?: number;
    pixels?: Uint8ClampedArray;
  } {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const bins = 64;
    const r = new Array<number>(bins).fill(0);
    const g = new Array<number>(bins).fill(0);
    const b = new Array<number>(bins).fill(0);
    const l = new Array<number>(bins).fill(0);

    if (w < 4 || h < 4 || this.isDisposed) {
      return { r, g, b, l, clipBlack: 0, clipWhite: 0 };
    }

    const sw = 160;
    const sh = Math.max(90, Math.round((160 * h) / w));
    if (!this.histCanvas) {
      this.histCanvas = document.createElement('canvas');
      this.histCtx = this.histCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!this.histCtx) {
      return { r, g, b, l, clipBlack: 0, clipWhite: 0 };
    }
    if (this.histCanvas.width !== sw || this.histCanvas.height !== sh) {
      this.histCanvas.width = sw;
      this.histCanvas.height = sh;
    }
    this.histCtx.drawImage(this.canvas, 0, 0, sw, sh);
    const data = this.histCtx.getImageData(0, 0, sw, sh).data;

    let clipBlack = 0;
    let clipWhite = 0;
    const total = data.length / 4;

    for (let i = 0; i < data.length; i += 4) {
      const rv = data[i];
      const gv = data[i + 1];
      const bv = data[i + 2];
      const lv = Math.round(0.299 * rv + 0.587 * gv + 0.114 * bv);

      r[Math.min(bins - 1, (rv * bins) >> 8)]++;
      g[Math.min(bins - 1, (gv * bins) >> 8)]++;
      b[Math.min(bins - 1, (bv * bins) >> 8)]++;
      l[Math.min(bins - 1, (lv * bins) >> 8)]++;

      if (lv <= 2) clipBlack++;
      if (lv >= 253) clipWhite++;
    }

    return {
      r,
      g,
      b,
      l,
      clipBlack: Math.round((clipBlack / total) * 1000) / 10,
      clipWhite: Math.round((clipWhite / total) * 1000) / 10,
      sampleWidth: sw,
      sampleHeight: sh,
      pixels: data,
    };
  }

  /**
   * Explicitly release all WebGL2 GPU textures, framebuffers, shader programs, and context slot.
   * Essential during single/batch master exports so browsers never hit the 16-context per-tab limit.
   */
  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    const gl = this.gl;
    try {
      if (this.imageTex) gl.deleteTexture(this.imageTex);
      if (this.origImageTex) gl.deleteTexture(this.origImageTex);
      if (this.lutTex) gl.deleteTexture(this.lutTex);
      gl.deleteTexture(this.curveTex);
      gl.deleteTexture(this.spatialMaskTex);
      gl.deleteTexture(this.dodgeBurnTex);
      gl.deleteTexture(this.localBrushArrayTex);
      for (const pair of [this.fboScratch, this.fboHalation, this.fboBloom]) {
        if (pair) {
          gl.deleteFramebuffer(pair.fbo);
          gl.deleteTexture(pair.tex);
        }
      }
      gl.deleteProgram(this.diffusionProg);
      gl.deleteProgram(this.masterProg);
      gl.deleteBuffer(this.quadVbo);
      gl.deleteVertexArray(this.quadVao);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore context-loss teardown errors
    }
    this.imageTex = null;
    this.origImageTex = null;
    this.lutTex = null;
    this.fboScratch = null;
    this.fboHalation = null;
    this.fboBloom = null;
  }
}
