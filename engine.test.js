const test = require('node:test');
const assert = require('node:assert');
const E = require('./engine');
const { createSeed } = require('./seed');

const errors = (db, r) => E.validate(db, r).filter(i => i.severity === 'error');

test('sample data matches the brief', () => {
  const db = createSeed();
  assert.ok(db.employees.length >= 30);
  const single = db.brands.filter(b => {
    const ids = db.processes.filter(p => p.brandId === b.id).map(p => p.id);
    return new Set(db.assignments.filter(a => a.role === 'primary' && ids.includes(a.processId)).map(a => a.employeeId)).size === 1;
  });
  assert.strictEqual(single.length / db.brands.length, 0.8);
});

test('operating calendars', () => {
  const ix = E.indexDb(createSeed());
  const p = calendar => ({ calendar, minStaff: 1, dayMin: '' });
  const sunday = '2027-01-03', holiday = '2027-01-26';
  assert.strictEqual(E.required(ix, p('ALL'), holiday), 1);
  assert.strictEqual(E.required(ix, p('NO_HOLIDAY'), holiday), 0);
  assert.strictEqual(E.required(ix, p('NO_HOLIDAY'), sunday), 1);
  assert.strictEqual(E.required(ix, p('NO_SUN_HOLIDAY'), sunday), 0);
  assert.strictEqual(E.required(ix, { calendar: 'ALL', minStaff: 2, dayMin: 'Sun=1' }, sunday), 1);
});

for (const month of ['2026-12', '2027-01', '2027-02', '2027-03']) {
  test(`generated roster for ${month} breaks no mandatory rule`, () => {
    const db = createSeed();
    assert.deepStrictEqual(errors(db, E.generate(db, month)), []);
  });
}

test('consecutive months stay valid across the boundary', () => {
  const db = createSeed();
  const jan = E.generate(db, '2027-01');
  assert.deepStrictEqual(errors(db, E.generate(db, '2027-02', jan)), []);
});

test('sick single-brand owner: gaps are flagged and can be resolved', () => {
  const db = createSeed();
  const r = E.generate(db, '2027-01');
  const date = '2027-01-07';
  assert.strictEqual(E.duty(E.indexDb(db), r, 'E09', date).ids.length, 3);
  db.leaves.push({ id: 'T', employeeId: 'E09', from: date, to: date, type: 'UA', status: 'approved' });
  const gaps = E.gaps(E.indexDb(db), r, date);
  assert.strictEqual(gaps.length, 3);
  for (const g of gaps) {
    const { options } = E.suggest(db, r, g.processId, date);
    assert.ok(options.length, 'an option exists for ' + g.processId);
    E.applyOption(db, r, g.processId, date, options[0]);
  }
  assert.strictEqual(E.gaps(E.indexDb(db), r, date).length, 0);
});

test('one of three people away: the rest are re-checked', () => {
  const db = createSeed();
  const r = E.generate(db, '2027-01');
  const team = db.assignments.filter(a => a.processId === 'B22-CS' && a.role === 'primary').map(a => a.employeeId);
  assert.strictEqual(team.length, 2);
  db.leaves.push({ id: 'T', employeeId: team[0], from: '2027-01-12', to: '2027-01-12', type: 'UA', status: 'approved' });
  E.repair(db, r);
  assert.strictEqual(E.gaps(E.indexDb(db), r, '2027-01-12').filter(g => g.processId === 'B22-CS').length, 0);
});

test('impossible requirement is reported, never hidden', () => {
  const db = createSeed();
  db.processes[0].minStaff = 99;
  const found = errors(db, E.generate(db, '2027-01'));
  assert.ok(found.some(i => i.type === 'Coverage' && i.processId === db.processes[0].id));
});

test('untrained people are never suggested', () => {
  const db = createSeed();
  const r = E.generate(db, '2027-01');
  const ret = db.processes.find(p => p.type === 'RET');
  E.suggest(db, r, ret.id, '2027-01-12').options.forEach(o =>
    assert.ok(db.employees.find(e => e.id === o.employeeId).skills.includes('RET')));
});
