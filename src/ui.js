import { BALL_CSS_COLORS, BALL_DEFS, clamp } from './game/constants.js';
import { DONATION, DONATION_LINKS, DONATION_METHODS } from './donation.js';

const BALL_BY_NUMBER = new Map(BALL_DEFS.map((ball) => [ball.number, ball]));

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function formatGroup(group, remaining) {
  if (!group) return { text: '待定', className: 'open', data: 'open' };
  if (group === 'solids') {
    return remaining === 0
      ? { text: '目标 · 黑 8', className: 'eight', data: 'eight' }
      : { text: '全色 1–7', className: 'solids', data: 'solids' };
  }
  return remaining === 0
    ? { text: '目标 · 黑 8', className: 'eight', data: 'eight' }
    : { text: '花色 9–15', className: 'stripes', data: 'stripes' };
}

export class GameUI {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.soundEnabled = true;
    this.guideEnabled = true;
    this.helpOpen = false;
    this.spinX = 0;
    this.spinY = 0;
    this.spinMax = 40;
    this.toastTimer = null;
    this.announceTimer = null;
    this.draggingSpin = false;
    // Do not infer touch from maxTouchPoints alone: many desktop/laptop
    // browsers report touch support even when the user is on a mouse. Start in
    // mouse mode and switch the UI as soon as a real touch input arrives.
    this.touchCapable = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
    document.body.classList.toggle('has-touch', this.touchCapable);

    this.menu = document.querySelector('#menu');
    this.hud = document.querySelector('#hud');
    this.boot = document.querySelector('#boot');
    this.powerPanel = document.querySelector('#powerPanel');
    this.powerFill = document.querySelector('#powerFill');
    this.powerValue = document.querySelector('#powerValue');
    this.spinPanel = document.querySelector('#spinPanel');
    this.spinDial = document.querySelector('#spinDial');
    this.spinBall = this.spinDial.querySelector('.spin-ball');
    this.spinDot = document.querySelector('#spinDot');
    this.spinLabel = document.querySelector('#spinLabel');
    this.spinSub = document.querySelector('#spinSub');
    this.hintBar = document.querySelector('#hintBar');
    this.hintTitle = document.querySelector('#hintTitle');
    this.hintText = document.querySelector('#hintText');
    this.announceEl = document.querySelector('#announce');
    this.announceEyebrow = document.querySelector('#announceEyebrow');
    this.announceTitle = document.querySelector('#announceTitle');
    this.announceText = document.querySelector('#announceText');
    this.toastEl = document.querySelector('#toast');
    this.toastText = document.querySelector('#toastText');
    this.shotLabel = document.querySelector('#shotLabel');
    this.turnName = document.querySelector('#turnName');
    this.helpModal = document.querySelector('#helpModal');
    this.resultModal = document.querySelector('#resultModal');
    this.resultTitle = document.querySelector('#resultTitle');
    this.resultReason = document.querySelector('#resultReason');
    this.resultEyebrow = document.querySelector('#resultEyebrow');
    this.resultShots = document.querySelector('#resultShots');
    this.resultPots = document.querySelector('#resultPots');
    this.resultTime = document.querySelector('#resultTime');
    this.menuSound = document.querySelector('#menuSound');
    this.menuSoundLabel = document.querySelector('#menuSoundLabel');
    this.btnSound = document.querySelector('#btnSound');
    this.btnGuide = document.querySelector('#btnGuide');
    this.playerCards = [
      document.querySelector('#playerCard0'),
      document.querySelector('#playerCard1'),
    ];
    this.groupPills = [document.querySelector('#group0'), document.querySelector('#group1')];
    this.ballRows = [document.querySelector('#balls0'), document.querySelector('#balls1')];
    this.onlineModal = document.querySelector('#onlineModal');
    this.aiModal = document.querySelector('#aiModal');
    this.aiOpen = false;
    this.settingsModal = document.querySelector('#settingsModal');
    this.settingsModeValue = document.querySelector('#settingsModeValue');
    this.settingsHint = document.querySelector('#settingsHint');
    this.settingsOpen = false;
    this.donateModal = document.querySelector('#donateModal');
    this.donateIntro = document.querySelector('#donateIntro');
    this.donateMethods = document.querySelector('#donateMethods');
    this.donateOpen = false;
    this.viewMode = '3d';
    this.viewModeButtons = [...document.querySelectorAll('[data-view-mode]')];
    this.menuDisplay = document.querySelector('#menuDisplay');
    this.btnSettings = document.querySelector('#btnSettings');
    this.onlineStatus = document.querySelector('.online-status');
    this.onlineStatusText = document.querySelector('#onlineStatusText');
    this.onlineLobby = document.querySelector('#onlineLobby');
    this.onlineRoom = document.querySelector('#onlineRoom');
    this.onlineRoomCode = document.querySelector('#roomCodeDisplay');
    this.roomCodeInput = document.querySelector('#roomCodeInput');
    this.onlineGuestSlot = document.querySelector('#guestSlot');
    this.onlineGuestStatus = document.querySelector('#guestStatus');
    this.onlineHostTag = document.querySelector('#onlineHostTag');
    this.onlineSpectatorCount = document.querySelector('#onlineSpectatorCount');
    this.btnStartOnline = document.querySelector('#btnStartOnline');
    this.btnCopyRoom = document.querySelector('#btnCopyRoom');
    this.serverUrlInput = document.querySelector('#serverUrlInput');
    this.serverConfigNote = document.querySelector('#serverConfigNote');
    this.btnTouchShoot = document.querySelector('#btnTouchShoot');
    this.touchShootPointer = null;
    this.touchShootCharging = false;
    this.onlineBadge = document.querySelector('#onlineBadge');
    this.onlineBadgeCode = document.querySelector('#onlineBadgeCode');
    this.brandMode = document.querySelector('#brandMode');
    this.resultRematchButton = document.querySelector('#btnRematch');
    this.onlineRole = null;
    this.onlineRoomCodeValue = '';
    this.resultRematchLabel = null;
    this.resultRematchDisabled = false;

    if (this.touchCapable) this.#applyTouchLabels();
    if (this.serverUrlInput) {
      try {
        this.serverUrlInput.value = window.localStorage.getItem('noir8-server') || '';
      } catch {
        // Storage is optional.
      }
    }
    try {
      const lanUrl = window.NoirNative?.getLanUrl?.();
      if (lanUrl && this.serverConfigNote) {
        this.serverConfigNote.textContent = `同一局域网通常只需输入房间码；找不到房主时再填地址。本机：${lanUrl}`;
      }
    } catch {
      // Browser/PWA has no native LAN bridge.
    }

    this.#bind();
    this.#renderSpin();
  }

  #bind() {
    const on = (selector, event, handler) => {
      const element = document.querySelector(selector);
      if (element) element.addEventListener(event, handler);
    };

    on('#startMatch', 'click', () => this.handlers.onStart?.('match'));
    on('#startPractice', 'click', () => this.handlers.onStart?.('practice'));
    on('#startAI', 'click', () => this.showAIModal(true));
    on('#btnAIClose', 'click', () => this.showAIModal(false));
    on('#btnAICancel', 'click', () => this.showAIModal(false));
    on('#openOnline', 'click', () => this.handlers.onOpenOnline?.());
    on('#btnCreateRoom', 'click', () => this.handlers.onCreateRoom?.());
    on('#btnJoinRoom', 'click', () => this.handlers.onJoinRoom?.(this.roomCodeInput?.value ?? ''));
    on('#btnSpectateRoom', 'click', () => this.handlers.onSpectateRoom?.(this.roomCodeInput?.value ?? ''));
    on('#btnStartOnline', 'click', () => this.handlers.onStartOnline?.());
    on('#btnLeaveRoom', 'click', () => this.handlers.onLeaveOnline?.());
    on('#btnOnlineClose', 'click', () => this.handlers.onOnlineClose?.());
    on('#btnSaveServer', 'click', () => this.#saveServerConfig());
    on('#btnClearServer', 'click', () => this.#clearServerConfig());
    on('#btnCopyRoom', 'click', () => {
      if (!this.onlineRoomCodeValue) return;
      navigator.clipboard?.writeText(this.onlineRoomCodeValue).then(() => {
        this.setOnlineStatus(`房间码 ${this.onlineRoomCodeValue} 已复制`, 'connected');
        if (this.btnCopyRoom) {
          this.btnCopyRoom.textContent = '已复制';
          window.setTimeout(() => {
            if (this.btnCopyRoom) this.btnCopyRoom.textContent = '复制';
          }, 1300);
        }
      }).catch(() => {
        this.setOnlineStatus(`房间码：${this.onlineRoomCodeValue}`, 'connected');
      });
    });
    on('#menuHelp', 'click', () => this.showHelp(true));
    on('#menuDisplay', 'click', () => this.showSettings(true));
    on('#menuDonate', 'click', () => this.showDonate(true));
    on('#btnDonateSettings', 'click', () => this.showDonate(true));
    on('#btnDonateClose', 'click', () => this.showDonate(false));
    on('#menuSound', 'click', () => this.toggleSound());
    on('#btnSound', 'click', () => this.toggleSound());
    on('#btnGuide', 'click', () => this.toggleGuide());
    on('#btnCamera', 'click', () => this.handlers.onCamera?.());
    on('#btnSettings', 'click', () => this.showSettings(true));
    on('#btnSettingsClose', 'click', () => this.showSettings(false));
    on('#btnSettingsDone', 'click', () => this.showSettings(false));
    on('#btnHelp', 'click', () => this.showHelp(true));
    on('#btnHelpClose', 'click', () => this.showHelp(false));
    on('#btnHelpOk', 'click', () => this.showHelp(false));
    on('#btnHome', 'click', () => this.handlers.onHome?.());
    on('#btnRematch', 'click', () => this.handlers.onRematch?.());
    on('#btnResultHome', 'click', () => this.handlers.onHome?.());
    on('#btnSpinReset', 'click', () => this.resetSpin());

    this.helpModal.querySelector('[data-close="help"]').addEventListener('click', () => {
      this.showHelp(false);
    });
    this.onlineModal.querySelector('[data-close="online"]').addEventListener('click', () => {
      this.handlers.onOnlineClose?.();
    });
    this.aiModal?.querySelector('[data-close="ai"]').addEventListener('click', () => {
      this.showAIModal(false);
    });
    for (const button of this.aiModal?.querySelectorAll('[data-ai-level]') ?? []) {
      button.addEventListener('click', () => {
        const level = button.dataset.aiLevel;
        if (!level) return;
        this.showAIModal(false);
        this.handlers.onStartAI?.(level);
      });
    }
    this.settingsModal.querySelector('[data-close="settings"]').addEventListener('click', () => {
      this.showSettings(false);
    });
    this.donateModal.querySelector('[data-close="donate"]').addEventListener('click', () => {
      this.showDonate(false);
    });
    for (const button of this.viewModeButtons) {
      button.addEventListener('click', () => {
        this.handlers.onViewModeChange?.(button.dataset.viewMode);
      });
    }
    this.roomCodeInput?.addEventListener('input', () => {
      this.roomCodeInput.value = this.roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });
    this.roomCodeInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.handlers.onJoinRoom?.(this.roomCodeInput.value);
      }
    });

    this.spinDial.addEventListener('pointerdown', (event) => this.#onSpinPointerDown(event));
    this.spinDial.addEventListener('pointermove', (event) => this.#onSpinPointerMove(event));
    this.spinDial.addEventListener('pointerup', (event) => this.#onSpinPointerUp(event));
    this.spinDial.addEventListener('pointercancel', (event) => this.#onSpinPointerUp(event));
    this.spinDial.addEventListener('keydown', (event) => this.#onSpinKeyDown(event));
    this.btnTouchShoot?.addEventListener('pointerdown', (event) => this.#onTouchShootDown(event));
    this.btnTouchShoot?.addEventListener('pointermove', (event) => this.#onTouchShootMove(event));
    this.btnTouchShoot?.addEventListener('pointerup', (event) => this.#onTouchShootUp(event));
    this.btnTouchShoot?.addEventListener('pointercancel', (event) => this.#onTouchShootCancel(event));
    window.addEventListener('resize', () => {
      this.#measureSpin();
      this.#renderSpin();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (this.aiOpen) this.showAIModal(false);
      else if (this.helpOpen) this.showHelp(false);
      else if (this.settingsOpen) this.showSettings(false);
      else if (this.donateOpen) this.showDonate(false);
    });

    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('button');
      if (button) button.blur();
    });

    document.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') this.enableTouchMode();
    }, { capture: true, passive: true });
  }

  #applyTouchLabels() {
    const setQuick = (selector, html) => {
      const element = document.querySelector(selector);
      if (element) element.innerHTML = html;
    };
    setQuick('#quickAim', '<b>瞄准</b> 拖动台面');
    setQuick('#quickPower', '<b>力度</b> 按住左下角');
    setQuick('#quickSpin', '<b>旋转</b> 拖动白球红点');
  }

  enableTouchMode() {
    if (this.touchCapable) return;
    this.touchCapable = true;
    document.body.classList.add('has-touch');
    this.#applyTouchLabels();
    this.handlers.onTouchModeChange?.();
  }

  #onTouchShootDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.touchShootPointer = event.pointerId;
    this.btnTouchShoot?.setPointerCapture?.(event.pointerId);
    this.btnTouchShoot?.classList.add('is-pressed');
    navigator.vibrate?.(8);
    this.handlers.onTouchShootStart?.();
  }

  #onTouchShootMove(event) {
    if (this.touchShootPointer !== event.pointerId) return;
    event.preventDefault();
  }

  #onTouchShootUp(event) {
    if (this.touchShootPointer !== event.pointerId) return;
    event.preventDefault();
    this.touchShootPointer = null;
    this.btnTouchShoot?.classList.remove('is-pressed');
    if (this.btnTouchShoot?.hasPointerCapture?.(event.pointerId)) {
      this.btnTouchShoot.releasePointerCapture(event.pointerId);
    }
    this.handlers.onTouchShootEnd?.();
  }

  #onTouchShootCancel(event) {
    if (this.touchShootPointer !== event.pointerId) return;
    this.touchShootPointer = null;
    this.btnTouchShoot?.classList.remove('is-pressed');
    if (this.btnTouchShoot?.hasPointerCapture?.(event.pointerId)) {
      this.btnTouchShoot.releasePointerCapture(event.pointerId);
    }
    this.handlers.onTouchShootCancel?.();
  }

  #measureSpin() {
    if (!this.spinBall) return;
    const rect = this.spinBall.getBoundingClientRect();
    if (rect.width > 0) {
      this.spinMax = Math.max(10, rect.width / 2 - 8);
    }
  }

  #onSpinPointerDown(event) {
    event.preventDefault();
    event.stopPropagation();
    this.draggingSpin = true;
    this.spinDial.classList.add('is-dragging');
    this.spinDial.setPointerCapture(event.pointerId);
    this.#measureSpin();
    this.#setSpinFromPointer(event);
  }

  #onSpinPointerMove(event) {
    if (!this.draggingSpin) return;
    event.preventDefault();
    this.#setSpinFromPointer(event);
  }

  #onSpinPointerUp(event) {
    if (!this.draggingSpin) return;
    this.draggingSpin = false;
    this.spinDial.classList.remove('is-dragging');
    if (this.spinDial.hasPointerCapture?.(event.pointerId)) {
      this.spinDial.releasePointerCapture(event.pointerId);
    }
    this.handlers.onSpinChange?.(this.spinX, this.spinY);
  }

  #setSpinFromPointer(event) {
    const rect = this.spinBall.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let x = event.clientX - centerX;
    let y = event.clientY - centerY;
    const length = Math.hypot(x, y);
    if (length > this.spinMax) {
      x = (x / length) * this.spinMax;
      y = (y / length) * this.spinMax;
    }
    this.spinX = clamp(x / this.spinMax, -1, 1);
    this.spinY = clamp(-y / this.spinMax, -1, 1);
    this.#renderSpin();
    this.handlers.onSpinChange?.(this.spinX, this.spinY);
  }

  #onSpinKeyDown(event) {
    const step = event.shiftKey ? 0.03 : 0.1;
    let handled = true;
    switch (event.key) {
      case 'ArrowUp':
        this.spinY = clamp(this.spinY + step, -1, 1);
        break;
      case 'ArrowDown':
        this.spinY = clamp(this.spinY - step, -1, 1);
        break;
      case 'ArrowLeft':
        this.spinX = clamp(this.spinX - step, -1, 1);
        break;
      case 'ArrowRight':
        this.spinX = clamp(this.spinX + step, -1, 1);
        break;
      case 'Home':
      case '0':
        this.spinX = 0;
        this.spinY = 0;
        break;
      default:
        handled = false;
    }
    if (!handled) return;
    event.preventDefault();
    const length = Math.hypot(this.spinX, this.spinY);
    if (length > 1) {
      this.spinX /= length;
      this.spinY /= length;
    }
    this.#renderSpin();
    this.handlers.onSpinChange?.(this.spinX, this.spinY);
  }

  #renderSpin() {
    if (!this.spinDot) return;
    if (this.spinMax <= 1 || this.spinBall.getBoundingClientRect().width === 0) {
      this.#measureSpin();
    }
    const x = this.spinX * this.spinMax;
    const y = -this.spinY * this.spinMax;
    this.spinDot.style.transform = `translate(${x}px, ${y}px)`;
    this.spinDot.style.opacity = '1';

    const absX = Math.abs(this.spinX);
    const absY = Math.abs(this.spinY);
    let label = '中杆';
    if (absY > 0.14) label = this.spinY > 0 ? '高杆' : '低杆';
    if (absX > 0.14) {
      if (absY > 0.14) {
        label = `${this.spinY > 0 ? '高杆' : '低杆'} + ${this.spinX > 0 ? '右塞' : '左塞'}`;
      } else {
        label = this.spinX > 0 ? '右塞' : '左塞';
      }
    }

    const parts = [];
    if (absY > 0.14) parts.push(this.spinY > 0 ? '前旋' : '后旋');
    if (absX > 0.14) parts.push(this.spinX > 0 ? '右侧旋' : '左侧旋');
    this.spinLabel.textContent = label;
    this.spinSub.textContent = parts.length ? parts.join(' · ') : '无旋转';
    this.spinDial.setAttribute(
      'aria-valuetext',
      `${label}，侧旋 ${Math.round(this.spinX * 100)}，高低杆 ${Math.round(this.spinY * 100)}`,
    );
  }

  showMenu() {
    this.menu.classList.remove('is-hidden');
    this.hud.classList.add('is-hidden');
    this.showHelp(false);
    this.showSettings(false);
    this.showDonate(false);
    this.showAIModal(false);
    this.hideResult();
    this.closeOnlineModal();
    this.clearOnlineBadge();
    this.touchShootPointer = null;
    this.btnTouchShoot?.classList.remove('is-pressed');
    this.setPower(0, false);
    this.spinPanel.classList.remove('is-disabled');
    this.hintBar.classList.remove('is-alert', 'is-ball-in-hand');
    this.announceEl.classList.remove('show');
  }

  startGame(mode) {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.menu.classList.add('is-hidden');
    this.hud.classList.remove('is-hidden');
    this.closeOnlineModal();
    this.clearOnlineBadge();
    this.hud.classList.toggle('mode-practice', mode === 'practice');
    this.showHelp(false);
    this.showSettings(false);
    this.showDonate(false);
    this.showAIModal(false);
    this.hideResult();
    this.touchShootPointer = null;
    this.btnTouchShoot?.classList.remove('is-pressed');
    this.resetSpin();
    this.setPower(0, false);
    this.setHint(
      '开球',
      this.touchCapable
        ? '拖动台面瞄准 · 按住左下角击球'
        : '移动鼠标瞄准，按住左键蓄力',
    );
    this.toastEl.classList.remove('show');
    this.announceEl.classList.remove('show');
  }

  setMode(mode) {
    this.hud.classList.toggle('mode-practice', mode === 'practice');
  }

  updateScoreboard({ players, current, pottedIds, mode, shotNumber = 1, firstShot = false }) {
    const isPractice = mode === 'practice';
    const potted = pottedIds instanceof Set ? pottedIds : new Set(pottedIds || []);

    for (let index = 0; index < 2; index += 1) {
      const player = players[index];
      const card = this.playerCards[index];
      if (!card) continue;
      if (!player) {
        card.style.visibility = 'hidden';
        continue;
      }
      card.style.visibility = '';
      card.classList.toggle('is-active', index === current);
      const nameNode = card.querySelector('.player-name');
      if (nameNode) nameNode.textContent = player.name;

      const pill = this.groupPills[index];
      const row = this.ballRows[index];
      if (!pill || !row) continue;

      pill.dataset.remaining = '';
      if (isPractice) {
        pill.className = 'group-pill open';
        pill.dataset.group = 'open';
        pill.textContent = '自由练习';
        const chips = [];
        for (let number = 1; number <= 15; number += 1) {
          chips.push(this.#chip(number, potted.has(number)));
        }
        row.innerHTML = chips.join('');
        row.style.gap = '3px';
        continue;
      }

      row.style.gap = '';
      const group = player.group;
      let remaining = 0;
      if (group === 'solids') {
        remaining = [1, 2, 3, 4, 5, 6, 7].filter((n) => !potted.has(n)).length;
      } else if (group === 'stripes') {
        remaining = [9, 10, 11, 12, 13, 14, 15].filter((n) => !potted.has(n)).length;
      }
      const meta = formatGroup(group, remaining);
      pill.className = `group-pill ${meta.className}`;
      pill.dataset.group = meta.data;
      pill.dataset.remaining = group && remaining > 0 ? String(remaining) : '';
      pill.textContent = meta.text;

      if (!group) {
        row.innerHTML = Array.from({ length: 7 }, () => '<span class="ball-chip empty"><i>·</i></span>').join('');
      } else {
        const numbers = group === 'solids'
          ? [1, 2, 3, 4, 5, 6, 7]
          : [9, 10, 11, 12, 13, 14, 15];
        row.innerHTML = numbers.map((number) => this.#chip(number, potted.has(number))).join('');
      }
    }

    if (this.shotLabel) {
      this.shotLabel.textContent = isPractice
        ? `SHOT ${String(shotNumber).padStart(2, '0')}`
        : firstShot
          ? 'BREAK'
          : `SHOT ${String(shotNumber).padStart(2, '0')}`;
    }
    if (this.turnName) {
      this.turnName.textContent = isPractice
        ? '自由练习'
        : players[current]?.name ?? '';
    }
  }

  #chip(number, isPotted) {
    const definition = BALL_BY_NUMBER.get(number);
    if (!definition) return '';
    const color = BALL_CSS_COLORS[number];
    const classes = [
      'ball-chip',
      definition.stripe ? 'stripe' : '',
      number === 8 ? 'is-eight' : '',
      isPotted ? 'is-potted' : '',
    ].filter(Boolean).join(' ');
    return `<span class="${classes}" style="--ball-color:${color}" title="${definition.name}${isPotted ? ' · 已落袋' : ''}"><i>${number}</i></span>`;
  }

  setPower(power, charging = false) {
    const normalized = clamp(Number.isFinite(power) ? power : 0, 0, 1);
    this.powerFill.style.transform = `scaleY(${normalized})`;
    this.powerValue.textContent = String(Math.round(normalized * 100));
    this.powerPanel.classList.toggle('is-charging', Boolean(charging));
    this.#setTouchShootCharging(Boolean(charging));
  }

  setCharging(charging) {
    this.powerPanel.classList.toggle('is-charging', Boolean(charging));
    this.#setTouchShootCharging(Boolean(charging));
  }

  #setTouchShootCharging(charging) {
    if (!this.btnTouchShoot || this.touchShootCharging === charging) return;
    this.touchShootCharging = charging;
    this.btnTouchShoot.classList.toggle('is-charging', charging);
    const strong = this.btnTouchShoot.querySelector('strong');
    if (strong) strong.textContent = charging ? '松开' : '按住';
  }

  setPowerEnabled(enabled) {
    this.powerPanel.style.opacity = enabled ? '' : '0.48';
  }

  setHint(title, text, tone = '') {
    this.hintTitle.textContent = title;
    this.hintText.textContent = text;
    this.hintBar.classList.toggle('is-alert', tone === 'alert');
    this.hintBar.classList.toggle('is-ball-in-hand', tone === 'hand');
  }

  announce(eyebrow, title, text) {
    if (this.announceTimer) {
      window.clearTimeout(this.announceTimer);
    }
    this.announceEl.classList.remove('show');
    this.announceEyebrow.textContent = eyebrow;
    this.announceTitle.textContent = title;
    this.announceText.textContent = text;
    void this.announceEl.offsetWidth;
    this.announceEl.classList.add('show');
    this.announceTimer = window.setTimeout(() => {
      this.announceEl.classList.remove('show');
    }, 2200);
  }

  toast(message, type = '', duration = 2400) {
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastText.textContent = message;
    this.toastEl.className = `toast ${type} show`;
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, duration);
  }

  showAIModal(open) {
    const next = Boolean(open);
    if (next) {
      this.showHelp(false);
      this.showSettings(false);
      this.showDonate(false);
      this.closeOnlineModal();
    }
    this.aiOpen = next;
    this.aiModal?.classList.toggle('is-hidden', !next);
    this.aiModal?.setAttribute('aria-hidden', next ? 'false' : 'true');
    if (!next && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  isAIModalOpen() {
    return this.aiOpen;
  }

  setBrandMode(text) {
    if (this.brandMode) this.brandMode.textContent = text;
  }

  showHelp(open) {
    if (open && this.settingsOpen) this.showSettings(false);
    if (open && this.donateOpen) this.showDonate(false);
    if (open) this.showAIModal(false);
    this.helpOpen = Boolean(open);
    this.helpModal.classList.toggle('is-hidden', !open);
    this.helpModal.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      this.handlers.onHelpOpen?.();
    } else if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  isHelpOpen() {
    return this.helpOpen;
  }

  showSettings(open) {
    const next = Boolean(open);
    if (next) {
      this.showHelp(false);
      this.showAIModal(false);
      if (this.donateOpen) this.showDonate(false);
    }
    this.settingsOpen = next;
    this.settingsModal.classList.toggle('is-hidden', !next);
    this.settingsModal.setAttribute('aria-hidden', next ? 'false' : 'true');
    if (next) {
      this.handlers.onSettingsOpen?.();
    } else if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  isSettingsOpen() {
    return this.settingsOpen;
  }

  #renderDonate() {
    if (this.donateIntro) this.donateIntro.textContent = DONATION.intro;
    if (!this.donateMethods) return;
    const parts = [];
    for (const method of DONATION_METHODS) {
      parts.push(`
        <div class="donate-method">
          <img src="${escapeHtml(method.image)}" alt="${escapeHtml(method.label)}" loading="lazy" />
          <strong>${escapeHtml(method.label)}</strong>
          <small>${escapeHtml(method.hint)}</small>
        </div>
      `);
    }
    for (const link of DONATION_LINKS) {
      parts.push(
        `<a class="donate-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label || '前往赞助页面')}</a>`,
      );
    }
    if (!parts.length) {
      parts.push(`
        <div class="donate-pending">
          <strong>赞赏方式准备中</strong>
          <span>${escapeHtml(DONATION.pending)}</span>
        </div>
      `);
    }
    this.donateMethods.innerHTML = parts.join('');
  }

  showDonate(open) {
    const next = Boolean(open);
    if (next) {
      this.showHelp(false);
      this.showSettings(false);
      this.showAIModal(false);
      this.#renderDonate();
      this.handlers.onDonateOpen?.();
    }
    this.donateOpen = next;
    this.donateModal.classList.toggle('is-hidden', !next);
    this.donateModal.setAttribute('aria-hidden', next ? 'false' : 'true');
    if (!next && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  isDonateOpen() {
    return this.donateOpen;
  }

  setViewMode(mode) {
    const next = mode === '2d' ? '2d' : '3d';
    this.viewMode = next;
    const is2d = next === '2d';
    document.body.classList.toggle('view-2d', is2d);
    for (const button of this.viewModeButtons) {
      button.classList.toggle('is-active', button.dataset.viewMode === next);
    }
    if (this.settingsModeValue) {
      this.settingsModeValue.textContent = is2d ? '2D 流畅' : '3D 拟真';
    }
    if (this.settingsHint) {
      this.settingsHint.textContent = is2d
        ? '当前使用 2D 流畅模式：关闭 WebGL 渲染、阴影、尘埃和高分辨率，适合手机长时间游玩。'
        : '当前使用完整 3D 渲染。若手机卡顿，建议选择「2D 流畅」。';
    }
    if (this.menuDisplay) {
      this.menuDisplay.textContent = is2d ? '画面设置 · 2D' : '画面设置';
    }
    this.btnSettings?.classList.toggle('is-on', is2d);
    this.btnSettings?.setAttribute(
      'title',
      is2d ? '画面设置 · 当前 2D 流畅' : '画面设置 · 当前 3D 拟真',
    );
  }

  getViewMode() {
    return this.viewMode;
  }

  showResult({
    winnerName,
    reason,
    shots,
    pots,
    time,
    eyebrow = 'TABLE CLOSED',
    title = null,
    rematchLabel = null,
    rematchDisabled = false,
  }) {
    this.resultEyebrow.innerHTML = `<span></span> ${eyebrow}`;
    this.resultTitle.textContent = title || `${winnerName} 获胜`;
    this.resultReason.textContent = reason;
    this.resultShots.textContent = shots;
    this.resultPots.textContent = pots;
    this.resultTime.textContent = time;
    const label = rematchLabel || '再来一局';
    if (this.resultRematchButton) {
      const strong = this.resultRematchButton.querySelector('strong');
      if (strong) strong.textContent = label;
      this.resultRematchButton.disabled = Boolean(rematchDisabled);
      this.resultRematchButton.style.opacity = rematchDisabled ? '0.45' : '';
    }
    this.resultModal.classList.remove('is-hidden');
    this.resultModal.setAttribute('aria-hidden', 'false');
  }

  hideResult() {
    this.resultModal.classList.add('is-hidden');
    this.resultModal.setAttribute('aria-hidden', 'true');
  }

  toggleSound(force) {
    this.soundEnabled = typeof force === 'boolean' ? force : !this.soundEnabled;
    this.menuSound.setAttribute('aria-pressed', String(this.soundEnabled));
    this.menuSoundLabel.textContent = this.soundEnabled ? '音效开启' : '音效关闭';
    this.btnSound.classList.toggle('is-on', this.soundEnabled);
    this.btnSound.classList.toggle('is-off', !this.soundEnabled);
    this.btnSound.setAttribute('aria-pressed', String(this.soundEnabled));
    this.handlers.onSoundToggle?.(this.soundEnabled);
    return this.soundEnabled;
  }

  setSound(enabled) {
    this.soundEnabled = Boolean(enabled);
    this.menuSound.setAttribute('aria-pressed', String(this.soundEnabled));
    this.menuSoundLabel.textContent = this.soundEnabled ? '音效开启' : '音效关闭';
    this.btnSound.classList.toggle('is-on', this.soundEnabled);
    this.btnSound.classList.toggle('is-off', !this.soundEnabled);
    this.btnSound.setAttribute('aria-pressed', String(this.soundEnabled));
  }

  toggleGuide(force) {
    this.guideEnabled = typeof force === 'boolean' ? force : !this.guideEnabled;
    this.btnGuide.classList.toggle('is-on', this.guideEnabled);
    this.btnGuide.classList.toggle('is-off', !this.guideEnabled);
    this.btnGuide.setAttribute('aria-pressed', String(this.guideEnabled));
    this.handlers.onGuideToggle?.(this.guideEnabled);
    return this.guideEnabled;
  }

  setGuide(enabled) {
    this.guideEnabled = Boolean(enabled);
    this.btnGuide.classList.toggle('is-on', this.guideEnabled);
    this.btnGuide.classList.toggle('is-off', !this.guideEnabled);
    this.btnGuide.setAttribute('aria-pressed', String(this.guideEnabled));
  }

  resetSpin() {
    this.spinX = 0;
    this.spinY = 0;
    this.#renderSpin();
    this.handlers.onSpinChange?.(0, 0);
  }

  getSpin() {
    return { x: this.spinX, y: this.spinY };
  }

  setSpinEnabled(enabled) {
    this.spinPanel.style.opacity = enabled ? '' : '0.48';
    this.spinPanel.style.pointerEvents = enabled ? '' : 'none';
  }

  setShotLabel(label) {
    this.shotLabel.textContent = label;
  }

  isOverlayOpen() {
    return (
      this.aiOpen
      || this.helpOpen
      || this.settingsOpen
      || this.donateOpen
      || !this.resultModal.classList.contains('is-hidden')
      || !this.onlineModal.classList.contains('is-hidden')
    );
  }

  openOnlineModal() {
    if (this.settingsOpen) this.showSettings(false);
    if (this.donateOpen) this.showDonate(false);
    this.showAIModal(false);
    this.onlineModal.classList.remove('is-hidden');
    this.onlineModal.setAttribute('aria-hidden', 'false');
  }

  closeOnlineModal() {
    this.onlineModal.classList.add('is-hidden');
    this.onlineModal.setAttribute('aria-hidden', 'true');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  isOnlineModalOpen() {
    return !this.onlineModal.classList.contains('is-hidden');
  }

  resetOnlineUI() {
    this.onlineRole = null;
    this.onlineRoomCodeValue = '';
    this.onlineLobby.classList.remove('is-hidden');
    this.onlineRoom.classList.add('is-hidden');
    this.onlineRoomCode.textContent = '----';
    this.onlineGuestSlot.classList.add('is-empty');
    this.onlineGuestStatus.textContent = '等待加入';
    this.onlineHostTag.textContent = '你';
    this.roomCodeInput.value = '';
    this.btnStartOnline.disabled = true;
    this.btnStartOnline.style.display = '';
    this.setSpectatorCount(0);
    this.#setOnlineStartLabel('等待对手加入');
    this.setOnlineStatus('创建房间，或输入邀请码加入', '');
  }

  setOnlineStatus(text, state = '') {
    this.onlineStatusText.textContent = text;
    this.onlineStatus.classList.toggle('is-connected', state === 'connected');
    this.onlineStatus.classList.toggle('is-error', state === 'error');
  }

  showOnlineRoom({ code, role, peerPresent, spectatorCount = 0 }) {
    this.onlineRole = role;
    this.onlineRoomCodeValue = code;
    this.onlineRoomCode.textContent = code;
    this.onlineLobby.classList.add('is-hidden');
    this.onlineRoom.classList.remove('is-hidden');
    const isHost = role === 'host';
    const isSpectator = role === 'spectator';
    this.onlineHostTag.textContent = isHost ? '你' : '房主';
    this.onlineGuestSlot.classList.toggle('is-empty', isHost && !peerPresent);
    this.onlineGuestStatus.textContent = isHost
      ? (peerPresent ? '已加入' : '等待加入')
      : isSpectator
        ? '挑战者'
        : '你';
    this.setSpectatorCount(spectatorCount);
    this.btnStartOnline.style.display = isSpectator ? 'none' : '';
    if (isHost) {
      this.btnStartOnline.disabled = !peerPresent;
      this.#setOnlineStartLabel(peerPresent ? '开始对战' : '等待对手加入');
      this.setOnlineStatus(
        peerPresent ? '对手已加入 · 可以开始对战' : '房间已创建 · 等待挑战者加入',
        'connected',
      );
    } else if (isSpectator) {
      this.btnStartOnline.disabled = true;
      this.#setOnlineStartLabel('观战中');
      this.setOnlineStatus('已进入观战席 · 等待对局画面', 'connected');
    } else {
      this.btnStartOnline.disabled = true;
      this.#setOnlineStartLabel('等待房主开始');
      this.setOnlineStatus('已加入房间 · 等待房主开始对局', 'connected');
    }
  }

  setSpectatorCount(count) {
    if (!this.onlineSpectatorCount) return;
    const value = Math.max(0, Number(count) || 0);
    this.onlineSpectatorCount.innerHTML = `<span aria-hidden="true">◉</span> ${value} 人观战`;
    this.onlineSpectatorCount.classList.toggle('has-viewers', value > 0);
  }

  #setServerNote(text) {
    if (this.serverConfigNote) this.serverConfigNote.textContent = text;
  }

  #saveServerConfig() {
    const value = this.serverUrlInput?.value.trim() || '';
    if (!value) {
      this.#clearServerConfig();
      return;
    }
    try {
      window.localStorage.setItem('noir8-server', value);
      this.#setServerNote('已切换服务器。请重新创建或加入房间。');
      this.handlers.onServerConfigChange?.();
    } catch {
      this.#setServerNote('浏览器禁止保存本地设置。');
    }
  }

  #clearServerConfig() {
    if (this.serverUrlInput) this.serverUrlInput.value = '';
    try {
      window.localStorage.removeItem('noir8-server');
      this.#setServerNote('已清空，使用当前网站或 APK 本机服务器。');
      this.handlers.onServerConfigChange?.();
    } catch {
      this.#setServerNote('浏览器禁止保存本地设置。');
    }
  }

  updateOnlinePeer(role, present) {
    if (this.onlineRole === 'host') {
      this.onlineGuestSlot.classList.toggle('is-empty', !present);
      this.onlineGuestStatus.textContent = present ? '已加入' : '等待加入';
      this.btnStartOnline.disabled = !present;
      this.#setOnlineStartLabel(present ? '开始对战' : '等待对手加入');
      if (this.onlineRoomCodeValue) {
        this.setOnlineStatus(
          present ? '对手已加入 · 可以开始对战' : '挑战者已离开 · 等待重新加入',
          present ? 'connected' : '',
        );
      }
    }
  }

  setOnlineBadge(code, role) {
    this.onlineBadge.classList.remove('is-hidden');
    this.onlineBadgeCode.textContent = `ROOM ${code}`;
    const small = this.onlineBadge.querySelector('small');
    if (small) {
      small.textContent = role === 'guest' ? 'GUEST' : role === 'spectator' ? 'SPECTATOR' : 'HOST';
    }
    if (this.brandMode) {
      this.brandMode.textContent = role === 'spectator' ? `WATCH · ${code}` : `ONLINE · ${code}`;
    }
  }

  clearOnlineBadge() {
    this.onlineBadge.classList.add('is-hidden');
    if (this.brandMode) this.brandMode.textContent = 'LOCAL 2P';
  }

  setResultRematchMode({ label = null, disabled = false } = {}) {
    if (!this.resultRematchButton) return;
    const strong = this.resultRematchButton.querySelector('strong');
    if (strong) strong.textContent = label || '再来一局';
    this.resultRematchButton.disabled = Boolean(disabled);
    this.resultRematchButton.style.opacity = disabled ? '0.45' : '';
  }

  #setOnlineStartLabel(label) {
    if (!this.btnStartOnline) return;
    const strong = this.btnStartOnline.querySelector('strong');
    if (strong) strong.textContent = label;
  }
}
