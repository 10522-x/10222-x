import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

/**
 * Adaptive One-Euro Filter (Casiez et al.):
 * Rock-steady jitter suppression when the hand holds still,
 * instantly ramping cutoff frequency for near-zero latency during motion!
 */
class OneEuroFilter {
  constructor(minCutoff = 1.8, beta = 4.6, dCutoff = 1.2) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }

  reset(value = null) {
    this.xPrev = value;
    this.dxPrev = 0;
  }

  _alpha(cutoff, dt) {
    const tau = 1.0 / (2.0 * Math.PI * Math.max(0.001, cutoff));
    return 1.0 / (1.0 + tau / Math.max(0.001, dt));
  }

  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const safeDt = Math.max(0.004, Math.min(0.1, dt));
    const dx = (x - this.xPrev) / safeDt;
    const aD = this._alpha(this.dCutoff, safeDt);
    const dxHat = this.dxPrev + aD * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this._alpha(cutoff, safeDt);
    const xHat = this.xPrev + aX * (x - this.xPrev);
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

function dist3D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.hypot(dx, dy, dz);
}

function dotNormalized3D(p0, p1, p2) {
  const ax = p1.x - p0.x;
  const ay = p1.y - p0.y;
  const az = (p1.z || 0) - (p0.z || 0);
  const bx = p2.x - p1.x;
  const by = p2.y - p1.y;
  const bz = (p2.z || 0) - (p1.z || 0);
  const la = Math.hypot(ax, ay, az);
  const lb = Math.hypot(bx, by, bz);
  if (la < 1e-6 || lb < 1e-6) return 0;
  return (ax * bx + ay * by + az * bz) / (la * lb);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/**
 * Anatomically proportioned 21-point hand landmark templates centered around palm (0, 0)
 * in normalized screen offsets, continuously blended in the no-camera Virtual Gesture Simulator.
 */
const SIM_POSES = {
  open: [
    [0.0, 0.24],
    [-0.08, 0.19], [-0.15, 0.12], [-0.21, 0.05], [-0.26, -0.02],
    [-0.08, 0.04], [-0.11, -0.07], [-0.13, -0.16], [-0.14, -0.24],
    [-0.02, 0.02], [-0.02, -0.10], [-0.02, -0.20], [-0.02, -0.28],
    [0.04, 0.04], [0.06, -0.08], [0.08, -0.17], [0.09, -0.25],
    [0.10, 0.07], [0.14, -0.02], [0.17, -0.10], [0.19, -0.16]
  ],
  fist: [
    [0.0, 0.21],
    [-0.08, 0.16], [-0.12, 0.09], [-0.08, 0.03], [-0.02, 0.03],
    [-0.07, 0.04], [-0.08, -0.03], [-0.06, 0.02], [-0.05, 0.06],
    [-0.01, 0.03], [-0.01, -0.04], [-0.01, 0.02], [-0.01, 0.07],
    [0.04, 0.04], [0.05, -0.03], [0.04, 0.03], [0.03, 0.08],
    [0.09, 0.07], [0.10, 0.01], [0.09, 0.05], [0.08, 0.09]
  ],
  pinch: [
    [0.0, 0.23],
    [-0.08, 0.18], [-0.13, 0.11], [-0.12, 0.02], [-0.07, -0.05],
    [-0.06, 0.04], [-0.08, -0.04], [-0.08, -0.09], [-0.068, -0.055],
    [0.0, 0.02], [0.01, -0.08], [0.02, -0.16], [0.03, -0.22],
    [0.05, 0.04], [0.07, -0.06], [0.09, -0.13], [0.10, -0.19],
    [0.10, 0.07], [0.13, -0.01], [0.15, -0.07], [0.17, -0.12]
  ],
  point: [
    [0.0, 0.22],
    [-0.08, 0.17], [-0.13, 0.10], [-0.10, 0.04], [-0.05, 0.03],
    [-0.06, 0.04], [-0.07, -0.08], [-0.08, -0.18], [-0.085, -0.28],
    [0.0, 0.03], [0.0, -0.03], [0.0, 0.03], [0.0, 0.08],
    [0.05, 0.04], [0.06, -0.02], [0.05, 0.04], [0.04, 0.09],
    [0.10, 0.07], [0.11, 0.02], [0.10, 0.06], [0.09, 0.10]
  ]
};

export class GestureController {
  constructor({ videoEl, canvasEl, panelEl, statusTitleEl, statusHintEl, dotEl, simControlsEl, simSliderEl, callbacks }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.panelEl = panelEl;
    this.statusTitleEl = statusTitleEl;
    this.statusHintEl = statusHintEl;
    this.dotEl = dotEl;
    this.simControlsEl = simControlsEl;
    this.simSliderEl = simSliderEl;
    this.callbacks = callbacks;

    this.handLandmarker = null;
    this.stream = null;
    this.active = false;
    this.mode = 'off'; // 'off' | 'camera' | 'simulated'
    this.initializing = false;
    this.lastVideoTime = -1;
    this.lastDetectTs = 0;

    // Visual-only fast skeleton smoothing (keeps corner preview crisp without adding control lag!)
    this.visualLandmarks = null;

    // Adaptive One-Euro filters for zero-lag, jitter-free 60fps hand control
    this.filterX = new OneEuroFilter(1.9, 5.4, 1.2);
    this.filterY = new OneEuroFilter(1.9, 5.4, 1.2);
    this.filterOpen = new OneEuroFilter(1.7, 4.4, 1.2);
    this.filterTipX = new OneEuroFilter(2.1, 6.2, 1.2);
    this.filterTipY = new OneEuroFilter(2.1, 6.2, 1.2);

    // Continuous hand state (updated on camera frames & smoothly projected at 60fps!)
    this.hasHand = false;
    this.handLostFrames = 0;
    this.anchorX = 0;
    this.anchorY = 0;
    this.prevAnchorX = null;
    this.prevAnchorY = null;
    this.currentOpenness = 0; // Continuous [0 = fist/daytime .. 1 = wide open/starry night]

    // Anti-false-positive pinch state (requires middle/ring/pinky extended!)
    this.isPinching = false;
    this.pinchHoldFrames = 0;
    this.pinchReleaseFrames = 0;

    // Single index-finger pointing air-writing state (index extended, middle/ring/pinky curled!)
    this.isPointing = false;
    this.pointTime = 0;
    this.palmSweep = null;
    this.penDown = false;
    this.waitForRelease = false;

    // Virtual simulator state (auto-fallback when no camera)
    this.simOpenness = 0;
    this.simTargetOpenness = 0;
    this.simPointerX = 0.5;
    this.simPointerY = 0.5;
    this.simPrevX = null;
    this.simPrevY = null;
    this.simTime = 0;
    this.simPinchToggle = false;
    this.simPointToggle = false;
    this.simLeftMouseDown = false;
    this.simRightMouseDown = false;
    this.simKey3Down = false;

    this._bindSimulatorInputs();
  }

  _bindSimulatorInputs() {
    if (this.simControlsEl) {
      this.simButtons = Array.from(this.simControlsEl.querySelectorAll('[data-sim-pose]'));
      this.simButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.mode !== 'simulated') return;
          const pose = btn.getAttribute('data-sim-pose');
          this._triggerSimAction(pose);
        });
      });
    } else {
      this.simButtons = [];
    }

    if (this.simSliderEl) {
      this.simSliderEl.addEventListener('input', (e) => {
        e.stopPropagation();
        if (this.mode !== 'simulated') return;
        const val = clamp01(parseFloat(e.target.value) / 100);
        this._setSimulatedOpenness(val);
      });
      this.simSliderEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    }

    this._onSimPointerMove = (e) => {
      if (this.mode !== 'simulated') return;
      this.simPointerX = Math.max(0.04, Math.min(0.96, e.clientX / Math.max(1, window.innerWidth)));
      this.simPointerY = Math.max(0.06, Math.min(0.94, e.clientY / Math.max(1, window.innerHeight)));
    };

    this._onSimWheel = (e) => {
      if (this.mode !== 'simulated' || this.isPinching || this.isPointing) return;
      // Smooth continuous scroll-to-open/close hand in no-camera demo mode!
      e.preventDefault();
      const step = -Math.sign(e.deltaY) * 0.085;
      this._setSimulatedOpenness(clamp01(this.simTargetOpenness + step));
    };

    this._onSimMouseDown = (e) => {
      if (this.mode !== 'simulated') return;
      if (e.button === 0 && this.isPointing) {
        if (e.target && e.target.closest && e.target.closest('.gesture-panel, .glass-dock, .snow-write-bar, .photo-inspector-bar')) {
          return;
        }
        this.simLeftMouseDown = true;
        return;
      }
      if (e.button !== 2) return;
      this.simRightMouseDown = true;
      this._syncSimPinch();
    };

    this._onSimMouseUp = (e) => {
      if (this.mode !== 'simulated') return;
      if (e.button === 0 && this.simLeftMouseDown) {
        this.simLeftMouseDown = false;
        return;
      }
      if (e.button !== 2) return;
      this.simRightMouseDown = false;
      this._syncSimPinch();
    };

    this._onSimContextMenu = (e) => {
      if (this.mode === 'simulated') {
        e.preventDefault();
      }
    };

    this._onSimKeyDown = (e) => {
      if (this.mode !== 'simulated') return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === '1') {
        this._triggerSimAction('open');
      } else if (e.key === '2') {
        this._triggerSimAction('fist');
      } else if (e.key === '3' && !this.simKey3Down) {
        this.simKey3Down = true;
        this._syncSimPinch();
      } else if (e.key === '4') {
        this._triggerSimAction('write');
      }
    };

    this._onSimKeyUp = (e) => {
      if (this.mode !== 'simulated') return;
      if (e.key === '3') {
        this.simKey3Down = false;
        this._syncSimPinch();
      }
    };

    window.addEventListener('pointermove', this._onSimPointerMove);
    window.addEventListener('wheel', this._onSimWheel, { passive: false });
    window.addEventListener('mousedown', this._onSimMouseDown);
    window.addEventListener('mouseup', this._onSimMouseUp);
    window.addEventListener('contextmenu', this._onSimContextMenu);
    window.addEventListener('keydown', this._onSimKeyDown);
    window.addEventListener('keyup', this._onSimKeyUp);
  }

  _setSimulatedOpenness(val) {
    if (this.simPinchToggle || this.isPinching) {
      this.simPinchToggle = false;
      this._syncSimPinch();
    }
    if (this.simPointToggle || this.isPointing) {
      this._setSimPointing(false);
    }
    this.simTargetOpenness = clamp01(val);
    if (this.simSliderEl) {
      this.simSliderEl.value = String(Math.round(this.simTargetOpenness * 100));
    }
    this._updateSimButtonHighlights();
  }

  _setSimPointing(enabled) {
    const next = Boolean(enabled);
    if (next === this.isPointing && next === this.simPointToggle) return;
    if (next && (this.simPinchToggle || this.isPinching)) {
      this.simPinchToggle = false;
      this._syncSimPinch();
    }
    this.simPointToggle = next;
    this.isPointing = next;
    this.simLeftMouseDown = false;
    this.simPrevX = null;
    this.simPrevY = null;
    if (next) {
      this._setStatus('虚拟食指 · 雪地写字', '按住左键在雪地落笔 · 再点写雪退出');
    } else {
      this._setStatus('虚拟手势 · 自由环视', '移鼠360°跟手转 · 滚轮/滑块调张开大小');
      if (this.callbacks.onAirWrite) this.callbacks.onAirWrite(false, 0, 0, false);
    }
    this._updateSimButtonHighlights();
  }

  releaseSimulatedPointing() {
    if (this.mode === 'simulated' && (this.isPointing || this.simPointToggle)) {
      this._setSimPointing(false);
    }
  }

  syncExternalMorph(morphVal) {
    if (this.mode === 'simulated') {
      this.simTargetOpenness = clamp01(morphVal);
      if (this.simSliderEl) {
        this.simSliderEl.value = String(Math.round(this.simTargetOpenness * 100));
      }
      this._updateSimButtonHighlights();
    }
  }

  _triggerSimAction(pose) {
    if (pose === 'pinch') {
      if (this.isPointing) this._setSimPointing(false);
      this.simPinchToggle = !this.simPinchToggle;
      this._syncSimPinch();
      return;
    }

    if (pose === 'write') {
      this._setSimPointing(!this.simPointToggle);
      return;
    }

    if (pose === 'open') {
      this._setSimulatedOpenness(1);
    } else if (pose === 'fist') {
      this._setSimulatedOpenness(0);
    }
  }

  _syncSimPinch() {
    const shouldPinch = this.simPinchToggle || this.simRightMouseDown || this.simKey3Down;
    if (shouldPinch === this.isPinching) return;

    if (shouldPinch && this.isPointing) {
      this._setSimPointing(false);
    }

    this.isPinching = shouldPinch;
    if (shouldPinch) {
      this._setStatus('虚拟手势 · 捏合赏图', '松开右键/3键或再点捏合返回');
      if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(true);
    } else {
      this.simPrevX = null;
      this.simPrevY = null;
      this._setStatus('虚拟手势 · 自由环视', '移鼠360°跟手转 · 滚轮/滑块调张开大小');
      if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(false);
    }
    this._updateSimButtonHighlights();
  }

  releaseSimulatedPinch() {
    if (this.mode !== 'simulated') return;
    if (!this.isPinching && !this.simPinchToggle) return;
    this.simPinchToggle = false;
    this.simRightMouseDown = false;
    this.simKey3Down = false;
    this.isPinching = false;
    this.simPrevX = null;
    this.simPrevY = null;
    this._setStatus('虚拟手势 · 自由环视', '移鼠360°跟手转 · 滚轮/滑块调张开大小');
    this._updateSimButtonHighlights();
  }

  _updateSimButtonHighlights() {
    this.simButtons.forEach((btn) => {
      const p = btn.getAttribute('data-sim-pose');
      let active = false;
      if (p === 'pinch') active = this.isPinching;
      else if (p === 'write') active = this.isPointing;
      else if (p === 'fist') active = !this.isPinching && !this.isPointing && this.simTargetOpenness <= 0.12;
      else if (p === 'open') active = !this.isPinching && !this.isPointing && this.simTargetOpenness >= 0.88;
      btn.classList.toggle('is-active', active);
    });
  }

  async toggle() {
    if (this.initializing) return this.active;
    if (this.active) {
      this.stop();
      return false;
    }
    return this.start();
  }

  async _createLandmarker(vision) {
    const modelUrl =
      'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
    try {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.48,
        minTrackingConfidence: 0.45
      });
    } catch {
      return await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.48,
        minTrackingConfidence: 0.45
      });
    }
  }

  async start() {
    if (this.active || this.initializing) return this.active;
    this.initializing = true;
    this.panelEl.classList.remove('hidden');
    if (this.simControlsEl) this.simControlsEl.classList.add('hidden');
    this._setStatus('正在唤醒摄像头...', '检测摄像头设备与授权');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('NO_CAMERA');
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 60, min: 30 },
          facingMode: 'user'
        },
        audio: false
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      this._setStatus('加载手势模型中...', '正在初始化低延迟3D识别引擎');

      if (!this.handLandmarker) {
        const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
        this.handLandmarker = await this._createLandmarker(vision);
      }

      this.active = true;
      this.mode = 'camera';
      this.visualLandmarks = null;
      this.hasHand = false;
      this.handLostFrames = 0;
      this.prevAnchorX = null;
      this.prevAnchorY = null;
      this.lastVideoTime = -1;
      this.lastDetectTs = performance.now();
      this.filterX.reset();
      this.filterY.reset();
      this.filterOpen.reset();
      this.filterTipX.reset();
      this.filterTipY.reset();
      this.isPointing = false;
      this.pointTime = 0;
      this.waitForRelease = false;

      this._setStatus('手势已就绪', '握拳白天 · 张开星海 · 双指定位写雪');
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, 'camera');
      return true;
    } catch (err) {
      if (this.stream) {
        this.stream.getTracks().forEach((track) => track.stop());
        this.stream = null;
      }
      this.videoEl.srcObject = null;

      if (err && err.name === 'NotAllowedError') {
        this.stop();
        if (this.callbacks.onError) {
          this.callbacks.onError('未获得摄像头授权，已保持鼠标丝滑操控');
        }
        return false;
      }

      this._startSimulatedMode();
      return true;
    } finally {
      this.initializing = false;
    }
  }

  _startSimulatedMode() {
    this.active = true;
    this.mode = 'simulated';
    this.hasHand = true;
    this.visualLandmarks = null;
    this.simOpenness = 0;
    this.simTargetOpenness = 0;
    this.currentOpenness = 0;
    this.simPrevX = null;
    this.simPrevY = null;
    this.simPinchToggle = false;
    this.simPointToggle = false;
    this.simLeftMouseDown = false;
    this.simRightMouseDown = false;
    this.simKey3Down = false;
    this.isPinching = false;
    this.isPointing = false;
    this.filterX.reset();
    this.filterY.reset();
    this.filterOpen.reset(0);
    this.filterTipX.reset();
    this.filterTipY.reset();

    if (this.simSliderEl) this.simSliderEl.value = '0';

    this.panelEl.classList.remove('hidden');
    if (this.simControlsEl) this.simControlsEl.classList.remove('hidden');
    this.dotEl.classList.add('active');
    this._setStatus('虚拟手势 · 握拳白天', '移鼠自由转视角 · 滚轮/滑块控制张开度');
    this._updateSimButtonHighlights();

    if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, 'simulated');
    if (this.callbacks.onHandPresence) this.callbacks.onHandPresence(true);
    if (this.callbacks.onError) {
      this.callbacks.onError('未检测到摄像头，已开启「虚拟手势模拟」：移鼠跟手转视角，滚轮调张开度');
    }
  }

  stop() {
    this.active = false;
    this.mode = 'off';
    this.hasHand = false;
    this.visualLandmarks = null;
    this.prevAnchorX = null;
    this.prevAnchorY = null;
    this.simPrevX = null;
    this.simPrevY = null;
    this.simPinchToggle = false;
    this.simPointToggle = false;
    this.simLeftMouseDown = false;
    this.simRightMouseDown = false;
    this.simKey3Down = false;

    if (this.isPointing) {
      this.isPointing = false;
      this.penDown = false;
      this.palmSweep = null;
      if (this.callbacks.onAirWrite) this.callbacks.onAirWrite(false, 0, 0, false);
    }
    if (this.isPinching) {
      this.isPinching = false;
      if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(false);
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this.panelEl.classList.add('hidden');
    if (this.simControlsEl) this.simControlsEl.classList.add('hidden');
    this.dotEl.classList.remove('active');
    if (this.callbacks.onHandPresence) this.callbacks.onHandPresence(false);
    if (this.callbacks.onStateChange) this.callbacks.onStateChange(false, 'off');
  }

  _setStatus(title, hint) {
    this.statusTitleEl.textContent = title;
    if (hint) this.statusHintEl.textContent = hint;
  }

  update(delta) {
    if (!this.active) return;

    if (this.mode === 'simulated') {
      this._updateSimulated(delta);
      return;
    }

    if (!this.handLandmarker || this.videoEl.readyState < 2) return;

    // 1. Run MediaPipe inference whenever a new webcam frame arrives
    if (this.videoEl.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.videoEl.currentTime;
      const nowMs = performance.now();
      const detectDt = Math.max(0.008, Math.min(0.1, (nowMs - this.lastDetectTs) / 1000));
      this.lastDetectTs = nowMs;

      const result = this.handLandmarker.detectForVideo(this.videoEl, nowMs);
      const rawLandmarks = result.landmarks && result.landmarks[0];
      const worldLandmarks = result.worldLandmarks && result.worldLandmarks[0];

      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

      if (!rawLandmarks || rawLandmarks.length < 21) {
        this.handLostFrames++;
        this.pointTime = 0;
        if (!this.palmSweep?.cleared) this.palmSweep = null;
        if (this.isPointing && this.handLostFrames === 1) this._pausePen();
        // Brief grace window (3 frames ~90ms) prevents brief motion-blur glitches from dropping tracking
        if (this.handLostFrames >= 3) {
          if (this.hasHand) {
            this.hasHand = false;
            this.prevAnchorX = null;
            this.prevAnchorY = null;
            this.filterX.reset();
            this.filterY.reset();
            this.dotEl.classList.remove('active');
            this._setStatus('等待手掌入镜', this.isPointing ? '已提笔 · 双指定位，单指写字' : '握拳白天自由转视角 · 张开渐变星海');
            if (this.callbacks.onHandPresence) this.callbacks.onHandPresence(false);
          }
          if (this.isPinching && this.handLostFrames >= 6) {
            this.isPinching = false;
            this.pinchReleaseFrames = 0;
            if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(false);
          }
        }
      } else {
        this.handLostFrames = 0;
        const justEntered = !this.hasHand;
        if (justEntered) {
          this.hasHand = true;
          this.prevAnchorX = null;
          this.prevAnchorY = null;
          this.filterX.reset();
          this.filterY.reset();
          this.dotEl.classList.add('active');
          if (this.callbacks.onHandPresence) this.callbacks.onHandPresence(true);
        }

        this._updateVisualLandmarks(rawLandmarks, Math.min(0.68, detectDt * 22));
        this._analyzeCameraHand(rawLandmarks, worldLandmarks || rawLandmarks, detectDt);
        this._drawSkeleton(this.visualLandmarks, false);
        this._drawOpennessGauge(this.currentOpenness);
      }
    }

    // 2. Smooth 60fps edge-glide assist when hand comfortably nears frame left/right edge
    //    (allows effortless infinite 360° orbiting even within a fixed webcam FOV!)
    if (this.hasHand && !this.isPinching && !this.isPointing && !this.pointTime && Math.abs(this.anchorX) > 0.62) {
      const excess = (Math.abs(this.anchorX) - 0.62) / 0.38;
      const edgeYaw = -Math.sign(this.anchorX) * excess * excess * 1.45 * delta;
      if (this.callbacks.onOrbitDelta) {
        this.callbacks.onOrbitDelta(edgeYaw, 0);
      }
    }
  }

  _pausePen() {
    this.penDown = false;
    this.pointTime = 0;
    this.filterTipX.reset();
    this.filterTipY.reset();
    this._setStatus('已提笔', '张掌左右擦除 · 停住退出');
    this.callbacks.onAirWrite?.(true, null, null, false);
  }

  finishCameraWriting() {
    if (this.mode !== 'camera' || !this.isPointing) return;
    this.isPointing = false;
    this.penDown = false;
    this.pointTime = 0;
    this.palmSweep = null;
    this.waitForRelease = true;
    this.prevAnchorX = this.prevAnchorY = null;
    this.filterX.reset();
    this.filterY.reset();
    this.callbacks.onAirWrite?.(false, 0, 0, false);
    this._setStatus('写字完成', '收手后可重新伸指写字');
  }

  _updatePalmSweep(lm, dt) {
    // Track the palm, so flexing the fingers alone cannot erase a stroke.
    const x = (lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4;
    const y = (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4;
    this.palmSweep ??= {
      startX: x, startY: y, lastX: x, peak: x, anchor: x,
      still: 0, direction: 0, cleared: false
    };
    const sweep = this.palmSweep;
    if (sweep.cleared) {
      this._setStatus('已抹平', '收掌后继续写雪');
      return;
    }

    if (Math.abs(x - sweep.anchor) > 0.025) {
      sweep.anchor = x;
      sweep.still = 0;
    } else {
      sweep.still += dt;
    }
    if (sweep.still >= 0.45) {
      this.finishCameraWriting();
      return;
    }
    if (Math.abs(y - sweep.startY) > 0.12 || Math.abs(x - sweep.lastX) > 0.13) {
      sweep.startX = x;
      sweep.startY = y;
      sweep.direction = 0;
    }
    sweep.lastX = x;
    if (!sweep.direction && Math.abs(x - sweep.startX) >= 0.14) {
      sweep.direction = Math.sign(x - sweep.startX);
      sweep.peak = x;
    }
    if (sweep.direction * (x - sweep.peak) > 0) sweep.peak = x;
    if (sweep.direction * (sweep.peak - x) >= 0.14) {
      sweep.cleared = true;
      this.callbacks.onSnowClear?.();
      this._setStatus('已抹平', '收掌后继续写雪');
    } else {
      this._setStatus(sweep.direction ? '往回擦一下' : '左右擦除 · 停住退出');
    }
  }

  _updateCameraWriting([index, middle, ring, pinky], lm, dt) {
    const aim = index > 0.58 && ring < 0.45 && pinky < 0.45;
    if (this.waitForRelease) {
      if (aim) return true;
      this.waitForRelease = false;
    }
    if (!this.isPointing) {
      if (!aim) {
        this.pointTime = 0;
        return false;
      }
      this.pointTime += dt;
      if (this.pointTime < 0.12) return true;
      this.isPointing = true;
      this.pinchHoldFrames = 0;
      this._pausePen();
    }

    // Keep the camera and lighting locked across strokes, including a closed fist.
    const palmOpen = Math.min(index, middle, ring, pinky) > 0.68;
    if (palmOpen) {
      if (!this.palmSweep) this._pausePen();
      this._updatePalmSweep(lm, dt);
      return true;
    }
    this.palmSweep = null;
    if (index < 0.48 || ring > 0.55 || pinky > 0.55) {
      this._pausePen();
      return true;
    }

    const tip = lm[8];
    const x = 1 - tip.x;
    const y = tip.y;
    // A tracking jump must never draw a line between two unrelated positions.
    if (this.filterTipX.xPrev !== null &&
        Math.hypot(x - this.filterTipX.xPrev, y - this.filterTipY.xPrev) > 0.16) {
      this._pausePen();
      return true;
    }
    if (middle > 0.46) {
      this.penDown = false;
      this.pointTime = 0;
    } else if (!this.penDown) {
      this.pointTime = middle < 0.30 && aim ? this.pointTime + dt : 0;
      this.penDown = this.pointTime >= 0.065;
    }
    const px = this.filterTipX.filter(x, dt);
    const py = this.filterTipY.filter(y, dt);
    // Map a comfortable fingertip range to the unobstructed foreground snow.
    const ndcX = (clamp01((px - 0.22) / 0.56) - 0.5) * 1.52;
    const ndcY = 0.62 - clamp01((py - 0.12) / 0.48) * 1.16;
    this._setStatus(this.penDown ? '落笔 · 写雪中' : '提笔 · 移动定位', '单指写 · 双指移 · 张掌左右擦');
    this.callbacks.onAirWrite?.(true, ndcX, ndcY, this.penDown);
    return true;
  }

  _analyzeCameraHand(normLm, metricLm, dt) {
    const wrist = metricLm[0];
    const palmScale = Math.max(
      0.04,
      dist3D(wrist, metricLm[9]),
      dist3D(wrist, metricLm[5]),
      dist3D(metricLm[5], metricLm[17])
    );

    // 1. Per-finger 3D curl & reach openness (invariant to camera tilt & distance!)
    const fingers = [
      [5, 6, 7, 8],   // Index
      [9, 10, 11, 12], // Middle
      [13, 14, 15, 16], // Ring
      [17, 18, 19, 20]  // Pinky
    ];

    const fOpen = fingers.map(([mcp, pip, dip, tip]) => {
      const cos1 = dotNormalized3D(metricLm[mcp], metricLm[pip], metricLm[dip]);
      const cos2 = dotNormalized3D(metricLm[pip], metricLm[dip], metricLm[tip]);
      const curlCos = cos1 * 0.58 + cos2 * 0.42;
      const angleScore = clamp01((curlCos - 0.14) / (0.86 - 0.14));

      const tipReach = dist3D(metricLm[tip], wrist) / palmScale;
      const reachScore = clamp01((tipReach - 0.98) / (1.82 - 0.98));

      return angleScore * 0.64 + reachScore * 0.36;
    });

    const otherThreeAvg = (fOpen[1] + fOpen[2] + fOpen[3]) / 3.0;
    if (!this.isPinching && this._updateCameraWriting(fOpen, normLm, dt)) return;

    // 2. Zero-false-positive Pinch detection:
    //    ONLY triggers when thumb+index touch WHILE middle/ring/pinky are clearly open!
    //    (A closed fist has otherThreeAvg < 0.25, so a fist can NEVER falsely trigger pinch!)
    const pinchDist = dist3D(metricLm[4], metricLm[8]) / palmScale;
    const pinchCandidate = pinchDist < 0.34 && otherThreeAvg > 0.50;
    const pinchExit = pinchDist > 0.48 || otherThreeAvg < 0.34;

    if (!this.isPinching) {
      if (pinchCandidate) {
        this.pinchHoldFrames++;
        if (this.pinchHoldFrames >= 3) {
          this.isPinching = true;
          this.pinchHoldFrames = 0;
          this.pinchReleaseFrames = 0;
          this._setStatus('捏合特写 · 赏图', '松开手指恢复自由环视');
          if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(true);
        }
      } else {
        this.pinchHoldFrames = Math.max(0, this.pinchHoldFrames - 1);
      }
    } else {
      if (pinchExit) {
        this.pinchReleaseFrames++;
        if (this.pinchReleaseFrames >= 2) {
          this.isPinching = false;
          this.pinchReleaseFrames = 0;
          this.prevAnchorX = null;
          this.prevAnchorY = null;
          this._setStatus('已松开特写', '握拳白天 · 张开手掌渐变星海');
          if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(false);
        }
      } else {
        this.pinchReleaseFrames = 0;
      }
      return;
    }


    // 3. Continuous Analog Hand-Openness [0 = Fist/Daytime .. 1 = Wide-Open Palm/Starry Night]
    const avg4 = (fOpen[0] + fOpen[1] + fOpen[2] + fOpen[3]) * 0.25;
    const thumbReach = dist3D(metricLm[4], metricLm[17]) / palmScale;
    const thumbCos = dotNormalized3D(metricLm[2], metricLm[3], metricLm[4]);
    const thumbOpen = clamp01((thumbReach - 0.84) / 0.82) * 0.65 + clamp01((thumbCos - 0.35) / 0.56) * 0.35;

    // Inter-finger fan spread (how wide fingertips fan apart when stretching open)
    const fanSpan =
      (dist3D(metricLm[8], metricLm[12]) +
        dist3D(metricLm[12], metricLm[16]) +
        dist3D(metricLm[16], metricLm[20])) /
      (3.0 * palmScale);
    const fanScore = clamp01((fanSpan - 0.22) / 0.34);

    const rawOpen = avg4 * 0.64 + thumbOpen * 0.16 + avg4 * fanScore * 0.20;

    // Calibrate clean fist-to-daytime floor (<= 0.22 -> exact 0.0 Daytime)
    // and full stretched-palm ceiling (>= 0.90 -> exact 1.0 Starry Night Nebula)
    const linOpen = clamp01((rawOpen - 0.22) / (0.90 - 0.22));
    const shapedOpen = linOpen * 0.78 + linOpen * linOpen * (3.0 - 2.0 * linOpen) * 0.22;

    this.currentOpenness = clamp01(this.filterOpen.filter(shapedOpen, dt));
    const isFist = this.currentOpenness <= 0.04;

    if (this.callbacks.onOpennessChange) {
      this.callbacks.onOpennessChange(this.currentOpenness, isFist);
    }

    const pct = Math.round(this.currentOpenness * 100);
    if (isFist) {
      this._setStatus('握拳 · 白天聚树', '上下左右自由跟手转换视角');
    } else if (this.currentOpenness >= 0.92) {
      this._setStatus('五指舒展 · 星海全开', '自由环视星海 · 合拢手指回归白天');
    } else {
      this._setStatus(`手掌张开 · ${pct}%`, '随手掌张合连续渐变昼夜与星尘');
    }

    // 4. Stable 4-Point Palm Centroid -> Direct 360° Free Hand-Following Orbit (X + Y!)
    //    Using wrist + index/middle/pinky knuckles stays rock-steady even while opening/closing fingers!
    const rawCx = (normLm[0].x + normLm[5].x + normLm[9].x + normLm[17].x) * 0.25;
    const rawCy = (normLm[0].y + normLm[5].y + normLm[9].y + normLm[17].y) * 0.25;

    const mirroredX = (0.5 - rawCx) * 2.0; // Right hand movement -> positive X
    const normY = (rawCy - 0.5) * 2.0;     // Downward hand movement -> positive Y

    this.anchorX = this.filterX.filter(mirroredX, dt);
    this.anchorY = this.filterY.filter(normY, dt);

    if (this.prevAnchorX !== null && this.prevAnchorY !== null) {
      const dx = this.anchorX - this.prevAnchorX;
      const dy = this.anchorY - this.prevAnchorY;
      const stepDist = Math.hypot(dx, dy);

      // Ignore sub-pixel sensor micro-noise (< 0.0022) and reject impossible teleport spikes (> 0.65)
      if (stepDist > 0.0022 && stepDist < 0.65) {
        // Direct 1:1 natural hand-drag feel across FULL horizontal 360° + FULL vertical elevation!
        const deltaTheta = -dx * 2.65;
        const deltaPhi = -dy * 1.45;
        if (this.callbacks.onOrbitDelta) {
          this.callbacks.onOrbitDelta(deltaTheta, deltaPhi);
        }
      }
    }

    this.prevAnchorX = this.anchorX;
    this.prevAnchorY = this.anchorY;
  }

  _updateSimulated(delta) {
    this.simTime += delta;

    // Smooth continuous blend of simulated openness [0 .. 1]
    this.simOpenness += (this.simTargetOpenness - this.simOpenness) * (1.0 - Math.exp(-delta * 10.0));
    this.currentOpenness = clamp01(this.simOpenness);

    const cx = 1.0 - (0.20 + this.simPointerX * 0.60);
    const cy = 0.24 + this.simPointerY * 0.52 + Math.sin(this.simTime * 2.0) * 0.008;

    const targetLandmarks = [];
    for (let i = 0; i < 21; i++) {
      let ox;
      let oy;
      if (this.isPinching) {
        ox = SIM_POSES.pinch[i][0];
        oy = SIM_POSES.pinch[i][1];
      } else if (this.isPointing) {
        ox = SIM_POSES.point[i][0];
        oy = SIM_POSES.point[i][1];
      } else {
        const f = SIM_POSES.fist[i];
        const o = SIM_POSES.open[i];
        ox = f[0] + (o[0] - f[0]) * this.currentOpenness;
        oy = f[1] + (o[1] - f[1]) * this.currentOpenness;
      }
      const micro = Math.sin(this.simTime * 2.2 + i * 0.45) * 0.003;
      targetLandmarks.push({
        x: cx + ox * 0.92 + micro,
        y: cy + oy * 0.95 + micro * 0.8,
        z: 0
      });
    }

    this._updateVisualLandmarks(targetLandmarks, Math.min(0.6, delta * 18));

    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this._drawSimulatedBackdrop();
    this._drawSkeleton(this.visualLandmarks, true);
    this._drawOpennessGauge(this.currentOpenness);

    if (this.isPinching) return;

    if (this.isPointing) {
      const ndcX = this.simPointerX * 2.0 - 1.0;
      const ndcY = 1.0 - this.simPointerY * 2.0;
      if (this.callbacks.onAirWrite) {
        this.callbacks.onAirWrite(true, ndcX, ndcY, this.simLeftMouseDown);
      }
      return;
    }

    if (this.callbacks.onOpennessChange) {
      this.callbacks.onOpennessChange(this.currentOpenness, this.currentOpenness <= 0.04);
    }

    const pct = Math.round(this.currentOpenness * 100);
    if (this.currentOpenness <= 0.04) {
      this._setStatus('虚拟手势 · 握拳白天', '移鼠360°自由转视角 · 滚轮/滑块调张开度');
    } else if (this.currentOpenness >= 0.92) {
      this._setStatus('虚拟手势 · 星海全开', '移鼠360°自由转视角 · 滚轮/2键回归白天');
    } else {
      this._setStatus(`虚拟手势 · 张开 ${pct}%`, '随手掌张合连续渐变昼夜与星尘');
    }

    // Direct free-follow mouse-hand orbit in ALL directions (X + Y + gentle 360° edge glide!)
    const normX = (this.simPointerX - 0.5) * 2.0;
    const normY = (this.simPointerY - 0.5) * 2.0;
    this.anchorX = this.filterX.filter(normX, delta);
    this.anchorY = this.filterY.filter(normY, delta);

    if (this.simPrevX !== null && this.simPrevY !== null) {
      const dx = this.anchorX - this.simPrevX;
      const dy = this.anchorY - this.simPrevY;
      let deltaTheta = -dx * 2.4;
      const deltaPhi = -dy * 1.25;

      if (Math.abs(this.anchorX) > 0.72) {
        const excess = (Math.abs(this.anchorX) - 0.72) / 0.28;
        deltaTheta -= Math.sign(this.anchorX) * excess * excess * 1.2 * delta;
      }

      if (this.callbacks.onOrbitDelta) {
        this.callbacks.onOrbitDelta(deltaTheta, deltaPhi);
      }
    }

    this.simPrevX = this.anchorX;
    this.simPrevY = this.anchorY;
  }

  _drawSimulatedBackdrop() {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, 'rgba(34, 48, 72, 0.36)');
    grad.addColorStop(1, 'rgba(8, 12, 22, 0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(232, 198, 130, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 22, 0, Math.PI * 2);
    ctx.moveTo(w * 0.5 - 30, h * 0.5);
    ctx.lineTo(w * 0.5 + 30, h * 0.5);
    ctx.moveTo(w * 0.5, h * 0.5 - 30);
    ctx.lineTo(w * 0.5, h * 0.5 + 30);
    ctx.stroke();
  }

  _drawOpennessGauge(openness) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;
    const pad = 12;
    const barW = w - pad * 2;
    const barH = 3.5;
    const y = h - 10;

    ctx.fillStyle = 'rgba(255, 245, 230, 0.16)';
    ctx.beginPath();
    ctx.roundRect(pad, y, barW, barH, 2);
    ctx.fill();

    const fillW = Math.max(4, barW * clamp01(openness));
    const grad = ctx.createLinearGradient(pad, 0, pad + barW, 0);
    grad.addColorStop(0, '#ffd4a3');
    grad.addColorStop(1, '#9cc2ff');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(pad, y, fillW, barH, 2);
    ctx.fill();
  }

  _updateVisualLandmarks(rawLandmarks, alpha) {
    if (!this.visualLandmarks) {
      this.visualLandmarks = rawLandmarks.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z || 0 }));
      return;
    }
    const a = clamp01(alpha);
    for (let i = 0; i < 21; i++) {
      this.visualLandmarks[i].x += (rawLandmarks[i].x - this.visualLandmarks[i].x) * a;
      this.visualLandmarks[i].y += (rawLandmarks[i].y - this.visualLandmarks[i].y) * a;
      this.visualLandmarks[i].z += ((rawLandmarks[i].z || 0) - this.visualLandmarks[i].z) * a;
    }
  }

  _drawSkeleton(lm, isSimulated) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    const toPt = (p) => ({ x: (1 - p.x) * w, y: p.y * h });

    ctx.strokeStyle = this.isPointing
      ? 'rgba(255, 224, 152, 0.96)'
      : this.isPinching
      ? 'rgba(255, 196, 118, 0.96)'
      : isSimulated
      ? 'rgba(232, 198, 130, 0.86)'
      : 'rgba(232, 198, 130, 0.78)';
    ctx.lineWidth = isSimulated ? 1.85 : 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = toPt(lm[a]);
      const pb = toPt(lm[b]);
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
    }
    ctx.stroke();

    if (this.isPointing) {
      const p8 = toPt(lm[8]);
      const halo = ctx.createRadialGradient(p8.x, p8.y, 1.5, p8.x, p8.y, 17);
      halo.addColorStop(0, 'rgba(255, 238, 186, 0.95)');
      halo.addColorStop(0.55, 'rgba(255, 194, 108, 0.42)');
      halo.addColorStop(1, 'rgba(255, 194, 108, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p8.x, p8.y, 17, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.isPinching) {
      const p4 = toPt(lm[4]);
      const p8 = toPt(lm[8]);
      const mx = (p4.x + p8.x) * 0.5;
      const my = (p4.y + p8.y) * 0.5;
      const halo = ctx.createRadialGradient(mx, my, 2, mx, my, 18);
      halo.addColorStop(0, 'rgba(255, 200, 120, 0.85)');
      halo.addColorStop(1, 'rgba(255, 200, 120, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < lm.length; i++) {
      const p = toPt(lm[i]);
      const isPinchTip = i === 4 || i === 8;
      ctx.fillStyle = isPinchTip ? '#FFB86C' : '#F6E3B4';
      ctx.beginPath();
      ctx.arc(p.x, p.y, isPinchTip ? 3.4 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('pointermove', this._onSimPointerMove);
    window.removeEventListener('wheel', this._onSimWheel);
    window.removeEventListener('mousedown', this._onSimMouseDown);
    window.removeEventListener('mouseup', this._onSimMouseUp);
    window.removeEventListener('contextmenu', this._onSimContextMenu);
    window.removeEventListener('keydown', this._onSimKeyDown);
    window.removeEventListener('keyup', this._onSimKeyUp);
    if (this.handLandmarker) {
      this.handLandmarker.close();
      this.handLandmarker = null;
    }
  }
}
