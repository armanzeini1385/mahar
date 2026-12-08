import { useEffect } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useUi } from '@/stores/ui';
import { useMahar, useThemeMode } from '@/stores/mahar';
import { useTranslation } from 'react-i18next';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const mode = useThemeMode();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', mode === 'light');
    // Printed documents always use the white business-card palette.
    const beforePrint = () => root.classList.add('light');
    const afterPrint = () => root.classList.toggle('light', mode === 'light');
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, [mode]);

  return <>{children}</>;
}

export function ThemeToggle({ className }: { className?: string }) {
  const { i18n } = useTranslation();
  const fa = i18n.language === 'fa';
  const mode = useThemeMode();
  const toggleTheme = useMahar((s) => s.toggleTheme);
  const toast = useUi((s) => s.toast);
  const next = mode === 'dark' ? 'light' : 'dark';

  return (
    <button
      onClick={() => {
        toggleTheme();
        toast(fa ? (next === 'light' ? 'پوسته روشن فعال شد' : 'پوسته تیره فعال شد') : next === 'light' ? 'Light theme enabled' : 'Dark theme enabled', 'success');
      }}
      className={`icon-btn size-9 ${className ?? ''}`}
      aria-label={fa ? 'تغییر پوسته' : 'Toggle theme'}
      title={fa ? 'تغییر پوسته' : 'تغییر پوسته'}
    >
      {mode === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
