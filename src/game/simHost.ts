import {
  ActorState,
  BombState,
  BotDifficulty,
  BuyItemId,
  ClientMessage,
  GameMode,
  GrenadeEntity,
  KillFeedEntry,
  MatchSnapshot,
  RoomSummary,
  RoundPhase,
  ServerMessage,
  ShotEvent,
  Team,
  WeaponId,
} from './types';
import {
  BOMB_SITES,
  BOT_NAMES_CT,
  BOT_NAMES_T,
  MAP_BOXES,
  MAP_HALF_SIZE,
  SPAWN_POINTS,
  WAYPOINTS,
  getGroundHeightAt,
  isPointInBombSite,
} from './mapData';
import {
  calculateDamage,
  calculateRoundEconomy,
  getClosestMapHit,
  hasLineOfSight,
  rayHitPlayer,
  resolvePlayerAABB,
} from './ballistics';
import {
  EQUIPMENT,
  GRENADES,
  WEAPONS,
  canTeamBuy,
  getDefaultPistol,
} from './weapons';

void BOMB_SITES;

const BOMB_EXPLODE_SECONDS = 40;
const ROUND_LIVE_SECONDS = 115;
const ROUND_BUY_SECONDS = 8;
const ROUND_END_SECONDS = 4;

export interface SimClientSession {
  id: string;
  playerId: string | null;
  roomId: string | null;
  nickname: string;
}

interface BotBrain {
  targetWpId: string | null;
  retargetTimer: number;
  shootCooldown: number;
  burstLeft: number;
  strafeDir: number;
  strafeTimer: number;
  planting: boolean;
  defusing: boolean;
  lastEnemyId: string | null;
  acquireTimer: number;
}

export interface SimRoom {
  id: string;
  code?: string;
  name: string;
  mode: GameMode;
  difficulty: BotDifficulty;
  roundsToWin: number;
  maxRounds: number;
  round: number;
  phase: RoundPhase;
  phaseTimer: number;
  scoreCT: number;
  scoreT: number;
  lossStreakCT: number;
  lossStreakT: number;
  bombPlantedThisRound: boolean;
  winTeam?: Team;
  winReason?: string;
  actors: Map<string, ActorState>;
  botBrains: Map<string, BotBrain>;
  clients: Map<string, SimClientSession>;
  bomb: BombState;
  grenades: GrenadeEntity[];
  createdAt: number;
  isDefault: boolean;
  nextId: number;
  tickCount: number;
}

export interface SimHostCallbacks {
  sendToClient: (clientId: string, msg: ServerMessage) => void;
  broadcastRoom: (roomId: string, clientIds: string[], msg: ServerMessage) => void;
  onRoomsListChanged?: (rooms: RoomSummary[]) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

export class SimRoomManager {
  public readonly rooms = new Map<string, SimRoom>();
  public readonly clients = new Map<string, SimClientSession>();
  private readonly callbacks: SimHostCallbacks;
  private readonly source: 'ws' | 'p2p';
  private readonly respawnTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(callbacks: SimHostCallbacks, source: 'ws' | 'p2p' = 'ws') {
    this.callbacks = callbacks;
    this.source = source;
  }

  public dispose() {
    for (const t of this.respawnTimers) clearTimeout(t);
    this.respawnTimers.clear();
    this.rooms.clear();
    this.clients.clear();
  }

  public registerClient(clientId: string, nickname = 'Боец'): SimClientSession {
    const existing = this.clients.get(clientId);
    if (existing) return existing;
    const session: SimClientSession = {
      id: clientId,
      playerId: null,
      roomId: null,
      nickname: sanitizeText(nickname, 18, 'Боец'),
    };
    this.clients.set(clientId, session);
    return session;
  }

  public unregisterClient(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client) return;
    this.leaveCurrentRoom(clientId);
    this.clients.delete(clientId);
  }

  public createRoom(options: {
    id?: string;
    code?: string;
    name: string;
    mode: GameMode;
    difficulty: BotDifficulty;
    roundsToWin: number;
    isDefault?: boolean;
  }): SimRoom {
    const id = options.id ?? `room_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
    const room: SimRoom = {
      id,
      code: options.code,
      name: options.name,
      mode: options.mode,
      difficulty: options.difficulty,
      roundsToWin: clamp(options.roundsToWin, 3, 13),
      maxRounds: clamp(options.roundsToWin * 2 - 1, 5, 25),
      round: 1,
      phase: options.mode === 'deathmatch' ? 'live' : 'buy',
      phaseTimer: options.mode === 'deathmatch' ? 300 : ROUND_BUY_SECONDS,
      scoreCT: 0,
      scoreT: 0,
      lossStreakCT: 0,
      lossStreakT: 0,
      bombPlantedThisRound: false,
      actors: new Map(),
      botBrains: new Map(),
      clients: new Map(),
      bomb: {
        status: 'carried',
        carrierId: null,
        x: 0,
        y: 0,
        z: 0,
        plantTimeLeft: BOMB_EXPLODE_SECONDS,
        defusingBy: null,
        defuseProgress: 0,
        plantingBy: null,
        plantProgress: 0,
        site: null,
      },
      grenades: [],
      createdAt: Date.now(),
      isDefault: Boolean(options.isDefault),
      nextId: 0,
      tickCount: 0,
    };

    for (let i = 0; i < 5; i++) {
      const ct = this.createBotActor(room, 'CT', i, 800);
      room.actors.set(ct.id, ct);
      room.botBrains.set(ct.id, this.createBrain());
      const t = this.createBotActor(room, 'T', i, 800);
      room.actors.set(t.id, t);
      room.botBrains.set(t.id, this.createBrain());
    }

    this.assignRoundLoadouts(room, true);
    this.rooms.set(id, room);
    return room;
  }

  public getRoomSummaries(): RoomSummary[] {
    return Array.from(this.rooms.values()).map((r) => {
      const actors = Array.from(r.actors.values());
      const realPlayers = actors.filter((a) => !a.isBot).length;
      const botsCount = actors.filter((a) => a.isBot).length;
      return {
        id: r.id,
        name: r.name,
        mode: r.mode,
        difficulty: r.difficulty,
        round: r.round,
        scoreCT: r.scoreCT,
        scoreT: r.scoreT,
        realPlayers,
        maxPlayers: 10,
        botsCount,
        phase: r.phase,
        code: r.code,
        source: this.source,
      };
    });
  }

  public buildSnapshot(room: SimRoom): MatchSnapshot {
    return {
      roomId: room.id,
      roomName: room.name,
      mode: room.mode,
      round: room.round,
      maxRounds: room.maxRounds,
      roundsToWin: room.roundsToWin,
      phase: room.phase,
      phaseTimer: Math.max(0, Number(room.phaseTimer.toFixed(1))),
      scoreCT: room.scoreCT,
      scoreT: room.scoreT,
      winTeam: room.winTeam,
      winReason: room.winReason,
      actors: Array.from(room.actors.values()),
      bomb: { ...room.bomb },
      grenades: room.grenades.map((g) => ({ ...g })),
      serverTime: Date.now(),
    };
  }

  public joinRoom(
    clientId: string,
    roomId: string,
    nickname: string,
    preferredTeam: Team | 'auto'
  ): boolean {
    const client = this.registerClient(clientId, nickname);
    const room = this.rooms.get(roomId);
    if (!room) {
      this.callbacks.sendToClient(clientId, { type: 'error', message: 'Комната не найдена' });
      return false;
    }

    this.leaveCurrentRoom(clientId);

    const safeName = sanitizeText(nickname, 18, 'Боец');
    client.nickname = safeName;

    const realCT = Array.from(room.actors.values()).filter((a) => a.team === 'CT' && !a.isBot).length;
    const realT = Array.from(room.actors.values()).filter((a) => a.team === 'T' && !a.isBot).length;
    const team: Team = preferredTeam === 'auto' ? (realCT <= realT ? 'CT' : 'T') : preferredTeam;

    const botsOnTeam = Array.from(room.actors.values()).filter((a) => a.team === team && a.isBot);
    if (botsOnTeam.length === 0) {
      this.callbacks.sendToClient(clientId, {
        type: 'error',
        message: 'В этой команде нет свободных слотов (5/5 игроков)',
      });
      return false;
    }
    const replacedBot = botsOnTeam.find((b) => b.alive) ?? botsOnTeam[0];

    const playerId = `player_${Date.now().toString(36)}_${++room.nextId}`;
    const sp = SPAWN_POINTS[team][Math.floor(Math.random() * SPAWN_POINTS[team].length)];
    const pistol = getDefaultPistol(team);

    const actor: ActorState = {
      id: playerId,
      name: safeName,
      team,
      isBot: false,
      alive: replacedBot ? replacedBot.alive : true,
      x: replacedBot ? replacedBot.x : sp.x,
      y: replacedBot ? replacedBot.y : sp.y,
      z: replacedBot ? replacedBot.z : sp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: replacedBot ? replacedBot.yaw : sp.yaw,
      pitch: 0,
      crouching: false,
      hp: replacedBot && replacedBot.alive ? Math.max(80, replacedBot.hp) : 100,
      maxHp: 100,
      armor: replacedBot ? replacedBot.armor : 0,
      hasHelmet: replacedBot ? replacedBot.hasHelmet : false,
      hasDefuseKit: replacedBot ? replacedBot.hasDefuseKit : false,
      hasBomb: replacedBot ? replacedBot.hasBomb : false,
      money: replacedBot ? Math.max(800, replacedBot.money) : 800,
      activeWeapon: replacedBot?.primaryWeapon ?? pistol,
      primaryWeapon: replacedBot?.primaryWeapon ?? null,
      secondaryWeapon: pistol,
      grenades: replacedBot ? { ...replacedBot.grenades } : { he: 0, flash: 0, smoke: 0 },
      ammo: WEAPONS[replacedBot?.primaryWeapon ?? pistol].magSize,
      reserveAmmo: WEAPONS[replacedBot?.primaryWeapon ?? pistol].reserveAmmo,
      reloading: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      mvps: 0,
      ping: 18 + Math.floor(Math.random() * 24),
      flashedTimer: 0,
      lastShotAt: 0,
      hurtFlash: 0,
    };

    if (replacedBot) {
      if (room.bomb.carrierId === replacedBot.id) room.bomb.carrierId = playerId;
      room.actors.delete(replacedBot.id);
      room.botBrains.delete(replacedBot.id);
    }

    room.actors.set(playerId, actor);
    room.clients.set(playerId, client);
    client.roomId = room.id;
    client.playerId = playerId;

    this.callbacks.sendToClient(clientId, {
      type: 'joined_room',
      playerId,
      team,
      replacedBotName: replacedBot?.name ?? null,
      snapshot: this.buildSnapshot(room),
    });

    this.emitRoomBroadcast(room, {
      type: 'announcement',
      text: replacedBot
        ? `${safeName} вошёл за ${team} (вместо ${replacedBot.name})`
        : `${safeName} присоединился за ${team}`,
      tone: team === 'CT' ? 'ct' : 't',
    });

    return true;
  }

  public leaveCurrentRoom(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client || !client.roomId || !client.playerId) return;
    const room = this.rooms.get(client.roomId);
    if (!room) {
      client.roomId = null;
      client.playerId = null;
      return;
    }

    const existing = room.actors.get(client.playerId);
    if (existing) {
      const replacementBot = this.createBotActor(room, existing.team, 0, existing.money);
      replacementBot.x = existing.x;
      replacementBot.y = existing.y;
      replacementBot.z = existing.z;
      replacementBot.alive = existing.alive;
      replacementBot.hp = existing.hp;
      replacementBot.hasBomb = existing.hasBomb;
      if (room.bomb.carrierId === client.playerId) {
        room.bomb.carrierId = replacementBot.id;
      }
      room.actors.delete(client.playerId);
      room.actors.set(replacementBot.id, replacementBot);
      room.botBrains.set(replacementBot.id, this.createBrain(0.2));
      this.emitRoomBroadcast(room, {
        type: 'announcement',
        text: `${client.nickname} вышел — слот занял ${replacementBot.name}`,
        tone: 'neutral',
      });
    }

    room.clients.delete(client.playerId);
    client.roomId = null;
    client.playerId = null;
  }

  public handleClientMessage(clientId: string, msg: ClientMessage) {
    const client = this.registerClient(clientId);
    switch (msg.type) {
      case 'list_rooms':
        this.callbacks.sendToClient(clientId, {
          type: 'rooms_list',
          rooms: this.getRoomSummaries(),
        });
        return;

      case 'create_room': {
        const name = sanitizeText(msg.name, 26, 'Матч игроков');
        this.createRoom({
          name,
          mode: msg.mode === 'deathmatch' ? 'deathmatch' : 'competitive',
          difficulty: ['easy', 'normal', 'hard'].includes(msg.difficulty)
            ? msg.difficulty
            : 'normal',
          roundsToWin: clamp(Number(msg.roundsToWin) || 5, 3, 13),
        });
        const list = this.getRoomSummaries();
        this.callbacks.sendToClient(clientId, { type: 'rooms_list', rooms: list });
        this.callbacks.onRoomsListChanged?.(list);
        return;
      }

      case 'join_room':
        this.joinRoom(clientId, msg.roomId, msg.nickname, msg.preferredTeam);
        return;

      case 'leave_room':
        this.leaveCurrentRoom(clientId);
        this.callbacks.sendToClient(clientId, {
          type: 'rooms_list',
          rooms: this.getRoomSummaries(),
        });
        return;

      case 'player_state': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive) return;
        if (isFiniteNum(msg.x) && isFiniteNum(msg.y) && isFiniteNum(msg.z)) {
          actor.x = clamp(msg.x, -MAP_HALF_SIZE, MAP_HALF_SIZE);
          actor.y = clamp(msg.y, -1, 12);
          actor.z = clamp(msg.z, -MAP_HALF_SIZE, MAP_HALF_SIZE);
        }
        if (isFiniteNum(msg.vx)) actor.vx = msg.vx;
        if (isFiniteNum(msg.vy)) actor.vy = msg.vy;
        if (isFiniteNum(msg.vz)) actor.vz = msg.vz;
        if (isFiniteNum(msg.yaw)) actor.yaw = msg.yaw;
        if (isFiniteNum(msg.pitch)) actor.pitch = clamp(msg.pitch, -1.52, 1.52);
        actor.crouching = Boolean(msg.crouching);
        if (WEAPONS[msg.activeWeapon]) actor.activeWeapon = msg.activeWeapon;
        actor.activeSkinId = msg.activeSkinId;
        if (isFiniteNum(msg.ammo)) actor.ammo = msg.ammo;
        if (isFiniteNum(msg.reserveAmmo)) actor.reserveAmmo = msg.reserveAmmo;
        actor.reloading = Boolean(msg.reloading);
        return;
      }

      case 'player_shoot': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive) return;
        if (!WEAPONS[msg.weaponId]) return;
        if (
          !isFiniteNum(msg.ox) ||
          !isFiniteNum(msg.oy) ||
          !isFiniteNum(msg.oz) ||
          !isFiniteNum(msg.dx) ||
          !isFiniteNum(msg.dy) ||
          !isFiniteNum(msg.dz)
        ) {
          return;
        }
        this.performShot(room, actor, msg.weaponId, msg.ox, msg.oy, msg.oz, msg.dx, msg.dy, msg.dz);
        return;
      }

      case 'player_buy': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor) return;
        const res = this.handleBuy(room, actor, msg.itemId);
        this.callbacks.sendToClient(clientId, {
          type: 'buy_result',
          ok: res.ok,
          itemId: msg.itemId,
          reason: res.reason,
          money: actor.money,
        });
        return;
      }

      case 'player_throw_grenade': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive) return;
        if (!['he', 'flash', 'smoke'].includes(msg.grenadeType)) return;
        if (actor.grenades[msg.grenadeType] <= 0) return;
        actor.grenades[msg.grenadeType]--;
        room.grenades.push({
          id: `gren_${Date.now()}_${Math.random()}`,
          type: msg.grenadeType,
          ownerId: actor.id,
          ownerTeam: actor.team,
          x: msg.ox,
          y: msg.oy,
          z: msg.oz,
          vx: msg.vx,
          vy: msg.vy,
          vz: msg.vz,
          fuse: msg.grenadeType === 'flash' ? 1.45 : 1.75,
          detonated: false,
          smokeLeft: 0,
        });
        return;
      }

      case 'player_plant_state': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor || !actor.alive || !actor.hasBomb || room.bomb.status !== 'carried')
          return;
        const site = isPointInBombSite(actor.x, actor.z);
        if (msg.active && site) {
          room.bomb.plantingBy = actor.id;
          room.bomb.plantProgress += 0.08;
          if (room.bomb.plantProgress >= 1) {
            room.bomb.status = 'planted';
            room.bomb.site = site;
            room.bomb.x = actor.x;
            room.bomb.y = actor.y;
            room.bomb.z = actor.z;
            room.bomb.plantTimeLeft = BOMB_EXPLODE_SECONDS;
            room.bomb.plantingBy = null;
            room.bomb.plantProgress = 0;
            actor.hasBomb = false;
            room.bombPlantedThisRound = true;
            room.phase = 'planted';
            actor.money = Math.min(16000, actor.money + 300);
            this.emitRoomBroadcast(room, {
              type: 'announcement',
              text: `Бомба заложена на точке ${site}!`,
              tone: 't',
            });
          }
        } else if (room.bomb.plantingBy === actor.id) {
          room.bomb.plantingBy = null;
          room.bomb.plantProgress = 0;
        }
        return;
      }

      case 'player_defuse_state': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (
          !room ||
          !actor ||
          !actor.alive ||
          actor.team !== 'CT' ||
          room.bomb.status !== 'planted'
        ) {
          return;
        }
        const d = Math.hypot(room.bomb.x - actor.x, room.bomb.z - actor.z);
        if (msg.active && d <= 2.8) {
          room.bomb.defusingBy = actor.id;
          const step = actor.hasDefuseKit ? 0.04 : 0.02;
          room.bomb.defuseProgress += step;
          if (room.bomb.defuseProgress >= 1) {
            room.bomb.status = 'defused';
            room.bomb.defusingBy = null;
            actor.money = Math.min(16000, actor.money + 300);
            this.endRound(room, 'CT', 'bomb_defused');
          }
        } else if (room.bomb.defusingBy === actor.id) {
          room.bomb.defusingBy = null;
          room.bomb.defuseProgress = 0;
        }
        return;
      }

      case 'switch_team': {
        if (!client.roomId) return;
        this.joinRoom(clientId, client.roomId, client.nickname, msg.team);
        return;
      }

      case 'chat': {
        if (!client.roomId || !client.playerId) return;
        const room = this.rooms.get(client.roomId);
        const actor = room?.actors.get(client.playerId);
        if (!room || !actor) return;
        const text = sanitizeText(msg.text, 140);
        if (!text) return;
        this.emitRoomBroadcast(room, { type: 'chat', sender: actor.name, team: actor.team, text });
        return;
      }
    }
  }

  public tickAll(dt: number, now = Date.now(), emitSnapshots = true) {
    for (const room of this.rooms.values()) {
      if (room.clients.size > 0 || (room.isDefault && now % 3 === 0)) {
        this.tickRoom(room, dt, emitSnapshots);
      }
    }
  }

  public tickRoom(room: SimRoom, dt: number, emitSnapshots = true) {
    room.tickCount++;
    room.phaseTimer = Math.max(0, room.phaseTimer - dt);

    for (const a of room.actors.values()) {
      if (a.hurtFlash > 0) a.hurtFlash = Math.max(0, a.hurtFlash - dt);
    }

    if (room.phase === 'buy') {
      if (room.phaseTimer <= 0) {
        room.phase = 'live';
        room.phaseTimer = ROUND_LIVE_SECONDS;
      }
    } else if (room.phase === 'live' || room.phase === 'planted') {
      for (const a of room.actors.values()) {
        if (a.isBot) this.updateBotAI(room, a, dt);
      }
      this.updateGrenades(room, dt);

      if (room.mode === 'competitive') {
        const aliveCT = Array.from(room.actors.values()).filter((a) => a.team === 'CT' && a.alive).length;
        const aliveT = Array.from(room.actors.values()).filter((a) => a.team === 'T' && a.alive).length;

        if (room.bomb.status === 'planted') {
          room.bomb.plantTimeLeft -= dt;
          if (room.bomb.plantTimeLeft <= 0) {
            room.bomb.status = 'exploded';
            this.endRound(room, 'T', 'bomb_exploded');
          }
        } else if (aliveCT === 0) {
          this.endRound(room, 'T', 'elim');
        } else if (aliveT === 0) {
          this.endRound(room, 'CT', 'elim');
        } else if (room.phaseTimer <= 0) {
          this.endRound(room, 'CT', 'time');
        }
      } else if (room.phaseTimer <= 0) {
        room.phaseTimer = 300;
      }
    } else if (room.phase === 'round_end') {
      if (room.phaseTimer <= 0) {
        room.round++;
        room.phase = 'buy';
        room.phaseTimer = ROUND_BUY_SECONDS;
        room.winTeam = undefined;
        room.winReason = undefined;
        this.assignRoundLoadouts(
          room,
          room.round === 1 || room.round === Math.floor(room.maxRounds / 2) + 1
        );
      }
    } else if (room.phase === 'match_end') {
      if (room.phaseTimer <= 0) {
        room.round = 1;
        room.scoreCT = 0;
        room.scoreT = 0;
        room.lossStreakCT = 0;
        room.lossStreakT = 0;
        room.phase = 'buy';
        room.phaseTimer = ROUND_BUY_SECONDS;
        this.assignRoundLoadouts(room, true);
      }
    }

    if (emitSnapshots && room.clients.size > 0) {
      this.emitRoomBroadcast(room, { type: 'snapshot', snapshot: this.buildSnapshot(room) });
    }
  }

  private emitRoomBroadcast(room: SimRoom, msg: ServerMessage) {
    if (room.clients.size === 0) return;
    const clientIds = Array.from(room.clients.values()).map((c) => c.id);
    this.callbacks.broadcastRoom(room.id, clientIds, msg);
  }

  private createBrain(retargetTimer = Math.random() * 0.6): BotBrain {
    return {
      targetWpId: null,
      retargetTimer,
      shootCooldown: 0.6 + Math.random() * 0.5,
      burstLeft: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.2,
      planting: false,
      defusing: false,
      lastEnemyId: null,
      acquireTimer: 0.55,
    };
  }

  private pickBotName(room: SimRoom, team: Team): string {
    const pool = team === 'CT' ? BOT_NAMES_CT : BOT_NAMES_T;
    const used = new Set(Array.from(room.actors.values()).map((a) => a.name));
    for (const name of pool) {
      if (!used.has(name) && !used.has(`[Бот] ${name}`)) return `[Бот] ${name}`;
    }
    return `[Бот] ${pool[Math.floor(Math.random() * pool.length)]}-${Math.floor(Math.random() * 90 + 10)}`;
  }

  private createBotActor(room: SimRoom, team: Team, slotIndex: number, money = 800): ActorState {
    const id = `bot_${team.toLowerCase()}_${++room.nextId}`;
    const sp = SPAWN_POINTS[team][slotIndex % SPAWN_POINTS[team].length];
    const pistol = getDefaultPistol(team);
    const wDef = WEAPONS[pistol];
    return {
      id,
      name: this.pickBotName(room, team),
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
      armor: room.mode === 'deathmatch' ? 100 : 0,
      hasHelmet: room.mode === 'deathmatch',
      hasDefuseKit: false,
      hasBomb: false,
      money: room.mode === 'deathmatch' ? 16000 : money,
      activeWeapon: pistol,
      primaryWeapon: null,
      secondaryWeapon: pistol,
      grenades: { he: 0, flash: 0, smoke: 0 },
      ammo: wDef.magSize,
      reserveAmmo: wDef.reserveAmmo,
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
  }

  private assignRoundLoadouts(room: SimRoom, isPistolRound: boolean) {
    let ctIdx = 0;
    let tIdx = 0;
    const tList: ActorState[] = [];

    for (const actor of room.actors.values()) {
      actor.alive = true;
      actor.hp = 100;
      actor.crouching = false;
      actor.reloading = false;
      actor.flashedTimer = 0;
      actor.hurtFlash = 0;
      actor.hasBomb = false;

      const sp =
        actor.team === 'CT'
          ? SPAWN_POINTS.CT[ctIdx++ % SPAWN_POINTS.CT.length]
          : SPAWN_POINTS.T[tIdx++ % SPAWN_POINTS.T.length];
      actor.x = sp.x;
      actor.y = sp.y;
      actor.z = sp.z;
      actor.vx = 0;
      actor.vy = 0;
      actor.vz = 0;
      actor.yaw = sp.yaw;
      actor.pitch = 0;

      if (isPistolRound) {
        actor.money = room.mode === 'deathmatch' ? 16000 : 800;
        actor.primaryWeapon = null;
        actor.secondaryWeapon = getDefaultPistol(actor.team);
        actor.armor = room.mode === 'deathmatch' ? 100 : 0;
        actor.hasHelmet = room.mode === 'deathmatch';
        actor.hasDefuseKit = false;
        actor.grenades = { he: 0, flash: 0, smoke: 0 };
      }

      if (room.mode === 'deathmatch') {
        actor.primaryWeapon = actor.team === 'CT' ? 'm4a4' : 'ak47';
        actor.armor = 100;
        actor.hasHelmet = true;
      }

      if (actor.isBot && room.mode === 'competitive') {
        this.botAutoBuy(actor);
      }

      const equip = actor.primaryWeapon ?? actor.secondaryWeapon;
      actor.activeWeapon = equip;
      actor.ammo = WEAPONS[equip].magSize;
      actor.reserveAmmo = WEAPONS[equip].reserveAmmo;

      if (actor.team === 'T') tList.push(actor);
    }

    room.grenades = [];
    room.bombPlantedThisRound = false;
    room.bomb = {
      status: 'carried',
      carrierId: null,
      x: 0,
      y: 0,
      z: 0,
      plantTimeLeft: BOMB_EXPLODE_SECONDS,
      defusingBy: null,
      defuseProgress: 0,
      plantingBy: null,
      plantProgress: 0,
      site: null,
    };

    if (room.mode === 'competitive' && tList.length > 0) {
      const carrier = tList[Math.floor(Math.random() * tList.length)];
      carrier.hasBomb = true;
      room.bomb.carrierId = carrier.id;
    }
  }

  private botAutoBuy(actor: ActorState) {
    if (actor.money >= 1000 && (actor.armor < 85 || !actor.hasHelmet)) {
      actor.money -= 1000;
      actor.armor = 100;
      actor.hasHelmet = true;
    } else if (actor.money >= 650 && actor.armor < 60) {
      actor.money -= 650;
      actor.armor = 100;
    }
    if (!actor.primaryWeapon) {
      if (actor.team === 'T' && actor.money >= 2700) {
        actor.primaryWeapon = 'ak47';
        actor.money -= 2700;
      } else if (actor.team === 'CT' && actor.money >= 3000) {
        actor.primaryWeapon = 'm4a4';
        actor.money -= 3000;
      } else if (actor.team === 'CT' && actor.money >= 2050) {
        actor.primaryWeapon = 'famas';
        actor.money -= 2050;
      } else if (actor.money >= 1500) {
        actor.primaryWeapon = 'mp7';
        actor.money -= 1500;
      }
    }
    if (actor.team === 'CT' && !actor.hasDefuseKit && actor.money >= 400) {
      actor.hasDefuseKit = true;
      actor.money -= 400;
    }
    if (actor.money >= 300 && actor.grenades.he === 0 && Math.random() < 0.5) {
      actor.grenades.he = 1;
      actor.money -= 300;
    }
  }

  private endRound(
    room: SimRoom,
    winner: Team,
    reason: 'elim' | 'bomb_exploded' | 'bomb_defused' | 'time'
  ) {
    if (room.phase === 'round_end' || room.phase === 'match_end') return;

    room.phase = 'round_end';
    room.phaseTimer = ROUND_END_SECONDS;
    room.winTeam = winner;

    if (winner === 'CT') room.scoreCT++;
    else room.scoreT++;

    const reasonLabels: Record<typeof reason, string> = {
      elim: winner === 'CT' ? 'Террористы уничтожены' : 'Спецназ уничтожен',
      bomb_exploded: 'Бомба взорвалась',
      bomb_defused: 'Бомба обезврежена',
      time: 'Время раунда истекло',
    };
    room.winReason = reasonLabels[reason];

    const ctEco = calculateRoundEconomy({
      won: winner === 'CT',
      reason,
      lossStreak: room.lossStreakCT,
      plantedBomb: room.bombPlantedThisRound,
      team: 'CT',
    });
    const tEco = calculateRoundEconomy({
      won: winner === 'T',
      reason,
      lossStreak: room.lossStreakT,
      plantedBomb: room.bombPlantedThisRound,
      team: 'T',
    });
    room.lossStreakCT = ctEco.nextLossStreak;
    room.lossStreakT = tEco.nextLossStreak;

    for (const a of room.actors.values()) {
      const bonus = a.team === 'CT' ? ctEco.reward : tEco.reward;
      a.money = Math.min(16000, a.money + bonus);
    }

    this.emitRoomBroadcast(room, {
      type: 'announcement',
      text: `${winner === 'CT' ? 'Победа CT' : 'Победа T'} — ${room.winReason}`,
      tone: winner === 'CT' ? 'ct' : 't',
    });

    if (room.scoreCT >= room.roundsToWin || room.scoreT >= room.roundsToWin) {
      room.phase = 'match_end';
      room.phaseTimer = 7.0;
    }
  }

  private performShot(
    room: SimRoom,
    shooter: ActorState,
    weaponId: WeaponId,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number
  ) {
    if (!shooter.alive) return;
    const def = WEAPONS[weaponId];
    if (!def) return;

    const len = Math.hypot(dx, dy, dz) || 1;
    const ndx = dx / len;
    const ndy = dy / len;
    const ndz = dz / len;

    const maxDist = weaponId === 'knife' ? 2.4 : 110;
    const wallHit = getClosestMapHit(ox, oy, oz, ndx, ndy, ndz, MAP_BOXES, maxDist);
    let bestDist = wallHit ? Math.max(0, wallHit.distance - 0.14) : maxDist;
    let hitActor: ActorState | null = null;
    let hitZone: 'head' | 'chest' | 'stomach' | 'limb' = 'chest';

    for (const target of room.actors.values()) {
      if (!target.alive || target.id === shooter.id) continue;
      if (room.mode === 'competitive' && target.team === shooter.team) continue;

      if (shooter.isBot) {
        const targetCenterY = target.y + (target.crouching ? 0.72 : 1.05);
        if (!hasLineOfSight(ox, oy, oz, target.x, targetCenterY, target.z, MAP_BOXES)) {
          continue;
        }
      }

      const hit = rayHitPlayer(
        ox,
        oy,
        oz,
        ndx,
        ndy,
        ndz,
        target.x,
        target.y,
        target.z,
        target.crouching,
        bestDist
      );
      if (hit && hit.distance < bestDist) {
        bestDist = hit.distance;
        hitActor = target;
        hitZone = hit.zone;
      }
    }

    const tx = ox + ndx * bestDist;
    const ty = oy + ndy * bestDist;
    const tz = oz + ndz * bestDist;

    let damage = 0;
    let kill = false;
    let headshot = hitZone === 'head';

    if (hitActor) {
      if (shooter.isBot && !hitActor.isBot && hitZone === 'head') {
        hitZone = 'chest';
        headshot = false;
      }
      const res = calculateDamage({
        weaponId,
        hitZone,
        distanceMeters: bestDist,
        targetArmor: hitActor.armor,
        targetHasHelmet: hitActor.hasHelmet,
      });
      if (shooter.isBot && !hitActor.isBot) {
        damage = Math.min(24, Math.max(8, Math.round(res.hpDamage * 0.45)));
      } else if (shooter.isBot && hitActor.isBot) {
        damage = Math.min(34, Math.round(res.hpDamage * 0.72));
      } else {
        damage = res.hpDamage;
      }
      hitActor.hp = Math.max(0, hitActor.hp - damage);
      hitActor.armor = Math.max(
        0,
        hitActor.armor - Math.round(res.armorDamage * (shooter.isBot ? 0.6 : 1))
      );
      hitActor.hurtFlash = 0.25;

      if (hitActor.hp <= 0) {
        kill = true;
        hitActor.alive = false;
        hitActor.deaths++;
        shooter.kills++;
        if (headshot) shooter.headshots++;
        shooter.money = Math.min(16000, shooter.money + def.killReward);

        if (hitActor.hasBomb) {
          hitActor.hasBomb = false;
          room.bomb.status = 'dropped';
          room.bomb.carrierId = null;
          room.bomb.x = hitActor.x;
          room.bomb.y = getGroundHeightAt(hitActor.x, hitActor.z, hitActor.y);
          room.bomb.z = hitActor.z;
        }

        const entry: KillFeedEntry = {
          id: `kill_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
          killerName: shooter.name,
          killerTeam: shooter.team,
          victimName: hitActor.name,
          victimTeam: hitActor.team,
          weaponId,
          headshot,
          timestamp: Date.now(),
        };
        this.emitRoomBroadcast(room, { type: 'kill', entry });

        if (room.mode === 'deathmatch') {
          const deadActor = hitActor;
          const teamSpawns = SPAWN_POINTS[deadActor.team];
          const sp = teamSpawns[Math.floor(Math.random() * teamSpawns.length)];
          const timer = setTimeout(() => {
            this.respawnTimers.delete(timer);
            if (!room.actors.has(deadActor.id)) return;
            deadActor.alive = true;
            deadActor.hp = 100;
            deadActor.armor = 100;
            deadActor.hasHelmet = true;
            deadActor.x = sp.x;
            deadActor.y = sp.y;
            deadActor.z = sp.z;
            const w = deadActor.primaryWeapon ?? deadActor.secondaryWeapon;
            deadActor.ammo = WEAPONS[w].magSize;
          }, 2200);
          this.respawnTimers.add(timer);
        }
      }
    }

    shooter.lastShotAt = Date.now();
    const shotEvent: ShotEvent = {
      shooterId: shooter.id,
      weaponId,
      ox,
      oy,
      oz,
      tx,
      ty,
      tz,
      hitPlayerId: hitActor?.id,
      hitZone: hitActor ? hitZone : undefined,
      damage: hitActor ? damage : undefined,
      kill,
      headshot: hitActor ? headshot : undefined,
      isSurface: !hitActor && wallHit !== null,
      timestamp: Date.now(),
    };
    this.emitRoomBroadcast(room, { type: 'shot', event: shotEvent });
  }

  private handleBuy(
    room: SimRoom,
    actor: ActorState,
    itemId: BuyItemId
  ): { ok: boolean; reason?: string } {
    if (!actor.alive) return { ok: false, reason: 'Вы мертвы' };
    if (
      room.mode === 'competitive' &&
      room.phase !== 'buy' &&
      room.phaseTimer < ROUND_LIVE_SECONDS - 18
    ) {
      return { ok: false, reason: 'Время закупки истекло' };
    }

    if (itemId === 'kevlar' || itemId === 'helmet' || itemId === 'defusekit') {
      const eq = EQUIPMENT[itemId];
      if (eq.teamLock && eq.teamLock !== actor.team) {
        return { ok: false, reason: 'Недоступно вашей команде' };
      }
      if (actor.money < eq.price) return { ok: false, reason: 'Недостаточно денег' };
      if (itemId === 'kevlar') {
        if (actor.armor >= 100) return { ok: false, reason: 'Уже куплено' };
        actor.money -= eq.price;
        actor.armor = 100;
        return { ok: true };
      }
      if (itemId === 'helmet') {
        if (actor.armor >= 100 && actor.hasHelmet) return { ok: false, reason: 'Уже куплено' };
        actor.money -= actor.armor >= 100 ? 350 : eq.price;
        actor.armor = 100;
        actor.hasHelmet = true;
        return { ok: true };
      }
      if (itemId === 'defusekit') {
        if (actor.hasDefuseKit) return { ok: false, reason: 'Уже куплено' };
        actor.money -= eq.price;
        actor.hasDefuseKit = true;
        return { ok: true };
      }
    }

    if (itemId === 'he' || itemId === 'flash' || itemId === 'smoke') {
      const g = GRENADES[itemId];
      if (actor.money < g.price) return { ok: false, reason: 'Недостаточно денег' };
      if (actor.grenades[itemId] >= 1) return { ok: false, reason: 'Максимум 1 шт.' };
      actor.money -= g.price;
      actor.grenades[itemId]++;
      return { ok: true };
    }

    const wDef = WEAPONS[itemId as WeaponId];
    if (!wDef) return { ok: false, reason: 'Неизвестный предмет' };
    if (!canTeamBuy(wDef.id, actor.team)) return { ok: false, reason: 'Оружие другой команды' };
    if (actor.money < wDef.price) return { ok: false, reason: 'Недостаточно денег' };

    actor.money -= wDef.price;
    if (wDef.slot === 1) actor.primaryWeapon = wDef.id;
    if (wDef.slot === 2) actor.secondaryWeapon = wDef.id;
    actor.activeWeapon = wDef.id;
    actor.ammo = wDef.magSize;
    actor.reserveAmmo = wDef.reserveAmmo;
    actor.reloading = false;
    return { ok: true };
  }

  private updateBotAI(room: SimRoom, actor: ActorState, dt: number) {
    if (!actor.alive || !actor.isBot) return;
    let brain = room.botBrains.get(actor.id);
    if (!brain) {
      brain = this.createBrain(0);
      room.botBrains.set(actor.id, brain);
    }

    if (room.phase === 'buy') return;
    if (actor.flashedTimer > 0) {
      actor.flashedTimer = Math.max(0, actor.flashedTimer - dt);
      return;
    }

    const eyeY = actor.y + (actor.crouching ? 1.15 : 1.58);
    const diffAccuracy =
      room.difficulty === 'hard' ? 0.115 : room.difficulty === 'normal' ? 0.165 : 0.22;
    const diffReaction =
      room.difficulty === 'hard' ? 0.42 : room.difficulty === 'normal' ? 0.68 : 0.95;
    const acquireDelay =
      room.difficulty === 'hard' ? 0.38 : room.difficulty === 'normal' ? 0.62 : 0.88;

    let bestEnemy: ActorState | null = null;
    let bestEnemyDist = 42;
    for (const other of room.actors.values()) {
      if (!other.alive || other.team === actor.team) continue;
      const dist = Math.hypot(other.x - actor.x, other.z - actor.z);
      if (dist > bestEnemyDist) continue;
      const otherChestY = other.y + (other.crouching ? 0.72 : 1.05);
      if (hasLineOfSight(actor.x, eyeY, actor.z, other.x, otherChestY, other.z, MAP_BOXES)) {
        bestEnemyDist = dist;
        bestEnemy = other;
      }
    }

    if (bestEnemy) {
      if (brain.lastEnemyId !== bestEnemy.id) {
        brain.lastEnemyId = bestEnemy.id;
        brain.acquireTimer = acquireDelay + Math.random() * 0.28;
      }
      brain.acquireTimer = Math.max(0, brain.acquireTimer - dt);

      const dx = bestEnemy.x - actor.x;
      const dz = bestEnemy.z - actor.z;
      const targetChestY = bestEnemy.y + (bestEnemy.crouching ? 0.7 : 1.02);
      const dy = targetChestY - eyeY;
      actor.yaw = Math.atan2(-dx, -dz);
      actor.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.8, 0.8);

      brain.strafeTimer -= dt;
      if (brain.strafeTimer <= 0) {
        brain.strafeDir = -brain.strafeDir;
        brain.strafeTimer = 0.8 + Math.random() * 0.9;
      }
      const moveSpd = bestEnemyDist > 16 ? 1.9 : 2.8;
      const sx = Math.cos(actor.yaw) * brain.strafeDir * moveSpd * dt;
      const sz = -Math.sin(actor.yaw) * brain.strafeDir * moveSpd * dt;
      const col = resolvePlayerAABB(actor.x + sx, actor.y, actor.z + sz, 0.45, 1.78, MAP_BOXES);
      actor.x = col.x;
      actor.z = col.z;
      actor.y = getGroundHeightAt(actor.x, actor.z, actor.y);

      brain.shootCooldown -= dt;
      if (brain.acquireTimer <= 0 && brain.shootCooldown <= 0) {
        const wDef = WEAPONS[actor.activeWeapon] ?? WEAPONS.ak47;
        if (actor.ammo <= 0) {
          actor.ammo = wDef.magSize;
          brain.shootCooldown = wDef.reloadTime;
        } else {
          actor.ammo--;
          const fx = -Math.sin(actor.yaw) * Math.cos(actor.pitch);
          const fy = Math.sin(actor.pitch);
          const fz = -Math.cos(actor.yaw) * Math.cos(actor.pitch);
          const spread = bestEnemy.isBot ? diffAccuracy * 0.75 : diffAccuracy;
          const sdx = fx + (Math.random() - 0.5) * spread;
          const sdy = fy + (Math.random() - 0.5) * (spread * 0.85);
          const sdz = fz + (Math.random() - 0.5) * spread;
          this.performShot(room, actor, actor.activeWeapon, actor.x, eyeY, actor.z, sdx, sdy, sdz);
          brain.shootCooldown = Math.max(
            60 / wDef.rpm,
            diffReaction * (0.85 + Math.random() * 0.6)
          );
        }
      }
      return;
    } else {
      brain.lastEnemyId = null;
    }

    if (actor.team === 'T' && actor.hasBomb && room.bomb.status === 'carried') {
      const site = isPointInBombSite(actor.x, actor.z);
      if (site) {
        room.bomb.plantingBy = actor.id;
        room.bomb.plantProgress += dt / 3.0;
        if (room.bomb.plantProgress >= 1) {
          room.bomb.status = 'planted';
          room.bomb.site = site;
          room.bomb.x = actor.x;
          room.bomb.y = actor.y;
          room.bomb.z = actor.z;
          room.bomb.plantTimeLeft = BOMB_EXPLODE_SECONDS;
          room.bomb.plantingBy = null;
          room.bomb.plantProgress = 0;
          actor.hasBomb = false;
          room.bombPlantedThisRound = true;
          room.phase = 'planted';
          actor.money = Math.min(16000, actor.money + 300);
          this.emitRoomBroadcast(room, {
            type: 'announcement',
            text: `Бомба заложена на точке ${site}!`,
            tone: 't',
          });
        }
        return;
      }
    }

    if (actor.team === 'CT' && room.bomb.status === 'planted') {
      const dBomb = Math.hypot(room.bomb.x - actor.x, room.bomb.z - actor.z);
      if (dBomb < 2.4) {
        room.bomb.defusingBy = actor.id;
        const defuseSec = actor.hasDefuseKit ? 5 : 10;
        room.bomb.defuseProgress += dt / defuseSec;
        if (room.bomb.defuseProgress >= 1) {
          room.bomb.status = 'defused';
          room.bomb.defusingBy = null;
          actor.money = Math.min(16000, actor.money + 300);
          this.endRound(room, 'CT', 'bomb_defused');
        }
        return;
      }
    }

    brain.retargetTimer -= dt;
    let targetWp = WAYPOINTS.find((w) => w.id === brain!.targetWpId) ?? null;

    if (
      !targetWp ||
      brain.retargetTimer <= 0 ||
      Math.hypot(targetWp.x - actor.x, targetWp.z - actor.z) < 2.2
    ) {
      brain.retargetTimer = 2.5 + Math.random() * 2.0;
      if (room.bomb.status === 'planted') {
        const targetSiteId = room.bomb.site === 'A' ? 'a_site' : 'b_site';
        targetWp = WAYPOINTS.find((w) => w.id === targetSiteId) ?? WAYPOINTS[0];
      } else if (actor.team === 'T' && actor.hasBomb) {
        const targetSiteId = Math.random() < 0.5 ? 'a_site' : 'b_site';
        const goal = WAYPOINTS.find((w) => w.id === targetSiteId)!;
        targetWp = this.findNextWaypoint(actor.x, actor.z, goal.id);
      } else {
        const goalPool =
          actor.team === 'CT'
            ? ['a_site', 'b_site', 'mid_north', 'a_conn', 'b_conn']
            : ['a_site', 'b_site', 'mid_south', 'a_long_n', 'b_tun_n'];
        const goalId = goalPool[Math.floor(Math.random() * goalPool.length)];
        targetWp = this.findNextWaypoint(actor.x, actor.z, goalId);
      }
      brain.targetWpId = targetWp?.id ?? null;
    }

    if (targetWp) {
      const dx = targetWp.x - actor.x;
      const dz = targetWp.z - actor.z;
      const dist = Math.hypot(dx, dz) || 1;
      const speed = 4.6;
      const nx = actor.x + (dx / dist) * speed * dt;
      const nz = actor.z + (dz / dist) * speed * dt;
      const col = resolvePlayerAABB(nx, actor.y, nz, 0.45, 1.78, MAP_BOXES);
      actor.x = clamp(col.x, -MAP_HALF_SIZE + 1.5, MAP_HALF_SIZE - 1.5);
      actor.z = clamp(col.z, -MAP_HALF_SIZE + 1.5, MAP_HALF_SIZE - 1.5);
      actor.y = getGroundHeightAt(actor.x, actor.z, actor.y);
      actor.yaw = Math.atan2(-dx, -dz);
      actor.pitch = 0;
    }
  }

  private findNextWaypoint(x: number, z: number, goalId: string) {
    let closest = WAYPOINTS[0];
    let minD = Infinity;
    for (const w of WAYPOINTS) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d < minD) {
        minD = d;
        closest = w;
      }
    }
    if (closest.id === goalId) return closest;
    const goal = WAYPOINTS.find((w) => w.id === goalId);
    if (!goal) return closest;
    let best = closest;
    let bestD = Infinity;
    for (const nid of closest.neighbors) {
      const n = WAYPOINTS.find((w) => w.id === nid);
      if (!n) continue;
      const d = Math.hypot(n.x - goal.x, n.z - goal.z);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  private updateGrenades(room: SimRoom, dt: number) {
    for (let i = room.grenades.length - 1; i >= 0; i--) {
      const g = room.grenades[i];
      if (!g.detonated) {
        g.vy -= 18 * dt;
        const nx = g.x + g.vx * dt;
        const nz = g.z + g.vz * dt;
        const col = resolvePlayerAABB(nx, g.y, nz, 0.2, 0.3, MAP_BOXES);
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
          g.vy = -g.vy * 0.4;
          g.vx *= 0.62;
          g.vz *= 0.62;
        }

        g.fuse -= dt;
        if (g.fuse <= 0) {
          g.detonated = true;
          this.emitRoomBroadcast(room, {
            type: 'grenade_explode',
            grenadeId: g.id,
            grenadeType: g.type,
            x: g.x,
            y: g.y,
            z: g.z,
          });

          if (g.type === 'he') {
            for (const a of room.actors.values()) {
              if (!a.alive) continue;
              const d = Math.hypot(a.x - g.x, a.y + 1 - g.y, a.z - g.z);
              if (d < 9.5) {
                const dmg = Math.round((1 - d / 9.5) * 98);
                a.hp = Math.max(0, a.hp - dmg);
                a.hurtFlash = 0.35;
                if (a.hp <= 0) {
                  a.alive = false;
                  a.deaths++;
                  const owner = room.actors.get(g.ownerId);
                  if (owner && owner.team !== a.team) {
                    owner.kills++;
                    owner.money = Math.min(16000, owner.money + 300);
                  }
                  this.emitRoomBroadcast(room, {
                    type: 'kill',
                    entry: {
                      id: `kill_he_${Date.now()}_${Math.random()}`,
                      killerName: owner?.name ?? 'Граната',
                      killerTeam: g.ownerTeam,
                      victimName: a.name,
                      victimTeam: a.team,
                      weaponId: 'he',
                      headshot: false,
                      timestamp: Date.now(),
                    },
                  });
                }
              }
            }
          } else if (g.type === 'flash') {
            for (const a of room.actors.values()) {
              if (!a.alive) continue;
              const d = Math.hypot(a.x - g.x, a.z - g.z);
              if (d < 20 && hasLineOfSight(a.x, a.y + 1.5, a.z, g.x, g.y + 0.3, g.z, MAP_BOXES)) {
                a.flashedTimer = clamp(3.2 * (1 - d / 24), 0.7, 3.2);
              }
            }
          } else if (g.type === 'smoke') {
            g.smokeLeft = 14;
          }
        }
      } else if (g.type === 'smoke') {
        g.smokeLeft -= dt;
        if (g.smokeLeft <= 0) room.grenades.splice(i, 1);
      } else {
        room.grenades.splice(i, 1);
      }
    }
  }
}
