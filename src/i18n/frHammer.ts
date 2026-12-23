import type { HammerTier } from '../data/hammer';

/** Player-facing text of the composite items and the sledgehammer (GDD § 5.6). Part of `fr`. */
export const frHammer = {
  composite: {
    kind: 'Objet mixte',
    hint: 'T : sortir la masse pour le casser',
    binned: (kg: string) => `${kg} — objet mixte : à casser d'abord`,
    cracked: 'Fissuré',
    nearly: 'Presque cassé',
    broken: (xp: string, eur: string) => `Cassé ! +${eur} · +${xp} XP`,
    clean: (xp: string, eur: string) => `Casse nette ! +${eur} · +${xp} XP`,
  },
  hammer: {
    names: { basic: 'Masse', heavy: 'Masse lourde', hydraulic: 'Masse hydraulique' } as Record<HammerTier, string>,
    /** `n`: plain blows left. */
    left: (n: number) => (n === 1 ? 'Un coup suffit' : `Encore ${n} coups`),
    hint: 'Clic gauche : frapper · Clic droit maintenu : grand coup',
    prompt: 'Clic gauche : frapper · Clic droit maintenu : grand coup · T : ranger la masse',
    perfect: 'Coup parfait',
  },
};
