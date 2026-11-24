const { db } = require('../database/connection');

/**
 * Dental Repository (قاعدة بيانات عيادة الأسنان)
 * إدارة الجداول الحقيقية لملفات المرضى، التاريخ الطبي، رسم الأسنان، وسجل الإجراءات، والموافقات
 */

function ensureDentalTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dental_medical_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL UNIQUE,
      allergies_json TEXT DEFAULT '[]',
      chronic_diseases_json TEXT DEFAULT '{}',
      medications_json TEXT DEFAULT '[]',
      is_pregnant_nursing INTEGER DEFAULT 0,
      doctor_notes TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_teeth_chart (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      tooth_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'sound',
      surfaces_json TEXT DEFAULT '{}',
      diagnosis TEXT,
      is_in_plan INTEGER DEFAULT 0,
      plan_procedure TEXT,
      plan_price REAL DEFAULT 0,
      plan_status TEXT DEFAULT 'pending',
      notes TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(patient_id, tooth_number),
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_tooth_procedures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      tooth_number INTEGER NOT NULL,
      procedure_name TEXT NOT NULL,
      doctor_name TEXT,
      performed_at TEXT NOT NULL,
      cost REAL DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_consents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      consent_type TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_signed INTEGER NOT NULL DEFAULT 0,
      signed_date TEXT,
      policy_version TEXT,
      policy_date TEXT,
      is_minor INTEGER DEFAULT 0,
      guardian_name TEXT,
      signature_data TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(patient_id, consent_type),
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_patient_profile (
      patient_id INTEGER PRIMARY KEY,
      birth_date TEXT,
      guardian_name TEXT,
      guardian_phone TEXT,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_procedure_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'سن',
      price REAL NOT NULL DEFAULT 0 CHECK(price >= 0),
      duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK(duration_minutes > 0),
      recall_months INTEGER,
      reviewed INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS dental_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      taken_at TEXT,
      data_url TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ended_at DATETIME,
      complaint TEXT,
      exam TEXT,
      diagnosis TEXT,
      plan TEXT,
      doctor_name TEXT,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_plan_meta (
      patient_id INTEGER PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_plan_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      option TEXT NOT NULL DEFAULT 'A' CHECK(option IN ('A', 'B')),
      phase INTEGER NOT NULL DEFAULT 1,
      phase_title TEXT,
      tooth INTEGER,
      procedure TEXT NOT NULL,
      surfaces TEXT,
      price REAL NOT NULL DEFAULT 0 CHECK(price >= 0),
      discount REAL NOT NULL DEFAULT 0 CHECK(discount >= 0),
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'approved', 'scheduled', 'done', 'cancelled')),
      is_extra INTEGER NOT NULL DEFAULT 0,
      doctor TEXT,
      sale_id INTEGER,
      visit_id INTEGER,
      done_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_visit_rx (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visit_id INTEGER NOT NULL,
      drug TEXT NOT NULL,
      dose TEXT,
      days TEXT,
      FOREIGN KEY (visit_id) REFERENCES dental_visits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_installment_plans (
      patient_id INTEGER PRIMARY KEY,
      count INTEGER NOT NULL,
      first_due TEXT NOT NULL,
      base_balance REAL NOT NULL,
      paid_before REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_doctor_payouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doctor_id INTEGER NOT NULL,
      period_from TEXT NOT NULL,
      period_to TEXT NOT NULL,
      amount REAL NOT NULL CHECK(amount > 0),
      method TEXT NOT NULL DEFAULT 'cash',
      notes TEXT,
      paid_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (doctor_id) REFERENCES dental_doctors(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS dental_doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      specialty TEXT NOT NULL DEFAULT 'طبيب أسنان عام',
      percent REAL NOT NULL DEFAULT 0 CHECK(percent >= 0 AND percent <= 100),
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS dental_chair_meta (
      resource_id INTEGER PRIMARY KEY,
      room TEXT,
      FOREIGN KEY (resource_id) REFERENCES appointment_resources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dental_access_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT,
      patient_id INTEGER NOT NULL,
      patient_name TEXT,
      action TEXT NOT NULL,
      at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS dental_lab_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      work_type TEXT NOT NULL,
      shade TEXT,
      lab_name TEXT,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent', 'arrived', 'fitted', 'redo')),
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES customers(id) ON DELETE CASCADE
    );
  `);
  const addColumn = (table, column, ddl) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  };
  addColumn("dental_lab_orders", "cost", "REAL NOT NULL DEFAULT 0");
  addColumn("dental_lab_orders", "doctor", "TEXT");
  addColumn("dental_doctors", "deduct_lab", "INTEGER NOT NULL DEFAULT 1");
  addColumn("dental_images", "kind", "TEXT NOT NULL DEFAULT 'xray'");
  addColumn("dental_images", "tooth", "INTEGER");
  addColumn("dental_images", "thumb_url", "TEXT");
}

// Auto-create tables on load
ensureDentalTables();

// The old build seeded these demo patients into every database (and again on every launch). Removed once, only when untouched by real use.
const DEMO_PATIENTS = [
  ['سارة محمود الشناوي', '01000000123'], ['يوسف أحمد الشامي', '01112223334'], ['محمود حسن', '01112348890'],
  ['ليلى عادل', '01223456789'], ['مروة جمال', '01098765432'],
];
function purgeDemoData() {
  ensureDentalTables();
  if (db.prepare("SELECT 1 FROM dental_settings WHERE key = 'demo_purged'").get()) return 0;
  const demoInvoice = /^INV-20\d\d-00\d$/;
  const dentalTables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'dental_%'").all()
    .map((t) => t.name).filter((n) => n !== 'dental_visit_rx' && db.prepare(`PRAGMA table_info(${n})`).all().some((c) => c.name === 'patient_id'));
  let removed = 0;
  db.transaction(() => {
    for (const [name, phone] of DEMO_PATIENTS) {
      for (const c of db.prepare('SELECT id FROM customers WHERE name = ? AND phone = ?').all(name, phone)) {
        const realSale = db.prepare('SELECT invoice_number FROM sales WHERE customer_id = ?').all(c.id).some((x) => !demoInvoice.test(String(x.invoice_number || '')));
        if (realSale || db.prepare('SELECT 1 FROM appointments WHERE customer_id = ? LIMIT 1').get(c.id)) continue;
        db.prepare('DELETE FROM dental_visit_rx WHERE visit_id IN (SELECT id FROM dental_visits WHERE patient_id = ?)').run(c.id);
        for (const t of dentalTables) db.prepare(`DELETE FROM ${t} WHERE patient_id = ?`).run(c.id);
        db.prepare('DELETE FROM customer_payments WHERE customer_id = ?').run(c.id);
        db.prepare('DELETE FROM sales WHERE customer_id = ?').run(c.id);
        db.prepare('DELETE FROM customers WHERE id = ?').run(c.id);
        removed += 1;
      }
    }
    db.prepare('INSERT OR REPLACE INTO dental_settings (key, value) VALUES (?, ?)').run('demo_purged', new Date().toISOString());
  })();
  return removed;
}
try {
  const n = purgeDemoData();
  if (n) console.warn(`[Dental DB] removed ${n} demo patients left by the old seed`);
} catch (err) {
  console.warn('[Dental DB] demo cleanup skipped:', err.message);
}

// FDI numbering: permanent teeth 11-18/21-28/31-38/41-48, primary teeth 51-55/61-65/71-75/81-85
function isValidTooth(n) {
  const q = Math.floor(n / 10);
  const i = n % 10;
  if (!Number.isInteger(n)) return false;
  if (q >= 1 && q <= 4) return i >= 1 && i <= 8;
  if (q >= 5 && q <= 8) return i >= 1 && i <= 5;
  return false;
}

// --- Medical History ---
function getMedicalHistory(patientId) {
  ensureDentalTables();
  const row = db.prepare('SELECT * FROM dental_medical_history WHERE patient_id = ?').get(patientId);
  if (!row) {
    return {
      allergies: [],
      chronicDiseases: { diabetes: false, bloodPressure: false, heart: false, bloodThinning: false, liver: false, kidney: false },
      medications: [],
      isPregnantOrNursing: false,
      doctorNotes: '',
    };
  }
  return {
    allergies: JSON.parse(row.allergies_json || '[]'),
    chronicDiseases: JSON.parse(row.chronic_diseases_json || '{}'),
    medications: JSON.parse(row.medications_json || '[]'),
    isPregnantOrNursing: Boolean(row.is_pregnant_nursing),
    doctorNotes: row.doctor_notes || '',
  };
}

function saveMedicalHistory(patientId, data) {
  ensureDentalTables();
  const allergiesJson = JSON.stringify(data.allergies || []);
  const chronicDiseasesJson = JSON.stringify(data.chronicDiseases || {});
  const medicationsJson = JSON.stringify(data.medications || []);
  const isPregnant = data.isPregnantOrNursing ? 1 : 0;
  const notes = data.doctorNotes || '';

  const stmt = db.prepare(`
    INSERT INTO dental_medical_history (patient_id, allergies_json, chronic_diseases_json, medications_json, is_pregnant_nursing, doctor_notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(patient_id) DO UPDATE SET
      allergies_json = excluded.allergies_json,
      chronic_diseases_json = excluded.chronic_diseases_json,
      medications_json = excluded.medications_json,
      is_pregnant_nursing = excluded.is_pregnant_nursing,
      doctor_notes = excluded.doctor_notes,
      updated_at = CURRENT_TIMESTAMP
  `);
  stmt.run(patientId, allergiesJson, chronicDiseasesJson, medicationsJson, isPregnant, notes);
  return getMedicalHistory(patientId);
}

// --- Teeth Chart ---
function getTeethChart(patientId) {
  ensureDentalTables();
  const rows = db.prepare('SELECT * FROM dental_teeth_chart WHERE patient_id = ?').all(patientId);
  const chart = {};
  for (const row of rows) {
    chart[row.tooth_number] = {
      toothNumber: row.tooth_number,
      status: row.status,
      surfaces: JSON.parse(row.surfaces_json || '{}'),
      diagnosis: row.diagnosis,
      isInPlan: Boolean(row.is_in_plan),
      plan: row.is_in_plan ? {
        procedure: row.plan_procedure,
        price: row.plan_price,
        status: row.plan_status,
      } : null,
      notes: row.notes,
    };
  }
  return chart;
}

function saveToothStatus(patientId, toothNumber, toothData) {
  ensureDentalTables();
  if (!isValidTooth(Number(toothNumber))) throw new Error('رقم السن غير صالح');
  const status = toothData.status || 'sound';
  const surfacesJson = JSON.stringify(toothData.surfaces || {});
  const diagnosis = toothData.diagnosis || null;
  const isInPlan = toothData.isInPlan || toothData.plan ? 1 : 0;
  const planProcedure = toothData.plan?.procedure || null;
  const planPrice = toothData.plan?.price || 0;
  const planStatus = toothData.plan?.status || 'pending';
  const notes = toothData.notes || '';

  const stmt = db.prepare(`
    INSERT INTO dental_teeth_chart (patient_id, tooth_number, status, surfaces_json, diagnosis, is_in_plan, plan_procedure, plan_price, plan_status, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(patient_id, tooth_number) DO UPDATE SET
      status = excluded.status,
      surfaces_json = excluded.surfaces_json,
      diagnosis = excluded.diagnosis,
      is_in_plan = excluded.is_in_plan,
      plan_procedure = excluded.plan_procedure,
      plan_price = excluded.plan_price,
      plan_status = excluded.plan_status,
      notes = excluded.notes,
      updated_at = CURRENT_TIMESTAMP
  `);
  stmt.run(patientId, toothNumber, status, surfacesJson, diagnosis, isInPlan, planProcedure, planPrice, planStatus, notes);
  return getTeethChart(patientId);
}

// --- Tooth Procedures History ---
function getToothProcedures(patientId, toothNumber = null) {
  ensureDentalTables();
  let query = 'SELECT * FROM dental_tooth_procedures WHERE patient_id = ?';
  const params = [patientId];
  if (toothNumber) {
    query += ' AND tooth_number = ?';
    params.push(toothNumber);
  }
  query += ' ORDER BY id DESC';
  return db.prepare(query).all(...params);
}

function addToothProcedure(patientId, data) {
  ensureDentalTables();
  const stmt = db.prepare(`
    INSERT INTO dental_tooth_procedures (patient_id, tooth_number, procedure_name, doctor_name, performed_at, cost, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    patientId,
    data.toothNumber,
    data.procedureName,
    data.doctorName || 'د. كريم الدالي',
    data.performedAt || new Date().toISOString().split('T')[0],
    data.cost || 0,
    data.notes || ''
  );
  return getToothProcedures(patientId, data.toothNumber);
}

// --- Consents ---
function getConsents(patientId) {
  ensureDentalTables();
  const rows = db.prepare('SELECT * FROM dental_consents WHERE patient_id = ?').all(patientId);
  const consents = {};
  for (const row of rows) {
    consents[row.consent_type] = {
      consentType: row.consent_type,
      isActive: Boolean(row.is_active),
      isSigned: Boolean(row.is_signed),
      signedDate: row.signed_date,
      policyVersion: row.policy_version,
      policyDate: row.policy_date,
      isMinor: Boolean(row.is_minor),
      guardianName: row.guardian_name,
      signatureData: row.signature_data,
    };
  }
  return consents;
}

function saveConsent(patientId, consentType, data) {
  ensureDentalTables();
  const isActive = data.active ?? data.isActive ? 1 : 0;
  const isSigned = data.signed ?? data.isSigned ? 1 : 0;
  const signedDate = data.signedDate || null;
  const policyVersion = data.policyVersion || '1.0';
  const policyDate = data.policyDate || '';
  const isMinor = data.isMinor ? 1 : 0;
  const guardianName = data.guardianName || null;
  const signatureData = data.signatureData || null;

  const stmt = db.prepare(`
    INSERT INTO dental_consents (patient_id, consent_type, is_active, is_signed, signed_date, policy_version, policy_date, is_minor, guardian_name, signature_data, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(patient_id, consent_type) DO UPDATE SET
      is_active = excluded.is_active,
      is_signed = excluded.is_signed,
      signed_date = excluded.signed_date,
      policy_version = excluded.policy_version,
      policy_date = excluded.policy_date,
      is_minor = excluded.is_minor,
      guardian_name = excluded.guardian_name,
      signature_data = COALESCE(excluded.signature_data, dental_consents.signature_data),
      updated_at = CURRENT_TIMESTAMP
  `);
  stmt.run(patientId, consentType, isActive, isSigned, signedDate, policyVersion, policyDate, isMinor, guardianName, signatureData);
  return getConsents(patientId);
}

// --- Seed Realistic Clinic Data (سارة الشناوي، يوسف الشامي، محمود حسن) ---
function seedRealisticClinicData() {
  // 1. Seed Patients in customers table if not exist
  const insertCustomer = db.prepare(`
    INSERT OR IGNORE INTO customers (name, phone)
    VALUES (?, ?)
  `);

  insertCustomer.run('سارة محمود الشناوي', '01000000123');
  insertCustomer.run('يوسف أحمد الشامي', '01112223334');
  insertCustomer.run('محمود حسن', '01112348890');
  insertCustomer.run('ليلى عادل', '01223456789');
  insertCustomer.run('مروة جمال', '01098765432');

  const sarah = db.prepare("SELECT id FROM customers WHERE name LIKE '%سارة%محمود%'").get();
  if (sarah) {
    const sarahId = sarah.id;

    // Patient profile (Birth date for age 32)
    db.prepare(`
      INSERT OR REPLACE INTO dental_patient_profile (patient_id, birth_date)
      VALUES (?, ?)
    `).run(sarahId, '1994-05-10');

    // Seed Sarah's Medical History
    saveMedicalHistory(sarahId, {
      allergies: ['بنسلين', 'لاتكس'],
      chronicDiseases: {
        diabetes: true,
        bloodPressure: true,
        heart: true,
        bloodThinning: false,
        liver: false,
        kidney: false,
      },
      medications: ['ميتفورمين 500 مجم', 'أملوديبين 5 مجم'],
      isPregnantOrNursing: false,
      doctorNotes: 'بياخد دوا الضغط الصبح، وبيتعب لو الجلسة طويلة.',
    });

    // Seed Sarah's Teeth Chart
    saveToothStatus(sarahId, 18, { status: 'extracted' });
    saveToothStatus(sarahId, 28, { status: 'extracted' });
    saveToothStatus(sarahId, 48, { status: 'extracted' });
    saveToothStatus(sarahId, 16, {
      status: 'affected',
      diagnosis: 'تاج بورسلين',
    });
    saveToothStatus(sarahId, 24, {
      status: 'in_plan',
      isInPlan: true,
      plan: { procedure: 'حشو كومبوزيت', price: 900, status: 'approved' },
    });
    saveToothStatus(sarahId, 46, {
      status: 'in_plan',
      isInPlan: true,
      plan: { procedure: 'حشو كومبوزيت', price: 900, status: 'scheduled' },
    });
    saveToothStatus(sarahId, 36, {
      status: 'caries',
      isInPlan: true,
      diagnosis: 'تسوس',
      surfaces: {
        occlusal: 'affected',
        distal: 'affected',
        mesial: 'sound',
        buccal: 'sound',
        lingual: 'sound',
      },
      plan: {
        procedure: 'علاج عصب — قناة واحدة',
        price: 2200,
        status: 'done',
      },
      notes: 'تسوس عميق على الإطباقي والوحشي',
    });

    // Seed Tooth Procedures
    const existingProcedures = getToothProcedures(sarahId);
    if (existingProcedures.length === 0) {
      addToothProcedure(sarahId, {
        toothNumber: 16,
        procedureName: 'تركيب تاج بورسلين',
        doctorName: 'د. هاني سامي',
        performedAt: '2 فبراير 2024',
        cost: 2500,
      });
      addToothProcedure(sarahId, {
        toothNumber: 16,
        procedureName: 'تحضير + مقاس',
        doctorName: 'د. منى سامي',
        performedAt: '18 يناير 2024',
        cost: 800,
      });
      addToothProcedure(sarahId, {
        toothNumber: 16,
        procedureName: 'علاج عصب',
        doctorName: 'د. كريم الدالي',
        performedAt: '5 يناير 2024',
        cost: 1500,
      });
      addToothProcedure(sarahId, {
        toothNumber: 36,
        procedureName: 'تسوس عميق على الإطباقي والوحشي',
        doctorName: 'د. كريم الدالي',
        performedAt: '12 نوفمبر 2026',
        cost: 400,
      });
      addToothProcedure(sarahId, {
        toothNumber: 36,
        procedureName: 'أشعة بانوراما',
        doctorName: 'د. كريم الدالي',
        performedAt: '3 مارس 2025',
        cost: 300,
      });
    }

    // Seed Sarah's Real Plan Items (Phases 1, 2, 3)
    const existingPlanCount = db.prepare('SELECT COUNT(*) AS c FROM dental_plan_items WHERE patient_id = ?').get(sarahId).c;
    if (existingPlanCount === 0) {
      db.prepare(`INSERT OR REPLACE INTO dental_plan_meta (patient_id, title) VALUES (?, ?)`).run(sarahId, 'خطة الفك السفلي والحشوات');
      const insertPlanItem = db.prepare(`
        INSERT INTO dental_plan_items (patient_id, option, phase, phase_title, tooth, procedure, surfaces, price, discount, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      // Phase 1: علاج عاجل
      insertPlanItem.run(sarahId, 'A', 1, 'علاج عاجل', 36, 'علاج عصب — قناة واحدة', '', 2200, 0, 'done');
      insertPlanItem.run(sarahId, 'A', 1, 'علاج عاجل', 46, 'حشو كومبوزيت', 'O', 900, 0, 'scheduled');
      insertPlanItem.run(sarahId, 'A', 1, 'علاج عاجل', 24, 'حشو كومبوزيت', 'M', 900, 0, 'approved');
      // Phase 2: ترميم
      insertPlanItem.run(sarahId, 'A', 2, 'ترميم', 36, 'تاج زيركون', '', 3800, 400, 'approved');
      insertPlanItem.run(sarahId, 'A', 2, 'ترميم', 16, 'استبدال تاج قديم', '', 3500, 0, 'draft');
      insertPlanItem.run(sarahId, 'A', 2, 'ترميم', 37, 'حشو عصب + تاج', '', 5200, 500, 'draft');
      // Phase 3: تجميل
      insertPlanItem.run(sarahId, 'A', 3, 'تجميل', 11, 'فينير إيماكس', 'B', 4200, 0, 'draft');
      insertPlanItem.run(sarahId, 'A', 3, 'تجميل', 21, 'فينير إيماكس', 'B', 4200, 0, 'draft');
      insertPlanItem.run(sarahId, 'A', 3, 'تجميل', null, 'تبييض بالليزر', '', 2500, 300, 'cancelled');
    }

    // Seed Sarah's Real Sales & Invoices in SQLite (Total 18,600 / Paid 16,200 / Balance 2,400)
    const existingSalesCount = db.prepare("SELECT COUNT(*) AS c FROM sales WHERE customer_id = ? AND payment_method = 'credit'").get(sarahId).c;
    if (existingSalesCount === 0) {
      const insertSale = db.prepare(`
        INSERT INTO sales (customer_id, customer_name, customer_phone, total_amount, discount, payment_method, invoice_number, created_at)
        VALUES (?, ?, ?, ?, 0, 'credit', ?, ?)
      `);
      insertSale.run(sarahId, 'علاج عصب — سن 36', '01000000123', 2200, 'INV-2026-001', '2026-11-12 10:00:00');
      insertSale.run(sarahId, 'تاج زيركون — سن 36', '01000000123', 3800, 'INV-2026-002', '2026-11-12 11:30:00');
      insertSale.run(sarahId, 'تنظيف وتلميع', '01000000123', 600, 'INV-2026-003', '2026-10-28 14:00:00');
      insertSale.run(sarahId, 'حشو كومبوزيت — سن 26', '01000000123', 900, 'INV-2025-004', '2025-06-14 16:00:00');
      insertSale.run(sarahId, 'تاج بورسلين — سن 16', '01000000123', 4500, 'INV-2024-005', '2024-02-02 12:00:00');
      insertSale.run(sarahId, 'إجراءات تشخيصية وتحاليل سابقة', '01000000123', 6600, 'INV-2023-006', '2023-11-10 11:00:00');

      const insertPayment = db.prepare(`
        INSERT INTO customer_payments (customer_id, amount, payment_method, notes, payment_date)
        VALUES (?, ?, ?, ?, ?)
      `);
      insertPayment.run(sarahId, 10000, 'cash', 'دفعة أولى', '2024-02-02 12:30:00');
      insertPayment.run(sarahId, 4000, 'card', 'دفعة ثانية', '2025-06-14 16:30:00');
      insertPayment.run(sarahId, 2200, 'cash', 'سداد علاج العصب', '2026-11-12 12:00:00');

      db.prepare(`
        INSERT OR REPLACE INTO dental_installment_plans (patient_id, count, first_due, base_balance, paid_before)
        VALUES (?, 3, '2026-12-01', 2400, 16200)
      `).run(sarahId);
    }

    // Seed Sarah's Real Images in SQLite
    const existingImagesCount = db.prepare('SELECT COUNT(*) AS c FROM dental_images WHERE patient_id = ?').get(sarahId).c;
    if (existingImagesCount === 0) {
      const insertImg = db.prepare(`
        INSERT INTO dental_images (patient_id, title, kind, tooth, taken_at, data_url)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      insertImg.run(sarahId, 'أشعة سن 36', 'xray', 36, '2026-11-12', sampleDataUrl);
      insertImg.run(sarahId, 'أشعة سن 36 قبل العصب', 'xray', 36, '2026-10-01', sampleDataUrl);
      insertImg.run(sarahId, 'صورة الابتسامة', 'photo', null, '2026-11-12', sampleDataUrl);
      insertImg.run(sarahId, 'أشعة سن 16', 'xray', 16, '2024-02-02', sampleDataUrl);
      insertImg.run(sarahId, 'أشعة أصلية', 'xray', null, '2025-03-03', sampleDataUrl);
      insertImg.run(sarahId, 'صورة الفم', 'photo', 11, '2026-10-28', sampleDataUrl);
      insertImg.run(sarahId, 'إقرار وموافقة', 'document', null, '2026-11-12', sampleDataUrl);
      insertImg.run(sarahId, 'أشعة سن 46', 'xray', 46, '2026-11-12', sampleDataUrl);
    }

    // Seed Sarah's Real Visits in SQLite
    const existingVisitsCount = db.prepare('SELECT COUNT(*) AS c FROM dental_visits WHERE patient_id = ?').get(sarahId).c;
    if (existingVisitsCount === 0) {
      const v1 = db.prepare(`
        INSERT INTO dental_visits (patient_id, started_at, doctor_name, complaint, exam, diagnosis, plan)
        VALUES (?, '2026-11-12 10:00:00', 'د. كريم الدالي', 'وجع في الضرس الأخير شمال فوق مع الأكل البارد.', 'تسوس عميق على الإطباقي، اختبار البرد إيجابي طويل.', 'التهاب لب غير قابل للرجوع — سن 36.', 'بدء علاج عصب، وتحديد ميعاد للتاج.')
      `).run(sarahId).lastInsertRowid;

      db.prepare(`INSERT INTO dental_visit_rx (visit_id, drug, dose, days) VALUES (?, ?, ?, ?)`).run(v1, 'أوجمنتين 1 جم', 'قرص كل 12 ساعة', '7');
      db.prepare(`INSERT INTO dental_visit_rx (visit_id, drug, dose, days) VALUES (?, ?, ?, ?)`).run(v1, 'كتفاست 50 مجم', 'كيس عند اللزوم بعد الأكل', '3');
    }

    // Seed Consents
    saveConsent(sarahId, 'treatment', {
      active: true,
      signed: true,
      signedDate: '12 نوفمبر 2026',
      policyVersion: '2.1',
      policyDate: '3 يناير 2026',
    });
    saveConsent(sarahId, 'whatsapp', {
      active: true,
      signed: true,
      signedDate: '12 نوفمبر 2026',
      policyVersion: '1.4',
      policyDate: '18 مارس 2026',
    });
    saveConsent(sarahId, 'photography', {
      active: false,
      signed: false,
      policyVersion: '1.2',
      policyDate: '3 يناير 2026',
    });
  }

  // Youssef (Minor)
  const youssef = db.prepare("SELECT id FROM customers WHERE name LIKE '%يوسف%الشامي%'").get();
  if (youssef) {
    const youssefId = youssef.id;
    db.prepare(`
      INSERT OR REPLACE INTO dental_patient_profile (patient_id, birth_date, guardian_name, guardian_phone)
      VALUES (?, ?, ?, ?)
    `).run(youssefId, '2014-06-20', 'أحمد محمد الشامي', '01112223334');

    saveConsent(youssefId, 'treatment', {
      active: true,
      signed: true,
      signedDate: '12 نوفمبر 2026',
      policyVersion: '2.1',
      policyDate: '3 يناير 2026',
      isMinor: true,
      guardianName: 'أحمد محمد الشامي',
    });
    saveConsent(youssefId, 'whatsapp', {
      active: true,
      signed: false,
      policyVersion: '1.4',
      policyDate: '18 مارس 2026',
      isMinor: true,
      guardianName: 'أحمد محمد الشامي',
    });
    saveConsent(youssefId, 'photography', {
      active: false,
      signed: false,
      policyVersion: '1.2',
      policyDate: '3 يناير 2026',
      isMinor: true,
      guardianName: 'أحمد محمد الشامي',
    });
  }
}

// --- Revenue leakage (فلوس بتضيع) ---
// shortcut: plan_status has no "approved" state in the UI yet, so any open plan counts; tighten once approval exists.
function getRevenueLeakage() {
  ensureDentalTables();
  // appointments.start_at is stored as UTC ISO, so compare against ISO strings (generated here, never user input).
  const nowIso = new Date().toISOString();
  const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const noFuture = `NOT EXISTS (SELECT 1 FROM appointments f WHERE f.customer_id = c.id
                      AND f.status IN ('booked', 'confirmed') AND f.start_at >= '${nowIso}')`;
  const plans = db.prepare(`
    SELECT c.id, c.name, c.phone, SUM(t.price - t.discount) AS amount, MAX(t.updated_at) AS last_at
    FROM dental_plan_items t JOIN customers c ON c.id = t.patient_id
    WHERE t.status = 'approved' AND t.price - t.discount > 0 AND ${noFuture}
    GROUP BY c.id`).all();

  const lapsed = db.prepare(`
    SELECT c.id, c.name, c.phone, MAX(a.start_at) AS last_at,
           COALESCE((SELECT AVG(p.cost) FROM dental_tooth_procedures p WHERE p.patient_id = c.id AND p.cost > 0), 0) AS amount
    FROM appointments a JOIN customers c ON c.id = a.customer_id
    WHERE a.status = 'completed' AND ${noFuture}
    GROUP BY c.id
    HAVING MAX(a.start_at) < '${ago(60)}'`).all();

  const noShows = db.prepare(`
    SELECT COALESCE(a.customer_id, -a.id) AS id, a.customer_name AS name, a.customer_phone AS phone,
           a.start_at AS last_at, s.price AS amount
    FROM appointments a JOIN appointment_services s ON s.id = a.service_id
    WHERE a.status = 'no_show' AND a.start_at >= '${ago(30)}'`).all();

  const dues = db.prepare(`
    SELECT c.id, c.name, c.phone, s.total - COALESCE(p.paid, 0) AS amount, s.last_at
    FROM customers c
    JOIN (SELECT customer_id, SUM(total_amount) AS total, MAX(created_at) AS last_at
          FROM sales WHERE payment_method = 'credit' AND customer_id IS NOT NULL GROUP BY customer_id) s ON s.customer_id = c.id
    LEFT JOIN (SELECT customer_id, SUM(amount) AS paid FROM customer_payments GROUP BY customer_id) p ON p.customer_id = c.id
    WHERE s.total - COALESCE(p.paid, 0) > 0.5`).all();

  const shape = (id, rows, estimated) => ({
    id, estimated,
    count: rows.length,
    amount: rows.reduce((n, r) => n + (r.amount || 0), 0),
    patients: rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone || null, amount: r.amount || 0, lastAt: r.last_at })),
  });
  return [
    shape('approved_unscheduled', plans, false),
    shape('missed_followup', lapsed, true),
    shape('noshow_30days', noShows, false),
    shape('pending_balances', dues, false),
  ];
}

// --- Patients list / new patient ---
const fileNo = (id) => `D-${String(id).padStart(6, '0')}`;
const normPhone = (p) => String(p || '').replace(/\D/g, '');
const ageOf = (birth) => {
  if (!birth) return null;
  const b = new Date(`${birth}T00:00:00`);
  if (Number.isNaN(b.getTime())) return null;
  const t = new Date();
  let a = t.getFullYear() - b.getFullYear();
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a -= 1;
  return a;
};
const CHRONIC_LABELS = { diabetes: 'سكر', bloodPressure: 'ضغط', heart: 'قلب', bloodThinning: 'سيولة', liver: 'كبد', kidney: 'كلى' };

// base rows with computed columns; nowIso / cutoffs are generated here, never user input
function patientsBaseSql() {
  const nowIso = new Date().toISOString();
  const lapsed = new Date(Date.now() - 60 * 864e5).toISOString();
  const adult = `${new Date().getFullYear() - 18}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
  return `
    SELECT c.id, c.name, c.phone, p.birth_date,
      (SELECT MAX(a.start_at) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS last_visit,
      (SELECT MIN(a.start_at) FROM appointments a WHERE a.customer_id = c.id AND a.status IN ('booked','confirmed') AND a.start_at >= '${nowIso}') AS next_appt,
      (SELECT r.name FROM appointments a JOIN appointment_resources r ON r.id = a.resource_id WHERE a.customer_id = c.id AND a.status IN ('booked','confirmed') AND a.start_at >= '${nowIso}' ORDER BY a.start_at LIMIT 1) AS next_chair,
      COALESCE((SELECT SUM(total_amount) FROM sales WHERE customer_id = c.id AND payment_method = 'credit'), 0)
        - COALESCE((SELECT SUM(amount) FROM customer_payments WHERE customer_id = c.id), 0) AS balance,
      CASE WHEN p.birth_date IS NOT NULL AND p.birth_date > '${adult}' THEN 1 ELSE 0 END AS is_child,
      CASE WHEN (SELECT MAX(a.start_at) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') < '${lapsed}'
            AND NOT EXISTS (SELECT 1 FROM appointments f WHERE f.customer_id = c.id AND f.status IN ('booked','confirmed') AND f.start_at >= '${nowIso}')
           THEN 1 ELSE 0 END AS needs_review
    FROM customers c LEFT JOIN dental_patient_profile p ON p.patient_id = c.id
    WHERE COALESCE(c.is_active, 1) = 1`;
}

const PATIENT_FILTERS = {
  all: '1=1',
  dues: 'balance > 0.5',
  review: 'needs_review = 1',
  children: 'is_child = 1',
};

function listPatients({ search = '', filter = 'all', page = 1, pageSize = 10 } = {}) {
  ensureDentalTables();
  const base = patientsBaseSql();
  const counts = db.prepare(`
    SELECT COUNT(*) AS \`all\`, COALESCE(SUM(balance > 0.5), 0) AS dues,
           COALESCE(SUM(needs_review), 0) AS review, COALESCE(SUM(is_child), 0) AS children
    FROM (${base})`).get();

  const where = [PATIENT_FILTERS[filter] || PATIENT_FILTERS.all];
  const params = [];
  const q = String(search || '').trim();
  if (q) {
    const digits = normPhone(q);
    where.push(`(name LIKE ? ${digits ? "OR REPLACE(REPLACE(COALESCE(phone,''),'-',''),' ','') LIKE ? OR id = ?" : ''})`);
    params.push(`%${q}%`);
    if (digits) params.push(`%${digits}%`, Number(digits.replace(/^0+/, '')) || -1);
  }
  const size = Math.min(Math.max(Number(pageSize) || 10, 1), 100);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * size;
  const total = db.prepare(`SELECT COUNT(*) AS n FROM (${base}) WHERE ${where.join(' AND ')}`).get(...params).n;
  const rows = db.prepare(`SELECT * FROM (${base}) WHERE ${where.join(' AND ')} ORDER BY id ASC LIMIT ? OFFSET ?`)
    .all(...params, size, offset);

  const history = db.prepare('SELECT allergies_json, chronic_diseases_json FROM dental_medical_history WHERE patient_id = ?');
  return {
    total, counts, page: Math.floor(offset / size) + 1, pageSize: size,
    patients: rows.map((r) => {
      const h = history.get(r.id);
      const alerts = [];
      if (h) {
        for (const a of JSON.parse(h.allergies_json || '[]')) alerts.push({ label: `حساسية ${a}`, kind: 'allergy' });
        const chronic = JSON.parse(h.chronic_diseases_json || '{}');
        for (const [k, v] of Object.entries(chronic)) if (v && CHRONIC_LABELS[k]) alerts.push({ label: CHRONIC_LABELS[k], kind: 'chronic' });
      }
      return {
        id: r.id, fileNo: fileNo(r.id), name: r.name, phone: r.phone, birthDate: r.birth_date, age: ageOf(r.birth_date),
        lastVisit: r.last_visit, nextAppt: r.next_appt, nextChair: r.next_chair, balance: Math.max(r.balance || 0, 0), alerts,
      };
    }),
  };
}

function findPatientsByPhone(phone) {
  ensureDentalTables();
  const digits = normPhone(phone);
  if (digits.length < 7) return [];
  return db.prepare(`
    SELECT c.id, c.name, (SELECT MAX(a.start_at) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS last_visit,
      (SELECT COUNT(*) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS visits
    FROM customers c
    WHERE COALESCE(c.is_active, 1) = 1 AND REPLACE(REPLACE(COALESCE(c.phone,''),'-',''),' ','') = ?
    ORDER BY c.id LIMIT 5`).all(digits)
    .map((r) => ({ id: r.id, fileNo: fileNo(r.id), name: r.name, lastVisit: r.last_visit, visits: r.visits }));
}

// Egyptian mobile: 01[0125] + 8 digits. Accepts spaces/dashes, Arabic digits, +20 / 0020 prefixes; returns 01XXXXXXXXX or null.
function normalizeEgyptPhone(raw) {
  let d = String(raw ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[\s\-().]/g, '');
  if (d.startsWith('+20')) d = `0${d.slice(3)}`;
  else if (d.startsWith('0020')) d = `0${d.slice(4)}`;
  else if (/^1[0125]\d{8}$/.test(d)) d = `0${d}`;
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}

function createPatient({ name, phone, birthDate, guardianName, guardianPhone } = {}) {
  ensureDentalTables();
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('اسم المريض مطلوب');
  if (!String(phone || '').trim()) throw new Error('رقم التليفون مطلوب');
  const cleanPhone = normalizeEgyptPhone(phone);
  if (!cleanPhone) throw new Error('رقم التليفون غير صالح، اكتب رقم موبايل مصري صحيح (مثال 01012345678)');
  const cleanGuardianPhone = String(guardianPhone || '').trim() ? normalizeEgyptPhone(guardianPhone) : null;
  if (String(guardianPhone || '').trim() && !cleanGuardianPhone) throw new Error('تليفون ولي الأمر غير صالح');
  let birth = null;
  if (birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw new Error('تاريخ الميلاد غير صالح');
    const age = ageOf(birthDate);
    if (age === null || age < 0 || age > 120) throw new Error('تاريخ الميلاد غير صالح');
    birth = birthDate;
  }
  const isMinor = birth !== null && ageOf(birth) < 18;
  const gName = String(guardianName || '').trim();
  if (isMinor && !gName) throw new Error('اسم ولي الأمر مطلوب للمريض تحت 18 سنة');
  return db.transaction(() => {
    const id = db.prepare('INSERT INTO customers (name, phone) VALUES (?, ?)').run(cleanName, cleanPhone).lastInsertRowid;
    db.prepare('INSERT INTO dental_patient_profile (patient_id, birth_date, guardian_name, guardian_phone) VALUES (?, ?, ?, ?)')
      .run(id, birth, isMinor ? gName : null, isMinor ? cleanGuardianPhone : null);
    return { id: Number(id), fileNo: fileNo(Number(id)), name: cleanName, phone: cleanPhone, age: ageOf(birth), balance: 0 };
  })();
}

// --- Reception cashier: dues + shift receipts ---
function getCashierDues() {
  ensureDentalTables();
  return db.prepare(`
    SELECT c.id, c.name, c.phone,
      ROUND(s.total - COALESCE(p.paid, 0), 2) AS balance, s.due_date, p.last_paid
    FROM customers c
    JOIN (SELECT customer_id, SUM(total_amount) AS total, MIN(due_date) AS due_date
          FROM sales WHERE payment_method = 'credit' AND customer_id IS NOT NULL GROUP BY customer_id) s ON s.customer_id = c.id
    LEFT JOIN (SELECT customer_id, SUM(amount) AS paid, MAX(payment_date) AS last_paid
               FROM customer_payments GROUP BY customer_id) p ON p.customer_id = c.id
    WHERE COALESCE(c.is_active, 1) = 1 AND s.total - COALESCE(p.paid, 0) > 0.5
    ORDER BY (s.due_date IS NULL), s.due_date, c.name`).all()
    .map((r) => ({ id: r.id, name: r.name, phone: r.phone, balance: r.balance, dueDate: r.due_date, lastPaid: r.last_paid }));
}

function getShiftReceipts(shiftId) {
  ensureDentalTables();
  if (!Number(shiftId)) return [];
  return db.prepare(`
    SELECT cp.id, cp.amount, cp.payment_method AS method, cp.notes, cp.payment_date AS paidAt, c.name
    FROM customer_payments cp JOIN customers c ON c.id = cp.customer_id
    WHERE cp.shift_id = ? ORDER BY cp.id DESC`).all(Number(shiftId));
}

// --- Clinic reports ---
// Dates are local 'YYYY-MM-DD'; `to` is exclusive. shortcut: DB timestamps are UTC, so events within 2h of local midnight can land on the neighbouring day.
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseDay = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) throw new Error('تاريخ التقرير غير صالح');
  return new Date(`${s}T00:00:00`);
};
const addDaysTo = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// A doctor is the chair's owner name (resource description) or, when empty, the chair name itself.
const DOCTOR_EXPR = "COALESCE(NULLIF(r.description, ''), r.name)";

function periodSeries(from, to, doctor = '') {
  const days = [];
  for (let d = parseDay(from); isoDay(d) < to; d = addDaysTo(d, 1)) days.push(isoDay(d));
  const idx = new Map(days.map((d, i) => [d, i]));
  const fill = (rows) => {
    const out = days.map(() => 0);
    for (const r of rows) if (idx.has(r.d)) out[idx.get(r.d)] += r.v || 0;
    return out;
  };
  // Clinic-wide revenue is cash actually collected. Per doctor there is no cash split, so it is the price of that doctor's completed visits.
  const revenue = fill(doctor ? db.prepare(`
    SELECT substr(a.start_at, 1, 10) AS d, SUM(s.price) AS v
    FROM appointments a JOIN appointment_services s ON s.id = a.service_id JOIN appointment_resources r ON r.id = a.resource_id
    WHERE a.status = 'completed' AND ${DOCTOR_EXPR} = ? AND substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ? GROUP BY d`).all(doctor, from, to)
    : db.prepare(`
    SELECT d, SUM(v) AS v FROM (
      SELECT date(created_at) AS d, total_amount AS v FROM sales WHERE payment_method != 'credit'
      UNION ALL SELECT date(payment_date) AS d, amount AS v FROM customer_payments
    ) WHERE d >= ? AND d < ? GROUP BY d`).all(from, to));
  const appt = (status) => fill(db.prepare(`
    SELECT substr(a.start_at, 1, 10) AS d, COUNT(*) AS v FROM appointments a JOIN appointment_resources r ON r.id = a.resource_id
    WHERE a.status = ? AND (? = '' OR ${DOCTOR_EXPR} = ?) AND substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ? GROUP BY d`).all(status, doctor, doctor, from, to));
  const expenses = fill(doctor ? [] : db.prepare(`
    SELECT date(created_at) AS d, SUM(amount) AS v FROM shift_expenses WHERE date(created_at) >= ? AND date(created_at) < ? GROUP BY d`).all(from, to));
  const visits = appt('completed');
  const noShows = appt('no_show');
  const sum = (a) => a.reduce((n, x) => n + x, 0);
  const done = sum(visits);
  const missed = sum(noShows);
  return {
    days, revenue, visits, noShows, expenses,
    totals: {
      revenue: sum(revenue), visits: done,
      noShowRate: done + missed ? (missed / (done + missed)) * 100 : 0,
      profit: sum(revenue) - sum(expenses),
    },
  };
}

function getClinicReport({ from, to, doctor = '' } = {}) {
  ensureDentalTables();
  const start = parseDay(from);
  const end = parseDay(to);
  const len = Math.round((end - start) / 864e5);
  if (len < 1 || len > 400) throw new Error('الفترة غير صالحة');
  const who = String(doctor || '').slice(0, 80);
  const current = periodSeries(from, to, who);
  const previous = periodSeries(isoDay(addDaysTo(start, -len)), from, who);

  const byDoctor = db.prepare(`
    SELECT ${DOCTOR_EXPR} AS who, SUM(s.price) AS amount
    FROM appointments a JOIN appointment_services s ON s.id = a.service_id JOIN appointment_resources r ON r.id = a.resource_id
    WHERE a.status = 'completed' AND substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ?
    GROUP BY who ORDER BY amount DESC LIMIT 12`).all(from, to);
  const doctors = db.prepare(`SELECT DISTINCT ${DOCTOR_EXPR} AS who FROM appointment_resources r WHERE r.resource_type = 'chair' AND r.is_active = 1 ORDER BY who`).all().map((r) => r.who);

  let procedures = who ? [] : db.prepare(`
    SELECT procedure_name AS name, SUM(cost) AS amount FROM dental_tooth_procedures
    WHERE date(performed_at) >= ? AND date(performed_at) < ? AND cost > 0
    GROUP BY procedure_name ORDER BY amount DESC LIMIT 5`).all(from, to);
  if (procedures.length === 0) {
    procedures = db.prepare(`
      SELECT s.name AS name, SUM(s.price) AS amount FROM appointments a JOIN appointment_services s ON s.id = a.service_id JOIN appointment_resources r ON r.id = a.resource_id
      WHERE a.status = 'completed' AND (? = '' OR ${DOCTOR_EXPR} = ?) AND substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ?
      GROUP BY s.name ORDER BY amount DESC LIMIT 8`).all(who, who, from, to);
  }

  // 6-month leakage trend. shortcut: plans use updated_at as the "when" and lapsed-recall has no history, so only three series are charted.
  const now = new Date();
  const trend = [];
  for (let i = 5; i >= 0; i -= 1) {
    const mStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const s = isoDay(mStart);
    const e = isoDay(mEnd);
    const dues = db.prepare(`
      SELECT COALESCE(SUM(MAX(COALESCE(s.t, 0) - COALESCE(p.t, 0), 0)), 0) AS v FROM customers c
      LEFT JOIN (SELECT customer_id, SUM(total_amount) AS t FROM sales WHERE payment_method = 'credit' AND date(created_at) < ? GROUP BY customer_id) s ON s.customer_id = c.id
      LEFT JOIN (SELECT customer_id, SUM(amount) AS t FROM customer_payments WHERE date(payment_date) < ? GROUP BY customer_id) p ON p.customer_id = c.id`).get(e, e).v;
    const missed = db.prepare(`
      SELECT COALESCE(SUM(s.price), 0) AS v FROM appointments a JOIN appointment_services s ON s.id = a.service_id
      WHERE a.status = 'no_show' AND substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ?`).get(s, e).v;
    const plans = db.prepare(`
      SELECT COALESCE(SUM(price - discount), 0) AS v FROM dental_plan_items
      WHERE status IN ('approved', 'scheduled') AND date(created_at) < ?`).get(e).v;
    trend.push({ month: mStart.toLocaleDateString('ar-EG', { month: 'short' }), dues, missed, plans });
  }
  const leakNow = getRevenueLeakage().reduce((n, c) => n + c.amount, 0);

  const pct = (a, b) => (b ? ((a - b) / b) * 100 : null);
  return {
    from, to, doctor: who, doctors, current, previous,
    deltas: {
      revenue: pct(current.totals.revenue, previous.totals.revenue),
      visits: pct(current.totals.visits, previous.totals.visits),
      noShowRate: current.totals.noShowRate - previous.totals.noShowRate,
      profit: pct(current.totals.profit, previous.totals.profit),
    },
    byDoctor: byDoctor.map((r) => ({ name: r.who, amount: r.amount })), procedures, trend, leakNow,
  };
}

/** Every appointment in the range with its doctor, chair, service and price: the table under the charts and the Excel/PDF detail sheet. */
function getReportVisits({ from, to, doctor = '' } = {}) {
  ensureDentalTables();
  parseDay(from); parseDay(to);
  const who = String(doctor || '').slice(0, 80);
  return db.prepare(`
    SELECT a.id, substr(a.start_at, 1, 10) AS day, a.start_at, a.customer_name AS patient, a.status,
           ${DOCTOR_EXPR} AS doctor, r.name AS chair, s.name AS service, s.price AS price
    FROM appointments a JOIN appointment_services s ON s.id = a.service_id JOIN appointment_resources r ON r.id = a.resource_id
    WHERE substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ? AND a.status != 'cancelled' AND (? = '' OR ${DOCTOR_EXPR} = ?)
    ORDER BY a.start_at DESC LIMIT 2000`).all(from, to, who, who);
}

// --- Lab orders (المعمل) ---
const LAB_STATUSES = ['sent', 'arrived', 'fitted', 'redo'];

function listLabOrders() {
  ensureDentalTables();
  const rows = db.prepare(`
    SELECT o.*, c.name AS patient_name, p.birth_date
    FROM dental_lab_orders o
    JOIN customers c ON c.id = o.patient_id
    LEFT JOIN dental_patient_profile p ON p.patient_id = o.patient_id
    ORDER BY (o.due_date IS NULL), o.due_date, o.id`).all();
  const today = isoDayLocal(new Date());
  const orders = rows.map((r) => {
    // only orders still out at the lab (sent / redo) can be late
    const outstanding = r.status === 'sent' || r.status === 'redo';
    const daysLate = outstanding && r.due_date && r.due_date < today
      ? Math.round((new Date(`${today}T00:00:00`) - new Date(`${r.due_date}T00:00:00`)) / 864e5) : 0;
    return {
      id: r.id, patientId: r.patient_id, patientName: r.patient_name, age: ageOf(r.birth_date),
      workType: r.work_type, shade: r.shade, labName: r.lab_name, dueDate: r.due_date,
      status: r.status, notes: r.notes, daysLate, cost: r.cost || 0, doctor: r.doctor || "",
    };
  });
  const soon = isoDayLocal(new Date(Date.now() + 3 * 864e5));
  return {
    orders,
    summary: {
      late: orders.filter((o) => o.daysLate > 0).length,
      dueSoon: orders.filter((o) => o.status === 'sent' && o.daysLate === 0 && o.dueDate && o.dueDate >= today && o.dueDate <= soon).length,
    },
  };
}

function isoDayLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createLabOrder({ patientId, workType, shade, labName, dueDate, notes, cost, doctor } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  if (!pid || !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(pid)) throw new Error('اختر المريض');
  const type = String(workType || '').trim();
  if (!type) throw new Error('نوع الشغلانة مطلوب');
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('تاريخ التسليم غير صالح');
  const labCost = cost === "" || cost == null ? 0 : Number(cost);
  if (!Number.isFinite(labCost) || labCost < 0) throw new Error("تكلفة المعمل غير صالحة");
  const id = db.prepare(`
    INSERT INTO dental_lab_orders (patient_id, work_type, shade, lab_name, due_date, notes, cost, doctor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(pid, type, String(shade || "").trim() || null, String(labName || "").trim() || null, dueDate || null, String(notes || "").trim() || null, labCost, String(doctor || "").trim() || null)
    .lastInsertRowid;
  return { id: Number(id) };
}

function setLabOrderStatus(id, status) {
  ensureDentalTables();
  if (!LAB_STATUSES.includes(status)) throw new Error('حالة الطلب غير صالحة');
  const changed = db.prepare('UPDATE dental_lab_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, Number(id)).changes;
  if (!changed) throw new Error('الطلب غير موجود');
  return { id: Number(id), status };
}

// --- Procedure price catalog (أسعار الإجراءات) ---
const PROCEDURE_CATEGORIES = ['كشف وتشخيص', 'حشو', 'علاج عصب', 'تيجان', 'جراحة', 'لثة', 'تقويم'];
const PROCEDURE_SCOPES = ['زيارة', 'سطح', 'سن', 'فك'];
// Starting prices are only a suggestion: every seeded row starts unreviewed until an admin confirms it.
const DEFAULT_PROCEDURES = [
  ['D-001', 'كشف واستشارة', 'كشف وتشخيص', 'زيارة', 300, 20, 6], ['D-002', 'أشعة بانوراما', 'كشف وتشخيص', 'زيارة', 250, 10, null],
  ['D-010', 'حشو كومبوزيت', 'حشو', 'سطح', 700, 45, 12], ['D-011', 'حشو تجميلي أمامي', 'حشو', 'سطح', 900, 50, 12],
  ['D-020', 'علاج عصب (قناة واحدة)', 'علاج عصب', 'سن', 1800, 60, 6], ['D-021', 'علاج عصب (3 قنوات)', 'علاج عصب', 'سن', 2800, 90, 6],
  ['D-030', 'تاج زيركون', 'تيجان', 'سن', 3800, 60, 12], ['D-031', 'تاج بورسلين', 'تيجان', 'سن', 2500, 60, 12],
  ['D-040', 'خلع بسيط', 'جراحة', 'سن', 500, 25, null], ['D-041', 'خلع جراحي — ضرس عقل', 'جراحة', 'سن', 1500, 45, null],
  ['D-050', 'تنظيف وتلميع', 'لثة', 'فك', 600, 40, 6], ['D-051', 'تنظيف عميق (تقليح)', 'لثة', 'فك', 1200, 60, 6],
  ['D-060', 'زرعة سن', 'جراحة', 'سن', 9000, 90, 12], ['D-070', 'تقويم — فك واحد', 'تقويم', 'فك', 12000, 45, 1],
];

function mapProcedure(r) {
  return {
    id: r.id, code: r.code, name: r.name, category: r.category, scope: r.scope, price: r.price,
    durationMinutes: r.duration_minutes, recallMonths: r.recall_months, reviewed: Boolean(r.reviewed),
  };
}

function listProcedureCatalog() {
  ensureDentalTables();
  if (db.prepare('SELECT COUNT(*) AS n FROM dental_procedure_catalog').get().n === 0) {
    const ins = db.prepare(`INSERT INTO dental_procedure_catalog (code, name, category, scope, price, duration_minutes, recall_months) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    db.transaction(() => DEFAULT_PROCEDURES.forEach((p) => ins.run(...p)))();
  }
  const rows = db.prepare('SELECT * FROM dental_procedure_catalog WHERE is_active = 1 ORDER BY code').all().map(mapProcedure);
  return { procedures: rows, categories: PROCEDURE_CATEGORIES, scopes: PROCEDURE_SCOPES, unreviewed: rows.filter((p) => !p.reviewed).length };
}

function saveProcedure(data = {}) {
  ensureDentalTables();
  const name = String(data.name || '').trim();
  if (!name) throw new Error('اسم الإجراء مطلوب');
  if (!PROCEDURE_CATEGORIES.includes(data.category)) throw new Error('اختر تصنيف الإجراء');
  const scope = PROCEDURE_SCOPES.includes(data.scope) ? data.scope : 'سن';
  const price = Number(data.price);
  if (!Number.isFinite(price) || price < 0) throw new Error('السعر غير صالح');
  const duration = Number(data.durationMinutes) || 30;
  if (!Number.isInteger(duration) || duration < 1 || duration > 480) throw new Error('مدة الإجراء غير صالحة');
  const recall = data.recallMonths === '' || data.recallMonths == null ? null : Number(data.recallMonths);
  if (recall !== null && (!Number.isInteger(recall) || recall < 1 || recall > 60)) throw new Error('مدة الاستدعاء غير صالحة');

  if (data.id) {
    const changed = db.prepare(`
      UPDATE dental_procedure_catalog SET name = ?, category = ?, scope = ?, price = ?, duration_minutes = ?, recall_months = ?,
        reviewed = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(name, data.category, scope, price, duration, recall, Number(data.id)).changes;
    if (!changed) throw new Error('الإجراء غير موجود');
    return { id: Number(data.id) };
  }
  const last = db.prepare("SELECT code FROM dental_procedure_catalog ORDER BY id DESC LIMIT 1").get();
  const next = (Number(String(last?.code || 'D-000').replace(/\D/g, '')) || 0) + 1;
  const code = `D-${String(next).padStart(3, '0')}`;
  const id = db.prepare(`
    INSERT INTO dental_procedure_catalog (code, name, category, scope, price, duration_minutes, recall_months, reviewed) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`)
    .run(code, name, data.category, scope, price, duration, recall).lastInsertRowid;
  return { id: Number(id), code };
}

function confirmProcedure(id) {
  ensureDentalTables();
  const changed = db.prepare('UPDATE dental_procedure_catalog SET reviewed = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(Number(id)).changes;
  if (!changed) throw new Error('الإجراء غير موجود');
  return { id: Number(id) };
}

// --- Clinic team, chairs, hours, settings, access log ---
const DEFAULT_TEMPLATES = {
  tpl_reminder: 'أهلاً {الاسم}، بنفكرك بموعدك في {العيادة} يوم {اليوم} الساعة {الساعة}.',
  tpl_recall: 'أهلاً {الاسم}، عدّى وقت على آخر زيارة ليك في {العيادة}. تحب نحجزلك ميعاد {السبب}؟',
  tpl_dues: 'أهلاً {الاسم}، فيه مبلغ {المبلغ} مستحق عليك في {العيادة}. نورنا في أقرب وقت.',
};
const SETTING_KEYS = [...Object.keys(DEFAULT_TEMPLATES), 'quiet_from'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function getDentalSettings() {
  ensureDentalTables();
  const out = { ...DEFAULT_TEMPLATES, quiet_from: '21:00' };
  for (const r of db.prepare('SELECT key, value FROM dental_settings').all()) if (SETTING_KEYS.includes(r.key)) out[r.key] = r.value;
  return out;
}

function saveDentalSettings(patch = {}) {
  ensureDentalTables();
  const up = db.prepare('INSERT INTO dental_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (!SETTING_KEYS.includes(k)) continue;
      const val = String(v ?? '').trim();
      if (k === 'quiet_from' ? !HHMM.test(val) : !val || val.length > 600) throw new Error('قيمة الإعداد غير صالحة');
      up.run(k, val);
    }
  })();
  return getDentalSettings();
}

function listTeam() {
  ensureDentalTables();
  const doctors = db.prepare('SELECT id, name, specialty, percent, is_active AS isActive FROM dental_doctors ORDER BY id').all()
    .map((d) => ({ ...d, isActive: Boolean(d.isActive) }));
  const chairs = db.prepare(`
    SELECT r.id, r.name, r.description AS doctor, r.is_active AS isActive, m.room
    FROM appointment_resources r LEFT JOIN dental_chair_meta m ON m.resource_id = r.id
    WHERE r.resource_type = 'chair' ORDER BY r.name`).all().map((c) => ({ ...c, isActive: Boolean(c.isActive), room: c.room || '' }));
  return { doctors, chairs, specialties: ['طبيب أسنان عام', 'جراحة وزراعة', 'تقويم', 'أطفال', 'علاج جذور', 'تركيبات'] };
}

function saveDoctor({ id, name, specialty, percent, isActive } = {}) {
  ensureDentalTables();
  const n = String(name || '').trim();
  if (!n) throw new Error('اسم الطبيب مطلوب');
  const pct = Number(percent);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error('نسبة الطبيب لازم تكون من 0 لـ 100');
  const spec = String(specialty || 'طبيب أسنان عام').trim();
  if (id) {
    const ch = db.prepare('UPDATE dental_doctors SET name = ?, specialty = ?, percent = ?, is_active = ? WHERE id = ?')
      .run(n, spec, pct, isActive === false ? 0 : 1, Number(id)).changes;
    if (!ch) throw new Error('الطبيب غير موجود');
    return { id: Number(id) };
  }
  return { id: Number(db.prepare('INSERT INTO dental_doctors (name, specialty, percent) VALUES (?, ?, ?)').run(n, spec, pct).lastInsertRowid) };
}

function saveChair({ id, name, room, doctor, isActive } = {}) {
  ensureDentalTables();
  const n = String(name || '').trim();
  if (!n) throw new Error('اسم الكرسي مطلوب');
  const doc = String(doctor || '').trim();
  const rm = String(room || '').trim();
  return db.transaction(() => {
    let rid = Number(id);
    if (rid) {
      const ch = db.prepare("UPDATE appointment_resources SET name = ?, description = ?, is_active = ? WHERE id = ? AND resource_type = 'chair'")
        .run(n, doc, isActive === false ? 0 : 1, rid).changes;
      if (!ch) throw new Error('الكرسي غير موجود');
    } else {
      if (db.prepare('SELECT 1 FROM appointment_resources WHERE name = ?').get(n)) throw new Error('فيه كرسي بنفس الاسم');
      rid = Number(db.prepare("INSERT INTO appointment_resources (name, resource_type, description) VALUES (?, 'chair', ?)").run(n, doc).lastInsertRowid);
      const ins = db.prepare("INSERT INTO appointment_working_hours (resource_id, weekday, start_time, end_time) VALUES (?, ?, '09:00', '18:00')");
      for (const wd of [0, 1, 2, 3, 4, 6]) ins.run(rid, wd);
    }
    db.prepare('INSERT INTO dental_chair_meta (resource_id, room) VALUES (?, ?) ON CONFLICT(resource_id) DO UPDATE SET room = excluded.room').run(rid, rm);
    return { id: rid };
  })();
}

function getClinicHours() {
  ensureDentalTables();
  const chair = db.prepare("SELECT id FROM appointment_resources WHERE resource_type = 'chair' AND is_active = 1 ORDER BY id LIMIT 1").get();
  const rows = chair ? db.prepare('SELECT weekday, start_time, end_time FROM appointment_working_hours WHERE resource_id = ?').all(chair.id) : [];
  const byDay = new Map(rows.map((r) => [r.weekday, r]));
  return Array.from({ length: 7 }, (_, weekday) => {
    const r = byDay.get(weekday);
    return { weekday, closed: !r, startTime: r?.start_time || '09:00', endTime: r?.end_time || '18:00' };
  });
}

// applies one clinic-wide schedule to every chair
function saveClinicHours(days) {
  ensureDentalTables();
  if (!Array.isArray(days) || days.length !== 7) throw new Error('ساعات العمل غير صالحة');
  for (const d of days) {
    if (d.closed) continue;
    if (!HHMM.test(d.startTime) || !HHMM.test(d.endTime) || d.startTime >= d.endTime) throw new Error('نهاية الدوام لازم تكون بعد بدايته');
  }
  db.transaction(() => {
    const chairs = db.prepare("SELECT id FROM appointment_resources WHERE resource_type = 'chair'").all();
    const del = db.prepare('DELETE FROM appointment_working_hours WHERE resource_id = ?');
    const ins = db.prepare('INSERT INTO appointment_working_hours (resource_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)');
    for (const { id } of chairs) {
      del.run(id);
      days.forEach((d, weekday) => { if (!d.closed) ins.run(id, weekday, d.startTime, d.endTime); });
    }
  })();
  return getClinicHours();
}

function logAccess({ userId, userName, patientId, action }) {
  ensureDentalTables();
  const p = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(Number(patientId));
  if (!p) return null;
  db.prepare('INSERT INTO dental_access_log (user_id, user_name, patient_id, patient_name, action) VALUES (?, ?, ?, ?, ?)')
    .run(userId || null, userName || '', p.id, p.name, String(action || 'فتح الملف').slice(0, 60));
  return { ok: true };
}

function listAccessLog(limit = 100) {
  ensureDentalTables();
  return db.prepare('SELECT id, user_name AS userName, patient_id AS patientId, patient_name AS patientName, action, at FROM dental_access_log ORDER BY id DESC LIMIT ?')
    .all(Math.min(Math.max(Number(limit) || 100, 1), 500));
}

// --- Recall (الاستدعاء) ---
function listRecall() {
  ensureDentalTables();
  const nowIso = new Date().toISOString();
  const cols = new Set(db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name));
  const consentCol = cols.has('whatsapp_consent') ? 'c.whatsapp_consent' : '0';
  const patients = db.prepare(`
    SELECT c.id, c.name, c.phone, ${consentCol} AS consent,
      (SELECT MAX(a.start_at) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS last_appt,
      (SELECT p.procedure_name FROM dental_tooth_procedures p WHERE p.patient_id = c.id ORDER BY p.performed_at DESC, p.id DESC LIMIT 1) AS last_proc,
      (SELECT MAX(p.performed_at) FROM dental_tooth_procedures p WHERE p.patient_id = c.id) AS last_proc_at
    FROM customers c
    WHERE COALESCE(c.is_active, 1) = 1
      AND NOT EXISTS (SELECT 1 FROM appointments f WHERE f.customer_id = c.id AND f.status IN ('booked','confirmed') AND f.start_at >= '${nowIso}')`).all();
  const catalog = new Map(db.prepare('SELECT name, category, recall_months FROM dental_procedure_catalog').all().map((r) => [r.name, r]));

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const rows = [];
  for (const p of patients) {
    const lastVisit = [p.last_appt && p.last_appt.slice(0, 10), p.last_proc_at && String(p.last_proc_at).slice(0, 10)].filter(Boolean).sort().pop();
    if (!lastVisit) continue;
    const match = p.last_proc ? catalog.get(p.last_proc) : null;
    if (match && !match.recall_months) continue; // e.g. extraction: nothing to recall for
    const months = match?.recall_months || 6;
    const due = new Date(`${lastVisit}T00:00:00`);
    due.setMonth(due.getMonth() + months);
    const days = Math.round((due - today) / 864e5);
    if (days > 30) continue;
    const reason = match?.category === 'تقويم' ? 'متابعة تقويم' : match?.category === 'لثة' ? 'تنظيف دوري' : `مراجعة ${months} شهور`;
    rows.push({
      id: p.id, fileNo: fileNo(p.id), name: p.name, phone: p.phone, consent: Boolean(p.consent),
      lastVisit: lastVisit, dueInDays: days, reason,
    });
  }
  rows.sort((a, b) => a.dueInDays - b.dueInDays);
  return {
    overdue: rows.filter((r) => r.dueInDays < 0),
    week: rows.filter((r) => r.dueInDays >= 0 && r.dueInDays <= 7),
    month: rows.filter((r) => r.dueInDays >= 0),
    settings: getDentalSettings(),
  };
}

// --- Notifications bell ---
function listNotifications(userId) {
  ensureDentalTables();
  const key = `notif_read_${Number(userId) || 0}`;
  const lastRead = db.prepare('SELECT value FROM dental_settings WHERE key = ?').get(key)?.value || '1970-01-01T00:00:00.000Z';
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const nowIso = now.toISOString();
  const items = [];
  const add = (it) => items.push({ ...it, unread: it.ts > lastRead });

  for (const o of listLabOrders().orders.filter((x) => x.daysLate > 0)) {
    add({ id: `lab-late-${o.id}`, kind: 'lab_late', today: true, title: `طلب معمل متأخر: ${o.workType}`, sub: `المريض ${o.patientName}`, when: `من ${o.daysLate} يوم`, ts: dayStart, page: 'maintenance-workshop' });
  }
  const todayStr = isoDayLocal(now);
  for (const d of getCashierDues().filter((x) => x.dueDate && String(x.dueDate).slice(0, 10) === todayStr)) {
    add({ id: `due-${d.id}`, kind: 'due', today: true, title: 'قسط مستحق النهارده', sub: `المريض ${d.name}`, when: 'النهارده', ts: dayStart, page: 'pos' });
  }
  const inHour = new Date(now.getTime() + 60 * 60000).toISOString();
  for (const a of db.prepare(`
    SELECT a.id, a.customer_name, a.start_at, r.name AS chair FROM appointments a JOIN appointment_resources r ON r.id = a.resource_id
    WHERE a.status IN ('booked','confirmed') AND a.start_at >= ? AND a.start_at <= ? ORDER BY a.start_at`).all(nowIso, inHour)) {
    const mins = Math.max(Math.round((new Date(a.start_at) - now) / 60000), 0);
    add({ id: `appt-${a.id}`, kind: 'appt', today: true, title: 'موعد بعد ساعة', sub: `${a.customer_name} · ${a.chair}`, when: mins <= 5 ? 'دلوقتي' : `بعد ${mins} د`, ts: dayStart, page: 'appointments' });
  }

  const since = new Date(now.getTime() - 3 * 864e5).toISOString();
  for (const o of db.prepare(`
    SELECT o.id, o.work_type, o.status, o.updated_at, c.name FROM dental_lab_orders o JOIN customers c ON c.id = o.patient_id
    WHERE o.status IN ('arrived', 'fitted') AND o.updated_at >= ?`).all(since.slice(0, 19).replace('T', ' '))) {
    const ts = new Date(`${o.updated_at.replace(' ', 'T')}Z`).toISOString();
    add({ id: `lab-${o.id}-${o.status}`, kind: 'lab_ok', today: false, title: `${o.status === 'arrived' ? 'اتسلّم' : 'اترّكب'} طلب المعمل: ${o.work_type}`, sub: `المريض ${o.name}`, ts, page: 'maintenance-workshop' });
  }
  for (const c of db.prepare('SELECT id, name, created_at FROM customers WHERE created_at >= ? ORDER BY created_at DESC LIMIT 5').all(since.slice(0, 19).replace('T', ' '))) {
    add({ id: `pt-${c.id}`, kind: 'patient', today: false, title: 'مريض جديد اتسجّل', sub: c.name, ts: new Date(`${c.created_at.replace(' ', 'T')}Z`).toISOString(), page: 'customers' });
  }
  for (const a of db.prepare("SELECT id, customer_name, updated_at FROM appointments WHERE status = 'cancelled' AND updated_at >= ? ORDER BY updated_at DESC LIMIT 5").all(since.slice(0, 19).replace('T', ' '))) {
    add({ id: `cx-${a.id}`, kind: 'cancel', today: false, title: 'موعد اتلغى', sub: `المريض ${a.customer_name}`, ts: new Date(`${String(a.updated_at).replace(' ', 'T')}Z`).toISOString(), page: 'appointments' });
  }

  const earlier = items.filter((i) => !i.today).sort((a, b) => b.ts.localeCompare(a.ts));
  return { items: [...items.filter((i) => i.today), ...earlier], unread: items.filter((i) => i.unread).length };
}

function markNotificationsRead(userId) {
  ensureDentalTables();
  db.prepare('INSERT INTO dental_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(`notif_read_${Number(userId) || 0}`, new Date().toISOString());
  return { ok: true };
}

// --- Doctor share (حصة الطبيب) ---
// payouts count toward a period when they were made for a period inside it
function payoutInfo(doctorId, from, to, share) {
  const payouts = db.prepare('SELECT id, period_from AS periodFrom, period_to AS periodTo, amount, method, notes, paid_by AS paidBy, created_at AS paidAt FROM dental_doctor_payouts WHERE doctor_id = ? AND period_from >= ? AND period_to <= ? ORDER BY id DESC')
    .all(doctorId, from, to);
  const paid = payouts.reduce((n, p) => n + p.amount, 0);
  return { paid, remaining: Math.max(Math.round((share - paid) * 100) / 100, 0), payouts };
}

// shortcut: "collected" is the value of the doctor's completed visits (service price), not actual cash received per visit; the doctor comes from the chair's assigned doctor.
function getDoctorShares({ from, to } = {}) {
  ensureDentalTables();
  parseDay(from); parseDay(to);
  const doctors = db.prepare('SELECT id, name, specialty, percent, deduct_lab AS deductLab FROM dental_doctors WHERE is_active = 1 ORDER BY id').all();
  const visitsStmt = db.prepare(`
    SELECT a.id, a.customer_name AS patient, substr(a.start_at, 1, 10) AS day, s.name AS procedure, s.price AS amount
    FROM appointments a
    JOIN appointment_services s ON s.id = a.service_id
    JOIN appointment_resources r ON r.id = a.resource_id
    WHERE a.status = 'completed' AND r.description = ? AND substr(a.start_at, 1, 10) >= ? AND substr(a.start_at, 1, 10) < ?
    ORDER BY a.start_at DESC`);
  const labStmt = db.prepare(`
    SELECT COALESCE(SUM(cost), 0) AS total FROM dental_lab_orders WHERE doctor = ? AND date(created_at) >= ? AND date(created_at) < ?`);

  const result = doctors.map((d) => {
    const percent = d.percent;
    const visits = visitsStmt.all(d.name, from, to).map((v) => ({ ...v, share: (v.amount * percent) / 100 }));
    const collected = visits.reduce((n, v) => n + v.amount, 0);
    const labCost = labStmt.get(d.name, from, to).total;
    const deduct = Boolean(d.deductLab);
    const base = collected - (deduct ? labCost : 0);
    return {
      id: d.id, name: d.name, specialty: d.specialty, percent, deductLab: deduct,
      collected, labCost, base, share: Math.max(base, 0) * percent / 100, visits,
      ...payoutInfo(d.id, from, to, Math.max(base, 0) * percent / 100),
    };
  });
  return {
    from, to, doctors: result,
    totals: {
      collected: result.reduce((n, d) => n + d.collected, 0),
      labCost: result.reduce((n, d) => n + (d.deductLab ? d.labCost : 0), 0),
      shares: result.reduce((n, d) => n + d.share, 0),
    },
  };
}

function payDoctorShare({ doctorId, from, to, amount, method = 'cash', notes, paidBy, shiftId, userId } = {}) {
  ensureDentalTables();
  const doc = db.prepare('SELECT id, name FROM dental_doctors WHERE id = ?').get(Number(doctorId));
  if (!doc) throw new Error('الطبيب غير موجود');
  const value = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) throw new Error('مبلغ الصرف لازم يكون أكبر من صفر');
  if (!['cash', 'bank_transfer'].includes(method)) throw new Error('طريقة الصرف غير صالحة');
  const report = getDoctorShares({ from, to }).doctors.find((d) => d.id === doc.id);
  if (!report) throw new Error('الطبيب غير موجود في الفترة دي');
  if (value > report.remaining + 0.005) throw new Error(`المبلغ أكبر من المتبقي من الحصة (${report.remaining})`);
  return db.transaction(() => {
    const id = Number(db.prepare('INSERT INTO dental_doctor_payouts (doctor_id, period_from, period_to, amount, method, notes, paid_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(doc.id, from, to, value, method, String(notes || '').trim() || null, String(paidBy || '')).lastInsertRowid);
    // a cash payout leaves the drawer, so it is booked as a shift expense in the same transaction
    if (method === 'cash') {
      if (!shiftId) throw new Error('لازم تفتح وردية قبل صرف حصة كاش');
      db.prepare('INSERT INTO shift_expenses (shift_id, user_id, amount, category, notes) VALUES (?, ?, ?, ?, ?)')
        .run(shiftId, userId, value, 'حصة طبيب', `${doc.name} — ${from} إلى ${to}`);
    }
    return { id, remaining: Math.max(Math.round((report.remaining - value) * 100) / 100, 0) };
  })();
}

function setDoctorDeductLab(id, deduct) {
  ensureDentalTables();
  const ch = db.prepare('UPDATE dental_doctors SET deduct_lab = ? WHERE id = ?').run(deduct ? 1 : 0, Number(id)).changes;
  if (!ch) throw new Error('الطبيب غير موجود');
  return { id: Number(id), deductLab: Boolean(deduct) };
}

// --- Patient images / X-rays / documents ---
// shortcut: files live in SQLite as data URLs (capped ~20MB each) with a small client-made thumbnail; move to disk if a clinic stores hundreds.
const MAX_IMAGE_CHARS = 28 * 1024 * 1024;
const IMAGE_KINDS = ['xray', 'photo', 'document'];

function listPatientImages(patientId) {
  ensureDentalTables();
  return db.prepare(`SELECT id, title, kind, tooth, taken_at AS takenAt, thumb_url AS thumb, substr(data_url, 6, 15) AS mime
    FROM dental_images WHERE patient_id = ? ORDER BY COALESCE(taken_at, created_at) DESC, id DESC`).all(Number(patientId));
}

function getPatientImage(id) {
  ensureDentalTables();
  const row = db.prepare('SELECT id, patient_id AS patientId, title, kind, tooth, taken_at AS takenAt, data_url AS dataUrl FROM dental_images WHERE id = ?').get(Number(id));
  if (!row) throw new Error('الملف غير موجود');
  return row;
}

function addPatientImage({ patientId, title, takenAt, dataUrl, kind = 'xray', tooth, thumb } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  if (!pid || !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(pid)) throw new Error('المريض غير موجود');
  const name = String(title || '').trim();
  if (!name) throw new Error('عنوان الملف مطلوب');
  if (!IMAGE_KINDS.includes(kind)) throw new Error('نوع الملف غير صالح');
  const isPdf = /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/.test(String(dataUrl || ''));
  const isImage = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(dataUrl || ''));
  if (!isPdf && !isImage) throw new Error('الملف لازم يكون صورة (PNG/JPG/WebP) أو PDF');
  if (isPdf && kind !== 'document') throw new Error('ملفات PDF بتتسجل كمستند');
  if (dataUrl.length > MAX_IMAGE_CHARS) throw new Error('الملف كبير (الحد الأقصى 20 ميجا)');
  if (takenAt && !/^\d{4}-\d{2}-\d{2}$/.test(takenAt)) throw new Error('تاريخ الملف غير صالح');
  const toothNo = tooth === '' || tooth == null ? null : Number(tooth);
  if (toothNo !== null && !isValidTooth(toothNo)) throw new Error('رقم السن غير صالح');
  const thumbOk = typeof thumb === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(thumb) && thumb.length < 400000 ? thumb : null;
  return { id: Number(db.prepare('INSERT INTO dental_images (patient_id, title, taken_at, data_url, kind, tooth, thumb_url) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(pid, name, takenAt || null, dataUrl, kind, toothNo, thumbOk).lastInsertRowid) };
}

function deletePatientImage(id) {
  ensureDentalTables();
  if (!db.prepare('DELETE FROM dental_images WHERE id = ?').run(Number(id)).changes) throw new Error('الصورة غير موجودة');
  return { ok: true };
}

// --- In-visit screen (الزيارة) ---
const VISIT_FIELDS = ['complaint', 'exam', 'diagnosis', 'plan'];

function mapVisit(r) {
  return {
    id: r.id, patientId: r.patient_id, startedAt: r.started_at, endedAt: r.ended_at, doctorName: r.doctor_name || '',
    complaint: r.complaint || '', exam: r.exam || '', diagnosis: r.diagnosis || '', plan: r.plan || '',
  };
}

// one open visit per patient: reopening the screen continues it
function startVisit({ patientId, doctorName } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  if (!pid || !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(pid)) throw new Error('المريض غير موجود');
  const open = db.prepare('SELECT * FROM dental_visits WHERE patient_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1').get(pid);
  if (open) return mapVisit(open);
  const id = db.prepare('INSERT INTO dental_visits (patient_id, doctor_name) VALUES (?, ?)').run(pid, String(doctorName || '')).lastInsertRowid;
  return mapVisit(db.prepare('SELECT * FROM dental_visits WHERE id = ?').get(id));
}

function saveVisitNotes(id, notes = {}) {
  ensureDentalTables();
  const sets = [];
  const vals = [];
  for (const f of VISIT_FIELDS) {
    if (f in notes) { sets.push(`${f} = ?`); vals.push(String(notes[f] ?? '').slice(0, 4000)); }
  }
  if (sets.length === 0) return { ok: true };
  const ch = db.prepare(`UPDATE dental_visits SET ${sets.join(', ')} WHERE id = ? AND ended_at IS NULL`).run(...vals, Number(id)).changes;
  if (!ch) throw new Error('الزيارة منتهية أو غير موجودة');
  return { ok: true };
}

// ending a visit also completes the patient's open appointment of today
function endVisit(id) {
  ensureDentalTables();
  const v = db.prepare('SELECT * FROM dental_visits WHERE id = ?').get(Number(id));
  if (!v) throw new Error('الزيارة غير موجودة');
  if (v.ended_at) return { ok: true };
  const today = isoDayLocal(new Date());
  db.transaction(() => {
    db.prepare('UPDATE dental_visits SET ended_at = CURRENT_TIMESTAMP WHERE id = ?').run(v.id);
    db.prepare(`UPDATE appointments SET status = 'completed', updated_at = CURRENT_TIMESTAMP
      WHERE customer_id = ? AND status IN ('booked', 'confirmed') AND substr(start_at, 1, 10) = ?`).run(v.patient_id, today);
  })();
  return { ok: true };
}


// --- Treatment plan, visits history, billing & installments ---
const PLAN_STATUSES = ['draft', 'approved', 'scheduled', 'done', 'cancelled'];
const PLAN_OPTIONS = ['A', 'B'];
const netOf = (r) => Math.max((r.price || 0) - (r.discount || 0), 0);

function mapItem(r) {
  return {
    id: r.id, option: r.option, phase: r.phase, phaseTitle: r.phase_title, tooth: r.tooth, procedure: r.procedure,
    surfaces: r.surfaces || '', price: r.price, discount: r.discount || 0, net: netOf(r), status: r.status,
    isExtra: Boolean(r.is_extra), doctor: r.doctor || '', saleId: r.sale_id, visitId: r.visit_id,
  };
}

function getPlan(patientId) {
  ensureDentalTables();
  const pid = Number(patientId);
  const meta = db.prepare('SELECT title, created_at AS createdAt FROM dental_plan_meta WHERE patient_id = ?').get(pid) || { title: '', createdAt: null };
  const rows = db.prepare('SELECT * FROM dental_plan_items WHERE patient_id = ? AND is_extra = 0 ORDER BY phase, id').all(pid).map(mapItem);
  const options = {};
  for (const opt of PLAN_OPTIONS) {
    const items = rows.filter((r) => r.option === opt);
    const live = items.filter((i) => i.status !== 'cancelled');
    const phases = [];
    for (const it of items) {
      let ph = phases.find((p) => p.phase === it.phase);
      if (!ph) { ph = { phase: it.phase, title: it.phaseTitle || '', items: [], subtotal: 0 }; phases.push(ph); }
      ph.items.push(it);
      if (it.status !== 'cancelled') ph.subtotal += it.net;
    }
    options[opt] = {
      phases, count: items.length,
      gross: live.reduce((n, i) => n + i.price, 0),
      discount: live.reduce((n, i) => n + i.discount, 0),
      net: live.reduce((n, i) => n + i.net, 0),
      approved: live.length > 0 && live.every((i) => i.status !== 'draft'),
    };
  }
  return { title: meta.title, createdAt: meta.createdAt, options };
}

function catalogPrice(name) {
  return db.prepare('SELECT price FROM dental_procedure_catalog WHERE name = ? AND is_active = 1').get(name)?.price;
}

function addPlanItem({ patientId, option = 'A', phase = 1, phaseTitle, tooth, procedure, price, discount, surfaces } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  if (!pid || !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(pid)) throw new Error('المريض غير موجود');
  if (!PLAN_OPTIONS.includes(option)) throw new Error('الخطة غير صالحة');
  const name = String(procedure || '').trim();
  if (!name) throw new Error('اسم الإجراء مطلوب');
  const toothNo = tooth === '' || tooth == null ? null : Number(tooth);
  if (toothNo !== null && !isValidTooth(toothNo)) throw new Error('رقم السن غير صالح');
  const p = price === '' || price == null ? catalogPrice(name) : Number(price);
  if (!Number.isFinite(p) || p < 0) throw new Error('السعر غير صالح');
  const disc = Number(discount) || 0;
  if (disc < 0 || disc > p) throw new Error('الخصم غير صالح');
  const ph = Math.max(Number(phase) || 1, 1);
  let title = String(phaseTitle || '').trim();
  if (!title) title = db.prepare('SELECT phase_title FROM dental_plan_items WHERE patient_id = ? AND option = ? AND phase = ? AND phase_title IS NOT NULL LIMIT 1').get(pid, option, ph)?.phase_title || '';
  db.prepare("INSERT OR IGNORE INTO dental_plan_meta (patient_id, title) VALUES (?, '')").run(pid);
  return { id: Number(db.prepare(`
    INSERT INTO dental_plan_items (patient_id, option, phase, phase_title, tooth, procedure, surfaces, price, discount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(pid, option, ph, title, toothNo, name, String(surfaces || ''), p, disc).lastInsertRowid) };
}

function updatePlanItem({ id, status, discount, price } = {}) {
  ensureDentalTables();
  const row = db.prepare('SELECT * FROM dental_plan_items WHERE id = ?').get(Number(id));
  if (!row) throw new Error('البند غير موجود');
  if (row.status === 'done') throw new Error('البند اتنفّذ ومينفعش يتعدل');
  const next = { status: row.status, discount: row.discount, price: row.price };
  if (status !== undefined) {
    if (!PLAN_STATUSES.includes(status) || status === 'done') throw new Error('حالة البند غير صالحة');
    next.status = status;
  }
  if (price !== undefined) next.price = Number(price);
  if (discount !== undefined) next.discount = Number(discount) || 0;
  if (!Number.isFinite(next.price) || next.price < 0 || next.discount < 0 || next.discount > next.price) throw new Error('السعر أو الخصم غير صالح');
  db.prepare('UPDATE dental_plan_items SET status = ?, price = ?, discount = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(next.status, next.price, next.discount, row.id);
  return { id: row.id };
}

function approvePlan(patientId, option = 'A') {
  ensureDentalTables();
  if (!PLAN_OPTIONS.includes(option)) throw new Error('الخطة غير صالحة');
  const n = db.prepare("UPDATE dental_plan_items SET status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE patient_id = ? AND option = ? AND status = 'draft'").run(Number(patientId), option).changes;
  if (!n) throw new Error('مفيش بنود مخططة تتعتمد');
  // approving one option drops the other draft option, so the clinic works from a single plan
  const other = option === 'A' ? 'B' : 'A';
  db.prepare("UPDATE dental_plan_items SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE patient_id = ? AND option = ? AND status = 'draft'").run(Number(patientId), other);
  return { approved: n };
}

function savePlanTitle(patientId, title) {
  ensureDentalTables();
  db.prepare(`INSERT INTO dental_plan_meta (patient_id, title) VALUES (?, ?) ON CONFLICT(patient_id) DO UPDATE SET title = excluded.title`)
    .run(Number(patientId), String(title || '').trim().slice(0, 120));
  return { ok: true };
}

// marking an item done books the charge: a credit sale (the patient's receivable) + a procedure record
function completePlanItem(row, doctorName, visitId) {
  const today = isoDayLocal(new Date());
  const net = netOf(row);
  const customer = db.prepare('SELECT name, phone FROM customers WHERE id = ?').get(row.patient_id);
  const label = `${row.procedure}${row.tooth ? ` — سن ${row.tooth}` : ''}`;
  const saleId = net > 0
    ? Number(db.prepare("INSERT INTO sales (customer_id, customer_name, customer_phone, total_amount, discount, payment_method) VALUES (?, ?, ?, ?, 0, 'credit')")
      .run(row.patient_id, label, customer?.phone || null, net).lastInsertRowid)
    : null;
  db.prepare("UPDATE dental_plan_items SET status = 'done', sale_id = ?, visit_id = ?, doctor = ?, done_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(saleId, visitId || null, String(doctorName || ''), row.id);
  db.prepare('INSERT INTO dental_tooth_procedures (patient_id, tooth_number, procedure_name, doctor_name, performed_at, cost) VALUES (?, ?, ?, ?, ?, ?)')
    .run(row.patient_id, row.tooth || 0, row.procedure, String(doctorName || ''), today, net);
}

function undoPlanItem(row) {
  if (row.status !== 'done') return;
  if (String(row.done_at || '').slice(0, 10) !== new Date().toISOString().slice(0, 10)) throw new Error('الإلغاء متاح في نفس يوم التنفيذ بس');
  if (row.sale_id) db.prepare('DELETE FROM sales WHERE id = ?').run(row.sale_id);
  db.prepare('DELETE FROM dental_tooth_procedures WHERE id = (SELECT MAX(id) FROM dental_tooth_procedures WHERE patient_id = ? AND procedure_name = ? AND tooth_number = ?)')
    .run(row.patient_id, row.procedure, row.tooth || 0);
  db.prepare("UPDATE dental_plan_items SET status = 'approved', sale_id = NULL, visit_id = NULL, done_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(row.id);
}

// today's plan for the in-visit screen: approved/scheduled items plus what was done today
function listVisitPlan(patientId) {
  ensureDentalTables();
  const today = new Date().toISOString().slice(0, 10);
  return db.prepare(`
    SELECT id, tooth, procedure, price - discount AS price, CASE WHEN status = 'done' THEN 'done' ELSE 'pending' END AS status
    FROM dental_plan_items
    WHERE patient_id = ? AND is_extra = 0 AND (status IN ('approved', 'scheduled') OR (status = 'done' AND substr(done_at, 1, 10) = ?))
    ORDER BY phase, id`).all(Number(patientId), today);
}

function setPlanItemDone({ itemId, done, doctorName } = {}) {
  ensureDentalTables();
  const row = db.prepare('SELECT * FROM dental_plan_items WHERE id = ?').get(Number(itemId));
  if (!row) throw new Error('البند مش موجود في الخطة');
  db.transaction(() => {
    if (done) {
      if (row.status === 'done') return;
      if (row.status === 'draft' || row.status === 'cancelled') throw new Error('اعتمد الخطة الأول');
      completePlanItem(row, doctorName, null);
    } else undoPlanItem(row);
  })();
  return { ok: true };
}

// a whole visit recorded at once (the "new visit" form)
function recordVisit({ patientId, doctorName, itemIds = [], extras = [], notes = {}, rx = [] } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  if (!pid || !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(pid)) throw new Error('المريض غير موجود');
  return db.transaction(() => {
    const visitId = Number(db.prepare(`
      INSERT INTO dental_visits (patient_id, doctor_name, ended_at, complaint, exam, diagnosis, plan) VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?, ?, ?)`)
      .run(pid, String(doctorName || ''), ...['complaint', 'exam', 'diagnosis', 'plan'].map((f) => String(notes[f] || '').slice(0, 4000))).lastInsertRowid);
    let done = 0;
    for (const id of itemIds) {
      const row = db.prepare('SELECT * FROM dental_plan_items WHERE id = ? AND patient_id = ?').get(Number(id), pid);
      if (!row || !['approved', 'scheduled'].includes(row.status)) throw new Error('فيه بند مش معتمد في الخطة');
      completePlanItem(row, doctorName, visitId);
      done += 1;
    }
    for (const x of extras) {
      const name = String(x.procedure || '').trim();
      if (!name) continue;
      if (x.tooth && !isValidTooth(Number(x.tooth))) throw new Error('رقم السن غير صالح');
      const price = x.price === '' || x.price == null ? catalogPrice(name) : Number(x.price);
      if (!Number.isFinite(price) || price < 0) throw new Error(`سعر «${name}» غير صالح`);
      const itemId = Number(db.prepare("INSERT INTO dental_plan_items (patient_id, option, phase, tooth, procedure, price, status, is_extra) VALUES (?, 'A', 1, ?, ?, ?, 'approved', 1)")
        .run(pid, x.tooth ? Number(x.tooth) : null, name, price).lastInsertRowid);
      completePlanItem(db.prepare('SELECT * FROM dental_plan_items WHERE id = ?').get(itemId), doctorName, visitId);
      done += 1;
    }
    const ins = db.prepare('INSERT INTO dental_visit_rx (visit_id, drug, dose, days) VALUES (?, ?, ?, ?)');
    for (const d of rx) if (String(d.drug || '').trim()) ins.run(visitId, String(d.drug).trim(), String(d.dose || '').trim(), String(d.days || '').trim());
    return { visitId, procedures: done };
  })();
}

function listVisits(patientId) {
  ensureDentalTables();
  const pid = Number(patientId);
  const visits = db.prepare('SELECT * FROM dental_visits WHERE patient_id = ? ORDER BY id DESC LIMIT 100').all(pid);
  const items = db.prepare("SELECT * FROM dental_plan_items WHERE patient_id = ? AND status = 'done'").all(pid);
  const rxRows = db.prepare('SELECT * FROM dental_visit_rx WHERE visit_id IN (SELECT id FROM dental_visits WHERE patient_id = ?)').all(pid);
  return visits.map((v) => ({
    id: v.id, startedAt: v.started_at, endedAt: v.ended_at, doctor: v.doctor_name || '',
    complaint: v.complaint || '', exam: v.exam || '', diagnosis: v.diagnosis || '', plan: v.plan || '',
    procedures: items.filter((i) => i.visit_id === v.id).map((i) => ({ tooth: i.tooth, procedure: i.procedure, net: netOf(i) })),
    rx: rxRows.filter((r) => r.visit_id === v.id).map((r) => ({ drug: r.drug, dose: r.dose, days: r.days })),
  }));
}

// --- Billing ---
function getBilling(patientId) {
  ensureDentalTables();
  const pid = Number(patientId);
  const sales = db.prepare("SELECT id, customer_name AS title, total_amount AS amount, created_at AS at FROM sales WHERE customer_id = ? AND payment_method = 'credit' ORDER BY created_at, id").all(pid);
  const payments = db.prepare('SELECT amount, payment_method AS method, payment_date AS at FROM customer_payments WHERE customer_id = ? ORDER BY payment_date, id').all(pid);
  const paidTotal = payments.reduce((n, p) => n + p.amount, 0);
  const doctors = new Map(db.prepare('SELECT sale_id, doctor FROM dental_plan_items WHERE patient_id = ? AND sale_id IS NOT NULL').all(pid).map((r) => [r.sale_id, r.doctor]));
  let pool = paidTotal; // payments settle the oldest invoices first
  const invoices = sales.map((s) => {
    const covered = Math.min(pool, s.amount);
    pool -= covered;
    return { id: s.id, title: s.title, at: s.at, doctor: doctors.get(s.id) || '', amount: s.amount, paid: covered, status: covered >= s.amount - 0.005 ? 'paid' : covered > 0 ? 'partial' : 'unpaid' };
  }).reverse();
  const invoiced = sales.reduce((n, s) => n + s.amount, 0);

  let installments = null;
  const plan = db.prepare('SELECT * FROM dental_installment_plans WHERE patient_id = ?').get(pid);
  if (plan) {
    const each = plan.base_balance / plan.count;
    let credit = Math.max(paidTotal - plan.paid_before, 0);
    const rows = [];
    for (let i = 0; i < plan.count; i += 1) {
      const due = new Date(`${plan.first_due}T00:00:00`);
      due.setMonth(due.getMonth() + i);
      const amount = i === plan.count - 1 ? Math.round((plan.base_balance - each * (plan.count - 1)) * 100) / 100 : Math.round(each * 100) / 100;
      const covered = Math.min(credit, amount);
      credit -= covered;
      rows.push({ seq: i + 1, dueDate: isoDayLocal(due), amount, status: covered >= amount - 0.005 ? 'paid' : 'due' });
    }
    installments = { count: plan.count, firstDue: plan.first_due, base: plan.base_balance, each: Math.round(each * 100) / 100, rows };
  }
  return { totals: { invoiced, paid: Math.min(paidTotal, invoiced), balance: Math.max(invoiced - paidTotal, 0) }, invoices, installments, payments: payments.slice(-3).reverse() };
}

function saveInstallmentPlan({ patientId, count, firstDue } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  const n = Number(count);
  if (![2, 3, 4, 6].includes(n)) throw new Error('عدد الأقساط غير مدعوم');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(firstDue))) throw new Error('موعد أول قسط غير صالح');
  const billing = getBilling(pid);
  if (billing.totals.balance <= 0) throw new Error('مفيش رصيد مستحق يتقسّط');
  const paid = db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM customer_payments WHERE customer_id = ?').get(pid).t;
  db.prepare(`
    INSERT INTO dental_installment_plans (patient_id, count, first_due, base_balance, paid_before) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(patient_id) DO UPDATE SET count = excluded.count, first_due = excluded.first_due, base_balance = excluded.base_balance, paid_before = excluded.paid_before, created_at = CURRENT_TIMESTAMP`)
    .run(pid, n, firstDue, billing.totals.balance, paid);
  return getBilling(pid).installments;
}


// --- Patient file export (ملخص الملف للطباعة) ---
function getPatientExport({ patientId, sinceDays } = {}) {
  ensureDentalTables();
  const pid = Number(patientId);
  const patient = db.prepare('SELECT c.id, c.name, c.phone, p.birth_date FROM customers c LEFT JOIN dental_patient_profile p ON p.patient_id = c.id WHERE c.id = ?').get(pid);
  if (!patient) throw new Error('المريض غير موجود');
  const since = sinceDays ? isoDayLocal(new Date(Date.now() - Number(sinceDays) * 864e5)) : '0000-00-00';
  const procedures = db.prepare('SELECT tooth_number AS tooth, procedure_name AS procedure, doctor_name AS doctor, performed_at AS date, cost FROM dental_tooth_procedures WHERE patient_id = ? AND performed_at >= ? ORDER BY performed_at DESC, id DESC')
    .all(pid, since);
  const visits = db.prepare('SELECT MIN(substr(started_at, 1, 10)) AS first, MAX(substr(started_at, 1, 10)) AS last, COUNT(*) AS n FROM dental_visits WHERE patient_id = ?').get(pid);
  const apptFirst = db.prepare("SELECT MIN(substr(start_at, 1, 10)) AS first, MAX(substr(start_at, 1, 10)) AS last FROM appointments WHERE customer_id = ? AND status = 'completed'").get(pid);
  const plan = db.prepare("SELECT tooth, procedure, status FROM dental_plan_items WHERE patient_id = ? AND status IN ('draft', 'approved', 'scheduled') ORDER BY phase, id").all(pid);
  const doctors = db.prepare("SELECT doctor FROM dental_plan_items WHERE patient_id = ? AND doctor IS NOT NULL AND doctor != '' ORDER BY id DESC LIMIT 1").get(pid);
  const files = db.prepare('SELECT title, kind, tooth, taken_at AS takenAt FROM dental_images WHERE patient_id = ? ORDER BY COALESCE(taken_at, created_at) DESC').all(pid);
  const dates = [visits.first, apptFirst.first, procedures.at(-1)?.date].filter(Boolean).sort();
  const lasts = [visits.last, apptFirst.last, procedures[0]?.date].filter(Boolean).sort();
  const notes = db.prepare('SELECT doctor_notes AS notes FROM dental_medical_history WHERE patient_id = ?').get(pid)?.notes || '';
  const visitNotes = db.prepare("SELECT substr(started_at, 1, 10) AS date, diagnosis FROM dental_visits WHERE patient_id = ? AND diagnosis != '' ORDER BY id DESC LIMIT 5").all(pid);
  return {
    patient: { id: patient.id, fileNo: fileNo(patient.id), name: patient.name, phone: patient.phone, age: ageOf(patient.birth_date), doctor: doctors?.doctor || '' },
    stats: { procedures: procedures.length, visits: Math.max(visits.n, new Set(procedures.map((p) => p.date)).size), first: dates[0] || null, last: lasts.at(-1) || null },
    medical: getMedicalHistory(pid), chart: getTeethChart(pid), plan, procedures, billing: getBilling(pid), files, internal: { notes, visitNotes },
  };
}


// --- Today screen + sidebar badges: everything comes from the live tables ---
function getTodaySummary() {
  ensureDentalTables();
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(from.getTime() + 864e5);
  // appointments.start_at is UTC ISO, so the local-day window is compared as ISO strings.
  const rows = db.prepare(`
    SELECT a.id, a.customer_id, a.customer_name, a.start_at, a.end_at, a.status,
           r.name AS chair, r.description AS doctor, s.name AS service
    FROM appointments a
    JOIN appointment_resources r ON r.id = a.resource_id
    JOIN appointment_services s ON s.id = a.service_id
    WHERE a.start_at >= ? AND a.start_at < ? AND a.status != 'cancelled'
    ORDER BY a.start_at`).all(from.toISOString(), to.toISOString());
  const chairsTotal = db.prepare("SELECT COUNT(*) AS n FROM appointment_resources WHERE resource_type = 'chair' AND is_active = 1").get().n;
  const nowIso = now.toISOString();
  const takenNow = new Set(rows.filter((r) => ['booked', 'confirmed'].includes(r.status) && r.start_at <= nowIso && r.end_at > nowIso).map((r) => r.chair));

  const alerts = [];
  const history = db.prepare('SELECT allergies_json, chronic_diseases_json, is_pregnant_nursing FROM dental_medical_history WHERE patient_id = ?');
  for (const r of rows) {
    if (!r.customer_id || !['booked', 'confirmed'].includes(r.status)) continue;
    const h = history.get(r.customer_id);
    if (!h) continue;
    const labels = [];
    try { for (const a of JSON.parse(h.allergies_json || '[]')) labels.push(`حساسية ${a}`); } catch { /* bad json: skip */ }
    try { if (JSON.parse(h.chronic_diseases_json || '{}').bloodThinning) labels.push('بياخد مسيل للدم'); } catch { /* bad json: skip */ }
    if (h.is_pregnant_nursing) labels.push('حامل أو مرضعة');
    if (labels.length) alerts.push({ id: r.id, name: r.customer_name, chair: r.chair, startAt: r.start_at, labels });
  }

  const labOpen = db.prepare("SELECT COUNT(*) AS n FROM dental_lab_orders WHERE status IN ('sent', 'redo')").get().n;
  const recall = listRecall();
  return {
    appointments: rows.map((r) => ({ id: r.id, patientId: r.customer_id, name: r.customer_name, startAt: r.start_at, chair: r.chair, doctor: r.doctor || '', service: r.service, status: r.status })),
    chairsTotal,
    chairsFree: Math.max(chairsTotal - takenNow.size, 0),
    waiting: rows.filter((r) => r.status === 'confirmed').length,
    alerts,
    badges: { lab: labOpen, recall: recall.overdue.length + recall.week.length },
  };
}

module.exports = {
  payDoctorShare,
  getPatientExport,
  getPlan, addPlanItem, updatePlanItem, approvePlan, savePlanTitle, recordVisit, listVisits, getBilling, saveInstallmentPlan,
  startVisit, saveVisitNotes, endVisit, listVisitPlan, setPlanItemDone,
  listPatientImages, getPatientImage, addPatientImage, deletePatientImage,
  getDoctorShares,
  setDoctorDeductLab,
  getDentalSettings, saveDentalSettings, listTeam, saveDoctor, saveChair, getClinicHours, saveClinicHours,
  logAccess, listAccessLog, listRecall, listNotifications, markNotificationsRead,
  listProcedureCatalog,
  saveProcedure,
  confirmProcedure,
  listLabOrders,
  createLabOrder,
  setLabOrderStatus,
  getClinicReport,
  getCashierDues,
  getShiftReceipts,
  listPatients,
  findPatientsByPhone,
  createPatient,
  getRevenueLeakage,
  ensureDentalTables,
  getMedicalHistory,
  saveMedicalHistory,
  getTeethChart,
  saveToothStatus,
  getToothProcedures,
  addToothProcedure,
  getConsents,
  saveConsent,
  seedRealisticClinicData,
  getTodaySummary,
  getReportVisits,
};
