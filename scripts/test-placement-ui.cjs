const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function mockScores(body){return body.path==='beginner'?[]:body.answers.map((values,b)=>{const count=indexes=>({total:indexes.length,correct:0,answered:indexes.filter(i=>Number.isInteger(values[i])&&values[i]>=0&&values[i]<3).length});const answered=count([0,1,2,3]).answered;return {block:b+1,total:4,correct:0,answered,wrong:answered,unknown:values.filter(v=>v===3).length,unanswered:values.filter(v=>v===null).length,reading:count([0,1]),grammar:count([2]),vocabulary:count([3])};});}
const TEST_NOW=1800000000000;
const secret='s'.repeat(64);
const accessHash=(changes={})=>{const payload=Buffer.from(JSON.stringify({id:'ca30b8bc-743b-44f9-bae8-a5296ab89c9b',test:true,version:'draft-2026-09-30-v2-1',issued:TEST_NOW,expires:TEST_NOW+86400000,...changes})).toString('base64url');return '#'+payload+'.'+require('node:crypto').createHmac('sha256',secret).update('placement:'+payload).digest('hex');};
async function setup(hash=accessHash(),options={}){
 const {createHandler}=await import('../api/placement-access-check.mjs');
 let clock=TEST_NOW+(options.deviceOffset||0),elapsed=0,accessChecks=0,failCheck=options.failCheck;
 class ClockDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const elements=new Map(),events={},sent=[],blobs=[];let mode='lost',calls=0,release,active;const pending=[];
 function element(){return {hidden:false,disabled:false,value:'',checked:false,textContent:'',children:[],setAttribute(){},append(...c){this.children.push(...c);},replaceChildren(...c){this.children=c;},focus(){active=this;},click(){}};}
 const find=(n,id)=>n.id===id?n:n.children?.map(c=>typeof c==='object'?find(c,id):null).find(Boolean);
 const get=id=>{for(const n of elements.values()){const live=find(n,id);if(live)return live;}if(!elements.has(id))elements.set(id,element());return elements.get(id);};
 const location={hash,pathname:'/consulta/nivel/'};
 const context=vm.createContext({Date:ClockDate,performance:{now:()=>elapsed},document:{getElementById:get,createElement:element,createTextNode:s=>s,querySelector:name=>selected[name]||null},location,history:{replaceState(){location.hash='';}},crypto:{randomUUID:()=> 'ba30b8bc-743b-44f9-bae8-a5296ab89c9b'},window:{addEventListener:(name,f)=>events[name]=f},AbortSignal,URL:{createObjectURL:b=>{blobs.push(b);return 'blob:synthetic';},revokeObjectURL(){}},Blob,setTimeout:fn=>fn(),fetch:async(url,opts)=>{if(url==='/api/placement-access-check'){accessChecks++;if(failCheck)throw Error('access network failure');const res={setHeader(){},status(n){this.code=n;return this;},json(v){this.body=v;}};await createHandler({env:{VIVE_PLACEMENT_ENABLED:'true',VIVE_INQUIRY_SECRET:secret},now:()=>TEST_NOW+elapsed})({method:'POST',headers:{origin:'https://vive-deutsch-mx.vercel.app','content-type':'application/json'},body:opts.body},res);return{ok:res.code===200,status:res.code,json:async()=>res.body};}calls++;sent.push(opts.body);if(mode==='definitive')return {ok:false,status:400,json:async()=>({ok:false,storageAttempted:false})};if(mode==='lost')throw Error('lost');
 if(mode==='pending')await new Promise(resolve=>pending.push(resolve));if(mode==='lost')throw Error('lost after pending');
 return {ok:!['expired','conflict'].includes(mode),status:mode==='expired'?401:mode==='conflict'?409:200,json:async()=>({ok:true,stored:true,id:JSON.parse(opts.body).id,version:mode==='wrong-version'?'future':'draft-2026-09-30-v2-1',test:true,reading:mode==='bad-profile'?[]:mockScores(JSON.parse(opts.body))})};}});
 const selected={};for(const file of ['questions.js','nivel.js'])vm.runInContext(fs.readFileSync(__dirname+'/../consulta/nivel/'+file,'utf8'),context);
 await vm.runInContext('initialAccessCheck',context);
 return {context,get,active:()=>active,events,sent,blobs,location,selected,checkCalls:()=>accessChecks,recoverCheck:()=>{failCheck=false;},run:code=>vm.runInContext(code,context),calls:()=>calls,advance:ms=>{clock+=ms;elapsed+=ms;},mode:v=>mode=v,release:()=>pending.splice(0).forEach(fn=>fn())};
}
(async()=>{
 const {validatePlacement}=await import('../api/_placement.mjs');
 const editFocus=await setup('');
 editFocus.get('start').onclick();
 assert.equal(editFocus.active(),editFocus.get('progress'),'Starting moves to the section heading');
 const [field,neighbor]=editFocus.get('stage').children.slice(2);
 const radio=field.children[1].children[0],clear=field.children.at(-1);
 const neighborRadio=neighbor.children[1].children[0];
 radio.checked=true;radio.onchange();neighborRadio.checked=true;neighborRadio.onchange();
 clear.focus();clear.onclick();
 assert.equal(editFocus.active(),clear,'Clearing keeps focus on the same button');
 assert.equal(editFocus.get('stage').children[2],field,'Clearing must not rebuild the field');
 assert.equal(radio.checked,false);
 assert.equal(neighborRadio.checked,true);
 assert.equal(editFocus.run('answers[0][0]'),null);
 editFocus.get('stop').onclick();
 assert.equal(editFocus.active(),editFocus.get('progress'),'Section transition still moves to the heading');
 const choiceControl=editFocus.get('writing-choice');choiceControl.focus();
 for(const value of ['0','1','','0']){
  choiceControl.value=value;choiceControl.onchange();
  assert.equal(editFocus.get('writing-choice'),choiceControl,'Switching tasks keeps the same select');
  assert.equal(editFocus.active(),choiceControl,'Switching tasks keeps the select focused');
  if(value==='0'){const area=editFocus.get('writing');if(!area.value){area.value='First draft';area.oninput();}else assert.equal(area.value,'First draft');}
 }
 const ui=await setup(),{get,run}=ui;assert.match(get('mode').textContent,/límite de envío/,'Personal access shows its server-checked deadline before starting');assert.equal(ui.location.hash,'');
 const unload=()=>{let prevented=false;ui.events.beforeunload({preventDefault(){prevented=true;}});return prevented;};
 assert.equal(unload(),false);get('start').onclick();get('test').onsubmit({preventDefault(){}});assert.equal(unload(),false,'Visited empty block must not warn');
 await get('send').onclick();assert.equal(ui.calls(),0,'Consent required');get('consent').checked=true;await get('send').onclick();assert.equal(ui.calls(),0,'Blank not sent');
 run('answers.forEach(a=>a.fill(3))');await get('send').onclick();assert.equal(ui.calls(),0,'Unknown-only not sent');
 run("writingTask=0;writing[0]='<img src=x onerror=alert(1)>';review()");
 assert.equal(get('scores').children.length,0,'No score before sending');assert.equal(get('review').children.some(n=>n.textContent==='<img src=x onerror=alert(1)>'),true,'Writing rendered as text');
 const edits=get('review').children.filter(n=>n.textContent?.endsWith('ändern'));assert.equal(edits.length,4);edits[0].onclick();assert.equal(run('step'),0);assert.equal(get('test').hidden,false,'Edit before initial send');
 run('review()');await get('send').onclick();assert.equal(ui.calls(),1);assert.equal(get('send').disabled,false);
 assert.equal(get('review').children.filter(n=>n.textContent?.endsWith('ändern')).every(n=>n.disabled),true);
 run("writing[0]='Changed'");await get('send').onclick();assert.equal(ui.calls(),1,'Changed uncertain retry blocked');
 run("writing[0]='<img src=x onerror=alert(1)>'");ui.mode('ok');await get('send').onclick();assert.equal(ui.calls(),2);assert.equal(ui.sent[0],ui.sent[1]);assert.equal(get('send').disabled,true);assert.equal(unload(),false);
 await get('send').onclick();assert.equal(ui.calls(),2,'Stored lock');get('download').onclick();const report=await ui.blobs[0].text();assert.equal(report.includes(ui.run('token')),false);assert.equal(report.includes('token'),false);
 const beginner=await setup();beginner.get('beginner').onclick();assert.equal(beginner.run('path'),'beginner');assert.equal(beginner.get('test').hidden,true);assert.equal(beginner.get('scores').children.length,0);beginner.get('consent').checked=true;beginner.mode('ok');await beginner.get('send').onclick();assert.equal(JSON.parse(beginner.sent[0]).writingTask,null);assert.equal(beginner.get('scores').children.length,0);
 const preview=await setup('');preview.get('consent').checked=true;preview.run("writingTask=0;writing[0]='Hallo'");await preview.get('send').onclick();assert.equal(preview.calls(),0,'Preview never sends');
 const reload=await setup('');assert.equal(reload.run('token'),null);assert.equal(reload.run('hasLanguageEvidence()'),false,'No invented recovery');
 for(const deviceOffset of [-86400000,86400000]){const skewed=await setup(accessHash(),{deviceOffset});assert.equal(skewed.run('accessReady'),true,'Device clock must not reject server-valid access');skewed.get('beginner').onclick();skewed.get('consent').checked=true;skewed.mode('ok');await skewed.get('send').onclick();assert.equal(skewed.run('stored'),true);}
 const checkFailure=await setup(accessHash(),{failCheck:true});assert.equal(checkFailure.get('submit-area').hidden,true);assert.equal(checkFailure.get('retry-access').hidden,false);checkFailure.run("writingTask=0;writing[0]='Preserved before check'");checkFailure.recoverCheck();await checkFailure.get('retry-access').onclick();assert.equal(checkFailure.run('accessReady'),true);assert.equal(checkFailure.run('writing[0]'),'Preserved before check');assert.equal(checkFailure.checkCalls(),2);assert.equal(checkFailure.calls(),0,'Access retry never submits answers');
 for(const hash of ['#abc.'+'a'.repeat(64),accessHash({expires:TEST_NOW}),accessHash({issued:TEST_NOW-86400000,expires:TEST_NOW}),accessHash({issued:TEST_NOW+1,expires:TEST_NOW+86400001}),accessHash({version:'future'}),accessHash({id:'wrong'})]){
  const expired=await setup(hash);assert.equal(expired.location.hash,'');assert.equal(expired.run('accessReady'),false);assert.equal(expired.get('submit-area').hidden,true);assert.match(expired.get('mode').textContent,/enlace personal nuevo/);expired.get('beginner').onclick();expired.get('consent').checked=true;await expired.get('send').onclick();assert.equal(expired.calls(),0,'Invalid/expired invitation must not allow a send');
 }
 const during=await setup();during.run("writingTask=0;writing[0]='Conserved draft'");during.get('consent').checked=true;during.advance(86400000);await during.get('send').onclick();assert.equal(during.calls(),0,'Expiry while answering is checked before the first request');assert.equal(during.run('writing[0]'),'Conserved draft');assert.match(during.get('save-status').textContent,/Descarga/);
 const resumed=await setup();resumed.advance(86400000);resumed.events.focus();assert.equal(resumed.get('submit-area').hidden,true,'Returning to an expired tab updates access before more work');
 const uncertainExpired=await setup();uncertainExpired.get('consent').checked=true;uncertainExpired.run("writingTask=0;writing[0]='Original'");await uncertainExpired.get('send').onclick();uncertainExpired.advance(86400000);await uncertainExpired.get('send').onclick();assert.equal(uncertainExpired.calls(),1,'Expired uncertain attempt cannot create another request');assert.notEqual(uncertainExpired.run('attempted'),null,'Unknown storage evidence survives expiry');assert.match(uncertainExpired.get('save-status').textContent,/comprobar ese intento/);
 const double=await setup();double.get('consent').checked=true;double.run("writingTask=0;writing[0]='Hallo'");double.mode('pending');
 const first=double.get('send').onclick();await double.get('send').onclick();assert.equal(double.calls(),1,'Double-click must submit once');double.mode('ok');double.release();await first;
 const pendingSuccess=await setup();pendingSuccess.get('consent').checked=true;pendingSuccess.run("writingTask=0;writing[0]='Pending success'");pendingSuccess.mode('pending');const acceptedSend=pendingSuccess.get('send').onclick();pendingSuccess.advance(86400000);pendingSuccess.events.focus();pendingSuccess.mode('ok');pendingSuccess.release();await acceptedSend;assert.equal(pendingSuccess.run('stored'),true);assert.match(pendingSuccess.get('mode').textContent,/Respuestas guardadas/,'Confirmed save supersedes the in-flight expiry warning');
 const pendingExpiry=await setup();pendingExpiry.get('consent').checked=true;pendingExpiry.run("writingTask=0;writing[0]='Pending'");pendingExpiry.mode('pending');const pendingSend=pendingExpiry.get('send').onclick();pendingExpiry.advance(86400000);pendingExpiry.events.focus();pendingExpiry.mode('lost');pendingExpiry.release();await pendingSend;assert.match(pendingExpiry.get('save-status').textContent,/comprobar ese intento/);assert.equal(pendingExpiry.get('send').disabled,true);
 for(const mode of ['expired','conflict']){const fail=await setup();fail.get('consent').checked=true;fail.run("writingTask=0;writing[0]='Hallo'");fail.mode(mode);await fail.get('send').onclick();assert.equal(fail.run('stored'),false);assert.equal(fail.get('send').disabled,true);await fail.get('send').onclick();assert.equal(fail.calls(),1);}

 const badText=await setup();badText.get('consent').checked=true;badText.run("writingTask=0;writing[0]='Hallo'+String.fromCharCode(11)+'Ralph'");
 await badText.get('send').onclick();assert.equal(badText.calls(),0,'Control characters must be correctable before any send');assert.equal(badText.run('attempted'),null);
 badText.run("writing[0]='Hallo Ralph'");badText.mode('ok');await badText.get('send').onclick();assert.equal(badText.run('stored'),true);
 const rejected=await setup();rejected.get('consent').checked=true;rejected.run("writingTask=0;writing[0]='Original'");rejected.mode('definitive');await rejected.get('send').onclick();assert.equal(rejected.run('attempted'),null);assert.equal(rejected.get('review').children.filter(n=>n.textContent?.endsWith('ändern')).every(n=>!n.disabled),true);
 rejected.run("writing[0]='Corrected'");rejected.mode('ok');await rejected.get('send').onclick();assert.equal(rejected.run('stored'),true);
 const earlierUnknown=await setup();earlierUnknown.get('consent').checked=true;earlierUnknown.run("writingTask=0;writing[0]='Original'");await earlierUnknown.get('send').onclick();earlierUnknown.mode('definitive');await earlierUnknown.get('send').onclick();assert.notEqual(earlierUnknown.run('attempted'),null,'Later rejection cannot resolve an earlier Unknown');earlierUnknown.run("writing[0]='Changed'");await earlierUnknown.get('send').onclick();assert.equal(earlierUnknown.calls(),2,'Changed retry after Unknown remains blocked');
 const wrongVersion=await setup();wrongVersion.get('consent').checked=true;wrongVersion.run("writingTask=0;writing[0]='Hallo'");wrongVersion.mode('wrong-version');await wrongVersion.get('send').onclick();assert.equal(wrongVersion.run('stored'),false);
 const badProfile=await setup();badProfile.get('consent').checked=true;badProfile.run("writingTask=0;writing[0]='Hallo'");badProfile.mode('bad-profile');await badProfile.get('send').onclick();assert.equal(badProfile.run('stored'),false,'Missing server profile cannot confirm success');
 const choice=await setup();choice.run("step=3;writingTask=0;writing[0]='Hallo';render()");
 const choose=value=>{choice.get('writing-choice').value=value;choice.get('writing-choice').onchange();};
 choose('1');assert.equal(choice.run('writingTask'),1);assert.equal(choice.run('writing[0]'),'Hallo','Switching tasks preserves the first draft');assert.equal(choice.get('writing').value,'');
 choice.get('writing').value='Zweite Schreibprobe';choice.get('writing').oninput();
 choose('');assert.equal(choice.run('writingTask'),null);assert.equal(choice.run('writing[1]'),'Zweite Schreibprobe','Skipping preserves drafts');assert.equal(choice.run('hasLanguageEvidence()'),false,'Unselected drafts are not submitted evidence');
 choice.get('consent').checked=true;await choice.get('send').onclick();assert.equal(choice.calls(),0,'Drafts alone cannot submit when writing is skipped');
 choice.get('download').onclick();const skippedReport=JSON.parse(await choice.blobs.at(-1).text());assert.deepEqual(skippedReport.writing,['','','']);assert.equal(skippedReport.writingStatus,'not_assessed');assert.deepEqual(skippedReport.unsentWritingDrafts,['Hallo','Zweite Schreibprobe',''],'Download clearly separates unsent drafts from the chosen sample');
 choose('0');assert.equal(choice.get('writing').value,'Hallo','Returning to the first task restores its draft');
 choose('1');assert.equal(choice.get('writing').value,'Zweite Schreibprobe','Returning to the second task restores its draft');
 choice.run('review()');assert.equal(choice.get('review').children.some(n=>n.textContent==='Hallo'),false,'Review contains only the chosen sample');
 await choice.get('send').onclick();const chosenBody=JSON.parse(choice.sent[0]);assert.deepEqual(chosenBody.writing,['','Zweite Schreibprobe','']);assert.equal(chosenBody.writingTask,1);assert.equal('unsentWritingDrafts' in chosenBody,false);assert.notEqual(validatePlacement(chosenBody),null,'Preserved drafts do not break the single-sample API contract');
 choice.mode('ok');await choice.get('send').onclick();assert.equal(choice.sent[0],choice.sent[1],'Retry keeps the exact selected sample');assert.equal(choice.run('stored'),true);
 let draftUnload=false;choice.events.beforeunload({preventDefault(){draftUnload=true;}});assert.equal(draftUnload,true,'Unsent drafts remain protected after the selected sample is stored');
 choice.get('download').onclick();const chosenReport=JSON.parse(await choice.blobs.at(-1).text());assert.deepEqual(chosenReport.writing,['','Zweite Schreibprobe','']);assert.deepEqual(chosenReport.unsentWritingDrafts,['Hallo','','']);assert.equal(chosenReport.submissionState,'confirmed');assert.equal(chosenReport.writingStatus,'pending_teacher_review');
 console.log('PLACEMENT UI 2.1 PASS: consent, blank/unknown, edit/review, text escaping, no early scores, uncertain/exact retry, stored lock, beginner, preview no send, early expiry/deadline/focus checks, expiry preserves drafts/unknown evidence, reload loss, token-free download, preserved task drafts, selected-only evidence/submission, separate draft export, unload protection');
})().catch(e=>{console.error(e);process.exitCode=1;});
