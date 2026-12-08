/**
 * MAHAR catalog — the six product families of the formwork supply range.
 * Codes, names, prices and technical figures come from the MAHAR brand kit;
 * the extra SKUs extend the same families with the same conventions.
 */
import type { Category, Product } from '@/types/mahar';

export const CATEGORIES: Category[] = [
  { id: 0, code: 'JACK', nameFa: 'جک سقفی', nameEn: 'Ceiling jacks', note: 'مدل‌های سبک، سنگین و صلیبی', order: 0, hero: 'ستون‌گذاری سقف با بار مجاز تأییدشده' },
  { id: 1, code: 'FORM', nameFa: 'قالب بتن', nameEn: 'Concrete formwork', note: 'مدولار، ستون و دیوار', order: 1, hero: 'پنل‌های مدولار با لبه تاشده و سوراخ‌کاری هم‌فاصله' },
  { id: 2, code: 'SCAF', nameFa: 'داربست و اسکافلد', nameEn: 'Scaffolding', note: 'مثلثی، چکشی و اتصالات', order: 2, hero: 'قاب‌های جوشی با مهاربند قطری و اتصال پین' },
  { id: 3, code: 'LEVL', nameFa: 'سرجک و تنظیم ارتفاع', nameEn: 'Levelers', note: 'سرجک، کفشک و پایه', order: 3, hero: 'تنظیم ریز ارتفاع پیش از بتن‌ریزی' },
  { id: 4, code: 'FITG', nameFa: 'اتصالات و متعلقات', nameEn: 'Fittings', note: 'پین، گوه، بولت و مهره', order: 4, hero: 'متعلقات ریز با اثر بزرگ روی ایمنی اتصال' },
  { id: 5, code: 'SOLJ', nameFa: 'سولجر و پشت‌بند', nameEn: 'Soldiers & braces', note: 'پروفیل و مهار جانبی', order: 5, hero: 'توزیع فشار بتن روی پنل و کنترل قائم بودن' }
];

/** price 0 ⇒ «نیازمند استعلام» — the MAHAR rule for made-to-order lines. */
export const PRODUCTS: Product[] = [
  {
    code: 'J-01', family: 'جک سقفی سبک', nameFa: 'جک سقفی سبک ۳ متری', nameEn: 'Light ceiling jack 3.0 m', catId: 0,
    status: 'ok', price: 1_850_000, unit: 'عدد', weightKg: '۸٫۴', maxHeightCm: '۳۰۰', loadTons: '۱٫۵',
    blurb: 'برای سقف‌های کوتاه و بارهای سبک؛ پیچ تنظیم با مهره خودقفل.',
    specs: [
      { label: 'بازهٔ ارتفاع', value: '۲۰۵ تا ۳۰۰ سانتی‌متر' },
      { label: 'بار مجاز', value: '۱٫۵ تن' },
      { label: 'جنس لوله', value: 'STP سه‌درزه، ضخامت ۲٫۵ میلی‌متر' },
      { label: 'صفحه زیرسری', value: '۱۵×۱۵ سانتی‌متر' }
    ],
    art: 'jack', featured: true, moq: 25, leadDays: 3, stockQty: 1840, reservedQty: 260, minStock: 400,
    warehouse: 'انبار مرکزی — پرند', unitCost: 1_290_000, tags: ['سبک', 'مهره خودقفل'], updatedAt: '2026-11-28T08:00:00.000Z', active: true
  },
  {
    code: 'J-02', family: 'جک سقفی سنگین', nameFa: 'جک سقفی سنگین ۴ متری', nameEn: 'Heavy ceiling jack 4.0 m', catId: 0,
    status: 'ok', price: 2_650_000, unit: 'عدد', weightKg: '۱۲٫۱', maxHeightCm: '۴۰۰', loadTons: '۲٫۵',
    blurb: 'لوله ضخیم و صفحه زیرسری بزرگ برای بارهای اجرایی سنگین‌تر.',
    specs: [
      { label: 'بازهٔ ارتفاع', value: '۲۴۰ تا ۴۰۰ سانتی‌متر' },
      { label: 'بار مجاز', value: '۲٫۵ تن' },
      { label: 'جنس لوله', value: 'STP سنگین، ضخامت ۳٫۲ میلی‌متر' },
      { label: 'صفحه زیرسری', value: '۲۰×۲۰ سانتی‌متر' }
    ],
    art: 'jack-heavy', featured: true, moq: 20, leadDays: 4, stockQty: 960, reservedQty: 180, minStock: 300,
    warehouse: 'انبار مرکزی — پرند', unitCost: 1_880_000, tags: ['سنگین', 'ارتفاع زیاد'], updatedAt: '2026-11-30T08:00:00.000Z', active: true
  },
  {
    code: 'J-03', family: 'جک صلیبی', nameFa: 'جک سقفی صلیبی ۳٫۵ متری', nameEn: 'Cross-braced jack 3.5 m', catId: 0,
    status: 'info', price: 0, unit: 'عدد', weightKg: '۱۰٫۲', maxHeightCm: '۳۵۰', loadTons: '۲٫۰',
    blurb: 'مهار صلیبی برای پایداری جانبی در ارتفاع میانی.',
    specs: [
      { label: 'بازهٔ ارتفاع', value: '۲۲۰ تا ۳۵۰ سانتی‌متر' },
      { label: 'بار مجاز', value: '۲٫۰ تن' },
      { label: 'مهار جانبی', value: 'دو بازوی صلیبی' }
    ],
    art: 'jack-cross', featured: false, moq: 20, leadDays: 10, stockQty: 120, reservedQty: 40, minStock: 150,
    warehouse: 'انبار مرکزی — پرند', unitCost: 0, tags: ['مهار صلیبی'], updatedAt: '2026-11-20T08:00:00.000Z', active: true
  },
  {
    code: 'J-04', family: 'جک تلسکوپی', nameFa: 'جک سقفی تلسکوپی ۲٫۵ متری', nameEn: 'Telescopic jack 2.5 m', catId: 0,
    status: 'ok', price: 2_120_000, unit: 'عدد', weightKg: '۹٫۶', maxHeightCm: '۲۵۰', loadTons: '۱٫۸',
    blurb: 'سه بخش تلسکوپی با قفل پیچی؛ مناسب سقف‌های با ارتفاع کم و تغییر سریع.',
    specs: [
      { label: 'بازهٔ ارتفاع', value: '۱۴۵ تا ۲۵۰ سانتی‌متر' },
      { label: 'بار مجاز', value: '۱٫۸ تن' },
      { label: 'تعداد بخش', value: 'سه بخش' }
    ],
    art: 'jack', featured: false, moq: 25, leadDays: 5, stockQty: 640, reservedQty: 60, minStock: 250,
    warehouse: 'انبار شمال — تهران', unitCost: 1_470_000, tags: ['تلسکوپی', 'ارتفاع کم'], updatedAt: '2026-12-01T08:00:00.000Z', active: true
  },
  {
    code: 'F-01', family: 'قالب مدولار', nameFa: 'قالب فلزی مدولار ۵۰×۱۰۰', nameEn: 'Modular steel panel 50×100', catId: 1,
    status: 'ok', price: 3_950_000, unit: 'مترمربع', weightKg: '۲۲٫۵', maxHeightCm: '۱۰۰', loadTons: '—',
    blurb: 'پنل استاندارد با لبه تاشده و سوراخ‌های اتصال هم‌فاصله.',
    specs: [
      { label: 'ابعاد پنل', value: '۵۰×۱۰۰ سانتی‌متر' },
      { label: 'ضخامت ورق', value: '۱٫۵ میلی‌متر' },
      { label: 'پوشش', value: 'گالوانیزه گرم' },
      { label: 'فاصلهٔ سوراخ', value: '۱۰ سانتی‌متر' }
    ],
    art: 'panel', featured: true, moq: 10, leadDays: 6, stockQty: 2400, reservedQty: 420, minStock: 600,
    warehouse: 'انبار مرکزی — پرند', unitCost: 2_760_000, tags: ['مدولار', 'گالوانیزه'], updatedAt: '2026-12-02T08:00:00.000Z', active: true
  },
  {
    code: 'F-02', family: 'قالب ستون', nameFa: 'قالب ستون بتنی قابل تنظیم', nameEn: 'Adjustable column formwork', catId: 1,
    status: 'custom', price: 0, unit: 'ست', weightKg: '—', maxHeightCm: 'قابل تنظیم', loadTons: '—',
    blurb: 'بر اساس ابعاد و مقطع ستون پروژه ساخته می‌شود.',
    specs: [
      { label: 'مقطع', value: 'از ۲۰×۲۰ تا ۶۰×۶۰ سانتی‌متر' },
      { label: 'ارتفاع', value: 'تا ۳۳۰ سانتی‌متر' },
      { label: 'زمان ساخت', value: '۱۰ تا ۱۵ روز کاری' }
    ],
    art: 'column', featured: false, moq: 4, leadDays: 14, stockQty: 0, reservedQty: 0, minStock: 0,
    warehouse: 'تولید سفارشی', unitCost: 0, tags: ['سفارشی', 'ستون'], updatedAt: '2026-11-14T08:00:00.000Z', active: true
  },
  {
    code: 'F-03', family: 'قالب دیوار', nameFa: 'قالب دیوار بتنی دوطرفه', nameEn: 'Two-sided wall formwork', catId: 1,
    status: 'info', price: 4_200_000, unit: 'مترمربع', weightKg: '۲۶٫۰', maxHeightCm: '۱۲۰', loadTons: '—',
    blurb: 'سیستم دوطرفه با بولت و مهره خروسکی برای دیوارهای بتنی.',
    specs: [
      { label: 'ضخامت دیوار', value: '۲۰ تا ۶۰ سانتی‌متر' },
      { label: 'ارتفاع پنل', value: '۱۲۰ سانتی‌متر' },
      { label: 'بولت', value: 'مهره خروسکی فولادی' }
    ],
    art: 'wall', featured: true, moq: 10, leadDays: 8, stockQty: 860, reservedQty: 140, minStock: 300,
    warehouse: 'انبار مرکزی — پرند', unitCost: 2_980_000, tags: ['دیوار', 'دوطرفه'], updatedAt: '2026-11-26T08:00:00.000Z', active: true
  },
  {
    code: 'F-04', family: 'قالب مدولار', nameFa: 'قالب فلزی مدولار ۱۰۰×۱۰۰', nameEn: 'Modular steel panel 100×100', catId: 1,
    status: 'ok', price: 4_150_000, unit: 'مترمربع', weightKg: '۲۴٫۸', maxHeightCm: '۱۰۰', loadTons: '—',
    blurb: 'پنل بزرگ‌تر برای کاهش درز اجرایی و سرعت نصب در متراژ بالا.',
    specs: [
      { label: 'ابعاد پنل', value: '۱۰۰×۱۰۰ سانتی‌متر' },
      { label: 'ضخامت ورق', value: '۱٫۵ میلی‌متر' },
      { label: 'پوشش', value: 'گالوانیزه گرم' }
    ],
    art: 'panel', featured: false, moq: 10, leadDays: 6, stockQty: 1120, reservedQty: 200, minStock: 400,
    warehouse: 'انبار مرکزی — پرند', unitCost: 2_910_000, tags: ['مدولار', 'پنل بزرگ'], updatedAt: '2026-12-03T08:00:00.000Z', active: true
  },
  {
    code: 'S-01', family: 'اسکافلد مثلثی', nameFa: 'اسکافلد مثلثی استاندارد', nameEn: 'Triangular frame scaffold', catId: 2,
    status: 'ok', price: 5_100_000, unit: 'ست', weightKg: '۱۸٫۷', maxHeightCm: '۱۷۰', loadTons: '۳٫۰',
    blurb: 'قاب مثلثی جوشی با مهاربند قطری و اتصال پین.',
    specs: [
      { label: 'ارتفاع قاب', value: '۱۷۰ سانتی‌متر' },
      { label: 'عرض قاب', value: '۱۲۵ سانتی‌متر' },
      { label: 'بار مجاز', value: '۳٫۰ تن' }
    ],
    art: 'scaf-tri', featured: true, moq: 10, leadDays: 5, stockQty: 480, reservedQty: 90, minStock: 150,
    warehouse: 'انبار شمال — تهران', unitCost: 3_640_000, tags: ['مثلثی', 'مهاربند'], updatedAt: '2026-11-29T08:00:00.000Z', active: true
  },
  {
    code: 'S-02', family: 'داربست چکشی', nameFa: 'داربست چکشی مدولار', nameEn: 'Modular hammer scaffold', catId: 2,
    status: 'info', price: 0, unit: 'ست', weightKg: '۲۱٫۳', maxHeightCm: '۲۰۰', loadTons: '۳٫۵',
    blurb: 'سیستم چکشی با اتصال سریع برای قالب‌بندی سقف.',
    specs: [
      { label: 'ارتفاع قاب', value: '۲۰۰ سانتی‌متر' },
      { label: 'نوع اتصال', value: 'چکشی (Hammer Head)' },
      { label: 'بار مجاز', value: '۳٫۵ تن' }
    ],
    art: 'scaf-ham', featured: false, moq: 8, leadDays: 12, stockQty: 96, reservedQty: 24, minStock: 120,
    warehouse: 'انبار شمال — تهران', unitCost: 0, tags: ['چکشی', 'اتصال سریع'], updatedAt: '2026-11-18T08:00:00.000Z', active: true
  },
  {
    code: 'S-03', family: 'المان دسترسی', nameFa: 'نردبان دسترسی داخلی اسکافلد', nameEn: 'Scaffold access ladder', catId: 2,
    status: 'ok', price: 1_320_000, unit: 'عدد', weightKg: '۷٫۴', maxHeightCm: '۱۷۰', loadTons: '—',
    blurb: 'المان دسترسی تاشده برای طبقات میانی داربست.',
    specs: [
      { label: 'ارتفاع', value: '۱۷۰ سانتی‌متر' },
      { label: 'تعداد پله', value: '۵ پله' }
    ],
    art: 'scaf-tri', featured: false, moq: 10, leadDays: 4, stockQty: 320, reservedQty: 20, minStock: 120,
    warehouse: 'انبار مرکزی — پرند', unitCost: 910_000, tags: ['دسترسی', 'ایمنی'], updatedAt: '2026-11-24T08:00:00.000Z', active: true
  },
  {
    code: 'T-01', family: 'سرجک U', nameFa: 'سرجک قابل تنظیم U شکل', nameEn: 'Adjustable U head jack', catId: 3,
    status: 'ok', price: 720_000, unit: 'عدد', weightKg: '۳٫۹', maxHeightCm: '۶۰', loadTons: '۱٫۲',
    blurb: 'تنظیم ریز ارتفاع با رزوه پیوسته و کفشک گردان.',
    specs: [
      { label: 'بازهٔ تنظیم', value: '±۶ سانتی‌متر' },
      { label: 'بار مجاز', value: '۱٫۲ تن' },
      { label: 'رنگ', value: 'کاتودیک' }
    ],
    art: 'ujack', featured: false, moq: 50, leadDays: 3, stockQty: 3400, reservedQty: 500, minStock: 900,
    warehouse: 'انبار مرکزی — پرند', unitCost: 490_000, tags: ['تنظیم ارتفاع'], updatedAt: '2026-12-01T08:00:00.000Z', active: true
  },
  {
    code: 'T-02', family: 'پایه سه‌پایه', nameFa: 'پایه قابل تنظیم سه‌پایه', nameEn: 'Adjustable tripod base', catId: 3,
    status: 'ok', price: 980_000, unit: 'عدد', weightKg: '۵٫۲', maxHeightCm: '۴۵', loadTons: '۱٫۰',
    blurb: 'پایه پایدار برای تراز اولیه قالب و داربست.',
    specs: [
      { label: 'بار مجاز', value: '۱٫۰ تن' },
      { label: 'سطح تماس', value: 'سه نقطه' }
    ],
    art: 'base', featured: false, moq: 30, leadDays: 4, stockQty: 1180, reservedQty: 120, minStock: 400,
    warehouse: 'انبار شمال — تهران', unitCost: 690_000, tags: ['تراز', 'پایه'], updatedAt: '2026-11-27T08:00:00.000Z', active: true
  },
  {
    code: 'T-03', family: 'کفشک', nameFa: 'کفشک فلزی پایه جک', nameEn: 'Steel jack base plate', catId: 3,
    status: 'warn', price: 310_000, unit: 'عدد', weightKg: '۱٫۸', maxHeightCm: '—', loadTons: '۱٫۵',
    blurb: 'کفشک ۱۵ سانتی‌متری برای پخش بار روی عرشه؛ موجودی محدود.',
    specs: [
      { label: 'ابعاد', value: '۱۵×۱۵ سانتی‌متر' },
      { label: 'ضخامت', value: '۳ میلی‌متر' }
    ],
    art: 'base', featured: false, moq: 100, leadDays: 7, stockQty: 90, reservedQty: 30, minStock: 500,
    warehouse: 'انبار مرکزی — پرند', unitCost: 210_000, tags: ['کفشک', 'محدود'], updatedAt: '2026-12-04T08:00:00.000Z', active: true
  },
  {
    code: 'A-01', family: 'پین و گوه', nameFa: 'پین و گوه قالب‌بندی', nameEn: 'Formwork pin & wedge', catId: 4,
    status: 'ok', price: 42_000, unit: 'جفت', weightKg: '۰٫۴', maxHeightCm: '—', loadTons: '—',
    blurb: 'اتصال سریع پنل‌ها با گوه فولادی و پین مهار.',
    specs: [
      { label: 'جنس', value: 'فولاد کربنی' },
      { label: 'بسته‌بندی', value: 'کارتن ۵۰۰ دست' }
    ],
    art: 'pin', featured: false, moq: 500, leadDays: 2, stockQty: 24_000, reservedQty: 3_000, minStock: 8_000,
    warehouse: 'انبار مرکزی — پرند', unitCost: 27_000, tags: ['اتصال سریع'], updatedAt: '2026-11-22T08:00:00.000Z', active: true
  },
  {
    code: 'A-02', family: 'بولت خروسکی', nameFa: 'بولت و مهره خروسکی', nameEn: 'Tie bolt & wing nut', catId: 4,
    status: 'ok', price: 68_000, unit: 'عدد', weightKg: '۰٫۶', maxHeightCm: '—', loadTons: '—',
    blurb: 'مهار دیوارهای دوطرفه با مهره خروسکی مقاوم.',
    specs: [
      { label: 'طول', value: '۳۰ سانتی‌متر' },
      { label: 'رزوه', value: 'M14' }
    ],
    art: 'bolt', featured: false, moq: 200, leadDays: 3, stockQty: 9_600, reservedQty: 1_400, minStock: 3_000,
    warehouse: 'انبار مرکزی — پرند', unitCost: 44_000, tags: ['دیوار', 'مهار'], updatedAt: '2026-11-25T08:00:00.000Z', active: true
  },
  {
    code: 'A-03', family: 'مهاربند', nameFa: 'مهاربند قطری با قفل سریع', nameEn: 'Diagonal brace with quick lock', catId: 4,
    status: 'info', price: 0, unit: 'عدد', weightKg: '۴٫۱', maxHeightCm: 'قابل تنظیم', loadTons: '—',
    blurb: 'مهار مورب قاب‌ها؛ طول بر اساس نقشهٔ پروژه تعیین می‌شود.',
    specs: [
      { label: 'نوع قفل', value: 'سریع، بدون پیچ' },
      { label: 'بازهٔ طول', value: '۱۸۰ تا ۳۲۰ سانتی‌متر' }
    ],
    art: 'brace', featured: false, moq: 20, leadDays: 11, stockQty: 60, reservedQty: 12, minStock: 80,
    warehouse: 'تولید سفارشی', unitCost: 0, tags: ['مهار مورب', 'سفارشی'], updatedAt: '2026-11-16T08:00:00.000Z', active: true
  },
  {
    code: 'B-01', family: 'سولجر', nameFa: 'سولجر قالب‌بندی ۱۲', nameEn: 'Formwork soldier 12', catId: 5,
    status: 'info', price: 1_450_000, unit: 'شاخه', weightKg: '۹٫۸', maxHeightCm: '۳۰۰', loadTons: '—',
    blurb: 'پروفیل پشتیبان برای توزیع فشار بتن روی پنل.',
    specs: [
      { label: 'طول', value: '۳۰۰ سانتی‌متر' },
      { label: 'مقطع', value: 'ناودانی ۱۲' }
    ],
    art: 'soldier', featured: false, moq: 20, leadDays: 7, stockQty: 540, reservedQty: 80, minStock: 200,
    warehouse: 'انبار شمال — تهران', unitCost: 1_020_000, tags: ['پروفیل', 'توزیع بار'], updatedAt: '2026-11-21T08:00:00.000Z', active: true
  },
  {
    code: 'B-02', family: 'پشت‌بند', nameFa: 'پشت‌بند قابل تنظیم', nameEn: 'Adjustable back prop', catId: 5,
    status: 'custom', price: 0, unit: 'عدد', weightKg: '—', maxHeightCm: 'قابل تنظیم', loadTons: '—',
    blurb: 'مهار مورب برای تنظیم شمش قالب و کنترل قائم بودن.',
    specs: [
      { label: 'بازهٔ تنظیم', value: '۱۲۰ تا ۲۴۰ سانتی‌متر' },
      { label: 'ساخت', value: 'بر اساس نقشهٔ پروژه' }
    ],
    art: 'brace', featured: false, moq: 10, leadDays: 15, stockQty: 0, reservedQty: 0, minStock: 0,
    warehouse: 'تولید سفارشی', unitCost: 0, tags: ['سفارشی', 'قائمی'], updatedAt: '2026-11-12T08:00:00.000Z', active: true
  },
  {
    code: 'B-03', family: 'پروفیل دوجداره', nameFa: 'پروفیل دوجداره پشت‌بند', nameEn: 'Double-wall soldier profile', catId: 5,
    status: 'ok', price: 1_780_000, unit: 'شاخه', weightKg: '۱۱٫۴', maxHeightCm: '۳۰۰', loadTons: '—',
    blurb: 'مقاومت خم بالاتر برای دیوارهای بلند و فشار بتن بیشتر.',
    specs: [
      { label: 'طول', value: '۳۰۰ سانتی‌متر' },
      { label: 'مقطع', value: 'دوجداره ۱۰۰×۵۰' }
    ],
    art: 'soldier', featured: true, moq: 20, leadDays: 6, stockQty: 380, reservedQty: 60, minStock: 150,
    warehouse: 'انبار مرکزی — پرند', unitCost: 1_240_000, tags: ['مقاومت بالا'], updatedAt: '2026-12-02T08:00:00.000Z', active: true
  }
];

export const STATUS_LABEL: Record<string, string> = {
  ok: 'موجود در انبار',
  info: 'قابل تأمین',
  warn: 'نیازمند استعلام',
  custom: 'سفارشی'
};

export const STATUS_TONE: Record<string, 'primary' | 'steel' | 'warning' | 'neutral'> = {
  ok: 'primary',
  info: 'steel',
  warn: 'warning',
  custom: 'neutral'
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  draft: 'پیش‌نویس',
  pending: 'در انتظار تأیید',
  confirmed: 'تأیید فنی شد',
  picking: 'در حال چینش انبار',
  loading: 'بارگیری',
  shipped: 'در حال ارسال',
  delivered: 'تحویل شد',
  cancelled: 'لغو شد'
};

export const ORDER_FLOW: string[] = ['pending', 'confirmed', 'picking', 'loading', 'shipped', 'delivered'];

export const RFQ_STATUS_LABEL: Record<string, string> = {
  new: 'جدید',
  review: 'در بررسی فنی',
  quoted: 'پیش‌فاکتور صادر شد',
  accepted: 'تأیید خریدار',
  ordered: 'تبدیل به سفارش',
  closed: 'بسته شد',
  rejected: 'رد شد'
};

export const RFQ_STAGES = ['فونداسیون', 'اسکلت', 'سقف طبقات', 'دیوار بتنی', 'تعمیر و بازسازی'];
export const PROJECT_TYPES = ['مسکونی', 'تجاری', 'اداری', 'صنعتی', 'زیربنایی'];
export const CITIES = ['تهران', 'پرند', 'کرج', 'اصفهان', 'شیراز', 'مشهد', 'تبریز', 'قم', 'اهواز', 'یزد'];
export const DELIVERY_METHODS = ['بار مسطحه', 'بار چال', 'ترانزیت مستقیم', 'خودبر'];

export const PRODUCT_BY_CODE = new Map(PRODUCTS.map((p) => [p.code, p]));
