'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openOwnerLedger}=require('./owner-sqlite-ledger.cjs');
const {reconcileInvoice}=require('./owner-delivery-guard.cjs');
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'freccia-ledger-'));
 let ledger;
 try{
  const db=path.join(dir,'ledger.sqlite');
  ledger=openOwnerLedger(db);
  const input={month:'2099-01',trainerId:'TEST',hash:'a'.repeat(64),recipient:'test@example.invalid',folderId:'TEST',invoiceId:'TEST'};
  const hit=id=>({id,hash:input.hash}); let drive=null,mail=null,saves=0,sends=0;
  const inspect=async()=>({drive,mail});
  const actions={save:async()=>{saves++;drive=hit('file');return 'file';},send:async()=>{sends++;throw Error('lost acknowledgement');}};
  await assert.rejects(reconcileInvoice(input,ledger,inspect,actions),/lost acknowledgement/);
  ledger.close();ledger=openOwnerLedger(db);
  await assert.rejects(reconcileInvoice(input,ledger,inspect,actions),/mail status unresolved/);
  mail=hit('mail');
  assert.equal((await reconcileInvoice(input,ledger,inspect,actions)).status,'already-complete');
  assert.deepEqual([saves,sends],[1,1]);
  const other=openOwnerLedger(db);
  try {assert.equal(ledger.cas('race',0,{version:1}),true);assert.equal(other.cas('race',0,{version:1}),false);}
  finally{other.close();}
 }finally{if(ledger)ledger.close();fs.rmSync(dir,{recursive:true,force:true});}
}
main().then(()=>console.log('PASS: SQLite reopen and uncertain provider result')).catch(error=>{console.error(error);process.exitCode=1;});
