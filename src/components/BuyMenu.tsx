import React, { useState } from 'react';
import { Shield, X } from 'lucide-react';
import { SKINS } from '../game/skins';
import { ActorState, BuyItemId, GrenadeType, PlayerProfile, WeaponId } from '../game/types';
import { BUY_CATEGORIES, EQUIPMENT, GRENADES, WEAPONS, canTeamBuy } from '../game/weapons';
import { WeaponArt } from './WeaponArt';

interface BuyMenuProps {
  player: ActorState;
  profile: PlayerProfile;
  canBuy: boolean;
  onBuy: (itemId: BuyItemId) => { ok: boolean; reason?: string };
  onClose: () => void;
}

export const BuyMenu: React.FC<BuyMenuProps> = ({
  player,
  profile,
  canBuy,
  onBuy,
  onClose,
}) => {
  const [selectedCat, setSelectedCat] = useState<string>('rifle');
  const [hoveredWeapon, setHoveredWeapon] = useState<WeaponId>(
    player.team === 'CT' ? 'm4a4' : 'ak47'
  );
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  const handleBuy = (itemId: BuyItemId) => {
    if (!canBuy) {
      setFeedback({ text: 'Время закупки в этом раунде истекло', ok: false });
      return;
    }
    const res = onBuy(itemId);
    if (res.ok) {
      setFeedback({ text: 'Куплено', ok: true });
    } else {
      setFeedback({ text: res.reason ?? 'Не удалось купить', ok: false });
    }
    window.setTimeout(() => setFeedback(null), 1600);
  };

  const getEquippedSkinId = (weaponId: WeaponId) => {
    const uid = profile.equippedSkins[weaponId];
    if (!uid) return undefined;
    return profile.inventory.find((i) => i.uid === uid)?.skinId;
  };

  const activeCategory = BUY_CATEGORIES.find((c) => c.id === selectedCat) ?? BUY_CATEGORIES[2];
  const inspectedDef = WEAPONS[hoveredWeapon];
  const inspectedSkinId = getEquippedSkinId(hoveredWeapon);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-[#070a0f]/82">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#11161e] border border-white/15 rounded-lg overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-4">
            <h2 className="font-display font-bold text-2xl tracking-wide text-white">
              Меню закупки
            </h2>
            <span className="text-sm text-slate-400">
              Команда:{' '}
              <strong className={player.team === 'CT' ? 'text-[#58a6ff]' : 'text-[#f0a342]'}>
                {player.team === 'CT' ? 'Спецназ (CT)' : 'Атака (T)'}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-4">
            {feedback && (
              <span className={`text-xs font-semibold ${feedback.ok ? 'text-[#86efac]' : 'text-red-400'}`}>
                {feedback.text}
              </span>
            )}
            <span className="font-mono-num font-bold text-xl text-[#86efac]">
              ${player.money}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть меню закупки"
              className="w-9 h-9 flex items-center justify-center rounded bg-white/5 hover:bg-white/12 text-slate-200 cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Category tabs */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-white/10 overflow-x-auto bg-[#0d1219]">
          {BUY_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCat(cat.id);
                const first = cat.items.find((id) => canTeamBuy(id, player.team)) ?? cat.items[0];
                setHoveredWeapon(first);
              }}
              className={`px-4 py-1.5 rounded text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                selectedCat === cat.id
                  ? 'bg-[#e6a94e] text-[#0d1117]'
                  : 'text-slate-300 hover:bg-white/8'
              }`}
            >
              {cat.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSelectedCat('gear')}
            className={`px-4 py-1.5 rounded text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              selectedCat === 'gear'
                ? 'bg-[#e6a94e] text-[#0d1117]'
                : 'text-slate-300 hover:bg-white/8'
            }`}
          >
            Снаряжение и гранаты
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto tactical-scroll p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Item Grid */}
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
            {selectedCat !== 'gear' ? (
              activeCategory.items.map((wId) => {
                const w = WEAPONS[wId];
                const allowed = canTeamBuy(wId, player.team);
                const affordable = player.money >= w.price && allowed && canBuy;
                const owned = player.primaryWeapon === wId || player.secondaryWeapon === wId;
                const skinId = getEquippedSkinId(wId);
                return (
                  <button
                    key={wId}
                    type="button"
                    disabled={!allowed}
                    onMouseEnter={() => setHoveredWeapon(wId)}
                    onClick={() => handleBuy(wId)}
                    className={`flex flex-col text-left p-3.5 rounded border transition-colors ${
                      !allowed
                        ? 'opacity-40 bg-black/25 border-white/8 cursor-not-allowed'
                        : owned
                          ? 'bg-[#1b2430] border-[#e6a94e]/70 cursor-pointer'
                          : affordable
                            ? 'bg-[#161d27] hover:bg-[#1e2734] border-white/12 cursor-pointer'
                            : 'bg-[#141920] border-white/8 opacity-75 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div>
                        <div className="font-semibold text-sm text-white">{w.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {owned
                            ? 'В руках / слоте'
                            : !allowed
                              ? `Только ${w.teamLock}`
                              : skinId
                                ? SKINS[skinId]?.name
                                : `Награда $${w.killReward}`}
                        </div>
                      </div>
                      <span
                        className={`font-mono-num text-sm font-bold ${
                          affordable ? 'text-[#86efac]' : 'text-red-400'
                        }`}
                      >
                        ${w.price}
                      </span>
                    </div>
                    <WeaponArt weaponId={wId} skinId={skinId} className="w-full h-16 mt-1" />
                  </button>
                );
              })
            ) : (
              <>
                {(['kevlar', 'helmet', 'defusekit'] as const).map((eqId) => {
                  const eq = EQUIPMENT[eqId];
                  const allowed = !eq.teamLock || eq.teamLock === player.team;
                  const price = eqId === 'helmet' && player.armor >= 100 ? 350 : eq.price;
                  const owned =
                    (eqId === 'kevlar' && player.armor >= 100) ||
                    (eqId === 'helmet' && player.armor >= 100 && player.hasHelmet) ||
                    (eqId === 'defusekit' && player.hasDefuseKit);
                  return (
                    <button
                      key={eqId}
                      type="button"
                      disabled={!allowed || owned}
                      onClick={() => handleBuy(eqId)}
                      className={`flex flex-col text-left p-4 rounded border transition-colors ${
                        !allowed || owned
                          ? 'bg-black/25 border-white/8 opacity-60 cursor-not-allowed'
                          : 'bg-[#161d27] hover:bg-[#1e2734] border-white/12 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="flex items-center gap-2 font-semibold text-sm text-white">
                          <Shield className="w-4 h-4 text-[#58a6ff]" />
                          {eq.name}
                        </span>
                        <span className="font-mono-num text-sm font-bold text-[#86efac]">
                          {owned ? 'Есть' : `$${price}`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{eq.description}</p>
                    </button>
                  );
                })}
                {(['he', 'flash', 'smoke'] as GrenadeType[]).map((gId) => {
                  const g = GRENADES[gId];
                  const count = player.grenades[gId];
                  return (
                    <button
                      key={gId}
                      type="button"
                      disabled={count >= 1}
                      onClick={() => handleBuy(gId)}
                      className={`flex flex-col text-left p-4 rounded border transition-colors ${
                        count >= 1
                          ? 'bg-black/25 border-white/8 opacity-60 cursor-not-allowed'
                          : 'bg-[#161d27] hover:bg-[#1e2734] border-white/12 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-semibold text-sm text-white">{g.name}</span>
                        <span className="font-mono-num text-sm font-bold text-[#86efac]">
                          {count >= 1 ? 'Куплено' : `$${g.price}`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{g.description}</p>
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {/* Right: Weapon Stats & Preview */}
          <div className="bg-[#0d1219] border border-white/10 rounded p-4 flex flex-col justify-between">
            <div>
              <div className="text-xs text-[#e6a94e] font-semibold mb-1">
                {inspectedSkinId ? SKINS[inspectedSkinId]?.name : 'Стандартная отделка'}
              </div>
              <div className="font-display font-bold text-2xl text-white mb-2">
                {inspectedDef.name}
              </div>
              <div className="bg-[#141a23] rounded p-3 mb-4 border border-white/8">
                <WeaponArt
                  weaponId={hoveredWeapon}
                  skinId={inspectedSkinId}
                  className="w-full h-24"
                />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                {inspectedDef.description}
              </p>
              <div className="space-y-2.5">
                {[
                  { label: 'Урон', value: inspectedDef.stats.damage },
                  { label: 'Точность', value: inspectedDef.stats.accuracy },
                  { label: 'Скорострельность', value: inspectedDef.stats.fireRate },
                  { label: 'Мобильность', value: inspectedDef.stats.mobility },
                ].map((stat) => (
                  <div key={stat.label}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-400">{stat.label}</span>
                      <span className="font-mono-num text-slate-200">{stat.value}</span>
                    </div>
                    <div className="h-1.5 bg-white/8 rounded overflow-hidden">
                      <div
                        className="h-full bg-[#e6a94e]"
                        style={{ width: `${stat.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-white/10 flex justify-between text-xs text-slate-400">
              <span>Магазин: <strong className="text-white font-mono-num">{inspectedDef.magSize}/{inspectedDef.reserveAmmo}</strong></span>
              <span>Бронепробитие: <strong className="text-white font-mono-num">{Math.round(inspectedDef.armorPenetration * 100)}%</strong></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
