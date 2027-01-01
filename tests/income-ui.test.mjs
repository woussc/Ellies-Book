import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');

test('Insights contains Income and Quick Add sits between Plan and Insights on mobile',()=>{
 const app=read('app/book/budget-app.tsx'),css=read('app/book/quick-add.css'),globalCss=read('app/globals.css');
 assert.doesNotMatch(app,/\{ id: "(income|books)", label:/);
 assert.match(app,/\{ id: "plan", label: "Plan"/);
 assert.doesNotMatch(app,/\{ id: "activity", label: "Activity"/);
 assert.match(app,/<nav className="mobile-nav"[^>]*>[\s\S]*\{phoneNav\(pages\[0\]\)\}[\s\S]*\{phoneNav\(pages\[1\]\)\}[\s\S]*\{launchSpend\(true\)[^}]*\}[\s\S]*\{phoneNav\(pages\[2\]\)\}/);
 assert.match(app,/\["All", "Spent", "Income"\]/);
 assert.match(app,/<IncomePage[^\n]*hidden=\{entriesSegment === "Spent"\}/);
 assert.doesNotMatch(app,/go\(['"]statement['"]\)/);
 assert.match(app,/quick-add-mobile/);
 assert.match(app,/Income and balance/);
 assert.match(app,/balanceProfile\(budget\)/);
 assert.match(css,/\.mobile-nav \.quick-add-mobile\s*\{[^}]*translateY\(-9px\)/);
 assert.match(css,/grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
 assert.match(globalCss,/@media print[\s\S]*\.product-topbar,[^{]*\{\s*display: none/);
});

test('Quick Add has no stage or income control, and income is still logged from Insights',()=>{
 const app=read('app/book/budget-app.tsx'),sheet=read('app/book/quick-add-sheet.tsx'),page=read('app/book/income-page.tsx');
 assert.doesNotMatch(sheet,/useState<"Spend" \| "Income">/);
 assert.doesNotMatch(sheet,/aria-label="(?:Stage|Income stage|Record type)"/);
 assert.doesNotMatch(sheet,/onSaveIncome|setIncomeStatus|setStatus/);
 assert.doesNotMatch(app,/commitQuickIncome|onSaveIncome/);
 assert.match(sheet,/aria-label="Capture instead"/);
 assert.match(sheet,/\["receipt", "statement", "paste"\]/);
 assert.match(sheet,/Add a spend/);
 assert.match(page,/Add income/);
 assert.match(page,/addIncome\(budget, input\)/);
 assert.match(app,/<IncomePage/);
 assert.match(app,/<StatementImport[^\n]*onStage=\{request => stageCapture/);
});

test('Today and Plan use the approved navigation controls',()=>{
 const app=read('app/book/budget-app.tsx'),heading=read('app/book/board-heading.tsx'),css=read('app/book/workspace-navigation.css');
 assert.match(app,/const launchSpend[^\n]*<Icon name="add"/);
 assert.match(app,/add: <path d="M12 5v14M5 12h14"/);
 assert.match(heading,/className="board-period-short">\{shortPeriod\}/);
 assert.match(heading,/board-heading-compact/);
 assert.match(read('app/book/board-hero.css'),/\.board-capture-actions \{[^}]*display: contents/);
 assert.match(app,/className="plan-stream-row"[^\n]*setStreamEdit/);
 assert.match(css,/\.plan-stream-row \{[^}]*border: 0;[^}]*border-top: 1px/);
});

test('Workspace headings keep the saved period label for undated projects',()=>{
 const app=read('app/book/budget-app.tsx');
 assert.match(app,/const periodLabel = budget\.startDate \? budgetMonth\(budget\) : budget\.period/);
 assert.match(app,/const shortPeriodLabel = budget\.startDate[\s\S]*?: budget\.period/);
 assert.match(app,/period=\{periodLabel\} shortPeriod=\{shortPeriodLabel\}/);
 assert.match(app,/\$\{budget\.name\} · \$\{periodLabel\} · USD/);
 assert.match(app,/const periodControls = \(budget\.created&&page==="plan"&&<PeriodSwitcher/);
 assert.match(app,/"Plan",\s*budget\.name,\s*periodControls,/);
 assert.doesNotMatch(read('app/book/tabcheck-today.tsx'),/periodControls/);
});

test('Staging Quick Add capture releases its receipt before another capture can start',()=>{
 const app=read('app/book/budget-app.tsx');
 assert.match(app,/async function stageCapture[\s\S]*?await book\.captureDraft[^\n]*\n[\s\S]*?if \(showQueue\) \{\s*setCaptureReceipt\(undefined\);\s*setCapture\("queue"\);/);
});

test('The project switcher selects the example with the library key',()=>{
 const switcher=read('app/book/project-switcher.tsx');
 assert.match(switcher,/projectRow\(example, "example"\)/);
 assert.match(switcher,/onClick=\{\(\) => onSelect\(selection\)\}/);
 assert.match(switcher,/<small>\{projectDates\(project\)\}<\/small>/);
});

test('Entry segment controls filter views without resetting the spend or unmounting the income draft',()=>{
 const app=read('app/book/budget-app.tsx');
 assert.match(app,/aria-pressed=\{entriesSegment === segment\} onClick=\{\(\) => setEntriesSegment\(segment\)\}/);
 assert.match(app,/<IncomePage[^\n]*hidden=\{entriesSegment === "Spent"\}/);
 assert.match(read('app/book/income-page.tsx'),/<div hidden=\{hidden\}>/);
});

test('Statement destination guidance points to the Today project switcher',()=>{
 assert.doesNotMatch(read('app/book/auto-sort.tsx'),/CSV, PDF or screenshots/);
 const statement=read('app/book/statement-import.tsx');
 assert.match(statement,/choose another project from the project name on Today/);
 assert.doesNotMatch(statement,/open it in Books first/);
});

test('Insights summarizes income, while the report retains cash position and projection',()=>{
 const page=read('app/book/income-page.tsx');
 for(const text of ['editNotesBaseline.current === draft.notes ? editing.notes','Add income','Mark received','Remove','addIncome','editIncome','advanceIncome','removeIncome'])assert.ok(page.includes(text),text);
 assert.match(page,/className="income-summary"[\s\S]*money\(balance\.receivedIncome\)[\s\S]*money\(balance\.expectedIncome\)/);
 assert.doesNotMatch(page,/Full balance profile|AI assist/);
 const app=read('app/book/budget-app.tsx');
 assert.match(app,/Cash position[\s\S]*balance\.cashPosition/);
 assert.match(app,/Projected position[\s\S]*balance\.projectedPosition/);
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
