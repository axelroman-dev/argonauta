import { svelte } from '@sveltejs/vite-plugin-svelte'
// `bun run dev`: el panel con recarga en caliente, con la API de un `bun start` con ADMIN_PASSWORD
export default { base: '/admin/', plugins: [svelte()], build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } }, server: { proxy: { '/admin/api': 'http://127.0.0.1:8787' } } }
