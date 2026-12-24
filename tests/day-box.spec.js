// The Day box module (CONTEXT.md › Day box) decides what goes in one date's square; the year view and the PDF only draw it.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function open(page, hash = '#year-2027') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(APP + hash);
  await page.waitForFunction(() => window.__planner);
  return errors;
}
// Runs dayBox in the page with plain events; returns titles instead of event objects.
function box(page, args) {
  return page.evaluate(a => {
    const r = window.__planner.dayBox(a), t = list => list.map(e => e.title);
    return { ...r, shown: t(r.shown), groups: Object.fromEntries(Object.entries(r.groups).map(([k, v]) => [k, t(v)])),
      bands: r.bands.map(b => b.type ? 'type:' + b.type.id : b.holiday) };
  }, args);
}
const ev = (title, more = {}) => ({ title, allDay: true, type: '', ...more });

test('events are placed top, then middle, then bottom, each in its own order', async ({ page }) => {
  await open(page);
  const r = await box(page, { weekday: 3, events: [ev('B1', { pos: 'bottom' }), ev('T1'), ev('M1', { pos: 'middle' }), ev('T2'), ev('B2', { pos: 'bottom' })] });
  expect(r.shown).toEqual(['T1', 'T2', 'M1', 'B1', 'B2']);
  expect(r.groups).toEqual({ top: ['T1', 'T2'], middle: ['M1'], bottom: ['B1', 'B2'] });
  expect(r.more).toBeNull();
});

test('"+N more" goes in the group of the first event left out', async ({ page }) => {
  await open(page);
  const events = [ev('T1'), ev('T2'), ev('B1', { pos: 'bottom' }), ev('B2', { pos: 'bottom' }), ev('B3', { pos: 'bottom' })];
  // the screen: three lines, "+N more" takes no room
  let r = await box(page, { weekday: 3, events, room: 3, moreHeight: 0 });
  expect(r.shown).toEqual(['T1', 'T2', 'B1']);
  expect(r.more).toEqual({ count: 2, group: 'bottom' });
  // paper: "+N more" needs a line of its own, so one more event steps aside for it
  r = await box(page, { weekday: 3, events, room: 3, moreHeight: 1 });
  expect(r.shown).toEqual(['T1', 'T2']);
  expect(r.more).toEqual({ count: 3, group: 'bottom' });
  expect(r.spare).toBe(0);
  // too little room even for "+N more"
  r = await box(page, { weekday: 3, events, room: .5, moreHeight: 1 });
  expect(r.shown).toEqual([]);
  expect(r.more).toBeNull();
});

test('bigger text takes more room', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => window.__planner.dayBox({ weekday: 3, room: 4.2, moreHeight: 1, // four normal events would show three here
    heightOf: e => ({ 1: 1.35, 2: 1, 3: .75 })[e.size || 2],
    events: [{ title: 'Big', size: 1 }, { title: 'Big too', size: 1 }, { title: 'Small', size: 3 }, { title: 'Normal' }] }).shown.map(e => e.title));
  expect(r).toEqual(['Big', 'Big too']);
});

test('shading: holiday first, then shaded event types, at most four; weekends only when nothing else', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const S = window.__planner.S;
    S.prefs.typeShade = true; S.prefs.weekend = true;
    S.prefs.types = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, name: id, color: '#336699', shade: true })).concat({ id: 'plain', name: 'plain', color: '#999999', shade: false });
  });
  const typed = ['a', 'b', 'c', 'd', 'e', 'plain'].map(type => ev(type, { type }));
  let r = await box(page, { weekday: 6, holiday: { name: 'Fourth of July', observed: true }, events: typed });
  expect(r.bands).toEqual(['observed', 'type:a', 'type:b', 'type:c']);
  expect(r.weekend).toBe(true);
  expect(r.shadeWeekend).toBe(false);
  r = await box(page, { weekday: 6, events: typed, typeShade: false });
  expect(r.bands).toEqual([]);
  expect(r.shadeWeekend).toBe(true);
  r = await box(page, { weekday: 3, events: [] });
  expect(r.shadeWeekend).toBe(false);
  await page.evaluate(() => { window.__planner.S.prefs.weekend = false; });
  r = await box(page, { weekday: 0, events: [] });
  expect([r.weekend, r.shadeWeekend]).toEqual([false, false]);
});

test('counts holiday clashes that have not been reviewed', async ({ page }) => {
  await open(page);
  const r = await box(page, { weekday: 3, events: [ev('A', { holiday: { name: 'X' } }), ev('B', { holiday: { name: 'X' }, acked: true }), ev('C')] });
  expect(r.clashes).toBe(1);
});

test('the year view and the PDF agree on which events show and where "+N more" goes', async ({ page }) => {
  // the PDF preview draws with the same code as the PDF; record the text it draws
  await page.addInitScript(() => {
    window.__drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { window.__drawn.push({ t: String(t), x, y }); return fill.apply(this, arguments); };
  });
  const errors = await open(page);
  const order = ['Top 1', 'Top 2', 'Bottom 1', 'Bottom 2', 'Bottom 3', 'Bottom 4', 'Bottom 5', 'Bottom 6'];
  await page.evaluate(titles => {
    const P = window.__planner;
    titles.forEach((title, i) => { P.S.events['e' + i] = { id: 'e' + i, date: '2027-03-10', title, allDay: true, start: '', end: '', location: '', notes: '', type: '', color: '#2f74c0', tz: 'UTC', ...(i > 1 ? { pos: 'bottom' } : {}) }; });
    P.render();
  }, order);
  // the year view
  const cell = page.locator('[data-date="2027-03-10"]');
  await expect(cell.locator('.chip')).toHaveText(['Top 1', 'Top 2', 'Bottom 1']);
  await expect(cell.locator('.cpb .more')).toHaveText('+5 more');
  // three top events and one bottom one: the hidden event belongs at the bottom, so "+1 more" goes there, not after the top group
  await page.evaluate(() => {
    const P = window.__planner;
    ['Top A', 'Top B', 'Top C', 'Bottom A'].forEach((title, i) => { P.S.events['f' + i] = { id: 'f' + i, date: '2027-03-11', title, allDay: true, start: '', end: '', location: '', notes: '', type: '', color: '#2f74c0', tz: 'UTC', ...(i === 3 ? { pos: 'bottom' } : {}) }; });
    P.render();
  });
  const cell2 = page.locator('[data-date="2027-03-11"]');
  await expect(cell2.locator('.chip')).toHaveText(['Top A', 'Top B', 'Top C']);
  await expect(cell2.locator('.cpb .more')).toHaveText('+1 more');
  // the PDF (the wall calendar preview)
  await page.evaluate(() => { window.__drawn = []; });
  await page.click('#openExport');
  await page.waitForFunction(() => window.__drawn.some(d => /^\+\d+ more$/.test(d.t)));
  const drawn = await page.evaluate(() => window.__drawn);
  const titles = drawn.filter(d => order.includes(d.t)), more = drawn.find(d => /^\+\d+ more$/.test(d.t));
  expect(titles.map(d => d.t)).toEqual(order.slice(0, titles.length)); // the first ones in order, the rest left out
  expect(titles.length).toBeGreaterThan(2);
  expect(titles.length).toBeLessThan(order.length);
  expect(more.t).toBe(`+${order.length - titles.length} more`);
  // in the bottom group: below every title drawn
  for (const t of titles) expect(more.y).toBeGreaterThan(t.y);
  expect(errors).toEqual([]);
});
