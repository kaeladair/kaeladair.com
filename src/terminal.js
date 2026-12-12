// One upload for four samples from the same bench log. The red channel holds
// the raster and its soft halo. The green channel holds the blinking cursor.
export function terminalCanvas() {
  const canvas = typeof OffscreenCanvas==='function'?new OffscreenCanvas(1,1):document.createElement('canvas')
  const tile = 512
  canvas.width = canvas.height = 2 * tile
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const transcript = [
    '$ head -9 print.c',
    '#include <stdio.h>',
    '#include "imu.h"',
    '',
    'void dump(const struct sample *s)',
    '{',
    '    printf("accel  %7.3f %7.3f %7.3f\\n",',
    '           s->ax, s->ay, s->az);',
    '    printf("board  %5.2f C\\n", s->temp);',
    '}',
    '',
    '$ make replay',
    'cc -O2 -c print.c',
    'cc -o replay replay.o print.o',
    '$ ./replay < bench.csv',
    '',
  ]
  const samples = [
    [0.004, -0.008, 1.001, 24.72],
    [0.002, -0.009, 0.998, 24.73],
    [0.003, -0.007, 1.002, 24.73],
    [0.005, -0.008, 1.000, 24.72],
  ]

  ctx.font = 'bold 19px Menlo, Consolas, "Liberation Mono", monospace'
  const pitch = ctx.measureText('M').width
  samples.forEach(([x, y, z, temperature], frame) => {
    const axes = [x, y, z].map(v => v.toFixed(3).padStart(7)).join(' ')
    const lines = [...transcript, 'accel  ' + axes, 'board  ' + temperature.toFixed(2) + ' C']
    ctx.save()
    ctx.translate((frame % 2) * tile + 38, Math.floor(frame / 2) * tile + 53)
    ctx.scale(10.1 / pitch, 1)
    ctx.shadowColor = 'rgba(255,0,0,0.58)'
    ctx.shadowBlur = 4
    lines.forEach((line, row) => {
      ctx.fillStyle = line.startsWith('$') ? '#ff0000' : row >= 16 ? '#ee0000' : '#c40000'
      ctx.fillText(line, 0, row * 23)
    })
    ctx.shadowColor = 'rgba(0,255,0,0.55)'
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 18 * 23 - 14, pitch * 0.91, 16)
    ctx.restore()
  })
  return canvas
}

export const terminalGLSL = /* glsl */ `
vec3 terminal(vec3 p, vec3 base, float seconds, sampler2D crtMap) {
  // Invert the Computer transform and the coupled edge taper of glassline().
  // Dotting with the local X axis removes the convex glass depth from p.xy.
  vec3 d = p - vec3(3.111, 1.884, 1.094);
  vec2 q = vec2(dot(d, vec3(0.67487576,-0.73793137,0.0)),
                dot(d, vec3(0.05014067,0.04585619,0.99768889))) / vec2(0.1375,0.103);
  vec2 ab = q;
  for (int i = 0; i < 3; ++i) {
    ab = q / (1.0 - vec2(0.039, 0.035) * ab.yx * ab.yx);
  }
  vec2 uv = clamp(0.5 + 0.5 * ab, 0.0, 1.0);

  // CanvasTexture flips the atlas on upload. Frame zero is the upper left.
  float frame = mod(floor(seconds * 1.4), 4.0);
  vec2 cell = vec2(mod(frame, 2.0), 1.0 - floor(frame * 0.5));
  vec2 mask = texture2D(crtMap, (uv + cell) * 0.5).rg;
  float cursor = smoothstep(-0.26, 0.26, cos(5.8 * seconds));
  float beam = mask.r + 0.88 * mask.g * cursor;

  // Fade the scanlines before they alias, especially in the wide room view.
  float lines = 216.0 * uv.y;
  float resolved = 1.0 - smoothstep(0.22, 0.53, fwidth(lines));
  beam *= 1.0 + 0.065 * resolved * cos(6.2831853 * lines);

  float edge = dot(ab, ab);
  float falloff = 1.0 - 0.24 * edge - 0.11 * edge * edge;
  vec3 glass = 0.65 * base + vec3(0.013, 0.171, 0.206) * falloff;
  vec3 phosphor = vec3(0.55, 0.70, 0.67) * beam * (1.0 - 0.16 * edge);
  return clamp(glass + phosphor, 0.0, 1.0);
}
`
