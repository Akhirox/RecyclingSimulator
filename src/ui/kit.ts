import type { MachineKind } from '../data/machines';
import type { SkillId } from '../data/progress';

/**
 * Small HTML building blocks shared by the HUD and the screens: key caps, line icons, prompts. Plain strings, no
 * framework (CLAUDE.md). Icons are drawn here (no external assets): 24 × 24, stroked with the text color.
 */

const svg = (body: string, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  factory: svg('<path d="M3 21V10l6 4v-4l6 4V4h5v17z"/><path d="M7 17h2M12 17h2"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  coin: svg('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5a4.5 4.5 0 1 0 0 7M7 11h6M7 13.5h6"/>'),
  truck: svg('<path d="M2 6h11v10H2zM13 10h4l4 4v2h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
  weight: svg('<path d="M6 8h12l2 12H4z"/><circle cx="12" cy="5" r="2"/>'),
  flower: svg('<circle cx="12" cy="8" r="2"/><path d="M12 6a2.6 2.6 0 1 0-2-3.5M10 8a2.6 2.6 0 1 0 1 3.5M14 8a2.6 2.6 0 1 1-1 3.5M12 13v8M12 19c-3 0-5-2-5-4 3 0 5 1 5 4zM12 19c3 0 5-2 5-4-3 0-5 1-5 4z"/>'),
  leaf: svg('<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15z"/><path d="M5 19 13 11"/>'),
  pit: svg('<path d="M3 8h18M5 8l2 11h10l2-11"/><path d="M9 12h6"/>'),
  zone: svg('<rect x="3" y="12" width="18" height="8" rx="1"/><path d="M12 3v6M9 6l3 3 3-3"/>'),
  box: svg('<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>'),
  chart: svg('<path d="M4 20V4M4 20h16"/><path d="M7 15l4-4 3 3 5-6"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  phone: svg('<path d="M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z"/>'),
  cart: svg('<path d="M3 4h2l3 11h10l3-8H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'),
  grow: svg('<path d="M4 20h16M7 16v-4M12 16V8M17 16V4"/>'),
  monitor: svg('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'),
  check: svg('<path d="M5 12l5 5L20 7"/>'),
  alert: svg('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>'),
  people: svg('<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15 20a5 5 0 0 1 6-4.8"/>'),
  robot: svg('<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6"/><circle cx="12" cy="3.5" r="1"/>'),
  star: svg('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>'),
  trophy: svg('<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>'),
  paper: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'),
  cloud: svg('<path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.3A4.7 4.7 0 0 1 17 18z"/>'),
  rain: svg('<path d="M7 14a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.3A4.7 4.7 0 0 1 17 14z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>'),
  play: svg('<path d="M7 4l13 8-13 8z"/>'),
};

/** Pictograms of the sorting line's pieces (hotbar, shop). */
export const MACHINE_ICONS: Record<MachineKind, string> = {
  receiver: svg('<path d="M2 6h20l-6 7v7H8v-7z"/><path d="M6 9h12M10 16h4"/>'),
  feeder: svg('<path d="M2 19h7l11-9"/><path d="M2 15v4M20 6v4"/><path d="M11 15l2-1.5M15 12l2-1.5"/>'),
  belt: svg('<rect x="2" y="8" width="20" height="8" rx="4"/><path d="M8 12h8M13 9.5l3 2.5-3 2.5"/>'),
  longBelt: svg('<rect x="1" y="9" width="22" height="6" rx="3"/><path d="M5 12h14M16 10l3 2-3 2M9 10l3 2-3 2"/>'),
  splitter: svg('<path d="M3 12h6l9-7M9 12l9 7"/><path d="M14 4h5v5M14 20h5v-5"/>'),
  crusher: svg('<path d="M3 4h18l-4 7H7z"/><circle cx="8" cy="15" r="3"/><circle cx="16" cy="15" r="3"/><path d="M10 21h4"/>'),
  extractor: svg('<path d="M3 12h8v9H3z"/><path d="M7 12V5h7v4"/><path d="M11 9h6l-3 3.5z"/><path d="M14 17h7M18 14l3 3-3 3"/>'),
  intake: svg('<path d="M14 21V8l7-4v17z"/><path d="M2 15h9M8 12l3 3-3 3"/>'),
  corner: svg('<path d="M4 20V12a8 8 0 0 1 8-8h8"/><path d="M8 20v-8a4 4 0 0 1 4-4h8"/><path d="M17 3l3 3-3 3"/>'),
  magnet: svg('<path d="M6 3v9a6 6 0 0 0 12 0V3"/><path d="M6 7h3M15 7h3"/><path d="M10 3v9a2 2 0 0 0 4 0V3"/>'),
  sorter: svg('<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
};

/** Pictograms of the player's modules. */
export const SKILL_ICONS: Record<SkillId, string> = {
  arms: svg('<path d="M4 14c2-6 6-6 7-10l3 1-1 4c4-1 7 2 7 5s-3 6-8 6-8-2-8-6z"/>'),
  legs: svg('<path d="M9 3v6l-3 5 3 6h4M15 3v7l3 4-2 6"/>'),
  cluster: svg('<circle cx="8" cy="9" r="4"/><circle cx="16" cy="9" r="4"/><circle cx="12" cy="16" r="4"/>'),
  reach: svg('<path d="M4 12h9M10 8l4 4-4 4"/><path d="M18 5v14"/><path d="M21 8v8"/>'),
  rhythm: svg('<path d="M2 12h4l3-7 5 14 3-7h5"/>'),
  scanner: svg('<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16"/>'),
  dealer: svg('<path d="M4 20V10M10 20V4M16 20v-8"/><path d="M14 6l4-3 3 3"/><path d="M3 20h18"/>'),
  welcome: svg('<path d="M4 20V9l8-6 8 6v11z"/><path d="M9 20v-6h6v6"/>'),
  flair: svg('<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M19 16v4M17 18h4"/>'),
};

/** Escapes text going into HTML. */
export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Attribute: what the bubble says when the pointer is on this ("Title|text", or just the text). See ui/tooltip.ts. */
export const tip = (text: string): string => `data-tip="${esc(text)}"`;

/** A small "i" that explains what it follows. */
export const info = (text: string): string => `<span class="tip-i" tabindex="0" ${tip(text)}>i</span>`;

/** Help kept short: its first sentence, the rest in a bubble. */
export function brief(text: string, more = ''): string {
  const cut = text.search(/[.!?] /), rest = [cut < 0 ? '' : text.slice(cut + 2), more].filter(Boolean).join('\n');
  return `<p class="help">${cut < 0 ? text : text.slice(0, cut + 1)}${rest ? info(rest) : ''}</p>`;
}

/** A key cap. Mouse buttons and the wheel get a mouse glyph. */
export function keycap(key: string): string {
  const k = key.trim();
  const mouse = /^(clic|molette)/i.test(k);
  return `<kbd class="${mouse ? 'mouse' : ''}">${esc(k)}</kbd>`;
}

/** "Clic droit ou F" → two key caps. */
function keys(text: string): string {
  return text.split(/ ou | \/ /).map(keycap).join('<span class="or">/</span>');
}

/**
 * A prompt written as "KEY : action · KEY : action" (fr.ts) as key caps and labels. Parts without a key are plain
 * text; a part starting with ✓ is a green tag.
 */
export function promptHtml(text: string): string {
  return text.split(' · ').map((part) => {
    if (part.startsWith('✓')) return `<span class="tag ok">${esc(part)}</span>`;
    const i = part.indexOf(' : ');
    if (i <= 0 || i > 24) return `<span class="act">${esc(part)}</span>`;
    return `<span class="pair">${keys(part.slice(0, i))}<span class="act">${esc(part.slice(i + 3))}</span></span>`;
  }).join('');
}

/** Segmented meter (10 segments), filled to `ratio`, with an optional threshold mark. */
export function meter(ratio: number, color: string, mark?: number): string {
  const n = 10, filled = Math.round(Math.max(0, Math.min(1, ratio)) * n);
  let segs = '';
  for (let i = 0; i < n; i++) segs += `<i class="${i < filled ? 'on' : ''}" style="${i < filled ? `background:${color}` : ''}"></i>`;
  const m = mark === undefined ? '' : `<b class="mark" style="left:${(mark * 100).toFixed(1)}%"></b>`;
  return `<span class="meter">${segs}${m}</span>`;
}

export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
