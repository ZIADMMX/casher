# قطاع عيادات الأسنان (`dental_clinic`) — خطة التنفيذ

> **للمنفّذ (agent أو إنسان):** استخدم `superpowers:subagent-driven-development` (الأفضل) أو `superpowers:executing-plans`. الخطوات بصيغة checkbox. اقرأ "الأعمدة الثابتة" و"قواعد كل مهمة" قبل أي مهمة.

**الهدف:** نظام عيادة أسنان كامل (مريض، رسم أسنان، خطة علاج، مواعيد، فلوس، معمل، استدعاء) يحلّ محل قطاع الصيانة في شاشة اختيار القطاع، وفكرته اللي تشدّ الدكتور: **لوحة "فلوس بتضيع"** اللي بتقول للدكتور كل صباح كام جنيه واقف في العيادة ومحتاج مكالمة.

**المعمارية:** قطاع جديد بنفس نمط `auto_workshop` و`law_firm`: ترحيل `ensureDental` + خدمات في `electron/services/dental/` + `dental.handler.js` + صفحات في `src/components/dental/`. المواعيد بتركب على `appointments.service` الموجود، والتحصيل بيمرّ على `sales.service.createSale` (زي ما أوامر الشغل بتعمل)، والمريض صف في `customers`. البيانات الطبية مشفّرة على مستوى الحقل، وخارج المزامنة والسحابة والمساعد الذكي.

**التقنيات:** Electron + better-sqlite3 + React (RTL) + Jest (backend) + Vitest (frontend) + `three` (موجودة في `package.json` ومستخدمة في `Three3DLogo.jsx`). **ممنوع إضافة أي مكتبة جديدة.** المجسم ثلاثي الأبعاد بـ `three` اللي عندنا، ورسم SVG ثنائي كبديل للأجهزة الضعيفة.

**المواصفات (Spec):** القسم "قرارات التصميم" تحت. ما فيش ملف spec منفصل: صاحب المنتج طلب الخطة مباشرة بدل جلسة الأسئلة، وكل قرار مش مقوله هو بيتعلّم "قراري" عشان يتراجع.

---

## قرارات التصميم

### الفكرة اللي بتجذب العميل (قراري — راجعها)
المنافسين (برامج عيادات أسنان) كلهم بيعرضوا "ملف مريض وحجوزات". الدكتور بيشتري لما يشوف **رقم بالجنيه**. فشاشة "اليوم" مبنية حوالين 4 أرقام:

| الرقم | تعريفه بالظبط |
|---|---|
| خطط علاج معتمدة ومتجدولتش | بنود حالتها `approved` ومالهاش موعد أو زيارة بعد 14 يوم من الاعتماد، المبلغ = مجموع صافي سعرها |
| مرضى فاتهم ميعاد المراجعة | آخر زيارة مكتملة + `recall_months` (من آخر إجراء، الافتراضي 6) فات، ومفيش موعد قادم. المبلغ تقديري = متوسط التحصيل للزيارة آخر 12 شهر |
| غياب من غير إلغاء (30 يوم) | مواعيد `no_show`، المبلغ = سعر خدمة الموعد |
| مستحقات عند مرضى | مجموع الأرصدة الموجبة لزيارات اتنفّذت |

كل صف جنبه زر "ابعت واتساب" بنقرة واحدة. ده اللي بيتباع في العرض التجريبي، وعشانه بنعمل بيانات تجريبية (Task 22).

### قراراتي في الشكل والتخزين (كلها قابلة للتغيير قبل Task 2)
1. **المريض = صف في `customers`** + جدول `dental_patients` (زي `vehicles` ما بتشير على العميل). كده الفواتير والديون والتقارير الموجودة تفضل شغالة.
2. **الطبيب = مورد موعد من نوع `employee`، والكرسي = مورد `chair`.** الموعد بيتسجّل على الطبيب في `appointments`، والكرسي في جدول جانبي `dental_visit_chairs` بفحص تعارض جوه نفس الـ transaction. ده بيمنع تعديل `appointments.repository` المشترك مع الجيم والصالون.
3. **رسم الأسنان "append-only":** كل تغيير على سن حدث جديد في `dental_tooth_events`، والحالة الحالية بتتحسب من الأحداث. التصحيح = حدث عكسي بسبب. ما فيش UPDATE ولا DELETE على الأحداث (ترجمة الـ trigger اللي في `legal.js`).
4. **ترقيم الأسنان FDI دايمًا في القاعدة** (11–48 دائمة، 51–85 لبنية). الواجهة تعرض FDI أو Universal حسب إعداد.
5. **الصور والتواقيع ملفات على القرص** مشفّرة تحت `userData/dental-files/` ومسارها وhash في القاعدة. (قاعدة SQLite ممتلئة base64 هي النقص رقم 5 في `docs/sector-readiness.md`.)
6. **التشفير على مستوى الحقل (AES-256-GCM)** للنص الطبي: التاريخ المرضي، ملاحظات الزيارة، ملاحظات الأسنان، الروشتات. الهويات (الاسم، التليفون، رقم الملف) بدون تشفير عشان البحث. الثمن: ما نقدرش نبحث في نص التشخيص بـ SQL.
7. **البيانات الطبية لا تخرج من الجهاز:** خارج `SYNC_TABLES`، خارج مزامنة `central-server`، خارج الويب هوكس، خارج أدوات المساعد الذكي، وبدون أي معلومة طبية في رسائل واتساب.
8. **مفيش تسعير مفروض:** قائمة الإجراءات بتتزرع بأسماء وأسعار مبدئية والدكتور بيعدّلها (`dental.prices`). الأسعار المبدئية بتتعلّم "استرشادية" في الواجهة.
9. **صلاحيات منفصلة بين الطبي والمالي:** الاستقبال يشوف الموعد والرصيد ومايشوفش التشخيص، والطبيب يشوف الطبي ومايشوفش تكلفة المعمل وأرباح العيادة (نفس فكرة `stripCosts` في `autoWorkshop.handler.js`).
10. **مجسم ثلاثي الأبعاد للأسنان الـ 32 (فكرة صاحب المنتج):** قدام الطبيب فكّان بأسنانهم (دائمة ولبنية) بيلفّهم ويقرّب، ويضغط على السن فتتعلّم "مصاب" بضغطة واحدة ويطلع popover على شكل macOS يختار منه الحالة الدقيقة والأسطح. الأسنان **مولّدة بالكود** (مفيش ملفات نماذج خارجية ولا تراخيص)، بنفس أسلوب `Three3DLogo.jsx`. الرسم ثنائي الأبعاد (SVG) يفضل كبديل تلقائي لو الجهاز ضعيف أو WebGL مش شغّال. (Task 5b)
11. **شكل القطاع (قراري من طلب صاحب المنتج):** زجاجي هادي مريح للعين، برتقالي وأبيض خوخي متدرّج، والذهبي للكلام المميز بس. التطبيق لسه ما عندوش ملف توكنز مركزي، فالقطاع بياخد ملف توكنز خاص بيه بأسماء `--color-*` المعتمدة في `fox-design-system` عشان يتدمج بعدين من غير تعديل. (Task 3b، والبرومبتات في `2026-11-20-dental-clinic-design-prompts.md`)

### ما بنعمله في مكان الصيانة
**مرحلتين، مش حذف:**
- **المرحلة 1 (في هذه الخطة، Task 1):** شيل كارت `maintenance` من `SectorCardsStep.jsx` (يبقى مش متاح لتركيبات جديدة). **ما نمسحش** سياسة الصفحات ولا الجداول ولا الصفحة ولا الاختبارات. أي تركيب قديم على الصيانة يفضل يشتغل.
- **المرحلة 2 (Task 24، بعد الإطلاق):** حذف كود الصيانة بس بعد ما Task 0 / S8 تثبت إن مفيش عميل مفعّل عليها.

### أهداف / غير أهداف / أهداف مضادة
**أهداف:** ملف مريض + رسم أسنان + خطة علاج بموافقة + مواعيد دكتور/كرسي + تحصيل وتقسيط + معمل + استدعاء + لوحة التسريب + طباعة (فاتورة، روشتة، عرض سعر، شهادة) + أمان البيانات الطبية + نسخ احتياطي يشمل الملفات.

**غير أهداف (قرار، مش نسيان):** مطالبات تأمين، عارض أشعة DICOM (بنحفظ الصورة بس)، أرشيف أدوية (الروشتة نص حر)، بوابة مريض أو حجز أونلاين (المزامنة مع الموبايل متوقفة أصلًا حسب `sector-readiness.md`)، تعدد فروع للعيادة (متروك للـ `branches` الموجود، ما نضيفش `branch_id` دلوقتي).

**أهداف مضادة (لو حصلت يبقى فشلنا حتى لو كل حاجة اشتغلت):** أي نص طبي يظهر في ملف نص عادي على القرص أو في سجل أو في رسالة واتساب أو في مزامنة؛ دكتور يعدّل سجل علاج قديم من غير أثر؛ حجز كرسي مرتين.

---

## الأعمدة الثابتة (Global Constraints)

- الواجهة عربي RTL، واستخدم توكنز `fox-design-system` (ما فيش ألوان أو z-index مكتوبة بإيدك). **استثناء مقصود:** حاوية رسم الأسنان `dir="ltr"` لأن يمين المريض لازم يفضل على شمال الشاشة.
- كل ترحيل **آمن للتكرار** (`CREATE ... IF NOT EXISTS` + `addColumnIfMissing` من `./helpers`) ومسجّل **في مكانين** في `electron/database/migrations/index.js`: خطوة `currentVersion < 44` **وكمان** القائمة الأخيرة (بعد `ensureAutoWorkshop`). السبب الموثّق جوه الملف: تركيب على نسخة سابقة بيفوّت الجداول لو اتسجّل في مكان واحد.
- `DATABASE_SCHEMA_VERSION` في `electron/database/connection.js:29` من 43 إلى 44.
- أي قناة IPC جديدة بادئتها `dental:` وبتتسجّل بـ `safeHandle` وليها صلاحية في `electron/security/permissions.js` (S1). قناة بدون صلاحية = مرفوضة.
- بعد أي تعديل في `electron/preload.js`: `node scripts/generate-renderer-api.js` ثم `--check` لازم ينجح.
- الفلوس: بالقرش كأعداد صحيحة في الحسابات الداخلية، وتتحوّل لجنيه عند الكتابة في جداول `sales` القديمة. جنيه مصري فقط.
- التواريخ ISO (`YYYY-MM-DD` أو `YYYY-MM-DDTHH:mm`) بتوقيت الجهاز.
- ممنوع `console.log` في كود جديد (استخدم `logger.service`)، وممنوع بيانات طبية في أي لوج أو رسالة خطأ.
- ملفات الـ jest بتشارك قاعدة `%TEMP%\kashiear\shop.db` (نقص رقم 1 في الجاهزية): ملفات اختبار قطاع الأسنان لازم تنضّف جداولها في `beforeEach` وما تعتمدش على بيانات ملف تاني.
- لا تبني على التعديلات غير المحفوظة حاليًا في `central-server.js` و`lanServer.service.js` (مش بتاعت الخطة). اشتغل على branch جديد `feature/dental-clinic` من commit نظيف (`using-git-worktrees` مفضّل).

## نقاط مراجعة (Review Focus) — أكتر 5 حاجات هتعضّ

1. **تعديل أو مسح سجل علاج قديم:** الدكتور "يصحّح" سنّة، التاريخ يضيع ويبقى مفيش دليل قانوني. المتوقع: التصحيح بيضيف حدث عكسي بسبب إجباري، والقديم يفضل ظاهر. *(Task 5)*
2. **حجز مزدوج من جهازين على الشبكة:** الاستقبال والدكتور بيحجزوا نفس الكرسي في نفس اللحظة عبر `invokeShared`. المتوقع: واحد ينجح والتاني يتلقى "الكرسي محجوز"، بدون موعدين. *(Task 9)*
3. **أسنان وأسطح غلط:** سن 19 أو 55 لمريض كبير، سطح `I` على ضرس، إجراء "لكل سن" من غير رقم سن. المتوقع: رفض بسبب واضح. *(Tasks 5–7)*
4. **تليفون مشترك وقاصرين:** أخوات بنفس رقم الأم، مريض عمره 9 سنين. المتوقع: التليفون مش unique (تحذير بس)، والقاصر لازم ولي أمر للموافقة والتوقيع والواتساب. *(Tasks 4, 15)*
5. **فلوس عند الاسترجاع والتقسيط:** 1000 ÷ 3 أقساط، مريض ادفع مقدم وبعدين اتلغى بند اتنفّذ. المتوقع: القسط الأخير بياخد الباقي، والاسترجاع بيتم لبند واحد بسبب وصلاحية `dental.refund`، والرصيد يفضل مضبوط. *(Task 10)*

---

## هيكل الملفات

**إنشاء (Backend):**
- `electron/database/migrations/dental.js` — `ensureDental(dbInstance)` كل الجداول والـ triggers.
- `electron/services/dental/crypto.js` — تشفير الحقول والملفات.
- `electron/services/dental/patients.js` — مريض، تاريخ مرضي، موافقات، بحث.
- `electron/services/dental/chart.js` — ترقيم الأسنان، أحداث الأسنان، الحالة الحالية.
- `electron/services/dental/catalog.js` — قائمة الإجراءات.
- `electron/services/dental/plans.js` — خطط العلاج وبنودها والاعتماد.
- `electron/services/dental/visits.js` — حجز، تنفيذ، ملاحظات، روشتات.
- `electron/services/dental/billing.js` — رصيد المريض، تحصيل، تقسيط، استرجاع.
- `electron/services/dental/lab.js` — طلبات المعمل.
- `electron/services/dental/recall.js` — الاستدعاء والواتساب.
- `electron/services/dental/leakReport.js` — لوحة "فلوس بتضيع".
- `electron/services/dental/attachments.js` — أشعة وصور.
- `electron/services/dental/documents.js` — HTML للطباعة.
- `electron/services/dental/access.js` — سجل الاطلاع.
- `electron/services/dental/demoData.js` — بيانات تجريبية.
- `electron/handlers/dental.handler.js` — IPC.
- اختبارات: `tests/services/dental/*.test.js` + `tests/security/dental-privacy.test.js`.

**تعديل:** `defaults.js`، `businessProfilePages.cjs`، `sectorConfig.js`، `sectorIdentity.js`، `SectorIcons.jsx`، `SectorCardsStep.jsx`، `onboardingPresets.data.js`، `central-server.js:128`، `TodayPage.jsx` (تحويل "اليوم")، `Sidebar.jsx`، `App.jsx`، `main.js`، `preload.js`، `permissions.js`، `shared/permissions.json`، `shared/defaultRolePermissions.json`، `connection.js`، `migrations/index.js`، `backup.service.js`، `generate-renderer-api.js`، `tests/security/sector-isolation.test.js`، `tests/frontend/sectorIdentity.test.js`.

**إنشاء (Frontend):** `src/styles/dental/` (توكنز وزجاج)، `src/components/dental/ui/` (`GlassPanel` و`MacPopover` و`MacSheet`)، `src/components/dental/odontogram/` (المجسم ثلاثي الأبعاد)، و`src/components/dental/`: `Odontogram.jsx` (الغلاف) و`Odontogram2D.jsx` (البديل)، `DentalTodayPage.jsx`، `DentalPatientsPage.jsx`، `PatientFile.jsx` (تبويبات: رسم الأسنان، الخطة، الزيارات، الملفات، الحساب)، `PlanBuilder.jsx`، `DentalSchedulePage.jsx`، `LabBoard.jsx`، `RecallPage.jsx`، `DentalReportsPage.jsx`، `src/api/dental.js` (مولّد).

---

## جدول الاعتماديات

```
Task 0 (spikes) ──► Task 1 (تسجيل) ──► Task 2 (schema) ──► Task 3 (صلاحيات + IPC)
                                           │
                    ┌──────────────────────┼───────────────────────┐
                    ▼                      ▼                       ▼
               Task 4 مريض           Task 6 كتالوج           Task 18 تشفير ◄── (قبل أي نص طبي يتخزّن: Task 4/5/8)
                    ▼                      ▼
               Task 5 رسم             Task 7 خطط ──► Task 8 زيارات ──► Task 9 مواعيد
                                                         ▼
                                       Task 10 فلوس ► 11 عمولة ► 12 معمل
                                                         ▼
                           Task 14 لوحة التسريب ► 15 استدعاء ► 16 طباعة ► 17 ملفات
                                                         ▼
                              Task 19–21 أمان/نسخ/اختبار ► 22 ديمو ► 23 توثيق ► 24 حذف الصيانة
```

**ترتيب فعلي:** 0 → 1 → 2 → 3 → **3b** → **18** → 4 → 5 → **5b** → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16 → 17 → **25** → 19 → 20 → 21 → 22 → 23 → 24. (التشفير Task 18 بيتقدّم لأن أي نص طبي مخزّن قبله هيبقى مكشوف.)

## قواعد كل مهمة (بروتوكول مشترك)

كل مهمة تمشي كده، وماتتكررش جوه المهام:
1. اكتب الاختبار الفاشل (أسماء الاختبارات وتأكيداتها مكتوبة في المهمة).
2. شغّله وتأكد إنه بيفشل للسبب الصح: `npx jest tests/services/dental/<file>.test.js --runInBand --forceExit` (frontend: `npx vitest run <file>`).
3. نفّذ بالحد الأدنى بالتوقيعات المكتوبة.
4. شغّله لحد ما ينجح، ثم `npm run lint` على الملفات المتأثرة.
5. `graphify update .` (حسب `CLAUDE.md`).
6. commit صغير برسالة بالإنجليزي، بدون سطر Co-Authored-By مضاف يدويًا لو الـ hook بيضيفه.

---

## Phase 0 — حسم المجهول (قبل أي كود)

### Task 0: اكتب نتيجة 9 فحوصات في قسم "نتائج الفحوصات" آخر الملف

ما فيش كود. كل فحص ناتجه سطر في الجدول آخر الملف. **ممنوع تبدأ Task 1 قبل ما S1–S8 يتعبّوا.**

- [ ] **S1 صلاحيات القنوات:** اقرأ `electron/security/permissions.js` (`getPermissionForChannel`). سجّل: إزاي بيتحوّل `prefix:action` لصلاحية، وهل البادئة `dental:` محتاجة تسجيل؟
- [ ] **S2 مصدر مفتاح التشفير:** اقرأ `electron/security/vault.js` و`electron/services/backupKey.service.js`. القرار: نستخدم أيهما أو Electron `safeStorage`، ومين بيحمل المفتاح لو الجهاز اتغيّر (استرجاع النسخة الاحتياطية على جهاز تاني لازم يفتح البيانات).
- [ ] **S3 دفتر العميل:** اقرأ `customers.service.js` و`customer_payments`. سجّل: دالة تسجيل دفعة على الحساب، دالة الرصيد، وهل بتدعم مقدم/سلفة.
- [ ] **S4 فرع الفاتورة:** اقرأ `sales.service.js:79` (`getBilling`) و`:359` (`settleOrder`) و`autoWorkshop.handler.js` (`collectWorkOrder`). سجّل التوقيع بالظبط اللي هنقلّده لـ `collectVisit`.
- [ ] **S5 عزل قاعدة الاختبار:** اقرأ `connection.js` وشوف هل في env var لمسار القاعدة. لو آه، ثبّته في إعداد jest لملفات `dental`.
- [ ] **S6 المساعد الذكي:** اقرأ `shared/agentContract.json` و`electron/services/ai.service.js` و`agent-service/`. سجّل الجداول/الأدوات اللي بيقرأ منها، وإزاي نمنع `dental_*` و`customers` المرتبطين بمريض.
- [ ] **S7 العمولات:** اقرأ `commissions.service.js`. سجّل: هل بتدعم نسبة من المحصّل، ومن غير تكلفة المعمل، ولمين (الطبيب = user؟).
- [ ] **S8 عملاء الصيانة:** اسأل صاحب المنتج أو افحص سيرفر التراخيص/`central-server`: هل أي عميل مفعّل بـ `maintenance`؟ (يحدد Task 24.)
- [ ] **S9 قانوني:** اكتب ورقة للمحامي (مش قرار تقني): قانون حماية البيانات الشخصية 151/2020 للبيانات الصحية، مدة الاحتفاظ بالملف الطبي، شروط نقابة الأسنان، وإلزامية الفاتورة الإلكترونية للخدمات الطبية. **ما نفترضش إجابة.** الإطلاق مشروط برد المحامي.
- [ ] **اكتب الناتج** في الجدول آخر الملف، وعدّل أي قرار في "قرارات التصميم" اتغيّر بسببه.

---

## Phase A — الأساس والعزل

### Task 1: تسجيل القطاع + إخفاء الصيانة من التركيبات الجديدة

**Files:**
- Modify: `electron/services/enterprise/defaults.js` — موديول `dental` (`is_enabled: 0` زي `cases`)، وبروفايل `dental_clinic`: `term_order: 'زيارة / جلسة'`، `term_customer: 'مريض'`، `enabled_modules: ['dental','appointments','pos','commissions','inventory','purchases','reports','settings','users','shifts','enterprise']`.
- Modify: `src/utils/businessProfilePages.cjs` — `PAGE_MODULES` للصفحات `dental-patients`، `dental-schedule`، `dental-lab`، `dental-recall`، `dental-reports` و`dental-prices` و`dental-earnings` و`dental-settings` → `'dental'`. سياسة `dental_clinic`: `allowedPages: ['today','dental-patients','dental-schedule','dental-lab','dental-recall','dental-reports','dental-prices','dental-earnings','dental-settings','products','suppliers','commissions','shifts','pos','users','attendance','leaves','roles','salaries','settings','profile','enterprise']`، `deniedPages: ['cases','salon','subscriptions','returns','crm','customers','appointments','reservations','kitchen','batches','branches','webhooks','workflows','screen-designer','recommendations']`.
- Modify: `src/utils/sectorConfig.js`، `src/utils/sectorIdentity.js` (case `dental_clinic`: ألفاظ الإعداد الأول)، `src/components/icons/SectorIcons.jsx` (`DentalIcon`)، `electron/database/onboardingPresets.data.js` (preset `dental_clinic`)، `central-server.js:128` (سطر في قائمة القطاعات — **وسط تعديلات غير محفوظة، عدّل السطر بس**).
- Modify: `src/components/onboarding/SectorCardsStep.jsx` — **شيل كارت `maintenance`** وأضف كارت `dental_clinic` (العنوان: "عيادات الأسنان"، badge: "رسم أسنان + خطط علاج + استدعاء").
- Modify: `tests/security/sector-isolation.test.js` (القوائم في الأسطر 13 و208 و225 + حالات `dental_clinic`)، `tests/frontend/sectorIdentity.test.js`، `tests/frontend/GymMembersPage.test.jsx:301`.
- Test: `tests/security/sector-isolation.test.js`

**Interfaces:**
- Produces: مفتاح القطاع `'dental_clinic'`، مفتاح الموديول `'dental'`، مفاتيح الصفحات الثمانية أعلاه (`dental-patients`، `dental-schedule`، `dental-lab`، `dental-recall`، `dental-reports`، `dental-prices`، `dental-earnings`، `dental-settings`).

- [ ] **Step 1: اختبارات فاشلة** (في `sector-isolation.test.js`): `dental_clinic` ما تفتحش `cases`/`salon`/`subscriptions`/`appointments`/`customers`؛ بتفتح الصفحات الثمانية `dental-*`؛ كل قطاع تاني (`retail` … `custom`) بيرفض الثمانية؛ `maintenance` لسه بيفتح `maintenance-workshop` (ما اتكسرش).
- [ ] **Step 2: شغّل وتأكد إنه بيفشل.**
- [ ] **Step 3: نفّذ كل التعديلات أعلاه.** ملحوظة: `SectorIcons.jsx` فيها `case 'auto_workshop'` ساقط على `GymIcon` (موجود من قبل، متلمسوش).
- [ ] **Step 4: شغّل `tests/security/sector-isolation.test.js` و`tests/services/enterprise.service.test.js` و`vitest run tests/frontend/sectorIdentity.test.js`** — الكل ينجح.
- [ ] **Step 5: commit** `Register the dental clinic sector and retire the maintenance card from onboarding`.

### Task 2: جداول قطاع الأسنان (ترحيل v44)

**Files:**
- Create: `electron/database/migrations/dental.js`
- Modify: `electron/database/migrations/index.js` (خطوة `< 44` + القائمة الأخيرة)، `electron/database/connection.js:29` (→ 44)
- Test: `tests/services/dental/schema.test.js`

**الجداول (كلها `IF NOT EXISTS`):**

| الجدول | أعمدة وقيود مهمة |
|---|---|
| `dental_patients` | `customer_id` PK/FK، `file_no` UNIQUE (`D-000001`)، `birth_date`، `sex` (`male/female`)، `guardian_name`، `guardian_phone`، `medical_history_enc` (نص مشفّر)، `alerts` (نص قصير بدون تشفير: أسماء التنبيهات فقط مثل "حساسية بنسلين")، `is_demo` (افتراضي 0، لـ Task 22)، `archived_at` |
| `dental_consents` | `patient_id`، `kind` (`treatment/whatsapp/photos`)، `policy_version`، `signed_by` (`patient/guardian`)، `signature_file`، `created_at` |
| `dental_procedures` | `code` UNIQUE، `name`، `category`، `scope` (`tooth/surface/arch/visit`)، `default_price_pt` (قرش)، `duration_minutes`، `recall_months`، `chart_effect` (condition أو NULL)، `eta_item_code`، `is_starter` (سعر استرشادي لسه ما اتراجعش)، `is_active` |
| `dental_tooth_events` | `patient_id`، `tooth` (CHECK من قائمة FDI)، `surface` (`M/D/O/I/B/F/L/P` أو NULL)، `condition`، `visit_id`، `note_enc`، `doctor_id`، `reverses_event_id`، `reason`، `created_at` + **trigger يمنع UPDATE/DELETE** |
| `dental_plans` | `patient_id`، `doctor_id`، `title`، `option_label`، `status` (`draft/approved/closed`)، `approved_at`، `approved_by` (`patient/guardian`)، `signature_file` |
| `dental_plan_items` | `plan_id`، `procedure_id`، `tooth`، `surfaces` (نص مرتب `MOD`)، `phase` (رقم)، `price_pt`، `discount_pt`، `status` (`planned/approved/scheduled/done/cancelled`)، `visit_id`، `done_at` |
| `dental_visits` | `patient_id`، `doctor_id`، `appointment_id` UNIQUE، `status` (`booked/in_chair/done/cancelled/no_show`)، `note_enc` (SOAP)، `sale_id`، `completed_at` |
| `dental_visit_chairs` | `visit_id`، `chair_resource_id`، `start_at`، `end_at` + فهرس `(chair_resource_id,start_at,end_at)` |
| `dental_prescriptions` | `visit_id`، `items_enc` |
| `dental_installments` | `plan_id`، `seq`، `due_date`، `amount_pt`، `paid_sale_id`، `paid_at` |
| `dental_lab_orders` | `patient_id`، `plan_item_id`، `supplier_id`، `tooth`، `work_type`، `shade`، `due_date`، `cost_pt`، `status` (`sent/received/fitted/remake`)، `purchase_id` |
| `dental_attachments` | `patient_id`، `kind` (`xray/photo/document`)، `tooth`، `phase`، `rel_path`، `sha256`، `bytes`، `mime`، `taken_at` |
| `dental_access_log` | `user_id`، `patient_id`، `kind`، `created_at` (بدون محتوى) |

- [ ] **Step 1: اختبارات فاشلة:** `ensureDental` مرتين ما يفشلش؛ كل جدول موجود؛ `UPDATE dental_tooth_events` و`DELETE` بيرموا خطأ من الـ trigger؛ سن `19` أو `0` بيترفض بـ CHECK؛ `file_no` مش بيتكرر؛ نسخة قاعدة على v43 فيها بيانات صيانة وأوامر شغل بتترقّى لـ v44 وبياناتها كما هي (عدّ الصفوف قبل/بعد).
- [ ] **Step 2: شغّل وتأكد إنه بيفشل.**
- [ ] **Step 3: نفّذ `ensureDental(dbInstance): void`** ثم سجّله في المكانين وارفع الإصدار.
- [ ] **Step 4: شغّل `tests/services/dental/schema.test.js` + `tests/database` كلها** (الترحيلات القديمة ما اتكسرتش).
- [ ] **Step 5: commit** `Add dental clinic tables (schema v44)`.

### Task 3: الصلاحيات والأدوار وقناة IPC

**Files:**
- Modify: `shared/permissions.json` (موديول `dental`)، `shared/defaultRolePermissions.json` (دورين جداد)، `electron/services/enterprise/defaults.js` (`DEFAULT_ROLES`)، `electron/security/permissions.js` (حسب S1)
- Create: `electron/handlers/dental.handler.js` (فاضي مبدئيًا: `registerDentalHandlers()`)
- Modify: `electron/main.js` (استدعاء `registerDentalHandlers()` جنب `registerAutoWorkshopHandlers`، سطر ~398)
- Test: `tests/security/dental-permissions.test.js`

**الصلاحيات:** `dental.view`، `dental.clinical.view`، `dental.clinical.edit`، `dental.plan.manage`، `dental.billing`، `dental.refund` (حساسة)، `dental.prices` (حساسة)، `dental.files`، `dental.export` (حساسة)، `dental.audit.view` (حساسة).

**الأدوار:** `dentist` = كل الطبي + `dental.view` + `dental.plan.manage` + `dental.files` (بدون `billing`/`prices`/`refund`/`export`)؛ `reception` = `dental.view` + `dental.billing` + `pos.view` + `pos.sell` (بدون أي `dental.clinical.*`)؛ `manager` = كل اللي فوق عدا `dental.audit.view`؛ `admin` = `*`.

- [ ] **Step 1: اختبارات فاشلة:** القناة `dental:getClinicalChart` بتتطلب `dental.clinical.view`؛ جلسة `reception` بتتمنع منها وبتنجح في `dental:getAppointments`؛ جلسة `dentist` بتتمنع من `dental:refundItem`؛ قناة `dental:` غير معروفة بترجع رفض (default deny).
- [ ] **Step 2: شغّل وتأكد إنه بيفشل.**
- [ ] **Step 3: نفّذ** سجل الصلاحيات والأدوار وربط القنوات بالصلاحيات (الطريقة اللي S1 سجّلتها).
- [ ] **Step 4: شغّل `tests/security` كلها** (ما فيش قناة قديمة اتكسرت).
- [ ] **Step 5: commit** `Add dental permissions, roles and the dental IPC prefix`.

### Task 3b: ثيم القطاع (توكنز + مكوّنات زجاجية بأسلوب macOS)

**Files:**
- Create: `src/styles/dental/dental-tokens.css`، `src/styles/dental/dental-glass.css`
- Create: `src/components/dental/ui/GlassPanel.jsx`، `MacPopover.jsx`، `MacSheet.jsx`
- Test: `tests/frontend/dentalUi.test.jsx`، `tests/frontend/dentalTokens.test.js`

**التوكنز (تحت `.dental-root`، بأسماء `--color-*` بتاعة `fox-design-system`، وفاتح أساسي + داكن بديل):**
- `--color-primary` برتقالي (`#EA580C` تقريبًا)، `--color-bg` متدرّج أبيض خوخي (من `#FFF8F1` لـ `#FFE9D6`)، `--color-text` بني غامق دافئ (مش أسود نقي).
- `--color-gold` ذهبي **غامق** للنص على الخلفيات الفاتحة (حوالي `#8F6500`)، و`--color-gold-bright` للأسطح الغامقة والبرتقالي فقط.
- `--glass-bg` (أبيض خوخي بشفافية 55–70%)، `--glass-border`، `--glass-blur` (20–28px)، `--glass-shadow` (ظل ناعم متعدد الطبقات).

**Interfaces — Produces:**
- `GlassPanel({ as?: string; strong?: boolean; className?: string; children })`
- `MacPopover({ open: boolean; anchor: { x: number; y: number } | HTMLElement; onClose(): void; placement?: 'auto'|'top'|'bottom'|'start'|'end'; children })` — سهم صغير ناحية المرجع، ظهور spring من نقطة المرجع (≤ 180ms)، `Esc` يقفل، focus trap، وبيقلب لو قرّب من حافة الشاشة.
- `MacSheet({ open: boolean; title: string; onClose(): void; children })` — بينزل من فوق زي sheets في macOS، للنماذج (إضافة مريض، موافقة، إلخ).

- [ ] **Step 1: اختبارات فاشلة:** (توكنز) نسبة التباين `--color-text` على `--glass-bg` الفاتح ≥ 4.5:1، و`--color-gold` على `--color-bg` ≥ 4.5:1، و`--color-gold-bright` **ممنوع** كنص على الفاتح (الاختبار يفشل لو اتحسب أقل من 3:1 واتستخدم كنص عادي)؛ (مكوّنات) `MacPopover` يقفل بـ `Esc`، والـ focus بيرجع للعنصر اللي فتحه، وبيتحرك من الحافة؛ مع `prefers-reduced-motion` ما فيش حركة؛ مع `prefers-reduced-transparency` أو إعداد "تقليل الشفافية" الخلفية بتبقى صلبة؛ كل زرار ≥ `--touch-min` (44px).
- [ ] **Step 2–4:** فشل ← تنفيذ ← نجاح. بدون ألوان أو z-index مكتوبة بإيدك (`--z-*` فقط).
- [ ] **Step 5: commit** `Add the dental glass theme and macOS-style popover kit`.

### Task 18 (يتنفّذ هنا): التشفير على مستوى الحقل — قبل أي نص طبي

**Files:**
- Create: `electron/services/dental/crypto.js`
- Test: `tests/services/dental/crypto.test.js`

**Interfaces — Produces:**
- `encryptField(plain: string): string` — صيغة `v1:<iv b64>:<tag b64>:<cipher b64>`، IV عشوائي 12 بايت لكل استدعاء.
- `decryptField(blob: string): string` — يرمي خطأ لو الـ tag غلط أو الصيغة مجهولة.
- `encryptBuffer(buf: Buffer): Buffer` / `decryptBuffer(buf: Buffer): Buffer` للملفات.
- `isEncrypted(blob: string): boolean`.

- [ ] **Step 1: اختبارات فاشلة:** `decryptField(encryptField('حساسية بنسلين')) === 'حساسية بنسلين'`؛ نفس النص مرتين بيدّي ناتجين مختلفين؛ تغيير حرف واحد في الـ cipher بيرمي؛ نص فاضي ونص 1MB بيشتغلوا؛ `encryptField` ما بيحطّش النص الأصلي في الناتج (`expect(blob).not.toContain('بنسلين')`)؛ مفتاح مختلف (محاكاة جهاز تاني) بيرمي بخطأ مفهوم مش crash.
- [ ] **Step 2: شغّل وتأكد إنه بيفشل.**
- [ ] **Step 3: نفّذ** AES-256-GCM بـ `node:crypto`، والمفتاح من المصدر اللي S2 قرّرته، بدون تخزين المفتاح في القاعدة نفسها.
- [ ] **Step 4: شغّل الاختبار.**
- [ ] **Step 5: commit** `Add field-level encryption for dental records`.

---

## Phase B — القلب الطبي

### Task 4: المريض والتاريخ المرضي والموافقات

**Files:** Create `electron/services/dental/patients.js` + Test `tests/services/dental/patients.test.js`

**Interfaces:**
- Consumes: `encryptField/decryptField` (Task 18)، جدول `customers`.
- Produces:
  - `createPatient(data: { name: string; phone?: string; birth_date?: string; sex?: 'male'|'female'; guardian_name?: string; guardian_phone?: string }): Patient` — بيعمل صف `customers` + `dental_patients` + `file_no` تسلسلي، في transaction واحدة.
  - `getPatient(id: number): Patient & { age: number|null; is_minor: boolean; alerts: string[] }`
  - `searchPatients(q: string, opts?: { limit?: number }): PatientRow[]` — يطبّع الأرقام الشرقية (٠١٢) والألف/الياء/الهمزة ويدوّر في الاسم والتليفون و`file_no`.
  - `saveMedicalHistory(patientId: number, hx: { allergies: string[]; conditions: string[]; medications: string[]; pregnant?: boolean; notes?: string }): void` — بيشفّر الـ JSON وبيحدّث عمود `alerts` بأسماء التنبيهات فقط.
  - `recordConsent(patientId: number, c: { kind: 'treatment'|'whatsapp'|'photos'; policy_version: string; signed_by: 'patient'|'guardian' }): void` — القاصر يرفض `signed_by: 'patient'`، ولو `kind:'whatsapp'` بيحدّث `customers.whatsapp_consent` و`consent_policy_version` (من `privacy.js`).

- [ ] **Step 1: اختبارات فاشلة:** `createPatient` بيرجع `file_no` `D-000001` ثم `D-000002`؛ تليفونين بنفس الرقم (أخوات) بينجحوا؛ `searchPatients('٠١٠١١١١٢٢٢٢')` و`searchPatients('احمد')` بيلاقوا `أحمد`؛ `medical_history_enc` في القاعدة مش بيحتوي النص الأصلي؛ مريض عمره 9 سنين: `is_minor === true` وبدون ولي أمر `recordConsent` بيرمي؛ `alerts` بتظهر بدون فك تشفير.
- [ ] **Step 2: شغّل وتأكد إنه بيفشل.**
- [ ] **Step 3: نفّذ التوقيعات** (الملف مسؤول عن المريض بس، مفيش منطق طبي هنا).
- [ ] **Step 4: شغّل الاختبار.**
- [ ] **Step 5: commit** `Add dental patients, medical history and consent`.

### Task 5: رسم الأسنان (append-only)

**Files:** Create `electron/services/dental/chart.js` + `src/components/dental/Odontogram2D.jsx` + Test `tests/services/dental/chart.test.js`، `tests/frontend/Odontogram2D.test.jsx`

**Interfaces — Produces (backend):**
- ثوابت: `FDI_PERMANENT` (11–18، 21–28، 31–38، 41–48)، `FDI_PRIMARY` (51–55، 61–65، 71–75، 81–85)، `SURFACES = ['M','D','O','I','B','F','L','P']`، `CONDITIONS = ['healthy','affected','caries','filling','crown','root_canal','missing','extracted','implant','bridge_pontic','fractured','impacted','veneer','sealant','watch']`.
- `validateTooth(tooth: number, surfaces?: string[]): void` — يرفض: سن خارج القائمتين؛ سطح `I` على ضرس (يسمح للأمامية فقط) وسطح `O` على أمامية.
- `setToothStatus(patientId: number, e: { tooth: number; surfaces?: string[]; condition: Condition; doctorId: number; visitId?: number; note?: string }): ToothEvent`
- `getChart(patientId: number): { teeth: Record<number, { condition: Condition; surfaces: Record<string, Condition>; updatedAt: string }> }` — الحالة = آخر حدث غير معكوس لكل سن/سطح.
- `getToothHistory(patientId: number, tooth: number): ToothEvent[]`
- `correctToothEvent(eventId: number, c: { reason: string; condition: Condition; doctorId: number }): ToothEvent` — `reason` إجباري، بيضيف حدث عكسي + حدث جديد.

`affected` = "مصاب" عام للتعليم بضغطة واحدة (بدون أسطح)، والطبيب يحدّده لاحقًا بحالة دقيقة.

**الواجهة (البديل ثنائي الأبعاد):** `Odontogram2D` props: `{ chart, numbering: 'fdi'|'universal', dentition: 'permanent'|'primary'|'mixed', onSelect(tooth, surface?) , readOnly }`. حاوية `dir="ltr"`، كل سن SVG بـ 5 أسطح قابلة للضغط، لون الحالة من التوكنز، تبديل دائم/لبني، ويدعم الكيبورد (أسهم + Enter). الغلاف اللي بيختار بينه وبين المجسم هو `Odontogram` في Task 5b.

- [ ] **Step 1: اختبارات فاشلة (backend):** سن 19 و55-لمريض-بالغ-بدون-dentition-لبني بيترفضوا (قاعدة: اللبني مسموح لمن عمره < 13 أو `dentition:'mixed'` من الدكتور)؛ `getChart` بعد حدثين على نفس السن بيرجّع الأحدث؛ `correctToothEvent` من غير `reason` بيرمي؛ بعد التصحيح `getToothHistory` بيرجّع 3 أحداث (الأصلي + العكسي + الجديد)؛ `UPDATE` مباشر على الجدول بيفشل (trigger).
- [ ] **Step 2: اختبارات فاشلة (frontend):** بيرسم 32 سن دائم؛ التبديل للبني بيرسم 20؛ ضغطة على سطح بتنادي `onSelect(16,'O')`؛ الحاوية `dir="ltr"`؛ `readOnly` ما بتنادّيش `onSelect`؛ ترقيم Universal بيعرض 1–32 لنفس الأسنان.
- [ ] **Step 3: شغّل الاتنين وتأكد إنهم بيفشلوا.**
- [ ] **Step 4: نفّذ** `chart.js` ثم `Odontogram.jsx` (SVG مباشر، بلا مكتبة).
- [ ] **Step 5: شغّل الاختبارين.**
- [ ] **Step 6: commit** `Add the dental chart with an append-only tooth history`.

### Task 5b: المجسم ثلاثي الأبعاد للأسنان الـ 32

**Files:**
- Create: `src/components/dental/odontogram/layout.js`، `toothGeometry.js`، `appearance.js`
- Create: `src/components/dental/odontogram/ToothViewer3D.jsx`، `ToothPopover.jsx`، `SurfacePicker.jsx`
- Create: `src/components/dental/Odontogram.jsx` (الغلاف: 3D أو 2D)
- Test: `tests/frontend/odontogramLayout.test.js`، `tests/frontend/ToothViewer3D.test.jsx`

**Interfaces — Produces:**
- `layout.js`: `toothClass(fdi: number): 'incisor'|'canine'|'premolar'|'molar'`؛ `archPosition(fdi: number, opts?: { open?: number }): { x: number; y: number; z: number; ry: number }` — القوس شكل حدوة حصان، و`open` (0 إلى 1) بيفتح الفكّين عن بعض.
- `toothGeometry.js`: `buildToothGeometry(cls): BufferGeometry` — تاج + جذور حسب الفئة (قواطع وأنياب جذر واحد، ضواحك جذر أو اتنين، أضراس علوية 3 وسفلية 2). مولّدة بالكود، والهندسة بتتشارك بين أسنان نفس الفئة، بأسلوب `Three3DLogo.jsx`.
- `appearance.js`: `appearanceFor(condition: Condition): { enamel: string; overlay: 'none'|'decal'|'metal'|'ghost'|'glow'; emissive: number }` — الألوان من CSS tokens وقت التشغيل. أمثلة: `crown` معدن ذهبي، `caries` بقعة بنية، `missing` شبح شفاف، `affected` توهّج برتقالي حول السن.
- `ToothViewer3D` props: `{ chart, onSelect(tooth: number): void, selected?: number, readOnly?: boolean, numbering: 'fdi'|'universal', dentition, view?: 'front'|'upper'|'lower'|'left'|'right' }`.
- `Odontogram` props: نفس الأعلى + `view: '3d'|'2d'|'auto'`.
- `ToothPopover` props: `{ tooth: number, chart, anchor: { x: number; y: number }, onApply(condition: Condition, surfaces?: string[]): void, onClose(): void }` — فوق زرار كبير "مصاب" (= `onApply('affected')`)، وتحته شبكة الحالات و`SurfacePicker` (M D O/I B/F L/P) للحالات اللي محتاجة أسطح.

**السلوك:**
- السحب = لف، العجلة = تقريب، دبل كليك = إعادة ضبط، أزرار للمناظر (أمامي، علوي، سفلي، يمين، شمال)، وسلايدر "فتح الفك".
- المرور فوق سن = حافة برتقالية ناعمة. الضغط = اختيار + `ToothPopover` عند مكان السن على الشاشة. التطبيق بيروح لـ `setToothStatus` (يعني بيضيف حدث، مفيش تعديل ولا مسح).
- الرسم عند الطلب فقط (مش حلقة مستمرة)، و`devicePixelRatio ≤ 1.5`. الاكتشاف التلقائي: لو `webgl2` مش موجود، أو زمن الفريم > 40ms لمدة ثانيتين، يتحوّل لـ `Odontogram2D` ويتحفظ الاختيار في `localStorage` بمفتاح `fox.dental.view`.
- الحاوية `dir="ltr"` (يمين المريض على شمال الشاشة). `prefers-reduced-motion`: بدون عطالة ولا دوران تلقائي. الكيبورد: Tab بترتيب الأسنان، Enter يفتح الـ popover، Esc يقفله.
- تنظيف كامل عند الإغلاق: `dispose` للهندسة والخامات والـ renderer و`forceContextLoss`.

- [ ] **Step 1: اختبارات فاشلة (بدون WebGL، `vitest`):** `archPosition` بترجّع 32 موضع مختلف، ومتماثل (`x(11) = -x(21)` و`x(18) = -x(28)`)؛ `toothClass(16)='molar'` و`(13)='canine'` و`(21)='incisor'` و`(24)='premolar'`؛ `appearanceFor('crown').overlay='metal'` و`('missing').overlay='ghost'` و`('affected').overlay='glow'`؛ لما `canvas.getContext('webgl2')` بترجّع `null` الـ `Odontogram` بـ `view='auto'` بيرسم `Odontogram2D` بـ 32 سن؛ `Enter` على السن 16 بينادي `onSelect(16)`؛ `readOnly` ما يفتحش الـ popover؛ زرار "مصاب" بينادي `onApply('affected')` بدون أسطح.
- [ ] **Step 2: شغّلهم وتأكد إنهم بيفشلوا.**
- [ ] **Step 3: نفّذ** الملفات بالترتيب: `layout` ← `toothGeometry` ← `appearance` ← `ToothViewer3D` ← `ToothPopover` ← `Odontogram`.
- [ ] **Step 4: شغّلهم.** ثم تجربة يدوية على أضعف جهاز مستهدف (4GB RAM، بدون كارت شاشة منفصل): اللف ≥ 30 فريم/ثانية، والتحويل التلقائي للـ 2D بيشتغل لما نعمل throttle للـ GPU.
- [ ] **Step 5: commit** `Add the 3D teeth viewer with one-tap affected marking`.

### Task 6: قائمة الإجراءات والأسعار

**Files:** Create `electron/services/dental/catalog.js` + Test `tests/services/dental/catalog.test.js`

**Interfaces:**
- `listProcedures(opts?: { activeOnly?: boolean }): Procedure[]`
- `saveProcedure(p: { id?: number; code: string; name: string; category: string; scope: 'tooth'|'surface'|'arch'|'visit'; default_price_pt: number; duration_minutes: number; recall_months?: number; chart_effect?: Condition; eta_item_code?: string }): Procedure` — يتطلب `dental.prices` على مستوى الـ handler.
- `seedStarterProcedures(): number` — يزرع قائمة مبدئية مرة واحدة (كشف، استشارة، تنظيف جير [recall 6]، حشو تجميلي [filling]، حشو عادي، علاج عصب قناة/متعدد [root_canal]، خلع بسيط/جراحي [extracted]، تاج زيركون/معدن [crown]، فينير [veneer]، زرعة [implant]، تقويم شهري، تبييض، أشعة بانوراما). الأسعار صفر **أو** استرشادية مُعلَّمة `is_starter=1`، والواجهة بتنبّه إنها لازم تتراجع.

- [ ] **Step 1: اختبارات فاشلة:** `scope:'tooth'` بدون سعر <0 بيترفض؛ `code` مكرر بيترفض؛ `seedStarterProcedures()` مرتين بيزرع مرة واحدة؛ إجراء `chart_effect:'extracted'` محفوظ ومرجوع؛ تعطيل إجراء ما بيمسحوش من خطة قديمة.
- [ ] **Step 2–4:** فشل ← تنفيذ ← نجاح. **Step 5: commit** `Add the dental procedure catalog`.

### Task 7: خطط العلاج والاعتماد

**Files:** Create `electron/services/dental/plans.js` + `src/components/dental/PlanBuilder.jsx` + Test `tests/services/dental/plans.test.js`

**Interfaces:**
- `createPlan(patientId: number, p: { doctorId: number; title: string; option_label?: string }): Plan`
- `addPlanItem(planId: number, i: { procedure_id: number; tooth?: number; surfaces?: string; phase?: number; price_pt?: number; discount_pt?: number }): PlanItem` — يطبّق `scope` الإجراء (`tooth` يتطلب سن، `surface` يتطلب سن وأسطح، `arch` يقبل `upper|lower`، `visit` ما يقبلش سن) ويستدعي `validateTooth`.
- `approvePlan(planId: number, a: { approved_by: 'patient'|'guardian'; itemIds?: number[]; signature?: Buffer }): Plan` — يقفل أسعار البنود المعتمدة، والتوقيع بيتخزّن ملف مشفّر (Task 17)، والقاصر لازم `guardian`.
- `cancelItem(itemId: number, reason: string): PlanItem`
- `getPlan(planId: number): Plan & { items: PlanItem[]; totals: { gross_pt: number; discount_pt: number; net_pt: number; done_pt: number; collected_pt: number; remaining_pt: number } }`

- [ ] **Step 1: اختبارات فاشلة:** إجراء `tooth` من غير سن بيرفض؛ `surface` على سن بدون أسطح بيرفض؛ السعر بيتسحب من الكتالوج لو مش مبعوت؛ بعد `approvePlan` تعديل سعر بند معتمد بيرفض؛ اعتماد جزئي (`itemIds`) بيعتمد البنود دي بس؛ قاصر بيرفض `approved_by:'patient'`؛ `totals` صح على خطة فيها خصم وبند ملغي.
- [ ] **Step 2–4:** فشل ← تنفيذ ← نجاح. (الواجهة: بناء الخطة بالضغط على السن في الرسم + خيار A/B.)
- [ ] **Step 5: commit** `Add dental treatment plans with patient approval`.

### Task 8: الزيارات وملاحظات الطبيب والروشتة

**Files:** Create `electron/services/dental/visits.js` + Test `tests/services/dental/visits.test.js`

**Interfaces:**
- `completeVisit(visitId: number, c: { doctorId: number; done: { planItemId: number; tooth?: number }[]; soap?: { s?: string; o?: string; a?: string; p?: string }; extra?: { procedure_id: number; tooth?: number; price_pt?: number }[] }): Visit` — transaction واحدة: يعلّم البنود `done`، لو إجراء له `chart_effect` يستدعي `setToothStatus` تلقائي، يشفّر الـ SOAP، ولو الإجراء له `recall_months` يحدّد تاريخ الاستدعاء. `extra` = إجراء اتعمل خارج الخطة (بيتضاف بند `done` مباشرة).
- `addPrescription(visitId: number, items: { drug: string; dose: string; days: number }[]): void` (مشفّر).
- `markNoShow(visitId: number): void` / `cancelVisit(visitId: number, reason: string): void`.

- [ ] **Step 1: اختبارات فاشلة:** إكمال بند "خلع سن 36" بيخلي `getChart` يرجّع السن `extracted`؛ إكمال زيارة مرتين بيرفض؛ بند من خطة غير معتمدة ما يتنفّذش؛ الـ SOAP مش ظاهر نصًا في القاعدة؛ transaction: لو بند التاني فشل ما يتعلّمش الأول `done`؛ `no_show` بيدخل في تقرير التسريب (Task 14).
- [ ] **Step 2–4.** **Step 5: commit** `Add dental visits, clinical notes and prescriptions`.

### Task 9: المواعيد (طبيب + كرسي)

**Files:** Modify `electron/services/dental/visits.js` (تضيف `bookVisit`) + Create `src/components/dental/DentalSchedulePage.jsx` + Test `tests/services/dental/booking.test.js`

**Interfaces:**
- Consumes: `appointments.service.createAppointment`، `getAppointments`، `rescheduleAppointment`، `checkDueReminders` (اللي مصدّرة فعلًا).
- Produces: `bookVisit(b: { patientId: number; doctorId: number; chairId: number; start_at: string; duration_minutes: number; planItemIds?: number[]; notes?: string }): Visit` — `db.transaction`: (1) يفحص تعارض الكرسي في `dental_visit_chairs`، (2) يستدعي `createAppointment` على مورد الطبيب (بيفحص تعارض الطبيب وساعات العمل والإجازات)، (3) يكتب `dental_visits` و`dental_visit_chairs`، (4) يعلّم بنود الخطة `scheduled`. `rescheduleVisit(visitId: number, start_at: string): Visit` بنفس الفحص.

- [ ] **Step 1: اختبارات فاشلة:** نفس الكرسي لموعدين متداخلين بيرفض التاني برسالة "الكرسي محجوز"؛ نفس الطبيب في كرسيين مختلفين وقت واحد بيرفض (من `appointments`)؛ **سباق:** نفّذ `bookVisit` مرتين داخل نفس الـ transaction-سياق بتبديل ترتيب (أو محاكاة مكالمتين متتاليتين على نفس الـ db) والنتيجة موعد واحد بس؛ حجز خارج ساعات الطبيب أو في إجازته بيرفض؛ إلغاء موعد بيحرّر الكرسي وبيرجّع بنود الخطة `approved`.
- [ ] **Step 2–4.** الواجهة: عمود لكل طبيب، شريط الكرسي ظاهر، سحب لتغيير الوقت **غير مطلوب** (زر "إعادة جدولة" يكفي).
- [ ] **Step 5: commit** `Add doctor and chair booking for dental visits`.

---

## Phase C — الفلوس

### Task 10: الرصيد والتحصيل والتقسيط والاسترجاع

**Files:** Create `electron/services/dental/billing.js` + Modify `electron/services/sales.service.js` (فرع صغير يقلّد الموجود في `:79` و`:359`، بحسب S4) + Test `tests/services/dental/billing.test.js`

**Interfaces:**
- Consumes: دوال S3 (دفعات/رصيد العميل)، `sales.service.createSale`.
- Produces:
  - `getPatientAccount(patientId: number): { billed_pt: number; collected_pt: number; balance_pt: number; advance_pt: number }`
  - `collectVisit(visitId: number, c: { payments: { method: 'cash'|'card'|'wallet'; amount_pt: number }[]; itemIds?: number[] }): { saleId: number }`
  - `createInstallments(planId: number, c: { count: number; first_due: string; down_payment_pt?: number }): Installment[]` — الباقي بعد المقدم ÷ count بالقرش، **القسط الأخير بياخد الفرق**.
  - `payInstallment(installmentId: number, payment: { method: string; amount_pt: number }): Installment`
  - `refundItem(itemId: number, r: { amount_pt: number; reason: string }): void` — يتطلب `dental.refund`، ما يزيدش عن المحصّل لهذا البند، ويسجّل في `audit`.

- [ ] **Step 1: اختبارات فاشلة:** 1000 جنيه على 3 أقساط = 333.33 + 333.33 + 333.34 (بالقرش 33333+33333+33334)؛ مقدم 400 على خطة 1000 = الباقي 600 يتقسّم؛ تحصيل زيارة مرتين لنفس البند بيرفض؛ دفعة زيادة عن الرصيد بتروح `advance_pt`؛ استرجاع أكتر من المحصّل بيرفض؛ استرجاع بند منفّذ بيسيب البند `done` والرصيد مضبوط (مدين بقيمة الاسترجاع)؛ البيع بيظهر في `sales` العادي وفي ردية الكاشير المفتوحة.
- [ ] **Step 2–4.** **Step 5: commit** `Add dental billing, installments and refunds`.

### Task 11: عمولة/نسبة الطبيب
**Files:** Modify `electron/services/dental/billing.js` (ربط) + Test `tests/services/dental/commission.test.js`
- [ ] اعمل الربط بالشكل اللي S7 سجّلته: نسبة % من **المحصّل** للطبيب، بخيار خصم تكلفة المعمل. **Interfaces:** `getDoctorEarnings(doctorId: number, range: { from: string; to: string }): { collected_pt: number; lab_cost_pt: number; share_pt: number }`. الاختبارات: نسبة 40% من تحصيل 1000 = 400؛ مع خصم معمل 100 = 360؛ استرجاع بينقص النسبة؛ الطبيب ما يشوفش أرباح غيره. commit `Add doctor share for dental collections`.

### Task 12: المعمل
**Files:** Create `electron/services/dental/lab.js` + `src/components/dental/LabBoard.jsx` + Test `tests/services/dental/lab.test.js`
- **Interfaces:** `createLabOrder(o: { patientId: number; planItemId?: number; supplierId: number; tooth: number; work_type: string; shade?: string; due_date: string; cost_pt?: number }): LabOrder`، `setLabStatus(id: number, status: 'sent'|'received'|'fitted'|'remake'): LabOrder`، `receiveLabOrder(id: number): LabOrder` (بيسجّل فاتورة مورد عادية، قلّد `receivePartsOrder` في `autoWorkshop.service.js`)، `getLabBoard(): { overdue: LabOrder[]; dueSoon: LabOrder[]; byStatus: Record<string, LabOrder[]> }`.
- [ ] اختبارات: تسجيل الاستلام بيعمل `purchases` وبيزوّد دين المورد مرة واحدة؛ طلب متأخر بيظهر `overdue`؛ `remake` بيفتح طلب جديد مرتبط بدون تكلفة تانية؛ الطبيب ما يشوفش `cost_pt`. commit `Add dental lab orders`.

### Task 13: المستهلكات (اختياري — يتأجّل لو الوقت مش مناسب)
**قرار:** مؤجّل لما بعد الإطلاق (Phase H). السبب: خصم المخزون من إجراءات مش مبيوعة بيحتاج ربط بالمخزون ما اتفحصش (`recipes.service.js` نمط المطاعم). **ما يتعملش جدول مستهلكات دلوقتي.** المنتجات (فرش، معجون) بتتباع من الكاشير العادي.

---

## Phase D — الفكرة والاحتفاظ بالمرضى

### Task 14: لوحة "فلوس بتضيع"

**Files:** Create `electron/services/dental/leakReport.js` + `src/components/dental/DentalTodayPage.jsx` + Modify `src/pages/TodayPage.jsx` (حوّل `today` لـ `DentalTodayPage` لـ `dental_clinic` زي ما `LawFirmTodayPage` متركّبة) + Test `tests/services/dental/leakReport.test.js`، `tests/frontend/DentalTodayPage.test.jsx`

**Interfaces:**
`getLeakReport(opts?: { asOf?: string }): { unscheduledApproved: Leak; overdueRecall: Leak; noShows: Leak; unpaid: Leak; total_pt: number }` حيث `Leak = { count: number; amount_pt: number; estimated: boolean; rows: LeakRow[] }` (التعريفات الأربعة بالظبط في "الفكرة" أعلاه).

- [ ] **Step 1: اختبارات فاشلة (بـ fixtures بتواريخ ثابتة عبر `asOf`):** بند معتمد من 15 يوم بدون موعد = يظهر، ومن 13 يوم = لا؛ مريض آخر زيارته منذ 7 شهور وله موعد قادم = لا يظهر في الاستدعاء؛ غياب من 31 يوم = لا يُحسب؛ رصيد صفر = لا يظهر؛ `estimated:true` في الاستدعاء فقط؛ `total_pt` = مجموع الأربعة؛ لا يوجد أي حقل طبي (تشخيص/ملاحظة) في `rows` (`expect(JSON.stringify(report)).not.toMatch(/note|soap|diagnos/)`)؛ يحتاج `dental.billing` لأنها أرقام مالية (الطبيب بدونها يشوف أول اتنين بدون مبالغ).
- [ ] **Step 2–4.** **Frontend:** 4 بطاقات بالأرقام، كل بطاقة تفتح قائمة، زر واتساب لكل صف (يستدعي Task 15)، حالة "مفيش تسريب 🎉" لو الكل صفر.
- [ ] **Step 5: commit** `Add the dental revenue leak dashboard`.

### Task 15: الاستدعاء والواتساب

**Files:** Create `electron/services/dental/recall.js` + `src/components/dental/RecallPage.jsx` + Test `tests/services/dental/recall.test.js`

**Interfaces:**
`getRecallDue(asOf?: string): RecallRow[]`، `previewMessage(key: string): { to: string; text: string }`، `sendRecall(key: string): { sent: boolean; skipped?: 'no_consent'|'no_phone'|'recent' }`، `sendBulk(keys: string[]): { sent: number; skipped: Record<string, number> }`.
قلّد نمط `maintenanceReminders.service.js` (قوالب + `waPhone`) **بدون استيراده** (مربوط بالسيارات).

- [ ] **اختبارات:** بدون `whatsapp_consent` → `skipped:'no_consent'`؛ قاصر → الرسالة على `guardian_phone` وبموافقة الولي؛ النص ما يحتويش أي كلمة من (تشخيص، علاج عصب، خلع…) — اختبار بقائمة كلمات ممنوعة على كل القوالب؛ نفس المريض ما يتبعتلوش مرتين في 7 أيام؛ لا إرسال بعد 9 مساءً (إعداد الساعات الهادئة)؛ `sendBulk` بيرجّع إحصاء التخطي. commit `Add dental recall and WhatsApp reminders`.

### Task 16: الطباعة والمستندات
**Files:** Create `electron/services/dental/documents.js` + Test `tests/services/dental/documents.test.js`
- **Interfaces:** `getQuoteHtml(planId: number): string`، `getReceiptHtml(saleId: number): string`، `getPrescriptionHtml(visitId: number): string`، `getMedicalCertificateHtml(visitId: number, c: { days: number; note?: string }): string`، `getPatientFileHtml(patientId: number): string` (يتطلب `dental.export` ويسجّل في السجل). الطباعة عبر `print.service.printHtml` (إيصال الرول على نمط `workshopReceipt.service.js`).
- [ ] اختبارات: كل HTML بيحتوي اسم العيادة وتاريخ؛ الإيصال على الرول بعرض 80mm؛ الروشتة مفيهاش أسعار؛ عرض السعر مفيهوش ملاحظات طبية؛ `getPatientFileHtml` من غير `dental.export` بيرفض. commit `Add dental print documents`.

### Task 17: الأشعة والصور
**Files:** Create `electron/services/dental/attachments.js` + Test `tests/services/dental/attachments.test.js`
- **Interfaces:** `addAttachment(patientId: number, a: { kind: 'xray'|'photo'|'document'; data: Buffer; mime: string; tooth?: number; phase?: 'before'|'after'; taken_at?: string }): Attachment`، `readAttachment(id: number): { buffer: Buffer; mime: string }` (يسجّل في `access.js`)، `listAttachments(patientId: number, f?: { tooth?: number; kind?: string }): Attachment[]`، `removeAttachment(id: number, reason: string): void` (soft).
- قلّد نمط `crmAttachments.service.js` / `caseDocuments.service.js` في التعامل مع الملفات، والتخزين: `userData/dental-files/<patient_uuid>/<uuid>.bin` مشفّر (`encryptBuffer`).
- [ ] اختبارات: الملف على القرص لا يحتوي بايتات PNG header الأصلية؛ حد 25MB؛ أنواع مسموحة jpeg/png/webp/pdf فقط؛ `sha256` بيتحقق عند القراءة وبيفشل لو الملف اتعدّل؛ مسار فيه `..` بيترفض (path traversal)؛ قراءة بدون `dental.files` بترفض. commit `Add encrypted dental attachments`.

---

### Task 25: الشاشات المكمّلة (إعدادات، إعداد أول مرة، وضع الكرسي…)

الشاشات دي كانت ناقصة من الخريطة الأولى، وبدونها العيادة ما تقدرش تشتغل فعلًا (مين الدكاترة؟ كام كرسي؟ إيه ساعات العمل؟). بتتنفّذ بعد Task 17 لأنها بتعتمد على خدماتهم.

**Files:** Create في `src/components/dental/`:
- `DentalSettingsPage.jsx` (`dental-settings`): تبويبات "الفريق والكراسي" (دكاترة = موارد `employee`، كراسي = `chair`)، "ساعات العمل والإجازات"، "الترقيم والمظهر" (FDI/Universal، تقليل الشفافية والحركة، عرض 3D/2D)، "قوالب الواتساب والساعات الهادئة"، "سجل الاطلاع" (`dental.audit.view` فقط، Task 19).
- `DentalPricesPage.jsx` (`dental-prices`، `dental.prices`) على خدمات Task 6.
- `DentalEarningsPage.jsx` (`dental-earnings`) على Task 11.
- `DentalOnboardingStep.jsx`: خطوة "تجهيز العيادة" في معالج الإعداد الأول (اسم العيادة، الدكاترة، الكراسي، مراجعة أسعار الإجراءات الاسترشادية `is_starter`).
- `ChairsideMode.jsx`: وضع الكرسي للدكتور (واجهة مبسّطة بعرض المريض الحالي والمجسم والإجراءات المعتمدة وتايمر، وزرار "إنهاء الزيارة").
- `ConsentTabletScreen.jsx`: شاشة التوقيع للمريض على التابلت (خط كبير، لوحة توقيع، لغة بسيطة).
- `SpotlightSearch.jsx`: بحث سريع بـ `Ctrl+K` بأسلوب macOS (مريض، موعد جديد، صفحة).
- `NotificationsPopover.jsx`: تنبيهات (معمل متأخر، قسط مستحق، موعد خلال ساعة) على `notifications.service` الموجود.
- Modify: `src/components/Sidebar.jsx` و`src/App.jsx` للمفاتيح الجديدة، و`SectorCardsStep`/معالج الإعداد لإضافة الخطوة.
- Test: `tests/frontend/dentalSettings.test.jsx`، `tests/frontend/ChairsideMode.test.jsx`

**قواعد:**
- `ChairsideMode` و`ConsentTabletScreen` ما بيعرضوش أي رقم مالي (أمان الشاشة المفتوحة قدام المريض).
- `DentalSettingsPage` تبويب "سجل الاطلاع" مخفي بدون `dental.audit.view`.
- ما فيش إعداد بيتخزّن في `localStorage` غير تفضيلات العرض (3D/2D، تقليل الشفافية). الباقي في `settings.service`.

- [ ] **Step 1: اختبارات فاشلة:** تبويب "سجل الاطلاع" ما بيظهرش لـ `reception`؛ `ChairsideMode` ما فيهوش أي عنصر بيحتوي "ج.م"؛ `ConsentTabletScreen` مع قاصر بيطلب "توقيع ولي الأمر"؛ `Ctrl+K` بيفتح `SpotlightSearch` ويرجّع نتايج من `searchPatients`؛ تغيير الترقيم لـ Universal بيتحفظ ويتطبّق على الرسم.
- [ ] **Step 2–4:** فشل ← تنفيذ ← نجاح.
- [ ] **Step 5: commit** `Add the dental settings, onboarding, chairside and quick-search screens`.

## Phase E — الأمان والجودة (بوابة الإطلاق)

### Task 19: سجل الاطلاع وحقوق المريض
**Files:** Create `electron/services/dental/access.js` + Test `tests/services/dental/access.test.js`
- **Interfaces:** `logAccess(patientId: number, kind: 'chart'|'notes'|'files'|'export'|'print'): void`، `getAccessLog(f?: { patientId?: number; userId?: number; from?: string; to?: string }): AccessRow[]` (`dental.audit.view` فقط)، `anonymizePatient(patientId: number): void` (يمسح الاسم/التليفون/المشفّر ويحتفظ بالأرقام المالية — يستخدم نفس فعل `anonymize` المسموح في `safeHandle`).
- [ ] اختبارات: فتح الرسم والملاحظات والملفات والتصدير كل واحد بيكتب صف؛ السجل بدون أي محتوى طبي؛ `anonymizePatient` بيفضّي `medical_history_enc` وكل `note_enc` وبيمسح الملفات من القرص ويسيب `sales` سليمة؛ مريض عنده رصيد غير مسدد بيرفض الـ anonymize. commit.

### Task 20: العزل عن السحابة والمساعد الذكي والـ LAN
**Files:** Test `tests/security/dental-privacy.test.js` + تعديلات حسب S6
- [ ] اختبارات (أهداف مضادة): لا جدول `dental_*` في `SYNC_TABLES`؛ مزامنة `central-server` وحمولة الويب هوكس ما بتحتويش حقل طبي (فحص بـ fixture مريض فيه كلمة مميزة `ZZ-MARKER` في التاريخ المرضي والملاحظة، وبعد تشغيل كل مسارات الإرسال/الـ export/الـ agent ما تظهرش في أي مخرج)؛ أدوات المساعد الذكي (حسب `agentContract.json`) ترفض أي استعلام على `dental_*`؛ جلسة `reception` عبر `invokeShared` من محطة LAN ما تقدرش تنادي أي `dental:*Clinical*`؛ ملفات اللوج بعد سيناريو كامل ما فيهاش `ZZ-MARKER`.
- [ ] تحقق يدوي: اتصال LAN بين محطتين مشفّر (`tlsPin.js`/`sslCert.js`) قبل ما نقول إن اللاسلكي آمن. commit.

### Task 21 (النسخ الاحتياطي والاسترجاع)
**Files:** Modify `electron/services/backup.service.js` (يضم `dental-files/`) + `externalBackup.service.js` (حسب الحاجة) + Test `tests/services/dental/backup.test.js`
- [ ] اختبارات: نسخة احتياطية تحتوي ملفات المرفقات؛ استرجاع النسخة على قاعدة/مجلد فاضي (محاكاة جهاز جديد) بيرجّع المرفقات ويفك التشفير (يعتمد على قرار S2 للمفتاح: **لو المفتاح ما بيتنقلش مع النسخة، المهمة دي تفشل وتتعدّل S2**)؛ النسخة المشفّرة الموجودة (`backupCrypto.js`) تفضل مشفّرة. commit.

### Task 22: بيانات تجريبية للعرض
**Files:** Create `electron/services/dental/demoData.js` + Test `tests/services/dental/demoData.test.js`
- **Interfaces:** `loadDemoClinic(): { patients: number; plans: number }` / `clearDemoClinic(): void` — بيانات مصطنعة بالكامل (أسماء وهمية، تليفونات `0100000xxxx`)، مُعلَّمة `is_demo=1` (العمود موجود في Task 2)، 3 أطباء و3 كراسي و40 مريض، وفيها تسريب ظاهر في الأربع بطاقات.
- [ ] اختبارات: `loadDemoClinic()` بيخلّي `getLeakReport()` يرجّع أربع أرقام موجبة؛ `clearDemoClinic()` بيمسح الوهمي بس ويسيب أي مريض حقيقي؛ مستحيل يتحمّل في تركيب فيه أكثر من 0 مريض حقيقي بدون تأكيد صريح. commit.

### Task 23: توثيق
- [ ] حدّث `docs/sector-readiness.md` (صف `dental_clinic`، وملاحظة إن الصيانة اتشالت من الإعداد الجديد)، `.claude/skills/sector-audit/references/features.json` و`scripts/probe.js` (القطاع الجديد وميزاته)، ودليل مستخدم قصير بالعربي لـ: أول يوم، حجز، رسم، خطة، تحصيل، استدعاء. commit.

### Task 24: حذف كود الصيانة (بعد الإطلاق، مشروط بـ S8)
- [ ] **ما يتنفّذش قبل:** S8 = "لا عميل مفعّل"، وإطلاق قطاع الأسنان على الأقل أسبوعين من غير مشاكل. بعدها احذف: صفحة `MaintenanceWorkshopPage.jsx`، `maintenance-workshop` من السياسة و`PAGE_MODULES` و`Sidebar`/`App`، بروفايل `maintenance` من `defaults.js`، preset `maintenance`، `maintenance.service.js` و`warrantyClaims.service.js` **بعد التأكد** إن `warrantyClaims` مش مستخدمة في تجزئة/ورش السيارات (افحص `sales.service.js` أولًا)، وسطر `central-server.js:128`، وكل حالات `maintenance` في الاختبارات. **جداول القاعدة ما تتمسحش** (ترحيل DROP يحتاج نسخة احتياطية قبل وموافقة صريحة). `graphify update .` ثم الاختبارات كلها.

---

## بوابات الإطلاق (Definition of Done)

لا إطلاق لعميل حقيقي قبل ما **كلهم** يتحققوا (الميعاد مش معيار):
1. كل مهام 0–23 مخلصة والـ CI أخضر: `npm run test:backend` و`npm run test:frontend` و`npm run lint` و`node scripts/generate-renderer-api.js --check`.
2. **ترقية:** قاعدة على v43 فيها بيانات ورش صيانة وسيارات وصالون بتترقّى لـ v44 من غير فقد بيانات (اختبار Task 2 + تجربة يدوية على نسخة من قاعدة حقيقية).
3. **تركيب نظيف:** معالج الإعداد الأول بقطاع `dental_clinic` من الصفر لحد أول مريض وأول فاتورة (يدويًا، مرة بالكيبورد فقط).
4. **يوم عيادة كامل (اختبار تكامل):** مريض ← تاريخ ← خطة ← اعتماد ← حجز ← تنفيذ ← تحصيل بالتقسيط ← معمل ← استدعاء ← لوحة التسريب، كله في ملف اختبار واحد `tests/services/dental/day.integration.test.js`.
5. **أمان:** Task 20 أخضر، وفحص يدوي: فتح `shop.db` ببرنامج خارجي وبحث نصي عن اسم تشخيص/دواء ما بيلاقيش.
6. **نسخ/استرجاع على جهاز تاني** (Task 21) اتجرّب بالفعل.
7. **S9:** رد المحامي مكتوب، وأي تعديل طلبه اتنفّذ.
8. **تجربة بشرية:** دكتور أسنان حقيقي (أو اتنين) يجرّب يوم كامل على بيانات تجريبية وبيسجّل ملاحظاته. أي ملاحظة بتأثّر على الرسم أو الخطة أو الفلوس تتصلّح قبل الإطلاق.
9. **أداء:** 20 ألف مريض + 200 ألف حدث سن: البحث < 200ms، فتح ملف مريض < 300ms (سكربت على نمط `scripts/bench-backend.js`). **والمجسم:** لف سلس ≥ 30 فريم/ثانية على أضعف جهاز مستهدف، وبيتحوّل للـ 2D لوحده لو الجهاز مش قادر.
9b. **راحة العين والتباين:** كل نص على الزجاج ≥ 4.5:1 (اختبار `dentalTokens`)، والذهبي كنص على الفاتح بس بالدرجة الغامقة، وخيار "تقليل الشفافية والحركة" شغّال.
10. **ملاحظة صريحة للعميل:** النظام بيخزّن بيانات طبية حساسة. القاعدة العامة غير مشفّرة بالكامل (نقص رقم 1 في قسم الحماية في `sector-readiness.md`)، فالحقول الطبية مشفّرة لكن الاسم والتليفون لأ. اذكرها في دليل المستخدم.

## Phase H — بعد الإطلاق (مؤجل بقرار، كل واحدة مستقلة ولا تحتاج تغيير في الأساس)
فحص اللثة (perio chart) بجدول جديد `dental_perio_charts`؛ متابعة التقويم الشهري؛ سجل التعقيم؛ المستهلكات (Task 13)؛ تعدد الفروع؛ بوابة مريض عندما تشتغل المزامنة.

---

## نتائج الفحوصات (يملاها منفّذ Task 0)

| الفحص | الناتج | أثره على الخطة |
|---|---|---|
| S1 صلاحيات القنوات | _لسه_ | |
| S2 مصدر مفتاح التشفير | _لسه_ | |
| S3 دفتر العميل | _لسه_ | |
| S4 فرع الفاتورة | _لسه_ | |
| S5 عزل قاعدة الاختبار | _لسه_ | |
| S6 المساعد الذكي | _لسه_ | |
| S7 العمولات | _لسه_ | |
| S8 عملاء الصيانة | _لسه_ | |
| S9 رد المحامي | _لسه_ | |

## مراجعة ذاتية (تمت)

- **تغطية القرارات:** كل قرار في "قرارات التصميم" له مهمة: 1→T4، 2→T9، 3→T5، 4→T5، 5→T17، 6→T18، 7→T20، 8→T6، 9→T3.
- **اتساق الأسماء:** `*_pt` للقرش في كل الواجهات؛ `setToothStatus`/`getChart`/`validateTooth` معرّفة في T5 ومستخدمة في T7/T8 بنفس الاسم؛ `encryptField` من T18 مستخدمة في T4/T5/T8.
- **ما لم يُفحص ومعلَّم صراحة:** S1–S9. أي توقيع في T10/T11/T12/T15 معتمد على نتيجة فحص مكتوب جنبه.
- **ما لم يتحدّد:** ألوان وتفاصيل الواجهة (حسب `fox-design-system`)، ونص قوالب الواتساب (يكتبه المنفّذ بالقائمة الممنوعة في T15)، وقائمة الأسعار الاسترشادية.
