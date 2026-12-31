import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ActorAnimState,
  computeWalkPose,
  createActorAnimState,
  createRagdollState,
  stepRagdoll,
} from './actorMotion';
import { audio } from './audio';
import {
  calculateDamage,
  calculateRoundEconomy,
  calculateWeaponSpread,
  getClosestMapHit,
  getSprayOffset,
  hasLineOfSight,
  rayHitPlayer,
  resolvePlayerAABB,
} from './ballistics';
import {
  BOT_NAMES_CT,
  BOT_NAMES_T,
  MAP_BOXES,
  MAP_HALF_SIZE,
  SPAWN_POINTS,
  WAYPOINTS,
  getGroundHeightAt,
  isPointInBombSite,
} from './mapData';
import { AnimatedDecorHandles, buildMapDecor } from './mapDecor';
import { createWorldTextures, WorldTextures } from './skinTextures';
import {
  ActorState,
  BombState,
  BuyItemId,
  GameMode,
  GameScreen,
  GameSettings,
  GrenadeEntity,
  GrenadeType,
  KillFeedEntry,
  MatchSnapshot,
  PlayerProfile,
  RoundPhase,
  ShotEvent,
  Team,
  WeaponId,
} from './types';
import {
  buildCharacterModel,
  buildViewModel,
  CharacterModelHandle,
  setWeaponWoodTexture,
  ViewModelHandle,
} from './weaponModels';
import { EQUIPMENT, GRENADES, WEAPONS, canTeamBuy, getDefaultPistol } from './weapons';

export interface HudSnapshot {
  screen: GameScreen;
  mode: GameMode;
  isOnline: boolean;
  roomName: string;
  round: number;
  maxRounds: number;
  roundsToWin: number;
  scoreCT: number;
  scoreT: number;
  phase: RoundPhase;
  phaseTimer: number;
  winTeam?: Team;
  winReason?: string;
  player: ActorState;
  actors: ActorState[];
  bomb: BombState;
  grenades: GrenadeEntity[];
  killFeed: KillFeedEntry[];
  announcement: { text: string; tone: 'neutral' | 'ct' | 't' | 'gold' } | null;
  hitmarker: { headshot: boolean; kill: boolean; id: number } | null;
  damageFlash: number;
  flashBlind: number;
  scopeLevel: 0 | 1 | 2;
  adsActive: boolean;
  spreadPx: number;
  canPlant: boolean;
  canDefuse: boolean;
  canBuy: boolean;
  pointerLocked: boolean;
  matchKills: number;
  matchDeaths: number;
  matchHeadshots: number;
  inLocalBombSite: 'A' | 'B' | null;
  spectating: {
    id: string;
    name: string;
    hp: number;
    armor: number;
    weaponName: string;
    team: Team;
    aliveCount: number;
  } | null;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onKillStat: (headshot: boolean, weaponId: WeaponId) => void;
  onMatchEnd: (won: boolean, kills: number, headshots: number) => void;
  onOpenBuyMenu?: () => void;
}

interface TracerItem {
  mesh: THREE.Line;
  life: number;
  maxLife: number;
}

interface ParticleItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ShellCasingItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

interface SmokeMeshItem {
  id: string;
  group: THREE.Group;
}

interface LocalBotBrain {
  targetWpId: string | null;
  retargetTimer: number;
  shootCooldown: number;
  strafeDir: number;
  strafeTimer: number;
  lastEnemyId: string | null;
  acquireTimer: number;
}

const EYE_HEIGHT_STAND = 1.62;
const EYE_HEIGHT_CROUCH = 1.15;
const GRAVITY = 21;
const JUMP_SPEED = 7.4;
const PLAYER_RADIUS = 0.44;
const BOMB_EXPLODE_SEC = 40;
const ROUND_LIVE_SEC = 115;
const ROUND_BUY_SEC = 7;

export class StrikepointEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private settings: GameSettings;
  private profile: PlayerProfile;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private worldTextures: WorldTextures;
  private decor: AnimatedDecorHandles | null = null;
  private muzzleLight: THREE.PointLight | null = null;
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private animTime = 0;
  private hudEmitAccum = 0;
  private titleTourTime = 0;

  // Game state
  private screen: GameScreen = 'title';
  private isOnline = false;
  private mode: GameMode = 'competitive';
  private roomName = 'Песчаный бастион';
  private round = 1;
  private maxRounds = 9;
  private roundsToWin = 5;
  private phase: RoundPhase = 'buy';
  private phaseTimer = ROUND_BUY_SEC;
  private scoreCT = 0;
  private scoreT = 0;
  private lossStreakCT = 0;
  private lossStreakT = 0;
  private bombPlantedThisRound = false;
  private winTeam?: Team;
  private winReason?: string;

  private actors = new Map<string, ActorState>();
  private botBrains = new Map<string, LocalBotBrain>();
  private actorMeshes = new Map<string, CharacterModelHandle>();
  private actorAnims = new Map<string, ActorAnimState>();
  private deathImpulses = new Map<string, { ix: number; iz: number; headshot: boolean }>();
  private localPlayerId = 'local_player';

  private bomb: BombState = {
    status: 'carried',
    carrierId: null,
    x: 0,
    y: 0,
    z: 0,
    plantTimeLeft: BOMB_EXPLODE_SEC,
    defusingBy: null,
    defuseProgress: 0,
    plantingBy: null,
    plantProgress: 0,
    site: null,
  };
  private bombMesh: THREE.Group;
  private bombBeaconMat: THREE.MeshBasicMaterial;
  private bombBeepTimer = 0;

  private grenades: GrenadeEntity[] = [];
  private grenadeMeshes = new Map<string, THREE.Mesh>();
  private smokeMeshes = new Map<string, SmokeMeshItem>();

  // Viewmodel & camera kinematics
  private viewModelContainer = new THREE.Group();
  private viewModel: ViewModelHandle | null = null;
  private currentViewWeapon: WeaponId | null = null;
  private currentViewSkinId: string | undefined;
  private muzzleFlashTimer = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private recoilBloom = 0;
  private shotIndex = 0;
  private lastShotTime = 0;
  private reloadTimer = 0;
  private reloadDuration = 1;
  private equipTimer = 0;
  private boltKick = 0;
  private boltCycleTimer = 0;
  private inspectTimer = 0;
  private walkBobPhase = 0;
  private footstepAccum = 0;
  private cameraShake = 0;
  private hitstopTimer = 0;
  private scopeLevel: 0 | 1 | 2 = 0;
  private adsActive = false;
  private adsBlend = 0;
  private baseFov = 74;
  private swayX = 0;
  private swayY = 0;
  private lastCamYaw = 0;
  private lastCamPitch = 0;

  // KA-BAR knife multi-phase combat animation state
  private knifeSwingTimer = 0;
  private knifeSwingDuration = 0.42;
  private knifeSwingKind: 0 | 1 | 2 = 0; // 0 = forehand slash, 1 = backhand slash, 2 = heavy stab
  private knifeComboNext: 0 | 1 = 0;
  private knifeLastHeavyTime = 0;
  private knifeCamRoll = 0;
  private knifeCamPitch = 0;

  // Spectator state (live first-person teammate view when dead)
  private spectateTargetId: string | null = null;
  private spectateBobPhase = 0;

  // Juice & feedback
  private killFeed: KillFeedEntry[] = [];
  private announcement: { text: string; tone: 'neutral' | 'ct' | 't' | 'gold'; timer: number } | null = null;
  private hitmarker: { headshot: boolean; kill: boolean; id: number; timer: number } | null = null;
  private damageFlash = 0;
  private flashBlind = 0;
  private hitmarkerSeq = 0;

  // Pooled FX
  private tracers: TracerItem[] = [];
  private particles: ParticleItem[] = [];
  private shells: ShellCasingItem[] = [];
  private decals: THREE.Mesh[] = [];
  private decalIdx = 0;

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private semiAutoPending = false;
  private pointerLocked = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFiring = false;
  private touchPlanting = false;
  private touchDefusing = false;
  private inputBlocked = false; // true when buy menu / inventory / modal open

  // Online sync hooks
  private onlineSendState?: (actor: ActorState) => void;
  private onlineSendShot?: (weaponId: WeaponId, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => void;
  private onlineSendBuy?: (itemId: BuyItemId) => void;
  private onlineSendGrenade?: (type: GrenadeType, ox: number, oy: number, oz: number, vx: number, vy: number, vz: number) => void;
  private onlineSendPlant?: (active: boolean) => void;
  private onlineSendDefuse?: (active: boolean) => void;
  private onlineSyncAccum = 0;

  // Reusable scratch vectors (zero GC in loop)
  private _vec = new THREE.Vector3();
  private _dir = new THREE.Vector3();

  private resizeObserver: ResizeObserver;
  private nextLocalBotId = 1;

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    profile: PlayerProfile,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = settings;
    this.profile = profile;
    this.callbacks = callbacks;

    // Software WebGL guard (mandatory per threejs skill)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd7c19e);
    this.scene.fog = new THREE.FogExp2(0xd7c19e, 0.0068);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, w / h, 0.05, 220);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Attach viewmodel container to camera
    this.viewModelContainer.position.set(0.24, -0.22, -0.34);
    this.camera.add(this.viewModelContainer);

    // Studio environment map on every device for crisp metal & smoked glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.72;
    pmrem.dispose();

    // Lighting rig: realistic golden-hour desert sunlight + cool sky/sand bounce + subtle rim
    const hemi = new THREE.HemisphereLight(0x8ec5f7, 0xc79862, 0.82);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe7c2, 2.45);
    sun.position.set(34, 46, 22);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 6;
      sun.shadow.camera.far = 135;
      const d = 38;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.035;
    }
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x9bc4f0, 0.46);
    rim.position.set(-34, 22, -28);
    this.scene.add(rim);

    // Subtle warm bounced sunlight from canyon floor into shaded corridors
    const bounce = new THREE.DirectionalLight(0xd9a870, 0.34);
    bounce.position.set(-14, 6, 30);
    this.scene.add(bounce);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.worldTextures = createWorldTextures(maxAniso);
    setWeaponWoodTexture(this.worldTextures.woodPlank, this.worldTextures.metalBump);

    // Dynamic muzzle flash point light attached to viewmodel camera space
    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 8, 2);
    this.muzzleLight.position.set(0.24, -0.08, -0.95);
    this.camera.add(this.muzzleLight);

    this.buildSkyAndPerimeter();
    this.buildMapGeometry();
    this.decor = buildMapDecor(this.scene, this.worldTextures, this.isSoftwareGl);
    this.initPools();

    // Bomb prop
    this.bombMesh = new THREE.Group();
    const bombBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.14, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x2c333a, roughness: 0.55, metalness: 0.4 })
    );
    bombBox.position.y = 0.07;
    this.bombMesh.add(bombBox);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.04, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x8b949e, roughness: 0.4, metalness: 0.5 })
    );
    pad.position.set(0.08, 0.14, 0);
    this.bombMesh.add(pad);
    this.bombBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), this.bombBeaconMat);
    led.position.set(-0.1, 0.16, 0);
    this.bombMesh.add(led);
    this.bombMesh.visible = false;
    this.scene.add(this.bombMesh);

    this.initLocalMatch('competitive', 'CT');
    this.ensureViewModel();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();

    this.lastTime = performance.now();
    this.emitHud();
    this.startLoop();
  }

  private buildSkyAndPerimeter() {
    // Procedural gradient sky dome
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 64;
    skyCanvas.height = 256;
    const sCtx = skyCanvas.getContext('2d')!;
    const grad = sCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2a5c94');
    grad.addColorStop(0.32, '#5a93c7');
    grad.addColorStop(0.58, '#b5cfe0');
    grad.addColorStop(0.76, '#e3caa6');
    grad.addColorStop(1, '#cfa97a');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 64, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(180, 18, 12),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    this.scene.add(sky);

    // Distant desert dune ring (prevents floating map void!)
    const duneMat = new THREE.MeshStandardMaterial({
      color: 0xc9a574,
      roughness: 0.96,
      metalness: 0.0,
    });
    const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), duneMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.15;
    this.scene.add(outerGround);

    // Playable floor slab
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.worldTextures.sandFloor,
      bumpMap: this.worldTextures.sandBump,
      bumpScale: 0.04,
      roughness: 0.9,
      metalness: 0.02,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Ambient sunlit dust motes
    const moteCount = 90;
    const pos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 62;
      pos[i * 3 + 1] = 0.8 + Math.random() * 8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 62;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({ color: 0xf7e7c6, size: 0.14, transparent: true, opacity: 0.45 })
    );
    this.scene.add(motes);
  }

  private buildMapGeometry() {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.worldTextures.sandWall,
      bumpMap: this.worldTextures.wallBump,
      bumpScale: 0.085,
      roughness: 0.9,
      metalness: 0.02,
    });
    const archMat = new THREE.MeshStandardMaterial({
      color: 0xe3c79d,
      map: this.worldTextures.sandWall,
      bumpMap: this.worldTextures.wallBump,
      bumpScale: 0.075,
      roughness: 0.85,
      metalness: 0.03,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.worldTextures.crate,
      bumpMap: this.worldTextures.crateBump,
      bumpScale: 0.075,
      roughness: 0.78,
      metalness: 0.12,
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.worldTextures.steelDoor,
      bumpMap: this.worldTextures.doorBump,
      bumpScale: 0.075,
      roughness: 0.36,
      metalness: 0.8,
    });
    const platMat = new THREE.MeshStandardMaterial({
      color: 0xcfb690,
      map: this.worldTextures.sandFloor,
      bumpMap: this.worldTextures.sandBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.02,
    });
    const barrierMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.worldTextures.concrete,
      bumpMap: this.worldTextures.sandBump,
      bumpScale: 0.065,
      roughness: 0.9,
      metalness: 0.05,
    });

    for (const box of MAP_BOXES) {
      let mat = wallMat;
      if (box.kind === 'crate') mat = crateMat;
      else if (box.kind === 'door') mat = doorMat;
      else if (box.kind === 'arch' || box.kind === 'pillar') mat = archMat;
      else if (box.kind === 'platform') mat = platMat;
      else if (box.kind === 'barrier') mat = barrierMat;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), mat);
      mesh.position.set(box.x, box.y, box.z);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Add architectural trim cornice on walls/towers for richer silhouette!
      if (box.kind === 'wall' || box.kind === 'pillar') {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(box.w + 0.24, 0.24, box.d + 0.24),
          barrierMat
        );
        cap.position.set(box.x, box.y + box.h / 2 + 0.08, box.z);
        cap.castShadow = !this.isSoftwareGl;
        cap.receiveShadow = true;
        this.scene.add(cap);
      }
    }

    // Painted A / B bomb site decals
    const decalMatA = new THREE.MeshBasicMaterial({
      map: this.worldTextures.siteA,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const decalA = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), decalMatA);
    decalA.rotation.x = -Math.PI / 2;
    decalA.position.set(22.5, 0.72, -8.0);
    this.scene.add(decalA);

    const decalMatB = new THREE.MeshBasicMaterial({
      map: this.worldTextures.siteB,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const decalB = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), decalMatB);
    decalB.rotation.x = -Math.PI / 2;
    decalB.position.set(-22.5, 0.72, -8.5);
    this.scene.add(decalB);

    // Tall sandstone minarets outside perimeter for dramatic spawn landmark vistas
    const spireMat = new THREE.MeshStandardMaterial({ color: 0xc8a472, roughness: 0.9, metalness: 0.02 });
    const spirePositions: Array<[number, number, number]> = [
      [-46, 0, -48],
      [48, 0, -46],
      [-52, 0, 42],
      [46, 0, 50],
    ];
    for (const [sx, sy, sz] of spirePositions) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.3, 18, 8), spireMat);
      base.position.y = 9;
      g.add(base);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(2.4, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xd49b4a, roughness: 0.45, metalness: 0.35 })
      );
      dome.position.y = 18;
      g.add(dome);
      g.position.set(sx, sy, sz);
      this.scene.add(g);
    }
  }

  private initPools() {
    // Tracer pool
    for (let i = 0; i < 24; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: 0xffdf85,
        transparent: true,
        opacity: 0,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.scene.add(line);
      this.tracers.push({ mesh: line, life: 0, maxLife: 0.1 });
    }

    // Impact particle pool
    const pGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    for (let i = 0; i < 64; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: 0xf4d58d });
      const mesh = new THREE.Mesh(pGeo, pMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.3 });
    }

    // Brass shell casing pool
    const sGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.048, 6);
    const sMat = new THREE.MeshStandardMaterial({ color: 0xe3b152, roughness: 0.25, metalness: 0.92 });
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(sGeo, sMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shells.push({ mesh, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0 });
    }

    // Bullet decal pool
    const dGeo = new THREE.CircleGeometry(0.075, 8);
    const dMat = new THREE.MeshBasicMaterial({
      color: 0x1a1816,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(dGeo, dMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.decals.push(mesh);
    }
  }

  private spawnTracer(ox: number, oy: number, oz: number, tx: number, ty: number, tz: number) {
    const slot = this.tracers.find((t) => t.life <= 0) ?? this.tracers[0];
    const pos = slot.mesh.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, ox, oy, oz);
    pos.setXYZ(1, tx, ty, tz);
    pos.needsUpdate = true;
    slot.life = 0.08;
    slot.maxLife = 0.08;
    (slot.mesh.material as THREE.LineBasicMaterial).opacity = 0.85;
    slot.mesh.visible = true;
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count = 8, speed = 5) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      p.life = 0.25 + Math.random() * 0.2;
      p.maxLife = p.life;
      p.mesh.position.set(x, y, z);
      p.vx = (Math.random() - 0.5) * speed;
      p.vy = 1.2 + Math.random() * speed * 0.65;
      p.vz = (Math.random() - 0.5) * speed;
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnDecal(x: number, y: number, z: number, ox: number, oy: number, oz: number) {
    const d = this.decals[this.decalIdx++ % this.decals.length];
    d.position.set(x, y, z);
    d.lookAt(ox, oy, oz);
    d.visible = true;
  }

  private spawnShellCasing() {
    if (!this.viewModel) return;
    const slot = this.shells.find((s) => s.life <= 0) ?? this.shells[0];
    this.viewModel.shellEjectPoint.getWorldPosition(this._vec);
    slot.mesh.position.copy(this._vec);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const speed = 2.6 + Math.random() * 1.1;
    slot.vx = right.x * speed + up.x * 1.9 - fwd.x * 0.6;
    slot.vy = right.y * speed + up.y * 1.9 - fwd.y * 0.6;
    slot.vz = right.z * speed + up.z * 1.9 - fwd.z * 0.6;
    slot.rx = (Math.random() - 0.5) * 18;
    slot.ry = (Math.random() - 0.5) * 18;
    slot.life = 1.15;
    slot.mesh.visible = true;
  }

  // --- Match initialization ---
  public initLocalMatch(mode: GameMode, playerTeam: Team) {
    this.isOnline = false;
    this.mode = mode;
    this.roomName = mode === 'deathmatch' ? 'Разминка 5×5 (Локально)' : 'Песчаный бастион (5×5)';
    this.round = 1;
    this.roundsToWin = mode === 'deathmatch' ? 99 : 5;
    this.maxRounds = 9;
    this.scoreCT = 0;
    this.scoreT = 0;
    this.lossStreakCT = 0;
    this.lossStreakT = 0;
    this.killFeed = [];
    this.clearActorMeshes();
    this.actors.clear();
    this.botBrains.clear();
    this.grenades = [];
    this.clearGrenadeMeshes();

    this.localPlayerId = 'local_player';
    const pistol = getDefaultPistol(playerTeam);
    const player: ActorState = {
      id: this.localPlayerId,
      name: this.settings.nickname || 'Игрок',
      team: playerTeam,
      isBot: false,
      alive: true,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      crouching: false,
      hp: 100,
      maxHp: 100,
      armor: mode === 'deathmatch' ? 100 : 100,
      hasHelmet: true,
      hasDefuseKit: playerTeam === 'CT',
      hasBomb: false,
      money: mode === 'deathmatch' ? 16000 : 2800,
      activeWeapon: mode === 'deathmatch' ? (playerTeam === 'CT' ? 'm4a4' : 'ak47') : pistol,
      primaryWeapon: mode === 'deathmatch' ? (playerTeam === 'CT' ? 'm4a4' : 'ak47') : null,
      secondaryWeapon: pistol,
      grenades: { he: 1, flash: 1, smoke: 1 },
      ammo: WEAPONS[pistol].magSize,
      reserveAmmo: WEAPONS[pistol].reserveAmmo,
      reloading: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      mvps: 0,
      ping: 0,
      flashedTimer: 0,
      lastShotAt: 0,
      hurtFlash: 0,
    };
    this.actors.set(player.id, player);

    // Fill 4 teammates + 5 enemies with bots
    for (let i = 0; i < 4; i++) {
      this.spawnLocalBot(playerTeam, i);
    }
    const enemyTeam: Team = playerTeam === 'CT' ? 'T' : 'CT';
    for (let i = 0; i < 5; i++) {
      this.spawnLocalBot(enemyTeam, i);
    }

    this.resetLocalRound(true);
    this.ensureViewModel();
  }

  private spawnLocalBot(team: Team, idx: number) {
    const names = team === 'CT' ? BOT_NAMES_CT : BOT_NAMES_T;
    const id = `lbot_${this.nextLocalBotId++}`;
    const sp = SPAWN_POINTS[team][idx % SPAWN_POINTS[team].length];
    const pistol = getDefaultPistol(team);
    const actor: ActorState = {
      id,
      name: `[Бот] ${names[idx % names.length]}`,
      team,
      isBot: true,
      alive: true,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: sp.yaw,
      pitch: 0,
      crouching: false,
      hp: 100,
      maxHp: 100,
      armor: 100,
      hasHelmet: true,
      hasDefuseKit: team === 'CT',
      hasBomb: false,
      money: 2800,
      activeWeapon: pistol,
      primaryWeapon: null,
      secondaryWeapon: pistol,
      grenades: { he: 0, flash: 0, smoke: 0 },
      ammo: WEAPONS[pistol].magSize,
      reserveAmmo: WEAPONS[pistol].reserveAmmo,
      reloading: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      mvps: 0,
      ping: 0,
      flashedTimer: 0,
      lastShotAt: 0,
      hurtFlash: 0,
    };
    this.actors.set(id, actor);
    this.botBrains.set(id, {
      targetWpId: null,
      retargetTimer: Math.random() * 0.5,
      shootCooldown: 0.65 + Math.random() * 0.5,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.0,
      lastEnemyId: null,
      acquireTimer: 0.55,
    });
  }

  private resetLocalRound(initial: boolean) {
    this.phase = this.mode === 'deathmatch' ? 'live' : 'live'; // immediate fun on start!
    this.phaseTimer = this.mode === 'deathmatch' ? 300 : ROUND_LIVE_SEC;
    this.bombPlantedThisRound = false;
    this.winTeam = undefined;
    this.winReason = undefined;
    this.scopeLevel = 0;
    this.adsActive = false;
    this.adsBlend = 0;
    this.knifeSwingTimer = 0;
    this.spectateTargetId = null;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilBloom = 0;
    this.shotIndex = 0;
    this.reloadTimer = 0;
    this.flashBlind = 0;
    this.damageFlash = 0;
    this.grenades = [];
    this.clearGrenadeMeshes();

    let ctIdx = 0;
    let tIdx = 0;
    const tActors: ActorState[] = [];

    for (const a of this.actors.values()) {
      a.alive = true;
      a.hp = 100;
      a.crouching = false;
      a.reloading = false;
      a.flashedTimer = 0;
      a.hurtFlash = 0;
      a.hasBomb = false;
      const sp =
        a.team === 'CT'
          ? SPAWN_POINTS.CT[ctIdx++ % SPAWN_POINTS.CT.length]
          : SPAWN_POINTS.T[tIdx++ % SPAWN_POINTS.T.length];
      a.x = sp.x;
      a.y = sp.y;
      a.z = sp.z;
      a.vx = 0;
      a.vy = 0;
      a.vz = 0;
      a.yaw = sp.yaw;
      a.pitch = 0;

      if (initial) {
        a.money = this.mode === 'deathmatch' ? 16000 : 3200; // let players buy rifles or test weapons right away!
        if (a.isBot) {
          a.primaryWeapon = a.team === 'CT' ? 'm4a4' : 'ak47';
        }
      } else if (a.isBot && !a.primaryWeapon && a.money >= 2050) {
        a.primaryWeapon = a.team === 'CT' ? 'famas' : 'ak47';
        a.money -= a.team === 'CT' ? 2050 : 2700;
      }

      if (a.id === this.localPlayerId && initial) {
        // Give player starter rifle for immediate satisfying feel, plus money to upgrade to AWP/Deagle
        a.primaryWeapon = a.team === 'CT' ? 'm4a4' : 'ak47';
        a.activeWeapon = a.primaryWeapon;
      } else {
        a.activeWeapon = a.primaryWeapon ?? a.secondaryWeapon;
      }

      const w = WEAPONS[a.activeWeapon];
      a.ammo = w.magSize;
      a.reserveAmmo = w.reserveAmmo;
      if (a.team === 'T') tActors.push(a);
    }

    this.bomb = {
      status: 'carried',
      carrierId: null,
      x: 0,
      y: 0,
      z: 0,
      plantTimeLeft: BOMB_EXPLODE_SEC,
      defusingBy: null,
      defuseProgress: 0,
      plantingBy: null,
      plantProgress: 0,
      site: null,
    };

    if (this.mode === 'competitive' && tActors.length > 0) {
      const carrier = tActors.find((t) => t.id === this.localPlayerId) ?? tActors[0];
      carrier.hasBomb = true;
      this.bomb.carrierId = carrier.id;
    }

    this.ensureViewModel();
  }

  private clearActorMeshes() {
    for (const h of this.actorMeshes.values()) {
      this.scene.remove(h.root);
    }
    this.actorMeshes.clear();
    this.actorAnims.clear();
    this.deathImpulses.clear();
  }

  private clearGrenadeMeshes() {
    for (const m of this.grenadeMeshes.values()) this.scene.remove(m);
    this.grenadeMeshes.clear();
    for (const s of this.smokeMeshes.values()) this.scene.remove(s.group);
    this.smokeMeshes.clear();
  }

  // --- Public controls from React UI ---
  public startPlaying(fromUserGesture = true) {
    if (fromUserGesture) audio.unlock();
    this.screen = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.mouseDown = false;
    this.inputBlocked = false;
    this.emitHud();
  }

  private resetTouchInputs() {
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchFiring = false;
    this.touchPlanting = false;
    this.touchDefusing = false;
  }

  public setScreen(screen: GameScreen) {
    this.screen = screen;
    document.body.dataset.state = screen;
    if (screen !== 'playing') {
      this.keys.clear();
      this.mouseDown = false;
      this.resetTouchInputs();
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public setInputBlocked(blocked: boolean) {
    this.inputBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.mouseDown = false;
      this.resetTouchInputs();
      document.exitPointerLock?.();
    }
  }

  public requestPointerLock() {
    if (this.screen !== 'playing' || this.inputBlocked) return;
    if (window.matchMedia('(pointer: fine)').matches) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public updateSettings(settings: GameSettings) {
    this.settings = settings;
    audio.setVolume(settings.volume, settings.muted);
    const p = this.getLocalPlayer();
    if (p && !this.isOnline) p.name = settings.nickname || 'Игрок';
  }

  public updateProfile(profile: PlayerProfile) {
    this.profile = profile;
    const p = this.getLocalPlayer();
    if (p) {
      p.operatorSkinId = this.getEquippedOperatorSkinId();
    }
    this.currentViewWeapon = null; // force sleeve tint refresh if operator skin changed
    this.ensureViewModel();
  }

  private getEquippedOperatorSkinId(): string | undefined {
    const uid = this.profile.equippedOperatorSkin;
    if (!uid) return undefined;
    const item = this.profile.inventory.find((i) => i.uid === uid && i.kind === 'operator');
    return item?.operatorSkinId ?? item?.skinId;
  }

  public attachOnlineHandlers(handlers: {
    sendState: (actor: ActorState) => void;
    sendShot: (weaponId: WeaponId, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => void;
    sendBuy: (itemId: BuyItemId) => void;
    sendGrenade: (type: GrenadeType, ox: number, oy: number, oz: number, vx: number, vy: number, vz: number) => void;
    sendPlant: (active: boolean) => void;
    sendDefuse: (active: boolean) => void;
  }) {
    this.onlineSendState = handlers.sendState;
    this.onlineSendShot = handlers.sendShot;
    this.onlineSendBuy = handlers.sendBuy;
    this.onlineSendGrenade = handlers.sendGrenade;
    this.onlineSendPlant = handlers.sendPlant;
    this.onlineSendDefuse = handlers.sendDefuse;
  }

  public enterOnlineMatch(playerId: string, snapshot: MatchSnapshot) {
    this.isOnline = true;
    this.localPlayerId = playerId;
    this.clearActorMeshes();
    this.actors.clear();
    this.killFeed = [];
    this.applyServerSnapshot(snapshot);
    this.ensureViewModel();
    this.startPlaying();
  }

  public applyServerSnapshot(snap: MatchSnapshot) {
    this.roomName = snap.roomName;
    this.mode = snap.mode;
    this.round = snap.round;
    this.maxRounds = snap.maxRounds;
    this.roundsToWin = snap.roundsToWin;
    this.phase = snap.phase;
    this.phaseTimer = snap.phaseTimer;
    this.scoreCT = snap.scoreCT;
    this.scoreT = snap.scoreT;
    this.winTeam = snap.winTeam;
    this.winReason = snap.winReason;
    this.bomb = { ...snap.bomb };
    this.grenades = snap.grenades.map((g) => ({ ...g }));

    const nextIds = new Set<string>();
    for (const remote of snap.actors) {
      nextIds.add(remote.id);
      if (remote.id === this.localPlayerId && this.actors.has(remote.id)) {
        // Reconcile authoritative stats while keeping smooth local movement prediction
        const local = this.actors.get(remote.id)!;
        local.hp = remote.hp;
        local.armor = remote.armor;
        local.hasHelmet = remote.hasHelmet;
        local.hasDefuseKit = remote.hasDefuseKit;
        local.hasBomb = remote.hasBomb;
        local.money = remote.money;
        local.kills = remote.kills;
        local.deaths = remote.deaths;
        local.headshots = remote.headshots;
        local.grenades = { ...remote.grenades };
        local.hurtFlash = remote.hurtFlash;
        if (remote.alive !== local.alive) {
          if (remote.alive && !local.alive) {
            local.x = remote.x;
            local.y = remote.y;
            local.z = remote.z;
          }
          local.alive = remote.alive;
        }
        if (snap.phase === 'buy') {
          local.x = remote.x;
          local.y = remote.y;
          local.z = remote.z;
          local.primaryWeapon = remote.primaryWeapon;
          local.secondaryWeapon = remote.secondaryWeapon;
          local.activeWeapon = remote.activeWeapon;
          local.ammo = remote.ammo;
          local.reserveAmmo = remote.reserveAmmo;
        }
        if (remote.hurtFlash > 0.15) {
          this.damageFlash = 0.55;
        }
      } else {
        this.actors.set(remote.id, { ...remote });
      }
    }

    // Remove departed actors
    for (const id of Array.from(this.actors.keys())) {
      if (!nextIds.has(id)) {
        this.actors.delete(id);
        const mesh = this.actorMeshes.get(id);
        if (mesh) {
          this.scene.remove(mesh.root);
          this.actorMeshes.delete(id);
        }
      }
    }

    this.ensureViewModel();
  }

  public handleServerShot(ev: ShotEvent) {
    this.spawnTracer(ev.ox, ev.oy, ev.oz, ev.tx, ev.ty, ev.tz);
    const local = this.getLocalPlayer();
    if (local && ev.shooterId !== local.id) {
      const dist = Math.hypot(ev.ox - local.x, ev.oz - local.z);
      audio.playShot(ev.weaponId, Math.max(0, 1 - dist / 55));
    }
    if (ev.hitPlayerId) {
      if (ev.kill) {
        this.deathImpulses.set(ev.hitPlayerId, {
          ix: ev.tx - ev.ox,
          iz: ev.tz - ev.oz,
          headshot: Boolean(ev.headshot),
        });
      }
      this.spawnBurst(ev.tx, ev.ty, ev.tz, ev.headshot ? 0xfbbf24 : 0xdc2626, ev.headshot ? 12 : 7, 5.5);
      if (local && ev.shooterId === local.id) {
        this.hitmarker = {
          headshot: Boolean(ev.headshot),
          kill: Boolean(ev.kill),
          id: ++this.hitmarkerSeq,
          timer: 0.22,
        };
        audio.playHitmarker(Boolean(ev.headshot), Boolean(ev.kill));
        if (ev.kill) {
          this.hitstopTimer = 0.04;
          this.callbacks.onKillStat(Boolean(ev.headshot), ev.weaponId);
        }
      }
    } else if (ev.isSurface) {
      this.spawnBurst(ev.tx, ev.ty, ev.tz, 0xd8be91, 5, 3.8);
      this.spawnDecal(ev.tx, ev.ty, ev.tz, ev.ox, ev.oy, ev.oz);
    }
  }

  public handleServerKill(entry: KillFeedEntry) {
    this.killFeed = [entry, ...this.killFeed].slice(0, 5);
    this.emitHud();
  }

  public handleServerAnnouncement(text: string, tone: 'neutral' | 'ct' | 't' | 'gold' = 'neutral') {
    this.announcement = { text, tone, timer: 3.4 };
    this.emitHud();
  }

  public handleServerGrenadeExplode(id: string, type: GrenadeType, x: number, y: number, z: number) {
    if (type === 'he') {
      audio.playExplosion();
      this.spawnBurst(x, y + 0.4, z, 0xff7b00, 22, 11);
      this.cameraShake = Math.min(1, this.cameraShake + 0.45);
    } else if (type === 'flash') {
      audio.playFlash();
      const local = this.getLocalPlayer();
      if (local && Math.hypot(local.x - x, local.z - z) < 22) {
        this.flashBlind = 1.0;
      }
    } else if (type === 'smoke') {
      this.ensureSmokeMesh(id, x, y, z);
    }
  }

  public switchWeapon(weaponId: WeaponId) {
    const p = this.getLocalPlayer();
    if (!p || !p.alive) return;
    if (weaponId !== 'knife' && weaponId !== p.primaryWeapon && weaponId !== p.secondaryWeapon) return;
    p.activeWeapon = weaponId;
    p.reloading = false;
    this.reloadTimer = 0;
    this.equipTimer = 0.34;
    this.boltCycleTimer = 0;
    this.inspectTimer = 0;
    this.scopeLevel = 0;
    this.adsActive = false;
    this.knifeSwingTimer = 0;
    this.shotIndex = 0;
    const def = WEAPONS[weaponId];
    if (p.ammo <= 0 && weaponId !== 'knife') {
      p.ammo = def.magSize;
    }
    this.ensureViewModel();
    this.emitHud();
  }

  public switchSlot(slot: 1 | 2 | 3) {
    const p = this.getLocalPlayer();
    if (!p) return;
    if (slot === 1 && p.primaryWeapon) this.switchWeapon(p.primaryWeapon);
    else if (slot === 2) this.switchWeapon(p.secondaryWeapon);
    else if (slot === 3) this.switchWeapon('knife');
  }

  public triggerReload() {
    const p = this.getLocalPlayer();
    if (!p || !p.alive || p.activeWeapon === 'knife') return;
    const def = WEAPONS[p.activeWeapon];
    if (p.ammo >= def.magSize || p.reserveAmmo <= 0 || this.reloadTimer > 0) return;
    this.reloadTimer = def.reloadTime;
    this.reloadDuration = def.reloadTime;
    p.reloading = true;
    this.inspectTimer = 0;
    this.scopeLevel = 0;
    this.adsActive = false;
    audio.playReload();
    this.emitHud();
  }

  public triggerBuy(itemId: BuyItemId): { ok: boolean; reason?: string } {
    const p = this.getLocalPlayer();
    if (!p) return { ok: false, reason: 'Нет игрока' };

    if (this.isOnline && this.onlineSendBuy) {
      this.onlineSendBuy(itemId);
      audio.playBuy();
      return { ok: true };
    }

    // Local purchase
    if (itemId === 'kevlar' || itemId === 'helmet' || itemId === 'defusekit') {
      const eq = EQUIPMENT[itemId];
      if (eq.teamLock && eq.teamLock !== p.team) return { ok: false, reason: 'Другая команда' };
      if (p.money < eq.price) return { ok: false, reason: 'Недостаточно $' };
      if (itemId === 'kevlar') {
        if (p.armor >= 100) return { ok: false, reason: 'Уже есть' };
        p.money -= eq.price;
        p.armor = 100;
      } else if (itemId === 'helmet') {
        if (p.armor >= 100 && p.hasHelmet) return { ok: false, reason: 'Уже есть' };
        p.money -= p.armor >= 100 ? 350 : eq.price;
        p.armor = 100;
        p.hasHelmet = true;
      } else {
        if (p.hasDefuseKit) return { ok: false, reason: 'Уже есть' };
        p.money -= eq.price;
        p.hasDefuseKit = true;
      }
      audio.playBuy();
      this.emitHud();
      return { ok: true };
    }

    if (itemId === 'he' || itemId === 'flash' || itemId === 'smoke') {
      const g = GRENADES[itemId];
      if (p.money < g.price) return { ok: false, reason: 'Недостаточно $' };
      if (p.grenades[itemId] >= 1) return { ok: false, reason: 'Максимум 1 шт.' };
      p.money -= g.price;
      p.grenades[itemId]++;
      audio.playBuy();
      this.emitHud();
      return { ok: true };
    }

    const wDef = WEAPONS[itemId as WeaponId];
    if (!wDef) return { ok: false, reason: 'Ошибка' };
    if (!canTeamBuy(wDef.id, p.team)) return { ok: false, reason: 'Другая команда' };
    if (p.money < wDef.price) return { ok: false, reason: 'Недостаточно $' };

    p.money -= wDef.price;
    if (wDef.slot === 1) p.primaryWeapon = wDef.id;
    else if (wDef.slot === 2) p.secondaryWeapon = wDef.id;
    p.activeWeapon = wDef.id;
    p.ammo = wDef.magSize;
    p.reserveAmmo = wDef.reserveAmmo;
    p.reloading = false;
    this.reloadTimer = 0;
    this.scopeLevel = 0;
    this.adsActive = false;
    this.ensureViewModel();
    audio.playBuy();
    this.emitHud();
    return { ok: true };
  }

  public throwGrenade(type: GrenadeType) {
    const p = this.getLocalPlayer();
    if (!p || !p.alive || p.grenades[type] <= 0) return;
    p.grenades[type]--;

    this.camera.getWorldDirection(this._dir);
    const ox = p.x + this._dir.x * 0.6;
    const oy = p.y + (p.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND) - 0.1;
    const oz = p.z + this._dir.z * 0.6;
    const vx = this._dir.x * 16.5;
    const vy = this._dir.y * 14 + 4.2;
    const vz = this._dir.z * 16.5;

    if (this.isOnline && this.onlineSendGrenade) {
      this.onlineSendGrenade(type, ox, oy, oz, vx, vy, vz);
    } else {
      this.grenades.push({
        id: `lg_${Date.now()}_${Math.random()}`,
        type,
        ownerId: p.id,
        ownerTeam: p.team,
        x: ox,
        y: oy,
        z: oz,
        vx,
        vy,
        vz,
        fuse: type === 'flash' ? 1.35 : 1.7,
        detonated: false,
        smokeLeft: 0,
      });
    }
    this.emitHud();
  }

  public toggleScope() {
    const p = this.getLocalPlayer();
    if (!p) return;
    if (!p.alive) {
      this.cycleSpectate(1);
      return;
    }
    const def = WEAPONS[p.activeWeapon];
    if (p.activeWeapon === 'knife') {
      this.triggerHeavyKnife();
      return;
    }
    if (def.hasScope) {
      this.adsActive = false;
      this.scopeLevel = ((this.scopeLevel + 1) % 3) as 0 | 1 | 2;
    } else {
      this.scopeLevel = 0;
      this.adsActive = !this.adsActive;
    }
    this.emitHud();
  }

  public triggerHeavyKnife() {
    const p = this.getLocalPlayer();
    if (!p || !p.alive || p.activeWeapon !== 'knife') return;
    const now = performance.now();
    if (now - this.knifeLastHeavyTime < 680) return;
    this.knifeLastHeavyTime = now;
    this.fireLocalShot(p, true);
  }

  public cycleSpectate(dir: 1 | -1) {
    const p = this.getLocalPlayer();
    if (!p || p.alive) return;
    const aliveMates = Array.from(this.actors.values()).filter(
      (a) => a.team === p.team && a.alive && a.id !== p.id
    );
    if (aliveMates.length === 0) {
      this.spectateTargetId = null;
      this.emitHud();
      return;
    }
    const curIdx = aliveMates.findIndex((a) => a.id === this.spectateTargetId);
    const nextIdx =
      curIdx === -1
        ? 0
        : (curIdx + dir + aliveMates.length) % aliveMates.length;
    this.spectateTargetId = aliveMates[nextIdx].id;
    this.emitHud();
  }

  private getSpectateTarget(): ActorState | null {
    const p = this.getLocalPlayer();
    if (!p || p.alive) {
      this.spectateTargetId = null;
      return null;
    }
    const aliveMates = Array.from(this.actors.values()).filter(
      (a) => a.team === p.team && a.alive && a.id !== p.id
    );
    if (aliveMates.length === 0) {
      this.spectateTargetId = null;
      return null;
    }
    let found = aliveMates.find((a) => a.id === this.spectateTargetId);
    if (!found) {
      found = aliveMates[0];
      this.spectateTargetId = found.id;
    }
    return found;
  }

  public triggerInspect() {
    this.inspectTimer = 2.1;
  }

  public switchTeamLocal(team: Team) {
    this.initLocalMatch(this.mode, team);
    this.emitHud();
  }

  // Mobile touch input API
  public setTouchMove(nx: number, ny: number) {
    this.touchMoveX = nx;
    this.touchMoveY = ny;
  }

  public addTouchLook(dx: number, dy: number) {
    const p = this.getLocalPlayer();
    if (!p || this.screen !== 'playing' || this.inputBlocked) return;
    const scale = (this.scopeLevel > 0 ? 0.0022 : this.adsActive ? 0.0034 : 0.0052) * this.settings.sensitivity;
    p.yaw -= dx * scale;
    p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - dy * scale));
  }

  public setTouchFiring(active: boolean) {
    if (active && !this.touchFiring) this.semiAutoPending = true;
    this.touchFiring = active;
  }

  public triggerTouchJump() {
    const p = this.getLocalPlayer();
    if (!p || !p.alive) return;
    const ground = getGroundHeightAt(p.x, p.z, p.y);
    if (p.y <= ground + 0.06) {
      p.vy = JUMP_SPEED;
    }
  }

  public toggleCrouch() {
    const p = this.getLocalPlayer();
    if (!p) return;
    p.crouching = !p.crouching;
  }

  public setTouchInteract(active: boolean) {
    this.touchPlanting = active;
    this.touchDefusing = active;
  }

  private getLocalPlayer(): ActorState | undefined {
    return this.actors.get(this.localPlayerId);
  }

  private getEquippedSkinForWeapon(weaponId: WeaponId): { skinId?: string; floatValue: number } {
    const uid = this.profile.equippedSkins[weaponId];
    if (!uid) return { skinId: undefined, floatValue: 0.08 };
    const item = this.profile.inventory.find((i) => i.uid === uid);
    if (!item) return { skinId: undefined, floatValue: 0.08 };
    return { skinId: item.skinId, floatValue: item.floatValue };
  }

  private ensureViewModel() {
    const p = this.getLocalPlayer();
    if (!p) return;
    const { skinId, floatValue } = this.getEquippedSkinForWeapon(p.activeWeapon);
    const opSkinId = this.getEquippedOperatorSkinId();
    if (this.currentViewWeapon !== p.activeWeapon || !this.viewModel) {
      if (this.viewModel) this.viewModelContainer.remove(this.viewModel.group);
      this.viewModel = buildViewModel(p.activeWeapon, p.team, skinId, floatValue, opSkinId);
      this.viewModelContainer.add(this.viewModel.group);
      this.currentViewWeapon = p.activeWeapon;
      this.currentViewSkinId = skinId;
    } else if (this.currentViewSkinId !== skinId) {
      this.viewModel.applySkin(skinId, floatValue);
      this.currentViewSkinId = skinId;
    }
  }

  // --- Events ---
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (this.screen === 'title' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.startPlaying();
      return;
    }

    if (code === 'KeyB' && this.screen === 'playing') {
      e.preventDefault();
      this.callbacks.onOpenBuyMenu?.();
      return;
    }

    if (this.inputBlocked) return;

    this.keys.add(code);
    if (this.screen === 'playing') {
      const local = this.getLocalPlayer();
      if (local && !local.alive) {
        if (code === 'KeyQ' || code === 'ArrowLeft' || code === 'KeyA') {
          this.cycleSpectate(-1);
          return;
        }
        if (code === 'KeyE' || code === 'ArrowRight' || code === 'KeyD') {
          this.cycleSpectate(1);
          return;
        }
      }
      if (code === 'Digit1') this.switchSlot(1);
      if (code === 'Digit2') this.switchSlot(2);
      if (code === 'Digit3') this.switchSlot(3);
      if (code === 'KeyR') this.triggerReload();
      if (code === 'KeyF') this.triggerInspect();
      if (code === 'Digit4' || code === 'KeyG') this.throwGrenade('he');
      if (code === 'Digit5') this.throwGrenade('flash');
      if (code === 'Digit6') this.throwGrenade('smoke');
      if (code === 'Space') {
        e.preventDefault();
        this.triggerTouchJump();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.pointerLocked || this.screen !== 'playing' || this.inputBlocked) return;
    const p = this.getLocalPlayer();
    if (!p || !p.alive) return;
    const sens = (this.scopeLevel > 0 ? 0.00095 : this.adsActive ? 0.0014 : 0.0021) * this.settings.sensitivity;
    p.yaw -= e.movementX * sens;
    p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - e.movementY * sens));
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing' || this.inputBlocked) return;
    if (e.target !== this.renderer.domElement) return;
    audio.unlock();
    const local = this.getLocalPlayer();
    if (local && !local.alive) {
      if (e.button === 0) this.cycleSpectate(1);
      else if (e.button === 2) this.cycleSpectate(-1);
      return;
    }
    if (e.button === 0) {
      if (!this.pointerLocked && window.matchMedia('(pointer: fine)').matches) {
        this.requestPointerLock();
      }
      this.mouseDown = true;
      this.semiAutoPending = true;
    } else if (e.button === 2) {
      this.toggleScope();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = false;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (e.target === this.renderer.domElement) e.preventDefault();
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onBlur = () => {
    this.keys.clear();
    this.mouseDown = false;
    this.resetTouchInputs();
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  // --- Loop ---
  private startLoop() {
    const tick = (now: number) => {
      if (this.disposed) return;
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt);
      this.render();

      if (this.isSoftwareGl) {
        this.afterDraw(() => tick(performance.now()));
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number) {
    this.animTime += dt;
    // Animate desert palms, banners, AC fans & drifting clouds
    this.decor?.update(this.animTime, dt);

    // Decay FX in real dt even during hitstop
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    if (this.flashBlind > 0) this.flashBlind = Math.max(0, this.flashBlind - dt * 0.42);
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 3.4);
    if (this.equipTimer > 0) this.equipTimer = Math.max(0, this.equipTimer - dt);
    if (this.boltKick > 0) this.boltKick = Math.max(0, this.boltKick - dt * 9.5);
    if (this.boltCycleTimer > 0) this.boltCycleTimer = Math.max(0, this.boltCycleTimer - dt);
    if (this.knifeSwingTimer > 0) this.knifeSwingTimer = Math.max(0, this.knifeSwingTimer - dt);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.viewModel) {
        const isKnife = this.currentViewWeapon === 'knife';
        this.viewModel.muzzleFlash.visible = this.muzzleFlashTimer > 0;
        for (const child of this.viewModel.muzzleFlash.children) {
          if (child.name === 'knifeSlashArc') {
            child.visible = isKnife && this.muzzleFlashTimer > 0;
          } else {
            child.visible = !isKnife && this.muzzleFlashTimer > 0;
          }
        }
      }
      if (this.muzzleLight) {
        this.muzzleLight.intensity =
          this.muzzleFlashTimer > 0 && this.currentViewWeapon !== 'knife' ? 5.5 : 0;
      }
    } else if (this.muzzleLight) {
      this.muzzleLight.intensity = 0;
    }
    if (this.announcement) {
      this.announcement.timer -= dt;
      if (this.announcement.timer <= 0) this.announcement = null;
    }
    if (this.hitmarker) {
      this.hitmarker.timer -= dt;
      if (this.hitmarker.timer <= 0) this.hitmarker = null;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.updateFXPools(dt);

    if (this.screen === 'title') {
      // Atmospheric live world camera tour across desert bastion!
      this.titleTourTime += dt;
      this.updateLocalBots(dt * 0.6); // keep bots subtly patrolling during title flyover
      const t = this.titleTourTime * 0.14;
      this.camera.position.set(Math.sin(t) * 20, 7.5 + Math.sin(t * 2) * 1.4, Math.cos(t) * 22);
      this.camera.lookAt(0, 1.5, -5);
      this.viewModelContainer.visible = false;
      this.syncActorMeshes(dt);
      return;
    }

    if (this.screen !== 'playing') {
      this.viewModelContainer.visible = false;
      return;
    }

    const p = this.getLocalPlayer();
    this.viewModelContainer.visible = Boolean(p && p.alive && this.scopeLevel === 0);

    if (p && p.alive && !this.inputBlocked) {
      this.updatePlayerMovement(p, dt);
      this.updatePlayerWeapons(p, dt);
      this.updatePlayerObjective(p, dt);
    }

    if (!this.isOnline) {
      this.updateLocalRoundState(dt);
      this.updateLocalBots(dt);
      this.updateLocalGrenades(dt);
    } else if (p) {
      this.onlineSyncAccum += dt;
      if (this.onlineSyncAccum >= 0.05 && this.onlineSendState) {
        this.onlineSyncAccum = 0;
        this.onlineSendState(p);
      }
    }

    // Update bomb beacon blinking
    if (this.bomb.status === 'planted') {
      this.bombMesh.visible = true;
      this.bombMesh.position.set(this.bomb.x, this.bomb.y, this.bomb.z);
      const beepInterval = Math.max(0.14, this.bomb.plantTimeLeft / 34);
      this.bombBeepTimer -= dt;
      if (this.bombBeepTimer <= 0) {
        this.bombBeepTimer = beepInterval;
        audio.playBombBeep(this.bomb.plantTimeLeft < 8);
        this.bombBeaconMat.color.setHex(0xff2a2a);
      } else if (this.bombBeepTimer < beepInterval * 0.65) {
        this.bombBeaconMat.color.setHex(0x4a0e0e);
      }
    } else {
      this.bombMesh.visible = this.bomb.status === 'dropped';
      if (this.bomb.status === 'dropped') {
        this.bombMesh.position.set(this.bomb.x, this.bomb.y, this.bomb.z);
      }
    }

    this.updateCameraAndViewModel(dt);
    this.syncActorMeshes(dt);
    this.syncGrenadeMeshes();

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updatePlayerMovement(p: ActorState, dt: number) {
    const def = WEAPONS[p.activeWeapon];
    const walking = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const crouching = this.keys.has('ControlLeft') || this.keys.has('KeyC') || p.crouching && !this.keys.has('KeyW') && !this.keys.has('KeyS') && !this.keys.has('KeyA') && !this.keys.has('KeyD') && false;
    if (this.keys.has('ControlLeft') || this.keys.has('KeyC')) {
      p.crouching = true;
    } else if (!this.keys.has('ControlLeft') && !this.keys.has('KeyC') && (this.keys.has('KeyW') || this.keys.has('KeyS') || this.keys.has('KeyA') || this.keys.has('KeyD'))) {
      // Allow toggle crouch on mobile but release on desktop Ctrl
      if (window.matchMedia('(pointer: fine)').matches) p.crouching = false;
    }
    void crouching;

    let forward = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

    forward += -this.touchMoveY;
    strafe += this.touchMoveX;

    const len = Math.hypot(forward, strafe);
    if (len > 1) {
      forward /= len;
      strafe /= len;
    }

    const maxSpeed =
      def.moveSpeed *
      (p.crouching
        ? 0.48
        : walking
          ? 0.54
          : this.scopeLevel > 0
            ? 0.58
            : this.adsActive
              ? 0.78
              : 1.0);
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    const wishX = (-sinY * forward + cosY * strafe) * maxSpeed;
    const wishZ = (-cosY * forward - sinY * strafe) * maxSpeed;

    // Crisp CS-style acceleration & counter-strafe friction
    const accel = 16;
    const t = 1 - Math.exp(-accel * dt);
    p.vx += (wishX - p.vx) * t;
    p.vz += (wishZ - p.vz) * t;

    const nextX = p.x + p.vx * dt;
    const nextZ = p.z + p.vz * dt;
    const pHeight = p.crouching ? 1.32 : 1.78;
    const col = resolvePlayerAABB(nextX, p.y, nextZ, PLAYER_RADIUS, pHeight, MAP_BOXES);
    p.x = Math.max(-MAP_HALF_SIZE + 1.2, Math.min(MAP_HALF_SIZE - 1.2, col.x));
    p.z = Math.max(-MAP_HALF_SIZE + 1.2, Math.min(MAP_HALF_SIZE - 1.2, col.z));

    // Gravity & step-up ground height
    const groundY = getGroundHeightAt(p.x, p.z, p.y);
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= groundY) {
      p.y = groundY;
      p.vy = 0;
    }

    // Distance-synced walk bob & footsteps
    const horizSpeed = Math.hypot(p.vx, p.vz);
    if (horizSpeed > 0.5 && p.y <= groundY + 0.05) {
      this.walkBobPhase += horizSpeed * dt * 2.1;
      if (!walking && !p.crouching) {
        this.footstepAccum += horizSpeed * dt;
        if (this.footstepAccum > 2.35) {
          this.footstepAccum = 0;
          audio.playFootstep();
        }
      }
    }
  }

  private updatePlayerWeapons(p: ActorState, dt: number) {
    // Recoil recovery damping
    const recDecay = 1 - Math.exp(-8.5 * dt);
    this.recoilPitch *= 1 - recDecay;
    this.recoilYaw *= 1 - recDecay;
    this.recoilBloom = Math.max(0, this.recoilBloom - dt * 2.8);

    const now = performance.now();
    if (now - this.lastShotTime > 260) {
      this.shotIndex = 0;
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const def = WEAPONS[p.activeWeapon];
        const needed = def.magSize - p.ammo;
        const taken = Math.min(needed, p.reserveAmmo);
        p.ammo += taken;
        p.reserveAmmo -= taken;
        p.reloading = false;
        this.emitHud();
      }
      return;
    }

    const def = WEAPONS[p.activeWeapon];
    const wantsFire = def.automatic
      ? this.mouseDown || this.touchFiring
      : this.semiAutoPending;
    this.semiAutoPending = false;

    const minIntervalMs = 60000 / def.rpm;
    if (wantsFire && now - this.lastShotTime >= minIntervalMs) {
      if (p.activeWeapon !== 'knife' && p.ammo <= 0) {
        this.triggerReload();
        return;
      }
      this.fireLocalShot(p);
    }
  }

  private fireLocalShot(p: ActorState, heavyKnife = false) {
    const def = WEAPONS[p.activeWeapon];
    const isKnife = p.activeWeapon === 'knife';
    this.lastShotTime = performance.now();
    if (!isKnife) p.ammo = Math.max(0, p.ammo - 1);

    // Spray + realistic spread (tighter during ADS)
    const [spPitch, spYaw] = getSprayOffset(p.activeWeapon, this.shotIndex);
    this.shotIndex++;
    const speed = Math.hypot(p.vx, p.vz);
    const groundY = getGroundHeightAt(p.x, p.z, p.y);
    let spread = calculateWeaponSpread({
      weaponId: p.activeWeapon,
      speed,
      crouching: p.crouching,
      airborne: p.y > groundY + 0.08,
      scoped: this.scopeLevel > 0,
      recoilBloom: this.recoilBloom,
    });
    if (this.adsActive && !isKnife) {
      spread *= 0.56;
    }

    const eyeY = p.y + (p.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND);
    const totalPitch = p.pitch + spPitch * (this.adsActive ? 0.35 : 0.55) + (Math.random() - 0.5) * spread;
    const totalYaw = p.yaw + spYaw * (this.adsActive ? 0.32 : 0.45) + (Math.random() - 0.5) * spread;

    const dx = -Math.sin(totalYaw) * Math.cos(totalPitch);
    const dy = Math.sin(totalPitch);
    const dz = -Math.cos(totalYaw) * Math.cos(totalPitch);

    // Visual & audio feedback immediately
    if (isKnife) {
      audio.playKnifeSwing(heavyKnife);
      this.knifeSwingKind = heavyKnife ? 2 : this.knifeComboNext;
      if (!heavyKnife) this.knifeComboNext = this.knifeComboNext === 0 ? 1 : 0;
      this.knifeSwingDuration = heavyKnife ? 0.56 : 0.38;
      this.knifeSwingTimer = this.knifeSwingDuration;
      this.inspectTimer = 0;
      this.muzzleFlashTimer = heavyKnife ? 0.14 : 0.16;
      if (this.viewModel) {
        const arc = this.viewModel.muzzleFlash.getObjectByName('knifeSlashArc') as THREE.Mesh | undefined;
        if (arc) {
          arc.visible = !heavyKnife;
          arc.rotation.set(
            this.knifeSwingKind === 0 ? 0.35 : -0.25,
            Math.PI / 2,
            this.knifeSwingKind === 0 ? 0.55 : -0.6
          );
          arc.scale.set(
            this.knifeSwingKind === 1 ? -1.1 : 1.1,
            1.15,
            1
          );
        }
      }
      this.cameraShake = Math.min(0.4, this.cameraShake + (heavyKnife ? 0.14 : 0.06));
    } else {
      audio.playShot(p.activeWeapon, 1);
      const recScale = this.adsActive ? 0.65 : 1.0;
      this.recoilPitch += ((def.recoilScale * 0.032) + spPitch * 0.14) * recScale;
      this.recoilYaw += spYaw * 0.12 * recScale;
      this.recoilBloom = Math.min(2.2, this.recoilBloom + 0.45 * recScale);
      this.boltKick = 1.0;
      this.muzzleFlashTimer = 0.048;
      if (this.viewModel) {
        this.viewModel.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        this.viewModel.muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.45);
        this.spawnShellCasing();
      }
      this.cameraShake = Math.min(0.65, this.cameraShake + (def.hasScope ? 0.28 : 0.075 * recScale));
    }

    if (def.hasScope) {
      this.boltCycleTimer = 0.72;
      if (this.scopeLevel > 0) {
        this.scopeLevel = 0;
      }
    }

    if (this.isOnline && this.onlineSendShot) {
      this.onlineSendShot(p.activeWeapon, p.x, eyeY, p.z, dx, dy, dz);
      this.emitHud();
      return;
    }

    // Local hitscan
    const maxDist = isKnife ? (heavyKnife ? 2.85 : 2.55) : 110;
    const wallHit = getClosestMapHit(p.x, eyeY, p.z, dx, dy, dz, MAP_BOXES, maxDist);
    let bestDist = wallHit ? wallHit.distance : maxDist;
    let hitActor: ActorState | null = null;
    let hitZone: 'head' | 'chest' | 'stomach' | 'limb' = 'chest';

    for (const target of this.actors.values()) {
      if (!target.alive || target.id === p.id || target.team === p.team) continue;
      const hit = rayHitPlayer(
        p.x, eyeY, p.z, dx, dy, dz,
        target.x, target.y, target.z, target.crouching, bestDist
      );
      if (hit && hit.distance < bestDist) {
        bestDist = hit.distance;
        hitActor = target;
        hitZone = hit.zone;
      }
    }

    const tx = p.x + dx * bestDist;
    const ty = eyeY + dy * bestDist;
    const tz = p.z + dz * bestDist;

    if (!isKnife) {
      this.spawnTracer(p.x + dx * 0.8, eyeY - 0.14, p.z + dz * 0.8, tx, ty, tz);
    }

    if (hitActor) {
      const dmg = calculateDamage({
        weaponId: p.activeWeapon,
        hitZone,
        distanceMeters: bestDist,
        targetArmor: hitActor.armor,
        targetHasHelmet: hitActor.hasHelmet,
      });
      const hpLoss = heavyKnife && isKnife ? (hitZone === 'head' ? 120 : 88) : dmg.hpDamage;
      hitActor.hp = Math.max(0, hitActor.hp - hpLoss);
      hitActor.armor = Math.max(0, hitActor.armor - (heavyKnife ? Math.round(dmg.armorDamage * 1.4) : dmg.armorDamage));
      hitActor.hurtFlash = 0.25;

      const isHS = hitZone === 'head';
      const killed = hitActor.hp <= 0;
      this.spawnBurst(tx, ty, tz, isHS ? 0xfbbf24 : 0xdc2626, isHS ? 12 : 7, 5.2);
      audio.playHitmarker(isHS, killed);
      this.hitmarker = { headshot: isHS, kill: killed, id: ++this.hitmarkerSeq, timer: 0.22 };

      if (killed) {
        hitActor.alive = false;
        this.deathImpulses.set(hitActor.id, {
          ix: tx - p.x,
          iz: tz - p.z,
          headshot: isHS,
        });
        hitActor.deaths++;
        p.kills++;
        if (isHS) p.headshots++;
        p.money = Math.min(16000, p.money + def.killReward);
        this.hitstopTimer = 0.04;
        this.callbacks.onKillStat(isHS, p.activeWeapon);

        if (hitActor.hasBomb) {
          hitActor.hasBomb = false;
          this.bomb.status = 'dropped';
          this.bomb.x = hitActor.x;
          this.bomb.y = getGroundHeightAt(hitActor.x, hitActor.z, hitActor.y);
          this.bomb.z = hitActor.z;
        }

        this.killFeed = [
          {
            id: `k_${Date.now()}_${Math.random()}`,
            killerName: p.name,
            killerTeam: p.team,
            victimName: hitActor.name,
            victimTeam: hitActor.team,
            weaponId: p.activeWeapon,
            headshot: isHS,
            timestamp: Date.now(),
          },
          ...this.killFeed,
        ].slice(0, 5);

        if (this.mode === 'deathmatch') {
          this.respawnLocalActor(hitActor);
        }
      }
    } else if (wallHit) {
      this.spawnBurst(tx, ty, tz, 0xd8be91, 5, 3.8);
      this.spawnDecal(tx, ty, tz, p.x, eyeY, p.z);
    }

    this.emitHud();
  }

  private updatePlayerObjective(p: ActorState, dt: number) {
    const holdingE = this.keys.has('KeyE') || this.touchPlanting || this.touchDefusing;
    const site = isPointInBombSite(p.x, p.z);

    if (p.team === 'T' && p.hasBomb && this.bomb.status === 'carried' && site) {
      if (this.isOnline && this.onlineSendPlant) {
        this.onlineSendPlant(holdingE);
      } else if (holdingE) {
        this.bomb.plantingBy = p.id;
        this.bomb.plantProgress += dt / 2.8;
        if (this.bomb.plantProgress >= 1) {
          this.bomb.status = 'planted';
          this.bomb.site = site;
          this.bomb.x = p.x;
          this.bomb.y = p.y;
          this.bomb.z = p.z;
          this.bomb.plantTimeLeft = BOMB_EXPLODE_SEC;
          this.bomb.plantingBy = null;
          this.bomb.plantProgress = 0;
          p.hasBomb = false;
          this.bombPlantedThisRound = true;
          this.phase = 'planted';
          p.money = Math.min(16000, p.money + 300);
          this.announcement = { text: `Бомба заложена на точке ${site}!`, tone: 't', timer: 3.2 };
          audio.playBombBeep(true);
        }
      } else {
        this.bomb.plantingBy = null;
        this.bomb.plantProgress = 0;
      }
    }

    if (p.team === 'CT' && this.bomb.status === 'planted') {
      const dist = Math.hypot(this.bomb.x - p.x, this.bomb.z - p.z);
      if (dist <= 2.8) {
        if (this.isOnline && this.onlineSendDefuse) {
          this.onlineSendDefuse(holdingE);
        } else if (holdingE) {
          this.bomb.defusingBy = p.id;
          const sec = p.hasDefuseKit ? 4.5 : 9.0;
          this.bomb.defuseProgress += dt / sec;
          if (this.bomb.defuseProgress >= 1) {
            this.bomb.status = 'defused';
            this.bomb.defusingBy = null;
            p.money = Math.min(16000, p.money + 300);
            this.finishLocalRound('CT', 'bomb_defused');
          }
        } else {
          this.bomb.defusingBy = null;
          this.bomb.defuseProgress = 0;
        }
      }
    }
  }

  private respawnLocalActor(actor: ActorState) {
    setTimeout(() => {
      if (this.disposed || !this.actors.has(actor.id)) return;
      const sp = SPAWN_POINTS[actor.team][Math.floor(Math.random() * SPAWN_POINTS[actor.team].length)];
      actor.alive = true;
      actor.hp = 100;
      actor.armor = 100;
      actor.x = sp.x;
      actor.y = sp.y;
      actor.z = sp.z;
      actor.ammo = WEAPONS[actor.activeWeapon].magSize;
      if (actor.id === this.localPlayerId) {
        this.spectateTargetId = null;
        this.adsActive = false;
      }
    }, 1800);
  }

  private finishLocalRound(winner: Team, reason: 'elim' | 'bomb_exploded' | 'bomb_defused' | 'time') {
    if (this.phase === 'round_end' || this.phase === 'match_end') return;
    this.phase = 'round_end';
    this.phaseTimer = 3.8;
    this.winTeam = winner;
    if (winner === 'CT') this.scoreCT++;
    else this.scoreT++;

    const reasonText =
      reason === 'bomb_exploded'
        ? 'Бомба взорвалась'
        : reason === 'bomb_defused'
          ? 'Бомба обезврежена'
          : reason === 'time'
            ? 'Время вышло'
            : winner === 'CT'
              ? 'Спецназ выиграл перестрелку'
              : 'Террористы выиграли перестрелку';
    this.winReason = reasonText;

    const p = this.getLocalPlayer();
    const won = p ? p.team === winner : false;
    audio.playRoundEnd(won);
    this.announcement = {
      text: `${winner === 'CT' ? 'Раунд за CT' : 'Раунд за T'} · ${reasonText}`,
      tone: winner === 'CT' ? 'ct' : 't',
      timer: 3.6,
    };

    const ctEco = calculateRoundEconomy({ won: winner === 'CT', reason, lossStreak: this.lossStreakCT, plantedBomb: this.bombPlantedThisRound, team: 'CT' });
    const tEco = calculateRoundEconomy({ won: winner === 'T', reason, lossStreak: this.lossStreakT, plantedBomb: this.bombPlantedThisRound, team: 'T' });
    this.lossStreakCT = ctEco.nextLossStreak;
    this.lossStreakT = tEco.nextLossStreak;
    for (const a of this.actors.values()) {
      a.money = Math.min(16000, a.money + (a.team === 'CT' ? ctEco.reward : tEco.reward));
    }

    if (this.scoreCT >= this.roundsToWin || this.scoreT >= this.roundsToWin) {
      this.phase = 'match_end';
      this.screen = 'gameover';
      document.body.dataset.state = 'gameover';
      document.exitPointerLock?.();
      if (p) this.callbacks.onMatchEnd(won, p.kills, p.headshots);
    }
    this.emitHud();
  }

  private updateLocalRoundState(dt: number) {
    this.phaseTimer = Math.max(0, this.phaseTimer - dt);
    if (this.phase === 'round_end') {
      if (this.phaseTimer <= 0) {
        this.round++;
        this.resetLocalRound(false);
      }
      return;
    }

    if (this.mode === 'competitive' && (this.phase === 'live' || this.phase === 'planted')) {
      const aliveCT = Array.from(this.actors.values()).filter((a) => a.team === 'CT' && a.alive).length;
      const aliveT = Array.from(this.actors.values()).filter((a) => a.team === 'T' && a.alive).length;
      if (this.bomb.status === 'planted') {
        this.bomb.plantTimeLeft -= dt;
        if (this.bomb.plantTimeLeft <= 0) {
          this.bomb.status = 'exploded';
          audio.playExplosion();
          this.spawnBurst(this.bomb.x, this.bomb.y + 1, this.bomb.z, 0xff6b00, 32, 16);
          this.finishLocalRound('T', 'bomb_exploded');
        }
      } else if (aliveCT === 0) {
        this.finishLocalRound('T', 'elim');
      } else if (aliveT === 0) {
        this.finishLocalRound('CT', 'elim');
      } else if (this.phaseTimer <= 0) {
        this.finishLocalRound('CT', 'time');
      }
    }
  }

  private updateLocalBots(dt: number) {
    const localPlayer = this.getLocalPlayer();
    for (const actor of this.actors.values()) {
      if (!actor.isBot || !actor.alive) continue;
      if (actor.hurtFlash > 0) actor.hurtFlash = Math.max(0, actor.hurtFlash - dt);
      if (actor.flashedTimer > 0) {
        actor.flashedTimer = Math.max(0, actor.flashedTimer - dt);
        continue;
      }

      const brain = this.botBrains.get(actor.id);
      if (!brain) continue;
      const eyeY = actor.y + EYE_HEIGHT_STAND;

      // Only engage actively in 'playing' screen; during title just patrol smoothly
      // Require clear chest-height line-of-sight so bots never peek-shoot through walls
      let enemy: ActorState | null = null;
      if (this.screen === 'playing') {
        let bestD = 38;
        for (const o of this.actors.values()) {
          if (!o.alive || o.team === actor.team) continue;
          const d = Math.hypot(o.x - actor.x, o.z - actor.z);
          const chestY = o.y + (o.crouching ? 0.72 : 1.05);
          if (d < bestD && hasLineOfSight(actor.x, eyeY, actor.z, o.x, chestY, o.z, MAP_BOXES)) {
            bestD = d;
            enemy = o;
          }
        }
      }

      if (enemy) {
        if (brain.lastEnemyId !== enemy.id) {
          brain.lastEnemyId = enemy.id;
          brain.acquireTimer = 0.55 + Math.random() * 0.35;
        }
        brain.acquireTimer = Math.max(0, brain.acquireTimer - dt);

        const dx = enemy.x - actor.x;
        const dz = enemy.z - actor.z;
        const targetChestY = enemy.y + (enemy.crouching ? 0.7 : 1.02);
        const dy = targetChestY - eyeY;
        actor.yaw = Math.atan2(-dx, -dz);
        actor.pitch = Math.atan2(dy, Math.hypot(dx, dz));

        brain.strafeTimer -= dt;
        if (brain.strafeTimer <= 0) {
          brain.strafeDir = -brain.strafeDir;
          brain.strafeTimer = 0.9 + Math.random() * 0.9;
        }
        const col = resolvePlayerAABB(
          actor.x + Math.cos(actor.yaw) * brain.strafeDir * 1.9 * dt,
          actor.y,
          actor.z - Math.sin(actor.yaw) * brain.strafeDir * 1.9 * dt,
          PLAYER_RADIUS,
          1.78,
          MAP_BOXES
        );
        actor.x = col.x;
        actor.z = col.z;
        actor.y = getGroundHeightAt(actor.x, actor.z, actor.y);

        brain.shootCooldown -= dt;
        if (brain.acquireTimer <= 0 && brain.shootCooldown <= 0) {
          const wDef = WEAPONS[actor.activeWeapon];
          const fx = -Math.sin(actor.yaw) * Math.cos(actor.pitch);
          const fy = Math.sin(actor.pitch);
          const fz = -Math.cos(actor.yaw) * Math.cos(actor.pitch);
          const spread = enemy.id === localPlayer?.id ? 0.165 : 0.11;
          const sdx = fx + (Math.random() - 0.5) * spread;
          const sdy = fy + (Math.random() - 0.5) * (spread * 0.85);
          const sdz = fz + (Math.random() - 0.5) * spread;

          const wallHit = getClosestMapHit(actor.x, eyeY, actor.z, sdx, sdy, sdz, MAP_BOXES, 70);
          const maxShotDist = wallHit ? Math.max(0, wallHit.distance - 0.14) : 70;
          const enemyChestY = enemy.y + (enemy.crouching ? 0.72 : 1.05);
          const canClearlyHit = hasLineOfSight(
            actor.x,
            eyeY,
            actor.z,
            enemy.x,
            enemyChestY,
            enemy.z,
            MAP_BOXES
          );
          const hit = canClearlyHit
            ? rayHitPlayer(
                actor.x,
                eyeY,
                actor.z,
                sdx,
                sdy,
                sdz,
                enemy.x,
                enemy.y,
                enemy.z,
                enemy.crouching,
                maxShotDist
              )
            : null;

          const distToLocal = localPlayer ? Math.hypot(actor.x - localPlayer.x, actor.z - localPlayer.z) : 10;
          audio.playShot(actor.activeWeapon, Math.max(0, 1 - distToLocal / 50));
          actor.lastShotAt = Date.now();
          const tx = actor.x + sdx * (hit ? hit.distance : wallHit ? wallHit.distance : 40);
          const ty = eyeY + sdy * (hit ? hit.distance : wallHit ? wallHit.distance : 40);
          const tz = actor.z + sdz * (hit ? hit.distance : wallHit ? wallHit.distance : 40);
          this.spawnTracer(actor.x, eyeY - 0.15, actor.z, tx, ty, tz);

          if (hit) {
            const fairZone =
              enemy.id === localPlayer?.id && hit.zone === 'head' ? 'chest' : hit.zone;
            const res = calculateDamage({
              weaponId: actor.activeWeapon,
              hitZone: fairZone,
              distanceMeters: hit.distance,
              targetArmor: enemy.armor,
              targetHasHelmet: enemy.hasHelmet,
            });
            const finalDmg =
              enemy.id === localPlayer?.id
                ? Math.min(22, Math.max(7, Math.round(res.hpDamage * 0.42)))
                : Math.min(34, Math.round(res.hpDamage * 0.72));
            enemy.hp = Math.max(0, enemy.hp - finalDmg);
            enemy.armor = Math.max(0, enemy.armor - Math.round(res.armorDamage * 0.55));
            enemy.hurtFlash = 0.25;
            if (enemy.id === localPlayer?.id) {
              this.damageFlash = 0.55;
              this.cameraShake = Math.min(0.65, this.cameraShake + 0.14);
              audio.playHurt();
            }
            if (enemy.hp <= 0) {
              enemy.alive = false;
              this.deathImpulses.set(enemy.id, {
                ix: enemy.x - actor.x,
                iz: enemy.z - actor.z,
                headshot: fairZone === 'head',
              });
              enemy.deaths++;
              actor.kills++;
              this.killFeed = [
                {
                  id: `bk_${Date.now()}_${Math.random()}`,
                  killerName: actor.name,
                  killerTeam: actor.team,
                  victimName: enemy.name,
                  victimTeam: enemy.team,
                  weaponId: actor.activeWeapon,
                  headshot: fairZone === 'head',
                  timestamp: Date.now(),
                },
                ...this.killFeed,
              ].slice(0, 5);
              if (this.mode === 'deathmatch') this.respawnLocalActor(enemy);
            }
          }
          brain.shootCooldown = Math.max(60 / wDef.rpm, 0.68 + Math.random() * 0.42);
        }
        continue;
      } else {
        brain.lastEnemyId = null;
      }

      // Patrol waypoints
      brain.retargetTimer -= dt;
      let wp = WAYPOINTS.find((w) => w.id === brain.targetWpId) ?? null;
      if (!wp || brain.retargetTimer <= 0 || Math.hypot(wp.x - actor.x, wp.z - actor.z) < 2.2) {
        brain.retargetTimer = 2.6 + Math.random() * 2;
        wp = WAYPOINTS[Math.floor(Math.random() * WAYPOINTS.length)];
        brain.targetWpId = wp.id;
      }
      const dx = wp.x - actor.x;
      const dz = wp.z - actor.z;
      const dist = Math.hypot(dx, dz) || 1;
      const spd = 3.9;
      const col = resolvePlayerAABB(
        actor.x + (dx / dist) * spd * dt,
        actor.y,
        actor.z + (dz / dist) * spd * dt,
        PLAYER_RADIUS,
        1.78,
        MAP_BOXES
      );
      actor.x = Math.max(-MAP_HALF_SIZE + 1.5, Math.min(MAP_HALF_SIZE - 1.5, col.x));
      actor.z = Math.max(-MAP_HALF_SIZE + 1.5, Math.min(MAP_HALF_SIZE - 1.5, col.z));
      actor.y = getGroundHeightAt(actor.x, actor.z, actor.y);
      actor.yaw = Math.atan2(-dx, -dz);
      actor.pitch = 0;
    }
  }

  private updateLocalGrenades(dt: number) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      if (!g.detonated) {
        g.vy -= 18 * dt;
        const col = resolvePlayerAABB(g.x + g.vx * dt, g.y, g.z + g.vz * dt, 0.2, 0.3, MAP_BOXES);
        if (col.collided) {
          g.vx *= -0.45;
          g.vz *= -0.45;
        }
        g.x = col.x;
        g.z = col.z;
        g.y += g.vy * dt;
        const ground = getGroundHeightAt(g.x, g.z, g.y);
        if (g.y <= ground + 0.12) {
          g.y = ground + 0.12;
          g.vy = -g.vy * 0.38;
          g.vx *= 0.62;
          g.vz *= 0.62;
        }
        g.fuse -= dt;
        if (g.fuse <= 0) {
          g.detonated = true;
          this.handleServerGrenadeExplode(g.id, g.type, g.x, g.y, g.z);
          if (g.type === 'he') {
            for (const a of this.actors.values()) {
              if (!a.alive) continue;
              const d = Math.hypot(a.x - g.x, a.y + 1 - g.y, a.z - g.z);
              if (d < 9.5) {
                a.hp = Math.max(0, a.hp - Math.round((1 - d / 9.5) * 90));
                if (a.hp <= 0) {
                  a.alive = false;
                  this.deathImpulses.set(a.id, {
                    ix: a.x - g.x,
                    iz: a.z - g.z,
                    headshot: false,
                  });
                  a.deaths++;
                  const owner = this.actors.get(g.ownerId);
                  if (owner && owner.team !== a.team) owner.kills++;
                }
              }
            }
          } else if (g.type === 'flash') {
            for (const a of this.actors.values()) {
              if (a.isBot && Math.hypot(a.x - g.x, a.z - g.z) < 18) a.flashedTimer = 3.0;
            }
          } else if (g.type === 'smoke') {
            g.smokeLeft = 14;
          }
        }
      } else if (g.type === 'smoke') {
        g.smokeLeft -= dt;
        if (g.smokeLeft <= 0) {
          const sm = this.smokeMeshes.get(g.id);
          if (sm) {
            this.scene.remove(sm.group);
            this.smokeMeshes.delete(g.id);
          }
          this.grenades.splice(i, 1);
        }
      } else {
        this.grenades.splice(i, 1);
      }
    }
  }

  private ensureSmokeMesh(id: string, x: number, y: number, z: number) {
    if (this.smokeMeshes.has(id)) return;
    const group = new THREE.Group();
    const sMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.78,
      roughness: 1,
    });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55 + Math.random() * 0.55, 1), sMat);
      m.position.set((Math.random() - 0.5) * 2.2, 0.9 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2);
      group.add(m);
    }
    group.position.set(x, y, z);
    this.scene.add(group);
    this.smokeMeshes.set(id, { id, group });
  }

  private syncGrenadeMeshes() {
    const aliveIds = new Set<string>();
    for (const g of this.grenades) {
      if (g.detonated) continue;
      aliveIds.add(g.id);
      let m = this.grenadeMeshes.get(g.id);
      if (!m) {
        m = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshStandardMaterial({
            color: g.type === 'he' ? 0x3b4d32 : g.type === 'flash' ? 0x94a3b8 : 0x475569,
            roughness: 0.4,
            metalness: 0.5,
          })
        );
        this.scene.add(m);
        this.grenadeMeshes.set(g.id, m);
      }
      m.position.set(g.x, g.y, g.z);
    }
    for (const [id, m] of Array.from(this.grenadeMeshes.entries())) {
      if (!aliveIds.has(id)) {
        this.scene.remove(m);
        this.grenadeMeshes.delete(id);
      }
    }
  }

  private updateCameraAndViewModel(dt: number) {
    const p = this.getLocalPlayer();
    if (!p) return;

    const def = WEAPONS[p.activeWeapon];
    const targetEye = p.y + (p.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND);
    const shakeX = (Math.random() - 0.5) * this.cameraShake * this.cameraShake * 0.08;
    const shakeY = (Math.random() - 0.5) * this.cameraShake * this.cameraShake * 0.08;

    // Multi-phase KA-BAR knife swing / backhand slash / heavy stab lunge curves
    let kX = 0;
    let kY = 0;
    let kZ = 0;
    let kRotX = 0;
    let kRotY = 0;
    let kRotZ = 0;
    let targetKCamRoll = 0;
    let targetKCamPitch = 0;

    if (p.activeWeapon === 'knife' && this.knifeSwingTimer > 0 && this.knifeSwingDuration > 0) {
      const t = 1 - this.knifeSwingTimer / this.knifeSwingDuration;
      if (this.knifeSwingKind === 0) {
        // Forehand diagonal slash (upper-right windup -> whip left-down -> follow-through -> return)
        if (t < 0.18) {
          const k = t / 0.18;
          const e = k * k;
          kX = 0.14 * e;
          kY = 0.13 * e;
          kZ = 0.08 * e;
          kRotX = 0.25 * e;
          kRotY = -0.58 * e;
          kRotZ = -0.62 * e;
        } else if (t < 0.42) {
          const k = (t - 0.18) / 0.24;
          const e = 1 - Math.pow(1 - k, 3);
          kX = 0.14 - 0.56 * e;
          kY = 0.13 - 0.30 * e;
          kZ = 0.08 - 0.30 * Math.sin(k * Math.PI);
          kRotX = 0.25 - 0.85 * e;
          kRotY = -0.58 + 1.55 * e;
          kRotZ = -0.62 + 1.48 * e;
          targetKCamRoll = -0.042 * Math.sin(k * Math.PI);
          targetKCamPitch = -0.025 * Math.sin(k * Math.PI);
        } else if (t < 0.65) {
          const k = (t - 0.42) / 0.23;
          kX = -0.42 - 0.05 * Math.sin(k * Math.PI);
          kY = -0.17 - 0.03 * Math.sin(k * Math.PI);
          kZ = 0.08 - 0.06 * k;
          kRotX = -0.6 + 0.12 * k;
          kRotY = 0.97 - 0.14 * k;
          kRotZ = 0.86 - 0.18 * k;
        } else {
          const k = (t - 0.65) / 0.35;
          const e = 1 - Math.pow(1 - k, 2);
          kX = -0.42 * (1 - e);
          kY = -0.17 * (1 - e);
          kZ = 0.02 * (1 - e);
          kRotX = -0.48 * (1 - e);
          kRotY = 0.83 * (1 - e);
          kRotZ = 0.68 * (1 - e);
        }
      } else if (this.knifeSwingKind === 1) {
        // Backhand horizontal slash (left windup -> whip across right -> recover)
        if (t < 0.18) {
          const k = t / 0.18;
          const e = k * k;
          kX = -0.32 * e;
          kY = -0.02 * e;
          kZ = 0.06 * e;
          kRotX = -0.22 * e;
          kRotY = 0.78 * e;
          kRotZ = 1.05 * e;
        } else if (t < 0.42) {
          const k = (t - 0.18) / 0.24;
          const e = 1 - Math.pow(1 - k, 3);
          kX = -0.32 + 0.56 * e;
          kY = -0.02 + 0.09 * e;
          kZ = 0.06 - 0.28 * Math.sin(k * Math.PI);
          kRotX = -0.22 + 0.36 * e;
          kRotY = 0.78 - 1.62 * e;
          kRotZ = 1.05 - 1.88 * e;
          targetKCamRoll = 0.045 * Math.sin(k * Math.PI);
          targetKCamPitch = 0.018 * Math.sin(k * Math.PI);
        } else {
          const k = (t - 0.42) / 0.58;
          const e = 1 - Math.pow(1 - k, 2.2);
          kX = 0.24 * (1 - e);
          kY = 0.07 * (1 - e);
          kZ = 0.06 * (1 - e);
          kRotX = 0.14 * (1 - e);
          kRotY = -0.84 * (1 - e);
          kRotZ = -0.83 * (1 - e);
        }
      } else {
        // Heavy forward thrust lunge (deep coil back -> explosive forward stab -> pull back)
        if (t < 0.24) {
          const k = t / 0.24;
          const e = k * k;
          kX = -0.04 * e;
          kY = -0.07 * e;
          kZ = 0.18 * e;
          kRotX = 0.12 * e;
          kRotY = 0.28 * e;
          kRotZ = -0.45 * e;
          targetKCamPitch = 0.022 * e;
        } else if (t < 0.46) {
          const k = (t - 0.24) / 0.22;
          const e = 1 - Math.pow(1 - k, 4);
          kX = -0.04 - 0.14 * e;
          kY = -0.07 + 0.12 * e;
          kZ = 0.18 - 0.58 * e;
          kRotX = 0.12 - 0.24 * e;
          kRotY = 0.28 - 0.18 * e;
          kRotZ = -0.45 - 0.35 * e;
          targetKCamPitch = -0.05 * Math.sin(k * Math.PI);
          targetKCamRoll = -0.032 * Math.sin(k * Math.PI);
        } else if (t < 0.64) {
          const k = (t - 0.46) / 0.18;
          kX = -0.18;
          kY = 0.05;
          kZ = -0.4 + 0.06 * k;
          kRotX = -0.12;
          kRotY = 0.1;
          kRotZ = -0.8 + 0.22 * k;
        } else {
          const k = (t - 0.64) / 0.36;
          const e = 1 - Math.pow(1 - k, 2.2);
          kX = -0.18 * (1 - e);
          kY = 0.05 * (1 - e);
          kZ = -0.34 * (1 - e);
          kRotX = -0.12 * (1 - e);
          kRotY = 0.1 * (1 - e);
          kRotZ = -0.58 * (1 - e);
        }
      }
    }

    this.knifeCamRoll = THREE.MathUtils.damp(this.knifeCamRoll, targetKCamRoll, 22, dt);
    this.knifeCamPitch = THREE.MathUtils.damp(this.knifeCamPitch, targetKCamPitch, 22, dt);

    if (p.alive) {
      this.camera.position.set(p.x, targetEye, p.z);
      this.camera.rotation.set(
        Math.max(-1.5, Math.min(1.5, p.pitch + this.recoilPitch + this.knifeCamPitch + shakeY)),
        p.yaw + this.recoilYaw + shakeX,
        this.knifeCamRoll
      );
    } else {
      // Live first-person teammate spectator camera!
      const spec = this.getSpectateTarget();
      if (spec) {
        const specEye = spec.y + (spec.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND);
        const specSpd = Math.hypot(spec.vx, spec.vz);
        if (specSpd > 0.35 || spec.isBot) {
          this.spectateBobPhase += Math.max(2.2, specSpd) * dt * 2.0;
        }
        const bob = Math.abs(Math.cos(this.spectateBobPhase * 0.5)) * 0.025;
        this.camera.position.set(spec.x, specEye + bob, spec.z);
        this.camera.rotation.set(
          Math.max(-1.45, Math.min(1.45, spec.pitch)),
          spec.yaw,
          0
        );
      } else {
        // Fallback elevated orbit view if entire team is eliminated
        const orbit = this.animTime * 0.45;
        this.camera.position.set(
          p.x + Math.cos(orbit) * 4.5,
          p.y + 4.4,
          p.z + Math.sin(orbit) * 4.5
        );
        this.camera.lookAt(p.x, p.y + 0.6, p.z);
      }
    }

    // Dynamic FOV for AWP/SSG08 dual-zoom scope AND universal ADS for rifles/SMGs/pistols
    const wantsAds = p.alive && this.adsActive && !def.hasScope && p.activeWeapon !== 'knife' && this.reloadTimer <= 0;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantsAds ? 1 : 0, 26, dt);

    let targetFov = this.baseFov;
    if (p.alive && def.hasScope && this.scopeLevel > 0 && def.scopeFov) {
      targetFov = def.scopeFov[this.scopeLevel - 1];
    } else if (wantsAds) {
      targetFov = def.category === 'pistol' ? 62 : 54;
    }
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 18, dt);
      this.camera.updateProjectionMatrix();
    }

    // Viewmodel sway (inertia when turning camera)
    const dYaw = p.yaw - this.lastCamYaw;
    const dPitch = p.pitch - this.lastCamPitch;
    this.lastCamYaw = p.yaw;
    this.lastCamPitch = p.pitch;
    const swayMult = 1 - this.adsBlend * 0.65;
    this.swayX = THREE.MathUtils.damp(this.swayX, THREE.MathUtils.clamp(-dYaw * 0.45, -0.045, 0.045) * swayMult, 11, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, THREE.MathUtils.clamp(-dPitch * 0.45, -0.035, 0.035) * swayMult, 11, dt);

    // Figure-8 walk bob + soft idle breathing sway
    const horizSpeed = Math.hypot(p.vx, p.vz);
    const moveFactor = Math.min(1, horizSpeed / 5.2) * (1 - this.adsBlend * 0.68);
    const breathY = Math.sin(this.animTime * 2.0) * 0.004 * (1 - this.adsBlend * 0.6);
    const bobX = Math.sin(this.walkBobPhase * 0.5) * 0.016 * moveFactor;
    const bobY = Math.abs(Math.cos(this.walkBobPhase * 0.5)) * 0.018 * moveFactor;
    const crouchTilt = p.crouching ? -0.08 * (1 - this.adsBlend * 0.7) : 0;

    // Equip / draw lift animation (suppressed smoothly during ADS so sight locks dead center)
    const equipProg = (this.equipTimer > 0 ? this.equipTimer / 0.34 : 0) * (1 - this.adsBlend * 0.85);
    const equipDrop = equipProg * equipProg * -0.24;
    const equipRotX = equipProg * -0.55;

    // Multi-stage tactical reload animation (tilt sideways, mag drops out, new mag snaps in, bolt racks!)
    let relX = 0;
    let relY = 0;
    let relRotX = 0;
    let relRotZ = 0;
    let magOffY = 0;
    let magOffZ = 0;
    let boltOffZ = 0;
    let boltRotZ = 0;

    if (this.reloadTimer > 0 && this.reloadDuration > 0) {
      const rp = 1 - this.reloadTimer / this.reloadDuration;
      if (rp < 0.25) {
        const k = rp / 0.25;
        relRotZ = 0.32 * k;
        relRotX = -0.18 * k;
        relY = -0.04 * k;
      } else if (rp < 0.55) {
        const k = (rp - 0.25) / 0.3;
        relRotZ = 0.32;
        relRotX = -0.18 - 0.1 * Math.sin(k * Math.PI);
        relY = -0.04;
        magOffY = -0.24 * Math.sin(k * Math.PI);
        magOffZ = 0.04 * Math.sin(k * Math.PI);
      } else if (rp < 0.82) {
        const k = (rp - 0.55) / 0.27;
        relRotZ = 0.32 * (1 - k * 0.5);
        relRotX = -0.18 + 0.08 * k;
        relY = -0.04 * (1 - k);
        boltOffZ = Math.sin(k * Math.PI) * 0.055;
      } else {
        const k = (rp - 0.82) / 0.18;
        relRotZ = 0.16 * (1 - k);
        relRotX = -0.1 * (1 - k);
      }
    }

    // Blowback slide / bolt-action cycle
    boltOffZ = Math.max(boltOffZ, this.boltKick * 0.048);
    if (this.boltCycleTimer > 0 && def.hasScope) {
      const bp = 1 - this.boltCycleTimer / 0.72;
      relRotZ += Math.sin(bp * Math.PI) * 0.24;
      boltRotZ = Math.sin(bp * Math.PI) * 0.9;
      boltOffZ = Math.max(boltOffZ, Math.sin(bp * Math.PI) * 0.068);
    }

    // Align viewmodel center sight dead-on screen center during ADS!
    const isKnife = p.activeWeapon === 'knife';
    const hasHolo = p.activeWeapon === 'm4a4' || p.activeWeapon === 'mp7';
    const adsTargetX = 0.0;
    const adsTargetY = hasHolo ? -0.098 : def.category === 'pistol' ? -0.048 : -0.075;
    const adsTargetZ = def.category === 'pistol' ? -0.22 : -0.25;

    const hipX = isKnife ? 0.175 : 0.22;
    const hipY = isKnife ? -0.115 : -0.21;
    const hipZ = isKnife ? -0.32 : -0.31;

    const baseX = THREE.MathUtils.lerp(hipX, adsTargetX, this.adsBlend);
    const baseY = THREE.MathUtils.lerp(hipY, adsTargetY, this.adsBlend);
    const baseZ = THREE.MathUtils.lerp(hipZ, adsTargetZ, this.adsBlend);

    const kickZ = (this.recoilBloom * 0.024 + this.boltKick * 0.022) * (1 - this.adsBlend * 0.3);
    this.viewModelContainer.position.set(
      baseX + bobX + this.swayX + relX + kX,
      baseY - bobY + breathY + this.swayY + relY + equipDrop + kY,
      baseZ + kickZ + kZ
    );

    const baseKnifeRotX = isKnife ? 0.14 : 0;
    const baseKnifeRotY = isKnife ? 0.18 : 0;
    const baseKnifeRotZ = isKnife ? -0.14 : 0;

    if (this.inspectTimer > 0 && this.knifeSwingTimer <= 0) {
      this.inspectTimer -= dt;
      const ip = 1 - this.inspectTimer / 2.1;
      const yawWave = ip < 0.5 ? Math.sin(ip * Math.PI * 2) * 0.65 : -Math.sin((ip - 0.5) * Math.PI * 2) * 0.42;
      this.viewModelContainer.rotation.set(
        0.16 + baseKnifeRotX + Math.sin(ip * Math.PI) * 0.12,
        yawWave + baseKnifeRotY,
        baseKnifeRotZ + 0.28 * Math.sin(ip * Math.PI * 2)
      );
    } else {
      this.viewModelContainer.rotation.set(
        baseKnifeRotX + this.recoilPitch * (0.8 - this.adsBlend * 0.35) + relRotX + equipRotX + kRotX,
        baseKnifeRotY + this.recoilYaw * 0.5 - this.swayX * 1.6 + kRotY,
        baseKnifeRotZ + relRotZ + crouchTilt + this.swayX * 0.9 + kRotZ
      );
    }

    if (this.viewModel) {
      this.viewModel.magGroup.position.set(
        this.viewModel.magHomePos.x,
        this.viewModel.magHomePos.y + magOffY,
        this.viewModel.magHomePos.z + magOffZ
      );
      this.viewModel.boltGroup.position.set(
        this.viewModel.boltHomePos.x,
        this.viewModel.boltHomePos.y,
        this.viewModel.boltHomePos.z + boltOffZ
      );
      this.viewModel.boltGroup.rotation.z = boltRotZ;
    }
  }

  private syncActorMeshes(dt: number) {
    const now = Date.now();
    const specTarget = this.screen === 'playing' ? this.getSpectateTarget() : null;
    for (const actor of this.actors.values()) {
      const distSqToCam =
        (actor.x - this.camera.position.x) ** 2 +
        (actor.z - this.camera.position.z) ** 2;
      if (
        this.screen === 'playing' &&
        (actor.id === this.localPlayerId ||
          (specTarget && actor.id === specTarget.id) ||
          (actor.alive && distSqToCam < 0.5))
      ) {
        const existing = this.actorMeshes.get(actor.id);
        if (existing) existing.root.visible = false;
        continue;
      }

      let handle = this.actorMeshes.get(actor.id);
      const desiredOpSkin =
        actor.id === this.localPlayerId
          ? this.getEquippedOperatorSkinId()
          : actor.operatorSkinId;
      if (handle && handle.operatorSkinId !== desiredOpSkin) {
        this.scene.remove(handle.root);
        handle = undefined;
        this.actorMeshes.delete(actor.id);
      }
      if (!handle) {
        handle = buildCharacterModel(actor.team, this.worldTextures.contactShadow, desiredOpSkin);
        this.scene.add(handle.root);
        this.actorMeshes.set(actor.id, handle);
      }

      let anim = this.actorAnims.get(actor.id);
      if (!anim) {
        anim = createActorAnimState(actor.x, actor.z, actor.alive);
        this.actorAnims.set(actor.id, anim);
      }

      // Measure real displacement speed so walk stride syncs with movement (no moonwalking!)
      const moveDx = actor.x - anim.prevX;
      const moveDz = actor.z - anim.prevZ;
      const disp = Math.hypot(moveDx, moveDz);
      const safeDt = Math.max(dt, 0.001);
      const rawSpeed = disp < 4.0 ? disp / safeDt : 0; // ignore teleports/respawns
      anim.prevX = actor.x;
      anim.prevZ = actor.z;
      anim.smoothSpeed = THREE.MathUtils.damp(anim.smoothSpeed, rawSpeed, 10, dt);

      // Handle alive <-> dead transitions for physics ragdoll collapse
      if (actor.alive && !anim.wasAlive) {
        anim.ragdoll = null;
        this.deathImpulses.delete(actor.id);
        handle.body.position.set(0, 0, 0);
        handle.body.rotation.set(0, 0, 0);
        handle.torso.rotation.set(0, 0, 0);
        handle.weaponPivot.rotation.set(0, 0, 0);
        handle.shadow.scale.set(1, 1, 1);
      } else if (!actor.alive && anim.wasAlive) {
        const imp = this.deathImpulses.get(actor.id) ?? {
          ix: Math.sin(actor.yaw),
          iz: Math.cos(actor.yaw),
          headshot: false,
        };
        anim.ragdoll = createRagdollState(
          actor.yaw,
          imp.ix,
          imp.iz,
          imp.headshot,
          actor.x * 13.7 + actor.z * 7.3 + this.animTime
        );
      }
      anim.wasAlive = actor.alive;

      handle.root.visible = true;
      handle.root.rotation.y = actor.yaw;

      if (!actor.alive && anim.ragdoll) {
        const r = anim.ragdoll;
        const justHitGround = stepRagdoll(r, dt);
        handle.root.position.set(actor.x + r.offsetX, actor.y, actor.z + r.offsetZ);
        handle.body.position.set(0, r.offsetY, 0);
        handle.body.rotation.set(r.bodyPitch, 0, r.bodyRoll);
        handle.torso.position.y = 0.86;
        handle.torso.rotation.set(0, r.torsoYaw, 0);
        handle.head.rotation.set(r.headPitch, 0, 0);
        handle.leftLeg.rotation.x = r.leftLeg;
        handle.rightLeg.rotation.x = r.rightLeg;
        handle.leftKnee.rotation.x = r.leftKnee;
        handle.rightKnee.rotation.x = r.rightKnee;
        handle.weaponPivot.rotation.set(r.weaponPitch, 0, r.weaponRoll);

        // Stretch ground shadow under lying body
        const fallRatio = Math.min(1, Math.abs(r.bodyPitch) / (Math.PI / 2));
        handle.shadow.scale.set(1 + fallRatio * 0.4, 1 + fallRatio * 1.15, 1);

        if (justHitGround) {
          this.spawnBurst(actor.x + r.offsetX, actor.y + 0.14, actor.z + r.offsetZ, 0xcab48c, 6, 2.2);
        }
      } else {
        handle.root.position.set(actor.x, actor.y, actor.z);
        anim.stridePhase += anim.smoothSpeed * 2.15 * dt;
        const pose = computeWalkPose(
          anim.smoothSpeed,
          actor.crouching,
          anim.stridePhase,
          this.animTime,
          actor.x * 0.7 + actor.z * 0.5
        );

        handle.body.position.set(pose.bodyX, pose.bodyY, 0);
        handle.body.rotation.set(0, 0, 0);
        handle.leftLeg.rotation.x = pose.leftLegPitch;
        handle.rightLeg.rotation.x = pose.rightLegPitch;
        handle.leftKnee.rotation.x = pose.leftKneePitch;
        handle.rightKnee.rotation.x = pose.rightKneePitch;

        const flinch = actor.hurtFlash > 0 ? Math.sin(this.animTime * 48) * 0.14 : 0;
        handle.torso.position.y = pose.torsoY;
        handle.torso.rotation.set(pose.torsoPitch, pose.torsoYaw + flinch, pose.torsoRoll);

        const clampedPitch = THREE.MathUtils.clamp(actor.pitch, -0.7, 0.7);
        const justShotKick = now - actor.lastShotAt < 90 ? 0.14 : 0;
        handle.weaponPivot.position.y = 0.46 + pose.weaponBobY;
        handle.weaponPivot.rotation.set(clampedPitch + justShotKick, 0, pose.weaponRoll);
        handle.head.rotation.x = clampedPitch * 0.55 - pose.torsoPitch * 0.5;
        handle.shadow.scale.set(actor.crouching ? 1.12 : 1, actor.crouching ? 1.12 : 1, 1);
      }

      handle.setHitFlash(actor.hurtFlash > 0);
      handle.muzzleFlash.visible = actor.alive && now - actor.lastShotAt < 65;
    }
  }

  private updateFXPools(dt: number) {
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.mesh.visible = false;
        else (t.mesh.material as THREE.LineBasicMaterial).opacity = t.life / t.maxLife;
      }
    }
    for (const p of this.particles) {
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
        } else {
          p.vy -= 14 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.mesh.scale.setScalar(Math.max(0.2, p.life / p.maxLife));
        }
      }
    }
    for (const s of this.shells) {
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) {
          s.mesh.visible = false;
        } else {
          s.vy -= 17 * dt;
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.mesh.rotation.x += s.rx * dt;
          s.mesh.rotation.y += s.ry * dt;
          if (s.mesh.position.y < 0.03) {
            s.mesh.position.y = 0.03;
            s.vy = -s.vy * 0.35;
            s.vx *= 0.6;
            s.vz *= 0.6;
          }
        }
      }
    }
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
  }

  private emitHud() {
    const p = this.getLocalPlayer();
    if (!p) return;
    const groundY = getGroundHeightAt(p.x, p.z, p.y);
    const spreadRad = calculateWeaponSpread({
      weaponId: p.activeWeapon,
      speed: Math.hypot(p.vx, p.vz),
      crouching: p.crouching,
      airborne: p.y > groundY + 0.08,
      scoped: this.scopeLevel > 0,
      recoilBloom: this.recoilBloom,
    });
    const site = isPointInBombSite(p.x, p.z);
    const canPlant = p.alive && p.team === 'T' && p.hasBomb && this.bomb.status === 'carried' && site !== null;
    const canDefuse =
      p.alive &&
      p.team === 'CT' &&
      this.bomb.status === 'planted' &&
      Math.hypot(this.bomb.x - p.x, this.bomb.z - p.z) <= 2.8;
    const canBuy = this.mode === 'deathmatch' || this.phase === 'buy' || this.phaseTimer > ROUND_LIVE_SEC - 25;

    const spec = this.getSpectateTarget();
    const aliveMateCount = p.alive
      ? 0
      : Array.from(this.actors.values()).filter((a) => a.team === p.team && a.alive && a.id !== p.id).length;

    this.callbacks.onHudUpdate({
      screen: this.screen,
      mode: this.mode,
      isOnline: this.isOnline,
      roomName: this.roomName,
      round: this.round,
      maxRounds: this.maxRounds,
      roundsToWin: this.roundsToWin,
      scoreCT: this.scoreCT,
      scoreT: this.scoreT,
      phase: this.phase,
      phaseTimer: Math.max(0, this.phaseTimer),
      winTeam: this.winTeam,
      winReason: this.winReason,
      player: { ...p, grenades: { ...p.grenades } },
      actors: Array.from(this.actors.values()).map((a) => ({ ...a })),
      bomb: { ...this.bomb },
      grenades: this.grenades.map((g) => ({ ...g })),
      killFeed: [...this.killFeed],
      announcement: this.announcement ? { text: this.announcement.text, tone: this.announcement.tone } : null,
      hitmarker: this.hitmarker ? { headshot: this.hitmarker.headshot, kill: this.hitmarker.kill, id: this.hitmarker.id } : null,
      damageFlash: this.damageFlash,
      flashBlind: this.flashBlind,
      scopeLevel: this.scopeLevel,
      adsActive: this.adsActive,
      spreadPx: Math.min(28, Math.round(spreadRad * (this.adsActive ? 190 : 320))),
      canPlant,
      canDefuse,
      canBuy,
      pointerLocked: this.pointerLocked,
      matchKills: p.kills,
      matchDeaths: p.deaths,
      matchHeadshots: p.headshots,
      inLocalBombSite: site,
      spectating: spec
        ? {
            id: spec.id,
            name: spec.name,
            hp: spec.hp,
            armor: spec.armor,
            weaponName: WEAPONS[spec.activeWeapon]?.shortName ?? spec.activeWeapon,
            team: spec.team,
            aliveCount: aliveMateCount,
          }
        : null,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.worldTextures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    void this._vec;
  }
}
