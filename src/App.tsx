import { useEffect, useRef, useState } from 'react';
import { BuyMenu } from './components/BuyMenu';
import { GameHud } from './components/GameHud';
import { InventoryCasesModal } from './components/InventoryCasesModal';
import { MobileControls } from './components/MobileControls';
import { MultiplayerModal } from './components/MultiplayerModal';
import { OrientationGuard } from './components/OrientationGuard';
import { Scoreboard } from './components/Scoreboard';
import { MatchEndModal, PauseModal } from './components/StatusModals';
import { TitleScreen } from './components/TitleScreen';
import { audio } from './game/audio';
import { detectMobileDevice } from './game/device';
import { HudSnapshot, StrikepointEngine } from './game/engine';
import { P2PNetworkService } from './game/p2pNetwork';
import { loadProfile, loadSettings, saveProfile, saveSettings } from './game/storage';
import {
  getLocalFallbackRooms,
  resolveWebSocketUrl,
  WsConnectionStatus,
} from './game/wsUrl';
import {
  BotDifficulty,
  ClientMessage,
  GameMode,
  GameSettings,
  PlayerProfile,
  RoomSummary,
  ServerMessage,
  Team,
} from './game/types';

const SERVER_ADDR_KEY = 'strikepoint_server_url_v1';

function isCapacitorRuntime(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StrikepointEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const p2pRef = useRef<P2PNetworkService | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  const [buyOpen, setBuyOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);
  const [tabHeld, setTabHeld] = useState(false);

  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('offline');
  const [p2pStatus, setP2pStatus] = useState<WsConnectionStatus>('connecting');
  const [wsError, setWsError] = useState<string | null>(null);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [serverAddress, setServerAddress] = useState<string>(() => {
    try {
      return localStorage.getItem(SERVER_ADDR_KEY) || '';
    } catch {
      return '';
    }
  });
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [wsRooms, setWsRooms] = useState<RoomSummary[]>([]);
  const [p2pRooms, setP2pRooms] = useState<RoomSummary[]>([]);
  const [matchReward, setMatchReward] = useState(0);

  const profileRef = useRef(profile);
  const settingsRef = useRef(settings);
  profileRef.current = profile;
  settingsRef.current = settings;

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectMobileDevice());

  useEffect(() => {
    const updateDevice = () => setIsTouchDevice(detectMobileDevice());
    const mq = window.matchMedia?.('(pointer: coarse) and (hover: none)');
    mq?.addEventListener?.('change', updateDevice);
    window.addEventListener('resize', updateDevice);
    window.addEventListener('orientationchange', updateDevice);
    return () => {
      mq?.removeEventListener?.('change', updateDevice);
      window.removeEventListener('resize', updateDevice);
      window.removeEventListener('orientationchange', updateDevice);
    };
  }, []);

  const touchActive =
    settings.touchControls === 'on' || (settings.touchControls === 'auto' && isTouchDevice);

  const updateProfile = (next: PlayerProfile) => {
    setProfile(next);
    saveProfile(next);
    engineRef.current?.updateProfile(next);
  };

  const updateSettings = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  };

  const sendActiveGameMessage = (msg: ClientMessage) => {
    if (p2pRef.current?.isActiveInRoom()) {
      p2pRef.current.sendGameMessage(msg);
      return;
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  const handleIncomingServerMessage = (msg: ServerMessage) => {
    if (msg.type === 'rooms_list') {
      setWsRooms(msg.rooms);
    } else if (msg.type === 'joined_room') {
      setMpOpen(false);
      setBuyOpen(false);
      setInventoryOpen(false);
      setWsError(null);
      engineRef.current?.enterOnlineMatch(msg.playerId, msg.snapshot);
      const code = p2pRef.current?.getActiveRoomCode();
      if (code) {
        engineRef.current?.handleServerAnnouncement(
          `Онлайн-комната открыта · Код для друзей: ${code}`,
          'gold'
        );
      } else if (msg.replacedBotName) {
        engineRef.current?.handleServerAnnouncement(
          `Вы заменили ${msg.replacedBotName} в команде ${msg.team}`,
          msg.team === 'CT' ? 'ct' : 't'
        );
      }
    } else if (msg.type === 'snapshot') {
      engineRef.current?.applyServerSnapshot(msg.snapshot);
    } else if (msg.type === 'shot') {
      engineRef.current?.handleServerShot(msg.event);
    } else if (msg.type === 'kill') {
      engineRef.current?.handleServerKill(msg.entry);
    } else if (msg.type === 'announcement') {
      engineRef.current?.handleServerAnnouncement(msg.text, msg.tone);
    } else if (msg.type === 'grenade_explode') {
      engineRef.current?.handleServerGrenadeExplode(
        msg.grenadeId,
        msg.grenadeType,
        msg.x,
        msg.y,
        msg.z
      );
    } else if (msg.type === 'error') {
      setWsError(msg.message);
    }
  };

  const handleIncomingRef = useRef(handleIncomingServerMessage);
  handleIncomingRef.current = handleIncomingServerMessage;

  // Initialize Three.js engine once
  useEffect(() => {
    if (!mountRef.current) return;
    document.body.dataset.state = 'title';
    audio.setVolume(settingsRef.current.volume, settingsRef.current.muted);

    const engine = new StrikepointEngine(
      mountRef.current,
      settingsRef.current,
      profileRef.current,
      {
        onHudUpdate: (snap) => setHud(snap),
        onKillStat: (headshot, weaponId) => {
          const cur = profileRef.current;
          const uid = cur.equippedSkins[weaponId];
          const inv = cur.inventory.map((it) =>
            it.uid === uid && it.statTrak
              ? { ...it, statTrakKills: it.statTrakKills + 1 }
              : it
          );
          const next: PlayerProfile = {
            ...cur,
            credits: cur.credits + (headshot ? 35 : 20),
            totalKills: cur.totalKills + 1,
            totalHeadshots: cur.totalHeadshots + (headshot ? 1 : 0),
            inventory: inv,
          };
          setProfile(next);
          saveProfile(next);
        },
        onMatchEnd: (won, _kills, _hs) => {
          const reward = won ? 450 : 180;
          setMatchReward(reward);
          const cur = profileRef.current;
          const next: PlayerProfile = {
            ...cur,
            credits: cur.credits + reward,
            totalWins: cur.totalWins + (won ? 1 : 0),
            cases: {
              ...cur.cases,
              sandstone: (cur.cases.sandstone ?? 0) + (won ? 1 : 0),
            },
          };
          setProfile(next);
          saveProfile(next);
        },
        onOpenBuyMenu: () => {
          setBuyOpen((prev) => {
            const next = !prev;
            engineRef.current?.setInputBlocked(next);
            return next;
          });
        },
      }
    );

    engine.attachOnlineHandlers({
      sendState: (a) =>
        sendActiveGameMessage({
          type: 'player_state',
          x: a.x,
          y: a.y,
          z: a.z,
          vx: a.vx,
          vy: a.vy,
          vz: a.vz,
          yaw: a.yaw,
          pitch: a.pitch,
          crouching: a.crouching,
          activeWeapon: a.activeWeapon,
          ammo: a.ammo,
          reserveAmmo: a.reserveAmmo,
          reloading: a.reloading,
        }),
      sendShot: (weaponId, ox, oy, oz, dx, dy, dz) =>
        sendActiveGameMessage({
          type: 'player_shoot',
          weaponId,
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          spreadSeed: Math.random(),
        }),
      sendBuy: (itemId) => sendActiveGameMessage({ type: 'player_buy', itemId }),
      sendGrenade: (grenadeType, ox, oy, oz, vx, vy, vz) =>
        sendActiveGameMessage({ type: 'player_throw_grenade', grenadeType, ox, oy, oz, vx, vy, vz }),
      sendPlant: (active) => sendActiveGameMessage({ type: 'player_plant_state', active }),
      sendDefuse: (active) => sendActiveGameMessage({ type: 'player_defuse_state', active }),
    });

    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startPlaying(false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Initialize built-in zero-config Online P2P Multiplayer (WebRTC + WSS MQTT signaling + CGNAT fallback)
  useEffect(() => {
    const p2p = new P2PNetworkService({
      onStatus: (st) => setP2pStatus(st),
      onRoomsChange: (next) => setP2pRooms(next),
      onServerMessage: (msg) => handleIncomingRef.current(msg),
      onRoomCodeChange: (code) => setActiveRoomCode(code),
      onError: (err) => setWsError(err),
    });
    p2pRef.current = p2p;
    p2p.start();

    const handleUnload = () => p2p.leaveActiveRoom();
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      p2p.dispose();
      p2pRef.current = null;
    };
  }, []);

  const connectToWsRef = useRef<(addr?: string) => void>(() => {});
  const serverAddressRef = useRef(serverAddress);
  serverAddressRef.current = serverAddress;
  const wsStatusRef = useRef(wsStatus);
  wsStatusRef.current = wsStatus;

  // Optional same-origin / LAN WebSocket server (/ws) for dedicated PC/Web hosts
  useEffect(() => {
    let disposed = false;
    let connectTimeout = 0;

    const send = (msg: ClientMessage) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(msg));
      }
    };

    const connect = (customAddr?: string) => {
      window.clearTimeout(connectTimeout);
      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        try {
          wsRef.current.close();
        } catch {
          // Ignore close error
        }
        wsRef.current = null;
      }

      const activeAddr = customAddr !== undefined ? customAddr : serverAddress;
      const targetUrl = resolveWebSocketUrl(
        window.location,
        activeAddr,
        import.meta.env.VITE_PUBLIC_WS_URL,
        isCapacitorRuntime()
      );

      if (!targetUrl) {
        setWsStatus('offline');
        if (activeAddr.trim()) {
          setWsError('Некорректный адрес сервера. Пример: 192.168.1.42:3000');
        }
        setWsRooms([]);
        return;
      }

      setWsError(null);
      setWsStatus('connecting');
      let ws: WebSocket;
      try {
        ws = new WebSocket(targetUrl);
      } catch {
        setWsStatus('offline');
        setWsError('Не удалось открыть WebSocket-соединение по этому адресу.');
        return;
      }
      wsRef.current = ws;

      connectTimeout = window.setTimeout(() => {
        if (wsRef.current === ws && ws.readyState !== WebSocket.OPEN) {
          try {
            ws.close();
          } catch {
            // Ignore timeout close error
          }
          if (!disposed) {
            setWsStatus('offline');
            if (activeAddr.trim()) {
              setWsError(
                `Сервер ${activeAddr.trim()} не ответил. Проверьте IP или используйте онлайн-комнаты P2P.`
              );
            }
          }
        }
      }, 4000);

      ws.onopen = () => {
        window.clearTimeout(connectTimeout);
        if (disposed || wsRef.current !== ws) return;
        setWsStatus('connected');
        setWsError(null);
        send({ type: 'list_rooms' });

        try {
          const httpBase = targetUrl
            .replace(/^wss:/i, 'https:')
            .replace(/^ws:/i, 'http:')
            .replace(/\/ws$/i, '');
          fetch(`${httpBase}/api/health`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (!disposed && data && Array.isArray(data.lanUrls)) {
                setLanUrls(data.lanUrls);
              }
            })
            .catch(() => {});
        } catch {
          // Ignore optional LAN hint fetch errors
        }
      };

      ws.onmessage = (ev) => {
        if (disposed || wsRef.current !== ws) return;
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          handleIncomingRef.current(msg);
        } catch {
          // Ignore malformed server payload
        }
      };

      ws.onerror = () => {
        if (disposed || wsRef.current !== ws) return;
        window.clearTimeout(connectTimeout);
        setWsStatus('offline');
        if (activeAddr.trim()) {
          setWsError(`Не удалось подключиться к ${activeAddr.trim()}. Проверьте адрес или играйте онлайн через P2P.`);
        }
      };

      ws.onclose = () => {
        if (disposed || wsRef.current !== ws) return;
        window.clearTimeout(connectTimeout);
        setWsStatus('offline');
      };
    };

    connectToWsRef.current = connect;
    connect();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && wsStatusRef.current === 'offline') {
        const target = resolveWebSocketUrl(
          window.location,
          serverAddressRef.current,
          import.meta.env.VITE_PUBLIC_WS_URL,
          isCapacitorRuntime()
        );
        if (target) connect(serverAddressRef.current);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearTimeout(connectTimeout);
      wsRef.current?.close();
    };
  }, []);

  // Global keyboard shortcuts for Escape / Tab / Pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        setTabHeld(true);
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (buyOpen) {
          setBuyOpen(false);
          engineRef.current?.setInputBlocked(false);
        } else if (inventoryOpen) {
          setInventoryOpen(false);
          engineRef.current?.setInputBlocked(hud?.screen !== 'playing');
        } else if (mpOpen) {
          setMpOpen(false);
          engineRef.current?.setInputBlocked(hud?.screen !== 'playing');
        } else if (hud?.screen === 'playing') {
          engineRef.current?.setScreen('paused');
        } else if (hud?.screen === 'paused') {
          engineRef.current?.startPlaying();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setTabHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [buyOpen, inventoryOpen, mpOpen, hud?.screen]);

  const sendWs = (msg: ClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  const handleConnectServer = (nextAddr: string) => {
    const cleaned = nextAddr.trim();
    setServerAddress(cleaned);
    try {
      if (cleaned) localStorage.setItem(SERVER_ADDR_KEY, cleaned);
      else localStorage.removeItem(SERVER_ADDR_KEY);
    } catch {
      // Ignore storage failure
    }
    connectToWsRef.current(cleaned);
  };

  const leaveAnyOnlineMatch = () => {
    p2pRef.current?.leaveActiveRoom();
    sendWs({ type: 'leave_room' });
  };

  const handleJoinRoom = (roomId: string, preferredTeam: Team | 'auto') => {
    const nickname = settings.nickname || 'Боец';

    // 1. Live remote P2P room
    const remoteP2P = p2pRooms.find((r) => r.id === roomId && r.source === 'p2p');
    if (remoteP2P) {
      sendWs({ type: 'leave_room' });
      void p2pRef.current?.joinRemoteRoom(remoteP2P, nickname, preferredTeam);
      return;
    }

    // 2. Starter P2P quick slots (join active host if someone else created it, else host it live!)
    if (roomId === 'p2p_slot_bastion' || roomId === 'p2p_slot_warmup') {
      sendWs({ type: 'leave_room' });
      const slotKey = roomId === 'p2p_slot_warmup' ? 'warmup' : 'bastion';
      const existing = p2pRef.current?.findRoomBySlot(slotKey);
      if (existing) {
        void p2pRef.current?.joinRemoteRoom(existing, nickname, preferredTeam);
        return;
      }
      p2pRef.current?.hostRoom({
        name: slotKey === 'warmup' ? 'Разминка Mid 5×5 (Онлайн)' : 'Песчаный бастион #1 (Онлайн)',
        mode: slotKey === 'warmup' ? 'deathmatch' : 'competitive',
        difficulty: 'normal',
        roundsToWin: slotKey === 'warmup' ? 10 : 5,
        nickname,
        preferredTeam,
        slotKey,
      });
      return;
    }

    // 3. Dedicated WebSocket server room
    if (wsStatus === 'connected' && !roomId.startsWith('local_')) {
      p2pRef.current?.leaveActiveRoom();
      sendWs({
        type: 'join_room',
        roomId,
        nickname,
        preferredTeam,
      });
      return;
    }

    // 4. Local offline bot match fallback
    leaveAnyOnlineMatch();
    const mode: GameMode = roomId === 'local_dm' ? 'deathmatch' : 'competitive';
    const team: Team = preferredTeam === 'T' ? 'T' : 'CT';
    setMpOpen(false);
    engineRef.current?.initLocalMatch(mode, team);
    engineRef.current?.startPlaying();
  };

  const handleJoinByCode = (code: string, preferredTeam: Team | 'auto') => {
    setWsError(null);
    const room = p2pRef.current?.findRoomByCode(code);
    if (!room) {
      setWsError(`Комната с кодом «${code.trim()}» не найдена. Проверьте код или создайте свою комнату.`);
      return;
    }
    sendWs({ type: 'leave_room' });
    void p2pRef.current?.joinRemoteRoom(room, settings.nickname || 'Боец', preferredTeam);
  };

  const handleCreateRoom = (
    name: string,
    mode: GameMode,
    difficulty: BotDifficulty,
    roundsToWin: number
  ) => {
    if (p2pStatus === 'connected' && wsStatus !== 'connected') {
      sendWs({ type: 'leave_room' });
      p2pRef.current?.hostRoom({
        name,
        mode,
        difficulty,
        roundsToWin,
        nickname: settings.nickname || 'Боец',
        preferredTeam: 'CT',
      });
      return;
    }
    if (wsStatus === 'connected') {
      sendWs({ type: 'create_room', name, mode, difficulty, roundsToWin });
      return;
    }
    setMpOpen(false);
    engineRef.current?.initLocalMatch(mode, 'CT');
    engineRef.current?.startPlaying();
  };

  const requestLandscapeFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      await orient?.lock?.('landscape');
    } catch {
      // Orientation lock not supported on all browsers
    }
  };

  const combinedStatus: WsConnectionStatus =
    wsStatus === 'connected' || p2pStatus === 'connected'
      ? 'connected'
      : wsStatus === 'connecting' || p2pStatus === 'connecting'
        ? 'connecting'
        : 'offline';

  const buildDisplayedRooms = (): RoomSummary[] => {
    if (combinedStatus !== 'connected') {
      return getLocalFallbackRooms();
    }
    const list: RoomSummary[] = [];
    if (wsStatus === 'connected') {
      list.push(...wsRooms);
    }
    for (const pr of p2pRooms) {
      if (!list.some((r) => r.id === pr.id)) {
        list.push(pr);
      }
    }
    if (wsStatus !== 'connected' && p2pStatus === 'connected') {
      const hasBastion = p2pRooms.some((r) => (r as { slotKey?: string }).slotKey === 'bastion');
      const hasWarmup = p2pRooms.some((r) => (r as { slotKey?: string }).slotKey === 'warmup');
      if (!hasBastion) {
        list.push({
          id: 'p2p_slot_bastion',
          name: 'Песчаный бастион #1 (Онлайн)',
          mode: 'competitive',
          difficulty: 'normal',
          round: 1,
          scoreCT: 0,
          scoreT: 0,
          realPlayers: 0,
          maxPlayers: 10,
          botsCount: 10,
          phase: 'buy',
          source: 'p2p',
        });
      }
      if (!hasWarmup) {
        list.push({
          id: 'p2p_slot_warmup',
          name: 'Разминка Mid 5×5 (Онлайн)',
          mode: 'deathmatch',
          difficulty: 'normal',
          round: 1,
          scoreCT: 0,
          scoreT: 0,
          realPlayers: 0,
          maxPlayers: 10,
          botsCount: 10,
          phase: 'live',
          source: 'p2p',
        });
      }
    }
    return list;
  };

  const displayedRooms = buildDisplayedRooms();
  const totalOnlinePlayers = displayedRooms.reduce((acc, r) => acc + r.realPlayers, 0);
  const currentScreen = hud?.screen ?? 'title';
  const modalOpen = buyOpen || inventoryOpen || mpOpen;

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#0d1117]">
      {/* Isolated WebGL canvas container (never re-rendered by React state!) */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* Horizontal orientation prompt for narrow portrait phones */}
      <OrientationGuard onRequestLandscape={requestLandscapeFullscreen} />

      {/* Title Screen */}
      {currentScreen === 'title' && !modalOpen && (
        <TitleScreen
          profile={profile}
          onlineRoomsCount={displayedRooms.length}
          onlinePlayersCount={totalOnlinePlayers}
          isMobile={touchActive}
          onStart={() => {
            if (isTouchDevice) void requestLandscapeFullscreen();
            engineRef.current?.startPlaying();
          }}
          onOpenMultiplayer={() => {
            setMpOpen(true);
            setWsError(null);
            if (wsStatus === 'connected') {
              sendWs({ type: 'list_rooms' });
            } else if (
              wsStatus === 'offline' &&
              resolveWebSocketUrl(
                window.location,
                serverAddress,
                import.meta.env.VITE_PUBLIC_WS_URL,
                isCapacitorRuntime()
              )
            ) {
              connectToWsRef.current(serverAddress);
            }
          }}
          onOpenInventory={() => setInventoryOpen(true)}
        />
      )}

      {/* Active FPS HUD */}
      {currentScreen === 'playing' && hud && (
        <>
          <GameHud
            hud={hud}
            crosshair={settings.crosshair}
            muted={settings.muted}
            showTouchToggle={true}
            touchActive={touchActive}
            onToggleMute={() => updateSettings({ ...settings, muted: !settings.muted })}
            onOpenBuy={() => {
              setBuyOpen(true);
              engineRef.current?.setInputBlocked(true);
            }}
            onPause={() => engineRef.current?.setScreen('paused')}
            onToggleTouch={() =>
              updateSettings({ ...settings, touchControls: touchActive ? 'off' : 'on' })
            }
            onSwitchSlot={(slot) => engineRef.current?.switchSlot(slot)}
            onThrowGrenade={(type) => engineRef.current?.throwGrenade(type)}
            onSpectateCycle={(dir) => engineRef.current?.cycleSpectate(dir)}
          />

          {/* Cross-platform Mobile Touch Controls */}
          {touchActive && !modalOpen && hud.player.alive && (
            <MobileControls
              player={hud.player}
              isKnife={hud.player.activeWeapon === 'knife'}
              aimActive={hud.adsActive || hud.scopeLevel > 0}
              canInteract={hud.canPlant || hud.canDefuse}
              interactLabel={hud.canPlant ? 'Заложить' : 'Размин.'}
              onMove={(nx, ny) => engineRef.current?.setTouchMove(nx, ny)}
              onLook={(dx, dy) => engineRef.current?.addTouchLook(dx, dy)}
              onFire={(active) => engineRef.current?.setTouchFiring(active)}
              onScope={() => engineRef.current?.toggleScope()}
              onHeavyKnife={() => engineRef.current?.triggerHeavyKnife()}
              onJump={() => engineRef.current?.triggerTouchJump()}
              onCrouch={() => engineRef.current?.toggleCrouch()}
              onReload={() => engineRef.current?.triggerReload()}
              onBuy={() => {
                setBuyOpen(true);
                engineRef.current?.setInputBlocked(true);
              }}
              onSwitchSlot={(slot) => engineRef.current?.switchSlot(slot)}
              onInteract={(active) => engineRef.current?.setTouchInteract(active)}
            />
          )}

          {tabHeld && !modalOpen && <Scoreboard hud={hud} />}
        </>
      )}

      {/* Buy Menu */}
      {buyOpen && hud && (
        <BuyMenu
          player={hud.player}
          profile={profile}
          canBuy={hud.canBuy}
          onBuy={(id) => engineRef.current?.triggerBuy(id) ?? { ok: false }}
          onClose={() => {
            setBuyOpen(false);
            engineRef.current?.setInputBlocked(false);
          }}
        />
      )}

      {/* Inventory & Cases Modal */}
      {inventoryOpen && (
        <InventoryCasesModal
          profile={profile}
          settings={settings}
          detectedMobile={isTouchDevice}
          onUpdateProfile={updateProfile}
          onUpdateSettings={updateSettings}
          onClose={() => {
            setInventoryOpen(false);
            engineRef.current?.setInputBlocked(currentScreen !== 'playing');
          }}
        />
      )}

      {/* Online Multiplayer Room Browser (WebSocket + Zero-Config P2P WebRTC/MQTT) */}
      {mpOpen && (
        <MultiplayerModal
          status={combinedStatus}
          wsError={wsError}
          rooms={displayedRooms}
          serverAddress={serverAddress}
          lanUrls={lanUrls}
          nickname={settings.nickname}
          activeRoomCode={activeRoomCode}
          onRefresh={() => {
            setWsError(null);
            if (wsStatus === 'connected') sendWs({ type: 'list_rooms' });
            else if (
              resolveWebSocketUrl(
                window.location,
                serverAddress,
                import.meta.env.VITE_PUBLIC_WS_URL,
                isCapacitorRuntime()
              )
            ) {
              connectToWsRef.current(serverAddress);
            }
            if (p2pStatus === 'offline') p2pRef.current?.start();
          }}
          onConnectServer={handleConnectServer}
          onJoinRoom={handleJoinRoom}
          onJoinByCode={handleJoinByCode}
          onCreateRoom={handleCreateRoom}
          onPlayOffline={(team) => {
            setMpOpen(false);
            leaveAnyOnlineMatch();
            engineRef.current?.initLocalMatch('competitive', team);
            engineRef.current?.startPlaying();
          }}
          onClose={() => {
            setMpOpen(false);
            engineRef.current?.setInputBlocked(currentScreen !== 'playing');
          }}
        />
      )}

      {/* Pause Modal */}
      {currentScreen === 'paused' && hud && !modalOpen && (
        <PauseModal
          isOnline={hud.isOnline}
          roomCode={activeRoomCode}
          team={hud.player.team}
          onResume={() => engineRef.current?.startPlaying()}
          onOpenInventory={() => setInventoryOpen(true)}
          onOpenMultiplayer={() => {
            setMpOpen(true);
            setWsError(null);
            if (wsStatus === 'connected') {
              sendWs({ type: 'list_rooms' });
            }
          }}
          onSwitchTeam={(nextTeam) => {
            if (hud.isOnline) sendActiveGameMessage({ type: 'switch_team', team: nextTeam });
            else engineRef.current?.switchTeamLocal(nextTeam);
            engineRef.current?.startPlaying();
          }}
          onLeaveToTitle={() => {
            leaveAnyOnlineMatch();
            engineRef.current?.initLocalMatch('competitive', 'CT');
            engineRef.current?.setScreen('title');
          }}
        />
      )}

      {/* Match End Modal */}
      {currentScreen === 'gameover' && hud && !inventoryOpen && (
        <MatchEndModal
          won={hud.winTeam === hud.player.team}
          scoreCT={hud.scoreCT}
          scoreT={hud.scoreT}
          kills={hud.matchKills}
          deaths={hud.matchDeaths}
          headshots={hud.matchHeadshots}
          rewardCredits={matchReward}
          onPlayAgain={() => {
            leaveAnyOnlineMatch();
            engineRef.current?.initLocalMatch(hud.mode, hud.player.team);
            engineRef.current?.startPlaying();
          }}
          onOpenInventory={() => setInventoryOpen(true)}
        />
      )}
    </div>
  );
}
