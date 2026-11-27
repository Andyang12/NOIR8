import * as THREE from 'three';
import { BALL_RADIUS, POCKETS, TABLE, clamp } from './constants.js';

const GRAVITY = 9.81;
const SLIDE_FRICTION = 0.195;
const ROLL_FRICTION = 0.026;
const CUSHION_RESTITUTION = 0.76;
const BALL_RESTITUTION = 0.945;
const CUSHION_FRICTION = 0.17;
const BALL_FRICTION = 0.055;
const SIDE_SPIN_DECAY = 2.25;
const STOP_SPEED = 0.014;
const MAX_SPEED = 9.5;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _v6 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _contact = new THREE.Vector3();

function nearZero(value, epsilon = 1e-7) {
  return Math.abs(value) < epsilon;
}

function avoidZero(value) {
  return nearZero(value) ? 1e-7 : value;
}

export class PoolPhysics {
  constructor(balls) {
    this.balls = balls;
    this.events = [];
    this.time = 0;
  }

  setBalls(balls) {
    this.balls = balls;
    this.time = 0;
  }

  resetShot() {
    this.events.length = 0;
  }

  strike(cueBall, { power, direction, spinX = 0, spinY = 0 }) {
    const speed = 0.75 + Math.pow(clamp(power, 0.02, 1), 0.92) * 7.35;
    const dir = _v1.set(direction.x, 0, direction.z).normalize();
    cueBall.velocity.copy(dir).multiplyScalar(speed);

    const rollingScale = speed / BALL_RADIUS;
    const topAxis = _v2.set(dir.z, 0, -dir.x);
    const topSpin = clamp(spinY, -1, 1);
    const sideSpin = clamp(spinX, -1, 1);

    cueBall.angularVelocity
      .copy(topAxis)
      .multiplyScalar(rollingScale * topSpin * 1.85);
    cueBall.angularVelocity.y = rollingScale * sideSpin * 1.12;
    cueBall.angularVelocity.clampLength(0, 700);
    cueBall.active = true;

    return speed;
  }

  step(dt) {
    this.events.length = 0;
    this.time += dt;

    for (const ball of this.balls) {
      if (!ball.active) continue;
      this.#integrateBall(ball, dt);
    }

    for (let pass = 0; pass < 2; pass += 1) {
      this.#resolveBallCollisions(pass === 0);
    }

    for (const ball of this.balls) {
      if (!ball.active) continue;
      this.#resolveTables(ball);
      this.#checkPockets(ball);
      this.#settleBall(ball);
      this.#keepOnTablePlane(ball);
    }

    return this.events;
  }

  #integrateBall(ball, dt) {
    const speed = ball.velocity.length();
    if (speed > MAX_SPEED) {
      ball.velocity.multiplyScalar(MAX_SPEED / speed);
    }

    const radiusVector = _v1.set(0, -BALL_RADIUS, 0);
    const contactVelocity = _v2
      .copy(ball.angularVelocity)
      .cross(radiusVector)
      .add(ball.velocity);
    const slip = contactVelocity.length();
    const spinLength = ball.angularVelocity.length();

    if (slip > 0.0035) {
      const slipDir = contactVelocity.multiplyScalar(1 / slip);
      const frictionLimit = SLIDE_FRICTION * GRAVITY * dt;
      const impulseToGrip = slip / 3.5;
      const frictionImpulse = Math.min(frictionLimit, impulseToGrip);

      ball.velocity.addScaledVector(slipDir, -frictionImpulse);

      const angularAccel = _v3
        .copy(radiusVector)
        .cross(slipDir)
        .multiplyScalar(-frictionImpulse / (0.4 * BALL_RADIUS * BALL_RADIUS));
      ball.angularVelocity.add(angularAccel);
    } else {
      ball.angularVelocity.x = ball.velocity.z / BALL_RADIUS;
      ball.angularVelocity.z = -ball.velocity.x / BALL_RADIUS;

      const rollingSpeed = ball.velocity.length();
      if (rollingSpeed > 0) {
        const resistance = ROLL_FRICTION * GRAVITY + 0.014 * rollingSpeed * rollingSpeed;
        const newSpeed = Math.max(0, rollingSpeed - resistance * dt);
        ball.velocity.multiplyScalar(newSpeed / rollingSpeed);
      }
    }

    if (spinLength > 0.001) {
      ball.angularVelocity.y *= Math.exp(-SIDE_SPIN_DECAY * dt);
      ball.angularVelocity.clampLength(0, 720);
    }

    // The simulation is strictly planar. Cushion and ball friction use
    // contact tangents that can acquire a tiny vertical component when the
    // ball has side spin; without this guard that component accumulates and
    // makes balls climb after every bounce.
    ball.velocity.y = 0;
    ball.position.y = ball.planeY;

    ball.position.addScaledVector(ball.velocity, dt);

    const angularSpeed = ball.angularVelocity.length();
    if (angularSpeed > 0.0001) {
      _axis.copy(ball.angularVelocity).multiplyScalar(1 / angularSpeed);
      _q1.setFromAxisAngle(_axis, angularSpeed * dt);
      ball.quaternion.premultiply(_q1).normalize();
    }
  }

  #resolveBallCollisions(recordEvents) {
    const balls = this.balls;
    for (let i = 0; i < balls.length; i += 1) {
      const a = balls[i];
      if (!a.active) continue;
      for (let j = i + 1; j < balls.length; j += 1) {
        const b = balls[j];
        if (!b.active) continue;

        const delta = _v1.copy(b.position).sub(a.position);
        const distanceSq = delta.x * delta.x + delta.z * delta.z;
        const minDistance = BALL_RADIUS * 2;
        if (distanceSq >= minDistance * minDistance || distanceSq < 1e-12) continue;

        const distance = Math.sqrt(distanceSq);
        const normal = _v2.set(delta.x / distance, 0, delta.z / distance);
        const overlap = minDistance - distance;
        a.position.addScaledVector(normal, -overlap * 0.5);
        b.position.addScaledVector(normal, overlap * 0.5);

        const relativeVelocity = _v3.copy(b.velocity).sub(a.velocity);
        const normalSpeed = relativeVelocity.dot(normal);
        if (normalSpeed >= -0.0001) continue;

        const normalImpulse = (-(1 + BALL_RESTITUTION) * normalSpeed) / 2;
        a.velocity.addScaledVector(normal, -normalImpulse);
        b.velocity.addScaledVector(normal, normalImpulse);

        const surfaceA = _v4
          .copy(a.angularVelocity)
          .cross(_v5.copy(normal).multiplyScalar(BALL_RADIUS))
          .add(a.velocity);
        const surfaceB = _v6
          .copy(b.angularVelocity)
          .cross(_v5.copy(normal).multiplyScalar(-BALL_RADIUS))
          .add(b.velocity);
        const relativeSurface = _v5.copy(surfaceB).sub(surfaceA);
        const normalComponent = relativeSurface.dot(normal);
        const tangent = relativeSurface.addScaledVector(normal, -normalComponent);
        tangent.y = 0;
        const tangentSpeed = tangent.length();

        if (tangentSpeed > 1e-5) {
          const frictionImpulse = Math.min(
            BALL_FRICTION * normalImpulse,
            tangentSpeed / 7,
          );
          tangent.multiplyScalar(-frictionImpulse / tangentSpeed);
          a.velocity.addScaledVector(tangent, -1);
          b.velocity.addScaledVector(tangent, 1);

          const rotationalScale = 1 / (0.4 * BALL_RADIUS * BALL_RADIUS);
          a.angularVelocity.addScaledVector(
            _v4.copy(normal).multiplyScalar(BALL_RADIUS).cross(tangent),
            -rotationalScale,
          );
          b.angularVelocity.addScaledVector(
            _v4.copy(normal).multiplyScalar(-BALL_RADIUS).cross(tangent),
            rotationalScale,
          );
          a.velocity.y = 0;
          b.velocity.y = 0;
        }

        if (recordEvents && Math.abs(normalSpeed) > 0.075) {
          this.events.push({
            type: 'ball',
            speed: Math.abs(normalSpeed),
            a: a.id,
            b: b.id,
            position: _v4
              .copy(a.position)
              .addScaledVector(normal, BALL_RADIUS)
              .clone(),
          });
        }
      }
    }
  }

  #resolveTables(ball) {
    const innerX = TABLE.halfLength - BALL_RADIUS;
    const innerZ = TABLE.halfWidth - BALL_RADIUS;

    if (ball.position.x < -innerX) {
      ball.position.x = -innerX;
      if (ball.velocity.x < 0) {
        this.#bounceCushion(ball, _v1.set(1, 0, 0));
      }
    } else if (ball.position.x > innerX) {
      ball.position.x = innerX;
      if (ball.velocity.x > 0) {
        this.#bounceCushion(ball, _v1.set(-1, 0, 0));
      }
    }

    if (ball.position.z < -innerZ) {
      ball.position.z = -innerZ;
      if (ball.velocity.z < 0) {
        this.#bounceCushion(ball, _v1.set(0, 0, 1));
      }
    } else if (ball.position.z > innerZ) {
      ball.position.z = innerZ;
      if (ball.velocity.z > 0) {
        this.#bounceCushion(ball, _v1.set(0, 0, -1));
      }
    }
  }

  #bounceCushion(ball, inwardNormal) {
    const normal = _v1.copy(inwardNormal);
    const normalSpeed = ball.velocity.dot(normal);
    if (normalSpeed >= 0) return;

    const normalImpulse = -(1 + CUSHION_RESTITUTION) * normalSpeed;
    ball.velocity.addScaledVector(normal, normalImpulse);

    const contactVector = _v2.copy(normal).multiplyScalar(-BALL_RADIUS);
    const surfaceVelocity = _v3
      .copy(ball.angularVelocity)
      .cross(contactVector)
      .add(ball.velocity);
    const normalSurface = surfaceVelocity.dot(normal);
    const tangent = _v4
      .copy(surfaceVelocity)
      .addScaledVector(normal, -normalSurface);
    tangent.y = 0;
    const tangentSpeed = tangent.length();

    if (tangentSpeed > 1e-5) {
      const frictionImpulse = Math.min(
        CUSHION_FRICTION * normalImpulse,
        tangentSpeed / 3.5,
      );
      tangent.multiplyScalar(-frictionImpulse / tangentSpeed);
      ball.velocity.add(tangent);

      const rotationalScale = 1 / (0.4 * BALL_RADIUS * BALL_RADIUS);
      ball.angularVelocity.addScaledVector(
        _v5.copy(contactVector).cross(tangent),
        rotationalScale,
      );
      ball.velocity.y = 0;
    }

    if (-normalSpeed > 0.04) {
      this.events.push({
        type: 'rail',
        speed: -normalSpeed,
        position: _v5.copy(ball.position).addScaledVector(normal, -BALL_RADIUS).clone(),
      });
    }
  }

  #checkPockets(ball) {
    for (let index = 0; index < POCKETS.length; index += 1) {
      const pocket = POCKETS[index];
      const dx = ball.position.x - pocket.x;
      const dz = ball.position.z - pocket.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq <= pocket.radius * pocket.radius) {
        this.#potBall(ball, pocket, index);
        return;
      }
    }

    const escapeLimit = 0.14;
    if (
      Math.abs(ball.position.x) > TABLE.halfLength + escapeLimit ||
      Math.abs(ball.position.z) > TABLE.halfWidth + escapeLimit
    ) {
      let nearest = POCKETS[0];
      let nearestDistance = Infinity;
      for (const pocket of POCKETS) {
        const d = Math.hypot(ball.position.x - pocket.x, ball.position.z - pocket.z);
        if (d < nearestDistance) {
          nearestDistance = d;
          nearest = pocket;
        }
      }
      this.#potBall(ball, nearest, POCKETS.indexOf(nearest));
    }
  }

  #potBall(ball, pocket, pocketIndex) {
    if (!ball.active) return;
    ball.active = false;
    ball.potted = true;
    ball.velocity.set(0, 0, 0);
    ball.angularVelocity.set(0, 0, 0);
    this.events.push({
      type: 'pot',
      ballId: ball.id,
      pocketIndex,
      pocket,
      position: ball.position.clone(),
    });
  }

  #settleBall(ball) {
    const speed = ball.velocity.length();
    const horizontalSpin = Math.hypot(ball.angularVelocity.x, ball.angularVelocity.z);
    if (speed < STOP_SPEED && horizontalSpin < 1.1) {
      ball.velocity.set(0, 0, 0);
      ball.angularVelocity.set(0, 0, 0);
    } else if (speed < STOP_SPEED * 0.35) {
      ball.velocity.set(0, 0, 0);
    }
  }

  #keepOnTablePlane(ball) {
    ball.velocity.y = 0;
    if (Number.isFinite(ball.planeY)) {
      ball.position.y = ball.planeY;
    }
  }

  allStopped() {
    for (const ball of this.balls) {
      if (!ball.active) continue;
      if (ball.velocity.lengthSq() > 0.00035) return false;
      if (ball.angularVelocity.lengthSq() > 2.25) return false;
    }
    return true;
  }

  stopAll() {
    for (const ball of this.balls) {
      if (!ball.active) continue;
      ball.velocity.set(0, 0, 0);
      ball.angularVelocity.set(0, 0, 0);
    }
  }

  getMovingEnergy() {
    let energy = 0;
    for (const ball of this.balls) {
      if (!ball.active) continue;
      energy += ball.velocity.lengthSq();
    }
    return energy;
  }
}

export function createPhysicsBall(definition, position) {
  return {
    id: definition.id,
    number: definition.number,
    group: definition.number >= 1 && definition.number <= 7
      ? 'solids'
      : definition.number >= 9 && definition.number <= 15
        ? 'stripes'
        : 'eight',
    position: position.clone(),
    velocity: new THREE.Vector3(),
    angularVelocity: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    planeY: position.y,
    active: true,
    potted: false,
  };
}

export function distanceToCushion(position) {
  return Math.min(
    Math.abs(TABLE.halfLength - Math.abs(position.x)),
    Math.abs(TABLE.halfWidth - Math.abs(position.z)),
  );
}
