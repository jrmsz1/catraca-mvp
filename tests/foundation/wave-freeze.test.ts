import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { parallelWave } = JSON.parse(readFileSync('project-state.json', 'utf8')) as {
  parallelWave: { wave: number; status: string };
};

// Vale até as duas features estarem na main (status "integrated"). Regras de mudança: docs/gates/GATE05.md.
test('arquivos congelados para a wave paralela não mudaram', { skip: parallelWave.status === 'integrated' }, () => {
  const frozen = readFileSync(`docs/gates/wave-${parallelWave.wave}.sha256`, 'utf8').trim().split('\n');
  assert.ok(frozen.length > 50);
  const changed = frozen.filter((line) => {
    const [hash, path] = line.split('  ') as [string, string];
    return createHash('sha256').update(readFileSync(path)).digest('hex') !== hash;
  });
  assert.deepEqual(changed, []);
});
