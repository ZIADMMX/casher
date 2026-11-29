// One place that decides HOW a write unit of work runs, so services stop re-deciding it with a bare db.transaction().
//  - the outermost call takes the write lock up front (BEGIN IMMEDIATE), so a read-then-write flow can never fail halfway
//    with SQLITE_BUSY_SNAPSHOT when another connection (backup worker, LAN host) wrote in between;
//  - nested calls become savepoints, so a service can call a repository that has its own transaction safely;
//  - afterCommit() holds side effects (events, printing, cache clears) until the data is really saved, and drops them on rollback.
const managers = new WeakMap();

class TransactionManager {
  #db;
  #depth = 0;
  #hooks = [];

  constructor(db) {
    this.#db = db;
  }

  get active() {
    return this.#depth > 0;
  }

  run(fn) {
    const tx = this.#db.transaction(fn);
    const outermost = this.#depth === 0;
    const mark = this.#hooks.length;
    this.#depth += 1;
    let result;
    try {
      // The `typeof` guard keeps test doubles that only implement transaction() working.
      result = outermost && typeof tx.immediate === 'function' ? tx.immediate() : tx();
    } catch (err) {
      this.#hooks.length = mark;
      throw err;
    } finally {
      this.#depth -= 1;
    }
    if (outermost) this.#flush();
    return result;
  }

  // Drop-in for db.transaction(fn): returns a function that runs fn through run().
  wrap(fn) {
    return (...args) => this.run(() => fn(...args));
  }

  afterCommit(hook) {
    if (this.#depth === 0) return hook();
    this.#hooks.push(hook);
    return undefined;
  }

  #flush() {
    for (const hook of this.#hooks.splice(0)) {
      try { hook(); } catch (err) { console.error('[transaction] afterCommit hook failed:', err?.message || err); }
    }
  }
}

function transactionOf(db) {
  let m = managers.get(db);
  if (!m) { m = new TransactionManager(db); managers.set(db, m); }
  return m;
}

module.exports = { TransactionManager, transactionOf };
