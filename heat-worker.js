'use strict';

// Disegna il calore fuori dalla pagina, così la mappa non si blocca mentre si calcola.
importScripts('heat-draw.js' + self.location.search);

let data = null, lut = null;
const acc = new OffscreenCanvas(1, 1), out = new OffscreenCanvas(1, 1);
let actx = null, octx = null;

self.onmessage = ({ data: msg }) => {
  if (msg.type === 'data') { data = msg.data; return; }
  if (msg.type === 'lut') { lut = msg.lut; return; }
  const { view, id } = msg;
  try {
    for (const c of [acc, out]) if (c.width !== view.w || c.height !== view.h) { c.width = view.w; c.height = view.h; }
    actx ||= acc.getContext('2d', { willReadFrequently: true });
    octx ||= out.getContext('2d');
    heatDraw(actx, octx, data, view, lut);
    const bitmap = out.transferToImageBitmap();
    self.postMessage({ id, bitmap }, [bitmap]);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
