'use strict';

/*
 * Disegno del calore, senza Leaflet né DOM: lo usa il Web Worker (heat-worker.js) e, se il browser
 * non ha OffscreenCanvas, la pagina stessa.
 * Le coordinate arrivano già proiettate (Mercatore, da 0 a 1), così a ogni ridisegno bastano
 * una moltiplicazione e una sottrazione per punto.
 *
 * data: { xy: Float64Array [x0,y0,x1,y1,…], start: Int32Array (primo punto di ogni traccia, più la fine),
 *         box: Float64Array [minX,minY,maxX,maxY per traccia] }
 * view: { w, h (pixel veri), world (larghezza del mondo in pixel veri), ox, oy (angolo in alto a sinistra),
 *         lineWidth, step (intensità di un passaggio) }
 */
function heatDraw(acc, out, data, view, lut) {
  const { w: W, h: H, world, ox, oy } = view;
  out.clearRect(0, 0, W, H);
  if (!data || data.start.length < 2 || !W || !H) return;
  const { xy, start, box } = data;

  // 1) ogni traccia aggiunge "luce" in modo additivo
  acc.globalCompositeOperation = 'source-over';
  acc.fillStyle = '#000';
  acc.fillRect(0, 0, W, H);
  acc.globalCompositeOperation = 'lighter';
  acc.strokeStyle = `rgb(${view.step},${view.step},${view.step})`;
  acc.lineWidth = view.lineWidth;
  acc.lineJoin = 'round';
  acc.lineCap = 'round';

  // tracce fuori dallo schermo (con un margine del 5%) saltate
  const left = (ox - W * 0.05) / world, right = (ox + W * 1.05) / world;
  const top = (oy - H * 0.05) / world, bottom = (oy + H * 1.05) / world;

  for (let s = 0; s < start.length - 1; s++) {
    const b = s * 4;
    if (box[b + 2] < left || box[b] > right || box[b + 3] < top || box[b + 1] > bottom) continue;
    acc.beginPath();
    let lx = 0, ly = 0;
    const first = start[s] * 2, end = start[s + 1] * 2;
    for (let i = first; i < end; i += 2) {
      const x = xy[i] * world - ox, y = xy[i + 1] * world - oy;
      if (i === first) acc.moveTo(x, y);
      else if (Math.abs(x - lx) + Math.abs(y - ly) >= 1) acc.lineTo(x, y); // punti sullo stesso pixel: saltati
      else continue;
      lx = x; ly = y;
    }
    acc.stroke();
  }

  // 2) l'intensità accumulata diventa colore (un numero a 32 bit per pixel)
  const src = new Uint32Array(acc.getImageData(0, 0, W, H).data.buffer);
  const img = out.createImageData(W, H);
  const dst = new Uint32Array(img.data.buffer);
  for (let i = 0; i < src.length; i++) {
    const v = src[i] & 255;
    if (v) dst[i] = lut[v];
  }
  out.putImageData(img, 0, 0);
}
