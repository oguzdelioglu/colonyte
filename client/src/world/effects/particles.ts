// Particles of the short effects: blows, blood, fluff, venom, healing, celebration.
import { clamp } from '../../engine/math.ts';
import { CREAM, GOLD, RED, type RGB } from './palette.ts';
import { Shape } from './shader.ts';

/** Most particles at the same time. When there are more, the oldest ones disappear. */
const CAPACITY = 460;
const CAPACITY_LOW = 180;

/** Distance above the ground at which a drop stays lying. */
const GROUND_OFFSET = 0.05;

/** Particles with at least this gravity land on the ground. */
const LANDING_GRAVITY = 10;

const BLOOD: RGB = [0.62, 0.27, 0.03];
const FLUFF: RGB = [0.5, 0.32, 0.1];

export interface Particle {
  shape: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  /** growth per second */
  growth: number;
  color: RGB;
  strength: number;
  /** opacity over the background; 0 is light only */
  cover: number;
  /** age and lifetime in seconds */
  age: number;
  life: number;
  gravity: number;
  drag: number;
  rotation: number;
  spin: number;
  seed: number;
  /** half length of a streak */
  length: number;
}

export type Burst =
  'hit' | 'bite' | 'venom' | 'heal' | 'dust' | 'done' | 'level' | 'splash' | 'shake' | 'fall' | 'spark';

/** Place, direction (a unit vector), force (1 is normal) and body scale of a burst. */
interface Impact {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  force: number;
  scale: number;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** Random velocity around the direction of an impact. spread: largest deviation. */
const cone = (impact: Impact, speed: number, spread: number) => ({
  vx: impact.dirX * speed + random(-spread, spread),
  vy: impact.dirY * speed + random(-spread, spread) + spread * 0.35,
  vz: impact.dirZ * speed + random(-spread, spread),
});

export class Particles {
  readonly capacity: number;
  readonly pool: Particle[] = [];
  /** share of the particles that weak devices get */
  private readonly density: number;

  constructor(low: boolean) {
    this.capacity = low ? CAPACITY_LOW : CAPACITY;
    this.density = low ? 0.5 : 1;
  }

  private spawn(shape: number, x: number, y: number, z: number, options: Partial<Particle>) {
    if (this.pool.length >= this.capacity) this.pool.shift();
    this.pool.push({
      shape,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.2,
      growth: 0,
      color: GOLD,
      strength: 1,
      cover: 1,
      age: 0,
      life: 1,
      gravity: 0,
      drag: 1.5,
      rotation: random(0, 6.28),
      spin: random(-5, 5),
      seed: Math.random(),
      length: 0,
      ...options,
    });
  }

  /** Number of particles for a force; weak devices get fewer. */
  private count(base: number, force: number): number {
    return Math.round(base * this.density * clamp(force, 0.4, 2));
  }

  burst(
    kind: Burst,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    force: number,
    scale: number,
  ) {
    const length = Math.hypot(dx, dy, dz) || 1;
    const impact: Impact = { x, y, z, dirX: dx / length, dirY: dy / length, dirZ: dz / length, force, scale };
    switch (kind) {
      case 'hit':
      case 'bite':
        this.blow(impact, kind === 'bite');
        break;
      case 'venom':
        this.venom(impact);
        break;
      case 'heal':
        this.heal(impact);
        break;
      case 'dust':
        this.dust(impact);
        break;
      case 'done':
      case 'level':
        this.celebrate(impact, kind === 'level');
        break;
      case 'splash':
        this.splash(impact);
        break;
      case 'shake':
        this.shakeOff(impact);
        break;
      case 'spark':
        this.sparkle(impact);
        break;
      case 'fall':
        this.fall(impact);
        break;
    }
  }

  private blow(impact: Impact, isBite: boolean) {
    const { x, y, z, force, scale } = impact;
    this.spawn(Shape.flash, x, y, z, {
      size: (isBite ? 0.8 : 1.05) * scale * (0.7 + 0.5 * force),
      color: [1, 0.86, 0.6],
      strength: isBite ? 0.62 : 1.1,
      cover: 0,
      life: 0.17,
      rotation: random(0, 3),
    });
    this.spawn(Shape.wave, x, y, z, {
      size: 0.35 * scale,
      growth: 7.5 * scale * (0.7 + 0.3 * force),
      color: isBite ? RED : [1, 0.6, 0.25],
      strength: 0.9,
      cover: 0,
      life: 0.3,
      spin: 0,
    });
    for (let i = 0; i < 3; i++)
      this.spawn(Shape.streak, x, y, z, {
        ...cone(impact, 26 * scale, 9),
        size: 0.05 * scale,
        length: random(0.6, 1.3) * scale,
        color: CREAM,
        strength: 1,
        cover: 0,
        life: 0.16,
        drag: 5,
      });
    for (let i = 0; i < this.count(12, force); i++)
      this.spawn(Shape.drop, x, y, z, {
        ...cone(impact, random(4, 13) * scale, 5.5),
        size: random(0.035, 0.085) * scale,
        color: BLOOD,
        life: random(0.45, 0.95),
        gravity: 34,
        drag: 0.9,
      });
    for (let i = 0; i < this.count(8, force); i++)
      this.spawn(Shape.fluff, x, y, z, {
        ...cone(impact, random(2, 7) * scale, 4),
        size: random(0.1, 0.22) * scale,
        color: FLUFF,
        strength: 0.9,
        life: random(0.8, 1.7),
        gravity: 3,
        drag: 3.4,
      });
  }

  private venom(impact: Impact) {
    const { x, y, z, force, scale } = impact;
    for (let i = 0; i < this.count(9, force); i++)
      this.spawn(Shape.drop, x, y, z, {
        ...cone(impact, random(2, 8) * scale, 3.5),
        size: random(0.03, 0.06) * scale,
        color: [0.75, 0.86, 0.35],
        life: random(0.35, 0.7),
        gravity: 26,
      });
  }

  /** Warm lights that rise around the body. */
  private heal({ x, y, z, force, scale }: Impact) {
    for (let i = 0; i < this.count(12, force); i++) {
      const startX = x + random(-0.7, 0.7) * scale;
      const startY = y + random(-0.4, 0.4) * scale;
      const startZ = z + random(-0.7, 0.7) * scale;
      this.spawn(Shape.glow, startX, startY, startZ, {
        vx: random(-0.4, 0.4),
        vy: random(0.7, 2),
        vz: random(-0.4, 0.4),
        size: random(0.08, 0.2) * scale,
        color: [1, 0.74, 0.3],
        strength: 0.9,
        cover: 0,
        life: random(0.8, 1.5),
        drag: 0.4,
      });
    }
  }

  /** Cloud of dust that spreads over the surface. */
  private dust({ x, y, z, dirX, dirY, dirZ, force, scale }: Impact) {
    for (let i = 0; i < this.count(7, force); i++) {
      const angle = (i / 7) * 6.28 + random(0, 0.6);
      this.spawn(Shape.dust, x + dirX * 0.1, y + dirY * 0.1, z + dirZ * 0.1, {
        vx: Math.cos(angle) * 3.2 * scale,
        vy: 0.5 + dirY,
        vz: Math.sin(angle) * 3.2 * scale,
        size: random(0.16, 0.3) * scale,
        growth: 1.1 * scale,
        color: [0.72, 0.58, 0.32],
        strength: 0.75,
        life: random(0.35, 0.65),
        drag: 5,
      });
    }
    const wave = { size: 0.2 * scale, growth: 4 * scale, color: CREAM, strength: 0.22, cover: 0, life: 0.28 };
    this.spawn(Shape.wave, x, y, z, wave);
  }

  /** A finished task, or (isLevelUp) a new level of the colony. */
  private celebrate({ x, y, z, force, scale }: Impact, isLevelUp: boolean) {
    this.spawn(Shape.wave, x, y, z, {
      size: 0.3 * scale,
      growth: 6.5 * scale,
      color: GOLD,
      strength: 0.9,
      cover: 0,
      life: 0.6,
      rotation: 0,
      spin: 0.8,
    });
    if (isLevelUp)
      this.spawn(Shape.wave, x, y, z, {
        size: 0.1 * scale,
        growth: 5 * scale,
        color: CREAM,
        strength: 0.7,
        cover: 0,
        life: 0.9,
        rotation: 0.5,
        spin: -0.8,
      });
    for (let i = 0; i < this.count(isLevelUp ? 34 : 24, force); i++) this.confetti(i, x, y + 0.3 * scale, z, scale);
  }

  /** A work has ended: a ring and a handful of lights in the colour of what the bee has got. */
  puff(x: number, y: number, z: number, color: RGB, scale: number) {
    this.spawn(Shape.wave, x, y, z, {
      size: 0.3 * scale,
      growth: 5 * scale,
      color,
      strength: 0.75,
      cover: 0,
      life: 0.5,
      spin: 0,
    });
    for (let i = 0; i < this.count(14, 1); i++) {
      const angle = random(0, 6.28);
      const speed = random(1.5, 4) * scale;
      this.spawn(Shape.glow, x, y, z, {
        vx: Math.cos(angle) * speed,
        vy: random(1.5, 5) * scale,
        vz: Math.sin(angle) * speed,
        size: random(0.08, 0.19) * scale,
        color,
        strength: 1,
        cover: 0.4,
        life: random(0.5, 1.1),
        gravity: 3,
        drag: 2,
      });
    }
  }

  /** Every third piece is a light, the others are tumbling hexagons of wax. */
  private confetti(index: number, x: number, y: number, z: number, scale: number) {
    const isHexagon = index % 3 !== 0;
    const angle = random(0, 6.28);
    const speed = random(4, 10) * scale;
    let color: RGB = isHexagon ? [0.95, 0.52, 0.07] : GOLD;
    if (index % 4 === 0) color = [1, 0.86, 0.45];
    this.spawn(isHexagon ? Shape.hex : Shape.glow, x, y, z, {
      vx: Math.cos(angle) * speed,
      vy: random(5, 13) * scale,
      vz: Math.sin(angle) * speed,
      size: (isHexagon ? random(0.09, 0.19) : random(0.1, 0.22)) * scale,
      color,
      strength: 1,
      cover: isHexagon ? 1 : 0,
      life: random(0.9, 1.7),
      gravity: isHexagon ? 15 : 5,
      drag: 1.8,
    });
  }

  /** Drops of water that fly off wet wings to all sides. */
  private shakeOff(impact: Impact) {
    const { x, y, z, force, scale } = impact;
    for (let i = 0; i < this.count(5, force); i++)
      this.spawn(Shape.drop, x, y + 0.25 * scale, z, {
        ...cone(impact, random(2, 6) * scale, 9 * scale),
        size: random(0.025, 0.055) * scale,
        color: [0.72, 0.86, 0.95],
        strength: 0.9,
        cover: 0.5,
        life: random(0.3, 0.6),
        gravity: 30,
        drag: 1.2,
      });
  }

  private splash({ x, y, z, force, scale }: Impact) {
    for (let i = 0; i < this.count(12, force); i++)
      this.spawn(Shape.drop, x, y, z, {
        vx: random(-6, 6),
        vy: random(7, 15),
        vz: random(-6, 6),
        size: random(0.04, 0.1) * scale,
        color: [0.55, 0.75, 0.85],
        strength: 0.8,
        life: random(0.4, 0.8),
        gravity: 38,
      });
  }

  /** One golden spark that stays behind a bee with royal jelly in its veins. */
  private sparkle({ x, y, z, scale }: Impact) {
    const around = 0.5 * scale;
    this.spawn(Shape.glow, x + random(-around, around), y + random(-around, around), z + random(-around, around), {
      vy: random(-0.6, 0.9),
      size: random(0.1, 0.2) * scale,
      growth: -0.08 * scale,
      color: GOLD,
      strength: 1,
      cover: 0,
      life: random(0.5, 1),
    });
  }

  /** Fluff that a dying bee loses. */
  private fall({ x, y, z, force, scale }: Impact) {
    for (let i = 0; i < this.count(16, force); i++)
      this.spawn(Shape.fluff, x, y, z, {
        vx: random(-6, 6),
        vy: random(-1, 7),
        vz: random(-6, 6),
        size: random(0.12, 0.26) * scale,
        color: FLUFF,
        strength: 0.85,
        life: random(1, 2.2),
        gravity: 4,
        drag: 2.6,
      });
  }

  /** A drop of blood of a badly wounded bee that moves with (vx, vy, vz). */
  bleed(x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number) {
    this.spawn(Shape.drop, x + random(-0.3, 0.3) * scale, y - 0.3 * scale, z + random(-0.3, 0.3) * scale, {
      vx: vx * 0.3,
      vy: vy * 0.3 - 1,
      vz: vz * 0.3,
      size: random(0.035, 0.06) * scale,
      color: BLOOD,
      life: 0.9,
      gravity: 30,
    });
  }

  /** One grain of the coloured trail behind a flying bee. Of a trail of stars, some flash up. */
  grain(x: number, y: number, z: number, color: RGB, scale: number, isStar: boolean) {
    if (Math.random() >= this.density) return;
    const around = 0.3 * scale;
    const flashes = isStar && Math.random() < 0.4;
    this.spawn(
      flashes ? Shape.flash : Shape.glow,
      x + random(-around, around),
      y + random(-around, around),
      z + random(-around, around),
      {
        vx: random(-1.2, 1.2),
        vy: random(-1, 0.6),
        vz: random(-1.2, 1.2),
        size: (flashes ? random(0.2, 0.42) : random(0.1, 0.2)) * scale,
        color,
        strength: 0.95,
        cover: 0.55,
        life: flashes ? random(0.4, 0.9) : random(0.8, 1.6),
        gravity: 1.1,
        drag: 1.2,
      },
    );
  }

  /** Moves all particles and removes the old ones. windX, windZ: speed of the air; ground: height of the terrain. */
  tick(dt: number, windX: number, windZ: number, ground: (x: number, z: number) => number) {
    let liveCount = 0;
    for (const particle of this.pool) {
      particle.age += dt;
      if (particle.age >= particle.life) continue;
      move(particle, dt, windX, windZ);
      if (particle.gravity > LANDING_GRAVITY) land(particle, ground(particle.x, particle.z));
      this.pool[liveCount] = particle;
      liveCount++;
    }
    this.pool.length = liveCount;
  }
}

function move(particle: Particle, dt: number, windX: number, windZ: number) {
  const slowdown = Math.exp(-particle.drag * dt);
  // only light things are carried by the wind
  const carried = particle.shape === Shape.fluff || particle.shape === Shape.dust ? 1 - slowdown : 0;
  particle.vx = particle.vx * slowdown + windX * carried;
  particle.vy = (particle.vy - particle.gravity * dt) * slowdown;
  particle.vz = particle.vz * slowdown + windZ * carried;
  particle.x += particle.vx * dt;
  particle.y += particle.vy * dt;
  particle.z += particle.vz * dt;
  particle.size += particle.growth * dt * (1 - particle.age / particle.life);
  particle.rotation += particle.spin * dt;
}

/** Stops a particle that has reached the ground; it soon disappears. */
function land(particle: Particle, groundY: number) {
  if (particle.y >= groundY + GROUND_OFFSET || particle.y <= groundY - 1.5) return;
  particle.y = groundY + GROUND_OFFSET;
  particle.vx *= 0.3;
  particle.vz *= 0.3;
  particle.vy = 0;
  particle.gravity = 0;
  particle.age = Math.max(particle.age, particle.life - 0.3);
}
