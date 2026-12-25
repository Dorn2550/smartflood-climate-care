/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        tv: {
          green: '#00A651',
          deep: '#0B4A2B',
          ink: '#0F1F17',
          mist: '#F4F6F8',
          amber: '#FFB800',
          red: '#EF4444',
          sky: '#2F8FD8',
        },
      },
    },
  },
  plugins: [],
};
