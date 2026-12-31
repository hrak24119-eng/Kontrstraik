import mqtt, { MqttClient } from 'mqtt';
import { SimRoomManager } from './simHost';
import {
  BotDifficulty,
  ClientMessage,
  GameMode,
  RoomSummary,
  ServerMessage,
  Team,
} from './types';
import { WsConnectionStatus } from './wsUrl';

const MQTT_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];
const TOPIC_PREFIX = 'strikepoint_fps_v1';
const ROOM_TTL_MS = 12000;

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface OnlineRoomListing extends RoomSummary {
  ts: number;
  hostId: string;
  slotKey?: string;
}

type ToHostPacket =
  | {
      kind: 'join_req';
      clientId: string;
      nickname: string;
      preferredTeam: Team | 'auto';
      offer?: RTCSessionDescriptionInit;
    }
  | { kind: 'rtc_ice'; clientId: string; candidate: RTCIceCandidateInit }
  | { kind: 'msg'; clientId: string; msg: ClientMessage }
  | { kind: 'leave'; clientId: string };

type ToClientPacket =
  | { kind: 'rtc_answer'; answer: RTCSessionDescriptionInit }
  | { kind: 'rtc_ice'; candidate: RTCIceCandidateInit }
  | { kind: 'server_msg'; msg: ServerMessage };

interface HostPeerLink {
  clientId: string;
  pc?: RTCPeerConnection;
  dc?: RTCDataChannel;
  dcOpen: boolean;
  lastSeen: number;
}

export interface P2PNetworkCallbacks {
  onStatus: (status: WsConnectionStatus) => void;
  onRoomsChange: (rooms: RoomSummary[]) => void;
  onServerMessage: (msg: ServerMessage) => void;
  onRoomCodeChange?: (code: string | null) => void;
  onError?: (err: string) => void;
}

export class P2PNetworkService {
  public readonly selfClientId = `p2p_${Date.now().toString(36)}_${Math.floor(Math.random() * 99999)}`;
  private readonly callbacks: P2PNetworkCallbacks;

  private client: MqttClient | null = null;
  private brokerIndex = 0;
  private disposed = false;
  private status: WsConnectionStatus = 'offline';
  private brokerSwitchTimer = 0;

  // Discovered live rooms from lobby
  private remoteListings = new Map<string, OnlineRoomListing>();
  private cleanupTimer = 0;

  // Hosting state
  private hostMgr: SimRoomManager | null = null;
  private hostRoomId: string | null = null;
  private hostRoomCode: string | null = null;
  private hostSlotKey: string | undefined;
  private hostTickTimer = 0;
  private hostAnnounceTimer = 0;
  private hostPeers = new Map<string, HostPeerLink>();
  private mqttBcastDivisor = 0;

  // Client-joined-remote state
  private joinedRemoteRoomId: string | null = null;
  private joinedRemoteCode: string | null = null;
  private clientPc: RTCPeerConnection | null = null;
  private clientDc: RTCDataChannel | null = null;
  private clientDcOpen = false;
  private joinTimeoutTimer = 0;

  constructor(callbacks: P2PNetworkCallbacks) {
    this.callbacks = callbacks;
  }

  public getStatus(): WsConnectionStatus {
    return this.status;
  }

  public getActiveRoomCode(): string | null {
    return this.hostRoomCode ?? this.joinedRemoteCode;
  }

  public isActiveInRoom(): boolean {
    return Boolean(this.hostRoomId || this.joinedRemoteRoomId);
  }

  public isHosting(): boolean {
    return Boolean(this.hostRoomId);
  }

  public getRooms(): RoomSummary[] {
    const now = Date.now();
    const list: RoomSummary[] = [];
    for (const [id, r] of this.remoteListings) {
      if (now - r.ts > ROOM_TTL_MS) {
        this.remoteListings.delete(id);
        continue;
      }
      list.push(r);
    }
    if (this.hostMgr) {
      for (const own of this.hostMgr.getRoomSummaries()) {
        if (!list.some((r) => r.id === own.id)) {
          list.unshift(own);
        }
      }
    }
    return list;
  }

  public findRoomByCode(rawCode: string): RoomSummary | undefined {
    const code = rawCode.trim().toUpperCase();
    if (!code) return undefined;
    return this.getRooms().find((r) => r.code?.toUpperCase() === code);
  }

  public findRoomBySlot(slotKey: string): RoomSummary | undefined {
    for (const r of this.remoteListings.values()) {
      if (r.slotKey === slotKey && Date.now() - r.ts <= ROOM_TTL_MS) {
        return r;
      }
    }
    return undefined;
  }

  public start() {
    if (this.disposed) return;
    this.connectBroker(0);
    window.clearInterval(this.cleanupTimer);
    this.cleanupTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, r] of this.remoteListings) {
        if (now - r.ts > ROOM_TTL_MS) {
          this.remoteListings.delete(id);
          changed = true;
        }
      }
      if (changed) this.callbacks.onRoomsChange(this.getRooms());
    }, 3500);
  }

  public dispose() {
    this.disposed = true;
    this.leaveActiveRoom();
    window.clearInterval(this.cleanupTimer);
    window.clearTimeout(this.brokerSwitchTimer);
    this.closeMqttClient();
  }

  private setStatus(next: WsConnectionStatus) {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatus(next);
  }

  private closeMqttClient() {
    if (this.client) {
      try {
        this.client.removeAllListeners();
        this.client.end(true);
      } catch {
        // Ignore cleanup errors
      }
      this.client = null;
    }
  }

  private connectBroker(idx: number) {
    if (this.disposed) return;
    this.brokerIndex = idx % MQTT_BROKERS.length;
    const brokerUrl = MQTT_BROKERS[this.brokerIndex];

    this.closeMqttClient();
    window.clearTimeout(this.brokerSwitchTimer);
    this.setStatus('connecting');

    let c: MqttClient;
    try {
      c = mqtt.connect(brokerUrl, {
        clientId: this.selfClientId,
        clean: true,
        connectTimeout: 4500,
        reconnectPeriod: 0,
        keepalive: 25,
      });
    } catch {
      this.scheduleNextBroker();
      return;
    }
    this.client = c;

    this.brokerSwitchTimer = window.setTimeout(() => {
      if (!this.disposed && this.client === c && !c.connected) {
        this.scheduleNextBroker();
      }
    }, 4500);

    c.on('connect', () => {
      if (this.disposed || this.client !== c) return;
      window.clearTimeout(this.brokerSwitchTimer);
      this.setStatus('connected');
      c.subscribe(`${TOPIC_PREFIX}/lobby/+`, { qos: 0 });
      if (this.hostRoomId) {
        c.subscribe(`${TOPIC_PREFIX}/room/${this.hostRoomId}/to-host`, { qos: 0 });
        this.publishHostListing();
      } else if (this.joinedRemoteRoomId) {
        c.subscribe(`${TOPIC_PREFIX}/room/${this.joinedRemoteRoomId}/to-client/${this.selfClientId}`, { qos: 0 });
        c.subscribe(`${TOPIC_PREFIX}/room/${this.joinedRemoteRoomId}/bcast`, { qos: 0 });
      }
    });

    c.on('message', (topic, payload) => {
      if (this.disposed || this.client !== c) return;
      this.handleMqttMessage(topic, payload.toString());
    });

    c.on('error', () => {
      if (this.disposed || this.client !== c) return;
      window.clearTimeout(this.brokerSwitchTimer);
      this.scheduleNextBroker();
    });

    c.on('close', () => {
      if (this.disposed || this.client !== c) return;
      window.clearTimeout(this.brokerSwitchTimer);
      this.setStatus('offline');
      this.brokerSwitchTimer = window.setTimeout(() => {
        if (!this.disposed) this.connectBroker(this.brokerIndex);
      }, 2500);
    });
  }

  private scheduleNextBroker() {
    window.clearTimeout(this.brokerSwitchTimer);
    if (this.disposed) return;
    if (this.brokerIndex + 1 < MQTT_BROKERS.length) {
      this.connectBroker(this.brokerIndex + 1);
    } else {
      this.setStatus('offline');
      this.brokerSwitchTimer = window.setTimeout(() => {
        if (!this.disposed) this.connectBroker(0);
      }, 5000);
    }
  }

  private publishTopic(topic: string, data: unknown) {
    if (!this.client?.connected) return;
    try {
      this.client.publish(topic, typeof data === 'string' ? data : JSON.stringify(data), { qos: 0 });
    } catch {
      // Ignore transient publish failure
    }
  }

  private handleMqttMessage(topic: string, raw: string) {
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      return;
    }

    if (topic.startsWith(`${TOPIC_PREFIX}/lobby/`)) {
      const roomId = topic.slice(`${TOPIC_PREFIX}/lobby/`.length);
      if (!parsed || !parsed.id || parsed.removed) {
        if (this.remoteListings.delete(roomId)) {
          this.callbacks.onRoomsChange(this.getRooms());
        }
        return;
      }
      const listing = parsed as unknown as OnlineRoomListing;
      if (listing.hostId === this.selfClientId) return; // Own hosted room handled locally
      this.remoteListings.set(roomId, { ...listing, source: 'p2p', ts: Date.now() });
      this.callbacks.onRoomsChange(this.getRooms());
      return;
    }

    if (this.hostRoomId && topic === `${TOPIC_PREFIX}/room/${this.hostRoomId}/to-host` && parsed) {
      this.handleHostPacket(parsed as unknown as ToHostPacket);
      return;
    }

    if (
      this.joinedRemoteRoomId &&
      topic === `${TOPIC_PREFIX}/room/${this.joinedRemoteRoomId}/to-client/${this.selfClientId}` &&
      parsed
    ) {
      this.handleRemoteClientPacket(parsed as unknown as ToClientPacket);
      return;
    }

    if (
      this.joinedRemoteRoomId &&
      topic === `${TOPIC_PREFIX}/room/${this.joinedRemoteRoomId}/bcast` &&
      parsed
    ) {
      // Skip MQTT broadcast snapshot if faster direct WebRTC DataChannel is open
      const msg = (parsed as { msg?: ServerMessage }).msg;
      if (msg) {
        if (msg.type === 'snapshot' && this.clientDcOpen) return;
        this.callbacks.onServerMessage(msg);
      }
    }
  }

  // =========================================================================
  // HOST MODE (Authoritative 20Hz simulation right inside the device!)
  // =========================================================================
  public hostRoom(options: {
    name: string;
    mode: GameMode;
    difficulty: BotDifficulty;
    roundsToWin: number;
    nickname: string;
    preferredTeam: Team | 'auto';
    slotKey?: string;
  }) {
    this.leaveActiveRoom();

    const roomId = `p2p_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
    const code = String(1000 + Math.floor(Math.random() * 9000));
    this.hostRoomId = roomId;
    this.hostRoomCode = code;
    this.hostSlotKey = options.slotKey;
    this.callbacks.onRoomCodeChange?.(code);

    const mgr = new SimRoomManager(
      {
        sendToClient: (clientId, msg) => {
          if (clientId === this.selfClientId) {
            this.callbacks.onServerMessage(msg);
            return;
          }
          const peer = this.hostPeers.get(clientId);
          if (peer?.dcOpen && peer.dc?.readyState === 'open') {
            try {
              peer.dc.send(JSON.stringify(msg));
              return;
            } catch {
              peer.dcOpen = false;
            }
          }
          this.publishTopic(`${TOPIC_PREFIX}/room/${roomId}/to-client/${clientId}`, {
            kind: 'server_msg',
            msg,
          } satisfies ToClientPacket);
        },
        broadcastRoom: (_rId, clientIds, msg) => {
          const payload = JSON.stringify(msg);
          let needsMqttRelay = false;

          for (const cid of clientIds) {
            if (cid === this.selfClientId) {
              this.callbacks.onServerMessage(msg);
              continue;
            }
            const peer = this.hostPeers.get(cid);
            if (peer?.dcOpen && peer.dc?.readyState === 'open') {
              try {
                peer.dc.send(payload);
              } catch {
                peer.dcOpen = false;
                needsMqttRelay = true;
              }
            } else {
              needsMqttRelay = true;
            }
          }

          // Fallback delivery via MQTT WSS for mobile CGNAT peers whose WebRTC DC is blocked
          if (needsMqttRelay && this.client?.connected) {
            if (msg.type === 'snapshot' && this.mqttBcastDivisor % 3 !== 0) {
              return; // 7Hz MQTT fallback for snapshots; 20Hz over WebRTC!
            }
            this.publishTopic(`${TOPIC_PREFIX}/room/${roomId}/bcast`, { msg });
          }
        },
      },
      'p2p'
    );
    this.hostMgr = mgr;

    mgr.createRoom({
      id: roomId,
      code,
      name: options.name,
      mode: options.mode,
      difficulty: options.difficulty,
      roundsToWin: options.roundsToWin,
      isDefault: false,
    });

    if (this.client?.connected) {
      this.client.subscribe(`${TOPIC_PREFIX}/room/${roomId}/to-host`, { qos: 0 });
    }

    mgr.joinRoom(this.selfClientId, roomId, options.nickname || 'Боец', options.preferredTeam);

    // Run 20Hz simulation loop on host
    let lastTick = Date.now();
    this.mqttBcastDivisor = 0;
    this.hostTickTimer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;
      this.mqttBcastDivisor++;
      mgr.tickAll(dt, now, true);

      // Evict disconnected peers silent for >18s
      for (const [pid, link] of this.hostPeers) {
        if (now - link.lastSeen > 18000) {
          this.cleanupHostPeer(pid);
        }
      }
    }, 50);

    this.publishHostListing();
    this.hostAnnounceTimer = window.setInterval(() => this.publishHostListing(), 3500);
    this.callbacks.onRoomsChange(this.getRooms());
  }

  private publishHostListing() {
    if (!this.hostMgr || !this.hostRoomId || !this.client?.connected) return;
    const summary = this.hostMgr.getRoomSummaries()[0];
    if (!summary) return;
    const listing: OnlineRoomListing = {
      ...summary,
      source: 'p2p',
      code: this.hostRoomCode ?? summary.code,
      hostId: this.selfClientId,
      slotKey: this.hostSlotKey,
      ts: Date.now(),
    };
    this.publishTopic(`${TOPIC_PREFIX}/lobby/${this.hostRoomId}`, listing);
  }

  private cleanupHostPeer(clientId: string) {
    const link = this.hostPeers.get(clientId);
    if (link) {
      try {
        link.dc?.close();
        link.pc?.close();
      } catch {
        // Ignore close errors
      }
      this.hostPeers.delete(clientId);
    }
    this.hostMgr?.unregisterClient(clientId);
  }

  private async handleHostPacket(packet: ToHostPacket) {
    if (!this.hostMgr || !this.hostRoomId) return;
    const roomId = this.hostRoomId;

    if (packet.kind === 'join_req') {
      const cid = packet.clientId;
      this.cleanupHostPeer(cid);
      const link: HostPeerLink = {
        clientId: cid,
        dcOpen: false,
        lastSeen: Date.now(),
      };
      this.hostPeers.set(cid, link);

      // Immediately let client join via MQTT so gameplay begins in <300ms even on 4G NAT
      this.hostMgr.joinRoom(cid, roomId, packet.nickname, packet.preferredTeam);
      this.publishHostListing();

      // Simultaneously negotiate fast direct WebRTC DataChannel
      if (packet.offer && typeof RTCPeerConnection !== 'undefined') {
        try {
          const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
          link.pc = pc;
          pc.ondatachannel = (ev) => {
            const dc = ev.channel;
            link.dc = dc;
            dc.onopen = () => {
              link.dcOpen = true;
            };
            dc.onclose = () => {
              link.dcOpen = false;
            };
            dc.onmessage = (mev) => {
              link.lastSeen = Date.now();
              try {
                const msg = JSON.parse(String(mev.data)) as ClientMessage;
                this.hostMgr?.handleClientMessage(cid, msg);
              } catch {
                // Ignore invalid DC frame
              }
            };
          };
          pc.onicecandidate = (ev) => {
            if (ev.candidate) {
              this.publishTopic(`${TOPIC_PREFIX}/room/${roomId}/to-client/${cid}`, {
                kind: 'rtc_ice',
                candidate: ev.candidate.toJSON(),
              } satisfies ToClientPacket);
            }
          };
          await pc.setRemoteDescription(packet.offer);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.publishTopic(`${TOPIC_PREFIX}/room/${roomId}/to-client/${cid}`, {
            kind: 'rtc_answer',
            answer: { type: answer.type, sdp: answer.sdp },
          } satisfies ToClientPacket);
        } catch {
          // MQTT fallback remains active automatically
        }
      }
      return;
    }

    const link = this.hostPeers.get(packet.clientId);
    if (link) link.lastSeen = Date.now();

    if (packet.kind === 'rtc_ice' && link?.pc && packet.candidate) {
      link.pc.addIceCandidate(packet.candidate).catch(() => {});
      return;
    }

    if (packet.kind === 'msg') {
      this.hostMgr.handleClientMessage(packet.clientId, packet.msg);
      return;
    }

    if (packet.kind === 'leave') {
      this.cleanupHostPeer(packet.clientId);
      this.publishHostListing();
    }
  }

  // =========================================================================
  // CLIENT MODE (Joins another player's P2P room via WebRTC + MQTT fail-safe)
  // =========================================================================
  public async joinRemoteRoom(
    room: RoomSummary,
    nickname: string,
    preferredTeam: Team | 'auto'
  ) {
    this.leaveActiveRoom();

    if (!this.client?.connected) {
      this.callbacks.onError?.('Нет подключения к онлайн-сети. Проверьте интернет или используйте локальных ботов.');
      return;
    }

    this.joinedRemoteRoomId = room.id;
    this.joinedRemoteCode = room.code ?? null;
    this.callbacks.onRoomCodeChange?.(this.joinedRemoteCode);

    const toClientTopic = `${TOPIC_PREFIX}/room/${room.id}/to-client/${this.selfClientId}`;
    const bcastTopic = `${TOPIC_PREFIX}/room/${room.id}/bcast`;
    this.client.subscribe([toClientTopic, bcastTopic], { qos: 0 });

    let offer: RTCSessionDescriptionInit | undefined;
    if (typeof RTCPeerConnection !== 'undefined') {
      try {
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        this.clientPc = pc;
        const dc = pc.createDataChannel('game', { ordered: true });
        this.clientDc = dc;
        dc.onopen = () => {
          this.clientDcOpen = true;
        };
        dc.onclose = () => {
          this.clientDcOpen = false;
        };
        dc.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as ServerMessage;
            if (msg.type === 'joined_room') {
              window.clearTimeout(this.joinTimeoutTimer);
            }
            this.callbacks.onServerMessage(msg);
          } catch {
            // Ignore malformed DC packet
          }
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate && this.joinedRemoteRoomId) {
            this.publishTopic(`${TOPIC_PREFIX}/room/${this.joinedRemoteRoomId}/to-host`, {
              kind: 'rtc_ice',
              clientId: this.selfClientId,
              candidate: ev.candidate.toJSON(),
            } satisfies ToHostPacket);
          }
        };
        const created = await pc.createOffer();
        await pc.setLocalDescription(created);
        offer = { type: created.type, sdp: created.sdp };
      } catch {
        // Proceed with MQTT relay seamlessly
      }
    }

    this.joinTimeoutTimer = window.setTimeout(() => {
      if (this.joinedRemoteRoomId === room.id) {
        this.leaveActiveRoom();
        this.callbacks.onError?.('Комната не ответила (возможно, хост уже вышел). Создайте свою комнату!');
      }
    }, 5500);

    this.publishTopic(`${TOPIC_PREFIX}/room/${room.id}/to-host`, {
      kind: 'join_req',
      clientId: this.selfClientId,
      nickname: nickname || 'Боец',
      preferredTeam,
      offer,
    } satisfies ToHostPacket);
  }

  private handleRemoteClientPacket(packet: ToClientPacket) {
    if (packet.kind === 'rtc_answer' && this.clientPc) {
      this.clientPc.setRemoteDescription(packet.answer).catch(() => {});
      return;
    }
    if (packet.kind === 'rtc_ice' && this.clientPc && packet.candidate) {
      this.clientPc.addIceCandidate(packet.candidate).catch(() => {});
      return;
    }
    if (packet.kind === 'server_msg') {
      if (packet.msg.type === 'joined_room') {
        window.clearTimeout(this.joinTimeoutTimer);
      }
      this.callbacks.onServerMessage(packet.msg);
    }
  }

  public sendGameMessage(msg: ClientMessage) {
    if (this.hostMgr && this.hostRoomId) {
      this.hostMgr.handleClientMessage(this.selfClientId, msg);
      return;
    }
    if (this.joinedRemoteRoomId) {
      if (this.clientDcOpen && this.clientDc?.readyState === 'open') {
        try {
          this.clientDc.send(JSON.stringify(msg));
          return;
        } catch {
          this.clientDcOpen = false;
        }
      }
      this.publishTopic(`${TOPIC_PREFIX}/room/${this.joinedRemoteRoomId}/to-host`, {
        kind: 'msg',
        clientId: this.selfClientId,
        msg,
      } satisfies ToHostPacket);
    }
  }

  public leaveActiveRoom() {
    window.clearTimeout(this.joinTimeoutTimer);

    if (this.hostRoomId) {
      const rid = this.hostRoomId;
      window.clearInterval(this.hostTickTimer);
      window.clearInterval(this.hostAnnounceTimer);
      if (this.client?.connected) {
        this.publishTopic(`${TOPIC_PREFIX}/lobby/${rid}`, { id: rid, removed: true });
        this.client.unsubscribe(`${TOPIC_PREFIX}/room/${rid}/to-host`);
      }
      for (const cid of Array.from(this.hostPeers.keys())) {
        this.cleanupHostPeer(cid);
      }
      this.hostMgr?.dispose();
      this.hostMgr = null;
      this.hostRoomId = null;
      this.hostRoomCode = null;
      this.hostSlotKey = undefined;
    }

    if (this.joinedRemoteRoomId) {
      const rid = this.joinedRemoteRoomId;
      if (this.client?.connected) {
        this.publishTopic(`${TOPIC_PREFIX}/room/${rid}/to-host`, {
          kind: 'leave',
          clientId: this.selfClientId,
        } satisfies ToHostPacket);
        this.client.unsubscribe([
          `${TOPIC_PREFIX}/room/${rid}/to-client/${this.selfClientId}`,
          `${TOPIC_PREFIX}/room/${rid}/bcast`,
        ]);
      }
      try {
        this.clientDc?.close();
        this.clientPc?.close();
      } catch {
        // Ignore close errors
      }
      this.clientDc = null;
      this.clientPc = null;
      this.clientDcOpen = false;
      this.joinedRemoteRoomId = null;
      this.joinedRemoteCode = null;
    }

    this.callbacks.onRoomCodeChange?.(null);
    this.callbacks.onRoomsChange(this.getRooms());
  }
}
