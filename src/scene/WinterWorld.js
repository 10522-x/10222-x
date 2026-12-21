import * as THREE from 'three';
import { TREE_METRICS } from '../config/theme.js';

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x, y, octaves = 5) {
  let v = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

function ridgedFbm(x, y, octaves = 5) {
  let v = 0;
  let amp = 0.58;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(noise2(x * freq, y * freq) * 2.0 - 1.0);
    v += amp * n * n;
    freq *= 2.12;
    amp *= 0.45;
  }
  return v;
}

const SUN_DIR_XZ = new THREE.Vector2(0.52, -0.83).normalize();

/**
 * Endless Continuous Rolling Nordic/Sky Snowfield Elevation (Plan 3):
 * - Center (r = 0..4.2): Plush snowy village square for the Christmas tree, gifts & golden reindeer
 * - Mid ring (r = 4.2..11): Gentle organic snow knolls cradling the 8 asymmetric cozy cottages
 * - Endless snow plains (r = 10..44): Soft sweeping undulating snowdrifts with ZERO cliff or seam
 * - Far horizon (r = 36..68): Ultra-soft, low, misty pastel snow ridge silhouettes melting into the sky!
 */
function sampleUnifiedTerrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const dirZ = z / Math.max(1.0, r);
  const backWeight = THREE.MathUtils.smoothstep(-dirZ, -0.55, 0.45);

  // 1. Plush central town square & gentle welcoming snowy village bowl
  const centerMound = Math.pow(Math.max(0, 1.0 - Math.min(1, r / 3.8) ** 2), 1.2) * 0.13;

  // Natural asymmetric snow knolls beneath cottage clusters (higher back-left village hill, softer right swell!)
  const knollBackLeft = Math.exp(-(((x + 4.8) / 4.6) ** 2 + ((z + 5.2) / 4.2) ** 2)) * 0.52;
  const knollRight = Math.exp(-(((x - 5.6) / 4.4) ** 2 + ((z + 2.8) / 4.0) ** 2)) * 0.36;
  const knollFrontLeft = Math.exp(-(((x + 5.4) / 3.6) ** 2 + ((z - 2.6) / 3.4) ** 2)) * 0.24;
  const knollFrontRight = Math.exp(-(((x - 4.8) / 3.4) ** 2 + ((z - 3.8) / 3.2) ** 2)) * 0.20;

  // 2. Endless gently rolling snow plains stretching smoothly outward in all 360° directions
  const plainBlend = THREE.MathUtils.smoothstep(r, 8.5, 22.0);
  const rollingPlains =
    (fbm2(x * 0.068 + 1.9, z * 0.068 - 2.4, 4) - 0.42) * 1.85 * plainBlend +
    (fbm2(x * 0.19 + 0.7, z * 0.19 - 1.3, 3) - 0.45) * 0.28 * THREE.MathUtils.smoothstep(r, 3.5, 11.0);

  // Keep foreground camera corridor (z > 6, |x| < 12) gracefully low & open so camera view is always unobstructed
  const frontGentle = 0.25 + 0.75 * backWeight;
  const valleyBowlRise = THREE.MathUtils.smoothstep(r, 14.0, 52.0) * 1.45 * frontGentle;

  // 3. Ultra-soft, low, poetic distant horizon snow ridges (far out at r = 34..66, never blocking sky/clouds!)
  const ridgeT = THREE.MathUtils.smoothstep(r, 32.0, 58.0);
  const ridgeOuterFade = 1.0 - THREE.MathUtils.smoothstep(r, 63.0, 72.0);
  const ridgeEnv = Math.pow(Math.max(0, ridgeT), 1.35) * ridgeOuterFade;
  const softHills =
    fbm2(x * 0.042 + 3.2, z * 0.042 - 1.8, 4) * 0.65 +
    ridgedFbm(x * 0.036 - 1.1, z * 0.036 + 2.3, 3) * 0.35;

  // Slight open pass toward the glowing sunset azimuth so warm sunset clouds & Milky Way shine cleanly behind the tree
  const dirX = x / Math.max(1.0, r);
  const sunDot = dirX * SUN_DIR_XZ.x + dirZ * SUN_DIR_XZ.y;
  const sunsetPass = 1.0 - Math.pow(Math.max(0, sunDot), 2.0) * 0.38;

  const distantHills = ridgeEnv * (2.2 + softHills * 9.6) * sunsetPass * (0.35 + 0.65 * backWeight);

  return (
    0.36 +
    centerMound +
    knollBackLeft +
    knollRight +
    knollFrontLeft +
    knollFrontRight +
    rollingPlains * (0.45 + 0.55 * backWeight) +
    valleyBowlRise +
    distantHills
  );
}

/**
 * Generates a warmer, painterly storybook sandstone-lavender masonry texture + bump map
 * harmonizing with Village of Dreams while feeling cozy & inviting up close.
 */
function createWeatheredStoneTextures() {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d');

  ctx.fillStyle = '#7b788e';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#585858';
  bctx.fillRect(0, 0, size, size);

  let seed = 8821;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 10;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(rand() * 32);
    const y = r * rowH;
    while (x < size) {
      const bw = 60 + rand() * 58;
      const shade = 0.90 + rand() * 0.18;
      const cr = Math.round(148 * shade);
      const cg = Math.round(140 * shade);
      const cb = Math.round(160 * shade);

      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, bw - 4, rowH - 4, 6);
      ctx.fill();

      if (rand() > 0.52) {
        ctx.fillStyle = 'rgba(244, 222, 226, 0.22)';
        ctx.fillRect(x + 6, y + 4, bw - 12, 6);
      }

      const bv = Math.round(148 + rand() * 52);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.beginPath();
      bctx.roundRect(x + 3, y + 3, bw - 6, rowH - 6, 6);
      bctx.fill();

      x += bw;
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/**
 * Soft warm cream-rose alpine plaster texture for cozy storybook cottage walls.
 */
function createWarmPlasterTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#dbd0d8');
  grad.addColorStop(0.55, '#cfc1cc');
  grad.addColorStop(1, '#9b91a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  let seed = 4391;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 4 + rand() * 14;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(252, 236, 232, 0.09)' : 'rgba(98, 90, 118, 0.08)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft warm golden snow-pool glow texture laid gently outside cottage doorways & village streetlamps.
 */
function createWarmGroundGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 2, size * 0.5, size * 0.5, size * 0.5);
  g.addColorStop(0, 'rgba(255, 212, 138, 0.88)');
  g.addColorStop(0.38, 'rgba(255, 168, 86, 0.38)');
  g.addColorStop(0.75, 'rgba(255, 132, 68, 0.09)');
  g.addColorStop(1, 'rgba(255, 120, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft twilight-lavender ambient occlusion contact shadow texture so cottages nestle naturally into the snow!
 */
function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 10, size * 0.5, size * 0.5, size * 0.5);
  g.addColorStop(0, 'rgba(42, 34, 66, 0.52)');
  g.addColorStop(0.55, 'rgba(54, 42, 78, 0.24)');
  g.addColorStop(1, 'rgba(54, 42, 78, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural silky wind-swept powder snow texture + subtle frost sheen (ZERO mottled spots or tiling dots!).
 */
function createUnifiedSnowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2eaf0';
  ctx.fillRect(0, 0, size, size);

  let seed = 3197;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Broad, ultra-soft blurred wind-swept snow ribbons (wrapped seamlessly across tile edges!)
  for (let i = 0; i < 90; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const rx = 45 + rand() * 85;
    const ry = 14 + rand() * 32;
    const isLight = rand() > 0.45;
    const col0 = isLight ? 'rgba(255, 252, 254, 0.045)' : 'rgba(176, 160, 192, 0.038)';
    const col1 = isLight ? 'rgba(255, 252, 254, 0.0)' : 'rgba(176, 160, 192, 0.0)';

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = gx + ox * size;
        const py = gy + oy * size;
        if (px + rx < 0 || px - rx > size || py + ry < 0 || py - ry > size) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
        g.addColorStop(0, col0);
        g.addColorStop(1, col1);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Ultra-delicate crystalline powder snow sparkle glints
  for (let i = 0; i < 650; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.05 + rand() * 0.08).toFixed(3)})`;
    ctx.fillRect(sx, sy, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  return tex;
}

/**
 * Builds ONE continuous 360-degree endless rolling snowfield mesh from r = 0 all the way to r = 72!
 * Extra-dense radial resolution inside the cozy village (r = 0..16), flowing uninterrupted out to soft misty
 * horizon snow ridges—ZERO island edge, ZERO cliff seam, receives real 2048px soft cast shadows!
 */
function createEndlessSnowfieldGeo(baseY) {
  const angSegs = 180;
  const radSegs = 76;
  const geo = new THREE.PlaneGeometry(1, 1, angSegs, radSegs);
  const pos = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);

  const cVillageSnow = new THREE.Color(0xf6eaee);
  const cDriftShade = new THREE.Color(0xcab6cc);
  const cFarRidge = new THREE.Color(0x9a89ad);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const u = THREE.MathUtils.clamp(pos.getX(i) + 0.5, 0, 1);
    const v = THREE.MathUtils.clamp(pos.getY(i) + 0.5, 0, 1);
    const angle = u * Math.PI * 2;
    // Non-linear radial distribution: dense crisp snow contours inside the village, sweeping smoothly to r = 72!
    const r = v === 0 ? 0.002 : Math.pow(v, 1.62) * 72.0;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const h = sampleUnifiedTerrainHeight(x, z);

    pos.setXYZ(i, x, baseY + h, z);
    // World-space planar UVs so fine snow grain tiles evenly with zero polar stretching!
    uvAttr.setXY(i, x * 0.14, z * 0.14);

    // Subtle painterly snowdrift tonal variation (warm velvety snow in village -> soft lavender-mauve drifts & far swells)
    const driftTone = fbm2(x * 0.095 + 2.2, z * 0.095 - 1.6, 3);
    const farMix = THREE.MathUtils.smoothstep(r, 24.0, 56.0);
    const elevGlow = THREE.MathUtils.smoothstep(h, 0.35, 3.8);
    tmpCol
      .copy(cDriftShade)
      .lerp(cVillageSnow, THREE.MathUtils.clamp(0.45 + driftTone * 0.55 - farMix * 0.25 + elevGlow * 0.12, 0, 1))
      .lerp(cFarRidge, farMix * 0.42);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

const moteVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;

  varying float vAlpha;

  void main() {
    vec3 p = position;
    p.y += sin(uTime * aSpeed + aPhase) * 0.34 + mod(uTime * 0.1 * aSpeed + aPhase, 3.0) * 0.28;
    p.x += cos(uTime * 0.4 + aPhase * 1.7) * 0.34;
    p.z += sin(uTime * 0.35 + aPhase * 2.1) * 0.34;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float depth = max(2.0, -mvPos.z);
    float pulse = 0.4 + 0.6 * sin(uTime * (1.6 + aSpeed) + aPhase * 5.0);
    gl_PointSize = clamp(aSize * (165.0 / depth) * uPixelRatio * (0.8 + 0.3 * pulse), 1.8, 18.0);
    vAlpha = pulse * 0.78;
  }
`;

const moteFragmentShader = /* glsl */ `
  uniform float uNight;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 38.0);
    float halo = exp(-d * d * 9.0) * 0.52;
    vec3 col = mix(vec3(1.0, 0.74, 0.44), vec3(1.0, 0.96, 0.86), core);
    float alpha = (core + halo) * smoothstep(0.5, 0.14, d) * vAlpha * (0.18 + 0.82 * uNight);
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const smokeVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aPhase;
  attribute float aSpeed;
  attribute float aScale;

  varying float vLife;

  void main() {
    float life = fract(uTime * aSpeed * 0.16 + aPhase);
    vLife = life;

    vec3 p = position;
    // Gentle curling chimney hearth smoke drifting softly upward & trailing into the snowy dusk breeze
    p.y += life * 2.55;
    p.x += sin(life * 5.2 + aPhase * 12.0) * (0.14 + life * 0.34) + life * 0.32;
    p.z += cos(life * 4.4 + aPhase * 9.0) * (0.10 + life * 0.24) - life * 0.14;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float depth = max(2.0, -mvPos.z);
    float puffGrow = 0.65 + life * 1.95;
    gl_PointSize = clamp(aScale * puffGrow * (225.0 / depth) * uPixelRatio, 4.0, 56.0);
  }
`;

const smokeFragmentShader = /* glsl */ `
  uniform float uNight;
  varying float vLife;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float softPuff = smoothstep(0.5, 0.06, d);
    float lifeFade = smoothstep(0.0, 0.14, vLife) * smoothstep(1.0, 0.22, vLife);
    // Warm cream-peach sunlit chimney smoke in Day -> soft moonlit silver-amber hearth mist at Night
    vec3 daySmoke = vec3(1.0, 0.93, 0.91);
    vec3 nightSmoke = vec3(0.42, 0.45, 0.62);
    vec3 col = mix(daySmoke, nightSmoke, uNight);
    float alpha = softPuff * lifeFade * mix(0.36, 0.25, uNight);
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export class WinterWorld {
  constructor() {
    this.group = new THREE.Group();
    this.disposables = [];
    this.warmGlowMaterials = [];
    this.groundGlowMats = [];
    this.chimneyTips = [];

    this._buildUnifiedTerrain();
    this._buildCozyAlpineVillage();
    this._buildChimneySmoke();
    this._buildWarmLightMotes();
  }

  _buildUnifiedTerrain() {
    const baseY = TREE_METRICS.baseY;

    // ONE seamless 360-degree endless rolling snowfield with real soft cast shadows & smooth horizon fog dissolve!
    const snowTex = createUnifiedSnowTexture();
    this.peninsulaSnowMat = new THREE.MeshStandardMaterial({
      color: 0xe6ced8,
      map: snowTex,
      bumpMap: snowTex,
      bumpScale: 0.008,
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.01
    });

    const snowfieldGeo = createEndlessSnowfieldGeo(baseY);
    const snowfieldMesh = new THREE.Mesh(snowfieldGeo, this.peninsulaSnowMat);
    snowfieldMesh.receiveShadow = true;
    this.snowfieldMesh = snowfieldMesh;
    this.group.add(snowfieldMesh);

    // A few cozy snow-capped meadow boulders peeking gently out of the outer village snowdrifts
    const rockGeo = new THREE.DodecahedronGeometry(0.32, 1);
    const rockCapGeo = new THREE.SphereGeometry(0.28, 8, 6);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x4b4a62,
      roughness: 0.92,
      metalness: 0.03
    });
    this.meadowRockCapMat = new THREE.MeshStandardMaterial({
      color: 0xe8d4dc,
      roughness: 0.84
    });

    [
      { x: -3.9, z: 7.4, sx: 1.35, sy: 0.62, sz: 1.05 },
      { x: -4.4, z: 7.8, sx: 0.78, sy: 0.45, sz: 0.72 },
      { x: 4.5, z: 7.2, sx: 1.25, sy: 0.56, sz: 0.96 },
      { x: -9.6, z: 2.8, sx: 1.45, sy: 0.68, sz: 1.15 },
      { x: 9.8, z: -1.6, sx: 1.38, sy: 0.64, sz: 1.08 }
    ].forEach((p, idx) => {
      const py = baseY + sampleUnifiedTerrainHeight(p.x, p.z);
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(p.x, py + 0.06, p.z);
      rock.scale.set(p.sx, p.sy, p.sz);
      rock.rotation.set(0.2 * idx, idx * 1.1 + 0.5, 0.14);
      this.group.add(rock);

      const cap = new THREE.Mesh(rockCapGeo, this.meadowRockCapMat);
      cap.position.set(p.x, py + 0.24 * p.sy + 0.08, p.z);
      cap.scale.set(p.sx * 0.92, p.sy * 0.36, p.sz * 0.92);
      this.group.add(cap);
    });

    this.disposables.push(snowTex, this.peninsulaSnowMat, snowfieldGeo, rockGeo, rockCapGeo, rockMat, this.meadowRockCapMat);
  }

  _buildCozyAlpineVillage() {
    const { map: stoneMap, bumpMap: stoneBump } = createWeatheredStoneTextures();
    const plasterMap = createWarmPlasterTexture();
    const groundGlowMap = createWarmGroundGlowTexture();
    const contactShadowMap = createContactShadowTexture();

    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneMap,
      bumpMap: stoneBump,
      bumpScale: 0.035,
      color: 0xd8d2e2,
      roughness: 0.84,
      metalness: 0.04
    });
    const plasterMat = new THREE.MeshStandardMaterial({
      map: plasterMap,
      color: 0xeee0e2,
      roughness: 0.82,
      metalness: 0.02
    });
    const trimStoneMat = new THREE.MeshStandardMaterial({
      color: 0x8b86a2,
      roughness: 0.82,
      metalness: 0.05
    });
    this.villageSnowRoofMat = new THREE.MeshStandardMaterial({
      color: 0xead4dc,
      roughness: 0.78,
      metalness: 0.02
    });
    const timberMat = new THREE.MeshStandardMaterial({
      color: 0x4e352f,
      roughness: 0.88
    });
    const roofShingleMat = new THREE.MeshStandardMaterial({
      color: 0x573b3e, // Warm chestnut-plum alpine roof shingles peeking warmly under the snow blanket!
      roughness: 0.86
    });
    const doorWoodMat = new THREE.MeshStandardMaterial({
      color: 0x7e543f,
      roughness: 0.76,
      metalness: 0.08
    });
    const firewoodMat = new THREE.MeshStandardMaterial({
      color: 0x8b6246,
      roughness: 0.9
    });
    const wreathGreenMat = new THREE.MeshStandardMaterial({
      color: 0x26593f,
      roughness: 0.8
    });
    const wreathBerryMat = new THREE.MeshStandardMaterial({
      color: 0xb82436,
      roughness: 0.35
    });
    const warmAwningMat = new THREE.MeshStandardMaterial({
      color: 0x84444e, // Cozy mulled-berry cloth awning
      roughness: 0.82,
      side: THREE.DoubleSide
    });
    const slateAwningMat = new THREE.MeshStandardMaterial({
      color: 0x41547c,
      roughness: 0.82,
      side: THREE.DoubleSide
    });
    const goldFinialMat = new THREE.MeshStandardMaterial({
      color: 0xeac984,
      metalness: 0.88,
      roughness: 0.24
    });
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xffe8bc,
      emissive: 0xff9b3d,
      emissiveIntensity: 1.2,
      roughness: 0.18
    });
    const warmLanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff2d2,
      emissive: 0xffab4a,
      emissiveIntensity: 1.45,
      roughness: 0.16
    });
    this.warmGlowMaterials.push(
      { mat: warmWindowMat, day: 1.05, night: 3.25 },
      { mat: warmLanternMat, day: 1.25, night: 3.65 }
    );

    const groundGlowMat = new THREE.MeshBasicMaterial({
      map: groundGlowMap,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.groundGlowMats.push({ mat: groundGlowMat, day: 0.30, night: 0.72 });

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });

    const extraGeos = [];
    const baseY = TREE_METRICS.baseY;

    // Helper: thick pillowy snow dome roof (for the single petite Village Lantern Spire)
    const buildPillowyDomeRoof = (rw, rh, rd) => {
      const roofGeo = new THREE.BoxGeometry(rw, rh, rd, 6, 4, 6);
      const rp = roofGeo.attributes.position;
      for (let i = 0; i < rp.count; i++) {
        const rx = rp.getX(i);
        const ry = rp.getY(i);
        const rz = rp.getZ(i);
        const nx = rx / (rw * 0.5);
        const nz = rz / (rd * 0.5);
        const yFrac = THREE.MathUtils.clamp((ry + rh * 0.5) / rh, 0, 1);
        const pinch = THREE.MathUtils.lerp(1.06, 0.14, Math.pow(Math.max(0, yFrac), 1.28));
        const edgeRound = 1.0 - (nx * nx + nz * nz) * 0.14 * yFrac;
        rp.setXYZ(i, rx * pinch, ry * edgeRound + (1.0 - Math.min(1, nx * nx + nz * nz)) * 0.22 * yFrac, rz * pinch);
      }
      roofGeo.computeVertexNormals();
      extraGeos.push(roofGeo);
      return roofGeo;
    };

    /**
     * Builds an authentic storybook Alpine pitched gable roof assembly:
     * - Triangular plaster gable infill walls + warm timber bargeboard beams
     * - Warm chestnut-shingled overhanging sloped roof boards
     * - Thick, soft rounded snowdrift blanket draped over the slopes with plush overhanging snow eaves!
     * If `gableFront === true`, the charming triangular gable (with warm glowing round attic window!) faces +Z.
     */
    const buildStorybookGableRoof = (w, d, roofH, gableFront, addAtticWindow) => {
      const rg = new THREE.Group();
      const spanW = gableFront ? w : d;
      const runLen = gableFront ? d : w;
      const halfSpan = spanW * 0.5;
      const overSide = 0.26;
      const overRun = 0.22;
      const totalLen = runLen + overRun * 2;

      // 1. Triangular plaster gable wall infill (closes both ends cleanly!)
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-halfSpan * 0.98, 0);
      gableShape.lineTo(0, roofH * 0.96);
      gableShape.lineTo(halfSpan * 0.98, 0);
      gableShape.closePath();

      const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
        depth: runLen * 0.96,
        bevelEnabled: false
      });
      gableGeo.translate(0, 0, -runLen * 0.48);
      extraGeos.push(gableGeo);
      const gableMesh = new THREE.Mesh(gableGeo, plasterMat);
      rg.add(gableMesh);

      // 2. Two warm dark-shingle sloped roof planes + thick plush overhanging snowdrift caps
      const slopeHoriz = halfSpan + overSide;
      const slopeLen = Math.hypot(slopeHoriz, roofH);
      const slopeAngle = Math.atan2(roofH, slopeHoriz);

      const shingleGeo = new THREE.BoxGeometry(slopeLen + 0.08, 0.11, totalLen);
      const snowSlabGeo = new THREE.BoxGeometry(slopeLen + 0.14, 0.22, totalLen + 0.08, 6, 3, 6);
      // Softly round the edges of the snow roof blanket so it looks thick, pillowy & drifted!
      const sp = snowSlabGeo.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const sx = sp.getX(i);
        const sy = sp.getY(i);
        const sz = sp.getZ(i);
        const nx = sx / ((slopeLen + 0.14) * 0.5);
        const nz = sz / ((totalLen + 0.08) * 0.5);
        const puff = (1.0 - Math.min(1, nx * nx * 0.45 + nz * nz * 0.35)) * 0.09;
        sp.setY(i, sy + (sy > 0 ? puff : 0));
      }
      snowSlabGeo.computeVertexNormals();

      // Warm timber bargeboard fascia strips framing the gable ends
      const bargeGeo = new THREE.BoxGeometry(slopeLen + 0.12, 0.13, 0.09);
      // Soft rounded snow ridge roll running cleanly along the roof crest!
      const ridgeSnowGeo = new THREE.CylinderGeometry(0.14, 0.14, totalLen + 0.06, 10);
      ridgeSnowGeo.rotateX(Math.PI * 0.5);
      // Warm timber ridge beam poking charmingly out the gable ends
      const ridgeBeamGeo = new THREE.BoxGeometry(0.13, 0.13, totalLen + 0.18);
      extraGeos.push(shingleGeo, snowSlabGeo, bargeGeo, ridgeSnowGeo, ridgeBeamGeo);

      [-1, 1].forEach((side) => {
        const cx = side * (slopeHoriz * 0.5);
        const cy = roofH * 0.5;
        const rotZ = -side * slopeAngle;

        const shingle = new THREE.Mesh(shingleGeo, roofShingleMat);
        shingle.position.set(cx, cy + 0.02, 0);
        shingle.rotation.z = rotZ;
        rg.add(shingle);

        const snowCap = new THREE.Mesh(snowSlabGeo, this.villageSnowRoofMat);
        snowCap.position.set(cx, cy + 0.16, 0);
        snowCap.rotation.z = rotZ;
        rg.add(snowCap);

        [-1, 1].forEach((endZ) => {
          const barge = new THREE.Mesh(bargeGeo, timberMat);
          barge.position.set(cx, cy + 0.02, endZ * (totalLen * 0.5 - 0.03));
          barge.rotation.z = rotZ;
          rg.add(barge);
        });
      });

      const ridgeBeam = new THREE.Mesh(ridgeBeamGeo, timberMat);
      ridgeBeam.position.set(0, roofH - 0.01, 0);
      rg.add(ridgeBeam);

      const ridgeSnow = new THREE.Mesh(ridgeSnowGeo, this.villageSnowRoofMat);
      ridgeSnow.scale.set(1.15, 0.85, 1.0);
      ridgeSnow.position.set(0, roofH + 0.14, 0);
      rg.add(ridgeSnow);

      // Charming warm glowing circular attic loft windows on BOTH gable ends (+Z and -Z)
      // so cottages glow invitingly from inside the village square AND across the outer mirror sea!
      if (addAtticWindow) {
        const ringGeo = new THREE.TorusGeometry(0.22, 0.045, 8, 18);
        const glassGeo = new THREE.CircleGeometry(0.20, 16);
        const crossV = new THREE.BoxGeometry(0.026, 0.40, 0.03);
        const crossH = new THREE.BoxGeometry(0.40, 0.026, 0.03);
        extraGeos.push(ringGeo, glassGeo, crossV, crossH);

        const attY = roofH * 0.44;
        [1, -1].forEach((dir) => {
          const attZ = dir * runLen * 0.49;
          const ag = new THREE.Group();
          ag.position.set(0, attY, attZ);
          if (dir < 0) ag.rotation.y = Math.PI;

          ag.add(new THREE.Mesh(ringGeo, timberMat));
          const glass = new THREE.Mesh(glassGeo, warmWindowMat);
          glass.position.z = 0.01;
          ag.add(glass);
          const cv = new THREE.Mesh(crossV, timberMat);
          cv.position.z = 0.022;
          ag.add(cv);
          const ch = new THREE.Mesh(crossH, timberMat);
          ch.position.z = 0.022;
          ag.add(ch);
          rg.add(ag);
        });
      }

      if (!gableFront) {
        rg.rotation.y = Math.PI * 0.5;
        // Cute glowing storybook roof dormer popping warmly out of the front snow slope!
        const dg = new THREE.Group();
        const dmW = 0.62;
        const dmH = 0.50;
        const dmD = 0.92;
        const dmBoxGeo = new THREE.BoxGeometry(dmW, dmH, dmD);
        const dmFrameGeo = new THREE.BoxGeometry(0.40, 0.36, 0.06);
        const dmGlassGeo = new THREE.PlaneGeometry(0.32, 0.28);
        const dmBarVGeo = new THREE.BoxGeometry(0.026, 0.28, 0.03);
        const dmBarHGeo = new THREE.BoxGeometry(0.32, 0.026, 0.03);
        const dmRoofSlopeGeo = new THREE.BoxGeometry(0.50, 0.08, dmD + 0.22);
        const dmSnowSlopeGeo = new THREE.BoxGeometry(0.52, 0.13, dmD + 0.26);
        extraGeos.push(dmBoxGeo, dmFrameGeo, dmGlassGeo, dmBarVGeo, dmBarHGeo, dmRoofSlopeGeo, dmSnowSlopeGeo);

        dg.add(new THREE.Mesh(dmBoxGeo, plasterMat));

        const df = new THREE.Mesh(dmFrameGeo, timberMat);
        df.position.set(0, -0.02, dmD * 0.5 + 0.01);
        dg.add(df);
        const dgl = new THREE.Mesh(dmGlassGeo, warmWindowMat);
        dgl.position.set(0, -0.02, dmD * 0.5 + 0.044);
        dg.add(dgl);
        const dbv = new THREE.Mesh(dmBarVGeo, timberMat);
        dbv.position.set(0, -0.02, dmD * 0.5 + 0.052);
        dg.add(dbv);
        const dbh = new THREE.Mesh(dmBarHGeo, timberMat);
        dbh.position.set(0, -0.02, dmD * 0.5 + 0.052);
        dg.add(dbh);

        [-1, 1].forEach((s) => {
          const dr = new THREE.Mesh(dmRoofSlopeGeo, roofShingleMat);
          dr.position.set(s * 0.21, dmH * 0.5 + 0.09, 0.03);
          dr.rotation.z = -s * 0.58;
          dg.add(dr);

          const ds = new THREE.Mesh(dmSnowSlopeGeo, this.villageSnowRoofMat);
          ds.position.set(s * 0.21, dmH * 0.5 + 0.18, 0.03);
          ds.rotation.z = -s * 0.58;
          dg.add(ds);
        });

        // Position dormer cleanly proud of the +Z front snow roof slope (local -X since rg.rotation.y = +PI/2!)
        dg.rotation.y = -Math.PI * 0.5;
        dg.position.set(-halfSpan * 0.64, roofH * 0.42, 0);
        rg.add(dg);
      }
      return rg;
    };

    const buildTaperedBody = (sw, sh, sd, topTaper = 0.94) => {
      const bodyGeo = new THREE.BoxGeometry(sw, sh, sd, 1, 2, 1);
      const sp = bodyGeo.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const y = sp.getY(i);
        const yFrac = THREE.MathUtils.clamp((y + sh * 0.5) / sh, 0, 1);
        const t = THREE.MathUtils.lerp(1.04, topTaper, yFrac);
        sp.setX(i, sp.getX(i) * t);
        sp.setZ(i, sp.getZ(i) * t);
      }
      bodyGeo.computeVertexNormals();
      extraGeos.push(bodyGeo);
      return bodyGeo;
    };

    const createCozyCottage = ({
      w,
      h,
      d,
      isTower,
      gableFront,
      hasAwning,
      awningWarm,
      hasFinial,
      hasChimney,
      hasFirewood
    }) => {
      const g = new THREE.Group();
      let localChimneyTip = null;

      // Compact stone cellar foundation anchoring cleanly inside the floating snowy island (never pokes below waterline!)
      const skirtGeo = new THREE.BoxGeometry(w * 1.03, 0.95, d * 1.03);
      extraGeos.push(skirtGeo);
      const skirt = new THREE.Mesh(skirtGeo, stoneMat);
      skirt.position.y = -0.45;
      g.add(skirt);

      // Soft low snowdrift banks melting smoothly around the cottage corners into the hillside!
      const driftGeo = new THREE.SphereGeometry(0.55, 10, 7);
      extraGeos.push(driftGeo);
      [
        [-w * 0.45, -0.02, d * 0.42, 1.65, 0.34, 1.18],
        [w * 0.45, -0.02, d * 0.40, 1.55, 0.32, 1.12],
        [-w * 0.46, 0.02, -d * 0.36, 1.45, 0.38, 1.25],
        [w * 0.46, 0.02, -d * 0.38, 1.45, 0.36, 1.20]
      ].forEach(([dx, dy, dz, sx, sy, sz]) => {
        const drift = new THREE.Mesh(driftGeo, this.villageSnowRoofMat);
        drift.position.set(dx, dy, dz);
        drift.scale.set(sx, sy, sz);
        g.add(drift);
      });

      const addCozyWindow = (wx, wy, wz, rotY = 0, ww = 0.42, wh = 0.46) => {
        const wgGroup = new THREE.Group();
        wgGroup.position.set(wx, wy, wz);
        wgGroup.rotation.y = rotY;

        const wfGeo = new THREE.BoxGeometry(ww + 0.1, wh + 0.1, 0.08);
        const wgGeo = new THREE.PlaneGeometry(ww, wh);
        const barVGeo = new THREE.BoxGeometry(0.032, wh, 0.03);
        const barHGeo = new THREE.BoxGeometry(ww, 0.032, 0.03);
        const sillGeo = new THREE.BoxGeometry(ww + 0.18, 0.07, 0.14);
        const sillSnowGeo = new THREE.BoxGeometry(ww + 0.15, 0.045, 0.11);
        const shutterGeo = new THREE.BoxGeometry(0.11, wh + 0.04, 0.045);
        extraGeos.push(wfGeo, wgGeo, barVGeo, barHGeo, sillGeo, sillSnowGeo, shutterGeo);

        wgGroup.add(new THREE.Mesh(wfGeo, timberMat));

        const glass = new THREE.Mesh(wgGeo, warmWindowMat);
        glass.position.z = 0.044;
        wgGroup.add(glass);

        const bv = new THREE.Mesh(barVGeo, timberMat);
        bv.position.z = 0.052;
        wgGroup.add(bv);

        const bh = new THREE.Mesh(barHGeo, timberMat);
        bh.position.z = 0.052;
        wgGroup.add(bh);

        const sill = new THREE.Mesh(sillGeo, timberMat);
        sill.position.set(0, -wh * 0.5 - 0.05, 0.04);
        wgGroup.add(sill);

        const sillSnow = new THREE.Mesh(sillSnowGeo, this.villageSnowRoofMat);
        sillSnow.position.set(0, -wh * 0.5 - 0.005, 0.05);
        wgGroup.add(sillSnow);

        [-1, 1].forEach((side) => {
          const sh = new THREE.Mesh(shutterGeo, doorWoodMat);
          sh.position.set(side * (ww * 0.5 + 0.095), 0, 0.03);
          wgGroup.add(sh);
        });

        g.add(wgGroup);
      };

      if (isTower) {
        // Single petite storybook Village Lantern Spire uniting the cozy hillside hamlet!
        const lowerH = h * 0.56;
        const upperH = h * 0.44;

        const baseShaft = new THREE.Mesh(buildTaperedBody(w * 1.10, lowerH, d * 1.10, 0.96), stoneMat);
        baseShaft.position.y = lowerH * 0.5;
        g.add(baseShaft);

        const waistGeo = new THREE.BoxGeometry(w * 1.18, 0.18, d * 1.18);
        const waistSnowGeo = new THREE.BoxGeometry(w * 1.14, 0.11, d * 1.14);
        extraGeos.push(waistGeo, waistSnowGeo);
        const waist = new THREE.Mesh(waistGeo, timberMat);
        waist.position.y = lowerH + 0.04;
        g.add(waist);
        const waistSnow = new THREE.Mesh(waistSnowGeo, this.villageSnowRoofMat);
        waistSnow.position.y = lowerH + 0.15;
        g.add(waistSnow);

        const upperShaft = new THREE.Mesh(buildTaperedBody(w * 0.86, upperH, d * 0.86, 0.92), plasterMat);
        upperShaft.position.y = lowerH + upperH * 0.5;
        g.add(upperShaft);

        const belfryY = lowerH + upperH * 0.56;
        addCozyWindow(0, belfryY, d * 0.86 * 0.48, 0, 0.44, 0.56);
        addCozyWindow(w * 0.86 * 0.48, belfryY, 0, Math.PI * 0.5, 0.36, 0.50);
        addCozyWindow(-w * 0.86 * 0.48, belfryY, 0, -Math.PI * 0.5, 0.36, 0.50);

        const corniceGeo = new THREE.BoxGeometry(w * 1.06, 0.2, d * 1.06);
        extraGeos.push(corniceGeo);
        const cornice = new THREE.Mesh(corniceGeo, timberMat);
        cornice.position.y = h + 0.05;
        g.add(cornice);

        const rh = 0.98;
        const snowRoof = new THREE.Mesh(buildPillowyDomeRoof(w * 1.14, rh, d * 1.14), this.villageSnowRoofMat);
        snowRoof.position.y = h + 0.14 + rh * 0.42;
        g.add(snowRoof);

        if (hasFinial) {
          const finGeo = new THREE.ConeGeometry(0.095, 0.38, 6);
          extraGeos.push(finGeo);
          const fin = new THREE.Mesh(finGeo, goldFinialMat);
          fin.position.y = h + 0.14 + rh + 0.16;
          g.add(fin);
        }
      } else {
        // Snug storybook alpine cottage with genuine pitched shingle + snow-blanketed gable roof!
        const stoneBaseH = h * 0.38;
        const upperH = h * 0.62;

        const baseMasonry = new THREE.Mesh(buildTaperedBody(w * 1.03, stoneBaseH, d * 1.03, 0.98), stoneMat);
        baseMasonry.position.y = stoneBaseH * 0.5;
        g.add(baseMasonry);

        const upperWalls = new THREE.Mesh(buildTaperedBody(w * 0.98, upperH, d * 0.98, 0.97), plasterMat);
        upperWalls.position.y = stoneBaseH + upperH * 0.5;
        g.add(upperWalls);

        // Warm walnut timber framing
        const beamHGeo = new THREE.BoxGeometry(w * 1.04, 0.10, d * 1.04);
        const cornerPostGeo = new THREE.BoxGeometry(0.10, h + 0.04, 0.10);
        extraGeos.push(beamHGeo, cornerPostGeo);

        const midBeam = new THREE.Mesh(beamHGeo, timberMat);
        midBeam.position.y = stoneBaseH;
        g.add(midBeam);

        const eaveBeam = new THREE.Mesh(beamHGeo, timberMat);
        eaveBeam.position.y = h - 0.02;
        g.add(eaveBeam);

        [-1, 1].forEach((sx) => {
          [-1, 1].forEach((sz) => {
            const post = new THREE.Mesh(cornerPostGeo, timberMat);
            post.position.set(sx * (w * 0.48), h * 0.5, sz * (d * 0.48));
            g.add(post);
          });
        });

        // Authentic pitched timber-shingle + plush overhanging snow roof!
        const roofH = Math.max(0.95, (gableFront ? w : d) * 0.50);
        const gableRoof = buildStorybookGableRoof(w, d, roofH, Boolean(gableFront), Boolean(gableFront));
        gableRoof.position.y = h;
        g.add(gableRoof);

        // Carved stone fireplace chimney with snowy rim!
        if (hasChimney) {
          const chX = w * 0.28;
          const chZ = -d * 0.12;
          const chH = roofH * 0.95 + 0.34;
          const chGeo = new THREE.BoxGeometry(0.32, chH, 0.32);
          const chRimGeo = new THREE.BoxGeometry(0.40, 0.09, 0.40);
          const chSnowGeo = new THREE.BoxGeometry(0.36, 0.07, 0.36);
          extraGeos.push(chGeo, chRimGeo, chSnowGeo);

          const ch = new THREE.Mesh(chGeo, stoneMat);
          ch.position.set(chX, h + chH * 0.44, chZ);
          g.add(ch);

          const chTopY = h + chH * 0.94;
          const chRim = new THREE.Mesh(chRimGeo, trimStoneMat);
          chRim.position.set(chX, chTopY, chZ);
          g.add(chRim);

          const chSnow = new THREE.Mesh(chSnowGeo, this.villageSnowRoofMat);
          chSnow.position.set(chX, chTopY + 0.06, chZ);
          g.add(chSnow);

          localChimneyTip = new THREE.Vector3(chX, chTopY + 0.16, chZ);
        }

        // Stacked hearth firewood logs dusted with snow tucked neatly beside the cottage wall!
        if (hasFirewood) {
          const logGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.42, 6);
          logGeo.rotateX(Math.PI * 0.5);
          const woodSnowGeo = new THREE.BoxGeometry(0.38, 0.06, 0.42);
          extraGeos.push(logGeo, woodSnowGeo);

          const fx = w * 0.56;
          for (let row = 0; row < 3; row++) {
            const cols = 3 - (row === 2 ? 1 : 0);
            for (let c = 0; c < cols; c++) {
              const log = new THREE.Mesh(logGeo, firewoodMat);
              log.position.set(fx + (c - (cols - 1) * 0.5) * 0.115, 0.14 + row * 0.095, d * 0.12);
              g.add(log);
            }
          }
          const ws = new THREE.Mesh(woodSnowGeo, this.villageSnowRoofMat);
          ws.position.set(fx, 0.42, d * 0.12);
          g.add(ws);
        }

        // Warm honey-amber glowing mullioned windows on ALL FOUR sides (front, sides & back!)
        // so cottages glow warmly from every 360° camera angle AND reflect golden windows into the surrounding mirror sea!
        const frontWinZ = d * 0.49;
        if (w >= 2.05) {
          addCozyWindow(-w * 0.28, h * 0.62, frontWinZ, 0, 0.36, 0.40);
          addCozyWindow(w * 0.28, h * 0.62, frontWinZ, 0, 0.36, 0.40);
        } else {
          addCozyWindow(w * 0.22, h * 0.60, frontWinZ, 0, 0.38, 0.40);
        }
        addCozyWindow(w * 0.49, h * 0.60, 0.06, Math.PI * 0.5, 0.36, 0.40);
        addCozyWindow(-w * 0.49, h * 0.60, 0.06, -Math.PI * 0.5, 0.36, 0.40);
        addCozyWindow(0, h * 0.60, -d * 0.49, Math.PI, 0.40, 0.42);
      }

      // Cozy wooden doorway + festive miniature evergreen wreath + warm glowing porch lantern!
      const frontZ = (isTower ? d * 1.10 : d) * 0.50;
      const doorX = isTower ? 0 : w >= 2.25 ? 0 : -w * 0.18;
      const doorW = Math.min(0.54, w * 0.24);
      const doorH = Math.min(0.92, h * 0.54);
      const doorFrameGeo = new THREE.BoxGeometry(doorW + 0.16, doorH + 0.12, 0.1);
      const doorPanelGeo = new THREE.BoxGeometry(doorW, doorH, 0.08);
      extraGeos.push(doorFrameGeo, doorPanelGeo);

      const doorFrame = new THREE.Mesh(doorFrameGeo, timberMat);
      doorFrame.position.set(doorX, doorH * 0.5 + 0.04, frontZ);
      g.add(doorFrame);

      const doorPanel = new THREE.Mesh(doorPanelGeo, doorWoodMat);
      doorPanel.position.set(doorX, doorH * 0.5 + 0.03, frontZ + 0.03);
      g.add(doorPanel);

      // Festive little evergreen Christmas wreath with red berries on every cottage door!
      if (!isTower) {
        const wreathGeo = new THREE.TorusGeometry(0.115, 0.032, 6, 12);
        const berryGeo = new THREE.SphereGeometry(0.022, 5, 5);
        extraGeos.push(wreathGeo, berryGeo);
        const wreath = new THREE.Mesh(wreathGeo, wreathGreenMat);
        wreath.position.set(doorX, doorH * 0.64, frontZ + 0.08);
        g.add(wreath);
        [0, 2.1, 4.2].forEach((ba) => {
          const berry = new THREE.Mesh(berryGeo, wreathBerryMat);
          berry.position.set(doorX + Math.cos(ba) * 0.11, doorH * 0.64 + Math.sin(ba) * 0.11, frontZ + 0.105);
          g.add(berry);
        });
      }

      // Tiny warm glowing hanging porch lantern right beside the doorway!
      const lanternArmGeo = new THREE.BoxGeometry(0.18, 0.03, 0.03);
      const lanternBodyGeo = new THREE.SphereGeometry(0.072, 8, 8);
      const lanternCapGeo = new THREE.ConeGeometry(0.095, 0.07, 6);
      extraGeos.push(lanternArmGeo, lanternBodyGeo, lanternCapGeo);

      const lx = doorX + doorW * 0.5 + 0.16;
      const ly = doorH + 0.02;
      const lz = frontZ + 0.14;
      const arm = new THREE.Mesh(lanternArmGeo, timberMat);
      arm.position.set(lx - 0.04, ly + 0.08, lz - 0.04);
      g.add(arm);
      const bulb = new THREE.Mesh(lanternBodyGeo, warmLanternMat);
      bulb.position.set(lx, ly, lz);
      g.add(bulb);
      const cap = new THREE.Mesh(lanternCapGeo, timberMat);
      cap.position.set(lx, ly + 0.07, lz);
      g.add(cap);

      // Warm cloth porch awning over selected cozy bakery/tea cottages
      if (hasAwning) {
        const awnW = w * 0.54;
        const awnGeo = new THREE.PlaneGeometry(awnW, 0.74, 6, 3);
        const ap = awnGeo.attributes.position;
        for (let i = 0; i < ap.count; i++) {
          const ax = ap.getX(i);
          const sag = Math.cos((ax / (awnW * 0.5)) * Math.PI * 0.5) * -0.06;
          ap.setZ(i, sag);
        }
        awnGeo.rotateX(-Math.PI * 0.34);
        awnGeo.computeVertexNormals();
        const poleGeo = new THREE.CylinderGeometry(0.024, 0.026, 0.94, 6);
        extraGeos.push(awnGeo, poleGeo);

        const awn = new THREE.Mesh(awnGeo, awningWarm ? warmAwningMat : slateAwningMat);
        awn.position.set(doorX, doorH + 0.24, frontZ + 0.33);
        g.add(awn);

        [-awnW * 0.45, awnW * 0.45].forEach((px) => {
          const pole = new THREE.Mesh(poleGeo, timberMat);
          pole.position.set(doorX + px, 0.46, frontZ + 0.64);
          g.add(pole);
        });
      }

      return { group: g, localChimneyTip };
    };

    // ORGANIC, ASYMMETRIC ROUND FAIRYTALE VILLAGE:
    // 8 naturally clustered & staggered cottages (varied cluster gaps, radii, sizes, roof types & casual angles—ZERO mirror pairing!)
    const ringSpecs = [
      // Back-left Village Lantern Spire sitting on the snowy upper knoll
      { deg: -119, r: 7.25, w: 1.50, h: 2.95, d: 1.50, yawJitter: 0.11, isTower: true, gableFront: false, hasAwning: false, awningWarm: false, hasChimney: false, hasFirewood: false, hasFinial: true },
      // Snug bakery cottage nestled closer to the tree right beside the spire
      { deg: -147, r: 6.20, w: 2.24, h: 1.60, d: 1.84, yawJitter: -0.15, isTower: false, gableFront: false, hasAwning: true, awningWarm: true, hasChimney: true, hasFirewood: true, hasFinial: false },
      // Mid-left petite gable chalet stepped casually back
      { deg: -175, r: 7.15, w: 1.84, h: 1.44, d: 1.72, yawJitter: 0.18, isTower: false, gableFront: true, hasAwning: true, awningWarm: false, hasChimney: true, hasFirewood: false, hasFinial: false },
      // Front-left cozy gable cottage angled warmly near the curved left cove (breaks front left/right mirror!)
      { deg: 141, r: 6.38, w: 1.98, h: 1.50, d: 1.76, yawJitter: -0.14, isTower: false, gableFront: true, hasAwning: true, awningWarm: true, hasChimney: false, hasFirewood: false, hasFinial: false },
      // Back-right gable cottage tucked further back on a snowy swell
      { deg: -63, r: 7.35, w: 2.08, h: 1.58, d: 1.80, yawJitter: -0.16, isTower: false, gableFront: true, hasAwning: false, awningWarm: false, hasChimney: true, hasFirewood: false, hasFinial: false },
      // Upper-right cozy tea house jutting gently nearer the central plaza
      { deg: -23, r: 6.05, w: 2.28, h: 1.64, d: 1.86, yawJitter: 0.13, isTower: false, gableFront: false, hasAwning: true, awningWarm: true, hasChimney: true, hasFirewood: true, hasFinial: false },
      // Lower-right petite companion cottage huddled casually behind-beside the tea house
      { deg: 18, r: 7.18, w: 1.78, h: 1.38, d: 1.66, yawJitter: -0.18, isTower: false, gableFront: true, hasAwning: false, awningWarm: false, hasChimney: false, hasFirewood: false, hasFinial: false },
      // Front-right snug dormer chalet tucked slightly further forward & asymmetric from the left side
      { deg: 56, r: 6.42, w: 1.84, h: 1.38, d: 1.64, yawJitter: 0.16, isTower: false, gableFront: false, hasAwning: true, awningWarm: false, hasChimney: false, hasFirewood: false, hasFinial: false }
    ];

    const buildings = ringSpecs.map((spec) => {
      const rad = (spec.deg * Math.PI) / 180;
      const x = Math.cos(rad) * spec.r;
      const z = Math.sin(rad) * spec.r;
      // Casually face inward toward the Christmas tree square with subtle organic neighborhood yaw variation
      const ry = Math.atan2(-x, -z) + (spec.yawJitter || 0);
      return { ...spec, x, z, ry };
    });

    const glowPoolGeo = new THREE.PlaneGeometry(3.6, 3.6);
    glowPoolGeo.rotateX(-Math.PI * 0.5);
    const contactShadowGeo = new THREE.PlaneGeometry(1.0, 1.0);
    contactShadowGeo.rotateX(-Math.PI * 0.5);
    extraGeos.push(glowPoolGeo, contactShadowGeo);

    buildings.forEach((b) => {
      const { group: cottage, localChimneyTip } = createCozyCottage(b);
      const groundY = baseY + sampleUnifiedTerrainHeight(b.x, b.z) - 0.22;
      cottage.position.set(b.x, groundY, b.z);
      cottage.rotation.y = b.ry;
      this.group.add(cottage);

      // Subtle soft lavender AO contact shadow resting right under the cottage footprint on the snow!
      const ao = new THREE.Mesh(contactShadowGeo, contactShadowMat);
      ao.scale.set(b.w * 1.9, 1, b.d * 1.9);
      ao.position.set(b.x, baseY + sampleUnifiedTerrainHeight(b.x, b.z) + 0.04, b.z);
      ao.rotation.y = b.ry;
      this.group.add(ao);

      if (localChimneyTip) {
        cottage.updateMatrixWorld(true);
        const worldTip = localChimneyTip.clone().applyMatrix4(cottage.matrixWorld);
        this.chimneyTips.push(worldTip);
      }

      // Soft golden doorway snow-glow pool right in front of each cozy cottage!
      const fx = Math.sin(b.ry);
      const fz = Math.cos(b.ry);
      const gx = b.x + fx * (b.d * 0.72);
      const gz = b.z + fz * (b.d * 0.72);
      const gy = baseY + sampleUnifiedTerrainHeight(gx, gz) + 0.08;
      const pool = new THREE.Mesh(glowPoolGeo, groundGlowMat);
      pool.position.set(gx, gy, gz);
      this.group.add(pool);
    });

    // COZY VILLAGE CONNECTORS: Low snow-dusted wooden yard fences framing side yards & paths (NEVER blocking front doors!)
    const fencePostGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.54, 6);
    const fenceSnowCapGeo = new THREE.SphereGeometry(0.046, 6, 5);
    const railGeo = new THREE.BoxGeometry(1.0, 0.045, 0.035);
    extraGeos.push(fencePostGeo, fenceSnowCapGeo, railGeo);

    const addCozyFenceCurve = (points) => {
      for (let i = 0; i < points.length; i++) {
        const [px, pz] = points[i];
        const py = baseY + sampleUnifiedTerrainHeight(px, pz);
        const post = new THREE.Mesh(fencePostGeo, timberMat);
        post.position.set(px, py + 0.22, pz);
        this.group.add(post);

        const cap = new THREE.Mesh(fenceSnowCapGeo, this.villageSnowRoofMat);
        cap.scale.set(1.1, 0.65, 1.1);
        cap.position.set(px, py + 0.49, pz);
        this.group.add(cap);

        if (i < points.length - 1) {
          const [nx, nz] = points[i + 1];
          const ny = baseY + sampleUnifiedTerrainHeight(nx, nz);
          const dx = nx - px;
          const dy = ny - py;
          const dz = nz - pz;
          const len = Math.hypot(dx, dy, dz);
          const midX = (px + nx) * 0.5;
          const midY = (py + ny) * 0.5;
          const midZ = (pz + nz) * 0.5;
          const yaw = -Math.atan2(dz, dx);
          const pitch = Math.atan2(dy, Math.hypot(dx, dz));

          [0.18, 0.36].forEach((ryOff) => {
            const rail = new THREE.Mesh(railGeo, timberMat);
            rail.scale.x = len;
            rail.position.set(midX, midY + ryOff, midZ);
            rail.rotation.order = 'YXZ';
            rail.rotation.y = yaw;
            rail.rotation.z = pitch;
            this.group.add(rail);
          });
        }
      }
    };

    // Organic short wooden yard fences linking scattered cottage side-yards (naturally uneven placements!)
    const fenceArcs = [
      [-142, -133, 7.6],
      [-55, -42, 7.45],
      [148, 160, 7.35],
      [25, 36, 7.65],
      [-108, -86, 7.85]
    ];
    fenceArcs.forEach(([degA, degB, fr]) => {
      const steps = 3;
      const pts = [];
      for (let s = 0; s <= steps; s++) {
        const deg = degA + ((degB - degA) * s) / steps;
        const rad = (deg * Math.PI) / 180;
        const rJitter = Math.sin(s * 1.9 + degA) * 0.16;
        pts.push([Math.cos(rad) * (fr + rJitter), Math.sin(rad) * (fr + rJitter)]);
      }
      addCozyFenceCurve(pts);
    });

    // 6 WARM VINTAGE WOODEN VILLAGE STREETLAMPS dotted casually along the snowy village lanes!
    const lampPostGeo = new THREE.CylinderGeometry(0.036, 0.052, 1.44, 7);
    const lampArmGeo = new THREE.BoxGeometry(0.30, 0.045, 0.045);
    const lampGlowGeo = new THREE.OctahedronGeometry(0.11, 1);
    const lampRoofGeo = new THREE.ConeGeometry(0.15, 0.11, 6);
    const lampPoolGeo = new THREE.PlaneGeometry(2.6, 2.6);
    lampPoolGeo.rotateX(-Math.PI * 0.5);
    extraGeos.push(lampPostGeo, lampArmGeo, lampGlowGeo, lampRoofGeo, lampPoolGeo);

    const lampSpecs = [
      { deg: -138, r: 4.95 },
      { deg: -96, r: 5.35 },
      { deg: -44, r: 4.75 },
      { deg: -4, r: 5.20 },
      { deg: 34, r: 4.90 },
      { deg: 152, r: 4.80 },
      // Two welcoming wooden snow-lane entrance lanterns guiding visitors from the snowy plain into the village square!
      { deg: 112, r: 7.45 },
      { deg: 70, r: 7.35 }
    ];
    const villageLamps = lampSpecs.map(({ deg, r: lr }) => {
      const rad = (deg * Math.PI) / 180;
      const x = Math.cos(rad) * lr;
      const z = Math.sin(rad) * lr;
      const ry = Math.atan2(-z, -x);
      return { x, z, ry };
    });

    villageLamps.forEach((lp) => {
      const ly = baseY + sampleUnifiedTerrainHeight(lp.x, lp.z);
      const lg = new THREE.Group();
      lg.position.set(lp.x, ly, lp.z);
      lg.rotation.y = lp.ry;

      const pole = new THREE.Mesh(lampPostGeo, timberMat);
      pole.position.y = 0.68;
      lg.add(pole);

      const arm = new THREE.Mesh(lampArmGeo, timberMat);
      arm.position.set(0.14, 1.38, 0);
      lg.add(arm);

      const lantern = new THREE.Mesh(lampGlowGeo, warmLanternMat);
      lantern.position.set(0.26, 1.24, 0);
      lg.add(lantern);

      const roof = new THREE.Mesh(lampRoofGeo, timberMat);
      roof.position.set(0.26, 1.35, 0);
      lg.add(roof);

      const roofSnow = new THREE.Mesh(lampRoofGeo, this.villageSnowRoofMat);
      roofSnow.scale.set(0.92, 0.55, 0.92);
      roofSnow.position.set(0.26, 1.40, 0);
      lg.add(roofSnow);

      this.group.add(lg);

      const pool = new THREE.Mesh(lampPoolGeo, groundGlowMat);
      pool.position.set(lp.x, ly + 0.08, lp.z);
      this.group.add(pool);
    });

    this.disposables.push(
      stoneMap,
      stoneBump,
      plasterMap,
      groundGlowMap,
      contactShadowMap,
      stoneMat,
      plasterMat,
      trimStoneMat,
      this.villageSnowRoofMat,
      timberMat,
      roofShingleMat,
      doorWoodMat,
      firewoodMat,
      wreathGreenMat,
      wreathBerryMat,
      warmAwningMat,
      slateAwningMat,
      goldFinialMat,
      warmWindowMat,
      warmLanternMat,
      groundGlowMat,
      contactShadowMat,
      ...extraGeos
    );
  }

  _buildChimneySmoke() {
    if (!this.chimneyTips.length) return;
    const puffsPerChimney = 18;
    const total = this.chimneyTips.length * puffsPerChimney;
    const positions = new Float32Array(total * 3);
    const phases = new Float32Array(total);
    const speeds = new Float32Array(total);
    const scales = new Float32Array(total);

    let idx = 0;
    this.chimneyTips.forEach((tip, cIdx) => {
      for (let i = 0; i < puffsPerChimney; i++) {
        const i3 = idx * 3;
        positions[i3] = tip.x;
        positions[i3 + 1] = tip.y;
        positions[i3 + 2] = tip.z;
        phases[idx] = (i / puffsPerChimney + cIdx * 0.23) % 1.0;
        speeds[idx] = 0.78 + (i % 5) * 0.08;
        scales[idx] = 0.28 + (i % 4) * 0.07;
        idx++;
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uNight: { value: 0 }
      },
      vertexShader: smokeVertexShader,
      fragmentShader: smokeFragmentShader,
      transparent: true,
      depthWrite: false
    });

    const smoke = new THREE.Points(geo, this.smokeMat);
    smoke.frustumCulled = false;
    this.group.add(smoke);
    this.disposables.push(geo, this.smokeMat);
  }

  _buildWarmLightMotes() {
    const count = 150;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const r = 3.2 + Math.pow(Math.random(), 0.7) * 14.5;
      const a = Math.random() * Math.PI * 2;
      positions[i3] = Math.cos(a) * r;
      positions[i3 + 1] = TREE_METRICS.baseY + 0.35 + Math.random() * 4.2;
      positions[i3 + 2] = Math.sin(a) * r;

      sizes[i] = 0.065 + Math.random() * 0.11;
      phases[i] = Math.random() * Math.PI * 2;
      speeds[i] = 0.4 + Math.random() * 0.75;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

    this.fireflyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uNight: { value: 0 }
      },
      vertexShader: moteVertexShader,
      fragmentShader: moteFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const motes = new THREE.Points(geo, this.fireflyMat);
    motes.frustumCulled = false;
    this.group.add(motes);
    this.disposables.push(geo, this.fireflyMat);
  }

  getTerrainHeight(x, z) {
    return TREE_METRICS.baseY + sampleUnifiedTerrainHeight(x, z);
  }

  attachSnowWriter(snowWriter) {
    if (snowWriter && this.peninsulaSnowMat) {
      snowWriter.applyToMaterial(this.peninsulaSnowMat);
    }
  }

  update(elapsed, morphProgress = 0) {
    const night = THREE.MathUtils.clamp(morphProgress, 0, 1);
    if (this.peninsulaSnowMat) {
      this.peninsulaSnowMat.color.setRGB(
        THREE.MathUtils.lerp(0.90, 0.28, night),
        THREE.MathUtils.lerp(0.76, 0.34, night),
        THREE.MathUtils.lerp(0.81, 0.52, night)
      );
    }
    if (this.meadowRockCapMat) {
      this.meadowRockCapMat.color.setRGB(
        THREE.MathUtils.lerp(0.88, 0.28, night),
        THREE.MathUtils.lerp(0.75, 0.34, night),
        THREE.MathUtils.lerp(0.80, 0.52, night)
      );
    }
    if (this.villageSnowRoofMat) {
      this.villageSnowRoofMat.color.setRGB(
        THREE.MathUtils.lerp(0.84, 0.30, night),
        THREE.MathUtils.lerp(0.70, 0.35, night),
        THREE.MathUtils.lerp(0.76, 0.52, night)
      );
    }
    if (this.smokeMat) {
      this.smokeMat.uniforms.uTime.value = elapsed;
      this.smokeMat.uniforms.uNight.value = night;
    }
    if (this.fireflyMat) {
      this.fireflyMat.uniforms.uTime.value = elapsed;
      this.fireflyMat.uniforms.uNight.value = THREE.MathUtils.smoothstep(night, 0.25, 0.85);
    }
    for (let i = 0; i < this.warmGlowMaterials.length; i++) {
      const item = this.warmGlowMaterials[i];
      item.mat.emissiveIntensity = THREE.MathUtils.lerp(item.day, item.night, night);
    }
    for (let i = 0; i < this.groundGlowMats.length; i++) {
      const item = this.groundGlowMats[i];
      item.mat.opacity = THREE.MathUtils.lerp(item.day, item.night, night);
    }
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.fireflyMat) {
      this.fireflyMat.uniforms.uPixelRatio.value = pr;
    }
    if (this.smokeMat) {
      this.smokeMat.uniforms.uPixelRatio.value = pr;
    }
  }

  dispose() {
    this.disposables.forEach((item) => {
      if (item && typeof item.dispose === 'function') item.dispose();
    });
  }
}
