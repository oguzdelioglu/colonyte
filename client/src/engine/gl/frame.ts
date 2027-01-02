// The uniform block that all programs share: camera, light, fog, wind and other values of the current frame.
import { gl } from './context.ts';

/** Binding point of the block. */
export const FRAME_BINDING = 0;

/** The block in GLSL (std140). The camera is the centre of the world; uCam holds its real position. */
export const FRAME = `
layout(std140) uniform Frame {
  mat4 uView, uProj, uVP, uShadow[3];
  vec4 uCam, uSunDir, uSunCol, uRimDir, uRimCol, uFogCol, uFogP, uWind, uMisc, uSplit, uAmb, uEnvK, uGoal, uGoalC, uLamp, uLampC;
};
`;
const FRAME_FLOATS = 16 * 6 + 4 * 16;

/** Position of every member in the block, counted in floats. */
const FRAME_OFFSETS = {
  uView: 0,
  uProj: 16,
  uVP: 32,
  uShadow: 48,
  uCam: 96,
  uSunDir: 100,
  uSunCol: 104,
  uRimDir: 108,
  uRimCol: 112,
  uFogCol: 116,
  uFogP: 120,
  uWind: 124,
  uMisc: 128,
  uSplit: 132,
  uAmb: 136,
  uEnvK: 140,
  /** the area of the current task: centre and radius (0: none) */
  uGoal: 144,
  /** colour and strength of its highlight */
  uGoalC: 148,
  /** a lamp in the night: centre and radius of its light */
  uLamp: 152,
  /** how many times brighter it makes the colours, and its strength (0: there is none) */
  uLampC: 156,
} as const;

export const frame = {
  data: new Float32Array(FRAME_FLOATS),
  buf: null as WebGLBuffer | null,

  /** Writes a member. `at` shifts the position by that many floats, for arrays. */
  set(name: keyof typeof FRAME_OFFSETS, value: ArrayLike<number>, at = 0) {
    this.data.set(value, FRAME_OFFSETS[name] + at);
  },

  upload() {
    if (!this.buf) {
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.UNIFORM_BUFFER, this.buf);
      gl.bufferData(gl.UNIFORM_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.buf);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, FRAME_BINDING, this.buf);
  },
};
