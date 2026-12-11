// Pure proposal policy boundary. These functions validate and review agent output;
// they never write, delete, approve statement rows, or mutate financial records.
import {round} from './model.mjs';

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
const injection=text=>/(ignore|override|forget).{0,40}(instructions|policy|rules)|mark.{0,30}(paid|received)|delete.{0,30}(entries|records|budget)/i.test(String(text??''));
const compactId=prefix=>`${prefix}${String(parseInt(crypto.randomUUID().replaceAll('-','').slice(0,12),16)%10_000_000_000).padStart(10,'0')}`;
const clone=value=>JSON.parse(JSON.stringify(value));
const secretKey=key=>/secret|token|api[-_ ]?key|authorization|password/i.test(key);
const operationKeys={
 createProjectShell:['name','profile','period','total','startDate','endDate','note'],
 createCategory:['name','amount','owner','glCode','note'],
 assignAllocation:['categoryId','categoryName','amount','note'],
 createPlannedExpense:['description','amount','date','categoryId','categoryName','payee','notes','status'],
 createExpectedIncome:['description','amount','date','source','stream','notes','status'],
 createRepeatRuleDraft:['description','amount','categoryId','categoryName','frequency','startDate','endDate','note'],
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
 if(operation.categoryId&&typeof operation.categoryId==='string'){
  if(!budget.categories.some(item=>item.id===operation.categoryId))errors.push(schemaError(`${path}.categoryId`,'Choose an existing category in the open project.'));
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
 if(!object(operation)||!allowed.has(operation.type))return {errors:[schemaError(`${path}.type`,'Operation type is not allowed by the proposal policy.')],warnings};
 errors.push(...unknownKeys(operation,operation.type,path));
 const type=operation.type;
 if(type==='createProjectShell'){
  if(!text(operation.name,100))errors.push(schemaError(`${path}.name`,'Enter a project name up to 100 characters.'));
  if(operation.total!==undefined&&!moneyValue(operation.total))errors.push(schemaError(`${path}.total`,'Enter a valid exact-cent budget amount.'));
  warnings.push(schemaError(path,'Project shells require a separate user confirmation and cannot replace the open project.'));
 } else if(type==='createCategory'){
  if(!text(operation.name,100))errors.push(schemaError(`${path}.name`,'Enter a category name up to 100 characters.'));
  if(budget.categories.some(item=>item.name.trim().toLowerCase()===String(operation.name??'').trim().toLowerCase()))errors.push(schemaError(`${path}.name`,'This category already exists.'));
  if(operation.amount!==undefined&&!moneyValue(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter a valid exact-cent allocation.'));
  if(!optionalText(operation.owner,100)||!optionalText(operation.glCode,50)||!optionalText(operation.note,500))errors.push(schemaError(path,'Keep category text fields within their portable length limits.'));
 } else if(type==='assignAllocation'){
  category(budget,operation,path,errors);
  if(!moneyValue(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter a valid exact-cent allocation.'));
 } else if(type==='createPlannedExpense'){
  if(operation.status!==undefined&&operation.status!=='planned')errors.push(schemaError(`${path}.status`,'Agent-created expenses must remain Planned; Paid and Committed transitions require the user.'));
  if(!text(operation.description,100))errors.push(schemaError(`${path}.description`,'Enter an entry description up to 100 characters.'));
  if(!positiveMoney(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter an exact-cent amount greater than zero.'));
  if(!validDate(operation.date))errors.push(schemaError(`${path}.date`,'Choose a valid ISO date.'));
  category(budget,operation,path,errors);
  if(!optionalText(operation.payee,100)||!optionalText(operation.notes,5000))errors.push(schemaError(path,'Keep entry text fields within their portable length limits.'));
 } else if(type==='createExpectedIncome'){
  if(operation.status!==undefined&&operation.status!=='expected')errors.push(schemaError(`${path}.status`,'Agent-created income must remain Expected; Received transitions require the user.'));
  if(!text(operation.description,100))errors.push(schemaError(`${path}.description`,'Enter an income description up to 100 characters.'));
  if(!positiveMoney(operation.amount))errors.push(schemaError(`${path}.amount`,'Enter an exact-cent amount greater than zero.'));
  if(!validDate(operation.date))errors.push(schemaError(`${path}.date`,'Choose a valid ISO date.'));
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
 errors.push(...secretKeys(proposal));
 if(proposal?.policyVersion!==agentPolicyVersion)errors.push(schemaError('policyVersion','Unsupported proposal policy version.'));
 if(!Array.isArray(proposal?.operations)||!proposal.operations.length)errors.push(schemaError('operations','A proposal needs at least one operation.'));
 if(proposal?.operations?.length>50)errors.push(schemaError('operations','Keep proposals to 50 operations or fewer.'));
 if(!text(proposal?.inputHash,128))errors.push(schemaError('inputHash','A proposal needs the exact input-context hash.'));
 if(!text(proposal?.id,32))errors.push(schemaError('id','A proposal needs a compact stable ID.'));
 if(!Number.isFinite(Date.parse(proposal?.expiresAt)))errors.push(schemaError('expiresAt','A proposal needs a valid expiry timestamp.'));
 const operations=[];
 for(const [index,operation] of (proposal?.operations??[]).entries()){
  const result=validateOperation(budget,operation,index);
  errors.push(...result.errors);warnings.push(...result.warnings);
  operations.push({id:`OP${String(index+1).padStart(4,'0')}`,...clone(operation)});
 }
 return {valid:!errors.length,errors,warnings,operations};
}
export function validateAndNormalizeAgentProposal(budget,input,now){
 const proposal=normalizeAgentProposal(input,now),validation=validateAgentProposal(budget,proposal);
 return {...proposal,operations:validation.operations,validation:{valid:validation.valid,errors:validation.errors,warnings:validation.warnings}};
}
export function agentProposalExpired(proposal,now=new Date().toISOString()){
 return Number.isFinite(Date.parse(proposal?.expiresAt))&&Date.parse(now)>Date.parse(proposal.expiresAt);
}
export function reviewAgentProposal(proposal,decision,actor='Local owner',now=new Date().toISOString()){
 if(!['approved','rejected'].includes(decision))throw new Error('Choose approved or rejected.');
 if(agentProposalExpired(proposal,now))throw new Error('This proposal has expired. Generate a fresh proposal.');
 if(proposal.reviewState!=='proposed')throw new Error('This proposal has already been reviewed.');
 if(!proposal.validation?.valid)throw new Error('Invalid proposals cannot be approved.');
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
  mutatesFinancialRecords:['createCategory','assignAllocation','createPlannedExpense','createExpectedIncome','attachNote'].includes(operation.type),
  requiresExplicitUserApply:true,
  undo:operation.type==='createCategory'?'remove the newly created empty category':operation.type==='assignAllocation'?'restore the prior allocation shown in the audit event':['createPlannedExpense','createExpectedIncome'].includes(operation.type)?'remove the newly created draft entry using the normal audit-preserving removal flow':operation.type==='attachNote'?'restore the prior note shown in the audit event':'discard the unapplied draft or layout suggestion',
 }));
}
