import test from 'node:test';
import assert from 'node:assert/strict';
import { creativeBenchmarkPrompt, audienceDiscoveryPrompt } from '../scripts/gerard-creative-benchmarks.mjs';

test('discovery guidance works even without Publisher references', () => {
  const prompt = creativeBenchmarkPrompt([]).join(' ');
  assert.match(prompt, /0–2 secondes/);
  assert.match(prompt, /human, assisted, autonomous, unknown/);
  assert.match(prompt, /ne la rend pas autonome/);
  assert.match(prompt, /données vérifiées/);
  assert.deepEqual(creativeBenchmarkPrompt(), audienceDiscoveryPrompt());
});

test('benchmark guidance preserves discovery and reference evidence', () => {
  const ref = { project: 'example', views: 10, measuredAt: '2026-12-13', duration: '0:20', experiment: 'Test' };
  const prompt = creativeBenchmarkPrompt([ref]);
  assert.deepEqual(prompt.slice(0, audienceDiscoveryPrompt().length), audienceDiscoveryPrompt());
  assert.match(prompt.join(' '), /example · 10 vues/);
});
