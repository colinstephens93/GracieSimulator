// Gracie's postures.
//
// Her hindquarters and forequarters go down independently, which gives four corner
// poses.  Anything in between is a natural in-between, so she can change her mind
// half way through sitting down.
//
//             front up        front down
//  hind up    stand           bow (play-bow, stretching)
//  hind down  sit             lie
//
// Lengths are metres from the standing pose, angles are degrees.  Feet are given for
// her left side, as positions of the paw joint on the ground, and mirrored for the right.

export const STAND = {
  hy: 0, hz: 0, hp: 0,                 // hips: height, forward, pitch
  s1: 0, s2: 0, ch: 0,                 // spine and chest pitch
  n1: 7, n2: 5,                        // neck pitch
  fx: 0.069, fy: 0.030, fz: 0.126, fhp: 0, fpp: 0, fsc: 0, fel: 0.10,  // front paw, pastern, paw, shoulder slide, elbow out
  bx: 0.070, by: 0.030, bz: -0.206, bfp: 0, bpp: 0, bkn: 0.18, bku: 0, // back paw, hock, paw, knee out, knee up
  t1: 0, t2: 0, t3: 0, t4: 0, t5: 0,   // tail, base to tip
};

export const SIT = {
  hy: -0.246, hz: 0.082, hp: -47,
  s1: 3, s2: 4, ch: 6,
  n1: 16, n2: 13,
  fx: 0.064, fy: 0.030, fz: 0.126, fhp: 0, fpp: 0, fsc: -4, fel: 0.10,
  bx: 0.112, by: 0.026, bz: -0.006, bfp: -78, bpp: 0, bkn: 0.62, bku: 0.35,
  t1: 18, t2: -18, t3: -18, t4: -14, t5: -18,
};

export const LIE = {
  hy: -0.200, hz: 0.010, hp: -2,
  s1: 0, s2: 0, ch: -2,
  n1: 14, n2: 9,
  fx: 0.078, fy: 0.026, fz: 0.325, fhp: -84, fpp: 0, fsc: -12, fel: 0.55,
  bx: 0.142, by: 0.026, bz: -0.085, bfp: -82, bpp: 0, bkn: 1.05, bku: 0.05,
  t1: -76, t2: -9, t3: 2, t4: -4, t5: -18,
};

export const BOW = {
  hy: 0.004, hz: -0.045, hp: 25,
  s1: 5, s2: 3, ch: -8,
  n1: -26, n2: -16,
  fx: 0.080, fy: 0.026, fz: 0.320, fhp: -74, fpp: 0, fsc: -18, fel: 0.35,
  bx: 0.074, by: 0.030, bz: -0.215, bfp: 4, bpp: 0, bkn: 0.18, bku: 0,
  t1: 12, t2: 2, t3: 0, t4: 0, t5: 0,
};

export const KEYS = Object.keys(STAND);

/** Blend the four corners.  h = hind down 0..1, f = front down 0..1. */
export function blendPose(out, h, f) {
  const a = (1 - h) * (1 - f), b = h * (1 - f), c = h * f, d = (1 - h) * f;
  for (const k of KEYS) out[k] = STAND[k] * a + SIT[k] * b + LIE[k] * c + BOW[k] * d;
  return out;
}
