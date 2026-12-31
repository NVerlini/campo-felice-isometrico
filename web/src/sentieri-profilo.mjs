/**
 * Sentieri e montagna: metriche altimetriche, profilo SVG interattivo e GPX 1.1.
 * Modulo puro, usato sia dallo script che campiona il DEM sia dal client.
 *
 * Riduzione rumore DEM (Copernicus GLO-30):
 * - Smoothing leggero a 3 punti con pesi [0.25, 0.5, 0.25] (estremi invariati)
 *   per attenuare micro-oscillazioni su creste e pareti ripide.
 * - Soglia di isteresi predefinita di 8 m per il calcolo di D+ e D-, così da non
 *   gonfiare i dislivelli cumulati con il rumore altimetrico del DEM.
 * - Quando un tracciato ha più tronconi separati, le metriche (distanza, D+, D-)
 *   e il profilo SVG vengono calcolati rigorosamente dentro ciascun troncone,
 *   senza mai collegare artificialmente tronconi non contigui.
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

const R = 6371008.8;
const rad = (g) => (g * Math.PI) / 180;

export const SOGLIA_ISTERESI_DEM_M = 8;

/** Distanza orizzontale (haversine) in metri tra due punti [lat, lon]. */
export function distanzaM(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Smoothing leggero a 3 punti [0.25, 0.5, 0.25] per ridurre il rumore del DEM. */
export function smussaQuote(quote) {
  const n = quote.length;
  if (n < 3) return quote.slice();
  const out = new Array(n);
  out[0] = quote[0];
  out[n - 1] = quote[n - 1];
  for (let i = 1; i < n - 1; i++) {
    const a = quote[i - 1], b = quote[i], c = quote[i + 1];
    out[i] = Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)
      ? 0.25 * a + 0.5 * b + 0.25 * c
      : b;
  }
  return out;
}

/** Dislivello cumulato con smoothing leggero + isteresi (default 8 m) per filtrare il rumore del DEM. */
export function dislivelli(quote, soglia = SOGLIA_ISTERESI_DEM_M) {
  let pos = 0;
  let neg = 0;
  const q = smussaQuote(quote.filter((x) => Number.isFinite(x)));
  if (!q.length) return { pos: 0, neg: 0 };
  let rif = q[0];
  for (const x of q) {
    const d = x - rif;
    if (d >= soglia) { pos += d; rif = x; }
    else if (d <= -soglia) { neg -= d; rif = x; }
  }
  return { pos: Math.round(pos), neg: Math.round(neg) };
}

/** Tempo di percorrenza CAI/DAV: 4 km/h piano, 300 m/h salita, 500 m/h discesa. */
export function tempoCai(km, dPos, dNeg) {
  const orizz = km / 4;
  const vert = dPos / 300 + dNeg / 500;
  const ore = Math.max(orizz, vert) + Math.min(orizz, vert) / 2;
  return Math.max(5, Math.round((ore * 60) / 5) * 5);
}

export function formatTempo(min, lang = "it") {
  if (!Number.isFinite(min) || min <= 0) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return m + " min";
  return h + (lang === "en" ? "h" : " h") + (m ? " " + m + " min" : "");
}

/** Profilo a passo costante dentro una singola serie [distM, ele], con indice troncone opzionale. */
export function ricampionaProfilo(serie, n = 36, segIdx = 0) {
  const s = serie.filter((p) => Number.isFinite(p[1]));
  if (!s.length) return [];
  const dStart = s[0][0];
  const dEnd = s[s.length - 1][0];
  const span = dEnd - dStart;
  if (span <= 0 || s.length === 1) return [[Math.round(dStart / 10) / 100, Math.round(s[0][1]), segIdx]];
  const out = [];
  let j = 0;
  const count = Math.max(2, n);
  for (let k = 0; k < count; k++) {
    const d = dStart + (span * k) / (count - 1);
    while (j < s.length - 2 && s[j + 1][0] < d) j++;
    const [d0, e0] = s[j];
    const [d1, e1] = s[j + 1];
    const t = d1 > d0 ? Math.min(1, Math.max(0, (d - d0) / (d1 - d0))) : 0;
    out.push([Math.round(d / 10) / 100, Math.round(e0 + (e1 - e0) * t), segIdx]);
  }
  return out;
}

/**
 * Metriche di un tracciato fatto di tronconi [[lat, lon, ele], ...].
 * Distanza, D+ e D- si sommano SOLO dentro ogni troncone (mai tra tronconi separati).
 * Ogni punto del profilo porta [distKm, eleM, segIdx] così l'SVG non traccia mai
 * segmenti inventati tra tronconi non contigui.
 */
export function metricheTraccia(tratti, { soglia = SOGLIA_ISTERESI_DEM_M, puntiProfilo = 36 } = {}) {
  const seriePerTratto = [];
  let distTot = 0;
  let dPos = 0;
  let dNeg = 0;
  const tutteQuote = [];

  for (const tr of tratti || []) {
    if (!Array.isArray(tr) || tr.length < 2) continue;
    const rawEle = tr.map((p) => p[2]);
    const smoothEle = smussaQuote(rawEle);
    const serie = [];
    for (let i = 0; i < tr.length; i++) {
      if (i > 0) distTot += distanzaM(tr[i - 1], tr[i]);
      const e = smoothEle[i];
      if (Number.isFinite(e)) tutteQuote.push(e);
      serie.push([distTot, e]);
    }
    const d = dislivelli(rawEle, soglia);
    dPos += d.pos;
    dNeg += d.neg;
    seriePerTratto.push(serie);
  }

  // Distribuisce i punti del profilo proporzionalmente alla lunghezza di ciascun troncone
  const profilo = [];
  const totDist = distTot || 1;
  for (let idx = 0; idx < seriePerTratto.length; idx++) {
    const s = seriePerTratto[idx];
    const span = s[s.length - 1][0] - s[0][0];
    const nPts = seriePerTratto.length === 1
      ? puntiProfilo
      : Math.max(2, Math.round((span / totDist) * puntiProfilo));
    profilo.push(...ricampionaProfilo(s, nPts, idx));
  }

  const km = distTot / 1000;
  const lunghezzaKm = Math.round(km * 100) / 100;
  const quotaMinM = tutteQuote.length ? Math.round(Math.min(...tutteQuote)) : null;
  const quotaMaxM = tutteQuote.length ? Math.round(Math.max(...tutteQuote)) : null;
  return {
    lunghezzaKm,
    quotaMinM,
    quotaMaxM,
    dislivelloM: quotaMinM != null && quotaMaxM != null ? quotaMaxM - quotaMinM : null,
    dislivelloPosM: dPos,
    dislivelloNegM: dNeg,
    tempoMin: tempoCai(km, dPos, dNeg),
    profilo,
  };
}

const escXml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/** GPX 1.1 standard: un <trkseg> separato per ogni troncone, solo nome e attribuzione OSM ODbL. */
export function creaGpx({ nome, tratti }) {
  const righe = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Campo Felice Isometrico" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
    "  <metadata>",
    "    <name>" + escXml(nome) + "</name>",
    '    <copyright author="OpenStreetMap contributors"><license>https://opendatacommons.org/licenses/odbl/</license></copyright>',
    "  </metadata>",
    "  <trk>",
    "    <name>" + escXml(nome) + "</name>",
  ];
  for (const tr of tratti || []) {
    if (!Array.isArray(tr) || tr.length < 2) continue;
    righe.push("    <trkseg>");
    for (const [lat, lon, ele] of tr) {
      righe.push(
        '      <trkpt lat="' + Number(lat).toFixed(6) + '" lon="' + Number(lon).toFixed(6) + '">' +
        (Number.isFinite(ele) ? "<ele>" + Math.round(ele) + "</ele>" : "") +
        "</trkpt>"
      );
    }
    righe.push("    </trkseg>");
  }
  righe.push("  </trk>", "</gpx>", "");
  return righe.join("\n");
}

/** Nome file sicuro per il download GPX. */
export function nomeFileGpx(ref, titolo) {
  const slug = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const r = slug(ref);
  const t = slug(titolo);
  const base = ["campo-felice", r ? "cai-" + r : "", t].filter(Boolean).join("-");
  return base.slice(0, 90).replace(/-+$/, "") + ".gpx";
}

/** Profilo altimetrico SVG inline: disegna tronconi separati senza mai collegarli con linee inventate. */
export function svgProfilo(profilo, { lang = "it", larghezza = 300, altezza = 112, quotaMin = null, quotaMax = null } = {}) {
  const p = (profilo ?? []).filter((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]));
  const titolo = lang === "en" ? "Elevation profile" : "Profilo altimetrico";
  if (!p.length) return "";
  const pts = p.length === 1 ? [p[0], [p[0][0] + 0.01, p[0][1], p[0][2] ?? 0]] : p;
  const ml = 46;
  const mr = 8;
  const mt = 10;
  const mb = 20;
  const w = larghezza - ml - mr;
  const h = altezza - mt - mb;
  const dMax = pts[pts.length - 1][0] || 1;
  let eMin = Math.min(...pts.map((x) => x[1]), ...(Number.isFinite(quotaMin) ? [quotaMin] : []));
  let eMax = Math.max(...pts.map((x) => x[1]), ...(Number.isFinite(quotaMax) ? [quotaMax] : []));
  const minReale = eMin;
  const maxReale = eMax;
  if (eMax - eMin < 20) { const c = (eMax + eMin) / 2; eMin = c - 10; eMax = c + 10; }
  const X = (d) => ml + (d / dMax) * w;
  const Y = (e) => mt + (1 - (e - eMin) / (eMax - eMin)) * h;

  // Raggruppa per segIdx così eventuali tronconi non contigui non vengono collegati da una linea finta
  const gruppi = [];
  for (const pt of pts) {
    const seg = pt[2] ?? 0;
    if (!gruppi.length || gruppi[gruppi.length - 1].seg !== seg) {
      gruppi.push({ seg, pts: [pt] });
    } else {
      gruppi[gruppi.length - 1].pts.push(pt);
    }
  }

  let pathsHtml = "";
  for (const g of gruppi) {
    if (g.pts.length < 2) continue;
    const linea = g.pts.map((q, i) => (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1)).join(" ");
    const area = linea + " L" + X(g.pts[g.pts.length - 1][0]).toFixed(1) + " " + (mt + h) + " L" + X(g.pts[0][0]).toFixed(1) + " " + (mt + h) + " Z";
    pathsHtml += '<path class="area" d="' + area + '"/><path class="linea" d="' + linea + '"/>';
  }

  const km = (d) => (lang === "en" ? d.toFixed(2).replace(/\.?0+$/, "") : d.toFixed(2).replace(/\.?0+$/, "").replace(".", ","));
  const desc = (lang === "en" ? "Distance " : "Distanza ") + km(dMax) + " km, " + (lang === "en" ? "elevation " : "quota ") + minReale + "–" + maxReale + " m";
  const eMid = Math.round((minReale + maxReale) / 2);
  return (
    '<svg class="profilo-svg" viewBox="0 0 ' + larghezza + " " + altezza + '" data-ml="' + ml + '" data-mr="' + mr + '" data-mt="' + mt + '" data-mb="' + mb + '" data-dmax="' + dMax + '" data-emin="' + eMin + '" data-emax="' + eMax + '" role="img" aria-label="' + titolo + ": " + desc + '" xmlns="http://www.w3.org/2000/svg">' +
    "<title>" + titolo + "</title>" +
    '<line class="asse" x1="' + ml + '" y1="' + (mt + h) + '" x2="' + (ml + w) + '" y2="' + (mt + h) + '"/>' +
    '<line class="griglia" x1="' + ml + '" y1="' + Y(maxReale).toFixed(1) + '" x2="' + (ml + w) + '" y2="' + Y(maxReale).toFixed(1) + '"/>' +
    '<line class="griglia" x1="' + ml + '" y1="' + Y(eMid).toFixed(1) + '" x2="' + (ml + w) + '" y2="' + Y(eMid).toFixed(1) + '"/>' +
    pathsHtml +
    '<line class="cursore" x1="' + ml + '" y1="' + mt + '" x2="' + ml + '" y2="' + (mt + h) + '" hidden/>' +
    '<circle class="cursore-pt" cx="' + ml + '" cy="' + mt + '" r="3.5" hidden/>' +
    '<text class="lbl-y" x="' + (ml - 5) + '" y="' + (Y(maxReale) + 3).toFixed(1) + '" text-anchor="end">' + maxReale + " m</text>" +
    '<text class="lbl-y" x="' + (ml - 5) + '" y="' + (Y(minReale) + 3).toFixed(1) + '" text-anchor="end">' + minReale + " m</text>" +
    '<text class="lbl-x" x="' + ml + '" y="' + (altezza - 5) + '" text-anchor="start">0 km</text>' +
    '<text class="lbl-x" x="' + (ml + w) + '" y="' + (altezza - 5) + '" text-anchor="end">' + km(dMax) + " km</text>" +
    "</svg>"
  );
}
