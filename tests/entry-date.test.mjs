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
      // The bottom bar has Today, + and Plan. The entries list, once the Insights tab, has no link on Today now.
      // It opens from the + hold menu (Income); Filters > All then lists every entry. 'Insights' below means that list.
      const bar = page.getByRole('navigation',{name:'Main',exact:true});
      const nav = async name => {
        if (name === 'Insights') {
          await bar.getByRole('button',{name:'Today',exact:true}).click();
          await bar.getByRole('button',{name:'Add a spend',exact:true}).click({button:'right'});
          await page.getByRole('menuitem',{name:'Income',exact:true}).click();
          await page.getByRole('button',{name:'Filters',exact:true}).click();
          await page.getByRole('group',{name:'Entry type',exact:true}).getByRole('button',{name:'All',exact:true}).click();
          await page.getByRole('button',{name:'Filters',exact:true}).click();
          await page.locator('#main h1').first().focus();
        } else await bar.getByRole('button',{name,exact:true}).click();
        await page.waitForFunction(() => document.activeElement?.tagName === 'H1');
      };
      await page.goto(process.env.BASE_URL, { waitUntil: 'networkidle' });
      await nav('Insights');
      assert.equal(await page.locator('.spending-form').count(),0,'Insights opens on the list');
      const form = page.locator('.spending-form');
      const openEntry = async () => {
        await click('Add entry');
        await form.waitFor();
        await page.waitForFunction(() => {
          const sheet = document.querySelector('.spending-form');
          return Boolean(sheet && sheet.contains(document.activeElement));
        });
      };
      await openEntry();
      const date = form.getByLabel('Date',{exact:true});
      assert.equal(await date.inputValue(),'2026-01-01');
      await nav('Plan');
      await click('Edit budget');
      const editor = page.getByRole('dialog', { name: 'Edit budget' });
      await editor.waitFor();
      await editor.getByLabel('Start date',{exact:true}).fill('2026-01-12');
      await editor.getByRole('button',{name:'Save budget details',exact:true}).click();
      await editor.waitFor({ state: 'hidden' });
      await nav('Insights');
      await openEntry();
      assert.equal(await date.inputValue(),'2026-01-12',mode);
      await form.getByLabel('What’s it for?',{exact:true}).fill('In-period entry');
      await form.getByLabel('Spending amount',{exact:true}).fill('12');
      assert.equal(await form.getByLabel('What’s it for?',{exact:true}).inputValue(), 'In-period entry');
      if (mode === 'Household' && process.env.ENTRY_DATE_SCREENSHOT) {
        await date.scrollIntoViewIfNeeded();
        await page.screenshot({path:process.env.ENTRY_DATE_SCREENSHOT});
      }
      await form.getByRole('button',{name:'Save entry',exact:true}).click();
      await page.locator('.entries-notice').getByText('In-period entry saved as paid.',{exact:true}).waitFor();
      console.log(`${mode}: default 2026-01-01 → 2026-01-12; Save entry succeeded`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
