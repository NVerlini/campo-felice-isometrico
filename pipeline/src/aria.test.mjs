import test from "node:test";
import assert from "node:assert/strict";
import {
  FONTE_ARIA,
  classificaEaqi,
  urlAria,
  leggiAria,
  scalaUv,
  testoUv,
  riepilogoPollini,
  riepilogoAria,
} from "../../web/src/aria.mjs";

test("classificaEaqi copre tutte le fasce EEA in IT e EN", () => {
  assert.deepEqual(classificaEaqi(15, "it"), { classe: "ottima", etichetta: "Ottima" });
  assert.deepEqual(classificaEaqi(15, "en"), { classe: "ottima", etichetta: "Good" });
  assert.deepEqual(classificaEaqi(32, "it"), { classe: "buona", etichetta: "Buona" });
  assert.deepEqual(classificaEaqi(55, "en"), { classe: "discreta", etichetta: "Moderate" });
  assert.deepEqual(classificaEaqi(75, "it"), { classe: "scarsa", etichetta: "Scarsa" });
  assert.deepEqual(classificaEaqi(92, "it"), { classe: "molto-scarsa", etichetta: "Molto scarsa" });
  assert.deepEqual(classificaEaqi(120, "en"), { classe: "pessima", etichetta: "Extremely poor" });
  assert.equal(classificaEaqi(-1), null);
  assert.equal(classificaEaqi(null), null);
});

test("urlAria include EAQI, inquinanti, UV attuale/max e pollini", () => {
  const u = urlAria(42.2129, 13.4582);
  assert.match(u, /air-quality-api\.open-meteo\.com/);
  assert.match(u, /european_aqi/);
  assert.match(u, /pm2_5/);
  assert.match(u, /uv_index/);
  assert.match(u, /uv_index_max/);
  assert.match(u, /grass_pollen/);
});

test("leggiAria e riepilogoAria formattano EAQI, inquinanti, UV e pollini (IT/EN)", () => {
  const raw = {
    current: {
      european_aqi: 24,
      pm2_5: 5.4,
      pm10: 9.2,
      nitrogen_dioxide: 6.1,
      ozone: 68.7,
      uv_index: 2.1,
      alder_pollen: 0,
      birch_pollen: 0,
      grass_pollen: 0,
      mugwort_pollen: 0,
      olive_pollen: 0,
      ragweed_pollen: 0,
    },
    daily: { uv_index_max: [3.4] },
  };
  const voce = leggiAria(raw, "Località");
  assert.ok(voce);
  assert.equal(voce.eaqi, 24);
  assert.equal(voce.uvMax, 3.4);

  const it = riepilogoAria(voce, "it");
  assert.equal(it.titolo, "Aria");
  assert.equal(it.classe, "buona");
  assert.equal(it.eaqi, 24);
  assert.equal(it.fonte, FONTE_ARIA);
  assert.equal(it.valori.length, 4);
  assert.equal(it.uv.testo, "2,1 · Basso (max 3,4)");
  assert.equal(it.pollini.testo, "bassi / fuori stagione");

  const en = riepilogoAria(voce, "en");
  assert.equal(en.titolo, "Air");
  assert.equal(en.etichetta, "Fair");
  assert.equal(en.uv.testo, "2.1 · Low (max 3.4)");
  assert.equal(en.pollini.testo, "low / off-season");

  assert.equal(leggiAria({ current: {} }), null);
});

test("scalaUv, testoUv e riepilogoPollini gestiscono pollini attivi", () => {
  assert.equal(scalaUv(6.2, "it").classe, "alto");
  assert.equal(testoUv(null, 4.5, "en").testo, "4.5 · Moderate");
  const pol = riepilogoPollini({ grass_pollen: 65, birch_pollen: 12, olive_pollen: 0 }, "it");
  assert.equal(pol.attivi.length, 2);
  assert.match(pol.testo, /Graminacee 65 \(alto\)/);
  assert.match(pol.testo, /Betulla 12 \(moderato\)/);
});
