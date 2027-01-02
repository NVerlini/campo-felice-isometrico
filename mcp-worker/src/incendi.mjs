/**
 * Rischio incendi boschivi FWI (GET /api/incendi) da Copernicus EFFIS / GWIS.
 * Fonte ufficiale: Copernicus EFFIS, Fire Weather Index (CC BY 4.0).
 * Cache 4 ore (edge + memoria), stale 24 ore. Nessun valore inventato.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { TIMEOUT_MS, UA } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_INCENDI_MS = 4 * 60 * 60_000;
export const STALE_INCENDI_MS = 24 * 60 * 60_000;
export const ZONA_INCENDI = "campo-felice";
export const URL_EFFIS_FWI =
  "https://maps.effis.emergency.copernicus.eu/gwis?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo" +
  "&LAYERS=ecmwf.query&QUERY_LAYERS=ecmwf.query&STYLES=&INFO_FORMAT=text/html" +
  "&CRS=EPSG:4326&BBOX=42.19,13.43,42.25,13.49&WIDTH=100&HEIGHT=100&I=50&J=50";
export const FONTE_EFFIS = "Copernicus EFFIS, Fire Weather Index (CC BY 4.0)";
export const URL_PORTALE_EFFIS = "https://effis.jrc.ec.europa.eu/";

const CHIAVE_EDGE = EDGE_ORIGIN + "/__cache/incendi-v1";
const cacheMem = { dati: null, salvatoIl: 0 };

export function resetCacheIncendi() {
  cacheMem.dati = null;
  cacheMem.salvatoIl = 0;
}

export const FASCE_FWI = [
  { max: 5.2, classe: "molto-basso", it: "Molto basso", en: "Very Low", elevato: false },
  { max: 11.2, classe: "basso", it: "Basso", en: "Low", elevato: false },
  { max: 21.3, classe: "moderato", it: "Moderato", en: "Moderate", elevato: true },
  { max: 38.0, classe: "alto", it: "Alto", en: "High", elevato: true },
  { max: 50.0, classe: "molto-alto", it: "Molto alto", en: "Very High", elevato: true },
  { max: Infinity, classe: "estremo", it: "Estremo", en: "Extreme", elevato: true },
];

export function classificaFwi(valore) {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) return null;
  return FASCE_FWI.find((f) => valore < f.max) ?? FASCE_FWI.at(-1);
}

export function parsaFwiEffis(html, ora = new Date()) {
  if (typeof html !== "string" || !html) return null;
  const m = html.match(/Fire\s+Weather\s+Index\s*\(FWI\)<\/td>\s*<td[^>]*>\s*([0-9]+(?:[.,][0-9]+)?)/i);
  if (!m) return null;
  const valore = Number(m[1].replace(",", "."));
  const fascia = classificaFwi(valore);
  if (!fascia) return null;
  return {
    zona: ZONA_INCENDI,
    disponibile: true,
    valore: Math.round(valore * 10) / 10,
    classe: fascia.classe,
    etichettaIt: fascia.it,
    etichettaEn: fascia.en,
    elevato: fascia.elevato,
    data: ora.toISOString().slice(0, 10),
    fonte: FONTE_EFFIS,
    urlUfficiale: URL_PORTALE_EFFIS,
    aggiornato: ora.toISOString(),
  };
}

export function fallbackIncendi(ora = new Date()) {
  return {
    zona: ZONA_INCENDI,
    disponibile: false,
    valore: null,
    classe: null,
    etichettaIt: null,
    etichettaEn: null,
    elevato: false,
    data: null,
    fonte: FONTE_EFFIS,
    urlUfficiale: URL_PORTALE_EFFIS,
    aggiornato: ora.toISOString(),
  };
}

export async function caricaIncendi({ fetchFn = fetch, ora = new Date() } = {}) {
  const adesso = Date.now();
  if (cacheMem.dati && adesso - cacheMem.salvatoIl < TTL_INCENDI_MS) return cacheMem.dati;

  const edge = await leggiEdge(CHIAVE_EDGE, TTL_INCENDI_MS, (d) => d && typeof d.disponibile === "boolean");
  if (edge) {
    cacheMem.dati = edge;
    cacheMem.salvatoIl = adesso;
    return edge;
  }

  try {
    const res = await fetchFn(URL_EFFIS_FWI, {
      headers: { "user-agent": UA, accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error("EFFIS HTTP " + res.status);
    const html = await res.text();
    const dati = parsaFwiEffis(html, ora);
    if (!dati) throw new Error("FWI non trovato");
    cacheMem.dati = dati;
    cacheMem.salvatoIl = adesso;
    await scriviEdge(CHIAVE_EDGE, dati, TTL_INCENDI_MS / 1000);
    return dati;
  } catch {
    if (cacheMem.dati && adesso - cacheMem.salvatoIl < STALE_INCENDI_MS) return cacheMem.dati;
    const stale = await leggiEdge(CHIAVE_EDGE, STALE_INCENDI_MS, (d) => d && typeof d.disponibile === "boolean");
    if (stale) return stale;
    return fallbackIncendi(ora);
  }
}

export async function rispostaIncendi({ fetchFn = fetch } = {}, cors = {}) {
  const dati = await caricaIncendi({ fetchFn });
  const maxAge = dati.disponibile ? Math.round(TTL_INCENDI_MS / 1000) : 600;
  return new Response(JSON.stringify(dati), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${maxAge}, stale-while-revalidate=7200`,
      ...cors,
    },
  });
}
