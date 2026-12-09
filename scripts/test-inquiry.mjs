import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync, existsSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import vm from 'node:vm';
import {sheetValues,sheetDisplay,sheetWriteMethods} from './synthetic-sheet.cjs';
import {computeHmacSha256Signature} from './synthetic-utilities.cjs';
import {createHandler, validate} from '../api/inquiry.mjs';
import {measurementPlan, safeAttribution, sendMeasurement} from '../consulta/measurement.mjs';

const id = 'ca30b8bc-743b-44f9-bae8-a5296ab89c9b';
const body = {id, name:'PRUEBA VIVE', email:'test-vive@example.com', course:'A1', experience:'Desde cero',
  goal:'Test only', schedule:'', website:'', privacy:true, analytics:false, marketing:false};
const env = {VIVE_INQUIRY_ENABLED:'true', VIVE_INQUIRY_MODE:'test', VIVE_INQUIRY_RECEIVER_URL:'https://script.google.com/macros/s/test/exec', VIVE_INQUIRY_SECRET:'s'.repeat(64)};
let sent = 0;
let envelope;
const diagnostics = [];
const send = async (url, options) => { sent++; envelope=JSON.parse(options.body); return {ok:true,json:async()=>({ok:true,stored:true,id})}; };
async function invoke(changes={}, deps={}) {
  let status, result; const headers={};
  const res={setHeader:(k,v)=>headers[k]=v,status(n){status=n;return this;},json(v){result=v;return v;}};
  const req={method:'POST',headers:{origin:'https://vive-deutsch-mx.vercel.app','content-type':'application/json'},body,...changes};
  await createHandler({env,send,now:()=>1000,report:code=>diagnostics.push(code),...deps})(req,res);
  return {status,result,headers};
}
assert.ok(validate(body));
for (const invalid of [{...body,privacy:false},{...body,id:'bad'},{...body,email:'bad'}, {...body,name:''}, {...body,goal:'x'.repeat(301)}, {...body,website:'spam'}, {...body,token:'extra'}, {...body,marketing:'yes'}]) assert.equal(validate(invalid),null);
for (const invalidId of [[id], {}, 12, true, null, undefined]) {
  assert.equal(validate({...body,id:invalidId}),null,'UUID input must be a string');
  const rejected = await invoke({body:{...body,id:invalidId}});
  assert.equal(rejected.status,400);
  assert.deepEqual(rejected.result,{ok:false,storageAttempted:false});
}
assert.equal(sent,0,'Invalid UUID types must never reach persistence');
assert.equal((await invoke()).status,200);
assert.equal(envelope.signature,createHmac('sha256',env.VIVE_INQUIRY_SECRET).update('1000.'+envelope.payload).digest('hex'));
assert.equal(JSON.parse(envelope.payload).test,true);
const accented = {...body, name:'PRUEBA ESPAÑOL', experience:'Ya estudié alemán',
  goal:'Aprender alemán para viajar a México y Berlín \u{1f642}', schedule:'Martes, después de las 17:30'};
assert.equal((await invoke({body:accented})).status,200);
assert.match(envelope.payload,/^[\x00-\x7f]*$/);
assert.equal(envelope.signature,createHmac('sha256',env.VIVE_INQUIRY_SECRET).update('1000.'+envelope.payload).digest('hex'));
assert.equal(JSON.parse(envelope.payload).name,accented.name);
assert.equal(JSON.parse(envelope.payload).goal,accented.goal);
assert.equal((await invoke({}, {env:{...env,VIVE_INQUIRY_SECRET:' '+env.VIVE_INQUIRY_SECRET+'\r\n'}})).status,200);
assert.equal(envelope.signature,createHmac('sha256',env.VIVE_INQUIRY_SECRET).update('1000.'+envelope.payload).digest('hex'));
assert.equal((await invoke({method:'GET'})).status,405);
assert.equal((await invoke({headers:{origin:'https://evil.example','content-type':'application/json'}})).status,403);
const previewEnv = {...env, VERCEL_ENV:'preview', VERCEL_URL:'vive-preview.vercel.app', VERCEL_BRANCH_URL:'vive-git-test.vercel.app', VIVE_INQUIRY_MODE:'live'};
for (const origin of ['https://vive-preview.vercel.app','https://vive-git-test.vercel.app']) {
  const preview = await invoke({headers:{origin,'content-type':'application/json'}},{env:previewEnv});
  assert.equal(preview.status,200);
  assert.equal(preview.result.test,true);
  assert.equal(JSON.parse(envelope.payload).test,true);
}
assert.equal((await invoke({headers:{origin:'https://other.vercel.app','content-type':'application/json'}},{env:previewEnv})).status,403);
assert.equal((await invoke({headers:{origin:'https://vive-preview.vercel.app','content-type':'application/json'}},{env:{...previewEnv,VERCEL_ENV:'production'}})).status,403);
const routing = JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
assert.equal(routing.redirects.filter(route=>route.source==='/consulta'||route.source==='/consulta/').length,0,
  'The approved inquiry form must not redirect to an external form.');
assert.equal((await invoke({body:'{'})).status,400);
assert.equal((await invoke({body:' '.repeat(8001)})).status,413);
assert.equal((await invoke({}, {env:{}})).status,503);
assert.deepEqual((await invoke({}, {env:{}})).result,{ok:false,storageAttempted:false});
assert.equal((await invoke({}, {send:async()=>({ok:true,json:async()=>({ok:true,stored:false,id})})})).status,502);
assert.equal((await invoke({}, {send:async()=>({ok:true,json:async()=>({ok:true,stored:true,id:'wrong'})})})).status,502);
assert.equal((await invoke({}, {send:async()=>{throw new Error('secret details');}})).status,502);
assert.equal((await invoke({}, {send:async()=>({ok:false,status:403})})).status,502);
assert.equal((await invoke({}, {send:async()=>({ok:false,status:400})})).result.storageAttempted,undefined,
  'An upstream rejection does not prove that storage was never attempted');
assert.equal((await invoke({}, {send:async()=>({ok:true,headers:{get:()=> 'text/html'}})})).status,502);
assert.deepEqual(diagnostics,['upstream_storage_not_confirmed','upstream_storage_not_confirmed','upstream_network_or_parse','upstream_http_403','upstream_http_400','upstream_non_json']);
const successful = (await invoke({}, {env:{...env,VIVE_INQUIRY_MODE:'live'}})).result;
assert.deepEqual(Object.keys(successful).sort(),['duplicate','id','ok','stored','test']);
assert.equal(JSON.stringify(successful).includes('example.com'),false);
assert.equal(measurementPlan(successful,{analytics:true,marketing:true}).length,2);
assert.equal(measurementPlan(successful,{analytics:false,marketing:false}).length,0);
for (const state of [{...successful,stored:false},{...successful,test:true},{...successful,duplicate:true},{...successful,ok:false}]) assert.equal(measurementPlan(state,{analytics:true,marketing:true}).length,0);
// Capture SDK inputs locally; no provider scripts execute in this fixture.
for (const marketing of [false,true]) {
  const scripts=[];
  const tagging=safeAttribution('?utm_source=ig&utm_campaign=a1_minilecciones_sep2026&utm_content=mini01&fbclid=syntheticMetaClickId123456789');
  globalThis.window={};
  globalThis.document={createElement:()=>({}),head:{appendChild:script=>scripts.push(script.src)}};
  try {
    sendMeasurement(successful,{analytics:true,marketing},tagging);
    const location=new URL(globalThis.window.dataLayer.find(command=>command[0]==='config')[2].page_location);
    assert.equal(location.searchParams.has('fbclid'),false);
    assert.equal(location.searchParams.get('utm_campaign'),'a1_minilecciones_sep2026');
    assert.equal(location.searchParams.get('utm_content'),'mini01');
    assert.equal(tagging.get('fbclid'),'syntheticMetaClickId123456789','Do not mutate the attribution provided to the consent-gated Meta path');
    assert.equal(scripts.some(src=>src.startsWith('https://connect.facebook.net/')),marketing);
    assert.equal(Boolean(globalThis.window.fbq?.queue.some(command=>command[0]==='track'&&command[1]==='Lead')),marketing);
  } finally {delete globalThis.document;delete globalThis.window;}
}
const html = readFileSync(new URL('../consulta/index.html',import.meta.url),'utf8');
assert.ok(html.includes('href="/consulta/inquiry.css"'));
assert.ok(html.includes('src="/consulta/inquiry.js"'));
assert.equal(safeAttribution('?email=private@example.com&utm_source=private@example.com&utm_content=student_answer').size,0);
assert.equal(safeAttribution('?utm_source=ig&utm_content=mini01&utm_campaign=a1_minilecciones_sep2026').size,3);
assert.equal(safeAttribution('?fbclid=private@example.com').size,0);
// Approved numeric Meta attribution stays exact and campaign-bound.
const adPairs = [
  ['a1_confirma_hora_202610','120248958374280767','120248958374300767'],
  ['a1_cafe_202610','120248962296800767','120248962296790767']
];
for (const [campaign, campaignId, adId] of adPairs) {
  const query = `?utm_source=ig&utm_medium=paid_social&utm_campaign=${campaign}&campaign_id=${campaignId}&utm_content=${adId}`;
  const safe = safeAttribution(query);
  assert.equal(safe.get('campaign_id'),campaignId);
  assert.equal(safe.get('utm_content'),adId);
  assert.equal(safe.size,5);
  for (const suffix of ['&campaign_id=123','&utm_content=123','&utm_campaign=a1_cafe_202610']) {
    const ambiguous = safeAttribution(query+suffix);
    assert.equal(ambiguous.has('campaign_id'),false);
    assert.equal(ambiguous.has('utm_content'),false);
  }
  for (const rejected of ['123456789012345678','+120248958374300767','1e17','{{ad.id}}','private@example.com','student_answer']) {
    assert.equal(safeAttribution(query.replace(adId,encodeURIComponent(rejected))).has('utm_content'),false);
  }
  assert.equal(safeAttribution(query.replace(campaignId,'{{campaign.id}}')).has('campaign_id'),false);
  assert.equal(safeAttribution(query.replace(campaignId,'{{campaign.id}}')).has('utm_content'),false);
  assert.equal(safeAttribution(query+'&email=private@example.com&name=TEST&score=100').toString(),safe.toString());
}
assert.equal(safeAttribution('?utm_campaign=a1_cafe_202610&campaign_id=120248958374280767&utm_content=120248958374300767').has('campaign_id'),false);
assert.equal(safeAttribution('?utm_campaign=a1_confirma_hora_202610&campaign_id=120248958374280767&utm_content=120248962296790767').has('utm_content'),false);
for (const campaign of ['a1_minilecciones_sep2026']) {
  for (const content of ['mini01','mini02','mini03']) assert.equal(safeAttribution(`?utm_campaign=${campaign}&utm_content=${content}`).get('utm_content'),content);
}
console.log('Approved numeric attribution: exact IDs, campaign binding, ambiguous/unresolved/unknown input rejection and legacy values: PASS');

assert.ok(!/analytics\.js|meta-pixel\.js|googletagmanager|fbevents/.test(html));
assert.ok(!/checked/.test(html));
assert.ok(html.includes('type="email"'));
assert.match(html,/<form\b[^>]*method="post"[^>]*action="\/api\/inquiry"/,'Native submission must never put contact data in a URL');
assert.match(html,/<p id="inquiry-fallback">[^<]*<a href="mailto:ralph_stoecker@live\.com">/);
const ui = readFileSync(new URL('../consulta/inquiry.js',import.meta.url),'utf8');
assert.ok(ui.includes("fetch('/api/inquiry'"));
assert.ok(ui.includes("credentials: 'same-origin'"));
assert.ok(ui.indexOf('form.remove()')<ui.lastIndexOf('sendMeasurement('));
console.log('Inquiry API, fail-closed storage, signed requests, privacy, test exclusion and measurement gates: PASS');

// An actual persistence acknowledgment, not an HTTP 200 or button click, gates success.
if (process.env.VIVE_PRIVATE_RECEIVER_PATH) assert.ok(isAbsolute(process.env.VIVE_PRIVATE_RECEIVER_PATH),'VIVE_PRIVATE_RECEIVER_PATH must be absolute');
const receiverPath = process.env.VIVE_PRIVATE_RECEIVER_PATH || new URL('../../../outputs/VIVE-DEUTSCH-MX-Projekt/operations/private/inquiry-apps-script/Code.gs',import.meta.url);
if (process.argv.includes('--require-receiver') || process.env.VIVE_PRIVATE_RECEIVER_PATH) assert.ok(existsSync(receiverPath), 'Private receiver source is required for the operations check');
if (existsSync(receiverPath)) {
let rows=[], props={}, mails=[],formats=[];
let notices=[],inquiryFormulaColumn=null;
const sheet={setFrozenRows(){},appendRow:r=>rows.push(r),getLastRow:()=>rows.length,getMaxRows:()=>1000,
  getRange(row,col=1,numRows=1,numCols=1){return {...sheetWriteMethods(rows,row,col,numCols,formats),
    createTextFinder:value=>({matchEntireCell(){return this;},findNext:()=>{const i=rows.findIndex(r=>r[0]===value);return i<0?null:{getRow:()=>i+1};}}),
    getDisplayValue:()=>sheetDisplay(rows[row-1],col-1,1)[0],
    getDisplayValues:()=>[sheetDisplay(rows[row-1],col-1,numCols,formats[row-1])],getValues:()=>[sheetValues(rows[row-1],col-1,numCols)],
    getFormulas:()=>[Array.from({length:numCols},(_,i)=>col-1+i===inquiryFormulaColumn?'=DATE(2026,9,27)':'')],
    setValue:value=>notices.push(value)};}};
const receiver=readFileSync(receiverPath,'utf8');
const context=vm.createContext({Date,JSON,Number,String,Math,
  SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){}},
  MailApp:{sendEmail(...args){mails.push(args);}},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='VIVE_INQUIRY_SECRET'?env.VIVE_INQUIRY_SECRET:props[k],setProperties:o=>Object.assign(props,o)})},
  Utilities:{computeHmacSha256Signature},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:v=>({setMimeType:()=>JSON.parse(v)})}});
vm.runInContext(receiver,context);
function receive(overrides={}, data={}){
  const payload=JSON.stringify({...validate(body),test:true,...data}); const timestamp=Date.now();
  return context.doPost({postData:{contents:JSON.stringify({timestamp,payload,signature:createHmac('sha256',env.VIVE_INQUIRY_SECRET).update(timestamp+'.'+payload).digest('hex'),...overrides})}});
}
assert.equal(receive().stored,true);
assert.equal(receive().duplicate,true);
assert.equal(receive({}, {email:'changed@example.invalid'}).conflict,true,'Changed inquiry cannot mint access to the original row');
assert.equal(rows.length,1); assert.equal(mails.length,0);
assert.deepEqual(notices,['test_no_mail','test_no_mail']);
assert.equal(receive({}, {...body,id:'b7c0df76-ed93-41a7-ae44-782647999104',name:'David\nTest',test:false}).stored,true);
assert.equal(mails.length,1);
assert.equal(mails[0][0],'ralph_stoecker@live.com');
assert.match(mails[0][1],/^VIVE \| Neue A1-Anfrage: David Test$/);
assert.match(mails[0][2],/Private Liste: .*gid=1631814367/);
assert.match(mails[0][2],/Noch keine Buchung, keine Platzzusage und keine Zahlung/);
assert.deepEqual(notices,['test_no_mail','test_no_mail','off','sent']);
props.VIVE_AUTO_RECEIPT_ENABLED='true';
const autoId='a7c0df76-ed93-41a7-ae44-782647999104';
assert.equal(receive({}, {...body,id:autoId,name:'Marlen Caballero',email:'marlen@example.com',test:false}).stored,true);
assert.equal(mails.length,3);
assert.equal(mails[1][0],'marlen@example.com');
assert.match(mails[1][1],/^Recibimos tu consulta de alemán/);
assert.match(mails[1][2],/Hola, Marlen:/);
assert.match(mails[1][2],/Cuando confirmemos los días y horarios/);
assert.doesNotMatch(mails[1][2],/17:30|4,800|1,600/);
assert.equal(mails[1][3].replyTo,'ralph_stoecker@live.com');
assert.match(mails[2][2],/Autoantwort: sent/);
assert.equal(receive({}, {...body,id:autoId,name:'Marlen Caballero',email:'marlen@example.com',test:false}).duplicate,true);
assert.equal(mails.length,3);
assert.deepEqual(notices,['test_no_mail','test_no_mail','off','sent','sent','sent']);
assert.equal(receive({}, {...body,id:'b8c0df76-ed93-41a7-ae44-782647999104',email:'marlen@example.com',test:false}).stored,true);
assert.equal(mails.length,4);
assert.match(mails[3][2],/Autoantwort: recently_sent/);
assert.equal(receive({signature:'bad'}).ok,false);
assert.equal(receive({timestamp:0}).ok,false);
assert.equal(context.doGet().ok,false);
assert.equal(context.cell_('=IMPORTXML("bad")').startsWith("'"),true);
assert.equal(context.cell_('+123').startsWith("'"),true);
console.log('Private receiver: signature, expiry, deduplication, write readback, notification and formula-injection guard: PASS');
// The observed historical privacy schema: serial 46292, DATE yyyy-mm-dd.
assert.equal(typeof rows[0][8],'string');assert.equal(rows[0][8],'2026-09-27');assert.equal(formats[0][8],'@');
const historicalPrivacy=new Date(Date.UTC(1899,11,30)+46292*86400000+6*3600000);
assert.equal(historicalPrivacy.toISOString(),'2026-09-27T06:00:00.000Z');
rows[0][8]=historicalPrivacy;formats[0][8]='yyyy-mm-dd';
const historicalBefore=JSON.stringify({rows,formats});assert.equal(receive().duplicate,true);
assert.equal(JSON.stringify({rows,formats}),historicalBefore,'Historical privacy DATE is accepted without changing its value or format');
inquiryFormulaColumn=8;assert.equal(receive().conflict,true,'Matching privacy DATE formula remains rejected');inquiryFormulaColumn=null;
rows[0][8]=new Date(historicalPrivacy.getTime()+86400000);assert.equal(receive().conflict,true,'Wrong privacy date rejected');
rows[0][8]=historicalPrivacy;formats[0][8]='dd.MM.yyyy';assert.equal(receive().conflict,true,'Unobserved privacy date format rejected');
formats[0][8]='yyyy-mm-dd';
const textInquiry={...body,id:'c7c0df76-ed93-41a7-ae44-782647999104',name:'001',goal:'2026-09-27',schedule:'TRUE'};
assert.equal(receive({},textInquiry).stored,true);const textRow=rows.at(-1),textFormats=formats.at(-1);
for(const [column,value] of [[2,'001'],[6,'2026-09-27'],[7,'TRUE'],[8,'2026-09-27']]){
  assert.equal(textRow[column],value);assert.equal(typeof textRow[column],'string');assert.equal(textFormats[column],'@');
}
textRow[6]=historicalPrivacy;textFormats[6]='yyyy-mm-dd';
assert.equal(sheetDisplay(textRow,6,1,textFormats)[0],'2026-09-27');
assert.equal(receive({},textInquiry).conflict,true,'Calendar-looking learner text is never normalized to a date');
textRow[6]=textInquiry.goal;textFormats[6]='@';
const noCoercionBefore=JSON.stringify({rows,formats});assert.equal(receive({},textInquiry).duplicate,true);
assert.equal(JSON.stringify({rows,formats}),noCoercionBefore,'Exact retry does not rewrite stored schema or learner text');
console.log('INQUIRY SCHEMA/TEXT PASS: observed privacy serial 46292 DATE accepted read-only; wrong date/format rejected; schema strings, leading zeros, calendar-looking text and TRUE retained; no learner Date coercion');
} else {
  console.log('Private receiver source is not shipped to the website; receiver tests run in the private operations check.');
}
