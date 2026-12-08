# مهار — گردش‌کارهای n8n (لایهٔ اتوماسیون)

14 جریان عملیاتی برای بازار تجهیزات قالب‌بندی مهار: استعلام (RFQ) و پیش‌فاکتور، خط سفارش و انبار، فاکتور و اعتبار، تیکت پشتیبانی، محتوا و خودِ سلامتِ اجراها.

## وضعیت صادقانه — همین بخش را اول بخوانید

- این فایل‌ها **تعریف صادرشده (export)** هستند، نه یک سرویس در حال اجرا. تا امروز هیچ‌کدام به نمونهٔ در حال اجرای n8n وارد نشده‌اند.
- در همهٔ فایل‌ها `"active": false` است: **هیچ زمان‌بندی‌ای نمی‌چرخد، هیچ اعلانی ارسال نشده، هیچ ردیفی در `automation_logs` نوشته نشده.**
- هیچ Credential، کلید API یا رمزی داخل JSON نیست؛ فقط نام متغیرهای محیطی به‌صورت `$env.…` ارجاع داده شده‌اند.
- صفحهٔ «اتوماسیون» پنل عملیات (`src/pages/ops/Automation.tsx`) هم همین را می‌گوید: کلید فعال/غیرفعال در آن نسخه نمایشی است و فقط «اجرای آزمایشی» واقعاً در `automationLogs` ثبت می‌شود.
- شکل پارامترهای گره‌ها بر اساس `supabase@1.1`، `set@3.4`، `if@2`، `merge@3` و `httpRequest@4.2` نوشته شده. بعد از Import ممکن است n8n بخواهد جدول یا فیلتر را یک بار از فهرست خودش دوباره انتخاب کنید.

## چیزی که `npm run gen:workflows` می‌سازد

1. برای هر جریان یک فایل `automation/n8n/WF-0NN-<slug>.json` در فرمت exports خودِ n8n.
2. `automation/n8n/registry.json` — قرارداد مشترک n8n و `server/api.mjs`: اسلاگ، شناسه، جدول منبع، قاعده، نوع اعلان، و فیلدهای اجباری `payload`.
3. همین README.

اسکریپت خودکفا است و از `src/` چیزی وارد نمی‌کند؛ به همین دلیل با جابه‌جایی فایل‌های دادهٔ اپلیکیشن نمی‌شکند.

## جریان‌ها

### جریان‌هایی که در صفحهٔ اتوماسیون کارت دارند (8 مورد)

| شناسه | اسلاگ | نام فارسی | محرک | کران/مسیر | دوره | منبع داده | نوع اعلان |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WF-001` | `rfq-triage` | پاسخ‌دهی خودکار به استعلام | رویداد | `mahar/rfq-created` | هر استعلام جدید | `rfqs` | `rfq` |
| `WF-003` | `quote-expiry` | یادآوری پیش‌فاکتور در آستانهٔ انقضا | زمان‌بندی | `0 7 * * *` | روزانه ساعت ۰۷:۰۰ | `rfqs` | `rfq` |
| `WF-005` | `stock-low-alert` | هشدار موجودی زیر حداقل | زمان‌بندی | `0 */6 * * *` | هر ۶ ساعت | `products` | `stock` |
| `WF-006` | `order-status-notify` | به‌روزرسانی وضعیت سفارش | رویداد | `mahar/order-status-changed` | با هر تغییر وضعیت | `orders` | `order` |
| `WF-007` | `invoice-issue` | صدور فاکتور پس از تحویل | رویداد | `mahar/order-delivered` | با رویداد «تحویل شد» | `orders` | `invoice` |
| `WF-009` | `credit-sync` | همگام‌سازی مصرف اعتبار | زمان‌بندی | `30 23 * * *` | روزانه ۲۳:۳۰ | `companies` | `credit` |
| `WF-012` | `guide-promotion` | ترویج راهنمای فنی | زمان‌بندی | `0 10 * * 6` | شنبه ۱۰:۰۰ | `guides` | `content` |
| `WF-013` | `daily-digest` | گزارش روزانه SLA | زمان‌بندی | `0 22 * * *` | هر شب ۲۲:۰۰ | `rfqs+tickets+orders` | `system` |


### جریان‌های تعریف‌شده که هنوز در صفحهٔ اتوماسیون کارت ندارند (6 مورد)

| شناسه | اسلاگ | نام فارسی | محرک | کران/مسیر | دوره | منبع داده | نوع اعلان |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WF-002` | `rfq-sla-breach` | هشدار عبور از زمان پاسخ استعلام | زمان‌بندی | `0 8,13,18 * * *` | سه بار در روز ۰۸:۰۰، ۱۳:۰۰، ۱۸:۰۰ | `rfqs` | `rfq` |
| `WF-004` | `rfq-pipeline-digest` | خلاصهٔ خط استعلام برای فروش | زمان‌بندی | `0 11 * * 6` | شنبه ۱۱:۰۰ | `rfqs` | `rfq` |
| `WF-008` | `invoice-overdue` | یادآوری فاکتور معوق | زمان‌بندی | `0 9 * * *` | روزانه ساعت ۰۹:۰۰ | `invoices` | `invoice` |
| `WF-010` | `credit-limit-alert` | هشدار نزدیک‌شدن به سقف اعتبار | زمان‌بندی | `0 10 * * *` | روزانه ساعت ۱۰:۰۰ | `companies` | `credit` |
| `WF-011` | `ticket-sla` | هشدار تیکت بی‌پاسخ | زمان‌بندی | `0 9,15 * * *` | دو بار در روز ۰۹:۰۰ و ۱۵:۰۰ | `tickets` | `ticket` |
| `WF-014` | `workflow-error-alert` | ثبت و اعلام خطای گردش‌کار | رویداد | `error trigger` | با شکست هر گردش‌کار | `executions` | `system` |


هر هشت اسلاگِ `WORKFLOWS` در `src/pages/ops/Automation.tsx` در `registry.json` هم هست، پس سطرهای دفتر اجرا (`automationLogs`) درست به کارت خودشان وصل می‌شوند. شش جریان دیگر هم قرارداد API دارند؛ برای کارت گرفتن فقط یک سطر `WorkflowDef` با همان اسلاگ در فایل صفحه لازم است (تولیدکننده وجودشان را در `onDesk` مشخص می‌کند).

## شکل هر گردش‌کار

```
Trigger → Read (Supabase) → Evaluate rule (Code) → IF ─true→ Act (Set) → Notify (Supabase insert)
                                        │                                        ↓
                                        └false→ Mark skipped ─────────────→ Prepare & idempotency
                                                                                  ↓
                                                            Log run (HTTP → API) → If accepted → Log success
                                                                                  ↘ (false / خطا) Raise error
```

- **Trigger**: `scheduleTrigger` با کران در منطقهٔ زمانی `Asia/Tehran`، یا `webhook` که فقط شناسهٔ موجود را می‌گیرد، یا `errorTrigger` برای جریان خطا.
- **Read**: صف را از دیتابیس می‌خواند؛ بدنهٔ وب‌هوک هرگز باور نمی‌شود.
- **Evaluate rule**: همان قاعدهٔ `src/lib/mahar.ts` — `lowStock()`، `isLateInvoice()`، `openTickets()`، `ORDER_FLOW`، `cartTotals()` و آستانه‌های `app_settings`.
- **Act**: فقط پیش‌نویس/پیشنهاد می‌سازد. نوشتن از طریق اکشن‌های خود برنامه انجام می‌شود (`assignRfq`، `advanceOrder`، `issueInvoice`، `adjustStock`، `adjustCredit`، `replyTicket`) چون هر کدام نقش، مجوز و سطر `audit_logs` می‌خواهند.
- **Notify**: یک ردیف در `notifications` با `kind` از همان `notification_kind` دیتابیس و `tone` متناسب با شدت.
- **Log run**: `POST {MAHAR_API_BASE}/automation/<slug>` — گزارشی که در دفتر اجرا ثبت می‌شود. اگر شاخهٔ false گرفته شود، نتیجه `skipped` گزارش می‌شود؛ «بررسی شد و چیزی نبود» با «هرگز اجرا نشد» فرق دارد.

## Import در n8n

1. n8n → Workflows → **Import from File** و فایل‌های `WF-001…WF-014` را وارد کنید.
2. برای هر گرهٔ Supabase یک Credential بسازید (در JSON هیچ رمزی نیست).
3. متغیرهای محیطی را در Environment یا docker-compose تنظیم کنید:

   - `MAHAR_API_BASE — آدرس server/api.mjs، بدون اسلش پایانی`
   - `MAHAR_INTERNAL_TOKEN — باید با توکن همان سرویس یکی باشد`
   - `SUPABASE_URL + کلید (به‌صورت Credential در n8n، هرگز داخل JSON)`
   - `N8N_ENCRYPTION_KEY — رمزنگاری Credentialها در n8n`
   - `MAHAR_OPS_USER_ID / MAHAR_SALES_USER_ID / MAHAR_WAREHOUSE_USER_ID / MAHAR_FINANCE_USER_ID / MAHAR_SUPPORT_USER_ID / MAHAR_CONTENT_USER_ID — شناسهٔ کاربری که اعلان داخلی به او می‌رسد`
   - `MAHAR_N8N_BASE (اختیاری) — برای ساختن لینک اجرا در جریان خطا`

4. در Settings هر جریان، **Error Workflow** را روی `WF-014 (workflow-error-alert)` بگذارید؛ این همان لایهٔ دوم مدیریت خطاست که در صفحهٔ اتوماسیون توضیح داده شده.
5. تا وقتی یک اجرای دستی نتیجه را در `automation_logs` درست ننوشته، جریان را فعال نکنید.

## قرارداد فراخوانی API

بدنهٔ هر درخواست (نمونه از `WF-005`):

```json
{
  "workflowId": "WF-005",
  "slug": "stock-low-alert",
  "trigger": "schedule",
  "entity": "products",
  "source": "n8n:WF-005",
  "runAt": "2026-12-08T06:00:00.000Z",
  "result": "success",
  "items": 2,
  "idempotencyKey": "stock-low-alert:2026-12-08:J-03",
  "payload": { "code": "J-03", "freeQty": 40, "reorderPoint": 120, "unitsShort": 80, "runAt": "2026-12-08T06:00:00.000Z" }
}
```

`server/api.mjs` این‌ها را از خودِ registry می‌خواند و می‌سنجد (هیچ اسلاگی در کد سخت‌کد نشده): اسلاگ در registry باشد، `X-Mahar-Workflow` با شناسهٔ همان اسلاگ یکی باشد، `Idempotency-Key` قالب `[A-Za-z0-9._:-]{8,160}` را داشته باشد، `body.slug` و `body.workflowId` (اگر آمده باشند) با همان جریان بخوانند، `trigger` با `trigger` اعلامی جریان یکی باشد، `result` یکی از `success|skipped|failed` باشد (همان enum `run_status`؛ مقدار `error` پذیرفته نمی‌شود)، `runAt` تاریخ معتبر باشد، `items` عددِ نامنفی باشد، و `payload` همهٔ `payloadFields` آن جریان را پر داشته باشد. `durationMs` اختیاری است؛ اگر نیاید `duration_ms = 0` نوشته می‌شود. پاسخ پذیرش `202` است با `{ "ok": true, "accepted": true, "stored": …, "status": …, "loggedAs": "al-…" }`؛ همان `idempotencyKey` دوباره با کد `200` و `"duplicate": true` پاسخ اول را برمی‌گرداند، نه یک سطر تازه.

دو نکتهٔ صادقانه دربارهٔ ذخیره: سطر در جدول `automation_logs` با ستون‌های `id, at, workflow, slug, status, duration_ms, items, detail` نوشته می‌شود (همان `0001_core_schema.sql`؛ `id` از `runAt` و شناسهٔ جریان ساخته می‌شود). هیچ جدول `idempotency_keys` در مهاجرت‌ها وجود ندارد، پس حذفِ تکرار فقط در حافظهٔ همان پروسه است و با ری‌استارت یا instance دوم از بین می‌رود. اگر `SUPABASE_URL` و `SUPABASE_SERVICE_ROLE_KEY` تنظیم نباشند، پاسخ `202` با `"stored": false` و `"storage": "memory"` می‌آید و **هیچ سطری نوشته نمی‌شود** — سرویس وانمود نمی‌کند در دیتابیتی می‌نویسد که وجود ندارد؛ در این حالت `GET /health` هم `"storage": "memory"` و `"live": false` را نشان می‌دهد.

## اعدادی که در فایل‌ها کپی شده‌اند

`responseSlaHours = 8` · `quoteValidDays = 10` (یادآوری در 3 روز آخر) · `VAT_RATE = 0.1` · `FREE_SHIPPING_FROM = 20,000,000` · `SHIPPING_FLAT = 1,850,000` · آستانهٔ هشدار اعتبار `85٪` · استعلام بلاتکلیف `5 روز` · راهنمای تازه `7 روز`.

این مقدارها از `src/lib/mahar.ts` و `src/data/mahar/seed.ts` (همان `app_settings`) کپی شده‌اند و در `registry.json` زیر `mirroredSettings` هم آمده‌اند. اگر مدیر عملیات `responseSlaHours` یا `quoteValidDays` را در صفحهٔ تنظیمات عوض کرد، همین فایل به‌روز و دوباره `npm run gen:workflows` اجرا شود — وگرنه خروجی با تنظیمات زنده نمی‌خواند.

## بازتولید و بررسی خودکار

```bash
npm run gen:workflows
```

اسکریپت در پایان، چیزی که نوشته را دوباره می‌خواند و بررسی می‌کند: هر `file` در registry روی دیسک باشد، اسلاگ‌ها یکتا و مسیر‌ایمن باشند، `trigger` فقط `schedule` یا `event` باشد، `notificationKind` در فهرست enum باشد، گره‌های هر فایل به گره‌های همان فایل وصل باشند (نه به نامی که وجود ندارد)، `result` در `run_status` باشد، و هر هشت اسلاگ صفحهٔ اتوماسیون در registry پیدا شود. اگر چیزی جور نباشد با کد خروج غیرصفر و پیام خطا می‌ایستد.

## بازنشسته‌ها

چهل و هشت گردش‌کار از نسخهٔ پیشینِ محصول (پیش از تبدیل به مهار) در `../mahar-gym-retired/automation-n8n/` نگهداری می‌شوند؛ از این پروژه حذف نشده‌اند، فقط منتقل شده‌اند. هیچ‌کدام در `registry.json` نیستند و `server/api.mjs` هر فراخوانی با اسلاگ‌های آن‌ها را با `unknown_workflow` رد می‌کند. تا وقتی این پوشه را به n8n ندهید، هیچ‌یک از آن اسلاگ‌ها جایی اجرا نمی‌شود.
