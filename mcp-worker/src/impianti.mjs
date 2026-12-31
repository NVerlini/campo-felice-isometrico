/**
 * Bollettino live impianti e piste di Campo Felice (GET /api/impianti).
 * Fonte ufficiale: https://www.campofelice.it/ita/impianti.php e /ita/piste.php.
 * Cache 15 minuti (edge + memoria), fallback stale fino a 6 ore.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { UA, TIMEOUT_MS } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";
import { fetchTesto } from "./upstream.mjs";

export const URL_IMPIANTI = "https://www.campofelice.it/ita/impianti.php";
export const URL_PISTE = "https://www.campofelice.it/ita/piste.php";
export const TTL_IMPIANTI_MS = 15 * 60_000;
export const STALE_IMPIANTI_MS = 6 * 60 * 60_000;

const pulisciTesto = (html) =>
  String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&agrave;/gi, "à")
    .replace(/&egrave;/gi, "è")
    .replace(/&eacute;/gi, "é")
    .replace(/&igrave;/gi, "ì")
    .replace(/&ograve;/gi, "ò")
    .replace(/&ugrave;/gi, "ù")
    .replace(/\s+/g, " ")
    .trim();

const parseNumIt = (s) => {
  const m = String(s || "").match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/\./g, ""));
  return Number.isFinite(n) ? n : null;
};

/**
 * Estrae il bollettino riepilogativo (Stato, Impianti aperti, Piste aperte, Neve min/max cm)
 * e l'elenco dettagliato degli impianti dall'HTML ufficiale di campofelice.it/ita/impianti.php.
 */
export function parseImpiantiHtml(html) {
  const testo = pulisciTesto(html);
  const statoMatch = testo.match(/Stato\s*:\s*(Aperto|Chiuso|Parzialmente\s+aperto)/i);
  const impMatch = testo.match(/Impianti\s+aperti\s*:\s*(\d+)\s*\/\s*(\d+)/i);
  const pisMatch = testo.match(/Piste\s+aperte\s*:\s*(\d+)\s*\/\s*(\d+)/i);
  const neveMatch = testo.match(/Neve\s*\(min\/max\)\s*:\s*(\d+)\s*\/\s*(\d+)\s*cm/i);
  const clockBlock = html.match(/fa-clock-o[\s\S]{0,220}?(\d{1,2}[:.]\d{2})\s*(?:<[^>]*>\s*)*[\u2013\u2014\-–—]\s*(?:<[^>]*>\s*)*(\d{1,2}[:.]\d{2})/i);
  const orarioImpianti = clockBlock
    ? clockBlock[1].replace(".", ":") + " – " + clockBlock[2].replace(".", ":")
    : null;

  const impianti = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const row = m[1];
    if (/<th\b/i.test(row)) continue;
    const nomeM = row.match(/<td[^>]*class="[^"]*impianto[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    if (!nomeM) continue;
    const siglaM = row.match(/tip_([A-Z0-9]+)\./i);
    const postiM = row.match(/<td[^>]*class="[^"]*posti[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const statoCell = row.match(/<td[^>]*class="[^"]*stato[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const lungM = row.match(/<td[^>]*class="[^"]*lunghezza[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const portM = row.match(/<td[^>]*class="[^"]*portata[^"]*"[^>]*>([\s\S]*?)<\/td>/i);

    const nome = pulisciTesto(nomeM[1]);
    const statoStr = pulisciTesto(statoCell?.[1] || "");
    const aperto = /apert[oa]/i.test(statoStr) || /button-green/i.test(statoCell?.[1] || "");
    const tipo = /tappeto/i.test(nome) ? "tappeto" : /skilift|sciovia/i.test(nome) ? "skilift" : /manovia/i.test(nome) ? "manovia" : "seggiovia";

    impianti.push({
      sigla: siglaM ? siglaM[1] : null,
      nome,
      tipo,
      posti: pulisciTesto(postiM?.[1] || "") || null,
      stato: aperto ? "APERTO" : "CHIUSO",
      aperto,
      lunghezzaM: parseNumIt(pulisciTesto(lungM?.[1] || "")),
      portata: pulisciTesto(portM?.[1] || "") || null,
    });
  }

  const impiantiAperti = impMatch ? Number(impMatch[1]) : impianti.filter((i) => i.aperto).length;
  const impiantiTotali = impMatch ? Number(impMatch[2]) : impianti.length;
  const statoTesto = statoMatch ? statoMatch[1] : (impiantiAperti > 0 ? "Aperto" : "Chiuso");

  return {
    stazioneAperta: /apert/i.test(statoTesto),
    statoTesto,
    impiantiAperti,
    impiantiTotali,
    pisteAperte: pisMatch ? Number(pisMatch[1]) : null,
    pisteTotali: pisMatch ? Number(pisMatch[2]) : null,
    neveMinCm: neveMatch ? Number(neveMatch[1]) : null,
    neveMaxCm: neveMatch ? Number(neveMatch[2]) : null,
    orarioImpianti,
    impianti,
  };
}

/**
 * Estrae l'elenco dettagliato delle piste dall'HTML ufficiale di campofelice.it/ita/piste.php.
 */
export function parsePisteHtml(html) {
  const piste = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const row = m[1];
    if (/<th\b/i.test(row)) continue;
    const nomeM = row.match(/<td[^>]*class="[^"]*pista[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    if (!nomeM) continue;
    const diffCell = row.match(/<td[^>]*class="[^"]*difficolta[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const statoCell = row.match(/<td[^>]*class="[^"]*stato[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const pendM = row.match(/<td[^>]*class="[^"]*pendenza[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const dislM = row.match(/<td[^>]*class="[^"]*dislivello[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const lungM = row.match(/<td[^>]*class="[^"]*lunghezza[^"]*"[^>]*>([\s\S]*?)<\/td>/i);

    const imgSrc = diffCell?.[1]?.match(/src="([^"]+)"/i)?.[1] || "";
    let difficolta = "media";
    if (/\/b_\d/i.test(imgSrc) || /blu/i.test(imgSrc)) difficolta = "facile";
    else if (/\/r_\d/i.test(imgSrc) || /ross/i.test(imgSrc)) difficolta = "media";
    else if (/\/n_\d/i.test(imgSrc) || /ner/i.test(imgSrc)) difficolta = "difficile";

    const statoStr = pulisciTesto(statoCell?.[1] || "");
    const aperta = /apert[oa]/i.test(statoStr) || /button-green/i.test(statoCell?.[1] || "");

    piste.push({
      nome: pulisciTesto(nomeM[1]),
      difficolta,
      stato: aperta ? "APERTA" : "CHIUSA",
      aperta,
      pendenza: pulisciTesto(pendM?.[1] || "") || null,
      dislivelloM: parseNumIt(pulisciTesto(dislM?.[1] || "")),
      lunghezzaM: parseNumIt(pulisciTesto(lungM?.[1] || "")),
    });
  }
  return piste;
}

const mem = { dati: null, salvatoIl: 0 };

export async function ottieniImpianti({ fetchFn = (...a) => fetch(...a), oraMs = Date.now() } = {}) {
  if (mem.dati && oraMs - mem.salvatoIl < TTL_IMPIANTI_MS) return mem.dati;
  const edgeKey = EDGE_ORIGIN + "/_cache/impianti-v1";
  const daEdge = await leggiEdge(edgeKey, TTL_IMPIANTI_MS);
  if (daEdge) {
    mem.dati = daEdge;
    mem.salvatoIl = oraMs;
    return daEdge;
  }

  try {
    const [htmlImp, htmlPis] = await Promise.all([
      fetchTesto(fetchFn, URL_IMPIANTI, { headers: { "user-agent": UA }, timeoutMs: TIMEOUT_MS, fonte: "campofelice.it/impianti" }),
      fetchTesto(fetchFn, URL_PISTE, { headers: { "user-agent": UA }, timeoutMs: TIMEOUT_MS, fonte: "campofelice.it/piste" }).catch(() => ""),
    ]);
    const parsedImp = parseImpiantiHtml(htmlImp);
    const piste = htmlPis ? parsePisteHtml(htmlPis) : [];
    const risultato = {
      ...parsedImp,
      pisteAperte: parsedImp.pisteAperte ?? piste.filter((p) => p.aperta).length,
      pisteTotali: parsedImp.pisteTotali ?? piste.length,
      piste,
      aggiornatoIl: new Date(oraMs).toISOString(),
      fonte: URL_IMPIANTI,
      fontePiste: URL_PISTE,
      stale: false,
    };
    mem.dati = risultato;
    mem.salvatoIl = oraMs;
    await scriviEdge(edgeKey, risultato, TTL_IMPIANTI_MS / 1000);
    return risultato;
  } catch (err) {
    if (mem.dati && oraMs - mem.salvatoIl < STALE_IMPIANTI_MS) {
      return { ...mem.dati, stale: true };
    }
    const staleEdge = await leggiEdge(edgeKey, STALE_IMPIANTI_MS);
    if (staleEdge) return { ...staleEdge, stale: true };
    throw err;
  }
}

export async function rispostaImpianti(ctx, cors) {
  try {
    const dati = await ottieniImpianti(ctx);
    return new Response(JSON.stringify(dati), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=300",
        ...cors,
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({
      errore: "Bollettino impianti temporaneamente non raggiungibile",
      dettaglio: err?.message || "Errore upstream",
      fonte: URL_IMPIANTI,
    }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
    });
  }
}
