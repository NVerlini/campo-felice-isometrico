import test from "node:test";
import assert from "node:assert/strict";
import { estraiBollettinoValanghe, fallbackValanghe, rispostaValanghe, resetCacheValanghe, SETTORE_PREDEFINITO, URL_BOLLETTINO_UFFICIALE } from "../src/valanghe.mjs";

const campioneOk = {
  giorno0: {
    previsioneValanga: [
      {
        dataRif: "2026-12-31T00:00:00",
        estivo: false,
        regione: "ABRUZZO",
        colorePericolo1: "02",
        colorePericolo2: "03",
        codSett: "11",
        codSottoSett: "5",
        descSottoSett: "Velino - Sirente",
        hNeve: "35",
        hNeveFresca: "5",
        quotaNeve: "1800",
        quotaN: "1900",
        quotaS: "2100",
      },
    ],
  },
};

test("estraiBollettinoValanghe estrae grado EAWS, colore e data dal payload Meteomont", () => {
  const r = estraiBollettinoValanghe(campioneOk, SETTORE_PREDEFINITO, Date.parse("2026-12-31T15:00:00Z"));
  assert.equal(r.disponibile, true);
  assert.equal(r.grado, 2);
  assert.equal(r.gradoMax, 3);
  assert.equal(r.etichettaIt, "Marcato");
  assert.equal(r.etichettaEn, "Considerable");
  assert.equal(r.colore, "#ff9900");
  assert.equal(r.dataRif, "2026-12-31");
  assert.equal(r.settore, "Velino - Sirente");
  assert.equal(r.urlBollettino, URL_BOLLETTINO_UFFICIALE);
});

test("estraiBollettinoValanghe gestisce stagione estiva e payload vuoto senza inventare gradi", () => {
  const est = estraiBollettinoValanghe({
    giorno0: { previsioneValanga: [{ codSett: "11", codSottoSett: "5", estivo: true, descSottoSett: "Velino - Sirente" }] },
  });
  assert.equal(est.disponibile, false);
  assert.equal(est.estivo, true);
  assert.equal(est.grado, null);

  const vuoto = estraiBollettinoValanghe({});
  assert.equal(vuoto.disponibile, false);
  assert.equal(vuoto.grado, null);
  assert.equal(vuoto.urlBollettino, URL_BOLLETTINO_UFFICIALE);
});

test("rispostaValanghe usa cache e fa fallback pulito su errore upstream", async () => {
  resetCacheValanghe();
  let chiamate = 0;
  const fetchOk = async () => {
    chiamate++;
    return new Response(JSON.stringify(campioneOk), { status: 200, headers: { "content-type": "application/json" } });
  };
  const r1 = await rispostaValanghe({ fetchFn: fetchOk, oraMs: Date.parse("2026-12-31T15:00:00Z") });
  const j1 = await r1.json();
  assert.equal(j1.disponibile, true);
  assert.equal(j1.gradoMax, 3);
  assert.equal(chiamate, 1);

  const r2 = await rispostaValanghe({ fetchFn: fetchOk, oraMs: Date.parse("2026-12-31T15:10:00Z") });
  assert.equal((await r2.json()).gradoMax, 3);
  assert.equal(chiamate, 1);

  resetCacheValanghe();
  const fetchErr = async () => { throw new Error("network down"); };
  const r3 = await rispostaValanghe({ fetchFn: fetchErr, oraMs: Date.parse("2026-12-31T15:20:00Z") });
  const j3 = await r3.json();
  assert.equal(r3.status, 200);
  assert.equal(j3.disponibile, false);
  assert.equal(j3.grado, null);
  assert.equal(j3.urlBollettino, fallbackValanghe().urlBollettino);
});
