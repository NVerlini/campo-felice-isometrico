/**
 * Viewer interattivo di Campo Felice Isometrico.
 * - Piramidi Deep Zoom WebP estate + inverno innevato (cambio automatico da satellite / Open-Meteo)
 * - 11 pin webcam ufficiali cliccabili direttamente sulle rispettive stazioni OSM
 * - Motore touch/pinch-zoom anti-fantasma per iOS Safari (creaGestorePuntatori)
 * - Meteo piana (1.530 m) + quota Monte Rotondo (2.060 m), qualità aria, bollettino impianti live, clima ERA5 12 mesi
 * - Guida completa IT/EN: Webcam, Impianti & Piste, 8 Sentieri CAI (DEM), Parco Sirente-Velino, Accesso & Sicurezza
 *
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */
import { creaGestorePuntatori, zoomAdatto, limitaCentro, daAt, livelloPin, luogoPrincipale } from "./contenuti.mjs";
import { faseLuce, orariSole, oraEsattaRoma, CENTRO_CAMPO_FELICE } from "./sole.mjs";
import { creaAnimazioneImpianti, statoImpiantiOra } from "./impianti-animazione.mjs";
import { baseTilePerStagione, scegliStagioneMappa, testoFonteSentinel2 } from "./neve.mjs";
import { urlAria, leggiAria, riepilogoAria } from "./aria.mjs";
import { testoNeveNaturale } from "./neve.mjs";
import { preparaValangheUi } from "./valanghe.mjs";
import { valutaCieloNotturno } from "./luna.mjs";
import { preparaAllerteUi, preparaTerremotiUi, preparaIncendiUi, preparaCarburantiUi } from "./open-live.mjs";
import { riepilogoQuota, direzioneVento } from "./quota.mjs";
import { svgProfilo, creaGpx, nomeFileGpx, formatTempo } from "./sentieri-profilo.mjs";
import { CHIAVE_TIMBRI, TIMBRI_CF, gradoTimbri, trovaTimbroPerLuogo, trovaTimbroPerSentiero, esitoTimbro, formattaDistanza, testoCondivisioneTimbri, svgIconaTimbro } from "./timbri.mjs";

const MONTE_ROTONDO = { lat: 42.1983263, lon: 13.482705, quotaM: 2060 };
const DEFAULT_WORKER_API = "https://campo-felice-isometrico-mcp.nicolaverlini.workers.dev";
const WORKER_API = (typeof window !== "undefined" && typeof window.CAMPO_FELICE_API === "string" ? window.CAMPO_FELICE_API : DEFAULT_WORKER_API).replace(/\/+$/, "");

const CAM_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';

const TESTI = {
  it: {
    sottotitolo: "Parco Sirente-Velino · Abruzzo",
    cercaPlaceholder: "Cerca cima, impianto, webcam...",
    tutti: "Tutti",
    webcam: "Webcam",
    stazione: "Sci",
    cime: "Cime",
    natura: "Natura",
    cultura: "Cultura",
    neve: "Neve",
    meteoPianaTitolo: "Piana (1.530 m) e Quota (2.060 m)",
    condizioni: "Condizioni",
    vento: "Vento piana",
    quotaAlta: "Monte Rotondo",
    ventoQuota: "Vento quota",
    aria: "Qualità aria",
    luce: "Luce",
    impiantiLiveTitolo: "Impianti e piste",
    apriBollettino: "Bollettino impianti ↗",
    apriWebcamSito: "Webcam ufficiali ↗",
    neveSatTitolo: "Neve da satellite",
    climaTitolo: "Clima 12 mesi (ERA5)",
    climaCarica: "Apri per caricare i dati ERA5 degli ultimi 12 mesi.",
    guidaTitolo: "Guida Campo Felice",
    tabWebcam: "Webcam",
    tabPiste: "Piste",
    tabSentieri: "Sentieri CAI",
    tabParco: "Parco & Info",
    webcamIntro: "11 webcam ufficiali posizionate sugli impianti: clicca una card o un segnaposto blu-petrolio sulla mappa per aprirla in diretta.",
    webcamFonteLink: "Pagina ufficiale webcam campofelice.it ↗",
    legendaTitolo: "Legenda mappa",
    pistaBlu: "Pista facile (blu)",
    pistaRossa: "Pista media (rossa)",
    pistaNera: "Pista difficile (nera)",
    snowpark: "Snowpark / bob",
    impianti: "Impianti di risalita",
    galleria: "Galleria Serralunga (SS696)",
    legendaCam: "Webcam ufficiale live",
    sentieriIntro: "Sentieri escursionistici CAI mappati su OpenStreetMap con quote e dislivelli reali dal Copernicus DEM GLO-30. Clicca un sentiero per centrarlo sulla mappa.",
    parcoTitolo: "Parco Naturale Regionale Sirente-Velino",
    parcoTesto: "Campo Felice è un ampio altopiano carsico a 1.530 m nel comune di Rocca di Cambio (AQ), circondato da vette oltre i 2.000 m come Monte Cagno (2.153 m), Monte Cefalone (2.142 m) e Monte Rotondo (2.060 m). L'area alterna praterie d'alta quota, faggete montane e il Laghetto stagionale.",
    accessoTitolo: "Come arrivare e parcheggi",
    accessoRoma: "Da Roma / L'Aquila: Autostrada A24 uscita Tornimparte, poi SR 696 fino alla piana di Campo Felice.",
    accessoRocca: "Da Rocca di Cambio / Altopiano delle Rocche: SR 696 attraverso la Galleria del Serralunga.",
    accessoParcheggi: "Parcheggi pubblici (OSM): piazzali principali alla base impianti di Campo Felice (1.535 m) e al Piazzale Brecciara (1.420 m).",
    busTitolo: "Autobus e trasporto pubblico",
    busTua: "TUA Abruzzo: collegamenti extraurbani regionali da L'Aquila e Avezzano verso l'Altopiano delle Rocche (Rocca di Cambio, Rocca di Mezzo) e Lucoli.",
    busNota: "Per raggiungere la piana di Campo Felice dalle fermate dei paesi vicini si prosegue lungo la SR 696.",
    busFermateTitolo: "Fermate vicine mappate su OpenStreetMap:",
    busLinkTua: "Linee e orari TUA Abruzzo ↗",
    busLinkTuaHome: "Portale TUA Abruzzo ↗",
    sicurezzaTitolo: "Sicurezza in montagna",
    sicNue: "Numero Unico di Emergenza (attiva anche il Soccorso Alpino CNSAS Abruzzo)",
    sicValanghe: "Bollettino neve e valanghe",
    wcAggiorna: "Aggiorna",
    wcApriLive: "Apri diretta / HD ↗",
    wcFallback: "Anteprima temporaneamente non disponibile.",
    wcAggiornamento: "Immagine più recente pubblicata dalla webcam ufficiale. Quando è presente, la data e l'ora del fotogramma sono indicate nell'immagine.",
    quotaSlm: "m s.l.m.",
    fasi: { giorno: "Giorno", alba: "Alba", tramonto: "Tramonto", notte: "Notte" },
    aqi: ["Buona", "Discreta", "Moderata", "Scarsa", "Molto scarsa"],
    mesi: ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"],
  },
  en: {
    sottotitolo: "Sirente-Velino Park · Abruzzo",
    cercaPlaceholder: "Search peak, lift, webcam...",
    tutti: "All",
    webcam: "Webcams",
    stazione: "Ski",
    cime: "Peaks",
    natura: "Nature",
    cultura: "Culture",
    neve: "Snow",
    meteoPianaTitolo: "Basin (1,530 m) & Summit (2,060 m)",
    condizioni: "Weather",
    vento: "Basin wind",
    quotaAlta: "Monte Rotondo",
    ventoQuota: "Summit wind",
    aria: "Air quality",
    luce: "Light",
    impiantiLiveTitolo: "Lifts & slopes",
    apriBollettino: "Official lift bulletin ↗",
    apriWebcamSito: "Official webcams ↗",
    neveSatTitolo: "Satellite snow cover",
    climaTitolo: "12-Month Climate (ERA5)",
    climaCarica: "Expand to load ERA5 climate data for the past 12 months.",
    guidaTitolo: "Campo Felice Guide",
    tabWebcam: "Webcams",
    tabPiste: "Slopes",
    tabSentieri: "CAI Trails",
    tabParco: "Park & Info",
    webcamIntro: "11 official webcams placed at their exact lift stations: tap a card or any teal camera pin on the map to view live.",
    webcamFonteLink: "Official campofelice.it webcam page ↗",
    legendaTitolo: "Map legend",
    pistaBlu: "Easy run (blue)",
    pistaRossa: "Intermediate (red)",
    pistaNera: "Advanced (black)",
    snowpark: "Snowpark / sled",
    impianti: "Ski lifts",
    galleria: "Serralunga Tunnel (SS696)",
    legendaCam: "Official live webcam",
    sentieriIntro: "CAI hiking trails from OpenStreetMap with verified elevation range and gain from Copernicus DEM GLO-30. Tap a trail to center the map.",
    parcoTitolo: "Sirente-Velino Regional Nature Park",
    parcoTesto: "Campo Felice is a broad karst plateau at 1,530 m in Rocca di Cambio (AQ), framed by peaks above 2,000 m including Monte Cagno (2,153 m), Monte Cefalone (2,142 m), and Monte Rotondo (2,060 m), combining alpine pastures, beech forests, and the seasonal Laghetto.",
    accessoTitolo: "Getting here & parking",
    accessoRoma: "From Rome / L'Aquila: A24 motorway exit Tornimparte, then SR 696 to the Campo Felice plateau.",
    accessoRocca: "From Rocca di Cambio / Altopiano delle Rocche: SR 696 through the Serralunga Tunnel.",
    accessoParcheggi: "Public parking (OSM): main lots at the Campo Felice lift base (1,535 m) and Piazzale Brecciara (1,420 m).",
    busTitolo: "Public transport & buses",
    busTua: "TUA Abruzzo: regional buses from L'Aquila and Avezzano to the Altopiano delle Rocche (Rocca di Cambio, Rocca di Mezzo) and Lucoli.",
    busNota: "From the stops in the nearby villages, continue along the SR 696 to reach the Campo Felice plain.",
    busFermateTitolo: "Nearby stops mapped on OpenStreetMap:",
    busLinkTua: "TUA Abruzzo lines & timetables ↗",
    busLinkTuaHome: "TUA Abruzzo website ↗",
    sicurezzaTitolo: "Mountain safety",
    sicNue: "European Emergency Number (also dispatches CNSAS Abruzzo Mountain Rescue)",
    sicValanghe: "Snow & avalanche bulletin",
    wcAggiorna: "Refresh",
    wcApriLive: "Open live / HD ↗",
    wcFallback: "Live preview temporarily unavailable.",
    wcAggiornamento: "Latest image published by the official webcam. When available, the date and time of the frame are shown in the image.",
    quotaSlm: "m a.s.l.",
    fasi: { giorno: "Daylight", alba: "Dawn", tramonto: "Dusk", notte: "Night" },
    aqi: ["Good", "Fair", "Moderate", "Poor", "Very poor"],
    mesi: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  },
};

function descriviWmo(code, lingua) {
  const it = lingua === "it";
  if (code === 0) return it ? "Sereno" : "Clear sky";
  if (code <= 3) return it ? "Parz. nuvoloso" : "Partly cloudy";
  if (code === 45 || code === 48) return it ? "Nebbia" : "Fog";
  if (code >= 51 && code <= 67) return it ? "Pioggia" : "Rain";
  if (code >= 71 && code <= 77) return it ? "Neve" : "Snow";
  if (code >= 80 && code <= 82) return it ? "Rovesci" : "Showers";
  if (code >= 85 && code <= 86) return it ? "Rovesci di neve" : "Snow showers";
  if (code >= 95) return it ? "Temporale" : "Thunderstorm";
  return it ? "Variabile" : "Variable";
}

function descriviAqi(val, lingua) {
  const labels = TESTI[lingua].aqi;
  if (!Number.isFinite(val)) return "--";
  if (val <= 20) return `${labels[0]} (${val})`;
  if (val <= 40) return `${labels[1]} (${val})`;
  if (val <= 60) return `${labels[2]} (${val})`;
  if (val <= 80) return `${labels[3]} (${val})`;
  return `${labels[4]} (${val})`;
}

async function avvia() {
  const [areaRes, luoghiRes, webcamRes, sentieriRes, lineeImpiantiRes] = await Promise.all([
    fetch("dati/area.json"),
    fetch("dati/luoghi.json"),
    fetch("dati/webcam.json"),
    fetch("dati/sentieri.json"),
    fetch("dati/impianti-linee.json"),
  ]);
  if (!areaRes.ok || !luoghiRes.ok) throw new Error("Impossibile caricare i dati della mappa");
  const area = await areaRes.json();
  const { luoghi } = await luoghiRes.json();
  const webcamData = webcamRes.ok ? await webcamRes.json() : { webcam: [] };
  const sentieriData = sentieriRes.ok ? await sentieriRes.json() : { sentieri: [] };
  const webcams = webcamData.webcam || [];
  const sentieri = sentieriData.sentieri || [];
  const lineeImpianti = lineeImpiantiRes.ok ? (await lineeImpiantiRes.json()).impianti || [] : [];

  const appEl = document.getElementById("app");
  const mappaEl = document.getElementById("mappa");
  const tessereEl = document.getElementById("tessere");
  const pinsEl = document.getElementById("pins");
  const impiantiCanvas = document.getElementById("impianti-anim");
  const animazioneImpianti = impiantiCanvas && lineeImpianti.length
    ? creaAnimazioneImpianti({ canvas: impiantiCanvas, mappaEl, linee: lineeImpianti, nativo: area.tile.nativo })
    : null;
  if (animazioneImpianti) window.__campoFeliceImpianti = () => animazioneImpianti.stato();
  const schedaEl = document.getElementById("scheda");
  const schedaWcEl = document.getElementById("scheda-webcam");
  const guidaEl = document.getElementById("guida");
  const cercaPanel = document.getElementById("pannello-cerca");
  const inputCerca = document.getElementById("input-cerca");
  const listaLuoghi = document.getElementById("lista-luoghi");

  let lingua = "it";
  let gruppoAttivo = "tutti";
  let selezionato = null;
  let webcamAttiva = null;
  let meteoLive = null;
  let impiantiLive = null;
  let ultimoAggiornamentoImpiantiMs = 0;
  const INTERVALLO_IMPIANTI_MS = 5 * 60 * 1000;
  const escapeHtml = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  let neveSatLive = null;
  let climaCaricato = false;
  let climaDati = null;
  let soleLive = null;
  let ariaLive = null;
  let valangheLive = null;
  let allerteLive = null;
  let terremotiLive = null;
  let incendiLive = null;
  let carburantiLive = null;
  let quotaLive = null;
  let sentieroSelezionato = null;
  let timbroAttivo = null;

  // Stato manto nevoso della mappa (automatico da satellite / piste / Open-Meteo; param URL solo per test/preview)
  const params = new URLSearchParams(window.location.search);
  const overrideStagione = params.get("stagione");
  let stagioneAttiva = scegliStagioneMappa({ tile: area.tile, overrideStagione });

  const NATIVO = area.tile.nativo;
  const TS = area.tile.dimensione;
  const ZMIN = area.tile.zoomMin;
  const ZMAX = area.tile.zoomMax;
  const BBOX = area.bboxArt;

  const stato = {
    zoom: 5.4,
    cx: area.centro.artX,
    cy: area.centro.artY,
  };

  function limitiZoom() {
    const w = mappaEl.clientWidth || window.innerWidth;
    const h = mappaEl.clientHeight || window.innerHeight;
    const fit = zoomAdatto(BBOX, w, h, NATIVO);
    return { min: Math.max(ZMIN, fit - 0.35), max: ZMAX + 0.15, fit };
  }

  function centraMappa() {
    const lim = limitiZoom();
    stato.zoom = Math.max(lim.min, Math.min(ZMAX - 0.5, lim.fit + 0.15));
    stato.cx = area.centro.artX;
    stato.cy = area.centro.artY;
    aggiornaVista();
  }

  // Sfondo della mappa: di giorno segue la stagione (estate / neve), ad alba, tramonto e notte segue la luce automatica
  const SFONDO_LUCE = { alba: "#b9a9a6", tramonto: "#a8908f", notte: "#0f1a26" };
  const COLORE_TEMA = { giorno: "#d4dfe6", alba: "#b9a9a6", tramonto: "#a8908f", notte: "#0f1a26" };
  function applicaSfondoMappa() {
    const fase = document.documentElement.dataset.luce || "giorno";
    if (SFONDO_LUCE[fase]) mappaEl.style.background = SFONDO_LUCE[fase];
    else mappaEl.style.background = stagioneAttiva === "neve" ? (area.tile.sfondoNeve || "#d8e4ef") : (area.tile.sfondo || "#d4dfe6");
  }

  const tileCache = new Map();
  let tileBaseAttiva = baseTilePerStagione(stagioneAttiva);
  mappaEl.dataset.stagione = stagioneAttiva;
  animazioneImpianti?.impostaNeve?.(stagioneAttiva !== "estate");

  function zoomMaxPerStagione(stagione) {
    if (stagione === "neve-reale" && Number.isFinite(area.tile.zoomMaxNeveReale)) {
      return area.tile.zoomMaxNeveReale;
    }
    return ZMAX;
  }

  function aggiornaStagioneMappa() {
    const prossima = scegliStagioneMappa({
      neveSat: neveSatLive,
      meteo: meteoLive,
      impianti: impiantiLive,
      tile: area.tile,
      overrideStagione,
    });
    if (stagioneAttiva === prossima) return;
    stagioneAttiva = prossima;
    mappaEl.dataset.stagione = stagioneAttiva;
    animazioneImpianti?.impostaNeve?.(stagioneAttiva !== "estate");
    tileBaseAttiva = baseTilePerStagione(stagioneAttiva);
    const zCap = zoomMaxPerStagione(stagioneAttiva);
    applicaSfondoMappa();
    for (const [key, img] of [...tileCache.entries()]) {
      const zKey = Number(key.split("/")[0]);
      if (zKey > zCap) {
        img.remove();
        tileCache.delete(key);
      } else {
        img.style.display = "";
        img.src = tileBaseAttiva + key + "." + area.tile.formato;
      }
    }
    renderTessere();
  }

  function renderTessere() {
    const w = mappaEl.clientWidth || window.innerWidth;
    const h = mappaEl.clientHeight || window.innerHeight;
    const s = 2 ** (stato.zoom - NATIVO);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const dprBoost = dpr >= 1.75 ? 0.75 : dpr >= 1.25 ? 0.35 : 0;
    const zCap = zoomMaxPerStagione(stagioneAttiva);
    const zInt = Math.max(ZMIN, Math.min(zCap, Math.round(stato.zoom + dprBoost)));
    const scaleZ = 2 ** (NATIVO - zInt);
    const span = TS * scaleZ;

    const artLeft = stato.cx - w / (2 * s);
    const artRight = stato.cx + w / (2 * s);
    const artTop = stato.cy - h / (2 * s);
    const artBottom = stato.cy + h / (2 * s);

    const txMin = Math.max(Math.floor(BBOX[0] / span), Math.floor(artLeft / span));
    const txMax = Math.min(Math.floor((BBOX[2] - 1) / span), Math.floor(artRight / span));
    const tyMin = Math.max(Math.floor(BBOX[1] / span), Math.floor(artTop / span));
    const tyMax = Math.min(Math.floor((BBOX[3] - 1) / span), Math.floor(artBottom / span));

    const visibili = new Set();
    const cssScale = scaleZ * s;

    for (let ty = tyMin; ty <= tyMax; ty++) {
      for (let tx = txMin; tx <= txMax; tx++) {
        const key = zInt + "/" + tx + "/" + ty;
        visibili.add(key);
        let img = tileCache.get(key);
        if (!img) {
          img = document.createElement("img");
          img.className = "tile";
          img.width = TS;
          img.height = TS;
          img.decoding = "async";
          img.alt = "";
          img.src = tileBaseAttiva + key + "." + area.tile.formato;
          img.addEventListener("error", () => { img.style.display = "none"; });
          tileCache.set(key, img);
          tessereEl.appendChild(img);
        }
        const sx = (tx * span - stato.cx) * s + w / 2;
        const sy = (ty * span - stato.cy) * s + h / 2;
        img.style.transform = "translate3d(" + sx.toFixed(2) + "px," + sy.toFixed(2) + "px,0) scale(" + (cssScale + 0.002).toFixed(5) + ")";
        img.style.display = "";
      }
    }

    for (const [key, img] of tileCache.entries()) {
      if (!visibili.has(key)) img.style.display = "none";
    }
  }

  // Ridisegno sicuro dopo la chiusura di pannelli o il ritorno alla pagina (Safari/iOS può scartare i livelli grafici)
  let ridisegnoProgrammato = 0;
  function ridisegnaMappa() {
    if (ridisegnoProgrammato) return;
    ridisegnoProgrammato = requestAnimationFrame(() => {
      ridisegnoProgrammato = 0;
      aggiornaVista();
      animazioneImpianti?.ridisegna?.();
    });
  }
  window.addEventListener("pageshow", ridisegnaMappa);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      ridisegnaMappa();
      if (Date.now() - ultimoAggiornamentoImpiantiMs >= INTERVALLO_IMPIANTI_MS) {
        aggiornaSoloImpianti();
      }
    }
  });

  function nascondiPin(btn) {
    btn.classList.remove("visibile");
    btn.setAttribute("aria-hidden", "true");
    btn.tabIndex = -1;
  }

  function mostraPin(btn) {
    btn.style.display = "inline-flex";
    btn.classList.add("visibile");
    btn.removeAttribute("aria-hidden");
    btn.tabIndex = 0;
  }

  // Costruzione pin luoghi + pin webcam ufficiali sulla mappa
  const pinEls = new Map();
  for (const l of luoghi) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pin compatto";
    btn.dataset.id = l.id;
    btn.dataset.gruppo = l.gruppo;
    if (l.logo) {
      // Badge con logo ufficiale (es. logo ufficiale): cerchio centrato sul punto, etichetta sotto
      btn.classList.add("logo");
      btn.innerHTML = '<img class="pin-logo" alt="" decoding="async"><span class="pin-lbl"></span>';
      const img = btn.querySelector(".pin-logo");
      img.src = l.logo;
      img.alt = l.logoAlt || l.nome;
      btn.setAttribute("aria-label", l.nome);
      btn.title = l.nome;
    } else {
      btn.innerHTML = '<span class="pin-dot" aria-hidden="true"></span><span class="pin-lbl"></span>';
    }
    btn.querySelector(".pin-lbl").textContent = l.nome;
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      apriScheda(l, true);
    });
    pinsEl.appendChild(btn);
    pinEls.set(l.id, btn);
  }

  const wcPinEls = new Map();
  for (const wc of webcams) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pin webcam compatto";
    btn.dataset.id = wc.id;
    btn.dataset.gruppo = "webcam";
    btn.title = wc.nome + " (" + wc.altitudineUfficialeM + " m)";
    btn.innerHTML = '<span class="pin-cam-ico" aria-hidden="true">' + CAM_SVG + '</span><span class="pin-lbl"></span>';
    btn.querySelector(".pin-lbl").textContent = wc.nome;
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      apriWebcam(wc, true);
    });
    pinsEl.appendChild(btn);
    wcPinEls.set(wc.id, btn);
  }

  function luogoVisibile(l) {
    if (gruppoAttivo === "tutti") return true;
    if (gruppoAttivo === "webcam") return false;
    if (gruppoAttivo === "cultura") return l.gruppo === "cultura" || l.gruppo === "collegamenti";
    return l.gruppo === gruppoAttivo;
  }

  function webcamVisibile() {
    return gruppoAttivo === "tutti" || gruppoAttivo === "webcam";
  }

  function renderPins() {
    const w = mappaEl.clientWidth || window.innerWidth;
    const h = mappaEl.clientHeight || window.innerHeight;
    const s = 2 ** (stato.zoom - NATIVO);
    const lim = limitiZoom();
    // Comparsa progressiva basata sullo zoom relativo alla panoramica (uguale su mobile e PC)
    const livello = livelloPin(stato.zoom, lim.fit);
    const filtroEsplicito = gruppoAttivo !== "tutti";
    const mostraLuoghiBase = filtroEsplicito || livello.principali;
    const mostraTuttiLuoghi = filtroEsplicito || livello.dettaglio;
    const mostraWebcam = gruppoAttivo === "webcam" || livello.webcam;

    const occupati = [];
    const urta = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);

    const priorita = (l) => (selezionato?.id === l.id ? 0 : l.id === "campo-felice" ? 1 : luogoPrincipale(l) ? 2 : l.gruppo === "cime" ? 3 : l.gruppo === "stazione" ? 4 : 5);
    const ordinati = [...luoghi].sort((a, b) => priorita(a) - priorita(b));

    for (const l of ordinati) {
      const btn = pinEls.get(l.id);
      const attivo = selezionato?.id === l.id;
      const prio = priorita(l);
      const consentitoDaZoom = attivo || mostraTuttiLuoghi || (mostraLuoghiBase && luogoPrincipale(l));
      if (!luogoVisibile(l) || !consentitoDaZoom) {
        nascondiPin(btn);
        continue;
      }
      const sx = (l.artX - stato.cx) * s + w / 2;
      const sy = (l.artY - stato.cy) * s + h / 2;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) {
        nascondiPin(btn);
        continue;
      }
      // Ingombro del solo marcatore compatto (dimensione fissa in px CSS, indipendente dallo zoom)
      const box = { l: sx - 15, r: sx + 15, t: sy - 30, b: sy + 2 };
      const collide = !attivo && occupati.some((o) => urta(box, o));
      if (collide) {
        nascondiPin(btn);
        continue;
      }

      btn.classList.toggle("attivo", attivo);
      btn.classList.toggle("compatto", !attivo);
      mostraPin(btn);
      btn.style.left = sx.toFixed(1) + "px";
      btn.style.top = sy.toFixed(1) + "px";
      btn.style.zIndex = attivo ? "25" : "10";
      occupati.push(box);
    }

    // Pin webcam: nascosti in panoramica per mappa pulita, compaiono allo zoom o con filtro Webcam
    for (const wc of webcams) {
      const btn = wcPinEls.get(wc.id);
      const attivo = webcamAttiva?.id === wc.id;
      if (!webcamVisibile() || (!attivo && !mostraWebcam)) {
        nascondiPin(btn);
        continue;
      }
      const sx = (wc.artX - stato.cx) * s + w / 2;
      const sy = (wc.artY - stato.cy) * s + h / 2;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) {
        nascondiPin(btn);
        continue;
      }
      const box = { l: sx - 16, r: sx + 16, t: sy - 32, b: sy + 2 };
      const collide = !attivo && occupati.some((o) => urta(box, o));
      if (collide) {
        nascondiPin(btn);
        continue;
      }

      btn.classList.toggle("attivo", attivo);
      btn.classList.toggle("compatto", !attivo);
      mostraPin(btn);
      btn.style.left = sx.toFixed(1) + "px";
      btn.style.top = sy.toFixed(1) + "px";
      btn.style.zIndex = attivo ? "28" : gruppoAttivo === "webcam" ? "16" : "12";
      occupati.push(box);
    }
  }

  function aggiornaVista() {
    const lim = limitiZoom();
    stato.zoom = Math.max(lim.min, Math.min(lim.max, stato.zoom));
    const [cx, cy] = limitaCentro(stato.cx, stato.cy, BBOX);
    stato.cx = cx;
    stato.cy = cy;
    renderTessere();
    renderPins();
    animazioneImpianti?.impostaVista({ cx: stato.cx, cy: stato.cy, zoom: stato.zoom });
  }

  function chiudiPannelliMobile() {
    if (window.innerWidth <= 680) {
      guidaEl.hidden = true;
      document.getElementById("btn-guida").setAttribute("aria-expanded", "false");
      document.getElementById("btn-webcam").setAttribute("aria-expanded", "false");
      document.getElementById("meteo-dettagli").hidden = true;
      document.getElementById("meteo-toggle").setAttribute("aria-expanded", "false");
    }
  }


  // Timbri estivi Campo Felice (localStorage + GPS)
  const timbriEl = document.getElementById("timbri");
  function leggiTimbri() {
    try { return JSON.parse(localStorage.getItem(CHIAVE_TIMBRI) || "{}"); } catch { return {}; }
  }
  function salvaTimbri(m) {
    try { localStorage.setItem(CHIAVE_TIMBRI, JSON.stringify(m)); } catch {}
  }

  function aggiornaRiquadroTimbro(tb) {
    timbroAttivo = tb || null;
    const box = document.getElementById("scheda-timbro");
    if (!box) return;
    if (!tb) { box.hidden = true; return; }
    const en = lingua === "en";
    const salvati = leggiTimbri();
    const preso = Boolean(salvati[tb.id]);
    document.getElementById("scheda-timbro-icona").innerHTML = svgIconaTimbro(tb.icona);
    document.getElementById("scheda-timbro-titolo").textContent = (en ? "Summer stamp: " : "Timbro estivo: ") + (en ? tb.nomeEn : tb.nome);
    const esitoEl = document.getElementById("scheda-timbro-esito");
    esitoEl.classList.remove("ok", "err");
    esitoEl.textContent = preso
      ? (en ? "Collected on " + new Date(salvati[tb.id]).toLocaleDateString("en-GB") : "Timbrato il " + new Date(salvati[tb.id]).toLocaleDateString("it-IT"))
      : (en ? "Summer hiking route · reach this spot and tap Stamp here (GPS)." : "Itinerario escursionistico estivo · raggiungi la meta e premi Timbra qui (GPS).");
    const btn = document.getElementById("scheda-timbro-btn");
    btn.textContent = preso ? (en ? "Stamped ✓" : "Già timbrato ✓") : (en ? "Stamp here (GPS)" : "Timbra qui (GPS)");
    btn.disabled = preso;
    box.hidden = false;
  }

  function tentaTimbroGps() {
    if (!timbroAttivo) return;
    const en = lingua === "en";
    const esitoEl = document.getElementById("scheda-timbro-esito");
    const btn = document.getElementById("scheda-timbro-btn");
    if (!navigator.geolocation) {
      esitoEl.classList.add("err");
      esitoEl.textContent = en ? "GPS not available on this device." : "GPS non disponibile su questo dispositivo.";
      return;
    }
    btn.disabled = true;
    esitoEl.classList.remove("ok", "err");
    esitoEl.textContent = en ? "Checking GPS position…" : "Verifica posizione GPS…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const res = esitoTimbro(pos.coords.latitude, pos.coords.longitude, timbroAttivo);
        if (res.ok) {
          const salvati = leggiTimbri();
          salvati[timbroAttivo.id] = Date.now();
          salvaTimbri(salvati);
          esitoEl.classList.add("ok");
          esitoEl.textContent = en ? "Stamp collected!" : "Timbro raccolto!";
          aggiornaPannelloTimbri();
          aggiornaRiquadroTimbro(timbroAttivo);
          popolaGuidaSentieri();
        } else {
          btn.disabled = false;
          esitoEl.classList.add("err");
          esitoEl.textContent = en
            ? `You are ${formattaDistanza(res.distanzaM, "en")} away (within ${res.raggioM} m required).`
            : `Sei a ${formattaDistanza(res.distanzaM, "it")} dalla meta (serve entro ${res.raggioM} m).`;
        }
      },
      () => {
        btn.disabled = false;
        esitoEl.classList.add("err");
        esitoEl.textContent = en ? "Location permission denied or unavailable." : "Permesso posizione negato o GPS non disponibile.";
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  }

  function aggiornaPannelloTimbri() {
    if (!timbriEl) return;
    const en = lingua === "en";
    const salvati = leggiTimbri();
    const presi = TIMBRI_CF.filter((t) => salvati[t.id]).length;
    const badge = document.getElementById("btn-timbri-count");
    if (badge) badge.textContent = `${presi}/${TIMBRI_CF.length}`;
    document.getElementById("timbri-titolo").textContent = en ? "Summer Stamps · Campo Felice" : "Timbri estivi · Campo Felice";
    const gradoEl = document.getElementById("timbri-grado");
    gradoEl.innerHTML = `<span>${gradoTimbri(presi, lingua)}</span><strong>${presi}/${TIMBRI_CF.length}</strong>`;
    document.getElementById("timbri-barra-fill").style.width = Math.round((presi / TIMBRI_CF.length) * 100) + "%";
    document.getElementById("timbri-spiega").textContent = en
      ? "Summer hiking itineraries across the 6 peaks above 1,900 m, the dinosaur footprints and natural landmarks around Campo Felice. Tap a badge to open it on the map."
      : "Itinerari escursionistici estivi sulle 6 cime oltre i 1.900 m, le impronte di dinosauro e i luoghi naturali attorno a Campo Felice. Tocca un badge per aprirlo sulla mappa.";
    const btnCond = document.getElementById("timbri-condividi");
    if (btnCond) btnCond.textContent = en ? "Share progress" : "Condividi progressi";

    const grid = document.getElementById("timbri-collezione");
    grid.innerHTML = "";
    for (const tb of TIMBRI_CF) {
      const preso = Boolean(salvati[tb.id]);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "timbro-card" + (preso ? " preso" : "");
      card.innerHTML = `
        <span class="timbro-ico">${svgIconaTimbro(tb.icona)}</span>
        <span class="timbro-nome"></span>
        <span class="timbro-quota">${tb.quota}</span>
      `;
      card.querySelector(".timbro-nome").textContent = en ? tb.nomeEn : tb.nome;
      card.title = en ? tb.mottoEn : tb.motto;
      card.addEventListener("click", () => {
        chiudiTimbri();
        const luogo = luoghi.find((l) => l.id === tb.luogoId);
        if (luogo) { apriScheda(luogo, true); return; }
        const st = tb.sentieroId && sentieri.find((s) => s.id === tb.sentieroId);
        if (st) apriSchedaSentiero(st);
      });
      grid.appendChild(card);
    }
  }

  function chiudiTimbri() {
    if (!timbriEl) return;
    timbriEl.hidden = true;
    document.getElementById("btn-timbri")?.setAttribute("aria-expanded", "false");
  }

  function apriTimbri() {
    if (!timbriEl) return;
    const eraAperto = !timbriEl.hidden;
    if (eraAperto) { chiudiTimbri(); return; }
    chiudiGuida();
    chiudiScheda();
    chiudiWebcam();
    if (window.innerWidth <= 680) {
      document.getElementById("meteo-dettagli").hidden = true;
      document.getElementById("meteo-toggle").setAttribute("aria-expanded", "false");
    }
    aggiornaPannelloTimbri();
    timbriEl.hidden = false;
    document.getElementById("btn-timbri")?.setAttribute("aria-expanded", "true");
  }

  document.getElementById("btn-timbri")?.addEventListener("click", apriTimbri);
  document.getElementById("timbri-chiudi")?.addEventListener("click", chiudiTimbri);
  document.getElementById("scheda-timbro-btn")?.addEventListener("click", tentaTimbroGps);
  document.getElementById("timbri-condividi")?.addEventListener("click", async () => {
    const salvati = leggiTimbri();
    const presi = TIMBRI_CF.filter((t) => salvati[t.id]).length;
    const testo = testoCondivisioneTimbri(presi, TIMBRI_CF.length, lingua);
    const esito = document.getElementById("timbri-condividi-esito");
    try {
      if (navigator.share) {
        await navigator.share({ text: testo, url: location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(testo + " " + location.href);
        esito.textContent = lingua === "en" ? "Copied!" : "Copiato!";
        setTimeout(() => { esito.textContent = ""; }, 2500);
      }
    } catch {}
  });

  function scaricaGpxSentiero(st) {
    if (!st?.trattiGeo?.length) return;
    const en = lingua === "en";
    const nome = "CAI " + st.ref + " — " + (en ? st.titoloEn : st.titolo);
    const xml = creaGpx({ nome, tratti: st.trattiGeo });
    const blob = new Blob([xml], { type: "application/gpx+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeFileGpx(st.ref, st.titolo);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function aggiornaRiquadroProfilo(st) {
    const box = document.getElementById("scheda-profilo");
    if (!box) return;
    if (!st || !Array.isArray(st.profilo) || !st.profilo.length) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const en = lingua === "en";
    const parts = [];
    if (Number.isFinite(st.dislivelloPosM)) parts.push(`D+ ${st.dislivelloPosM} m`);
    if (Number.isFinite(st.dislivelloNegM)) parts.push(`D− ${st.dislivelloNegM} m`);
    if (Number.isFinite(st.tempoMin)) parts.push((en ? "Est. " : "Tempo CAI ") + formatTempo(st.tempoMin, lingua));
    const svg = svgProfilo(st.profilo, { lang: lingua, quotaMin: st.quotaMinM, quotaMax: st.quotaMaxM });
    const haGpx = Array.isArray(st.trattiGeo) && st.trattiGeo.length > 0;
    box.innerHTML = `
      <div class="profilo-testa">
        <span class="profilo-metriche">${parts.join(" · ")}</span>
        <span class="profilo-readout" aria-live="polite"></span>
      </div>
      ${svg}
      <div class="profilo-azioni">
        <span class="profilo-attr">© OpenStreetMap (ODbL) · Copernicus DEM</span>
        ${haGpx ? `<button type="button" class="btn-gpx">${en ? "Download GPX" : "Scarica GPX"}</button>` : ""}
      </div>
    `;
    box.hidden = false;

    const svgEl = box.querySelector(".profilo-svg");
    const readout = box.querySelector(".profilo-readout");
    if (svgEl && readout) {
      const curs = svgEl.querySelector(".cursore");
      const pt = svgEl.querySelector(".cursore-pt");
      const ml = Number(svgEl.dataset.ml), mr = Number(svgEl.dataset.mr);
      const mt = Number(svgEl.dataset.mt), mb = Number(svgEl.dataset.mb);
      const dMax = Number(svgEl.dataset.dmax) || 1;
      const eMin = Number(svgEl.dataset.emin), eMax = Number(svgEl.dataset.emax);
      const w = 300 - ml - mr, h = 112 - mt - mb;
      const aggiornaCursore = (clientX) => {
        const rect = svgEl.getBoundingClientRect();
        if (!rect.width) return;
        const xSvg = ((clientX - rect.left) / rect.width) * 300;
        const frac = Math.min(1, Math.max(0, (xSvg - ml) / w));
        const dTarget = frac * dMax;
        let best = st.profilo[0], bestDiff = Infinity;
        for (const p of st.profilo) {
          const diff = Math.abs(p[0] - dTarget);
          if (diff < bestDiff) { bestDiff = diff; best = p; }
        }
        const cx = ml + (best[0] / dMax) * w;
        const cy = mt + (1 - (best[1] - eMin) / (eMax - eMin)) * h;
        curs.setAttribute("x1", cx.toFixed(1)); curs.setAttribute("x2", cx.toFixed(1)); curs.hidden = false;
        pt.setAttribute("cx", cx.toFixed(1)); pt.setAttribute("cy", cy.toFixed(1)); pt.hidden = false;
        const kmStr = en ? best[0].toFixed(2) : best[0].toFixed(2).replace(".", ",");
        readout.textContent = `${kmStr} km · ${best[1]} m`;
      };
      svgEl.addEventListener("pointermove", (e) => aggiornaCursore(e.clientX));
      svgEl.addEventListener("pointerdown", (e) => aggiornaCursore(e.clientX));
      svgEl.addEventListener("pointerleave", () => { curs.hidden = true; pt.hidden = true; readout.textContent = ""; });
    }
    const btnGpx = box.querySelector(".btn-gpx");
    if (btnGpx) btnGpx.addEventListener("click", () => scaricaGpxSentiero(st));
  }

  function apriSchedaSentiero(st) {
    chiudiWebcam();
    chiudiPannelliMobile();
    chiudiTimbri();
    selezionato = null;
    sentieroSelezionato = st;
    const en = lingua === "en";
    document.getElementById("scheda-cat").textContent = (en ? "CAI Trail" : "Sentiero CAI") + " " + st.ref;
    document.getElementById("scheda-nome").textContent = en ? st.titoloEn : st.titolo;
    document.getElementById("scheda-quota").textContent = st.lunghezzaKm + " km · " + st.quotaMinM + "–" + st.quotaMaxM + " m (Δ " + st.dislivelloM + " m)";
    const orariEl = document.getElementById("scheda-orari");
    if (orariEl) orariEl.hidden = true;
    document.getElementById("scheda-desc").textContent = en ? st.descrizioneEn : st.descrizione;
    document.getElementById("scheda-coord").textContent = st.centro ? (st.centro.lat.toFixed(4) + "° N, " + st.centro.lon.toFixed(4) + "° E") : "";
    const firstOsm = String(st.osm || "").split(/\s+/)[0];
    const osmEl = document.getElementById("scheda-osm");
    osmEl.hidden = !firstOsm;
    if (firstOsm) osmEl.href = "https://www.openstreetmap.org/" + firstOsm;
    const logoEl = document.getElementById("scheda-logo");
    logoEl.hidden = true;
    logoEl.removeAttribute("src");
    const linkEl = document.getElementById("scheda-link");
    linkEl.innerHTML = "";
    linkEl.hidden = true;
    schedaEl.classList.remove("con-logo");
    aggiornaRiquadroProfilo(st);
    aggiornaRiquadroTimbro(trovaTimbroPerSentiero(st.id));
    schedaEl.hidden = false;
    aggiornaVista();
  }

  function apriScheda(l, centra = false) {
    chiudiWebcam();
    chiudiPannelliMobile();
    selezionato = l;
    sentieroSelezionato = null;
    chiudiTimbri();
    const t = TESTI[lingua];
    document.getElementById("scheda-cat").textContent = lingua === "en" ? l.categoriaEn : l.categoria;
    document.getElementById("scheda-nome").textContent = lingua === "en" ? l.nomeEn : l.nome;
    document.getElementById("scheda-quota").textContent = l.quotaM.toLocaleString("it-IT") + " " + t.quotaSlm;
    const orariEl = document.getElementById("scheda-orari");
    if (orariEl) {
      const orario = l.orari || (l.gruppo === "stazione" ? impiantiLive?.orarioImpianti : null);
      const oraImp = l.gruppo === "stazione" && impiantiLive ? statoImpiantiOra(impiantiLive, Date.now(), lingua) : null;
      if (oraImp?.chiusuraLive) {
        const motivo = oraImp.motivoChiusura;
        const nota = lingua === "en"
          ? (motivo ? `Lifts closed today · Official notice: "${motivo}"` : "Lifts closed today")
          : (motivo ? `Impianti chiusi oggi · Avviso ufficiale: "${motivo}"` : "Impianti chiusi oggi");
        orariEl.textContent = orario
          ? (lingua === "en" ? "Lifts hours: " : "Orario impianti: ") + orario + " · " + nota
          : nota;
        orariEl.hidden = false;
      } else if (orario) {
        const suffisso = oraImp?.fuoriOrario ? " · " + oraImp.etichettaStato : "";
        orariEl.textContent = (lingua === "en" ? "Lifts hours: " : "Orario impianti: ") + orario + suffisso;
        orariEl.hidden = false;
      } else {
        orariEl.hidden = true;
      }
    }
    document.getElementById("scheda-desc").textContent = lingua === "en" ? l.descrizioneEn : l.descrizione;
    document.getElementById("scheda-coord").textContent = l.lat.toFixed(4) + "° N, " + l.lon.toFixed(4) + "° E";
    const osmEl = document.getElementById("scheda-osm");
    osmEl.hidden = !l.osm;
    if (l.osm) osmEl.href = "https://www.openstreetmap.org/" + l.osm;
    const logoEl = document.getElementById("scheda-logo");
    if (l.logo) {
      logoEl.src = l.logo;
      logoEl.alt = (lingua === "en" ? l.logoAltEn : l.logoAlt) || l.nome;
      logoEl.hidden = false;
    } else {
      logoEl.hidden = true;
      logoEl.removeAttribute("src");
    }
    const linkEl = document.getElementById("scheda-link");
    linkEl.innerHTML = "";
    const links = Array.isArray(l.link) ? l.link : [];
    for (const lk of links) {
      if (!/^https:\/\//.test(lk.url)) continue;
      const a = document.createElement("a");
      a.href = lk.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "scheda-link-btn";
      a.textContent = (lingua === "en" ? lk.etichettaEn : lk.etichetta) + " ↗";
      linkEl.appendChild(a);
    }
    linkEl.hidden = links.length === 0;
    schedaEl.classList.toggle("con-logo", Boolean(l.logo));
    aggiornaRiquadroProfilo(null);
    aggiornaRiquadroTimbro(trovaTimbroPerLuogo(l.id));
    schedaEl.hidden = false;
    if (centra) {
      stato.cx = l.artX;
      stato.cy = l.artY;
      if (stato.zoom < 6.0) stato.zoom = 6.2;
    }
    aggiornaVista();
  }

  function chiudiScheda() {
    selezionato = null;
    sentieroSelezionato = null;
    timbroAttivo = null;
    schedaEl.hidden = true;
    renderPins();
    ridisegnaMappa();
  }

  function urlImmagineWebcam(wc, cacheBust = false) {
    const base = WORKER_API ? `${WORKER_API}/api/webcam/img/${encodeURIComponent(wc.id)}` : wc.urlImmagine;
    if (!cacheBust) return base;
    return base + (base.includes("?") ? "&" : "?") + "_t=" + Date.now();
  }

  function apriWebcam(wc, centra = false) {
    chiudiScheda();
    chiudiPannelliMobile();
    webcamAttiva = wc;
    const t = TESTI[lingua];
    const imgEl = document.getElementById("wc-img");
    const fbEl = document.getElementById("wc-fallback");

    document.getElementById("wc-badge").textContent = wc.tipo === "feratel" ? "Webcam 360° Live" : "Webcam Live";
    document.getElementById("wc-nome").textContent = lingua === "en" ? wc.nomeEn : wc.nome;
    document.getElementById("wc-meta").textContent = (lingua === "en" ? wc.luogoEn : wc.luogo) + " · " + wc.altitudineUfficialeM.toLocaleString("it-IT") + " " + t.quotaSlm;
    document.getElementById("wc-desc").textContent = lingua === "en" ? wc.descrizioneEn : wc.descrizione;
    document.getElementById("wc-live-link").href = wc.urlLive;

    fbEl.hidden = true;
    imgEl.style.display = "block";
    imgEl.alt = lingua === "en" ? wc.nomeEn : wc.nome;
    imgEl.onerror = () => {
      imgEl.style.display = "none";
      fbEl.hidden = false;
    };
    imgEl.onload = () => {
      fbEl.hidden = true;
      imgEl.style.display = "block";
    };
    imgEl.src = urlImmagineWebcam(wc, true);

    schedaWcEl.hidden = false;
    if (centra) {
      stato.cx = wc.artX;
      stato.cy = wc.artY;
      if (stato.zoom < 6.1) stato.zoom = 6.3;
    }
    aggiornaVista();
  }

  function chiudiWebcam() {
    webcamAttiva = null;
    schedaWcEl.hidden = true;
    renderPins();
    ridisegnaMappa();
  }

  document.getElementById("scheda-chiudi").addEventListener("click", chiudiScheda);
  document.getElementById("wc-chiudi").addEventListener("click", chiudiWebcam);
  document.getElementById("wc-aggiorna").addEventListener("click", () => {
    if (webcamAttiva) apriWebcam(webcamAttiva, false);
  });

  // Pannello Guida a Tab (Webcam, Piste, Sentieri CAI, Parco & Info)
  let tabGuidaAttivo = "webcam";
  function selezionaTabGuida(tab) {
    tabGuidaAttivo = tab;
    for (const b of document.querySelectorAll(".guida-tab")) {
      const ok = b.dataset.tab === tab;
      b.classList.toggle("attiva", ok);
      b.setAttribute("aria-selected", String(ok));
    }
    for (const p of document.querySelectorAll(".guida-sez")) {
      p.hidden = p.dataset.panel !== tab;
    }
  }

  function apriGuida(tab = "piste") {
    const giaApertoSuTab = !guidaEl.hidden && tabGuidaAttivo === tab;
    if (giaApertoSuTab) {
      chiudiGuida();
      return;
    }
    if (window.innerWidth <= 680) {
      chiudiScheda();
      chiudiWebcam();
      document.getElementById("meteo-dettagli").hidden = true;
      document.getElementById("meteo-toggle").setAttribute("aria-expanded", "false");
    }
    selezionaTabGuida(tab);
    guidaEl.hidden = false;
    document.getElementById("btn-guida").setAttribute("aria-expanded", String(tab !== "webcam"));
    document.getElementById("btn-webcam").setAttribute("aria-expanded", String(tab === "webcam"));
  }

  function chiudiGuida() {
    guidaEl.hidden = true;
    document.getElementById("btn-guida").setAttribute("aria-expanded", "false");
    document.getElementById("btn-webcam").setAttribute("aria-expanded", "false");
    ridisegnaMappa();
  }

  document.getElementById("btn-guida").addEventListener("click", () => apriGuida("piste"));
  document.getElementById("btn-webcam").addEventListener("click", () => apriGuida("webcam"));
  document.getElementById("guida-chiudi").addEventListener("click", chiudiGuida);
  for (const b of document.querySelectorAll(".guida-tab")) {
    b.addEventListener("click", () => selezionaTabGuida(b.dataset.tab));
  }

  function popolaGuidaWebcam() {
    const grid = document.getElementById("lista-webcam");
    grid.innerHTML = "";
    for (const wc of webcams) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "wc-card";
      const img = document.createElement("img");
      img.src = urlImmagineWebcam(wc, false);
      img.alt = lingua === "en" ? wc.nomeEn : wc.nome;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => { img.style.visibility = "hidden"; };
      const info = document.createElement("div");
      info.className = "wc-card-info";
      const strong = document.createElement("strong");
      strong.textContent = lingua === "en" ? wc.nomeEn : wc.nome;
      const span = document.createElement("span");
      span.textContent = (lingua === "en" ? wc.luogoEn : wc.luogo) + " · " + wc.altitudineUfficialeM + " m";
      info.append(strong, span);
      card.append(img, info);
      card.addEventListener("click", () => {
        chiudiGuida();
        apriWebcam(wc, true);
      });
      grid.appendChild(card);
    }
  }

  function popolaGuidaSentieri() {
    const ul = document.getElementById("lista-sentieri");
    ul.innerHTML = "";
    for (const st of sentieri) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sentiero-btn";
      btn.innerHTML = `
        <div class="sentiero-top">
          <span class="sentiero-ref">CAI ${st.ref}</span>
          <span class="sentiero-stats">${st.lunghezzaKm} km · ${st.quotaMinM}–${st.quotaMaxM} m (Δ ${st.dislivelloM} m)</span>
        </div>
        <div class="sentiero-titolo"></div>
        <p class="sentiero-desc"></p>
      `;
      btn.querySelector(".sentiero-titolo").textContent = lingua === "en" ? st.titoloEn : st.titolo;
      btn.querySelector(".sentiero-desc").textContent = lingua === "en" ? st.descrizioneEn : st.descrizione;
      const tb = trovaTimbroPerSentiero(st.id);
      if (tb) {
        const salvati = leggiTimbri();
        const preso = Boolean(salvati[tb.id]);
        const pill = document.createElement("span");
        pill.className = "sentiero-timbro-pill" + (preso ? " preso" : "");
        pill.textContent = preso
          ? (lingua === "en" ? "✓ Stamp: " : "✓ Timbro: ") + (lingua === "en" ? tb.nomeEn : tb.nome)
          : (lingua === "en" ? "Summer stamp: " : "Timbro estivo: ") + (lingua === "en" ? tb.nomeEn : tb.nome);
        btn.appendChild(pill);
      }
      btn.addEventListener("click", () => {
        if (st.centro?.artX != null) {
          stato.cx = st.centro.artX;
          stato.cy = st.centro.artY;
          if (stato.zoom < 5.8) stato.zoom = 5.9;
        }
        chiudiGuida();
        apriSchedaSentiero(st);
      });
      li.appendChild(btn);
      ul.appendChild(li);
    }
  }

  function aggiornaBoxImpianti(nowMs = Date.now()) {
    const it = lingua === "it";
    const statoEl = document.getElementById("meteo-impianti-stato");
    const orarioEl = document.getElementById("meteo-impianti-orario");
    const avvisoEl = document.getElementById("meteo-impianti-avviso");
    const pillEl = document.getElementById("meteo-imp-pill");
    const guidaBox = document.getElementById("guida-impianti-box");

    if (impiantiLive) {
      const oraImp = statoImpiantiOra(impiantiLive, nowMs, lingua);
      const impTxt = `${impiantiLive.impiantiAperti}/${impiantiLive.impiantiTotali}`;
      const pisTxt = impiantiLive.pisteTotali ? `${impiantiLive.pisteAperte}/${impiantiLive.pisteTotali}` : "--";
      statoEl.textContent = it
        ? `${oraImp.etichettaStato} · Impianti ${impTxt} · Piste ${pisTxt}`
        : `${oraImp.etichettaStato} · Lifts ${impTxt} · Slopes ${pisTxt}`;
      pillEl.textContent = oraImp.pillTesto || ((it ? "Impianti " : "Lifts ") + impTxt);
      pillEl.classList.toggle("chiuso", !oraImp.attiviOra);
      pillEl.hidden = false;
      if (orarioEl) {
        if (impiantiLive.orarioImpianti) {
          orarioEl.textContent = (it ? "Orario impianti: " : "Lifts hours: ") + impiantiLive.orarioImpianti;
          orarioEl.hidden = false;
        } else {
          orarioEl.hidden = true;
        }
      }
      let testoAvviso = "";
      if (oraImp.chiusuraLive) {
        const motivo = oraImp.motivoChiusura;
        testoAvviso = it
          ? (motivo ? `Impianti chiusi oggi · Avviso ufficiale: "${motivo}"` : "Impianti chiusi oggi.")
          : (motivo ? `Lifts closed today · Official notice: "${motivo}"` : "Lifts closed today.");
      } else if (impiantiLive.avvisoLive) {
        testoAvviso = (it ? "Avviso ufficiale: " : "Official notice: ") + impiantiLive.avvisoLive;
      }
      if (avvisoEl) {
        if (testoAvviso) {
          avvisoEl.textContent = testoAvviso;
          avvisoEl.classList.toggle("chiuso", Boolean(oraImp.chiusuraLive));
          avvisoEl.hidden = false;
        } else {
          avvisoEl.hidden = true;
        }
      }
      const rigaOrarioGuida = impiantiLive.orarioImpianti
        ? `<p style="margin-top:4px"><strong>${it ? "Orario impianti:" : "Lifts hours:"}</strong> ${escapeHtml(impiantiLive.orarioImpianti)}</p>`
        : "";
      const rigaAvvisoGuida = testoAvviso
        ? `<p class="meteo-avviso${oraImp.chiusuraLive ? " chiuso" : ""}">${escapeHtml(testoAvviso)}</p>`
        : "";
      guidaBox.innerHTML = `
        <h3>${it ? "Stato impianti e piste live" : "Live lifts & slopes"}</h3>
        <p>${escapeHtml(statoEl.textContent)}</p>
        ${rigaOrarioGuida}
        ${rigaAvvisoGuida}
        <p style="margin-top:6px"><a href="https://www.campofelice.it/ita/impianti.php" target="_blank" rel="noopener noreferrer">${it ? "Dettaglio ufficiale su campofelice.it ↗" : "Official details on campofelice.it ↗"}</a></p>
      `;
    } else {
      statoEl.textContent = it
        ? "Consulta il bollettino ufficiale aggiornato su campofelice.it."
        : "Check the live official bulletin on campofelice.it.";
      pillEl.hidden = true;
      if (orarioEl) orarioEl.hidden = true;
      if (avvisoEl) avvisoEl.hidden = true;
      guidaBox.innerHTML = `
        <h3>${it ? "Comprensorio sciistico Campo Felice" : "Campo Felice Ski Resort"}</h3>
        <p>${it ? "15 impianti di risalita e 44 tracciati piste mappati su OpenStreetMap tra i 1.420 m di Brecciara e i 2.060 m di Monte Rotondo." : "15 ski lifts and 44 mapped slopes on OpenStreetMap from Brecciara (1,420 m) to Monte Rotondo (2,060 m)."}</p>
        <p style="margin-top:6px"><a href="https://www.campofelice.it/ita/impianti.php" target="_blank" rel="noopener noreferrer">${it ? "Bollettino impianti in tempo reale ↗" : "Live lift bulletin ↗"}</a></p>
      `;
    }
  }

  // Ricerca e filtri
  function aggiornaListaRicerca() {
    const q = (inputCerca.value || "").trim().toLowerCase();
    listaLuoghi.innerHTML = "";

    const voci = [];
    if (gruppoAttivo === "tutti" || gruppoAttivo === "webcam") {
      for (const wc of webcams) {
        const nome = lingua === "en" ? wc.nomeEn : wc.nome;
        const luogo = lingua === "en" ? wc.luogoEn : wc.luogo;
        if (!q || nome.toLowerCase().includes(q) || luogo.toLowerCase().includes(q) || "webcam".includes(q)) {
          voci.push({ tipo: "webcam", item: wc, nome: "📷 " + nome, quota: wc.altitudineUfficialeM + " m" });
        }
      }
    }
    if (gruppoAttivo !== "webcam") {
      for (const l of luoghi) {
        if (!luogoVisibile(l)) continue;
        const nome = lingua === "en" ? l.nomeEn : l.nome;
        const cat = lingua === "en" ? l.categoriaEn : l.categoria;
        const alias = String(l.alias || "").toLowerCase();
        if (!q || nome.toLowerCase().includes(q) || cat.toLowerCase().includes(q) || alias.includes(q)) {
          voci.push({ tipo: "luogo", item: l, nome, quota: l.quotaM + " m" });
        }
      }
    }

    for (const v of voci) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const spanNome = document.createElement("span");
      spanNome.textContent = v.nome;
      const spanQ = document.createElement("span");
      spanQ.className = "q";
      spanQ.textContent = v.quota;
      b.append(spanNome, spanQ);
      b.addEventListener("click", () => {
        if (v.tipo === "webcam") apriWebcam(v.item, true);
        else apriScheda(v.item, true);
        if (window.innerWidth <= 680) {
          impostaRicercaAperta(false);
        }
      });
      li.appendChild(b);
      listaLuoghi.appendChild(li);
    }
  }

  // Su schermi stretti il riquadro meteo viene nascosto mentre la ricerca è aperta, così non copre il campo di testo
  function impostaRicercaAperta(aperta) {
    cercaPanel.hidden = !aperta;
    document.getElementById("btn-cerca").setAttribute("aria-expanded", String(aperta));
    appEl.classList.toggle("cerca-aperta", aperta);
  }

  document.getElementById("btn-cerca").addEventListener("click", () => {
    const aperta = cercaPanel.hidden;
    impostaRicercaAperta(aperta);
    if (aperta) {
      aggiornaListaRicerca();
      inputCerca.focus({ preventScroll: true });
    } else {
      ridisegnaMappa();
    }
  });
  inputCerca.addEventListener("input", aggiornaListaRicerca);

  for (const chip of document.querySelectorAll("#filtri .chip")) {
    chip.addEventListener("click", () => {
      gruppoAttivo = chip.dataset.gruppo;
      for (const c of document.querySelectorAll("#filtri .chip")) c.classList.toggle("attivo", c === chip);
      aggiornaListaRicerca();
      renderPins();
    });
  }

  // Cambio lingua IT / EN
  function applicaLingua() {
    const t = TESTI[lingua];
    document.documentElement.lang = lingua;
    document.getElementById("sottotitolo-sito").textContent = t.sottotitolo;
    inputCerca.placeholder = t.cercaPlaceholder;
    document.getElementById("btn-lingua").textContent = lingua === "it" ? "EN" : "IT";
    for (const chip of document.querySelectorAll("#filtri .chip")) {
      const k = chip.dataset.gruppo;
      if (t[k]) chip.textContent = t[k];
    }
    for (const el of document.querySelectorAll("[data-i18n]")) {
      const k = el.dataset.i18n;
      if (t[k]) el.textContent = t[k];
    }
    for (const l of luoghi) {
      pinEls.get(l.id).querySelector(".pin-lbl").textContent = lingua === "en" ? l.nomeEn : l.nome;
      if (l.logo) {
        pinEls.get(l.id).setAttribute("aria-label", lingua === "en" ? l.nomeEn : l.nome);
        pinEls.get(l.id).title = lingua === "en" ? l.nomeEn : l.nome;
      }
    }
    for (const wc of webcams) {
      wcPinEls.get(wc.id).querySelector(".pin-lbl").textContent = lingua === "en" ? wc.nomeEn : wc.nome;
    }
    if (selezionato) apriScheda(selezionato, false);
    if (sentieroSelezionato) apriSchedaSentiero(sentieroSelezionato);
    if (webcamAttiva) apriWebcam(webcamAttiva, false);
    popolaGuidaWebcam();
    popolaGuidaSentieri();
    aggiornaBoxImpianti();
    aggiornaListaRicerca();
    aggiornaLuceEOrario();
    aggiornaTestoMeteo();
    disegnaValanghe();
    disegnaAllerte();
    disegnaLuna();
    disegnaTerremoti();
    disegnaIncendi();
    disegnaCarburanti();
    disegnaQuota();
    disegnaAria();
    disegnaClima();
    aggiornaPannelloTimbri();
    const btnTimbri = document.getElementById("btn-timbri");
    if (btnTimbri) {
      const en = lingua === "en";
      btnTimbri.setAttribute("aria-label", en ? "Summer stamps" : "Timbri estivi");
      btnTimbri.title = en ? "Summer stamps · Campo Felice" : "Timbri estivi · Campo Felice";
    }
    timbriEl?.setAttribute("aria-label", lingua === "en" ? "Campo Felice summer stamps" : "Timbri estivi Campo Felice");
  }

  document.getElementById("btn-lingua").addEventListener("click", () => {
    lingua = lingua === "it" ? "en" : "it";
    applicaLingua();
  });

  // Gestore puntatori iOS Safari / desktop (invariato e verificato)
  const gestore = creaGestorePuntatori();

  mappaEl.addEventListener("pointerdown", (e) => {
    if (e.button && e.button !== 0) return;
    const suPin = Boolean(e.target.closest?.(".pin"));
    if (suPin) return;
    if (e.pointerType === "mouse") { try { mappaEl.setPointerCapture(e.pointerId); } catch {} }
    gestore.giu({ id: e.pointerId, x: e.clientX, y: e.clientY, tipo: e.pointerType || "touch", suPin, now: performance.now() });
  });

  window.addEventListener("pointermove", (e) => {
    const rect = mappaEl.getBoundingClientRect();
    const r = gestore.muovi(
      { id: e.pointerId, x: e.clientX, y: e.clientY, now: performance.now() },
      stato,
      { rect, w: mappaEl.clientWidth, h: mappaEl.clientHeight, nativo: NATIVO, limiti: limitiZoom() }
    );
    if (r.cambiato) {
      stato.zoom = r.zoom;
      stato.cx = r.cx;
      stato.cy = r.cy;
      aggiornaVista();
    }
  });

  const rilasciaPuntatore = (e) => {
    const r = gestore.su({ id: e.pointerId, now: performance.now() });
    if (r.tap && !e.target.closest?.(".pin")) {
      chiudiScheda();
      chiudiWebcam();
    }
  };
  window.addEventListener("pointerup", rilasciaPuntatore);
  window.addEventListener("pointercancel", (e) => gestore.su({ id: e.pointerId, tipoEvento: "pointercancel", now: performance.now() }));
  mappaEl.addEventListener("lostpointercapture", (e) => gestore.su({ id: e.pointerId, annullato: true, now: performance.now() }));

  // Blocca pinch nativo di iOS Safari
  const bloccaGesto = (e) => e.preventDefault();
  mappaEl.addEventListener("gesturestart", bloccaGesto, { passive: false });
  mappaEl.addEventListener("gesturechange", bloccaGesto, { passive: false });
  mappaEl.addEventListener("touchmove", (e) => { if (e.touches.length >= 2) e.preventDefault(); }, { passive: false });
  window.addEventListener("blur", () => gestore.pulisci());

  // Zoom rotella mouse
  mappaEl.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = mappaEl.getBoundingClientRect();
    const lim = limitiZoom();
    const dz = -e.deltaY * 0.0018;
    const zNew = Math.max(lim.min, Math.min(lim.max, stato.zoom + dz));
    const w = mappaEl.clientWidth || window.innerWidth;
    const h = mappaEl.clientHeight || window.innerHeight;
    const mx = e.clientX - rect.left - w / 2;
    const my = e.clientY - rect.top - h / 2;
    const s0 = 2 ** (stato.zoom - NATIVO);
    const ax = stato.cx + mx / s0;
    const ay = stato.cy + my / s0;
    stato.zoom = zNew;
    const s1 = 2 ** (stato.zoom - NATIVO);
    stato.cx = ax - mx / s1;
    stato.cy = ay - my / s1;
    aggiornaVista();
  }, { passive: false });

  document.getElementById("zoom-in").addEventListener("click", () => { stato.zoom += 0.55; aggiornaVista(); });
  document.getElementById("zoom-out").addEventListener("click", () => { stato.zoom -= 0.55; aggiornaVista(); });
  document.getElementById("centra").addEventListener("click", centraMappa);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { chiudiScheda(); chiudiWebcam(); chiudiGuida(); }
    if (e.key === "+" || e.key === "=") { stato.zoom += 0.5; aggiornaVista(); }
    if (e.key === "-") { stato.zoom -= 0.5; aggiornaVista(); }
  });

  // Widget Meteo toggle
  const meteoToggle = document.getElementById("meteo-toggle");
  const meteoDettagli = document.getElementById("meteo-dettagli");
  meteoToggle.addEventListener("click", () => {
    const aperto = !meteoDettagli.hidden;
    if (!aperto && window.innerWidth <= 680) {
      chiudiGuida();
      chiudiScheda();
      chiudiWebcam();
    }
    meteoDettagli.hidden = aperto;
    meteoToggle.setAttribute("aria-expanded", String(!aperto));
    if (aperto) ridisegnaMappa();
  });

  // Luce giorno/alba/tramonto/notte e orologio Europe/Rome
  let ultimoMinutoImpianti = -1;
  function aggiornaLuceEOrario() {
    const ms = Date.now();
    const minCorrente = Math.floor(ms / 60_000);
    if (minCorrente !== ultimoMinutoImpianti) {
      ultimoMinutoImpianti = minCorrente;
      animazioneImpianti?.aggiornaOrario(ms);
      if (impiantiLive) {
        aggiornaBoxImpianti(ms);
        if (selezionato && selezionato.gruppo === "stazione") apriScheda(selezionato, false);
      }
    }
    const t = TESTI[lingua];
    document.getElementById("orologio-roma").textContent = oraEsattaRoma(ms);
    const info = faseLuce(ms, soleLive);
    if (appEl.dataset.luce !== info.fase) appEl.dataset.luce = info.fase;
    if (document.documentElement.dataset.luce !== info.fase) {
      document.documentElement.dataset.luce = info.fase;
      applicaSfondoMappa();
    }
    const temaEl = document.querySelector('meta[name="theme-color"]');
    const coloreTema = COLORE_TEMA[info.fase] || COLORE_TEMA.giorno;
    if (temaEl && temaEl.getAttribute("content") !== coloreTema) temaEl.setAttribute("content", coloreTema);
    document.getElementById("meteo-fase").textContent = t.fasi[info.fase] || info.fase;
    const lblAlba = lingua === "en" ? "Sunrise" : "Alba";
    const lblTram = lingua === "en" ? "Sunset" : "Tramonto";
    document.getElementById("meteo-sole-breve").textContent = `${lblAlba} ${info.alba || "--:--"} · ${lblTram} ${info.tramonto || "--:--"}`;
  }

  function aggiornaTestoMeteo() {
    const t = TESTI[lingua];
    const it = lingua === "it";
    if (meteoLive) {
      const { piana, quota, aria } = meteoLive;
      const temp = Number.isFinite(piana.temperature_2m) ? Math.round(piana.temperature_2m) + "°C" : "--°C";
      const neveCm = Number.isFinite(piana.snow_depth) ? Math.round(piana.snow_depth * 100) : null;
      const vento = Number.isFinite(piana.wind_speed_10m) ? Math.round(piana.wind_speed_10m) : null;
      const raffiche = Number.isFinite(piana.wind_gusts_10m) ? Math.round(piana.wind_gusts_10m) : null;

      document.getElementById("meteo-temp").textContent = temp;
      document.getElementById("meteo-neve").textContent = neveCm != null ? `${t.neve} ${neveCm} cm` : `${t.neve} -- cm`;
      document.getElementById("meteo-cond").textContent = descriviWmo(piana.weather_code, lingua);
      document.getElementById("meteo-vento").textContent = vento != null ? (raffiche ? `${vento} (${raffiche}) km/h` : `${vento} km/h`) : "-- km/h";

      if (quota) {
        const qt = Number.isFinite(quota.temperature_2m) ? Math.round(quota.temperature_2m) + "°C" : "--°C";
        const qv = Number.isFinite(quota.wind_speed_10m) ? Math.round(quota.wind_speed_10m) + " km/h" : "-- km/h";
        document.getElementById("meteo-quota-temp").textContent = qt;
        document.getElementById("meteo-quota-vento").textContent = qv;
      }
      disegnaAria();
    }

    const satEl = document.getElementById("meteo-neve-sat");
    if (neveSatLive) {
      const testoSat = testoNeveNaturale(neveSatLive, lingua);
      satEl.innerHTML = testoSat.replace(/\(([^)]+)\)$/, '(<span class="nowrap">$1</span>)');
    } else if (meteoLive) {
      const cm = Math.round((meteoLive.piana.snow_depth || 0) * 100);
      satEl.textContent = it
        ? `Neve naturale: ${cm} cm in piana`
        : `Natural snow: ${cm} cm on plateau`;
    }
    const s2El = document.getElementById("meteo-neve-s2");
    if (s2El) {
      const testoS2 = testoFonteSentinel2(area.neveReale, lingua);
      s2El.innerHTML = testoS2.replace(/\(([^)]+)\)$/, '(<span class="nowrap">$1</span>)');
      s2El.hidden = !testoS2;
    }
  }



  function disegnaAllerte() {
    const box = document.getElementById("allerte-box");
    if (!box) return;
    const a = preparaAllerteUi(allerteLive, lingua);
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    if (!a.disponibile) {
      box.innerHTML = `<h3>${esc(a.titolo)}</h3><p class="meteo-linea"><a class="open-link" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.testoVuoto)} ↗</a></p>`;
      return;
    }
    if (!a.attive.length) {
      box.innerHTML = `<h3>${esc(a.titolo)}</h3><p class="meteo-linea">${esc(a.testoVuoto)} · <a class="open-link" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">MeteoAlarm ↗</a></p>`;
      return;
    }
    const pills = a.attive.slice(0, 4).map((x) =>
      `<a class="allerta-pill" style="background:${x.bg};color:${x.fg};border-left-color:${x.bd}" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(x.etichettaLivello)} · ${esc(x.fenomeno)}</strong>${x.validita ? `<span class="allerta-val">${esc(x.validita)}</span>` : ""}</a>`
    ).join("");
    box.innerHTML = `<h3>${esc(a.titolo)}</h3><div class="allerta-lista">${pills}</div><a class="open-link" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.linkTesto)}</a>`;
  }

  function disegnaLuna() {
    const box = document.getElementById("luna-box");
    if (!box) return;
    const nuv = meteoLive?.piana?.cloud_cover;
    const l = valutaCieloNotturno(Date.now(), typeof nuv === "number" ? nuv : null, lingua);
    const titolo = lingua === "en" ? "Night sky & moon" : "Cielo notturno e luna";
    box.innerHTML = `<h3>${titolo}</h3><p class="luna-riga">${l.rigaBreve}</p>`;
  }

  function disegnaTerremoti() {
    const box = document.getElementById("terremoti-box");
    if (!box) return;
    const s = preparaTerremotiUi(terremotiLive, lingua);
    const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    if (!s.disponibile) {
      box.innerHTML = `<h3>${esc(s.titolo)}</h3><p class="meteo-linea"><a class="open-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.testoVuoto)} ↗</a></p>`;
      return;
    }
    if (!s.eventi.length) {
      box.innerHTML = `<h3>${esc(s.titolo)}</h3><p class="meteo-linea">${esc(s.testoVuoto)} · <a class="open-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">INGV ↗</a></p>`;
      return;
    }
    const items = s.eventi.slice(0, 4).map((e) =>
      `<li><a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${esc(e.riga)} ↗</a></li>`
    ).join("");
    box.innerHTML = `<h3>${esc(s.titolo)}</h3><ul class="terremoti-lista">${items}</ul><a class="open-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.linkTesto)}</a>`;
  }

  function disegnaIncendi() {
    const box = document.getElementById("incendi-box");
    if (!box) return;
    const f = preparaIncendiUi(incendiLive, lingua);
    const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    if (!f.disponibile || !f.elevato) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = `<h3>${esc(f.titolo)}</h3><p class="meteo-linea"><span class="incendi-badge" style="background:${f.bg};color:${f.fg}">${esc(f.etichetta)}${f.valoreTxt ? " · " + esc(f.valoreTxt) : ""}</span></p><a class="open-link" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.linkTesto)}</a>`;
  }

  function disegnaCarburanti() {
    const box = document.getElementById("carburanti-box");
    if (!box) return;
    const c = preparaCarburantiUi(carburantiLive, lingua);
    const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    if (!c.disponibile) {
      box.innerHTML = `<h4>${esc(c.titolo)}</h4><p class="meteo-linea"><a class="open-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.linkTesto)}</a></p>`;
      return;
    }
    const items = c.impianti.map((imp) =>
      `<li class="carburanti-item"><div class="carb-testa"><span>${esc(imp.nome)}</span>${imp.distanzaTxt ? `<span>${esc(imp.distanzaTxt)}</span>` : ""}</div><div class="carb-prezzi">${esc(imp.prezziTxt)}</div>${imp.dataTxt ? `<div class="carb-meta">${esc(imp.dataTxt)}</div>` : ""}</li>`
    ).join("");
    box.innerHTML = `<h4>${esc(c.titolo)}</h4><ul class="carburanti-lista">${items}</ul><p class="aria-fonte">${esc(c.fonte)} · <a class="open-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.linkTesto)}</a></p>`;
  }

  function disegnaValanghe() {
    const box = document.getElementById("valanghe-box");
    if (!box) return;
    const v = preparaValangheUi(valangheLive, lingua);
    box.replaceChildren();
    const h3 = document.createElement("h3");
    h3.textContent = v.titolo;
    box.appendChild(h3);
    if (v.disponibile) {
      const riga = document.createElement("div");
      riga.className = "eaws-riga";
      riga.innerHTML = v.iconaSvg;
      const badge = document.createElement("span");
      badge.className = "eaws-badge";
      badge.style.background = v.colore;
      badge.style.color = v.testoColore;
      badge.textContent = `${v.scala} · ${v.nome}`;
      riga.appendChild(badge);
      box.appendChild(riga);
      const meta = document.createElement("p");
      meta.className = "eaws-meta";
      const parti = [v.settore, v.dataTxt ? (lingua === "en" ? "Issued " : "Emesso ") + v.dataTxt : ""].filter(Boolean);
      meta.textContent = parti.join(" · ");
      box.appendChild(meta);
    }
    const a = document.createElement("a");
    a.className = "eaws-link";
    a.href = v.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = v.linkTesto;
    box.appendChild(a);
  }

  function disegnaQuota() {
    const box = document.getElementById("quota-details");
    const testa = document.getElementById("quota-summary");
    const corpo = document.getElementById("quota-corpo");
    if (!box || !testa || !corpo) return;
    if (!quotaLive) { box.hidden = true; return; }
    const en = lingua === "en";
    box.hidden = false;
    testa.replaceChildren();
    const tit = document.createElement("span");
    tit.className = "aria-titolo";
    tit.textContent = en ? "Freezing level & summit wind (48 h)" : "Zero termico e vento in quota (48 h)";
    const pill = document.createElement("span");
    pill.className = "aria-pill aria-nd";
    pill.textContent = quotaLive.zeroTermicoAttualeM != null
      ? `0°C ${quotaLive.zeroTermicoAttualeM.toLocaleString("it-IT")} m`
      : `${quotaLive.ventoMax24Kmh} km/h`;
    const freccia = document.createElement("span");
    freccia.className = "aria-freccia";
    freccia.setAttribute("aria-hidden", "true");
    testa.append(tit, pill, freccia);

    const righe = quotaLive.fasce.map((f) => {
      const zt = f.zeroTermicoM != null ? f.zeroTermicoM.toLocaleString("it-IT") + " m" : "–";
      const dir = direzioneVento(f.dirDeg, lingua);
      const vn = f.ventoKmh != null ? `${f.ventoKmh}${f.rafficheKmh ? "/" + f.rafficheKmh : ""} km/h${dir ? " " + dir : ""}` : "–";
      const nv = f.neveCm > 0 ? f.neveCm + " cm" : "0 cm";
      return `<tr><td>${f.giorno} ${f.ora}</td><td>${zt}</td><td>${vn}</td><td>${nv}</td></tr>`;
    }).join("");

    corpo.innerHTML = `
      <div class="quota-riep">
        <div><span>${en ? "0°C level (48h)" : "Zero termico"}</span><strong>${quotaLive.zeroTermicoMinM ?? "–"}–${quotaLive.zeroTermicoMaxM ?? "–"} m</strong></div>
        <div><span>${en ? "Max gusts (48h)" : "Raffiche max"}</span><strong>${quotaLive.rafficheMax48Kmh} km/h</strong></div>
        <div><span>${en ? "Snow (24/48h)" : "Neve 24/48h"}</span><strong>${quotaLive.neve24hCm} / ${quotaLive.neve48hCm} cm</strong></div>
      </div>
      <table class="quota-tab">
        <thead><tr><th>${en ? "Time" : "Ora"}</th><th>0°C</th><th>${en ? "Wind/Gusts" : "Vento/Raff."}</th><th>${en ? "Snow" : "Neve"}</th></tr></thead>
        <tbody>${righe}</tbody>
      </table>
      <div class="aria-fonte">Open-Meteo Forecast · 2.060 m</div>
    `;
  }

  function disegnaAria() {
    const box = document.getElementById("aria-details");
    const testa = document.getElementById("aria-summary");
    const corpo = document.getElementById("aria-corpo");
    if (!box || !testa || !corpo) return;
    const r = riepilogoAria(ariaLive, lingua);
    if (!r) { box.hidden = true; return; }
    box.hidden = false;
    testa.setAttribute("aria-label", r.descrizione);
    testa.replaceChildren();
    const tit = document.createElement("span");
    tit.className = "aria-titolo";
    tit.textContent = r.titolo;
    testa.appendChild(tit);
    const pill = document.createElement("span");
    if (r.classe) {
      pill.className = "aria-pill aria-" + r.classe;
      const punto = document.createElement("span");
      punto.className = "aria-punto";
      punto.setAttribute("aria-hidden", "true");
      pill.append(punto, r.etichetta + " · " + r.eaqi);
    } else {
      pill.className = "aria-pill aria-nd";
      pill.textContent = lingua === "en" ? "Details" : "Dettagli";
    }
    const freccia = document.createElement("span");
    freccia.className = "aria-freccia";
    freccia.setAttribute("aria-hidden", "true");
    testa.append(pill, freccia);

    corpo.replaceChildren();
    if (r.valori.length) {
      const val = document.createElement("div");
      val.className = "aria-valori";
      for (const [nome, testo] of r.valori) {
        const sp = document.createElement("span");
        const b = document.createElement("b");
        b.textContent = nome;
        sp.append(b, " " + testo);
        val.appendChild(sp);
      }
      corpo.appendChild(val);
    }
    if (r.uv) {
      const el = document.createElement("div");
      el.className = "aria-extra";
      const b = document.createElement("b");
      b.textContent = lingua === "en" ? "UV index" : "Indice UV";
      el.append(b, r.uv.testo);
      corpo.appendChild(el);
    }
    if (r.pollini) {
      const el = document.createElement("div");
      el.className = "aria-extra";
      const b = document.createElement("b");
      b.textContent = lingua === "en" ? "Pollen" : "Pollini";
      el.append(b, r.pollini.testo);
      corpo.appendChild(el);
    }
    const fonte = document.createElement("div");
    fonte.className = "aria-fonte";
    fonte.textContent = (r.valori.length ? r.unita + " · " : "") + r.fonte;
    corpo.appendChild(fonte);
  }

  function disegnaClima() {
    if (!climaDati) return;
    const box = document.getElementById("clima-contenuto");
    if (!box) return;
    const it = lingua === "it";
    const fmt = (v) => (typeof v === "number" ? (it ? v.toFixed(1).replace(".", ",") : v.toFixed(1)) + "°" : "–");
    const r = climaDati.riepilogoAnnuale;
    const rows = climaDati.mesi.map((m) => {
      const nomeMese = m.meseNum ? TESTI[lingua].mesi[m.meseNum - 1] : m.mese;
      return `<tr><td>${nomeMese}</td><td>${fmt(m.tempMinC)} / ${fmt(m.tempMaxC)}</td><td>${m.pioggiaMm} mm</td><td>${m.neveCm ?? 0} cm</td></tr>`;
    }).join("");
    box.innerHTML = `
      <p class="clima-riep">${it ? "Media annua" : "Annual mean"}: <strong>${fmt(r.tempMediaC)}</strong> · ${it ? "Pioggia" : "Rain"}: <strong>${r.pioggiaTotaleMm} mm</strong> · ${it ? "Neve" : "Snow"}: <strong>${r.neveTotaleCm ?? 0} cm</strong></p>
      <table class="clima-tab"><thead><tr><th>${it ? "Mese" : "Month"}</th><th>Min/Max</th><th>${it ? "Pioggia" : "Rain"}</th><th>${it ? "Neve" : "Snow"}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="aria-fonte" style="margin-top:6px">Open-Meteo · ERA5 (CC BY 4.0)</p>
    `;
  }

  async function caricaDatiLive() {
    const uPiana = `https://api.open-meteo.com/v1/forecast?latitude=${CENTRO_CAMPO_FELICE.lat}&longitude=${CENTRO_CAMPO_FELICE.lon}&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,snow_depth,cloud_cover&daily=sunrise,sunset&timezone=Europe%2FRome&forecast_days=1`;
    const uQuota = `https://api.open-meteo.com/v1/forecast?latitude=${MONTE_ROTONDO.lat}&longitude=${MONTE_ROTONDO.lon}&elevation=${MONTE_ROTONDO.quotaM}&current=temperature_2m,wind_speed_10m,snow_depth&hourly=freezing_level_height,wind_speed_10m,wind_gusts_10m,wind_direction_10m,snowfall&timezone=Europe%2FRome&forecast_days=2`;
    const uAria = urlAria(CENTRO_CAMPO_FELICE.lat, CENTRO_CAMPO_FELICE.lon);

    const jobs = [
      fetch(uPiana).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(uQuota).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(uAria).then((r) => r.ok ? r.json() : null).catch(() => null),
    ];
    if (WORKER_API) {
      jobs.push(fetch(WORKER_API + "/api/neve").then((r) => r.ok ? r.json() : null).catch(() => null));
      jobs.push(fetch(WORKER_API + "/api/impianti").then((r) => r.ok ? r.json() : null).catch(() => null));
      jobs.push(fetch(WORKER_API + "/api/valanghe").then((r) => r.ok ? r.json() : null).catch(() => null));
      jobs.push(fetch(WORKER_API + "/api/allerte").then((r) => r.ok ? r.json() : null).catch(() => null));
      jobs.push(fetch(WORKER_API + "/api/terremoti").then((r) => r.ok ? r.json() : null).catch(() => null));
      jobs.push(fetch(WORKER_API + "/api/incendi").then((r) => r.ok ? r.json() : null).catch(() => null));
      jobs.push(fetch(WORKER_API + "/api/carburanti").then((r) => r.ok ? r.json() : null).catch(() => null));
    }

    const [piana, quota, aria, satNeve, imp, valanghe, allerte, terremoti, incendi, carburanti] = await Promise.all(jobs);
    if (quota?.hourly) quotaLive = riepilogoQuota(quota.hourly);
    if (valanghe && typeof valanghe.disponibile === "boolean") valangheLive = valanghe;
    if (allerte && typeof allerte.disponibile === "boolean") allerteLive = allerte;
    if (terremoti && typeof terremoti.disponibile === "boolean") terremotiLive = terremoti;
    if (incendi && typeof incendi.disponibile === "boolean") incendiLive = incendi;
    if (carburanti && typeof carburanti.disponibile === "boolean") carburantiLive = carburanti;
    if (piana?.daily?.sunrise?.[0] && piana?.daily?.sunset?.[0]) {
      soleLive = { alba: piana.daily.sunrise[0], tramonto: piana.daily.sunset[0] };
      aggiornaLuceEOrario();
    }
    ariaLive = leggiAria(aria, "Campo Felice");
    if (piana?.current) {
      meteoLive = { piana: piana.current, quota: quota?.current || null, aria: aria?.current || null };
    }
    if (satNeve && (typeof satNeve.innevata === "boolean" || typeof satNeve.innevato === "boolean")) {
      neveSatLive = satNeve;
    }
    if (imp && typeof imp.impiantiAperti === "number") {
      ultimoAggiornamentoImpiantiMs = Date.now();
      impiantiLive = imp;
      animazioneImpianti?.impostaLive(imp);
    }
    aggiornaStagioneMappa();
    aggiornaBoxImpianti();
    aggiornaTestoMeteo();
    disegnaAria();
    disegnaValanghe();
    disegnaAllerte();
    disegnaLuna();
    disegnaTerremoti();
    disegnaIncendi();
    disegnaCarburanti();
    disegnaQuota();
    if (selezionato) apriScheda(selezionato, false);
  }

  // Lazy load Clima 12 mesi (ERA5) quando l'utente apre il <details>
  async function caricaClimaEra5() {
    if (climaCaricato) return;
    climaCaricato = true;
    const box = document.getElementById("clima-contenuto");
    const it = lingua === "it";
    box.innerHTML = `<p class="meteo-linea">${it ? "Caricamento dati ERA5…" : "Loading ERA5 data…"}</p>`;
    try {
      let dati = null;
      if (WORKER_API) {
        const r = await fetch(WORKER_API + "/api/clima");
        if (r.ok) dati = await r.json();
      }
      if (!dati) {
        const oggi = new Date();
        const fine = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth(), 0));
        const inizio = new Date(Date.UTC(fine.getUTCFullYear(), fine.getUTCMonth() - 11, 1));
        const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${CENTRO_CAMPO_FELICE.lat}&longitude=${CENTRO_CAMPO_FELICE.lon}&start_date=${inizio.toISOString().slice(0, 10)}&end_date=${fine.toISOString().slice(0, 10)}&daily=temperature_2m_min,temperature_2m_max,precipitation_sum,snowfall_sum&timezone=Europe%2FRome`;
        const r = await fetch(u);
        if (!r.ok) throw new Error("HTTP " + r.status);
        const raw = await r.json();
        const d = raw.daily;
        const map = new Map();
        for (let i = 0; i < d.time.length; i++) {
          const ym = d.time[i].slice(0, 7);
          const m = Number(ym.slice(5, 7));
          if (!map.has(ym)) map.set(ym, { ym, m, min: 0, max: 0, n: 0, pr: 0, sn: 0 });
          const b = map.get(ym);
          if (Number.isFinite(d.temperature_2m_min[i]) && Number.isFinite(d.temperature_2m_max[i])) {
            b.min += d.temperature_2m_min[i]; b.max += d.temperature_2m_max[i]; b.n++;
          }
          if (Number.isFinite(d.precipitation_sum[i])) b.pr += d.precipitation_sum[i];
          if (Number.isFinite(d.snowfall_sum?.[i])) b.sn += d.snowfall_sum[i];
        }
        const mesi = [...map.values()].sort((a, b) => a.ym.localeCompare(b.ym)).map((b) => ({
          mese: TESTI[lingua].mesi[b.m - 1],
          tempMinC: +(b.min / (b.n || 1)).toFixed(1),
          tempMaxC: +(b.max / (b.n || 1)).toFixed(1),
          pioggiaMm: Math.round(b.pr),
          neveCm: Math.round(b.sn),
        }));
        dati = {
          riepilogoAnnuale: {
            tempMediaC: +(mesi.reduce((s, m) => s + (m.tempMinC + m.tempMaxC) / 2, 0) / mesi.length).toFixed(1),
            pioggiaTotaleMm: mesi.reduce((s, m) => s + m.pioggiaMm, 0),
            neveTotaleCm: mesi.reduce((s, m) => s + m.neveCm, 0),
          },
          mesi,
        };
      }
      const r = dati.riepilogoAnnuale;
      const rows = dati.mesi.map((m) => `<tr><td>${m.mese}</td><td>${m.tempMinC}° / ${m.tempMaxC}°</td><td>${m.pioggiaMm} mm</td><td>${m.neveCm ?? 0} cm</td></tr>`).join("");
      box.innerHTML = `
        <div class="clima-riepilogo">
          <div><span>${it ? "Media" : "Avg"}</span><strong>${r.tempMediaC}°C</strong></div>
          <div><span>${it ? "Pioggia" : "Rain"}</span><strong>${r.pioggiaTotaleMm} mm</strong></div>
          <div><span>${it ? "Neve" : "Snow"}</span><strong>${r.neveTotaleCm ?? 0} cm</strong></div>
        </div>
        <table class="clima-tabella">
          <thead><tr><th>${it ? "Mese" : "Mo"}</th><th>Min/Max</th><th>${it ? "Pioggia" : "Rain"}</th><th>${it ? "Neve" : "Snow"}</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    } catch {
      climaCaricato = false;
      box.innerHTML = `<p class="meteo-linea">${it ? "Dati ERA5 temporaneamente non disponibili." : "ERA5 data temporarily unavailable."}</p>`;
    }
  }

  document.getElementById("clima-details").addEventListener("toggle", (e) => {
    if (e.currentTarget.open) caricaClimaEra5();
  });

  window.addEventListener("resize", aggiornaVista);

  // Avvio iniziale
  applicaSfondoMappa();
  popolaGuidaWebcam();
  popolaGuidaSentieri();
  aggiornaBoxImpianti();
  centraMappa();
  aggiornaLuceEOrario();
  setInterval(aggiornaLuceEOrario, 1000);
  disegnaValanghe();
    disegnaAllerte();
    disegnaLuna();
    disegnaTerremoti();
    disegnaIncendi();
    disegnaCarburanti();
  aggiornaPannelloTimbri();
  async function aggiornaSoloImpianti() {
    if (!WORKER_API) return;
    try {
      const r = await fetch(WORKER_API + "/api/impianti");
      if (!r.ok) return;
      const imp = await r.json();
      if (imp && typeof imp.impiantiAperti === "number") {
        ultimoAggiornamentoImpiantiMs = Date.now();
        impiantiLive = imp;
        animazioneImpianti?.impostaLive(imp);
        aggiornaStagioneMappa();
        aggiornaBoxImpianti();
        if (selezionato && selezionato.gruppo === "stazione") apriScheda(selezionato, false);
      }
    } catch { /* mantieni ultimo stato noto */ }
  }

  caricaDatiLive();
  setInterval(caricaDatiLive, 15 * 60 * 1000);
  setInterval(() => {
    if (document.visibilityState === "visible") aggiornaSoloImpianti();
  }, INTERVALLO_IMPIANTI_MS);
}

avvia().catch((err) => console.error("Errore avvio viewer:", err));
