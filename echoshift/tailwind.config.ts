import type { Config } from 'tailwindcss';

/**
 * ECHOSHIFT forensic palette.
 * Legacy token names (cyan-echo, violet-echo, ink, panel) are kept so existing components inherit the new system:
 *   cyan-echo   -> forensic amber   (investigation highlight / primary action)
 *   violet-echo -> muted steel blue (inferred / secondary)
 *   rose        -> threat red       (genuine threats only)
 *   emerald     -> verification green
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#080C12',
        surface: '#101720',
        panel: '#141E29',
        steel: { DEFAULT: '#526B85', light: '#7C94AF', pale: '#A9BACB' },
        cyan: { echo: '#E6A23C', 300: '#F0C27A', 400: '#E6A23C', 500: '#C98A27' },
        violet: { echo: '#7C94AF', 300: '#A9BACB', 400: '#8CA2BA' },
        sky: { 300: '#A9BACB', 400: '#7C94AF' },
        amber: { 50: '#FDF5E6', 100: '#F8E3BE', 200: '#F3D197', 300: '#EDBE6E', 400: '#E6A23C', 500: '#CF8C26', 800: '#6B4614', 900: '#4A300D' },
        rose: { 100: '#F8D4D4', 200: '#F1ABAB', 300: '#EA8585', 400: '#E66A6A', 500: '#E05252' },
        emerald: { 100: '#CDEFE0', 200: '#A0E0C6', 300: '#73D1AB', 400: '#42B883' },
        slate: { 100: '#E5EAF0', 200: '#CBD3DC', 300: '#B4BECA', 400: '#8794A3', 500: '#667587', 600: '#4B5968', 700: '#33404E', 800: '#1E2935', 900: '#141E29' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Tighter radii across the whole product: precise, instrument-like surfaces instead of soft rounded cards.
      borderRadius: { sm: '2px', DEFAULT: '3px', md: '3px', lg: '4px', xl: '4px', '2xl': '6px', '3xl': '6px' },
      boxShadow: { glow: '0 0 0 1px rgba(230,162,60,.35)' },
    },
  },
  plugins: [],
} satisfies Config;
