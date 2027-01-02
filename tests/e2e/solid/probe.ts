// Runs in the page: draws a view with the real renderer, reads the depth of the picture and compares it with rays
// against the shared collision surface.
import type { CullingMistake, Discrepancy, Point, SurfaceResult, SurfaceView, View } from './types.ts';

export interface PictureSize {
  width: number;
  height: number;
}

export interface SolidProbe {
  compareSurfaces(view: SurfaceView): void;
  checkCulling(view: View): void;
  surfaceResults(): SurfaceResult[];
  cullingMistakes(): CullingMistake[];
}

declare const game: any;

/**
 * Puts a `SolidProbe` into the page as `window.solidProbe`. Playwright sends the source of this function to the page, so
 * it can use nothing from the rest of this file.
 */
export async function installProbe({ width, height }: PictureSize) {
  /** The depth goes through a colour with 8 bits per channel, as a share of this distance. */
  const DEPTH_RANGE = 6000;
  const FIELD_OF_VIEW = 0.9;
  const NOTHING_HIT = 1e9;
  /** Surface.flower */
  const FLOWER = 1;
  /** Mode.fly */
  const FLYING = 0;
  /** Closer to a surface than this, the camera would stand in it. */
  const MIN_FREE_DISTANCE = 0.6;
  /** The picture is sampled at the inner crossings of a grid of this many columns and rows. */
  const GRID_COLUMNS = 23;
  const GRID_ROWS = 15;
  /** Pixels between a sample and its neighbours, which must have about the same depth. */
  const NEIGHBOURS = [
    [4, 0],
    [-4, 0],
    [0, 4],
    [0, -4],
  ] as const;
  /** So many changed pixels may come from rounding at the edges of bodies. */
  const MAX_CHANGED_PIXELS = 60;
  const MAX_EXAMPLES = 5;

  const { world, scene, crew, predictor, pipeline } = game;
  const camera = game.cam.cam;
  // The renderer of the page itself: the variable keeps bundlers and type checkers from resolving the address.
  const load = (address: string) => import(/* @vite-ignore */ address);
  const { Program, fullscreen, target, gl } = await load('/src/engine/gl.ts');
  const { PROPS_VERTEX, PROPS_FRAGMENT } = await load('/src/world/props/shader.ts');
  const { Material } = await load('/src/world/props/material.ts');

  // Only solid bodies stay in the picture. Flowers are compared nowhere, so the rays pass through them as well.
  const drawNothing = () => {};
  for (const part of ['grass', 'foliage', 'motes', 'critters', 'water'])
    for (const method of ['draw', 'opaque', 'transparent', 'shadow'])
      if (scene[part][method]) scene[part][method] = drawNothing;
  for (const method of ['opaque', 'transparent', 'shadow']) crew[method] = drawNothing;
  for (const method of ['draw', 'shadow']) scene.flowers[method] = drawNothing;
  for (const prim of world.prims) if (prim.tag === FLOWER) prim.off = true;
  // The leaves of the reeds give way to a bee: they are moved out of the picture.
  const withoutLeaves = `if (vM == ${Material.reed} && aM.w > 0u) gl_Position = vec4(2., 2., 2., 1.);\n}`;
  scene.props.program = new Program(
    'props without leaves',
    PROPS_VERTEX.trimEnd().replace(/\}$/, withoutLeaves),
    PROPS_FRAGMENT,
  );

  /** Writes the distance along the view direction into the three colour channels. */
  const depthProgram = new Program(
    'depth probe',
    `out vec2 uv;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  uv = corner * .5 + .5;
  gl_Position = vec4(corner, 0., 1.);
}`,
    `in vec2 uv;
out vec4 color;
uniform sampler2D uDepth;
uniform vec2 uPlanes;
void main() {
  float z = texture(uDepth, uv).r;
  float depth = 2. * uPlanes.x * uPlanes.y / (uPlanes.y + uPlanes.x - (z * 2. - 1.) * (uPlanes.y - uPlanes.x));
  depth = clamp(depth / ${DEPTH_RANGE}., 0., .9999999);
  vec3 parts = fract(depth * vec3(1., 255., 65025.));
  parts -= parts.yzz * vec3(1. / 255., 1. / 255., 0.);
  color = vec4(parts, 1.);
}`,
  );
  const depthPicture = target(width, height, { fmt: gl.RGBA8, filter: 'nearest' });
  const pixels = new Uint8Array(width * height * 4);

  let eye: Point = [0, 0, 0];
  let forward: Point = [0, 0, -1];
  game.cam.update = () => {
    const looksUpOrDown = Math.abs(forward[1]) > 0.98;
    camera.pos.set(eye[0], eye[1], eye[2]);
    camera.fwd.set(forward[0], forward[1], forward[2]);
    camera.up.set(0, looksUpOrDown ? 0 : 1, looksUpOrDown ? 1 : 0);
    camera.fov = FIELD_OF_VIEW;
    camera.near = 0.08;
    camera.aperture = 0;
  };

  /** Points the camera. The next frames show this view. */
  const lookAt = (to: Point) => {
    const length = Math.hypot(to[0] - eye[0], to[1] - eye[1], to[2] - eye[2]);
    forward = [(to[0] - eye[0]) / length, (to[1] - eye[1]) / length, (to[2] - eye[2]) / length];
  };

  /** Draws one frame as if the player were at the camera, because the light and the culling depend on that place. */
  const drawFrame = () => {
    const player = predictor.view;
    const { x, y, z, mode } = player;
    // a bee in its cell would be put back into it
    player.mode = FLYING;
    [player.x, player.y, player.z] = eye;
    predictor.ready = false;
    game.frame(0.0001);
    player.x = x;
    player.y = y;
    player.z = z;
    player.mode = mode;
  };

  const readDepthPicture = () => {
    depthProgram.set({ uDepth: pipeline.hdr.depth, uPlanes: [camera.near, camera.far] });
    fullscreen(depthProgram, depthPicture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, depthPicture.fbo);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  };
  /** Distance along the view direction. `offset`: first byte of the pixel. */
  const decodeDepth = (picture: Uint8Array, offset: number) =>
    (picture[offset]! / 255 + picture[offset + 1]! / 65025 + picture[offset + 2]! / 16581375) * DEPTH_RANGE;

  /** Result of `world.nearest`, reused by all queries. */
  const hit = {
    d: NOTHING_HIT,
    nx: 0,
    ny: 1,
    nz: 0,
    prim: -1,
    tag: 0,
    ref: -1,
    copy(other: any) {
      this.d = other.d;
      this.nx = other.nx;
      this.ny = other.ny;
      this.nz = other.nz;
      this.prim = other.prim;
      this.tag = other.tag;
      this.ref = other.ref;
      return this;
    },
  };
  /** The point at a distance from the camera. */
  const pointAt = (direction: Point, distance: number): Point => [
    eye[0] + direction[0] * distance,
    eye[1] + direction[1] * distance,
    eye[2] + direction[2] * distance,
  ];
  const findNearest = ([x, y, z]: Point) => world.nearest(x, y, z, hit);
  /** Distance from the camera to the solid surface. Afterwards `hit` is the last surface near the ray. */
  const castRay = (direction: Point, maxDistance: number) => {
    let distance = 0;
    for (let step = 0; step < 400 && distance < maxDistance; step++) {
      findNearest(pointAt(direction, distance));
      if (hit.d < 0.012) return distance;
      distance += Math.max(0.01, Math.min(hit.d * 0.85, 6));
    }
    return NOTHING_HIT;
  };

  interface Measurements {
    type: string;
    views: number;
    errors: number[];
    discrepancies: Discrepancy[];
  }
  const measurementsByType = new Map<string, Measurements>();
  const measurementsOf = (type: string) => {
    let measurements = measurementsByType.get(type);
    if (!measurements) {
      measurements = { type, views: 0, errors: [], discrepancies: [] };
      measurementsByType.set(type, measurements);
    }
    return measurements;
  };

  const round = (value: number) => Number(value.toFixed(1));
  const roundPoint = ([x, y, z]: Point): Point => [round(x), round(y), round(z)];

  const compareSurfaces = ({ type, from, to, maxDistance }: SurfaceView) => {
    eye = from;
    findNearest(eye);
    if (hit.d < MIN_FREE_DISTANCE) return;
    lookAt(to);
    drawFrame();
    readDepthPicture();
    const measurements = measurementsOf(type);
    measurements.views++;
    const rays = camera.rays();
    const rayLimit = maxDistance * 1.6;

    /** Direction through a pixel, and how much longer the way along it is than the depth. */
    const lookThrough = (column: number, row: number) => {
      const x = ((column + 0.5) / width) * 2 - 1;
      const y = ((row + 0.5) / height) * 2 - 1;
      const direction: Point = [
        rays[0] * x + rays[3] * y + rays[6],
        rays[1] * x + rays[4] * y + rays[7],
        rays[2] * x + rays[5] * y + rays[8],
      ];
      const stretch = Math.hypot(...direction);
      const unit: Point = [direction[0] / stretch, direction[1] / stretch, direction[2] / stretch];
      return { direction: unit, stretch };
    };
    const visibleDistanceAt = (column: number, row: number) =>
      decodeDepth(pixels, (row * width + column) * 4) * lookThrough(column, row).stretch;
    /** At the edge of a body, half a pixel decides whether it is hit: nothing can be compared there. */
    const isAtEdge = (column: number, row: number, solidDistance: number, visibleDistance: number) =>
      NEIGHBOURS.some(([right, up]) => {
        const { direction } = lookThrough(column + right, row + up);
        return (
          Math.abs(castRay(direction, rayLimit) - solidDistance) > 1.2 + solidDistance * 0.05 ||
          Math.abs(visibleDistanceAt(column + right, row + up) - visibleDistance) > 1.2 + visibleDistance * 0.05
        );
      });

    const comparePixel = (column: number, row: number) => {
      const { direction } = lookThrough(column, row);
      const solidDistance = castRay(direction, rayLimit);
      const { prim, tag } = hit;
      const visibleDistance = visibleDistanceAt(column, row);
      const nearerDistance = Math.min(solidDistance, visibleDistance);
      if (nearerDistance > maxDistance) return;
      if (isAtEdge(column, row, solidDistance, visibleDistance)) return;

      const difference = visibleDistance - solidDistance;
      // On a slanted surface the way along the ray exaggerates: the distance of the seen point to the surface counts.
      findNearest(pointAt(direction, visibleDistance));
      const error = Math.abs(difference) > 9 ? Math.abs(difference) : Math.min(Math.abs(difference), Math.abs(hit.d));
      measurements.errors.push(error);
      if (error <= 0.7 + solidDistance * 0.004) return;
      measurements.discrepancies.push({
        error: Math.sign(difference) * error,
        from: roundPoint(eye),
        to: roundPoint(pointAt(direction, nearerDistance)),
        visibleDistance: round(visibleDistance),
        solidDistance: round(Math.min(solidDistance, 9999)),
        body: prim < 0 ? 'ground' : (world.prims[prim].draw?.type ?? `material ${tag}`),
      });
    };

    for (let gridRow = 1; gridRow < GRID_ROWS; gridRow++)
      for (let gridColumn = 1; gridColumn < GRID_COLUMNS; gridColumn++)
        comparePixel(Math.round((gridColumn / GRID_COLUMNS) * width), Math.round((gridRow / GRID_ROWS) * height));
  };

  const mistakes: CullingMistake[] = [];
  const { props } = scene;
  const selectVisible = props.select.bind(props);
  const selectEverything = (...parameters: unknown[]) => {
    selectVisible(...parameters);
    props.vis = props.chunks;
    return false;
  };
  /** Draws the same view with all parts. If the picture changes, a visible body was culled by mistake. */
  const checkCulling = ({ from, to }: View) => {
    eye = from;
    lookAt(to);
    drawFrame();
    readDepthPicture();
    const culled = pixels.slice();
    props.select = selectEverything;
    drawFrame();
    readDepthPicture();
    props.select = selectVisible;
    let changedPixels = 0;
    for (let offset = 0; offset < culled.length; offset += 4) {
      const depth = decodeDepth(pixels, offset);
      if (Math.abs(decodeDepth(culled, offset) - depth) > 1 + depth * 0.02) changedPixels++;
    }
    if (changedPixels > MAX_CHANGED_PIXELS)
      mistakes.push({ changedPixels, from: roundPoint(from), to: roundPoint(to) });
  };

  const summarize = ({ type, views, errors, discrepancies }: Measurements): SurfaceResult => {
    const sortedErrors = errors.toSorted((a, b) => a - b);
    const quantile = (share: number) =>
      Number((sortedErrors[Math.floor(share * (sortedErrors.length - 1))] ?? 0).toFixed(2));
    const worstFirst = discrepancies.toSorted((a, b) => Math.abs(b.error) - Math.abs(a.error));
    const step = Math.max(1, Math.floor(worstFirst.length / MAX_EXAMPLES));
    return {
      type,
      views,
      samples: errors.length,
      medianError: quantile(0.5),
      highError: quantile(0.9),
      discrepancyShare: errors.length ? discrepancies.length / errors.length : 0,
      examples: worstFirst.filter((_, index) => index % step === 0).slice(0, MAX_EXAMPLES),
    };
  };

  const probe: SolidProbe = {
    compareSurfaces,
    checkCulling,
    surfaceResults: () => [...measurementsByType.values()].map(summarize),
    cullingMistakes: () => mistakes,
  };
  (window as any).solidProbe = probe;
}
