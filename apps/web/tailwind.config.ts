import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/hooks/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#ffb347',
          500: '#f97316',
          600: '#f45d01',
          700: '#c94b00',
        },
        accent: '#ffb347',
        ink: '#172033',
        canvas: '#fff7ed',
        surface: '#ffffff',
        ok: '#16a34a',
        danger: '#dc2626',
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(23, 32, 51, 0.05), 0 8px 24px rgba(244, 93, 1, 0.04)',
        elevated: '0 4px 12px rgba(23, 32, 51, 0.06), 0 16px 36px rgba(244, 93, 1, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
