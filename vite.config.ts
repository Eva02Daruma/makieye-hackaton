import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'

import { cloudflare } from "@cloudflare/vite-plugin";
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cloudflare()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src/importedFromAgentStarter'),
      'node:async_hooks': path.resolve(process.cwd(), 'src/shims/async_hooks.ts'),
      '@vercel/oidc': path.resolve(process.cwd(), 'src/shims/vercel-oidc.ts'),
    }
  },
  optimizeDeps: {
    exclude: [],
    esbuildOptions: {
      tsconfigRaw: {
        compilerOptions: {
          experimentalDecorators: true,
        }
      }
    }
  },
  esbuild: {
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
      }
    }
  },
  build: {
    rollupOptions: {
    }
  }
})