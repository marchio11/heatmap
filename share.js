'use strict';

/*
 * Immagine pronta per una storia (1080×1920): la mappa scura, i percorsi dell'anno scelto e
 * pochi numeri di riepilogo. Niente icone (casa, record): solo le strade.
 */
(() => {
  const W = 1080, H = 1920;
  const AREA = { left: 50, right: W - 50, top: 340, bottom: H - 380 }; // dove stanno i percorsi
  let file = null;

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // inquadratura che contiene tutti i percorsi (coordinate di Mercatore da 0 a 1)
  function frame(data) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < data.box.length; i += 4) {
      minX = Math.min(minX, data.box[i]); minY = Math.min(minY, data.box[i + 1]);
      maxX = Math.max(maxX, data.box[i + 2]); maxY = Math.max(maxY, data.box[i + 3]);
    }
    const aw = AREA.right - AREA.left, ah = AREA.bottom - AREA.top;
    const world = Math.min(aw / Math.max(maxX - minX, 1e-9), ah / Math.max(maxY - minY, 1e-9), 256 * 2 ** 13);
    return {
      world,
      ox: (minX + maxX) / 2 * world - (AREA.left + aw / 2),
      oy: (minY + maxY) / 2 * world - (AREA.top + ah / 2),
    };
  }

  async function drawTiles(ctx, { world, ox, oy }) {
    const z = Math.max(0, Math.min(18, Math.round(Math.log2(world / 256))));
    const n = 2 ** z, size = world / n;
    const jobs = [];
    for (let x = Math.floor(ox / size); x * size < ox + W; x++) {
      for (let y = Math.max(0, Math.floor(oy / size)); y < n && y * size < oy + H; y++) {
        jobs.push(loadImage(`https://tile.openstreetmap.org/${z}/${((x % n) + n) % n}/${y}.png`)
          .then((img) => img && { img, x: x * size - ox, y: y * size - oy }));
      }
    }
    const tiles = (await Promise.all(jobs)).filter(Boolean);
    ctx.save();
    ctx.filter = 'invert(1) hue-rotate(180deg) grayscale(0.85) brightness(0.75) contrast(1.15)'; // come .dark-tiles
    for (const t of tiles) ctx.drawImage(t.img, Math.floor(t.x), Math.floor(t.y), Math.ceil(size) + 1, Math.ceil(size) + 1);
    ctx.restore();
    return tiles.length === jobs.length;
  }

  // numeri di ciò che si vede (stesse caselle del pannello)
  function totals(segs) {
    let km = 0;
    const days = new Set();
    for (const s of segs) {
      if (s.timeline) {
        if (show.t) { km += s.km.vehicle; days.add(s.day); }
        continue;
      }
      if (!s.pieces.some((p) => show[p.m])) continue;
      km += (show.w ? s.km.walk : 0) + (show.v ? s.km.vehicle : 0) + (show.b ? s.km.bike || 0 : 0);
      days.add(s.day);
    }
    return { km: Math.round(km), days: days.size };
  }

  function shade(ctx, y0, y1) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(14,15,19,0.95)');
    g.addColorStop(1, 'rgba(14,15,19,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
  }

  async function makeImage() {
    const segs = currentSegments();
    const pieces = visiblePieces(segs);
    if (!pieces.length) throw new Error('Nessun percorso da mostrare: controlla l\'anno e le caselle.');
    const data = packSegments(pieces);
    const view = frame(data);

    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0e0f13';
    ctx.fillRect(0, 0, W, H);
    const complete = await drawTiles(ctx, view);

    const acc = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const heatCanvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    heatDraw(acc.getContext('2d', { willReadFrequently: true }), heatCanvas.getContext('2d'), data,
      { ...view, w: W, h: H, lineWidth: 3.2, step: STEP * 2.5 }, LUT32);
    ctx.drawImage(heatCanvas, 0, 0);

    shade(ctx, 0, 380);
    shade(ctx, H, H - 440);
    const year = $('year').value;
    const font = (size, weight = 700) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = font(96, 800);
    ctx.fillText(/^\d{4}$/.test(year) ? `Il mio ${year}` : 'Le mie strade', W / 2, 190);
    ctx.fillStyle = '#ff8a2a';
    ctx.font = font(38, 600);
    ctx.fillText('tutte le strade percorse', W / 2, 258);

    const t = totals(segs);
    const stats = [[t.km.toLocaleString('it-IT', { useGrouping: 'always' }), 'km'], [String(t.days), 'giorni']];
    const towns = window.Comuni?.count(year);
    if (towns) stats.push([towns.toLocaleString('it-IT'), 'comuni']);
    stats.forEach(([value, label], i) => {
      const x = W * (i + 0.5) / stats.length;
      ctx.fillStyle = '#fff';
      ctx.font = font(76, 800);
      ctx.fillText(value, x, H - 190);
      ctx.fillStyle = '#9a9cab';
      ctx.font = font(34, 500);
      ctx.fillText(label, x, H - 135);
    });
    ctx.fillStyle = '#9a9cab';
    ctx.font = font(22, 400);
    ctx.fillText('© OpenStreetMap contributors', W / 2, H - 40);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return { blob, complete, name: `heatmap-${year === 'all' ? 'sempre' : year}.png` };
  }

  function close() {
    $('shareBox').hidden = true;
    URL.revokeObjectURL($('shareImg').src);
    $('shareImg').removeAttribute('src');
    file = null;
  }

  $('shareMake').addEventListener('click', async () => {
    const btn = $('shareMake');
    btn.disabled = true;
    setStatus('Preparo l\'immagine…');
    try {
      const out = await makeImage();
      file = new File([out.blob], out.name, { type: 'image/png' });
      $('shareImg').src = URL.createObjectURL(out.blob);
      $('shareSend').hidden = !navigator.canShare?.({ files: [file] });
      $('shareSave').href = $('shareImg').src;
      $('shareSave').download = out.name;
      $('shareBox').hidden = false;
      setStatus(out.complete ? '' : 'Qualche riquadro della mappa di sfondo non si è caricato: riprova.', !out.complete);
    } catch (err) {
      setStatus(err.message || 'Non sono riuscito a creare l\'immagine.', true);
    } finally {
      btn.disabled = false;
    }
  });
  $('shareSend').addEventListener('click', () => navigator.share({ files: [file] }).catch(() => {}));
  $('shareClose').addEventListener('click', close);
})();
