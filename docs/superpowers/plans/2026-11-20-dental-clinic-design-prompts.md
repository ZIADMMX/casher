# برومبتات تصميم قطاع عيادات الأسنان

مكتوبة بالإنجليزي لأن أدوات التصميم بتفهمها أدق، والنصوص اللي هتظهر في الشاشة عربي ومكتوبة جوّا كل برومبت بين علامات اقتباس. مبنية على خطة [القطاع](2026-11-20-dental-clinic-sector.md).

## إزاي تستخدمها
1. ابدأ كل محادثة جديدة مع أداة التصميم بـ **البرومبت العام** (القسم الأول) مرة واحدة.
2. بعدها الصق **برومبت الصفحة** اللي عايزها، صفحة في كل رسالة.
3. كل برومبت صفحة بيفترض إن البرومبت العام اتبعت قبله.
4. الأرقام والأسماء في الأمثلة **وهمية للتصميم بس**. مفيش بيانات مرضى حقيقية في أي مكان.

---

## 1) البرومبت العام (الصقه الأول)

```text
You are designing a desktop application for dental clinics: "Fox" dental sector. It is an Electron app, Arabic, right-to-left, used all day by dentists, assistants and reception staff on 1366x768 up to 1920x1080 screens (design at 1440x900, and make sure it still works at 1024x768).

VISUAL IDENTITY
- Feeling: calm, premium, clinical but warm. Frosted-glass surfaces floating over a soft peach-white gradient, like macOS Sonoma/Sequoia. Never harsh, never neon, never dark-and-flashy.
- Background: a very soft gradient from warm peach-white (about #FFF8F1) to light peach (about #FFE9D6). Never pure #FFFFFF as a large area (it is tiring on the eyes). Never pure black text: use a deep warm brown (about #3A1F0F).
- Primary color: orange (about #EA580C), used for the main action, the active item and focus, in small doses. Orange gradient only on the single primary button of a screen.
- Gold is ONLY for highlighted words: key numbers, a person's name in a heading, "important" labels, premium badges. On light surfaces use DEEP gold (about #8F6500) so it stays readable (4.5:1 contrast minimum). Bright gold (about #E8B84A) is allowed only on orange or dark surfaces, or as a decorative accent line/icon, never as small text on light backgrounds.
- Status colors stay soft and low-saturation (soft green, soft red, soft amber), always paired with an icon and a word, never color alone.

GLASS (this is the most important part)
- Every card, panel, sidebar, top bar, popover and sheet is frosted glass: translucent warm-white fill (55-70% opacity), 20-28px background blur with slight saturation boost, a 1px light inner border (white at 60%) plus a very faint warm outer border, soft layered shadows (large, low opacity, warm brown tint, never gray-black).
- Corners are generous: 16-20px for panels, 12px for controls, pill shape for chips.
- Keep text on glass always readable: if the background behind is busy, increase the fill opacity. Contrast 4.5:1 minimum for body text.
- Depth comes from blur and soft shadow, not from heavy borders.

MACOS-STYLE POPOVERS AND SHEETS
- Popovers: small glass bubble with a tiny arrow pointing at the thing that opened it, appears with a quick spring scale-in from the anchor point (under 180ms), closes with Esc or click outside. Contains a compact title, grouped controls, and a clear primary action.
- Sheets: glass panel that slides down from the top edge of the window (like a macOS sheet) for forms such as "add patient" and "consent". Dim the content behind slightly with a warm translucent overlay.
- Context menus and segmented controls look like macOS: rounded, translucent, with subtle hover highlight in soft orange.
- Toggles and sliders look like macOS (rounded track, white knob, orange when on).

EYE COMFORT AND ACCESSIBILITY
- Large calm typography, generous spacing, no more than 3 type sizes per screen. Arabic font: a clean humanist Arabic sans (Cairo or Tajawal style). Numbers use tabular figures.
- Touch targets at least 44px high. Visible focus ring (soft orange, 2px offset). Every interactive element has hover, pressed, disabled and focus states.
- No flashing, no auto-playing motion, no animated gradients. Motion is short (120-200ms), eased, and optional (provide a reduced-motion look).
- Provide an alternate "reduce transparency" look where glass becomes solid peach-white, with the same layout.

LAYOUT RULES
- Right-to-left: the main navigation sidebar is on the RIGHT, primary actions are on the right/top-right, reading flows right to left. Use logical start/end thinking.
- Exception: the tooth chart keeps anatomical orientation (the patient's right side appears on the viewer's left).
- Sidebar items (top to bottom): "اليوم", "المرضى", "المواعيد", "المعمل", "الاستدعاء", "التقارير", then a divider and the usual "الكاشير", "المنتجات", "الموردين", "العمولات", "الورديات", "الإعدادات". Clinic name and a small tooth logo at the top, user avatar and role at the bottom.
- Icons: simple SVG line icons, 1.7px stroke, rounded caps. No emoji anywhere. No text symbols used as icons.

CONTENT RULES
- All visible text is Egyptian-friendly Modern Standard Arabic, short and direct.
- Use plausible but clearly fake placeholder data (invented names, numbers like 0100-000-0000). No real people.
- Currency is Egyptian pounds written "ج.م".
- Never show medical details in places meant for reception staff (waiting list, schedule, recall): only names, times, status and balances.

Confirm you understood and wait for the page you should design.
```

---

## 2) الصفحات

### 2.1 اليوم (لوحة "فلوس بتضيع")

```text
Design the "اليوم" (Today) screen of the dental clinic app. This is the screen the dentist sees every morning and it must make the clinic owner feel "this software finds me money".

Top: greeting "صباح الخير يا دكتور" with the date, and a small row of today's quick counters in a glass strip (appointments today, patients waiting, free chairs).

Hero section: a glass card titled "فلوس بتضيع" with a one-line subtitle "الفلوس اللي واقفة في العيادة وتقدر ترجّعها". Inside, a big total amount in deep gold with the label "إجمالي المبلغ المعلّق", and underneath it four equal glass tiles, each with an icon, a count, an amount in gold, and a short label:
1. "خطط علاج معتمدة ومتجدولتش"
2. "مرضى فاتهم ميعاد المراجعة" (amount marked as "تقديري")
3. "غياب من غير إلغاء (آخر 30 يوم)"
4. "مستحقات عند مرضى"
Clicking a tile opens a macOS-style popover/side sheet listing the patients for that tile: name, last visit, amount, and a "ابعت واتساب" button with a small WhatsApp icon, plus a "افتح الملف" link. Show one tile in its opened state to demonstrate the popover. Add a friendly empty state for "مفيش تسريب النهارده" (no emoji, use a soft check-circle illustration).

Below: two columns. Right column: "جدول النهارده" timeline of appointments by chair with colored status chips (محجوز، وصل، في الكرسي، خلّص). Left column: "تنبيهات طبية" small list (allergy flags like "حساسية بنسلين") shown only as chips next to patient names.

Do not show any diagnosis text on this screen.
```

### 2.2 المرضى

```text
Design the "المرضى" (Patients) screen.

A glass page header with the title and a prominent glass search field (placeholder: "ابحث بالاسم أو التليفون أو رقم الملف"), and a primary orange button "مريض جديد". Under the search: filter chips "الكل"، "عليهم مستحقات"، "محتاجين مراجعة"، "أطفال".

Main area: a table on a large glass panel. Columns: file number (e.g. "D-000123"), patient name with a small circular initials avatar, phone, last visit date, next appointment, balance (red-soft chip if owed, otherwise a soft dash), and a small row of alert chips (e.g., "حساسية بنسلين", "ضغط", "سكر"). Rows are tall (56px), hover highlights softly in peach, the selected row has an orange start-edge indicator. Show a pagination footer.

Show the "مريض جديد" sheet sliding down from the top (macOS sheet): fields name, phone, birth date, sex (segmented control), and a conditional "ولي الأمر" section that appears for patients under 18 (guardian name and phone), plus a note line "تليفون مشترك بين أكتر من مريض مسموح". Primary button "حفظ وفتح الملف".

Show a duplicate-phone hint as a small amber popover: "فيه مريض بنفس الرقم: أحمد (أخوه؟)" with two buttons "ده شخص تاني" and "افتح الملف".
```

### 2.3 ملف المريض (الشاشة الرئيسية بتبويباتها)

```text
Design the "ملف المريض" (Patient File) screen, opened from the patients list. It is the most important screen of the app.

Header (glass, sticky): large circular avatar, patient name in deep gold, file number, age, phone, and on the left a group of actions: "حجز موعد", "طباعة", and a "..." menu. Directly under the name, a horizontal strip of medical alert chips (allergies, chronic conditions, medications, pregnancy) in soft red/amber, always visible and impossible to miss, with an info icon opening a popover with the full medical history.

Tab bar (macOS segmented-control style, glass): "رسم الأسنان" (selected by default), "الخطة", "الزيارات", "الملفات", "الحساب".

For this prompt design the whole frame with the "رسم الأسنان" tab open and a tooth popover open (see the next section 2.3b for the tooth viewer details). Right sidebar of the file (width 320px, glass): "ملخص" card with last visit, next appointment, balance in gold, and the active treatment plan progress as a soft orange progress bar ("٣ من ٨ بنود اتنفّذت").

Keep it calm: lots of breathing room, no more than one orange button visible.
```

#### 2.3b المجسم ثلاثي الأبعاد للأسنان (قلب التبويب الأول)

```text
Design the "رسم الأسنان" tab centered on a 3D tooth model.

The hero element is a realistic but stylized 3D view of the patient's 32 teeth: upper and lower jaw arches, white enamel with soft ambient light, floating over the peach-white glass panel with a very soft shadow beneath. Crisp, clean, friendly (not scary, not anatomical-gore). The dentist can rotate (drag), zoom (wheel) and switch views.

Controls, all in small glass floating pills over the model:
- View presets (segmented): "أمامي", "علوي", "سفلي", "يمين", "شمال".
- A slider "فتح الفك".
- Toggle "أسنان لبنية / دائمة".
- Numbering toggle "FDI / Universal".
- A tiny legend of tooth states using color + icon: سليم، مصاب، تسوّس، حشو، علاج عصب، تاج، مفقود، زرعة.

Tooth states are shown directly on the 3D model: a decayed tooth has a warm brown spot, a filling shows a small metallic patch, a crown is gold metal, a root canal shows a soft pink root, a missing tooth is a translucent ghost, and an "affected" (مصاب) tooth glows with a soft orange rim and a tiny orange dot badge above it.

Interaction to show in the design: hovering a tooth gives a soft orange rim; clicking a tooth selects it and opens a macOS-style popover anchored to that tooth, with a small arrow:
- Title: "سن 16" with the tooth name "ضرس أول علوي أيمن".
- A big primary orange button "مصاب" (one-tap mark).
- Below, a compact grid of condition chips for the precise diagnosis.
- Below that, a small 5-surface diagram of the tooth (M, D, O, B, L) where the dentist taps surfaces.
- A text field "ملاحظة" and a footer with "تطبيق" and "إلغاء".
- A thin line at the very bottom: "كل تعديل بيتسجّل في سجل السن ولا يتمسح".

Also design the right-side "سجل السن" panel (glass, collapsible): a vertical timeline of the selected tooth's history (date, condition, doctor name), with a gentle gold date highlight. Make the model area large (at least 60% of the screen width).

Also provide the fallback: a clean flat 2D tooth chart (two rows of 16 teeth, 5 surfaces each) in the same glass style, shown when the device is not powerful enough, with a small notice chip "عرض مبسّط".
```

#### 2.3c تبويب الخطة

```text
Design the "الخطة" tab of the patient file.

Top: the plan title and an A/B option switch ("الخطة أ: كاملة" / "الخطة ب: اقتصادية") as a segmented control. Show the items as a vertical list of glass rows grouped by phase ("المرحلة 1: علاج عاجل"، "المرحلة 2: ترميم"، "المرحلة 3: تجميل"). Each row: a tooth badge with the tooth number (e.g., "36"), the procedure name ("علاج عصب - قناة واحدة"), the surfaces when relevant, price (gold when it's the total), discount, and a status chip (مخطط، معتمد، متجدول، اتنفّذ، ملغي).

Selecting a tooth on a mini 3D tooth picker (small version of the 3D arch on the left side of the panel) adds a procedure through a macOS-style popover that lists matching procedures from the price list.

Bottom bar (glass, sticky): totals "الإجمالي"، "الخصم"، "الصافي" (net amount in gold), and buttons "طباعة عرض السعر" and the primary orange "اعتماد الخطة". Show the approval as a sheet: a signature pad (draw area), the radio "المريض / ولي الأمر", and a summary line of what is being approved.
```

#### 2.3d تبويب الزيارات

```text
Design the "الزيارات" tab. A vertical timeline (right side) of past visits as glass cards: date, doctor, procedures done as chips with tooth numbers. Opening a visit expands it to show the clinical note in four short labeled blocks (الشكوى، الفحص، التشخيص، الخطة) and a prescription block with a "طباعة روشتة" button.

Show "زيارة جديدة" as a sheet: pick procedures from the approved plan items (checkable list with tooth badges), add extra procedures outside the plan, write the four note blocks, optional prescription lines (drug, dose, days), a "موعد المراجعة القادم" date chip, and a primary "إنهاء الزيارة" button. Add a calm confirmation toast after saving: "اتسجّلت الزيارة وتحدّث رسم الأسنان".
```

#### 2.3e تبويب الملفات

```text
Design the "الملفات" tab for X-rays and photos. A grid of glass thumbnail cards (4 per row), each with the tooth number badge, date, and kind chip ("أشعة", "صورة", "مستند"). Top filters: by kind and by tooth. Add a "قبل / بعد" compare view: a full-width glass panel with two images side by side and a draggable divider. Upload is a dashed-outline glass drop zone: "اسحب الصورة هنا أو اختارها" with an allowed-types hint line. Show an image viewer sheet with zoom, brightness slider, and a closing button. Add a small lock icon with the text "الملفات مشفّرة على جهازك".
```

#### 2.3f تبويب الحساب

```text
Design the "الحساب" (Account) tab. Top: three glass stat tiles "إجمالي الفواتير"، "المدفوع"، "الباقي" (the remaining amount is large in deep gold). Below: a list of visits/bills with paid and unpaid chips. Right side card "التقسيط": a segmented stepper to choose the number of installments and first due date, then a clean list of installments with due date, amount, and status (مدفوع، مستحق، متأخر) with a primary "تسجيل دفعة" button opening a small macOS-style popover with payment method (نقدي، كارت، محفظة) and amount. A secondary, quieter "استرجاع" action opens a popover that requires a reason; show it with an amber warning line "الاسترجاع بيتسجّل في سجل المراجعة". Keep money amounts in tabular figures.
```

### 2.4 المواعيد

```text
Design the "المواعيد" (Schedule) screen. A day view: columns for each doctor (3 doctors), time rows from 09:00 to 21:00 in 30-minute steps. Appointments are glass blocks sized by duration, color-tinted softly by status (محجوز، مؤكد، وصل، في الكرسي، خلّص، غياب) with the patient name and procedure type only (no diagnosis). A thin chip on each block shows the chair ("كرسي 2"). A header bar with date navigation (previous/next day arrows, "اليوم" pill, a mini month popover), a doctor filter, and a primary "حجز موعد".

Show the booking popover anchored to a free slot: patient search field, procedure/duration, doctor, chair (segmented), reminder toggle, "تأكيد الحجز". Show a conflict state: a soft red inline message "الكرسي محجوز في الوقت ده" with the suggested nearest free time as a clickable chip. Include a non-drag "إعادة جدولة" button on a selected appointment.
```

### 2.5 المعمل

```text
Design the "المعمل" (Lab) screen as a board of columns: "اتبعت", "وصل", "اتركّب", "إعادة". Each lab order is a glass card with the patient name, tooth number badge, work type ("تاج زيركون"), shade (a small color swatch plus code like "A2"), lab name, and due date. Overdue cards get a soft red edge with the text "متأخر يومين". A top strip shows counters: "متأخر", "هيوصل خلال 3 أيام". Top-right primary button "طلب جديد" opens a sheet: patient, tooth, work type, shade selector (grid of swatches), lab (supplier), due date, cost field (visible to managers only, shown with a small lock chip). Keep drag-free: moving a card is done with a "تغيير الحالة" popover.
```

### 2.6 الاستدعاء

```text
Design the "الاستدعاء" (Recall) screen: the list of patients who are due for a check-up. Top: three segmented tabs "فاتهم الميعاد", "الأسبوع ده", "الشهر ده". Each row: patient name, last visit date, reason chip ("مراجعة 6 شهور"), phone, and whether WhatsApp consent exists (green-soft "موافق" / grey "مفيش موافقة"). Row actions: "معاينة الرسالة" opens a macOS-style popover showing the exact WhatsApp message text in a chat-bubble style, with the sentence "الرسالة مفيهاش أي معلومة طبية". A primary "ابعت للكل" button on top with a confirmation sheet showing how many will be sent and how many are skipped, with reasons ("٣ مفيش موافقة"، "٢ اتبعتلهم من أقل من أسبوع"). Quiet-hours note: "مفيش إرسال بعد 9 مساءً".
```

### 2.7 التقارير

```text
Design the "التقارير" (Reports) screen for the clinic manager. Top: period segmented control (النهارده، الأسبوع، الشهر، مخصص). Glass KPI row: "الإيراد المحصّل", "عدد الزيارات", "نسبة الغياب", "متوسط قيمة الزيارة", with soft sparklines and the main number in deep gold. Below: a large glass chart panel "الإيراد حسب الطبيب" and a second one "أكتر الإجراءات تحصيلًا", using the orange/peach/gold palette only, clean axes, no gridline clutter. A third panel "فلوس بتضيع" showing the trend of the four leak categories over time. Export button "تصدير Excel / PDF". Everything is read-only; managers see costs and profit, doctors do not (show a small lock state "للمدير فقط" on the profit tile).
```

### 2.8 أسعار الإجراءات

```text
Design the "أسعار الإجراءات" (Procedures & Prices) management screen, available only to managers. A glass table with columns: code, name, category chip, scope (سن / سطح / فك / زيارة), default price (editable inline with a tiny pencil), duration, recall months, and a "مراجعة السعر" amber chip for starter prices that were never reviewed. A search field and category filter on top, "إجراء جديد" button opens a sheet with fields name, category, scope (segmented), price, duration, recall months, and a "تأثيره على رسم الأسنان" dropdown (حشو، علاج عصب، خلع، تاج…). Add a banner at the top: "الأسعار دي استرشادية، راجعها قبل ما تبدأ".
```

### 2.9 حصة الطبيب

```text
Design the "حصة الطبيب" (Doctor's Share) screen. Period selector at top. A glass card per doctor: avatar, name, collected amount, lab cost deducted (toggle "خصم تكلفة المعمل"), and the doctor's share in large deep gold with the percentage chip ("40%"). A transparent breakdown list on click (popover with per-visit lines). A doctor logged in sees only their own card; the manager sees all cards plus a total. Add a "طباعة كشف" action.
```

---

## 2.أ) شاشات مكمّلة (اتضافت عشان العيادة تشتغل فعلًا)

### 2.10 التاريخ المرضي والموافقات (sheets جوّا ملف المريض)

```text
Design two macOS-style sheets that slide down inside the patient file.

Sheet 1: "التاريخ المرضي". Grouped glass sections with large touch-friendly controls: "الحساسية" (tag input with common suggestions as chips: بنسلين، مخدر موضعي، لاتكس), "الأمراض المزمنة" (checkable chips: سكر، ضغط، قلب، سيولة دم، كبد، كلى), "الأدوية الحالية" (tag input), a toggle "حامل / مرضعة" shown only for female patients, and a free note. A calm info line at the bottom with a lock icon: "البيانات دي مشفّرة وبتظهر للأطباء بس". Primary button "حفظ", secondary "إلغاء". Saving highlights the new alerts as chips at the top of the patient file.

Sheet 2: "الموافقات". Three rows with a toggle each and the policy version in small text: "موافقة على العلاج", "موافقة على رسائل واتساب", "موافقة على تصوير الحالة". Each has a "توقيع" button that opens a signature pad inside the sheet. For patients under 18 show a gold-outlined notice "المريض قاصر: التوقيع لولي الأمر" and require the guardian's name.
```

### 2.11 الإعدادات

```text
Design the "إعدادات العيادة" screen. A glass page with a vertical tab list on the right and the content on the left. Tabs:
1. "الفريق والكراسي": two lists. Doctors (avatar, name, specialty chip, "نسبة الطبيب" percentage, active toggle) with "إضافة طبيب"; Chairs (name, room, active toggle) with "إضافة كرسي". Adding uses a macOS-style popover.
2. "ساعات العمل والإجازات": a weekly grid per doctor (7 rows by day, start/end time pickers as compact steppers, "مغلق" toggle) and below a holidays list with date-range chips and "إضافة إجازة".
3. "الترقيم والمظهر": segmented "FDI / Universal", segmented "ثلاثي الأبعاد / مبسّط / تلقائي" for the tooth view, and toggles "تقليل الشفافية" and "تقليل الحركة" with a live mini preview card that visibly changes.
4. "قوالب الواتساب": a message template editor in a chat-bubble preview with variable chips ({اسم}, {ميعاد}, {العيادة}), a quiet-hours range (default after 9 PM), and a bold note "الرسائل مفيهاش أي معلومة طبية". The editor must reject medical words with an inline soft-red hint.
5. "سجل الاطلاع" (admin only, shown with a lock chip when not allowed): table of who opened which patient file (user, patient file number, action, time) with filters.
```

### 2.12 إعداد أول مرة (خطوة تجهيز العيادة)

```text
Design the dental clinic step in the first-run setup wizard. The wizard frame is a centered glass card over the peach-white gradient with a gentle step indicator. This step is titled "جهّز عيادتك" with a short subtitle "٣ دقايق وتبدأ تستقبل مرضى".

Three compact blocks inside: (1) clinic name and logo upload, (2) a quick "الدكاترة والكراسي" mini editor (add rows inline), (3) "قائمة الأسعار": a glass table of the starter procedures with editable prices and an amber banner "الأسعار دي استرشادية، راجعها قبل ما تبدأ" and a counter "اتراجع ٠ من ١٢". Primary button "ابدأ الشغل", secondary "هكمّل بعدين" (allowed, but the price list keeps its amber reminder on the Today screen). Finish with a soft success state: a check-circle illustration and "العيادة جاهزة", then a button "افتح شاشة اليوم".
```

### 2.13 وضع الكرسي (شاشة الدكتور أثناء الكشف)

```text
Design "وضع الكرسي", a focused full-window mode the dentist enters when a patient sits in the chair. Minimal chrome: no sidebar, only a slim glass top bar with the patient name in deep gold, age, alert chips (allergies in soft red), a visit timer in a calm pill, and an "إنهاء الزيارة" button on the end side.

Center: the 3D tooth model, large, with the same tooth popover. A glass floating dock at the bottom lists today's approved plan items for this patient as large chips with tooth numbers ("36 علاج عصب"، "26 حشو"); tapping a chip marks it "اتنفّذ" with a soft check animation and updates the tooth on the model immediately. On the side, a collapsible glass note pad with four short blocks (الشكوى، الفحص، التشخيص، الخطة) with big touch-friendly inputs and a quick-phrases popover.

Show absolutely no money amounts and no phone numbers on this screen. The patient may glance at it.
```

### 2.14 شاشة التوقيع للمريض (تابلت)

```text
Design a tablet-friendly (1024x768 landscape) screen the receptionist hands to the patient: "موافقة على العلاج". Very calm, large type (at least 20px body), peach-white gradient background and one big glass card. Content: a short plain-Arabic summary of what the patient is approving (3 bullet points with check icons), a big signature pad with a "امسح" button, a checkbox "قرأت ووافقت" and a single large primary button "أوافق". For minors, the header changes to "موافقة ولي الأمر" and asks for the guardian's name first. After signing, show a friendly thank-you state and an automatic return after a few seconds. No navigation, no other app content, no prices.
```

### 2.15 البحث السريع (Spotlight)

```text
Design a macOS Spotlight-style quick search that opens with Ctrl+K over any screen. A wide, centered glass bar with a large search field and instant results grouped below: "مرضى" (avatar, name, file number, phone), "إجراءات سريعة" ("موعد جديد"، "مريض جديد"، "تسجيل دفعة"), and "صفحات". Results highlight with a soft orange selection bar, keyboard hints on the end side (Enter, the up/down arrow keys, Esc) shown as small keycaps drawn with SVG arrow icons. The background content is dimmed with a warm translucent overlay and a light blur. Show an empty-query state with recent patients and a no-results state.
```

### 2.16 الإشعارات

```text
Design the notifications popover opened from a bell icon in the top bar, as a glass popover with an arrow. Items grouped by "النهارده" and "قبل كده", each with a soft icon in a tinted circle, a one-line title and a short time: "طلب معمل متأخر: تاج زيركون"، "قسط مستحق النهارده"، "موعد بعد ساعة". Unread items have a small orange dot. Footer actions: "علّم الكل كمقروء" and "فتح كل الإشعارات". Notifications never contain medical details, only names and the type of event.
```

### 2.17 حالات النظام (تحميل، فاضي، خطأ، أوفلاين)

```text
Design a small state kit in the same glass style: (1) loading skeletons for a table, a card grid and the 3D viewer (a soft shimmer that respects reduced motion), (2) empty states for patients, schedule, lab, and files, each with a simple line illustration, a one-line message and one primary action, (3) an error banner and an error toast (soft red, with a "حاول تاني" action and no technical jargon), (4) a connection chip in the top bar: "شغّال أوفلاين" in soft amber with a small cloud-off icon, which turns into "اتزامن" in soft green after reconnection, (5) a confirmation sheet for destructive actions with the safest option focused by default. Keep all of it quiet and friendly.
```

### 2.18 المطبوعات (قوالب الطباعة)

```text
Design the printed documents of a dental clinic. These are PRINT layouts: flat, ink-friendly, no glass, no blur, no gradients, white paper with one orange accent line and deep-gold only for key numbers. Arabic, right-to-left. Design four templates with the same header (clinic logo, name, address, phone, date):
1. "عرض سعر العلاج" on A4: patient name and file number, the plan items table (tooth, procedure, price), discount, net total in bold, validity line, and a signature box "موافقة المريض".
2. "روشتة" on A5: patient, date, drug lines (name, dose, days) with large readable spacing, doctor name and signature line. No prices.
3. "شهادة طبية" on A5: short formal paragraph with the number of rest days, doctor stamp area.
4. "إيصال" on an 80mm thermal roll: narrow single column, bold total, payment method, installment status line, thank-you line. Black and white only.
Never include diagnosis details on the quote or the receipt.
```

---

## 3) ملاحظات للتنفيذ (مش للأداة)
- أي لون في البرومبتات هو للتصميم فقط. في الكود بيتحوّل لتوكنز `--color-*` بحسب `fox-design-system` (Task 3b في الخطة)، ومفيش لون مكتوب بإيدك.
- اللون الذهبي في النص على الخلفية الفاتحة لازم يكون الدرجة الغامقة. الذهبي الفاتح للأيقونات والخطوط التزيينية بس.
- التصميم الزجاجي يعتمد على `backdrop-filter`. على الأجهزة الضعيفة بيتحوّل لخلفية صلبة (خيار "تقليل الشفافية").
- المجسم ثلاثي الأبعاد يتبني بـ `three` الموجودة أصلًا، وفيه بديل ثنائي الأبعاد تلقائي.
