import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, FileUp, MapPin, PackageCheck, Pencil, PhoneCall, Plus, Star, Trash2, Truck } from 'lucide-react';
import type { Address } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, StatCard, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { addressesOf, companyOfUser, ordersOfCompany } from '@/lib/mahar';
import { ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, uid } from '@/lib/utils';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Persian/Arabic digits and separators are tolerated on input, normalised for validation. */
const toLatinDigits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[\s-–—]/g, '');

type FormState = Omit<Address, 'companyId'>;

const blankForm = (): FormState => ({
  id: '',
  label: '',
  city: '',
  street: '',
  receiver: '',
  receiverPhone: '',
  postalCode: '',
  notes: '',
  isDefault: false
});

export default function BuyerAddresses() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const saveAddress = db.saveAddress;
  const removeAddress = db.removeAddress;
  const setDefaultAddress = db.setDefaultAddress;
  const toast = useUi((s) => s.toast);

  const company = companyOfUser(db, db.currentUserId);
  const [form, setForm] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingDelete, setPendingDelete] = useState<Address | null>(null);
  const [promoteTo, setPromoteTo] = useState('');

  const addresses = useMemo(() => {
    const list = company ? addressesOf(db, company.id) : [];
    return list.slice().sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.label.localeCompare(b.label, 'fa'));
  }, [db, company]);

  const orders = useMemo(() => (company ? ordersOfCompany(db, company.id) : []), [db, company]);
  const usageOf = (id: string) => orders.filter((o) => o.addressId === id);

  const cities = [...new Set(addresses.map((a) => a.city))];
  const shippedTo = orders.filter((o) => o.addressId && ['shipped', 'delivered'].includes(o.status));
  const defaultAddress = addresses.find((a) => a.isDefault);

  const validate = (f: FormState): Record<string, string> => {
    const e: Record<string, string> = {};
    if (f.label.trim().length < 3) e.label = bi('برچسب آدرس حداقل ۳ نویسه باشد (مثلاً کارگاه اصلی).', 'Give the address a label of at least 3 characters.');
    if (!f.city.trim()) e.city = bi('شهر را وارد کنید.', 'Enter the city.');
    if (f.street.trim().length < 8) e.street = bi('نشانی کامل با خیابان و پلاک بنویسید (حداقل ۸ نویسه).', 'Write the full street and plate number (8 characters minimum).');
    if (f.receiver.trim().length < 3) e.receiver = bi('نام تحویل‌گیرنده کامل نیست.', 'The receiver name is too short.');

    const phone = toLatinDigits(f.receiverPhone);
    const normalised = phone.startsWith('+98') ? `0${phone.slice(3)}` : phone.startsWith('98') ? `0${phone.slice(2)}` : phone;
    if (!/^09\d{9}$/.test(normalised))
      e.receiverPhone = bi('شماره همراه باید ۱۱ رقم و با پیش‌شمارهٔ ۰۹ باشد؛ مثلاً ۰۹۱۲۱۲۳۴۵۶۷.', 'Enter an 11-digit Iranian mobile starting with 09, e.g. 09121234567.');

    const postal = toLatinDigits(f.postalCode);
    if (!/^\d{10}$/.test(postal)) e.postalCode = bi('کد پستی باید دقیقاً ۱۰ رقم باشد.', 'The postal code must be exactly 10 digits.');

    if (f.notes.trim().length > 180) e.notes = bi('یادداشت حداکثر ۱۸۰ نویسه باشد.', 'Notes are limited to 180 characters.');
    return e;
  };

  const startNew = () => {
    setErrors({});
    setForm({ ...blankForm(), isDefault: addresses.length === 0 });
  };
  const startEdit = (a: Address) => {
    setErrors({});
    setForm({ ...a });
  };

  const submit = () => {
    if (!form || !company) return;
    const e = validate(form);
    setErrors(e);
    if (Object.keys(e).length) {
      toast(bi('فرم را اصلاح کنید؛ مقادیر مشخص‌شده معتبر نیستند.', 'Fix the highlighted fields.'), 'error');
      return;
    }
    const row: Address = {
      ...form,
      id: form.id || uid('ad'),
      companyId: company.id,
      label: form.label.trim(),
      city: form.city.trim(),
      street: form.street.trim(),
      receiver: form.receiver.trim(),
      receiverPhone: toLatinDigits(form.receiverPhone),
      postalCode: toLatinDigits(form.postalCode),
      notes: form.notes.trim(),
      // the first ship-to point always becomes the default
      isDefault: addresses.length === 0 ? true : form.isDefault
    };
    saveAddress(row);
    setForm(null);
    toast(
      form.id ? bi('آدرس به‌روزرسانی شد', 'Address updated') : bi('آدرس جدید به دفترچهٔ شرکت افزوده شد', 'New address saved'),
      'success'
    );
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.isDefault) {
      toast(bi('آدرس پیش‌فرض حذف نمی‌شود؛ ابتدا آدرس دیگری را پیش‌فرض کنید.', 'The default address cannot be deleted.'), 'error');
      return;
    }
    removeAddress(pendingDelete.id);
    toast(bi(`${pendingDelete.label} حذف شد`, `${pendingDelete.label} removed`), 'info');
    setPendingDelete(null);
    setPromoteTo('');
  };

  if (!company) {
    return (
      <div>
        <PageHeader eyebrow={bi('حساب کاربری', 'Account')} title={bi('آدرس‌های کارگاه', 'Site addresses')} />
        <EmptyState
          icon={<Building2 size={22} />}
          title={bi('پروندهٔ شرکت به این حساب متصل نیست', 'No company profile linked')}
          description={bi('دفترچهٔ آدرس پس از اتصال حساب به پروندهٔ شرکت فعال می‌شود.', 'The address book opens once your account is linked to a company.')}
          action={<Link to="/app/profile"><Button size="sm">{bi('بررسی پروفایل', 'Review profile')}</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('تدارکات و تحویل', 'Logistics')}
        title={bi('دفترچهٔ آدرس‌های تحویل', 'Ship-to address book')}
        subtitle={bi(
          `نشانی‌های فعال ${company.name} برای رسید بارگیری و فاکتور. آدرس پیش‌فرض به‌صورت خودکار در سبد انتخاب می‌شود.`,
          `Active delivery points for ${company.name}. The default address is pre-selected at checkout.`
        )}
        actions={
          <>
            <Link to="/app/orders">
              <Button variant="outline" size="sm">
                <Truck size={15} /> {bi('پیگیری محموله‌ها', 'Track shipments')}
              </Button>
            </Link>
            <Button size="sm" onClick={startNew}>
              <Plus size={15} /> {bi('آدرس جدید', 'Add address')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={bi('آدرس‌های ثبت‌شده', 'Saved addresses')}
          value={formatNumber(addresses.length, locale)}
          hint={bi(`${formatNumber(cities.length, locale)} شهر فعال`, `${cities.length} cities covered`)}
          icon={<MapPin size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('آدرس پیش‌فرض', 'Default address')}
          value={defaultAddress ? defaultAddress.city : bi('—', '—')}
          hint={defaultAddress ? defaultAddress.label : bi('برای تکمیل سفارش لازم است', 'Required to place an order')}
          icon={<Star size={17} />}
          tone={defaultAddress ? 'steel' : 'danger'}
        />
        <StatCard
          label={bi('محموله‌های تحویل‌شده', 'Delivered shipments')}
          value={formatNumber(shippedTo.length, locale)}
          hint={bi('به نشانی‌های همین دفترچه', 'To addresses in this book')}
          icon={<PackageCheck size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('بی‌آدرس در سفارش‌ها', 'Orders missing an address')}
          value={formatNumber(orders.filter((o) => !o.addressId).length, locale)}
          hint={bi('در صورت وجود، با تیکت اصلاح شود', 'Raise a ticket if any')}
          icon={<FileUp size={17} />}
          tone={orders.some((o) => !o.addressId) ? 'warning' : 'primary'}
        />
      </div>

      {defaultAddress ? (
        <Card className="mt-3.5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
              <CheckCircle2 size={18} />
            </span>
            <div>
              <p className="text-[12.5px] font-bold">
                {defaultAddress.label}
                <Badge tone="primary" className="ms-2">{bi('پیش‌فرض سفارش‌ها', 'Default')}</Badge>
              </p>
              <p className="mt-1 text-[11.5px] leading-6 text-white/45">
                {defaultAddress.city} — {defaultAddress.street}
              </p>
              <p className="mt-0.5 text-[11px] text-white/35">
                {defaultAddress.receiver} · <span dir="ltr">{defaultAddress.receiverPhone}</span> · <span dir="ltr">{defaultAddress.postalCode}</span>
              </p>
            </div>
          </div>
          <Link to="/checkout" className="shrink-0">
            <Button variant="outline" size="sm">{bi('ادامه با این آدرس', 'Checkout with this one')}</Button>
          </Link>
        </Card>
      ) : (
        <Card className="mt-3.5 border-warning/25 bg-warning/[0.04] p-4 sm:p-5">
          <p className="text-[12.5px] font-bold text-warning">{bi('هنوز آدرس پیش‌فرضی تنظیم نشده است', 'No default address is set')}</p>
          <p className="mt-1 text-[11.5px] leading-6 text-white/50">
            {bi('تا ثبت اولین نشانی، امکان ثبت سفارش و صدور رسید بارگیری وجود ندارد.', 'Orders and loading receipts cannot be issued until the first site address is saved.')}
          </p>
          <Button size="sm" className="mt-2.5" onClick={startNew}>{bi('ثبت اولین آدرس', 'Add the first address')}</Button>
        </Card>
      )}

      {addresses.length ? (
        <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {addresses.map((a) => {
            const used = usageOf(a.id);
            const last = used[0];
            return (
              <Card key={a.id} hover className="flex flex-col p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-extrabold">{a.label}</p>
                    <p className="mt-0.5 text-[11px] text-white/40">{a.city}</p>
                  </div>
                  {a.isDefault ? <Badge tone="primary">{bi('پیش‌فرض', 'Default')}</Badge> : null}
                </div>

                <p className="mt-3 text-[12px] leading-6 text-white/60">{a.street}</p>

                <dl className="mt-3 space-y-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-white/40">{bi('تحویل‌گیرنده', 'Receiver')}</dt>
                    <dd className="truncate font-semibold">{a.receiver}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-white/40">{bi('تماس', 'Phone')}</dt>
                    <dd className="display-num flex items-center gap-1.5 font-semibold" dir="ltr">
                      <PhoneCall size={12} className="text-primary/70" />
                      {a.receiverPhone}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-white/40">{bi('کد پستی', 'Postal code')}</dt>
                    <dd className="display-num font-semibold" dir="ltr">{a.postalCode}</dd>
                  </div>
                </dl>

                {a.notes ? (
                  <p className="mt-2.5 text-[11px] leading-6 text-white/40">
                    <span className="text-white/25">{bi('یادداشت: ', 'Notes: ')}</span>
                    {a.notes}
                  </p>
                ) : null}

                {used.length ? (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-steel">
                    <Truck size={12} />
                    {bi(
                      `این آدرس در ${formatNumber(used.length, locale)} سفارش اخیر استفاده شده${last ? ` — آخرین: ${formatDate(last.createdAt, locale)}` : ''}`,
                      `Used on ${used.length} recent order(s)${last ? ` — latest ${formatDate(last.createdAt, locale)}` : ''}`
                    )}
                  </p>
                ) : (
                  <p className="mt-2.5 text-[11px] text-white/30">{bi('هنوز محموله‌ای به این نشانی ارسال نشده است.', 'No shipment has used this address yet.')}</p>
                )}

                {last ? (
                  <div className="mt-2">
                    <Badge tone={last.status === 'delivered' ? 'primary' : 'muted'}>{ORDER_STATUS_LABEL[last.status]}</Badge>
                  </div>
                ) : null}

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  <Button variant="outline" size="sm" onClick={() => startEdit(a)}>
                    <Pencil size={14} /> {bi('ویرایش', 'Edit')}
                  </Button>
                  {!a.isDefault ? (
                    <Button variant="ghost" size="sm" onClick={() => {
                      setDefaultAddress(a.id);
                      toast(bi(`${a.label} پیش‌فرض شد`, `${a.label} is now default`), 'success');
                    }}>
                      <Star size={14} /> {bi('پیش‌فرض کردن', 'Make default')}
                    </Button>
                  ) : null}
                  <Button
                    variant="danger"
                    size="sm"
                    className={cn('ms-auto')}
                    onClick={() => {
                      setPendingDelete(a);
                      setPromoteTo(addresses.find((x) => !x.isDefault)?.id ?? '');
                    }}
                  >
                    <Trash2 size={14} /> {bi('حذف', 'Delete')}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="mt-3.5">
          <EmptyState
            icon={<MapPin size={22} />}
            title={bi('دفترچهٔ آدرس خالی است', 'No addresses saved yet')}
            description={bi('نشانی کارگاه، پروژه یا انبار خود را ثبت کنید تا در مرحلهٔ پرداخت آماده باشد.', 'Add your site, project or warehouse address so checkout is ready to go.')}
            action={<Button size="sm" onClick={startNew}><Plus size={14} /> {bi('ثبت آدرس', 'Add address')}</Button>}
          />
        </div>
      )}

      {/* create / edit */}
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        wide
        title={form?.id ? bi('ویرایش آدرس تحویل', 'Edit ship-to address') : bi('آدرس تحویل جدید', 'New ship-to address')}
        description={bi('این اطلاعات در رسید بارگیری و فاکتور رسمی چاپ می‌شود.', 'These details are printed on the loading receipt and the official invoice.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setForm(null)}>{bi('انصراف', 'Cancel')}</Button>
            <Button size="sm" onClick={submit}>{form?.id ? bi('ذخیرهٔ تغییرات', 'Save changes') : bi('افزودن آدرس', 'Add address')}</Button>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label={bi('برچسب آدرس', 'Label')} className="sm:col-span-2" hint={errors.label ? undefined : bi('مثلاً: کارگاه اصلی — فاز ۷', 'e.g. Main site — phase 7')}>
              <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} data-autofocus placeholder={bi('کارگاه اصلی', 'Main site')} />
              {errors.label ? <p className="mt-1 text-[11px] text-danger">{errors.label}</p> : null}
            </Field>
            <Field label={bi('شهر', 'City')}>
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder={bi('تهران', 'Tehran')} />
              {errors.city ? <p className="mt-1 text-[11px] text-danger">{errors.city}</p> : null}
            </Field>
            <Field label={bi('تحویل‌گیرنده', 'Receiver')}>
              <Input value={form.receiver} onChange={(e) => setForm({ ...form, receiver: e.target.value })} placeholder={bi('نام و نام خانوادگی', 'Full name')} />
              {errors.receiver ? <p className="mt-1 text-[11px] text-danger">{errors.receiver}</p> : null}
            </Field>
            <Field label={bi('نشانی کامل', 'Street address')} className="sm:col-span-2">
              <Textarea
                value={form.street}
                onChange={(e) => setForm({ ...form, street: e.target.value })}
                placeholder={bi('خیابان، کوچه، پلاک، طبقه…', 'Street, lane, plate, floor…')}
                className="min-h-20"
              />
              {errors.street ? <p className="mt-1 text-[11px] text-danger">{errors.street}</p> : null}
            </Field>
            <Field label={bi('شماره همراه تحویل‌گیرنده', 'Receiver mobile')}>
              <Input value={form.receiverPhone} onChange={(e) => setForm({ ...form, receiverPhone: e.target.value })} dir="ltr" inputMode="tel" placeholder="09121234567" />
              {errors.receiverPhone ? <p className="mt-1 text-[11px] text-danger">{errors.receiverPhone}</p> : null}
            </Field>
            <Field label={bi('کد پستی ۱۰ رقمی', '10-digit postal code')}>
              <Input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} dir="ltr" inputMode="numeric" placeholder="1234567890" />
              {errors.postalCode ? <p className="mt-1 text-[11px] text-danger">{errors.postalCode}</p> : null}
            </Field>
            <Field label={bi('یادداشت هماهنگی', 'Delivery notes')} className="sm:col-span-2" hint={bi('محدودیت تردد، ساعت بارگیری، جرثقیل و…', 'Traffic limits, loading hours, crane access…')}>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-20" />
              {errors.notes ? <p className="mt-1 text-[11px] text-danger">{errors.notes}</p> : null}
            </Field>
            <label className="flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[12px] sm:col-span-2">
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                className="size-4 accent-[rgb(var(--primary))]"
              />
              {bi('این آدرس پیش‌فرض سفارش‌های بعدی باشد', 'Use this as the default for future orders')}
            </label>
          </div>
        ) : null}
      </Modal>

      {/* delete */}
      <Modal
        open={!!pendingDelete}
        onClose={() => {
          setPendingDelete(null);
          setPromoteTo('');
        }}
        title={bi('حذف آدرس تحویل', 'Delete this address')}
        description={pendingDelete?.label}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPendingDelete(null);
                setPromoteTo('');
              }}
            >
              {bi('بازگشت', 'Keep it')}
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete} disabled={pendingDelete?.isDefault === true}>
              <Trash2 size={14} /> {bi('حذف آدرس', 'Delete')}
            </Button>
          </>
        }
      >
        {pendingDelete ? (
          <div className="space-y-3.5 text-[12px] leading-6 text-white/55">
            <p>
              {bi(
                'حذف آدرس، فاکتورها و رسیدهای سفارش‌های قبلی را تغییر نمی‌دهد؛ فقط از انتخاب‌های مرحلهٔ پرداخت حذف می‌شود.',
                'Deleting only removes the address from checkout choices — past invoices and receipts stay untouched.'
              )}
            </p>
            {usageOf(pendingDelete.id).length ? (
              <p className="rounded-2xl border border-warning/25 bg-warning/[0.06] p-3 text-[11.5px] text-warning">
                {bi(`${formatNumber(usageOf(pendingDelete.id).length, locale)} سفارش به این نشانی ارسال شده است؛ برای پیگیری محموله‌های باز بهتر است نگهش دارید.`, `${usageOf(pendingDelete.id).length} shipment(s) were delivered here — keep it if you still track them.`)}
              </p>
            ) : null}
            {pendingDelete.isDefault ? (
              <div className="rounded-2xl border border-danger/25 bg-danger/[0.06] p-3">
                <p className="text-[12px] font-bold text-danger">{bi('آدرس پیش‌فرض قابل حذف نیست', 'The default address cannot be deleted')}</p>
                <p className="mt-1 text-[11.5px] text-white/50">{bi('ابتدا آدرس دیگری را پیش‌فرض کنید تا این قفل باز شود.', 'Promote another address first to unlock deletion.')}</p>
                {addresses.filter((a) => !a.isDefault).length ? (
                  <Field label={bi('پیش‌فرض شود', 'Promote this one')} className="mt-3">
                    <select
                      className="select"
                      value={promoteTo}
                      onChange={(e) => {
                        const id = e.target.value;
                        setPromoteTo(id);
                        if (id) {
                          setDefaultAddress(id);
                          setPendingDelete({ ...pendingDelete, isDefault: false });
                          toast(bi('آدرس پیش‌فرض جایگزین شد؛ اکنون می‌توانید حذف کنید', 'Default promoted — you can now delete'), 'info');
                        }
                      }}
                    >
                      {addresses
                        .filter((a) => !a.isDefault || a.id === promoteTo)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label} — {a.city}
                          </option>
                        ))}
                    </select>
                  </Field>
                ) : (
                  <p className="mt-2 text-[11.5px] text-warning">{bi('آدرس دیگری برای پیش‌فرض کردن وجود ندارد.', 'There is no other address to promote.')}</p>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
