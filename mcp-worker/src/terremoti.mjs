/**
 * Sismicità recente (GET /api/terremoti) dal servizio FDSN ufficiale INGV.
 * Fonte ufficiale: INGV, bollettino sismico (CC BY 4.0).
 * Cache 15 minuti (edge + memoria), stale 4 ore. Gestisce HTTP 204 (nessun evento).
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { TIMEOUT_MS, UA } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_TERREMOTI_MS = 15 * 60_000;
export const STALE_TERREMOTI_MS = 4 * 60 * 60_000;
export const CENTRO_SISMA = { zona: "campo-felice", lat: 42.2129, lon: 13.4582, raggioKm: 30, giorni: 7, minMagnitudo: 2 };
export const FONTE_INGV = "INGV, bollettino sismico (CC BY 4.0)";
export const URL_INGV = "https://terremoti.ingv.it/";

const CHIAVE_EDGE = EDGE_ORIGIN + "/__cache/terremoti-v1";
const cacheMem = { dati: null, salvatoIl: 0 };

export function resetCacheTerremoti() {
  cacheMem.dati = null;
  cacheMem.salvatoIl = 0;
}

export function urlQueryIngv(ora = new Date(), cfg = CENTRO_SISMA) {
  const inizio = new Date(ora.getTime() - cfg.giorni * 86_400_000).toISOString().slice(0, 19);
  return (
    "https://webservices.ingv.it/fdsnws/event/1/query?format=geojson" +
    "&minmagnitude=" + cfg.minMagnitudo +
    "&lat=" + cfg.lat +
    "&lon=" + cfg.lon +
    "&maxradiuskm=" + cfg.raggioKm +
    "&starttime=" + inizio +
    "&orderby=time&limit=10"
  );
}

export function formattaDataOraRoma(iso) {
  if (!iso || typeof iso !== "string") return null;
  const norm = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z";
  const d = new Date(norm);
  if (Number.isNaN(d.getTime())) return null;
  const p = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("day")}/${g("month")}/${g("year")} ${g("hour")}:${g("minute")}`;
}

export function parsaGeojsonIngv(geojson) {
  const feats = geojson?.features;
  if (!Array.isArray(feats)) return [];
  const out = [];
  for (const f of feats) {
    const p = f?.properties;
    if (!p || typeof p.mag !== "number" || !Number.isFinite(p.mag)) continue;
    const dataOra = formattaDataOraRoma(p.time);
    if (!dataOra) continue;
    const coords = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : [];
    const prof = typeof coords[2] === "number" && Number.isFinite(coords[2]) ? Math.round(coords[2] * 10) / 10 : null;
    const id = p.eventId != null ? String(p.eventId) : null;
    out.push({
      id,
      dataOra,
      magnitudo: Math.round(p.mag * 10) / 10,
      tipoMag: typeof p.magType === "string" && p.magType.trim() ? p.magType.trim() : "M",
      profonditaKm: prof,
      luogo: typeof p.place === "string" && p.place.trim() ? p.place.trim() : null,
      url: id ? "https://terremoti.ingv.it/event/" + id : URL_INGV,
    });
  }
  return out;
}

function rispostaVuota(disponibile, ora = new Date()) {
  return {
    zona: CENTRO_SISMA.zona,
    disponibile,
    raggioKm: CENTRO_SISMA.raggioKm,
    giorni: CENTRO_SISMA.giorni,
    minMagnitudo: CENTRO_SISMA.minMagnitudo,
    eventi: [],
    fonte: FONTE_INGV,
    urlUfficiale: URL_INGV,
    aggiornato: ora.toISOString(),
  };
}

export async function caricaTerremoti({ fetchFn = fetch, ora = new Date() } = {}) {
  const adesso = Date.now();
  if (cacheMem.dati && adesso - cacheMem.salvatoIl < TTL_TERREMOTI_MS) return cacheMem.dati;

  const edge = await leggiEdge(CHIAVE_EDGE, TTL_TERREMOTI_MS, (d) => d && typeof d.disponibile === "boolean");
  if (edge) {
    cacheMem.dati = edge;
    cacheMem.salvatoIl = adesso;
    return edge;
  }

  try {
    const res = await fetchFn(urlQueryIngv(ora), {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let eventi = [];
    if (res.status === 204) {
      eventi = [];
    } else if (res.ok) {
      const geojson = await res.json();
      eventi = parsaGeojsonIngv(geojson);
    } else {
      throw new Error("INGV HTTP " + res.status);
    }
    const dati = { ...rispostaVuota(true, ora), eventi };
    cacheMem.dati = dati;
    cacheMem.salvatoIl = adesso;
    await scriviEdge(CHIAVE_EDGE, dati, TTL_TERREMOTI_MS / 1000);
    return dati;
  } catch {
    if (cacheMem.dati && adesso - cacheMem.salvatoIl < STALE_TERREMOTI_MS) return cacheMem.dati;
    const stale = await leggiEdge(CHIAVE_EDGE, STALE_TERREMOTI_MS, (d) => d && typeof d.disponibile === "boolean");
    if (stale) return stale;
    return rispostaVuota(false, ora);
  }
}

export async function rispostaTerremoti({ fetchFn = fetch } = {}, cors = {}) {
  const dati = await caricaTerremoti({ fetchFn });
  const maxAge = dati.disponibile ? Math.round(TTL_TERREMOTI_MS / 1000) : 300;
  return new Response(JSON.stringify(dati), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${maxAge}, stale-while-revalidate=3600`,
      ...cors,
    },
  });
}
