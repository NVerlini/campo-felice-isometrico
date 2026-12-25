# Roadmap — Campo Felice Isometrico

- [x] **Fase 1 — Dati aperti & Render base**: Copernicus DEM GLO-30, OpenStreetMap (44 piste, 15 impianti, 72 edifici, SS696 e Galleria del Serralunga), viewer statico con pinch-zoom mobile.
- [x] **Fase 2 — Mappa invernale innevata + Funzioni live & Webcam**: piramide WebP `tiles-neve/` con cambio automatico satellitare, 11 webcam ufficiali cliccabili sulla mappa, meteo piana + quota, clima ERA5 12 mesi, 8 sentieri CAI con metriche DEM, guida Sirente-Velino IT/EN, Worker `mcp-worker/` e file `llms.txt`/`agenti.json`.
- [ ] **Fase 3 — Pubblicazione**: creazione repository pubblico `NVerlini/campo-felice-isometrico`, GitHub Pages e deploy Cloudflare Worker `campo-felice-isometrico-mcp`.
- [ ] **Fase 4 — Hub Altopiano delle Rocche**: collegamento con i repository dedicati `rocca-di-cambio-isometrico` e `rocca-di-mezzo-isometrico`.
