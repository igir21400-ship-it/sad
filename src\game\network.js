export class NetworkClient {
  constructor(onMessage = () => {}, onStatus = () => {}) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.socket = null;
    this.id = null;
    this.room = null;
    this.name = 'OPERATOR';
    this.team = 'ct';
    this.connected = false;
    this.pending = null;
  }

  connect({ url, room, name = 'OPERATOR', team = 'ct' }) {
    this.close(false);
    this.room = room.trim().toUpperCase();
    this.name = name;
    this.team = team;
    this.onStatus({ state: 'connecting', message: `Подключение к ${this.room}…` });
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true; reject(new Error('Сервер не ответил за 7 секунд.'));
        this.close(false);
      }, 7000);
      this.pending = { resolve, reject };
      try { this.socket = new WebSocket(url); }
      catch (error) { window.clearTimeout(timer); settled = true; reject(error); return; }
      this.socket.addEventListener('open', () => this.#send({ type: 'join', room: this.room, name, team }));
      this.socket.addEventListener('message', (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === 'welcome') {
          this.connected = true; this.id = message.id; settled = true; window.clearTimeout(timer);
          this.onStatus({ state: 'connected', message: `Подключено · ${this.room} · ${message.count}/10` });
          this.pending?.resolve(message); this.pending = null;
        } else if (message.type === 'error') {
          this.onStatus({ state: 'error', message: message.message });
          if (!settled) { settled = true; window.clearTimeout(timer); reject(new Error(message.message)); this.pending = null; }
        } else if (message.type === 'players') {
          this.onStatus({ state: 'connected', message: `Подключено · ${this.room} · ${message.players.length}/10` });
        }
        this.onMessage(message);
      });
      this.socket.addEventListener('close', () => {
        const wasConnected = this.connected;
        this.connected = false; this.id = null;
        if (wasConnected) this.onStatus({ state: 'disconnected', message: 'Соединение с комнатой закрыто.' });
      });
      this.socket.addEventListener('error', () => {
        this.onStatus({ state: 'error', message: 'Не удалось подключиться. Проверьте адрес сервера.' });
        if (!settled) { settled = true; window.clearTimeout(timer); reject(new Error('WebSocket connection failed')); this.pending = null; }
      });
    });
  }

  sendState(state) { this.#send({ type: 'state', state }); }
  sendShot(shot) { this.#send({ type: 'shoot', ...shot }); }
  sendLeave() { this.#send({ type: 'leave' }); }

  close(notify = true) {
    if (this.socket) {
      if (this.socket.readyState === WebSocket.OPEN) this.sendLeave();
      this.socket.close(); this.socket = null;
    }
    this.connected = false; this.id = null;
    if (notify) this.onStatus({ state: 'disconnected', message: 'Сервер не подключён.' });
  }

  #send(data) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(data));
  }
}


