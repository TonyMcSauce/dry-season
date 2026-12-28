/* Browser check of late logging: rounds, the dial, the horizon and History.
 *
 * Run from the repo root:  node tests/late_check.js   (ONLY=Appearance node tests/late_check.js for one)
 * Needs Playwright for Node with Chromium (preinstalled in the dev container).
 * The clock is fixed at 22:00 on 23 November 2026 so the numbers are stable.
 */
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const assert = require('node:assert/strict');
const M = require('../model.js');

const ROOT = path.join(__dirname, '..');
const local = (h, m = 0, d = 23) => new Date(2026, 10, d, h, m).getTime();
const stashRows = (page) => page.$$eval('#stashRows li', (rows) => rows.map((r) => r.querySelector('.sr-name').textContent + ':' + (/(\d+)/.exec(r.querySelector('.sr-left').textContent) || [0, '1'])[1]));
const stashEditRows = (page) => page.$$eval('#stashEdit li', (rows) => rows.map((r) => r.querySelector('.se-name').textContent + ':' + r.querySelector('.se-n').textContent));
const hein = (qty) => ({ name: 'Heineken', abv: 5, ml: 330, qty, share: 1 });
const PROFILE = { kg: 75, sex: 'm', beta: 0.015, limit: 0.05, island: true };

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function open(browser, url, saved, scheme) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme || 'dark' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(2026, 10, 23, 22, 0));
  await page.goto(url);
  await page.evaluate((s) => {
    localStorage.clear();
    if (s) localStorage.setItem('dryseason.v1', JSON.stringify(s));
    localStorage.setItem('dryseason.app', JSON.stringify({ seenVersion: self.DRY_VERSION }));
  }, saved);
  await page.goto(url);
  await page.waitForTimeout(400);
  return { page, errors };
}

const text = (page, sel) => page.locator(sel).first().textContent();
/**
 * After a tap that closes the Log earlier drinks sheet: wait until it has actually closed (the hand-off glides
 * for 420 ms, then repaints), instead of sleeping a fixed time that a slower machine can overrun.
 */
async function lateClosed(page) {
  await page.waitForFunction(() => !document.getElementById('late').open, null, { timeout: 15000 });
  await page.waitForTimeout(150);
}
/** Answer the app's own question: it ignores the second tap of a double tap, so wait as a person would. */
async function answer(page, sel) { await page.waitForTimeout(500); await page.click(sel); await page.waitForTimeout(450); }
const EMPTY = { profile: PROFILE, session: { v: 5, rounds: [], fed: false, driveAt: null, water: null }, history: [], favs: [{ id: 'hein', ml: 330 }, { id: 'hsil', ml: 330 }] };

/** Open the dial sheet and set a round: a From chip plus 15 minute nudges, an Until chip, and Heinekens. */
async function logRound(page, o) {
  await page.getByRole('button', { name: 'Log earlier drinks' }).click();
  await page.waitForTimeout(300);
  await page.locator('#fromChips .chip', { hasText: o.from }).click();
  for (let i = 0; i < (o.fromUp || 0); i++) await page.click('#fromUp');
  for (let i = 0; i < (o.fromDown || 0); i++) await page.click('#fromDown');
  await page.locator('#untilChips .chip', { hasText: o.until }).click();
  const have = Number((await text(page, '#lateFavs .fav-card:first-child .fc-count')).trim());
  for (let i = have; i < o.heineken; i++) await page.getByRole('button', { name: 'Add one Heineken 330 ml' }).click();
  await page.waitForTimeout(200);
}

const checks = [
  ['earlier drinks start with no drinks chosen, the button waits, and a typed time is understood', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.getByRole('button', { name: 'Log earlier drinks' }).click();
    await page.waitForTimeout(300);
    assert.deepEqual(await page.$$eval('#lateFavs .fc-count', (n) => n.map((x) => x.textContent.trim())), ['0', '0']);
    assert.equal(await page.locator('#lateAdd').isDisabled(), true);
    assert.match(await text(page, '#lateAdd'), /Choose your drinks/);
    assert.equal((await text(page, '#dlTime')).trim(), '--:--');
    await page.getByRole('button', { name: 'Add one Heineken 330 ml' }).click();
    assert.equal(await page.locator('#lateAdd').isDisabled(), false);
    assert.match(await text(page, '#lateHint'), /1 drink, 20:00 to now/);
    await page.getByRole('button', { name: 'Remove one Heineken 330 ml' }).click();
    assert.equal(await page.locator('#lateAdd').isDisabled(), true);
    await page.fill('#fromTime', '19:30');
    await page.dispatchEvent('#fromTime', 'change');
    assert.equal((await text(page, '#fromVal')).trim(), '19:30');
    await page.fill('#untilTime', '21:15');
    await page.dispatchEvent('#untilTime', 'change');
    assert.equal((await text(page, '#untilVal')).trim(), '21:15');
    await page.fill('#fromTime', '23:00');            // 23:00 is still ahead of 22:00, so it means last night
    await page.dispatchEvent('#fromTime', 'change');
    assert.match(await text(page, '#fromVal'), /23:00/);
    assert.deepEqual(errors, []);
    await page.close();
  }],

  ['an old live session upgrades to one live round, and can be finished', async (browser, url) => {
    const { page, errors } = await open(browser, url, {
      profile: PROFILE,
      session: { start: local(20), end: local(22), still: true, fed: false, driveAt: null, water: null, drinks: [hein(2)] },
      history: [], favs: ['hsil', 'corona']
    });
    assert.equal(await page.locator('#rounds li').count(), 1);
    assert.match(await text(page, '#rounds li'), /20:00/);
    assert.match(await text(page, '#rounds li'), /still going/);
    await page.getByRole('button', { name: 'Finished drinking' }).click();
    assert.match(await text(page, '#rounds li'), /20:00 to 22:00/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['log a round you already had on the dial, then see it on the night', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await logRound(page, { from: 'Lunch', fromUp: 4, until: '4 h ago', heineken: 6 });
    assert.equal((await text(page, '#dlTime')).trim(), '01:16');
    assert.equal((await text(page, '#lateAdd')).trim(), 'Add round to tonight');
    await page.click('#lateAdd');
    await lateClosed(page);
    assert.equal((await text(page, '#clearTime')).trim(), '01:16');
    assert.equal(await page.locator('#rounds li').count(), 1);
    assert.match(await text(page, '#rounds li'), /14:00 to 18:00/);
    await page.getByRole('button', { name: 'Log earlier drinks' }).click();
    await page.locator('#fromChips .chip', { hasText: 'Last night' }).click();
    assert.equal((await text(page, '#lateAdd')).trim(), 'Choose your drinks');
    await page.getByRole('button', { name: 'Add one Heineken 330 ml' }).click();
    assert.equal((await text(page, '#lateAdd')).trim(), 'Save to History');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['a second round continues the night, and overlapping times ask first', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await logRound(page, { from: 'Lunch', fromUp: 4, until: '4 h ago', heineken: 6 });
    await page.click('#lateAdd');
    await lateClosed(page);
    await logRound(page, { from: '2 h ago', until: 'Just now', heineken: 3 });
    assert.equal((await text(page, '#lateAdd')).trim(), 'Add round · continues tonight');
    await page.click('#lateAdd');
    await lateClosed(page);
    assert.match(await text(page, '#nightNote'), /At 20:00 you still had 0\.070%/);
    assert.equal((await text(page, '#clearTime')).trim(), '06:22');
    await logRound(page, { from: '4 h ago', fromDown: 4, until: '4 h ago', heineken: 2 });
    await page.click('#lateAdd');
    await page.getByText('Same drinks, or extra ones?').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByRole('button', { name: /Extra drinks/ }).click();
    await lateClosed(page);
    assert.equal(await page.locator('#rounds li').count(), 3);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['edit a round, remove every round, and open a past night', async (browser, url) => {
    const past = { start: local(20, 0, 22), end: local(23, 0, 22), drinks: [hein(3)] };
    const sim = M.simulate(Object.assign({ rounds: [past] }, PROFILE, { fed: false }));
    const entry = { start: sim.start, clear: sim.clear, G: sim.G, peak: sim.peak, count: 3, rounds: [Object.assign({ id: 'h1', late: true }, past)] };
    const { page, errors } = await open(browser, url, Object.assign({}, EMPTY, { history: [entry] }));
    await logRound(page, { from: 'Lunch', fromUp: 4, until: '4 h ago', heineken: 6 });
    await page.click('#lateAdd');
    await lateClosed(page);
    await page.locator('#rounds li .rc-open').first().click();
    await page.waitForTimeout(300);
    assert.equal((await text(page, '#lateTitle')).trim(), 'Edit round');
    await page.click('#untilDown');
    await page.getByRole('button', { name: 'Save round' }).click();
    await lateClosed(page);
    assert.match(await text(page, '#rounds li'), /14:00 to 17:45/);
    await page.locator('#rounds li .rc-open').first().click();
    await page.waitForTimeout(300);
    await page.click('#lateRemove');
    await answer(page, '#cbYes');
    await lateClosed(page);
    assert.equal(await page.locator('#rounds li').count(), 0);
    assert.equal((await text(page, '#clearTime')).trim(), 'Clear');
    const ridge = await page.locator('#horizon .hz-ridge').getAttribute('d');
    assert.ok(ridge.split('L').every((pt) => pt.trim().endsWith(' 142.0')), 'horizon is flat');
    await page.click('[data-go=history]');
    await page.locator('#historyList li button').first().click();
    await page.waitForTimeout(400);
    const hm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    assert.equal((await text(page, '#pastClear')).trim(), hm(entry.clear));
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['editing a live round keeps it going, even if the edit takes a while', async (browser, url) => {
    const { page, errors } = await open(browser, url, Object.assign({}, EMPTY, {
      session: { v: 5, fed: false, driveAt: null, water: null, rounds: [{ id: 'l', start: local(20), end: null, drinks: [hein(2)], late: false, lastAt: local(21, 50) }] }
    }));
    await page.locator('#rounds li .rc-open').first().click();
    await page.waitForTimeout(300);
    assert.equal((await text(page, '#untilVal')).trim(), 'Now');
    await page.clock.setFixedTime(new Date(2026, 10, 23, 22, 2));
    await page.getByRole('button', { name: 'Add one Heineken 330 ml' }).click();
    assert.equal((await text(page, '#untilVal')).trim(), 'Now');
    await page.getByRole('button', { name: 'Save round' }).click();
    await lateClosed(page);
    assert.match(await text(page, '#rounds li'), /still going/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['an old History entry opens, and saving to History sends no orb to tonight', async (browser, url) => {
    const old = { start: local(19, 0, 20), clear: local(2, 30, 21), G: 52, peak: 0.061, count: 4 };
    const live = { id: 'l', start: local(20), end: null, drinks: [hein(2)], late: false, lastAt: local(21, 50) };
    const { page, errors } = await open(browser, url, Object.assign({}, EMPTY, { history: [old],
      session: { v: 5, fed: false, driveAt: null, water: null, rounds: [live] } }));
    await page.click('[data-go=history]');
    await page.locator('#historyList li button').first().click();
    await page.waitForTimeout(300);
    assert.equal((await text(page, '#pastClear')).trim(), '02:30');
    assert.equal(await page.locator('#pastNote').isVisible(), true);
    await page.click('#pastClose');
    await page.click('[data-go=tonight]');
    await page.getByRole('button', { name: 'Log earlier drinks' }).click();
    await page.locator('#fromChips .chip', { hasText: 'Last night' }).click();
    await page.getByRole('button', { name: 'Add one Heineken 330 ml' }).click();
    await page.click('#lateAdd');
    await page.waitForTimeout(700);
    assert.equal(await page.locator('.orb').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['with Reduce Motion the round still lands, with a cross fade', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await logRound(page, { from: '2 h ago', until: 'Just now', heineken: 2 });
    await page.click('#lateAdd');
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => document.getAnimations().some((a) => a.effect && a.effect.target && a.effect.target.id === 'horizon')), true);
    await page.waitForTimeout(600);
    assert.equal(await page.locator('#rounds li').count(), 1);
    assert.equal(await page.locator('.orb').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['the 3D hero: a sealed bottle when empty, a pour for the first round, then the night', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    assert.equal(await page.locator('#hero.three').count(), 1, '3D hero is on');
    assert.equal(await page.locator('#scene3d').getAttribute('data-state'), 'empty');
    assert.equal((await text(page, '#clearTime')).trim(), 'Clear');
    assert.equal(await page.locator('#hero.empty').count(), 1);
    await logRound(page, { from: '2 h ago', until: 'Just now', heineken: 2 });
    await page.click('#lateAdd');
    // The sheet must have finished closing before a round is opened again, or its delayed close shuts the new one.
    await lateClosed(page);
    // The pour advances at most 0.05 s per frame, so on a machine drawing a few frames a second it plays in slow
    // motion: allow it time rather than a short limit.
    await page.waitForFunction(() => document.querySelector('#scene3d').dataset.state === 'night', null, { timeout: 90000 });
    assert.equal(await page.locator('#hero.empty').count(), 0);
    await page.locator('#rounds li .rc-open').first().click();
    await page.click('#lateRemove');
    await answer(page, '#cbYes');
    await page.waitForFunction(() => document.querySelector('#scene3d').dataset.state === 'empty', null, { timeout: 15000 });
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['Appearance: choose Dark or Light for the whole app; the 3D hero stays at dusk', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY, 'light');
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const heroText = () => page.evaluate(() => getComputedStyle(document.getElementById('clearTime')).color);
    assert.equal(await bg(), 'rgb(246, 240, 228)', 'follows a light phone by default');
    assert.equal(await heroText(), 'rgb(246, 237, 218)', 'the 3D hero stays at dusk in light mode');
    await page.click('#settingsBtn');
    await page.click('#themeSeg [data-theme-choice="dark"]'); await page.waitForTimeout(650);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.equal(await bg(), 'rgb(14, 21, 34)');
    await page.reload(); await page.waitForTimeout(400);
    assert.equal(await bg(), 'rgb(14, 21, 34)', 'the choice is remembered');
    assert.equal(await page.locator('#themeSeg [data-theme-choice="dark"]').getAttribute('aria-pressed'), 'true');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.click('#settingsBtn');
    await page.click('#themeSeg [data-theme-choice="light"]'); await page.waitForTimeout(650);
    assert.equal(await bg(), 'rgb(246, 240, 228)', 'Light wins over a dark phone');
    await page.click('#themeSeg [data-theme-choice="auto"]'); await page.waitForTimeout(650);
    assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-theme')), false);
    assert.equal(await bg(), 'rgb(14, 21, 34)', 'Automatic follows the phone again');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['while a round is going, logging several still asks, and a stash of the same drink adds up', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null,
      rounds: [{ id: 'a', start: local(20), end: null, drinks: [hein(1)], late: false, lastAt: Date.now() }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.click('#openPicker');
    await page.locator('#pickList .pick', { hasText: 'Heineken' }).first().click();
    assert.equal(await page.locator('#startWrap').isVisible(), false, 'no start question while a round is going');
    await page.click('#qtyPlus'); await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.equal(await page.locator('#cfgAsk').isVisible(), true, 'it asks even though the night has begun');
    assert.match(await text(page, '#askTitle'), /All 3 right now/);
    await page.click('#askB');
    await page.waitForTimeout(300);
    assert.deepEqual(await stashRows(page), ['Heineken:2']);
    await page.click('#openPicker');
    await page.locator('#pickList .pick', { hasText: 'Heineken' }).first().click();
    await page.click('#qtyPlus'); await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.match(await text(page, '#askBS'), /Adds to the 2 Heineken in your stash/);
    await page.click('#askB');
    await page.waitForTimeout(300);
    assert.deepEqual(await stashRows(page), ['Heineken:4'], 'the stash grew by the 2 saved for later');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['start options, then a six pack as a stash you open one by one, and finishing keeps the rest', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null,
      rounds: [{ id: 'a', start: local(20), end: local(21), drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.click('#openPicker');
    await page.locator('#pickList .pick', { hasText: 'Heineken' }).first().click();
    assert.equal(await page.locator('#startWrap').isVisible(), true);
    assert.equal(await page.locator('#startChips .chip[aria-pressed="true"]').textContent(), 'Right after your last round (21:00)');
    await page.locator('#startChips .chip', { hasText: 'Just now' }).click();
    for (let i = 1; i < 6; i++) await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.equal(await page.locator('#cfgAsk').isVisible(), true);
    assert.match(await text(page, '#askTitle'), /All 6 right now/);
    await page.click('#askB');
    await page.waitForTimeout(300);
    assert.deepEqual(await stashRows(page), ['Heineken:5']);
    await page.click('#stashRows .sr-open');
    assert.deepEqual(await stashRows(page), ['Heineken:4']);
    assert.match(await text(page, '#rounds li:last-child'), /22:00 to now/);
    await page.getByRole('button', { name: 'Finished drinking' }).click();
    assert.equal(await page.locator('#stash').isVisible(), true, 'finishing the night keeps what is left in the fridge');
    assert.deepEqual(await stashRows(page), ['Heineken:4']);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['a start inside the last round asks, and picking up again reopens it', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null,
      rounds: [{ id: 'a', start: local(20), end: local(21, 45), drinks: [hein(2)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.click('#openPicker');
    await page.locator('#pickList .pick', { hasText: 'Heineken' }).first().click();
    await page.locator('#startChips .chip', { hasText: '30 min ago' }).click();
    await page.click('#cfgAdd');
    assert.match(await text(page, '#askTitle'), /during your last round/);
    await page.click('#askA');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#rounds li').count(), 1);
    assert.match(await text(page, '#rounds li'), /20:00 to now/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['catch up asks after a gap and spreads what you opened, counting the stash', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21),
      stash: { drink: { name: 'Heineken', abv: 5, ml: 330, share: 1 }, total: 6, opened: 1 },
      rounds: [{ id: 'a', start: local(21), end: null, lastAt: local(21), drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    // The app asks a moment after it opens; wait for the question rather than a fixed time.
    await page.locator('#catchup').waitFor({ state: 'visible', timeout: 15000 });
    assert.match(await text(page, '#cuText'), /21:00/);
    await page.click('#cuPlus');
    await page.click('#cuLog');
    await page.waitForTimeout(300);
    assert.deepEqual(await stashRows(page), ['Heineken:3']);
    assert.match(await text(page, '#rounds li'), /3 × Heineken/);
    // Give the app the same moment it takes to ask, so staying quiet means it decided not to ask.
    await page.reload(); await page.waitForLoadState('load'); await page.waitForTimeout(2500);
    assert.equal(await page.locator('#catchup').isVisible(), false, 'quiet right after');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['the One more shortcut logs another of your last drink', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 50),
      rounds: [{ id: 'a', start: local(21), end: null, lastAt: local(21, 50), drinks: [hein(2)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.goto(url + '?action=one'); await page.waitForTimeout(800);
    assert.match(await text(page, '#rounds li'), /3 × Heineken/);
    assert.equal(await page.evaluate(() => location.search), '');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['adjust times nudges a round by 15 minutes', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null,
      rounds: [{ id: 'a', start: local(20), end: local(21), drinks: [hein(2)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.getByRole('button', { name: 'Adjust times' }).click();
    await page.getByRole('button', { name: 'Started 15 minutes earlier' }).click();
    await page.getByRole('button', { name: 'Finished 15 minutes later' }).click();
    assert.match(await text(page, '#rounds li'), /19:45 to 21:15/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['a sheet closes when you pull its handle down, springs back on a short pull, and the page behind stays put', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflow), 'hidden');
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('settings')).overscrollBehaviorY), 'contain');
    const pull = async (dy) => {
      const b = await page.locator('#settings .grab').boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x, y + dy / 2, { steps: 3 }); await page.mouse.move(x, y + dy, { steps: 3 });
      await page.mouse.up();
      await page.waitForTimeout(500);
    };
    await pull(30);
    assert.equal(await page.evaluate(() => document.getElementById('settings').open), true, 'a short pull keeps it open');
    assert.equal(await page.evaluate(() => document.getElementById('settings').style.transform), '');
    await pull(400);
    assert.equal(await page.evaluate(() => document.getElementById('settings').open), false, 'a long pull closes it');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['What\'s new lists only what changed since the version you last opened', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    const news = async (seen) => {
      await page.evaluate((v) => { localStorage.setItem('dryseason.app', JSON.stringify(v ? { seenVersion: v, toured: true } : { toured: true })); }, seen);
      await page.reload();
      await page.waitForSelector('#news[open]', { timeout: 8000 });
      return page.$$eval('#newsList li', (l) => l.length);
    };
    const total = await page.evaluate(() => self.DRY_RELEASES.reduce((n, r) => n + r.items.length, 0));
    const num = (v) => v.split('.').reduce((n, x) => n * 1000 + Number(x), 0);
    const expected = await page.evaluate(() => self.DRY_RELEASES.filter((r) => r.v.split('.').reduce((n, x) => n * 1000 + Number(x), 0) > 6001016).reduce((n, r) => n + r.items.length, 0));
    assert.equal(await news('6.1.16'), Math.min(4, expected));
    const latest = await page.evaluate(() => self.DRY_RELEASES[0].items.length);
    assert.equal(await news('99.0.0'), latest, 'a version from the future shows just the latest');
    assert.equal(await news('6.0.0'), 4, 'never more than four, never the whole history');
    assert.ok(total > 4);
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['Help and Settings open from the top bar; Appearance lives in Settings', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.getByRole('button', { name: 'How Dry Season works' }).first().click();
    assert.equal(await page.locator('#help').isVisible(), true);
    assert.match(await text(page, '#help'), /Never use this to decide whether you can drive/);
    await page.click('#helpClose');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    assert.equal(await page.locator('#settings').isVisible(), true);
    assert.equal((await text(page, '#settings .set-h')).trim(), 'Appearance', 'Appearance comes first');
    assert.equal(await page.locator('#bodyDetails').count(), 0);
    await page.click('#themeSeg [data-theme-choice="light"]');
    await page.click('#settingsClose');
    assert.match(await text(page, '#setSum'), /75 kg · Male · Light theme/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['a brand new visitor gets the walkthrough once, and can replay it from Help', async (browser, url) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date(2026, 10, 23, 22, 0));
    // Each newPage is a fresh browser context, so storage starts empty: open the page once, as a new visitor would.
    // (Loading it, clearing storage and loading again let the first page's timers write into the cleared storage.)
    await page.goto(url);
    // Wait for the walkthrough instead of sleeping a fixed time: with the 3D scene drawn in software, a busy
    // machine can hold its timer past any fixed wait.
    await page.locator('#tour').waitFor({ state: 'visible', timeout: 8000 });
    assert.equal((await text(page, '#tourStep')).trim(), '1 of 5');
    for (let i = 0; i < 4; i++) await page.click('#tourNext');
    assert.equal((await text(page, '#tourNext')).trim(), 'Got it');
    await page.click('#tourNext');
    assert.equal(await page.locator('#tour').isVisible(), false);
    await page.reload(); await page.waitForLoadState('load'); await page.waitForTimeout(2500);
    assert.equal(await page.locator('#tour').isVisible(), false, 'only once');
    await page.click('#helpBtn');
    await page.click('#helpTour');
    assert.equal(await page.locator('#tour').isVisible(), true);
    await page.click('#tourSkip');
    assert.equal(await page.locator('#tour').isVisible(), false);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['the "All right now?" question follows the count as you change it', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.click('#openPicker');
    await page.locator('#pickList .cat', { hasText: 'Regional' }).click();
    await page.locator('#pickList .pick', { hasText: 'Corona' }).first().click();
    await page.click('#qtyPlus'); await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.match(await text(page, '#askTitle'), /All 3 right now/);
    for (let i = 0; i < 3; i++) await page.click('#qtyPlus');
    assert.match(await text(page, '#askTitle'), /All 6 right now/);
    assert.match(await text(page, '#askA'), /Log all 6/);
    assert.match(await text(page, '#askB'), /Open 1, save 5 for later/);
    await page.click('#askB'); await page.waitForTimeout(300);
    assert.deepEqual(await stashRows(page), ['Corona Extra:5']);
    await page.click('#openPicker');
    await page.locator('#pickList .cat', { hasText: 'Regional' }).click();
    await page.locator('#pickList .pick', { hasText: 'Corona' }).first().click();
    await page.locator('#startChips .chip', { hasText: 'Just now' }).click().catch(() => {});
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['dropping the count back to 1 puts the question away', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.click('#openPicker');
    await page.locator('#pickList .cat', { hasText: 'Regional' }).click();
    await page.locator('#pickList .pick', { hasText: 'Corona' }).first().click();
    await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.equal(await page.locator('#cfgAsk').isVisible(), true);
    await page.click('#qtyMinus');
    assert.equal(await page.locator('#cfgAsk').isVisible(), false);
    assert.equal(await page.locator('#cfgAdd').isVisible(), true);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['right after logging six, the pill warns you are heading over the limit, never clear', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 59),
      rounds: [{ id: 'a', start: local(21, 59), end: null, lastAt: local(21, 59), drinks: [hein(6)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    assert.match(await text(page, '#pillText'), /Kicking in: over the limit by \d\d:\d\d/);
    assert.match(await text(page, '#pillNote'), /still reaching your blood/);
    assert.equal(await page.evaluate(() => document.getElementById('hero').dataset.state), 'over');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['one drink just logged reads as a low level, never clear and never alarming', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(22),
      rounds: [{ id: 'a', start: local(22), end: null, lastAt: local(22), drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    assert.doesNotMatch(await text(page, '#pillText'), /Clear/);
    assert.equal((await text(page, '#pillText')).trim(), 'Low level: alcohol on board');
    assert.deepEqual(errors, []);
    await page.close();
    // Two at once head past 0.02% (but stay under 0.05%): that is impaired, as before.
    saved.session.rounds[0].drinks = [hein(2)];
    const two = await open(browser, url, saved);
    assert.match(await text(two.page, '#pillText'), /impaired/);
    assert.deepEqual(two.errors, []);
    await two.page.close();
  }]
  ,
  ['one tap under the bottle adds another, and Undo takes it back', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 50),
      rounds: [{ id: 'a', start: local(21, 30), end: null, lastAt: local(21, 50), drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    const btns = page.locator('#anotherBtns button');
    assert.equal(await btns.count(), 1);
    assert.match(await btns.first().textContent(), /\+ Another Heineken/);
    await btns.first().click(); await page.waitForTimeout(200);
    assert.match(await text(page, '#rounds li'), /2 × Heineken/);
    assert.equal(await page.locator('#toastUndo').isVisible(), true);
    await page.click('#toastUndo'); await page.waitForTimeout(200);
    assert.match(await text(page, '#rounds li'), /1 × Heineken/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['with two different drinks, both get a button, most recent first', async (browser, url) => {
    const cor = { name: 'Corona Extra', abv: 4.5, ml: 355, qty: 1, share: 1, at: local(21, 40) };
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 50),
      rounds: [{ id: 'a', start: local(21), end: null, lastAt: local(21, 40), drinks: [Object.assign(hein(1), { at: local(21) }), cor], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    const btns = page.locator('#anotherBtns button');
    assert.equal(await btns.count(), 2);
    assert.match(await btns.nth(0).textContent(), /Corona/);
    assert.match(await btns.nth(1).textContent(), /Heineken/);
    await btns.nth(1).click(); await page.waitForTimeout(200);
    assert.match(await btns.nth(0).textContent(), /Heineken/, 'the one just had moves first');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['several drinks in the stash: the newest opens first, and History edits the same numbers', async (browser, url) => {
    const cor = { name: 'Corona Extra', abv: 4.5, ml: 355, share: 1 }, sil = { name: 'Heineken Silver', abv: 4, ml: 330, share: 1 };
    const saved = Object.assign({}, EMPTY, { stash: [{ id: 'c', drink: cor, left: 2 }, { id: 's', drink: sil, left: 4 }],
      session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: Date.now(),
        rounds: [{ id: 'a', start: Date.now() - 3600000, end: null, lastAt: Date.now() - 60000, drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    assert.deepEqual(await stashRows(page), ['Heineken Silver:4', 'Corona Extra:2'], 'most recently added first');
    assert.match(await text(page, '#stashTotal'), /6 on hand/);
    const btns = page.locator('#anotherBtns button');
    assert.match(await btns.nth(0).textContent(), /^Open Silver 4$/);
    assert.match(await btns.nth(1).textContent(), /^Open Corona 2$/);
    await btns.nth(0).click(); await page.waitForTimeout(250);
    assert.deepEqual(await stashRows(page), ['Heineken Silver:3', 'Corona Extra:2']);
    assert.match(await text(page, '#rounds li'), /Heineken Silver/);
    // History shows and edits the very same numbers
    await page.click('[data-go=history]');
    assert.deepEqual(await stashEditRows(page), ['Heineken Silver:3', 'Corona Extra:2']);
    await page.locator('#stashEdit li', { hasText: 'Corona' }).locator('.se-more').click();
    await page.locator('#stashEdit li', { hasText: 'Corona' }).locator('.se-more').click();
    assert.match(await text(page, '#stashEditTotal'), /7 on hand/);
    await page.click('[data-go=tonight]');
    assert.deepEqual(await stashRows(page), ['Heineken Silver:3', 'Corona Extra:4'], 'Tonight follows what History changed');
    assert.match(await text(page, '#stashTotal'), /7 on hand/);
    await page.click('[data-go=history]');
    await page.locator('#stashEdit li', { hasText: 'Silver' }).locator('.se-less').click();
    await page.locator('#stashEdit li', { hasText: 'Silver' }).locator('.se-less').click();
    await page.locator('#stashEdit li', { hasText: 'Silver' }).locator('.se-less').click();
    assert.deepEqual(await stashEditRows(page), ['Corona Extra:4'], 'down to zero takes a drink off');
    await page.reload(); await page.waitForTimeout(700);
    await page.click('[data-go=history]');
    assert.deepEqual(await stashEditRows(page), ['Corona Extra:4'], 'it is saved');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['buying beer: add to the stash from History, with no night going', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.click('[data-go=history]');
    assert.equal(await page.locator('#stashEditEmpty').isVisible(), true);
    await page.click('#stashAdd');
    assert.equal((await text(page, '#sheetTitle')).trim(), 'Add to your stash');
    await page.locator('#pickList .cat', { hasText: 'Regional' }).click();
    const corona = page.locator('#pickList .pick-row', { hasText: 'Corona' }).first();
    await corona.locator('.pick-add').click();
    await corona.locator('.pick-add').click();
    assert.match(await text(page, '#pickList .pick-row:has(.pick-stock:not([hidden])) .pick-stock'), /2 in stash/, 'the card shows how many you already have');
    const stock = await page.evaluate(() => [...document.querySelectorAll('#pickList .pick-row')].map((c) => {
      const st = c.querySelector('.pick-stock'); if (!st || st.hidden) return null;
      const pill = c.querySelector('.abv-pill').getBoundingClientRect(), n = st.getBoundingClientRect();
      return n.top >= pill.bottom - 0.5;
    }).filter((x) => x !== null));
    assert.ok(stock.length > 0 && stock.every(Boolean), 'the stock count sits under the strength pill, never on top of it');
    assert.equal(await page.evaluate(() => { const t = document.getElementById('toast'); return !t.showPopover || t.matches(':popover-open'); }), true, 'the message is in the top layer, above the sheet and its backdrop');
    await page.click('#sheetClose');
    assert.deepEqual(await stashEditRows(page), ['Corona Extra:2']);
    // the options screen adds several at once, and the question about start times never appears
    await page.click('#stashAdd');
    await page.locator('#pickList .cat', { hasText: 'Regional' }).click();
    await page.locator('#pickList .pick', { hasText: 'Silver' }).first().click();
    assert.equal(await page.locator('#startWrap').isVisible(), false, 'no start time for something you only bought');
    assert.equal(await page.locator('#shareBlock').isVisible(), false);
    for (let i = 1; i < 4; i++) await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.deepEqual(await stashEditRows(page), ['Heineken Silver:4', 'Corona Extra:2']);
    await page.click('[data-go=tonight]');
    assert.deepEqual(await stashRows(page), ['Heineken Silver:4', 'Corona Extra:2'], 'the same on Tonight');
    assert.equal(await page.locator('#nightNote:visible, #rounds li').count(), 0, 'nothing was logged as drunk');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['stash polish: running low is flagged, Restock and Buy more refill it, and Plan shows the same list', async (browser, url) => {
    const cor = { name: 'Corona Extra', abv: 4.5, ml: 355, share: 1 }, sil = { name: 'Heineken Silver', abv: 4, ml: 330, share: 1 };
    const saved = Object.assign({}, EMPTY, { stash: [{ id: 'c', drink: cor, left: 2 }, { id: 's', drink: sil, left: 4 }] });
    const { page, errors } = await open(browser, url, saved);
    const corRow = page.locator('#stashRows li', { hasText: 'Corona' }), silRow = page.locator('#stashRows li', { hasText: 'Silver' });
    assert.match(await text(corRow, '.sr-left'), /2 left · Running low/);
    assert.equal(await corRow.locator('.sr-restock').isVisible(), true);
    assert.equal(await silRow.locator('.sr-restock').isVisible(), false, 'a healthy stock has no nudge');
    // Plan shows the same list
    await page.click('[data-go=plan]');
    assert.deepEqual(await page.$$eval('#planStashList li', (r) => r.map((x) => x.textContent)), ['4Heineken Silver', '2Corona Extra · running low']);
    assert.match(await text(page, '#planStashTotal'), /6 drinks/);
    // Restock from Tonight opens the options for that very drink
    await page.click('[data-go=tonight]');
    await corRow.locator('.sr-restock').click();
    assert.equal((await text(page, '#sheetTitle')).trim(), 'Corona Extra');
    assert.equal((await text(page, '#cfgAdd')).trim(), 'Add to your stash');
    assert.equal(await page.inputValue('#cfgMl'), '355');
    for (let i = 0; i < 3; i++) await page.click('#qtyPlus');
    await page.click('#cfgAdd');
    assert.match(await text(corRow, '.sr-left'), /^6 left$/, 'refilled, so no longer low');
    assert.equal(await corRow.locator('.sr-restock').isVisible(), false);
    // Buy more from History
    await page.click('[data-go=history]');
    await page.locator('#stashEdit li', { hasText: 'Silver' }).locator('.se-buy').click();
    assert.equal((await text(page, '#sheetTitle')).trim(), 'Heineken Silver');
    await page.click('#cfgAdd');
    assert.deepEqual(await stashEditRows(page), ['Heineken Silver:5', 'Corona Extra:6']);
    assert.match(await text(page, '#stashEditTotal'), /11 on hand/);
    // Plan follows, and its button leads to the History editor
    await page.click('[data-go=plan]');
    assert.match(await text(page, '#planStashTotal'), /11 drinks/);
    await page.click('#planStashBtn');
    assert.equal(await page.evaluate(() => document.body.dataset.tab), 'history');
    // one left reads as the last one
    await page.locator('#stashEdit li', { hasText: 'Corona' }).locator('.se-n').waitFor();
    for (let i = 0; i < 5; i++) await page.locator('#stashEdit li', { hasText: 'Corona' }).locator('.se-less').click();
    await page.click('[data-go=tonight]');
    assert.match(await text(corRow, '.sr-left'), /^Last one$/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['a round with a long list of drinks wraps and never runs under the Adjust times button', async (browser, url) => {
    const sil = { name: 'Heineken Silver', abv: 4, ml: 330, qty: 4, share: 1 };
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null,
      rounds: [{ id: 'a', start: local(18, 0, 22), end: local(22, 25, 22), drinks: [sil, hein(3)], late: true }] } });
    const { page, errors } = await open(browser, url, saved);
    for (const w of [430, 390, 360, 320]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const what = document.querySelector('#rounds .rc-what').getBoundingClientRect();
        const btn = document.querySelector('#rounds .btn-mini').getBoundingClientRect();
        const card = document.querySelector('#rounds .round-card').getBoundingClientRect();
        return { whatRight: what.right, btnLeft: btn.left, btnRight: btn.right, cardRight: card.right };
      });
      assert.ok(m.whatRight <= m.btnLeft + 0.5, 'the drinks end before the button at ' + w + 'px (' + m.whatRight + ' vs ' + m.btnLeft + ')');
      assert.ok(m.btnRight <= m.cardRight, 'the button stays inside the card at ' + w + 'px');
    }
    assert.match(await text(page, '#rounds .rc-what'), /4 × Heineken Silver \+ 3 × Heineken/, 'the whole list is still there');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['History chart: the limit is named in the heading and never printed on a bar', async (browser, url) => {
    const mk = (k, peak, count) => { const start = local(12) - k * 864e5; return { start, clear: start + 7 * 36e5, G: count * 13, peak, count, fed: false }; };
    const saved = Object.assign({}, EMPTY, { history: [mk(11, 0.038, 8), mk(10, 0.027, 4), mk(9, 0.07, 9), mk(1, 0.088, 8)] });
    const { page, errors } = await open(browser, url, saved);
    await page.click('[data-go=history]');
    assert.equal((await text(page, '#hLimitKey')).trim(), 'Limit 0.05%');
    assert.equal(await page.$$eval('#hchart text', (t) => t.filter((x) => /Limit/.test(x.textContent)).length), 0, 'no label inside the plot to collide with a value');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['quick taps on + and - are taps, not a double-tap zoom: touch-action is manipulation on the page and the controls', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    const ta = (sel) => page.evaluate((q) => getComputedStyle(document.querySelector(q)).touchAction, sel);
    assert.equal(await ta('html'), 'manipulation');
    assert.equal(await ta('.tabbar button'), 'manipulation');
    assert.equal(await ta('#qaAdd'), 'manipulation');
    await page.click('#qaAdd');
    await page.locator('#pickList .pick').first().click();
    assert.equal(await ta('#qtyPlus'), 'manipulation');
    assert.equal(await ta('#qtyMinus'), 'manipulation');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.stepper')).userSelect), 'none', 'mashing + never highlights the number');
    for (let i = 0; i < 4; i++) await page.click('#qtyPlus', { delay: 0 });
    assert.equal((await text(page, '#qty')).trim(), '5', 'every quick press counts');
    assert.equal(await page.evaluate(() => document.querySelector('meta[name=viewport]').content.includes('user-scalable=no')), false, 'pinch zoom is not switched off');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['History tonight card tells the truth: in progress, still clearing, not saved yet, and gone once saved', async (browser, url) => {
    const Night = require('../night.js');
    const mkSession = (rounds) => ({ v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 55), rounds });
    const card = async (saved) => {
      const { page, errors } = await open(browser, url, saved);
      await page.click('[data-go=history]');
      const out = { shown: await page.locator('#histNow').isVisible(), title: (await text(page, '#histNowTitle')).trim(), sub: (await text(page, '#histNowSub')).trim() };
      assert.deepEqual(errors, []); await page.close(); return out;
    };
    // still drinking
    let r = await card(Object.assign({}, EMPTY, { session: mkSession([{ id: 'a', start: local(21), end: null, lastAt: local(21, 55), drinks: [hein(1)], late: false }]) }));
    assert.equal(r.shown, true); assert.equal(r.title, 'Tonight, in progress'); assert.match(r.sub, /1 drink, peak/);
    // stopped, but the alcohol has not cleared yet
    r = await card(Object.assign({}, EMPTY, { session: mkSession([{ id: 'a', start: local(20), end: local(21, 30), drinks: [hein(4)], late: true }]) }));
    assert.equal(r.shown, true); assert.equal(r.title, 'Tonight, still clearing'); assert.match(r.sub, /4 drinks, clear by \d\d:\d\d/);
    // cleared long ago and never saved: it asks to be saved
    const done = mkSession([{ id: 'a', start: local(18), end: local(19), drinks: [hein(1)], late: true }]);
    r = await card(Object.assign({}, EMPTY, { session: done }));
    assert.equal(r.shown, true); assert.equal(r.title, 'Tonight is not saved yet'); assert.match(r.sub, /Tap to open it and save/);
    // cleared and saved: the night is over, so the card is gone (it is in Past nights)
    const entry = Night.summarize(done, PROFILE, local(22));
    r = await card(Object.assign({}, EMPTY, { session: done, history: [entry] }));
    assert.equal(r.shown, false, 'a cleared, saved night is not in progress');
  }]
  ,
  ['with a stash, the first button opens the next one', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 50),
      stash: { drink: { name: 'Heineken', abv: 5, ml: 330, share: 1 }, total: 6, opened: 1 },
      rounds: [{ id: 'a', start: local(21, 30), end: null, lastAt: local(21, 50), drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    const first = page.locator('#anotherBtns button').first();
    assert.match(await first.textContent(), /Open Heineken 5 left/);
    await first.click(); await page.waitForTimeout(200);
    assert.match(await first.textContent(), /Open Heineken 4 left/);
    await page.click('#toastUndo'); await page.waitForTimeout(200);
    assert.match(await first.textContent(), /Open Heineken 5 left/, 'Undo puts it back in the stash');
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['minus and plus on the round in progress; finished rounds keep only remove', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 50),
      rounds: [{ id: 'old', start: local(18), end: local(19), drinks: [hein(1)], late: false },
               { id: 'a', start: local(21, 30), end: null, lastAt: local(21, 50), drinks: [hein(2)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.getByRole('button', { name: 'One more Heineken' }).click(); await page.waitForTimeout(150);
    assert.match(await text(page, '#tabList li:last-child .li-name'), /3 × Heineken/);
    await page.getByRole('button', { name: 'One fewer Heineken' }).click(); await page.waitForTimeout(150);
    assert.match(await text(page, '#tabList li:last-child .li-name'), /2 × Heineken/);
    assert.equal(await page.getByRole('button', { name: 'One more Heineken' }).count(), 1, 'only the live round has plus');
    assert.equal(await page.getByRole('button', { name: 'Remove Heineken' }).count(), 1);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['drinking fast shows a pacing hint under the buttons', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 55),
      rounds: [{ id: 'a', start: local(21), end: null, lastAt: local(21, 55), drinks: [hein(5)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#anotherHint').isVisible(), true);
    assert.match(await text(page, '#anotherHint'), /Wait about|Fast pace|Water first/);
    assert.deepEqual(errors, []);
    await page.close();
  }]
  ,
  ['once the Undo message fades, it never catches a tap meant for what is under it', async (browser, url) => {
    const saved = Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, loggedAt: local(21, 50),
      rounds: [{ id: 'a', start: local(21, 30), end: null, lastAt: local(21, 50), drinks: [hein(1)], late: false }] } });
    const { page, errors } = await open(browser, url, saved);
    await page.locator('#anotherBtns button').first().click();
    const box = await page.locator('#toast').boundingBox();
    // The message shows for 5 s, then fades for 350 ms. Wait for it to be gone rather than sleeping a fixed time.
    await page.waitForTimeout(5000);
    await page.waitForFunction(() => getComputedStyle(document.getElementById('toast')).visibility === 'hidden', null, { timeout: 10000 });
    const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest('#toast')); }, [box.x + box.width / 2, box.y + box.height / 2]);
    assert.equal(hit, false, 'the faded toast is out of the way');
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('toast')).visibility), 'hidden');
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('coaster')).visibility), 'hidden', 'a hidden update card is out of the way too');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['editing a round never drags it over the round before, so nothing counts twice', async (browser, url) => {
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.rounds = [
      { id: 'a', start: local(18), end: local(19), drinks: [hein(2)], late: true },
      { id: 'b', start: local(20), end: local(21), drinks: [hein(2)], late: true }];
    const { page, errors } = await open(browser, url, saved);
    await page.locator('#rounds li .rc-open').nth(1).click();
    await page.waitForTimeout(300);
    for (let i = 0; i < 8; i++) await page.click('#fromDown');
    assert.equal((await text(page, '#fromVal')).trim(), '19:00');
    assert.match(await text(page, '#toastMsg'), /starts after the one before, at 19:00/);
    await page.click('#lateAdd'); await page.waitForTimeout(700);
    const rounds = await page.evaluate(() => JSON.parse(localStorage.getItem('dryseason.v1')).session.rounds);
    const b = rounds.find((r) => r.id === 'b');
    assert.equal(b.start, local(19)); assert.equal(b.end, local(21));
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['a night longer than 96 hours is followed to the end, never called clear when the old cut-off ran out', async (browser, url) => {
    // 20 beers on a 45 kg body at the slowest elimination setting: the old model stopped at 96 hours with 0.101% left and said Clear.
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.profile = Object.assign({}, PROFILE, { kg: 45, sex: 'f', beta: 0.010 });
    const start = local(22) - 97 * 3600000;
    saved.session.rounds = [{ id: 'a', start, end: start + 3 * 3600000, drinks: [hein(20)], late: true }];
    const { page, errors } = await open(browser, url, saved);
    assert.notEqual((await text(page, '#clearTime')).trim(), 'Clear');
    assert.match((await text(page, '#kicker')).trim(), /Clear by/);
    assert.match(await text(page, '#pillText'), /Over the legal limit/);
    const sim = M.simulate({ rounds: [{ start, end: start + 3 * 3600000, drinks: [hein(20)] }], kg: 45, sex: 'f', beta: 0.010, fed: false });
    assert.equal(sim.complete, true);
    const d = new Date(sim.clear);
    assert.equal((await text(page, '#clearTime')).trim(), String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['a night the model cannot follow to the end is never clear: not on Tonight, the planner, the dial or History', async (browser, url) => {
    const spirit = { name: 'Spirit', abv: 80, ml: 1000, qty: 48, share: 1 };
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.rounds = [{ id: 'a', start: local(19), end: local(21), drinks: [spirit], late: true }];
    saved.session.driveAt = local(22) + 400 * 24 * 3600000;
    // One saved night from before, which the model could not follow either: it is stored with clear null.
    saved.history = [{ start: local(19, 0, 16), clear: null, complete: false, G: 30000, peak: 9.9, count: 48, fed: false,
      rounds: [{ start: local(19, 0, 16), end: local(21, 0, 16), drinks: [spirit] }] }];
    const { page, errors } = await open(browser, url, saved);
    assert.equal((await text(page, '#kicker')).trim(), "Can't estimate");
    assert.equal((await text(page, '#clearTime')).trim(), '--:--');
    assert.match(await text(page, '#pillText'), /Over the legal limit/);
    assert.equal((await text(page, '#underAt')).trim(), 'Not known');
    await page.click('[data-go=plan]'); await page.waitForTimeout(300);
    assert.equal((await text(page, '#tkVerdict')).trim(), 'Not clear in time');
    await page.click('[data-go=history]'); await page.waitForTimeout(300);
    assert.match(await text(page, '#histNowSub'), /clear time not known/);
    assert.match(await page.locator('#historyList .h-meta').first().textContent(), /clear time not known/);
    await page.locator('#historyList .h-open').first().click(); await page.waitForTimeout(300);
    assert.equal((await text(page, '#pastClear')).trim(), '--:--');
    await page.click('#pastClose');
    await page.click('[data-go=tonight]'); await page.waitForTimeout(300);
    await page.locator('#rounds li .rc-open').first().click(); await page.waitForTimeout(300);
    assert.equal((await text(page, '#dlKicker')).trim(), "Can't estimate");
    assert.equal((await text(page, '#dlTime')).trim(), '--:--');
    await page.click('#lateClose');
    // Share and Text a friend: never a clear claim, never a made up time.
    const shared = await page.evaluate(async () => {
      const out = [];
      navigator.share = async (d) => { out.push(d.text); };
      document.getElementById('shareBtn').click();
      document.getElementById('textFriend').click();
      await new Promise((r) => setTimeout(r, 200));
      return out;
    });
    assert.equal(shared.length, 2);
    shared.forEach((t) => assert.ok(!/clear (of alcohol )?by|Officially clear|I'm clear|clear around|--:--/.test(t), 'no clear claim: ' + t));
    assert.match(shared[1], /over the legal limit, so I'm not driving\.$/);
    const body = await page.evaluate(() => document.body.innerText);
    assert.ok(!/NaN|Infinity/.test(body), 'no NaN or Infinity printed anywhere');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['History saved by an older model is worked out again once, and saved that way', async (browser, url) => {
    // A night saved by 6.1.6: 20 beers on a 45 kg body, cleared at the old 96 hour cut-off. No historyRev in the save.
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.profile = Object.assign({}, PROFILE, { kg: 45, sex: 'f', beta: 0.010 });
    const r = { start: local(19, 0, 16), end: local(22, 0, 16), drinks: [hein(20)] };
    saved.history = [{ start: r.start, clear: r.start + 96 * 3600000, G: 260, peak: 1.0, count: 20, rounds: [r], fed: false }];
    const { page, errors } = await open(browser, url, saved);
    const sim = M.simulate({ rounds: [r], kg: 45, sex: 'f', beta: 0.010, fed: false });
    const hhmm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    await page.click('[data-go=history]'); await page.waitForTimeout(300);
    assert.match(await page.locator('#historyList .h-meta').first().textContent(), new RegExp('to ' + hhmm(sim.clear)));
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dryseason.v1')));
    assert.equal(stored.historyRev, 2);
    assert.equal(stored.history[0].clear, sim.clear, 'the new clear time is saved');
    assert.equal(stored.history[0].complete, true);
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['the Plan curve can be held: slide to any moment, let go to return to now, and arrow keys work', async (browser, url) => {
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.loggedAt = local(21, 59);
    saved.session.rounds = [{ id: 'a', start: local(18), end: local(20), lastAt: local(21, 59), drinks: [hein(5)], late: false }];
    const { page, errors } = await open(browser, url, saved);
    await page.click('[data-go=plan]'); await page.waitForTimeout(600);
    assert.equal(await text(page, '#cWhen'), 'Now, 22:00');
    const level = await text(page, '#cVal');
    await page.locator('#cPlot').scrollIntoViewIfNeeded();
    const b = await page.locator('#cPlot svg').boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= 390, 'the curve fits the screen');
    await page.mouse.move(b.x + b.width * 0.4, b.y + b.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 4 });
    assert.doesNotMatch(await text(page, '#cWhen'), /Now/);
    assert.ok(parseFloat(await text(page, '#cVal')) < 0.005, 'nearly clear at the far end');
    await page.mouse.up();
    assert.equal(await text(page, '#cWhen'), 'Now, 22:00');
    assert.equal(await text(page, '#cVal'), level);
    await page.focus('#cTime'); await page.keyboard.press('ArrowRight');
    assert.match(await text(page, '#cWhen'), /^22:10/);
    assert.match(await page.getAttribute('#cTime', 'aria-valuetext'), /^22:10 .*%, Over the limit$/);
    // A redraw (the app refreshes the curve by itself) keeps both the focus and the moment
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cTime');
    assert.match(await text(page, '#cWhen'), /^22:10/);
    // The landscape behind each screen's title is really painted
    for (const t of ['plan', 'history', 'you']) {
      await page.click('[data-go=' + t + ']');
      assert.ok(await page.evaluate((k) => { const c = document.querySelector('[data-land=' + k + ']'); return c.width > 390 && c.getContext('2d').getImageData(20, 20, 1, 1).data[3] === 255; }, t), t + ' has its view');
    }
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['starting a new night asks in the app itself: keep, save first, or start without saving, with Undo', async (browser, url) => {
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.loggedAt = local(21, 59);
    saved.session.rounds = [{ id: 'a', start: local(18), end: local(20), lastAt: local(21, 59), drinks: [hein(5)], late: false }];
    const { page, errors } = await open(browser, url, saved);
    let alerts = 0; page.on('dialog', (d) => { alerts++; d.dismiss(); });
    const stored = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('dryseason.v1')); return [s.session.rounds.length, s.history.length]; });
    const isOpen = () => page.evaluate(() => document.getElementById('confirmBox').open);
    await page.click('#newNight');
    assert.equal(await text(page, '#cbTitle'), 'Start a new night?');
    assert.match(await text(page, '#cbFact'), /5 drinks, from 18:00/);
    assert.match(await text(page, '#cbText'), /alcohol on board until about \d\d:\d\d/, 'says so when the body is not clear yet');
    await page.waitForTimeout(600);                    // the sheet slides up
    for (const b of ['#cbYes', '#cbAlt', '#cbNo']) { const r = await page.locator(b).boundingBox(); assert.ok(r.height >= 44 && r.y + r.height <= 844 && r.x >= 0 && r.x + r.width <= 390, b + ' is in reach'); }
    await answer(page, '#cbNo');
    assert.equal(await isOpen(), false);
    assert.equal((await page.evaluate(() => document.querySelectorAll('#rounds li').length)), 1, 'keeping it changes nothing');
    await page.click('#newNight'); await page.keyboard.press('Escape'); await page.waitForTimeout(450);
    assert.equal(await isOpen(), false);
    await page.click('#newNight'); await answer(page, '#cbYes');
    assert.deepEqual(await stored(), [0, 1], 'saved, then a fresh tab');
    await page.click('#toastUndo');
    assert.deepEqual(await stored(), [1, 0], 'Undo puts back the tab and History');
    await page.click('#newNight'); await answer(page, '#cbAlt');
    assert.deepEqual(await stored(), [0, 0], 'started without saving');
    await page.click('#toastUndo');
    await page.click('#saveNight'); await page.click('#newNight');
    assert.equal(await page.locator('#cbAlt').isVisible(), false, 'already saved, so no need to ask about saving');
    await answer(page, '#cbYes');
    assert.deepEqual(await stored(), [0, 1], 'and never saved twice');
    assert.equal(alerts, 0, 'no browser alert boxes');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['never clear too early: a blank strength is refused, and last night in two rounds counts as one', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    const stored = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('dryseason.v1')); return s ? [s.session.rounds.length, s.history.length] : [0, 0]; });
    await page.click('#openPicker');
    await page.locator('#sheet .pick', { hasText: 'Heineken' }).first().click();
    await page.fill('#cfgAbv', '');
    assert.match(await text(page, '#cfgGrams'), /Check the numbers/);
    await page.click('#cfgAdd');
    assert.match(await text(page, '#toast'), /Check the strength and size/);
    assert.deepEqual(await stored(), [0, 0], 'no 0% drink');
    await page.click('#sheetClose');
    // 08:00 the next morning, last night logged as two rounds
    await page.clock.setFixedTime(new Date(2026, 10, 24, 8, 0));
    await page.reload(); await page.waitForTimeout(400);
    const lateRound = async (from, until) => {
      await page.getByRole('button', { name: 'Log earlier drinks' }).click(); await page.waitForTimeout(300);
      await page.locator('#fromChips .chip', { hasText: 'Last night' }).click();
      await page.evaluate(([f, u]) => { for (const [id, v] of [['fromTime', f], ['untilTime', u]]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change')); } }, [from, until]);
      for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Add one Heineken 330 ml' }).click();
    };
    await lateRound('20:00', '23:00');
    assert.equal((await text(page, '#lateAdd')).trim(), 'Save to History');
    await page.click('#lateAdd'); await lateClosed(page);
    assert.deepEqual(await stored(), [0, 1]);
    await lateRound('23:00', '02:00');
    assert.equal((await text(page, '#lateAdd')).trim(), 'Add round to tonight', 'the button already knows');
    await page.click('#lateAdd'); await lateClosed(page);
    assert.deepEqual(await stored(), [2, 0]);
    assert.match(await text(page, '#nightNote'), /earlier night still counts/);
    // the same times again: ask, never count twice or replace
    await lateRound('20:00', '23:00'); await page.click('#lateAdd');
    assert.equal(await page.locator('#lateOverlap').isVisible(), true);
    await page.click('#ovSame'); await lateClosed(page);
    assert.deepEqual(await stored(), [2, 0]);
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['a double tap on Start a new night never answers the question or costs the Undo', async (browser, url) => {
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.rounds = [{ id: 'a', start: local(18), end: local(20), drinks: [hein(5)], late: false }];
    const { page, errors } = await open(browser, url, saved);
    const count = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('dryseason.v1')); return [s.session.rounds.length, s.history.length]; });
    const tapTwice = (id) => page.evaluate(async (i) => { const b = document.getElementById(i); b.click(); await new Promise((r) => setTimeout(r, 200)); (document.querySelector('dialog[open] #cbAlt') || document.getElementById('newNight')).click(); }, id);
    await tapTwice('newNight');
    assert.equal(await page.evaluate(() => document.getElementById('confirmBox').open), true);
    assert.deepEqual(await count(), [1, 0]);
    await page.waitForTimeout(500);
    await tapTwice('cbAlt');
    assert.deepEqual(await count(), [0, 0]);
    await page.waitForTimeout(500); await page.evaluate(() => document.getElementById('newNight').click());
    await page.click('#toastUndo');
    assert.deepEqual(await count(), [1, 0], 'Undo still brings it back');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['Undo keeps what you changed since, and covers a removed drink, Finished drinking and favourites', async (browser, url) => {
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.rounds = [{ id: 'a', start: local(20), end: local(21), drinks: [hein(2)], late: false }, { id: 'b', start: local(21, 30), end: null, lastAt: local(22), drinks: [hein(1)], late: false }];
    const { page, errors } = await open(browser, url, saved);
    const st = () => page.evaluate(() => JSON.parse(localStorage.getItem('dryseason.v1')));
    await page.click('#tabList .more');
    await page.evaluate(() => document.getElementById('fed').click());
    await page.click('#toastUndo');
    assert.deepEqual([(await st()).session.rounds[1].drinks[0].qty, (await st()).session.fed], [1, true]);
    await page.click('#tabList .rm'); assert.equal((await st()).session.rounds.length, 1);
    await page.click('#toastUndo'); assert.equal((await st()).session.rounds.length, 2);
    await page.getByRole('button', { name: 'Finished drinking' }).click(); assert.ok((await st()).session.rounds[1].end);
    await page.click('#toastUndo'); assert.equal((await st()).session.rounds[1].end, null);
    await page.click('[data-go=you]');
    await page.click('#favList .st-rm'); assert.equal((await st()).favs.length, 1);
    await page.click('#toastUndo'); assert.equal((await st()).favs.length, 2);
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['nothing is ignored in silence: a wrong weight, a wrong limit, a full phone, and Log one with no round going', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.click('[data-go=you]');
    await page.locator('#favList .st-log').first().click();
    assert.equal(await page.locator('#pickCfg').isVisible(), true, 'asks when it started');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.getElementById('settings').showModal());
    await page.fill('#kg', '300'); await page.locator('#kg').blur();
    assert.match(await text(page, '#toast'), /between 35 and 250 kg/); assert.equal(await page.inputValue('#kg'), '75');
    await page.fill('#limit', '0.5'); await page.locator('#limit').blur();
    assert.match(await text(page, '#toast'), /between 0 and 0\.2%/); assert.equal(await page.inputValue('#limit'), '0.05');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await page.locator('#favList .st-rm').first().click();
    assert.match(await text(page, '#toast'), /Not saved\. This phone's storage is full/);
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['two tabs share one night: drinks logged in one are never lost to the other', async (browser, url) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const a = await ctx.newPage(); await a.route('**/three.min.js', (r) => r.abort());
    await a.goto(url);
    await a.evaluate((s) => { localStorage.setItem('dryseason.v1', JSON.stringify(s)); localStorage.setItem('dryseason.app', JSON.stringify({ seenVersion: self.DRY_VERSION })); },
      Object.assign({}, EMPTY, { session: { v: 5, fed: false, driveAt: null, water: null, rounds: [{ id: 'a', start: Date.now() - 3600000, end: null, lastAt: Date.now() - 60000, drinks: [hein(1)], late: false }] } }));
    await a.reload();
    const b = await ctx.newPage(); await b.route('**/three.min.js', (r) => r.abort());
    await b.goto(url); await b.waitForTimeout(300);
    for (let i = 0; i < 3; i++) await b.click('#tabList .more');
    await a.waitForTimeout(300);
    await a.click('#tabList .more');
    assert.equal(await a.evaluate(() => JSON.parse(localStorage.getItem('dryseason.v1')).session.rounds[0].drinks[0].qty), 5);
    await ctx.close();
  }],
  ['a redraw keeps your place: focus stays on the same control, or the one standing in for it', async (browser, url) => {
    const saved = JSON.parse(JSON.stringify(EMPTY));
    saved.session.rounds = [{ id: 'a', start: local(20), end: null, lastAt: local(21, 59), drinks: [hein(2)], late: false }];
    saved.session.loggedAt = local(21, 59);
    saved.stash = [{ id: 's1', drink: { name: 'Corona Extra', abv: 4.5, ml: 355, share: 1 }, left: 4 }];
    const { page, errors } = await open(browser, url, saved);
    const label = () => page.evaluate(() => { const a = document.activeElement; return a === document.body ? 'lost' : a.getAttribute('aria-label') || a.textContent.trim(); });
    const press = async (sel) => { await page.focus(sel); await page.keyboard.press('Enter'); await page.waitForTimeout(60); return label(); };
    assert.equal(await press('#tabList .more'), 'One more Heineken');
    assert.equal(await press('#tabList .more'), 'One more Heineken');
    assert.match(await press('#stashRows .sr-open'), /^Open the next Corona Extra, 3 left/);
    await page.getByRole('button', { name: 'Adjust times' }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
    assert.equal(await label(), 'Done');
    await page.click('[data-go=history]');
    assert.equal(await press('#stashEdit .se-more'), 'One more Corona Extra');
    await page.click('[data-go=you]');
    const favs = await page.locator('#favList li').count();
    assert.match(await press('#favList .st-rm'), /^Remove .* from favourites$/, 'the next favourite takes its place');
    assert.equal(await page.locator('#favList li').count(), favs - 1);
    for (let i = 1; i < favs; i++) await press('#favList .st-rm');
    assert.notEqual(await label(), 'lost', 'an empty list hands over to a control nearby');
    // Tapping an empty spot really does let go
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(60);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(60);
    assert.equal(await label(), 'lost');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['the tour holds focus until it ends, then gives it back', async (browser, url) => {
    const { page, errors } = await open(browser, url, EMPTY);
    await page.focus('#settingsBtn'); await page.keyboard.press('Enter');
    await page.click('#setTour'); await page.waitForTimeout(200);
    const inTour = () => page.evaluate(() => !!document.activeElement.closest('#tour') || document.activeElement === document.body);
    const seen = new Set();
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); assert.ok(await inTour(), 'Tab ' + i); seen.add(await page.evaluate(() => document.activeElement.id)); }
    assert.ok(seen.has('tourNext') && seen.has('tourSkip'));
    for (let i = 0; i < 5; i++) await page.click('#tourNext');
    assert.equal(await page.isVisible('#tour'), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'settingsBtn');
    assert.equal(await page.evaluate(() => [...document.body.children].filter((x) => x.inert && x.id !== 'island').length), 0);
    await page.click('#qaAdd'); assert.equal(await page.isVisible('#sheet'), true, 'the page answers again');
    assert.deepEqual(errors, []);
    await page.close();
  }],
  ['an iPhone is only asked for motion access after the switch, and a no is explained', async (browser, url) => {
    for (const reply of ['granted', 'denied']) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.addInitScript((a) => { window.__asked = 0; Object.defineProperty(navigator, 'standalone', { value: true }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 }); DeviceOrientationEvent.requestPermission = () => { window.__asked++; return Promise.resolve(a); }; }, reply);
      await page.goto(url);
      await page.evaluate(() => localStorage.setItem('dryseason.app', JSON.stringify({ seenVersion: self.DRY_VERSION, toured: true })));
      await page.reload(); await page.waitForTimeout(500);
      const asked = () => page.evaluate(() => window.__asked), touch = () => page.evaluate(() => { document.getElementById('hero').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); window.dispatchEvent(new PointerEvent('pointerup')); });
      await touch(); assert.equal(await asked(), 0, 'touching the scene asks nothing');
      await page.evaluate(() => document.getElementById('settings').showModal());
      await page.locator('#tiltOn').dispatchEvent('click'); await page.waitForTimeout(150);
      assert.equal(await asked(), 1);
      assert.equal(await page.isChecked('#tiltOn'), reply === 'granted');
      assert.match(await text(page, '#toast'), reply === 'granted' ? /Tilt your phone/ : /close the app fully/);
      await page.reload(); await page.waitForTimeout(500);
      await touch(); await touch();
      assert.equal(await asked(), reply === 'granted' ? 1 : 0, 'the next opening asks again only if it is on, and once');
      await page.close();
    }
    const { page } = await open(browser, url, EMPTY);
    assert.equal(await page.evaluate(() => document.getElementById('tiltRow').hidden), true, 'no switch where no one asks');
    await page.close();
  }],
  ['the night the clocks change, last night still starts at 20:00', async (browser, url) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' });
    const page = await ctx.newPage(); await page.route('**/three.min.js', (r) => r.abort());
    await page.clock.setFixedTime(new Date('2026-11-01T15:00:00Z'));       // 10:00, eight hours after the clocks went back
    await page.goto(url);
    await page.evaluate(() => localStorage.setItem('dryseason.app', JSON.stringify({ seenVersion: self.DRY_VERSION, toured: true })));
    await page.reload(); await page.waitForTimeout(400);
    await page.click('#qaLate'); await page.getByRole('button', { name: 'Last night' }).click();
    assert.match(await text(page, '#fromVal'), /20:00$/); assert.match(await text(page, '#untilVal'), /23:00$/);
    await page.fill('#fromTime', '19:30'); await page.locator('#fromTime').blur(); await page.waitForTimeout(60);
    assert.match(await text(page, '#fromVal'), /19:30$/); assert.equal(await page.inputValue('#fromTime'), '19:30');
    await ctx.close();
  }],
  ['a small accidental zoom eases back, a real one stays', async (browser, url) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); await page.route('**/three.min.js', (r) => r.abort());
    await page.goto(url); await page.waitForTimeout(500);
    const cdp = await ctx.newCDPSession(page), scale = () => page.evaluate(() => visualViewport.scale);
    const usual = await page.getAttribute('meta[name=viewport]', 'content');
    await page.evaluate(() => new MutationObserver(() => { window.__held = true; }).observe(document.querySelector('meta[name=viewport]'), { attributes: true }));
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.08 });
    // Until it is back and zooming is free again: the hold itself lasts a moment, longer on a slow machine
    await page.waitForFunction((u) => visualViewport.scale < 1.01 && window.__held && document.querySelector('meta[name=viewport]').content === u, usual, { timeout: 15000 });
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.8 });
    await page.waitForFunction(() => visualViewport.scale > 1.7, null, { timeout: 15000 });
    await page.waitForTimeout(1200);
    assert.ok(await scale() > 1.7, 'kept at ' + await scale());
    assert.equal(await page.getAttribute('meta[name=viewport]', 'content'), usual, 'zooming stays allowed');
    await ctx.close();
  }],
  ['the 3D scene keeps its quality through a sheet, a scroll and another tab', async (browser, url) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    // A capable phone, without its work: drawing does nothing and the chip reports another name
    await page.addInitScript(() => {
      const P = WebGL2RenderingContext.prototype, get = P.getParameter;
      P.getParameter = function (n) { return n === 37446 || n === this.RENDERER ? 'Test GPU' : get.call(this, n); };
      ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'].forEach((k) => { P[k] = () => {}; });
      const sync = P.getSyncParameter;
      P.getSyncParameter = function (f, n) { return n === this.SYNC_STATUS ? this.SIGNALED : sync.call(this, f, n); };
      // Its own steady clock, 16 ms a picture, so a slow computer running this test never looks like a slow phone
      let t = 0, id = 0, due = new Map();
      performance.now = () => t;
      window.requestAnimationFrame = (f) => { due.set(++id, f); return id; };
      window.cancelAnimationFrame = (i) => due.delete(i);
      setInterval(() => { t += 16; const run = due; due = new Map(); run.forEach((f) => f(t)); }, 16);
      window.__ticks = () => t;
    });
    await page.addInitScript(() => { let S; Object.defineProperty(self, 'DryScene', { configurable: true, get: () => S, set: (v) => { const c = v.create; v.create = (...a) => (self.__scene = c(...a)); S = v; } }); });
    await page.goto(url);
    await page.evaluate(() => localStorage.setItem('dryseason.app', JSON.stringify({ seenVersion: self.DRY_VERSION, toured: true })));
    await page.reload(); await page.waitForFunction(() => self.__scene, null, { polling: 100 });
    const tier = () => page.evaluate(() => self.__scene.tier);
    const frames = async (n) => { const to = await page.evaluate((k) => self.__ticks() + k * 16, n); await page.waitForFunction((x) => self.__ticks() >= x, to, { polling: 50 }); };
    await frames(60);
    const t0 = await tier(); assert.ok(t0 > 0, 'starts above the simplest version');
    await page.evaluate(() => document.getElementById('settings').showModal()); await frames(60);
    await page.evaluate(() => document.getElementById('settings').close()); await frames(40);
    assert.equal(await tier(), t0, 'after a sheet');
    const go = (t) => page.evaluate((x) => document.querySelector('[data-go=' + x + ']').click(), t);
    await go('plan'); await frames(60); await go('tonight'); await frames(40);
    assert.equal(await tier(), t0, 'after another tab');
    await page.close();
  }]
];

(async () => {
  const port = await freePort();
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', ROOT], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  // Software WebGL, so the 3D hero runs in headless Chromium too
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let failed = 0;
  try {
    // ONLY=<words> runs just the scenarios whose name contains them
    // PART=2/3 runs the second third of them, so three terminals can share the work
    const [part, of] = (process.env.PART || '1/1').split('/').map(Number);
    for (const [name, fn] of checks.filter(([n], i) => (!process.env.ONLY || n.includes(process.env.ONLY)) && i % of === part - 1)) {
      try { await fn(browser, `http://127.0.0.1:${port}/`); console.log('ok   ' + name); }
      catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); }
      // A check that fails stops before its own page.close(). Close whatever it left open, so a left-over page
      // never keeps drawing the 3D scene in the background and slows every check after it.
      finally { await Promise.all(browser.contexts().map((c) => c.close().catch(() => {}))); }
    }
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(failed ? `late_check: ${failed} failed` : 'late_check: ok');
  process.exit(failed ? 1 : 0);
})();
