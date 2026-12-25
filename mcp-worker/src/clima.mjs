/**
 * Clima storico ERA5 degli ultimi 12 mesi completi per Campo Felice (GET /api/clima).
 * Fonte: Open-Meteo Archive / ERA5 (CC BY 4.0). Cache 24 ore (edge + memoria), stale 7 giorni.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { CAMPO_FELICE, TIMEOUT_MS, UA } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const TTL_CLIMA_MS = 24 * 60 * 60_000;
export const STALE_CLIMA_MS = 7 * 24 * 60 * 60_000;
export const MESI_BREVI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

export function intervalloUltimi12Mesi(oraMs = Date.now()) {
  const oggi = new Date(oraMs);
  const fine = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth(), 0));
  const inizio = new Date(Date.UTC(fine.getUTCFullYear(), fine.getUTCMonth() - 11, 1));
  return {
    inizio: inizio.toISOString().slice(0, 10),
    fine: fine.toISOString().slice(0, 10),
  };
}

export function aggregaClima12Mesi(archivio, intervallo, oraMs = Date.now()) {
  const d = archivio?.daily;
  if (!d || !Array.isArray(d.time) || !Array.isArray(d.temperature_2m_min) || !Array.isArray(d.temperature_2m_max) || !Array.isArray(d.precipitation_sum)) {
    return null;
  }
  const perMese = new Map();
  for (let i = 0; i < d.time.length; i++) {
    const t = String(d.time[i] ?? "");
    const m = t.match(/^(\d{4})-(\d{2})-/);
    if (!m) continue;
    const chiave = m[1] + "-" + m[2];
    const meseNum = Number(m[2]);
    if (meseNum < 1 || meseNum > 12) continue;
    if (!perMese.has(chiave)) {
      perMese.set(chiave, { annoMese: chiave, meseNum, tmeanS: 0, tmeanN: 0, tminS: 0, tminN: 0, tmaxS: 0, tmaxN: 0, pioggia: 0, pioggiaN: 0, neve: 0, neveN: 0 });
    }
    const b = perMese.get(chiave);
    const tm = d.temperature_2m_mean?.[i];
    const tmin = d.temperature_2m_min[i];
    const tmax = d.temperature_2m_max[i];
    const pr = d.precipitation_sum[i];
    const sn = d.snowfall_sum?.[i];
    if (typeof tm === "number" && Number.isFinite(tm)) { b.tmeanS += tm; b.tmeanN++; }
    if (typeof tmin === "number" && Number.isFinite(tmin)) { b.tminS += tmin; b.tminN++; }
    if (typeof tmax === "number" && Number.isFinite(tmax)) { b.tmaxS += tmax; b.tmaxN++; }
    if (typeof pr === "number" && Number.isFinite(pr) && pr >= 0) { b.pioggia += pr; b.pioggiaN++; }
    if (typeof sn === "number" && Number.isFinite(sn) && sn >= 0) { b.neve += sn; b.neveN++; }
  }
  const arr = [...perMese.values()].sort((a, b) => a.annoMese.localeCompare(b.annoMese));
  const mesi = arr.map((b) => {
    const tempMinC = b.tminN ? +(b.tminS / b.tminN).toFixed(1) : null;
    const tempMaxC = b.tmaxN ? +(b.tmaxS / b.tmaxN).toFixed(1) : null;
    const tempMediaC = b.tmeanN
      ? +(b.tmeanS / b.tmeanN).toFixed(1)
      : (tempMinC != null && tempMaxC != null ? +((tempMinC + tempMaxC) / 2).toFixed(1) : null);
    return {
      annoMese: b.annoMese,
      mese: MESI_BREVI[b.meseNum - 1],
      meseNum: b.meseNum,
      tempMediaC,
      tempMinC,
      tempMaxC,
      pioggiaMm: b.pioggiaN ? Math.round(b.pioggia) : null,
      neveCm: b.neveN ? Math.round(b.neve) : 0,
    };
  }).filter((m) => m.tempMinC != null && m.tempMaxC != null);
  if (!mesi.length) return null;

  const media = (k) => +(mesi.reduce((s, m) => s + m[k], 0) / mesi.length).toFixed(1);
  const pioggiaTotaleMm = mesi.reduce((s, m) => s + (m.pioggiaMm ?? 0), 0);
  const neveTotaleCm = mesi.reduce((s, m) => s + (m.neveCm ?? 0), 0);
  const caldo = [...mesi].sort((a, b) => b.tempMaxC - a.tempMaxC)[0];
  const freddo = [...mesi].sort((a, b) => a.tempMinC - b.tempMinC)[0];

  return {
    zona: CAMPO_FELICE.id,
    nome: CAMPO_FELICE.nome,
    quotaM: CAMPO_FELICE.piana.quotaM,
    periodo: { inizio: intervallo.inizio, fine: intervallo.fine },
    fonte: "Open-Meteo · ERA5",
    licenza: "CC BY 4.0",
    aggiornato: new Date(oraMs).toISOString(),
    riepilogoAnnuale: {
      tempMediaC: media("tempMediaC"),
      tempMinC: media("tempMinC"),
      tempMaxC: media("tempMaxC"),
      pioggiaTotaleMm,
      neveTotaleCm,
      mesePiuCaldo: { mese: caldo.mese, annoMese: caldo.annoMese, tempMaxC: caldo.tempMaxC },
      mesePiuFreddo: { mese: freddo.mese, annoMese: freddo.annoMese, tempMinC: freddo.tempMinC },
    },
    mesi,
  };
}

const mem = { dati: null, salvatoIl: 0 };

export async function ottieniClima({ fetchFn = (...a) => fetch(...a), oraMs = Date.now() } = {}) {
  if (mem.dati && oraMs - mem.salvatoIl < TTL_CLIMA_MS) return mem.dati;
  const edgeKey = EDGE_ORIGIN + "/_cache/clima-cf-v1";
  const daEdge = await leggiEdge(edgeKey, TTL_CLIMA_MS);
  if (daEdge) {
    mem.dati = daEdge;
    mem.salvatoIl = oraMs;
    return daEdge;
  }

  const intervallo = intervalloUltimi12Mesi(oraMs);
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${CAMPO_FELICE.piana.lat}&longitude=${CAMPO_FELICE.piana.lon}&start_date=${intervallo.inizio}&end_date=${intervallo.fine}&daily=temperature_2m_mean,temperature_2m_min,temperature_2m_max,precipitation_sum,snowfall_sum&timezone=Europe%2FRome`;
  try {
    const r = await fetchFn(url, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`Open-Meteo Archive HTTP ${r.status}`);
    const raw = await r.json();
    const dati = aggregaClima12Mesi(raw, intervallo, oraMs);
    if (!dati) throw new Error("Dati ERA5 incompleti");
    mem.dati = dati;
    mem.salvatoIl = oraMs;
    await scriviEdge(edgeKey, dati, TTL_CLIMA_MS / 1000);
    return dati;
  } catch (err) {
    if (mem.dati && oraMs - mem.salvatoIl < STALE_CLIMA_MS) return { ...mem.dati, stale: true };
    const staleEdge = await leggiEdge(edgeKey, STALE_CLIMA_MS);
    if (staleEdge) return { ...staleEdge, stale: true };
    throw err;
  }
}

export async function rispostaClima(ctx, cors) {
  try {
    const dati = await ottieniClima(ctx);
    return new Response(JSON.stringify(dati), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", ...cors },
    });
  } catch (err) {
    return new Response(JSON.stringify({ errore: "Clima ERA5 temporaneamente non disponibile", dettaglio: err?.message }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
    });
  }
}
