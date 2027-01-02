import test from "node:test";
import assert from "node:assert/strict";
import { faseLunare, valutaCieloNotturno } from "../../web/src/luna.mjs";
import { preparaAllerteUi, preparaTerremotiUi, preparaIncendiUi, preparaCarburantiUi } from "../../web/src/open-live.mjs";

test("faseLunare e valutaCieloNotturno calcolano fase, illuminazione e visibilità IT/EN", () => {
  // Epoca Luna Nuova: 2000-01-06T18:14:00Z -> illuminazione ~0%
  const nuova = faseLunare(Date.UTC(2000, 0, 6, 18, 14, 0));
  assert.equal(nuova.chiave, "nuova");
  assert.equal(nuova.illuminazione, 0);

  // Mezzo ciclo (~14.765 giorni dopo) -> Luna Piena ~100%
  const piena = faseLunare(Date.UTC(2000, 0, 6, 18, 14, 0) + 14.765 * 86_400_000);
  assert.equal(piena.chiave, "piena");
  assert.ok(piena.illuminazione >= 98);

  const ottimoIt = valutaCieloNotturno(Date.UTC(2000, 0, 6, 18, 14, 0), 10, "it");
  assert.equal(ottimoIt.qualita, "ottimo");
  assert.match(ottimoIt.rigaBreve, /stelle/i);

  const nuvEn = valutaCieloNotturno(Date.UTC(2000, 0, 6, 18, 14, 0), 85, "en");
  assert.equal(nuvEn.qualita, "nuvoloso");
  assert.match(nuvEn.rigaBreve, /Cloudy/);
});

test("preparaAllerteUi, preparaTerremotiUi, preparaIncendiUi e preparaCarburantiUi gestiscono IT e EN", () => {
  const allIt = preparaAllerteUi({
    disponibile: true, livelloMax: "arancione",
    attive: [{ livello: "arancione", fenomeno: "Vento", fenomenoEn: "Wind", inizio: "02/01 00:00", fine: "02/01 23:59" }],
  }, "it");
  assert.equal(allIt.attive.length, 1);
  assert.equal(allIt.attive[0].etichettaLivello, "Arancione");

  const allEn = preparaAllerteUi({ disponibile: true, attive: [] }, "en");
  assert.equal(allEn.testoVuoto, "No active weather alerts");

  const sismaEn = preparaTerremotiUi({
    disponibile: true, raggioKm: 30, giorni: 7, minMagnitudo: 2.0,
    eventi: [{ tipoMag: "ML", magnitudo: 2.3, profonditaKm: 8.5, luogo: "L'Aquila", dataOra: "01/01/2027 10:00" }],
  }, "en");
  assert.equal(sismaEn.eventi.length, 1);
  assert.match(sismaEn.eventi[0].riga, /ML 2\.3/);

  const fwiBasso = preparaIncendiUi({ disponibile: true, valore: 0.4, classe: "molto-basso", etichettaIt: "Molto basso", etichettaEn: "Very Low", elevato: false }, "it");
  assert.equal(fwiBasso.elevato, false);
  const fwiAlto = preparaIncendiUi({ disponibile: true, valore: 28.5, classe: "alto", etichettaIt: "Alto", etichettaEn: "High", elevato: true }, "en");
  assert.equal(fwiAlto.elevato, true);
  assert.equal(fwiAlto.etichetta, "High");

  const carb = preparaCarburantiUi({
    disponibile: true,
    impianti: [{ nome: "Stazione A", bandiera: "IP", distanzaKm: 1.2, benzina: { prezzo: 1.889, self: true }, gasolio: { prezzo: 1.799, self: true }, aggiornato: "2027-01-02" }],
  }, "it");
  assert.equal(carb.disponibile, true);
  assert.match(carb.impianti[0].prezziTxt, /1,889 €/);
});
