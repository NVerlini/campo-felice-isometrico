/**
 * Esportazione piramidi Deep Zoom XYZ (WebP 512x512, zoom 2..8) per estate (tiles/) e inverno innevato (tiles-neve/)
 * + dati viewer (area.json, luoghi.json, webcam.json, sentieri.json).
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { apriDem } from "./dem.mjs";
import { creaQuadro } from "./geo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CFG = JSON.parse(readFileSync(path.join(ROOT, "config/campo-felice.json"), "utf8"));
const META = JSON.parse(readFileSync(path.join(ROOT, "data/derived/campo-felice-base.json"), "utf8"));
const SRC_BASE = path.join(ROOT, "data/derived/campo-felice-base.png");
const SRC_NEVE = path.join(ROOT, "data/derived/campo-felice-neve.png");
const TILES_OUT = path.join(ROOT, "web/public/tiles");
const TILES_NEVE_OUT = path.join(ROOT, "web/public/tiles-neve");
const DATI_OUT = path.join(ROOT, "web/public/dati");

const TS = CFG.camera.tileSize; // 512
const ZMAX = CFG.camera.zoomMax; // 8
const ZMIN = CFG.camera.zoomMin; // 2

async function generaPiramide(srcPng, outDir, skyRgba, label) {
  if (!existsSync(srcPng)) throw new Error(`Manca ${path.relative(ROOT, srcPng)}. Esegui prima il render.`);
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const master = sharp(srcPng);
  const { width: W, height: H, artMinX, artMinY, artMaxX, artMaxY } = META;

  let totalTiles = 0;
  let totalBytes = 0;

  for (let z = ZMAX; z >= ZMIN; z--) {
    const scale = 2 ** (ZMAX - z);
    const span = TS * scale;
    const txMin = Math.floor(artMinX / span);
    const txMax = Math.floor((artMaxX - 1) / span);
    const tyMin = Math.floor(artMinY / span);
    const tyMax = Math.floor((artMaxY - 1) / span);

    const scaledW = Math.max(1, Math.round(W / scale));
    const scaledH = Math.max(1, Math.round(H / scale));
    const levelBuf = scale === 1
      ? await master.clone().raw().toBuffer()
      : await master.clone().resize(scaledW, scaledH, { kernel: "lanczos3" }).raw().toBuffer();

    const originX = artMinX / scale;
    const originY = artMinY / scale;

    for (let ty = tyMin; ty <= tyMax; ty++) {
      for (let tx = txMin; tx <= txMax; tx++) {
        const tileLeft = tx * TS;
        const tileTop = ty * TS;
        const interLeft = Math.max(tileLeft, Math.floor(originX));
        const interTop = Math.max(tileTop, Math.floor(originY));
        const interRight = Math.min(tileLeft + TS, Math.floor(originX) + scaledW);
        const interBottom = Math.min(tileTop + TS, Math.floor(originY) + scaledH);
        const cw = interRight - interLeft;
        const ch = interBottom - interTop;
        if (cw <= 0 || ch <= 0) continue;

        const srcLeft = interLeft - Math.floor(originX);
        const srcTop = interTop - Math.floor(originY);
        const dstLeft = interLeft - tileLeft;
        const dstTop = interTop - tileTop;

        const crop = await sharp(levelBuf, { raw: { width: scaledW, height: scaledH, channels: 4 } })
          .extract({ left: srcLeft, top: srcTop, width: cw, height: ch })
          .toBuffer();

        const tileDir = path.join(outDir, String(z), String(tx));
        mkdirSync(tileDir, { recursive: true });
        const tilePath = path.join(tileDir, `${ty}.webp`);

        const outBuf = await sharp({
          create: { width: TS, height: TS, channels: 4, background: skyRgba },
        })
          .composite([{ input: crop, raw: { width: cw, height: ch, channels: 4 }, left: dstLeft, top: dstTop }])
          .webp({ quality: z === ZMAX ? 82 : 84, effort: 4 })
          .toBuffer();

        writeFileSync(tilePath, outBuf);
        totalTiles++;
        totalBytes += outBuf.length;
      }
    }
  }

  console.log(`  Piramide ${label}: ${totalTiles} tessere WebP, ${(totalBytes / 1024 / 1024).toFixed(2)} MB.`);
  return { totalTiles, totalBytes };
}

async function generaDatiViewer(statsBase, statsNeve) {
  const dem = await apriDem(path.join(ROOT, "data/raw/dem", `${CFG.dem.tile}.tif`));
  const quadro = creaQuadro(CFG);
  const luoghiBase = JSON.parse(readFileSync(path.join(ROOT, "config/luoghi.json"), "utf8"));
  const webcamBase = JSON.parse(readFileSync(path.join(ROOT, "config/webcam.json"), "utf8"));
  const sentieriBase = JSON.parse(readFileSync(path.join(ROOT, "config/sentieri.json"), "utf8"));

  const luoghi = luoghiBase.luoghi.map((l) => {
    const qDem = Math.round(dem.campione(l.lat, l.lon));
    const quota = l.quotaOsmM ?? qDem;
    const p = quadro.daGeo(l.lat, l.lon, qDem);
    return {
      ...l,
      quotaDemM: qDem,
      quotaM: quota,
      artX: Math.round(p.x * 10) / 10,
      artY: Math.round(p.y * 10) / 10,
    };
  });

  const webcam = webcamBase.webcam.map((w) => {
    const qDem = Math.round(dem.campione(w.lat, w.lon));
    const p = quadro.daGeo(w.lat, w.lon, qDem);
    return {
      ...w,
      quotaDemM: qDem,
      artX: Math.round(p.x * 10) / 10,
      artY: Math.round(p.y * 10) / 10,
    };
  });

  const sentieri = sentieriBase.sentieri.map((st) => {
    const qDem = Math.round(dem.campione(st.centro.lat, st.centro.lon));
    const p = quadro.daGeo(st.centro.lat, st.centro.lon, qDem);
    return {
      ...st,
      centro: {
        ...st.centro,
        artX: Math.round(p.x * 10) / 10,
        artY: Math.round(p.y * 10) / 10,
      },
    };
  });

  const centroP = quadro.daGeo(CFG.centro.lat, CFG.centro.lon, dem.campione(CFG.centro.lat, CFG.centro.lon));

  const area = {
    id: CFG.id,
    nome: CFG.progetto,
    territorio: CFG.territorio,
    bboxGeo: CFG.bbox,
    bboxArt: [META.artMinX, META.artMinY, META.artMaxX, META.artMaxY],
    centro: {
      lat: CFG.centro.lat,
      lon: CFG.centro.lon,
      artX: Math.round(centroP.x * 10) / 10,
      artY: Math.round(centroP.y * 10) / 10,
      quotaDemM: Math.round(dem.campione(CFG.centro.lat, CFG.centro.lon)),
    },
    camera: CFG.camera,
    tile: {
      url: "tiles/{z}/{x}/{y}.webp",
      urlNeve: statsNeve ? "tiles-neve/{z}/{x}/{y}.webp" : null,
      formato: "webp",
      dimensione: TS,
      zoomMin: ZMIN,
      zoomMax: ZMAX,
      nativo: ZMAX,
      sfondo: META.skyHex,
      sfondoNeve: "#d8e4ef",
      conteggio: statsBase.totalTiles,
      conteggioNeve: statsNeve ? statsNeve.totalTiles : 0,
    },
    crediti: {
      osm: "© OpenStreetMap contributors (ODbL)",
      dem: CFG.dem.licenza,
      meteo: "Open-Meteo",
      stazione: "Campo Felice Srl (campofelice.it)",
    },
  };

  mkdirSync(DATI_OUT, { recursive: true });
  writeFileSync(path.join(DATI_OUT, "area.json"), JSON.stringify(area, null, 2) + "\n");
  writeFileSync(path.join(DATI_OUT, "luoghi.json"), JSON.stringify({ luoghi }, null, 2) + "\n");
  writeFileSync(path.join(DATI_OUT, "webcam.json"), JSON.stringify({ fonte: webcamBase.fonte, webcam }, null, 2) + "\n");
  writeFileSync(path.join(DATI_OUT, "sentieri.json"), JSON.stringify({ fonte: sentieriBase.fonte, sentieri }, null, 2) + "\n");
  console.log(`  Dati viewer scritti: area.json, luoghi.json (${luoghi.length}), webcam.json (${webcam.length}), sentieri.json (${sentieri.length}).`);
}

async function main() {
  console.log("=== EXPORT PIRAMIDI WEBP CAMPO FELICE ===");
  const statsBase = await generaPiramide(SRC_BASE, TILES_OUT, { r: 212, g: 223, b: 230, alpha: 1 }, "estate");
  let statsNeve = null;
  if (existsSync(SRC_NEVE)) {
    statsNeve = await generaPiramide(SRC_NEVE, TILES_NEVE_OUT, { r: 216, g: 228, b: 239, alpha: 1 }, "neve");
  }
  await generaDatiViewer(statsBase, statsNeve);
}

main().catch((err) => {
  console.error("ERRORE EXPORT:", err);
  process.exit(1);
});
