#!/usr/bin/env node
/**
 * DayQuest Launch Asset Capture Script
 * Uses the globally installed `playwright-cli` binary (headless Chromium) with
 * isolated fictional demo data in localStorage — never touches production DB
 * or existing user accounts.
 *
 * Output viewport: 390 x 844 CSS pixels @ 3x deviceScaleFactor (1170 x 2532 PNG)
 * Run: node launch-assets/capture-screenshots.mjs
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const demoPath = path.resolve('launch-assets/demo-data.json');
const demoState = JSON.parse(fs.readFileSync(demoPath, 'utf8'));
const demoStateNoFamily = {
  ...demoState,
  profile: { ...demoState.profile, familyId: '' },
  family: null,
};

const APP_URL = process.env.DAYQUEST_URL || 'http://localhost:3000/';

function pw(...args) {
  return execFileSync('playwright-cli', args, {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
}

function clean(out) {
  return out.split('### Ran Playwright code')[0].trim();
}

const batch = process.argv[2] || 'all';

const runBatch1 = `async (page) => {
  const demo = ${JSON.stringify(demoState)};
  const browser = page.context().browser();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const p = await ctx.newPage();
  const loadState = async (stateObj) => {
    await p.goto(${JSON.stringify(APP_URL)}, { waitUntil: 'domcontentloaded' });
    await p.evaluate((st) => {
      localStorage.clear();
      localStorage.setItem('dayquest_state_v1', JSON.stringify(st));
      document.documentElement.classList.remove('dark');
    }, stateObj);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForSelector('h1', { timeout: 15000 });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(350);
  };
  const nav = (label) => p.locator('nav[aria-label="Mobile navigation"]').getByRole('button', { name: label }).click();

  await loadState(demo);
  await p.screenshot({ path: 'launch-assets/screenshots/today.png' });

  await p.evaluate(() => document.documentElement.classList.add('dark'));
  await p.waitForTimeout(180);
  await p.screenshot({ path: 'launch-assets/states/today-dark.png' });
  await p.evaluate(() => document.documentElement.classList.remove('dark'));
  await p.waitForTimeout(150);

  await p.getByRole('button', { name: 'Add task' }).click();
  await p.waitForTimeout(220);
  await p.getByRole('dialog', { name: 'Add task' }).getByLabel('What do you need to do?').fill('Prepare biology flashcard deck');
  await p.waitForTimeout(120);
  await p.screenshot({ path: 'launch-assets/screenshots/task-add.png' });
  await p.getByRole('button', { name: 'Close task dialog' }).click();
  await p.waitForTimeout(150);

  await p.getByRole('button', { name: 'Open AI assistant' }).click();
  await p.waitForTimeout(220);
  await p.getByLabel('Ask the assistant').fill('I have a biology exam this week, want to memorize 2 pages of Quran, buy groceries, study with focus, and play video games in the evening.');
  await p.waitForTimeout(120);
  await p.screenshot({ path: 'launch-assets/screenshots/ai-assistant.png' });

  await p.getByRole('button', { name: /Rules-based planner/i }).click();
  await p.waitForTimeout(350);
  const dlg = p.getByRole('dialog', { name: 'Plan my day' });
  await dlg.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await p.waitForTimeout(200);
  await p.screenshot({ path: 'launch-assets/screenshots/ai-plan.png' });
  await dlg.getByRole('button', { name: 'Cancel', exact: true }).click();
  await p.waitForTimeout(150);

  await nav('Calendar');
  await p.waitForTimeout(300);
  await p.screenshot({ path: 'launch-assets/screenshots/calendar.png' });

  await nav('Goals');
  await p.waitForTimeout(300);
  await p.screenshot({ path: 'launch-assets/screenshots/goals.png' });
  await p.screenshot({ path: 'launch-assets/screenshots/progress-before.png' });

  await ctx.close();
  return 'BATCH1_OK';
}`;

const runBatch2 = `async (page) => {
  const demo = ${JSON.stringify(demoState)};
  const demoNoFam = ${JSON.stringify(demoStateNoFamily)};
  const browser = page.context().browser();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const p = await ctx.newPage();
  const loadState = async (stateObj) => {
    await p.goto(${JSON.stringify(APP_URL)}, { waitUntil: 'domcontentloaded' });
    await p.evaluate((st) => {
      localStorage.clear();
      localStorage.setItem('dayquest_state_v1', JSON.stringify(st));
      document.documentElement.classList.remove('dark');
    }, stateObj);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForSelector('h1', { timeout: 15000 });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(350);
  };
  const nav = (label) => p.locator('nav[aria-label="Mobile navigation"]').getByRole('button', { name: label }).click();

  // Progress after (Read Deep Work + Halfway mark milestone reached)
  await loadState(demo);
  await nav('Goals');
  await p.waitForTimeout(250);
  const incBtn = p.getByRole('button', { name: 'Increase progress on "Read Deep Work (300 pages)"' });
  await incBtn.click();
  await incBtn.click();
  await incBtn.click();
  const bookCard = p.locator('article', { hasText: 'Read Deep Work' }).first();
  await bookCard.getByRole('button', { name: /Halfway mark/i }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'launch-assets/screenshots/progress-after.png' });

  // Focus timer (ready & running)
  await loadState(demo);
  await p.getByRole('button', { name: 'Open focus timer' }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'launch-assets/screenshots/focus.png' });
  await p.screenshot({ path: 'launch-assets/states/focus-ready.png' });
  await p.getByRole('dialog', { name: 'Focus timer' }).getByRole('button', { name: 'Start', exact: true }).click();
  await p.waitForTimeout(2300);
  await p.screenshot({ path: 'launch-assets/states/focus-running.png' });
  await p.getByRole('button', { name: 'Close focus timer' }).click();
  await p.waitForTimeout(150);

  // Family challenge (milestone before & after)
  await nav('Family');
  await p.waitForTimeout(250);
  const chCard = p.locator('article', { hasText: 'Race to 5,000 XP' }).first();
  await chCard.scrollIntoViewIfNeeded();
  await p.waitForTimeout(150);
  await p.screenshot({ path: 'launch-assets/screenshots/challenge.png' });
  await p.screenshot({ path: 'launch-assets/states/challenge-milestone-before.png' });
  const fulfill = chCard.getByRole('button', { name: 'Mark fulfilled' }).first();
  let fulfilledClicked = false;
  if (await fulfill.count() > 0) {
    await fulfill.click();
    fulfilledClicked = true;
    await p.waitForTimeout(250);
    await p.screenshot({ path: 'launch-assets/states/challenge-milestone-after.png' });
  }

  // Leaderboard
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.getByRole('tab', { name: 'Standings' }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'launch-assets/screenshots/leaderboard.png' });

  // Avatar picker, Badges, XP ledger
  await p.getByRole('button', { name: 'Open profile and settings' }).click();
  await p.waitForTimeout(250);
  const profDlg = p.getByRole('dialog', { name: 'Profile and settings' });
  await profDlg.evaluate((el) => { el.scrollTop = 440; });
  await p.waitForTimeout(200);
  await p.screenshot({ path: 'launch-assets/screenshots/avatar-picker.png' });

  await profDlg.evaluate((el) => { el.scrollTop = 0; });
  await p.getByRole('tab', { name: /Badges/i }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'launch-assets/screenshots/badges.png' });

  await p.getByRole('tab', { name: /XP Ledger/i }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'launch-assets/states/xp-ledger.png' });
  await p.getByRole('button', { name: 'Close profile' }).click();

  // Task completion before/after & real achievement unlock toast
  await loadState(demo);
  await p.screenshot({ path: 'launch-assets/states/task-complete-before.png' });
  await p.getByRole('button', { name: 'Complete "Buy groceries for the week"' }).first().click();
  await p.waitForTimeout(50);
  await p.screenshot({ path: 'launch-assets/states/task-complete-after.png' });
  await p.waitForTimeout(280);
  const toastTxt = (await p.locator('[role="status"]').allInnerTexts()).join(' | ');
  await p.screenshot({ path: 'launch-assets/states/achievement-unlock.png' });

  // Family join screen (isolated no-family state)
  await loadState(demoNoFam);
  await nav('Family');
  await p.waitForTimeout(250);
  const codeInput = p.locator('input[placeholder="DAYQ-2026"]');
  if (await codeInput.count() > 0) {
    await codeInput.fill('HOME-DEMO');
  }
  await p.waitForTimeout(150);
  await p.screenshot({ path: 'launch-assets/screenshots/family-join.png' });

  await ctx.close();
  return { status: 'BATCH2_OK', fulfilledClicked, toastTxt };
}`;

const runPolish = `async (page) => {
  const demo = ${JSON.stringify(demoState)};
  const browser = page.context().browser();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const p = await ctx.newPage();
  await p.goto(${JSON.stringify(APP_URL)}, { waitUntil: 'domcontentloaded' });
  await p.evaluate((st) => {
    localStorage.clear();
    localStorage.setItem('dayquest_state_v1', JSON.stringify(st));
    document.documentElement.classList.remove('dark');
  }, demo);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForSelector('h1', { timeout: 15000 });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);

  const nav = p.locator('nav[aria-label="Mobile navigation"]');
  const h1 = await p.locator('h1').first().innerText();

  // 1. calendar.png — Day view shows all colorful scheduled blocks cleanly!
  await nav.getByRole('button', { name: 'Calendar' }).click();
  await p.waitForTimeout(250);
  await p.getByRole('button', { name: 'day', exact: true }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: 'launch-assets/screenshots/calendar.png' });

  // 2. challenge.png + milestone before/after — scroll card to frame BOTH milestones & final reward cleanly
  await nav.getByRole('button', { name: 'Family' }).click();
  await p.waitForTimeout(250);
  const chCard = p.locator('article', { hasText: 'Race to 5,000 XP' }).first();
  await chCard.evaluate((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY - 68;
    window.scrollTo(0, top);
  });
  await p.waitForTimeout(200);
  await p.screenshot({ path: 'launch-assets/screenshots/challenge.png' });
  await p.screenshot({ path: 'launch-assets/states/challenge-milestone-before.png' });
  const fulfill = chCard.getByRole('button', { name: 'Mark fulfilled' }).first();
  if (await fulfill.count() > 0) {
    await fulfill.click();
    await p.waitForTimeout(250);
    await p.screenshot({ path: 'launch-assets/states/challenge-milestone-after.png' });
  }

  // 3. ai-plan.png — crisp full preview card cleanly visible without awkward half-clipped header
  await nav.getByRole('button', { name: 'Today' }).click();
  await p.waitForTimeout(200);
  await p.getByRole('button', { name: 'Open AI assistant' }).click();
  await p.waitForTimeout(200);
  await p.getByRole('button', { name: /Rules-based planner/i }).click();
  await p.waitForTimeout(300);
  const dlg = p.getByRole('dialog', { name: 'Plan my day' });
  await dlg.evaluate((el) => {
    const preview = Array.from(el.querySelectorAll('div')).find(
      (d) => d.textContent && d.textContent.includes('Select items to add to your plan:') && d.className.includes('rounded-2xl')
    );
    if (preview) {
      el.scrollTop = Math.max(0, preview.offsetTop - 20);
    }
  });
  await p.waitForTimeout(180);
  await p.screenshot({ path: 'launch-assets/screenshots/ai-plan.png' });
  await dlg.getByRole('button', { name: 'Cancel', exact: true }).click();

  await ctx.close();
  return 'POLISH_OK';
}`;

try {
  pw('open', APP_URL);
  if (batch === '1' || batch === 'all') {
    console.log(clean(pw('run-code', runBatch1)));
  }
  if (batch === '2' || batch === 'all') {
    console.log(clean(pw('run-code', runBatch2)));
  }
  if (batch === 'polish' || batch === 'all') {
    console.log(clean(pw('run-code', runPolish)));
  }
} finally {
  try { pw('close'); } catch {}
}
