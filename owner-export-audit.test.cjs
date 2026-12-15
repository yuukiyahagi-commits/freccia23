'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {audit}=require('./owner-export-audit.cjs');
const scope={store:'TEST',month:'2000-02'};
const manifest=(bytes,total=2)=>({...scope,total,verified:true,allStaff:true,closed:true,
 sha256:createHash('sha256').update(bytes).digest('hex'),staff:[
  {id:'T000',name:'Demo Owner',role:'owner'},{id:'TA',name:'Demo A',role:'contractor'},
  {id:'TB',name:'Demo B',role:'contractor'}]});
const header='予約番号,ステータス,スタッフ名,来店日,予約時メニュー,会計時メニュー,備考';
const single='パーソナルトレーニングのみ45分',pair='ペアトレーニングのみ60分';
const row='R1,会計済み,Demo A,20000229,'+single+',,"test, ""quoted""\r\nline"';
const second='R2,会計済み,Demo B,20000228,'+pair+',,';
const make=(a=row,b=second,h=header)=>Buffer.from([h,a,b,''].join('\r\n'));
const check=(bytes,n=2)=>audit(bytes,manifest(bytes,n),scope);
const good=make(),m=manifest(good),report=check(good);
assert.equal(report.readOnly,true);assert.equal(report.deliveryAllowed,false);
assert.equal(report.classified,2);assert.equal(report.reviewCount,0);
assert.deepEqual(report.provisionalCounts,[
 {trainerId:'TA',csvCounts:{s45:1,s60:0,s75:0,p45:0,p60:0}},
 {trainerId:'TB',csvCounts:{s45:0,s60:0,s75:0,p45:0,p60:1}}
]);
assert.deepEqual(check(Buffer.concat([Buffer.from([239,187,191]),good])),report);
const cp=Buffer.from('975c96f194d48d862c83588365815b835e83582c8358835e8362837496bc2c9788935893fa2c975c96f18e9e8381836a8385815b0d0a53312c89ef8c768dcf82dd2c44656d6f20412c32303030303232392c8370815b835c8369838b8367838c815b836a8393834f82cc82dd343595aa0d0a','hex');
assert.equal(check(cp,1).encoding,'shift_jis');assert.equal(check(cp,1).classified,1);
const examples=[second.replace('R2','R3').replace('Demo B','Demo Owner'),
 second.replace('R2','R4').replace('会計済み','受付待ち'),
 second.replace('R2','R5').replace('会計済み','当日キャンセル'),
 second.replace('R2','R6').replace('会計済み','不明'),
 second.replace('R2','R7').replace(pair,'別メニュー'),
 second.replace('R2','R8').replace(',,',','+single+',')];
const mixed=check(Buffer.from([header,row,second,...examples].join('\n')),8);
assert.equal(mixed.ownerRows,1);assert.equal(mixed.classified,2);assert.equal(mixed.reviewCount,5);
assert.deepEqual(mixed.review,{pending:1,cancellation:1,status:1,menu:1,accountingMismatch:1});
assert.equal(mixed.deliveryAllowed,false);
assert(!JSON.stringify(mixed).includes('Demo'));
const categories=[single,single.replace('45','60'),single.replace('45','75'),pair.replace('60','45'),pair];
const all=check(Buffer.from([header,...categories.map((menu,i)=>second.replace('R2','ID'+i).replace(pair,menu))].join('\n')),5);
assert.deepEqual(Object.values(all.provisionalCounts[1].csvCounts),[1,1,1,1,1]);
const bad=[
 ()=>audit(make(row,second.replace(pair,single)),m,scope),
 ...[{store:'other'},{month:'2000-03'},{closed:false},{allStaff:false},{verified:false},{total:3},{total:1},{total:0},
     {sha256:''},{staff:m.staff.slice(1)},{staff:[...m.staff,{...m.staff[1],id:'TC',name:'Ｄｅｍｏ A'}]},
     {staff:[...m.staff,{...m.staff[1],name:'Demo C'}]}].map(patch=>()=>audit(good,{...m,...patch},scope)),
 ...[make(row,row),make(row,second.replace('R2','R1')),make(row,second.replace('R2','')),
     make(row,second.replace('20000228','20000230')),make(row,second.replace('20000228','20000301')),
     make(row,second.replace('Demo B','unknown')),make(row,second+','),
     make(row,second,header.replace('備考','予約番号')),make(row,second,header.replace('来店日','別の日')),
     make(row,second+'"'),make(row,second+'""x'),make(row,second+'\x00'),
     Buffer.concat([Buffer.from([239,187,191,255]),good])].map(bytes=>()=>check(bytes))
];
for(const run of bad)assert.throws(run,/^(Error: )?(Export audit|Reservation input) stopped:/);
console.log('PASS: UTF-8, BOM, CP932, 5 categories, owner exclusion, 5 review buckets, '+bad.length+' rejected cases');
