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

test('a merge restore can be undone', async ({ page }, testInfo) => {
  const errors = await open(page);
  await seed(page, [{ id: 'a', date: '2027-01-05', title: 'Already here' }]);
  await tab(page, 'backup');
  await page.setInputFiles('#rsFile', tmp(testInfo, 'b.json', backup([{ id: 'n', date: '2027-02-02', title: 'New one' }, { id: 'm', date: '2027-02-03', title: 'New two' }])));
  await page.check('input[name=rsMode][value=merge]');
  await page.click('#rsGo');
  await expect(page.locator('#rsUndo')).toHaveText('Undo restore: remove the 2 events added from b.json');
  await page.click('#rsUndo'); await page.click('#rsUndo');
  await expect(page.locator('#rsMsg')).toHaveText('Removed 2 events added from b.json.');
  expect(await saved(page)).toEqual(['Already here']);
  await expect(page.locator('#rsUndoWrap')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a replace restore can be undone, bringing back events and settings, even after a reload', async ({ page }, testInfo) => {
  const errors = await open(page);
  await seed(page, [{ id: 'a', date: '2027-01-05', title: 'Old one' }, { id: 'b', date: '2027-01-06', title: 'Old two' }]);
  await page.evaluate(() => { window.__planner.S.prefs.ccTitle = 'My View'; });
  await tab(page, 'backup');
  await page.setInputFiles('#rsFile', tmp(testInfo, 'b.json', backup([{ id: 'n', date: '2027-02-02', title: 'From backup' }], { ccTitle: 'Ops Room' })));
  await page.click('#rsGo'); await page.click('#rsGo');
  await expect(page.locator('#rsMsg')).toHaveText('Restored 1 event and all settings from b.json.');
  await page.reload(); await page.waitForFunction(() => window.__planner);
  await tab(page, 'backup');
  await expect(page.locator('#rsUndo')).toHaveText('Undo restore: bring back the calendar and settings from before b.json');
  await page.click('#rsUndo'); await page.click('#rsUndo');
  await expect(page.locator('#rsMsg')).toHaveText('Brought back the calendar and settings from before the restore.');
  expect(await saved(page)).toEqual(['Old one', 'Old two']);
  expect(await page.evaluate(() => window.__planner.S.prefs.ccTitle)).toBe('My View');
  expect(await page.evaluate(() => localStorage.getItem('yearplanner.beforeRestore'))).toBeNull();
  expect(errors).toEqual([]);
});

test('a replace restore says so when the browser has no room to keep a copy for undo', async ({ page }, testInfo) => {
  const errors = await open(page);
  await seed(page, [{ id: 'a', date: '2027-01-05', title: 'Old one' }]);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'yearplanner.beforeRestore') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
  });
  await tab(page, 'backup');
  await page.setInputFiles('#rsFile', tmp(testInfo, 'b.json', backup([{ id: 'n', date: '2027-02-02', title: 'From backup' }])));
  await page.click('#rsGo'); await page.click('#rsGo');
  await expect(page.locator('#rsMsg')).toHaveText('Restored 1 event and all settings from b.json. This can’t be undone: the browser has no room to keep a copy of the calendar from before.');
  expect(await saved(page)).toEqual(['From backup']);
  await expect(page.locator('#rsUndoWrap')).toBeHidden();
  expect(errors).toEqual([]);
});

// A fake account: records what reaches it, and can fail on cue.
async function fakeAccount(page, failWith = {}) {
  await page.evaluate(fail => {
    window.__account = { set: [], remove: [], tries: {} };
    const maybeFail = key => {
      const f = fail[key]; if (!f) return;
      const n = (window.__account.tries[key] = (window.__account.tries[key] || 0) + 1);
      if (n <= (f.times ?? Infinity)) { const err = new Error(f.code || 'failed'); err.code = f.code; throw err; }
    };
    window.__planner.Store.useSync({
      set: async e => { maybeFail(e.title); window.__account.set.push(e.title); },
      remove: async id => { window.__account.remove.push(id); },
    });
  }, failWith);
}
const account = page => page.evaluate(() => ({ set: window.__account.set.slice().sort(), removed: window.__account.remove.length }));

test('imports, undo and the event form reach the account', async ({ page }, testInfo) => {
  const errors = await open(page);
  await fakeAccount(page);
  const progress = [];
  await page.exposeFunction('__progress', t => progress.push(t));
  await page.evaluate(() => new MutationObserver(() => window.__progress(document.querySelector('#olMsg').textContent)).observe(document.querySelector('#olMsg'), { childList: true, characterData: true, subtree: true }));
  await importCSV(page, tmp(testInfo, 'a.csv', CSV));
  expect(await account(page)).toEqual({ set: ['Alpha', 'Bravo'], removed: 0 });
  expect(progress).toContain('Saving to your account… 2 of 2');
  await page.click('#olUndo'); await page.click('#olUndo');
  await expect(page.locator('#olMsg')).toHaveText('Removed 2 imported events.');
  expect(await account(page)).toEqual({ set: ['Alpha', 'Bravo'], removed: 2 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { location.hash = '#day-2027-03-03'; });
  await page.fill('#fTitle', 'Dentist'); await page.click('#saveBtn');
  await expect.poll(() => account(page)).toEqual({ set: ['Alpha', 'Bravo', 'Dentist'], removed: 2 });
  expect(errors).toEqual([]);
});

test('a busy account is retried, a failed save is reported, and a full account is reported for yearly dates too', async ({ page }, testInfo) => {
  const errors = await open(page);
  // busy once: retried, then fine
  await fakeAccount(page, { Alpha: { code: 'unavailable', times: 1 } });
  await importCSV(page, tmp(testInfo, 'a.csv', CSV));
  await expect(page.locator('#olMsg')).toHaveText('Imported 2 events from a.csv.');
  expect(await account(page)).toEqual({ set: ['Alpha', 'Bravo'], removed: 0 });
  // one fails for good: reported in red, and still in this browser
  await page.evaluate(() => { for (const id of Object.keys(window.__planner.S.events)) delete window.__planner.S.events[id]; });
  await fakeAccount(page, { Bravo: { code: 'denied' } });
  await tab(page, 'import');
  await page.setInputFiles('#olFile', tmp(testInfo, 'b.csv', CSV));
  await expect(page.locator('#olGo')).toBeVisible();
  await page.click('#olGo');
  await expect(page.locator('#olMsg')).toHaveText('1 change couldn’t be saved to your account. Everything is saved in this browser; try again to retry.');
  await expect(page.locator('#olMsg')).toHaveClass(/err/);
  expect(await saved(page)).toEqual(['Alpha', 'Bravo']);
  // a full account, from the yearly-dates import (which used to ignore it)
  await fakeAccount(page, { 'Ann Lee’s birthday': { code: 'quota_exceeded' } });
  await tab(page, 'bdays');
  await page.fill('#bdText', 'Ann Lee, 5/5/1990');
  await page.click('#bdGo');
  await expect(page.locator('#bdMsg')).toHaveText('Your account’s calendar storage is full, so some changes weren’t saved to it. Everything is saved in this browser.');
  expect(errors).toEqual([]);
});
