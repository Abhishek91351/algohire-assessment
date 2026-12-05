const baseUrl = process.env.BASE_URL || 'http://localhost:4000';
const requests = Number(process.env.REQUESTS || 500);

async function main() {
  const started = performance.now();
  let failures = 0;
  await Promise.all(Array.from({ length: requests }, async (_, i) => {
    try {
        const response = await fetch(`${baseUrl}/api/health`);
      if (!response.ok) failures++;
    } catch {
      failures++;
    }
  }));
  const elapsed = performance.now() - started;
  console.log(JSON.stringify({
    requests,
    failures,
    elapsedMs: Math.round(elapsed),
    requestsPerSecond: Math.round(requests / (elapsed / 1000))
  }, null, 2));
}

main();
