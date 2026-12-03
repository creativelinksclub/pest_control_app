/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        navy: '#172B4D',
        deep: '#10223A',
        surface: '#C8D8BF',
        cream: '#F7F5E8',
        char: { DEFAULT: '#121815', 2: '#1D2621' },
        lime: '#B4E28A',
        ink: '#14233A',
        muted: '#4B5A52',
        line: '#E4E2D2',
        accent: '#0B8A55',
        brand: { DEFAULT: '#0B8A55', dark: '#086B42', soft: '#E8F7F0', light: '#B4E28A' },
        ok: '#16865B',
        warn: '#D99127',
        bad: '#D84B4B',
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,34,58,0.04), 0 2px 8px rgba(16,34,58,0.04)',
        pop: '0 10px 30px rgba(16,34,58,0.14)',
      },
    },
  },
  plugins: [],
}
