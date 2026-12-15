import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const read = (path: string): string => readFileSync(path, 'utf8');
const unique = (text: string, pattern: RegExp): string[] => [...new Set(text.match(pattern) ?? [])].sort();

interface Feature {
  id: string; name: string; wave: number; status: string; dependencies: string[];
  spec: string; plan: string; contract: string;
  implementedCommit: string | null; evaluatedCommit: string | null; latestEvaluation: string | null;
  evaluationResult: string | null; pendingDependencies: string[]; integrationCommit: string | null; pullRequest: string | null;
}
const state = JSON.parse(read('project-state.json')) as {
  features: Feature[]; crossFeatureVerified: string[]; crossFeaturePending: string[]; completedFeatures: string[]; blockedFeatures: string[]; nextWave: number;
};
const byId = new Map(state.features.map((f) => [f.id, f]));
const prd = read('docs/PRD.md');
const section = (n: number): string => prd.split(/^## /m).find((s) => s.startsWith(`${n}. `))!;
const rows = (text: string, prefix: RegExp): string[][] =>
  text.split('\n').filter((l) => prefix.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

const featureCriteria = rows(section(10), /^\| AC-/);
const crossCriteria = rows(section(11), /^\| XF-/);
const contracts = new Map(state.features.map((f) => [f.id, read(f.contract)]));
const mapping = (id: string): string[][] =>
  rows(contracts.get(id)!.split('## Mapeamento')[1] ?? '', /^\| (AC|XF)-/);
const RULES = Array.from({ length: 13 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`);

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? markdownFiles(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : []);
}

test('há ao menos cinco features, cada uma com spec, plano, contrato e pasta de avaliações', () => {
  assert.ok(state.features.length >= 5);
  for (const f of state.features) {
    for (const path of [f.spec, f.plan, f.contract, `docs/features/${f.id}/evaluations`]) assert.ok(existsSync(path), path);
  }
});

test('waves respeitam as dependências, o que também prova que o grafo é acíclico', () => {
  for (const f of state.features) {
    for (const dep of f.dependencies) assert.ok(byId.get(dep)!.wave < f.wave, `${dep} deve vir antes de ${f.id}`);
  }
});

test('existe uma wave com duas ou mais features', () => {
  const sizes = Map.groupBy(state.features, (f) => f.wave);
  assert.ok([...sizes.values()].some((group) => group.length >= 2));
});

test('PRD e estado declaram as mesmas waves e dependências', () => {
  for (const [id, name, wave, deps] of rows(section(6), /^\| F\d\d /)) {
    const f = byId.get(id!)!;
    assert.deepEqual([f.name, String(f.wave), f.dependencies], [name, wave, deps!.match(/F\d\d/g) ?? []], id);
  }
  const graph = section(8).split('\n').filter((l) => l.includes('-->')).flatMap((l) => {
    const [from, to] = l.split('-->');
    return to!.split('&').map((t) => `${from!.trim()}→${t.trim()}`);
  });
  assert.deepEqual(graph.sort(), state.features.flatMap((f) => f.dependencies.map((d) => `${d}→${f.id}`)).sort());
});

test('cada dependência tem critério cross-feature, e nenhum critério cita aresta inexistente', () => {
  const covered = new Set(crossCriteria.map((r) => r[1]!).filter((e) => e.includes('→')));
  const edges = state.features.flatMap((f) => f.dependencies.map((d) => `${d}→${f.id}`));
  assert.deepEqual([...covered].sort(), edges.sort());
});

test('cada critério de feature está mapeado no contrato da própria feature', () => {
  for (const [id] of featureCriteria) {
    const owner = id!.slice(3, 6);
    assert.ok(mapping(owner).some((r) => r[0] === id), `${id} sem item em ${owner}`);
  }
});

test('cada critério cross-feature está mapeado no contrato que o PRD indica, de uma feature envolvida', () => {
  for (const [id, edge, , , owner] of crossCriteria) {
    assert.ok(edge!.includes(owner!), `${id}: ${owner} não participa de ${edge}`);
    assert.ok(mapping(owner!).some((r) => r[0] === id), `${id} sem item em ${owner}`);
  }
});

test('contratos só mapeiam critérios do PRD e itens que existem', () => {
  const known = new Set([...featureCriteria, ...crossCriteria].map((r) => r[0]));
  for (const f of state.features) {
    const items = new Set(rows(contracts.get(f.id)!, /^\| F\d\d-C/).map((r) => r[0]));
    for (const [criterion, refs] of mapping(f.id)) {
      assert.ok(known.has(criterion), `${f.contract}: ${criterion}`);
      for (const ref of refs!.split(', ')) assert.ok(items.has(ref), `${f.contract}: ${ref}`);
    }
  }
});

test('cada regra R01–R13 está no enunciado, em um critério e na matriz, e a matriz confere com os critérios', () => {
  const brief = read('docs/brief.md');
  const cited = (list: string[][], column: number, rule: string) =>
    list.filter((r) => r[column] === 'R01–R13' ? rule === 'R01' : r[column]!.includes(rule)).map((r) => r[0]!).sort();
  const matrix = new Map(rows(section(12), /^\| R\d\d /).map((r) => [r[0], r]));
  for (const rule of RULES) {
    assert.match(brief, new RegExp(`^${rule}\\. `, 'm'));
    const expected = cited(featureCriteria, 1, rule);
    assert.ok(expected.length > 0, `${rule} sem critério de feature`);
    assert.deepEqual(matrix.get(rule)![1]!.split(', ').sort(), expected, rule);
    assert.deepEqual(matrix.get(rule)![2]!.split(', ').sort(), cited(crossCriteria, 2, rule), rule);
  }
});

test('estado não declara conclusão sem relatório aprovado', () => {
  const ids = (status: string) => state.features.filter((f) => f.status === status).map((f) => f.id);
  assert.deepEqual(state.completedFeatures, ids('done'));
  assert.deepEqual(state.blockedFeatures, ids('blocked'));
  for (const f of state.features) {
    assert.ok(['planned', 'in_progress', 'in_evaluation', 'implemented-awaiting-integration', 'blocked', 'done'].includes(f.status), f.status);
    if (f.latestEvaluation) assert.ok(existsSync(f.latestEvaluation), f.latestEvaluation);
    if (f.status === 'done' || f.status === 'implemented-awaiting-integration') {
      assert.ok(f.latestEvaluation && f.evaluatedCommit && f.integrationCommit, f.id);
      assert.deepEqual([f.evaluationResult, f.implementedCommit], ['PASS', f.evaluatedCommit], f.id);
      assert.equal(f.pendingDependencies.length === 0, f.status === 'done', `${f.id}: pendências e status se contradizem`);
      for (const id of f.pendingDependencies) assert.ok(state.crossFeaturePending.includes(id), `${f.id}: ${id} já foi verificado`);
      const report = read(f.latestEvaluation);
      assert.match(report, /^- Veredito: PASS\s*$/m);
      assert.ok(report.includes(`- Commit avaliado: ${f.evaluatedCommit}`), `${f.id}: relatório de outro commit`);
      const newest = readdirSync(`docs/features/${f.id}/evaluations`).filter((n) => n.endsWith('.md')).sort().at(-1);
      assert.ok(f.latestEvaluation.endsWith(`/${newest}`), `${f.id}: há relatório mais recente`);
    }
  }
});

test('todo critério cross-feature está verificado ou pendente, e só conta como verificado com a feature do contrato aprovada', () => {
  assert.deepEqual([...state.crossFeatureVerified, ...state.crossFeaturePending].sort(), crossCriteria.map((r) => r[0]).sort());
  for (const id of state.crossFeatureVerified) {
    const owner = crossCriteria.find((r) => r[0] === id)![4]!;
    assert.equal(byId.get(owner)!.evaluationResult, 'PASS', id);
  }
});

test('links relativos dos documentos apontam para arquivos existentes', () => {
  for (const file of ['README.md', 'AGENTS.md', 'CLAUDE.md', ...markdownFiles('docs')]) {
    for (const [, target] of read(file).matchAll(/\]\(([^)#\s]+)\)/g)) {
      if (!/^https?:/.test(target!)) assert.ok(existsSync(join(dirname(file), target!)), `${file} → ${target}`);
    }
  }
});

test('AGENTS.md traz os comandos e caminhos reais, e CLAUDE.md aponta para ele', () => {
  const agents = read('AGENTS.md');
  for (const script of ['up', 'down', 'gate', 'seed']) {
    assert.ok(agents.includes(`./scripts/${script}.sh`));
    assert.ok(existsSync(`scripts/${script}.sh`));
  }
  for (const path of unique(agents, /`(docs|apps|packages|tests)\/[\w./-]+`/g)) assert.ok(existsSync(path.slice(1, -1)), path);
  assert.match(read('CLAUDE.md'), /^@AGENTS\.md$/m);
});

test('ADRs têm todas as seções exigidas', () => {
  const files = readdirSync('docs/architecture').filter((f) => f.startsWith('ADR-'));
  assert.equal(files.length, 9);
  for (const file of files) {
    for (const heading of ['Status', 'Contexto', 'Problema', 'Alternativas', 'Decisão', 'Justificativa', 'Consequências', 'Riscos', 'Evidência esperada']) {
      assert.ok(read(join('docs/architecture', file)).includes(`**${heading}.**`), `${file}: ${heading}`);
    }
  }
});
