import * as THREE from 'three';
import { SkinDef } from './types';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function makeRng(seed: number) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function addGrain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.08, seed = 1, count = 4200) {
  const rand = makeRng(seed);
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * rand()})`;
    ctx.fillRect(x, y, rand() > 0.8 ? 3 : 1.5, rand() > 0.8 ? 3 : 1.5);
  }
}

export interface WorldTextures {
  sandFloor: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  sandWall: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  crate: THREE.CanvasTexture;
  crateBump: THREE.CanvasTexture;
  steelDoor: THREE.CanvasTexture;
  doorBump: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  awningRed: THREE.CanvasTexture;
  awningBlue: THREE.CanvasTexture;
  rug: THREE.CanvasTexture;
  siteA: THREE.CanvasTexture;
  siteB: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createWorldTextures(maxAnisotropy = 4): WorldTextures {
  // 1. Desert sandstone flagstones (rich per-tile tone variation + grout bevels + sand drifts)
  const [floorC, fCtx] = createCanvas(512, 512);
  const randF = makeRng(17);
  fCtx.fillStyle = '#c5a474';
  fCtx.fillRect(0, 0, 512, 512);

  const tile = 128;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const shade = (randF() - 0.5) * 26;
      const r = Math.min(240, Math.max(150, 206 + shade));
      const g = Math.min(220, Math.max(125, 174 + shade * 0.88));
      const b = Math.min(185, Math.max(92, 128 + shade * 0.72));
      fCtx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      fCtx.fillRect(gx * tile + 3, gy * tile + 3, tile - 6, tile - 6);

      // Subtle bevel highlight top-left & shadow bottom-right
      fCtx.strokeStyle = 'rgba(255,244,218,0.22)';
      fCtx.lineWidth = 2;
      fCtx.beginPath();
      fCtx.moveTo(gx * tile + 4, (gy + 1) * tile - 4);
      fCtx.lineTo(gx * tile + 4, gy * tile + 4);
      fCtx.lineTo((gx + 1) * tile - 4, gy * tile + 4);
      fCtx.stroke();

      fCtx.strokeStyle = 'rgba(92,65,34,0.28)';
      fCtx.beginPath();
      fCtx.moveTo((gx + 1) * tile - 4, gy * tile + 4);
      fCtx.lineTo((gx + 1) * tile - 4, (gy + 1) * tile - 4);
      fCtx.lineTo(gx * tile + 4, (gy + 1) * tile - 4);
      fCtx.stroke();

      // Occasional hairline stone crack
      if (randF() > 0.58) {
        fCtx.strokeStyle = 'rgba(84,58,32,0.26)';
        fCtx.lineWidth = 1.2;
        const cx = gx * tile + 20 + randF() * 88;
        const cy = gy * tile + 20 + randF() * 88;
        fCtx.beginPath();
        fCtx.moveTo(cx, cy);
        fCtx.lineTo(cx + (randF() - 0.5) * 42, cy + (randF() - 0.5) * 42);
        fCtx.lineTo(cx + (randF() - 0.5) * 65, cy + (randF() - 0.5) * 65);
        fCtx.stroke();
      }
    }
  }
  // Grout seams
  fCtx.strokeStyle = 'rgba(86,62,36,0.42)';
  fCtx.lineWidth = 4;
  for (let i = 0; i <= 512; i += tile) {
    fCtx.beginPath(); fCtx.moveTo(i, 0); fCtx.lineTo(i, 512); fCtx.stroke();
    fCtx.beginPath(); fCtx.moveTo(0, i); fCtx.lineTo(512, i); fCtx.stroke();
  }
  // Drifted sand patches
  for (let i = 0; i < 22; i++) {
    const gx = randF() * 512;
    const gy = randF() * 512;
    const rad = 40 + randF() * 80;
    const grad = fCtx.createRadialGradient(gx, gy, 4, gx, gy, rad);
    grad.addColorStop(0, i % 2 === 0 ? 'rgba(226,198,152,0.3)' : 'rgba(130,98,58,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    fCtx.fillStyle = grad;
    fCtx.fillRect(0, 0, 512, 512);
  }
  addGrain(fCtx, 512, 512, 0.11, 11, 6000);
  const sandFloor = new THREE.CanvasTexture(floorC);
  sandFloor.colorSpace = THREE.SRGBColorSpace;
  sandFloor.wrapS = sandFloor.wrapT = THREE.RepeatWrapping;
  sandFloor.repeat.set(16, 16);
  sandFloor.anisotropy = maxAnisotropy;

  // Floor bump map
  const [fBumpC, fbCtx] = createCanvas(512, 512);
  fbCtx.fillStyle = '#929292';
  fbCtx.fillRect(0, 0, 512, 512);
  fbCtx.strokeStyle = '#2a2a2a';
  fbCtx.lineWidth = 6;
  for (let i = 0; i <= 512; i += 128) {
    fbCtx.beginPath(); fbCtx.moveTo(i, 0); fbCtx.lineTo(i, 512); fbCtx.stroke();
    fbCtx.beginPath(); fbCtx.moveTo(0, i); fbCtx.lineTo(512, i); fbCtx.stroke();
  }
  addGrain(fbCtx, 512, 512, 0.28, 23, 6500);
  const sandBump = new THREE.CanvasTexture(fBumpC);
  sandBump.wrapS = sandBump.wrapT = THREE.RepeatWrapping;
  sandBump.repeat.set(16, 16);

  // 2. Sandstone ashlar masonry wall with terracotta frieze, stucco weathering & rain streaks
  const [wallC, wCtx] = createCanvas(512, 512);
  const randW = makeRng(31);
  wCtx.fillStyle = '#d3b88e';
  wCtx.fillRect(0, 0, 512, 512);

  // Upper sun-bleached stucco gradient
  const topGrad = wCtx.createLinearGradient(0, 0, 0, 220);
  topGrad.addColorStop(0, 'rgba(246,232,206,0.34)');
  topGrad.addColorStop(1, 'rgba(246,232,206,0)');
  wCtx.fillStyle = topGrad;
  wCtx.fillRect(0, 0, 512, 220);

  // Individual ashlar stone courses with slight tone variations
  const rowH = 42;
  for (let row = 0; row < 13; row++) {
    const y = row * rowH;
    const offset = (row % 2) * 44;
    for (let x = -offset; x < 512; x += 88) {
      const tone = (randW() - 0.5) * 20;
      wCtx.fillStyle = `rgba(${208 + tone | 0},${180 + tone * 0.85 | 0},${136 + tone * 0.65 | 0},0.48)`;
      wCtx.fillRect(x + 2, y + 2, 84, rowH - 4);
    }
    wCtx.strokeStyle = 'rgba(104,76,46,0.28)';
    wCtx.lineWidth = 2;
    wCtx.beginPath(); wCtx.moveTo(0, y); wCtx.lineTo(512, y); wCtx.stroke();
    for (let x = offset; x < 512; x += 88) {
      wCtx.beginPath(); wCtx.moveTo(x, y); wCtx.lineTo(x, y + rowH); wCtx.stroke();
    }
  }

  // Decorative terracotta desert frieze band
  wCtx.fillStyle = 'rgba(162,92,52,0.42)';
  wCtx.fillRect(0, 286, 512, 22);
  wCtx.fillStyle = 'rgba(232,204,158,0.45)';
  for (let x = 8; x < 512; x += 32) {
    wCtx.fillRect(x, 291, 16, 12);
  }

  // Weathered lower plinth band
  const plinth = wCtx.createLinearGradient(0, 360, 0, 512);
  plinth.addColorStop(0, 'rgba(116,86,52,0)');
  plinth.addColorStop(0.55, 'rgba(116,86,52,0.22)');
  plinth.addColorStop(1, 'rgba(84,58,32,0.52)');
  wCtx.fillStyle = plinth;
  wCtx.fillRect(0, 360, 512, 152);

  // Subtle vertical dust/moisture streaks
  for (let i = 0; i < 18; i++) {
    const sx = randW() * 512;
    const sg = wCtx.createLinearGradient(0, 0, 0, 120 + randW() * 200);
    sg.addColorStop(0, 'rgba(92,68,42,0.12)');
    sg.addColorStop(1, 'rgba(92,68,42,0)');
    wCtx.fillStyle = sg;
    wCtx.fillRect(sx, 0, 4 + randW() * 12, 260);
  }
  addGrain(wCtx, 512, 512, 0.1, 37, 5600);
  const sandWall = new THREE.CanvasTexture(wallC);
  sandWall.colorSpace = THREE.SRGBColorSpace;
  sandWall.wrapS = sandWall.wrapT = THREE.RepeatWrapping;
  sandWall.repeat.set(2, 1);
  sandWall.anisotropy = maxAnisotropy;

  // Wall bump map
  const [wbC, wbCtx] = createCanvas(512, 512);
  wbCtx.fillStyle = '#909090';
  wbCtx.fillRect(0, 0, 512, 512);
  wbCtx.strokeStyle = '#303030';
  wbCtx.lineWidth = 4;
  for (let row = 0; row < 13; row++) {
    const y = row * 42;
    wbCtx.beginPath(); wbCtx.moveTo(0, y); wbCtx.lineTo(512, y); wbCtx.stroke();
    const offset = (row % 2) * 44;
    for (let x = offset; x < 512; x += 88) {
      wbCtx.beginPath(); wbCtx.moveTo(x, y); wbCtx.lineTo(x, y + 42); wbCtx.stroke();
    }
  }
  wbCtx.fillStyle = '#b4b4b4';
  wbCtx.fillRect(0, 286, 512, 22);
  addGrain(wbCtx, 512, 512, 0.24, 41, 5600);
  const wallBump = new THREE.CanvasTexture(wbC);
  wallBump.wrapS = wallBump.wrapT = THREE.RepeatWrapping;
  wallBump.repeat.set(2, 1);

  // 3. Detailed military wooden crate with grain, bracing, metal brackets & stencil markings
  const [crateC, cCtx] = createCanvas(512, 512);
  const randC = makeRng(53);
  cCtx.fillStyle = '#a07241';
  cCtx.fillRect(0, 0, 512, 512);

  // Wood grain streaks
  for (let i = 0; i < 140; i++) {
    cCtx.fillStyle = randC() > 0.5 ? 'rgba(68,42,18,0.12)' : 'rgba(218,176,120,0.09)';
    cCtx.fillRect(0, randC() * 512, 512, 1 + randC() * 4);
  }
  // Horizontal planks
  cCtx.strokeStyle = '#4f3217';
  cCtx.lineWidth = 6;
  for (let y = 0; y <= 512; y += 64) {
    cCtx.beginPath(); cCtx.moveTo(0, y); cCtx.lineTo(512, y); cCtx.stroke();
  }
  // Diagonal brace & heavy outer timber frame
  cCtx.strokeStyle = '#734a24';
  cCtx.lineWidth = 34;
  cCtx.beginPath(); cCtx.moveTo(42, 42); cCtx.lineTo(470, 470); cCtx.stroke();
  cCtx.strokeStyle = '#4a2f15';
  cCtx.lineWidth = 4;
  cCtx.beginPath(); cCtx.moveTo(30, 54); cCtx.lineTo(458, 482); cCtx.stroke();
  cCtx.strokeStyle = '#6d4723';
  cCtx.lineWidth = 44;
  cCtx.strokeRect(22, 22, 468, 468);
  cCtx.strokeStyle = '#4a2f15';
  cCtx.lineWidth = 5;
  cCtx.strokeRect(44, 44, 424, 424);

  // Iron corner straps & bolts
  cCtx.fillStyle = '#333940';
  const corners = [[0, 0], [456, 0], [0, 456], [456, 456]];
  for (const [cx, cy] of corners) {
    cCtx.fillRect(cx, cy, 56, 56);
    cCtx.fillStyle = '#7a838e';
    cCtx.beginPath(); cCtx.arc(cx + 16, cy + 16, 4, 0, Math.PI * 2); cCtx.fill();
    cCtx.beginPath(); cCtx.arc(cx + 40, cy + 16, 4, 0, Math.PI * 2); cCtx.fill();
    cCtx.beginPath(); cCtx.arc(cx + 16, cy + 40, 4, 0, Math.PI * 2); cCtx.fill();
    cCtx.beginPath(); cCtx.arc(cx + 40, cy + 40, 4, 0, Math.PI * 2); cCtx.fill();
    cCtx.fillStyle = '#333940';
  }
  // Stenciled cargo label
  cCtx.fillStyle = 'rgba(32,26,20,0.68)';
  cCtx.font = '700 32px "Barlow Condensed", sans-serif';
  cCtx.fillText('SP-04 // TACTICAL', 110, 128);
  cCtx.font = '700 22px "JetBrains Mono", monospace';
  cCtx.fillText('42 KG ↑↑', 300, 412);
  addGrain(cCtx, 512, 512, 0.1, 51, 4500);
  const crate = new THREE.CanvasTexture(crateC);
  crate.colorSpace = THREE.SRGBColorSpace;
  crate.anisotropy = maxAnisotropy;

  // Crate bump
  const [cbC, cbCtx] = createCanvas(256, 256);
  cbCtx.fillStyle = '#7a7a7a';
  cbCtx.fillRect(0, 0, 256, 256);
  cbCtx.strokeStyle = '#d4d4d4';
  cbCtx.lineWidth = 22;
  cbCtx.strokeRect(11, 11, 234, 234);
  cbCtx.lineWidth = 16;
  cbCtx.beginPath(); cbCtx.moveTo(20, 20); cbCtx.lineTo(236, 236); cbCtx.stroke();
  cbCtx.strokeStyle = '#303030';
  cbCtx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 32) {
    cbCtx.beginPath(); cbCtx.moveTo(0, y); cbCtx.lineTo(256, y); cbCtx.stroke();
  }
  const crateBump = new THREE.CanvasTexture(cbC);

  // 4. Heavy riveted steel armored double doors with scuffs, rust streaks & hazard stripe
  const [doorC, dCtx] = createCanvas(512, 512);
  const randD = makeRng(71);
  dCtx.fillStyle = '#485666';
  dCtx.fillRect(0, 0, 512, 512);
  // Inner recessed armor plates
  dCtx.fillStyle = '#394654';
  dCtx.fillRect(36, 34, 440, 200);
  dCtx.fillRect(36, 266, 440, 190);
  // Cross stiffener ribs
  dCtx.strokeStyle = '#607082';
  dCtx.lineWidth = 8;
  dCtx.strokeRect(36, 34, 440, 200);
  dCtx.strokeRect(36, 266, 440, 190);
  dCtx.strokeStyle = '#536273';
  dCtx.lineWidth = 14;
  dCtx.beginPath(); dCtx.moveTo(46, 44); dCtx.lineTo(466, 224); dCtx.stroke();
  dCtx.beginPath(); dCtx.moveTo(466, 44); dCtx.lineTo(46, 224); dCtx.stroke();
  // Rivets & rust drips
  for (let i = 44; i <= 468; i += 42) {
    for (const ry of [20, 250, 488]) {
      dCtx.fillStyle = '#8b98a8';
      dCtx.beginPath(); dCtx.arc(i, ry, 5, 0, Math.PI * 2); dCtx.fill();
      if (randD() > 0.55) {
        const rg = dCtx.createLinearGradient(0, ry, 0, ry + 32);
        rg.addColorStop(0, 'rgba(138,78,42,0.4)');
        rg.addColorStop(1, 'rgba(138,78,42,0)');
        dCtx.fillStyle = rg;
        dCtx.fillRect(i - 3, ry + 4, 6, 30);
      }
    }
  }
  // Scratches & metallic edge wear
  dCtx.strokeStyle = 'rgba(195,210,224,0.22)';
  dCtx.lineWidth = 1.5;
  for (let i = 0; i < 45; i++) {
    const sx = randD() * 512;
    const sy = randD() * 440;
    dCtx.beginPath(); dCtx.moveTo(sx, sy); dCtx.lineTo(sx + (randD() - 0.5) * 44, sy + (randD() - 0.5) * 14); dCtx.stroke();
  }
  // Bottom yellow/black warning chevron strip
  dCtx.fillStyle = '#c89530';
  dCtx.fillRect(0, 466, 512, 26);
  dCtx.fillStyle = '#1b1f24';
  for (let x = -32; x < 544; x += 48) {
    dCtx.beginPath();
    dCtx.moveTo(x, 466); dCtx.lineTo(x + 22, 466); dCtx.lineTo(x + 4, 492); dCtx.lineTo(x - 18, 492);
    dCtx.closePath(); dCtx.fill();
  }
  // Heavy latch handle plate
  dCtx.fillStyle = '#252c35';
  dCtx.fillRect(422, 234, 44, 58);
  dCtx.fillStyle = '#9aa5b1';
  dCtx.fillRect(436, 244, 16, 38);
  addGrain(dCtx, 512, 512, 0.09, 67, 4500);
  const steelDoor = new THREE.CanvasTexture(doorC);
  steelDoor.colorSpace = THREE.SRGBColorSpace;
  steelDoor.anisotropy = maxAnisotropy;

  const [dbC, dbCtx] = createCanvas(256, 256);
  dbCtx.fillStyle = '#929292';
  dbCtx.fillRect(0, 0, 256, 256);
  dbCtx.fillStyle = '#5a5a5a';
  dbCtx.fillRect(18, 17, 220, 100);
  dbCtx.fillRect(18, 133, 220, 95);
  dbCtx.strokeStyle = '#d8d8d8';
  dbCtx.lineWidth = 4;
  dbCtx.strokeRect(18, 17, 220, 100);
  dbCtx.strokeRect(18, 133, 220, 95);
  const doorBump = new THREE.CanvasTexture(dbC);

  // 5. Weathered precast concrete barrier texture
  const [concC, coCtx] = createCanvas(256, 256);
  coCtx.fillStyle = '#b7a994';
  coCtx.fillRect(0, 0, 256, 256);
  const cg = coCtx.createLinearGradient(0, 0, 0, 256);
  cg.addColorStop(0, 'rgba(255,248,236,0.18)');
  cg.addColorStop(1, 'rgba(72,62,48,0.28)');
  coCtx.fillStyle = cg;
  coCtx.fillRect(0, 0, 256, 256);
  // Subtle form-work seam lines
  coCtx.strokeStyle = 'rgba(72,62,48,0.26)';
  coCtx.lineWidth = 2;
  coCtx.strokeRect(4, 4, 248, 248);
  // Top hazard stripe
  coCtx.fillStyle = 'rgba(208,148,54,0.85)';
  coCtx.fillRect(0, 24, 256, 22);
  coCtx.fillStyle = 'rgba(28,30,34,0.85)';
  for (let x = -24; x < 280; x += 32) {
    coCtx.beginPath();
    coCtx.moveTo(x, 24); coCtx.lineTo(x + 14, 24); coCtx.lineTo(x + 4, 46); coCtx.lineTo(x - 10, 46);
    coCtx.closePath(); coCtx.fill();
  }
  addGrain(coCtx, 256, 256, 0.14, 83, 3500);
  const concrete = new THREE.CanvasTexture(concC);
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.anisotropy = maxAnisotropy;

  // 6. Rich dark walnut wood grain (for AK-47M stock, timber beams, stall posts)
  const [wpC, wpCtx] = createCanvas(256, 256);
  const randWp = makeRng(97);
  wpCtx.fillStyle = '#754120';
  wpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 95; i++) {
    wpCtx.fillStyle = randWp() > 0.5 ? 'rgba(42,20,8,0.26)' : 'rgba(168,104,54,0.18)';
    wpCtx.fillRect(0, randWp() * 256, 256, 1 + randWp() * 5);
  }
  addGrain(wpCtx, 256, 256, 0.06, 99, 1800);
  const woodPlank = new THREE.CanvasTexture(wpC);
  woodPlank.colorSpace = THREE.SRGBColorSpace;
  woodPlank.wrapS = woodPlank.wrapT = THREE.RepeatWrapping;

  // 7. Brushed steel micro-bump for gun bodies
  const [mbC, mbCtx] = createCanvas(256, 256);
  const randMb = makeRng(109);
  mbCtx.fillStyle = '#808080';
  mbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const v = 100 + (randMb() * 60) | 0;
    mbCtx.fillStyle = `rgb(${v},${v},${v})`;
    mbCtx.fillRect(0, randMb() * 256, 256, 1);
  }
  const metalBump = new THREE.CanvasTexture(mbC);
  metalBump.wrapS = metalBump.wrapT = THREE.RepeatWrapping;

  // 8. Striped market canvas awnings
  const makeAwning = (stripeHex: string) => {
    const [ac, aCtx] = createCanvas(256, 256);
    for (let x = 0; x < 256; x += 32) {
      aCtx.fillStyle = ((x / 32) | 0) % 2 === 0 ? stripeHex : '#eadbc2';
      aCtx.fillRect(x, 0, 32, 256);
    }
    const g = aCtx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(0,0,0,0.2)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.3)');
    aCtx.fillStyle = g;
    aCtx.fillRect(0, 0, 256, 256);
    addGrain(aCtx, 256, 256, 0.07, 131, 1800);
    const t = new THREE.CanvasTexture(ac);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAnisotropy;
    return t;
  };
  const awningRed = makeAwning('#9f3a2e');
  const awningBlue = makeAwning('#2c527a');

  // 9. Ornate woven desert courtyard rug
  const [rugC, rCtx] = createCanvas(256, 256);
  rCtx.fillStyle = '#7e2a23';
  rCtx.fillRect(0, 0, 256, 256);
  rCtx.strokeStyle = '#d4a353';
  rCtx.lineWidth = 10;
  rCtx.strokeRect(14, 14, 228, 228);
  rCtx.strokeStyle = '#253c52';
  rCtx.lineWidth = 6;
  rCtx.strokeRect(30, 30, 196, 196);
  rCtx.fillStyle = '#d4a353';
  rCtx.beginPath();
  rCtx.moveTo(128, 56); rCtx.lineTo(192, 128); rCtx.lineTo(128, 200); rCtx.lineTo(64, 128);
  rCtx.closePath(); rCtx.fill();
  rCtx.fillStyle = '#7e2a23';
  rCtx.beginPath();
  rCtx.moveTo(128, 86); rCtx.lineTo(162, 128); rCtx.lineTo(128, 170); rCtx.lineTo(94, 128);
  rCtx.closePath(); rCtx.fill();
  addGrain(rCtx, 256, 256, 0.08, 149, 2200);
  const rug = new THREE.CanvasTexture(rugC);
  rug.colorSpace = THREE.SRGBColorSpace;
  rug.anisotropy = maxAnisotropy;

  // 10. Bomb site floor decals (A / B) with crisp hazard border
  const makeSiteDecal = (letter: 'A' | 'B') => {
    const [sc, sCtx] = createCanvas(256, 256);
    sCtx.clearRect(0, 0, 256, 256);
    sCtx.strokeStyle = 'rgba(205,46,42,0.88)';
    sCtx.lineWidth = 10;
    sCtx.setLineDash([28, 14]);
    sCtx.strokeRect(18, 18, 220, 220);
    sCtx.setLineDash([]);
    sCtx.beginPath(); sCtx.arc(128, 128, 84, 0, Math.PI * 2); sCtx.stroke();
    sCtx.fillStyle = 'rgba(205,46,42,0.92)';
    sCtx.font = '800 132px "Barlow Condensed", sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText(letter, 128, 136);
    const tex = new THREE.CanvasTexture(sc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    return tex;
  };
  const siteA = makeSiteDecal('A');
  const siteB = makeSiteDecal('B');

  // 11. Soft radial contact shadow
  const [csC, csCtx] = createCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.58)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.24)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);

  return {
    sandFloor,
    sandBump,
    sandWall,
    wallBump,
    crate,
    crateBump,
    steelDoor,
    doorBump,
    concrete,
    woodPlank,
    metalBump,
    awningRed,
    awningBlue,
    rug,
    siteA,
    siteB,
    contactShadow,
    dispose: () => {
      sandFloor.dispose();
      sandBump.dispose();
      sandWall.dispose();
      wallBump.dispose();
      crate.dispose();
      crateBump.dispose();
      steelDoor.dispose();
      doorBump.dispose();
      concrete.dispose();
      woodPlank.dispose();
      metalBump.dispose();
      awningRed.dispose();
      awningBlue.dispose();
      rug.dispose();
      siteA.dispose();
      siteB.dispose();
      contactShadow.dispose();
    },
  };
}

const skinTextureCache = new Map<string, THREE.CanvasTexture>();

export function paintSkinCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  skin: SkinDef,
  floatValue = 0.08
) {
  ctx.clearRect(0, 0, w, h);

  if (skin.pattern === 'fade' || skin.pattern === 'doppler' || skin.pattern === 'marble') {
    const g = ctx.createLinearGradient(0, 0, w, h * 0.4);
    g.addColorStop(0, skin.primaryColor);
    g.addColorStop(0.52, skin.secondaryColor);
    g.addColorStop(1, skin.accentColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (skin.pattern === 'doppler') {
      for (let i = 0; i < 7; i++) {
        const rg = ctx.createRadialGradient(
          w * (0.12 + i * 0.14),
          h * (0.28 + (i % 2) * 0.42),
          4,
          w * (0.12 + i * 0.14),
          h * 0.5,
          w * 0.28
        );
        rg.addColorStop(0, 'rgba(255,255,255,0.34)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }
    }
  } else if (skin.pattern === 'asiimov') {
    ctx.fillStyle = skin.primaryColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = skin.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(w * 0.12, 0); ctx.lineTo(w * 0.38, 0); ctx.lineTo(w * 0.18, h); ctx.lineTo(0, h);
    ctx.fill();
    ctx.fillStyle = skin.accentColor;
    ctx.beginPath();
    ctx.moveTo(w * 0.48, 0); ctx.lineTo(w * 0.72, 0); ctx.lineTo(w * 0.56, h); ctx.lineTo(w * 0.32, h);
    ctx.fill();
    ctx.fillStyle = skin.secondaryColor;
    ctx.fillRect(w * 0.76, h * 0.15, w * 0.24, h * 0.22);
    ctx.fillRect(w * 0.04, h * 0.65, w * 0.92, h * 0.06);
  } else if (skin.pattern === 'crimson') {
    ctx.fillStyle = skin.primaryColor;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = skin.secondaryColor;
    ctx.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.5);
      const ang = (i / 10) * Math.PI * 2;
      ctx.lineTo(w * 0.5 + Math.cos(ang) * w, h * 0.5 + Math.sin(ang) * h);
      ctx.stroke();
    }
    for (let r = 18; r < w; r += 26) {
      ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (skin.pattern === 'dragon' || skin.pattern === 'gold') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, skin.secondaryColor);
    g.addColorStop(0.45, skin.primaryColor);
    g.addColorStop(0.75, skin.accentColor);
    g.addColorStop(1, skin.primaryColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = skin.accentColor;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = 4;
    for (let x = -h; x < w + h; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 30, h * 0.5, x + 80, h);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (skin.pattern === 'hyper') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, skin.accentColor);
    g.addColorStop(0.45, skin.primaryColor);
    g.addColorStop(1, skin.secondaryColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? skin.primaryColor : skin.secondaryColor;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(w * (0.16 * i + 0.1), h * (0.5 + Math.sin(i * 2) * 0.2), w * 0.14, h * 0.34, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (skin.pattern === 'camo') {
    ctx.fillStyle = skin.primaryColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = skin.secondaryColor;
    for (let i = 0; i < 16; i++) {
      ctx.fillRect(((i * 53) % w) - 20, ((i * 37) % h) - 10, 58, 28);
    }
    ctx.fillStyle = skin.accentColor;
    for (let i = 0; i < 12; i++) {
      ctx.fillRect(((i * 71) % w) - 10, ((i * 41) % h) - 6, 30, 18);
    }
  } else if (skin.pattern === 'cobalt' || skin.pattern === 'amber') {
    ctx.fillStyle = skin.secondaryColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = skin.primaryColor;
    for (let x = 0; x < w; x += 24) {
      for (let y = 0; y < h; y += 24) {
        if (((x / 24 + y / 24) | 0) % 2 === 0) {
          ctx.fillRect(x, y, 22, 22);
        }
      }
    }
    ctx.fillStyle = skin.accentColor;
    ctx.fillRect(0, h * 0.42, w, h * 0.1);
  } else {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, skin.primaryColor);
    g.addColorStop(0.5, skin.secondaryColor);
    g.addColorStop(1, skin.primaryColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = skin.accentColor;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 2;
    for (let i = -h; i < w; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Float-driven realistic edge wear & micro scratches
  if (floatValue > 0.12) {
    const scratchCount = Math.floor(Math.min(1, (floatValue - 0.1) / 0.75) * 48);
    ctx.fillStyle = 'rgba(32,34,38,0.68)';
    for (let i = 0; i < scratchCount; i++) {
      const sx = ((i * 97 + 13) % w);
      const sy = ((i * 59 + 7) % h);
      ctx.fillRect(sx, sy, 8 + (i % 14), 2 + (i % 4));
    }
  }
}

export function getSkinTexture(skin: SkinDef, floatValue = 0.08): THREE.CanvasTexture {
  const key = `${skin.id}_${Math.round(floatValue * 20)}`;
  const cached = skinTextureCache.get(key);
  if (cached) return cached;

  const [c, ctx] = createCanvas(512, 256);
  paintSkinCanvas(ctx, 512, 256, skin, floatValue);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  skinTextureCache.set(key, tex);
  return tex;
}
