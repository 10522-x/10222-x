import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uOffset: { value: 1.04 },
    uDarkness: { value: 0.24 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uOffset;
    uniform float uDarkness;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 uv = (vUv - vec2(0.5)) * vec2(uOffset);
      float vig = clamp(1.0 - dot(uv, uv) * uDarkness, 0.35, 1.0);
      gl_FragColor = vec4(texel.rgb * vig, texel.a);
    }
  `
};

/**
 * Village-of-Dreams Golden-Coral Sunset Daylight (uMorph = 0) -> Deep Velvety Starry Night (uMorph = 1):
 * Features huge, sculpted, directionally self-shadowed billowing coral-peach-rose cumulus clouds
 * towering above periwinkle twilight skies in Daytime, smoothly fading into twinkling deep starry night!
 */
const SkyDomeShader = {
  uniforms: {
    uTime: { value: 0 },
    uMorph: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uMorph;
    varying vec3 vWorldDir;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float noise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }

    float fbm(vec3 p) {
      float v = 0.0;
      float a = 0.52;
      for (int i = 0; i < 5; i++) {
        v += a * noise(p);
        p = p * 2.04 + vec3(0.17, -0.11, 0.13);
        a *= 0.5;
      }
      return v;
    }

    // Painterly billowing cumulus cloud density with crisp fluffy edges (Reference Images 2 & 3)
    float cloudField(vec3 dir, float time) {
      vec3 p = vec3(dir.x * 2.8 + time * 0.004, dir.y * 2.5 - 0.06, dir.z * 2.8 - time * 0.003);
      vec3 warp = vec3(fbm(p + vec3(1.4, 0.5, -0.9)), fbm(p + vec3(-0.8, 1.6, 1.1)), 0.0);
      float macro = fbm(p + warp * 0.55);
      float detail = fbm(p * 2.6 + warp * 0.9);
      float base = macro * 0.72 + detail * 0.28;

      // Sweeping cumulus cloud wall on left-center mountain sky, opening to clean periwinkle sky on upper right (Image 2 & 3!)
      float verticalEnv = smoothstep(0.02, 0.16, dir.y) * smoothstep(0.82, 0.26, dir.y);
      float bankShape = 0.52 + 0.52 * smoothstep(-0.25, 0.75, -dir.z * 0.72 - dir.x * 0.65);
      return clamp((base * bankShape - 0.36) * 2.65 * verticalEnv, 0.0, 1.0);
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float night = smoothstep(0.0, 1.0, uMorph);

      vec3 sunDir = normalize(vec3(0.52, mix(0.22, -0.08, night), -0.83));
      float sunDot = max(0.0, dot(dir, sunDir));
      float sunAzimuth = max(0.0, dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))));
      float horizonBand = exp(-pow(max(0.0, dir.y) * 3.6, 1.5));
      float skyGrad = smoothstep(-0.02, 0.52, dir.y);
      float highGrad = smoothstep(0.14, 0.84, dir.y);

      // 1. Daytime Sky (Reference Image 1 & 2 exact clean periwinkle-to-warm-peach palette):
      vec3 dayZenith = vec3(0.14, 0.23, 0.48);
      vec3 dayMid = vec3(0.30, 0.39, 0.64);
      vec3 dayHorizon = vec3(0.68, 0.58, 0.68);
      vec3 dayWarmPass = vec3(1.06, 0.68, 0.50);

      vec3 daySky = mix(dayHorizon, mix(dayMid, dayZenith, highGrad), skyGrad);
      daySky = mix(daySky, dayWarmPass, horizonBand * (0.26 + 0.60 * pow(sunAzimuth, 1.6)));
      daySky += vec3(1.08, 0.74, 0.52) * (exp(-length(dir - sunDir) * 3.2) * 0.34 + pow(sunDot, 12.0) * 0.28) * smoothstep(-0.04, 0.10, dir.y);

      // 2. Nighttime Sky (Soft starry midnight dome melting seamlessly into the endless snowy horizon!)
      vec3 nightZenith = vec3(0.005, 0.008, 0.022);
      vec3 nightMid = vec3(0.011, 0.016, 0.042);
      vec3 nightHorizon = vec3(0.018, 0.024, 0.056);
      vec3 nightSky = mix(nightHorizon, mix(nightMid, nightZenith, highGrad), skyGrad);

      vec3 baseColor = mix(daySky, nightSky, night);

      // 3. LUMINOUS CORAL-PEACH BILLOWING CUMULUS CLOUDS (warm dusty-rose shadows, ZERO muddy purple blotches!)
      float d0 = cloudField(dir, uTime);
      if (d0 > 0.005) {
        vec3 stepDir = normalize(dir + sunDir * 0.09 + vec3(0.0, 0.07, 0.0));
        float dSun = cloudField(stepDir, uTime);
        // Smooth, painterly top-and-sun-lit cloud shading (never dips into bruised dark purple holes!)
        float litFactor = clamp(0.42 + (d0 - dSun) * 1.15 + smoothstep(0.08, 0.58, dir.y) * 0.26 + pow(sunDot, 2.0) * 0.25, 0.0, 1.0);

        vec3 cloudRoseShadow = vec3(0.58, 0.34, 0.42);
        vec3 cloudWarmCoral = vec3(0.98, 0.48, 0.36);
        vec3 cloudSunsetPeach = vec3(1.16, 0.68, 0.46);
        vec3 cloudCreamRim = vec3(1.26, 0.88, 0.66);

        vec3 dayCloud = mix(cloudRoseShadow, cloudWarmCoral, smoothstep(0.12, 0.54, litFactor));
        dayCloud = mix(dayCloud, cloudSunsetPeach, smoothstep(0.46, 0.82, litFactor));
        dayCloud = mix(dayCloud, cloudCreamRim, smoothstep(0.76, 1.0, litFactor) * (0.4 + 0.6 * sunAzimuth));

        vec3 nightCloudShadow = vec3(0.018, 0.022, 0.052);
        vec3 nightCloudLit = vec3(0.058, 0.064, 0.122);
        vec3 nightCloud = mix(nightCloudShadow, nightCloudLit, litFactor);

        vec3 cloudCol = mix(dayCloud, nightCloud, night);
        float cloudAlpha = smoothstep(0.06, 0.62, d0) * mix(0.88, 0.38, night);
        baseColor = mix(baseColor, cloudCol, cloudAlpha);
      }

      // 4. Crisp Starfield: Completely hidden in golden-coral sunset Day, emerges richly in Night!
      float starReveal = smoothstep(0.40, 0.92, night);
      if (starReveal > 0.001 && dir.y > 0.02) {
        vec3 starGrid = floor(dir * 195.0);
        float starRand = hash(starGrid);
        if (starRand > 0.9912) {
          vec3 cellCenter = (starGrid + 0.5) / 195.0;
          float dist = length(dir - normalize(cellCenter));
          float twinkle = 0.52 + 0.48 * sin(uTime * (1.2 + fract(starRand * 91.7) * 2.6) + starRand * 100.0);
          float starGlow = smoothstep(0.0038, 0.0, dist) * twinkle * smoothstep(0.02, 0.18, dir.y);
          vec3 starTint = mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 0.88, 0.68), fract(starRand * 37.3));
          float brightness = starRand > 0.9972 ? 1.6 : 0.95;
          baseColor += starTint * starGlow * brightness * starReveal;
        }
      }

      gl_FragColor = vec4(baseColor, 1.0);
    }
  `
};

export class SceneManager {
  constructor(container) {
    this.container = container;
    this.width = container.clientWidth || window.innerWidth;
    this.height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Seamless rose-lavender sunset horizon mist -> velvety midnight blue starry snow mist (zero horizon seam!)
    this.scene = new THREE.Scene();
    this.dayFogColor = new THREE.Color(0xc29fa8);
    this.sunsetFogColor = new THREE.Color(0x885c74);
    this.nightFogColor = new THREE.Color(0x0b1024);
    this.tempFogColor = new THREE.Color().copy(this.dayFogColor);
    this.scene.fog = new THREE.FogExp2(this.dayFogColor.getHex(), 0.0145);

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 175);
    this.camera.position.set(0, 3.35, 19.2);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.44;
    roomEnv.dispose();
    pmrem.dispose();

    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(SkyDomeShader.uniforms),
      vertexShader: SkyDomeShader.vertexShader,
      fragmentShader: SkyDomeShader.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(74, 52, 36), this.skyMaterial);
    this.scene.add(this.skyMesh);

    // Exact Village-of-Dreams lighting: warm rose-peach sunlight + soft lavender-indigo shadows!
    this.cHemiSkyDay = new THREE.Color(0xe8c4d0);
    this.cHemiSkyNight = new THREE.Color(0x283868);
    this.cHemiGroundDay = new THREE.Color(0x524b72);
    this.cHemiGroundNight = new THREE.Color(0x060916);

    this.cKeyDay = new THREE.Color(0xffc9a6);
    this.cKeySunset = new THREE.Color(0xff8a60);
    this.cKeyNight = new THREE.Color(0x7ca2de);

    this.cRimDay = new THREE.Color(0xffad88);
    this.cRimNight = new THREE.Color(0x688ec9);

    this._setupLights();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.2;
    this.controls.maxDistance = 30.0;
    this.controls.minPolarAngle = Math.PI * 0.13;
    this.controls.maxPolarAngle = Math.PI * 0.525;
    this.controls.target.set(0, 0.72, 0);
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;
    this.controls.update();

    this.spherical = new THREE.Spherical();
    this.gestureOffset = new THREE.Vector3();
    this.gestureControlActive = false;
    this.gestureHandTracking = false;
    this.gestureTargetTheta = 0;
    this.gestureTargetPhi = Math.PI * 0.46;
    this.syncGestureOrbitFromCamera();

    // Smooth camera preset transitions for Snow-Write Mode
    this.snowWriteMode = false;
    this.savedCameraPos = null;
    this.savedControlsTarget = null;
    this.cameraTransition = null;
    this.controls.addEventListener('start', () => {
      // Never fight manual user drag/zoom during an auto-glide
      this.cameraTransition = null;
    });

    this._setupPostProcessing();
  }

  _setupLights() {
    // Warm rose-blush sky bounce + cool twilight-violet shadow bounce (creates signature Sky warmth!)
    this.hemiLight = new THREE.HemisphereLight(0xe8c4d0, 0x524b72, 0.74);
    this.scene.add(this.hemiLight);

    // Warm Golden-Peach Key Sunlight casting crisp soft shadows across snow & plaza
    this.keyLight = new THREE.DirectionalLight(0xffc9a6, 1.75);
    this.keyLight.position.set(10.0, 9.5, -10.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 2.0;
    this.keyLight.shadow.camera.far = 36.0;
    this.keyLight.shadow.camera.left = -10.5;
    this.keyLight.shadow.camera.right = 10.5;
    this.keyLight.shadow.camera.top = 10.5;
    this.keyLight.shadow.camera.bottom = -10.5;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.028;
    this.scene.add(this.keyLight);

    // Soft front-left fill so the hero Christmas tree's lush emerald needles & red/gold jewels stay rich & dimensional!
    this.frontFillLight = new THREE.DirectionalLight(0xf6dfd4, 0.92);
    this.frontFillLight.position.set(-7.5, 7.5, 11.5);
    this.scene.add(this.frontFillLight);

    // Warm coral-peach rim light from the mountain sunset pass
    this.rimLight = new THREE.DirectionalLight(0xffad88, 0.85);
    this.rimLight.position.set(12.0, 8.0, -22.0);
    this.scene.add(this.rimLight);

    // Cozy warm golden hearth glow right around the tree base & gifts (like the golden ground glow in Image 1 & 2!)
    this.hearthLight = new THREE.PointLight(0xffaa56, 1.25, 12.5, 1.55);
    this.hearthLight.position.set(0, -1.7, 1.4);
    this.scene.add(this.hearthLight);

    // Crown Star Warm Glow
    this.crownLight = new THREE.PointLight(0xffdc9a, 0.95, 9.5, 1.8);
    this.crownLight.position.set(0, 4.75, 0);
    this.scene.add(this.crownLight);
  }

  _setupPostProcessing() {
    const pixelRatio = this.renderer.getPixelRatio();
    const rtWidth = Math.max(1, Math.floor(this.width * pixelRatio));
    const rtHeight = Math.max(1, Math.floor(this.height * pixelRatio));

    this.renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: 4
    });

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.width, this.height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.22,
      0.55,
      0.90
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.vignettePass = new ShaderPass(VignetteShader);
    this.composer.addPass(this.vignettePass);
  }

  syncGestureOrbitFromCamera() {
    this.gestureOffset.copy(this.camera.position).sub(this.controls.target);
    this.spherical.setFromVector3(this.gestureOffset);
    this.gestureTargetTheta = this.spherical.theta;
    this.gestureTargetPhi = this.spherical.phi;
  }

  nudgeGestureOrbit(deltaTheta, deltaPhi) {
    this.gestureTargetTheta += deltaTheta;
    this.gestureTargetPhi = THREE.MathUtils.clamp(
      this.gestureTargetPhi + deltaPhi,
      this.controls.minPolarAngle + 0.02,
      this.controls.maxPolarAngle - 0.02
    );
  }

  setSnowWriteMode(enabled, cameraWriting = false) {
    const next = Boolean(enabled);
    if (next === this.snowWriteMode && !cameraWriting) return;
    this.snowWriteMode = next;

    if (next) {
      this.savedCameraPos ??= this.camera.position.clone();
      this.savedControlsTarget ??= this.controls.target.clone();
      // Left-drag & 1-finger touch write in the snow; right-drag & scroll/pinch still adjust view!
      this.controls.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE
      };
      this.controls.touches = {
        ONE: null,
        TWO: THREE.TOUCH.DOLLY_ROTATE
      };
      this.cameraTransition = {
        fromPos: this.camera.position.clone(),
        toPos: cameraWriting ? new THREE.Vector3(0, 10, 15.5) : new THREE.Vector3(0, 7.35, 20.8),
        fromTarget: this.controls.target.clone(),
        toTarget: cameraWriting ? new THREE.Vector3(0, -2.3, 9.5) : new THREE.Vector3(0, -0.55, 3.6),
        elapsed: 0,
        duration: cameraWriting ? 0.45 : 0.85
      };
    } else {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN
      };
      if (this.savedCameraPos && this.savedControlsTarget) {
        this.cameraTransition = {
          fromPos: this.camera.position.clone(),
          toPos: this.savedCameraPos.clone(),
          fromTarget: this.controls.target.clone(),
          toTarget: this.savedControlsTarget.clone(),
          elapsed: 0,
          duration: 0.85
        };
      }
      this.savedCameraPos = null;
      this.savedControlsTarget = null;
    }
  }

  update(elapsed, delta, morphProgress, isInspectingPhoto) {
    const night = THREE.MathUtils.clamp(morphProgress, 0, 1);
    const sunsetBell = Math.pow(Math.sin(night * Math.PI), 1.15);

    this.skyMaterial.uniforms.uTime.value = elapsed;
    this.skyMaterial.uniforms.uMorph.value = night;

    this.tempFogColor.copy(this.dayFogColor).lerp(this.nightFogColor, night);
    this.tempFogColor.lerp(this.sunsetFogColor, sunsetBell * 0.45);
    this.scene.fog.color.copy(this.tempFogColor);
    this.scene.fog.density = THREE.MathUtils.lerp(0.0145, 0.0185, night);

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.86, 0.86, night);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.36, 0.16, night);

    this.hemiLight.color.copy(this.cHemiSkyDay).lerp(this.cHemiSkyNight, night);
    this.hemiLight.groundColor.copy(this.cHemiGroundDay).lerp(this.cHemiGroundNight, night);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.56, 0.15, night);

    this.keyLight.color.copy(this.cKeyDay).lerp(this.cKeyNight, night);
    this.keyLight.color.lerp(this.cKeySunset, sunsetBell * 0.55);
    this.keyLight.intensity = THREE.MathUtils.lerp(1.38, 0.22, night);

    this.frontFillLight.intensity = THREE.MathUtils.lerp(0.68, 0.16, night);

    this.rimLight.color.copy(this.cRimDay).lerp(this.cRimNight, night);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.85, 0.26, night);

    const flicker = Math.sin(elapsed * 2.8) * 0.08 + Math.sin(elapsed * 6.3) * 0.04;
    this.hearthLight.intensity = THREE.MathUtils.lerp(1.25, 1.7, night) + flicker;
    this.crownLight.intensity = THREE.MathUtils.lerp(0.95, 1.65, night) + Math.sin(elapsed * 2.1) * 0.14;

    const baseBloom = THREE.MathUtils.lerp(0.22, 0.34, night);
    const targetBloom = isInspectingPhoto ? Math.min(baseBloom, 0.16) : baseBloom;
    this.bloomPass.strength += (targetBloom - this.bloomPass.strength) * 0.08;
    this.bloomPass.threshold = THREE.MathUtils.lerp(0.90, 0.84, night);
    this.vignettePass.uniforms.uDarkness.value = THREE.MathUtils.lerp(0.24, 0.62, night);

    if (this.cameraTransition && !isInspectingPhoto) {
      this.cameraTransition.elapsed += delta;
      const t = Math.min(1, this.cameraTransition.elapsed / this.cameraTransition.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.cameraTransition.fromPos, this.cameraTransition.toPos, ease);
      this.controls.target.lerpVectors(this.cameraTransition.fromTarget, this.cameraTransition.toTarget, ease);
      this.camera.lookAt(this.controls.target);
      this.syncGestureOrbitFromCamera();
      if (t >= 1) {
        this.cameraTransition = null;
        this.controls.update();
      }
    } else if (!isInspectingPhoto && this.gestureControlActive && this.gestureHandTracking && !this.snowWriteMode) {
      // Silky 60fps direct hand-follow interpolation (zero stutter between 30fps webcam frames!)
      this.gestureOffset.copy(this.camera.position).sub(this.controls.target);
      this.spherical.setFromVector3(this.gestureOffset);

      const follow = 1.0 - Math.exp(-delta * 14.5);
      this.spherical.theta += (this.gestureTargetTheta - this.spherical.theta) * follow;
      this.spherical.phi += (this.gestureTargetPhi - this.spherical.phi) * follow;

      this.gestureOffset.setFromSpherical(this.spherical);
      this.camera.position.copy(this.controls.target).add(this.gestureOffset);
      this.camera.lookAt(this.controls.target);
    } else if (!isInspectingPhoto && (!this.gestureControlActive || this.snowWriteMode)) {
      this.controls.update();
    } else if (!isInspectingPhoto && this.gestureControlActive && !this.gestureHandTracking) {
      this.controls.update();
    } else if (isInspectingPhoto) {
      this.camera.lookAt(this.controls.target);
    }
  }

  render() {
    this.composer.render();
  }

  resize() {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(this.width, this.height);
    this.bloomPass.resolution.set(this.width, this.height);
  }

  dispose() {
    this.controls.dispose();
    this.skyMesh.geometry.dispose();
    this.skyMaterial.dispose();
    this.envRenderTarget.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
