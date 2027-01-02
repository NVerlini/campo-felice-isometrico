import test from "node:test";
import assert from "node:assert/strict";
import {
  parseImpiantiHtml,
  parsePisteHtml,
  parseLiveNewsHtml,
  combinaBollettinoELiveNews,
  ottieniImpianti,
  rispostaImpianti,
  resetCacheImpianti,
  TTL_IMPIANTI_MS,
  URL_IMPIANTI,
  URL_PISTE,
  URL_HOME,
} from "../src/impianti.mjs";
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

const makeHomeLiveNews = (innerHtml) => `
  <section class="section section-md bg-gray-4">
    <div class="container">
      <h3>Live News</h3>
      <div class="owl-carousel">
        <article class="quote-lisa">
          <div class="quote-lisa-body">
            <div class="quote-lisa-text">${innerHtml}</div>
          </div>
        </article>
      </div>
    </div>
  </section>
`;

const MS_2_GEN_2027_1030 = Date.parse("2027-01-02T09:30:00Z"); // 10:30 Europe/Rome

test("Live News: chiusura oggi (2 gennaio 2027) prevale sul bollettino impianti", () => {
  const htmlHome = makeHomeLiveNews("<p>SABATO 2 GENNAIO 2027</p><p>IMPIANTI CHIUSI CAUSA METEO AVVERSO.</p>");
  const ln = parseLiveNewsHtml(htmlHome, MS_2_GEN_2027_1030);
  assert.equal(ln.chiusuraAttiva, true);
  assert.equal(ln.dataAvviso, "2027-01-02");
  assert.match(ln.motivoChiusura, /IMPIANTI CHIUSI CAUSA METEO AVVERSO/i);

  const parsedImp = parseImpiantiHtml(FIXTURE_IMPIANTI);
  const piste = parsePisteHtml(FIXTURE_PISTE);
  const res = combinaBollettinoELiveNews(parsedImp, piste, ln);
  assert.equal(res.stazioneAperta, false);
  assert.equal(res.chiusuraLive, true);
  assert.equal(res.statoTesto, "Chiuso");
  assert.equal(res.impiantiAperti, 0);
  assert.equal(res.pisteAperte, 0);
  assert.equal(res.pisteAperteBollettino, 6);
  assert.equal(res.statoBollettino, "Aperto");
  assert.ok(res.impianti.every((i) => i.aperto === false && i.stato === "CHIUSO"));
  assert.ok(res.piste.every((p) => p.aperta === false && p.stato === "CHIUSA"));
});

test("Live News: avviso di ieri o di domani NON chiude oggi", () => {
  const ieri = parseLiveNewsHtml(
    makeHomeLiveNews("<p>VENERDÌ 1 GENNAIO 2027</p><p>IMPIANTI CHIUSI CAUSA METEO AVVERSO.</p>"),
    MS_2_GEN_2027_1030,
  );
  assert.equal(ieri.chiusuraAttiva, false);

  const domani = parseLiveNewsHtml(
    makeHomeLiveNews("<p>DOMENICA 3 GENNAIO 2027</p><p>IMPIANTI CHIUSI PER GARA.</p>"),
    MS_2_GEN_2027_1030,
  );
  assert.equal(domani.chiusuraAttiva, false);

  const domaniParola = parseLiveNewsHtml(
    makeHomeLiveNews("<p>DOMANI IMPIANTI CHIUSI PER MANUTENZIONE.</p>"),
    MS_2_GEN_2027_1030,
  );
  assert.equal(domaniParola.chiusuraAttiva, false);
});

test("Live News: avviso generico o falso positivo orario NON chiude gli impianti", () => {
  const gara = parseLiveNewsHtml(
    makeHomeLiveNews("<p>SABATO 2 GENNAIO 2027</p><p>Trofeo sci alpino in programma sulla pista Aquila.</p>"),
    MS_2_GEN_2027_1030,
  );
  assert.equal(gara.chiusuraAttiva, false);
  assert.match(gara.avvisoLive, /Trofeo sci alpino/i);

  const orarioFalsoPositivo = parseLiveNewsHtml(
    makeHomeLiveNews("<p>SABATO 2 GENNAIO 2027</p><p>Orario chiusura impianti 16:00. Chiusura iscrizioni gara ore 12:00.</p>"),
    MS_2_GEN_2027_1030,
  );
  assert.equal(orarioFalsoPositivo.chiusuraAttiva, false);
});

test("ottieniImpianti: fallback pulito se la home fallisce, TTL 5 min e cache-control 180s", async () => {
  assert.equal(TTL_IMPIANTI_MS, 5 * 60_000);
  resetCacheImpianti();
  const fakeFetch = async (url) => {
    if (url === URL_IMPIANTI) return new Response(FIXTURE_IMPIANTI, { status: 200 });
    if (url === URL_PISTE) return new Response(FIXTURE_PISTE, { status: 200 });
    if (url === URL_HOME) throw new Error("timeout home");
    return new Response("not found", { status: 404 });
  };
  const dati = await ottieniImpianti({ fetchFn: fakeFetch, oraMs: MS_2_GEN_2027_1030, bypassCache: true });
  assert.equal(dati.stazioneAperta, true);
  assert.equal(dati.chiusuraLive, false);
  assert.equal(dati.impiantiAperti, 6);

  resetCacheImpianti();
  const fakeFetchChiuso = async (url) => {
    if (url === URL_IMPIANTI) return new Response(FIXTURE_IMPIANTI, { status: 200 });
    if (url === URL_PISTE) return new Response(FIXTURE_PISTE, { status: 200 });
    if (url === URL_HOME) {
      return new Response(makeHomeLiveNews("<p>SABATO 2 GENNAIO 2027</p><p>IMPIANTI CHIUSI CAUSA METEO AVVERSO.</p>"), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  const res = await rispostaImpianti({ fetchFn: fakeFetchChiuso, oraMs: MS_2_GEN_2027_1030, bypassCache: true }, {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "public, max-age=180");
  const body = await res.json();
  assert.equal(body.stazioneAperta, false);
  assert.equal(body.chiusuraLive, true);
  assert.equal(body.impiantiAperti, 0);
});
