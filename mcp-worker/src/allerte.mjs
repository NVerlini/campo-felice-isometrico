/**
 * Allerte meteo ufficiali (GET /api/allerte) dal feed CAP/Atom MeteoAlarm Italia.
 * Fonte ufficiale: MeteoAlarm / Dipartimento della Protezione Civile (CC BY 4.0).
 * Cache 20 minuti (edge + memoria), stale 6 ore. Nessuna allerta inventata.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { TIMEOUT_MS, UA } from "./config.mjs";
import { EDGE_ORIGIN, leggiEdge, scriviEdge } from "./edge-cache.mjs";

export const FEED_METEOALARM_IT = "https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-italy";
export const TTL_ALLERTE_MS = 20 * 60_000;
export const STALE_ALLERTE_MS = 6 * 60 * 60_000;
export const REGIONE_PREDEFINITA = "Abruzzo";
export const EMMA_ID_PREDEFINITO = "IT013";
export const URL_METEOALARM_ZONA = "https://meteoalarm.org?geocode=EMMA_ID:" + EMMA_ID_PREDEFINITO;
export const FONTE_ALLERTE = "MeteoAlarm / Dipartimento della Protezione Civile (CC BY 4.0)";

const CHIAVE_EDGE = EDGE_ORIGIN + "/__cache/allerte-v1";
const cacheMem = { dati: null, salvatoIl: 0 };

export function resetCacheAllerte() {
  cacheMem.dati = null;
  cacheMem.salvatoIl = 0;
}

const LIVELLO_MAP = {
  moderate: { it: "giallo", en: "yellow", rango: 1 },
  severe: { it: "arancione", en: "orange", rango: 2 },
  extreme: { it: "rosso", en: "red", rango: 3 },
};

const FENOMENI = [
  [/wind/i, "Vento", "Wind"],
  [/rain/i, "Pioggia", "Rain"],
  [/snow|ice/i, "Neve e ghiaccio", "Snow & Ice"],
  [/thunderstorm/i, "Temporali", "Thunderstorms"],
  [/high.?temp/i, "Caldo intenso", "High Temperature"],
  [/low.?temp/i, "Gelo", "Low Temperature"],
  [/fog/i, "Nebbia", "Fog"],
  [/avalanche/i, "Valanghe", "Avalanches"],
  [/fire|forest/i, "Incendi", "Wildfire"],
  [/flood|hydro/i, "Criticità idraulica", "Flooding"],
  [/coastal/i, "Mareggiate", "Coastal Event"],
];

function decodificaXml(s) {
  return String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function tagXml(blocco, nome) {
  const m = blocco.match(new RegExp("<" + nome + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + nome + ">", "i"));
  return m ? decodificaXml(m[1]) : "";
}

export function formattaOraRomaBreve(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("day")}/${g("month")} ${g("hour")}:${g("minute")}`;
}

function classificaLivello(severity, eventTxt) {
  const sev = String(severity || "").toLowerCase();
  if (LIVELLO_MAP[sev]) return LIVELLO_MAP[sev];
  if (/red/i.test(eventTxt)) return LIVELLO_MAP.extreme;
  if (/orange/i.test(eventTxt)) return LIVELLO_MAP.severe;
  if (/yellow/i.test(eventTxt)) return LIVELLO_MAP.moderate;
  return null;
}

function classificaFenomeno(eventTxt) {
  for (const [re, it, en] of FENOMENI) {
    if (re.test(eventTxt)) return { it, en };
  }
  return { it: "Allerta meteo", en: "Weather warning" };
}

export function parsaFeedAllerte(xml, { regione = REGIONE_PREDEFINITA, emmaId = EMMA_ID_PREDEFINITO, ora = new Date() } = {}) {
  if (typeof xml !== "string" || !xml.includes("<feed")) return null;
  const oraMs = ora.getTime();
  const regLow = regione.toLowerCase();
  const emmaUp = emmaId.toUpperCase();
  const attive = [];
  const viste = new Set();

  for (const m of xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) {
    const e = m[1];
    const area = tagXml(e, "cap:areaDesc");
    const linkM = e.match(/<link[^>]*href="([^"]+)"/i);
    const link = linkM ? decodificaXml(linkM[1]) : URL_METEOALARM_ZONA;
    const matchArea = area.toLowerCase().includes(regLow) || link.toUpperCase().includes(emmaUp) || e.toUpperCase().includes(emmaUp);
    if (!matchArea) continue;

    const status = tagXml(e, "cap:status");
    if (status && status.toLowerCase() !== "actual") continue;
    const msgType = tagXml(e, "cap:msgType");
    if (msgType && msgType.toLowerCase() === "cancel") continue;

    const expires = tagXml(e, "cap:expires");
    const expMs = Date.parse(expires);
    if (Number.isFinite(expMs) && expMs < oraMs) continue;

    const onset = tagXml(e, "cap:onset") || tagXml(e, "cap:effective");
    const ev = tagXml(e, "cap:event") || tagXml(e, "title");
    const sev = tagXml(e, "cap:severity");
    const liv = classificaLivello(sev, ev);
    if (!liv) continue;

    const fen = classificaFenomeno(ev);
    const chiave = `${liv.it}|${fen.it}|${onset}|${expires}`;
    if (viste.has(chiave)) continue;
    viste.add(chiave);

    attive.push({
      livello: liv.it,
      livelloEn: liv.en,
      rango: liv.rango,
      fenomeno: fen.it,
      fenomenoEn: fen.en,
      evento: ev,
      inizioIso: onset || null,
      fineIso: expires || null,
      inizio: formattaOraRomaBreve(onset),
      fine: formattaOraRomaBreve(expires),
      url: link || URL_METEOALARM_ZONA,
    });
  }

  attive.sort((a, b) => b.rango - a.rango || String(a.inizioIso || "").localeCompare(String(b.inizioIso || "")));
  const livelloMax = attive.length ? attive[0].livello : null;
  const livelloMaxEn = attive.length ? attive[0].livelloEn : null;

  return {
    regione,
    disponibile: true,
    attive: attive.map(({ rango, ...rest }) => rest),
    livelloMax,
    livelloMaxEn,
    fonte: FONTE_ALLERTE,
    urlUfficiale: URL_METEOALARM_ZONA,
    aggiornato: ora.toISOString(),
  };
}

export function fallbackAllerte(regione = REGIONE_PREDEFINITA) {
  return {
    regione,
    disponibile: false,
    attive: [],
    livelloMax: null,
    livelloMaxEn: null,
    fonte: FONTE_ALLERTE,
    urlUfficiale: URL_METEOALARM_ZONA,
    aggiornato: new Date().toISOString(),
  };
}

export async function caricaAllerte({ fetchFn = fetch, ora = new Date() } = {}) {
  const adesso = Date.now();
  if (cacheMem.dati && adesso - cacheMem.salvatoIl < TTL_ALLERTE_MS) return cacheMem.dati;

  const edge = await leggiEdge(CHIAVE_EDGE, TTL_ALLERTE_MS, (d) => d && typeof d.disponibile === "boolean");
  if (edge) {
    cacheMem.dati = edge;
    cacheMem.salvatoIl = adesso;
    return edge;
  }

  try {
    const res = await fetchFn(FEED_METEOALARM_IT, {
      headers: { "user-agent": UA, accept: "*/*" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error("MeteoAlarm HTTP " + res.status);
    const xml = await res.text();
    const dati = parsaFeedAllerte(xml, { ora });
    if (!dati) throw new Error("Feed MeteoAlarm non valido");
    cacheMem.dati = dati;
    cacheMem.salvatoIl = adesso;
    await scriviEdge(CHIAVE_EDGE, dati, TTL_ALLERTE_MS / 1000);
    return dati;
  } catch {
    if (cacheMem.dati && adesso - cacheMem.salvatoIl < STALE_ALLERTE_MS) return cacheMem.dati;
    const stale = await leggiEdge(CHIAVE_EDGE, STALE_ALLERTE_MS, (d) => d && typeof d.disponibile === "boolean");
    if (stale) return stale;
    return fallbackAllerte();
  }
}

export async function rispostaAllerte({ fetchFn = fetch } = {}, cors = {}) {
  const dati = await caricaAllerte({ fetchFn });
  const maxAge = dati.disponibile ? Math.round(TTL_ALLERTE_MS / 1000) : 300;
  return new Response(JSON.stringify(dati), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${maxAge}, stale-while-revalidate=3600`,
      ...cors,
    },
  });
}
