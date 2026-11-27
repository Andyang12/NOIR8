import {
  BALL_RADIUS,
  POCKETS,
  TABLE,
  clamp,
} from './constants.js';

export const AI_LEVELS = Object.freeze({
  easy: {
    id: 'easy',
    label: '入门',
    english: 'ROOKIE',
    thinkTime: 1000,
    aimError: 0.052,
    powerError: 0.16,
    pocketNoise: 0.62,
    choiceRange: 3,
    scratchPenalty: 0.08,
    minCut: 0.28,
    description: '会找球，但角度和力度不稳定，经常留下机会。',
  },
  medium: {
    id: 'medium',
    label: '进阶',
    english: 'REGULAR',
    thinkTime: 1300,
    aimError: 0.016,
    powerError: 0.065,
    pocketNoise: 0.2,
    choiceRange: 2,
    scratchPenalty: 0.65,
    minCut: 0.2,
    description: '会计算袋口和大致力度，能连续进球，也会失误。',
  },
  hard: {
    id: 'hard',
    label: '职业',
    english: 'PRO',
    thinkTime: 1600,
    aimError: 0.004,
    powerError: 0.025,
    pocketNoise: 0.035,
    choiceRange: 1,
    scratchPenalty: 1.7,
    minCut: 0.13,
    description: '优先选择最佳袋口、规避白球落袋，准度很高。',
  },
});

function distanceToSegment(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-9) return Math.hypot(px - x1, pz - z1);
  const t = clamp(((px - x1) * dx + (pz - z1) * dz) / lengthSq, 0, 1);
  return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
}

function pathClear(game, fromX, fromZ, toX, toZ, ignoreIds, clearance = BALL_RADIUS * 2 + 0.006) {
  for (const ball of game.balls) {
    if (!ball.active || ignoreIds.has(ball.number)) continue;
    if (distanceToSegment(ball.position.x, ball.position.z, fromX, fromZ, toX, toZ) < clearance) {
      return false;
    }
  }
  return true;
}

function legalTargets(game) {
  const player = game.players[game.current];
  if (!player) return [];
  const group = player.group;
  let numbers;

  if (group === 'solids' || group === 'stripes') {
    const owned = group === 'solids'
      ? [1, 2, 3, 4, 5, 6, 7]
      : [9, 10, 11, 12, 13, 14, 15];
    numbers = owned.filter((number) => !game.pottedIds.has(number));
    if (!numbers.length) numbers = [8];
  } else {
    numbers = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  }

  return game.balls.filter((ball) => ball.active && numbers.includes(ball.number));
}

function nearestLegalTarget(game, targets) {
  let best = targets[0];
  let bestDistance = Infinity;
  for (const target of targets) {
    const distance = Math.hypot(
      target.position.x - game.cueBall.position.x,
      target.position.z - game.cueBall.position.z,
    );
    if (distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
}

function buildCandidates(game, targets, level) {
  const cue = game.cueBall;
  const candidates = [];

  for (const target of targets) {
    for (const pocket of POCKETS) {
      const pocketDx = pocket.x - target.position.x;
      const pocketDz = pocket.z - target.position.z;
      const pocketDistance = Math.hypot(pocketDx, pocketDz);
      if (pocketDistance < 1e-5) continue;
      const targetDirX = pocketDx / pocketDistance;
      const targetDirZ = pocketDz / pocketDistance;

      const ghostX = target.position.x - targetDirX * BALL_RADIUS * 2;
      const ghostZ = target.position.z - targetDirZ * BALL_RADIUS * 2;
      if (
        Math.abs(ghostX) > TABLE.halfLength - BALL_RADIUS * 1.02
        || Math.abs(ghostZ) > TABLE.halfWidth - BALL_RADIUS * 1.02
      ) {
        continue;
      }

      const cueDx = ghostX - cue.position.x;
      const cueDz = ghostZ - cue.position.z;
      const cueDistance = Math.hypot(cueDx, cueDz);
      if (cueDistance < BALL_RADIUS * 2.05) continue;
      const cueDirX = cueDx / cueDistance;
      const cueDirZ = cueDz / cueDistance;

      const cutDot = cueDirX * targetDirX + cueDirZ * targetDirZ;
      if (cutDot < level.minCut) continue;

      if (!pathClear(
        game,
        cue.position.x,
        cue.position.z,
        ghostX,
        ghostZ,
        new Set([0, target.number]),
      )) {
        continue;
      }
      if (!pathClear(
        game,
        target.position.x,
        target.position.z,
        pocket.x,
        pocket.z,
        new Set([target.number, 0]),
        BALL_RADIUS * 2 + 0.002,
      )) {
        continue;
      }

      // Approximate the cue-ball tangent after a stun collision and penalize
      // routes that send it straight at a pocket.
      let tangentX = cueDirX - targetDirX * cutDot;
      let tangentZ = cueDirZ - targetDirZ * cutDot;
      const tangentLength = Math.hypot(tangentX, tangentZ);
      if (tangentLength > 1e-5) {
        tangentX /= tangentLength;
        tangentZ /= tangentLength;
      }
      let scratch = 0;
      for (const otherPocket of POCKETS) {
        const toPocketX = otherPocket.x - ghostX;
        const toPocketZ = otherPocket.z - ghostZ;
        const projection = toPocketX * tangentX + toPocketZ * tangentZ;
        if (projection <= 0.03) continue;
        const perpendicular = Math.abs(toPocketX * tangentZ - toPocketZ * tangentX);
        if (perpendicular < otherPocket.radius + BALL_RADIUS * 0.7) scratch = 1;
      }

      const cutPenalty = (1 - cutDot) * 2.2;
      const score = pocketDistance
        + cueDistance * 0.18
        + cutPenalty
        + scratch * level.scratchPenalty
        + (Math.random() * 2 - 1) * level.pocketNoise;

      candidates.push({
        target,
        pocket,
        score,
        cutDot,
        cueDistance,
        pocketDistance,
        ghostX,
        ghostZ,
      });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates;
}

function breakShot(game, level) {
  const apex = game.ballByNumber.get(1)
    ?? game.balls.find((ball) => ball.active && ball.number !== 0);
  if (!apex) return null;
  const cue = game.cueBall;
  const angle = Math.atan2(
    apex.position.z - cue.position.z,
    apex.position.x - cue.position.x,
  ) + (Math.random() * 2 - 1) * level.aimError * 0.35;
  return {
    angle,
    power: clamp(0.9 + (Math.random() * 2 - 1) * level.powerError * 0.4, 0.55, 1),
    spin: { x: 0, y: 0 },
    reason: '开球',
    targetNumber: apex.number,
    pocket: null,
  };
}

export function chooseAIShot(game, difficulty = 'medium') {
  const level = AI_LEVELS[difficulty] ?? AI_LEVELS.medium;
  const cue = game.cueBall;
  if (!cue?.active) return null;
  if (game.shotCount === 0) {
    const opening = breakShot(game, level);
    if (opening) return opening;
  }

  const targets = legalTargets(game);
  if (!targets.length) {
    return {
      angle: game.aimAngle,
      power: 0.3,
      spin: { x: 0, y: 0 },
      reason: '没有合法目标',
      targetNumber: null,
      pocket: null,
    };
  }

  const candidates = buildCandidates(game, targets, level);
  if (!candidates.length) {
    const target = nearestLegalTarget(game, targets);
    const angle = Math.atan2(
      target.position.z - cue.position.z,
      target.position.x - cue.position.x,
    ) + (Math.random() * 2 - 1) * level.aimError;
    return {
      angle,
      power: clamp(0.3 + Math.random() * level.powerError, 0.24, 0.6),
      spin: { x: 0, y: 0 },
      reason: '安全球',
      targetNumber: target.number,
      pocket: null,
    };
  }

  const pickCount = Math.min(level.choiceRange, candidates.length);
  const picked = candidates[Math.floor(Math.random() * pickCount)];
  const angle = Math.atan2(
    picked.ghostZ - cue.position.z,
    picked.ghostX - cue.position.x,
  ) + (Math.random() * 2 - 1) * level.aimError;
  const power = clamp(
    0.31
      + picked.pocketDistance * 0.22
      + picked.cueDistance * 0.055
      + (1 - picked.cutDot) * 0.12
      + (Math.random() * 2 - 1) * level.powerError,
    0.22,
    0.96,
  );

  return {
    angle,
    power,
    spin: { x: 0, y: 0 },
    reason: `瞄准 ${picked.target.number} 号球`,
    targetNumber: picked.target.number,
    pocket: { x: picked.pocket.x, z: picked.pocket.z },
  };
}
