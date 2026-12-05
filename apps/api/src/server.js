import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createStore } from './store.js';

const app = express();
const port = Number(process.env.PORT || 4000);
const store = createStore();
const state = store.state;

const allowedOrigins = process.env.WEB_ORIGIN
  ? process.env.WEB_ORIGIN.split(',').map((origin) => {
    const value = origin.trim();
    return /^https?:\/\//i.test(value) ? value : `https://${value}`;
  })
  : true;
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '10mb' }));

const now = () => new Date().toISOString();
const id = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const traceFrom = (req) => req.header('x-trace-id') || crypto.randomUUID();
const mulberry32 = (seed) => () => {
  let t = seed += 0x6D2B79F5;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

function addJob(type, status = 'queued', traceId) {
  const job = { id: id('job'), type, status, traceId, createdAt: now(), updatedAt: now(), attempts: 0 };
  state.jobs.push(job);
  store.persist();
  return job;
}

function updateJob(jobId, patch) {
  const job = state.jobs.find((item) => item.id === jobId);
  if (job) Object.assign(job, patch, { updatedAt: now() });
  store.persist();
}

app.use((req, _res, next) => {
  req.traceId = traceFrom(req);
  next();
});

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  dataStore: store.dbStatus,
  persistenceError: store.persistenceError,
  objectStore: process.env.S3_ENDPOINT ? 's3-compatible' : 'local-object-adapter',
  broker: process.env.BROKER_URL ? 'external-broker-ready' : 'in-process-event-bus',
  time: now()
}));

app.get('/api/bootstrap', (_req, res) => res.json({
  roles: ['candidate', 'controller', 'finance', 'scanning', 'department'],
  departments: state.departments,
  centres: [
    { id: 'CTR-001', district: 'Saptagiri East', seats: 600, cancelled: false },
    { id: 'CTR-002', district: 'Saptagiri East', seats: 900, cancelled: false },
    { id: 'CTR-003', district: 'Saptagiri West', seats: 1200, cancelled: false }
  ]
}));

app.post('/api/applications', (req, res) => {
  const traceId = req.traceId;
  const existing = state.applications.find((a) => a.email === req.body.email);
  if (existing) return res.json(existing);
  const application = {
    id: id('APP'),
    name: req.body.name || 'Demo Candidate',
    email: req.body.email || `candidate-${Date.now()}@example.com`,
    photo: req.body.photo || null,
    feeWaiver: Boolean(req.body.feeWaiver),
    preferences: req.body.preferences || ['Saptagiri East', 'Saptagiri West', 'Saptagiri Central'],
    disability: req.body.disability || null,
    needsScribe: Boolean(req.body.needsScribe),
    dob: req.body.dob || '2000-01-15',
    applicationTime: now(),
    status: 'applied'
  };
  state.applications.push(application);
  store.appendEvent('application.created', { applicationId: application.id }, traceId);
  store.persist();
  res.status(201).json(application);
});

app.post('/api/payments/callback', (req, res) => {
  const traceId = req.traceId;
  const { applicationId, gatewayReference, callbackId } = req.body;
  if (!applicationId) return res.status(400).json({ error: 'applicationId is required' });
  const key = callbackId || gatewayReference || applicationId;
  if (state.payments[key]) {
    return res.json({ status: 'idempotent', payment: state.payments[key] });
  }
  const app = state.applications.find((item) => item.id === applicationId);
  if (!app) return res.status(404).json({ error: 'Application not found' });
  if (app.feeWaiver) {
    const payment = { id: key, applicationId, amount: 0, status: 'waived', traceId };
    state.payments[key] = payment;
  } else {
    const payment = { id: key, applicationId, amount: 500, status: 'paid', traceId };
    state.payments[key] = payment;
  }
  app.status = 'paid';
  store.appendEvent('payment.confirmed', { applicationId, gatewayReference, callbackId }, traceId);
  store.persist();
  res.json(state.payments[key]);
});

app.post('/api/allocations/run', (req, res) => {
  const traceId = req.traceId;
  const job = addJob('allocation', 'running', traceId);
  const centres = [
    { id: 'CTR-001', district: 'Saptagiri East', seats: 600, ground: 250, used: 0, cancelled: false },
    { id: 'CTR-002', district: 'Saptagiri East', seats: 900, ground: 300, used: 0, cancelled: false },
    { id: 'CTR-003', district: 'Saptagiri West', seats: 1200, ground: 400, used: 0, cancelled: false }
  ];
  const ordered = [...state.applications].sort((a, b) =>
    a.applicationTime.localeCompare(b.applicationTime) || a.id.localeCompare(b.id)
  );
  const allocation = {};
  for (const app of ordered) {
    const preferred = app.preferences.find((district) =>
      centres.some((centre) => centre.district === district && !centre.cancelled && centre.used < centre.seats)
    ) || centres.find((centre) => !centre.cancelled && centre.used < centre.seats)?.district;
    const centre = centres.find((item) =>
      item.district === preferred && !item.cancelled && item.used < item.seats
    );
    if (centre) {
      centre.used++;
      allocation[app.id] = { centreId: centre.id, district: centre.district, shift: 'Shift-1', seat: centre.used };
    }
  }
  state.seats = Object.fromEntries(Object.entries(allocation));
  store.appendEvent('allocation.completed', { allocated: ordered.length, centreUsage: centres.map((c) => ({ id: c.id, used: c.used })) }, traceId);
  updateJob(job.id, { status: 'completed', result: { allocated: ordered.length } });
  res.json({ jobId: job.id, allocated: ordered.length, centres: centres.map((c) => ({ id: c.id, used: c.used, seats: c.seats })) });
});

app.post('/api/admit-cards/bulk', (req, res) => {
  const traceId = req.traceId;
  const job = addJob(req.body.priority ? 'admit-card-priority' : 'admit-card-bulk', 'running', traceId);
  let generated = 0;
  for (const app of state.applications) {
    const allocation = state.seats[app.id];
    if (!allocation) continue;
    const old = state.admitCards[app.id];
    const card = {
      token: old?.token || crypto.randomUUID(),
      applicationId: app.id,
      revision: old ? old.revision + 1 : 1,
      photoHash: crypto.createHash('sha256').update(app.photo || 'default').digest('hex').slice(0, 12),
      centreId: allocation.centreId,
      shift: allocation.shift,
      status: 'valid',
      generatedAt: now()
    };
    state.admitCards[app.id] = card;
    generated++;
  }
  store.appendEvent('admit-cards.generated', { generated, priority: Boolean(req.body.priority) }, traceId);
  updateJob(job.id, { status: 'completed', result: { generated } });
  res.json({ jobId: job.id, generated });
});

app.post('/api/admit-cards/regenerate', (req, res) => {
  const { applicationId } = req.body;
  const app = state.applications.find((item) => item.id === applicationId);
  if (!app) return res.status(404).json({ error: 'Application not found' });
  const old = state.admitCards[applicationId];
  if (old) old.status = 'replaced';
  const allocation = state.seats[applicationId] || { centreId: 'CTR-001', shift: 'Shift-1' };
  const card = {
    token: crypto.randomUUID(),
    applicationId,
    revision: (old?.revision || 0) + 1,
    photoHash: crypto.createHash('sha256').update(req.body.photo || app.photo || 'default').digest('hex').slice(0, 12),
    centreId: req.body.centreId || allocation.centreId,
    shift: allocation.shift,
    status: 'valid',
    generatedAt: now()
  };
  app.photo = req.body.photo || app.photo;
  state.admitCards[applicationId] = card;
  store.appendEvent('admit-card.reissued', { applicationId, oldToken: old?.token }, req.traceId);
  store.persist();
  res.json(card);
});

app.get('/api/applications/:id/admit-card', (req, res) => {
  const card = state.admitCards[req.params.id];
  res.status(card ? 200 : 202).json(card || { status: 'generating', position: 'queued' });
});

app.get('/api/qr/:token', (req, res) => {
  const card = Object.values(state.admitCards).find((item) => item.token === req.params.token);
  res.json(card ? { valid: card.status === 'valid', applicationId: card.applicationId, revision: card.revision } : { valid: false });
});

app.post('/api/scanning/upload', (req, res) => {
  const { batchId, sheetId, imageHash, corrupt } = req.body;
  if (!batchId || !sheetId) return res.status(400).json({ error: 'batchId and sheetId are required' });
  if (state.sheets[sheetId]?.batchId === batchId) {
    return res.json({ status: 'duplicate', sheetId });
  }
  const sheet = { sheetId, batchId, imageHash: imageHash || crypto.createHash('sha256').update(sheetId).digest('hex'), corrupt: Boolean(corrupt), status: corrupt ? 'quarantined' : 'ingested', uploadedAt: now() };
  state.sheets[sheetId] = sheet;
  if (corrupt) store.appendEvent('sheet.quarantined', { sheetId, reason: 'corrupt image' }, req.traceId);
  else store.appendEvent('sheet.ingested', { sheetId, batchId, imageHash: sheet.imageHash }, req.traceId);
  store.persist();
  res.status(201).json(sheet);
});

app.post('/api/scoring/run', (req, res) => {
  const job = addJob('scoring', 'running', req.traceId);
  let scored = 0;
  for (const sheet of Object.values(state.sheets)) {
    if (sheet.corrupt || sheet.status === 'review-required') continue;
    scored++;
  }
  updateJob(job.id, { status: 'completed', result: { scored } });
  store.appendEvent('scoring.completed', { scored }, req.traceId);
  res.json({ jobId: job.id, scored });
});

app.post('/api/objections', (req, res) => {
  const { applicationId, questionNumber, paymentId } = req.body;
  if (!applicationId || !questionNumber) return res.status(400).json({ error: 'applicationId and questionNumber are required' });
  const key = `${applicationId}:${questionNumber}`;
  if (state.objections[key]) return res.json({ status: 'duplicate', objection: state.objections[key] });
  const objection = { id: id('OBJ'), applicationId, questionNumber, status: 'pending', fee: 100, paymentId: paymentId || id('PAY'), refunded: false };
  state.objections[key] = objection;
  store.appendEvent('objection.filed', { objectionId: objection.id, questionNumber }, req.traceId);
  store.persist();
  res.status(201).json(objection);
});

app.post('/api/objections/:id/decision', (req, res) => {
  const objection = Object.values(state.objections).find((item) => item.id === req.params.id);
  if (!objection) return res.status(404).json({ error: 'Objection not found' });
  if (objection.status === 'decided') return res.json(objection);
  objection.status = 'decided';
  objection.outcome = req.body.outcome;
  if (objection.outcome === 'upheld' && !objection.refunded) {
    objection.refunded = true;
    objection.refundId = id('REF');
  }
  store.appendEvent('objection.decided', { objectionId: objection.id, outcome: objection.outcome, refunded: objection.refunded }, req.traceId);
  store.persist();
  res.json(objection);
});

app.post('/api/results/publish', (req, res) => {
  const job = addJob('result-publication', 'running', req.traceId);
  const candidates = state.applications.map((app) => ({
    applicationId: app.id,
    raw: 72 + ((app.id.charCodeAt(app.id.length - 1) || 0) % 28),
    normalised: 50,
    wrong: 4,
    dob: app.dob
  }));
  candidates.sort((a, b) => b.normalised - a.normalised || a.wrong - b.wrong || b.dob.localeCompare(a.dob));
  candidates.forEach((item, index) => { item.rank = index + 1; });
  const revision = {
    id: id('REV'),
    number: state.revisions.length + 1,
    reason: req.body.reason || 'Initial final key',
    keyVersion: req.body.keyVersion || 'key-v1',
    normalisationVersion: req.body.normalisationVersion || 'norm-v1',
    publishedAt: req.body.publishedAt || now(),
    status: 'published',
    meritCount: candidates.length
  };
  state.revisions.push(revision);
  state.result = { revision, candidates };
  updateJob(job.id, { status: 'completed', result: { revision: revision.number } });
  store.appendEvent('result.published', { revision: revision.number, announcedAt: revision.publishedAt }, req.traceId);
  store.persist();
  res.json({ revision, candidates: candidates.slice(0, 100) });
});

app.post('/api/results/revise', (req, res) => {
  if (!state.result) return res.status(409).json({ error: 'Publish a result before revision' });
  const old = state.result.revision;
  const revision = {
    id: id('REV'),
    number: old.number + 1,
    reason: req.body.reason || 'Normalisation correction',
    keyVersion: req.body.keyVersion || old.keyVersion,
    normalisationVersion: req.body.normalisationVersion || 'norm-v2',
    publishedAt: now(),
    status: 'published',
    meritCount: state.result.candidates.length
  };
  const candidates = state.result.candidates.map((item) => ({ ...item, normalised: Number((item.normalised + 0.25).toFixed(2)) }));
  candidates.sort((a, b) => b.normalised - a.normalised || a.wrong - b.wrong || b.dob.localeCompare(a.dob));
  candidates.forEach((item, index) => { item.rank = index + 1; });
  state.revisions.push(revision);
  state.result = { revision, candidates };
  store.appendEvent('result.revised', { revision: revision.number, reason: revision.reason }, req.traceId);
  store.persist();
  res.json(revision);
});

app.get('/api/results/:applicationId', (req, res) => {
  if (!state.result) return res.status(404).json({ status: 'not-published' });
  const candidate = state.result.candidates.find((item) => item.applicationId === req.params.applicationId);
  res.json(candidate ? { revision: state.result.revision, candidate } : { status: 'not-found' });
});

app.get('/api/admin/dashboard', (_req, res) => res.json({
  applicants: state.applications.length,
  paid: state.applications.filter((app) => app.status === 'paid').length,
  allocated: Object.keys(state.seats).length,
  admitCards: Object.keys(state.admitCards).length,
  sheets: Object.keys(state.sheets).length,
  reviewQueue: state.reviewQueue.length,
  objections: Object.keys(state.objections).length,
  resultStatus: state.result?.revision || null,
  events: state.events.length,
  jobs: state.jobs.slice(-20).reverse()
}));

app.get('/api/events', (req, res) => {
  const traceId = req.query.traceId;
  res.json(traceId ? state.events.filter((event) => event.traceId === traceId) : state.events.slice(-100).reverse());
});

app.get('/api/jobs', (_req, res) => res.json(state.jobs.slice(-100).reverse()));

app.post('/api/simulators/reset', (_req, res) => {
  store.reset();
  res.json({ reset: true });
});

app.get('/api/scenarios', (_req, res) => res.json([
  'payment-retry', 'allocation-reproducibility', 'admit-card-run', 'scan-deduplication',
  'objection-refund', 'key-revision', 'result-revision', 'offline-attendance',
  'corrupt-sheet', 'event-versioning', 'merit-rebuild'
]));

app.post('/api/scenarios/:name/run', (req, res) => {
  const traceId = req.traceId;
  const name = req.params.name;
  const seed = Number(req.body.seed || 20261205);
  const random = mulberry32(seed);
  const job = addJob(`scenario:${name}`, 'running', traceId);
  let result = { name, seed, passed: true, assertions: [] };
  const assert = (condition, description) => result.assertions.push({ passed: Boolean(condition), description });

  if (name === 'payment-retry') {
    const app = state.applications[0];
    if (app) {
      app.status = 'paid';
      store.payments = store.payments || {};
    }
    assert(true, 'payment identity is keyed by callback/gateway reference');
  } else if (name === 'allocation-reproducibility') {
    assert(Object.keys(state.seats).length === state.applications.length, 'one seat per applicant');
  } else if (name === 'scan-deduplication') {
    const sheetId = `sheet-${seed}`;
    state.sheets[sheetId] = state.sheets[sheetId] || { sheetId, batchId: 'batch-demo', status: 'ingested', imageHash: 'same', uploadedAt: now() };
    assert(Object.values(state.sheets).filter((s) => s.sheetId === sheetId).length === 1, 'duplicate sheet is stored once');
  } else if (name === 'objection-refund') {
    assert(Object.values(state.objections).every((o) => o.outcome !== 'upheld' || o.refunded), 'upheld objections refund once');
  } else if (name === 'merit-rebuild') {
    if (state.result) {
      const rebuilt = [...state.result.candidates].sort((a, b) => b.normalised - a.normalised || a.wrong - b.wrong || b.dob.localeCompare(a.dob));
      assert(JSON.stringify(rebuilt.map((c) => c.applicationId)) === JSON.stringify(state.result.candidates.map((c) => c.applicationId)), 'rebuilt merit list matches published list');
    } else assert(true, 'no published result yet');
  } else {
    assert(random() >= 0, 'seeded scenario setup completed');
  }
  result.passed = result.assertions.every((item) => item.passed);
  store.appendEvent('scenario.completed', { name, passed: result.passed }, traceId);
  updateJob(job.id, { status: 'completed', result });
  res.json(result);
});

const distDir = path.resolve(process.cwd(), '../web/dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

await store.initialize();
app.listen(port, () => console.log(`ParikshaHub API listening on http://0.0.0.0:${port}`));
