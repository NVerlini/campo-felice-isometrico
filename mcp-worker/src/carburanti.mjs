/**
 * Prezzi carburanti nei dintorni (GET /api/carburanti) dall'API JSON ufficiale MIMIT Osservaprezzi.
 * Fonte ufficiale: MIMIT, Osservaprezzi Carburanti (IODL 2.0).
 * Cache 6 ore (edge + memoria), stale 24 ore. Leggero e adatto ai limiti Cloudflare Workers.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { TIMEOUT_MS, UA } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_CARBURANTI_MS = 6 * 60 * 60_000;
export const STALE_CARBURANTI_MS = 24 * 60 * 60_000;
export const API_MIMIT_ZONA = "https://carburanti.mise.gov.it/ospzApi/search/zone";
export const CENTRO_CARBURANTI = { zona: "campo-felice", lat: 42.2129, lon: 13.4582, raggioKm: 15 };
export const FONTE_MIMIT = "MIMIT, Osservaprezzi Carburanti (IODL 2.0)";
export const URL_MIMIT = "https://carburanti.mise.gov.it/";

const CHIAVE_EDGE = EDGE_ORIGIN + "/__cache/carburanti-v1";
const cacheMem = { dati: null, salvatoIl: 0 };

export function resetCacheCarburanti() {
  cacheMem.dati = null;
  cacheMem.salvatoIl = 0;
}

function titoloPulito(s) {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s\-'.(])([a-zàèéìòù])/g, (_, a, b) => a + b.toUpperCase());
}

function scegliPrezzo(fuels, tipo) {
  const candidati = (fuels || []).filter((f) => {
    const n = String(f?.name || "").trim().toLowerCase();
    return (n === tipo || n.startsWith(tipo + " ")) && typeof f?.price === "number" && Number.isFinite(f.price) && f.price > 0;
  });
  if (!candidati.length) return null;
  const self = candidati.filter((f) => f.isSelf === true).sort((a, b) => a.price - b.price);
  const scelto = self.length ? self[0] : candidati.sort((a, b) => a.price - b.price)[0];
  return { prezzo: Math.round(scelto.price * 1000) / 1000, self: Boolean(scelto.isSelf) };
}

export function parsaRispostaMimit(json, ora = new Date(), maxImpianti = 5) {
  const rows = json?.results;
  if (!Array.isArray(rows)) return null;
  const impianti = [];
  for (const r of rows) {
    const benzina = scegliPrezzo(r?.fuels, "benzina");
    const gasolio = scegliPrezzo(r?.fuels, "gasolio");
    if (!benzina && !gasolio) continue;
    const dist = Number(r?.distance);
    const brandRaw = String(r?.brand || "").trim();
    const bandiera = brandRaw && !/^pompebianche$/i.test(brandRaw) ? brandRaw : "";
    const nome = titoloPulito(r?.name || bandiera || "Distributore");
    const aggiornato = typeof r?.insertDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.insertDate) ? r.insertDate.slice(0, 10) : null;
    impianti.push({
      id: r?.id != null ? String(r.id) : null,
      nome,
      bandiera: bandiera ? titoloPulito(bandiera) : null,
      distanzaKm: Number.isFinite(dist) ? Math.round(dist * 10) / 10 : null,
      benzina,
      gasolio,
      aggiornato,
    });
  }
  impianti.sort((a, b) => (a.distanzaKm ?? 999) - (b.distanzaKm ?? 999));
  return {
    zona: CENTRO_CARBURANTI.zona,
    disponibile: true,
    raggioKm: CENTRO_CARBURANTI.raggioKm,
    impianti: impianti.slice(0, maxImpianti),
    fonte: FONTE_MIMIT,
    urlUfficiale: URL_MIMIT,
    aggiornato: ora.toISOString(),
  };
}

export function fallbackCarburanti(ora = new Date()) {
  return {
    zona: CENTRO_CARBURANTI.zona,
    disponibile: false,
    raggioKm: CENTRO_CARBURANTI.raggioKm,
    impianti: [],
    fonte: FONTE_MIMIT,
    urlUfficiale: URL_MIMIT,
    aggiornato: ora.toISOString(),
  };
}

export async function caricaCarburanti({ fetchFn = fetch, ora = new Date() } = {}) {
  const adesso = Date.now();
  if (cacheMem.dati && adesso - cacheMem.salvatoIl < TTL_CARBURANTI_MS) return cacheMem.dati;

  const edge = await leggiEdge(CHIAVE_EDGE, TTL_CARBURANTI_MS, (d) => d && typeof d.disponibile === "boolean");
  if (edge) {
    cacheMem.dati = edge;
    cacheMem.salvatoIl = adesso;
    return edge;
  }

  try {
    const res = await fetchFn(API_MIMIT_ZONA, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": UA, accept: "application/json" },
      body: JSON.stringify({
        points: [{ lat: CENTRO_CARBURANTI.lat, lng: CENTRO_CARBURANTI.lon }],
        radius: CENTRO_CARBURANTI.raggioKm,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error("MIMIT HTTP " + res.status);
    const json = await res.json();
    const dati = parsaRispostaMimit(json, ora);
    if (!dati) throw new Error("Risposta MIMIT non valida");
    cacheMem.dati = dati;
    cacheMem.salvatoIl = adesso;
    await scriviEdge(CHIAVE_EDGE, dati, TTL_CARBURANTI_MS / 1000);
    return dati;
  } catch {
    if (cacheMem.dati && adesso - cacheMem.salvatoIl < STALE_CARBURANTI_MS) return cacheMem.dati;
    const stale = await leggiEdge(CHIAVE_EDGE, STALE_CARBURANTI_MS, (d) => d && typeof d.disponibile === "boolean");
    if (stale) return stale;
    return fallbackCarburanti(ora);
  }
}

export async function rispostaCarburanti({ fetchFn = fetch } = {}, cors = {}) {
  const dati = await caricaCarburanti({ fetchFn });
  const maxAge = dati.disponibile ? Math.round(TTL_CARBURANTI_MS / 1000) : 900;
  return new Response(JSON.stringify(dati), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${maxAge}, stale-while-revalidate=7200`,
      ...cors,
    },
  });
}
