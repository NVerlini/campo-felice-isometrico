import { TIMEOUT_MS } from "./config.mjs";

export class ErroreUpstream extends Error {
  constructor(msg, fonte) { super(msg); this.name = "ErroreUpstream"; this.fonte = fonte; }
}

export function creaCache(ora = () => Date.now()) {
  const m = new Map();
  return {
    async ottieni(chiave, ttl, carica) {
      const v = m.get(chiave);
      if (v && v.scade > ora()) return v.valore;
      const valore = await carica();
      m.set(chiave, { valore, scade: ora() + ttl });
      if (m.size > 100) m.delete(m.keys().next().value);
      return valore;
    },
    svuota() { m.clear(); },
  };
}

export async function fetchJson(fetchFn, url, { headers = {}, timeoutMs = TIMEOUT_MS, fonte = url } = {}) {
  let r;
  try {
    r = await fetchFn(url, { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const timeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    throw new ErroreUpstream(timeout ? `Timeout (${timeoutMs} ms) contattando ${fonte}` : `${fonte} non raggiungibile`, fonte);
  }
  if (!r.ok) throw new ErroreUpstream(`${fonte} ha risposto HTTP ${r.status}`, fonte);
  try { return await r.json(); } catch { throw new ErroreUpstream(`${fonte}: risposta non JSON`, fonte); }
}

export async function fetchTesto(fetchFn, url, { headers = {}, timeoutMs = TIMEOUT_MS, fonte = url } = {}) {
  let r;
  try {
    r = await fetchFn(url, { headers: { accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const timeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    throw new ErroreUpstream(timeout ? `Timeout (${timeoutMs} ms) contattando ${fonte}` : `${fonte} non raggiungibile`, fonte);
  }
  if (!r.ok) throw new ErroreUpstream(`${fonte} ha risposto HTTP ${r.status}`, fonte);
  return await r.text();
}
