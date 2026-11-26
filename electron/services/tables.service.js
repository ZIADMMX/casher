// Restaurant tables and their open checks. Paying a check goes through the
// normal sales service (see createSale's tableTabId), so stock, shifts and
// reports work exactly as for any other sale.
const tablesRepo = require('../repositories/tables.repository');
const variantsRepo = require('../repositories/productVariants.repository');
const shiftsRepo = require('../repositories/shifts.repository');
const { requireAuth, getCurrentSession } = require('./auth.service');
const { resolveModifiers, cleanNote, getCatalog: getAddonCatalog } = require('./modifiers.service');
const recipesRepo = require('../repositories/recipes.repository');
const inventoryRepo = require('../repositories/inventory.repository');

const MAX_TABLES = 200;

function positiveId(value, label) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`${label} غير صالح`);
  return id;
}

// Same rule as a normal sale: no open shift (which needs attendance), no orders.
function requireOpenShift() {
  const session = getCurrentSession();
  const shift = shiftsRepo.getCurrentOpenShift(session?.id);
  if (!shift) throw new Error('افتح الوردية أولاً قبل استقبال طلبات الطاولات');
}

function getTables() {
  requireAuth();
  return tablesRepo.getTables();
}

function addTable(name) {
  requireAuth();
  const tables = tablesRepo.getTables();
  if (tables.length >= MAX_TABLES) throw new Error('وصلت للحد الأقصى لعدد الطاولات');
  const cleanName = String(name ?? '').trim() || `طاولة ${tables.length + 1}`;
  if (cleanName.length > 40) throw new Error('اسم الطاولة طويل جدًا');
  if (tables.some((table) => table.name === cleanName)) throw new Error('فيه طاولة بنفس الاسم');
  tablesRepo.addTable(cleanName);
  return tablesRepo.getTables();
}

function removeTable(tableId) {
  requireAuth();
  const id = positiveId(tableId, 'رقم الطاولة');
  if (!tablesRepo.getTable(id)) throw new Error('الطاولة غير موجودة');
  if (tablesRepo.getOpenTabForTable(id)) throw new Error('الطاولة عليها حساب مفتوح؛ اقفله الأول');
  tablesRepo.retireTable(id);
  return tablesRepo.getTables();
}

function tabWithItems(tabId) {
  const tab = tablesRepo.getTab(tabId);
  const items = tablesRepo.getTabItems(tabId);
  const sum = (list) => Math.round(list.reduce((acc, item) => acc + item.quantity * item.unit_price, 0) * 100) / 100;
  // total is what is still unpaid; parts of a split check may already be paid.
  return { ...tab, items, total: sum(items.filter((item) => item.paid_sale_id == null)), paid_total: sum(items.filter((item) => item.paid_sale_id != null)) };
}

// Opens the table's check, or returns the one already open.
function openTab(tableId) {
  requireAuth();
  requireOpenShift();
  const id = positiveId(tableId, 'رقم الطاولة');
  if (!tablesRepo.getTable(id)) throw new Error('الطاولة غير موجودة');
  const existing = tablesRepo.getOpenTabForTable(id);
  if (existing) return tabWithItems(existing.id);
  return tabWithItems(tablesRepo.openTab(id, getCurrentSession()?.id));
}

function getOpenTab(tabId) {
  requireAuth();
  const tab = tablesRepo.getTab(positiveId(tabId, 'رقم الحساب'));
  if (!tab || tab.status !== 'open') throw new Error('الحساب ده اتقفل بالفعل');
  return tabWithItems(tab.id);
}

// What leaves the shelf for these lines (a recipe's ingredients, or the item itself; a service: nothing).
function stockNeeds(lines) {
  const needs = new Map();
  for (const line of lines) {
    const recipe = recipesRepo.getRecipe(Number(line.variantId));
    const variant = variantsRepo.getById(Number(line.variantId));
    const parts = recipe.length
      ? recipe.map((ing) => ({ variantId: ing.ingredient_variant_id, quantity: Math.round(Number(line.quantity) * ing.quantity * 1000) / 1000, label: ing.product_name || ing.sku }))
      : (variant && !variant.is_service ? [{ variantId: Number(line.variantId), quantity: Number(line.quantity), label: variant.sku }] : []);
    for (const part of parts) {
      const current = needs.get(part.variantId) || { quantity: 0, label: part.label };
      current.quantity += part.quantity;
      needs.set(part.variantId, current);
    }
  }
  return needs;
}

// Same stock rule as paying: the kitchen must not cook what the till could not bill later. What is already on
// this check (unpaid) counts together with the new round.
function assertStockForRound(tabId, newLines) {
  const session = getCurrentSession();
  if (session?.centralRequest) return; // a branch till is checked against its own warehouse by the central server
  const warehouseId = inventoryRepo.getDefaultWarehouseId();
  if (!warehouseId) return;
  const onCheck = tablesRepo.getTabItems(tabId).filter((item) => item.paid_sale_id == null);
  const needs = stockNeeds([...onCheck.map((item) => ({ variantId: item.variant_id, quantity: item.quantity })), ...newLines]);
  for (const [variantId, need] of needs) {
    const available = inventoryRepo.getStockQuantity(warehouseId, variantId);
    if (available < need.quantity) {
      throw new Error(`الكمية المتاحة غير كافية للصنف (${need.label || 'الصنف'}). المطلوب: ${need.quantity}، المتاح: ${available}`);
    }
  }
}

// Sends new items to the kitchen as one round. Prices come from the catalog, not the till.
function sendRound(tabId, items) {
  requireAuth();
  requireOpenShift();
  const id = positiveId(tabId, 'رقم الحساب');
  const tab = tablesRepo.getTab(id);
  if (!tab || tab.status !== 'open') throw new Error('الحساب ده اتقفل بالفعل');
  if (!Array.isArray(items) || items.length === 0) throw new Error('مفيش أصناف جديدة تتبعت للمطبخ');
  if (items.length > 100) throw new Error('أصناف كتير في دفعة واحدة');

  const catalog = getAddonCatalog();
  const lines = items.map((item) => {
    const variantId = positiveId(item?.variantId, 'الصنف');
    const quantity = Number(item?.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000) throw new Error('الكمية غير صالحة');
    const variant = variantsRepo.getById(variantId);
    if (!variant) throw new Error('صنف غير موجود في المنيو');
    const { modifiers, extra } = resolveModifiers(item?.modifiers, catalog);
    const unitPrice = Math.round(((Number(variant.selling_price) || 0) + extra) * 100) / 100;
    return { variantId, quantity, unitPrice, modifiers, note: cleanNote(item?.note) };
  });

  assertStockForRound(id, lines);
  const roundId = tablesRepo.addRound(id, lines, getCurrentSession()?.id);

  try {
    const eventBus = require('./eventBus.service');
    eventBus.emit('kitchen:order_dispatched', {
      tabId: id,
      roundId,
      itemsCount: lines.length,
      tableName: tab?.table_name || `طاولة #${tab?.table_number || id}`,
    });
  } catch {}

  // roundId lets the till print this round's kitchen ticket.
  return { ...tabWithItems(id), roundId };
}

// Only an empty check can be cancelled; anything the kitchen received must be paid.
function cancelTab(tabId) {
  requireAuth();
  const id = positiveId(tabId, 'رقم الحساب');
  if (tablesRepo.getTabItems(id).length > 0) throw new Error('الحساب فيه أصناف اتبعتت للمطبخ؛ لازم يتدفع');
  const result = tablesRepo.closeTab(id, 'cancelled');
  if (!result.changes) throw new Error('الحساب ده اتقفل بالفعل');
  return tablesRepo.getTables();
}

// A wrong order that was sent: a manager takes the line off the check. It is written to the audit log with the reason.
function voidItem(itemId, reason) {
  requireAuth();
  requireOpenShift();
  const id = positiveId(itemId, 'الصنف');
  const why = String(reason ?? '').trim().slice(0, 120);
  if (why.length < 3) throw new Error('اكتب سبب إلغاء الصنف (3 حروف على الأقل)');
  const item = tablesRepo.getItem(id);
  if (!item || item.tab_status !== 'open') throw new Error('الحساب ده اتقفل بالفعل');
  if (item.paid_sale_id != null) throw new Error('الصنف ده اتدفع بالفعل');
  if (item.voided_at) throw new Error('الصنف ده اتلغى بالفعل');
  if (!tablesRepo.voidUnpaidItem(id, getCurrentSession()?.id, why).changes) throw new Error('الصنف ده اتدفع أو اتلغى بالفعل');
  try {
    const session = getCurrentSession();
    require('./audit.service').logAction({
      actionType: 'table_item_voided',
      title: `إلغاء صنف من حساب طاولة: ${item.product_name || 'صنف'}`,
      details: `${item.quantity} × ${item.unit_price} ج.م، السبب: ${why}`,
      amount: Math.round(item.quantity * item.unit_price * 100) / 100,
      userId: session?.id, username: session?.username, severity: 'warning',
    });
  } catch { /* the audit trail must not block the floor */ }
  return tabWithItems(item.tab_id);
}

// The guests moved: the whole check goes to another free table.
function moveTab(tabId, toTableId) {
  requireAuth();
  const id = positiveId(tabId, 'رقم الحساب');
  const toId = positiveId(toTableId, 'رقم الطاولة');
  const tab = tablesRepo.getTab(id);
  if (!tab || tab.status !== 'open') throw new Error('الحساب ده اتقفل بالفعل');
  if (tab.table_id === toId) throw new Error('الحساب على الطاولة دي بالفعل');
  if (!tablesRepo.getTable(toId)) throw new Error('الطاولة غير موجودة');
  if (tablesRepo.getOpenTabForTable(toId)) throw new Error('الطاولة دي عليها حساب مفتوح');
  tablesRepo.moveTab(id, toId);
  return tabWithItems(id);
}

module.exports = {
  voidItem,
  moveTab,
  getTables,
  addTable,
  removeTable,
  openTab,
  getOpenTab,
  sendRound,
  cancelTab,
};
