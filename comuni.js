'use strict';

/*
 * Vista "Comuni": mappa ed elenco dei comuni visitati. La fonte è Quantified Self, che li ha già
 * calcolati (dal 2011, con storico importato e correzioni a mano): qui si leggono e si mostrano.
 * Token e dati restano solo in questo browser (localStorage).
 */
(() => {
  const URL_TOWNS = 'https://qs-api.andrea-marchionni11.workers.dev/export/towns';
  const URL_GEO = 'geo/comuni-it-v1.json';
  const MAX_AGE = 24 * 3600e3; // basta aggiornare una volta al giorno
  const ATTRIB = 'Confini: ISTAT, via <a href="https://github.com/openpolis/geojson-italy">openpolis/geojson-italy</a>, ' +
    '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> (geometrie semplificate)';
  const CLASSES = [{ min: 10, color: '#ffd84d' }, { min: 2, color: '#ff5a3c' }, { min: 1, color: '#8a5cf0' }];
  const IT_REGIONS = new Set(['Abruzzo', 'Basilicata', 'Calabria', 'Campania', 'Emilia-Romagna', 'Friuli-Venezia Giulia',
    'Lazio', 'Liguria', 'Lombardia', 'Marche', 'Molise', 'Piemonte', 'Puglia', 'Sardegna', 'Sicilia', 'Toscana',
    'Trentino-Alto Adige', 'Umbria', "Valle d'Aosta", 'Veneto']);

  let data = null;      // { at, generated, towns }
  let geo = null;       // confini: Map nome → feature
  let layer = null;     // poligoni dei comuni mostrati
  let byName = new Map(); // nome → poligono
  let loading = null;
  let back = null;      // inquadratura delle tracce, da ripristinare
  let needFit = false;
  const renderer = L.canvas({ padding: 0.3 });

  try { data = JSON.parse(store.get('towns', 'null')); } catch { data = null; }

  /** "Pesaro (Marche)" → Italia, Marche · "Nizza (Provenza, Francia)" → Francia · "Lubiana (Slovenia)" → Slovenia */
  function parseTown(full) {
    const m = /^(.*?)(?: \((.+)\))?$/.exec(full);
    const inside = m[2] || '';
    const i = inside.lastIndexOf(', ');
    if (i >= 0) return { name: m[1], region: inside.slice(0, i), country: inside.slice(i + 2) };
    if (IT_REGIONS.has(inside)) return { name: m[1], region: inside, country: 'Italia' };
    return { name: m[1], region: '', country: inside || m[1] };
  }

  const colorFor = (days) => CLASSES.find((c) => days >= c.min).color;
  const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
  const giorni = (n) => (n === 1 ? '1 giorno' : `${n} giorni`);
  const comuni = (n) => (n === 1 ? '1 comune' : `${n} comuni`);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /** I comuni del periodo scelto nel menu "Anno", con i giorni di quel periodo. */
  function selected() {
    const y = $('year').value;
    const out = [];
    for (const t of data?.towns || []) {
      const n = y === 'all' ? t.days : t.years?.[y] || 0;
      if (n > 0) out.push({ ...t, ...parseTown(t.name), full: t.name, n });
    }
    return out;
  }

  const years = () => [...new Set((data?.towns || []).flatMap((t) => Object.keys(t.years || {})))].sort().reverse();

  function info(t) {
    const box = el('div', 'town-pop');
    box.append(el('strong', '', t.full));
    const y = $('year').value;
    box.append(el('div', '', y === 'all' ? giorni(t.n) : `${giorni(t.n)} nel ${y} (${t.days} in tutto)`));
    box.append(el('div', '', `Prima volta: ${day(t.first)}`));
    box.append(el('div', '', `Ultima volta: ${day(t.last)}`));
    return box;
  }

  function drawMap(list) {
    if (layer) layer.remove();
    layer = null;
    byName = new Map();
    if (!geo) return;
    layer = L.featureGroup();
    for (const t of list) {
      const f = geo.get(t.full);
      if (!f) continue;
      const poly = L.geoJSON(f, {
        style: { renderer, color: '#fff', weight: 0.6, opacity: 0.6, fillColor: colorFor(t.n), fillOpacity: 0.55 },
      }).bindPopup(() => info(t)).addTo(layer);
      byName.set(t.full, poly);
    }
    layer.addTo(map);
    if (needFit && byName.size) {
      needFit = false;
      map.fitBounds(layer.getBounds(), { padding: [20, 20], maxZoom: 12 });
    }
  }

  function showTown(t) {
    const poly = byName.get(t.full);
    if (!poly) return;
    if (window.innerWidth <= 600) $('panel').classList.add('collapsed');
    map.fitBounds(poly.getBounds(), { padding: [60, 60], maxZoom: 12 });
    poly.openPopup(poly.getBounds().getCenter());
  }

  function townRow(t) {
    const row = el('button', 'town');
    const dot = el('i', 'dot');
    dot.style.background = colorFor(t.n);
    row.append(dot, el('span', 'name', t.name), el('span', 'val', String(t.n)));
    row.title = `${giorni(t.n)} · dal ${day(t.first)} al ${day(t.last)}`;
    if (geo?.has(t.full)) row.addEventListener('click', () => showTown(t));
    else {
      row.classList.add('noborder');
      row.addEventListener('click', () => setStatus(`${t.name}: ${row.title}`));
    }
    return row;
  }

  /** Gruppo richiudibile; il contenuto si crea solo quando si apre (centinaia di righe). */
  function group(title, count, fill, open) {
    const d = el('details', 'tgroup');
    const s = el('summary');
    s.append(el('span', '', title), el('span', 'val', String(count)));
    d.append(s);
    let done = false;
    const build = () => { if (!done && d.open) { done = true; fill(d); } };
    d.addEventListener('toggle', build);
    if (open) { d.open = true; build(); }
    return d;
  }

  function drawList(list) {
    const box = $('townList');
    box.textContent = '';
    const q = $('townSearch').value.trim().toLocaleLowerCase('it');
    const sorted = [...list].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'it'));
    if (q) {
      const found = sorted.filter((t) => t.full.toLocaleLowerCase('it').includes(q));
      for (const t of found) box.append(townRow(t));
      if (!found.length) box.append(el('p', 'hint', 'Nessun comune trovato.'));
      return;
    }
    const countries = Map.groupBy
      ? Map.groupBy(sorted, (t) => t.country)
      : sorted.reduce((m, t) => m.set(t.country, [...(m.get(t.country) || []), t]), new Map());
    const order = [...countries].sort((a, b) => (b[0] === 'Italia') - (a[0] === 'Italia') || b[1].length - a[1].length || a[0].localeCompare(b[0], 'it'));
    for (const [country, towns] of order) {
      box.append(group(country, towns.length, (d) => {
        if (country !== 'Italia') { for (const t of towns) d.append(townRow(t)); return; }
        const regions = new Map();
        for (const t of towns) regions.set(t.region, [...(regions.get(t.region) || []), t]);
        for (const [region, rt] of [...regions].sort((a, b) => b[1].length - a[1].length)) {
          d.append(group(region, rt.length, (r) => { for (const t of rt) r.append(townRow(t)); }));
        }
      }, country === 'Italia'));
    }
  }

  function renderTowns() {
    if (!comuniView) return;
    const has = !!data;
    $('townNoToken').hidden = has || !!store.get('qsToken', '');
    $('townContent').hidden = !has;
    const list = selected();
    drawMap(list);
    if (!has) return;
    const it = list.filter((t) => t.country === 'Italia').length;
    const states = new Set(list.map((t) => t.country)).size;
    $('townTotal').textContent = comuni(list.length);
    $('townSub').textContent = `${it} in Italia, ${list.length - it} all'estero · ${states === 1 ? '1 stato' : states + ' stati'}`;
    for (const [i, id] of [[0, 'townC10'], [1, 'townC2'], [2, 'townC1']]) {
      $(id).textContent = list.filter((t) => colorFor(t.n) === CLASSES[i].color).length;
    }
    $('townUpdated').textContent = `Dati di Quantified Self, aggiornati il ${new Date(data.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}`;
    drawList(list);
  }

  async function loadGeo() {
    if (geo) return;
    const res = await fetch(URL_GEO);
    if (!res.ok) throw new Error('Confini dei comuni non disponibili.');
    geo = new Map((await res.json()).features.map((f) => [f.properties.name, f]));
  }

  async function loadData(force) {
    const token = store.get('qsToken', '');
    if (!token) return;
    if (!force && data && Date.now() - data.at < MAX_AGE) return;
    let res;
    try {
      res = await fetch(URL_TOWNS, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
    } catch { throw new Error('Quantified Self non raggiungibile: riprova più tardi.'); }
    if (res.status === 401) throw new Error('Token non accettato da Quantified Self: controllalo in Impostazioni.');
    if (!res.ok) throw new Error(`Quantified Self ha risposto con l'errore ${res.status}.`);
    const json = await res.json();
    if (!Array.isArray(json.towns)) throw new Error('Risposta inattesa da Quantified Self.');
    // nel frattempo il token è stato tolto: non si salva niente
    if (store.get('qsToken', '') !== token) return;
    data = { at: Date.now(), generated: json.generated, towns: json.towns };
    store.set('towns', JSON.stringify(data));
  }

  /** Carica quello che manca e ridisegna; con force rilegge i comuni anche se recenti. */
  function refresh(force = false) {
    if (loading) return loading.then(() => (force ? refresh(true) : undefined));
    loading = (async () => {
      renderTowns(); // subito quello che c'è già
      try {
        if (!geo || force || !data) setStatus('Carico i comuni…');
        const [g, d] = await Promise.allSettled([loadGeo(), loadData(force)]);
        refreshYears();
        renderTowns();
        const bad = [d, g].find((r) => r.status === 'rejected');
        if (bad) setStatus(bad.reason.message, true);
        else setStatus(force ? 'Comuni aggiornati ✓' : '');
      } finally {
        loading = null;
      }
    })();
    return loading;
  }

  function setView(on, atStart = false) {
    if (on === comuniView) return;
    comuniView = on;
    store.set('view', on ? 'towns' : 'heat');
    $('viewHeat').classList.toggle('on', !on);
    $('viewTowns').classList.toggle('on', on);
    $('heatView').hidden = on;
    $('townView').hidden = !on;
    $('shareMake').hidden = on;
    if (on) {
      // all'apertura le tracce non sono ancora inquadrate: si farà al ritorno
      back = atStart ? null : { center: map.getCenter(), zoom: map.getZoom() };
      needFit = true;
      heat.remove();
      recLayer.remove();
      map.attributionControl.addAttribution(ATTRIB);
      refreshYears();
      refresh();
    } else {
      map.closePopup();
      if (layer) layer.remove();
      layer = null;
      map.attributionControl.removeAttribution(ATTRIB);
      heat.addTo(map);
      recLayer.addTo(map);
      if (back) map.setView(back.center, back.zoom, { animate: false });
      refreshYears();
      render(!back);
    }
  }

  $('viewHeat').addEventListener('click', () => setView(false));
  $('viewTowns').addEventListener('click', () => setView(true));
  $('year').addEventListener('change', () => { map.closePopup(); renderTowns(); });
  $('townSearch').addEventListener('input', () => drawList(selected()));
  $('townRefresh').addEventListener('click', () => (store.get('qsToken', '') ? refresh(true) : openToken()));

  function openToken() {
    $('panel').classList.remove('collapsed');
    $('settings').open = true;
    $('townSettings').open = true;
    $('qsToken').focus();
  }
  $('townOpenToken').addEventListener('click', openToken);

  const tokenHint = () => {
    const has = !!store.get('qsToken', '');
    $('qsTokenHint').textContent = has ? 'Token salvato in questo browser ✓' : 'Nessun token salvato.';
    $('clearTowns').hidden = !has && !data;
  };
  $('qsSave').addEventListener('click', async () => {
    const t = $('qsToken').value.trim().replace(/^Bearer\s+/i, '');
    if (!t) return;
    store.set('qsToken', t);
    $('qsToken').value = '';
    tokenHint();
    setView(true);
    await refresh(true);
    tokenHint();
  });
  $('clearTowns').addEventListener('click', () => {
    if (!confirm('Togliere da questo browser il token e i comuni scaricati?')) return;
    store.set('qsToken', '');
    store.set('towns', 'null');
    data = null;
    tokenHint();
    refreshYears();
    renderTowns();
    setStatus('Token e comuni rimossi.');
  });
  // "Cancella i dati salvati nel browser": via anche i comuni (il token resta)
  $('clear').addEventListener('click', () => setTimeout(() => {
    store.set('towns', 'null');
    data = null;
    renderTowns();
  }));

  // quanti comuni nel periodo scelto (per l'immagine da condividere)
  const count = (y) => (data?.towns || []).filter((t) => (y === 'all' ? t.days : t.years?.[y] || 0) > 0).length;

  window.Comuni = { years, count };
  tokenHint();
  if (store.get('view', 'heat') === 'towns') setView(true, true);
})();
