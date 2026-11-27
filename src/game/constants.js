export const BALL_RADIUS = 0.028575;
export const BALL_DIAMETER = BALL_RADIUS * 2;
export const BALL_MASS = 0.17;

export const TABLE = Object.freeze({
  length: 2.54,
  width: 1.27,
  halfLength: 1.27,
  halfWidth: 0.635,
  surfaceY: 0.78,
  railWidth: 0.105,
  railHeight: 0.052,
  cushionHeight: 0.038,
  cabinetHeight: 0.16,
  legHeight: 0.6,
});

export const POCKETS = Object.freeze([
  { x: -TABLE.halfLength, z: -TABLE.halfWidth, radius: 0.053, type: 'corner' },
  { x: TABLE.halfLength, z: -TABLE.halfWidth, radius: 0.053, type: 'corner' },
  { x: -TABLE.halfLength, z: TABLE.halfWidth, radius: 0.053, type: 'corner' },
  { x: TABLE.halfLength, z: TABLE.halfWidth, radius: 0.053, type: 'corner' },
  { x: 0, z: -TABLE.halfWidth, radius: 0.049, type: 'side' },
  { x: 0, z: TABLE.halfWidth, radius: 0.049, type: 'side' },
]);

export const BALL_DEFS = Object.freeze([
  { id: 0, number: 0, color: '#f4f1e8', stripe: false, name: '白球' },
  { id: 1, number: 1, color: '#efb51e', stripe: false, name: '1 号球' },
  { id: 2, number: 2, color: '#17549d', stripe: false, name: '2 号球' },
  { id: 3, number: 3, color: '#c5302b', stripe: false, name: '3 号球' },
  { id: 4, number: 4, color: '#62388c', stripe: false, name: '4 号球' },
  { id: 5, number: 5, color: '#d36b1f', stripe: false, name: '5 号球' },
  { id: 6, number: 6, color: '#1b6b48', stripe: false, name: '6 号球' },
  { id: 7, number: 7, color: '#792b31', stripe: false, name: '7 号球' },
  { id: 8, number: 8, color: '#17191c', stripe: false, name: '8 号球' },
  { id: 9, number: 9, color: '#efb51e', stripe: true, name: '9 号球' },
  { id: 10, number: 10, color: '#17549d', stripe: true, name: '10 号球' },
  { id: 11, number: 11, color: '#c5302b', stripe: true, name: '11 号球' },
  { id: 12, number: 12, color: '#62388c', stripe: true, name: '12 号球' },
  { id: 13, number: 13, color: '#d36b1f', stripe: true, name: '13 号球' },
  { id: 14, number: 14, color: '#1b6b48', stripe: true, name: '14 号球' },
  { id: 15, number: 15, color: '#792b31', stripe: true, name: '15 号球' },
]);

export const RACK_LAYOUT = Object.freeze([
  [1],
  [2, 9],
  [10, 8, 3],
  [11, 4, 12, 5],
  [6, 13, 7, 14, 15],
]);

export const CUE_START = Object.freeze({ x: -TABLE.halfLength * 0.5, z: 0 });
export const RACK_APEX_X = TABLE.halfLength * 0.5;
export const HEAD_STRING_X = -TABLE.halfLength * 0.5;

export const BALL_CSS_COLORS = Object.freeze({
  1: '#efb51e',
  2: '#17549d',
  3: '#c5302b',
  4: '#62388c',
  5: '#d36b1f',
  6: '#1b6b48',
  7: '#792b31',
  8: '#17191c',
  9: '#efb51e',
  10: '#17549d',
  11: '#c5302b',
  12: '#62388c',
  13: '#d36b1f',
  14: '#1b6b48',
  15: '#792b31',
});

export function groupOfBall(id) {
  if (id >= 1 && id <= 7) return 'solids';
  if (id >= 9 && id <= 15) return 'stripes';
  return 'eight';
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function formatPower(power) {
  return `${Math.round(power * 100)}%`;
}
