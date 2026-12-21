import * as THREE from 'three';

const CANVAS_SIZE = 2048;
const WORLD_EXTENT = 17.5; // Covers x, z in [-17.5, +17.5] (35x35 world units at crisp 0.017u/texel)
const MAX_SPRAY = 220;

export const SNOW_BRUSH_SIZES = {
  fine: 0.115,
  medium: 0.18,
  bold: 0.285
};

const sprayVertexShader = /* glsl */ `
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aAlpha;

  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float depth = max(1.8, -mvPos.z);
    gl_PointSize = clamp(aSize * (210.0 / depth) * uPixelRatio, 1.5, 20.0);
  }
`;

const sprayFragmentShader = /* glsl */ `
  uniform float uNight;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float soft = smoothstep(0.5, 0.08, d);
    float core = exp(-d * d * 24.0);
    vec3 dayCol = mix(vec3(0.98, 0.90, 0.92), vec3(1.0, 0.99, 0.98), core);
    vec3 nightCol = mix(vec3(0.92, 0.78, 0.54), vec3(1.0, 0.95, 0.82), core);
    vec3 col = mix(dayCol, nightCol, uNight);
    float alpha = soft * vAlpha;
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Interactive 3D Snow-Writing Engine:
 * - 1024x1024 offscreen depth map using 'lighten' max-envelope radial brush stamps
 *   so overlapping strokes form authentic, artifact-free U-profile carved snow trenches.
 * - Direct GPU shader injection (`applyToMaterial`) onto the unified 3D terrain mesh:
 *   Daytime: velvety shadowed trench floor + directional sunlit bevels + raised outer snow rims.
 *   Nighttime (Option A): warm champagne-gold shimmering starlight glow inside carved grooves.
 * - Live surface-hugging 3D cursor + 220-particle powder-snow spray bursts.
 * - Stroke history with instant Undo and silky 1.35s manual snow-refill Clear.
 */
export class SnowWriter {
  constructor(getTerrainHeight) {
    this.getTerrainHeight = getTerrainHeight;
    this.group = new THREE.Group();
    this.disposables = [];

    this.brushKey = 'medium';
    this.strokes = [];
    this.activeStroke = null;
    this.hasContent = false;

    // Animated manual clear ("拂雪重来")
    this.isClearing = false;
    this.clearProgress = 0;
    this.clearDuration = 1.35;

    // Shared GLSL uniforms updated every frame
    this.uniforms = {
      uSnowWriteMap: { value: null },
      uSnowWriteExtent: { value: WORLD_EXTENT },
      uSnowWriteOpacity: { value: 1.0 },
      uSnowWriteNight: { value: 0.0 },
      uSnowWriteTime: { value: 0.0 }
    };

    this._initCanvas();
    this._initCursor();
    this._initSprayParticles();
  }

  _initCanvas() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_SIZE;
    this.canvas.height = CANVAS_SIZE;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Pre-bake one crisp sculpted U-profile snow stamp sprite for fast 60fps stamping
    const stampSize = 128;
    this.stampCanvas = document.createElement('canvas');
    this.stampCanvas.width = stampSize;
    this.stampCanvas.height = stampSize;
    const sctx = this.stampCanvas.getContext('2d');
    const half = stampSize * 0.5;
    const g = sctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, 'rgb(255, 255, 255)');
    g.addColorStop(0.48, 'rgb(236, 236, 236)');
    g.addColorStop(0.74, 'rgb(142, 142, 142)');
    g.addColorStop(0.92, 'rgb(28, 28, 28)');
    g.addColorStop(1.0, 'rgb(0, 0, 0)');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, stampSize, stampSize);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false; // Exact 1:1 mapping: (x, z) -> (u, v) with zero Y inversion
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.uniforms.uSnowWriteMap.value = this.texture;
    this.disposables.push(this.texture);
  }

  _initCursor() {
    this.cursorGroup = new THREE.Group();
    this.cursorGroup.visible = false;

    // Outer luminous ring matching brush width
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 40);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.cursorRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe4aa,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.cursorRing = new THREE.Mesh(ringGeo, this.cursorRingMat);
    this.cursorGroup.add(this.cursorRing);

    // Soft glowing golden snow-pen core
    const dotGeo = new THREE.CircleGeometry(0.24, 24);
    dotGeo.rotateX(-Math.PI * 0.5);
    this.cursorDotMat = new THREE.MeshBasicMaterial({
      color: 0xffd584,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.cursorDot = new THREE.Mesh(dotGeo, this.cursorDotMat);
    this.cursorDot.position.y = 0.008;
    this.cursorGroup.add(this.cursorDot);

    // Subtle soft aura halo beneath fingertip
    const haloGeo = new THREE.CircleGeometry(1.45, 32);
    haloGeo.rotateX(-Math.PI * 0.5);
    this.cursorHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffc672,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.cursorHalo = new THREE.Mesh(haloGeo, this.cursorHaloMat);
    this.cursorHalo.position.y = 0.004;
    this.cursorGroup.add(this.cursorHalo);

    this.cursorTargetPos = new THREE.Vector3();
    this.cursorSmoothedPos = new THREE.Vector3();
    this.cursorInitialized = false;
    this.cursorIsWriting = false;
    this.cursorVisible = false;

    this.group.add(this.cursorGroup);
    this.disposables.push(ringGeo, this.cursorRingMat, dotGeo, this.cursorDotMat, haloGeo, this.cursorHaloMat);
  }

  _initSprayParticles() {
    this.sprayPositions = new Float32Array(MAX_SPRAY * 3);
    this.sprayVelocities = new Float32Array(MAX_SPRAY * 3);
    this.sprayLife = new Float32Array(MAX_SPRAY);
    this.sprayMaxLife = new Float32Array(MAX_SPRAY);
    this.spraySizes = new Float32Array(MAX_SPRAY);
    this.sprayAlphas = new Float32Array(MAX_SPRAY);
    this.sprayCursor = 0;

    for (let i = 0; i < MAX_SPRAY; i++) {
      this.sprayLife[i] = 1;
      this.sprayMaxLife[i] = 1;
      this.sprayAlphas[i] = 0;
      this.spraySizes[i] = 0.08;
    }

    this.sprayGeo = new THREE.BufferGeometry();
    this.sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPositions, 3));
    this.sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(this.spraySizes, 1));
    this.sprayGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.sprayAlphas, 1));

    this.sprayMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uNight: { value: 0.0 }
      },
      vertexShader: sprayVertexShader,
      fragmentShader: sprayFragmentShader,
      transparent: true,
      depthWrite: false
    });

    this.sprayPoints = new THREE.Points(this.sprayGeo, this.sprayMat);
    this.sprayPoints.frustumCulled = false;
    this.group.add(this.sprayPoints);
    this.disposables.push(this.sprayGeo, this.sprayMat);
  }

  /**
   * Injects 3D carved snow-groove beveling, raised snow lips, and nighttime starlight glow
   * directly into the unified terrain's MeshStandardMaterial (zero floating decals or Z-fighting!).
   */
  applyToMaterial(material) {
    const uniforms = this.uniforms;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vSnowWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vSnowWorldPos;
uniform sampler2D uSnowWriteMap;
uniform float uSnowWriteExtent;
uniform float uSnowWriteOpacity;
uniform float uSnowWriteNight;
uniform float uSnowWriteTime;

float swHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float swNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(swHash21(i), swHash21(i + vec2(1.0, 0.0)), u.x),
    mix(swHash21(i + vec2(0.0, 1.0)), swHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 swUv = vSnowWorldPos.xz / (uSnowWriteExtent * 2.0) + 0.5;
float swBound = smoothstep(0.0, 0.025, swUv.x) * smoothstep(1.0, 0.975, swUv.x)
              * smoothstep(0.0, 0.025, swUv.y) * smoothstep(1.0, 0.975, swUv.y);
float swD0 = texture2D(uSnowWriteMap, swUv).r * swBound * uSnowWriteOpacity;

float swGroove = 0.0;
float swRidge = 0.0;

if (swBound > 0.001 && uSnowWriteOpacity > 0.001) {
  float stepG = 2.4 / 2048.0;
  float swL = texture2D(uSnowWriteMap, swUv + vec2(-stepG, 0.0)).r * uSnowWriteOpacity;
  float swR = texture2D(uSnowWriteMap, swUv + vec2( stepG, 0.0)).r * uSnowWriteOpacity;
  float swU = texture2D(uSnowWriteMap, swUv + vec2(0.0, -stepG)).r * uSnowWriteOpacity;
  float swD = texture2D(uSnowWriteMap, swUv + vec2(0.0,  stepG)).r * uSnowWriteOpacity;

  // Tight, crisp pushed-up powder snow ridge hugging close to the carved groove edge
  float stepR = 5.2 / 2048.0;
  float rMax = max(
    max(texture2D(uSnowWriteMap, swUv + vec2(-stepR, 0.0)).r, texture2D(uSnowWriteMap, swUv + vec2(stepR, 0.0)).r),
    max(texture2D(uSnowWriteMap, swUv + vec2(0.0, -stepR)).r, texture2D(uSnowWriteMap, swUv + vec2(0.0, stepR)).r)
  );
  float stepD = stepR * 0.72;
  float rDiag = max(
    max(texture2D(uSnowWriteMap, swUv + vec2(-stepD, -stepD)).r, texture2D(uSnowWriteMap, swUv + vec2(stepD, -stepD)).r),
    max(texture2D(uSnowWriteMap, swUv + vec2(-stepD,  stepD)).r, texture2D(uSnowWriteMap, swUv + vec2(stepD,  stepD)).r)
  );
  float swNeighbor = max(rMax, rDiag) * swBound * uSnowWriteOpacity;

  // Subtle natural snow-powder crumble grain along walls and raised rims
  float swGrain = 0.78 + 0.44 * swNoise2(vSnowWorldPos.xz * 14.0);
  float swFine = 0.86 + 0.28 * swNoise2(vSnowWorldPos.xz * 34.0);

  swGroove = smoothstep(0.10, 0.88, swD0);
  swRidge = clamp((swNeighbor - swD0 * 1.15) * 1.85, 0.0, 1.0)
          * (1.0 - smoothstep(0.14, 0.54, swD0))
          * (0.72 + 0.28 * swGrain);

  // Physically oriented 3D bevel shading aligned with warm sunset light at (+0.65, -0.76)
  vec2 swSunXZ = normalize(vec2(0.65, -0.76));
  vec2 swGrad = vec2(swR - swL, swD - swU);
  float swSlope = dot(swGrad, swSunXZ);

  // 1. Deep velvety twilight-lavender snow trench shadow (crisp tactile carved depth!)
  vec3 trenchTint = mix(vec3(0.48, 0.43, 0.62), vec3(0.36, 0.38, 0.58), uSnowWriteNight);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * trenchTint * swFine, pow(swGroove, 0.90) * 0.88);

  // 2. Directional inner-wall bevel (sunlit cream-rose slope vs shaded plum-violet slope)
  float shadeWall = clamp(-swSlope * 3.1, 0.0, 0.50);
  float litWall = clamp(swSlope * 2.5, 0.0, 0.44);
  diffuseColor.rgb *= (1.0 - shadeWall * (0.88 - 0.32 * uSnowWriteNight));
  diffuseColor.rgb += vec3(0.24, 0.19, 0.17) * litWall * (1.0 - 0.68 * uSnowWriteNight);

  // 3. Crisp, directionally lit pushed-up snow lip hugging the stroke edges (no blurry wide aura!)
  float ridgeLit = 0.58 + 0.42 * clamp(-swSlope * 2.2 + 0.45, 0.0, 1.0);
  vec3 ridgeCol = mix(vec3(0.22, 0.19, 0.21), vec3(0.08, 0.09, 0.15), uSnowWriteNight);
  diffuseColor.rgb += ridgeCol * swRidge * ridgeLit;
}`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
// Option A: Daytime pure physical sculpted snow -> Nighttime luminous warm champagne-gold starlight grooves!
float swNightGlow = smoothstep(0.16, 0.88, uSnowWriteNight);
if (swNightGlow > 0.001 && (swGroove > 0.001 || swRidge > 0.001)) {
  float wave = 0.82 + 0.18 * sin(vSnowWorldPos.x * 1.9 - vSnowWorldPos.z * 1.5 + uSnowWriteTime * 1.6);

  // Organic random cellular diamond-dust starlight sparkles (ZERO regular polka-dot grid!)
  vec2 spCell = floor(vSnowWorldPos.xz * 19.0);
  vec2 spFrac = fract(vSnowWorldPos.xz * 19.0) - 0.5;
  float spSeed = swHash21(spCell);
  vec2 spOffset = vec2(swHash21(spCell + 17.3) - 0.5, swHash21(spCell + 41.7) - 0.5) * 0.56;
  float spDist = length(spFrac - spOffset);
  float spTwinkle = 0.45 + 0.55 * sin(uSnowWriteTime * (2.2 + spSeed * 3.8) + spSeed * 42.0);
  float spDot = step(0.68, spSeed) * smoothstep(0.18, 0.0, spDist) * spTwinkle;

  // Concentrated golden starlight filament inside the carved trench floor + soft warm spill on rim
  float innerCore = pow(swGroove, 1.45);
  float brightHeart = pow(swGroove, 2.4);
  vec3 starCol = mix(vec3(1.02, 0.62, 0.24), vec3(1.48, 1.12, 0.64), brightHeart);
  vec3 grooveEmit = starCol * innerCore * (0.78 * wave) + vec3(1.85, 1.52, 0.96) * spDot * swGroove * 0.95;
  vec3 ridgeHalo = vec3(0.72, 0.46, 0.22) * swRidge * 0.16 * wave;

  totalEmissiveRadiance += (grooveEmit + ridgeHalo) * swNightGlow;
}`
        );
    };
    material.customProgramCacheKey = () => 'unified-snowfield-writer-v1';
    material.needsUpdate = true;
  }

  setBrushSize(key) {
    if (SNOW_BRUSH_SIZES[key]) {
      this.brushKey = key;
    }
  }

  getBrushRadius() {
    return SNOW_BRUSH_SIZES[this.brushKey] || SNOW_BRUSH_SIZES.medium;
  }

  _worldToCanvas(x, z) {
    const u = x / (WORLD_EXTENT * 2.0) + 0.5;
    const v = z / (WORLD_EXTENT * 2.0) + 0.5;
    return { px: u * CANVAS_SIZE, py: v * CANVAS_SIZE };
  }

  _stampDisc(x, z, worldRadius) {
    if (Math.abs(x) > WORLD_EXTENT - 0.5 || Math.abs(z) > WORLD_EXTENT - 0.5) return;
    const { px, py } = this._worldToCanvas(x, z);
    const radiusPx = (worldRadius / (WORLD_EXTENT * 2.0)) * CANVAS_SIZE;
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighten';
    this.ctx.drawImage(this.stampCanvas, px - radiusPx, py - radiusPx, radiusPx * 2, radiusPx * 2);
    this.ctx.restore();
  }

  _stampSegment(ax, az, bx, bz, worldRadius) {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const step = Math.max(0.025, worldRadius * 0.20);
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      this._stampDisc(ax + dx * t, az + dz * t, worldRadius);
    }
  }

  _stampQuadratic(p0, p1, p2, worldRadius) {
    const chord = Math.hypot(p2.x - p0.x, p2.z - p0.z);
    const step = Math.max(0.025, worldRadius * 0.18);
    const count = Math.max(2, Math.ceil(chord / step));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const omt = 1 - t;
      const x = omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x;
      const z = omt * omt * p0.z + 2 * omt * t * p1.z + t * t * p2.z;
      this._stampDisc(x, z, worldRadius);
    }
  }

  _finalizeImmediateClearIfNeeded() {
    if (!this.isClearing) return;
    this.isClearing = false;
    this.clearProgress = 0;
    this.strokes = [];
    this.activeStroke = null;
    this.hasContent = false;
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    this.uniforms.uSnowWriteOpacity.value = 1.0;
    this.texture.needsUpdate = true;
  }

  beginStroke(x, z) {
    if (Math.abs(x) > WORLD_EXTENT - 0.6 || Math.abs(z) > WORLD_EXTENT - 0.6) return false;
    this._finalizeImmediateClearIfNeeded();

    const radius = this.getBrushRadius();
    const stroke = {
      radius,
      points: [{ x, z }],
      lastMid: { x, z }
    };
    this.strokes.push(stroke);
    this.activeStroke = stroke;
    this.hasContent = true;

    this._stampDisc(x, z, radius);
    this.texture.needsUpdate = true;
    this._emitSprayBurst(x, z, 0, 0, 4);
    return true;
  }

  /**
   * Appends a point to the current snow stroke with smooth quadratic Bezier interpolation.
   * Returns movement speed distance (for snow-scraping audio & spray feedback).
   */
  addPoint(x, z) {
    if (Math.abs(x) > WORLD_EXTENT - 0.6 || Math.abs(z) > WORLD_EXTENT - 0.6) return 0;
    if (!this.activeStroke) {
      this.beginStroke(x, z);
      return 0.08;
    }

    const pts = this.activeStroke.points;
    const prev = pts[pts.length - 1];
    const dx = x - prev.x;
    const dz = z - prev.z;
    const dist = Math.hypot(dx, dz);

    // Ignore micro-jitter (< 0.035 world units)
    if (dist < 0.035) return 0;

    // Guard against sudden raycast jumps across hills/camera
    if (dist > 4.2) {
      this.endStroke();
      this.beginStroke(x, z);
      return 0.08;
    }

    const curr = { x, z };
    const mid = { x: (prev.x + curr.x) * 0.5, z: (prev.z + curr.z) * 0.5 };
    const prevMid = this.activeStroke.lastMid || prev;

    if (pts.length === 1) {
      this._stampSegment(prev.x, prev.z, mid.x, mid.z, this.activeStroke.radius);
    } else {
      this._stampQuadratic(prevMid, prev, mid, this.activeStroke.radius);
    }

    pts.push(curr);
    this.activeStroke.lastMid = mid;
    this.texture.needsUpdate = true;

    const burstCount = Math.min(6, Math.max(1, Math.round(dist * 10)));
    this._emitSprayBurst(x, z, dx / dist, dz / dist, burstCount);
    return dist;
  }

  endStroke() {
    if (!this.activeStroke) return;
    const pts = this.activeStroke.points;
    if (pts.length >= 2 && this.activeStroke.lastMid) {
      const last = pts[pts.length - 1];
      this._stampSegment(
        this.activeStroke.lastMid.x,
        this.activeStroke.lastMid.z,
        last.x,
        last.z,
        this.activeStroke.radius
      );
      this.texture.needsUpdate = true;
    }
    this.activeStroke = null;
  }

  undo() {
    if (this.isClearing) {
      this._finalizeImmediateClearIfNeeded();
      return false;
    }
    this.activeStroke = null;
    if (this.strokes.length === 0) return false;
    this.strokes.pop();
    this._redrawAllStrokes();
    this.hasContent = this.strokes.length > 0;
    return true;
  }

  _redrawAllStrokes() {
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    for (let s = 0; s < this.strokes.length; s++) {
      const stroke = this.strokes[s];
      const pts = stroke.points;
      if (!pts || pts.length === 0) continue;

      this._stampDisc(pts[0].x, pts[0].z, stroke.radius);
      let prevMid = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const mid = { x: (prev.x + curr.x) * 0.5, z: (prev.z + curr.z) * 0.5 };
        if (i === 1) {
          this._stampSegment(prev.x, prev.z, mid.x, mid.z, stroke.radius);
        } else {
          this._stampQuadratic(prevMid, prev, mid, stroke.radius);
        }
        prevMid = mid;
      }
      if (pts.length >= 2) {
        const last = pts[pts.length - 1];
        this._stampSegment(prevMid.x, prevMid.z, last.x, last.z, stroke.radius);
      }
    }

    this.texture.needsUpdate = true;
  }

  /**
   * Manual clear ("拂雪重来"): silky animated snow-refill fade + gentle snow powder sweep.
   */
  clearAnimated() {
    this.activeStroke = null;
    if (!this.hasContent || this.isClearing) return false;

    this.isClearing = true;
    this.clearProgress = 0;

    // Emit gentle poetic snow puffs along existing strokes as fresh snow refills them!
    for (let s = 0; s < this.strokes.length; s++) {
      const pts = this.strokes[s].points;
      const stride = Math.max(1, Math.floor(pts.length / 8));
      for (let i = 0; i < pts.length; i += stride) {
        this._emitSprayBurst(pts[i].x, pts[i].z, 0.35, -0.2, 2);
      }
    }
    return true;
  }

  setCursor(worldPos, isWriting = false) {
    if (!worldPos || Math.abs(worldPos.x) > WORLD_EXTENT - 0.6 || Math.abs(worldPos.z) > WORLD_EXTENT - 0.6) {
      this.cursorVisible = false;
      this.cursorIsWriting = false;
      this.cursorGroup.visible = false;
      return;
    }
    const y = this.getTerrainHeight ? this.getTerrainHeight(worldPos.x, worldPos.z) + 0.035 : worldPos.y + 0.035;
    this.cursorTargetPos.set(worldPos.x, y, worldPos.z);
    if (!this.cursorInitialized || !this.cursorVisible) {
      this.cursorSmoothedPos.copy(this.cursorTargetPos);
      this.cursorInitialized = true;
    }
    this.cursorVisible = true;
    this.cursorIsWriting = isWriting;
    this.cursorGroup.visible = true;
  }

  hideCursor() {
    this.cursorVisible = false;
    this.cursorIsWriting = false;
    this.cursorGroup.visible = false;
  }

  _emitSprayBurst(x, z, dirX, dirZ, count) {
    const baseY = this.getTerrainHeight ? this.getTerrainHeight(x, z) + 0.05 : -2.2;
    const perpX = -dirZ;
    const perpZ = dirX;

    for (let i = 0; i < count; i++) {
      const idx = this.sprayCursor;
      this.sprayCursor = (this.sprayCursor + 1) % MAX_SPRAY;
      const i3 = idx * 3;

      const spread = (Math.random() - 0.5) * 0.24;
      const side = (Math.random() > 0.5 ? 1 : -1) * (0.25 + Math.random() * 0.65);

      this.sprayPositions[i3] = x + (Math.random() - 0.5) * 0.16;
      this.sprayPositions[i3 + 1] = baseY + Math.random() * 0.06;
      this.sprayPositions[i3 + 2] = z + (Math.random() - 0.5) * 0.16;

      this.sprayVelocities[i3] = perpX * side + (Math.random() - 0.5) * 0.55 - dirX * 0.28 + spread;
      this.sprayVelocities[i3 + 1] = 0.58 + Math.random() * 0.85;
      this.sprayVelocities[i3 + 2] = perpZ * side + (Math.random() - 0.5) * 0.55 - dirZ * 0.28 + spread;

      this.sprayLife[idx] = 0;
      this.sprayMaxLife[idx] = 0.42 + Math.random() * 0.42;
      this.spraySizes[idx] = 0.07 + Math.random() * 0.095;
      this.sprayAlphas[idx] = 0.85;
    }
  }

  update(elapsed, delta, morphProgress) {
    const night = THREE.MathUtils.clamp(morphProgress, 0, 1);
    this.uniforms.uSnowWriteTime.value = elapsed;
    this.uniforms.uSnowWriteNight.value = night;
    this.sprayMat.uniforms.uNight.value = night;

    // 1. Update silky animated snow-refill clear ("拂雪重来")
    if (this.isClearing) {
      this.clearProgress = Math.min(1, this.clearProgress + delta / this.clearDuration);
      const smooth = this.clearProgress * this.clearProgress * (3 - 2 * this.clearProgress);
      this.uniforms.uSnowWriteOpacity.value = 1.0 - smooth;
      if (this.clearProgress >= 1) {
        this._finalizeImmediateClearIfNeeded();
      }
    }

    // 2. Update 3D glowing champagne-gold surface cursor
    if (this.cursorVisible) {
      const follow = 1.0 - Math.exp(-delta * 26.0);
      this.cursorSmoothedPos.lerp(this.cursorTargetPos, follow);
      this.cursorGroup.position.copy(this.cursorSmoothedPos);

      const radius = this.getBrushRadius();
      const pulse = 1.0 + Math.sin(elapsed * 5.2) * 0.045;
      const scale = radius * (this.cursorIsWriting ? 0.92 : 1.04) * pulse;
      this.cursorGroup.scale.setScalar(scale);

      this.cursorRingMat.opacity = this.cursorIsWriting ? 0.96 : 0.68;
      this.cursorDotMat.opacity = this.cursorIsWriting ? 1.0 : 0.72;
      this.cursorHaloMat.opacity = this.cursorIsWriting
        ? THREE.MathUtils.lerp(0.26, 0.44, night)
        : THREE.MathUtils.lerp(0.12, 0.24, night);
    }

    // 3. Update live powder-snow spray bursts
    let dirty = false;
    for (let i = 0; i < MAX_SPRAY; i++) {
      if (this.sprayLife[i] >= this.sprayMaxLife[i]) {
        if (this.sprayAlphas[i] > 0) {
          this.sprayAlphas[i] = 0;
          dirty = true;
        }
        continue;
      }
      dirty = true;
      this.sprayLife[i] += delta;
      const t = Math.min(1, this.sprayLife[i] / this.sprayMaxLife[i]);
      const i3 = i * 3;

      this.sprayVelocities[i3] *= Math.exp(-delta * 1.8);
      this.sprayVelocities[i3 + 1] -= 2.35 * delta;
      this.sprayVelocities[i3 + 2] *= Math.exp(-delta * 1.8);

      this.sprayPositions[i3] += this.sprayVelocities[i3] * delta;
      this.sprayPositions[i3 + 1] += this.sprayVelocities[i3 + 1] * delta;
      this.sprayPositions[i3 + 2] += this.sprayVelocities[i3 + 2] * delta;

      this.sprayAlphas[i] = Math.sin(t * Math.PI) * (1.0 - t * 0.55) * 0.88;
    }

    if (dirty) {
      this.sprayGeo.attributes.position.needsUpdate = true;
      this.sprayGeo.attributes.aAlpha.needsUpdate = true;
      this.sprayGeo.attributes.aSize.needsUpdate = true;
    }
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.sprayMat) {
      this.sprayMat.uniforms.uPixelRatio.value = pr;
    }
  }

  dispose() {
    this.disposables.forEach((d) => {
      if (d && typeof d.dispose === 'function') d.dispose();
    });
  }
}
