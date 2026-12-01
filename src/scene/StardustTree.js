import * as THREE from 'three';
import { PALETTE, TREE_METRICS, computeWaveMorph, getBoughDroop, getTreeRadiusAt } from '../config/theme.js';

/**
 * Generates a high-resolution, painterly-realistic feathered Alpine Fir bough sprig texture
 * (diffuse color + crisp needle alpha mask + subtle bump map) so every branch up close shows
 * hundreds of lush deep-emerald pine needles delicately kissed with fresh alpine snow frost
 * along the outer tips—eliminating solid smooth plastic wedges & white frosting blobs!
 */
function createPineSprigTextures() {
  const w = 512;
  const h = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);
  bctx.fillStyle = '#000000';
  bctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;

  // Deterministic PRNG for organic botanical needle variety
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Draw a woody branch spine and 6 branching sub-twigs packed with layered pine needles
  const drawNeedleTwig = (x0, y0, x1, y1, needleLen, density, frostBoost) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    // Subtle dark woody stem
    ctx.strokeStyle = '#1b261c';
    ctx.lineWidth = Math.max(2, needleLen * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Layered deep-shadow needles, rich royal emerald needles, and delicate sunlit frost tips
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < density; i++) {
        const t = i / Math.max(1, density - 1);
        const px = x0 + dx * t;
        const py = y0 + dy * t;
        const taper = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.14);
        const nLen = needleLen * (0.48 + 0.65 * taper) * (0.8 + rand() * 0.42);

        [-1, 1].forEach((side) => {
          const spread = (0.48 + rand() * 0.52) * side;
          const nAngle = angle + spread;
          const ex = px + Math.cos(nAngle) * nLen;
          const ey = py + Math.sin(nAngle) * nLen;

          let color;
          let bumpVal = 110;
          if (layer === 0) {
            // Deep pine interior shadow
            color = rand() > 0.5 ? '#062c1e' : '#093826';
            bumpVal = 85;
          } else if (layer === 1) {
            // Rich lush royal emerald fir needles
            color = rand() > 0.45 ? '#0f4f36' : '#166345';
            bumpVal = 155;
          } else {
            // Sunlit upper pine needles + delicate frost snow crystals ONLY on outermost ~20% tips!
            const isFrostTip = t > 0.74 - frostBoost * 0.14 && rand() > 0.42;
            if (isFrostTip) {
              color = rand() > 0.4 ? '#eef6ff' : '#d8e9f8';
              bumpVal = 235;
            } else {
              color = rand() > 0.5 ? '#1f7854' : '#145c3f';
              bumpVal = 185;
            }
          }

          ctx.strokeStyle = color;
          ctx.lineWidth = layer === 2 ? 2.4 : 3.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          bctx.strokeStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
          bctx.lineWidth = 2.6;
          bctx.beginPath();
          bctx.moveTo(px, py);
          bctx.lineTo(ex, ey);
          bctx.stroke();
        });
      }
    }
  };

  // Main central fir bough extending from bottom (y=496) up to tip (y=24)
  drawNeedleTwig(cx, 496, cx, 32, 68, 56, 1.0);

  // Sweeping feathery lateral sub-branches creating authentic organic pine silhouette
  const lateralTwigs = [
    { y: 420, dx: -158, dy: -118, len: 56, d: 34, frost: 0.7 },
    { y: 410, dx: 158, dy: -122, len: 56, d: 34, frost: 0.7 },
    { y: 335, dx: -176, dy: -128, len: 54, d: 34, frost: 0.85 },
    { y: 325, dx: 176, dy: -132, len: 54, d: 34, frost: 0.85 },
    { y: 245, dx: -148, dy: -115, len: 48, d: 28, frost: 0.95 },
    { y: 238, dx: 148, dy: -118, len: 48, d: 28, frost: 0.95 },
    { y: 162, dx: -102, dy: -88, len: 40, d: 22, frost: 1.05 },
    { y: 156, dx: 102, dy: -90, len: 40, d: 22, frost: 1.05 },
    { y: 96, dx: -56, dy: -54, len: 32, d: 16, frost: 1.15 },
    { y: 92, dx: 56, dy: -56, len: 32, d: 16, frost: 1.15 }
  ];

  lateralTwigs.forEach((tw) => {
    drawNeedleTwig(cx, tw.y, cx + tw.dx, tw.y + tw.dy, tw.len, tw.d, tw.frost);
  });

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { colorMap, bumpMap };
}

/**
 * Curved 3D crossed-arch pine bough cluster carrier for the feathered pine-needle texture:
 * combines an arched main spray + gentle upward V-volume side layers so branches look lush
 * and volumetric from every viewing angle (horizontal, overhead, and close-up!).
 */
function createFeatheredBoughClusterGeo() {
  const buildCurvedCard = (width, length, droopAmp, cupY, tiltRoll) => {
    const geo = new THREE.PlaneGeometry(width, length, 4, 6);
    // Align UV bottom (v=0) at stem base (z=0), UV top (v=1) at outer tip (z=length)
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, length * 0.5);

    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const zFrac = THREE.MathUtils.clamp(z / length, 0, 1);
      const xNorm = x / (width * 0.5);

      // Natural spruce arch: lifts gently out of trunk, droops gracefully, flicks delicately up at the tip
      const archY =
        Math.sin(zFrac * Math.PI * 0.82) * 0.08 -
        Math.pow(zFrac, 1.85) * droopAmp +
        Math.pow(zFrac, 3.8) * (droopAmp * 0.32);
      const cup = (1.0 - xNorm * xNorm) * cupY * Math.sin(zFrac * Math.PI);
      pos.setXYZ(i, x, archY + cup + x * tiltRoll, z);

      // Flip V so stem base (z=0) maps to bottom of canvas (v=0) and tip (z=length) to top (v=1)
      uv.setY(i, zFrac);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const upperSpray = buildCurvedCard(1.26, 1.48, 0.22, 0.11, 0.0);
  const lowerSpray = buildCurvedCard(1.12, 1.34, 0.34, -0.06, 0.09);
  lowerSpray.translate(0, -0.07, 0.05);
  const crossSpray = buildCurvedCard(1.0, 1.28, 0.19, 0.05, -0.36);
  crossSpray.translate(0, 0.04, 0.04);

  const parts = [upperSpray, lowerSpray, crossSpray];
  let totalVerts = 0;
  let totalIdx = 0;
  parts.forEach((p) => {
    totalVerts += p.attributes.position.count;
    totalIdx += p.index.count;
  });

  const mergedPos = new Float32Array(totalVerts * 3);
  const mergedNorm = new Float32Array(totalVerts * 3);
  const mergedUv = new Float32Array(totalVerts * 2);
  const mergedIdx = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  parts.forEach((p) => {
    mergedPos.set(p.attributes.position.array, vOff * 3);
    mergedNorm.set(p.attributes.normal.array, vOff * 3);
    mergedUv.set(p.attributes.uv.array, vOff * 2);
    const idx = p.index.array;
    for (let k = 0; k < idx.length; k++) mergedIdx[iOff + k] = idx[k] + vOff;
    vOff += p.attributes.position.count;
    iOff += idx.length;
    p.dispose();
  });

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(mergedUv, 2));
  merged.setIndex(new THREE.BufferAttribute(mergedIdx, 1));
  return merged;
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uIntro;
  uniform float uPixelRatio;

  attribute vec3 aNebulaPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aDelay;
  attribute float aKind;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vTwinkle;

  float smootherstep(float edge0, float edge1, float x) {
    float t = clamp((x - edge0) / max(0.0001, edge1 - edge0), 0.0, 1.0);
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  }

  void main() {
    float spread = 0.32;
    float start = aDelay * spread;
    float end = start + (1.0 - spread);
    float m = smootherstep(start, end, uMorph);

    vec3 treePos = position;
    float swayAmp = (0.01 + 0.02 * aDelay) * (1.0 - m);
    treePos.x += sin(uTime * 0.85 + aPhase + position.y * 0.9) * swayAmp;
    treePos.z += cos(uTime * 0.72 + aPhase + position.y * 0.75) * swayAmp;

    float driftAngle = uTime * (0.055 + 0.015 * fract(aPhase)) * m;
    float cd = cos(driftAngle);
    float sd = sin(driftAngle);
    vec3 nebPos = vec3(
      aNebulaPos.x * cd - aNebulaPos.z * sd,
      aNebulaPos.y + sin(uTime * 0.5 + aPhase) * 0.1 * m,
      aNebulaPos.x * sd + aNebulaPos.z * cd
    );

    vec3 pos = mix(treePos, nebPos, m);
    float arc = sin(m * 3.14159265);
    float swirlAngle = arc * (1.7 + 0.55 * aDelay);
    float cs = cos(swirlAngle);
    float ss = sin(swirlAngle);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;
    pos.y += arc * (0.42 + 0.25 * sin(aPhase));

    float introReveal = smootherstep(aDelay * 0.55, aDelay * 0.55 + 0.45, uIntro);
    pos.y -= (1.0 - introReveal) * 0.32;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkleSpeed = mix(1.2, 2.9, aKind);
    float twinkle = 0.64 + 0.36 * sin(uTime * twinkleSpeed + aPhase * 6.2831);
    float sparklePeak = pow(max(0.0, sin(uTime * 2.1 + aPhase * 13.0)), 7.0) * 0.6 * aKind;
    vTwinkle = twinkle + sparklePeak;

    float depthScale = 220.0 / max(1.6, -mvPosition.z);
    // Delicate pinpoint frost sparkles on tree in daytime -> lush radiant Milky Way stardust at night!
    float morphSizeBoost = mix(0.68, 1.24, m);
    gl_PointSize = clamp(aSize * depthScale * uPixelRatio * morphSizeBoost * (0.86 + 0.24 * vTwinkle), 1.2, 32.0);

    vec3 galaxyGold = vec3(1.0, 0.88, 0.66);
    vColor = mix(aColor, galaxyGold, m * (0.48 + 0.26 * aKind) + sparklePeak * 0.28);
    // Keep daytime particle veil subtle so crisp emerald feathered needles take center stage!
    vAlpha = introReveal * mix(0.42 + 0.32 * aKind, 0.95, m);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uMorph;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float dayShape = smoothstep(0.5, 0.14, d);
    vec3 dayColor = vColor * (0.9 + 0.2 * vTwinkle);

    float core = exp(-d * d * 46.0);
    float halo = exp(-d * d * 9.5) * 0.54;
    float nightShape = (core * 1.2 + halo) * smoothstep(0.5, 0.14, d);
    vec3 nightColor = vColor * (1.08 + 0.65 * vTwinkle) + vec3(1.0, 0.96, 0.86) * core * 0.62;

    float nightMix = smoothstep(0.16, 0.84, uMorph);
    vec3 finalColor = mix(dayColor, nightColor, nightMix);
    float shapeAlpha = mix(dayShape * 0.78, clamp(nightShape, 0.0, 1.0), nightMix);
    float alpha = clamp(shapeAlpha * vAlpha, 0.0, 1.0);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export class StardustTree {
  constructor() {
    this.group = new THREE.Group();
    this.dummy = new THREE.Object3D();
    this.disposables = [];

    this._buildFeatheredFoliage();
    this._buildParticles();
  }

  _buildFeatheredFoliage() {
    const baseY = TREE_METRICS.baseY;

    // 1. Sculpted dark pine bark trunk with realistic roughness (casts real shadows onto the snow!)
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.23, TREE_METRICS.height * 0.72, 14);
    trunkGeo.translate(0, TREE_METRICS.height * 0.36, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x35241b,
      roughness: 0.94,
      metalness: 0.03
    });
    this.trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
    this.trunkMesh.position.y = baseY + 0.04;
    this.trunkMesh.castShadow = true;
    this.trunkMesh.receiveShadow = true;
    this.group.add(this.trunkMesh);

    // 2. Dark deep-emerald core shadow volume tucked strictly INSIDE the feathered boughs (never pokes out!)
    const coreGeo = new THREE.ConeGeometry(TREE_METRICS.baseRadius * 0.48, TREE_METRICS.height * 0.76, 16, 8);
    coreGeo.translate(0, TREE_METRICS.height * 0.56, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x041f14,
      roughness: 0.95,
      metalness: 0.0
    });
    this.coreShadowMesh = new THREE.Mesh(coreGeo, coreMat);
    this.coreShadowMesh.position.y = baseY;
    this.coreShadowMesh.castShadow = true;
    this.group.add(this.coreShadowMesh);

    // 3. 480 Lush Feathered Pine-Needle Bough Clusters (real painted needles + frost tips + cast & receive shadows!)
    const { colorMap, bumpMap } = createPineSprigTextures();
    const boughGeo = createFeatheredBoughClusterGeo();
    const boughMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      bumpMap,
      bumpScale: 0.025,
      alphaTest: 0.24,
      roughness: 0.74,
      metalness: 0.04,
      side: THREE.DoubleSide
    });

    this.boughSlots = [];
    const totalBoughs = 480;
    for (let i = 0; i < totalBoughs; i++) {
      const frac = i / (totalBoughs - 1);
      const tNorm = 0.15 + Math.pow(frac, 0.85) * 0.835; // Raised cleanly above terrace gifts & reindeer!
      const y = baseY + tNorm * TREE_METRICS.height;
      const angle = i * TREE_METRICS.goldenAngle + (Math.random() - 0.5) * 0.24;
      const tierR = getTreeRadiusAt(tNorm, angle);

      const isInnerFill = i % 3 === 0;
      const lengthFactor = isInnerFill ? 0.74 + Math.random() * 0.14 : 0.98 + Math.random() * 0.14;
      // Smoothly taper ONLY the upper 20% crown into a slender alpine spire beneath the topper star!
      const tipTaper = 1.0 - THREE.MathUtils.smoothstep(tNorm, 0.78, 0.99);
      const targetLen = Math.max(0.06, tierR * lengthFactor * (0.28 + 0.72 * tipTaper));
      const scaleZ = targetLen / 1.48;
      const scaleX = scaleZ * (1.0 + (1.0 - tNorm) * 0.26);
      const scaleY = (0.48 + 0.52 * tipTaper) * (0.94 + Math.random() * 0.24);

      const pitchX = THREE.MathUtils.lerp(0.14, -0.34, tNorm) + (Math.random() - 0.5) * 0.18;
      const rollZ = (Math.random() - 0.5) * 0.28;

      this.boughSlots.push({
        pos: new THREE.Vector3(
          Math.cos(angle) * 0.04,
          y + (Math.random() - 0.5) * 0.06,
          Math.sin(angle) * 0.04
        ),
        rotY: -angle + Math.PI / 2,
        pitchX,
        rollZ,
        scale: new THREE.Vector3(scaleX, scaleY, scaleZ),
        delay: THREE.MathUtils.clamp(tNorm * 0.84 + Math.random() * 0.1, 0, 1),
        phase: Math.random() * Math.PI * 2
      });
    }

    this.boughMesh = new THREE.InstancedMesh(boughGeo, boughMat, this.boughSlots.length);
    this.boughMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boughMesh.castShadow = true;
    this.boughMesh.receiveShadow = true;
    this.group.add(this.boughMesh);

    this.disposables.push(
      trunkGeo,
      trunkMat,
      coreGeo,
      coreMat,
      colorMap,
      bumpMap,
      boughGeo,
      boughMat
    );
  }

  _buildParticles() {
    const count = TREE_METRICS.particleCount;
    const positions = new Float32Array(count * 3);
    const nebulaPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const delays = new Float32Array(count);
    const kinds = new Float32Array(count);

    const cEmeraldDeep = new THREE.Color(PALETTE.emeraldDeep);
    const cEmeraldMid = new THREE.Color(PALETTE.emeraldMid);
    const cEmeraldGlow = new THREE.Color(PALETTE.emeraldGlow);
    const cSnowWhite = new THREE.Color(0xf6faff);
    const cWarmWhite = new THREE.Color(0xfff4e0);
    const cRuby = new THREE.Color(0xb81a36);
    const cCrimson = new THREE.Color(0xdc2f4d);
    const tempColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const roleRand = Math.random();

      const h = 0.13 + Math.pow(Math.random(), 1.12) * 0.87;
      const y = TREE_METRICS.baseY + h * TREE_METRICS.height;

      let tx = 0;
      let ty = y;
      let tz = 0;
      let size = 0.055;
      let kind = 0.3;

      if (roleRand < 0.52) {
        const angle = Math.random() * Math.PI * 2;
        const maxR = getTreeRadiusAt(h, angle);
        const radialFrac = 0.56 + 0.44 * Math.pow(Math.random(), 0.55);
        const r = maxR * radialFrac;
        const droop = getBoughDroop(h, Math.min(1, radialFrac));

        tx = Math.cos(angle) * r;
        ty = y - droop + (Math.random() - 0.5) * 0.09;
        tz = Math.sin(angle) * r;

        tempColor.copy(cEmeraldDeep).lerp(cEmeraldMid, radialFrac * 0.72 + Math.random() * 0.28);
        if (radialFrac > 0.84) tempColor.lerp(cEmeraldGlow, (radialFrac - 0.84) * 2.6);
        size = 0.048 + Math.random() * 0.048;
        kind = 0.2;
      } else if (roleRand < 0.84) {
        const angle = Math.random() * Math.PI * 2;
        const maxR = getTreeRadiusAt(h, angle);
        const radialFrac = 0.78 + Math.random() * 0.24;
        const r = maxR * radialFrac;
        const droop = getBoughDroop(h, Math.min(1, radialFrac));

        tx = Math.cos(angle) * r;
        ty = y - droop + 0.03 + (Math.random() - 0.5) * 0.1;
        tz = Math.sin(angle) * r;

        tempColor.copy(cSnowWhite).lerp(cWarmWhite, Math.random() * 0.35);
        size = 0.048 + Math.random() * 0.056;
        kind = 0.88;
      } else if (roleRand < 0.94) {
        const angle = Math.random() * Math.PI * 2;
        const maxR = getTreeRadiusAt(h, angle);
        const radialFrac = 0.76 + Math.random() * 0.24;
        const r = maxR * radialFrac;
        tx = Math.cos(angle) * r;
        ty = y - getBoughDroop(h, radialFrac) + (Math.random() - 0.5) * 0.08;
        tz = Math.sin(angle) * r;

        tempColor.copy(cRuby).lerp(cCrimson, Math.random() * 0.5);
        size = 0.058 + Math.random() * 0.05;
        kind = 0.78;
      } else {
        const angle = Math.random() * Math.PI * 2;
        const maxR = getTreeRadiusAt(h, angle);
        const r = maxR + 0.08 + Math.random() * 0.34;
        tx = Math.cos(angle) * r;
        ty = y - getBoughDroop(h, 1.0) + (Math.random() - 0.5) * 0.14;
        tz = Math.sin(angle) * r;

        tempColor.copy(cSnowWhite);
        size = 0.042 + Math.random() * 0.048;
        kind = 1.0;
      }

      positions[i3] = tx;
      positions[i3 + 1] = ty;
      positions[i3 + 2] = tz;

      // Crisp twin-arm Milky Way spiral ribbon in Starry Night Nebula state
      const isCoreArm = i % 5 !== 0;
      const arm = i % 2;
      const u = Math.pow(Math.random(), 0.72);
      const ribbonRadius = 1.6 + u * 8.6;
      const gAng = (Math.random() + Math.random() + Math.random() - 1.5) * (isCoreArm ? 0.19 : 0.65);
      const gHeight = (Math.random() + Math.random() + Math.random() - 1.5) * (isCoreArm ? 0.24 : 0.85);
      const spiralTheta = arm * Math.PI + ribbonRadius * 0.66 + gAng;

      const flatX = Math.cos(spiralTheta) * ribbonRadius;
      const flatZ = Math.sin(spiralTheta) * ribbonRadius;
      const tilt = 0.44;
      nebulaPositions[i3] = flatX;
      nebulaPositions[i3 + 1] = 2.45 + flatZ * Math.sin(tilt) + gHeight * (0.65 + u * 0.45);
      nebulaPositions[i3 + 2] = flatZ * Math.cos(tilt);

      colors[i3] = tempColor.r;
      colors[i3 + 1] = tempColor.g;
      colors[i3 + 2] = tempColor.b;

      sizes[i] = size;
      phases[i] = Math.random() * Math.PI * 2;
      delays[i] = THREE.MathUtils.clamp(((h - 0.13) / 0.87) * 0.85 + Math.random() * 0.15, 0, 1);
      kinds[i] = kind;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPositions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    this.geometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
    this.geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uIntro: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    this.disposables.push(this.geometry, this.material);
  }

  update(elapsed, morphProgress, introProgress) {
    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uMorph.value = morphProgress;
    this.material.uniforms.uIntro.value = introProgress;

    // Inner trunk & shadow cone vanish cleanly early (0.04 -> 0.30) so no bare dark core ever shows mid-bloom!
    const coreDissolve = Math.max(0.0001, (1.0 - THREE.MathUtils.smoothstep(morphProgress, 0.04, 0.30)) * introProgress);
    this.trunkMesh.scale.setScalar(coreDissolve);
    this.trunkMesh.visible = coreDissolve > 0.01;
    this.coreShadowMesh.scale.setScalar(coreDissolve);
    this.coreShadowMesh.visible = coreDissolve > 0.01;

    const dummy = this.dummy;
    // Boughs blossom outward & dissolve into pure stardust cleanly between 0% and 54% openness,
    // leaving a breathtaking stardust spiral across 50%-100% (ZERO skinny green pole mid-transition!)
    const hideAllBoughs = morphProgress > 0.56;
    this.boughMesh.visible = !hideAllBoughs;

    if (!hideAllBoughs) {
      const boughMorph = THREE.MathUtils.clamp(morphProgress / 0.56, 0, 1);
      for (let i = 0; i < this.boughSlots.length; i++) {
        const b = this.boughSlots[i];
        const m = computeWaveMorph(boughMorph, b.delay, 0.28);
        const dissolve = Math.max(0.0001, Math.pow(Math.max(0, 1.0 - m), 1.35) * introProgress);
        const breeze = Math.sin(elapsed * 1.05 + b.phase) * 0.022;

        // Lift & swirl pine boughs gracefully outward along their radial direction as they dissolve into gold dust
        const radialAng = -b.rotY + Math.PI * 0.5;
        const outward = Math.pow(m, 1.35) * 2.65;
        const swirlAng = radialAng + m * 1.45;
        dummy.position.set(
          b.pos.x + Math.cos(swirlAng) * outward,
          b.pos.y + m * 1.35,
          b.pos.z + Math.sin(swirlAng) * outward
        );
        dummy.rotation.set(b.pitchX + breeze - m * 0.55, b.rotY + m * 1.55, b.rollZ + m * 0.35);
        dummy.scale.set(b.scale.x * dissolve, b.scale.y * dissolve, b.scale.z * dissolve);
        dummy.updateMatrix();
        this.boughMesh.setMatrixAt(i, dummy.matrix);
      }
      this.boughMesh.instanceMatrix.needsUpdate = true;
    }
  }

  onResize() {
    this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  dispose() {
    this.disposables.forEach((d) => {
      if (d && typeof d.dispose === 'function') d.dispose();
    });
  }
}
