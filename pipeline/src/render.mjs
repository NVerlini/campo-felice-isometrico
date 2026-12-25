/**
 * Rendering isometrico di base di Campo Felice (DEM Copernicus GLO-30 + OpenStreetMap).
 * Proiezione esatta ENU (heading 315°, pitch 45°), rilievo 3D z-buffered, ombreggiatura alpina,
 * curve di livello, boschi/laghetto OSM, 44 piste, 15 impianti con piloni/stazioni, SS696 e Galleria del Serralunga,
 * 72 edifici estrusi in 3D e sentieri.
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { apriDem } from "./dem.mjs";
import { creaQuadro } from "./geo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CFG = JSON.parse(readFileSync(path.join(ROOT, "config/campo-felice.json"), "utf8"));
const DEM_FILE = path.join(ROOT, "data/raw/dem", `${CFG.dem.tile}.tif`);
const OSM_FILE = path.join(ROOT, "data/raw/osm/campo-felice-geom.json");
const OUT_DIR = path.join(ROOT, "data/derived");

const IS_NEVE = process.argv.includes("--stagione=neve") || process.argv.includes("neve");
const SKY = IS_NEVE ? [216, 228, 239] : [212, 223, 230]; // sfondo alpino

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
  const k = clamp(t, 0, 1);
  return [
    lerp(c1[0], c2[0], k),
    lerp(c1[1], c2[1], k),
    lerp(c1[2], c2[2], k),
  ];
}

// Point-in-polygon (ray casting) in (lon, lat)
function puntoInPoligono(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lon, yi = ring[i].lat;
    const xj = ring[j].lon, yj = ring[j].lat;
    const intersect = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function costruisciMascheraLandcover(osmElements, bbox, rows, cols) {
  // 0 = terreno/prato, 1 = bosco, 2 = acqua, 3 = ghiaione/roccia, 4 = parcheggio
  const mask = new Uint8Array(rows * cols);
  const [s, w, n, e] = bbox;
  const dLat = (n - s) / (rows - 1);
  const dLon = (e - w) / (cols - 1);

  const polys = [];
  for (const el of osmElements) {
    if (el.type !== "way" || !Array.isArray(el.geometry) || el.geometry.length < 4) continue;
    const t = el.tags || {};
    let tipo = 0;
    if (t.natural === "water") tipo = 2;
    else if (t.natural === "wood" || t.landuse === "forest") tipo = 1;
    else if (t.natural === "scree" || t.natural === "bare_rock") tipo = 3;
    else if (t.amenity === "parking") tipo = 4;
    if (!tipo) continue;

    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    const ring = el.geometry.filter(Boolean);
    if (ring.length < 4) continue;
    for (const pt of ring) {
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
      if (pt.lon < minLon) minLon = pt.lon;
      if (pt.lon > maxLon) maxLon = pt.lon;
    }
    polys.push({ tipo, ring, minLat, maxLat, minLon, maxLon });
  }
  // Priorità: bosco/ghiaione prima, poi parcheggio, infine acqua sopra tutto
  const ordine = { 1: 1, 3: 2, 4: 3, 2: 4 };
  polys.sort((a, b) => ordine[a.tipo] - ordine[b.tipo]);

  for (const p of polys) {
    const r0 = clamp(Math.floor((p.minLat - s) / dLat), 0, rows - 1);
    const r1 = clamp(Math.ceil((p.maxLat - s) / dLat), 0, rows - 1);
    const c0 = clamp(Math.floor((p.minLon - w) / dLon), 0, cols - 1);
    const c1 = clamp(Math.ceil((p.maxLon - w) / dLon), 0, cols - 1);
    for (let r = r0; r <= r1; r++) {
      const lat = s + r * dLat;
      for (let c = c0; c <= c1; c++) {
        const lon = w + c * dLon;
        if (puntoInPoligono(lon, lat, p.ring)) {
          mask[r * cols + c] = p.tipo;
        }
      }
    }
  }
  return mask;
}

function coloreTerrenoNeve(quota, pendenza, landcover, r, c) {
  if (landcover === 2) {
    // Laghetto ghiacciato invernale
    return [154, 190, 214];
  }
  if (landcover === 4) {
    return [184, 192, 202];
  }
  let base;
  if (landcover === 1) {
    // Bosco innevato con chiome scure e brina deterministica
    const hash = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453;
    const f = hash - Math.floor(hash);
    base = f > 0.62
      ? [176 + f * 24, 192 + f * 22, 206 + f * 18]
      : [84 + f * 22, 108 + f * 22, 114 + f * 20];
  } else if (landcover === 3) {
    base = [132, 140, 152];
  } else {
    // Manto nevoso compatto dalla piana alle vette
    if (quota < 1565) {
      base = lerpRgb([232, 240, 248], [240, 245, 251], (quota - 1400) / 165);
    } else if (quota < 1850) {
      base = lerpRgb([240, 245, 251], [246, 249, 253], (quota - 1565) / 285);
    } else {
      base = [248, 251, 255];
    }
  }
  // Affioramenti calcarei scuri su pareti ripide (> 27°)
  if (pendenza > 0.50 && landcover !== 2) {
    const k = clamp((pendenza - 0.50) / 0.42, 0, 0.78);
    base = lerpRgb(base, [104, 114, 128], k);
  }
  return base;
}

function coloreTerreno(quota, pendenza, landcover, r, c) {
  if (IS_NEVE) return coloreTerrenoNeve(quota, pendenza, landcover, r, c);
  let base;
  if (landcover === 2) {
    // Laghetto di Campo Felice
    return [72, 138, 182];
  }
  if (landcover === 4) {
    return [180, 176, 166];
  }
  if (landcover === 1) {
    // Faggeta appenninica con leggera grana organica deterministica
    const hash = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453;
    const g = (hash - Math.floor(hash)) * 18 - 9;
    base = [76 + g * 0.7, 114 + g, 68 + g * 0.6];
  } else if (landcover === 3) {
    base = [196, 191, 180];
  } else {
    // Ipsometria naturale alpina: piana verde -> versanti -> creste calcaree
    if (quota < 1565) {
      base = lerpRgb([138, 170, 108], [154, 181, 120], (quota - 1400) / 165);
    } else if (quota < 1820) {
      base = lerpRgb([154, 181, 120], [164, 172, 126], (quota - 1565) / 255);
    } else {
      base = lerpRgb([164, 172, 126], [210, 206, 196], (quota - 1820) / 330);
    }
  }

  // Affioramento calcareo su pendii ripidi (> 26°)
  if (pendenza > 0.48 && landcover !== 2) {
    const k = clamp((pendenza - 0.48) / 0.45, 0, 0.72);
    base = lerpRgb(base, [196, 191, 181], k);
  }
  return base;
}

function rasterizzaTriangolo(buf, zbuf, W, H, p0, p1, p2, rgb, alpha = 1) {
  const minX = clamp(Math.floor(Math.min(p0.x, p1.x, p2.x)), 0, W - 1);
  const maxX = clamp(Math.ceil(Math.max(p0.x, p1.x, p2.x)), 0, W - 1);
  const minY = clamp(Math.floor(Math.min(p0.y, p1.y, p2.y)), 0, H - 1);
  const maxY = clamp(Math.ceil(Math.max(p0.y, p1.y, p2.y)), 0, H - 1);

  const area = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
  if (Math.abs(area) < 1e-4) return;
  const invA = 1 / area;

  const rCol = clamp(Math.round(rgb[0]), 0, 255);
  const gCol = clamp(Math.round(rgb[1]), 0, 255);
  const bCol = clamp(Math.round(rgb[2]), 0, 255);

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
      if (z <= zbuf[idx]) {
        if (alpha >= 0.999) {
          zbuf[idx] = z;
          const off = idx * 4;
          buf[off] = rCol;
          buf[off + 1] = gCol;
          buf[off + 2] = bCol;
          buf[off + 3] = 255;
        } else {
          const off = idx * 4;
          buf[off] = Math.round(buf[off] * (1 - alpha) + rCol * alpha);
          buf[off + 1] = Math.round(buf[off + 1] * (1 - alpha) + gCol * alpha);
          buf[off + 2] = Math.round(buf[off + 2] * (1 - alpha) + bCol * alpha);
        }
      }
    }
  }
}

function disegnaSegmentoZ(buf, zbuf, W, H, a, b, radius, rgb, alpha = 1, zBias = 12, ignoreZ = false) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.1) return;
  const minX = clamp(Math.floor(Math.min(a.x, b.x) - radius - 1), 0, W - 1);
  const maxX = clamp(Math.ceil(Math.max(a.x, b.x) + radius + 1), 0, W - 1);
  const minY = clamp(Math.floor(Math.min(a.y, b.y) - radius - 1), 0, H - 1);
  const maxY = clamp(Math.ceil(Math.max(a.y, b.y) + radius + 1), 0, H - 1);
  const invLen2 = 1 / (dx * dx + dy * dy);
  const rCol = rgb[0], gCol = rgb[1], bCol = rgb[2];

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      let t = ((px - a.x) * dx + (py - a.y) * dy) * invLen2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const cx = a.x + t * dx;
      const cy = a.y + t * dy;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist > radius + 0.75) continue;
      const idx = y * W + x;
      const z = a.z + t * (b.z - a.z) - zBias;
      if (!ignoreZ && z > zbuf[idx]) continue;
      const cov = clamp(radius + 0.5 - dist, 0, 1) * alpha;
      if (cov <= 0.01) continue;
      const off = idx * 4;
      buf[off] = Math.round(buf[off] * (1 - cov) + rCol * cov);
      buf[off + 1] = Math.round(buf[off + 1] * (1 - cov) + gCol * cov);
      buf[off + 2] = Math.round(buf[off + 2] * (1 - cov) + bCol * cov);
    }
  }
}

function disegnaPolilinea(buf, zbuf, W, H, pts, radius, rgb, alpha = 1, opt = {}) {
  const { dash = 0, gap = 0, zBias = 12, ignoreZ = false } = opt;
  if (!dash) {
    for (let i = 0; i < pts.length - 1; i++) {
      disegnaSegmentoZ(buf, zbuf, W, H, pts[i], pts[i + 1], radius, rgb, alpha, zBias, ignoreZ);
    }
    return;
  }
  const period = dash + gap;
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen < 0.2) continue;
    let d = 0;
    while (d < segLen) {
      const phase = (acc + d) % period;
      const step = phase < dash ? Math.min(dash - phase, segLen - d) : Math.min(period - phase, segLen - d);
      if (phase < dash) {
        const t0 = d / segLen;
        const t1 = (d + step) / segLen;
        const p0 = { x: lerp(a.x, b.x, t0), y: lerp(a.y, b.y, t0), z: lerp(a.z, b.z, t0) };
        const p1 = { x: lerp(a.x, b.x, t1), y: lerp(a.y, b.y, t1), z: lerp(a.z, b.z, t1) };
        disegnaSegmentoZ(buf, zbuf, W, H, p0, p1, radius, rgb, alpha, zBias, ignoreZ);
      }
      d += step;
    }
    acc += segLen;
  }
}

function disegnaDiscoZ(buf, zbuf, W, H, p, radius, rgb, alpha = 1, zBias = 16) {
  const minX = clamp(Math.floor(p.x - radius - 1), 0, W - 1);
  const maxX = clamp(Math.ceil(p.x + radius + 1), 0, W - 1);
  const minY = clamp(Math.floor(p.y - radius - 1), 0, H - 1);
  const maxY = clamp(Math.ceil(p.y + radius + 1), 0, H - 1);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
      if (dist > radius + 0.75) continue;
      const idx = y * W + x;
      if (p.z - zBias > zbuf[idx]) continue;
      const cov = clamp(radius + 0.5 - dist, 0, 1) * alpha;
      const off = idx * 4;
      buf[off] = Math.round(buf[off] * (1 - cov) + rgb[0] * cov);
      buf[off + 1] = Math.round(buf[off + 1] * (1 - cov) + rgb[1] * cov);
      buf[off + 2] = Math.round(buf[off + 2] * (1 - cov) + rgb[2] * cov);
    }
  }
}

function colorePista(tags) {
  const tipo = tags["piste:type"];
  if (tipo === "snow_park" || tipo === "sled" || tipo === "playground") return [224, 142, 38];
  const diff = tags["piste:difficulty"];
  if (diff === "novice" || diff === "easy") return [44, 126, 232];
  if (diff === "intermediate") return [214, 54, 56];
  if (diff === "advanced" || diff === "expert") return [36, 42, 50];
  return [44, 126, 232];
}

async function main() {
  const t0 = performance.now();
  console.log(`=== RENDER ISOMETRICO CAMPO FELICE (${IS_NEVE ? "INVERNO / NEVE" : "ESTATE / BASE"}) ===`);
  const dem = await apriDem(DEM_FILE);
  const osm = JSON.parse(readFileSync(OSM_FILE, "utf8"));
  const quadro = creaQuadro(CFG);

  const [s, w, n, e] = CFG.bbox;
  // Griglia terreno fine (~11 m per cella): 520 x 420 = 218.400 celle (~436k triangoli)
  const ROWS = 520;
  const COLS = 420;
  const dLat = (n - s) / (ROWS - 1);
  const dLon = (e - w) / (COLS - 1);

  console.log(`  Campionamento DEM (${ROWS}x${COLS}) e landcover OSM...`);
  const mask = costruisciMascheraLandcover(osm.elements, CFG.bbox, ROWS, COLS);

  const gridX = new Float32Array(ROWS * COLS);
  const gridY = new Float32Array(ROWS * COLS);
  const gridZ = new Float32Array(ROWS * COLS);
  const gridQ = new Float32Array(ROWS * COLS);
  const gridE = new Float32Array(ROWS * COLS);
  const gridN = new Float32Array(ROWS * COLS);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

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
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }

  // Margine per la base geologica (zoccolo 3D) e respiro visivo
  const pad = 140;
  const artMinX = Math.floor(minX - pad);
  const artMinY = Math.floor(minY - pad);
  const artMaxX = Math.ceil(maxX + pad);
  const artMaxY = Math.ceil(maxY + pad + 180); // spazio per zoccolo 3D
  const W = artMaxX - artMinX;
  const H = artMaxY - artMinY;
  console.log(`  Canvas isometrico: ${W}x${H} px (artX [${artMinX}..${artMaxX}], artY [${artMinY}..${artMaxY}])`);

  const buf = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const off = i * 4;
    buf[off] = SKY[0];
    buf[off + 1] = SKY[1];
    buf[off + 2] = SKY[2];
    buf[off + 3] = 255;
  }
  const zbuf = new Float32Array(W * H);
  zbuf.fill(Infinity);

  // Luce solare da WSW per rilievo netto con camera heading 315°
  const sunRaw = [-0.66, -0.34, 0.67];
  const sunLen = Math.hypot(...sunRaw);
  const sun = sunRaw.map((v) => v / sunLen);

  console.log("  Rasterizzazione rilievo 3D z-buffered + ombreggiatura + curve di livello...");
  for (let r = ROWS - 2; r >= 0; r--) {
    for (let c = 0; c < COLS - 1; c++) {
      const i00 = r * COLS + c;
      const i10 = i00 + 1;
      const i01 = (r + 1) * COLS + c;
      const i11 = i01 + 1;

      // Normale dal gradiente ENU locale
      const de = gridE[i10] - gridE[i00];
      const dn = gridN[i01] - gridN[i00];
      const dqE = (gridQ[i10] - gridQ[i00]) / (de || 1);
      const dqN = (gridQ[i01] - gridQ[i00]) / (dn || 1);
      const nLen = Math.hypot(dqE, dqN, 1);
      const nx = -dqE / nLen;
      const ny = -dqN / nLen;
      const nz = 1 / nLen;
      const pendenza = Math.hypot(dqE, dqN);

      const diff = clamp(nx * sun[0] + ny * sun[1] + nz * sun[2], 0, 1);
      const qMed = (gridQ[i00] + gridQ[i10] + gridQ[i01] + gridQ[i11]) * 0.25;
      const lc = mask[i00] || mask[i10] || mask[i01] || mask[i11];
      let col = coloreTerreno(qMed, pendenza, lc, r, c);

      // Curve di livello topografiche ogni 25 m (più marcate ogni 100 m)
      const qMin = Math.min(gridQ[i00], gridQ[i10], gridQ[i01], gridQ[i11]);
      const qMax = Math.max(gridQ[i00], gridQ[i10], gridQ[i01], gridQ[i11]);
      let contour = 1.0;
      if (lc !== 2) {
        if (Math.floor(qMin / 100) !== Math.floor(qMax / 100)) contour = IS_NEVE ? 0.91 : 0.87;
        else if (Math.floor(qMin / 25) !== Math.floor(qMax / 25)) contour = IS_NEVE ? 0.97 : 0.95;
      }

      let rgb;
      if (IS_NEVE) {
        // Ombreggiatura alpina fredda sulle facce in ombra e luce cristallina al sole
        const lr = 0.62 + 0.42 * diff;
        const lg = 0.69 + 0.35 * diff;
        const lb = 0.80 + 0.24 * diff;
        rgb = [col[0] * lr * contour, col[1] * lg * contour, col[2] * lb * contour];
      } else {
        const luce = 0.44 + 0.66 * diff;
        rgb = [col[0] * luce * contour, col[1] * luce * contour, col[2] * luce * contour];
      }

      const p00 = { x: gridX[i00] - artMinX, y: gridY[i00] - artMinY, z: gridZ[i00] };
      const p10 = { x: gridX[i10] - artMinX, y: gridY[i10] - artMinY, z: gridZ[i10] };
      const p01 = { x: gridX[i01] - artMinX, y: gridY[i01] - artMinY, z: gridZ[i01] };
      const p11 = { x: gridX[i11] - artMinX, y: gridY[i11] - artMinY, z: gridZ[i11] };

      rasterizzaTriangolo(buf, zbuf, W, H, p00, p10, p11, rgb);
      rasterizzaTriangolo(buf, zbuf, W, H, p00, p11, p01, rgb);
    }
  }

  // Zoccolo geologico 3D sui due lati frontali (Sud: r=0, Est: c=COLS-1)
  const baseQuota = 1260;
  for (let c = 0; c < COLS - 1; c++) {
    const i0 = c;
    const i1 = c + 1;
    const lat0 = s, lon0 = w + c * dLon;
    const lon1 = w + (c + 1) * dLon;
    const b0 = quadro.daGeo(lat0, lon0, baseQuota);
    const b1 = quadro.daGeo(lat0, lon1, baseQuota);
    const t0 = { x: gridX[i0] - artMinX, y: gridY[i0] - artMinY, z: gridZ[i0] };
    const t1 = { x: gridX[i1] - artMinX, y: gridY[i1] - artMinY, z: gridZ[i1] };
    const q0 = { x: b0.x - artMinX, y: b0.y - artMinY, z: b0.z };
    const q1 = { x: b1.x - artMinX, y: b1.y - artMinY, z: b1.z };
    const zocS = IS_NEVE ? [112, 128, 144] : [118, 129, 136];
    rasterizzaTriangolo(buf, zbuf, W, H, t0, t1, q1, zocS);
    rasterizzaTriangolo(buf, zbuf, W, H, t0, q1, q0, zocS);
  }
  for (let r = 0; r < ROWS - 1; r++) {
    const i0 = r * COLS + (COLS - 1);
    const i1 = (r + 1) * COLS + (COLS - 1);
    const lat0 = s + r * dLat, lat1 = s + (r + 1) * dLat;
    const lonE = e;
    const b0 = quadro.daGeo(lat0, lonE, baseQuota);
    const b1 = quadro.daGeo(lat1, lonE, baseQuota);
    const t0 = { x: gridX[i0] - artMinX, y: gridY[i0] - artMinY, z: gridZ[i0] };
    const t1 = { x: gridX[i1] - artMinX, y: gridY[i1] - artMinY, z: gridZ[i1] };
    const q0 = { x: b0.x - artMinX, y: b0.y - artMinY, z: b0.z };
    const q1 = { x: b1.x - artMinX, y: b1.y - artMinY, z: b1.z };
    const zocE = IS_NEVE ? [88, 102, 118] : [94, 105, 112];
    rasterizzaTriangolo(buf, zbuf, W, H, t0, t1, q1, zocE);
    rasterizzaTriangolo(buf, zbuf, W, H, t0, q1, q0, zocE);
  }

  // Helper proiezione geometria OSM
  const proiettaPunto = (lat, lon, offsetH = 0) => {
    const q = dem.campione(lat, lon);
    const p = quadro.daGeo(lat, lon, q + offsetH);
    return { x: p.x - artMinX, y: p.y - artMinY, z: p.z, q };
  };

  console.log("  Disegno piste da sci (44), strade/galleria, sentieri, edifici 3D (72) e impianti (15)...");

  // 1. Piste da sci (fascia bianca semitrasparente + nastro colore difficoltà)
  for (const el of osm.elements) {
    if (el.type !== "way" || !el.tags?.["piste:type"] || !Array.isArray(el.geometry)) continue;
    const pts = el.geometry.filter((g) => g && g.lat >= s && g.lat <= n && g.lon >= w && g.lon <= e).map((g) => proiettaPunto(g.lat, g.lon, 1.5));
    const col = colorePista(el.tags);
    disegnaPolilinea(buf, zbuf, W, H, pts, IS_NEVE ? 6.5 : 7.5, IS_NEVE ? [255, 255, 255] : [246, 249, 252], IS_NEVE ? 0.72 : 0.58, { zBias: 10 });
    disegnaPolilinea(buf, zbuf, W, H, pts, IS_NEVE ? 3.1 : 2.6, col, 0.96, { zBias: 12 });
  }

  // 2. Sentieri e strade (prima sentieri, poi strade principali, poi galleria Serralunga)
  for (const el of osm.elements) {
    if (el.type !== "way" || !el.tags?.highway || !Array.isArray(el.geometry)) continue;
    const hw = el.tags.highway;
    const isTunnel = el.tags.tunnel === "yes";
    const pts = el.geometry.filter((g) => g && g.lat >= s && g.lat <= n && g.lon >= w && g.lon <= e).map((g) => proiettaPunto(g.lat, g.lon, 1.0));
    if (isTunnel) {
      // Galleria del Serralunga (SS696)
      disegnaPolilinea(buf, zbuf, W, H, pts, 3.2, [55, 64, 74], 0.85, { dash: 10, gap: 7, ignoreZ: true });
      disegnaPolilinea(buf, zbuf, W, H, pts, 1.4, [242, 245, 248], 0.9, { dash: 10, gap: 7, ignoreZ: true });
      if (pts.length >= 2) {
        disegnaDiscoZ(buf, zbuf, W, H, pts[0], 5.5, [42, 50, 58], 1, 20);
        disegnaDiscoZ(buf, zbuf, W, H, pts[0], 3.0, [245, 198, 72], 1, 22);
        disegnaDiscoZ(buf, zbuf, W, H, pts[pts.length - 1], 5.5, [42, 50, 58], 1, 20);
        disegnaDiscoZ(buf, zbuf, W, H, pts[pts.length - 1], 3.0, [245, 198, 72], 1, 22);
      }
    } else if (hw === "primary" || hw === "secondary" || hw === "tertiary") {
      disegnaPolilinea(buf, zbuf, W, H, pts, 4.4, [238, 234, 224], 0.9, { zBias: 11 });
      disegnaPolilinea(buf, zbuf, W, H, pts, 2.7, [82, 88, 96], 0.95, { zBias: 12 });
    } else if (hw === "unclassified" || hw === "residential" || hw === "service") {
      disegnaPolilinea(buf, zbuf, W, H, pts, 2.0, [130, 128, 122], 0.85, { zBias: 11 });
    } else if (hw === "track" || hw === "path" || hw === "footway") {
      disegnaPolilinea(buf, zbuf, W, H, pts, 1.3, [156, 92, 62], 0.78, { dash: 6, gap: 5, zBias: 11 });
    }
  }

  // 3. Edifici 3D estrusi
  for (const el of osm.elements) {
    if (el.type !== "way" || !el.tags?.building || !Array.isArray(el.geometry) || el.geometry.length < 4) continue;
    const hM = Number(el.tags.height) || (Number(el.tags["building:levels"]) ? Number(el.tags["building:levels"]) * 3.5 : 7.5);
    const basePts = el.geometry.filter((g) => g && g.lat >= s && g.lat <= n && g.lon >= w && g.lon <= e).map((g) => proiettaPunto(g.lat, g.lon, 0));
    const roofPts = el.geometry.filter((g) => g && g.lat >= s && g.lat <= n && g.lon >= w && g.lon <= e).map((g) => proiettaPunto(g.lat, g.lon, hM));
    // Pareti verticali
    for (let i = 0; i < basePts.length - 1; i++) {
      const b0 = basePts[i], b1 = basePts[i + 1];
      const r0 = roofPts[i], r1 = roofPts[i + 1];
      const wallCol = (b1.x - b0.x) > 0 ? [216, 208, 194] : [172, 164, 152];
      rasterizzaTriangolo(buf, zbuf, W, H, b0, b1, r1, wallCol);
      rasterizzaTriangolo(buf, zbuf, W, H, b0, r1, r0, wallCol);
    }
    // Tetto (fan dal centroide)
    let cx = 0, cy = 0, cz = 0;
    const nPts = roofPts.length - 1;
    for (let i = 0; i < nPts; i++) { cx += roofPts[i].x; cy += roofPts[i].y; cz += roofPts[i].z; }
    const center = { x: cx / nPts, y: cy / nPts, z: cz / nPts - 4 };
    const roofCol = IS_NEVE ? (el.tags.aerialway === "station" ? [126, 144, 164] : [234, 240, 246]) : (el.tags.aerialway === "station" ? [68, 82, 96] : [156, 86, 68]);
    for (let i = 0; i < nPts; i++) {
      rasterizzaTriangolo(buf, zbuf, W, H, center, roofPts[i], roofPts[(i + 1) % nPts], roofCol);
    }
  }

  // 4. Impianti di risalita (ombra + cavo sospeso + piloni + stazioni)
  for (const el of osm.elements) {
    if (el.type !== "way" || !el.tags?.aerialway || !Array.isArray(el.geometry)) continue;
    const isChair = el.tags.aerialway === "chair_lift";
    const hCable = isChair ? 9 : 4;
    const shadowPts = el.geometry.filter((g) => g && g.lat >= s && g.lat <= n && g.lon >= w && g.lon <= e).map((g) => proiettaPunto(g.lat, g.lon, 0.5));
    const cablePts = el.geometry.filter((g) => g && g.lat >= s && g.lat <= n && g.lon >= w && g.lon <= e).map((g) => proiettaPunto(g.lat, g.lon, hCable));
    disegnaPolilinea(buf, zbuf, W, H, shadowPts, 1.4, [35, 42, 48], 0.25, { zBias: 11 });
    disegnaPolilinea(buf, zbuf, W, H, cablePts, isChair ? 1.8 : 1.3, [38, 46, 56], 0.95, { zBias: 20 });
  }
  for (const el of osm.elements) {
    if (el.type !== "node" || !el.tags?.aerialway) continue;
    if (el.tags.aerialway === "pylon") {
      const b = proiettaPunto(el.lat, el.lon, 0);
      const t = proiettaPunto(el.lat, el.lon, 9);
      disegnaSegmentoZ(buf, zbuf, W, H, b, t, 1.1, [54, 64, 74], 0.92, 18);
      disegnaDiscoZ(buf, zbuf, W, H, t, 1.8, [40, 48, 56], 0.95, 20);
    } else if (el.tags.aerialway === "station") {
      const p = proiettaPunto(el.lat, el.lon, 4);
      disegnaDiscoZ(buf, zbuf, W, H, p, 4.2, [44, 56, 70], 0.96, 22);
      disegnaDiscoZ(buf, zbuf, W, H, p, 2.0, [242, 246, 250], 0.96, 24);
    }
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const outPng = path.join(OUT_DIR, IS_NEVE ? "campo-felice-neve.png" : "campo-felice-base.png");
  const metaOut = path.join(OUT_DIR, IS_NEVE ? "campo-felice-neve.json" : "campo-felice-base.json");

  await sharp(buf, { raw: { width: W, height: H, channels: 4 } })
    .png({ compressionLevel: 6 })
    .toFile(outPng);

  const meta = {
    width: W,
    height: H,
    artMinX,
    artMinY,
    artMaxX,
    artMaxY,
    mpp: CFG.camera.mpp,
    headingDeg: CFG.camera.headingDeg,
    pitchDeg: CFG.camera.pitchDeg,
    skyHex: IS_NEVE ? "#d8e4ef" : "#d4dfe6",
    generatoIl: new Date().toISOString(),
  };
  writeFileSync(metaOut, JSON.stringify(meta, null, 2) + "\n");

  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  console.log(`  Render completato in ${secs}s -> ${path.relative(ROOT, outPng)} (${W}x${H} px)`);
}

main().catch((err) => {
  console.error("ERRORE RENDER:", err);
  process.exit(1);
});
