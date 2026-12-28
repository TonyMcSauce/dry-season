/* Dry Season 3D hero: a cold bottle and a refracting glass standing on the still water of the
 * pans, with your night glowing along the horizon behind them, drawn with three.js (vendor/three.min.js).
 * The sky keeps time with your body: the sun goes down with your first drink and comes up when you are clear.
 * Pure helpers (glassLevel, palette, frame) work in Node for tests; create()
 * needs a browser with WebGL and returns null without one, so the page keeps
 * its flat glass. It draws only while on screen, and steps its quality down on a slow phone.
 * Browser: window.DryScene. Node: module.exports.
 */
(function (root) {
  'use strict';

  const FULL = 0.86;                  // a full glass leaves room for the foam

  /** How full the glass is: nearly full as the night starts, empty once you are clear. */
  function glassLevel(start, clear, now) {
    if (!(clear > start) || now >= clear) return 0;
    if (!Number.isFinite(clear)) return FULL;      // clear time not known: the glass stays full
    return FULL * Math.max(0, Math.min(1, (clear - now) / (clear - start)));
  }

  const hex = (h) => { const s = String(h).trim().replace('#', ''); const f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0); };
  const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };

  /** Scene colours from the app's CSS tokens, so the 3D hero matches both themes. */
  function palette(t) {
    const norm = (h) => toHex(hex(h));
    return {
      sky: [t.skyTop, t.skyMid, t.skyLow, t.horizon].map(norm),
      ground: norm(t.ground),
      hills: [mix(t.horizon, t.ink, 0.25), mix(t.horizon, t.ink, 0.5), mix(t.horizon, t.ink, 0.75)],
      acacia: mix(t.ink, t.ground, 0.08),
      bacHill: mix(t.horizon, t.ink, 0.62),
      ridge: norm(t.amber),
      stars: String(t.stars).trim() === '1'
    };
  }

  /**
   * Camera distance and aim so objects from the ground (y = 0) up to objectTop
   * fill the strip from `top` to `base` pixels of a view `height` pixels tall.
   */
  function frame(o) {
    const t = Math.tan((o.fov || 34) * Math.PI / 360);
    const span = Math.max(40, o.base - o.top);
    const dist = o.objectTop * o.height / (2 * t * span);
    const lookY = (o.base / o.height - 0.5) * 2 * dist * t;
    return { dist, lookY };
  }

  /**
   * World width of the night's hills at their depth: the view width there, with 35% room to slide when tilting.
   * The page keeps its content in a 560 px column, so the view is capped to that column. Without the cap a wide
   * desktop window stretches the curve (and its height) across the whole screen, far outside the column.
   */
  const COLUMN = 560;
  function nightSpan(o) {
    const aspect = Math.min(o.aspect, COLUMN / o.height);
    return 2 * (o.dist + 5) * Math.tan(17 * Math.PI / 180) * aspect * 1.35;
  }

  // ------------------------------------------------------------------ shaders
  const NOISE = `
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }`;

  const SKY_VERT = 'varying vec3 vDir; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }';
  // Elevation runs from 0 at the horizon to 1 at uSpan radians up: about the top of the hero.
  const SKY_FRAG = `
    varying vec3 vDir; uniform vec3 c0, c1, c2, c3, c4, uSun, uMoon; uniform float uSpan, uStars, uTime, uMoonLit, uSunLit, uEnv;
    ${NOISE}
    float starField(vec2 uv, float cut){ vec2 id = floor(uv), f = fract(uv) - .5; float h = hash(id); if (h < cut) return 0.;
      vec2 o = (vec2(hash(id + 3.1), hash(id + 7.7)) - .5) * .7; float d = length(f - o), tw = .62 + .38 * sin(uTime * (.8 + h * 2.4) + h * 90.);
      return smoothstep(.085, .0, d) * tw * (.35 + .65 * hash(id + 1.3)); }
    void main(){
      vec3 d = normalize(vDir); float el = asin(clamp(d.y, -1., 1.)), az = atan(d.x, -d.z), e = clamp(el / uSpan, 0., 1.);
      vec3 col = mix(c4, c3, smoothstep(0., .16, e)); col = mix(col, c2, smoothstep(.1, .42, e)); col = mix(col, c1, smoothstep(.34, .72, e)); col = mix(col, c0, smoothstep(.62, 1., e));
      vec3 warm = mix(c3, c4, .55);
      float sd = acos(clamp(dot(d, uSun), -1., 1.)), up = smoothstep(-.12, .02, uSun.y) * uSunLit;
      col += warm * (exp(-sd * 9.) * .75 + exp(-sd * 28.) * .8) * up;
      // thin cloud, drawn out along the horizon and lit from below
      vec2 cp = vec2(az * 5.5 + uTime * .003, el * 34.); float cl = fbm(cp + fbm(cp * .6) * 1.4);
      float band = smoothstep(.06, .3, e) * (1. - smoothstep(.55, .95, e)), cloud = smoothstep(.5, .8, cl) * band;
      vec3 lit = mix(c2 * .55, warm * 1.25, (1. - smoothstep(.1, .75, e)) * (.4 + .6 * exp(-sd * 2.2)));
      col = mix(col, lit, cloud * .6);
      if (uStars > .01) {
        vec2 q = vec2(az, el) * 57.3; float veil = smoothstep(.12, .5, e) * (1. - cloud * .8);
        float s = starField(q * 1.5, .9) + starField(q * 2.9 + 40., .86) * .55 + starField(q * .62 + 9., .93) * 1.5;
        float along = q.x * .55 + q.y - 11.; float mw = exp(-along * along / 22.) * (.3 + .9 * fbm(q * .55));
        col += (vec3(1., .95, .86) * s * 1.15 + vec3(.32, .36, .6) * mw * .2 + starField(q * 5.5, .8) * mw * .5) * uStars * veil;
      }
      float disc = 1. - smoothstep(.0215, .0232, sd);
      col = mix(col, mix(vec3(1., .5, .16), vec3(1., .9, .62), clamp((d.y - uSun.y) / .04 + .55, 0., 1.)) * 1.25, disc * uSunLit);
      if (uMoonLit > .01) {
        float md = acos(clamp(dot(d, uMoon), -1., 1.)); vec3 mx = normalize(cross(vec3(0., 1., 0.), uMoon)); vec2 mp = vec2(dot(d, mx), d.y - uMoon.y) / .0245;
        float sea = smoothstep(.42, .68, fbm(mp * 1.7 + 5.)), limb = sqrt(max(0., 1. - dot(mp, mp)));
        col += vec3(.55, .66, .95) * (exp(-md * 11.) * .3 + exp(-md * 40.) * .35) * uMoonLit;
        col = mix(col, mix(vec3(1., .93, .8), vec3(.62, .62, .68), sea * .6) * (.62 + .45 * limb), (1. - smoothstep(.0236, .0248, md)) * uMoonLit);
      }
      if (uEnv > .5) { float s = smoothstep(.55, .95, dot(d, normalize(vec3(-.7, .55, .75)))); col += vec3(1., .95, .86) * s * 2.6; col += warm * smoothstep(.75, 1., dot(d, normalize(vec3(.95, .25, -.1)))) * 2.; }
      col += (hash(gl_FragCoord.xy * .37 + fract(uTime)) - .5) / 190.;
      gl_FragColor = vec4(max(col, 0.), 1.);
      #include <encodings_fragment>
    }`;

  const WATER_VERT = 'uniform mat4 uMat; varying vec4 vUv4; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vUv4 = uMat * w; gl_Position = projectionMatrix * viewMatrix * w; }';
  const WATER_FRAG = `
    uniform sampler2D tRef; uniform vec3 uDeep, uGround; uniform float uTime, uFade, uRing; uniform vec2 uFoot; varying vec4 vUv4; varying vec3 vW;
    ${NOISE}
    void main(){
      vec3 v = cameraPosition - vW; float dist = length(v), cosA = v.y / dist;
      vec2 p = vW.xz * vec2(.9, 2.6); float t = uTime * .22;
      float n1 = vnoise(p * 1.6 + vec2(t, -t * .7)) - .5, n2 = vnoise(p * 4.1 - vec2(t * 1.3, t)) - .5;
      vec2 rip = vec2(n1 + n2 * .5, n1 * .6 - n2);
      float rd = length((vW.xz - uFoot) * vec2(1., 1.)), rw = exp(-pow((rd - uRing * .85) * 5., 2.)) * exp(-uRing * .9);
      rip += normalize(vW.xz - uFoot + 1e-4) * sin(rd * 34. - uRing * 26.) * rw * 2.2;
      float amp = .010 * smoothstep(0., 2.4, dist * .22);
      vec2 uv = vUv4.xy / vUv4.w + rip * vec2(amp * .55, amp * 1.5);
      vec3 c = texture2D(tRef, uv).rgb * .4; float b = .0035;
      c += texture2D(tRef, uv + vec2(0., b)).rgb * .18; c += texture2D(tRef, uv - vec2(0., b)).rgb * .18; c += texture2D(tRef, uv + vec2(b, b * 2.2)).rgb * .12; c += texture2D(tRef, uv - vec2(b, b * 2.2)).rgb * .12;
      float fres = mix(.5, .97, pow(1. - cosA, 3.));
      vec3 col = mix(uDeep, c, fres);
      col = mix(uGround, col, smoothstep(uFade * .15, uFade, gl_FragCoord.y));
      gl_FragColor = vec4(col, 1.);
      #include <encodings_fragment>
    }`;

  // Beer in a vessel. Everything under a level plane is beer, a band above it is foam, the rest is not there,
  // so the surface stays level while the bottle tips or the phone tilts.
  const BEER_VERT = 'varying vec3 vW, vN, vV, vL; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }';
  const BEER_FRAG = `
    uniform float uLevel, uFoam, uFoot, uTime, uFizz; uniform vec2 uTilt, uC; uniform vec3 uTop, uLow, uGlow; varying vec3 vW, vN, vV, vL;
    ${NOISE}
    void main(){
      vec2 o = vW.xz - uC; float ang = atan(vL.x, vL.z);
      float h = vW.y - uLevel - dot(uTilt, o), lace = (vnoise(vec2(ang * 5., 3.)) - .5) * .035;
      if (h > uFoam) discard;
      vec3 n = normalize(vN); float face = abs(dot(n, normalize(vV))); vec3 col;
      if (!gl_FrontFacing) { float b = vnoise(o * 46.) * .5 + vnoise(o * 95.) * .5; col = uFoam > .004 ? vec3(1., .93, .8) * (.62 + .3 * b) : uTop * .7; }
      else if (h > lace - .012 && uFoam > .004) {
        float cells = vnoise(vec2(ang * 26., vL.y * 62.)) * .6 + vnoise(vec2(ang * 60., vL.y * 130.)) * .4;
        col = vec3(1., .95, .85) * (.78 + .3 * cells) * (.6 + .46 * smoothstep(0., .8, face)); col = mix(col, uTop, .3 * (1. - smoothstep(0., .05, h)));
        col += uGlow * .22 * smoothstep(.1, -.9, n.x);
      } else {
        float t = clamp((vW.y - uFoot) / max(.2, uLevel - uFoot), 0., 1.);
        col = mix(uLow, uTop, smoothstep(0., .95, t)); col *= mix(.38, 1.12, smoothstep(.05, .8, face));
        col += uGlow * (.55 * smoothstep(.15, -.85, n.x) + .2 * smoothstep(.35, .95, n.x)) * (.45 + .55 * t);
        if (uFizz > .5) for (int k = 0; k < 2; k++) {
          float f = float(k), q = 9. + f * 7.; vec2 u = vec2(ang * q, vL.y * (15. + f * 9.)); float id = floor(u.x); u.y -= uTime * (1.1 + hash(vec2(id, f)) * 1.6);
          vec2 c = floor(u), w = fract(u) - .5; float r = hash(c + f * 9.); float d = length((w - vec2(r - .5, 0.) * .5) * vec2(1., .62));
          float on = step(.8, r) * smoothstep(.3, .7, face); col += vec3(1., .85, .5) * on * (smoothstep(.15, .09, d) - smoothstep(.1, .03, d) * .7) * .55;
        }
        col += uTop * .5 * smoothstep(-.03, 0., h);
      }
      gl_FragColor = vec4(col, 1.);
      #include <encodings_fragment>
    }`;

  // Each bead of water is a tiny lens: dark at the top, bright at the bottom, with a pinpoint of light.
  const DEW_VERT = 'varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * mv; }';
  const DEW_FRAG = `
    varying vec3 vN, vV; uniform vec3 uLight;
    void main(){ vec3 n = normalize(vN); float f = max(0., dot(n, vV)), low = smoothstep(.35, -.85, n.y);
      float spec = pow(max(0., dot(n, normalize(vec3(-.45, .62, .64)))), 70.);
      gl_FragColor = vec4(uLight * low * 1.15 + vec3(1., .97, .9) * spec * 1.8, clamp(.1 + low * .5 + (1. - f) * .28 + spec, 0., 1.));
      #include <encodings_fragment>
    }`;

  // ------------------------------------------------------------------ the scene
  function create(canvas, host, opts) {
    const THREE = root.THREE, L = root.DryLand;
    if (!THREE || !L || !canvas) return null;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
    catch (e) { return null; }
    if (!renderer.getContext()) return null;
    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const reduce = () => !!(opts.reduceMotion && opts.reduceMotion());
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1200);
    const LOOK = new THREE.Vector3(0.7, 0, 0);
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z), col = (c) => new THREE.Color(c);
    let pal = palette(opts.tokens()), dirty = true, hour = 0, shownHour = -1, envHour = -1;

    function canvasTex(w, h, draw) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      if (draw) draw(c.getContext('2d'), w, h);
      const tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 8;
      return tx;
    }
    function radial(stops) {
      return canvasTex(256, 256, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      });
    }
    const shader = (vert, frag, uniforms, more) => new THREE.ShaderMaterial(Object.assign({ vertexShader: vert, fragmentShader: frag, uniforms, toneMapped: false }, more));
    // Flat pictures standing in the scene. They blend, yet count as opaque, so the glass can bend the light from them.
    const picture = (map, more) => new THREE.MeshBasicMaterial(Object.assign({ map, transparent: false, blending: THREE.CustomBlending, depthWrite: false, toneMapped: false }, more));

    // ---- the sky
    const skyU = { c0: { value: col('#000') }, c1: { value: col('#000') }, c2: { value: col('#000') }, c3: { value: col('#000') }, c4: { value: col('#000') },
      uSun: { value: V3(0, 0, -1) }, uMoon: { value: V3(0, 0, -1) }, uSpan: { value: 0.3 }, uStars: { value: 1 }, uTime: { value: 0 }, uMoonLit: { value: 0 }, uSunLit: { value: 1 }, uEnv: { value: 0 } };
    const skyMat = shader(SKY_VERT, SKY_FRAG, skyU, { side: THREE.BackSide, depthWrite: false, depthTest: false });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

    // ---- the land: far hills and bush, a great baobab, an acacia, and a family of elephants
    const LAND_W = 2048, LAND_H = 256;
    const strip = (draw) => canvasTex(LAND_W, LAND_H, (g, w, h) => { g.fillStyle = '#FFF'; draw(g, w, h); });
    const plane = (tex, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), picture(tex)); m.renderOrder = order; m.frustumCulled = false; scene.add(m); return m; };
    const farHills = plane(strip((g, w, h) => {
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, h - 46 - 34 * Math.sin(x * 0.0042 + 1) - 20 * Math.sin(x * 0.0113 + 2) - 7 * Math.sin(x * 0.031));
      g.lineTo(w, h); g.fill();
    }), -9);
    const farBush = plane(strip((g, w, h) => { L.bush(g, w, h - 6, 44, 4); }), -8);
    const nearBush = plane(strip((g, w, h) => { L.bush(g, w, h - 2, 26, 9); }), -7);
    const tree = plane(canvasTex(1024, 1024, (g, w, h) => { g.fillStyle = '#FFF'; L.baobab(g, w * 0.5, h - 2, h * 0.86, 3); }), -5);
    const tree2 = plane(canvasTex(1024, 768, (g, w, h) => { g.fillStyle = '#FFF'; L.acacia(g, w * 0.5, h - 2, h * 0.92, 5); }), -5);
    const HERD_W = 1280, HERD_H = 320;
    const herdTex = canvasTex(HERD_W, HERD_H), herd = plane(herdTex, -3);
    let stride = 0.1, herdAt = 0.36, herdClock = 1;
    function paintHerd() {
      const g = herdTex.image.getContext('2d'); g.clearRect(0, 0, HERD_W, HERD_H); g.fillStyle = '#FFF';
      L.elephant(g, 1000, HERD_H - 3, 285, stride); L.elephant(g, 610, HERD_H - 3, 245, stride + 0.37); L.elephant(g, 300, HERD_H - 3, 135, stride * 1.5 + 0.7, true);
      herdTex.needsUpdate = true;
    }
    paintHerd();

    // ---- your night, a ridge of light along the horizon
    const NW = 2048, NH = 512, bacTex = canvasTex(NW, NH);
    const bacPlane = plane(bacTex, -4), PAD = Math.round((NW - NW / 1.35) / 2);
    bacPlane.visible = false;                     // hidden until there is a night to draw
    const NIGHT_Z = -20;
    let bacKey = '', bacGeom = null;

    // ---- the water: a true mirror, drawn from under the surface each frame
    const refTarget = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 4 });
    const refCam = new THREE.PerspectiveCamera(), refMat = new THREE.Matrix4();
    const waterU = { tRef: { value: refTarget.texture }, uMat: { value: refMat }, uDeep: { value: col('#0A1020') }, uGround: { value: col(pal.ground) }, uTime: { value: 0 }, uFade: { value: 100 }, uRing: { value: 9 }, uFoot: { value: new THREE.Vector2() } };
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1000), shader(WATER_VERT, WATER_FRAG, waterU));
    water.rotation.x = -Math.PI / 2; water.position.set(0, 0, -480); water.renderOrder = -6; water.material.depthWrite = false; scene.add(water);
    const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    function renderMirror() {
      // The camera under the water, looking up: position and aim flipped in y, with its own up turned over so nothing is inside out
      const e = camera.position, dir = V3(0, 0, -1).applyQuaternion(camera.quaternion), up = V3(0, 1, 0).applyQuaternion(camera.quaternion);
      refCam.position.set(e.x, -e.y, e.z); refCam.up.set(-up.x, up.y, -up.z);
      refCam.lookAt(e.x + dir.x, -e.y - dir.y, e.z + dir.z); refCam.updateMatrixWorld();
      refCam.projectionMatrix.copy(camera.projectionMatrix); refCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      refMat.copy(BIAS).multiply(refCam.projectionMatrix).multiply(refCam.matrixWorldInverse);
      const tm = renderer.toneMapping, enc = renderer.outputEncoding;
      water.visible = shadows.visible = false; renderer.toneMapping = THREE.NoToneMapping; renderer.outputEncoding = THREE.LinearEncoding;
      renderer.setRenderTarget(refTarget); renderer.clear(); renderer.render(scene, refCam); renderer.setRenderTarget(null);
      renderer.toneMapping = tm; renderer.outputEncoding = enc; water.visible = shadows.visible = true;
    }

    // ---- light, and the sky as what the glass reflects
    const hemi = new THREE.HemisphereLight(0xffc98a, 0x141a2c, 0.7); scene.add(hemi);
    const rim = new THREE.DirectionalLight(0xffb066, 2.6); rim.position.set(-5, 2, -5); scene.add(rim);
    const key = new THREE.DirectionalLight(0xfff1dc, 1.5); key.position.set(-3, 4, 6); scene.add(key);
    const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
    const envMat = shader(SKY_VERT, SKY_FRAG, Object.assign({}, skyU, { uSpan: { value: 1.2 }, uStars: { value: 0 }, uEnv: { value: 1 } }), { side: THREE.BackSide });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), envMat));
    let envTarget = null;
    function buildEnv() {
      const old = envTarget; envTarget = pmrem.fromScene(envScene, 0.01); scene.environment = envTarget.texture; if (old) old.dispose();
    }

    // ---- the vessels: smooth profiles spun round
    const curve = (pts, n) => new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n || 90);
    const lathe = (pts, seg) => new THREE.LatheGeometry(pts, seg || 96);
    const radiusOf = (pts) => (y) => { for (let i = 1; i < pts.length; i++) if (pts[i].y >= y) { const a = pts[i - 1], b = pts[i]; return a.x + (b.x - a.x) * (b.y > a.y ? (y - a.y) / (b.y - a.y) : 0); } return pts[pts.length - 1].x; };
    const beerMaterial = () => shader(BEER_VERT, BEER_FRAG, { uLevel: { value: 0 }, uFoam: { value: 0 }, uFoot: { value: 0 }, uTime: { value: 0 }, uFizz: { value: 0 }, uTilt: { value: new THREE.Vector2() }, uC: { value: new THREE.Vector2() },
      uTop: { value: col('#FFA51F') }, uLow: { value: col('#B0480A') }, uGlow: { value: col('#FFC45A') } }, { side: THREE.DoubleSide });
    const clearGlass = (o) => new THREE.MeshPhysicalMaterial(Object.assign({ color: 0xffffff, roughness: 0.015, transmission: 1, thickness: 0.12, ior: 1.45, specularIntensity: 1, envMapIntensity: 0.85, clearcoat: 0.5, clearcoatRoughness: 0.02 }, o));

    // The glass: a tall pilsner with a heavy foot
    const GX = 0.3, GZ = 0.42, GH = 1.72, WALL = 0.026, BASE = 0.15;
    const outer = curve([[0.3, 0.02], [0.292, 0.1], [0.268, 0.2], [0.29, 0.42], [0.352, 0.8], [0.402, 1.15], [0.418, 1.45], [0.412, GH]], 80);
    const rOut = radiusOf(outer), rIn = (y) => rOut(y) - WALL;
    const glassGroup = new THREE.Group(); glassGroup.position.set(GX, 0, GZ); scene.add(glassGroup);
    const wall = [new THREE.Vector2(0, 0), new THREE.Vector2(0.28, 0)].concat(outer, [new THREE.Vector2(rOut(GH) - WALL / 2, GH + 0.012)]);
    for (let i = 60; i >= 0; i--) { const y = BASE + (GH - BASE) * i / 60; wall.push(new THREE.Vector2(rIn(y) * (i < 3 ? 0.9 + i * 0.033 : 1), y)); }
    wall.push(new THREE.Vector2(0, BASE - 0.02));
    const glassMesh = new THREE.Mesh(lathe(wall, 128), clearGlass()); glassGroup.add(glassMesh);
    const beerMat = beerMaterial(), beerPts = [new THREE.Vector2(0, BASE + 0.004)];
    for (let i = 0; i <= 60; i++) { const y = BASE + 0.004 + (GH - BASE - 0.02) * i / 60; beerPts.push(new THREE.Vector2((rIn(y) - 0.003) * (i < 3 ? 0.88 + i * 0.04 : 1), y)); }
    const beer = new THREE.Mesh(lathe(beerPts, 96), beerMat); beer.visible = false; beerMat.uniforms.uFizz.value = 1; glassGroup.add(beer);
    let level = 0; const topOf = (f) => BASE + (GH - BASE - 0.16) * f;
    function setLevel(f) {
      level = Math.max(0, Math.min(1, f)); beer.visible = level > 0.002;
      beerMat.uniforms.uFoam.value = 0.025 + 0.13 * Math.min(1, level * 1.4); dirty = true;
    }

    // Lime: a wheel painted with its segments, and a slice of it over the rim
    const limeFace = canvasTex(512, 512, (g, w) => {
      const c = w / 2; g.translate(c, c);
      g.fillStyle = '#4E8A1E'; g.beginPath(); g.arc(0, 0, c, 0, 7); g.fill(); g.fillStyle = '#EAF3C4'; g.beginPath(); g.arc(0, 0, c * 0.91, 0, 7); g.fill();
      for (let i = 0; i < 9; i++) {
        g.save(); g.rotate(i * Math.PI * 2 / 9);
        const gr = g.createRadialGradient(0, 0, 10, 0, 0, c * 0.84); gr.addColorStop(0, '#D7EB7C'); gr.addColorStop(0.7, '#A9D13C'); gr.addColorStop(1, '#8FBE2A'); g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, -c * 0.09); g.quadraticCurveTo(c * 0.1, -c * 0.4, c * 0.255, -c * 0.76); g.quadraticCurveTo(0, -c * 0.92, -c * 0.255, -c * 0.76); g.quadraticCurveTo(-c * 0.1, -c * 0.4, 0, -c * 0.09); g.fill();
        g.strokeStyle = 'rgba(240,250,190,.55)'; g.lineWidth = 2.5; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(k * 4, -c * 0.32); g.lineTo(k * 14, -c * 0.76); g.stroke(); } g.restore();
      }
    });
    const limeRind = new THREE.MeshPhysicalMaterial({ color: 0x4f9a1c, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const limePulp = new THREE.MeshPhysicalMaterial({ map: limeFace, roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.12, emissive: 0x9fd040, emissiveMap: limeFace, emissiveIntensity: 0.22 });
    const makeLime = (r) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05, 56), [limeRind, limePulp, limePulp]);
    const rimLime = new THREE.Group(), rl = makeLime(0.2); rl.rotation.set(Math.PI / 2, 0.35, 0); rimLime.add(rl);
    rimLime.position.set(0.3, GH + 0.05, 0.26); rimLime.rotation.set(0.05, -0.72, -0.12); rimLime.scale.setScalar(0.001); glassGroup.add(rimLime);
    const groundLime = new THREE.Group(), gl = makeLime(0.18); gl.rotation.set(Math.PI / 2 - 0.2, 0.3, 0); groundLime.add(gl);
    groundLime.position.set(0.92, 0.17, 0.62); groundLime.rotation.y = 0.35; scene.add(groundLime);

    // The bottle: a long neck, golden lager, a paper label with a foil border, a crimped cap
    const BX = 1.2, BZ = -0.12, BH = 2.3;
    const bodyPts = curve([[0.3, 0.03], [0.318, 0.1], [0.32, 0.3], [0.32, 0.7], [0.32, 1.05], [0.312, 1.2], [0.27, 1.38], [0.2, 1.55], [0.15, 1.72], [0.128, 1.9], [0.12, 2.14]], 110);
    const lip = [[0.122, 2.15], [0.142, 2.165], [0.146, 2.2], [0.142, 2.235], [0.126, 2.25], [0.126, 2.28], [0.112, BH], [0.09, BH]].map(([x, y]) => new THREE.Vector2(x, y));
    const rBody = radiusOf(bodyPts);
    const bottle = new THREE.Group();
    bottle.add(new THREE.Mesh(lathe([new THREE.Vector2(0, 0.05), new THREE.Vector2(0.2, 0.03), new THREE.Vector2(0.27, 0)].concat(bodyPts, lip), 128), clearGlass({ color: 0xfff6e2, thickness: 0.16 })));
    const bottleMat = beerMaterial(), lagerPts = [new THREE.Vector2(0, 0.07)];
    for (let i = 0; i <= 80; i++) { const y = 0.07 + 2.1 * i / 80; lagerPts.push(new THREE.Vector2(Math.max(0.05, rBody(y) - 0.026), y)); }
    const lager = new THREE.Mesh(lathe(lagerPts, 96), bottleMat); bottle.add(lager);
    function drawLabel(g, w, h) {
      const D = '"Alfa Slab One", Georgia, serif', B = '"Schibsted Grotesk", sans-serif';
      g.clearRect(0, 0, w, h); g.fillStyle = '#F8EFDB'; g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.05; g.fillStyle = '#7A4A1C'; for (let i = 0; i < 2600; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2); g.globalAlpha = 1;
      g.fillStyle = '#1B2547'; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26); g.fillStyle = '#C98A2B'; g.fillRect(0, 26, w, 8); g.fillRect(0, h - 34, w, 8);
      // the picture: sun and baobab in a round window
      g.save(); g.beginPath(); g.arc(w / 2, 255, 168, 0, 7); g.clip();
      const sg = g.createLinearGradient(0, 87, 0, 423); sg.addColorStop(0, '#2B2A5E'); sg.addColorStop(0.45, '#B24F62'); sg.addColorStop(0.72, '#F08A3C'); sg.addColorStop(1, '#F9C25E'); g.fillStyle = sg; g.fillRect(0, 80, w, 350);
      g.fillStyle = '#FFE7AE'; g.beginPath(); g.arc(w / 2 + 62, 338, 46, 0, 7); g.fill();
      g.fillStyle = '#1B1A33'; L.baobab(g, w / 2 - 26, 352, 215, 3); g.fillRect(0, 350, w, 90);
      g.fillStyle = 'rgba(249,194,94,.75)'; [[366, 120], [380, 76], [394, 40]].forEach(([y, s]) => g.fillRect(w / 2 + 62 - s / 2, y, s, 5)); g.restore();
      g.strokeStyle = '#C98A2B'; g.lineWidth = 9; g.beginPath(); g.arc(w / 2, 255, 171, 0, 7); g.stroke();
      g.textAlign = 'center'; g.fillStyle = '#1B2547'; g.font = '400 118px ' + D; g.fillText('DRY', w / 2, 545); g.fillText('SEASON', w / 2, 650);
      g.fillStyle = '#B4531E'; g.font = '700 40px ' + B; g.fillText('Golden lager', w / 2, 708);
      g.fillStyle = 'rgba(27,37,71,.75)'; g.font = '600 26px ' + B; g.fillText('Slow down. Drink water.', w / 2, 748);
    }
    function drawNeck(g, w, h) {
      g.fillStyle = '#1B2547'; g.fillRect(0, 0, w, h); g.fillStyle = '#C98A2B'; g.fillRect(0, 12, w, 8); g.fillRect(0, h - 20, w, 8);
      g.textAlign = 'center'; g.fillStyle = '#F9C25E'; g.beginPath(); g.arc(w / 2, h / 2 + 24, 44, Math.PI, 0); g.fill(); g.fillStyle = '#F8EFDB'; g.fillRect(w / 2 - 74, h / 2 + 30, 148, 7);
    }
    const labelTex = canvasTex(1536, 800, drawLabel), neckTex = canvasTex(768, 256, drawNeck);
    const paper = (map) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 });
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.3225, 0.3225, 0.86, 96, 1, true, -2.55, 5.1), paper(labelTex)); label.position.y = 0.61; bottle.add(label);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1285, 0.146, 0.24, 64, 1, true, -Math.PI, Math.PI * 2), paper(neckTex)); neck.position.y = 1.87; bottle.add(neck);
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('400 40px "Alfa Slab One"'), document.fonts.load('700 40px "Schibsted Grotesk"')]).then(() => { drawLabel(labelTex.image.getContext('2d'), 1536, 800); labelTex.needsUpdate = true; dirty = true; }).catch(() => {});
    const capGeo = new THREE.CylinderGeometry(0.142, 0.162, 0.1, 168, 6);
    { const a = capGeo.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), r = Math.hypot(x, z); if (r < 0.1) { a.setY(i, y + 0.012); continue; } const k = 1 + 0.045 * Math.cos(Math.atan2(z, x) * 21) * Math.max(0, 0.6 - y / 0.1); a.setX(i, x * k); a.setZ(i, z * k); } capGeo.computeVertexNormals(); }
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xd99a35, metalness: 1, roughness: 0.24, envMapIntensity: 1.6, transparent: true, clearcoat: 0.6 });
    const CAP_Y = 2.29, cap = new THREE.Mesh(capGeo, capMat); cap.position.y = CAP_Y; bottle.add(cap);
    const bottlePivot = new THREE.Group(); bottlePivot.add(bottle); scene.add(bottlePivot);

    // ---- condensation, on the bare glass of the bottle and the cold part of the glass
    const dummy = new THREE.Object3D(), dewMat = shader(DEW_VERT, DEW_FRAG, { uLight: { value: col('#FFD9A0') } }, { transparent: true, depthWrite: false });
    function dew(n, radius, spots) {
      const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 10), dewMat, n);
      for (let i = 0; i < n; i++) {
        const [a, y] = spots(i), r = radius(y), s = 0.0035 + Math.pow(Math.random(), 4) * 0.0145;
        dummy.position.set(Math.sin(a) * r, y, Math.cos(a) * r); dummy.lookAt(Math.sin(a) * 9, y, Math.cos(a) * 9);
        dummy.scale.set(s, s * (1.05 + Math.random() * 0.45), s * 0.45); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      }
      m.frustumCulled = false; return m;
    }
    const front = () => (Math.random() - 0.5) * 3.3, between = (a, b) => a + Math.random() * (b - a);
    const bottleDew = dew(620, (y) => (y > 0.18 && y < 1.04 ? 0.324 : rBody(y) + 0.001), (i) => (i % 14 === 0 ? [front(), between(0.2, 1.02)] : i % 9 === 1 ? [front(), between(0.05, 0.16)] : [front(), between(1.06, 1.74)]));
    bottle.add(bottleDew);
    const glassDew = dew(420, (y) => rOut(y) + 0.001, () => [front(), 0.28 + Math.pow(Math.random(), 0.8) * 1.05]); glassDew.visible = false; glassGroup.add(glassDew);
    // A few beads that grow heavy and run down the bottle
    const RUN = 5, runners = Array.from({ length: RUN }, (_, i) => ({ a: -1 + i * 0.5, y: 1.1 + Math.random() * 0.5, wait: 1 + i * 2.3 + Math.random() * 3 }));
    const runMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 12), dewMat, RUN); runMesh.frustumCulled = false; bottle.add(runMesh);
    function stepRunners(dt) {
      runners.forEach((d, i) => {
        if (d.wait > 0) d.wait -= dt; else { d.y -= dt * (0.05 + 0.1 * Math.abs(Math.sin(d.y * 19 + i))); if (d.y < 0.06) { d.y = 1.55; d.a = front() * 0.7; d.wait = 4 + Math.random() * 9; } }
        const r = (d.y > 0.18 && d.y < 1.04 ? 0.325 : rBody(d.y) + 0.001);
        dummy.position.set(Math.sin(d.a) * r, d.y, Math.cos(d.a) * r); dummy.lookAt(Math.sin(d.a) * 9, d.y, Math.cos(d.a) * 9);
        dummy.scale.set(0.014, d.wait > 0 ? 0.016 : 0.026, 0.007); dummy.updateMatrix(); runMesh.setMatrixAt(i, dummy.matrix);
      });
      runMesh.instanceMatrix.needsUpdate = true;
    }
    stepRunners(0);

    // ---- where they touch the water, and fireflies after dark
    const shadows = new THREE.Group(); scene.add(shadows);
    const shadowTex = radial([[0, 'rgba(4,6,14,.85)'], [0.45, 'rgba(4,6,14,.55)'], [1, 'rgba(4,6,14,0)']]);
    function contact(x, z, s) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), picture(shadowTex)); m.renderOrder = -2;
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.002, z); shadows.add(m); return m;
    }
    contact(GX, GZ, 0.95); const bottleShadow = contact(BX, BZ, 1.0);
    const FLY = 26, flyGeo = new THREE.BufferGeometry(), flyPos = [], flySeed = [];
    for (let i = 0; i < FLY; i++) { flyPos.push(between(-3.4, 3), between(0.08, 1.1), between(-7, 0.9)); flySeed.push(Math.random()); }
    flyGeo.setAttribute('position', new THREE.Float32BufferAttribute(flyPos, 3)); flyGeo.setAttribute('seed', new THREE.Float32BufferAttribute(flySeed, 1));
    const flyMat = shader('attribute float seed; uniform float uTime, uSize; varying float vA; void main(){ vec3 p = position; float t = uTime * (.18 + seed * .2) + seed * 40.; p += vec3(sin(t) * .35, sin(t * 1.7) * .1, cos(t * .8) * .3); p.y = max(p.y, .03); vA = pow(max(0., sin(uTime * (.7 + seed) + seed * 50.)), 2.); vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = uSize * (.6 + seed * .8) / -mv.z; gl_Position = projectionMatrix * mv; }',
      'uniform float uNight; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float g = exp(-d * d * 26.) * 1.4 + exp(-d * d * 4.5) * .32 * (1. - smoothstep(.75, 1., d)); gl_FragColor = vec4(vec3(1., .86, .42) * g * vA * uNight, 1.); }',
      { uTime: { value: 0 }, uSize: { value: 300 }, uNight: { value: 0 } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const flies = new THREE.Points(flyGeo, flyMat); flies.frustumCulled = false; scene.add(flies);

    const streamMat = shader('varying vec3 vN; varying vec2 vU; uniform float uTime; void main(){ vN = normalize(normalMatrix * normal); vU = uv; vec3 p = position; p.xz *= .82 + .3 * uv.y + .05 * sin(uv.y * 9. + uTime * 22.); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      'varying vec3 vN; varying vec2 vU; uniform float uTime; void main(){ float f = abs(normalize(vN).z); vec3 c = mix(vec3(.72, .22, .02), vec3(1., .62, .13), f) + vec3(1., .8, .4) * (.5 + .5 * sin(vU.x * 12.6 + vU.y * 5. + uTime * 9.)) * .22; gl_FragColor = vec4(c, 1.);\n#include <encodings_fragment>\n}', { uTime: { value: 0 } });
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 1, 16, 24, true), streamMat); stream.visible = false; scene.add(stream);

    // ---- poses
    const mouthAt = (rz) => ({ x: -Math.sin(rz) * BH, y: Math.cos(rz) * BH });
    const REST = { x: BX, y: 0, z: BZ, rz: 0 };
    const TIP = (() => { const rz = 1.98, m = mouthAt(rz); return { x: GX + 0.1 - m.x, y: GH + 0.34 - m.y, z: GZ, rz }; })();
    const lerp = (a, b, t) => a + (b - a) * t, clamp01 = (v) => Math.max(0, Math.min(1, v));
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    let bottleFill = 1, pull = 0;                 // pull: how far the camera has stepped back to watch the pour
    function setPose(t) {
      bottlePivot.position.set(lerp(REST.x, TIP.x, t), lerp(REST.y, TIP.y, Math.min(1, t * 1.15)), lerp(REST.z, TIP.z, t));
      bottlePivot.rotation.z = lerp(REST.rz, TIP.rz, t * t);
      bottleShadow.position.x = bottlePivot.position.x; bottleShadow.scale.setScalar(Math.max(0.001, 1 - Math.min(1, bottlePivot.position.y / 0.6)));
      pull = t;
    }
    // The lager's surface: level at rest, up to the lip while it pours
    function lagerLevel() {
      const rz = bottlePivot.rotation.z, rest = bottlePivot.position.y + 0.07 + bottleFill * 1.8;
      if (rz < 0.02) return rest;
      const mouth = bottlePivot.position.y + mouthAt(rz).y, k = clamp01(rz / TIP.rz);
      return lerp(rest, mouth + 0.05 + bottleFill * 0.75, k * k);
    }

    // ---- states: 'empty' (sealed bottle, empty glass), 'pouring', 'night'
    let state = 'empty', anim = null, target = 0, ring = 9;
    function setState(s) { state = s; canvas.dataset.state = s; dirty = true; }
    function showEmpty() {
      anim = null; cap.visible = true; cap.position.set(0, CAP_Y, 0); cap.rotation.set(0, 0, 0); capMat.opacity = 1;
      setPose(0); bottleFill = 1; setLevel(0); stream.visible = false; glassDew.visible = false;
      rimLime.scale.setScalar(0.001); groundLime.visible = true; groundLime.scale.setScalar(1);
      setState('empty');
    }
    function showNight() {
      anim = null; cap.visible = false; setPose(0); bottleFill = 0.16; stream.visible = false;
      rimLime.scale.setScalar(1); groundLime.visible = false; setState('night');
    }
    function pour(to) {
      target = to;
      if (reduce() || tier === 0) { showNight(); setLevel(to); return; }
      anim = { t: 0, plop: false }; setState('pouring');
    }
    function stepPour(dt) {
      anim.t += dt; const t = anim.t, c = clamp01(t / 0.6);
      cap.position.set(c * 0.55, CAP_Y + Math.sin(c * 2.2) * 0.62, c * 0.35); cap.rotation.set(c * 5, 0, -c * 9); capMat.opacity = 1 - c * c * c; cap.visible = c < 1;
      if (t < 3.3) setPose(ease(clamp01((t - 0.35) / 1.05)));
      groundLime.scale.setScalar(Math.max(0.001, 1 - ease(clamp01((t - 0.35) / 0.5))));
      const p = clamp01((t - 1.25) / 1.95);
      stream.visible = p > 0.005 && p < 0.985;
      if (stream.visible) {
        const m = mouthAt(bottlePivot.rotation.z), mx = bottlePivot.position.x + m.x + 0.03, my = bottlePivot.position.y + m.y + 0.02, y0 = topOf(level) + 0.02;
        const open = clamp01(p / 0.05), shut = clamp01((p - 0.94) / 0.05), a = lerp(my, y0, open), b = lerp(my, y0, shut);
        const len = Math.max(0.02, b - a), w = Math.min(1, 0.55 + p * 3) * (1 - shut * 0.6);
        stream.scale.set(w, len, w); stream.position.set(mx, a + len / 2, GZ);
      }
      setLevel(ease(p) * 0.35 * target + p * 0.65 * target); bottleFill = 1 - p * 0.84;
      beerMat.uniforms.uFoam.value += 0.09 * Math.sin(Math.min(1, p * 1.1) * Math.PI) * p;      // the head swells, then settles
      slosh.v += Math.sin(t * 21) * dt * (stream.visible ? 1.1 : 0);
      if (t >= 3.3) setPose(ease(1 - clamp01((t - 3.3) / 1)));
      const lk = clamp01((t - 3.5) / 0.55); rimLime.scale.setScalar(Math.max(0.001, 1 + 2.7 * Math.pow(lk - 1, 3) + 1.7 * Math.pow(lk - 1, 2)));
      if (!anim.plop && t > 4.15) { anim.plop = true; ring = 0; }
      if (t >= 4.4) { showNight(); }
      dirty = true;
    }

    // ---- your night on the horizon (geometry from DryHorizon.paths)
    function paintNight(view) {
      const H = root.DryHorizon, has = view.rounds && view.rounds.length && view.sim && view.sim.G > 0;
      bacPlane.visible = !!has;
      if (!has || !H) { bacGeom = null; return; }
      const max = Math.max(0.035, view.sim.peak * 1.3), base = NH - 6, topPad = 60;
      const g = H.paths(view.sim, view.rounds, view.now, { width: NW - 2 * PAD, height: base - topPad, max, limit: view.limit, prevSim: view.prevSim, span: 7 });
      ['nowY', 'peakY', 'limitY'].forEach((k) => { g[k] += topPad; });
      const keyNow = g.ridge + '|' + (g.ghost || '') + '|' + g.nowX.toFixed(0) + '|' + g.moonX.toFixed(0);
      bacGeom = g;
      if (keyNow === bacKey) return;
      bacKey = keyNow;
      const x = bacTex.image.getContext('2d'), area = new Path2D(g.area), ridge = new Path2D(g.ridge);
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, NW, NH); x.translate(PAD, topPad);
      const fill = x.createLinearGradient(0, g.peakY - topPad, 0, base - topPad);
      fill.addColorStop(0, 'rgba(255,190,92,.62)'); fill.addColorStop(0.45, 'rgba(244,120,62,.36)'); fill.addColorStop(1, 'rgba(190,60,80,.10)');
      // Only the hours with alcohol on board are drawn: no line along an empty horizon
      const x0 = Math.min.apply(null, g.bands.map((b) => b.x)) - 4, x1 = g.moon ? g.moonX + 4 : NW;
      const ends = x.createLinearGradient(x0, 0, x1, 0), tip = Math.min(0.2, 70 / Math.max(80, x1 - x0));
      ends.addColorStop(0, 'rgba(255,190,110,0)'); ends.addColorStop(tip, 'rgba(255,190,110,1)'); ends.addColorStop(1 - tip, 'rgba(255,190,110,1)'); ends.addColorStop(1, 'rgba(255,190,110,0)');
      x.save(); x.beginPath(); x.rect(x0, -topPad, x1 - x0, NH); x.clip();
      x.fillStyle = fill; x.fill(area);
      // fine contour lines inside the hill, like sand combed by the wind
      x.save(); x.clip(area); x.lineWidth = 1.6; x.strokeStyle = 'rgba(255,226,170,.17)';
      for (let i = 1; i < 14; i++) { x.save(); x.translate(0, i * 26); x.stroke(ridge); x.restore(); } x.restore();
      if (g.ghost) { x.save(); x.setLineDash([3, 15]); x.lineCap = 'round'; x.strokeStyle = 'rgba(255,240,214,.75)'; x.lineWidth = 6; x.stroke(new Path2D(g.ghost)); x.restore(); }
      // the ridge, bright up to now and quieter where the night has yet to go
      const line = (w, blur, colr, alpha) => { x.save(); x.shadowColor = 'rgba(255,170,70,.95)'; x.shadowBlur = blur; x.globalAlpha = alpha; x.strokeStyle = colr; x.lineWidth = w; x.lineJoin = x.lineCap = 'round'; x.stroke(ridge); x.restore(); };
      line(9, 34, ends, 0.5); line(5, 12, ends, 0.8);
      x.save(); x.beginPath(); x.rect(-PAD, -topPad, PAD + g.nowX, NH); x.clip(); line(8, 22, '#FFF0CE', 1); x.restore(); x.restore();
      if (g.bands.length > 1) { x.font = '700 34px "Schibsted Grotesk", sans-serif'; x.fillStyle = 'rgba(255,244,222,.85)'; x.textAlign = 'center'; g.bands.forEach((b, i) => x.fillText(String(i + 1), b.x + b.w / 2, base - topPad - 18)); }
      const spot = (cx, cy, r, c, halo) => { const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r * 4); gr.addColorStop(0, halo); gr.addColorStop(1, 'rgba(255,150,70,0)'); x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, r * 4, 0, 7); x.fill(); x.fillStyle = c; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
      if (g.moon && view.sim.clear > view.now) spot(g.moonX, base - topPad - 14, 11, '#FFF3D6', 'rgba(255,236,190,.6)');
      spot(g.nowX, Math.min(g.nowY - topPad, base - topPad - 14), 17, '#FFF8EA', 'rgba(255,170,80,.85)');
      bacTex.needsUpdate = true; dirty = true;
    }

    // ---- the hour: sky, land and light together
    let sunAz = -0.1, moonAz = -0.1, moonTop = 4;       // the moon never rises into the words
    const toward = (deg, az) => { const e = deg * Math.PI / 180; return V3(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)); };
    function applyHour() {
      const s = L.skyAt(hour), S = s.sky; shownHour = hour;
      ['c0', 'c1', 'c2', 'c3', 'c4'].forEach((k, i) => skyU[k].value.set(S[i]));
      skyU.uSun.value.copy(toward(s.sun, sunAz)); skyU.uMoon.value.copy(toward(Math.min(s.moon, moonTop), moonAz));
      skyU.uSunLit.value = 1 - s.night; skyU.uMoonLit.value = clamp01((s.moon + 3) / 3); skyU.uStars.value = s.stars;
      farHills.material.color.set(L.mix(S[3], S[1], 0.5)); farBush.material.color.set(L.mix(S[3], '#0A0F1E', 0.62)); nearBush.material.color.set(L.mix(S[3], '#070B17', 0.82));
      [tree, tree2, herd].forEach((m) => m.material.color.set(L.mix(S[3], '#070B17', 0.9)));
      waterU.uDeep.value.set(L.mix(S[1], '#050914', 0.55)); waterU.uGround.value.set(pal.ground); flyMat.uniforms.uNight.value = s.night;
      rim.color.set(L.mix(S[4], '#FFFFFF', 0.15)); rim.intensity = 2.8 - s.night * 1.2; hemi.color.set(S[4]); hemi.intensity = 0.75; dewMat.uniforms.uLight.value.set(L.mix(S[4], '#FFFFFF', 0.25));
      [beerMat, bottleMat].forEach((m) => m.uniforms.uGlow.value.set(L.mix('#FFC45A', S[4], 0.25)).multiplyScalar(1 - s.night * 0.35));
      if (Math.abs(hour - envHour) > 0.02) { envHour = hour; buildEnv(); }
      dirty = true;
    }

    // ---- camera, layout and tilt
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 }, slosh = { x: 0, v: 0 };
    let layout = { top: 0, base: 0 }, dist = 9, W = 1, Hh = 1, shift = 0, lift = 0, tier = 2, blank = true;
    const T = Math.tan(17 * Math.PI / 180), EYE = 0.6;
    const pixels = () => Math.min(root.devicePixelRatio || 1, [1, 1.5, 2.5][tier]);
    /** World x that lands on screen pixel sx at depth z. */
    const worldX = (sx, z) => LOOK.x + (sx - W / 2 - shift) / (Hh / 2) * T * (dist - z);
    const perPx = (z) => 2 * T * (dist - z) / Hh;
    /** Stand a flat picture on the water: its centre at screen x, its height in pixels, at depth z. */
    function stand(m, sx, wPx, hPx, z) { const u = perPx(z); m.scale.set(wPx * u, hPx * u, 1); m.position.set(worldX(sx, z), hPx * u / 2 - 0.004 * -z, z); }
    function placeHerd() { const colW = Math.min(W, COLUMN), left = (W - colW) / 2; stand(herd, left + colW * herdAt, 104, 26, -38); }
    function resize() {
      W = Math.max(1, host.clientWidth); Hh = Math.max(1, host.clientHeight);
      const pr = pixels(); renderer.setPixelRatio(pr); renderer.setSize(W, Hh, false);
      const rs = tier === 2 ? 0.8 : 0.5; refTarget.setSize(Math.max(64, Math.round(W * pr * rs)), Math.max(64, Math.round(Hh * pr * rs)));
      camera.aspect = W / Hh;
      const f = frame({ height: Hh, top: layout.top || Hh * 0.3, base: layout.base || Hh * 0.62, objectTop: 2.42, fov: 34 });
      dist = f.dist;
      // The drinks stand on the right of the column, beside the time, never on top of it.
      const colW = Math.min(W, COLUMN), left = (W - colW) / 2, px = 1 / perPx(0);
      shift = left + colW - 14 - (BX + 0.34 - LOOK.x) * px - W / 2;
      // Shifting the lens instead of tipping the camera keeps the bottle upright and the horizon low.
      const horizon = (layout.base || Hh * 0.62) - EYE * px; lift = horizon - Hh / 2;
      camera.setViewOffset(W, Hh, -shift, -lift, W, Hh); camera.updateProjectionMatrix();
      waterU.uFade.value = Math.max(40, (Hh - (layout.base || Hh * 0.62)) * 0.75) * pr; flyMat.uniforms.uSize.value = Hh * pr * 0.42;
      skyU.uSpan.value = Math.max(0.12, Math.atan(horizon / (Hh / 2) * T));
      const az = (k) => Math.atan((left + colW * k - W / 2 - shift) / (Hh / 2) * T);
      sunAz = az(0.3); moonAz = az(0.32); moonTop = Math.max(0.4, Math.atan((horizon - (layout.words || 0)) / (Hh / 2) * T) * 180 / Math.PI - 1.75);
      const wide = W + 260; stand(farHills, W / 2, wide, wide * 0.05, -420); stand(farBush, W / 2, wide, wide * 0.045, -260); stand(nearBush, W / 2, wide, Math.max(20, wide * 0.045), -110);
      const room = horizon - (layout.words || 0), th = Math.min(150, Math.max(44, room * 0.94));
      tree.visible = room > 40;                       // no room between the words and the horizon: leave the words clear
      stand(tree, left + colW * 0.09, th, th, -62); stand(tree2, left + colW * 0.64, 84, 63, -90);
      const vw = nightSpan({ aspect: W / Hh, height: Hh, dist: dist - NIGHT_Z - 5 }), nh = Math.min(vw * NH / NW, 84 * perPx(NIGHT_Z));
      bacPlane.scale.set(vw, nh, 1); bacPlane.position.set(worldX(W / 2, NIGHT_Z), nh / 2 - nh * 6 / NH, NIGHT_Z);
      placeHerd(); aim(0); camera.updateMatrixWorld(); applyHour();
      dirty = blank = true;                           // resizing wipes the canvas, so it is redrawn even behind a sheet
    }
    function aim(k) {
      const d = dist * (1 + 0.2 * k); const y = Math.max(0.3, EYE - tilt.y * 0.22);
      camera.position.set(LOOK.x + tilt.x * 0.55 + k * 0.3, y, d); camera.lookAt(LOOK.x + k * 0.3, y + k * 0.35, 0);
    }
    let drag = null, asked = false;
    function askMotion() {
      const D = root.DeviceOrientationEvent; asked = true;
      if (!D || typeof D.requestPermission !== 'function') return Promise.resolve(false);
      return D.requestPermission().then((a) => a === 'granted', () => false);
    }
    host.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a, input')) return;
      drag = { x: e.clientX, tx: tilt.tx };
      // An iPhone forgets the answer when the app closes, and only listens to a tap: for someone who switched it on, the first touch asks again
      if (opts.asksMotion && opts.motion() && !asked) askMotion();
    });
    root.addEventListener('pointermove', (e) => { if (drag && !reduce()) tilt.tx = Math.max(-1, Math.min(1, drag.tx + (e.clientX - drag.x) / 200)); });
    const letGo = () => { if (drag) { drag = null; tilt.tx = 0; } };
    root.addEventListener('pointerup', letGo); root.addEventListener('pointercancel', letGo);
    root.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null || reduce() || (opts.motion && !opts.motion())) return;
      tilt.tx = Math.max(-1, Math.min(1, e.gamma / 25)); tilt.ty = Math.max(-1, Math.min(1, (e.beta - 50) / 35));
    });

    // ---- loop. The water, stars and bubbles live at about 30 frames a second, and at full speed while something
    // is happening. It stops when the hero is off screen or behind a sheet. A slow phone steps down a tier; the slowest draws only on change.
    let introAt = (opts && opts.intro && opts.intro() && !reduce()) ? performance.now() : null;
    const settle = (k) => 1 - Math.pow(1 - clamp01(k), 3);
    const shown = { x: 0, y: 0 };
    let visible = true, last = 0, clock = 0, since = 0, slow = 0, drawn = 0, drewLast = false;
    if (root.IntersectionObserver) new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) dirty = true; }).observe(host);
    function judge(gap) {
      // Only gaps right after a drawn frame count, once the first frames have compiled
      if (tier === 0 || drawn < 6) {
        if (tier && drawn > 2 && gap > 450) { tier = 0; resize(); }      // no graphics chip to speak of: do not make it suffer
        return;
      }
      slow = gap > 55 ? slow + (gap > 160 ? 6 : 1) : Math.max(0, slow - 0.5);
      if (slow >= 12) { tier -= gap > 160 ? tier : 1; slow = 0; drawn = 0; resize(); }
    }
    // The browser draws in the background, so the page can feel quick while pictures pile up behind it. A fence says
    // when a picture is really finished. Nothing new is started while one is badly late, and after a slow one the
    // scene rests for as long as it took, so taps always get their turn. A healthy phone never waits here.
    const ctx = renderer.getContext();
    let fence = null, fenceAt = 0, restUntil = 0, heavy = false;
    /** Behind a sheet, off screen or in the background nobody is waiting, so that time says nothing about the phone. */
    function forget() { if (fence) { ctx.deleteSync(fence); fence = null; } }
    document.addEventListener('visibilitychange', () => { forget(); drewLast = false; last = 0; });
    // The phone took the graphics memory back and has returned it: everything is drawn again, reflections too
    renderer.domElement.addEventListener('webglcontextrestored', () => { fence = null; restUntil = 0; drewLast = false; envHour = -1; shownHour = -1; bacKey = ''; resize(); });
    function busy(now) {
      if (fence) {
        const took = now - fenceAt, done = ctx.getSyncParameter(fence, ctx.SYNC_STATUS) === ctx.SIGNALED;
        if (done || took > 4000) {
          ctx.deleteSync(fence); fence = null; heavy = took > 100;
          if (heavy) { restUntil = now + Math.min(1000, took); if (tier && took > 160 && drawn > 2) { tier = 0; resize(); } }
        } else if (took > 100) return true;
      }
      return now < restUntil;
    }
    // Without a graphics chip the processor does all of it: start with the simplest version
    (function () {
      const info = ctx.getExtension('WEBGL_debug_renderer_info'), name = String(ctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
      if (/swiftshader|llvmpipe|software|basic render/i.test(name)) tier = 0;
    })();
    /** A sheet over the hero dims it and takes all the attention, so the scene holds still behind it. */
    const covered = () => !!document.querySelector('dialog[open]');

    function draw(offB, offG) {
      bottlePivot.position.y += offB; glassGroup.position.y += offG; groundLime.position.y += offG;
      const b = beerMat.uniforms, l = bottleMat.uniforms;
      b.uC.value.set(GX, GZ); b.uFoot.value = glassGroup.position.y + BASE; b.uLevel.value = glassGroup.position.y + topOf(level); b.uTilt.value.set(slosh.x, slosh.x * 0.3);
      l.uC.value.set(bottlePivot.position.x, BZ); l.uFoot.value = bottlePivot.position.y; l.uLevel.value = lagerLevel(); l.uFoam.value = 0;
      [skyU, waterU, b, l, flyMat.uniforms, streamMat.uniforms].forEach((u) => { u.uTime.value = clock; });
      waterU.uRing.value = ring; waterU.uFoot.value.set(bottlePivot.position.x, BZ);
      aim(pull); camera.updateMatrixWorld();
      renderMirror(); renderer.render(scene, camera);
      bottlePivot.position.y -= offB; glassGroup.position.y -= offG; groundLime.position.y -= offG;
      dirty = blank = false; drawn++; shown.x = tilt.x; shown.y = tilt.y;
      if (!fence && ctx.fenceSync) { fence = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0); ctx.flush(); fenceAt = performance.now(); }
    }
    function loop(now) {
      const gap = last ? now - last : 16, dt = Math.min(0.05, gap / 1000); last = now;
      if (visible && !document.hidden && (blank || !covered())) {
        if (drewLast) judge(gap);
        drewLast = false;
        const still = reduce(), k = still ? 1 : 1 - Math.pow(0.002, dt);
        const nx = tilt.x + (tilt.tx - tilt.x) * k, ny = tilt.y + (tilt.ty - tilt.y) * k, moved = Math.abs(nx - tilt.x) > 1e-4 || Math.abs(ny - tilt.y) > 1e-4;
        if (moved && (drag || Math.hypot(nx - shown.x, ny - shown.y) > 0.012)) dirty = true;   // a hand is never quite still: that alone is no reason to draw
        // The beer is a damped pendulum: it swings when the phone moves and settles level
        if (!still) { slosh.v += (-(tilt.x - nx) * 26 - slosh.x * 90) * dt; slosh.v *= Math.pow(0.12, dt); slosh.x = Math.max(-0.22, Math.min(0.22, slosh.x + slosh.v * dt)); }
        tilt.x = nx; tilt.y = ny;
        // The pour keeps to the clock: a slow device sees fewer pictures of it, never a longer one
        if (anim) for (let left = heavy || tier === 0 ? Math.min(1, gap / 1000) : dt; left > 0 && anim; left -= 0.05) stepPour(Math.min(0.05, left));
        else if (state === 'night' && Math.abs(level - target) > 0.002) setLevel(level + (target - level) * (still ? 1 : Math.min(1, dt * 2.5)));
        glassDew.visible = level > 0.05;
        if (Math.abs(hour - shownHour) > 0.004) applyHour();
        const live = !still && tier > 0;
        if (live) {
          clock += dt; since += dt; ring += dt; herdClock += dt;
          if (herdClock > 0.083) { herdClock = 0; stride = (stride + 0.026) % 2; herdAt += 0.0004; if (herdAt > 1.2) herdAt = -0.2; paintHerd(); placeHerd(); }
          stepRunners(dt);
          if (since > 0.03) { since = 0; dirty = true; }
        }
        let offB = 0, offG = 0;
        if (introAt != null) {
          const t = (now - introAt) / 1000;
          if (t > 1.7) introAt = null;
          else { offB = (1 - settle((t - 0.2) / 1)) * 0.7; offG = (1 - settle((t - 0.42) / 1)) * 0.7; dirty = true; }
        }
        if (dirty && !busy(now)) { draw(offB, offG); drewLast = true; }
      } else { drewLast = false; forget(); }
      root.requestAnimationFrame(loop);
    }

    const hourFor = (view) => (view.has ? L.hourOf(view.sim.start, view.sim.clear, view.now) : 0);
    const api = {
      /** layout: the strip of the hero, in pixels from its top, where the drinks stand, and where the words end. */
      setLayout(l) { if (Math.abs(l.top - layout.top) > 1 || Math.abs(l.base - layout.base) > 1 || Math.abs((l.words || 0) - (layout.words || 0)) > 1) { layout = l; resize(); } },
      /** view: { has, level, sim, rounds, now, limit, prevSim }. Pours once when the night begins. */
      update(view) {
        paintNight(view); hour = hourFor(view);
        if (!view.has) { if (state !== 'empty') showEmpty(); return; }
        if (state === 'empty') { pour(Math.max(view.level, 0.5)); return; }
        target = view.level;
      },
      setNight(view) { paintNight(view); hour = hourFor(view); if (view.has) { showNight(); target = view.level; setLevel(view.level); } else showEmpty(); },
      setTheme(tokens) { pal = palette(tokens); applyHour(); },
      /** Where the night's peak sits on screen, for the hand off orb. */
      peakScreen() {
        if (!bacGeom || !bacPlane.visible) return null;
        bacPlane.updateMatrixWorld();
        const p = new THREE.Vector3((bacGeom.peakX + PAD) / NW - 0.5, 0.5 - bacGeom.peakY / NH, 0).applyMatrix4(bacPlane.matrixWorld).project(camera);
        const r = host.getBoundingClientRect();
        return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
      },
      get state() { return state; },
      askMotion,
      stopMotion() { tilt.tx = 0; tilt.ty = 0; dirty = true; },
      get tier() { return tier; },
      resize
    };
    new (root.ResizeObserver || function () { return { observe() {} }; })(() => { if (host.clientWidth !== W || host.clientHeight !== Hh) resize(); }).observe(host);
    resize(); showEmpty();
    root.requestAnimationFrame(loop);
    return api;
  }

  const api = { glassLevel, palette, frame, nightSpan, create, mix };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DryScene = api;
})(typeof self !== 'undefined' ? self : this);
