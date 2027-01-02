/**
 * Cloudflare Worker per Campo Felice Isometrico (API live + MCP Streamable HTTP in sola lettura).
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { SITO, SERVER_INFO, PROTOCOLLI, PROTOCOLLO_DEFAULT } from "./config.mjs";
import { TOOLS, creaTools, ErroreParametri } from "./tools.mjs";
import { creaCache, ErroreUpstream } from "./upstream.mjs";
import { rispostaImpianti } from "./impianti.mjs";
import { rispostaWebcam, rispostaWebcamImg } from "./webcam.mjs";
import { rispostaNeve } from "./neve.mjs";
import { rispostaClima } from "./clima.mjs";
import { rispostaValanghe } from "./valanghe.mjs";
import { rispostaAllerte } from "./allerte.mjs";
import { rispostaTerremoti } from "./terremoti.mjs";
import { rispostaIncendi } from "./incendi.mjs";
import { rispostaCarburanti } from "./carburanti.mjs";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};

export const SICUREZZA = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "geolocation=(), camera=(), microphone=()",
  "x-frame-options": "DENY",
};

export const MAX_CORPO_BYTE = 64 * 1024;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...CORS } });
const errRpc = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function conSicurezza(res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(SICUREZZA)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

async function leggiCorpoLimitato(request, max) {
  const dichiarato = Number(request.headers.get("content-length"));
  if (Number.isFinite(dichiarato) && dichiarato > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const pezzi = [];
  let totale = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totale += value.byteLength;
    if (totale > max) { try { await reader.cancel(); } catch {} return null; }
    pezzi.push(value);
  }
  const buf = new Uint8Array(totale);
  let off = 0;
  for (const p of pezzi) { buf.set(p, off); off += p.byteLength; }
  return new TextDecoder().decode(buf);
}

export function metadati() {
  return {
    nome: SERVER_INFO.name,
    versione: SERVER_INFO.version,
    protocollo: "MCP Streamable HTTP",
    protocolVersion: PROTOCOLLO_DEFAULT,
    endpoint: "/mcp",
    sola_lettura: true,
    tools: TOOLS.map((t) => t.name),
    mappa: SITO,
    llms: SITO + "llms.txt",
    catalogo: SITO + "dati/agenti.json",
    api: {
      impianti: "/api/impianti",
      webcam: "/api/webcam",
      neve: "/api/neve",
      clima: "/api/clima",
      valanghe: "/api/valanghe",
      allerte: "/api/allerte",
      terremoti: "/api/terremoti",
      incendi: "/api/incendi",
      carburanti: "/api/carburanti",
    },
  };
}

export function creaServer({ fetchFn = (...a) => fetch(...a), base = SITO, cache = creaCache() } = {}) {
  const tools = creaTools({ fetchFn, cache, base });

  async function gestisci(msg) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return errRpc(msg?.id, -32600, "Richiesta JSON-RPC non valida");
    }
    if (!("id" in msg)) return null;
    const { id, method, params } = msg;
    switch (method) {
      case "initialize": {
        const chiesto = params?.protocolVersion;
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: PROTOCOLLI.includes(chiesto) ? chiesto : PROTOCOLLO_DEFAULT,
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
            instructions: "Server in sola lettura di Campo Felice Isometrico (Rocca di Cambio, AQ, Abruzzo — Parco Sirente-Velino): luoghi, sentieri CAI con metriche DEM, meteo piana e quota, bollettino live impianti/piste, 11 webcam ufficiali, neve satellitare e clima storico ERA5. Mappa: " + SITO,
          },
        };
      }
      case "ping": return { jsonrpc: "2.0", id, result: {} };
      case "tools/list": return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
      case "tools/call": {
        const nome = params?.name;
        if (typeof nome !== "string" || !TOOLS.some((t) => t.name === nome)) return errRpc(id, -32602, `Tool sconosciuto: ${nome}`);
        try {
          const dati = await tools.chiama(nome, params.arguments);
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(dati, null, 2) }], structuredContent: dati, isError: false } };
        } catch (e) {
          if (e instanceof ErroreParametri) return errRpc(id, -32602, "Parametri non validi: " + e.message);
          const msgE = e instanceof ErroreUpstream ? e.message + ". Fonte live temporaneamente non disponibile, riprova tra poco." : "Errore interno durante l'esecuzione del tool";
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: msgE }], isError: true } };
        }
      }
      default: return errRpc(id, -32601, `Metodo non supportato: ${method}`);
    }
  }

  async function gestisciGetApi(request, fn) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { allow: "GET, HEAD, OPTIONS", ...CORS } });
    }
    const r = await fn();
    return request.method === "HEAD" ? new Response(null, { status: r.status, headers: r.headers }) : r;
  }

  async function instrada(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json(url.pathname === "/health" ? { stato: "ok", ...metadati() } : metadati());
    }
    if (url.pathname === "/api/impianti" || url.pathname === "/api/impianti/") {
      return gestisciGetApi(request, () => rispostaImpianti({ fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/webcam" || url.pathname === "/api/webcam/") {
      return gestisciGetApi(request, () => rispostaWebcam(CORS));
    }
    if (url.pathname.startsWith("/api/webcam/img/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/webcam/img/".length)).replace(/\/+$/, "");
      return gestisciGetApi(request, () => rispostaWebcamImg(id, { fetchFn }, CORS));
    }
    if (url.pathname === "/api/neve" || url.pathname === "/api/neve/") {
      return gestisciGetApi(request, () => rispostaNeve({ fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/clima" || url.pathname === "/api/clima/") {
      return gestisciGetApi(request, () => rispostaClima({ fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/valanghe" || url.pathname === "/api/valanghe/") {
      return gestisciGetApi(request, () => rispostaValanghe({ fetchFn, cache }, CORS));
    }
    if (url.pathname === "/api/allerte" || url.pathname === "/api/allerte/") {
      return gestisciGetApi(request, () => rispostaAllerte({ fetchFn }, CORS));
    }
    if (url.pathname === "/api/terremoti" || url.pathname === "/api/terremoti/") {
      return gestisciGetApi(request, () => rispostaTerremoti({ fetchFn }, CORS));
    }
    if (url.pathname === "/api/incendi" || url.pathname === "/api/incendi/") {
      return gestisciGetApi(request, () => rispostaIncendi({ fetchFn }, CORS));
    }
    if (url.pathname === "/api/carburanti" || url.pathname === "/api/carburanti/") {
      return gestisciGetApi(request, () => rispostaCarburanti({ fetchFn }, CORS));
    }
    if (url.pathname === "/mcp") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
      const testo = await leggiCorpoLimitato(request, MAX_CORPO_BYTE);
      if (testo === null) return json({ ...errRpc(null, -32600, "Richiesta troppo grande (massimo 64 KiB)"), errore: "Richiesta troppo grande" }, 413);
      let corpo;
      try { corpo = JSON.parse(testo); } catch { return json(errRpc(null, -32700, "JSON non valido"), 400); }
      if (Array.isArray(corpo)) {
        if (!corpo.length) return json(errRpc(null, -32600, "Batch vuoto"), 400);
        const ris = (await Promise.all(corpo.map(gestisci))).filter(Boolean);
        return ris.length ? json(ris) : new Response(null, { status: 202, headers: CORS });
      }
      const ris = await gestisci(corpo);
      return ris ? json(ris) : new Response(null, { status: 202, headers: CORS });
    }
    return json({ errore: "Percorso non trovato", endpoint: "/mcp" }, 404);
  }

  return async (request) => conSicurezza(await instrada(request));
}

const cacheGlobale = creaCache();
let serverPredefinito = null;

export default {
  async fetch(request, env) {
    const base = env?.DATI_BASE || SITO;
    if (!serverPredefinito || serverPredefinito.base !== base) {
      serverPredefinito = { base, handler: creaServer({ base, cache: cacheGlobale }) };
    }
    return serverPredefinito.handler(request);
  },
};
