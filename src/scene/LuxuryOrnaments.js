import * as THREE from 'three';
import { PALETTE, TREE_METRICS, computeWaveMorph, getBoughDroop, getTreeRadiusAt } from '../config/theme.js';

function createBrushedMetalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 116 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createStarFlareTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const cx = 256;
  const cy = 256;

  const radial = ctx.createRadialGradient(cx, cy, 0, cx, cy, 230);
  radial.addColorStop(0, 'rgba(255, 252, 236, 0.94)');
  radial.addColorStop(0.14, 'rgba(255, 224, 160, 0.5)');
  radial.addColorStop(0.42, 'rgba(232, 198, 130, 0.12)');
  radial.addColorStop(1, 'rgba(232, 198, 130, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, 512, 512);

  const drawRay = (angle, length, width, alpha) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(-length, 0, length, 0);
    grad.addColorStop(0, 'rgba(255, 236, 192, 0)');
    grad.addColorStop(0.5, `rgba(255, 248, 228, ${alpha})`);
    grad.addColorStop(1, 'rgba(255, 236, 192, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, length, width, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawRay(0, 225, 3.6, 0.85);
  drawRay(Math.PI / 2, 200, 3.4, 0.76);
  drawRay(Math.PI / 4, 120, 2.0, 0.38);
  drawRay(-Math.PI / 4, 120, 2.0, 0.38);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Artisan Christmas bauble with sculpted crown cap & delicate neck collar (via LatheGeometry)
 * so baubles never look like plain primitive floating ping-pong spheres!
 */
function createCappedBaubleGeometry(radius = 0.082) {
  const pts = [];
  // Smooth sphere profile from bottom pole to shoulder
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const theta = -Math.PI / 2 + (i / segs) * (Math.PI * 0.92);
    pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(theta) * radius), Math.sin(theta) * radius));
  }
  // Sculpted tapered crown collar & top cap
  pts.push(new THREE.Vector2(radius * 0.34, radius * 0.97));
  pts.push(new THREE.Vector2(radius * 0.32, radius * 1.18));
  pts.push(new THREE.Vector2(radius * 0.16, radius * 1.24));
  pts.push(new THREE.Vector2(0.0001, radius * 1.26));

  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  return geo;
}

function createFlutedBaubleGeometry(radius = 0.084) {
  const geo = createCappedBaubleGeometry(radius);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y < radius * 0.9) {
      const angle = Math.atan2(z, x);
      const horiz = Math.hypot(x, z);
      const rib = 1.0 + Math.cos(angle * 10.0) * 0.075 * (horiz / radius);
      pos.setXYZ(i, x * rib, y * 1.06, z * rib);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createTeardropFinialGeometry() {
  // Slender refined blown-glass finial teardrop
  const pts = [
    new THREE.Vector2(0.0001, -0.155),
    new THREE.Vector2(0.014, -0.105),
    new THREE.Vector2(0.044, -0.04),
    new THREE.Vector2(0.064, 0.025),
    new THREE.Vector2(0.056, 0.075),
    new THREE.Vector2(0.028, 0.115),
    new THREE.Vector2(0.022, 0.135),
    new THREE.Vector2(0.0001, 0.145)
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  return geo;
}

function createFacetedStarGeometry(outerR = 0.095, innerR = 0.036, depth = 0.034, points = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth * 0.36,
    bevelEnabled: true,
    bevelThickness: depth * 0.36,
    bevelSize: innerR * 0.28,
    bevelSegments: 2
  });
  geo.center();
  return geo;
}

function createSnowflakeGeometry(radius = 0.105) {
  const shape = new THREE.Shape();
  const points = 12;
  for (let i = 0; i < points * 2; i++) {
    const mod = i % 4;
    let r = radius * 0.26;
    if (mod === 0) r = radius;
    else if (mod === 2) r = radius * 0.58;
    const angle = (i / (points * 2)) * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 1
  });
  geo.center();
  return geo;
}

export class LuxuryOrnaments {
  constructor() {
    this.group = new THREE.Group();
    this.dummy = new THREE.Object3D();
    this.tempVec = new THREE.Vector3();
    this.ornamentGroups = [];
    this.disposables = [];

    this.brushedMap = createBrushedMetalTexture();
    this.disposables.push(this.brushedMap);

    this._buildOrnamentInstances();
    this._buildScatteredFireflyLights();
    this._buildTreeTopper();
  }

  _generateSlot(index, seedOffset, total, hMin, hMax, radiusFactorMin, radiusFactorMax, scaleRange, upright = true) {
    const t = hMin + ((index + 0.5) / total) * (hMax - hMin);
    const y = TREE_METRICS.baseY + t * TREE_METRICS.height;
    const angle = (index + seedOffset) * TREE_METRICS.goldenAngle + (Math.random() - 0.5) * 0.32;
    const maxR = getTreeRadiusAt(t, angle);
    const rFrac = THREE.MathUtils.lerp(radiusFactorMin, radiusFactorMax, Math.random());
    const r = maxR * rFrac;
    const droop = getBoughDroop(t, Math.min(1, rFrac));

    const treePos = new THREE.Vector3(Math.cos(angle) * r, y - droop, Math.sin(angle) * r);

    // Embedded cleanly inside the inclined Milky Way spiral arms (r = 3.2..8.8, y = 1.2..3.6):
    // NEVER floats near the camera lens, NEVER blocks the title, bridge, topper star, or Polaroids!
    const arm = (index + seedOffset) % 2;
    const nebRadius = THREE.MathUtils.lerp(3.2, 8.6, Math.pow(Math.random(), 0.78));
    const nebAngle = arm * Math.PI + nebRadius * 0.66 + (Math.random() - 0.5) * 0.34;
    const flatX = Math.cos(nebAngle) * nebRadius;
    const flatZ = Math.sin(nebAngle) * nebRadius;
    const tilt = 0.44;
    const nebulaPos = new THREE.Vector3(
      flatX,
      2.4 + flatZ * Math.sin(tilt) + (Math.random() - 0.5) * 0.55,
      flatZ * Math.cos(tilt)
    );

    const scale = THREE.MathUtils.lerp(scaleRange[0], scaleRange[1], Math.random()) * (1.06 - t * 0.32);

    return {
      treePos,
      nebulaPos,
      scale,
      upright,
      delay: THREE.MathUtils.clamp(t * 0.85 + Math.random() * 0.14, 0, 1),
      phase: Math.random() * Math.PI * 2,
      spinSpeed: (Math.random() - 0.5) * 0.6
    };
  }

  _buildOrnamentInstances() {
    const baubleGeo = createCappedBaubleGeometry(0.08);
    const flutedGeo = createFlutedBaubleGeometry(0.084);
    const teardropGeo = createTeardropFinialGeometry();
    const starGeo = createFacetedStarGeometry(0.095, 0.036, 0.034, 5);
    const snowflakeGeo = createSnowflakeGeometry(0.105);

    this.disposables.push(baubleGeo, flutedGeo, teardropGeo, starGeo, snowflakeGeo);

    // 1. Brushed Champagne Gold Couture Baubles
    const goldMat = new THREE.MeshStandardMaterial({
      color: PALETTE.champagneGold,
      metalness: 0.94,
      roughness: 0.22,
      roughnessMap: this.brushedMap,
      bumpMap: this.brushedMap,
      bumpScale: 0.006
    });

    // 2. Vintage Fluted Warm Gold Baubles
    const flutedGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xf0cf8d,
      metalness: 0.92,
      roughness: 0.16,
      clearcoat: 0.78,
      clearcoatRoughness: 0.12
    });

    // 3. Satin Pearl-Ivory Ornaments (refined pearl luster, never flat ping-pong white)
    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xf3eee6,
      metalness: 0.18,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      sheen: 0.5,
      sheenColor: new THREE.Color(0xffe9cc)
    });

    // 4. Deep Cartier-Ruby Glossy Jewel Baubles
    const rubyMat = new THREE.MeshPhysicalMaterial({
      color: PALETTE.rubyJewel,
      metalness: 0.36,
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      emissive: 0x3b0510,
      emissiveIntensity: 0.2
    });

    // 5. Crystal Ice Teardrop Finials (high-gloss blown glass)
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2f2ff,
      metalness: 0.22,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      emissive: 0x334d66,
      emissiveIntensity: 0.22
    });

    // 6. Miniature Faceted Gilded Stars
    const miniStarMat = new THREE.MeshStandardMaterial({
      color: 0xf7dda0,
      metalness: 0.94,
      roughness: 0.16,
      emissive: 0x6e4a18,
      emissiveIntensity: 0.38
    });

    // 7. Delicate Silver-White Crystalline Snowflakes
    const snowflakeMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2f8ff,
      metalness: 0.45,
      roughness: 0.16,
      clearcoat: 0.9,
      emissive: 0x5c7fa3,
      emissiveIntensity: 0.32
    });

    this.disposables.push(
      goldMat,
      flutedGoldMat,
      pearlMat,
      rubyMat,
      crystalMat,
      miniStarMat,
      snowflakeMat
    );

    const specs = [
      { geo: baubleGeo, mat: goldMat, count: 68, hMin: 0.15, hMax: 0.91, rMin: 0.85, rMax: 0.99, scale: [0.78, 1.14], upright: true },
      { geo: flutedGeo, mat: flutedGoldMat, count: 42, hMin: 0.16, hMax: 0.87, rMin: 0.85, rMax: 1.0, scale: [0.8, 1.12], upright: true },
      { geo: baubleGeo, mat: pearlMat, count: 52, hMin: 0.15, hMax: 0.89, rMin: 0.83, rMax: 0.98, scale: [0.74, 1.08], upright: true },
      { geo: baubleGeo, mat: rubyMat, count: 64, hMin: 0.15, hMax: 0.9, rMin: 0.83, rMax: 0.99, scale: [0.8, 1.16], upright: true },
      { geo: teardropGeo, mat: crystalMat, count: 44, hMin: 0.18, hMax: 0.89, rMin: 0.88, rMax: 1.01, scale: [0.8, 1.08], upright: true },
      { geo: starGeo, mat: miniStarMat, count: 38, hMin: 0.2, hMax: 0.94, rMin: 0.86, rMax: 1.01, scale: [0.7, 0.98], upright: false },
      { geo: snowflakeGeo, mat: snowflakeMat, count: 40, hMin: 0.18, hMax: 0.93, rMin: 0.9, rMax: 1.03, scale: [0.74, 1.04], upright: false }
    ];

    specs.forEach((spec, idx) => {
      const mesh = new THREE.InstancedMesh(spec.geo, spec.mat, spec.count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const slots = [];
      for (let i = 0; i < spec.count; i++) {
        slots.push(
          this._generateSlot(
            i,
            idx * 23,
            spec.count,
            spec.hMin,
            spec.hMax,
            spec.rMin,
            spec.rMax,
            spec.scale,
            spec.upright
          )
        );
      }
      this.group.add(mesh);
      this.ornamentGroups.push({ mesh, slots, isLightBead: false });
    });
  }

  _buildScatteredFireflyLights() {
    // 220 Delicate warm fairy-light micro-bulbs nestled inside the green boughs (zero coiled ropes!)
    const beadGeo = new THREE.SphereGeometry(0.026, 10, 10);
    this.beadMat = new THREE.MeshStandardMaterial({
      color: 0xfff4dd,
      emissive: PALETTE.warmAmber,
      emissiveIntensity: 1.45,
      roughness: 0.25,
      metalness: 0.1
    });
    this.disposables.push(beadGeo, this.beadMat);

    const count = 220;
    const mesh = new THREE.InstancedMesh(beadGeo, this.beadMat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const slots = [];

    for (let i = 0; i < count; i++) {
      const t = 0.14 + Math.pow((i + 0.5) / count, 0.94) * 0.82;
      const y = TREE_METRICS.baseY + t * TREE_METRICS.height;
      const angle = i * TREE_METRICS.goldenAngle * 2.3 + (Math.random() - 0.5) * 0.8;
      const rFrac = 0.8 + Math.random() * 0.22;
      const r = getTreeRadiusAt(t, angle) * rFrac;
      const droop = getBoughDroop(t, Math.min(1, rFrac));

      const treePos = new THREE.Vector3(
        Math.cos(angle) * r,
        y - droop + (Math.random() - 0.5) * 0.1,
        Math.sin(angle) * r
      );

      // Follow the crisp tilted twin-arm Milky Way ribbon
      const arm = i % 2;
      const nebRadius = 2.4 + Math.random() * 7.2;
      const nebAngle = arm * Math.PI + nebRadius * 0.66 + (Math.random() - 0.5) * 0.28;
      const fx = Math.cos(nebAngle) * nebRadius;
      const fz = Math.sin(nebAngle) * nebRadius;
      const tilt = 0.44;
      const nebulaPos = new THREE.Vector3(
        fx,
        2.45 + fz * Math.sin(tilt) + (Math.random() - 0.5) * 0.45,
        fz * Math.cos(tilt)
      );

      slots.push({
        treePos,
        nebulaPos,
        scale: 0.65 + (i % 5) * 0.1,
        upright: false,
        delay: t,
        phase: i * 0.53,
        spinSpeed: 0
      });
    }

    this.group.add(mesh);
    this.ornamentGroups.push({ mesh, slots, isLightBead: true });
  }

  _buildTreeTopper() {
    this.topperGroup = new THREE.Group();
    this.topperTreePos = new THREE.Vector3(0, TREE_METRICS.topY + 0.24, 0);
    this.topperNebulaPos = new THREE.Vector3(0, 4.35, -1.5);
    this.topperGroup.position.copy(this.topperTreePos);

    this.topperMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7dc9e,
      metalness: 0.96,
      roughness: 0.14,
      clearcoat: 0.9,
      emissive: 0xdca048,
      emissiveIntensity: 0.62
    });
    const gemCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.18,
      roughness: 0.05,
      emissive: 0xffe4b0,
      emissiveIntensity: 1.25
    });
    this.disposables.push(this.topperMat, gemCoreMat);

    // Refined sculptural 8-point crystalline starburst (sleeker proportions)
    const primaryStarGeo = createFacetedStarGeometry(0.36, 0.11, 0.11, 8);
    const primaryStar = new THREE.Mesh(primaryStarGeo, this.topperMat);
    this.topperGroup.add(primaryStar);

    const crossStar = new THREE.Mesh(primaryStarGeo, this.topperMat);
    crossStar.rotation.y = Math.PI / 2;
    crossStar.scale.set(0.72, 0.72, 0.72);
    this.topperGroup.add(crossStar);

    const coreGemGeo = new THREE.OctahedronGeometry(0.1, 0);
    const coreGem = new THREE.Mesh(coreGemGeo, gemCoreMat);
    this.topperGroup.add(coreGem);

    const flareTex = createStarFlareTexture();
    this.topperFlareMat = new THREE.SpriteMaterial({
      map: flareTex,
      color: 0xffe8b8,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.topperFlare = new THREE.Sprite(this.topperFlareMat);
    this.topperFlare.scale.set(2.2, 2.2, 1);
    this.topperGroup.add(this.topperFlare);

    this.disposables.push(primaryStarGeo, coreGemGeo, flareTex, this.topperFlareMat);
    this.group.add(this.topperGroup);
  }

  update(elapsed, morphProgress, introProgress) {
    const dummy = this.dummy;
    const pos = this.tempVec;
    const night = THREE.MathUtils.clamp(morphProgress, 0, 1);

    // Boost fairy lights & star topper shimmer naturally as night falls
    this.beadMat.emissiveIntensity = THREE.MathUtils.lerp(1.25, 2.35, night);
    this.topperMat.emissiveIntensity = THREE.MathUtils.lerp(0.55, 1.15, night);
    this.topperFlareMat.opacity = THREE.MathUtils.lerp(0.45, 0.9, night);

    for (let g = 0; g < this.ornamentGroups.length; g++) {
      const { mesh, slots, isLightBead } = this.ornamentGroups[g];
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const m = computeWaveMorph(morphProgress, s.delay, 0.32);

        pos.lerpVectors(s.treePos, s.nebulaPos, m);
        const arc = Math.sin(m * Math.PI);
        if (arc > 0.0001) {
          const swirl = arc * 1.25;
          const cs = Math.cos(swirl);
          const ss = Math.sin(swirl);
          const nx = pos.x * cs - pos.z * ss;
          const nz = pos.x * ss + pos.z * cs;
          pos.x = nx;
          pos.z = nz;
          pos.y += arc * 0.35;
        }

        if (m > 0.01) {
          pos.y += Math.sin(elapsed * 0.8 + s.phase) * 0.12 * m;
        }

        dummy.position.copy(pos);
        if (isLightBead) {
          const pulse = 0.72 + 0.42 * Math.sin(elapsed * 2.6 + s.phase);
          const sc = s.scale * pulse * introProgress;
          dummy.scale.set(sc, sc, sc);
          dummy.rotation.set(0, 0, 0);
        } else if (s.upright) {
          const tilt = (0.04 + m * 0.32) * Math.sin(elapsed * 0.7 + s.phase);
          dummy.rotation.set(tilt, s.phase + elapsed * 0.35, tilt * 0.5);
          // Gracefully shrink ornaments to delicate celestial jewels in Nebula state (no giant foreground blobs!)
          const nebScaleFactor = THREE.MathUtils.lerp(1.0, 0.54, m);
          const sc = s.scale * nebScaleFactor * (0.35 + 0.65 * introProgress);
          dummy.scale.set(sc, sc, sc);
        } else {
          dummy.rotation.set(
            s.phase * 0.2 + elapsed * s.spinSpeed * (0.2 + m * 0.8),
            s.phase + elapsed * (0.28 + s.spinSpeed * 0.4),
            Math.sin(elapsed * 0.6 + s.phase) * 0.12
          );
          const nebScaleFactor = THREE.MathUtils.lerp(1.0, 0.56, m);
          const sc = s.scale * nebScaleFactor * (0.35 + 0.65 * introProgress);
          dummy.scale.set(sc, sc, sc);
        }

        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    const topperM = computeWaveMorph(morphProgress, 0.9, 0.25);
    this.topperGroup.position.lerpVectors(this.topperTreePos, this.topperNebulaPos, topperM);
    this.topperGroup.position.y += Math.sin(elapsed * 1.4) * 0.04;
    this.topperGroup.rotation.y = elapsed * 0.42;

    const flarePulse = (2.15 + night * 0.7) + Math.sin(elapsed * 2.2) * 0.24;
    this.topperFlare.scale.set(flarePulse * introProgress, flarePulse * introProgress, 1);
    this.topperGroup.scale.setScalar(0.001 + 0.999 * introProgress);
  }

  dispose() {
    this.disposables.forEach((item) => {
      if (item && typeof item.dispose === 'function') item.dispose();
    });
  }
}
