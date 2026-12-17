import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024;
const clients = new Set();
const rooms = new Map();
const weapons = {
  sidearm: { damage: 28, range: 48, rpm: 360 }, car4: { damage: 31, range: 100, rpm: 650 }, vektor: { damage: 34, range: 96, rpm: 600 },
  smg: { damage: 22, range: 58, rpm: 800 }, scout: { damage: 80, range: 180, rpm: 48 }, shotgun: { damage: 13, range: 23, rpm: 72, pellets: 7 },
};
const blockers = [
  [-31, -15, 12, 17, 10], [-31, 14, 14, 16, 8], [7, -25, 18, 9, 6.5], [-3, 26, 15, 8, 5.8], [23, 21, 8, 10, 5.3],
  [-18, 0, 6.5, 2.8, 2.9], [4, -7, 6.5, 2.8, 2.9], [14, 9, 2.8, 6.5, 2.9], [-8, 14, 6.5, 2.8, 2.9], [18, -12, 6.5, 2.8, 2.9],
  [-12, -8, 1.8, 1.7, 1.2], [-9, -8, 1.8, 1.7, 1.4], [-6, 8, 1.5, 1.45, 1.1], [-2, 9, 2, 1.8, 1.5], [10, -4, 1.8, 1.65, 1.4],
  [8, 14, 1.5, 1.45, 1.1], [17, 2, 1.4, 1.35, 1], [0, -19, 1.7, 1.6, 1.3], [-22, 8, 1.5, 1.4, 1.1], [20, 18, 1.3, 1.3, 1],
];

function sendFrame(socket, data, opcode = 0x1) {
  if (socket.destroyed) return;
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let header;
  if (payload.length < 126) { header = Buffer.from([0x80 | opcode, payload.length]); }
  else if (payload.length <= 0xffff) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(payload.length, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
  socket.write(Buffer.concat([header, payload]));
}

function sendJson(client, payload) { sendFrame(client.socket, JSON.stringify(payload)); }

function roomPlayers(room) {
  return Array.from(rooms.get(room) || []).map((client) => ({ id: client.id, name: client.name, team: client.team, state: client.state }));
}

function broadcast(room, payload, except = null) {
  for (const client of rooms.get(room) || []) if (client !== except && client.joined) sendJson(client, payload);
}

function cleanName(value) { return String(value || 'OPERATIVE').replace(/[^a-zA-Z0-9 _.-]/g, '').trim().slice(0, 18) || 'OPERATIVE'; }
function cleanRoom(value) { return String(value || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12); }
function number(value, min, max, fallback = 0) { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; }

function sendRoomPlayers(room) {
  broadcast(room, { type: 'players', players: roomPlayers(room) });
}

function leave(client) {
  if (!client.joined || !client.room) return;
  const room = client.room;
  rooms.get(room)?.delete(client);
  if (rooms.get(room)?.size === 0) rooms.delete(room);
  client.joined = false; client.room = null;
  sendRoomPlayers(room);
}

function pointBlocked(point) {
  return blockers.some(([x, z, w, d, h]) => point.x > x - w / 2 && point.x < x + w / 2 && point.z > z - d / 2 && point.z < z + d / 2 && point.y > .1 && point.y < h);
}

function raySphere(origin, direction, center, radius, maxDistance) {
  const ox = origin.x - center.x, oy = origin.y - center.y, oz = origin.z - center.z;
  const b = ox * direction.x + oy * direction.y + oz * direction.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return null;
  const near = -b - Math.sqrt(discriminant);
  const far = -b + Math.sqrt(discriminant);
  const hit = near >= 0 ? near : far >= 0 ? far : null;
  return hit != null && hit <= maxDistance ? hit : null;
}

function rayBlocked(origin, target) {
  const dx = target.x - origin.x, dy = target.y - origin.y, dz = target.z - origin.z;
  const length = Math.hypot(dx, dy, dz);
  const steps = Math.ceil(length / .4);
  for (let i = 1; i < steps - 1; i++) {
    const t = i / steps;
    if (pointBlocked({ x: origin.x + dx * t, y: origin.y + dy * t, z: origin.z + dz * t })) return true;
  }
  return false;
}

function handleJoin(client, message) {
  const room = cleanRoom(message.room);
  if (!room) { sendJson(client, { type: 'error', message: 'Введите код комнаты.' }); return; }
  const occupants = Array.from(rooms.get(room) || []);
  if (occupants.length >= 10) { sendJson(client, { type: 'error', message: 'Комната уже заполнена (10/10).' }); return; }
  const requested = message.team === 't' ? 't' : 'ct';
  const countCt = occupants.filter((item) => item.team === 'ct').length;
  const countT = occupants.filter((item) => item.team === 't').length;
  const team = requested === 'ct' && countCt < 5 ? 'ct' : requested === 't' && countT < 5 ? 't' : countCt < 5 ? 'ct' : 't';
  const seat = occupants.filter((item) => item.team === team).length;
  const spawnZ = [-5, -2, 2, 5, 0][seat] ?? 0;
  client.room = room; client.name = cleanName(message.name); client.team = team; client.joined = true;
  client.state = { x: team === 'ct' ? -24 : 24, y: 0, z: spawnZ, yaw: team === 'ct' ? -Math.PI / 2 : Math.PI / 2, pitch: 0, alive: true, health: 100, armor: 0, weaponId: 'sidearm' };
  if (!rooms.has(room)) rooms.set(room, new Set());
  rooms.get(room).add(client);
  sendJson(client, { type: 'welcome', id: client.id, team, room, count: rooms.get(room).size, players: roomPlayers(room) });
  sendRoomPlayers(room);
}

function handleShot(client, message) {
  if (!client.joined || !client.state?.alive) return;
  const now = Date.now();
  const weapon = weapons[message.weaponId] || weapons.sidearm;
  const cooldown = 60000 / weapon.rpm;
  if (now - client.lastShotAt < cooldown * .85) return;
  client.lastShotAt = now;
  const origin = { x: number(message.origin?.x, -40, 40), y: number(message.origin?.y, 0, 4), z: number(message.origin?.z, -40, 40) };
  const direction = { x: number(message.direction?.x, -1, 1), y: number(message.direction?.y, -1, 1), z: number(message.direction?.z, -1, 1) };
  const mag = Math.hypot(direction.x, direction.y, direction.z) || 1;
  direction.x /= mag; direction.y /= mag; direction.z /= mag;
  const expected = { x: client.state.x, y: client.state.y + 1.48, z: client.state.z };
  if (Math.hypot(origin.x - expected.x, origin.y - expected.y, origin.z - expected.z) > 2.5) return;
  broadcast(client.room, { type: 'shot', id: client.id, team: client.team, origin, direction, weaponId: message.weaponId }, client);

  let nearest = null;
  for (const target of rooms.get(client.room) || []) {
    if (target === client || !target.state?.alive || target.team === client.team) continue;
    const center = { x: target.state.x, y: target.state.y + 1.28, z: target.state.z };
    const distance = raySphere(origin, direction, center, .58, weapon.range);
    if (distance == null || (nearest && distance >= nearest.distance)) continue;
    const point = { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance, z: origin.z + direction.z * distance };
    if (!rayBlocked(origin, point)) nearest = { target, distance, point };
  }
  if (!nearest) return;
  const target = nearest.target;
  let damage = weapon.damage;
  if (weapon.pellets) damage *= Math.min(1, weapon.pellets * .22);
  const absorb = Math.min(target.state.armor || 0, damage * .62);
  target.state.armor = Math.max(0, (target.state.armor || 0) - absorb);
  target.state.health = Math.max(0, target.state.health - (damage - absorb * .65));
  if (target.state.health <= 0) target.state.alive = false;
  sendJson(target, { type: 'damage', targetId: target.id, attackerId: client.id, attackerName: client.name, health: target.state.health, armor: target.state.armor, damage: Math.round(damage) });
  if (target.state.health <= 0) broadcast(client.room, { type: 'kill', attackerId: client.id, attackerName: client.name, targetId: target.id, targetName: target.name, weaponId: message.weaponId });
}

function handleMessage(client, data) {
  let message;
  try { message = JSON.parse(data.toString('utf8')); } catch { sendJson(client, { type: 'error', message: 'Некорректное сообщение.' }); return; }
  if (!message || typeof message !== 'object') return;
  if (message.type === 'join' && !client.joined) return handleJoin(client, message);
  if (!client.joined) return;
  if (message.type === 'state') {
    const state = message.state || {};
    client.state = {
      x: number(state.x, -27, 28, client.state.x), y: number(state.y, 0, 8, client.state.y), z: number(state.z, -29, 29, client.state.z),
      yaw: number(state.yaw, -100, 100, client.state.yaw), pitch: number(state.pitch, -1.6, 1.6, client.state.pitch),
      alive: state.alive !== false, health: number(state.health, 0, 100, client.state.health), armor: number(state.armor, 0, 100, client.state.armor),
      weaponId: weapons[state.weaponId] ? state.weaponId : 'sidearm',
    };
  } else if (message.type === 'shoot') handleShot(client, message);
  else if (message.type === 'leave') leave(client);
}

function attachWebSocket(socket, request) {
  const key = request.headers['sec-websocket-key'];
  if (!key || request.headers.upgrade?.toLowerCase() !== 'websocket') { socket.destroy(); return; }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const client = { id: randomUUID().slice(0, 8), socket, room: null, name: 'OPERATIVE', team: null, state: null, buffer: Buffer.alloc(0), joined: false, lastShotAt: 0 };
  clients.add(client);
  socket.on('data', (chunk) => {
    client.buffer = Buffer.concat([client.buffer, chunk]);
    if (client.buffer.length > MAX_MESSAGE + 14) { socket.destroy(); return; }
    try {
      while (client.buffer.length >= 2) {
        const byte1 = client.buffer[0], byte2 = client.buffer[1];
        const opcode = byte1 & 0x0f; const masked = (byte2 & 0x80) !== 0; let length = byte2 & 0x7f; let offset = 2;
        if (length === 126) { if (client.buffer.length < 4) return; length = client.buffer.readUInt16BE(2); offset = 4; }
        else if (length === 127) { if (client.buffer.length < 10) return; const long = client.buffer.readBigUInt64BE(2); if (long > BigInt(MAX_MESSAGE)) { socket.destroy(); return; } length = Number(long); offset = 10; }
        const maskOffset = offset;
        if (masked) offset += 4;
        if (length > MAX_MESSAGE || client.buffer.length < offset + length) return;
        const payload = Buffer.from(client.buffer.subarray(offset, offset + length));
        if (masked) { const mask = client.buffer.subarray(maskOffset, maskOffset + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]; }
        client.buffer = client.buffer.subarray(offset + length);
        if (opcode === 0x8) { sendFrame(socket, Buffer.alloc(0), 0x8); socket.end(); return; }
        if (opcode === 0x9) { sendFrame(socket, payload, 0xA); continue; }
        if (opcode === 0x1) handleMessage(client, payload);
      }
    } catch { socket.destroy(); }
  });
  socket.on('close', () => { leave(client); clients.delete(client); });
  socket.on('error', () => { leave(client); clients.delete(client); });
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

const server = http.createServer(async (request, response) => {
  if (request.url === '/healthz') { response.writeHead(200, { 'content-type': 'application/json' }); response.end('{"status":"ok"}'); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); } catch { response.writeHead(400); response.end('Bad request'); return; }
  if (pathname === '/') pathname = '/index.html';
  const normalized = normalize(pathname).replace(/^([/\\]|\.\.(?:[/\\]|$))+/g, '');
  const filePath = join(ROOT, normalized);
  if (!filePath.startsWith(ROOT + sep) && filePath !== ROOT) { response.writeHead(403); response.end('Forbidden'); return; }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(filePath);
    response.writeHead(200, { 'content-type': mime[extname(filePath).toLowerCase()] || 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-cache' });
    response.end(body);
  } catch { response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); response.end('Not found'); }
});

server.on('upgrade', (request, socket) => {
  if (new URL(request.url, 'http://localhost').pathname !== '/ws') { socket.destroy(); return; }
  attachWebSocket(socket, request);
});

const broadcastTimer = setInterval(() => {
  for (const [room] of rooms) broadcast(room, { type: 'players', players: roomPlayers(room) });
}, 50);
server.on('close', () => clearInterval(broadcastTimer));

server.listen(PORT, HOST, () => {
  console.log(`BREAKWATER server: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`WebSocket endpoint: ws://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/ws`);
  if (HOST === '0.0.0.0') {
    const addresses = Object.values(os.networkInterfaces()).flat().filter((item) => item && item.family === 'IPv4' && !item.internal).map((item) => item.address);
    for (const address of addresses) console.log(`LAN: http://${address}:${PORT}`);
  }
});


