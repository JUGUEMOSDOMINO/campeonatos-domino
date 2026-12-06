import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

// Pruebas locales: Workers (workerd) y D1 simulados con Miniflare. Sin cuenta de Cloudflare ni red.
export default defineConfig(async () => {
  const migraciones = await readD1Migrations('./migrations');
  return {
    plugins: [cloudflareTest({
      wrangler: { configPath: './wrangler.toml' },
      miniflare: { bindings: { MIGRACIONES: migraciones } },
    })],
    test: { setupFiles: ['./test/aplicar-migraciones.js'], include: ['test/**/*.test.js'] },
  };
});
