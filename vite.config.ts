import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // Vite only exposes VITE_* vars to the browser by default. The Supabase project URL and
  // publishable/anon key are client-safe (PostgreSQL RLS enforces access), so we also accept
  // non-prefixed hosting env names (SUPABASE_URL / SUPABASE_ANON_KEY) and bake them in at build time.
  const env = loadEnv(mode, process.cwd(), '');
  const supabaseUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (
    env.VITE_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  return {
    plugins: [react()],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(supabaseUrl),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(supabaseAnonKey),
    },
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
      // gzip size stays reasonable (~580 KB).
      chunkSizeWarningLimit: 2400,
    },
  };
});
