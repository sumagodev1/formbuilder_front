/*
 * The one font of the platform: every page (the workspace, the Super Admin console, public forms and project websites)
 * uses Montserrat. Hindi and Marathi text falls back to Noto Sans Devanagari, which Montserrat does not cover.
 *
 * index.html loads both for the page; `loadFont` loads them into another document too (a website preview renders in a
 * frame of its own). Projects could choose a font earlier (branding, form appearance, website theme): a stored choice is
 * kept but no longer applied, so every page looks the same.
 */
export const FONT_FAMILY = "'Montserrat', 'Noto Sans Devanagari', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif";
export const FONT_NAME = 'Montserrat';
export const FONT_URL = 'https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,300..800;1,300..800&family=Noto+Sans+Devanagari:wght@400..700&display=swap';
const LINK_ID = 'font-montserrat';

/* Loads the font into `doc` once (default: this page) and returns its CSS font-family. */
export function loadFont(doc: Document | null = typeof document === 'undefined' ? null : document): string {
  if (doc && !doc.getElementById(LINK_ID)) {
    const link = doc.createElement('link');
    link.id = LINK_ID;
    link.rel = 'stylesheet';
    link.href = FONT_URL;
    doc.head.appendChild(link);
  }
  return FONT_FAMILY;
}
