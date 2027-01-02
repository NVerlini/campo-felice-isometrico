import test from "node:test";
import assert from "node:assert/strict";
import { creaServer } from "../src/index.mjs";
import { resetCacheAllerte, parsaFeedAllerte } from "../src/allerte.mjs";
import { resetCacheTerremoti } from "../src/terremoti.mjs";
import { resetCacheIncendi, classificaFwi } from "../src/incendi.mjs";
import { resetCacheCarburanti } from "../src/carburanti.mjs";

const XML_ALLERTE = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
  <entry>
    <title>Orange Wind Warning</title>
    <link href="https://meteoalarm.org?geocode=EMMA_ID:IT013" />
    <cap:areaDesc>Abruzzo</cap:areaDesc>
    <cap:status>Actual</cap:status>
    <cap:msgType>Alert</cap:msgType>
    <cap:severity>Severe</cap:severity>
    <cap:event>Orange Wind Warning</cap:event>
    <cap:onset>2099-01-02T00:00:00+00:00</cap:onset>
    <cap:expires>2099-01-02T23:59:00+00:00</cap:expires>
  </entry>
  <entry>
    <title>Altra regione</title>
    <link href="https://meteoalarm.org?geocode=EMMA_ID:IT999" />
    <cap:areaDesc>Sicilia</cap:areaDesc>
    <cap:status>Actual</cap:status>
    <cap:severity>Extreme</cap:severity>
    <cap:event>Red Rain Warning</cap:event>
    <cap:onset>2099-01-02T00:00:00+00:00</cap:onset>
    <cap:expires>2099-01-02T23:59:00+00:00</cap:expires>
  </entry>
</feed>`;

const GEOJSON_INGV = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { eventId: 48431172, time: "2027-01-01T10:35:00", mag: 2.4, magType: "ML", place: "5 km E Abruzzo" },
      geometry: { type: "Point", coordinates: [13.45, 42.21, 9.8] },
    },
  ],
};

const HTML_EFFIS = `<H2>Fire Danger</H2><table id="main"><tr><td>Fire Weather Index (FWI)</td><td>24.6</td></tr></table>`;

const JSON_MIMIT = {
  success: true,
  results: [
    {
      id: 64033, name: "STAZIONE PROVA", brand: "IP", distance: "2.45",
      insertDate: "2027-01-02T08:00:00+01:00",
      fuels: [
        { name: "Benzina", price: 1.889, isSelf: true },
        { name: "Benzina", price: 2.089, isSelf: false },
        { name: "Gasolio", price: 1.799, isSelf: true },
      ],
    },
  ],
};

test("GET /api/allerte filtra la regione corretta e risponde 200 (mai 404)", async () => {
  resetCacheAllerte();
  const h = creaServer({ fetchFn: async () => new Response(XML_ALLERTE, { status: 200 }) });
  const r = await h(new Request("https://example.test/api/allerte"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  const j = await r.json();
  assert.equal(j.disponibile, true);
  assert.equal(j.regione, "Abruzzo");
  assert.equal(j.attive.length, 1);
  assert.equal(j.livelloMax, "arancione");
  assert.equal(j.attive[0].fenomeno, "Vento");
  assert.equal(j.attive[0].fenomenoEn, "Wind");

  assert.equal((await h(new Request("https://example.test/api/allerte/"))).status, 200);
  assert.equal((await h(new Request("https://example.test/api/allerte", { method: "HEAD" }))).status, 200);
  assert.equal((await h(new Request("https://example.test/api/allerte", { method: "POST" }))).status, 405);
  assert.equal((await h(new Request("https://example.test/api/allerte", { method: "OPTIONS" }))).status, 204);

  // Scadute vengono escluse
  const scadute = parsaFeedAllerte(XML_ALLERTE, { ora: new Date("2100-01-01T00:00:00Z") });
  assert.equal(scadute.attive.length, 0);
  assert.equal(scadute.livelloMax, null);
  resetCacheAllerte();
});

test("GET /api/terremoti gestisce GeoJSON, HTTP 204 e fallback errore", async () => {
  resetCacheTerremoti();
  const h = creaServer({ fetchFn: async () => new Response(JSON.stringify(GEOJSON_INGV), { status: 200 }) });
  const r = await h(new Request("https://example.test/api/terremoti"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.disponibile, true);
  assert.equal(j.zona, "campo-felice");
  assert.equal(j.eventi.length, 1);
  assert.equal(j.eventi[0].magnitudo, 2.4);
  assert.equal(j.eventi[0].profonditaKm, 9.8);
  assert.match(j.eventi[0].dataOra, /^01\/01\/2027 11:35$/);

  resetCacheTerremoti();
  const h204 = creaServer({ fetchFn: async () => new Response(null, { status: 204 }) });
  const j204 = await (await h204(new Request("https://example.test/api/terremoti"))).json();
  assert.equal(j204.disponibile, true);
  assert.deepEqual(j204.eventi, []);

  resetCacheTerremoti();
  const hErr = creaServer({ fetchFn: async () => { throw new Error("down"); } });
  const rErr = await hErr(new Request("https://example.test/api/terremoti"));
  assert.equal(rErr.status, 200);
  assert.equal((await rErr.json()).disponibile, false);
  resetCacheTerremoti();
});

test("GET /api/incendi classifica correttamente EFFIS FWI e risponde 200", async () => {
  resetCacheIncendi();
  assert.equal(classificaFwi(0.3).classe, "molto-basso");
  assert.equal(classificaFwi(0.3).elevato, false);
  assert.equal(classificaFwi(25).classe, "alto");
  assert.equal(classificaFwi(25).elevato, true);

  const h = creaServer({ fetchFn: async () => new Response(HTML_EFFIS, { status: 200 }) });
  const r = await h(new Request("https://example.test/api/incendi"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.disponibile, true);
  assert.equal(j.valore, 24.6);
  assert.equal(j.classe, "alto");
  assert.equal(j.elevato, true);
  resetCacheIncendi();
});

test("GET /api/carburanti estrae i distributori MIMIT con prezzi self", async () => {
  resetCacheCarburanti();
  const h = creaServer({ fetchFn: async () => new Response(JSON.stringify(JSON_MIMIT), { status: 200 }) });
  const r = await h(new Request("https://example.test/api/carburanti"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.disponibile, true);
  assert.equal(j.impianti.length, 1);
  assert.equal(j.impianti[0].benzina.prezzo, 1.889);
  assert.equal(j.impianti[0].benzina.self, true);
  assert.equal(j.impianti[0].gasolio.prezzo, 1.799);
  assert.equal(j.impianti[0].distanzaKm, 2.5);
  resetCacheCarburanti();
});
