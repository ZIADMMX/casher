const { db } = require('../../database/db');
const { transactionOf } = require('../../database/transaction');
const { recordAudit } = require('./audit');

function getPipelineStages() {
  return db.prepare(`
    SELECT stage.*, COUNT(opportunity.id) AS opportunity_count,
      COALESCE(SUM(opportunity.expected_value), 0) AS total_value,
      COALESCE(SUM(opportunity.expected_value * opportunity.probability / 100.0), 0) AS forecast_value
    FROM crm_pipeline_stages stage
    LEFT JOIN crm_opportunities opportunity ON opportunity.pipeline_stage_id = stage.id
    GROUP BY stage.id
    ORDER BY stage.display_order, stage.id
  `).all();
}

function createPipelineStage(data, userId) {
  const key = `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const result = db.prepare(`
    INSERT INTO crm_pipeline_stages (stage_key, label, outcome, probability, display_order)
    VALUES (?, ?, ?, ?, ?)
  `).run(key, data.label, data.outcome, data.probability, data.display_order);
  const id = Number(result.lastInsertRowid);
  recordAudit('pipeline_stage', id, 'created', data, userId);
  return id;
}

function updatePipelineStage(data, userId) {
  db.prepare(`
    UPDATE crm_pipeline_stages
    SET label = ?, outcome = ?, probability = ?, display_order = ?, is_active = ?
    WHERE id = ?
  `).run(data.label, data.outcome, data.probability, data.display_order, data.is_active ? 1 : 0, data.id);
  db.prepare(`
    UPDATE crm_opportunities
    SET stage = ?, probability = ?, closed_at = CASE WHEN ? IN ('won', 'lost') THEN COALESCE(closed_at, CURRENT_TIMESTAMP) ELSE NULL END,
        updated_at = CURRENT_TIMESTAMP
    WHERE pipeline_stage_id = ?
  `).run(
    data.outcome === 'open' ? 'proposal' : data.outcome,
    data.probability,
    data.outcome,
    data.id
  );
  recordAudit('pipeline_stage', data.id, 'updated', data, userId);
  return db.prepare('SELECT * FROM crm_pipeline_stages WHERE id = ?').get(data.id);
}

function createOpportunity(data, userId) {
  const stage = db.prepare('SELECT * FROM crm_pipeline_stages WHERE id = ? AND is_active = 1').get(data.pipeline_stage_id);
  if (!stage) throw new Error('مرحلة الصفقة غير موجودة أو غير مفعّلة');
  const result = db.prepare(`
    INSERT INTO crm_opportunities
      (customer_id, company_id, lead_id, user_id, title, expected_value, stage,
       expected_close_date, notes, probability, pipeline_stage_id, last_stage_changed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `).run(
    data.customer_id, data.company_id || null, data.lead_id || null,
    data.user_id || userId || null, data.title, data.expected_value,
    stage.outcome === 'open' ? 'proposal' : stage.outcome,
    data.expected_close_date || null, data.notes || null,
    data.probability ?? stage.probability, stage.id
  );
  const id = Number(result.lastInsertRowid);
  recordAudit('opportunity', id, 'created', {
    customer_id: data.customer_id,
    company_id: data.company_id || null,
    pipeline_stage_id: data.pipeline_stage_id,
    expected_value: data.expected_value,
  }, userId);
  return id;
}

function moveOpportunity(data, userId) {
  const stage = db.prepare('SELECT * FROM crm_pipeline_stages WHERE id = ? AND is_active = 1').get(data.stageId);
  if (!stage) throw new Error('مرحلة الصفقة غير موجودة أو غير مفعّلة');
  db.prepare(`
    UPDATE crm_opportunities
    SET stage = ?, pipeline_stage_id = ?, probability = ?, last_stage_changed_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP, updated_by = ?,
        closed_at = CASE WHEN ? IN ('won', 'lost') THEN CURRENT_TIMESTAMP ELSE NULL END,
        lost_reason = ?,
        stage_stale_reminded_at = NULL
    WHERE id = ?
  `).run(
    stage.outcome === 'open' ? 'proposal' : stage.outcome,
    stage.id,
    stage.probability,
    userId || null,
    stage.outcome,
    stage.outcome === 'lost' ? data.lostReason || null : null,
    data.opportunityId
  );
  recordAudit('opportunity', data.opportunityId, 'stage_changed', { pipeline_stage_id: stage.id }, userId);
  return db.prepare(`
    SELECT opportunity.*, stage.label AS pipeline_stage_label, stage.probability AS stage_probability
    FROM crm_opportunities opportunity
    LEFT JOIN crm_pipeline_stages stage ON stage.id = opportunity.pipeline_stage_id
    WHERE opportunity.id = ?
  `).get(data.opportunityId);
}

function assignOpportunity(data, userId) {
  const result = db.prepare(`
    UPDATE crm_opportunities
    SET user_id = ?, updated_at = CURRENT_TIMESTAMP, updated_by = ?
    WHERE id = ?
  `).run(data.owner_user_id || null, userId || null, data.opportunity_id);
  if (!result.changes) throw new Error('الصفقة غير موجودة');
  recordAudit('opportunity', data.opportunity_id, 'owner_changed', {
    owner_user_id: data.owner_user_id || null,
  }, userId);
  return db.prepare('SELECT * FROM crm_opportunities WHERE id = ?').get(data.opportunity_id);
}

function getStaleOpportunities() {
  const rule = db.prepare(`
    SELECT config_json FROM crm_automation_rules
    WHERE trigger_type = 'opportunity_stale' AND is_enabled = 1
    ORDER BY id LIMIT 1
  `).get();
  if (!rule) return [];
  let config;
  try {
    config = JSON.parse(rule.config_json);
  } catch (error) {
    throw new Error(`تعذر قراءة قاعدة التذكير: ${error.message}`);
  }
  const days = Number(config.days);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error('إعداد مدة تنبيه الصفقات غير صالح');
  }
  return db.prepare(`
    SELECT opportunity.id, opportunity.title, opportunity.user_id, opportunity.expected_value,
      customer.name AS customer_name, opportunity.last_stage_changed_at, ? AS stale_days
    FROM crm_opportunities opportunity
    JOIN customers customer ON customer.id = opportunity.customer_id
    WHERE opportunity.stage NOT IN ('won', 'lost')
      AND opportunity.last_stage_changed_at <= datetime('now', ?)
      AND opportunity.stage_stale_reminded_at IS NULL
  `).all(days, `-${days} days`);
}

function markOpportunityStaleReminderSent(id) {
  return db.prepare(`
    UPDATE crm_opportunities
    SET stage_stale_reminded_at = CURRENT_TIMESTAMP
    WHERE id = ? AND stage_stale_reminded_at IS NULL
  `).run(id);
}

function getAutomationRules() {
  return db.prepare(`
    SELECT id, name, trigger_type, is_enabled, config_json, created_at
    FROM crm_automation_rules ORDER BY id
  `).all().map((rule) => {
    let config;
    try {
      config = JSON.parse(rule.config_json);
    } catch (error) {
      throw new Error(`تعذر قراءة قاعدة الأتمتة رقم ${rule.id}: ${error.message}`);
    }
    return { ...rule, config };
  });
}

function saveStaleOpportunityRule(data, userId) {
  const save = transactionOf(db).wrap(() => {
    db.prepare(`
      INSERT INTO crm_automation_rules (name, trigger_type, is_enabled, config_json, created_by)
      VALUES ('تنبيه الصفقات المتوقفة', 'opportunity_stale', ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        is_enabled = excluded.is_enabled,
        config_json = excluded.config_json,
        created_by = excluded.created_by
    `).run(data.is_enabled ? 1 : 0, JSON.stringify({ days: data.days }), userId || null);
    const rule = db.prepare(`
      SELECT id FROM crm_automation_rules WHERE name = 'تنبيه الصفقات المتوقفة'
    `).get();
    db.prepare(`
      UPDATE crm_opportunities SET stage_stale_reminded_at = NULL
      WHERE stage NOT IN ('won', 'lost')
    `).run();
    recordAudit('automation_rule', rule.id, 'updated', {
      enabled: data.is_enabled,
      idle_days: data.days,
    }, userId);
    return rule.id;
  });
  return save();
}


module.exports = {
  getPipelineStages,
  createPipelineStage,
  updatePipelineStage,
  createOpportunity,
  moveOpportunity,
  assignOpportunity,
  getStaleOpportunities,
  markOpportunityStaleReminderSent,
  getAutomationRules,
  saveStaleOpportunityRule,
};
