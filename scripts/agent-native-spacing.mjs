import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { blankBudget, editExpense, money } from "../app/book/model.mjs";
import { activeBudget, changeLibrary, emptyLibrary, parseLibrary, serializeLibrary } from "../app/book/library-model.mjs";
import { stageDraft, stageNativeDraft } from "../app/book/draft-queue-model.mjs";
import { validateAndNormalizeAgentProposal } from "../app/book/agent-proposal-model.mjs";
import { approveDrafts, reviewDrafts } from "../app/book/draft-queue-model.mjs";

const modes = [
  {name:"Household", slug:"household", book:"Chen family", project:"December at home", actor:"Maya", people:["Leo"], income:"Household salaries", categories:["Home & bills","Everyday","Family plans"], bill:"Internet installation", receipt:"Corner Hardware", amount:620, proposal:"Shelf deposit"},
  {name:"Just me", slug:"solo", book:"Personal book", project:"Freelance December", actor:"", people:[], income:"Client payments", categories:["Studio costs","Everyday","Learning"], bill:"Laptop repair", receipt:"Print shop", amount:310, proposal:"Course deposit"},
  {name:"Team", slug:"team", book:"Northline Studio", project:"Winter campaign", actor:"Nina", people:["Omar","Jules"], income:"Client retainer", categories:["Production","Travel","Design"], bill:"Sound crew invoice", receipt:"Proof prints", amount:1800, proposal:"Set build deposit"},
];
const widths = [[320,700],[390,844],[430,932],[768,1024],[1440,900]];
const date = "2026-12-14";
function fixture(mode,layer) {
  const categories = mode.categories.map((name,i)=>({id:`group-${i}`,name,amount:1200+i*500,owner:mode.people[i] ?? "",glCode:""}));
  const project = {
    ...blankBudget(mode.name, {id:`audit-${mode.slug}`}), name:mode.project, created:true, budgetSet:true, total:7400, period:"2026-12",
    startDate:"2026-12-01",endDate:"2026-12-31", categories,
    expenses:[{id:"EX0042",categoryId:categories[0].id,description:mode.bill,amount:mode.amount,status:"committed",history:["committed"],date}],
    incomeEntries:[{id:"IN0001",description:mode.income,amount:6100,date,status:"received",history:["received"]}],
  };
  let library=changeLibrary(emptyLibrary(),{type:"profile",name:mode.actor});
  library=changeLibrary(library,{type:"book",name:mode.book,project});
  for (const [i,name] of mode.people.entries()) library=changeLibrary(library,{type:"member",bookId:library.books[0].id,name,role:i?"Viewer":"Editor"});
  const values=new Map();
  const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  const budget=activeBudget(library);
  if (layer==="stage2") {
    const capture = input => stageNativeDraft(storage,library,{version:1,id:crypto.randomUUID(),projectId:budget.id,period:budget.period,...input});
    capture({kind:"share",format:"pdf",name:"Market receipt.pdf"});
    capture({kind:"log-spend",description:"Coffee",cents:1200,date});
    capture({kind:"part-payment",description:mode.bill,entryId:"EX0042",openCents:mode.amount*100,cents:2500,date});
    values.set("ellies-book:library:v1.md",serializeLibrary(library));
    return [...values];
  }
  if(layer==="board"||layer==="connect"){
    const addApproved=(input,actor)=>{
      const draft=stageDraft(storage,library,input);
      library=approveDrafts(library,storage,reviewDrafts(library,storage,[draft.id]),[draft.id],actor);
    };
    addApproved({kind:"receipt",entry:{description:mode.receipt,amount:42.8,date,status:"paid",categoryId:categories[1].id},evidence:[{kind:"receipt",id:"receipt-audit"}]},mode.people[0]||"You");
    addApproved({kind:"agent",proposal:validateAndNormalizeAgentProposal(activeBudget(library),{id:"AP0031",provider:"Anthropic",model:"Sonnet 4.5",
      inputHash:"approved-audit-fixture",operations:[{type:"createPlannedExpense",description:mode.proposal,amount:90,date,categoryId:categories[2].id}]})},mode.people[1]||mode.actor||"You");
  }
  stageDraft(storage,library,{kind:"receipt",entry:{description:mode.receipt,amount:42.8,date,status:"paid",categoryId:categories[1].id}});
  stageDraft(storage,library,{kind:"agent",proposal:validateAndNormalizeAgentProposal(budget,{id:"AP0032",provider:"Anthropic",model:"Sonnet 4.5",
    inputHash:"audit-fixture",operations:[{type:"createPlannedExpense",description:mode.proposal,amount:90,date,categoryName:categories[2].name.toUpperCase()}]})});
  values.set("ellies-book:library:v1.md",serializeLibrary(library));
  return [...values];
}

export async function auditAgentNative() {
  const base = process.env.BASE_URL ?? "http://localhost:3000/";
  const out = process.env.SPACING_OUT ?? "artifacts/agent-native";
  const layer = process.env.FENU_LAYER ?? "capture";
  await mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  const rows=[];
  try {
    for (const mode of modes) for (const [width,height] of widths) {
      const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce"});
      const page=await context.newPage(), errors=[];
      page.on("pageerror",error=>errors.push(error.message));
      await context.addInitScript(values=>{for(const [key,value] of values) if(localStorage.getItem(key)===null) localStorage.setItem(key,value);},fixture(mode,layer));
      await page.goto(base);
      const button = name => page.getByRole("button",{name,exact:true});
      await button("More tools").waitFor();
      async function snap(state, selector) {
        await page.locator(selector).waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const active=["pay","pay-review"].includes(state)?"Insights":state==="activity"?null:"Today";
        const nav=page.locator('.product-topbar nav:visible, .mobile-nav:visible');
        assert.deepEqual(await nav.locator('[aria-current="page"]').allTextContents(),active?[active]:[],`${state}: selected workspace tab`);
        const navPaint=await page.locator('.product-topbar .brand, .product-topbar nav:visible .nav-item, .mobile-nav:visible button:not(.quick-add-launch)').evaluateAll(nodes=>nodes.map(node=>{
          const style=getComputedStyle(node);
          return [style.borderTopColor,style.boxShadow,style.backgroundColor,node.getAttribute("aria-current")];
        }));
        assert.ok(navPaint.every(([border,shadow,background,current])=>border==="rgba(0, 0, 0, 0)"&&shadow==="none"&&background===(current?"rgb(232, 237, 227)":"rgba(0, 0, 0, 0)")),`${state}: shared flat navigation paint`);
        const data=await page.locator(selector).evaluate(root=>{
          const visible=element=>{
            const rect=element.getBoundingClientRect();
            return rect.height>0&&rect.width>0&&element.checkVisibility();
          };
          const elements=[...root.querySelectorAll("button, input:not([type=hidden]), select, textarea")].filter(visible);
          const small=elements.filter(element=>element.getBoundingClientRect().height<43.5).map(element=>element.innerText||element.getAttribute("aria-label")||element.tagName);
          const cards=".folio-grid-node, .board-budget-income > .board-card-content, .board-income-summary, .capture-dialog, .capture-draft, .capture-batch, .quick-look-provenance, .connect-card, .ai-connect, .activity-timeline";
          const spilled=[...elements,...root.querySelectorAll("a[href], summary")].filter(visible).flatMap(control=>{
            const inner=control.getBoundingClientRect();
            for(let card=control.parentElement?.closest(cards);card;card=card.parentElement?.closest(cards)){
              const outer=card.getBoundingClientRect();
              const scrolling=/^(auto|scroll)$/.test(getComputedStyle(card).overflowY);
              const bottom=scrolling ? outer.top+Math.max(outer.height,card.scrollHeight)-card.scrollTop : outer.bottom;
              if(inner.left<outer.left-1||inner.right>outer.right+1||inner.top<outer.top-card.scrollTop-1||inner.bottom>bottom+1)
                return [control.getAttribute("aria-label")||control.textContent.trim().replace(/\s+/g," ").slice(0,80)||control.tagName];
            }
            return [];
          });
          const wrapped=[],walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),range=document.createRange();
          for(let node; (node=walker.nextNode());){
            for(const match of node.textContent.matchAll(/-?\$\d[\d,.]*/g)){
              if(!visible(node.parentElement))continue;
              range.setStart(node,match.index);
              range.setEnd(node,match.index+match[0].length);
              const lines=new Set([...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0).map(rect=>Math.round(rect.top)));
              if(lines.size>1)wrapped.push(match[0]);
            }
          }
          return {overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth,root.scrollWidth-root.clientWidth),small,spilled,wrapped};
        });
        const boardShot=state==="board"&&layer==="board";
        const screenshot=(state==="connect-local-mcp"?width===390:width===390||width===1440||boardShot&&width===320&&mode.slug==="household") ? join(out,`${state}-${mode.slug}-${width}.png`) : null;
        if (screenshot) await page.screenshot({path:screenshot,animations:"disabled",fullPage:boardShot||layer==="stage2"});
        rows.push({state,mode:mode.name,width,...data,errors:[...errors],screenshot});
      }
      if (layer === "capture") {
        await snap("board", ".project-garden");
        await button("More tools").click();
        await button("Capture").click();
        if(width===1440){
          const panel=page.locator(".capture-panel");
          assert.equal(await panel.evaluate(node=>node.matches(":modal")),false,"Desktop Capture is in the workspace, not a modal");
          assert.equal((await panel.boundingBox()).width,1232,"Capture matches the approved desktop panel width");
          assert.equal(await page.locator(".project-garden").isVisible(),false,"Capture replaces the Board content");
        }
        await snap("capture", ".capture-dialog");
        await button("Close").click();
        await button("More tools").click();
        await page.getByRole("button",{name:/To check 2/}).click();
        await snap("to-check", ".capture-queue");
        if(width===390){
          const batch=await button("Approve both").boundingBox();
          const nav=await page.locator(".mobile-nav").boundingBox();
          assert.equal(await page.evaluate(()=>scrollY),0,"To check starts without scrolling");
          assert.ok(batch.y>=0 && batch.y+batch.height<=nav.y,`${mode.name}: batch approval ends at ${batch.y+batch.height}; navigation starts at ${nav.y}`);
        }
      } else if (layer === "stage2") {
        const stored = () => page.evaluate(() => localStorage.getItem("ellies-book:library:v1.md"));
        const before = await stored();
        await button("More tools").click();
        await button("To check 3").click();
        const queue = page.getByRole("region",{name:"To check"});
        await queue.getByText("Share to TabCheck · PDF",{exact:true}).waitFor();
        await queue.getByText("Siri · Log spend",{exact:true}).waitFor();
        await queue.getByText("Siri · Record part payment",{exact:true}).waitFor();
        await snap("stage2-to-check", ".capture-queue");
        const cards = queue.locator(".capture-native-draft");
        const first = await cards.nth(0).boundingBox();
        if (width === 390) {
          const second = await cards.nth(1).boundingBox();
          assert.equal(second.y - first.y - first.height, 16, `${mode.name}: mockup card gap`);
          const subtitle = queue.getByText("3 drafts · Nothing here is in your ledger.",{exact:true});
          const lines = await subtitle.evaluate(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getClientRects().length;
          });
          assert.equal(lines, 2, `${mode.name}: To check subtitle wraps to two lines`);
        }
        if (width === 1440) {
          assert.equal(first.width, 733, `${mode.name}: mockup card width`);
          assert.equal(first.x, (await queue.getByRole("heading",{name:"To check",exact:true}).boundingBox()).x,
            `${mode.name}: cards align with the heading`);
        }
        const payment = queue.locator(".capture-native-draft").filter({has:page.getByRole("heading",{name:mode.bill,exact:true})});
        assert.equal(await payment.getByRole("button",{name:"Approve item",exact:true}).count(),0);
        await payment.getByRole("button",{name:"Proposed change",exact:true}).click();
        await payment.getByRole("button",{name:"Approve item",exact:true}).waitFor();
        await payment.getByText(`Record ${money(25)} against ${money(mode.amount)} open. No money will be sent.`,{exact:true}).waitFor();
        await snap("stage2-payment-review", ".capture-queue");
        assert.equal(await stored(),before,"Reviewing a native intake must not change the ledger");
        if (width === 390) {
          await queue.getByRole("button",{name:"Source details",exact:true}).click();
          await queue.getByText("Saved as a source. You can add an entry separately in TabCheck.",{exact:true}).waitFor();
          const library = parseLibrary(before), open = mode.amount - 10;
          const changed = editExpense(activeBudget(library),"EX0042",{amount:open});
          await page.evaluate(value => localStorage.setItem("ellies-book:library:v1.md",value),
            serializeLibrary(changeLibrary(library,{type:"update",project:changed})));
          await page.reload();
          await button("More tools").click();
        await button("To check 3").click();
          await payment.getByRole("button",{name:"Proposed change",exact:true}).click();
          await payment.getByText("The open bill changed after the draft was created.",{exact:true}).waitFor();
          await payment.getByText(`Drafted payment: ${money(25)}. Currently open: ${money(open)}. No money will be sent.`,{exact:true}).waitFor();
          assert.equal(await payment.getByRole("button",{name:"Approve item",exact:true}).count(),0);
        }
      } else if (layer === "pay-part") {
        await page.locator(".product-topbar:visible, .mobile-nav:visible").getByRole("button",{name:"Insights",exact:true}).first().click();
        await button(`Pay part of ${mode.bill}`).click();
        const panel=page.locator(".pay-part-sheet");
        if(width===1440) assert.equal((await panel.boundingBox()).width,1232,"Pay part matches the approved desktop panel width");
        if(width===390){
          const header=await page.locator(".product-topbar").boundingBox();
          const sheet=await panel.boundingBox();
          assert.ok(Math.abs(sheet.y-header.y-header.height-24)<1,"Phone Pay part starts 24px below the header");
        }
        await page.getByLabel("Payment amount").fill("200.01");
        await snap("pay", ".pay-part-sheet");
        await button("Review payment").click();
        if(width===1440) assert.equal((await panel.boundingBox()).width,1232,"Payment review keeps the same panel width");
        await snap("pay-review", ".pay-part-sheet");
      } else if (layer === "board") {
        await snap("board", ".project-garden");
        const recordedRows=page.locator(".board-category-records > .board-category-row:has(> div.board-category-amount)");
        assert.equal(await recordedRows.count(),3,"Board renders each recorded fixture entry");
        for(const [description,stage] of [[mode.bill,"Committed"],[mode.receipt,"Paid"],[mode.proposal,"Planned"]]){
          const row=recordedRows.filter({has:page.getByText(description,{exact:true})});
          const pill=row.locator(`.signal-stage.signal-${stage.toLowerCase()}:visible`);
          assert.deepEqual(await pill.allTextContents(),[stage],`${description} shows its own stage pill`);
          assert.equal(await pill.locator("svg").count(),1);
          assert.equal(await row.getByRole("button",{name:`Pay part of ${description}`,exact:true}).count(),stage==="Paid"?0:1);
        }
        const heading=page.locator(".folio-project-heading");
        await heading.getByRole("button",{name:"Capture",exact:true}).waitFor();
        await heading.getByRole("button",{name:"To check 2"}).waitFor();
        assert.equal(await heading.getByRole("button").count(),2,"Only capture and review sit in the title row");
        const budgetValue=page.locator(".board-budget-income .board-card-content .board-main-value .money");
        const incomeValue=page.locator(".board-income-summary .board-main-value .money");
        const font=locator=>locator.evaluate(node=>[getComputedStyle(node).fontSize,getComputedStyle(node).fontFamily]);
        assert.deepEqual(await font(budgetValue),await font(incomeValue),"Budget and Income use the same amount typography");
        assert.match((await font(budgetValue))[1],/PlexMono/);
        await page.getByText("Claude draft · To check",{exact:true}).waitFor();
        if(width===1440){
          const budget=await page.locator(".board-budget-income > .board-card-content").boundingBox();
          const income=await page.getByRole("region",{name:"Income and members"}).boundingBox();
          const records=await page.locator(".board-category-row").evaluateAll(rows=>rows.map(row=>({
            name:row.querySelector(".board-category-source strong").getBoundingClientRect().top,
            amount:row.querySelector(".money").getBoundingClientRect().top,
            divider:row.getBoundingClientRect().top,
          })));
          assert.ok(records.length>0 && records.every(({name,amount,divider})=>Math.abs(name-amount)<1 && amount-divider>=8),"Category names and amounts share the top line below the divider");
          const allocationGaps=await page.locator(".board-allocation + .board-category-records > .board-category-row:first-child").evaluateAll(rows=>rows.map(row=>
            row.getBoundingClientRect().top-row.parentElement.previousElementSibling.getBoundingClientRect().bottom));
          assert.ok(allocationGaps.length>0 && allocationGaps.every(gap=>gap>=8),"The divider has at least 8px of space below Allocation");
          assert.ok(budget.x+budget.width<income.x && Math.abs(budget.y-income.y)<2,"Budget and Income are side by side");
          assert.equal(await page.locator(".board-income-band").evaluate(node=>getComputedStyle(node).backgroundColor),"rgba(0, 0, 0, 0)","No shared shell behind the peer cards");
        }
        await page.locator(".folio-preview").filter({hasText:mode.receipt}).click();
        await page.getByRole("region",{name:"Record history"}).getByText("Evidence",{exact:true}).waitFor();
        if(width<=430){
          const dialog=await page.locator(".quick-look-provenance").boundingBox();
          const nav=await page.locator(".mobile-nav").boundingBox();
          assert.ok(dialog.y+dialog.height<=nav.y,"Quick Look leaves the mobile navigation visible");
          assert.equal(await page.locator(".mobile-nav [aria-current=page]").innerText(),"Today");
        }
        await snap("quick-look", ".quick-look-provenance");
        await page.locator(".quick-look-provenance").getByRole("button", {name:"Close",exact:true}).click();
        await recordedRows.filter({has:page.getByText(mode.proposal,{exact:true})}).locator(".folio-preview").click();
        await page.getByRole("region", {name:"Record history"}).getByText(/Anthropic · Sonnet 4\.5/).waitFor();
        await snap("quick-look-agent-source", ".quick-look-provenance");
      } else if (layer === "connect") {
        await button("Open your profile").click();
        await button("AI services").click();
        await page.getByRole("heading",{name:"AI services"}).waitFor();
        await snap("connect", ".ai-services-page");
        await page.getByRole("button", { name: "Back to Settings", exact: true }).click();
        await page.locator(".profile-labs > summary").click();
        await page.getByRole("heading",{name:"Desktop LAN MCP"}).waitFor();
        await page.locator(".labs-mcp").evaluate(node=>node.scrollIntoView({block:"center"}));
        await snap("connect-local-mcp", ".labs-mcp");
        await button("Open your profile").click();
        await page.locator("#main").getByRole("button",{name:"Activity",exact:true}).click();
        const trail=page.getByRole("region",{name:"Audit trail"});
        await trail.getByText("Not approved",{exact:true}).waitFor();
        await trail.getByText(/Anthropic · Sonnet 4\.5 · AP0031/).waitFor();
        await snap("activity", ".activity-page");
      }
      await context.close();
    }
  } finally {
    await browser.close();
    await writeFile(join(out,"spacing.json"),JSON.stringify(rows,null,2));
  }
  const overflow=rows.filter(row=>row.overflow>1).length;
  const small=rows.reduce((sum,row)=>sum+row.small.length,0);
  const errors=rows.reduce((sum,row)=>sum+row.errors.length,0);
  const wrapped=rows.reduce((sum,row)=>sum+row.wrapped.length,0);
  const spilled=rows.reduce((sum,row)=>sum+row.spilled.length,0);
  for(const row of rows)if(row.wrapped.length||row.spilled.length)console.error(`${row.state} / ${row.mode} / ${row.width}: wrapped [${row.wrapped.join(", ")}]; spilled [${row.spilled.join(", ")}]`);
  console.log(`${rows.length} viewport checks: ${overflow} horizontal overflows, ${small} tap-size misses, ${errors} browser exceptions, ${wrapped} wrapped money figures, ${spilled} controls outside cards`);
  if (overflow||small||errors||wrapped||spilled) process.exitCode=1;
}
