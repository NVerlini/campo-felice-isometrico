/**
 * Raccolta dati geospaziali reali per Campo Felice Isometrico:
 * - Copernicus DEM GLO-30 (tile N42 E013)
 * - Geometrie OpenStreetMap via Overpass API (piste, impianti, strade, galleria, edifici, laghetto, boschi, sentieri, cime)
 * - Griglia quote compatta per il viewer (web/public/dati/quote.json)
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assicuratiDem, apriDem } from "./dem.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CFG = JSON.parse(readFileSync(path.join(ROOT, "config/campo-felice.json"), "utf8"));
const RAW = path.join(ROOT, "data/raw");
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
const USER_AGENT = "campo-felice-isometrico/0.1 (+https://github.com/NVerlini)";

function costruisciQueryOverpass(bbox) {
  const b = bbox.join(",");
  return `[out:json][timeout:45][bbox:${b}];
(
  way["piste:type"];
  way["aerialway"];
  node["aerialway"];
  way["highway"];
  way["building"];
  way["amenity"="parking"];
  way["natural"~"^(water|wood|grassland|scree|bare_rock|heath|scrub)$"];
  way["landuse"~"^(forest|meadow|grass|winter_sports)$"];
  way["waterway"];
  node["natural"~"^(peak|saddle|spring)$"];
  node["historic"];
  node["tourism"~"^(viewpoint|alpine_hut|information)$"];
);
out body geom(${b});`;
}

async function scaricaOverpass(bbox, outFile) {
  if (existsSync(outFile)) {
    const existing = JSON.parse(readFileSync(outFile, "utf8"));
    if (Array.isArray(existing.elements) && existing.elements.length > 100) {
      console.log(`  OSM: uso cache locale (${existing.elements.length} elementi)`);
      return existing;
    }
  }
  const query = costruisciQueryOverpass(bbox);
  let lastErr = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`  OSM: interrogo ${endpoint} per bbox [${bbox.join(", ")}]...`);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": USER_AGENT,
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json.elements)) throw new Error("Risposta Overpass priva di elements");
      mkdirSync(path.dirname(outFile), { recursive: true });
      writeFileSync(outFile, JSON.stringify(json));
      console.log(`  OSM: salvati ${json.elements.length} elementi in ${path.relative(ROOT, outFile)}`);
      return json;
    } catch (err) {
      lastErr = err;
      console.warn(`  OSM: fallito ${endpoint}: ${err.message}`);
    }
  }
  throw new Error(`Impossibile scaricare dati Overpass: ${lastErr?.message}`);
}

function generaGrigliaQuote(dem, bbox) {
  const [s, w, n, e] = bbox;
  const passo = 0.001;
  const righe = [];
  let min = Infinity;
  let max = -Infinity;
  for (let lat = s; lat <= n + 1e-9; lat += passo) {
    const riga = [];
    for (let lon = w; lon <= e + 1e-9; lon += passo) {
      const q = Math.round(dem.campione(lat, lon));
      if (q < min) min = q;
      if (q > max) max = q;
      riga.push(q);
    }
    righe.push(riga);
  }
  return {
    sud: s,
    ovest: w,
    nord: n,
    est: e,
    passo,
    minM: min,
    maxM: max,
    fonte: CFG.dem.licenza,
    righe,
  };
}

async function main() {
  console.log("=== FETCH CAMPO FELICE ISOMETRICO ===");
  const demFile = await assicuratiDem(RAW, CFG.dem);
  const dem = await apriDem(demFile);
  const qCentro = dem.campione(CFG.centro.lat, CFG.centro.lon);
  console.log(`  DEM aperto: ${dem.larghezza}x${dem.altezza}, quota centro Campo Felice = ${qCentro.toFixed(1)} m`);

  const osmFile = path.join(RAW, "osm/campo-felice-geom.json");
  const osm = await scaricaOverpass(CFG.bbox, osmFile);

  const griglia = generaGrigliaQuote(dem, CFG.bbox);
  const quoteOut = path.join(ROOT, "web/public/dati/quote.json");
  mkdirSync(path.dirname(quoteOut), { recursive: true });
  writeFileSync(quoteOut, JSON.stringify(griglia));
  console.log(`  Quote: ${griglia.righe.length}x${griglia.righe[0].length} campioni (${griglia.minM}–${griglia.maxM} m) salvati in web/public/dati/quote.json`);

  let piste = 0, impianti = 0, piloni = 0, stazioni = 0, edifici = 0, strade = 0, boschi = 0, cime = 0;
  for (const el of osm.elements) {
    const t = el.tags || {};
    if (el.type === "way" && t["piste:type"]) piste++;
    if (el.type === "way" && t.aerialway) impianti++;
    if (el.type === "node" && t.aerialway === "pylon") piloni++;
    if (el.type === "node" && t.aerialway === "station") stazioni++;
    if (el.type === "way" && t.building) edifici++;
    if (el.type === "way" && t.highway) strade++;
    if (el.type === "way" && (t.natural === "wood" || t.landuse === "forest")) boschi++;
    if (el.type === "node" && t.natural === "peak") cime++;
  }
  console.log(`  Riepilogo OSM: ${piste} piste, ${impianti} impianti, ${stazioni} stazioni, ${piloni} piloni, ${edifici} edifici, ${strade} strade/sentieri, ${boschi} boschi, ${cime} cime.`);
}

main().catch((err) => {
  console.error("ERRORE FETCH:", err);
  process.exit(1);
});
