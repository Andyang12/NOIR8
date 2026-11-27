import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BALL_DEFS, BALL_RADIUS, RACK_LAYOUT, TABLE, CUE_START } from '../src/game/constants.js';
import { PoolPhysics, createPhysicsBall } from '../src/game/physics.js';

const Y = TABLE.surfaceY + BALL_RADIUS;

function buildRack() {
  const balls = [];
  for (const definition of BALL_DEFS) {
    const position = new THREE.Vector3(0, Y, 0);
    const ball = createPhysicsBall(definition, position);
    ball.quaternion.setFromEuler(
      new THREE.Euler(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      ),
    );
    balls.push(ball);
  }

  balls[0].position.set(CUE_START.x, Y, CUE_START.z);

  const spacing = BALL_RADIUS * 2 + 0.00055;
  const rowGap = spacing * Math.sqrt(3) / 2;
  const apexX = TABLE.halfLength * 0.5;
  const byNumber = new Map(balls.map((ball) => [ball.number, ball]));

  RACK_LAYOUT.forEach((row, rowIndex) => {
    row.forEach((number, index) => {
      byNumber.get(number).position.set(
        apexX + rowIndex * rowGap,
        Y,
        (index - rowIndex / 2) * spacing,
      );
    });
  });
  return balls;
}

function simulateUntilStopped(physics, maxSeconds = 30) {
  const dt = 1 / 360;
  let elapsed = 0;
  while (!physics.allStopped() && elapsed < maxSeconds) {
    physics.step(dt);
    elapsed += dt;
  }
  assert.ok(elapsed < maxSeconds, `simulation did not settle: ${elapsed}s`);
  return elapsed;
}

{
  const balls = buildRack();
  const physics = new PoolPhysics(balls);
  physics.strike(balls[0], {
    power: 1,
    direction: new THREE.Vector3(1, 0, 0),
    spinX: 0,
    spinY: 0.2,
  });
  let pocketed = [];
  const dt = 1 / 360;
  let elapsed = 0;
  let maxX = -Infinity;
  let maxYDeviation = 0;
  let nan = false;

  while (!physics.allStopped() && elapsed < 30) {
    const events = physics.step(dt);
    for (const event of events) {
      if (event.type === 'pot') pocketed.push(event.ballId);
    }
    for (const ball of balls) {
      if (!Number.isFinite(ball.position.x) || !Number.isFinite(ball.position.z)) nan = true;
      if (ball.active) {
        maxX = Math.max(maxX, Math.abs(ball.position.x));
        maxYDeviation = Math.max(
          maxYDeviation,
          Math.abs(ball.position.y - Y),
          Math.abs(ball.velocity.y),
        );
      }
    }
    elapsed += dt;
  }

  assert.equal(nan, false, 'NaN detected');
  assert.ok(elapsed < 30, `break shot did not settle (${elapsed}s)`);
  assert.ok(maxX <= TABLE.halfLength + 0.001, 'ball escaped the table');
  assert.ok(maxYDeviation < 1e-9, `ball left the table plane: ${maxYDeviation}`);
  assert.ok(balls.slice(1).some((ball) => ball.position.distanceTo(new THREE.Vector3(0, Y, 0)) > 0.2), 'rack did not scatter');
  console.log(`break settled in ${elapsed.toFixed(2)}s; pocketed: [${pocketed.join(', ')}]`);

  for (let i = 0; i < balls.length; i += 1) {
    for (let j = i + 1; j < balls.length; j += 1) {
      if (!balls[i].active || !balls[j].active) continue;
      const d = Math.hypot(balls[i].position.x - balls[j].position.x, balls[i].position.z - balls[j].position.z);
      assert.ok(d > BALL_RADIUS * 2 - 0.0005, `balls overlap after settle: ${d}`);
    }
  }
}

function straightShot(spinY) {
  const balls = [];
  for (const definition of BALL_DEFS.slice(0, 3)) {
    const ball = createPhysicsBall(definition, new THREE.Vector3(0, Y, 0));
    balls.push(ball);
  }
  const physics = new PoolPhysics(balls);
  balls[0].position.set(-0.32, Y, 0);
  balls[1].position.set(0, Y, 0);
  balls[2].position.set(0.78, Y, 0.55);
  physics.strike(balls[0], {
    power: 0.2,
    direction: new THREE.Vector3(1, 0, 0),
    spinX: 0,
    spinY,
  });
  simulateUntilStopped(physics);
  return { cueX: balls[0].position.x, objectX: balls[1].position.x };
}

const center = straightShot(0);
const draw = straightShot(-1);
const follow = straightShot(1);
console.log('center:', center, 'draw:', draw, 'follow:', follow);
assert.ok(draw.cueX < center.cueX, 'backspin did not draw the cue ball back');
assert.ok(follow.cueX > center.cueX, 'topspin did not follow through');

{
  const ball = createPhysicsBall(BALL_DEFS[0], new THREE.Vector3(-0.55, Y, 0));
  const physics = new PoolPhysics([ball]);
  physics.strike(ball, {
    power: 0.95,
    direction: new THREE.Vector3(1, 0, 0.42),
    spinX: 1,
    spinY: 0.35,
  });

  let maxYDeviation = 0;
  const dt = 1 / 360;
  for (let step = 0; step < 360 * 12; step += 1) {
    physics.step(dt);
    if (!ball.active) break;
    maxYDeviation = Math.max(
      maxYDeviation,
      Math.abs(ball.position.y - Y),
      Math.abs(ball.velocity.y),
    );
  }
  assert.ok(maxYDeviation < 1e-9, `side-spin cushions lifted the ball: ${maxYDeviation}`);
  console.log('rail bounce stays planar');
}

console.log('physics tests passed');
