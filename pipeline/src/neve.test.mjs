/**
 * Test automatici per selezione piramide neve (tiles / tiles-neve-reale / tiles-neve),
 * fonte Sentinel-2 IT/EN e parser EXIF GPS di foto-campo.mjs.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  baseTilePerStagione,
  scegliStagioneMappa,
  testoFonteSentinel2,
  testoNeveNaturale,
} from "../../web/src/neve.mjs";
import { leggiExifGps } from "./foto-campo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TILE_FULL = {
  url: "tiles/{z}/{x}/{y}.webp",
  urlNeve: "tiles-neve/{z}/{x}/{y}.webp",
  urlNeveReale: "tiles-neve-reale/{z}/{x}/{y}.webp",
};

test("Scelta piramide: neve naturale diffusa usa tiles-neve/", () => {
  const s = scegliStagioneMappa({
    neveSat: { innevata: true },
    impianti: { pisteAperte: 6 },
    tile: TILE_FULL,
  });
  assert.equal(s, "neve");
  assert.equal(baseTilePerStagione(s), "tiles-neve/");
});

test("Scelta piramide: senza neve naturale ma con piste aperte usa tiles-neve-reale/", () => {
  const s = scegliStagioneMappa({
    neveSat: { innevata: false },
    impianti: { pisteAperte: 6, stazioneAperta: true },
    tile: TILE_FULL,
  });
  assert.equal(s, "neve-reale");
  assert.equal(baseTilePerStagione(s), "tiles-neve-reale/");
});

test("Scelta piramide: senza neve naturale e senza piste aperte usa tiles/", () => {
  const s = scegliStagioneMappa({
    neveSat: { innevata: false },
    impianti: { pisteAperte: 0, stazioneAperta: false },
    tile: TILE_FULL,
  });
  assert.equal(s, "estate");
  assert.equal(baseTilePerStagione(s), "tiles/");
});

test("Scelta piramide: senza maschera neve reale ripiega su tiles/", () => {
  const s = scegliStagioneMappa({
    neveSat: { innevata: false },
    impianti: { pisteAperte: 6, stazioneAperta: true },
    tile: { url: "tiles/{z}/{x}/{y}.webp", urlNeve: "tiles-neve/{z}/{x}/{y}.webp", urlNeveReale: null },
  });
  assert.equal(s, "estate");
});

test("Fonte Sentinel-2: testo IT/EN discreto e metadati presenti in area.json e HTML", () => {
  assert.equal(
    testoFonteSentinel2({ dataIt: "22/12/2026" }, "it"),
    "Piste innevate: osservate il 22/12 (Sentinel-2)"
  );
  assert.equal(
    testoFonteSentinel2({ dataIt: "22/12/2026" }, "en"),
    "Snow-covered slopes: observed 22/12 (Sentinel-2)"
  );
  assert.equal(
    testoNeveNaturale({ innevata: false, data: "2026-12-30" }, "it"),
    "Neve naturale: assente (satellite 30/12)"
  );
  assert.equal(
    testoNeveNaturale({ innevata: true, data: "2026-12-30" }, "en"),
    "Natural snow: present (satellite 30/12)"
  );
  assert.equal(testoFonteSentinel2(null, "it"), "");

  const area = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/area.json"), "utf8"));
  assert.equal(area.tile.urlNeveReale, "tiles-neve-reale/{z}/{x}/{y}.webp");
  assert.ok(area.neveReale?.dataIt, "Manca area.neveReale.dataIt");
  assert.match(area.neveReale.fonte, /Sentinel-2/i);

  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  assert.match(html, /id="meteo-neve-s2"/);
  assert.ok(existsSync(path.join(ROOT, "pipeline/src/foto-campo.mjs")));
});

test("Parser EXIF GPS di foto-campo.mjs legge lat, lon e direzione bussola", () => {
  // Costruisce un JPEG minimo con APP1 EXIF II contenente GPSLat 42°12'36"N, GPSLon 13°27'36"E, dir 180°
  const tiff = Buffer.alloc(160, 0);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4); // IFD0 offset
  // IFD0: 1 entry -> GPS IFD pointer (0x8825) = offset 30
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8825, 10);
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(30, 18);
  // GPS IFD at 30: 5 entries
  tiff.writeUInt16LE(5, 30);
  const writeEntry = (idx, tag, type, count, val) => {
    const o = 32 + idx * 12;
    tiff.writeUInt16LE(tag, o);
    tiff.writeUInt16LE(type, o + 2);
    tiff.writeUInt32LE(count, o + 4);
    tiff.writeUInt32LE(val, o + 8);
  };
  writeEntry(0, 0x0001, 2, 2, 0x4e); // 'N'
  writeEntry(1, 0x0002, 5, 3, 100); // lat @ 100
  writeEntry(2, 0x0003, 2, 2, 0x45); // 'E'
  writeEntry(3, 0x0004, 5, 3, 124); // lon @ 124
  writeEntry(4, 0x0011, 5, 1, 148); // dir @ 148
  // Lat: 42, 12, 36 -> 42.21
  tiff.writeUInt32LE(42, 100); tiff.writeUInt32LE(1, 104);
  tiff.writeUInt32LE(12, 108); tiff.writeUInt32LE(1, 112);
  tiff.writeUInt32LE(36, 116); tiff.writeUInt32LE(1, 120);
  // Lon: 13, 27, 36 -> 13.46
  tiff.writeUInt32LE(13, 124); tiff.writeUInt32LE(1, 128);
  tiff.writeUInt32LE(27, 132); tiff.writeUInt32LE(1, 136);
  tiff.writeUInt32LE(36, 140); tiff.writeUInt32LE(1, 144);
  // Dir: 180°
  tiff.writeUInt32LE(180, 148); tiff.writeUInt32LE(1, 152);

  const app1Payload = Buffer.concat([Buffer.from("Exif\0\0", "ascii"), tiff]);
  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(app1Payload.length + 2, 2);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1Header, app1Payload, Buffer.from([0xff, 0xd9])]);

  const gps = leggiExifGps(jpg);
  assert.ok(gps);
  assert.equal(gps.lat, 42.21);
  assert.equal(gps.lon, 13.46);
  assert.equal(gps.headingDeg, 180);
});

test("chiusuraLive per meteo avverso conserva neve-reale se le piste nel bollettino sono innevate", () => {
  const stagione = scegliStagioneMappa({
    neveSat: { innevata: false, dataOsservazione: "2027-01-01" },
    impianti: { stazioneAperta: false, chiusuraLive: true, pisteAperte: 0, pisteAperteBollettino: 4 },
    tile: { urlNeve: "tiles-neve/", urlNeveReale: "tiles-neve-reale/" },
  });
  assert.equal(stagione, "neve-reale");
});
