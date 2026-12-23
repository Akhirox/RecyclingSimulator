import type { MaterialId } from './materials';
import type { WeatherId } from './look';

/** What makes a day different (GDD § 3.6): one event at most, announced the evening before. */

export type DayEventId =
  | 'copperRush' | 'aluRush' | 'steelRush' | 'springCleaning' | 'fleaMarket' | 'landfillTax' | 'inspection' | 'quietDay';

export interface DayEventDef {
  id: DayEventId;
  weight: number;
  fromDay: number;
  /** Price factor per material. */
  price?: Partial<Record<MaterialId, number>>;
  /** Clients added to the day. */
  clients?: number;
  /** Factor on entry fees, on the landfill cost, on the chance of a rare find. */
  fee?: number;
  landfill?: number;
  finds?: number;
  /** Bonus (€) if the day ends with no more sorting errors than this. */
  inspection?: { maxErrors: number; bonus: number };
}

export const DAY_EVENTS: DayEventDef[] = [
  { id: 'copperRush', weight: 3, fromDay: 3, price: { copper: 1.5 } },
  { id: 'aluRush', weight: 3, fromDay: 2, price: { aluminium: 1.6 } },
  { id: 'steelRush', weight: 3, fromDay: 2, price: { steel: 1.7 } },
  { id: 'springCleaning', weight: 3, fromDay: 4, clients: 2, fee: 1.25 },
  { id: 'fleaMarket', weight: 2, fromDay: 3, finds: 3 },
  { id: 'landfillTax', weight: 2, fromDay: 5, landfill: 1.5, fee: 1.15 },
  { id: 'inspection', weight: 3, fromDay: 3, inspection: { maxErrors: 2, bonus: 120 } },
  { id: 'quietDay', weight: 2, fromDay: 4, clients: -1, fee: 1.1 },
];

/** Chance that a day has an event. */
export const EVENT_CHANCE = 0.55;

/** Weather of the day (look only, except the wet ground): weights. */
export const WEATHER_WEIGHTS: Record<WeatherId, number> = { clear: 55, cloudy: 22, rain: 15, mist: 8 };
/** The first days are always clear. */
export const CLEAR_DAYS = 2;
