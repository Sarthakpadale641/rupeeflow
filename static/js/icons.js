export const CATEGORY_ICON_KEYS = [
  "train",
  "bus",
  "rickshaw",
  "utensils",
  "heart",
  "home",
  "shopping-bag",
  "heart-pulse",
  "sparkles",
  "shield-alert",
  "coffee",
  "film",
  "smartphone",
  "fuel",
  "graduation-cap",
  "gift",
  "plane",
  "tag",
];

export const CATEGORY_COLORS = [
  "#2563eb",
  "#0891b2",
  "#059669",
  "#d97706",
  "#ea580c",
  "#e11d48",
  "#7c3aed",
  "#db2777",
  "#dc2626",
  "#4f46e5",
  "#0d9488",
  "#64748b",
];

const SVG_PATHS = {
  train:
    '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14"/><path d="M9 3v8"/><path d="M15 3v8"/><circle cx="8.5" cy="14" r="1"/><circle cx="15.5" cy="14" r="1"/><path d="m7 17-2 4"/><path d="m17 17 2 4"/>',
  bus:
    '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Z"/><path d="M4 11h16"/><path d="M8 18v2"/><path d="M16 18v2"/><circle cx="7.5" cy="14.5" r="1"/><circle cx="16.5" cy="14.5" r="1"/>',
  rickshaw:
    '<path d="M5 14V7a3 3 0 0 1 3-3h6l4 5v5"/><path d="M3 14h16"/><circle cx="6.5" cy="17.5" r="2.2"/><circle cx="16.5" cy="17.5" r="2.2"/><path d="M10 4v10"/>',
  utensils:
    '<path d="M4 3v7a3 3 0 0 0 6 0V3"/><path d="M7 3v18"/><path d="M16 3v18"/><path d="M16 3c2.5 0 4 2.5 4 6s-1.5 5-4 5"/>',
  heart:
    '<path d="M19.5 12.6 12 20l-7.5-7.4A5 5 0 0 1 12 6a5 5 0 0 1 7.5 6.6Z"/>',
  home:
    '<path d="m3 10 9-7 9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/>',
  "shopping-bag":
    '<path d="M6 7h12l1 13H5L6 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  "heart-pulse":
    '<path d="M19.5 12.6 12 20l-7.5-7.4A5 5 0 0 1 12 6a5 5 0 0 1 7.5 6.6Z"/><path d="M7 12h2.2l1.3-2.5 2.3 5 1.4-2.5H17"/>',
  sparkles:
    '<path d="m12 3 1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
  "shield-alert":
    '<path d="M12 3 4 6.5v5.8c0 4.5 3.4 8.2 8 9.7 4.6-1.5 8-5.2 8-9.7V6.5L12 3Z"/><path d="M12 8.5v4.5"/><circle cx="12" cy="16" r=".8"/>',
  coffee:
    '<path d="M17 8h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M4 8h13v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Z"/><path d="M7 3v2"/><path d="M11 3v2"/>',
  film:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14"/><path d="M17 5v14"/><path d="M3 9.5h4"/><path d="M3 14.5h4"/><path d="M17 9.5h4"/><path d="M17 14.5h4"/>',
  smartphone:
    '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>',
  fuel:
    '<path d="M4 20V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15"/><path d="M4 11h10"/><path d="M14 7h2.5a2 2 0 0 1 2 2v7.5a1.5 1.5 0 0 0 3 0V10l-2-2"/>',
  "graduation-cap":
    '<path d="m2 10 10-5 10 5-10 5-10-5Z"/><path d="M6 12v5c3 2.5 9 2.5 12 0v-5"/><path d="M22 10v6"/>',
  gift:
    '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8"/><path d="M12 8H8.5a2 2 0 1 1 0-4C11 4 12 8 12 8Z"/><path d="M12 8h3.5a2 2 0 1 0 0-4C13 4 12 8 12 8Z"/>',
  plane:
    '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/>',
  tag:
    '<path d="M12 3H5a2 2 0 0 0-2 2v7l8.3 8.3a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8L12 3Z"/><circle cx="7.5" cy="7.5" r="1"/>',
  wallet:
    '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"/><path d="M16 14h5"/>',
  "piggy-bank":
    '<path d="M19 11c0-3.5-3-6-7-6-3.2 0-6 1.8-6.7 4.5L3 10.5v4l2.3.8c.7 1.3 1.8 2.3 3.2 2.9V20h3v-1.2h2.5V20h3v-2.1A6 6 0 0 0 19 11Z"/><circle cx="15.5" cy="9.5" r=".8"/>',
  "trending-up":
    '<path d="m22 7-8.5 8.5-4-4L2 19"/><path d="M16 7h6v6"/>',
  "pie-chart":
    '<path d="M21 12A9 9 0 1 1 12 3v9h9Z"/><path d="M14.5 3.4A9 9 0 0 1 20.6 9.5H14.5V3.4Z"/>',
  list:
    '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><circle cx="4" cy="6" r=".8"/><circle cx="4" cy="12" r=".8"/><circle cx="4" cy="18" r=".8"/>',
  plus:
    '<path d="M12 5v14"/><path d="M5 12h14"/>',
  "arrow-left":
    '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  "chevron-left":
    '<path d="m15 18-6-6 6-6"/>',
  "chevron-right":
    '<path d="m9 18 6-6-6-6"/>',
  sun:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.3 17.7-1.4 1.4"/><path d="m19.1 4.9-1.4 1.4"/>',
  moon:
    '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/>',
  edit:
    '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash:
    '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>',
  search:
    '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  upload:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  "alert-triangle":
    '<path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><circle cx="12" cy="17" r=".8"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1Z"/>',
  x:
    '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  "arrow-down-left":
    '<path d="M17 7 7 17"/><path d="M17 17H7V7"/>',
  "arrow-up-right":
    '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
  pin:
    '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  "rotate-ccw":
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
};

export function icon(name, size = 18, className = "") {
  const paths = SVG_PATHS[name] || SVG_PATHS.tag;
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
