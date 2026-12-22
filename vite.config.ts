// =============================================================================
//  vite.config.ts  -  settings for Vite
// =============================================================================
//  Vite is the small tool that serves this project to your browser while you
//  work on it ("npm run dev") and that packs it into a few files when you want
//  to put it on a website ("npm run build").
//
//  You should rarely need to change this file.
// =============================================================================

import { defineConfig } from 'vitest/config';

export default defineConfig({
  // './' makes the built app work from any folder on a web server.
  base: './',

  server: {
    host: 'localhost', // the camera only works on "localhost" or https pages
    port: 5173,
    open: true, // open the browser automatically when you run "npm run dev"
  },

  build: {
    target: 'es2022',
    // Writes the licences of the libraries that are packed into the app.
    license: { fileName: 'licenses.md' },
  },

  // Settings for the automatic tests ("npm test").
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
