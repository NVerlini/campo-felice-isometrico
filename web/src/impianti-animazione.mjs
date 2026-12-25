/**
 * Animazione leggera degli impianti di risalita aperti sulla mappa isometrica.
 * Le linee sono in coordinate d'arte (artX/artY) e vengono disegnate con la stessa
 * trasformazione di tessere e pin: sx = (artX - cx) * s + w / 2.
 * Lo stato aperto/chiuso arriva solo dal bollettino live (/api/impianti).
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

/**
 * Per ogni linea con sigla, stabilisce se l'impianto ufficiale corrispondente è aperto.
 * Abbinamento per sigla; se la sigla manca nel live, ripiego sul nome normalizzato + tipo.
 * Senza dato live affidabile (aperto booleano) l'impianto resta fermo.
 */
export function statoApertura(linee, live) {
  const stato = new Map();
  const lista = live && Array.isArray(live.impianti) ? live.impianti : [];
  for (const l of linee) {
    let aperto = false;
    if (l.sigla && lista.length) {
      let u = lista.find((x) => x.sigla === l.sigla);
      if (!u && l.nome) {
        const k = normalizzaNomeImpianto(l.nome);
        const cand = lista.filter((x) => normalizzaNomeImpianto(x.nome) === k && (!x.tipo || x.tipo === l.tipo));
        if (cand.length === 1) u = cand[0];
      }
      aperto = Boolean(u && u.aperto === true);
    }
    stato.set(l.id, aperto);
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

const VELOCITA_ART_PX_S = { seggiovia: 4.0, skilift: 3.2, manovia: 2.4, tappeto: 1.4 };
const PASSO_ART_PX = { seggiovia: 46, skilift: 30, manovia: 22, tappeto: 12 };

export function creaAnimazioneImpianti({ canvas, mappaEl, linee, nativo }) {
  const ctx = canvas.getContext("2d");
  const percorsi = linee.map((l) => ({ ...l, percorso: preparaPercorso(l.punti) }));
  let apertura = new Map(linee.map((l) => [l.id, false]));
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

  function disegnaSeggiola(x, y, dx, dy, dim, innevata) {
    // Seggiola stilizzata: piccolo rettangolo con schienale, orientato lungo il cavo.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = innevata ? "#0f3d5e" : "#123a57";
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = Math.max(0.8, dim * 0.16);
    const lw = dim * 1.25;
    const lh = dim * 0.9;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-lw / 2, -lh / 2, lw, lh, dim * 0.25);
    else ctx.rect(-lw / 2, -lh / 2, lw, lh);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function disegnaTraino(x, y, dim, tipo) {
    ctx.beginPath();
    if (tipo === "tappeto") {
      ctx.fillStyle = "#f59e0b";
      ctx.arc(x, y, dim * 0.42, 0, Math.PI * 2);
    } else {
      ctx.fillStyle = "#ea580c";
      ctx.arc(x, y, dim * 0.5, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.lineWidth = Math.max(0.7, dim * 0.14);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.stroke();
  }

  function disegna() {
    const { w, h } = ridimensiona();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const s = 2 ** (vista.zoom - nativo);
    const innevata = mappaEl.parentElement?.dataset?.luce === "notte";
    const apertiOra = [];

    for (const l of percorsi) {
      if (!apertura.get(l.id)) continue;
      apertiOra.push(l.sigla);
      const pts = l.percorso.punti.map((p) => aSchermo(p, s, w, h));
      // Evidenziazione tenue del cavo attivo
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(34, 197, 94, 0.55)";
      ctx.lineWidth = Math.max(2, Math.min(5, 2.2 * Math.sqrt(s)));
      ctx.stroke();

      const L = l.percorso.lunghezza;
      if (!(L > 0)) continue;
      const passo = PASSO_ART_PX[l.tipo] || 40;
      const v = VELOCITA_ART_PX_S[l.tipo] || 3;
      const spost = ((tempoAnimMs / 1000) * v) % passo;
      const dim = Math.max(3.2, Math.min(9, 4.2 * Math.sqrt(s)));
      const bidirezionale = l.tipo === "seggiovia" || l.tipo === "skilift" || l.tipo === "manovia";
      const sep = Math.max(1.6, Math.min(5, 2.2 * Math.sqrt(s)));

      for (let d0 = spost; d0 < L; d0 += passo) {
        // Lato salita (valle -> monte)
        const p = puntoLungo(l.percorso, d0);
        const [sx, sy] = aSchermo([p.x, p.y], s, w, h);
        const tdx = p.dx;
        const tdy = p.dy;
        if (l.tipo === "seggiovia") {
          disegnaSeggiola(sx - tdy * sep, sy + tdx * sep, tdx, tdy, dim, innevata);
        } else {
          disegnaTraino(sx - tdy * sep * 0.6, sy + tdx * sep * 0.6, dim, l.tipo);
        }
        if (bidirezionale) {
          // Lato discesa (monte -> valle), sul lato opposto del cavo
          const q = puntoLungo(l.percorso, L - d0);
          const [qx, qy] = aSchermo([q.x, q.y], s, w, h);
          if (l.tipo === "seggiovia") disegnaSeggiola(qx + q.dy * sep, qy - q.dx * sep, -q.dx, -q.dy, dim, innevata);
          else disegnaTraino(qx + q.dy * sep * 0.6, qy - q.dx * sep * 0.6, dim * 0.8, l.tipo);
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

  document.addEventListener("visibilitychange", aggiorna);
  motoRidotto?.addEventListener?.("change", aggiorna);
  window.addEventListener("resize", () => disegna());

  return {
    impostaVista(v) {
      vista = v;
      if (!raf) disegna();
    },
    impostaLive(live) {
      apertura = statoApertura(linee, live);
      aggiorna();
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
