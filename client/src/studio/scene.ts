// The scene of the studio: bees, ground, sky and camera.
import { type Crew, SPECIES } from '../bee/crew.ts';
import { canvas, stats } from '../engine/gl.ts';
import { V3 } from '../engine/math.ts';
import { Camera, Pipeline } from '../engine/pipeline.ts';
import { EnvMap } from '../engine/pmrem.ts';
import type { Quality } from '../engine/quality.ts';
import { HIVE_SKY } from '../world/hive-light.ts';
import { atmosphere, envSky, Sky } from '../world/sky.ts';
import { type Cell, castFor } from './cast.ts';
import { Floor, hillHeight, projectToHill } from './floor.ts';
import { element } from './page.ts';
import { hillScale, moveCell } from './paths.ts';
import { defaultSettings, type Settings, View } from './settings.ts';

/** Smallest height of the camera above the ground. */
const MIN_CAMERA_HEIGHT = 0.3;
/** A hornet is larger and needs a camera farther away. */
const HORNET_DISTANCE = 1.75;
const WIND: [number, number, number, number] = [1, 0, 0.4, 1];
/** Distance of the labels in front of the bees. */
const LABEL_OFFSET = 1.15;

export class Scene {
  readonly settings: Settings;
  cells: Cell[] = [];
  private time = 0;
  private crew: Crew;
  private pipeline: Pipeline;
  private sky: Sky;
  private daylight: EnvMap;
  private hiveLight: EnvMap;
  private floor: Floor;
  private camera = new Camera();
  /** point that the camera looks at */
  private focus = new V3();
  private labels = element('labels');

  constructor(quality: Quality, crew: Crew) {
    this.settings = defaultSettings(quality);
    this.crew = crew;
    this.pipeline = new Pipeline(quality);
    this.sky = new Sky();
    this.daylight = new EnvMap(envSky);
    this.hiveLight = new EnvMap(HIVE_SKY);
    this.floor = new Floor();
  }

  /** Creates the bees of the current settings. */
  rebuild() {
    this.crew.hero = null;
    this.bakeDaylight();
    this.hiveLight.bake({ uHiveSky: [0.8, 0.85, 0.8, 0.6] });
    this.cells = castFor(this.crew, this.settings);
    const isGallery = this.settings.view === View.gallery;
    if (!isGallery) this.crew.hero = this.cells[0]!.a;
    this.labels.replaceChildren(...(isGallery ? this.cells.map(createLabel) : []));
  }

  restart() {
    this.time = 0;
    this.rebuild();
  }

  /** Calculates the light of the sky again after a change of the time of day or the clouds. */
  bakeDaylight() {
    this.daylight.bake({ uSky: this.atmosphere(0).sky });
  }

  private atmosphere(time: number) {
    const { day, cloud, wet } = this.settings;
    return atmosphere(day, cloud, wet, 1, time);
  }

  private ground = (x: number, _y: number, z: number, out: number[]) =>
    projectToHill(x, z, hillScale(this.settings), out);

  /** Draws the next frame, `seconds` after the last one. */
  render(seconds: number) {
    const { settings, crew, pipeline, camera } = this;
    const dt = seconds * settings.slow;
    this.time += dt;
    const width = Math.round(innerWidth * settings.res);
    const height = Math.round(innerHeight * settings.res);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    pipeline.resize(width, height);
    for (const cell of this.cells) moveCell(cell, settings, this.time, dt);
    this.placeCamera(width / height);
    crew.begin(camera, height);
    for (const cell of this.cells) crew.add(cell.a, dt, this.time, this.ground);
    crew.finish();
    this.draw();
    this.placeLabels();
  }

  private placeCamera(aspect: number) {
    const { camera, focus } = this;
    const { view, path, hill, aperture } = this.settings;
    const isSingle = view === View.single;
    const hero = this.cells[0]!.a.input;
    if (isSingle && path === 'dive') focus.set(0, 1, 0);
    else if (isSingle) focus.set(hero.x, hero.y, hero.z);
    else if (view === View.gallery) focus.set(0, 0.2, 0.2);
    else focus.set(0, 2.4, 0);

    const { yaw, pitch, distance } = this.cameraAngles();
    camera.pos.set(
      focus.x + Math.sin(yaw) * Math.cos(pitch) * distance,
      focus.y + Math.sin(pitch) * distance,
      focus.z + Math.cos(yaw) * Math.cos(pitch) * distance,
    );
    const lowest = hillHeight(camera.pos.x, camera.pos.z, hill) + MIN_CAMERA_HEIGHT;
    if (camera.pos.y < lowest) camera.pos.y = lowest;
    camera.fwd.copy(focus).sub(camera.pos).normalize();
    camera.fov = isSingle ? 0.42 : 0.8;
    camera.focus = focus.clone().sub(camera.pos).length();
    camera.aperture = isSingle ? aperture * 2.4 : 0.4;
    camera.aspect = aspect;
    camera.update();
  }

  private cameraAngles() {
    const { view, sp, dist, yaw, pitch } = this.settings;
    if (view === View.gallery) return { yaw: 0, pitch: 0.86, distance: 15 };
    if (view === View.crowd) return { yaw, pitch, distance: 24 };
    return { yaw, pitch, distance: dist * (sp === SPECIES.hornet ? HORNET_DISTANCE : 1) };
  }

  private draw() {
    const { crew, pipeline, camera, settings } = this;
    const air = this.atmosphere(this.time);
    const uniforms = { uShadowMap: pipeline.shadowTex, uEnv: this.daylight.tex, uEnvHive: this.hiveLight.tex };
    stats.calls = 0;
    stats.tris = 0;
    pipeline.render(
      camera,
      air,
      this.focus,
      this.time,
      WIND,
      {
        shadow: (lightVP, _cascade, center, radius) => crew.shadow(lightVP, center, radius),
        opaque: () => {
          crew.opaque(uniforms);
          this.floor.draw(uniforms, hillScale(settings));
        },
        background: () => this.sky.draw(air, camera.rays()),
        transparent: () => crew.transparent(uniforms),
      },
      { vision: 0, hurt: 0, sat: 1.06, vignette: 0.55, tint: [1, 1, 1], interior: settings.inside, bloom: 1 },
      settings.wet,
    );
  }

  private placeLabels() {
    const labels = this.labels.children;
    if (!labels.length) return;
    this.cells.forEach(({ x, z }, i) => {
      const position = this.camera.project(x, 0, z + LABEL_OFFSET, innerWidth, innerHeight);
      if (position) (labels[i] as HTMLElement).style.cssText = `left:${position[0]}px;top:${position[1]}px`;
    });
  }
}

function createLabel({ name }: Cell): HTMLElement {
  const label = document.createElement('div');
  label.className = 'lb';
  label.textContent = name;
  return label;
}
