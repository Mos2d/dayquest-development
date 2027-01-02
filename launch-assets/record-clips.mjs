#!/usr/bin/env node
/**
 * DayQuest Launch Asset Screen Recording Script
 * Uses the globally installed `playwright-cli` binary (headless Chromium) with
 * isolated fictional demo data in localStorage.
 *
 * Output clips saved to: launch-assets/recordings/*.webm
 * Run: node launch-assets/record-clips.mjs
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const demoState = JSON.parse(fs.readFileSync(path.resolve('launch-assets/demo-data.json'), 'utf8'));
const APP_URL = process.env.DAYQUEST_URL || 'http://localhost:3000/';

function pw(...args) {
  return execFileSync('playwright-cli', args, {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
}

function findRef(txt, re, afterDialog = false) {
  let seenDialog = !afterDialog;
  for (const line of txt.split('\n')) {
    if (afterDialog && /dialog /.test(line)) seenDialog = true;
    if (seenDialog && re.test(line)) {
      const m = line.match(/\[ref=([a-z0-9]+)\]/i);
      if (m) return m[1];
    }
  }
  return null;
}

const seedDemo = () => {
  pw('eval', `() => { localStorage.clear(); localStorage.setItem('dayquest_state_v1', ${JSON.stringify(JSON.stringify(demoState))}); document.documentElement.classList.remove('dark'); }`);
  pw('reload');
  execFileSync('sleep', ['1.0']);
};

try {
  pw('open', APP_URL);
  pw('resize', '390', '844');

  // 1. add-task.webm
  seedDemo();
  pw('video-start', 'launch-assets/recordings/add-task.webm');
  execFileSync('sleep', ['0.5']);
  let snap = pw('snapshot');
  pw('click', findRef(snap, /button "Add task"/));
  execFileSync('sleep', ['0.6']);
  snap = pw('snapshot');
  const titleRef = findRef(snap, /textbox/i, true);
  if (titleRef) {
    pw('fill', titleRef, 'Prepare biology flashcard deck');
    execFileSync('sleep', ['0.7']);
    const saveRef = findRef(snap, /button "Add task"|button "Save"|button "Create task"/i, true);
    if (saveRef) {
      pw('click', saveRef);
      execFileSync('sleep', ['0.9']);
    }
  }
  pw('video-stop');
  console.log('Recorded launch-assets/recordings/add-task.webm');

  // 2. ai-plan-day.webm
  seedDemo();
  pw('video-start', 'launch-assets/recordings/ai-plan-day.webm');
  execFileSync('sleep', ['0.5']);
  snap = pw('snapshot');
  pw('click', findRef(snap, /button "Open AI assistant"/));
  execFileSync('sleep', ['0.6']);
  snap = pw('snapshot');
  const aiBox = findRef(snap, /textbox/i, true);
  if (aiBox) {
    pw('fill', aiBox, 'Plan my study, Quran, groceries, and evening rest.');
    execFileSync('sleep', ['0.7']);
  }
  const rulesBtn = findRef(snap, /Rules-based planner/i, true);
  if (rulesBtn) {
    pw('click', rulesBtn);
    execFileSync('sleep', ['1.4']);
  }
  pw('video-stop');
  console.log('Recorded launch-assets/recordings/ai-plan-day.webm');

  // 3. complete-task-xp.webm
  seedDemo();
  pw('video-start', 'launch-assets/recordings/complete-task-xp.webm');
  execFileSync('sleep', ['0.6']);
  snap = pw('snapshot');
  const compBtn = findRef(snap, /Complete "Buy groceries for the week"/);
  if (compBtn) {
    pw('click', compBtn);
    execFileSync('sleep', ['2.0']);
  }
  pw('video-stop');
  console.log('Recorded launch-assets/recordings/complete-task-xp.webm');

  // 4. focus-session.webm
  seedDemo();
  pw('video-start', 'launch-assets/recordings/focus-session.webm');
  execFileSync('sleep', ['0.5']);
  snap = pw('snapshot');
  const focusBtn = findRef(snap, /Open focus timer/);
  if (focusBtn) {
    pw('click', focusBtn);
    execFileSync('sleep', ['0.7']);
    snap = pw('snapshot');
    const startBtn = findRef(snap, /button "Start"/, true);
    if (startBtn) {
      pw('click', startBtn);
      execFileSync('sleep', ['2.8']);
    }
  }
  pw('video-stop');
  console.log('Recorded launch-assets/recordings/focus-session.webm');
} finally {
  try { pw('close'); } catch {}
}
