/**
 * Alba, tramonto, luce del giorno e orologio esatto nel fuso Europe/Rome (calcolo astronomico NOAA).
 * Coordinate di riferimento: Campo Felice (42.2129 N, 13.4582 E).
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

const rad = Math.PI / 180;
export const CENTRO_CAMPO_FELICE = { lat: 42.2128993, lon: 13.4582128 };

function partiRoma(ms) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Rome",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value])
  );
  return {
    anno: +p.year,
    mese: +p.month,
    giorno: +p.day,
    ora: +p.hour % 24,
    minuto: +p.minute,
  };
}

export function giornoRoma(ms) {
  const p = partiRoma(ms);
  return p.anno + "-" + String(p.mese).padStart(2, "0") + "-" + String(p.giorno).padStart(2, "0");
}

function offsetRoma(ms) {
  const p = partiRoma(ms);
  const utc = Date.UTC(p.anno, p.mese - 1, p.giorno, p.ora, p.minuto);
  return Math.round((utc - Math.floor(ms / 60000) * 60000) / 60000);
}

function julianDay(a, m, g) {
  if (m <= 2) {
    a--;
    m += 12;
  }
  const A = Math.floor(a / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (a + 4716)) + Math.floor(30.6001 * (m + 1)) + g + B - 1524.5;
}

function sole(t) {
  const L0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const C =
    Math.sin(M * rad) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * M * rad) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * M * rad) * 0.000289;
  const omega = 125.04 - 1934.136 * t;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * rad);
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * rad);
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad)) / rad;
  const y = Math.tan((eps / 2) * rad) ** 2;
  const eqt =
    (4 *
      (y * Math.sin(2 * L0 * rad) -
        2 * e * Math.sin(M * rad) +
        4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad) -
        0.5 * y * y * Math.sin(4 * L0 * rad) -
        1.25 * e * e * Math.sin(2 * M * rad))) /
    rad;
  return { decl, eqt };
}

export function albaTramonto(ms, lat = CENTRO_CAMPO_FELICE.lat, lon = CENTRO_CAMPO_FELICE.lon) {
  const p = partiRoma(ms);
  const jd0 = julianDay(p.anno, p.mese, p.giorno);
  const mezzanotteLocaleUtc = Date.UTC(p.anno, p.mese - 1, p.giorno) - offsetRoma(ms) * 60000;
  const off = offsetRoma(mezzanotteLocaleUtc + 12 * 3600000);
  const calc = (alba) => {
    let minuti = 720 - 4 * lon;
    for (let i = 0; i < 3; i++) {
      const t = (jd0 + (minuti - off) / 1440 - 2451545) / 36525;
      const { decl, eqt } = sole(t);
      const cosH =
        Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl * rad)) -
        Math.tan(lat * rad) * Math.tan(decl * rad);
      if (cosH > 1 || cosH < -1) return null;
      const H = Math.acos(cosH) / rad;
      minuti = 720 - 4 * (lon + (alba ? H : -H)) - eqt + off;
    }
    return minuti;
  };
  return { alba: calc(true), tramonto: calc(false), giorno: giornoRoma(ms) };
}

export function oraDaMinuti(min) {
  if (min == null) return "–";
  const m = Math.round(min);
  return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}

function minutiDaOra(hhmm) {
  if (typeof hhmm !== "string" || !/^\d\d:\d\d$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function orariSole(ms = Date.now(), live = null) {
  const calc = albaTramonto(ms, CENTRO_CAMPO_FELICE.lat, CENTRO_CAMPO_FELICE.lon);
  let alba = oraDaMinuti(calc.alba);
  let tramonto = oraDaMinuti(calc.tramonto);
  let fonte = "calcolo";
  const okLive = (iso) => typeof iso === "string" && iso.startsWith(calc.giorno + "T") && /T\d\d:\d\d/.test(iso);
  if (live && okLive(live.alba) && okLive(live.tramonto)) {
    alba = live.alba.split("T")[1].slice(0, 5);
    tramonto = live.tramonto.split("T")[1].slice(0, 5);
    fonte = "open-meteo";
  }
  return { giorno: calc.giorno, alba, tramonto, fonte };
}

export function faseLuce(ms = Date.now(), live = null) {
  const p = partiRoma(ms);
  const nowMin = p.ora * 60 + p.minuto;
  const info = orariSole(ms, live);
  const aMin = minutiDaOra(info.alba) ?? 420;
  const tMin = minutiDaOra(info.tramonto) ?? 1080;

  if (nowMin >= aMin + 35 && nowMin <= tMin - 35) return { fase: "giorno", ...info };
  if (nowMin >= aMin - 35 && nowMin < aMin + 35) return { fase: "alba", ...info };
  if (nowMin > tMin - 35 && nowMin <= tMin + 35) return { fase: "tramonto", ...info };
  return { fase: "notte", ...info };
}

export function oraRoma(ms = Date.now()) {
  const p = partiRoma(ms);
  return String(p.ora).padStart(2, "0") + ":" + String(p.minuto).padStart(2, "0");
}

const fmtOraEsattaRoma = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function oraEsattaRoma(ms = Date.now()) {
  return fmtOraEsattaRoma.format(new Date(ms));
}
