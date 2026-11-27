import {
  BALL_DEFS,
  BALL_RADIUS,
  POCKETS,
  TABLE,
} from './constants.js';

const RAIL_VISUAL = 0.15;
const OUTER_LENGTH = TABLE.length + RAIL_VISUAL * 2;
const OUTER_WIDTH = TABLE.width + RAIL_VISUAL * 2;
const FELT_LEFT = -TABLE.halfLength;
const FELT_RIGHT = TABLE.halfLength;
const FELT_TOP = -TABLE.halfWidth;
const FELT_BOTTOM = TABLE.halfWidth;

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

export class Table2DRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.staticCanvas = document.createElement('canvas');
    this.staticCtx = this.staticCanvas.getContext('2d');
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.layout = null;
    this.ballDefs = new Map(BALL_DEFS.map((definition) => [definition.id, definition]));
    this.resize();
  }

  resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, width < 700 ? 1.5 : 2);
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    for (const target of [this.canvas, this.staticCanvas]) {
      target.width = Math.round(width * dpr);
      target.height = Math.round(height * dpr);
    }
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.staticCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.layout = this.#computeLayout(width, height);
    this.#drawStatic();
  }

  #computeLayout(width, height) {
    const portrait = height > width * 1.08;
    const spectator = document.body.classList.contains('spectator-mode');
    let scale;
    let centerX;
    let centerY;
    if (portrait) {
      const top = Math.max(104, height * 0.123);
      const bottom = spectator ? 86 : Math.max(150, Math.min(250, height * 0.282));
      const availableHeight = Math.max(220, height - top - bottom);
      const availableWidth = Math.max(220, width - 22);
      scale = Math.min(availableWidth / OUTER_WIDTH, availableHeight / OUTER_LENGTH);
      centerX = width / 2;
      centerY = top + availableHeight / 2;
    } else {
      const top = Math.max(54, height * 0.15);
      const bottom = spectator ? 72 : Math.max(92, height * 0.2);
      const availableHeight = Math.max(180, height - top - bottom);
      const availableWidth = Math.max(260, width - 38);
      scale = Math.min(availableWidth / OUTER_LENGTH, availableHeight / OUTER_WIDTH);
      centerX = width / 2;
      centerY = top + availableHeight / 2;
    }
    return { portrait, scale, centerX, centerY, width, height };
  }

  worldToScreen(x, z) {
    const { portrait, scale, centerX, centerY } = this.layout;
    if (portrait) {
      return { x: centerX + z * scale, y: centerY - x * scale };
    }
    return { x: centerX + x * scale, y: centerY + z * scale };
  }

  screenToWorld(screenX, screenY) {
    const { portrait, scale, centerX, centerY } = this.layout;
    if (portrait) {
      return { x: (centerY - screenY) / scale, z: (screenX - centerX) / scale };
    }
    return { x: (screenX - centerX) / scale, z: (screenY - centerY) / scale };
  }

  #drawStatic() {
    const ctx = this.staticCtx;
    const { width, height, portrait, scale, centerX, centerY } = this.layout;
    ctx.clearRect(0, 0, width, height);

    const background = ctx.createRadialGradient(
      width * 0.5,
      height * 0.4,
      10,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.65,
    );
    background.addColorStop(0, '#131516');
    background.addColorStop(0.55, '#090b0b');
    background.addColorStop(1, '#040505');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    const outerWidth = (portrait ? OUTER_WIDTH : OUTER_LENGTH) * scale;
    const outerHeight = (portrait ? OUTER_LENGTH : OUTER_WIDTH) * scale;
    const x0 = centerX - outerWidth / 2;
    const y0 = centerY - outerHeight / 2;
    const radius = Math.max(7, 11 * (scale / 200));

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = Math.max(18, scale * 0.11);
    ctx.shadowOffsetY = Math.max(8, scale * 0.05);
    roundedRect(ctx, x0, y0, outerWidth, outerHeight, radius);
    ctx.fillStyle = '#1a100b';
    ctx.fill();
    ctx.restore();

    const wood = ctx.createLinearGradient(x0, y0, x0 + outerWidth, y0 + outerHeight);
    wood.addColorStop(0, '#7b4f30');
    wood.addColorStop(0.25, '#4d2c1b');
    wood.addColorStop(0.55, '#6b4228');
    wood.addColorStop(0.8, '#3a2115');
    wood.addColorStop(1, '#6c432a');
    roundedRect(ctx, x0, y0, outerWidth, outerHeight, radius);
    ctx.fillStyle = wood;
    ctx.fill();
    ctx.strokeStyle = 'rgba(213, 174, 109, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const feltRect = this.#worldRect(FELT_LEFT, FELT_TOP, FELT_RIGHT, FELT_BOTTOM);
    const feltX = Math.min(feltRect.x1, feltRect.x2);
    const feltY = Math.min(feltRect.y1, feltRect.y2);
    const feltW = Math.abs(feltRect.x2 - feltRect.x1);
    const feltH = Math.abs(feltRect.y2 - feltRect.y1);

    ctx.save();
    roundedRect(ctx, feltX, feltY, feltW, feltH, 4);
    ctx.clip();
    const feltGradient = ctx.createRadialGradient(
      feltX + feltW * 0.48,
      feltY + feltH * 0.42,
      Math.min(feltW, feltH) * 0.08,
      feltX + feltW * 0.5,
      feltY + feltH * 0.5,
      Math.max(feltW, feltH) * 0.72,
    );
    feltGradient.addColorStop(0, '#3f8a61');
    feltGradient.addColorStop(0.55, '#2d6a4a');
    feltGradient.addColorStop(1, '#173d2b');
    ctx.fillStyle = feltGradient;
    ctx.fillRect(feltX, feltY, feltW, feltH);

    // Faint cloth fibres, generated once into the static layer.
    let seed = 8147;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 150; i += 1) {
      const px = feltX + random() * feltW;
      const py = feltY + random() * feltH;
      ctx.fillStyle = `rgba(215, 240, 218, ${0.018 + random() * 0.025})`;
      ctx.fillRect(px, py, 1, 1);
    }

    ctx.strokeStyle = 'rgba(9, 28, 19, 0.26)';
    ctx.lineWidth = 1;
    ctx.strokeRect(feltX + 0.5, feltY + 0.5, feltW - 1, feltH - 1);

    const headString = this.#worldLine(-TABLE.halfLength * 0.5, -TABLE.halfWidth, -TABLE.halfLength * 0.5, TABLE.halfWidth);
    ctx.strokeStyle = 'rgba(223, 235, 220, 0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(headString.x1, headString.y1);
    ctx.lineTo(headString.x2, headString.y2);
    ctx.stroke();

    const footSpot = this.worldToScreen(TABLE.halfLength * 0.5, 0);
    ctx.fillStyle = 'rgba(238, 236, 218, 0.18)';
    ctx.beginPath();
    ctx.arc(footSpot.x, footSpot.y, Math.max(1.2, BALL_RADIUS * scale * 0.42), 0, Math.PI * 2);
    ctx.fill();
    const centerSpot = this.worldToScreen(0, 0);
    ctx.strokeStyle = 'rgba(238, 236, 218, 0.055)';
    ctx.beginPath();
    ctx.arc(centerSpot.x, centerSpot.y, Math.max(8, 0.12 * scale), 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(centerSpot.x, centerSpot.y);
    if (portrait) ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(239, 232, 215, 0.045)';
    ctx.font = `600 ${Math.max(18, Math.min(44, scale * 0.24))}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NOIR', 0, 0);
    ctx.restore();
    ctx.restore();

    // Rail diamonds.
    ctx.fillStyle = 'rgba(213, 174, 109, 0.62)';
    for (let i = 1; i <= 7; i += 1) {
      const x = -TABLE.halfLength + (TABLE.length * i) / 8;
      for (const z of [-TABLE.halfWidth - RAIL_VISUAL * 0.55, TABLE.halfWidth + RAIL_VISUAL * 0.55]) {
        const p = this.worldToScreen(x, z);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, scale * 0.008), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const x of [-TABLE.halfLength - RAIL_VISUAL * 0.55, TABLE.halfLength + RAIL_VISUAL * 0.55]) {
      for (const z of [-TABLE.halfWidth / 2, 0, TABLE.halfWidth / 2]) {
        const p = this.worldToScreen(x, z);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, scale * 0.008), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pockets and rims.
    ctx.save();
    roundedRect(ctx, x0, y0, outerWidth, outerHeight, radius);
    ctx.clip();
    for (const pocket of POCKETS) {
      const p = this.worldToScreen(pocket.x, pocket.z);
      const pocketRadius = Math.max(3.2, pocket.radius * scale * 1.1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, pocketRadius + Math.max(1.4, scale * 0.009), 0, Math.PI * 2);
      ctx.fillStyle = '#8a633c';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, pocketRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#010202';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();

    // Soft inner rail shadow.
    ctx.save();
    roundedRect(ctx, feltX, feltY, feltW, feltH, 4);
    ctx.clip();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = Math.max(3, scale * 0.022);
    ctx.strokeRect(feltX, feltY, feltW, feltH);
    ctx.restore();
  }

  #worldRect(x1, z1, x2, z2) {
    const a = this.worldToScreen(x1, z1);
    const b = this.worldToScreen(x2, z2);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }

  #worldLine(x1, z1, x2, z2) {
    const a = this.worldToScreen(x1, z1);
    const b = this.worldToScreen(x2, z2);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }

  #screenDirection(dx, dz) {
    const { portrait } = this.layout;
    const sx = portrait ? dz : dx;
    const sy = portrait ? -dx : dz;
    const length = Math.hypot(sx, sy) || 1;
    return { x: sx / length, y: sy / length };
  }

  #ballPosition(ball) {
    return ball.mesh?.position ?? ball.position;
  }

  #drawBall(ctx, ball, radius) {
    const definition = this.ballDefs.get(ball.number);
    if (!definition) return;
    const position = this.#ballPosition(ball);
    const point = this.worldToScreen(position.x, position.z);
    const r = Math.max(2.6, radius * this.layout.scale);
    const x = point.x;
    const y = point.y;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x + r * 0.24, y + r * 0.31, r * 1.02, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (ball.number === 0) {
      ctx.fillStyle = '#f1eee4';
    } else if (definition.stripe) {
      ctx.fillStyle = '#f2eee3';
    } else {
      ctx.fillStyle = definition.color;
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.43)';
    ctx.lineWidth = Math.max(0.6, r * 0.07);
    ctx.stroke();

    if (definition.stripe) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r - 0.2, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = definition.color;
      ctx.fillRect(x - r, y - r * 0.44, r * 2, r * 0.88);
      ctx.restore();
    }

    if (ball.number === 0) {
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y + r * 0.16, Math.max(0.7, r * 0.16), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(170, 36, 38, 0.78)';
      ctx.fill();
    } else if (r > 4.2) {
      const labelRadius = r * 0.52;
      ctx.beginPath();
      ctx.arc(x, y, labelRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244, 240, 226, 0.96)';
      ctx.fill();
      ctx.fillStyle = '#17191b';
      ctx.font = `700 ${Math.max(4.5, labelRadius * 1.22)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ball.number), x, y + 0.2);
    }

    ctx.beginPath();
    ctx.arc(x - r * 0.34, y - r * 0.38, Math.max(0.8, r * 0.3), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fill();
    ctx.restore();
  }

  #computeAim(game) {
    const cue = game.cueBall;
    if (!cue?.active) return null;
    const dx = Math.cos(game.aimAngle);
    const dz = Math.sin(game.aimAngle);
    const cuePosition = this.#ballPosition(cue);
    const cueX = cuePosition.x;
    const cueZ = cuePosition.z;
    let hitDistance = Infinity;
    let hitBall = null;
    let ghostX = 0;
    let ghostZ = 0;
    const minBallDistance = BALL_RADIUS * 2;

    for (const ball of game.balls) {
      if (!ball.active || ball === cue) continue;
      const position = this.#ballPosition(ball);
      const ox = position.x - cueX;
      const oz = position.z - cueZ;
      const projection = ox * dx + oz * dz;
      if (projection <= 0) continue;
      const perpendicularSq = ox * ox + oz * oz - projection * projection;
      if (perpendicularSq > minBallDistance * minBallDistance) continue;
      const entry = projection - Math.sqrt(minBallDistance * minBallDistance - perpendicularSq);
      if (entry > 0 && entry < hitDistance) {
        hitDistance = entry;
        hitBall = ball;
        ghostX = cueX + dx * entry;
        ghostZ = cueZ + dz * entry;
      }
    }

    const limitX = TABLE.halfLength - BALL_RADIUS;
    const limitZ = TABLE.halfWidth - BALL_RADIUS;
    let railDistance = Infinity;
    if (dx > 1e-6) railDistance = Math.min(railDistance, (limitX - cueX) / dx);
    if (dx < -1e-6) railDistance = Math.min(railDistance, (-limitX - cueX) / dx);
    if (dz > 1e-6) railDistance = Math.min(railDistance, (limitZ - cueZ) / dz);
    if (dz < -1e-6) railDistance = Math.min(railDistance, (-limitZ - cueZ) / dz);
    const endDistance = Number.isFinite(hitDistance)
      ? Math.min(hitDistance, railDistance)
      : railDistance;

    if (!Number.isFinite(endDistance) || endDistance <= 0) return null;
    return {
      cueX,
      cueZ,
      dx,
      dz,
      endX: cueX + dx * endDistance,
      endZ: cueZ + dz * endDistance,
      hitBall,
      ghostX,
      ghostZ,
    };
  }

  #drawAim(ctx, game, radius) {
    if (!game.guideEnabled || !['aiming', 'charging'].includes(game.phase)) return;
    const aim = this.#computeAim(game);
    if (!aim) return;
    const from = this.worldToScreen(aim.cueX, aim.cueZ);
    const to = this.worldToScreen(aim.endX, aim.endZ);
    const cueRadius = Math.max(2.6, radius * this.layout.scale);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 225, 173, 0.72)';
    ctx.lineWidth = Math.max(1, this.layout.scale * 0.008);
    ctx.setLineDash([Math.max(3, cueRadius * 0.7), Math.max(4, cueRadius * 0.75)]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (aim.hitBall) {
      const ghost = this.worldToScreen(aim.ghostX, aim.ghostZ);
      ctx.beginPath();
      ctx.arc(ghost.x, ghost.y, cueRadius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(236, 242, 228, 0.52)';
      ctx.lineWidth = Math.max(0.8, cueRadius * 0.12);
      ctx.stroke();
      ctx.fillStyle = 'rgba(235, 242, 228, 0.07)';
      ctx.fill();

      const hitPosition = this.#ballPosition(aim.hitBall);
      const object = this.worldToScreen(hitPosition.x, hitPosition.z);
      const length = Math.min(0.34, Math.hypot(
        hitPosition.x - aim.ghostX,
        hitPosition.z - aim.ghostZ,
      ) + 0.18);
      const nx = (hitPosition.x - aim.ghostX) / (BALL_RADIUS * 2);
      const nz = (hitPosition.z - aim.ghostZ) / (BALL_RADIUS * 2);
      const dir = this.#screenDirection(nx, nz);
      ctx.strokeStyle = 'rgba(184, 215, 193, 0.42)';
      ctx.lineWidth = Math.max(0.8, this.layout.scale * 0.007);
      ctx.setLineDash([Math.max(2, cueRadius * 0.5), Math.max(3, cueRadius * 0.5)]);
      ctx.beginPath();
      ctx.moveTo(object.x, object.y);
      ctx.lineTo(object.x + dir.x * length * this.layout.scale, object.y + dir.y * length * this.layout.scale);
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawCue(ctx, game, radius) {
    if (!['aiming', 'charging'].includes(game.phase)) return;
    if (!game.cueBall?.active) return;
    const cuePosition = this.#ballPosition(game.cueBall);
    const point = this.worldToScreen(cuePosition.x, cuePosition.z);
    const direction = this.#screenDirection(Math.cos(game.aimAngle), Math.sin(game.aimAngle));
    const pull = game.phase === 'charging' ? game.power * 0.22 : 0.018;
    const gap = (BALL_RADIUS + 0.018 + pull) * this.layout.scale;
    const cueLength = Math.max(82, Math.min(210, this.layout.scale * 0.95));
    const startX = point.x - direction.x * gap;
    const startY = point.y - direction.y * gap;
    const endX = startX - direction.x * cueLength;
    const endY = startY - direction.y * cueLength;
    const width = Math.max(2.2, this.layout.scale * 0.014);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.lineWidth = width + 1.8;
    ctx.beginPath();
    ctx.moveTo(startX + 1.4, startY + 2);
    ctx.lineTo(endX + 1.4, endY + 2);
    ctx.stroke();

    const gradient = ctx.createLinearGradient(startX, startY, endX, endY);
    gradient.addColorStop(0, '#f0d4a1');
    gradient.addColorStop(0.06, '#b37b46');
    gradient.addColorStop(0.4, '#7b4b2d');
    gradient.addColorStop(0.72, '#3f2119');
    gradient.addColorStop(1, '#1b0d0a');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(244, 234, 215, 0.82)';
    ctx.lineWidth = Math.max(1, width * 0.32);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX - direction.x * width * 1.6, startY - direction.y * width * 1.6);
    ctx.stroke();

    ctx.fillStyle = 'rgba(213, 174, 109, 0.8)';
    ctx.beginPath();
    ctx.arc(endX, endY, Math.max(1.2, width * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const halo = ctx.createRadialGradient(point.x, point.y, radius * this.layout.scale * 0.8, point.x, point.y, radius * this.layout.scale * 2.6);
    halo.addColorStop(0, 'rgba(255, 224, 174, 0.12)');
    halo.addColorStop(1, 'rgba(255, 224, 174, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius * this.layout.scale * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawHandGhost(ctx, game, radius) {
    if (game.phase !== 'ballInHand' || !game.handPlacement) return;
    const point = this.worldToScreen(game.handPlacement.x, game.handPlacement.z);
    const r = Math.max(2.6, radius * this.layout.scale);
    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    ctx.arc(point.x, point.y, r, 0, Math.PI * 2);
    ctx.fillStyle = game.handPlacement.valid ? '#f1eee4' : '#d77762';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = game.handPlacement.valid ? 'rgba(255, 224, 174, 0.9)' : 'rgba(215, 119, 98, 0.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(point.x, point.y, r * 1.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  render(game) {
    const ctx = this.ctx;
    if (!this.layout) return;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.drawImage(
      this.staticCanvas,
      0,
      0,
      this.staticCanvas.width,
      this.staticCanvas.height,
      0,
      0,
      this.width,
      this.height,
    );

    if (!game?.balls) return;
    const radius = BALL_RADIUS;
    this.#drawAim(ctx, game, radius);

    for (const ball of game.balls) {
      if (!ball.active || !ball.mesh?.visible) continue;
      this.#drawBall(ctx, ball, radius);
    }

    this.#drawHandGhost(ctx, game, radius);
    this.#drawCue(ctx, game, radius);
  }
}
