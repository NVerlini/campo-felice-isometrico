/**
 * Proiezione locale ENU e coordinate pixel d'arte isometriche (heading 315°, pitch 45°).
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const R_TERRA = 6371000;
const rad = (g) => (g * Math.PI) / 180;

export function llhToEcef(lat, lon, h = 0) {
  const phi = rad(lat);
  const lam = rad(lon);
  const N = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  return [
    (N + h) * Math.cos(phi) * Math.cos(lam),
    (N + h) * Math.cos(phi) * Math.sin(lam),
    (N * (1 - E2) + h) * Math.sin(phi),
  ];
}

export function creaQuadro(cfg) {
  const lat0 = cfg.centro.lat;
  const lon0 = cfg.centro.lon;
  const h0 = cfg.centro.h ?? 0;
  const geoidM = cfg.camera.geoidM ?? 48.0;
  const phi = rad(lat0);
  const lam = rad(lon0);

  const east = [-Math.sin(lam), Math.cos(lam), 0];
  const north = [-Math.sin(phi) * Math.cos(lam), -Math.sin(phi) * Math.sin(lam), Math.cos(phi)];
  const up = [Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi)];
  const o = llhToEcef(lat0, lon0, h0);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  function ecefToEnu(p) {
    const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    return [dot(east, d), dot(north, d), dot(up, d)];
  }

  function daLonLat(lonP, latP, hEll = 0) {
    return ecefToEnu(llhToEcef(latP, lonP, hEll));
  }

  function piano(lonP, latP) {
    const [e, n] = daLonLat(lonP, latP, 0);
    return [e, n];
  }

  function suOrtometrico(e, n, quota) {
    return quota + geoidM - (e * e + n * n) / (2 * R_TERRA);
  }

  const heading = rad(cfg.camera.headingDeg ?? 315);
  const pitch = rad(cfg.camera.pitchDeg ?? 45);
  const fwd = [Math.sin(heading), Math.cos(heading), 0];
  const right = [Math.cos(heading), -Math.sin(heading), 0];
  const suSchermo = [fwd[0] * Math.sin(pitch), fwd[1] * Math.sin(pitch), Math.cos(pitch)];
  const mpp = cfg.camera.mpp ?? 1.0;

  // Profondità lungo la direzione di vista (cresce allontanandosi dalla camera)
  const vista = [fwd[0] * Math.cos(pitch), fwd[1] * Math.cos(pitch), -Math.sin(pitch)];

  function pixel(e, n, u) {
    return [
      (e * right[0] + n * right[1] + u * right[2]) / mpp,
      -(e * suSchermo[0] + n * suSchermo[1] + u * suSchermo[2]) / mpp,
    ];
  }

  function profondita(e, n, u) {
    return e * vista[0] + n * vista[1] + u * vista[2];
  }

  function daGeo(lat, lon, quotaOrtometrica) {
    const [e, n] = piano(lon, lat);
    const u = suOrtometrico(e, n, quotaOrtometrica);
    const [x, y] = pixel(e, n, u);
    return { e, n, u, x, y, z: profondita(e, n, u) };
  }

  return { piano, suOrtometrico, pixel, profondita, daGeo, mpp, headingDeg: cfg.camera.headingDeg, pitchDeg: cfg.camera.pitchDeg };
}
