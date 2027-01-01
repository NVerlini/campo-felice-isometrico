/**
 * Ridisegno di bollettino valanghe e zero termico quando arrivano i dati live, traduzioni inglesi di bus e timbri estivi.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const client = readFileSync(path.join(ROOT, "web/src/client.mjs"), "utf8");

function corpoFunzione(nome) {
  const inizio = client.indexOf(nome);
  assert.ok(inizio >= 0, "Funzione non trovata: " + nome);
  const apre = client.indexOf("{", inizio);
  let livello = 0;
  for (let i = apre; i < client.length; i++) {
    if (client[i] === "{") livello++;
    else if (client[i] === "}") {
      livello--;
      if (livello === 0) return client.slice(apre, i + 1);
    }
  }
  throw new Error("Corpo non chiuso: " + nome);
}

test("Dati live: valanghe e zero termico vengono ridisegnati appena arrivano i dati", () => {
  const corpo = corpoFunzione("async function caricaDatiLive()");
  assert.match(corpo, /valangheLive = valanghe/);
  assert.match(corpo, /quotaLive = riepilogoQuota/);
  const dopoDati = corpo.slice(corpo.indexOf("await Promise.all"));
  assert.match(dopoDati, /disegnaValanghe\(\)/, "caricaDatiLive deve ridisegnare il bollettino valanghe");
  assert.match(dopoDati, /disegnaQuota\(\)/, "caricaDatiLive deve ridisegnare zero termico e vento in quota");
});

function dizionario(lingua) {
  const inizio = client.indexOf("\n  " + lingua + ": {");
  assert.ok(inizio >= 0);
  const fine = client.indexOf("\n  };", inizio);
  return client.slice(inizio, fine);
}

test("Inglese: la sezione bus di Campo Felice ha tutte le traduzioni", () => {
  const html = readFileSync(path.join(ROOT, "web/public/index.html"), "utf8");
  const chiavi = [...html.matchAll(/data-i18n="(bus\w+)"/g)].map((m) => m[1]);
  assert.ok(chiavi.length >= 6);
  const en = dizionario("en");
  for (const k of chiavi) assert.match(en, new RegExp("\\n\\s+" + k + ":"), "Traduzione EN mancante: " + k);
  assert.match(en, /busTitolo: "Public transport & buses"/);
});

test("Inglese: il pannello timbri estivi si aggiorna al cambio lingua anche se già aperto", () => {
  const corpo = corpoFunzione("function applicaLingua()");
  assert.match(corpo, /aggiornaPannelloTimbri\(\)/);
});
