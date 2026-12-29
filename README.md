# 🔥 Heatmap

La mappa di calore della vita di tutti i giorni: le strade si illuminano tanto più quante più volte ci passi.

- Legge i file GPX di **GPSLogger** dalla cartella `GPSLogger` su Google Drive (oppure caricati a mano).
- Tutto avviene nel browser: i dati restano su Drive e in IndexedDB, nessun server.
- Statistiche per anno: km a piedi (camminata e corsa) e km con veicoli, riconosciuti dalla velocità.

## Comuni visitati

La vista "Comuni" (`comuni.js`) non ricalcola nulla dalle tracce: legge l'elenco da Quantified Self
(`/export/towns`, token di sola lettura inserito in Impostazioni e salvato solo nel browser), una volta al giorno.

Confini dei comuni (`geo/comuni-it-v1.json`): ISTAT, via [openpolis/geojson-italy](https://github.com/openpolis/geojson-italy),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (geometrie semplificate).

## Pubblicazione

Sito statico senza build, pubblicato su Cloudflare Pages (`heatmap-marchio11.pages.dev`):
- Framework preset: *None*
- Build command: *(vuoto)*
- Build output directory: `/`

Il Client ID OAuth in `app.js` è pubblico per natura: funziona solo dalle origini autorizzate nella Google Cloud Console.
