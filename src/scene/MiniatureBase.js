import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { PALETTE, TREE_METRICS } from '../config/theme.js';

/**
 * Seamless Unified Alpine Mirror-Ice Lake Shader (Linear HDR compatible).
 * Vibrant crystal cerulean sky-mirror in Golden Daytime -> velvety obsidian starry mirror at Night.
 */
const IceMirrorShader = {
  name: 'IceMirrorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uMorph: { value: 0 }
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vMirrorUv;
    varying vec3 vWorldPos;

    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPosition.xyz;
      vMirrorUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uMorph;

    varying vec4 vMirrorUv;
    varying vec3 vWorldPos;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = p * 2.08 + vec2(1.9, -1.4);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      float dist = length(vWorldPos.xz);
      float angle = atan(vWorldPos.z, vWorldPos.x);
      // Matches WinterWorld.js getShoreRadius(angle) exactly for organic snow-feathered shoreline blending!
      float shoreR = 9.1 + cos(angle * 2.0) * 0.85 + sin(angle * 3.0 + 0.5) * 0.62 + cos(angle * 5.0 - 1.1) * 0.32;

      float horizonFade = 1.0 - smoothstep(shoreR + 0.6, shoreR + 2.8, dist);
      if (horizonFade <= 0.002) discard;

      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float ndotv = clamp(viewDir.y, 0.0, 1.0);
      float fresnel = pow(1.0 - ndotv, 2.2);

      // Authentic matte-satin frosted village skating-pond surface (Reference Image 1!):
      // Layered cloudy ice frost, gentle wind-dusted snow patches & fine crystalline skating scuffs
      float frostMacro = fbm(vWorldPos.xz * 0.24 + vec2(3.1, -1.7));
      float frostCloud = fbm(vWorldPos.xz * 0.68 + vec2(-2.2, 4.5));
      float frostGrain = noise(vWorldPos.xz * 3.8) * 0.6 + noise(vWorldPos.xz * 9.2) * 0.4;
      // Subtle circular skate-rink frost swirl sheen
      float rinkSwirl = noise(vec2(angle * 3.5, dist * 0.85 + frostMacro * 1.4));

      // Soft feathered snowdrift lip along both the outer pond shoreline AND central stone plaza edge
      float distToShore = shoreR - dist;
      float shoreSnow = smoothstep(2.35, -0.25, distToShore + (frostMacro - 0.5) * 1.55);
      float plazaFrost = smoothstep(4.9, 3.92, dist) * (0.45 + 0.55 * frostCloud);

      // Silky 21-tap overlapping concentric frosted-ice blur on 256x256 buffer:
      // Every tap overlaps within ~1.8 texels so bright cottage windows & stardust melt into
      // creamy, continuous frosted pools of light (ZERO separated ghost dots, ZERO sharp mirror!)
      vec4 projUv = vMirrorUv;
      vec2 frostJitter = (vec2(frostCloud, frostGrain) - 0.5) * 0.0055 * projUv.w;
      projUv.xy += frostJitter;

      float r1 = (0.0044 + frostMacro * 0.0018) * projUv.w;
      float r2 = r1 * 2.0;
      float r3 = r1 * 3.1;

      vec3 refl = texture2DProj(tDiffuse, projUv).rgb * 0.12;
      // Inner ring (4 cardinal taps)
      refl += (
        texture2DProj(tDiffuse, projUv + vec4( r1,  0.0, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-r1,  0.0, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( 0.0,  r1, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( 0.0, -r1, 0.0, 0.0)).rgb
      ) * 0.075;
      // Mid ring (8 taps every 45 deg)
      float d2 = r2 * 0.7071;
      refl += (
        texture2DProj(tDiffuse, projUv + vec4( r2,  0.0, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-r2,  0.0, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( 0.0,  r2, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( 0.0, -r2, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( d2,  d2, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-d2,  d2, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( d2, -d2, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-d2, -d2, 0.0, 0.0)).rgb
      ) * 0.0425;
      // Outer ring (8 taps rotated 22.5 deg for smooth isotropic frosted scatter)
      float c3 = r3 * 0.9239;
      float s3 = r3 * 0.3827;
      refl += (
        texture2DProj(tDiffuse, projUv + vec4( c3,  s3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-c3,  s3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( c3, -s3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-c3, -s3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( s3,  c3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-s3,  c3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4( s3, -c3, 0.0, 0.0)).rgb +
        texture2DProj(tDiffuse, projUv + vec4(-s3, -c3, 0.0, 0.0)).rgb
      ) * 0.03;

      // Soft HDR highlight roll-off so pinpoint stars/windows become gentle velvety frosted glows
      refl = refl / (vec3(1.0) + refl * 0.38);

      // Exact Reference Image 1 Matte-Satin Frosted Skating Pond Palette:
      // Cool dusty periwinkle-slate frosted ice nestled inside warmer velvety rose-blush snow banks!
      float frostTone = clamp(frostMacro * 0.45 + frostCloud * 0.35 + rinkSwirl * 0.20, 0.0, 1.0);
      vec3 dayIceCenter = mix(vec3(0.39, 0.44, 0.56), vec3(0.55, 0.54, 0.65), frostTone);
      dayIceCenter = mix(dayIceCenter, vec3(0.73, 0.56, 0.63), plazaFrost * 0.32);
      vec3 dayShoreSnow = vec3(0.74, 0.55, 0.62); // Exact tonal match to WinterWorld daySnowMid!
      vec3 dayIceBase = mix(dayIceCenter, dayShoreSnow, shoreSnow * 0.90);

      vec3 nightIceCenter = mix(vec3(0.044, 0.058, 0.114), vec3(0.084, 0.100, 0.172), frostTone);
      nightIceCenter = mix(nightIceCenter, vec3(0.092, 0.112, 0.195), plazaFrost * 0.30);
      vec3 nightShoreSnow = vec3(0.056, 0.072, 0.145);
      vec3 nightIceBase = mix(nightIceCenter, nightShoreSnow, shoreSnow * 0.88);

      vec3 iceBase = mix(dayIceBase, nightIceBase, uMorph);

      // Soft, restrained frosted-ice reflection (subtle 10-22% satin sheen in Day; dreamy 18-34% glow in Night!)
      // Thicker frost clouds & powdery snowy shores naturally dampen reflection down to matte snow!
      float dayRefl = mix(0.10, 0.22, fresnel) * (1.0 - frostCloud * 0.36);
      float nightRefl = mix(0.18, 0.34, fresnel) * (1.0 - frostCloud * 0.28);
      float reflStrength = mix(dayRefl, nightRefl, uMorph);
      reflStrength *= (1.0 - shoreSnow * 0.95) * (1.0 - plazaFrost * 0.55);

      // Gentle frosty micro-sparkle catching warm sunset blush or cool moonlit starlight
      float frostSheen = smoothstep(0.64, 0.96, frostGrain) * (0.045 + 0.065 * fresnel) * (1.0 - shoreSnow * 0.4);
      vec3 sheenTint = mix(vec3(0.94, 0.78, 0.76), vec3(0.72, 0.82, 0.98), uMorph);

      vec3 finalColor = mix(iceBase, refl * mix(0.84, 0.88, uMorph), reflStrength) + sheenTint * frostSheen;
      float alpha = clamp((0.96 + fresnel * 0.04) * horizonFade, 0.0, 0.99);
      gl_FragColor = vec4(finalColor, alpha);
    }
  `
};

const snowVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uFloorY;

  attribute float aSize;
  attribute float aSpeed;
  attribute float aDrift;
  attribute float aPhase;

  varying float vAlpha;

  void main() {
    vec3 p = position;
    float heightSpan = 12.6;
    float yTop = 9.6;
    float fallen = mod((yTop - p.y) + uTime * aSpeed, heightSpan);
    p.y = yTop - fallen;

    p.x += sin(uTime * 0.44 + aPhase + p.y * 0.35) * aDrift;
    p.z += cos(uTime * 0.38 + aPhase * 1.3 + p.y * 0.3) * aDrift;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float depth = max(1.8, -mvPos.z);
    gl_PointSize = clamp(aSize * (175.0 / depth) * uPixelRatio, 2.2, 28.0);

    float fadeTop = smoothstep(9.6, 7.2, p.y);
    float fadeFloor = smoothstep(uFloorY - 0.05, uFloorY + 0.85, p.y);
    float nearSoften = smoothstep(1.8, 5.2, depth);
    vAlpha = fadeTop * fadeFloor * (0.36 + 0.56 * nearSoften);
  }
`;

const snowFragmentShader = /* glsl */ `
  uniform float uMorph;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float dayShape = smoothstep(0.5, 0.12, d);
    vec3 dayFlake = mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 1.0, 1.0), smoothstep(0.42, 0.14, d));
    float dayAlpha = dayShape * vAlpha * 1.15;

    float nightShape = smoothstep(0.5, 0.06, d);
    vec3 nightFlake = mix(vec3(0.70, 0.80, 0.95), vec3(0.94, 0.96, 1.0), smoothstep(0.4, 0.1, d));
    float nightAlpha = nightShape * vAlpha * 0.68;

    vec3 snowColor = mix(dayFlake, nightFlake, uMorph);
    float alpha = clamp(mix(dayAlpha, nightAlpha, uMorph), 0.0, 0.95);
    gl_FragColor = vec4(snowColor, alpha);
  }
`;

/**
 * Generates luxury holiday wrapping-paper textures (velvet pinstripe, midnight stars, ivory weave, gold satin)
 * so foreground gift boxes look bespoke & haute-couture up close!
 */
function createGiftPaperTexture(style) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (style === 'crimson-foil') {
    ctx.fillStyle = '#8F162A';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(232, 198, 130, 0.38)';
    ctx.lineWidth = 3;
    for (let x = -256; x < 512; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 256, 256);
      ctx.stroke();
    }
  } else if (style === 'sapphire-stars') {
    ctx.fillStyle = '#182C4A';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(240, 212, 152, 0.68)';
    for (let y = 16; y < 256; y += 36) {
      for (let x = 16; x < 256; x += 36) {
        const ox = x + ((y / 36) % 2) * 18;
        ctx.beginPath();
        ctx.arc(ox % 256, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style === 'ivory-linen') {
    ctx.fillStyle = '#EFE6D8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(180, 152, 110, 0.16)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
  } else {
    // Brushed champagne gold foil
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#D4B06C');
    g.addColorStop(0.5, '#EAD098');
    g.addColorStop(1, '#B8914B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds a graceful, organic sculpted Champagne-Gold Crystal Reindeer with curved anatomical spline body,
 * articulated legs, sculpted head & ears, and sweeping multi-tine antlers.
 */
function createSculptedGoldenReindeer(material) {
  const deer = new THREE.Group();
  const geos = [];

  const bodyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.36, -0.23),
    new THREE.Vector3(0, 0.38, -0.04),
    new THREE.Vector3(0, 0.43, 0.15),
    new THREE.Vector3(0, 0.58, 0.23),
    new THREE.Vector3(0, 0.72, 0.26)
  ]);
  const spineGeo = new THREE.TubeGeometry(bodyCurve, 26, 0.09, 14, false);
  const sPos = spineGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const ringIdx = Math.floor(i / 15);
    const t = ringIdx / 26;
    const center = bodyCurve.getPoint(t);
    const dx = sPos.getX(i) - center.x;
    const dy = sPos.getY(i) - center.y;
    const dz = sPos.getZ(i) - center.z;
    let rScale = 1.0;
    if (t < 0.25) rScale = THREE.MathUtils.lerp(0.68, 1.12, t / 0.25);
    else if (t < 0.55) rScale = THREE.MathUtils.lerp(1.12, 1.24, (t - 0.25) / 0.3);
    else rScale = THREE.MathUtils.lerp(1.24, 0.48, (t - 0.55) / 0.45);
    sPos.setXYZ(i, center.x + dx * rScale * 0.92, center.y + dy * rScale * 1.1, center.z + dz * rScale);
  }
  spineGeo.computeVertexNormals();
  geos.push(spineGeo);
  const spineMesh = new THREE.Mesh(spineGeo, material);
  spineMesh.castShadow = true;
  deer.add(spineMesh);

  const rumpGeo = new THREE.SphereGeometry(0.075, 14, 12);
  rumpGeo.scale(0.95, 1.06, 1.18);
  const rump = new THREE.Mesh(rumpGeo, material);
  rump.position.set(0, 0.36, -0.23);
  rump.castShadow = true;
  deer.add(rump);
  geos.push(rumpGeo);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.39, -0.29),
    new THREE.Vector3(0, 0.43, -0.34),
    new THREE.Vector3(0, 0.46, -0.36)
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 8, 0.019, 8, false);
  deer.add(new THREE.Mesh(tailGeo, material));
  geos.push(tailGeo);

  const headPts = [
    new THREE.Vector2(0.0001, -0.095),
    new THREE.Vector2(0.024, -0.085),
    new THREE.Vector2(0.04, -0.02),
    new THREE.Vector2(0.062, 0.048),
    new THREE.Vector2(0.05, 0.1),
    new THREE.Vector2(0.0001, 0.115)
  ];
  const headGeo = new THREE.LatheGeometry(headPts, 16);
  headGeo.rotateX(-Math.PI * 0.42);
  const head = new THREE.Mesh(headGeo, material);
  head.position.set(0, 0.75, 0.31);
  head.castShadow = true;
  deer.add(head);
  geos.push(headGeo);

  const earGeo = new THREE.SphereGeometry(0.03, 10, 8);
  earGeo.scale(0.45, 1.5, 0.7);
  geos.push(earGeo);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, material);
    ear.position.set(side * 0.044, 0.79, 0.25);
    ear.rotation.set(-0.3, side * 0.25, side * -0.58);
    deer.add(ear);
  });

  const legSpecs = [
    [new THREE.Vector3(-0.052, 0.39, 0.15), new THREE.Vector3(-0.056, 0.21, 0.18), new THREE.Vector3(-0.052, 0.01, 0.2)],
    [new THREE.Vector3(0.052, 0.39, 0.14), new THREE.Vector3(0.054, 0.21, 0.12), new THREE.Vector3(0.05, 0.01, 0.11)],
    [new THREE.Vector3(-0.056, 0.36, -0.19), new THREE.Vector3(-0.058, 0.2, -0.25), new THREE.Vector3(-0.052, 0.01, -0.22)],
    [new THREE.Vector3(0.056, 0.36, -0.18), new THREE.Vector3(0.058, 0.2, -0.22), new THREE.Vector3(0.052, 0.01, -0.16)]
  ];
  legSpecs.forEach((pts) => {
    const legCurve = new THREE.CatmullRomCurve3(pts);
    const legGeo = new THREE.TubeGeometry(legCurve, 12, 0.017, 8, false);
    const lp = legGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const t = Math.floor(i / 9) / 12;
      const c = legCurve.getPoint(t);
      const scale = THREE.MathUtils.lerp(1.6, 0.72, t);
      lp.setXYZ(i, c.x + (lp.getX(i) - c.x) * scale, c.y + (lp.getY(i) - c.y) * scale, c.z + (lp.getZ(i) - c.z) * scale);
    }
    legGeo.computeVertexNormals();
    geos.push(legGeo);
    const legMesh = new THREE.Mesh(legGeo, material);
    legMesh.castShadow = true;
    deer.add(legMesh);
  });

  [-1, 1].forEach((side) => {
    const mainBeam = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.025, 0.79, 0.26),
      new THREE.Vector3(side * 0.072, 0.9, 0.23),
      new THREE.Vector3(side * 0.132, 1.0, 0.27),
      new THREE.Vector3(side * 0.165, 1.08, 0.35)
    ]);
    const beamGeo = new THREE.TubeGeometry(mainBeam, 12, 0.0085, 7, false);
    deer.add(new THREE.Mesh(beamGeo, material));
    geos.push(beamGeo);

    const tine1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.072, 0.9, 0.23),
      new THREE.Vector3(side * 0.098, 0.95, 0.33),
      new THREE.Vector3(side * 0.092, 1.0, 0.38)
    ]);
    const tine1Geo = new THREE.TubeGeometry(tine1, 8, 0.006, 6, false);
    deer.add(new THREE.Mesh(tine1Geo, material));
    geos.push(tine1Geo);

    const tine2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.122, 0.98, 0.26),
      new THREE.Vector3(side * 0.175, 1.03, 0.23)
    ]);
    const tine2Geo = new THREE.TubeGeometry(tine2, 6, 0.0055, 6, false);
    deer.add(new THREE.Mesh(tine2Geo, material));
    geos.push(tine2Geo);
  });

  return { deer, geos };
}

export class MiniatureBase {
  constructor() {
    this.group = new THREE.Group();
    this.dioramaGroup = new THREE.Group();
    this.group.add(this.dioramaGroup);
    this.disposables = [];

    this._buildInfiniteIceMirrorFloor();
    this._buildLuxurySnowTerracePlaza();
    this._buildGiftBoxes();
    this._buildGoldenReindeer();
    this._buildFallingSnow();
  }

  _buildInfiniteIceMirrorFloor() {
    const floorGeo = new THREE.CircleGeometry(14.5, 128);
    // Soft low-res frosted reflection buffer + overlapping 21-tap blur = silky creamy frosted ice sheen!
    const texW = 256;
    const texH = 256;

    this.iceMirrorFloor = new Reflector(floorGeo, {
      shader: IceMirrorShader,
      color: 0x162438,
      textureWidth: texW,
      textureHeight: texH,
      clipBias: 0.002,
      multisample: 0
    });

    this.iceMirrorFloor.material.transparent = true;
    this.iceMirrorFloor.material.depthWrite = false;
    this.iceMirrorFloor.rotation.x = -Math.PI / 2;
    this.iceMirrorFloor.position.y = TREE_METRICS.baseY;
    this.iceMirrorFloor.renderOrder = -1;

    this.group.add(this.iceMirrorFloor);
    this.disposables.push(floorGeo);
  }

  _buildLuxurySnowTerracePlaza() {
    // Replaces flat white paper pancake with an architectural Stepped Frosted-Stone & Snow Terrace!
    // Receives real soft cast shadows from the tree, gifts, and sculpted golden reindeer!
    const baseY = TREE_METRICS.baseY;

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x626f8f,
      roughness: 0.78,
      metalness: 0.06
    });
    const goldInlayMat = new THREE.MeshStandardMaterial({
      color: PALETTE.champagneGold,
      metalness: 0.94,
      roughness: 0.2
    });
    this.snowTerraceMat = new THREE.MeshStandardMaterial({
      color: 0xe6d2da, // Warm rose-blush snow harmonizing with the Village of Dreams valley!
      roughness: 0.84,
      metalness: 0.02
    });
    this.bollardGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffe8bf,
      emissive: 0xffa445,
      emissiveIntensity: 0.9,
      roughness: 0.2
    });

    // 1. Lower beveled pale-stone terrace step anchored cleanly into the mirror ice lake
    const lowerStepGeo = new THREE.CylinderGeometry(3.85, 4.02, 0.16, 72);
    const lowerStep = new THREE.Mesh(lowerStepGeo, stoneMat);
    lowerStep.position.y = baseY + 0.06;
    lowerStep.receiveShadow = true;
    this.dioramaGroup.add(lowerStep);

    // 2. Upper stone ring with delicate champagne-gold architectural inlay trim
    const upperStepGeo = new THREE.CylinderGeometry(3.52, 3.64, 0.16, 72);
    const upperStep = new THREE.Mesh(upperStepGeo, stoneMat);
    upperStep.position.y = baseY + 0.19;
    upperStep.receiveShadow = true;
    this.dioramaGroup.add(upperStep);

    const goldRingGeo = new THREE.TorusGeometry(3.53, 0.018, 12, 96);
    const goldRing = new THREE.Mesh(goldRingGeo, goldInlayMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = baseY + 0.275;
    this.dioramaGroup.add(goldRing);

    // 3. Softly contoured 3D fresh snow blanket crowning the terrace (receives crisp soft shadows!)
    const snowGeo = new THREE.CylinderGeometry(3.42, 3.48, 0.12, 72, 6);
    const sp = snowGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const y = sp.getY(i);
      const z = sp.getZ(i);
      if (y > 0) {
        const r = Math.hypot(x, z);
        const normR = Math.min(1, r / 3.42);
        const angle = Math.atan2(z, x);
        const cushion = Math.pow(Math.max(0, 1.0 - normR * normR), 1.3) * 0.18;
        const drift = Math.sin(angle * 3.0 + normR * 4.0) * 0.025 * (1.0 - normR);
        sp.setY(i, y + cushion + drift);
      }
    }
    snowGeo.computeVertexNormals();
    const snowTop = new THREE.Mesh(snowGeo, this.snowTerraceMat);
    snowTop.position.y = baseY + 0.26;
    snowTop.receiveShadow = true;
    this.dioramaGroup.add(snowTop);

    // 4. Six petite brushed-gold & frosted-glass terrace bollard lanterns framing the plaza rim
    const bolPostGeo = new THREE.CylinderGeometry(0.032, 0.04, 0.34, 10);
    const bolGlassGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.14, 10);
    const bolCapGeo = new THREE.ConeGeometry(0.068, 0.075, 10);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.32;
      const r = 3.64;
      const bol = new THREE.Group();
      const post = new THREE.Mesh(bolPostGeo, goldInlayMat);
      post.position.y = 0.17;
      post.castShadow = true;
      bol.add(post);

      const glass = new THREE.Mesh(bolGlassGeo, this.bollardGlowMat);
      glass.position.y = 0.39;
      bol.add(glass);

      const cap = new THREE.Mesh(bolCapGeo, goldInlayMat);
      cap.position.y = 0.495;
      bol.add(cap);

      bol.position.set(Math.cos(ang) * r, baseY + 0.14, Math.sin(ang) * r);
      this.dioramaGroup.add(bol);
    }

    // 5. Subtle warm starlight medallion on the snow center during Nighttime Nebula state
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 256;
    haloCanvas.height = 256;
    const hctx = haloCanvas.getContext('2d');
    const hgrad = hctx.createRadialGradient(128, 128, 6, 128, 128, 124);
    hgrad.addColorStop(0, 'rgba(255, 224, 166, 0.72)');
    hgrad.addColorStop(0.35, 'rgba(232, 198, 130, 0.28)');
    hgrad.addColorStop(0.75, 'rgba(232, 198, 130, 0.06)');
    hgrad.addColorStop(1, 'rgba(232, 198, 130, 0)');
    hctx.fillStyle = hgrad;
    hctx.fillRect(0, 0, 256, 256);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    haloTex.colorSpace = THREE.SRGBColorSpace;
    const haloGeo = new THREE.CircleGeometry(2.6, 48);
    this.centerNightHaloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const haloMesh = new THREE.Mesh(haloGeo, this.centerNightHaloMat);
    haloMesh.rotation.x = -Math.PI / 2;
    haloMesh.position.y = baseY + 0.515;
    this.dioramaGroup.add(haloMesh);

    this.disposables.push(
      stoneMat,
      goldInlayMat,
      this.snowTerraceMat,
      this.bollardGlowMat,
      lowerStepGeo,
      upperStepGeo,
      goldRingGeo,
      snowGeo,
      bolPostGeo,
      bolGlassGeo,
      bolCapGeo,
      haloTex,
      haloGeo,
      this.centerNightHaloMat
    );
  }

  _buildGiftBoxes() {
    const baseY = TREE_METRICS.baseY + 0.34;
    const paperStyles = ['crimson-foil', 'ivory-linen', 'sapphire-stars', 'champagne-gold'];
    const giftMats = paperStyles.map((style) => {
      const map = createGiftPaperTexture(style);
      const mat = new THREE.MeshStandardMaterial({
        map,
        roughness: style === 'champagne-gold' ? 0.28 : 0.46,
        metalness: style === 'champagne-gold' ? 0.65 : 0.14
      });
      this.disposables.push(map, mat);
      return mat;
    });

    const ribbonMat = new THREE.MeshStandardMaterial({
      color: PALETTE.champagneGold,
      metalness: 0.92,
      roughness: 0.2
    });
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const cylBoxGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 26);

    // Sculpted 3D ribbon bow loop curve (replaces flat toruses!)
    const loopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.08, 0.1, 0.03),
      new THREE.Vector3(0.16, 0.08, 0),
      new THREE.Vector3(0.12, 0.01, -0.02),
      new THREE.Vector3(0, 0, 0)
    ]);
    const bowLoopGeo = new THREE.TubeGeometry(loopCurve, 16, 0.018, 6, false);
    this.disposables.push(ribbonMat, boxGeo, cylBoxGeo, bowLoopGeo);

    const placements = [
      { a: 0.18, r: 1.54, sx: 0.44, sy: 0.34, sz: 0.38, mat: 0, round: false },
      { a: 0.76, r: 1.92, sx: 0.36, sy: 0.26, sz: 0.36, mat: 1, round: true },
      { a: 1.28, r: 1.66, sx: 0.46, sy: 0.3, sz: 0.36, mat: 2, round: false },
      { a: 1.85, r: 1.88, sx: 0.36, sy: 0.4, sz: 0.36, mat: 3, round: false },
      { a: 2.38, r: 1.58, sx: 0.4, sy: 0.28, sz: 0.4, mat: 0, round: true },
      { a: 2.95, r: 1.94, sx: 0.34, sy: 0.26, sz: 0.34, mat: 1, round: false },
      { a: 3.54, r: 1.62, sx: 0.48, sy: 0.34, sz: 0.38, mat: 0, round: false },
      { a: 4.12, r: 1.9, sx: 0.34, sy: 0.3, sz: 0.34, mat: 2, round: true },
      { a: 4.72, r: 1.56, sx: 0.4, sy: 0.36, sz: 0.4, mat: 1, round: false },
      { a: 5.3, r: 1.92, sx: 0.36, sy: 0.26, sz: 0.36, mat: 0, round: false },
      { a: 5.82, r: 1.68, sx: 0.4, sy: 0.3, sz: 0.4, mat: 3, round: true }
    ];

    placements.forEach((p) => {
      const parcel = new THREE.Group();
      const body = new THREE.Mesh(p.round ? cylBoxGeo : boxGeo, giftMats[p.mat]);
      body.scale.set(p.sx, p.sy, p.sz);
      body.castShadow = true;
      body.receiveShadow = true;
      parcel.add(body);

      if (p.round) {
        const lidRim = new THREE.Mesh(cylBoxGeo, ribbonMat);
        lidRim.scale.set(p.sx * 1.04, p.sy * 0.16, p.sz * 1.04);
        lidRim.position.y = p.sy * 0.38;
        parcel.add(lidRim);
      } else {
        const rib1 = new THREE.Mesh(boxGeo, ribbonMat);
        rib1.scale.set(p.sx + 0.014, p.sy + 0.012, p.sz * 0.14);
        parcel.add(rib1);

        const rib2 = new THREE.Mesh(boxGeo, ribbonMat);
        rib2.scale.set(p.sx * 0.14, p.sy + 0.012, p.sz + 0.014);
        parcel.add(rib2);
      }

      // 4 sculpted satin ribbon loops on top
      for (let b = 0; b < 4; b++) {
        const bow = new THREE.Mesh(bowLoopGeo, ribbonMat);
        bow.position.y = p.sy * 0.5;
        bow.rotation.y = (b / 4) * Math.PI * 2 + 0.35;
        bow.scale.setScalar(Math.min(p.sx, p.sz) * 2.1);
        parcel.add(bow);
      }

      const slopeY = Math.max(0, 1.0 - (p.r / 3.4) ** 2) * 0.12;
      parcel.position.set(Math.cos(p.a) * p.r, baseY + slopeY + p.sy * 0.5, Math.sin(p.a) * p.r);
      parcel.rotation.y = p.a + 0.45;
      this.dioramaGroup.add(parcel);
    });
  }

  _buildGoldenReindeer() {
    const deerMat = new THREE.MeshPhysicalMaterial({
      color: PALETTE.champagneGold,
      metalness: 0.94,
      roughness: 0.19,
      clearcoat: 0.78,
      emissive: 0x452d0d,
      emissiveIntensity: 0.16
    });
    this.disposables.push(deerMat);

    // BOTH reindeer angled cleanly in heroic 3/4 side-profile silhouettes (never head-on!) with real ground shadows!
    const deerConfigs = [
      { angle: 0.54, radius: 2.86, yaw: -1.15, scale: 1.06 }, // Right-front stag in graceful 3/4 profile facing inward
      { angle: 2.48, radius: 2.88, yaw: 0.95, scale: 0.94 }   // Left-front companion deer in 3/4 profile
    ];

    deerConfigs.forEach((cfg) => {
      const { deer, geos } = createSculptedGoldenReindeer(deerMat);
      this.disposables.push(...geos);
      deer.position.set(
        Math.cos(cfg.angle) * cfg.radius,
        TREE_METRICS.baseY + 0.34,
        Math.sin(cfg.angle) * cfg.radius
      );
      deer.rotation.y = cfg.yaw;
      deer.scale.setScalar(cfg.scale);
      this.dioramaGroup.add(deer);
    });
  }

  _buildFallingSnow() {
    const count = 1050;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const drifts = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const radius = 1.4 + Math.pow(Math.random(), 0.62) * 16.5;
      const angle = Math.random() * Math.PI * 2;
      positions[i3] = Math.cos(angle) * radius;
      positions[i3 + 1] = TREE_METRICS.baseY + Math.random() * 12.6;
      positions[i3 + 2] = Math.sin(angle) * radius;

      const tier = Math.random();
      if (tier > 0.88) {
        sizes[i] = 0.24 + Math.random() * 0.18;
        speeds[i] = 0.45 + Math.random() * 0.25;
      } else if (tier > 0.42) {
        sizes[i] = 0.13 + Math.random() * 0.1;
        speeds[i] = 0.34 + Math.random() * 0.26;
      } else {
        sizes[i] = 0.07 + Math.random() * 0.06;
        speeds[i] = 0.22 + Math.random() * 0.22;
      }

      drifts[i] = 0.24 + Math.random() * 0.52;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.snowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uFloorY: { value: TREE_METRICS.baseY },
        uMorph: { value: 0 }
      },
      vertexShader: snowVertexShader,
      fragmentShader: snowFragmentShader,
      transparent: true,
      depthWrite: false
    });

    this.snowPoints = new THREE.Points(geo, this.snowMaterial);
    this.snowPoints.frustumCulled = false;
    this.group.add(this.snowPoints);
    this.disposables.push(geo, this.snowMaterial);
  }

  update(elapsed, morphProgress, introProgress) {
    const night = THREE.MathUtils.clamp(morphProgress, 0, 1);
    this.snowMaterial.uniforms.uTime.value = elapsed;
    this.snowMaterial.uniforms.uMorph.value = night;
    this.iceMirrorFloor.material.uniforms.uTime.value = elapsed;
    this.iceMirrorFloor.material.uniforms.uMorph.value = night;

    if (this.snowTerraceMat) {
      this.snowTerraceMat.color.setRGB(
        THREE.MathUtils.lerp(0.82, 0.30, night),
        THREE.MathUtils.lerp(0.68, 0.34, night),
        THREE.MathUtils.lerp(0.75, 0.50, night)
      );
    }
    if (this.bollardGlowMat) {
      this.bollardGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.85, 2.45, night);
    }
    if (this.centerNightHaloMat) {
      // Warm cozy hearth glow on the snow both in Sunset Day (like Reference Image 1 & 2!) and Starry Night!
      this.centerNightHaloMat.opacity =
        THREE.MathUtils.lerp(0.32, 0.58, night) + Math.sin(elapsed * 1.8) * 0.05;
    }

    const introScale = 0.55 + 0.45 * introProgress;
    this.dioramaGroup.scale.setScalar(introScale);
    this.dioramaGroup.position.y = TREE_METRICS.baseY * (1.0 - introScale);
  }

  onResize() {
    this.snowMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    const texW = Math.min(1280, Math.max(768, Math.floor(window.innerWidth * 0.85)));
    const texH = Math.min(1280, Math.max(768, Math.floor(window.innerHeight * 0.85)));
    this.iceMirrorFloor.getRenderTarget().setSize(texW, texH);
  }

  dispose() {
    if (this.iceMirrorFloor) {
      this.iceMirrorFloor.dispose();
    }
    this.disposables.forEach((item) => {
      if (item && typeof item.dispose === 'function') item.dispose();
    });
  }
}
