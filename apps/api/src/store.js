import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';

const dataFile = process.env.DATA_FILE || path.join(process.cwd(), 'data', 'parikshahub.json');
const { Pool } = pg;

function freshState() {
  return {
    seed: 20261205,
    applications: [],
    payments: {},
    seats: {},
    admitCards: {},
    sheets: {},
    reviewQueue: [],
    answerKeys: [{
      id: 'key-v1',
      version: 1,
      answers: {},
      status: 'provisional'
    }],
    objections: {},
    marks: {},
    result: null,
    revisions: [],
    notifications: {},
    events: [],
    jobs: [],
    attendance: {},
    departments: [
      { id: 'dept-transport', name: 'Transport Department' },
      { id: 'dept-health', name: 'Health Department' },
      { id: 'dept-education', name: 'Education Department' }
    ]
  };
}

export function createStore() {
  let state = freshState();
  const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;
  let pendingWrite = Promise.resolve();
  let persistenceError = null;
  let dbStatus = pool ? 'connecting' : 'durable-json-fallback';
  let journalTimer;
  const persist = () => {
    if (pool) {
      const snapshot = JSON.stringify(state);
      pendingWrite = pendingWrite.then(() =>
        pool.query(
          'INSERT INTO pariksha_state (id, data, updated_at) VALUES (1, $1::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()',
          [snapshot]
        )
      ).then(() => { persistenceError = null; }).catch((error) => {
        persistenceError = error.message;
        console.error('Failed to persist application state to PostgreSQL:', error);
      });
      return pendingWrite;
    }
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    clearTimeout(journalTimer);
    journalTimer = setTimeout(() => {
      fs.writeFileSync(dataFile, JSON.stringify(state, null, 2));
    }, 5);
    return Promise.resolve();
  };
  const save = (mutation) => {
    mutation(state);
    return persist();
  };
  const appendEvent = (type, payload, traceId) => {
    state.events.push({
      id: crypto.randomUUID(),
      type,
      traceId: traceId || crypto.randomUUID(),
      payload,
      occurredAt: new Date().toISOString(),
      shapeVersion: 1
    });
  };
  return {
    get state() { return state; },
    get dbStatus() { return dbStatus; },
    get persistenceError() { return persistenceError; },
    async initialize() {
      if (!pool) {
        fs.mkdirSync(path.dirname(dataFile), { recursive: true });
        if (fs.existsSync(dataFile)) {
          Object.assign(state, JSON.parse(fs.readFileSync(dataFile, 'utf8')));
        }
        dbStatus = 'durable-json-fallback';
        return;
      }
      await pool.query(`CREATE TABLE IF NOT EXISTS pariksha_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      const result = await pool.query('SELECT data FROM pariksha_state WHERE id = 1');
      if (result.rows[0]) {
        Object.assign(state, result.rows[0].data);
      } else {
        await pool.query('INSERT INTO pariksha_state (id, data) VALUES (1, $1::jsonb)', [JSON.stringify(state)]);
      }
      dbStatus = 'postgresql';
    },
    save,
    persist,
    appendEvent,
    reset() {
      const fresh = freshState();
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, fresh);
      return persist();
    }
  };
}
