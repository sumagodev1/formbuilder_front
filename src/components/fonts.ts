/* The fonts a project may choose for branding and its website (an allow-list; the API refuses any other) and how to load them. */
const FAMILIES: Record<string, { family: string; css: string }> = {
  inter: { family: 'Inter', css: "'Inter', sans-serif" },
  roboto: { family: 'Roboto', css: "'Roboto', sans-serif" },
  'open-sans': { family: 'Open Sans', css: "'Open Sans', sans-serif" },
  lato: { family: 'Lato', css: "'Lato', sans-serif" },
  'noto-sans': { family: 'Noto Sans', css: "'Noto Sans', 'Noto Sans Devanagari', sans-serif" },
  poppins: { family: 'Poppins', css: "'Poppins', sans-serif" },
  merriweather: { family: 'Merriweather', css: "'Merriweather', Georgia, serif" },
  montserrat: { family: 'Montserrat', css: "'Montserrat', sans-serif" },
  'playfair-display': { family: 'Playfair Display', css: "'Playfair Display', Georgia, serif" },
  nunito: { family: 'Nunito', css: "'Nunito', sans-serif" },
  raleway: { family: 'Raleway', css: "'Raleway', sans-serif" },
};

export const FONT_NAMES: Record<string, string> = { system: 'System default', ...Object.fromEntries(Object.entries(FAMILIES).map(([k, v]) => [k, v.family])) };

/* The CSS font-family of a font (undefined = the platform's own). Loads its stylesheet once into `doc` (default: this page). */
export function brandFont(key: string | null | undefined, doc: Document | null = typeof document === 'undefined' ? null : document): string | undefined {
  const f = key ? FAMILIES[key] : undefined;
  if (!f) return undefined;
  const id = `font-${key}`;
  if (doc && !doc.getElementById(id)) {
    const link = doc.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.family).replace(/%20/g, '+')}:wght@400;500;600;700;800&display=swap`;
    doc.head.appendChild(link);
  }
  return f.css;
}
