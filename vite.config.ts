import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

/**
 * Chunks de fornecedor (Complemento §29): bibliotecas estáveis ficam em
 * chunks próprios, com cache longo no navegador, e as pesadas de uso
 * pontual (pdf-lib, qrcode) só são baixadas pelas páginas preguiçosas
 * que as importam — nunca pelo bundle inicial.
 */
function vendorChunk(id: string): string | undefined {
  if (!id.includes('node_modules')) return undefined;
  if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
    return 'vendor-react';
  }
  if (id.includes('node_modules/@supabase/')) return 'vendor-supabase';
  if (id.includes('node_modules/@tanstack/')) return 'vendor-query';
  // Só pdf-lib: suas dependências (pako, tslib) ficam no chunking
  // automático — tslib também é usado pelo Supabase e forçá-lo aqui
  // arrastava o chunk de PDF para o preload inicial.
  if (id.includes('node_modules/pdf-lib/')) return 'vendor-pdf';
  if (/node_modules\/(qrcode|dijkstrajs|encode-utf8|pngjs|yargs)\//.test(id)) {
    return 'vendor-qrcode';
  }
  return undefined;
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: vendorChunk,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
  },
});
