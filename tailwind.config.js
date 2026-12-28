/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      colors: {
        // Sovereign Fintech neutrals
        canvas: '#F8F9FB',
        hairline: '#E2E8F0',
        ink: '#0F172A',
        muted: '#475569',
        // BOM Protocol dark-lavender institutional accent ramp
        bom: {
          50: '#F5F3FF',
          100: '#EDE9FE',
          200: '#DDD6FE',
          300: '#C4B5FD',
          400: '#A78BFA',
          500: '#8B5CF6',
          600: '#7C3AED',
          700: '#6D28D9',
          800: '#5B21B6',
          900: '#2E1065',
          950: '#13112B',
        },
        // Secondary label / hairline slate ramp aligned to the Sovereign Fintech tokens
        slate: {
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#475569',
          600: '#334155',
          700: '#1E293B',
          800: '#0F172A',
          900: '#0B1220',
          950: '#060B14',
        },
        // Deep slate-navy ramp used for dark surfaces, headers and primary buttons
        navy: {
          50: '#F4F6FA',
          100: '#E7ECF3',
          200: '#CBD6E4',
          300: '#9FB1C9',
          400: '#6C84A3',
          500: '#48617F',
          600: '#334B67',
          700: '#243A54',
          800: '#182B42',
          900: '#111E33',
          950: '#0F172A',
        },
        // Strict semantic colours
        sovereign: {
          emerald: '#059669',
          amber: '#D97706',
          crimson: '#DC2626',
          teal: '#0F766E',
          indigo: '#4338CA',
          gold: '#B48A2C',
          lavender: '#7C3AED',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 28px -22px rgba(15, 23, 42, 0.18)',
        lift: '0 2px 4px rgba(15, 23, 42, 0.05), 0 22px 46px -24px rgba(15, 23, 42, 0.28)',
        modal: '0 24px 80px -24px rgba(8, 15, 30, 0.5)',
        passport: '0 24px 60px -22px rgba(12, 10, 36, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.985)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(18px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        floatIn: {
          '0%': { opacity: '0', transform: 'translateY(14px) scale(0.9)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        gaugeSweep: {
          '0%': { strokeDashoffset: '999' },
        },
        flowDash: {
          '0%': { strokeDashoffset: '40' },
          '100%': { strokeDashoffset: '0' },
        },
        scanBeam: {
          '0%': { transform: 'translateX(-140%)' },
          '100%': { transform: 'translateX(440%)' },
        },
        orbitSlow: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        scanVertical: {
          '0%': { transform: 'translateY(-110%)', opacity: '0' },
          '12%': { opacity: '1' },
          '88%': { opacity: '1' },
          '100%': { transform: 'translateY(1100%)', opacity: '0' },
        },
        neonPulse: {
          '0%, 100%': { opacity: '0.65', filter: 'drop-shadow(0 0 4px rgba(0,240,255,0.45))' },
          '50%': { opacity: '1', filter: 'drop-shadow(0 0 12px rgba(0,255,157,0.75))' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 0.18s ease-out',
        slideUp: 'slideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
        slideInRight: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        shimmer: 'shimmer 1.8s linear infinite',
        pulseSoft: 'pulseSoft 1.8s ease-in-out infinite',
        floatIn: 'floatIn 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
        gaugeSweep: 'gaugeSweep 1.1s cubic-bezier(0.16, 1, 0.3, 1) both',
        flowDash: 'flowDash 1.8s linear infinite',
        scanBeam: 'scanBeam 3.8s cubic-bezier(0.4, 0, 0.2, 1) infinite',
        orbitSlow: 'orbitSlow 16s linear infinite',
        scanVertical: 'scanVertical 3.6s cubic-bezier(0.4, 0, 0.2, 1) infinite',
        neonPulse: 'neonPulse 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
