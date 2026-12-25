import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function contaFile(dir, ext) {
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) n += contaFile(full, ext);
    else if (!ext || e.name.endsWith(ext)) n++;
  }
  return n;
}

function raccogliTesti(dir, out = []) {
  const skip = new Set(["node_modules", ".git", "data", "tiles", "tiles-neve", "dist"]);
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) raccogliTesti(full, out);
    else if (/\.(mjs|js|json|html|css|md|txt|toml)$/.test(e.name) && e.name !== "package-lock.json" && e.name !== "dati.test.mjs" && e.name !== "worker.test.mjs") {
      out.push(full);
    }
  }
  return out;
}

test("luoghi.json contiene 20 luoghi verificati dentro la bbox", () => {
  const area = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/area.json"), "utf8"));
  const { luoghi } = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/luoghi.json"), "utf8"));
  assert.equal(luoghi.length, 20);
  const [s, w, n, e] = area.bboxGeo;
  const [ax0, ay0, ax1, ay1] = area.bboxArt;
  for (const l of luoghi) {
    assert.ok(l.lat >= s && l.lat <= n && l.lon >= w && l.lon <= e, `Luogo fuori bboxGeo: ${l.id}`);
    assert.ok(l.artX >= ax0 && l.artX <= ax1 && l.artY >= ay0 && l.artY <= ay1, `Luogo fuori bboxArt: ${l.id}`);
    assert.ok(l.nome && l.nomeEn && l.descrizione && l.descrizioneEn, `Campi IT/EN mancanti: ${l.id}`);
  }
});

test("webcam.json contiene 11 webcam ufficiali dentro la bbox con URL HTTPS verificati", () => {
  const area = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/area.json"), "utf8"));
  const { webcam } = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/webcam.json"), "utf8"));
  assert.equal(webcam.length, 11);
  const [s, w, n, e] = area.bboxGeo;
  const [ax0, ay0, ax1, ay1] = area.bboxArt;
  for (const wc of webcam) {
    assert.ok(wc.lat >= s && wc.lat <= n && wc.lon >= w && wc.lon <= e, `Webcam fuori bboxGeo: ${wc.id}`);
    assert.ok(wc.artX >= ax0 && wc.artX <= ax1 && wc.artY >= ay0 && wc.artY <= ay1, `Webcam fuori bboxArt: ${wc.id}`);
    assert.match(wc.urlImmagine, /^https:\/\//);
    assert.match(wc.urlLive, /^https:\/\//);
    assert.ok(wc.altitudineUfficialeM > 1300 && wc.altitudineUfficialeM < 2200);
  }
});

test("sentieri.json contiene 8 sentieri CAI con lunghezze e dislivelli reali dal DEM", () => {
  const { sentieri } = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/sentieri.json"), "utf8"));
  assert.equal(sentieri.length, 8);
  const refs = new Set(sentieri.map((s) => s.ref));
  for (const r of ["1B", "R9", "R10", "R11A", "9B", "9C", "10A", "10B"]) {
    assert.ok(refs.has(r), `Manca sentiero CAI ${r}`);
  }
  for (const st of sentieri) {
    assert.ok(st.lunghezzaKm > 0.5 && st.lunghezzaKm < 25);
    assert.ok(st.quotaMinM >= 1200 && st.quotaMaxM <= 2300 && st.quotaMaxM > st.quotaMinM);
    assert.ok(Math.abs(st.dislivelloM - (st.quotaMaxM - st.quotaMinM)) <= 1);
  }
});

test("piramidi tessere estate e neve complete (z2..z9 HD WebP) e file agent-readiness presenti", () => {
  const area = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/area.json"), "utf8"));
  assert.equal(area.tile.nativo, 8);
  assert.equal(area.tile.zoomMax, 9);
  assert.ok(area.tile.conteggio > 500 && area.tile.conteggio === area.tile.conteggioNeve);
  assert.equal(contaFile(path.join(ROOT, "web/public/tiles"), ".webp"), area.tile.conteggio);
  assert.equal(contaFile(path.join(ROOT, "web/public/tiles-neve"), ".webp"), area.tile.conteggioNeve);
  assert.ok(existsSync(path.join(ROOT, "web/public/llms.txt")));
  assert.ok(existsSync(path.join(ROOT, "web/public/llms-full.txt")));
  const agenti = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/agenti.json"), "utf8"));
  assert.equal(agenti.conteggi.webcam, 11);
  assert.equal(agenti.conteggi.sentieriCai, 8);
  assert.ok(agenti.mcp.tools.includes("webcam_campo_felice"));
  assert.ok(!agenti.mcp.tools.includes("aerei_live"));
});

test("zero residui di altri progetti o identità non autorizzate", () => {
  const vietati = [/subiaco/i, /monte\s+livata/i, /valle\s+dell['’]aniene/i, /simbruini/i, /cotral/i, /\blazio\b/i, /aerei_live/i, /\/api\/aerei/i];
  for (const file of raccogliTesti(ROOT)) {
    const txt = readFileSync(file, "utf8");
    for (const re of vietati) {
      assert.ok(!re.test(txt), `Trovato pattern vietato ${re} in ${path.relative(ROOT, file)}`);
    }
  }
});

test("Sci Club Lupo: logo ufficiale locale, posizione alla base e link ufficiali HTTPS", () => {
  const { luoghi } = JSON.parse(readFileSync(path.join(ROOT, "web/public/dati/luoghi.json"), "utf8"));
  const club = luoghi.find((l) => l.id === "sci-club-lupo");
  assert.ok(club, "Manca Sci Club Lupo in luoghi.json");
  assert.equal(club.nome, "Sci Club Lupo");
  assert.ok(club.descrizione && club.descrizioneEn);
  assert.equal(club.logo, "immagini/sci-club-lupo.png");
  assert.ok(existsSync(path.join(ROOT, "web/public", club.logo)), "Logo non presente in web/public");
  assert.ok(Array.isArray(club.link) && club.link.length >= 1);
  for (const lk of club.link) assert.match(lk.url, /^https:\/\//);
  // Base di Campo Felice: prato aperto vicino al punto della piana
  const base = luoghi.find((l) => l.id === "campo-felice");
  assert.ok(Math.hypot(club.artX - base.artX, club.artY - base.artY) < 80, "Sci Club Lupo lontano dalla base");
  assert.ok(club.link.some((lk) => lk.url === "https://www.instagram.com/sciclublupocampofelice/"), "Manca Instagram ufficiale");
  const testo = JSON.stringify(club);
  assert.ok(!/scuolascicampofelice|scuolasci\.campofelice|Race Team|Free Team|Yumping/i.test(testo), "Restano riferimenti non aggiornati");
  assert.equal(club.lat, 42.2125);
  assert.equal(club.lon, 13.4585);
});
