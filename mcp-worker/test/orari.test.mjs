import test from "node:test";
import assert from "node:assert/strict";
import { parseImpiantiHtml } from "../src/impianti.mjs";

test("parseImpiantiHtml estrae orarioImpianti reale dalla testata ufficiale o null se assente", () => {
  const htmlConOrario = `
    <div class="unit-left"><span class="icon fa fa-clock-o"></span></div>
    <div class="unit-body"><p>08:30<span></span> — 16:00<span></span></p></div>
    <div>Stato: Aperto Impianti aperti: 5 / 14 Piste aperte: 6 / 24</div>
  `;
  const r1 = parseImpiantiHtml(htmlConOrario);
  assert.equal(r1.orarioImpianti, "08:30 – 16:00");

  const r2 = parseImpiantiHtml("<div>Stato: Chiuso Impianti aperti: 0 / 14</div>");
  assert.equal(r2.orarioImpianti, null);
});
