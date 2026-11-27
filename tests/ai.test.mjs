import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_LEVELS, chooseAIShot } from '../src/game/ai.js';
import { POCKETS } from '../src/game/constants.js';

function makeBall(number, x, z, active = true) {
  return {
    id: number,
    number,
    active,
    position: { x, z },
  };
}

function makeGame({ group = 'stripes', potted = [], shotCount = 2, current = 1 } = {}) {
  const cue = makeBall(0, -0.72, 0.08);
  const targets = [
    makeBall(1, -0.3, 0.1),
    makeBall(2, 0.35, -0.25),
    makeBall(9, 0.18, 0.02),
    makeBall(10, 0.5, 0.2),
    makeBall(8, 0.62, -0.1),
  ].filter((ball) => !potted.includes(ball.number));
  const balls = [cue, ...targets];
  return {
    mode: 'ai',
    current,
    shotCount,
    aimAngle: 0,
    pottedIds: new Set(potted),
    cueBall: cue,
    balls,
    players: [
      { name: '你', group: group === 'solids' ? 'stripes' : 'solids' },
      { name: 'AI', group },
    ],
    ballByNumber: new Map(balls.map((ball) => [ball.number, ball])),
  };
}

test('all three AI levels return a legal, finite shot', () => {
  for (const level of Object.keys(AI_LEVELS)) {
    const game = makeGame();
    for (let i = 0; i < 30; i += 1) {
      const shot = chooseAIShot(game, level);
      assert.ok(shot);
      assert.ok(Number.isFinite(shot.angle));
      assert.ok(shot.power >= 0.2 && shot.power <= 1);
      assert.ok([0, 9, 10].includes(shot.targetNumber));
      assert.ok(shot.spin);
    }
  }
});

test('open table excludes the eight ball, cleared group targets the eight', () => {
  const open = makeGame({ group: null });
  open.players[1].group = null;
  for (const level of Object.keys(AI_LEVELS)) {
    for (let i = 0; i < 20; i += 1) {
      const shot = chooseAIShot(open, level);
      assert.notEqual(shot.targetNumber, 8);
    }
  }

  const cleared = makeGame({
    group: 'stripes',
    potted: [9, 10, 11, 12, 13, 14, 15],
  });
  const shot = chooseAIShot(cleared, 'hard');
  assert.equal(shot.targetNumber, 8);
});

test('AI break aims at the rack', () => {
  const game = makeGame({ shotCount: 0 });
  const shot = chooseAIShot(game, 'medium');
  assert.equal(shot.targetNumber, 1);
  assert.ok(shot.power > 0.5);
});

test('difficulty increases accuracy in a stable order', () => {
  assert.ok(AI_LEVELS.easy.aimError > AI_LEVELS.medium.aimError);
  assert.ok(AI_LEVELS.medium.aimError > AI_LEVELS.hard.aimError);
  assert.ok(AI_LEVELS.easy.powerError > AI_LEVELS.hard.powerError);
});

test('pocket openings were tightened', () => {
  const corner = POCKETS.filter((pocket) => pocket.type === 'corner');
  const side = POCKETS.filter((pocket) => pocket.type === 'side');
  assert.equal(corner.length, 4);
  assert.equal(side.length, 2);
  for (const pocket of corner) assert.equal(pocket.radius, 0.053);
  for (const pocket of side) assert.equal(pocket.radius, 0.049);
});
