/**
 * Rendering fotorealistico e animazione live degli impianti di risalita sulla mappa isometrica.
 * - Piloni metallici 3D reali da OSM (fusto bicolore, traversa a T, rulliere e ombra a terra).
 * - Doppia fune d'acciaio (ramo salita e discesa) con riflesso metallico e ombra proiettata sul terreno.
 * - Stazioni di valle/monte discrete (tettoia grigio-acciaio/bianco stile Leitner/Doppelmayr).
 * - Veicoli realistici in movimento SOLO sugli impianti aperti (aperto === true):
 *   seggiole sospese con asta verticale, seduta/schienale e ombra a terra; piattelli skilift;
 *   tappeti mobili con nastro in scorrimento.
 * - Impianti chiusi: struttura e funi metalliche ferme, nessun veicolo in moto.
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

export function normalizzaNomeImpianto(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(seggiovia|cabinovia|funivia|skilift|sciovia|tappeto|manovia|tapis roulant)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");
}

export function parseOrarioImpianti(orarioStr) {
  if (typeof orarioStr !== "string") return null;
  const m = orarioStr.match(/(\d{1,2})[:.](\d{2})\s*(?:[\u2013\u2014\-–—]|alle)\s*(\d{1,2})[:.](\d{2})/i);
  if (!m) return null;
  const h1 = Number(m[1]), m1 = Number(m[2]), h2 = Number(m[3]), m2 = Number(m[4]);
  if (h1 < 0 || h1 > 23 || h2 < 0 || h2 > 23 || m1 < 0 || m1 > 59 || m2 < 0 || m2 > 59) return null;
  const aperturaMin = h1 * 60 + m1;
  const chiusuraMin = h2 * 60 + m2;
  if (chiusuraMin <= aperturaMin) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return {
    aperturaMin,
    chiusuraMin,
    aperturaStr: `${pad(h1)}:${pad(m1)}`,
    chiusuraStr: `${pad(h2)}:${pad(m2)}`,
  };
}

export function minutiRoma(nowMs = Date.now()) {
  const d = new Date(nowMs);
  if (Number.isNaN(d.getTime())) return null;
  const parti = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const h = Number(parti.find((p) => p.type === "hour")?.value);
  const m = Number(parti.find((p) => p.type === "minute")?.value);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function inOrarioApertura(orarioStr, nowMs = Date.now()) {
  const o = parseOrarioImpianti(orarioStr);
  if (!o) return false;
  const min = minutiRoma(nowMs);
  if (min == null) return false;
  return min >= o.aperturaMin && min < o.chiusuraMin;
}

export function impiantoInMovimento(impiantoLive, orarioGenerale, nowMs = Date.now(), liveGenerale = null) {
  if (liveGenerale && (liveGenerale.chiusuraLive === true || liveGenerale.stazioneAperta === false)) return false;
  if (!impiantoLive || impiantoLive.aperto !== true) return false;
  if (impiantoLive.chiusuraLive === true || impiantoLive.stazioneAperta === false) return false;
  const orario = impiantoLive.orario || impiantoLive.orarioImpianti || orarioGenerale || null;
  return inOrarioApertura(orario, nowMs);
}

export function statoImpiantiOra(live, nowMs = Date.now(), lingua = "it") {
  const it = lingua !== "en";
  if (!live || typeof live !== "object") {
    return {
      attiviOra: false,
      fuoriOrario: false,
      inOrario: false,
      chiusuraLive: false,
      motivoChiusura: null,
      orario: null,
      etichettaStato: it ? "Stato non disponibile" : "Status unavailable",
      pillTesto: null,
    };
  }
  const orario = parseOrarioImpianti(live.orarioImpianti);
  const inOrario = Boolean(orario && inOrarioApertura(live.orarioImpianti, nowMs));
  if (live.chiusuraLive === true) {
    return {
      attiviOra: false,
      fuoriOrario: false,
      inOrario,
      chiusuraLive: true,
      motivoChiusura: live.motivoChiusura || live.avvisoLive || null,
      orario,
      etichettaStato: it ? "Impianti chiusi oggi" : "Lifts closed today",
      pillTesto: it ? "Impianti chiusi" : "Lifts closed",
    };
  }
  const bollettinoAperto = Boolean(live.stazioneAperta);
  if (bollettinoAperto && inOrario) {
    return {
      attiviOra: true,
      fuoriOrario: false,
      inOrario: true,
      chiusuraLive: false,
      motivoChiusura: null,
      orario,
      etichettaStato: it ? "Stazione aperta" : "Resort open",
      pillTesto: null,
    };
  }
  if (bollettinoAperto && orario && !inOrario) {
    return {
      attiviOra: false,
      fuoriOrario: true,
      inOrario: false,
      chiusuraLive: false,
      motivoChiusura: null,
      orario,
      etichettaStato: it
        ? `Chiuso ora · apre alle ${orario.aperturaStr}`
        : `Closed now · opens ${orario.aperturaStr}`,
      pillTesto: it ? "Chiuso ora" : "Closed now",
    };
  }
  if (bollettinoAperto && !orario) {
    return {
      attiviOra: false,
      fuoriOrario: false,
      inOrario: false,
      chiusuraLive: false,
      motivoChiusura: null,
      orario: null,
      etichettaStato: it ? "Orario non disponibile" : "Hours unavailable",
      pillTesto: it ? "Orario n.d." : "Hours n/a",
    };
  }
  return {
    attiviOra: false,
    fuoriOrario: false,
    inOrario: false,
    chiusuraLive: false,
    motivoChiusura: null,
    orario,
    etichettaStato: it ? "Stazione chiusa" : "Resort closed",
    pillTesto: it ? "Impianti chiusi" : "Lifts closed",
  };
}

export function statoApertura(linee, live, nowMs = Date.now()) {
  const stato = new Map();
  const lista = live && Array.isArray(live.impianti) ? live.impianti : [];
  const orarioGenerale = live?.orarioImpianti || null;
  const stazioneChiusa = !live || live.chiusuraLive === true || live.stazioneAperta === false;
  for (const l of linee) {
    let attivo = false;
    if (!stazioneChiusa && l.sigla && lista.length) {
      let u = lista.find((x) => x.sigla === l.sigla);
      if (!u && l.nome) {
        const k = normalizzaNomeImpianto(l.nome);
        const cand = lista.filter((x) => normalizzaNomeImpianto(x.nome) === k && (!x.tipo || x.tipo === l.tipo));
        if (cand.length === 1) u = cand[0];
      }
      attivo = impiantoInMovimento(u, orarioGenerale, nowMs, live);
    }
    stato.set(l.id, attivo);
  }
  return stato;
}

/** Prepara una polilinea con lunghezze cumulative (in pixel d'arte). */
export function preparaPercorso(punti) {
  const cum = [0];
  for (let i = 1; i < punti.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(punti[i][0] - punti[i - 1][0], punti[i][1] - punti[i - 1][1]));
  }
  return { punti, cum, lunghezza: cum[cum.length - 1] };
}

/** Punto e tangente (unitaria) a distanza d lungo il percorso. */
export function puntoLungo(percorso, d) {
  const { punti, cum, lunghezza } = percorso;
  const t = Math.max(0, Math.min(lunghezza, d));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < t) i++;
  const seg = cum[i] - cum[i - 1] || 1;
  const f = (t - cum[i - 1]) / seg;
  const a = punti[i - 1];
  const b = punti[i];
  const dx = (b[0] - a[0]) / seg;
  const dy = (b[1] - a[1]) / seg;
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, dx, dy };
}

/** Parametri dimensionali zoom-aware per il rendering realistico degli impianti (s = 2^(zoom - nativo)). */
export function parametriRendering(s, tipo) {
  const k = Math.max(0.18, s);
  const ks = Math.sqrt(k);
  const isSeggiovia = tipo === "seggiovia";
  const isTappeto = tipo === "tappeto";
  const semiScartamento = isSeggiovia
    ? Math.max(1.3, Math.min(7.5, 2.7 * k))
    : isTappeto
      ? Math.max(1.2, Math.min(5.0, 2.0 * k))
      : Math.max(0.9, Math.min(4.2, 1.5 * k));
  const semiTraversa = semiScartamento * 1.22;
  const spessoreFune = Math.max(0.65, Math.min(2.1, 0.95 * ks));
  const spessorePilone = Math.max(1.1, Math.min(3.8, 1.75 * ks));
  const dimVeicolo = isSeggiovia
    ? Math.max(2.6, Math.min(9.5, 4.4 * Math.pow(k, 0.62)))
    : Math.max(1.8, Math.min(5.5, 2.6 * Math.pow(k, 0.6)));
  // Direzione ombra coerente con luce solare da WSW (spostata a destra e leggermente in basso)
  const ombraFattoreX = 0.62;
  const ombraFattoreY = 0.30;
  return {
    semiScartamento,
    semiTraversa,
    spessoreFune,
    spessorePilone,
    dimVeicolo,
    ombraFattoreX,
    ombraFattoreY,
    mostraDettagliPiloni: k >= 0.32,
    mostraStazioni: k >= 0.28,
  };
}

const VELOCITA_ART_PX_S = { seggiovia: 3.8, skilift: 3.0, manovia: 2.2, tappeto: 1.5 };
const PASSO_ART_PX = { seggiovia: 42, skilift: 28, manovia: 22, tappeto: 10 };

// Tocco cromatico sobrio e realistico sugli schienali delle seggiole (stile Leitner / Doppelmayr di Campo Felice)
const ACCENTO_SEGGIOLA = {
  A: "#1b496e", // Brecciara: blu alpino
  B: "#8a2c2f", // Monte Rotondo: bordeaux alpino
  C: "#1e5178", // Campo Felice: blu alpino
  D: "#24574a", // Cisterna: verde pino scuro
  E: "#1b496e", // Nibbio
  F: "#94352c", // Scuola: rosso sobrio
  G: "#204b70", // Cerchiare
  I: "#1b496e",
  L: "#204b70",
};

export function creaAnimazioneImpianti({ canvas, mappaEl, linee, nativo }) {
  const ctx = canvas.getContext("2d");
  const percorsi = linee.map((l) => ({
    ...l,
    percorso: preparaPercorso(l.punti),
    percorsoTerra: preparaPercorso(Array.isArray(l.puntiTerra) && l.puntiTerra.length === l.punti.length ? l.puntiTerra : l.punti),
    piloni: Array.isArray(l.piloni) ? l.piloni : [],
    stazioni: l.stazioni || null,
  }));
  let apertura = new Map(linee.map((l) => [l.id, false]));
  let ultimoLive = null;
  let mappaInnevata = mappaEl.dataset?.stagione === "neve";
  const motoRidotto = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let vista = { cx: 0, cy: 0, zoom: nativo };
  let raf = 0;
  let tempoAnimMs = 0;
  let ultimoTs = 0;
  let fotogrammi = 0;
  let dpr = 1;

  function ridimensiona() {
    dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = mappaEl.clientWidth || window.innerWidth;
    const h = mappaEl.clientHeight || window.innerHeight;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    return { w, h };
  }

  function aSchermo(p, s, w, h) {
    return [(p[0] - vista.cx) * s + w / 2, (p[1] - vista.cy) * s + h / 2];
  }

  function disegnaPolilineaOffset(pts, offsetPx, strokeStyle, lineWidth) {
    if (pts.length < 2) return;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const x = pts[i][0] + px * offsetPx;
      const y = pts[i][1] + py * offsetPx;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  function disegnaStazione(st, s, w, h, P, innevata, isSeggiovia, aperta) {
    if (!st || !P.mostraStazioni) return;
    const [gx, gy] = aSchermo([st.xTerra, st.yTerra], s, w, h);
    const [cx, cy] = aSchermo([st.xCavo, st.yCavo], s, w, h);
    if (cx < -60 || cx > w + 60 || cy < -60 || cy > h + 60) return;

    const hPx = Math.max(2, gy - cy);
    const len = Math.max(6, Math.min(20, (isSeggiovia ? 11.5 : 7.5) * Math.pow(Math.max(0.25, s), 0.65)));
    const wid = Math.max(4, Math.min(13, (isSeggiovia ? 7.2 : 4.8) * Math.pow(Math.max(0.25, s), 0.65)));
    const ang = Math.atan2(st.dy, st.dx);

    // Ombra a terra della tettoia
    ctx.save();
    ctx.translate(gx + hPx * P.ombraFattoreX * 0.7, gy + hPx * P.ombraFattoreY * 0.7);
    ctx.rotate(ang);
    ctx.fillStyle = innevata ? "rgba(32, 54, 86, 0.24)" : "rgba(16, 22, 18, 0.26)";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-len * 0.52, -wid * 0.52, len * 1.04, wid * 1.04, 2);
    else ctx.rect(-len * 0.52, -wid * 0.52, len * 1.04, wid * 1.04);
    ctx.fill();
    ctx.restore();

    // Pilastro di sostegno stazione
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(cx, cy + 1);
    ctx.strokeStyle = "#4f5b69";
    ctx.lineWidth = Math.max(1.5, P.spessorePilone * 1.35);
    ctx.stroke();

    // Tettoia tecnica (stile cabine grigio-chiaro / argento delle webcam di Campo Felice)
    ctx.save();
    ctx.translate(cx, cy - 1);
    ctx.rotate(ang);
    // Fianco inferiore in ombra (meccanica / puleggia)
    ctx.fillStyle = "#3f4a57";
    ctx.fillRect(-len * 0.46, -wid * 0.44 + 1.4, len * 0.92, wid * 0.88);
    // Copertura superiore (innevata d'inverno o vetroresina grigio-argento d'estate)
    ctx.fillStyle = innevata ? "#e6eef6" : "#cfd7df";
    ctx.strokeStyle = aperta ? "#495664" : "#62707e";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-len / 2, -wid / 2, len, wid, Math.max(1.5, wid * 0.28));
    else ctx.rect(-len / 2, -wid / 2, len, wid);
    ctx.fill();
    ctx.stroke();
    // Riflesso superiore da WSW
    ctx.fillStyle = innevata ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.45)";
    ctx.fillRect(-len * 0.38, -wid * 0.34, len * 0.76, Math.max(1, wid * 0.26));
    ctx.restore();
  }

  function disegnaPilone(py, s, w, h, P, innevata, aperto) {
    const [gx, gy] = aSchermo([py.xTerra, py.yTerra], s, w, h);
    const [cx, cy] = aSchermo([py.xCavo, py.yCavo], s, w, h);
    if (cx < -30 || cx > w + 30 || cy < -30 || cy > h + 30) return;

    const hPx = Math.max(2, gy - cy);
    const shX = gx + hPx * P.ombraFattoreX;
    const shY = gy + hPx * P.ombraFattoreY;
    const colOmbra = innevata ? "rgba(30, 52, 84, 0.30)" : "rgba(15, 22, 16, 0.30)";

    // Ombra del fusto e della traversa sul terreno
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(shX, shY);
    if (P.mostraDettagliPiloni) {
      const trSh = P.semiTraversa * 0.85;
      ctx.moveTo(shX - py.perpX * trSh, shY - py.perpY * trSh);
      ctx.lineTo(shX + py.perpX * trSh, shY + py.perpY * trSh);
    }
    ctx.strokeStyle = colOmbra;
    ctx.lineWidth = Math.max(0.9, P.spessorePilone * 0.85);
    ctx.lineCap = "round";
    ctx.stroke();

    // Basamento in calcestruzzo
    if (P.mostraDettagliPiloni) {
      ctx.fillStyle = innevata ? "rgba(142, 154, 168, 0.85)" : "rgba(156, 154, 146, 0.85)";
      ctx.beginPath();
      ctx.arc(gx, gy, Math.max(1.0, P.spessorePilone * 0.62), 0, Math.PI * 2);
      ctx.fill();
    }

    // Fusto metallico tubolare (lato in ombra + riflesso solare WSW a sinistra)
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(cx, cy);
    ctx.strokeStyle = aperto ? "#4d5966" : "rgba(77, 89, 102, 0.68)";
    ctx.lineWidth = P.spessorePilone;
    ctx.lineCap = "butt";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gx - 0.4, gy);
    ctx.lineTo(cx - 0.4, cy);
    ctx.strokeStyle = aperto ? "rgba(210, 220, 230, 0.72)" : "rgba(200, 210, 220, 0.42)";
    ctx.lineWidth = Math.max(0.5, P.spessorePilone * 0.36);
    ctx.stroke();

    // Traversa a T superiore + rulliere scure ai due lati del cavo
    if (P.mostraDettagliPiloni) {
      const tx1 = cx - py.perpX * P.semiTraversa;
      const ty1 = cy - py.perpY * P.semiTraversa;
      const tx2 = cx + py.perpX * P.semiTraversa;
      const ty2 = cy + py.perpY * P.semiTraversa;

      ctx.beginPath();
      ctx.moveTo(tx1, ty1);
      ctx.lineTo(tx2, ty2);
      ctx.strokeStyle = aperto ? "#5c6978" : "rgba(92, 105, 120, 0.62)";
      ctx.lineWidth = Math.max(1.0, P.spessorePilone * 0.85);
      ctx.lineCap = "round";
      ctx.stroke();

      // Rulliere (blocchi scuri d'acciaio all'incrocio coi 2 cavi)
      const rx1 = cx - py.perpX * P.semiScartamento;
      const ry1 = cy - py.perpY * P.semiScartamento;
      const rx2 = cx + py.perpX * P.semiScartamento;
      const ry2 = cy + py.perpY * P.semiScartamento;
      const rRull = Math.max(0.85, P.spessorePilone * 0.48);
      ctx.fillStyle = aperto ? "#262f3a" : "rgba(38, 47, 58, 0.55)";
      ctx.beginPath();
      ctx.arc(rx1, ry1, rRull, 0, Math.PI * 2);
      ctx.arc(rx2, ry2, rRull, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function disegnaSeggiolaRealistica(cx, cy, gx, gy, dx, dy, dim, accento, innevata, P) {
    // 1. Piccola ombra morbida proiettata sul terreno sottostante
    const hPx = Math.max(2, gy - cy);
    const sx = gx + hPx * P.ombraFattoreX;
    const sy = gy + hPx * P.ombraFattoreY;
    ctx.fillStyle = innevata ? "rgba(28, 50, 84, 0.30)" : "rgba(12, 18, 14, 0.32)";
    ctx.beginPath();
    ctx.ellipse(sx, sy, dim * 0.58, dim * 0.34, Math.atan2(dy, dx), 0, Math.PI * 2);
    ctx.fill();

    // 2. Morsa sul cavo + asta verticale di sospensione verso il basso
    const astaLen = Math.max(2.0, dim * 0.72);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy + astaLen);
    ctx.strokeStyle = "#36404c";
    ctx.lineWidth = Math.max(0.75, dim * 0.17);
    ctx.stroke();

    // 3. Panchina / seggiolino 4 posti orientato trasversalmente al cavo
    const benchW = dim * 1.15;
    const benchH = dim * 0.58;
    const bx = cx;
    const by = cy + astaLen + benchH * 0.35;

    ctx.save();
    ctx.translate(bx, by);
    // Leggera inclinazione isometrica coerente col cavo
    ctx.rotate(Math.atan2(dy, dx) * 0.18);
    // Corpo seduta scura
    ctx.fillStyle = "#1d242d";
    ctx.fillRect(-benchW / 2, -benchH * 0.15, benchW, benchH * 0.65);
    // Schienale con accento colore reale della seggiovia
    ctx.fillStyle = accento;
    ctx.fillRect(-benchW / 2, -benchH * 0.58, benchW, benchH * 0.52);
    // Riflesso metallico barra di sicurezza / bordo superiore
    ctx.fillStyle = "rgba(226, 236, 246, 0.85)";
    ctx.fillRect(-benchW * 0.46, -benchH * 0.58, benchW * 0.92, Math.max(0.6, dim * 0.11));
    ctx.restore();
  }

  function disegnaPiattelloSkilift(cx, cy, gx, gy, dim, innevata, P) {
    const hPx = Math.max(1.5, gy - cy);
    ctx.fillStyle = innevata ? "rgba(28, 50, 84, 0.25)" : "rgba(12, 18, 14, 0.25)";
    ctx.beginPath();
    ctx.arc(gx + hPx * P.ombraFattoreX, gy + hPx * P.ombraFattoreY, dim * 0.38, 0, Math.PI * 2);
    ctx.fill();

    const asta = Math.max(1.6, dim * 0.72);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy + asta);
    ctx.strokeStyle = "#485462";
    ctx.lineWidth = Math.max(0.65, dim * 0.16);
    ctx.stroke();

    ctx.fillStyle = "#b84323";
    ctx.strokeStyle = "#262f38";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(cx, cy + asta + dim * 0.22, Math.max(1.1, dim * 0.36), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function disegnaTappeto(l, ptsTerra, s, w, h, P, aperto) {
    // Nastro gommato scuro con bordi metallici
    const larg = Math.max(2.4, P.semiScartamento * 2.1);
    disegnaPolilineaOffset(ptsTerra, 0, "#94a0ad", larg + 1.4);
    disegnaPolilineaOffset(ptsTerra, 0, aperto ? "#2a3038" : "rgba(52, 60, 68, 0.65)", larg);

    if (!aperto) return;
    // Doghe trasversali in scorrimento fluido verso monte
    const L = l.percorsoTerra.lunghezza;
    if (!(L > 0)) return;
    const passo = PASSO_ART_PX.tappeto;
    const spost = ((tempoAnimMs / 1000) * VELOCITA_ART_PX_S.tappeto) % passo;
    ctx.strokeStyle = "rgba(210, 218, 226, 0.68)";
    ctx.lineWidth = Math.max(0.7, Math.min(1.5, 0.8 * Math.sqrt(s)));
    for (let d0 = spost; d0 < L; d0 += passo) {
      const p = puntoLungo(l.percorsoTerra, d0);
      const [sx, sy] = aSchermo([p.x, p.y], s, w, h);
      const half = larg * 0.42;
      ctx.beginPath();
      ctx.moveTo(sx - p.dy * half, sy + p.dx * half);
      ctx.lineTo(sx + p.dy * half, sy - p.dx * half);
      ctx.stroke();
    }
  }

  function disegna() {
    const { w, h } = ridimensiona();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const s = 2 ** (vista.zoom - nativo);
    const innevata = mappaInnevata || mappaEl.dataset?.stagione === "neve";
    const apertiOra = [];

    for (const l of percorsi) {
      const aperto = Boolean(apertura.get(l.id));
      if (aperto && l.sigla) apertiOra.push(l.sigla);

      const P = parametriRendering(s, l.tipo);
      const ptsCavo = l.percorso.punti.map((p) => aSchermo(p, s, w, h));
      const ptsTerra = l.percorsoTerra.punti.map((p) => aSchermo(p, s, w, h));

      // Tappeti mobili: rendering dedicato a terra
      if (l.tipo === "tappeto") {
        disegnaTappeto(l, ptsTerra, s, w, h, P, aperto);
        continue;
      }

      // 1. Ombra morbida della fune proiettata sul terreno (luce da WSW)
      const hMedia = ptsTerra.length && ptsCavo.length ? Math.max(2, ptsTerra[0][1] - ptsCavo[0][1]) : 4 * s;
      const ptsOmbra = ptsTerra.map(([x, y]) => [x + hMedia * P.ombraFattoreX, y + hMedia * P.ombraFattoreY]);
      const colOmbraFune = innevata
        ? (aperto ? "rgba(30, 54, 88, 0.24)" : "rgba(30, 54, 88, 0.14)")
        : (aperto ? "rgba(12, 18, 14, 0.26)" : "rgba(12, 18, 14, 0.14)");
      disegnaPolilineaOffset(ptsOmbra, P.semiScartamento * 0.6, colOmbraFune, Math.max(0.7, P.spessoreFune * 0.9));
      disegnaPolilineaOffset(ptsOmbra, -P.semiScartamento * 0.6, colOmbraFune, Math.max(0.7, P.spessoreFune * 0.9));

      // 2. Piloni metallici 3D reali OSM
      for (const py of l.piloni) {
        disegnaPilone(py, s, w, h, P, innevata, aperto);
      }

      // 3. Stazioni di valle e monte
      if (l.stazioni) {
        disegnaStazione(l.stazioni.valle, s, w, h, P, innevata, l.tipo === "seggiovia", aperto);
        disegnaStazione(l.stazioni.monte, s, w, h, P, innevata, l.tipo === "seggiovia", aperto);
      }

      // 4. Doppia fune d'acciaio (ramo di salita + ramo di discesa)
      const colFune = aperto
        ? (innevata ? "rgba(34, 44, 56, 0.88)" : "rgba(38, 46, 54, 0.84)")
        : (innevata ? "rgba(62, 74, 88, 0.44)" : "rgba(56, 64, 72, 0.40)");
      const colRiflesso = aperto ? "rgba(220, 232, 244, 0.40)" : "rgba(210, 222, 234, 0.18)";
      disegnaPolilineaOffset(ptsCavo, P.semiScartamento, colFune, P.spessoreFune);
      disegnaPolilineaOffset(ptsCavo, -P.semiScartamento, colFune, P.spessoreFune);
      if (s >= 0.45) {
        disegnaPolilineaOffset(ptsCavo, P.semiScartamento - 0.35, colRiflesso, Math.max(0.35, P.spessoreFune * 0.35));
        disegnaPolilineaOffset(ptsCavo, -P.semiScartamento - 0.35, colRiflesso, Math.max(0.35, P.spessoreFune * 0.35));
      }

      // 5. Veicoli: visibili ma immobili quando l'impianto è chiuso o fuori orario; in movimento solo se aperto e in orario
      if (s < 0.16) continue;
      const L = l.percorso.lunghezza;
      const LT = l.percorsoTerra.lunghezza;
      if (!(L > 0)) continue;
      const passo = PASSO_ART_PX[l.tipo] || 40;
      const v = VELOCITA_ART_PX_S[l.tipo] || 3;
      const spost = aperto ? (((tempoAnimMs / 1000) * v) % passo) : 0;
      const accento = ACCENTO_SEGGIOLA[l.sigla] || "#1b496e";

      for (let d0 = spost; d0 < L; d0 += passo) {
        const f = d0 / L;
        // Ramo salita (valle -> monte)
        const p = puntoLungo(l.percorso, d0);
        const pT = puntoLungo(l.percorsoTerra, f * LT);
        const [sx, sy] = aSchermo([p.x, p.y], s, w, h);
        const [gx, gy] = aSchermo([pT.x, pT.y], s, w, h);
        const px = -p.dy, py = p.dx;
        if (l.tipo === "seggiovia") {
          disegnaSeggiolaRealistica(
            sx + px * P.semiScartamento, sy + py * P.semiScartamento,
            gx + px * P.semiScartamento, gy + py * P.semiScartamento,
            p.dx, p.dy, P.dimVeicolo, accento, innevata, P
          );
        } else {
          disegnaPiattelloSkilift(
            sx + px * P.semiScartamento, sy + py * P.semiScartamento,
            gx + px * P.semiScartamento, gy + py * P.semiScartamento,
            P.dimVeicolo, innevata, P
          );
        }

        // Ramo discesa (monte -> valle) sul cavo opposto
        const d1 = L - d0;
        const q = puntoLungo(l.percorso, d1);
        const qT = puntoLungo(l.percorsoTerra, (1 - f) * LT);
        const [qx, qy] = aSchermo([q.x, q.y], s, w, h);
        const [qgx, qgy] = aSchermo([qT.x, qT.y], s, w, h);
        const qpx = -q.dy, qpy = q.dx;
        if (l.tipo === "seggiovia") {
          disegnaSeggiolaRealistica(
            qx - qpx * P.semiScartamento, qy - qpy * P.semiScartamento,
            qgx - qpx * P.semiScartamento, qgy - qpy * P.semiScartamento,
            -q.dx, -q.dy, P.dimVeicolo, accento, innevata, P
          );
        } else {
          disegnaPiattelloSkilift(
            qx - qpx * P.semiScartamento, qy - qpy * P.semiScartamento,
            qgx - qpx * P.semiScartamento, qgy - qpy * P.semiScartamento,
            P.dimVeicolo * 0.9, innevata, P
          );
        }
      }
    }

    canvas.dataset.aperti = apertiOra.sort().join(",");
    canvas.dataset.fotogrammi = String(fotogrammi);
    canvas.dataset.tempoMs = String(Math.round(tempoAnimMs));
  }

  function deveAnimare() {
    if (document.hidden) return false;
    if (motoRidotto?.matches) return false;
    for (const v of apertura.values()) if (v) return true;
    return false;
  }

  function passo(ts) {
    raf = 0;
    if (!deveAnimare()) {
      ultimoTs = 0;
      disegna();
      return;
    }
    if (ultimoTs) tempoAnimMs += Math.min(100, ts - ultimoTs);
    ultimoTs = ts;
    fotogrammi++;
    disegna();
    raf = requestAnimationFrame(passo);
  }

  function aggiorna() {
    if (deveAnimare()) {
      if (!raf) {
        ultimoTs = 0;
        raf = requestAnimationFrame(passo);
      }
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ultimoTs = 0;
      disegna();
    }
  }

  function rivalutaOrario(nowMs = Date.now()) {
    apertura = statoApertura(linee, ultimoLive, nowMs);
    aggiorna();
  }

  document.addEventListener("visibilitychange", aggiorna);
  motoRidotto?.addEventListener?.("change", aggiorna);
  window.addEventListener("resize", () => disegna());
  setInterval(() => rivalutaOrario(), 30_000);

  return {
    impostaVista(v) {
      vista = v;
      if (!raf) disegna();
    },
    // Ridisegno immediato (anche se il canvas ha perso il contenuto dopo un cambio di visibilità)
    ridisegna() {
      ridimensiona();
      disegna();
    },
    impostaLive(live, nowMs = Date.now()) {
      ultimoLive = live;
      apertura = statoApertura(linee, live, nowMs);
      aggiorna();
    },
    aggiornaOrario(nowMs = Date.now()) {
      rivalutaOrario(nowMs);
    },
    impostaNeve(innevata) {
      mappaInnevata = Boolean(innevata);
      if (!raf) disegna();
    },
    stato() {
      return {
        inEsecuzione: Boolean(raf),
        fotogrammi,
        tempoMs: tempoAnimMs,
        aperti: percorsi.filter((l) => apertura.get(l.id)).map((l) => l.sigla),
        chiusi: percorsi.filter((l) => l.sigla && !apertura.get(l.id)).map((l) => l.sigla),
        motoRidotto: Boolean(motoRidotto?.matches),
      };
    },
  };
}
