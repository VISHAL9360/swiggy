import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        swiggy: {
          orange: '#FC8019',
          'orange-hover': '#E56F0F',
          'orange-tint': '#FFF3E8',
          'orange-soft': '#FFD6B0',
          navy: '#282C3F',
          white: '#FFFFFF',
          'text-primary': '#282C3F',
          'text-body': '#3D4152',
          'text-secondary': '#686B78',
          'text-muted': '#93959F',
          border: '#E8E8EE',
          'bg-grey': '#F6F6F9',
          green: '#1BA672',
          'green-tint': '#ECFDF5',
          'green-border': '#A7F3D0',
          'green-dark': '#065F46',
          red: '#D43D40',
          'red-tint': '#FEF2F2',
          'red-border': '#FECACA',
          'red-dark': '#991B1B',
          yellow: '#F59E0B',
          'yellow-tint': '#FFFBEB',
          'yellow-border': '#FDE68A',
          'yellow-dark': '#92400E',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', '"Segoe UI"', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        btn: '10px',
        input: '10px',
        card: '14px',
        'card-lg': '20px',
      },
      boxShadow: {
        'swiggy-card': '0 2px 12px rgba(40, 44, 63, 0.06)',
        'swiggy-hover': '0 10px 28px rgba(40, 44, 63, 0.11)',
        'swiggy-nav': '0 2px 14px rgba(40, 44, 63, 0.07)',
      },
      keyframes: {
        fadeInUp: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        'fade-in-up': 'fadeInUp 220ms ease-out',
      },
    },
  },
  plugins: [],
};

export default config;
