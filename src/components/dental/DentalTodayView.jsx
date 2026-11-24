import { useEffect, useMemo, useState } from 'react';
import { getDentalRevenueLeakage as getRevenueLeakage, getDentalToday, listDentalProcedureCatalog } from '../../api/dental.js';
import { DentalOfflineBanner, useOnlineStatus } from './DentalSystemStates.jsx';
import DentalNotificationsBell from './DentalNotificationsBell.jsx';
import Ico from './DentalIcons.jsx';

/**
 * شاشة اليوم: كل رقم وكل صف جاي من الداتا بيز (المواعيد، الكراسي، التاريخ الطبي، المبالغ المعلقة).
 */

const icon = (children) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const CARD_META = {
  approved_unscheduled: {
    title: 'خطط علاج معتمدة ومتجدولتش',
    countUnit: 'مرضى',
    icon: icon(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></>),
  },
  missed_followup: {
    title: 'مرضى فاتهم ميعاد المراجعة',
    countUnit: 'مريض',
    icon: icon(<><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></>),
  },
  noshow_30days: {
    title: 'غياب من غير إلغاء (آخر 30 يوم)',
    countUnit: 'مواعيد',
    icon: icon(<><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></>),
  },
  pending_balances: {
    title: 'مستحقات عند مرضى',
    countUnit: 'مريض',
    icon: icon(<><rect x="2" y="4" width="20" height="16" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></>),
  },
};

const money = (n) => `${Math.round(n || 0).toLocaleString('en-US')} ج.م`;
const fmtDate = (s) => {
  const d = s ? new Date(String(s).replace(' ', 'T')) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) : '';
};
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
const SORTERS = {
  latest: (a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')),
  oldest: (a, b) => String(a.lastAt || '').localeCompare(String(b.lastAt || '')),
  highest: (a, b) => b.amount - a.amount,
};
const PREVIEW_ROWS = 5;
const STATUS = {
  booked: ['محجوز', 'upcoming'],
  confirmed: ['وصل', 'waiting'],
  completed: ['خلّص', 'done'],
  converted: ['خلّص', 'done'],
  no_show: ['غاب', 'noshow'],
};

function greeting(hour) {
  return hour < 12 ? 'صباح الخير' : hour < 18 ? 'نهارك سعيد' : 'مساء الخير';
}

export default function DentalTodayView({ onNavigate, currentUser }) {
  const [showAmounts, setShowAmounts] = useState(true);
  const [leaks, setLeaks] = useState(null); // null = loading
  const [today, setToday] = useState(null); // null = loading
  const [activeId, setActiveId] = useState(null);
  const [modalTab, setModalTab] = useState('latest'); // 'latest' | 'highest' | 'oldest'
  const [showAll, setShowAll] = useState(false);
  const online = useOnlineStatus();
  const [unreviewedPrices, setUnreviewedPrices] = useState(0);
  useEffect(() => {
    if (currentUser?.role !== 'admin') return;
    Promise.resolve(listDentalProcedureCatalog()).then((c) => setUnreviewedPrices(c?.unreviewed || 0)).catch(() => {});
  }, [currentUser?.role]);

  const now = new Date();
  const displayName = currentUser?.fullName || currentUser?.username || '';

  useEffect(() => {
    let alive = true;
    const load = () => Promise.resolve(getDentalToday()).then((d) => alive && setToday(d)).catch(() => alive && setToday({ appointments: [], alerts: [], chairsTotal: 0, chairsFree: 0, waiting: 0 }));
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    let alive = true;
    getRevenueLeakage()
      .then((rows) => alive && setLeaks(rows || []))
      .catch(() => alive && setLeaks([]));
    return () => { alive = false; };
  }, []);

  const cards = (leaks || []).map((l) => ({ ...CARD_META[l.id], ...l }));
  const totalAmount = cards.reduce((n, c) => n + c.amount, 0);
  const activeIndex = cards.findIndex((c) => c.id === activeId);
  const activeCard = activeIndex >= 0 ? cards[activeIndex] : null;
  const sortedPatients = useMemo(() => (activeCard ? [...activeCard.patients].sort(SORTERS[modalTab]) : []), [activeCard, modalTab]);
  const visiblePatients = showAll ? sortedPatients : sortedPatients.slice(0, PREVIEW_ROWS);

  const openCard = (id) => {
    setActiveId(id === activeId ? null : id);
    setShowAll(false);
  };

  const whatsappUrl = (phone, name) => {
    const digits = String(phone).replace(/\D/g, '').replace(/^0/, '');
    return `https://wa.me/20${digits}?text=${encodeURIComponent(`أهلاً بحضرتك ${name}، بنفكرك بموعد جلستك في عيادة الأسنان.`)}`;
  };

  const handleSendWhatsApp = (phone, name) => {
    if (phone) window.open(whatsappUrl(phone, name), '_blank');
  };

  const handleSendAllWhatsApp = () => {
    sortedPatients.filter((p) => p.phone).forEach((p) => handleSendWhatsApp(p.phone, p.name));
  };

  useEffect(() => {
    if (!activeId) return undefined;
    const onKey = (e) => e.key === 'Escape' && setActiveId(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeId]);

  const appointments = today?.appointments || [];
  const stats = [
    { label: 'مواعيد النهارده', value: appointments.length, go: 'appointments' },
    { label: 'مستنيين في الاستقبال', value: today?.waiting ?? 0, go: 'appointments' },
    { label: 'كراسي فاضية دلوقتي', value: today ? `${today.chairsFree}/${today.chairsTotal}` : '', go: 'appointments' },
  ];

  return (
    <div className="dental-container" dir="rtl">
      {!online && <DentalOfflineBanner />}
      {unreviewedPrices > 0 && (
        <div className="dental-pl-banner" role="status">
          <button type="button" className="dental-btn-secondary" onClick={() => onNavigate && onNavigate('settings')}>راجع الأسعار</button>
          <div><b>لسه {unreviewedPrices} سعر ما اتراجعش</b><p className="dental-pt-muted">أسعار الإجراءات استرشادية، راجعها من إعدادات العيادة قبل ما تحاسب مرضى.</p></div>
        </div>
      )}

      <header className="dental-today-head">
        <div className="dental-today-greet">
          <h1>{greeting(now.getHours())}{displayName ? ` يا ${displayName}` : ''}</h1>
          <p>{now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <div className="dental-today-actions">
          <button type="button" className="dental-btn-primary" onClick={() => onNavigate && onNavigate('appointments')}>
            <Ico n="plus" size={16} strokeWidth={2.4} /> موعد جديد
          </button>
          <button type="button" className="dental-btn-secondary" onClick={() => onNavigate && onNavigate('customers')}>
            <Ico n="userPlus" size={16} /> مريض جديد
          </button>
          <DentalNotificationsBell onNavigate={onNavigate} />
        </div>
      </header>

      <section className="dental-stat-row" aria-label="ملخص اليوم">
        {stats.map((s) => (
          <button type="button" key={s.label} className="dental-stat" onClick={() => onNavigate && onNavigate(s.go)}>
            <span>{s.label}</span>
            <b>{today ? s.value : '—'}</b>
          </button>
        ))}
      </section>

      <div className="dental-today-split">
        <section className="dental-today-agenda-card" aria-label="جدول النهارده">
          <h3 className="dental-card-title">جدول النهارده</h3>
          {today && appointments.length === 0 && (
            <p className="dental-empty-note">مفيش مواعيد النهارده. أول ما تحجز موعد هيظهر هنا.</p>
          )}
          <div className="dental-agenda-list">
            {appointments.map((a) => {
              const [label, tone] = STATUS[a.status] || [a.status, 'upcoming'];
              return (
                <div key={a.id} className="dental-agenda-row">
                  <span className="dental-agenda-time">{fmtTime(a.startAt)}</span>
                  <span className="dental-agenda-patient">{a.name}<small>{a.service}{a.doctor ? ` · ${a.doctor}` : ''}</small></span>
                  <span className="dental-agenda-chair">{a.chair}</span>
                  <span className={`dental-badge dental-badge-${tone}`}>{label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="dental-medical-alerts-card" aria-label="تنبيهات طبية">
          <div className="dental-alerts-header">
            <h3 className="dental-alerts-title"><Ico n="alert" size={18} /> تنبيهات طبية</h3>
            <span className="dental-pt-muted"><Ico n="lock" size={13} /> للدكاترة والمساعدين بس</span>
          </div>
          <div className="dental-alerts-list">
            {(today?.alerts || []).map((al) => (
              <div key={al.id} className="dental-alert-item">
                <div className="dental-alert-patient-info">
                  <span className="dental-alert-patient-name">{al.name}</span>
                  <span className="dental-alert-patient-loc">{fmtTime(al.startAt)} · {al.chair}</span>
                </div>
                <div className="dental-alert-tags">
                  {al.labels.map((l) => <span key={l} className="dental-alert-badge"><Ico n="alert" size={12} /> {l}</span>)}
                </div>
              </div>
            ))}
            {today && today.alerts.length === 0 && <p className="dental-empty-note">مفيش تنبيهات طبية لمرضى النهارده.</p>}
          </div>
        </aside>
      </div>

      {/* Revenue Leakage / Recovery Section ("فلوس بتضيع") */}
      <section className="dental-revenue-hub">
        <div className="dental-revenue-hub-header">
          <div className="dental-total-pending-box">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--dental-text-muted)' }}>
                إجمالي المبلغ المعلق
              </span>
              <span className="dental-total-pending-value">
                {showAmounts ? money(totalAmount) : '••••••••'}
              </span>
            </div>

            {totalAmount > 0 && (
              <button
                type="button"
                className="dental-btn-secondary"
                onClick={() => setShowAmounts(!showAmounts)}
                style={{ padding: '6px 12px', fontSize: '0.8rem', gap: '6px' }}
              >
                <span>{showAmounts ? 'إخفاء المبالغ' : 'اظهر المبالغ'}</span>
                <Ico n={showAmounts ? 'eyeOff' : 'eye'} size={16} />
              </button>
            )}
          </div>

          <div className="dental-revenue-title-area" style={{ textAlign: 'left' }}>
            <h2 className="dental-revenue-title">
              <span>فلوس بتضيع</span>
              <Ico n="wallet" size={22} />
            </h2>
            <p className="dental-revenue-subtitle">
              الفلوس اللي واقفة في العيادة وتقدر ترجعها
            </p>
          </div>
        </div>

        {leaks !== null && totalAmount === 0 && (
          <div className="dental-leak-empty">
            <div className="dental-leak-empty-art" aria-hidden="true">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div className="dental-leak-empty-text">
              <h3>مفيش تسريب النهارده</h3>
              <p>كل خطط العلاج متجدولة، ومفيش مستحقات ولا مواعيد فايتة. أول ما يظهر مبلغ واقف هتلاقيه هنا.</p>
              <button type="button" className="dental-btn-secondary" onClick={() => onNavigate && onNavigate('reports')}>
                اعرض تقرير الشهر
              </button>
            </div>
          </div>
        )}

        {totalAmount > 0 && (
          <div className="dental-leak-anchor">
            <div className="dental-retention-cards-grid">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className={`dental-retention-card${card.id === activeId ? ' is-active' : ''}`}
                  onClick={() => openCard(card.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openCard(card.id)}
                  role="button"
                  tabIndex={0}
                  aria-expanded={card.id === activeId}
                >
                  <h3 className="dental-retention-card-title">
                    {card.icon}
                    <span>{card.title}</span>
                  </h3>

                  <div className="dental-retention-card-meta">
                    <span className="dental-retention-count">{card.count} {card.countUnit}</span>
                    <span className="dental-retention-amount">
                      {showAmounts ? `${card.estimated ? 'تقديري ' : ''}${money(card.amount)}` : '••••••'}
                    </span>
                  </div>

                  <div className="dental-retention-card-link">
                    <span>اعرض المرضى</span>
                    <Ico n="chevron" size={16} />
                  </div>
                </div>
              ))}
            </div>

            {activeCard && (
              <>
                <div className="dental-leak-backdrop" onClick={() => setActiveId(null)} />
                <span className="dental-leak-arrow" style={{ right: `calc(${activeIndex} * 25% + 12%)` }} />
                <div className={`dental-leak-popover ${activeIndex >= 2 ? 'is-left' : ''}`}>
                  <div className="dental-mac-window">
                    <div className="dental-mac-window-head">
                      <div>
                        <h3 className="dental-mac-window-title">{activeCard.title}</h3>
                        <p className="dental-mac-window-subtitle">
                          {activeCard.count} {activeCard.countUnit} · بإجمالي {money(activeCard.amount)}
                        </p>
                      </div>
                      <button type="button" className="dental-mac-close-btn" onClick={() => setActiveId(null)} aria-label="إغلاق">
                        <Ico n="close" size={18} />
                      </button>
                    </div>

                    <div style={{ padding: '12px 20px 0 20px', display: 'flex', justifyContent: 'center' }}>
                      <div className="dental-segmented-control" role="tablist">
                        {[['latest', 'الأحدث'], ['highest', 'الأعلى مبلغ'], ['oldest', 'الأقدم']].map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={modalTab === key}
                            className={`dental-segment-btn ${modalTab === key ? 'is-active' : ''}`}
                            onClick={() => setModalTab(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="dental-mac-window-body">
                      {visiblePatients.map((patient) => (
                        <div key={patient.id} className="dental-modal-patient-row">
                          <div className="dental-modal-patient-meta">
                            <span className="dental-modal-patient-name">{patient.name}</span>
                            {patient.lastAt && (
                              <span className="dental-modal-patient-sub">آخر زيارة {fmtDate(patient.lastAt)}</span>
                            )}
                          </div>

                          <span className="dental-modal-patient-amount">{money(patient.amount)}</span>

                          <div className="dental-modal-actions">
                            <button
                              type="button"
                              className="dental-btn-open-file"
                              onClick={() => {
                                setActiveId(null);
                                if (onNavigate) onNavigate('customers');
                              }}
                            >
                              افتح الملف
                            </button>

                            {patient.phone ? (
                              <button
                                type="button"
                                className="dental-btn-whatsapp"
                                onClick={() => handleSendWhatsApp(patient.phone, patient.name)}
                              >
                                <span>ابعت واتساب</span>
                                <Ico n="chat" size={16} />
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.76rem', color: '#9CA3AF', padding: '4px 8px' }}>
                                مفيش رقم
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="dental-mac-window-foot" style={{ justifyContent: 'space-between' }}>
                      <button type="button" className="dental-btn-checkout" onClick={handleSendAllWhatsApp}>
                        <span>ابعت واتساب للكل ({sortedPatients.filter((p) => p.phone).length})</span>
                        <Ico n="chat" size={18} />
                      </button>
                      {sortedPatients.length > PREVIEW_ROWS && (
                        <button type="button" className="dental-btn-open-file" onClick={() => setShowAll((v) => !v)}>
                          {showAll ? 'عرض أقل' : `عرض الكل (${sortedPatients.length})`}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>

    </div>
  );
}
