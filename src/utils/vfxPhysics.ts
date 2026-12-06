import type {
  AspectKeyframeSet,
  EnergyVfxPackConfig,
  SpriteEmitterConfig,
} from '../types/livingHyperframe';
import {
  applyOcclusionMaskToCanvas,
  interpolateStageRadius,
} from './livingMaskEngine';

export interface FloatingSprite {
  id: number;
  variantIdx: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  vx: number;
  vy: number;
  size: number; // relative to minDim (0.04..0.095)
  rot: number;
  rotSpeed: number;
  phase: number;
  cooldown: number; // respawn fade-in timer
}

export interface RockFragment {
  variantIdx: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  rotSpeed: number;
  size: number;
  sx: number; // normalized sub-crop 0..1
  sy: number;
  sw: number;
  sh: number;
  life: number;
  maxLife: number;
}

export interface RockDustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
}

export interface ImpactRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface PlasmaBolt {
  points: Array<[number, number]>;
  branches: Array<Array<[number, number]>>;
  rootX: number;
  rootY: number;
  tipX: number;
  tipY: number;
  life: number;
  maxLife: number;
  width: number;
}

export interface ThermalSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  temp: number; // 1.0 white-hot -> 0.0 cooled ember
  life: number;
  maxLife: number;
  size: number;
  canFork: boolean;
}

export interface NebulaCloud {
  angle: number;
  dist: number;
  speed: number;
  radius: number;
  hueShift: number;
  alpha: number;
}

export interface VfxSimulationState {
  sprites: FloatingSprite[];
  fragments: RockFragment[];
  dustPuffs: RockDustPuff[];
  impactRings: ImpactRipple[];
  bolts: PlasmaBolt[];
  sparks: ThermalSpark[];
  nebula: NebulaCloud[];
  boltCooldown: number;
  flashEnergy: number;
  shatterCount: number;
  nextSpriteId: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normIntensity(v: number): number {
  if (!Number.isFinite(v)) return 0.7;
  return clamp(v > 1.5 ? v / 100 : v, 0, 1.5);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#38bdf8').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, 'f').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [56, 189, 248];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Pure blackbody thermal spark cooling curve (white-hot -> cyan/amber -> deep ember).
 */
export function computeBlackbodySparkColor(
  temp: number,
  primaryRgb: [number, number, number] = [122, 240, 255]
): string {
  const t = clamp(temp, 0, 1);
  if (t > 0.72) {
    return `rgba(255, 253, 246, ${clamp(0.65 + t * 0.35, 0, 1).toFixed(3)})`;
  }
  if (t > 0.38) {
    const k = (t - 0.38) / 0.34;
    const r = Math.round(255 * (1 - k * 0.35) + primaryRgb[0] * (k * 0.35));
    const g = Math.round(196 + (primaryRgb[1] - 196) * k * 0.65);
    const b = Math.round(95 + (primaryRgb[2] - 95) * k * 0.8);
    return `rgba(${r}, ${g}, ${b}, ${(0.45 + t * 0.5).toFixed(3)})`;
  }
  const r = Math.round(195 + t * 140);
  const g = Math.round(48 + t * 180);
  const b = Math.round(18 + t * 40);
  return `rgba(${r}, ${g}, ${b}, ${clamp(t * 2.1, 0, 0.85).toFixed(3)})`;
}

/**
 * Pure midpoint-displacement lightning bolt path generator.
 */
export function generateTaperedBoltPoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  jaggedness = 0.16,
  segments = 8,
  rng: () => number = Math.random
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const steps = Math.max(3, Math.round(segments));

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const env = Math.sin(u * Math.PI);
    const jitter =
      i === 0 || i === steps ? 0 : (rng() - 0.5) * 2 * len * jaggedness * env;
    pts.push([x0 + dx * u + nx * jitter, y0 + dy * u + ny * jitter]);
  }
  return pts;
}

function spawnSingleSprite(
  id: number,
  variantCount: number,
  cx: number,
  cy: number,
  minRadius: number,
  rng: () => number = Math.random
): FloatingSprite {
  let x = 0.85;
  let y = 0.25;
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.max(minRadius + 0.16, 0.34 + rng() * 0.28);
    const candX = clamp(cx + Math.cos(angle) * dist, 0.05, 0.95);
    const candY = clamp(cy + Math.sin(angle) * dist, 0.06, 0.94);
    if (Math.hypot(candX - cx, candY - cy) >= minRadius + 0.1) {
      x = candX;
      y = candY;
      break;
    }
  }
  return {
    id,
    variantIdx: Math.floor(rng() * Math.max(1, variantCount)),
    x,
    y,
    vx: (rng() - 0.5) * 0.036,
    vy: (rng() - 0.5) * 0.032,
    size: 0.044 + rng() * 0.038,
    rot: rng() * Math.PI * 2,
    rotSpeed: (rng() - 0.5) * 1.15,
    phase: rng() * Math.PI * 2,
    cooldown: 0,
  };
}

export function createVfxSimulationState(
  spriteCount = 10,
  variantCount = 4,
  cx = 0.5,
  cy = 0.48
): VfxSimulationState {
  const sprites: FloatingSprite[] = [];
  for (let i = 0; i < spriteCount; i++) {
    sprites.push(spawnSingleSprite(i + 1, variantCount, cx, cy, 0.22));
  }
  const nebula: NebulaCloud[] = [];
  for (let i = 0; i < 8; i++) {
    nebula.push({
      angle: (i / 8) * Math.PI * 2,
      dist: 0.12 + (i % 3) * 0.09,
      speed: (i % 2 === 0 ? 1 : -1) * (0.08 + (i % 4) * 0.03),
      radius: 0.16 + (i % 3) * 0.06,
      hueShift: i % 2,
      alpha: 0.14 + (i % 3) * 0.04,
    });
  }
  return {
    sprites,
    fragments: [],
    dustPuffs: [],
    impactRings: [],
    bolts: [],
    sparks: [],
    nebula,
    boltCooldown: 0.2,
    flashEnergy: 0,
    shatterCount: 0,
    nextSpriteId: spriteCount + 1,
  };
}

/**
 * Pure shatter spawner: breaks an incoming sprite into 6..9 rotating sub-cropped fragments,
 * expanding dust plumes, a localized impact ripple, a snapping contact arc, and 14..16 sparks.
 */
export function shatterSpriteOnImpact(
  state: VfxSimulationState,
  sprite: FloatingSprite,
  cx: number,
  cy: number,
  fragmentCount = 7,
  primaryColor = '#7af0ff',
  includeDust = true,
  includeRipples = true,
  rng: () => number = Math.random
): void {
  const count = clamp(Math.round(fragmentCount), 6, 9);
  const outAngle = Math.atan2(sprite.y - cy, sprite.x - cx);

  for (let i = 0; i < count; i++) {
    const spread = outAngle + (rng() - 0.5) * 2.4;
    const speed = 0.12 + rng() * 0.24;
    const qx = (i % 3) / 3;
    const qy = Math.floor(i / 3) / 3;
    state.fragments.push({
      variantIdx: sprite.variantIdx,
      x: sprite.x,
      y: sprite.y,
      vx: Math.cos(spread) * speed,
      vy: Math.sin(spread) * speed,
      rot: sprite.rot + rng() * 2,
      rotSpeed: (rng() - 0.5) * 9.5,
      size: sprite.size * (0.34 + rng() * 0.24),
      sx: clamp(qx * 0.65, 0, 0.55),
      sy: clamp(qy * 0.65, 0, 0.55),
      sw: 0.42 + rng() * 0.12,
      sh: 0.42 + rng() * 0.12,
      life: 0,
      maxLife: 0.72 + rng() * 0.48,
    });
  }

  if (includeDust) {
    for (let d = 0; d < 4; d++) {
      const da = outAngle + (rng() - 0.5) * 2.1;
      const ds = 0.04 + rng() * 0.08;
      state.dustPuffs.push({
        x: sprite.x,
        y: sprite.y,
        vx: Math.cos(da) * ds,
        vy: Math.sin(da) * ds,
        radius: sprite.size * 0.4,
        maxRadius: sprite.size * (1.8 + rng() * 1.1),
        life: 0,
        maxLife: 0.55 + rng() * 0.35,
      });
    }
  }

  if (includeRipples) {
    state.impactRings.push({
      x: sprite.x,
      y: sprite.y,
      radius: 0.012,
      maxRadius: 0.11 + rng() * 0.05,
      life: 0,
      maxLife: 0.42,
      color: primaryColor,
    });
  }

  // Snapping contact arc along the ring perimeter near the impact coordinate (capped to prevent clutter)
  if (state.bolts.length < 5) {
    const tangentOffset = 0.12;
    const perpX = sprite.x - Math.sin(outAngle) * tangentOffset;
    const perpY = sprite.y + Math.cos(outAngle) * tangentOffset;
    state.bolts.push({
      points: generateTaperedBoltPoints(perpX, perpY, sprite.x, sprite.y, 0.18, 6, rng),
      branches: [],
      rootX: perpX,
      rootY: perpY,
      tipX: sprite.x,
      tipY: sprite.y,
      life: 0,
      maxLife: 0.18,
      width: 1.8,
    });
  }

  // 14..16 high-velocity blackbody thermal welding sparks
  const sparkCount = 14 + Math.floor(rng() * 3);
  for (let s = 0; s < sparkCount; s++) {
    const sa = outAngle + (rng() - 0.5) * Math.PI * 1.65;
    const sp = 0.16 + rng() * 0.42;
    state.sparks.push({
      x: sprite.x,
      y: sprite.y,
      vx: Math.cos(sa) * sp,
      vy: Math.sin(sa) * sp,
      temp: 0.9 + rng() * 0.1,
      life: 0,
      maxLife: 0.45 + rng() * 0.55,
      size: 1.4 + rng() * 1.8,
      canFork: rng() < 0.35,
    });
  }

  state.flashEnergy = Math.min(1, state.flashEnergy + 0.55);
  state.shatterCount += 1;
}

/**
 * Release Supernova Shatter Wave (triggered when releasing the Hold-to-Charge Gravity Vortex).
 */
export function triggerSupernovaShatterWave(
  state: VfxSimulationState,
  aspectSet: AspectKeyframeSet,
  spriteCfg: SpriteEmitterConfig,
  primaryColor = '#7af0ff'
): void {
  const cx = aspectSet.emitter.x;
  const cy = aspectSet.emitter.y;
  const variantCount = Math.max(1, spriteCfg.sprites.length);

  state.impactRings.push({
    x: cx,
    y: cy,
    radius: 0.03,
    maxRadius: 0.58,
    life: 0,
    maxLife: 0.65,
    color: primaryColor,
  });

  for (const sp of state.sprites) {
    shatterSpriteOnImpact(
      state,
      sp,
      cx,
      cy,
      spriteCfg.fragmentCount,
      primaryColor,
      spriteCfg.dustPlumes,
      spriteCfg.impactRipples
    );
    const fresh = spawnSingleSprite(
      state.nextSpriteId++,
      variantCount,
      cx,
      cy,
      0.32
    );
    Object.assign(sp, fresh, { cooldown: 0.65 });
  }

  for (const node of aspectSet.strikeNodes) {
    const mainPts = generateTaperedBoltPoints(cx, cy, node.x, node.y, 0.19, 9);
    const mid = mainPts[Math.floor(mainPts.length * 0.5)] ?? [cx, cy];
    const branch = generateTaperedBoltPoints(
      mid[0],
      mid[1],
      mid[0] + (Math.random() - 0.5) * 0.22,
      mid[1] + (Math.random() - 0.5) * 0.22,
      0.18,
      5
    );
    state.bolts.push({
      points: mainPts,
      branches: [branch],
      rootX: cx,
      rootY: cy,
      tipX: node.x,
      tipY: node.y,
      life: 0,
      maxLife: 0.34,
      width: 3.1,
    });
  }
  state.flashEnergy = 1;
}

export interface StepVfxResult {
  shatteredThisTick: number;
  boltSpawnedThisTick: boolean;
  activeRadius: number;
}

/**
 * Pure simulation tick (unit-testable in Node without DOM/Canvas).
 */
export function stepVfxSimulation(
  state: VfxSimulationState,
  dt: number,
  progress: number,
  aspectSet: AspectKeyframeSet,
  spriteCfg: SpriteEmitterConfig,
  energyCfg: EnergyVfxPackConfig,
  chargeLevel = 0
): StepVfxResult {
  const safeDt = clamp(dt, 0.004, 0.05);
  const cx = aspectSet.emitter.x;
  const cy = aspectSet.emitter.y;
  const activeRadius = interpolateStageRadius(aspectSet.emitter.radiiByStage, progress);
  const ignition = clamp(progress * 1.1 + chargeLevel * 0.85, 0, 1.5);
  let shatteredThisTick = 0;
  let boltSpawnedThisTick = false;

  state.flashEnergy = Math.max(0, state.flashEnergy - safeDt * 2.8);

  // Sync target sprite count cleanly
  const targetCount = spriteCfg.enabled ? clamp(Math.round(spriteCfg.count), 4, 24) : 0;
  const variantCount = Math.max(1, spriteCfg.sprites.length);
  while (state.sprites.length < targetCount) {
    state.sprites.push(
      spawnSingleSprite(state.nextSpriteId++, variantCount, cx, cy, activeRadius)
    );
  }
  if (state.sprites.length > targetCount) {
    state.sprites.length = targetCount;
  }

  // 1. Sprite Zero-G Drift (active EVEN at progress = 0 Dormant!) + Gravity Pull + Perimeter Shatter
  for (const sp of state.sprites) {
    if (sp.cooldown > 0) {
      sp.cooldown = Math.max(0, sp.cooldown - safeDt);
    }

    const dx = cx - sp.x;
    const dy = cy - sp.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const nx = dx / dist;
    const ny = dy / dist;

    // Gentle orbital zero-G drift always active
    const driftScale = spriteCfg.driftSpeed;
    sp.vx += Math.sin(sp.phase + sp.rot) * 0.008 * driftScale * safeDt;
    sp.vy += Math.cos(sp.phase * 1.3 + sp.rot) * 0.008 * driftScale * safeDt;

    // Electromagnetic gravity pull scales with ignition + Hold-to-Charge vortex!
    const pullMag =
      spriteCfg.gravityPull * (0.04 + ignition * 0.24 + chargeLevel * 0.72);
    if (pullMag > 0.001) {
      sp.vx += nx * pullMag * safeDt;
      sp.vy += ny * pullMag * safeDt;
      // Orbital spiral swirl when charging
      if (chargeLevel > 0.05) {
        sp.vx += -ny * chargeLevel * 0.45 * safeDt;
        sp.vy += nx * chargeLevel * 0.45 * safeDt;
      }
    }

    // Soft speed damping
    const damp = Math.pow(0.86, safeDt * 2);
    sp.vx *= damp;
    sp.vy *= damp;

    sp.x += sp.vx * safeDt * driftScale;
    sp.y += sp.vy * safeDt * driftScale;
    sp.rot += sp.rotSpeed * safeDt;

    // Wrap gracefully if floating off-screen
    if (sp.x < -0.08) sp.x = 1.06;
    if (sp.x > 1.08) sp.x = -0.06;
    if (sp.y < -0.08) sp.y = 1.06;
    if (sp.y > 1.08) sp.y = -0.06;

    // Perimeter collision shatter against active rune ring!
    if (
      spriteCfg.shatterOnPerimeter &&
      sp.cooldown <= 0 &&
      (progress > 0.08 || chargeLevel > 0.15) &&
      dist <= activeRadius * 1.03
    ) {
      shatterSpriteOnImpact(
        state,
        sp,
        cx,
        cy,
        spriteCfg.fragmentCount,
        energyCfg.primaryColor,
        spriteCfg.dustPlumes,
        spriteCfg.impactRipples
      );
      shatteredThisTick += 1;
      const fresh = spawnSingleSprite(
        state.nextSpriteId++,
        variantCount,
        cx,
        cy,
        activeRadius + 0.12
      );
      Object.assign(sp, fresh, { cooldown: 0.45 });
    }
  }

  // 2. Shattered Sub-Cropped Fragments
  for (let i = state.fragments.length - 1; i >= 0; i--) {
    const f = state.fragments[i];
    f.life += safeDt;
    if (f.life >= f.maxLife) {
      state.fragments.splice(i, 1);
      continue;
    }
    f.x += f.vx * safeDt;
    f.y += f.vy * safeDt;
    f.vx *= 0.97;
    f.vy *= 0.97;
    f.rot += f.rotSpeed * safeDt;
  }

  // 3. Dust Plumes & Impact Ripples
  for (let i = state.dustPuffs.length - 1; i >= 0; i--) {
    const d = state.dustPuffs[i];
    d.life += safeDt;
    if (d.life >= d.maxLife) {
      state.dustPuffs.splice(i, 1);
      continue;
    }
    d.x += d.vx * safeDt;
    d.y += d.vy * safeDt;
    d.radius = d.radius + (d.maxRadius - d.radius) * Math.min(1, safeDt * 4.5);
  }

  for (let i = state.impactRings.length - 1; i >= 0; i--) {
    const r = state.impactRings[i];
    r.life += safeDt;
    if (r.life >= r.maxLife) {
      state.impactRings.splice(i, 1);
      continue;
    }
    const u = r.life / r.maxLife;
    r.radius = r.maxRadius * (1 - Math.pow(1 - u, 2.4));
  }

  // 4. Tapered Dielectric Plasma Bolts
  if (energyCfg.enabled && energyCfg.dielectricBolts.enabled && ignition > 0.12) {
    state.boltCooldown -= safeDt * (0.65 + ignition * 1.15 + chargeLevel * 1.8);
    if (state.boltCooldown <= 0 && state.bolts.length < 3) {
      const nodes = aspectSet.strikeNodes;
      const target =
        nodes.length > 0
          ? nodes[Math.floor(Math.random() * nodes.length)]
          : {
              x: clamp(cx + (Math.random() - 0.5) * 0.72, 0.06, 0.94),
              y: clamp(cy + (Math.random() - 0.5) * 0.65, 0.08, 0.92),
            };
      const angleToTarget = Math.atan2(target.y - cy, target.x - cx);
      const rootX = cx + Math.cos(angleToTarget) * activeRadius * 0.92;
      const rootY = cy + Math.sin(angleToTarget) * activeRadius * 0.92;
      const mainPts = generateTaperedBoltPoints(rootX, rootY, target.x, target.y, 0.14, 9);
      const branches: Array<Array<[number, number]>> = [];
      const bCount = Math.random() < 0.6 ? 2 : 1;
      for (let b = 0; b < bCount; b++) {
        const idx = Math.floor(mainPts.length * (0.35 + b * 0.25));
        const origin = mainPts[idx] ?? [rootX, rootY];
        branches.push(
          generateTaperedBoltPoints(
            origin[0],
            origin[1],
            origin[0] + Math.cos(angleToTarget + (b === 0 ? 0.55 : -0.55)) * 0.085,
            origin[1] + Math.sin(angleToTarget + (b === 0 ? 0.55 : -0.55)) * 0.085,
            0.14,
            5
          )
        );
      }
      const boltInt = normIntensity(energyCfg.dielectricBolts.intensity);
      state.bolts.push({
        points: mainPts,
        branches,
        rootX,
        rootY,
        tipX: target.x,
        tipY: target.y,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.14,
        width: 1.2 + boltInt * 1.1,
      });
      state.flashEnergy = Math.min(1, state.flashEnergy + 0.35);
      boltSpawnedThisTick = true;
      state.boltCooldown = Math.max(0.24, 0.95 / Math.max(0.25, boltInt));
    }
  }

  for (let i = state.bolts.length - 1; i >= 0; i--) {
    state.bolts[i].life += safeDt;
    if (state.bolts[i].life >= state.bolts[i].maxLife) {
      state.bolts.splice(i, 1);
    }
  }

  // 5. Blackbody Thermal Welding Sparks + Mid-Air Spark Forking
  if (energyCfg.enabled && energyCfg.thermalSparks.enabled && ignition > 0.08) {
    const targetSparks = Math.round(18 * normIntensity(energyCfg.thermalSparks.intensity) * (0.4 + ignition));
    if (state.sparks.length < targetSparks && Math.random() < 0.65) {
      const ang = Math.random() * Math.PI * 2;
      const sx = cx + Math.cos(ang) * activeRadius;
      const sy = cy + Math.sin(ang) * activeRadius;
      const tangent = ang + Math.PI * 0.5;
      const sp = 0.08 + Math.random() * 0.24;
      state.sparks.push({
        x: sx,
        y: sy,
        vx: Math.cos(tangent) * sp + Math.cos(ang) * 0.08,
        vy: Math.sin(tangent) * sp + Math.sin(ang) * 0.08,
        temp: 0.85 + Math.random() * 0.15,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.65,
        size: 1.2 + Math.random() * 1.5,
        canFork: energyCfg.thermalSparks.forking && Math.random() < 0.28,
      });
    }
  }

  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const sp = state.sparks[i];
    sp.life += safeDt;
    if (sp.life >= sp.maxLife) {
      state.sparks.splice(i, 1);
      continue;
    }
    sp.x += sp.vx * safeDt;
    sp.y += sp.vy * safeDt;
    sp.vy += 0.06 * safeDt;
    sp.temp = Math.max(0, 1 - sp.life / sp.maxLife);

    // Mid-air micro-explosion spark-forking!
    if (sp.canFork && sp.life > sp.maxLife * 0.45 && state.sparks.length < 95) {
      sp.canFork = false;
      for (let f = 0; f < 2; f++) {
        const fa = Math.atan2(sp.vy, sp.vx) + (f === 0 ? 0.55 : -0.55);
        const speed = Math.hypot(sp.vx, sp.vy) * 0.72;
        state.sparks.push({
          x: sp.x,
          y: sp.y,
          vx: Math.cos(fa) * speed,
          vy: Math.sin(fa) * speed,
          temp: Math.min(1, sp.temp + 0.25),
          life: 0,
          maxLife: sp.maxLife * 0.45,
          size: sp.size * 0.75,
          canFork: false,
        });
      }
    }
  }

  // 6. Nebula Cloud Rotation
  for (const c of state.nebula) {
    c.angle += c.speed * safeDt * (0.6 + ignition * 0.8);
  }

  return { shatteredThisTick, boltSpawnedThisTick, activeRadius };
}

/**
 * Draws a concave 4-point diamond optical star flare (NEVER raw `+` crosshairs).
 */
function drawConcaveDiamondStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  color: string,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -outerR);
  ctx.quadraticCurveTo(innerR * 0.4, -innerR * 0.4, outerR, 0);
  ctx.quadraticCurveTo(innerR * 0.4, innerR * 0.4, 0, outerR);
  ctx.quadraticCurveTo(-innerR * 0.4, innerR * 0.4, -outerR, 0);
  ctx.quadraticCurveTo(-innerR * 0.4, -innerR * 0.4, 0, -outerR);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the complete v3.0 Energy VFX & Shatter Sprite Pack onto an offscreen buffer,
 * punches out the Foreground Subject Occlusion Polygon via `destination-out` + `blur(2.5px)`
 * with ZERO visible outline stroke, and blits cleanly onto `targetCtx`.
 */
export function renderVfxEngineToCanvas(
  targetCtx: CanvasRenderingContext2D,
  offscreenBuffer: HTMLCanvasElement,
  width: number,
  height: number,
  t: number,
  progress: number,
  state: VfxSimulationState,
  aspectSet: AspectKeyframeSet,
  spriteCfg: SpriteEmitterConfig,
  energyCfg: EnergyVfxPackConfig,
  spriteImages: Array<HTMLImageElement | null>,
  activeRadius: number,
  chargeLevel = 0,
  occlusionBrushImage?: HTMLImageElement | HTMLCanvasElement | null
): void {
  if (!spriteCfg.enabled && !energyCfg.enabled) return;

  if (offscreenBuffer.width !== width || offscreenBuffer.height !== height) {
    offscreenBuffer.width = width;
    offscreenBuffer.height = height;
  }
  const ctx = offscreenBuffer.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, width, height);

  const cx = aspectSet.emitter.x * width;
  const cy = aspectSet.emitter.y * height;
  const minDim = Math.min(width, height);
  const ringPx = activeRadius * minDim;
  const ignition = clamp(progress * 1.1 + chargeLevel * 0.85, 0, 1.45);
  const primaryRgb = hexToRgb(energyCfg.primaryColor);
  const secondaryRgb = hexToRgb(energyCfg.secondaryColor);
  const rimRgb = hexToRgb(spriteCfg.rimColorHex || energyCfg.primaryColor);

  // 1. 8-Cloud Volumetric Nebula Fog (reacts dynamically to lightning flashes)
  if (energyCfg.enabled && energyCfg.volumetricNebula.enabled && ignition > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flashBoost = 1 + state.flashEnergy * 0.85;
    const nebInt = normIntensity(energyCfg.volumetricNebula.intensity);
    for (const cloud of state.nebula) {
      const nx = cx + Math.cos(cloud.angle) * cloud.dist * minDim;
      const ny = cy + Math.sin(cloud.angle) * cloud.dist * minDim;
      const r = cloud.radius * minDim * (0.85 + ignition * 0.3);
      const rgb = cloud.hueShift === 0 ? primaryRgb : secondaryRgb;
      const alpha =
        cloud.alpha *
        nebInt *
        Math.min(1, ignition * 0.9) *
        flashBoost;
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, r);
      g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${clamp(alpha, 0, 0.45).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(nx, ny, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Orbital & Hexagram Pulse Tracers
  if (energyCfg.enabled && energyCfg.orbitalTracers.enabled && ignition > 0.1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const tracerCount = 6;
    const tracerInt = normIntensity(energyCfg.orbitalTracers.intensity);
    for (let i = 0; i < tracerCount; i++) {
      const ang = t * (0.9 + (i % 2) * 0.4) + (i / tracerCount) * Math.PI * 2;
      const tx = cx + Math.cos(ang) * ringPx;
      const ty = cy + Math.sin(ang) * ringPx;
      const tailAng = ang - 0.28;
      ctx.strokeStyle = `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${clamp(0.45 * tracerInt * ignition, 0, 0.85).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.4, minDim * 0.003);
      ctx.beginPath();
      ctx.arc(cx, cy, ringPx, tailAng, ang);
      ctx.stroke();

      const dotG = ctx.createRadialGradient(tx, ty, 0, tx, ty, minDim * 0.018);
      dotG.addColorStop(0, 'rgba(255,255,255,0.95)');
      dotG.addColorStop(0.45, `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},0.6)`);
      dotG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = dotG;
      ctx.beginPath();
      ctx.arc(tx, ty, minDim * 0.018, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Sine-Belly Tapered Crawling Surface Arcs (24 Hz jitter hugging active rune ring)
  if (energyCfg.enabled && energyCfg.crawlingArcs.enabled && ignition > 0.15) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const arcCount = 3;
    const jitterTick = Math.floor(t * 24);
    const arcInt = normIntensity(energyCfg.crawlingArcs.intensity);
    for (let a = 0; a < arcCount; a++) {
      const baseAng = t * (a % 2 === 0 ? 0.55 : -0.45) + a * 2.1;
      const span = 0.55 + arcInt * 0.45;
      const segs = 12;
      for (let s = 0; s < segs; s++) {
        const u0 = s / segs;
        const u1 = (s + 1) / segs;
        const a0 = baseAng + u0 * span;
        const a1 = baseAng + u1 * span;
        const belly = Math.sin(u0 * Math.PI);
        const j0 = Math.sin(jitterTick * 12.7 + s * 3.1 + a * 7.3) * minDim * 0.012 * belly;
        const j1 = Math.sin(jitterTick * 12.7 + (s + 1) * 3.1 + a * 7.3) * minDim * 0.012 * Math.sin(u1 * Math.PI);
        ctx.strokeStyle = `rgba(220, 248, 255, ${clamp(belly * 0.85 * ignition * arcInt, 0, 0.95).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, belly * minDim * 0.0055);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a0) * (ringPx + j0), cy + Math.sin(a0) * (ringPx + j0));
        ctx.lineTo(cx + Math.cos(a1) * (ringPx + j1), cy + Math.sin(a1) * (ringPx + j1));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4. Floating Sprites (Zero-G Drift + Directional Emitter-Facing Rim-Warming)
  if (spriteCfg.enabled) {
    for (const sp of state.sprites) {
      const px = sp.x * width;
      const py = sp.y * height;
      const sz = sp.size * minDim;
      const fade = sp.cooldown > 0 ? clamp(1 - sp.cooldown / 0.45, 0.15, 1) : 1;
      const img = spriteImages[sp.variantIdx % Math.max(1, spriteImages.length)] ?? null;

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(px, py);
      ctx.rotate(sp.rot);

      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
      } else {
        // Fallback crisp faceted volcanic obsidian polygon if no custom PNG uploaded yet
        ctx.fillStyle = '#1f2430';
        ctx.beginPath();
        ctx.moveTo(-sz * 0.45, -sz * 0.12);
        ctx.lineTo(-sz * 0.14, -sz * 0.44);
        ctx.lineTo(sz * 0.36, -sz * 0.28);
        ctx.lineTo(sz * 0.46, sz * 0.18);
        ctx.lineTo(sz * 0.08, sz * 0.42);
        ctx.lineTo(-sz * 0.34, sz * 0.28);
        ctx.closePath();
        ctx.fill();
      }

      // Directional Emitter-Facing Rim-Warming highlight
      if (spriteCfg.rimWarming && ignition > 0.04) {
        const angToEmitter = Math.atan2(cy - py, cx - px) - sp.rot;
        const rimX = Math.cos(angToEmitter) * sz * 0.36;
        const rimY = Math.sin(angToEmitter) * sz * 0.36;
        ctx.globalCompositeOperation = 'lighter';
        const rimGrad = ctx.createRadialGradient(rimX, rimY, 0, rimX, rimY, sz * 0.52);
        rimGrad.addColorStop(
          0,
          `rgba(${rimRgb[0]},${rimRgb[1]},${rimRgb[2]},${clamp(0.45 * ignition, 0, 0.72).toFixed(3)})`
        );
        rimGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Shattered Sub-Cropped Rotating Fragments with Molten Edge Glow
    for (const f of state.fragments) {
      const u = f.life / f.maxLife;
      const alpha = clamp(1 - u, 0, 1);
      const px = f.x * width;
      const py = f.y * height;
      const sz = f.size * minDim;
      const img = spriteImages[f.variantIdx % Math.max(1, spriteImages.length)] ?? null;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px, py);
      ctx.rotate(f.rot);

      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(
          img,
          f.sx * img.naturalWidth,
          f.sy * img.naturalHeight,
          f.sw * img.naturalWidth,
          f.sh * img.naturalHeight,
          -sz * 0.5,
          -sz * 0.5,
          sz,
          sz
        );
      } else {
        ctx.fillStyle = '#2b303f';
        ctx.beginPath();
        ctx.moveTo(-sz * 0.45, -sz * 0.2);
        ctx.lineTo(sz * 0.4, -sz * 0.35);
        ctx.lineTo(sz * 0.3, sz * 0.4);
        ctx.lineTo(-sz * 0.35, sz * 0.25);
        ctx.closePath();
        ctx.fill();
      }

      // Molten edge glow fading as fragment cools
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 196, 110, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-sz * 0.32, -sz * 0.32, sz * 0.64, sz * 0.64);
      ctx.restore();
    }

    // 6. Expanding Shatter Dust Plumes & Localized Impact Ripples
    for (const d of state.dustPuffs) {
      const alpha = clamp(1 - d.life / d.maxLife, 0, 1) * 0.34;
      const px = d.x * width;
      const py = d.y * height;
      const r = d.radius * minDim;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(203, 213, 225, ${alpha.toFixed(3)})`);
      g.addColorStop(0.5, `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${(alpha * 0.45).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const r of state.impactRings) {
      const alpha = clamp(1 - r.life / r.maxLife, 0, 1) * 0.82;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, 2.8 * (1 - r.life / r.maxLife));
      ctx.beginPath();
      ctx.arc(r.x * width, r.y * height, r.radius * minDim, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Tapered Dielectric Plasma Bolts with White-Hot Root Corona Hotspot & Branches
  if (energyCfg.enabled && energyCfg.dielectricBolts.enabled) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bolt of state.bolts) {
      const decay = Math.exp((-bolt.life / bolt.maxLife) * 2.8);
      if (decay <= 0.04) continue;

      // White-hot root corona hotspot
      const rx = bolt.rootX * width;
      const ry = bolt.rootY * height;
      const coronaR = minDim * 0.03 * decay;
      const rootG = ctx.createRadialGradient(rx, ry, 0, rx, ry, coronaR);
      rootG.addColorStop(0, `rgba(255,255,255,${(0.92 * decay).toFixed(3)})`);
      rootG.addColorStop(0.45, `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${(0.55 * decay).toFixed(3)})`);
      rootG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rootG;
      ctx.beginPath();
      ctx.arc(rx, ry, coronaR, 0, Math.PI * 2);
      ctx.fill();

      // Segment-by-segment tapered main trunk (thick root -> razor tip)
      const drawTaperedPath = (pts: Array<[number, number]>, baseW: number) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const taper = 1 - (i / Math.max(1, pts.length - 1)) * 0.78;
          const x0 = pts[i][0] * width;
          const y0 = pts[i][1] * height;
          const x1 = pts[i + 1][0] * width;
          const y1 = pts[i + 1][1] * height;

          // Outer glow sheath
          ctx.strokeStyle = `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${(0.48 * decay).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, baseW * taper * 2.1);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // White-hot plasma core
          ctx.strokeStyle = `rgba(255,255,255,${(0.92 * decay).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.65, baseW * taper * 0.85);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      };

      drawTaperedPath(bolt.points, bolt.width);
      for (const br of bolt.branches) {
        drawTaperedPath(br, bolt.width * 0.55);
      }

      // Strike-node flash at tip
      const tx = bolt.tipX * width;
      const ty = bolt.tipY * height;
      drawConcaveDiamondStar(ctx, tx, ty, minDim * 0.022 * decay, minDim * 0.0045, '#ffffff', decay * 0.85);
    }
    ctx.restore();
  }

  // 8. Blackbody Thermal Welding Sparks
  if (state.sparks.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sp of state.sparks) {
      const px = sp.x * width;
      const py = sp.y * height;
      const tailX = px - sp.vx * width * 0.035;
      const tailY = py - sp.vy * height * 0.035;
      ctx.strokeStyle = computeBlackbodySparkColor(sp.temp, primaryRgb);
      ctx.lineWidth = sp.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 9. Cinema Optical Polish: Vertically Feathered Elliptical Gaussian Anamorphic Lens Flare (NEVER fillRect!)
  if (energyCfg.enabled && energyCfg.anamorphicFlare.enabled && ignition > 0.14) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flareStrength =
      clamp(ignition * normIntensity(energyCfg.anamorphicFlare.intensity) * (0.65 + state.flashEnergy * 0.5), 0, 1.1);
    const rx = width * (0.32 + chargeLevel * 0.18);
    const ry = Math.max(6, height * 0.032);
    ctx.translate(cx, cy);
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, `rgba(255, 255, 255, ${(0.55 * flareStrength).toFixed(3)})`);
    grad.addColorStop(
      0.24,
      `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${(0.38 * flareStrength).toFixed(3)})`
    );
    grad.addColorStop(
      0.65,
      `rgba(${secondaryRgb[0]},${secondaryRgb[1]},${secondaryRgb[2]},${(0.14 * flareStrength).toFixed(3)})`
    );
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 10. Concave 4-Point Diamond Optical Star Flares (NEVER raw + crosshairs!)
  if (energyCfg.enabled && energyCfg.diamondStarFlares.enabled && ignition > 0.18) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const starAlpha = clamp(
      ignition * normIntensity(energyCfg.diamondStarFlares.intensity) * (0.55 + 0.35 * Math.sin(t * 3.8)),
      0,
      0.95
    );
    drawConcaveDiamondStar(ctx, cx, cy, minDim * 0.095, minDim * 0.016, '#ffffff', starAlpha);
    // Cardinal perimeter glints along the active rune ring
    for (let k = 0; k < 4; k++) {
      const ang = t * 0.35 + (k * Math.PI) / 2;
      const sx = cx + Math.cos(ang) * ringPx;
      const sy = cy + Math.sin(ang) * ringPx;
      const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.4 + k * 1.7));
      drawConcaveDiamondStar(
        ctx,
        sx,
        sy,
        minDim * 0.038 * twinkle,
        minDim * 0.007,
        energyCfg.primaryColor,
        starAlpha * 0.8 * twinkle
      );
    }
    ctx.restore();
  }

  // 11. Foreground Subject 2.5D Occlusion Punch-Out (`destination-out` + `blur(2.5px)` + ZERO visible outline stroke)
  applyOcclusionMaskToCanvas(
    ctx,
    width,
    height,
    aspectSet.occlusionPolygon,
    aspectSet.occlusionFeatherPx ?? 2.5,
    occlusionBrushImage
  );

  // Blit final 2.5D-occluded VFX buffer onto target overlay canvas
  targetCtx.drawImage(offscreenBuffer, 0, 0);
}
