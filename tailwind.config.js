/** @type {import('tailwindcss').Config} */

// Jeton de couleur défini en variable CSS (canaux RGB) dans src/index.css : les thèmes Clair et
// Sombre ne redéfinissent que des variables, et l'opacité Tailwind (`bg-surface/80`) fonctionne.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  future: {
    // Les variantes hover: ne s'appliquent qu'aux appareils qui savent survoler (souris,
    // trackpad). Sur téléphone, un survol ne reste plus « collé » après un toucher.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        // Inter partout, y compris pour les codes et références : une seule police.
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['Inter', 'system-ui', 'sans-serif'],
      },
      // Inter est une police variable : chaque niveau est un peu plus épais que la valeur usuelle
      // (400, 500, 600). À 14 px, le texte courant paraissait maigre, surtout en gris.
      fontWeight: {
        normal: '480',
        medium: '580',
        semibold: '680',
      },
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.125rem' }],
        sm: ['0.875rem', { lineHeight: '1.25rem' }],
        base: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.625rem', letterSpacing: '-0.011em' }],
        xl: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.014em' }],
        '2xl': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.019em' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem', letterSpacing: '-0.021em' }],
      },
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        'surface-muted': token('surface-muted'),
        line: token('line'),
        'line-strong': token('line-strong'),
        ink: token('ink'),
        'ink-muted': token('ink-muted'),
        accent: token('accent'),
        'accent-hover': token('accent-hover'),
        // Accent utilisé en TEXTE (liens, montants, onglet actif) : plus clair en thème sombre.
        'accent-ink': token('accent-ink'),
        'accent-soft': token('accent-soft'),
        success: token('success'),
        'success-soft': token('success-soft'),
        warning: token('warning'),
        'warning-soft': token('warning-soft'),
        danger: token('danger'),
        'danger-soft': token('danger-soft'),
        // Palettes propres à l'application, à la place de celles de Tailwind : gris presque
        // neutre, bleu profond, et trois couleurs d'état plus sourdes.
        slate: {
          50: '#F7F8F9', 100: '#F0F1F4', 200: '#E2E4E9', 300: '#CBCFD7', 400: '#9AA0AD',
          500: '#656C7B', 600: '#4D5462', 700: '#393F4B', 800: '#252A33', 900: '#171A20', 950: '#0E1014',
        },
        blue: {
          50: '#EEF3FC', 100: '#DAE5F9', 200: '#B8CDF3', 300: '#94B4F1', 400: '#6B97EA',
          500: '#3A6FD6', 600: '#1B4FB5', 700: '#163F92', 800: '#133474', 900: '#112B5D', 950: '#0B1B3C',
        },
        emerald: {
          50: '#EDF7F1', 100: '#D5ECDF', 200: '#ABD9BF', 300: '#79C39A', 400: '#4AAE78',
          500: '#24905A', 600: '#17744A', 700: '#125C3B', 800: '#104A31', 900: '#0D3C28', 950: '#062116',
        },
        amber: {
          50: '#FDF5E6', 100: '#FAE8C4', 200: '#F3D08A', 300: '#EBB551', 400: '#DF9C27',
          500: '#C58312', 600: '#9C6409', 700: '#7E4F08', 800: '#653F0A', 900: '#53340C', 950: '#2E1C05',
        },
        rose: {
          50: '#FDF0EE', 100: '#FADDD9', 200: '#F4B9B2', 300: '#EE9187', 400: '#E5695C',
          500: '#D4463A', 600: '#B5322A', 700: '#942722', 800: '#78211E', 900: '#631E1B', 950: '#360C0A',
        },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(14 16 20 / 0.05)',
        sm: '0 1px 2px 0 rgb(14 16 20 / 0.06)',
        lg: '0 8px 24px -6px rgb(14 16 20 / 0.16), 0 2px 6px -2px rgb(14 16 20 / 0.08)',
        xl: '0 16px 40px -8px rgb(14 16 20 / 0.22), 0 4px 12px -4px rgb(14 16 20 / 0.1)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
    },
  },
  plugins: [],
};
