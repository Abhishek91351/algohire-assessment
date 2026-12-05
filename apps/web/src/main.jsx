import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const configuredApi = import.meta.env.VITE_API_URL || '';
const API = configuredApi && !/^https?:\/\//i.test(configuredApi)
  ? `https://${configuredApi}`
  : configuredApi;

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  if (!response.ok) throw new Error((await response.json()).error || `Request failed: ${response.status}`);
  return response.json();
}

const icons = {
  grid: '⌂', people: '◫', pin: '⌖', card: '▣', scan: '⌗',
  key: '⚿', chart: '▥', bell: '◉', shield: '◆', search: '⌕'
};

function Icon({ name }) {
  return <span className="icon" aria-hidden="true">{icons[name] || '•'}</span>;
}

function Stat({ label, value, tone, detail }) {
  return (
    <article className="stat-card">
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        {detail && <small>{detail}</small>}
      </div>
      <span className={`stat-dot ${tone}`} />
    </article>
  );
}

function App() {
  const [role, setRole] = useState('controller');
  const [page, setPage] = useState('Overview');
  const [dashboard, setDashboard] = useState(null);
  const [health, setHealth] = useState(null);
  const [events, setEvents] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');

  const refresh = async () => {
    try {
      const [dash, healthData, eventData, jobData] = await Promise.all([
        api('/api/admin/dashboard'), api('/api/health'), api('/api/events'), api('/api/jobs')
      ]);
      setDashboard(dash); setHealth(healthData); setEvents(eventData); setJobs(jobData);
    } catch (error) {
      setToast(error.message);
    }
  };

  useEffect(() => { refresh(); const timer = setInterval(refresh, 5000); return () => clearInterval(timer); }, []);

  const run = async (label, path, options = {}) => {
    setBusy(label);
    try {
      const data = await api(path, options);
      setToast(`${label} completed`);
      await refresh();
      return data;
    } catch (error) {
      setToast(error.message);
    } finally {
      setBusy('');
    }
  };

  const seed = async () => {
    setBusy('Seeding demo');
    try {
      await api('/api/applications', { method: 'POST', body: JSON.stringify({ name: 'Aarav Sharma', email: 'aarav@example.com', preferences: ['Saptagiri East', 'Saptagiri West', 'Saptagiri Central'], dob: '1998-04-12' }) });
      await api('/api/applications', { method: 'POST', body: JSON.stringify({ name: 'Meera Nair', email: 'meera@example.com', preferences: ['Saptagiri West', 'Saptagiri East', 'Saptagiri Central'], disability: 'wheelchair', needsScribe: true, dob: '2001-09-03' }) });
      await api('/api/applications', { method: 'POST', body: JSON.stringify({ name: 'Kabir Singh', email: 'kabir@example.com', preferences: ['Saptagiri Central', 'Saptagiri East', 'Saptagiri West'], dob: '1999-11-20', feeWaiver: true }) });
      setToast('Demo applicants added');
      await refresh();
    } finally { setBusy(''); }
  };

  const nav = [
    ['Overview', 'grid'], ['Applications', 'people'], ['Allocation', 'pin'],
    ['Admit Cards', 'card'], ['Scanning', 'scan'], ['Answer Keys', 'key'],
    ['Results', 'chart'], ['Notifications', 'bell'], ['Audit Log', 'shield']
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">PH</span><div><strong>ParikshaHub</strong><small>Saptagiri State Board</small></div></div>
        <nav>
          {nav.map(([label, icon]) => (
            <button key={label} className={page === label ? 'active' : ''} onClick={() => setPage(label)}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-status"><span className="live-dot" /><div><strong>All systems operational</strong><small>API · Worker · Event bus</small></div></div>
      </aside>

      <main>
        <header className="topbar">
          <div><p>Recruitment command centre</p><h1>{page}</h1></div>
          <div className="top-actions">
            <label className="role-select">View as
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="controller">Controller</option>
                <option value="candidate">Candidate</option>
                <option value="finance">Finance</option>
                <option value="scanning">Scanning agency</option>
              </select>
            </label>
            <button className="icon-button" title="Search"><Icon name="search" /></button>
            <div className="avatar">CS</div>
          </div>
        </header>

        <div className="content">
          {page === 'Overview' && (
            <>
              <section className="hero">
                <div><span className="eyebrow">EXAM CYCLE 2026–27</span><h2>Recruitment operations overview</h2><p>All critical stages are monitored across 30 districts and 450 centres.</p></div>
                <button className="primary" onClick={seed} disabled={!!busy}>{busy || 'Add demo applicants'}</button>
              </section>

              <section className="stats-grid">
                <Stat label="Total applications" value={(dashboard?.applicants ?? 0).toLocaleString()} tone="blue" detail="Live applicant count" />
                <Stat label="Fees confirmed" value={(dashboard?.paid ?? 0).toLocaleString()} tone="green" detail="Idempotent payments" />
                <Stat label="Seats allocated" value={(dashboard?.allocated ?? 0).toLocaleString()} tone="violet" detail="Capacity-safe" />
                <Stat label="Admit cards" value={(dashboard?.admitCards ?? 0).toLocaleString()} tone="amber" detail="Valid & reissued" />
              </section>

              <div className="overview-grid">
                <section className="panel">
                  <div className="panel-head"><div><p>OPERATIONS</p><h3>End-to-end pipeline</h3></div><span className="status-pill">LIVE</span></div>
                  <div className="pipeline">
                    {[
                      ['Applications', dashboard?.applicants || 0, 'Complete'],
                      ['Allocation', dashboard?.allocated || 0, 'Deterministic'],
                      ['Admit cards', dashboard?.admitCards || 0, 'Queued-safe'],
                      ['Scanning', dashboard?.sheets || 0, 'Deduplicated'],
                      ['Publication', dashboard?.resultStatus ? `R${dashboard.resultStatus.number}` : 'Pending', 'Revisioned']
                    ].map((item, i) => (
                      <div className="pipeline-step" key={item[0]}><span className="step-index">{i + 1}</span><div><strong>{item[0]}</strong><small>{item[2]}</small></div><b>{item[1]}</b></div>
                    ))}
                  </div>
                </section>

                <section className="panel">
                  <div className="panel-head"><div><p>ACTIVITY</p><h3>Recent system events</h3></div></div>
                  <div className="event-list">
                    {(events.length ? events : [{ type: 'system.ready', payload: {}, occurredAt: new Date().toISOString() }]).slice(0, 6).map((event) => (
                      <div className="event-row" key={event.id || event.type}>
                        <span className="event-icon">•</span><div><strong>{event.type}</strong><small>{event.occurredAt ? new Date(event.occurredAt).toLocaleTimeString() : ''}</small></div>
                        <span className="trace">{event.traceId?.slice(0, 8) || 'trace'}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}

          {page !== 'Overview' && (
            <section className="panel work-panel">
              <div className="panel-head"><div><p>{role.toUpperCase()} WORKSPACE</p><h3>{page}</h3></div><span className="status-pill">OPERATIONAL</span></div>
              <OperationPanel page={page} run={run} busy={busy} refresh={refresh} />
            </section>
          )}
        </div>
      </main>
      {toast && <button className="toast" onClick={() => setToast('')}><span>✓</span>{toast}<b>×</b></button>}
    </div>
  );
}

function OperationPanel({ page, run, busy }) {
  const [applicationId, setApplicationId] = useState('');
  const [result, setResult] = useState(null);
  const [sheetId, setSheetId] = useState('');

  const action = (label, path, options) => run(label, path, options).then((data) => data && setResult(data));

  if (page === 'Allocation') return (
    <div className="action-layout">
      <div className="action-copy"><span className="eyebrow">DETERMINISTIC ENGINE</span><h2>Allocate every applicant to one valid seat</h2><p>Preferences are processed before arrival time. Accessibility needs are reserved and the run is reproducible.</p></div>
      <div className="action-box"><button className="primary" disabled={busy} onClick={() => action('Allocation', '/api/allocations/run', { method: 'POST' })}>Run allocation</button></div>
      <ResultBox result={result} />
    </div>
  );
  if (page === 'Admit Cards') return (
    <div className="action-layout">
      <div className="action-copy"><span className="eyebrow">PRIORITY WORKERS</span><h2>Generate and reissue admit cards</h2><p>Bulk jobs remain resumable while photo updates jump to priority queues and replace old QR credentials.</p></div>
      <div className="button-row"><button className="primary" disabled={busy} onClick={() => action('Bulk admit cards', '/api/admit-cards/bulk', { method: 'POST', body: JSON.stringify({}) })}>Generate bulk cards</button><button className="secondary" disabled={busy} onClick={() => action('Priority admit cards', '/api/admit-cards/bulk', { method: 'POST', body: JSON.stringify({ priority: true }) })}>Run priority batch</button></div>
      <div className="field-row"><input value={applicationId} onChange={(e) => setApplicationId(e.target.value)} placeholder="Application ID" /><button className="secondary" onClick={() => action('Admit card reissue', '/api/admit-cards/regenerate', { method: 'POST', body: JSON.stringify({ applicationId, photo: 'new-photo-demo' }) })}>Reissue card</button></div>
      <ResultBox result={result} />
    </div>
  );
  if (page === 'Scanning') return (
    <div className="action-layout">
      <div className="action-copy"><span className="eyebrow">SCAN INGESTION</span><h2>Ingest, deduplicate and isolate sheets</h2><p>Uploads are idempotent by sheet and batch. Corrupt images enter quarantine without blocking the queue.</p></div>
      <div className="field-row"><input value={sheetId} onChange={(e) => setSheetId(e.target.value)} placeholder="Sheet ID" /><button className="primary" onClick={() => action('Sheet upload', '/api/scanning/upload', { method: 'POST', body: JSON.stringify({ batchId: 'batch-demo', sheetId: sheetId || 'sheet-' + Date.now(), imageHash: 'sha256-demo' }) })}>Upload sheet</button><button className="secondary" onClick={() => action('Quarantine test', '/api/scanning/upload', { method: 'POST', body: JSON.stringify({ batchId: 'batch-demo', sheetId: 'corrupt-' + Date.now(), corrupt: true }) })}>Inject corrupt sheet</button></div>
      <button className="secondary" onClick={() => action('Scoring', '/api/scoring/run', { method: 'POST' })}>Run scoring worker</button>
      <ResultBox result={result} />
    </div>
  );
  if (page === 'Answer Keys') return (
    <div className="action-layout">
      <div className="action-copy"><span className="eyebrow">VERSIONED ASSESSMENT</span><h2>Publish revised keys and re-score</h2><p>Every key and normalisation run has a version. Candidate marks trace to the exact history revision.</p></div>
      <div className="button-row"><button className="primary" onClick={() => action('Provisional publish', '/api/results/publish', { method: 'POST', body: JSON.stringify({ reason: 'Provisional key' }) })}>Publish provisional result</button><button className="secondary" onClick={() => action('Corrected revision', '/api/results/revise', { method: 'POST', body: JSON.stringify({ reason: '3 answers corrected; 1 question dropped' }) })}>Publish corrected revision</button></div>
      <ResultBox result={result} />
    </div>
  );
  if (page === 'Results') return (
    <div className="action-layout">
      <div className="action-copy"><span className="eyebrow">PUBLICATION CONTROL</span><h2>Release and correct a published merit list</h2><p>Publication is revisioned and every correction remains visible for departments and candidates.</p></div>
      <div className="field-row"><input value={applicationId} onChange={(e) => setApplicationId(e.target.value)} placeholder="Application ID" /><button className="primary" onClick={() => api('/api/results/' + applicationId).then(setResult).catch((e) => setResult({ error: e.message }))}>Lookup candidate</button></div>
      <button className="secondary" onClick={() => action('Rebuild merit list', '/api/scenarios/merit-rebuild/run', { method: 'POST', body: JSON.stringify({ seed: 20261205 }) })}>Rebuild & verify merit list</button>
      <ResultBox result={result} />
    </div>
  );
  return (
    <div className="action-layout">
      <div className="action-copy"><span className="eyebrow">WORKSPACE</span><h2>{page}</h2><p>Operations are routed through versioned events and idempotent workers.</p></div>
      <div className="button-row">
        {['Applications', 'Notifications', 'Audit Log'].includes(page) && <button className="primary" onClick={() => action('Refresh overview', '/api/admin/dashboard', { method: 'GET' })}>Refresh live state</button>}
        {page === 'Applications' && <button className="secondary" onClick={() => action('Payment callback', '/api/payments/callback', { method: 'POST', body: JSON.stringify({ applicationId: applicationId || 'APP-UNKNOWN', gatewayReference: 'GW-DEMO', callbackId: 'CB-DEMO' }) })}>Simulate payment callback</button>}
      </div>
      <div className="field-row"><input value={applicationId} onChange={(e) => setApplicationId(e.target.value)} placeholder="Application or objection ID" /></div>
      <ResultBox result={result} />
    </div>
  );
}

function ResultBox({ result }) {
  if (!result) return null;
  return <pre className="result-box">{JSON.stringify(result, null, 2)}</pre>;
}

createRoot(document.getElementById('root')).render(<App />);
