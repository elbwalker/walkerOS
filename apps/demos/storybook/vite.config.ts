import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Opened without its trailing slash, a page would resolve its relative asset
// URLs one folder too high, so it first forwards to the slash URL.
const trailingSlash: Plugin = {
  name: 'demo-trailing-slash',
  transformIndexHtml: () => [
    {
      tag: 'script',
      children:
        "if(!/\\/$|\\.html?$/.test(location.pathname))location.replace(location.pathname+'/'+location.search+location.hash)",
      injectTo: 'head-prepend',
    },
  ],
};

// https://vite.dev/config/
// One HTML entry per demo page; a new demo is one more entry. The pages are
// served under the website's `demos/` path (and its PR previews' prefix), so
// every asset URL is relative.
export default defineConfig({
  base: './',
  plugins: [react(), trailingSlash],
  build: {
    rolldownOptions: {
      input: {
        shop: page('shop/index.html'),
        media: page('media/index.html'),
        careers: page('careers/index.html'),
        leadgen: page('leadgen/index.html'),
        saas: page('saas/index.html'),
        travel: page('travel/index.html'),
      },
    },
  },
});
