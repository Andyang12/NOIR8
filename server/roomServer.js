import { createHash } from 'node:crypto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PAYLOAD = 96 * 1024;
const MAX_SPECTATORS = 8;
const ROOM_TTL = 1000 * 60 * 90;
const HEARTBEAT_INTERVAL = 25_000;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP_CONTINUATION = 0x0;
const OP_TEXT = 0x1;
const OP_BINARY = 0x2;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

function makeCode() {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function cleanCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

function frameHeader(opcode, length) {
  if (length < 126) {
    return Buffer.from([0x80 | opcode, length]);
  }
  if (length < 65536) {
    const header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
    return header;
  }
  const header = Buffer.alloc(10);
  header[0] = 0x80 | opcode;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(length), 2);
  return header;
}

class RoomSocket {
  constructor(socket, head, hub) {
    this.socket = socket;
    this.hub = hub;
    this.buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
    this.closed = false;
    this.alive = true;
    this.roomCode = null;
    this.role = null;
    this.fragmentOpcode = null;
    this.fragments = [];
    this.fragmentLength = 0;
    socket.setNoDelay?.(true);
    socket.on('data', (chunk) => this.#onData(chunk));
    socket.on('error', () => this.#onClose());
    socket.on('close', () => this.#onClose());
    socket.on('end', () => this.#onClose());
    if (this.buffer.length) this.#processBuffer();
  }

  sendJSON(payload) {
    try {
      const body = Buffer.from(JSON.stringify(payload), 'utf8');
      if (body.length > MAX_PAYLOAD) return;
      this.sendFrame(OP_TEXT, body);
    } catch {
      // Broken peers are cleaned up by the heartbeat.
    }
  }

  sendFrame(opcode, payload = Buffer.alloc(0)) {
    if (this.closed || !this.socket.writable) return;
    try {
      this.socket.write(Buffer.concat([frameHeader(opcode, payload.length), payload]));
    } catch {
      this.#onClose();
    }
  }

  ping() {
    this.sendFrame(OP_PING);
  }

  close() {
    if (this.closed) return;
    this.sendFrame(OP_CLOSE, Buffer.from([0x03, 0xe8]));
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 200).unref?.();
    this.#onClose();
  }

  terminate() {
    this.socket.destroy();
    this.#onClose();
  }

  #onData(chunk) {
    this.alive = true;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    this.#processBuffer();
  }

  #processBuffer() {
    while (this.buffer.length >= 2) {
      const first = this.buffer[0];
      const second = this.buffer[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let length = second & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (this.buffer.length < 4) return;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) return;
        const big = this.buffer.readBigUInt64BE(2);
        if (big > BigInt(MAX_PAYLOAD)) {
          this.close();
          return;
        }
        length = Number(big);
        offset = 10;
      }

      if (length > MAX_PAYLOAD) {
        this.close();
        return;
      }
      if (!masked) {
        this.close();
        return;
      }
      if (this.buffer.length < offset + 4 + length) return;

      const mask = this.buffer.subarray(offset, offset + 4);
      const payload = Buffer.from(this.buffer.subarray(offset + 4, offset + 4 + length));
      for (let i = 0; i < payload.length; i += 1) payload[i] ^= mask[i & 3];
      this.buffer = this.buffer.subarray(offset + 4 + length);

      if (opcode === OP_CLOSE) {
        this.sendFrame(OP_CLOSE, payload.subarray(0, 2));
        this.socket.end();
        this.#onClose();
        return;
      }
      if (opcode === OP_PING) {
        this.sendFrame(OP_PONG, payload);
        continue;
      }
      if (opcode === OP_PONG) {
        this.alive = true;
        continue;
      }
      if (opcode === OP_BINARY) {
        this.close();
        return;
      }
      if (opcode === OP_CONTINUATION) {
        if (this.fragmentOpcode === null) {
          this.close();
          return;
        }
        this.fragmentLength += payload.length;
        if (this.fragmentLength > MAX_PAYLOAD) {
          this.close();
          return;
        }
        this.fragments.push(payload);
        if (fin) {
          const complete = Buffer.concat(this.fragments, this.fragmentLength);
          const fragmentOpcode = this.fragmentOpcode;
          this.fragments = [];
          this.fragmentLength = 0;
          this.fragmentOpcode = null;
          if (fragmentOpcode === OP_TEXT) {
            this.hub.handleMessage(this, complete.toString('utf8'));
          }
        }
        continue;
      }
      if (opcode === OP_TEXT) {
        if (this.fragmentOpcode !== null) {
          this.close();
          return;
        }
        if (!fin) {
          this.fragmentOpcode = OP_TEXT;
          this.fragments = [payload];
          this.fragmentLength = payload.length;
          continue;
        }
        this.hub.handleMessage(this, payload.toString('utf8'));
        continue;
      }
      this.close();
    }
  }

  #onClose() {
    if (this.closed) return;
    this.closed = true;
    this.hub.handleClose(this);
  }
}

export function createRoomServer({ httpServer, path = '/ws', logger = console } = {}) {
  const clients = new Set();
  const rooms = new Map();

  function send(client, payload) {
    client?.sendJSON(payload);
  }

  function generateRoomCode() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = makeCode();
      if (!rooms.has(code)) return code;
    }
    return makeCode();
  }

  function peerSocket(room, role) {
    if (!room) return null;
    return role === 'host' ? room.host : room.guest;
  }

  function roomSpectatorCount(room) {
    return room?.spectators?.size ?? 0;
  }

  function notifySpectatorCount(room) {
    const count = roomSpectatorCount(room);
    const payload = { type: 'spectator-count', count };
    send(room.host, payload);
    send(room.guest, payload);
    for (const spectator of room.spectators) send(spectator, payload);
  }

  function detachClient(client, reason = '对方已离开房间') {
    if (!client?.roomCode) return;
    const room = rooms.get(client.roomCode);
    const previousRole = client.role;
    client.roomCode = null;
    client.role = null;
    if (!room) return;

    if (previousRole === 'spectator') {
      room.spectators.delete(client);
      notifySpectatorCount(room);
      room.updatedAt = Date.now();
      return;
    }

    if (previousRole === 'host') {
      if (room.guest) {
        send(room.guest, { type: 'closed', message: '房主已离开房间' });
        room.guest.roomCode = null;
        room.guest.role = null;
      }
      for (const spectator of room.spectators) {
        send(spectator, { type: 'closed', message: '房主已离开，观战结束' });
        spectator.roomCode = null;
        spectator.role = null;
      }
      room.spectators.clear();
      rooms.delete(room.code);
      return;
    }

    room.guest = null;
    send(room.host, { type: 'peer-left', message: reason });
    for (const spectator of room.spectators) {
      send(spectator, { type: 'peer-left', message: '挑战者已离开，等待下一局' });
    }
    room.updatedAt = Date.now();
  }

  function roomInfo(room, role) {
    return {
      type: 'room',
      roomCode: room.code,
      role,
      playerIndex: role === 'host' ? 0 : role === 'guest' ? 1 : 2,
      peerPresent: role === 'host' ? Boolean(room.guest) : Boolean(room.host),
      spectatorCount: roomSpectatorCount(room),
    };
  }

  function handleMessage(client, raw) {
    if (!raw || raw.length > MAX_PAYLOAD) {
      send(client, { type: 'error', message: '消息过大或为空' });
      return;
    }

    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      send(client, { type: 'error', message: '无法解析消息' });
      return;
    }

    if (client.roomCode) {
      const activeRoom = rooms.get(client.roomCode);
      if (activeRoom) activeRoom.updatedAt = Date.now();
    }

    if (message.type === 'ping') {
      send(client, { type: 'pong' });
      return;
    }

    if (message.type === 'create') {
      if (client.roomCode) {
        send(client, { type: 'error', message: '你已经在房间中' });
        return;
      }
      const code = generateRoomCode();
      const room = {
        code,
        host: client,
        guest: null,
        spectators: new Set(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      rooms.set(code, room);
      client.roomCode = code;
      client.role = 'host';
      send(client, roomInfo(room, 'host'));
      logger.info?.(`[rooms] created ${code}`);
      return;
    }

    if (message.type === 'join') {
      if (client.roomCode) {
        send(client, { type: 'error', message: '你已经在房间中' });
        return;
      }
      const code = cleanCode(message.roomCode);
      const room = rooms.get(code);
      if (!room) {
        send(client, { type: 'error', message: '房间不存在或已关闭' });
        return;
      }

      if (message.spectate) {
        if (room.spectators.size >= MAX_SPECTATORS) {
          send(client, { type: 'error', message: '观战席位已满' });
          return;
        }
        room.spectators.add(client);
        room.updatedAt = Date.now();
        client.roomCode = code;
        client.role = 'spectator';
        send(client, roomInfo(room, 'spectator'));
        const joined = { type: 'spectator-joined', count: roomSpectatorCount(room) };
        send(room.host, joined);
        send(room.guest, joined);
        logger.info?.(`[rooms] ${code} spectator joined (${room.spectators.size})`);
        return;
      }

      if (room.guest) {
        send(client, { type: 'error', message: '房间已满' });
        return;
      }
      room.guest = client;
      room.updatedAt = Date.now();
      client.roomCode = code;
      client.role = 'guest';
      send(client, roomInfo(room, 'guest'));
      send(room.host, { type: 'peer-joined', playerIndex: 1 });
      send(client, { type: 'peer-joined', playerIndex: 0 });
      logger.info?.(`[rooms] ${code} joined`);
      return;
    }

    if (message.type === 'relay') {
      if (!client.roomCode) {
        send(client, { type: 'error', message: '尚未加入房间' });
        return;
      }
      const room = rooms.get(client.roomCode);
      if (!room) {
        send(client, { type: 'closed', message: '房间已关闭' });
        return;
      }
      if (client.role === 'spectator') {
        send(client, { type: 'error', message: '观战者不能操作球局' });
        return;
      }
      if (client.role === 'host') {
        const payload = { type: 'relay', payload: message.payload, from: client.role };
        send(room.guest, payload);
        for (const spectator of room.spectators) send(spectator, payload);
        return;
      }
      const target = peerSocket(room, 'host');
      if (!target) {
        send(client, { type: 'peer-left', message: '房主不在房间中' });
        return;
      }
      send(target, { type: 'relay', payload: message.payload, from: client.role });
      return;
    }

    if (message.type === 'leave') {
      detachClient(client);
      send(client, { type: 'left' });
      return;
    }

    send(client, { type: 'error', message: '未知消息类型' });
  }

  function handleClose(client) {
    if (!clients.has(client)) return;
    detachClient(client);
    clients.delete(client);
  }

  const upgradeHandler = (request, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    } catch {
      return;
    }
    if (pathname !== path) return;

    const key = request.headers['sec-websocket-key'];
    if (!key || String(request.headers.upgrade).toLowerCase() !== 'websocket') {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const client = new RoomSocket(socket, head, { handleMessage, handleClose });
    clients.add(client);
    send(client, { type: 'welcome' });
  };

  httpServer.on('upgrade', upgradeHandler);

  const sweepTimer = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.terminate();
        continue;
      }
      client.alive = false;
      client.ping();
    }

    const now = Date.now();
    for (const [code, room] of rooms) {
      if (now - room.updatedAt > ROOM_TTL && !room.guest) rooms.delete(code);
    }
  }, HEARTBEAT_INTERVAL);
  sweepTimer.unref?.();

  return {
    rooms,
    clients,
    close() {
      clearInterval(sweepTimer);
      httpServer.off('upgrade', upgradeHandler);
      for (const client of [...clients]) client.close();
      rooms.clear();
    },
  };
}
