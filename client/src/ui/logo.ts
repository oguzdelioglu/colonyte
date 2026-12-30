// The logotype. Its letters are drawn at the angles of a comb; each O is a cell that fills with honey while loading.

const WORD = 'COLONYTE';
const GLYPHS: Record<string, string> = {
  C: 'M34.6 10 17.3 0 0 10V30L17.3 40 34.6 30',
  O: 'M17.3 0 34.6 10V30L17.3 40 0 30V10z',
  L: 'M0 0V30L17.3 40 31 32.1',
  N: 'M0 40V10L17.3 0 34.6 10V40',
  Y: 'M0 0V10L17.3 20 34.6 10V0M17.3 20V40',
  T: 'M0 0H34.6M17.3 0V40',
  E: 'M34.6 10 17.3 0 0 10V30L17.3 40 34.6 30M1 20H23',
};
/** Space after the last letter that is not part of the width. */
const TRAILING_SPACE = 13.4;
const MARGIN = 4.5;

const advanceOf = (letter: string) => (letter === 'L' ? 44.5 : 48);

function letterMarkup(letter: string, x: number): string {
  const isCell = letter === 'O';
  const honey = '<g clip-path="url(#ho)"><rect class="lq" x="-2" y="0" width="39" height="42"/></g>';
  return `<g transform="translate(${x.toFixed(1)} 0)"${isCell ? ' class="o"' : ''}>${isCell ? honey : ''}<path d="${GLYPHS[letter]}"/></g>`;
}

export function logo(className = 'logo'): string {
  let x = 0;
  let letters = '';
  for (const letter of WORD) {
    letters += letterMarkup(letter, x);
    x += advanceOf(letter);
  }
  const width = (x - TRAILING_SPACE + 2 * MARGIN).toFixed(1);
  const clip = `<defs><clipPath id="ho"><path d="${GLYPHS.O}"/></clipPath></defs>`;
  return `<svg class="${className}" viewBox="-4.500 -4.500 ${width} 49" role="img" aria-label="COLONYTE">${clip}${letters}</svg>`;
}

/** Draws the logotype on a 2D canvas, for the life card. Returns its width. */
export function drawLogo(context: CanvasRenderingContext2D, x: number, y: number, scale: number): number {
  let offset = 0;
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.lineWidth = 7;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  for (const letter of WORD) {
    const isCell = letter === 'O';
    context.save();
    context.translate(offset, 0);
    const outline = new Path2D(GLYPHS[letter]);
    if (isCell) {
      context.fillStyle = 'rgba(245,179,53,.5)';
      context.fill(outline);
    }
    context.strokeStyle = isCell ? '#f5b335' : '#fff4d9';
    context.stroke(outline);
    context.restore();
    offset += advanceOf(letter);
  }
  context.restore();
  return (offset - TRAILING_SPACE) * scale;
}
