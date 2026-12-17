import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function textureCanvas(base, detail, kind, seed = 1) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seeded(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rand() - 0.5) * 28;
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + n));
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n));
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
  ctx.globalAlpha = .24;
  if (kind === 'concrete' || kind === 'asphalt') {
    for (let i = 0; i < 2300; i++) {
      const r = 0.4 + rand() * 3;
      ctx.fillStyle = rand() > .5 ? detail : '#0c1111';
      ctx.beginPath(); ctx.ellipse(rand() * size, rand() * size, r * 2.2, r, rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < 7; i++) {
      const y = rand() * size;
      ctx.strokeStyle = detail; ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath(); ctx.moveTo(rand() * size, y); ctx.lineTo(rand() * size, y + (rand() - .5) * 45); ctx.stroke();
    }
  } else if (kind === 'metal') {
    ctx.globalAlpha = .32;
    for (let x = 0; x <= size; x += 28) {
      ctx.fillStyle = x % 56 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.16)';
      ctx.fillRect(x, 0, 2, size);
      ctx.beginPath(); ctx.arc(x + 8, 12, 2.4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(226,233,225,.34)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x + 8, size - 12, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    for (let y = 0; y < size; y += 126) { ctx.fillStyle = 'rgba(0,0,0,.13)'; ctx.fillRect(0, y, size, 5); }
  } else if (kind === 'wood') {
    ctx.globalAlpha = .18;
    for (let y = 0; y < size; y += 32) {
      ctx.strokeStyle = detail; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, y + rand() * 4); ctx.bezierCurveTo(100, y - 4, 280, y + 6, size, y + rand() * 5); ctx.stroke();
      ctx.fillStyle = 'rgba(6,7,5,.24)'; ctx.fillRect(0, y + 28, size, 2);
      for (let x = 18; x < size; x += 65) { ctx.beginPath(); ctx.arc(x, y + 14, 2, 0, Math.PI * 2); ctx.fillStyle = '#b39b6f'; ctx.fill(); }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeMaterials() {
  const concrete = textureCanvas('#62645f', '#9b9d95', 'concrete', 9);
  const asphalt = textureCanvas('#323a38', '#66716a', 'asphalt', 18);
  const steel = textureCanvas('#495653', '#d0b979', 'metal', 21);
  const wood = textureCanvas('#5d503f', '#b39b70', 'wood', 31);
  const ground = new THREE.MeshStandardMaterial({ map: asphalt, roughness: .98, color: 0x8b9691 });
  return {
    concrete: new THREE.MeshStandardMaterial({ map: concrete, color: 0x9ea19a, roughness: .93 }),
    concreteDark: new THREE.MeshStandardMaterial({ map: concrete, color: 0x737b75, roughness: .96 }),
    asphalt: new THREE.MeshStandardMaterial({ map: asphalt, color: 0xb3c0b5, roughness: .9 }),
    steel: new THREE.MeshStandardMaterial({ map: steel, color: 0xaeb9b0, metalness: .42, roughness: .58 }),
    steelDark: new THREE.MeshStandardMaterial({ map: steel, color: 0x63716c, metalness: .35, roughness: .7 }),
    wood: new THREE.MeshStandardMaterial({ map: wood, color: 0xc0a77a, roughness: .88 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x182d30, roughness: .2, metalness: .35, transparent: true, opacity: .84, clearcoat: .6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x111718, roughness: .8 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x202625, roughness: .95 }),
    ground,
  };
}

function addBox(scene, materials, pos, size, material, bevel = .08, name = 'detail') {
  const geo = bevel > 0 ? new RoundedBoxGeometry(size.x, size.y, size.z, 2, bevel) : new THREE.BoxGeometry(size.x, size.y, size.z);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(pos); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = name;
  scene.add(mesh);
  return mesh;
}

function addCollision(colliders, x, z, width, depth, height, y = height / 2, kind = 'solid') {
  colliders.push({ x, z, width, depth, height, y, kind });
}

function addWindow(scene, mats, x, y, z, w, h, ry = 0) {
  const g = new THREE.Group();
  const frameMat = mats.steelDark;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mats.glass);
  glass.position.z = .012; g.add(glass);
  const barV = new THREE.Mesh(new RoundedBoxGeometry(.075, h + .12, .08, 2, .025), frameMat);
  barV.position.z = .04; g.add(barV);
  for (const bx of [-w / 2 - .035, w / 2 + .035]) {
    const frame = new THREE.Mesh(new RoundedBoxGeometry(.07, h + .14, .08, 2, .025), frameMat);
    frame.position.set(bx, 0, .035); g.add(frame);
  }
  for (const by of [-h / 2 - .035, h / 2 + .035]) {
    const frame = new THREE.Mesh(new RoundedBoxGeometry(w + .14, .07, .08, 2, .02), frameMat);
    frame.position.set(0, by, .035); g.add(frame);
  }
  g.position.set(x, y, z); g.rotation.y = ry; g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g);
}

function createBuilding(scene, mats, colliders, x, z, width, depth, height, seed = 1) {
  const rand = seeded(seed);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(width / 2, height - 1.1);
  shape.lineTo(width / 2 - .8, height - 1.1);
  shape.lineTo(width / 2 - .8, height);
  shape.lineTo(-width / 2 + 1.3, height);
  shape.lineTo(-width / 2 + .7, height - .7);
  shape.lineTo(-width / 2, height - .7);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .12, bevelThickness: .1, curveSegments: 3 });
  geo.translate(x, 0, z - depth / 2);
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, rand() > .5 ? mats.concrete : mats.concreteDark);
  body.castShadow = true; body.receiveShadow = true; body.name = 'industrial-building'; scene.add(body);
  addCollision(colliders, x, z, width, depth, height + .25, (height + .25) / 2, 'building');

  const front = z - depth / 2 - .07;
  const back = z + depth / 2 + .07;
  const floorCount = Math.max(2, Math.floor((height - 2) / 2.2));
  const columns = Math.max(2, Math.floor(width / 3.2));
  for (let row = 0; row < floorCount; row++) {
    const wy = 1.65 + row * 2.25;
    for (let col = 0; col < columns; col++) {
      const wx = x - width / 2 + 1.7 + col * ((width - 3.4) / Math.max(1, columns - 1));
      if (Math.abs(wx - x) < 1.5 && row === 0) continue;
      addWindow(scene, mats, wx, wy, front, 1.02 + rand() * .2, 1.14, 0);
      if (rand() > .2) addWindow(scene, mats, wx, wy, back, .9, 1.05, Math.PI);
    }
  }
  for (const side of [-1, 1]) {
    const sx = x + side * (width / 2 + .06);
    for (let i = 0; i < Math.max(2, Math.floor(depth / 4)); i++) {
      const sz = z - depth / 2 + 2 + i * ((depth - 4) / Math.max(1, Math.floor(depth / 4) - 1));
      if (i % 2 === 0) addWindow(scene, mats, sx, 2.5, sz, 1.0, 1.2, side * Math.PI / 2);
    }
  }
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(width + .4, depth + .4), mats.concreteDark);
  roof.rotation.x = -Math.PI / 2; roof.position.set(x, height + .04, z); roof.receiveShadow = true; scene.add(roof);
  for (let i = 0; i < 3; i++) {
    const duct = addBox(scene, mats, V(x - width * .28 + i * width * .26, height + .42, z + depth * .18), V(width * .19, .72, .78), mats.steelDark, .09, 'roof-duct');
    duct.rotation.y = rand() * .1;
  }
  for (let i = 0; i < 3; i++) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(width - 1, .055, .035), mats.steelDark);
    seam.position.set(x, 1.1 + i * 2.25, front - .045); scene.add(seam);
  }
  return body;
}

function createContainer(scene, mats, colliders, x, z, color, rotation = 0) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color, map: textureCanvas('#4c5a55', '#c2ad73', 'metal', Math.round(x * 20 + z * 11 + 92)), metalness: .44, roughness: .62 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(6.4, 2.8, 2.5, 3, .11), shellMat);
  base.position.y = 1.42; base.castShadow = true; base.receiveShadow = true; g.add(base);
  const ribGeo = new THREE.CylinderGeometry(.035, .035, 2.52, 6);
  for (let i = 0; i <= 18; i++) {
    const rib = new THREE.Mesh(ribGeo, mats.steelDark);
    rib.rotation.z = Math.PI / 2; rib.position.set(-3.08 + i * .34, 1.42, 1.27); rib.castShadow = true; g.add(rib);
    const rib2 = rib.clone(); rib2.position.z = -1.27; g.add(rib2);
  }
  const doors = new THREE.Mesh(new RoundedBoxGeometry(1.05, 2.47, .08, 2, .03), mats.steelDark);
  doors.position.set(2.7, 1.42, 1.29); g.add(doors);
  for (let i = 0; i < 4; i++) {
    const lock = new THREE.Mesh(new RoundedBoxGeometry(.07, .3, .12, 2, .025), mats.steel);
    lock.position.set(2.42 + i * .18, 1.42, 1.35); g.add(lock);
  }
  g.position.set(x, 0, z); g.rotation.y = rotation; scene.add(g);
  addCollision(colliders, x, z, rotation ? 2.8 : 6.45, rotation ? 6.5 : 2.8, 2.9, 1.45, 'container');
  return g;
}

function createCrate(scene, mats, colliders, x, z, scale = 1, rotation = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.65 * scale, 1.35 * scale, 1.5 * scale, 3, .12), mats.wood);
  body.position.y = .68 * scale; body.castShadow = true; body.receiveShadow = true; g.add(body);
  for (const y of [.23, .62, 1.03]) {
    const band = new THREE.Mesh(new RoundedBoxGeometry(1.72 * scale, .045 * scale, 1.58 * scale, 2, .015), mats.steelDark);
    band.position.y = y * scale; g.add(band);
  }
  const stamp = new THREE.Mesh(new THREE.PlaneGeometry(.5 * scale, .2 * scale), mats.dark);
  stamp.position.set(0, .72 * scale, .765 * scale + .005); g.add(stamp);
  g.position.set(x, 0, z); g.rotation.y = rotation; scene.add(g);
  addCollision(colliders, x, z, 1.8 * scale, 1.65 * scale, 1.4 * scale, .7 * scale, 'crate');
  return g;
}

function createBarrel(scene, mats, colliders, x, z, color = 0x5e7669) {
  const profile = [new THREE.Vector2(.42, 0), new THREE.Vector2(.46, .08), new THREE.Vector2(.5, .28), new THREE.Vector2(.47, .52), new THREE.Vector2(.44, .85), new THREE.Vector2(.46, 1.03), new THREE.Vector2(.4, 1.08), new THREE.Vector2(0, 1.08)];
  const geo = new THREE.LatheGeometry(profile, 18);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, map: textureCanvas('#53665b', '#bbc4b0', 'metal', Math.round(x * 41 + z * 13 + 14)), roughness: .58, metalness: .38 }));
  mesh.position.set(x, 0, z); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
  for (const y of [.16, .79]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.46, .035, 6, 20), mats.steelDark);
    ring.rotation.x = Math.PI / 2; ring.position.set(x, y, z); scene.add(ring);
  }
  addCollision(colliders, x, z, 1, 1, 1.1, .55, 'barrel');
}

function createLightPole(scene, x, z, hue = 0xffbd75) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x25312f, metalness: .62, roughness: .5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .105, 6.5, 9), poleMat);
  pole.position.set(x, 3.25, z); pole.castShadow = true; scene.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, 1.4, 8), poleMat);
  arm.rotation.z = Math.PI / 2; arm.position.set(x + .62, 6.34, z); scene.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.43, .15, .27), new THREE.MeshStandardMaterial({ color: hue, emissive: hue, emissiveIntensity: 1.25, roughness: .25 }));
  lamp.position.set(x + 1.3, 6.28, z); scene.add(lamp);
  const light = new THREE.PointLight(hue, 48, 16, 1.8);
  light.position.set(x + 1.3, 6.1, z); scene.add(light);
  const cone = new THREE.SpotLight(hue, 85, 25, .7, .75, 1.8);
  cone.position.set(x + 1.3, 6.05, z); cone.target.position.set(x + 1.3, 0, z); scene.add(cone, cone.target);
}

function addSite(scene, letter, x, z, accent) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.42, 56), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: .62, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, .012, z); scene.add(ring);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(2.22, 56), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: .045 }));
  inner.rotation.x = -Math.PI / 2; inner.position.set(x, .008, z); scene.add(inner);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#dbe1d4'; ctx.font = '700 70px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(letter, 64, 64);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: .75, depthWrite: false }));
  label.rotation.x = -Math.PI / 2; label.position.set(x, .02, z); scene.add(label);
}

function createFence(scene, x1, z1, x2, z2, segments = 10) {
  const length = Math.hypot(x2 - x1, z2 - z1);
  const angle = Math.atan2(x2 - x1, z2 - z1);
  const fence = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x4c5b55, metalness: .52, roughness: .72 });
  for (let i = 0; i <= segments; i++) {
    const x = -length / 2 + length * i / segments;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.055, .075, 2.2, 8), metal);
    post.position.set(x, 1.1, 0); fence.add(post);
  }
  for (const y of [.35, 1.05, 1.93]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, length, 7), metal);
    rail.rotation.z = Math.PI / 2; rail.position.set(0, y, 0); fence.add(rail);
  }
  const wireGeo = new THREE.BufferGeometry();
  const wirePoints = [];
  for (let i = 0; i < segments * 5; i++) {
    const x = -length / 2 + length * i / (segments * 5);
    wirePoints.push(new THREE.Vector3(x, .42, -.02), new THREE.Vector3(x + .25, 1.85, -.02));
    wirePoints.push(new THREE.Vector3(x + .25, .42, -.02), new THREE.Vector3(x, 1.85, -.02));
  }
  wireGeo.setFromPoints(wirePoints);
  fence.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x87958c, transparent: true, opacity: .42 })));
  fence.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); fence.rotation.y = angle; scene.add(fence);
}

export function buildPortMap(scene) {
  const mats = makeMaterials();
  const colliders = [];
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(86, 68), mats.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.08; ground.receiveShadow = true; scene.add(ground);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(30, 68), new THREE.MeshPhysicalMaterial({ color: 0x203839, roughness: .19, metalness: .4, transparent: true, opacity: .9, clearcoat: .7, clearcoatRoughness: .14 }));
  water.rotation.x = -Math.PI / 2; water.position.set(43, -.16, 0); scene.add(water);
  const quay = new THREE.Mesh(new THREE.BoxGeometry(.65, .8, 68), mats.concreteDark);
  quay.position.set(28.7, .08, 0); quay.castShadow = true; scene.add(quay); addCollision(colliders, 28.7, 0, .75, 68, 1, .2, 'quay');

  const lane = new THREE.Mesh(new THREE.PlaneGeometry(52, 17), new THREE.MeshStandardMaterial({ map: mats.asphalt.map, color: 0x7f8983, roughness: .87 }));
  lane.rotation.x = -Math.PI / 2; lane.position.set(-1, -.055, 0); lane.receiveShadow = true; scene.add(lane);
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xc1b879, roughness: .8, transparent: true, opacity: .65 });
  for (let i = -2; i <= 2; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.12, 12), paintMat);
    stripe.rotation.x = -Math.PI / 2; stripe.position.set(i * 10, -.018, 0); scene.add(stripe);
  }
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(17, .12), paintMat);
  cross.rotation.x = -Math.PI / 2; cross.position.set(-1, -.016, 0); scene.add(cross);

  createBuilding(scene, mats, colliders, -31, -15, 12, 17, 10, 7);
  createBuilding(scene, mats, colliders, -31, 14, 14, 16, 8, 14);
  createBuilding(scene, mats, colliders, 7, -25, 18, 9, 6.5, 29);
  createBuilding(scene, mats, colliders, -3, 26, 15, 8, 5.8, 49);
  createBuilding(scene, mats, colliders, 23, 21, 8, 10, 5.3, 63);
  createContainer(scene, mats, colliders, -18, 0, 0x75876e, 0);
  createContainer(scene, mats, colliders, 4, -7, 0x7b5b48, 0);
  createContainer(scene, mats, colliders, 14, 9, 0x6c7a79, Math.PI / 2);
  createContainer(scene, mats, colliders, -8, 14, 0x8a7954, 0);
  createContainer(scene, mats, colliders, 18, -12, 0x565f58, 0);

  const crates = [
    [-12, -8, .8, .15], [-9, -8, 1, .4], [-6, 8, .75, 0], [-2, 9, 1.1, .2],
    [10, -4, 1, .45], [8, 14, .8, .8], [17, 2, .72, 0], [0, -19, .9, .2],
    [-22, 8, .8, .25], [20, 18, .7, .6], [3, 3, .75, .1], [12, 5, .55, 0],
  ];
  for (const [x, z, s, r] of crates) createCrate(scene, mats, colliders, x, z, s, r);
  for (const [x, z, c] of [[-21, -9, 0x6c796d], [-14, 7, 0x7a5f4d], [2, -11, 0x637367], [19, 7, 0x665a42], [-25, 3, 0x566d64], [5, 16, 0x6b6450]]) createBarrel(scene, mats, colliders, x, z, c);

  createFence(scene, 28, -24, 28, 23, 12);
  createFence(scene, -25, -30, 19, -30, 11);
  createFence(scene, -25, 30, 12, 30, 10);
  for (const [x, z] of [[-25, -21], [-4, -21], [15, -19], [-23, 19], [3, 20], [22, 20]]) createLightPole(scene, x, z, x > 8 ? 0xe0b879 : 0xaac6c0);

  // Low concrete barriers, pallets, pipes and dock equipment add varied cover silhouettes.
  for (const [x, z, rot] of [[-6, -2, .2], [8, 3, -.4], [-17, 17, 0], [19, -2, .45], [1, -15, -.3]]) {
    const barrier = new THREE.Mesh(new RoundedBoxGeometry(3.2, .72, .63, 3, .12), mats.concreteDark);
    barrier.position.set(x, .35, z); barrier.rotation.y = rot; barrier.castShadow = true; barrier.receiveShadow = true; scene.add(barrier);
    addCollision(colliders, x, z, 3.3, .7, .78, .39, 'cover');
    for (let i = -1; i <= 1; i++) {
      const stripe = new THREE.Mesh(new RoundedBoxGeometry(.38, .77, .67, 2, .05), new THREE.MeshStandardMaterial({ color: 0xb69354, roughness: .8 }));
      stripe.position.set(x + i * .9, .35, z); stripe.rotation.y = rot; scene.add(stripe);
    }
  }
  for (const [x, z] of [[-16, -21], [10, 18], [24, 12]]) {
    const pallet = new THREE.Group();
    for (let i = -2; i <= 2; i++) {
      const plank = new THREE.Mesh(new RoundedBoxGeometry(1.35, .12, .2, 2, .025), mats.wood);
      plank.position.set(i * .28, .12, 0); pallet.add(plank);
    }
    for (const zz of [-.35, 0, .35]) {
      const runner = new THREE.Mesh(new RoundedBoxGeometry(1.6, .13, .2, 2, .02), mats.wood);
      runner.position.set(0, .02, zz); pallet.add(runner);
    }
    pallet.position.set(x, 0, z); scene.add(pallet);
  }

  createBarrel(scene, mats, colliders, -2, -2, 0x405e52);
  const pipeMaterial = new THREE.MeshStandardMaterial({ color: 0x596a64, metalness: .53, roughness: .6 });
  for (let i = 0; i < 4; i++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, 8.4, 10), pipeMaterial);
    pipe.rotation.z = Math.PI / 2; pipe.position.set(-12 + i * .44, .5 + i * .4, 19); pipe.castShadow = true; scene.add(pipe);
  }
  const vent = new THREE.Mesh(new THREE.CylinderGeometry(.42, .58, 2.8, 12), mats.steelDark);
  vent.position.set(-4, 1.32, -18); vent.castShadow = true; scene.add(vent); addCollision(colliders, -4, -18, 1.1, 1.1, 2.8, 1.4, 'vent');

  addSite(scene, 'A', -10, -13, 0xc8d76d);
  addSite(scene, 'B', 12, 12, 0xe5a16c);

  const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x747a72, roughness: .98 });
  const rand = seeded(777);
  for (let i = 0; i < 110; i++) {
    const x = -26 + rand() * 51;
    const z = -27 + rand() * 54;
    if (Math.abs(x) < 26 && Math.abs(z) < 24 && rand() < .82) continue;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.12 + rand() * .34, 0), rubbleMat);
    rock.position.set(x, .05 + rand() * .08, z); rock.rotation.set(rand(), rand() * Math.PI, rand()); rock.scale.y = .45 + rand() * .55; rock.castShadow = true; scene.add(rock);
  }

  // An original industrial skyline surrounds the playable dock without blocking sight lines.
  for (let i = 0; i < 9; i++) {
    const x = -34 + i * 7.6;
    const h = 9 + ((i * 7) % 11);
    const silhouette = new THREE.Mesh(new THREE.BoxGeometry(5.5, h, 4.5), new THREE.MeshStandardMaterial({ color: 0x24302e, roughness: .96 }));
    silhouette.position.set(x, h / 2 - .1, 35); silhouette.receiveShadow = true; scene.add(silhouette);
    for (let w = -1; w <= 1; w++) {
      const light = new THREE.Mesh(new THREE.PlaneGeometry(.38, .62), new THREE.MeshBasicMaterial({ color: (i + w) % 3 ? 0x435854 : 0xb18b56, transparent: true, opacity: .38 }));
      light.position.set(x + w * 1.5, 3 + ((i + w + 3) % 3) * 2, 32.72); scene.add(light);
    }
  }

  return {
    colliders,
    sites: [{ id: 'A', x: -10, z: -13, radius: 2.5 }, { id: 'B', x: 12, z: 12, radius: 2.5 }],
    spawns: { ct: [V(-24, 0, -5), V(-24, 0, -2), V(-24, 0, 2), V(-24, 0, 5), V(-21, 0, 0)], t: [V(24, 0, -5), V(24, 0, -2), V(24, 0, 2), V(24, 0, 5), V(21, 0, 0)] },
    patrols: { ct: [V(-13, 0, -8), V(-4, 0, -3), V(-4, 0, 7), V(-15, 0, 12), V(3, 0, 15)], t: [V(13, 0, 8), V(4, 0, 4), V(4, 0, -6), V(-7, 0, -12), V(13, 0, 14)] },
    materials: mats,
  };
}

export function createRain(scene, count = 850) {
  const positions = new Float32Array(count * 6);
  const velocities = new Float32Array(count);
  const rand = seeded(402);
  for (let i = 0; i < count; i++) {
    const x = -36 + rand() * 72, y = rand() * 24, z = -30 + rand() * 60;
    const k = i * 6;
    positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
    positions[k + 3] = x + .08; positions[k + 4] = y - .7; positions[k + 5] = z;
    velocities[i] = 10 + rand() * 9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9db6b5, transparent: true, opacity: .23, depthWrite: false }));
  rain.frustumCulled = false; scene.add(rain);
  return { mesh: rain, velocities, positions, count };
}

export function stepRain(rain, delta, cameraPosition) {
  if (!rain) return;
  for (let i = 0; i < rain.count; i++) {
    const k = i * 6;
    rain.positions[k + 1] -= rain.velocities[i] * delta;
    rain.positions[k + 4] -= rain.velocities[i] * delta;
    rain.positions[k] += .8 * delta; rain.positions[k + 3] += .8 * delta;
    if (rain.positions[k + 1] < -.1 || Math.abs(rain.positions[k] - cameraPosition.x) > 34 || Math.abs(rain.positions[k + 2] - cameraPosition.z) > 30) {
      rain.positions[k] = cameraPosition.x - 30 + Math.random() * 60;
      rain.positions[k + 1] = 10 + Math.random() * 16;
      rain.positions[k + 2] = cameraPosition.z - 26 + Math.random() * 52;
      rain.positions[k + 3] = rain.positions[k] + .08;
      rain.positions[k + 4] = rain.positions[k + 1] - .7;
      rain.positions[k + 5] = rain.positions[k + 2];
    }
  }
  rain.mesh.geometry.attributes.position.needsUpdate = true;
}


