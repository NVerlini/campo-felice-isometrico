/**
 * Corrispondenza tra le linee degli impianti di risalita OpenStreetMap e gli impianti
 * del bollettino ufficiale campofelice.it, ed esportazione delle linee proiettate
 * in coordinate d'arte isometriche (le stesse artX/artY usate dai pin), inclusi
 * piloni reali OSM (aerialway=pylon) e stazioni (aerialway=station).
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apriDem } from "./dem.mjs";
import { creaQuadro } from "./geo.mjs";

const TIPI_OSM = {
  chair_lift: "seggiovia",
  gondola: "cabinovia",
  cable_car: "funivia",
  "t-bar": "skilift",
  "j-bar": "skilift",
  platter: "skilift",
  drag_lift: "skilift",
  magic_carpet: "tappeto",
  rope_tow: "manovia",
};

const PREFISSI_TIPO = /\b(seggiovia|cabinovia|funivia|skilift|sciovia|tappeto|manovia|tapis roulant)\b/g;

export function tipoDaOsm(aerialway) {
  return TIPI_OSM[aerialway] || null;
}

export function normalizzaNomeImpianto(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(PREFISSI_TIPO, " ")
    .replace(/[^a-z0-9]/g, "");
}

export function lunghezzaMetri(punti) {
  const R = 6371000;
  const rad = Math.PI / 180;
  let tot = 0;
  for (let i = 1; i < punti.length; i++) {
    const a = punti[i - 1];
    const b = punti[i];
    const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad) * R;
    const y = (b.lat - a.lat) * rad * R;
    tot += Math.hypot(x, y);
  }
  return tot;
}

function distGeoM(a, b) {
  const rad = Math.PI / 180;
  const dx = (a.lon - b.lon) * Math.cos(((a.lat + b.lat) / 2) * rad) * 111320;
  const dy = (a.lat - b.lat) * 111320;
  return Math.hypot(dx, dy);
}

const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

export function abbinaImpianto(lineaOsm, ufficiali, giaAbbinati = new Set()) {
  const tipo = tipoDaOsm(lineaOsm.aerialway);
  if (!tipo) return null;
  const compatibili = ufficiali.filter((u) => u.tipo === tipo);

  const chiaveOsm = normalizzaNomeImpianto(lineaOsm.nome);
  if (chiaveOsm) {
    const trovati = compatibili.filter((u) => normalizzaNomeImpianto(u.nome) === chiaveOsm);
    return trovati.length === 1 ? trovati[0] : null;
  }

  if (!(lineaOsm.lunghezzaM > 0)) return null;
  const candidati = compatibili.filter(
    (u) => !giaAbbinati.has(u.sigla) && u.lunghezzaM > 0 && Math.abs(u.lunghezzaM - lineaOsm.lunghezzaM) / u.lunghezzaM <= 0.03
  );
  return candidati.length === 1 ? candidati[0] : null;
}

export function abbinaTutti(lineeOsm, ufficiali) {
  const risultato = new Map();
  const usati = new Set();
  const ordinate = [...lineeOsm].sort((a, b) => (a.nome ? 0 : 1) - (b.nome ? 0 : 1));
  for (const l of ordinate) {
    const u = abbinaImpianto(l, ufficiali, usati);
    if (u && !usati.has(u.sigla)) {
      usati.add(u.sigla);
      risultato.set(l.id, u);
    } else {
      risultato.set(l.id, null);
    }
  }
  return risultato;
}

export async function esportaLineeImpianti(root) {
  const cfg = JSON.parse(readFileSync(path.join(root, "config/campo-felice.json"), "utf8"));
  const osm = JSON.parse(readFileSync(path.join(root, "data/raw/osm/campo-felice-geom.json"), "utf8"));
  const ufficiali = JSON.parse(readFileSync(path.join(root, "data/impianti-ufficiali.json"), "utf8"));
  const dem = await apriDem(path.join(root, "data/raw/dem", `${cfg.dem.tile}.tif`));
  const quadro = creaQuadro(cfg);

  const nodiPiloni = osm.elements.filter((e) => e.type === "node" && e.tags?.aerialway === "pylon");
  const nodiStazioni = osm.elements.filter((e) => e.type === "node" && e.tags?.aerialway === "station");

  const linee = osm.elements
    .filter((e) => e.type === "way" && e.tags?.aerialway && Array.isArray(e.geometry))
    .map((e) => ({
      id: e.id,
      aerialway: e.tags.aerialway,
      nome: e.tags.name || null,
      geometry: e.geometry.filter((g) => g && Number.isFinite(g.lat) && Number.isFinite(g.lon)),
    }))
    .filter((l) => l.geometry.length >= 2)
    .map((l) => ({ ...l, lunghezzaM: lunghezzaMetri(l.geometry) }));

  const abbinati = abbinaTutti(linee, ufficiali.impianti);

  const impianti = linee.map((l) => {
    const u = abbinati.get(l.id);
    const tipo = tipoDaOsm(l.aerialway);
    const hCavo = l.aerialway === "chair_lift" ? 9 : 4;
    const quoteRaw = l.geometry.map((g) => dem.campione(g.lat, g.lon));
    const versoMonte = quoteRaw[quoteRaw.length - 1] >= quoteRaw[0];
    const geomOrd = versoMonte ? l.geometry : [...l.geometry].reverse();
    const qOrd = versoMonte ? quoteRaw : [...quoteRaw].reverse();

    const punti = geomOrd.map((g, i) => {
      const p = quadro.daGeo(g.lat, g.lon, qOrd[i] + hCavo);
      return [r1(p.x), r1(p.y)];
    });
    const puntiTerra = geomOrd.map((g, i) => {
      const p = quadro.daGeo(g.lat, g.lon, qOrd[i]);
      return [r1(p.x), r1(p.y)];
    });

    // Tangente unitaria locale al vertice i in coordinate d'arte
    const tangente = (i) => {
      const a = punti[Math.max(0, i - 1)];
      const b = punti[Math.min(punti.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      return [dx / len, dy / len];
    };

    // Piloni reali OSM lungo i vertici della linea
    const piloni = [];
    for (let i = 0; i < geomOrd.length; i++) {
      const g = geomOrd[i];
      const py = nodiPiloni.find((n) => distGeoM(n, g) < 3.5);
      if (!py) continue;
      const [dx, dy] = tangente(i);
      piloni.push({
        xTerra: puntiTerra[i][0],
        yTerra: puntiTerra[i][1],
        xCavo: punti[i][0],
        yCavo: punti[i][1],
        perpX: r3(-dy),
        perpY: r3(dx),
        osm: `node/${py.id}`,
      });
    }

    // Stazioni di valle (indice 0) e monte (ultimo indice) con riferimento OSM se presente
    const mkStazione = (idx) => {
      const g = geomOrd[idx];
      const st = nodiStazioni.find((n) => distGeoM(n, g) < 18);
      const [dx, dy] = tangente(idx);
      return {
        xTerra: puntiTerra[idx][0],
        yTerra: puntiTerra[idx][1],
        xCavo: punti[idx][0],
        yCavo: punti[idx][1],
        dx: r3(dx),
        dy: r3(dy),
        osm: st ? `node/${st.id}` : null,
      };
    };

    return {
      id: `osm-way-${l.id}`,
      osm: `way/${l.id}`,
      nomeOsm: l.nome,
      sigla: u ? u.sigla : null,
      nome: u ? u.nome : null,
      tipo,
      aerialway: l.aerialway,
      lunghezzaOsmM: Math.round(l.lunghezzaM),
      quotaValleM: Math.round(qOrd[0]),
      quotaMonteM: Math.round(qOrd[qOrd.length - 1]),
      altezzaCavoM: hCavo,
      punti,
      puntiTerra,
      piloni,
      stazioni: {
        valle: mkStazione(0),
        monte: mkStazione(geomOrd.length - 1),
      },
    };
  });

  const out = {
    fonteGeometrie: "OpenStreetMap contributors (ODbL)",
    fonteQuote: cfg.dem.licenza,
    fonteImpianti: ufficiali.fonte,
    sistemaCoordinate: "coordinate d'arte isometriche (artX/artY), identiche a quelle dei pin",
    impianti,
  };
  const dir = path.join(root, "web/public/dati");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "impianti-linee.json"), JSON.stringify(out, null, 1) + "\n");
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const out = await esportaLineeImpianti(root);
  let totPiloni = 0;
  for (const i of out.impianti) {
    totPiloni += i.piloni.length;
    console.log(i.osm, i.aerialway, i.nomeOsm || "-", "->", i.sigla || "(nessuno)", i.tipo, i.punti.length + " pts,", i.piloni.length + " piloni");
  }
  console.log("Totale piloni reali esportati:", totPiloni);
}
