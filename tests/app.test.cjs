const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadApp(overrides) {
  function load(name) {
    const source = fs.readFileSync(path.join(__dirname, '../src/app', name + '.ts'), 'utf8');
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true } }).outputText;
    const context = {
      exports: {}, window: { addEventListener() {} }, navigator: { onLine: true }, URLSearchParams, AbortSignal, Date, setInterval: () => 1,
      document: { addEventListener() {} }, ...overrides,
      require: name => name === '@angular/core' ? { Component: () => target => target } : name === './plan-cloud' ? {} : load('planner'),
    };
    vm.runInNewContext(output, context);
    return context.exports;
  }
  return new (load('app.component').AppComponent)({ run: callback => callback() }, { start: async () => {}, stop() {} });
}
const response = { ok: true, json: async () => ({ hourly: { time: [1], temperature_2m: [70], precipitation_probability: [10], wind_speed_10m: [5] } }) };

test('new coordinates requested during an active fetch are fetched by queued refresh', async () => {
  let finishFirst;
  const urls = [];
  const app = loadApp({ fetch: url => {
    urls.push(url);
    return urls.length === 1 ? new Promise(resolve => finishFirst = resolve) : Promise.resolve(response);
  } });
  const initial = app.refresh();
  app.place = { locationName: 'New place', latitude: 41, longitude: -97 };
  await app.refresh();
  finishFirst(response);
  await initial;
  assert.equal(urls.length, 2);
  assert.match(urls[1], /latitude=41&longitude=-97/);
  assert.ok(app.forecasts['41,-97']);
  assert.equal(app.loading, false);
});

test('readable local plans are preserved for optional import without rewriting storage', async () => {
  let writes = 0;
  const saved = { id: 'saved', activityName: 'Existing user plan', locationName: 'Lincoln', plannedDate: '2026-10-01T16:00', latitude: 40, longitude: -96, maxRainChance: 40, minTemperature: 60, status: 'scheduled' };
  const app = loadApp({ fetch: async () => response, localStorage: {
    getItem: () => JSON.stringify([saved]),
    setItem: () => { writes++; throw new Error('Read only'); },
  } });
  app.ngOnInit();
  assert.equal(app.legacyPlans[0].activityName, 'Existing user plan');
  assert.equal(app.plans.length, 0);
  assert.equal(writes, 0);
});
