import { OnlineClient } from './OnlineClient.js';

export class OnlineController {
  constructor(game, ui) {
    this.game = game;
    this.ui = ui;
    this.client = null;
    this.clientServerUrl = null;
    this.role = null;
    this.roomCode = null;
    this.peerPresent = false;
    this.started = false;
    this.spectatorCount = 0;
    this.connecting = null;
    this.syncTimer = null;
    this.lastSyncAt = 0;
    this.lastSyncKey = '';
    this.originalOnHome = ui.handlers.onHome;
    this.originalOnRematch = ui.handlers.onRematch;

    game.setOnlineController(this);

    ui.handlers.onOpenOnline = () => this.open();
    ui.handlers.onCreateRoom = () => this.createRoom();
    ui.handlers.onJoinRoom = (code) => this.joinRoom(code);
    ui.handlers.onSpectateRoom = (code) => this.spectateRoom(code);
    ui.handlers.onStartOnline = () => this.startMatch();
    ui.handlers.onLeaveOnline = () => this.leaveFromLobby();
    ui.handlers.onOnlineClose = () => this.closeLobby();
    ui.handlers.onServerConfigChange = () => this.handleServerConfigChange();
    ui.handlers.onHome = () => this.handleHome();
    ui.handlers.onRematch = () => this.handleRematch();
  }

  async open() {
    const wasOpen = this.ui.isOnlineModalOpen();
    if (this.roomCode) {
      this.ui.openOnlineModal();
      this.ui.showOnlineRoom({
        code: this.roomCode,
        role: this.role,
        peerPresent: this.peerPresent,
        spectatorCount: this.spectatorCount,
      });
      return;
    }

    this.ui.resetOnlineUI();
    this.ui.openOnlineModal();
    const connected = await this.ensureConnected();
    if (connected && !wasOpen) {
      this.ui.setOnlineStatus('联机服务已连接 · 创建或加入房间', 'connected');
    }
  }

  async ensureConnected(serverUrl = null) {
    if (this.connecting) {
      const connected = await this.connecting;
      if (!serverUrl || this.clientServerUrl === serverUrl) return connected;
      this.cleanupClient();
    }

    if (this.client?.connected) {
      if (!serverUrl || this.clientServerUrl === serverUrl) return true;
      this.cleanupClient();
      this.role = null;
      this.roomCode = null;
      this.peerPresent = false;
      this.started = false;
      this.spectatorCount = 0;
      this.ui.resetOnlineUI();
    }

    this.connecting = (async () => {
      this.ui.setOnlineStatus('正在连接联机服务…', '');
      const client = new OnlineClient({
        onConnected: () => {
          this.ui.setOnlineStatus('联机服务已连接 · 创建或加入房间', 'connected');
        },
        onRoom: (message) => this.handleRoom(message),
        onPeerJoined: () => this.handlePeerJoined(),
        onPeerLeft: (message) => this.handlePeerLeft(message),
        onSpectatorJoined: (message) => this.handleSpectatorCount(message?.count),
        onSpectatorLeft: (message) => this.handleSpectatorCount(message?.count),
        onSpectatorCount: (message) => this.handleSpectatorCount(message?.count),
        onRelay: (payload) => this.handleRelay(payload),
        onError: (message) => this.ui.setOnlineStatus(message, 'error'),
        onClosed: (message) => this.handleClosed(message),
        onDisconnect: () => this.handleDisconnect(),
      }, { serverUrl });
      this.client = client;
      this.clientServerUrl = serverUrl || null;
      try {
        await client.connect();
        return true;
      } catch (error) {
        this.client = null;
        this.clientServerUrl = null;
        const message = error?.message || '无法连接联机服务';
        this.ui.setOnlineStatus(message, 'error');
        return false;
      } finally {
        this.connecting = null;
      }
    })();

    return this.connecting;
  }

  discoverLanHost(roomCode) {
    try {
      if (window.localStorage.getItem('noir8-server')) return '';
    } catch {
      // Storage is optional.
    }
    const finder = window.NoirNative?.findRoomHost;
    if (typeof finder !== 'function') return '';
    try {
      const host = String(finder(roomCode) || '').trim();
      return /^wss?:\/\//i.test(host) ? host : '';
    } catch {
      return '';
    }
  }

  async createRoom() {
    if (!(await this.ensureConnected())) return;
    this.ui.setOnlineStatus('正在创建房间…', '');
    if (!this.client?.createRoom()) {
      this.ui.setOnlineStatus('联机服务未连接', 'error');
    }
  }

  async joinRoom(rawCode) {
    const code = String(rawCode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (code.length < 4) {
      this.ui.setOnlineStatus('请输入 4 位房间码', 'error');
      return;
    }
    const lanHost = this.discoverLanHost(code);
    if (lanHost) this.ui.setOnlineStatus('已找到附近房主，正在连接…', '');
    if (!(await this.ensureConnected(lanHost || null))) return;
    this.ui.setOnlineStatus('正在加入房间…', '');
    if (!this.client?.joinRoom(code)) {
      this.ui.setOnlineStatus('联机服务未连接', 'error');
    }
  }

  async spectateRoom(rawCode) {
    const code = String(rawCode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (code.length < 4) {
      this.ui.setOnlineStatus('请输入 4 位房间码后再观战', 'error');
      return;
    }
    const lanHost = this.discoverLanHost(code);
    if (lanHost) this.ui.setOnlineStatus('已找到附近房主，正在连接…', '');
    if (!(await this.ensureConnected(lanHost || null))) return;
    this.ui.setOnlineStatus('正在进入观战席…', '');
    if (!this.client?.joinRoom(code, { spectate: true })) {
      this.ui.setOnlineStatus('联机服务未连接', 'error');
    }
  }

  handleRoom(message) {
    this.role = message.role;
    this.roomCode = message.roomCode;
    this.spectatorCount = Number(message.spectatorCount) || 0;
    this.peerPresent = Boolean(message.peerPresent);
    this.ui.openOnlineModal();
    this.ui.showOnlineRoom({
      code: this.roomCode,
      role: this.role,
      peerPresent: this.peerPresent,
      spectatorCount: this.spectatorCount,
    });
    if (this.role === 'spectator') {
      this.ui.setOnlineStatus('已进入观战席 · 等待对局画面', 'connected');
    }
  }

  handleSpectatorCount(count) {
    this.spectatorCount = Math.max(0, Number(count) || 0);
    this.ui.setSpectatorCount(this.spectatorCount);
    if (this.role === 'host' && this.started) this.tickSync(true);
  }

  handlePeerJoined() {
    if (this.role !== 'host') return;
    this.peerPresent = true;
    this.ui.updateOnlinePeer('host', true);
    this.ui.toast('挑战者已加入房间', 'success', 1800);
  }

  handlePeerLeft(message) {
    if (this.role === 'spectator') {
      this.started = false;
      this.game.leaveOnlineMode();
      this.game.goHome();
      this.ui.openOnlineModal();
      this.ui.showOnlineRoom({
        code: this.roomCode,
        role: 'spectator',
        peerPresent: false,
        spectatorCount: this.spectatorCount,
      });
      this.ui.setOnlineStatus(message?.message || '对局结束 · 等待下一局', '');
      return;
    }
    if (this.started) {
      this.started = false;
      this.stopSync();
      this.game.leaveOnlineMode();
      this.game.goHome();
    }
    this.peerPresent = false;
    this.ui.openOnlineModal();
    this.ui.showOnlineRoom({
      code: this.roomCode,
      role: this.role,
      peerPresent: false,
      spectatorCount: this.spectatorCount,
    });
    this.ui.setOnlineStatus(message?.message || '挑战者已离开房间', 'error');
  }

  handleRelay(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.kind === 'start' && (this.role === 'guest' || this.role === 'spectator')) {
      this.started = true;
      if (this.role === 'guest') {
        this.game.startOnlineGuest(this.roomCode);
        this.ui.setOnlineBadge(this.roomCode, 'guest');
      } else {
        this.game.startOnlineSpectator(this.roomCode);
        this.ui.setOnlineBadge(this.roomCode, 'spectator');
      }
      this.ui.closeOnlineModal();
      return;
    }
    if (this.role === 'spectator' && payload.kind === 'sync' && payload.snapshot) {
      if (!this.started) {
        this.started = true;
        this.game.startOnlineSpectator(this.roomCode);
        this.ui.setOnlineBadge(this.roomCode, 'spectator');
        this.ui.closeOnlineModal();
      }
      this.game.applyOnlineSnapshot(payload.snapshot);
      return;
    }
    if (!this.started) return;
    if (this.role === 'guest' && payload.kind === 'sync' && payload.snapshot) {
      this.game.applyOnlineSnapshot(payload.snapshot);
      return;
    }
    if (this.role !== 'host') return;
    if (payload.kind === 'shot') {
      this.game.applyRemoteShot(payload);
    } else if (payload.kind === 'placeCue') {
      this.game.applyRemoteCuePlacement(payload);
    }
  }

  async startMatch() {
    if (this.role !== 'host' || !this.peerPresent) return;
    if (!this.client?.connected) {
      this.ui.setOnlineStatus('联机连接已断开，请重新加入', 'error');
      return;
    }
    this.client.relay({ kind: 'start' });
    this.started = true;
    this.game.startOnlineHost(this.roomCode);
    this.ui.closeOnlineModal();
    this.ui.setOnlineBadge(this.roomCode, 'host');
    this.startSync();
    this.tickSync(true);
  }

  startSync() {
    this.stopSync();
    this.lastSyncAt = 0;
    this.lastSyncKey = '';
    this.syncTimer = window.setInterval(() => this.tickSync(), 50);
    this.tickSync(true);
  }

  stopSync() {
    if (this.syncTimer) {
      window.clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
  }

  tickSync(force = false) {
    if (!this.started || this.role !== 'host' || !this.peerPresent || !this.client?.connected) return;
    const snapshot = this.game.getOnlineSnapshot();
    if (!snapshot) return;
    const now = performance.now();
    const moving = ['simulating', 'striking', 'resolving'].includes(snapshot.phase);
    const key = [
      snapshot.phase,
      snapshot.current,
      snapshot.shotCount,
      snapshot.cueActive ? 1 : 0,
      (snapshot.groups || []).join(','),
      (snapshot.potted || []).join(','),
    ].join('|');
    const changed = key !== this.lastSyncKey;
    const interval = moving ? 48 : 170;
    if (force || changed || now - this.lastSyncAt >= interval) {
      this.client.relay({ kind: 'sync', snapshot });
      this.lastSyncAt = now;
      this.lastSyncKey = key;
    }
  }

  sendShot(payload) {
    if (this.role !== 'guest' || !this.client?.connected) return;
    this.client.relay({
      kind: 'shot',
      power: payload.power,
      angle: payload.angle,
      spin: payload.spin,
    });
  }

  sendPlacement(payload) {
    if (this.role !== 'guest' || !this.client?.connected) return;
    this.client.relay({ kind: 'placeCue', x: payload.x, z: payload.z });
  }

  handleRematch() {
    if (this.role === 'host' && this.started) {
      this.startMatch();
      return;
    }
    if (this.role === 'guest' && this.started) {
      this.ui.toast('等待房主重新开局', '', 1800);
      return;
    }
    if (this.role === 'spectator') {
      this.ui.toast('等待房主重新开局', '', 1800);
      return;
    }
    this.originalOnRematch?.();
  }

  handleHome() {
    if (this.roomCode || this.started) {
      this.leaveSession();
      this.game.leaveOnlineMode();
      this.game.goHome();
      this.ui.closeOnlineModal();
      return;
    }
    this.originalOnHome?.();
  }

  handleServerConfigChange() {
    this.cleanupClient();
    this.role = null;
    this.roomCode = null;
    this.peerPresent = false;
    this.started = false;
    this.spectatorCount = 0;
    this.ui.resetOnlineUI();
    this.ui.setOnlineStatus('服务器已切换 · 请重新创建或加入房间', 'connected');
  }

  closeLobby() {
    if (this.roomCode || this.started) {
      this.leaveSession();
      if (this.game.phase !== 'menu') {
        this.game.leaveOnlineMode();
        this.game.goHome();
      }
    }
    this.game.leaveOnlineMode();
    this.ui.closeOnlineModal();
    this.ui.resetOnlineUI();
  }

  leaveFromLobby() {
    this.leaveSession();
    if (this.game.phase !== 'menu') {
      this.game.goHome();
    }
    this.ui.closeOnlineModal();
    this.ui.resetOnlineUI();
  }

  handleClosed(message) {
    const wasStarted = this.started;
    this.cleanupClient();
    this.role = null;
    this.roomCode = null;
    this.peerPresent = false;
    this.started = false;
    this.spectatorCount = 0;
    this.game.leaveOnlineMode();
    if (wasStarted || this.game.phase !== 'menu') this.game.goHome();
    this.ui.resetOnlineUI();
    this.ui.openOnlineModal();
    this.ui.setOnlineStatus(message || '房间已关闭', 'error');
  }

  handleDisconnect() {
    if (!this.client) return;
    const inRoom = Boolean(this.roomCode);
    this.cleanupClient();
    this.role = null;
    this.roomCode = null;
    this.peerPresent = false;
    this.started = false;
    this.spectatorCount = 0;
    this.game.leaveOnlineMode();
    if (this.game.phase !== 'menu') this.game.goHome();
    this.ui.resetOnlineUI();
    if (inRoom) {
      this.ui.openOnlineModal();
      this.ui.setOnlineStatus('与联机服务的连接已断开', 'error');
    }
  }

  leaveSession() {
    this.stopSync();
    this.client?.leave();
    this.client = null;
    this.clientServerUrl = null;
    this.role = null;
    this.roomCode = null;
    this.peerPresent = false;
    this.started = false;
    this.spectatorCount = 0;
    this.game.leaveOnlineMode();
    this.ui.clearOnlineBadge();
  }

  cleanupClient() {
    this.stopSync();
    this.client?.leave();
    this.client = null;
    this.clientServerUrl = null;
  }
}
