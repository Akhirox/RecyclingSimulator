import type { VehicleKind } from './economy';

/** Reception at the entrance (GDD § 4.6): every client stops on the weighbridge and asks to come in. */

export type PersonaId = 'chatty' | 'rushed' | 'grumpy' | 'regular' | 'shy' | 'craftsman';

export interface Persona {
  /** How long they wait for an answer (s, real) on a quiet day. */
  patienceS: number;
  /** Voice: base pitch range (Hz) and syllables per second. */
  voiceHz: [number, number];
  syllables: number;
}

export const PERSONAS: Record<PersonaId, Persona> = {
  chatty: { patienceS: 46, voiceHz: [150, 235], syllables: 8.5 },
  regular: { patienceS: 46, voiceHz: [115, 200], syllables: 6.5 },
  shy: { patienceS: 42, voiceHz: [190, 260], syllables: 5.5 },
  craftsman: { patienceS: 34, voiceHz: [95, 140], syllables: 7 },
  grumpy: { patienceS: 30, voiceHz: [82, 118], syllables: 5.5 },
  rushed: { patienceS: 26, voiceHz: [140, 215], syllables: 10 },
};

/** Who drives what (relative weights). */
export const PERSONA_WEIGHTS: Record<VehicleKind, Partial<Record<PersonaId, number>>> = {
  car: { chatty: 4, regular: 4, shy: 3, rushed: 3, grumpy: 2 },
  carTrailer: { chatty: 3, regular: 4, shy: 2, rushed: 2, grumpy: 3, craftsman: 1 },
  van: { craftsman: 6, rushed: 3, regular: 2, chatty: 1 },
  pickup: { craftsman: 4, regular: 3, grumpy: 2, chatty: 2, shy: 1 },
  flatbed: { craftsman: 6, rushed: 2, regular: 3 },
  cargoTrike: { chatty: 5, regular: 3, shy: 2 },
  dumpTruck: { craftsman: 6, grumpy: 3, regular: 2 },
  hookTruck: { craftsman: 5, regular: 3, rushed: 2 },
};

export const RECEPTION = {
  /** The player talks to the driver from this close to their window (m, on the ground); the talk ends past `leaveM`. */
  reachM: 4.2,
  leaveM: 9,
  /** On the first day the clients wait this many times longer: the player is still learning. */
  firstDayPatience: 2,
  /** Each vehicle queuing behind makes the time go this much faster; once greeted, it goes at this rate. */
  hurryPerQueued: 0.5,
  greetedRate: 0.5,
  /** A greeting gives at least this much time to talk (s); a question costs this much. */
  greetMinS: 12,
  askCostS: 3,
  /** Mood: happy from this share of the patience left, cross under that one. */
  happyFrom: 0.5,
  crossUnder: 0.2,
  /** Tip (€) of a happy client let in by the player: one in `tipOneIn`. */
  tipEur: 5,
  tipOneIn: 3,
  /** Reputation: a warm welcome, a client who had to let themselves in, one refused for no good reason. */
  rep: { welcome: 0.3, selfIn: -0.5, refused: -2 },
  /** A question was needed to judge an odd weight: this share of the XP. */
  askedXp: 0.5,
  /** An ordered delivery is waved in after this long on the bridge (s). */
  waveS: 0.6,
  /** The reception robot takes this long to deal with a client (s). */
  agentS: 2.2,
  /** Keys ignored for this long after the card opens (s), so that one press does not greet and accept. */
  keyGuardS: 0.2,
  /** A driver's last words stay above the vehicle this long (s), and the wave lasts this long. */
  bubbleS: 3.2,
  waveArmS: 1.7,
};
