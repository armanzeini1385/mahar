/**
 * MAHAR product sheet — the public datasheet page.
 * Everything on the page is derived from the stored product record: the figure,
 * the spec table, the stock meter, the volume-discount ladder and the compatibility
 * list. Nothing is hard-coded per SKU.
 */
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Boxes,
  Check,
  ChevronLeft,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Gauge,
  Heart,
  Layers,
  Minus,
  Move3d,
  Percent,
  Plus,
  Ruler,
  Scale,
  Send,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Truck,
  Warehouse,
  Weight
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { ProductCard } from '@/components/product-card';
import { Badge, Button, EmptyState, ProgressRing, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { CATEGORIES, STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import {
  activeProducts,
  productByCode,
  stockState,
  volumeDiscountPct
} from '@/lib/mahar';
import type { Product } from '@/types/mahar';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';
import { downloadFile, toCsv } from '@/lib/utils';

/** Which families physically connect to the selected one — the assembly chain. */
const LINKED_CATS: Record<number, { ids: number[]; fa: string; en: string }> = {
  0: { ids: [3, 5, 4], fa: 'پایه و کفشک زیر جک، سولجر روی سر جک و پین اتصال', en: 'Base plate and shoe under the jack, soldier on the head, connection pins' },
  1: { ids: [4, 5, 3], fa: 'پین و گوه برای بستن پنل‌ها، سولجر پشت پنل، سرجک برای تراز', en: 'Pin & wedge to close panels, soldier behind them, levelers to set height' },
  2: { ids: [3, 4, 0], fa: 'پایه سه‌پایه زیر قاب، پین و مهاربند قطری، جک برای تکیه‌گاه میانی', en: 'Tripod base under the frame, pins and diagonal braces, jacks for mid supports' },
  3: { ids: [0, 2, 4], fa: 'زیرسری جک سقفی، پایهٔ اسکافلد و بولت مهار', en: 'Ceiling jack heads, scaffold bases and tie bolts' },
  4: { ids: [1, 2, 5], fa: 'محل مصرف اصلی: پنل قالب، قاب اسکافلد و سولجر', en: 'Used on: formwork panels, scaffold frames and soldiers' },
  5: { ids: [1, 3, 0], fa: 'پشت پنل قالب، روی سرجک و در سر جک سقفی', en: 'Behind formwork panels, on levelers and in jack heads' }
};

/** Selection notes per family — authored for the guide tab, keyed by category id. */
const SELECTION_NOTES: Record<number, { fa: string; en: string }[]> = {
  0: [
    { fa: 'ارتفاع خالص طبقه را با بازهٔ تنظیم مدل بسنجید؛ نزدیک به مرز پایین بازه، مدل بلندتر را انتخاب کنید.', en: 'Compare the clear floor height with the model’s adjustment range; near the lower bound, move up a size.' },
    { fa: 'بار وارد بر هر جک از فاصلهٔ چیدمان و بار ورق سقف محاسبه می‌شود، نه از وزن جک.', en: 'Load per jack comes from grid spacing and slab load, not from the jack’s own weight.' },
    { fa: 'برای دهانه‌های بلند، مهار جانبی یا مدل صلیبی لازم است.', en: 'Tall spans need lateral bracing or the cross-braced model.' }
  ],
  1: [
    { fa: 'سطح تماس را از ابعاد پنل و تعداد درز اجرایی حساب کنید؛ پنل بزرگ‌تر کار را سریع‌تر می‌کند.', en: 'Work the area from panel size and joint count — larger panels pour faster.' },
    { fa: 'ضخامت ورق و پوشش گالوانیزه، عمر قالب را در تکرار استفاده تعیین می‌کند.', en: 'Sheet thickness and galvanising decide how many reuses you get.' },
    { fa: 'برای مقطع غیراستاندارد، مسیر ساخت سفارشی و استعلام طول می‌کشد.', en: 'Non-standard sections go through the made-to-order and quotation path.' }
  ],
  2: [
    { fa: 'قاب‌بندی را از ارتفاع کار و فاصلهٔ تکیه‌گاه‌ها بچینید؛ مهاربند قطری را حذف نکنید.', en: 'Lay frames from working height and support spacing — keep the diagonal braces.' },
    { fa: 'نردبان دسترسی را داخل دهانهٔ مهارشده نصب کنید، نه روی لبهٔ پنل.', en: 'Fix the access ladder inside a braced bay, not on a panel edge.' }
  ],
  3: [
    { fa: 'محدودهٔ تنظیم سرجک باید پس از بتن‌ریزی باقی بماند، نه فقط پیش از آن.', en: 'The leveler must still have adjustment travel left after the pour, not only before.' },
    { fa: 'روی عرشهٔ ناهموار، کفشک را فراموش نکنید؛ بدون آن، تمرکز بار ایجاد می‌شود.', en: 'On an uneven deck always use a base shoe — without it the load concentrates.' }
  ],
  4: [
    { fa: 'اتصالات را با ضریب ۱٫۱ تا ۱٫۲ نسبت به تعداد تئوری سفارش دهید؛ در اجرا گم می‌شوند.', en: 'Order fittings at 1.1–1.2× the theoretical count — they go missing on site.' },
    { fa: 'طول بولت را بر اساس ضخامت دیوار انتخاب کنید، نه بر اساس ارتفاع پنل.', en: 'Pick bolt length from wall thickness, not panel height.' }
  ],
  5: [
    { fa: 'فاصلهٔ سولجر از فاصلهٔ جک و بار بتن تعیین می‌شود؛ در دیوارهای بلند، مقطع دوجداره.', en: 'Soldier spacing follows jack spacing and concrete load; for tall walls use the double-wall section.' },
    { fa: 'پشت‌بندها را برای تنظیم قائمی در نظر بگیرید، نه برای تحمل بار عمودی.', en: 'Treat back props as verticality control, not vertical load carriers.' }
  ]
};

/** Q&A authored per equipment family group, keyed by category id. */
const FAMILY_FAQ: Record<number, { q: string; a: string }[]> = {
  0: [
    { q: 'تفاوت جک سبک و سنگین در عمل چیست؟', a: 'در جک سنگین، لوله و صفحهٔ زیرسری ضخیم‌تر است و بار مجاز بالاتر می‌رود؛ در عوض وزن هر عدد بیشتر است و جابه‌جایی در کارگاه کندتر انجام می‌شود. اگر بار ورق و فاصلهٔ چیدمان، جک سبک را تأمین می‌کند، مدل سبک اقتصادی‌تر است.' },
    { q: 'آیا می‌توان جک را تا آخرین سانتی‌متر بازه کشید؟', a: 'خیر. در انتهای بازه، سطح تماس پیچ تنظیم کم می‌شود و رفتار ستون ناپایدار می‌گردد. پیشنهاد فنی این است که ارتفاع کاری حداقل ۲۰ سانتی‌متر داخل بازه باشد.' },
    { q: 'جک صلیبی چه زمانی لازم است؟', a: 'وقتی ارتفاع کار از حد معمول بیشتر است و مهاربند افقی در دسترس نیست، بازوهای صلیبی جابه‌جایی جانبی را می‌گیرند و نیازی به مهاربند اضافی کاهش می‌یابد.' }
  ],
  1: [
    { q: 'قالب مدولار چند بار قابل استفاده است؟', a: 'با نگهداری درست و تمیزکردن بعد از هر دور، پنل‌های گالوانیزه بسته به ضخامت ورق بین ۳۰ تا ۸۰ بار قابل استفاده‌اند. لبه‌ها و سوراخ‌های اتصال، زودترین نقطهٔ فرسایش هستند.' },
    { q: 'قالب ستون را می‌توان برای مقطع گرد سفارش داد؟', a: 'بله، در مسیر ساخت سفارشی. در استعلام، مقطع، ارتفاع و تعداد دور مورد نظر را بنویسید تا زمان ساخت و قیمت اعلام شود.' },
    { q: 'درز بتن‌ریزی کجا می‌افتد؟', a: 'درز بین دو پنل است. با انتخاب پنل بزرگ‌تر و چیدمان منظم، تعداد درز و زمان پرداخت سطح کم می‌شود.' }
  ],
  2: [
    { q: 'اسکافلد مثلثی با داربست چکشی چه فرقی دارد؟', a: 'قاب مثلثی با مهاربند جوشی ساخته می‌شود و برای ایستگاهی با ارتفاع ثابت سریع چیده می‌شود. سیستم چکشی انعطاف بیشتری در محل اتصال تیرها دارد و برای قالب‌بندی سقف مناسب‌تر است.' },
    { q: 'هر چند دهانه یک مهاربند قطری لازم است؟', a: 'کنترل معمول کارگاه این است که در هر پنجمین دهانه مهاربند قطری بسته شود و در گوشه‌ها حتماً اجرا گردد.' },
    { q: 'امکان اجاره وجود دارد؟', a: 'این صفحه برای فروش است. برای اجارهٔ کوتاه‌مدت، در متن استعلام بنویسید تا کارشناس فروش شرایط را بررسی کند.' }
  ],
  3: [
    { q: 'سرجک و جک سقفی چه تفاوتی دارند؟', a: 'جک سقفی ستون قائم باربر است؛ سرجک برای تنظیم ریز ارتفاع روی تیر یا سر ستون به کار می‌رود و جایگزین باربر جک نیست.' },
    { q: 'کفشک چه زمانی لازم است؟', a: 'هر جا سطح زیر، عرشهٔ ناهموار یا شالودهٔ سست باشد، کفشک بار را پخش می‌کند و از فرورفتن پایه جلوگیری می‌کند.' },
    { q: 'پایه سه‌پایه برای چه کاری است؟', a: 'برای تراز اولیه پیش از بتن‌ریزی، به‌ویژه در محل‌هایی که سطح دقیق نیست و نیاز به تنظیم سه‌نقطه‌ای وجود دارد.' }
  ],
  4: [
    { q: 'پین و گوه در چه بسته‌بندی ارسال می‌شود؟', a: 'به صورت کارتن‌های چندصد دست تحویل می‌شود؛ در استعلام، تعداد کل و نحوهٔ تفکیک بسته‌ها را ذکر کنید.' },
    { q: 'بولت خروسکی قابل شست‌وشو و استفادهٔ مجدد است؟', a: 'بله. با تمیزکردن رزوه پس از هر دور، بولت و مهره چند بار قابل استفاده است. رزوهٔ آسیب‌دیده باید از چرخه خارج شود.' },
    { q: 'چرا اتصالات را جدا از قالب سفارش می‌دهند؟', a: 'چون مصرف آن‌ها در اجرا بیشتر از تعداد تئوری است و موجودی اضافه، توقف کار را جلو می‌گیرد.' }
  ],
  5: [
    { q: 'سولجر چه نقشی دارد؟', a: 'فشار بتن را روی پنل پخش می‌کند و بار را به تکیه‌گاه منتقل می‌کند. مقطع و فاصلهٔ آن باید با ارتفاع بتن و سرعت بتن‌ریزی هماهنگ باشد.' },
    { q: 'پروفیل دوجداره چه زمانی به صرفه است؟', a: 'در دیوارهای بلند و فشار بتن بالاتر، مقاومت خم بیشتر باعث می‌شود تعداد سولجر در هر متر کم شود؛ در این حالت، هزینهٔ کل معمولاً به نفع مقطع دوجداره است.' },
    { q: 'پشت‌بند قابل تنظیم ساخت سفارشی است؟', a: 'بله. طول بازهٔ تنظیم بر اساس نقشهٔ پروژه تعیین می‌شود و زمان ساخت در استعلام اعلام می‌گردد.' }
  ]
};

const FIGURE_VIEWS = [
  { angle: 0, fa: 'نمای روبرو', en: 'Front' },
  { angle: 7, fa: 'نمای مورب', en: 'Isometric' },
  { angle: -7, fa: 'نمای کج', en: 'Offset' }
];

export default function ProductDetail() {
  const { code } = useParams<{ code: string }>();
  const bi = useBi();
  const db = useMahar();
  const product = useMemo(() => {
    const exact = code ? productByCode(db, code) : undefined;
    if (exact) return exact;
    const wanted = code?.trim().toLowerCase();
    return wanted ? db.products.find((p) => p.code.toLowerCase() === wanted) : undefined;
  }, [db, code]);

  if (!product || !product.active) {
    return (
      <div className="min-h-screen bg-ink-900 text-white">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <EmptyState
            icon={<Boxes size={24} />}
            title={bi('این محصول در کاتالوگ نیست', 'This item is not in the catalog')}
            description={bi(
              `کد ${code ?? '—'} پیدا نشد یا از فهرست فعال خارج شده است. ممکن است قلم در دستهٔ ساخت سفارشی باشد؛ آن را در استعلام بنویسید تا پاسخ فنی بگیرید.`,
              `Code ${code ?? '—'} was not found or is no longer listed. It may be a made-to-order line — describe it in an RFQ for a technical answer.`
            )}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/catalog">
                  <Button size="sm">
                    <ArrowLeft size={14} /> {bi('بازگشت به کاتالوگ', 'Back to catalog')}
                  </Button>
                </Link>
                <Link to={`/rfq${code ? `?codes=${code}` : ''}`}>
                  <Button size="sm" variant="outline">
                    <ClipboardList size={14} /> {bi('ثبت استعلام', 'Request a quote')}
                  </Button>
                </Link>
              </div>
            }
          />
          <div className="mt-8">
            <p className="eyebrow mb-3 text-white/30">{bi('پیشنهاد مهار', 'MAHAR picks')}</p>
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {activeProducts(db)
                .filter((p) => p.featured)
                .slice(0, 3)
                .map((p) => (
                  <ProductCard key={p.code} product={p} compact />
                ))}
            </div>
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />
      <ProductSheet key={product.code} product={product} />
      <PublicFooter />
    </div>
  );
}

function ProductSheet({ product }: { product: Product }) {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const addToCart = useMahar((s) => s.addToCart);
  const toggleCompare = useMahar((s) => s.toggleCompare);
  const toggleFavourite = useMahar((s) => s.toggleFavourite);

  const [qty, setQty] = useState(product.moq);
  const [angle, setAngle] = useState(0);
  const [tab, setTab] = useState('specs');

  const category = CATEGORIES.find((c) => c.id === product.catId);
  const quoteOnly = product.price === 0;
  const stock = stockState(product);
  const free = Math.max(0, product.stockQty - product.reservedQty);
  const coverage = product.minStock > 0 ? Math.min(100, Math.round((free / product.minStock) * 100)) : product.stockQty > 0 ? 100 : 0;
  const stockFill = product.stockQty > 0 ? Math.min(100, Math.round((free / product.stockQty) * 100)) : 0;

  const userId = db.currentUserId;
  const isFav = userId ? (db.favourites[userId] ?? []).includes(product.code) : false;
  const inCompare = userId ? (db.compare[userId] ?? []).includes(product.code) : false;

  const discountPct = volumeDiscountPct(qty);
  const unitNet = Math.round(product.price * (1 - discountPct / 100));
  const lineValue = unitNet * qty;

  const nextTier = useMemo(() => {
    for (let n = qty + 1; n <= 2000; n += 1) {
      if (volumeDiscountPct(n) > discountPct) return n;
    }
    return null;
  }, [qty, discountPct]);

  const tiers = useMemo(() => {
    const out: { qty: number; pct: number }[] = [];
    for (let n = 1; n <= 2000; n += 1) {
      const pct = volumeDiscountPct(n);
      const last = out[out.length - 1];
      if (pct > 0 && (!last || last.pct !== pct)) out.push({ qty: n, pct });
    }
    return out;
  }, []);

  const siblings = useMemo(
    () => activeProducts(db).filter((p) => p.catId === product.catId && p.code !== product.code),
    [db, product]
  );

  const compatible = useMemo(() => {
    const links = LINKED_CATS[product.catId];
    const pool = activeProducts(db);
    const sameFamily = pool.filter((p) => p.family === product.family && p.code !== product.code);
    const linked = (links?.ids ?? []).flatMap((id) => pool.filter((p) => p.catId === id).slice(0, 2));
    const seen = new Set<string>();
    return [...sameFamily, ...linked].filter((p) => (seen.has(p.code) ? false : (seen.add(p.code), true))).slice(0, 6);
  }, [db, product]);

  const guides = useMemo(() => {
    const cats = (
      {
        0: ['select', 'calc', 'safety'],
        1: ['select', 'safety', 'logistics'],
        2: ['safety', 'logistics', 'calc'],
        3: ['select', 'safety'],
        4: ['safety', 'logistics'],
        5: ['select', 'calc']
      } as Record<number, string[]>
    )[product.catId] ?? ['select'];
    const tagHit = (tag: string) => product.tags.includes(tag) || product.family.includes(tag) || (category?.nameFa ?? '').includes(tag);
    return db.guides
      .filter((g) => g.status === 'published')
      .filter((g) => cats.includes(g.category) || g.tags.some(tagHit))
      .slice(0, 3);
  }, [db, product, category]);

  const faq = useMemo(() => {
    const base = (FAMILY_FAQ[product.catId] ?? []).map((item) => ({ q: item.q, a: item.a }));
    const dynamic: { q: string; a: string }[] = [
      {
        q: bi('این قلم چند روز کاری بعد تحویل می‌شود؟', 'How soon does this line arrive?'),
        a: bi(
          `زمان آماده‌سازی ${formatNumber(product.leadDays, locale)} روز کاری از تأیید سفارش است و محل تأمین، ${product.warehouse} می‌باشد. برای تحویل مرحله‌ای، در متن استعلام تاریخ‌ها را بنویسید.`,
          `Lead time is ${product.leadDays} workdays from order confirmation, supplied from ${product.warehouse}. For staged delivery, list the dates in the RFQ.`
        )
      },
      {
        q: bi('حداقل سفارش و تخفیف حجمی چطور حساب می‌شود؟', 'How do MOQ and volume discount work?'),
        a: quoteOnly
          ? bi(
              `حداقل سفارش ${formatNumber(product.moq, locale)} ${product.unit} است. چون این قلم استعلامی است، قیمت و پلهٔ تخفیف در پیش‌فاکتور اعلام می‌شود؛ در خریدهای حجمی، کارشناس فروش تخفیف را روی همان پیش‌فاکتور می‌نشاند.`,
              `MOQ is ${product.moq} ${product.unit}. Because this line is quoted, price and discount tiers arrive in the proforma; volume orders get the discount applied there.`
            )
          : bi(
              `حداقل سفارش ${formatNumber(product.moq, locale)} ${product.unit} است. تخفیف حجمی از ${formatNumber(tiers[0]?.qty ?? 0, locale)} عدد فعال می‌شود و در همین صفحه روی قیمت واحد اعمال می‌گردد. سقف پله‌ها ${formatNumber(tiers[tiers.length - 1]?.pct ?? 0, locale)}٪ است.`,
              `MOQ is ${product.moq} ${product.unit}. Volume discount starts at ${tiers[0]?.qty ?? 0} units and is already applied to the unit price here; the top tier is ${tiers[tiers.length - 1]?.pct ?? 0}%.`
            )
      },
      {
        q: bi('آیا می‌توان این مدل را با تجهیزات دیگر پروژه ترکیب کرد؟', 'Can this model be mixed with other equipment?'),
        a: bi(
          `بله. بخش «سازگاری» همان صفحه، اقلام هم‌خانواده و متعلقات متصل را نشان می‌دهد: ${(LINKED_CATS[product.catId]?.ids ?? []).map((id) => CATEGORIES.find((c) => c.id === id)?.nameFa ?? '').filter(Boolean).join('، ') || 'متعلقات'}؛ اگر ترکیب خاص مدنظرتان است، در استعلام قید کنید تا بررسی فنی شود.`,
          `Yes — the compatibility block lists same-family models and connected accessories. Mention any specific combination in the RFQ for a technical check.`
        )
      }
    ];
    return [...base, ...dynamic];
  }, [bi, locale, product, quoteOnly, tiers]);

  const similar = siblings.slice(0, 4);

  const downloadDatasheet = () => {
    const rows: (string | number)[][] = [
      ['MAHAR / datasheet', product.code],
      ['محصول / Product', `${product.nameFa} | ${product.nameEn}`],
      ['خانواده / Family', product.family],
      ['وضعیت / Status', STATUS_LABEL[product.status] ?? product.status],
      ['قیمت / Price', quoteOnly ? 'on request' : product.price],
      ['واحد / Unit', product.unit],
      ['حداقل سفارش / MOQ', product.moq],
      ['زمان آماده‌سازی (روز کاری)', product.leadDays],
      ['بار مجاز (تن)', product.loadTons],
      ['حداکثر ارتفاع (سانتی‌متر)', product.maxHeightCm],
      ['وزن واحد (کیلوگرم)', product.weightKg],
      ['انبار / Warehouse', product.warehouse],
      ['موجودی / موجود آزاد', `${product.stockQty} / ${free}`],
      ['نقطه سفارش / Reorder point', product.minStock],
      ...product.specs.map((s) => ['مشخصه / Spec', `${s.label}: ${s.value}`] as (string | number)[])
    ];
    downloadFile(`${product.code}-mahar-datasheet.csv`, toCsv(rows), 'text/csv');
    toast(bi('برگهٔ فنی دانلود شد', 'Datasheet downloaded'), 'success');
  };

  const requireAccount = () => {
    if (!userId) {
      toast(bi('برای افزودن به سبد وارد حساب شوید', 'Sign in to use the cart'), 'error');
      return true;
    }
    return false;
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      {/* breadcrumbs */}
      <nav className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-white/40" aria-label={bi('مسیر', 'Breadcrumb')}>
        <Link to="/" className="transition hover:text-primary">
          {bi('خانه', 'Home')}
        </Link>
        <ChevronLeft size={12} className="text-white/20" />
        <Link to="/catalog" className="transition hover:text-primary">
          {bi('کاتالوگ', 'Catalog')}
        </Link>
        <ChevronLeft size={12} className="text-white/20" />
        <Link to={`/catalog?cat=${product.catId}`} className="transition hover:text-primary">
          {category?.nameFa ?? bi('خانواده', 'Family')}
        </Link>
        <ChevronLeft size={12} className="text-white/20" />
        <span className="font-mono text-primary/80">{product.code}</span>
      </nav>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-8">
        {/* ── figure column ── */}
        <div className="min-w-0">
          <div className="surface overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-ink-950/40 px-4 py-2.5">
              <span className="font-mono text-[10.5px] tracking-widest text-white/45">
                {category?.code ?? 'ITEM'} / {product.code}
              </span>
              <div className="flex items-center gap-1.5">
                {FIGURE_VIEWS.map((v) => (
                  <button
                    key={v.fa}
                    onClick={() => setAngle(v.angle)}
                    aria-pressed={angle === v.angle}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-[10px] font-semibold transition',
                      angle === v.angle
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-white/10 bg-white/[0.03] text-white/40 hover:text-white'
                    )}
                  >
                    {bi(v.fa, v.en)}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative bg-ink-950/25">
              <div className="grid-bg pointer-events-none absolute inset-0 opacity-40" />
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(65%_55%_at_50%_20%,rgb(var(--primary)/0.10),transparent_72%)]" />
              <div className="relative p-3 sm:p-5">
                <MaharArt code={product.code} kind={product.art} angle={angle} className="mx-auto max-w-xl" />
              </div>
              <div className="absolute start-4 top-4 flex flex-col items-start gap-1.5">
                <Badge tone={STATUS_TONE[product.status] ?? 'neutral'}>
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      stock.tone === 'ok' ? 'bg-success' : stock.tone === 'warn' ? 'bg-warning' : 'bg-danger'
                    )}
                  />
                  {STATUS_LABEL[product.status]}
                </Badge>
                {product.featured ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-ink-950/70 px-2 py-0.5 text-[10px] font-semibold text-primary">
                    <BadgeCheck size={11} /> {bi('پرمصرف', 'Fast mover')}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-white/[0.07] border-t border-white/[0.07] text-center sm:grid-cols-4">
              {[
                { k: bi('بار مجاز', 'Load'), v: product.loadTons, s: bi('تن', 't') },
                { k: bi('حداکثر ارتفاع', 'Max height'), v: product.maxHeightCm, s: bi('سانتی‌متر', 'cm') },
                { k: bi('وزن واحد', 'Unit weight'), v: product.weightKg, s: bi('کیلوگرم', 'kg') },
                { k: bi('آماده‌سازی', 'Lead time'), v: formatNumber(product.leadDays, locale), s: bi('روز کاری', 'workdays') }
              ].map((cell) => (
                <div key={cell.k} className="px-2 py-3.5">
                  <p className="text-[10px] text-white/35">{cell.k}</p>
                  <p className="display-num mt-1 text-[15px] font-extrabold">{cell.v}</p>
                  <p className="text-[9.5px] text-white/25">{cell.s}</p>
                </div>
              ))}
            </div>
          </div>

          {/* related family figures */}
          <div className="mt-3.5">
            <div className="mb-2 flex items-center justify-between">
              <p className="eyebrow text-white/30">{bi('مدل‌های هم‌خانواده', 'Same-family figures')}</p>
              <Link to={`/catalog?cat=${product.catId}`} className="text-[11px] font-semibold text-primary hover:underline">
                {bi('همهٔ خانواده', 'Whole family')} ←
              </Link>
            </div>
            {siblings.length ? (
              <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                <div className="w-32 shrink-0">
                  <div className="surface-soft overflow-hidden p-1.5">
                    <MaharArt code={product.code} kind={product.art} showLabels={false} angle={angle} />
                  </div>
                  <p className="mt-1.5 truncate text-center font-mono text-[10px] text-primary">{product.code}</p>
                </div>
                {siblings.slice(0, 4).map((p) => (
                  <Link key={p.code} to={`/product/${p.code}`} className="group w-32 shrink-0">
                    <div className="surface-soft overflow-hidden p-1.5 transition group-hover:border-primary/40">
                      <MaharArt code={p.code} kind={p.art} showLabels={false} className="opacity-70 transition group-hover:opacity-100" />
                    </div>
                    <p className="mt-1.5 truncate text-center font-mono text-[10px] text-white/45 transition group-hover:text-primary">{p.code}</p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="surface-soft px-4 py-3 text-[11.5px] text-white/40">
                {bi('این خانواده فعلاً یک مدل فعال دارد.', 'This family currently lists a single model.')}
              </p>
            )}
          </div>

          {/* spec table */}
          <div className="surface mt-3.5 p-0">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
              <h2 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                <Ruler size={15} className="text-primary" /> {bi('جدول مشخصات فنی', 'Technical specification table')}
              </h2>
              <span className="font-mono text-[10px] text-white/30">FIG. {product.code} · ۱:۲۰</span>
            </div>
            <dl className="divide-y divide-white/[0.06]">
              {product.specs.map((s) => (
                <div key={s.label} className="flex items-start justify-between gap-4 px-4 py-2.5">
                  <dt className="text-[12px] text-white/45">{s.label}</dt>
                  <dd className="display-num text-end text-[12.5px] font-bold">{s.value}</dd>
                </div>
              ))}
              <div className="flex items-start justify-between gap-4 px-4 py-2.5">
                <dt className="text-[12px] text-white/45">{bi('واحد فروش', 'Sales unit')}</dt>
                <dd className="text-end text-[12.5px] font-bold">{product.unit}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 px-4 py-2.5">
                <dt className="text-[12px] text-white/45">{bi('بروزرسانی برگه', 'Sheet updated')}</dt>
                <dd className="text-end text-[12.5px] font-bold">{formatDate(product.updatedAt, locale)}</dd>
              </div>
            </dl>
          </div>

          {/* datasheet panel */}
          <div className="surface mt-3.5 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                  <FileText size={15} className="text-primary" /> {bi('برگهٔ فنی قابل حمل', 'Portable datasheet')}
                </h2>
                <p className="mt-1.5 max-w-md text-[11.5px] leading-6 text-white/45">
                  {bi(
                    'همهٔ اعداد این صفحه در یک فایل منظم؛ برای ضمیمه کردن به صورت‌جلسهٔ کارگاه یا درخواست مناقصه.',
                    'Every figure on this page in one tidy file — attach it to a site minutes sheet or a tender request.'
                  )}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={downloadDatasheet}>
                <Download size={14} /> {bi('دریافت فایل', 'Download')}
              </Button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { k: bi('تعداد مشخصه', 'Spec lines'), v: formatNumber(product.specs.length, locale) },
                { k: bi('برچسب', 'Tags'), v: formatNumber(product.tags.length, locale) },
                { k: bi('انبار', 'Depot'), v: product.warehouse.includes('—') ? product.warehouse.split('—')[1].trim() : product.warehouse },
                { k: bi('وضعیت', 'Status'), v: STATUS_LABEL[product.status] }
              ].map((cell) => (
                <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
                  <p className="text-[10px] text-white/35">{cell.k}</p>
                  <p className="mt-0.5 truncate text-[12px] font-bold">{cell.v}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── buying column ── */}
        <div className="min-w-0">
          <div className="lg:sticky lg:top-20">
            <div className="surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/10 px-2.5 py-1 font-mono text-[11px] font-bold text-primary">
                  {product.code}
                </span>
                <span className="chip">
                  <Layers size={12} className="text-steel" /> {product.family}
                </span>
                <Badge tone={STATUS_TONE[product.status] ?? 'neutral'}>{STATUS_LABEL[product.status]}</Badge>
              </div>

              <h1 className="mt-3 text-2xl font-extrabold leading-9 tracking-tight sm:text-[1.7rem]">{product.nameFa}</h1>
              <p className="mt-1 text-[12px] font-medium text-white/35" dir="ltr">
                {product.nameEn}
              </p>
              <p className="mt-3 text-[13px] leading-7 text-white/55">{product.blurb}</p>

              {/* price */}
              <div className="mt-4 rounded-3xl border border-white/[0.07] bg-ink-950/40 p-4">
                {quoteOnly ? (
                  <>
                    <p className="text-[11px] text-white/40">{bi('قیمت این قلم اعلامی نیست', 'This line has no published price')}</p>
                    <p className="mt-1.5 text-[1.55rem] font-black leading-tight text-primary">{bi('قیمت استعلامی', 'Price on request')}</p>
                    <p className="mt-1.5 text-[11.5px] leading-6 text-white/45">
                      {bi(
                        'قیمت بر اساس مقطع، تعداد و زمان ساخت در پیش‌فاکتور می‌آید. مشخصات پروژه را در استعلام بنویسید.',
                        'Price follows section, quantity and build time, and arrives in the proforma. Put the project details in the RFQ.'
                      )}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link to={`/rfq?codes=${product.code}`}>
                        <Button size="sm">
                          <Send size={14} /> {bi('ارسال به استعلام', 'Send to RFQ')}
                        </Button>
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (requireAccount()) return;
                          addToCart(product.code, qty);
                          toast(bi('برای پیگیری به سبد اضافه شد', 'Added to the cart for tracking'), 'success');
                        }}
                      >
                        <ShoppingCart size={14} /> {bi('افزودن به سبد', 'Add to cart')}
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-white/40">{bi('قیمت هر', 'Price per')} {product.unit}</p>
                        <p className="display-num mt-1 text-[1.75rem] font-black leading-none">
                          {formatCurrency(unitNet, locale)}
                        </p>
                        {discountPct > 0 ? (
                          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-white/40">
                            <span className="display-num text-white/30 line-through">{formatCurrency(product.price, locale)}</span>
                            <Badge tone="primary">
                              <Percent size={11} /> {formatNumber(discountPct, locale)}٪ {bi('تخفیف حجمی', 'volume discount')}
                            </Badge>
                          </p>
                        ) : null}
                      </div>
                      <div className="text-end">
                        <p className="text-[10.5px] text-white/35">{bi('جمع این تعداد', 'This quantity')}</p>
                        <p className="display-num text-[15px] font-extrabold text-primary">{formatCurrency(lineValue, locale)}</p>
                      </div>
                    </div>
                    <p className="mt-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[11px] leading-6 text-white/45">
                      {discountPct > 0
                        ? bi(
                            `در تعداد ${formatNumber(qty, locale)} ${product.unit}، پلهٔ ${formatNumber(discountPct, locale)}٪ فعال است.`,
                            `At ${qty} ${product.unit}, the ${discountPct}% tier is active.`
                          )
                        : nextTier
                          ? bi(
                              `با ${formatNumber(nextTier, locale)} ${product.unit} خرید، پلهٔ بعدی تخفیف حجمی فعال می‌شود.`,
                              `Reach ${nextTier} ${product.unit} to unlock the next volume tier.`
                            )
                          : bi('این تعداد در محدودهٔ قیمت پایه است.', 'This quantity sits at the base price.')}
                    </p>
                    {tiers.length ? (
                      <div className="mt-3">
                        <p className="text-[10.5px] text-white/35">{bi('پله‌های تخفیف حجمی', 'Volume discount tiers')}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {tiers.map((t) => (
                            <button
                              key={t.qty}
                              onClick={() => setQty(Math.max(product.moq, t.qty))}
                              className={cn(
                                'rounded-xl border px-2.5 py-1 text-[10.5px] font-semibold transition',
                                discountPct === t.pct
                                  ? 'border-primary/40 bg-primary/10 text-primary'
                                  : 'border-white/10 bg-white/[0.03] text-white/45 hover:text-white'
                              )}
                            >
                              {bi(`از ${formatNumber(t.qty, locale)}`, `from ${t.qty}`)} · {formatNumber(t.pct, locale)}٪
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>

              {/* quantity */}
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <span className="label !mb-0">{bi('تعداد سفارش', 'Order quantity')}</span>
                  <span className="text-[10.5px] text-white/35">
                    {bi('حداقل', 'MOQ')} <span className="display-num font-bold text-white/60">{formatNumber(product.moq, locale)}</span> {product.unit}
                  </span>
                </div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-stretch">
                  <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-2xl border border-white/10 bg-ink-850/80">
                    <button
                      onClick={() => setQty((v) => Math.max(product.moq, v - stepFor(product.moq)))}
                      disabled={qty <= product.moq}
                      className="inline-flex size-11 shrink-0 items-center justify-center text-white/55 transition hover:text-white disabled:opacity-30"
                      aria-label={bi('کاهش', 'Decrease')}
                    >
                      <Minus size={15} />
                    </button>
                    <input
                      type="number"
                      value={qty}
                      min={product.moq}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        setQty(Number.isFinite(n) ? Math.max(product.moq, Math.round(n)) : product.moq);
                      }}
                      className="input display-num min-w-0 flex-1 !rounded-none !border-0 !bg-transparent text-center text-[15px] font-extrabold focus:!ring-0"
                      aria-label={bi('تعداد', 'Quantity')}
                    />
                    <button
                      onClick={() => setQty((v) => v + stepFor(product.moq))}
                      className="inline-flex size-11 shrink-0 items-center justify-center text-white/55 transition hover:text-white"
                      aria-label={bi('افزایش', 'Increase')}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <Button
                    className="w-full shrink-0 sm:w-auto"
                    onClick={() => {
                      if (requireAccount()) return;
                      addToCart(product.code, qty);
                      toast(
                        bi(
                          `${product.nameFa} — ${formatNumber(qty, locale)} ${product.unit} به سبد اضافه شد`,
                          `Added ${qty} ${product.unit} to the cart`
                        ),
                        'success'
                      );
                    }}
                  >
                    <ShoppingCart size={16} /> {bi('افزودن به سبد', 'Add to cart')}
                  </Button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[1, 2, 5].map((m) => (
                    <button
                      key={m}
                      onClick={() => setQty(product.moq * m)}
                      className={cn(
                        'rounded-xl border px-2.5 py-1 text-[10.5px] font-semibold transition',
                        qty === product.moq * m
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-white/10 bg-white/[0.03] text-white/45 hover:text-white'
                      )}
                    >
                      {formatNumber(product.moq * m, locale)} {product.unit}
                    </button>
                  ))}
                </div>
              </div>

              {/* actions */}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (requireAccount()) return;
                    toggleFavourite(product.code);
                    toast(
                      isFav ? bi('از علاقه‌مندی‌ها حذف شد', 'Removed from saved') : bi('به علاقه‌مندی‌ها اضافه شد', 'Saved to favourites'),
                      'info'
                    );
                  }}
                  className={cn(isFav && 'border-primary/40 text-primary')}
                >
                  <Heart size={14} className={isFav ? 'fill-current' : undefined} />
                  {isFav ? bi('ذخیره شد', 'Saved') : bi('علاقه‌مندی', 'Save')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (requireAccount()) return;
                    const r = toggleCompare(product.code);
                    if (r === 'full') toast(bi('حداکثر ۳ مدل قابل مقایسه است', 'Comparison holds three models'), 'error');
                    else toast(r === 'added' ? bi('به مقایسه اضافه شد', 'Added to comparison') : bi('از مقایسه حذف شد', 'Removed from comparison'), 'info');
                  }}
                  className={cn(inCompare && 'border-primary/40 text-primary')}
                >
                  <Scale size={14} /> {inCompare ? bi('در مقایسه', 'In compare') : bi('افزودن به مقایسه', 'Compare')}
                </Button>
                <Link to={`/rfq?codes=${product.code}`} className="flex-1">
                  <Button variant="steel" size="sm" className="w-full">
                    <ClipboardList size={14} /> {bi('استعلام این قلم', 'Quote this line')}
                  </Button>
                </Link>
              </div>

              {!userId ? (
                <p className="mt-3 flex items-start gap-2 rounded-2xl border border-warning/20 bg-warning/[0.06] px-3 py-2.5 text-[11px] leading-6 text-warning/80">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0" />
                  {bi(
                    'برای سبد، مقایسه و استعلام وارد حساب خریدار شوید؛ مشاهدهٔ کاتالوگ نیاز به حساب ندارد.',
                    'Sign in to use the cart, comparison and RFQ — browsing the catalog needs no account.'
                  )}{' '}
                  <Link to="/login" className="shrink-0 font-semibold text-primary hover:underline">
                    {bi('ورود', 'Sign in')}
                  </Link>
                </p>
              ) : null}
            </div>

            {/* stock meter */}
            <div className="surface mt-3.5 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                    <Warehouse size={15} className="text-primary" /> {bi('موجودی لحظه‌ای', 'Live stock')}
                  </h2>
                  <p className="mt-1 text-[11.5px] text-white/40">{product.warehouse}</p>
                  <p className="display-num mt-2 text-[1.6rem] font-black leading-none">
                    {formatNumber(free, locale)}
                    <span className="ms-1 text-[12px] font-semibold text-white/35">{product.unit}</span>
                  </p>
                  <p className="mt-1 text-[11px] text-white/35">
                    {bi('آزاد از', 'free of')} <span className="display-num">{formatNumber(product.stockQty, locale)}</span> {bi('؛ رزرو سفارش‌ها', '· reserved')}{' '}
                    <span className="display-num">{formatNumber(product.reservedQty, locale)}</span>
                  </p>
                </div>
                <ProgressRing
                  value={coverage}
                  size={92}
                  stroke={8}
                  tone={stock.tone === 'ok' ? 'rgb(var(--primary))' : stock.tone === 'warn' ? 'rgb(var(--warning))' : 'rgb(var(--danger))'}
                >
                  <p className="display-num text-[15px] font-extrabold">{formatNumber(coverage, locale)}%</p>
                  <p className="text-[9.5px] text-white/40">{bi('پوشش', 'coverage')}</p>
                </ProgressRing>
              </div>

              <div className="mt-3">
                <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-steel/70 transition-[width] duration-500"
                    style={{ width: `${Math.min(100, 100 - stockFill)}%` }}
                  />
                  <div
                    className={cn(
                      'absolute inset-y-0 start-0 rounded-full transition-[width] duration-500',
                      stock.tone === 'ok' ? 'bg-primary' : stock.tone === 'warn' ? 'bg-warning' : 'bg-danger'
                    )}
                    style={{ width: `${stockFill}%` }}
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-white/35">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-primary" /> {bi('آزاد', 'Free')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-steel/70" /> {bi('رزروشده', 'Reserved')}
                  </span>
                  <span>
                    {bi('نقطهٔ سفارش', 'Reorder point')}: <span className="display-num font-bold text-white/55">{formatNumber(product.minStock, locale)}</span>
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-6 text-white/40">
                  {free === 0
                    ? bi('این قلم فعلاً از محل رزرو آزاد تأمین نمی‌شود؛ زمان ساخت یا ورود بعدی در استعلام اعلام می‌گردد.', 'No free units right now — the next build or intake is quoted on request.')
                    : free < product.minStock
                      ? bi('موجودی نزدیک به نقطهٔ سفارش است؛ برای تعداد بالا، زمان دوم را در استعلام بپرسید.', 'Stock is near the reorder point — ask about a second intake for large quantities.')
                      : bi('موجودی آزاد برای ثبت سفارش مستقیم کافی است.', 'Free stock is sufficient to order directly.')}
                </p>
              </div>
            </div>

            {/* dimension + logistics tiles */}
            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { icon: Weight, k: bi('وزن واحد', 'Unit weight'), v: `${product.weightKg} ${bi('کیلوگرم', 'kg')}` },
                { icon: Ruler, k: bi('حداکثر ارتفاع', 'Max height'), v: `${product.maxHeightCm} ${bi('سانتی‌متر', 'cm')}` },
                { icon: Gauge, k: bi('بار مجاز', 'Allowable load'), v: `${product.loadTons} ${bi('تن', 't')}` },
                { icon: Boxes, k: bi('واحد فروش', 'Sales unit'), v: product.unit },
                { icon: Clock, k: bi('آماده‌سازی', 'Lead time'), v: bi(`${formatNumber(product.leadDays, locale)} روز کاری`, `${product.leadDays} workdays`) },
                { icon: Truck, k: bi('حداقل سفارش', 'MOQ'), v: `${formatNumber(product.moq, locale)} ${product.unit}` }
              ].map((tile) => (
                <div key={tile.k} className="surface surface-lift p-3.5">
                  <tile.icon size={15} className="text-primary/70" />
                  <p className="mt-2 text-[10px] text-white/35">{tile.k}</p>
                  <p className="display-num mt-0.5 truncate text-[12.5px] font-bold">{tile.v}</p>
                </div>
              ))}
            </div>

            {product.tags.length ? (
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1.5 text-[11px] text-white/35">
                  <Tag size={12} /> {bi('برچسب‌ها', 'Tags')}:
                </span>
                {product.tags.map((t) => (
                  <Link key={t} to={`/catalog?q=${encodeURIComponent(t)}`} className="chip transition hover:border-primary/40 hover:text-primary">
                    {t}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* ── compatibility ── */}
      <section className="mt-10 border-t border-white/[0.07] pt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="eyebrow text-primary/70">{bi('سازگاری و مونتاژ', 'Compatibility & assembly')}</span>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight">
              {bi('در سیستم، کنار این قلم چه می‌نشیند؟', 'What sits next to this line in the assembly?')}
            </h2>
            <p className="mt-2 max-w-2xl text-[12.5px] leading-7 text-white/45">
              {LINKED_CATS[product.catId] ? bi(LINKED_CATS[product.catId].fa, LINKED_CATS[product.catId].en) : bi('مدل‌های هم‌خانواده و متعلقات متصل.', 'Same-family models and connected accessories.')}
            </p>
          </div>
          <Link to={`/catalog?cat=${(LINKED_CATS[product.catId]?.ids ?? [])[0] ?? product.catId}`}>
            <Button size="sm" variant="outline">
              <Move3d size={14} /> {bi('دیدن متعلقات', 'Browse accessories')}
            </Button>
          </Link>
        </div>

        {compatible.length ? (
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {compatible.map((p) => (
              <Link key={p.code} to={`/product/${p.code}`} className="surface-soft flex items-center gap-3 p-2.5 transition hover:border-primary/35">
                <div className="w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
                  <MaharArt code={p.code} kind={p.art} showLabels={false} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[10px] text-primary/70">
                    {p.code} · {CATEGORIES.find((c) => c.id === p.catId)?.code ?? ''}
                  </p>
                  <p className="truncate text-[12.5px] font-bold">{p.nameFa}</p>
                  <p className="mt-0.5 truncate text-[10.5px] text-white/35">
                    {p.family} · {bi('بار', 'load')} {p.loadTons} {bi('تن', 't')}
                  </p>
                </div>
                <Badge tone={p.price === 0 ? 'muted' : 'primary'} className="shrink-0">
                  {p.price === 0 ? bi('استعلامی', 'On request') : formatCurrency(p.price, locale)}
                </Badge>
              </Link>
            ))}
          </div>
        ) : (
          <p className="surface-soft mt-5 px-4 py-3 text-[12px] text-white/40">
            {bi('برای این قلم متعلقی در فهرست فعال نیست.', 'No active accessories are listed for this line.')}
          </p>
        )}
      </section>

      {/* ── tabs ── */}
      <section className="mt-10">
        <div className="mb-4">
          <span className="eyebrow text-primary/70">{category?.code ?? 'ITEM'}</span>
          <h2 className="mt-1.5 text-xl font-extrabold tracking-tight">{bi('پیش از سفارش بخوانید', 'Read before you order')}</h2>
        </div>
        <Tabs
          className="max-w-xl"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'specs', label: bi('مشخصات فنی', 'Specification') },
            { key: 'guide', label: bi('راهنمای انتخاب', 'Selection guide'), count: guides.length },
            { key: 'faq', label: bi('سوالات پرتکرار', 'FAQ'), count: faq.length }
          ]}
        />

        {tab === 'specs' ? (
          <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="surface p-4 sm:p-5">
              <h3 className="text-[13.5px] font-extrabold">{bi('مقادیر اعلام‌شدهٔ کارخانه', 'Declared values')}</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[320px] border-collapse text-[12.5px]">
                  <thead>
                    <tr className="border-b border-white/10 text-start text-[11px] text-white/40">
                      <th className="py-2 text-start font-medium">{bi('مشخصه', 'Parameter')}</th>
                      <th className="py-2 text-end font-medium">{bi('مقدار', 'Value')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: bi('بار مجاز', 'Allowable load'), value: `${product.loadTons} ${bi('تن', 't')}` },
                      { label: bi('حداکثر ارتفاع کاری', 'Max working height'), value: `${product.maxHeightCm} ${bi('سانتی‌متر', 'cm')}` },
                      { label: bi('وزن هر عدد', 'Weight per unit'), value: `${product.weightKg} ${bi('کیلوگرم', 'kg')}` },
                      ...product.specs.map((s) => ({ label: s.label, value: s.value })),
                      { label: bi('واحد فروش', 'Sales unit'), value: product.unit },
                      { label: bi('حداقل سفارش', 'MOQ'), value: `${formatNumber(product.moq, locale)} ${product.unit}` },
                      { label: bi('زمان آماده‌سازی', 'Lead time'), value: bi(`${formatNumber(product.leadDays, locale)} روز کاری`, `${product.leadDays} workdays`) }
                    ].map((row) => (
                      <tr key={row.label} className="border-b border-white/[0.06] last:border-0">
                        <td className="py-2.5 text-white/50">{row.label}</td>
                        <td className="display-num py-2.5 text-end font-bold">{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="space-y-3.5">
              <div className="surface p-4 sm:p-5">
                <h3 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                  <Truck size={15} className="text-primary" /> {bi('شرایط تأمین', 'Supply terms')}
                </h3>
                <ul className="mt-3 space-y-2.5 text-[11.5px] leading-6 text-white/45">
                  {[
                    bi('قیمت‌ها بدون مالیات و حمل است؛ در سبد و پیش‌فاکتور افزوده می‌شود.', 'Prices exclude VAT and freight — both appear in the cart and the proforma.'),
                    bi('تحویل از ' + product.warehouse + '؛ برای پروژه‌های دور از تهران، زمان حمل را اضافه کنید.', `Dispatch from ${product.warehouse}; add transit time for sites far from Tehran.`),
                    bi('در سفارش‌های حجمی، تحویل مرحله‌ای امکان‌پذیر است.', 'Staged delivery is available on volume orders.'),
                    bi('تغییر تعداد پس از تأیید سفارش، به تأیید انبار نیاز دارد.', 'Quantity changes after confirmation need warehouse approval.')
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <Check size={13} className="mt-1 shrink-0 text-primary/70" /> {line}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="surface p-4 sm:p-5">
                <h3 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                  <ShieldCheck size={15} className="text-primary" /> {bi('کنترل کیفی', 'Quality control')}
                </h3>
                <p className="mt-2 text-[11.5px] leading-6 text-white/45">
                  {bi(
                    'هر دسته قبل از ارسال از نظر راستای پیچ تنظیم، سلامت رزوه و ضخامت ورق کنترل می‌شود. گزارش کنترل در درخواست، همراه محموله ارسال می‌گردد.',
                    'Every batch is checked for thread condition, straightness and sheet thickness before dispatch. The control report travels with the shipment on request.'
                  )}
                </p>
                <Link to="/contact" className="mt-2.5 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                  {bi('درخواست گزارش کنترل', 'Ask for the control report')} ←
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'guide' ? (
          <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-3.5">
              <div className="surface p-4 sm:p-5">
                <h3 className="text-[13.5px] font-extrabold">{bi('سه نکتهٔ انتخاب این خانواده', 'Three selection notes for this family')}</h3>
                <ul className="mt-3 space-y-2.5">
                  {(SELECTION_NOTES[product.catId] ?? []).map((n) => (
                    <li key={n.fa} className="flex items-start gap-2 text-[12px] leading-7 text-white/50">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70" /> {bi(n.fa, n.en)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="surface p-4 sm:p-5">
                <h3 className="text-[13.5px] font-extrabold">{bi('اطلاعاتی که استعلام را سریع می‌کند', 'What speeds up a quote')}</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {[
                    bi('ارتفاع خالص طبقه', 'Clear floor height'),
                    bi('فاصلهٔ چیدمان تکیه‌گاه', 'Support grid spacing'),
                    bi('متراژ و تعداد طبقات', 'Area and floor count'),
                    bi('تاریخ مورد نیاز تحویل', 'Required delivery date')
                  ].map((f) => (
                    <p key={f} className="surface-soft flex items-center gap-2 px-3 py-2 text-[11.5px] text-white/55">
                      <Check size={13} className="shrink-0 text-primary/70" /> {f}
                    </p>
                  ))}
                </div>
                <Link to={`/rfq?codes=${product.code}&qty=${qty}`}>
                  <Button size="sm" variant="outline" className="mt-3.5 w-full">
                    <ClipboardList size={14} /> {bi('شروع استعلام با این قلم', 'Start an RFQ with this line')}
                  </Button>
                </Link>
              </div>
            </div>
            <div className="surface p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-[13.5px] font-extrabold">{bi('راهنماهای منتشرشدهٔ مرتبط', 'Related published guides')}</h3>
                <Link to="/guides" className="text-[11.5px] font-semibold text-primary hover:underline">
                  {bi('همه', 'all')}
                </Link>
              </div>
              {guides.length ? (
                <ul className="mt-3 space-y-2.5">
                  {guides.map((g, i) => (
                    <li key={g.slug}>
                      <Link to={`/guide/${g.slug}`} className="surface-soft flex items-start gap-3 p-3 transition hover:border-primary/35">
                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-primary">
                          <FileText size={16} />
                        </span>
                        <span className="min-w-0">
                          <span className="font-mono text-[9.5px] tracking-widest text-primary/60">
                            GUIDE / {String(i + 1).padStart(2, '0')}
                          </span>
                          <span className="mt-0.5 block text-[12.5px] font-bold leading-6">{g.title}</span>
                          <span className="mt-0.5 block text-[11px] leading-6 text-white/40">{g.excerpt}</span>
                          <span className="mt-1 block text-[10px] text-white/30">
                            {formatNumber(g.readMinutes, locale)} {bi('دقیقه مطالعه', 'min read')}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3">
                  <EmptyState
                    icon={<FileText size={20} />}
                    title={bi('راهنمای مرتبطی منتشر نشده', 'No related guide yet')}
                    description={bi('برای این خانواده هنوز یادداشت فنی منتشر نشده است.', 'A technical note for this family has not been published yet.')}
                    action={
                      <Link to="/contact">
                        <Button size="sm" variant="outline">
                          {bi('بپرسید', 'Ask us')}
                        </Button>
                      </Link>
                    }
                  />
                </div>
              )}
            </div>
          </div>
        ) : null}

        {tab === 'faq' ? (
          <div className="mt-4 grid gap-2.5 lg:grid-cols-2">
            {faq.map((item) => (
              <details key={item.q} className="surface-soft group p-4 open:border-primary/30">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-[13px] font-bold">
                  <span className="min-w-0">{item.q}</span>
                  <Plus size={15} className="mt-0.5 shrink-0 text-primary/70 transition group-open:rotate-45" />
                </summary>
                <p className="mt-2.5 text-[12px] leading-7 text-white/50">{item.a}</p>
              </details>
            ))}
          </div>
        ) : null}
      </section>

      {/* ── similar ── */}
      <section className="mt-10 border-t border-white/[0.07] pt-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="eyebrow text-primary/70">{bi('محصولات مشابه', 'Similar products')}</span>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight">
              {bi(`مدل‌های دیگر ${category?.nameFa ?? ''}`, `Other ${category?.nameEn ?? 'models'} in this family`)}
            </h2>
          </div>
          <Link to={`/catalog?cat=${product.catId}`}>
            <Button size="sm" variant="outline">
              {bi('همهٔ خانواده', 'Whole family')} <ArrowLeft size={13} />
            </Button>
          </Link>
        </div>
        {similar.length ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((p) => (
              <ProductCard key={p.code} product={p} compact />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Boxes size={20} />}
            title={bi('مدل مشابه فعالی نیست', 'No other active model')}
            description={bi('این خانواده یک مدل فعال دارد؛ برای ساخت سفارشی استعلام بفرستید.', 'This family lists one model — send an RFQ for a made-to-order variant.')}
            action={
              <Link to="/rfq">
                <Button size="sm">{bi('ثبت استعلام', 'Request a quote')}</Button>
              </Link>
            }
          />
        )}
      </section>

      {/* ── need help band ── */}
      <section className="surface mt-8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-extrabold">{bi('از عدد به فهرست اقلام برسید', 'From a number to a bill of materials')}</h2>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-7 text-white/45">
              {bi(
                'ماشین‌حساب، تعداد تقریبی را می‌دهد؛ صفحهٔ استعلام، همان تعداد را با بقیهٔ اقلام پروژه در یک پیش‌فاکتور جمع می‌کند.',
                'The estimator gives an approximate count; the RFQ page folds that quantity into one proforma with the rest of the project.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to="/estimator">
              <Button variant="outline" size="sm">
                <Gauge size={14} /> {bi('ماشین‌حساب جک', 'Jack estimator')}
              </Button>
            </Link>
            <Link to={`/rfq?codes=${product.code}`}>
              <Button size="sm">
                <Send size={14} /> {bi('استعلام با این قلم', 'RFQ with this line')}
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

/** Sensible step size for the stepper, derived from the MOQ of the line. */
function stepFor(moq: number): number {
  if (moq >= 500) return 100;
  if (moq >= 200) return 50;
  if (moq >= 100) return 25;
  if (moq >= 20) return 5;
  return 1;
}
