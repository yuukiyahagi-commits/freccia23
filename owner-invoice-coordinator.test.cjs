'use strict';
const assert=require('node:assert/strict');
const {coordinateInvoice}=require('./owner-invoice-coordinator.cjs');
async function tests(){
 const pdf=Buffer.from('%PDF-fixture');const job={month:'2099-01',trainerId:'TEST',invoiceId:'T-1',folderId:'F1',senderAccountId:'G1',recipient:'test@example.invalid',filename:'2099年01月分請求書_テスト.pdf',bytes:pdf};
 const drive={...job,id:'D',mimeType:'application/pdf',trashed:false};
 const mail={...job,id:'M',mimeType:'application/pdf',sent:true,accountId:job.senderAccountId,to:[job.recipient],cc:[],bcc:[],attachmentCount:1};
 let dr=[],mr=[],writes=0, row=null, stable=true, lost=false;
 const open=arr=>({authoritative:true,complete:stable,candidates:arr});
 const providers={drive:{lookup:async()=>open(dr),save:async()=>{writes++;dr=[drive];return 'D';}},
    mail:{lookup:async()=>open(mr),send:async()=>{writes++;mr=[mail];if(lost)throw Error('lost');return 'M';}}};
 const ledger={read:async()=>row,cas:async(k,v,n)=>{if((row?.version||0)!==v)return false;row=n;return true;}};
 const opts={dryRun:false,approvedConfiguration:true,ledger};
 assert.equal((await coordinateInvoice(job,providers)).status,'absent');
 dr=[drive];assert.equal((await coordinateInvoice(job,providers)).status,'drive-present');
 mr=[mail];assert.equal((await coordinateInvoice(job,providers)).status,'already-complete');
 assert.equal(writes,0);
 mr=[{...mail,bcc:['other@example.invalid']}];await assert.rejects(coordinateInvoice(job,providers),/envelope/);
 mr=[{...mail,bytes:Buffer.from('%PDF-other')}];await assert.rejects(coordinateInvoice(job,providers),/conflict/);
 mr=[mail,mail];await assert.rejects(coordinateInvoice(job,providers),/ambiguous/);
 mr=[];stable=false;await assert.rejects(coordinateInvoice(job,providers),/incomplete/);
 stable=true;dr=[];await assert.rejects(coordinateInvoice(job,providers,{dryRun:false}),/not approved/);
 lost=true;await assert.rejects(coordinateInvoice(job,providers,opts),/lost/);
 assert.equal(row.stage,'sending');
 assert.equal((await coordinateInvoice(job,providers,opts)).status,'already-complete');
 assert.equal(row.stage,'done');assert.equal(writes,2);
}
tests().then(()=>console.log('PASS: provider dry-run, envelope/hash rejection, unknown-send recovery')).catch(e=>{console.error(e);process.exitCode=1;});
