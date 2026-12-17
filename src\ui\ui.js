import { SHOP, WEAPONS } from '../game/rules.js';

const $ = (selector) => document.querySelector(selector);

export class UI {
  constructor() {
    this.game = null;
    this.mode = 'competitive';
    this.team = 'ct';
    this.selectedTab = 'play';
    this.toastTimer = 0;
    this.centerTimer = 0;
    this.buyOpen = false;
    this.network = { state: 'disconnected', message: 'Сервер не подключён.' };
    this.defaultPanelMap = $('.panel-map').innerHTML;
    this.defaultBrief = $('.panel-brief').innerHTML;
    this.bind();
  }

  setGame(game) { this.game = game; }

  bind() {
    $('#start-match').addEventListener('click', () => this.game?.startMatch({ mode: this.mode, team: this.team }));
    $('#open-network').addEventListener('click', () => this.showModal('network'));
    $('#open-settings').addEventListener('click', () => this.showModal('settings'));
    $('#settings-done').addEventListener('click', () => { this.applySettings(); this.hideModal('settings'); });
    $('#resume-match').addEventListener('click', () => this.hideModal('pause'));
    $('#return-menu').addEventListener('click', () => { this.hideAllModals(); this.game?.returnToMenu(); });
    $('#buy-done').addEventListener('click', () => this.hideModal('buy'));
    $('#host-room').addEventListener('click', () => this.connectRoom());
    $('#join-room').addEventListener('click', () => this.connectRoom());

    document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => {
      this.mode = button.dataset.mode;
      document.querySelectorAll('[data-mode]').forEach((el) => el.classList.toggle('active', el === button));
      const buttonLabel = $('#start-match span');
      buttonLabel.textContent = this.mode === 'deathmatch' ? 'НАЧАТЬ DEATHMATCH' : 'НАЧАТЬ ТРЕНИРОВКУ';
      $('#objective-label').textContent = this.mode === 'deathmatch' ? '30 УСТРАНЕНИЙ ДЛЯ ПОБЕДЫ' : 'ЗАДАЧА: ЗАЩИТИТЬ ПОРТ';
    }));

    document.querySelectorAll('[data-team]').forEach((button) => button.addEventListener('click', () => {
      this.team = button.dataset.team;
      document.querySelectorAll('[data-team]').forEach((el) => el.classList.toggle('active', el === button));
      this.toast(this.team === 'ct' ? 'КОМАНДА ЗАЩИТЫ' : 'КОМАНДА АТАКИ');
    }));

    document.querySelectorAll('[data-nav]').forEach((button) => button.addEventListener('click', () => this.renderMenuTab(button.dataset.nav)));
    document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => this.hideModal(button.dataset.close)));
    document.querySelectorAll('.modal').forEach((modal) => modal.addEventListener('mousedown', (event) => {
      if (event.target === modal && modal.id !== 'buy-modal') this.hideModal(modal.id.replace('-modal', ''));
    }));
    window.addEventListener('keyup', (event) => {
      if (event.code === 'Tab' || event.code === 'KeyH') this.hideModal('scoreboard');
    });
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' && !$('#pause-modal').classList.contains('hidden')) this.hideModal('pause');
    });

    this.bindSettings();
    this.renderBuyGrid();
    this.networkStatus(this.network);
  }

  renderMenuTab(tab) {
    this.selectedTab = tab;
    document.querySelectorAll('[data-nav]').forEach((el) => el.classList.toggle('active', el.dataset.nav === tab));
    const top = $('.panel-top > span');
    const map = $('.panel-map');
    const brief = $('.panel-brief');
    if (tab === 'play') {
      top.textContent = 'BRIEFING / 01'; map.innerHTML = this.defaultPanelMap; brief.innerHTML = this.defaultBrief;
      return;
    }
    if (tab === 'loadout') {
      top.textContent = 'ARMORY / 01';
      const weaponList = ['car4', 'vektor', 'smg', 'scout', 'shotgun'].map((id) => {
        const weapon = WEAPONS[id];
        return `<div class="armory-row"><span class="armory-glyph">${weapon.glyph}</span><span><strong>${weapon.name}</strong><small>${weapon.category}</small></span><b>$${weapon.price.toLocaleString('ru-RU')}</b></div>`;
      }).join('');
      map.innerHTML = `<div class="armory-list">${weaponList}</div>`;
      brief.innerHTML = '<div class="brief-title"><span class="brief-mark">+</span><strong>ПОПОЛНЕНИЕ АРСЕНАЛА</strong></div><p>Оружие, броню и гранаты можно купить в начале каждого раунда клавишей <b>B</b>.</p>';
      return;
    }
    top.textContent = 'OPERATOR / 07';
    const stats = JSON.parse(localStorage.getItem('bw-player-stats') || '{"matches":0,"wins":0,"kills":0,"deaths":0}');
    map.innerHTML = `<div class="profile-card"><div class="profile-emblem">${this.team.toUpperCase()}</div><div><small>ПОЗЫВНОЙ</small><strong>OPERATIVE 07</strong><span>ПОРТ · ПОЛЕВОЕ ПОДРАЗДЕЛЕНИЕ</span></div></div><div class="profile-stats"><div><small>МАТЧИ</small><strong>${stats.matches}</strong></div><div><small>ПОБЕДЫ</small><strong>${stats.wins}</strong></div><div><small>УСТРАНЕНИЯ</small><strong>${stats.kills}</strong></div><div><small>ПОТЕРИ</small><strong>${stats.deaths}</strong></div></div>`;
    brief.innerHTML = '<div class="brief-title"><span class="brief-mark">◎</span><strong>ОПЕРАТИВНИК</strong></div><p>Локальная статистика хранится в этом браузере. В сетевой комнате отображаются оперативники, подключённые к выбранному адресу.</p>';
  }

  bindSettings() {
    const controls = [
      ['sensitivity-setting', 'sensitivity-readout', (v) => Number(v).toFixed(2)],
      ['volume-setting', 'volume-readout', (v) => `${Math.round(Number(v))}%`],
      ['fov-setting', 'fov-readout', (v) => `${Math.round(Number(v))}°`],
    ];
    for (const [inputId, outputId, format] of controls) {
      $(`#${inputId}`).addEventListener('input', (event) => { $(`#${outputId}`).textContent = format(event.target.value); });
    }
  }

  setSettings(settings) {
    $('#sensitivity-setting').value = settings.sensitivity ?? .85;
    $('#sensitivity-readout').textContent = Number(settings.sensitivity ?? .85).toFixed(2);
    $('#volume-setting').value = Math.round((settings.volume ?? .55) * 100);
    $('#volume-readout').textContent = `${Math.round((settings.volume ?? .55) * 100)}%`;
    $('#fov-setting').value = settings.fov ?? 90;
    $('#fov-readout').textContent = `${Math.round(settings.fov ?? 90)}°`;
    $('#quality-setting').value = settings.quality || 'high';
  }

  applySettings() {
    const settings = {
      sensitivity: Number($('#sensitivity-setting').value),
      volume: Number($('#volume-setting').value) / 100,
      fov: Number($('#fov-setting').value),
      quality: $('#quality-setting').value,
    };
    this.game?.setSettings(settings);
    this.toast('НАСТРОЙКИ СОХРАНЕНЫ');
  }

  showMenu() {
    this.hideAllModals();
    $('#menu-screen').classList.remove('hidden');
    $('#hud').classList.add('hidden');
    this.renderMenuTab(this.selectedTab);
  }

  showMatch({ mode, team }) {
    this.mode = mode; this.team = team;
    $('#menu-screen').classList.add('hidden');
    $('#hud').classList.remove('hidden');
    $('#objective-label').textContent = mode === 'deathmatch' ? '30 УСТРАНЕНИЙ ДЛЯ ПОБЕДЫ' : team === 'ct' ? 'ЗАЩИТИТЕ ТОЧКИ A И B' : 'УСТАНОВИТЕ ЗАРЯД НА A ИЛИ B';
    this.hideAllModals();
  }

  showModal(name) {
    const modal = $(`#${name}-modal`);
    if (!modal) return;
    modal.classList.remove('hidden');
    this.game?.openModal(name);
    if (name === 'buy') this.renderBuyGrid();
  }

  hideModal(name) {
    const modal = $(`#${name}-modal`);
    if (!modal) return;
    modal.classList.add('hidden');
    this.game?.closeModal(name);
    if (name === 'buy') this.buyOpen = false;
  }

  hideAllModals() {
    document.querySelectorAll('.modal').forEach((modal) => modal.classList.add('hidden'));
    this.buyOpen = false;
    this.game?.closeModal('all');
  }

  openPause() { this.showModal('pause'); }

  openBuy(allowed = true) {
    if (!allowed) { this.toast('ЗАКУПКА ДОСТУПНА ТОЛЬКО В НАЧАЛЕ РАУНДА'); return; }
    this.buyOpen = true; this.renderBuyGrid(); this.showModal('buy');
  }

  updateBuy({ money, loadout }) {
    $('#buy-money').textContent = `$${Number(money).toLocaleString('ru-RU')}`;
    $('#money-value').textContent = `$${Number(money).toLocaleString('ru-RU')}`;
    this.renderBuyGrid(money, loadout);
  }

  renderBuyGrid(money = this.game?.player?.money ?? 3700, loadout = this.game?.player?.loadout) {
    const grid = $('#buy-grid');
    grid.replaceChildren();
    for (const item of SHOP) {
      const weapon = WEAPONS[item.id];
      const price = weapon?.price ?? item.price;
      const isWeapon = Boolean(weapon);
      const teamRestricted = (item.id === 'car4' && this.team === 't') || (item.id === 'vektor' && this.team === 'ct');
      const maxed = item.id === 'armor' && loadout?.armor >= 100 && loadout?.helmet || ['smoke', 'flash', 'frag'].includes(item.id) && loadout?.grenades?.[item.id] >= (item.id === 'flash' ? 2 : 1);
      const button = document.createElement('button');
      button.className = 'buy-item';
      button.disabled = teamRestricted || maxed || price > money;
      const label = isWeapon ? weapon.name : item.name;
      const category = isWeapon ? weapon.category : item.label;
      const glyph = isWeapon ? weapon.glyph : item.glyph;
      const ammo = isWeapon ? `${weapon.magazine} / ${weapon.reserve} · ${Math.round(weapon.damage)} УРОН` : item.slot;
      button.innerHTML = `<span class="buy-glyph">${glyph}</span><span class="buy-type">${item.slot.toUpperCase()}</span><strong>${label}</strong><span class="buy-meta"><span>${category}</span><span class="buy-price">$${price.toLocaleString('ru-RU')}</span></span><span class="buy-ammo">${ammo}</span>`;
      button.addEventListener('click', () => { if (this.game?.buy(item.id)) this.updateBuy({ money: this.game.player.money, loadout: this.game.player.loadout }); });
      grid.append(button);
    }
    $('#buy-money').textContent = `$${Number(money).toLocaleString('ru-RU')}`;
  }

  async connectRoom() {
    const room = $('#room-code').value.trim().toUpperCase();
    const url = $('#server-address').value.trim();
    if (!room) return this.networkStatus({ state: 'error', message: 'Введите код комнаты.' });
    this.networkStatus({ state: 'connecting', message: `Подключение к ${room}…` });
    try {
      const welcome = await this.game.connectNetwork({ url, room, name: 'OPERATIVE 07', team: this.team });
      if (welcome.team) this.team = welcome.team;
      document.querySelectorAll('[data-team]').forEach((el) => el.classList.toggle('active', el.dataset.team === this.team));
      this.networkStatus({ state: 'connected', message: `Подключено · ${room} · ${welcome.count}/10` });
      this.toast('ПРИВАТНАЯ КОМНАТА ГОТОВА');
    } catch (error) {
      this.networkStatus({ state: 'error', message: error.message || 'Не удалось подключиться. Запустите сервер проекта.' });
    }
  }

  networkStatus({ state = 'disconnected', message = 'Сервер не подключён.' }) {
    this.network = { state, message };
    const status = $('#network-status');
    status.textContent = message;
    status.classList.toggle('connected', state === 'connected');
    status.classList.toggle('error', state === 'error');
    if (state === 'connected') $('.online-status').innerHTML = '<i></i> PRIVATE ROOM';
    else if (state === 'disconnected') $('.online-status').innerHTML = '<i></i> LOCAL BUILD';
  }

  updateHUD(state) {
    $('#score-ct').textContent = String(state.scoreCt ?? 0).padStart(2, '0');
    $('#score-t').textContent = String(state.scoreT ?? 0).padStart(2, '0');
    $('#round-phase').textContent = state.phase === 'buy' ? 'BUY PHASE' : state.phase === 'end' ? 'ROUND END' : state.bombPlanted ? 'BOMB PLANTED' : state.mode === 'deathmatch' ? 'DEATHMATCH' : 'LIVE ROUND';
    $('#round-timer').textContent = state.mode === 'deathmatch' ? String(state.kills ?? 0).padStart(2, '0') : formatClock(state.seconds);
    $('#objective-label').textContent = state.mode === 'deathmatch' ? `УСТРАНЕНИЯ ${state.kills}/30` : state.bombPlanted ? `ЗАРЯД · ${state.bombSite}` : state.team === 'ct' ? `${state.aliveT} ЦЕЛЕЙ · ${state.aliveCt} ЗАЩИТНИКОВ` : `${state.aliveCt} ЦЕЛЕЙ · ${state.aliveT} АТАКУЮЩИХ`;
    $('#health-value').textContent = Math.round(state.health);
    $('#armor-value').textContent = Math.round(state.armor);
    $('#health-bar').style.width = `${Math.max(0, state.health)}%`;
    $('#armor-bar').style.width = `${Math.max(0, state.armor)}%`;
    $('#weapon-name').textContent = state.weapon;
    $('#weapon-category').textContent = state.category;
    $('#ammo-current').textContent = String(state.ammo).padStart(2, '0');
    $('#ammo-reserve').textContent = String(state.reserve).padStart(2, '0');
    $('#money-value').textContent = `$${Number(state.money).toLocaleString('ru-RU')}`;
    const radar = $('#radar-dots'); radar.replaceChildren();
    for (const actor of state.radarActors || []) {
      const dot = document.createElement('i'); dot.className = `radar-dot ${actor.you ? 'you' : actor.team === state.team ? 'ally' : 'enemy'}`;
      dot.style.left = `${50 + Math.max(-42, Math.min(42, actor.x * 1.45))}%`;
      dot.style.top = `${50 + Math.max(-42, Math.min(42, actor.z * 1.25))}%`;
      radar.append(dot);
    }
  }

  objectivePrompt(text) {
    const prompt = $('#objective-prompt');
    if (!text) { prompt.classList.add('hidden'); return; }
    $('#objective-prompt-text').textContent = text;
    prompt.classList.remove('hidden');
  }

  toast(message) {
    const el = $('#toast'); el.textContent = message; el.classList.remove('hidden');
    window.clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), 1700);
  }

  centerMessage(title, subtitle = '') {
    const el = $('#center-toast');
    el.innerHTML = `<strong></strong><small></small>`;
    el.querySelector('strong').textContent = title;
    el.querySelector('small').textContent = subtitle;
    el.classList.remove('hidden');
    window.clearTimeout(this.centerTimer); this.centerTimer = window.setTimeout(() => el.classList.add('hidden'), 2300);
  }

  killFeed(killer, victim, weaponId) {
    const feed = $('#kill-feed'); const item = document.createElement('div'); item.className = 'kill-item';
    const killerEl = document.createElement('span'); killerEl.className = 'killer'; killerEl.textContent = killer;
    const weaponEl = document.createElement('span'); weaponEl.className = 'weapon'; weaponEl.textContent = `  ${WEAPONS[weaponId]?.name || 'M-9'}  ›  `;
    const victimEl = document.createElement('span'); victimEl.textContent = victim;
    item.append(killerEl, weaponEl, victimEl); feed.prepend(item);
    while (feed.children.length > 4) feed.lastElementChild.remove();
    window.setTimeout(() => item.remove(), 4600);
  }

  hitMarker() {
    const crosshair = $('.crosshair'); crosshair.classList.add('hit-confirm'); window.setTimeout(() => crosshair.classList.remove('hit-confirm'), 95);
  }

  damageDirection() {
    let overlay = $('.damage-flash');
    if (!overlay) { overlay = document.createElement('div'); overlay.className = 'damage-flash'; document.body.append(overlay); }
    overlay.classList.remove('on'); void overlay.offsetWidth; overlay.classList.add('on'); window.setTimeout(() => overlay.classList.remove('on'), 220);
  }

  flashScreen() {
    let overlay = $('.flash-overlay');
    if (!overlay) { overlay = document.createElement('div'); overlay.className = 'flash-overlay'; document.body.append(overlay); }
    overlay.classList.add('on'); window.setTimeout(() => overlay.classList.remove('on'), 460);
  }

  openScoreboard(data) {
    const rows = data.actors.map((actor) => `<tr class="team-${actor.team}"><td class="${actor.you ? 'you' : ''}">${actor.you ? 'YOU' : this.escape(actor.name)}</td><td>${actor.kills}</td><td>${actor.deaths}</td><td>${actor.alive ? 'В ИГРЕ' : 'УСТРАНЁН'}</td><td>${actor.ping}</td></tr>`).join('');
    $('#scoreboard-content').innerHTML = `<div class="score-summary"><span>РАУНД ${data.round}</span><strong><b>${data.scoreCt}</b> : <b>${data.scoreT}</b></strong></div><table class="score-table"><thead><tr><th>ОПЕРАТИВНИК</th><th>УСТР.</th><th>ПОТЕРИ</th><th>СТАТУС</th><th>PING</th></tr></thead><tbody>${rows}</tbody></table>`;
    this.showModal('scoreboard');
  }

  escape(value) { const span = document.createElement('span'); span.textContent = value; return span.innerHTML; }

  roundEnd({ winner, reason, scoreCt, scoreT, localWon }) {
    this.updateHUD(this.game.getHUDState());
    this.centerMessage(winner === 'ct' ? 'РАУНД ЗА ЗАЩИТОЙ' : 'РАУНД ЗА АТАКОЙ', `${reason} · ${scoreCt} : ${scoreT}`);
    if (localWon) this.toast('НАГРАДА ЗА ПОБЕДУ · $3 250');
  }

  roundStart() { this.centerMessage('НОВЫЙ РАУНД', 'ЗАКУПКА ДОСТУПНА · B'); }

  pointerHint(show) {
    let hint = $('.pointer-hint');
    if (show && !hint) {
      hint = document.createElement('div'); hint.className = 'pointer-hint'; hint.textContent = 'НАЖМИТЕ, ЧТОБЫ ВЕРНУТЬ УПРАВЛЕНИЕ'; document.body.append(hint);
    }
    if (hint) hint.classList.toggle('hidden', !show);
  }
}

function formatClock(seconds) {
  const safe = Math.max(0, Math.ceil(seconds || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}


