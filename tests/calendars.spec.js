// Calendars: separate calendars, each with its own events and settings, one open at a time.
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
const ev = (id, title, date = '2027-03-03') => ({ id, title, date, allDay: true, start: '', end: '', location: '', notes: '', type: '', color: '#2f74c0', tz: 'UTC' });
const put = (page, e) => page.evaluate(e => window.__planner.Store.put(e).then(() => window.__planner.render()), e);
const titles = page => page.evaluate(() => Object.values(window.__planner.S.events).map(e => e.title).sort());
async function newCalendar(page, name, from = 'settings') {
  await page.click('#openCalendars');
  await page.fill('#calNewName', name);
  await page.check(`input[name=calFrom][value=${from}]`);
  await page.click('#calNew button[type=submit]');
  await expect(page.locator('#calName')).toHaveText(name);
}
async function openByName(page, name) {
  await page.click('#openCalendars');
  await page.locator('.calrow', { hasText: name }).locator('[data-open]').click();
  await expect(page.locator('#calName')).toHaveText(name);
}

test('a calendar made before there were several becomes "My calendar", unchanged', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yearplanner.v1', JSON.stringify({ events: { a: { id: 'a', title: 'Older event', date: '2027-02-02', allDay: true, start: '', end: '', tz: 'UTC' } }, prefs: {} }));
  });
  const errors = await open(page);
  await expect(page.locator('#calName')).toHaveText('My calendar');
  expect(await titles(page)).toEqual(['Older event']);
  expect(await page.evaluate(() => window.__planner.Cal.active)).toBe('main');
  expect(errors).toEqual([]);
});

test('each calendar keeps its own events, and the open one is remembered', async ({ page }) => {
  const errors = await open(page);
  await put(page, ev('m1', 'Main event'));
  await newCalendar(page, 'Team calendar');
  expect(await titles(page)).toEqual([]);
  await put(page, ev('t1', 'Team offsite'));
  await expect(page.locator('#yearGrid')).toContainText('Team offsite');
  await expect(page.locator('#yearGrid')).not.toContainText('Main event');
  // a reload opens the same calendar with its own events
  await page.reload(); await page.waitForFunction(() => window.__planner);
  await expect(page.locator('#calName')).toHaveText('Team calendar');
  expect(await titles(page)).toEqual(['Team offsite']);
  await openByName(page, 'My calendar');
  expect(await titles(page)).toEqual(['Main event']);
  await expect(page.locator('#yearGrid')).not.toContainText('Team offsite');
  // the list shows both, with their event counts
  await page.click('#openCalendars');
  await expect(page.locator('.calrow')).toHaveCount(2);
  await expect(page.locator('.calrow.cur')).toContainText('My calendar');
  await expect(page.locator('.calrow', { hasText: 'Team calendar' })).toContainText('1 event');
  expect(errors).toEqual([]);
});

test('a new calendar can start from this one’s settings, the defaults, or a full copy', async ({ page }) => {
  const errors = await open(page);
  await put(page, ev('m1', 'Main event'));
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.hol = { ...P.S.prefs.hol, label: 'Company holiday' }; P.S.prefs.ccTitle = 'Ops'; P.render(); localStorage.setItem('yearplanner.v1', JSON.stringify({ events: P.S.events, prefs: P.S.prefs })); });
  const prefs = () => page.evaluate(() => ({ label: window.__planner.S.prefs.hol.label, cc: window.__planner.S.prefs.ccTitle }));

  await newCalendar(page, 'Same settings', 'settings');
  expect(await prefs(page)).toEqual({ label: 'Company holiday', cc: 'Ops' });
  expect(await titles(page)).toEqual([]);

  await openByName(page, 'My calendar');
  await newCalendar(page, 'Fresh', 'blank');
  expect(await prefs(page)).toEqual({ label: 'Oregon state holiday', cc: "Commander's View" });
  expect(await titles(page)).toEqual([]);

  await openByName(page, 'My calendar');
  await newCalendar(page, 'Full copy', 'copy');
  expect(await prefs(page)).toEqual({ label: 'Company holiday', cc: 'Ops' });
  expect(await titles(page)).toEqual(['Main event']);
  // changing the copy leaves the original alone
  await put(page, ev('c2', 'Only in the copy'));
  await openByName(page, 'My calendar');
  expect(await titles(page)).toEqual(['Main event']);
  expect(errors).toEqual([]);
});

test('settings changed in one calendar stay in that calendar', async ({ page }) => {
  const errors = await open(page);
  await newCalendar(page, 'School');
  await page.click('#openSettings');
  await page.fill('#sHolLabel', 'School closed');
  await page.keyboard.press('Escape');
  await expect(page.locator('#legend')).toContainText('School closed');
  await openByName(page, 'My calendar');
  await expect(page.locator('#legend')).toContainText('Oregon state holiday');
  await expect(page.locator('#legend')).not.toContainText('School closed');
  await openByName(page, 'School');
  await expect(page.locator('#legend')).toContainText('School closed');
  expect(errors).toEqual([]);
});

test('the undo for an import belongs to the calendar it was imported into', async ({ page }, testInfo) => {
  const errors = await open(page);
  await newCalendar(page, 'Imports');
  const file = testInfo.outputPath('a.csv');
  fs.writeFileSync(file, '"Subject","Start Date","All day event"\r\n"Alpha","3/3/2027","True"\r\n');
  await page.click('#openOutlook');
  await page.click('#outlook input[name=olTab][value=import] + span');
  await page.setInputFiles('#olFile', file);
  await page.click('#olGo');
  await expect(page.locator('#olMsg')).toContainText('Imported');
  await page.keyboard.press('Escape');
  await openByName(page, 'My calendar');
  await page.click('#openOutlook');
  await page.click('#outlook input[name=olTab][value=import] + span');
  await expect(page.locator('#olUndoWrap')).toBeHidden();
  await page.keyboard.press('Escape');
  await openByName(page, 'Imports');
  await page.click('#openOutlook');
  await page.click('#outlook input[name=olTab][value=import] + span');
  await expect(page.locator('#olUndo')).toContainText('1 event');
  expect(errors).toEqual([]);
});

test('calendars can be renamed and deleted, but not the only one', async ({ page }) => {
  const errors = await open(page);
  await page.click('#openCalendars');
  await expect(page.locator('.calrow [data-del]')).toBeDisabled();
  await page.keyboard.press('Escape');
  await newCalendar(page, 'Temp');
  await put(page, ev('x', 'Temp event'));
  const id = await page.evaluate(() => window.__planner.Cal.active);
  // rename
  await page.click('#openCalendars');
  await page.locator('.calrow', { hasText: 'Temp' }).locator('[data-rename]').click();
  await page.fill('.calrow [data-rename-input]', 'Project X');
  await page.keyboard.press('Enter');
  await expect(page.locator('#calName')).toHaveText('Project X');
  await expect(page).toHaveTitle(/Project X/);
  // delete the open calendar: armed, then confirmed; the other one opens
  const del = page.locator('.calrow', { hasText: 'Project X' }).locator('[data-del]');
  await del.click();
  await expect(page.locator('#calMsg')).toContainText('1 event');
  await del.click();
  await expect(page.locator('#calName')).toHaveText('My calendar');
  await expect(page.locator('.calrow')).toHaveCount(1);
  expect(await page.evaluate(id => localStorage.getItem('yearplanner.v1.' + id), id)).toBeNull();
  expect(errors).toEqual([]);
});

test('inside Claude, each calendar is saved to its own part of the account', async ({ page }) => {
  await page.addInitScript(() => {
    const store = {};
    window.__acct = store;
    const docs = path => Object.entries(store[path] || {}).map(([id, v]) => ({ id, data: () => v }));
    const coll = path => ({
      doc: id => ({
        set: async v => { (store[path] ||= {})[id] = JSON.parse(JSON.stringify(v)); },
        delete: async () => { if (store[path]) delete store[path][id]; },
        get: async () => ({ exists: !!store[path]?.[id], data: () => store[path]?.[id] }),
      }),
      get: async () => ({ docs: docs(path) }),
      onSnapshot(next) { setTimeout(() => next({ docs: docs(path) }), 0); return () => {}; },
    });
    window.claude = { use: async n => n === 'db' ? { collection: coll } : n === 'user' ? { id: async () => 'u1' } : null };
  });
  const errors = await open(page);
  await expect(page.locator('#status')).toContainText('Saved to your account');
  await put(page, ev('m1', 'Main event'));
  await newCalendar(page, 'Team');
  const id = await page.evaluate(() => window.__planner.Cal.active);
  await expect(page.locator('#status')).toContainText('Saved to your account');
  await put(page, ev('t1', 'Team event'));
  const acct = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__acct)));
  let a = await acct();
  // the first calendar keeps the account's original place; its settings are saved there once they change
  expect(Object.keys(a['data/users/u1']).sort()).toEqual(['calendars', 'm1']);
  expect(a['data/users/u1'].calendars.list.map(c => c.name)).toEqual(['My calendar', 'Team']);
  expect(Object.keys(a[`data/users/u1/cal/${id}`]).sort()).toEqual(['prefs', 't1']);
  // deleting the calendar removes its part of the account and leaves the first calendar alone
  await page.evaluate(id => window.__planner.deleteCalendar(id), id);
  await expect(page.locator('#calName')).toHaveText('My calendar');
  await expect.poll(async () => Object.keys((await acct())[`data/users/u1/cal/${id}`] || {}).length).toBe(0);
  a = await acct();
  expect(Object.keys(a['data/users/u1']).filter(k => k !== 'prefs').sort()).toEqual(['calendars', 'm1']);
  expect(a['data/users/u1'].calendars.list.map(c => c.name)).toEqual(['My calendar']);
  expect(await titles(page)).toEqual(['Main event']);
  expect(errors).toEqual([]);
});
