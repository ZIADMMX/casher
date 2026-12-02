const { db } = require('../database/db');
const { transactionOf } = require('../database/transaction');

/**
 * Enterprise Framework Repository
 * Data access layer for Modules, Business Profiles, Attributes, Automations & Dynamic RBAC
 */

// --- MODULES ---

function getModules() {
  return db.prepare("SELECT * FROM system_modules ORDER BY display_order ASC").all();
}

function setModuleEnabled(key, isEnabled) {
  db.prepare("UPDATE system_modules SET is_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?")
    .run(isEnabled ? 1 : 0, key);
  return getModules();
}

function removeModule(key) {
  db.prepare('DELETE FROM system_modules WHERE key = ?').run(key);
}

function upsertModule(data) {
  const stmt = db.prepare(`
    INSERT INTO system_modules (key, name, description, is_enabled, display_order, config_json)
    VALUES (@key, @name, @description, @is_enabled, @display_order, @config_json)
    ON CONFLICT(key) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      is_enabled = excluded.is_enabled,
      display_order = excluded.display_order,
      config_json = excluded.config_json,
      updated_at = CURRENT_TIMESTAMP
  `);
  stmt.run({
    key: data.key,
    name: data.name,
    description: data.description || null,
    is_enabled: data.is_enabled ?? 1,
    display_order: data.display_order ?? 0,
    config_json: typeof data.config_json === 'string' ? data.config_json : JSON.stringify(data.config_json || {})
  });
}

// --- BUSINESS PROFILES ---

function getBusinessProfiles() {
  return db.prepare("SELECT * FROM business_profiles ORDER BY name ASC").all();
}

// A sector that was dropped from the product: its profile and onboarding card go, and a shop that had picked it is
// recorded as the fallback sector (its own data stays).
function removeBusinessProfile(key, fallbackKey) {
  db.prepare('DELETE FROM business_profiles WHERE key = ?').run(key);
  for (const sql of [
    'DELETE FROM onboarding_presets WHERE sector_key = ?',
    "UPDATE settings SET value = ? WHERE key IN ('business_type', 'onboarding_sector') AND value = ?",
  ]) {
    try {
      if (sql.startsWith('UPDATE')) db.prepare(sql).run(fallbackKey, key);
      else db.prepare(sql).run(key);
    } catch { /* table missing on a very old install: nothing to clean */ }
  }
}

function getActiveBusinessProfile() {
  try {
    const setting = db.prepare("SELECT value FROM settings WHERE key = 'business_type'").get();
    if (setting?.value) {
      const matchingProfile = db.prepare("SELECT * FROM business_profiles WHERE key = ?").get(setting.value);
      if (matchingProfile) {
        if (!matchingProfile.is_active) {
          db.prepare("UPDATE business_profiles SET is_active = 0").run();
          db.prepare("UPDATE business_profiles SET is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE key = ?").run(setting.value);
          matchingProfile.is_active = 1;
        }
        return matchingProfile;
      }
    }
  } catch {}

  return db.prepare("SELECT * FROM business_profiles WHERE is_active = 1 LIMIT 1").get();
}

function setActiveBusinessProfile(profileKey, enabledModuleKeys = null) {
  const runTx = transactionOf(db).wrap(() => {
    const profile = db.prepare("SELECT key FROM business_profiles WHERE key = ?").get(profileKey);
    if (!profile) throw new Error('القالب التجاري المحدد غير موجود');

    db.prepare("UPDATE business_profiles SET is_active = 0").run();
    db.prepare("UPDATE business_profiles SET is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE key = ?").run(profileKey);
    // getActiveBusinessProfile() reads business_type first, so keep it in step or the switch is undone.
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('business_type', ?)").run(profileKey);

    if (Array.isArray(enabledModuleKeys)) {
      const enabledKeys = new Set(enabledModuleKeys);
      const updateModule = db.prepare(
        "UPDATE system_modules SET is_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?"
      );
      for (const module of db.prepare("SELECT key FROM system_modules").all()) {
        updateModule.run(enabledKeys.has(module.key) ? 1 : 0, module.key);
      }
    }
  });
  runTx();
  return getActiveBusinessProfile();
}

function upsertBusinessProfile(data) {
  const stmt = db.prepare(`
    INSERT INTO business_profiles (key, name, is_active, settings_json)
    VALUES (@key, @name, @is_active, @settings_json)
    ON CONFLICT(key) DO UPDATE SET
      name = excluded.name,
      settings_json = excluded.settings_json,
      updated_at = CURRENT_TIMESTAMP
  `);
  stmt.run({
    key: data.key,
    name: data.name,
    is_active: data.is_active ? 1 : 0,
    settings_json: typeof data.settings_json === 'string' ? data.settings_json : JSON.stringify(data.settings_json || {})
  });
}

// --- DYNAMIC ATTRIBUTES ---

function getAttributeDefinitions(profileKey = null) {
  if (profileKey) {
    return db.prepare("SELECT * FROM product_attribute_definitions WHERE business_profile_key = ? OR business_profile_key IS NULL ORDER BY attribute_name ASC").all(profileKey);
  }
  return db.prepare("SELECT * FROM product_attribute_definitions ORDER BY attribute_name ASC").all();
}

function createAttributeDefinition(data) {
  const stmt = db.prepare(`
    INSERT INTO product_attribute_definitions (attribute_name, attribute_key, data_type, options_json, is_required, business_profile_key)
    VALUES (@attribute_name, @attribute_key, @data_type, @options_json, @is_required, @business_profile_key)
  `);
  const info = stmt.run({
    attribute_name: data.attribute_name,
    attribute_key: data.attribute_key,
    data_type: data.data_type || 'text',
    options_json: typeof data.options_json === 'string' ? data.options_json : JSON.stringify(data.options_json || []),
    is_required: data.is_required ? 1 : 0,
    business_profile_key: data.business_profile_key || null
  });
  return info.lastInsertRowid;
}

function getVariantAttributeValues(variantId) {
  return db.prepare(`
    SELECT v.*, d.attribute_name, d.attribute_key, d.data_type
    FROM product_attribute_values v
    JOIN product_attribute_definitions d ON v.attribute_id = d.id
    WHERE v.variant_id = ?
  `).all(variantId);
}

function getAllVariantAttributeValues() {
  return db.prepare(`
    SELECT v.*, d.attribute_name, d.attribute_key, d.data_type
    FROM product_attribute_values v
    JOIN product_attribute_definitions d ON v.attribute_id = d.id
    ORDER BY v.variant_id, d.attribute_name
  `).all();
}

function saveVariantAttributeValues(variantId, valuesMap = {}, replaceAttributeIds = Object.keys(valuesMap)) {
  const runTx = transactionOf(db).wrap(() => {
    if (replaceAttributeIds.length > 0) {
      const placeholders = replaceAttributeIds.map(() => '?').join(', ');
      db.prepare(
        `DELETE FROM product_attribute_values WHERE variant_id = ? AND attribute_id IN (${placeholders})`
      ).run(variantId, ...replaceAttributeIds);
    }
    const stmt = db.prepare(`
      INSERT INTO product_attribute_values (variant_id, attribute_id, value)
      VALUES (?, ?, ?)
    `);
    for (const [attrId, val] of Object.entries(valuesMap)) {
      if (val != null && String(val).trim() !== '') {
        stmt.run(variantId, attrId, String(val));
      }
    }
  });
  runTx();
  return getVariantAttributeValues(variantId);
}

// --- NO-CODE AUTOMATION ---

function getAutomationRules() {
  return db.prepare("SELECT * FROM automation_rules ORDER BY id DESC").all();
}

function createAutomationRule(data) {
  const stmt = db.prepare(`
    INSERT INTO automation_rules (rule_name, trigger_event, condition_json, action_type, action_payload_json, is_enabled)
    VALUES (@rule_name, @trigger_event, @condition_json, @action_type, @action_payload_json, @is_enabled)
  `);
  const info = stmt.run({
    rule_name: data.rule_name,
    trigger_event: data.trigger_event,
    condition_json: typeof data.condition_json === 'string' ? data.condition_json : JSON.stringify(data.condition_json || {}),
    action_type: data.action_type,
    action_payload_json: typeof data.action_payload_json === 'string' ? data.action_payload_json : JSON.stringify(data.action_payload_json || {}),
    is_enabled: data.is_enabled ?? 1
  });
  return info.lastInsertRowid;
}

function setAutomationRuleEnabled(id, isEnabled) {
  db.prepare("UPDATE automation_rules SET is_enabled = ? WHERE id = ?").run(isEnabled ? 1 : 0, id);
  return getAutomationRules();
}

// --- DYNAMIC ROLES & RBAC ---

function getRoles() {
  const roles = db.prepare("SELECT * FROM system_roles ORDER BY id ASC").all();
  // Users without a system role fall back to their legacy role column (admin / cashier).
  const countUsers = db.prepare(
    "SELECT COUNT(*) AS n FROM users WHERE system_role_key = ? OR (system_role_key IS NULL AND role = ?)"
  );
  return roles.map(r => ({
    ...r,
    user_count: countUsers.get(r.role_key, r.role_key).n,
    permissions: db.prepare("SELECT permission_key FROM role_permissions WHERE role_key = ?").all(r.role_key).map(p => p.permission_key)
  }));
}

function getRolePermissions(roleKey) {
  return db.prepare(
    'SELECT permission_key FROM role_permissions WHERE role_key = ?'
  ).all(roleKey).map((permission) => permission.permission_key);
}

function createRole(roleKey, roleName, description, isSystem = 0) {
  const stmt = db.prepare("INSERT INTO system_roles (role_key, role_name, description, is_system) VALUES (?, ?, ?, ?)");
  const info = stmt.run(roleKey, roleName, description || null, isSystem ? 1 : 0);
  return info.lastInsertRowid;
}

function setRolePermissions(roleKey, permissionKeys = []) {
  const runTx = transactionOf(db).wrap(() => {
    db.prepare("DELETE FROM role_permissions WHERE role_key = ?").run(roleKey);
    const stmt = db.prepare("INSERT INTO role_permissions (role_key, permission_key) VALUES (?, ?)");
    for (const key of permissionKeys) {
      stmt.run(roleKey, key);
    }
  });
  runTx();
  return getRoles();
}

function hasSystemModulesTable() {
  return Boolean(db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'system_modules'"
  ).get());
}

// Removes attributes and roles left behind by test runs.
function purgeTestFixtures() {
  db.prepare("DELETE FROM product_attribute_definitions WHERE attribute_key LIKE 'test_%' OR attribute_name LIKE '%الاختبارية%'").run();
  db.prepare("DELETE FROM system_roles WHERE role_key LIKE 'supervisor_test_%'").run();
  db.prepare("DELETE FROM role_permissions WHERE role_key LIKE 'supervisor_test_%'").run();
}

module.exports = {
  hasSystemModulesTable,
  removeBusinessProfile,
  purgeTestFixtures,
  getModules,
  setModuleEnabled,
  removeModule,
  upsertModule,
  getBusinessProfiles,
  getActiveBusinessProfile,
  setActiveBusinessProfile,
  upsertBusinessProfile,
  getAttributeDefinitions,
  createAttributeDefinition,
  getVariantAttributeValues,
  getAllVariantAttributeValues,
  saveVariantAttributeValues,
  getAutomationRules,
  createAutomationRule,
  setAutomationRuleEnabled,
  getRoles,
  getRolePermissions,
  createRole,
  setRolePermissions
};
