/**
 * Zero termico e vento in quota (previsione 24–48 h da Open-Meteo Forecast).
 * Modulo puro, senza dipendenze DOM.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

const PUNTI_CARDINALI = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
const PUNTI_CARDINALI_EN = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function direzioneVento(gradi, lang = "it") {
  if (!Number.isFinite(gradi)) return "";
  const idx = Math.round((((gradi % 360) + 360) % 360) / 45) % 8;
  return (lang === "en" ? PUNTI_CARDINALI_EN : PUNTI_CARDINALI)[idx];
}

/**
 * Estrae riepilogo 24h / 48h e fasce ogni 6 ore dal blocco `hourly` di Open-Meteo.
 * Campi usati: time, freezing_level_height, wind_speed_10m, wind_gusts_10m, wind_direction_10m, snowfall.
 */
export function riepilogoQuota(hourly, oraMs = Date.now()) {
  if (!hourly || !Array.isArray(hourly.time) || !hourly.time.length) return null;
  const times = hourly.time;
  const fl = hourly.freezing_level_height || [];
  const ws = hourly.wind_speed_10m || [];
  const wg = hourly.wind_gusts_10m || [];
  const wd = hourly.wind_direction_10m || [];
  const sn = hourly.snowfall || [];

  // Trova l'indice più vicino all'ora corrente (Europe/Rome)
  let start = 0;
  for (let i = 0; i < times.length; i++) {
    const tMs = Date.parse(times[i]);
    if (Number.isFinite(tMs) && tMs <= oraMs) start = i;
  }

  const end24 = Math.min(times.length, start + 24);
  const end48 = Math.min(times.length, start + 48);
  if (end48 <= start) return null;

  let ztMin = Infinity, ztMax = -Infinity;
  let ventoMax24 = 0, rafficheMax24 = 0;
  let ventoMax48 = 0, rafficheMax48 = 0;
  let neve24 = 0, neve48 = 0;

  for (let i = start; i < end48; i++) {
    const z = Number(fl[i]);
    const v = Number(ws[i]);
    const r = Number(wg[i]);
    const s = Number(sn[i]);
    if (Number.isFinite(z)) {
      if (z < ztMin) ztMin = z;
      if (z > ztMax) ztMax = z;
    }
    if (Number.isFinite(v)) {
      if (v > ventoMax48) ventoMax48 = v;
      if (i < end24 && v > ventoMax24) ventoMax24 = v;
    }
    if (Number.isFinite(r)) {
      if (r > rafficheMax48) rafficheMax48 = r;
      if (i < end24 && r > rafficheMax24) rafficheMax24 = r;
    }
    if (Number.isFinite(s) && s > 0) {
      neve48 += s;
      if (i < end24) neve24 += s;
    }
  }

  const fasce = [];
  for (let i = start; i < end48; i += 6) {
    const t = String(times[i] || "");
    const ora = t.length >= 16 ? t.slice(11, 16) : t;
    const giorno = t.length >= 10 ? t.slice(8, 10) + "/" + t.slice(5, 7) : "";
    fasce.push({
      giorno,
      ora,
      zeroTermicoM: Number.isFinite(Number(fl[i])) ? Math.round(Number(fl[i])) : null,
      ventoKmh: Number.isFinite(Number(ws[i])) ? Math.round(Number(ws[i])) : null,
      rafficheKmh: Number.isFinite(Number(wg[i])) ? Math.round(Number(wg[i])) : null,
      dirDeg: Number.isFinite(Number(wd[i])) ? Number(wd[i]) : null,
      neveCm: Number.isFinite(Number(sn[i])) ? +(Number(sn[i])).toFixed(1) : 0,
    });
  }

  const ztAttuale = Number.isFinite(Number(fl[start])) ? Math.round(Number(fl[start])) : null;
  if (ztAttuale == null && !Number.isFinite(ztMin)) return null;

  return {
    zeroTermicoAttualeM: ztAttuale,
    zeroTermicoMinM: Number.isFinite(ztMin) ? Math.round(ztMin) : null,
    zeroTermicoMaxM: Number.isFinite(ztMax) ? Math.round(ztMax) : null,
    ventoMax24Kmh: Math.round(ventoMax24),
    rafficheMax24Kmh: Math.round(rafficheMax24),
    ventoMax48Kmh: Math.round(ventoMax48),
    rafficheMax48Kmh: Math.round(rafficheMax48),
    neve24hCm: +(neve24).toFixed(1),
    neve48hCm: +(neve48).toFixed(1),
    fasce: fasce.slice(0, 8),
  };
}
