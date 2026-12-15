'use strict';
const {validatedRows} = require('./owner-reservation-preflight.cjs');
const scope={store:'TEST',month:'2099-04'};
const fixture=()=>{
 const base={...scope,snapshot:'verified-test-snapshot',total:2};
 return {...base,pages:[1,2].map(page=>({...base,page,pageCount:2,rows:[{store:'TEST',date:'2099-04-01',id:String(page)}]}))};
};
if(validatedRows(fixture(),scope).length!==2) throw Error('happy path');
for(const mutate of [
 x=>x.pages.pop(), x=>x.pages.reverse(), x=>x.pages[1].rows[0].id='1',
 x=>x.pages[1].rows[0].date='2099-04-31',x=>x.pages[1].rows[0].date='2099-05-01',
 x=>x.pages[0].rows[0].store='ELSE',x=>x.pages[0].snapshot='changed',
 x=>x.total=3,x=>x.snapshot='',x=>x.pages[0].rows=[]
]) {
 const input=fixture(); mutate(input); let rejected=false;
 try { validatedRows(input,scope); } catch (e) { rejected=true; }
 if(!rejected) throw Error('bad input accepted');
}
console.log('PASS: complete snapshot and 10 fail-closed fixtures');
