import { useEffect, useRef } from 'react';
import { NOISE_GLSL, reducedMotion } from './atmosphere';

const VERTEX = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime, uBright;
out vec4 outColor;
${NOISE_GLSL}

// Bright web where wave fronts cross
float caustic(vec2 p, float t) {
  p = mod(p, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 1; n < 5; n++) {
    float s = t * (1.0 - 3.5 / float(n));
    i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
    c += 1.0 / length(p / vec2(sin(i.x + s) / 0.005, cos(i.y + s) / 0.005));
  }
  return min(pow(abs(1.17 - pow(c / 4.0, 1.4)), 8.0), 1.0);
}

// Kelp blades rooted on the ground line of one parallax layer
float kelp(vec2 uv, float density, float height, float seed, float ground) {
  float m = 0.0, x = uv.x * density + seed;
  for (float o = -1.0; o <= 1.0; o++) {
    float id = floor(x) + o, h = hash(vec2(id, seed));
    if (h < 0.45) continue;
    float up = (uv.y - ground) / (height * (0.45 + h * 0.75));
    if (up < 0.0 || up > 1.0) continue;
    float sway = (sin(uTime * 0.7 + id * 1.7 + up * 3.0) * 0.32 + sin(up * 9.0 + id) * 0.1) * up;
    float off = x - id - 0.5 - sway, d = abs(off);
    // alternate pointed leaves climbing a thin stem
    float saw = fract(up * (8.0 + h * 5.0) + (off > 0.0 ? 0.5 : 0.0) - d * 1.6);
    float leaf = 0.018 + 0.17 * saw * (1.0 - saw) * 2.2 * (1.0 - up * 0.75);
    m = max(m, smoothstep(leaf + 0.012, leaf - 0.012, d));
  }
  return m;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float aspect = uSize.x / uSize.y;
  vec2 q = vec2(uv.x * aspect, uv.y);

  vec3 deep = vec3(0.004, 0.035, 0.085), mid = vec3(0.01, 0.15, 0.27), top = vec3(0.09, 0.47, 0.6);
  vec3 col = mix(deep, mid, smoothstep(0.0, 0.6, uv.y));
  col = mix(col, top, pow(smoothstep(0.35, 1.05, uv.y), 1.8));
  float sun = exp(-length((q - vec2(aspect * 0.38, 1.12)) * vec2(0.9, 1.5)) * 2.2);
  col += vec3(0.5, 0.85, 0.85) * sun * 0.75;

  // surface seen from below
  float above = smoothstep(0.84, 1.0, uv.y);
  if (above > 0.0) col += caustic(vec2(q.x * 7.0, 3.0 / (1.18 - uv.y)), uTime * 0.5) * above * vec3(0.35, 0.6, 0.6);

  // god rays fan out from the sun
  vec2 ray = q - vec2(aspect * 0.38, 1.35);
  float angle = ray.x / -ray.y;
  float shafts = vnoise(vec2(angle * 11.0, uTime * 0.16)) * 0.6 + vnoise(vec2(angle * 27.0 + 4.0, uTime * 0.27)) * 0.4;
  col += vec3(0.3, 0.68, 0.72) * smoothstep(0.48, 0.95, shafts) * smoothstep(0.05, 1.0, uv.y) * exp(-abs(angle) * 0.9) * 0.42;

  // reef ridges, hazier with distance
  for (float i = 0.0; i < 3.0; i++) {
    float near = i / 2.0;
    vec2 lp = vec2(q.x + i * 3.7, q.y);
    float ground = 0.27 - i * 0.085 + (fbm(vec2(lp.x * (1.3 + i * 0.5), i * 5.0)) - 0.5) * (0.24 - i * 0.07);
    float ridge = smoothstep(ground + 0.004, ground - 0.004, uv.y);
    float weed = kelp(lp, 7.0 - i * 1.6, 0.17 + i * 0.1, i * 13.0 + 2.0, ground - 0.01);
    vec3 rock = mix(vec3(0.02, 0.13, 0.2), vec3(0.055, 0.085, 0.08), near);
    rock *= 0.65 + fbm(q * vec2(9.0, 16.0) + i * 4.0) * 0.9;
    rock += mix(vec3(0.02, 0.08, 0.1), vec3(0.06, 0.12, 0.1), near) * smoothstep(0.07, 0.0, ground - uv.y);
    col = mix(col, rock, ridge);
    col = mix(col, mix(vec3(0.015, 0.13, 0.17), vec3(0.03, 0.12, 0.06), near), weed * (1.0 - ridge) * 0.92);
  }

  // rippled sand in front, lit by caustics
  float sandLine = 0.1 + sin(q.x * 2.1) * 0.012 + sin(q.x * 5.3 + 1.0) * 0.005;
  float sand = smoothstep(sandLine + 0.004, sandLine - 0.004, uv.y);
  if (sand > 0.0) {
    vec2 sp = vec2((q.x - aspect * 0.5) * 2.2, 1.0) / (0.3 - uv.y);
    float ripples = sin(sp.y * 9.0 + fbm(sp * 0.7) * 7.0) * 0.5 + 0.5;
    vec3 s = vec3(0.16, 0.2, 0.17) * (0.55 + ripples * 0.25 + fbm(sp * 6.0) * 0.4);
    s += caustic(sp * 1.1, uTime * 0.45 + 20.0) * vec3(0.18, 0.3, 0.27);
    col = mix(col, mix(s, mid, smoothstep(0.0, sandLine, uv.y) * 0.5), sand);
  }

  // drifting plankton
  for (float i = 1.0; i < 4.0; i++) {
    vec2 g = q * (9.0 * i) + vec2(sin(uTime * 0.13 + i) * 1.4, -uTime * 0.09 * i);
    vec2 cell = floor(g);
    float h = hash(cell + i * 7.0);
    vec2 d = fract(g) - 0.5 - 0.35 * vec2(sin(h * 40.0 + uTime * 0.3), cos(h * 70.0));
    col += step(0.62, h) * smoothstep(0.055, 0.0, length(d)) * vec3(0.4, 0.72, 0.72) * (0.5 / i) * (0.4 + uv.y);
  }

  // bubble columns
  for (float i = 0.0; i < 12.0; i++) {
    float h = hash(vec2(i, 3.7));
    float y = fract(uTime * (0.045 + h * 0.05) + h * 9.0) * 1.15;
    float r = 0.003 + h * 0.0055 + y * 0.002;
    vec2 d = q - vec2((floor(i / 4.0) * 0.33 + 0.14 + h * 0.05) * aspect + sin(y * 22.0 + i) * 0.007, y);
    float l = length(d) / r;
    if (l < 1.0) col += vec3(0.55, 0.85, 0.9) * (pow(l, 4.0) * 0.55 + 0.06 + smoothstep(0.35, 0.0, length(d / r - vec2(-0.35, 0.4))) * 0.8);
  }

  col *= uBright * (1.0 - 0.4 * pow(length((uv - vec2(0.5, 0.55)) * vec2(1.0, 0.9)) * 1.35, 2.5));
  col = pow(col, vec3(1.0 / 1.9)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}`;

function createProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!program || !shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  if (!program) return null;
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  console.warn('Underwater shader unavailable', gl.getProgramInfoLog(program));
  return null;
}

/** Animated seabed filling its positioned parent. Without WebGL2 the CSS gradient stays. */
export function UnderwaterBackdrop({ brightness = 1 }: { brightness?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl2', { antialias: false, alpha: false });
    if (!canvas || !gl) return;
    const program = createProgram(gl);
    if (!program) return;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const attribute = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);
    gl.uniform1f(gl.getUniformLocation(program, 'uBright'), brightness);
    const size = gl.getUniformLocation(program, 'uSize'), time = gl.getUniformLocation(program, 'uTime');

    const still = reducedMotion.matches;
    let frame = 0;
    const draw = (now: number) => {
      // Soft image: it is upscaled, so the pixel count is capped to keep integrated GPUs smooth.
      const scale = Math.min(1, Math.sqrt(520_000 / Math.max(1, canvas.clientWidth * canvas.clientHeight)));
      const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(size, w, h);
      gl.uniform1f(time, still ? 12 : now / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const onResize = () => { if (still) frame = requestAnimationFrame(draw); };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [brightness]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ background: 'linear-gradient(180deg, #2b8aa3 0%, #0b4a68 40%, #04233c 80%, #0b2428 100%)' }}
    />
  );
}
