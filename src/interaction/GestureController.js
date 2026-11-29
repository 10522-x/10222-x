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
 * Anatomically proportioned 21-point hand landmark templates centered around palm (0, 0)
 * in normalized screen offsets, used for the no-camera Virtual Gesture Simulator.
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
  neutral: [
    [0.0, 0.23],
    [-0.08, 0.18], [-0.14, 0.11], [-0.18, 0.04], [-0.20, -0.02],
    [-0.07, 0.04], [-0.09, -0.06], [-0.10, -0.13], [-0.10, -0.19],
    [-0.01, 0.02], [-0.01, -0.08], [-0.01, -0.16], [-0.01, -0.22],
    [0.04, 0.04], [0.05, -0.06], [0.06, -0.13], [0.07, -0.19],
    [0.09, 0.07], [0.12, -0.01], [0.14, -0.07], [0.15, -0.12]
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
  ]
};

export class GestureController {
  constructor({ videoEl, canvasEl, panelEl, statusTitleEl, statusHintEl, dotEl, simControlsEl, callbacks }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.panelEl = panelEl;
    this.statusTitleEl = statusTitleEl;
    this.statusHintEl = statusHintEl;
    this.dotEl = dotEl;
    this.simControlsEl = simControlsEl;
    this.callbacks = callbacks;

    this.handLandmarker = null;
    this.stream = null;
    this.active = false;
    this.mode = 'off'; // 'off' | 'camera' | 'simulated'
    this.initializing = false;
    this.lastVideoTime = -1;

    // EMA low-pass filtered landmark array (21 x {x,y,z})
    this.smoothedLandmarks = null;
    this.emaAlpha = 0.28;

    // EMA smoothed palm center for camera orbit
    this.palmX = 0;
    this.palmY = 0;
    this.hasHand = false;

    // Gesture debounce & hysteresis state
    this.pendingPose = null;
    this.pendingFrames = 0;
    this.activePose = 'idle';
    this.isPinching = false;
    this.pinchHoldFrames = 0;
    this.pinchReleaseFrames = 0;

    // Virtual simulator state (auto-fallback when no camera)
    this.simPose = 'neutral';
    this.simPointerX = 0.5;
    this.simPointerY = 0.5;
    this.simTime = 0;
    this.simPinchToggle = false;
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

    this._onSimPointerMove = (e) => {
      if (this.mode !== 'simulated') return;
      this.simPointerX = Math.max(0.08, Math.min(0.92, e.clientX / Math.max(1, window.innerWidth)));
      this.simPointerY = Math.max(0.12, Math.min(0.88, e.clientY / Math.max(1, window.innerHeight)));
    };

    this._onSimMouseDown = (e) => {
      if (this.mode !== 'simulated' || e.button !== 2) return;
      this.simRightMouseDown = true;
      this._syncSimPinch();
    };

    this._onSimMouseUp = (e) => {
      if (this.mode !== 'simulated' || e.button !== 2) return;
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
    window.addEventListener('mousedown', this._onSimMouseDown);
    window.addEventListener('mouseup', this._onSimMouseUp);
    window.addEventListener('contextmenu', this._onSimContextMenu);
    window.addEventListener('keydown', this._onSimKeyDown);
    window.addEventListener('keyup', this._onSimKeyUp);
  }

  _triggerSimAction(pose) {
    if (pose === 'pinch') {
      this.simPinchToggle = !this.simPinchToggle;
      this._syncSimPinch();
      return;
    }

    // Release pinch if switching to open/fist
    if (this.simPinchToggle || this.isPinching) {
      this.simPinchToggle = false;
      this._syncSimPinch();
    }

    this.simPose = pose;
    this._updateSimButtonHighlights();

    if (pose === 'open') {
      this._setStatus('虚拟手势 · 五指张开', '星尘与照片墙舒展为星海');
      if (this.callbacks.onMorphCommand) this.callbacks.onMorphCommand(1);
    } else if (pose === 'fist') {
      this._setStatus('虚拟手势 · 握拳合拢', '星海汇聚点亮鎏金圣诞树');
      if (this.callbacks.onMorphCommand) this.callbacks.onMorphCommand(0);
    }
  }

  _syncSimPinch() {
    const shouldPinch = this.simPinchToggle || this.simRightMouseDown || this.simKey3Down;
    if (shouldPinch === this.isPinching) return;

    this.isPinching = shouldPinch;
    if (shouldPinch) {
      this.simPose = 'pinch';
      this._setStatus('虚拟手势 · 捏合赏图', '松开右键/3键或再点捏合返回');
      if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(true);
    } else {
      this.simPose = 'neutral';
      this._setStatus('虚拟手势 · 环视导航', '移鼠环视 · 1张开 · 2握拳 · 3/右键捏合');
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
    this.simPose = 'neutral';
    this._setStatus('虚拟手势 · 环视导航', '移鼠环视 · 1张开 · 2握拳 · 3/右键捏合');
    this._updateSimButtonHighlights();
  }

  _updateSimButtonHighlights() {
    this.simButtons.forEach((btn) => {
      const p = btn.getAttribute('data-sim-pose');
      const active = p === 'pinch' ? this.isPinching : !this.isPinching && this.simPose === p;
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
        video: { width: 320, height: 240, facingMode: 'user' },
        audio: false
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      this._setStatus('加载手势模型中...', '正在初始化隔空识别引擎');

      if (!this.handLandmarker) {
        const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.58,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55
        });
      }

      this.active = true;
      this.mode = 'camera';
      this.smoothedLandmarks = null;
      this.hasHand = false;
      this._setStatus('手势已就绪', '张开星海 · 握拳聚树 · 捏合赏图');
      if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, 'camera');
      return true;
    } catch (err) {
      // Clean up any partial stream before falling back
      if (this.stream) {
        this.stream.getTracks().forEach((track) => track.stop());
        this.stream = null;
      }
      this.videoEl.srcObject = null;

      // If user explicitly denied permission, notify & stay in mouse mode;
      // if no camera hardware or model unavailable, enter Virtual Gesture Demo Mode!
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
    this.smoothedLandmarks = null;
    this.simPose = 'neutral';
    this.simPinchToggle = false;
    this.simRightMouseDown = false;
    this.simKey3Down = false;
    this.isPinching = false;
    this.palmX = 0;
    this.palmY = 0;

    this.panelEl.classList.remove('hidden');
    if (this.simControlsEl) this.simControlsEl.classList.remove('hidden');
    this.dotEl.classList.add('active');
    this._setStatus('虚拟手势演示模式', '移鼠环视 · 1张开 · 2握拳 · 3/右键捏合');
    this._updateSimButtonHighlights();

    if (this.callbacks.onStateChange) this.callbacks.onStateChange(true, 'simulated');
    if (this.callbacks.onError) {
      this.callbacks.onError('未检测到摄像头，已自动开启「虚拟手势演示模式」');
    }
  }

  stop() {
    this.active = false;
    this.mode = 'off';
    this.hasHand = false;
    this.smoothedLandmarks = null;
    this.simPinchToggle = false;
    this.simRightMouseDown = false;
    this.simKey3Down = false;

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

    const nowMs = performance.now();
    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    const result = this.handLandmarker.detectForVideo(this.videoEl, nowMs);
    const rawLandmarks = result.landmarks && result.landmarks[0];

    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    if (!rawLandmarks || rawLandmarks.length < 21) {
      this.hasHand = false;
      this.dotEl.classList.remove('active');
      this._setStatus('等待手掌入镜', '张开星海 · 握拳聚树 · 捏合赏图');
      if (this.isPinching) {
        this.pinchReleaseFrames++;
        if (this.pinchReleaseFrames > 8) {
          this.isPinching = false;
          this.pinchReleaseFrames = 0;
          if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(false);
        }
      }
      return;
    }

    this.hasHand = true;
    this.dotEl.classList.add('active');

    this._smoothAndSetLandmarks(rawLandmarks, this.emaAlpha);
    this._drawSkeleton(this.smoothedLandmarks, false);
    this._analyzeGestures(this.smoothedLandmarks, delta);
  }

  _updateSimulated(delta) {
    this.simTime += delta;
    const template = SIM_POSES[this.simPose] || SIM_POSES.neutral;

    // Gentle organic floating & palm position mapped from pointer (mirrored like webcam)
    const cx = 1.0 - (0.24 + this.simPointerX * 0.52);
    const cy = 0.28 + this.simPointerY * 0.44 + Math.sin(this.simTime * 2.1) * 0.012;

    const targetLandmarks = template.map(([ox, oy], idx) => {
      const micro = Math.sin(this.simTime * 2.4 + idx * 0.45) * 0.004;
      return {
        x: cx + ox * 0.92 + micro,
        y: cy + oy * 0.95 + micro * 0.8,
        z: 0
      };
    });

    this._smoothAndSetLandmarks(targetLandmarks, Math.min(0.32, delta * 11));

    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this._drawSimulatedBackdrop();
    this._drawSkeleton(this.smoothedLandmarks, true);

    if (this.isPinching) return;

    // Smooth palm orbit driven by virtual palm center
    const normX = (this.simPointerX - 0.5) * 2.0; // [-1, 1]
    const normY = (this.simPointerY - 0.5) * 2.0;
    this.palmX += (normX - this.palmX) * 0.16;
    this.palmY += (normY - this.palmY) * 0.16;

    const deadzoneX = Math.abs(this.palmX) < 0.16 ? 0 : (this.palmX - Math.sign(this.palmX) * 0.16) / 0.84;
    const clampedY = Math.max(-1, Math.min(1, this.palmY));

    if (this.callbacks.onPalmMove) {
      this.callbacks.onPalmMove(deadzoneX, clampedY, delta);
    }
  }

  _drawSimulatedBackdrop() {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, 'rgba(20, 62, 52, 0.34)');
    grad.addColorStop(1, 'rgba(3, 10, 14, 0.08)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle targeting crosshair at center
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

  _smoothAndSetLandmarks(rawLandmarks, alpha) {
    if (!this.smoothedLandmarks) {
      this.smoothedLandmarks = rawLandmarks.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z || 0 }));
      return;
    }
    for (let i = 0; i < 21; i++) {
      this.smoothedLandmarks[i].x += (rawLandmarks[i].x - this.smoothedLandmarks[i].x) * alpha;
      this.smoothedLandmarks[i].y += (rawLandmarks[i].y - this.smoothedLandmarks[i].y) * alpha;
      this.smoothedLandmarks[i].z += ((rawLandmarks[i].z || 0) - this.smoothedLandmarks[i].z) * alpha;
    }
  }

  _analyzeGestures(lm, delta) {
    const wrist = lm[0];
    const palmCenter = lm[9];
    const handScale = Math.max(0.06, Math.hypot(palmCenter.x - wrist.x, palmCenter.y - wrist.y));

    const pinchDist = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handScale;
    const pinchEnterThresh = 0.36;
    const pinchExitThresh = 0.52;

    if (!this.isPinching) {
      if (pinchDist < pinchEnterThresh) {
        this.pinchHoldFrames++;
        if (this.pinchHoldFrames >= 5) {
          this.isPinching = true;
          this.pinchHoldFrames = 0;
          this.pinchReleaseFrames = 0;
          this._setStatus('捏合特写 · 赏图', '松开手指返回星空');
          if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(true);
        }
      } else {
        this.pinchHoldFrames = Math.max(0, this.pinchHoldFrames - 1);
      }
    } else {
      if (pinchDist > pinchExitThresh) {
        this.pinchReleaseFrames++;
        if (this.pinchReleaseFrames >= 5) {
          this.isPinching = false;
          this.pinchReleaseFrames = 0;
          this._setStatus('已松开照片', '移动手掌自由环视');
          if (this.callbacks.onPinchChange) this.callbacks.onPinchChange(false);
        }
      } else {
        this.pinchReleaseFrames = 0;
      }
      return;
    }

    const fingerPairs = [
      [8, 6],
      [12, 10],
      [16, 14],
      [20, 18]
    ];

    let extendedCount = 0;
    let curledCount = 0;
    for (const [tipIdx, pipIdx] of fingerPairs) {
      const tipDist = Math.hypot(lm[tipIdx].x - wrist.x, lm[tipIdx].y - wrist.y) / handScale;
      const pipDist = Math.hypot(lm[pipIdx].x - wrist.x, lm[pipIdx].y - wrist.y) / handScale;
      if (tipDist > pipDist * 1.18 && tipDist > 1.38) extendedCount++;
      else if (tipDist < pipDist * 1.06 || tipDist < 1.15) curledCount++;
    }

    const thumbSpread = Math.hypot(lm[4].x - lm[17].x, lm[4].y - lm[17].y) / handScale;
    const isOpenPalm = extendedCount >= 4 && thumbSpread > 1.05;
    const isClosedFist = curledCount >= 4 && thumbSpread < 0.95;

    const detectedPose = isOpenPalm ? 'open' : isClosedFist ? 'fist' : 'neutral';

    if (detectedPose !== 'neutral') {
      if (detectedPose === this.pendingPose) {
        this.pendingFrames++;
        if (this.pendingFrames === 8 && detectedPose !== this.activePose) {
          this.activePose = detectedPose;
          if (detectedPose === 'open') {
            this._setStatus('五指张开 · 星海态', '星尘与照片墙舒展悬浮');
            if (this.callbacks.onMorphCommand) this.callbacks.onMorphCommand(1);
          } else if (detectedPose === 'fist') {
            this._setStatus('握拳合拢 · 聚树态', '星光汇聚点亮圣诞树');
            if (this.callbacks.onMorphCommand) this.callbacks.onMorphCommand(0);
          }
        }
      } else {
        this.pendingPose = detectedPose;
        this.pendingFrames = 1;
      }
    } else {
      this.pendingFrames = 0;
      this._setStatus('手掌导航中', '左右上下轻移旋转视角');
    }

    const mirroredX = (0.5 - palmCenter.x) * 2.0;
    const normY = (palmCenter.y - 0.5) * 2.0;

    this.palmX += (mirroredX - this.palmX) * 0.22;
    this.palmY += (normY - this.palmY) * 0.22;

    const deadzoneX = Math.abs(this.palmX) < 0.14 ? 0 : (this.palmX - Math.sign(this.palmX) * 0.14) / 0.86;
    const clampedY = Math.max(-1, Math.min(1, this.palmY));

    if (this.callbacks.onPalmMove) {
      this.callbacks.onPalmMove(deadzoneX, clampedY, delta);
    }
  }

  _drawSkeleton(lm, isSimulated) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    const toPt = (p) => ({ x: (1 - p.x) * w, y: p.y * h });

    ctx.strokeStyle = this.isPinching
      ? 'rgba(255, 196, 118, 0.96)'
      : isSimulated
      ? 'rgba(232, 198, 130, 0.84)'
      : 'rgba(232, 198, 130, 0.72)';
    ctx.lineWidth = isSimulated ? 1.85 : 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = toPt(lm[a]);
      const pb = toPt(lm[b]);
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
    }
    ctx.stroke();

    // Pinch glow ring between thumb & index when pinching
    if (this.isPinching) {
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
      ctx.arc(p.x, p.y, isPinchTip ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('pointermove', this._onSimPointerMove);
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
