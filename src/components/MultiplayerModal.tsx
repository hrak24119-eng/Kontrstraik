import React, { useState } from 'react';
import { Globe, KeyRound, Plus, RefreshCw, Users, Wifi, WifiOff, X } from 'lucide-react';
import { BotDifficulty, GameMode, RoomSummary, Team } from '../game/types';
import { WsConnectionStatus } from '../game/wsUrl';

interface MultiplayerModalProps {
  status: WsConnectionStatus;
  wsError: string | null;
  rooms: RoomSummary[];
  serverAddress: string;
  lanUrls: string[];
  nickname: string;
  activeRoomCode: string | null;
  onRefresh: () => void;
  onConnectServer: (address: string) => void;
  onJoinRoom: (roomId: string, team: Team | 'auto') => void;
  onJoinByCode: (code: string, team: Team | 'auto') => void;
  onCreateRoom: (name: string, mode: GameMode, difficulty: BotDifficulty, roundsToWin: number) => void;
  onPlayOffline: (team: Team) => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  status,
  wsError,
  rooms,
  serverAddress,
  lanUrls,
  nickname,
  activeRoomCode,
  onRefresh,
  onConnectServer,
  onJoinRoom,
  onJoinByCode,
  onCreateRoom,
  onPlayOffline,
  onClose,
}) => {
  const [creating, setCreating] = useState(false);
  const [showCustomServer, setShowCustomServer] = useState(Boolean(serverAddress || lanUrls.length > 0));
  const [roomName, setRoomName] = useState(`Комната ${nickname || 'Игрока'}`);
  const [mode, setMode] = useState<GameMode>('competitive');
  const [diff, setDiff] = useState<BotDifficulty>('normal');
  const [addrInput, setAddrInput] = useState(serverAddress);
  const [codeInput, setCodeInput] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom(roomName.trim() || 'Матч 5×5', mode, diff, 5);
    setCreating(false);
  };

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConnectServer(addrInput);
  };

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (codeInput.trim()) {
      onJoinByCode(codeInput.trim(), 'auto');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-[#070a0f]/86">
      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col bg-[#11161e] border border-white/15 rounded-lg overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 sm:py-3.5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <Users className="w-5 h-5 text-[#58a6ff] shrink-0" />
            <h2 className="font-display font-bold text-xl sm:text-2xl text-white truncate">
              Серверы 5×5
            </h2>
            <span
              className={`flex items-center gap-1.5 text-xs shrink-0 ${
                status === 'connected'
                  ? 'text-emerald-400'
                  : status === 'connecting'
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              {status === 'connected' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              {status === 'connected'
                ? 'Онлайн'
                : status === 'connecting'
                  ? 'Подключение...'
                  : 'Локально (боты)'}
            </span>
            {activeRoomCode && (
              <span className="text-xs font-mono-num text-[#e6a94e] shrink-0">
                Ваш код: {activeRoomCode}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCustomServer((v) => !v)}
              aria-label="Адрес сервера или Wi-Fi"
              title="Адрес сервера (Wi-Fi / LAN)"
              className="px-2.5 h-8 flex items-center gap-1.5 rounded bg-white/5 hover:bg-white/12 text-slate-300 text-xs cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#58a6ff]" />
              <span className="hidden sm:inline">IP / Wi-Fi</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Обновить список серверов"
              className="w-8 h-8 flex items-center justify-center rounded bg-white/5 hover:bg-white/12 text-slate-300 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${status === 'connecting' ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть список серверов"
              className="w-8 h-8 flex items-center justify-center rounded bg-white/5 hover:bg-white/12 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto tactical-scroll p-2.5 sm:p-4 space-y-2.5">
          {/* Quick action bar: Create online match, Join by 4-digit code, or quick local bot play */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCreating((v) => !v)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] font-bold text-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {creating ? 'Скрыть форму' : 'Создать матч'}
              </button>

              <form onSubmit={handleCodeSubmit} className="flex items-center gap-1.5">
                <div className="relative flex items-center">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="Код (напр. 4821)"
                    className="w-36 sm:w-40 pl-8 pr-2.5 py-1.5 rounded bg-[#0d1219] border border-white/15 text-xs text-white font-mono-num focus:outline-none focus:border-[#58a6ff]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-[#23456b] hover:bg-[#2c5785] text-white text-xs font-semibold cursor-pointer"
                >
                  По коду
                </button>
              </form>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayOffline('CT')}
                className="px-3 py-1.5 rounded bg-[#1b2b3e] hover:bg-[#243952] text-[#a7d0ff] text-xs font-semibold cursor-pointer"
              >
                Боты (CT)
              </button>
              <button
                type="button"
                onClick={() => onPlayOffline('T')}
                className="px-3 py-1.5 rounded bg-[#362815] hover:bg-[#48351c] text-[#ffd79e] text-xs font-semibold cursor-pointer"
              >
                Боты (T)
              </button>
            </div>
          </div>

          {wsError && (
            <div className="px-3 py-2 rounded bg-amber-950/50 border border-amber-500/35 text-xs text-amber-200">
              {wsError}
            </div>
          )}

          {showCustomServer && (
            <form
              onSubmit={handleConnectSubmit}
              className="p-2.5 rounded bg-[#0d1219] border border-white/12 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Globe className="w-3.5 h-3.5 text-[#58a6ff]" />
                  Свой сервер (Wi-Fi с ПК или отдельный хост)
                </span>
                {lanUrls.length > 0 && (
                  <span className="text-[11px] text-emerald-300 font-mono-num">
                    IP для Wi-Fi: {lanUrls[0]}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={addrInput}
                  onChange={(e) => setAddrInput(e.target.value)}
                  placeholder="Например: 192.168.1.42:3000 (необязательно)"
                  className="flex-1 min-w-[200px] px-3 py-1 rounded bg-[#151c26] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-[#58a6ff]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1 rounded bg-[#23456b] hover:bg-[#2c5785] text-white text-xs font-semibold cursor-pointer"
                >
                  Подключиться
                </button>
                {serverAddress && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddrInput('');
                      onConnectServer('');
                    }}
                    className="px-3 py-1 rounded bg-white/8 hover:bg-white/15 text-slate-300 text-xs cursor-pointer"
                  >
                    Сброс
                  </button>
                )}
              </div>
            </form>
          )}

          {creating && (
            <form
              onSubmit={handleCreate}
              className="p-3 rounded bg-[#0d1219] border border-white/12 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              <input
                type="text"
                maxLength={24}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Название комнаты"
                className="px-3 py-1.5 rounded bg-[#151c26] border border-white/15 text-sm text-white focus:outline-none focus:border-[#e6a94e]"
              />
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as GameMode)}
                className="px-3 py-1.5 rounded bg-[#151c26] border border-white/15 text-sm text-white"
              >
                <option value="competitive">Соревновательный (до 5 раундов)</option>
                <option value="deathmatch">Разминка (возрождение)</option>
              </select>
              <div className="flex gap-2">
                <select
                  value={diff}
                  onChange={(e) => setDiff(e.target.value as BotDifficulty)}
                  className="flex-1 px-2.5 py-1.5 rounded bg-[#151c26] border border-white/15 text-sm text-white"
                >
                  <option value="easy">Боты: Легко</option>
                  <option value="normal">Боты: Норм</option>
                  <option value="hard">Боты: Сложно</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#e6a94e] text-[#0d1117] font-bold text-xs cursor-pointer"
                >
                  Запустить
                </button>
              </div>
            </form>
          )}

          {/* Room list */}
          <div className="space-y-2">
            {rooms.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400 bg-[#0d1219] rounded border border-white/8">
                Активных онлайн-комнат пока нет — нажмите «Создать матч».
              </div>
            ) : (
              rooms.map((room) => (
                <div
                  key={room.id}
                  className="px-3.5 py-2.5 rounded bg-[#151b24] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-white">{room.name}</span>
                      {room.code && (
                        <span className="text-xs font-mono-num text-[#e6a94e]">
                          · Код {room.code}
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        · {room.mode === 'deathmatch' ? 'Разминка' : `Раунд ${room.round}`}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-2 font-mono-num">
                      <span>Счёт <strong className="text-[#58a6ff]">{room.scoreCT}</strong>:<strong className="text-[#f0a342]">{room.scoreT}</strong></span>
                      <span>·</span>
                      <span>Игроков: <strong className="text-white">{room.realPlayers}</strong></span>
                      <span>·</span>
                      <span>Ботов: <strong className="text-white">{room.botsCount}</strong></span>
                      <span>·</span>
                      <span>
                        {room.difficulty === 'easy'
                          ? 'Лёгкие боты'
                          : room.difficulty === 'hard'
                            ? 'Сложные боты'
                            : 'Средние боты'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onJoinRoom(room.id, 'CT')}
                      className="px-3 py-1.5 rounded bg-[#1a334f] hover:bg-[#23456b] text-[#b9d9ff] text-xs font-semibold cursor-pointer"
                    >
                      За CT
                    </button>
                    <button
                      type="button"
                      onClick={() => onJoinRoom(room.id, 'T')}
                      className="px-3 py-1.5 rounded bg-[#3f2c14] hover:bg-[#543a1b] text-[#ffe1b3] text-xs font-semibold cursor-pointer"
                    >
                      За T
                    </button>
                    <button
                      type="button"
                      onClick={() => onJoinRoom(room.id, 'auto')}
                      className="px-3.5 py-1.5 rounded bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] text-xs font-bold cursor-pointer"
                    >
                      Войти
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
