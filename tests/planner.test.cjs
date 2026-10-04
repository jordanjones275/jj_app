// Run with: node --test tests/planner.test.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(require('node:path').join(__dirname, '../src/app/planner.ts'), 'utf8');
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const context = { exports: {}, Date };
vm.runInNewContext(javascript, context);
const { newPlan, samplePlans, validatePlan, weatherAt, recommendation, readPlans, writePlans, STORAGE_KEY } = context.exports;
const plan = { ...newPlan(), activityName: 'Test walk', id: 'test' };
const weather = { temperature: 75, rain: 10, wind: 5 };

test('five distinct future sample plans use valid coordinates and fields', () => {
  const plans = samplePlans();
  assert.equal(plans.length, 5);
  assert.equal(new Set(plans.map(item => item.id)).size, 5);
  for (const item of plans) {
    assert.equal(validatePlan(item), '');
    assert.ok(new Date(item.plannedDate).getTime() > Date.now());
  }
});
test('recommendation is good when both limits have room', () => {
  assert.equal(recommendation(plan, weather), 'Good to Go');
});
test('rain exceeding limit means reconsider', () => {
  assert.equal(recommendation(plan, { ...weather, rain: 41 }), 'Reconsider');
});
test('temperature below limit means reconsider', () => {
  assert.equal(recommendation(plan, { ...weather, temperature: 59 }), 'Reconsider');
});
test('exact limits and caution boundaries are included', () => {
  for (const rain of [30, 40]) assert.equal(recommendation(plan, { ...weather, rain }), 'Use Caution');
  for (const temperature of [60, 65]) assert.equal(recommendation(plan, { ...weather, temperature }), 'Use Caution');
});
test('missing forecast never becomes a favorable recommendation', () => {
  assert.equal(recommendation(plan, undefined), 'Unavailable');
});
test('forecast is matched to the hour containing the actual plan instant', () => {
  const start = Date.parse('2026-09-23T16:00:00Z') / 1000;
  const forecast = { hours: [start, start + 3600], temperatures: [70, 80], rain: [10, 30], wind: [4, 8], fetched: '' };
  assert.equal(weatherAt(forecast, '2026-09-23T11:30:00-05:00').temperature, 70);
  assert.equal(weatherAt(forecast, '2026-09-23T12:00:00-05:00').temperature, 80);
  assert.equal(weatherAt(forecast, '2026-09-23T18:00:00Z'), undefined);
  assert.equal(weatherAt({ ...forecast, rain: [null, 30] }, '2026-09-23T16:30:00Z'), undefined);
});
test('input validation rejects missing names, bad dates, coordinates, and limits', () => {
  for (const invalid of [{ activityName: ' ' }, { locationName: '' }, { plannedDate: 'bad' }, { latitude: 91 }, { longitude: -181 }, { maxRainChance: 101 }, { minTemperature: null }]) {
    assert.notEqual(validatePlan({ ...plan, ...invalid }), '');
  }
});
test('local persistence round-trips updates including completed status', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(readPlans(storage), undefined);
  writePlans(storage, [{ ...plan, activityName: 'Edited walk', status: 'completed' }]);
  assert.ok(values.has(STORAGE_KEY));
  assert.equal(readPlans(storage)[0].activityName, 'Edited walk');
  assert.equal(readPlans(storage)[0].status, 'completed');
});
test('invalid saved content and denied storage are surfaced rather than accepted', () => {
  assert.throws(() => readPlans({ getItem: () => '[{"id":"broken"}]' }));
  assert.throws(() => readPlans({ getItem: () => 'not json' }));
  assert.throws(() => writePlans({ setItem: () => { throw new Error('Denied'); } }, [plan]));
});
