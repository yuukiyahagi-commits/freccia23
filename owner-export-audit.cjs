'use strict';
// Read-only, local audit. No network, credentials, automatic posting or invoice creation.
// The caller verifies the private manifest against an independently checked, authenticated
// all-staff export for the closed month. Never infer scope, total or hash from the input CSV.
// Run: node owner-export-audit.cjs STORE YYYY-MM /private/export.csv /private/manifest.json
// Manifest: {store, month, total, sha256, closed:true, allStaff:true, verified:true,
//   staff:[{name, id, role:"owner"|"contractor"}]}. No real data in this repository.
// A digest pins bytes AFTER a trusted capture. It does not authenticate their origin.
// CLI: 0=structural checks only, 1=blocked input, 2=manual review. No exit code
// authorizes payment, upload or sending. Keep output private; it includes staff IDs.
// Counts are provisional. Unknown statuses/menus, cancellations, mismatched accounting
// menus and pending visits require review; never derive final pay from this diagnostic.
const {createHash}=require('node:crypto');
const {validatedRows}=require('./owner-reservation-preflight.cjs');
const fail=reason=>{throw new Error('Export audit stopped: '+reason);};
const normalize=s=>s.normalize('NFKC').replace(/[\s\u3000]+/g,'');
const menus=new Map([
 ['パーソナルトレーニングのみ45分','s45'],['パーソナルトレーニングのみ60分','s60'],
 ['パーソナルトレーニングのみ75分','s75'],['ペアトレーニングのみ45分','p45'],['ペアトレーニングのみ60分','p60']
]);
function parse(text){
 const result=[];let row=[],value='',quote=false,closed=false;
 function field(){row.push(value);value='';closed=false;}
 function end(){field();result.push(row);row=[];}
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quote){
   if(c!=='"')value+=c;
   else if(text[i+1]==='"'){value+='"';i++;}
   else{quote=false;closed=true;}
  }else if(c===',')field();
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;end();}
  else if(closed)fail('characters after quote');
  else if(c==='"'){if(value)fail('misplaced quote');quote=true;}
  else value+=c;
 }
 if(quote)fail('unclosed quote');
 if(row.length||value||closed)end();
 return result;
}
function audit(bytes,m,scope){
 if(!scope||typeof scope.store!=='string'||!scope.store.trim()||scope.store!==scope.store.trim()||
    typeof scope.month!=='string'||!/^20\d\d-(0[1-9]|1[012])$/.test(scope.month))fail('scope');
 const jpMonth=new Date(Date.now()+9*3600000).toISOString().slice(0,7);
 if(scope.month>=jpMonth)fail('not a closed calendar month');
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>32*1024*1024)fail('input size');
 if(!m||m.store!==scope.store||m.month!==scope.month||m.closed!==true||m.allStaff!==true||m.verified!==true||
    !Number.isSafeInteger(m.total)||m.total<=0||!Array.isArray(m.staff)||!m.staff.length||
    m.sha256!==createHash('sha256').update(bytes).digest('hex'))fail('scope, proof or digest');
 const names=new Map(),ids=new Set(),counts=new Map();
 let owners=0;
 for(const s of m.staff){
  if(!s||typeof s.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(s.id)||ids.has(s.id)||
     typeof s.name!=='string'||!normalize(s.name)||names.has(normalize(s.name))||
     !['owner','contractor'].includes(s.role)||(s.role==='contractor'&&s.id==='T000'))fail('staff map');
  ids.add(s.id);names.set(normalize(s.name),s);
  if(s.role==='owner')owners++;
  else counts.set(s.id,{s45:0,s60:0,s75:0,p45:0,p60:0});
 }
 if(owners!==1||!counts.size)fail('staff scope');
 let text,encoding='utf-8';
 try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes);}
 catch{
  if(bytes.subarray(0,3).toString('hex')==='efbbbf')fail('broken UTF-8');
  encoding='shift_jis';
  try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes);}catch{fail('encoding');}
 }
 if(/[\u0000\ufffd]/.test(text))fail('corrupt text');
 const parsed=parse(text);
 if(parsed.length!==m.total+1)fail('physical record count');
 const h=parsed.shift().map(k=>k.normalize('NFKC').trim());
 const required=['予約番号','ステータス','スタッフ名','来店日','予約時メニュー'];
 for(const k of [...required,'会計時メニュー']){
  const n=h.filter(x=>x===k).length;
  if(n>1||(n===0&&required.includes(k)))fail('column contract');
 }
 const rows=parsed.map(row=>{
  if(row.length!==h.length)fail('row width');
  const at=k=>row[h.indexOf(k)]??'';
  const date=at('来店日'),id=at('予約番号');
  if(!/^\d{8}$/.test(date)||!id||/[\s\u0000-\u001f]/.test(id))fail('date or ID syntax');
  const staff=names.get(normalize(at('スタッフ名')));
  if(!staff)fail('unmapped staff');
  return {id,store:m.store,date:date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6),
   staff,status:normalize(at('ステータス')),menu:normalize(at('予約時メニュー')),actual:normalize(at('会計時メニュー'))};
 });
 const base={store:m.store,month:m.month,total:m.total,snapshot:m.sha256};
 const checked=validatedRows({...base,pages:[{...base,page:1,pageCount:1,rows}]},scope);
 let ownerRows=0,classified=0;
 const review={pending:0,cancellation:0,status:0,menu:0,accountingMismatch:0};
 for(const r of checked){
  if(r.staff.role==='owner'){ownerRows++;continue;}
  if(r.status.includes('キャンセル'))review.cancellation++;
  else if(r.status==='受付待ち')review.pending++;
  else if(r.status!=='会計済み')review.status++;
  else if(!menus.has(r.menu))review.menu++;
  else if(r.actual&&r.actual!==r.menu)review.accountingMismatch++;
  else {counts.get(r.staff.id)[menus.get(r.menu)]++;classified++;}
 }
 const reviewCount=Object.values(review).reduce((a,b)=>a+b,0);
 if(ownerRows+classified+reviewCount!==m.total)fail('reconciliation');
 return {readOnly:true,deliveryAllowed:false,encoding,total:m.total,ownerRows,classified,reviewCount,review,
  provisionalCounts:[...counts].map(([trainerId,csvCounts])=>({trainerId,csvCounts}))};
}
module.exports={audit};
if(require.main===module){
 const fs=require('node:fs');
 const [store,month,csv,manifest]=process.argv.slice(2);
 try{
  if(process.argv.length!==6||!csv||!manifest||fs.statSync(csv).size>32*1024*1024||fs.statSync(manifest).size>1024*1024)fail('arguments or size');
  const result=audit(fs.readFileSync(csv),JSON.parse(fs.readFileSync(manifest,'utf8')),{store,month});
  console.log(JSON.stringify(result,null,2));if(result.reviewCount)process.exitCode=2;
 }catch(e){const msg=String(e.message);console.error(/^(Export audit|Reservation input) stopped: /.test(msg)?msg:'Export audit stopped: file or manifest');process.exitCode=1;}
}
