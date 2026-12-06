/**
 * HSK 3.0 Nightly Studio — Tailwind CLI config (v3.4.17, static build).
 *
 * - darkMode: 'class' (toggled via <html class="dark">) — matches the inline
 *   <script> in index.html that reads localStorage theme before paint.
 * - semanticTokens: every colour used in the HTML/JS templates is mapped to a
 *   CSS Variable so light/dark mode can swap meanings without recompiling.
 *
 * Source CSS:  src/styles/main.css
 * Compiled to: assets/styles.css  (run: `npm run build:css`)
 */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.js'
  ],
  theme: {
    extend: {
      colors: {
        lacquer: 'var(--bg-outer)',
        'lacquer-deep': 'var(--bg-outer-2, var(--bg-outer))',
        main: 'var(--bg-main)',
        card: 'var(--bg-card)',
        inset: 'var(--bg-inset)',
        hair: 'var(--border-hair)',
        ink: 'var(--text-main)',
        muted: 'var(--text-muted)',
        jade: 'var(--accent-jade)',
        gold: 'var(--accent-gold)',
        danger: 'var(--status-danger)',
        freeze: 'var(--status-freeze)',
        'jade-solid': 'var(--accent-jade)',
        'gold-solid': 'var(--accent-gold)',
        'danger-solid': 'var(--status-danger)',
        'slatejade': 'var(--bg-card)',
        'ivory': 'var(--ivory)',
        'heatmap-empty': 'var(--heatmap-empty)',
        'ring-track': 'var(--ring-track)'
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', '"Noto Sans SC"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        zh: ['"Noto Sans SC"', '"Be Vietnam Pro"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      maxWidth: {
        phone: '440px'
      }
    }
  },
  plugins: []
};
