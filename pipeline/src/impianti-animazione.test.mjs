/**
 * Test: linee impianti proiettate e abbinamento con il bollettino ufficiale campofelice.it.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abbinaImpianto, abbinaTutti, normalizzaNomeImpianto } from "./impianti-linee.mjs";
import { statoApertura, preparaPercorso, puntoLungo, parametriRendering } from "../../web/src/impianti-animazione.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const leggi = (p) => JSON.parse(readFileSync(path.join(ROOT, p), "utf8"));

const ufficiali = leggi("data/impianti-ufficiali.json").impianti;
const linee = leggi("web/public/dati/impianti-linee.json").impianti;
const osm = leggi("data/raw/osm/campo-felice-geom.json").elements.filter((e) => e.type === "way" && e.tags?.aerialway);

test("normalizzazione nomi: Monte Rotondo == Monterotondo, prefissi e accenti ignorati", () => {
  assert.equal(normalizzaNomeImpianto("Monte Rotondo"), normalizzaNomeImpianto("Seggiovia Monterotondo"));
  assert.equal(normalizzaNomeImpianto("Skilift Pista Dick"), "pistadick");
  assert.equal(normalizzaNomeImpianto("Tappeto Snow Tubing"), "snowtubing");
  assert.notEqual(normalizzaNomeImpianto("Scuola Brecciara"), normalizzaNomeImpianto("Seggiovia Scuola"));
  assert.notEqual(normalizzaNomeImpianto("Baby Campo Felice"), normalizzaNomeImpianto("Seggiovia Campo Felice"));
});

test("matcher: ogni impianto ufficiale atteso corrisponde alla linea OSM corretta", () => {
  const attesi = {
    Brecciara: "A",
    "Monte Rotondo": "B",
    "Campo Felice": "C",
    Cisterna: "D",
    Nibbio: "E",
    Scuola: "F",
    Cerchiare: "G",
    "Skilift Pista Dick": "H",
    "Colle Sinistro": "I",
    "Colle Destro": "L",
    "Snow Park": "O",
    "Snow Tubing": "P",
  };
  const lineeOsm = osm.map((e) => ({ id: e.id, nome: e.tags.name || null, aerialway: e.tags.aerialway, lunghezzaM: 0 }));
  const abb = abbinaTutti(lineeOsm, ufficiali);
  for (const [nome, sigla] of Object.entries(attesi)) {
    const l = lineeOsm.find((x) => x.nome === nome);
    assert.ok(l, `Linea OSM mancante: ${nome}`);
    assert.equal(abb.get(l.id)?.sigla, sigla, `${nome} dovrebbe essere ${sigla}`);
  }
  // Linee OSM senza corrispondente ufficiale: nessun abbinamento
  for (const nome of ["Scuola Brecciara", "Baby Campo Felice"]) {
    const l = lineeOsm.find((x) => x.nome === nome);
    assert.equal(abb.get(l.id), null, `${nome} non deve essere abbinato`);
  }
  // Nessun impianto ufficiale usato due volte
  const sigle = [...abb.values()].filter(Boolean).map((u) => u.sigla);
  assert.equal(new Set(sigle).size, sigle.length);
});

test("matcher: tipo incompatibile non abbina (tappeto vs seggiovia con nome simile)", () => {
  assert.equal(abbinaImpianto({ nome: "Scuola", aerialway: "magic_carpet", lunghezzaM: 50 }, ufficiali), null);
  assert.equal(abbinaImpianto({ nome: "Scuola", aerialway: "chair_lift", lunghezzaM: 470 }, ufficiali)?.sigla, "F");
});

test("impianti-linee.json: tutte le linee OSM presenti, dentro bboxArt, abbinamenti coerenti", () => {
  const area = leggi("web/public/dati/area.json");
  const [ax0, ay0, ax1, ay1] = area.bboxArt;
  assert.equal(linee.length, osm.length);
  const perOsm = new Map(linee.map((l) => [l.osm, l]));
  for (const e of osm) assert.ok(perOsm.has(`way/${e.id}`), `Manca way/${e.id}`);
  for (const l of linee) {
    assert.ok(l.punti.length >= 2, `Linea corta: ${l.id}`);
    for (const [x, y] of l.punti) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      assert.ok(x >= ax0 && x <= ax1 && y >= ay0 && y <= ay1, `Punto fuori bboxArt: ${l.id}`);
    }
    assert.ok(["seggiovia", "skilift", "tappeto", "manovia"].includes(l.tipo));
    if (l.sigla) {
      const u = ufficiali.find((o) => o.sigla === l.sigla);
      assert.ok(u, `Sigla sconosciuta ${l.sigla}`);
      assert.equal(l.nome, u.nome);
      assert.equal(l.tipo, u.tipo);
    }
  }
  const sigle = linee.filter((l) => l.sigla).map((l) => l.sigla).sort();
  assert.deepEqual(sigle, ["A", "B", "C", "D", "E", "F", "G", "H", "I", "L", "O", "P", "Q"]);
  // Q: tappeto senza nome OSM, abbinato solo per tipo+lunghezza dichiarata (120 m)
  const q = linee.find((l) => l.sigla === "Q");
  assert.equal(q.nomeOsm, null);
  assert.ok(Math.abs(q.lunghezzaOsmM - 120) / 120 <= 0.03);
  // Orientamento valle -> monte
  for (const l of linee) assert.ok(l.quotaMonteM >= l.quotaValleM, `Orientamento errato: ${l.id}`);
});

test("impianti-linee.json: estremi allineati al cavo disegnato (stazioni webcam, scarto solo per quota cavo)", () => {
  const { webcam } = leggi("web/public/dati/webcam.json");
  const wc = webcam.find((c) => c.id === "wc-piazzale-brecciara");
  const b = linee.find((l) => l.sigla === "A");
  const estremi = [b.punti[0], b.punti.at(-1)];
  const d = Math.min(...estremi.map((p) => Math.hypot(p[0] - wc.artX, p[1] - wc.artY)));
  assert.ok(d < 8, `Estremo Brecciara lontano dalla stazione: ${d}`);
  const stessoX = estremi.some((p) => Math.abs(p[0] - wc.artX) < 0.11);
  assert.ok(stessoX, "La X dell'estremo deve coincidere con quella della stazione");
});

test("statoApertura: solo gli impianti con aperto === true risultano attivi", () => {
  const live = {
    impianti: [
      { sigla: "A", nome: "Seggiovia Brecciara", tipo: "seggiovia", aperto: true },
      { sigla: "B", nome: "Seggiovia Monterotondo", tipo: "seggiovia", aperto: false },
      { sigla: "C", nome: "Seggiovia Campo Felice", tipo: "seggiovia", stato: "APERTO" },
      { sigla: "Q", nome: "Tappeto Scuola Campo Felice", tipo: "tappeto", aperto: true },
    ],
  };
  const st = statoApertura(linee, live);
  const sigla = (s) => st.get(linee.find((l) => l.sigla === s).id);
  assert.equal(sigla("A"), true);
  assert.equal(sigla("B"), false);
  assert.equal(sigla("C"), false, "senza booleano aperto=true resta fermo");
  assert.equal(sigla("Q"), true);
  assert.equal(sigla("D"), false, "impianto assente dal live resta fermo");
  for (const l of linee.filter((x) => !x.sigla)) assert.equal(st.get(l.id), false);
  const nessuno = statoApertura(linee, null);
  for (const v of nessuno.values()) assert.equal(v, false);
});

test("percorso: puntoLungo percorre la polilinea e rispetta gli estremi", () => {
  const p = preparaPercorso([[0, 0], [30, 40], [30, 140]]);
  assert.equal(p.lunghezza, 150);
  const a = puntoLungo(p, 0);
  assert.deepEqual([a.x, a.y], [0, 0]);
  const m = puntoLungo(p, 25);
  assert.ok(Math.abs(m.x - 15) < 1e-9 && Math.abs(m.y - 20) < 1e-9);
  const f = puntoLungo(p, 1000);
  assert.deepEqual([f.x, f.y], [30, 140]);
});

test("overlay impianti: canvas senza pointer-events e sotto i pin", () => {
  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  const css = readFileSync(path.join(ROOT, "web/public/stile.css"), "utf8");
  assert.match(html, /<canvas id="impianti-anim" aria-hidden="true"><\/canvas>/);
  assert.ok(html.indexOf('id="impianti-anim"') < html.indexOf('id="pins"'));
  const blocco = css.slice(css.indexOf("#impianti-anim"));
  assert.match(blocco.slice(0, 200), /pointer-events:\s*none/);
  const js = readFileSync(path.join(ROOT, "web/src/impianti-animazione.mjs"), "utf8");
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /document\.hidden/);
});

test("impianti-linee.json: piloni reali OSM, puntiTerra e stazioni valle/monte presenti e coerenti", () => {
  let totPiloni = 0;
  for (const l of linee) {
    assert.equal(l.puntiTerra.length, l.punti.length, `puntiTerra deve combaciare con punti: ${l.id}`);
    assert.ok(Array.isArray(l.piloni), `piloni array mancante: ${l.id}`);
    assert.ok(l.stazioni?.valle && l.stazioni?.monte, `stazioni valle/monte mancanti: ${l.id}`);
    totPiloni += l.piloni.length;
    for (const py of l.piloni) {
      assert.ok(Number.isFinite(py.xTerra) && Number.isFinite(py.yTerra));
      assert.ok(Number.isFinite(py.xCavo) && Number.isFinite(py.yCavo));
      assert.ok(py.yCavo < py.yTerra, `pilone deve salire sopra il terreno: ${l.id}`);
      const norm = Math.hypot(py.perpX, py.perpY);
      assert.ok(Math.abs(norm - 1) < 0.01, `perp unitario non valido: ${norm}`);
    }
  }
  assert.ok(totPiloni >= 80, `Attesi >= 80 piloni reali OSM, trovati ${totPiloni}`);
});

test("parametriRendering: dimensioni zoom-aware positive e crescenti con lo zoom", () => {
  const pLow = parametriRendering(0.35, "seggiovia");
  const pHigh = parametriRendering(1.6, "seggiovia");
  assert.ok(pLow.semiScartamento > 0 && pHigh.semiScartamento > pLow.semiScartamento);
  assert.ok(pLow.dimVeicolo > 0 && pHigh.dimVeicolo > pLow.dimVeicolo);
  assert.ok(pHigh.semiTraversa > pHigh.semiScartamento);
  assert.ok(pHigh.mostraDettagliPiloni && pHigh.mostraStazioni);
  const pTap = parametriRendering(1.0, "tappeto");
  assert.ok(pTap.semiScartamento > 0 && pTap.spessoreFune > 0);
});
