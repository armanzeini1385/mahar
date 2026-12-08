/**
 * MAHAR seed — a realistic operating snapshot of the formwork supply business.
 * Order totals are derived from their lines so the numbers on any screen agree.
 */
import { CATEGORIES, PRODUCT_BY_CODE, PRODUCTS } from '@/data/mahar/catalog';
import type {
  Address,
  AiAgent,
  AiUsageLog,
  AuditLog,
  AutomationLog,
  Company,
  CreditEntry,
  GuideArticle,
  Invoice,
  KnowledgeDoc,
  Lead,
  MaharDatabase,
  Order,
  OrderLine,
  PlatformNotification,
  PlatformSettings,
  Rfq,
  Ticket,
  User
} from '@/types/mahar';

const YEAR = '2026';
const iso = (m: number, d: number, h = 9, mi = 0) =>
  `${YEAR}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00.000Z`;

export const VAT_RATE = 0.1;
export const FREE_SHIPPING_FROM = 20_000_000;
export const SHIPPING_FLAT = 1_850_000;

function money(lines: OrderLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const discount = lines.reduce((s, l) => s + (l.qty * l.unitPrice * l.discountPct) / 100, 0);
  const net = subtotal - discount;
  const shipping = net >= FREE_SHIPPING_FROM ? 0 : SHIPPING_FLAT;
  const vat = Math.round(net * VAT_RATE);
  return { subtotal, discount: Math.round(discount), shipping, vat, total: Math.round(net + shipping + vat) };
}

function line(code: string, qty: number, discountPct = 0): OrderLine {
  const p = PRODUCT_BY_CODE.get(code)!;
  return { code, nameFa: p.nameFa, qty, unit: p.unit, unitPrice: p.price, discountPct };
}

/* ── People ─────────────────────────────────────────────────────────── */

export const USERS: User[] = [
  { id: 'u-admin', nameFa: 'سهیل مرادی', nameEn: 'Saeil Moradi', email: 's.moradi@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۱', role: 'super_admin', titleFa: 'مدیر ارشد پلتفرم', titleEn: 'Platform director', joinedAt: iso(1, 12), lastActiveAt: iso(12, 5, 8, 40), status: 'active', avatarSeed: 'سهیل مرادی' },
  { id: 'u-ops', nameFa: 'پیمان رستگار', nameEn: 'Peyman Rastegar', email: 'p.rastegar@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۲', role: 'ops_manager', titleFa: 'مدیر عملیات', titleEn: 'Operations manager', joinedAt: iso(2, 3), lastActiveAt: iso(12, 5, 7, 15), status: 'active', avatarSeed: 'پیمان رستگار' },
  { id: 'u-sales', nameFa: 'نگار احمدی', nameEn: 'Negar Ahmadi', email: 'n.ahmadi@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۳', role: 'sales', titleFa: 'کارشناس فروش ارشد', titleEn: 'Senior sales', joinedAt: iso(3, 18), lastActiveAt: iso(12, 5, 9, 5), status: 'active', avatarSeed: 'نگار احمدی' },
  { id: 'u-sales2', nameFa: 'فرهاد قاسمی', nameEn: 'Farhad Qasemi', email: 'f.qasemi@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۴', role: 'sales', titleFa: 'کارشناس فروش پروژه', titleEn: 'Project sales', joinedAt: iso(5, 9), lastActiveAt: iso(12, 4, 18, 30), status: 'active', avatarSeed: 'فرهاد قاسمی' },
  { id: 'u-tech', nameFa: 'بابک زند', nameEn: 'Babak Zand', email: 'b.zand@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۵', role: 'technical', titleFa: 'مهندس مسئول فنی', titleEn: 'Technical engineer', joinedAt: iso(2, 27), lastActiveAt: iso(12, 5, 10, 20), status: 'active', avatarSeed: 'بابک زند' },
  { id: 'u-wh', nameFa: 'امیر توکلی', nameEn: 'Amir Tavakkoli', email: 'a.tavakkoli@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۶', role: 'warehouse', titleFa: 'سرپرست انبار مرکزی', titleEn: 'Warehouse lead', joinedAt: iso(4, 6), lastActiveAt: iso(12, 5, 6, 50), status: 'active', avatarSeed: 'امیر توکلی' },
  { id: 'u-fin', nameFa: 'شیرین کاویانی', nameEn: 'Shirin Kaviani', email: 's.kaviani@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۷', role: 'finance', titleFa: 'مدیر مالی', titleEn: 'Finance manager', joinedAt: iso(1, 20), lastActiveAt: iso(12, 4, 14, 10), status: 'active', avatarSeed: 'شیرین کاویانی' },
  { id: 'u-sup', nameFa: 'رضا نیک‌پور', nameEn: 'Reza Nikpoor', email: 'r.nikpoor@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۸', role: 'support', titleFa: 'کارشناس پشتیبانی', titleEn: 'Support specialist', joinedAt: iso(6, 14), lastActiveAt: iso(12, 5, 11, 0), status: 'active', avatarSeed: 'رضا نیک‌پور' },
  { id: 'u-con', nameFa: 'مهسا یزدانی', nameEn: 'Mahsa Yazdani', email: 'm.yazdani@mahar.example', phone: '۰۹۱۲۲۰۰۱۱۰۹', role: 'content', titleFa: 'سرپرست محتوا', titleEn: 'Content lead', joinedAt: iso(7, 2), lastActiveAt: iso(12, 3, 13, 25), status: 'active', avatarSeed: 'مهسا یزدانی' },
  { id: 'u-b1', nameFa: 'کامران اسدی', nameEn: 'Kamran Asadi', email: 'k.asadi@ajsa.example', phone: '۰۹۱۲۴۴۵۶۷۸۹', role: 'buyer', companyId: 'c-ajsa', titleFa: 'مدیر تدارکات', titleEn: 'Procurement manager', joinedAt: iso(1, 30), lastActiveAt: iso(12, 5, 9, 30), status: 'active', avatarSeed: 'کامران اسدی' },
  { id: 'u-b2', nameFa: 'الهام رییسی', nameEn: 'Elham Reisi', email: 'e.reisi@arman.example', phone: '۰۹۱۲۷۷۸۸۹۹۰', role: 'buyer', companyId: 'c-arman', titleFa: 'ناظر پروژه', titleEn: 'Site supervisor', joinedAt: iso(4, 11), lastActiveAt: iso(12, 5, 8, 5), status: 'active', avatarSeed: 'الهام رییسی' },
  { id: 'u-b3', nameFa: 'مجتبی هاشمی', nameEn: 'Mojtaba Hashemi', email: 'm.hashemi@parand.example', phone: '۰۹۱۹۱۱۲۲۳۳۴', role: 'buyer', companyId: 'c-parand', titleFa: 'سرپرست کارگاه', titleEn: 'Site head', joinedAt: iso(8, 5), lastActiveAt: iso(12, 4, 20, 15), status: 'active', avatarSeed: 'مجتبی هاشمی' },
  { id: 'u-b4', nameFa: 'نصرالله بهرامی', nameEn: 'Nasrollah Bahrami', email: 'n.bahrami@khavarazm.example', phone: '۰۹۱۵۳۳۴۴۵۵۶', role: 'buyer', companyId: 'c-khavarazm', titleFa: 'مدیر پروژه', titleEn: 'Project manager', joinedAt: iso(9, 21), lastActiveAt: iso(12, 2, 11, 45), status: 'active', avatarSeed: 'بهرامی' },
  { id: 'u-b5', nameFa: 'سمیرا لطفی', nameEn: 'Samira Lotfi', email: 's.lotfi@jonoub.example', phone: '۰۹۳۶۵۵۶۶۷۷۸', role: 'buyer', companyId: 'c-jonoub', titleFa: 'کارشناس خرید', titleEn: 'Buyer', joinedAt: iso(11, 8), lastActiveAt: iso(12, 5, 7, 55), status: 'active', avatarSeed: 'سمیرا لطفی' }
];

/* ── Companies ──────────────────────────────────────────────────────── */

export const COMPANIES: Company[] = [
  { id: 'c-ajsa', name: 'آج‌سازان پایدار', taxId: '1048021337', city: 'تهران', phone: '۰۲۱۸۸۷۷۶۶۵۵', email: 'info@ajsa.example', contactName: 'کامران اسدی', contactRole: 'مدیر تدارکات', tier: 'gold', since: iso(1, 30), creditLimit: 470_000_000, creditUsed: 280_000_000, creditExpiresAt: '1405-10-15', paymentTermsDays: 45, notes: 'پروژه‌های مسکونی بلندمرتبه؛ اولویت تحویل جک پیش از قالب.', managerId: 'u-sales', activeOrders: 4, lifetimeValue: 3_940_000_000 },
  { id: 'c-arman', name: 'برج مسکونی آرمان', taxId: '1099334412', city: 'تهران', phone: '۰۲۱۲۲۳۳۴۴۵۵', email: 'proc@arman.example', contactName: 'الهام رییسی', contactRole: 'ناظر پروژه', tier: 'silver', since: iso(4, 11), creditLimit: 260_000_000, creditUsed: 118_000_000, creditExpiresAt: '1405-08-20', paymentTermsDays: 30, notes: 'تحویل مرحله‌ای طبقه به طبقه.', managerId: 'u-sales', activeOrders: 2, lifetimeValue: 1_620_000_000 },
  { id: 'c-parand', name: 'شهرک پرند — فاز ۷', taxId: '1400228891', city: 'پرند', phone: '۰۲۱۵۶۷۸۹۰۱۲', email: 'site@parand.example', contactName: 'مجتبی هاشمی', contactRole: 'سرپرست کارگاه', tier: 'strategic', since: iso(8, 5), creditLimit: 900_000_000, creditUsed: 512_000_000, creditExpiresAt: '1406-01-10', paymentTermsDays: 60, notes: 'قرارداد چارچوب سالانه با تخفیف پلکانی.', managerId: 'u-sales2', activeOrders: 3, lifetimeValue: 6_180_000_000 },
  { id: 'c-khavarazm', name: 'سازه گستر خوارزمی', taxId: '1033778812', city: 'کرج', phone: '۰۲۶۳۴۴۵۵۶۶۷', email: 'sales@khavarazm.example', contactName: 'نصرالله بهرامی', contactRole: 'مدیر پروژه', tier: 'silver', since: iso(9, 21), creditLimit: 180_000_000, creditUsed: 64_000_000, creditExpiresAt: '1405-09-30', paymentTermsDays: 30, notes: 'پروژه صنعتی؛ نیاز به پروفیل دوجداره.', managerId: 'u-sales2', activeOrders: 1, lifetimeValue: 890_000_000 },
  { id: 'c-jonoub', name: 'راه‌سازان جنوب', taxId: '1088223310', city: 'شیراز', phone: '۰۷۱۳۲۲۳۳۴۴۵', email: 'buy@jonoub.example', contactName: 'سمیرا لطفی', contactRole: 'کارشناس خرید', tier: 'bronze', since: iso(11, 8), creditLimit: 90_000_000, creditUsed: 22_000_000, creditExpiresAt: '1405-07-01', paymentTermsDays: 15, notes: 'خرید اول؛ نیازمند راهنمای فنی.', managerId: 'u-sales', activeOrders: 1, lifetimeValue: 210_000_000 },
  { id: 'c-esfahan', name: 'صنایع بتنی اصفهان', taxId: '1011556677', city: 'اصفهان', phone: '۰۳۱۳۳۴۴۵۵۶۶', email: 'info@esfahan-concrete.example', contactName: 'فرشید مقدم', contactRole: 'مدیر کارخانه', tier: 'gold', since: iso(2, 14), creditLimit: 520_000_000, creditUsed: 305_000_000, creditExpiresAt: '1405-11-25', paymentTermsDays: 45, notes: 'قالب دیوار دوطرفه به‌صورت مستمر.', managerId: 'u-sales2', activeOrders: 2, lifetimeValue: 4_410_000_000 },
  { id: 'c-mashhad', name: 'بنیاد مسکن مشهد', taxId: '1077889900', city: 'مشهد', phone: '۰۵۱۳۸۸۹۹۰۰۱', email: 'purchase@bonyad.example', contactName: 'مریم صادقی', contactRole: 'کارشناس تدارکات', tier: 'silver', since: iso(6, 3), creditLimit: 300_000_000, creditUsed: 96_000_000, creditExpiresAt: '1405-10-02', paymentTermsDays: 45, notes: 'مناقصات دولتی؛ فاکتور رسمی الزامی است.', managerId: 'u-sales', activeOrders: 0, lifetimeValue: 1_280_000_000 },
  { id: 'c-tavan', name: 'توان‌بازان قم', taxId: '1066554433', city: 'قم', phone: '۰۲۵۳۷۷۸۸۹۹۰', email: 'info@tavan.example', contactName: 'هادی نوروزی', contactRole: 'سرپرست اجرا', tier: 'bronze', since: iso(10, 17), creditLimit: 120_000_000, creditUsed: 41_000_000, creditExpiresAt: '1405-08-08', paymentTermsDays: 30, notes: 'پروژه اداری سه طبقه.', managerId: 'u-sales2', activeOrders: 1, lifetimeValue: 340_000_000 }
];

/* ── Addresses ──────────────────────────────────────────────────────── */

export const ADDRESSES: Address[] = [
  { id: 'ad-1', companyId: 'c-ajsa', label: 'کارگاه اصلی — جاده ساوجبلاغ', city: 'تهران', street: 'جاده ساوجبلاغ، کیلومتر ۲۲، شهرک صنعتی شمس‌آباد، بلوک ب۱۴', receiver: 'کامران اسدی', receiverPhone: '۰۹۱۲۴۴۵۶۷۸۹', postalCode: '۱۳۶۱۹۳۴۵۶۷', notes: 'بارگیری فقط صبح زود؛ weighbridge محدودیت ۲۴ تن.', isDefault: true },
  { id: 'ad-2', companyId: 'c-ajsa', label: 'پروژه برج آرمان ۲', city: 'تهران', street: 'سعادت‌آباد، مرحله ۴، پلاک ۲۱۸', receiver: 'وحید جعفری', receiverPhone: '۰۹۱۲۵۵۶۶۷۷۸', postalCode: '۱۴۴۷۸۹۳۲۱۰', notes: 'تحویل با جرثقیل؛ هماهنگی ۲۴ ساعت قبل.', isDefault: false },
  { id: 'ad-3', companyId: 'c-arman', label: 'دفتر فنی', city: 'تهران', street: 'میرداماد، خیابان ناهید، پلاک ۴۴', receiver: 'الهام رییسی', receiverPhone: '۰۹۱۲۷۷۸۸۹۹۰', postalCode: '۱۵۵۹۷۴۳۲۱۰', notes: '', isDefault: true },
  { id: 'ad-4', companyId: 'c-parand', label: 'کارگاه فاز ۷', city: 'پرند', street: 'پرند جدید، بلوار مهر، خیابان سوم، پلاک ۷۸', receiver: 'مجتبی هاشمی', receiverPhone: '۰۹۱۹۱۱۲۲۳۳۴', postalCode: '۱۷۹۶۷۳۴۵۶۷', notes: 'راه دسترسی خاکی در فصل بارندگی.', isDefault: true },
  { id: 'ad-5', companyId: 'c-khavarazm', label: 'سایت صنعتی', city: 'کرج', street: 'گوهردشت، بلوار طالقانی شمالی، پلاک ۱۲', receiver: 'نصرالله بهرامی', receiverPhone: '۰۹۱۵۳۳۴۴۵۵۶', postalCode: '۳۱۴۷۶۵۴۳۲۱', notes: '', isDefault: true },
  { id: 'ad-6', companyId: 'c-jonoub', label: 'انبار جنوب', city: 'شیراز', street: 'شیراز، کیلومتر ۵ جاده اصفهان، شهرک صنعتی شماره ۲', receiver: 'سمیرا لطفی', receiverPhone: '۰۹۳۶۵۵۶۶۷۷۸', postalCode: '۷۱۶۸۷۳۴۵۶۷', notes: 'محدودیت تردد کامیون ۸ تا ۱۲.', isDefault: true },
  { id: 'ad-7', companyId: 'c-esfahan', label: 'کارخانه قالب', city: 'اصفهان', street: 'جاده تهران، کیلومتر ۸، شهرک صنعتی جی', receiver: 'فرشید مقدم', receiverPhone: '۰۹۱۳۲۲۳۳۴۴۵', postalCode: '۸۱۶۴۷۳۴۵۶۷', notes: '', isDefault: true }
];

/* ── Orders ─────────────────────────────────────────────────────────── */

type OrderSeed = Omit<Order, 'subtotal' | 'discount' | 'shipping' | 'vat' | 'total'> & { lines: OrderLine[] };

const ORDER_SEEDS: OrderSeed[] = [
  {
    id: 'MK-042', companyId: 'c-ajsa', ownerId: 'u-b1', createdAt: iso(12, 1, 10, 20), status: 'shipped',
    lines: [line('J-01', 120, 5), line('T-01', 200), line('A-01', 1_000)],
    source: 'catalog', invoiceId: 'IN-042', deliveryDate: iso(12, 7), addressId: 'ad-1', trackingCode: 'IR-77۴۵-۹۹۸۱', carrier: 'بار مسطحه — تعاونی شمس',
    note: 'جک‌ها پیش از قالب تحویل داده شوند.', paidWithCredit: true,
    events: [
      { at: iso(12, 1, 10, 20), status: 'pending', actor: 'u-b1', note: 'سفارش از سبد خرید ثبت شد' },
      { at: iso(12, 1, 15, 5), status: 'confirmed', actor: 'u-tech', note: 'تأیید فنی چیدمان و بار مجاز' },
      { at: iso(12, 2, 8, 30), status: 'picking', actor: 'u-wh', note: 'چینش در سالن B' },
      { at: iso(12, 3, 11, 0), status: 'loading', actor: 'u-wh', note: 'بارگیری دو کامیون' },
      { at: iso(12, 3, 14, 40), status: 'shipped', actor: 'u-ops', note: 'ارسال به کارگاه جاده ساوجبلاغ' }
    ]
  },
  {
    id: 'MK-038', companyId: 'c-arman', ownerId: 'u-b2', createdAt: iso(11, 24, 9, 10), status: 'pending',
    lines: [line('F-01', 60, 0), line('B-01', 24)],
    source: 'rfq', rfqId: 'RFQ-104', invoiceId: 'IN-038', deliveryDate: iso(12, 9), addressId: 'ad-3', trackingCode: '', carrier: '',
    note: 'پیش‌فاکتور تأیید نشده؛ در انتظار امضای ناظر.', paidWithCredit: false,
    events: [
      { at: iso(11, 24, 9, 10), status: 'pending', actor: 'u-b2', note: 'سفارش از استعلام RFQ-104 ساخته شد' }
    ]
  },
  {
    id: 'MK-031', companyId: 'c-parand', ownerId: 'u-b3', createdAt: iso(11, 11, 13, 25), status: 'delivered',
    lines: [line('J-02', 180, 8), line('S-01', 40, 5), line('T-02', 60)],
    source: 'rfq', rfqId: 'RFQ-098', invoiceId: 'IN-031', deliveryDate: iso(11, 19), addressId: 'ad-4', trackingCode: 'IR-77۴۵-۹۹۱۲', carrier: 'ترانزیت مستقیم',
    note: 'تحویل مرحله‌ای دو نوبت.', paidWithCredit: true,
    events: [
      { at: iso(11, 11, 13, 25), status: 'pending', actor: 'u-b3', note: 'ثبت سفارش' },
      { at: iso(11, 12, 9, 0), status: 'confirmed', actor: 'u-tech', note: 'تأیید فنی' },
      { at: iso(11, 14, 10, 15), status: 'picking', actor: 'u-wh', note: 'چینش' },
      { at: iso(11, 16, 8, 40), status: 'loading', actor: 'u-wh', note: 'بارگیری' },
      { at: iso(11, 16, 16, 0), status: 'shipped', actor: 'u-ops', note: 'ارسال' },
      { at: iso(11, 19, 11, 30), status: 'delivered', actor: 'u-ops', note: 'تحویل و امضای رسید' }
    ]
  },
  {
    id: 'MK-027', companyId: 'c-ajsa', ownerId: 'u-b1', createdAt: iso(10, 30, 16, 5), status: 'delivered',
    lines: [line('J-02', 20)],
    source: 'catalog', invoiceId: 'IN-027', deliveryDate: iso(11, 4), addressId: 'ad-2', trackingCode: 'IR-77۴۵-۹۸۷۷', carrier: 'بار چال',
    note: '', paidWithCredit: false,
    events: [
      { at: iso(10, 30, 16, 5), status: 'pending', actor: 'u-b1', note: 'ثبت سفارش' },
      { at: iso(10, 31, 9, 20), status: 'confirmed', actor: 'u-tech', note: 'تأیید فنی' },
      { at: iso(11, 2, 12, 0), status: 'shipped', actor: 'u-ops', note: 'ارسال' },
      { at: iso(11, 4, 10, 0), status: 'delivered', actor: 'u-ops', note: 'تحویل شد' }
    ]
  },
  {
    id: 'MK-045', companyId: 'c-esfahan', ownerId: 'u-b4', createdAt: iso(12, 4, 8, 35), status: 'confirmed',
    lines: [line('F-03', 140, 6), line('A-02', 600, 0), line('B-03', 40)],
    source: 'rfq', rfqId: 'RFQ-112', deliveryDate: iso(12, 14), addressId: 'ad-7', trackingCode: '', carrier: '',
    note: 'قالب دیوار برای دیوار حائل.', paidWithCredit: true,
    events: [
      { at: iso(12, 4, 8, 35), status: 'pending', actor: 'u-b4', note: 'ثبت سفارش' },
      { at: iso(12, 5, 10, 10), status: 'confirmed', actor: 'u-tech', note: 'تأیید فنی و رزرو انبار' }
    ]
  },
  {
    id: 'MK-036', companyId: 'c-jonoub', ownerId: 'u-b5', createdAt: iso(11, 20, 11, 15), status: 'cancelled',
    lines: [line('T-03', 300)],
    source: 'catalog', deliveryDate: iso(12, 2), addressId: 'ad-6', trackingCode: '', carrier: '',
    note: 'موجودی کفشک تکمیل نشد؛ سفارش با توافق لغو و مرجوع شد.', paidWithCredit: false,
    events: [
      { at: iso(11, 20, 11, 15), status: 'pending', actor: 'u-b5', note: 'ثبت سفارش' },
      { at: iso(11, 22, 9, 40), status: 'cancelled', actor: 'u-ops', note: 'لغو به دلیل کسری موجودی' }
    ]
  },
  {
    id: 'MK-033', companyId: 'c-khavarazm', ownerId: 'u-b4', createdAt: iso(11, 15, 14, 0), status: 'delivered',
    lines: [line('S-01', 24, 4), line('S-03', 12)],
    source: 'sales', invoiceId: 'IN-033', deliveryDate: iso(11, 23), addressId: 'ad-5', trackingCode: 'IR-77۴۵-۹۹۰۳', carrier: 'بار مسطحه',
    note: 'پیشنهادهای جایگزین داربست چکشی رد شد.', paidWithCredit: false,
    events: [
      { at: iso(11, 15, 14, 0), status: 'pending', actor: 'u-sales2', note: 'ثبت توسط کارشناس فروش' },
      { at: iso(11, 17, 9, 0), status: 'confirmed', actor: 'u-tech', note: 'تأیید فنی' },
      { at: iso(11, 23, 12, 0), status: 'delivered', actor: 'u-ops', note: 'تحویل شد' }
    ]
  },
  {
    id: 'MK-046', companyId: 'c-tavan', ownerId: 'u-b3', createdAt: iso(12, 5, 7, 50), status: 'picking',
    lines: [line('J-01', 60), line('T-01', 80), line('A-01', 400)],
    source: 'catalog', deliveryDate: iso(12, 10), addressId: 'ad-4', trackingCode: '', carrier: '',
    note: 'تحویل یک‌نوبت.', paidWithCredit: false,
    events: [
      { at: iso(12, 5, 7, 50), status: 'pending', actor: 'u-b3', note: 'ثبت سفارش' },
      { at: iso(12, 5, 9, 15), status: 'confirmed', actor: 'u-tech', note: 'تأیید فنی' },
      { at: iso(12, 5, 11, 0), status: 'picking', actor: 'u-wh', note: 'در حال چینش' }
    ]
  }
];

export const ORDERS: Order[] = ORDER_SEEDS.map((o) => ({ ...o, ...money(o.lines) }));

/* ── Invoices ───────────────────────────────────────────────────────── */

export const INVOICES: Invoice[] = ORDERS.filter((o) => o.invoiceId).map((o) => {
  const invId = o.invoiceId!;
  const proforma = o.status === 'pending' || o.status === 'confirmed';
  return {
    id: invId,
    orderId: o.id,
    companyId: o.companyId,
    issuedAt: o.createdAt,
    dueAt: iso(12, 20),
    lines: o.lines,
    subtotal: o.subtotal,
    discount: o.discount,
    shipping: o.shipping,
    vat: o.vat,
    total: o.total,
    vatRate: VAT_RATE,
    status: proforma ? 'proforma' : o.status === 'delivered' ? 'paid' : 'issued',
    paymentRef: o.status === 'delivered' ? `چک صیادی ${o.id.slice(-3)}۴۸` : '',
    note: proforma ? 'پیش‌فاکتور — معتبر تا پایان ماه جاری.' : 'فاکتور رسمی با کد اقتصادی.'
  };
});

/* ── RFQs ───────────────────────────────────────────────────────────── */

export const RFQS: Rfq[] = [
  {
    id: 'RFQ-109', companyId: 'c-ajsa', ownerId: 'u-b1', createdAt: iso(12, 3, 17, 20), updatedAt: iso(12, 4, 16, 10),
    projectName: 'برج مسکونی مهر ۲ — سقف طبقه یازدهم تا سیزدهم', projectType: 'مسکونی', city: 'تهران', stage: 'سقف طبقات',
    areaM2: 1_450, floors: 3, brief: 'متراژ هر طبقه حدود ۴۸۰ متر، فاصله جک ۸۰ سانتی‌متر، نیاز به تحویل مرحله‌ای سه‌نوبت.',
    items: [{ code: 'J-02', qty: 420, note: 'اولویت تحویل جک' }, { code: 'T-01', qty: 600, note: '' }, { code: 'B-01', qty: 120, note: '' }, { code: 'A-01', qty: 2_000, note: '' }],
    itemNote: 'اولویت تحویل جک‌ها پیش از قالب است؛ مدل جایگزین قابل قبول است.',
    delivery: 'بار مسطحه', when: iso(12, 16), ref: 'PO-۱۴۰۵-۳۳۲', address: 'جاده ساوجبلاغ، کیلومتر ۲۲، شهرک صنعتی شمس‌آباد',
    attachment: 'نقشه-چیدمان-سقف.pdf', status: 'review', progress: 62, assignedTo: 'u-tech', quote: null, priority: 'urgent',
    timeline: [
      { at: iso(12, 3, 17, 20), actorId: 'u-b1', label: 'استعلام ثبت شد', detail: 'چهار قلم، ۳ طبقه', state: 'done' },
      { at: iso(12, 4, 9, 5), actorId: 'u-sales', label: 'تخصیص به کارشناس فروش', detail: 'نگار احمدی', state: 'done' },
      { at: iso(12, 4, 16, 10), actorId: 'u-tech', label: 'بررسی فنی چیدمان', detail: 'فاصله ۸۰ سانتی‌متر تأیید شد؛ بار مجاز در حال محاسبه', state: 'current' },
      { at: '', actorId: '', label: 'صدور پیش‌فاکتور', detail: 'پس از تأیید بار مجاز', state: 'todo' }
    ]
  },
  {
    id: 'RFQ-104', companyId: 'c-arman', ownerId: 'u-b2', createdAt: iso(11, 21, 10, 0), updatedAt: iso(11, 24, 15, 40),
    projectName: 'مجتمع اداری آرمان — دیوار حائل و پی', projectType: 'اداری', city: 'تهران', stage: 'فونداسیون',
    areaM2: 620, floors: 1, brief: 'دیوار حائل ۹۰ متری و فونداسیون نواریک.',
    items: [{ code: 'F-01', qty: 60, note: '' }, { code: 'F-03', qty: 40, note: 'بولت همراه' }, { code: 'A-02', qty: 300, note: '' }],
    itemNote: '', delivery: 'بار چال', when: iso(12, 10), ref: 'REQ-۸۸۴۲', address: 'میرداماد، خیابان ناهید، پلاک ۴۴',
    attachment: '', status: 'quoted', progress: 80, assignedTo: 'u-sales', priority: 'normal',
    quote: {
      lines: [{ code: 'F-01', qty: 60, unitPrice: 3_950_000, discountPct: 4 }, { code: 'F-03', qty: 40, unitPrice: 4_200_000, discountPct: 4 }, { code: 'A-02', qty: 300, unitPrice: 68_000, discountPct: 0 }],
      shipping: 1_850_000, validUntil: iso(12, 12), note: 'تخفیف حجمی ۴٪ روی قالب؛ اعتبار پیش‌فاکتور ده روز.', creditUsable: true
    },
    timeline: [
      { at: iso(11, 21, 10, 0), actorId: 'u-b2', label: 'استعلام ثبت شد', detail: 'سه قلم', state: 'done' },
      { at: iso(11, 22, 12, 30), actorId: 'u-sales', label: 'تماس و تکمیل اطلاعات', detail: 'زمان تحویل اصلاح شد', state: 'done' },
      { at: iso(11, 24, 15, 40), actorId: 'u-sales', label: 'پیش‌فاکتور ارسال شد', detail: 'مجموع ۴۳۷ م.ت', state: 'current' },
      { at: '', actorId: '', label: 'تأیید خریدار', detail: '', state: 'todo' }
    ]
  },
  {
    id: 'RFQ-112', companyId: 'c-esfahan', ownerId: 'u-b4', createdAt: iso(12, 1, 8, 20), updatedAt: iso(12, 4, 12, 0),
    projectName: 'خط تولید جدید — پی و دیوار حائل', projectType: 'صنعتی', city: 'اصفهان', stage: 'فونداسیون',
    areaM2: 2_100, floors: 1, brief: 'فشار بتن روی دیوار ۵۵ سانتی‌متر؛ نیاز به پروفیل مقاوم.',
    items: [{ code: 'F-03', qty: 140, note: '' }, { code: 'B-03', qty: 40, note: '' }, { code: 'A-02', qty: 600, note: '' }],
    itemNote: 'گالوانیزه الزامی است.', delivery: 'ترانزیت مستقیم', when: iso(12, 14), ref: 'PO-۱۴۰۵-۷۷', address: 'جاده تهران، کیلومتر ۸، شهرک صنعتی جی',
    attachment: 'مشخصات-فنی.pdf', status: 'accepted', progress: 92, assignedTo: 'u-sales2', priority: 'urgent',
    quote: {
      lines: [{ code: 'F-03', qty: 140, unitPrice: 4_200_000, discountPct: 6 }, { code: 'B-03', qty: 40, unitPrice: 1_780_000, discountPct: 3 }, { code: 'A-02', qty: 600, unitPrice: 68_000, discountPct: 0 }],
      shipping: 0, validUntil: iso(12, 18), note: 'حمل رایگان به دلیل مبلغ بالای سفارش.', creditUsable: true
    },
    timeline: [
      { at: iso(12, 1, 8, 20), actorId: 'u-b4', label: 'استعلام ثبت شد', detail: 'سه قلم', state: 'done' },
      { at: iso(12, 2, 11, 0), actorId: 'u-tech', label: 'تأیید فنی', detail: 'پروفیل دوجداره پیشنهاد شد', state: 'done' },
      { at: iso(12, 3, 14, 20), actorId: 'u-sales2', label: 'پیش‌فاکتور', detail: 'مجموع ۷۰۹ م.ت', state: 'done' },
      { at: iso(12, 4, 12, 0), actorId: 'u-b4', label: 'تأیید خریدار', detail: 'به سفارش MK-045 تبدیل شد', state: 'current' }
    ]
  },
  {
    id: 'RFQ-098', companyId: 'c-parand', ownerId: 'u-b3', createdAt: iso(11, 5, 9, 30), updatedAt: iso(11, 11, 13, 25),
    projectName: 'شهرک پرند فاز ۷ — ویلاهای ردیف C', projectType: 'مسکونی', city: 'پرند', stage: 'اسکلت',
    areaM2: 3_200, floors: 2, brief: 'قرارداد چارچوب؛ تحویل هفتگی.',
    items: [{ code: 'J-02', qty: 180, note: '' }, { code: 'S-01', qty: 40, note: '' }],
    itemNote: '', delivery: 'ترانزیت مستقیم', when: iso(11, 19), ref: 'FW-۱۴۰۵', address: 'پرند جدید، بلوار مهر', attachment: '',
    status: 'ordered', progress: 100, assignedTo: 'u-sales2', priority: 'normal',
    quote: {
      lines: [{ code: 'J-02', qty: 180, unitPrice: 2_650_000, discountPct: 8 }, { code: 'S-01', qty: 40, unitPrice: 5_100_000, discountPct: 5 }],
      shipping: 0, validUntil: iso(11, 15), note: 'تخفیف قرارداد چارچوب.', creditUsable: true
    },
    timeline: [
      { at: iso(11, 5, 9, 30), actorId: 'u-b3', label: 'استعلام ثبت شد', detail: '', state: 'done' },
      { at: iso(11, 8, 10, 0), actorId: 'u-sales2', label: 'پیش‌فاکتور', detail: '', state: 'done' },
      { at: iso(11, 11, 13, 25), actorId: 'u-b3', label: 'تبدیل به سفارش MK-031', detail: '', state: 'done' }
    ]
  },
  {
    id: 'RFQ-115', companyId: 'c-jonoub', ownerId: 'u-b5', createdAt: iso(12, 5, 10, 40), updatedAt: iso(12, 5, 10, 40),
    projectName: 'پل ورودی شهرک — تکیه‌گاه میانی', projectType: 'زیربنایی', city: 'شیراز', stage: 'دیوار بتنی',
    areaM2: 380, floors: 1, brief: 'نیاز به قالب و مهار با بار بالا؛ جزئیات فنی در حال جمع‌آوری.',
    items: [{ code: 'F-02', qty: 8, note: 'مقطع ۴۵×۴۵' }],
    itemNote: 'قالب ستون سفارشی بر اساس نقشه.', delivery: 'بار مسطحه', when: iso(12, 22), ref: '', address: 'کیلومتر ۵ جاده اصفهان',
    attachment: '', status: 'new', progress: 12, assignedTo: '', priority: 'normal', quote: null,
    timeline: [{ at: iso(12, 5, 10, 40), actorId: 'u-b5', label: 'استعلام ثبت شد', detail: 'در انتظار تخصیص', state: 'current' }]
  },
  {
    id: 'RFQ-101', companyId: 'c-mashhad', ownerId: 'u-b2', createdAt: iso(10, 18, 12, 0), updatedAt: iso(10, 26, 9, 0),
    projectName: 'مسکن مهر — بلوک ۱۴', projectType: 'مسکونی', city: 'مشهد', stage: 'سقف طبقات',
    areaM2: 900, floors: 4, brief: 'مناقصه؛ قیمت رقابتی.',
    items: [{ code: 'J-01', qty: 300, note: '' }],
    itemNote: '', delivery: 'ترانزیت مستقیم', when: iso(11, 8), ref: 'TEN-۹۹۱', address: 'مشهد، بلوار وکیل‌آباد', attachment: 'دستورکار-مناقصه.pdf',
    status: 'rejected', progress: 100, assignedTo: 'u-sales', priority: 'normal',
    quote: { lines: [{ code: 'J-01', qty: 300, unitPrice: 1_850_000, discountPct: 10 }], shipping: 0, validUntil: iso(11, 1), note: 'حداکثر تخفیف مجاز.', creditUsable: false },
    timeline: [
      { at: iso(10, 18, 12, 0), actorId: 'u-b2', label: 'استعلام ثبت شد', detail: '', state: 'done' },
      { at: iso(10, 22, 14, 0), actorId: 'u-sales', label: 'پیش‌فاکتور', detail: '', state: 'done' },
      { at: iso(10, 26, 9, 0), actorId: 'u-sales', label: 'رد — قیمت برنده پایین‌تر بود', detail: 'بازنگری قیمت برای دوره بعد', state: 'done' }
    ]
  }
];

/* ── Credit ledger ──────────────────────────────────────────────────── */

export const CREDIT_ENTRIES: CreditEntry[] = [
  { id: 'cr-1', companyId: 'c-ajsa', at: iso(1, 30, 8, 0), kind: 'limit', amount: 300_000_000, balanceAfter: 300_000_000, note: 'اعتبار اولیه پس از بررسی سوابق', actorId: 'u-fin' },
  { id: 'cr-2', companyId: 'c-ajsa', at: iso(6, 12, 10, 0), kind: 'limit', amount: 170_000_000, balanceAfter: 470_000_000, note: 'افزایش سقف به دلیل سابقهٔ پرداخت منظم', actorId: 'u-fin' },
  { id: 'cr-3', companyId: 'c-ajsa', at: iso(10, 30, 16, 10), kind: 'usage', amount: 63_600_000, balanceAfter: 406_400_000, note: 'مصرف در سفارش MK-027', actorId: 'u-fin' },
  { id: 'cr-4', companyId: 'c-ajsa', at: iso(11, 20, 9, 0), kind: 'release', amount: 63_600_000, balanceAfter: 470_000_000, note: 'تسویه چک MK-027', actorId: 'u-fin' },
  { id: 'cr-5', companyId: 'c-ajsa', at: iso(12, 1, 11, 0), kind: 'usage', amount: 190_000_000, balanceAfter: 280_000_000, note: 'مصرف در سفارش MK-042', actorId: 'u-fin' },
  { id: 'cr-6', companyId: 'c-arman', at: iso(4, 11, 9, 0), kind: 'limit', amount: 260_000_000, balanceAfter: 260_000_000, note: 'اعتبار مصوب', actorId: 'u-fin' },
  { id: 'cr-7', companyId: 'c-arman', at: iso(11, 24, 10, 0), kind: 'usage', amount: 118_000_000, balanceAfter: 142_000_000, note: 'رزرو پیش‌فاکتور RFQ-104', actorId: 'u-sales' },
  { id: 'cr-8', companyId: 'c-parand', at: iso(8, 5, 9, 0), kind: 'limit', amount: 900_000_000, balanceAfter: 900_000_000, note: 'قرارداد چارچوب سالانه', actorId: 'u-admin' },
  { id: 'cr-9', companyId: 'c-parand', at: iso(11, 11, 14, 0), kind: 'usage', amount: 512_000_000, balanceAfter: 388_000_000, note: 'مصرف سفارش‌های فاز ۷', actorId: 'u-fin' },
  { id: 'cr-10', companyId: 'c-jonoub', at: iso(11, 8, 9, 0), kind: 'limit', amount: 90_000_000, balanceAfter: 90_000_000, note: 'اعتبار اولیه خرید اول', actorId: 'u-fin' },
  { id: 'cr-11', companyId: 'c-esfahan', at: iso(12, 4, 9, 30), kind: 'usage', amount: 305_000_000, balanceAfter: 215_000_000, note: 'رزرو سفارش MK-045', actorId: 'u-fin' },
  { id: 'cr-12', companyId: 'c-mashhad', at: iso(9, 1, 9, 0), kind: 'expiry', amount: -60_000_000, balanceAfter: 240_000_000, note: 'انقضای دورهٔ اعتبار قبل از تمدید', actorId: 'u-fin' }
];

/* ── Support tickets ────────────────────────────────────────────────── */

export const TICKETS: Ticket[] = [
  {
    id: 'TK-231', companyId: 'c-ajsa', ownerId: 'u-b1', subject: 'تغییر آدرس تحویل سفارش MK-042', category: 'delivery', priority: 'high',
    status: 'answered', orderId: 'MK-042', createdAt: iso(12, 2, 9, 10), updatedAt: iso(12, 2, 12, 40), assignedTo: 'u-sup', satisfaction: 5,
    messages: [
      { at: iso(12, 2, 9, 10), from: 'customer', authorId: 'u-b1', body: 'تحویل‌گیرنده در کارگاه جاده ساوجبلاغ تغییر کرده؛ لطفاً رسید بارگیری اصلاح شود.' },
      { at: iso(12, 2, 12, 40), from: 'staff', authorId: 'u-sup', body: 'آدرس و نام تحویل‌گیرنده اصلاح شد؛ رسید جدید به بارگیری ابلاغ شد.' }
    ]
  },
  {
    id: 'TK-234', companyId: 'c-arman', ownerId: 'u-b2', subject: 'سؤال فنی درباره فاصله جک در سقف ۲۸ سانتی‌متری', category: 'technical', priority: 'normal',
    status: 'open', createdAt: iso(12, 4, 15, 20), updatedAt: iso(12, 4, 15, 20), assignedTo: 'u-tech', satisfaction: null,
    messages: [{ at: iso(12, 4, 15, 20), from: 'customer', authorId: 'u-b2', body: 'ضخامت سقف ۲۸ سانتی‌متر است؛ آیا فاصله ۸۰ سانتی‌متر کافی است یا باید به ۶۰ تغییر کند؟' }]
  },
  {
    id: 'TK-228', companyId: 'c-jonoub', ownerId: 'u-b5', subject: 'لغو سفارش MK-036 و مرجوعی وجه', category: 'invoice', priority: 'high',
    status: 'pending', orderId: 'MK-036', createdAt: iso(11, 22, 10, 0), updatedAt: iso(11, 25, 14, 0), assignedTo: 'u-fin', satisfaction: 3,
    messages: [
      { at: iso(11, 22, 10, 0), from: 'customer', authorId: 'u-b5', body: 'سفارش به دلیل کسری موجودی لغو شد؛ وجه پیش‌پرداخت کی برگشت می‌کند؟' },
      { at: iso(11, 23, 11, 30), from: 'staff', authorId: 'u-fin', body: 'دستور پرداخت صادر شد؛ حداکثر سه روز کاری.' },
      { at: iso(11, 25, 14, 0), from: 'customer', authorId: 'u-b5', body: 'هنوز به حساب نرسیده است.' }
    ]
  },
  {
    id: 'TK-235', companyId: 'c-esfahan', ownerId: 'u-b4', subject: 'درخواست فاکتور رسمی با کد اقتصادی', category: 'invoice', priority: 'normal',
    status: 'open', orderId: 'MK-045', createdAt: iso(12, 5, 8, 30), updatedAt: iso(12, 5, 8, 30), assignedTo: '', satisfaction: null,
    messages: [{ at: iso(12, 5, 8, 30), from: 'customer', authorId: 'u-b4', body: 'برای پرونده مالیاتی نیاز به فاکتور رسمی با درج شناسه ملی داریم.' }]
  },
  {
    id: 'TK-220', companyId: 'c-parand', ownerId: 'u-b3', subject: 'هماهنگی بار سوم قرارداد چارچوب', category: 'other', priority: 'low',
    status: 'closed', createdAt: iso(11, 26, 9, 0), updatedAt: iso(11, 28, 16, 0), assignedTo: 'u-sales2', satisfaction: 5,
    messages: [
      { at: iso(11, 26, 9, 0), from: 'customer', authorId: 'u-b3', body: 'نوبت بعدی تحویل هفته آینده است.' },
      { at: iso(11, 28, 16, 0), from: 'staff', authorId: 'u-sales2', body: 'رزرو شد؛ برنامه بارگیری ارسال می‌گردد.' }
    ]
  }
];

/* ── Leads ──────────────────────────────────────────────────────────── */

export const LEADS: Lead[] = [
  { id: 'ld-1', createdAt: iso(12, 5, 7, 40), name: 'حمید رضایی', company: 'سازه پایدار البرز', phone: '۰۹۱۲۶۶۷۷۸۸۹', city: 'کرج', topic: 'قیمت جک سنگین', message: 'برای پروژه ۹ طبقه به ۴۰۰ عدد جک نیاز داریم.', source: 'contact', status: 'new', owner: '' },
  { id: 'ld-2', createdAt: iso(12, 4, 13, 10), name: 'فاطمه موسوی', company: 'بتون شهر', phone: '۰۹۱۹۸۸۷۷۶۶۵', city: 'تهران', topic: 'قالب دیوار', message: 'نمونه و کاتالوگ فنی می‌خواهیم.', source: 'landing', status: 'called', owner: 'u-sales' },
  { id: 'ld-3', createdAt: iso(12, 3, 11, 25), name: 'علی کریمی', company: 'ساختمان‌سازان شرق', phone: '۰۹۳۵۴۴۳۳۲۲۱', city: 'مشهد', topic: 'مناقصه', message: 'شرکت در مناقسه بلوک ۱۹.', source: 'callback', status: 'qualified', owner: 'u-sales2' },
  { id: 'ld-4', createdAt: iso(11, 29, 17, 5), name: 'مریم فتاحی', company: 'راه و ساختمان آریا', phone: '۰۹۱۱۲۲۳۳۴۴۵', city: 'قم', topic: 'داربست', message: 'داربست چکشی برای ۶۰۰ متر.', source: 'rfq', status: 'new', owner: '' },
  { id: 'ld-5', createdAt: iso(11, 25, 9, 45), name: 'سعید توکلی', company: 'پیمان‌کاران خلیج فارس', phone: '۰۹۱۷۳۳۲۲۱۱۰', city: 'بندرعباس', topic: 'ارسال', message: 'امکان ارسال به بندرعباس هست؟', source: 'contact', status: 'lost', owner: 'u-sup' }
];

/* ── Content ────────────────────────────────────────────────────────── */

export const GUIDES: GuideArticle[] = [
  {
    slug: 'select-ceiling-jack', title: 'چطور جک سقفی مناسب انتخاب کنیم', excerpt: 'سه متغیر تعیین‌کننده: ارتفاع خالص، بار مجاز و فاصله چیدمان.',
    category: 'select', readMinutes: 6, tags: ['جک سقفی', 'انتخاب', 'بار مجاز'], publishedAt: iso(10, 12), authorId: 'u-tech', status: 'published', views: 1_842,
    blocks: [
      { kind: 'p', text: 'انتخاب جک سقفی از سه پرسش شروع می‌شود: ارتفاع خالص طبقه چقدر است، بار اجرایی روی هر نقطه چند تن است، و فاصلهٔ چیدمان در نقشهٔ تکیه‌گاه چه تعیین شده است.' },
      { kind: 'h', text: 'ارتفاع خالص را با فاصلهٔ مجاز تنظیم بسنجید' },
      { kind: 'p', text: 'بازهٔ تنظیم هر مدل در برگهٔ فنی آمده است. اگر ارتفاع خالص نزدیک مرز پایین بازه باشد، پایهٔ جک در محدودهٔ بی‌ثبات قرار می‌گیرد و بهتر است مدل بلندتر انتخاب شود.' },
      { kind: 'list', items: ['جک سبک ۳ متری: ۲۰۵ تا ۳۰۰ سانتی‌متر، بار مجاز ۱٫۵ تن', 'جک سنگین ۴ متری: ۲۴۰ تا ۴۰۰ سانتی‌متر، بار مجاز ۲٫۵ تن', 'جک صلیبی ۳٫۵ متری: برای ارتفاع میانی با نیاز به پایداری جانبی'] },
      { kind: 'note', text: 'عدد نهایی و آرایش جک باید توسط مهندس مسئول پروژه تأیید شود. این متن راهنمای انتخاب است، نه محاسبهٔ سازه.' },
      { kind: 'table', head: ['مدل', 'بار مجاز', 'وزن', 'کاربرد'], rows: [['J-01', '۱٫۵ تن', '۸٫۴ کیلوگرم', 'سقف کوتاه و بار سبک'], ['J-02', '۲٫۵ تن', '۱۲٫۱ کیلوگرم', 'بار اجرایی سنگین'], ['J-03', '۲٫۰ تن', '۱۰٫۲ کیلوگرم', 'پایداری جانبی']] }
    ],
    faq: [
      { q: 'آیا می‌توان جک را بیش از بازهٔ مجاز کشید؟', a: 'خیر. خارج شدن از بازهٔ مجاز، سطح تماس پیچ تنظیم را کاهش می‌دهد و بار مجاز واقعى افت می‌کند.' },
      { q: 'تفاوت جک صلیبی و معمولی چیست؟', a: 'جک صلیبی بازوهای مهار مورب دارد و در ارتفاع میانی جابه‌جایی جانبی را محدود می‌کند.' }
    ]
  },
  {
    slug: 'jack-layout-estimate', title: 'محاسبهٔ سرانگشتی تعداد جک', excerpt: 'فرمول ساده برای برآورد اولیه پیش از استعلام رسمی.',
    category: 'calc', readMinutes: 5, tags: ['محاسبه', 'چیدمان', 'برآورد'], publishedAt: iso(11, 2), authorId: 'u-tech', status: 'published', views: 2_310,
    blocks: [
      { kind: 'p', text: 'برای یک برآورد اولیه، متراژ سقف را بر سطح مؤثر هر جک تقسیم کنید. اگر فاصلهٔ چیدمان ۸۰ سانتی‌متر باشد، هر جک حدود ۰٫۶۴ مترمربع را پوشش می‌دهد.' },
      { kind: 'list', items: ['تعداد در هر طبقه = متراژ سقف ÷ (فاصله بر حسب متر)²', 'تعداد کل = تعداد هر طبقه × تعداد طبقات', 'عدد نهایی به نزدیک‌ترین ده‌تای بالا گرد می‌شود'] },
      { kind: 'note', text: 'این عدد برای برآورد هزینه و زمان است؛ چیدمان نهایی با نقشهٔ تکیه‌گاه و بار طراحی تعیین می‌شود.' }
    ]
  },
  {
    slug: 'formwork-safety-checks', title: 'هفت کنترل ایمنی پیش از بتن‌ریزی', excerpt: 'چک‌لیستی که در کارگاه‌های بزرگ پیش از هر مرحله اجرا می‌شود.',
    category: 'safety', readMinutes: 7, tags: ['ایمنی', 'کنترل', 'بتن‌ریزی'], publishedAt: iso(9, 18), authorId: 'u-tech', status: 'published', views: 1_204,
    blocks: [
      { kind: 'list', items: ['قائمی بودن پایه‌ها با شاقول در دو راستا', 'بستن کامل مهره تنظیم تا آستانهٔ خودقفل', 'فاصلهٔ اتصالات از لبهٔ پنل', 'استفاده از کفشک روی عرشهٔ ناهموار', 'مهاربند قطری در هر پنجمین دهانه', 'بار مجاز عرشه در محل دپوی مصالح', 'مسیر دسترسی و نردبان داخل دهانه'] },
      { kind: 'note', text: 'هر مورد باز، بتن‌ریزی را متوقف می‌کند. مسئول اجرا امضا می‌کند و بایگانی می‌شود.' }
    ]
  },
  {
    slug: 'delivery-and-loading', title: 'بارگیری، حمل و تحویل در پروژه', excerpt: 'چطور زمان‌بندی تحویل را با دور کارگاه هماهنگ کنید.',
    category: 'logistics', readMinutes: 4, tags: ['حمل', 'بارگیری', 'تحویل'], publishedAt: iso(11, 20), authorId: 'u-ops', status: 'published', views: 780,
    blocks: [
      { kind: 'p', text: 'بار مسطحه برای حجم بالا و مسیر بین‌شهری اقتصادی‌تر است؛ بار چال برای تحویل مرحله‌ای و کارگاه‌های کوچک مناسب‌تر است.' },
      { kind: 'table', head: ['روش', 'ظرفیت تقریبی', 'مناسب برای'], rows: [['بار مسطحه', '۲۴ تن', 'جک و پروفیل'], ['بار چال', '۱۰ تن', 'تحویل مرحله‌ای'], ['ترانزیت مستقیم', '۲۸ تن', 'قرارداد چارچوب']] }
    ]
  },
  {
    slug: 'rfq-how-it-works', title: 'مسیر استعلام تا پیش‌فاکتور', excerpt: 'چه اطلاعاتی بفرستیم تا پاسخ فنی در کوتاه‌ترین زمان صادر شود.',
    category: 'select', readMinutes: 3, tags: ['استعلام', 'پیش‌فاکتور'], publishedAt: iso(12, 1), authorId: 'u-con', status: 'published', views: 410,
    blocks: [
      { kind: 'list', items: ['اطلاعات پروژه: نوع، مرحله، متراژ، تعداد طبقات', 'اقلام درخواستی با تعداد و نکته', 'تحویل: روش، زمان و نشانی', 'بررسی نهایی و ثبت'] },
      { kind: 'p', text: 'پاسخ فنی معمولاً در کمتر از یک شیفت کاری صادر می‌شود؛ میانگین پاسخ‌گویی ماه جاری ۶٫۲ ساعت است.' }
    ]
  },
  {
    slug: 'news-winter-stock', title: 'تکمیل موجودی انبار پرند برای فصل اجرا', excerpt: 'خط خبر داخلی: افزایش موجودی جک سنگین و کفشک.',
    category: 'news', readMinutes: 2, tags: ['موجودی', 'انبار'], publishedAt: iso(12, 3), authorId: 'u-con', status: 'draft', views: 0,
    blocks: [{ kind: 'p', text: 'موجودی جک سنگین ۴ متری و کفشک فلزی برای فصل اجرای زمستان تکمیل می‌شود؛ جزئیات پس از تأیید انبار منتشر می‌شود.' }]
  }
];

/* ── Platform plumbing ──────────────────────────────────────────────── */

export const NOTIFICATIONS: PlatformNotification[] = [
  { id: 'nt-1', userId: 'u-b1', kind: 'order', titleFa: 'سفارش MK-042 بارگیری شد', bodyFa: 'دو کامیون ساعت ۱۱ بارگیری شد؛ رسید در پنل.', at: iso(12, 3, 11, 5), read: false, link: '/app/orders/MK-042', tone: 'success' },
  { id: 'nt-2', userId: 'u-b1', kind: 'rfq', titleFa: 'استعلام RFQ-109 در بررسی فنی', bodyFa: 'مهندس زند فاصلهٔ چیدمان را تأیید کرد.', at: iso(12, 4, 16, 10), read: false, link: '/app/rfq/RFQ-109', tone: 'info' },
  { id: 'nt-3', userId: 'u-b1', kind: 'credit', titleFa: 'اعتبار پروژه به ۲۸۰ میلیون رسید', bodyFa: 'سقف ۴۷۰ میلیون؛ انقضا ۱۴۰۵-۱۰-۱۵.', at: iso(12, 1, 11, 2), read: true, link: '/app/credit', tone: 'warning' },
  { id: 'nt-4', userId: 'u-tech', kind: 'rfq', titleFa: 'سه استعلام نیازمند بررسی فنی', bodyFa: 'RFQ-115 هنوز کارشناس ندارد.', at: iso(12, 5, 8, 30), read: false, link: '/ops/rfq', tone: 'warning' },
  { id: 'nt-5', userId: 'u-wh', kind: 'stock', titleFa: 'کفشک فلزی زیر نقطهٔ سفارش', bodyFa: 'موجودی T-03 به ۹۰ عدد رسید؛ حداقل ۵۰۰.', at: iso(12, 4, 6, 20), read: false, link: '/ops/stock', tone: 'danger' },
  { id: 'nt-6', userId: 'u-fin', kind: 'invoice', titleFa: 'پیش‌فاکتور RFQ-104 در آستانهٔ انقضا', bodyFa: 'اعتبار تا ۱۲ دسامبر.', at: iso(12, 5, 9, 0), read: false, link: '/ops/finance', tone: 'warning' },
  { id: 'nt-7', userId: 'u-sales', kind: 'ticket', titleFa: 'تیکت فنی جدید از برج آرمان', bodyFa: 'TK-234 درباره فاصله جک در سقف ۲۸ سانتی‌متری.', at: iso(12, 4, 15, 20), read: false, link: '/ops/support', tone: 'info' }
];

export const AUDIT_LOGS: AuditLog[] = [
  { id: 'au-1', at: iso(12, 5, 10, 10), actorId: 'u-tech', action: 'order.confirm', entity: 'order', entityId: 'MK-045', detail: 'تأیید فنی و رزرو انبار' },
  { id: 'au-2', at: iso(12, 5, 9, 15), actorId: 'u-tech', action: 'order.confirm', entity: 'order', entityId: 'MK-046', detail: 'تأیید فنی' },
  { id: 'au-3', at: iso(12, 4, 16, 10), actorId: 'u-tech', action: 'rfq.review', entity: 'rfq', entityId: 'RFQ-109', detail: 'فاصله ۸۰ سانتی‌متر تأیید شد' },
  { id: 'au-4', at: iso(12, 4, 12, 0), actorId: 'u-b4', action: 'rfq.accept', entity: 'rfq', entityId: 'RFQ-112', detail: 'تبدیل به سفارش MK-045' },
  { id: 'au-5', at: iso(12, 3, 14, 40), actorId: 'u-ops', action: 'order.ship', entity: 'order', entityId: 'MK-042', detail: 'ارسال با کد رهگیری' },
  { id: 'au-6', at: iso(12, 2, 12, 40), actorId: 'u-sup', action: 'ticket.answer', entity: 'ticket', entityId: 'TK-231', detail: 'اصلاح آدرس تحویل' },
  { id: 'au-7', at: iso(11, 22, 9, 40), actorId: 'u-ops', action: 'order.cancel', entity: 'order', entityId: 'MK-036', detail: 'کسری موجودی' },
  { id: 'au-8', at: iso(12, 1, 11, 0), actorId: 'u-fin', action: 'credit.usage', entity: 'company', entityId: 'c-ajsa', detail: 'مصرف ۱۹۰ میلیون' }
];

export const AUTOMATION_LOGS: AutomationLog[] = [
  { id: 'al-1', at: iso(12, 5, 6, 0), workflow: 'RFQ triage', slug: 'rfq-triage', status: 'success', durationMs: 1_240, items: 3, detail: 'سه استعلام جدید طبقه‌بندی شد' },
  { id: 'al-2', at: iso(12, 5, 6, 5), workflow: 'Low stock alert', slug: 'stock-low-alert', status: 'success', durationMs: 860, items: 2, detail: 'T-03 و J-03 زیر نقطهٔ سفارش' },
  { id: 'al-3', at: iso(12, 5, 7, 0), workflow: 'Quote expiry reminder', slug: 'quote-expiry', status: 'failed', durationMs: 420, items: 1, detail: 'خطا در اتصال پیامک — تکرار خودکار' },
  { id: 'al-4', at: iso(12, 4, 22, 0), workflow: 'Daily operations digest', slug: 'daily-digest', status: 'success', durationMs: 3_100, items: 8, detail: 'خلاصهٔ روزانه برای مدیر عملیات' },
  { id: 'al-5', at: iso(12, 4, 18, 0), workflow: 'Order status notify', slug: 'order-status-notify', status: 'success', durationMs: 940, items: 5, detail: 'پنج اعلان وضعیت ارسال شد' },
  { id: 'al-6', at: iso(12, 4, 12, 0), workflow: 'Invoice issue', slug: 'invoice-issue', status: 'skipped', durationMs: 0, items: 0, detail: 'فاقد پیش‌فاکتور تأییدشده' }
];

export const AI_USAGE: AiUsageLog[] = [
  { id: 'ai-1', at: iso(12, 5, 9, 20), agent: 'rfq-triage', tokens: 1_240, latencyMs: 820, outcome: 'ok' },
  { id: 'ai-2', at: iso(12, 5, 8, 40), agent: 'spec-advisor', tokens: 2_180, latencyMs: 1_410, outcome: 'ok' },
  { id: 'ai-3', at: iso(12, 4, 17, 10), agent: 'quote-drafter', tokens: 3_050, latencyMs: 2_240, outcome: 'fallback' },
  { id: 'ai-4', at: iso(12, 4, 11, 5), agent: 'support-reply', tokens: 980, latencyMs: 640, outcome: 'ok' },
  { id: 'ai-5', at: iso(12, 3, 15, 30), agent: 'content-writer', tokens: 4_120, latencyMs: 3_180, outcome: 'error' }
];

export const KNOWLEDGE: KnowledgeDoc[] = [
  { id: 'kd-1', title: 'جدول بار مجاز جک‌های سقفی', body: 'بار مجاز J-01 برابر ۱٫۵ تن، J-02 برابر ۲٫۵ تن و J-03 برابر ۲٫۰ تن در بازهٔ تنظیم مجاز است. در ارتفاع نزدیک مرز بالا، بار مجاز ۱۰٪ کاهش می‌یابد.', tags: ['جک', 'بار مجاز'], updatedAt: iso(11, 30), source: 'برگهٔ فنی تولید', hits: 128 },
  { id: 'kd-2', title: 'قواعد تخفیف حجمی', body: 'تخفیف پلکانی: از ۱۰۰ عدد ۳٪، از ۳۰۰ عدد ۵٪، از ۵۰۰ عدد ۸٪. قرارداد چارچوب تا ۱۰٪ با تأیید مدیر عملیات.', tags: ['تخفیف', 'فروش'], updatedAt: iso(10, 20), source: 'آیین‌نامهٔ فروش', hits: 96 },
  { id: 'kd-3', title: 'شرایط حمل و بارگیری', body: 'بار مسطحه تا ۲۴ تن؛ بار چال تا ۱۰ تن؛ ارسال رایگان برای سفارش بالای بیست میلیون تومان در تهران و پرند.', tags: ['حمل'], updatedAt: iso(12, 1), source: 'عملیات', hits: 74 },
  { id: 'kd-4', title: 'اعتبار خرید و ریسک', body: 'سقف اعتبار بر اساس سابقهٔ پرداخت تعیین می‌شود. مصرف اعتباری در زمان ثبت سفارش رزرو و در زمان تسویه آزاد می‌شود.', tags: ['اعتبار', 'مالی'], updatedAt: iso(9, 14), source: 'مالی', hits: 52 }
];

export const AGENTS: AiAgent[] = [
  { id: 'rfq-triage', nameFa: 'دستیار طبقه‌بندی استعلام', nameEn: 'RFQ triage', purpose: 'تعیین اولویت و کارشناس مسئول هر استعلام', systemPrompt: 'تو دستیار طبقه‌بندی استعلام‌های مهار هستی. بر اساس مرحلهٔ پروژه، متراژ، تعداد اقلام و زمان تحویل، اولویت را تعیین و کارشناس مناسب را پیشنهاد بده.', model: 'local-rule', temperature: 0.2, tools: ['rfq.list', 'company.get'], active: true, promptVersion: 3, lastRunAt: iso(12, 5, 6, 0), runs: 412 },
  { id: 'spec-advisor', nameFa: 'مشاور انتخاب فنی', nameEn: 'Spec advisor', purpose: 'پیشنهاد مدل جک و قالب بر اساس ارتفاع و بار', systemPrompt: 'بر اساس ضخامت سقف، ارتفاع خالص و بار طراحی، مدل مناسب را با ذکر دلیل و محدودیت‌ها پیشنهاد بده. عدد نهایی را به تأیید مهندس بسپار.', model: 'local-rule', temperature: 0.3, tools: ['product.search', 'estimate.run'], active: true, promptVersion: 5, lastRunAt: iso(12, 5, 8, 40), runs: 1_204 },
  { id: 'quote-drafter', nameFa: 'پیش‌نویس پیش‌فاکتور', nameEn: 'Quote drafter', purpose: 'ساخت خطوط پیش‌فاکتور از اقلام استعلام', systemPrompt: 'از اقلام استعلام، خطوط پیش‌فاکتور با تخفیف حجمی و توضیح معتبر بساز. قیمت‌ها را از کاتالوگ بخوان و اختراع نکن.', model: 'local-rule', temperature: 0.1, tools: ['rfq.get', 'product.get', 'discount.rules'], active: true, promptVersion: 2, lastRunAt: iso(12, 4, 17, 10), runs: 268 },
  { id: 'support-reply', nameFa: 'پیش‌نویس پاسخ پشتیبانی', nameEn: 'Support reply', purpose: 'پیشنهاد پاسخ اول به تیکت‌ها', systemPrompt: 'بر اساس دانش داخلی، پاسخ کوتاه، محترمانه و قابل اقدام پیشنهاد بده؛ اگر پاسخ قطعی نیست، بگو چه اطلاعاتی لازم است.', model: 'local-rule', temperature: 0.4, tools: ['ticket.get', 'knowledge.search'], active: true, promptVersion: 4, lastRunAt: iso(12, 4, 11, 5), runs: 631 },
  { id: 'content-writer', nameFa: 'نویسندهٔ محتوای فنی', nameEn: 'Content writer', purpose: 'تولید پیش‌نویس راهنما از دادهٔ کاتالوگ', systemPrompt: 'راهنمای فارسی فنی با جمله‌های کوتاه و بدون ادعا مهندسی بنویس؛ در پایان یادداشت «تأیید نهایی با مهندس مسئول» بیاور.', model: 'local-rule', temperature: 0.6, tools: ['product.list', 'guide.list'], active: false, promptVersion: 1, lastRunAt: iso(12, 3, 15, 30), runs: 47 }
];

export const SETTINGS: PlatformSettings = {
  brandNameFa: 'مهار',
  brandNameEn: 'MAHAR',
  taglineFa: 'تجهیزات قالب‌بندی ساختمان',
  phone: '۰۲۱۹۱۰۰۲۲۰۰',
  email: 'sales@mahar.example',
  address: 'تهران، جاده ساوجبلاغ، کیلومتر ۲۲، شهرک صنعتی شمس‌آباد، بلوک ب۱۴',
  city: 'تهران',
  workingHours: 'شنبه تا چهارشنبه ۸ تا ۱۷ — پنجشنبه ۸ تا ۱۳',
  vatRate: VAT_RATE,
  freeShippingFrom: FREE_SHIPPING_FROM,
  shippingFlat: SHIPPING_FLAT,
  creditDefault: 90_000_000,
  quoteValidDays: 10,
  responseSlaHours: 8,
  minOrderAmount: 5_000_000,
  instagram: 'mahar.supply',
  linkedin: 'mahar-supply',
  taxId: '1400887722',
  maintenanceMode: false,
  announcementFa: 'ارسال رایگان برای سفارش‌های بالای ۲۰ میلیون تومان در تهران و پرند'
};

/** Monthly revenue and RFQ volume, used by the analytics charts. */
export const KPI_SERIES = [
  { month: '۱۴۰۴-۰۷', revenue: 1_240_000_000, rfqs: 28, orders: 19, delivered: 17 },
  { month: '۱۴۰۴-۰۸', revenue: 1_380_000_000, rfqs: 31, orders: 22, delivered: 21 },
  { month: '۱۴۰۴-۰۹', revenue: 1_610_000_000, rfqs: 35, orders: 26, delivered: 24 },
  { month: '۱۴۰۴-۱۰', revenue: 1_495_000_000, rfqs: 33, orders: 24, delivered: 23 },
  { month: '۱۴۰۴-۱۱', revenue: 1_870_000_000, rfqs: 41, orders: 31, delivered: 28 },
  { month: '۱۴۰۴-۱۲', revenue: 2_120_000_000, rfqs: 46, orders: 34, delivered: 30 }
];

export const FAMILY_SHARE = [
  { catId: 0, label: 'جک سقفی', value: 38 },
  { catId: 1, label: 'قالب بتن', value: 27 },
  { catId: 2, label: 'داربست', value: 16 },
  { catId: 3, label: 'سرجک و پایه', value: 11 },
  { catId: 4, label: 'اتصالات', value: 5 },
  { catId: 5, label: 'سولجر', value: 3 }
];

export function buildMaharDatabase(): MaharDatabase {
  return {
    users: USERS,
    companies: COMPANIES,
    categories: CATEGORIES,
    products: PRODUCTS,
    addresses: ADDRESSES,
    carts: { 'u-b1': [], 'u-b2': [{ code: 'F-01', qty: 24, addedAt: iso(12, 4, 12, 0), note: '' }], 'u-b3': [], 'u-b4': [], 'u-b5': [] },
    compare: { 'u-b1': ['J-01', 'J-02'], 'u-b2': [], 'u-b3': [], 'u-b4': [], 'u-b5': [] },
    favourites: { 'u-b1': ['J-02', 'B-03'], 'u-b2': ['F-01'], 'u-b3': [], 'u-b4': [], 'u-b5': [] },
    rfqs: RFQS,
    orders: ORDERS,
    invoices: INVOICES,
    creditEntries: CREDIT_ENTRIES,
    tickets: TICKETS,
    guides: GUIDES,
    leads: LEADS,
    notifications: NOTIFICATIONS,
    auditLogs: AUDIT_LOGS,
    automationLogs: AUTOMATION_LOGS,
    aiUsage: AI_USAGE,
    knowledge: KNOWLEDGE,
    agents: AGENTS,
    promptVersions: {
      'rfq-triage': [
        { version: 1, prompt: 'استعلام‌ها را دسته‌بندی کن.', at: iso(9, 2) },
        { version: 2, prompt: 'اولویت و کارشناس پیشنهاد بده.', at: iso(10, 12) },
        { version: 3, prompt: AGENTS[0].systemPrompt, at: iso(11, 18) }
      ]
    },
    theme: { mode: 'dark', updatedAt: iso(12, 1) },
    settings: SETTINGS,
    currentUserId: null
  };
}
