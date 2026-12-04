export default {
  plugins: {
    // Tailwind's optimizer reprints the CSS and marks every rule as from
    // src/index.css, so Vite resolves explorer's `./fonts/` urls there and
    // ships them unresolved (404). Unoptimized, each rule keeps its file;
    // Vite still minifies.
    '@tailwindcss/postcss': { optimize: false },
  },
};
