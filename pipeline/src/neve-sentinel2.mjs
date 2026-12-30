/**
 * Estrazione maschera neve reale da Sentinel-2 L2A (Earth Search STAC / AWS COG)
 * e composizione fotorealistica su base estiva isometrica con ombreggiatura DEM.
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fromUrl } from "geotiff";
import sharp from "sharp";
import { apriDem } from "./dem.mjs";
import { creaQuadro } from "./geo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CFG = JSON.parse(readFileSync(path.join(ROOT, "config/campo-felice.json"), "utf8"));
const META_BASE = JSON.parse(readFileSync(path.join(ROOT, "data/derived/campo-felice-base.json"), "utf8"));
const DEM_FILE = path.join(ROOT, "data/raw/dem", `${CFG.dem.tile}.tif`);
const OSM_FILE = path.join(ROOT, "data/raw/osm/campo-felice-geom.json");
const BASE_PNG = path.join(ROOT, "data/derived/campo-felice-base.png");
const OUT_DIR = path.join(ROOT, "data/derived");
const OUT_PNG = path.join(OUT_DIR, "campo-felice-neve-reale.png");
const OUT_MASK = path.join(OUT_DIR, "neve-sentinel2-mask.png");
const OUT_META = path.join(OUT_DIR, "neve-sentinel2-meta.json");

const STAC_URL = "https://earth-search.aws.element84.com/v1/search";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Conversione WGS84 (lat, lon) -> UTM 33N (EPSG:32633)
export function wgs84ToUtm33N(lat, lon) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const ePrime2 = e2 / (1 - e2);
  const k0 = 0.9996;
  const lon0 = (15 * Math.PI) / 180;
  const phi = (lat * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const T = Math.tan(phi) ** 2;
  const C = ePrime2 * Math.cos(phi) ** 2;
  const A = Math.cos(phi) * (lam - lon0);
  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
  const easting =
    500000 +
    k0 *
      N *
      (A +
        ((1 - T + C) * A ** 3) / 6 +
        ((5 - 18 * T + T ** 2 + 72 * C - 58 * ePrime2) * A ** 5) / 120);
  const northing =
    k0 *
    (M +
      N *
        Math.tan(phi) *
        (A ** 2 / 2 +
          ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24 +
          ((61 - 58 * T + T ** 2 + 600 * C - 330 * ePrime2) * A ** 6) / 720));
  return [easting, northing];
}

async function readCogWindow(url, bboxUtm) {
  const tiff = await fromUrl(url);
  const img = await tiff.getImage();
  const [ox, oy] = img.getOrigin();
  const [rx, ry] = img.getResolution();
  const left = Math.max(0, Math.floor((bboxUtm[0] - ox) / rx));
  const right = Math.min(img.getWidth(), Math.ceil((bboxUtm[2] - ox) / rx));
  const top = Math.max(0, Math.floor((bboxUtm[3] - oy) / ry));
  const bottom = Math.min(img.getHeight(), Math.ceil((bboxUtm[1] - oy) / ry));
  const [data] = await img.readRasters({ window: [left, top, right, bottom], samples: [0] });
  return {
    data,
    width: right - left,
    height: bottom - top,
    ox: ox + left * rx,
    oy: oy + top * ry,
    rx,
    ry,
  };
}

function sampleBilinear(grid, w, h, fx, fy) {
  const x0 = clamp(Math.floor(fx), 0, w - 1);
  const y0 = clamp(Math.floor(fy), 0, h - 1);
  const x1 = clamp(x0 + 1, 0, w - 1);
  const y1 = clamp(y0 + 1, 0, h - 1);
  const tx = clamp(fx - x0, 0, 1);
  const ty = clamp(fy - y0, 0, 1);
  const v00 = grid[y0 * w + x0];
  const v10 = grid[y0 * w + x1];
  const v01 = grid[y1 * w + x0];
  const v11 = grid[y1 * w + x1];
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
}

// Rasterizza un triangolo z-buffered scrivendo snowAlpha, hillshade, slope e copertura terreno
function rasterizzaTriangoloMaschera(
  zbuf,
  snowBuf,
  shadeBuf,
  slopeBuf,
  landBuf,
  W,
  H,
  p0,
  p1,
  p2,
  s0,
  s1,
  s2,
  shade,
  slope
) {
  const minX = clamp(Math.floor(Math.min(p0.x, p1.x, p2.x)), 0, W - 1);
  const maxX = clamp(Math.ceil(Math.max(p0.x, p1.x, p2.x)), 0, W - 1);
  const minY = clamp(Math.floor(Math.min(p0.y, p1.y, p2.y)), 0, H - 1);
  const maxY = clamp(Math.ceil(Math.max(p0.y, p1.y, p2.y)), 0, H - 1);

  const area = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
  if (Math.abs(area) < 1e-6) return;
  const invA = 1 / area;

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((p1.x - px) * (p2.y - py) - (p2.x - px) * (p1.y - py)) * invA;
      const w1 = ((p2.x - px) * (p0.y - py) - (p0.x - px) * (p2.y - py)) * invA;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const z = w0 * p0.z + w1 * p1.z + w2 * p2.z;
      const idx = y * W + x;
      if (z < zbuf[idx]) {
        zbuf[idx] = z;
        snowBuf[idx] = clamp(w0 * s0 + w1 * s1 + w2 * s2, 0, 1);
        shadeBuf[idx] = shade;
        slopeBuf[idx] = slope;
        landBuf[idx] = 1;
      }
    }
  }
}

async function cercaScenaSentinel2(bboxGeo, giorni = 20, maxCloudBbox = 35) {
  const [s, w, n, e] = bboxGeo;
  const [xMin, yMin] = wgs84ToUtm33N(s, w);
  const [xMax, yMax] = wgs84ToUtm33N(n, e);
  const bboxUtm = [xMin, yMin, xMax, yMax];

  const fine = new Date();
  const inizio = new Date(fine.getTime() - giorni * 86400_000);
  const url =
    STAC_URL +
    "?" +
    new URLSearchParams({
      collections: "sentinel-2-l2a",
      bbox: `${w},${s},${e},${n}`,
      datetime: `${inizio.toISOString()}/${fine.toISOString()}`,
      limit: "20",
    }).toString();

  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Earth Search STAC HTTP ${res.status}`);
  const stac = await res.json();
  const features = (stac.features || []).sort((a, b) =>
    (b.properties?.datetime || "").localeCompare(a.properties?.datetime || "")
  );

  const valutate = [];
  for (const f of features) {
    if (!f.assets?.scl?.href || !f.assets?.green?.href || !f.assets?.swir16?.href || !f.assets?.nir?.href) continue;
    const scl = await readCogWindow(f.assets.scl.href, bboxUtm);
    let cloudPx = 0;
    let nodataPx = 0;
    for (let i = 0; i < scl.data.length; i++) {
      const v = scl.data[i];
      if (v === 3 || v === 8 || v === 9 || v === 10) cloudPx++;
      else if (v === 0 || v === 1) nodataPx++;
    }
    const cloudPctBbox = (cloudPx / scl.data.length) * 100;
    const nodataPctBbox = (nodataPx / scl.data.length) * 100;
    valutate.push({
      id: f.id,
      datetime: f.properties.datetime,
      tileCloudPct: f.properties["eo:cloud_cover"],
      cloudPctBbox: +cloudPctBbox.toFixed(1),
      nodataPctBbox: +nodataPctBbox.toFixed(1),
      feature: f,
      scl,
    });
    if (cloudPctBbox <= maxCloudBbox && nodataPctBbox < 5) {
      return { scelta: valutate[valutate.length - 1], valutate, bboxUtm };
    }
  }
  return { scelta: null, valutate, bboxUtm };
}

async function main() {
  const t0 = performance.now();
  console.log("=== MASCHERA NEVE REALE SENTINEL-2 L2A — CAMPO FELICE ===");
  mkdirSync(OUT_DIR, { recursive: true });

  const { scelta, valutate, bboxUtm } = await cercaScenaSentinel2(CFG.bbox, 20, 35);
  for (const v of valutate) {
    console.log(
      `  Scena ${v.id} | ${v.datetime} | tileCloud=${v.tileCloudPct.toFixed(1)}% | bboxCloud=${v.cloudPctBbox}%`
    );
  }
  if (!scelta) {
    throw new Error("Nessuna scena Sentinel-2 L2A utilizzabile (nuvole < 35%) negli ultimi 20 giorni.");
  }
  console.log(`  -> Scelta: ${scelta.id} (${scelta.datetime}, nuvole sul bbox: ${scelta.cloudPctBbox}%)`);

  const f = scelta.feature;
  const scl = scelta.scl;
  const [b03, b08, b11] = await Promise.all([
    readCogWindow(f.assets.green.href, bboxUtm),
    readCogWindow(f.assets.nir.href, bboxUtm),
    readCogWindow(f.assets.swir16.href, bboxUtm),
  ]);

  const off03 = f.assets.green["raster:bands"]?.[0]?.offset ?? 0;
  const sc03 = f.assets.green["raster:bands"]?.[0]?.scale ?? 0.0001;
  const off08 = f.assets.nir["raster:bands"]?.[0]?.offset ?? 0;
  const sc08 = f.assets.nir["raster:bands"]?.[0]?.scale ?? 0.0001;
  const off11 = f.assets.swir16["raster:bands"]?.[0]?.offset ?? 0;
  const sc11 = f.assets.swir16["raster:bands"]?.[0]?.scale ?? 0.0001;

  const W10 = b03.width;
  const H10 = b03.height;
  const rawMaskU8 = new Uint8Array(W10 * H10);
  const binMask = new Uint8Array(W10 * H10);

  let snowBinPx = 0;
  let validPx = 0;
  let cloudPx10 = 0;

  for (let y = 0; y < H10; y++) {
    const fy20 = (y + 0.5) * 0.5 - 0.5;
    const yscl = clamp(Math.floor(y / 2), 0, scl.height - 1);
    for (let x = 0; x < W10; x++) {
      const xscl = clamp(Math.floor(x / 2), 0, scl.width - 1);
      const s = scl.data[yscl * scl.width + xscl];
      if (s === 0 || s === 1 || s === 3 || s === 8 || s === 9 || s === 10) {
        cloudPx10++;
        continue;
      }
      validPx++;
      if (s === 6) continue; // acqua (lago) esclusa
      const idx = y * W10 + x;
      const r03 = b03.data[idx] * sc03 + off03;
      const r08 = b08.data[idx] * sc08 + off08;
      const fx20 = (x + 0.5) * 0.5 - 0.5;
      const dn11 = sampleBilinear(b11.data, b11.width, b11.height, fx20, fy20);
      const r11 = dn11 * sc11 + off11;
      const denom = r03 + r11;
      if (denom <= 0.01) continue;
      const ndsi = (r03 - r11) / denom;

      // Maschera binaria rigorosa per statistiche (NDSI > 0.4 + controllo riflettanza shadow-aware)
      if (ndsi > 0.4 && r03 > 0.06 && r08 > 0.06) {
        binMask[idx] = 1;
        snowBinPx++;
      }

      // Maschera continua 0..255 per bordi morbidi e naturali (nessun blocco netto)
      const fNdsi = smoothstep(0.32, 0.52, ndsi);
      const fRefl = smoothstep(0.045, 0.11, Math.min(r03, r08));
      const soft = fNdsi * fRefl;
      rawMaskU8[idx] = Math.round(clamp(soft, 0, 1) * 255);
    }
  }

  // Sfumatura gaussiana leggera (sigma = 0.85 px ≈ 8.5 m) per bordi realistici senza blocchi
  const { data: softMaskRaw, info: softInfo } = await sharp(rawMaskU8, { raw: { width: W10, height: H10, channels: 1 } })
    .blur(0.85)
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const softMaskBuf = softInfo.channels === 1
    ? softMaskRaw
    : Buffer.from(Uint8Array.from({ length: W10 * H10 }, (_, i) => softMaskRaw[i * softInfo.channels]));

  // Salva maschera PNG per ispezione e foto-campo.mjs
  await sharp(softMaskBuf, { raw: { width: W10, height: H10, channels: 1 } })
    .png()
    .toFile(OUT_MASK);

  const areaNeveHa = +(snowBinPx * 0.01).toFixed(1);
  const areaNeveKm2 = +(snowBinPx * 0.0001).toFixed(2);
  console.log(`  Neve rilevata (NDSI > 0.4): ${areaNeveHa} ha (${areaNeveKm2} km²) su ${(validPx * 0.01).toFixed(1)} ha liberi da nuvole`);

  // Controllo incrociato con piste OSM
  const osm = JSON.parse(readFileSync(OSM_FILE, "utf8"));
  const pisteOsm = (osm.elements || []).filter((e) => e.type === "way" && e.tags && e.tags["piste:type"] && e.geometry);
  const pisteStatsMap = new Map();
  for (const p of pisteOsm) {
    const nome = p.tags.name || p.tags["piste:name"] || "(senza nome)";
    if (!pisteStatsMap.has(nome)) pisteStatsMap.set(nome, { punti: 0, nuvole: 0, neve: 0 });
    const st = pisteStatsMap.get(nome);
    for (const pt of p.geometry) {
      const [ux, uy] = wgs84ToUtm33N(pt.lat, pt.lon);
      const px = Math.floor((ux - b03.ox) / b03.rx);
      const py = Math.floor((uy - b03.oy) / b03.ry);
      if (px < 0 || py < 0 || px >= W10 || py >= H10) continue;
      st.punti++;
      const xscl = clamp(Math.floor(px / 2), 0, scl.width - 1);
      const yscl = clamp(Math.floor(py / 2), 0, scl.height - 1);
      const sv = scl.data[yscl * scl.width + xscl];
      if (sv === 0 || sv === 1 || sv === 3 || sv === 8 || sv === 9 || sv === 10) {
        st.nuvole++;
      } else if (binMask[py * W10 + px]) {
        st.neve++;
      }
    }
  }
  const pisteAnalisi = [...pisteStatsMap.entries()]
    .map(([nome, st]) => {
      const validi = Math.max(1, st.punti - st.nuvole);
      return {
        nome,
        punti: st.punti,
        nuvolePct: Math.round((st.nuvole / Math.max(1, st.punti)) * 100),
        nevePct: Math.round((st.neve / validi) * 100),
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));

  // Proiezione maschera + ombreggiatura DEM sul canvas isometrico (6156x4716)
  console.log("  Proiezione maschera Sentinel-2 + ombreggiatura DEM su base isometrica...");
  const dem = await apriDem(DEM_FILE);
  const quadro = creaQuadro(CFG);
  const [s, w, n, e] = CFG.bbox;

  // Griglia fine (~7.5 m per cella) per proiezione nitida e senza scalini
  const ROWS = 780;
  const COLS = 630;
  const dLat = (n - s) / (ROWS - 1);
  const dLon = (e - w) / (COLS - 1);

  const gridX = new Float32Array(ROWS * COLS);
  const gridY = new Float32Array(ROWS * COLS);
  const gridZ = new Float32Array(ROWS * COLS);
  const gridQ = new Float32Array(ROWS * COLS);
  const gridE = new Float32Array(ROWS * COLS);
  const gridN = new Float32Array(ROWS * COLS);
  const gridSnow = new Float32Array(ROWS * COLS);

  for (let r = 0; r < ROWS; r++) {
    const lat = s + r * dLat;
    for (let c = 0; c < COLS; c++) {
      const lon = w + c * dLon;
      const q = dem.campione(lat, lon);
      const p = quadro.daGeo(lat, lon, q);
      const idx = r * COLS + c;
      gridX[idx] = p.x;
      gridY[idx] = p.y;
      gridZ[idx] = p.z;
      gridQ[idx] = q;
      gridE[idx] = p.e;
      gridN[idx] = p.n;

      const [ux, uy] = wgs84ToUtm33N(lat, lon);
      const fx = (ux - b03.ox) / b03.rx - 0.5;
      const fy = (uy - b03.oy) / b03.ry - 0.5;
      if (fx >= 0 && fy >= 0 && fx < W10 && fy < H10) {
        gridSnow[idx] = sampleBilinear(softMaskBuf, W10, H10, fx, fy) / 255;
      }
    }
  }

  const W = META_BASE.width;
  const H = META_BASE.height;
  const artMinX = META_BASE.artMinX;
  const artMinY = META_BASE.artMinY;

  const zbuf = new Float32Array(W * H);
  zbuf.fill(Infinity);
  const snowBuf = new Float32Array(W * H);
  const shadeBuf = new Float32Array(W * H);
  const slopeBuf = new Float32Array(W * H);
  const landBuf = new Uint8Array(W * H);

  // Stessa direzione solare di render.mjs per coerenza totale col rilievo
  const sunRaw = [-0.66, -0.34, 0.67];
  const sunLen = Math.hypot(...sunRaw);
  const sun = sunRaw.map((v) => v / sunLen);

  for (let r = ROWS - 2; r >= 0; r--) {
    for (let c = 0; c < COLS - 1; c++) {
      const i00 = r * COLS + c;
      const i10 = i00 + 1;
      const i01 = (r + 1) * COLS + c;
      const i11 = i01 + 1;

      const de = gridE[i10] - gridE[i00];
      const dn = gridN[i01] - gridN[i00];
      const dqE = (gridQ[i10] - gridQ[i00]) / (de || 1);
      const dqN = (gridQ[i01] - gridQ[i00]) / (dn || 1);
      const nLen = Math.hypot(dqE, dqN, 1);
      const nx = -dqE / nLen;
      const ny = -dqN / nLen;
      const nz = 1 / nLen;
      const slope = Math.hypot(dqE, dqN);
      const shade = clamp(nx * sun[0] + ny * sun[1] + nz * sun[2], 0, 1);

      const p00 = { x: gridX[i00] - artMinX, y: gridY[i00] - artMinY, z: gridZ[i00] };
      const p10 = { x: gridX[i10] - artMinX, y: gridY[i10] - artMinY, z: gridZ[i10] };
      const p01 = { x: gridX[i01] - artMinX, y: gridY[i01] - artMinY, z: gridZ[i01] };
      const p11 = { x: gridX[i11] - artMinX, y: gridY[i11] - artMinY, z: gridZ[i11] };

      rasterizzaTriangoloMaschera(
        zbuf, snowBuf, shadeBuf, slopeBuf, landBuf, W, H,
        p00, p10, p11, gridSnow[i00], gridSnow[i10], gridSnow[i11], shade, slope
      );
      rasterizzaTriangoloMaschera(
        zbuf, snowBuf, shadeBuf, slopeBuf, landBuf, W, H,
        p00, p11, p01, gridSnow[i00], gridSnow[i11], gridSnow[i01], shade, slope
      );
    }
  }

  // Composizione fotorealistica su campo-felice-base.png
  console.log("  Composizione su base estiva (neve battuta + azzurratura in ombra DEM)...");
  const baseRaw = await sharp(BASE_PNG, { limitInputPixels: false }).ensureAlpha().raw().toBuffer();
  const outRaw = Buffer.from(baseRaw);

  for (let i = 0; i < W * H; i++) {
    if (!landBuf[i]) continue;
    const sRaw = snowBuf[i];
    if (sRaw < 0.015) continue;

    const off = i * 4;
    const br = baseRaw[off];
    const bg = baseRaw[off + 1];
    const bb = baseRaw[off + 2];
    const lum = (0.299 * br + 0.587 * bg + 0.114 * bb) / 255;

    const shade = shadeBuf[i];
    const slope = slopeBuf[i];

    // Colore neve battuta realistico guidato da esposizione DEM: caldo-bianco al sole, azzurrato in ombra
    const snowR = lerp(176, 250, smoothstep(0.08, 0.92, shade));
    const snowG = lerp(196, 252, smoothstep(0.08, 0.92, shade));
    const snowB = lerp(220, 255, smoothstep(0.08, 0.92, shade));

    // Conserva micro-dettaglio del terreno/chiome sottostanti senza inventare texture
    const detail = 0.88 + 0.16 * clamp(lum, 0, 1);
    const sr = clamp(snowR * detail, 0, 255);
    const sg = clamp(snowG * detail, 0, 255);
    const sb = clamp(snowB * detail, 0, 255);

    // Su pareti molto ripide (> 35°) o chiome scure molto fitte attenua leggermente per realismo naturale
    const slopeAtten = slope > 0.7 ? clamp(1 - (slope - 0.7) * 0.7, 0.45, 1) : 1;
    const treeAtten = lum < 0.18 ? lerp(0.55, 1.0, lum / 0.18) : 1;
    const alpha = clamp(sRaw * 0.93 * slopeAtten * treeAtten, 0, 0.94);

    outRaw[off] = Math.round(lerp(br, sr, alpha));
    outRaw[off + 1] = Math.round(lerp(bg, sg, alpha));
    outRaw[off + 2] = Math.round(lerp(bb, sb, alpha));
  }

  await sharp(outRaw, { raw: { width: W, height: H, channels: 4 } })
    .png({ compressionLevel: 6 })
    .toFile(OUT_PNG);

  // Formatta data italiana (CET)
  const dtObj = new Date(scelta.datetime);
  const dataIso = scelta.datetime.slice(0, 10);
  const dataIt = dtObj.toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" });
  const oraCet = dtObj.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });

  const meta = {
    fonte: "Sentinel-2 L2A (Copernicus / AWS Earth Search)",
    scenaId: scelta.id,
    datetimeUtc: scelta.datetime,
    dataIso,
    dataIt,
    oraCet,
    nuvoleTilePct: +scelta.tileCloudPct.toFixed(1),
    nuvoleBboxPct: scelta.cloudPctBbox,
    areaNeveHa,
    areaNeveKm2,
    areaLiberaHa: +(validPx * 0.01).toFixed(1),
    sogliaNdsi: 0.4,
    sogliaRiflettanza: { b03Min: 0.06, b08Min: 0.06 },
    risoluzioneM: 10,
    maskUtm: {
      epsg: 32633,
      width: W10,
      height: H10,
      ox: b03.ox,
      oy: b03.oy,
      rx: b03.rx,
      ry: b03.ry,
    },
    pisteAnalisi,
    sceneValutate: valutate.map((v) => ({
      id: v.id,
      datetime: v.datetime,
      tileCloudPct: +v.tileCloudPct.toFixed(1),
      cloudPctBbox: v.cloudPctBbox,
    })),
    generatoIl: new Date().toISOString(),
  };

  writeFileSync(OUT_META, JSON.stringify(meta, null, 2) + "\n");
  console.log(`  Salvati: ${path.relative(ROOT, OUT_PNG)}, ${path.relative(ROOT, OUT_MASK)}, ${path.relative(ROOT, OUT_META)}`);
  console.log(`  Completato in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("ERRORE NEVE SENTINEL-2:", err);
    process.exit(1);
  });
}
