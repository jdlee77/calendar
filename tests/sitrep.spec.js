// The Command Center's sitrep: the events in a period, by day, on screen, as text and as a PDF.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(2027, 2, 1, 9, 0)); // Monday, March 1, 2027, 9 am
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  await page.evaluate(() => {
    const P = window.__planner, E = (id, o) => { P.S.events[id] = { id, allDay: true, start: '', end: '', tz: 'UTC', type: '', color: '#5a6878', location: '', notes: '', ...o }; };
    P.S.prefs.displayTz = 'UTC';
    E('trip', { title: 'Lisbon trip', date: '2027-02-26', days: 5, type: 'personal', location: 'Lisbon, Portugal' });
    E('sync', { title: 'Team sync', date: '2027-03-01', allDay: false, start: '09:00', end: '09:30', type: 'team', repeat: { freq: 'weekly', interval: 1, days: [1, 3], endType: 'never' } });
    E('qbr', { title: 'Quarterly review', date: '2027-03-03', allDay: false, start: '13:00', end: '15:00', type: 'client', location: 'Acme HQ', notes: 'Bring the numbers.' });
    E('mem', { title: 'Office party', date: '2027-05-31', type: 'team' }); // Memorial Day
    localStorage.setItem('yearplanner.v1', JSON.stringify({ events: P.S.events, prefs: P.S.prefs }));
    P.render();
  });
  await page.click('#openCommand');
  await expect(page.locator('#srPanel')).toBeVisible();
  return errors;
}
const dayHeads = page => page.locator('#srList .srdh b').allTextContents();
const titles = page => page.locator('#srList li b').allTextContents();

test('the next 7 days, by day, with a trip that began earlier', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#srSum')).toContainText('Monday, March 1, 2027 to Sunday, March 7, 2027');
  await expect(page.locator('#srSum')).toContainText('4 events on 2 days');
  expect(await dayHeads(page)).toEqual(['Mon, Mar 1', 'Wed, Mar 3']);
  expect(await titles(page)).toEqual(['Lisbon trip', 'Team sync', 'Team sync', 'Quarterly review']);
  await expect(page.locator('#srList li').first()).toContainText('continues from Fri, Feb 26');
  await expect(page.locator('#srList li', { hasText: 'Quarterly review' })).toContainText('Bring the numbers.');
  // leave out notes, locations and a whole type
  await page.uncheck('#srNotes'); await page.uncheck('#srLoc');
  await expect(page.locator('#srList li', { hasText: 'Quarterly review' })).not.toContainText('Bring the numbers.');
  await expect(page.locator('#srList li', { hasText: 'Quarterly review' })).not.toContainText('Acme HQ');
  await page.uncheck('#srTypes input[data-sr-type="team"]');
  expect(await titles(page)).toEqual(['Lisbon trip', 'Quarterly review']);
  // the choices are remembered
  await page.reload(); await page.waitForFunction(() => window.__planner);
  if (!(await page.isVisible('#srPanel'))) await page.click('#openCommand'); // a reload can come back on the Command Center
  expect(await titles(page)).toEqual(['Lisbon trip', 'Quarterly review']);
  // a row opens its day
  await page.locator('#srList li button', { hasText: 'Quarterly review' }).click();
  await expect(page).toHaveURL(/#day-2027-03-03$/);
  expect(errors).toEqual([]);
});

test('chosen dates show holidays and flag events on them', async ({ page }) => {
  const errors = await open(page);
  await page.selectOption('#srPeriod', 'custom');
  await page.fill('#srFrom', '2027-05-30'); await page.dispatchEvent('#srFrom', 'change');
  await page.fill('#srTo', '2027-06-01'); await page.dispatchEvent('#srTo', 'change');
  await expect(page.locator('#srSum')).toContainText('⚠ 2 on a holiday'); // the office party, and the Monday team sync
  await expect(page.locator('#srList .srday', { hasText: 'Memorial Day' })).toContainText('⚠ Office party');
  await page.uncheck('#srHol');
  await expect(page.locator('#srList .hbadge')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('copy as text and download as PDF', async ({ page, context }) => {
  const errors = await open(page);
  const text = await page.evaluate(() => window.__planner.sitrepText(window.__planner.sitrepData()));
  expect(text).toContain("COMMANDER'S VIEW · SITREP");
  expect(text).toContain('Period: Monday, March 1, 2027 to Sunday, March 7, 2027');
  expect(text).toContain('WED, MAR 3\n  9am–9:30am  Team sync [Team meeting] (repeats)\n  1pm–3pm  Quarterly review [Client meeting] @ Acme HQ\n      Bring the numbers.');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#srCopy');
  await expect(page.locator('#srCopyMsg')).toContainText('Copied');
  await page.click('#srPdf'); // opens the PDF drawer with its preview
  await expect(page.locator('#srpLbl')).toHaveText('Page 1 of 1');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#srGo')]);
  expect(dl.suggestedFilename()).toBe('sitrep-2027-03-01-to-2027-03-07.pdf');
  await expect(page.locator('#srMsg')).toContainText('(1 page)');
  // a whole year stays compact: about 100 events on a few pages, with a page that runs on
  await page.selectOption('#srPeriod', 'year');
  const pages = await page.evaluate(() => window.__planner.sitrepPDF(window.__planner.sitrepData(), 'letter').getNumberOfPages());
  expect(pages).toBeGreaterThan(1);
  expect(pages).toBeLessThanOrEqual(4);
  expect(errors).toEqual([]);
});

test('the PDF has a preview with pages and zoom, like Export PDF', async ({ page }) => {
  const errors = await open(page);
  await page.selectOption('#srPeriod', 'year');
  await page.click('#srPdf');
  await expect(page.locator('#srpLbl')).toHaveText(/^Page 1 of [2-4]$/);
  const n = +(await page.textContent('#srpLbl')).split(' of ')[1];
  expect(n).toBe(await page.evaluate(() => window.__planner.sitrepPDF(window.__planner.sitrepData(), 'letter').getNumberOfPages()));
  await expect(page.locator('#srpZoomLbl')).toHaveText('Fit');
  await page.click('#srpIn'); await page.click('#srpIn');
  await expect(page.locator('#srpZoomLbl')).toHaveText(/%$/);
  // turning the page keeps the zoom; Fit page goes back to the whole page
  await page.click('#srpFwd');
  await expect(page.locator('#srpLbl')).toHaveText(`Page 2 of ${n}`);
  await expect(page.locator('#srpZoomLbl')).toHaveText(/%$/);
  await page.click('#srpFit');
  await expect(page.locator('#srpZoomLbl')).toHaveText('Fit');
  // the paper size changes the preview and the page count can follow
  await page.selectOption('#srPaper', 'legal');
  await expect(page.locator('#srpLbl')).toHaveText(new RegExp(`of ${await page.evaluate(() => window.__planner.sitrepPDF(window.__planner.sitrepData(), 'legal').getNumberOfPages())}$`));
  // something is drawn
  const inked = await page.evaluate(() => { const c = document.querySelector('#srpCanvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) k++; return k; });
  expect(inked).toBeGreaterThan(100);
  expect(errors).toEqual([]);
});
