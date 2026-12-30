// The WebGL 2 context of the page and what the device can do.

export let gl: WebGL2RenderingContext;
export let canvas: HTMLCanvasElement;

const MAX_ANISOTROPY = 8;

export const caps = {
  /** level of anisotropic filtering, 0 if there is none */
  aniso: 0,
  floatBlend: false,
  floatColor: false,
  floatLinear: false,
  /** extension for measuring GPU time, or null */
  timer: null as unknown,
  maxSamples: 4,
  renderer: '',
};

/** Opens the context. Returns false if the browser lacks WebGL 2 or HDR render targets. */
export function openContext(element: HTMLCanvasElement, options: WebGLContextAttributes): boolean {
  const context = element.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    ...options,
  }) as WebGL2RenderingContext | null;
  if (!context) return false;
  gl = context;
  canvas = element;
  caps.floatColor = !!context.getExtension('EXT_color_buffer_float');
  if (!caps.floatColor && !context.getExtension('EXT_color_buffer_half_float')) return false;
  readCapabilities(context);
  return true;
}

function readCapabilities(context: WebGL2RenderingContext) {
  caps.floatBlend = !!context.getExtension('EXT_float_blend');
  caps.floatLinear = !!context.getExtension('OES_texture_float_linear');
  const anisotropy = context.getExtension('EXT_texture_filter_anisotropic');
  caps.aniso = anisotropy
    ? Math.min(MAX_ANISOTROPY, context.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
    : 0;
  caps.timer = context.getExtension('EXT_disjoint_timer_query_webgl2');
  caps.maxSamples = context.getParameter(context.MAX_SAMPLES);
  const debugInfo = context.getExtension('WEBGL_debug_renderer_info');
  caps.renderer = String(context.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : context.RENDERER));
}
