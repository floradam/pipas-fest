/* =========================================================
   PIPAS FEST — interazioni
   1. Gradiente "lava" animato (WebGL)
   2. Carte che si girano (sezione "Quattro")
   2b. Pass del festival sfogliabili + braci
   2c. Palette del dress code in JPG
   2d. Line-up con timbri "top secret"
   2e. RSVP con biglietto personalizzato
   4. Countdown
   5. Copia IBAN
   6. Reveal on scroll
   ========================================================= */

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 1. LAVA GRADIENT ----------------------------
   Shader WebGL che riproduce il blend "flow" fornito:
   stop Madder Red .124 · Persimmon .36 · Amber .507 · Black Cherry .771.
   Un campo di rumore con domain-warping crea le forme fluide (il nastro
   ambra tra rosso e nero), le transizioni tra stop sono addolcite ma
   non sfocate, e una grana fine per pixel sta sopra a tutto.
   Se WebGL non c'è, ripiega sul vecchio gradiente 2D + grana CSS.
-------------------------------------------------------- */
const PALETTE = {
  red:    [183, 40, 46],
  orange: [237, 109, 61],
  amber:  [244, 162, 89],
  black:  [17, 8, 6],
};
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Varianti. Nel file di blend i "dividers" (.2475 / .472 / .5429) sono i
// confini tra le fasce: rosso | arancio | ambra (nastro sottile) | nero.
// "soften 23" diventa la larghezza della sfumatura su ogni confine.
const LAVA_RAMPS = {
  hero: {
    cols: [PALETTE.red, PALETTE.orange, PALETTE.amber, PALETTE.black],
    div:  [0.2475, 0.4720, 0.5429],
    soft: 0.075,
    center: 0.36,  // quanto "pesa" ciascuna fascia: più basso = meno nero
    amp: 0.5,
    bias: 0.30,    // nero in alto a destra, rosso in basso a sinistra
  },
  // sezione festival: quasi tutto nero, con vene sottili rosse → ambra
  // che si muovono come crepe di lava, e pozze rosso scuro tra una vena e l'altra
  magma: {
    cols: [PALETTE.black, PALETTE.red, PALETTE.amber, [52, 12, 10]],
    div:  [0.50, 0.548, 0.588],
    soft: 0.022,
    center: 0.42,
    amp: 0.55,
    bias: 0.06,
    scale: 2.1,    // forme più fitte: vene sottili invece di grandi fasce
  },
  dark: {
    cols: [PALETTE.black, [64, 16, 14], [150, 38, 36], PALETTE.black],
    div:  [0.36, 0.56, 0.66],
    soft: 0.09,
    center: 0.34,
    amp: 0.5,
    bias: 0.12,
  },
};

const LAVA_VERT = `
attribute vec2 a_pos;
void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`;

const LAVA_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2  u_res;
uniform float u_time;
uniform float u_bias;
uniform float u_grain;
uniform float u_gsize;
uniform float u_center;
uniform float u_amp;
uniform float u_soft;
uniform float u_scale;
uniform vec3  u_col[4];
uniform vec3  u_div;

// 2D simplex noise (Ashima Arts / Stefan Gustavson, MIT)
vec3 permute(vec3 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m; m = m*m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
  vec3 g;
  g.x  = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float hash(vec2 p){
  p = fract(p * vec2(443.897, 441.423));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x);
}

vec3 ramp(float f){
  vec3 c = mix(u_col[0], u_col[1], smoothstep(u_div.x - u_soft, u_div.x + u_soft, f));
  c = mix(c, u_col[2], smoothstep(u_div.y - u_soft, u_div.y + u_soft, f));
  c = mix(c, u_col[3], smoothstep(u_div.z - u_soft, u_div.z + u_soft, f));
  return c;
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  // forme grandi: pochissime "isole" di colore per schermata
  p *= u_scale * 0.62 / max(1.0, aspect * 0.6);
  float t = u_time;

  // un solo livello di domain warping, ampiezza contenuta:
  // piega il campo in curve a "S" senza frammentarlo
  vec2 q = vec2(
    snoise(p * 0.9 + vec2(0.0, t * 0.50)),
    snoise(p * 0.9 + vec2(5.2, 1.3) - vec2(t * 0.40, 0.0))
  );
  float n = snoise(p + q * 0.62 + vec2(t * 0.16, -t * 0.11));
  n = n * 0.85 + 0.15 * snoise(p * 1.9 - q * 0.4 + t * 0.2);

  // diagonale: nero in alto a destra, rosso in basso a sinistra
  float diag = (uv.x * 0.9 + uv.y * 1.1) - 1.0;
  float f = u_center + n * u_amp + diag * u_bias;
  f = clamp(f, 0.0, 1.0);

  vec3 col = ramp(f) / 255.0;

  // grana: fissa sullo schermo, monocromatica, un filo più forte sugli scuri.
  // Granelli di circa 2 punti, morbidi (rumore interpolato) invece del singolo pixel
  vec2 gp = gl_FragCoord.xy / u_gsize;
  vec2 gi = floor(gp), gf = fract(gp);
  gf = gf * gf * (3.0 - 2.0 * gf);
  float g = mix(mix(hash(gi), hash(gi + vec2(1.0, 0.0)), gf.x),
                mix(hash(gi + vec2(0.0, 1.0)), hash(gi + vec2(1.0, 1.0)), gf.x), gf.y) - 0.5;
  col += g * u_grain * (0.75 + 0.5 * (1.0 - dot(col, vec3(0.299, 0.587, 0.114))));

  gl_FragColor = vec4(col, 1.0);
}`;

class LavaGL {
  constructor(canvas, gl) {
    this.canvas = canvas;
    this.gl = gl;
    this.variant = LAVA_RAMPS[canvas.dataset.lavaVariant] ? canvas.dataset.lavaVariant : 'hero';
    this.t = Math.random() * 40;
    this.speed = 0.042;               // ≈ "speed 30": fluido ma tranquillo
    this.running = false;
    if (!this.build()) throw new Error('shader');
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([e]) => (e.isIntersecting ? this.start() : this.stop()), { threshold: 0.01 })
      .observe(canvas);
    this.draw();
  }

  build() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, LAVA_VERT), fs = sh(gl.FRAGMENT_SHADER, LAVA_FRAG);
    if (!vs || !fs) return false;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const R = LAVA_RAMPS[this.variant];
    gl.uniform3fv(gl.getUniformLocation(prog, 'u_col'), new Float32Array(R.cols.flat()));
    gl.uniform3fv(gl.getUniformLocation(prog, 'u_div'), new Float32Array(R.div));
    gl.uniform1f(gl.getUniformLocation(prog, 'u_soft'), R.soft);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_scale'), R.scale || 1);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_center'), R.center);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_amp'), R.amp);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_bias'), R.bias);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_grain'), 0.1);    // il rumore interpolato è più tenue del pixel singolo
    this.uGsize = gl.getUniformLocation(prog, 'u_gsize');
    this.uRes = gl.getUniformLocation(prog, 'u_res');
    this.uTime = gl.getUniformLocation(prog, 'u_time');
    return true;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // risoluzione piena (max 2×) così i bordi della lava restano nitidi
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.gl.uniform2f(this.uRes, this.canvas.width, this.canvas.height);
    this.gl.uniform1f(this.uGsize, 2.2 * dpr);   // granello ≈ 2,2 punti CSS su ogni schermo
    this.draw();
  }

  draw() {
    this.gl.uniform1f(this.uTime, this.t);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  loop = (now) => {
    if (!this.running) return;
    const dt = Math.min(64, now - (this.last || now));
    this.last = now;
    this.t += (dt / 1000) * this.speed;
    this.draw();
    this.raf = requestAnimationFrame(this.loop);
  };

  start() {
    if (this.running || prefersReduced) return;
    this.running = true;
    this.last = 0;
    this.raf = requestAnimationFrame(this.loop);
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}

/* Fallback 2D (senza WebGL) */
class Lava2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.variant = canvas.dataset.lavaVariant || 'hero';
    this.low = document.createElement('canvas');
    this.lctx = this.low.getContext('2d');
    this.t = Math.random() * 1000;
    this.speed = 0.00035; // ≈ "speed 30"
    this.running = false;
    this.blobs = this.makeBlobs();
    this.resize();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas);
    // anima solo quando è visibile
    new IntersectionObserver(([e]) => (e.isIntersecting ? this.start() : this.stop()), { threshold: 0.01 })
      .observe(canvas);
    this.draw();
  }

  makeBlobs() {
    // blob che vagano: colore, ampiezza, frequenze (lissajous), raggio
    const dark = this.variant === 'dark';
    return [
      { c: PALETTE.red,    cx: .25, cy: .30, ax: .22, ay: .18, fx: .9,  fy: 1.3, r: .62, a: dark ? .55 : .95 },
      { c: PALETTE.orange, cx: .62, cy: .40, ax: .25, ay: .22, fx: 1.1, fy: .7,  r: .55, a: dark ? .45 : .95 },
      { c: PALETTE.amber,  cx: .80, cy: .58, ax: .18, ay: .20, fx: .6,  fy: 1.0, r: .48, a: dark ? .35 : .9 },
      { c: PALETTE.red,    cx: .45, cy: .78, ax: .28, ay: .14, fx: 1.4, fy: .8,  r: .50, a: dark ? .45 : .8 },
      { c: PALETTE.black,  cx: .55, cy: 1.05, ax: .30, ay: .10, fx: .8,  fy: 1.2, r: .75, a: 1 },
      { c: PALETTE.black,  cx: .10, cy: .95, ax: .20, ay: .12, fx: 1.2, fy: .9,  r: .55, a: .9 },
    ];
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.w = this.canvas.width = Math.round(r.width / 2);
    this.h = this.canvas.height = Math.round(r.height / 2);
    // canvas a bassa risoluzione: ~1/10, min 96px di lato
    const scale = 0.1;
    this.low.width = Math.max(96, Math.round(r.width * scale));
    this.low.height = Math.max(96, Math.round(r.height * scale));
    this.draw();
  }

  draw() {
    const { lctx: g, low } = this;
    const W = low.width, H = low.height, t = this.t;
    const dark = this.variant === 'dark';

    // base: gradiente diagonale con gli stop del file
    const base = g.createLinearGradient(0, 0, W * .35, H);
    if (dark) {
      base.addColorStop(0,    rgba(PALETTE.black));
      base.addColorStop(.45,  rgba([70, 20, 18]));
      base.addColorStop(1,    rgba(PALETTE.black));
    } else {
      base.addColorStop(0,    rgba(PALETTE.red));
      base.addColorStop(.124, rgba(PALETTE.red));
      base.addColorStop(.36,  rgba(PALETTE.orange));
      base.addColorStop(.507, rgba(PALETTE.amber));
      base.addColorStop(.771, rgba(PALETTE.black));
      base.addColorStop(1,    rgba(PALETTE.black));
    }
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);

    // blob
    for (const b of this.blobs) {
      const x = (b.cx + Math.sin(t * b.fx) * b.ax) * W;
      const y = (b.cy + Math.cos(t * b.fy) * b.ay) * H;
      const r = b.r * Math.max(W, H);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rgba(b.c, b.a));
      grad.addColorStop(.55, rgba(b.c, b.a * .55));
      grad.addColorStop(1, rgba(b.c, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }

    // upscale morbido
    const c = this.ctx;
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(low, 0, 0, this.w, this.h);
  }

  loop = (now) => {
    if (!this.running) return;
    const dt = Math.min(64, now - (this.last || now));
    this.last = now;
    this.t += dt * this.speed;
    this.draw();
    this.raf = requestAnimationFrame(this.loop);
  };

  start() {
    if (this.running || prefersReduced) return;
    this.running = true;
    this.last = 0;
    this.raf = requestAnimationFrame(this.loop);
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}

document.querySelectorAll('[data-lava]').forEach((c) => {
  const gl = c.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (gl) {
    try { new LavaGL(c, gl); return; } catch (_) { /* ripiega sotto */ }
  }
  document.documentElement.classList.add('no-webgl');
  new Lava2D(c);
});

/* ---------- 2. CARTE "QUATTRO" -------------------------
   Ogni carta mostra l'icona; al tocco si gira e mostra la foto.
   Un secondo tocco la rigira.
-------------------------------------------------------- */
(function flipCards() {
  document.querySelectorAll('.flip').forEach((card, i, all) => {
    card.addEventListener('click', () => {
      const on = !card.classList.contains('is-flipped');
      card.classList.toggle('is-flipped', on);
      card.setAttribute('aria-pressed', String(on));
      card.setAttribute('aria-label',
        `Carta ${i + 1} di ${all.length}: ${on ? 'foto visibile, tocca per rigirarla' : 'girala per vedere la foto'}`);
    });
  });
})();

/* ---------- 2b. FESTIVAL: PASS SFOGLIABILI + BRACI ------
   I tre pass sono una pila. Si sfogliano con lo swipe (dito o mouse),
   con le frecce o con ← → da tastiera. Quando la pila entra in vista
   le carte "eruttano" dal basso una dopo l'altra.
-------------------------------------------------------- */
(function passDeck() {
  const stack = document.querySelector('.pass-stack');
  if (!stack) return;
  const passes = [...stack.querySelectorAll('.pass')];
  const counter = document.querySelector('[data-pass-index]');
  // pila che si consuma: cur è la carta in cima. Le carte già viste escono
  // di scena; sull'ultima (il dress code) sotto non resta più niente.
  let cur = 0;
  const last = passes.length - 1;
  const arrows = [...document.querySelectorAll('.pass-arrow')];
  const deck = stack.closest('.pass-deck');
  const track = stack.closest('.pass-track');
  let busy = false;

  passes.forEach((el, i) => el.style.setProperty('--k', i));

  function render() {
    passes.forEach((el, i) => {
      const pos = i - cur;
      el.dataset.pos = pos < 0 ? 'gone' : pos;
      const hidden = pos !== 0;
      el.inert = hidden;                   // link e bottoni solo sulla carta in cima
      el.setAttribute('aria-hidden', String(hidden));
    });
    if (counter) counter.textContent = String(cur + 1).padStart(2, '0');
    stack.style.setProperty('--p', 0);
    deck && deck.classList.toggle('is-last', cur === last);
    arrows.forEach((b) => { b.disabled = b.dataset.dir === '1' ? cur === last : cur === 0; });
  }

  const flyDistance = (el) => window.innerWidth * 0.6 + el.offsetWidth;

  // la carta in cima vola via e la successiva sale
  function next(dir = 1) {
    if (busy || cur === last) return;
    busy = true;
    const el = passes[cur];
    el.classList.remove('is-dragging');
    el.classList.add('is-flying');
    const m = new DOMMatrix(getComputedStyle(el).transform);
    el.style.transform = `translate(${dir * flyDistance(el)}px, ${m.f - 40}px) rotate(${dir * 28}deg)`;
    el.style.opacity = '0';
    stack.style.setProperty('--p', 1);
    setTimeout(() => {
      el.classList.remove('is-flying');
      el.style.transition = 'none';
      el.style.transform = '';
      el.style.opacity = '';
      cur += 1;
      render();                           // la carta uscita resta fuori scena, invisibile
      void el.offsetWidth;
      el.style.transition = '';
      busy = false;
    }, 420);
  }

  // la carta precedente rientra da sinistra e torna in cima
  function prev() {
    if (busy || cur === 0) return;
    busy = true;
    cur -= 1;
    render();
    setTimeout(() => { busy = false; }, 450);
  }

  // ----- swipe -----
  let drag = null;
  stack.addEventListener('pointerdown', (e) => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = passes[cur];
    if (!el.contains(e.target)) return;
    drag = { el, id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, t: performance.now(), active: false };
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.dx = e.clientX - drag.x0;
    drag.dy = e.clientY - drag.y0;
    if (!drag.active) {
      // si "prende" la carta solo con un gesto orizzontale deciso;
      // un gesto verticale lascia scorrere la pagina
      if (Math.abs(drag.dx) > 8 && Math.abs(drag.dx) > Math.abs(drag.dy)) {
        drag.active = true;
        drag.el.classList.add('is-dragging');
        try { drag.el.setPointerCapture(drag.id); } catch (_) {}
      } else if (Math.abs(drag.dy) > 10) {
        drag = null;
        return;
      } else return;
    }
    // sull'ultima carta il trascinamento fa resistenza: non c'è niente dopo
    const dx = cur === last ? drag.dx * 0.3 : drag.dx;
    const dy = drag.dy;
    drag.el.style.transform = `translate(${dx}px, ${dy * 0.25}px) rotate(${dx * 0.06}deg)`;
    stack.style.setProperty('--p', Math.min(1, Math.abs(dx) / 220).toFixed(3));
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.active) return;
    const v = d.dx / Math.max(1, performance.now() - d.t);
    // dopo un trascinamento, il click che segue non deve aprire i link
    stack.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); }, { capture: true, once: true });
    setTimeout(() => d.el.classList.remove('is-dragging'), 0);
    if (cur < last && (Math.abs(d.dx) > Math.min(110, d.el.offsetWidth * 0.3) || Math.abs(v) > 0.55)) {
      next(Math.sign(d.dx) || 1);
    } else {
      d.el.classList.remove('is-dragging');
      d.el.style.transform = '';
      stack.style.setProperty('--p', 0);
    }
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // ----- frecce e tastiera -----
  document.querySelectorAll('.pass-arrow').forEach((b) =>
    b.addEventListener('click', () => (b.dataset.dir === '1' ? next(1) : prev())));
  stack.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  });

  // ----- sfoglio automatico con lo scroll -----
  // La pila resta ferma al centro dello schermo mentre si scorre il
  // binario sotto di lei: ogni tratto di scroll fa passare una carta.
  // Così anche chi non sa dello swipe vede tutte e tre le carte.
  const head = document.querySelector('.festival-grid .section-head');
  const HOLD = 0.5;   // sosta extra sull'ultima carta, in tratti di scroll
  let scrollIdx = 0, want = null, goingDown = true, stepping = false;

  function layout() {
    if (!track) return;
    const vh = document.documentElement.clientHeight;
    const dh = deck.offsetHeight;
    const pin = dh <= vh - 24;
    track.classList.toggle('no-pin', !pin);
    // un tratto per carta + mezzo tratto extra: l'ultima carta (la palette)
    // resta ferma per uno scroll a vuoto prima che la pagina riparta
    track.style.setProperty('--steps', passes.length + HOLD);
    track.style.setProperty('--pin-top', `${Math.max(12, Math.round((vh - dh) / 2))}px`);
    if (head) head.parentElement.style.setProperty('--pin-head', `${Math.max(12, Math.round((vh - head.offsetHeight) / 2))}px`);
    onScroll();
  }

  function drive() {
    if (stepping) return;
    const step = () => {
      if (want === null || cur === want) { stepping = false; return; }
      stepping = true;
      goingDown ? next(1) : prev();
      setTimeout(step, 470);
    };
    step();
  }

  function onScroll() {
    if (!track || track.classList.contains('no-pin') || !stack.classList.contains('is-settled')) return;
    const top = parseFloat(track.style.getPropertyValue('--pin-top')) || 16;
    const range = track.offsetHeight - deck.offsetHeight;
    const p = Math.min(1, Math.max(0, (top - track.getBoundingClientRect().top) / Math.max(1, range)));
    // tratti uguali per ogni carta; l'ultimo è lungo 1 + HOLD tratti:
    // è lo "scroll a vuoto" sulla palette, poi la pagina riparte
    const idx = Math.min(passes.length - 1, Math.floor(p * (passes.length + HOLD)));
    // si muove solo quando lo scroll passa una soglia: una scelta fatta
    // a mano con swipe o frecce resta finché non si scorre oltre
    if (idx !== scrollIdx) {
      goingDown = idx > scrollIdx;
      scrollIdx = idx;
      want = idx;
      drive();
    }
  }

  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; onScroll(); });
  }, { passive: true });
  let lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', () => {
    // ignora i piccoli salti d'altezza della barra degli indirizzi su telefono
    if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 120) return;
    lastW = window.innerWidth; lastH = window.innerHeight;
    layout();
  });
  if (document.fonts) document.fonts.ready.then(layout);
  layout();

  // ----- eruzione all'ingresso in vista -----
  render();
  const erupt = () => {
    stack.classList.add('is-erupted');
    setTimeout(() => { stack.classList.add('is-settled'); onScroll(); }, 1600);
  };
  if (prefersReduced || !('IntersectionObserver' in window)) {
    stack.classList.add('is-erupted', 'is-settled');
  } else {
    const io = new IntersectionObserver(([en]) => {
      if (en.isIntersecting) { erupt(); io.disconnect(); }
    }, { threshold: 0.25 });
    io.observe(stack);
  }
})();

(function embers() {
  const section = document.querySelector('.lineup-section');
  const box = section && section.querySelector('.embers');
  if (!box || prefersReduced) return;
  const n = window.innerWidth < 600 ? 16 : 30;
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < n; i++) {
    const e = document.createElement('span');
    e.className = 'ember';
    const d = rnd(7, 15);
    e.style.cssText =
      `--x:${rnd(0, 100).toFixed(1)}%;--s:${rnd(2, 6).toFixed(1)}px;--d:${d.toFixed(1)}s;` +
      `--delay:${(-rnd(0, d)).toFixed(1)}s;--dx:${rnd(-60, 60).toFixed(0)}px;--o:${rnd(.5, 1).toFixed(2)}`;
    box.appendChild(e);
  }
  const setTravel = () => section.style.setProperty('--travel', `${section.offsetHeight + 40}px`);
  setTravel();
  new ResizeObserver(setTravel).observe(section);
  // le braci si muovono solo quando la sezione è visibile
  new IntersectionObserver(([en]) => section.classList.toggle('is-live', en.isIntersecting))
    .observe(section);
})();

/* ---------- 2c. PALETTE DRESS CODE IN JPG ---------------
   Disegna su canvas un'immagine verticale 1080×1920 (va bene anche
   come sfondo del telefono) con logo, toni caldi e data.
   iPhone: Safari non salva in Foto da un download, quindi si apre il
   menu di condivisione ("Salva immagine"). Android e computer: download.
   L'immagine si prepara in anticipo, così il menu di condivisione
   parte subito dentro il tocco (iOS lo richiede).
-------------------------------------------------------- */
(function palette() {
  const btn = document.querySelector('[data-save-palette]');
  if (!btn) return;
  const label = btn.querySelector('span');
  const original = label.textContent;
  const FILE = 'pipas-fest-palette.jpg';
  const TONES = ['#b7282e', '#ed6d3d', '#f4a259', '#8c3a1f', '#e3c49a'];
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ready = null;   // Promise<File>

  async function render() {
    await Promise.all([
      document.fonts.load('130px Broadsheet'),
      document.fonts.load('italic 64px Broadsheet'),
      document.fonts.load('500 38px "DM Sans"'),
    ]).catch(() => {});
    const W = 1080, H = 1920;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');

    // fondo black cherry con un alone caldo in basso
    g.fillStyle = '#110806';
    g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W / 2, H * 0.62, 50, W / 2, H * 0.62, H * 0.6);
    glow.addColorStop(0, 'rgba(237,109,61,.30)');
    glow.addColorStop(.5, 'rgba(183,40,46,.12)');
    glow.addColorStop(1, 'rgba(17,8,6,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // logo (stesso tracciato SVG del sito)
    const d = document.getElementById('mark-path')?.getAttribute('d');
    if (d) {
      const markW = 300, scale = markW / 465.63;
      g.save();
      g.translate((W - markW) / 2, 150);
      g.scale(scale, scale);
      g.fillStyle = '#fbf8f3';
      g.fill(new Path2D(d));
      g.restore();
    }

    g.textAlign = 'center';
    g.fillStyle = '#fbf8f3';
    g.font = '130px Broadsheet, Georgia, serif';
    g.fillText('Pipas Fest', W / 2, 520);
    g.fillStyle = '#f4a259';
    g.font = 'italic 64px Broadsheet, Georgia, serif';
    g.fillText('dress code · toni caldi', W / 2, 610);

    // cinque strisce verticali, come un campionario di vernici
    const x0 = 90, y0 = 700, w = W - 180, h = 900, gap = 14;
    const sw = (w - gap * (TONES.length - 1)) / TONES.length;
    TONES.forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x0 + i * (sw + gap), y0, sw, h, 26);
      g.fill();
    });

    g.fillStyle = 'rgba(251,248,243,.78)';
    g.font = '500 38px "DM Sans", Helvetica, Arial, sans-serif';
    g.fillText('21 · 05 · 2027', W / 2, 1720);
    g.fillStyle = 'rgba(251,248,243,.55)';
    g.font = '500 32px "DM Sans", Helvetica, Arial, sans-serif';
    g.fillText('Brandito’s · Torre del Greco', W / 2, 1772);

    // grana leggera, come nel resto del sito
    const n = document.createElement('canvas');
    n.width = n.height = 256;
    const ng = n.getContext('2d');
    const img = ng.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 22;
    }
    ng.putImageData(img, 0, 0);
    g.fillStyle = g.createPattern(n, 'repeat');
    g.fillRect(0, 0, W, H);

    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.92));
    return new File([blob], FILE, { type: 'image/jpeg' });
  }

  const prepare = () => (ready = ready || render());

  // si prepara quando la sezione festival si avvicina, o al primo tocco
  const section = document.getElementById('festival');
  if (section && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(([en]) => {
      if (en.isIntersecting) { prepare(); io.disconnect(); }
    }, { rootMargin: '400px 0px' });
    io.observe(section);
  }
  btn.addEventListener('pointerdown', prepare, { passive: true });

  function done(text) {
    label.textContent = text;
    btn.classList.add('is-done');
    setTimeout(() => { label.textContent = original; btn.classList.remove('is-done'); }, 2600);
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    done('Scaricata ✓');
  }

  btn.addEventListener('click', async () => {
    btn.setAttribute('aria-busy', 'true');
    try {
      const file = await prepare();
      if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Pipas Fest · palette dress code' });
          done('Salvata ✓');
        } catch (err) {
          if (err && err.name === 'AbortError') return;  // menu chiuso senza salvare
          download(file);
        }
      } else {
        download(file);
      }
    } finally {
      btn.removeAttribute('aria-busy');
    }
  });
})();

/* ---------- 2d. LINE-UP: TIMBRI TOP SECRET --------------
   Toccando il timbro, trema e dice che è una sorpresa.
-------------------------------------------------------- */
(function stamps() {
  document.querySelectorAll('.stamp').forEach((st) => {
    st.addEventListener('click', () => {
      st.classList.remove('is-shaking');
      void st.offsetWidth;
      st.classList.add('is-shaking');
      st.querySelector('.stamp-tip')?.remove();
      const tip = document.createElement('span');
      tip.className = 'stamp-tip';
      tip.textContent = 'Lo scoprirai il 21 maggio 🤫';
      st.appendChild(tip);
      setTimeout(() => tip.remove(), 1900);
    });
  });
})();

/* ---------- 2e. RSVP + BIGLIETTO PERSONALIZZATO --------
   1. L'invitato scrive il suo nome e lo sceglie dai suggerimenti
      (lista in js/guests.js; maiuscole e accenti non contano).
   2. Compare il form: ci sarai? email, restrizioni alimentari, necessità.
   3. "Scarica il tuo biglietto" invia la risposta all'endpoint
      (che la salva su Notion) e, se viene, genera il biglietto
      d'ingresso col suo nome come JPG da tenere nel telefono.
-------------------------------------------------------- */
(function rsvp() {
  const form = document.querySelector('.rsvp-form');
  if (!form) return;
  const input = form.querySelector('#guest');
  const list = form.querySelector('#guest-list');
  const details = form.querySelector('.rsvp-details');
  const whenYes = form.querySelector('.when-yes');
  const submit = form.querySelector('.rsvp-submit');
  const submitLabel = form.querySelector('[data-submit-label]');
  const status = form.querySelector('.form-status');
  const result = document.querySelector('.ticket-result');
  const ticketImg = result.querySelector('.ticket-img');
  const saveBtn = result.querySelector('[data-save-ticket]');
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ticketFile = null;

  // --- lista invitati, in ordine alfabetico ---
  const guests = [...new Set((window.PIPAS_GUESTS || []).map((n) => String(n).trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' }));

  // --- campo nome con ricerca (combobox ARIA) ---
  const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const index = guests.map((name) => ({ name, key: fold(name) }));
  // la lista intera non si mostra mai: i suggerimenti compaiono solo
  // dopo qualche lettera, e solo i primi, così nessuno sfoglia gli invitati
  const MIN_CHARS = 3;
  const MAX_SHOWN = 5;
  let chosen = '';
  let matches = [];
  let active = -1;

  function choose(name) {
    chosen = name;
    input.value = name;
    input.removeAttribute('aria-invalid');
    closeList();
    const first = details.hidden;
    details.hidden = false;
    result.hidden = true;
    setStatus('');
    if (first) setTimeout(() => details.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'nearest' }), 80);
  }

  function filter(q) {
    const f = fold(q);
    if (f.length < MIN_CHARS) return [];
    // prima chi ha una parola che inizia così, poi chi lo contiene in mezzo
    const starts = [], inside = [];
    for (const g of index) {
      const at = g.key.indexOf(f);
      if (at < 0) continue;
      (at === 0 || g.key[at - 1] === ' ' ? starts : inside).push(g);
    }
    return starts.concat(inside).slice(0, MAX_SHOWN);
  }

  function highlight(li, name, q) {
    const f = fold(q);
    const at = f ? fold(name).indexOf(f) : -1;
    // fold() non cambia la lunghezza dei nomi senza spazi doppi, quindi gli indici coincidono
    if (at < 0 || fold(name).length !== name.length) { li.textContent = name; return; }
    const mark = document.createElement('mark');
    mark.textContent = name.slice(at, at + f.length);
    li.append(name.slice(0, at), mark, name.slice(at + f.length));
  }

  function renderList() {
    matches = filter(input.value);
    list.replaceChildren();
    if (fold(input.value).length < MIN_CHARS) { closeList(); return; }
    if (!matches.length) {
      const li = document.createElement('li');
      li.className = 'combo-empty';
      li.setAttribute('role', 'presentation');
      li.textContent = 'Nessun invitato con questo nome. Prova solo con il nome, oppure scrivi su WhatsApp a Flora o Francesca.';
      list.append(li);
    }
    matches.forEach((g, i) => {
      const li = document.createElement('li');
      li.className = 'combo-opt';
      li.id = `guest-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(g.name === chosen));
      li.setAttribute('aria-label', g.name);   // il nome intero anche se in parte evidenziato
      highlight(li, g.name, input.value);
      list.append(li);
    });
    setActive(matches.length ? 0 : -1);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function setActive(i) {
    list.querySelector('.is-active')?.classList.remove('is-active');
    active = i;
    if (i < 0) { input.removeAttribute('aria-activedescendant'); return; }
    const li = list.children[i];
    li.classList.add('is-active');
    input.setAttribute('aria-activedescendant', li.id);
    li.scrollIntoView({ block: 'nearest' });
  }

  function closeList() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  input.addEventListener('focus', () => {
    renderList();
    // sul telefono la tastiera copre metà schermo: porta il campo in alto
    if (matchMedia('(pointer:coarse)').matches) {
      setTimeout(() => input.closest('.combo').scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' }), 250);
    }
  });
  input.addEventListener('click', () => { if (list.hidden) renderList(); });
  input.addEventListener('input', () => {
    // se il testo è proprio un nome della lista lo consideriamo scelto
    const exact = index.find((g) => g.key === fold(input.value));
    chosen = exact ? exact.name : '';
    input.removeAttribute('aria-invalid');
    renderList();
  });
  input.addEventListener('keydown', (e) => {
    const open = !list.hidden;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) renderList();
      if (matches.length) setActive(Math.min(active + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && matches.length) setActive(Math.max(active - 1, 0));
    } else if (e.key === 'Enter') {
      // Invio nel campo nome non invia mai il form: sceglie o riapre la lista
      e.preventDefault();
      if (open && active >= 0) choose(matches[active].name);
      else if (open && matches.length === 1) choose(matches[0].name);
      else if (chosen && !details.hidden) closeList();
      else renderList();
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); closeList(); }
    }
  });
  // mousedown/touch sulla lista non deve togliere il focus al campo prima del clic
  list.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('.combo-opt');
    if (li) choose(matches[[...list.children].indexOf(li)].name);
  });
  // la lista si chiude toccando fuori o passando a un altro campo
  // (non sul blur: sul telefono toccare la lista per scorrerla toglie il focus)
  document.addEventListener('pointerdown', (e) => {
    if (!list.hidden && !e.target.closest('.combo')) closeList();
  });
  form.addEventListener('focusin', (e) => { if (e.target !== input && !list.hidden) closeList(); });

  form.email.addEventListener('input', () => form.email.removeAttribute('aria-invalid'));

  form.addEventListener('change', (e) => {
    if (e.target.name !== 'attending') return;
    const yes = e.target.value === 'si';
    whenYes.hidden = !yes;
    submitLabel.textContent = yes ? 'Scarica il tuo biglietto' : 'Invia la risposta';
    setStatus('');
  });

  function setStatus(text, isError = false) {
    status.textContent = text;
    status.classList.toggle('is-error', isError);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = chosen;
    const attending = form.querySelector('input[name="attending"]:checked')?.value;
    if (!name) {
      input.setAttribute('aria-invalid', 'true');
      setStatus(input.value.trim() ? 'Scegli il tuo nome tra i suggerimenti della lista.' : 'Scrivi il tuo nome e sceglilo dalla lista.', true);
      input.focus();
      return;
    }
    if (!attending) { setStatus('Dicci se ci sarai: tocca una delle due risposte.', true); form.querySelector('input[name="attending"]').focus(); return; }
    const yes = attending === 'si';
    const email = form.email.value.trim();
    if (yes && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      form.email.setAttribute('aria-invalid', 'true');
      setStatus(email ? 'Controlla l’email: sembra che manchi qualcosa.' : 'Scrivi la tua email, così ti mandiamo la scaletta.', true);
      form.email.focus();
      return;
    }
    form.email.removeAttribute('aria-invalid');
    const payload = {
      name,
      attending,
      email: yes ? email : '',
      diet: yes ? form.diet.value.trim() : '',
      needs: yes ? form.needs.value.trim() : '',
      // Sì/No facoltativi: su Notion la casella si spunta solo con "Sì"
      shuttle: yes && form.querySelector('input[name="shuttle"]:checked')?.value === 'si',
      openMic: yes && form.querySelector('input[name="openmic"]:checked')?.value === 'si',
    };

    submit.setAttribute('aria-busy', 'true');
    setStatus(yes ? 'Stiamo preparando il tuo biglietto…' : 'Un attimo…');
    // il biglietto si disegna mentre la risposta viaggia
    const ticketPromise = yes ? renderTicket(name) : null;

    try {
      const endpoint = form.dataset.endpoint;
      if (endpoint) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      submit.removeAttribute('aria-busy');
      setStatus('Ops, la risposta non è arrivata. Riprova tra poco, oppure scrivici.', true);
      return;
    }

    submit.removeAttribute('aria-busy');
    if (!yes) {
      setStatus('Grazie per avercelo detto. Ci mancherai! 🧡');
      return;
    }
    ticketFile = await ticketPromise;
    if (ticketImg.src) URL.revokeObjectURL(ticketImg.src);
    ticketImg.src = URL.createObjectURL(ticketFile);
    ticketImg.alt = `Biglietto d'ingresso al Pipas Fest per ${name}`;
    result.hidden = false;
    setStatus('Fatto! Ti aspettiamo il 21 maggio 🔥');
    result.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'center' });
    // su Android e computer parte subito il download; su iPhone il menu
    // di condivisione richiede un tocco "fresco": c'è il bottone Salva
    if (!isIOS) saveTicket();
  });

  saveBtn.addEventListener('click', saveTicket);

  async function saveTicket() {
    if (!ticketFile) return;
    if (isIOS && navigator.canShare && navigator.canShare({ files: [ticketFile] })) {
      try {
        await navigator.share({ files: [ticketFile], title: 'Il mio biglietto per il Pipas Fest' });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(ticketFile);
    const a = document.createElement('a');
    a.href = url;
    a.download = ticketFile.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // --- disegno del biglietto (1080 × 1920) ---
  function hash(str) {
    let h = 2166136261;
    for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const slug = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ospite';

  async function renderTicket(name) {
    await Promise.all([
      document.fonts.load('120px Broadsheet'),
      document.fonts.load('italic 52px Broadsheet'),
      document.fonts.load('600 30px "DM Sans"'),
    ]).catch(() => {});
    const W = 1080, H = 1920;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const C = { black: '#110806', red: '#b7282e', orange: '#ed6d3d', amber: '#f4a259', cream: '#fbf8f3', ink: '#2a1712' };
    const seed = hash(name);
    const rnd = (() => { let x = seed || 1; return () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909)) >>> 0) / 4294967296; })();
    const num = String(seed % 1000).padStart(3, '0');

    // fondo lava
    const drawBg = () => {
      g.fillStyle = C.black; g.fillRect(0, 0, W, H);
      [[C.red, .2, .15, 900], [C.orange, .9, .35, 760], [C.amber, .15, .85, 620], [C.red, .85, .95, 820]].forEach(([c, x, y, r]) => {
        const gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r);
        gr.addColorStop(0, c + 'cc'); gr.addColorStop(1, c + '00');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      });
    };
    drawBg();

    // sagoma del biglietto
    const X = 90, Y = 170, TW = W - 180, TH = 1560, R = 44, CUT = Y + 1180;
    const shape = new Path2D();
    shape.roundRect(X, Y, TW, TH, R);
    g.save();
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 60; g.shadowOffsetY = 24;
    g.fillStyle = C.cream; g.fill(shape);
    g.restore();
    g.save(); g.clip(shape);

    // fascia rossa in alto con logo
    g.fillStyle = C.red; g.fillRect(X, Y, TW, 480);
    const d = document.getElementById('mark-path')?.getAttribute('d');
    if (d) {
      const mw = 250, sc = mw / 465.63;
      g.save(); g.translate((W - mw) / 2, Y + 70); g.scale(sc, sc);
      g.fillStyle = C.cream; g.fill(new Path2D(d)); g.restore();
    }
    g.textAlign = 'center';
    g.fillStyle = C.cream;
    g.font = '112px Broadsheet, Georgia, serif';
    g.fillText('Pipas Fest', W / 2, Y + 355);
    g.fillStyle = 'rgba(251,248,243,.78)';
    g.font = 'italic 50px Broadsheet, Georgia, serif';
    g.fillText('rito d’amore', W / 2, Y + 425);

    // nome
    g.fillStyle = C.black;
    const maxW = TW - 140;
    let size = 120, lines = [name];
    g.font = `${size}px Broadsheet, Georgia, serif`;
    while (g.measureText(name).width > maxW && size > 84) { size -= 4; g.font = `${size}px Broadsheet, Georgia, serif`; }
    if (g.measureText(name).width > maxW) {
      const words = name.split(/\s+/); const mid = Math.ceil(words.length / 2);
      lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
      size = 96; g.font = `${size}px Broadsheet, Georgia, serif`;
      while (Math.max(...lines.map((l) => g.measureText(l).width)) > maxW && size > 56) { size -= 4; g.font = `${size}px Broadsheet, Georgia, serif`; }
    }
    const nameY = lines.length === 1 ? Y + 720 : Y + 670;
    lines.forEach((l, i) => g.fillText(l, W / 2, nameY + i * size * 0.98));

    // informazioni
    g.strokeStyle = 'rgba(17,8,6,.14)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(X + 70, Y + 810); g.lineTo(X + TW - 70, Y + 810); g.stroke();
    const info = [
      ['QUANDO', 'Venerdì 21 maggio 2027'],
      ['ORE', 'dalle 16:00 · consegna kit'],
      ['DOVE', 'Brandito’s · Torre del Greco'],
    ];
    g.textAlign = 'left';
    info.forEach(([k, v], i) => {
      const y = Y + 890 + i * 62;
      g.fillStyle = 'rgba(17,8,6,.5)';
      g.font = '600 24px "DM Sans", Helvetica, Arial, sans-serif';
      if ('letterSpacing' in g) g.letterSpacing = '4px';
      g.fillText(k, X + 80, y);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
      g.fillStyle = C.black;
      g.font = '500 34px "DM Sans", Helvetica, Arial, sans-serif';
      g.fillText(v, X + 330, y);
    });

    // linea di strappo
    g.setLineDash([14, 12]); g.strokeStyle = 'rgba(17,8,6,.3)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(X + 40, CUT); g.lineTo(X + TW - 40, CUT); g.stroke(); g.setLineDash([]);

    // matrice: codice a barre e numero
    g.fillStyle = C.black;
    let bx = X + 80;
    while (bx < X + 470) { const w = 3 + Math.floor(rnd() * 3) * 3; g.fillRect(bx, CUT + 90, w, 150); bx += w + 5 + Math.floor(rnd() * 3) * 3; }
    g.textAlign = 'right';
    g.font = '600 24px "DM Sans", Helvetica, Arial, sans-serif';
    g.fillStyle = 'rgba(17,8,6,.55)';
    if ('letterSpacing' in g) g.letterSpacing = '4px';
    g.fillText('ALL ACCESS', X + TW - 80, CUT + 120);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.fillStyle = C.red;
    g.font = '96px Broadsheet, Georgia, serif';
    g.fillText(`N° ${num}`, X + TW - 80, CUT + 230);
    g.restore();

    // due fori sulla linea di strappo: si ridisegna lo sfondo dentro i cerchi
    const holes = new Path2D();
    holes.arc(X, CUT, 30, 0, Math.PI * 2);
    holes.moveTo(X + TW + 30, CUT); holes.arc(X + TW, CUT, 30, 0, Math.PI * 2);
    g.save(); g.clip(holes); drawBg(); g.restore();

    // sotto il biglietto
    g.textAlign = 'center';
    g.fillStyle = 'rgba(251,248,243,.85)';
    g.font = 'italic 46px Broadsheet, Georgia, serif';
    g.fillText('Biglietto valido per 1 ingresso', W / 2, Y + TH + 90);

    // grana
    const n = document.createElement('canvas'); n.width = n.height = 256;
    const ng = n.getContext('2d'); const img = ng.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 18; }
    ng.putImageData(img, 0, 0);
    g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, W, H);

    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.92));
    return new File([blob], `pipas-fest-biglietto-${slug(name)}.jpg`, { type: 'image/jpeg' });
  }
})();

/* ---------- 4. COUNTDOWN -------------------------------- */
(function countdown() {
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const target = new Date(el.dataset.countdown);
    const num = el.querySelector('.countdown-num');
    const lbl = el.querySelector('.countdown-lbl');
    const tick = () => {
      const days = Math.ceil((target - Date.now()) / 86400000);
      if (days > 1) { num.textContent = days; lbl.textContent = 'giorni al festival'; }
      else if (days === 1) { num.textContent = '1'; lbl.textContent = 'giorno. Domani!'; }
      else if (days === 0) { num.textContent = 'Oggi'; lbl.textContent = 'si balla'; }
      else { num.textContent = '♥'; lbl.textContent = 'è stato bellissimo'; }
    };
    tick();
    setInterval(tick, 60 * 60 * 1000);
  });
})();

/* ---------- 5. COPIA IBAN ------------------------------- */
(function copyIban() {
  const btn = document.querySelector('[data-copy-iban]');
  const code = document.querySelector('[data-iban]');
  if (!btn || !code) return;
  const label = btn.textContent;

  // Copia "vecchia maniera": un campo invisibile, copiato e subito rimosso.
  // Serve dove navigator.clipboard non c'è (pagine non https, es. prova da
  // telefono in rete locale) e funziona anche su iPhone. readonly evita
  // che si apra la tastiera; nessuna selezione resta visibile sulla pagina.
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;';
    document.body.appendChild(ta);
    const active = document.activeElement;
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    getSelection()?.removeAllRanges();
    if (active && active.focus) active.focus({ preventScroll: true });
    return ok;
  }

  btn.addEventListener('click', async () => {
    const iban = code.textContent.replace(/\s+/g, '');
    let ok = false;
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(iban); ok = true; } catch (_) { ok = false; }
    }
    if (!ok) ok = legacyCopy(iban);
    btn.textContent = ok ? 'Copiato ✓' : 'Copia non riuscita';
    btn.classList.toggle('is-done', ok);
    setTimeout(() => { btn.textContent = label; btn.classList.remove('is-done'); }, 2200);
  });
})();

/* ---------- 6. REVEAL ON SCROLL ------------------------- */
(function reveal() {
  const els = document.querySelectorAll('.reveal');
  if (prefersReduced || !('IntersectionObserver' in window)) {
    els.forEach((e) => e.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
})();
