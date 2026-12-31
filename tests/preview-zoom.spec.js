// Zooming the live PDF preview in the Export PDF drawer: in, out, to the printed size and back to the whole page.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function openExport(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(APP + '#year-2027');
  await page.waitForFunction(() => window.__planner);
  await page.evaluate(() => window.__planner.Store.put({ id: 'a', title: 'Quarterly business review', date: '2027-03-15', allDay: true, start: '', end: '', tz: 'UTC' }));
  await page.click('#openExport');
  await expect(page.locator('#xpLbl')).toHaveText(/Page 1 of/);
  return errors;
}
const view = page => page.evaluate(() => {
  const st = document.querySelector('#xpStage'), cv = document.querySelector('#xpCanvas'), sz = document.querySelector('#xpSizer');
  return { label: document.querySelector('#xpZoomLbl').textContent, zoomed: st.classList.contains('zoomed'),
    stageW: st.clientWidth, stageH: st.clientHeight, scrollW: st.scrollWidth, scrollH: st.scrollHeight, left: st.scrollLeft, top: st.scrollTop,
    cssW: parseFloat(cv.style.width), cssH: parseFloat(cv.style.height), pageW: parseFloat(sz.style.width), pageH: parseFloat(sz.style.height) };
});
// share of the canvas that isn't plain white: something was drawn there
const inked = page => page.evaluate(() => {
  const cv = document.querySelector('#xpCanvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) n++;
  return n / (d.length / 4);
});

test('zoom in, to the printed size, and back to the whole page', async ({ page }) => {
  const errors = await openExport(page);
  let v = await view(page);
  expect(v.label).toBe('Fit');
  expect(v.zoomed).toBe(false);
  await expect(page.locator('#xpOut')).toBeDisabled();
  await expect(page.locator('#xpFit')).toBeDisabled();
  const fitW = v.pageW;

  await page.click('#xpIn'); await page.click('#xpIn');
  v = await view(page);
  expect(v.zoomed).toBe(true);
  expect(v.label).toMatch(/^\d+%$/);
  expect(v.pageW).toBeCloseTo(fitW * 2.25, -1);
  // the page is bigger than the stage and scrolls, but the canvas only covers what's in view
  expect(v.scrollW).toBeGreaterThan(v.stageW);
  expect(v.cssW).toBeLessThanOrEqual(v.stageW);
  expect(v.cssH).toBeLessThanOrEqual(v.stageH);
  expect(await inked(page)).toBeGreaterThan(0.02);
  await expect(page.locator('#xpNote')).toContainText('Drag or scroll');

  // Actual size: one point on paper is 96/72 CSS pixels
  await page.click('#xpActual');
  v = await view(page);
  expect(v.label).toBe('100%');
  expect(v.pageW).toBeCloseTo(17 * 96, -1); // Tabloid landscape is 17 in wide
  await expect(page.locator('#xpActual')).toBeDisabled();

  await page.click('#xpFit');
  v = await view(page);
  expect(v.label).toBe('Fit');
  expect(v.zoomed).toBe(false);
  expect(v.pageW).toBeCloseTo(fitW, 0);
  expect(v.scrollW).toBeLessThanOrEqual(v.stageW);
  await expect(page.locator('#xpNote')).toContainText('zoom in to check');
  expect(errors).toEqual([]);
});

test('scrolling a zoomed page draws the part that comes into view', async ({ page }) => {
  const errors = await openExport(page);
  for (let i = 0; i < 4; i++) await page.click('#xpIn');
  await page.evaluate(() => { const st = document.querySelector('#xpStage'); st.scrollLeft = st.scrollWidth; st.scrollTop = st.scrollHeight; });
  // the canvas comes to sit over the scrolled-to corner of the page (read in one go, after the repaint)
  await expect.poll(() => page.evaluate(() => {
    const cv = document.querySelector('#xpCanvas'), sz = document.querySelector('#xpSizer');
    const gapX = parseFloat(sz.style.width) - (parseFloat(cv.style.left) + parseFloat(cv.style.width));
    const gapY = parseFloat(sz.style.height) - (parseFloat(cv.style.top) + parseFloat(cv.style.height));
    return Math.abs(gapX) < 1 && Math.abs(gapY) < 1 && parseFloat(cv.style.left) > 0;
  }), { timeout: 10000 }).toBe(true);
  expect(await inked(page)).toBeGreaterThan(0.01);
  expect(errors).toEqual([]);
});

test('ctrl + wheel zooms around the pointer, and drag moves the page', async ({ page }) => {
  const errors = await openExport(page);
  const box = await page.locator('#xpStage').boundingBox();
  const pt = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 };
  // where the pointer is on the page, as a share of the page's width and height
  const under = () => page.evaluate(({ x, y }) => {
    const st = document.querySelector('#xpStage'), sz = document.querySelector('#xpSizer'), r = st.getBoundingClientRect();
    return { x: (st.scrollLeft + x - r.left - sz.offsetLeft) / parseFloat(sz.style.width), y: (st.scrollTop + y - r.top - sz.offsetTop) / parseFloat(sz.style.height) };
  }, pt);
  const before = await under();
  await page.mouse.move(pt.x, pt.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Control');
  await expect(page.locator('#xpZoomLbl')).toHaveText(/%$/);
  const after = await under();
  expect(after.x).toBeCloseTo(before.x, 2);
  expect(after.y).toBeCloseTo(before.y, 2);
  // drag to the right and down: the page moves with the pointer
  const v0 = await view(page);
  await page.mouse.down(); await page.mouse.move(pt.x - 120, pt.y - 80, { steps: 4 }); await page.mouse.up();
  const v1 = await view(page);
  expect(v1.left - v0.left).toBeCloseTo(120, -1);
  expect(v1.top - v0.top).toBeCloseTo(80, -1);
  expect(errors).toEqual([]);
});

test('the zoom keys work, and the drawer opens on the whole page again', async ({ page }) => {
  const errors = await openExport(page);
  await page.focus('#xpStage');
  await page.keyboard.press('+'); await page.keyboard.press('+');
  await expect(page.locator('#xpZoomLbl')).toHaveText(/%$/);
  await page.keyboard.press('-');
  await expect(page.locator('#xpZoomLbl')).toHaveText(/%$/);
  await page.keyboard.press('0');
  await expect(page.locator('#xpZoomLbl')).toHaveText('Fit');
  await page.click('#xpIn');
  await page.keyboard.press('Escape');
  await page.click('#openExport');
  await expect(page.locator('#xpZoomLbl')).toHaveText('Fit');
  // zoom stops at 400% of the printed size
  for (let i = 0; i < 30 && !(await page.isDisabled('#xpIn')); i++) await page.click('#xpIn');
  await expect(page.locator('#xpZoomLbl')).toHaveText('400%');
  expect(errors).toEqual([]);
});
