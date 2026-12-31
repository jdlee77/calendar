// The Calendar background look: the screen and the PDF draw the same color, picture, fade and credit.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');
const DARK_PAPER = [0x15, 0x1c, 0x25];

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  return errors;
}
const setBg = (page, bg) => page.evaluate(bg => { const P = window.__planner; P.S.prefs.bg = bg; P.render(); }, bg);
// one pixel of the year view's margin, where only the background shows
async function screenPixel(page) {
  const r = await page.evaluate(() => { const v = document.getElementById('yearView').getBoundingClientRect(); return { x: v.x + 4, y: v.y + 4 }; });
  const png = await page.screenshot({ clip: { ...r, width: 1, height: 1 } });
  return page.evaluate(async b64 => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, png.toString('base64'));
}
// one pixel of the PDF year page's margin, from the preview drawing
const printPixel = page => page.evaluate(() => {
  const P = window.__planner, c = document.createElement('canvas');
  P.buildPDF(P.readExport(), { canvas: c, scale: 1, page: 0 });
  return [...c.getContext('2d').getImageData(3, 3, 1, 1).data].slice(0, 3);
});
const close = (a, b) => a.forEach((v, i) => expect(Math.abs(v - b[i]), `${a} vs ${b}`).toBeLessThanOrEqual(3));
const washed = (page, rgb, fade, paper) => page.evaluate(([rgb, fade, paper]) => window.__planner.washed(rgb, fade, paper), [rgb, fade, paper]);

test('a background color looks the same on screen and in print at every fade', async ({ page }) => {
  const errors = await open(page);
  // the fade as set, then what is drawn: the default when unset, and at most 95%
  for (const [fade, drawn] of [[0, 0], [40, .4], [undefined, .7], [95, .95], [100, .95]]) {
    await setBg(page, { kind: 'color', color: '#336699', fade, credit: null });
    expect(await page.evaluate(() => window.__planner.bgLook().fade)).toBeCloseTo(drawn);
    const want = await washed(page, [0x33, 0x66, 0x99], drawn);
    close(await screenPixel(page), want);
    close(await printPixel(page), want);
  }
  expect(errors).toEqual([]);
});

test('a background picture and its credit look the same on screen and in print', async ({ page }) => {
  const errors = await open(page);
  // a flat green picture, from a search whose licence does not ask for a credit
  await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#2a8040'; x.fillRect(0, 0, 64, 64);
    localStorage.setItem('yearplanner.bgimg', JSON.stringify({ src: c.toDataURL('image/jpeg', 1), w: 64, h: 64, at: 1 }));
    const P = window.__planner;
    P.S.prefs.bg = { kind: 'image', fade: 50, credit: { title: 'Green field', artist: 'A. Painter', license: 'CC0', url: 'https://commons.wikimedia.org/', source: 'Wikimedia Commons', needs: false } };
    localStorage.setItem('yearplanner.v1', JSON.stringify({ events: {}, prefs: P.S.prefs }));
  });
  await page.addInitScript(() => {
    window.__drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t) { window.__drawn.push(String(t)); return fill.apply(this, arguments); };
  });
  await page.reload(); await page.waitForFunction(() => window.__planner);
  const want = await washed(page, [0x2a, 0x80, 0x40], .5);
  close(await screenPixel(page), want);
  close(await printPixel(page), want);
  await expect(page.locator('#bgCreditView')).toHaveText(/Green field by A\. Painter/);
  expect((await page.evaluate(() => window.__drawn)).some(t => /Green field by A\. Painter/.test(t))).toBe(true);
  expect(errors).toEqual([]);
});

test('in dark mode the screen washes with its dark paper, and print still washes with white', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const errors = await open(page);
  await setBg(page, { kind: 'color', color: '#336699', fade: 60, credit: null });
  close(await screenPixel(page), await washed(page, [0x33, 0x66, 0x99], .6, DARK_PAPER));
  close(await printPixel(page), await washed(page, [0x33, 0x66, 0x99], .6));
  expect(errors).toEqual([]);
});

test('print greys weekend dates only when weekends are shaded, as the screen does', async ({ page }) => {
  await page.addInitScript(() => {
    window.__drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t) { window.__drawn.push({ t: String(t), c: this.fillStyle }); return fill.apply(this, arguments); };
  });
  const errors = await open(page);
  // January 2027: the 2nd is a Saturday, the 6th a Wednesday (the first of each number on the year page)
  const colors = shade => page.evaluate(shade => {
    const P = window.__planner; P.S.prefs.weekend = shade; window.__drawn = [];
    P.buildPDF(P.readExport(), { canvas: document.createElement('canvas'), scale: 1, page: 0 });
    const first = t => window.__drawn.find(d => d.t === t).c;
    return { saturday: first('2'), wednesday: first('6') };
  }, shade);
  const off = await colors(false), on = await colors(true);
  expect(off.saturday).toBe(off.wednesday);
  expect(on.saturday).not.toBe(on.wednesday);
  // the screen agrees
  const screenGrey = await page.evaluate(() => { window.__planner.render(); return !!document.querySelector('#yearGrid .cell.we'); });
  expect(screenGrey).toBe(true);
  expect(errors).toEqual([]);
});

test('over a background, shaded day boxes are see-through in print at the same strength as on screen', async ({ page }) => {
  const errors = await open(page);
  const fills = await page.evaluate(() => {
    const P = window.__planner, S = P.S;
    S.prefs.types = [...S.prefs.types.filter(t => t.id !== 'fam'), { id: 'fam', name: 'Family', color: '#1f9e89', shade: true }];
    S.prefs.typeShade = true; S.prefs.typeStr = 30; S.prefs.holStr = 40;
    S.events.a = { id: 'a', title: 'Birthday', date: '2027-05-03', allDay: true, start: '', end: '', tz: 'UTC', type: 'fam', color: '#1f9e89' };
    const run = bg => {
      S.prefs.bg = bg ? { kind: 'color', color: '#e8862a', fade: 35, credit: null } : { kind: 'none', color: '#dbe7f3', fade: 70, credit: null };
      P.render();
      // record each filled rectangle with the fill color and opacity it was drawn with
      const proto = P.CanvasDoc.prototype, rect = proto.rect, gs = proto.setGState, out = [];
      let alpha = 1;
      proto.setGState = function (g) { alpha = g.opacity ?? 1; return gs.call(this, g); };
      proto.rect = function (x, y, w, h, st) { if (String(st).includes('F')) out.push({ fill: this.fill, alpha }); return rect.call(this, x, y, w, h, st); };
      try { P.buildPDF({ ...P.readExport(), year: true, months: false, days: 'none', size: 'tabloid', orient: 'landscape', typeShade: true, bg: true }, { canvas: document.createElement('canvas'), scale: .1, page: 0, dx: 0, dy: 0 }); }
      finally { proto.rect = rect; proto.setGState = gs; }
      return out;
    };
    return { withBg: run(true), without: run(false) };
  });
  const teal = f => /31,\s*158,\s*137|#1f9e89/i.test(f.fill);
  // with a background: the type's own color at 30%, never the old near-solid 72%
  // (the small solid square beside the title is teal too; the box's shading is the see-through one)
  const typeFill = fills.withBg.filter(teal);
  expect(typeFill.filter(f => Math.abs(f.alpha - .3) < 1e-6).length).toBe(1);
  expect(typeFill.filter(f => f.alpha !== 1 && Math.abs(f.alpha - .3) >= 1e-6)).toEqual([]);
  expect(fills.withBg.some(f => Math.abs(f.alpha - .72) < 1e-6)).toBe(false);
  // holidays at the holiday strength (40%), observed ones at half that
  expect(fills.withBg.some(f => Math.abs(f.alpha - .4) < 1e-6)).toBe(true);
  // without a background nothing changes: solid pale shades
  expect(fills.without.filter(teal).length).toBe(1); // only the square beside the title
  expect(fills.without.every(f => f.alpha === 1)).toBe(true);
  expect(errors).toEqual([]);
});
