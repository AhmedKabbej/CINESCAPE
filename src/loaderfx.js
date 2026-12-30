// effets du generique par dessus la video : faisceau, poussieres, grain, rayures, light leaks
// un seul shader plein ecran, fond noir + mix-blend-mode: screen (voir .set-fx) : seul le clair reste
const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform vec4 uBox; uniform float uT; uniform float uOn;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 q){ vec3 a = fract(vec3(q.xyx) * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float vn(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }

// faisceau du projecteur, meme cadrage que la reference (source en haut a gauche)
float beam(vec2 p){
  vec2 d = p - vec2(0.27, -0.10);
  vec2 ax = normalize(vec2(0.66, 0.75));
  float t = dot(d, ax), s = dot(d, vec2(-ax.y, ax.x));
  if (t <= 0.0) return 0.0;
  float a = s / t;
  float edge = exp(-pow(abs(a) / 0.27, 3.0));
  float rays = 0.72 + 0.28 * vn(vec2(a * 11.0 + 7.0, uT * 0.10)) + 0.16 * vn(vec2(a * 29.0, uT * 0.17 + 4.0));
  float smoke = 0.78 + 0.44 * vn(d * 2.6 - vec2(uT * 0.05, uT * 0.03));
  return edge * rays * smoke * exp(-t * 2.5) * smoothstep(0.0, 0.10, t);
}
// poussieres : une par case, qui derivent lentement
float dust(vec2 p, float scale, float seed, float size){
  vec2 q = p * scale + vec2(uT * 0.055, uT * -0.035) * (1.0 + seed * 0.13) + seed * 17.0;
  vec2 i = floor(q), f = fract(q) - 0.5;
  float r = h2(i + seed);
  if (r < 0.55) return 0.0;
  vec2 o = (vec2(h2(i + 3.7), h2(i + 9.1)) - 0.5) * 0.6 + 0.10 * vec2(sin(uT * 0.6 + r * 40.0), cos(uT * 0.5 + r * 60.0));
  float rad = size * (0.4 + 1.2 * h2(i + 5.5));
  float tw = 0.45 + 0.55 * sin(uT * (0.5 + r) + r * 90.0);
  return (1.0 - smoothstep(rad * 0.25, rad, length(f - o))) * tw * tw;
}
void main(){
  // meme cadrage que la video (uBox = sa boite a l'ecran, en px du canvas, origine en haut a gauche)
  float ref = 16.0 / 9.0;
  vec2 st = (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) - uBox.xy) / uBox.zw;
  vec2 p = vec2(st.x * ref, st.y);
  float fr = floor(uT * 24.0);

  float lamp = 0.965 + 0.035 * h1(floor(uT * 12.0));   // la lampe tremble un tout petit peu
  float b = beam(p) * lamp * uOn;
  vec3 col = mix(vec3(0.86, 0.47, 0.15), vec3(1.0, 0.80, 0.50), clamp(b * 1.3, 0.0, 1.0)) * b * 1.25;

  float du = dust(p, 9.0, 1.0, 0.035) + dust(p, 16.0, 2.0, 0.045) * 0.8 + dust(p, 26.0, 3.0, 0.055) * 0.6;
  col += vec3(1.0, 0.76, 0.45) * du * (0.07 + 1.5 * b) * uOn;

  // light leaks : souffles ambres tres lents sur les bords
  float l1 = pow(1.0 - st.x, 5.0) * vn(vec2(uT * 0.22, st.y * 1.5));
  float l2 = pow(st.x, 7.0) * vn(vec2(uT * 0.18 + 9.0, st.y * 1.3 + 3.0));
  col += (vec3(0.95, 0.46, 0.15) * l1 * 0.09 + vec3(0.95, 0.50, 0.16) * l2 * 0.09) * uOn;

  // rayures fines et poussieres de pellicule, rares, changees toutes les 2-3 images
  float k = floor(uT * 9.0);
  for (int i = 0; i < 2; i++) {
    float s = k + float(i) * 31.0, on = step(0.80, h1(s + 0.3));
    float x = h1(s + 1.7) * ref + 0.004 * sin(p.y * 7.0 + s);
    float y0 = h1(s + 4.1) * 1.2 - 0.3;
    col += vec3(1.0, 0.86, 0.66) * on * (1.0 - smoothstep(0.0, 0.0011, abs(p.x - x))) * smoothstep(y0, y0 + 0.12, p.y) * (1.0 - smoothstep(y0 + 0.5, y0 + 0.8, p.y)) * 0.11 * uOn;
  }

  float g = h2(floor(gl_FragCoord.xy) + mod(fr, 97.0) * vec2(37.0, 17.0)) - 0.5;   // grain
  col += max(g, 0.0) * 0.02;
  gl_FragColor = vec4(col, 1.0);
}`;

export function createLoaderFx(canvas, { still = false, frame } = {}) {
  const none = { power() {}, stop() {} };
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!gl) return none;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[CINESCAPE] effets de l’intro indisponibles :', gl.getProgramInfoLog(prog));
    return none; // la video reste visible sans les effets
  }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n) => gl.getUniformLocation(prog, n);
  const uRes = u('uRes'), uBox = u('uBox'), uT = u('uT'), uOn = u('uOn');

  let raf = 0, last = -1, on = 0;
  const t0 = performance.now();
  function resize() {
    // jamais plus de 1920 px de large : le grain doit rester gros et le GPU libre pour la salle
    const k = Math.min(1, 1920 / innerWidth);
    canvas.width = Math.round(innerWidth * k);
    canvas.height = Math.round(innerHeight * k);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // boite de la video (sinon plein ecran) ; offset* ignore le zoom de l'ouverture
    const b = frame?.offsetWidth ? [frame.offsetLeft, frame.offsetTop, frame.offsetWidth, frame.offsetHeight] : [0, 0, innerWidth, innerHeight];
    gl.uniform4f(uBox, ...b.map((v) => v * k));
    last = -1;
  }
  function draw(now) {
    raf = requestAnimationFrame(draw);
    const t = still ? 4 : (now - t0) / 1000 + 4;
    const frame = Math.floor(t * 30);
    if (frame === last && on === draw.on) return; // 30 images/s suffisent
    last = frame; draw.on = on;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uT, t);
    gl.uniform1f(uOn, on);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  addEventListener('resize', resize);
  resize();
  raf = requestAnimationFrame(draw);
  return {
    power(v) { on = v; }, // 0 = lampe eteinte, 1 = allumee
    stop() {
      if (!raf) return;
      cancelAnimationFrame(raf); raf = 0;
      removeEventListener('resize', resize);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
