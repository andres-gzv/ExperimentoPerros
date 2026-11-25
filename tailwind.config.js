/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        uv: {
          blue: '#002B49',
          lightBlue: '#0072CE',
          accent: '#00A3E0',
          sand: '#F4F5F7'
        }
      }
    },
  },
  plugins: [],
}
