// Event titles in a printed day box shrink to fit rather than being cut off with "...".
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  // the days from a real year page where titles were cut: long birthday names at the largest event text
  await page.evaluate(() => {
    const P = window.__planner;
    P.S.prefs.types = [...P.S.prefs.types.filter(t => t.id !== 'fam'), { id: 'fam', name: 'Family', color: '#1f9e89', shade: true, size: 1 }];
    const E = (id, title, date, extra = {}) => { P.S.events[id] = { id, title, date, allDay: true, start: '', end: '', tz: 'UTC', type: 'fam', color: '#1f9e89', ...extra }; };
    E('a', "Jadyn Nelson's 20th birthday", '2027-07-07'); E('b', "Mackenzie Lee's 11th birthday", '2027-07-11');
    E('c', "Oslo Larsen's 12th birthday", '2027-07-15'); E('d', "Bettina Kelch's 45th birthday", '2027-07-18');
    E('e', 'Closed on WA house (3 years)', '2027-07-18', { type: 'personal', size: 3, pos: 'bottom' });
    P.render();
  });
  return errors;
}

// the year page's text, laid out on a stand-in that records every piece of text and its size
const yearText = (page, opts) => page.evaluate(opts => {
  const P = window.__planner, proto = P.CanvasDoc.prototype, orig = proto.text, out = [];
  proto.text = function (t, x, y, opt) { out.push({ t: String(t), z: this.size }); return orig.call(this, t, x, y, opt); };
  try { P.buildPDF({ ...P.readExport(), year: true, months: false, days: 'none', size: 'tabloid', orient: 'landscape', margin: 'standard', weekNums: true, evTitles: true, ...opts }, { canvas: document.createElement('canvas'), scale: .1, page: 0, dx: 0, dy: 0 }); }
  finally { proto.text = orig; }
  return out;
}, opts);

for (const textSize of ['standard', 'larger']) {
  test(`${textSize} text: long titles shrink to fit their day box instead of being cut off`, async ({ page }) => {
    const errors = await open(page);
    const text = await yearText(page, { textSize });
    const joined = text.map(e => e.t).join(' ').replace(/\s+/g, ' ');
    for (const title of ["Jadyn Nelson's 20th birthday", "Mackenzie Lee's 11th birthday", "Oslo Larsen's 12th birthday", "Bettina Kelch's 45th birthday", 'Closed on WA house (3 years)']) {
      expect(joined, title).toContain(title);
    }
    expect(text.filter(e => e.t.endsWith('...'))).toEqual([]);
    expect(joined).not.toContain('Mackenzi e'); // and no word is split across lines
    expect(errors).toEqual([]);
  });
}

test('a title is made smaller only as far as it needs, and not below half its size', async ({ page }) => {
  const errors = await open(page);
  const sizes = await page.evaluate(() => {
    const P = window.__planner, proto = P.CanvasDoc.prototype, orig = proto.text, out = {};
    proto.text = function (t, x, y, opt) { const s = String(t); if (/Jadyn|Planning/.test(s)) out[s.trim()] = this.size; return orig.call(this, t, x, y, opt); };
    P.S.events.p = { id: 'p', title: 'Planning', date: '2027-07-08', allDay: true, start: '', end: '', tz: 'UTC', type: 'fam', color: '#1f9e89' }; P.render();
    try { P.buildPDF({ ...P.readExport(), year: true, months: false, days: 'none', size: 'tabloid', orient: 'landscape', margin: 'standard', weekNums: true, evTitles: true, textSize: 'larger' }, { canvas: document.createElement('canvas'), scale: .1, page: 0, dx: 0, dy: 0 }); }
    finally { proto.text = orig; }
    return out;
  });
  const short = sizes.Planning, long = sizes.Jadyn;
  expect(short).toBeGreaterThan(0);
  expect(long).toBeLessThan(short);       // the long title was shrunk; the short one on the next day kept its size
  expect(long).toBeGreaterThanOrEqual(short * .5 - 1e-6);
  expect(errors).toEqual([]);
});
