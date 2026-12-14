import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');

test('income is a primary destination while activity stays visible and quick add stays in the top bar',()=>{
 const app=read('app/book/budget-app.tsx'),css=read('app/book/quick-add.css'),globalCss=read('app/globals.css');
 assert.match(app,/\{ id: "income", label: "Income"/);
 assert.match(app,/\{ id: "activity", label: "Activity"/);
 assert.match(app,/\{pages\.map\(phoneNav\)\}/);
 assert.match(app,/<div className="account-control">\s*\{launchSpend\(true\)\}/);
 assert.match(app,/quick-add-mobile/);
 assert.match(app,/Income and balance/);
 assert.match(app,/balanceProfile\(budget\)/);
 assert.match(css,/@media \(max-width: 1024px\)[\s\S]*\.product-topbar \.quick-add-mobile\s*\{\s*display: inline-flex/);
 assert.match(css,/grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
 assert.match(globalCss,/@media print[\s\S]*\.product-topbar,[^{]*\{\s*display: none/);
});

test('income page renders balance semantics and explicit audited actions',()=>{
 const page=read('app/book/income-page.tsx');
 for(const text of ['editNotesBaseline.current === draft.notes ? editing.notes','Full balance profile','Received income','Expected income','Approved budget','Allocated budget','Paid expenditure','Cash position','Projected position','Budget room','Income stream','Add income','Mark received','Remove','addIncome','editIncome','advanceIncome','removeIncome'])assert.ok(page.includes(text),text);
 assert.match(page,/Cash position = received income − paid expenditure/);
 assert.match(page,/value: number \| null/);
 assert.match(page,/value === null \? 'Not set' : money\(value\)/);
 assert.match(page,/setDraft\(current => \(\{ \.\.\.current, status: 'received' \}\)\)/);
 assert.doesNotMatch(page,/editExpense|advanceExpense|removeExpense/);
});

test('statement money-in requires an explicit income choice and summaries do not mix cash directions',()=>{
 const ui=read('app/book/statement-import.tsx'),model=read('app/book/statement-model.mjs');
 assert.match(ui,/Count as received income/);
 assert.match(ui,/aria-pressed=\{selected\.decision === "income"\}/);
 assert.match(ui,/decision: selected\.direction === "in" \? selected\.decision : "new"/);
 assert.match(ui,/if \(!added && !matched && !partial && !linked\) return null/);
 assert.match(ui,/r\.decision !== "link" && r\.decision !== "income"/);
 assert.match(model,/r\.direction === "in" && r\.decision !== "income"/);
 assert.match(model,/kind: r\.direction === "in" \? "income" : r\.decision/);
});
