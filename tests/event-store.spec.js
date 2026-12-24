// The Event store: every change to the calendar's events, saving in this browser and to the account, and undo for each batch.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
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
async function seed(page, events) {
  await page.evaluate(evs => {
    const P = window.__planner;
    for (const e of evs) P.S.events[e.id] = { allDay: true, start: '', end: '', location: '', notes: '', type: '', color: '#2f74c0', tz: 'UTC', ...e };
    localStorage.setItem('yearplanner.v1', JSON.stringify({ events: P.S.events, prefs: P.S.prefs }));
    P.render();
  }, events);
}
const titles = page => page.evaluate(() => Object.values(window.__planner.S.events).map(e => e.title).sort());
// what this browser has saved, as a reload would see it
const saved = page => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('yearplanner.v1')).events).map(e => e.title).sort());
async function tab(page, name) {
  if (!(await page.isVisible('#outlook .drawer'))) await page.click('#openOutlook');
  await page.click(`#outlook input[name=olTab][value=${name}] + span`);
}
function tmp(testInfo, name, text) { const p = testInfo.outputPath(name); fs.writeFileSync(p, text); return p; }
async function importCSV(page, file) {
  await tab(page, 'import');
  await page.setInputFiles('#olFile', file);
  await expect(page.locator('#olGo')).toBeVisible();
  await page.click('#olGo');
  await expect(page.locator('#olMsg')).toContainText('Imported');
}
const CSV = '"Subject","Start Date","All day event"\r\n"Alpha","3/3/2027","True"\r\n"Bravo","3/4/2027","True"\r\n';
const backup = (events, prefs = {}) => JSON.stringify({ app: 'yearplanner', version: 1, events: Object.fromEntries(events.map(e => [e.id, { allDay: true, start: '', end: '', tz: 'UTC', ...e }])), prefs });

test('an Outlook import can be undone, and is saved in this browser', async ({ page }, testInfo) => {
  const errors = await open(page);
  await seed(page, [{ id: 'k', date: '2027-01-05', title: 'Keep me' }]);
  await importCSV(page, tmp(testInfo, 'a.csv', CSV));
  expect(await titles(page)).toEqual(['Alpha', 'Bravo', 'Keep me']);
  expect(await saved(page)).toEqual(['Alpha', 'Bravo', 'Keep me']);
  // the undo survives a reload
  await page.reload(); await page.waitForFunction(() => window.__planner);
  await tab(page, 'import');
  await expect(page.locator('#olUndo')).toContainText('2 events');
  await page.click('#olUndo'); await page.click('#olUndo'); // armed, then confirmed
  await expect(page.locator('#olMsg')).toContainText('Removed 2');
  expect(await titles(page)).toEqual(['Keep me']);
  expect(await saved(page)).toEqual(['Keep me']);
  await expect(page.locator('#olUndoWrap')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a yearly-dates import can be undone', async ({ page }) => {
  const errors = await open(page);
  await tab(page, 'bdays');
  await page.fill('#bdText', 'Ann Lee, 5/5/1990\nBo Kim, 7/7/2000, anniversary');
  await page.click('#bdGo');
  await expect(page.locator('#bdMsg')).toContainText('Added 2 dates');
  expect(await saved(page)).toEqual(['Ann Lee’s birthday', 'Bo Kim’s anniversary']);
  await page.click('#bdUndo'); await page.click('#bdUndo');
  await expect(page.locator('#bdMsg')).toContainText('Removed 2 dates');
  expect(await titles(page)).toEqual([]);
  expect(await saved(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a merge restore adds only the events that are new', async ({ page }, testInfo) => {
  const errors = await open(page);
  await seed(page, [{ id: 'a', date: '2027-01-05', title: 'Already here' }]);
  await tab(page, 'backup');
  await page.setInputFiles('#rsFile', tmp(testInfo, 'b.json', backup([{ id: 'a', date: '2027-01-05', title: 'Changed in backup' }, { id: 'n', date: '2027-02-02', title: 'New one' }])));
  await page.check('input[name=rsMode][value=merge]');
  await page.click('#rsGo');
  await expect(page.locator('#rsMsg')).toContainText('Added 1 event');
  expect(await titles(page)).toEqual(['Already here', 'New one']);
  expect(await saved(page)).toEqual(['Already here', 'New one']);
  expect(errors).toEqual([]);
});

test('a replace restore swaps in the backup events and settings', async ({ page }, testInfo) => {
  const errors = await open(page);
  await seed(page, [{ id: 'a', date: '2027-01-05', title: 'Old one' }]);
  await tab(page, 'backup');
  await page.setInputFiles('#rsFile', tmp(testInfo, 'b.json', backup([{ id: 'n', date: '2027-02-02', title: 'From backup' }], { ccTitle: 'Ops Room' })));
  await page.click('#rsGo'); await page.click('#rsGo'); // armed, then confirmed
  await expect(page.locator('#rsMsg')).toContainText('Restored 1 event');
  expect(await titles(page)).toEqual(['From backup']);
  expect(await saved(page)).toEqual(['From backup']);
  expect(await page.evaluate(() => window.__planner.S.prefs.ccTitle)).toBe('Ops Room');
  expect(errors).toEqual([]);
});

test('the event form saves and deletes an event', async ({ page }) => {
  const errors = await open(page, '#day-2027-03-03');
  await page.fill('#fTitle', 'Dentist');
  await page.click('#saveBtn');
  expect(await saved(page)).toEqual(['Dentist']);
  await page.click('.ev[data-id]');
  await page.click('#delBtn'); await page.click('#delBtn');
  expect(await titles(page)).toEqual([]);
  expect(await saved(page)).toEqual([]);
  expect(errors).toEqual([]);
});
