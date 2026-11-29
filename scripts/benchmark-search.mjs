import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import autocannon from 'autocannon';
import {
  API_ROUTES,
  DEFAULT_SEARCH_QUERY,
  searchQuerySchema,
  searchResultPageSchema,
  serializeSearchQuery,
} from '../packages/contracts/dist/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const cacheHeader = 'x-stopover-cache';
const route = API_ROUTES.searchStays;
const modes = {
  cached: { headers: { Accept: 'application/json' }, expectedCache: 'hit' },
  uncached: {
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    expectedCache: 'bypass',
  },
};

function positiveInteger(value, flag) {
  const number = Number(value);
  assert(
    /^\d+$/.test(value) && Number.isSafeInteger(number) && number > 0,
    `${flag} must be a positive integer`,
  );
  return number;
}

function dateOffset(now, offset) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

async function probe(url, mode, expectedCache) {
  const response = await fetch(url, {
    method: route.method,
    headers: mode.headers,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json();
  assert.equal(response.status, 200, `Probe failed: ${JSON.stringify(body)}`);
  const cache = response.headers.get(cacheHeader);
  assert(
    expectedCache.includes(cache),
    `Expected cache ${expectedCache.join(' or ')}, got ${cache}`,
  );
  return searchResultPageSchema.parse(body);
}

async function measure(url, config, name, round) {
  const { headers, expectedCache } = modes[name];
  const cache = { hit: 0, miss: 0, bypass: 0, other: 0 };
  let responses200 = 0;
  const result = await autocannon({
    url: url.origin,
    title: `${name} round ${round}`,
    ...config,
    requests: [
      {
        method: route.method,
        path: url.pathname + url.search,
        headers,
        onResponse(status, _body, _context, responseHeaders) {
          const value = Object.entries(responseHeaders).find(
            ([header]) => header.toLowerCase() === cacheHeader,
          )?.[1];
          if (value === 'hit' || value === 'miss' || value === 'bypass') cache[value]++;
          else cache.other++;
          if (status === 200) responses200++;
        },
      },
    ],
  });

  const sent = result.requests.sent;
  const completed = result.requests.total;
  const valid =
    sent === config.amount &&
    completed === config.amount &&
    responses200 === config.amount &&
    cache[expectedCache] === config.amount &&
    result.errors === 0 &&
    result.timeouts === 0;

  return {
    round,
    mode: name,
    valid,
    sent,
    completed,
    responses200,
    cache,
    requestsPerSecond: result.duration > 0 ? completed / result.duration : null,
    latencyMs: { p50: result.latency.p50, p97_5: result.latency.p97_5, p99: result.latency.p99 },
    autocannon: result,
  };
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      url: { type: 'string', default: 'http://127.0.0.1:4000' },
      destination: { type: 'string', default: 'Amsterdam' },
      'check-in': { type: 'string' },
      'check-out': { type: 'string' },
      requests: { type: 'string', default: '1000' },
      connections: { type: 'string', default: '10' },
      rounds: { type: 'string', default: '2' },
      'api-revision': { type: 'string' },
      output: { type: 'string' },
    },
  });
  const now = new Date();
  const startedAt = now.toISOString();
  const base = new URL(args.url);
  assert.equal(
    base.href,
    `${base.origin}/`,
    '--url must be an origin without credentials, path, query or fragment',
  );
  assert(['http:', 'https:'].includes(base.protocol), '--url must use HTTP or HTTPS');
  assert.equal(
    Boolean(args['check-in']),
    Boolean(args['check-out']),
    'Pass both stay dates or omit both',
  );
  const query = searchQuerySchema.parse({
    ...DEFAULT_SEARCH_QUERY,
    destination: args.destination,
    checkIn: args['check-in'] ?? dateOffset(now, 21),
    checkOut: args['check-out'] ?? dateOffset(now, 23),
    sort: 'price-asc',
  });
  const url = new URL(route.path, base);
  url.search = serializeSearchQuery(query).toString();

  const config = {
    amount: positiveInteger(args.requests, '--requests'),
    connections: positiveInteger(args.connections, '--connections'),
    pipelining: 1,
    timeout: 10,
    bailout: 1,
  };
  assert(config.amount >= config.connections, '--requests must be at least --connections');
  const rounds = positiveInteger(args.rounds, '--rounds');
  const benchmarkRevision = git('rev-parse', 'HEAD');
  const report = {
    formatVersion: 1,
    startedAt,
    provenance: {
      benchmarkRevision,
      benchmarkTreeDirty: Boolean(
        git('status', '--porcelain', '--', '.', ':(exclude,glob)docs/benchmarks/*.json'),
      ),
      apiRevision: args['api-revision'] ?? null,
      node: process.version,
      autocannon: require('autocannon/package.json').version,
      host: {
        platform: platform(),
        release: release(),
        arch: arch(),
        cpu: cpus()[0]?.model,
        logicalCpus: cpus().length,
        memoryBytes: totalmem(),
      },
    },
    workload: {
      url: url.href,
      method: route.method,
      query,
      rounds,
      requestsPerArm: config.amount,
      autocannon: config,
      modes,
    },
    samples: [],
  };

  for (let round = 1; round <= rounds; round++) {
    const order = round % 2 === 1 ? ['cached', 'uncached'] : ['uncached', 'cached'];
    let expectedPage;
    for (const name of order) {
      const mode = modes[name];
      if (name === 'cached') await probe(url, mode, ['miss', 'hit']);
      const page = await probe(url, mode, [mode.expectedCache]);
      assert(
        page.items.some(({ offer }) => offer !== null),
        'The workload needs priced search results',
      );
      if (expectedPage)
        assert.deepEqual(
          page,
          expectedPage,
          'Cached and uncached probes returned different search pages',
        );
      expectedPage = page;
      report.samples.push(await measure(url, config, name, round));
    }
  }

  report.finishedAt = new Date().toISOString();
  report.valid = report.samples.every((sample) => sample.valid);
  const output = resolve(
    root,
    args.output ?? `docs/benchmarks/search-${startedAt.replace(/[:.]/g, '-')}.json`,
  );
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  console.log(`Wrote ${report.samples.length} samples to ${output}`);
  assert(
    report.valid,
    'Invalid comparison: inspect request counts, status codes, cache headers, and transport errors in the report',
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
