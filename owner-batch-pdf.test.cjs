'use strict';
// node owner-batch-pdf.test.cjs — test real batch logic with synthetic DOM and PDF libraries.
// This does NOT verify Chromium, actual file bytes, fonts or browser download permissions.
const html = require('node:fs').readFileSync(require('node:path').join(__dirname,'freccia_invoice_4.html'),'utf8');
const src = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).join("\n").split("\nif (isLocalOwnerEnvironment()) {\n  loadTrainers();")[0];
if(src.includes('window.FRECCIA_TEST_API')) throw Error('startup boundary changed');
async function test(opts={}) {
  let events=[], captures=0;
  const element={textContent:'',disabled:false,querySelectorAll:()=>[{scrollHeight:opts.overflow?1200:1010}]};
  const window={jspdf:{jsPDF:class{addImage(){events.push('page')} save(name){events.push(name)}}},html2canvas:async()=>{if(opts.fail2 && ++captures===2)throw Error('render failed'); return {toDataURL:()=>''}}};
  const doc={getElementById:()=>element};const batch={year:2099,month:5,expectedTrainerIds:['A','B','C'],records:[]};
  const master=[];
  for(const id of batch.expectedTrainerIds) {
    master.push({id,trainerNumber:id,name:'テスト '+id,rate45:1000,rate60:2000,rate75:3000,ratePair45:2500,ratePair60:3500,rateCounselSuccess:1500,rateCounselFail:1000,rateGoogleReview:100,rateTraining:2000,rateTransport:200,withholding:false});
    batch.records.push({trainerId:id,targetYear:2099,targetMonth:5,s45:1,s60:0,s75:0,p45:0,p60:0,trainingHours:0,trainDays:0,cs:0,cf:0,gr:0,commitFee:0,specialFee:0,invoiceDate:'2099-06-01',csvCounts:{s45:1,s60:0,s75:0,p45:0,p60:0},expectedTotal:1000});
  }
  const app=new Function('window','document','location','confirm','master','batch',src+'\ncurrentUser="admin";trainers=master;ownerBatch=prepareOwnerBatch(batch,trainers); return generateOwnerBatch();');
  await app(window,doc,{protocol:'file:'},()=>true,master,batch);return {events,msg:element.textContent};
}
async function main() {
  const ok=await test(), overflow=await test({overflow:true}), fail=await test({fail2:true});
  const want=['page','page','page',...['A','B','C'].map(id=>'2099年05月分請求書_テスト'+id+'.pdf')];
  if(JSON.stringify(ok.events)!==JSON.stringify(want)) throw Error('batch failed: '+ok.msg);
  if(overflow.events.length || !overflow.msg.includes('用紙を超えました')) throw Error('overflow safety failed');
  if(fail.events.join(',')!=='page' || !fail.msg.includes('render failed')) throw Error('partial download');
  return 'PASS: batch revalidation and mocked PDF/download path';
}
main().then(console.log).catch(error=>{ console.error(error); process.exitCode=1; });
