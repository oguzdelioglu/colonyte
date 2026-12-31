// The panel at the side of the studio and the control of the camera with the mouse.
import { ACT_NAMES, Act, Mode } from '../../../shared/actions.ts';
import { SPECIES } from '../bee/crew.ts';
import { clamp } from '../engine/math.ts';
import { ACTION_TITLES, type ActName } from './cast.ts';
import { canvas, element } from './page.ts';
import type { Scene } from './scene.ts';
import { type Path, type Settings, View } from './settings.ts';

interface Choice {
  name: string;
  /** values of the settings that belong to this choice */
  values: Partial<Settings>;
}

type SliderKey = 'day' | 'age' | 'wet' | 'pollen' | 'nectar' | 'slow' | 'aperture' | 'dust' | 'wear' | 'cloud' | 'heat';

const VIEWS: Choice[] = [
  { name: 'Single bee', values: { view: View.single } },
  { name: 'All movements', values: { view: View.gallery } },
  { name: '40 bees', values: { view: View.crowd } },
];

const SPECIES_CHOICES: Choice[] = [
  { name: 'Honey bee', values: { sp: SPECIES.bee } },
  { name: 'Hornet', values: { sp: SPECIES.hornet } },
  { name: 'Queen', values: { sp: SPECIES.queen } },
];

const movement = (name: string, mode: number, act: number, path: Path): Choice => ({
  name,
  values: { view: View.single, mode, act, path },
});

const MOVEMENTS: Choice[] = [
  movement('Hovering', Mode.fly, Act.none, 'none'),
  movement('Flying', Mode.fly, Act.none, 'eight'),
  movement('Landing', Mode.fly, Act.none, 'dive'),
  movement('Walking', Mode.walk, Act.none, 'walk'),
  movement('Wounded', Mode.down, Act.none, 'none'),
  movement('Dead', Mode.dead, Act.none, 'none'),
  movement('Heat ball', Mode.cling, Act.none, 'none'),
  movement('Wrestling', Mode.grapple, Act.none, 'none'),
];

function modeOf(action: ActName): number {
  if (action === 'struggle') return Mode.held;
  return action === 'sting' || action === 'hawk' ? Mode.fly : Mode.walk;
}

const ACTIONS: Choice[] = ACT_NAMES.map((action) =>
  movement(ACTION_TITLES[action] ?? '', modeOf(action), Act[action], 'none'),
);

/** All sliders begin at 0 or slightly above. */
const SLIDERS: { name: string; key: SliderKey; min?: number; max?: number }[] = [
  { name: 'Time of day', key: 'day' },
  { name: 'Clouds', key: 'cloud' },
  { name: 'Slow motion', key: 'slow', min: 0.02 },
  { name: 'Age', key: 'age' },
  { name: 'Worn wings', key: 'wear' },
  { name: 'Wetness', key: 'wet' },
  { name: 'Load of pollen', key: 'pollen' },
  { name: 'Pollen dust', key: 'dust' },
  { name: 'Nectar', key: 'nectar' },
  { name: 'Heat', key: 'heat' },
  { name: 'Aperture', key: 'aperture', max: 2 },
];

const isChosen = (settings: Settings, { values }: Choice) =>
  Object.entries(values).every(([key, value]) => settings[key as keyof Settings] === value);

/** Fills the panel. Returns a function that marks the chosen buttons. */
export function createPanel(scene: Scene): () => void {
  const { settings } = scene;
  const panel = element('p');
  const marks: (() => void)[] = [];
  const markChosen = () => {
    for (const mark of marks) mark();
  };

  const addGroup = (title: string, choices: Choice[]) => {
    const heading = document.createElement('h2');
    heading.textContent = title;
    const group = document.createElement('div');
    group.className = 'g';
    for (const choice of choices) {
      const button = document.createElement('button');
      button.textContent = choice.name;
      button.onclick = () => {
        Object.assign(settings, choice.values);
        scene.rebuild();
        markChosen();
      };
      marks.push(() => button.classList.toggle('on', isChosen(settings, choice)));
      group.append(button);
    }
    panel.append(heading, group);
  };

  const heading = document.createElement('h1');
  heading.textContent = 'Bee studio';
  panel.append(heading);
  addGroup('View', VIEWS);
  addGroup('Species', SPECIES_CHOICES);
  addGroup('Movement', MOVEMENTS);
  addGroup('Action', ACTIONS);
  for (const { name, key, min = 0, max = 1 } of SLIDERS) panel.append(createSlider(scene, name, key, min, max));
  return markChosen;
}

function createSlider(scene: Scene, name: string, key: SliderKey, min: number, max: number): HTMLElement {
  const { settings } = scene;
  const label = document.createElement('label');
  const range = document.createElement('input');
  range.type = 'range';
  range.min = String(min);
  range.max = String(max);
  range.step = '0.01';
  range.value = String(settings[key]);
  range.oninput = () => {
    settings[key] = Number(range.value);
    if (key === 'day' || key === 'cloud') scene.bakeDaylight();
  };
  label.append(name, range);
  return label;
}

const RADIANS_PER_PIXEL = 0.006;
const MIN_PITCH = -0.35;
const MAX_PITCH = 1.45;
const MIN_DISTANCE = 2;
const MAX_DISTANCE = 40;

/** Dragging turns the camera, the wheel changes its distance. */
export function controlCamera(settings: Settings) {
  let last: { x: number; y: number } | null = null;
  canvas.onpointerdown = (event) => {
    last = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = (event) => {
    if (!last) return;
    settings.yaw -= (event.clientX - last.x) * RADIANS_PER_PIXEL;
    settings.pitch = clamp(settings.pitch + (event.clientY - last.y) * RADIANS_PER_PIXEL, MIN_PITCH, MAX_PITCH);
    last = { x: event.clientX, y: event.clientY };
  };
  canvas.onpointerup = () => {
    last = null;
  };
  canvas.onwheel = (event) => {
    event.preventDefault();
    settings.dist = clamp(settings.dist * Math.exp(event.deltaY * 0.001), MIN_DISTANCE, MAX_DISTANCE);
  };
}
