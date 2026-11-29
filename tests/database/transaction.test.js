const Database = require('better-sqlite3');
const { transactionOf } = require('../../electron/database/transaction');

function fresh() {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE t (n INTEGER)');
  return db;
}
const count = (db) => db.prepare('SELECT COUNT(*) AS c FROM t').get().c;

describe('TransactionManager', () => {
  test('commits all writes together, and rolls all back when one step throws', () => {
    const db = fresh();
    const tx = transactionOf(db);
    tx.run(() => { db.prepare('INSERT INTO t VALUES (1)').run(); db.prepare('INSERT INTO t VALUES (2)').run(); });
    expect(count(db)).toBe(2);
    expect(() => tx.run(() => { db.prepare('INSERT INTO t VALUES (3)').run(); throw new Error('boom'); })).toThrow('boom');
    expect(count(db)).toBe(2);
  });

  test('the outermost call takes the write lock up front; nested calls do not', () => {
    const db = fresh();
    const real = db.transaction.bind(db);
    const modes = [];
    db.transaction = (fn) => { const t = real(fn); return Object.assign((...a) => { modes.push('deferred'); return t(...a); }, { immediate: (...a) => { modes.push('immediate'); return t.immediate(...a); } }); };
    const tx = transactionOf(db);
    tx.run(() => { tx.run(() => db.prepare('INSERT INTO t VALUES (1)').run()); });
    expect(modes).toEqual(['immediate', 'deferred']);
  });

  test('a failed nested step rolls back alone when the caller handles the error', () => {
    const db = fresh();
    const tx = transactionOf(db);
    tx.run(() => {
      db.prepare('INSERT INTO t VALUES (1)').run();
      try { tx.run(() => { db.prepare('INSERT INTO t VALUES (2)').run(); throw new Error('inner'); }); } catch { /* handled */ }
    });
    expect(db.prepare('SELECT n FROM t').all()).toEqual([{ n: 1 }]);
  });

  test('afterCommit hooks run once after commit, and are dropped on rollback or a rolled-back nested step', () => {
    const db = fresh();
    const tx = transactionOf(db);
    const ran = [];
    tx.run(() => {
      tx.afterCommit(() => ran.push('outer'));
      try { tx.run(() => { tx.afterCommit(() => ran.push('inner')); throw new Error('x'); }); } catch { /* handled */ }
      expect(ran).toEqual([]); // nothing fires while the transaction is still open
    });
    expect(ran).toEqual(['outer']);
    expect(() => tx.run(() => { tx.afterCommit(() => ran.push('lost')); throw new Error('y'); })).toThrow();
    expect(ran).toEqual(['outer']);
    tx.afterCommit(() => ran.push('now')); // outside a transaction there is nothing to wait for
    expect(ran).toEqual(['outer', 'now']);
  });

  test('wrap() is a drop-in for db.transaction(fn) and passes arguments through', () => {
    const db = fresh();
    const insertMany = transactionOf(db).wrap((rows) => rows.forEach((n) => db.prepare('INSERT INTO t VALUES (?)').run(n)));
    insertMany([1, 2, 3]);
    expect(count(db)).toBe(3);
  });
});
