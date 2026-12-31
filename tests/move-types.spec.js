// Moving events from one event type to another, in Settings › Event types: some or all of them, to a type that exists
// or a new one, with undo.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  await page.evaluate(() => {
    const P = window.__planner;
    P.S.prefs.types = [...P.S.prefs.types.filter(t => t.id !== 'birthday'), { id: 'birthday', name: 'Birthday', color: '#2f74c0', shade: true, size: 3 }];
    const E = (id, title, date, extra = {}) => { P.S.events[id] = { id, title, date, allDay: true, start: '', end: '', tz: 'UTC', type: 'birthday', color: '#2f74c0', repeat: { freq: 'yearly', interval: 1, endType: 'never' }, ...extra }; };
    E('mom', "Mom's birthday", '1960-03-14');
    E('dad', "Dad's birthday", '1958-07-02', { exceptions: { '2027-07-02': { type: 'birthday', title: "Dad's 69th" } } });
    E('gma', "Grandma's birthday", '1935-11-30');
    E('sam', "Sam (friend) birthday", '1990-05-05');
    E('jo', "Jo (friend) birthday", '1991-09-09');
    P.S.events.mtg = { id: 'mtg', title: 'Planning', date: '2027-02-02', allDay: true, start: '', end: '', tz: 'UTC', type: 'team', color: '#7a4fb0' };
    P.Store.put(P.S.events.mom); // saved, so a reload keeps them
    P.render();
  });
  await page.click('#openSettings');
  return errors;
}
const row = (page, id) => page.locator(`#sTypes .trow[data-id="${id}"]`);
const typesOf = page => page.evaluate(() => Object.fromEntries(Object.values(window.__planner.S.events).map(e => [e.id, e.type])));

test('move some birthdays to a new type, then the rest to another type, and undo', async ({ page }) => {
  const errors = await open(page);
  await expect(row(page, 'birthday').locator('[data-tmove]')).toHaveText('Move 5 events…');
  await expect(row(page, 'deadline').locator('[data-tmove]')).toHaveCount(0); // a type with no events has nothing to move
  await row(page, 'birthday').locator('[data-tmove]').click();
  await expect(page.locator('#tmList label')).toHaveCount(5);
  await expect(page.locator('#tmGo')).toBeDisabled();
  for (const id of ['mom', 'dad', 'gma']) await page.check(`#tmList input[value=${id}]`);
  await page.selectOption('#tmTo', 'new');
  await expect(page.locator('#tmGo')).toBeDisabled(); // a new type needs a name
  await page.fill('#tmNew', 'Family birthdays');
  await expect(page.locator('#tmGo')).toHaveText('Move 3 events to Family birthdays');
  await page.click('#tmGo');
  await expect(page.locator('#sTypeMsg')).toContainText('Moved 3 events to Family birthdays');

  const fam = await page.evaluate(() => window.__planner.S.prefs.types.find(t => t.name === 'Family birthdays'));
  expect(fam.size).toBe(3);                // it starts with the look of the type the events came from
  expect(fam.color).not.toBe('#2f74c0');   // but its own color
  let t = await typesOf(page);
  expect([t.mom, t.dad, t.gma]).toEqual([fam.id, fam.id, fam.id]);
  expect([t.sam, t.jo, t.mtg]).toEqual(['birthday', 'birthday', 'team']);
  // a date of the series that had its own type moves with it
  expect(await page.evaluate(() => window.__planner.S.events.dad.exceptions['2027-07-02'].type)).toBe(fam.id);
  await expect(row(page, 'birthday').locator('[data-tmove]')).toHaveText('Move 2 events…');
  await expect(row(page, fam.id).locator('[data-tmove]')).toHaveText('Move 3 events…');
  // the year view now draws Mom's birthday in the new type's color
  await expect.poll(() => page.locator('[data-date="2027-03-14"]').innerHTML()).toContain(fam.color);

  // find by name, select all shown, move to a type that exists
  await row(page, 'birthday').locator('[data-tmove]').click();
  await page.fill('#tmQ', 'friend');
  await expect(page.locator('#tmList label:visible')).toHaveCount(2);
  await page.click('[data-tm-all]');
  await page.selectOption('#tmTo', 'personal');
  await expect(page.locator('#tmGo')).toHaveText('Move 2 events to Personal');
  await page.locator('#tmQ').press('Enter');
  await expect(page.locator('#sTypeMsg')).toContainText('Moved 2 events to Personal');
  t = await typesOf(page);
  expect([t.sam, t.jo]).toEqual(['personal', 'personal']);

  // undo puts them back
  await page.click('#tmUndo');
  await expect(page.locator('#sTypeMsg')).toHaveText('Moved 2 events back.');
  t = await typesOf(page);
  expect([t.sam, t.jo]).toEqual(['birthday', 'birthday']);

  // kept after a reload
  await page.reload(); await page.waitForFunction(() => window.__planner);
  t = await typesOf(page);
  expect(t.mom).toBe(fam.id);
  expect(errors).toEqual([]);
});

test('undoing a move to a new type removes that type again; Cancel moves nothing', async ({ page }) => {
  const errors = await open(page);
  const before = await page.evaluate(() => window.__planner.S.prefs.types.length);
  await row(page, 'birthday').locator('[data-tmove]').click();
  await page.check('#tmList input[value=jo]');
  await page.click('#tmCancel');
  await expect(page.locator('#tMove')).toHaveCount(0);
  expect((await typesOf(page)).jo).toBe('birthday');

  await row(page, 'birthday').locator('[data-tmove]').click();
  await expect(page.locator('#tmList input:checked')).toHaveCount(0); // a fresh start
  await page.check('#tmList input[value=jo]');
  await page.selectOption('#tmTo', 'new'); await page.fill('#tmNew', 'Friends');
  await page.click('#tmGo');
  expect(await page.evaluate(() => window.__planner.S.prefs.types.length)).toBe(before + 1);
  await page.click('#tmUndo');
  expect(await page.evaluate(() => window.__planner.S.prefs.types.length)).toBe(before);
  expect((await typesOf(page)).jo).toBe('birthday');
  expect(errors).toEqual([]);
});
