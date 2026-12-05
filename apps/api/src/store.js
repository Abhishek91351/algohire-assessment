import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataFile = process.env.DATA_FILE || path.join(process.cwd(), 'data', 'parikshahub.json');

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
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  let state = freshState();
  if (fs.existsSync(dataFile)) {
    try { state = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch {}
  }
  let journalTimer;
  const persist = () => {
    clearTimeout(journalTimer);
    journalTimer = setTimeout(() => {
      fs.writeFileSync(dataFile, JSON.stringify(state, null, 2));
    }, 5);
  };
  const save = (mutation) => {
    mutation(state);
    persist();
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
    save,
    persist,
    appendEvent,
    reset() {
      state = freshState();
      persist();
    }
  };
}
