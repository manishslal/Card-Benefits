import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
const root = fileURLToPath(new URL('../../../', import.meta.url));
export default defineConfig({
  plugins: [{ name: 'browser-only-benefits-barrel', enforce: 'pre', transform(code, id) { if (id.endsWith('/src/features/benefits/index.ts')) return "export { AddBenefitModal, EditBenefitModal, DeleteBenefitConfirmationDialog, BenefitsGrid, BenefitHistoryTimeline } from './components';"; if (id.endsWith('/src/features/benefits/components/index.ts')) return code.replace("export { default as BenefitTable } from './BenefitTable';", ''); } }],
  root: fileURLToPath(new URL('.', import.meta.url)),
  define: { global: 'globalThis', 'process.env.NODE_ENV': JSON.stringify('development') },
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: { alias: {
    'next/navigation': fileURLToPath(new URL('./navigation.ts', import.meta.url)),
    'next/link': fileURLToPath(new URL('./link.tsx', import.meta.url)),
    '@': `${root}src`,
  } },
  css: { postcss: { plugins: [tailwindcss({ config: `${root}tailwind.config.js`, content: [`${root}src/**/*.{js,ts,jsx,tsx,mdx}`] }), autoprefixer()] } },
  server: { hmr: false, host: '127.0.0.1', port: 4178, strictPort: true, fs: { allow: [root] } },
});
