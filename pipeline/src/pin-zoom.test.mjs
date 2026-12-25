import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zoomAdatto, livelloPin, luogoPrincipale, SOGLIE_PIN, LUOGHI_PRINCIPALI } from "../../web/src/contenuti.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const area = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/area.json"), "utf8"));
const { luoghi } = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/luoghi.json"), "utf8"));

// Viewport reali: iPhone 390x844, Android 412x915, PC 1440x900
const DISPOSITIVI = [
  { nome: "iPhone", w: 390, h: 844 },
  { nome: "Android", w: 412, h: 915 },
  { nome: "PC", w: 1440, h: 900 },
];

function fitDi({ w, h }) {
  return zoomAdatto(area.bboxArt, w, h, area.tile.nativo);
}

test("soglie pin ordinate e basate sullo zoom relativo alla panoramica", () => {
  assert.ok(SOGLIE_PIN.principali > 0.8, "I principali non devono comparire al primo zoom leggero");
  assert.ok(SOGLIE_PIN.principali < SOGLIE_PIN.dettaglio);
  assert.ok(SOGLIE_PIN.dettaglio <= SOGLIE_PIN.webcam);
});

for (const d of DISPOSITIVI) {
  test(`${d.nome}: panoramica e primo zoom leggero senza pin, poi principali, dettaglio e webcam in ordine`, () => {
    const fit = fitDi(d);
    const iniziale = fit + 0.15; // centraMappa()
    const passoPulsante = 0.55; // pulsanti +/-
    const panoramica = livelloPin(iniziale, fit);
    assert.equal(panoramica.principali, false, "Panoramica: nessun pin");
    assert.equal(panoramica.webcam, false);
    const leggero = livelloPin(iniziale + passoPulsante, fit);
    assert.equal(leggero.principali, false, "Primo zoom leggero: ancora nessun pin");
    assert.equal(leggero.dettaglio, false);
    assert.equal(leggero.webcam, false);
    const medio = livelloPin(iniziale + 2 * passoPulsante, fit);
    assert.equal(medio.principali, true, "Zoom intermedio: riferimenti principali");
    assert.equal(medio.dettaglio, false, "Zoom intermedio: niente luoghi secondari");
    assert.equal(medio.webcam, false, "Zoom intermedio: niente webcam");
    const massimo = livelloPin(area.tile.zoomMax + 0.15, fit);
    assert.equal(massimo.dettaglio, true, "Zoom massimo: luoghi di dettaglio");
    assert.equal(massimo.webcam, true, "Zoom massimo: webcam");
    // Le webcam arrivano dopo i luoghi di dettaglio
    assert.ok(SOGLIE_PIN.webcam - SOGLIE_PIN.dettaglio >= 0.3);
  });
}

test("riferimenti principali: base Campo Felice e cime maggiori, pochi e presenti nei dati", () => {
  assert.ok(LUOGHI_PRINCIPALI.length <= 4);
  assert.ok(LUOGHI_PRINCIPALI.includes("campo-felice"));
  for (const id of LUOGHI_PRINCIPALI) assert.ok(luoghi.some((l) => l.id === id), `Manca luogo principale ${id}`);
  assert.equal(luogoPrincipale({ id: "laghetto-di-campo-felice" }), false);
});

test("Sci Club Lupo rimosso per ora da dati, asset e viewer", () => {
  for (const f of ["config/luoghi.json", "web/public/dati/luoghi.json"]) {
    const txt = readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/sci-club-lupo/i.test(txt), `sci-club-lupo ancora in ${f}`);
  }
  assert.equal(luoghi.length, 19);
});

test("i pin non vengono scalati con lo zoom e restano compatti", () => {
  const client = readFileSync(path.join(ROOT, "web/src/client.mjs"), "utf8");
  const css = readFileSync(path.join(ROOT, "web/public/stile.css"), "utf8");
  // Nessuna trasformazione di scala applicata al livello dei pin
  assert.ok(!/pinsEl\.style\.transform/.test(client));
  assert.ok(!/#pins\s*\{[^}]*transform\s*:/.test(css));
  // I pin non selezionati restano sempre compatti (mai pillole con etichetta che cambiano misura)
  assert.ok(/classList\.toggle\("compatto", !attivo\)/.test(client));
  assert.match(css, /\.pin\.compatto[^{]*\{[^}]*width:\s*24px/);
  // Comparsa in dissolvenza morbida
  assert.match(css, /\.pin\.visibile\s*\{[^}]*opacity:\s*1/);
});
