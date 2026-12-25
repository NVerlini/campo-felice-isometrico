/**
 * Stato neve reale su Campo Felice da immagini satellitari (GET /api/neve).
 * 1) NASA GIBS WMTS VIIRS NOAA-20 / NOAA-21 NDSI Snow Cover (~375 m), ultimi 14 giorni sereni;
 * 2) Riserva 1: NOAA IMS 1 km (composito senza nuvole, exportImage TIFF U8);
 * 3) Riserva 2: Open-Meteo snow_depth sulle 3 quote di Campo Felice.
 * Cache 3 ore (edge + memoria), fallback stale fino a 24 ore.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_NEVE_MS = 3 * 60 * 60_000;
export const STALE_NEVE_MS = 24 * 60 * 60_000;
export const TIMEOUT_NEVE_MS = 7000;
const UA = "campo-felice-isometrico-mcp/1.0 (+https://nverlini.github.io/campo-felice-isometrico/)";

export const QUOTE_CAMPO_FELICE = [
  { id: "piana", nome: "Piana di Campo Felice", quotaM: 1530, lat: 42.2128993, lon: 13.4582128 },
  { id: "cisterna", nome: "Lago Cisterna / Intermedio", quotaM: 1651, lat: 42.205711, lon: 13.469684 },
  { id: "monte-rotondo", nome: "Monte Rotondo", quotaM: 2060, lat: 42.1983263, lon: 13.482705 },
];

export const LAYERS_VIIRS = [
  { id: "VIIRS_NOAA20_NDSI_Snow_Cover", satellite: "NOAA-20", nome: "NASA GIBS · VIIRS NOAA-20" },
  { id: "VIIRS_NOAA21_NDSI_Snow_Cover", satellite: "NOAA-21", nome: "NASA GIBS · VIIRS NOAA-21" },
];

const CLASSI_GIBS = {
  "0,255,0": "senza-neve",
  "0,191,255": "nuvole",
  "189,0,189": "nodata",
  "255,200,255": "nodata",
  "200,200,200": "nodata",
  "0,0,255": "acqua",
  "35,35,117": "acqua",
  "170,0,0": "nodata",
  "255,255,255": "nodata",
};

export function pixelMercatore(lat, lon, z = 8) {
  const n = 2 ** z * 256;
  const x = ((lon + 180) / 360) * n;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return { tx: Math.floor(x / 256), ty: Math.floor(y / 256), px: Math.floor(x % 256), py: Math.floor(y % 256) };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

async function decomprimiZlib(bytes) {
  const ds = new DecompressionStream("deflate");
  const w = ds.writable.getWriter();
  w.write(bytes);
  w.close();
  const res = new Response(ds.readable);
  return new Uint8Array(await res.arrayBuffer());
}

/** Decodifica PNG 8-bit (palette tipo 3, RGB tipo 2, RGBA tipo 6) in buffer RGBA. */
export async function decodificaPng(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 33 || u8[0] !== 137 || u8[1] !== 80 || u8[2] !== 78 || u8[3] !== 71) {
    throw new Error("PNG non valido");
  }
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  let plte = null, trns = null;
  const idatParts = [];
  let off = 8;
  while (off + 8 <= u8.length) {
    const len = dv.getUint32(off);
    const type = String.fromCharCode(u8[off + 4], u8[off + 5], u8[off + 6], u8[off + 7]);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > u8.length) break;
    if (type === "IHDR") {
      width = dv.getUint32(dataStart);
      height = dv.getUint32(dataStart + 4);
      bitDepth = u8[dataStart + 8];
      colorType = u8[dataStart + 9];
    } else if (type === "PLTE") {
      plte = u8.subarray(dataStart, dataEnd);
    } else if (type === "tRNS") {
      trns = u8.subarray(dataStart, dataEnd);
    } else if (type === "IDAT") {
      idatParts.push(u8.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    off = dataEnd + 4;
  }
  if (!width || !height || bitDepth !== 8 || ![2, 3, 6].includes(colorType) || !idatParts.length) {
    throw new Error("Formato PNG non supportato");
  }
  const tot = idatParts.reduce((s, p) => s + p.length, 0);
  const comp = new Uint8Array(tot);
  let pos = 0;
  for (const p of idatParts) { comp.set(p, pos); pos += p.length; }
  const raw = await decomprimiZlib(comp);
  const bpp = colorType === 3 ? 1 : colorType === 2 ? 3 : 4;
  const stride = width * bpp;
  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const xVal = raw[srcOff + x];
      const a = x >= bpp ? recon[dstOff + x - bpp] : 0;
      const b = y > 0 ? recon[dstOff - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstOff - stride + x - bpp] : 0;
      let val = xVal;
      if (f === 1) val = (xVal + a) & 255;
      else if (f === 2) val = (xVal + b) & 255;
      else if (f === 3) val = (xVal + ((a + b) >> 1)) & 255;
      else if (f === 4) val = (xVal + paeth(a, b, c)) & 255;
      recon[dstOff + x] = val;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  if (colorType === 3) {
    if (!plte) throw new Error("PNG palette senza PLTE");
    for (let i = 0; i < width * height; i++) {
      const idx = recon[i];
      rgba[i * 4] = plte[idx * 3] ?? 0;
      rgba[i * 4 + 1] = plte[idx * 3 + 1] ?? 0;
      rgba[i * 4 + 2] = plte[idx * 3 + 2] ?? 0;
      rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  } else if (colorType === 2) {
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = recon[i * 3];
      rgba[i * 4 + 1] = recon[i * 3 + 1];
      rgba[i * 4 + 2] = recon[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  } else {
    rgba.set(recon);
  }
  return { width, height, rgba };
}

export function classificaPixelGibs(r, g, b, a) {
  const k = r + "," + g + "," + b;
  if (k in CLASSI_GIBS) return CLASSI_GIBS[k];
  if (a < 128) return "nodata";
  return "neve";
}

function campionaFinestra(img, px, py) {
  const get = (x, y) => {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return "nodata";
    const k = (y * img.width + x) * 4;
    return classificaPixelGibs(img.rgba[k], img.rgba[k + 1], img.rgba[k + 2], img.rgba[k + 3]);
  };
  const centro = get(px, py);
  if (centro === "neve" || centro === "senza-neve") return centro;
  let neve = 0, senza = 0, nuvole = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const s = get(px + dx, py + dy);
      if (s === "neve") neve++;
      else if (s === "senza-neve") senza++;
      else if (s === "nuvole") nuvole++;
    }
  }
  if (neve > 0 || senza > 0) return neve > senza ? "neve" : "senza-neve";
  if (centro === "nuvole" || nuvole > 0) return "nuvole";
  return "nodata";
}

export function decidiInnevata(quote) {
  const conNeve = quote.filter((q) => q.stato === "neve").length;
  return conNeve >= 2;
}

/** Decodifica un piccolo TIFF baseline U8 non compresso (risposta NOAA IMS exportImage). */
export function decodificaTiffU8(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 16) throw new Error("TIFF troppo corto");
  const le = u8[0] === 0x49 && u8[1] === 0x49;
  if (!le && !(u8[0] === 0x4d && u8[1] === 0x4d)) throw new Error("Intestazione TIFF non valida");
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const u16 = (o) => dv.getUint16(o, le);
  const u32 = (o) => dv.getUint32(o, le);
  const ifdOff = u32(4);
  const nEntries = u16(ifdOff);
  let width = 0, height = 0, stripOffset = 0, compression = 1;
  for (let i = 0; i < nEntries; i++) {
    const e = ifdOff + 2 + i * 12;
    const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
    const val = type === 3 && count === 1 ? u16(e + 8) : u32(e + 8);
    if (tag === 256) width = val;
    else if (tag === 257) height = val;
    else if (tag === 259) compression = val;
    else if (tag === 273) stripOffset = count === 1 ? val : u32(val);
  }
  if (!width || !height || compression !== 1 || stripOffset + width * height > u8.length) {
    throw new Error("TIFF non supportato");
  }
  return { width, height, data: u8.subarray(stripOffset, stripOffset + width * height) };
}

async function caricaDaViirs(fetchFn, ora, timeoutMs) {
  const tile = pixelMercatore(QUOTE_CAMPO_FELICE[0].lat, QUOTE_CAMPO_FELICE[0].lon, 8);
  let parziale = null;
  for (let giorni = 0; giorni <= 12; giorni++) {
    const data = new Date(ora() - giorni * 86400_000).toISOString().slice(0, 10);
    for (const layer of LAYERS_VIIRS) {
      const url = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/" + layer.id +
        "/default/" + data + "/GoogleMapsCompatible_Level8/8/" + tile.ty + "/" + tile.tx + ".png";
      let r;
      try {
        r = await fetchFn(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
      } catch { continue; }
      if (!r.ok) continue;
      let img;
      try { img = await decodificaPng(new Uint8Array(await r.arrayBuffer())); } catch { continue; }
      const quote = QUOTE_CAMPO_FELICE.map((q) => {
        const p = pixelMercatore(q.lat, q.lon, 8);
        const stato = p.tx === tile.tx && p.ty === tile.ty ? campionaFinestra(img, p.px, p.py) : "nodata";
        return { id: q.id, nome: q.nome, quotaM: q.quotaM, stato };
      });
      const chiari = quote.filter((q) => q.stato === "neve" || q.stato === "senza-neve").length;
      if (chiari === 3) {
        return {
          fonte: layer.nome,
          satellite: layer.satellite,
          dataOsservazione: data,
          innevata: decidiInnevata(quote),
          quote,
          aggiornato: new Date(ora()).toISOString(),
        };
      }
      if (chiari >= 2 && !parziale) {
        parziale = {
          fonte: layer.nome,
          satellite: layer.satellite,
          dataOsservazione: data,
          innevata: decidiInnevata(quote),
          quote,
          aggiornato: new Date(ora()).toISOString(),
        };
      }
    }
  }
  return parziale;
}

async function caricaDaNoaaIms(fetchFn, ora, timeoutMs) {
  const bbox = [13.13, 41.93, 13.20, 41.96];
  const w = 8, h = 4;
  const url = "https://mapservices.weather.noaa.gov/raster/rest/services/obs/usnic_ims_snow_ice_1km/ImageServer/exportImage" +
    "?bbox=" + bbox.join(",") + "&bboxSR=4326&size=" + w + "," + h + "&imageSR=4326&format=tiff&pixelType=U8&f=image";
  const r = await fetchFn(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error("NOAA IMS HTTP " + r.status);
  const tiff = decodificaTiffU8(new Uint8Array(await r.arrayBuffer()));
  const quote = QUOTE_CAMPO_FELICE.map((q) => {
    const px = Math.min(tiff.width - 1, Math.max(0, Math.floor(((q.lon - bbox[0]) / (bbox[2] - bbox[0])) * tiff.width)));
    const py = Math.min(tiff.height - 1, Math.max(0, Math.floor(((bbox[3] - q.lat) / (bbox[3] - bbox[1])) * tiff.height)));
    const v = tiff.data[py * tiff.width + px];
    const stato = v === 4 ? "neve" : v === 2 ? "senza-neve" : "nodata";
    return { id: q.id, nome: q.nome, quotaM: q.quotaM, stato };
  });
  if (!quote.some((q) => q.stato === "neve" || q.stato === "senza-neve")) throw new Error("NOAA IMS senza dati utili");
  return {
    fonte: "NOAA IMS 1 km",
    satellite: "IMS",
    dataOsservazione: new Date(ora() - 86400_000).toISOString().slice(0, 10),
    innevata: decidiInnevata(quote),
    quote,
    aggiornato: new Date(ora()).toISOString(),
  };
}

async function caricaDaOpenMeteo(fetchFn, ora, timeoutMs) {
  const lat = QUOTE_CAMPO_FELICE.map((q) => q.lat).join(",");
  const lon = QUOTE_CAMPO_FELICE.map((q) => q.lon).join(",");
  const ele = QUOTE_CAMPO_FELICE.map((q) => q.quotaM).join(",");
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
    "&elevation=" + ele + "&current=snow_depth&timezone=Europe%2FRome";
  const r = await fetchFn(url, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error("Open-Meteo HTTP " + r.status);
  const j = await r.json();
  const lista = Array.isArray(j) ? j : [j];
  const quote = QUOTE_CAMPO_FELICE.map((q, i) => {
    const m = lista[i]?.current?.snow_depth;
    const cm = typeof m === "number" && Number.isFinite(m) ? Math.round(m * 100) : null;
    const stato = cm == null ? "nodata" : cm > 0 ? "neve" : "senza-neve";
    return { id: q.id, nome: q.nome, quotaM: q.quotaM, stato, ...(cm != null ? { neveCm: cm } : {}) };
  });
  return {
    fonte: "Open-Meteo (modello)",
    satellite: null,
    dataOsservazione: new Date(ora()).toISOString().slice(0, 10),
    innevata: decidiInnevata(quote),
    quote,
    aggiornato: new Date(ora()).toISOString(),
  };
}

export class ErroreNeve extends Error {}

let ultimoNeve = null;
export function azzeraUltimoNeve() { ultimoNeve = null; }

export async function caricaNeve({ fetchFn = fetch, cache, timeoutMs = TIMEOUT_NEVE_MS, ora = () => Date.now(), ultimoCondiviso = null } = {}) {
  const carica = async () => {
    try {
      const viirs = await caricaDaViirs(fetchFn, ora, timeoutMs);
      if (viirs) { ultimoNeve = { dati: viirs, quando: ora() }; return viirs; }
    } catch { /* passa alla riserva */ }
    try {
      const ims = await caricaDaNoaaIms(fetchFn, ora, timeoutMs);
      ultimoNeve = { dati: ims, quando: ora() };
      return ims;
    } catch { /* passa alla riserva */ }
    try {
      const om = await caricaDaOpenMeteo(fetchFn, ora, timeoutMs);
      ultimoNeve = { dati: om, quando: ora() };
      return om;
    } catch { /* passa allo stale */ }
    const condiviso = ultimoCondiviso ? await ultimoCondiviso() : null;
    if (condiviso) return { ...condiviso, stale: true };
    if (ultimoNeve && ora() - ultimoNeve.quando <= STALE_NEVE_MS) return { ...ultimoNeve.dati, stale: true };
    throw new ErroreNeve("Dati neve satellitari temporaneamente non disponibili");
  };
  return cache ? cache.ottieni("neve", TTL_NEVE_MS, carica) : carica();
}

const CHIAVE_EDGE = EDGE_ORIGIN + "/api/neve";
const CHIAVE_EDGE_ULTIMO = EDGE_ORIGIN + "/api/neve?ultimo-buono=1";

export async function datiNeveCondivisi(opts = {}) {
  const valida = (d) => d && typeof d.innevata === "boolean" && Array.isArray(d.quote);
  const fresco = await leggiEdge(CHIAVE_EDGE, TTL_NEVE_MS, valida);
  if (fresco) return fresco;
  try {
    const d = await caricaNeve({ ...opts, ultimoCondiviso: () => leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_NEVE_MS, valida) });
    if (!d.stale) {
      await scriviEdge(CHIAVE_EDGE, d, TTL_NEVE_MS / 1000);
      await scriviEdge(CHIAVE_EDGE_ULTIMO, d, STALE_NEVE_MS / 1000);
    }
    return d;
  } catch (e) {
    const ultimo = await leggiEdge(CHIAVE_EDGE_ULTIMO, STALE_NEVE_MS, valida);
    if (ultimo) return { ...ultimo, stale: true };
    throw e;
  }
}

export async function rispostaNeve(opts, intestazioni = {}) {
  try {
    const d = await datiNeveCondivisi(opts);
    return new Response(JSON.stringify(d), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": d.stale ? "public, max-age=300" : "public, max-age=10800", ...intestazioni },
    });
  } catch {
    return new Response(JSON.stringify({ errore: "Dati neve temporaneamente non disponibili" }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...intestazioni },
    });
  }
}
