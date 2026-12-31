import test from "node:test";
import assert from "node:assert/strict";
import { creaServer } from "../src/index.mjs";
import { resetCacheValanghe, URL_BOLLETTINO_UFFICIALE } from "../src/valanghe.mjs";

const campione = {
  giorno0: {
    previsioneValanga: [
      {
        dataRif: "2026-12-31T00:00:00",
        estivo: false,
        regione: "ABRUZZO",
        colorePericolo1: "01",
        colorePericolo2: "01",
        codSett: "11",
        codSottoSett: "5",
        descSottoSett: "Velino - Sirente",
      },
    ],
  },
};

test("GET /api/valanghe passa dal router HTTP e restituisce il bollettino", async () => {
  resetCacheValanghe();
  let chiamate = 0;
  const fetchFn = async () => {
    chiamate++;
    return new Response(JSON.stringify(campione), { status: 200, headers: { "content-type": "application/json" } });
  };
  const handler = creaServer({ fetchFn });
  const r = await handler(new Request("https://example.test/api/valanghe"));
  assert.notEqual(r.status, 404);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.match(r.headers.get("content-type") || "", /application\/json/);
  const j = await r.json();
  assert.equal(j.zona, "campo-felice");
  assert.equal(typeof j.disponibile, "boolean");
  assert.equal(j.disponibile, true);
  assert.equal(j.grado, 1);
  assert.equal(j.gradoMax, 1);
  assert.equal(j.etichettaIt, "Debole");
  assert.equal(j.settore, "Velino - Sirente");
  assert.equal(j.urlBollettino, URL_BOLLETTINO_UFFICIALE);
  assert.ok(chiamate >= 1);

  const barra = await handler(new Request("https://example.test/api/valanghe/"));
  assert.equal(barra.status, 200);

  const head = await handler(new Request("https://example.test/api/valanghe", { method: "HEAD" }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  const post = await handler(new Request("https://example.test/api/valanghe", { method: "POST" }));
  assert.equal(post.status, 405);

  const opt = await handler(new Request("https://example.test/api/valanghe", { method: "OPTIONS" }));
  assert.equal(opt.status, 204);
  resetCacheValanghe();
});

test("GET /api/valanghe risponde 200 con fallback pulito se la fonte non risponde", async () => {
  resetCacheValanghe();
  const handler = creaServer({ fetchFn: async () => { throw new Error("network down"); } });
  const r = await handler(new Request("https://example.test/api/valanghe"));
  assert.notEqual(r.status, 404);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.disponibile, false);
  assert.equal(j.grado, null);
  assert.equal(j.urlBollettino, URL_BOLLETTINO_UFFICIALE);
  resetCacheValanghe();
});
