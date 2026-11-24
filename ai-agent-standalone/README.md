# AI Agent Standalone Backend (البنية الخلفية لمساعد الـ AI)

تم عزل هذا المجلد بالكامل ليحتوي على كافة ملفات البنية الخلفية (Backend) الخاصة بنظام **مساعد الذكاء الاصطناعي (Conversational AI Agent)**، حتى تتمكن من الرجوع إليه وتطويره أو تعديله مستقبلاً بشكل منفصل تماماً دون التأثير على ذكاء المنظومة الخوارزمي الداخلي.

---

## 📁 هيكل المجلد (Architecture Structure)

```
ai-agent-standalone/
├── services/
│   ├── agent.service.js       # محرك المحادثة، حلقة استدعاء الأدوات (ReAct Loop)، وإدارة المقترحات
│   ├── agentClient.js         # عميل الاتصال بمزود الذكاء الاصطناعي (Claude / Anthropic API / إلخ)
│   └── tools.js               # تعريف الأدوات (Tools Definition & Execution) مثل جلب المبيعات، النواقص، الشذوذ
├── handlers/
│   └── agent.handler.snippet.js # نموذج كود ربط قنوات الـ IPC في Electron
├── tests/
│   ├── agent.service.test.js  # اختبارات الوحدة للمحرك وحلقة اتخاذ القرار
│   └── agent.adaptive.test.js # اختبارات ربط الأدوات بالخوارزميات التكيفية
└── frontend-archive/          # نسخة أرشيفية من شاشات المحادثة السابقة (في حال رغبت بإعادتها لاحقاً)
    ├── AgentChat.jsx
    ├── agentChat.css
    └── AgentChat.test.jsx
```

---

## 🧠 آلية عمل المحرك (How it Works)

1. **حلقة التفكير وتنفيذ الأدوات (ReAct Tool-Calling Loop):**
   - في [`services/agent.service.js`](file:///d:/my-electron-app/ai-agent-standalone/services/agent.service.js)، عندما يُطرح سؤال من الأدمن، يتم إرسال السؤال إلى النموذج مع قائمة الأدوات المتاحة في [`tools.js`](file:///d:/my-electron-app/ai-agent-standalone/services/tools.js).
   - إذا طلب النموذج أداة (مثل `getSalesSummary` أو `checkFinancialAnomaly`)، ينفذ الكود الأداة محلياً ويُعيد الناتج للنموذج حتى يصل للجواب النهائي (بحد أقصى 5 خطوات لمنع الحلقات اللانهائية).

2. **أمان الإجراءات الحساسة (Two-Phase Commit Proposal):**
   - العمليات الخطرة أو التعديلية (مثل إنشاء فواتير شراء أو تعديل أسعار) لا تُنفذ مباشرة؛ بل يتم توليد مقترح `proposal` بـ `id` مؤقت.
   - لا تُنفذ العملية في قاعدة البيانات إلا بعد استدعاء صريح لـ `confirmProposal(id)` أو إلغائها عبر `rejectProposal(id)`.

3. **كيف تضيف أداة جديدة (How to add a Tool):**
   في [`services/tools.js`](file:///d:/my-electron-app/ai-agent-standalone/services/tools.js):
   - أضف توصيف الأداة في مصفوفة `TOOL_DEFINITIONS` (الاسم، الوصف، والمدخلات `input_schema`).
   - أضف دالة التنفيذ المقابلة في كائن `EXECUTORS`.

4. **تبديل مزود الـ AI (Switching LLMs):**
   - الملف [`services/agentClient.js`](file:///d:/my-electron-app/ai-agent-standalone/services/agentClient.js) مهيأ حالياً للعمل عبر Anthropic Messages API.
   - يمكنك تعديل هذا الملف لدعم Google Gemini (عبر `@google/genai`) أو OpenAI أو نماذج محلية عبر Ollama.

---

## 🚀 كيفية إعادة التفعيل لاحقاً (Re-enabling in the Future)
إذا أردت مستقبلاً إعادة واجهة المحادثة التفاعلية:
1. انسخ ملفات `frontend-archive/AgentChat.jsx` و `agentChat.css` إلى مجلد `src/components/` و `src/styles/`.
2. استورد المكون في `src/App.jsx` وضعه في المكان المفضل لديك.
3. تأكد من تسجيل دوال الـ IPC من `handlers/agent.handler.snippet.js` في معالجات Electron.
