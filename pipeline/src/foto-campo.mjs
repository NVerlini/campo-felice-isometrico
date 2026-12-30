/**
 * Confronto foto geolocalizzate dal campo (EXIF GPS + direzione bussola)
 * con la mappa isometrica e la maschera neve Sentinel-2.
 *
 * Uso:
 *   node pipeline/src/foto-campo.mjs [--dir=data/raw/foto-campo] [--out=anteprime-neve/confronto-foto-campo.jpg]
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { apriDem } from "./dem.mjs";
import { creaQuadro } from "./geo.mjs";
import { wgs84ToUtm33N } from "./neve-sentinel2.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CFG = JSON.parse(readFileSync(path.join(ROOT, "config/campo-felice.json"), "utf8"));
const META_BASE = JSON.parse(readFileSync(path.join(ROOT, "data/derived/campo-felice-base.json"), "utf8"));
const DEM_FILE = path.join(ROOT, "data/raw/dem", `${CFG.dem.tile}.tif`);
const NEVE_REALE_PNG = path.join(ROOT, "data/derived/campo-felice-neve-reale.png");
const MASK_PNG = path.join(ROOT, "data/derived/neve-sentinel2-mask.png");
const MASK_META_FILE = path.join(ROOT, "data/derived/neve-sentinel2-meta.json");

/**
 * Estrae lat, lon, altitudine, direzione bussola (GPSImgDirection) e data scatto
 * da un buffer JPEG con header EXIF APP1 (senza dipendenze esterne).
 */
export function leggiExifGps(buf) {
  if (!buf || buf.length < 16 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const len = buf.readUInt16BE(offset + 2);
    if (marker === 0xe1 && buf.toString("ascii", offset + 4, offset + 10) === "Exif\0\0") {
      const tiffStart = offset + 10;
      const le = buf.toString("ascii", tiffStart, tiffStart + 2) === "II";
      const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
      const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
      const rat = (o) => {
        const num = u32(o);
        const den = u32(o + 4);
        return den ? num / den : 0;
      };

      const ifd0 = tiffStart + u32(tiffStart + 4);
      const n0 = u16(ifd0);
      let gpsIfd = 0;
      let exifIfd = 0;
      for (let i = 0; i < n0; i++) {
        const e = ifd0 + 2 + i * 12;
        const tag = u16(e);
        if (tag === 0x8825) gpsIfd = tiffStart + u32(e + 8);
        else if (tag === 0x8769) exifIfd = tiffStart + u32(e + 8);
      }
      if (!gpsIfd) return null;

      let dateTimeOriginal = null;
      if (exifIfd && exifIfd + 2 < buf.length) {
        const ne = u16(exifIfd);
        for (let i = 0; i < ne; i++) {
          const e = exifIfd + 2 + i * 12;
          if (u16(e) === 0x9003) {
            const count = u32(e + 4);
            const valOff = tiffStart + u32(e + 8);
            if (valOff + count <= buf.length) {
              dateTimeOriginal = buf.toString("ascii", valOff, valOff + count).replace(/\0+$/, "");
            }
          }
        }
      }

      const ng = u16(gpsIfd);
      let latRef = "N", lonRef = "E", latDms = null, lonDms = null;
      let altM = null, altRef = 0, dirDeg = null, dirRef = "T";

      for (let i = 0; i < ng; i++) {
        const e = gpsIfd + 2 + i * 12;
        const tag = u16(e);
        const valOff = tiffStart + u32(e + 8);
        if (tag === 0x0001) latRef = String.fromCharCode(buf[e + 8]);
        else if (tag === 0x0002 && valOff + 24 <= buf.length) {
          latDms = [rat(valOff), rat(valOff + 8), rat(valOff + 16)];
        } else if (tag === 0x0003) lonRef = String.fromCharCode(buf[e + 8]);
        else if (tag === 0x0004 && valOff + 24 <= buf.length) {
          lonDms = [rat(valOff), rat(valOff + 8), rat(valOff + 16)];
        } else if (tag === 0x0005) altRef = buf[e + 8];
        else if (tag === 0x0006 && valOff + 8 <= buf.length) altM = rat(valOff);
        else if (tag === 0x0010) dirRef = String.fromCharCode(buf[e + 8]);
        else if (tag === 0x0011 && valOff + 8 <= buf.length) dirDeg = rat(valOff);
      }

      if (!latDms || !lonDms) return null;
      let lat = latDms[0] + latDms[1] / 60 + latDms[2] / 3600;
      let lon = lonDms[0] + lonDms[1] / 60 + lonDms[2] / 3600;
      if (latRef === "S") lat = -lat;
      if (lonRef === "W") lon = -lon;
      if (altM != null && altRef === 1) altM = -altM;

      return {
        lat: +lat.toFixed(6),
        lon: +lon.toFixed(6),
        altM: altM != null ? Math.round(altM) : null,
        headingDeg: dirDeg != null ? +dirDeg.toFixed(1) : null,
        headingRef: dirRef,
        dateTimeOriginal,
      };
    }
    offset += 2 + len;
  }
  return null;
}

function spostaGeo(lat, lon, bearingDeg, distM) {
  const R = 6371000;
  const brng = (bearingDeg * Math.PI) / 180;
  const dLat = (distM * Math.cos(brng)) / R;
  const dLon = (distM * Math.sin(brng)) / (R * Math.cos((lat * Math.PI) / 180));
  return [lat + (dLat * 180) / Math.PI, lon + (dLon * 180) / Math.PI];
}

function escXml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function main() {
  const argDir = process.argv.find((a) => a.startsWith("--dir="))?.slice(6);
  const argOut = process.argv.find((a) => a.startsWith("--out="))?.slice(6);
  const fotoDir = path.resolve(ROOT, argDir || "data/raw/foto-campo");
  const outImg = path.resolve(ROOT, argOut || "anteprime-neve/confronto-foto-campo.jpg");
  const outJson = path.join(ROOT, "data/derived/foto-campo-report.json");

  if (!existsSync(fotoDir)) {
    mkdirSync(fotoDir, { recursive: true });
    console.log(`Cartella creata: ${path.relative(ROOT, fotoDir)}. Inserisci le foto JPEG con EXIF GPS e riesegui.`);
    return;
  }

  const files = readdirSync(fotoDir)
    .filter((f) => /\.jpe?g$/i.test(f))
    .sort();

  if (files.length === 0) {
    console.log(`Nessuna foto JPEG trovata in ${path.relative(ROOT, fotoDir)}. Pronto per le foto di domani.`);
    return;
  }

  const dem = await apriDem(DEM_FILE);
  const quadro = creaQuadro(CFG);
  const maskMeta = existsSync(MASK_META_FILE) ? JSON.parse(readFileSync(MASK_META_FILE, "utf8")) : null;
  let maskRaw = null;
  if (existsSync(MASK_PNG) && maskMeta?.maskUtm) {
    const { data } = await sharp(MASK_PNG).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
    maskRaw = data;
  }

  const [s, w, n, e] = CFG.bbox;
  const punti = [];

  for (const fname of files) {
    const full = path.join(fotoDir, fname);
    const buf = readFileSync(full);
    const exif = leggiExifGps(buf);
    if (!exif) {
      console.warn(`  [SKIP] ${fname}: nessun tag EXIF GPS trovato.`);
      continue;
    }
    const nelBbox = exif.lat >= s && exif.lat <= n && exif.lon >= w && exif.lon <= e;
    const qDem = Math.round(dem.campione(exif.lat, exif.lon));
    const p = quadro.daGeo(exif.lat, exif.lon, qDem);
    const px = p.x - META_BASE.artMinX;
    const py = p.y - META_BASE.artMinY;

    let dirPx = null;
    if (exif.headingDeg != null) {
      const [lat2, lon2] = spostaGeo(exif.lat, exif.lon, exif.headingDeg, 260);
      const q2 = dem.campione(lat2, lon2);
      const p2 = quadro.daGeo(lat2, lon2, q2);
      dirPx = { x: p2.x - META_BASE.artMinX, y: p2.y - META_BASE.artMinY };
    }

    let neveMaskPct = null;
    if (maskRaw && maskMeta?.maskUtm) {
      const { ox, oy, rx, ry, width, height } = maskMeta.maskUtm;
      const [ux, uy] = wgs84ToUtm33N(exif.lat, exif.lon);
      const mx = Math.floor((ux - ox) / rx);
      const my = Math.floor((uy - oy) / ry);
      if (mx >= 0 && my >= 0 && mx < width && my < height) {
        neveMaskPct = Math.round((maskRaw[my * width + mx] / 255) * 100);
      }
    }

    punti.push({
      indice: punti.length + 1,
      file: fname,
      path: full,
      nelBbox,
      quotaDemM: qDem,
      neveMaskPct,
      canvasPx: { x: Math.round(px), y: Math.round(py) },
      dirPx: dirPx ? { x: Math.round(dirPx.x), y: Math.round(dirPx.y) } : null,
      ...exif,
    });
  }

  writeFileSync(outJson, JSON.stringify({ generatoIl: new Date().toISOString(), totale: punti.length, punti }, null, 2) + "\n");

  if (punti.length === 0) {
    console.log("Nessuna foto con EXIF GPS valido.");
    return;
  }

  // Crea immagine di confronto: sinistra = crop mappa neve reale + marker + coni direzione, destra = miniature foto
  const mapW = 1400;
  const mapH = Math.round((META_BASE.height / META_BASE.width) * mapW);
  const scale = mapW / META_BASE.width;

  const svgParts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${mapW}" height="${mapH}">`];
  for (const pt of punti) {
    const x = pt.canvasPx.x * scale;
    const y = pt.canvasPx.y * scale;
    if (pt.dirPx) {
      const dx = pt.dirPx.x * scale - x;
      const dy = pt.dirPx.y * scale - y;
      const ang = Math.atan2(dy, dx);
      const len = Math.max(42, Math.min(90, Math.hypot(dx, dy)));
      const a1 = ang - 0.34;
      const a2 = ang + 0.34;
      const x1 = x + Math.cos(a1) * len;
      const y1 = y + Math.sin(a1) * len;
      const x2 = x + Math.cos(a2) * len;
      const y2 = y + Math.sin(a2) * len;
      svgParts.push(
        `<polygon points="${x.toFixed(1)},${y.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="rgba(255,196,0,0.42)" stroke="#f59e0b" stroke-width="2"/>`
      );
      svgParts.push(
        `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + Math.cos(ang) * len).toFixed(1)}" y2="${(y + Math.sin(ang) * len).toFixed(1)}" stroke="#f59e0b" stroke-width="2.5"/>`
      );
    }
    svgParts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="#dc2626" stroke="#ffffff" stroke-width="3"/>`);
    svgParts.push(
      `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="bold" fill="#ffffff">${pt.indice}</text>`
    );
  }
  svgParts.push("</svg>");

  const mapBuf = await sharp(NEVE_REALE_PNG, { limitInputPixels: false })
    .resize(mapW, mapH)
    .composite([{ input: Buffer.from(svgParts.join("")), top: 0, left: 0 }])
    .jpeg({ quality: 90 })
    .toBuffer();

  // Miniature a destra (2 colonne)
  const thumbW = 360;
  const thumbH = 240;
  const cols = Math.min(2, punti.length);
  const rows = Math.ceil(punti.length / cols);
  const sideW = cols * (thumbW + 16) + 16;
  const totalW = mapW + sideW;
  const totalH = Math.max(mapH, rows * (thumbH + 54) + 24);

  const composites = [{ input: mapBuf, left: 0, top: 0 }];
  for (let i = 0; i < punti.length; i++) {
    const pt = punti[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const lx = mapW + 16 + col * (thumbW + 16);
    const ty = 16 + row * (thumbH + 54);
    const tBuf = await sharp(pt.path).rotate().resize(thumbW, thumbH, { fit: "cover" }).jpeg({ quality: 85 }).toBuffer();
    composites.push({ input: tBuf, left: lx, top: ty });
    const dirTxt = pt.headingDeg != null ? ` · ${pt.headingDeg}°` : "";
    const maskTxt = pt.neveMaskPct != null ? ` · S2 ${pt.neveMaskPct}%` : "";
    const cap = `#${pt.indice} ${pt.file} (${pt.quotaDemM} m${dirTxt}${maskTxt})`;
    const capSvg = Buffer.from(
      `<svg width="${thumbW}" height="38"><rect width="${thumbW}" height="38" fill="#0f172a"/><text x="8" y="16" font-family="sans-serif" font-size="12" font-weight="bold" fill="#fff">${escXml(cap.slice(0, 52))}</text><text x="8" y="31" font-family="sans-serif" font-size="11" fill="#cbd5e1">${pt.lat.toFixed(5)}, ${pt.lon.toFixed(5)}${pt.dateTimeOriginal ? " · " + escXml(pt.dateTimeOriginal) : ""}</text></svg>`
    );
    composites.push({ input: capSvg, left: lx, top: ty + thumbH });
  }

  mkdirSync(path.dirname(outImg), { recursive: true });
  await sharp({ create: { width: totalW, height: totalH, channels: 3, background: { r: 15, g: 23, b: 42 } } })
    .composite(composites)
    .jpeg({ quality: 90 })
    .toFile(outImg);

  console.log(`Confronto salvato in ${path.relative(ROOT, outImg)} (${punti.length} foto elaborate).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("ERRORE FOTO-CAMPO:", err);
    process.exit(1);
  });
}
