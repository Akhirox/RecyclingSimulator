import { COMBO, GRADE, MILESTONES, SKILLS, SKILL_EFFECT, TUTORIAL, XP, type Grade, type MilestoneDef, type SkillId, type StatId, type TutorialStep } from '../data/progress';
import { CARRY } from '../data/carry';
import type { GameState, Ledger } from '../state/gameState';
import type { MaterialId } from '../data/materials';

/** The player's progression (GDD § 9.1): experience, levels, modules, challenges, day grade. Pure rules. */

/** XP to go from `level` to the next. */
export function xpForLevel(level: number): number {
  return Math.round((XP.first * Math.pow(level, XP.power)) / 10) * 10;
}

/** XP that gives, on today's curve, the level (and the way to the next) that `xp` gave on the first one. */
export function convertOldXp(xp: number): number {
  const C = XP.oldCurve;
  let level = 1, left = xp, need = C.first;
  while (left >= need) {
    left -= need;
    level++;
    need = Math.round(C.first * Math.pow(C.growth, level - 1));
  }
  let out = (left / need) * xpForLevel(level);
  for (let l = 1; l < level; l++) out += xpForLevel(l);
  return Math.floor(out);
}

export interface LevelInfo {
  level: number;
  /** XP into this level, and what the level takes. */
  into: number;
  need: number;
}

export function levelInfo(xp: number): LevelInfo {
  let level = 1, left = xp, need = xpForLevel(1);
  while (left >= need) {
    left -= need;
    level++;
    need = xpForLevel(level);
  }
  return { level, into: left, need };
}

export function skillLevel(state: GameState, id: SkillId): number {
  return state.player.skills[id] ?? 0;
}

/** Modules still to install: one per level gained. */
export function skillPoints(state: GameState): number {
  const used = Object.values(state.player.skills).reduce((a, n) => a + (n ?? 0), 0);
  const total = SKILLS.reduce((a, s) => a + s.maxLevel, 0);
  return Math.max(0, Math.min(total, levelInfo(state.player.xp).level - 1) - used);
}

export function canInstall(state: GameState, id: SkillId): boolean {
  const def = SKILLS.find((s) => s.id === id)!;
  return skillPoints(state) > 0 && skillLevel(state, id) < def.maxLevel && levelInfo(state.player.xp).level >= def.fromLevel;
}

export function installSkill(state: GameState, id: SkillId): boolean {
  if (!canInstall(state, id)) return false;
  state.player.skills[id] = skillLevel(state, id) + 1;
  return true;
}

/** Whether some module can be installed right now. */
export function canInstallAny(state: GameState): boolean {
  return SKILLS.some((s) => canInstall(state, s.id));
}

/** Gives XP (rounded). Returns what was given. */
export function addXp(state: GameState, xp: number): number {
  const n = Math.max(0, Math.round(xp));
  state.player.xp += n;
  state.ledger.xp += n;
  return n;
}

export function bumpStat(state: GameState, id: StatId, by: number): void {
  state.player.stats[id] += by;
}

export function raiseStat(state: GameState, id: StatId, value: number): void {
  state.player.stats[id] = Math.max(state.player.stats[id], value);
}

/** Challenges just reached: marks them and pays them. Call it now and then. */
export function collectMilestones(state: GameState): MilestoneDef[] {
  const out: MilestoneDef[] = [];
  for (const m of MILESTONES) {
    if (state.player.stats[m.stat] < m.target || state.player.milestones.includes(m.id)) continue;
    state.player.milestones.push(m.id);
    state.money += m.eur;
    state.ledger.bonuses += m.eur;
    addXp(state, m.xp);
    out.push(m);
  }
  return out;
}

export function comboWindowS(state: GameState): number {
  return COMBO.windowS + SKILL_EFFECT.rhythmS * skillLevel(state, 'rhythm');
}

export interface HandSort {
  material: MaterialId;
  kg: number;
  /** Right deposits in a row, this one included. */
  combo: number;
  /** How far it was thrown from (m), 0 if dropped. */
  throwM: number;
  sheltered: boolean;
}

export interface HandSortReward {
  xp: number;
  /** Cash bonus for the combo tier reached with this item (€), 0 otherwise. */
  comboEur: number;
  longThrow: boolean;
}

/** The player sorted an item right by hand: experience, counters, combo bonus. */
export function rewardHandSort(state: GameState, s: HandSort): HandSortReward {
  const st = state.player.stats, L = state.ledger;
  st.sorted++;
  st.sortedKg += s.kg;
  if (s.material === 'waste') st.wasteSorted++;
  raiseStat(state, 'bestCombo', s.combo);
  raiseStat(state, 'bestThrow', Math.floor(s.throwM * 10) / 10);
  L.handSorted++;
  L.combo = Math.max(L.combo, s.combo);
  const longThrow = s.throwM >= XP.longThrowM;
  const factor = Math.min(XP.comboMax, 1 + XP.comboStep * (s.combo - 1)) * (s.sheltered ? XP.shelterFactor : 1);
  const xp = addXp(state, (XP.itemBase + XP.itemPerKg * s.kg + (longThrow ? XP.longThrowPerM * s.throwM : 0)) * factor);
  let comboEur = 0;
  if (s.combo > 0 && s.combo % COMBO.every === 0) {
    comboEur = COMBO.bonusEur * Math.min(COMBO.maxTier, s.combo / COMBO.every);
    state.money += comboEur;
    L.bonuses += comboEur;
  }
  for (const c of state.contracts.active) if (c.kind === 'handSort' && c.done < c.target) c.done++;
  return { xp, comboEur, longThrow };
}

/** Score of a day → grade. `leftMin`: game minutes left when the site was cleared. */
export function dayGrade(cleared: boolean, ledger: Ledger, leftMin: number): Grade {
  const r = ledger.recycling;
  // Errors as a share of the clients' items (about 9 kg each).
  const items = Math.max(1, r.totalKg / 9);
  const accuracy = r.totalKg > 0 ? Math.max(0, 1 - r.errors / items / GRADE.errorShareZero) : 0;
  const score = (cleared ? GRADE.cleared : 0) + GRADE.accuracy * accuracy
    + (cleared ? GRADE.early * Math.min(1, leftMin / GRADE.earlyFullMin) : 0);
  return GRADE.steps.find((g) => score >= g.min)!.grade;
}

export function gradeXp(grade: Grade): number {
  return GRADE.steps.find((g) => g.grade === grade)!.xp;
}

/** What the modules change in the player's body (applied by the player code). */
export interface PlayerPerks {
  force: number;
  speed: number;
  reach: number;
  /** Items held at once besides the first. */
  cluster: number;
  /** Heavy-load slowdown removed (0..1). */
  lighten: number;
  scannerM: number;
}

export function playerPerks(state: GameState): PlayerPerks {
  const lv = (id: SkillId) => skillLevel(state, id);
  const E = SKILL_EFFECT;
  return {
    force: 1 + E.armsForce * lv('arms'),
    speed: 1 + E.legsSpeed * lv('legs'),
    reach: CARRY.reach + E.reachM * lv('reach'),
    cluster: E.clusterItems * lv('cluster'),
    lighten: E.armsSlowdown * lv('arms'),
    scannerM: lv('scanner') > 0 ? E.scannerBaseM + E.scannerStepM * (lv('scanner') - 1) : 0,
  };
}

/** Current guided step, or null once done. */
export function tutorialStep(state: GameState): TutorialStep | null {
  return TUTORIAL.steps[state.player.tutorial] ?? null;
}

/** Validates the current guided step if it is `step`. Returns whether the whole guide just ended, or null if not that step. */
export function completeTutorial(state: GameState, step: TutorialStep): { finished: boolean } | null {
  if (tutorialStep(state) !== step) return null;
  state.player.tutorial++;
  addXp(state, TUTORIAL.xp);
  const finished = tutorialStep(state) === null;
  if (finished) {
    state.money += TUTORIAL.giftEur;
    state.ledger.bonuses += TUTORIAL.giftEur;
  }
  return { finished };
}
