import { SIGEP_PURPLE_SCALE } from './src/lib/theme';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: SIGEP_PURPLE_SCALE,
        // SIGEP components historically used teal/indigo/violet accents.
        // Remap accent aliases centrally while preserving semantic status palettes.
        teal: SIGEP_PURPLE_SCALE,
        indigo: SIGEP_PURPLE_SCALE,
        violet: SIGEP_PURPLE_SCALE,
        purple: SIGEP_PURPLE_SCALE,
        slate: {
          50: '#F8FAFC',
          100: '#F3F4F6',
          200: '#E5E7EB',
          300: '#D1D5DB',
          400: '#8E919B',
          500: '#6B6E79',
          600: '#4B4E58',
          700: '#1B1B22',
          800: '#111116',
          900: '#08080B',
          950: '#030304',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        sigep: '0 1px 2px rgba(15, 23, 42, 0.04), 0 18px 40px -30px rgba(15, 23, 42, 0.22)',
        'sigep-dark': 'inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 28px 56px -40px rgba(0, 0, 0, 0.95)',
        'glow-brand': '0 12px 32px -14px rgba(140, 0, 242, 0.72)',
      },
      backgroundImage: {
        'sigep-ambient': 'radial-gradient(1200px 600px at 85% -10%, rgba(140, 0, 242, 0.16), transparent 60%), radial-gradient(900px 520px at -5% 110%, rgba(140, 0, 242, 0.08), transparent 60%)',
        'sigep-brand': 'linear-gradient(135deg, #A21CFF 0%, #8C00F2 45%, #7500C8 100%)',
        'sigep-sheen': 'linear-gradient(180deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0) 45%)',
      },
      keyframes: {
        'pulse-dot': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        'rise-in': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'pulse-dot': 'pulse-dot 2.4s ease-in-out infinite',
        'rise-in': 'rise-in 0.32s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
