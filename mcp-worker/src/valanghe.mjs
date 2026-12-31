/**
 * Bollettino valanghe Meteomont Carabinieri (GET /api/valanghe).
 * Fonte ufficiale: Servizio Meteomont Carabinieri (meteomont.carabinieri.it).
 * Cache 2 ore (edge + memoria), stale 24 ore. Fallback pulito senza inventare gradi.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { TIMEOUT_MS, UA } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_VALANGHE_MS = 2 * 60 * 60_000;
export const STALE_VALANGHE_MS = 24 * 60 * 60_000;
export const URL_BOLLETTINO_UFFICIALE = "https://meteomont.carabinieri.it/settori-montani";
export const API_METEOMONT_BASE = "https://servizimeteomont.csifa.carabinieri.it/api/meteomontweb/previsioni/getprevisionivalanghe/data";

export const SETTORE_PREDEFINITO = {
  zona: "campo-felice",
  codSett: "11",
  codSottoSett: "5",
  fallbackCodSottoSett: null,
  nomePredefinito: "Velino - Sirente",
};

export const SCALA_EAWS = {
  1: { it: "Debole", en: "Low", colore: "#ccff66", testoScuro: true },
  2: { it: "Moderato", en: "Moderate", colore: "#ffff00", testoScuro: true },
  3: { it: "Marcato", en: "Considerable", colore: "#ff9900", testoScuro: true },
  4: { it: "Forte", en: "High", colore: "#ff0000", testoScuro: false },
  5: { it: "Molto forte", en: "Very High", colore: "#ff0000", testoScuro: false, scacchiera: true },
};

function parseGrado(raw) {
  const n = Number(String(raw ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

function dataRomaIso(oraMs = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(oraMs));
  const get = (t) => parts.find((p) => p.type === t)?.value || "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function fallbackValanghe(oraMs = Date.now()) {
  return {
    zona: SETTORE_PREDEFINITO.zona,
    disponibile: false,
    estivo: false,
    grado: null,
    gradoMax: null,
    etichettaIt: null,
    etichettaEn: null,
    colore: null,
    settore: SETTORE_PREDEFINITO.nomePredefinito,
    dataRif: null,
    urlBollettino: URL_BOLLETTINO_UFFICIALE,
    fonte: "Meteomont Carabinieri",
    aggiornato: new Date(oraMs).toISOString(),
  };
}

export function estraiBollettinoValanghe(payload, cfg = SETTORE_PREDEFINITO, oraMs = Date.now()) {
  const lista = payload?.giorno0?.previsioneValanga;
  if (!Array.isArray(lista) || !lista.length) return fallbackValanghe(oraMs);

  let rec = lista.find((r) => String(r?.codSett) === String(cfg.codSett) && String(r?.codSottoSett) === String(cfg.codSottoSett));
  if (!rec && cfg.fallbackCodSottoSett) {
    rec = lista.find((r) => String(r?.codSett) === String(cfg.codSett) && String(r?.codSottoSett) === String(cfg.fallbackCodSottoSett));
  }
  if (!rec) return fallbackValanghe(oraMs);

  if (rec.estivo === true) {
    return { ...fallbackValanghe(oraMs), estivo: true, settore: rec.descSottoSett || cfg.nomePredefinito };
  }

  const g1 = parseGrado(rec.colorePericolo1);
  const g2 = parseGrado(rec.colorePericolo2);
  const grado = g1 ?? g2;
  if (!grado) return fallbackValanghe(oraMs);
  const gradoMax = g2 && g2 > grado ? g2 : grado;
  const info = SCALA_EAWS[gradoMax];
  const dataRif = typeof rec.dataRif === "string" && /^\d{4}-\d{2}-\d{2}/.test(rec.dataRif)
    ? rec.dataRif.slice(0, 10)
    : null;

  const num = (v) => {
    const n = Number(v);
    return v != null && v !== "" && Number.isFinite(n) ? n : null;
  };

  return {
    zona: cfg.zona,
    disponibile: true,
    estivo: false,
    grado,
    gradoMax,
    etichettaIt: info.it,
    etichettaEn: info.en,
    colore: info.colore,
    testoScuro: info.testoScuro,
    scacchiera: Boolean(info.scacchiera),
    settore: rec.descSottoSett || cfg.nomePredefinito,
    dataRif,
    hNeveCm: num(rec.hNeve),
    hNeveFrescaCm: num(rec.hNeveFresca),
    quotaNeveM: num(rec.quotaNeve),
    quotaN: rec.quotaN || null,
    quotaS: rec.quotaS || null,
    urlBollettino: URL_BOLLETTINO_UFFICIALE,
    fonte: "Meteomont Carabinieri",
    aggiornato: new Date(oraMs).toISOString(),
  };
}

let memoria = null;
let memoriaAt = 0;

export function resetCacheValanghe() {
  memoria = null;
  memoriaAt = 0;
}

async function scaricaGiorno(dataIso, fetchFn) {
  const url = `${API_METEOMONT_BASE}?data=${encodeURIComponent(dataIso + " 14:00:00")}`;
  const res = await fetchFn(url, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Meteomont HTTP ${res.status}`);
  return await res.json();
}

export async function rispostaValanghe({ fetchFn = fetch, cache, oraMs = Date.now() } = {}, cors = {}) {
  const headersBase = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=1800, s-maxage=7200",
    ...cors,
  };

  if (memoria && oraMs - memoriaAt < TTL_VALANGHE_MS) {
    return new Response(JSON.stringify(memoria), { status: 200, headers: headersBase });
  }

  const edgeKey = new Request(`${EDGE_ORIGIN}/api/valanghe/${SETTORE_PREDEFINITO.zona}`);
  const edge = await leggiEdge(edgeKey);
  if (edge) {
    try {
      const parsed = await edge.json();
      if (parsed && typeof parsed.disponibile === "boolean") {
        memoria = parsed;
        memoriaAt = oraMs;
        return new Response(JSON.stringify(parsed), { status: 200, headers: headersBase });
      }
    } catch {}
  }

  try {
    const oggi = dataRomaIso(oraMs);
    let dati = estraiBollettinoValanghe(await scaricaGiorno(oggi, fetchFn), SETTORE_PREDEFINITO, oraMs);
    if (!dati.disponibile && !dati.estivo) {
      const ieri = dataRomaIso(oraMs - 24 * 60 * 60_000);
      try {
        const dIeri = estraiBollettinoValanghe(await scaricaGiorno(ieri, fetchFn), SETTORE_PREDEFINITO, oraMs);
        if (dIeri.disponibile || dIeri.estivo) dati = dIeri;
      } catch {}
    }
    memoria = dati;
    memoriaAt = oraMs;
    const res = new Response(JSON.stringify(dati), { status: 200, headers: headersBase });
    await scriviEdge(edgeKey, res.clone());
    return res;
  } catch {
    if (memoria && oraMs - memoriaAt < STALE_VALANGHE_MS) {
      return new Response(JSON.stringify({ ...memoria, stale: true }), { status: 200, headers: headersBase });
    }
    const fb = fallbackValanghe(oraMs);
    return new Response(JSON.stringify(fb), {
      status: 200,
      headers: { ...headersBase, "cache-control": "public, max-age=300" },
    });
  }
}
