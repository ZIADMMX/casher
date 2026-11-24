const onboardingService = require('../services/onboarding.service');
const { logError } = require('../services/logger.service');
const authService = require('../services/auth.service');
const { safeHandle } = require('./safeHandle');

/**
 * حارس القنوات المعدِّلة لمعالج الإعداد:
 * - مع جلسة مسجلة: يشترط صلاحية المدير
 * - بدون جلسة: مسموح فقط قبل إنشاء أي مستخدم (أول تشغيل)، وليس لمجرد أن
 *   المعالج لم يكتمل؛ فقد يعمل متجر لم يُكمل المعالج قط
 */
function requireOnboardingMutationAllowed() {
  const session = authService.getCurrentSession();
  if (session) {
    authService.requireAdmin();
    return;
  }

  if (!authService.isSetupRequired()) {
    throw new Error('غير مصرح لك: سجّل الدخول كمدير لتعديل إعداد النظام');
  }
}

function registerOnboardingHandlers() {
  safeHandle('onboarding:getState', async () => {
    return { success: true, data: onboardingService.getOnboardingState() };
  });

  safeHandle('onboarding:getPresets', async () => {
    return { success: true, data: onboardingService.getPresets() };
  });

  safeHandle('onboarding:getPreset', async (_event, sectorKey) => {
    return { success: true, data: onboardingService.getPresetByKey(sectorKey) };
  });

  safeHandle('onboarding:activatePreset', async (_event, payload) => {
    requireOnboardingMutationAllowed();
    return { success: true, data: onboardingService.activatePreset(payload || {}) };
  });

  safeHandle('onboarding:updateState', async (_event, stateData) => {
    requireOnboardingMutationAllowed();
    return { success: true, data: onboardingService.updateOnboardingState(stateData) };
  });

  safeHandle('onboarding:preview', async (_event, previewData) => {
    return { success: true, data: onboardingService.previewCustomizedCatalog(previewData) };
  });

  safeHandle('onboarding:provision', async (_event, payload) => {
    requireOnboardingMutationAllowed();
    const session = authService.getCurrentSession();
    const summary = onboardingService.provisionSectorData(payload, {
      userId: session?.id ?? null,
      username: session?.username,
    });
    return { success: true, data: summary };
  });

  safeHandle('onboarding:reset', async () => {
    requireOnboardingMutationAllowed();
    return { success: true, data: onboardingService.resetOnboarding() };
  });
}

module.exports = {
  registerOnboardingHandlers,
};
