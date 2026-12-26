// Colours by name, the way a style sheet names them: hue-shade (Tailwind's palette, 50 the lightest … 950 the darkest; a hue alone
// is its 600), and the shades of skin and hair.
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const HUES = {
  slate: 'f8fafcf1f5f9e2e8f0cbd5e194a3b864748b4755693341551e293b0f172a020617', gray: 'f9fafbf3f4f6e5e7ebd1d5db9ca3af6b72804b55633741511f2937111827030712',
  zinc: 'fafafaf4f4f5e4e4e7d4d4d8a1a1aa71717a52525b3f3f4627272a18181b09090b', neutral: 'fafafaf5f5f5e5e5e5d4d4d4a3a3a37373735252524040402626261717170a0a0a',
  stone: 'fafaf9f5f5f4e7e5e4d6d3d1a8a29e78716c57534e44403c2925241c19170c0a09', red: 'fef2f2fee2e2fecacafca5a5f87171ef4444dc2626b91c1c991b1b7f1d1d450a0a',
  orange: 'fff7edffedd5fed7aafdba74fb923cf97316ea580cc2410c9a34127c2d12431407', amber: 'fffbebfef3c7fde68afcd34dfbbf24f59e0bd97706b4530992400e78350f451a03',
  yellow: 'fefce8fef9c3fef08afde047facc15eab308ca8a04a16207854d0e713f12422006', lime: 'f7fee7ecfccbd9f99dbef264a3e63584cc1665a30d4d7c0f3f62123653141a2e05',
  green: 'f0fdf4dcfce7bbf7d086efac4ade8022c55e16a34a15803d16653414532d052e16', emerald: 'ecfdf5d1fae5a7f3d06ee7b734d39910b981059669047857065f46064e3b022c22',
  teal: 'f0fdfaccfbf199f6e45eead42dd4bf14b8a60d94880f766e115e59134e4a042f2e', cyan: 'ecfeffcffafea5f3fc67e8f922d3ee06b6d40891b20e7490155e75164e63083344',
  sky: 'f0f9ffe0f2febae6fd7dd3fc38bdf80ea5e90284c70369a10759850c4a6e082f49', blue: 'eff6ffdbeafebfdbfe93c5fd60a5fa3b82f62563eb1d4ed81e40af1e3a8a172554',
  indigo: 'eef2ffe0e7ffc7d2fea5b4fc818cf86366f14f46e54338ca3730a3312e811e1b4b', violet: 'f5f3ffede9feddd6fec4b5fda78bfa8b5cf67c3aed6d28d95b21b64c1d952e1065',
  purple: 'faf5fff3e8ffe9d5ffd8b4fec084fca855f79333ea7e22ce6b21a8581c873b0764', fuchsia: 'fdf4fffae8fff5d0fef0abfce879f9d946efc026d3a21caf86198f701a754a044e',
  pink: 'fdf2f8fce7f3fbcfe8f9a8d4f472b6ec4899db2777be185d9d174d831843500724', rose: 'fff1f2ffe4e6fecdd3fda4affb7185f43f5ee11d48be123c9f12398813374c0519',
};
export const HUE_NAMES = Object.keys(HUES);
export const NAMED = { white: '#f5f5f4', black: '#1c1a1c', cream: '#ece4d2', beige: '#d8c8a8', tan: '#c8a474', camel: '#a87f52', brown: '#6b4a32', navy: '#22304f', denim: '#3f5f86', olive: '#5b6236', khaki: '#a89a6a', burgundy: '#6e2433', mustard: '#c89a2c', rust: '#a8502c', gold: '#d9a441', silver: '#b9bcc0', grey: '#78797d', charcoal: '#36373c' };
export const SKIN = { porcelain: '#f3c3a0', fair: '#eeb08a', light: '#e39a72', tan: '#d58a55', olive: '#c07a48', bronze: '#a7643a', brown: '#8a5030', dark: '#6e3d26', deep: '#54301f', ebony: '#432619' };
export const HAIR_COLORS = { black: '#1c1718', 'dark-brown': '#3a2620', brown: '#5a3822', chestnut: '#7a4a26', 'light-brown': '#a8743c', blonde: '#d8b26a', platinum: '#e8d6ae', ginger: '#93401f', auburn: '#7a2f1c', grey: '#a9a4a0', silver: '#c9c6c2', white: '#e6e3de' };
export const EYE_COLORS = { brown: '#3a1f14', dark: '#2a1812', hazel: '#4a3a1c', blue: '#2f4a5a', green: '#3a5234', grey: '#4a5258' };
const OWN = { skin: SKIN, hair: HAIR_COLORS, eyes: EYE_COLORS };

/** A colour's words -> #rrggbb, or null. `role`: skin, hair and eyes have names of their own, which come first. */
export const colorOf = (word, role) => {
  const w = word.replace(/^\[(.*)\]$/, '$1');
  if (/^#[0-9a-f]{6}$/i.test(w)) return w.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(w)) return `#${[...w.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
  if (OWN[role]?.[w]) return OWN[role][w];
  if (NAMED[w]) return NAMED[w];
  const [, hue, , shade = '600'] = /^([a-z]+)(-(\d+))?$/.exec(w) ?? [];
  const i = SHADES.indexOf(+shade);
  return HUES[hue] && i >= 0 ? `#${HUES[hue].slice(i * 6, i * 6 + 6)}` : null;
};
/** #rrggbb -> its name, or the colour itself in brackets. */
export const colorWord = (hex, role) => {
  const h = hex.toLowerCase();
  for (const set of [OWN[role] ?? {}, NAMED]) for (const [n, c] of Object.entries(set)) if (c === h && colorOf(n, role) === h) return n;
  for (const hue of HUE_NAMES) for (const s of SHADES) if (colorOf(`${hue}-${s}`, role) === h) return `${hue}-${s}`;
  return `[${h}]`;
};
export const colorNames = (role) => [...Object.keys(OWN[role] ?? {}), ...Object.keys(NAMED)];
