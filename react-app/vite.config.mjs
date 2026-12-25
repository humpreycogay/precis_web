import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: ['.', '../lib/articleDates.mjs'] } },
  test: {
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    setupFiles: './src/setupTests.js',
  },
});