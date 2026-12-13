/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './components/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Hanken Grotesk"', 'HankenGrotesk_500Medium', 'sans-serif'],
        display: ['"Space Grotesk"', 'SpaceGrotesk_700Bold', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'JetBrainsMono_500Medium', 'monospace'],
      },
      boxShadow: {
        xs: '0 4px 12px rgba(15, 23, 42, 0.04)',
        sm: '0 4px 12px rgba(15, 23, 42, 0.04)',
        md: '0 8px 20px rgba(15, 23, 42, 0.06)',
      },
      colors: {
        border: '#E5E7EB',
        input: '#E5E7EB',
        ring: '#3A8E8C',
        background: '#F5F6F8',
        foreground: '#0B0D10',
        primary: {
          DEFAULT: '#3A8E8C',
          foreground: '#FFFFFF',
          soft: 'rgba(58, 142, 140, 0.12)',
        },
        secondary: {
          DEFAULT: '#0284C7',
          foreground: '#FFFFFF',
          soft: 'rgba(2, 132, 199, 0.12)',
        },
        destructive: {
          DEFAULT: '#DC2626',
          foreground: '#FFFFFF',
        },
        muted: {
          DEFAULT: '#F1F5F9',
          foreground: '#4B5260',
        },
        accent: {
          DEFAULT: '#3A8E8C',
          foreground: '#FFFFFF',
        },
        card: {
          DEFAULT: '#FFFFFF',
          foreground: '#0B0D10',
        },
        sporty: {
          DEFAULT: '#E51B24',
          yellow: '#FFCC00',
        },
      },
    },
  },
  plugins: [],
};
