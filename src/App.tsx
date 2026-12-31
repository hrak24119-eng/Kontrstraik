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
import { loadProfile, loadSettings, saveProfile, saveSettings } from './game/storage';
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

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StrikepointEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  const [buyOpen, setBuyOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);
  const [tabHeld, setTabHeld] = useState(false);

  const [wsConnected, setWsConnected] = useState(false);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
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

    engineRef.current = engine;

    // Auto-start if ?autostart=1 is present (great for instant launch & tests)
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startPlaying(false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Connect to non-Firebase WebSocket multiplayer server (/ws)
  useEffect(() => {
    let closed = false;
    let reconnectTimer = 0;

    const send = (msg: ClientMessage) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(msg));
      }
    };

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (closed) return;
        setWsConnected(true);
        send({ type: 'list_rooms' });

        engineRef.current?.attachOnlineHandlers({
          sendState: (a) =>
            send({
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
            send({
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
          sendBuy: (itemId) => send({ type: 'player_buy', itemId }),
          sendGrenade: (grenadeType, ox, oy, oz, vx, vy, vz) =>
            send({ type: 'player_throw_grenade', grenadeType, ox, oy, oz, vx, vy, vz }),
          sendPlant: (active) => send({ type: 'player_plant_state', active }),
          sendDefuse: (active) => send({ type: 'player_defuse_state', active }),
        });
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'rooms_list') {
            setRooms(msg.rooms);
          } else if (msg.type === 'joined_room') {
            setMpOpen(false);
            setBuyOpen(false);
            setInventoryOpen(false);
            engineRef.current?.enterOnlineMatch(msg.playerId, msg.snapshot);
            if (msg.replacedBotName) {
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
          }
        } catch {
          // Ignore malformed server payload
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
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

  const handleJoinRoom = (roomId: string, preferredTeam: Team | 'auto') => {
    sendWs({
      type: 'join_room',
      roomId,
      nickname: settings.nickname || 'Боец',
      preferredTeam,
    });
  };

  const handleCreateRoom = (
    name: string,
    mode: GameMode,
    difficulty: BotDifficulty,
    roundsToWin: number
  ) => {
    sendWs({ type: 'create_room', name, mode, difficulty, roundsToWin });
  };

  const requestLandscapeFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      await orient?.lock?.('landscape');
    } catch {
      // Orientation lock not supported on all browsers; CSS prompt handles guidance gracefully
    }
  };

  const totalOnlinePlayers = rooms.reduce((acc, r) => acc + r.realPlayers, 0);
  const currentScreen = hud?.screen ?? 'title';
  const modalOpen = buyOpen || inventoryOpen || mpOpen;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0d1117]">
      {/* Isolated WebGL canvas container (never re-rendered by React state!) */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* Horizontal orientation prompt for narrow portrait phones */}
      <OrientationGuard onRequestLandscape={requestLandscapeFullscreen} />

      {/* Title Screen */}
      {currentScreen === 'title' && !modalOpen && (
        <TitleScreen
          profile={profile}
          onlineRoomsCount={rooms.length}
          onlinePlayersCount={totalOnlinePlayers}
          onStart={() => {
            if (isTouchDevice) void requestLandscapeFullscreen();
            engineRef.current?.startPlaying();
          }}
          onOpenMultiplayer={() => {
            setMpOpen(true);
            sendWs({ type: 'list_rooms' });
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

      {/* Real WebSocket Multiplayer Room Browser */}
      {mpOpen && (
        <MultiplayerModal
          connected={wsConnected}
          rooms={rooms}
          nickname={settings.nickname}
          onRefresh={() => sendWs({ type: 'list_rooms' })}
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          onPlayOffline={(team) => {
            setMpOpen(false);
            sendWs({ type: 'leave_room' });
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
          team={hud.player.team}
          onResume={() => engineRef.current?.startPlaying()}
          onOpenInventory={() => setInventoryOpen(true)}
          onOpenMultiplayer={() => {
            setMpOpen(true);
            sendWs({ type: 'list_rooms' });
          }}
          onSwitchTeam={(nextTeam) => {
            if (hud.isOnline) sendWs({ type: 'switch_team', team: nextTeam });
            else engineRef.current?.switchTeamLocal(nextTeam);
            engineRef.current?.startPlaying();
          }}
          onLeaveToTitle={() => {
            sendWs({ type: 'leave_room' });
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
            engineRef.current?.initLocalMatch(hud.mode, hud.player.team);
            engineRef.current?.startPlaying();
          }}
          onOpenInventory={() => setInventoryOpen(true)}
        />
      )}
    </div>
  );
}
