import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toTexture(canvas, { srgb = true, repeatX = 1, repeatY = 1 } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function drawBallNumber(ctx, x, y, radius, number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#f5f0e4';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(20, 22, 24, 0.22)';
  ctx.stroke();

  ctx.fillStyle = '#121417';
  ctx.font = `800 ${Math.round(radius * 1.12)}px "Arial Black", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), x, y + radius * 0.04);
  ctx.restore();
}

export function createBallTexture(def) {
  const width = 768;
  const height = 384;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const base = def.number === 0 ? '#f3f0e7' : def.color;
  const isStripe = Boolean(def.stripe);

  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, base);
  background.addColorStop(0.5, base);
  background.addColorStop(1, base);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  if (isStripe) {
    ctx.fillStyle = '#f3f0e7';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = base;
    ctx.fillRect(0, height * 0.285, width, height * 0.43);

    const bandShade = ctx.createLinearGradient(0, height * 0.285, 0, height * 0.715);
    bandShade.addColorStop(0, 'rgba(255,255,255,0.08)');
    bandShade.addColorStop(0.48, 'rgba(255,255,255,0.007)');
    bandShade.addColorStop(1, 'rgba(0,0,0,0.13)');
    ctx.fillStyle = bandShade;
    ctx.fillRect(0, height * 0.285, width, height * 0.43);
  } else {
    const shading = ctx.createLinearGradient(0, 0, 0, height);
    shading.addColorStop(0, 'rgba(255,255,255,0.12)');
    shading.addColorStop(0.34, 'rgba(255,255,255,0)');
    shading.addColorStop(0.72, 'rgba(0,0,0,0)');
    shading.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = shading;
    ctx.fillRect(0, 0, width, height);
  }

  if (def.number === 0) {
    const random = mulberry32(8472);
    for (let i = 0; i < 1200; i += 1) {
      const x = random() * width;
      const y = random() * height;
      ctx.fillStyle = `rgba(95, 91, 80, ${random() * 0.018})`;
      ctx.fillRect(x, y, 1.2, 1.2);
    }

    const dots = [
      [0.145, 0.38],
      [0.36, 0.63],
      [0.575, 0.31],
      [0.805, 0.57],
      [0.24, 0.82],
      [0.67, 0.83],
      [0.91, 0.29],
    ];
    for (const [u, v] of dots) {
      const x = u * width;
      const y = v * height;
      const radius = width * 0.007;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#b93a32';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - radius * 0.25, y - radius * 0.25, radius * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();
    }

    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.rotate(-0.06);
    ctx.font = '600 18px Georgia, serif';
    ctx.fillStyle = 'rgba(120, 111, 91, 0.32)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N O I R', 0, 0);
    ctx.restore();
    return toTexture(canvas);
  }

  const circleRadius = width * 0.068;
  drawBallNumber(ctx, width * 0.25, height * 0.5, circleRadius, def.number);
  drawBallNumber(ctx, width * 0.75, height * 0.5, circleRadius, def.number);

  const random = mulberry32(2100 + def.number * 97);
  for (let i = 0; i < 250; i += 1) {
    const x = random() * width;
    const y = random() * height;
    ctx.fillStyle = `rgba(255,255,255,${random() * 0.028})`;
    ctx.fillRect(x, y, 1, 1);
  }

  return toTexture(canvas);
}

export function createClothTexture() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const random = mulberry32(48151);

  ctx.fillStyle = '#0a473b';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 24000; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const alpha = 0.015 + random() * 0.04;
    ctx.fillStyle = random() > 0.5 ? `rgba(186,214,194,${alpha * 0.6})` : `rgba(0,20,16,${alpha})`;
    ctx.fillRect(x, y, 1, 1);
  }

  ctx.globalAlpha = 0.035;
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? '#d7e6d7' : '#00100c';
    ctx.fillRect(0, y, size, 0.55);
  }
  for (let x = 0; x < size; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? '#cbded0' : '#00110d';
    ctx.fillRect(x, 0, 0.55, size);
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 70; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const radius = 6 + random() * 26;
    const patch = ctx.createRadialGradient(x, y, 0, x, y, radius);
    patch.addColorStop(0, `rgba(39,92,73,${0.015 + random() * 0.03})`);
    patch.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = patch;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  return {
    map: toTexture(canvas, { repeatX: 22, repeatY: 22 }),
    bump: toTexture(canvas, { srgb: false, repeatX: 22, repeatY: 22 }),
  };
}

export function createWoodTexture({
  seed = 17,
  base = '#3a2117',
  light = '#70422e',
  dark = '#1b0e09',
  repeatX = 1,
  repeatY = 1,
  planks = false,
} = {}) {
  const width = 1024;
  const height = 1024;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const random = mulberry32(seed);

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, dark);
  gradient.addColorStop(0.36, base);
  gradient.addColorStop(0.64, light);
  gradient.addColorStop(1, base);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  if (planks) {
    const plankHeight = 128;
    for (let y = 0; y < height; y += plankHeight) {
      const shade = 0.06 + random() * 0.1;
      ctx.fillStyle = `rgba(0,0,0,${shade})`;
      ctx.fillRect(0, y, width, plankHeight);
      ctx.strokeStyle = 'rgba(8, 5, 3, 0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();

      const offset = random() * width;
      ctx.strokeStyle = 'rgba(0,0,0,0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(offset, y);
      ctx.lineTo(offset, y + plankHeight);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 180; i += 1) {
    const y = random() * height;
    const amplitude = 4 + random() * 24;
    const frequency = 0.003 + random() * 0.012;
    const phase = random() * Math.PI * 2;
    ctx.beginPath();
    for (let x = -20; x <= width + 20; x += 8) {
      const yy = y + Math.sin(x * frequency + phase) * amplitude + Math.sin(x * 0.0018 + y) * 3;
      if (x < 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    const alpha = 0.012 + random() * 0.065;
    ctx.strokeStyle = random() > 0.45 ? `rgba(244, 193, 139, ${alpha})` : `rgba(8, 4, 2, ${alpha * 1.5})`;
    ctx.lineWidth = 0.7 + random() * 2.2;
    ctx.stroke();
  }

  for (let i = 0; i < 14; i += 1) {
    const x = random() * width;
    const y = random() * height;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.28);
    for (let k = 0; k < 5; k += 1) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 10 + k * 9 + random() * 6, 7 + k * 5, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(10, 5, 3, ${0.12 - k * 0.018})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  const sheen = ctx.createLinearGradient(0, 0, 0, height);
  sheen.addColorStop(0, 'rgba(255,225,180,0.035)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  return toTexture(canvas, { repeatX, repeatY });
}

export function createFloorTexture() {
  return createWoodTexture({
    seed: 382,
    base: '#1a1210',
    light: '#3f2c23',
    dark: '#0b0706',
    repeatX: 5,
    repeatY: 5,
    planks: true,
  });
}

export function createLeatherTexture() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const random = mulberry32(9071);
  ctx.fillStyle = '#161311';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 11000; i += 1) {
    const alpha = random() * 0.055;
    ctx.fillStyle = random() > 0.5 ? `rgba(210,180,140,${alpha})` : `rgba(0,0,0,${alpha})`;
    const r = 0.5 + random() * 1.5;
    ctx.beginPath();
    ctx.arc(random() * size, random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, { repeatX: 2, repeatY: 2 });
}

export function createContactShadowTexture() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  gradient.addColorStop(0, 'rgba(0,0,0,0.7)');
  gradient.addColorStop(0.45, 'rgba(0,0,0,0.35)');
  gradient.addColorStop(0.78, 'rgba(0,0,0,0.1)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

export function createClothLogoTexture() {
  const width = 1024;
  const height = 256;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 92px Georgia, "Times New Roman", serif';
  ctx.fillStyle = 'rgba(225, 203, 153, 0.24)';
  ctx.letterSpacing = '18px';
  ctx.fillText('NOIR', width / 2, height / 2 - 8);
  ctx.font = '500 24px "Segoe UI", sans-serif';
  ctx.letterSpacing = '14px';
  ctx.fillStyle = 'rgba(225, 203, 153, 0.17)';
  ctx.fillText('BILLIARD CLUB', width / 2, height / 2 + 62);
  return toTexture(canvas);
}

export function createWallArtTexture() {
  const width = 1024;
  const height = 1024;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#0b0b0c');
  gradient.addColorStop(0.5, '#14110e');
  gradient.addColorStop(1, '#070707');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(208, 170, 101, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i += 1) {
    const inset = 70 + i * 16;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '500 150px Georgia, serif';
  ctx.fillStyle = 'rgba(217, 185, 122, 0.72)';
  ctx.fillText('NOIR', width / 2, height / 2 - 20);
  ctx.font = '400 34px "Segoe UI", sans-serif';
  ctx.letterSpacing = '18px';
  ctx.fillStyle = 'rgba(217, 185, 122, 0.5)';
  ctx.fillText('BILLIARDS', width / 2, height / 2 + 100);
  ctx.font = '400 22px Georgia, serif';
  ctx.fillStyle = 'rgba(217, 185, 122, 0.32)';
  ctx.fillText('EST. MMXXVI', width / 2, height / 2 + 160);
  return toTexture(canvas);
}

export function createEnvironmentTexture() {
  const width = 512;
  const height = 256;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, '#070a10');
  gradient.addColorStop(0.48, '#15161a');
  gradient.addColorStop(0.72, '#2a2118');
  gradient.addColorStop(1, '#080604');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.5, height * 0.55, 10, width * 0.5, height * 0.55, width * 0.42);
  glow.addColorStop(0, 'rgba(255, 216, 158, 0.5)');
  glow.addColorStop(0.28, 'rgba(196, 150, 92, 0.18)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  return toTexture(canvas);
}
