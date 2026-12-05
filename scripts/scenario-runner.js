const baseUrl = process.env.BASE_URL || 'http://localhost:4000';
const scenario = process.argv[2] || 'payment-retry';
const seed = process.argv[3] || '20261205';

async function call(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'x-trace-id': `scenario-${seed}-${scenario}` }
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response.json();
}

async function main() {
  const selected = await call('/api/scenarios');
  if (!selected.includes(scenario)) throw new Error(`Unknown scenario: ${scenario}`);
  const result = await call(`/api/scenarios/${scenario}/run`, {
    method: 'POST',
    body: JSON.stringify({ seed: Number(seed) })
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
