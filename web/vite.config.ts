import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The dev server stays on 5173: the API's CORS_ORIGINS allows exactly that origin.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
