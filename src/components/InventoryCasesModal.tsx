import React, { useEffect, useRef, useState } from 'react';
import { Check, Gift, PackageOpen, ShoppingBag, Sliders, X } from 'lucide-react';
import { audio } from '../game/audio';
import { rollCaseDrop } from '../game/ballistics';
import { CASES, OPERATOR_SKINS, RARITY_META, SKINS, WEAR_META, getSellPrice } from '../game/skins';
import {
  CaseDef,
  GameSettings,
  InventoryItem,
  PlayerProfile,
} from '../game/types';
import { WEAPONS } from '../game/weapons';
import { OperatorArt } from './OperatorArt';
import { WeaponArt } from './WeaponArt';

interface InventoryCasesModalProps {
  profile: PlayerProfile;
  settings: GameSettings;
  detectedMobile: boolean;
  onUpdateProfile: (next: PlayerProfile) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onClose: () => void;
}

type ModalTab = 'cases' | 'inventory' | 'shop' | 'settings';

const ROULETTE_COUNT = 54;
const WIN_INDEX = 40;
const CARD_WIDTH = 148;
const CARD_GAP = 10;
const STEP_PX = CARD_WIDTH + CARD_GAP;

export const InventoryCasesModal: React.FC<InventoryCasesModalProps> = ({
  profile,
  settings,
  detectedMobile,
  onUpdateProfile,
  onUpdateSettings,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>('cases');
  const [selectedCaseId, setSelectedCaseId] = useState<string>(CASES[0].id);
  const [spinning, setSpinning] = useState(false);
  const [rouletteItems, setRouletteItems] = useState<InventoryItem[]>([]);
  const [rouletteOffset, setRouletteOffset] = useState(0);
  const [wonItem, setWonItem] = useState<InventoryItem | null>(null);
  const [invFilter, setInvFilter] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);

  const animRef = useRef<number>(0);
  const lastTickIdxRef = useRef<number>(-1);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => cancelAnimationFrame(animRef.current);
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2200);
  };

  const activeCase: CaseDef = CASES.find((c) => c.id === selectedCaseId) ?? CASES[0];
  const ownedCaseCount = profile.cases[activeCase.id] ?? 0;

  const openCase = (caseDef: CaseDef) => {
    if (spinning) return;
    const count = profile.cases[caseDef.id] ?? 0;
    const canPayKey = profile.credits >= caseDef.keyPrice;

    if (count <= 0) {
      if (profile.credits < caseDef.price + caseDef.keyPrice) {
        showNotice('Недостаточно кредитов для покупки кейса и ключа');
        return;
      }
    } else if (!canPayKey) {
      showNotice(`Нужен ключ за ${caseDef.keyPrice} ₽`);
      return;
    }

    // Deduct case + key immediately
    const nextCases = { ...profile.cases };
    let nextCredits = profile.credits - caseDef.keyPrice;
    if (count > 0) {
      nextCases[caseDef.id] = count - 1;
    } else {
      nextCredits -= caseDef.price;
    }

    // Generate strip and predetermined winner
    const strip: InventoryItem[] = [];
    for (let i = 0; i < ROULETTE_COUNT; i++) {
      strip.push(rollCaseDrop(caseDef.id));
    }
    const prize = strip[WIN_INDEX];
    setRouletteItems(strip);
    setWonItem(null);
    setSpinning(true);
    setRouletteOffset(0);
    lastTickIdxRef.current = -1;

    const updatedProfile: PlayerProfile = {
      ...profile,
      credits: nextCredits,
      cases: nextCases,
      casesOpened: profile.casesOpened + 1,
    };
    onUpdateProfile(updatedProfile);

    // Measure viewport center and run smooth cubic-out CS:GO roulette physics
    const viewW = viewportRef.current?.clientWidth || 680;
    const jitter = (Math.random() - 0.5) * (CARD_WIDTH * 0.56);
    const targetOffset = WIN_INDEX * STEP_PX + CARD_WIDTH / 2 - viewW / 2 + jitter;
    const duration = 4300;
    const start = performance.now();

    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // Smooth dramatic deceleration curve
      const eased = 1 - Math.pow(1 - t, 3.8);
      const current = eased * targetOffset;
      setRouletteOffset(current);

      const centerIdx = Math.floor((current + viewW / 2) / STEP_PX);
      if (centerIdx !== lastTickIdxRef.current) {
        lastTickIdxRef.current = centerIdx;
        audio.playCaseTick();
      }

      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        setSpinning(false);
        setWonItem(prize);
        const rarity =
          prize.kind === 'operator'
            ? OPERATOR_SKINS[prize.operatorSkinId ?? prize.skinId]?.rarity ?? 'milspec'
            : SKINS[prize.skinId]?.rarity ?? 'milspec';
        audio.playCaseReveal(rarity);
        onUpdateProfile({
          ...updatedProfile,
          inventory: [prize, ...updatedProfile.inventory],
        });
      }
    };
    animRef.current = requestAnimationFrame(step);
  };

  const equipItem = (item: InventoryItem) => {
    if (item.kind === 'operator') {
      const op = OPERATOR_SKINS[item.operatorSkinId ?? item.skinId];
      onUpdateProfile({
        ...profile,
        equippedOperatorSkin: item.uid,
      });
      audio.playBuy();
      showNotice(`Оперативник экипирован: ${op?.name ?? item.skinId}`);
      return;
    }
    onUpdateProfile({
      ...profile,
      equippedSkins: {
        ...profile.equippedSkins,
        [item.weaponId]: item.uid,
      },
    });
    audio.playBuy();
    showNotice(`Экипировано: ${SKINS[item.skinId]?.name}`);
  };

  const sellItem = (item: InventoryItem) => {
    const value = getSellPrice(item);
    const nextEquipped = { ...profile.equippedSkins };
    let nextEquippedOp = profile.equippedOperatorSkin;
    if (item.kind === 'operator') {
      if (nextEquippedOp === item.uid) nextEquippedOp = undefined;
    } else if (nextEquipped[item.weaponId] === item.uid) {
      delete nextEquipped[item.weaponId];
    }
    onUpdateProfile({
      ...profile,
      credits: profile.credits + value,
      inventory: profile.inventory.filter((i) => i.uid !== item.uid),
      equippedSkins: nextEquipped,
      equippedOperatorSkin: nextEquippedOp,
    });
    if (wonItem?.uid === item.uid) setWonItem(null);
    audio.playBuy();
    showNotice(`Продано за +${value.toLocaleString('ru-RU')} ₽`);
  };

  const buyCase = (caseDef: CaseDef) => {
    if (profile.credits < caseDef.price) {
      showNotice('Недостаточно кредитов');
      return;
    }
    onUpdateProfile({
      ...profile,
      credits: profile.credits - caseDef.price,
      cases: {
        ...profile.cases,
        [caseDef.id]: (profile.cases[caseDef.id] ?? 0) + 1,
      },
    });
    audio.playBuy();
    showNotice(`Куплен: ${caseDef.name}`);
  };

  const claimFreeBonus = () => {
    onUpdateProfile({
      ...profile,
      credits: profile.credits + 500,
      cases: {
        ...profile.cases,
        sandstone: (profile.cases.sandstone ?? 0) + 1,
      },
    });
    audio.playCaseReveal('classified');
    showNotice('Получен бонус: +500 ₽ и Кейс «Пески»');
  };

  const filteredInv = profile.inventory.filter((item) => {
    if (invFilter === 'all') return true;
    if (invFilter === 'operator') return item.kind === 'operator';
    if (item.kind === 'operator') return false;
    const def = WEAPONS[item.weaponId];
    if (invFilter === 'knife') return def.category === 'melee';
    if (invFilter === 'rifle') return def.category === 'rifle' || def.category === 'sniper';
    if (invFilter === 'pistol') return def.category === 'pistol';
    return true;
  });

  const wonIsOp = wonItem?.kind === 'operator';
  const wonOp = wonItem && wonIsOp ? OPERATOR_SKINS[wonItem.operatorSkinId ?? wonItem.skinId] : null;
  const wonSkin = wonItem && !wonIsOp ? SKINS[wonItem.skinId] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 bg-[#070a0f]/88">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#11161e] border border-white/15 rounded-lg overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-4">
            <h2 className="font-display font-bold text-2xl tracking-wide text-white">
              Инвентарь и кейсы
            </h2>
            {notice && <span className="text-xs font-semibold text-[#e6a94e]">{notice}</span>}
          </div>
          <div className="flex items-center gap-4">
            <span className="font-mono-num font-bold text-lg text-[#e6a94e]">
              {profile.credits.toLocaleString('ru-RU')} ₽
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть инвентарь"
              className="w-9 h-9 flex items-center justify-center rounded bg-white/5 hover:bg-white/12 text-slate-200 cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Navigation tabs */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-white/10 bg-[#0d1219] overflow-x-auto">
          {[
            { id: 'cases', label: 'Кейсы', icon: PackageOpen },
            { id: 'inventory', label: `Инвентарь (${profile.inventory.length})`, icon: Check },
            { id: 'shop', label: 'Магазин', icon: ShoppingBag },
            { id: 'settings', label: 'Прицел и настройки', icon: Sliders },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as ModalTab)}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded text-sm font-semibold whitespace-nowrap cursor-pointer ${
                tab === t.id ? 'bg-[#e6a94e] text-[#0d1117]' : 'text-slate-300 hover:bg-white/8'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto tactical-scroll p-5">
          {tab === 'cases' && (
            <div className="space-y-5">
              {/* Case Selector with custom crate sprites */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {CASES.map((c) => {
                  const qty = profile.cases[c.id] ?? 0;
                  const active = c.id === selectedCaseId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={spinning}
                      onClick={() => {
                        setSelectedCaseId(c.id);
                        setWonItem(null);
                      }}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex flex-col ${
                        active
                          ? 'bg-[#1b2330] border-[#e6a94e] shadow-[0_0_18px_rgba(230,169,78,0.18)]'
                          : 'bg-[#141a23] hover:bg-[#1a222d] border-white/10'
                      }`}
                    >
                      {c.spriteUrl && (
                        <div className="relative w-full aspect-[4/3] rounded overflow-hidden mb-2 bg-[#0b0f16] border border-white/8">
                          <img
                            src={c.spriteUrl}
                            alt={c.name}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0d1117]/85 font-mono-num text-[10px] font-bold text-slate-200 border border-white/15">
                            {qty} шт.
                          </span>
                        </div>
                      )}
                      <div className="font-semibold text-sm text-white truncate">{c.name}</div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mt-0.5 gap-1">
                        <span className="truncate">{c.subtitle}</span>
                        <span className="font-mono-num text-[#e6a94e] shrink-0">
                          {c.keyPrice > 0
                            ? `Ключ ${c.keyPrice} ₽`
                            : `${c.price.toLocaleString('ru-RU')} ₽`}
                        </span>
                      </div>
                      <div
                        className="h-1 mt-2 rounded"
                        style={{ backgroundColor: c.accentColor }}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Roulette Viewport */}
              <div className="relative bg-[#0a0e14] border border-white/15 rounded-lg overflow-hidden py-5">
                <div ref={viewportRef} className="relative w-full overflow-hidden h-[132px]">
                  {rouletteItems.length > 0 ? (
                    <>
                      {/* Center golden winning marker */}
                      <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#e6a94e] z-20 pointer-events-none" />
                      <div
                        className="absolute left-1/2 top-0 -translate-x-1/2 w-0 h-0 z-20 pointer-events-none"
                        style={{
                          borderLeft: '7px solid transparent',
                          borderRight: '7px solid transparent',
                          borderTop: '9px solid #e6a94e',
                        }}
                      />
                      <div
                        className="flex items-center h-full will-change-transform"
                        style={{
                          gap: `${CARD_GAP}px`,
                          transform: `translate3d(-${rouletteOffset}px, 0, 0)`,
                        }}
                      >
                        {rouletteItems.map((item, idx) => {
                          const isOp = item.kind === 'operator';
                          const opDef = isOp ? OPERATOR_SKINS[item.operatorSkinId ?? item.skinId] : undefined;
                          const s = !isOp ? SKINS[item.skinId] : undefined;
                          const rarity = opDef?.rarity ?? s?.rarity ?? 'milspec';
                          const r = RARITY_META[rarity];
                          return (
                            <div
                              key={`${item.uid}_${idx}`}
                              className="shrink-0 h-[112px] rounded flex flex-col justify-between p-2 border border-white/10"
                              style={{
                                width: `${CARD_WIDTH}px`,
                                backgroundColor: '#131922',
                                borderBottomWidth: '4px',
                                borderBottomColor: r.color,
                              }}
                            >
                              <div className="flex-1 flex items-center justify-center">
                                {isOp && opDef ? (
                                  <OperatorArt operatorSkinId={opDef.id} className="w-full h-16" />
                                ) : s?.rarity === 'special' ? (
                                  <span className="font-display font-bold text-lg text-[#ffd700]">
                                    ★ Редкий нож
                                  </span>
                                ) : (
                                  <WeaponArt weaponId={item.weaponId} skinId={item.skinId} floatValue={item.floatValue} className="w-full h-14" />
                                )}
                              </div>
                              <div className="text-[11px] truncate font-medium text-slate-200">
                                {isOp
                                  ? opDef?.rarity === 'special'
                                    ? '★ Элитный оперативник'
                                    : opDef?.name
                                  : s?.rarity === 'special'
                                    ? 'Особый предмет'
                                    : s?.name}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-center gap-2.5 h-full px-4 overflow-hidden">
                      {activeCase.skinIds.slice(0, 6).map((sid) => {
                        if (activeCase.isOperatorCase) {
                          const op = OPERATOR_SKINS[sid];
                          if (!op) return null;
                          const r = RARITY_META[op.rarity];
                          return (
                            <div
                              key={sid}
                              className="shrink-0 w-[132px] h-[106px] rounded flex flex-col justify-between p-2 border border-white/10 opacity-90"
                              style={{
                                backgroundColor: '#131922',
                                borderBottomWidth: '3px',
                                borderBottomColor: r.color,
                              }}
                            >
                              <OperatorArt operatorSkinId={op.id} className="w-full h-16" />
                              <div className="text-[11px] truncate font-medium text-slate-200">
                                {op.name}
                              </div>
                            </div>
                          );
                        }
                        const s = SKINS[sid];
                        if (!s) return null;
                        const r = RARITY_META[s.rarity];
                        return (
                          <div
                            key={sid}
                            className="shrink-0 w-[132px] h-[106px] rounded flex flex-col justify-between p-2 border border-white/10 opacity-85"
                            style={{
                              backgroundColor: '#131922',
                              borderBottomWidth: '3px',
                              borderBottomColor: r.color,
                            }}
                          >
                            <WeaponArt weaponId={s.weaponId} skinId={s.id} className="w-full h-14" />
                            <div className="text-[11px] truncate font-medium text-slate-200">
                              {s.name}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Action button */}
                <div className="flex items-center justify-center gap-4 mt-4 px-4">
                  <button
                    type="button"
                    disabled={spinning}
                    onClick={() => openCase(activeCase)}
                    className={`px-7 py-2.5 rounded font-bold text-sm cursor-pointer transition-colors ${
                      spinning
                        ? 'bg-slate-700 text-slate-400 cursor-wait'
                        : 'bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117]'
                    }`}
                  >
                    {spinning
                      ? 'Вращение...'
                      : ownedCaseCount > 0
                        ? activeCase.keyPrice > 0
                          ? `Открыть кейс (ключ ${activeCase.keyPrice} ₽)`
                          : 'Открыть кейс'
                        : `Купить и открыть (${(activeCase.price + activeCase.keyPrice).toLocaleString('ru-RU')} ₽)`}
                  </button>
                  {profile.credits < 200 && (
                    <button
                      type="button"
                      onClick={claimFreeBonus}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded bg-[#1d2a3a] hover:bg-[#26384d] border border-[#58a6ff]/40 text-xs font-semibold text-[#cde3ff] cursor-pointer"
                    >
                      <Gift className="w-4 h-4" />
                      Бонус +500 ₽ и кейс
                    </button>
                  )}
                </div>
              </div>

              {/* Reveal Card */}
              {wonItem && (wonSkin || wonOp) && !spinning && (
                <div
                  className="p-5 rounded-lg border flex flex-col sm:flex-row items-center gap-5"
                  style={{
                    backgroundColor: RARITY_META[(wonOp ?? wonSkin)!.rarity].bgTint,
                    borderColor: RARITY_META[(wonOp ?? wonSkin)!.rarity].color,
                  }}
                >
                  <div className="w-48 shrink-0">
                    {wonOp ? (
                      <OperatorArt operatorSkinId={wonOp.id} className="w-full h-32" />
                    ) : (
                      <WeaponArt
                        weaponId={wonItem.weaponId}
                        skinId={wonItem.skinId}
                        floatValue={wonItem.floatValue}
                        className="w-full h-28"
                      />
                    )}
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <div
                      className="text-xs font-bold mb-0.5"
                      style={{ color: RARITY_META[(wonOp ?? wonSkin)!.rarity].color }}
                    >
                      {wonOp ? `Оперативник · ${RARITY_META[wonOp.rarity].label}` : RARITY_META[wonSkin!.rarity].label}
                      {wonItem.statTrak ? ' · StatTrak™' : ''}
                    </div>
                    <div className="font-display font-bold text-3xl text-white">
                      {wonOp
                        ? wonOp.name
                        : `${WEAPONS[wonItem.weaponId].shortName} | ${wonSkin!.name}`}
                    </div>
                    <div className="text-xs text-slate-300 mt-1 font-mono-num">
                      {wonOp
                        ? wonOp.subtitle
                        : `${WEAR_META[wonItem.wear].label} (${wonItem.wear}) · Float: ${wonItem.floatValue.toFixed(4)}`}
                    </div>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mt-4">
                      <button
                        type="button"
                        onClick={() => equipItem(wonItem)}
                        className="px-4 py-2 rounded bg-[#e6a94e] text-[#0d1117] font-bold text-xs cursor-pointer"
                      >
                        Экипировать
                      </button>
                      <button
                        type="button"
                        onClick={() => sellItem(wonItem)}
                        className="px-4 py-2 rounded bg-white/10 hover:bg-white/18 text-white font-semibold text-xs cursor-pointer"
                      >
                        Продать (+{getSellPrice(wonItem).toLocaleString('ru-RU')} ₽)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Case contents preview */}
              <div>
                <h3 className="text-sm font-semibold text-slate-300 mb-2.5">
                  Содержимое {activeCase.name}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
                  {[...activeCase.skinIds, ...activeCase.specialSkinIds].map((id) => {
                    if (activeCase.isOperatorCase) {
                      const op = OPERATOR_SKINS[id];
                      if (!op) return null;
                      const r = RARITY_META[op.rarity];
                      return (
                        <div
                          key={id}
                          className="p-2.5 rounded bg-[#141a23] border border-white/8"
                          style={{ borderBottom: `3px solid ${r.color}` }}
                        >
                          <OperatorArt operatorSkinId={op.id} className="w-full h-16" />
                          <div className="text-[11px] font-semibold text-slate-100 truncate mt-1">
                            {op.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {op.subtitle}
                          </div>
                        </div>
                      );
                    }
                    const s = SKINS[id];
                    if (!s) return null;
                    const r = RARITY_META[s.rarity];
                    return (
                      <div
                        key={id}
                        className="p-2.5 rounded bg-[#141a23] border border-white/8"
                        style={{ borderBottom: `3px solid ${r.color}` }}
                      >
                        <WeaponArt weaponId={s.weaponId} skinId={s.id} className="w-full h-12" />
                        <div className="text-[11px] font-semibold text-slate-100 truncate mt-1">
                          {s.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {WEAPONS[s.weaponId].shortName}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {[
                  { id: 'all', label: 'Все' },
                  { id: 'operator', label: 'Оперативники' },
                  { id: 'rifle', label: 'Винтовки и снайперские' },
                  { id: 'pistol', label: 'Пистолеты' },
                  { id: 'knife', label: 'Ножи' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setInvFilter(f.id)}
                    className={`px-3.5 py-1.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      invFilter === f.id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {filteredInv.map((item) => {
                  const isOp = item.kind === 'operator';
                  const op = isOp ? OPERATOR_SKINS[item.operatorSkinId ?? item.skinId] : undefined;
                  const s = !isOp ? SKINS[item.skinId] : undefined;
                  if (isOp ? !op : !s) return null;
                  const r = RARITY_META[(op ?? s)!.rarity];
                  const isEquipped = isOp
                    ? profile.equippedOperatorSkin === item.uid
                    : profile.equippedSkins[item.weaponId] === item.uid;
                  return (
                    <div
                      key={item.uid}
                      className="p-3 rounded bg-[#151b24] border border-white/10 flex flex-col justify-between"
                      style={{ borderTop: `3px solid ${r.color}` }}
                    >
                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-1">
                          <span style={{ color: r.color }} className="font-semibold">
                            {isOp ? 'Оперативник' : r.label}
                          </span>
                          <span className="font-mono-num text-slate-400">
                            {isOp ? r.label : `${item.wear} · ${item.floatValue.toFixed(3)}`}
                          </span>
                        </div>
                        {isOp && op ? (
                          <OperatorArt operatorSkinId={op.id} className="w-full h-20 my-1" />
                        ) : (
                          <WeaponArt
                            weaponId={item.weaponId}
                            skinId={item.skinId}
                            floatValue={item.floatValue}
                            className="w-full h-16 my-1"
                          />
                        )}
                        <div className="text-sm font-bold text-white truncate">
                          {isOp && op
                            ? op.name
                            : `${WEAPONS[item.weaponId].shortName} | ${s!.name}`}
                        </div>
                        {isOp && op && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {op.subtitle}
                          </div>
                        )}
                        {!isOp && item.statTrak && (
                          <div className="text-[11px] text-[#f97316] font-mono-num">
                            StatTrak™ Убийств: {item.statTrakKills}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-white/8">
                        <button
                          type="button"
                          onClick={() => equipItem(item)}
                          className={`flex-1 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                            isEquipped
                              ? 'bg-[#e6a94e]/25 text-[#fde68a] border border-[#e6a94e]/50'
                              : 'bg-white/10 hover:bg-white/18 text-white'
                          }`}
                        >
                          {isEquipped ? 'Надето' : 'Надеть'}
                        </button>
                        <button
                          type="button"
                          onClick={() => sellItem(item)}
                          className="px-2.5 py-1.5 rounded bg-red-500/15 hover:bg-red-500/28 text-red-300 text-xs font-mono-num cursor-pointer"
                        >
                          +{getSellPrice(item).toLocaleString('ru-RU')} ₽
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'shop' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {CASES.map((c) => (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-lg bg-[#151b24] border border-white/10 flex flex-col justify-between"
                  >
                    <div>
                      {c.spriteUrl && (
                        <div className="w-full aspect-[4/3] rounded overflow-hidden mb-3 bg-[#0b0f16] border border-white/8">
                          <img
                            src={c.spriteUrl}
                            alt={c.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="h-1.5 rounded mb-2.5" style={{ backgroundColor: c.accentColor }} />
                      <h3 className="font-display font-bold text-xl text-white leading-tight">{c.name}</h3>
                      <p className="text-xs text-slate-400 mt-1">{c.subtitle}</p>
                      <div className="text-xs text-slate-300 mt-2.5 font-mono-num">
                        В инвентаре: {profile.cases[c.id] ?? 0} шт.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => buyCase(c)}
                      className="mt-3.5 w-full py-2.5 rounded bg-[#e6a94e] hover:bg-[#f0b963] text-[#0d1117] font-bold text-sm font-mono-num cursor-pointer"
                    >
                      Купить за {c.price.toLocaleString('ru-RU')} ₽
                    </button>
                  </div>
                ))}
              </div>
              <div className="p-4 rounded bg-[#141a23] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-slate-300">
                  Нужны кредиты? Зарабатывайте их за фраги, победы в матчах или заберите бесплатный набор снабжения.
                </div>
                <button
                  type="button"
                  onClick={claimFreeBonus}
                  className="px-4 py-2 rounded bg-[#1e2d3f] hover:bg-[#293d54] text-[#9ac8ff] text-xs font-semibold cursor-pointer"
                >
                  Забрать +500 ₽ и кейс
                </button>
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5" htmlFor="nick-input">
                    Позывной игрока
                  </label>
                  <input
                    id="nick-input"
                    type="text"
                    maxLength={18}
                    value={settings.nickname}
                    onChange={(e) => onUpdateSettings({ ...settings, nickname: e.target.value })}
                    className="w-full px-3 py-2 rounded bg-[#0d1219] border border-white/15 text-sm text-white focus:outline-none focus:border-[#e6a94e]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-slate-400 mb-1">
                    <span>Чувствительность прицела</span>
                    <span className="font-mono-num text-white">{settings.sensitivity.toFixed(1)}</span>
                  </label>
                  <input
                    type="range"
                    min="0.3"
                    max="2.5"
                    step="0.1"
                    value={settings.sensitivity}
                    onChange={(e) => onUpdateSettings({ ...settings, sensitivity: Number(e.target.value) })}
                    className="w-full accent-[#e6a94e]"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-xs text-slate-400 mb-1">
                    <span>Громкость звука</span>
                    <span className="font-mono-num text-white">{Math.round(settings.volume * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.volume}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, volume: Number(e.target.value), muted: false })
                    }
                    className="w-full accent-[#e6a94e]"
                  />
                </div>

                <div>
                  <span className="block text-xs text-slate-400 mb-1.5">
                    Сенсорное управление ({detectedMobile ? 'обнаружен телефон' : 'обнаружен ПК'})
                  </span>
                  <div className="flex gap-1.5">
                    {([
                      ['auto', detectedMobile ? 'Авто (Телефон)' : 'Авто (ПК)'],
                      ['on', 'Всегда вкл.'],
                      ['off', 'Выкл.'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, touchControls: val })}
                        className={`flex-1 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                          settings.touchControls === val
                            ? 'bg-[#e6a94e] text-[#0d1117]'
                            : 'bg-[#0d1219] text-slate-300 border border-white/12'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Crosshair Editor */}
              <div className="space-y-4">
                <div className="relative h-36 rounded bg-[#8a7556] border border-white/15 flex items-center justify-center overflow-hidden">
                  <div className="relative">
                    <div
                      className="absolute"
                      style={{
                        backgroundColor: settings.crosshair.color,
                        width: settings.crosshair.thickness,
                        height: settings.crosshair.size,
                        left: -settings.crosshair.thickness / 2,
                        top: -(settings.crosshair.gap + settings.crosshair.size),
                      }}
                    />
                    <div
                      className="absolute"
                      style={{
                        backgroundColor: settings.crosshair.color,
                        width: settings.crosshair.thickness,
                        height: settings.crosshair.size,
                        left: -settings.crosshair.thickness / 2,
                        top: settings.crosshair.gap,
                      }}
                    />
                    <div
                      className="absolute"
                      style={{
                        backgroundColor: settings.crosshair.color,
                        width: settings.crosshair.size,
                        height: settings.crosshair.thickness,
                        top: -settings.crosshair.thickness / 2,
                        left: -(settings.crosshair.gap + settings.crosshair.size),
                      }}
                    />
                    <div
                      className="absolute"
                      style={{
                        backgroundColor: settings.crosshair.color,
                        width: settings.crosshair.size,
                        height: settings.crosshair.thickness,
                        top: -settings.crosshair.thickness / 2,
                        left: settings.crosshair.gap,
                      }}
                    />
                    {settings.crosshair.dot && (
                      <div
                        className="absolute rounded-full"
                        style={{
                          backgroundColor: settings.crosshair.color,
                          width: settings.crosshair.thickness,
                          height: settings.crosshair.thickness,
                          left: -settings.crosshair.thickness / 2,
                          top: -settings.crosshair.thickness / 2,
                        }}
                      />
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {['#22c55e', '#38bdf8', '#facc15', '#ef4444', '#ffffff'].map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          crosshair: { ...settings.crosshair, color: col },
                        })
                      }
                      aria-label={`Цвет прицела ${col}`}
                      className={`w-7 h-7 rounded border-2 cursor-pointer ${
                        settings.crosshair.color === col ? 'border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                  <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.crosshair.dot}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          crosshair: { ...settings.crosshair, dot: e.target.checked },
                        })
                      }
                      className="accent-[#e6a94e]"
                    />
                    Точка
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <label className="text-slate-400">
                    Длина ({settings.crosshair.size})
                    <input
                      type="range"
                      min="3"
                      max="16"
                      value={settings.crosshair.size}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          crosshair: { ...settings.crosshair, size: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[#e6a94e]"
                    />
                  </label>
                  <label className="text-slate-400">
                    Зазор ({settings.crosshair.gap})
                    <input
                      type="range"
                      min="0"
                      max="12"
                      value={settings.crosshair.gap}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          crosshair: { ...settings.crosshair, gap: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[#e6a94e]"
                    />
                  </label>
                  <label className="text-slate-400">
                    Толщина ({settings.crosshair.thickness})
                    <input
                      type="range"
                      min="1"
                      max="4"
                      value={settings.crosshair.thickness}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          crosshair: { ...settings.crosshair, thickness: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-[#e6a94e]"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
