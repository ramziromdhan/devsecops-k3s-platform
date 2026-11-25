/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        vault: {
          dark: '#0B0F17',
          sidebar: '#111827',
          border: '#1E293B',
          accent: '#2563EB',
          accentHover: '#1D4ED8',
          verified: '#059669',
          warning: '#D97706',
          critical: '#DC2626',
        }
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Roboto Mono', 'monospace'],
      }
    },
  },
  plugins: [],
}
