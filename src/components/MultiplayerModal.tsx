import React, { useState } from 'react';
import { Plus, RefreshCw, Users, X } from 'lucide-react';
import { BotDifficulty, GameMode, RoomSummary, Team } from '../game/types';

interface MultiplayerModalProps {
  connected: boolean;
  rooms: RoomSummary[];
  nickname: string;
  onRefresh: () => void;
  onJoinRoom: (roomId: string, team: Team | 'auto') => void;
  onCreateRoom: (name: string, mode: GameMode, difficulty: BotDifficulty, roundsToWin: number) => void;
  onPlayOffline: (team: Team) => void;
  onClose: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  connected,
  rooms,
  nickname,
  onRefresh,
  onJoinRoom,
  onCreateRoom,
  onPlayOffline,
  onClose,
}) => {
  const [creating, setCreating] = useState(false);
  const [roomName, setRoomName] = useState(`Комната ${nickname || 'Игрока'}`);
  const [mode, setMode] = useState<GameMode>('competitive');
  const [diff, setDiff] = useState<BotDifficulty>('normal');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom(roomName.trim() || 'Матч 5×5', mode, diff, 5);
    setCreating(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#070a0f]/86">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#11161e] border border-white/15 rounded-lg overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#58a6ff]" />
            <h2 className="font-display font-bold text-2xl text-white">
              Сетевые матчи 5×5
            </h2>
            <span className="text-xs text-slate-400">
              {connected ? 'WebSocket подключён' : 'Подключение к серверу...'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Обновить список серверов"
              className="w-8 h-8 flex items-center justify-center rounded bg-white/5 hover:bg-white/12 text-slate-300 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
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
        <div className="flex-1 overflow-y-auto tactical-scroll p-5 space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            Все матчи идут на выделенном WebSocket-сервере (без Firebase). Свободные слоты заняты ботами — любой игрок может подключиться по ходу раунда и заменить бота на выбранной стороне.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="flex items-center gap-1.5 px-4 py-2 rounded bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] font-bold text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {creating ? 'Скрыть форму' : 'Создать матч'}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayOffline('CT')}
                className="px-3.5 py-2 rounded bg-[#1b2b3e] hover:bg-[#243952] text-[#a7d0ff] text-xs font-semibold cursor-pointer"
              >
                Локально за CT
              </button>
              <button
                type="button"
                onClick={() => onPlayOffline('T')}
                className="px-3.5 py-2 rounded bg-[#362815] hover:bg-[#48351c] text-[#ffd79e] text-xs font-semibold cursor-pointer"
              >
                Локально за T
              </button>
            </div>
          </div>

          {creating && (
            <form
              onSubmit={handleCreate}
              className="p-4 rounded bg-[#0d1219] border border-white/12 grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                maxLength={24}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Название комнаты"
                className="px-3 py-2 rounded bg-[#151c26] border border-white/15 text-sm text-white focus:outline-none focus:border-[#e6a94e]"
              />
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as GameMode)}
                className="px-3 py-2 rounded bg-[#151c26] border border-white/15 text-sm text-white"
              >
                <option value="competitive">Соревновательный (до 5 раундов)</option>
                <option value="deathmatch">Разминка (возрождение)</option>
              </select>
              <div className="flex gap-2">
                <select
                  value={diff}
                  onChange={(e) => setDiff(e.target.value as BotDifficulty)}
                  className="flex-1 px-2.5 py-2 rounded bg-[#151c26] border border-white/15 text-sm text-white"
                >
                  <option value="easy">Боты: Легко</option>
                  <option value="normal">Боты: Норм</option>
                  <option value="hard">Боты: Сложно</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-[#e6a94e] text-[#0d1117] font-bold text-xs cursor-pointer"
                >
                  OK
                </button>
              </div>
            </form>
          )}

          {/* Room list */}
          <div className="space-y-2.5">
            {rooms.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400 bg-[#0d1219] rounded border border-white/8">
                {connected
                  ? 'Активных комнат пока нет — создайте первый матч.'
                  : 'Не удалось связаться с WebSocket-сервером. Можно играть локально с ботами.'}
              </div>
            ) : (
              rooms.map((room) => (
                <div
                  key={room.id}
                  className="p-4 rounded bg-[#151b24] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-base text-white">{room.name}</span>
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
