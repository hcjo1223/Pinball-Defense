import { defineConfig } from 'vitest/config'

// `base: './'` makes the built bundle path-relative so it works both at a
// domain root and under GitHub Pages' `/<repo>/` sub-path without config changes.
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
