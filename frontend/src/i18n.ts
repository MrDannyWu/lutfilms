import type { ProfileBrandGroup, ProfileSceneTag, ScopeViewMode, StudioThemeId } from './types';

export type UiLanguage = 'zh' | 'en';
export type InspectorTabKey = 'develop' | 'spectral' | 'masking' | 'selective' | 'optics' | 'frame';

export interface UiLanguageOption {
  id: UiLanguage;
  label: string;
  nativeName: string;
  shortCode: string;
  switchedToast: string;
}

/**
 * Central language registry — append future locales (e.g. 'zh-TW', 'ja', 'de', 'fr', 'ko') here
 * and the Preferences dropdown + Ctrl+K Command Palette will populate automatically.
 */
export const UI_LANGUAGE_OPTIONS: readonly UiLanguageOption[] = [
  {
    id: 'zh',
    label: '简体中文 (Simplified Chinese)',
    nativeName: '简体中文',
    shortCode: 'ZH',
    switchedToast: '已切换为简体中文界面',
  },
  {
    id: 'en',
    label: 'English (International)',
    nativeName: 'English',
    shortCode: 'EN',
    switchedToast: 'Switched UI language to English',
  },
];

export function getUiLanguageOption(lang: UiLanguage | undefined): UiLanguageOption {
  return UI_LANGUAGE_OPTIONS.find((opt) => opt.id === lang) ?? UI_LANGUAGE_OPTIONS[0];
}

export function tr(lang: UiLanguage | undefined, zh: string, en: string): string {
  return lang === 'en' ? en : zh;
}

export const BRAND_TAB_I18N: Record<ProfileBrandGroup, [string, string]> = {
  all: ['全部', 'All'],
  fujifilm: ['富士', 'Fuji'],
  kodak: ['柯达', 'Kodak'],
  sony: ['索尼', 'Sony'],
  olympus: ['奥巴', 'Olympus'],
  minolta: ['美能达', 'Minolta'],
  ricoh: ['理宾', 'Ricoh'],
  leica: ['徕卡', 'Leica'],
  hasselblad: ['哈苏', 'Hassel'],
  zeiss: ['蔡司', 'Zeiss'],
  canikon: ['佳尼', 'CaNikon'],
  blackgold: ['黑金', 'Night'],
  lab: ['名卷', 'Stocks'],
  custom: ['自建', 'Custom'],
};

export const SCENE_TAG_I18N: Record<'all' | ProfileSceneTag, [string, string]> = {
  all: ['全部题材', 'All Scenes'],
  人像: ['人像', 'Portrait'],
  街拍: ['街拍', 'Street'],
  风光: ['风光', 'Landscape'],
  胶片: ['胶片', 'Analog'],
  日常: ['日常', 'Daily'],
  电影: ['电影', 'Cinema'],
  黑白: ['黑白', 'Mono'],
  夜景: ['夜景', 'Night'],
};

export const INSPECTOR_TAB_I18N: Record<InspectorTabKey, [string, string]> = {
  develop: ['显影', 'Develop'],
  spectral: ['光谱', 'Spectral'],
  masking: ['蒙版', 'Masks'],
  selective: ['留色', 'Color'],
  optics: ['质感', 'Optics'],
  frame: ['画框', 'Frames'],
};

export const SCOPE_TAB_I18N: Record<ScopeViewMode, [string, string, string, string]> = {
  histogram: ['直方图', 'Hist', 'RGB 与明度直方图', 'RGB & Luma Histogram'],
  parade: ['分量波形', 'Parade', 'RGB 分量波形图', 'RGB Parade Waveform'],
  vectorscope: ['肤色矢量', 'Vector', '色度矢量与肤色轴', 'Chroma Vectorscope & Skin I-Line'],
  'false-color': ['十区伪色', 'Zones', '分区曝光伪色预览', 'Ansel Adams Zone False Color'],
};

export const THEME_SHORT_I18N: Record<StudioThemeId, [string, string]> = {
  titanium: ['钛灰', 'Titanium'],
  linen: ['亚麻', 'Linen'],
  safelight: ['暗红', 'Safelight'],
  obsidian: ['曜石', 'Obsidian'],
};
