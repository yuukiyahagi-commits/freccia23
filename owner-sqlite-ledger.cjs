'use strict';
// Node with node:sqlite. Pass an owner-only directory on local durable storage.
// No WAL sharing via synced folders or network filesystems. No implicit migration.
function openOwnerLedger(path) {
  const { DatabaseSync } = require('node:sqlite');
  const fs=require('node:fs'), paths=require('node:path');
  if(!paths.isAbsolute(path) || path===':memory:') throw Error('absolute ledger path required');
  const dir=fs.lstatSync(paths.dirname(path));
  if (!dir.isDirectory() || typeof process.getuid!=='function' ||
      dir.uid!==process.getuid() || (dir.mode & 0o077)) throw Error('owner-only ledger directory required');
  const fd=fs.openSync(path,fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_RDWR,0o600);
  try {
    const info=fs.fstatSync(fd);
    if(!info.isFile() || info.uid!==process.getuid() || (info.mode&0o077) || info.nlink!==1) throw Error('unsafe ledger file');
  } finally { fs.closeSync(fd); }
  const db=new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS invoices (key TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK(version > 0), body TEXT NOT NULL);');
  const read=db.prepare('SELECT version,body FROM invoices WHERE key=?');
  const insert=db.prepare('INSERT INTO invoices(key,version,body) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING');
  const update=db.prepare('UPDATE invoices SET version=?,body=? WHERE key=? AND version=?');
  return {
    read(key) {
      const row=read.get(key);
      if(!row) return null;
      const body=JSON.parse(row.body);
      if(body.version!==row.version) throw Error('ledger version mismatch');
      return body;
    },
    cas(key, previous, next) {
      if(!Number.isSafeInteger(previous)||previous<0||!Number.isSafeInteger(next.version)||next.version!==previous+1) throw Error('invalid ledger version');
      const body=JSON.stringify(next);
      const result=previous===0?insert.run(key,next.version,body):update.run(next.version,body,key,previous);
      return result.changes===1;
    },
    close(){db.close();}
  };
}
module.exports={openOwnerLedger};
