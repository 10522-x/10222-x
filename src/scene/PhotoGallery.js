import * as THREE from 'three';
import { PALETTE, TREE_METRICS, computeWaveMorph, getBoughDroop, getTreeRadiusAt } from '../config/theme.js';
import { DEFAULT_WINTER_CARDS, renderPolaroidCardCanvas } from './WinterCardArt.js';

function createBacklightTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 32, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255, 220, 158, 0.52)');
  grad.addColorStop(0.55, 'rgba(232, 198, 130, 0.16)');
  grad.addColorStop(1, 'rgba(232, 198, 130, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Refined champagne-gold & warm ivory filigree backplate texture so the rear of every
 * Polaroid frame looks like a luxury holiday keepsake—never a plain black slab!
 */
function createEngravedBackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 312;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 256, 312);
  bg.addColorStop(0, '#E8DEC9');
  bg.addColorStop(1, '#D4C3A3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 312);

  // Delicate double gold border
  ctx.strokeStyle = 'rgba(154, 118, 58, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, 224, 280);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(24, 24, 208, 264);

  // Subtle central four-point gilded star crest
  ctx.save();
  ctx.translate(128, 156);
  ctx.fillStyle = 'rgba(168, 130, 66, 0.62)';
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.quadraticCurveTo(5, -5, 34, 0);
  ctx.quadraticCurveTo(5, 5, 0, 34);
  ctx.quadraticCurveTo(-5, 5, -34, 0);
  ctx.quadraticCurveTo(-5, -5, 0, -34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PhotoGallery {
  constructor(renderer) {
    this.renderer = renderer;
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.group = new THREE.Group();
    this.frames = [];
    this.interactableMeshes = [];
    this.focusedFrame = null;
    this.hoveredFrame = null;
    this.nextUploadSlot = 0;

    this.tempPos = new THREE.Vector3();
    this.tempQuat = new THREE.Quaternion();
    this.tempTargetPos = new THREE.Vector3();
    this.tempForward = new THREE.Vector3();
    this.tempLookMat = new THREE.Matrix4();
    this.tempUp = new THREE.Vector3(0, 1, 0);
    this.tempNdc = new THREE.Vector3();

    this.disposables = [];
    this.backlightTex = createBacklightTexture();
    this.backplateTex = createEngravedBackTexture();
    this.disposables.push(this.backlightTex, this.backplateTex);

    this._buildSharedAssets();
    this._buildFrames();
  }

  _buildSharedAssets() {
    // Sleek, couture-proportioned Polaroid charm frames (no oversized billboard slabs!)
    this.cardWidth = 0.44;
    this.cardHeight = 0.54;
    const bezelThickness = 0.024;
    const frameW = this.cardWidth + bezelThickness * 2;
    const frameH = this.cardHeight + bezelThickness * 2;

    this.bezelGeo = new THREE.BoxGeometry(frameW, frameH, 0.024);
    this.bezelMat = new THREE.MeshStandardMaterial({
      color: 0xf2d594,
      metalness: 0.88,
      roughness: 0.24,
      emissive: 0xb68d46,
      emissiveIntensity: 0.16
    });

    this.backGeo = new THREE.PlaneGeometry(this.cardWidth, this.cardHeight);
    this.backMat = new THREE.MeshStandardMaterial({
      map: this.backplateTex,
      metalness: 0.22,
      roughness: 0.52
    });

    this.faceGeo = new THREE.PlaneGeometry(this.cardWidth, this.cardHeight);
    this.glowGeo = new THREE.PlaneGeometry(frameW * 1.45, frameH * 1.4);

    this.disposables.push(
      this.bezelGeo,
      this.bezelMat,
      this.backGeo,
      this.backMat,
      this.faceGeo,
      this.glowGeo
    );
  }

  _buildFrames() {
    const count = TREE_METRICS.photoCount;

    for (let i = 0; i < count; i++) {
      const def = DEFAULT_WINTER_CARDS[i % DEFAULT_WINTER_CARDS.length];
      const canvas = document.createElement('canvas');
      renderPolaroidCardCanvas(canvas, {
        motif: def.motif,
        seed: i + 1,
        caption: def.caption,
        date: def.date
      });

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = this.maxAnisotropy;
      texture.needsUpdate = true;

      // Guaranteed below Bloom threshold for crystal-clear photo legibility in both Day & Night
      const faceMat = new THREE.MeshBasicMaterial({
        map: texture,
        color: 0xe3e0da,
        toneMapped: true
      });

      const glowMat = new THREE.MeshBasicMaterial({
        map: this.backlightTex,
        color: 0xffd591,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      const frameGroup = new THREE.Group();

      const bezel = new THREE.Mesh(this.bezelGeo, this.bezelMat);
      frameGroup.add(bezel);

      const face = new THREE.Mesh(this.faceGeo, faceMat);
      face.position.z = 0.013;
      frameGroup.add(face);

      const back = new THREE.Mesh(this.backGeo, this.backMat);
      back.position.z = -0.013;
      back.rotation.y = Math.PI;
      frameGroup.add(back);

      const glow = new THREE.Mesh(this.glowGeo, glowMat);
      glow.position.z = -0.018;
      frameGroup.add(glow);

      // Refined placement nestled close to the sculpted evergreen boughs (above raised skirt!)
      const t = 0.2 + (i / (count - 1)) * 0.6;
      const treeY = TREE_METRICS.baseY + t * TREE_METRICS.height - getBoughDroop(t, 0.95);
      const treeAngle = i * TREE_METRICS.goldenAngle * 1.65 + 0.35;
      const treeR = getTreeRadiusAt(t, treeAngle) + 0.24;
      const treePos = new THREE.Vector3(Math.cos(treeAngle) * treeR, treeY, Math.sin(treeAngle) * treeR);

      const treeQuat = new THREE.Quaternion();
      const lookOutTarget = new THREE.Vector3(
        Math.cos(treeAngle) * (treeR + 2),
        treeY + 0.18,
        Math.sin(treeAngle) * (treeR + 2)
      );
      this.tempLookMat.lookAt(lookOutTarget, treePos, this.tempUp);
      treeQuat.setFromRotationMatrix(this.tempLookMat);

      // Compact, balanced Constellation Ring in Nebula State:
      // Stays 100% inside the 1440x900 viewport throughout full 360-degree rotation—zero bottom/edge clipping!
      const nebAngle = (i / count) * Math.PI * 2 + 0.26;
      const nebR = 3.85 + (i % 2) * 0.72;
      const nebY = 1.85 + Math.sin(i * 1.55) * 0.92;
      const nebulaPos = new THREE.Vector3(Math.cos(nebAngle) * nebR, nebY, Math.sin(nebAngle) * nebR);

      const frameData = {
        id: i,
        group: frameGroup,
        face,
        bezel,
        glowMat,
        canvas,
        texture,
        faceMat,
        motif: def.motif,
        image: null,
        objectUrl: null,
        caption: def.caption,
        date: def.date,
        treePos,
        treeQuat,
        nebulaPos,
        delay: THREE.MathUtils.clamp(t * 0.78 + 0.08, 0, 1),
        phase: i * 0.85,
        focusLerp: 0,
        hoverLerp: 0
      };

      face.userData.frameData = frameData;
      bezel.userData.frameData = frameData;
      this.interactableMeshes.push(face, bezel);

      frameGroup.position.copy(treePos);
      frameGroup.quaternion.copy(treeQuat);

      this.group.add(frameGroup);
      this.frames.push(frameData);
    }
  }

  _redrawFrame(frame) {
    renderPolaroidCardCanvas(frame.canvas, {
      image: frame.image,
      motif: frame.motif,
      seed: frame.id + 1,
      caption: frame.caption,
      date: frame.date
    });
    frame.texture.needsUpdate = true;
  }

  async uploadPhotos(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return 0;

    let loadedCount = 0;
    for (const file of files) {
      const slot = this.frames[this.nextUploadSlot % this.frames.length];
      this.nextUploadSlot = (this.nextUploadSlot + 1) % this.frames.length;

      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = objectUrl;
        });

        if (slot.objectUrl) URL.revokeObjectURL(slot.objectUrl);
        slot.objectUrl = objectUrl;
        slot.image = img;

        const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 26);
        slot.caption = cleanName || '冬日回忆';
        const now = new Date();
        slot.date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

        const oldTex = slot.texture;
        renderPolaroidCardCanvas(slot.canvas, {
          image: slot.image,
          motif: slot.motif,
          seed: slot.id + 1,
          caption: slot.caption,
          date: slot.date
        });
        const newTex = new THREE.CanvasTexture(slot.canvas);
        newTex.colorSpace = THREE.SRGBColorSpace;
        newTex.anisotropy = this.maxAnisotropy;
        newTex.needsUpdate = true;

        slot.texture = newTex;
        slot.faceMat.map = newTex;
        slot.faceMat.needsUpdate = true;
        if (oldTex) oldTex.dispose();

        loadedCount++;
      } catch {
        URL.revokeObjectURL(objectUrl);
      }
    }

    return loadedCount;
  }

  updateFocusedCaption(caption, date) {
    if (!this.focusedFrame) return;
    this.focusedFrame.caption = caption;
    this.focusedFrame.date = date;
    this._redrawFrame(this.focusedFrame);
  }

  focusFrame(frameData) {
    this.focusedFrame = frameData || null;
    return this.focusedFrame;
  }

  clearFocus() {
    this.focusedFrame = null;
  }

  findBestCenterFrame(camera) {
    let best = null;
    let bestScore = Infinity;

    for (const f of this.frames) {
      f.group.getWorldPosition(this.tempPos);
      this.tempNdc.copy(this.tempPos).project(camera);
      if (this.tempNdc.z < -1 || this.tempNdc.z > 1) continue;
      const distFromCenter = Math.hypot(this.tempNdc.x, this.tempNdc.y);
      const depthWeight = this.tempPos.distanceTo(camera.position) * 0.035;
      const score = distFromCenter + depthWeight;
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best || this.frames[0];
  }

  setHoveredFrame(frameData) {
    this.hoveredFrame = frameData || null;
  }

  update(elapsed, delta, morphProgress, introProgress, camera) {
    const smoothRate = Math.min(1, delta * 7.2);
    const night = THREE.MathUtils.clamp(morphProgress, 0, 1);

    // Keep the brushed champagne-gold frame border genuinely gleaming champagne gold even in deep Starry Night!
    const targetBezelEmissive = this.focusedFrame ? 0.62 : THREE.MathUtils.lerp(0.18, 0.56, night);
    this.bezelMat.emissiveIntensity += (targetBezelEmissive - this.bezelMat.emissiveIntensity) * smoothRate;

    camera.getWorldDirection(this.tempForward);
    // Offset focused card slightly upward along camera's local up vector so generous margin sits above the caption editor bar!
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const inspectWorldPos = this.tempTargetPos
      .copy(camera.position)
      .addScaledVector(this.tempForward, 2.42)
      .addScaledVector(camUp, 0.19);

    this.group.updateMatrixWorld();
    const invGroupMatrix = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const localInspectPos = inspectWorldPos.clone().applyMatrix4(invGroupMatrix);
    const parentWorldQuat = new THREE.Quaternion();
    this.group.getWorldQuaternion(parentWorldQuat);
    const localInspectQuat = parentWorldQuat.clone().invert().multiply(camera.quaternion);

    for (let i = 0; i < this.frames.length; i++) {
      const f = this.frames[i];
      const isFocused = this.focusedFrame === f;
      const isHovered = this.hoveredFrame === f && !this.focusedFrame;

      f.focusLerp += ((isFocused ? 1 : 0) - f.focusLerp) * smoothRate;
      f.hoverLerp += ((isHovered ? 1 : 0) - f.hoverLerp) * Math.min(1, delta * 8.0);

      const m = computeWaveMorph(morphProgress, f.delay, 0.3);

      this.tempPos.lerpVectors(f.treePos, f.nebulaPos, m);
      const floatAmp = THREE.MathUtils.lerp(0.025, 0.14, m);
      this.tempPos.y += Math.sin(elapsed * 0.9 + f.phase) * floatAmp;

      const nebWorldPos = this.tempPos.clone().applyMatrix4(this.group.matrixWorld);
      this.tempLookMat.lookAt(camera.position, nebWorldPos, this.tempUp);
      const nebWorldQuat = new THREE.Quaternion().setFromRotationMatrix(this.tempLookMat);
      const nebLocalQuat = parentWorldQuat.clone().invert().multiply(nebWorldQuat);

      this.tempQuat.copy(f.treeQuat).slerp(nebLocalQuat, m);

      if (f.focusLerp > 0.001) {
        this.tempPos.lerp(localInspectPos, f.focusLerp);
        this.tempQuat.slerp(localInspectQuat, f.focusLerp);
      }

      f.group.position.copy(this.tempPos);
      f.group.quaternion.copy(this.tempQuat);

      // Sleek jewelry-like scale on tree -> compact clean gallery card in nebula -> crisp portrait when focused
      const baseScale = THREE.MathUtils.lerp(0.88, 1.12, m) * (0.25 + 0.75 * introProgress);
      const hoverBoost = 1.0 + f.hoverLerp * 0.14;
      const focusScale = THREE.MathUtils.lerp(baseScale * hoverBoost, 1.82, f.focusLerp);
      f.group.scale.setScalar(focusScale);

      // Subtle warm glow only at night/hover; dimmed when focused for zero bloom washout
      const targetGlow = isFocused
        ? 0.05
        : isHovered
        ? 0.52
        : THREE.MathUtils.lerp(0.12, 0.44, m);
      f.glowMat.opacity += (targetGlow - f.glowMat.opacity) * smoothRate;
    }
  }

  dispose() {
    for (const f of this.frames) {
      if (f.objectUrl) URL.revokeObjectURL(f.objectUrl);
      if (f.texture) f.texture.dispose();
      f.faceMat.dispose();
      f.glowMat.dispose();
    }
    this.disposables.forEach((d) => {
      if (d && typeof d.dispose === 'function') d.dispose();
    });
  }
}
