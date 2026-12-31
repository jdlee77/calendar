// The credit line: one small line, on screen under the calendar and at the foot of every PDF page, where it starts with
// the planner's web address.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // the picture set is stood in for, so the test needs no network
  await page.route('**/twemoji@*/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="#e44"/></svg>' }));
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  await page.evaluate(() => {
    const P = window.__planner;
    P.S.events.x = { id: 'x', title: 'Dentist', date: '2027-01-05', allDay: true, start: '', end: '', tz: 'UTC', type: '', color: '#5a6878' };
    P.render();
  });
  return errors;
}

// lays out each page of a PDF (a year page, January, and Jan 5's day page) and returns its credit line(s), with their
// size, position and the page's size
const footers = (page, opts = {}) => page.evaluate(opts => {
  const P = window.__planner, proto = P.CanvasDoc.prototype, orig = proto.text, out = [];
  const o = { ...P.readExport(), year: true, months: true, days: 'events', from: 0, to: 0, size: 'letter', margin: 'standard', bg: true, ...opts };
  let pg = 0;
  proto.text = function (t, x, y, opt) { if (String(t).startsWith(P.SITE_URL)) out.push({ pg, t: String(t), x, y, z: this.size, w: this.getTextWidth(String(t)) }); return orig.call(this, t, x, y, opt); };
  try {
    const pages = P.buildPDF(o, { canvas: document.createElement('canvas'), scale: .1, page: 0, dx: 0, dy: 0 }).length;
    for (pg = 1; pg < pages; pg++) P.buildPDF(o, { canvas: document.createElement('canvas'), scale: .1, page: pg, dx: 0, dy: 0 });
    return { pages, lines: out };
  } finally { proto.text = orig; }
}, opts);

test('every PDF page ends with one 10 pt line that starts with the web address', async ({ page }) => {
  const errors = await open(page);
  for (const [size, margin] of [['letter', 'standard'], ['tabloid', 'standard'], ['letter', 'narrow'], ['a4', 'binder']]) {
    const r = await footers(page, { size, margin });
    expect(r.pages).toBe(3);
    expect(r.lines.map(l => l.pg), `${size} ${margin}`).toEqual([0, 1, 2]);
    for (const l of r.lines) { expect(l.z).toBe(10); expect(l.t).not.toContain('\n'); }
  }
  // with nothing to credit, it is just the address
  expect((await footers(page)).lines.map(l => l.t)).toEqual(Array(3).fill('jdlee77.github.io/calendar'));
  expect(errors).toEqual([]);
});

test('the line credits day pictures only on pages that show one, and stays one line inside the margins', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.dayPics = { '2027-01-05': { e: '1f382', t: 40 } }; P.render(); });
  // the picture is drawn once it has loaded
  await expect.poll(async () => (await footers(page)).lines.filter(l => l.t.includes('Twemoji')).length, { timeout: 10000 }).toBe(2);
  const r = await footers(page);
  expect(r.lines[0].t).toBe('jdlee77.github.io/calendar  ·  Day pictures: Twemoji by Twitter, Inc. and contributors, CC BY 4.0'); // year page
  expect(r.lines[2].t).toBe('jdlee77.github.io/calendar');   // the day page has no day picture
  // on a narrow page the long line shrinks (not below 6 pt) to stay on one line between the margins
  const small = await footers(page, { size: 'custom', cw: 4, ch: 6, cu: 'in', orient: 'portrait' });
  const yr = small.lines[0];
  expect(yr.z).toBeLessThan(10); expect(yr.z).toBeGreaterThanOrEqual(6);
  expect(yr.x + yr.w).toBeLessThanOrEqual(4 * 72 - yr.x + .5);
  expect(errors).toEqual([]);
});

test('on screen the credits sit on one line at 10 pt', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.dayPics = { '2027-01-05': { e: '1f382', t: 40 } }; P.render(); });
  const line = page.locator('#creditsView');
  await expect(line).toContainText('Day pictures: Twemoji');
  expect(parseFloat(await line.evaluate(el => getComputedStyle(el).fontSize))).toBeCloseTo(10 * 96 / 72, 1);
  expect(await line.evaluate(el => getComputedStyle(el).whiteSpace)).toBe('nowrap');
  expect(await line.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(20); // a single line
  expect(errors).toEqual([]);
});
