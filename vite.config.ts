import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    // Recharts, React, Supabase client, QR codec and the icon set are bundled into the single app chunk;
    // gzip size stays reasonable (~550 KB).
    chunkSizeWarningLimit: 2400,
  },
});
