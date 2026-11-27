/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        sev: {
          immediate: '#EF4444',
          directional: '#F59E0B',
          early: '#EAB308',
          cleared: '#10B981',
          filtered: '#64748B',
          corridor: '#06B6D4',
        },
      },
      keyframes: {
        radar: { '0%': { transform: 'scale(0.6)', opacity: '0.9' }, '100%': { transform: 'scale(2.4)', opacity: '0' } },
      },
      animation: { radar: 'radar 1.6s ease-out infinite' },
    },
  },
  plugins: [],
};
