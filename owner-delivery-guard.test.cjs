'use strict';
// node owner-delivery-guard.test.cjs — simulated providers only; no network.
const { reconcileInvoice } = require('./owner-delivery-guard.cjs');
const input = {month:'2099-05', trainerId:'DEMO', recipient:'demo@example.invalid',
  folderId:'test-folder', invoiceId:'test-only', hash:'a'.repeat(64)};
const hit = id => ({id, hash:input.hash});
function assert(x, msg) { if (!x) throw new Error(msg); }
async function rejects(promise, msg) {
  try { await promise; } catch (error) { assert(error.message.includes(msg), error.message); return; }
  throw new Error('Expected stop: ' + msg);
}
function fixture() {
  let row = null;
  const env = { drive:null, mail:null, saves:0, sends:0 };
  const db = { read:async () => row, cas:async (key,v,next) => {
    if ((row?.version || 0) !== v) return false;
    row = next; return true;
  }};
  const actions = {
    save:async () => { env.saves++; env.drive=hit('FILE'); return 'FILE'; },
    send:async id => { assert(id==='FILE','wrong attachment'); env.sends++; env.mail=hit('MAIL'); return 'MAIL'; }
  };
  const run = (overrides={}) => reconcileInvoice({...input,...overrides}, db,
    async () => ({drive:env.drive,mail:env.mail}), actions);
  return {env, actions, run, db};
}
async function tests() {
  let f=fixture();
  await f.run(); await f.run();
  assert(f.env.saves===1 && f.env.sends===1,'repeat');
  await rejects(f.run({recipient:'changed@example.invalid'}),'changed');
  await rejects(f.run({hash:'b'.repeat(64)}),'changed');
  f.env.mail=null;
  await rejects(f.run(),'prior proof');
  f=fixture(); f.env.drive=hit('FILE'); f.env.mail=hit('MAIL');
  await f.run(); assert(!f.env.saves && !f.env.sends,'archive');
  f=fixture(); f.env.drive=hit('FILE');
  await f.run(); assert(!f.env.saves && f.env.sends===1,'resume');
  f=fixture(); f.env.mail=hit('MAIL'); await rejects(f.run(),'without Drive');
  f=fixture(); f.env.drive=undefined; await rejects(f.run(),'unknown');
  f=fixture(); f.env.drive={id:'FILE',hash:'0'.repeat(64)}; await rejects(f.run(),'divergent');
  f=fixture(); f.actions.save=async()=>{f.env.saves++; throw Error('timeout');};
  await rejects(f.run(),'timeout'); await rejects(f.run(),'Drive status');
  assert(f.env.saves===1 && !f.env.sends,'retried unknown save');
  f=fixture(); f.actions.send=async()=>{f.env.sends++; throw Error('timeout');};
  await rejects(f.run(),'timeout'); await rejects(f.run(),'mail status');
  f.env.mail=hit('MAIL'); await f.run();
  assert(f.env.sends===1,'retried unknown send');
  f=fixture(); f.db.cas=async()=>false; await rejects(f.run(),'concurrent');
  assert(!f.env.saves && !f.env.sends,'write without lock');
  f=fixture(); const settled=await Promise.allSettled([f.run(),f.run()]);
  assert(settled.some(x=>x.status==='fulfilled') && f.env.saves===1 && f.env.sends===1,'race');
  f=fixture(); await rejects(f.run({month:'2099-00'}),'identity');
  await rejects(f.run({trainerId:'T000'}),'identity');
  f=fixture(); f.actions.save=async()=>{ f.env.drive=hit('FILE'); return 'DIFFERENT'; };
  await rejects(f.run(),'unexpected'); assert(!f.env.sends,'unverified file sent');
  return 'PASS: simulated invoice delivery guard';
}
tests().then(console.log).catch(error=>{ console.error(error); process.exitCode=1; });
