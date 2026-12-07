import type { CSSProperties } from 'react';
import { assetUrl } from '../api';
import { loadFont } from '../components/fonts';

/*
 * The look of a public form: the project's branding with the form's overrides, completed with defaults, as classes and
 * CSS variables of the page (validated values only: fixed choices, #rrggbb colours, numbers in range). The workspace's
 * appearance editor previews with the same function.
 */
export interface Branding {
  title?: string;
  headline?: string;
  subheadline?: string;
  description?: string;
  instructions?: string;
  footer?: string;
  terms?: string;
  privacy?: string;
  successMessage?: string;
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  buttonColor?: string;
  font?: string;
  logoAssetId?: string;
  bannerAssetId?: string;
  faviconAssetId?: string;
  layout?: 'card' | 'split' | 'wide';
  headerStyle?: 'gradient' | 'solid' | 'image' | 'minimal';
  pattern?: 'none' | 'dots' | 'grid' | 'waves';
  headerTextColor?: string;
  textColor?: string;
  fieldStyle?: 'outlined' | 'filled' | 'underlined';
  choiceStyle?: 'classic' | 'cards';
  buttonShape?: 'rounded' | 'pill' | 'square';
  radius?: number;
  stepStyle?: 'numbered' | 'chips' | 'bar';
  showProgress?: boolean;
  showHighlights?: boolean;
  estimatedMinutes?: number;
  helpText?: string;
  successTitle?: string;
}

export interface Look {
  layout: 'card' | 'split' | 'wide';
  headerStyle: 'gradient' | 'solid' | 'image' | 'minimal';
  pattern: 'none' | 'dots' | 'grid' | 'waves';
  fieldStyle: 'outlined' | 'filled' | 'underlined';
  choiceStyle: 'classic' | 'cards';
  buttonShape: 'rounded' | 'pill' | 'square';
  radius: number;
  stepStyle: 'numbered' | 'chips' | 'bar';
  showProgress: boolean;
  showHighlights: boolean;
  estimatedMinutes: number | null;
  helpText: string;
  successTitle: string;
}

export const LOOK_DEFAULTS: Look = {
  layout: 'card',
  headerStyle: 'gradient',
  pattern: 'dots',
  fieldStyle: 'outlined',
  choiceStyle: 'cards',
  buttonShape: 'rounded',
  radius: 14,
  stepStyle: 'numbered',
  showProgress: true,
  showHighlights: true,
  estimatedMinutes: null,
  helpText: '',
  successTitle: 'Application submitted',
};

export function lookOf(b: Branding): Look {
  return {
    layout: b.layout ?? LOOK_DEFAULTS.layout,
    headerStyle: b.headerStyle === 'image' && !b.bannerAssetId ? 'gradient' : (b.headerStyle ?? LOOK_DEFAULTS.headerStyle),
    pattern: b.pattern ?? LOOK_DEFAULTS.pattern,
    fieldStyle: b.fieldStyle ?? LOOK_DEFAULTS.fieldStyle,
    choiceStyle: b.choiceStyle ?? LOOK_DEFAULTS.choiceStyle,
    buttonShape: b.buttonShape ?? LOOK_DEFAULTS.buttonShape,
    radius: typeof b.radius === 'number' ? b.radius : LOOK_DEFAULTS.radius,
    stepStyle: b.stepStyle ?? LOOK_DEFAULTS.stepStyle,
    showProgress: b.showProgress ?? LOOK_DEFAULTS.showProgress,
    showHighlights: b.showHighlights ?? LOOK_DEFAULTS.showHighlights,
    estimatedMinutes: typeof b.estimatedMinutes === 'number' ? b.estimatedMinutes : null,
    helpText: b.helpText ?? '',
    successTitle: b.successTitle || LOOK_DEFAULTS.successTitle,
  };
}

export const lookClass = (l: Look) =>
  ['pub', `pub-layout-${l.layout}`, `pub-head-${l.headerStyle}`, `pub-pattern-${l.pattern}`, `pub-fields-${l.fieldStyle}`, `pub-choices-${l.choiceStyle}`, `pub-btn-${l.buttonShape}`, `pub-steps-${l.stepStyle}`].join(' ');

export function lookStyle(b: Branding, l: Look, doc?: Document | null): CSSProperties {
  /* Montserrat, like every page (a font chosen earlier in the branding is no longer applied). */
  const font = loadFont(doc ?? (typeof document === 'undefined' ? null : document));
  return {
    ...(b.primaryColor ? { '--primary': b.primaryColor } : {}),
    ...(b.secondaryColor ? { '--secondary': b.secondaryColor } : {}),
    ...(b.backgroundColor ? { '--page-bg': b.backgroundColor } : {}),
    ...(b.buttonColor ? { '--button': b.buttonColor } : b.primaryColor ? { '--button': b.primaryColor } : {}),
    ...(b.textColor ? { '--text': b.textColor } : {}),
    ...(b.headerTextColor ? { '--pub-head-text': b.headerTextColor } : {}),
    '--pub-radius': `${l.radius}px`,
    '--pub-btn-radius': l.buttonShape === 'pill' ? '999px' : l.buttonShape === 'square' ? '3px' : `${Math.min(l.radius, 12)}px`,
    fontFamily: font,
  } as CSSProperties;
}

/* The header's background picture (with a darkening layer so white text stays readable). */
export const heroImage = (b: Branding, l: Look): CSSProperties | undefined => {
  const banner = assetUrl(b.bannerAssetId);
  return l.headerStyle === 'image' && banner ? { backgroundImage: `linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.35)), url(${banner})` } : undefined;
};
