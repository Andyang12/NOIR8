import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BALL_DEFS,
  BALL_RADIUS,
  CUE_START,
  POCKETS,
  RACK_APEX_X,
  RACK_LAYOUT,
  TABLE,
  clamp,
  groupOfBall,
} from './constants.js';
import { AI_LEVELS, chooseAIShot } from './ai.js';
import { PoolPhysics, createPhysicsBall } from './physics.js';
import { Table2DRenderer } from './render2d.js';
import { buildRoomScene } from './table.js';
import {
  createBallTexture,
  createContactShadowTexture,
  createWoodTexture,
} from './textures.js';

const FIXED_STEP = 1 / 360;
const CLOTH_TOP = 0.002;
const BALL_VISUAL_SINK = 0.0006;
const BALL_CENTER_Y = TABLE.surfaceY + CLOTH_TOP + BALL_RADIUS;
const AIM_START_ANGLE = 0;
const MAX_SHOT_SECONDS = 18;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _dir = new THREE.Vector3();

function easeInOutCubic(value) {
  return value < 0.5
    ? 4 * value * value * value
    : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

function easeOutCubic(value) {
  return 1 - Math.pow(1 - value, 3);
}

function createDashTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 36, 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createRibbonMaterial(color, opacity) {
  const map = createDashTexture();
  map.repeat.set(8, 1);
  return new THREE.MeshBasicMaterial({
    color,
    map,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

export class PoolGame {
  constructor(ui) {
    this.ui = ui;
    this.canvas = document.querySelector('#webgl');
    this.canvas2d = document.querySelector('#table2d');
    this.audio = null;
    this.viewMode = '3d';
    this.renderer2D = null;

    this.phase = 'menu';
    this.mode = 'match';
    this.players = [];
    this.current = 0;
    this.pottedIds = new Set();
    this.shotCount = 0;
    this.totalPots = 0;
    this.onlineRole = null;
    this.onlineLocalIndex = null;
    this.onlineController = null;
    this.onlineShotPending = false;
    this.onlinePlacementPending = false;
    this.onlineShotCountAtSend = 0;
    this.onlineUiKey = '';
    this.lastResult = null;
    this.aiPlayerIndex = 1;
    this.aiDifficulty = 'medium';
    try {
      const savedDifficulty = window.localStorage.getItem('noir8-ai-difficulty');
      if (AI_LEVELS[savedDifficulty]) this.aiDifficulty = savedDifficulty;
    } catch {
      // Storage is optional.
    }
    this.aiTimer = null;
    this.aiThinking = false;

    this.aimAngle = AIM_START_ANGLE;
    this.power = 0;
    this.chargeStartedAt = 0;
    this.chargeSource = null;
    this.cueGap = 0.032;
    this.strikeStartedAt = 0;
    this.pendingStrike = null;

    this.shotData = null;
    this.preShot = null;
    this.simulationStartedAt = 0;
    this.settledAt = 0;
    this.accumulator = 0;
    this.fallingBalls = [];
    this.lastPointerEvent = null;
    this.handPlacement = null;
    this.touchPointers = new Set();
    this.touchAiming = false;
    this.touchAimPointer = null;
    this.touchOnboardingShown = false;
    this.isOrbiting = false;
    this.cameraTween = null;
    this.cameraPresetIndex = 0;
    this.menuTime = 0;
    this.guideEnabled = true;
    this.soundEnabled = true;
    this.matchStartedAt = 0;
    this.lastTime = performance.now();
    this.toastCooldown = 0;

    this.pointer = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE.surfaceY);

    this.#initRenderer();
    this.renderer2D = new Table2DRenderer(this.canvas2d);
    this.#initScene();
    this.#initBalls();
    this.#initAimVisuals();
    this.#initCue();
    this.#initHandGhost();
    this.#bindInput();
    this.#resetRack();
    this.#setMenuCamera(0);

    this.audio = this.#createAudio();
    this.ui.handlers.onHelpOpen = () => this.cancelCharge();
    this.ui.handlers.onGuideToggle = (enabled) => {
      this.guideEnabled = enabled;
      this.#updateAimVisuals(performance.now());
    };
    this.ui.handlers.onSoundToggle = (enabled) => this.setSound(enabled);
    this.ui.handlers.onCamera = () => this.cycleCamera();
    this.ui.handlers.onSettingsOpen = () => this.cancelCharge();
    this.ui.handlers.onDonateOpen = () => this.cancelCharge();
    this.ui.handlers.onViewModeChange = (mode) => this.setViewMode(mode);
    this.ui.handlers.onStart = (mode) => this.startGame(mode);
    this.ui.handlers.onStartAI = (difficulty) => this.startGame('ai', { difficulty });
    this.ui.handlers.onRematch = () => this.startGame(this.mode, { difficulty: this.aiDifficulty });
    this.ui.handlers.onHome = () => this.goHome();
    this.ui.handlers.onSpinChange = () => {
      if (this.phase === 'aiming') this.#updateCueVisual(performance.now());
    };
    this.ui.handlers.onTouchShootStart = () => {
      this.#startCharge('touchButton');
    };
    this.ui.handlers.onTouchShootEnd = () => {
      if (this.phase === 'charging' && this.chargeSource === 'touchButton') {
        this.#finishCharge();
      }
    };
    this.ui.handlers.onTouchShootCancel = () => {
      if (this.phase === 'charging' && this.chargeSource === 'touchButton') {
        this.cancelCharge();
      }
    };
    this.ui.handlers.onTouchModeChange = () => {
      if (this.phase === 'ballInHand') {
        this.ui.setHint('自由球', '点击台面任意合法位置放置白球', 'hand');
      } else if (this.phase === 'aiming') {
        this.#setTurnHint();
      }
      if (!this.touchOnboardingShown && this.phase !== 'menu' && this.phase !== 'gameover') {
        this.touchOnboardingShown = true;
        this.ui.toast('触控模式：拖动台面瞄准 · 按住左下角击球', '', 3600);
      }
    };

    let savedView = null;
    try {
      savedView = window.localStorage.getItem('noir8-view-mode');
    } catch {
      // Storage can be unavailable in private or embedded contexts.
    }
    this.setViewMode(savedView === '2d' ? '2d' : '3d', { persist: false, silent: true });

    requestAnimationFrame((time) => this.#animate(time));
  }

  setViewMode(mode, { persist = true, silent = false } = {}) {
    const next = mode === '2d' ? '2d' : '3d';
    const changed = next !== this.viewMode;
    this.viewMode = next;
    const is2D = next === '2d';
    this.ui.setViewMode(next);
    document.body.classList.toggle('view-2d', is2D);
    if (persist) {
      try {
        window.localStorage.setItem('noir8-view-mode', next);
      } catch {
        // The current option still applies for this session.
      }
    }

    if (is2D) {
      this.cancelCharge();
      this.controls.enabled = false;
      this.cueGroup.visible = false;
      this.aimGroup.visible = false;
      this.cueHalo.visible = false;
      this.handGhost.visible = false;
      this.renderer2D?.resize();
      if (changed && !silent) {
        this.ui.toast('2D 流畅模式 · 已关闭高负载 3D 渲染', '', 2400);
      }
    } else {
      this.controls.enabled = !this.cameraTween
        && this.phase !== 'menu'
        && this.phase !== 'gameover';
      this.#onResize();
      this.#syncBallMeshes();
      this.#updateAimVisuals(performance.now());
      this.#updateCueVisual(performance.now());
      this.#updateHandGhost(performance.now());
      if (changed && !silent) this.ui.toast('3D 拟真模式', '', 2000);
    }
  }

  is2DMode() {
    return this.viewMode === '2d';
  }

  #createAudio() {
    // Audio is created lazily by the audio module in main.js to avoid a hard
    // dependency in non-browser test environments.
    return this.audio ?? {
      init() {},
      setEnabled() {},
      strike() {},
      ball() {},
      rail() {},
      pocket() {},
      ballInHand() {},
      turnChange() {},
      foul() {},
      win() {},
      ui() {},
    };
  }

  #initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
  }

  #initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050607);
    this.scene.fog = new THREE.FogExp2(0x07090a, 0.021);

    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(aspect < 0.9 ? 48 : 40, aspect, 0.08, 40);
    this.camera.position.set(0, 2.55, 3.3);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, TABLE.surfaceY + 0.04, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.9;
    this.controls.maxDistance = 6.8;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = 1.35;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.8;
    this.controls.mouseButtons.LEFT = -1;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = -1;
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    this.controls.enabled = false;
    this.controls.addEventListener('start', () => {
      this.cameraTween = null;
      this.isOrbiting = true;
    });
    this.controls.addEventListener('end', () => {
      this.isOrbiting = false;
    });

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const roomEnvironment = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnvironment, 0.03);
    this.environment = envTarget.texture;
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.48;
    roomEnvironment.dispose?.();
    pmrem.dispose();

    this.room = buildRoomScene(this.scene);
    // The chandelier is part of the lobby atmosphere. In play it sits directly
    // between the low camera and the table, so hide the fixture while a match
    // is running. The actual spotlights stay active for the table lighting.
    this.lamp = this.room.lamp ?? null;
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('resize', () => this.#onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.cancelCharge();
      this.lastTime = performance.now();
    });
    window.addEventListener('blur', () => this.cancelCharge());
  }

  #initBalls() {
    this.balls = [];
    const sphereGeometry = new THREE.SphereGeometry(BALL_RADIUS, 48, 32);
    const shadowGeometry = new THREE.PlaneGeometry(BALL_RADIUS * 3.1, BALL_RADIUS * 3.1);
    const shadowMaterial = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.82,
      color: 0x000000,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.contactShadowMaterial = shadowMaterial;
    const positions = new THREE.Vector3(0, BALL_CENTER_Y, 0);

    for (const definition of BALL_DEFS) {
      const texture = createBallTexture(definition);
      const material = new THREE.MeshPhysicalMaterial({
        map: texture,
        roughness: definition.number === 0 ? 0.045 : 0.075,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.045,
        envMapIntensity: 1.2,
      });
      const mesh = new THREE.Mesh(sphereGeometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.copy(positions);
      this.scene.add(mesh);

      const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(positions.x, TABLE.surfaceY + CLOTH_TOP + 0.0004, positions.z);
      shadow.renderOrder = 3;
      shadow.visible = false;
      this.scene.add(shadow);

      const state = createPhysicsBall(definition, positions);
      state.mesh = mesh;
      state.shadow = shadow;
      state.definition = definition;
      this.balls.push(state);
    }

    this.cueBall = this.balls[0];
    this.ballByNumber = new Map(this.balls.map((ball) => [ball.number, ball]));
    this.physics = new PoolPhysics(this.balls);
  }

  #initAimVisuals() {
    this.aimGroup = new THREE.Group();
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    this.aimLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      createRibbonMaterial(0xffe4b8, 0.92),
    );
    this.aimLine.renderOrder = 4;
    this.aimLine.frustumCulled = false;
    this.aimGroup.add(this.aimLine);

    this.targetLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      createRibbonMaterial(0xcfe1d4, 0.48),
    );
    this.targetLine.renderOrder = 4;
    this.targetLine.frustumCulled = false;
    this.aimGroup.add(this.targetLine);

    this.ghostBall = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffe0a7,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.ghostBall.renderOrder = 3;
    this.aimGroup.add(this.ghostBall);

    this.targetMarker = new THREE.Mesh(
      new THREE.RingGeometry(BALL_RADIUS * 0.92, BALL_RADIUS * 1.08, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffdfab,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.targetMarker.rotation.x = -Math.PI / 2;
    this.targetMarker.renderOrder = 4;
    this.aimGroup.add(this.targetMarker);

    this.cueHalo = new THREE.Mesh(
      new THREE.RingGeometry(BALL_RADIUS * 1.3, BALL_RADIUS * 1.43, 64),
      new THREE.MeshBasicMaterial({
        color: 0xe7c486,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.cueHalo.rotation.x = -Math.PI / 2;
    this.cueHalo.renderOrder = 4;
    this.scene.add(this.cueHalo);
  }

  #initCue() {
    this.cueGroup = new THREE.Group();
    this.cueGroup.visible = false;
    this.scene.add(this.cueGroup);

    this.cueBody = new THREE.Group();
    this.cueGroup.add(this.cueBody);

    const maple = createWoodTexture({
      seed: 204,
      base: '#a87c4d',
      light: '#e0bd8b',
      dark: '#704925',
      repeatX: 1.2,
      repeatY: 1.5,
    });
    const ebony = createWoodTexture({
      seed: 77,
      base: '#130c08',
      light: '#3c2619',
      dark: '#050302',
      repeatX: 1,
      repeatY: 1,
    });

    const shaftMaterial = new THREE.MeshPhysicalMaterial({
      map: maple,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
    });
    const buttMaterial = new THREE.MeshPhysicalMaterial({
      map: ebony,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: 0xb88c4d,
      metalness: 0.85,
      roughness: 0.24,
    });
    const tipMaterial = new THREE.MeshStandardMaterial({
      color: 0x51758a,
      roughness: 0.78,
      metalness: 0.02,
    });
    const ferruleMaterial = new THREE.MeshStandardMaterial({
      color: 0xeee7d6,
      roughness: 0.35,
      metalness: 0.02,
    });

    const addPart = (radiusTop, radiusBottom, length, zCenter, material, segments = 28) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments),
        material,
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.position.z = zCenter;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.cueBody.add(mesh);
      return mesh;
    };

    addPart(0.0051, 0.0051, 0.004, 0.002, tipMaterial, 20);
    addPart(0.0062, 0.0062, 0.018, 0.013, ferruleMaterial, 20);
    addPart(0.0065, 0.0105, 0.86, 0.455, shaftMaterial, 32);
    addPart(0.011, 0.011, 0.01, 0.89, brass, 28);
    addPart(0.012, 0.0175, 0.53, 1.16, buttMaterial, 32);
    addPart(0.0178, 0.0182, 0.03, 1.44, brass, 28);
    addPart(0.0182, 0.0178, 0.008, 1.459, buttMaterial, 28);

    const wrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0171, 0.0162, 0.24, 32),
      new THREE.MeshStandardMaterial({
        color: 0x16100d,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    wrap.rotation.x = Math.PI / 2;
    wrap.position.z = 1.17;
    wrap.castShadow = true;
    this.cueBody.add(wrap);

    this.cueBody.position.z = BALL_RADIUS + this.cueGap;
    this.cueGroup.traverse((child) => {
      if (child.isMesh) child.castShadow = true;
    });
  }

  #initHandGhost() {
    this.handGhost = new THREE.Group();
    this.handGhost.visible = false;
    this.scene.add(this.handGhost);

    this.handGhostSphere = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 32, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffdcaa,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.handGhost.add(this.handGhostSphere);

    this.handGhostRing = new THREE.Mesh(
      new THREE.RingGeometry(BALL_RADIUS * 1.35, BALL_RADIUS * 1.62, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffdcaa,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.handGhostRing.rotation.x = -Math.PI / 2;
    this.handGhost.add(this.handGhostRing);
  }

  #bindInput() {
    this.canvas.addEventListener('pointerdown', (event) => this.#onPointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => this.#onPointerMove(event));
    this.canvas.addEventListener('pointerup', (event) => this.#onPointerUp(event));
    this.canvas.addEventListener('pointercancel', (event) => this.#onPointerCancel(event));
    this.canvas.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && this.phase === 'charging') {
        // Keep charging while the pointer is captured; release fires pointerup.
      }
    });

    document.addEventListener('keydown', (event) => this.#onKeyDown(event));
    document.addEventListener('keyup', (event) => this.#onKeyUp(event));
  }

  #onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.9 ? 48 : 40;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer2D?.resize();
  }

  setAudioEngine(audio) {
    this.audio = audio;
    this.audio.setEnabled(this.soundEnabled);
  }

  startGame(mode = 'match', options = {}) {
    const wasSpectator = document.body.classList.contains('spectator-mode');
    document.body.classList.remove('spectator-mode');
    if (wasSpectator && this.viewMode === '2d') this.renderer2D?.resize();
    this.#clearAITimer();
    const difficulty = AI_LEVELS[options.difficulty] ? options.difficulty : this.aiDifficulty;
    this.aiDifficulty = difficulty;
    try {
      window.localStorage.setItem('noir8-ai-difficulty', difficulty);
    } catch {
      // Storage is optional.
    }
    try {
      this.audio.init();
    } catch {
      // Audio is optional.
    }
    this.audio.setEnabled(this.soundEnabled);
    this.mode = mode;
    this.current = 0;
    if (this.lamp) this.lamp.visible = false;
    this.onlineShotPending = false;
    this.onlinePlacementPending = false;
    this.onlineUiKey = '';
    this.lastResult = null;
    if (this.onlineRole) {
      this.players = [
        { name: '房主', group: null, color: '#d5ae6d' },
        { name: '挑战者', group: null, color: '#80b8aa' },
      ];
    } else if (mode === 'ai') {
      this.players = [
        { name: '你', group: null, color: '#d5ae6d' },
        { name: `AI · ${AI_LEVELS[difficulty].label}`, group: null, color: '#80b8aa' },
      ];
    } else {
      this.players = mode === 'practice'
        ? [{ name: '练习者', group: 'all', color: '#d5ae6d' }]
        : [
          { name: '玩家一', group: null, color: '#d5ae6d' },
          { name: '玩家二', group: null, color: '#80b8aa' },
        ];
    }
    this.pottedIds.clear();
    this.shotCount = 0;
    this.totalPots = 0;
    this.matchStartedAt = performance.now();
    this.phase = 'aiming';
    this.power = 0;
    this.aimAngle = AIM_START_ANGLE;
    this.pendingStrike = null;
    this.shotData = null;
    this.preShot = null;
    this.fallingBalls = [];
    this.touchPointers.clear();
    this.touchAiming = false;
    this.touchAimPointer = null;
    this.isOrbiting = false;
    this.cameraTween = null;
    this.cueGap = 0.032;
    this.#resetRack();
    this.ui.startGame(mode);
    if (!this.onlineRole) {
      this.ui.setBrandMode(mode === 'ai' ? `AI · ${AI_LEVELS[difficulty].label}` : 'LOCAL 2P');
    }
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(true);
    this.ui.setSpinEnabled(true);
    this.ui.updateScoreboard(this.#scoreboardPayload());
    this.guideEnabled = this.ui.guideEnabled;
    this.controls.enabled = false;
    this.#startCameraTween(0, 950);
    this.#beginTurn({ announce: true, first: true });
    if (this.ui.touchCapable && !this.touchOnboardingShown) {
      this.touchOnboardingShown = true;
      window.setTimeout(() => {
        if (this.phase !== 'menu' && this.phase !== 'gameover') {
          this.ui.toast('拖动台面瞄准 · 按住左下角「击球」', '', 4200);
        }
      }, 850);
    }
  }

  goHome() {
    this.#clearAITimer();
    this.cancelCharge();
    this.pendingStrike = null;
    this.cameraTween = null;
    this.phase = 'menu';
    this.power = 0;
    this.ui.setPower(0, false);
    this.ui.showMenu();
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.handGhost.visible = false;
    this.controls.enabled = false;
    this.menuTime = 0;
    if (document.body.classList.contains('spectator-mode')) {
      document.body.classList.remove('spectator-mode');
      if (this.viewMode === '2d') this.renderer2D?.resize();
    }
    if (this.lamp) this.lamp.visible = true;
    this.#setMenuCamera(0);
  }

  startOnlineHost(roomCode) {
    this.onlineRole = 'host';
    this.onlineLocalIndex = 0;
    this.roomCode = roomCode;
    this.startGame('match');
    this.ui.setOnlineBadge(roomCode, 'host');
  }

  startOnlineGuest(roomCode) {
    this.onlineRole = 'guest';
    this.onlineLocalIndex = 1;
    this.roomCode = roomCode;
    this.startGame('match');
    this.ui.setOnlineBadge(roomCode, 'guest');
  }

  startOnlineSpectator(roomCode) {
    this.onlineRole = 'spectator';
    this.onlineLocalIndex = -1;
    this.roomCode = roomCode;
    this.mode = 'match';
    this.players = [
      { name: '房主', group: null, color: '#d5ae6d' },
      { name: '挑战者', group: null, color: '#80b8aa' },
    ];
    this.current = 0;
    this.pottedIds.clear();
    this.shotCount = 0;
    this.totalPots = 0;
    this.onlineShotPending = false;
    this.onlinePlacementPending = false;
    this.matchStartedAt = performance.now();
    this.power = 0;
    this.pendingStrike = null;
    this.shotData = null;
    this.preShot = null;
    this.fallingBalls = [];
    this.phase = 'spectating';
    this.#resetRack();
    this.ui.startGame('match');
    document.body.classList.add('spectator-mode');
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.ui.updateScoreboard(this.#scoreboardPayload());
    this.ui.setHint('观战模式', '等待房主同步球局 · 可自由调整视角');
    this.ui.setOnlineBadge(roomCode, 'spectator');
    if (this.lamp) this.lamp.visible = false;
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.handGhost.visible = false;
    this.canvas.style.cursor = 'default';
    if (this.viewMode === '2d') {
      this.controls.enabled = false;
      this.renderer2D?.resize();
    } else {
      this.controls.enabled = false;
      this.#startCameraTween(0, 900);
    }
  }

  leaveOnlineMode() {
    this.onlineRole = null;
    this.onlineLocalIndex = null;
    this.onlineShotPending = false;
    this.onlinePlacementPending = false;
    this.roomCode = null;
    document.body.classList.remove('spectator-mode');
    if (this.viewMode === '2d') this.renderer2D?.resize();
  }

  setOnlineController(controller) {
    this.onlineController = controller;
  }

  resolveShotForTest() {
    if (this.phase !== 'simulating') return false;
    this.physics.stopAll();
    this.#syncBallMeshes();
    this.#resolveShot();
    return true;
  }

  #isLocalTurn() {
    if (!this.onlineRole) {
      return !(this.mode === 'ai' && this.current === this.aiPlayerIndex);
    }
    return this.current === this.onlineLocalIndex;
  }

  getOnlineSnapshot() {
    if (!this.onlineRole) return null;
    const snapshotPhase = this.phase === 'waitingOpponentPlacement'
      ? 'ballInHand'
      : this.phase === 'waitingOpponent'
        ? (this.cueBall.active ? 'aiming' : 'ballInHand')
        : this.phase;
    return {
      phase: snapshotPhase,
      current: this.current,
      shotCount: this.shotCount,
      groups: this.players.map((player) => player.group),
      potted: [...this.pottedIds],
      balls: this.balls.map((ball) => [
        ball.id,
        Number(ball.position.x.toFixed(4)),
        Number(ball.position.z.toFixed(4)),
        Number(ball.quaternion.x.toFixed(4)),
        Number(ball.quaternion.y.toFixed(4)),
        Number(ball.quaternion.z.toFixed(4)),
        Number(ball.quaternion.w.toFixed(4)),
        ball.active ? 1 : 0,
      ]),
      cueActive: this.cueBall.active,
      result: this.phase === 'gameover' ? this.lastResult : null,
    };
  }

  applyRemoteShot(payload = {}) {
    if (this.onlineRole !== 'host') return;
    if (this.current !== 1) return;
    if (!['waitingOpponent', 'aiming'].includes(this.phase)) return;
    if (!this.cueBall.active) return;
    const power = clamp(Number(payload.power) || 0.5, 0.055, 1);
    const angle = Number.isFinite(Number(payload.angle)) ? Number(payload.angle) : this.aimAngle;
    const spin = {
      x: clamp(Number(payload.spin?.x) || 0, -1, 1),
      y: clamp(Number(payload.spin?.y) || 0, -1, 1),
    };
    this.ui.setHint('对手出杆', '正在同步击球结果');
    this.#prepareStrike(power, { angle, spin });
  }

  applyRemoteCuePlacement(payload = {}) {
    if (this.onlineRole !== 'host') return;
    if (this.current !== 1) return;
    if (this.phase !== 'waitingOpponentPlacement') return;
    const x = Number(payload.x);
    const z = Number(payload.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (!this.#isValidCuePlacement(x, z)) return;

    this.cueBall.position.set(x, BALL_CENTER_Y, z);
    this.cueBall.velocity.set(0, 0, 0);
    this.cueBall.angularVelocity.set(0, 0, 0);
    this.cueBall.quaternion.identity();
    this.cueBall.active = true;
    this.cueBall.potted = false;
    this.cueBall.mesh.visible = true;
    this.cueBall.mesh.position.copy(this.cueBall.position);
    this.cueBall.mesh.quaternion.copy(this.cueBall.quaternion);
    this.handGhost.visible = false;
    this.phase = 'waitingOpponent';
    this.ui.setHint('等待对手', '挑战者正在击球');
    this.#syncBallMeshes();
  }

  applyOnlineSnapshot(snapshot) {
    if (!['guest', 'spectator'].includes(this.onlineRole) || !snapshot) return;
    const previousCurrent = this.current;
    const previousPottedCount = this.pottedIds.size;
    const now = performance.now();
    const balls = Array.isArray(snapshot.balls) ? snapshot.balls : [];
    for (const entry of balls) {
      const [id, x, z, qx, qy, qz, qw, active] = entry;
      const ball = this.balls.find((candidate) => candidate.id === id);
      if (!ball) continue;
      const wasActive = ball.active;
      ball.position.set(x, BALL_CENTER_Y, z);
      ball.quaternion.set(qx, qy, qz, qw).normalize();
      ball.velocity.set(0, 0, 0);
      ball.angularVelocity.set(0, 0, 0);
      ball.active = Boolean(active);
      ball.mesh.visible = Boolean(active);
      if (active) {
        if (wasActive) {
          ball.networkFromPosition = ball.networkToPosition
            ? ball.mesh.position.clone()
            : ball.mesh.position.clone();
          ball.networkFromQuaternion = ball.networkToQuaternion
            ? ball.mesh.quaternion.clone()
            : ball.mesh.quaternion.clone();
        } else {
          ball.networkFromPosition = ball.position.clone();
          ball.networkFromQuaternion = ball.quaternion.clone();
        }
        ball.networkToPosition = ball.position.clone();
        ball.networkToQuaternion = ball.quaternion.clone();
        ball.networkStartedAt = now;
        ball.networkDuration = 72;
      } else {
        ball.networkToPosition = null;
        ball.networkToQuaternion = null;
        if (ball.shadow) ball.shadow.visible = false;
      }
    }
    this.#syncBallMeshes();

    this.pottedIds = new Set(snapshot.potted || []);
    this.current = Number.isInteger(snapshot.current) ? snapshot.current : 0;
    this.shotCount = Number.isInteger(snapshot.shotCount) ? snapshot.shotCount : 0;
    if (this.pottedIds.size > previousPottedCount) this.audio.pocket();
    if (this.current !== previousCurrent) this.audio.turnChange();
    if (Array.isArray(snapshot.groups)) {
      this.players.forEach((player, index) => {
        player.group = snapshot.groups[index] ?? null;
      });
    }

    if (this.phase !== 'gameover') {
      const uiKey = [
        snapshot.phase,
        this.current,
        this.shotCount,
        (snapshot.groups || []).join(','),
        [...this.pottedIds].sort((a, b) => a - b).join(','),
      ].join('|');
      if (uiKey !== this.onlineUiKey) {
        this.onlineUiKey = uiKey;
        this.ui.updateScoreboard({
          players: this.players,
          current: this.current,
          pottedIds: this.pottedIds,
          mode: 'match',
          shotNumber: this.shotCount + 1,
          firstShot: this.shotCount === 0,
        });
      }
    }

    if (this.onlineShotPending && this.shotCount > this.onlineShotCountAtSend) {
      this.onlineShotPending = false;
    }

    if (this.onlineRole === 'spectator') {
      if (snapshot.phase === 'gameover') {
        if (this.phase !== 'gameover') this.#showOnlineSpectatorResult(snapshot.result);
        return;
      }
      this.phase = 'spectating';
      this.cueGroup.visible = false;
      this.aimGroup.visible = false;
      this.cueHalo.visible = false;
      this.handGhost.visible = false;
      this.canvas.style.cursor = 'default';
      this.ui.setPowerEnabled(false);
      this.ui.setSpinEnabled(false);
      const activePlayer = this.players[this.current]?.name ?? '玩家';
      const phaseText = snapshot.phase === 'ballInHand'
        ? '自由球 · 正在放置白球'
        : ['simulating', 'resolving', 'striking'].includes(snapshot.phase)
          ? '球局进行中 · 正在同步'
          : '等待出杆';
      this.ui.setHint('观战中', `${activePlayer} · ${phaseText}`);
      return;
    }

    if (snapshot.phase === 'gameover') {
      if (this.phase !== 'gameover') {
        this.#showOnlineGuestResult(snapshot.result);
      }
      return;
    }

    if (this.onlineShotPending) {
      this.#setGuestWaiting('等待房主', '已出杆 · 正在同步球局');
      return;
    }

    const localTurn = this.current === this.onlineLocalIndex;
    const hostPhase = snapshot.phase;

    if (!localTurn) {
      this.onlinePlacementPending = false;
      const hint = hostPhase === 'ballInHand'
        ? ['等待房主', '房主正在放置白球']
        : hostPhase === 'simulating' || hostPhase === 'resolving' || hostPhase === 'striking'
          ? ['等待房主', '房主正在击球']
          : ['等待房主', '房主正在准备击球'];
      this.#setGuestWaiting(hint[0], hint[1]);
      return;
    }

    if (hostPhase === 'ballInHand') {
      if (this.onlinePlacementPending) {
        this.#setGuestWaiting('已放置白球', '等待房主确认');
        return;
      }
      if (this.phase !== 'ballInHand') {
        this.#enterGuestBallInHand();
      }
      return;
    }

    this.onlinePlacementPending = false;
    if (hostPhase === 'aiming' && snapshot.cueActive) {
      if (this.phase === 'charging') return;
      if (this.phase !== 'aiming') {
        this.phase = 'aiming';
        this.ui.setPowerEnabled(true);
        this.ui.setSpinEnabled(true);
        this.ui.resetSpin();
        this.ui.setHint('你的回合', this.#onlineTargetText());
        this.ui.announce('YOUR TURN', '轮到你击球', this.#onlineTargetText());
      }
      this.canvas.style.cursor = 'crosshair';
      this.#updateAimVisuals(performance.now());
      this.#updateCueVisual(performance.now());
      return;
    }

    this.#setGuestWaiting('等待房主', '正在等待球局同步');
  }

  #onlineTargetText() {
    const player = this.players[this.current];
    if (!player?.group) return '开放球桌 · 首颗落袋定花色';
    const remaining = this.#getRemaining(player);
    if (remaining === 0) return '目标：黑 8';
    return `${player.group === 'solids' ? '全色球' : '花色球'} · 剩余 ${remaining} 颗`;
  }

  #setGuestWaiting(title, text) {
    this.phase = 'waitingOpponent';
    this.handGhost.visible = false;
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.canvas.style.cursor = 'default';
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.ui.setHint(title, text);
  }

  #enterGuestBallInHand() {
    this.phase = 'ballInHand';
    this.onlinePlacementPending = false;
    this.cueBall.active = false;
    this.cueBall.potted = false;
    this.cueBall.velocity.set(0, 0, 0);
    this.cueBall.angularVelocity.set(0, 0, 0);
    this.cueBall.mesh.visible = false;
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.canvas.style.cursor = 'copy';
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.ui.resetSpin();
    this.ui.setHint('自由球', '点击台面任意合法位置放置白球', 'hand');
    this.ui.announce('BALL IN HAND', '自由球', '点击台面放置白球');
    let start = { x: CUE_START.x, z: CUE_START.z };
    if (!this.#isValidCuePlacement(start.x, start.z)) {
      start = this.#findNearestSafeSpot(CUE_START.x, CUE_START.z);
    }
    this.handPlacement = { ...start, valid: true };
    this.#positionHandGhost(start.x, start.z, true);
    this.handGhost.visible = true;
  }

  #showOnlineSpectatorResult(result) {
    this.phase = 'gameover';
    this.power = 0;
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.handGhost.visible = false;
    this.canvas.style.cursor = 'default';
    if (this.current >= 0) this.ui.updateScoreboard(this.#scoreboardPayload());
    this.ui.showResult({
      winnerName: result?.winnerName ?? '胜者',
      title: result?.title ?? null,
      reason: result?.reason ?? '对局结束。',
      shots: result?.shots ?? this.shotCount,
      pots: result?.pots ?? this.pottedIds.size,
      time: result?.time ?? '00:00',
      eyebrow: result?.eyebrow ?? 'TABLE CLOSED',
      rematchLabel: '等待房主重开',
      rematchDisabled: true,
    });
  }

  #showOnlineGuestResult(result) {
    this.phase = 'gameover';
    this.power = 0;
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.handGhost.visible = false;
    this.canvas.style.cursor = 'default';
    if (this.current >= 0) {
      this.ui.updateScoreboard(this.#scoreboardPayload());
    }
    this.ui.showResult({
      winnerName: result?.winnerName ?? '胜者',
      title: result?.title ?? null,
      reason: result?.reason ?? '对局结束。',
      shots: result?.shots ?? this.shotCount,
      pots: result?.pots ?? this.pottedIds.size,
      time: result?.time ?? '00:00',
      eyebrow: result?.eyebrow ?? 'TABLE CLOSED',
      rematchLabel: '等待房主重开',
      rematchDisabled: true,
    });
  }

  cycleCamera() {
    if (this.viewMode === '2d') {
      this.ui.toast('2D 模式下视角已固定为俯视', '', 1800);
      return;
    }
    if (this.phase === 'menu' || this.phase === 'gameover') return;
    this.cameraPresetIndex = (this.cameraPresetIndex + 1) % 3;
    this.#startCameraTween(this.cameraPresetIndex, 800);
    const labels = ['全景视角', '俯视视角', '低角视角'];
    this.ui.toast(`视角 · ${labels[this.cameraPresetIndex]}`, '', 1400);
    this.audio.ui();
  }

  setSound(enabled) {
    this.soundEnabled = Boolean(enabled);
    try {
      if (enabled) this.audio.init();
    } catch {
      // Ignore unavailable audio devices.
    }
    this.audio.setEnabled(this.soundEnabled);
    if (enabled) this.audio.ui();
    this.ui.setSound(enabled);
  }

  #scoreboardPayload() {
    return {
      players: this.players,
      current: this.current,
      pottedIds: this.pottedIds,
      mode: this.mode,
      shotNumber: this.shotCount + 1,
      firstShot: this.shotCount === 0,
    };
  }

  #resetRack() {
    for (const fall of this.fallingBalls) {
      fall.ball.mesh.visible = true;
    }
    this.fallingBalls = [];
    this.pottedIds.clear();
    this.cueBall.active = false;
    this.cueBall.potted = false;

    const spacing = BALL_RADIUS * 2 + 0.0006;
    const rowGap = spacing * Math.sqrt(3) / 2;

    for (const ball of this.balls) {
      ball.active = true;
      ball.potted = false;
      ball.velocity.set(0, 0, 0);
      ball.angularVelocity.set(0, 0, 0);
      ball.position.set(0, BALL_CENTER_Y, 0);
      ball.mesh.visible = true;
      ball.mesh.scale.setScalar(1);
      if (ball.shadow) {
        ball.shadow.visible = true;
        ball.shadow.position.set(0, TABLE.surfaceY + CLOTH_TOP + 0.0004, 0);
      }
      if (ball.number === 0) {
        ball.quaternion.identity();
      } else {
        ball.quaternion.setFromEuler(
          new THREE.Euler(
            Math.random() * Math.PI,
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI,
          ),
        );
      }
      ball.mesh.quaternion.copy(ball.quaternion);
    }

    this.cueBall.position.set(CUE_START.x, BALL_CENTER_Y, CUE_START.z);
    this.cueBall.active = true;
    this.cueBall.mesh.visible = true;
    this.cueBall.mesh.position.copy(this.cueBall.position);

    for (const [rowIndex, row] of RACK_LAYOUT.entries()) {
      for (const [index, number] of row.entries()) {
        const ball = this.ballByNumber.get(number);
        ball.position.set(
          RACK_APEX_X + rowIndex * rowGap + (Math.random() - 0.5) * 0.00012,
          BALL_CENTER_Y,
          (index - rowIndex / 2) * spacing + (Math.random() - 0.5) * 0.00012,
        );
        ball.mesh.position.copy(ball.position);
        ball.mesh.quaternion.copy(ball.quaternion);
      }
    }

    this.physics.resetShot();
    this.accumulator = 0;
    this.settledAt = 0;
    this.cueGap = 0.032;
    this.#syncBallMeshes();
  }

  #beginTurn({ announce = false, first = false, ballInHand = false } = {}) {
    this.#clearAITimer();
    if (this.mode === 'ai' && !this.onlineRole && this.current === this.aiPlayerIndex) {
      this.#beginAITurn({ announce, first, ballInHand });
      return;
    }
    const localTurn = this.#isLocalTurn();
    const waitingPlacement = ballInHand && !localTurn;
    this.phase = ballInHand
      ? (localTurn ? 'ballInHand' : 'waitingOpponentPlacement')
      : (localTurn ? 'aiming' : 'waitingOpponent');
    this.power = 0;
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(localTurn && !ballInHand);
    this.ui.setSpinEnabled(localTurn && !ballInHand);
    this.ui.resetSpin();
    this.ui.updateScoreboard(this.#scoreboardPayload());
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.handGhost.visible = false;

    if (localTurn) {
      if (ballInHand) {
        this.#enterBallInHand(first);
      } else {
        this.canvas.style.cursor = 'crosshair';
        this.#setTurnHint();
        this.#updateAimVisuals(performance.now());
      }
    } else {
      this.canvas.style.cursor = 'default';
      if (waitingPlacement) {
        this.cueBall.active = false;
        this.cueBall.mesh.visible = false;
        this.ui.setHint('等待对手', '对手正在放置白球');
      } else {
        this.ui.setHint('等待对手', `${this.players[this.current]?.name ?? '对手'} 正在击球`);
      }
    }

    if (announce) this.#announceTurn(first, ballInHand);
  }

  #clearAITimer() {
    if (this.aiTimer) {
      window.clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.aiThinking = false;
  }

  #isAITurn() {
    return (
      this.mode === 'ai'
      && !this.onlineRole
      && this.current === this.aiPlayerIndex
      && ['aiThinking', 'aiBallInHand', 'aiming'].includes(this.phase)
    );
  }

  #beginAITurn({ announce = false, first = false, ballInHand = false }) {
    const level = AI_LEVELS[this.aiDifficulty] ?? AI_LEVELS.medium;
    const player = this.players[this.aiPlayerIndex];
    this.phase = ballInHand ? 'aiBallInHand' : 'aiThinking';
    this.power = 0;
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.ui.resetSpin();
    this.ui.updateScoreboard(this.#scoreboardPayload());
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.handGhost.visible = false;
    this.canvas.style.cursor = 'default';

    if (ballInHand) {
      this.cueBall.active = false;
      this.cueBall.potted = false;
      this.cueBall.mesh.visible = false;
      this.ui.setHint('AI 自由球', `${player.name} 正在选择白球位置`);
    } else {
      this.ui.setHint('AI 思考中', `${player.name} 正在计算袋口与力度`);
    }

    if (announce) this.#announceTurn(first, ballInHand);

    this.aiThinking = true;
    const delay = level.thinkTime + Math.random() * 220;
    this.aiTimer = window.setTimeout(() => {
      this.aiTimer = null;
      this.#performAITurn({ ballInHand });
    }, delay);
  }

  #performAITurn({ ballInHand = false } = {}) {
    if (!this.#isAITurn()) return;
    this.aiThinking = false;
    if (ballInHand) {
      this.#placeAICueBall();
      return;
    }
    this.#aimAndShootAI();
  }

  #placeAICueBall() {
    if (!this.#isAITurn()) return;
    let spot = { x: CUE_START.x, z: CUE_START.z };
    if (!this.#isValidCuePlacement(spot.x, spot.z)) {
      spot = this.#findNearestSafeSpot(CUE_START.x, CUE_START.z);
    }
    this.cueBall.position.set(spot.x, BALL_CENTER_Y, spot.z);
    this.cueBall.velocity.set(0, 0, 0);
    this.cueBall.angularVelocity.set(0, 0, 0);
    this.cueBall.quaternion.identity();
    this.cueBall.active = true;
    this.cueBall.potted = false;
    this.cueBall.mesh.visible = true;
    this.cueBall.mesh.position.copy(this.cueBall.position);
    this.cueBall.mesh.quaternion.copy(this.cueBall.quaternion);
    this.handGhost.visible = false;
    this.phase = 'aiThinking';
    this.ui.setHint('AI 自由球', '白球已放置，准备击球');
    this.audio.ballInHand();
    this.#syncBallMeshes();

    this.aiTimer = window.setTimeout(() => {
      this.aiTimer = null;
      this.#aimAndShootAI();
    }, 620);
  }

  #aimAndShootAI() {
    if (!this.#isAITurn()) return;
    const shot = chooseAIShot(this, this.aiDifficulty);
    if (!shot) {
      this.aiThinking = false;
      this.phase = 'aiming';
      this.#setTurnHint();
      return;
    }

    this.phase = 'aiming';
    this.aimAngle = shot.angle;
    this.#updateAimVisuals(performance.now());
    this.#updateCueVisual(performance.now());
    const level = AI_LEVELS[this.aiDifficulty] ?? AI_LEVELS.medium;
    this.ui.setHint('AI 出杆', `${level.label} · ${shot.reason}`);

    this.aiTimer = window.setTimeout(() => {
      this.aiTimer = null;
      if (!this.#isAITurn() || this.phase !== 'aiming') return;
      this.aiThinking = false;
      this.#prepareStrike(shot.power, { angle: shot.angle, spin: shot.spin });
    }, 520);
  }

  #setTurnHint() {
    const player = this.players[this.current];
    const touch = this.ui.touchCapable;
    if (this.mode === 'practice') {
      this.ui.setHint(
        '自由练习',
        touch ? '拖动台面瞄准 · 按住左下角「击球」' : '移动鼠标瞄准，按住左键蓄力',
      );
      return;
    }
    if (!player.group) {
      this.ui.setHint(
        '开放球桌',
        touch ? '拖动台面瞄准 · 左下角按住击球' : '首颗合法落袋的球决定你的花色',
      );
      return;
    }
    const remaining = this.#getRemaining(player);
    if (remaining === 0) {
      this.ui.setHint('黑 8 决胜', touch ? '先碰黑 8 · 左下角按住击球' : '先碰黑 8，并将它打进');
      return;
    }
    this.ui.setHint(
      '你的回合',
      touch
        ? `${player.group === 'solids' ? '全色 1–7' : '花色 9–15'} · 剩 ${remaining} 颗 · 左下角击球`
        : `${player.group === 'solids' ? '全色 1–7' : '花色 9–15'} · 还剩 ${remaining} 颗`,
    );
  }

  #announceTurn(first, ballInHand) {
    const player = this.players[this.current];
    if (!player) return;
    const eyebrow = first
      ? 'BREAK · RACK 01'
      : ballInHand
        ? 'BALL IN HAND'
        : `TURN ${String(this.shotCount + 1).padStart(2, '0')}`;
    let text;
    if (this.mode === 'practice') {
      text = '将 15 颗目标球全部打进';
    } else if (this.mode === 'ai' && this.current === this.aiPlayerIndex) {
      text = ballInHand ? 'AI 正在放置白球' : 'AI 正在准备击球';
    } else if (ballInHand) {
      text = '自由球 · 点击台面放置白球';
    } else if (!player.group) {
      text = '开放球桌 · 首颗落袋定花色';
    } else {
      const remaining = this.#getRemaining(player);
      text = remaining === 0
        ? '目标：黑 8'
        : `${player.group === 'solids' ? '全色球' : '花色球'} · 剩余 ${remaining} 颗`;
    }
    this.ui.announce(eyebrow, player.name, text);
  }

  #enterBallInHand(first = false) {
    this.cueBall.active = false;
    this.cueBall.potted = false;
    this.cueBall.velocity.set(0, 0, 0);
    this.cueBall.angularVelocity.set(0, 0, 0);
    this.cueBall.mesh.visible = false;
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.canvas.style.cursor = 'copy';
    this.ui.setHint('自由球', '点击台面任意合法位置放置白球', 'hand');
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);

    let start = { x: CUE_START.x, z: CUE_START.z };
    if (!this.#isValidCuePlacement(start.x, start.z)) {
      start = this.#findNearestSafeSpot(CUE_START.x, CUE_START.z);
    }
    this.handPlacement = { ...start, valid: true };
    this.#positionHandGhost(start.x, start.z, true);
    this.handGhost.visible = true;
    if (first) this.canvas.style.cursor = 'copy';
  }

  #onPointerDown(event) {
    if (event.pointerType !== 'mouse' && event.button !== 0 && event.button !== 2) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.phase === 'menu' || this.phase === 'gameover') return;
    if (this.ui.isOverlayOpen()) return;
    if (!this.#isLocalTurn()) return;

    if (event.pointerType === 'touch') {
      this.touchPointers.add(event.pointerId);
      if (this.touchPointers.size > 1) {
        this.touchAiming = false;
        this.touchAimPointer = null;
        if (this.chargeSource === 'touch') this.cancelCharge();
        return;
      }
    }

    if (this.phase === 'ballInHand') {
      event.preventDefault();
      this.#updateHandFromEvent(event);
      this.#tryPlaceCueBall();
      return;
    }

    if (this.phase === 'aiming') {
      event.preventDefault();
      this.#setAimFromEvent(event);
      this.canvas.setPointerCapture?.(event.pointerId);
      if (event.pointerType === 'touch') {
        this.touchAiming = true;
        this.touchAimPointer = event.pointerId;
        this.ui.setHint('拖动瞄准', '移动手指调整方向 · 松开后按住左下角击球');
        this.audio.ui();
      } else {
        this.#startCharge('pointer');
      }
    }
  }

  #onPointerMove(event) {
    this.lastPointerEvent = event;
    if (event.pointerType === 'mouse' && (event.buttons & 2) === 2) return;
    if (!this.#isLocalTurn()) return;
    if (this.phase === 'ballInHand') {
      this.#updateHandFromEvent(event);
      return;
    }
    if (this.isOrbiting) return;
    if (this.phase === 'aiming') {
      if (
        event.pointerType !== 'touch'
        || (this.touchAiming && event.pointerId === this.touchAimPointer)
      ) {
        this.#setAimFromEvent(event);
      }
    }
  }

  #onPointerUp(event) {
    if (event.pointerType === 'touch') {
      this.touchPointers.delete(event.pointerId);
      if (this.touchAiming && event.pointerId === this.touchAimPointer) {
        this.touchAiming = false;
        this.touchAimPointer = null;
        if (this.phase === 'aiming') this.#setTurnHint();
      }
    }
    if (this.phase === 'charging' && this.chargeSource !== 'touchButton') {
      this.#finishCharge();
    }
    if (this.canvas.hasPointerCapture?.(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
  }

  #onPointerCancel(event) {
    if (event.pointerType === 'touch') {
      this.touchPointers.delete(event.pointerId);
      if (event.pointerId === this.touchAimPointer) {
        this.touchAiming = false;
        this.touchAimPointer = null;
      }
    }
    if (this.chargeSource !== 'touchButton') this.cancelCharge();
  }

  #onKeyDown(event) {
    if (event.target instanceof HTMLElement) {
      const onSpinDial = Boolean(event.target.closest('#spinDial'));
      const spinKey = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', '0'].includes(event.key);
      if ((onSpinDial && spinKey) || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) {
        return;
      }
      if ((event.code === 'Space' || event.code === 'Enter') && event.target.closest('button')) {
        return;
      }
    }

    if (event.code === 'KeyM') {
      event.preventDefault();
      this.ui.toggleSound();
      return;
    }
    if (event.code === 'KeyG') {
      event.preventDefault();
      this.ui.toggleGuide();
      return;
    }
    if (event.code === 'KeyH') {
      event.preventDefault();
      if (this.ui.isHelpOpen()) this.ui.showHelp(false);
      else this.ui.showHelp(true);
      return;
    }
    if (this.ui.isOverlayOpen()) return;
    if (this.phase === 'menu' || this.phase === 'gameover') return;

    if (event.code === 'KeyR' || event.code === 'KeyV') {
      event.preventDefault();
      this.cycleCamera();
      return;
    }

    if (!this.#isLocalTurn()) return;

    if (this.phase === 'aiming' && (event.code === 'KeyA' || event.code === 'ArrowLeft')) {
      event.preventDefault();
      this.aimAngle -= event.shiftKey ? 0.0018 : 0.0075;
      this.#updateAimVisuals(performance.now());
      return;
    }
    if (this.phase === 'aiming' && (event.code === 'KeyD' || event.code === 'ArrowRight')) {
      event.preventDefault();
      this.aimAngle += event.shiftKey ? 0.0018 : 0.0075;
      this.#updateAimVisuals(performance.now());
      return;
    }

    if (event.code === 'Space') {
      event.preventDefault();
      if (event.repeat) return;
      if (this.phase === 'aiming') this.#startCharge('key');
      return;
    }

    if (event.code === 'Enter' && this.phase === 'ballInHand') {
      event.preventDefault();
      this.#tryPlaceCueBall();
    }
  }

  #onKeyUp(event) {
    if (event.code !== 'Space') return;
    if (this.phase === 'charging' && this.chargeSource === 'key') {
      event.preventDefault();
      this.#finishCharge();
    }
  }

  #startCharge(source) {
    if (this.phase !== 'aiming') return false;
    if (this.ui.isOverlayOpen()) return false;
    if (!this.#isLocalTurn()) return false;
    if (!this.cueBall.active) return false;
    this.touchAiming = false;
    this.touchAimPointer = null;
    this.phase = 'charging';
    this.chargeStartedAt = performance.now();
    this.chargeSource = source;
    this.power = 0;
    this.ui.setPower(0, true);
    this.ui.setHint(
      '蓄力中',
      source === 'touchButton' ? '松开左下角按钮击球' : '松开左键 / 空格击球',
    );
    this.audio.ui();
    return true;
  }

  cancelCharge() {
    if (this.phase !== 'charging') return;
    this.phase = 'aiming';
    this.power = 0;
    this.chargeSource = null;
    this.ui.setPower(0, false);
    this.ui.setCharging(false);
    this.#setTurnHint();
  }

  #finishCharge() {
    if (this.phase !== 'charging') return;
    const elapsed = performance.now() - this.chargeStartedAt;
    const elapsedPower = clamp(elapsed / 1120, 0, 1);
    this.phase = 'aiming';
    if (elapsed < 105 || elapsedPower < 0.055) {
      this.power = 0;
      this.ui.setPower(0, false);
      this.ui.setCharging(false);
      this.ui.toast('按住蓄力，松开击球', '', 1600);
      this.#setTurnHint();
      return;
    }

    // Use elapsed time as the source of truth, so a throttled render loop can
    // never swallow a valid shot or fire at the wrong strength.
    const power = clamp(Math.max(this.power, elapsedPower), 0.055, 1);
    this.power = power;

    if (this.onlineRole === 'guest' && this.#isLocalTurn()) {
      this.ui.setCharging(false);
      this.ui.setPower(power, false);
      this.ui.setPowerEnabled(false);
      this.ui.setSpinEnabled(false);
      this.ui.setHint('已出杆', '等待房主同步球局');
      this.onlineShotPending = true;
      this.onlineShotCountAtSend = this.shotCount;
      this.phase = 'waitingOpponent';
      this.cueGroup.visible = false;
      this.aimGroup.visible = false;
      this.cueHalo.visible = false;
      this.onlineController?.sendShot({
        power,
        angle: this.aimAngle,
        spin: this.ui.getSpin(),
      });
      return;
    }

    this.#prepareStrike(power);
  }

  #prepareStrike(power, options = {}) {
    const currentPlayer = this.players[this.current];
    const shotAngle = Number.isFinite(options.angle) ? options.angle : this.aimAngle;
    this.aimAngle = shotAngle;
    const direction = new THREE.Vector3(
      Math.cos(shotAngle),
      0,
      Math.sin(shotAngle),
    );
    const spin = options.spin
      ? {
        x: clamp(Number(options.spin.x) || 0, -1, 1),
        y: clamp(Number(options.spin.y) || 0, -1, 1),
      }
      : this.ui.getSpin();
    this.shotCount += 1;
    this.shotData = {
      firstContact: null,
      potted: [],
      railHits: 0,
    };
    this.preShot = {
      remaining: currentPlayer.group === 'all'
        ? this.#getRemaining(currentPlayer)
        : currentPlayer.group
          ? this.#getRemaining(currentPlayer)
          : 7,
      open: !currentPlayer.group,
      group: currentPlayer.group,
    };
    this.phase = 'striking';
    this.strikeStartedAt = performance.now();
    this.power = power;
    this.cueGap = 0.032 + power * 0.19;
    this.pendingStrike = {
      power,
      direction,
      spin,
      gapStart: this.cueGap,
    };
    this.ui.setPower(power, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.ui.setHint('出杆', '力量与旋转已经锁定');
    this.ui.updateScoreboard({
      ...this.#scoreboardPayload(),
      shotNumber: this.shotCount + 1,
      firstShot: false,
    });
  }

  #launchStrike() {
    if (!this.pendingStrike) return;
    const { power, direction, spin } = this.pendingStrike;
    this.pendingStrike = null;
    this.physics.resetShot();
    this.physics.strike(this.cueBall, {
      power,
      direction,
      spinX: spin.x,
      spinY: spin.y,
    });
    this.audio.strike(power);
    this.phase = 'simulating';
    this.simulationStartedAt = performance.now();
    this.settledAt = 0;
    this.accumulator = 0;
    this.ui.setCharging(false);
    this.ui.setPower(power, false);
    this.ui.setHint('球在滚动', '等待所有球完全停下');
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.ui.updateScoreboard(this.#scoreboardPayload());
  }

  #updateCharge(now) {
    if (this.phase !== 'charging') return;
    this.power = clamp((now - this.chargeStartedAt) / 1120, 0, 1);
    this.ui.setPower(this.power, true);
    this.#updateCueVisual(now);
  }

  #handlePhysicsEvents(events) {
    for (const event of events) {
      if (event.type === 'ball') {
        this.audio.ball(event.speed);
        if (event.a === 0 || event.b === 0) {
          const other = event.a === 0 ? event.b : event.a;
          if (this.shotData && this.shotData.firstContact === null) {
            this.shotData.firstContact = other;
          }
        }
      } else if (event.type === 'rail') {
        this.audio.rail(event.speed);
        if (this.shotData && this.shotData.firstContact !== null) {
          this.shotData.railHits += 1;
        }
      } else if (event.type === 'pot') {
        this.#handlePot(event);
      }
    }
  }

  #handlePot(event) {
    if (!this.shotData) return;
    this.shotData.potted.push(event.ballId);
    const ball = this.balls.find((candidate) => candidate.id === event.ballId);
    if (!ball) return;
    if (event.ballId !== 0) {
      this.pottedIds.add(event.ballId);
    }
    this.audio.pocket();
    this.fallingBalls.push({
      ball,
      startedAt: performance.now(),
      from: ball.position.clone(),
      pocket: { x: event.pocket.x, z: event.pocket.z },
      duration: 0.62,
    });
  }

  #updateSimulation(dt, now) {
    let steps = 0;
    this.accumulator += dt;
    while (this.accumulator >= FIXED_STEP && steps < 12) {
      const events = this.physics.step(FIXED_STEP);
      this.#handlePhysicsEvents(events);
      this.accumulator -= FIXED_STEP;
      steps += 1;
    }
    if (steps === 12) {
      this.accumulator = Math.min(this.accumulator, FIXED_STEP * 2);
    }

    this.#syncBallMeshes();
    this.#updateFalling(now);

    if (now - this.simulationStartedAt > MAX_SHOT_SECONDS * 1000) {
      this.physics.stopAll();
      this.#syncBallMeshes();
    }

    const stopped = this.physics.allStopped() && this.fallingBalls.length === 0;
    if (stopped) {
      if (!this.settledAt) this.settledAt = now;
      if (now - this.settledAt > 520) {
        this.#resolveShot();
      }
    } else {
      this.settledAt = 0;
    }
  }

  #syncBallMeshes() {
    const now = performance.now();
    for (const ball of this.balls) {
      if (!ball.active) {
        if (ball.shadow) ball.shadow.visible = false;
        continue;
      }
      if (this.onlineRole === 'guest' && ball.networkToPosition) {
        const t = clamp((now - ball.networkStartedAt) / ball.networkDuration, 0, 1);
        ball.mesh.position.lerpVectors(ball.networkFromPosition, ball.networkToPosition, t);
        ball.mesh.quaternion.slerpQuaternions(
          ball.networkFromQuaternion,
          ball.networkToQuaternion,
          t,
        );
        if (t >= 1) {
          ball.networkFromPosition = ball.networkToPosition.clone();
          ball.networkFromQuaternion = ball.networkToQuaternion.clone();
        }
      } else {
        ball.mesh.position.copy(ball.position);
        ball.mesh.quaternion.copy(ball.quaternion);
      }
      ball.mesh.position.y -= BALL_VISUAL_SINK;
      if (ball.shadow) {
        ball.shadow.visible = ball.mesh.visible;
        ball.shadow.position.set(
          ball.mesh.position.x,
          TABLE.surfaceY + CLOTH_TOP + 0.0004,
          ball.mesh.position.z,
        );
      }
    }
  }

  #updateFalling(now) {
    for (let index = this.fallingBalls.length - 1; index >= 0; index -= 1) {
      const fall = this.fallingBalls[index];
      const raw = clamp((now - fall.startedAt) / (fall.duration * 1000), 0, 1);
      const t = easeOutCubic(raw);
      const ball = fall.ball;
      const droop = Math.pow(raw, 1.7);
      ball.mesh.position.set(
        THREE.MathUtils.lerp(fall.from.x, fall.pocket.x, Math.min(1, t * 1.15)),
        BALL_CENTER_Y - droop * 0.21,
        THREE.MathUtils.lerp(fall.from.z, fall.pocket.z, Math.min(1, t * 1.15)),
      );
      ball.mesh.scale.setScalar(1 - droop * 0.28);
      if (raw >= 1) {
        ball.mesh.visible = false;
        ball.mesh.scale.setScalar(1);
        this.fallingBalls.splice(index, 1);
      }
    }
  }

  #resolveShot() {
    if (this.phase !== 'simulating' || !this.shotData) return;
    this.phase = 'resolving';
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.settledAt = 0;

    const shooterIndex = this.current;
    const shooter = this.players[shooterIndex];
    const firstContact = this.shotData.firstContact;
    const potted = [...this.shotData.potted];
    const cuePotted = potted.includes(0);
    const objectPotted = potted.filter((id) => id > 0);
    let eightPotted = objectPotted.includes(8);
    const pre = this.preShot ?? { remaining: 7, open: true, group: null };

    if (this.mode === 'practice') {
      this.#resolvePractice(objectPotted, cuePotted);
      return;
    }

    if (eightPotted && this.shotCount === 1) {
      this.#respotEight();
      eightPotted = false;
      this.ui.toast('黑 8 开球落袋 · 已重新摆回', '', 2200);
    }

    let foul = null;
    let foulText = '';
    const open = !shooter.group;

    if (!firstContact) {
      foul = 'no-contact';
      foulText = '空杆：没有碰到任何球';
    } else if (cuePotted) {
      foul = 'scratch';
      foulText = '白球落袋';
    } else if (!open) {
      const required = shooter.group === 'solids' ? '全色球' : '花色球';
      if (pre.remaining > 0 && groupOfBall(firstContact) !== shooter.group) {
        foul = 'wrong-ball';
        foulText = `先碰到了非目标球（应为${required}）`;
      } else if (pre.remaining === 0 && firstContact !== 8) {
        foul = 'miss-eight';
        foulText = '清台后必须先碰黑 8';
      }
    } else if (firstContact === 8 && this.shotCount > 1) {
      foul = 'open-eight';
      foulText = '开放球桌不能先碰黑 8';
    }

    this.totalPots += objectPotted.filter((id) => !(id === 8 && this.shotCount === 1)).length;

    const opponentIndex = 1 - shooterIndex;
    if (eightPotted) {
      const legalWin = !foul && !open && pre.remaining === 0;
      if (legalWin) {
        this.#endGame(shooterIndex, '黑 8 精准落袋，本局清台成功。', 'MATCH WON');
      } else {
        const reason = foul
          ? `黑 8 落袋，但本轮犯规：${foulText}。`
          : open
            ? '开放球桌阶段提前打进黑 8。'
            : `尚未清完己方球，黑 8 提前落袋。`;
        this.#endGame(opponentIndex, reason, 'BLACK 8 · FOUL');
      }
      return;
    }

    let assigned = false;
    if (open && !foul) {
      const firstObject = objectPotted.find((id) => id !== 8);
      if (firstObject) {
        const group = groupOfBall(firstObject);
        shooter.group = group;
        const opponentGroup = group === 'solids' ? 'stripes' : 'solids';
        this.players[opponentIndex].group = opponentGroup;
        assigned = true;
      }
    }

    let ownPotted = 0;
    if (!foul && shooter.group && shooter.group !== 'all') {
      ownPotted = objectPotted.filter(
        (id) => id !== 8 && groupOfBall(id) === shooter.group,
      ).length;
    }

    const remainingAfter = shooter.group && shooter.group !== 'all'
      ? this.#getRemaining(shooter)
      : 7;

    if (foul) {
      this.cueBall.active = false;
      this.cueBall.potted = false;
      this.cueBall.mesh.visible = false;
      this.cueBall.velocity.set(0, 0, 0);
      this.cueBall.angularVelocity.set(0, 0, 0);
      this.audio.foul();
      this.ui.toast(`犯规 · ${foulText}`, 'foul', 3000);
      this.current = opponentIndex;
      this.#beginTurn({
        announce: false,
        ballInHand: true,
      });
      this.ui.announce(
        'FOUL · BALL IN HAND',
        this.players[this.current].name,
        '自由球 · 点击台面放置白球',
      );
      return;
    }

    this.audio.turnChange();
    if (assigned) {
      const groupLabel = shooter.group === 'solids' ? '全色球 1–7' : '花色球 9–15';
      this.ui.toast(`${shooter.name} 锁定 ${groupLabel}`, 'success', 2600);
    }

    if (ownPotted > 0) {
      this.current = shooterIndex;
      if (!assigned) this.ui.toast(`进球有效 · 继续击球`, 'success', 1800);
      this.#beginTurn({ announce: assigned });
      if (assigned) {
        const groupLabel = shooter.group === 'solids' ? '全色球 1–7' : '花色球 9–15';
        this.ui.announce('GROUPS SET', shooter.name, `目标：${groupLabel}`);
      }
      return;
    }

    const nextPlayer = opponentIndex;
    this.current = nextPlayer;
    const text = assigned
      ? '分组确定，交换球权'
      : remainingAfter === 0
        ? '未进黑 8，交换球权'
        : '未进目标球，交换球权';
    this.ui.toast(text, '', 2100);
    this.#beginTurn({ announce: true });
  }

  #resolvePractice(objectPotted, cuePotted) {
    this.totalPots += objectPotted.length;
    const allPotted = this.pottedIds.size >= 15;
    if (allPotted) {
      this.#endGame(0, '十五颗目标球全部落袋，练习桌清台完成。', 'TABLE CLEARED', '清台完成');
      return;
    }

    if (cuePotted) {
      this.cueBall.active = false;
      this.cueBall.potted = false;
      this.cueBall.mesh.visible = false;
      this.cueBall.velocity.set(0, 0, 0);
      this.cueBall.angularVelocity.set(0, 0, 0);
      this.ui.toast('白球落袋 · 自由球', 'foul', 2200);
      this.#beginTurn({ announce: false, ballInHand: true });
      return;
    }

    this.ui.updateScoreboard(this.#scoreboardPayload());
    if (objectPotted.length > 0) {
      this.ui.toast(`入袋 ${objectPotted.length} 颗 · 继续练习`, 'success', 1600);
    } else {
      this.ui.toast('未进球 · 继续练习', '', 1400);
    }
    this.#beginTurn({ announce: false });
  }

  #endGame(winnerIndex, reason, eyebrow = 'TABLE CLOSED', customTitle = null) {
    this.#clearAITimer();
    this.phase = 'gameover';
    this.power = 0;
    this.ui.setPower(0, false);
    this.ui.setPowerEnabled(false);
    this.ui.setSpinEnabled(false);
    this.audio.win();
    this.ui.updateScoreboard(this.#scoreboardPayload());
    const elapsed = Math.max(0, (performance.now() - this.matchStartedAt) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = Math.floor(elapsed % 60);
    this.lastResult = {
      winnerIndex,
      winnerName: this.players[winnerIndex]?.name ?? '胜者',
      title: customTitle,
      reason,
      shots: this.shotCount,
      pots: this.totalPots,
      time: `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
      eyebrow,
    };
    this.ui.showResult(this.lastResult);
    this.cueGroup.visible = false;
    this.aimGroup.visible = false;
    this.cueHalo.visible = false;
    this.canvas.style.cursor = 'default';
  }

  #respotEight() {
    const eight = this.ballByNumber.get(8);
    this.pottedIds.delete(8);
    eight.active = true;
    eight.potted = false;
    eight.velocity.set(0, 0, 0);
    eight.angularVelocity.set(0, 0, 0);
    eight.mesh.visible = true;
    eight.mesh.scale.setScalar(1);
    const spot = this.#findNearestSafeSpot(RACK_APEX_X, 0, 8);
    eight.position.set(spot.x, BALL_CENTER_Y, spot.z);
    eight.mesh.position.copy(eight.position);
  }

  #findNearestSafeSpot(preferredX, preferredZ, excludeId = null) {
    const margin = BALL_RADIUS + 0.006;
    const candidates = [];
    for (let radius = 0; radius <= 0.55; radius += 0.045) {
      const steps = radius === 0 ? 1 : 16;
      for (let i = 0; i < steps; i += 1) {
        const angle = (i / steps) * Math.PI * 2;
        candidates.push({
          x: preferredX + Math.cos(angle) * radius,
          z: preferredZ + Math.sin(angle) * radius,
        });
      }
    }

    for (const candidate of candidates) {
      if (Math.abs(candidate.x) > TABLE.halfLength - margin) continue;
      if (Math.abs(candidate.z) > TABLE.halfWidth - margin) continue;
      let blocked = false;
      for (const pocket of POCKETS) {
        if (Math.hypot(candidate.x - pocket.x, candidate.z - pocket.z) < pocket.radius + BALL_RADIUS) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      for (const ball of this.balls) {
        if (!ball.active || ball.id === excludeId) continue;
        if (Math.hypot(candidate.x - ball.position.x, candidate.z - ball.position.z) < BALL_RADIUS * 2 + 0.004) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return candidate;
    }
    return { x: 0, z: 0 };
  }

  #getRemaining(player) {
    if (!player) return 0;
    if (this.mode === 'practice' || player.group === 'all') {
      return 15 - [...this.pottedIds].filter((id) => id >= 1 && id <= 15).length;
    }
    if (!player.group) return 7;
    const ids = player.group === 'solids'
      ? [1, 2, 3, 4, 5, 6, 7]
      : [9, 10, 11, 12, 13, 14, 15];
    return ids.filter((id) => !this.pottedIds.has(id)).length;
  }

  #setAimFromEvent(event) {
    if (!this.cueBall?.active) return;
    const point = this.#tablePointFromEvent(event);
    if (!point) return;
    const dx = point.x - this.cueBall.position.x;
    const dz = point.z - this.cueBall.position.z;
    if (Math.hypot(dx, dz) < 0.035) return;
    this.aimAngle = Math.atan2(dz, dx);
    if (this.viewMode !== '2d') {
      this.#updateAimVisuals(performance.now());
      this.#updateCueVisual(performance.now());
    }
  }

  #tablePointFromEvent(event) {
    if (this.viewMode === '2d') {
      const rect = this.canvas.getBoundingClientRect();
      const point = this.renderer2D.screenToWorld(
        event.clientX - rect.left,
        event.clientY - rect.top,
      );
      return new THREE.Vector3(point.x, TABLE.surfaceY, point.z);
    }
    const rect = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.pointer.set(x, y);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const point = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(this.tablePlane, point);
    return hit ? point : null;
  }

  #updateHandFromEvent(event) {
    const point = this.#tablePointFromEvent(event);
    if (!point) {
      this.handGhost.visible = false;
      this.handPlacement = null;
      return;
    }
    const valid = this.#isValidCuePlacement(point.x, point.z);
    this.handPlacement = { x: point.x, z: point.z, valid };
    this.#positionHandGhost(point.x, point.z, valid);
    this.handGhost.visible = true;
  }

  #positionHandGhost(x, z, valid) {
    this.handGhost.position.set(x, BALL_CENTER_Y, z);
    this.handGhostRing.position.set(0, -BALL_RADIUS + 0.004, 0);
    const color = valid ? 0xffdcaa : 0xd77762;
    this.handGhostSphere.material.color.setHex(color);
    this.handGhostRing.material.color.setHex(color);
    this.handGhostSphere.material.opacity = valid ? 0.24 : 0.11;
    this.handGhostRing.material.opacity = valid ? 0.62 : 0.4;
  }

  #isValidCuePlacement(x, z) {
    const margin = BALL_RADIUS + 0.008;
    if (Math.abs(x) > TABLE.halfLength - margin) return false;
    if (Math.abs(z) > TABLE.halfWidth - margin) return false;
    for (const pocket of POCKETS) {
      if (Math.hypot(x - pocket.x, z - pocket.z) < pocket.radius + BALL_RADIUS + 0.005) {
        return false;
      }
    }
    for (const ball of this.balls) {
      if (!ball.active) continue;
      if (Math.hypot(x - ball.position.x, z - ball.position.z) < BALL_RADIUS * 2 + 0.006) {
        return false;
      }
    }
    return true;
  }

  #tryPlaceCueBall() {
    if (this.phase !== 'ballInHand') return;
    if (!this.#isLocalTurn()) return;
    if (!this.handPlacement?.valid) {
      if (performance.now() - this.toastCooldown > 900) {
        this.ui.toast('此处无法放置白球', 'foul', 1600);
        this.toastCooldown = performance.now();
      }
      return;
    }

    const { x, z } = this.handPlacement;

    if (this.onlineRole === 'guest') {
      this.onlinePlacementPending = true;
      this.phase = 'waitingOpponent';
      this.handGhost.visible = false;
      this.canvas.style.cursor = 'default';
      this.ui.setPowerEnabled(false);
      this.ui.setSpinEnabled(false);
      this.ui.setHint('已放置白球', '等待房主确认球局');
      this.onlineController?.sendPlacement({ x, z });
      return;
    }
    this.cueBall.position.set(x, BALL_CENTER_Y, z);
    this.cueBall.velocity.set(0, 0, 0);
    this.cueBall.angularVelocity.set(0, 0, 0);
    this.cueBall.quaternion.identity();
    this.cueBall.active = true;
    this.cueBall.potted = false;
    this.cueBall.mesh.visible = true;
    this.cueBall.mesh.position.copy(this.cueBall.position);
    this.cueBall.mesh.quaternion.copy(this.cueBall.quaternion);
    this.handGhost.visible = false;
    this.canvas.style.cursor = 'crosshair';
    this.phase = 'aiming';
    this.aimAngle = Math.atan2(-z, -x);
    if (Math.hypot(x, z) < 0.2) this.aimAngle = 0;
    this.ui.setPowerEnabled(true);
    this.ui.setSpinEnabled(true);
    this.ui.setPower(0, false);
    this.ui.resetSpin();
    this.#setTurnHint();
    this.audio.ballInHand();
    this.#updateAimVisuals(performance.now());
    this.#updateCueVisual(performance.now());
  }

  #updateAimVisuals(now) {
    if (!this.cueBall?.active || !['aiming', 'charging', 'striking'].includes(this.phase)) {
      this.aimGroup.visible = false;
      this.cueHalo.visible = false;
      return;
    }

    const cue = this.cueBall.position;
    const dir = _dir.set(Math.cos(this.aimAngle), 0, Math.sin(this.aimAngle)).normalize();
    let nearestBall = null;
    let nearestT = Infinity;

    for (const ball of this.balls) {
      if (!ball.active || ball.id === 0) continue;
      const ox = ball.position.x - cue.x;
      const oz = ball.position.z - cue.z;
      const projection = ox * dir.x + oz * dir.z;
      if (projection <= BALL_RADIUS * 0.5) continue;
      const perpendicularSq = ox * ox + oz * oz - projection * projection;
      const radiusSq = (BALL_RADIUS * 2) * (BALL_RADIUS * 2);
      if (perpendicularSq > radiusSq) continue;
      const offset = Math.sqrt(radiusSq - perpendicularSq);
      const t = projection - offset;
      if (t > 0 && t < nearestT) {
        nearestT = t;
        nearestBall = ball;
      }
    }

    let railT = Infinity;
    let railNormal = null;
    if (Math.abs(dir.x) > 1e-6) {
      const tx = ((dir.x > 0 ? TABLE.halfLength - BALL_RADIUS : -TABLE.halfLength + BALL_RADIUS) - cue.x) / dir.x;
      if (tx > 0 && tx < railT) {
        railT = tx;
        railNormal = new THREE.Vector3(dir.x > 0 ? -1 : 1, 0, 0);
      }
    }
    if (Math.abs(dir.z) > 1e-6) {
      const tz = ((dir.z > 0 ? TABLE.halfWidth - BALL_RADIUS : -TABLE.halfWidth + BALL_RADIUS) - cue.z) / dir.z;
      if (tz > 0 && tz < railT) {
        railT = tz;
        railNormal = new THREE.Vector3(0, 0, dir.z > 0 ? -1 : 1);
      }
    }

    const hitBall = nearestBall && nearestT < railT;
    const travel = hitBall ? nearestT : railT;
    if (!Number.isFinite(travel) || travel <= 0.01) {
      this.aimGroup.visible = false;
      this.cueHalo.visible = false;
      return;
    }

    const end = _v1.copy(cue).addScaledVector(dir, travel);
    const start = _v2.copy(cue).addScaledVector(dir, BALL_RADIUS * 1.02);
    const visible = this.guideEnabled;
    this.aimGroup.visible = true;
    this.aimLine.visible = visible && travel > BALL_RADIUS;
    this.targetLine.visible = false;
    this.ghostBall.visible = false;
    this.targetMarker.visible = visible;

    if (this.aimLine.visible) {
      this.#setRibbon(this.aimLine, start, end, 0.011);
    }

    this.targetMarker.position.set(end.x, TABLE.surfaceY + 0.0045, end.z);
    this.targetMarker.scale.setScalar(0.92 + Math.sin(now * 0.005) * 0.06);

    if (hitBall && visible) {
      const objectCenter = nearestBall.position;
      const objectDirection = _v4
        .set(objectCenter.x - end.x, 0, objectCenter.z - end.z)
        .normalize();
      this.ghostBall.visible = true;
      this.ghostBall.position.copy(end);
      this.ghostBall.position.y = BALL_CENTER_Y;
      this.ghostBall.scale.setScalar(1 + Math.sin(now * 0.004) * 0.02);
      const targetStart = _v3
        .copy(objectCenter)
        .addScaledVector(objectDirection, BALL_RADIUS * 1.05);
      const targetEnd = _v2
        .copy(objectCenter)
        .addScaledVector(objectDirection, BALL_RADIUS + 0.34);
      this.targetLine.visible = true;
      this.#setRibbon(this.targetLine, targetStart, targetEnd, 0.0045);
      this.targetMarker.material.color.setHex(0xdfe8df);
    } else {
      this.targetMarker.material.color.setHex(0xffdfab);
      if (railNormal) {
        const reflected = _v3.copy(dir).sub(
          _v4.copy(railNormal).multiplyScalar(2 * dir.dot(railNormal)),
        );
        const reflectEnd = _v2.copy(end).addScaledVector(reflected, 0.23);
        if (this.guideEnabled) {
          this.targetLine.visible = true;
          this.#setRibbon(this.targetLine, end, reflectEnd, 0.003);
        }
      }
    }

    this.cueHalo.visible = true;
    this.cueHalo.position.set(cue.x, TABLE.surfaceY + 0.005, cue.z);
    this.cueHalo.scale.setScalar(0.98 + Math.sin(now * 0.0035) * 0.045);
    this.cueHalo.material.opacity = this.phase === 'charging' ? 0.64 : 0.42;
  }

  #setRibbon(mesh, start, end, width) {
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.002) {
      mesh.visible = false;
      return;
    }
    mesh.position.set(
      (start.x + end.x) / 2,
      TABLE.surfaceY + 0.0042,
      (start.z + end.z) / 2,
    );
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.scale.set(length, 1, width / 1);
    const texture = mesh.material.map;
    texture.repeat.x = Math.max(1.2, length / 0.072);
    texture.needsUpdate = true;
  }

  #updateCueVisual(now) {
    if (!this.cueBall?.active || !['aiming', 'charging', 'striking'].includes(this.phase)) {
      this.cueGroup.visible = false;
      return;
    }
    const back = _v1
      .set(-Math.cos(this.aimAngle), 0.052, -Math.sin(this.aimAngle))
      .normalize();
    this.cueGroup.position.copy(this.cueBall.position);
    this.cueGroup.quaternion.setFromUnitVectors(Z_AXIS, back);
    if (this.phase === 'charging') {
      this.cueGap = 0.032 + this.power * 0.17;
    } else if (this.phase === 'striking') {
      const t = clamp((now - this.strikeStartedAt) / 80, 0, 1);
      this.cueGap = (this.pendingStrike?.gapStart ?? this.cueGap) * (1 - easeOutCubic(t));
    } else {
      this.cueGap = 0.032;
    }
    this.cueBody.position.z = BALL_RADIUS + this.cueGap;
    this.cueGroup.visible = true;
  }

  #updateHandGhost(now) {
    if (this.phase !== 'ballInHand') {
      this.handGhost.visible = false;
      return;
    }
    if (this.handPlacement) {
      this.handGhost.visible = true;
      this.handGhostRing.scale.setScalar(1 + Math.sin(now * 0.004) * 0.06);
    }
  }

  #updateStrike(now) {
    if (this.phase !== 'striking') return;
    const elapsed = now - this.strikeStartedAt;
    this.#updateCueVisual(now);
    if (elapsed >= 80) {
      this.#launchStrike();
    }
  }

  #startCameraTween(presetIndex, duration = 800) {
    const preset = this.#getCameraPreset(presetIndex);
    this.cameraTween = {
      startedAt: performance.now(),
      duration,
      fromPosition: this.camera.position.clone(),
      toPosition: preset.position.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: preset.target.clone(),
    };
    this.controls.enabled = false;
  }

  #getCameraPreset(index) {
    const aspect = window.innerWidth / window.innerHeight;
    const portrait = aspect < 0.9;
    const widen = aspect < 1.25 ? 1.1 : 1;
    const portraitPresets = [
      {
        // A head-string view: the table runs into the frame, which makes much
        // better use of a tall phone screen than the landscape broadcast view.
        position: new THREE.Vector3(-3.2, 2.15, 2.2),
        target: new THREE.Vector3(0.1, TABLE.surfaceY + 0.02, 0),
      },
      {
        position: new THREE.Vector3(0, 4.25, 2.4),
        target: new THREE.Vector3(0, TABLE.surfaceY, 0),
      },
      {
        position: new THREE.Vector3(2.5, 2.35, 3.75),
        target: new THREE.Vector3(0, TABLE.surfaceY, 0),
      },
    ];
    const presets = [
      {
        position: new THREE.Vector3(0, 2.55, 3.32 * widen),
        target: new THREE.Vector3(0, TABLE.surfaceY + 0.02, 0),
      },
      {
        position: new THREE.Vector3(0.001, 4.38, 0.72 * widen),
        target: new THREE.Vector3(0, TABLE.surfaceY, 0),
      },
      {
        position: new THREE.Vector3(0, 1.72, 2.88 * widen),
        target: new THREE.Vector3(0, TABLE.surfaceY + 0.02, 0),
      },
    ];
    const list = portrait ? portraitPresets : presets;
    return list[index % list.length];
  }

  #updateCamera(now) {
    if (this.cameraTween) {
      const t = clamp((now - this.cameraTween.startedAt) / this.cameraTween.duration, 0, 1);
      const eased = easeInOutCubic(t);
      this.camera.position.lerpVectors(
        this.cameraTween.fromPosition,
        this.cameraTween.toPosition,
        eased,
      );
      this.controls.target.lerpVectors(
        this.cameraTween.fromTarget,
        this.cameraTween.toTarget,
        eased,
      );
      this.camera.lookAt(this.controls.target);
      if (t >= 1) {
        this.cameraTween = null;
        this.controls.enabled = this.phase !== 'menu';
        this.controls.update();
      }
      return;
    }

    if (this.phase === 'menu') {
      this.#setMenuCamera(this.menuTime);
      this.controls.target.set(-0.48, TABLE.surfaceY + 0.04, 0);
      this.camera.lookAt(this.controls.target);
      return;
    }

    this.controls.update();
  }

  #setMenuCamera(time) {
    const aspect = window.innerWidth / window.innerHeight;
    const target = _v1.set(-0.47, TABLE.surfaceY + 0.06, 0);
    const radius = aspect < 0.9 ? 4.55 : 3.82;
    const angle = Math.sin(time * 0.075) * 0.045 - 0.01;
    this.camera.position.set(
      target.x + Math.sin(angle) * radius,
      TABLE.surfaceY + (aspect < 0.9 ? 2.05 : 1.78),
      Math.cos(angle) * radius,
    );
    this.camera.lookAt(target);
    this.controls.target.copy(target);
  }

  #animate(now) {
    requestAnimationFrame((time) => this.#animate(time));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.phase === 'menu') {
      this.menuTime += dt;
      if (this.viewMode === '2d') {
        this.renderer2D.render(this);
        return;
      }
      this.room.updateDust(now * 0.001);
      this.#updateCamera(now);
      this.#updateAimVisuals(now);
      this.#updateHandGhost(now);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.viewMode === '2d') {
      this.#updateCharge(now);
      this.#updateStrike(now);
      if (this.phase === 'simulating') this.#updateSimulation(dt, now);
      this.#syncBallMeshes();
      this.renderer2D.render(this);
      this.canvas.style.cursor = (!this.ui.isOverlayOpen() && this.phase === 'aiming')
        ? 'crosshair'
        : 'default';
      return;
    }

    this.#updateCamera(now);
    this.#updateCharge(now);
    this.#updateStrike(now);
    if (this.phase === 'simulating') {
      this.#updateSimulation(dt, now);
    }
    this.#updateFalling(now);
    this.#updateAimVisuals(now);
    this.#updateCueVisual(now);
    this.#updateHandGhost(now);
    this.room.updateDust(now * 0.001);
    this.#syncBallMeshes();

    if (!this.ui.isOverlayOpen() && this.phase === 'aiming') {
      this.canvas.style.cursor = 'crosshair';
    }

    this.renderer.render(this.scene, this.camera);
  }
}
