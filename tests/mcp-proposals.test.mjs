import test from 'node:test';
import assert from 'node:assert/strict';
import {exampleBudget} from '../app/book/model.mjs';
import {createMcpAdapter} from '../app/book/ai-portal.mjs';
import {createMcpRequestHandler} from '../app/book/mcp-protocol.mjs';

const storage=()=>{
 const map=new Map();
 return {map,storage:{getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)}};
};
const validOperations=[{type:'createCategory',name:'Garden',amount:60},{type:'assignAllocation',categoryName:'Garden',amount:80}];
function adapter(store){
 return createMcpAdapter(exampleBudget(),{proposalAccess:true,storage:store.storage});
}
test('proposal capability stores validated review artifacts without exposing writes or applying money',()=>{
 const store=storage(),budget=exampleBudget(),before=JSON.stringify(budget),mcp=adapter(store);
 const names=mcp.listTools().map(tool=>tool.name);
 for(const name of ['get_agent_capabilities','get_compact_book_context','list_proposals','get_proposal','create_board_proposal','create_receipt_draft'])assert.ok(names.includes(name),name);
 for(const name of ['apply_proposal','delete_book','mark_paid','mark_received'])assert.equal(names.includes(name),false,name);
 const created=mcp.callTool('create_board_proposal',{operations:validOperations,agent:'connector-test',model:'agent-v1'}).structuredContent;
 assert.equal(created.stored,true);assert.equal(created.applied,false);assert.equal(created.validation.valid,true);
 assert.equal(created.proposal.operationCount,2);assert.equal(created.proposal.reviewState,'proposed');
 const listed=mcp.callTool('list_proposals',{}).structuredContent.proposals;
 assert.equal(listed.length,1);assert.equal(listed[0].id,created.proposal.id);
 const full=mcp.callTool('get_proposal',{id:created.proposal.id}).structuredContent.proposal;
 assert.equal(full.operations.length,2);assert.equal(full.audit.at(-1).event,'mcp-proposal-received');
 assert.equal(JSON.stringify(budget),before);
});
test('read scope hides proposal tools and stdio-style proposal access is explicit',()=>{
 const readOnly=createMcpAdapter(exampleBudget());
 assert.equal(readOnly.listTools().some(tool=>tool.name==='create_board_proposal'),false);
 const request=id=>({jsonrpc:'2.0',id,method:'tools/list',params:{}});
 const readHandler=createMcpRequestHandler(()=>exampleBudget());
 assert.equal(JSON.parse(readHandler(JSON.stringify(request(1)))).result.tools.some(tool=>tool.name==='create_board_proposal'),false);
 const proposalHandler=createMcpRequestHandler(()=>exampleBudget(),undefined,{proposalAccess:true});
 assert.equal(JSON.parse(proposalHandler(JSON.stringify(request(2)))).result.tools.some(tool=>tool.name==='create_board_proposal'),true);
 assert.match(JSON.parse(proposalHandler(JSON.stringify(request(3)))).result.tools.find(tool=>tool.name==='create_board_proposal').description,/never writes/i);
});
test('MCP request storage isolates proposals even for the same project ID',()=>{
 const first=storage(),second=storage(),book=exampleBudget(),before=structuredClone(book);
 const handle=createMcpRequestHandler(()=>book,undefined,{proposalAccess:true,storage:first.storage});
 const call=(id,name,args={})=>({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}});
 const batch=[
  call(1,'create_board_proposal',{operations:validOperations}),
  call(2,'list_proposals'),
 ];
 const [created,listed]=JSON.parse(handle(JSON.stringify(batch),{storage:second.storage}));
 assert.equal(created.result.structuredContent.stored,true);
 assert.equal(created.result.structuredContent.applied,false);
 assert.equal(listed.result.structuredContent.proposals[0].id,created.result.structuredContent.proposal.id);
 assert.deepEqual(JSON.parse(handle(JSON.stringify(call(3,'list_proposals')))).result.structuredContent.proposals,[]);
 const denied=JSON.parse(handle(JSON.stringify(batch[0]),{proposalAccess:false,storage:first.storage}));
 assert.equal(denied.error.code,-32602);
 assert.equal(first.map.size,0);
 const other=JSON.parse(handle(JSON.stringify(call(4,'create_board_proposal',{operations:validOperations,agent:'default-store'}))));
 assert.equal(other.result.structuredContent.stored,true);
 assert.equal(first.map.size,1);
 assert.equal(JSON.parse(handle(JSON.stringify(call(5,'list_proposals')),{storage:second.storage})).result.structuredContent.proposals.length,1);
 assert.deepEqual(book,before);
});
test('proposal validation rejects direct paid writes oversized operations and secrets before storage',()=>{
 const store=storage(),mcp=adapter(store);
 for(const operations of [
  [{type:'deleteEntry',id:'EX0001'}],
  [{type:'createPlannedExpense',description:'x',amount:1,date:'2026-11-20',categoryId:'category-0',status:'paid'}],
  [{type:'createCategory',name:'x',apiKey:'secret'}],
  [{type:'createCategory',name:'Pets',amount:20},{type:'createPlannedExpense',description:'Food',amount:5,date:'2026-11-20',categoryId:'proposed-category-1'}],
 ]){
  const rejected=mcp.callTool('create_board_proposal',{operations}).structuredContent;
  assert.equal(rejected.validation.valid,false);assert.equal(rejected.stored,false);assert.equal(rejected.applied,false);
 }
 assert.equal(store.map.size,0);
 const large=Array.from({length:50},(_,index)=>({type:'attachNote',targetType:'project',note:`${index}${'x'.repeat(1000)}`}));
 assert.throws(()=>mcp.callTool('create_board_proposal',{operations:large}),/48 KB/);
});
test('compact context and page-bounded ledger reads measure token cost',()=>{
 const store=storage(),mcp=adapter(store);
 const context=mcp.callTool('get_compact_book_context',{contextScope:'summary'}).structuredContent;
 assert.ok(context.bytes<4000);assert.equal(context.approximateTokens,Math.ceil(context.bytes/4));
 assert.throws(()=>mcp.callTool('get_compact_book_context',{scope:'summary'}),/Unknown proposal input/);
 const many={...exampleBudget(),expenses:Array.from({length:35},(_,index)=>({...exampleBudget().expenses[0],id:`EX${index}`,description:'entry '+index}))};
 const paged=createMcpAdapter(many,{proposalAccess:true,storage:store.storage}).callTool('list_spending',{}).structuredContent;
 assert.equal(paged.returned,20);assert.equal(paged.totalMatches,35);
 assert.throws(()=>createMcpAdapter(many).callTool('list_spending',{limit:101}),/100 or fewer/);
});
test('receipt drafts are proposal-only and cannot establish payment',()=>{
 const store=storage(),mcp=adapter(store);
 const created=mcp.callTool('create_receipt_draft',{vendor:'Cafe',date:'2026-11-20',total:12.4,currency:'USD',confidence:.8,agent:'receipt-agent'}).structuredContent;
 assert.equal(created.validation.valid,true);assert.equal(created.proposal.operationTypes[0],'createReceiptExtractionDraft');
 const full=mcp.callTool('get_proposal',{id:created.proposal.id}).structuredContent.proposal;
 assert.equal(full.operations[0].paymentStatus,'unknown');
 assert.match(JSON.stringify(created),/writeToolsExposed":false/);
});

test('get_proposal hides note text when the connector token excludes notes',()=>{
 const store=storage(),book=exampleBudget();
 const writer=createMcpAdapter(book,{proposalAccess:true,notesAccess:true,storage:store.storage});
 const created=writer.callTool('create_board_proposal',{operations:[
  {type:'attachNote',targetType:'project',note:'Private rent arrangement'},
  {type:'createPlannedExpense',description:'Groceries',amount:12.4,date:'2026-11-20',categoryId:'category-1',notes:'Private receipt note'},
 ],agent:'local-ai',model:'fixture'}).structuredContent;
 assert.equal(created.stored,true);
 const id=created.proposal.id;
 const hidden=createMcpAdapter(book,{proposalAccess:true,notesAccess:false,storage:store.storage}).callTool('get_proposal',{id});
 assert.equal(hidden.structuredContent.proposal.operations[0].note,undefined);
 assert.equal(hidden.structuredContent.proposal.operations[1].notes,undefined);
 assert.equal(JSON.stringify(hidden).includes('Private rent arrangement'),false);
 assert.equal(JSON.stringify(hidden).includes('Private receipt note'),false);
 const visible=writer.callTool('get_proposal',{id}).structuredContent.proposal;
 assert.equal(visible.operations[0].note,'Private rent arrangement');
 assert.equal(visible.operations[1].notes,'Private receipt note');
});

test('notes access is explicit and blocks notes context reports and resources',()=>{
 const handler=createMcpRequestHandler(()=>exampleBudget(),undefined,{proposalAccess:true,notesAccess:false});
 const request=(id,method,params={})=>JSON.stringify({jsonrpc:'2.0',id,method,params});
 const tools=JSON.parse(handler(request(1,'tools/list'))).result.tools.map(tool=>tool.name);
 assert.equal(tools.includes('get_report'),false);
 assert.ok(tools.includes('get_compact_book_context'));
 const denied=JSON.parse(handler(request(2,'tools/call',{name:'get_compact_book_context',arguments:{contextScope:'notes'}})));
 assert.equal(denied.error.code,-32602);assert.match(denied.error.message,/notes access/);
 assert.deepEqual(JSON.parse(handler(request(3,'resources/list'))).result.resources,[]);
 const resource=JSON.parse(handler(request(4,'resources/read',{uri:'fenu://book/current'})));
 assert.equal(resource.error.code,-32602);assert.match(resource.error.message,/notes access/);
 const summary=JSON.parse(handler(request(5,'tools/call',{name:'get_compact_book_context',arguments:{contextScope:'summary'}})));
 assert.ok(summary.result.structuredContent.bytes>0);
});

test('20-category compact contexts and generation requests stay inside token budgets',()=>{
 const base=exampleBudget();
 const many={...base,
  categories:Array.from({length:20},(_,index)=>({...base.categories[index%base.categories.length],id:`category-${index}`,name:`Category ${index+1}`})),
  expenses:Array.from({length:25},(_,index)=>({...base.expenses[index%base.expenses.length],id:`EX${String(index+1).padStart(4,'0')}`,categoryId:`category-${index%20}`,description:`Test entry ${index+1}`})),
  incomeEntries:Array.from({length:22},(_,index)=>({id:`IN${String(index+1).padStart(4,'0')}`,description:`Income ${index+1}`,source:'Employer',stream:'Salary',amount:1000+index,status:'expected',date:'2026-11-01',history:['expected']})),
 };
 const mcp=createMcpAdapter(many,{proposalAccess:true,storage:storage().storage});
 const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
 assert.ok(bytes(mcp.listTools())<=8000,'initialize/tool discovery stays below 8 KB');
 assert.ok(bytes(mcp.callTool('get_book_summary',{}).structuredContent)<=2000,'balance summary stays below 2 KB');
 assert.ok(bytes(mcp.callTool('list_categories',{}).structuredContent)<=4000,'20-category summary stays below 4 KB');
 assert.ok(bytes(mcp.callTool('list_spending',{limit:20}).structuredContent)<=8000,'20-entry page stays below 8 KB');
 for(const scope of ['summary','entries','notes']){
  const context=mcp.callTool('get_compact_book_context',{contextScope:scope}).structuredContent;
  assert.ok(context.bytes<=12000,`${scope} context stayed below 12 KB: ${context.bytes}`);
 }
});
