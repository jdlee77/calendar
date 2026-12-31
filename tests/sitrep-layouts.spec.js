// Battle test for the sitrep's PDF layouts: every layout, on every paper size, over a week, a month and a year of
// hostile data (very long titles and words, long locations and notes, a packed day, multi-day events, holidays,
// characters the PDF fonts can't show), must keep every piece of text inside the page margins and never overlap text.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');
const LAYOUTS = ['compact', 'agenda', 'table', 'week'];
const PAPERS = { letter: [612, 792], a4: [595.28, 841.89], legal: [612, 1008] };
const LANDSCAPE = { table: true, week: true };
const M = 36;

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(2027, 2, 1, 9, 0)); // Monday, March 1, 2027
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  await page.evaluate(() => {
    const P = window.__planner, E = (id, o) => { P.S.events[id] = { id, allDay: true, start: '', end: '', tz: 'UTC', type: '', color: '#5a6878', location: '', notes: '', ...o }; };
    P.S.prefs.displayTz = 'UTC';
    const long = 'Strategic planning offsite with the regional leadership team, partners and our new advisory board members';
    const notes = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}: bring the printed agenda, the budget binder, the Q${(i % 4) + 1} numbers and a laptop charger; ask about parking.`).join('\n');
    E('trip', { title: 'Lisbon and Porto trip with a very long name that keeps going', date: '2027-02-26', days: 9, type: 'personal', location: 'Lisbon, Portugal' });
    E('word', { title: 'Supercalifragilisticexpialidocious'.repeat(3), date: '2027-03-01', allDay: false, start: '08:00', end: '08:30', type: 'client' });
    E('longt', { title: long, date: '2027-03-01', allDay: false, start: '10:00', end: '16:30', type: 'training', location: 'The Grand Conference Center, Ballroom C, 1234 Very Long Avenue Name, Portland, Oregon 97201, United States', notes });
    E('emoji', { title: '🎉 Party 🎈 ünïcödé — “quotes”', date: '2027-03-02', type: 'personal' });
    for (let i = 0; i < 26; i++) E('busy' + i, { title: `Back-to-back meeting number ${i + 1} about topic ${'abcdefghijklmnopqrstuvwxyz'[i]}`, date: '2027-03-03', allDay: false, start: `${String(7 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, end: `${String(7 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '55' : '25'}`, type: i % 3 ? 'team' : 'one', location: i % 4 ? '' : 'Room ' + i, notes: i % 5 ? '' : 'Short note.' });
    E('sync', { title: 'Team sync', date: '2027-01-04', allDay: false, start: '09:00', end: '09:30', type: 'team', repeat: { freq: 'weekly', interval: 1, days: [1, 3, 5], endType: 'never' } });
    E('mem', { title: 'Office party on a holiday', date: '2027-05-31', type: 'team', notes: 'Bring snacks.' });
    P.render();
  });
  return errors;
}

// lay a report out on a recording stand-in: every piece of text with its page, position, size and width
const layOut = (page, layout, paper, period) => page.evaluate(([layout, paper, period]) => {
  const P = window.__planner;
  P.srSet({ period, layout, paper, loc: true, notes: true, hol: true, off: [] });
  class Rec extends P.CanvasDoc {
    constructor() { super(document.createElement('canvas'), 1, 0, 0, -1); this.log = []; }
    text(t, x, y, opt = {}) { const s = String(t); if (s.trim()) this.log.push({ pg: this.pg, t: s, x, y, z: this.size, w: this.getTextWidth(s), a: opt.align || 'left' }); }
  }
  const doc = new Rec(), D = P.sitrepData();
  P.sitrepPDF(D, paper, { doc }, layout);
  return { pages: doc.getNumberOfPages(), log: doc.log, days: D.days.length };
}, [layout, paper, period]);

function problems(r, layout, paper) {
  const [a, b] = PAPERS[paper], [pw, ph] = LANDSCAPE[layout] ? [b, a] : [a, b];
  const out = [];
  const box = e => { const l = e.a === 'right' ? e.x - e.w : e.a === 'center' ? e.x - e.w / 2 : e.x; return { l, r: l + e.w, t: e.y - e.z * .75, b: e.y + e.z * .22, e }; };
  const boxes = r.log.map(box);
  for (const x of boxes) {
    if (x.l < M - .5 || x.r > pw - M + .5) out.push(`off the side: "${x.e.t.slice(0, 40)}" ${x.l.toFixed(1)}–${x.r.toFixed(1)} of ${pw}`);
    if (x.t < M - 1 || x.b > ph - M + 12) out.push(`off the top or bottom: "${x.e.t.slice(0, 40)}" at ${x.e.y.toFixed(1)} of ${ph}`);
    if (x.e.pg < 0 || x.e.pg >= r.pages) out.push(`on a page that doesn't exist: "${x.e.t.slice(0, 40)}"`);
  }
  for (let p = 0; p < r.pages; p++) {
    const on = boxes.filter(x => x.e.pg === p);
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const A = on[i], B = on[j], ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
      if (ox > .5 && oy > .5) out.push(`overlap on page ${p + 1}: "${A.e.t.slice(0, 30)}" and "${B.e.t.slice(0, 30)}"`);
    }
  }
  return out;
}

for (const layout of LAYOUTS) {
  test(`${layout}: text stays on the page and never overlaps, on every paper, for a week, a month and a year`, async ({ page }) => {
    const errors = await open(page);
    for (const paper of Object.keys(PAPERS)) for (const period of ['d7', 'mThis', 'year']) {
      const r = await layOut(page, layout, paper, period);
      expect(r.pages, `${layout} ${paper} ${period}`).toBeGreaterThan(0);
      expect(problems(r, layout, paper), `${layout} on ${paper} for ${period}`).toEqual([]);
      // every page is numbered, and a run sheet repeats its column headings on every page
      expect(r.log.filter(e => /^Page \d+ of \d+$/.test(e.t)).length).toBe(r.pages);
      if (layout === 'table') expect(r.log.filter(e => e.t === 'EVENT').length).toBe(r.pages);
    }
    // the packed day and the longest texts are all there, cut to fit rather than lost
    const r = await layOut(page, layout, 'letter', 'd7');
    const all = r.log.map(e => e.t).join('\n');
    expect(all).toContain('Supercalifragilistic');
    expect(all).toContain('Back-to-back meeting');
    expect(all).toMatch(/\?+ Party \?+ /);      // characters the PDF fonts lack become "?"
    expect(errors).toEqual([]);
  });
}

test('a period with no events gives a tidy one-page report in every layout', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => window.__planner.srSet({ from: '2031-02-02', to: '2031-02-04' }));
  for (const layout of LAYOUTS) {
    const r = await layOut(page, layout, 'letter', 'custom');
    expect(r.pages).toBe(1);
    expect(problems(r, layout, 'letter')).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('the real PDF matches the preview layout, page for page, in every layout and paper', async ({ page }) => {
  const errors = await open(page);
  const out = await page.evaluate(layouts => {
    const P = window.__planner, res = [];
    for (const layout of layouts) for (const paper of ['letter', 'a4', 'legal']) {
      P.srSet({ period: 'year', layout, paper });
      const D = P.sitrepData(), real = P.sitrepPDF(D, paper, undefined, layout);
      const prev = P.sitrepPDF(D, paper, { canvas: document.createElement('canvas'), scale: .01, page: -1 }, layout);
      const [w, h] = real.internal.pageSize ? [real.internal.pageSize.getWidth(), real.internal.pageSize.getHeight()] : [0, 0];
      res.push({ layout, paper, real: real.getNumberOfPages(), prev: prev.getNumberOfPages(), landscape: w > h });
    }
    return res;
  }, LAYOUTS);
  for (const r of out) {
    expect(r.real, `${r.layout} ${r.paper}`).toBe(r.prev);
    expect(r.landscape, `${r.layout} ${r.paper}`).toBe(!!LANDSCAPE[r.layout]);
  }
  expect(errors).toEqual([]);
});

test('the layout is chosen in the panel or the PDF drawer, and the preview and file follow it', async ({ page }) => {
  const errors = await open(page);
  await page.click('#openCommand');
  await page.selectOption('#srLayout', 'table');
  await page.click('#srPdf');
  await expect(page.locator('input[name=srxLayout][value=table]')).toBeChecked();
  await expect(page.locator('#srpLbl')).toHaveText(/^Page 1 of \d+$/);
  // landscape: the previewed page is wider than tall
  const [w, h] = await page.evaluate(() => { const s = document.querySelector('#srpSizer'); return [s.offsetWidth, s.offsetHeight]; });
  expect(w).toBeGreaterThan(h);
  await page.check('#srxLayouts input[value=week]');
  await expect(page.locator('#srLayout')).toHaveValue('week');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#srGo')]);
  expect(dl.suggestedFilename()).toBe('sitrep-2027-03-01-to-2027-03-07-week.pdf');
  // remembered
  await page.reload(); await page.waitForFunction(() => window.__planner);
  if (!(await page.isVisible('#srPanel'))) await page.click('#openCommand');
  await expect(page.locator('#srLayout')).toHaveValue('week');
  expect(errors).toEqual([]);
});
