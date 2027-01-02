// The game on the client: brings network, prediction, camera and drawing together in every frame.

import { Hint, Mode } from '../../../shared/actions.ts';
import { Button, Kind, LIFE_DAYS, MOVE } from '../../../shared/constants.ts';
import type { Tree } from '../../../shared/lineage.ts';
import { type Body, wishFrom } from '../../../shared/move.ts';
import { Flag, type NetInput, type SelfState } from '../../../shared/protocol.ts';
import { Hit, type World } from '../../../shared/world.ts';
import type { Crew } from '../bee/crew.ts';
import { stats } from '../engine/gl.ts';
import { clamp, damp, smooth, V3, wrapPi } from '../engine/math.ts';
import { Pipeline, type PostFx } from '../engine/pipeline.ts';
import { Governor, type Quality } from '../engine/quality.ts';
import { NO_LESSON } from '../i18n/index.ts';
import type { Net, Sample } from '../net/net.ts';
import { settings } from '../ui/store.ts';
import { Effects } from '../world/effects.ts';
import { Scene, type Weather } from '../world/scene.ts';
import { Ambient } from './ambient.ts';
import { Assist } from './assist.ts';
import { measureFrames } from './benchmark.ts';
import { ChaseCam } from './camera.ts';
import { Chat } from './chat.ts';
import { Cobweb } from './cobweb.ts';
import { contactShadows } from './contact-shadows.ts';
import { Family } from './family.ts';
import { FlightCheck } from './flight-check.ts';
import { Friends, type Question } from './friends.ts';
import { FullFlowers } from './full-flowers.ts';
import { Ghost } from './ghost.ts';
import { Glades } from './glades.ts';
import { Goals } from './goals.ts';
import { Guide } from './guide.ts';
import { Hatching } from './hatching.ts';
import { Impacts } from './impacts.ts';
import { Input } from './input.ts';
import { Lamp } from './lamp.ts';
import { animalGlow, axisDistance, type OtherBody, Others } from './others.ts';
import { OwnBody } from './own-body.ts';
import { Party } from './party.ts';
import { isAnimal, relativeSize } from './pose.ts';
import { Predictor } from './predict.ts';
import { isCarried, Ride } from './ride.ts';
import { Scent } from './scent.ts';
import { pixelRatio } from './seat.ts';
import { Signs } from './signs.ts';
import { Sleepers } from './sleepers.ts';
import { Smell } from './smell.ts';
import { Storm } from './storm.ts';
import { Surge } from './surge.ts';
import { Swarm } from './swarm.ts';
import { Threats } from './threat.ts';
import { Together } from './together.ts';
import { Trails } from './trails.ts';
import { Twig } from './twig.ts';
import { Warmth } from './warmth.ts';
import { WayArrows } from './way-arrows.ts';
import { turnToEntrance } from './way-out.ts';
import { Wrestle } from './wrestle.ts';

/** What the game knows of the lineage of the player, see shared/lineage.ts. */
interface Kin {
  level: number;
  points: number;
  /** of the side that is played */
  tree: Tree;
  /** What the player wears, see packStyle(). */
  style: number;
}

/** Work that is done at a cell of the comb: the chosen cell glows. */
const CELL_HINTS = new Set<number>([
  Hint.take,
  Hint.loot,
  Hint.eat,
  Hint.eatPollen,
  Hint.storeNectar,
  Hint.storePollen,
  Hint.clean,
  Hint.feedLarva,
  Hint.build,
  Hint.ripen,
  Hint.cool,
  Hint.repair,
  Hint.royal,
  Hint.uncap,
  Hint.draw,
]);
/** Health below which the heartbeat is heard and the picture loses its colours. */
const LOW_HEALTH = 40;
/** The waiting time of the dash rises by more than this when a dash begins (s). */
const DASH_START_RISE = 0.4;
/** Decorative bees in the hive, by quality; outside flies a quarter of that number. */
const AMBIENT_WALKERS: Record<string, number> = { high: 60, mid: 40 };
const FEW_AMBIENT_WALKERS = 18;
const AMBIENT_RANGE = 60;
/** Body temperatures between which ice covers more and more of the picture (°C), and how much a night of frost shows. */
const CHILLED = [24, 11] as const;
const FROST_NIGHT = 0.3;
/** Below this speed the view does not turn into the direction of flight. */
const MIN_FOLLOW_SPEED = 14;

const hit = new Hit();
const wish: number[] = [0, 0, 0];

export class GameClient {
  canvas: HTMLCanvasElement;
  quality: Quality;
  crew: Crew;
  world: World;
  net: Net;
  predictor: Predictor;
  input: Input;
  cam = new ChaseCam();
  pipeline: Pipeline;
  scene: Scene;
  resolutionGovernor = new Governor();
  readonly party: Party;
  readonly friends: Friends;
  readonly together: Together;
  readonly family: Family;
  readonly goals: Goals;
  readonly chat: Chat;
  readonly storm: Storm;
  readonly surge: Surge;
  /** Whether the player can fly, and the press of the fly key that waits until then. */
  readonly flight = new FlightCheck();
  /** What leads to the goal where no mark does. */
  readonly smell = new Smell();
  guide: Guide;
  threats: Threats;
  assist: Assist;
  effects: Effects;
  readonly others: Others;
  readonly impacts: Impacts;
  readonly own: OwnBody;
  readonly hatching: Hatching;
  readonly ghost: Ghost;
  readonly wrestle = new Wrestle();
  /** Moves the player with the hornet it clings to or that holds it. */
  private readonly ride = new Ride();
  private readonly signs: Signs;
  /** Visibility of the arrows to the goal. */
  readonly wayArrows = new WayArrows();
  private readonly glades = new Glades();
  private readonly trails = new Trails(this);
  private readonly lamp = new Lamp(this);
  private readonly scent = new Scent(this);
  private readonly cobweb = new Cobweb(this);
  private readonly twig: Twig;
  private readonly warmth: Warmth;
  private readonly fullFlowers = new FullFlowers(this);
  private readonly ambient: Ambient;
  /** The members of the family who are not here. */
  readonly sleepers = new Sleepers(this);
  /** The bees that move out with the old queen. */
  private readonly swarm: Swarm;

  /** Seconds since the start. */
  time = 0;
  joined = false;
  weather: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 4, windZ: 2, snow: 0 };
  /** Bee vision is switched on, and its strength on the screen. */
  visionOn = false;
  vision = 0;
  /** Red edge of the screen after an injury, 0..1. */
  hurt = 0;
  shakeOn = true;
  /** Resolution factor of the settings. */
  res = 1;
  fx: PostFx = { vision: 0, hurt: 0, sat: 1.06, vignette: 0.5, tint: [1, 1, 1], interior: 0, bloom: 1 };
  /** Size of the last frame in CSS pixels, for projections. */
  view = { w: 1, h: 1 };

  /** Abilities of the player, number of those still to choose, and tasks completed in a row. */
  perks: string[] = [];
  picks = 0;
  streak = 0;
  kin: Kin = { level: 0, points: 0, tree: {}, style: 0 };
  /** Share of the way to the next ability, 1 when there is none left. */
  nextAbility = 1;
  /** Length of this life in days of a bee. */
  lifeDays = LIFE_DAYS;

  onFrame: (dt: number) => void = () => {};
  /** Heartbeat at low health; the strength is 0..1. */
  onBeat: (strength: number) => void = () => {};
  /** The player has started a dash. */
  onDash: () => void = () => {};

  /** For tests: how often the drawn player has moved further than its speed allows. */
  jumps = 0;
  private readonly lastPosition = new V3();
  /** Measured speed of the drawn player. */
  private readonly motion = new V3();
  /** Waiting time of the dash in the last frame. */
  private lastDash = 0;
  /** Progress of the heartbeat, 0..1. */
  private beatPhase = 0;

  constructor(canvas: HTMLCanvasElement, q: Quality, crew: Crew, world: World, net: Net) {
    this.canvas = canvas;
    this.quality = q;
    this.crew = crew;
    this.world = world;
    this.net = net;
    this.predictor = new Predictor(world);
    this.input = new Input(canvas);
    this.pipeline = new Pipeline(q);
    this.scene = new Scene(world, q, Date.now() / 1000);
    this.party = new Party(net);
    this.friends = new Friends(net);
    this.together = new Together(net);
    this.family = new Family(net);
    this.goals = new Goals(net);
    this.chat = new Chat(net);
    this.storm = new Storm(net);
    this.surge = new Surge(this);
    // these three listen to messages before the game does
    this.guide = new Guide(world, net, this.party, (id) => this.seen(id));
    this.threats = new Threats(this);
    this.assist = new Assist(this);
    this.effects = new Effects(q.heroLod > 1);
    this.others = new Others(this);
    this.impacts = new Impacts(this);
    this.own = new OwnBody(this);
    this.hatching = new Hatching(world);
    this.ghost = new Ghost(this);
    this.signs = new Signs(this);
    const walkers = AMBIENT_WALKERS[q.name] ?? FEW_AMBIENT_WALKERS;
    this.ambient = new Ambient(crew, world, walkers, Math.round(walkers / 4));
    this.swarm = new Swarm(this);
    this.warmth = new Warmth(this);
    this.twig = new Twig(this);
    this.listenToState();
    this.listenToHazards();
    this.listenToFights();
  }

  // ---- messages ----

  private listenToState() {
    const { net, scene } = this;
    net.onSelf = (self) => {
      this.own.follow(self);
      this.predictor.reconcile(self);
    };
    net.onFlower = () => {
      scene.flowerBytes = net.flowers;
      scene.flowers.dirty = true;
    };
    net.onComb = () => {
      scene.combBytes = net.comb;
      scene.comb.dirty = true;
    };
    net.listen('me', ({ perks, trait, picks, streak, next, kin, pts, tree, style, days }) => {
      this.perks = [...(perks ?? []), ...(trait ? [trait] : [])];
      this.picks = picks ?? 0;
      this.streak = streak ?? 0;
      this.nextAbility = next;
      this.kin = { level: kin, points: pts, tree, style };
      this.lifeDays = days;
    });
    net.listen('wx', (weather) => {
      this.weather = weather;
    });
    net.listen('col', ({ snow, storey, growth }) => {
      this.scene.drift = snow;
      this.scene.nest = { storey, growth };
    });
  }

  private listenToHazards() {
    const { net, impacts } = this;
    const { critters } = this.scene;
    net.listen('hz', ({ webs, spray }) => {
      critters.activeWebs = webs.slice();
      critters.isSpraying = !!spray;
    });
    net.listen('web', ({ i: index, on }) => {
      const isPlayerCaught = on >= 2;
      if (isPlayerCaught) impacts.shake(0.6);
      else critters.activeWebs[index] = on;
    });
    let sprayTimer = 0;
    net.listen('spray', ({ on, s: seconds }) => {
      clearTimeout(sprayTimer);
      if (!on) {
        critters.isSpraying = false;
        return;
      }
      sprayTimer = window.setTimeout(
        () => {
          critters.isSpraying = true;
        },
        (seconds ?? 0) * 1000,
      );
    });
  }

  private listenToFights() {
    const { net, impacts, cam } = this;
    net.listen('hurt', (report) => impacts.receive(report));
    net.listen('hit', (report) => impacts.deal(report));
    net.listen('grapple', ({ id }) => {
      this.wrestle.opponentId = id;
      impacts.shake(0.6);
    });
    net.listen('grabbed', () => {
      impacts.shake(1.2);
      if (this.shakeOn) cam.punch(0, -2.2, 1.6);
    });
    net.listen('dodge', () => {
      impacts.shake(0.5);
      const { x, y, z, vx, vy, vz, kind } = this.predictor.view;
      this.effects.burst('dust', x, y, z, -vx, 0.2 - vy, -vz, 1.3, relativeSize(kind));
    });
    net.listen('aim', () => {
      if (this.shakeOn) cam.punch(0, 0, -0.5);
    });
    for (const name of ['fed', 'groomed', 'saved'] as const) net.listen(name, () => this.celebrate('heal'));
    net.listen('done', () => this.celebrate('done'));
    net.listen('level', () => this.celebrate('level'));
  }

  private celebrate(effect: 'heal' | 'done' | 'level') {
    const { x, y, z, kind } = this.predictor.view;
    if (this.predictor.ready) this.effects.burst(effect, x, y, z, 0, 1, 0, 1, relativeSize(kind));
  }

  // ---- state ----

  has(perk: string) {
    return this.perks.includes(perk);
  }

  get self() {
    return this.net.self;
  }

  /** Enters a new body. The server decides in which direction it looks. */
  start(yaw = 0) {
    this.joined = true;
    this.predictor.reset();
    this.cam.snap();
    this.others.clear();
    this.own.reset();
    this.impacts.reset();
    this.input.enabled = true;
    this.input.yaw = yaw;
    this.input.pitch = -0.12;
    this.hurt = 0;
  }

  stop() {
    this.joined = false;
    this.input.enabled = false;
    this.predictor.reset();
  }

  /** Place of a point of the world on the screen in CSS pixels, or null. */
  project(x: number, y: number, z: number) {
    return this.cam.cam.project(x, y, z, this.view.w, this.view.h);
  }

  /** Another player waits for an answer. */
  get question(): Question | null {
    return this.party.invitation ?? this.together.question ?? this.friends.question ?? this.family.question;
  }

  /** Where another bee or animal is drawn. */
  seen(id: number) {
    return this.others.get(id)?.state ?? null;
  }

  get count() {
    return this.others.size;
  }

  positions() {
    const positions: Record<number, number[]> = {};
    for (const [id, { state }] of this.others.entries()) positions[id] = [state.x, state.y, state.z];
    return positions;
  }

  /** Puts a foot on the real surface: writes position and normal to `out`. */
  ground = (x: number, y: number, z: number, out: number[]) => {
    this.world.nearest(x, y, z, hit);
    out[0] = x - hit.nx * hit.d;
    out[1] = y - hit.ny * hit.d;
    out[2] = z - hit.nz * hit.d;
    out[3] = hit.nx;
    out[4] = hit.ny;
    out[5] = hit.nz;
  };

  /** Glow at the edge of an animal. The scripts that take pictures switch it off here. */
  rim(body: OtherBody): number[] | undefined {
    return animalGlow(this, body);
  }

  // ---- frame ----

  frame(dt: number) {
    const { net, predictor, input, crew, scene, world, others } = this;
    this.time += dt;
    input.poll(dt);
    if (predictor.ready) {
      this.turnView(predictor.body, dt);
      const { duty } = this.guide;
      const isFirstFlight = duty?.k === 'exit' && duty.step !== NO_LESSON;
      if (isFirstFlight && predictor.body.kind === Kind.bee) turnToEntrance(this.input, predictor.body, this.world, dt);
    }
    net.measure(performance.now());
    this.watchDash();
    this.others.beginFrame(dt);
    this.movePlayer(dt);

    const player = predictor.view;
    const { self } = net;
    const inside = Math.max(world.inHive(player.x, player.y, player.z), world.inNest(player.x, player.y, player.z));
    this.vision += ((this.visionOn ? 1 : 0) - this.vision) * damp(6, dt);
    scene.tick(dt, net.now(), this.weather, inside);
    this.resizeCanvas();
    if (predictor.ready && dt > 0) this.measureMotion(player, dt);

    const weakness = self && player.mode !== Mode.dead ? clamp((LOW_HEALTH - self.hp) / 32) : 0;
    const beat = this.heartbeat(dt, weakness);
    this.hurt = Math.max(weakness * (0.2 + 0.22 * beat), this.hurt * Math.exp(-2.4 * dt));
    this.moveCamera(player, inside, dt);

    crew.begin(this.cam.cam, this.canvas.height);
    this.own.passTime(dt);
    scene.critters.begin(dt);
    if (self) this.updateAids(self, player, inside, dt);
    const isShown = self !== null && predictor.ready;
    const isRiding = isShown && isCarried(self);
    if (isShown && !isRiding) this.own.add(self, player, this.motion, inside, dt);
    this.surge.update(dt);
    this.storm.update(dt);
    this.effects.tick(dt, scene.wind, (x, z) => world.height(x, z));
    others.update(dt);
    this.trails.update(dt);
    this.lamp.update(dt, player);
    this.scent.update(dt, player);
    this.cobweb.update();
    if (isShown) this.warmth.update(dt, player);
    if (isRiding) {
      this.ride.settle(player, self, others.carrier);
      this.own.add(self, player, this.motion, inside, dt);
    }
    this.ghost.update(dt);
    this.hatching.addOthers(others.all());
    scene.comb.openCells = this.hatching.openCells;
    others.addAnimals(dt);
    this.glades.update(dt, others.animals, player, this.guide.duty?.k ?? '');
    scene.glades = this.glades.list;
    others.addCargo(player, !!self && (self.flags & Flag.cargo) !== 0, dt);
    this.twig.update(dt, player);
    scene.critters.end();
    this.addAmbientBees(player, inside, dt);
    if (inside > 0.02) scene.blobs = contactShadows(player, others, this.sleepers.list, this.cam.cam.pos);
    others.forgetGone();
    crew.finish();

    this.impacts.passTime(dt);
    stats.calls = 0;
    stats.tris = 0;
    this.signs.draw(inside < 0.5);
    if (inside < 0.5) this.fullFlowers.draw(dt);
    this.updatePostFx(player, weakness, beat, dt);
    this.freezePicture(self, dt);
    this.render(player, dt);
    this.onFrame(dt);
  }

  // ---- movement ----

  /**
   * On touch screens the game can be played with one thumb: while the right finger rests, a stick pushed aside also turns
   * the view. On a steep surface the surface decides about the view. In flight the view also turns into the direction
   * of flight by itself, but not when the bee flies backwards.
   */
  private turnView(body: Body, dt: number) {
    const { input } = this;
    if (input.lean) input.yaw -= input.lean * dt * (body.mode === Mode.fly ? 1 : smooth(0.6, 0.92, body.ny));
    const { follow } = settings;
    const speed = Math.hypot(body.vx, body.vz);
    const isFollowing =
      follow > 0 && body.mode === Mode.fly && input.secondsSinceLook > 0.5 && speed > MIN_FOLLOW_SPEED;
    if (!isFollowing) return;
    const turn = wrapPi(Math.atan2(-body.vx, -body.vz) - input.yaw);
    if (!(Math.abs(turn) < 2)) return;
    input.yaw = wrapPi(
      input.yaw +
        Math.sin(turn) *
          follow *
          1.5 *
          dt *
          smooth(MIN_FOLLOW_SPEED, 40, speed) *
          smooth(0.5, 1.1, input.secondsSinceLook),
    );
  }

  private watchDash() {
    const { predictor, effects, cam } = this;
    const dash = predictor.ready ? predictor.body.dash : 0;
    if (dash > this.lastDash + DASH_START_RISE && this.joined) {
      const { x, y, z, vx, vy, vz } = predictor.body;
      this.onDash();
      effects.burst('dust', x, y, z, -vx, -vy, -vz, 0.8, relativeSize(predictor.view.kind));
      if (this.shakeOn) cam.punch(0, 0, -0.7);
    }
    this.lastDash = dash;
  }

  private movePlayer(dt: number) {
    if (!this.joined) return;
    const { predictor, input, assist, net } = this;
    if (predictor.ready) assist.update(dt, predictor.body);
    this.flight.update(dt, predictor.ready ? net.self : null, predictor.body, input.buttons, this.scene.weather.rain);
    if (!input.enabled) this.flight.cancel();
    const readInput = () => {
      const { body } = predictor;
      const up = (input.buttons & Button.up ? 1 : 0) - (input.buttons & Button.down ? 1 : 0);
      wishFrom(body, input.forward, input.right, up, input.yaw, input.pitch, wish);
      const held = this.flight.isWaiting ? input.buttons | Button.up : input.buttons;
      const btn = assist.steer(wish, held, body, dt);
      if (net.self) this.own.watchAttack((btn & Button.attack) !== 0, net.self, body);
      return { wx: wish[0]!, wy: wish[1]!, wz: wish[2]!, yaw: input.yaw, pitch: input.pitch, btn };
    };
    predictor.update(dt, readInput, (step: NetInput) => net.input(step));
    this.wrestle.smooth(predictor.view, dt);
    this.hatching.update(predictor.view, net.self, dt);
    if (net.self) this.ride.update(predictor.view, net.self, this.others.carrier, dt);
  }

  private measureMotion({ x, y, z }: Body, dt: number) {
    const { lastPosition: last, motion } = this;
    const error = Math.hypot(x - last.x - motion.x * dt, y - last.y - motion.y * dt, z - last.z - motion.z * dt);
    if (error > 1.2 + 160 * dt * dt * 60) this.jumps++;
    motion.set((x - last.x) / dt, (y - last.y) / dt, (z - last.z) / dt);
    last.set(x, y, z);
  }

  // ---- picture ----

  private resizeCanvas() {
    const { canvas, view } = this;
    view.w = canvas.clientWidth || innerWidth;
    view.h = canvas.clientHeight || innerHeight;
    const scale = pixelRatio(this.quality.dpr) * this.resolutionGovernor.scale * this.res;
    const width = Math.round(view.w * scale);
    const height = Math.round(view.h * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.pipeline.resize(width, height);
  }

  private moveCamera(player: Body, inside: number, dt: number) {
    const { cam, canvas, crew } = this;
    const aspect = canvas.width / canvas.height;
    cam.update(player, this.input, dt, this.world, (MOVE[player.kind] ?? MOVE[0]!).scale, inside, aspect);
    crew.blind = cam.hide;
    cam.cam.aspect = aspect;
    cam.cam.update();
  }

  /** Task guide, enemies, and the cells that glow. */
  private updateAids(self: SelfState, player: Body, inside: number, dt: number) {
    const { scene, guide } = this;
    this.party.update(dt);
    this.friends.update(dt);
    this.together.update(dt);
    this.family.update(dt);
    guide.update(dt, player, inside > 0.5, self, this.input.yaw);
    this.smell.update(dt, guide.step, player, this.input.yaw, this.input.pitch);
    // in the hive the last stretch, with the target in sight, is a stage of its own
    const isBehindWax = !!guide.way?.corners.length;
    const { step, duty, wayOn } = guide;
    const stage = step?.target ? `${duty?.k}|${step.messageKey}|${isBehindWax}|${wayOn.count}` : '';
    this.wayArrows.update(dt, stage, settings.arrows, this.visionOn);
    this.threats.update(dt);
    scene.comb.wantedCell = (inside > 0.5 && step?.wantedCells) || [-1, 0, 0, -1];
    const onlyCell = step?.wantedCells ? undefined : step?.cell;
    scene.comb.selectedCell = CELL_HINTS.has(self.hint) ? self.hintTarget : (onlyCell ?? -1);
    const isInWeb = (self.flags & Flag.web) !== 0 && player.mode === Mode.held;
    if (isInWeb) scene.critters.pull = [player.x, player.y, player.z, 1];
  }

  /**
   * Decorative bees: on the combs around the player, in the corner of the family, and in front of the hive by day in the
   * warm seasons.
   */
  private addAmbientBees(player: Body, inside: number, dt: number) {
    const { scene, ambient, others, sleepers } = this;
    if (inside > 0.3 && player.kind !== Kind.hornet) {
      const nearby: Sample[] = [];
      for (const { kind, state } of others.all())
        if (!isAnimal(kind) && axisDistance(state, player) < AMBIENT_RANGE) nearby.push(state);
      sleepers.update(dt, player, nearby);
      ambient.inside(dt, this.time, player, nearby, scene.combBytes, sleepers.clearing);
    } else sleepers.list.length = 0;
    if (inside < 0.9) {
      const { season } = scene.calendar;
      const isWinter = season < 0.15 || season > 2.85;
      const activity = clamp((1 - scene.atmosphere.night * 1.6) * (1 - scene.weather.rain * 2) * (isWinter ? 0 : 1));
      ambient.outside(dt, this.time, activity, this.cam.cam.pos);
    }
    this.swarm.update(dt, inside < 0.9);
  }

  /** Double heartbeat 0..1, which becomes faster with the weakness of the player. */
  private heartbeat(dt: number, weakness: number) {
    if (weakness <= 0) {
      this.beatPhase = 0;
      return 0;
    }
    const seconds = 1.05 - 0.38 * weakness;
    const last = this.beatPhase;
    this.beatPhase = (last + dt / seconds) % 1;
    if (this.beatPhase < last || last === 0) this.onBeat(weakness);
    const pulse = (center: number, width: number) => Math.exp(-(((this.beatPhase - center) / width) ** 2));
    return pulse(0.06, 0.05) + 0.7 * pulse(0.27, 0.07);
  }

  private updatePostFx(player: Body, weakness: number, beat: number, dt: number) {
    const { fx, impacts, world } = this;
    fx.interior = world.inHive(player.x, player.y, player.z);
    // the eye gets used to the dark and amber hive
    const adaptation = fx.interior * 0.85;
    fx.tint = [1 - 0.05 * adaptation, 1 + 0.04 * adaptation, 1 + 0.26 * adaptation];
    fx.front = [this.storm.radius, this.storm.strength * (1 - fx.interior)];
    fx.vision = this.vision;
    fx.hurt = this.hurt;
    fx.sat = 1.06 - 0.42 * weakness;
    impacts.fadeJolt(dt);
    const [joltX, joltY, joltStrength] = impacts.jolt;
    fx.hit = [joltX, joltY, joltStrength, weakness * (0.12 + 0.6 * beat) * (this.shakeOn ? 1 : 0.5)];
  }

  /** Ice grows from the rim of the picture when the player gets cold, and a little in a night of frost. */
  private freezePicture(self: SelfState | null, dt: number) {
    const { fx, guide } = this;
    const isCold = self !== null && self.mode !== Mode.dead;
    const chill = isCold ? smooth(...CHILLED, self.heat) : 0;
    const frosty = guide.marks.get('event')?.icon === 'frost' ? FROST_NIGHT : 0;
    const frost = fx.frost ?? 0;
    fx.frost = frost + (Math.max(chill, frosty) - frost) * damp(0.9, dt);
  }

  private render(player: Body, dt: number) {
    const { scene, crew, pipeline, effects } = this;
    const { cam } = this.cam;
    const uniforms = scene.uniforms;
    const focus = new V3(player.x, player.y, player.z);
    uniforms.uShadowMap = pipeline.shadowTex;
    const size = (MOVE[player.kind] ?? MOVE[0]!).scale / 0.4;
    const [push, width] = grassGap(player.mode);
    scene.prepare(cam, focus, size, push * size, width * size, this.canvas.height, dt);
    pipeline.render(
      cam,
      scene.atmosphere,
      focus,
      this.time,
      scene.wind,
      {
        shadow: (lightVP, cascade, center, radius) => {
          crew.shadow(lightVP, center, radius);
          scene.shadow(lightVP, cascade, center, radius);
        },
        opaque: () => {
          crew.opaque(uniforms);
          scene.opaque(cam);
        },
        background: () => scene.background(cam),
        transparent: () => {
          scene.transparent(cam);
          crew.transparent(uniforms);
          effects.draw(cam);
        },
      },
      this.fx,
      scene.weather.rain,
    );
  }

  /** Measures the time of `frameCount` frames. */
  bench(frameCount: number) {
    return measureFrames(this, frameCount);
  }
}

const FLYING_GAP = [3.4, 1.5] as const;
const LYING_GAP = [4.9, 3.2] as const;
const STANDING_GAP = [1.1, 1] as const;
/** How far the grass bends away from the player, and how wide the gap is. */
function grassGap(mode: number) {
  if (mode === Mode.fly) return FLYING_GAP;
  return mode === Mode.down || mode === Mode.dead ? LYING_GAP : STANDING_GAP;
}
