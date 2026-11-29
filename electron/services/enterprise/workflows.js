// Ticket workflows: statuses, transitions and tickets, plus the preset workflows.
const { logError } = require('../logger.service');
const enterpriseRepo = require('../../repositories/enterprise.repository');
const NotificationsService = require('../notifications.service');

function seedDefaultWorkflows(forceReset = false) {
  try {
    const existingWorkflows = enterpriseRepo.getWorkflows();
    if (!forceReset && existingWorkflows && existingWorkflows.length > 0) {
      return existingWorkflows;
    }

    if (forceReset) {
      for (const wf of existingWorkflows) {
        enterpriseRepo.deleteWorkflow(wf.id);
      }
    }

    // 1. Gym Subscriptions Workflow (الجيم والاشتراكات)
    const wfGymId = enterpriseRepo.createWorkflow({
      module_key: 'subscriptions',
      entity_type: 'subscription',
      name: 'سير عمل تجديد وتجميد الاشتراك',
      description: 'مسار اشتراكات الجيم والرياضة: طلب جديد ← نشط ← تجميد مؤقت ← طلب تجديد ← منتهي',
      business_profile_key: 'subscriptions_gym',
      is_active: 1
    });

    enterpriseRepo.addWorkflowStatus(wfGymId, { status_key: 'new_req', status_label: 'طلب جديد', badge_color: '#3b82f6', step_order: 1, is_initial: 1 });
    enterpriseRepo.addWorkflowStatus(wfGymId, { status_key: 'active', status_label: 'اشتراك نشط', badge_color: '#10b981', step_order: 2 });
    enterpriseRepo.addWorkflowStatus(wfGymId, { status_key: 'frozen', status_label: 'تجميد مؤقت', badge_color: '#06b6d4', step_order: 3, sla_hours: 336 });
    enterpriseRepo.addWorkflowStatus(wfGymId, { status_key: 'renewal_pending', status_label: 'طلب تجديد', badge_color: '#f59e0b', step_order: 4, sla_hours: 72 });
    enterpriseRepo.addWorkflowStatus(wfGymId, { status_key: 'expired', status_label: 'اشتراك منتهي', badge_color: '#6b7280', step_order: 5, is_final: 1 });

    enterpriseRepo.saveWorkflowTransitions(wfGymId, [
      { from_status_key: 'new_req', to_status_key: 'active', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'print_receipt' },
      { from_status_key: 'active', to_status_key: 'frozen', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'send_notification' },
      { from_status_key: 'frozen', to_status_key: 'active', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'none' },
      { from_status_key: 'active', to_status_key: 'renewal_pending', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'send_notification', sla_limit_hours: 72 },
      { from_status_key: 'renewal_pending', to_status_key: 'active', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'print_receipt' },
      { from_status_key: 'renewal_pending', to_status_key: 'expired', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'none' }
    ]);


    // 3. Delivery Request Workflow (طلبات التوصيل)
    const wfDelivId = enterpriseRepo.createWorkflow({
      module_key: 'general',
      entity_type: 'delivery_request',
      name: 'سير عمل طلبات التوصيل والدليفري',
      description: 'مسار طلبات التوصيل: طلب جديد ← قيد التجهيز ← جاري التوصيل ← تم التسليم',
      business_profile_key: 'retail',
      is_active: 1
    });

    enterpriseRepo.addWorkflowStatus(wfDelivId, { status_key: 'new', status_label: 'طلب جديد', badge_color: '#3b82f6', step_order: 1, is_initial: 1 });
    enterpriseRepo.addWorkflowStatus(wfDelivId, { status_key: 'preparing', status_label: 'قيد التجهيز بالمخزن', badge_color: '#8b5cf6', step_order: 2 });
    enterpriseRepo.addWorkflowStatus(wfDelivId, { status_key: 'shipping', status_label: 'جاري التوصيل مع الطيار', badge_color: '#f59e0b', step_order: 3, sla_hours: 24 });
    enterpriseRepo.addWorkflowStatus(wfDelivId, { status_key: 'delivered', status_label: 'تم التسليم بنجاح', badge_color: '#10b981', step_order: 4, is_final: 1 });
    enterpriseRepo.addWorkflowStatus(wfDelivId, { status_key: 'returned', status_label: 'مرتجع / لم يتم التسليم', badge_color: '#ef4444', step_order: 5, is_final: 1 });

    enterpriseRepo.saveWorkflowTransitions(wfDelivId, [
      { from_status_key: 'new', to_status_key: 'preparing', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'stock_deduct' },
      { from_status_key: 'preparing', to_status_key: 'shipping', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'send_notification' },
      { from_status_key: 'shipping', to_status_key: 'delivered', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'print_receipt' },
      { from_status_key: 'shipping', to_status_key: 'returned', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'none' }
    ]);

    // 4. Purchase Order Workflow (أمر شراء)
    const wfPOId = enterpriseRepo.createWorkflow({
      module_key: 'purchases',
      entity_type: 'purchase_order',
      name: 'سير عمل أوامر الشراء والتوريد',
      description: 'مسار المشتريات: مسودة ← موافقة الإدارة ← طلب صادر ← استلام المخزن',
      business_profile_key: 'retail',
      is_active: 1
    });

    enterpriseRepo.addWorkflowStatus(wfPOId, { status_key: 'draft', status_label: 'مسودة طلب', badge_color: '#6b7280', step_order: 1, is_initial: 1 });
    enterpriseRepo.addWorkflowStatus(wfPOId, { status_key: 'pending_approval', status_label: 'بانتظار الموافقة', badge_color: '#f59e0b', step_order: 2, sla_hours: 48 });
    enterpriseRepo.addWorkflowStatus(wfPOId, { status_key: 'ordered', status_label: 'طلب توريد صادر', badge_color: '#3b82f6', step_order: 3 });
    enterpriseRepo.addWorkflowStatus(wfPOId, { status_key: 'received', status_label: 'تم الاستلام وإضافة المخزون', badge_color: '#10b981', step_order: 4, is_final: 1 });

    enterpriseRepo.saveWorkflowTransitions(wfPOId, [
      { from_status_key: 'draft', to_status_key: 'pending_approval', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'send_notification' },
      { from_status_key: 'pending_approval', to_status_key: 'ordered', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'send_notification' },
      { from_status_key: 'ordered', to_status_key: 'received', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'stock_deduct' }
    ]);

    // 5. Return Order Workflow (مرتجع)
    const wfRetId = enterpriseRepo.createWorkflow({
      module_key: 'returns',
      entity_type: 'return_order',
      name: 'سير عمل المرتجعات والاستبدال',
      description: 'مسار المرتجعات: طلب مرتجع ← فحص المرتجع ← تم الاسترداد/الاستبدال',
      business_profile_key: 'returns',
      is_active: 1
    });

    enterpriseRepo.addWorkflowStatus(wfRetId, { status_key: 'requested', status_label: 'طلب مرتجع جديد', badge_color: '#3b82f6', step_order: 1, is_initial: 1 });
    enterpriseRepo.addWorkflowStatus(wfRetId, { status_key: 'inspecting', status_label: 'فحص حالة المرتجع', badge_color: '#8b5cf6', step_order: 2, sla_hours: 24 });
    enterpriseRepo.addWorkflowStatus(wfRetId, { status_key: 'completed', status_label: 'تم الاسترداد / الاستبدال', badge_color: '#10b981', step_order: 3, is_final: 1 });
    enterpriseRepo.addWorkflowStatus(wfRetId, { status_key: 'rejected', status_label: 'طلب مرتجع مرفوض', badge_color: '#ef4444', step_order: 4, is_final: 1 });

    enterpriseRepo.saveWorkflowTransitions(wfRetId, [
      { from_status_key: 'requested', to_status_key: 'inspecting', allowed_roles_json: ['admin', 'manager', 'cashier'], auto_action_type: 'none' },
      { from_status_key: 'inspecting', to_status_key: 'completed', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'stock_deduct' },
      { from_status_key: 'inspecting', to_status_key: 'rejected', allowed_roles_json: ['admin', 'manager'], auto_action_type: 'none' }
    ]);

    return enterpriseRepo.getWorkflows();
  } catch (err) {
    logError('Error seeding default workflows:', err.message);
    return [];
  }
}

function getWorkflows() {
  const workflows = enterpriseRepo.getWorkflows();
  if (!workflows || workflows.length === 0) {
    return seedDefaultWorkflows();
  }
  return workflows;
}

function createWorkflow(data) {
  if (!data.name) {
    throw new Error('اسم سير العمل مطلوب');
  }
  const id = enterpriseRepo.createWorkflow(data);
  return enterpriseRepo.getWorkflows().find(w => w.id === id);
}

function updateWorkflow(id, data) {
  if (!id) throw new Error('معرف سير العمل مطلوب');
  return enterpriseRepo.updateWorkflow(id, data);
}

function deleteWorkflow(id) {
  if (!id) throw new Error('معرف سير العمل مطلوب');
  return enterpriseRepo.deleteWorkflow(id);
}

function addWorkflowStatus(workflowId, statusData) {
  if (!workflowId || !statusData.status_key || !statusData.status_label) {
    throw new Error('معرف سير العمل، ومفتاح وعنوان الحالة مطلوبان');
  }
  return enterpriseRepo.addWorkflowStatus(workflowId, statusData);
}

function updateWorkflowStatus(statusId, statusData) {
  if (!statusId) throw new Error('معرف الحالة مطلوب');
  return enterpriseRepo.updateWorkflowStatus(statusId, statusData);
}

function deleteWorkflowStatus(statusId) {
  if (!statusId) throw new Error('معرف الحالة مطلوب');
  return enterpriseRepo.deleteWorkflowStatus(statusId);
}

function saveWorkflowTransitions(workflowId, transitionsArray) {
  if (!workflowId) throw new Error('معرف سير العمل مطلوب');
  const workflow = enterpriseRepo.getWorkflowById(workflowId);
  if (!workflow) throw new Error('مسار العمل غير موجود');

  const statusKeys = new Set((workflow.statuses || []).map((status) => status.status_key));
  const transitionKeys = new Set();
  for (const transition of transitionsArray || []) {
    if (!statusKeys.has(transition.from_status_key) || !statusKeys.has(transition.to_status_key)) {
      throw new Error('حالة البداية أو الحالة الهدف غير موجودة في هذا المسار');
    }
    if (transition.from_status_key === transition.to_status_key) {
      throw new Error('لا يمكن أن تكون حالة البداية هي نفسها الحالة الهدف');
    }

    const transitionKey = `${transition.from_status_key}\u0000${transition.to_status_key}`;
    if (transitionKeys.has(transitionKey)) {
      throw new Error('لا يمكن تكرار الانتقال نفسه في المسار');
    }
    transitionKeys.add(transitionKey);

    let allowedRoles = transition.allowed_roles_json;
    if (typeof allowedRoles === 'string') {
      try {
        allowedRoles = JSON.parse(allowedRoles);
      } catch {
        throw new Error('قائمة الأدوار المسموح بها غير صالحة');
      }
    }
    if (!Array.isArray(allowedRoles)) {
      throw new Error('يجب تحديد الأدوار المسموح لها كقائمة');
    }
  }

  return enterpriseRepo.saveWorkflowTransitions(workflowId, transitionsArray);
}

function getWorkflowTickets(workflowId, statusKey = null) {
  if (!workflowId) return [];
  return enterpriseRepo.getWorkflowTickets(workflowId, statusKey);
}

// ضمان الإصلاح بيبدأ من يوم التحصيل، مش من يوم فتح التذكرة.
function warrantyUntilFor(ticket, from = new Date()) {
  const days = Math.trunc(Number(ticket?.warranty_days) || 0);
  if (days <= 0) return null;
  const until = new Date(from.getTime());
  until.setDate(until.getDate() + days);
  return require('../../utils/localDate').localIso(until);
}

function createWorkflowTicket(ticketData) {
  if (!ticketData.workflow_id || !ticketData.title || !ticketData.current_status_key) {
    throw new Error('بيانات التذكرة غير مكتملة (معرف سير العمل، العنوان والحالة الحالية)');
  }
  return enterpriseRepo.createWorkflowTicket(ticketData);
}

function updateTicketStatus(ticketId, workflowId, newStatusKey, currentUserRole = 'admin') {
  if (!ticketId || !workflowId || !newStatusKey) {
    throw new Error('معرف التذكرة ومسار العمل والحالة الجديدة مطلوبة');
  }

  const ticket = enterpriseRepo.getWorkflowTicketById(ticketId, workflowId);
  if (!ticket) {
    throw new Error('التذكرة غير موجودة في مسار العمل المحدد');
  }

  const workflow = enterpriseRepo.getWorkflowById(workflowId);
  if (!workflow) {
    throw new Error('مسار العمل غير موجود');
  }

  const currentStatusExists = workflow.statuses?.some((status) => status.status_key === ticket.current_status_key);
  const targetStatusExists = workflow.statuses?.some((status) => status.status_key === newStatusKey);

  if (!currentStatusExists) {
    throw new Error(`حالة التذكرة الحالية "${ticket.current_status_key}" غير موجودة في المسار الحالي`);
  }

  if (!targetStatusExists) {
    throw new Error(`الحالة الهدف "${newStatusKey}" غير موجودة في هذا المسار`);
  }

  const transition = workflow.transitions?.find((t) => t.from_status_key === ticket.current_status_key && t.to_status_key === newStatusKey);
  if (transition) {
    let allowedRoles;
    try {
      allowedRoles = typeof transition.allowed_roles_json === 'string'
        ? JSON.parse(transition.allowed_roles_json)
        : transition.allowed_roles_json;
    } catch {
      throw new Error('تعذر قراءة أدوار الانتقال؛ لم يتم تغيير حالة التذكرة');
    }

    if (!Array.isArray(allowedRoles)) {
      throw new Error('قائمة الأدوار المسموح بها لهذا الانتقال غير صالحة');
    }

    if (currentUserRole !== 'admin' && allowedRoles.length > 0 && !allowedRoles.includes(currentUserRole)) {
      throw new Error(`دور المستخدم (${currentUserRole}) غير مصرح له بتنفيذ هذا الانتقال (${ticket.current_status_key} ➔ ${newStatusKey})`);
    }
  } else if (workflow.transitions && workflow.transitions.length > 0) {
    throw new Error(`لا توجد صلاحية انتقال من "${ticket.current_status_key}" إلى "${newStatusKey}" في هذا المسار`);
  }

  const updatedTicket = enterpriseRepo.updateTicketStatus(ticketId, workflowId, newStatusKey);
  if (!updatedTicket) {
    throw new Error('تعذر تحديث التذكرة في مسار العمل المحدد');
  }

  if (transition?.auto_action_type === 'send_notification') {
    try {
      NotificationsService.addNotification({
        type: 'workflow_alert',
        title: `🔄 تحديث مرحلة سير العمل: ${ticket.ticket_number}`,
        message: `انتقلت التذكرة "${ticket.title}" إلى حالة ${newStatusKey}`,
        severity: 'info'
      });
    } catch {}
  }

  return updatedTicket;
}

function deleteWorkflowTicket(ticketId) {
  if (!ticketId) throw new Error('معرف التذكرة مطلوب');
  return enterpriseRepo.deleteWorkflowTicket(ticketId);
}

function resetPresetWorkflows() {
  return seedDefaultWorkflows(true);
}

module.exports = {
  seedDefaultWorkflows,
  getWorkflows,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  addWorkflowStatus,
  updateWorkflowStatus,
  deleteWorkflowStatus,
  saveWorkflowTransitions,
  getWorkflowTickets,
  warrantyUntilFor,
  createWorkflowTicket,
  updateTicketStatus,
  deleteWorkflowTicket,
  resetPresetWorkflows,
};
