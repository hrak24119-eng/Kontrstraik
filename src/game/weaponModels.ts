import * as THREE from 'three';
import { getSkinTexture } from './skinTextures';
import { OPERATOR_SKINS, SKINS } from './skins';
import { Team, WeaponId } from './types';

export interface ViewModelHandle {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  magGroup: THREE.Group;
  boltGroup: THREE.Group;
  shellEjectPoint: THREE.Object3D;
  magHomePos: THREE.Vector3;
  boltHomePos: THREE.Vector3;
  applySkin: (skinId?: string, floatValue?: number) => void;
}

const DEFAULT_METAL = new THREE.MeshStandardMaterial({
  color: 0x262c34,
  roughness: 0.34,
  metalness: 0.86,
});

const GUN_STEEL = new THREE.MeshStandardMaterial({
  color: 0x3b444f,
  roughness: 0.28,
  metalness: 0.88,
});

const DARK_POLYMER = new THREE.MeshStandardMaterial({
  color: 0x1a1d22,
  roughness: 0.72,
  metalness: 0.12,
});

const WOOD_STOCK = new THREE.MeshStandardMaterial({
  color: 0x7c4420,
  roughness: 0.58,
  metalness: 0.06,
});

const BRASS_MAT = new THREE.MeshStandardMaterial({
  color: 0xd9a84e,
  roughness: 0.24,
  metalness: 0.94,
});

const GLOVE_MAT = new THREE.MeshStandardMaterial({
  color: 0x22262d,
  roughness: 0.8,
  metalness: 0.08,
});

const GLOVE_ARMOR_MAT = new THREE.MeshStandardMaterial({
  color: 0x14171c,
  roughness: 0.5,
  metalness: 0.25,
});

const SKIN_HAND_MAT = new THREE.MeshStandardMaterial({
  color: 0xc89a76,
  roughness: 0.72,
  metalness: 0.02,
});

const SLEEVE_CT = new THREE.MeshStandardMaterial({
  color: 0x294159,
  roughness: 0.86,
  metalness: 0.04,
});

const SLEEVE_T = new THREE.MeshStandardMaterial({
  color: 0x6f5a3e,
  roughness: 0.86,
  metalness: 0.04,
});

const WATCH_BAND_MAT = new THREE.MeshStandardMaterial({
  color: 0x121417,
  roughness: 0.4,
  metalness: 0.5,
});

const RED_DOT_MAT = new THREE.MeshBasicMaterial({
  color: 0xff3b30,
});

const TRITIUM_MAT = new THREE.MeshBasicMaterial({
  color: 0x38ef7d,
});

/**
 * Multi-layered cross-star tactical muzzle flash (bright white core + amber radial petals)
 */
function createRichMuzzleFlash(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.048, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0.96, depthWrite: false })
  );
  core.scale.set(0.85, 0.85, 1.5);
  g.add(core);

  const petalMat = new THREE.MeshBasicMaterial({
    color: 0xffad33,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 4; i++) {
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.17, 4), petalMat);
    petal.rotation.z = (i * Math.PI) / 2;
    petal.rotation.x = Math.PI / 2 - 0.35;
    petal.position.set(
      Math.cos((i * Math.PI) / 2) * 0.045,
      Math.sin((i * Math.PI) / 2) * 0.045,
      -0.06
    );
    g.add(petal);
  }
  const streak = new THREE.Mesh(
    new THREE.ConeGeometry(0.04, 0.24, 5),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.78, depthWrite: false })
  );
  streak.rotation.x = -Math.PI / 2;
  streak.position.z = -0.11;
  g.add(streak);
  g.visible = false;
  return g;
}

/**
 * Builds an articulated, realistic gloved hand with knuckles, thumb & cuffed forearm sleeve.
 * Arms extend deeply toward the lower-right / lower-left corners so they NEVER look floating!
 */
function addTacticalArm(
  parent: THREE.Group,
  handPos: THREE.Vector3,
  elbowPos: THREE.Vector3,
  sleeveMat: THREE.Material,
  side: 'left' | 'right',
  withWatch = false
) {
  // Hand palm + armored knuckle guard
  const hand = new THREE.Group();
  hand.position.copy(handPos);

  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.054, 0.088), GLOVE_MAT);
  hand.add(palm);

  const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.018, 0.036), GLOVE_ARMOR_MAT);
  knuckle.position.set(0, 0.024, -0.022);
  hand.add(knuckle);

  // Wrapped fingers silhouette
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.044, 0.022), SKIN_HAND_MAT);
    f.position.set(-0.022 + i * 0.015, -0.008, -0.045);
    f.rotation.x = 0.55;
    hand.add(f);
  }
  // Thumb
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.026, 0.048), GLOVE_MAT);
  thumb.position.set(side === 'right' ? -0.036 : 0.036, 0.012, -0.012);
  thumb.rotation.z = side === 'right' ? 0.5 : -0.5;
  hand.add(thumb);
  parent.add(hand);

  // Smooth forearm cylinder connecting wrist right into off-screen shoulder/elbow
  const delta = new THREE.Vector3().subVectors(elbowPos, handPos);
  const len = delta.length();
  const armGeo = new THREE.CylinderGeometry(0.036, 0.052, len, 10);
  const arm = new THREE.Mesh(armGeo, sleeveMat);
  const mid = new THREE.Vector3().addVectors(handPos, elbowPos).multiplyScalar(0.5);
  arm.position.copy(mid);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), delta.clone().normalize());
  parent.add(arm);

  // Tactical sleeve cuff near wrist
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.038, 10), GLOVE_ARMOR_MAT);
  cuff.position.copy(handPos).lerp(elbowPos, 0.14);
  cuff.quaternion.copy(arm.quaternion);
  parent.add(cuff);

  // Wristwatch accent on left wrist
  if (withWatch) {
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.018, 10), WATCH_BAND_MAT);
    watch.position.copy(handPos).lerp(elbowPos, 0.08);
    watch.quaternion.copy(arm.quaternion);
    parent.add(watch);
    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.026), GUN_STEEL);
    dial.position.copy(watch.position);
    dial.position.y += 0.035;
    parent.add(dial);
  }
}

export function setWeaponWoodTexture(woodTex: THREE.Texture, metalBump: THREE.Texture) {
  WOOD_STOCK.map = woodTex;
  WOOD_STOCK.color.setHex(0xffffff);
  WOOD_STOCK.needsUpdate = true;

  GUN_STEEL.bumpMap = metalBump;
  GUN_STEEL.bumpScale = 0.008;
  GUN_STEEL.needsUpdate = true;

  DEFAULT_METAL.bumpMap = metalBump;
  DEFAULT_METAL.bumpScale = 0.006;
  DEFAULT_METAL.needsUpdate = true;
}

export function buildViewModel(
  weaponId: WeaponId,
  team: Team,
  skinId?: string,
  floatValue = 0.08,
  operatorSkinId?: string
): ViewModelHandle {
  const group = new THREE.Group();
  const paintedParts: THREE.Mesh[] = [];
  const magGroup = new THREE.Group();
  const boltGroup = new THREE.Group();
  group.add(magGroup);
  group.add(boltGroup);

  const baseBodyMat = new THREE.MeshStandardMaterial({
    color: weaponId === 'knife' ? 0xd4dbe3 : 0x3b424c,
    roughness: weaponId === 'knife' ? 0.15 : 0.3,
    metalness: weaponId === 'knife' ? 0.95 : 0.78,
  });

  const addPainted = (mesh: THREE.Mesh, target: THREE.Object3D = group) => {
    mesh.material = baseBodyMat;
    paintedParts.push(mesh);
    target.add(mesh);
  };

  const op = operatorSkinId ? OPERATOR_SKINS[operatorSkinId] : undefined;
  const sleeveMat = op
    ? new THREE.MeshStandardMaterial({
        color: op.uniformColor,
        roughness: 0.78,
        metalness: 0.14,
      })
    : team === 'CT'
      ? SLEEVE_CT
      : SLEEVE_T;
  const muzzlePoint = new THREE.Object3D();
  const shellEjectPoint = new THREE.Object3D();
  shellEjectPoint.position.set(0.045, 0.03, -0.14);
  group.add(shellEjectPoint);
  const muzzleFlash = createRichMuzzleFlash();

  if (weaponId === 'knife') {
    // Classic tactical KA-BAR combat knife (clip-point Bowie blade, fuller, crossguard, stacked leather handle, steel pommel)
    const knifeRoot = new THREE.Group();
    knifeRoot.rotation.set(0.08, 0.12, -0.08);
    knifeRoot.position.set(0.0, -0.02, -0.06);
    group.add(knifeRoot);

    // Clip-point Bowie blade silhouette (ExtrudeGeometry) extending forward (-Z)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, -0.024);     // heel near guard (bottom edge)
    bladeShape.lineTo(0.185, -0.024); // straight razor edge
    bladeShape.quadraticCurveTo(0.245, -0.018, 0.285, 0.008); // upward belly to needle tip
    bladeShape.lineTo(0.215, 0.028);  // iconic KA-BAR concave clip-point bevel
    bladeShape.lineTo(0, 0.026);      // flat spine to guard
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.009,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.0025,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0, -0.0045);
    const blade = new THREE.Mesh(bladeGeo, baseBodyMat);
    blade.rotation.y = Math.PI / 2;
    blade.position.set(0, 0.032, -0.048);
    addPainted(blade, knifeRoot);

    // Machined fuller (blood groove) along both faces of the blade
    const fullerMat = new THREE.MeshStandardMaterial({
      color: 0x1d2228,
      roughness: 0.42,
      metalness: 0.85,
    });
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.145), fullerMat);
    fuller.position.set(0, 0.044, -0.145);
    knifeRoot.add(fuller);

    // Razor edge polished steel highlight strip
    const edgeStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.004, 0.005, 0.195),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.96 })
    );
    edgeStrip.position.set(0, 0.008, -0.15);
    knifeRoot.add(edgeStrip);

    // Heavy flat dark-steel crossguard
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.092, 0.018), DEFAULT_METAL);
    guard.position.set(0, 0.03, -0.042);
    knifeRoot.add(guard);

    // Stacked leather / ribbed grip handle (authentic KA-BAR alternating dark brown & black rings)
    const leatherDark = new THREE.MeshStandardMaterial({ color: 0x452817, roughness: 0.72, metalness: 0.06 });
    const leatherLight = new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.68, metalness: 0.06 });
    const handleCore = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.135, 12), leatherDark);
    handleCore.rotation.x = Math.PI / 2;
    handleCore.position.set(0, 0.024, 0.032);
    knifeRoot.add(handleCore);
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0235, 0.0235, 0.009, 12),
        i % 2 === 0 ? leatherLight : leatherDark
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.024, -0.022 + i * 0.021);
      knifeRoot.add(ring);
    }

    // Thick riveted steel butt cap / pommel
    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.024, 12), DEFAULT_METAL);
    pommel.rotation.x = Math.PI / 2;
    pommel.position.set(0, 0.024, 0.106);
    knifeRoot.add(pommel);
    const pommelBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.028, 8), GUN_STEEL);
    pommelBolt.rotation.x = Math.PI / 2;
    pommelBolt.position.set(0, 0.024, 0.108);
    knifeRoot.add(pommelBolt);

    // Subtle slash arc trail mesh shown briefly during swing!
    const slashArc = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.26, 20, 1, -0.9, 1.8),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    slashArc.rotation.set(0.3, Math.PI / 2, 0.2);
    slashArc.position.set(0, 0.05, -0.2);
    slashArc.name = 'knifeSlashArc';
    slashArc.visible = false;
    muzzleFlash.add(slashArc);

    addTacticalArm(group, new THREE.Vector3(0.006, 0.002, 0.015), new THREE.Vector3(0.24, -0.28, 0.44), sleeveMat, 'right', false);
    muzzlePoint.position.set(0, 0.04, -0.36);
    muzzleFlash.position.set(0, 0.03, -0.2);
    // Keep only the slash arc visible for knife (hide gunshot core/petals)
    for (const child of muzzleFlash.children) {
      if (child.name !== 'knifeSlashArc') child.visible = false;
    }
    group.add(muzzleFlash);
    group.add(muzzlePoint);
  } else if (weaponId === 'usp' || weaponId === 'glock' || weaponId === 'p250' || weaponId === 'deagle') {
    const isDeagle = weaponId === 'deagle';
    const isSilenced = weaponId === 'usp';
    const slideLen = isDeagle ? 0.30 : 0.22;
    const slideH = isDeagle ? 0.056 : 0.042;
    const slideW = isDeagle ? 0.044 : 0.034;

    // Animated blowback slide group
    boltGroup.position.set(0, 0.024, -0.155);
    const slide = new THREE.Mesh(new THREE.BoxGeometry(slideW, slideH, slideLen), baseBodyMat);
    addPainted(slide, boltGroup);

    // Beveled top flat & rear serrations on slide
    const slideTop = new THREE.Mesh(new THREE.BoxGeometry(slideW * 0.82, 0.008, slideLen * 0.96), baseBodyMat);
    slideTop.position.set(0, slideH / 2 + 0.003, 0);
    addPainted(slideTop, boltGroup);
    for (let i = 0; i < 4; i++) {
      const ser = new THREE.Mesh(new THREE.BoxGeometry(slideW + 0.003, slideH * 0.65, 0.006), DEFAULT_METAL);
      ser.position.set(0, 0, slideLen / 2 - 0.025 - i * 0.013);
      boltGroup.add(ser);
    }
    // Ejection port cutout
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.05), BRASS_MAT);
    port.position.set(slideW / 2 - 0.001, 0.008, -0.02);
    boltGroup.add(port);

    // Glowing tritium night sights
    const rearSightL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.012, 0.014), DEFAULT_METAL);
    rearSightL.position.set(-0.009, slideH / 2 + 0.009, slideLen / 2 - 0.016);
    boltGroup.add(rearSightL);
    const rearSightR = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.012, 0.014), DEFAULT_METAL);
    rearSightR.position.set(0.009, slideH / 2 + 0.009, slideLen / 2 - 0.016);
    boltGroup.add(rearSightR);
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.013, 0.012), TRITIUM_MAT);
    frontSight.position.set(0, slideH / 2 + 0.009, -slideLen / 2 + 0.014);
    boltGroup.add(frontSight);

    // Lower polymer frame + accessory rail
    const frame = new THREE.Mesh(new THREE.BoxGeometry(slideW * 0.92, 0.028, slideLen * 0.92), DARK_POLYMER);
    frame.position.set(0, -0.009, -0.145);
    group.add(frame);
    const underRail = new THREE.Mesh(new THREE.BoxGeometry(slideW * 0.72, 0.01, 0.07), DEFAULT_METAL);
    underRail.position.set(0, -0.026, -0.21);
    group.add(underRail);

    // Grip + trigger guard + trigger
    const grip = new THREE.Mesh(new THREE.BoxGeometry(slideW * 0.9, 0.115, 0.05), DARK_POLYMER);
    grip.rotation.x = 0.25;
    grip.position.set(0, -0.068, -0.068);
    group.add(grip);

    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.054), DARK_POLYMER);
    guard.position.set(0, -0.044, -0.125);
    group.add(guard);
    const guardF = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.028, 0.008), DARK_POLYMER);
    guardF.position.set(0, -0.03, -0.15);
    group.add(guardF);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.008), GUN_STEEL);
    trigger.rotation.x = 0.25;
    trigger.position.set(0, -0.03, -0.116);
    group.add(trigger);

    // Animated magazine
    magGroup.position.set(0, -0.072, -0.068);
    const magBody = new THREE.Mesh(new THREE.BoxGeometry(slideW * 0.65, 0.115, 0.036), DEFAULT_METAL);
    magBody.rotation.x = 0.25;
    magGroup.add(magBody);
    const magPlate = new THREE.Mesh(new THREE.BoxGeometry(slideW * 0.85, 0.014, 0.048), DARK_POLYMER);
    magPlate.position.set(0, -0.058, 0.014);
    magPlate.rotation.x = 0.25;
    magGroup.add(magPlate);

    if (isSilenced) {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.23, 16), DEFAULT_METAL);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.02, -0.375);
      group.add(supp);
      const suppRing = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.018, 16), GUN_STEEL);
      suppRing.rotation.x = Math.PI / 2;
      suppRing.position.set(0, 0.02, -0.275);
      group.add(suppRing);
      muzzlePoint.position.set(0, 0.02, -0.5);
    } else {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 10), GUN_STEEL);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.022, -0.155 - slideLen / 2 - 0.018);
      group.add(barrel);
      muzzlePoint.position.set(0, 0.022, -0.155 - slideLen / 2 - 0.045);
    }

    addTacticalArm(group, new THREE.Vector3(0.008, -0.072, -0.055), new THREE.Vector3(0.24, -0.26, 0.42), sleeveMat, 'right', false);
    addTacticalArm(group, new THREE.Vector3(-0.026, -0.078, -0.088), new THREE.Vector3(-0.34, -0.29, 0.40), sleeveMat, 'left', true);

    muzzleFlash.position.copy(muzzlePoint.position);
    group.add(muzzleFlash);
    group.add(muzzlePoint);
  } else {
    // Detailed Rifles, SMGs & Bolt-Action Snipers
    const isSniper = weaponId === 'awp' || weaponId === 'ssg08';
    const isAk = weaponId === 'ak47';
    const isSmg = weaponId === 'mp7' || weaponId === 'p90';
    const isM4 = weaponId === 'm4a4' || weaponId === 'famas';

    const recLen = isSniper ? 0.36 : isSmg ? 0.25 : 0.32;
    const barrelLen = isSniper ? 0.48 : isSmg ? 0.16 : 0.27;
    const stockMat = isAk ? WOOD_STOCK : DARK_POLYMER;

    // Lower + upper sculpted receiver body
    const lowerRec = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.044, recLen * 0.94), DEFAULT_METAL);
    lowerRec.position.set(0, -0.01, -0.13);
    group.add(lowerRec);

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.056, recLen), baseBodyMat);
    receiver.position.set(0, 0.028, -0.14);
    addPainted(receiver);

    // Top Picatinny rail with individual tooth notches
    const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, recLen * 0.92), DEFAULT_METAL);
    railBase.position.set(0, 0.062, -0.135);
    group.add(railBase);
    for (let i = 0; i < 8; i++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.016), GUN_STEEL);
      notch.position.set(0, 0.069, -0.25 + i * 0.034);
      group.add(notch);
    }

    // Animated bolt carrier / charging handle
    boltGroup.position.set(0.032, 0.034, -0.12);
    const boltBody = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.02, 0.08), GUN_STEEL);
    boltGroup.add(boltBody);
    const boltKnob = isSniper
      ? new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), GUN_STEEL)
      : new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.012, 0.018), DEFAULT_METAL);
    boltKnob.position.set(0.018, 0, 0.018);
    boltGroup.add(boltKnob);

    // Brass dust cover / ejection port accent on right side
    const ejectPort = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.064), DEFAULT_METAL);
    ejectPort.position.set(0.029, 0.026, -0.135);
    group.add(ejectPort);

    // Handguard with tactical side rails & grip
    const hgLen = isSmg ? 0.13 : isSniper ? 0.24 : 0.21;
    const hgZ = -0.14 - recLen / 2 - hgLen / 2;
    const handguard = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.062, hgLen),
      isAk ? WOOD_STOCK : baseBodyMat
    );
    handguard.position.set(0, 0.01, hgZ);
    if (isAk) {
      group.add(handguard);
      // Iconic AK upper gas tube above barrel
      const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, hgLen * 1.15, 10), DEFAULT_METAL);
      gasTube.rotation.x = Math.PI / 2;
      gasTube.position.set(0, 0.056, hgZ - 0.02);
      group.add(gasTube);
    } else {
      addPainted(handguard);
      // Side quad-rails
      const sideRailL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, hgLen * 0.85), DEFAULT_METAL);
      sideRailL.position.set(-0.03, 0.012, hgZ);
      group.add(sideRailL);
      const sideRailR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, hgLen * 0.85), DEFAULT_METAL);
      sideRailR.position.set(0.03, 0.012, hgZ);
      group.add(sideRailR);
    }

    // Angled / vertical foregrip for rifles & MP7
    if (isM4 || weaponId === 'mp7') {
      const fg = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.078, 0.032), DARK_POLYMER);
      fg.position.set(0, -0.048, hgZ + 0.02);
      fg.rotation.x = isM4 ? 0.3 : 0.08;
      group.add(fg);
    }

    // Precision fluted barrel + muzzle brake / suppressor
    const barrelCenterZ = hgZ - hgLen / 2 - barrelLen / 2 + 0.03;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(isSniper ? 0.015 : 0.013, isSniper ? 0.019 : 0.016, barrelLen, 14),
      DEFAULT_METAL
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.022, barrelCenterZ);
    group.add(barrel);

    // Front iron sight post on AK/M4
    if (!isSniper) {
      const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.048, 0.02), DEFAULT_METAL);
      frontPost.position.set(0, 0.056, barrelCenterZ + barrelLen * 0.14);
      group.add(frontPost);
    }

    // Multi-chamber muzzle brake or suppressor
    const muzzleZ = barrelCenterZ - barrelLen / 2;
    if (weaponId === 'm4a4') {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 16), DEFAULT_METAL);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.022, muzzleZ - 0.055);
      group.add(supp);
      muzzlePoint.position.set(0, 0.022, muzzleZ - 0.13);
    } else {
      const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.019, 0.072, 10), GUN_STEEL);
      brake.rotation.x = Math.PI / 2;
      brake.position.set(0, 0.022, muzzleZ - 0.024);
      group.add(brake);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.012, 0.014), DARK_POLYMER);
      slit.position.set(0, 0.022, muzzleZ - 0.032);
      group.add(slit);
      muzzlePoint.position.set(0, 0.022, muzzleZ - 0.068);
    }

    // Sniper folded bipod legs
    if (isSniper) {
      for (const sx of [-0.03, 0.03]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.22, 8), DEFAULT_METAL);
        leg.rotation.x = Math.PI / 2;
        leg.position.set(sx, -0.024, hgZ - 0.06);
        group.add(leg);
      }
    }

    // Animated Magazine group
    if (weaponId === 'p90') {
      magGroup.position.set(0, 0.074, -0.19);
      const p90Shell = new THREE.Mesh(
        new THREE.BoxGeometry(0.048, 0.028, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.65, roughness: 0.25, metalness: 0.2 })
      );
      magGroup.add(p90Shell);
      // Visible brass rounds inside translucent P90 magazine!
      for (let i = 0; i < 8; i++) {
        const round = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.038, 6), BRASS_MAT);
        round.rotation.z = Math.PI / 2;
        round.position.set(0, 0, -0.095 + i * 0.026);
        magGroup.add(round);
      }
    } else if (isAk) {
      // Classic curved AK bakelite/steel magazine via ExtrudeGeometry
      const magShape = new THREE.Shape();
      magShape.moveTo(-0.028, 0);
      magShape.lineTo(0.028, 0);
      magShape.quadraticCurveTo(0.038, -0.095, 0.012, -0.185);
      magShape.lineTo(-0.046, -0.175);
      magShape.quadraticCurveTo(-0.018, -0.09, -0.028, 0);
      const magGeo = new THREE.ExtrudeGeometry(magShape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 1 });
      const mag = new THREE.Mesh(magGeo, new THREE.MeshStandardMaterial({ color: 0x6b3a24, roughness: 0.52, metalness: 0.15 }));
      mag.rotation.y = Math.PI / 2;
      mag.position.set(-0.015, 0.012, -0.2);
      magGroup.position.set(0, -0.02, -0.01);
      magGroup.add(mag);
    } else {
      magGroup.position.set(0, -0.095, -0.2);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, isSniper ? 0.12 : 0.155, 0.056), DEFAULT_METAL);
      mag.rotation.x = -0.12;
      magGroup.add(mag);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.064), DARK_POLYMER);
      plate.position.set(0, isSniper ? -0.062 : -0.08, -0.01);
      magGroup.add(plate);
    }

    // Pistol grip, buffer tube & sculpted buttstock
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.115, 0.048), DARK_POLYMER);
    grip.rotation.x = 0.28;
    grip.position.set(0, -0.066, -0.032);
    group.add(grip);

    const bufferTube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 10), DEFAULT_METAL);
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.016, 0.09);
    group.add(bufferTube);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.10, 0.19), stockMat);
    stock.position.set(0, -0.012, 0.155);
    group.add(stock);
    const buttPad = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.112, 0.022), DARK_POLYMER);
    buttPad.position.set(0, -0.014, 0.252);
    group.add(buttPad);

    // Optics: dual-ring scope for snipers, holographic red-dot reflex sight for rifles/SMGs!
    if (isSniper) {
      const mountF = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.028), GUN_STEEL);
      mountF.position.set(0, 0.082, -0.22);
      group.add(mountF);
      const mountR = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.028), GUN_STEEL);
      mountR.position.set(0, 0.082, -0.09);
      group.add(mountR);

      const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.025, 0.30, 16), DEFAULT_METAL);
      scopeTube.rotation.x = Math.PI / 2;
      scopeTube.position.set(0, 0.108, -0.15);
      group.add(scopeTube);

      const bellF = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.029, 0.08, 16), baseBodyMat);
      bellF.rotation.x = Math.PI / 2;
      bellF.position.set(0, 0.108, -0.305);
      addPainted(bellF);

      const bellR = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.027, 0.06, 16), DEFAULT_METAL);
      bellR.rotation.x = Math.PI / 2;
      bellR.position.set(0, 0.108, 0.005);
      group.add(bellR);

      // Elevation & windage adjustment turrets
      const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.026, 10), GUN_STEEL);
      turretTop.position.set(0, 0.142, -0.15);
      group.add(turretTop);
      const turretSide = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.024, 10), GUN_STEEL);
      turretSide.rotation.z = Math.PI / 2;
      turretSide.position.set(0.036, 0.108, -0.15);
      group.add(turretSide);

      // Coated sapphire glass lens
      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.028, 18),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.04, metalness: 0.92 })
      );
      lens.position.set(0, 0.108, 0.036);
      group.add(lens);
    } else if (isM4 || weaponId === 'mp7') {
      // Sleek holographic reflex sight with glowing red dot
      const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.07), DARK_POLYMER);
      sightBase.position.set(0, 0.075, -0.12);
      group.add(sightBase);
      const hoodL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.038, 0.056), GUN_STEEL);
      hoodL.position.set(-0.02, 0.098, -0.12);
      group.add(hoodL);
      const hoodR = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.038, 0.056), GUN_STEEL);
      hoodR.position.set(0.02, 0.098, -0.12);
      group.add(hoodR);
      const hoodT = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.006, 0.056), GUN_STEEL);
      hoodT.position.set(0, 0.118, -0.12);
      group.add(hoodT);
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.034, 0.032),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, side: THREE.DoubleSide })
      );
      glass.position.set(0, 0.098, -0.12);
      group.add(glass);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.003, 6, 6), RED_DOT_MAT);
      dot.position.set(0, 0.098, -0.118);
      group.add(dot);
    }

    // Properly anchored, articulated forearms reaching cleanly off-screen!
    addTacticalArm(
      group,
      new THREE.Vector3(0.012, -0.068, -0.026),
      new THREE.Vector3(0.24, -0.32, 0.44),
      sleeveMat,
      'right',
      false
    );
    addTacticalArm(
      group,
      new THREE.Vector3(-0.018, -0.032, hgZ + 0.015),
      new THREE.Vector3(-0.34, -0.32, 0.36),
      sleeveMat,
      'left',
      true
    );

    muzzleFlash.position.copy(muzzlePoint.position);
    group.add(muzzleFlash);
    group.add(muzzlePoint);
  }

  const applySkin = (nextSkinId?: string, nextFloat = floatValue) => {
    const skin = nextSkinId ? SKINS[nextSkinId] : undefined;
    if (skin) {
      const tex = getSkinTexture(skin, nextFloat);
      baseBodyMat.map = tex;
      baseBodyMat.color.setHex(0xffffff);
      baseBodyMat.roughness = skin.pattern === 'gold' || skin.pattern === 'fade' || skin.pattern === 'doppler' ? 0.16 : 0.3;
      baseBodyMat.metalness = skin.pattern === 'gold' || skin.pattern === 'doppler' ? 0.92 : 0.58;
      baseBodyMat.needsUpdate = true;
    } else {
      baseBodyMat.map = null;
      baseBodyMat.color.setHex(weaponId === 'knife' ? 0xd4dbe3 : weaponId === 'awp' ? 0x3b4e3c : 0x3f4752);
      baseBodyMat.roughness = weaponId === 'knife' ? 0.15 : 0.34;
      baseBodyMat.metalness = weaponId === 'knife' ? 0.95 : 0.76;
      baseBodyMat.needsUpdate = true;
    }
  };

  applySkin(skinId, floatValue);
  return {
    group,
    muzzlePoint,
    muzzleFlash,
    magGroup,
    boltGroup,
    shellEjectPoint,
    magHomePos: magGroup.position.clone(),
    boltHomePos: boltGroup.position.clone(),
    applySkin,
  };
}

export interface CharacterModelHandle {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  weaponPivot: THREE.Group;
  muzzleFlash: THREE.Group;
  shadow: THREE.Mesh;
  setHitFlash: (active: boolean) => void;
  operatorSkinId?: string;
}

export function buildCharacterModel(
  team: Team,
  contactShadowTex: THREE.Texture,
  operatorSkinId?: string
): CharacterModelHandle {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Grounded contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.66, 20),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  const isCT = team === 'CT';
  const op = operatorSkinId ? OPERATOR_SKINS[operatorSkinId] : undefined;

  const uniformMat = new THREE.MeshStandardMaterial({
    color: op ? op.uniformColor : isCT ? 0x2c3c4f : 0x6f563d,
    roughness: 0.9,
    metalness: 0.02,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: op ? op.vestColor : isCT ? 0x1e242b : 0x352c22,
    roughness: 0.72,
    metalness: 0.14,
  });
  const pouchMat = new THREE.MeshStandardMaterial({
    color: op ? op.pouchColor : isCT ? 0x2b3642 : 0x4d3f2f,
    roughness: 0.88,
    metalness: 0.04,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: op ? op.helmetColor : isCT ? 0x25303b : 0x8d7252,
    roughness: 0.48,
    metalness: 0.18,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: op ? op.pantsColor : isCT ? 0x232f3d : 0x473c32,
    roughness: 0.92,
    metalness: 0.02,
  });
  // Realistic matte tactical nylon/leather patch — ZERO neon glow!
  const accentMat = new THREE.MeshStandardMaterial({
    color: op ? op.accentColor : isCT ? 0x4f6478 : 0x8c6d46,
    roughness: 0.78,
    metalness: 0.08,
  });
  // Realistic dark smoked ballistic goggles/visor (reflective glass, ZERO emissive!)
  const visorMat = new THREE.MeshStandardMaterial({
    color: op ? op.visorColor : isCT ? 0x1b2430 : 0x2b2218,
    roughness: 0.1,
    metalness: 0.9,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: op ? op.gloveColor : 0x1c1f24,
    roughness: 0.76,
    metalness: 0.08,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc99c7c,
    roughness: 0.78,
    metalness: 0.01,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    roughness: 0.78,
    metalness: 0.1,
  });

  // Sculpted articulated leg (tapered cylinder thigh, armored knee cap, shin gaiter, detailed boot)
  const buildLeg = (xOff: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.86, 0);
    body.add(hip);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.098, 0.42, 10),
      pantsMat
    );
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    // Tactical thigh strap
    const strap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.116, 0.112, 0.055, 10),
      vestMat
    );
    strap.position.set(0, -0.18, 0);
    hip.add(strap);

    // Drop-leg holster & spare mag on right thigh
    if (xOff > 0) {
      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.21, 0.13), vestMat);
      holster.position.set(0.12, -0.19, 0.01);
      hip.add(holster);
      const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.08), accentMat);
      pistolGrip.position.set(0.125, -0.075, 0.03);
      hip.add(pistolGrip);
    } else {
      const thighPouch = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.12), pouchMat);
      thighPouch.position.set(-0.115, -0.18, 0.01);
      hip.add(thighPouch);
    }

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    // Rounded hard-shell knee guard
    const padShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.092, 10, 8),
      vestMat
    );
    padShell.scale.set(1.0, 0.9, 0.72);
    padShell.position.set(0, 0, -0.085);
    knee.add(padShell);
    const padCore = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.04), accentMat);
    padCore.position.set(0, 0, -0.135);
    knee.add(padCore);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.082, 0.34, 10),
      pantsMat
    );
    shin.position.set(0, -0.17, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Combat boot (ankle cuff + sculpted toe box + lug sole)
    const ankle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.092, 0.11, 10),
      bootMat
    );
    ankle.position.set(0, -0.32, 0);
    knee.add(ankle);
    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.28), bootMat);
    bootFoot.position.set(0, -0.38, -0.05);
    knee.add(bootFoot);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.086, 10, 6), bootMat);
    toeCap.scale.set(1.02, 0.56, 1.0);
    toeCap.position.set(0, -0.385, -0.16);
    knee.add(toeCap);

    return { hip, knee };
  };

  const left = buildLeg(-0.145);
  const right = buildLeg(0.145);

  // Articulated upper torso group
  const torso = new THREE.Group();
  torso.position.set(0, 0.86, 0);
  body.add(torso);

  // Pelvis / armored hip belt
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.22, 0.14, 12),
    uniformMat
  );
  pelvis.scale.set(1.12, 1, 0.78);
  pelvis.position.set(0, 0.02, 0);
  torso.add(pelvis);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.255, 0.09, 12),
    vestMat
  );
  belt.scale.set(1.12, 1, 0.82);
  belt.position.set(0, 0.06, 0);
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.04), accentMat);
  buckle.position.set(0, 0.06, -0.215);
  torso.add(buckle);

  for (const sx of [-0.27, 0.27]) {
    const bp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.15), pouchMat);
    bp.position.set(sx, 0.06, 0.01);
    torso.add(bp);
  }

  // Tapered athletic chest
  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.285, 0.23, 0.56, 12),
    uniformMat
  );
  chest.scale.set(1.06, 1, 0.68);
  chest.position.set(0, 0.35, 0);
  chest.castShadow = true;
  torso.add(chest);

  // Sculpted front/back ballistic plate carrier vest
  const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.41, 0.12), vestMat);
  plateFront.position.set(0, 0.36, -0.15);
  torso.add(plateFront);
  const plateBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.12), vestMat);
  plateBack.position.set(0, 0.36, 0.15);
  torso.add(plateBack);
  const chestChevron = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.048, 0.03), accentMat);
  chestChevron.position.set(0, 0.46, -0.215);
  torso.add(chestChevron);

  // Angled side armor straps + magazine pouches
  for (let i = -1; i <= 1; i++) {
    const mp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.075), pouchMat);
    mp.position.set(i * 0.135, 0.24, -0.22);
    torso.add(mp);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.08), vestMat);
    flap.position.set(i * 0.135, 0.305, -0.222);
    torso.add(flap);
  }

  // Sculpted armored shoulder pauldrons & collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.25, 0.12, 12),
    vestMat
  );
  collar.position.set(0, 0.61, 0);
  torso.add(collar);
  for (const sx of [-0.31, 0.31]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 10, 8),
      vestMat
    );
    pauldron.scale.set(0.88, 0.85, 1.05);
    pauldron.position.set(sx, 0.54, 0);
    torso.add(pauldron);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.16), accentMat);
    stripe.position.set(sx + (sx > 0 ? 0.095 : -0.095), 0.54, 0);
    torso.add(stripe);
  }

  // Tactical comms radio + antenna
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.055), vestMat);
  radio.position.set(-0.175, 0.52, -0.21);
  torso.add(radio);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.28, 6), DEFAULT_METAL);
  antenna.position.set(-0.18, 0.72, -0.205);
  torso.add(antenna);

  // Sleek low-profile tactical backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.14), pouchMat);
  pack.position.set(0, 0.36, 0.255);
  torso.add(pack);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.30, 8), vestMat);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.set(0, 0.54, 0.24);
  torso.add(packTop);
  const packAccent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.03), accentMat);
  packAccent.position.set(0, 0.42, 0.33);
  torso.add(packAccent);

  // Neck + sculpted head & high-detail tactical helmet / headgear
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.12, 10), vestMat);
  neck.position.set(0, 0.67, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.81, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.162, 14, 12), skinMat);
  skull.scale.set(0.94, 1.06, 0.98);
  skull.castShadow = true;
  head.add(skull);

  // Full tactical balaclava / respirator jaw guard
  const mask = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155, 0.142, 0.145, 12),
    vestMat
  );
  mask.position.set(0, -0.065, 0);
  head.add(mask);

  if (isCT || op) {
    // High-cut Ops-Core FAST ballistic helmet (smooth rounded dome!)
    const helmetDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.192, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      helmetMat
    );
    helmetDome.scale.set(0.98, 1.04, 1.06);
    helmetDome.position.set(0, 0.015, 0.01);
    head.add(helmetDome);

    const helmetRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.184, 0.016, 6, 18),
      vestMat
    );
    helmetRim.rotation.x = Math.PI / 2;
    helmetRim.position.set(0, 0.025, 0.01);
    head.add(helmetRim);

    // Side rails & Peltor comms earcups + boom mic
    for (const sx of [-0.185, 0.185]) {
      const earcup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.064, 0.064, 0.055, 10),
        vestMat
      );
      earcup.rotation.z = Math.PI / 2;
      earcup.position.set(sx, -0.015, 0.015);
      head.add(earcup);
      const earTrim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.06, 8),
        accentMat
      );
      earTrim.rotation.z = Math.PI / 2;
      earTrim.position.set(sx, -0.015, 0.015);
      head.add(earTrim);
    }

    // NVG shroud + dual-tube folded night-vision optic mount
    const nvgShroud = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.065, 0.045), vestMat);
    nvgShroud.position.set(0, 0.095, -0.19);
    head.add(nvgShroud);
    for (const sx of [-0.036, 0.036]) {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.085, 8),
        DEFAULT_METAL
      );
      tube.rotation.x = Math.PI / 2 - 0.55;
      tube.position.set(sx, 0.145, -0.195);
      head.add(tube);
    }

    // Curved panoramic tactical visor with subtle glow!
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.162, 0.082, 12, 1, true, Math.PI * 0.65, Math.PI * 0.7),
      visorMat
    );
    visor.position.set(0, 0.015, -0.012);
    head.add(visor);
  } else {
    // Sleek desert recon headgear: sculpted wrapped hood + tactical goggles + respirator
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.188, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMat
    );
    hood.scale.set(1.0, 1.02, 1.08);
    hood.position.set(0, 0.015, 0.01);
    head.add(hood);

    const headBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.178, 0.024, 6, 16),
      accentMat
    );
    headBand.rotation.x = Math.PI / 2;
    headBand.position.set(0, 0.055, 0.0);
    head.add(headBand);

    const goggles = new THREE.Mesh(
      new THREE.CylinderGeometry(0.164, 0.162, 0.078, 12, 1, true, Math.PI * 0.65, Math.PI * 0.7),
      visorMat
    );
    goggles.position.set(0, 0.012, -0.01);
    head.add(goggles);

    const bandolier = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.56, 0.34), accentMat);
    bandolier.rotation.z = 0.62;
    bandolier.position.set(0, 0.35, 0);
    torso.add(bandolier);
  }

  // Weapon pivot tracks vertical aiming pitch!
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.24, 0.46, -0.14);
  torso.add(weaponPivot);

  const rArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.056, 0.44, 8),
    uniformMat
  );
  rArm.rotation.x = Math.PI / 2;
  rArm.position.set(0.02, -0.01, -0.14);
  weaponPivot.add(rArm);
  const rGlove = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), gloveMat);
  rGlove.position.set(0.01, -0.01, -0.35);
  weaponPivot.add(rGlove);

  const lArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.066, 0.055, 0.48, 8),
    uniformMat
  );
  lArm.rotation.x = Math.PI / 2;
  lArm.rotation.z = -0.36;
  lArm.position.set(-0.27, -0.02, -0.2);
  weaponPivot.add(lArm);
  const lGlove = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), gloveMat);
  lGlove.position.set(-0.08, -0.015, -0.45);
  weaponPivot.add(lGlove);

  // Detailed third-person tactical rifle
  const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.105, 0.62), GUN_STEEL);
  gunBody.position.set(-0.04, 0.03, -0.35);
  weaponPivot.add(gunBody);
  const gunStock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.1, 0.2), isCT ? DARK_POLYMER : WOOD_STOCK);
  gunStock.position.set(-0.04, 0.01, -0.02);
  weaponPivot.add(gunStock);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.36, 8), DEFAULT_METAL);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(-0.04, 0.04, -0.75);
  weaponPivot.add(gunBarrel);
  const gunOptic = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.048, 0.145), DARK_POLYMER);
  gunOptic.position.set(-0.04, 0.105, -0.32);
  weaponPivot.add(gunOptic);
  const gunMag = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.19, 0.08), DARK_POLYMER);
  gunMag.position.set(-0.04, -0.085, -0.4);
  gunMag.rotation.x = -0.24;
  weaponPivot.add(gunMag);

  const muzzleFlash = createRichMuzzleFlash();
  muzzleFlash.scale.setScalar(1.65);
  muzzleFlash.position.set(-0.04, 0.04, -0.95);
  weaponPivot.add(muzzleFlash);

  const setHitFlash = (active: boolean) => {
    const emissiveHex = active ? 0x6b1c1c : 0x000000;
    uniformMat.emissive.setHex(emissiveHex);
    vestMat.emissive.setHex(emissiveHex);
    helmetMat.emissive.setHex(emissiveHex);
  };

  return {
    root,
    body,
    torso,
    head,
    leftLeg: left.hip,
    rightLeg: right.hip,
    leftKnee: left.knee,
    rightKnee: right.knee,
    weaponPivot,
    muzzleFlash,
    shadow,
    setHitFlash,
    operatorSkinId,
  };
}
