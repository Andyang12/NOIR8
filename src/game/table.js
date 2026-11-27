import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { TABLE, POCKETS } from './constants.js';
import {
  createClothLogoTexture,
  createClothTexture,
  createFloorTexture,
  createLeatherTexture,
  createWallArtTexture,
  createWoodTexture,
} from './textures.js';

const HL = TABLE.halfLength;
const HW = TABLE.halfWidth;
const RAIL_W = TABLE.railWidth;

function roundedBox(width, height, depth, radius, material, segments = 3) {
  const geometry = new RoundedBoxGeometry(
    width,
    height,
    depth,
    segments,
    Math.min(radius, width / 2, height / 2, depth / 2),
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function box(width, height, depth, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createMaterials() {
  const cloth = createClothTexture();
  const railWood = createWoodTexture({
    seed: 91,
    base: '#24110c',
    light: '#6d3a22',
    dark: '#0d0503',
    repeatX: 1.6,
    repeatY: 1.2,
  });
  const darkWood = createWoodTexture({
    seed: 54,
    base: '#140c09',
    light: '#42261b',
    dark: '#060303',
    repeatX: 1,
    repeatY: 1,
  });
  const leather = createLeatherTexture();

  return {
    cloth: new THREE.MeshStandardMaterial({
      map: cloth.map,
      bumpMap: cloth.bump,
      bumpScale: 0.0017,
      roughness: 0.94,
      metalness: 0,
      color: 0xa9c5b6,
    }),
    cushion: new THREE.MeshStandardMaterial({
      color: 0x063d33,
      roughness: 0.78,
      metalness: 0,
      bumpMap: cloth.bump,
      bumpScale: 0.0012,
    }),
    railWood: new THREE.MeshPhysicalMaterial({
      map: railWood,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.26,
    }),
    darkWood: new THREE.MeshPhysicalMaterial({
      map: darkWood,
      roughness: 0.32,
      metalness: 0.03,
      clearcoat: 0.32,
      clearcoatRoughness: 0.4,
    }),
    leather: new THREE.MeshStandardMaterial({
      map: leather,
      color: 0x5d5148,
      roughness: 0.7,
      metalness: 0.04,
    }),
    blackRubber: new THREE.MeshStandardMaterial({
      color: 0x0b0b0b,
      roughness: 0.58,
      metalness: 0.05,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xb58a47,
      metalness: 0.82,
      roughness: 0.28,
    }),
    ivory: new THREE.MeshStandardMaterial({
      color: 0xe6d8b6,
      roughness: 0.38,
      metalness: 0.06,
      emissive: 0x211607,
      emissiveIntensity: 0.3,
    }),
    slate: new THREE.MeshStandardMaterial({
      color: 0x070808,
      roughness: 0.9,
      metalness: 0.1,
    }),
    blackMetal: new THREE.MeshStandardMaterial({
      color: 0x141414,
      roughness: 0.35,
      metalness: 0.65,
    }),
  };
}

function buildCloth(materials, group) {
  const shape = new THREE.Shape();
  shape.moveTo(-HL, -HW);
  shape.lineTo(HL, -HW);
  shape.lineTo(HL, HW);
  shape.lineTo(-HL, HW);
  shape.lineTo(-HL, -HW);

  for (const pocket of POCKETS) {
    const hole = new THREE.Path();
    const radius = pocket.type === 'corner' ? 0.054 : 0.050;
    hole.absarc(pocket.x, -pocket.z, radius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geometry = new THREE.ShapeGeometry(shape, 48);
  geometry.rotateX(-Math.PI / 2);
  const cloth = new THREE.Mesh(geometry, materials.cloth);
  cloth.position.y = 0.002;
  cloth.receiveShadow = true;
  cloth.castShadow = false;
  group.add(cloth);

  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.195),
    new THREE.MeshBasicMaterial({
      map: createClothLogoTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );
  logo.rotation.x = -Math.PI / 2;
  logo.position.set(0, 0.0032, 0);
  logo.renderOrder = 1;
  group.add(logo);

  const headString = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0022, TABLE.width * 0.985),
    new THREE.MeshBasicMaterial({
      color: 0xd8cfb7,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
    }),
  );
  headString.rotation.x = -Math.PI / 2;
  headString.position.set(-HL * 0.5, 0.0033, 0);
  group.add(headString);

  const footSpot = new THREE.Mesh(
    new THREE.CircleGeometry(0.007, 24),
    new THREE.MeshBasicMaterial({
      color: 0xe4d5b2,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }),
  );
  footSpot.rotation.x = -Math.PI / 2;
  footSpot.position.set(HL * 0.5, 0.0033, 0);
  group.add(footSpot);
}

function buildCabinet(materials, group) {
  const slate = box(HL * 2 + 0.16, 0.055, HW * 2 + 0.16, materials.slate);
  slate.position.y = -0.033;
  group.add(slate);

  const cabinet = roundedBox(
    HL * 2 + 0.31,
    0.17,
    HW * 2 + 0.31,
    0.025,
    materials.darkWood,
  );
  cabinet.position.y = -0.145;
  group.add(cabinet);

  const apronHeight = 0.055;
  const apronY = -0.075;
  const apronOffsetX = HL + 0.126;
  const apronOffsetZ = HW + 0.126;

  const sideApronGeometry = new THREE.BoxGeometry(0.024, apronHeight, HW * 2 + 0.25);
  for (const zSign of [-1, 1]) {
    const front = new THREE.Mesh(sideApronGeometry, materials.railWood);
    front.position.set(zSign * apronOffsetX, apronY, 0);
    front.castShadow = true;
    front.receiveShadow = true;
    group.add(front);
  }

  const endApronGeometry = new THREE.BoxGeometry(HL * 2 + 0.28, apronHeight, 0.024);
  for (const xSign of [-1, 1]) {
    const end = new THREE.Mesh(endApronGeometry, materials.railWood);
    end.position.set(0, apronY, xSign * apronOffsetZ);
    end.castShadow = true;
    end.receiveShadow = true;
    group.add(end);
  }

  const brassRail = box(HL * 2 + 0.28, 0.008, 0.014, materials.brass);
  brassRail.position.set(0, apronY - apronHeight * 0.54, apronOffsetZ + 0.013);
  group.add(brassRail);

  const legPositions = [
    [-HL - 0.02, -HW - 0.02],
    [HL + 0.02, -HW - 0.02],
    [-HL - 0.02, HW + 0.02],
    [HL + 0.02, HW + 0.02],
  ];
  for (const [x, z] of legPositions) {
    const leg = roundedBox(0.14, 0.61, 0.14, 0.022, materials.darkWood);
    leg.position.set(x, -0.46, z);
    group.add(leg);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.08, 0.022, 24),
      materials.brass,
    );
    collar.position.set(x, -0.205, z);
    collar.castShadow = true;
    group.add(collar);

    const foot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.067, 0.076, 0.022, 24),
      materials.blackMetal,
    );
    foot.position.set(x, -0.772, z);
    foot.castShadow = true;
    group.add(foot);
  }

  const badge = roundedBox(0.24, 0.055, 0.009, 0.006, materials.brass);
  badge.position.set(0, -0.083, apronOffsetZ + 0.017);
  group.add(badge);

  const badgeInset = box(0.195, 0.028, 0.004, materials.darkWood);
  badgeInset.position.set(0, -0.083, apronOffsetZ + 0.023);
  group.add(badgeInset);
}

function buildRails(materials, group) {
  const woodY = 0.028;
  const woodHeight = 0.056;

  const longSegmentLength = HL - 0.075;
  for (const zSign of [-1, 1]) {
    for (const xSign of [-1, 1]) {
      const rail = roundedBox(
        longSegmentLength,
        woodHeight,
        RAIL_W,
        0.012,
        materials.railWood,
      );
      rail.position.set(
        xSign * (0.075 + longSegmentLength / 2),
        woodY,
        zSign * (HW + RAIL_W / 2),
      );
      group.add(rail);

      const cushionLength = longSegmentLength - 0.06;
      const cushion = roundedBox(
        cushionLength,
        TABLE.cushionHeight,
        0.048,
        0.006,
        materials.cushion,
      );
      cushion.position.set(
        xSign * (0.085 + cushionLength / 2),
        0.021,
        zSign * (HW + 0.024),
      );
      group.add(cushion);
    }
  }

  const endRailLength = HW * 2 + RAIL_W * 2;
  const endCushionLength = HW * 2 - 0.18;
  for (const xSign of [-1, 1]) {
    const rail = roundedBox(
      RAIL_W,
      woodHeight,
      endRailLength,
      0.012,
      materials.railWood,
    );
    rail.position.set(xSign * (HL + RAIL_W / 2), woodY, 0);
    group.add(rail);

    const cushion = roundedBox(
      0.048,
      TABLE.cushionHeight,
      endCushionLength,
      0.006,
      materials.cushion,
    );
    cushion.position.set(xSign * (HL + 0.024), 0.021, 0);
    group.add(cushion);
  }

  const outerBand = 0.016;
  for (const zSign of [-1, 1]) {
    const band = roundedBox(HL * 2 + RAIL_W * 2, 0.01, outerBand, 0.004, materials.brass);
    band.position.set(0, 0.006, zSign * (HW + RAIL_W - outerBand / 2));
    group.add(band);
  }
  for (const xSign of [-1, 1]) {
    const band = roundedBox(outerBand, 0.01, HW * 2 + RAIL_W * 2, 0.004, materials.brass);
    band.position.set(xSign * (HL + RAIL_W - outerBand / 2), 0.006, 0);
    group.add(band);
  }
}

function buildPockets(materials, group) {
  for (const pocket of POCKETS) {
    const isCorner = pocket.type === 'corner';
    const radius = isCorner ? 0.0525 : 0.0485;
    const y = 0.006;

    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.97, radius * 0.56, 0.17, 36, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x030303,
        roughness: 0.85,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
    );
    bowl.position.set(pocket.x, -0.075, pocket.z);
    group.add(bowl);

    const bottom = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.55, 24),
      new THREE.MeshBasicMaterial({ color: 0x010101 }),
    );
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.set(pocket.x, -0.158, pocket.z);
    group.add(bottom);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius + 0.0045, 0.0075, 10, 48),
      materials.leather,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(pocket.x, y, pocket.z);
    rim.castShadow = true;
    group.add(rim);

    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(radius - 0.008, 0.0025, 6, 40),
      new THREE.MeshStandardMaterial({
        color: 0x3b3029,
        metalness: 0.7,
        roughness: 0.32,
      }),
    );
    inner.rotation.x = Math.PI / 2;
    inner.position.set(pocket.x, y + 0.006, pocket.z);
    group.add(inner);

    if (isCorner) {
      const leatherPad = roundedBox(0.085, 0.012, 0.085, 0.018, materials.leather);
      leatherPad.position.set(
        pocket.x - Math.sign(pocket.x) * 0.032,
        0.011,
        pocket.z - Math.sign(pocket.z) * 0.032,
      );
      leatherPad.rotation.y = Math.PI / 4;
      group.add(leatherPad);
    } else {
      const leatherPad = roundedBox(0.12, 0.012, 0.072, 0.014, materials.leather);
      leatherPad.position.set(
        pocket.x,
        0.011,
        pocket.z + Math.sign(pocket.z) * 0.035,
      );
      group.add(leatherPad);
    }
  }
}

function addDiamond(group, x, z, materials, rotation = 0) {
  const diamond = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, 0.0024, 4),
    materials.ivory,
  );
  diamond.rotation.y = Math.PI / 4 + rotation;
  diamond.scale.z = 0.62;
  diamond.position.set(x, 0.057, z);
  group.add(diamond);
}

function buildSights(materials, group) {
  const longRailZ = HW + RAIL_W * 0.55;
  for (const zSign of [-1, 1]) {
    for (const fraction of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
      addDiamond(group, HL * fraction, zSign * longRailZ, materials, 0);
    }
  }

  const endRailX = HL + RAIL_W * 0.55;
  for (const xSign of [-1, 1]) {
    for (const fraction of [-0.5, 0, 0.5]) {
      addDiamond(group, xSign * endRailX, HW * fraction, materials, Math.PI / 2);
    }
  }
}

function buildDust(scene) {
  const count = 280;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 3.7;
    positions[i * 3 + 1] = 0.85 + Math.random() * 1.55;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
    seeds[i * 3] = Math.random() * Math.PI * 2;
    seeds[i * 3 + 1] = 0.3 + Math.random() * 0.65;
    seeds[i * 3 + 2] = Math.random() * Math.PI * 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffdb9d,
    size: 0.0048,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return { points, seeds, basePositions: positions.slice() };
}

function buildRoom(scene, materials) {
  const room = new THREE.Group();
  scene.add(room);

  const floorTexture = createFloorTexture();
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: floorTexture,
    roughness: 0.62,
    metalness: 0.05,
    color: 0x8f8478,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 18), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -3.6);
  floor.receiveShadow = true;
  room.add(floor);

  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 3.25),
    new THREE.MeshStandardMaterial({
      color: 0x18100c,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.004, 0);
  rug.receiveShadow = true;
  room.add(rug);

  const rugBorder = new THREE.Mesh(
    new THREE.PlaneGeometry(4.72, 3.37),
    new THREE.MeshStandardMaterial({
      color: 0x4e361f,
      roughness: 0.72,
      metalness: 0.12,
    }),
  );
  rugBorder.rotation.x = -Math.PI / 2;
  rugBorder.position.set(0, 0.002, 0);
  rugBorder.receiveShadow = true;
  room.add(rugBorder);

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 7.5),
    new THREE.MeshStandardMaterial({
      color: 0x0b0b0d,
      roughness: 0.9,
      metalness: 0,
    }),
  );
  wall.position.set(0, 3.25, -4.25);
  wall.receiveShadow = true;
  room.add(wall);

  for (let x = -6; x <= 6; x += 1.1) {
    const panel = box(0.035, 4.8, 0.045, materials.darkWood);
    panel.position.set(x, 2.35, -4.18);
    panel.castShadow = false;
    room.add(panel);
  }

  const trim = box(14, 0.04, 0.06, materials.brass);
  trim.position.set(0, 0.56, -4.15);
  trim.castShadow = false;
  room.add(trim);

  const artFrame = roundedBox(1.95, 1.95, 0.07, 0.02, materials.darkWood);
  artFrame.position.set(0, 2.75, -4.13);
  artFrame.castShadow = false;
  room.add(artFrame);

  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.7),
    new THREE.MeshStandardMaterial({
      map: createWallArtTexture(),
      roughness: 0.6,
      metalness: 0.05,
      emissive: 0x2a1e0e,
      emissiveIntensity: 0.2,
    }),
  );
  art.position.set(0, 2.75, -4.085);
  room.add(art);

  for (const xSign of [-1, 1]) {
    const sconce = new THREE.Group();
    sconce.position.set(xSign * 3.15, 2.35, -4.1);
    room.add(sconce);

    const backplate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.025, 24),
      materials.brass,
    );
    backplate.rotation.x = Math.PI / 2;
    sconce.add(backplate);

    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.6, 16),
      materials.blackMetal,
    );
    bar.position.set(0, 0.28, 0.07);
    sconce.add(bar);

    const bulb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.05, 0.12, 20),
      new THREE.MeshStandardMaterial({
        color: 0xffe2b3,
        emissive: 0xffbd6d,
        emissiveIntensity: 4,
        roughness: 0.5,
      }),
    );
    bulb.position.set(0, 0.55, 0.08);
    sconce.add(bulb);

    const glow = new THREE.PointLight(0xffb86c, 5.5, 4.5, 2);
    glow.position.set(xSign * 3.15, 2.98, -3.98);
    room.add(glow);
  }

  const lamp = buildLamp(materials);
  room.add(lamp);
  return { room, dust: buildDust(scene), lamp };
}

function buildLamp(materials) {
  const lamp = new THREE.Group();
  lamp.position.set(0, 0, 0);

  const ceilingY = 3.55;
  const fixtureY = 2.35;
  for (const x of [-0.64, 0.64]) {
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0035, 0.0035, ceilingY - fixtureY, 8),
      materials.blackMetal,
    );
    cable.position.set(x, (ceilingY + fixtureY) / 2, 0);
    lamp.add(cable);
  }

  const bar = roundedBox(2.02, 0.045, 0.17, 0.015, materials.blackMetal);
  bar.position.set(0, fixtureY, 0);
  lamp.add(bar);

  const barInlay = box(1.86, 0.012, 0.105, materials.brass);
  barInlay.position.set(0, fixtureY + 0.026, 0);
  lamp.add(barInlay);

  const shades = [];
  for (const x of [-0.68, 0, 0.68]) {
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.17, 0.13, 36, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x1a1a18,
        roughness: 0.32,
        metalness: 0.72,
        side: THREE.DoubleSide,
      }),
    );
    shade.position.set(x, fixtureY - 0.08, 0);
    lamp.add(shade);
    shades.push(shade);

    const innerGlow = new THREE.Mesh(
      new THREE.CircleGeometry(0.145, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd59b,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
      }),
    );
    innerGlow.rotation.x = Math.PI / 2;
    innerGlow.position.set(x, fixtureY - 0.145, 0);
    lamp.add(innerGlow);

    const cableDrop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.08, 8),
      materials.blackMetal,
    );
    cableDrop.position.set(x, fixtureY - 0.005, 0);
    lamp.add(cableDrop);
  }

  const coneMaterial = new THREE.MeshBasicMaterial({
    color: 0xffcb85,
    transparent: true,
    opacity: 0.022,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const x of [-0.68, 0, 0.68]) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.7, 1.55, 32, 1, true),
      coneMaterial,
    );
    cone.position.set(x, 1.57, 0);
    lamp.add(cone);
  }

  return lamp;
}

function buildLights(scene) {
  const ambient = new THREE.AmbientLight(0x27303c, 0.75);
  scene.add(ambient);

  const hemisphere = new THREE.HemisphereLight(0x6f89a8, 0x120b06, 0.65);
  scene.add(hemisphere);

  const target = new THREE.Object3D();
  target.position.set(0, TABLE.surfaceY, 0);
  scene.add(target);

  const spots = [];
  for (const [index, x] of [-0.68, 0, 0.68].entries()) {
    const spot = new THREE.SpotLight(
      0xffd4a0,
      index === 1 ? 45 : 30,
      7.5,
      Math.PI * 0.31,
      0.7,
      2,
    );
    spot.position.set(x, 2.2, 0.03);
    spot.target = target;
    if (index === 1) {
      spot.castShadow = true;
      spot.shadow.mapSize.set(2048, 2048);
      spot.shadow.camera.near = 0.45;
      spot.shadow.camera.far = 5.5;
      spot.shadow.bias = -0.00016;
      spot.shadow.normalBias = 0.012;
      spot.shadow.radius = 3;
    }
    scene.add(spot);
    spots.push(spot);
  }

  const rim = new THREE.PointLight(0x829fca, 11, 8, 2);
  rim.position.set(0, 2.7, -2.9);
  scene.add(rim);

  const fill = new THREE.PointLight(0xffc78f, 3.5, 5.5, 2);
  fill.position.set(0, 2.15, 1.25);
  scene.add(fill);

  RectAreaLightUniformsLib.init();
  const softbox = new THREE.RectAreaLight(0xffd9b0, 4.2, 2.5, 1.35);
  softbox.position.set(0, 2.08, 0);
  softbox.lookAt(0, TABLE.surfaceY, 0);
  scene.add(softbox);

  return { spots, target };
}

export function buildRoomScene(scene) {
  const materials = createMaterials();
  const { room, dust, lamp } = buildRoom(scene, materials);
  const lights = buildLights(scene);

  const tableGroup = new THREE.Group();
  tableGroup.position.y = TABLE.surfaceY;
  scene.add(tableGroup);

  buildCabinet(materials, tableGroup);
  buildCloth(materials, tableGroup);
  buildRails(materials, tableGroup);
  buildPockets(materials, tableGroup);
  buildSights(materials, tableGroup);

  function updateDust(time) {
    const positions = dust.points.geometry.attributes.position.array;
    const base = dust.basePositions;
    for (let i = 0; i < positions.length / 3; i += 1) {
      const phase = dust.seeds[i * 3];
      const speed = dust.seeds[i * 3 + 1];
      positions[i * 3] = base[i * 3] + Math.sin(time * 0.11 * speed + phase) * 0.16;
      positions[i * 3 + 1] = base[i * 3 + 1] + Math.sin(time * 0.05 * speed + phase) * 0.08;
      positions[i * 3 + 2] = base[i * 3 + 2] + Math.cos(time * 0.09 * speed + phase) * 0.12;
    }
    dust.points.geometry.attributes.position.needsUpdate = true;
  }

  return {
    materials,
    room,
    tableGroup,
    lights,
    lamp,
    updateDust,
  };
}
