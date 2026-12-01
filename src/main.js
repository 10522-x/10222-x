import './style.css';
import * as THREE from 'three';
import { SceneManager } from './scene/SceneManager.js';
import { StardustTree } from './scene/StardustTree.js';
import { LuxuryOrnaments } from './scene/LuxuryOrnaments.js';
import { MiniatureBase } from './scene/MiniatureBase.js';
import { WinterWorld } from './scene/WinterWorld.js';
import { PhotoGallery } from './scene/PhotoGallery.js';
import { GestureController } from './interaction/GestureController.js';
import { WinterAudioEngine } from './audio/WinterAudioEngine.js';
import { HudController } from './ui/HudController.js';

class LumiereChristmasApp {
  constructor() {
    this.container = document.getElementById('canvas-root');
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };

    // Animation state
    this.targetMorph = 0; // 0 = Daytime Tree State, 1 = Starry Night Nebula State
    this.currentMorph = 0;
    this.morphVelocity = 0;
    this.morphControlMode = 'discrete'; // 'discrete' (button/Space spring) | 'continuous' (real-time hand openness)
    this.lastAudioZone = 'day';
    // Start fully revealed (intro curtain handles the gentle opening fade—never shrink tree boughs to a pole!)
    this.introProgress = 1;
    this.elapsed = 0;
    this.rafId = null;

    // 1. Core 3D Scene, Lighting & Post-processing
    this.sceneManager = new SceneManager(this.container);

    // Master rotating tree/constellation assembly
    this.assemblyGroup = new THREE.Group();
    this.sceneManager.scene.add(this.assemblyGroup);

    // 2. Three-Layer Composite Tree + 360° Ice & Snow Winter World + Gilded Photo Wall
    this.stardustTree = new StardustTree();
    this.ornaments = new LuxuryOrnaments();
    this.miniatureBase = new MiniatureBase();
    this.winterWorld = new WinterWorld();
    this.photoGallery = new PhotoGallery(this.sceneManager.renderer);

    this.assemblyGroup.add(this.stardustTree.group);
    this.assemblyGroup.add(this.ornaments.group);
    this.assemblyGroup.add(this.photoGallery.group);
    // Mirror ice lake & surrounding 360° snowy alpine world stay anchored in space
    this.sceneManager.scene.add(this.miniatureBase.group);
    this.sceneManager.scene.add(this.winterWorld.group);

    // 3. Procedural Winter Audio Engine
    this.audio = new WinterAudioEngine();

    // 4. Minimalist Glassmorphism HUD
    this.hud = new HudController({
      onToggleGesture: () => this._handleToggleGesture(),
      onUploadFiles: (files) => this._handleUploadFiles(files),
      onToggleMorph: () => this.setMorphTarget(this.targetMorph < 0.5 ? 1 : 0),
      onToggleAudio: () => this._handleToggleAudio(),
      onCaptionChange: (caption, date) => this.photoGallery.updateFocusedCaption(caption, date),
      onClosePhoto: () => this._dismissFocusedPhoto()
    });

    // 5. MediaPipe Hand Gesture Controller (One-Euro zero-lag tracking + continuous openness + 360° free orbit)
    this.gesture = new GestureController({
      videoEl: document.getElementById('gesture-video'),
      canvasEl: document.getElementById('gesture-canvas'),
      panelEl: document.getElementById('gesture-panel'),
      statusTitleEl: document.getElementById('gesture-status-title'),
      statusHintEl: document.getElementById('gesture-status-hint'),
      dotEl: document.getElementById('gesture-dot'),
      simControlsEl: document.getElementById('gesture-sim-controls'),
      simSliderEl: document.getElementById('gesture-openness-slider'),
      callbacks: {
        onStateChange: (active, mode) => {
          this.sceneManager.gestureControlActive = active;
          this.sceneManager.gestureHandTracking = active && mode === 'simulated';
          this.sceneManager.controls.enabled = !active || mode === 'camera';
          if (active) {
            this.sceneManager.syncGestureOrbitFromCamera();
          } else {
            this.morphControlMode = 'discrete';
          }
          this.hud.setGestureState(active);
        },
        onHandPresence: (hasHand) => {
          this.sceneManager.gestureHandTracking = hasHand;
          if (hasHand) {
            this.sceneManager.syncGestureOrbitFromCamera();
          }
          // In camera mode, mouse orbit stays effortlessly usable whenever hand leaves the frame!
          if (this.gesture.mode === 'camera' && !this.photoGallery.focusedFrame) {
            this.sceneManager.controls.enabled = !hasHand;
          }
        },
        onOpennessChange: (openness) => {
          this.setContinuousMorph(openness);
        },
        onOrbitDelta: (deltaTheta, deltaPhi) => {
          if (!this.photoGallery.focusedFrame) {
            this.sceneManager.nudgeGestureOrbit(deltaTheta, deltaPhi);
          }
        },
        onPinchChange: (isPinching) => {
          if (isPinching) {
            const best = this.photoGallery.findBestCenterFrame(this.sceneManager.camera);
            this._focusPhoto(best);
          } else {
            this._dismissFocusedPhoto();
          }
        },
        onError: (msg) => {
          this.hud.showToast(msg, 3400);
        }
      }
    });

    this._bindCanvasInteractions();
    this._bindLifecycle();

    // Graceful starlight intro curtain dismiss
    setTimeout(() => this.hud.dismissIntro(), 380);
    this._animate();
  }

  setMorphTarget(target) {
    const clamped = target >= 0.5 ? 1 : 0;
    this.morphControlMode = 'discrete';
    this.gesture.syncExternalMorph(clamped);
    if (clamped === this.targetMorph) return;
    this.targetMorph = clamped;
    this.lastAudioZone = clamped === 1 ? 'night' : 'day';
    this.hud.setMorphState(clamped === 1);
    this.audio.playMorphChime(clamped === 1);
    if (this.photoGallery.focusedFrame) {
      this._dismissFocusedPhoto();
    }
  }

  setContinuousMorph(openness) {
    const val = THREE.MathUtils.clamp(openness, 0, 1);
    this.morphControlMode = 'continuous';
    this.targetMorph = val;
    this.hud.setMorphState(val >= 0.5);

    // Subtle non-spamming celesta cue when smoothly arriving at full Daytime or full Starry Night
    if (val <= 0.06 && this.lastAudioZone !== 'day') {
      this.lastAudioZone = 'day';
      this.audio.playMorphChime(false);
    } else if (val >= 0.90 && this.lastAudioZone !== 'night') {
      this.lastAudioZone = 'night';
      this.audio.playMorphChime(true);
    } else if (val > 0.25 && val < 0.75) {
      this.lastAudioZone = 'mid';
    }
  }

  async _handleToggleGesture() {
    const active = await this.gesture.toggle();
    if (active && this.gesture.mode === 'camera') {
      this.hud.showToast('手势操控已开启 · 握拳白天自由转视角，张开手掌渐变星海');
    }
  }

  async _handleUploadFiles(files) {
    const count = await this.photoGallery.uploadPhotos(files);
    if (count > 0) {
      this.hud.showToast(`已装裱 ${count} 张珍藏照片至鎏金相框`);
      this.audio.playPhotoChime(true);
    }
  }

  _handleToggleAudio() {
    const enabled = this.audio.toggle();
    this.hud.setAudioState(enabled);
  }

  _focusPhoto(frameData) {
    if (!frameData) return;
    const changed = this.photoGallery.focusedFrame !== frameData;
    this.photoGallery.focusFrame(frameData);
    this.hud.showPhotoInspector(frameData);
    this.sceneManager.controls.enabled = false;
    if (changed) this.audio.playPhotoChime(true);
  }

  _dismissFocusedPhoto() {
    if (!this.photoGallery.focusedFrame) return;
    this.photoGallery.clearFocus();
    this.hud.showPhotoInspector(null);
    this.gesture.releaseSimulatedPinch();
    this.sceneManager.controls.enabled = !this.gesture.active;
    this.audio.playPhotoChime(false);
  }

  _bindCanvasInteractions() {
    const dom = this.sceneManager.renderer.domElement;

    const updatePointer = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos.x = e.clientX;
      this.pointerDownPos.y = e.clientY;
    });

    dom.addEventListener('pointermove', (e) => {
      updatePointer(e);
      if (this.photoGallery.focusedFrame) {
        this.container.classList.remove('pointer-hover');
        return;
      }
      this.raycaster.setFromCamera(this.pointer, this.sceneManager.camera);
      const hits = this.raycaster.intersectObjects(this.photoGallery.interactableMeshes, false);
      const hitFrame = hits.length > 0 ? hits[0].object.userData.frameData : null;
      this.photoGallery.setHoveredFrame(hitFrame);
      this.container.classList.toggle('pointer-hover', Boolean(hitFrame));
    });

    dom.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 6) return; // Ignore orbit drag releases

      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.sceneManager.camera);
      const hits = this.raycaster.intersectObjects(this.photoGallery.interactableMeshes, false);
      const hitFrame = hits.length > 0 ? hits[0].object.userData.frameData : null;

      if (hitFrame) {
        if (this.photoGallery.focusedFrame === hitFrame) {
          this._dismissFocusedPhoto();
        } else {
          this._focusPhoto(hitFrame);
        }
      } else if (this.photoGallery.focusedFrame) {
        this._dismissFocusedPhoto();
      }
    });
  }

  _bindLifecycle() {
    this._onResize = () => {
      this.sceneManager.resize();
      this.stardustTree.onResize();
      this.miniatureBase.onResize();
      this.winterWorld.onResize();
    };
    window.addEventListener('resize', this._onResize);

    window.addEventListener('beforeunload', () => this.dispose());
  }

  _animate() {
    this.rafId = requestAnimationFrame(() => this._animate());

    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += delta;

    // Gentle starlight reveal over first 2.2 seconds
    if (this.introProgress < 1) {
      this.introProgress = Math.min(1, this.introProgress + delta * 0.55);
    }

    // Morph interpolation:
    // - Continuous hand openness: immediate silky critically-damped follow (zero rubber-band lag!)
    // - Discrete button / Space toggle: serene cinematic spring sweep
    if (this.morphControlMode === 'continuous') {
      const follow = 1.0 - Math.exp(-delta * 11.5);
      this.currentMorph = THREE.MathUtils.clamp(
        this.currentMorph + (this.targetMorph - this.currentMorph) * follow,
        0,
        1
      );
      this.morphVelocity = 0;
    } else {
      const stiffness = 11.0;
      const damping = 6.2;
      const force = (this.targetMorph - this.currentMorph) * stiffness;
      this.morphVelocity = (this.morphVelocity + force * delta) * Math.exp(-damping * delta);
      this.currentMorph = THREE.MathUtils.clamp(this.currentMorph + this.morphVelocity * delta, 0, 1);
    }

    // Subtle serene auto-rotation of the tree/constellation (pauses smoothly while inspecting a photo or hand steering)
    // Note: gifts, reindeer & bollards stay grounded on the unified connected snowy peninsula!
    const isInspecting = Boolean(this.photoGallery.focusedFrame);
    const handSteering = this.gesture.active && this.gesture.hasHand;
    if (!isInspecting && !handSteering) {
      const rotSpeed = THREE.MathUtils.lerp(0.11, 0.032, this.currentMorph);
      this.assemblyGroup.rotation.y += rotSpeed * delta;
    }

    // Update hand gesture tracking (when enabled)
    this.gesture.update(delta);

    // Update 3D scene layers
    this.sceneManager.update(this.elapsed, delta, this.currentMorph, isInspecting);
    this.stardustTree.update(this.elapsed, this.currentMorph, this.introProgress);
    this.ornaments.update(this.elapsed, this.currentMorph, this.introProgress);
    this.miniatureBase.update(this.elapsed, this.currentMorph, this.introProgress);
    this.winterWorld.update(this.elapsed, this.currentMorph);
    document.body.classList.toggle('is-night', this.currentMorph > 0.48);
    this.photoGallery.update(
      this.elapsed,
      delta,
      this.currentMorph,
      this.introProgress,
      this.sceneManager.camera
    );

    this.sceneManager.render();
  }

  dispose() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.gesture.dispose();
    this.audio.dispose();
    this.stardustTree.dispose();
    this.ornaments.dispose();
    this.miniatureBase.dispose();
    this.winterWorld.dispose();
    this.photoGallery.dispose();
    this.sceneManager.dispose();
  }
}

new LumiereChristmasApp();
