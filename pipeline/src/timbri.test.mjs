import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TIMBRI_CF, gradoTimbri, esitoTimbro, trovaTimbroPerLuogo, testoCondivisioneTimbri } from "../../web/src/timbri.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("Timbri estivi Campo Felice: 6 cime > 1900 m, impronte dinosauro e corrispondenza con luoghi.json", () => {
  assert.equal(TIMBRI_CF.length, 10);
  const luoghi = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/luoghi.json"), "utf8")).luoghi;
  const ids = new Set(luoghi.map((l) => l.id));
  for (const tb of TIMBRI_CF) {
    assert.ok(ids.has(tb.luogoId), `Manca luogoId ${tb.luogoId} in luoghi.json`);
  }
  assert.ok(trovaTimbroPerLuogo("monte-cagno"));
  assert.ok(trovaTimbroPerLuogo("impronte-di-dinosauro"));
  const ok = esitoTimbro(42.2458315, 13.4645774, TIMBRI_CF[0]);
  assert.equal(ok.ok, true);
  assert.equal(ok.distanzaM, 0);
  assert.equal(gradoTimbri(10, "it"), "Maestro di Campo Felice");
  assert.match(testoCondivisioneTimbri(4, 10, "en"), /4\/10/);
});
