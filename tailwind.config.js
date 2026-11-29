const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        'surface-2': token('surface-2'),
        line: token('line'),
        fg: token('fg'),
        muted: token('muted'),
        faint: token('faint'),
        brand: token('brand'),
        'brand-strong': token('brand-strong'),
        'brand-soft': token('brand-soft'),
        'brand-text': token('brand-text'),
        marker: token('marker'),
        'marker-ink': token('marker-ink'),
        success: token('success'),
        danger: token('danger'),
      },
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next Variable"', 'system-ui', 'sans-serif'],
        display: ['"Archivo Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      // Paper is nearly square; controls are rounder.
      borderRadius: {
        lg: '6px',
        xl: '8px',
        '2xl': '4px',
        '3xl': '4px',
      },
      boxShadow: {
        lift: '0 1px 2px rgb(var(--shadow) / 0.12), 0 18px 36px -20px rgb(var(--shadow) / 0.45)',
      },
    },
  },
  plugins: [],
};
