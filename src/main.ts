import * as THREE from 'three';
import { ITEMS } from './data/items';
import { settleRound } from './physics/settle';
import { Renderer } from './render/renderer';
import { PhysicsWorld } from './physics/physicsWorld';
import { Input } from './core/input';
import { GameLoop } from './core/loop';
import { CommandBus, LOCAL_PLAYER_ID } from './core/commands';
import { EventBus, type GameEvents } from './core/events';
import { Session } from './core/session';
import { DevTools } from './core/devTools';
import { WeighbridgeDisplay } from './entities/weighbridge';
import { Entrance } from './entities/entrance';
import { ReceptionDesk } from './core/receptionDesk';
import { takeTip } from './systems/tips';
import { FpsController } from './player/fpsController';
import { CarrySystem } from './player/carry';
import { buildYard } from './entities/yard';
import { ItemManager } from './entities/items';
import { ContainerSystem } from './entities/containers';
import { Traffic } from './entities/traffic';
import { Untangler } from './entities/untangle';
import { Breakage } from './entities/breakage';
import { crushPremium, rewardBreak } from './systems/composites';
import { OfficePc } from './entities/officePc';
import { BinField } from './entities/bins';
import { LayoutTool } from './player/layoutTool';
import { DropContainers } from './entities/dropContainers';
import { DecorField } from './entities/decorField';
import { DecorLandmarks } from './entities/decorLandmarks';
import { SiteThemes } from './entities/siteThemes';
import { DecorTool } from './player/decorTool';
import { DecorDesk } from './core/decorDesk';
import { LANDMARKS, type DecorKind, type LandmarkId } from './data/decor';
import { Billboard } from './entities/billboard';
import { Broom } from './player/broom';
import { Sledgehammer } from './player/sledgehammer';
import { Hands } from './player/hands';
import { MachineField } from './entities/machines';
import { DockMarkings } from './entities/dock2';
import { openDocks } from './systems/docks';
import { levelOf, nextJob } from './systems/team';
import { ConveyorSystem } from './entities/conveyors';
import { MACHINES } from './data/machines';
import { CrusherSystem } from './entities/crushers';
import { crusherKg } from './systems/crusher';
import { linePrompt } from './ui/linePrompt';
import type { RobotJob } from './data/robots';
import { buildDemoLine } from './systems/demoLine';
import { dropPile } from './entities/spawn';
import { Hud } from './ui/hud';
import { HudBar } from './ui/hudBar';
import { Reticle } from './ui/reticle';
import { Popups } from './ui/popups';
import { Screens } from './ui/screens';
import { DebugPanel } from './ui/debugPanel';
import { Soundscape } from './audio/soundscape';
import { RobotSystem } from './entities/robots';
import { RobotGarage } from './entities/robotBay';
import { Refinery } from './entities/refinery';
import { MetalLine } from './entities/metalLine';
import { MetalCart } from './player/metalCart';
import { FACTORY } from './data/factory';
import { FactoryDesk } from './core/factoryDesk';
import { cartKg, factoryKg, storeCapacity } from './systems/factory';
import { extractorLinks } from './systems/metalFlow';
import { Dust } from './render/dust';
import { Debris } from './render/debris';
import { Progression } from './core/progression';
import { HandRun } from './player/handRun';
import { Marks } from './entities/marks';
import { Showcase } from './entities/showcase';
import { addXp, levelInfo, playerPerks } from './systems/progress';
import { pickWeighted } from './systems/rng';
import { FINDS, type FindId } from './data/finds';
import type { WeatherId } from './data/look';
import { createInitialState } from './state/gameState';
import { LANDFILL_ID } from './systems/containers';
import { drawLot } from './systems/lots';
import { WORLD } from './data/world';
import { PLAYER } from './data/player';
import { PHYSICS } from './data/physics';
import { fr } from './i18n/fr';

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;
  const uiRoot = document.getElementById('ui')!;

  const state = createInitialState();
  const physics = await PhysicsWorld.create();
  const renderer = new Renderer(app);
  const input = new Input(renderer.canvas);
  const commands = new CommandBus();
  const events = new EventBus<GameEvents>();

  const yard = buildYard(renderer.scene, physics);
  renderer.aoHidden.push(...yard.aoHidden);
  renderer.aoPartial.push(...yard.aoPartial);
  const items = new ItemManager(renderer.scene, physics);
  const player = new FpsController(physics, input);
  const carry = new CarrySystem(physics, items, player, input, commands);
  const untangler = new Untangler(physics, items, carry.isHeld);
  const binField = new BinField(renderer.scene, physics, state);
  const containers = new ContainerSystem(renderer.scene, items, carry, state, events, binField);
  const billboard = new Billboard(renderer.scene);
  const docks = new DockMarkings(renderer.scene);
  const decorField = new DecorField(renderer.scene, physics);
  const landmarks = new DecorLandmarks(renderer.scene, physics);
  renderer.aoHidden.push(...decorField.aoHidden, ...landmarks.aoHidden);
  const machineField = new MachineField(renderer.scene, physics);
  const conveyors = new ConveyorSystem(items, carry.isHeld);
  const dust = new Dust(renderer.scene);
  const refinery = new Refinery(renderer.scene, physics, yard.containers, (p, k) => dust.spawn(p, k));
  renderer.aoHidden.push(...refinery.aoHidden);
  const debris = new Debris(renderer.scene);
  renderer.aoHidden.push(...debris.objects);
  const crushers = new CrusherSystem({
    scene: renderer.scene, items, conveyors, debris, isHeld: (it) => carry.isHeld(it) || robots.isCarried(it.id), dust: (p, k) => dust.spawn(p, k), onTaken: (id) => conveyors.onTaken?.(id),
    onCrushed: (id, at) => popups.spawn(new THREE.Vector3(at.x, at.y, at.z), `+${fr.eur0(crushPremium(state, ITEMS[id]))}`, 'good', true),
  });
  const robots = new RobotSystem(renderer.scene, physics, items, state, new RobotGarage(renderer.scene, physics), carry.isHeld,
    () => player.position, (p) => hudBarRef?.toast(fr.team.levelUp(p.name, levelOf(p))));
  renderer.aoHidden.push(robots.aoHidden);
  const metalLine = new MetalLine(state, items, conveyors, carry.isHeld, () => containers.markDirty());
  const cart = new MetalCart(renderer.scene, physics, player, state, commands, input, () => robots.sync());
  /** Rebuilds the machines that changed; items where a piece now stands are lifted onto it. */
  const syncMachines = () => {
    const changed = machineField.syncFromState(state);
    conveyors.setMachines(state);
    crushers.sync(state);
    metalLine.sync();
    robots.sync();
    for (const m of changed) conveyors.clearFootprint(m);
  };
  let hudBarRef: HudBar | null = null;
  const layout = new LayoutTool(renderer.scene, physics, input, player, binField, machineField, state, commands, (toast) => {
    syncMachines();
    if (toast) hudBarRef?.toast(toast);
  });
  // A crusher put away: what it held lies where it stood.
  layout.onSpill = (ids, m) => {
    dropPile(items, ids, { x: m.x, z: m.z, w: 3, d: 3 });
    hudBarRef?.toast(fr.line.spilled(ids.length));
  };
  const traffic = new Traffic(renderer.scene, items);
  const drops = new DropContainers(renderer.scene, physics, items);
  drops.syncPads(state);
  // Mass lying in each unloading zone (with a small margin): a vehicle won't unload on a saturated zone.
  const zoneKg = () => {
    const zones = openDocks(state).map((d) => d.zone), kg = zones.map(() => 0);
    for (const it of items.all()) {
      const p = it.body.translation();
      zones.forEach((z, i) => {
        if (Math.abs(p.x - z.x) <= z.w / 2 + 0.5 && Math.abs(p.z - z.z) <= z.d / 2 + 0.5 && p.y < 3) kg[i] += it.def.massKg;
      });
    }
    return kg;
  };
  // All the waste still on the site (the day's goal): every item still in the world is unsorted, but the refinery's bales.
  const wasteKg = () => {
    let kg = crusherKg(state);
    // A rare find left on the ground is not waste: it does not fail the day.
    for (const it of items.all()) if (!it.def.find && !it.def.bale) kg += it.def.massKg;
    return kg;
  };

  let sound: Soundscape | null = null;
  /** Stopped by Échap (or by leaving the page). Windows of the working day do not stop the game. */
  let paused = false;
  const play = () => { sound?.unlock(); paused = false; input.capture(); };
  const pause = () => { paused = true; input.stopCapture(); };
  const hud = new Hud(uiRoot, play, {
    get: () => sound?.engine.settings ?? { volume: 1, muted: false },
    setVolume: (v) => sound?.engine.setVolume(v),
  });
  const hudBar = new HudBar(uiRoot);
  hudBarRef = hudBar;
  // Échap: the browser frees the pointer, which pauses; again to resume. Windows handle their own Échap.
  input.onLockChange((locked) => {
    if (locked) paused = false;
    else if (!screens.isOpen && state.phase === 'work') pause();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat || screens.isOpen || state.phase !== 'work' || !input.escapeCanResume) return;
    if (paused) play();
    else pause();
  });
  const reticle = new Reticle(uiRoot);
  const popups = new Popups(uiRoot);
  const screens = new Screens(uiRoot);

  let progress: Progression | null = null;
  let desk: ReceptionDesk | null = null;
  let decorDesk: DecorDesk | null = null;
  let factoryDesk: FactoryDesk | null = null;
  const syncWorld = () => {
    binField.syncFromState(state);
    containers.resync();
    billboard.sync(state);
    docks.sync(state);
    drops.syncPads(state);
    syncMachines();
    refinery.sync(state);
    cart.sync();
    decorDesk?.sync();
    progress?.sync();
  };
  const session = new Session(state, {
    items, containers, traffic, bins: binField, drops, isHeld: carry.isHeld, zoneKg, wasteKg,
    robotLive: (id) => {
      const r = robots.info(id);
      return r && { status: fr.robots.status[r.status], limit: r.limit ? fr.team.limits[r.limit] : null, busy: r.busy };
    },
    syncCrew: (bought) => {
      robots.sync();
      if (bought) robots.welcome(bought);
    },
    robotOrdered: (id) => robots.acknowledge(id),
    screens, hudBar, commands, play,
    dropHeld: () => commands.dispatch({ type: 'release', playerId: LOCAL_PLAYER_ID }),
    syncWorld: () => syncWorld(),
    onSale: (rec) => progress?.onSale(rec),
    onBegin: () => progress?.begin(),
    onClientServed: () => { progress?.onClientServed(); decorDesk?.onVisitor(); },
    decor: {
      buy: (kind) => commands.dispatch({ type: 'buyDecor', playerId: LOCAL_PLAYER_ID, kind }),
      sell: (kind) => commands.dispatch({ type: 'sellDecor', playerId: LOCAL_PLAYER_ID, kind }),
      place: (kind) => { screens.hide(); play(); useTool(null); decorTool.start(kind); },
      theme: (group, option) => commands.dispatch({ type: 'applyTheme', playerId: LOCAL_PLAYER_ID, group, option }),
      landmark: (landmark) => commands.dispatch({ type: 'buyLandmark', playerId: LOCAL_PLAYER_ID, landmark }),
      name: (name) => commands.dispatch({ type: 'nameSite', playerId: LOCAL_PLAYER_ID, name }),
      picture: (id) => (id in LANDMARKS ? landmarks.picture(id as LandmarkId) : decorField.picture(id as DecorKind)),
    },
    onGate: (r, what) => desk?.onGate(r, what),
    factory: () => factoryDesk!.handlers(),
    onMorning: (made) => factoryDesk?.onMorning(made),
    installSkill: (skill) => commands.dispatch({ type: 'installSkill', playerId: LOCAL_PLAYER_ID, skill }),
    acceptContract: (contractId) => commands.dispatch({ type: 'acceptContract', playerId: LOCAL_PLAYER_ID, contractId }),
  });

  const decorTool = new DecorTool(renderer.scene, physics, input, player, decorField, state, commands, (t) => hudBar.toast(t));

  renderer.aoHidden.push(...dust.objects);
  events.on('containerFull', (e) => popups.spawn(e.position, e.containerId === LANDFILL_ID ? fr.toast.landfillFull : fr.toast.binFull, 'bad'));

  const dev = new DevTools({
    state, session, items, player, screens,
    dropHeld: () => commands.dispatch({ type: 'release', playerId: LOCAL_PLAYER_ID }),
    syncWorld, resume: play,
  });
  // Reception at the entrance (GDD § 4.6).
  desk = new ReceptionDesk(uiRoot, {
    state, input, commands, traffic, hudBar, zoneKg, sound: () => sound, feet: () => player.position,
    bridge: new WeighbridgeDisplay(renderer.scene, physics), entrance: new Entrance(renderer.scene, physics),
  });
  factoryDesk = new FactoryDesk({
    state, commands, input, refinery, cart, fed: () => metalLine.takeEvents(), syncWorld: () => syncWorld(), hudBar, popups, sound: () => sound, binsChanged: () => containers.markDirty(),
    bought: () => session.bought(), redraw: () => session.redraw(), onXp: (xp) => hudBar.xpGain(xp),
  });
  const debug = new DebugPanel(uiRoot, {
    toggleAo: () => { renderer.aoEnabled = !renderer.aoEnabled; },
    addMoney: () => { state.money += 1000; },
    spawnLot: () => dropPile(items, drawLot('ferraille', 300, state), WORLD.unloadingZone),
    spawnClient: () => session.debugClient(),
    endDay: () => session.endDay(true),
    addXp: () => { addXp(state, 500); progress?.sync(); },
    spawnFind: () => {
      const p = player.position, yaw = player.yaw;
      const id = pickWeighted(state, Object.fromEntries(FINDS.map((f) => [f.id, 1])) as Record<FindId, number>);
      items.spawn(id, new THREE.Vector3(p.x - Math.sin(yaw) * 2, 1.2, p.z - Math.cos(yaw) * 2), new THREE.Quaternion());
    },
    nextWeather: () => {
      const all: WeatherId[] = ['clear', 'cloudy', 'rain', 'mist'];
      state.today.weather = all[(all.indexOf(state.today.weather) + 1) % all.length];
    },
    demoLine: () => {
      buildDemoLine(state);
      binField.syncFromState(state);
      containers.resync();
      syncMachines();
    },
  });

  // Office computer: look at the screen, click or press E.
  const pc = new OfficePc(renderer.scene);
  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  const nearOffice = () => {
    player.eyePosition(eye);
    player.lookDirection(look);
    return pc.isAimed(eye, look);
  };

  /** What the layout tool lets the player do, for the prompt. */
  const layoutPrompt = (): string => {
    const mm = layout.movingMachine;
    if (!mm) return fr.layout.moving;
    const linked = mm.linked ? `✓ ${fr.machines.linked} · ` : '';
    if (mm.kind === 'receiver') return mm.valid ? fr.machines.placingReceiver(mm.isNew) : fr.machines.receiverBlocked;
    return `${linked}${mm.isNew ? fr.machines.placing(MACHINES[mm.kind].mirrorable) : fr.machines.moving(MACHINES[mm.kind].mirrorable)}`;
  };
  const aimedPrompt = (): string => {
    const m = layout.aimedMachine;
    if (m) return linePrompt(m, conveyors.status(m.id), conveyors.chuteFull(m.id), conveyors.traffic(m.id), metalLine.outlet(m.id));
    return fr.layout.pick;
  };

  // Robots in the field (GDD § 8.7): E gives the aimed one its next mission, G calls it; E on an item sends a follower.
  commands.register('robotFetch', (c) => robots.mark(c.itemId, true));
  const lastJob = new Map<string, RobotJob>();
  const talkToRobots = (free: boolean): string | null => {
    if (!free || state.phase !== 'work' || carry.heldItem || layout.isActive) return null;
    player.eyePosition(eye);
    player.lookDirection(look);
    const playerId = LOCAL_PLAYER_ID, p = robots.aimedAt(eye, look, player.playerCollider);
    if (p) {
      const follows = p.job === 'follow', info = robots.info(p.id)!;
      const job = input.wasPressed('KeyE') ? nextJob(state, p) : input.wasPressed('KeyG') ? (follows ? lastJob.get(p.id) ?? 'all' : 'follow') : null;
      if (job === 'follow') lastJob.set(p.id, p.job);
      if (job) commands.dispatch({ type: 'robotOrder', playerId, robotId: p.id, job });
      return fr.robots.prompt(p.name, fr.robots.status[info.status], fr.team.jobs[p.job], follows);
    }
    const helper = carry.aimed && robots.helperFor(carry.aimed);
    if (!helper || !carry.aimed) return null;
    if (input.wasPressed('KeyE')) commands.dispatch({ type: 'robotFetch', playerId, itemId: carry.aimed.id });
    return fr.robots.promptItem(helper.name);
  };

  /** Safety net: speed limits on loose items, and whatever fell through the world comes back to the yard. */
  const rescueFallen = () => {
    const f = WORLD.fallReset;
    if (player.position.y < f.playerY) player.teleport(PLAYER.spawn.x, PLAYER.spawn.y, PLAYER.spawn.z);
    for (const it of items.all()) {
      const b = it.body;
      if (b.isSleeping()) continue;
      // Speed limits: an item squeezed out of a pile does not fly off.
      const v = b.linvel(), w = b.angvel();
      const sv = Math.hypot(v.x, v.y, v.z), sw = Math.hypot(w.x, w.y, w.z);
      if (it.def.angularDamping) it.slowS = carry.isHeld(it) ? 0 : settleRound(b, it.slowS ?? 0, PHYSICS.fixedDt);
      if (sv > PHYSICS.maxItemSpeed) { const k = PHYSICS.maxItemSpeed / sv; b.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true); }
      if (sw > PHYSICS.maxItemSpin) { const k = PHYSICS.maxItemSpin / sw; b.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true); }
      if (b.translation().y > f.itemY) continue;
      if (carry.heldItem === it) commands.dispatch({ type: 'release', playerId: LOCAL_PLAYER_ID });
      const z = WORLD.unloadingZone;
      it.body.setTranslation({ x: z.x + (Math.random() - 0.5) * z.w * 0.5, y: f.itemDropY, z: z.z + (Math.random() - 0.5) * z.d * 0.5 }, true);
      it.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      it.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  };

  let fps = 60;
  const broom = new Broom(physics, renderer.scene, player, input);
  const hands = new Hands(renderer.scene, renderer.camera, player);
  decorDesk = new DecorDesk({
    state, commands, field: decorField, landmarks, items, player,
    themes: new SiteThemes({ arms: (c) => hands.setPaint(c), bins: (f) => binField.setFinish(f) }),
    toast: (t) => hudBar.toast(t), sound: () => sound, bought: () => session.bought(),
  });
  decorDesk.sync();
  const gripTop = new THREE.Vector3(), gripLow = new THREE.Vector3(), gripRight = new THREE.Vector3(), gripLeft = new THREE.Vector3();
  /** The player drives the robot. */
  const playing = () => input.isLocked && !paused && !screens.isOpen;
  /** The day goes on (also behind a window, or while the pointer comes back). */
  const running = () => state.phase === 'work' && !paused && !screens.stopsGame;
  sound = new Soundscape({
    state, items, carry, player, broom, conveyors, crushers, traffic, robots, commands, camera: renderer.camera,
    onHeavyImpact: (p, k) => dust.spawn(p, k),
  });
  const run = new HandRun();
  // Composite items: the sledgehammer (T) breaks them, a hard throw only cracks them (GDD § 5.6).
  const breakage = new Breakage({
    items, isHeld: carry.isHeld,
    inContainer: (p) => containers.isInside(p),
    onHit: (e) => {
      sound?.crash(e.crash, e.effect === 'broken', e.position);
      dust.spawn(e.position, e.effect === 'broken' ? 1 : 0.4);
      run.refresh();
      if (e.effect !== 'broken') return popups.spawn(e.position, fr.composite[e.effect], 'neutral', true);
      const { xp, eur } = rewardBreak(state, e.def, e.clean);
      hudBar.xpGain(xp);
      popups.spawn(e.position, (e.clean ? fr.composite.clean : fr.composite.broken)(String(Math.round(xp)), fr.eur0(eur)), 'good', true);
    },
  });
  const hammer = new Sledgehammer({
    physics, player, input, items, breakage, debris, state,
    onSwing: (k) => sound?.hammerSwing(k),
    onStruck: (s) => {
      if (s.kind === 'air') return;
      sound?.hammerHit(s.kind === 'item' ? (s.item?.def.composite ? 'composite' : 'item') : s.kind, s.blow.charge, hammer.tier === 'hydraulic', s.point);
      if (s.blow.perfect && s.item && s.breaks[0] && s.breaks[0].effect !== 'broken') popups.spawn(s.point, fr.hammer.perfect, 'good');
      if (s.kind === 'ground' || hammer.tier === 'hydraulic') dust.spawn(s.point, 0.3 + 0.6 * s.blow.charge);
    },
    // Knocked into the right bin, it counts like a throw.
    onKnock: (it) => run.onLetGo(it, true, player.position),
  }, renderer.camera);
  /** Hammer (T) and broom (R): one tool at a time, and nothing in hand. */
  const useTool = (tool: 'broom' | 'hammer' | null) => {
    if (tool && cart.held) commands.dispatch({ type: 'dropCart', playerId: LOCAL_PLAYER_ID });
    if (tool && carry.heldItem) commands.dispatch({ type: 'release', playerId: LOCAL_PLAYER_ID });
    if (broom.active !== (tool === 'broom') && broom.active) broom.toggle();
    if (hammer.active !== (tool === 'hammer') && hammer.active) { hammer.toggle(); sound?.tool(); }
    if (tool === 'broom' && !broom.active) broom.toggle();
    if (tool === 'hammer' && !hammer.active) { hammer.toggle(); sound?.tool(); }
  };
  conveyors.onTaken = (id) => { run.forget(id); breakage.forget(id); };
  robots.onTaken = (id) => run.forget(id);
  const marks = new Marks(renderer.scene, items);
  renderer.aoHidden.push(...marks.objects);
  const showcase = new Showcase(renderer.scene, physics, items);
  screens.findPicture = (id) => showcase.picture(id);
  progress = new Progression({
    state, events, commands, carry, player, items, run, sound, hudBar, popups, reticle,
    pulseBin: (id) => binField.pulse(id),
    onCollection: () => showcase.sync(state),
    refreshScreen: () => session.refreshScreen(),
  });
  const letGo = carry.onLetGo;
  carry.onLetGo = (item, thrown) => { letGo?.(item, thrown); breakage.onLetGo(item, thrown); robots.mark(item.id, false); };
  hudBar.onToast = () => sound?.toast();
  hud.refreshVolume();
  let screenWasOpen = false;
  let liveT = 0;
  let wasCleared = false;
  const loop = new GameLoop({
    fixedUpdate(dt) {
      if (!running()) return;
      cart.fixedUpdate(dt);
      player.fixedUpdate(dt);
      carry.fixedUpdate(dt);
      broom.fixedUpdate(dt);
      conveyors.fixedUpdate(dt);
      metalLine.fixedUpdate(dt);
      crushers.fixedUpdate(dt);
      robots.fixedUpdate(dt);
      untangler.fixedUpdate(dt);
      breakage.beforeStep();
      physics.step();
      breakage.afterStep(dt);
      if (breakage.busy || hammer.swing.busy || carry.heldItem?.def.composite) run.hold(dt);
      rescueFallen();
      sound?.fixedUpdate(dt);
      containers.fixedUpdate(dt);
      session.fixedUpdate(dt);
      factoryDesk?.fixedUpdate(dt);
      progress?.fixedUpdate(dt);
    },
    render(frameDt, alpha) {
      if (input.wasPressed('F3')) debug.toggle();
      const isPlaying = playing(), isRunning = running();
      if (screens.isOpen) input.stopCapture();
      // A window opened with something in hand: it is put down.
      if (screens.isOpen && isRunning && carry.heldItem) commands.dispatch({ type: 'release', playerId: LOCAL_PLAYER_ID });
      // Windows show the day going on.
      liveT += frameDt;
      if (isRunning && screens.isOpen && liveT > 1 && !screens.isBusy) { liveT = 0; session.refreshScreen(); }
      if (isPlaying) player.frameUpdate(frameDt);
      else player.frameUpdate(0);
      physics.syncMeshes();
      player.applyToCamera(renderer.camera, alpha);
      // Broom (R), sledgehammer (T): no grabbing or moving bins with a tool out.
      if (isPlaying && !layout.isActive && !decorTool.isActive) {
        if (input.wasPressed('KeyR')) useTool(broom.active ? null : 'broom');
        else if (input.wasPressed('KeyT')) useTool(hammer.active ? null : 'hammer');
      }
      // A window opened, or something else in hand: the cart stays there.
      if (cart.held && (screens.isOpen || state.phase !== 'work' || carry.heldItem || player.seated)) commands.dispatch({ type: 'dropCart', playerId: LOCAL_PLAYER_ID });
      const tool = broom.active || hammer.active || cart.held;
      // Reception first: while its card is open, the digits are its own.
      traffic.viewer.copy(renderer.camera.position);
      const deskPrompt = desk?.frameUpdate(isRunning ? frameDt : 0, isPlaying && state.phase === 'work' && !layout.isActive && !decorTool.isActive, renderer.camera) ?? null;
      if (isPlaying && !tool && !decorTool.isActive) layout.frameUpdate(state.phase === 'work' && !carry.heldItem);
      else layout.cancel();
      if (isPlaying && !tool && !layout.isActive) {
        if (player.seated && input.wasPressed('KeyE')) player.standUp();
        else decorTool.frameUpdate(state.phase === 'work' && !carry.heldItem && !player.seated, !deskPrompt && !nearOffice());
      } else decorTool.rest();
      if (isPlaying && !layout.isActive && !decorTool.isActive && !tool) carry.frameUpdate(renderer.camera, frameDt);
      else carry.aimed = null; // Nothing is aimed at with a tool out: no stale target.
      broom.frameUpdate(renderer.camera, frameDt);
      hammer.frameUpdate(renderer.camera, isRunning ? frameDt : 0, isPlaying);
      if (isRunning) {
        machineField.frameUpdate(frameDt, (id) => {
          const floor = conveyors.floorMoving(id);
          const out = metalLine.outlet(id) ? state.machines.find((m) => m.id === id) : undefined;
          if (out) return { status: metalLine.status(out), moving: false, floor, busy: metalLine.busy(id), reach: metalLine.outlet(id)!.reach };
          return { status: conveyors.status(id), moving: conveyors.moving(id), floor, busy: crushers.busy(id) };
        });
      }
      crushers.frameUpdate(isRunning ? frameDt : 0);
      robots.frameUpdate(isRunning ? frameDt : 0);
      hands.update({
        held: carry.heldItem,
        broom: broom.grips(gripTop, gripLow) ? { top: gripTop, low: gripLow } : null,
        hammer: hammer.grips(gripRight, gripLeft) || cart.grips(renderer.camera, gripRight, gripLeft) ? { right: gripRight, left: gripLeft } : null,
      }, frameDt);

      const canUseOffice = isPlaying && state.phase === 'work' && !layout.isActive && !decorTool.isActive && nearOffice();
      const robotPrompt = talkToRobots(isPlaying && !canUseOffice && !tool && !deskPrompt && !decorTool.isActive && !player.seated);
      if (isPlaying) { player.eyePosition(eye); player.lookDirection(look); }
      const factoryPrompt = factoryDesk?.frameUpdate(isPlaying && state.phase === 'work' && !layout.isActive && !decorTool.isActive && !player.seated, eye, look) ?? null;
      const cartPrompt = cart.frameUpdate(isPlaying && state.phase === 'work' && !canUseOffice && !deskPrompt && !layout.isActive && !decorTool.isActive && !broom.active && !hammer.active && !carry.heldItem && !carry.aimed && !player.seated, eye, look);
      cart.update(frameDt);
      hudBar.setPrompt(
        layout.isActive ? layoutPrompt() : decorTool.isActive || player.seated ? decorTool.prompt()
          : canUseOffice ? fr.office.prompt : deskPrompt ? deskPrompt : cartPrompt ? cartPrompt : factoryPrompt ? factoryPrompt
            : robotPrompt ? robotPrompt : layout.aimed && !carry.aimed ? aimedPrompt() : carry.aimed ? null : hammer.active ? (!hammer.target && hammer.learning ? fr.hammer.prompt : null) : decorTool.prompt(),
      );
      if (canUseOffice && (input.wasPressed('KeyE') || (input.wasButtonPressed(0) && !carry.heldItem && !tool))) session.openOffice();
      // Tablet (bought): the office screen from anywhere.
      else if (isPlaying && state.phase === 'work' && !layout.isActive && !decorTool.isActive && state.upgrades.tablet > 0 && input.wasPressed('Tab')) session.openOffice();
      if (isPlaying && state.phase === 'work' && !layout.isActive && !decorTool.isActive) {
        if (input.wasPressed('KeyC')) session.openRobot();
        if (input.wasPressed('KeyH')) screens.showLogbook(state, () => { screens.hide(); play(); });
        if (input.wasPressed('F2')) dev.open();
        if (input.wasPressed('KeyE') && !canUseOffice && progress?.findInHand) commands.dispatch({ type: 'keepFind', playerId: LOCAL_PLAYER_ID });
        if (input.wasPressed('KeyV')) {
          const r = playerPerks(state).scannerM;
          if (r <= 0) hudBar.toast(fr.sort.noScanner);
          else if (marks.scan(player.position, r)) sound?.scan();
          else hudBar.toast(fr.sort.scanWait);
        }
      }
      marks.frameUpdate(isRunning ? frameDt : 0, isPlaying ? progress?.tutorialTarget() ?? null : null);
      pc.update(state, frameDt);
      drops.update(state, carry.isHeld, frameDt);

      containers.frameUpdate();
      popups.update(renderer.camera, frameDt);
      dust.update(isRunning ? frameDt : 0);
      debris.update(isRunning ? frameDt : 0);
      binField.frameUpdate(frameDt);
      // Sound: M mutes; windows open and close; the day's goal gets its stamp.
      if (input.wasPressed('KeyM') && sound) {
        hudBar.toast(sound.engine.toggleMute() ? fr.sound.muted : fr.sound.on);
        hud.refreshVolume();
      }
      if (screens.isOpen !== screenWasOpen) {
        screenWasOpen = screens.isOpen;
        sound?.screen(screenWasOpen);
      }
      const cleared = state.phase === 'work' && state.ledger.clearedAtMin !== null;
      if (cleared && !wasCleared) hudBar.banner(fr.goal.bannerTitle, fr.goal.bannerSub);
      wasCleared = cleared;
      sound?.frameUpdate(frameDt, isRunning);
      hud.update(isPlaying, paused || state.phase !== 'work', screens.isOpen);
      hudBar.setVisible(state.phase === 'work' && !paused && !screens.isOpen);
      hudBar.update(state, zoneKg(), wasteKg());
      hudBar.updateProgress(state, run.current, run.comboLeft);
      hudBar.updateHelp(state, isPlaying ? frameDt : 0, () => (isPlaying ? takeTip(state, {
        heldKg: carry.heldItem?.def.massKg ?? 0, findNear: !!progress?.findInHand,
        compositeNear: !!(carry.heldItem ?? carry.aimed ?? hammer.target)?.def.composite, items: items.count, wasteKg: wasteKg(), zoneKg: zoneKg(),
      }) : null));
      const mm = layout.movingMachine;
      hudBar.updateHotbar(state, mm?.isNew ? mm.kind : null);
      const struck = hammer.target;
      const melt = factoryDesk?.gauge ?? null;
      reticle.updateGauge(isPlaying ? melt?.heat ?? carry.throwChargeLevel ?? hammer.swing.charge : null, melt ? melt.right : hammer.swing.perfect, melt ? FACTORY.pour : null);
      reticle.update((carry.aimed ?? struck)?.def ?? null, carry.heldItem?.def ?? null, isPlaying,
        hammer.active ? { tier: hammer.tier, damage: struck ? breakage.damageOf(struck.id) : 0, hint: hammer.learning } : null);
      renderer.setAtmosphere(state.clockMin, state.today.weather, frameDt);
      yard.update(frameDt, renderer.atmosphere, player.position, traffic.farLaneBusy);
      decorField.update(frameDt, renderer.atmosphere, state);
      landmarks.update(frameDt, renderer.atmosphere);
      refinery.update(isRunning ? frameDt : 0, state, renderer.atmosphere, factoryDesk?.takeEvents() ?? []);
      sound?.refinery(factoryDesk?.nearestRunning(player.position) ?? null, isRunning);
      if (isRunning) decorDesk?.update();
      renderer.render();

      if (frameDt > 0) fps += (1 / frameDt - fps) * 0.05;
      debug.update({
        fps,
        activeBodies: physics.activeCount,
        totalBodies: physics.dynamicCount,
        voices: sound?.voices ?? 0,
        robots: fr.debug.robotStats(robots.count, robots.working, robots.rescues),
        items: items.count,
        held: carry.heldItem ? fr.items[carry.heldItem.def.id] : '—',
        money: state.money,
        position: player.position,
        grounded: player.grounded,
        progress: fr.debug.progressStats(levelInfo(state.player.xp).level, state.player.xp, run.current),
        fixes: fr.debug.fixStats(untangler.active, input.mouse.dropped),
        line: fr.debug.lineStats(conveyors.pieceCount, conveyors.stats.carried, conveyors.stats.ejected, conveyors.stats.jams),
        factory: fr.debug.factoryStats(factoryKg(state), storeCapacity(state), state.ledger.factory.sales, state.ledger.factory.energy, extractorLinks(state).length, cartKg(state)),
      });
      input.endFrame();
    },
  });

  session.boot();
  loop.start();

  if (import.meta.env.DEV) {
    (window as unknown as { __game: unknown }).__game = {
      state, physics, player, input, renderer, items, carry, broom, hammer, debris, hands, machineField, conveyors, crushers, syncMachines, commands, reticle, containers, events, session, traffic, zoneKg, screens, binField, layout, drops, billboard, sound, dust, hudBar, robots, progress, run, marks, showcase, metalLine, cart, untangler, breakage, dev, desk, loop, decorField, landmarks, decorTool, decorDesk, refinery, factoryDesk,
    };
  }
}

bootstrap().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f66;padding:20px">${String(err)}</pre>`);
});
