/**
 * Corrispondenza tra le linee degli impianti di risalita OpenStreetMap e gli impianti
 * del bollettino ufficiale campofelice.it, ed esportazione delle linee proiettate
 * in coordinate d'arte isometriche (le stesse artX/artY usate dai pin).
 *
 * Regole di abbinamento (nessun dato inventato):
 *  1. nome OSM presente -> confronto sul nome normalizzato (minuscole, senza accenti,
 *     senza il tipo "seggiovia/skilift/tappeto/...", senza spazi e punteggiatura),
 *     con tipo di impianto compatibile. Es. "Monte Rotondo" == "Seggiovia Monterotondo".
 *  2. linea OSM senza nome -> solo se esiste un unico impianto ufficiale dello stesso tipo
 *     la cui lunghezza dichiarata coincide con quella misurata sulla geometria OSM (±3%)
 *     e che non è già abbinato per nome.
 *  3. altrimenti nessun abbinamento (sigla null): la linea non viene mai animata.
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

/**
 * Abbina una linea OSM { nome, aerialway, lunghezzaM } alla lista ufficiale
 * [{ sigla, nome, tipo, lunghezzaM }]. Restituisce l'impianto ufficiale o null.
 */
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

/** Abbina tutte le linee OSM; garantisce che ogni impianto ufficiale sia usato al massimo una volta. */
export function abbinaTutti(lineeOsm, ufficiali) {
  const risultato = new Map();
  const usati = new Set();
  // Prima i nomi (più affidabili), poi le linee senza nome.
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
    // Stessa quota del cavo disegnato nel render: +9 m seggiovie, +4 m altri impianti.
    const hCavo = l.aerialway === "chair_lift" ? 9 : 4;
    const quote = l.geometry.map((g) => dem.campione(g.lat, g.lon));
    let punti = l.geometry.map((g, i) => {
      const p = quadro.daGeo(g.lat, g.lon, quote[i] + hCavo);
      return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
    });
    // Orienta la linea dalla stazione a valle a quella a monte (DEM reale).
    const versoMonte = quote[quote.length - 1] >= quote[0];
    if (!versoMonte) punti = punti.reverse();
    const qOrd = versoMonte ? quote : [...quote].reverse();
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
  for (const i of out.impianti) {
    console.log(i.osm, i.aerialway, i.nomeOsm || "-", "->", i.sigla || "(nessuno)", i.nome || "", i.tipo, i.lunghezzaOsmM + " m", i.punti.length + " punti");
  }
}
