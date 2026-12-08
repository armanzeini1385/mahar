import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fa from './locales/fa';
import en from './locales/en';

const STORAGE_KEY = 'mahar-lang';

function initialLanguage(): 'fa' | 'en' {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'fa' || stored === 'en') return stored;
  } catch {
    /* storage unavailable */
  }
  return 'fa';
}

export function applyDocumentLanguage(lang: string) {
  const ltr = lang === 'en';
  document.documentElement.lang = ltr ? 'en' : 'fa';
  document.documentElement.dir = ltr ? 'ltr' : 'rtl';
  document.body.classList.toggle('is-ltr', ltr);
  document.body.classList.toggle('is-rtl', !ltr);
}

const startLang = initialLanguage();

i18n.use(initReactI18next).init({
  resources: { fa: { translation: fa }, en: { translation: en } },
  lng: startLang,
  fallbackLng: 'fa',
  interpolation: { escapeValue: false },
  returnNull: false
});

applyDocumentLanguage(startLang);

i18n.on('languageChanged', (lang) => {
  applyDocumentLanguage(lang);
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage unavailable */
  }
});

export function switchLanguage(lang: 'fa' | 'en') {
  void i18n.changeLanguage(lang);
}

export function currentLanguage(): 'fa' | 'en' {
  return i18n.language === 'en' ? 'en' : 'fa';
}

export default i18n;
