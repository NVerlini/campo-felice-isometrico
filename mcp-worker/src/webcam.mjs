/**
 * Elenco verificato delle 11 webcam ufficiali di Campo Felice (GET /api/webcam)
 * + proxy immagine sicuro con allowlist (GET /api/webcam/img/:id, cache 60 s).
 * Fonte ufficiale: https://www.campofelice.it/ita/webcam.html
 * Copyright (c) 2026 Nicola Verlini (MIT)
 */

import { UA } from "./config.mjs";

export const FONTE_WEBCAM = "https://www.campofelice.it/ita/webcam.html";

export const WEBCAM_UFFICIALI = [
  { id: "wc-laghetto", nome: "Campo Felice – Laghetto (360° Live)", luogo: "Bacino Lago Cisterna", altitudineM: 1630, lat: 42.2055334, lon: 13.4688516, tipo: "feratel", urlImmagine: "https://wtvthmb.feratel.com/thumbnails/6420.jpeg?t=38&design=v5&dcsdesign=feratel4", urlLive: "https://webtv.feratel.com/webtv/?design=v5&cam=6420" },
  { id: "wc-cerchiare-360", nome: "Campo Felice – Cerchiare (360° Live)", luogo: "Piana / Partenza Cerchiare", altitudineM: 1530, lat: 42.2108474, lon: 13.4563163, tipo: "feratel", urlImmagine: "https://wtvthmb.feratel.com/thumbnails/6421.jpeg?t=38&design=v5&dcsdesign=feratel4", urlLive: "https://webtv.feratel.com/webtv/?design=v5&cam=6421" },
  { id: "wc-partenza-cerchiare", nome: "Partenza Cerchiare", luogo: "Partenza Seggiovia Cerchiare", altitudineM: 1534, lat: 42.2109321, lon: 13.4555957, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/01/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/01/hires/snapshot.jpg" },
  { id: "wc-arrivo-brecciara", nome: "Arrivo Seggiovia Brecciara", luogo: "Arrivo Brecciara / Campo Felice", altitudineM: 1727, lat: 42.2064403, lon: 13.4744433, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/02/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/02/hires/snapshot.jpg" },
  { id: "wc-piazzale-brecciara", nome: "Piazzale Brecciara", luogo: "Partenza Seggiovia Brecciara", altitudineM: 1414, lat: 42.2134975, lon: 13.479429, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/03/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/03/hires/snapshot.jpg" },
  { id: "wc-lago-cisterna", nome: "Lago Cisterna", luogo: "Partenza Seggiovia Cisterna", altitudineM: 1650, lat: 42.205711, lon: 13.469684, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/05/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/05/hires/snapshot.jpg" },
  { id: "wc-colle-destro", nome: "Colle Destro", luogo: "Vallone Innamorati", altitudineM: 1715, lat: 42.2034705, lon: 13.4506551, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/06/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/06/hires/snapshot.jpg" },
  { id: "wc-colle-sinistro", nome: "Colle Sinistro", luogo: "Vallone Innamorati", altitudineM: 1715, lat: 42.2037153, lon: 13.4520586, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/11/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/11/hires/snapshot.jpg" },
  { id: "wc-partenza-cf", nome: "Partenza Campo Felice", luogo: "Parterre Campo Felice", altitudineM: 1546, lat: 42.2089382, lon: 13.4612012, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/04/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/04/hires/snapshot.jpg" },
  { id: "wc-partenza-cf-2", nome: "Partenza Campo Felice 2", luogo: "Parterre Campo Felice", altitudineM: 1546, lat: 42.2118778, lon: 13.4604176, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/12/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/12/hires/snapshot.jpg" },
  { id: "wc-snow-park", nome: "Partenza Snow Park", luogo: "Area Snow Park", altitudineM: 1658, lat: 42.2080709, lon: 13.4685458, tipo: "witel", urlImmagine: "https://webcam.witel.it/img/campofelice/ipcam/10/lowres/snapshot.jpg", urlLive: "https://webcam.witel.it/img/campofelice/ipcam/10/hires/snapshot.jpg" },
];

export function ottieniWebcam() {
  return {
    fonte: FONTE_WEBCAM,
    totale: WEBCAM_UFFICIALI.length,
    webcam: WEBCAM_UFFICIALI,
  };
}

export function rispostaWebcam(cors) {
  return new Response(JSON.stringify(ottieniWebcam()), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=3600",
      ...cors,
    },
  });
}

export async function rispostaWebcamImg(id, { fetchFn = (...a) => fetch(...a) }, cors) {
  const cam = WEBCAM_UFFICIALI.find((w) => w.id === id);
  if (!cam) {
    return new Response(JSON.stringify({ errore: "Webcam non trovata" }), {
      status: 404,
      headers: { "content-type": "application/json; charset=utf-8", ...cors },
    });
  }
  try {
    const r = await fetchFn(cam.urlImmagine, {
      headers: { "user-agent": UA, accept: "image/jpeg,image/webp,image/*;q=0.8" },
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) {
      return new Response(JSON.stringify({ errore: `Upstream webcam HTTP ${r.status}` }), {
        status: 502,
        headers: { "content-type": "application/json; charset=utf-8", ...cors },
      });
    }
    const ct = r.headers.get("content-type") || "image/jpeg";
    return new Response(r.body, {
      status: 200,
      headers: {
        "content-type": ct,
        "cache-control": "public, max-age=60",
        ...cors,
      },
    });
  } catch {
    return new Response(JSON.stringify({ errore: "Webcam temporaneamente non raggiungibile" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", ...cors },
    });
  }
}
