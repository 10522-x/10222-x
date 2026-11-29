export const PALETTE = {
  midnightSky: 0x060b18,
  emeraldCore: 0x072d20,
  emeraldDeep: 0x0b4330,
  emeraldMid: 0x146146,
  emeraldGlow: 0x268262,
  champagneGold: 0xe6c37e,
  warmAmber: 0xffb463,
  softGold: 0xf4dfb0,
  rubyJewel: 0xa61731,
  rubyDeep: 0x730e20,
  snowWhite: 0xf4f8fc,
  iceCrystal: 0xe4f3ff,
  hearthGlow: 0xffa046
};

export const TREE_METRICS = {
  baseY: -2.65,
  topY: 4.45,
  height: 7.1,
  baseRadius: 2.55,
  nebulaMinRadius: 4.8,
  nebulaMaxRadius: 13.6,
  particleCount: 24000,
  photoCount: 12,
  goldenAngle: Math.PI * (3 - Math.sqrt(5))
};

/**
 * Evaluates a refined, classic alpine fir silhouette radius at normalized height t in [0, 1]
 * and azimuth angle. Sculpted 9-tier cascading boughs with natural radiating branch lobes.
 */
export function getTreeRadiusAt(t, angle = null) {
  const clamped = Math.max(0, Math.min(1, t));
  const taper = Math.pow(1 - clamped, 0.94);

  const numTiers = 9.0;
  const tierPos = clamped * numTiers;
  const tierIndex = Math.floor(tierPos);
  const tierFrac = tierPos - tierIndex;

  const shelfShape = Math.pow(1.0 - tierFrac, 0.58) * (0.76 + 0.24 * Math.sin(tierFrac * Math.PI));
  const tierScale = 0.78 + 0.36 * shelfShape * (1.0 - clamped * 0.25);

  const skirtBoost = clamped < 0.14 ? 1.0 + Math.pow((0.14 - clamped) / 0.14, 1.4) * 0.12 : 1.0;

  let lobeFactor = 1.0;
  if (angle !== null) {
    const lobes = clamped < 0.35 ? 9 : clamped < 0.7 ? 7 : 5;
    const tierOffset = tierIndex * 1.19;
    const primaryLobe = Math.cos(angle * lobes + tierOffset);
    const secondaryLobe = Math.sin(angle * (lobes + 2) - tierOffset * 0.7);
    const lobeAmp = (0.12 + 0.06 * shelfShape) * (1.0 - clamped * 0.35);
    lobeFactor = 1.0 + (primaryLobe * 0.74 + secondaryLobe * 0.26) * lobeAmp;
  }

  return TREE_METRICS.baseRadius * taper * tierScale * skirtBoost * lobeFactor;
}

export function getBoughDroop(t, rFrac) {
  const tierFrac = (t * 9.0) % 1.0;
  const tipWeight = Math.pow(Math.max(0, Math.min(1, rFrac)), 1.7);
  return tipWeight * (0.24 + 0.14 * (1.0 - tierFrac)) * (1.0 - t * 0.5);
}

export function computeWaveMorph(globalMorph, delay, spread = 0.32) {
  const start = delay * spread;
  const end = start + (1.0 - spread);
  const raw = (globalMorph - start) / Math.max(0.0001, end - start);
  const c = Math.max(0, Math.min(1, raw));
  return c * c * c * (c * (c * 6 - 15) + 10);
}
