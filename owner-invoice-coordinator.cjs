'use strict';
const {createHash}=require('node:crypto');
const {reconcileInvoice}=require('./owner-delivery-guard.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
function stop(reason){throw Error('Invoice preflight stopped: '+reason);}
function canonicalAddress(x){return String(x??'').trim().toLowerCase();}
function verifiedCandidates(result, side, job, expectedHash) {
 if(!result || result.complete!==true || result.authoritative!==true || !Array.isArray(result.candidates)) stop(side+' lookup incomplete');
 if(result.candidates.length>1) stop(side+' ambiguous');
 if(!result.candidates.length) return null;
 const x=result.candidates[0];
 if(!x || typeof x.id!=='string' || !x.id.trim() || x.invoiceId!==job.invoiceId || x.filename!==job.filename ||
    !Buffer.isBuffer(x.bytes) || hash(x.bytes)!==expectedHash) stop(side+' invoice or attachment conflict');
 if(side==='drive' && (x.folderId!==job.folderId || x.mimeType!=='application/pdf' || x.trashed!==false)) stop('Drive destination mismatch');
 if(side==='mail' && (x.accountId!==job.senderAccountId || x.sent!==true || !Array.isArray(x.to) ||
    x.to.length!==1 || canonicalAddress(x.to[0])!==canonicalAddress(job.recipient) ||
    !Array.isArray(x.cc) || x.cc.length || !Array.isArray(x.bcc) || x.bcc.length ||
    x.attachmentCount!==1 || x.mimeType!=='application/pdf')) stop('mail envelope mismatch');
 return {id:x.id,hash:expectedHash};
}
// Concrete execution contract around the ledger. Connectors/adapters must be authenticated with
// a fixed account, never mark a partial result authoritative, and never retry a mutating call.
// For ambiguous response or non-indexed just-sent mail, probe by immutable provider ID; otherwise
// throw and reconcile later, never send again. Identifier lookup must also detect conflicting candidates.
async function coordinateInvoice(job, providers, opts={dryRun:true}) {
 if(!job || !/^20\d\d-(0[1-9]|1[012])$/.test(job.month) || !/^[A-Za-z0-9_-]{1,80}$/.test(job.trainerId) ||
    job.trainerId==='T000' || !job.invoiceId || !job.folderId || !job.senderAccountId ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(job.recipient) ||
    !job.filename?.startsWith(job.month.slice(0,4)+'年'+job.month.slice(5)+'月分請求書_') ||
    !/^[^/\\\u0000-\u001f]+\.pdf$/.test(job.filename) || !Buffer.isBuffer(job.bytes) ||
    job.bytes.subarray(0,5).toString()!=='%PDF-') stop('unverified invoice identity or PDF');
 const pdf=Buffer.from(job.bytes), attachmentHash=hash(pdf);
 const criteria={month:job.month,trainerId:job.trainerId,invoiceId:job.invoiceId,filename:job.filename,
  folderId:job.folderId,recipient:job.recipient,senderAccountId:job.senderAccountId,hash:attachmentHash};
 const hints={driveId:null,mailId:null};
 const inspect=async()=>{
  const [drive,mail]=await Promise.all([providers.drive.lookup(criteria,hints.driveId),providers.mail.lookup(criteria,hints.mailId)]);
  const snapshot={drive:verifiedCandidates(drive,'drive',criteria,attachmentHash),
    mail:verifiedCandidates(mail,'mail',criteria,attachmentHash)};
  if(snapshot.mail&&!snapshot.drive) stop('sent email without verified accounting copy');
  return snapshot;
 };
 if(opts.dryRun!==false) {
   const x=await inspect();
   return {status:x.mail?'already-complete':x.drive?'drive-present':'absent',readOnly:true};
 }
 if(opts.approvedConfiguration!==true || !opts.ledger) stop('execution not approved or durable ledger unavailable');
 return reconcileInvoice(criteria,opts.ledger,inspect,{
   async save(){const id=await providers.drive.save(criteria,Buffer.from(pdf));hints.driveId=id;return id;},
   async send(driveId){const id=await providers.mail.send(criteria,Buffer.from(pdf),driveId);hints.mailId=id;return id;}
 });
}
module.exports={coordinateInvoice};
