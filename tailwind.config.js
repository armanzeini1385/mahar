import plugin from 'tailwindcss/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // MAHAR design tokens — every value resolves to a custom property in src/styles/index.css
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          hover: 'rgb(var(--primary-hover) / <alpha-value>)',
          bright: 'rgb(var(--primary-bright) / <alpha-value>)',
          soft: 'rgb(var(--primary-soft) / <alpha-value>)'
        },
        secondary: { DEFAULT: 'rgb(var(--secondary) / <alpha-value>)' },
        'on-primary': 'rgb(var(--on-primary) / <alpha-value>)',
        success: { DEFAULT: 'rgb(var(--success) / <alpha-value>)', bg: 'rgb(var(--success-bg) / <alpha-value>)' },
        warning: { DEFAULT: 'rgb(var(--warning) / <alpha-value>)', bg: 'rgb(var(--warning-bg) / <alpha-value>)' },
        danger: { DEFAULT: 'rgb(var(--danger) / <alpha-value>)', bg: 'rgb(var(--danger-bg) / <alpha-value>)' },
        info: { DEFAULT: 'rgb(var(--info) / <alpha-value>)', bg: 'rgb(var(--info-bg) / <alpha-value>)' },
        steel: { DEFAULT: 'rgb(var(--steel) / <alpha-value>)', deep: 'rgb(var(--steel-deep) / <alpha-value>)' },
        background: 'rgb(var(--background) / <alpha-value>)',
        surface: {
          DEFAULT: 'rgb(var(--surface) / <alpha-value>)',
          elevated: 'rgb(var(--surface-elevated) / <alpha-value>)',
          deep: 'rgb(var(--surface-deep) / <alpha-value>)'
        },
        ink: {
          950: 'rgb(var(--ink-950) / <alpha-value>)',
          900: 'rgb(var(--ink-900) / <alpha-value>)',
          850: 'rgb(var(--ink-850) / <alpha-value>)',
          800: 'rgb(var(--ink-800) / <alpha-value>)',
          700: 'rgb(var(--ink-700) / <alpha-value>)'
        },
        line: 'rgb(var(--border) / <alpha-value>)',
        scrim: 'rgb(var(--scrim) / <alpha-value>)',
        'on-scrim': 'rgb(var(--on-scrim) / <alpha-value>)',
        white: 'rgb(var(--text-primary) / <alpha-value>)',
        // Fixed MAHAR brand ramp — identical in both themes (logo, plates, paper cards)
        brand: {
          DEFAULT: 'rgb(var(--brand) / <alpha-value>)',
          bright: 'rgb(var(--brand-bright) / <alpha-value>)',
          deep: 'rgb(var(--brand-deep) / <alpha-value>)',
          darker: 'rgb(var(--brand-darker) / <alpha-value>)',
          ink: 'rgb(var(--brand-ink) / <alpha-value>)',
          charcoal: 'rgb(var(--mahar-charcoal) / <alpha-value>)',
          gray: 'rgb(var(--mahar-muted) / <alpha-value>)',
          paper: 'rgb(var(--brand-paper) / <alpha-value>)'
        }
      },
      fontFamily: {
        fa: ['Peyda', 'Vazirmatn', 'system-ui', 'sans-serif'],
        en: ['Space Grotesk', 'Peyda', 'system-ui', 'sans-serif'],
        sans: ['Peyda', 'Vazirmatn', 'system-ui', 'sans-serif']
      },
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.5rem'
      },
      boxShadow: {
        glow: 'var(--glow)',
        card: 'var(--card-shadow)',
        lift: 'var(--float-shadow)',
        brand: 'var(--brand-shadow)'
      },
      backgroundImage: {
        'grid-fade':
          'linear-gradient(rgb(var(--brand) / 0.05) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--brand) / 0.05) 1px, transparent 1px)',
        'primary-grad': 'var(--brand-gradient)'
      },
      animation: {
        float: 'float 7s ease-in-out infinite',
        'float-slow': 'float 11s ease-in-out infinite',
        marquee: 'marquee 30s linear infinite',
        'pulse-ring': 'pulseRing 2.4s ease-out infinite',
        shimmer: 'shimmer 1.6s linear infinite'
      },
      keyframes: {
        float: {
          '0%,100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-14px)' }
        },
        marquee: {
          from: { transform: 'translateX(0)' },
          to: { transform: 'translateX(-50%)' }
        },
        pulseRing: {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '80%,100%': { transform: 'scale(1.5)', opacity: '0' }
        },
        shimmer: {
          from: { backgroundPosition: '200% 0' },
          to: { backgroundPosition: '-200% 0' }
        }
      }
    }
  },
  plugins: [plugin(({ addVariant }) => addVariant('light', 'html.light &'))]
};
