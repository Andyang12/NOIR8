export class OnlineClient {
  constructor(handlers = {}, options = {}) {
    this.handlers = handlers;
    this.serverUrl = options.serverUrl || null;
    this.socket = null;
    this.connected = false;
    this.shouldClose = false;
    this.heartbeat = null;
    this.pending = null;
  }

  async connect() {
    if (this.connected && this.socket?.readyState === WebSocket.OPEN) return true;
    const url = this.serverUrl || this.#resolveServerUrl();

    await new Promise((resolve, reject) => {
      let settled = false;
      const socket = new WebSocket(url);
      this.shouldClose = false;
      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          socket.close();
        } catch {
          // Ignore.
        }
        reject(new Error('连接联机服务超时'));
      }, 8000);

      socket.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        this.socket = socket;
        this.connected = true;
        this.#startHeartbeat();
        this.handlers.onConnected?.();
        resolve(true);
      });

      socket.addEventListener('message', (event) => {
        this.#handleMessage(event.data);
      });

      socket.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error('无法连接联机服务'));
        }
      });

      socket.addEventListener('close', () => {
        window.clearTimeout(timeout);
        this.connected = false;
        this.#stopHeartbeat();
        if (!settled) {
          settled = true;
          reject(new Error('联机服务关闭了连接'));
        } else if (!this.shouldClose) {
          this.handlers.onDisconnect?.();
        }
        this.socket = null;
      });
    });

    return true;
  }

  #resolveServerUrl() {
    // A manually saved address (joining another phone/PC) wins over the
    // APK's built-in LAN server. Without one, use the native local server.
    let configured = null;
    try {
      configured = window.localStorage.getItem('noir8-server');
    } catch {
      configured = null;
    }
    if (!configured) {
      try {
        configured = window.NoirNative?.getWsUrl?.() || null;
      } catch {
        configured = null;
      }
    }
    if (!configured) configured = window.__NOIR8_WS_URL__;

    if (configured) {
      let value = String(configured).trim();
      if (!/^wss?:\/\//i.test(value)) {
        if (/^https?:\/\//i.test(value)) value = value.replace(/^http/i, 'ws');
        else value = `ws://${value}`;
      }
      let parsed;
      try {
        parsed = new URL(value);
      } catch {
        throw new Error('联机服务器地址格式不正确');
      }
      if (!['ws:', 'wss:'].includes(parsed.protocol)) {
        throw new Error('联机服务器需要是 ws:// 或 wss:// 地址');
      }
      if (!parsed.pathname || parsed.pathname === '/') parsed.pathname = '/ws';
      return parsed.toString();
    }

    if (window.location.protocol === 'file:') {
      throw new Error('安装包模式下请在「联机房间 → 服务器地址」填写房主服务器');
    }
    if (!window.location.host) {
      throw new Error('无法确定联机服务器地址');
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  #startHeartbeat() {
    this.#stopHeartbeat();
    this.heartbeat = window.setInterval(() => {
      this.send({ type: 'ping' });
    }, 20000);
  }

  #stopHeartbeat() {
    if (this.heartbeat) {
      window.clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  #handleMessage(raw) {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    switch (message.type) {
      case 'room':
        this.handlers.onRoom?.(message);
        break;
      case 'peer-joined':
        this.handlers.onPeerJoined?.(message);
        break;
      case 'peer-left':
        this.handlers.onPeerLeft?.(message);
        break;
      case 'spectator-joined':
        this.handlers.onSpectatorJoined?.(message);
        break;
      case 'spectator-left':
        this.handlers.onSpectatorLeft?.(message);
        break;
      case 'spectator-count':
        this.handlers.onSpectatorCount?.(message);
        break;
      case 'relay':
        this.handlers.onRelay?.(message.payload, message.from);
        break;
      case 'error':
        this.handlers.onError?.(message.message);
        break;
      case 'closed':
        this.handlers.onClosed?.(message.message);
        break;
      case 'left':
        this.shouldClose = true;
        this.socket?.close();
        break;
      default:
        break;
    }
  }

  send(payload) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  createRoom() {
    return this.send({ type: 'create' });
  }

  joinRoom(roomCode, { spectate = false } = {}) {
    return this.send({ type: 'join', roomCode, spectate });
  }

  relay(payload) {
    return this.send({ type: 'relay', payload });
  }

  leave() {
    this.shouldClose = true;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.send({ type: 'leave' });
    }
    this.#stopHeartbeat();
    this.socket?.close();
    this.socket = null;
    this.connected = false;
  }

  close() {
    this.leave();
  }
}
