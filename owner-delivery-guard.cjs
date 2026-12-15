'use strict';
// Local owner worker only. No provider credentials or built-in production transport.
// The caller must verify all batch approvals & PDF contents first. This is only a replay guard.
// store.read(key): null if absent; throw on failure. store.cas(key, version, next):
// atomic, durable, return true only after commit. A missing row has version 0.
// inspect() must freshly reconcile BOTH providers, including exact PDF bytes, folder,
// month, recipient, attachment and CC/BCC. Per provider return null ONLY on proven absence,
// {id, hash} on one exact match; throw on conflict, multiple matches or uncertain lookup.
// A pending write never retries from absence: reconcile by actual provider ID or halt.
// Do not use a memory store, browser localStorage or a different ledger per run in production.
function stop(reason) { throw new Error('Invoice stopped: ' + reason); }
function validId(x) { return typeof x === 'string' && x.trim() === x && x.length > 0; }

async function reconcileInvoice(input, store, inspect, actions) {
  const { month, trainerId, hash, recipient, folderId, invoiceId } = input;
  if (!/^20\d\d-(0[1-9]|1[012])$/.test(month) || typeof month !== 'string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(trainerId) || !validId(trainerId) || trainerId === 'T000' ||
      typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) ||
      !validId(recipient) || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(recipient) ||
      !validId(folderId) || !validId(invoiceId)) stop('incomplete identity');
  const key = month + ':' + trainerId;
  const identity = JSON.stringify([key, hash, recipient, folderId, invoiceId]);
  let row = await store.read(key);
  if (row !== null && (!row || row.identity !== identity ||
      !Number.isSafeInteger(row.version) || row.version < 1 ||
      !['saving','saved','sending','done'].includes(row.stage) ||
      (row.stage !== 'saving' && !validId(row.driveId)) ||
      (row.stage === 'done' && !validId(row.mailId)))) stop('changed or invalid ledger');
  async function commit(stage, driveId, mailId) {
    const version = row === null ? 0 : row.version;
    const next = { identity, version: version + 1, stage, driveId, mailId };
    if (await store.cas(key, version, next) !== true) stop('concurrent run or unconfirmed commit');
    row = next;
  }
  async function check() {
    const snapshot = await inspect();
    for (const side of ['drive','mail']) {
      const item = snapshot && snapshot[side];
      if (!snapshot || (item !== null && (!item || !validId(item.id) || item.hash !== hash)))
        stop('unknown or divergent ' + side);
    }
    if (snapshot.mail && !snapshot.drive) stop('mail without Drive record');
    if (row && ((row.driveId && row.driveId !== snapshot.drive?.id) ||
        (row.mailId && row.mailId !== snapshot.mail?.id))) stop('prior proof missing or changed');
    return snapshot;
  }
  let proof = await check();
  if (proof.mail) {
    if (row?.stage !== 'done') await commit('done', proof.drive.id, proof.mail.id);
    return { status: 'already-complete', key };
  }
  if (row?.stage === 'sending' || row?.stage === 'done') stop('mail status unresolved');
  if (!proof.drive) {
    if (row !== null) stop('Drive status unresolved');
    await commit('saving', null, null);
    const id = await actions.save();
    if (!validId(id)) stop('save not acknowledged');
    proof = await check();
    if (proof.drive?.id !== id || proof.mail) stop('unexpected state after save');
  }
  const driveId = proof.drive.id;
  if (row?.stage !== 'saved') await commit('saved', driveId, null);
  await commit('sending', driveId, null);
  const beforeSend = await check();
  if (beforeSend.mail) stop('mail appeared before send');
  const mailId = await actions.send(driveId);
  if (!validId(mailId)) stop('send not acknowledged');
  proof = await check();
  if (proof.mail?.id !== mailId) stop('mail not verified');
  await commit('done', driveId, mailId);
  return { status: 'completed', key };
}

module.exports = { reconcileInvoice };
