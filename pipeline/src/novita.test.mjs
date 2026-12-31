import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preparaValangheUi, svgIconaEaws, URL_METEOMONT } from "../../web/src/valanghe.mjs";
import { riepilogoQuota, direzioneVento } from "../../web/src/quota.mjs";
import { creaGpx, nomeFileGpx, svgProfilo, formatTempo, metricheTraccia, distanzaM } from "../../web/src/sentieri-profilo.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("Valanghe UI: mostra grado EAWS e icona se disponibile, solo link ufficiale se assente", () => {
  const ok = preparaValangheUi({ disponibile: true, grado: 2, gradoMax: 3, settore: "Settore Test", dataRif: "2026-12-31" }, "it");
  assert.equal(ok.disponibile, true);
  assert.equal(ok.scala, "2–3/5");
  assert.equal(ok.nome, "Marcato");
  assert.equal(ok.dataTxt, "31/12/2026");
  assert.match(ok.iconaSvg, /<svg/);
  assert.match(svgIconaEaws(5), /#e11d48/);

  const fb = preparaValangheUi(null, "it");
  assert.equal(fb.disponibile, false);
  assert.equal(fb.titolo, "Bollettino valanghe");
  assert.equal(fb.url, URL_METEOMONT);
});

test("Quota 48h: calcola zero termico, raffiche max e neve cumulata", () => {
  const times = Array.from({ length: 48 }, (_, i) => {
    const d = new Date(Date.parse("2026-12-31T12:00:00Z") + i * 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const hourly = {
    time: times,
    freezing_level_height: times.map((_, i) => 1700 + i * 10),
    wind_speed_10m: times.map(() => 25),
    wind_gusts_10m: times.map((_, i) => (i === 10 ? 62 : 40)),
    wind_direction_10m: times.map(() => 225),
    snowfall: times.map((_, i) => (i < 24 ? 0.5 : 0)),
  };
  const r = riepilogoQuota(hourly, Date.parse(times[0]));
  assert.ok(r);
  assert.equal(r.zeroTermicoAttualeM, 1700);
  assert.equal(r.rafficheMax24Kmh, 62);
  assert.equal(r.neve24hCm, 12);
  assert.equal(r.fasce.length, 8);
  assert.equal(direzioneVento(225, "it"), "SO");
  assert.equal(direzioneVento(225, "en"), "SW");
});

test("Sentieri: profilo altimetrico SVG e GPX 1.1 con attribuzione OpenStreetMap ODbL", () => {
  const dati = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/sentieri.json"), "utf8"));
  assert.ok(dati.sentieri.length > 0);
  const st = dati.sentieri[0];
  assert.ok(Array.isArray(st.profilo) && st.profilo.length >= 2);
  assert.ok(Array.isArray(st.trattiGeo) && st.trattiGeo.length >= 1);
  const svg = svgProfilo(st.profilo, { lang: "it", quotaMin: st.quotaMinM, quotaMax: st.quotaMaxM });
  assert.match(svg, /<svg class="profilo-svg"/);
  const gpx = creaGpx({ nome: "CAI " + st.ref + " — " + st.titolo, tratti: st.trattiGeo });
  assert.match(gpx, /<gpx version="1.1"/);
  assert.match(gpx, /OpenStreetMap contributors/);
  assert.match(gpx, new RegExp("opendatacommons\\.org/licenses/odbl"));
  assert.match(nomeFileGpx(st.ref, st.titolo), new RegExp("\\.gpx$"));
  assert.equal(formatTempo(125, "it"), "2 h 5 min");
});

test("Coerenza sentieri: intestazione, profilo SVG e GPX coincidono su tutti i sentieri senza salti", () => {
  const dati = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/sentieri.json"), "utf8"));
  assert.ok(dati.sentieri.length > 0);
  for (const st of dati.sentieri) {
    assert.ok(Array.isArray(st.trattiGeo) && st.trattiGeo.length >= 1, `${st.id}: manca trattiGeo`);
    assert.ok(Array.isArray(st.profilo) && st.profilo.length >= 2, `${st.id}: manca profilo`);
    const m = metricheTraccia(st.trattiGeo);
    assert.equal(st.lunghezzaKm, m.lunghezzaKm, `${st.id}: lunghezzaKm incoerente`);
    assert.equal(st.quotaMinM, m.quotaMinM, `${st.id}: quotaMinM incoerente`);
    assert.equal(st.quotaMaxM, m.quotaMaxM, `${st.id}: quotaMaxM incoerente`);
    assert.equal(st.dislivelloM, st.quotaMaxM - st.quotaMinM, `${st.id}: dislivelloM != max-min`);
    assert.equal(st.dislivelloPosM, m.dislivelloPosM, `${st.id}: dislivelloPosM incoerente`);
    assert.equal(st.dislivelloNegM, m.dislivelloNegM, `${st.id}: dislivelloNegM incoerente`);
    const dEnd = st.profilo[st.profilo.length - 1][0];
    assert.ok(Math.abs(dEnd - st.lunghezzaKm) <= 0.05, `${st.id}: fine profilo ${dEnd} != ${st.lunghezzaKm}`);
    for (const tr of st.trattiGeo) {
      assert.ok(tr.length >= 2, `${st.id}: troncone troppo corto`);
      for (let i = 1; i < tr.length; i++) {
        assert.ok(distanzaM(tr[i - 1], tr[i]) < 500, `${st.id}: salto interno > 500 m nel troncone`);
      }
    }
    const gpx = creaGpx({ nome: "CAI " + st.ref + " — " + st.titolo, tratti: st.trattiGeo });
    const nTrkseg = (gpx.match(/<trkseg>/g) || []).length;
    assert.equal(nTrkseg, st.trattiGeo.length, `${st.id}: numero trkseg GPX != trattiGeo`);
    const svg = svgProfilo(st.profilo, { lang: "it", quotaMin: st.quotaMinM, quotaMax: st.quotaMaxM });
    const nLinee = (svg.match(/<path class="linea"/g) || []).length;
    assert.equal(nLinee, st.trattiGeo.length, `${st.id}: linee SVG != tronconi`);
  }
});
