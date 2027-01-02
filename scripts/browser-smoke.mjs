import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const fixture = JSON.parse(await readFile('launch-assets/demo-data.json', 'utf8'));
fixture.tasks.push({
  ...fixture.tasks.find(task => task.id === 'lt_groceries'),
  id: 'demo_private_grocery_move', title: 'Buy groceries', visibility: 'private',
  dueDate: '2027-01-03', startTime: '', endTime: '', recurrence: 'none', subtasks: [],
});
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;
let browser;

try {
  browser = await chromium.launch();
  for (const [width, theme, reducedMotion] of [
    [320, 'light', 'reduce'], [390, 'dark', 'no-preference'],
    [768, 'light', 'no-preference'], [1280, 'dark', 'reduce'],
  ]) {
    const mobile = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: 800 },
      colorScheme: theme,
      reducedMotion,
      hasTouch: mobile,
      serviceWorkers: 'block',
    });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.addInitScript(({ state, theme }) => {
      localStorage.setItem('dayquest_state_v1', JSON.stringify({
        ...state, preferences: { ...state.preferences, theme },
      }));
    }, { state: fixture, theme });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(origin);
    const nav = page.getByRole('navigation', { name: mobile ? 'Mobile navigation' : 'Main navigation' });
    const activate = locator => mobile ? locator.tap() : locator.click();
    await nav.waitFor();
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, theme === 'dark');
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), theme === 'dark');

    for (const name of ['Tasks', 'Calendar', 'Goals', 'Family', 'Today']) {
      await activate(nav.getByRole('button', { name, exact: true }));
      assert.equal(await nav.getByRole('button', { name, exact: true }).getAttribute('aria-current'), 'page');
      assert.ok(await page.locator('.dq-fab').getAttribute('aria-label') === 'Open AI assistant');
      if (name === 'Tasks') {
        const actions = page.getByRole('button', { name: /^Actions for / }).first();
        await activate(actions);
        const panel = page.locator('[popover]:popover-open');
        assert.ok(await panel.getByRole('button', { name: 'Duplicate' }).isVisible());
        assert.ok(await panel.getByRole('button', { name: 'Delete' }).isVisible());
        await page.keyboard.press('Escape');
        await panel.waitFor({ state: 'hidden' });
      }
      if (name === 'Calendar') {
        await activate(page.getByRole('button', { name: /^month$/i }));
        const date = page.getByRole('button', { name: /, \d+ tasks?$/ }).first();
        assert.ok(await date.isVisible());
        assert.ok(await date.locator('..').evaluate(grid => grid.scrollWidth <= grid.clientWidth), `Month grid overflows at ${width}px`);
        await activate(date);
      }
      if (name === 'Family') {
        const summary = page.getByText('Manage membership', { exact: true });
        await activate(summary);
        const details = summary.locator('..');
        assert.equal(await details.evaluate(el => el.open), true);
        assert.equal(await details.evaluate(el => parseFloat(getComputedStyle(el, '::details-content').transitionDuration) > 0.01), reducedMotion === 'no-preference');
        await activate(summary);
        assert.equal(await details.evaluate(el => el.open), false);
        await activate(page.getByRole('button', { name: 'New challenge', exact: true }));
        const challenge = page.getByRole('dialog', { name: 'New family challenge' });
        assert.equal(await challenge.getByLabel('Points target').inputValue(), '');
        assert.equal(await challenge.getByLabel('Final reward (optional)').inputValue(), '');
        await challenge.getByLabel('Measure').selectOption('task_count');
        assert.ok(await challenge.getByLabel('Tasks target').isVisible());
        await challenge.getByLabel('Challenge name').fill('Demo garden challenge');
        await challenge.getByLabel('Tasks target').fill('20');
        await activate(challenge.getByText('Add a checkpoint (optional)', { exact: true }));
        await challenge.getByLabel('Progress at checkpoint (tasks)').fill('12');
        await challenge.getByLabel('Checkpoint reward').fill('Pick a garden game');
        await activate(challenge.getByRole('button', { name: 'Launch', exact: true }));
        await challenge.waitFor({ state: 'hidden' });
        const card = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Demo garden challenge' }) });
        assert.ok(await card.getByText('Pick a garden game', { exact: false }).isVisible());
        await activate(card.getByRole('button', { name: 'Edit challenge Demo garden challenge' }));
        const edit = page.getByRole('dialog', { name: 'Edit family challenge' });
        assert.ok(await edit.getByLabel('Tasks target').isDisabled());
        await edit.getByLabel('Challenge name').fill('Demo garden team');
        await activate(edit.getByRole('button', { name: 'Save changes' }));
        await edit.waitFor({ state: 'hidden' });
        assert.ok(await page.getByRole('heading', { name: 'Demo garden team' }).isVisible());
      }
      assert.ok(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth), `${name} overflows at ${width}px`);
    }

    const add = page.getByRole('button', { name: 'Add task', exact: true });
    await activate(add);
    const editor = page.getByRole('dialog', { name: 'Add task' });
    const title = editor.getByLabel('What do you need to do?');
    assert.ok(await title.evaluate(el => el === el.ownerDocument.activeElement));
    await activate(editor.getByRole('button', { name: 'Find a time', exact: true }));
    await editor.getByLabel('How many minutes do you need?').waitFor({ state: 'visible' });
    await activate(editor.getByRole('button', { name: 'Fixed time', exact: true }));
    await editor.getByLabel('Start time', { exact: true }).waitFor({ state: 'visible' });
    assert.ok(await editor.getByLabel('How many minutes do you need?').isDisabled());
    await activate(editor.getByRole('button', { name: 'Anytime', exact: true }));
    assert.ok(await editor.getByLabel('Start time', { exact: true }).isDisabled());
    assert.equal(await editor.getByLabel('Priority').isVisible(), false);
    await activate(editor.getByText(/Task details/));
    await editor.getByLabel('Priority').waitFor({ state: 'visible' });
    assert.equal(await editor.getByText('Save to Inbox', { exact: true }).count(), 0);
    assert.equal(await editor.getByText('Only me (no Points)', { exact: true }).count(), 0);
    await editor.getByRole('checkbox', { name: /Measurable progress/ }).check();
    await editor.locator('#prog-tgt').waitFor({ state: 'visible' });
    await editor.getByRole('checkbox', { name: /Measurable progress/ }).uncheck();
    const share = editor.getByRole('checkbox', { name: 'Shared with family', exact: true });
    await share.check();
    await share.uncheck();
    assert.equal(await share.count(), 1);
    assert.ok(await editor.evaluate(el => {
      const body = el.querySelector('.dq-task-form-body');
      const footer = el.querySelector('.dq-task-form-footer');
      body.scrollTop = 0;
      const top = footer.getBoundingClientRect().top;
      body.scrollTop = body.scrollHeight;
      return body.scrollTop > 0 && Math.abs(footer.getBoundingClientRect().top - top) < 1 &&
        body.getBoundingClientRect().bottom <= footer.getBoundingClientRect().top + 1;
    }), 'Form scrolls independently from its action footer');
    const priority = editor.getByLabel('Priority');
    assert.equal(await priority.evaluate(el => getComputedStyle(el).alignItems), 'center');
    assert.ok(await editor.evaluate(el => {
      const minutes = el.querySelector('#task-duration').getBoundingClientRect();
      const points = el.querySelector('#task-xp').getBoundingClientRect();
      return Math.abs(minutes.y - points.y) < 2 && minutes.right < points.left;
    }), 'Minutes and Points share a row');
    await title.fill('Water the demo garden');
    await activate(editor.getByRole('button', { name: 'Add task', exact: true }));
    await editor.waitFor({ state: 'hidden' });
    assert.ok(await add.evaluate(el => el === el.ownerDocument.activeElement));
    await activate(page.getByRole('button', { name: "Today's tasks", exact: true }));
    assert.equal(await nav.getByRole('button', { name: 'Tasks', exact: true }).getAttribute('aria-current'), 'page');
    await activate(nav.getByRole('button', { name: 'Today', exact: true }));
    const taskSection = page.getByRole('region', { name: "Today's tasks" });
    await activate(taskSection.getByRole('button', { name: 'Schedule "Water the demo garden"' }));
    const schedule = page.getByRole('dialog', { name: 'Edit task' });
    await schedule.getByRole('button', { name: 'Find a time', exact: true, pressed: true }).waitFor();
    await activate(schedule.getByRole('button', { name: 'Fixed time', exact: true }));
    await schedule.getByLabel('Start time', { exact: true }).fill('23:30');
    await activate(schedule.getByRole('button', { name: 'Save changes', exact: true }));
    await schedule.waitFor({ state: 'hidden' });
    assert.ok(await page.getByRole('region', { name: "Today's schedule" }).getByRole('button', { name: 'Water the demo garden', exact: true }).isVisible());
    await activate(page.getByRole('button', { name: 'Complete "Water the demo garden"' }));
    await activate(taskSection.getByRole('button', { name: /Completed \(/ }));
    await taskSection.getByRole('button', { name: 'Mark "Water the demo garden" incomplete' }).waitFor({ state: 'visible' });

    const assistant = mobile
      ? page.getByRole('banner').getByRole('button', { name: 'Open AI assistant', exact: true })
      : page.getByRole('button', { name: 'Assistant', exact: true });
    await activate(assistant);
    const dialog = page.getByRole('dialog', { name: 'DayQuest Assistant' });
    assert.ok(await dialog.evaluate(el => el.contains(el.ownerDocument.activeElement)));
    const duration = await dialog.evaluate(el => Math.max(...getComputedStyle(el).transitionDuration.split(',').map(value => parseFloat(value))));
    assert.equal(duration > 0.01, reducedMotion === 'no-preference');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await assistant.evaluate(el => el === el.ownerDocument.activeElement));
    const editHabit = page.getByRole('button', { name: /^Edit habit / }).first();
    await activate(editHabit);
    const habit = page.getByRole('dialog', { name: 'Edit habit' });
    await habit.getByLabel('Habit name').fill('Demo morning routine');
    await habit.getByLabel('Daily target').fill('9');
    await activate(habit.getByText('Rest days, streaks & Points', { exact: true }));
    await habit.getByLabel('Grace days').waitFor({ state: 'visible' });
    await activate(habit.getByRole('button', { name: 'Save changes' }));
    await habit.waitFor({ state: 'hidden' });
    assert.ok(await page.getByRole('button', { name: 'Edit habit Demo morning routine' }).isVisible());
    await activate(page.getByRole('button', { name: 'Daily habits', exact: true }));
    assert.equal(await page.getByRole('tab', { name: /^Recurring Habits/ }).getAttribute('aria-selected'), 'true');
    await activate(nav.getByRole('button', { name: 'Today', exact: true }));
    await activate(page.getByRole('button', { name: "Today's schedule", exact: true }));
    assert.equal(await nav.getByRole('button', { name: 'Calendar', exact: true }).getAttribute('aria-current'), 'page');
    await activate(nav.getByRole('button', { name: 'Today', exact: true }));
    await activate(page.getByRole('button', { name: mobile ? 'Open focus timer' : 'Focus timer', exact: true }));
    const timer = page.getByRole('dialog', { name: 'Focus timer' });
    await activate(timer.getByRole('button', { name: 'Custom', exact: true }));
    await timer.getByLabel('Focus (m)', { exact: true }).waitFor({ state: 'visible' });
    assert.ok(await timer.getByLabel('Break (m)', { exact: true }).isVisible());
    assert.equal(await timer.getByLabel('Long (m)', { exact: true }).count(), 0);
    await page.keyboard.press('Escape');
    await timer.waitFor({ state: 'hidden' });
    const plannerTrigger = page.getByRole('button', { name: 'Plan my day', exact: true });
    await activate(plannerTrigger);
    const planner = page.getByRole('dialog', { name: 'Plan my day' });
    assert.ok(await planner.evaluate(el => el.classList.contains('dq-dialog') && el.open));
    await page.keyboard.press('Escape');
    await planner.waitFor({ state: 'hidden' });
    assert.ok(await plannerTrigger.evaluate(el => el === el.ownerDocument.activeElement));
    await page.clock.setFixedTime(new Date(2027, 0, 2, 12));
    await activate(page.locator('.dq-fab'));
    const draftAssistant = page.getByRole('dialog', { name: 'DayQuest Assistant' });
    const send = async text => {
      await draftAssistant.getByRole('textbox', { name: 'Ask the assistant' }).fill(text);
      await activate(draftAssistant.getByRole('button', { name: 'Send', exact: true }));
    };
    for (const prompt of ['Create a family grocery list', 'Edit my study task']) {
      await send(prompt);
      await draftAssistant.getByText(/can’t make that change yet/).last().waitFor();
      assert.equal(await page.getByRole('dialog', { name: 'Add task' }).count(), 0);
    }
    await send('What do I have tomorrow?');
    await draftAssistant.getByText(/You have .*tomorrow/).waitFor();
    assert.equal(await page.getByRole('dialog', { name: 'Add task' }).count(), 0);
    await send('Hello there');
    await draftAssistant.getByText(/In demo mode, I can draft tasks/).waitFor();
    await send('create a study session at 5pm on wednesday, thursday, and friday');
    const draftEditor = page.getByRole('dialog', { name: 'Add task' });
    for (const [index, day] of ['06', '07', '08'].entries()) {
      await draftEditor.getByText('Change ' + (index + 1) + ' of 3', { exact: true }).waitFor();
      assert.equal(await draftEditor.getByLabel('What do you need to do?').inputValue(), 'Study session');
      assert.equal(await draftEditor.getByLabel('Date', { exact: true }).inputValue(), '2027-01-' + day);
      assert.equal(await draftEditor.getByLabel('Start time').inputValue(), '17:00');
      await activate(draftEditor.getByRole('button', { name: 'Next', exact: true }));
    }
    const finalReview = page.getByRole('dialog', { name: 'Apply changes' });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks
      .filter(task => task.title === 'Study session').length), 0);
    await activate(finalReview.getByRole('button', { name: 'Apply 3 changes' }));
    await draftEditor.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks.filter(task => task.title === 'Study session').length === 3);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks
      .filter(task => task.title === 'Study session').map(task => [task.dueDate, task.startTime]).sort());
    assert.deepEqual(saved, ['06', '07', '08'].map(day => ['2027-01-' + day, '17:00']));
    const openAssistant = () => activate(page.locator('.dq-fab'));
    await openAssistant();
    await send('Delete task "Study session"');
    await draftAssistant.getByText(/More than one private task matches/).waitFor();
    await send('Move task "Study session" on 2027-01-06 to 2027-01-10 at 6pm');
    const edit = page.getByRole('dialog', { name: 'Edit task' });
    assert.equal(await edit.getByLabel('Date', { exact: true }).inputValue(), '2027-01-10');
    assert.equal(await edit.getByLabel('Start time').inputValue(), '18:00');
    await edit.getByLabel('What do you need to do?').fill('Review notes');
    await activate(edit.getByRole('button', { name: 'Save changes' }));
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks.some(task =>
      task.title === 'Review notes' && task.dueDate === '2027-01-10' && task.startTime === '18:00'));
    await openAssistant();
    await send('move the grocery task to today early at like 6am');
    assert.equal(await edit.getByLabel('What do you need to do?').inputValue(), 'Buy groceries');
    assert.equal(await edit.getByLabel('Date', { exact: true }).inputValue(), '2027-01-02');
    assert.equal(await edit.getByLabel('Start time').inputValue(), '06:00');
    await activate(edit.getByRole('button', { name: 'Save changes' }));
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks.some(task =>
      task.id === 'demo_private_grocery_move' && task.dueDate === '2027-01-02' && task.startTime === '06:00'));
    await openAssistant();
    await send('move the biology exam to today at 5am');
    assert.equal(await edit.getByLabel('What do you need to do?').inputValue(), 'Biology midterm exam');
    assert.equal(await edit.getByLabel('Date', { exact: true }).inputValue(), '2027-01-02');
    assert.equal(await edit.getByLabel('Start time').inputValue(), '05:00');
    await activate(edit.getByRole('button', { name: 'Cancel', exact: true }));
    await openAssistant();
    await send('Delete task "Review notes"');
    const deletion = page.getByRole('dialog', { name: 'Confirm task deletion' });
    await activate(deletion.getByRole('button', { name: 'Cancel' }));
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks.some(task => task.title === 'Review notes')));
    await openAssistant();
    await send('Delete task "Review notes"');
    await activate(deletion.getByRole('button', { name: 'Delete task', exact: true }));
    await page.waitForFunction(() => !JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks.some(task => task.title === 'Review notes'));
    await openAssistant();
    await send('Create a new list called "Assistant reading"');
    const newList = page.getByRole('dialog', { name: 'New list' });
    assert.equal(await newList.getByLabel('List name').inputValue(), 'Assistant reading');
    await activate(newList.getByRole('button', { name: 'Create list' }));
    await page.getByRole('region', { name: 'Personal lists' }).getByRole('button', { name: /^Assistant reading/ }).waitFor();
    await activate(page.locator('.dq-fab'));
    await send('Create a task to read on 2027-02-30; create a task to call Alex tomorrow');
    await draftAssistant.getByText(/What valid date should I use/).waitFor();
    await send('2027-02-28');
    await activate(draftAssistant.getByRole('button', { name: 'Review changes' }));
    assert.equal(await draftEditor.getByLabel('Date', { exact: true }).inputValue(), '2027-02-28');
    await activate(draftEditor.getByRole('button', { name: 'Skip', exact: true }));
    assert.equal(await draftEditor.getByLabel('What do you need to do?').inputValue(), 'Call Alex');
    await activate(draftEditor.getByRole('button', { name: 'Back', exact: true }));
    await draftEditor.getByText('Change 1 of 2', { exact: true }).waitFor();
    await activate(draftEditor.getByRole('button', { name: 'Cancel', exact: true }));
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('dayquest_state_v1')).tasks
      .some(task => task.title === 'Call Alex')), false);
    await activate(nav.getByRole('button', { name: 'Lists & notes', exact: true }));
    await page.getByLabel('New list name').fill('Demo reading list');
    await activate(page.getByRole('button', { name: 'Add list', exact: true }));
    await activate(page.getByRole('region', { name: 'Personal lists' }).getByRole('button', { name: /^Demo reading list/ }));
    await page.getByLabel('List title').fill('Demo library list');
    await page.getByLabel('New list entry').fill('Read chapter one');
    await activate(page.getByRole('button', { name: 'Add entry', exact: true }));
    await activate(page.getByRole('checkbox', { name: 'Entry Read chapter one done' }));
    assert.equal(await page.getByLabel('Status for Read chapter one').inputValue(), 'done');
    assert.equal(await page.getByLabel('List title').inputValue(), 'Demo library list');
    await context.close();
    console.log(`Browser smoke passed: ${width}px, ${theme}, motion: ${reducedMotion}`);
  }
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
