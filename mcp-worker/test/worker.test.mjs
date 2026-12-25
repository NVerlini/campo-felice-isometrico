import test from "node:test";
import assert from "node:assert/strict";
import { parseImpiantiHtml, parsePisteHtml } from "../src/impianti.mjs";
import { creaServer, MAX_CORPO_BYTE } from "../src/index.mjs";

const FIXTURE_IMPIANTI = `
<div>Bollettino neve</div>
<p>Stato: Aperto</p>
<p>Impianti aperti : 6/ 14</p>
<p>Piste aperte : 6/ 24</p>
<p>Neve (min/max) : 20/ 60 cm</p>
<table>
<tr><th class="simb">SIGLA</th><th class="impianto">IMPIANTO</th><th class="posti">POSTI</th><th class="state">STATO</th><th class="lunghezza">LUNGHEZZA</th><th class="portata">PORTATA</th></tr>
<tr><td class="simb"><img src="/upload/admin/images/impianti/tip_A.png" /></td><td class="impianto">Seggiovia Brecciara</td><td class="posti">4 A</td><td class="stato"><div class="button button-md button-green">APERTA</div></td><td class="lunghezza">948</td><td class="portata">2.400 p/h</td></tr>
<tr><td class="simb"><img src="/upload/admin/images/impianti/tip_B.png" /></td><td class="impianto">Seggiovia Monterotondo</td><td class="posti">4</td><td class="stato"><div class="button button-md button-red">CHIUSA</div></td><td class="lunghezza">847</td><td class="portata">2.400 p/h</td></tr>
<tr><td class="simb"><img src="/upload/admin/images/impianti/tip_H.png" /></td><td class="impianto">Skilift Pista Dick</td><td class="posti">1</td><td class="stato"><div class="button button-md button-green">APERTA</div></td><td class="lunghezza">382</td><td class="portata">900 p/h</td></tr>
</table>
`;

const FIXTURE_PISTE = `
<table>
<tr><th>DIFF</th><th>PISTA</th><th>STATO</th><th>PEND</th><th>DISL</th><th>LUNG</th></tr>
<tr><td class="difficolta"><img src="/upload/admin/images/piste/b_1.png" /></td><td class="pista">Scorpione</td><td class="stato"><div class="button button-md button-green">APERTA</div></td><td class="pendenza">11 %</td><td class="dislivello">184 mt.</td><td class="lunghezza">1.700 mt.</td></tr>
<tr><td class="difficolta"><img src="/upload/admin/images/piste/r_4.png" /></td><td class="pista">Aquila</td><td class="stato"><div class="button button-md button-red">CHIUSA</div></td><td class="pendenza">24 %</td><td class="dislivello">310 mt.</td><td class="lunghezza">1.150 mt.</td></tr>
<tr><td class="difficolta"><img src="/upload/admin/images/piste/n_9.png" /></td><td class="pista">Falco</td><td class="stato"><div class="button button-md button-red">CHIUSA</div></td><td class="pendenza">35 %</td><td class="dislivello">380 mt.</td><td class="lunghezza">950 mt.</td></tr>
</table>
`;

test("parseImpiantiHtml estrae bollettino e lista impianti", () => {
  const res = parseImpiantiHtml(FIXTURE_IMPIANTI);
  assert.equal(res.stazioneAperta, true);
  assert.equal(res.impiantiAperti, 6);
  assert.equal(res.impiantiTotali, 14);
  assert.equal(res.pisteAperte, 6);
  assert.equal(res.pisteTotali, 24);
  assert.equal(res.neveMinCm, 20);
  assert.equal(res.neveMaxCm, 60);
  assert.equal(res.impianti.length, 3);
  assert.equal(res.impianti[0].sigla, "A");
  assert.equal(res.impianti[0].aperto, true);
  assert.equal(res.impianti[1].aperto, false);
  assert.equal(res.impianti[2].tipo, "skilift");
});

test("parsePisteHtml estrae difficoltà, stato e misure piste", () => {
  const piste = parsePisteHtml(FIXTURE_PISTE);
  assert.equal(piste.length, 3);
  assert.equal(piste[0].nome, "Scorpione");
  assert.equal(piste[0].difficolta, "facile");
  assert.equal(piste[0].aperta, true);
  assert.equal(piste[0].lunghezzaM, 1700);
  assert.equal(piste[1].difficolta, "media");
  assert.equal(piste[2].difficolta, "difficile");
});

test("Worker /health, /api/webcam, sicurezza, 404 su /api/aerei e 413 oltre 64 KiB", async () => {
  const handler = creaServer();

  const health = await handler(new Request("https://example.test/health"));
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("referrer-policy"), "no-referrer");
  assert.equal(health.headers.get("permissions-policy"), "geolocation=(), camera=(), microphone=()");
  assert.equal(health.headers.get("access-control-allow-origin"), "*");
  const hBody = await health.json();
  assert.equal(hBody.stato, "ok");
  assert.ok(hBody.tools.includes("webcam_campo_felice"));
  assert.ok(!hBody.tools.includes("aerei_live"));

  const wcRes = await handler(new Request("https://example.test/api/webcam"));
  assert.equal(wcRes.status, 200);
  const wcJson = await wcRes.json();
  assert.equal(wcJson.totale, 11);

  const wc404 = await handler(new Request("https://example.test/api/webcam/img/inesistente"));
  assert.equal(wc404.status, 404);

  const aerei404 = await handler(new Request("https://example.test/api/aerei"));
  assert.equal(aerei404.status, 404);

  const bigBody = "x".repeat(MAX_CORPO_BYTE + 10);
  const r413 = await handler(new Request("https://example.test/mcp", { method: "POST", body: bigBody }));
  assert.equal(r413.status, 413);
});

test("Worker /mcp: initialize, tools/list e tools/call", async () => {
  const handler = creaServer();

  const init = await handler(new Request("https://example.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }),
  }));
  assert.equal(init.status, 200);
  const initJ = await init.json();
  assert.equal(initJ.result.serverInfo.name, "campo-felice-isometrico-mcp");

  const list = await handler(new Request("https://example.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
  }));
  const listJ = await list.json();
  assert.equal(listJ.result.tools.length, 9);
  assert.ok(listJ.result.tools.some((t) => t.name === "webcam_campo_felice"));
  assert.ok(!listJ.result.tools.some((t) => t.name === "aerei_live"));

  const callWc = await handler(new Request("https://example.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "webcam_campo_felice", arguments: {} } }),
  }));
  const callWcJ = await callWc.json();
  assert.equal(callWcJ.result.isError, false);
  assert.equal(callWcJ.result.structuredContent.totale, 11);

  const callParco = await handler(new Request("https://example.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "parco_sirente_velino", arguments: {} } }),
  }));
  const callParcoJ = await callParco.json();
  assert.equal(callParcoJ.result.isError, false);
  assert.match(callParcoJ.result.structuredContent.parco, /Sirente-Velino/);
});
