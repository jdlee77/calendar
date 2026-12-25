// Getting around: the year in the top left is the home link back to the year at a glance.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function open(page, hash) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(APP + hash);
  await page.waitForFunction(() => window.__planner);
  return errors;
}

test('the year title takes a day view back to that year at a glance', async ({ page }) => {
  const errors = await open(page, '#day-2028-03-05');
  await expect(page.locator('#dayView')).toBeVisible();
  await expect(page.locator('#yTitle')).toHaveText('2028');
  await page.locator('#yTitle').click();
  await expect(page).toHaveURL(/#year-2028$/);
  await expect(page.locator('#yearView')).toBeVisible();
  await expect(page.locator('#dayView')).toBeHidden();
  // it's a real link, so the browser's Back button returns to the day
  await page.goBack();
  await expect(page.locator('#dayView')).toBeVisible();
  expect(errors).toEqual([]);
});

test('with a planner year that starts in September, the link goes to the planner year that holds the day', async ({ page }) => {
  const errors = await open(page, '#year-2027');
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.yearStart = 8; P.render(); });
  await page.goto(APP + '#day-2028-01-15');
  await expect(page.locator('#yTitle')).toHaveAttribute('href', '#year-2027');
  await page.locator('#yTitle').click();
  await expect(page.locator('#yearView')).toBeVisible();
  expect(errors).toEqual([]);
});
