import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        swiggy: {
          orange: '#FF5200',
          'orange-hover': '#E64A00',
          'orange-tint': '#FFF1EA',
          'orange-soft': '#FFD9C7',
          white: '#FFFFFF',
          'text-primary': '#282C3F',
          'text-body': '#3D4152',
          'text-secondary': '#686B78',
          'text-muted': '#93959F',
          border: '#E9E9EB',
          'bg-grey': '#F1F1F6',
          green: '#60B246',
          'green-tint': '#EFF8EC',
          'green-border': '#BFE3B4',
          'green-dark': '#2B6919',
          red: '#D43D40',
          'red-tint': '#FDECEC',
          'red-border': '#F3B8B9',
          'red-dark': '#A12427',
          yellow: '#FFB54A',
          'yellow-tint': '#FFF7E8',
          'yellow-border': '#FFE0AD',
          'yellow-dark': '#855200',
        },
      },
      fontFamily: {
        sans: ['"Proxima Nova"', 'Inter', '"Segoe UI"', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        btn: '8px',
        input: '8px',
        card: '12px',
        'card-lg': '16px',
      },
      boxShadow: {
        'swiggy-card': '0 2px 8px rgba(40, 44, 63, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
