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
import { statoApertura, parseOrarioImpianti, inOrarioApertura, impiantoInMovimento, statoImpiantiOra, preparaPercorso, puntoLungo, parametriRendering } from "../../web/src/impianti-animazione.mjs";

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

test("statoApertura: solo gli impianti con aperto === true e dentro l'orario risultano attivi", () => {
  const live = {
    orarioImpianti: "08:30 – 16:00",
    impianti: [
      { sigla: "A", nome: "Seggiovia Brecciara", tipo: "seggiovia", aperto: true },
      { sigla: "B", nome: "Seggiovia Monterotondo", tipo: "seggiovia", aperto: false },
      { sigla: "C", nome: "Seggiovia Campo Felice", tipo: "seggiovia", stato: "APERTO" },
      { sigla: "Q", nome: "Tappeto Scuola Campo Felice", tipo: "tappeto", aperto: true },
    ],
  };
  const ore10Roma = Date.parse("2027-01-01T09:00:00Z");
  const st = statoApertura(linee, live, ore10Roma);
  const sigla = (s) => st.get(linee.find((l) => l.sigla === s).id);
  assert.equal(sigla("A"), true);
  assert.equal(sigla("B"), false);
  assert.equal(sigla("C"), false, "senza booleano aperto=true resta fermo");
  assert.equal(sigla("Q"), true);
  assert.equal(sigla("D"), false, "impianto assente dal live resta fermo");
  for (const l of linee.filter((x) => !x.sigla)) assert.equal(st.get(l.id), false);
  const nessuno = statoApertura(linee, null, ore10Roma);
  for (const v of nessuno.values()) assert.equal(v, false);
  const fuoriOrario = statoApertura(linee, live, Date.parse("2027-01-01T16:48:00Z"));
  for (const v of fuoriOrario.values()) assert.equal(v, false, "fuori orario tutti fermi");
  const senzaOrario = statoApertura(linee, { impianti: live.impianti }, ore10Roma);
  for (const v of senzaOrario.values()) assert.equal(v, false, "senza orario tutti fermi");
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

test("parseOrarioImpianti: formati validi e non validi", () => {
  assert.deepEqual(parseOrarioImpianti("08:30 – 16:00"), { aperturaMin: 510, chiusuraMin: 960, aperturaStr: "08:30", chiusuraStr: "16:00" });
  assert.deepEqual(parseOrarioImpianti("8.30 - 16.30"), { aperturaMin: 510, chiusuraMin: 990, aperturaStr: "08:30", chiusuraStr: "16:30" });
  assert.deepEqual(parseOrarioImpianti("08:00 alle 17:00"), { aperturaMin: 480, chiusuraMin: 1020, aperturaStr: "08:00", chiusuraStr: "17:00" });
  assert.equal(parseOrarioImpianti(null), null);
  assert.equal(parseOrarioImpianti(""), null);
  assert.equal(parseOrarioImpianti("16:00 – 08:30"), null);
  assert.equal(parseOrarioImpianti("25:00 – 26:00"), null);
});

test("impiantoInMovimento: aperto dentro/fuori orario, chiuso, dati mancanti, cavallo orario, CET e CEST", () => {
  const orario = "08:30 – 16:00";
  const aperto = { sigla: "A", aperto: true };
  const chiuso = { sigla: "B", aperto: false };

  // Inverno CET (UTC+1): 1 gennaio 2027
  const cet0829 = Date.parse("2027-01-01T07:29:00Z"); // 08:29 Roma
  const cet0830 = Date.parse("2027-01-01T07:30:00Z"); // 08:30 Roma
  const cet1000 = Date.parse("2027-01-01T09:00:00Z"); // 10:00 Roma
  const cet1559 = Date.parse("2027-01-01T14:59:00Z"); // 15:59 Roma
  const cet1600 = Date.parse("2027-01-01T15:00:00Z"); // 16:00 Roma
  const cet1748 = Date.parse("2027-01-01T16:48:00Z"); // 17:48 Roma
  const cet2200 = Date.parse("2027-01-01T21:00:00Z"); // 22:00 Roma

  assert.equal(impiantoInMovimento(aperto, orario, cet0829), false, "08:29 prima dell'apertura");
  assert.equal(impiantoInMovimento(aperto, orario, cet0830), true, "08:30 apertura esatta");
  assert.equal(impiantoInMovimento(aperto, orario, cet1000), true, "10:00 dentro orario");
  assert.equal(impiantoInMovimento(aperto, orario, cet1559), true, "15:59 ultimo minuto aperto");
  assert.equal(impiantoInMovimento(aperto, orario, cet1600), false, "16:00 chiusura esatta");
  assert.equal(impiantoInMovimento(aperto, orario, cet1748), false, "17:48 sera");
  assert.equal(impiantoInMovimento(aperto, orario, cet2200), false, "22:00 notte");

  // Chiuso anche dentro l'orario
  assert.equal(impiantoInMovimento(chiuso, orario, cet1000), false);
  // Dati mancanti (opzione prudente: fermo)
  assert.equal(impiantoInMovimento(aperto, null, cet1000), false);
  assert.equal(impiantoInMovimento(aperto, "", cet1000), false);
  assert.equal(impiantoInMovimento(null, orario, cet1000), false);

  // Orario del singolo impianto prevale su quello generale
  assert.equal(impiantoInMovimento({ sigla: "FU", aperto: true, orario: "08:00 – 17:00" }, orario, cet1600), true);
  assert.equal(impiantoInMovimento({ sigla: "FU", aperto: true, orario: "08:00 – 17:00" }, orario, cet1748), false);

  // Estate CEST (UTC+2, ora legale): 1 luglio 2027
  const cest0829 = Date.parse("2027-07-01T06:29:00Z"); // 08:29 Roma
  const cest0830 = Date.parse("2027-07-01T06:30:00Z"); // 08:30 Roma
  const cest1559 = Date.parse("2027-07-01T13:59:00Z"); // 15:59 Roma
  const cest1600 = Date.parse("2027-07-01T14:00:00Z"); // 16:00 Roma
  assert.equal(inOrarioApertura(orario, cest0829), false, "CEST 08:29");
  assert.equal(inOrarioApertura(orario, cest0830), true, "CEST 08:30");
  assert.equal(inOrarioApertura(orario, cest1559), true, "CEST 15:59");
  assert.equal(inOrarioApertura(orario, cest1600), false, "CEST 16:00");
});

test("statoImpiantiOra: etichette IT/EN coerenti dentro e fuori orario", () => {
  const live = { stazioneAperta: true, orarioImpianti: "08:30 – 16:00" };
  const cet1000 = Date.parse("2027-01-01T09:00:00Z");
  const cet1748 = Date.parse("2027-01-01T16:48:00Z");

  const okIt = statoImpiantiOra(live, cet1000, "it");
  assert.equal(okIt.attiviOra, true);
  assert.equal(okIt.fuoriOrario, false);
  assert.equal(okIt.etichettaStato, "Stazione aperta");

  const fuoriIt = statoImpiantiOra(live, cet1748, "it");
  assert.equal(fuoriIt.attiviOra, false);
  assert.equal(fuoriIt.fuoriOrario, true);
  assert.equal(fuoriIt.etichettaStato, "Chiuso ora · apre alle 08:30");
  assert.equal(fuoriIt.pillTesto, "Chiuso ora");

  const fuoriEn = statoImpiantiOra(live, cet1748, "en");
  assert.equal(fuoriEn.attiviOra, false);
  assert.equal(fuoriEn.fuoriOrario, true);
  assert.equal(fuoriEn.etichettaStato, "Closed now · opens 08:30");
  assert.equal(fuoriEn.pillTesto, "Closed now");

  const senzaOrario = statoImpiantiOra({ stazioneAperta: true, orarioImpianti: null }, cet1000, "it");
  assert.equal(senzaOrario.attiviOra, false);

  const chiusa = statoImpiantiOra({ stazioneAperta: false, orarioImpianti: "08:30 – 16:00" }, cet1000, "it");
  assert.equal(chiusa.attiviOra, false);
  assert.equal(chiusa.etichettaStato, "Stazione chiusa");
});

test("chiusuraLive alle 10:30 Roma del 2/1/2027: tutti gli impianti fermi e pillola chiusa", () => {
  const ora1030 = Date.parse("2027-01-02T09:30:00Z"); // 10:30 Europe/Rome
  const liveChiuso = {
    stazioneAperta: false,
    chiusuraLive: true,
    motivoChiusura: "IMPIANTI CHIUSI CAUSA METEO AVVERSO.",
    orarioImpianti: "08:30 – 16:00",
    impiantiAperti: 0,
    impiantiTotali: 14,
    impianti: [
      { sigla: "A", nome: "Seggiovia Campo Felice", tipo: "seggiovia", aperto: true }, // anche se per assurdo aperto:true, chiusuraLive ferma tutto
      { sigla: "B", nome: "Seggiovia Cisterna", tipo: "seggiovia", aperto: false },
    ],
  };
  assert.equal(impiantoInMovimento(liveChiuso.impianti[0], liveChiuso.orarioImpianti, ora1030, liveChiuso), false);
  assert.equal(impiantoInMovimento({ ...liveChiuso.impianti[0], chiusuraLive: true }, liveChiuso.orarioImpianti, ora1030), false);

  const linee = [
    { id: "cf", sigla: "A", nome: "Seggiovia Campo Felice", tipo: "seggiovia" },
    { id: "ci", sigla: "B", nome: "Seggiovia Cisterna", tipo: "seggiovia" },
  ];
  const mappa = statoApertura(linee, liveChiuso, ora1030);
  assert.equal(mappa.get("cf"), false);
  assert.equal(mappa.get("ci"), false);

  const stIt = statoImpiantiOra(liveChiuso, ora1030, "it");
  assert.equal(stIt.attiviOra, false);
  assert.equal(stIt.chiusuraLive, true);
  assert.equal(stIt.pillTesto, "Impianti chiusi");
  assert.equal(stIt.motivoChiusura, "IMPIANTI CHIUSI CAUSA METEO AVVERSO.");

  const stEn = statoImpiantiOra(liveChiuso, ora1030, "en");
  assert.equal(stEn.attiviOra, false);
  assert.equal(stEn.chiusuraLive, true);
  assert.equal(stEn.pillTesto, "Lifts closed");
});
