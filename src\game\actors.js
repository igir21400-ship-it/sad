import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createWeaponModel } from './weapons.js';

function mesh(geometry, material, cast = true) {
  const value = new THREE.Mesh(geometry, material);
  value.castShadow = cast; value.receiveShadow = true;
  return value;
}

function capsule(radius, length, material, radial = 10) {
  return mesh(new THREE.CapsuleGeometry(radius, length, 5, radial), material);
}

function addPouch(parent, material, x, y, z, width = .2) {
  const body = mesh(new RoundedBoxGeometry(width, .18, .14, 2, .035), material);
  body.position.set(x, y, z); parent.add(body);
  const flap = mesh(new RoundedBoxGeometry(width * .96, .045, .15, 2, .018), new THREE.MeshStandardMaterial({ color: 0x5b6257, roughness: .91 }));
  flap.position.set(x, y + .08, z); parent.add(flap);
  const button = mesh(new THREE.CylinderGeometry(.018, .018, .014, 8), new THREE.MeshStandardMaterial({ color: 0xb2ad87, metalness: .52, roughness: .36 }));
  button.rotation.x = Math.PI / 2; button.position.set(x, y + .08, z + .08); parent.add(button);
}

export function createActor(team = 'ct', name = 'OPERATIVE', { player = false, network = false } = {}) {
  const root = new THREE.Group();
  root.name = `actor-${name}`;
  const isCt = team === 'ct';
  const fabric = new THREE.MeshStandardMaterial({ color: isCt ? 0x394842 : 0x5b4a38, roughness: .96 });
  const fabricLight = new THREE.MeshStandardMaterial({ color: isCt ? 0x536058 : 0x74604a, roughness: .95 });
  const vestMat = new THREE.MeshStandardMaterial({ color: isCt ? 0x252f2b : 0x3e392f, roughness: .9, metalness: .06 });
  const plateMat = new THREE.MeshStandardMaterial({ color: isCt ? 0x47554c : 0x5d5342, roughness: .76, metalness: .08 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x232a27, roughness: .9 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e2321, roughness: .94 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x161b19, roughness: 1 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x737e76, roughness: .42, metalness: .62 });
  const skin = new THREE.MeshStandardMaterial({ color: isCt ? 0xa68165 : 0x966f55, roughness: .88 });
  const patchMat = new THREE.MeshStandardMaterial({ color: isCt ? 0x97b9b1 : 0xd09160, roughness: .78, emissive: isCt ? 0x0c2420 : 0x291205, emissiveIntensity: .3 });

  const lower = new THREE.Group();
  const pelvis = capsule(.25, .22, fabric, 12); pelvis.position.y = 1.01; lower.add(pelvis);
  const torso = new THREE.Group(); torso.position.set(0, 1.46, 0); lower.add(torso);
  const shirt = capsule(.29, .49, fabric, 14); shirt.position.y = .04; torso.add(shirt);
  const vest = capsule(.34, .48, vestMat, 14); vest.scale.set(1.08, 1.02, .72); vest.position.set(0, .055, -.01); torso.add(vest);
  const frontPlate = mesh(new RoundedBoxGeometry(.36, .4, .12, 3, .075), plateMat); frontPlate.position.set(0, .06, .235); torso.add(frontPlate);
  const rearPlate = mesh(new RoundedBoxGeometry(.31, .38, .1, 3, .06), vestMat); rearPlate.position.set(0, .06, -.218); torso.add(rearPlate);
  const shoulderL = capsule(.12, .17, fabricLight, 10); shoulderL.rotation.z = Math.PI / 2; shoulderL.position.set(-.35, .2, 0); torso.add(shoulderL);
  const shoulderR = capsule(.12, .17, fabricLight, 10); shoulderR.rotation.z = Math.PI / 2; shoulderR.position.set(.35, .2, 0); torso.add(shoulderR);
  for (let i = 0; i < 3; i++) addPouch(torso, vestMat, -.22 + i * .22, -.21, .24, .17);
  const radio = mesh(new RoundedBoxGeometry(.14, .22, .13, 2, .03), rubber); radio.position.set(-.31, .28, -.14); torso.add(radio);
  const antenna = mesh(new THREE.CylinderGeometry(.009, .009, .24, 6), metal); antenna.position.set(-.34, .47, -.14); antenna.rotation.z = -.1; torso.add(antenna);
  const strapL = mesh(new RoundedBoxGeometry(.07, .55, .05, 2, .02), fabricLight); strapL.position.set(-.18, .08, .275); strapL.rotation.z = -.16; torso.add(strapL);
  const strapR = mesh(new RoundedBoxGeometry(.07, .55, .05, 2, .02), fabricLight); strapR.position.set(.18, .08, .275); strapR.rotation.z = .16; torso.add(strapR);
  const teamPatch = mesh(new RoundedBoxGeometry(.15, .13, .024, 2, .025), patchMat); teamPatch.position.set(-.27, .2, .301); torso.add(teamPatch);
  const patchSlash = mesh(new THREE.BoxGeometry(.055, .025, .006), metal); patchSlash.position.set(-.27, .2, .317); patchSlash.rotation.z = -.5; torso.add(patchSlash);

  const backpack = new THREE.Group(); backpack.position.set(0, .03, -.31); torso.add(backpack);
  const pack = mesh(new RoundedBoxGeometry(.33, .48, .24, 3, .075), vestMat); pack.position.y = .02; backpack.add(pack);
  const topRoll = capsule(.1, .3, fabricLight, 10); topRoll.rotation.z = Math.PI / 2; topRoll.position.set(0, .25, -.02); backpack.add(topRoll);
  for (const x of [-.22, .22]) {
    const side = mesh(new RoundedBoxGeometry(.13, .23, .2, 2, .035), vestMat); side.position.set(x, -.04, -.02); backpack.add(side);
  }

  const headRig = new THREE.Group(); headRig.position.set(0, 1.99, 0); lower.add(headRig);
  const neck = capsule(.095, .14, fabric, 9); neck.position.y = -.11; headRig.add(neck);
  const face = mesh(new THREE.SphereGeometry(.17, 18, 14), skin); face.scale.set(.88, 1.1, .89); face.position.y = .08; headRig.add(face);
  const balaclava = mesh(new THREE.SphereGeometry(.173, 18, 13, 0, Math.PI * 2, .48, Math.PI * .52), vestMat);
  balaclava.position.y = .06; balaclava.scale.set(.95, 1.05, .96); headRig.add(balaclava);
  const helmet = mesh(new THREE.SphereGeometry(.208, 18, 14, 0, Math.PI * 2, 0, Math.PI * .54), fabricLight);
  helmet.position.y = .16; helmet.scale.set(1.12, .8, 1.06); headRig.add(helmet);
  const rim = mesh(new THREE.TorusGeometry(.19, .027, 7, 20, Math.PI * 1.1), vestMat); rim.position.set(0, .1, 0); rim.rotation.x = Math.PI; headRig.add(rim);
  const goggle = mesh(new RoundedBoxGeometry(.23, .075, .07, 3, .024), new THREE.MeshPhysicalMaterial({ color: isCt ? 0x556b69 : 0x625342, roughness: .17, metalness: .28, clearcoat: 1 }));
  goggle.position.set(0, .09, .14); headRig.add(goggle);
  for (const x of [-.16, .16]) {
    const ear = mesh(new RoundedBoxGeometry(.065, .11, .09, 3, .027), vestMat); ear.position.set(x, .1, -.02); headRig.add(ear);
  }
  const mic = mesh(new THREE.CylinderGeometry(.013, .013, .17, 7), metal); mic.rotation.z = .9; mic.position.set(.17, -.02, .11); headRig.add(mic);

  const leftArm = new THREE.Group(); leftArm.position.set(-.33, 1.62, 0); lower.add(leftArm);
  const upperL = capsule(.105, .32, fabricLight, 10); upperL.position.set(-.01, -.19, .02); leftArm.add(upperL);
  const elbowL = mesh(new THREE.SphereGeometry(.105, 12, 10), vestMat); elbowL.position.set(-.02, -.39, .02); leftArm.add(elbowL);
  const foreL = capsule(.085, .31, fabric, 10); foreL.position.set(.01, -.59, .05); leftArm.add(foreL);
  const cuffL = mesh(new THREE.TorusGeometry(.085, .02, 6, 14), vestMat); cuffL.rotation.x = Math.PI / 2; cuffL.position.set(.01, -.73, .05); leftArm.add(cuffL);
  const handL = capsule(.069, .12, gloveMat, 8); handL.position.set(.02, -.81, .09); leftArm.add(handL);
  for (let i = 0; i < 3; i++) addPouch(leftArm, fabricLight, -.04, -.16, .08 + i * .03, .13);

  const rightArm = new THREE.Group(); rightArm.position.set(.34, 1.62, 0); lower.add(rightArm);
  const upperR = capsule(.105, .31, fabricLight, 10); upperR.position.set(.01, -.19, .01); rightArm.add(upperR);
  const elbowR = mesh(new THREE.SphereGeometry(.105, 12, 10), vestMat); elbowR.position.set(.02, -.39, .02); rightArm.add(elbowR);
  const foreR = capsule(.085, .3, fabric, 10); foreR.position.set(.03, -.57, .08); rightArm.add(foreR);
  const cuffR = mesh(new THREE.TorusGeometry(.085, .02, 6, 14), vestMat); cuffR.rotation.x = Math.PI / 2; cuffR.position.set(.03, -.71, .08); rightArm.add(cuffR);
  const handR = capsule(.069, .12, gloveMat, 8); handR.position.set(.04, -.79, .12); rightArm.add(handR);
  const wristGuard = mesh(new RoundedBoxGeometry(.18, .13, .13, 2, .04), vestMat); wristGuard.position.set(.035, -.68, .05); rightArm.add(wristGuard);

  const legL = new THREE.Group(); legL.position.set(-.15, 1.0, 0); lower.add(legL);
  const thighL = capsule(.14, .39, fabric, 11); thighL.position.y = -.25; legL.add(thighL);
  const kneeL = mesh(new RoundedBoxGeometry(.24, .2, .18, 3, .05), vestMat); kneeL.position.set(0, -.47, .08); legL.add(kneeL);
  const shinL = capsule(.115, .35, fabricLight, 10); shinL.position.set(0, -.69, .01); legL.add(shinL);
  const bootL = mesh(new RoundedBoxGeometry(.2, .14, .34, 3, .045), bootMat); bootL.position.set(0, -.97, .07); legL.add(bootL);
  for (let i = 0; i < 3; i++) { const lace = mesh(new THREE.BoxGeometry(.1, .012, .02), metal); lace.position.set(0, -.945 + i * .035, .19); legL.add(lace); }

  const legR = new THREE.Group(); legR.position.set(.15, 1.0, 0); lower.add(legR);
  const thighR = capsule(.14, .39, fabric, 11); thighR.position.y = -.25; legR.add(thighR);
  const kneeR = mesh(new RoundedBoxGeometry(.24, .2, .18, 3, .05), vestMat); kneeR.position.set(0, -.47, .08); legR.add(kneeR);
  const shinR = capsule(.115, .35, fabricLight, 10); shinR.position.set(0, -.69, .01); legR.add(shinR);
  const bootR = mesh(new RoundedBoxGeometry(.2, .14, .34, 3, .045), bootMat); bootR.position.set(0, -.97, .07); legR.add(bootR);
  for (let i = 0; i < 3; i++) { const lace = mesh(new THREE.BoxGeometry(.1, .012, .02), metal); lace.position.set(0, -.945 + i * .035, .19); legR.add(lace); }
  const holster = mesh(new RoundedBoxGeometry(.15, .23, .17, 3, .04), vestMat); holster.position.set(.24, -.23, .03); legR.add(holster);

  const rifle = createWeaponModel('car4', player ? .38 : .45);
  rifle.position.set(.12, -.28, .35); rifle.rotation.set(.02, Math.PI / 2, -.03); rightArm.add(rifle);

  lower.add(torso, headRig, leftArm, rightArm, legL, legR);
  root.add(lower);
  root.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });

  const actor = {
    id: `${team}-${Math.random().toString(36).slice(2, 9)}`,
    team,
    name,
    player,
    network,
    group: root,
    lower,
    torso,
    headRig,
    leftArm,
    rightArm,
    legL,
    legR,
    weaponModel: rifle,
    health: 100,
    armor: 100,
    alive: true,
    kills: 0,
    deaths: 0,
    updateAnimation(time, moving = false, firing = false, crouched = false) {
      const speed = moving ? 1 : 0;
      const swing = Math.sin(time * 8) * .36 * speed;
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      this.leftArm.rotation.x = -.12 + swing * .35 + (firing ? -.12 : 0);
      this.rightArm.rotation.x = -.08 - swing * .25 + (firing ? -.12 : 0);
      this.torso.rotation.z = moving ? Math.sin(time * 4) * .025 : 0;
      this.headRig.position.y = 1.99 + (moving ? Math.abs(Math.sin(time * 8)) * .035 : Math.sin(time * 1.3) * .012);
      this.lower.position.y = crouched ? -.33 : 0;
      this.weaponModel.position.y = -.28 + (firing ? -.035 : 0) + (moving ? Math.sin(time * 16) * .012 : 0);
      if (!this.alive) {
        this.lower.rotation.z = Math.min(Math.PI / 2, this.lower.rotation.z + .04);
        this.lower.position.y -= .003;
      }
    },
    setTeam(nextTeam) { this.team = nextTeam; },
  };
  torso.traverse((object) => { if (object.isMesh) object.userData.zone = 'torso'; });
  headRig.traverse((object) => { if (object.isMesh) object.userData.zone = 'head'; });
  for (const limb of [leftArm, rightArm]) limb.traverse((object) => { if (object.isMesh) object.userData.zone = 'arm'; });
  for (const limb of [legL, legR]) limb.traverse((object) => { if (object.isMesh) object.userData.zone = 'leg'; });
  root.userData.actor = actor;
  return actor;
}

export function actorFromObject(object) {
  let current = object;
  while (current) {
    if (current.userData?.actor) return current.userData.actor;
    current = current.parent;
  }
  return null;
}


