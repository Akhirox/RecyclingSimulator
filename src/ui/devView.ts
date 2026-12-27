import { fr } from '../i18n/fr';

/** Tools of the dev mode (F2): one button each. `toggles` show their current value as the label. */
export type DevAction =
  | 'clock' | 'weather' | 'event' | keyof typeof fr.dev.actions;

export interface DevLabels {
  clock: string;
  weather: string;
  event: string;
}

const GROUPS: [keyof typeof fr.dev.groups, DevAction[]][] = [
  ['time', ['clock', 'weather', 'event', 'endDay']],
  ['world', ['client', 'suspect', 'queue', 'lot', 'find', 'composites', 'fillBins', 'clean']],
  ['shop', ['unlock', 'machines', 'robots', 'demo', 'lineTier', 'factory', 'decor', 'decorYard']],
  ['player', ['level', 'modules', 'tutorial', 'tips']],
  ['reset', ['restart']],
];

export function devHtml(l: DevLabels): string {
  const label = (a: DevAction) => (a === 'clock' || a === 'weather' || a === 'event' ? l[a] : fr.dev.actions[a]);
  return GROUPS.map(([g, list]) => `<h3>${fr.dev.groups[g]}</h3><div class="dev-row">${list.map((a) =>
    `<button data-dev="${a}" class="${a === 'restart' ? 'danger' : ''}">${label(a)}</button>`).join('')}</div>`).join('');
}
