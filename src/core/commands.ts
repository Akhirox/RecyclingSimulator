import type { UpgradeId } from '../data/shop';
import type { MaterialId } from '../data/materials';
import type { GateAnswer } from '../systems/reception';
import type { MachineKind } from '../data/machines';
import type { SkillId } from '../data/progress';
import type { DecorKind, LandmarkId, ThemeGroup } from '../data/decor';
import type { RobotFocus, RobotJob } from '../data/robots';
import type { FactoryItem, Metal, PlantId, Product } from '../data/factory';
import type { RobotUpgradeId, TeamMode, TeamPriority } from '../data/team';

/**
 * Single entry point for player actions (GDD § 11). In solo, commands are executed locally;
 * for the future coop, clients will send them to the host, which is authoritative.
 */
export type Command =
  | { type: 'grab'; playerId: number; itemId: number }
  | { type: 'release'; playerId: number }
  | { type: 'throw'; playerId: number; charge: number }
  | { type: 'rotateHeld'; playerId: number; steps: number }
  | { type: 'sellBin'; playerId: number; binId: string }
  | { type: 'moveBin'; playerId: number; binId: string; x: number; z: number; rot: number }
  | { type: 'buyUpgrade'; playerId: number; upgrade: UpgradeId; material?: MaterialId }
  | { type: 'buyMachine'; playerId: number; kind: MachineKind }
  | { type: 'moveMachine'; playerId: number; machineId: string; x: number; z: number; rot: number; mirror: boolean }
  | { type: 'placeMachine'; playerId: number; kind: MachineKind; x: number; z: number; rot: number; mirror: boolean }
  | { type: 'storeMachine'; playerId: number; machineId: string }
  | { type: 'sellStock'; playerId: number; kind: MachineKind }
  | { type: 'setSorter'; playerId: number; machineId: string }
  | { type: 'setOverflow'; playerId: number; machineId: string }
  | { type: 'setSplitter'; playerId: number; machineId: string }
  | { type: 'toggleMachine'; playerId: number; machineId: string }
  | { type: 'stopLine'; playerId: number; machineId: string; stopped: boolean }
  | { type: 'upgradeMachine'; playerId: number; machineId: string }
  | { type: 'upgradeLine'; playerId: number; machineId: string }
  | { type: 'buyRobot'; playerId: number }
  | { type: 'sellRobot'; playerId: number; robotId: string }
  | { type: 'robotOrder'; playerId: number; robotId: string; name?: string; job?: RobotJob; focus?: RobotFocus }
  | { type: 'robotOrderAll'; playerId: number; robotId: string }
  | { type: 'robotUpgrade'; playerId: number; robotId: string; upgrade: RobotUpgradeId }
  | { type: 'robotFetch'; playerId: number; itemId: number }
  | { type: 'teamOrder'; playerId: number; mode?: TeamMode; priority?: TeamPriority }
  | { type: 'pauseCollection'; playerId: number; paused: boolean }
  | { type: 'placeOrder'; playerId: number; offerId: string }
  | { type: 'installSkill'; playerId: number; skill: SkillId }
  | { type: 'acceptContract'; playerId: number; contractId: string }
  | { type: 'keepFind'; playerId: number }
  | { type: 'answerWeighing'; playerId: number; bill: boolean }
  | { type: 'buyDecor'; playerId: number; kind: DecorKind }
  | { type: 'sellDecor'; playerId: number; kind: DecorKind }
  | { type: 'placeDecor'; playerId: number; kind: DecorKind; x: number; z: number; rot: number }
  | { type: 'moveDecor'; playerId: number; decorId: string; x: number; z: number; rot: number }
  | { type: 'storeDecor'; playerId: number; decorId: string }
  | { type: 'useDecor'; playerId: number; decorId: string }
  | { type: 'applyTheme'; playerId: number; group: ThemeGroup; option: string }
  | { type: 'nameSite'; playerId: number; name: string }
  | { type: 'buyLandmark'; playerId: number; landmark: LandmarkId }
  | { type: 'greetClient'; playerId: number; requestId: string }
  | { type: 'askClient'; playerId: number; requestId: string }
  | { type: 'answerClient'; playerId: number; requestId: string; answer: GateAnswer }
  | { type: 'buyFactory'; playerId: number; item: FactoryItem }
  | { type: 'shipProduct'; playerId: number; stage: Product; metal: Metal }
  | { type: 'shipReady'; playerId: number }
  | { type: 'deliverOrder'; playerId: number; orderId: string }
  /** Refinery workshop: switched on or off, or (with a metal) made to take that metal or leave it. */
  | { type: 'setPlant'; playerId: number; plant: PlantId; metal?: Metal }
  | { type: 'setFeed'; playerId: number; metal: Metal }
  /** The drone goes for this metal once its bin is filled to this share. */
  | { type: 'setDrone'; playerId: number; metal: Metal; at: number }
  | { type: 'takeCart'; playerId: number }
  | { type: 'dropCart'; playerId: number }
  | { type: 'loadCart'; playerId: number; binId: string }
  | { type: 'emptyCart'; playerId: number }
  | { type: 'autoShip'; playerId: number; on: boolean }
  | { type: 'pour'; playerId: number }
  | { type: 'endDay'; playerId: number };

export type CommandType = Command['type'];
type Handler<T extends CommandType> = (cmd: Extract<Command, { type: T }>) => void;

/** Watches commands (sound, feedback): called before the handler, may return a callback run after it. */
export type CommandObserver = (cmd: Command) => (() => void) | void;

export class CommandBus {
  private handlers = new Map<CommandType, (cmd: Command) => void>();
  private observers: CommandObserver[] = [];

  observe(fn: CommandObserver): void {
    this.observers.push(fn);
  }

  register<T extends CommandType>(type: T, handler: Handler<T>): void {
    this.handlers.set(type, handler as unknown as (cmd: Command) => void);
  }

  dispatch(cmd: Command): void {
    const h = this.handlers.get(cmd.type);
    if (!h) {
      console.warn(`No handler for command ${cmd.type}`);
      return;
    }
    const after = this.observers.map((o) => o(cmd));
    h(cmd);
    for (const a of after) a?.();
  }
}

/** Local player id (solo). */
export const LOCAL_PLAYER_ID = 0;
