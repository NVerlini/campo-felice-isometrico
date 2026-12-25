/**
 * Copernicus DEM GLO-30 Public (Cloud Optimized GeoTIFF su AWS Open Data, senza credenziali).
 * Tile N42 E013 per Campo Felice e Altopiano delle Rocche (Abruzzo).
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fromFile } from "geotiff";

const USER_AGENT = "campo-felice-isometrico/0.1 (+https://github.com/NVerlini)";

export async function assicuratiDem(rawDir, demCfg) {
  const dir = path.join(rawDir, "dem");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${demCfg.tile}.tif`);
  if (existsSync(file)) return file;
  console.log(`  DEM: scarico ${demCfg.tile} (Copernicus GLO-30, accesso pubblico)...`);
  const res = await fetch(demCfg.url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Copernicus DEM HTTP ${res.status} su ${demCfg.url}`);
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  renameSync(tmp, file);
  return file;
}

export async function apriDem(file) {
  const image = await (await fromFile(file)).getImage();
  const larghezza = image.getWidth();
  const altezza = image.getHeight();
  const dati = (await image.readRasters())[0];
  const [ox, oy] = image.getOrigin();
  const [sx, sy] = image.getResolution();
  if (!(sx > 0) || !(sy < 0)) throw new Error(`DEM: risoluzione inattesa ${sx}, ${sy}`);

  function campione(lat, lon) {
    const fx = (lon - ox) / sx;
    const fy = (lat - oy) / sy;
    if (fx < 0 || fy < 0 || fx > larghezza - 1 || fy > altezza - 1) return NaN;
    const ix = Math.min(larghezza - 2, Math.floor(fx));
    const iy = Math.min(altezza - 2, Math.floor(fy));
    const ax = fx - ix;
    const ay = fy - iy;
    const v = (x, y) => dati[y * larghezza + x];
    return (
      (v(ix, iy) * (1 - ax) + v(ix + 1, iy) * ax) * (1 - ay) +
      (v(ix, iy + 1) * (1 - ax) + v(ix + 1, iy + 1) * ax) * ay
    );
  }

  return { campione, larghezza, altezza, origine: [ox, oy], risoluzione: [sx, sy] };
}
