import { defineConfig } from '@playwright/test';
import { requireEnv } from '@catraca/api/config.ts';

/** Produto real no ar, Chromium real, sem mocks. Executado em container por scripts/gate.sh. */
export default defineConfig({
  testDir: '..',
  outputDir: '../../test-results/playwright',
  timeout: 120_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: 3,
  forbidOnly: true,
  reporter: [['list'], ['json', { outputFile: '../../test-results/report.json' }]],
  // Capturas automáticas e traces gravariam senha e cartão digitados: a evidência é a de support.ts, com máscara.
  use: { baseURL: requireEnv('WEB_URL'), browserName: 'chromium', screenshot: 'off', trace: 'off', video: 'off' },
  projects: [
    { name: 'telas', testMatch: 'browser/*.spec.ts' },
    { name: 'fluxo-do-avaliador', testMatch: 'evaluator-flow/*.spec.ts' },
  ],
});
