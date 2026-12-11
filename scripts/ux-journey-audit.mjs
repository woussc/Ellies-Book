// Measure decision-click journeys against a running production build. This is
// evidence tooling rather than a CI assertion: write the JSON artifact and
// compare it with the saved baseline before changing navigation or filtering.
//
// BASE_URL         running app URL (default http://localhost:3000/)
// UX_JOURNEY_OUT   JSON output path (default artifacts/ux-journeys.json)

import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {exampleBudget} from '../app/book/model.mjs';
import {changeLibrary,emptyLibrary,serializeLibrary} from '../app/book/library-model.mjs';

const baseUrl=process.env.BASE_URL??'http://localhost:3000/';
const out=process.env.UX_JOURNEY_OUT??'artifacts/ux-journeys.json';
const budget=exampleBudget();
let library=changeLibrary(emptyLibrary(),{type:'book',name:'Household book',project:budget});
library={...library,profile:{name:'Shuai'}};
const fixture=serializeLibrary(library);

async function visibleButtonCount(page){return page.locator('main button:visible').count();}
async function runJourney(browser,name,fn){
 const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
 await context.addInitScript(value=>localStorage.setItem('ellies-book:library:v1.md',value),fixture);
 const page=await context.newPage();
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
 await click(page.getByRole('button',{name:'Entries',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:'Add entry',exact:true}));
 await page.waitForSelector('.spending-form');
}));
journeys.push(await runJourney(browser,'advance-planned',async({page,click})=>{
 await click(page.getByRole('button',{name:'Entries',exact:true}).first(),{tab:true});
 await click(page.getByRole('button',{name:'Mark as committed',exact:true}).first());
 await page.waitForTimeout(400);
}));
journeys.push(await runJourney(browser,'edit-entry-open',async({page,click})=>{
 await click(page.getByRole('button',{name:'Entries',exact:true}).first(),{tab:true});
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
 await click(page.getByRole('button',{name:'Income',exact:true}).first(),{tab:true});
 await page.waitForSelector('.income-metrics',{timeout:5000});
 return {profile:'visible'};
}));
journeys.push(await runJourney(browser,'switch-period-open',async({page,click})=>{
 await click(page.getByRole('button',{name:/Next period/i}).first());
 await page.waitForTimeout(400);
}));
await browser.close();
const artifact={at:new Date().toISOString(),baseUrl,results:journeys};
await mkdir(out.split('/').slice(0,-1).join('/')||'.',{recursive:true});
await writeFile(out,JSON.stringify(artifact,null,2));
console.log(JSON.stringify(artifact,null,2));
if(journeys.some(j=>j.status!=='pass'))process.exitCode=1;
