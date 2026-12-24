// Measure decision-click journeys against a running production build. This is
// evidence tooling rather than a CI assertion: write the JSON artifact and
// compare it with the saved baseline before changing navigation or filtering.
//
// BASE_URL         running app URL (default http://localhost:3000/)
// UX_JOURNEY_OUT   JSON output path (default artifacts/ux-journeys.json)

import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {exampleBudget} from '../app/book/model.mjs';
import {activeBudget,changeLibrary,emptyLibrary,parseLibrary,serializeLibrary} from '../app/book/library-model.mjs';

const baseUrl=process.env.BASE_URL??'http://localhost:3000/';
const out=process.env.UX_JOURNEY_OUT??'artifacts/ux-journeys.json';
const budget=exampleBudget();
let library=changeLibrary(emptyLibrary(),{type:'book',name:'Household book',project:budget});
library={...library,profile:{name:'Shuai'}};
const fixture=serializeLibrary(library);

async function visibleButtonCount(page){return page.locator('main button:visible').count();}
async function runJourney(browser,name,fn){
 const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
 await context.addInitScript(value=>{
  localStorage.setItem('ellies-book:library:v1.md',value);
  localStorage.setItem('ellies-book:ai-profiles:v1',JSON.stringify([{id:'audit-claude',name:'Anthropic',kind:'anthropic-compatible',endpoint:'https://provider.example',model:'Sonnet',visionEnabled:true}]));
  sessionStorage.setItem('ellies-book:ai-provider-key:audit-claude','fixture-not-a-secret');
 },fixture);
 const page=await context.newPage();
 await page.route('https://provider.example/**',async route=>{
  const body=route.request().postDataJSON();
  const vision=body.messages.some(message=>Array.isArray(message.content));
  const value=vision ? {vendor:'Audit receipt',date:budget.startDate,total:42.80,currency:'USD',confidence:0.95} :
   {operations:[{type:'createPlannedExpense',description:'Audit agent draft',amount:90,date:budget.startDate,categoryId:budget.categories[0].id}]};
  await route.fulfill({json:{content:[{type:'text',text:JSON.stringify(value)}]}});
 });
 await page.goto(baseUrl,{waitUntil:'networkidle'});
 await page.waitForSelector('.category-grid-node',{timeout:10000});
 const result={name,clicks:0,tabSwitches:0,status:'pass'};
 const click=async(locator,{tab=false}={})=>{await locator.click();result.clicks++;if(tab)result.tabSwitches++;};
 try{
  Object.assign(result,await fn({page,click})??{});
  result.visibleButtonsEnd=await visibleButtonCount(page);
 }catch(error){
  result.status='fail';result.error=error instanceof Error?error.message:String(error);result.visibleButtonsEnd=await visibleButtonCount(page).catch(()=>null);
 }
 await context.close();
 return result;
}
const browser=await chromium.launch({headless:true});
const journeys=[];
journeys.push(await runJourney(browser,'quick-add-paid-spend',async({page,click})=>{
 await click(page.getByRole('button',{name:/add a spend/i}).first());
 await page.waitForSelector('.quick-add-dialog');
 for(const key of ['1','2','.','5','0'])await page.locator('.quick-add-key',{hasText:key}).first().click();
 await click(page.locator('.quick-add-save'));
 await page.waitForSelector('.quick-add-snackbar',{timeout:5000});
}));
journeys.push(await runJourney(browser,'detailed-entry-form',async({page,click})=>{
 await click(page.getByRole('button',{name:'Insights',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:'Add entry',exact:true}));
 await page.waitForSelector('.spending-form');
}));
journeys.push(await runJourney(browser,'advance-planned',async({page,click})=>{
 await click(page.getByRole('button',{name:'Plan',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:'Mark as committed',exact:true}).first());
 await page.waitForTimeout(400);
}));
journeys.push(await runJourney(browser,'edit-entry-open',async({page,click})=>{
 await click(page.getByRole('button',{name:'Insights',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:/Edit Internet bill/i}));
 await page.waitForSelector('.spending-form');
}));
journeys.push(await runJourney(browser,'export-audit-markdown',async({page,click})=>{
 await click(page.getByRole('button',{name:'More',exact:true}).first());
 const downloadPromise=page.waitForEvent('download',{timeout:5000});
 await click(page.getByRole('button',{name:'Export audit',exact:true}));
 const download=await downloadPromise;
 return {downloaded:download.suggestedFilename()};
}));
journeys.push(await runJourney(browser,'add-expected-income',async({page,click})=>{
 await click(page.getByRole('button',{name:'Insights',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:/^Filters/}).first());
 await click(page.getByRole('button',{name:'Income',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:'Add income',exact:true}).first());
 await page.getByPlaceholder('e.g. Employer or client').fill('Client');
 await page.getByPlaceholder('e.g. November salary').fill('December invoice');
 await page.getByLabel('Income amount').fill('800');
 await page.getByPlaceholder('e.g. Salary or freelance').fill('Freelance');
 // Expected is the default status; selecting it again is not a decision click.
 await click(page.getByRole('button',{name:'Add income',exact:true}).last());
 await page.waitForSelector('text=December invoice',{timeout:5000});
}));
journeys.push(await runJourney(browser,'balance-profile-from-board',async({page,click})=>{
 await click(page.getByRole('navigation',{name:'Main navigation',exact:true}).getByRole('button',{name:'Insights',exact:true}),{tab:true});
 await click(page.getByRole('button',{name:/^Filters/}).first());
 await click(page.getByRole('button',{name:'Income',exact:true}));
 await click(page.getByRole('button',{name:'Full balance',exact:true}));
 await page.getByRole('dialog',{name:'Full balance',exact:true}).waitFor();
 return {profile:'visible'};
}));
journeys.push(await runJourney(browser,'switch-period-open',async({page,click})=>{
 await click(page.getByRole('navigation',{name:'Main navigation',exact:true}).getByRole('button',{name:'Plan',exact:true}),{tab:true});
 await click(page.locator('.page-heading').getByRole('button',{name:/^Viewing period:/}));
 await click(page.getByRole('dialog',{name:'Viewing period',exact:true}).getByRole('button',{name:/^Start next period/}));
 await page.locator('.page-heading').getByRole('button',{name:'Viewing period: December 2026',exact:true}).waitFor();
}));
async function ledgerCount(page) {
 return activeBudget(parseLibrary(await page.evaluate(()=>localStorage.getItem('ellies-book:library:v1.md')))).expenses.length;
}
journeys.push(await runJourney(browser,'capture-pasted-text-corrections',async({page,click})=>{
 const field=name=>page.getByLabel(name,{exact:true});
 await click(page.getByRole('button',{name:'More tools',exact:true}));
 await click(page.getByRole('button',{name:'Capture',exact:true}));
 await click(page.getByRole('button',{name:/^Pasted text/}));
 const text=page.getByRole('textbox',{name:'Invoice or payment text',exact:true});
 await text.pressSequentially('Paper $42.80');
 assert.equal(await field('Description').inputValue(),'Paper $42.80');
 assert.equal(await field('Amount').inputValue(),'42.80');
 await text.fill('Corrected invoice\n$65.37\n2026-12-18');
 assert.equal(await field('Description').inputValue(),'Corrected invoice');
 assert.equal(await field('Amount').inputValue(),'65.37');
 assert.equal(await field('Date').inputValue(),'2026-12-18');
 await field('Description').fill('My label');
 await field('Date').fill('2026-12-19');
 await text.fill('Replaced invoice\n$18.50\n2026-12-20');
 assert.equal(await field('Description').inputValue(),'My label');
 assert.equal(await field('Date').inputValue(),'2026-12-19');
 assert.equal(await field('Amount').inputValue(),'18.50');
 await text.fill('No amount');
 assert.equal(await field('Amount').inputValue(),'');
}));
journeys.push(await runJourney(browser,'capture-receipt-to-review',async({page,click})=>{
 const before=await ledgerCount(page);
 await click(page.getByRole('button',{name:'More tools',exact:true}));
 await click(page.getByRole('button',{name:'Capture',exact:true}));
 const chooser=page.waitForEvent('filechooser');
 await click(page.getByRole('button',{name:/Receipt photo Scan/}));
 await (await chooser).setFiles(new URL('../tests/fixtures/receipt-local.jpg',import.meta.url).pathname);
 await click(page.getByRole('button',{name:'Send exact scan'}));
 await click(page.getByRole('button',{name:'Review receipt draft'}));
 await page.getByRole('heading',{name:'Audit receipt',exact:true}).waitFor();
 assert.equal(await ledgerCount(page),before);
 await page.getByRole('button',{name:'View evidence'}).click();
 await page.getByRole('img',{name:'Captured receipt'}).waitFor();
 await page.getByRole('button',{name:'Approve item'}).click();
 await page.getByText('You approved one draft.').waitFor();
 assert.equal(await ledgerCount(page),before+1);
 const saved=activeBudget(parseLibrary(await page.evaluate(()=>localStorage.getItem('ellies-book:library:v1.md'))));
 assert.equal(saved.expenses.at(-1).receiptIds[0],saved.receiptData.assets.at(-1).id);
 return {target:4, provider:'intercepted'};
}));
journeys.push(await runJourney(browser,'capture-agent-to-review',async({page,click})=>{
 const before=await ledgerCount(page);
 await click(page.getByRole('button',{name:'More tools',exact:true}));
 await click(page.getByRole('button',{name:'Capture',exact:true}));
 await click(page.getByRole('button',{name:/Agent message Send/}));
 await page.getByLabel('Request',{exact:true}).fill('Draft a planned purchase');
 await click(page.getByRole('button',{name:'Review agent draft'}));
 await page.getByRole('heading',{name:'Audit agent draft',exact:true}).waitFor();
 assert.equal(await ledgerCount(page),before);
 return {target:3, provider:'intercepted'};
}));
journeys.push(await runJourney(browser,'pay-part-committed-bill',async({page,click})=>{
 const saved=async()=>activeBudget(parseLibrary(await page.evaluate(()=>localStorage.getItem('ellies-book:library:v1.md'))));
 const before=await saved(), bill=before.expenses.find(entry=>entry.status==='committed');
 await click(page.getByRole('button',{name:'Insights',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:`Pay part of ${bill.description}`,exact:true}));
 const amount=page.getByLabel('Payment amount');
 await amount.fill(String(bill.amount+1));
 await page.getByRole('button',{name:'Review payment',exact:true}).click();
 assert.equal(await amount.evaluate(input=>input.validity.rangeOverflow),true);
 assert.deepEqual((await saved()).expenses,before.expenses);
 await amount.fill('10.01');
 await click(page.getByRole('button',{name:'Review payment',exact:true}));
 await click(page.getByRole('button',{name:'Save payment',exact:true}));
 await page.getByRole('button',{name:'Undo payment',exact:true}).waitFor();
 const paid=await saved(), installment=paid.expenses.find(entry=>!before.expenses.some(previous=>previous.id===entry.id));
 assert.equal(installment.amount,10.01);
 assert.equal(installment.status,'paid');
 assert.equal(paid.expenses.find(entry=>entry.id===bill.id).amount,(Math.round(bill.amount*100)-1001)/100);
 await page.getByRole('button',{name:'Undo payment',exact:true}).click();
 await page.getByText('Payment undone. The original bill is restored.').waitFor();
 assert.deepEqual((await saved()).expenses,before.expenses);
 return {target:4};
}));
journeys.push(await runJourney(browser,'board-entry-provenance',async({page,click})=>{
 const button=page.locator('.folio-preview').first();
 await click(button);
 const record=page.getByRole('region',{name:'Record history'});
 for(const item of ['Income context','Approved budget','Category','Entry','Evidence','No approval recorded'])
  await record.getByText(item,{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Today',exact:true}).first().getAttribute('aria-current'),'page');
 return {target:2};
}));
journeys.push(await runJourney(browser,'connect-provider-setup',async({page,click})=>{
 const before=await ledgerCount(page);
 await click(page.getByRole('button',{name:'Open your profile',exact:true}));
 await click(page.getByRole('button',{name:'Connect',exact:true}));
 await page.getByText('What leaves this device',{exact:true}).waitFor();
 await page.getByText('No hosted MCP endpoint',{exact:true}).waitFor();
 await click(page.getByRole('button',{name:/^Grok xAI/}));
 assert.equal(await page.getByLabel('Endpoint',{exact:true}).inputValue(),'https://api.x.ai');
 await page.getByLabel('Model',{exact:true}).fill('grok-4');
 await page.getByLabel('Provider key',{exact:true}).fill('fixture-not-a-secret');
 await click(page.getByRole('button',{name:'Save provider',exact:true}));
 await page.getByRole('button',{name:/Grok xAI Configured/}).waitFor();
 assert.equal(await ledgerCount(page),before);
 return {target:3};
}));
await browser.close();
const artifact={at:new Date().toISOString(),baseUrl,results:journeys};
await mkdir(out.split('/').slice(0,-1).join('/')||'.',{recursive:true});
await writeFile(out,JSON.stringify(artifact,null,2));
console.log(JSON.stringify(artifact,null,2));
if(journeys.some(j=>j.status!=='pass'))process.exitCode=1;
