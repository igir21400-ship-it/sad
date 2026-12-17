import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WEAPONS } from './rules.js';

function extrudedSide(points, thickness, material) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSegments: 2, bevelSize: .022, bevelThickness: .025, curveSegments: 6 });
  geo.translate(0, 0, -thickness / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

function cylinderX(radius, length, material, x, y, z, segments = 12) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), material);
  mesh.rotation.z = Math.PI / 2; mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

export function createWeaponModel(id = 'car4', scale = 1) {
  const weapon = WEAPONS[id] ?? WEAPONS.car4;
  const root = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x252a26, roughness: .58, metalness: .36 });
  const receiver = new THREE.MeshStandardMaterial({ color: 0x343b34, roughness: .5, metalness: .55 });
  const polymer = new THREE.MeshStandardMaterial({ color: id === 'vektor' ? 0x3a392c : 0x282c29, roughness: .76, metalness: .1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x707975, roughness: .38, metalness: .78 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151918, roughness: .94 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x9c7950, roughness: .36, metalness: .75 });

  const stock = extrudedSide([[-.84, -.08], [-.72, -.15], [-.59, -.12], [-.56, .09], [-.72, .18], [-.84, .12], [-.88, .04]], .15, polymer);
  root.add(stock);
  const stockPad = new THREE.Mesh(new RoundedBoxGeometry(.09, .27, .22, 2, .025), rubber);
  stockPad.position.set(-.86, .025, 0); root.add(stockPad);
  const receiverShape = id === 'vektor'
    ? [[-.62, -.12], [-.49, -.19], [.14, -.18], [.24, -.03], [.14, .12], [-.48, .13], [-.61, .05]]
    : [[-.61, -.11], [-.48, -.18], [.17, -.17], [.24, -.09], [.17, .13], [-.52, .13], [-.61, .03]];
  root.add(extrudedSide(receiverShape, .22, receiver));
  const handguard = extrudedSide([[.17, -.1], [.27, -.14], [.64, -.13], [.71, -.05], [.7, .08], [.62, .12], [.24, .1]], .19, polymer);
  root.add(handguard);
  const magazine = extrudedSide([[-.15, -.16], [.03, -.16], [.1, -.37], [.04, -.48], [-.26, -.39], [-.31, -.19]], .17, dark);
  magazine.position.z = -.018; root.add(magazine);
  const magBase = new THREE.Mesh(new RoundedBoxGeometry(.37, .075, .19, 2, .02), rubber);
  magBase.position.set(-.1, -.405, 0); root.add(magBase);
  const grip = extrudedSide([[-.49, -.12], [-.31, -.16], [-.28, -.36], [-.36, -.49], [-.53, -.45], [-.57, -.2]], .15, rubber);
  grip.position.z = -.02; root.add(grip);
  const barrel = cylinderX(.052, .77, steel, .82, -.006, 0, 14);
  root.add(barrel);
  const gasTube = cylinderX(.095, .41, dark, .39, .06, 0, 12); root.add(gasTube);
  const muzzle = cylinderX(.073, .16, dark, 1.2, -.006, 0, 12); root.add(muzzle);
  for (let i = 0; i < 5; i++) {
    const vent = new THREE.Mesh(new THREE.CapsuleGeometry(.018, .09, 2, 5), dark);
    vent.rotation.z = Math.PI / 2; vent.position.set(.31 + i * .06, .095, .1); root.add(vent);
  }
  // Picatinny rail and optics sit above the receiver, with machined transverse grooves.
  const rail = new THREE.Mesh(new RoundedBoxGeometry(.67, .052, .15, 2, .012), dark);
  rail.position.set(.16, .165, 0); root.add(rail);
  for (let i = 0; i < 19; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(.018, .026, .17), steel);
    tooth.position.set(-.14 + i * .033, .202, 0); root.add(tooth);
  }
  const optic = new THREE.Mesh(new RoundedBoxGeometry(.18, .17, .13, 3, .035), dark);
  optic.position.set(-.04, .285, 0); root.add(optic);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(.043, .043, .015, 16), new THREE.MeshPhysicalMaterial({ color: 0x80a69c, roughness: .1, metalness: .22, transparent: true, opacity: .8, clearcoat: 1 }));
  lens.rotation.z = Math.PI / 2; lens.position.set(.055, .29, 0); root.add(lens);
  const rearSight = extrudedSide([[-.44, .15], [-.4, .3], [-.34, .3], [-.31, .15]], .05, steel); root.add(rearSight);
  const frontSight = extrudedSide([[.61, .1], [.65, .25], [.7, .25], [.73, .1]], .05, steel); root.add(frontSight);
  const sightPost = new THREE.Mesh(new THREE.BoxGeometry(.025, .14, .035), dark); sightPost.position.set(.67, .28, 0); root.add(sightPost);
  for (const x of [-.49, -.3, -.18, .19, .5]) {
    for (const z of [-.116, .116]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .012, 8), steel);
      pin.rotation.x = Math.PI / 2; pin.position.set(x, .015, z); root.add(pin);
    }
  }
  const trigger = new THREE.Mesh(new THREE.TorusGeometry(.084, .014, 5, 14, Math.PI), steel);
  trigger.rotation.x = Math.PI / 2; trigger.position.set(-.28, -.19, 0); root.add(trigger);
  const selector = new THREE.Mesh(new THREE.BoxGeometry(.09, .018, .022), steel); selector.position.set(-.49, -.08, .13); root.add(selector);
  const charging = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, .11, 8), steel); charging.rotation.z = Math.PI / 2; charging.position.set(-.42, .055, .15); root.add(charging);
  const sling = new THREE.Mesh(new THREE.TorusGeometry(.34, .013, 4, 28, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0x64664b, roughness: .9 }));
  sling.rotation.x = Math.PI / 2; sling.position.set(-.22, -.02, -.11); sling.scale.set(1.2, .7, 1); root.add(sling);
  const muzzleGlow = new THREE.Mesh(new THREE.SphereGeometry(.028, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffa855 }));
  muzzleGlow.position.set(1.22, -.006, 0); muzzleGlow.visible = false; root.add(muzzleGlow);
  root.userData.muzzle = new THREE.Vector3(1.22, -.006, 0);
  root.userData.flash = muzzleGlow;
  root.scale.setScalar(scale);
  root.rotation.y = Math.PI / 2;
  root.userData.weapon = weapon;
  return root;
}

export function createFirstPersonHands(team = 'ct') {
  const g = new THREE.Group();
  const sleeveMat = new THREE.MeshStandardMaterial({ color: team === 'ct' ? 0x34423d : 0x5a4939, roughness: .95 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x292f2b, roughness: .9 });
  const seamMat = new THREE.MeshStandardMaterial({ color: team === 'ct' ? 0x758274 : 0x82715a, roughness: .9 });
  const makeArm = (side) => {
    const arm = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(.13, .48, 6, 12), sleeveMat);
    sleeve.rotation.z = side < 0 ? -.45 : .45; sleeve.position.set(side * .15, -.16, -.04); arm.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(.127, .022, 7, 16), seamMat);
    cuff.rotation.x = Math.PI / 2; cuff.position.set(side * .235, -.36, -.04); arm.add(cuff);
    const glove = new THREE.Mesh(new THREE.CapsuleGeometry(.105, .18, 5, 10), gloveMat);
    glove.rotation.z = side < 0 ? -.25 : .28; glove.position.set(side * .28, -.36, -.24); arm.add(glove);
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(.025, .085, 3, 7), gloveMat);
      finger.position.set(side * (.21 + i * .045), -.41, -.34 + Math.abs(i - 1.5) * .012); finger.rotation.x = -.4; arm.add(finger);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.028, .075, 3, 7), gloveMat);
    thumb.rotation.z = side < 0 ? -.9 : .9; thumb.position.set(side * .14, -.32, -.28); arm.add(thumb);
    return arm;
  };
  const left = makeArm(-1); left.position.set(-.27, -.25, -.46); left.rotation.set(-.06, -.18, -.1);
  const right = makeArm(1); right.position.set(.43, -.25, -.3); right.rotation.set(-.15, .1, .27);
  g.add(left, right);
  g.userData.left = left; g.userData.right = right;
  return g;
}


