import { useTranslation } from 'react-i18next';

/** Bilingual copy helper: pages pass the Persian string first, English second. */
export function useBi() {
  const { i18n } = useTranslation();
  const fa = i18n.language !== 'en';
  return (faText: string, enText: string) => (fa ? faText : enText);
}

export function useIsFa() {
  const { i18n } = useTranslation();
  return i18n.language !== 'en';
}

/** Locale token for the formatters in lib/format. */
export function useLocale(): 'fa' | 'en' {
  const { i18n } = useTranslation();
  return i18n.language === 'en' ? 'en' : 'fa';
}
