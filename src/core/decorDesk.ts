import * as THREE from 'three';
import type { DecorField } from '../entities/decorField';
import type { DecorLandmarks } from '../entities/decorLandmarks';
import type { SiteThemes } from '../entities/siteThemes';
import type { ItemManager } from '../entities/items';
import type { FpsController } from '../player/fpsController';
import type { Soundscape } from '../audio/soundscape';
import type { DecorPlaced, GameState } from '../state/gameState';
import { ARCADE_S, DECOR_ITEMS, DRINK_KINDS, SEATS, type DecorKind } from '../data/decor';
import {
  applyTheme, buyDecor, buyLandmark, charm, charmRank, decorAngle, decorRect, moveDecor, nameSite, placeDecor, sellDecor, storeDecor, themeOf,
  toggleDecor, visitorRemark,
} from '../systems/decor';
import { fr } from '../i18n/fr';
import type { CommandBus } from './commands';

export interface DecorDeskDeps {
  state: GameState;
  commands: CommandBus;
  field: DecorField;
  landmarks: DecorLandmarks;
  themes: SiteThemes;
  items: ItemManager;
  player: FpsController;
  toast(text: string): void;
  sound(): Soundscape | null;
  /** After something was bought: saves in the evening, redraws the window. */
  bought(): void;
}

/** Orders about the decorations (GDD § 8.9): applies the rules, shows the result, and answers when one is used. */
export class DecorDesk {
  private rank = 0;
  private uses = 0;
  private visitors = 0;
  private playing: string | null = null;

  constructor(private readonly d: DecorDeskDeps) {
    const { state, commands, toast } = d, t = fr.decor;
    commands.register('buyDecor', (c) => {
      if (!buyDecor(state, c.kind)) return;
      toast(t.delivered(t.names[c.kind]));
      d.bought();
    });
    commands.register('sellDecor', (c) => {
      const refund = sellDecor(state, c.kind);
      if (refund <= 0) return;
      toast(t.sold(fr.eur0(refund)));
      d.bought();
    });
    commands.register('placeDecor', (c) => {
      const p = placeDecor(state, c.kind, c);
      if (p) this.settled(p);
    });
    commands.register('moveDecor', (c) => {
      if (moveDecor(state, c.decorId, c)) this.settled(state.decor.placed.find((p) => p.id === c.decorId)!);
    });
    commands.register('storeDecor', (c) => {
      const kind = storeDecor(state, c.decorId);
      if (!kind) return;
      toast(t.stored(t.names[kind]));
      this.changed();
    });
    commands.register('applyTheme', (c) => {
      const before = state.money;
      if (!applyTheme(state, c.group, c.option)) return;
      if (state.money < before) toast(t.themed(t.options[`${c.group}:${themeOf(state, c.group).id}`]));
      this.changed();
      d.bought();
    });
    commands.register('nameSite', (c) => {
      if (!nameSite(state, c.name)) return;
      toast(t.signed(state.decor.name || fr.site.name));
      this.changed();
      d.bought();
    });
    commands.register('buyLandmark', (c) => {
      if (!buyLandmark(state, c.landmark)) return;
      toast(t.builtToast(t.names[c.landmark]));
      this.changed();
      d.bought();
    });
    commands.register('useDecor', (c) => {
      const p = state.decor.placed.find((o) => o.id === c.decorId);
      if (p) this.use(p);
    });
  }

  /** The world as the state says. */
  sync(): void {
    const { state, field, landmarks, themes } = this.d;
    field.sync(state);
    landmarks.sync(state);
    themes.sync(state);
    field.screen.best = state.decor.best;
    this.rank = charmRank(charm(state)).rank;
  }

  private changed(): void {
    const was = this.rank;
    this.sync();
    if (this.rank <= was) return;
    this.d.toast(fr.decor.rankUp(fr.decor.ranks[this.rank]));
    this.d.sound()?.fanfare('small');
  }

  /** One was put down: loose items that lay there are pushed out of it. */
  private settled(p: DecorPlaced): void {
    const r = decorRect(p.kind, p), m = 0.35;
    for (const it of this.d.items.all()) {
      const at = it.body.translation();
      if (at.x < r.x0 - 0.1 || at.x > r.x1 + 0.1 || at.z < r.z0 - 0.1 || at.z > r.z1 + 0.1 || at.y > 2) continue;
      const out = [at.x - r.x0, r.x1 - at.x, at.z - r.z0, r.z1 - at.z], side = out.indexOf(Math.min(...out));
      it.body.setTranslation({
        x: side === 0 ? r.x0 - m : side === 1 ? r.x1 + m : at.x, y: at.y + 0.1, z: side === 2 ? r.z0 - m : side === 3 ? r.z1 + m : at.z,
      }, true);
    }
    this.changed();
  }

  private use(p: DecorPlaced): void {
    const { state, player, field, toast } = this.d, t = fr.decor.used, at = { x: p.x, y: 1, z: p.z };
    const say = (list: string[]) => toast(list[this.uses++ % list.length]);
    const sound = this.d.sound();
    switch (DECOR_ITEMS[p.kind].use) {
      case 'sit': {
        const s = SEATS[p.kind]!, a = decorAngle(p.rot);
        const eye = new THREE.Vector3(s.x, s.y, s.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
        player.sit({ x: p.x + eye.x, y: eye.y, z: p.z + eye.z }, a + s.yaw);
        break;
      }
      case 'drink': sound?.decor(p.kind === 'coffee' ? 'coffee' : 'can', at); say(t[p.kind as (typeof DRINK_KINDS)[number]]); break;
      case 'pet': field.wake(p.id); sound?.decor('cat', at); say(t.catBasket); break;
      case 'honk': sound?.decor('honk', { ...at, y: 2.5 }); break;
      case 'toggle': toggleDecor(state, p.id); sound?.decor('switch', at); this.sync(); break;
      case 'play':
        if (field.screen.busy) return;
        field.screen.play(ARCADE_S);
        this.playing = p.id;
        sound?.decor('arcade', { ...at, y: 1.3 });
        break;
      default:
    }
  }

  /** Per frame, while the game runs: the end of a game on the arcade machine. */
  update(): void {
    const { state, field, toast } = this.d;
    if (!this.playing || field.screen.busy) return;
    const p = state.decor.placed.find((o) => o.id === this.playing), score = field.screen.score;
    this.playing = null;
    if (score > state.decor.best) state.decor.best = field.screen.best = score;
    toast(fr.decor.used.play(score.toLocaleString('fr-FR'), state.decor.best.toLocaleString('fr-FR')));
    if (p) this.d.sound()?.decor('win', { x: p.x, y: 1.3, z: p.z });
  }

  /** A client leaves: now and then they say what they liked. */
  onVisitor(): void {
    const what = visitorRemark(this.d.state, ++this.visitors);
    if (what) this.d.toast(fr.decor.remark(fr.decor.remarks[what as DecorKind]));
  }
}
