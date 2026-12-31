// Round trips for an event's descriptive fields (see CONTEXT.md): title, notes, location, type,
// text size, position and the yearly-date fields must come back unchanged from every place they travel:
// the event form, Outlook-style .csv, .ics, yearly-date lines and templates, and backups.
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
// Puts events straight into the planner, the way a saved calendar loads.
async function seed(page, events) {
  await page.evaluate(evs => {
    const P = window.__planner;
    for (const e of evs) P.S.events[e.id] = { allDay: true, start: '', end: '', location: '', notes: '', type: '', color: '#2f74c0', tz: 'UTC', ...e };
    P.render();
  }, events);
}
// The descriptive fields of every event, one line each, sorted, so two calendars can be compared.
async function looks(page) {
  return page.evaluate(() => Object.values(window.__planner.S.events)
    .map(e => [e.date, e.title, e.location || '', e.notes || '', e.size ?? '-', e.pos ?? '-', e.yearly ?? '-', e.since ?? '-'].join(' | ')).sort());
}
async function download(page, click) {
  const [dl] = await Promise.all([page.waitForEvent('download'), click()]);
  return fs.readFileSync(await dl.path(), 'utf8');
}
async function tab(page, name) {
  if (!(await page.isVisible('#outlook .drawer'))) await page.click('#openOutlook');
  await page.click(`#outlook input[name=olTab][value=${name}] + span`);
}
async function importOutlookFile(page, file, { everything = false } = {}) {
  await tab(page, 'import');
  await page.setInputFiles('#olFile', file);
  await expect(page.locator('#olGo')).toBeVisible(); // the file is read in the background
  if (everything) await page.check('input[name=olRange][value=all]');
  await expect(page.locator('#olGo')).toBeEnabled();
  await page.click('#olGo');
  await expect(page.locator('#olMsg')).toContainText(/Imported|Added/);
}
function tmp(testInfo, name, text) { const p = testInfo.outputPath(name); fs.writeFileSync(p, text); return p; }

// A weekly series with its own size, one date changed to bottom and size 1, one date set back to normal,
// and a one-off event in the middle.
const SERIES = [
  { id: 'w', date: '2027-03-01', title: 'Weekly review', location: 'Room 4', notes: 'Bring the numbers', size: 3,
    repeat: { freq: 'weekly', interval: 1, endType: 'count', count: 4 },
    exceptions: { '2027-03-08': { pos: 'bottom', size: 1 }, '2027-03-15': { size: 2 } } },
  { id: 's', date: '2027-04-02', title: 'Launch day', allDay: false, start: '09:00', end: '10:00', location: 'Lisbon', notes: 'Big one', size: 1, pos: 'middle' },
];
// What each date of SERIES looks like once a format has written one row or event per date.
const SERIES_BY_DATE = [
  '2027-03-01 | Weekly review | Room 4 | Bring the numbers | 3 | -',
  '2027-03-08 | Weekly review | Room 4 | Bring the numbers | 1 | bottom',
  '2027-03-15 | Weekly review | Room 4 | Bring the numbers | 2 | -',
  '2027-03-22 | Weekly review | Room 4 | Bring the numbers | 3 | -',
  '2027-04-02 | Launch day | Lisbon | Big one | 1 | middle',
];
const dateLooks = rows => rows.map(r => r.split(' | ').slice(0, 6).join(' | '));

test('the event form saves and reloads every descriptive field', async ({ page }) => {
  const errors = await open(page, '#day-2027-03-03');
  await page.fill('#fTitle', 'Dentist');
  await page.check('#fAllDay');
  await page.selectOption('#fSize', '1');
  await page.selectOption('#fPos', 'bottom');
  await page.fill('#fLoc', 'Main St');
  await page.fill('#fNotes', 'Floss first');
  await page.click('#saveBtn');
  expect(await looks(page)).toEqual(['2027-03-03 | Dentist | Main St | Floss first | 1 | bottom | - | -']);
  await page.click('.ev[data-id]');
  await expect(page.locator('#fSize')).toHaveValue('1');
  await expect(page.locator('#fPos')).toHaveValue('bottom');
  await expect(page.locator('#fLoc')).toHaveValue('Main St');
  // "Same as its type" for both is the usual look: nothing is stored
  await page.selectOption('#fSize', '');
  await page.selectOption('#fPos', '');
  await page.click('#saveBtn');
  expect(await looks(page)).toEqual(['2027-03-03 | Dentist | Main St | Floss first | - | - | - | -']);
  // normal chosen on purpose is kept, so it stays normal whatever size its type has
  await page.click('.ev[data-id]');
  await page.selectOption('#fSize', '2');
  await page.click('#saveBtn');
  expect(await looks(page)).toEqual(['2027-03-03 | Dentist | Main St | Floss first | 2 | - | - | -']);
  expect(errors).toEqual([]);
});

test('the event form can change the look of one date of a series', async ({ page }) => {
  const errors = await open(page, '#day-2027-03-08');
  await seed(page, [SERIES[0]]);
  await page.click('.ev[data-id="w"]');
  await expect(page.locator('#fPos')).toHaveValue('bottom');
  await page.selectOption('#fPos', 'middle');
  await page.check('input[name=fScope][value=one]');
  await page.click('#saveBtn');
  const ex = await page.evaluate(() => window.__planner.S.events.w.exceptions['2027-03-08']);
  expect(ex).toMatchObject({ pos: 'middle', size: 1 });
  expect(errors).toEqual([]);
});

test('.ics export and import keep the look of every date', async ({ page, browser }, testInfo) => {
  const errors = await open(page);
  await seed(page, SERIES);
  await tab(page, 'export');
  await page.click('label.preset:has(input[name=olFmt][value=ics])');
  const ics = await download(page, () => page.click('#olExpGo'));
  expect(ics).toContain('X-YEARPLANNER-POSITION:BOTTOM');
  const fresh = await browser.newPage();
  const errors2 = await open(fresh);
  await importOutlookFile(fresh, tmp(testInfo, 'cal.ics', ics), { everything: true });
  expect(dateLooks(await looks(fresh))).toEqual(SERIES_BY_DATE);
  expect([...errors, ...errors2]).toEqual([]);
});

test('.csv export and import keep the look of every date', async ({ page, browser }, testInfo) => {
  const errors = await open(page);
  await seed(page, SERIES);
  await tab(page, 'export');
  await page.click('label.preset:has(input[name=olFmt][value=csv])');
  const csv = await download(page, () => page.click('#olExpGo'));
  expect(csv.split('\r\n')[0]).toMatch(/"Text Size","Position"$/);
  const fresh = await browser.newPage();
  const errors2 = await open(fresh);
  await importOutlookFile(fresh, tmp(testInfo, 'cal.csv', csv));
  expect(dateLooks(await looks(fresh))).toEqual(SERIES_BY_DATE);
  expect([...errors, ...errors2]).toEqual([]);
});

test('the Outlook-style .csv template imports as its examples say', async ({ page }, testInfo) => {
  const errors = await open(page);
  await tab(page, 'import');
  const csv = await download(page, () => page.click('#olTemplate'));
  expect(csv.split('\r\n')[0]).toMatch(/"Text Size","Position"$/);
  await importOutlookFile(page, tmp(testInfo, 'template.csv', csv));
  const first = rows => rows.map(r => r.split(' | ')).map(([d, t, , , s, p]) => [d, t, s, p].join(' | '));
  expect(first(await looks(page))).toEqual([
    '2027-01-12 | Team meeting | - | -',
    '2027-02-15 | Report due | 1 | bottom',
    '2027-03-03 | Conference trip | 2 | middle',
    '2027-04-10 | Overnight flight | 3 | top',
  ]);
  expect(errors).toEqual([]);
});

test('the yearly-dates template imports as its examples say', async ({ page }, testInfo) => {
  const errors = await open(page);
  await tab(page, 'bdays');
  const csv = await download(page, () => page.click('#bdTemplate'));
  expect(csv.split('\r\n')[0]).toBe('\uFEFFName,Date,Type,Text Size,Position');
  await page.setInputFiles('#bdFile', tmp(testInfo, 'yearly.csv', csv));
  await page.click('#bdGo');
  await expect(page.locator('#bdMsg')).toContainText('Added 5 dates');
  expect(await looks(page)).toEqual([
    '1985-06-20 | Mom & Dad’s anniversary |  |  | 2 | middle | anniversary | 1985',
    '1986-04-12 | Sam Lee’s birthday |  |  | 1 | top | birthday | 1986',
    '2000-03-03 | Grandma Rose’s birthday |  |  | - | - | birthday | -',
    '2015-11-02 | Remembering Grandpa Joe |  |  | 3 | bottom | memorial | 2015',
    '2019-08-01 | Moved to Portland |  |  | - | - | other | 2019',
  ]);
  expect(errors).toEqual([]);
});

test('typed yearly-date lines read the type, size and position in any order', async ({ page }) => {
  const errors = await open(page);
  await tab(page, 'bdays');
  await page.fill('#bdText', 'Ann Lee, 5/5/1990, bottom, size 3\nBo Kim\t7/7/2000\tanniversary\tmiddle\nCy, March 3, 1980, top, birthday');
  await page.click('#bdGo');
  await expect(page.locator('#bdMsg')).toContainText('Added 3 dates');
  expect(await looks(page)).toEqual([
    '1980-03-03 | Cy’s birthday |  |  | - | top | birthday | 1980',
    '1990-05-05 | Ann Lee’s birthday |  |  | 3 | bottom | birthday | 1990',
    '2000-07-07 | Bo Kim’s anniversary |  |  | - | middle | anniversary | 2000',
  ]);
  expect(errors).toEqual([]);
});

test('a backup restores every event exactly', async ({ page, browser }, testInfo) => {
  const errors = await open(page);
  await seed(page, [...SERIES, { id: 'y', date: '1986-04-12', title: 'Sam Lee’s birthday', yearly: 'birthday', since: 1986, size: 1, pos: 'bottom', repeat: { freq: 'yearly', interval: 1, endType: 'never' } }]);
  const before = await page.evaluate(() => JSON.parse(JSON.stringify(window.__planner.S.events)));
  await tab(page, 'backup');
  const json = await download(page, () => page.click('#bkGo'));
  const fresh = await browser.newPage();
  const errors2 = await open(fresh);
  await tab(fresh, 'backup');
  await fresh.setInputFiles('#rsFile', tmp(testInfo, 'backup.json', json));
  await fresh.click('#rsGo');
  await expect(fresh.locator('#rsMsg')).toContainText('Restored');
  expect(await fresh.evaluate(() => window.__planner.S.events)).toEqual(before);
  expect([...errors, ...errors2]).toEqual([]);
});

test('every source keeps the same length limits', async ({ page }, testInfo) => {
  const errors = await open(page);
  const long = n => 'x'.repeat(n);
  // a spreadsheet with an over-long title, location and notes
  const csv = `"Subject","Start Date","All day event","Description","Location"\r\n"${long(300)}","3/3/2027","True","${long(5000)}","${long(300)}"\r\n`;
  await importOutlookFile(page, tmp(testInfo, 'long.csv', csv));
  // a yearly date with an over-long name
  await tab(page, 'bdays');
  await page.fill('#bdText', `${long(90)}, 5/5/1990, other`);
  await page.click('#bdGo');
  await expect(page.locator('#bdMsg')).toContainText('Added 1 date');
  const lengths = await page.evaluate(() => Object.values(window.__planner.S.events)
    .map(e => [e.source, e.title.length, (e.location || '').length, (e.notes || '').length].join(' ')).sort());
  expect(lengths).toEqual(['outlook 140 200 4000', 'yearly-dates 90 0 0']);
  expect(errors).toEqual([]);
});

test('a restore cleans the fields it knows and keeps the rest', async ({ page }, testInfo) => {
  const errors = await open(page);
  const backup = { app: 'yearplanner', version: 1, events: {
    a: { id: 'a', date: '2027-03-03', title: 'T'.repeat(200), allDay: true, size: 7, pos: 'sideways', yearly: 'nonsense', since: 3000, colour: 'kept', future: { x: 1 },
      repeat: { freq: 'weekly', interval: 1, endType: 'never' }, exceptions: { '2027-03-10': { size: 2, pos: 'top', yearly: 'birthday', note: 'kept' }, '2027-03-17': { deleted: true } } },
  }, prefs: {} };
  await tab(page, 'backup');
  await page.setInputFiles('#rsFile', tmp(testInfo, 'old.json', JSON.stringify(backup)));
  await page.click('#rsGo');
  await expect(page.locator('#rsMsg')).toContainText('Restored');
  const e = await page.evaluate(() => window.__planner.S.events.a);
  expect(e.title).toHaveLength(140);
  for (const k of ['size', 'pos', 'yearly', 'since']) expect(e).not.toHaveProperty(k);
  expect(e).toMatchObject({ colour: 'kept', future: { x: 1 } });
  // "back to normal" on one date is a real value there, and kept
  expect(e.exceptions).toEqual({ '2027-03-10': { size: 2, pos: 'top', note: 'kept' }, '2027-03-17': { deleted: true } });
  expect(errors).toEqual([]);
});

test('templates explain the look columns', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('.lookhelp').first()).toHaveText('Text Size is 1 (largest) to 3 (smallest); leave it blank to use the size of the event type; Position is Top, Middle or Bottom of the day box; leave it blank to use the position of the event type. Leave them blank for the usual look.');
  expect(await page.locator('.lookhelp').count()).toBe(2);
  expect(errors).toEqual([]);
});
