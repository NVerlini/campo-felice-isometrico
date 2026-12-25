/**
 * Test unitari per alba/tramonto NOAA, fasi luce e orologio Europe/Rome su Campo Felice.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { albaTramonto, orariSole, faseLuce, oraEsattaRoma, giornoRoma } from "../../web/src/sole.mjs";

test("sole: calcolo alba e tramonto invernali su Campo Felice (25 dicembre 2026)", () => {
  const mezzogiorno = Date.parse("2026-12-25T11:00:00Z"); // 12:00 Europe/Rome
  const r = albaTramonto(mezzogiorno);
  assert.equal(r.giorno, "2026-12-25");
  // Alba intorno alle 07:30-07:38, tramonto intorno alle 16:35-16:45
  assert.ok(r.alba > 440 && r.alba < 465, `alba inattesa: ${r.alba}`);
  assert.ok(r.tramonto > 990 && r.tramonto < 1015, `tramonto inatteso: ${r.tramonto}`);

  const fGiorno = faseLuce(mezzogiorno);
  assert.equal(fGiorno.fase, "giorno");

  const notte = Date.parse("2026-12-25T21:00:00Z"); // 22:00 Europe/Rome
  assert.equal(faseLuce(notte).fase, "notte");
});

test("sole: orariSole privilegia Open-Meteo solo se dello stesso giorno e oraEsattaRoma formatta HH:MM:SS", () => {
  const ms = Date.parse("2026-12-25T10:15:30Z"); // 11:15:30 CET
  assert.equal(giornoRoma(ms), "2026-12-25");
  assert.equal(oraEsattaRoma(ms), "11:15:30");

  const conLive = orariSole(ms, { alba: "2026-12-25T07:33", tramonto: "2026-12-25T16:39" });
  assert.equal(conLive.fonte, "open-meteo");
  assert.equal(conLive.alba, "07:33");
  assert.equal(conLive.tramonto, "16:39");

  const liveVecchio = orariSole(ms, { alba: "2026-12-24T07:33", tramonto: "2026-12-24T16:39" });
  assert.equal(liveVecchio.fonte, "calcolo");
});
