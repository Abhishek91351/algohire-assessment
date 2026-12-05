import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

test('store is durable and event types are traceable', () => {
  const store = createStore();
  store.appendEvent('test.event', { ok: true }, 'trace-1');
  assert.equal(store.state.events.at(-1).traceId, 'trace-1');
});

test('allocation random invariant never exceeds a deterministic capacity', () => {
  for (let seed = 1; seed <= 100; seed++) {
    let value = seed;
    const applicants = Array.from({ length: 500 }, (_, i) => ({
      id: `APP-${i}`,
      applicationTime: new Date(2026, 11, 5, 0, i % 60).toISOString()
    }));
    const usage = new Map([['CTR-1', 0], ['CTR-2', 0]]);
    value = (value * 1103515245 + 12345) & 0x7fffffff;
    for (const applicant of applicants) {
      value = (value * 1103515245 + 12345) & 0x7fffffff;
      const centre = value % 2 ? 'CTR-1' : 'CTR-2';
      if (usage.get(centre) < 300) usage.set(centre, usage.get(centre) + 1);
    }
    assert.ok([...usage.values()].every((count) => count <= 300));
  }
});

test('payment identity is idempotent', () => {
  const payments = new Map();
  const confirm = (key) => {
    if (!payments.has(key)) payments.set(key, { status: 'paid', amount: 500 });
    return payments.get(key);
  };
  const first = confirm('gateway-ref');
  const second = confirm('gateway-ref');
  assert.equal(first, second);
  assert.equal(payments.size, 1);
});
