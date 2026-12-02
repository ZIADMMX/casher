const { db } = require('../connection');
const { addColumnIfMissing } = require('./helpers');

// Client trust account (money held for a client, kept apart from the office's own money) and official fee invoices.
// Safe to run on every start: tables are IF NOT EXISTS and the backfill skips rows already copied.
function ensureLegalPractice(dbInstance = db) {
  const hasCases = dbInstance.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'legal_cases'").get();
  if (!hasCases) return;

  dbInstance.exec(`
    CREATE TABLE IF NOT EXISTS client_trust_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      case_id INTEGER,
      type TEXT NOT NULL CHECK(type IN ('deposit', 'expense', 'fees_transfer', 'refund')),
      amount REAL NOT NULL CHECK(amount > 0),
      description TEXT,
      financial_id INTEGER,
      invoice_id INTEGER,
      user_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
      FOREIGN KEY (case_id) REFERENCES legal_cases(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_trust_customer ON client_trust_transactions(customer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_trust_financial ON client_trust_transactions(financial_id);

    CREATE TABLE IF NOT EXISTS legal_fee_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      case_id INTEGER NOT NULL,
      client_id INTEGER NOT NULL,
      issue_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'issued' CHECK(status IN ('issued', 'void')),
      fees_net REAL NOT NULL DEFAULT 0,
      vat_rate REAL NOT NULL DEFAULT 0,
      vat_amount REAL NOT NULL DEFAULT 0,
      fees_total REAL NOT NULL DEFAULT 0,
      expenses_total REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      settled_from_trust REAL NOT NULL DEFAULT 0,
      notes TEXT,
      eta_status TEXT CHECK(eta_status IN ('pending', 'submitted', 'valid', 'invalid', 'rejected', 'cancelled', 'failed')),
      eta_document_json TEXT,
      eta_document_uuid TEXT,
      eta_long_id TEXT,
      eta_error TEXT,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (case_id) REFERENCES legal_cases(id) ON DELETE RESTRICT,
      FOREIGN KEY (client_id) REFERENCES customers(id) ON DELETE RESTRICT,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_case ON legal_fee_invoices(case_id);
    CREATE INDEX IF NOT EXISTS idx_fee_invoices_eta ON legal_fee_invoices(eta_status);

    CREATE TABLE IF NOT EXISTS legal_fee_invoice_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('time', 'expense', 'fee')),
      source_id INTEGER,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      amount REAL NOT NULL CHECK(amount >= 0),
      FOREIGN KEY (invoice_id) REFERENCES legal_fee_invoices(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_fee_invoice_lines_invoice ON legal_fee_invoice_lines(invoice_id);
  `);

  addColumnIfMissing('lawyer_time_logs', 'invoice_id', 'INTEGER', dbInstance);
  addColumnIfMissing('case_financials', 'invoice_id', 'INTEGER', dbInstance);

  // Old deposits and the expenses taken from them were mixed into case_financials: copy them into the trust account once.
  // The balance can already be negative for a client whose expenses were never covered; that is shown, not hidden.
  dbInstance.exec(`
    INSERT INTO client_trust_transactions
      (customer_id, case_id, type, amount, description, financial_id, user_id, created_at)
    SELECT c.client_id, f.case_id,
           CASE WHEN f.type = 'retainer_deposit' THEN 'deposit' ELSE 'expense' END,
           f.amount, f.description, f.id, f.user_id, COALESCE(f.date, f.created_at)
    FROM case_financials f
    JOIN legal_cases c ON c.id = f.case_id
    WHERE (f.type = 'retainer_deposit' OR (f.type IN ('court_fee', 'expert_fee', 'announcement_fee', 'other_expense') AND f.paid_by_client = 1))
      AND NOT EXISTS (SELECT 1 FROM client_trust_transactions t WHERE t.financial_id = f.id)
  `);
}

module.exports = { ensureLegalPractice };
