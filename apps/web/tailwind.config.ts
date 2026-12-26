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
        canvas: '#fff9f2',
        cream: '#fff2e2',
        linen: '#f7ece0',
        surface: '#ffffff',
        ok: '#16a34a',
        danger: '#dc2626',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(23, 32, 51, 0.04), 0 8px 24px rgba(23, 32, 51, 0.04)',
        elevated: '0 6px 20px rgba(23, 32, 51, 0.06), 0 20px 44px rgba(244, 93, 1, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
