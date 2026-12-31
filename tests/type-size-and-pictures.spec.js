// Text size for a whole event type at once, and pictures on single days.
const { test, expect } = require('@playwright/test');
const path = require('path');

const APP = 'file://' + path.resolve(__dirname, '..', 'index.html');
// a stand-in for every Twemoji picture, so the tests don't need the internet
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="#e0245e"/></svg>';

async function open(page, hash = '#year-2027') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/twemoji@15.1.0/**', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: SVG }));
  await page.goto(APP + hash);
  await page.waitForFunction(() => window.__planner);
  return errors;
}
async function seedBirthdays(page) {
  await page.evaluate(() => {
    const P = window.__planner;
    P.S.prefs.types = [...P.S.prefs.types.filter(t => t.id !== 'birthday'), { id: 'birthday', name: 'Birthday', color: '#2f74c0', shade: false }];
    const ev = (id, title, date, extra = {}) => { P.S.events[id] = { id, title, date, allDay: true, start: '', end: '', tz: 'UTC', type: 'birthday', color: '#2f74c0', ...extra }; };
    ev('b1', 'Sam birthday', '2027-01-12'); ev('b2', 'Mom birthday', '2027-01-20');
    ev('b3', 'Grandpa birthday', '2027-01-27', { size: 2 }); // normal on purpose
    ev('b4', 'Big party', '2027-01-28', { size: 1 });
    P.render();
  });
}
// waits for the year view to show it, as it redraws just after a change
const chipIs = (page, k, cls) => expect(page.locator(`[data-date="${k}"] .chip`).first()).toHaveAttribute('class', cls);

test('one setting changes the text size of every event of a type, except those with their own size', async ({ page }) => {
  const errors = await open(page);
  await seedBirthdays(page);
  await chipIs(page, '2027-01-12', 'chip');
  await page.click('#openSettings');
  await page.selectOption('#sTypes .trow[data-id=birthday] select[data-f=size]', '3');
  await page.keyboard.press('Escape');
  await chipIs(page, '2027-01-12', 'chip s3');
  await chipIs(page, '2027-01-20', 'chip s3');
  await chipIs(page, '2027-01-27', 'chip');      // its own: normal
  await chipIs(page, '2027-01-28', 'chip s1');   // its own: largest
  // the type keeps its size, stored only when it isn't normal
  expect(await page.evaluate(() => window.__planner.S.prefs.types.find(t => t.id === 'birthday').size)).toBe(3);
  // the event form offers the type's size, and choosing it stores nothing of the event's own
  await page.click('[data-date="2027-01-27"]');
  await page.click('.ev[data-id="b3"]');
  await expect(page.locator('#fSize option').first()).toHaveText('Same as its type (Smallest)');
  await expect(page.locator('#fSize')).toHaveValue('2');
  await page.selectOption('#fSize', '');
  await page.click('#saveBtn');
  expect(await page.evaluate(() => 'size' in window.__planner.S.events.b3)).toBe(false);
  await page.click('#backYear');
  await chipIs(page, '2027-01-27', 'chip s3');
  // back to normal for the whole type
  await page.click('#openSettings');
  await page.selectOption('#sTypes .trow[data-id=birthday] select[data-f=size]', '2');
  await page.keyboard.press('Escape');
  await chipIs(page, '2027-01-12', 'chip');
  expect(await page.evaluate(() => window.__planner.S.prefs.types.find(t => t.id === 'birthday').size)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('a picture goes on one day, with its transparency, and can repeat every year', async ({ page }) => {
  const errors = await open(page, '#day-2027-01-12');
  await page.click('#openDayPic');
  await page.fill('#dpSearch', 'cake');
  await expect(page.locator('#dpGrid [data-pic]')).not.toHaveCount(0);
  await page.check('#dpYearly'); // ticked before the picture is chosen: kept for it
  await page.click('#dpGrid [data-pic="1f382"]');
  await expect(page.locator('#dpRemove')).toBeVisible();
  await page.locator('#dpT').fill('30');
  await page.dispatchEvent('#dpT', 'input');
  await expect(page.locator('#dpTVal')).toHaveText('30%');
  expect(await page.evaluate(() => window.__planner.S.prefs.dayPics)).toEqual({ '*-01-12': { e: '1f382', t: 30 } });
  await page.keyboard.press('Escape');
  await expect(page.locator('#openDayPic')).toContainText('Change picture');
  // the year view shows it at 70% opacity, every year
  await page.click('#backYear');
  const img = page.locator('[data-date="2027-01-12"] img.dpic');
  await expect(img).toHaveAttribute('src', /1f382\.svg$/);
  expect(await img.evaluate(i => getComputedStyle(i).opacity)).toBe('0.7');
  await expect(page.locator('#picCreditView')).toContainText('Twemoji');
  expect(await page.evaluate(() => window.__planner.dayPic('2030-01-12'))).toEqual({ e: '1f382', t: 30, yearly: true });
  // only this year now, then removed
  await page.click('[data-date="2027-01-12"]');
  await page.click('#openDayPic');
  await page.uncheck('#dpYearly');
  expect(await page.evaluate(() => window.__planner.S.prefs.dayPics)).toEqual({ '2027-01-12': { e: '1f382', t: 30 } });
  await page.click('#dpRemove');
  expect(await page.evaluate(() => window.__planner.S.prefs.dayPics)).toEqual({});
  expect(errors).toEqual([]);
});

test('any emoji can be pasted, and Settings can hide every day picture', async ({ page }) => {
  const errors = await open(page, '#day-2027-02-14');
  expect(await page.evaluate(() => ['❤️', '🎈', '🇺🇸', '👨‍👩‍👧', 'abc'].map(window.__planner.emojiCode))).toEqual(['2764', '1f388', '1f1fa-1f1f8', '1f468-200d-1f469-200d-1f467', '']);
  await page.click('#openDayPic');
  await page.fill('#dpEmoji', '❤️');
  await page.click('#dpEmojiGo');
  await expect(page.locator('#dpMsg')).toHaveText('Picture added.');
  await page.keyboard.press('Escape');
  await page.click('#backYear');
  await expect(page.locator('[data-date="2027-02-14"] img.dpic')).toHaveCount(1);
  await page.click('#openSettings');
  await page.uncheck('#sPics');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-date="2027-02-14"] img.dpic')).toHaveCount(0);
  await expect(page.locator('#picCreditView')).toBeHidden();
  expect(errors).toEqual([]);
});

test('the PDF prints day pictures, with a credit line', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.dayPics = { '2027-03-03': { e: '1f388', t: 50 } }; P.render(); });
  // the preview draws it once loaded
  await page.evaluate(() => {
    window.__drawn = [];
    const orig = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (im, ...a) { if (/^data:image\/png/.test(im.src || '')) window.__drawn.push(this.globalAlpha); return orig.call(this, im, ...a); };
    const ft = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { if (/Twemoji/.test(t)) window.__credit = t; return ft.call(this, t, ...a); };
  });
  await page.click('#openExport');
  await page.waitForFunction(() => window.__drawn.length > 0 && window.__credit);
  expect(await page.evaluate(() => window.__drawn[0])).toBeCloseTo(0.5 * 0.4, 2); // 50% on screen, printed soft (40% of that) by default
  // the download carries the picture as an image
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#xGo')]);
  const pdf = require('fs').readFileSync(await dl.path()).toString('latin1');
  expect((pdf.match(/\/Subtype \/Image/g) || []).length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('one setting moves every event of a type in its day box, except those with their own position', async ({ page }) => {
  const errors = await open(page);
  await seedBirthdays(page);
  await page.evaluate(() => { const P = window.__planner; P.S.events.b2.pos = 'top'; P.render(); }); // Mom: top on purpose
  const inGroup = (k, group) => page.locator(`[data-date="${k}"] ${group === 'top' ? '> .chip' : group === 'middle' ? '.cpm .chip' : '.cpb .chip'}`);
  await expect(inGroup('2027-01-12', 'top')).toHaveCount(1);
  await page.click('#openSettings');
  await page.selectOption('#sTypes .trow[data-id=birthday] select[data-f=pos]', 'bottom');
  await page.keyboard.press('Escape');
  await expect(inGroup('2027-01-12', 'bottom')).toHaveText(['Sam birthday']);
  await expect(inGroup('2027-01-20', 'top')).toHaveText(['Mom birthday']);   // its own: top
  expect(await page.evaluate(() => window.__planner.S.prefs.types.find(t => t.id === 'birthday').pos)).toBe('bottom');
  // the form offers the type's position; choosing it stores nothing of the event's own
  await page.click('[data-date="2027-01-20"]');
  await page.click('.ev[data-id="b2"]');
  await expect(page.locator('#fPos option').first()).toHaveText('Same as its type (Bottom)');
  await expect(page.locator('#fPos')).toHaveValue('top');
  await page.selectOption('#fPos', '');
  await page.click('#saveBtn');
  expect(await page.evaluate(() => 'pos' in window.__planner.S.events.b2)).toBe(false);
  await page.click('#backYear');
  await expect(inGroup('2027-01-20', 'bottom')).toHaveText(['Mom birthday']);
  // the middle, then back to the top (stored as no value)
  await page.click('#openSettings');
  await page.selectOption('#sTypes .trow[data-id=birthday] select[data-f=pos]', 'middle');
  await expect(inGroup('2027-01-12', 'middle')).toHaveText(['Sam birthday']);
  await page.selectOption('#sTypes .trow[data-id=birthday] select[data-f=pos]', 'top');
  await page.keyboard.press('Escape');
  await expect(inGroup('2027-01-12', 'top')).toHaveText(['Sam birthday']);
  expect(await page.evaluate(() => window.__planner.S.prefs.types.find(t => t.id === 'birthday').pos)).toBeUndefined();
  expect(errors).toEqual([]);
});

test('a type can have a default picture; an event or a day can have its own, or none', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const P = window.__planner;
    P.S.prefs.types = [...P.S.prefs.types.filter(t => t.id !== 'birthday'), { id: 'birthday', name: 'Birthday', color: '#2f74c0', shade: false }];
    // yearly series, as the birthday import makes them
    const ev = (id, title, date) => { P.S.events[id] = { id, title, date, allDay: true, start: '', end: '', tz: 'UTC', type: 'birthday', color: '#2f74c0', repeat: { freq: 'yearly', interval: 1, endType: 'never' } }; };
    ev('b1', 'Sam birthday', '2020-01-12'); ev('b2', 'Mom birthday', '2020-01-20'); ev('b3', 'Kai birthday', '2020-01-27'); ev('b4', 'Ana birthday', '2020-02-03');
    P.render();
  });
  const pic = k => page.locator(`[data-date="${k}"] img.dpic`);
  // the type's default, from Settings
  await page.click('#openSettings');
  await page.click('#sTypes .trow[data-id=birthday] [data-pic-type]');
  await expect(page.locator('#dpH')).toHaveText('Default picture for Birthday');
  await page.click('#dpGrid [data-pic="1f382"]');
  await page.click('#dpDone');
  await page.keyboard.press('Escape');
  for (const k of ['2027-01-12', '2027-01-20', '2027-01-27', '2027-02-03']) await expect(pic(k)).toHaveAttribute('src', /1f382\.svg$/);
  // Mom gets her own picture, Kai none, both from the event form (a picture belongs to every date of the event)
  await page.click('[data-date="2027-01-20"]');
  await page.click('.ev[data-id="b2"]');
  await expect(page.locator('#fPicTxt')).toHaveText('Same as its type (birthday cake)');
  await page.click('#fPicBtn');
  await page.click('#dpGrid [data-pic="1f388"]');
  await page.click('#dpDone');
  await expect(page.locator('#fPicTxt')).toHaveText('Its own: balloon party');
  await page.click('#saveBtn');
  await expect(page.locator('#formMsg')).toContainText('The picture applies to every date');
  await page.click('#nextD'); for (let i = 0; i < 6; i++) await page.click('#nextD'); // to Jan 27
  await page.click('.ev[data-id="b3"]');
  await page.click('#fPicBtn');
  await page.click('#dpNone');
  await page.click('#dpDone');
  await expect(page.locator('#fPicTxt')).toHaveText('No picture');
  await page.click('#saveBtn');
  await page.click('#backYear');
  await expect(pic('2027-01-12')).toHaveAttribute('src', /1f382\.svg$/);
  await expect(pic('2027-01-20')).toHaveAttribute('src', /1f388\.svg$/);
  await expect(pic('2027-01-27')).toHaveCount(0);
  expect(await page.evaluate(() => { const P = window.__planner; return [P.S.events.b2.pic, P.S.events.b3.pic]; })).toEqual([{ e: '1f388', t: 60 }, { e: 'none' }]);
  // a day's own picture wins over the type's, and a day can show none; removing it goes back to the default
  await page.click('[data-date="2027-02-03"]');
  await page.click('#openDayPic');
  await expect(page.locator('#dpIntro')).toContainText('“Ana birthday” (the default for its type)');
  await page.click('#dpGrid [data-pic="2b50"]');
  await page.keyboard.press('Escape');
  await page.click('#backYear');
  await expect(pic('2027-02-03')).toHaveAttribute('src', /2b50\.svg$/);
  await page.click('[data-date="2027-02-03"]');
  await page.click('#openDayPic');
  await page.click('#dpNone');
  await page.keyboard.press('Escape');
  await page.click('#backYear');
  await expect(pic('2027-02-03')).toHaveCount(0);
  await page.click('[data-date="2027-02-03"]');
  await page.click('#openDayPic');
  await page.click('#dpRemove'); // "Show pictures again"
  await page.keyboard.press('Escape');
  await page.click('#backYear');
  await expect(pic('2027-02-03')).toHaveAttribute('src', /1f382\.svg$/);
  // the default carries on into later years, with the yearly series
  expect(await page.evaluate(() => window.__planner.boxPic('2031-01-12', [window.__planner.S.events.b1])?.e)).toBe('1f382');
  expect(errors).toEqual([]);
});

test('text color: one for a whole type, and an event can have its own', async ({ page }) => {
  const errors = await open(page);
  await seedBirthdays(page);
  const chip = k => page.locator(`[data-date="${k}"] .chip`).first();
  await page.click('#openSettings');
  await page.locator('#sTypes .trow[data-id=birthday] input[data-f=ink]').fill('#b8326b');
  await page.keyboard.press('Escape');
  await expect(chip('2027-01-12')).toHaveAttribute('style', /color:\s*#b8326b/);
  expect(await page.evaluate(() => window.__planner.S.prefs.types.find(t => t.id === 'birthday').ink)).toBe('#b8326b');
  // one event gets its own color in the form; "Same as its type" takes it back
  await page.click('[data-date="2027-01-20"]');
  await page.click('.ev[data-id="b2"]');
  await expect(page.locator('#fInkType')).toBeChecked();
  await expect(page.locator('#fInk')).toHaveValue('#b8326b');
  await page.locator('#fInk').fill('#2f74c0');
  await expect(page.locator('#fInkType')).not.toBeChecked();
  await page.click('#saveBtn');
  expect(await page.evaluate(() => window.__planner.S.events.b2.ink)).toBe('#2f74c0');
  await page.click('#backYear');
  await expect(chip('2027-01-20')).toHaveAttribute('style', /color:\s*#2f74c0/);
  await expect(chip('2027-01-12')).toHaveAttribute('style', /color:\s*#b8326b/);
  await page.click('[data-date="2027-01-20"]');
  await page.click('.ev[data-id="b2"]');
  await page.check('#fInkType');
  await page.click('#saveBtn');
  expect(await page.evaluate(() => 'ink' in window.__planner.S.events.b2)).toBe(false);
  // the type back to the usual color
  await page.click('#backYear');
  await page.click('#openSettings');
  await page.click('#sTypes .trow[data-id=birthday] [data-ink-reset]');
  await page.keyboard.press('Escape');
  await expect(chip('2027-01-12')).not.toHaveAttribute('style', /color/);
  expect(errors).toEqual([]);
});

test('day pictures blend into what is behind them, on screen and in the PDF', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.bg = { kind: 'color', color: '#3c7a5a', fade: 40, credit: null }; P.S.prefs.dayPics = { '2027-01-05': { e: '1f382', t: 40 } }; P.render(); });
  const img = page.locator('[data-date="2027-01-05"] img.dpic');
  expect(await img.evaluate(i => getComputedStyle(i).mixBlendMode)).toBe('multiply');
  expect(await img.evaluate(i => getComputedStyle(i.closest('.cell')).isolation)).toBe('auto'); // nothing walls it off from the background
  await page.click('#openExport');
  await expect(page.locator('#xpLbl')).toHaveText(/Page 1 of/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#xGo')]);
  const pdf = require('fs').readFileSync(await dl.path()).toString('latin1');
  expect(pdf).toContain('/BM /Multiply');
  expect(pdf).toContain('/BM /Normal');    // and back to normal after the picture
  expect(pdf).not.toMatch(/\/CA 0\.0[12]/);
  // the file's cross-reference table still points at every object
  const xi = pdf.lastIndexOf('\nxref\n'), rows = pdf.slice(xi).split('\n'), n = +rows[2].split(' ')[1];
  for (let i = 1; i < n; i++) { const [off, , t] = rows[3 + i].split(' '); if (t === 'n') expect(pdf.slice(+off, +off + 12)).toMatch(new RegExp(`^${i} 0 obj`)); }
  const sx = +pdf.match(/startxref\n(\d+)/)[1];
  expect(pdf.slice(sx, sx + 4)).toBe('xref');
  expect(errors).toEqual([]);
});

test('in print, pictures are softer than on screen and text over them gets a halo; the strength can be chosen', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { const P = window.__planner; P.S.prefs.dayPics = { '2027-01-05': { e: '1f382', t: 40 } }; P.render(); });
  await seedBirthdays(page);
  await page.click('#openExport');
  await expect(page.locator('#xpLbl')).toHaveText(/Page 1 of/);
  await expect(page.locator('#xPicPrint')).toHaveValue('soft'); // the default
  const alphas = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#xGo')]);
    const pdf = require('fs').readFileSync(await dl.path()).toString('latin1');
    return [...pdf.matchAll(/\/ca ([\d.]+)\n\/CA 1\n\/BM \/Multiply/g)].map(m => +m[1]);
  };
  // screen strength 0.6 (40% see-through); soft prints it at 40% of that, "as on screen" at full
  expect(Math.max(...await alphas())).toBeCloseTo(.24, 2);
  await page.selectOption('#xPicPrint', 'full');
  expect(Math.max(...await alphas())).toBeCloseTo(.6, 2);
  await page.selectOption('#xPicPrint', 'off');
  expect(await alphas()).toEqual([]);
  // the halo: text over a picture is first drawn as a stroke in the box's color, only where there's a picture
  const strokes = await page.evaluate(() => {
    const P = window.__planner, orig = P.CanvasDoc.prototype.text, out = {};
    P.S.events.b1.pic = { e: '1f382', t: 40 }; // a titled day with a picture
    for (const v of ['soft', 'off']) {
      let n = 0; P.CanvasDoc.prototype.text = function (t, x, y, opt = {}) { if (opt.renderingMode === 'stroke') n++; return orig.call(this, t, x, y, opt); };
      P.buildPDF({ ...P.readExport(), year: true, months: false, days: 'none', picPrint: v }, { canvas: document.createElement('canvas'), scale: .5, page: 0, dx: 0, dy: 0 });
      out[v] = n;
    }
    P.CanvasDoc.prototype.text = orig; return out;
  });
  expect(strokes.soft).toBeGreaterThan(0);
  expect(strokes.off).toBe(0);
  // remembered with the other export choices
  await page.selectOption('#xPicPrint', 'medium');
  await page.reload(); await page.waitForFunction(() => window.__planner);
  await expect(page.locator('#xPicPrint')).toHaveValue('medium');
  expect(errors).toEqual([]);
});
