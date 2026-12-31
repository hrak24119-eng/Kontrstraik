import * as THREE from 'three';
import { WorldTextures } from './skinTextures';

export interface AnimatedDecorHandles {
  palms: THREE.Group[];
  banners: THREE.Mesh[];
  acFans: THREE.Group[];
  clouds: THREE.Group[];
  update: (time: number, dt: number) => void;
}

export function buildMapDecor(
  scene: THREE.Scene,
  textures: WorldTextures,
  isSoftwareGl: boolean
): AnimatedDecorHandles {
  const palms: THREE.Group[] = [];
  const banners: THREE.Mesh[] = [];
  const acFans: THREE.Group[] = [];
  const clouds: THREE.Group[] = [];

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0xd9c2a3,
    roughness: 0.85,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x22272e,
    roughness: 0.45,
    metalness: 0.82,
  });
  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe6cda6,
    map: textures.sandWall,
    roughness: 0.84,
    metalness: 0.02,
  });
  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: 0x2c251d,
    roughness: 0.96,
    metalness: 0.0,
  });
  const clayMat = new THREE.MeshStandardMaterial({
    color: 0xb66942,
    roughness: 0.78,
    metalness: 0.04,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    color: 0xbfa57c,
    roughness: 0.95,
    metalness: 0.0,
  });
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x7c5c3e,
    roughness: 0.92,
    metalness: 0.0,
  });
  const palmLeafMat = new THREE.MeshStandardMaterial({
    color: 0x4b7438,
    roughness: 0.74,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const barrelRedMat = new THREE.MeshStandardMaterial({
    color: 0x9b3328,
    roughness: 0.48,
    metalness: 0.52,
  });
  const barrelBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2b5073,
    roughness: 0.48,
    metalness: 0.52,
  });
  const awningRedMat = new THREE.MeshStandardMaterial({
    map: textures.awningRed,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const awningBlueMat = new THREE.MeshStandardMaterial({
    map: textures.awningBlue,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const rugMat = new THREE.MeshStandardMaterial({
    map: textures.rug,
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe4a1 });

  // 1. Golden-hour sun disc & glowing corona halo + soft layered sky clouds
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(14, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff3d4, fog: false })
  );
  sunDisc.position.set(85, 78, -95);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);

  const sunHalo = new THREE.Mesh(
    new THREE.CircleGeometry(28, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.22, fog: false, depthWrite: false })
  );
  sunHalo.position.set(86, 79, -96);
  sunHalo.lookAt(0, 0, 0);
  scene.add(sunHalo);

  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xf7eee0,
    transparent: true,
    opacity: 0.62,
    fog: false,
  });
  const cloudSpots: Array<[number, number, number, number]> = [
    [-75, 44, -80, 1.4],
    [15, 52, -98, 1.8],
    [82, 46, -42, 1.2],
    [-88, 48, 35, 1.5],
    [35, 50, 88, 1.6],
  ];
  for (const [cx, cy, cz, sc] of cloudSpots) {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(5 + (i % 2) * 2.5, 8, 6), cloudMat);
      puff.scale.set(1.8, 0.55, 1.2);
      puff.position.set((i - 1.5) * 6.5, (i % 2) * 1.4, (i % 3) * 1.5);
      g.add(puff);
    }
    g.scale.setScalar(sc);
    g.position.set(cx, cy, cz);
    scene.add(g);
    clouds.push(g);
  }

  // 2. Rolling desert dune silhouettes around perimeter (prevents flat horizon!)
  const duneMat = new THREE.MeshStandardMaterial({ color: 0xc9a36f, roughness: 0.96, metalness: 0.0 });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const dist = 78 + (i % 3) * 18;
    const dune = new THREE.Mesh(
      new THREE.SphereGeometry(28 + (i % 2) * 12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      duneMat
    );
    dune.scale.set(1.8, 0.38 + (i % 3) * 0.1, 1.15);
    dune.position.set(Math.cos(ang) * dist, -1.5, Math.sin(ang) * dist);
    dune.rotation.y = -ang;
    scene.add(dune);
  }

  // 3. Fortress battlements/crenellations & arched windows on corner towers
  const towers: Array<[number, number, number]> = [
    [32, 10.4, -32],
    [-32, 10.4, -32],
    [32, 9.6, 32],
    [-32, 9.6, 32],
  ];
  for (const [tx, topY, tz] of towers) {
    for (let s = -2; s <= 2; s += 2) {
      for (const offset of [-2.55, 2.55]) {
        const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, 0.55), stoneTrimMat);
        m1.position.set(tx + s, topY + 0.5, tz + offset);
        scene.add(m1);
        const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.95), stoneTrimMat);
        m2.position.set(tx + offset, topY + 0.5, tz + s);
        scene.add(m2);
      }
    }
    // Arched dark window slots facing inward
    const winX = tx > 0 ? -2.78 : 2.78;
    const winZ = tz > 0 ? -2.78 : 2.78;
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.2), darkRecessMat);
    w1.position.set(tx + winX, topY - 2.6, tz);
    scene.add(w1);
    const w2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.14), darkRecessMat);
    w2.position.set(tx, topY - 2.6, tz + winZ);
    scene.add(w2);
  }

  // 4. Sculpted architectural lintel keystone & steel cross-frame over Mid Double Doors
  const keystone = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.45, 1.7), stoneTrimMat);
  keystone.position.set(0, 4.55, -4);
  scene.add(keystone);
  for (const sx of [-8.8, 8.8]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.85, 5.1, 1.55), stoneTrimMat);
    col.position.set(sx, 2.55, -4);
    scene.add(col);
  }

  // 5. Stepped sandstone stairs framing A & B elevated platforms
  const addStairs = (x: number, z: number, rotY: number, width = 3.2) => {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const h = 0.22 * (i + 1);
      const step = new THREE.Mesh(new THREE.BoxGeometry(width, h, 0.55), stoneTrimMat);
      step.position.set(0, h / 2, -0.55 + i * 0.5);
      step.receiveShadow = true;
      g.add(step);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
  };
  addStairs(22.5, -3.7, Math.PI, 4.2); // A platform front stairs
  addStairs(15.7, -10.5, Math.PI / 2, 3.8); // A platform Mid side stairs
  addStairs(-23.0, -4.7, Math.PI, 4.2); // B platform front stairs
  addStairs(-16.7, -11.0, -Math.PI / 2, 3.8); // B platform Mid side stairs

  // 6. Striped canvas market awnings with timber poles (frames lanes cleanly above eye level!)
  const addAwning = (
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    rotY: number,
    tiltX: number,
    mat: THREE.Material
  ) => {
    const g = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    cloth.rotation.x = -Math.PI / 2 + tiltX;
    cloth.position.y = y;
    if (!isSoftwareGl) cloth.castShadow = true;
    g.add(cloth);

    // Timber crossbeam & side poles
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.14), woodMat);
    beam.position.set(0, y - Math.sin(tiltX) * (d / 2) - 0.08, d / 2 - 0.08);
    g.add(beam);
    for (const sx of [-w / 2 + 0.15, w / 2 - 0.15]) {
      const poleH = y - Math.sin(tiltX) * (d / 2);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, poleH, 8), woodMat);
      pole.position.set(sx, poleH / 2, d / 2 - 0.08);
      g.add(pole);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
  };
  addAwning(-7.2, 3.65, 13.5, 5.2, 3.2, Math.PI / 2, 0.22, awningRedMat); // Mid west market
  addAwning(7.2, 3.65, 12.0, 5.2, 3.2, -Math.PI / 2, 0.22, awningBlueMat); // Mid east market
  addAwning(29.8, 3.75, -1.5, 5.6, 3.4, -Math.PI / 2, 0.22, awningRedMat); // Site A balcony awning
  addAwning(-30.0, 3.75, -16.0, 5.4, 3.2, Math.PI / 2, 0.22, awningBlueMat); // Site B awning
  addAwning(12.2, 3.7, 25.5, 5.0, 3.0, -Math.PI / 2, 0.22, awningRedMat); // T approach A

  // 7. Ornate woven desert carpets on courtyards & spawns
  const addRug = (x: number, y: number, z: number, w: number, d: number, rotY = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), rugMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotY;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  addRug(-4.8, 0.025, -24.5, 3.4, 2.2, 0.08);
  addRug(4.8, 0.025, -24.5, 3.2, 2.0, -0.05);
  addRug(25.2, 0.72, -13.0, 3.2, 2.4, 0.12);
  addRug(-20.2, 0.72, -14.2, 3.0, 2.2, -0.1);
  addRug(-4.6, 0.025, 25.0, 3.4, 2.2, 0.04);

  // 8. Animated hanging cloth banners fluttering on bastion walls
  const addBanner = (x: number, y: number, z: number, rotY: number, colorHex: number) => {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), ironMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(x, y + 1.15, z);
    rod.rotation.y = rotY;
    scene.add(rod);

    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(1.28, 2.2, 4, 8),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.9, side: THREE.DoubleSide })
    );
    cloth.position.set(x, y, z);
    cloth.rotation.y = rotY;
    cloth.userData.baseRotY = rotY;
    cloth.userData.phase = x * 0.4 + z * 0.3;
    scene.add(cloth);
    banners.push(cloth);
  };
  addBanner(8.7, 2.95, -15, -Math.PI / 2, 0x26547c);
  addBanner(-8.7, 2.95, -15, Math.PI / 2, 0x26547c);
  addBanner(8.7, 2.95, 7.2, -Math.PI / 2, 0x9f3a2e);
  addBanner(-8.7, 2.95, 7.2, Math.PI / 2, 0x9f3a2e);
  addBanner(0, 3.3, -32.8, 0, 0x26547c);
  addBanner(0, 3.3, 32.8, Math.PI, 0x9f3a2e);

  // 9. Animated desert palm trees (curved segmented trunk + swaying multi-frond crowns)
  const addPalm = (x: number, z: number, height = 8.5, lean = 0.16) => {
    const g = new THREE.Group();
    const segs = 6;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < segs; i++) {
      const h = height / segs;
      const rBot = 0.36 - i * 0.032;
      const rTop = 0.32 - i * 0.032;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h * 1.08, 7), palmTrunkMat);
      seg.position.set(cx, cy + h / 2, 0);
      seg.rotation.z = -lean * (i * 0.25 + 0.2);
      g.add(seg);
      cx += Math.sin(lean * (i * 0.25 + 0.2)) * h;
      cy += h;
    }

    const crown = new THREE.Group();
    crown.position.set(cx, cy, 0);
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2;
      const frond = new THREE.Group();
      frond.rotation.y = ang;
      const leaf1 = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 4), palmLeafMat);
      leaf1.scale.set(1, 1, 0.16);
      leaf1.rotation.z = -Math.PI * 0.42;
      leaf1.position.set(1.5, 0.3, 0);
      frond.add(leaf1);
      const leaf2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.2, 4), palmLeafMat);
      leaf2.scale.set(1, 1, 0.14);
      leaf2.rotation.z = -Math.PI * 0.62;
      leaf2.position.set(3.2, -0.45, 0);
      frond.add(leaf2);
      crown.add(frond);
    }
    g.add(crown);
    g.position.set(x, 0, z);
    g.rotation.y = (x * 1.3 + z * 0.7) % (Math.PI * 2);
    g.userData.crown = crown;
    g.userData.phase = x + z;
    scene.add(g);
    palms.push(g);
  };
  addPalm(-38, -22, 10.5, 0.18);
  addPalm(39, -18, 11.2, 0.14);
  addPalm(40, 14, 9.8, 0.16);
  addPalm(-39, 24, 10.8, 0.15);
  addPalm(-14, -38, 12.0, 0.12);
  addPalm(16, -39, 11.0, 0.16);
  addPalm(-18, 39, 10.2, 0.14);
  addPalm(20, 38, 11.5, 0.18);

  // 10. Industrial barrels, stacked sandbags & terracotta amphorae in safe wall corners
  const addBarrel = (x: number, y: number, z: number, red = true) => {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 12), red ? barrelRedMat : barrelBlueMat);
    body.position.y = 0.48;
    b.add(body);
    for (const ry of [0.18, 0.5, 0.82]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.018, 6, 14), ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = ry;
      b.add(hoop);
    }
    b.position.set(x, y, z);
    scene.add(b);
  };
  addBarrel(-8.2, 0, -9.2, true);
  addBarrel(-7.5, 0, -9.8, false);
  addBarrel(8.2, 0, 17.5, true);
  addBarrel(8.3, 0, 18.2, true);
  addBarrel(31.8, 0, -14.2, false);
  addBarrel(31.8, 0, -15.0, true);
  addBarrel(-31.8, 0, -2.5, true);

  const addSandbagStack = (x: number, z: number, rotY = 0) => {
    const g = new THREE.Group();
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < (row === 0 ? 3 : 2); i++) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.38), sandbagMat);
        bag.position.set((i - (row === 0 ? 1 : 0.5)) * 0.62, 0.12 + row * 0.22, 0);
        bag.rotation.y = (i % 2 === 0 ? 0.04 : -0.05);
        g.add(bag);
      }
    }
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
  };
  addSandbagStack(-6.5, -21.8, 0.12);
  addSandbagStack(6.5, -21.8, -0.1);
  addSandbagStack(-29.2, -19.5, 0.45);
  addSandbagStack(29.2, 5.5, -0.35);

  const addAmphora = (x: number, z: number, sc = 1) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), clayMat);
    body.scale.set(1, 1.35, 1);
    body.position.y = 0.34;
    g.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.28, 10), clayMat);
    neck.position.y = 0.72;
    g.add(neck);
    g.scale.setScalar(sc);
    g.position.set(x, 0, z);
    scene.add(g);
  };
  addAmphora(-8.2, -29.8, 1.15);
  addAmphora(-7.4, -30.5, 0.85);
  addAmphora(8.2, 29.8, 1.1);
  addAmphora(15.2, -21.8, 0.95);
  addAmphora(-15.5, 18.2, 1.0);

  // 11. Wall-mounted AC units with spinning fan blades!
  const addAcUnit = (x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.64, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x9aa5b1, roughness: 0.62, metalness: 0.35 })
    );
    g.add(box);
    const grill = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), darkRecessMat);
    grill.position.set(-0.14, 0, 0.215);
    g.add(grill);

    const fan = new THREE.Group();
    fan.position.set(-0.14, 0, 0.22);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.21, 0.015), ironMat);
      blade.rotation.z = (i * Math.PI) / 2;
      blade.position.set(Math.sin((i * Math.PI) / 2) * -0.09, Math.cos((i * Math.PI) / 2) * 0.09, 0);
      fan.add(blade);
    }
    g.add(fan);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    scene.add(g);
    acFans.push(fan);
  };
  addAcUnit(8.6, 3.1, -18.5, -Math.PI / 2);
  addAcUnit(-8.6, 3.1, -12.0, Math.PI / 2);
  addAcUnit(20.5, 2.8, 10.75, 0);
  addAcUnit(-20.5, 2.8, 10.75, 0);

  // 12. Vintage wrought-iron street lampposts with warm amber glass lanterns
  const addLamp = (x: number, z: number) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 4.4, 8), ironMat);
    pole.position.y = 2.2;
    g.add(pole);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.36), ironMat);
    cap.position.y = 4.55;
    g.add(cap);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), lampGlowMat);
    bulb.position.y = 4.38;
    g.add(bulb);
    g.position.set(x, 0, z);
    scene.add(g);
  };
  addLamp(-8.2, -20.5);
  addLamp(8.2, -20.5);
  addLamp(-8.2, 20.5);
  addLamp(8.2, 20.5);

  // 13. Overhead sagging catenary power cables crossing Mid & A courtyard
  const addCable = (a: THREE.Vector3, b: THREE.Vector3, sag = 0.65) => {
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.025, 4, false), ironMat);
    scene.add(tube);
  };
  addCable(new THREE.Vector3(-9.5, 4.7, -14), new THREE.Vector3(9.5, 4.7, -14), 0.7);
  addCable(new THREE.Vector3(-9.5, 4.7, 7), new THREE.Vector3(9.5, 4.7, 7), 0.8);
  addCable(new THREE.Vector3(11.0, 4.7, -14), new THREE.Vector3(33.0, 5.2, -16), 1.1);
  addCable(new THREE.Vector3(-11.0, 4.7, -14), new THREE.Vector3(-33.0, 5.2, -16), 1.1);

  return {
    palms,
    banners,
    acFans,
    clouds,
    update: (time: number, dt: number) => {
      for (const p of palms) {
        const crown = p.userData.crown as THREE.Group;
        const ph = p.userData.phase as number;
        crown.rotation.z = Math.sin(time * 0.9 + ph) * 0.045;
        crown.rotation.x = Math.cos(time * 0.7 + ph * 0.5) * 0.032;
      }
      for (const b of banners) {
        const ph = b.userData.phase as number;
        b.rotation.x = 0.08 + Math.sin(time * 2.1 + ph) * 0.095;
      }
      for (const f of acFans) {
        f.rotation.z += dt * 7.5;
      }
      for (let i = 0; i < clouds.length; i++) {
        clouds[i].position.x += dt * (0.45 + (i % 3) * 0.2);
        if (clouds[i].position.x > 130) clouds[i].position.x = -130;
      }
    },
  };
}
