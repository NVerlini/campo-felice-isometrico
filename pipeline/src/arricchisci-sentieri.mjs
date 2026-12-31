/**
 * Arricchisce web/public/dati/sentieri.json con profilo altimetrico dal DEM Copernicus
 * e tracciati geografici [[lat, lon, ele], ...] ordinati e deduplicati per GPX 1.1.
 * Garantisce coerenza esatta tra intestazione (km, quote, Δ), profilo SVG e GPX.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apriDem } from "./dem.mjs";
import { distanzaM, metricheTraccia, SOGLIA_ISTERESI_DEM_M } from "../../web/src/sentieri-profilo.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const demPath = path.join(root, "data/raw/dem/Copernicus_DSM_COG_10_N42_00_E013_00_DEM.tif");
const sentieriPath = path.join(root, "web/public/dati/sentieri.json");
const areaPath = path.join(root, "web/public/dati/area.json");
const osmPath = path.join(root, "data/raw/osm/campo-felice-sentieri.json");

const area = JSON.parse(readFileSync(areaPath, "utf8"));
const [south, west, north, east] = area.bboxGeo;
const M = 0.002;
const CLIP_TO_BBOX = false;
const inBbox = (lat, lon) => !CLIP_TO_BBOX || (lat >= south - M && lat <= north + M && lon >= west - M && lon <= east + M);

const dem = await apriDem(demPath);
const osm = JSON.parse(readFileSync(osmPath, "utf8"));
const sentieriData = JSON.parse(readFileSync(sentieriPath, "utf8"));

const relById = new Map();
for (const el of osm.elements || []) {
  if (el.type === "relation") relById.set(el.id, el);
}

function estraiIdRelazioni(st) {
  if (Array.isArray(st.relazioni) && st.relazioni.length) return st.relazioni.map(Number);
  return [...String(st.osm || "").matchAll(/relation\/(\d+)/g)].map((x) => Number(x[1]));
}

function lunghezzaCatenaM(c) {
  let d = 0;
  for (let i = 1; i < c.length; i++) d += distanzaM(c[i - 1], c[i]);
  return d;
}

/**
 * Estrae i way OSM deduplicati per id, li ricuce iterativamente su tutte e 4 le
 * orientazioni degli estremi (entro 40 m) fino a punto fisso, rimuove eventuali
 * frammenti spuri < 80 m (salvo sentieri brevi) e campiona il DEM.
 */
function estraiTrattiGeo(relIds) {
  const seenWays = new Set();
  const catene = [];

  for (const id of relIds) {
    const rel = relById.get(id);
    if (!rel?.members) continue;
    for (const mem of rel.members) {
      if (mem.type !== "way" || !Array.isArray(mem.geometry) || mem.geometry.length < 2) continue;
      if (mem.ref != null) {
        if (seenWays.has(mem.ref)) continue;
        seenWays.add(mem.ref);
      }
      let run = [];
      for (const g of mem.geometry) {
        if (inBbox(g.lat, g.lon)) {
          run.push([g.lat, g.lon]);
        } else {
          if (run.length >= 2) catene.push(run);
          run = [];
        }
      }
      if (run.length >= 2) catene.push(run);
    }
  }
  if (!catene.length) return [];

  // Ricucitura iterativa greedy: unisce sempre la coppia di estremi più vicina entro 40 m
  const TOLL_M = 40;
  for (;;) {
    let bestI = -1, bestJ = -1, bestMode = 0, bestD = TOLL_M;
    for (let i = 0; i < catene.length; i++) {
      const a0 = catene[i][0], a1 = catene[i][catene[i].length - 1];
      for (let j = i + 1; j < catene.length; j++) {
        const b0 = catene[j][0], b1 = catene[j][catene[j].length - 1];
        const d1 = distanzaM(a1, b0); // a + b
        if (d1 < bestD) { bestD = d1; bestI = i; bestJ = j; bestMode = 1; }
        const d2 = distanzaM(a1, b1); // a + rev(b)
        if (d2 < bestD) { bestD = d2; bestI = i; bestJ = j; bestMode = 2; }
        const d3 = distanzaM(a0, b1); // b + a
        if (d3 < bestD) { bestD = d3; bestI = i; bestJ = j; bestMode = 3; }
        const d4 = distanzaM(a0, b0); // rev(b) + a
        if (d4 < bestD) { bestD = d4; bestI = i; bestJ = j; bestMode = 4; }
      }
    }
    if (bestI < 0) break;
    const a = catene[bestI];
    const b = catene[bestJ];
    if (bestMode === 1) catene[bestI] = a.concat(b.slice(1));
    else if (bestMode === 2) catene[bestI] = a.concat(b.slice(0, -1).reverse());
    else if (bestMode === 3) catene[bestI] = b.concat(a.slice(1));
    else if (bestMode === 4) catene[bestI] = b.slice(1).reverse().concat(a);
    catene.splice(bestJ, 1);
  }

  // Ordina per lunghezza decrescente; scarta piccoli monconi residui < 120 m se c'è un troncone principale >= 500 m
  catene.sort((a, b) => lunghezzaCatenaM(b) - lunghezzaCatenaM(a));
  const maxLen = lunghezzaCatenaM(catene[0]);
  const filtrate = maxLen >= 500 ? catene.filter((c) => lunghezzaCatenaM(c) >= 120) : catene;

  // Sottocampiona a passo minimo 20 m (conservando estremi), campiona il DEM e orienta dal basso verso l'alto
  const out = [];
  for (const c of filtrate) {
    const kept = [];
    let prev = null;
    for (let i = 0; i < c.length; i++) {
      const pt = c[i];
      if (i === 0 || i === c.length - 1 || !prev || distanzaM(prev, pt) >= 20) {
        const ele = dem.campione(pt[0], pt[1]);
        kept.push([
          Number(pt[0].toFixed(5)),
          Number(pt[1].toFixed(5)),
          Number.isFinite(ele) ? Math.round(ele) : null,
        ]);
        prev = pt;
      }
    }
    if (kept.length >= 2) out.push(kept);
  }

  // Ordina eventuali tronconi multipli per prossimità spaziale (nearest-neighbor dal troncone principale)
  if (out.length > 1) {
    const ordinati = [out[0]];
    const rest = out.slice(1);
    while (rest.length) {
      const fine = ordinati[ordinati.length - 1][ordinati[ordinati.length - 1].length - 1];
      let bi = 0, brev = false, bd = Infinity;
      for (let i = 0; i < rest.length; i++) {
        const d0 = distanzaM(fine, rest[i][0]);
        const d1 = distanzaM(fine, rest[i][rest[i].length - 1]);
        if (d0 < bd) { bd = d0; bi = i; brev = false; }
        if (d1 < bd) { bd = d1; bi = i; brev = true; }
      }
      const next = rest.splice(bi, 1)[0];
      ordinati.push(brev ? next.reverse() : next);
    }
    return ordinati;
  }
  return out;
}

for (const st of sentieriData.sentieri || []) {
  const relIds = estraiIdRelazioni(st);
  const trattiGeo = estraiTrattiGeo(relIds);
  if (!trattiGeo.length) continue;
  const m = metricheTraccia(trattiGeo, { soglia: SOGLIA_ISTERESI_DEM_M, puntiProfilo: 36 });
  // Coerenza 100% tra intestazione, profilo SVG e GPX
  st.lunghezzaKm = m.lunghezzaKm;
  st.quotaMinM = m.quotaMinM;
  st.quotaMaxM = m.quotaMaxM;
  st.dislivelloM = m.dislivelloM;
  st.dislivelloPosM = m.dislivelloPosM;
  st.dislivelloNegM = m.dislivelloNegM;
  st.tempoMin = m.tempoMin;
  st.profilo = m.profilo;
  st.trattiGeo = trattiGeo;
  console.log(`  ${st.id.padEnd(18)} seg:${trattiGeo.length}  ${m.lunghezzaKm} km  ${m.quotaMinM}–${m.quotaMaxM} m (Δ${m.dislivelloM})  D+${m.dislivelloPosM}m D-${m.dislivelloNegM}m  ${m.tempoMin} min`);
}

writeFileSync(sentieriPath, JSON.stringify(sentieriData, null, 1) + "\n");
console.log("Scritto:", sentieriPath, "bytes:", Buffer.byteLength(JSON.stringify(sentieriData)));
