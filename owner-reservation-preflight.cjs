'use strict';
// Pure preflight. Call only with authenticated provider facts, never guessed metadata.
// Provider must expose one stable snapshot token (or a separately verified immutable export),
// filtered total, and page sequence. An adapter that cannot prove these must stop.
function validatedRows(input, expected) {
  const fail = reason => { throw new Error('Reservation input stopped: '+reason); };
  const {store, month} = expected;
  if (typeof store !== 'string' || !store || !/^20\d\d-(0[1-9]|1[012])$/.test(month)) fail('scope');
  if (!input || input.store !== store || input.month !== month ||
      typeof input.snapshot !== 'string' || !input.snapshot.trim() ||
      !Number.isSafeInteger(input.total) || input.total < 0 ||
      !Array.isArray(input.pages) || !input.pages.length) fail('unverified manifest');
  const out=[], ids=new Set();
  input.pages.forEach((p, i)=>{
    if (!p || p.page !== i+1 || p.pageCount !== input.pages.length ||
        p.snapshot !== input.snapshot || p.total !== input.total ||
        p.store !== store || p.month !== month || !Array.isArray(p.rows) ||
        (!p.rows.length && (input.total !== 0 || input.pages.length !== 1))) fail('incomplete paging');
    for (const r of p.rows) {
      if (!r || typeof r.id !== 'string' || !r.id || r.id.trim() !== r.id || ids.has(r.id)) fail('missing or repeated reservation ID');
      if (r.store !== store || typeof r.date !== 'string' ||
          !/^20\d\d-\d\d-\d\d$/.test(r.date) || !r.date.startsWith(month+'-')) fail('row scope');
      const d=new Date(r.date+'T00:00:00Z');
      if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==r.date) fail('visit date');
      ids.add(r.id); out.push(r);
    }
  });
  if (out.length !== input.total) fail('total mismatch');
  return out;
}
module.exports = {validatedRows};
