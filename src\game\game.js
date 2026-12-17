import * as THREE from 'three';
import { buildPortMap, createRain, stepRain } from './world.js';
import { createActor, actorFromObject } from './actors.js';
import { createFirstPersonHands, createWeaponModel } from './weapons.js';
import { WEAPONS, BUY_SECONDS, ROUND_SECONDS, BOMB_SECONDS, buyItem, determineRoundWinner, formatClock, makeLoadout, nextRoundState, roundReward } from './rules.js';
import { TacticalAudio } from './audio.js';
import { NetworkClient } from './network.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const forwardFromYaw = (yaw) => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x3d5051);
    this.scene.fog = new THREE.FogExp2(0x536160, .0145);
    this.camera = new THREE.PerspectiveCamera(90, window.innerWidth / window.innerHeight, .06, 220);
    this.camera.rotation.order = 'YXZ';
    this.#lighting();
    this.map = buildPortMap(this.scene);
    this.rain = createRain(this.scene, 720);
    this.#buildAtmosphere();

    this.clock = new THREE.Clock();
    this.menuTime = 0;
    this.active = false;
    this.paused = false;
    this.modalOpen = false;
    this.mode = 'competitive';
    this.team = 'ct';
    this.keys = new Set();
    this.mouse = { down: false, aim: false };
    this.sensitivity = Number(localStorage.getItem('bw-sensitivity') || .85);
    this.fov = Number(localStorage.getItem('bw-fov') || 90);
    this.volume = Number(localStorage.getItem('bw-volume') ?? 55) / 100;
    this.quality = localStorage.getItem('bw-quality') || 'high';
    this.audio = new TacticalAudio(this.volume);
    this.network = new NetworkClient((message) => this.#onNetworkMessage(message), (status) => this.ui?.networkStatus(status));
    this.networkStateAt = 0;
    this.networkRoom = null;
    this.networkPlayers = new Map();
    this.remoteActors = new Map();
    this.bots = [];
    this.player = null;
    this.playerPosition = new THREE.Vector3(0, 0, 0);
    this.playerVelocityY = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.lastStepAt = 0;
    this.lastHUDAt = 0;
    this.lastFireAt = 0;
    this.reloadAt = 0;
    this.recoilKick = 0;
    this.currentWeaponId = 'sidearm';
    this.primaryWeaponId = null;
    this.weaponStock = { sidearm: { ammo: WEAPONS.sidearm.magazine, reserve: WEAPONS.sidearm.reserve } };
    this.viewmodel = new THREE.Group();
    this.viewHands = null;
    this.viewWeapon = null;
    this.tracers = [];
    this.sparks = [];
    this.grenades = [];
    this.smokeClouds = [];
    this.bomb = { planted: false, site: null, timer: 0, position: null, progress: 0, defuseProgress: 0, model: null, carrier: null };
    this.round = this.#emptyRound();
    this.playerStats = { kills: 0, deaths: 0, assists: 0 };
    this.lossStreakCt = 0;
    this.lossStreakT = 0;
    this.deathTimer = 0;
    this.endTimer = 0;
    this.matchEnded = false;
    this.settings = { sensitivity: this.sensitivity, fov: this.fov, volume: this.volume, quality: this.quality };

    this.#bindEvents();
    this.#resize();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
    this.ui?.setSettings(this.settings);
  }

  #emptyRound() {
    return { round: 1, scoreCt: 0, scoreT: 0, phase: 'menu', secondsLeft: 0, bombPlanted: false, bombTimer: 0, winner: null, reason: '', moneyCt: 3700, moneyT: 3700 };
  }

  #lighting() {
    const hemi = new THREE.HemisphereLight(0xaec9c5, 0x292a24, 1.15); this.scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xc3d2cc, 2.05);
    moon.position.set(-20, 31, 18); moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -42; moon.shadow.camera.right = 42; moon.shadow.camera.top = 42; moon.shadow.camera.bottom = -42;
    moon.shadow.normalBias = .035; moon.shadow.bias = -.0002; this.scene.add(moon);
    const fill = new THREE.DirectionalLight(0x7899a1, .6); fill.position.set(20, 12, -24); this.scene.add(fill);
    const warm = new THREE.PointLight(0xe8a969, 48, 48, 1.7); warm.position.set(1, 11, -3); this.scene.add(warm);
    const blue = new THREE.PointLight(0x749ca2, 22, 32, 1.7); blue.position.set(-23, 7, 18); this.scene.add(blue);
  }

  #buildAtmosphere() {
    const steamMat = new THREE.MeshBasicMaterial({ color: 0xbecbc6, transparent: true, opacity: .045, depthWrite: false });
    this.steam = [];
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), steamMat.clone());
      puff.position.set(-4 + (i % 2) * .08, 2 + i * .28, -18); puff.scale.set(.2 + i * .09, .28 + i * .04, .2 + i * .08);
      this.scene.add(puff); this.steam.push(puff);
    }
    this.ambientMotes = [];
    for (let i = 0; i < 60; i++) {
      const mote = new THREE.Mesh(new THREE.SphereGeometry(.018 + Math.random() * .025, 5, 4), new THREE.MeshBasicMaterial({ color: 0xc5d4c9, transparent: true, opacity: .23 }));
      mote.position.set(-28 + Math.random() * 56, 1 + Math.random() * 8, -25 + Math.random() * 50); mote.userData.phase = Math.random() * 10;
      this.scene.add(mote); this.ambientMotes.push(mote);
    }
  }

  #bindEvents() {
    window.addEventListener('resize', () => this.#resize());
    document.addEventListener('keydown', (event) => this.#keyDown(event));
    document.addEventListener('keyup', (event) => this.keys.delete(event.code));
    document.addEventListener('mousemove', (event) => {
      if (!this.active || document.pointerLockElement !== this.canvas || this.paused || this.modalOpen) return;
      this.yaw -= event.movementX * this.sensitivity * .0022;
      this.pitch = clamp(this.pitch - event.movementY * this.sensitivity * .0022, -1.48, 1.48);
    });
    document.addEventListener('mousedown', (event) => {
      if (!this.active || this.paused || this.modalOpen) return;
      if (document.pointerLockElement !== this.canvas) { this.canvas.requestPointerLock?.(); return; }
      if (event.button === 0) this.mouse.down = true;
      if (event.button === 2) this.mouse.aim = true;
    });
    document.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.mouse.down = false;
      if (event.button === 2) this.mouse.aim = false;
    });
    document.addEventListener('contextmenu', (event) => { if (this.active) event.preventDefault(); });
    document.addEventListener('pointerlockchange', () => {
      if (this.active && !this.paused && !this.modalOpen && !document.pointerLockElement) this.ui?.pointerHint(true);
      else this.ui?.pointerHint(false);
    });
  }

  #resize() {
    const width = window.innerWidth, height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    const scale = this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.15 : 1.45;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, scale));
  }

  setSettings(settings) {
    this.sensitivity = Number(settings.sensitivity ?? this.sensitivity);
    this.fov = Number(settings.fov ?? this.fov);
    this.volume = Number(settings.volume ?? this.volume);
    this.quality = settings.quality ?? this.quality;
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = this.quality !== 'low';
    this.audio.setVolume(this.volume);
    localStorage.setItem('bw-sensitivity', String(this.sensitivity));
    localStorage.setItem('bw-fov', String(this.fov));
    localStorage.setItem('bw-volume', String(Math.round(this.volume * 100)));
    localStorage.setItem('bw-quality', this.quality);
    this.#resize();
  }

  async connectNetwork(options) {
    try {
      const welcome = await this.network.connect(options);
      this.networkRoom = options.room.toUpperCase();
      if (welcome.team) this.team = welcome.team;
      return welcome;
    } catch (error) {
      this.ui?.networkStatus({ state: 'error', message: error.message });
      throw error;
    }
  }

  startMatch({ mode = 'competitive', team = this.team } = {}) {
    this.mode = mode;
    this.team = this.network.connected ? this.network.team : team;
    this.active = true; this.paused = false; this.modalOpen = false; this.matchEnded = false;
    this.round = this.#emptyRound(); this.round.phase = mode === 'deathmatch' ? 'live' : 'buy'; this.round.secondsLeft = mode === 'deathmatch' ? 0 : BUY_SECONDS;
    this.round.round = 1; this.round.scoreCt = 0; this.round.scoreT = 0;
    this.playerStats = { kills: 0, deaths: 0, assists: 0 };
    this.bomb = { planted: false, site: null, timer: 0, position: null, progress: 0, defuseProgress: 0, model: null, carrier: null };
    this.keys.clear(); this.tracers.forEach((item) => this.scene.remove(item.mesh)); this.tracers = [];
    this.grenades.forEach((item) => this.scene.remove(item.mesh)); this.grenades = [];
    this.smokeClouds.forEach((item) => this.scene.remove(item.group)); this.smokeClouds = [];
    this.bots.forEach((actor) => this.scene.remove(actor.group)); this.bots = [];
    this.remoteActors.forEach((actor) => this.scene.remove(actor.group)); this.remoteActors.clear();
    this.player = createActor(this.team, 'YOU', { player: true }); this.player.group.visible = false;
    this.player.health = 100; this.player.armor = 0; this.player.alive = true; this.player.kills = 0; this.player.deaths = 0;
    this.player.money = 3700; this.player.loadout = makeLoadout(); this.player.primaryWeaponId = null; this.player.grenadeSlots = { smoke: 0, flash: 0, frag: 0 };
    this.currentWeaponId = 'sidearm'; this.primaryWeaponId = null; this.weaponStock = { sidearm: { ammo: 15, reserve: 60 } };
    this.deathTimer = 0; this.endTimer = 0; this.yaw = this.team === 'ct' ? -Math.PI / 2 : Math.PI / 2; this.pitch = 0;
    this.playerPosition.copy(this.map.spawns[this.team][0]);
    const clients = Array.from(this.networkPlayers.values());
    this.#spawnBots(clients);
    this.#rebuildViewmodel();
    this.audio.init().catch(() => {});
    this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
    this.ui?.showMatch({ mode: this.mode, team: this.team });
    this.ui?.updateHUD(this.getHUDState());
    if (mode !== 'deathmatch') this.ui?.openBuy(true);
    else this.canvas.requestPointerLock?.();
  }

  returnToMenu() {
    this.active = false; this.paused = false; this.modalOpen = false;
    document.exitPointerLock?.();
    this.camera.remove(this.viewmodel);
    this.player?.group.removeFromParent();
    this.bots.forEach((actor) => actor.group.removeFromParent()); this.bots = [];
    this.remoteActors.forEach((actor) => actor.group.removeFromParent()); this.remoteActors.clear();
    this.ui?.showMenu();
    this.camera.position.set(0, 8, 37); this.camera.lookAt(0, 3.1, 0);
  }

  openModal(name) {
    this.modalOpen = true;
    this.mouse.down = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
    if (this.active) this.paused = true;
  }

  closeModal(name) {
    this.modalOpen = false;
    if (this.active) this.paused = false;
    if (this.active && !this.paused) this.canvas.requestPointerLock?.();
  }

  buy(id) {
    if (!this.active || this.mode === 'deathmatch' || this.round.phase !== 'buy') return false;
    const result = buyItem({ ...this.player, loadout: this.player.loadout, team: this.team }, id);
    if (!result.ok) {
      const messages = { insufficient_funds: 'Недостаточно средств', team_restricted: 'Оружие доступно другой команде', already_owned: 'Снаряжение уже куплено', inventory_full: 'Лимит гранат достигнут' };
      this.ui?.toast(messages[result.reason] || 'Покупка недоступна'); return false;
    }
    this.player.money = result.player.money;
    this.player.loadout = result.player.loadout;
    if (WEAPONS[id]) {
      this.primaryWeaponId = id;
      this.currentWeaponId = id;
      this.weaponStock[id] = { ammo: WEAPONS[id].magazine, reserve: WEAPONS[id].reserve };
      this.#rebuildViewmodel();
    }
    this.player.armor = this.player.loadout.armor;
    this.player.grenadeSlots = { ...this.player.loadout.grenades };
    this.audio.hit();
    this.ui?.updateBuy({ money: this.player.money, loadout: this.player.loadout });
    this.ui?.updateHUD(this.getHUDState());
    this.ui?.toast(`${id === 'armor' ? 'Броня куплена' : (WEAPONS[id]?.name || 'Снаряжение куплено')} · $${result.cost}`);
    return true;
  }

  #spawnBots(existingPlayers = []) {
    const networkCount = { ct: 0, t: 0 };
    for (const remote of existingPlayers) if (remote.id !== this.network.id && remote.team) networkCount[remote.team]++;
    for (const team of ['ct', 't']) {
      const actualPlayers = (this.team === team ? 1 : 0) + networkCount[team];
      const count = clamp(5 - actualPlayers, 0, 5);
      for (let i = 0; i < count; i++) {
        const spawn = this.map.spawns[team][(i + actualPlayers) % this.map.spawns[team].length];
        const actor = createActor(team, `${team.toUpperCase()}-${String(i + 1).padStart(2, '0')}`);
        actor.group.position.copy(spawn); actor.health = 100; actor.armor = 100; actor.alive = true;
        actor.botIndex = i; actor.patrolIndex = (i + (team === 'ct' ? 1 : 0)) % this.map.patrols[team].length;
        actor.fireCooldown = 1 + Math.random(); actor.moveCooldown = 0; actor.plantProgress = 0; actor.defuseProgress = 0;
        actor.accuracy = .33 + Math.random() * .16;
        this.scene.add(actor.group); this.bots.push(actor);
      }
    }
    this.bomb.carrier = this.bots.find((actor) => actor.team === 't')?.id || null;
    if (this.network.connected) {
      const all = Array.from(this.networkPlayers.values());
      this.#syncRemoteActors(all);
    }
  }

  #rebuildViewmodel() {
    if (this.viewmodel.parent) this.camera.remove(this.viewmodel);
    this.viewmodel = new THREE.Group();
    this.viewHands = createFirstPersonHands(this.team); this.viewHands.position.set(0, -.12, -.11); this.viewmodel.add(this.viewHands);
    this.viewWeapon = createWeaponModel(this.currentWeaponId, this.currentWeaponId === 'sidearm' ? .55 : .67);
    this.viewWeapon.position.set(.34, -.22, -.62);
    this.viewWeapon.rotation.set(.02, Math.PI / 2, -.035);
    this.viewmodel.add(this.viewWeapon);
    this.camera.add(this.viewmodel);
    this.scene.add(this.camera);
  }

  #keyDown(event) {
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault();
    if (!this.active) return;
    if (event.code === 'Escape') {
      if (!this.paused) { this.ui?.openPause(); this.openModal('pause'); }
      return;
    }
    if (this.paused || this.modalOpen) return;
    this.keys.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyB') this.ui?.openBuy(this.round.phase === 'buy' && this.mode !== 'deathmatch');
    if (event.code === 'KeyH' || event.code === 'Tab') { event.preventDefault(); this.ui?.openScoreboard(this.getScoreboard()); }
    if (event.code === 'KeyR') this.#reload();
    if (event.code === 'KeyE') this.#interact();
    if (event.code === 'Digit1') this.#setCurrentWeapon(this.primaryWeaponId || 'sidearm');
    if (event.code === 'Digit2') this.#setCurrentWeapon('sidearm');
    if (event.code === 'KeyQ') this.#setCurrentWeapon(this.currentWeaponId === 'sidearm' ? (this.primaryWeaponId || 'sidearm') : 'sidearm');
    if (event.code === 'KeyG') this.#throwGrenade();
  }

  #setCurrentWeapon(id) {
    if (!WEAPONS[id]) return;
    if (id !== 'sidearm' && id !== this.primaryWeaponId) return;
    this.currentWeaponId = id;
    this.weaponStock[id] ||= { ammo: WEAPONS[id].magazine, reserve: WEAPONS[id].reserve };
    this.#rebuildViewmodel();
    this.ui?.updateHUD(this.getHUDState());
  }

  #reload() {
    const weapon = WEAPONS[this.currentWeaponId];
    const stock = this.weaponStock[this.currentWeaponId];
    if (!weapon || !stock || this.reloadAt || stock.ammo >= weapon.magazine || stock.reserve <= 0) return;
    this.reloadAt = performance.now() + (this.currentWeaponId === 'scout' ? 1.9 : 1.55) * 1000;
    this.audio.reload(); this.ui?.toast('ПЕРЕЗАРЯДКА');
  }

  #completeReload() {
    const weapon = WEAPONS[this.currentWeaponId]; const stock = this.weaponStock[this.currentWeaponId];
    if (!weapon || !stock) return;
    const needed = weapon.magazine - stock.ammo; const amount = Math.min(needed, stock.reserve);
    stock.ammo += amount; stock.reserve -= amount; this.reloadAt = 0;
  }

  #interact() {
    if (this.mode !== 'competitive' || this.round.phase !== 'live' || !this.player?.alive) return;
    if (this.team === 't' && !this.bomb.planted) {
      const site = this.#nearSite(this.playerPosition);
      if (!site) return this.ui?.toast('Подойдите ближе к точке A или B');
      this.bomb.progress = 0; this.bomb.plantSite = site;
      this.ui?.toast(`Установка заряда на ${site.id}`);
    } else if (this.team === 'ct' && this.bomb.planted && this.bomb.position && distance2D(this.playerPosition, this.bomb.position) < 2.6) {
      this.bomb.defuseProgress = 0; this.bomb.defuser = 'player';
      this.ui?.toast('Обезвреживание заряда');
    }
  }

  #throwGrenade() {
    if (!this.player?.alive || this.mode === 'deathmatch') return;
    const slots = this.player.grenadeSlots || {};
    const type = slots.frag > 0 ? 'frag' : slots.smoke > 0 ? 'smoke' : slots.flash > 0 ? 'flash' : null;
    if (!type) return this.ui?.toast('Нет гранат');
    slots[type]--;
    const direction = forwardFromYaw(this.yaw).applyAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch).normalize();
    const mesh = new THREE.Group();
    const shellMat = new THREE.MeshStandardMaterial({ color: type === 'smoke' ? 0x66736d : type === 'flash' ? 0xb3a97a : 0x50604b, roughness: .5, metalness: .4 });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 10), shellMat); shell.castShadow = true; mesh.add(shell);
    const band = new THREE.Mesh(new THREE.TorusGeometry(.085, .018, 5, 12), new THREE.MeshStandardMaterial({ color: 0x202722, metalness: .6, roughness: .35 })); band.rotation.x = Math.PI / 2; mesh.add(band);
    mesh.position.copy(this.playerPosition).add(new THREE.Vector3(0, 1.45, 0)).add(direction.clone().multiplyScalar(.65));
    this.scene.add(mesh);
    this.grenades.push({ mesh, type, velocity: direction.multiplyScalar(11).add(new THREE.Vector3(0, 3.2, 0)), life: 0, spin: Math.random() * 6 });
    this.audio.grenade(); this.ui?.updateHUD(this.getHUDState());
  }

  #nearSite(position) {
    return this.map.sites.find((site) => distance2D(position, site) <= site.radius);
  }

  #moveActor(position, direction, speed, delta, radius = .36) {
    if (direction.lengthSq() < .0001) return false;
    direction.normalize();
    const distance = speed * delta;
    let moved = false;
    for (const axis of ['x', 'z']) {
      const candidate = position.clone(); candidate[axis] += direction[axis] * distance;
      if (axis === 'x') candidate.x = clamp(candidate.x, -26, 27.8);
      if (axis === 'z') candidate.z = clamp(candidate.z, -27.5, 27.8);
      let blocked = false;
      for (const collider of this.map.colliders) {
        if (position.y > collider.height + .15) continue;
        const nx = clamp(candidate.x, collider.x - collider.width / 2, collider.x + collider.width / 2);
        const nz = clamp(candidate.z, collider.z - collider.depth / 2, collider.z + collider.depth / 2);
        if ((candidate.x - nx) ** 2 + (candidate.z - nz) ** 2 < radius ** 2) { blocked = true; break; }
      }
      if (!blocked) { position[axis] = candidate[axis]; moved = true; }
    }
    return moved;
  }

  #lineClear(origin, target) {
    const delta = target.clone().sub(origin);
    const length = delta.length();
    const steps = Math.ceil(length / .45);
    for (let i = 1; i < steps - 1; i++) {
      const p = origin.clone().addScaledVector(delta, i / steps);
      for (const collider of this.map.colliders) {
        if (p.x > collider.x - collider.width / 2 && p.x < collider.x + collider.width / 2 && p.z > collider.z - collider.depth / 2 && p.z < collider.z + collider.depth / 2 && p.y > .1 && p.y < collider.height) return false;
      }
    }
    return true;
  }

  #getActors() { return [this.player, ...this.bots, ...this.remoteActors.values()].filter(Boolean); }

  #aliveCounts() {
    const alive = this.#getActors().filter((actor) => actor.alive);
    return { ct: alive.filter((a) => a.team === 'ct').length, t: alive.filter((a) => a.team === 't').length };
  }

  #updatePlayer(delta, time) {
    if (!this.player?.alive) {
      if (this.mode === 'deathmatch' && this.deathTimer <= 0) this.#respawnPlayer();
      else this.deathTimer -= delta;
      this.camera.position.copy(this.playerPosition).add(V3(0, 1.55, 0));
      return;
    }
    const forward = forwardFromYaw(this.yaw);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const direction = new THREE.Vector3();
    if (this.keys.has('KeyW')) direction.add(forward);
    if (this.keys.has('KeyS')) direction.sub(forward);
    if (this.keys.has('KeyD')) direction.add(right);
    if (this.keys.has('KeyA')) direction.sub(right);
    const moving = direction.lengthSq() > 0;
    const crouched = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    const walking = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = crouched ? 2.1 : walking ? 3 : 4.85;
    const didMove = this.#moveActor(this.playerPosition, direction, speed, delta, .34);
    if (this.keys.has('Space') && this.playerPosition.y <= .01) this.playerVelocityY = 5.6;
    this.playerVelocityY -= 13.5 * delta;
    this.playerPosition.y = Math.max(0, this.playerPosition.y + this.playerVelocityY * delta);
    if (this.playerPosition.y === 0) this.playerVelocityY = 0;
    if (didMove && moving && time - this.lastStepAt > (walking ? .58 : crouched ? .8 : .38)) {
      this.lastStepAt = time; this.audio.footstep(this.playerPosition.x > 7 ? 'metal' : 'concrete');
    }

    this.camera.position.set(this.playerPosition.x, this.playerPosition.y + (crouched ? 1.25 : 1.63), this.playerPosition.z);
    const aimingFov = this.mouse.aim && this.currentWeaponId !== 'sidearm' ? this.fov * .73 : this.fov;
    this.camera.fov += (aimingFov - this.camera.fov) * Math.min(1, delta * 8);
    this.camera.rotation.set(this.pitch - this.recoilKick, this.yaw, 0, 'YXZ');
    this.recoilKick = Math.max(0, this.recoilKick - delta * .45);

    if (this.viewmodel) {
      const swayX = moving ? Math.sin(time * (walking ? 5 : 8)) * .018 : Math.sin(time * 1.3) * .004;
      const swayY = moving ? Math.abs(Math.sin(time * (walking ? 5 : 8))) * .012 : Math.sin(time * 1.3) * .004;
      this.viewmodel.position.set(swayX, swayY, 0);
    }
    if (this.mouse.down && !this.reloadAt) this.#firePlayer(time);
    if (this.reloadAt && performance.now() >= this.reloadAt) this.#completeReload();
    this.#updateObjectiveUse(delta);
  }

  #firePlayer(time) {
    const weapon = WEAPONS[this.currentWeaponId]; const stock = this.weaponStock[this.currentWeaponId];
    if (!weapon || !stock || time - this.lastFireAt < 60 / weapon.rpm) return;
    if (stock.ammo <= 0) { this.#reload(); return; }
    this.lastFireAt = time; stock.ammo--;
    this.recoilKick = Math.min(.045, this.recoilKick + weapon.recoil);
    if (this.viewWeapon?.userData?.flash) {
      this.viewWeapon.userData.flash.visible = true;
      window.setTimeout(() => { if (this.viewWeapon?.userData?.flash) this.viewWeapon.userData.flash.visible = false; }, 45);
    }
    this.audio.shoot(this.currentWeaponId);
    const pellets = weapon.pellets || 1;
    let hit = false;
    for (let i = 0; i < pellets; i++) {
      const spread = weapon.spread * (this.keys.has('ControlLeft') ? .72 : this.keys.has('ShiftLeft') ? .82 : 1.15);
      const ray = new THREE.Raycaster();
      const dir = forwardFromYaw(this.yaw).applyAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch);
      dir.x += (Math.random() - .5) * spread; dir.y += (Math.random() - .5) * spread; dir.z += (Math.random() - .5) * spread; dir.normalize();
      ray.set(this.camera.position, dir); ray.far = weapon.range;
      const targets = this.#getActors().filter((actor) => actor && actor.alive && actor.team !== this.team && !actor.player).map((actor) => actor.group);
      const intersects = ray.intersectObjects(targets, true);
      let end = this.camera.position.clone().addScaledVector(dir, weapon.range);
      if (intersects.length) {
        const inter = intersects[0]; const actor = actorFromObject(inter.object);
        if (actor && actor.team !== this.team) {
          end = inter.point; const zone = this.#hitZone(inter.object);
          this.#damageActor(actor, weapon.damage * (zone === 'head' ? 2.15 : zone === 'leg' ? .68 : 1), this.player, zone);
          hit = true;
        }
      }
      this.#addTracer(this.camera.position.clone().add(forwardFromYaw(this.yaw).multiplyScalar(.55)).add(V3(.22, -.18, 0)), end, 0xf0d98a, .07);
    }
    if (hit) { this.audio.hit(); this.ui?.hitMarker(); }
    if (this.network.connected) {
      const dir = forwardFromYaw(this.yaw).applyAxisAngle(new THREE.Vector3(1, 0, 0), this.pitch).normalize();
      this.network.sendShot({ origin: { x: this.playerPosition.x, y: this.playerPosition.y + 1.48, z: this.playerPosition.z }, direction: { x: dir.x, y: dir.y, z: dir.z }, weaponId: this.currentWeaponId });
    }
    this.ui?.updateHUD(this.getHUDState());
  }

  #hitZone(object) {
    let current = object;
    while (current) { if (current.userData?.zone) return current.userData.zone; current = current.parent; }
    return 'torso';
  }

  #damageActor(target, damage, attacker, zone = 'torso') {
    if (!target?.alive) return;
    let remaining = damage;
    if (target.armor > 0) {
      const absorbed = Math.min(target.armor, damage * (zone === 'head' ? .58 : .67));
      target.armor -= absorbed; remaining -= absorbed * .65;
    }
    target.health = Math.max(0, target.health - remaining);
    if (target.player) {
      this.player.health = target.health; this.player.armor = target.armor;
      this.ui?.updateHUD(this.getHUDState());
      this.ui?.damageDirection(attacker?.group?.position || attacker?.position || null);
    } else if (target.network && this.network.connected) {
      target.health = Math.max(0, target.health);
    }
    this.#spark(target.group.position.clone().add(V3(0, 1.1, 0)), zone === 'head' ? 0xf3c77c : 0xd6b88f);
    if (target.health <= 0) this.#killActor(target, attacker);
  }

  #killActor(target, attacker) {
    if (!target.alive) return;
    target.alive = false; target.deaths = (target.deaths || 0) + 1; target.group.userData.dead = true;
    target.group.traverse((object) => { if (object.isMesh && object.material?.color && !object.material.transparent) object.material = object.material.clone(); });
    target.lower.rotation.z = target.team === 'ct' ? .1 : -.1;
    if (attacker && attacker !== target) {
      attacker.kills = (attacker.kills || 0) + 1;
      if (attacker.player) { this.playerStats.kills++; this.player.money = Math.min(16000, this.player.money + 300); }
    }
    this.ui?.killFeed(attacker?.name || 'ENVIRONMENT', target.name, this.currentWeaponId);
    this.ui?.toast(`${attacker?.name === 'YOU' ? 'ПРОТИВНИК УСТРАНЁН' : 'ОПЕРАТИВНИК ПОТЕРЯН'}`);
    if (target.player) {
      this.playerStats.deaths++; this.deathTimer = this.mode === 'deathmatch' ? 3 : 999;
      this.mouse.down = false; this.ui?.centerMessage('ВЫ УСТРАНЕНЫ', this.mode === 'deathmatch' ? 'ВОЗРОЖДЕНИЕ ЧЕРЕЗ 3 СЕК.' : 'НАБЛЮДЕНИЕ ДО КОНЦА РАУНДА');
    }
    if (this.mode === 'deathmatch' && target.player) this.deathTimer = 3;
  }

  #respawnPlayer() {
    this.player.alive = true; this.player.health = 100; this.player.armor = 100;
    this.playerPosition.copy(this.map.spawns[this.team][Math.floor(Math.random() * this.map.spawns[this.team].length)]);
    this.player.group.rotation.set(0, 0, 0); this.player.lower.rotation.set(0, 0, 0);
    this.deathTimer = 0; this.ui?.centerMessage('ВОЗРОЖДЕНИЕ', 'ВПЕРЁД');
  }

  #addTracer(start, end, color, lifetime = .11) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: .88, depthWrite: false });
    const line = new THREE.Line(geo, material); line.frustumCulled = false; this.scene.add(line);
    this.tracers.push({ mesh: line, life: lifetime, max: lifetime });
  }

  #spark(position, color = 0xf1c77b) {
    const group = new THREE.Group(); group.position.copy(position);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    for (let i = 0; i < 7; i++) {
      const bit = new THREE.Mesh(new THREE.SphereGeometry(.025 + Math.random() * .025, 5, 4), material);
      const dir = V3(Math.random() - .5, Math.random(), Math.random() - .5).normalize(); bit.userData.velocity = dir.multiplyScalar(2 + Math.random() * 3); group.add(bit);
    }
    this.scene.add(group); this.sparks.push({ group, life: .24 });
  }

  #updateBots(delta, time) {
    if (!this.active || this.round.phase !== 'live') return;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      let wasMoving = false;
      let wasFiring = false;
      const targets = this.#getActors().filter((actor) => actor && actor.alive && actor.team !== bot.team && actor !== bot);
      let target = null, bestDistance = 28;
      for (const candidate of targets) {
        const d = distance2D(bot.group.position, candidate.player ? this.playerPosition : candidate.group.position);
        if (d >= bestDistance) continue;
        const targetPoint = candidate.player ? this.playerPosition.clone().add(V3(0, 1.25, 0)) : candidate.group.position.clone().add(V3(0, 1.2, 0));
        if (this.#lineClear(bot.group.position.clone().add(V3(0, 1.5, 0)), targetPoint)) { target = candidate; bestDistance = d; }
      }
      const botPos = bot.group.position;
      const targetPos = target ? (target.player ? this.playerPosition : target.group.position) : null;
      if (target && bestDistance < 23) {
        const dx = targetPos.x - botPos.x, dz = targetPos.z - botPos.z;
        bot.group.rotation.y = Math.atan2(-dx, -dz);
        bot.fireCooldown -= delta;
        if (bestDistance > 8) wasMoving = this.#moveActor(botPos, V3(dx, 0, dz), bot.team === 't' ? 2.5 : 1.75, delta, .32);
        if (bot.fireCooldown <= 0 && Math.random() < bot.accuracy) {
          wasFiring = true;
          bot.fireCooldown = .52 + Math.random() * .7;
          const from = botPos.clone().add(V3(0, 1.45, 0)).add(forwardFromYaw(bot.group.rotation.y).multiplyScalar(.5));
          const to = targetPos.clone().add(V3(0, target.player ? 1.28 : 1.2, 0));
          const miss = V3((Math.random() - .5) * .42, (Math.random() - .5) * .38, (Math.random() - .5) * .42);
          this.#addTracer(from, to.clone().add(miss), bot.team === 'ct' ? 0x9ab5b2 : 0xe5a26c, .095);
          if (Math.random() < .66) {
            const zone = Math.random() < .06 ? 'head' : 'torso';
            this.#damageActor(target, 6.5 + Math.random() * 8, bot, zone);
          }
          bot.weaponModel.userData.flash && (bot.weaponModel.userData.flash.visible = true);
          window.setTimeout(() => { if (bot.weaponModel?.userData?.flash) bot.weaponModel.userData.flash.visible = false; }, 36);
        }
      } else {
        bot.fireCooldown = Math.max(.15, bot.fireCooldown);
        let goal;
        if (bot.team === 't' && bot.id === this.bomb.carrier && !this.bomb.planted) {
          goal = this.map.sites[this.round.round % 2];
          if (distance2D(botPos, goal) < 2.5) this.#plantBomb(goal, bot);
        } else if (bot.team === 'ct' && this.bomb.planted && this.bomb.position) {
          goal = this.bomb.position;
          if (distance2D(botPos, goal) < 2.3) {
            bot.defuseProgress += delta;
            if (bot.defuseProgress > 5) this.#defuseBomb(bot);
          } else bot.defuseProgress = 0;
        } else {
          goal = this.map.patrols[bot.team][bot.patrolIndex];
          if (distance2D(botPos, goal) < 1.2) { bot.patrolIndex = (bot.patrolIndex + 1) % this.map.patrols[bot.team].length; goal = this.map.patrols[bot.team][bot.patrolIndex]; }
        }
        if (goal) {
          const dx = goal.x - botPos.x, dz = goal.z - botPos.z;
          bot.group.rotation.y = Math.atan2(-dx, -dz);
          wasMoving = this.#moveActor(botPos, V3(dx, 0, dz), 2.15, delta, .32);
        }
      }
      bot.updateAnimation(time, wasMoving, wasFiring, false);
    }
  }

  #updateObjectiveUse(delta) {
    if (this.mode !== 'competitive' || this.round.phase !== 'live' || !this.player?.alive) { this.ui?.objectivePrompt(null); return; }
    const site = this.#nearSite(this.playerPosition);
    if (this.team === 't' && !this.bomb.planted && site) {
      this.ui?.objectivePrompt(`УСТАНОВИТЬ ЗАРЯД НА ${site.id}`);
      if (this.keys.has('KeyE')) {
        this.bomb.plantSite = site; this.bomb.progress += delta;
        if (this.bomb.progress >= 2.8) this.#plantBomb(site, this.player);
      } else if (this.bomb.progress > 0) this.bomb.progress = 0;
    } else if (this.team === 'ct' && this.bomb.planted && this.bomb.position && distance2D(this.playerPosition, this.bomb.position) < 3) {
      this.ui?.objectivePrompt('ОБЕЗВРЕДИТЬ ЗАРЯД');
      if (this.keys.has('KeyE')) {
        this.bomb.defuser = 'player'; this.bomb.defuseProgress += delta;
        if (this.bomb.defuseProgress >= 5) this.#defuseBomb(this.player);
      } else if (this.bomb.defuser === 'player') { this.bomb.defuser = null; this.bomb.defuseProgress = 0; }
    } else this.ui?.objectivePrompt(null);
  }

  #plantBomb(site, actor) {
    if (this.bomb.planted || this.round.phase !== 'live') return;
    this.bomb.planted = true; this.bomb.site = site.id; this.bomb.timer = BOMB_SECONDS; this.bomb.position = V3(site.x, 0, site.z); this.bomb.progress = 0; this.bomb.plantSite = null;
    this.round.bombPlanted = true; this.round.bombTimer = BOMB_SECONDS;
    this.bomb.model = this.#createBombModel(this.bomb.position);
    if (actor?.player) this.player.money = Math.min(16000, this.player.money + 300);
    this.audio.plant(); this.ui?.centerMessage(`ЗАРЯД УСТАНОВЛЕН · ${site.id}`, 'У ЗАЩИТЫ ЕСТЬ 35 СЕКУНД');
  }

  #createBombModel(position) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.RoundedBoxGeometry(.36, .16, .25, 3, .04), new THREE.MeshStandardMaterial({ color: 0x292e29, roughness: .68, metalness: .18 }));
    body.position.y = .11; body.castShadow = true; root.add(body);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(.1, .055), new THREE.MeshBasicMaterial({ color: 0x9bb86d, emissive: 0x53672e, emissiveIntensity: 1 }));
    screen.position.set(0, .196, .04); root.add(screen);
    const led = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xe75a42, emissive: 0xe75a42, emissiveIntensity: 2 }));
    led.position.set(.12, .2, -.075); root.add(led); root.userData.led = led;
    root.position.copy(position); this.scene.add(root); return root;
  }

  #defuseBomb(actor) {
    if (!this.bomb.planted) return;
    this.bomb.planted = false; this.round.bombPlanted = false; this.bomb.timer = 0; this.bomb.defuseProgress = 0;
    if (actor?.player) this.player.money = Math.min(16000, this.player.money + 300);
    this.bomb.model?.removeFromParent(); this.bomb.model = null;
    this.#endRound('ct', 'ЗАРЯД ОБЕЗВРЕЖЕН');
  }

  #updateBomb(delta, time) {
    if (!this.bomb.planted) return;
    this.bomb.timer -= delta; this.round.bombTimer = this.bomb.timer;
    if (this.bomb.model?.userData?.led) this.bomb.model.userData.led.material.color.setHex(Math.floor(time * 5) % 2 ? 0xff3929 : 0xf3a341);
    if (this.bomb.timer <= 0) {
      this.bomb.model?.removeFromParent(); this.bomb.model = null;
      this.audio.explosion();
      this.#explodeAt(this.bomb.position);
      this.bomb.planted = false; this.round.bombPlanted = false;
      this.#endRound('t', 'ЗАРЯД ВЗОРВАН');
    }
  }

  #explodeAt(position) {
    const flash = new THREE.PointLight(0xff9a43, 900, 38, 1.3); flash.position.copy(position).add(V3(0, 1.2, 0)); this.scene.add(flash);
    const material = new THREE.MeshBasicMaterial({ color: 0xffac57, transparent: true, opacity: .55, depthWrite: false });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 12), material); sphere.position.copy(flash.position); this.scene.add(sphere);
    const start = performance.now();
    const tick = () => { const t = (performance.now() - start) / 540; sphere.scale.setScalar(1 + t * 9); material.opacity = Math.max(0, .55 * (1 - t)); flash.intensity = Math.max(0, 900 * (1 - t)); if (t >= 1) { this.scene.remove(flash, sphere); return; } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  #updateGrenades(delta) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const item = this.grenades[i]; item.life += delta; item.velocity.y -= 9.8 * delta;
      item.mesh.position.addScaledVector(item.velocity, delta); item.mesh.rotation.x += delta * 3; item.mesh.rotation.z += delta * 2;
      if (item.mesh.position.y < .13) { item.mesh.position.y = .13; item.velocity.y = Math.abs(item.velocity.y) * .35; item.velocity.x *= .74; item.velocity.z *= .74; }
      for (const collider of this.map.colliders) {
        if (item.mesh.position.x > collider.x - collider.width / 2 - .12 && item.mesh.position.x < collider.x + collider.width / 2 + .12 && item.mesh.position.z > collider.z - collider.depth / 2 - .12 && item.mesh.position.z < collider.z + collider.depth / 2 + .12 && item.mesh.position.y < collider.height) {
          item.velocity.x *= -.52; item.velocity.z *= -.52; item.mesh.position.addScaledVector(item.velocity, delta * .6); break;
        }
      }
      if (item.life > 2.3) {
        item.mesh.removeFromParent(); this.grenades.splice(i, 1); this.#detonateGrenade(item);
      }
    }
  }

  #detonateGrenade(item) {
    const pos = item.mesh.position.clone();
    this.audio.grenade();
    if (item.type === 'frag') {
      this.#explodeAt(pos);
      for (const actor of this.#getActors()) {
        if (!actor.alive) continue;
        const actorPos = actor.player ? this.playerPosition : actor.group.position;
        const d = distance2D(pos, actorPos);
        if (d < 8 && this.#lineClear(pos, actorPos)) this.#damageActor(actor, (1 - d / 9) * 105, this.player, 'torso');
      }
    } else if (item.type === 'smoke') this.#makeSmoke(pos, 8);
    else { this.#makeSmoke(pos, 3.2); this.ui?.flashScreen(); }
  }

  #makeSmoke(position, radius) {
    const group = new THREE.Group(); group.position.copy(position);
    const puffs = [];
    for (let i = 0; i < 26; i++) {
      const material = new THREE.MeshBasicMaterial({ color: i % 3 ? 0x6c7975 : 0x8a9690, transparent: true, opacity: .07 + Math.random() * .06, depthWrite: false });
      const puff = new THREE.Mesh(new THREE.SphereGeometry(.75 + Math.random() * .8, 9, 7), material);
      puff.position.set((Math.random() - .5) * radius, Math.random() * 2.2, (Math.random() - .5) * radius); puff.scale.set(1, .7 + Math.random() * .5, 1); puff.userData.phase = Math.random() * 7; group.add(puff); puffs.push(puff);
    }
    this.scene.add(group); this.smokeClouds.push({ group, puffs, life: 9, max: 9 });
  }

  #updateEffects(delta, time) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const item = this.tracers[i]; item.life -= delta; item.mesh.material.opacity = Math.max(0, item.life / item.max);
      if (item.life <= 0) { this.scene.remove(item.mesh); item.mesh.geometry.dispose(); item.mesh.material.dispose(); this.tracers.splice(i, 1); }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const item = this.sparks[i]; item.life -= delta;
      for (const bit of item.group.children) { bit.position.addScaledVector(bit.userData.velocity, delta); bit.userData.velocity.y -= 5 * delta; bit.material.opacity = Math.max(0, item.life / .24); }
      if (item.life <= 0) { item.group.removeFromParent(); this.sparks.splice(i, 1); }
    }
    for (const item of this.smokeClouds) {
      item.life -= delta; item.group.rotation.y += delta * .06;
      for (const puff of item.puffs) { puff.position.y += delta * .08; puff.scale.multiplyScalar(1 + delta * .045); puff.material.opacity = Math.min(.12, Math.max(0, item.life / item.max * .11)); }
    }
    this.smokeClouds = this.smokeClouds.filter((item) => { if (item.life > 0) return true; item.group.removeFromParent(); return false; });
    for (let i = 0; i < this.steam.length; i++) {
      const puff = this.steam[i]; puff.position.y += delta * .22; puff.material.opacity = .03 + Math.max(0, Math.sin(time * 1.2 + i)) * .025;
      if (puff.position.y > 5.4) puff.position.y = 1.8;
    }
    for (const mote of this.ambientMotes) { mote.position.y += Math.sin(time + mote.userData.phase) * delta * .035; mote.position.x += Math.cos(time * .3 + mote.userData.phase) * delta * .035; }
    if (this.bomb.model?.userData?.led) this.bomb.model.userData.led.material.emissiveIntensity = .7 + (Math.sin(time * 8) + 1) * .9;
  }

  #updateRound(delta) {
    if (this.mode === 'deathmatch' || !this.active || this.paused) return;
    if (this.round.phase === 'buy') {
      this.round.secondsLeft -= delta;
      if (this.round.secondsLeft <= 0) { this.round.secondsLeft = ROUND_SECONDS; this.round.phase = 'live'; this.ui?.centerMessage('РАУНД НАЧАЛСЯ', 'ВЫПОЛНИТЕ ЦЕЛЬ ОПЕРАЦИИ'); }
    } else if (this.round.phase === 'live') {
      if (!this.bomb.planted) this.round.secondsLeft -= delta;
      const counts = this.#aliveCounts();
      const winner = determineRoundWinner({ aliveCt: counts.ct, aliveT: counts.t, bombPlanted: this.bomb.planted, bombTimer: this.bomb.timer, timeLeft: this.round.secondsLeft });
      if (winner) this.#endRound(winner, winner === 'ct' ? (this.round.secondsLeft <= 0 ? 'ВРЕМЯ ВЫШЛО' : 'КОМАНДА ПРОТИВНИКА УСТРАНЕНА') : 'КОМАНДА ЗАЩИТЫ УСТРАНЕНА');
    } else if (this.round.phase === 'end') {
      this.endTimer -= delta;
      if (this.endTimer <= 0) this.#beginNextRound();
    }
  }

  #endRound(winner, reason) {
    if (this.round.phase === 'end' || this.mode === 'deathmatch') return;
    this.round.phase = 'end'; this.round.winner = winner; this.round.reason = reason; this.endTimer = 4.2;
    if (winner === 'ct') this.round.scoreCt++; else this.round.scoreT++;
    const localWon = winner === this.team;
    const localLossStreak = this.team === 'ct' ? this.lossStreakCt : this.lossStreakT;
    const reward = roundReward({ won: localWon, lossStreak: localLossStreak });
    const state = nextRoundState({ scoreCt: this.round.scoreCt - (winner === 'ct' ? 1 : 0), scoreT: this.round.scoreT - (winner === 't' ? 1 : 0), round: this.round.round - 1, previousWinner: winner, moneyCt: this.round.moneyCt, moneyT: this.round.moneyT, lossStreakCt: this.lossStreakCt, lossStreakT: this.lossStreakT });
    this.round.moneyCt = state.moneyCt; this.round.moneyT = state.moneyT;
    this.lossStreakCt = state.lossStreakCt; this.lossStreakT = state.lossStreakT;
    this.player.money = Math.min(16000, this.player.money + reward);
    this.audio.roundEnd(localWon); this.ui?.roundEnd({ winner, reason, scoreCt: this.round.scoreCt, scoreT: this.round.scoreT, localWon });
    if (this.round.scoreCt >= 13 || this.round.scoreT >= 13) {
      this.matchEnded = true; this.ui?.centerMessage(this.round.scoreCt > this.round.scoreT ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ', 'МАТЧ ЗАВЕРШЁН');
      this.endTimer = 999;
    }
  }

  #beginNextRound() {
    if (this.matchEnded) return;
    const winner = this.round.winner;
    this.round.round++;
    this.round.phase = 'buy'; this.round.secondsLeft = BUY_SECONDS; this.round.winner = null; this.round.reason = '';
    this.bomb.model?.removeFromParent(); this.bomb = { planted: false, site: null, timer: 0, position: null, progress: 0, defuseProgress: 0, model: null, carrier: null };
    this.player.alive = true; this.player.health = 100; this.player.armor = 0; this.player.loadout = makeLoadout(); this.player.grenadeSlots = { smoke: 0, flash: 0, frag: 0 };
    this.primaryWeaponId = null; this.currentWeaponId = 'sidearm'; this.weaponStock = { sidearm: { ammo: 15, reserve: 60 } };
    this.playerPosition.copy(this.map.spawns[this.team][0]); this.player.lower.rotation.set(0, 0, 0); this.player.group.rotation.set(0, 0, 0);
    for (const bot of this.bots) {
      bot.alive = true; bot.health = 100; bot.armor = 100; bot.lower.rotation.set(0, 0, 0); bot.group.rotation.set(0, 0, 0);
      const positions = this.map.spawns[bot.team]; bot.group.position.copy(positions[(bot.botIndex + 1) % positions.length]);
    }
    this.bomb.carrier = this.bots.find((actor) => actor.team === 't')?.id || null;
    this.#rebuildViewmodel(); this.ui?.roundStart(this.round); this.ui?.updateHUD(this.getHUDState()); this.ui?.openBuy(true);
    this.canvas.requestPointerLock?.();
  }

  #respawnDeathmatchBots(delta) {
    if (this.mode !== 'deathmatch') return;
    for (const bot of this.bots) {
      if (!bot.alive && (bot.respawnTimer ??= 2.5) <= 0) {
        bot.alive = true; bot.health = 100; bot.armor = 0; bot.lower.rotation.set(0, 0, 0); bot.group.position.copy(this.map.spawns[bot.team][Math.floor(Math.random() * 5)]); bot.respawnTimer = 2.5;
      } else if (!bot.alive) bot.respawnTimer -= delta;
    }
    if (this.playerStats.kills >= 30) {
      this.ui?.centerMessage('ПОБЕДА', '30 УСТРАНЕНИЙ'); this.active = false; this.endTimer = 999;
    }
  }

  #syncRemoteActors(players) {
    const ids = new Set();
    for (const netPlayer of players) {
      if (!netPlayer?.id || netPlayer.id === this.network.id) continue;
      ids.add(netPlayer.id); this.networkPlayers.set(netPlayer.id, netPlayer);
      let actor = this.remoteActors.get(netPlayer.id);
      if (!actor) {
        actor = createActor(netPlayer.team || 'ct', netPlayer.name || 'GUEST', { network: true });
        actor.networkId = netPlayer.id; actor.network = true; actor.group.position.set(netPlayer.state?.x || 0, 0, netPlayer.state?.z || 0); actor.alive = netPlayer.state?.alive !== false;
        this.scene.add(actor.group); this.remoteActors.set(netPlayer.id, actor);
      }
      actor.team = netPlayer.team || actor.team;
      if (netPlayer.state) {
        actor.targetPosition = V3(netPlayer.state.x || 0, netPlayer.state.y || 0, netPlayer.state.z || 0);
        actor.targetYaw = Number(netPlayer.state.yaw || 0); actor.alive = netPlayer.state.alive !== false;
        actor.health = Number(netPlayer.state.health ?? actor.health);
      }
    }
    for (const [id, actor] of this.remoteActors) {
      if (!ids.has(id)) { actor.group.removeFromParent(); this.remoteActors.delete(id); this.networkPlayers.delete(id); }
    }
  }

  #onNetworkMessage(message) {
    if (message.type === 'welcome') {
      this.network.id = message.id; this.network.team = message.team || this.network.team; this.team = message.team || this.team;
      this.#syncRemoteActors(message.players || []);
    } else if (message.type === 'players') this.#syncRemoteActors(message.players || []);
    else if (message.type === 'shot' && message.id !== this.network.id) {
      const from = message.origin ? V3(message.origin.x, message.origin.y, message.origin.z) : null;
      const dir = message.direction ? V3(message.direction.x, message.direction.y, message.direction.z).normalize() : null;
      if (from && dir) this.#addTracer(from, from.clone().addScaledVector(dir, 38), message.team === 'ct' ? 0x9ab5b2 : 0xe5a26c, .11);
    } else if (message.type === 'damage') {
      if (message.targetId === this.network.id && this.player) {
        this.player.health = message.health; this.player.armor = message.armor ?? this.player.armor;
        if (this.player.health <= 0) this.#killActor(this.player, null);
        this.ui?.updateHUD(this.getHUDState());
      } else {
        const actor = this.remoteActors.get(message.targetId);
        if (actor) { actor.health = message.health; actor.alive = message.health > 0; }
      }
    } else if (message.type === 'kill') this.ui?.killFeed(message.attackerName || 'OPERATIVE', message.targetName || 'OPERATIVE', message.weaponId || 'car4');
  }

  #updateNetwork(time) {
    if (!this.network.connected || !this.active || !this.player) return;
    if (time - this.networkStateAt > 50) {
      this.networkStateAt = time;
      this.network.sendState({ x: this.playerPosition.x, y: this.playerPosition.y, z: this.playerPosition.z, yaw: this.yaw, pitch: this.pitch, alive: this.player.alive, health: this.player.health, weaponId: this.currentWeaponId });
    }
    for (const actor of this.remoteActors.values()) {
      if (actor.targetPosition) actor.group.position.lerp(actor.targetPosition, .22);
      if (actor.targetYaw != null) actor.group.rotation.y += THREE.MathUtils.euclideanModulo(actor.targetYaw - actor.group.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
      actor.updateAnimation(time / 1000, distance2D(actor.group.position, actor.targetPosition || actor.group.position) > .2, false, false);
    }
  }

  getHUDState() {
    const stock = this.weaponStock[this.currentWeaponId] || { ammo: 0, reserve: 0 };
    return {
      phase: this.round.phase,
      seconds: this.bomb.planted ? this.bomb.timer : this.round.secondsLeft,
      scoreCt: this.round.scoreCt,
      scoreT: this.round.scoreT,
      health: this.player?.health ?? 100,
      armor: this.player?.armor ?? 0,
      money: this.player?.money ?? 3700,
      weaponId: this.currentWeaponId,
      weapon: WEAPONS[this.currentWeaponId]?.name || 'M-9',
      category: WEAPONS[this.currentWeaponId]?.category || 'ПИСТОЛЕТ',
      ammo: stock.ammo,
      reserve: stock.reserve,
      bombPlanted: this.bomb.planted,
      bombSite: this.bomb.site,
      mode: this.mode,
      team: this.team,
      round: this.round.round,
      kills: this.playerStats.kills,
      deaths: this.playerStats.deaths,
      grenadeCount: Object.values(this.player?.grenadeSlots || {}).reduce((a, b) => a + b, 0),
      aliveCt: this.#aliveCounts().ct,
      aliveT: this.#aliveCounts().t,
      radarActors: this.#getActors().filter((actor) => actor && actor.alive).map((actor) => {
        const pos = actor.player ? this.playerPosition : actor.group.position;
        return { x: pos.x, z: pos.z, team: actor.team, you: actor.player };
      }),
    };
  }

  getScoreboard() {
    const actors = this.#getActors().map((actor) => ({ name: actor.name, team: actor.team, kills: actor.kills || 0, deaths: actor.deaths || 0, ping: actor.network ? 34 : '--', alive: actor.alive, you: actor.player }));
    actors.sort((a, b) => a.team.localeCompare(b.team) || b.kills - a.kills);
    return { actors, round: this.round.round, scoreCt: this.round.scoreCt, scoreT: this.round.scoreT };
  }

  #menuCamera(delta) {
    this.menuTime += delta;
    const t = this.menuTime;
    this.camera.position.set(Math.sin(t * .065) * 4.2, 6.2 + Math.sin(t * .17) * .22, 37 - Math.cos(t * .065) * 2.5);
    this.camera.lookAt(-1.5 + Math.sin(t * .04) * 1.2, 2.8, 0);
  }

  animate() {
    requestAnimationFrame(this.animate);
    const delta = Math.min(.045, this.clock.getDelta());
    const now = performance.now();
    if (this.active && !this.paused) {
      this.#updatePlayer(delta, now / 1000);
      this.#updateBots(delta, now / 1000);
      this.#updateBomb(delta, now / 1000);
      this.#updateRound(delta);
      this.#updateNetwork(now);
      this.#respawnDeathmatchBots(delta);
      if (now - this.lastHUDAt > 110) { this.lastHUDAt = now; this.ui?.updateHUD(this.getHUDState()); }
    } else if (!this.active) this.#menuCamera(delta);
    this.#updateGrenades(delta);
    this.#updateEffects(delta, now / 1000);
    stepRain(this.rain, delta, this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }
}

function V3(x, y, z) { return new THREE.Vector3(x, y, z); }


