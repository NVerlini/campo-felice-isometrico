/**
 * Funzioni pure del viewer: pinch-zoom, gestione puntatori tattili (iOS Safari),
 * limiti di inquadratura, campionamento quote DEM e parsing URL.
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export function pinch({ zoom, cx, cy }, prima, dopo, w, h, nativo = 8, limiti = null) {
  const d0 = Math.hypot(prima[1].x - prima[0].x, prima[1].y - prima[0].y);
  const d1 = Math.hypot(dopo[1].x - dopo[0].x, dopo[1].y - dopo[0].y);
  const m0 = { x: (prima[0].x + prima[1].x) / 2, y: (prima[0].y + prima[1].y) / 2 };
  const m1 = { x: (dopo[0].x + dopo[1].x) / 2, y: (dopo[0].y + dopo[1].y) / 2 };
  const s0 = 2 ** (zoom - nativo);
  const artX = cx + (m0.x - w / 2) / s0;
  const artY = cy + (m0.y - h / 2) / s0;
  // Con dita quasi sovrapposte (< 8 px) evita salti di log2 e sposta soltanto il punto medio.
  let z = d0 >= 8 && d1 >= 8 ? zoom + Math.log2(d1 / d0) : zoom;
  if (limiti) {
    if (Number.isFinite(limiti.min)) z = Math.max(limiti.min, z);
    if (Number.isFinite(limiti.max)) z = Math.min(limiti.max, z);
  }
  const s1 = 2 ** (z - nativo);
  return { zoom: z, cx: artX - (m1.x - w / 2) / s1, cy: artY - (m1.y - h / 2) / s1 };
}

/**
 * Gestore dei puntatori tattili/mouse per la mappa:
 * - accoppia esplicitamente le due dita del pinch (evitando scambi d'ordine);
 * - applica una breve pausa al pan nel passaggio 2 -> 1 dito per evitare salti al rilascio;
 * - ripulisce puntatori "fantasma" su pointercancel / touchend / scadenza (iOS Safari).
 */
export function creaGestorePuntatori({ pausaDopoPinchMs = 120, scadenzaMs = 15000 } = {}) {
  const puntatori = new Map();
  const inizi = new Map();
  let gesto = null;
  let coppia = null;
  let pausaPanFino = 0;

  function aggiornaCoppia() {
    if (puntatori.size < 2) {
      coppia = null;
      return null;
    }
    if (coppia && puntatori.has(coppia[0]) && puntatori.has(coppia[1])) return coppia;
    const ids = [...puntatori.keys()];
    coppia = [ids[0], ids[1]];
    return coppia;
  }

  function pulisciScaduti(now) {
    if (!Number.isFinite(now) || scadenzaMs <= 0) return;
    for (const [id, p] of [...puntatori.entries()]) {
      if (p.tipo === "touch" && now - p.t > scadenzaMs) {
        puntatori.delete(id);
        inizi.delete(id);
      }
    }
    aggiornaCoppia();
    if (!puntatori.size) {
      gesto = null;
      pausaPanFino = 0;
    }
  }

  return {
    attivi: () => puntatori.size,
    gesto: () => gesto,

    giu({ id, x, y, tipo = "touch", suPin = false, now = 0 }) {
      if (tipo === "touch") pulisciScaduti(now);
      puntatori.set(id, { x, y, tipo, t: now });
      inizi.set(id, { x, y, suPin, altri: puntatori.size > 1 });
      if (puntatori.size > 1) {
        for (const v of inizi.values()) v.altri = true;
        aggiornaCoppia();
        pausaPanFino = 0;
      } else {
        gesto = null;
        coppia = null;
        pausaPanFino = 0;
      }
    },

    muovi({ id, x, y, now = 0 }, stato, { rect = { left: 0, top: 0 }, w, h, nativo = 8, limiti = null }) {
      if (!puntatori.has(id)) return { gestito: false, cambiato: false, spostatoOltre6: false };
      const i0 = inizi.get(id);
      const spostatoOltre6 = Boolean(i0 && Math.hypot(x - i0.x, y - i0.y) > 6);
      if (puntatori.size >= 2) {
        const pair = aggiornaCoppia();
        const prev = puntatori.get(id);
        if (!pair || (id !== pair[0] && id !== pair[1])) {
          puntatori.set(id, { ...prev, x, y, t: now });
          return { gestito: true, cambiato: false, gesto, spostatoOltre6 };
        }
        const prec = [
          { x: puntatori.get(pair[0]).x - rect.left, y: puntatori.get(pair[0]).y - rect.top },
          { x: puntatori.get(pair[1]).x - rect.left, y: puntatori.get(pair[1]).y - rect.top },
        ];
        puntatori.set(id, { ...prev, x, y, t: now });
        const ora = [
          { x: puntatori.get(pair[0]).x - rect.left, y: puntatori.get(pair[0]).y - rect.top },
          { x: puntatori.get(pair[1]).x - rect.left, y: puntatori.get(pair[1]).y - rect.top },
        ];
        const n = pinch(stato, prec, ora, w, h, nativo, limiti);
        gesto = "pinch";
        return { gestito: true, cambiato: true, gesto, spostatoOltre6, zoom: n.zoom, cx: n.cx, cy: n.cy };
      }
      const p0 = puntatori.get(id);
      puntatori.set(id, { ...p0, x, y, t: now });
      if (now < pausaPanFino) {
        return { gestito: true, cambiato: false, gesto, spostatoOltre6 };
      }
      const s = 2 ** (stato.zoom - nativo);
      gesto = gesto ?? "pan";
      return {
        gestito: true,
        cambiato: true,
        gesto,
        spostatoOltre6,
        zoom: stato.zoom,
        cx: stato.cx - (x - p0.x) / s,
        cy: stato.cy - (y - p0.y) / s,
      };
    },

    su({ id, x, y, tipoEvento = "pointerup", now = 0 }) {
      if (!puntatori.has(id)) return { gestito: false, tap: false, fine: false };
      const eranoDueOPiu = puntatori.size >= 2;
      const i0 = inizi.get(id);
      inizi.delete(id);
      puntatori.delete(id);
      const tap =
        tipoEvento === "pointerup" &&
        Boolean(i0) &&
        !i0.suPin &&
        !i0.altri &&
        gesto === null &&
        Math.hypot(x - i0.x, y - i0.y) <= 8;
      if (eranoDueOPiu && puntatori.size === 1) {
        coppia = null;
        pausaPanFino = now + pausaDopoPinchMs;
      } else {
        aggiornaCoppia();
      }
      const fine = puntatori.size === 0;
      if (fine) {
        gesto = null;
        coppia = null;
        pausaPanFino = 0;
      }
      return { gestito: true, tap, fine };
    },

    sincronizzaTocchi(tocchiAttivi) {
      let rimossi = false;
      if (tocchiAttivi === 0) {
        for (const [id, p] of [...puntatori.entries()]) {
          if (p.tipo === "touch") {
            puntatori.delete(id);
            inizi.delete(id);
            rimossi = true;
          }
        }
      } else if (tocchiAttivi === 1) {
        const touchEntries = [...puntatori.entries()].filter(([, p]) => p.tipo === "touch");
        if (touchEntries.length > 1) {
          touchEntries.sort((a, b) => b[1].t - a[1].t);
          for (const [id] of touchEntries.slice(1)) {
            puntatori.delete(id);
            inizi.delete(id);
            rimossi = true;
          }
        }
      }
      if (rimossi) {
        aggiornaCoppia();
        if (!puntatori.size) {
          gesto = null;
          pausaPanFino = 0;
        }
      }
      return rimossi;
    },

    pulisci() {
      const aveva = puntatori.size > 0;
      puntatori.clear();
      inizi.clear();
      gesto = null;
      coppia = null;
      pausaPanFino = 0;
      return aveva;
    },
  };
}

export function zoomAdatto(bbox, w, h, nativo = 8) {
  const bw = bbox[2] - bbox[0];
  const bh = bbox[3] - bbox[1];
  return nativo + Math.log2(Math.min(w / bw, h / bh));
}

export function limitaCentro(cx, cy, bbox) {
  return [Math.min(bbox[2], Math.max(bbox[0], cx)), Math.min(bbox[3], Math.max(bbox[1], cy))];
}

export function quotaDa(griglia, lat, lon) {
  const fy = (lat - griglia.sud) / griglia.passo;
  const fx = (lon - griglia.ovest) / griglia.passo;
  const R = griglia.righe;
  if (fy < 0 || fx < 0 || fy > R.length - 1 || fx > R[0].length - 1) return null;
  const y = Math.min(R.length - 2, Math.floor(fy));
  const x = Math.min(R[0].length - 2, Math.floor(fx));
  const ay = fy - y;
  const ax = fx - x;
  return (
    (R[y][x] * (1 - ax) + R[y][x + 1] * ax) * (1 - ay) +
    (R[y + 1][x] * (1 - ax) + R[y + 1][x + 1] * ax) * ay
  );
}

export function daAt(search) {
  const m = new URLSearchParams(search).get("at")?.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  return m ? { lat: Number(m[1]), lon: Number(m[2]) } : null;
}

/**
 * Comparsa progressiva dei pin in base allo zoom RELATIVO alla vista panoramica (fit),
 * così le soglie funzionano allo stesso modo su iPhone, Android e PC (dove il fit è più alto).
 * - zRel < principali: mappa pulita, nessun pin né webcam
 * - principali <= zRel < dettaglio: solo pochi riferimenti principali, compatti
 * - dettaglio <= zRel < webcam: compaiono gli altri luoghi di dettaglio
 * - zRel >= webcam: compaiono anche le webcam
 */
export const SOGLIE_PIN = Object.freeze({ principali: 1.2, dettaglio: 2.2, webcam: 2.65 });
export const LUOGHI_PRINCIPALI = Object.freeze(["campo-felice", "monte-cagno", "monte-cefalone", "monte-rotondo"]);

export function livelloPin(zoom, fit) {
  const zRel = zoom - fit;
  return {
    zRel,
    principali: zRel >= SOGLIE_PIN.principali,
    dettaglio: zRel >= SOGLIE_PIN.dettaglio,
    webcam: zRel >= SOGLIE_PIN.webcam,
  };
}

export function luogoPrincipale(l) {
  return LUOGHI_PRINCIPALI.includes(l.id);
}
