import type { CustomLutItem, DevelopRecipe } from '../types';
import { createDefaultRecipe } from './colorMath';
import { BUILTIN_FILM_PROFILES } from './filmProfiles';
import { ChromaWebGLEngine } from './webglRenderer';

let sharedThumbEngine: ChromaWebGLEngine | null = null;

function getThumbEngine(): ChromaWebGLEngine | null {
  if (!sharedThumbEngine) {
    try {
      sharedThumbEngine = new ChromaWebGLEngine();
    } catch {
      return null;
    }
  }
  return sharedThumbEngine;
}

function uploadCenterCoverMiniature(
  engine: ChromaWebGLEngine,
  imgEl: HTMLImageElement,
  targetW = 192,
  targetH = 128
): boolean {
  const targetAspect = targetW / targetH;
  const srcW = Math.max(1, imgEl.naturalWidth);
  const srcH = Math.max(1, imgEl.naturalHeight);
  const srcAspect = srcW / srcH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcAspect > targetAspect) {
    sw = Math.max(1, Math.round(srcH * targetAspect));
    sx = Math.max(0, Math.round((srcW - sw) * 0.5));
  } else {
    sh = Math.max(1, Math.round(srcW / targetAspect));
    sy = Math.max(0, Math.round((srcH - sh) * 0.5));
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = targetW;
  srcCanvas.height = targetH;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) return false;
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, targetW, targetH);

  engine.setImage(srcCanvas, targetW, targetH);
  return true;
}

function buildThumbCleanBaseRecipe(baseAutoRecipe: DevelopRecipe): DevelopRecipe {
  return {
    ...createDefaultRecipe(),
    exposure: baseAutoRecipe.exposure,
    temperature: baseAutoRecipe.temperature,
    tint: baseAutoRecipe.tint,
    highlights: baseAutoRecipe.highlights,
    shadows: baseAutoRecipe.shadows,
    whites: baseAutoRecipe.whites,
    blacks: baseAutoRecipe.blacks,
    contrast: baseAutoRecipe.contrast,
    grainAmount: 0,
    halationAmount: 0,
    bloomAmount: 0,
  };
}

/**
 * Render Retina-crisp 3:2 (192x128) live graded miniature previews for all 74 built-in film profiles
 * plus any imported custom .cube 3D LUTs using a single shared WebGL2 context.
 */
export function generateFilmThumbnails(
  imgEl: HTMLImageElement,
  baseAutoRecipe: DevelopRecipe,
  customLuts?: CustomLutItem[]
): Record<string, string> {
  const engine = getThumbEngine();
  if (!engine) return {};

  const targetW = 192;
  const targetH = 128;
  if (!uploadCenterCoverMiniature(engine, imgEl, targetW, targetH)) {
    return {};
  }

  const baseClean = buildThumbCleanBaseRecipe(baseAutoRecipe);

  const map: Record<string, string> = {};
  for (const prof of BUILTIN_FILM_PROFILES) {
    const lut = prof.buildLut();
    engine.uploadLut3D(prof.id, prof.lutSize, lut);
    engine.render(
      {
        ...baseClean,
        profileId: prof.id,
        toe: prof.defaultOptics.toe,
        shoulder: prof.defaultOptics.shoulder,
        matteFade: prof.defaultOptics.matteFade,
        clarity: prof.defaultOptics.clarity,
      },
      targetW,
      targetH,
      -1
    );
    map[prof.id] = engine.getCanvas().toDataURL('image/jpeg', 0.88);
  }

  if (customLuts && customLuts.length > 0) {
    for (const cl of customLuts) {
      engine.uploadLut3D(cl.id, cl.size, cl.data);
      engine.render(
        {
          ...baseClean,
          profileId: cl.id,
        },
        targetW,
        targetH,
        -1
      );
      map[cl.id] = engine.getCanvas().toDataURL('image/jpeg', 0.88);
    }
  }
  return map;
}

/**
 * Render 3:2 (192x128) thumbnails specifically for newly imported or updated custom .cube LUTs
 * without re-rendering the 74 built-in profiles.
 */
export function generateCustomLutThumbnails(
  imgEl: HTMLImageElement,
  baseAutoRecipe: DevelopRecipe,
  customLuts: CustomLutItem[]
): Record<string, string> {
  if (!customLuts.length) return {};
  const engine = getThumbEngine();
  if (!engine) return {};

  const targetW = 192;
  const targetH = 128;
  if (!uploadCenterCoverMiniature(engine, imgEl, targetW, targetH)) {
    return {};
  }
  const baseClean = buildThumbCleanBaseRecipe(baseAutoRecipe);
  const map: Record<string, string> = {};
  for (const cl of customLuts) {
    engine.uploadLut3D(cl.id, cl.size, cl.data);
    engine.render(
      {
        ...baseClean,
        profileId: cl.id,
      },
      targetW,
      targetH,
      -1
    );
    map[cl.id] = engine.getCanvas().toDataURL('image/jpeg', 0.88);
  }
  return map;
}
