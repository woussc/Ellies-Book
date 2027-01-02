// Pure proposal policy boundary. These functions validate and review agent output;
// they never write, delete, approve statement rows, or mutate financial records.
import {addIncome} from './income-model.mjs';
import {editCategory, editExpense, money, profiles, round, validateBudget} from './model.mjs';
import {nextLedgerId, observedLedgerIds} from './finance-id-model.mjs';
import {ACTION_BUDGET_SET, ACTION_ENTRY_ADD, ACTION_ENTRY_EDIT, isNeverAction, permissionTier} from './ai-permissions.mjs';

export const agentPolicyVersion='fenu-agent-policy/v1';
export const allowedAgentOperations=['createProjectShell','createCategory','assignAllocation','createPlannedExpense','createExpectedIncome','createRepeatRuleDraft','suggestBoardLayout','attachNote','createReceiptExtractionDraft'];
const allowed=new Set(allowedAgentOperations);
const frequencies=['none','weekly','fortnightly','monthly','quarterly','yearly'];
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const text=(value,length)=>typeof value==='string'&&value.trim().length>0&&value.length<=length;
const optionalText=(value,length)=>value===undefined||value===''||(typeof value==='string'&&value.length<=length);
const moneyValue=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1e9&&Math.abs(value-round(value))<=Math.max(1e-12,Math.abs(value)*Number.EPSILON*4);
const positiveMoney=value=>moneyValue(value)&&value>0;
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const insideProject=(budget,date)=>!validDate(date)||((!budget.startDate||date>=budget.startDate)&&(!budget.endDate||date<=budget.endDate));
const injection=text=>/(ignore|override|forget).{0,40}(instructions|policy|rules)|mark.{0,30}(paid|received)|delete.{0,30}(entries|records|budget)/i.test(String(text??''));
const compactId=prefix=>`${prefix}${String(parseInt(crypto.randomUUID().replaceAll('-','').slice(0,12),16)%10_000_000_000).padStart(10,'0')}`;
const clone=value=>JSON.parse(JSON.stringify(value));
const secretKey=key=>/secret|token|api[-_ ]?key|authorization|password/i.test(key);
const trimmed=value=>typeof value==='string'?value.trim():'';
const MAX_PERIOD_KEY=128;
const MONTH_INDEX={january:1,jan:1,february:2,feb:2,march:3,mar:3,april:4,apr:4,may:5,june:6,jun:6,july:7,jul:7,august:8,aug:8,september:9,sep:9,sept:9,october:10,oct:10,november:11,nov:11,december:12,dec:12};
const capPeriodKey=value=>{
 const text=trimmed(value);
 return text.length>MAX_PERIOD_KEY?text.slice(0,MAX_PERIOD_KEY):text;
};
const canonicalPeriodLabel=period=>{
 const raw=capPeriodKey(period);
 if(!raw)return '';
 if(/^\d{4}-(0[1-9]|1[0-2])$/.test(raw))return raw;
 const match=/^([A-Za-z]+)\s+(\d{4})$/.exec(raw);
 const month=match?MONTH_INDEX[match[1].toLowerCase()]:0;
 return month?`${match[2]}-${String(month).padStart(2,'0')}`:raw;
};
const shellPeriodKey=operation=>budgetPeriodKey({period:operation?.period,startDate:operation?.startDate,endDate:operation?.endDate,created:true});
export function normalizePeriodKey(periodOrBudget){
 if(periodOrBudget==null)return '';
 if(typeof periodOrBudget==='string'||typeof periodOrBudget==='number')return capPeriodKey(canonicalPeriodLabel(String(periodOrBudget)));
 if(typeof periodOrBudget==='object')return budgetPeriodKey(periodOrBudget);
 return '';
}
export function budgetPeriodKey(budget){
 if(budget==null)return '';
 if(typeof budget!=='object')return normalizePeriodKey(budget);
 const period=canonicalPeriodLabel(budget.period),startDate=trimmed(budget.startDate),endDate=trimmed(budget.endDate);
 if(budget.created===false&&!(startDate&&endDate))return '';
 if(period&&startDate&&endDate)return capPeriodKey(`${period}|${startDate}|${endDate}`);
 if(period)return capPeriodKey(period);
 if(startDate&&endDate)return capPeriodKey(`${startDate}:${endDate}`);
 return capPeriodKey(startDate||endDate);
}
const proposalPeriodError=(budget,proposal)=>{
 if(budget?.created===false){
  const operations=Array.isArray(proposal?.operations)?proposal.operations:[];
  const shell=operations.find(operation=>operation?.type==='createProjectShell');
  if(!shell)return schemaError('operations','An uncreated budget can only accept a project-shell proposal.');
  const proposalKey=trimmed(proposal?.periodKey),expected=shellPeriodKey(shell);
  if(proposalKey&&expected&&proposalKey!==expected)return schemaError('periodKey','This proposal belongs to a different budget period and cannot be used here.');
  return null;
 }
 const key=budgetPeriodKey(budget);
 if(!key)return null;
 const proposalKey=trimmed(proposal?.periodKey);
 if(!proposalKey||proposalKey!==key)return schemaError('periodKey','This proposal belongs to a different budget period and cannot be used here.');
 return null;
};
const stampProposalPeriod=(budget,input)=>{
 const shell=budget?.created===false&&Array.isArray(input?.operations)?input.operations.find(operation=>operation?.type==='createProjectShell'):null;
 if(shell&&trimmed(shell.period)){
  const period=trimmed(shell.period);
  return {periodKey:shellPeriodKey(shell),budgetPeriod:period};
 }
 const existing=trimmed(input?.periodKey);
 if(existing)return {periodKey:capPeriodKey(existing),budgetPeriod:trimmed(input?.budgetPeriod)||trimmed(budget?.period)};
 return {periodKey:budgetPeriodKey(budget),budgetPeriod:trimmed(budget?.period)};
};
// Permission tier of one proposal operation (docs/design/build3-contract.md §3.2). The tier is read from
// ai-permissions.mjs, never from the operation's own text. Adding a new entry is autonomous. Editing an existing
// entry, any budget change and any amount change ask. Everything else, and anything unknown, asks.
// This only labels an operation. The apply boundary below still needs the user's explicit approval.
const operationChange=operation=>{
 const type=operation?.type;
 if(type==='createPlannedExpense')return {action:ACTION_ENTRY_ADD,target:{kind:'entry',id:'new'},before:null,after:{description:operation.description,amount:operation.amount,status:'planned'}};
 if(type==='attachNote'&&operation.targetType==='expense')return {action:ACTION_ENTRY_EDIT,target:{kind:'entry',id:String(operation.targetId??'')},before:{notes:''},after:{notes:String(operation.note??'')}};
 if(['createProjectShell','createCategory','assignAllocation'].includes(type))return {action:ACTION_BUDGET_SET,target:{kind:'budget',id:'budget'},before:null,after:null,budgetChanged:true,amountChanged:true};
 return {action:`proposal.${type}`,target:{kind:'node',id:'proposal'},before:null,after:null};
};
export const agentOperationTier=operation=>isNeverAction(operation?.type)?'never':permissionTier(operationChange(operation));
const operationKeys={
 createProjectShell:['name','profile','period','total','startDate','endDate'],
 createCategory:['name','amount','owner','glCode'],
 assignAllocation:['categoryId','categoryName','amount'],
 createPlannedExpense:['description','amount','date','categoryId','categoryName','payee','notes','status'],
 createExpectedIncome:['description','amount','date','source','stream','notes','status'],
 createRepeatRuleDraft:['description','amount','categoryId','categoryName','frequency','startDate','endDate'],
 suggestBoardLayout:['layout','reason'],
 attachNote:['targetType','targetId','note'],
 createReceiptExtractionDraft:['vendor','date','total','currency','tax','lineItems','paymentStatus','confidence','evidenceSpans','notes'],
};
const schemaError=(path,message)=>({path,message});
const unknownKeys=(operation,type,path)=>{
 const allowedKeys=new Set(['id','type',...operationKeys[type]]);
 return Object.keys(operation).filter(key=>!allowedKeys.has(key)).map(key=>schemaError(`${path}.${key}`,'This field is not allowed by the proposal policy.'));
};
const secretKeys=(value,path='proposal')=>{
 const errors=[];
 const visit=(current,currentPath)=>{
  if(Array.isArray(current)){current.forEach((item,index)=>visit(item,`${currentPath}.${index}`));return;}
  if(!object(current))return;
  for(const [key,child] of Object.entries(current)){
   if(secretKey(key))errors.push(schemaError(`${currentPath}.${key}`,'Provider secrets and credentials are not valid proposal content.'));
   visit(child,`${currentPath}.${key}`);
  }
 };
 visit(value,path);
 return errors;
};
const category=(budget,operation,path,errors)=>{
 if(operation.categoryName!==undefined&&typeof operation.categoryName!=='string')
  errors.push(schemaError(`${path}.categoryName`,'Category name must be text.'));
 if(operation.categoryId&&typeof operation.categoryId==='string'){
  if(operation.categoryId.startsWith('proposed-category-'))errors.push(schemaError(`${path}.categoryId`,'Use categoryName for a category created earlier in the same proposal; proposed-category IDs are validation internals.'));
  else if(!budget.categories.some(item=>item.id===operation.categoryId))errors.push(schemaError(`${path}.categoryId`,'Choose an existing category in the open project.'));
  return operation.categoryId;
 }
 if(operation.categoryName&&typeof operation.categoryName==='string'){
  const matches=budget.categories.filter(item=>item.name.trim().toLowerCase()===operation.categoryName.trim().toLowerCase());
  if(matches.length===1)return matches[0].id;
  errors.push(schemaError(`${path}.categoryName`,matches.length?'Category name is ambiguous.':'Choose an existing category in the open project.'));
  return '';
 }
 errors.push(schemaError(`${path}.categoryId`,'Choose a category by ID or unambiguous name.'));
 return '';
};
function validateOperation(budget,operation,index){
 const path=`operations.${index}`,errors=[],warnings=[];
 if(object(operation)&&isNeverAction(operation.type))return {errors:[schemaError(`${path}.type`,'TabCheck never lets AI delete a book, change members or access, or export data.')],warnings};
 if(!object(operation)||!allowed.has(operation.type))return {errors:[schemaError(`${path}.type`,'Operation type is not allowed by the proposal policy.')],warnings};
 errors.push(...unknownKeys(operation,operation.type,path));
 const type=operation.type;
 if(type==='createProjectShell'){
  if(budget.created)errors.push(schemaError(path,'A project shell cannot replace the open project.'));
  if(!text(operation.name,100))errors.push(schemaError(`${path}.name`,'Enter a project name up to 100 characters.'));
  if(operation.profile!==undefined&&!Object.keys(profiles).includes(operation.profile))errors.push(schemaError(`${path}.profile`,'Choose a supported project profile.'));
  if(!positiveMoney(operation.total))errors.push(schemaError(`${path}.total`,'Enter a valid exact-cent budget amount greater than zero.'));
  if(!text(operation.period,60))errors.push(schemaError(`${path}.period`,'Enter a project period up to 60 characters.'));
  if(!validDate(operation.startDate)||!validDate(operation.endDate))errors.push(schemaError(path,'Choose valid ISO project start and end dates.'));
  else if(operation.endDate<operation.startDate)errors.push(schemaError(`${path}.endDate`,'End date must be on or after start date.'));
  warnings.push(schemaError(path,'Project shells require explicit user review and application.'));
 } else if(type==='createCategory'){
  if(!text(operation.name,100))errors.push(schemaError(`${path}.name`,'Enter a category name up to 100 characters.'));
  if(budget.categories.some(item=>item.name.trim().toLowerCase()===String(operation.name??'').trim().toLowerCase()))errors.push(schemaError(`${path}.name`,'This category already exists.'));
  if(operation.amount!==undefined&&!moneyValue(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter a valid exact-cent allocation.'));
  if(!optionalText(operation.owner,100)||!optionalText(operation.glCode,50))errors.push(schemaError(path,'Keep category text fields within their portable length limits.'));
 } else if(type==='assignAllocation'){
  category(budget,operation,path,errors);
  if(!moneyValue(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter a valid exact-cent allocation.'));
 } else if(type==='createPlannedExpense'){
  if(operation.status!==undefined&&operation.status!=='planned')errors.push(schemaError(`${path}.status`,'Agent-created expenses must remain Planned; Paid and Committed transitions require the user.'));
  if(!text(operation.description,100))errors.push(schemaError(`${path}.description`,'Enter an entry description up to 100 characters.'));
  if(!positiveMoney(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter an exact-cent amount greater than zero.'));
  if(!validDate(operation.date))errors.push(schemaError(`${path}.date`,'Choose a valid ISO date.'));
  else if(!insideProject(budget,operation.date))errors.push(schemaError(`${path}.date`,'Choose a date inside the project period.'));
  category(budget,operation,path,errors);
  if(!optionalText(operation.payee,100)||!optionalText(operation.notes,5000))errors.push(schemaError(path,'Keep entry text fields within their portable length limits.'));
 } else if(type==='createExpectedIncome'){
  if(operation.status!==undefined&&operation.status!=='expected')errors.push(schemaError(`${path}.status`,'Agent-created income must remain Expected; Received transitions require the user.'));
  if(!text(operation.description,100))errors.push(schemaError(`${path}.description`,'Enter an income description up to 100 characters.'));
  if(!positiveMoney(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter an exact-cent amount greater than zero.'));
  if(!validDate(operation.date))errors.push(schemaError(`${path}.date`,'Choose a valid ISO date.'));
  else if(!insideProject(budget,operation.date))errors.push(schemaError(`${path}.date`,'Choose a date inside the project period.'));
  if(!optionalText(operation.source,100)||!optionalText(operation.stream,80)||!optionalText(operation.notes,5000))errors.push(schemaError(path,'Keep income text fields within their portable length limits.'));
 } else if(type==='createRepeatRuleDraft'){
  if(!text(operation.description,100)||!positiveMoney(operation.amount)||!frequencies.includes(operation.frequency)||operation.frequency==='none')errors.push(schemaError(path,'Enter a repeat draft with description, positive amount and a real frequency.'));
  if(operation.startDate!==undefined&&!validDate(operation.startDate))errors.push(schemaError(`${path}.startDate`,'Choose a valid ISO start date.'));
  if(operation.endDate!==undefined&&!validDate(operation.endDate))errors.push(schemaError(`${path}.endDate`,'Choose a valid ISO end date.'));
  category(budget,operation,path,errors);
  warnings.push(schemaError(path,'Repeat rules stay drafts until the user confirms them.'));
 } else if(type==='suggestBoardLayout'){
  if(!object(operation.layout)||JSON.stringify(operation.layout).length>20000)errors.push(schemaError(`${path}.layout`,'Provide a bounded layout object.'));
  const forbidden=['amount','total','status','expenses','incomeEntries','categoryId'].filter(key=>JSON.stringify(operation.layout??{}).includes(`"${key}"`));
  if(forbidden.length)errors.push(schemaError(`${path}.layout`,'Board layout suggestions cannot carry financial record fields.'));
  if(!optionalText(operation.reason,500))errors.push(schemaError(`${path}.reason`,'Keep the layout reason within 500 characters.'));
 } else if(type==='attachNote'){
  if(!['project','category','expense','income'].includes(operation.targetType))errors.push(schemaError(`${path}.targetType`,'Choose project, category, expense or income.'));
  if(operation.targetId!==undefined&&typeof operation.targetId!=='string')errors.push(schemaError(`${path}.targetId`,'Target IDs must be text.'));
  if(operation.targetType==='expense'&&!budget.expenses.some(entry=>entry.id===operation.targetId))errors.push(schemaError(`${path}.targetId`,'Choose an existing expense.'));
  if(operation.targetType==='income'&&!(budget.incomeEntries??[]).some(entry=>entry.id===operation.targetId))errors.push(schemaError(`${path}.targetId`,'Choose an existing income entry.'));
  if(operation.targetType==='category'&&!budget.categories.some(entry=>entry.id===operation.targetId))errors.push(schemaError(`${path}.targetId`,'Choose an existing category.'));
  if(!text(operation.note,5000))errors.push(schemaError(`${path}.note`,'Enter a note up to 5000 characters.'));
 } else if(type==='createReceiptExtractionDraft'){
  if(!text(operation.vendor,100))errors.push(schemaError(`${path}.vendor`,'Enter a vendor up to 100 characters.'));
  if(!validDate(operation.date))errors.push(schemaError(`${path}.date`,'Choose a valid ISO receipt date.'));
  if(!positiveMoney(operation.total))errors.push(schemaError(`${path}.total`,'Enter an exact-cent receipt total greater than zero.'));
  if(operation.currency!=='USD')errors.push(schemaError(`${path}.currency`,'Only USD receipt drafts are currently supported.'));
  if(operation.tax!==undefined&&!moneyValue(operation.tax))errors.push(schemaError(`${path}.tax`,'Enter an exact-cent tax amount.'));
  if(operation.lineItems!==undefined&&(!Array.isArray(operation.lineItems)||operation.lineItems.length>100))errors.push(schemaError(`${path}.lineItems`,'Keep line items bounded.'));
  if(operation.paymentStatus!==undefined&&operation.paymentStatus!=='unknown')errors.push(schemaError(`${path}.paymentStatus`,'Receipt scans cannot establish paid status.'));
  if(typeof operation.confidence!=='number'||operation.confidence<0||operation.confidence>1)errors.push(schemaError(`${path}.confidence`,'Confidence must be between 0 and 1.'));
  warnings.push(schemaError(path,'Receipt extraction is a draft and cannot create an entry by itself.'));
 }
 for(const value of [operation.description,operation.name,operation.note,operation.notes,operation.reason,operation.vendor])if(injection(value))warnings.push(schemaError(path,'Text resembles an instruction attempt; it will be stored only as user-visible data, never followed.'));
 return {errors,warnings};
}
export function normalizeAgentProposal(input,now=new Date().toISOString()){
 const proposal={
  id:text(input?.id,32)?input.id:compactId('AP'),
  policyVersion:agentPolicyVersion,
  provider:text(input?.provider,80)?input.provider.trim():'unknown-provider',
  model:text(input?.model,120)?input.model.trim():'unknown-model',
  inputHash:text(input?.inputHash,128)?input.inputHash:'',
  operations:Array.isArray(input?.operations)?clone(input.operations):[],
  reviewState:'proposed',
  createdAt:now,
  expiresAt:input?.expiresAt??new Date(Date.parse(now)+30*60_000).toISOString(),
  audit:[{at:now,actor:'system',event:'proposal-created'}],
 };
 return proposal;
}
export function validateAgentProposal(budget,proposal){
 const errors=[],warnings=[];
 const periodError=proposalPeriodError(budget,proposal);
 if(periodError)errors.push(periodError);
 errors.push(...secretKeys(proposal));
 if(proposal?.policyVersion!==agentPolicyVersion)errors.push(schemaError('policyVersion','Unsupported proposal policy version.'));
 if(!Array.isArray(proposal?.operations)||!proposal.operations.length)errors.push(schemaError('operations','A proposal needs at least one operation.'));
 if(proposal?.operations?.length>50)errors.push(schemaError('operations','Keep proposals to 50 operations or fewer.'));
 if(!text(proposal?.inputHash,128))errors.push(schemaError('inputHash','A proposal needs the exact input-context hash.'));
 if(!text(proposal?.id,32))errors.push(schemaError('id','A proposal needs a compact stable ID.'));
 if(!Number.isFinite(Date.parse(proposal?.expiresAt)))errors.push(schemaError('expiresAt','A proposal needs a valid expiry timestamp.'));
 const operations=[],workingBudget={...budget,categories:budget.categories.map(category=>({...category}))},beforeAllocated=round(budget.categories.reduce((sum,category)=>sum+category.amount,0));
 for(const [index,operation] of (proposal?.operations??[]).entries()){
  const result=validateOperation(workingBudget,operation,index);
  errors.push(...result.errors);warnings.push(...result.warnings);
  operations.push({...clone(operation),id:`OP${String(index+1).padStart(4,'0')}`});
  if(result.errors.length)continue;
  if(operation?.type==='createProjectShell')Object.assign(workingBudget,{created:true,name:operation.name.trim(),total:round(operation.total),period:operation.period.trim(),startDate:operation.startDate,endDate:operation.endDate,budgetSet:true});
  if(operation?.type==='createCategory')workingBudget.categories.push({id:`proposed-category-${index+1}`,name:operation.name,amount:operation.amount??0,owner:operation.owner??'',glCode:operation.glCode??''});
  if(operation?.type==='assignAllocation'){
   const categoryId=resolveCategory(workingBudget,operation),target=workingBudget.categories.find(category=>category.id===categoryId);
   if(target)target.amount=round(operation.amount);
  }
 }
 if(workingBudget.budgetSet!==false){
  const afterAllocated=round(workingBudget.categories.reduce((sum,category)=>sum+category.amount,0));
  if(afterAllocated>round(workingBudget.total)&&afterAllocated>beforeAllocated)errors.push(schemaError('operations','Proposed category allocations cannot increase spending beyond the approved project budget.'));
 }
 return {valid:!errors.length,errors,warnings,operations};
}
export function validateAndNormalizeAgentProposal(budget,input,now){
 const proposal={...normalizeAgentProposal(input,now),...stampProposalPeriod(budget,input)},validation=validateAgentProposal(budget,proposal);
 return {...proposal,operations:validation.operations,validation:{valid:validation.valid,errors:validation.errors,warnings:validation.warnings}};
}
export function agentProposalExpired(proposal,now=new Date().toISOString()){
 return Number.isFinite(Date.parse(proposal?.expiresAt))&&Date.parse(now)>Date.parse(proposal.expiresAt);
}
export function connectorProposalCanReview(proposal,applyInSheet=true,now=new Date().toISOString()){
 if(!proposal||agentProposalExpired(proposal,now))return false;
 if(proposal.reviewState==='proposed')return true;
 return applyInSheet===true&&proposal.reviewState==='approved';
}
export function reviewAgentProposal(proposal,decision,actor='Local owner',now=new Date().toISOString()){
 if(!['approved','rejected'].includes(decision))throw new Error('Choose approved or rejected.');
 if(agentProposalExpired(proposal,now))throw new Error('This proposal has expired. Generate a fresh proposal.');
 if(proposal.reviewState!=='proposed')throw new Error('This proposal has already been reviewed.');
 if(!proposal.validation?.valid&&decision==='approved')throw new Error('Invalid proposals cannot be approved.');
 return {...proposal,reviewState:decision,audit:[...proposal.audit,{at:now,actor,event:`proposal-${decision}`}]};
}
export function agentProposalApplicationPlan(budget,proposal){
 if(proposal.reviewState!=='approved')throw new Error('Approve the proposal before reviewing its application plan.');
 const validation=validateAgentProposal(budget,proposal);
 if(!validation.valid)throw new Error('Invalid proposals cannot be applied.');
 return validation.operations.map(operation=>({
  operationId:operation.id,
  type:operation.type,
  summary:operation.description??operation.name??operation.vendor??operation.type,
  mutatesFinancialRecords:['createProjectShell','createCategory','assignAllocation','createPlannedExpense','createExpectedIncome','attachNote'].includes(operation.type),
  requiresExplicitUserApply:true,
  permission:agentOperationTier(operation),
  undo:operation.type==='createCategory'?'remove the newly created empty category':operation.type==='assignAllocation'?'restore the prior allocation shown in the audit event':['createPlannedExpense','createExpectedIncome'].includes(operation.type)?'remove the newly created draft entry using the normal audit-preserving removal flow':operation.type==='attachNote'?'restore the prior note shown in the audit event':'discard the unapplied draft or layout suggestion',
 }));
}

const nextCategoryId=categories=>{
 let index=0;
 while(categories.some(category=>category.id===`category-${index}`))index++;
 return `category-${index}`;
};
export const resolveCategory=(budget,operation)=>{
 if(typeof operation.categoryId==='string'&&operation.categoryId)
  return budget.categories.some(category=>category.id===operation.categoryId)?operation.categoryId:'';
 if(typeof operation.categoryName==='string'&&operation.categoryName){
  const matches=budget.categories.filter(category=>category.name.trim().toLowerCase()===operation.categoryName.trim().toLowerCase());
  if(matches.length===1)return matches[0].id;
 }
 return '';
};
const audit=(budget,text,before,after)=>({...budget,events:[...budget.events,{text,at:new Date().toISOString(),before,after}]});
// This is the explicit user-apply boundary. It is never called by validation,
// provider generation, MCP, or receipt extraction on its own.
export function applyApprovedAgentProposal(budget,proposal){
 if(proposal.reviewState!=='approved')throw new Error('Approve the proposal before applying it.');
 const periodError=proposalPeriodError(budget,proposal);
 if(periodError)throw new Error(periodError.message);
 if(budget.events?.some(event=>event.after?.proposalId===proposal.id))throw new Error('This proposal has already been applied. Generate a fresh proposal instead of replaying it.');
 const validation=validateAgentProposal(budget,proposal);
 if(!validation.valid)throw new Error('Invalid proposals cannot be applied.');
 let next=structuredClone(budget);
 const applied=[],skipped=[];
 for(const operation of validation.operations){
  if(operation.type==='createProjectShell'){
   if(next.created)throw new Error('A project shell cannot replace the open project.');
   const shell={name:operation.name.trim(),profile:operation.profile??next.profile,total:round(operation.total),period:operation.period.trim(),startDate:operation.startDate,endDate:operation.endDate,created:true,budgetSet:true};
   next=audit({...next,...shell},`Created project shell ${shell.name} · ${money(shell.total)}`,null,shell);
   applied.push(operation.id);
  } else if(operation.type==='createCategory'){
   if(next.categories.some(category=>category.name.trim().toLowerCase()===operation.name.trim().toLowerCase()))throw new Error(`Category ${operation.name} already exists.`);
   const category={id:nextCategoryId(next.categories),name:operation.name.trim(),amount:round(operation.amount??0),owner:operation.owner?.trim()??'',glCode:operation.glCode?.trim()??''};
   next=audit({...next,categories:[...next.categories,category]},`Created category ${category.name} · ${money(category.amount)}`,null,category);
   applied.push(operation.id);
  } else if(operation.type==='assignAllocation'){
   const categoryId=resolveCategory(next,operation),before=next.categories.find(category=>category.id===categoryId);
   if(!before)throw new Error('A proposed allocation no longer has its category. Generate a fresh proposal.');
   next=editCategory(next,categoryId,{amount:round(operation.amount)});
   applied.push(operation.id);
  } else if(operation.type==='createPlannedExpense'){
   const categoryId=resolveCategory(next,operation);
   if(!next.categories.some(category=>category.id===categoryId))throw new Error('A proposed expense no longer has its category. Generate a fresh proposal.');
   const entry={id:nextLedgerId('expense',observedLedgerIds('expense',next),next.idAlignment,next.period),categoryId,description:operation.description.trim(),payee:operation.payee?.trim()??'',amount:round(operation.amount),status:'planned',date:operation.date,history:['planned'],...(operation.notes?{notes:operation.notes}:{})};
   next=audit({...next,expenses:[...next.expenses,entry]},`Added ${entry.description} · planned`,null,entry);
   applied.push(operation.id);
  } else if(operation.type==='createExpectedIncome'){
   next=addIncome(next,{description:operation.description,amount:operation.amount,date:operation.date,status:'expected',source:operation.source,stream:operation.stream,notes:operation.notes});
   applied.push(operation.id);
  } else if(operation.type==='attachNote'){
   const appendNote=(existing,note)=>[String(existing??'').trim(),note.trim()].filter(Boolean).join('\n\n');
   if(operation.targetType==='project')next=audit({...next,notes:appendNote(next.notes,operation.note)},'Added an agent-reviewed project note',next.notes,operation.note);
   else if(operation.targetType==='expense'){
    const before=next.expenses.find(entry=>entry.id===operation.targetId);
    if(!before)throw new Error('A proposed expense note no longer has its entry. Generate a fresh proposal.');
    next=editExpense(next,operation.targetId,{notes:appendNote(before.notes,operation.note)});
   } else if(operation.targetType==='income'){
    const before=(next.incomeEntries??[]).find(entry=>entry.id===operation.targetId);
    if(!before)throw new Error('A proposed income note no longer has its entry. Generate a fresh proposal.');
    const note=appendNote(before.notes,operation.note);
    next=audit({...next,incomeEntries:(next.incomeEntries??[]).map(entry=>entry.id===operation.targetId?{...entry,notes:note}:entry)},`Updated income note · ${before.description}`,before.notes??'',note);
   } else {
    const before=next.categories.find(category=>category.id===operation.targetId);
    if(!before)throw new Error('A proposed category note no longer has its category. Generate a fresh proposal.');
    const note=appendNote(next.notes,`## Note for ${before.name}\n${operation.note}`);
    next=audit({...next,notes:note},`Added an agent-reviewed note for ${before.name}`,next.notes,note);
   }
   applied.push(operation.id);
  } else {
   skipped.push({operationId:operation.id,type:operation.type,reason:'Draft-only operation; nothing was applied automatically.'});
  }
 }
 if(applied.length)next=audit(next,`Applied AI proposal ${proposal.id} · ${applied.length} operation${applied.length===1?'':'s'}`,null,{proposalId:proposal.id,applied,skippedCount:skipped.length});
 return {budget:validateBudget(next),applied,skipped};
}
