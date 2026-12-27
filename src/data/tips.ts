/** One-time tips (GDD § 3.5): each shows up the first time its subject matters, and stays in the logbook (H). */
export type TipId =
  | 'wrongBin' | 'composite' | 'zoneFull' | 'broom' | 'heavy' | 'sellBin' | 'weighing' | 'reputation' | 'find' | 'dropoff'
  | 'gate' | 'intercom' | 'machine' | 'line' | 'robot' | 'impact' | 'closing' | 'contracts' | 'orders' | 'untidy' | 'decor'
  | 'land' | 'refinery' | 'pour';

/** In order of priority when several are due. */
export const TIP_ORDER: TipId[] = [
  'weighing', 'gate', 'intercom', 'dropoff', 'find', 'composite', 'wrongBin', 'closing', 'zoneFull', 'machine', 'line', 'robot', 'refinery', 'pour', 'land', 'decor', 'heavy', 'broom', 'sellBin',
  'impact', 'reputation', 'contracts', 'orders', 'untidy',
];

export const TIPS = {
  /** A tip stays this long (s), and the next one waits this long after it. */
  showS: 14,
  gapS: 10,
  /** Thresholds that make them due. */
  heavyKg: 18,
  broomItems: 22,
  binShare: 0.6,
  impact: 25,
  closingS: 180,
  untidyKg: 150,
  /** Share of the refinery land's price in hand. */
  landShare: 0.6,
};
