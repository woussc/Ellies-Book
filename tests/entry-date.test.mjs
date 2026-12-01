import assert from 'node:assert/strict';
import test from 'node:test';
import { blankBudget } from '../app/book/model.mjs';
import { changeLibrary, emptyLibrary, LIBRARY_KEY, serializeLibrary } from '../app/book/library-model.mjs';

test('Add entry refreshes its date after viewing-period dates change', {skip: !process.env.BASE_URL}, async () => {
  const {chromium} = await import('playwright');
  const browser = await chromium.launch({headless:true});
  try {
    for (const mode of ['Household','Just me','Team']) {
      const context = await browser.newContext({viewport:{width:390,height:844}});
      await context.clock.install({time:new Date('2026-01-01T12:00:00Z')});
      const project = { ...blankBudget(mode), name: `${mode} date check`, created: true, total: 1000,
        period: "2026-01", startDate: "2026-01-01", endDate: "2026-01-31" };
      const markdown = serializeLibrary(changeLibrary(emptyLibrary(), { type: "book", name: project.name, project }));
      await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [LIBRARY_KEY, markdown]);
      const page = await context.newPage();
      const click = name => page.getByRole('button',{name,exact:true}).click();
      const nav = async name => {
        await page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
        await page.waitForFunction(() => document.activeElement?.tagName === 'H1');
      };
      await page.goto(process.env.BASE_URL);
      await nav('Entries');
      assert.equal(await page.locator('.spending-form').count(),0,'Entries opens on the list');
      await click('Add entry');
      const date = page.getByLabel('Date',{exact:true});
      assert.equal(await date.inputValue(),'2026-01-01');
      await nav('Board');
      await click('More');
      await click('Open budget details');
      await click('Budget settings');
      await page.waitForFunction(() => document.activeElement?.tagName === 'H1');
      await page.getByLabel('Start date',{exact:true}).fill('2026-01-12');
      await click('Save budget details');
      await nav('Entries');
      await click('Add entry');
      assert.equal(await date.inputValue(),'2026-01-12',mode);
      await page.getByLabel('What’s it for?',{exact:true}).fill('In-period entry');
      await page.getByLabel('Spending amount',{exact:true}).fill('12');
      if (mode === 'Household' && process.env.ENTRY_DATE_SCREENSHOT) {
        await date.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.ENTRY_DATE_SCREENSHOT});
      }
      await click('Save entry');
      await page.getByText('In-period entry saved as paid.',{exact:true}).waitFor();
      console.log(`${mode}: default 2026-01-01 → 2026-01-12; Save entry succeeded`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
