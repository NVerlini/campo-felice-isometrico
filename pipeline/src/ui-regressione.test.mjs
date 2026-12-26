/**
 * Test di regressione interfaccia: linguette Guida, ricerca mobile, sfondo notturno,
 * viewport accessibile, aree tocco, metadati SEO/PWA e alleggerimento GPU.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const leggi = (p) => readFileSync(path.join(ROOT, p), "utf8");
const html = leggi("web/public/index.html");
const css = leggi("web/public/stile.css");
const client = leggi("web/src/client.mjs");

function regola(selettore) {
  const re = new RegExp(selettore.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}", "g");
  return [...css.matchAll(re)].map((m) => m[1]).join("\n");
}

test("Guida: le linguette non si schiacciano quando il contenuto della scheda è alto", () => {
  for (const testo of ["Webcam", "Piste", "Sentieri CAI", "Parco &amp; Info"]) {
    assert.ok(html.includes(">" + testo + "</button>"), `Linguetta mancante: ${testo}`);
  }
  assert.match(regola(".guida-tabs"), /overflow-x:\s*auto/);
  assert.match(regola(".guida-tabs"), /flex:\s*0 0 auto/, "Il contenitore linguette deve avere flex-shrink 0");
  assert.match(regola(".guida-testa,\n.guida-tabs"), /flex:\s*0 0 auto/);
  assert.match(regola(".guida-corpo"), /min-height:\s*0/);
  // Colore testo esplicito (nessuna variabile CSS indefinita)
  assert.match(regola(".guida-tab"), /color:\s*var\(--ink\)/);
  assert.match(css, /--testo:\s*#1b2a36/);
  assert.match(regola(".guida-tab"), /color:\s*var\(--ink\)/);
});

test("Ricerca mobile: il meteo non copre il campo e gli input sono almeno 16 px", () => {
  assert.match(client, /classList\.toggle\("cerca-aperta", aperta\)/);
  assert.match(css, /#app\.cerca-aperta #meteo\s*\{[^}]*visibility:\s*hidden/);
  const input = regola("#input-cerca");
  assert.ok(input.length > 0);
  assert.match(css, /input,\s*select,\s*textarea,\s*#input-cerca\s*\{[^}]*font-size:\s*16px/);
});

test("Sfondo notturno: pagina, mappa e theme-color seguono la luce automatica", () => {
  assert.match(css, /html\[data-luce="notte"\]\s*\{[^}]*--bg:\s*#0f1a26/);
  assert.match(css, /html\[data-luce="alba"\]\s*\{[^}]*--bg:/);
  assert.match(css, /html\[data-luce="tramonto"\]\s*\{[^}]*--bg:/);
  assert.match(client, /document\.documentElement\.dataset\.luce = info\.fase/);
  assert.match(client, /meta\[name="theme-color"\]/);
  // Nessun selettore manuale giorno/notte o neve
  assert.doesNotMatch(html, /id="(btn-)?(notte|giorno|neve|tema)[^"]*"/i);
});

test("Viewport accessibile: pinch-to-zoom della pagina consentito", () => {
  const m = html.match(/<meta name="viewport" content="([^"]+)">/);
  assert.ok(m);
  assert.doesNotMatch(m[1], /user-scalable\s*=\s*no/);
  assert.doesNotMatch(m[1], /maximum-scale/);
  assert.match(m[1], /viewport-fit=cover/);
});

test("Aree tocco: controlli mappa almeno 44 px e hit-area estesa sui pulsanti compatti", () => {
  assert.match(css, /\.btn-mappa\s*\{[^}]*min-width:\s*44px/);
  assert.match(css, /\.btn-icona::after/);
  assert.match(css, /height:\s*max\(100%, 44px\)/);
});

test("GPU WebKit: niente will-change sulle tessere e niente backdrop-filter su touch", () => {
  assert.doesNotMatch(regola(".tile"), /will-change/);
  assert.match(css, /@media \(pointer: coarse\)\s*\{[\s\S]*?backdrop-filter:\s*none/);
  assert.match(client, /addEventListener\("pageshow", ridisegnaMappa\)/);
  assert.match(client, /visibilitychange/);
});

test("SEO/PWA: Open Graph, apple-touch-icon, manifest, robots e sitemap", () => {
  for (const k of ["og:title", "og:description", "og:url", "og:type", "og:image"]) {
    assert.ok(html.includes(`property="${k}"`), `Manca ${k}`);
  }
  assert.match(html, /rel="apple-touch-icon"/);
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /rel="canonical" href="https:\/\/nverlini\.github\.io\/campo-felice-isometrico\/"/);
  for (const f of ["manifest.webmanifest", "robots.txt", "sitemap.xml", "immagini/anteprima-campo-felice.jpg", "immagini/apple-touch-icon.png", "immagini/icona-192.png", "immagini/icona-512.png"]) {
    assert.ok(existsSync(path.join(ROOT, "web/public", f)), `Manca ${f}`);
  }
  const man = JSON.parse(leggi("web/public/manifest.webmanifest"));
  assert.equal(man.name, "Campo Felice Isometrico");
  assert.ok(man.icons.length >= 2);
  assert.match(leggi("web/public/robots.txt"), /Sitemap: https:\/\/nverlini\.github\.io\/campo-felice-isometrico\/sitemap\.xml/);
  assert.match(leggi("web/public/sitemap.xml"), /<loc>https:\/\/nverlini\.github\.io\/campo-felice-isometrico\/<\/loc>/);
});

test("Webcam: nota chiara sull'immagine più recente, in italiano e inglese", () => {
  assert.match(html, /id="wc-aggiornamento"/);
  assert.equal((client.match(/wcAggiornamento:/g) || []).length, 2);
});
