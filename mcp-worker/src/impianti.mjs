/**
 * Bollettino live impianti e piste di Campo Felice (GET /api/impianti).
 * Fonti ufficiali: https://www.campofelice.it/ita/impianti.php, /ita/piste.php e Live News in home.
 * Cache 5 minuti (edge + memoria), fallback stale fino a 6 ore.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { UA, TIMEOUT_MS } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";
import { fetchTesto } from "./upstream.mjs";

export const URL_IMPIANTI = "https://www.campofelice.it/ita/impianti.php";
export const URL_PISTE = "https://www.campofelice.it/ita/piste.php";
export const URL_HOME = "https://www.campofelice.it/";
export const TTL_IMPIANTI_MS = 5 * 60_000;
export const STALE_IMPIANTI_MS = 6 * 60 * 60_000;
export const EDGE_KEY_IMPIANTI = EDGE_ORIGIN + "/_cache/impianti-v2";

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
    .replace(/&rsquo;|&#8217;/gi, "’")
    .replace(/&lsquo;|&#8216;/gi, "‘")
    .replace(/&ldquo;|&#8220;/gi, "“")
    .replace(/&rdquo;|&#8221;/gi, "”")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&#(d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

const parseNumIt = (s) => {
  const m = String(s || "").match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/\./g, ""));
  return Number.isFinite(n) ? n : null;
};

const MESI_IT = {
  gennaio: 1, gen: 1,
  febbraio: 2, feb: 2,
  marzo: 3, mar: 3,
  aprile: 4, apr: 4,
  maggio: 5, mag: 5,
  giugno: 6, giu: 6,
  luglio: 7, lug: 7,
  agosto: 8, ago: 8,
  settembre: 9, set: 9, sett: 9,
  ottobre: 10, ott: 10,
  novembre: 11, nov: 11,
  dicembre: 12, dic: 12,
};

/** Restituisce { y, m, d, iso } della data corrente nel fuso Europe/Rome. */
export function dataOggiRoma(oraMs = Date.now()) {
  const parti = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(oraMs));
  const y = Number(parti.find((p) => p.type === "year")?.value);
  const m = Number(parti.find((p) => p.type === "month")?.value);
  const d = Number(parti.find((p) => p.type === "day")?.value);
  return {
    y,
    m,
    d,
    iso: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
  };
}

/** Estrae la prima data italiana esplicita da un testo Live News, oppure null se assente. */
export function estraiDataAvviso(testo, oggiRoma = dataOggiRoma()) {
  const s = String(testo || "");
  const mesiPat = Object.keys(MESI_IT).sort((a, b) => b.length - a.length).join("|");
  const reTestuale = new RegExp(`\\b(\\d{1,2})\\s+(${mesiPat})\\.?(?:\\s+(\\d{4}))?\\b`, "i");
  const m1 = s.match(reTestuale);
  if (m1) {
    const d = Number(m1[1]);
    const m = MESI_IT[m1[2].toLowerCase()];
    const y = m1[3] ? Number(m1[3]) : oggiRoma.y;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return {
        y,
        m,
        d,
        iso: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      };
    }
  }
  const m2 = s.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
  if (m2) {
    const d = Number(m2[1]);
    const m = Number(m2[2]);
    let y = m2[3] ? Number(m2[3]) : oggiRoma.y;
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return {
        y,
        m,
        d,
        iso: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      };
    }
  }
  return null;
}

/** Verifica se un testo Live News indica esplicitamente una chiusura degli impianti/stazione. */
export function indicaChiusuraImpianti(testo) {
  const s = String(testo || "").replace(/\s+/g, " ").trim();
  if (!s) return false;
  // Rimuovi espressioni d'orario o false chiusure amministrative prima del controllo
  const depurato = s
    .replace(/\borari[oa]?\s+(?:di\s+)?chiusura(?:\s+(?:degli\s+)?impianti)?(?:\s*(?:alle|ore|:)?\s*\d{1,2}[:.]\d{2})?/gi, " ")
    .replace(/\bchiusura\s+(?:degli\s+)?impianti\s*(?:alle|ore|:)?\s*\d{1,2}[:.]\d{2}/gi, " ")
    .replace(/\bchiusura\s+(?:alle|ore)\s*\d{1,2}[:.]\d{2}/gi, " ")
    .replace(/\bchiusura\s+(?:iscrizioni|vendite|biglietteria|casse?|strada|strade|parcheggio|uffici)/gi, " ");

  if (/\bimpianti\s+(?:temporaneamente\s+|oggi\s+)?(?:chiusi|fermi|sospesi|non\s+attivi)\b/i.test(depurato)) return true;
  if (/\b(?:stazione|comprensorio|ski\s*area)\s+(?:temporaneamente\s+|oggi\s+)?chius[oa]\b/i.test(depurato)) return true;
  if (/\bchius[oi]\s+(?:oggi\s+)?(?:per|causa)\s+(?:meteo|maltempo|vento|nebbia|pioggia|temporale|condizioni\s+meteo|cause\s+tecniche|sicurezza)\b/i.test(depurato)) return true;
  if (/\bchiusura\s+(?:straordinaria|totale|(?:degli\s+)?impianti|stazione)\b/i.test(depurato)) return true;
  return false;
}

const eRigaSoloData = (riga) => {
  const s = String(riga || "").trim();
  if (!s || s.length > 48) return false;
  const mesiPat = Object.keys(MESI_IT).join("|");
  const re = new RegExp(
    `^(?:(?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)\\s+)?(?:\\d{1,2}\\s+(?:${mesiPat})\\.?(?:\\s+\\d{4})?|\\d{1,2}[\\/.-]\\d{1,2}(?:[\\/.-]\\d{2,4})?)[\\s.:\-–—]*$`,
    "i",
  );
  return re.test(s);
};

/**
 * Estrae gli avvisi dalla sezione Live News della home di campofelice.it
 * e determina se è attiva oggi una chiusura straordinaria degli impianti.
 */
export function parseLiveNewsHtml(html, oraMs = Date.now()) {
  const oggi = dataOggiRoma(oraMs);
  const vuoto = {
    chiusuraAttiva: false,
    motivoChiusura: null,
    avvisoLive: null,
    dataAvviso: null,
    avvisi: [],
  };
  if (!html || typeof html !== "string") return vuoto;

  // Trova la sezione Live News
  const liveHeading = html.match(/<h[234][^>]*>\s*Live\s+News\s*<\/h[234]>/i);
  if (!liveHeading || liveHeading.index == null) return vuoto;

  const afterHeading = html.slice(liveHeading.index);
  const fineSez = afterHeading.search(/<\/section>/i);
  const sezione = fineSez >= 0 ? afterHeading.slice(0, fineSez) : afterHeading.slice(0, 8000);

  const blocchi = [];
  const quoteRe = /<div[^>]*class="[^"]*quote-lisa-text[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let m;
  while ((m = quoteRe.exec(sezione)) !== null) {
    const raw = m[1];
    const paragrafi = [...raw.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((p) => pulisciTesto(p[1]))
      .filter(Boolean);
    const righe = paragrafi.length ? paragrafi : [pulisciTesto(raw)].filter(Boolean);
    if (!righe.length) continue;

    const testoCompleto = righe.join(" — ");
    const righeSenzaData = righe.filter((r) => !eRigaSoloData(r));
    const messaggio = (righeSenzaData.length ? righeSenzaData : righe).join(" ");
    const data = estraiDataAvviso(testoCompleto, oggi);
    const senzaDataEsplicita = data === null;
    const menzionaAltroGiorno = /\b(domani|ieri|dopodomani)\b/i.test(testoCompleto);
    const riguardaOggi = data ? data.iso === oggi.iso : !menzionaAltroGiorno;
    const chiusura = indicaChiusuraImpianti(messaggio) || indicaChiusuraImpianti(testoCompleto);

    blocchi.push({
      testo: testoCompleto,
      messaggio,
      dataIso: data ? data.iso : null,
      riguardaOggi,
      senzaData: senzaDataEsplicita,
      chiusura,
    });
  }

  if (!blocchi.length) return vuoto;

  const chiusuraOggi = blocchi.find((b) => b.riguardaOggi && b.chiusura);
  if (chiusuraOggi) {
    return {
      chiusuraAttiva: true,
      motivoChiusura: chiusuraOggi.messaggio,
      avvisoLive: chiusuraOggi.testo,
      dataAvviso: chiusuraOggi.dataIso || oggi.iso,
      avvisi: blocchi.map((b) => b.testo),
    };
  }

  const avvisoOggi = blocchi.find((b) => b.riguardaOggi);
  return {
    chiusuraAttiva: false,
    motivoChiusura: null,
    avvisoLive: avvisoOggi ? avvisoOggi.testo : null,
    dataAvviso: avvisoOggi ? (avvisoOggi.dataIso || oggi.iso) : null,
    avvisi: blocchi.map((b) => b.testo),
  };
}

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

/** Applica al bollettino impianti/piste l'eventuale chiusura live pubblicata in Live News. */
export function combinaBollettinoELiveNews(parsedImp, piste, liveNews) {
  const pisteAperteBollettino = parsedImp.pisteAperte ?? piste.filter((p) => p.aperta).length;
  const pisteTotali = parsedImp.pisteTotali ?? piste.length;

  if (liveNews?.chiusuraAttiva) {
    return {
      ...parsedImp,
      stazioneAperta: false,
      chiusuraLive: true,
      motivoChiusura: liveNews.motivoChiusura || liveNews.avvisoLive || null,
      avvisoLive: liveNews.avvisoLive || null,
      avvisiLive: liveNews.avvisi || [],
      dataAvvisoLive: liveNews.dataAvviso || null,
      statoTesto: "Chiuso",
      statoBollettino: parsedImp.statoTesto,
      impiantiApertiBollettino: parsedImp.impiantiAperti,
      pisteAperteBollettino,
      impiantiAperti: 0,
      pisteAperte: 0,
      pisteTotali,
      impianti: parsedImp.impianti.map((imp) => ({
        ...imp,
        statoBollettino: imp.stato,
        stato: "CHIUSO",
        aperto: false,
      })),
      piste: piste.map((p) => ({
        ...p,
        statoBollettino: p.stato,
        stato: "CHIUSA",
        aperta: false,
      })),
    };
  }

  return {
    ...parsedImp,
    chiusuraLive: false,
    motivoChiusura: null,
    avvisoLive: liveNews?.avvisoLive || null,
    avvisiLive: liveNews?.avvisi || [],
    dataAvvisoLive: liveNews?.dataAvviso || null,
    pisteAperte: pisteAperteBollettino,
    pisteTotali,
    piste,
  };
}

const mem = { dati: null, salvatoIl: 0 };

export function resetCacheImpianti() {
  mem.dati = null;
  mem.salvatoIl = 0;
}

export async function ottieniImpianti({ fetchFn = (...a) => fetch(...a), oraMs = Date.now(), bypassCache = false } = {}) {
  if (!bypassCache && mem.dati && oraMs - mem.salvatoIl < TTL_IMPIANTI_MS) return mem.dati;
  const edgeKey = EDGE_KEY_IMPIANTI;
  if (!bypassCache) {
    const daEdge = await leggiEdge(edgeKey, TTL_IMPIANTI_MS);
    if (daEdge) {
      mem.dati = daEdge;
      mem.salvatoIl = oraMs;
      return daEdge;
    }
  }

  try {
    const [htmlImp, htmlPis, htmlHome] = await Promise.all([
      fetchTesto(fetchFn, URL_IMPIANTI, { headers: { "user-agent": UA }, timeoutMs: TIMEOUT_MS, fonte: "campofelice.it/impianti" }),
      fetchTesto(fetchFn, URL_PISTE, { headers: { "user-agent": UA }, timeoutMs: TIMEOUT_MS, fonte: "campofelice.it/piste" }).catch(() => ""),
      fetchTesto(fetchFn, URL_HOME, { headers: { "user-agent": UA }, timeoutMs: TIMEOUT_MS, fonte: "campofelice.it/home" }).catch(() => ""),
    ]);
    const parsedImp = parseImpiantiHtml(htmlImp);
    const piste = htmlPis ? parsePisteHtml(htmlPis) : [];
    const liveNews = htmlHome ? parseLiveNewsHtml(htmlHome, oraMs) : null;
    const combinato = combinaBollettinoELiveNews(parsedImp, piste, liveNews);
    const risultato = {
      ...combinato,
      aggiornatoIl: new Date(oraMs).toISOString(),
      fonte: URL_IMPIANTI,
      fontePiste: URL_PISTE,
      fonteLiveNews: URL_HOME,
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
        "cache-control": "public, max-age=180",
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
