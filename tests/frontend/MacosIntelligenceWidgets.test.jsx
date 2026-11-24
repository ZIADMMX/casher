import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SmartCrossSellBar from '../../src/components/pos/SmartCrossSellBar.jsx';
import CashFlowRunwayCard from '../../src/components/financial/CashFlowRunwayCard.jsx';
import DentalNoShowBadge from '../../src/components/dental/DentalNoShowBadge.jsx';
import GymChurnAlertBadge from '../../src/components/gym/GymChurnAlertBadge.jsx';
import LegalDeadlineCountdownBadge from '../../src/components/legal/LegalDeadlineCountdownBadge.jsx';
import CaseProfitabilityCard from '../../src/components/legal/CaseProfitabilityCard.jsx';

describe('macOS Intelligence Frontend Widgets', () => {
  afterEach(() => {
    cleanup();
    delete window.electronAPI;
  });

  describe('SmartCrossSellBar', () => {
    it('renders nothing when cart is empty', () => {
      const { container } = render(<SmartCrossSellBar cart={[]} />);
      expect(container.firstChild).toBeNull();
    });

    it('renders cross-sell suggestion with macOS styling and calls onAddToCart on button click', async () => {
      const mockGetCrossSell = vi.fn(async () => [
        {
          targetVariantId: 20,
          name: 'سكر أبيض 1ك',
          price: 35,
          confidencePercent: 83,
        },
      ]);

      window.electronAPI = {
        getCrossSellRecommendations: mockGetCrossSell,
      };

      const handleAdd = vi.fn();
      render(
        <SmartCrossSellBar
          cart={[{ id: 10, variant_id: 10, productName: 'شاي العروسة', unitPrice: 25 }]}
          onAddToCart={handleAdd}
        />
      );

      await waitFor(() => expect(screen.getByText('سكر أبيض 1ك')).toBeTruthy());
      expect(screen.getByText('83% ارتباط')).toBeTruthy();
      expect(screen.getByText('35.00 ج.م')).toBeTruthy();

      const btn = screen.getByTitle('إضافة سكر أبيض 1ك إلى السلة');
      fireEvent.click(btn);

      expect(handleAdd).toHaveBeenCalledTimes(1);
      expect(handleAdd.mock.calls[0][0].name).toBe('سكر أبيض 1ك');
    });
  });

  describe('CashFlowRunwayCard', () => {
    it('renders financial runway forecast with macOS eye-comfort status pill', async () => {
      window.electronAPI = {
        predictCashRunway: vi.fn(async () => ({
          isReliable: true,
          status: 'HEALTHY',
          runwayDays: null,
          currentLiquidCash: 25000,
          netDailyFlow: 1200,
          duePayablesTotal: 4000,
          message: 'السيولة النقدية مستقرة والتدفق اليومي يغطي الالتزامات بنجاح.',
        })),
      };

      render(<CashFlowRunwayCard />);

      await waitFor(() => expect(screen.getByText('مدرج الأمان والسيولة النقدية المتوقعة')).toBeTruthy());
      expect(screen.getByText('مستقرة • أمان مالي 60+ يوماً')).toBeTruthy();
      expect(screen.getByText('25,000 ج.م')).toBeTruthy();
      expect(screen.getByText('+1,200 ج.م/يوم')).toBeTruthy();
    });
  });

  describe('DentalNoShowBadge', () => {
    it('renders no-show badge and toggles popover details on click', async () => {
      window.electronAPI = {
        calculateDentalNoShowRisk: vi.fn(async () => ({
          isReliable: true,
          attendancePercent: 35,
          noShowRiskPercent: 65,
          riskCategory: 'CRITICAL',
          suggestedAction: 'احتمالية الحضور ضعيفة (< 40%): يوصى الاستقبال بالاتصال الهاتفي قبل الموعد بـ 4 ساعات.',
          factors: [{ description: 'فارق الحجز طويل (20 يوم).' }],
        })),
      };

      render(
        <DentalNoShowBadge
          patientId={101}
          appointmentDate="2026-11-25T10:00:00"
          patientPhone="01000000123"
        />
      );

      await waitFor(() => expect(screen.getByText('خطر غياب 65%')).toBeTruthy());

      // Click to open macOS popover
      fireEvent.click(screen.getByText('خطر غياب 65%'));

      expect(screen.getByText(/تحليل الحضور الإحصائي للموعد/)).toBeTruthy();
      expect(screen.getByText(/فارق الحجز طويل/)).toBeTruthy();
      expect(screen.getByText(/اتصال لتأكيد الحضور/)).toBeTruthy();
    });
  });

  describe('GymChurnAlertBadge', () => {
    it('renders churn risk alert badge and opens popover on hover/click', async () => {
      window.electronAPI = {
        evaluateGymMemberChurnRisk: vi.fn(async () => ({
          isReliable: true,
          customerId: 42,
          churnRiskPercent: 75,
          riskStatus: 'AT_RISK',
          severity: 'WARNING',
          baselineVisitsPerWeek: 4.0,
          recentVisitsPerWeek: 1.0,
          daysRemaining: 18,
          rationale: 'برود في وتيرة التمرين: تراجع الحضور من 4 إلى 1 زيارة أسبوعياً.',
          recommendedAction: 'إرسال رسالة تشجيعية عبر واتساب تتضمن جدول كلاسات.',
        })),
      };

      render(<GymChurnAlertBadge customerId={42} />);

      await waitFor(() => expect(screen.getByText('برود في التمرين')).toBeTruthy());
      expect(screen.getByText('(75%)')).toBeTruthy();

      // Click to open popover
      fireEvent.click(screen.getByText('برود في التمرين'));

      expect(screen.getByText('مؤشر المواظبة والاحتباس')).toBeTruthy();
      expect(screen.getByText('متبقي 18 يوم')).toBeTruthy();
      expect(screen.getByText('المعدل الأساسي')).toBeTruthy();
      expect(screen.getByText(/إرسال رسالة تشجيعية/)).toBeTruthy();
    });
  });

  describe('LegalDeadlineCountdownBadge', () => {
    it('renders statutory appeal countdown badge with critical style and popover', async () => {
      window.electronAPI = {
        calculateLegalDeadlines: vi.fn(async () => ({
          isReliable: true,
          caseId: 10,
          caseNumber: '101/2026',
          caseType: 'civil',
          statutoryDays: 40,
          verdictDate: '2026-11-01',
          deadlineDate: '2026-12-13',
          daysRemaining: 4,
          status: 'CRITICAL_DEADLINE',
          severity: 'CRITICAL',
          isCritical: true,
          isDismissed: false,
          alertMessage: 'مهلة حرجة جداً: متبقي 4 أيام فقط لرفع صحيفة الطعن.',
          legalRule: 'الميعاد القانوني: 40 يوماً (مع امتداد العطلات الرسمية القضائية).',
        })),
      };

      render(<LegalDeadlineCountdownBadge caseId={10} status="judged" />);

      await waitFor(() => expect(screen.getByText('متبقي 4 يوم')).toBeTruthy());

      // Click to open popover
      fireEvent.click(screen.getByText('متبقي 4 يوم'));

      expect(screen.getByText('المسار الحرج للطعن القضائي')).toBeTruthy();
      expect(screen.getByText('40 يوماً قانونياً')).toBeTruthy();
      expect(screen.getByText('2026-12-13')).toBeTruthy();
      expect(screen.getByText(/مهلة حرجة جداً/)).toBeTruthy();
    });
  });

  describe('CaseProfitabilityCard', () => {
    it('renders case profitability index and net margin breakdown', async () => {
      window.electronAPI = {
        evaluateLegalCaseProfitability: vi.fn(async () => ({
          isReliable: true,
          caseId: 10,
          caseNumber: '101/2026',
          contractAmount: 30000,
          effectiveRevenue: 30000,
          totalHours: 12,
          totalCost: 4000,
          attendedSessions: 2,
          netProfit: 26000,
          profitMarginPercent: 86.7,
          profitabilityStatus: 'HIGHLY_PROFITABLE',
          severity: 'NORMAL',
          diagnosis: 'قضية ذات ربحية ممتازة (86.7%): صافي الربح 26,000 ج.م.',
        })),
      };

      render(<CaseProfitabilityCard caseId={10} />);

      await waitFor(() => expect(screen.getByText('مؤشر ربحية القضية')).toBeTruthy());
      expect(screen.getByText('ربحية ممتازة (86.7%)')).toBeTruthy();
      expect(screen.getByText('30,000')).toBeTruthy();
      expect(screen.getByText('4,000')).toBeTruthy();
      expect(screen.getByText('26,000')).toBeTruthy();
      expect(screen.getByText(/قضية ذات ربحية ممتازة/)).toBeTruthy();
    });
  });
});
