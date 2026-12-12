import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  calculateUnderwriting,
  computePortfolioAggregation,
  runMonteCarloSimulation,
  calculateNOIMetric,
  calculateGrossYieldMetric,
  calculateNetYieldMetric,
  calculateCapRateMetric,
  calculateCashOnCashMetric,
  calculateDSCRMetric,
  calculateLTVMetric,
  calculateMonthlyMortgageMetric,
  calculateMonthlyMortgage,
  calculateEquityMultipleMetric,
  calculateROIMetric,
  calculateAppreciationMetric,
  calculateIRRMetric,
  computeIrrFromCashflows,
  calculateRealPropertyIrr,
} from '../lib/underwriting';
import {
  BENCHMARK_SOURCE_DATE,
  CURATED_MARKET_BENCHMARKS,
  NO_BENCHMARK_MESSAGE,
  findMarketBenchmark,
  compareWithMarketBenchmark,
  findCityBenchmark,
  getCityBenchmarkIrrDefaults,
} from '../lib/marketBenchmarks';

// In-process Upstash Redis REST server for deterministic persistent-storage tests
interface MockRedisState {
  kv: Map<string, string>;
  expiresAt: Map<string, number>;
  lists: Map<string, string[]>;
  sets: Map<string, Set<string>>;
}

const mockRedisState: MockRedisState = {
  kv: new Map(),
  expiresAt: new Map(),
  lists: new Map(),
  sets: new Map(),
};

function pruneIfExpired(key: string): void {
  const exp = mockRedisState.expiresAt.get(key);
  if (exp !== undefined && Date.now() >= exp) {
    mockRedisState.expiresAt.delete(key);
    mockRedisState.kv.delete(key);
    mockRedisState.lists.delete(key);
    mockRedisState.sets.delete(key);
  }
}

function keyExistsInMock(key: string): boolean {
  pruneIfExpired(key);
  return (
    mockRedisState.kv.has(key) ||
    mockRedisState.lists.has(key) ||
    mockRedisState.sets.has(key)
  );
}

function execMockRedisCommand(cmdArr: any[]): any {
  if (!Array.isArray(cmdArr) || cmdArr.length === 0) return null;
  const cmd = String(cmdArr[0] || '').toUpperCase();
  const args = cmdArr.slice(1);

  switch (cmd) {
    case 'PING':
      return 'PONG';
    case 'MULTI':
      return 'OK';
    case 'EXEC':
      return [];
    case 'GET': {
      const k = String(args[0]);
      pruneIfExpired(k);
      return mockRedisState.kv.has(k) ? mockRedisState.kv.get(k)! : null;
    }
    case 'MGET': {
      return args.map((rawK) => {
        const k = String(rawK);
        pruneIfExpired(k);
        return mockRedisState.kv.has(k) ? mockRedisState.kv.get(k)! : null;
      });
    }
    case 'SET': {
      const k = String(args[0]);
      const v = String(args[1] ?? '');
      pruneIfExpired(k);
      let nx = false;
      let ttlMs: number | null = null;
      for (let i = 2; i < args.length; i++) {
        const flag = String(args[i]).toUpperCase();
        if (flag === 'NX') nx = true;
        else if (flag === 'EX' && args[i + 1] !== undefined) {
          ttlMs = Math.max(1, Number(args[++i])) * 1000;
        } else if (flag === 'PX' && args[i + 1] !== undefined) {
          ttlMs = Math.max(1, Number(args[++i]));
        }
      }
      if (nx && keyExistsInMock(k)) {
        return null;
      }
      mockRedisState.kv.set(k, v);
      if (ttlMs !== null && Number.isFinite(ttlMs)) {
        mockRedisState.expiresAt.set(k, Date.now() + ttlMs);
      } else {
        mockRedisState.expiresAt.delete(k);
      }
      return 'OK';
    }
    case 'DEL': {
      let count = 0;
      for (const rawK of args) {
        const k = String(rawK);
        if (keyExistsInMock(k)) count++;
        mockRedisState.kv.delete(k);
        mockRedisState.lists.delete(k);
        mockRedisState.sets.delete(k);
        mockRedisState.expiresAt.delete(k);
      }
      return count;
    }
    case 'EXISTS': {
      let count = 0;
      for (const rawK of args) {
        if (keyExistsInMock(String(rawK))) count++;
      }
      return count;
    }
    case 'INCR': {
      const k = String(args[0]);
      pruneIfExpired(k);
      const cur = Number(mockRedisState.kv.get(k) ?? '0');
      const next = (Number.isFinite(cur) ? Math.trunc(cur) : 0) + 1;
      mockRedisState.kv.set(k, String(next));
      return next;
    }
    case 'INCRBY': {
      const k = String(args[0]);
      const delta = Math.trunc(Number(args[1] || 0));
      pruneIfExpired(k);
      const cur = Number(mockRedisState.kv.get(k) ?? '0');
      const next = (Number.isFinite(cur) ? Math.trunc(cur) : 0) + delta;
      mockRedisState.kv.set(k, String(next));
      return next;
    }
    case 'DECRBY': {
      const k = String(args[0]);
      const delta = Math.trunc(Number(args[1] || 0));
      pruneIfExpired(k);
      const cur = Number(mockRedisState.kv.get(k) ?? '0');
      const next = (Number.isFinite(cur) ? Math.trunc(cur) : 0) - delta;
      mockRedisState.kv.set(k, String(next));
      return next;
    }
    case 'PEXPIRE': {
      const k = String(args[0]);
      const ms = Math.trunc(Number(args[1] || 0));
      if (!keyExistsInMock(k)) return 0;
      mockRedisState.expiresAt.set(k, Date.now() + ms);
      return 1;
    }
    case 'EXPIRE': {
      const k = String(args[0]);
      const sec = Math.trunc(Number(args[1] || 0));
      if (!keyExistsInMock(k)) return 0;
      mockRedisState.expiresAt.set(k, Date.now() + sec * 1000);
      return 1;
    }
    case 'PTTL': {
      const k = String(args[0]);
      pruneIfExpired(k);
      if (!keyExistsInMock(k)) return -2;
      const exp = mockRedisState.expiresAt.get(k);
      if (exp === undefined) return -1;
      return Math.max(0, exp - Date.now());
    }
    case 'SADD': {
      const k = String(args[0]);
      pruneIfExpired(k);
      let s = mockRedisState.sets.get(k);
      if (!s) {
        s = new Set();
        mockRedisState.sets.set(k, s);
      }
      let added = 0;
      for (const m of args.slice(1)) {
        const val = String(m);
        if (!s.has(val)) {
          s.add(val);
          added++;
        }
      }
      return added;
    }
    case 'SREM': {
      const k = String(args[0]);
      pruneIfExpired(k);
      const s = mockRedisState.sets.get(k);
      if (!s) return 0;
      let removed = 0;
      for (const m of args.slice(1)) {
        if (s.delete(String(m))) removed++;
      }
      return removed;
    }
    case 'SMEMBERS': {
      const k = String(args[0]);
      pruneIfExpired(k);
      const s = mockRedisState.sets.get(k);
      return s ? Array.from(s) : [];
    }
    case 'LPUSH': {
      const k = String(args[0]);
      pruneIfExpired(k);
      let arr = mockRedisState.lists.get(k);
      if (!arr) {
        arr = [];
        mockRedisState.lists.set(k, arr);
      }
      for (const v of args.slice(1)) {
        arr.unshift(String(v));
      }
      return arr.length;
    }
    case 'LLEN': {
      const k = String(args[0]);
      pruneIfExpired(k);
      return (mockRedisState.lists.get(k) || []).length;
    }
    case 'LSET': {
      const k = String(args[0]);
      const idx = Math.trunc(Number(args[1]));
      const val = String(args[2] ?? '');
      const arr = mockRedisState.lists.get(k);
      if (!arr || idx < 0 || idx >= arr.length) return null;
      arr[idx] = val;
      return 'OK';
    }
    case 'LTRIM': {
      const k = String(args[0]);
      const arr = mockRedisState.lists.get(k);
      if (!arr) return 'OK';
      let start = Math.trunc(Number(args[1]));
      let stop = Math.trunc(Number(args[2]));
      if (start < 0) start = Math.max(0, arr.length + start);
      if (stop < 0) stop = arr.length + stop;
      if (start > stop || start >= arr.length) {
        mockRedisState.lists.set(k, []);
      } else {
        mockRedisState.lists.set(k, arr.slice(start, stop + 1));
      }
      return 'OK';
    }
    case 'LRANGE': {
      const k = String(args[0]);
      pruneIfExpired(k);
      const arr = mockRedisState.lists.get(k) || [];
      let start = Math.trunc(Number(args[1]));
      let stop = Math.trunc(Number(args[2]));
      if (start < 0) start = Math.max(0, arr.length + start);
      if (stop < 0) stop = arr.length + stop;
      if (start > stop || start >= arr.length) return [];
      return arr.slice(start, stop + 1);
    }
    case 'EVAL': {
      const script = String(args[0] || '');
      const numKeys = Math.max(0, Math.trunc(Number(args[1] || 0)));
      const keys = args.slice(2, 2 + numKeys).map(String);
      const argv = args.slice(2 + numKeys).map(String);

      if (script.includes('DECRBY')) {
        const key = keys[0];
        pruneIfExpired(key);
        const raw = mockRedisState.kv.get(key);
        if (raw === undefined) return [-1, 0];
        const cur = Number(raw);
        const amt = Number(argv[0]);
        if (!Number.isFinite(amt) || amt < 0) return [-2, Number.isFinite(cur) ? cur : 0];
        if (amt === 0) return [1, Number.isFinite(cur) ? cur : 0];
        if (!Number.isFinite(cur) || cur < amt) return [0, Number.isFinite(cur) ? cur : 0];
        const nextVal = cur - amt;
        mockRedisState.kv.set(key, String(nextVal));
        return [1, nextVal];
      }

      if (script.includes('SADD') && script.includes('EXISTS')) {
        const payKey = keys[0];
        const legKey = keys[1];
        const idxKey = keys[2];
        if (keyExistsInMock(payKey) || keyExistsInMock(legKey)) {
          return 0;
        }
        mockRedisState.kv.set(payKey, argv[0]);
        let s = mockRedisState.sets.get(idxKey);
        if (!s) {
          s = new Set();
          mockRedisState.sets.set(idxKey, s);
        }
        s.add(argv[1]);
        return 1;
      }

      if (script.includes('PTTL') && script.includes('INCR')) {
        const key = keys[0];
        const win = Math.max(1000, Math.trunc(Number(argv[0] || 60000)));
        pruneIfExpired(key);
        const cur = Number(mockRedisState.kv.get(key) ?? '0');
        const count = (Number.isFinite(cur) ? Math.trunc(cur) : 0) + 1;
        mockRedisState.kv.set(key, String(count));
        let pttl = execMockRedisCommand(['PTTL', key]);
        if (count === 1 || pttl <= 0) {
          mockRedisState.expiresAt.set(key, Date.now() + win);
          pttl = win;
        }
        return [count, pttl];
      }

      return null;
    }
    default:
      throw new Error(`Unsupported mock Redis command: ${cmd}`);
  }
}

const mockRedisServer = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    try {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      const parsed = bodyStr ? JSON.parse(bodyStr) : [];
      const reqPath = (req.url || '/').split('?')[0];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (reqPath.endsWith('/pipeline') || reqPath.endsWith('/multi-exec')) {
        const results = (Array.isArray(parsed) ? parsed : []).map((c) => ({
          result: execMockRedisCommand(c),
        }));
        res.end(JSON.stringify(results));
      } else {
        const result = execMockRedisCommand(parsed);
        res.end(JSON.stringify({ result }));
      }
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err?.message || 'mock redis error' }));
    }
  });
});

await new Promise<void>((resolve) => {
  mockRedisServer.listen(0, '127.0.0.1', () => {
    const addr = mockRedisServer.address() as { port: number };
    process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${addr.port}`;
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test_upstash_token';
    resolve();
  });
});
mockRedisServer.unref();

test('NOI exact breakdown: Rent $193,200/yr ($16,100/mo), Expenses 15% => NOI $164,220 with no hidden deductions', () => {
  const res = calculateUnderwriting({
    priceUSD: 2_500_000,
    rentUSD: 16_100, // 16,100 * 12 = 193,200
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
    vacancyRatePct: 0,
    managementPct: 0,
    propertyTaxUSD: 0,
    insuranceUSD: 0,
    maintenanceReserveUSD: 0,
    hoaUSD: 0,
  });

  assert.equal(res.annualGrossRentUSD, 193_200);
  assert.ok(res.noiBreakdown !== null);
  assert.equal(res.noiBreakdown.vacancyLossUSD, 0);
  assert.equal(res.noiBreakdown.baseOpexUSD, 28_980);
  assert.equal(res.netOperatingIncomeUSD, 164_220);
  assert.equal(res.noiBreakdown.noiUSD, 164_220);
});

test('NOI itemized breakdown deducts Vacancy, Management, Tax, Insurance, Maintenance, and HOA transparently', () => {
  const res = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 10_000, // 120,000 gross
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 0,
    vacancyRatePct: 5, // -6,000 => EGI 114,000
    managementPct: 8, // -9,120
    propertyTaxUSD: 6_000,
    insuranceUSD: 2_400,
    maintenanceReserveUSD: 3_600,
    hoaUSD: 4_800,
  });

  assert.ok(res.noiBreakdown !== null);
  assert.equal(res.noiBreakdown.grossRentAnnualUSD, 120_000);
  assert.equal(res.noiBreakdown.vacancyLossUSD, 6_000);
  assert.equal(res.noiBreakdown.effectiveGrossIncomeUSD, 114_000);
  assert.equal(res.noiBreakdown.managementFeeUSD, 9_120);
  assert.equal(res.noiBreakdown.propertyTaxUSD, 6_000);
  assert.equal(res.noiBreakdown.insuranceUSD, 2_400);
  assert.equal(res.noiBreakdown.maintenanceReserveUSD, 3_600);
  assert.equal(res.noiBreakdown.hoaUSD, 4_800);
  assert.equal(res.noiBreakdown.noiUSD, 114_000 - (9_120 + 6_000 + 2_400 + 3_600 + 4_800));
});

test('IRR calculates positive multi-year DCF IRR and NEVER returns 0% when negative cashflows + no exit', () => {
  const validDeal = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 7_500,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
    rentGrowthPct: 3,
    expenseGrowthPct: 2,
    appreciationPct: 3,
    sellingCostsPct: 3,
  });

  assert.equal(validDeal.irrStatus, 'ok');
  assert.ok(validDeal.irr5Yr !== null && validDeal.irr5Yr > 5 && validDeal.irr5Yr < 40);

  // Negative cashflows + no exit value -> MUST NOT return 0%
  const negativeNoExit = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 2_000,
    downPaymentPct: 20,
    interestRatePct: 8.5,
    operatingExpensePct: 30,
    noExitValue: true,
  });

  assert.equal(negativeNoExit.irr5Yr, null);
  assert.equal(negativeNoExit.irrError, 'IRR cannot be calculated - negative cashflows');

  // Insufficient data
  const insufficient = calculateUnderwriting({
    priceUSD: 0,
    rentUSD: 0,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });
  assert.equal(insufficient.irr5Yr, null);
  assert.equal(insufficient.irrError, 'Insufficient data');
});

test('DSCR & Cash-on-Cash calculations match mortgage amortization and closing costs', () => {
  const res = calculateUnderwriting({
    priceUSD: 500_000,
    rentUSD: 4_000, // 48,000 gross
    downPaymentPct: 25, // 125,000 down
    closingCostsPct: 3, // 15,000 closing => 140,000 equity
    interestRatePct: 6.0,
    loanTermYears: 25,
    amortizationYears: 25,
    operatingExpensePct: 20, // NOI = 38,400
  });

  const expectedNOI = 48_000 * 0.8;
  assert.equal(res.netOperatingIncomeUSD, expectedNOI);
  assert.equal(res.totalEquityInvestedUSD, 140_000);
  assert.ok(res.annualDebtServiceUSD !== null);
  const expectedDscr = Number((expectedNOI / res.annualDebtServiceUSD).toFixed(2));
  assert.equal(res.dscrNumeric, expectedDscr);
  const expectedCoc = Number(
    (((expectedNOI - res.annualDebtServiceUSD) / 140_000) * 100).toFixed(2)
  );
  assert.equal(res.cashOnCash, expectedCoc);
});

test('Validation warns for Cap Rate >30%, CoC >100%, IRR >100%, DSCR >10x, and 42,000 vs 4,200,000 price typo', () => {
  const typoDeal = calculateUnderwriting({
    priceUSD: 42_000,
    rentUSD: 13_000, // intended for $4,200,000 property
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });

  assert.ok(typoDeal.warnings.some((w) => w.includes('42,000') && w.includes('4,200,000')));
  assert.ok(typoDeal.warnings.some((w) => w.includes('Cap Rate')));
  assert.ok(typoDeal.warnings.some((w) => w.includes('Cash-on-Cash')));
  assert.ok(typoDeal.warnings.some((w) => w.includes('IRR')));
  assert.ok(typoDeal.warnings.some((w) => w.includes('DSCR')));
});

test('Weighted Cap Rate uses SUM(NOI)/SUM(Value)*100 and excludes invalid assets (fixes 187.58% bug)', () => {
  const portfolio = computePortfolioAggregation([
    { id: 'valid-1', price: 2_000_000, capRate: 3.71, monthlyCashflow: 3_000, irr: 8.5 },
    { id: 'corrupt-1', price: 42_000, capRate: 371.45, monthlyCashflow: 10_000, irr: 400 },
    { id: 'invalid-zero', price: 0, capRate: 12, monthlyCashflow: 0, irr: 10 },
  ]);

  assert.equal(portfolio.trackedAssets, 1);
  assert.equal(portfolio.excludedInvalidCount, 2);
  assert.equal(portfolio.totalAumUSD, 2_000_000);
  assert.equal(portfolio.weightedCapRate, 3.71);

  const twoAssets = computePortfolioAggregation([
    { id: 'a1', price: 1_000_000, capRate: 4.0, monthlyCashflow: 2000, irr: 8.0 },
    { id: 'a2', price: 3_000_000, capRate: 8.0, monthlyCashflow: 12000, irr: 16.0 },
  ]);
  // SUM(NOI) = 40,000 + 240,000 = 280,000; SUM(Val) = 4,000,000 => 7.00% (not unweighted 6.00%)
  assert.equal(twoAssets.weightedCapRate, 7.0);
  assert.equal(twoAssets.weightedIRR, 14.0);
});

test('Monte Carlo runs 1000 cycles (Starter/Pro) and 10000 cycles (Sovereign) with IRR distribution & stress probabilities', () => {
  const mc1000 = runMonteCarloSimulation(
    {
      priceUSD: 650_000,
      rentUSD: 4_500,
      downPaymentPct: 30,
      interestRatePct: 5.5,
      operatingExpensePct: 15,
    },
    { cycles: 1000 }
  );
  assert.equal(mc1000.cycles, 1000);
  assert.equal(mc1000.irrDistribution.length, 6);
  assert.ok(mc1000.probNegativeCashflowPct >= 0 && mc1000.probNegativeCashflowPct <= 100);
  assert.ok(mc1000.probValueDeclinePct >= 0 && mc1000.probValueDeclinePct <= 100);
  assert.ok(mc1000.combinedStress.shockedRatePct === 7.5);
  assert.ok(mc1000.assumptions.cycles === 1000);

  const mc10000 = runMonteCarloSimulation(
    {
      priceUSD: 650_000,
      rentUSD: 4_500,
      downPaymentPct: 30,
      interestRatePct: 5.5,
      operatingExpensePct: 15,
    },
    { cycles: 10000 }
  );
  assert.equal(mc10000.cycles, 10000);
  const irrCountSum = mc10000.irrDistribution.reduce((s, b) => s + b.count, 0);
  assert.equal(irrCountSum, 10000);
});

test('Monte Carlo is a real stochastic simulation (distinct seedOffsets produce distinct empirical percentiles)', () => {
  const base = {
    priceUSD: 850_000,
    rentUSD: 5_200,
    downPaymentPct: 30,
    interestRatePct: 5.75,
    operatingExpensePct: 18,
  };
  const runA = runMonteCarloSimulation(base, { cycles: 1000, seedOffset: 101 });
  const runB = runMonteCarloSimulation(base, { cycles: 1000, seedOffset: 99991 });

  assert.notEqual(
    JSON.stringify(runA.distribution),
    JSON.stringify(runB.distribution),
    'Different PRNG seed offsets must yield distinct empirical cycle distributions'
  );
});

test('Institutional PDF output matches underwriting metrics & financing figures identically', async () => {
  const { buildInstitutionalMemorandumBytes } = await import('../lib/pdfGenerator');
  const calc = calculateUnderwriting({
    priceUSD: 1_250_000,
    rentUSD: 9_200,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });

  const { pdfBytes, filename } = buildInstitutionalMemorandumBytes({
    title: 'Al Mouj Sovereign Marina Penthouse',
    city: 'Muscat',
    country: 'Oman',
    userEmail: 'ic@aqari.test',
    planDisplay: 'PROFESSIONAL',
    valuationUSD: 1_250_000,
    monthlyRentUSD: 9_200,
    noiUSD: calc.netOperatingIncomeUSD,
    capRate: calc.capRate,
    cashOnCash: calc.cashOnCash,
    irr5Yr: calc.irr5Yr,
    irrError: calc.irrError,
    dscr: calc.dscr,
    monthlyCashflowUSD: calc.monthlyCashflowUSD,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    loanAmountUSD: calc.loanAmountUSD,
    totalEquityInvestedUSD: calc.totalEquityInvestedUSD,
    noiBreakdown: calc.noiBreakdown,
    yearByYear: calc.yearByYear,
  });

  assert.ok(calc.netOperatingIncomeUSD !== null);
  assert.ok(calc.capRate !== null);
  assert.ok(calc.cashOnCash !== null);
  const pdfStreamText = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(filename.endsWith('.pdf'));
  assert.ok(pdfStreamText.startsWith('%PDF-1.4'));
  assert.ok(pdfStreamText.includes('$1,250,000'), 'PDF must contain exact Valuation');
  assert.ok(
    pdfStreamText.includes(`$${Math.round(calc.netOperatingIncomeUSD).toLocaleString('en-US')}`),
    'PDF must contain exact NOI'
  );
  assert.ok(pdfStreamText.includes(`${calc.capRate.toFixed(2)}%`), 'PDF must contain exact Cap Rate');
  assert.ok(pdfStreamText.includes(`${calc.cashOnCash.toFixed(2)}%`), 'PDF must contain exact Cash-on-Cash');
  if (calc.dscr) {
    assert.ok(pdfStreamText.includes(`${calc.dscr}x`), 'PDF must contain exact DSCR');
  }
});

// Helpers to seed/clean persistent Redis test users and mint verified test sessions via lib/auth.ts
async function seedTestStoreUser(email: string, record: Record<string, any>): Promise<void> {
  const { saveUser, createDefaultUserRecord } = await import('../lib/serverStore');
  const norm = email.trim().toLowerCase();
  const base = createDefaultUserRecord(norm, String(record.name || norm.split('@')[0]));
  await saveUser({ ...base, ...record, email: norm } as any, { syncCredits: true });
}

async function deleteTestUsers(...emails: string[]): Promise<void> {
  const { deleteServerUserFromDb } = await import('../lib/serverStore');
  for (const e of emails) {
    if (e && e.includes('@')) {
      await deleteServerUserFromDb(e).catch(() => {});
    }
  }
}

async function createTestSessionCookie(email: string, name?: string): Promise<string> {
  const { createSession, SESSION_COOKIE_NAME } = await import('../lib/auth');
  const { cookieToken } = await createSession(null, {
    email: email.trim().toLowerCase(),
    name: name || email.split('@')[0],
    verifiedViaGoogle: true,
  });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieToken)}`;
}

// Helper to invoke Vercel API handler directly in-process
async function invokeApi(params: {
  method?: string;
  action: string;
  body?: any;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}) {
  const { default: handler } = await import('../api/app');
  let statusCode = 200;
  let jsonPayload: any = null;
  const responseHeaders: Record<string, any> = {};

  const qs = new URLSearchParams({ action: params.action, ...(params.query || {}) }).toString();
  const req: any = {
    method: params.method || 'POST',
    url: `/api/app?${qs}`,
    headers: { host: 'localhost:3000', ...(params.headers || {}) },
    body: params.body || {},
    query: { action: params.action, ...(params.query || {}) },
  };
  const res: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    setHeader(k: string, v: any) {
      responseHeaders[k] = v;
      return this;
    },
    getHeader(k: string) {
      return responseHeaders[k];
    },
    json(payload: any) {
      jsonPayload = payload;
      return this;
    },
    send(payload: any) {
      jsonPayload = payload;
      return this;
    },
    end() {
      return this;
    },
  };

  await handler(req, res);
  return { statusCode, data: jsonPayload, headers: responseHeaders };
}

async function invokeCronApi(params: {
  method?: string;
  headers?: Record<string, string>;
}) {
  const { default: cronHandler } = await import('../api/cron/check-expiry');
  let statusCode = 200;
  let jsonPayload: any = null;
  const responseHeaders: Record<string, any> = {};

  const req: any = {
    method: params.method || 'GET',
    url: '/api/cron/check-expiry',
    headers: { host: 'localhost:3000', ...(params.headers || {}) },
    query: {},
    body: {},
  };
  const res: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    setHeader(k: string, v: any) {
      responseHeaders[k] = v;
      return this;
    },
    getHeader(k: string) {
      return responseHeaders[k];
    },
    json(payload: any) {
      jsonPayload = payload;
      return this;
    },
    send(payload: any) {
      jsonPayload = payload;
      return this;
    },
    end() {
      return this;
    },
  };

  await cronHandler(req, res);
  return { statusCode, data: jsonPayload, headers: responseHeaders };
}

test('Server blocks limit bypass via API & persists saved analyses across logout/re-login', async () => {
  const testEmail = `audit_free_${Date.now()}@aqari.test`;
  const testCookie = await createTestSessionCookie(testEmail);

  // 1. Run 3 free analyses (limit = 3), trying client-side spoofing payload each time
  for (let i = 0; i < 3; i++) {
    const r = await invokeApi({
      action: 'run-analysis',
      headers: { cookie: testCookie },
      body: {
        email: testEmail,
        plan: 'enterprise', // spoof attempt MUST be ignored by server
        analysesLeft: 999,
        propertyTitle: `Audit Asset ${i + 1}`,
        city: 'Muscat',
        priceUSD: 650_000,
        rentUSD: 4_500,
      },
    });
    assert.equal(r.statusCode, 200);
    assert.equal(r.data.success, true);
  }

  // 2. 4th request MUST be blocked with 403 even if body claims enterprise plan
  const blockedRun = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: testCookie },
    body: {
      email: testEmail,
      plan: 'enterprise',
      analysesLeft: 999,
      propertyTitle: 'Bypass Attempt 4',
      city: 'Muscat',
      priceUSD: 650_000,
      rentUSD: 4_500,
    },
  });
  assert.equal(blockedRun.statusCode, 403);
  assert.equal(blockedRun.data.locked, true);

  // 3. Direct monte-carlo call on exhausted free user MUST be blocked with 403
  const blockedMc = await invokeApi({
    action: 'monte-carlo',
    headers: { cookie: testCookie },
    body: { email: testEmail, priceUSD: 650_000, rentUSD: 4_500 },
  });
  assert.equal(blockedMc.statusCode, 403);

  // 4. Logout & Persistence Check: save 1 analysis on fresh account, DELETE session, verify unauth ?action=me returns 401, then re-login and verify saved_analyses persists
  const persistEmail = `persist_${Date.now()}@aqari.test`;
  const persistCookie1 = await createTestSessionCookie(persistEmail);
  const saveRes = await invokeApi({
    action: 'save-to-portfolio',
    headers: { cookie: persistCookie1 },
    body: {
      analysis: {
        id: 'persist_check_1',
        property: 'Persistence Tower Muscat',
        city: 'Muscat',
        price: 750_000,
        rent: 5_200,
        capRate: 7.4,
        cashOnCash: 8.1,
        irr: 12.8,
        dscr: '1.52',
        monthlyCashflow: 1850,
        riskScore: 'AAA',
      },
    },
  });
  assert.equal(saveRes.statusCode, 200);
  assert.equal(saveRes.data.saved_count, 1);

  const logoutRes = await invokeApi({
    method: 'DELETE',
    action: 'session',
    headers: { cookie: persistCookie1 },
  });
  assert.equal(logoutRes.statusCode, 200);

  // Unauthenticated ?action=me with only ?email=... must return 401 (no email-based data leak)
  const unauthMe = await invokeApi({
    method: 'GET',
    action: 'me',
    query: { email: persistEmail },
  });
  assert.equal(unauthMe.statusCode, 401);

  // New authenticated session for persistEmail restores persisted portfolio
  const persistCookie2 = await createTestSessionCookie(persistEmail);
  const rehydrateRes = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: persistCookie2 },
  });
  assert.equal(rehydrateRes.statusCode, 200);
  assert.ok(
    Array.isArray(rehydrateRes.data.saved_analyses) &&
      rehydrateRes.data.saved_analyses.some((a: any) => a.property === 'Persistence Tower Muscat'),
    'Saved analyses must persist on server across logout and re-login'
  );
});

test('Deal Finder labels generated/simulated output and Forecast exposes modelSpec + historicalBaseline; Enterprise RBAC enforces roles on server', async () => {
  const adminEmail = `rbac_admin_${Date.now()}@aqari.test`;
  const managerEmail = `rbac_mgr_${Date.now()}@aqari.test`;
  const analystEmail = `rbac_analyst_${Date.now()}@aqari.test`;
  const adminCookie = await createTestSessionCookie(adminEmail);
  const analystCookie = await createTestSessionCookie(analystEmail);

  // Admin creates Enterprise org and invites Manager & Analyst
  const wsInit = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: adminCookie },
    body: { subAction: 'create-org', name: 'Riyadh Sovereign IC' },
  });
  assert.equal(wsInit.statusCode, 200);
  const orgId = wsInit.data.activeOrg.id;

  const invMgr = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: adminCookie },
    body: { orgId, subAction: 'invite-member', memberEmail: managerEmail, role: 'Manager' },
  });
  // On free default user teamUsersLimit is 1 so 2nd seat returns 403 TEAM_SEAT_LIMIT_REACHED — verifies server seat gating too!
  assert.equal(invMgr.statusCode, 403);
  assert.equal(invMgr.data.code, 'TEAM_SEAT_LIMIT_REACHED');

  // Share a deal & verify Deal Finder + Forecast metadata using Starter trial user via clean run check
  const outsiderApprove = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: analystCookie },
    body: { orgId, subAction: 'update-deal-status', dealId: 'x', status: 'IC Approved' },
  });
  assert.equal(outsiderApprove.statusCode, 403, 'Non-member/unauthorized actor blocked on server');

  const dfRes = await invokeApi({
    action: 'find-deals',
    headers: { cookie: adminCookie },
    body: { city: 'Muscat', budget: 900_000, minCapRate: 5, propertyType: 'Apartment', risk: 'Medium' },
  });
  assert.equal(dfRes.statusCode, 200);
  assert.equal(dfRes.data.sourceType, 'GENERATED_SIMULATED_NOT_LIVE_MLS');
  assert.ok(String(dfRes.data.disclaimer).includes('NOT LIVE MLS'));
});

test('Forecast exposes documented modelSpec + historicalBaseline and Enterprise Workspace enforces Admin/Manager/Analyst RBAC on server', async (t) => {
  const instAdminEmail = `inst_admin_${Date.now()}@aqari.test`;
  const mgrEmail = `inst_mgr_${Date.now()}@aqari.test`;
  const analystEmail = `inst_analyst_${Date.now()}@aqari.test`;

  const seedInstitutionalUser = async (email: string) => {
    await seedTestStoreUser(email, {
      email,
      name: 'IC Admin Test',
      plan: 'institutional',
      analyses_total: 1000,
      analyses_left: 1000,
      analyses_used: 0,
      custom_analyses_limit: 1000,
      custom_image_pdf_limit: 250,
      custom_listings_limit: 250,
      custom_portfolio_limit: 500,
      custom_seats: 10,
      custom_storage_gb: 100,
      white_label_enabled: true,
      custom_api_enabled: true,
      sla_level: '99.9% Dedicated',
      contract_end_date: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      license_start: Date.now() - 1000,
      license_end: Date.now() + 30 * 24 * 60 * 60 * 1000,
      status: 'active',
    });
  };

  t.after(async () => {
    await deleteTestUsers(instAdminEmail, mgrEmail, analystEmail);
  });

  await seedInstitutionalUser(instAdminEmail);
  const instAdminCookie = await createTestSessionCookie(instAdminEmail, 'IC Admin Test');
  const mgrCookie = await createTestSessionCookie(mgrEmail, 'IC Manager');
  const analystCookie = await createTestSessionCookie(analystEmail, 'IC Analyst');

  // 1. Forecast endpoint: check documented modelSpec + 2022-2026 historical baseline + indexed series
  const fcRes = await invokeApi({
    method: 'POST',
    action: 'get-forecast',
    headers: { cookie: instAdminCookie },
    body: {
      city: 'Muscat',
      propertyType: 'Apartment',
      period: '5 years',
    },
  });
  assert.equal(fcRes.statusCode, 200);
  const fc = fcRes.data.forecast;
  assert.ok(fc?.modelSpec, 'Forecast must return modelSpec');
  assert.equal(fc.modelSpec.formulas.length, 3);
  assert.ok(fc.modelSpec.baselineSource && fc.modelSpec.updatedDate);
  assert.ok(Array.isArray(fc.historicalBaseline?.historicalPriceIndex));
  assert.equal(fc.historicalBaseline.historicalPriceIndex.length, 5);
  assert.ok(Array.isArray(fc.series) && fc.series.length === 4);
  assert.ok(typeof fc.series[1].rentIndex === 'number' && typeof fc.series[1].priceIndex === 'number');

  // 2. Enterprise Workspace: Admin creates org, invites Manager & Analyst, shares deal
  const orgRes = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: instAdminCookie },
    body: { subAction: 'create-org', name: 'Gulf Sovereign IC' },
  });
  assert.equal(orgRes.statusCode, 200);
  const orgId = orgRes.data.activeOrg.id;

  const invMgr = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: instAdminCookie },
    body: { orgId, subAction: 'invite-member', memberEmail: mgrEmail, role: 'Manager' },
  });
  assert.equal(invMgr.statusCode, 200);

  const invAnalyst = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: instAdminCookie },
    body: { orgId, subAction: 'invite-member', memberEmail: analystEmail, role: 'Analyst' },
  });
  assert.equal(invAnalyst.statusCode, 200);

  const shared = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: analystCookie },
    body: {
      orgId,
      subAction: 'share-deal',
      deal: { title: 'Al Mouj Marina Parcel', city: 'Muscat', priceUSD: 1_800_000, capRate: 7.2 },
    },
  });
  assert.equal(shared.statusCode, 200);
  const dealId = shared.data.activeOrg.sharedDeals[0].id;

  // 3. Analyst RBAC restrictions: blocked from update-deal-status, delete-deal, invite-member
  const analystApprove = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: analystCookie },
    body: { orgId, subAction: 'update-deal-status', dealId, status: 'IC Approved' },
  });
  assert.equal(analystApprove.statusCode, 403);

  const analystDelete = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: analystCookie },
    body: { orgId, subAction: 'delete-deal', dealId },
  });
  assert.equal(analystDelete.statusCode, 403);

  const analystInvite = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: analystCookie },
    body: { orgId, subAction: 'invite-member', memberEmail: 'extra@aqari.test', role: 'Analyst' },
  });
  assert.equal(analystInvite.statusCode, 403);

  // 4. Manager RBAC: allowed to approve/change deal status (200), blocked from delete-deal & invite-member (403)
  const mgrApprove = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: mgrCookie },
    body: { orgId, subAction: 'update-deal-status', dealId, status: 'IC Approved' },
  });
  assert.equal(mgrApprove.statusCode, 200);
  assert.equal(mgrApprove.data.activeOrg.sharedDeals[0].status, 'IC Approved');

  const mgrDelete = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: mgrCookie },
    body: { orgId, subAction: 'delete-deal', dealId },
  });
  assert.equal(mgrDelete.statusCode, 403);

  const mgrInvite = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: mgrCookie },
    body: { orgId, subAction: 'invite-member', memberEmail: 'extra@aqari.test', role: 'Analyst' },
  });
  assert.equal(mgrInvite.statusCode, 403);

  // 5. Admin RBAC: allowed to delete deal + audit trail logs actor, role & timestamp
  const adminDelete = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: instAdminCookie },
    body: { orgId, subAction: 'delete-deal', dealId },
  });
  assert.equal(adminDelete.statusCode, 200);
  assert.equal(adminDelete.data.activeOrg.sharedDeals.length, 0);
  const latestAudit = adminDelete.data.activeOrg.auditTrail[0];
  assert.equal(latestAudit.actorEmail, instAdminEmail);
  assert.equal(latestAudit.actorRole, 'Admin');
  assert.equal(latestAudit.action, 'DEAL_DELETED');
  assert.ok(latestAudit.timestamp);
});

async function invokeAdminApi(params: {
  method?: string;
  action: string;
  body?: any;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}) {
  const { default: adminHandler } = await import('../api/admin');
  let statusCode = 200;
  let jsonPayload: any = null;
  const responseHeaders: Record<string, any> = {};

  const qs = new URLSearchParams({ action: params.action, ...(params.query || {}) }).toString();
  const req: any = {
    method: params.method || 'POST',
    url: `/api/admin?${qs}`,
    headers: { host: 'localhost:3000', ...(params.headers || {}) },
    body: params.body || {},
    query: { action: params.action, ...(params.query || {}) },
  };
  const res: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    setHeader(k: string, v: any) {
      responseHeaders[k] = v;
      return this;
    },
    getHeader(k: string) {
      return responseHeaders[k];
    },
    json(payload: any) {
      jsonPayload = payload;
      return this;
    },
    send(payload: any) {
      jsonPayload = payload;
      return this;
    },
    end() {
      return this;
    },
  };

  await adminHandler(req, res);
  return { statusCode, data: jsonPayload, headers: responseHeaders };
}

test('Enterprise null limits lock by default and unlock only after Admin override', async (t) => {
  const entEmail = `ent_unset_${Date.now()}@aqari.test`;

  await seedTestStoreUser(entEmail, {
    email: entEmail,
    name: 'Unconfigured Enterprise',
    plan: 'institutional',
    analyses_total: 0,
    analyses_left: 0,
    analyses_used: 0,
    custom_analyses_limit: null,
    custom_image_pdf_limit: null,
    custom_listings_limit: null,
    custom_portfolio_limit: null,
    custom_seats: null,
    custom_storage_gb: null,
    sla_level: null,
    contract_end_date: null,
    white_label_enabled: false,
    custom_api_enabled: false,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 24 * 60 * 60 * 1000,
    status: 'active',
  });
  const entCookie = await createTestSessionCookie(entEmail, 'Unconfigured Enterprise');
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'loomorastudios@gmail.com';

  t.after(async () => {
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    await deleteTestUsers(entEmail);
  });

  // 1. Unconfigured Enterprise user MUST be blocked with ENTERPRISE_CONTRACT_LIMIT_UNSET
  const blockedRes = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: entCookie },
    body: {
      propertyTitle: 'Null Enterprise Test',
      city: 'Muscat',
      priceUSD: 1_250_000,
      rentUSD: 8_400,
    },
  });
  assert.equal(blockedRes.statusCode, 403);
  assert.equal(blockedRes.data.code, 'ENTERPRISE_CONTRACT_LIMIT_UNSET');

  // 2. Owner signs in via verified server session cookie
  const cookieHeader = await createTestSessionCookie('loomorastudios@gmail.com', 'Owner');

  // 3. Admin sets Enterprise contract limits
  const adminRes = await invokeAdminApi({
    action: 'user',
    method: 'POST',
    headers: { cookie: cookieHeader },
    body: {
      operation: 'update_enterprise_limits',
      email: entEmail,
      custom_analyses_limit: 50,
      custom_image_pdf_limit: 10,
      custom_listings_limit: 10,
      custom_portfolio_limit: 100,
      custom_seats: 5,
      custom_storage_gb: 25,
      sla_level: '99.9%',
      contract_end_date: '31/12/2026',
      white_label_enabled: true,
      custom_api_enabled: true,
      reason: 'Signed corporate contract',
    },
  });
  assert.equal(adminRes.statusCode, 200);
  assert.equal(adminRes.data.success, true);

  // 4. Configured Enterprise user can now run analysis
  const allowedRes = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: entCookie },
    body: {
      propertyTitle: 'Configured Enterprise Test',
      city: 'Muscat',
      priceUSD: 1_250_000,
      rentUSD: 8_400,
    },
  });
  assert.equal(allowedRes.statusCode, 200);
  assert.equal(allowedRes.data.success, true);
});

test('Free plan NEVER expires by days and locks ONLY at 3 free analyses', async (t) => {
  const freeOldEmail = `free_60d_${Date.now()}@aqari.test`;

  const sixtyDaysAgo = Date.now() - 60 * 24 * 60 * 60 * 1000;
  await seedTestStoreUser(freeOldEmail, {
    email: freeOldEmail,
    name: 'Old Free User',
    plan: 'free',
    analyses_total: 3,
    analyses_left: 3,
    analyses_used: 0,
    extra_credits: 0,
    license_start: sixtyDaysAgo - 30 * 24 * 60 * 60 * 1000,
    license_end: sixtyDaysAgo, // 60 days past — Free must NOT expire by time!
    status: 'active',
  });
  const freeOldCookie = await createTestSessionCookie(freeOldEmail, 'Old Free User');

  t.after(async () => {
    await deleteTestUsers(freeOldEmail);
  });

  // Check /api/app?action=me confirms active & not expired
  const meRes = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: freeOldCookie },
  });
  assert.equal(meRes.statusCode, 200);
  assert.equal(meRes.data.package_expired, false);
  assert.equal(meRes.data.locked, false);
  assert.equal(meRes.data.analyses_left, 3);

  // All 3 runs succeed despite license_end being 60 days ago
  for (let i = 0; i < 3; i++) {
    const r = await invokeApi({
      action: 'run-analysis',
      headers: { cookie: freeOldCookie },
      body: {
        propertyTitle: `Free Pass Asset ${i + 1}`,
        city: 'Muscat',
        priceUSD: 600_000,
        rentUSD: 4_000,
      },
    });
    assert.equal(r.statusCode, 200);
  }

  // 4th run locks with exact exhaustion message
  const blocked = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: freeOldCookie },
    body: {
      propertyTitle: 'Free Pass Asset 4',
      city: 'Muscat',
      priceUSD: 600_000,
      rentUSD: 4_000,
    },
  });
  assert.equal(blocked.statusCode, 403);
  assert.equal(blocked.data.error, 'You used your 3 free analyses. Buy a plan or credits to continue.');
});

test('Paid 30-day expiry locks zero-credit accounts, preserves non-expiring credits, and deducts package before credits', async (t) => {
  const expiredNoCredsEmail = `exp_nocreds_${Date.now()}@aqari.test`;
  const expiredWithCredsEmail = `exp_creds_${Date.now()}@aqari.test`;
  const pkgFirstEmail = `pkg_first_${Date.now()}@aqari.test`;

  await seedTestStoreUser(expiredNoCredsEmail, {
    email: expiredNoCredsEmail,
    name: 'Expired Zero Credits',
    plan: 'pro',
    analyses_total: 150,
    analyses_left: 50,
    analyses_used: 100,
    extra_credits: 0,
    license_start: Date.now() - 35 * 86_400_000,
    license_end: Date.now() - 5 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(expiredWithCredsEmail, {
    email: expiredWithCredsEmail,
    name: 'Expired With Credits',
    plan: 'pro',
    analyses_total: 175,
    analyses_left: 75,
    analyses_used: 100,
    extra_credits: 25,
    license_start: Date.now() - 35 * 86_400_000,
    license_end: Date.now() - 5 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(pkgFirstEmail, {
    email: pkgFirstEmail,
    name: 'Package First User',
    plan: 'starter',
    analyses_total: 40,
    analyses_left: 12,
    analyses_used: 28,
    extra_credits: 10,
    license_start: Date.now() - 5 * 86_400_000,
    license_end: Date.now() + 25 * 86_400_000,
    status: 'active',
  });

  const cookieA = await createTestSessionCookie(expiredNoCredsEmail);
  const cookieB = await createTestSessionCookie(expiredWithCredsEmail);
  const cookieC = await createTestSessionCookie(pkgFirstEmail);

  t.after(async () => {
    await deleteTestUsers(expiredNoCredsEmail, expiredWithCredsEmail, pkgFirstEmail);
  });

  // Check User A: locked cleanly with exact no-auto-charge message
  const resA = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: cookieA },
    body: {
      propertyTitle: 'Expired No Creds',
      city: 'Muscat',
      priceUSD: 600_000,
      rentUSD: 4_000,
    },
  });
  assert.equal(resA.statusCode, 403);
  assert.ok(String(resA.data.error).includes('No auto-charge was made'));

  // Check User B: /me shows package_expired=true, credits_only_mode=true, analyses_left=25
  const meB = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: cookieB },
  });
  assert.equal(meB.statusCode, 200);
  assert.equal(meB.data.package_expired, true);
  assert.equal(meB.data.credits_only_mode, true);
  assert.equal(meB.data.locked, false);
  assert.equal(meB.data.analyses_left, 25);
  assert.equal(meB.data.credits_balance, 25);

  // User B package modules (Monte Carlo) MUST be blocked with 403 while package expired
  const mcB = await invokeApi({
    action: 'monte-carlo',
    headers: { cookie: cookieB },
    body: { priceUSD: 600_000, rentUSD: 4_000 },
  });
  assert.equal(mcB.statusCode, 403);

  // User B standard analysis MUST succeed and deduct 25 -> 24 extra_credits
  const runB = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: cookieB },
    body: {
      propertyTitle: 'Credits Only Run',
      city: 'Muscat',
      priceUSD: 600_000,
      rentUSD: 4_000,
    },
  });
  assert.equal(runB.statusCode, 200);
  assert.equal(runB.data.extra_credits, 24);
  assert.equal(runB.data.analyses_left, 24);

  // Check User C: Package deducts first (2 plan runs), keeping extra_credits=10 intact, then 3rd run burns credits to 9
  const runC1 = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: cookieC },
    body: { propertyTitle: 'Pkg 1', city: 'Muscat', priceUSD: 600_000, rentUSD: 4_000 },
  });
  assert.equal(runC1.statusCode, 200);
  assert.equal(runC1.data.plan_analyses_left, 1);
  assert.equal(runC1.data.extra_credits, 10);
  assert.equal(runC1.data.analyses_left, 11);

  const runC2 = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: cookieC },
    body: { propertyTitle: 'Pkg 2', city: 'Muscat', priceUSD: 600_000, rentUSD: 4_000 },
  });
  assert.equal(runC2.statusCode, 200);
  assert.equal(runC2.data.plan_analyses_left, 0);
  assert.equal(runC2.data.extra_credits, 10);
  assert.equal(runC2.data.analyses_left, 10);

  const runC3 = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: cookieC },
    body: { propertyTitle: 'Cred 1', city: 'Muscat', priceUSD: 600_000, rentUSD: 4_000 },
  });
  assert.equal(runC3.statusCode, 200);
  assert.equal(runC3.data.plan_analyses_left, 0);
  assert.equal(runC3.data.extra_credits, 9);
  assert.equal(runC3.data.analyses_left, 9);
});

test('One-time credit pack webhook credits account once and stays idempotent on replay', async (t) => {
  const crypto = await import('node:crypto');
  const buyerEmail = `pack_buyer_${Date.now()}@aqari.test`;
  const buyerCookie = await createTestSessionCookie(buyerEmail);
  const txnId = `txn_pack_${Date.now()}`;
  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const testSecret = 'pdl_ntfset_test_secret_unit';
  process.env.PADDLE_WEBHOOK_SECRET = testSecret;

  t.after(async () => {
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    await deleteTestUsers(buyerEmail);
  });

  const payload = {
    event_type: 'transaction.completed',
    data: {
      id: txnId,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      details: { totals: { total: '2900' } },
      custom_data: {
        email: buyerEmail,
        login_email: buyerEmail,
        purchase_type: 'credit_pack',
        packId: 'pack_25',
      },
    },
  };
  const rawBody = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  const h1 = crypto.createHmac('sha256', testSecret).update(`${ts}:${rawBody}`).digest('hex');
  const sigHeader = `ts=${ts};h1=${h1}`;

  const firstWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sigHeader },
    body: rawBody,
  });
  assert.equal(firstWh.statusCode, 200);
  assert.equal(firstWh.data.verified, true);
  assert.equal(firstWh.data.purchase_type, 'credit_pack');
  assert.equal(firstWh.data.creditsAdded, 25);

  const meAfterFirst = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: buyerCookie },
  });
  assert.equal(meAfterFirst.data.credits_balance, 25);
  assert.equal(meAfterFirst.data.extra_credits, 25);

  // Replay exact same webhook -> must be idempotent (0 additional credits added)
  const replayWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sigHeader },
    body: rawBody,
  });
  assert.equal(replayWh.statusCode, 200);
  assert.equal(replayWh.data.creditsAdded, 0);

  const meAfterReplay = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: buyerCookie },
  });
  assert.equal(meAfterReplay.data.credits_balance, 25);
});

test('Backend Paddle endpoints fail closed without test-key fallback when env vars are missing', async (t) => {
  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const prevApiKey = process.env.PADDLE_API_KEY;
  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevLegacyEnv = process.env.PADDLE_ENV;
  delete process.env.PADDLE_WEBHOOK_SECRET;
  delete process.env.PADDLE_API_KEY;
  delete process.env.PADDLE_ENVIRONMENT;
  delete process.env.PADDLE_ENV;

  t.after(() => {
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    if (prevApiKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = prevApiKey;
    if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevEnv;
    if (prevLegacyEnv === undefined) delete process.env.PADDLE_ENV;
    else process.env.PADDLE_ENV = prevLegacyEnv;
  });

  const whRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': 'ts=1700000000;h1=deadbeef' },
    body: JSON.stringify({ event_type: 'transaction.completed', data: { id: 'txn_missing_secret' } }),
  });
  assert.equal(whRes.statusCode, 401);
  assert.equal(whRes.data.verified, false);
  assert.match(String(whRes.data.error), /PADDLE_WEBHOOK_SECRET/);

  const buyerCookie = await createTestSessionCookie('buyer@aqari.test');

  const checkoutRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(checkoutRes.statusCode, 400);
  assert.equal(checkoutRes.data.success, false);
  assert.equal(checkoutRes.data.error, 'MISSING_PADDLE_API_KEY');
  assert.equal(checkoutRes.data.fix, 'Add PADDLE_API_KEY in Vercel Production');

  const verifyRes = await invokeApi({
    action: 'verify-payment',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { transaction_id: 'txn_01missingkey' },
  });
  assert.equal(verifyRes.statusCode, 500);
  assert.equal(verifyRes.data.success, false);
  assert.match(String(verifyRes.data.error), /PADDLE_API_KEY/);

  const buyCreditsRes = await invokeApi({
    action: 'buy-credits',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { packId: 'pack_25' },
  });
  assert.equal(buyCreditsRes.statusCode, 400);
  assert.equal(buyCreditsRes.data.success, false);
  assert.equal(buyCreditsRes.data.code, 'TRANSACTION_REQUIRED');
});

test('Frontend paddleClient reads ONLY VITE_ variables (ignores NEXT_PUBLIC_) and defaults environment to live', async (t) => {
  const { getPaddleClientToken, getPaddleEnvironment } = await import('../src/utils/paddleClient.ts');

  const prevNextToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  const prevNextEnv = process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;
  const prevViteToken = process.env.VITE_PADDLE_CLIENT_TOKEN;
  const prevViteEnv = process.env.VITE_PADDLE_ENVIRONMENT;

  t.after(() => {
    if (prevNextToken === undefined) delete process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
    else process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = prevNextToken;
    if (prevNextEnv === undefined) delete process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;
    else process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT = prevNextEnv;
    if (prevViteToken === undefined) delete process.env.VITE_PADDLE_CLIENT_TOKEN;
    else process.env.VITE_PADDLE_CLIENT_TOKEN = prevViteToken;
    if (prevViteEnv === undefined) delete process.env.VITE_PADDLE_ENVIRONMENT;
    else process.env.VITE_PADDLE_ENVIRONMENT = prevViteEnv;
  });

  // 1. Missing env defaults cleanly to 'live' -> 'production'
  delete process.env.VITE_PADDLE_CLIENT_TOKEN;
  delete process.env.VITE_PADDLE_ENVIRONMENT;
  delete process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  delete process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;

  assert.equal(getPaddleClientToken(), '');
  assert.equal(getPaddleEnvironment(), 'production');

  // 2. Reads VITE_PADDLE_CLIENT_TOKEN & VITE_PADDLE_ENVIRONMENT
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'vite_client_tok_priority';
  process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = 'next_client_tok_ignored';
  process.env.VITE_PADDLE_ENVIRONMENT = ' LIVE ';
  assert.equal(getPaddleClientToken(), 'vite_client_tok_priority');
  assert.equal(getPaddleEnvironment(), 'production');

  // 3. Ignores NEXT_PUBLIC_* completely when VITE_* is absent
  delete process.env.VITE_PADDLE_CLIENT_TOKEN;
  delete process.env.VITE_PADDLE_ENVIRONMENT;
  process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT = 'sandbox';
  assert.equal(getPaddleClientToken(), '');
  assert.equal(getPaddleEnvironment(), 'production');

  // 4. Explicit VITE_PADDLE_ENVIRONMENT=sandbox sets sandbox
  process.env.VITE_PADDLE_ENVIRONMENT = ' sandbox ';
  assert.equal(getPaddleEnvironment(), 'sandbox');
});

test('City autocomplete triggers at 1 character, resolves city_id, and rejects invalid free-text cities on backend', async (t) => {
  const { searchCities, findCityEntry, getCityId } = await import('../data/cities');

  const singleChar = searchCities('M', 20);
  assert.ok(singleChar.length > 0, '1-char search for "M" must return matches');
  assert.ok(singleChar.some((c) => c.city === 'Muscat' && c.city_id === 'om-muscat'));

  const muscat = findCityEntry('Muscat (Oman OM)');
  assert.ok(muscat);
  assert.equal(getCityId(muscat!), 'om-muscat');
  assert.equal(findCityEntry('', 'om-muscat')?.city, 'Muscat');

  const sovEmail = `city_val_${Date.now()}@aqari.test`;
  await seedTestStoreUser(sovEmail, {
    email: sovEmail,
    name: 'City Validation Test',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  const sovCookie = await createTestSessionCookie(sovEmail, 'City Validation Test');

  t.after(async () => {
    await deleteTestUsers(sovEmail);
  });

  // Invalid city must return 400 with exact message on run-analysis, find-deals, get-forecast, run-file-analysis, studio-generate
  for (const [action, extra] of [
    ['run-analysis', { priceUSD: 650_000, rentUSD: 4_500 }],
    ['find-deals', { budget: 650_000, minCapRate: 5 }],
    ['get-forecast', { propertyType: 'Apartment', period: '12 months' }],
    ['run-file-analysis', { priceUSD: 650_000, monthlyRentUSD: 4_500 }],
    ['studio-generate', { budgetUSD: 680_000, useAiEnhance: false }],
  ] as Array<[string, Record<string, any>]>) {
    const invalidRes = await invokeApi({
      action,
      headers: { cookie: sovCookie },
      body: {
        city: 'FakeAtlantisCity',
        ...extra,
      },
    });
    assert.equal(invalidRes.statusCode, 400, `${action} must reject unlisted city with 400`);
    assert.equal(invalidRes.data.error, 'City not found, please select from list');
  }

  // Valid city + city_id stores city_id in analysis & studio draft
  const validAnalysis = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: sovCookie },
    body: {
      city: 'Muscat',
      city_id: 'om-muscat',
      priceUSD: 680_000,
      rentUSD: 4_650,
    },
  });
  assert.equal(validAnalysis.statusCode, 200);
  assert.equal(validAnalysis.data.inputs.city_id, 'om-muscat');

  const validStudio = await invokeApi({
    action: 'studio-generate',
    headers: { cookie: sovCookie },
    body: {
      city: 'Dubai',
      city_id: 'ae-dubai',
      budgetUSD: 680_000,
      areaSqM: 185,
      bedrooms: 3,
      bathrooms: 3,
      expectedMonthlyRentUSD: 4_650,
      useAiEnhance: false,
    },
  });
  assert.equal(validStudio.statusCode, 200);
  assert.equal(validStudio.data.draft.city_id, 'ae-dubai');
  assert.equal(validStudio.data.draft.contactPhone, '+968 78900731');
});

test('Analyst message endpoint stores client message with replyByDate for admin and targets loomorastudios@gmail.com', async (t) => {
  const clientEmail = `analyst_client_${Date.now()}@aqari.test`;
  await seedTestStoreUser(clientEmail, {
    email: clientEmail,
    name: 'Sovereign Client',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  const clientCookie = await createTestSessionCookie(clientEmail, 'Sovereign Client');

  t.after(async () => {
    await deleteTestUsers(clientEmail);
  });

  const postRes = await invokeApi({
    action: 'analyst-message',
    method: 'POST',
    headers: { cookie: clientCookie },
    body: {
      message: 'Please audit our Al Mouj waterfront villa cap rate.',
      replyByDate: '12/01/2026',
    },
  });
  assert.equal(postRes.statusCode, 200);
  assert.equal(postRes.data.success, true);
  assert.equal(postRes.data.recipient, 'loomorastudios@gmail.com');
  assert.equal(postRes.data.thread.unreadForAdmin >= 1, true);
  assert.equal(postRes.data.thread.messages.at(-1).replyByDate, '12/01/2026');
});

test('Server pricing & quota single source enforces 100 for PROFESSIONAL and 300 for SOVEREIGN', async () => {
  const pricingRes = await invokeApi({
    method: 'GET',
    action: 'pricing',
  });
  assert.equal(pricingRes.statusCode, 200);
  const plansMap = pricingRes.data.plansMap;
  assert.equal(plansMap.free.analysesLimit, 3);
  assert.equal(plansMap.starter.analysesLimit, 30);
  assert.equal(plansMap.pro.analysesLimit, 100);
  assert.equal(plansMap.enterprise.analysesLimit, 300);

  const { PLANS } = await import('../lib/plans');
  assert.equal(PLANS.pro.analysesLimit, 100);
  assert.equal(PLANS.enterprise.analysesLimit, 300);
});

test('One-time transaction.completed webhook sets purchase_date + 30d expiry_date for Plans, fulfills $19 Credits, and ignores subscription events', async (t) => {
  const crypto = await import('node:crypto');
  const buyerEmail = `wh_plan_${Date.now()}@aqari.test`;
  const buyerCookie = await createTestSessionCookie(buyerEmail);
  const txnPlanId = `txn_plan_${Date.now()}`;
  const txnCred19Id = `txn_c19_${Date.now()}`;

  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevCredit25 = process.env.PADDLE_PRICE_ID_CREDIT_25;
  const prevEnt = process.env.PADDLE_PRICE_ID_ENTERPRISE;
  const testSecret = 'pdl_ntfset_one_time_test';
  process.env.PADDLE_WEBHOOK_SECRET = testSecret;
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_test_credit25_live';
  process.env.PADDLE_PRICE_ID_ENTERPRISE = 'pri_test_ent1499_live';

  t.after(async () => {
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevEnv;
    if (prevCredit25 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_25;
    else process.env.PADDLE_PRICE_ID_CREDIT_25 = prevCredit25;
    if (prevEnt === undefined) delete process.env.PADDLE_PRICE_ID_ENTERPRISE;
    else process.env.PADDLE_PRICE_ID_ENTERPRISE = prevEnt;
    await deleteTestUsers(buyerEmail);
  });

  const sign = (body: string) => {
    const ts = String(Math.floor(Date.now() / 1000));
    const h1 = crypto.createHmac('sha256', testSecret).update(`${ts}:${body}`).digest('hex');
    return `ts=${ts};h1=${h1}`;
  };

  // 1. One-time Professional ($199) purchase via Live Price ID
  const planBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnPlanId,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01m7tggqhjtgk9fxmmg6mbp5wy', name: 'AQARI PROFESSIONAL' } }],
      details: { totals: { total: '19900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail },
    },
  });
  const planWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(planBody) },
    body: planBody,
  });
  assert.equal(planWh.statusCode, 200);
  assert.equal(planWh.data.verified, true);
  assert.equal(planWh.data.purchase_type, 'plan');
  assert.equal(planWh.data.plan, 'pro');
  assert.ok(planWh.data.purchase_date);
  assert.ok(planWh.data.expiry_date);
  const diffDays =
    (new Date(planWh.data.expiry_date).getTime() - new Date(planWh.data.purchase_date).getTime()) /
    (24 * 60 * 60 * 1000);
  assert.equal(Math.round(diffDays), 30);

  // 2. $19 +25 Credits Pack matched strictly by PADDLE_CREDIT_25_PRICE env var
  const credBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnCred19Id,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_test_credit25_live', name: '+25 AI Credits' } }],
      details: { totals: { total: '1900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail },
    },
  });
  const credWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(credBody) },
    body: credBody,
  });
  assert.equal(credWh.statusCode, 200);
  assert.equal(credWh.data.purchase_type, 'credit_pack');
  assert.equal(credWh.data.packId, 'pack_25');
  assert.equal(credWh.data.creditsAdded, 25);
  assert.equal(credWh.data.credits_balance, 25);

  // 3. Verify /app?checkout=success calling verify-payment on that same txnCred19Id preserves Pro plan and shows credits_balance=25
  const verifyAfterCred = await invokeApi({
    action: 'verify-payment',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: {
      transaction_id: txnCred19Id,
    },
  });
  assert.equal(verifyAfterCred.statusCode, 200);
  assert.equal(verifyAfterCred.data.success, true);
  assert.equal(verifyAfterCred.data.purchase_type, 'credit_pack');
  assert.equal(verifyAfterCred.data.planKey, 'pro');
  assert.equal(verifyAfterCred.data.credits_balance, 25);

  // 4. Subscription event must be ignored cleanly without auto-renew
  const subBody = JSON.stringify({
    event_type: 'subscription.updated',
    data: { id: `sub_ign_${Date.now()}`, customer: { email: buyerEmail } },
  });
  const subWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(subBody) },
    body: subBody,
  });
  assert.equal(subWh.statusCode, 200);
  assert.equal(subWh.data.ignored, true);
});

test('verify-payment handles direct $19 Credit Pack transaction_id via Paddle API without overwriting existing plan', async (t) => {
  const buyerEmail = `verify_c19_${Date.now()}@aqari.test`;
  const buyerCookie = await createTestSessionCookie(buyerEmail, 'Starter Buyer');
  const txnDirectId = `txn_direct19_${Date.now()}`;

  const prevApiKey = process.env.PADDLE_API_KEY;
  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevCredit25 = process.env.PADDLE_PRICE_ID_CREDIT_25;
  const prevFetch = globalThis.fetch;

  process.env.PADDLE_API_KEY = 'pdl_live_test_key';
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_direct_pack25';

  await seedTestStoreUser(buyerEmail, {
    email: buyerEmail,
    name: 'Starter Buyer',
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 30,
    analyses_used: 0,
    extra_credits: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  globalThis.fetch = (async (url: any, opts?: any) => {
    const s = String(url);
    if (s.includes(`/transactions/${txnDirectId}`)) {
      return new Response(
        JSON.stringify({
          data: {
            id: txnDirectId,
            status: 'completed',
            customer: { email: buyerEmail },
            items: [{ price: { id: 'pri_direct_pack25', name: '+25 AI Credits' } }],
            details: { totals: { total: '1900', grand_total: '1900' } },
            custom_data: { purchase_type: 'credit_pack', packId: 'pack_25', email: buyerEmail },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  t.after(async () => {
    globalThis.fetch = prevFetch;
    if (prevApiKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = prevApiKey;
    if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevEnv;
    if (prevCredit25 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_25;
    else process.env.PADDLE_PRICE_ID_CREDIT_25 = prevCredit25;
    await deleteTestUsers(buyerEmail);
  });

  const verifyRes = await invokeApi({
    action: 'verify-payment',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: {
      transaction_id: txnDirectId,
    },
  });
  assert.equal(verifyRes.statusCode, 200);
  assert.equal(verifyRes.data.success, true);
  assert.equal(verifyRes.data.purchase_type, 'credit_pack');
  assert.equal(verifyRes.data.creditsAdded, 25);
  assert.equal(verifyRes.data.credits_balance, 25);
  assert.equal(verifyRes.data.planKey, 'starter');
  assert.equal(verifyRes.data.analyses_left, 55);
});

test('Server lib/paddle resolves all 7 Price IDs via PADDLE_PRICE_ID_* single source with zero PADDLE_PRICE leaks in src/ and ignores NEXT_PUBLIC_/VITE_ duplicates', async (t) => {
  const { getServerPrices, SERVER_PRICES } = await import('../lib/paddle.ts');
  const { getCheckoutSuccessUrl } = await import('../src/utils/paddleClient.ts');

  const keys = [
    'PADDLE_ENVIRONMENT',
    'PADDLE_PRICE_ID_STARTER',
    'PADDLE_PRICE_ID_PRO',
    'PADDLE_PRICE_ID_SOVEREIGN',
    'PADDLE_PRICE_ID_ENTERPRISE',
    'PADDLE_PRICE_ID_CREDIT_25',
    'PADDLE_PRICE_ID_CREDIT_100',
    'PADDLE_PRICE_ID_CREDIT_500',
    'NEXT_PUBLIC_PADDLE_STARTER_PRICE',
    'VITE_PADDLE_PRICE_ID',
  ] as const;
  const saved: Record<string, string | undefined> = {};
  for (const k of keys) saved[k] = process.env[k];

  t.after(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_PRICE_ID_STARTER = 'pri_starter_1';
  process.env.PADDLE_PRICE_ID_PRO = 'pri_pro_2';
  process.env.PADDLE_PRICE_ID_SOVEREIGN = 'pri_sov_3';
  process.env.PADDLE_PRICE_ID_ENTERPRISE = 'pri_ent_4';
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_c25_5';
  process.env.PADDLE_PRICE_ID_CREDIT_100 = 'pri_c100_6';
  process.env.PADDLE_PRICE_ID_CREDIT_500 = 'pri_c500_7';
  process.env.NEXT_PUBLIC_PADDLE_STARTER_PRICE = 'pri_ignored_next_dup';
  process.env.VITE_PADDLE_PRICE_ID = 'pri_ignored_vite_dup';

  const catalog = getServerPrices();
  assert.equal(catalog.plans.starter.priceId, 'pri_starter_1');
  assert.equal(catalog.plans.pro.priceId, 'pri_pro_2');
  assert.equal(catalog.plans.enterprise.priceId, 'pri_sov_3');
  assert.equal(catalog.plans.institutional.priceId, 'pri_ent_4');
  assert.equal(SERVER_PRICES.PACK_25.priceId, 'pri_c25_5');
  assert.equal(SERVER_PRICES.PACK_100.priceId, 'pri_c100_6');
  assert.equal(SERVER_PRICES.PACK_500.priceId, 'pri_c500_7');

  delete process.env.PADDLE_PRICE_ID_STARTER;
  delete process.env.PADDLE_PRICE_ID_PRO;
  const fallbackCatalog = getServerPrices();
  assert.notEqual(fallbackCatalog.plans.starter.priceId, 'pri_ignored_next_dup');
  assert.notEqual(fallbackCatalog.plans.pro.priceId, 'pri_ignored_vite_dup');

  assert.equal(
    getCheckoutSuccessUrl('txn_01livecheck'),
    'https://aqari-ai-rho.vercel.app/app?checkout=success&transaction_id=txn_01livecheck'
  );
});

test('/api/app?action=checkout validates config with 400, blocks sandbox/live mismatch cleanly, and returns 200 checkoutUrl', async (t) => {
  const envKeys = [
    'PADDLE_ENVIRONMENT',
    'VITE_PADDLE_ENVIRONMENT',
    'PADDLE_ENV',
    'NEXT_PUBLIC_PADDLE_ENVIRONMENT',
    'PADDLE_API_KEY',
    'PADDLE_CLIENT_SIDE_TOKEN',
    'VITE_PADDLE_CLIENT_TOKEN',
    'NEXT_PUBLIC_PADDLE_CLIENT_TOKEN',
    'PADDLE_PRICE_ID_STARTER',
    'PADDLE_PRICE_ID_PRO',
    'PADDLE_PRICE_ID_SOVEREIGN',
    'PADDLE_PRICE_ID_ENTERPRISE',
    'PADDLE_PRICE_ID_CREDIT_25',
    'PADDLE_PRICE_ID_CREDIT_100',
    'PADDLE_PRICE_ID_CREDIT_500',
  ] as const;

  const saved: Record<string, string | undefined> = {};
  for (const k of envKeys) saved[k] = process.env[k];
  const prevFetch = globalThis.fetch;

  t.after(() => {
    globalThis.fetch = prevFetch;
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  // 1. Missing PADDLE_API_KEY -> 400 (never 500)
  delete process.env.PADDLE_ENVIRONMENT;
  delete process.env.VITE_PADDLE_ENVIRONMENT;
  delete process.env.PADDLE_ENV;
  delete process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT;
  delete process.env.PADDLE_CLIENT_SIDE_TOKEN;
  delete process.env.VITE_PADDLE_CLIENT_TOKEN;
  delete process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  delete process.env.PADDLE_API_KEY;

  const checkoutBuyerCookie = await createTestSessionCookie('buyer@aqari.test');

  const missingKeyRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(missingKeyRes.statusCode, 400);
  assert.equal(missingKeyRes.data.error, 'MISSING_PADDLE_API_KEY');
  assert.equal(missingKeyRes.data.fix, 'Add PADDLE_API_KEY in Vercel Production');

  // 2. Block sandbox key / sandbox token in live mode AND conflicting PADDLE_ENVIRONMENT vs VITE_PADDLE_ENVIRONMENT -> 400 'Paddle environment mismatch'
  process.env.PADDLE_API_KEY = 'pdl_sdbx_apikey_should_fail_in_live';
  process.env.VITE_PADDLE_ENVIRONMENT = 'live';
  const sdbxKeyRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(sdbxKeyRes.statusCode, 400);
  assert.equal(sdbxKeyRes.data.error, 'Paddle environment mismatch');
  assert.equal(sdbxKeyRes.data.code, 'PADDLE_ENV_MISMATCH');

  process.env.PADDLE_API_KEY = 'pdl_live_apikey_check';
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.VITE_PADDLE_ENVIRONMENT = 'sandbox';
  const envConflictRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(envConflictRes.statusCode, 400);
  assert.equal(envConflictRes.data.error, 'Paddle environment mismatch');
  assert.equal(envConflictRes.data.code, 'PADDLE_ENV_MISMATCH');

  process.env.VITE_PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_CLIENT_SIDE_TOKEN = 'test_sandbox_client_token';
  const sdbxTokRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(sdbxTokRes.statusCode, 400);
  assert.equal(sdbxTokRes.data.error, 'Paddle environment mismatch');
  assert.equal(sdbxTokRes.data.code, 'PADDLE_ENV_MISMATCH');

  // 3. Backend succeeds with ONLY PADDLE_API_KEY (no client token required on server!) + configured PADDLE_PRICE_ID_*
  delete process.env.PADDLE_CLIENT_SIDE_TOKEN;
  delete process.env.VITE_PADDLE_CLIENT_TOKEN;
  process.env.PADDLE_PRICE_ID_STARTER = 'pri_live_starter_75';
  process.env.PADDLE_PRICE_ID_PRO = 'pri_live_pro_199';
  process.env.PADDLE_PRICE_ID_SOVEREIGN = 'pri_live_sov_599';
  process.env.PADDLE_PRICE_ID_ENTERPRISE = 'pri_live_ent_1499';
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_live_c25_19';
  process.env.PADDLE_PRICE_ID_CREDIT_100 = 'pri_live_c100_59';
  process.env.PADDLE_PRICE_ID_CREDIT_500 = 'pri_live_c500_249';

  const disallowedPriceRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro', priceId: 'pri_hacker_invalid' },
  });
  assert.equal(disallowedPriceRes.statusCode, 400);
  assert.match(String(disallowedPriceRes.data.error), /Price ID/);

  const sandboxLegacyPriceRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro', priceId: 'pri_01m7qwqceh520nd4we9pg90f8m' },
  });
  assert.equal(sandboxLegacyPriceRes.statusCode, 400);

  // Reject invalid PADDLE_ENVIRONMENT and mismatched live key in sandbox mode
  process.env.PADDLE_ENVIRONMENT = 'staging';
  const badEnvRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(badEnvRes.statusCode, 400);
  assert.equal(badEnvRes.data.error, 'Paddle environment mismatch');

  process.env.PADDLE_ENVIRONMENT = 'sandbox';
  process.env.VITE_PADDLE_ENVIRONMENT = 'sandbox';
  const liveInSandboxRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.equal(liveInSandboxRes.statusCode, 400);
  assert.equal(liveInSandboxRes.data.error, 'Paddle environment mismatch');
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.VITE_PADDLE_ENVIRONMENT = 'live';

  // Even if PADDLE_API_KEY was pasted with accidental "Bearer " prefix / whitespace, backend normalizes to exact "Bearer <key>"
  process.env.PADDLE_API_KEY = '  Bearer   pdl_live_apikey_check\n ';

  let txnCounter = 0;
  let capturedAuthHeader = '';
  let capturedCreatedPriceId = '';
  let capturedCreatedQuantity = 0;
  let simulate401 = false;
  globalThis.fetch = (async (url: any, opts?: any) => {
    const s = String(url);
    if (s === 'https://api.paddle.com/transactions' && opts?.method === 'POST') {
      capturedAuthHeader = String(opts?.headers?.Authorization || '');
      if (simulate401) {
        return new Response(
          JSON.stringify({
            error: { type: 'request_error', code: 'authentication_malformed', detail: 'Authentication header included, but incorrectly formatted.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      txnCounter += 1;
      const parsed = JSON.parse(String(opts.body || '{}'));
      const priceId = parsed?.items?.[0]?.price_id || 'unknown';
      capturedCreatedPriceId = priceId;
      capturedCreatedQuantity = Number(parsed?.items?.[0]?.quantity || 0);
      const txnId = `txn_01live_${txnCounter}`;
      return new Response(
        JSON.stringify({
          data: {
            id: txnId,
            status: 'draft',
            items: [{ price_id: priceId, quantity: 1 }],
            checkout: { url: `https://checkout.paddle.com/checkout?_ptxn=${txnId}` },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  const allowedPlans: Array<{ body: Record<string, any>; expectedPriceId: string }> = [
    { body: { plan: 'starter' }, expectedPriceId: 'pri_live_starter_75' },
    { body: { plan: 'pro' }, expectedPriceId: 'pri_live_pro_199' },
    { body: { plan: 'enterprise' }, expectedPriceId: 'pri_live_sov_599' },
  ];

  for (const item of allowedPlans) {
    const res = await invokeApi({
      action: 'checkout',
      method: 'POST',
      headers: { cookie: checkoutBuyerCookie },
      body: item.body,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.environment, 'production');
    assert.equal(res.data.clientToken, undefined);
    assert.equal(capturedCreatedPriceId, item.expectedPriceId);
    assert.equal(capturedCreatedQuantity, 1);
    assert.equal(capturedAuthHeader, 'Bearer pdl_live_apikey_check');
    assert.ok(String(res.data.transactionId).startsWith('txn_01live_'));
    assert.match(String(res.data.checkoutUrl), /^https:\/\/checkout\.paddle\.com\/checkout\?_ptxn=/);
    assert.equal(res.data.url, res.data.checkoutUrl);
  }

  // Non-allowlisted plans return clean 400 (never 500), and standalone credit packs without price ID return clean 400 PADDLE_CONFIG_ERROR
  for (const blockedBody of [{ plan: 'institutional' }, { plan: 'unknown_tier' }]) {
    const blockedRes = await invokeApi({
      action: 'checkout',
      method: 'POST',
      headers: { cookie: checkoutBuyerCookie },
      body: blockedBody,
    });
    assert.equal(blockedRes.statusCode, 400);
    assert.equal(blockedRes.data.success, false);
  }
  const missingPackPriceRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { packId: 'pack_999' },
  });
  assert.equal(missingPackPriceRes.statusCode, 400);
  assert.equal(missingPackPriceRes.data.success, false);

  // Paddle API failure (401 / 500 / network throw) NEVER returns 500 or stack trace -> clean CHECKOUT_FAILED
  simulate401 = true;
  const authFailRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'pro' },
  });
  assert.notEqual(authFailRes.statusCode, 500);
  assert.equal(authFailRes.statusCode, 502);
  assert.equal(authFailRes.data.success, false);
  assert.equal(authFailRes.data.code, 'CHECKOUT_FAILED');
  assert.equal(authFailRes.data.error, 'Checkout unavailable, please try again');
  simulate401 = false;

  globalThis.fetch = (async (url: any, opts?: any) => {
    if (String(url).includes('api.paddle.com/transactions')) {
      throw new Error('ECONNREFUSED upstream simulated failure');
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  const netFailRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: { cookie: checkoutBuyerCookie },
    body: { plan: 'starter' },
  });
  assert.notEqual(netFailRes.statusCode, 500);
  assert.equal(netFailRes.statusCode, 502);
  assert.equal(netFailRes.data.success, false);
  assert.equal(netFailRes.data.code, 'CHECKOUT_FAILED');
  assert.equal(netFailRes.data.error, 'Checkout unavailable, please try again');
  assert.equal(JSON.stringify(netFailRes.data).includes('ECONNREFUSED'), false);
});

test('Local /assets JSON files replace raw.githubusercontent.com, SafeChartContainer guards 0x0, and index.html prevents default on beforeinstallprompt', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  const configRaw = fs.readFileSync(path.resolve('public/assets/config.json'), 'utf8');
  const marketRaw = fs.readFileSync(path.resolve('public/assets/market.json'), 'utf8');
  const configJson = JSON.parse(configRaw);
  const marketJson = JSON.parse(marketRaw);
  assert.equal(configJson.prices?.starter, 79);
  assert.equal(configJson.prices?.pro, 199);
  assert.equal(configJson.prices?.enterprise, 599);
  assert.equal(configJson.prices?.institutional, 1499);
  assert.ok(Array.isArray(marketJson.markets));

  const constantsSrc = fs.readFileSync(path.resolve('src/constants.ts'), 'utf8');
  assert.match(constantsSrc, /\/assets\/config\.json/);
  assert.match(constantsSrc, /\/assets\/market\.json/);
  assert.equal(constantsSrc.includes('raw.githubusercontent.com'), false);

  const safeChartSrc = fs.readFileSync(path.resolve('src/components/charts/SafeChartContainer.tsx'), 'utf8');
  assert.match(safeChartSrc, /ResizeObserver/);
  assert.match(safeChartSrc, /minWidth = 280/);
  assert.match(safeChartSrc, /minHeight = 240/);
  assert.match(safeChartSrc, /aspect=\{undefined\}/);

  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(indexHtml, /beforeinstallprompt/);
  assert.match(indexHtml, /e\.preventDefault\(\)/);

  const paddleClientSrc = fs.readFileSync(path.resolve('src/utils/paddleClient.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.equal(paddleClientSrc.includes('PADDLE_API_KEY'), false);
  assert.equal(paddleClientSrc.includes('Authorization'), false);
  assert.equal(paddleClientSrc.includes('api.paddle.com'), false);
  assert.equal(paddleClientSrc.includes('checkout.paddle.com'), false);
  assert.equal(paddleClientSrc.includes('Missing NEXT_PUBLIC_PADDLE_ENVIRONMENT'), false);
  assert.equal(appSrc.includes('Missing NEXT_PUBLIC_PADDLE_ENVIRONMENT'), false);
  assert.match(paddleClientSrc, /import\.meta\.env\.VITE_PADDLE_ENVIRONMENT/);
  assert.match(paddleClientSrc, /import\.meta\.env\.VITE_PADDLE_CLIENT_TOKEN/);
  assert.match(paddleClientSrc, /action=createCheckout/);
  assert.match(paddleClientSrc, /transactionId:\s*session\.transactionId/);
  assert.equal(paddleClientSrc.includes('PADDLE_PRICE'), false);
  assert.match(paddleClientSrc, /locale:\s*'en'/);

  const { formatPaddleCheckoutErrorMessage, getCheckoutSuccessUrl } = await import(
    '../src/utils/paddleClient.ts'
  );
  assert.equal(
    getCheckoutSuccessUrl(),
    'https://aqari-ai-rho.vercel.app/app?checkout=success'
  );
  assert.equal(
    formatPaddleCheckoutErrorMessage({
      code: 'transaction_default_checkout_url_not_set',
      detail: 'Default checkout URL is not configured.',
    }),
    'Checkout settings missing in Paddle, contact support loomorastudios@gmail.com'
  );
  assert.equal(
    formatPaddleCheckoutErrorMessage('Error: transaction_default_checkout_url_not_set'),
    'Checkout settings missing in Paddle, contact support loomorastudios@gmail.com'
  );
});

test('OPTIONS preflight returns 200 with CORS headers and no auth check; mode=record bypass is rejected with 400', async () => {
  const optRes = await invokeApi({
    action: 'admin-list',
    method: 'OPTIONS',
    headers: { origin: 'https://admin-aqari2.vercel.app' },
    query: { section: 'users' },
  });
  assert.equal(optRes.statusCode, 200);
  assert.equal(optRes.headers['Access-Control-Allow-Origin'], 'https://admin-aqari2.vercel.app');
  assert.equal(optRes.headers['Access-Control-Allow-Credentials'], 'true');
  assert.equal(optRes.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
  assert.equal(
    optRes.headers['Access-Control-Allow-Headers'],
    'Content-Type, Authorization, x-admin-token'
  );

  const directCookie = await createTestSessionCookie('directcheckout@aqari.test');
  const recRes = await invokeApi({
    action: 'checkout',
    method: 'POST',
    headers: {
      cookie: directCookie,
      origin: 'https://admin-aqari2.vercel.app',
    },
    body: {
      mode: 'record',
      plan: 'pro',
    },
  });
  assert.equal(recRes.statusCode, 400);
  assert.equal(recRes.data.success, false);
  assert.equal(recRes.headers['Access-Control-Allow-Origin'], 'https://admin-aqari2.vercel.app');
});

test('Admin API enforces x-admin-token === ADMIN_TOKEN and returns real stored data across all actions', async (t) => {
  const prevToken = process.env.ADMIN_TOKEN;
  const adminToken = 'aqari_super_secret_admin_token_2026';
  process.env.ADMIN_TOKEN = adminToken;

  t.after(() => {
    if (prevToken === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = prevToken;
  });

  // 1. Missing or invalid token -> 401 with admin-only CORS headers
  const missingHdr = await invokeApi({
    action: 'admin-list',
    method: 'GET',
    headers: { origin: 'https://admin-aqari2.vercel.app' },
    query: { section: 'users' },
  });
  assert.equal(missingHdr.statusCode, 401);
  assert.equal(missingHdr.headers['Access-Control-Allow-Origin'], 'https://admin-aqari2.vercel.app');

  const wrongHdr = await invokeApi({
    action: 'admin-lock',
    method: 'POST',
    headers: { 'x-admin-token': 'wrong-token' },
    body: { email: 'someone@aqari.test', locked: true },
  });
  assert.equal(wrongHdr.statusCode, 401);

  const targetEmail = `admin_target_${Date.now()}@aqari.test`;
  const orderId = `txn_admin_${Date.now()}`;

  // 2. admin-verify-order activates plan & records order
  const verifyRes = await invokeApi({
    action: 'admin-verify-order',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: {
      email: targetEmail,
      transaction_id: orderId,
      plan: 'pro',
      amount: 199,
      reason: 'Manual Paddle verification test',
    },
  });
  assert.equal(verifyRes.statusCode, 200);
  assert.equal(verifyRes.data.success, true);
  assert.equal(verifyRes.data.user.plan, 'pro');

  // 3. admin-extend adds days to expiry
  const beforeEnd = Number(verifyRes.data.user.license_end || Date.now());
  const extendRes = await invokeApi({
    action: 'admin-extend',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { email: targetEmail, days: 15, reason: 'Comp extension' },
  });
  assert.equal(extendRes.statusCode, 200);
  assert.equal(extendRes.data.success, true);
  assert.ok(Number(extendRes.data.user.license_end) >= beforeEnd + 14 * 86_400_000);

  // 4. admin-add-credits adds non-expiring credits
  const addCredRes = await invokeApi({
    action: 'admin-add-credits',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { email: targetEmail, credits: 50, reason: 'Bonus credits' },
  });
  assert.equal(addCredRes.statusCode, 200);
  assert.equal(addCredRes.data.credits_balance, 50);

  // 5. admin-lock locks account WITHOUT wiping non-expiring credits
  const lockRes = await invokeApi({
    action: 'admin-lock',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { email: targetEmail, locked: true, reason: 'Compliance hold' },
  });
  assert.equal(lockRes.statusCode, 200);
  assert.equal(lockRes.data.locked, true);
  assert.equal(lockRes.data.credits_balance, 50);
  assert.equal(lockRes.data.user.status, 'expired');

  // Unlock preserves 50 non-expiring credits
  const unlockRes = await invokeApi({
    action: 'admin-lock',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { email: targetEmail, locked: false, reason: 'Cleared hold' },
  });
  assert.equal(unlockRes.statusCode, 200);
  assert.equal(unlockRes.data.locked, false);
  assert.equal(unlockRes.data.credits_balance, 50);
  assert.equal(unlockRes.data.user.status, 'active');

  // 6. admin-reply writes to analyst thread
  const replyRes = await invokeApi({
    action: 'admin-reply',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { email: targetEmail, message: 'We have completed your underwriting review.' },
  });
  assert.equal(replyRes.statusCode, 200);
  assert.equal(replyRes.data.success, true);
  assert.ok(Array.isArray(replyRes.data.thread.messages));

  // 7. Submit a real enterprise inquiry and inspect all 5 admin-list sections
  const entRes = await invokeApi({
    action: 'enterprise-inquiry',
    method: 'POST',
    body: {
      companyName: 'Oman Sovereign HoldCo',
      email: targetEmail,
      seats: 25,
      assetsCount: 250,
    },
  });
  assert.equal(entRes.statusCode, 200);

  for (const section of ['users', 'analyst', 'enterprise', 'orders', 'audit']) {
    const listRes = await invokeApi({
      action: 'admin-list',
      method: 'GET',
      headers: { 'x-admin-token': adminToken },
      query: { section },
    });
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.data.success, true);
    assert.ok(Array.isArray(listRes.data.items));
    assert.ok(listRes.data.items.length >= 1, `Expected real items in section=${section}`);
  }
});

test('Server enforces single active plan (Rule A block, Rule B switch & feature close, Rule C expired re-buy, Rule D independent credits, Rule E duplicate txn_id, and Credit 25 fallback)', async (t) => {
  const crypto = await import('node:crypto');
  const buyerEmail = `entitle_${Date.now()}@aqari.test`;
  const buyerCookie = await createTestSessionCookie(buyerEmail);
  const txnPro = `txn_rule_pro_${Date.now()}`;
  const txnDupPro = `txn_rule_pro_dup_${Date.now()}`;
  const txnCred = `txn_rule_cred_${Date.now()}`;
  const txnSov = `txn_rule_sov_${Date.now()}`;
  const txnStarter = `txn_rule_start_${Date.now()}`;

  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevApiKey = process.env.PADDLE_API_KEY;
  const prevClientTok = process.env.PADDLE_CLIENT_SIDE_TOKEN;
  const prevCredit25 = process.env.PADDLE_PRICE_ID_CREDIT_25;
  const prevCredit100 = process.env.PADDLE_PRICE_ID_CREDIT_100;
  const prevCredit500 = process.env.PADDLE_PRICE_ID_CREDIT_500;
  const prevViteC25 = process.env.VITE_PADDLE_CREDIT_25;
  const prevNextC25 = process.env.NEXT_PUBLIC_PADDLE_CREDIT_25_PRICE;
  const prevFetch = globalThis.fetch;
  const testSecret = 'pdl_ntfset_entitle_rules_test';
  process.env.PADDLE_WEBHOOK_SECRET = testSecret;
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_API_KEY = 'pdl_live_apikey_entitle_rules_key';
  process.env.PADDLE_CLIENT_SIDE_TOKEN = 'live_entitle_rules_tok';
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_backend_c25_19';
  process.env.PADDLE_PRICE_ID_CREDIT_100 = 'pri_backend_c100_59';
  process.env.PADDLE_PRICE_ID_CREDIT_500 = 'pri_backend_c500_249';

  let mockTxnCounter = 0;
  globalThis.fetch = (async (url: any, opts?: any) => {
    const s = String(url);
    if (s === 'https://api.paddle.com/transactions' && opts?.method === 'POST') {
      mockTxnCounter += 1;
      const txnId = `txn_rule_co_${mockTxnCounter}`;
      return new Response(
        JSON.stringify({
          data: {
            id: txnId,
            status: 'draft',
            checkout: { url: `https://buy.paddle.com/checkout?_ptxn=${txnId}` },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  t.after(async () => {
    globalThis.fetch = prevFetch;
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevEnv;
    if (prevApiKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = prevApiKey;
    if (prevClientTok === undefined) delete process.env.PADDLE_CLIENT_SIDE_TOKEN;
    else process.env.PADDLE_CLIENT_SIDE_TOKEN = prevClientTok;
    if (prevCredit25 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_25;
    else process.env.PADDLE_PRICE_ID_CREDIT_25 = prevCredit25;
    if (prevCredit100 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_100;
    else process.env.PADDLE_PRICE_ID_CREDIT_100 = prevCredit100;
    if (prevCredit500 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_500;
    else process.env.PADDLE_PRICE_ID_CREDIT_500 = prevCredit500;
    if (prevViteC25 === undefined) delete process.env.VITE_PADDLE_CREDIT_25;
    else process.env.VITE_PADDLE_CREDIT_25 = prevViteC25;
    if (prevNextC25 === undefined) delete process.env.NEXT_PUBLIC_PADDLE_CREDIT_25_PRICE;
    else process.env.NEXT_PUBLIC_PADDLE_CREDIT_25_PRICE = prevNextC25;
    await deleteTestUsers(buyerEmail);
  });

  const sign = (body: string) => {
    const ts = String(Math.floor(Date.now() / 1000));
    const h1 = crypto.createHmac('sha256', testSecret).update(`${ts}:${body}`).digest('hex');
    return `ts=${ts};h1=${h1}`;
  };

  // 1. Activate PRO ($199) via transaction.completed webhook
  const proBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnPro,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01m7tggqhjtgk9fxmmg6mbp5wy', name: 'AQARI PROFESSIONAL' }, quantity: 1 }],
      details: { totals: { total: '19900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'pro' },
    },
  });
  const proWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(proBody) },
    body: proBody,
  });
  assert.equal(proWh.statusCode, 200);
  assert.equal(proWh.data.plan, 'pro');
  const proExpiryIso = proWh.data.expiry_date;
  const proExpiryFormatted = proWh.data.expiryDateFormatted;
  assert.match(String(proExpiryFormatted), /^\d{2}\/\d{2}\/\d{4}$/);

  // Rule A: Re-buying PRO while PRO is active -> BLOCKED at createCheckout (400) AND webhook
  const blockCheckout = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: {
      plan: 'pro',
    },
  });
  assert.equal(blockCheckout.statusCode, 400);
  assert.equal(blockCheckout.data.code, 'SAME_PLAN_ACTIVE');
  assert.equal(
    blockCheckout.data.error,
    `You already own PRO until ${proExpiryFormatted}. You can buy a different plan to switch, or wait until expiry.`
  );

  const dupPlanWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnDupPro,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01m7tggqhjtgk9fxmmg6mbp5wy', name: 'AQARI PROFESSIONAL' }, quantity: 1 }],
      details: { totals: { total: '19900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'pro' },
    },
  });
  const blockedWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(dupPlanWhBody) },
    body: dupPlanWhBody,
  });
  assert.equal(blockedWh.statusCode, 200);
  assert.equal(blockedWh.data.blocked, true);
  assert.equal(blockedWh.data.ignored, true);

  // Rule D: Standalone Extra Pieces pack checkout succeeds on createCheckout (quantity=1, oneTimeOnly=true, zero expiry), and signed webhook credits work independently
  const credCheckout = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: {
      packId: 'pack_25',
    },
  });
  assert.equal(credCheckout.statusCode, 200);
  assert.equal(credCheckout.data.success, true);
  assert.equal(credCheckout.data.purchaseType, 'credit_pack');
  assert.equal(credCheckout.data.packId, 'pack_25');
  assert.equal(credCheckout.data.quantity, 1);
  assert.equal(credCheckout.data.oneTimeOnly, true);

  const credBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnCred,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_backend_c25_19', name: '+25 AI Credits' }, quantity: 1 }],
      details: { totals: { total: '1900' } },
      custom_data: { purchase_type: 'credit_pack', packId: 'pack_25', email: buyerEmail, login_email: buyerEmail },
    },
  });
  const credWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(credBody) },
    body: credBody,
  });
  assert.equal(credWh.statusCode, 200);
  assert.equal(credWh.data.creditsAdded, 25);
  assert.equal(credWh.data.credits_balance, 25);

  // Rule E: Duplicate credit transaction_id ignored completely (no double credits)
  const dupCredWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(credBody) },
    body: credBody,
  });
  assert.equal(dupCredWh.statusCode, 200);
  assert.equal(dupCredWh.data.duplicate, true);
  assert.equal(dupCredWh.data.ignored, true);
  assert.equal(dupCredWh.data.creditsAdded, 0);

  const meAfterCred = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: buyerCookie },
  });
  assert.equal(meAfterCred.data.planKey, 'pro');
  assert.equal(new Date(meAfterCred.data.expiry_date).toISOString(), proExpiryIso);
  assert.equal(meAfterCred.data.credits_balance, 25);

  // Rule B: Buy SOVEREIGN while PRO is active -> ALLOWED, replaces plan & expiry, closes PRO features, preserves 25 credits
  const switchCheckout = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: {
      plan: 'enterprise',
    },
  });
  assert.equal(switchCheckout.statusCode, 200);

  const sovBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnSov,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01m7tgj4pp767gacchp49k2qev', name: 'AQARI SOVEREIGN' }, quantity: 1 }],
      details: { totals: { total: '59900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'enterprise' },
    },
  });
  const sovWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(sovBody) },
    body: sovBody,
  });
  assert.equal(sovWh.statusCode, 200);
  assert.equal(sovWh.data.plan, 'enterprise');
  assert.equal(sovWh.data.switched, true);
  assert.equal(sovWh.data.message, 'Switched to SOVEREIGN. PRO features closed.');
  assert.equal(sovWh.data.credits_balance, 25);

  // Verify-payment after webhook preserves switch message & shows Sovereign 300 + 25 credits
  const verifySwitch = await invokeApi({
    action: 'verify-payment',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { transaction_id: txnSov },
  });
  assert.equal(verifySwitch.statusCode, 200);
  assert.equal(verifySwitch.data.switched, true);
  assert.equal(verifySwitch.data.message, 'Switched to SOVEREIGN. PRO features closed.');
  assert.equal(verifySwitch.data.planKey, 'enterprise');
  assert.equal(verifySwitch.data.analyses_left, 325);

  // Switch down to STARTER closes SOVEREIGN-only features immediately (global optimizer blocked)
  const starterBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: txnStarter,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01m7tgfvteegdih2mx4hgyz1c', name: 'AQARI STARTER' }, quantity: 1 }],
      details: { totals: { total: '7500' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'starter' },
    },
  });
  const starterWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(starterBody) },
    body: starterBody,
  });
  assert.equal(starterWh.statusCode, 200);
  assert.equal(starterWh.data.plan, 'starter');
  assert.equal(starterWh.data.message, 'Switched to STARTER. SOVEREIGN features closed.');

  const blockedOpt = await invokeApi({
    action: 'optimize-portfolio',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { portfolio: [] },
  });
  assert.equal(blockedOpt.statusCode, 403);

  // Rule C: Expired plan can re-buy SAME plan (STARTER)
  const { updateUserPartial } = await import('../lib/serverStore');
  await updateUserPartial(buyerEmail, { license_end: Date.now() - 60_000 }, { syncCredits: false });

  const expiredRebuyRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: {
      plan: 'starter',
    },
  });
  assert.equal(expiredRebuyRes.statusCode, 200);

  // /api/app?action=pricing exposes availability booleans only (never leaks pri_ Price IDs to client), with standalone Extra Pieces enabled
  const pricingRes = await invokeApi({ method: 'GET', action: 'pricing' });
  assert.equal(pricingRes.statusCode, 200);
  assert.equal(pricingRes.data.availableCreditPacks?.pack_25, true);
  assert.equal(pricingRes.data.availableCreditPacks?.pack_100, true);
  assert.equal(pricingRes.data.availableCreditPacks?.pack_500, true);
  assert.equal(pricingRes.data.plansMap?.starter?.activePrice, 79);
  assert.equal(JSON.stringify(pricingRes.data).includes('pri_'), false);

  const fs = await import('node:fs');
  const path = await import('node:path');
  const paddleClientSrc = fs.readFileSync(path.resolve('src/utils/paddleClient.ts'), 'utf8');
  assert.match(paddleClientSrc, /paddle\.Checkout\.open\(\{[\s\S]*transactionId:\s*session\.transactionId/);
  assert.equal(paddleClientSrc.includes('PADDLE_PRICE'), false);
});

test('Phase 4 Privacy & Data Isolation: unauthenticated customer data routes rejected even when email supplied, and spoofed email-only session fails with 401', async () => {
  const victimEmail = `victim_${Date.now()}@aqari.test`;
  await seedTestStoreUser(victimEmail, {
    email: victimEmail,
    name: 'Victim Account',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 95,
    analyses_used: 5,
    saved_analyses: [
      {
        id: 'vic_asset_1',
        property: 'Private Victim Asset',
        city: 'Muscat',
        price: 900_000,
        rent: 6_000,
        capRate: 8,
        cashOnCash: 9,
        irr: 14,
        dscr: '1.6',
        monthlyCashflow: 2200,
        riskScore: 'AA',
      },
    ],
    api_key: 'aqari_secret_tok_victim_123456',
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  // 1. Spoofing session with only { email } MUST be rejected with 401
  const spoofSess = await invokeApi({
    action: 'session',
    method: 'POST',
    body: { email: victimEmail, name: 'Spoofer' },
  });
  assert.equal(spoofSess.statusCode, 401);

  // 2. Customer data routes MUST reject unauthenticated requests with 401 even when ?email=victim or body.email=victim
  const unauthChecks: Array<{ action: string; method: string; query?: Record<string, string>; body?: any }> = [
    { action: 'me', method: 'GET', query: { email: victimEmail, login_email: victimEmail } },
    { action: 'portfolio', method: 'GET', query: { email: victimEmail } },
    { action: 'get-last-results', method: 'GET', query: { email: victimEmail, login_email: victimEmail } },
    { action: 'save', method: 'POST', body: { email: victimEmail, analysis: { id: 'x', property: 'P', city: 'Muscat', price: 100000, rent: 1000 } } },
    { action: 'export', method: 'POST', body: { email: victimEmail, propertyTitle: 'Vic', city: 'Muscat', priceUSD: 500000, rentUSD: 3000 } },
    { action: 'get-report-file', method: 'GET', query: { id: 'rpt_any', email: victimEmail } },
    { action: 'whiteglove-request', method: 'GET', query: { email: victimEmail } },
    { action: 'analyst-message', method: 'GET', query: { email: victimEmail } },
    { action: 'workspace', method: 'GET', query: { email: victimEmail } },
    { action: 'webhook-logs', method: 'GET' },
    { action: 'debug-plan', method: 'GET', query: { email: victimEmail } },
  ];

  for (const check of unauthChecks) {
    const res = await invokeApi(check);
    assert.equal(res.statusCode, 401, `${check.action} must reject unauthenticated caller with 401`);
  }

  // 3. /api/cron/check-expiry must reject unauthenticated callers with 401
  const prevCron = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron_secret_unit_test_123';
  try {
    const cronNoAuth = await invokeCronApi({ method: 'GET' });
    assert.equal(cronNoAuth.statusCode, 401);
    const cronWrongAuth = await invokeCronApi({ method: 'GET', headers: { authorization: 'Bearer wrong' } });
    assert.equal(cronWrongAuth.statusCode, 401);
  } finally {
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
  }
});

test('Phase 4 Cross-User IDOR & API Key Scrubbing: User B cannot read/delete User A reports, analyses, workspaces, or api_key', async () => {
  const userA = `idor_a_${Date.now()}@aqari.test`;
  const userB = `idor_b_${Date.now()}@aqari.test`;

  await seedTestStoreUser(userA, {
    email: userA,
    name: 'User A',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 299,
    analyses_used: 1,
    api_key: 'aqari_live_userA_full_secret_token_xyz9',
    saved_analyses: [
      {
        id: 'asset_owner_a_1',
        ownerId: 'usr_a',
        ownerEmail: userA,
        property: 'User A Tower',
        city: 'Muscat',
        price: 1_200_000,
        rent: 8_000,
        capRate: 8.0,
        cashOnCash: 9.2,
        irr: 14.5,
        dscr: '1.55',
        monthlyCashflow: 3100,
        riskScore: 'AAA',
      },
    ],
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  const cookieA = await createTestSessionCookie(userA, 'User A');
  const cookieB = await createTestSessionCookie(userB, 'User B');

  // 1. User A ?action=me returns userId and redacted/masked api_key_last4, NEVER full api_key_token
  const meA = await invokeApi({ method: 'GET', action: 'me', headers: { cookie: cookieA } });
  assert.equal(meA.statusCode, 200);
  assert.ok(String(meA.data.userId || '').startsWith('usr_'));
  assert.equal(meA.data.api_key_token, undefined);
  assert.equal(JSON.stringify(meA.data).includes('aqari_live_userA_full_secret_token_xyz9'), false);
  assert.match(String(meA.data.user?.api_key || ''), /^\*\*\*\*[a-f0-9]{4}$/i);

  // 2. User B tries ?action=me&email=userA -> receives ONLY User B profile, NEVER User A
  const meCross = await invokeApi({
    method: 'GET',
    action: 'me',
    headers: { cookie: cookieB },
    query: { email: userA, login_email: userA },
  });
  assert.equal(meCross.statusCode, 200);
  assert.equal(meCross.data.email, userB);

  // 3. User B tries to delete User A's saved analysis -> uniform 404 { error: 'not found' }
  const delCross = await invokeApi({
    method: 'POST',
    action: 'delete-saved',
    headers: { cookie: cookieB },
    body: { email: userA, id: 'asset_owner_a_1' },
  });
  assert.equal(delCross.statusCode, 404);
  assert.equal(delCross.data.error, 'not found');

  // 4. User A exports report, User B tries to fetch that report -> uniform 404 { error: 'not found' }, User A succeeds
  const exportRes = await invokeApi({
    method: 'POST',
    action: 'export',
    headers: { cookie: cookieA },
    body: {
      propertyTitle: 'User A Confidential Memo',
      city: 'Muscat',
      priceUSD: 1_200_000,
      rentUSD: 8_000,
      format: 'pdf',
    },
  });
  assert.equal(exportRes.statusCode, 200);
  const reportId = exportRes.data.reportId;
  assert.ok(reportId);

  const reportCross = await invokeApi({
    method: 'GET',
    action: 'get-report-file',
    headers: { cookie: cookieB },
    query: { id: reportId, email: userA },
  });
  assert.equal(reportCross.statusCode, 404);
  assert.equal(reportCross.data.error, 'not found');

  const reportOwner = await invokeApi({
    method: 'GET',
    action: 'get-report-file',
    headers: { cookie: cookieA },
    query: { id: reportId },
  });
  assert.equal(reportOwner.statusCode, 200);
  assert.equal(reportOwner.data.report.id, reportId);

  // 5. User A creates private workspace org, User B calls GET ?action=workspace&orgId=... -> uniform 404 { error: 'not found' }
  const wsA = await invokeApi({
    method: 'POST',
    action: 'workspace',
    headers: { cookie: cookieA },
    body: { subAction: 'create-org', name: 'Private A Org' },
  });
  assert.equal(wsA.statusCode, 200);
  const orgAId = wsA.data.activeOrg.id;

  const wsCross = await invokeApi({
    method: 'GET',
    action: 'workspace',
    headers: { cookie: cookieB },
    query: { orgId: orgAId },
  });
  assert.equal(wsCross.statusCode, 404);
  assert.equal(wsCross.data.error, 'not found');
});

test('Phase 4 Input Validation, Branding Logo Safety, Persistent Rate Limiting, and Production Error Sanitization', async () => {
  const userEmail = `val_sec_${Date.now()}@aqari.test`;
  await seedTestStoreUser(userEmail, {
    email: userEmail,
    name: 'Validation User',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    analyses_used: 0,
    white_label_enabled: true,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  const userCookie = await createTestSessionCookie(userEmail, 'Validation User');

  // 1. Script / XSS payloads rejected cleanly with 400
  const xssSave = await invokeApi({
    method: 'POST',
    action: 'save-to-portfolio',
    headers: { cookie: userCookie },
    body: {
      analysis: {
        id: 'bad_xss_1',
        property: '<script>alert(1)</script>',
        city: 'Muscat',
        price: 500_000,
        rent: 3_500,
      },
    },
  });
  assert.equal(xssSave.statusCode, 400);

  // 2. Path traversal / unsafe ID rejected with 400
  const badReportId = await invokeApi({
    method: 'GET',
    action: 'get-report-file',
    headers: { cookie: userCookie },
    query: { id: '../../etc/passwd' },
  });
  assert.equal(badReportId.statusCode, 400);

  // 3. Negative / absurd / NaN financial numbers rejected with 400
  const badNumbers = await invokeApi({
    method: 'POST',
    action: 'run-analysis',
    headers: { cookie: userCookie },
    body: {
      propertyTitle: 'Invalid Price Property',
      city: 'Muscat',
      priceUSD: -500,
      rentUSD: 4000,
    },
  });
  assert.equal(badNumbers.statusCode, 400);

  const hugeNumbers = await invokeApi({
    method: 'POST',
    action: 'run-analysis',
    headers: { cookie: userCookie },
    body: {
      propertyTitle: 'Overflow Property',
      city: 'Muscat',
      priceUSD: 1e15,
      rentUSD: 4000,
    },
  });
  assert.equal(hugeNumbers.statusCode, 400);

  // 4. Dangerous branding URLs (image/svg+xml and javascript:) rejected with 400
  for (const badLogo of ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zy8+']) {
    const brandBad = await invokeApi({
      method: 'POST',
      action: 'update-branding',
      headers: { cookie: userCookie },
      body: { firmName: 'Safe Firm', logoUrl: badLogo },
    });
    assert.equal(brandBad.statusCode, 400);
  }

  // 5. Persistent rateLimit stays enforced after reload / multiple invocations
  const { rateLimit } = await import('../lib/serverStore');
  const rlKey = `test_rl_${Date.now()}`;
  for (let i = 0; i < 10; i++) {
    const r = await rateLimit(rlKey, 10, 600_000);
    assert.equal(r.allowed, true);
  }
  const rlBlocked = await rateLimit(rlKey, 10, 600_000);
  assert.equal(rlBlocked.allowed, false);
  assert.ok(rlBlocked.retryAfterSec >= 1);

  // 6. Production sanitization: errors do not leak secret env names, /tmp paths, or stack traces
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevResend = process.env.RESEND_API_KEY;
  process.env.VERCEL_ENV = 'production';
  delete process.env.RESEND_API_KEY;
  try {
    const prevAdminToken = process.env.ADMIN_TOKEN;
    process.env.ADMIN_TOKEN = 'prod_san_admin_tok';
    try {
      const emailRes = await invokeAdminApi({
        action: 'email',
        method: 'POST',
        headers: { 'x-admin-token': 'prod_san_admin_tok' },
        body: { email: userEmail, subject: 'Test', body: 'Hello' },
      });
      assert.equal(emailRes.data.key_prefix, undefined);
      assert.equal(String(emailRes.data.error || '').includes('RESEND_API_KEY'), false);
    } finally {
      if (prevAdminToken === undefined) delete process.env.ADMIN_TOKEN;
      else process.env.ADMIN_TOKEN = prevAdminToken;
    }

    await deleteTestUsers(userEmail);
  } finally {
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
  }
});

test('Admin & App CORS + Cross-Domain Session: allowlisted origins echo Origin, OPTIONS 200 w/ x-admin-token, SameSite=None only for admin origins', async (t) => {
  const {
    ADMIN_ALLOWED_ORIGIN,
    ADMIN_ALLOWED_ORIGINS,
    ALLOWED_CORS_ORIGINS,
    createSession,
    destroySession,
    isAdminRequestOrigin,
  } = await import('../lib/auth');

  assert.equal(ADMIN_ALLOWED_ORIGIN, 'https://admin-aqari2.vercel.app');
  assert.ok(ADMIN_ALLOWED_ORIGINS.includes('https://admin-jomg638m3-aqari2.vercel.app'));
  assert.ok(ADMIN_ALLOWED_ORIGINS.includes('https://admin-eight-beige-99.vercel.app'));
  assert.ok(ALLOWED_CORS_ORIGINS.includes('https://aqari-ai-rho.vercel.app'));

  // 1. OPTIONS preflight returns 200 with exact echoed origin + CORS headers and NO auth check on both /api/app and /api/admin
  for (const fn of [invokeApi, invokeAdminApi]) {
    for (const goodOrigin of ALLOWED_CORS_ORIGINS) {
      const optAllowed = await fn({
        action: 'users',
        method: 'OPTIONS',
        headers: { origin: goodOrigin },
      });
      assert.equal(optAllowed.statusCode, 200);
      assert.equal(optAllowed.headers['Access-Control-Allow-Origin'], goodOrigin);
      assert.equal(optAllowed.headers['Access-Control-Allow-Credentials'], 'true');
      assert.equal(optAllowed.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
      assert.equal(
        optAllowed.headers['Access-Control-Allow-Headers'],
        'Content-Type, Authorization, x-admin-token'
      );
    }

    // Localhost and Admin Vercel preview domains must be allowed with exact echoed Origin
    for (const dynamicGoodOrigin of [
      'http://localhost:5173',
      'http://localhost:3000',
      'https://admin-preview99.vercel.app',
    ]) {
      const optDynamicAllowed = await fn({
        action: 'users',
        method: 'OPTIONS',
        headers: { origin: dynamicGoodOrigin },
      });
      assert.equal(optDynamicAllowed.statusCode, 200);
      assert.equal(optDynamicAllowed.headers['Access-Control-Allow-Origin'], dynamicGoodOrigin);
      assert.equal(optDynamicAllowed.headers['Access-Control-Allow-Credentials'], 'true');
      assert.equal(optDynamicAllowed.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
      assert.equal(
        optDynamicAllowed.headers['Access-Control-Allow-Headers'],
        'Content-Type, Authorization, x-admin-token'
      );
    }

    // Disallowed / arbitrary origins: /api/admin never returns * or reflected origin;
    // /api/app returns * (WITHOUT Access-Control-Allow-Credentials) per Admin Link universal CORS fix
    for (const badOrigin of [
      'https://evil.com',
      'https://other-admin.vercel.app',
      'https://attacker.vercel.app',
    ]) {
      const optBlocked = await fn({
        action: 'users',
        method: 'OPTIONS',
        headers: { origin: badOrigin },
      });
      assert.equal(optBlocked.statusCode, 200);
      if (fn === invokeAdminApi) {
        assert.equal(optBlocked.headers['Access-Control-Allow-Origin'], undefined);
        assert.equal(optBlocked.headers['Access-Control-Allow-Credentials'], undefined);
        assert.notEqual(optBlocked.headers['Access-Control-Allow-Origin'], '*');
      } else {
        assert.equal(optBlocked.headers['Access-Control-Allow-Origin'], '*');
        assert.equal(optBlocked.headers['Access-Control-Allow-Credentials'], undefined);
        assert.equal(optBlocked.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
        assert.equal(
          optBlocked.headers['Access-Control-Allow-Headers'],
          'Content-Type, Authorization, x-admin-token'
        );
      }
    }
  }

  // 2. Session cookie uses HttpOnly; Secure; SameSite=None; Path=/; Max-Age=604800 ONLY when Origin is admin origin
  const makeMockRes = () => {
    const headers: Record<string, any> = {};
    return {
      headers,
      setHeader(k: string, v: any) {
        headers[k] = v;
        return this;
      },
      getHeader(k: string) {
        return headers[k];
      },
    };
  };

  const adminReq = { headers: { origin: 'https://admin-aqari2.vercel.app' } };
  const mainAppReq = { headers: { origin: 'https://aqari-ai-rho.vercel.app' } };
  const evilReq = { headers: { origin: 'https://evil.com' } };
  const noOriginReq = { headers: {} };

  assert.equal(isAdminRequestOrigin(adminReq), true);
  assert.equal(isAdminRequestOrigin(mainAppReq), false);
  assert.equal(isAdminRequestOrigin(evilReq), false);
  assert.equal(isAdminRequestOrigin(noOriginReq), false);

  const adminRes = makeMockRes();
  const { cookieToken: adminCookieTok } = await createSession(
    adminRes,
    {
      email: 'cors_admin@aqari.test',
      name: 'Admin User',
      verifiedViaGoogle: true,
    },
    { req: adminReq }
  );
  const adminSetCookie = String(adminRes.headers['Set-Cookie'] || '');
  assert.ok(adminSetCookie.includes('HttpOnly'));
  assert.ok(adminSetCookie.includes('Secure'));
  assert.ok(adminSetCookie.includes('SameSite=None'));
  assert.ok(adminSetCookie.includes('Path=/'));
  assert.ok(adminSetCookie.includes('Max-Age=604800'));

  // Main app request keeps SameSite=Lax (no SameSite=None)
  const mainRes = makeMockRes();
  await createSession(
    mainRes,
    {
      email: 'cors_main@aqari.test',
      name: 'Main User',
      verifiedViaGoogle: true,
    },
    { req: mainAppReq }
  );
  const mainSetCookie = String(mainRes.headers['Set-Cookie'] || '');
  assert.ok(mainSetCookie.includes('HttpOnly'));
  assert.ok(mainSetCookie.includes('SameSite=Lax'));
  assert.equal(mainSetCookie.includes('SameSite=None'), false);
  assert.ok(mainSetCookie.includes('Path=/'));
  assert.ok(mainSetCookie.includes('Max-Age=604800'));

  // No-origin request also keeps SameSite=Lax
  const noOriginRes = makeMockRes();
  await createSession(
    noOriginRes,
    {
      email: 'cors_noorigin@aqari.test',
      verifiedViaGoogle: true,
    },
    { req: noOriginReq }
  );
  assert.ok(String(noOriginRes.headers['Set-Cookie'] || '').includes('SameSite=Lax'));
  assert.equal(String(noOriginRes.headers['Set-Cookie'] || '').includes('SameSite=None'), false);

  // destroySession mirrors SameSite=None; Secure for admin origin
  const destroyAdminRes = makeMockRes();
  await destroySession(
    { headers: { origin: 'https://admin-aqari2.vercel.app', cookie: `aqari_session=${adminCookieTok}` } },
    destroyAdminRes
  );
  const destroyCookieStr = String(destroyAdminRes.headers['Set-Cookie'] || '');
  assert.ok(destroyCookieStr.includes('SameSite=None'));
  assert.ok(destroyCookieStr.includes('Secure'));
  assert.ok(destroyCookieStr.includes('Max-Age=0'));

  // 3. Cross-domain authenticated GET /api/admin?action=users works for configured admin with admin Origin
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'cors_admin@aqari.test';
  t.after(() => {
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
  });

  const adminSessionRes = makeMockRes();
  const { cookieToken: liveAdminTok } = await createSession(
    adminSessionRes,
    {
      email: 'cors_admin@aqari.test',
      name: 'Owner Admin',
      verifiedViaGoogle: true,
    },
    { req: adminReq }
  );
  const usersRes = await invokeAdminApi({
    action: 'users',
    method: 'GET',
    headers: {
      origin: 'https://admin-aqari2.vercel.app',
      cookie: `aqari_session=${encodeURIComponent(liveAdminTok)}`,
    },
  });
  assert.equal(usersRes.statusCode, 200);
  assert.equal(usersRes.headers['Access-Control-Allow-Origin'], 'https://admin-aqari2.vercel.app');
  assert.equal(usersRes.headers['Access-Control-Allow-Credentials'], 'true');
  assert.ok(Array.isArray(usersRes.data?.users));

  // Evil origin calling GET /api/admin gets 401/403 and NO Access-Control-Allow-Origin
  const evilUsersRes = await invokeAdminApi({
    action: 'users',
    method: 'GET',
    headers: {
      origin: 'https://evil.com',
    },
  });
  assert.equal(evilUsersRes.statusCode, 401);
  assert.equal(evilUsersRes.headers['Access-Control-Allow-Origin'], undefined);
});

test('Phase 4 Account Deletion & Endpoint Rate Limits: deleteMyAccount purges data/sessions -> 401 on me; 11th google-login -> 429', async () => {
  // 1. Unauthenticated deleteMyAccount returns 401
  const unauthDel = await invokeApi({
    action: 'deleteMyAccount',
    method: 'POST',
  });
  assert.equal(unauthDel.statusCode, 401);

  // 2. Authenticated deleteMyAccount purges user data, invalidates session, logs audit, subsequent me -> 401
  const delEmail = `del_user_${Date.now()}@aqari.test`;
  const delCookie = await createTestSessionCookie(delEmail);

  const meBefore = await invokeApi({
    action: 'me',
    method: 'GET',
    headers: { cookie: delCookie },
  });
  assert.equal(meBefore.statusCode, 200);
  assert.equal(meBefore.data.email, delEmail);

  const saveRes = await invokeApi({
    action: 'save-to-portfolio',
    method: 'POST',
    headers: { cookie: delCookie },
    body: {
      analysis: {
        id: `del_item_${Date.now()}`,
        property: 'Private Deleted Asset',
        city: 'Muscat',
        priceUSD: 400_000,
      },
    },
  });
  assert.equal(saveRes.statusCode, 200);

  const delRes = await invokeApi({
    action: 'deleteMyAccount',
    method: 'POST',
    headers: { cookie: delCookie },
  });
  assert.equal(delRes.statusCode, 200);
  assert.equal(delRes.data.ok, true);

  // Subsequent /api/app?action=me with the deleted session cookie MUST return 401
  const meAfter = await invokeApi({
    action: 'me',
    method: 'GET',
    headers: { cookie: delCookie },
  });
  assert.equal(meAfter.statusCode, 401);

  // Verify audit log recorded DELETE_MY_ACCOUNT without keeping the plaintext deleted email
  const { getAuditLogsFromDb } = await import('../lib/serverStore');
  const auditRes = await getAuditLogsFromDb({ page: 1, limit: 20 });
  const delAudit = auditRes.logs.find((l) => l.action === 'DELETE_MY_ACCOUNT');
  assert.ok(delAudit);
  assert.ok(delAudit.targetEmail.startsWith('deleted_') && delAudit.targetEmail.endsWith('@deleted.local'));

  // 3. Rate limit: 11th google-login attempt from same IP within 10 min returns 429
  const testIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
  for (let i = 0; i < 10; i++) {
    const attempt = await invokeApi({
      action: 'session',
      method: 'POST',
      headers: { 'x-forwarded-for': testIp },
      body: {},
    });
    assert.equal(attempt.statusCode, 401);
  }
  const eleventhLogin = await invokeApi({
    action: 'session',
    method: 'POST',
    headers: { 'x-forwarded-for': testIp },
    body: {},
  });
  assert.equal(eleventhLogin.statusCode, 429);
  assert.equal(eleventhLogin.data.error, 'too many requests');

  // 4. Rate limit on read (60/min), createAnalysis (20/min), and upload (10/min)
  const rlEmail = `rl_phase4_${Date.now()}@aqari.test`;
  const rlCookie = await createTestSessionCookie(rlEmail);

  for (let i = 0; i < 10; i++) {
    const up = await invokeApi({
      action: 'extract-from-file',
      method: 'POST',
      headers: { cookie: rlCookie },
      body: {},
    });
    assert.notEqual(up.statusCode, 429);
  }
  const eleventhUpload = await invokeApi({
    action: 'extract-from-file',
    method: 'POST',
    headers: { cookie: rlCookie },
    body: {},
  });
  assert.equal(eleventhUpload.statusCode, 429);
});

test('Phase 5 Persistent Storage: atomic decrementCredits prevents negative balance under concurrency (1 credit left -> 200 vs 402)', async (t) => {
  const {
    decrementCredits,
    getCredits,
    getUserIdForEmail,
  } = await import('../lib/serverStore');

  const unitEmail = `race_unit_${Date.now()}@aqari.test`;
  const unitUserId = getUserIdForEmail(unitEmail);
  await seedTestStoreUser(unitEmail, {
    email: unitEmail,
    userId: unitUserId,
    name: 'Race Unit User',
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 1,
    analyses_used: 29,
    extra_credits: 0,
    license_start: Date.now() - 86_400_000,
    license_end: Date.now() + 29 * 86_400_000,
    status: 'active',
  });

  const apiEmail = `race_api_${Date.now()}@aqari.test`;
  await seedTestStoreUser(apiEmail, {
    email: apiEmail,
    name: 'Race API User',
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 1,
    analyses_used: 29,
    extra_credits: 0,
    license_start: Date.now() - 86_400_000,
    license_end: Date.now() + 29 * 86_400_000,
    status: 'active',
  });
  const apiCookie = await createTestSessionCookie(apiEmail, 'Race API User');

  t.after(async () => {
    await deleteTestUsers(unitEmail, apiEmail);
  });

  // 1. Direct Lua decrementCredits concurrency with 1 credit left -> exactly 1 succeeds, 2 get insufficient, balance === 0
  const unitResults = await Promise.all([
    decrementCredits(unitUserId, 1),
    decrementCredits(unitUserId, 1),
    decrementCredits(unitUserId, 1),
  ]);
  const unitOkCount = unitResults.filter((r) => r.ok).length;
  const unitFailCount = unitResults.filter((r) => !r.ok && r.error === 'insufficient').length;
  assert.equal(unitOkCount, 1);
  assert.equal(unitFailCount, 2);
  assert.equal(await getCredits(unitUserId), 0);

  // Also check Redis key schema directly: credits:{userId} exists in mock Redis
  assert.equal(mockRedisState.kv.get(`credits:${unitUserId}`), '0');

  // 2. Concurrent POST /api/app?action=run-analysis with 1 credit left -> one 200, one 402 { error: 'insufficient credits' }
  const apiResults = await Promise.all([
    invokeApi({
      action: 'run-analysis',
      method: 'POST',
      headers: { cookie: apiCookie },
      body: { propertyTitle: 'Concurrent Deal A', city: 'Muscat', priceUSD: 500_000, rentUSD: 3_500 },
    }),
    invokeApi({
      action: 'run-analysis',
      method: 'POST',
      headers: { cookie: apiCookie },
      body: { propertyTitle: 'Concurrent Deal B', city: 'Muscat', priceUSD: 500_000, rentUSD: 3_500 },
    }),
  ]);
  const statuses = apiResults.map((r) => r.statusCode).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 402]);
  const failedResp = apiResults.find((r) => r.statusCode === 402)!;
  assert.equal(failedResp.data.error, 'insufficient credits');
  assert.equal(await getCredits(getUserIdForEmail(apiEmail)), 0);
});

test('Phase 5 Persistent Storage: atomic savePayment NX + concurrent paddle-webhook apply payment once only', async (t) => {
  const crypto = await import('node:crypto');
  const { savePayment, getPayment, getUser } = await import('../lib/serverStore');

  const nxOrderId = `txn_nx_unit_${Date.now()}`;
  const [p1, p2, p3] = await Promise.all([
    savePayment(nxOrderId, {
      login_email: 'nx_user@aqari.test',
      payment_email: 'nx_user@aqari.test',
      plan: 'free',
      plan_display: '+25 AI Credits',
      purchase_type: 'credit_pack',
      pack_id: 'pack_25',
      analyses: 25,
      amount: 19,
      test_mode: true,
      used_at: Date.now(),
    }),
    savePayment(nxOrderId, {
      login_email: 'nx_user@aqari.test',
      payment_email: 'nx_user@aqari.test',
      plan: 'free',
      plan_display: '+25 AI Credits',
      purchase_type: 'credit_pack',
      pack_id: 'pack_25',
      analyses: 25,
      amount: 19,
      test_mode: true,
      used_at: Date.now(),
    }),
    savePayment(nxOrderId, {
      login_email: 'nx_user@aqari.test',
      payment_email: 'nx_user@aqari.test',
      plan: 'free',
      plan_display: '+25 AI Credits',
      purchase_type: 'credit_pack',
      pack_id: 'pack_25',
      analyses: 25,
      amount: 19,
      test_mode: true,
      used_at: Date.now(),
    }),
  ]);
  assert.equal([p1.ok, p2.ok, p3.ok].filter(Boolean).length, 1);
  assert.ok(await getPayment(nxOrderId));
  assert.ok(mockRedisState.kv.has(`payment:${nxOrderId.toUpperCase()}`) || mockRedisState.kv.has(`payment:${nxOrderId}`));

  // Concurrent Paddle webhook calls for same transaction_id must credit ONCE only
  const whEmail = `wh_conc_${Date.now()}@aqari.test`;
  const whTxn = `txn_wh_conc_${Date.now()}`;
  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const testSecret = 'pdl_ntfset_phase5_conc';
  process.env.PADDLE_WEBHOOK_SECRET = testSecret;

  t.after(async () => {
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    await deleteTestUsers(whEmail);
  });

  const whPayload = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: whTxn,
      currency_code: 'USD',
      customer: { email: whEmail },
      details: { totals: { total: '1900' } },
      custom_data: {
        email: whEmail,
        login_email: whEmail,
        purchase_type: 'credit_pack',
        packId: 'pack_25',
      },
    },
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const h1 = crypto.createHmac('sha256', testSecret).update(`${ts}:${whPayload}`).digest('hex');
  const sig = `ts=${ts};h1=${h1}`;

  const [w1, w2] = await Promise.all([
    invokeApi({ action: 'paddle-webhook', method: 'POST', headers: { 'paddle-signature': sig }, body: whPayload }),
    invokeApi({ action: 'paddle-webhook', method: 'POST', headers: { 'paddle-signature': sig }, body: whPayload }),
  ]);
  assert.equal(w1.statusCode, 200);
  assert.equal(w2.statusCode, 200);
  const creditsAddedTotal = Number(w1.data.creditsAdded || 0) + Number(w2.data.creditsAdded || 0);
  assert.equal(creditsAddedTotal, 25);

  const savedUser = await getUser(whEmail);
  assert.equal(savedUser?.extra_credits, 25);
});

test('Phase 5 Persistent Storage: transactional updatePlan, schema keys (user/credits/session/analysis/payment/audit), and cross-read persistence', async (t) => {
  const {
    saveUser,
    getUser,
    updatePlan,
    saveAnalysis,
    getAnalyses,
    createSessionRecord,
    getSessionRecord,
    getAuditLogsFromDb,
    getUserIdForEmail,
  } = await import('../lib/serverStore');

  const email = `persist_schema_${Date.now()}@aqari.test`;
  const userId = getUserIdForEmail(email);

  t.after(async () => {
    await deleteTestUsers(email);
  });

  await seedTestStoreUser(email, {
    email,
    userId,
    name: 'Schema Test User',
    plan: 'free',
    analyses_total: 3,
    analyses_left: 3,
    extra_credits: 10,
  });

  // Transactional updatePlan via Redis MULTI/EXEC
  const { user: upgraded } = await updatePlan({
    emailOrUserId: email,
    newPlan: 'pro',
    adminEmail: 'admin_test@aqari.test',
    reason: 'Phase 5 multi-key transaction test',
    actionName: 'plan_update',
  });
  assert.equal(upgraded.plan, 'pro');
  assert.equal(upgraded.analyses_left, 110); // 100 plan + 10 extra credits

  // Save analysis & session
  const anaRec = await saveAnalysis(userId, {
    id: `ana_p5_${Date.now()}`,
    property: 'Corniche Office Tower',
    city: 'Muscat',
    priceUSD: 1_500_000,
    capRate: 8.1,
  });
  const sessId = `sess_p5_${Date.now()}`;
  await createSessionRecord({
    sessionId: sessId,
    userId,
    email,
    name: 'Schema Test User',
    verifiedViaGoogle: true,
    createdAt: Date.now(),
    expiresAt: Date.now() + 3600_000,
  });

  // Verify exact key schema in Redis
  assert.ok(mockRedisState.kv.has(`user:${email}`), 'user:{email} key must exist');
  assert.equal(mockRedisState.kv.get(`credits:${userId}`), '110', 'credits:{userId} key must match');
  assert.ok(mockRedisState.kv.has(`session:${sessId}`), 'session:{sessionId} key must exist');
  assert.ok(mockRedisState.kv.has(`analysis:${userId}:${anaRec.id}`), 'analysis:{userId}:{analysisId} key must exist');

  // Read back cleanly
  const fetchedUser = await getUser(email);
  assert.equal(fetchedUser?.plan, 'pro');
  const fetchedAnalyses = await getAnalyses(userId);
  assert.ok(fetchedAnalyses.some((a) => a.id === anaRec.id && a.payload.property === 'Corniche Office Tower'));
  const fetchedSession = await getSessionRecord(sessId);
  assert.equal(fetchedSession?.email, email);
  const audits = await getAuditLogsFromDb({ page: 1, limit: 20 });
  assert.ok(audits.logs.some((l) => l.targetEmail === email && l.action === 'plan_update'));
});

test('Phase 5 Persistent Storage: fails loud with HTTP 500 storage unavailable when Redis is unconfigured/down', async () => {
  const { healthCheckStorage } = await import('../lib/serverStore');

  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN;
  const prevKvUrl = process.env.KV_REST_API_URL;
  const prevKvTok = process.env.KV_REST_API_TOKEN;
  const cookie = await createTestSessionCookie(`outage_${Date.now()}@aqari.test`);

  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;

  try {
    const health = await healthCheckStorage();
    assert.deepEqual(health, { ok: false, error: 'storage unavailable' });

    const healthApi = await invokeApi({ method: 'GET', action: 'health' });
    assert.equal(healthApi.statusCode, 500);
    assert.equal(healthApi.data.ok, false);
    assert.equal(healthApi.data.error, 'storage unavailable');

    const meOutage = await invokeApi({
      method: 'GET',
      action: 'me',
      headers: { cookie },
    });
    assert.equal(meOutage.statusCode, 500);
    assert.equal(meOutage.data.error, 'storage unavailable');

    const adminOutage = await invokeAdminApi({
      method: 'GET',
      action: 'users',
      headers: { cookie },
    });
    assert.equal(adminOutage.statusCode, 500);
    assert.equal(adminOutage.data.error, 'storage unavailable');
  } finally {
    if (prevUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevTok !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevTok;
    if (prevKvUrl !== undefined) process.env.KV_REST_API_URL = prevKvUrl;
    if (prevKvTok !== undefined) process.env.KV_REST_API_TOKEN = prevKvTok;
  }

  // After restore, ?action=health returns 200 { ok: true }
  const recovered = await invokeApi({ method: 'GET', action: 'health' });
  assert.equal(recovered.statusCode, 200);
  assert.equal(recovered.data.ok, true);
});

test('Phase 5 Backup Utility: exportAllData & /api/admin?action=backup allow Admin only and scrub secret tokens', async (t) => {
  const { exportAllData } = await import('../lib/backup');
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  const adminEmail = 'backup_admin@aqari.test';
  const normalEmail = `backup_normal_${Date.now()}@aqari.test`;
  process.env.ADMIN_EMAIL = adminEmail;

  await seedTestStoreUser(normalEmail, {
    email: normalEmail,
    name: 'Normal Backup Subject',
    plan: 'pro',
    api_key_token: 'secret_live_api_key_should_not_leak',
  });

  t.after(async () => {
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    await deleteTestUsers(normalEmail);
  });

  // 1. Direct exportAllData rejects non-admin caller
  await assert.rejects(
    () => exportAllData({ email: normalEmail, name: 'Normal User' }),
    /Admin authentication required/i
  );

  // 2. Non-admin HTTP call to /api/admin?action=backup gets 403
  const normalCookie = await createTestSessionCookie(normalEmail);
  const forbiddenBackup = await invokeAdminApi({
    action: 'backup',
    method: 'GET',
    headers: { cookie: normalCookie },
  });
  assert.equal(forbiddenBackup.statusCode, 403);

  // 3. Admin HTTP call to /api/admin?action=backup returns 200 scrubbed snapshot
  const adminCookie = await createTestSessionCookie(adminEmail);
  const adminBackupRes = await invokeAdminApi({
    action: 'backup',
    method: 'GET',
    headers: { cookie: adminCookie },
  });
  assert.equal(adminBackupRes.statusCode, 200);
  assert.equal(adminBackupRes.data.exportedBy, adminEmail);
  assert.equal(adminBackupRes.data.storageProvider, 'upstash-redis');
  const backedUser = adminBackupRes.data.users.find((u: any) => u.email === normalEmail);
  assert.ok(backedUser);
  assert.equal(backedUser.api_key_token, undefined);
});

test('Phase 6 Paddle Security: rejects fake/expired webhook signatures (401), rejects unpaid plan spoofing, locks prices/quantity=1, prevents duplicates, handles refund/chargeback/cancel/expiry, and gates admin getPayments', async (t) => {
  const crypto = await import('node:crypto');
  const buyerEmail = `p6_buyer_${Date.now()}@aqari.test`;
  const otherEmail = `p6_other_${Date.now()}@aqari.test`;
  const adminEmail = 'p6_admin@aqari.test';

  const buyerCookie = await createTestSessionCookie(buyerEmail, 'Phase6 Buyer');
  const otherCookie = await createTestSessionCookie(otherEmail, 'Phase6 Other');
  const adminCookie = await createTestSessionCookie(adminEmail, 'Phase6 Admin');

  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevApiKey = process.env.PADDLE_API_KEY;
  const prevClientTok = process.env.PADDLE_CLIENT_SIDE_TOKEN;
  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const prevProPrice = process.env.PADDLE_PRICE_ID_PRO;
  const prevStarterPrice = process.env.PADDLE_PRICE_ID_STARTER;
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  const prevFetch = globalThis.fetch;

  const webhookSecret = 'pdl_ntfset_phase6_security_secret';
  process.env.PADDLE_ENVIRONMENT = 'sandbox';
  process.env.PADDLE_API_KEY = 'pdl_sdbx_apikey_phase6';
  process.env.PADDLE_CLIENT_SIDE_TOKEN = 'test_phase6_client_token';
  process.env.PADDLE_WEBHOOK_SECRET = webhookSecret;
  process.env.PADDLE_PRICE_ID_STARTER = 'pri_p6_starter_75';
  process.env.PADDLE_PRICE_ID_PRO = 'pri_p6_pro_199';
  process.env.ADMIN_EMAIL = adminEmail;

  const signAt = (body: string, tsSec: number) => {
    const h1 = crypto.createHmac('sha256', webhookSecret).update(`${tsSec}:${body}`).digest('hex');
    return `ts=${tsSec};h1=${h1}`;
  };

  let createdPayloads: any[] = [];
  globalThis.fetch = (async (url: any, opts?: any) => {
    const s = String(url);
    if (s === 'https://sandbox-api.paddle.com/transactions' && opts?.method === 'POST') {
      const payload = JSON.parse(String(opts.body || '{}'));
      createdPayloads.push(payload);
      return new Response(
        JSON.stringify({
          data: {
            id: `txn_p6_srv_${createdPayloads.length}`,
            status: 'draft',
            checkout: { url: `https://sandbox-buy.paddle.com/checkout?_ptxn=txn_p6_srv_${createdPayloads.length}` },
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  t.after(async () => {
    globalThis.fetch = prevFetch;
    if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevEnv;
    if (prevApiKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = prevApiKey;
    if (prevClientTok === undefined) delete process.env.PADDLE_CLIENT_SIDE_TOKEN;
    else process.env.PADDLE_CLIENT_SIDE_TOKEN = prevClientTok;
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    if (prevProPrice === undefined) delete process.env.PADDLE_PRICE_ID_PRO;
    else process.env.PADDLE_PRICE_ID_PRO = prevProPrice;
    if (prevStarterPrice === undefined) delete process.env.PADDLE_PRICE_ID_STARTER;
    else process.env.PADDLE_PRICE_ID_STARTER = prevStarterPrice;
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    await deleteTestUsers(buyerEmail, otherEmail);
  });

  // 1. Fake or expired webhook signature -> 401, no plan/credits granted, audit log recorded
  const spoofWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: `txn_p6_fake_${Date.now()}`,
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_p6_pro_199', name: 'AQARI PRO' }, quantity: 1 }],
      custom_data: { login_email: buyerEmail, plan: 'pro' },
    },
  });
  const fakeSigRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': 'ts=1700000000;h1=0000deadbeef' },
    body: spoofWhBody,
  });
  assert.equal(fakeSigRes.statusCode, 401);
  assert.equal(fakeSigRes.data.verified, false);

  const expiredSigRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(spoofWhBody, Math.floor(Date.now() / 1000) - 900) },
    body: spoofWhBody,
  });
  assert.equal(expiredSigRes.statusCode, 401);

  const meBefore = await invokeApi({ action: 'me', method: 'GET', headers: { cookie: buyerCookie } });
  assert.equal(meBefore.data.planKey, 'free');

  // 2. Direct POST { plan: 'PRO' } without payment to app / verify-payment -> rejected (400/401), plan remains FREE
  const postRootNoAction = await invokeApi({
    action: '',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'PRO' },
  });
  assert.equal(postRootNoAction.statusCode, 400);

  const spoofVerify = await invokeApi({
    action: 'verify-payment',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'PRO' },
  });
  assert.equal(spoofVerify.statusCode, 400);

  const unauthCheckout = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    body: { plan: 'PRO' },
  });
  assert.equal(unauthCheckout.statusCode, 401);

  // Invalid/free plan checkout rejected with 400
  const invalidPlanRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'free' },
  });
  assert.equal(invalidPlanRes.statusCode, 400);

  const unknownPlanRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'gold' },
  });
  assert.equal(unknownPlanRes.statusCode, 400);

  // 3. Spoofed price/amount/quantity in createCheckout has zero effect; server uses server price_id + quantity=1
  const coRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'pro', price: 1, amount: 0.01, quantity: 99 },
  });
  assert.equal(coRes.statusCode, 200);
  assert.equal(coRes.data.activePriceUSD, 199);
  assert.equal(coRes.data.environment, 'sandbox');
  assert.equal(createdPayloads[0].items[0].price_id, 'pri_p6_pro_199');
  assert.equal(createdPayloads[0].items[0].quantity, 1);

  // 4. Signed webhook transaction.completed activates PRO once; duplicate txn returns duplicate: true with zero extra credits
  const proTxnId = `txn_p6_pro_${Date.now()}`;
  const validWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: proTxnId,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_p6_pro_199', name: 'AQARI PRO' }, quantity: 1 }],
      details: { totals: { total: '19900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'pro' },
    },
  });
  const firstWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(validWhBody, Math.floor(Date.now() / 1000)) },
    body: validWhBody,
  });
  assert.equal(firstWh.statusCode, 200);
  assert.equal(firstWh.data.duplicate, false);
  assert.equal(firstWh.data.plan, 'pro');

  const dupWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(validWhBody, Math.floor(Date.now() / 1000)) },
    body: validWhBody,
  });
  assert.equal(dupWh.statusCode, 200);
  assert.equal(dupWh.data.ok, true);
  assert.equal(dupWh.data.duplicate, true);

  // 8. checkPaymentStatus requires auth, checks ownership (403 for other user), reads strictly from DB
  const unauthStatus = await invokeApi({ action: 'checkPaymentStatus', method: 'GET' });
  assert.equal(unauthStatus.statusCode, 401);

  const otherOwnership = await invokeApi({
    action: 'checkPaymentStatus',
    method: 'GET',
    headers: { cookie: otherCookie },
    query: { transactionId: proTxnId },
  });
  assert.equal(otherOwnership.statusCode, 403);

  const buyerStatus = await invokeApi({
    action: 'checkPaymentStatus',
    method: 'GET',
    headers: { cookie: buyerCookie },
    query: { transactionId: proTxnId },
  });
  assert.equal(buyerStatus.statusCode, 200);
  assert.equal(buyerStatus.data.verified, true);
  assert.equal(buyerStatus.data.status, 'completed');
  assert.equal(buyerStatus.data.planKey, 'pro');

  // 5. Refund webhook revokes PRO immediately, marks payment status='refunded' (preserves record)
  const refundWhBody = JSON.stringify({
    event_type: 'transaction.refunded',
    data: {
      id: proTxnId,
      customer: { email: buyerEmail },
      custom_data: { login_email: buyerEmail, plan: 'pro' },
    },
  });
  const refWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(refundWhBody, Math.floor(Date.now() / 1000)) },
    body: refundWhBody,
  });
  assert.equal(refWh.statusCode, 200);
  assert.equal(refWh.data.status, 'refunded');
  assert.equal(refWh.data.plan, 'free');

  const meAfterRefund = await invokeApi({ action: 'me', method: 'GET', headers: { cookie: buyerCookie } });
  assert.equal(meAfterRefund.data.planKey, 'free');
  assert.equal(meAfterRefund.data.plan, 'FREE');

  // 6. Subscription activation -> cancelled / expired -> reverts to FREE cleanly
  const starterTxnId = `txn_p6_start_${Date.now()}`;
  const starterWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: starterTxnId,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_p6_starter_75', name: 'AQARI STARTER' }, quantity: 1 }],
      details: { totals: { total: '7500' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'starter' },
    },
  });
  await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(starterWhBody, Math.floor(Date.now() / 1000)) },
    body: starterWhBody,
  });

  const cancelFutureIso = new Date(Date.now() + 86_400_000).toISOString();
  const cancelBody = JSON.stringify({
    event_type: 'subscription.cancelled',
    data: {
      id: `sub_p6_${Date.now()}`,
      customer: { email: buyerEmail },
      custom_data: { login_email: buyerEmail },
      scheduled_change: { effective_at: cancelFutureIso },
    },
  });
  const cancelWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(cancelBody, Math.floor(Date.now() / 1000)) },
    body: cancelBody,
  });
  assert.equal(cancelWh.statusCode, 200);
  assert.equal(cancelWh.data.cancel_status, 'cancelled');

  const expireBody = JSON.stringify({
    event_type: 'subscription.expired',
    data: {
      id: `sub_p6_exp_${Date.now()}`,
      customer: { email: buyerEmail },
      custom_data: { login_email: buyerEmail },
    },
  });
  const expWh = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signAt(expireBody, Math.floor(Date.now() / 1000)) },
    body: expireBody,
  });
  assert.equal(expWh.statusCode, 200);
  assert.equal(expWh.data.plan, 'free');

  const meAfterExpire = await invokeApi({ action: 'me', method: 'GET', headers: { cookie: buyerCookie } });
  assert.equal(meAfterExpire.data.planKey, 'free');
  assert.equal(meAfterExpire.data.plan, 'FREE');

  // 9. Admin getpayments: normal user 403, admin 200 with refunded & completed payment records
  const userPayList = await invokeAdminApi({
    action: 'getpayments',
    method: 'GET',
    headers: { cookie: buyerCookie },
  });
  assert.equal(userPayList.statusCode, 403);

  const adminPayList = await invokeAdminApi({
    action: 'getpayments',
    method: 'GET',
    headers: { cookie: adminCookie },
  });
  assert.equal(adminPayList.statusCode, 200);
  assert.equal(adminPayList.data.success, true);
  const refundedRec = adminPayList.data.payments.find(
    (p: any) => (p.transactionId || p.order_id) === proTxnId
  );
  assert.ok(refundedRec);
  assert.equal(refundedRec.status, 'refunded');
});

// =============================================================================
// PHASE 7 STEP 3 — AUTHORITATIVE FINANCIAL ENGINE & PARITY TESTS
// =============================================================================

test('Step 3.1 — NOI test: rent 120,000, vacancy 5%, expenses 20,000 -> NOI = 94,000', () => {
  const metric = calculateNOIMetric({
    annualGrossRentUSD: 120_000,
    vacancyRatePct: 5,
    annualOperatingExpensesUSD: 20_000,
  });
  assert.equal(metric.value, 94_000);
  assert.ok(Array.isArray(metric.assumptions) && metric.assumptions.length > 0);

  const uw = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 10_000, // 120,000 / yr
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 0,
    vacancyRatePct: 5,
    annualOperatingExpensesUSD: 20_000,
  });
  assert.equal(uw.netOperatingIncomeUSD, 94_000);
  assert.equal(uw.metrics.noi.value, 94_000);
  assert.ok(Array.isArray(uw.assumptions) && uw.assumptions.length > 0);
});

test('Step 3.2 — Cap Rate test: NOI 94,000 / price 1,000,000 -> 9.4%', () => {
  const cap = calculateCapRateMetric(94_000, 1_000_000);
  assert.equal(cap.value, 9.4);
  assert.ok(Array.isArray(cap.assumptions) && cap.assumptions.length > 0);

  const uw = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 10_000,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 0,
    vacancyRatePct: 5,
    annualOperatingExpensesUSD: 20_000,
  });
  assert.equal(uw.capRate, 9.4);
  assert.equal(uw.metrics.capRate.value, 9.4);

  const grossY = calculateGrossYieldMetric(120_000, 1_000_000);
  const netY = calculateNetYieldMetric(94_000, 1_000_000);
  assert.equal(grossY.value, 12);
  assert.equal(netY.value, 9.4);
});

test('Step 3.3 — Cash-on-Cash test: annual cashflow 30,000 / equity 200,000 -> 15%', () => {
  const coc = calculateCashOnCashMetric(30_000, 200_000);
  assert.equal(coc.value, 15);
  assert.ok(Array.isArray(coc.assumptions) && coc.assumptions.length > 0);

  // Also test full underwriting cash purchase: price 200,000, equity 200,000 (100% down), annual NOI 30,000 -> 15%
  const uw = calculateUnderwriting({
    priceUSD: 200_000,
    rentUSD: 2_500, // 30,000 / yr
    downPaymentPct: 100,
    interestRatePct: 0,
    operatingExpensePct: 0,
  });
  assert.equal(uw.totalEquityInvestedUSD, 200_000);
  assert.equal(uw.annualCashflowUSD, 30_000);
  assert.equal(uw.cashOnCash, 15);
  assert.equal(uw.metrics.cashOnCash.value, 15);
});

test('Step 3.4 — DSCR test: NOI 94,000 / debt 50,000 -> 1.88, and unlevered -> null with No debt reason', () => {
  const dscr = calculateDSCRMetric(94_000, 50_000);
  assert.equal(dscr.value, 1.88);
  assert.ok(Array.isArray(dscr.assumptions) && dscr.assumptions.length > 0);

  const noDebtDscr = calculateDSCRMetric(94_000, 0);
  assert.equal(noDebtDscr.value, null);
  assert.equal(noDebtDscr.reason, 'No debt');

  const unleveredUw = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 10_000,
    downPaymentPct: 100,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });
  assert.equal(unleveredUw.dscr, null);
  assert.equal(unleveredUw.dscrNumeric, null);
  assert.equal(unleveredUw.dscrReason, 'No debt');
  assert.equal(unleveredUw.metrics.dscr.value, null);
  assert.equal(unleveredUw.metrics.dscr.reason, 'No debt');
});

test('Step 3.5 — Division by zero test: price = 0 -> null + reason, never Infinity or NaN', () => {
  const capZero = calculateCapRateMetric(94_000, 0);
  assert.equal(capZero.value, null);
  assert.ok(capZero.reason && capZero.reason.length > 0);

  const ltvZero = calculateLTVMetric(0, 0);
  assert.equal(ltvZero.value, null);
  assert.ok(ltvZero.reason && ltvZero.reason.length > 0);

  const cocZero = calculateCashOnCashMetric(30_000, 0);
  assert.equal(cocZero.value, null);
  assert.ok(cocZero.reason && cocZero.reason.length > 0);

  const uwZero = calculateUnderwriting({
    priceUSD: 0,
    rentUSD: 5_000,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });
  assert.equal(uwZero.capRate, null);
  assert.ok(uwZero.capRateReason && uwZero.capRateReason.length > 0);
  assert.equal(uwZero.cashOnCash, null);
  assert.equal(uwZero.ltvPct, null);
  assert.equal(uwZero.equityMultiple, null);
  assert.equal(uwZero.roiPct, null);
  assert.equal(Number.isNaN(uwZero.capRate), false);
});

test('Step 3.6 — Negative values test: rent = -100 -> null + error reason, never NaN', () => {
  const noiNeg = calculateNOIMetric({ monthlyRentUSD: -100, operatingExpensePct: 15 });
  assert.equal(noiNeg.value, null);
  assert.equal(noiNeg.reason, 'Rent cannot be negative');

  const uwNeg = calculateUnderwriting({
    priceUSD: 500_000,
    rentUSD: -100,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });
  assert.equal(uwNeg.netOperatingIncomeUSD, null);
  assert.equal(uwNeg.noiReason, 'Rent cannot be negative');
  assert.equal(uwNeg.capRate, null);
  assert.equal(uwNeg.cashOnCash, null);
  assert.equal(uwNeg.monthlyCashflowUSD, null);
  assert.equal(uwNeg.annualCashflowUSD, null);
  assert.equal(uwNeg.noiBreakdown, null);
});

test('Step 3.7 — IRR test: [-100, 30, 30, 30, 30] -> approx 7.7%', () => {
  const irrMetric = calculateIRRMetric([-100, 30, 30, 30, 30]);
  assert.equal(irrMetric.status, 'ok');
  assert.ok(irrMetric.value !== null);
  assert.ok(
    Math.abs(irrMetric.value - 7.7) < 0.5,
    `Expected IRR ~7.7%, got ${irrMetric.value}%`
  );

  const legacy = computeIrrFromCashflows([-100, 30, 30, 30, 30]);
  assert.equal(legacy.irrPct, irrMetric.value);
});

test('Step 3.8 — IRR non-convergence / no sign change test: [100, 100, 100] -> null + reason', () => {
  const irrMetric = calculateIRRMetric([100, 100, 100]);
  assert.equal(irrMetric.value, null);
  assert.ok(irrMetric.reason && irrMetric.reason.length > 0);
});

test('Step 3.9 — Loan test: principal 800,000, rate 5%, 30 years -> payment ~ 4294', () => {
  const loanMetric = calculateMonthlyMortgageMetric(800_000, 5, 30);
  assert.ok(loanMetric.value !== null);
  assert.ok(
    Math.abs(loanMetric.value - 4294.57) < 5,
    `Expected monthly payment ~4294.57, got ${loanMetric.value}`
  );
  assert.equal(calculateMonthlyMortgage(800_000, 5, 30), loanMetric.value);
});

test('Step 3.10 — Zero interest loan test: principal 120,000, rate 0%, 10 years -> payment = 1000', () => {
  const zeroLoan = calculateMonthlyMortgageMetric(120_000, 0, 10);
  assert.equal(zeroLoan.value, 1000);

  const uwZeroRate = calculateUnderwriting({
    priceUSD: 200_000,
    rentUSD: 2_500,
    downPaymentPct: 40, // loan 120,000
    interestRatePct: 0,
    loanTermYears: 10,
    amortizationYears: 10,
    operatingExpensePct: 0,
  });
  assert.equal(uwZeroRate.monthlyMortgageUSD, 1000);
  assert.equal(uwZeroRate.annualDebtServiceUSD, 12_000);
});

test('Step 3.11 — Extreme values & Equity Multiple / ROI / Appreciation: no Infinity, no NaN, real assumptions', () => {
  const extreme = calculateUnderwriting({
    priceUSD: 1e12,
    rentUSD: 1e9,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
    appreciationPct: 3,
    sellingCostsPct: 3,
  });
  const numericFields = [
    extreme.capRate,
    extreme.grossYieldPct,
    extreme.netYieldPct,
    extreme.cashOnCash,
    extreme.dscrNumeric,
    extreme.ltvPct,
    extreme.equityMultiple,
    extreme.roiPct,
    extreme.appreciationUSD,
    extreme.monthlyCashflowUSD,
    extreme.annualCashflowUSD,
    extreme.monthlyMortgageUSD,
    extreme.netOperatingIncomeUSD,
    extreme.annualDebtServiceUSD,
    extreme.exitGrossValueUSD,
    extreme.netExitProceedsUSD,
  ];
  for (const val of numericFields) {
    assert.ok(val !== null && Number.isFinite(val), `Expected finite extreme metric, got ${val}`);
  }
  assert.ok(extreme.assumptions.length >= 4);
  assert.ok(extreme.assumptions.some((a) => a.includes('Vacancy Rate:')));

  const em = calculateEquityMultipleMetric(300_000, 200_000);
  assert.equal(em.value, 1.5);
  const roi = calculateROIMetric(100_000, 200_000);
  assert.equal(roi.value, 50);
  const appr = calculateAppreciationMetric(1_000_000, 5, 5);
  assert.ok(appr.value !== null && appr.futureValueUSD !== null && appr.value > 276_000);
});

test('Step 3.12 — Parity across Dashboard engine, /api/app?action=run-analysis, and PDF Export (+ Not available rendering)', async (t) => {
  const { buildInstitutionalMemorandumBytes } = await import('../lib/pdfGenerator');
  const parityEmail = `parity_${Date.now()}@aqari.test`;
  await seedTestStoreUser(parityEmail, {
    email: parityEmail,
    name: 'Parity Tester',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 100,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  const parityCookie = await createTestSessionCookie(parityEmail, 'Parity Tester');
  t.after(async () => {
    await deleteTestUsers(parityEmail);
  });

  const sharedInput = {
    priceUSD: 1_500_000,
    rentUSD: 11_250,
    downPaymentPct: 35,
    interestRatePct: 5.25,
    operatingExpensePct: 18,
    vacancyRatePct: 5,
    managementPct: 6,
    propertyTaxUSD: 9_000,
    insuranceUSD: 3_000,
    maintenanceReserveUSD: 4_500,
    hoaUSD: 6_000,
    closingCostsPct: 3,
  };

  // 1. Direct engine (used by Dashboard, Admin White-Glove, Yield Simulator)
  const directCalc = calculateUnderwriting(sharedInput);

  // 2. API /api/app?action=run-analysis
  const apiRes = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: parityCookie },
    body: {
      propertyTitle: 'Parity Tower',
      city: 'Muscat',
      ...sharedInput,
    },
  });
  assert.equal(apiRes.statusCode, 200);
  const r = apiRes.data.results;
  assert.ok(r, 'API run-analysis must return results');
  assert.equal(r.capRate, directCalc.capRate);
  assert.equal(r.cashOnCash, directCalc.cashOnCash);
  assert.equal(r.irr5Yr, directCalc.irr5Yr);
  assert.equal(r.dscr, directCalc.dscr);
  assert.equal(r.netOperatingIncomeUSD, directCalc.netOperatingIncomeUSD);
  assert.equal(r.monthlyCashflowUSD, directCalc.monthlyCashflowUSD);
  assert.equal(r.monthlyMortgageUSD, directCalc.monthlyMortgageUSD);

  // 3. PDF Export parity on same metrics
  const { pdfBytes } = buildInstitutionalMemorandumBytes({
    title: 'Parity Tower',
    city: 'Muscat',
    userEmail: parityEmail,
    planDisplay: 'PRO',
    valuationUSD: sharedInput.priceUSD,
    monthlyRentUSD: sharedInput.rentUSD,
    noiUSD: r.netOperatingIncomeUSD,
    noiReason: r.noiReason,
    capRate: r.capRate,
    capRateReason: r.capRateReason,
    cashOnCash: r.cashOnCash,
    cashOnCashReason: r.cashOnCashReason,
    irr5Yr: r.irr5Yr,
    irrError: r.irrError,
    dscr: r.dscr,
    dscrReason: r.dscrReason,
    monthlyCashflowUSD: r.monthlyCashflowUSD,
    monthlyCashflowReason: r.monthlyCashflowReason,
    downPaymentPct: sharedInput.downPaymentPct,
    interestRatePct: sharedInput.interestRatePct,
    loanAmountUSD: r.loanAmountUSD,
    totalEquityInvestedUSD: r.totalEquityInvestedUSD,
    noiBreakdown: r.noiBreakdown,
    yearByYear: r.yearByYear,
    assumptions: r.assumptions,
  });
  const pdfText = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfText.includes(`${directCalc.capRate!.toFixed(2)}%`));
  assert.ok(pdfText.includes(`${directCalc.cashOnCash!.toFixed(2)}%`));
  assert.ok(pdfText.includes(`${directCalc.dscr}x`));

  // 4. Unlevered / null metrics must render explicit "Not available: ..." in PDF
  const unlevered = calculateUnderwriting({
    priceUSD: 1_000_000,
    rentUSD: 8_000,
    downPaymentPct: 100,
    interestRatePct: 5,
    operatingExpensePct: 15,
  });
  const unlevPdf = buildInstitutionalMemorandumBytes({
    title: 'All-Cash Parity Asset',
    city: 'Dubai',
    userEmail: parityEmail,
    planDisplay: 'FREE',
    valuationUSD: 1_000_000,
    monthlyRentUSD: 8_000,
    noiUSD: unlevered.netOperatingIncomeUSD,
    noiReason: unlevered.noiReason ?? undefined,
    capRate: unlevered.capRate,
    capRateReason: unlevered.capRateReason ?? undefined,
    cashOnCash: unlevered.cashOnCash,
    cashOnCashReason: unlevered.cashOnCashReason ?? undefined,
    irr5Yr: unlevered.irr5Yr,
    irrError: unlevered.irrError,
    dscr: unlevered.dscr,
    dscrReason: unlevered.dscrReason ?? undefined,
    monthlyCashflowUSD: unlevered.monthlyCashflowUSD,
    monthlyCashflowReason: unlevered.monthlyCashflowReason ?? undefined,
    downPaymentPct: 100,
    interestRatePct: 5,
    loanAmountUSD: 0,
    totalEquityInvestedUSD: 1_000_000,
    noiBreakdown: unlevered.noiBreakdown ?? undefined,
    yearByYear: unlevered.yearByYear,
    assumptions: unlevered.assumptions,
  });
  const unlevText = Buffer.from(unlevPdf.pdfBytes).toString('latin1');
  assert.ok(
    unlevText.includes('Not available: No debt'),
    'PDF must explicitly state "Not available: No debt" when DSCR is unlevered'
  );
});

test('Phase 8 — Honest Market Data, Anti-Hallucination AI Validation, 24h Cache, Rate Limit 10/h, No GEMINI in src/, & Bilingual Disclaimers', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { getMarketData, clearMarketDataCache } = await import('../lib/marketData');
  const {
    AI_TEMPERATURE,
    AI_MAX_OUTPUT_TOKENS,
    AI_SYSTEM_PROMPT,
    AI_DISCLAIMER_EN,
    AI_DISCLAIMER_AR,
    validateAiAnalysisOutput,
    generateValidatedPropertyAnalysis,
    setAiTestGenerator,
    clearAiTestCache,
  } = await import('../lib/ai');
  const { buildInstitutionalMemorandumBytes, PDF_AI_DISCLAIMER_EN, PDF_AI_DISCLAIMER_AR } =
    await import('../lib/pdfGenerator');

  // 1. Prompt parameters & anti-hallucination directives
  assert.equal(AI_TEMPERATURE, 0.2, 'AI temperature must be 0.2');
  assert.ok(AI_MAX_OUTPUT_TOKENS <= 1000 && AI_MAX_OUTPUT_TOKENS > 0, 'maxOutputTokens must be <= 1000');
  assert.ok(AI_SYSTEM_PROMPT.includes('NEVER invent prices'), 'Prompt must include NEVER invent prices');
  assert.ok(AI_SYSTEM_PROMPT.includes('Data not available'), 'Prompt must instruct saying Data not available');
  assert.ok(AI_SYSTEM_PROMPT.includes('Market data unavailable'), 'Prompt must enforce Market data unavailable warning');

  // 2. No GEMINI in src/ (server-only SDK & key)
  const srcRoot = path.resolve(process.cwd(), 'src');
  const walkFiles = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkFiles(full));
      else out.push(full);
    }
    return out;
  };
  const geminiMatches: string[] = [];
  for (const file of walkFiles(srcRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('GEMINI')) {
      geminiMatches.push(path.relative(process.cwd(), file));
    }
  }
  assert.deepEqual(geminiMatches, [], `GEMINI must not appear anywhere in src/: found ${geminiMatches.join(', ')}`);

  // 3. Honest Market Data when unavailable + 24h Redis caching when live
  await clearMarketDataCache('Atlantis City', 'Utopia');
  const unavailableRes = await getMarketData('Atlantis City', 'Utopia', {
    disableLiveFetch: true,
    forceRefresh: true,
  });
  assert.equal(unavailableRes.available, false);
  assert.equal(unavailableRes.source, 'none');
  assert.equal(unavailableRes.timestamp, null);
  assert.equal(unavailableRes.data, null);

  // Mock external macro APIs briefly to verify real macro parsing + 24h Redis cache hit
  const originalFetch = globalThis.fetch;
  let macroFetchCount = 0;
  (globalThis as any).fetch = async (url: any, init?: any) => {
    const s = String(url);
    if (s.includes('worldbank.org') || s.includes('fred.stlouisfed.org') || s.includes('exchangerate-api.com')) {
      macroFetchCount += 1;
      if (s.includes('worldbank.org')) {
        return {
          ok: true,
          json: async () => [{ page: 1 }, [{ countryiso3code: 'OMN', date: '2025', value: 2.15 }]],
        } as any;
      }
      if (s.includes('fred.stlouisfed.org')) {
        return {
          ok: true,
          text: async () => 'DATE,DGS10\n2026-04-01,4.25\n',
        } as any;
      }
      return {
        ok: true,
        json: async () => ({ rates: { OMR: 0.3845 }, time_last_update_utc: '2026-04-01T00:00:00Z' }),
      } as any;
    }
    return originalFetch(url, init);
  };
  try {
    await clearMarketDataCache('Muscat', 'Oman');
    const firstMacro = await getMarketData('Muscat', 'Oman', { disableLiveFetch: false });
    assert.equal(firstMacro.available, true);
    assert.equal(firstMacro.cached, false);
    assert.ok(firstMacro.data && firstMacro.data.inflationPct === 2.15);
    assert.ok(firstMacro.data && firstMacro.data.us10yYieldPct === 4.25);
    const fetchesAfterFirst = macroFetchCount;
    assert.ok(fetchesAfterFirst >= 2);

    const secondMacro = await getMarketData('Muscat', 'Oman', { disableLiveFetch: false });
    assert.equal(secondMacro.available, true);
    assert.equal(secondMacro.cached, true);
    assert.equal(macroFetchCount, fetchesAfterFirst, 'Repeated getMarketData within 24h must hit Redis/memory cache');
  } finally {
    (globalThis as any).fetch = originalFetch;
    await clearMarketDataCache('Muscat', 'Oman');
  }

  // 4. AI validation rejects >0.1% metric overrides & invalid JSON, enforces LOW confidence when market data missing
  const uwInputs = {
    priceUSD: 1_000_000,
    rentUSD: 7_500,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  };
  const uw = calculateUnderwriting(uwInputs);
  // Calculated capRate is 7.65%
  const overrideJson = JSON.stringify({
    summary: `This property achieves an extraordinary Cap Rate of 12.50% which beats expectations.`,
    strengths: ['Good location'],
    risks: ['Rate sensitivity'],
    recommendation: 'BUY',
    confidence: 'HIGH',
    assumptions: [],
    warnings: [],
  });
  const overrideCheck = validateAiAnalysisOutput(overrideJson, uw, false);
  assert.equal(overrideCheck.ok, false);
  assert.equal(overrideCheck.error, 'AI validation failed');
  assert.equal(overrideCheck.fallback.recommendation, 'NEEDS_REVIEW');
  assert.equal(overrideCheck.fallback.confidence, 'LOW');

  const invalidJsonCheck = validateAiAnalysisOutput('{broken json!!!', uw, false);
  assert.equal(invalidJsonCheck.ok, false);
  assert.equal(invalidJsonCheck.error, 'AI validation failed');
  assert.equal(invalidJsonCheck.fallback.summary, 'Analysis unavailable, calculated metrics only');

  const validMissingMarket = validateAiAnalysisOutput(
    JSON.stringify({
      summary: `Based strictly on your inputs, Cap Rate is ${uw.capRate?.toFixed(2)}%.`,
      strengths: ['Positive unlevered yield'],
      risks: ['Interest rate exposure'],
      recommendation: 'HOLD',
      confidence: 'HIGH', // AI tried HIGH despite missing market data — validator must downgrade to LOW + add warning
      assumptions: [],
      warnings: [],
    }),
    uw,
    false
  );
  assert.equal(validMissingMarket.ok, true);
  if (validMissingMarket.ok) {
    assert.equal(validMissingMarket.analysis.confidence, 'LOW');
    assert.ok(
      validMissingMarket.analysis.warnings.some((w) => /Market data unavailable/i.test(w)),
      'Must inject Market data unavailable warning when marketData.available is false'
    );
  }

  // Direct AI 24h Redis cache test
  await clearAiTestCache();
  let directAiCalls = 0;
  const cachedInputRun1 = await generateValidatedPropertyAnalysis({
    propertyTitle: 'Cache Test Tower',
    city: 'Muscat',
    country: 'Oman',
    inputs: uwInputs,
    underwriting: uw,
    marketData: unavailableRes,
    timestamp: new Date().toISOString(),
    generateFn: async () => {
      directAiCalls += 1;
      return JSON.stringify({
        summary: `Cap Rate is ${uw.capRate?.toFixed(2)}%.`,
        strengths: ['Solid gross rent coverage'],
        risks: ['No live market comps'],
        recommendation: 'HOLD',
        confidence: 'LOW',
        assumptions: uw.assumptions,
        warnings: ['Market data unavailable'],
      });
    },
  });
  assert.equal(cachedInputRun1.ok, true);
  assert.equal(cachedInputRun1.cached, false);
  const cachedInputRun2 = await generateValidatedPropertyAnalysis({
    propertyTitle: 'Cache Test Tower',
    city: 'Muscat',
    country: 'Oman',
    inputs: uwInputs,
    underwriting: uw,
    marketData: unavailableRes,
    timestamp: new Date().toISOString(),
    generateFn: async () => {
      directAiCalls += 1;
      return '{}';
    },
  });
  assert.equal(cachedInputRun2.ok, true);
  assert.equal(cachedInputRun2.cached, true);
  assert.equal(directAiCalls, 1, 'Repeated identical AI analysis within 24h must use cached response');

  // 5. End-to-end /api/app?action=analyze tests (AI override rejection, caching, 10/h rate limit) + PDF disclaimers
  const prevDisableLive = process.env.AQARI_DISABLE_LIVE_MARKET_FETCH;
  const prevAllowAiTest = process.env.AQARI_ALLOW_AI_TEST_OVERRIDE;
  process.env.AQARI_DISABLE_LIVE_MARKET_FETCH = 'true';
  process.env.AQARI_ALLOW_AI_TEST_OVERRIDE = '1';

  const p8Email = `phase8_${Date.now()}@aqari.test`;
  await seedTestStoreUser(p8Email, {
    email: p8Email,
    name: 'Phase8 Tester',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 100,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  const p8Cookie = await createTestSessionCookie(p8Email, 'Phase8 Tester');
  t.after(async () => {
    setAiTestGenerator(null);
    await clearAiTestCache();
    await clearMarketDataCache();
    await deleteTestUsers(p8Email);
    if (prevDisableLive === undefined) delete process.env.AQARI_DISABLE_LIVE_MARKET_FETCH;
    else process.env.AQARI_DISABLE_LIVE_MARKET_FETCH = prevDisableLive;
    if (prevAllowAiTest === undefined) delete process.env.AQARI_ALLOW_AI_TEST_OVERRIDE;
    else process.env.AQARI_ALLOW_AI_TEST_OVERRIDE = prevAllowAiTest;
  });

  // 5a: Invalid AI JSON on /api/app?action=analyze -> aiError = "AI validation failed", safe fallback, underwriting intact
  await clearAiTestCache();
  setAiTestGenerator(async () => 'NOT_VALID_JSON');
  const invalidApiRes = await invokeApi({
    action: 'analyze',
    headers: { cookie: p8Cookie },
    body: {
      propertyTitle: 'Bad AI Asset',
      city: 'Muscat',
      refreshAi: true,
      ...uwInputs,
    },
  });
  assert.equal(invalidApiRes.statusCode, 200);
  assert.equal(invalidApiRes.data.marketData.available, false);
  assert.equal(
    invalidApiRes.data.marketData.notice,
    'Market data not available for this city - analysis based on your inputs only'
  );
  assert.equal(invalidApiRes.data.aiError, 'AI validation failed');
  assert.equal(invalidApiRes.data.fallback.recommendation, 'NEEDS_REVIEW');
  assert.equal(invalidApiRes.data.fallback.confidence, 'LOW');
  assert.equal(invalidApiRes.data.results.capRate, uw.capRate, 'Underwriting engine output must NEVER be altered by AI');
  assert.equal(invalidApiRes.data.disclaimer.en, AI_DISCLAIMER_EN);
  assert.equal(invalidApiRes.data.disclaimer.ar, AI_DISCLAIMER_AR);

  // 5b: PDF includes Source/Status + Confidence + EN + AR disclaimers
  const { pdfBytes: p8Pdf } = buildInstitutionalMemorandumBytes({
    title: 'Bad AI Asset',
    city: 'Muscat',
    userEmail: p8Email,
    planDisplay: 'PRO',
    valuationUSD: uwInputs.priceUSD,
    monthlyRentUSD: uwInputs.rentUSD,
    noiUSD: uw.netOperatingIncomeUSD,
    capRate: uw.capRate,
    cashOnCash: uw.cashOnCash,
    irr5Yr: uw.irr5Yr,
    irrError: uw.irrError,
    dscr: uw.dscr,
    monthlyCashflowUSD: uw.monthlyCashflowUSD,
    marketStatus: invalidApiRes.data.marketData,
    aiAnalysis: invalidApiRes.data.aiAnalysis,
    disclaimer: invalidApiRes.data.disclaimer,
  });
  const p8PdfUtf8 = Buffer.from(p8Pdf).toString('utf8');
  assert.ok(p8PdfUtf8.includes(PDF_AI_DISCLAIMER_EN), 'PDF must contain English AI disclaimer');
  assert.ok(p8PdfUtf8.includes(PDF_AI_DISCLAIMER_AR), 'PDF must contain Arabic AI disclaimer');
  assert.ok(
    p8PdfUtf8.includes('AI Confidence Tier') && p8PdfUtf8.includes('LOW'),
    'PDF must display AI confidence tier'
  );
  assert.ok(p8PdfUtf8.includes('Market data not available'), 'PDF must state when market data is unavailable');

  // 5c: Rate limit 10 analyses / user / hour -> 11th request returns 429 (1st already counted above)
  setAiTestGenerator(async () =>
    JSON.stringify({
      summary: `Cap Rate verified at ${uw.capRate?.toFixed(2)}% on inputs.`,
      strengths: ['Input coverage'],
      risks: ['Market data unavailable'],
      recommendation: 'HOLD',
      confidence: 'LOW',
      assumptions: uw.assumptions,
      warnings: ['Market data unavailable'],
    })
  );
  for (let i = 2; i <= 10; i++) {
    const okRes = await invokeApi({
      action: 'analyze',
      headers: { cookie: p8Cookie },
      body: {
        propertyTitle: `Rate Limit Asset #${i}`,
        city: 'Muscat',
        ...uwInputs,
      },
    });
    assert.equal(okRes.statusCode, 200, `Analysis request #${i} within limit should succeed`);
  }
  const blockedRes = await invokeApi({
    action: 'analyze',
    headers: { cookie: p8Cookie },
    body: {
      propertyTitle: 'Rate Limit Asset #11',
      city: 'Muscat',
      ...uwInputs,
    },
  });
  assert.equal(blockedRes.statusCode, 429, '11th analyze request within 1 hour must be rate-limited with 429');
});

test('Phase 9 — Server-Only PDF Generation, 401/403/404 Ownership, Dashboard Parity, Secret Redaction, Metadata/Disclaimers, & 20/hr Rate Limit', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { setAiTestGenerator, clearAiTestCache } = await import('../lib/ai');
  const { clearMarketDataCache } = await import('../lib/marketData');
  const { PDF_AI_DISCLAIMER_EN, PDF_AI_DISCLAIMER_AR, buildServerAnalysisPdfBytes } =
    await import('../lib/pdfGenerator');

  // 0. Verify src/utils/pdfExport.ts does NOT import lib/pdfGenerator or lib/underwriting or generate %PDF- in browser
  const clientPdfCode = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/pdfExport.ts'), 'utf8');
  assert.ok(!clientPdfCode.includes('lib/pdfGenerator'), 'Client pdfExport.ts must NOT import lib/pdfGenerator');
  assert.ok(!clientPdfCode.includes('lib/underwriting'), 'Client pdfExport.ts must NOT import lib/underwriting');
  assert.ok(!clientPdfCode.includes('%PDF-'), 'Client pdfExport.ts must NOT generate PDF bytes locally');
  assert.ok(clientPdfCode.includes('/api/app?action=exportPDF'), 'Client pdfExport.ts must call /api/app?action=exportPDF');

  const ts = Date.now();
  const userAEmail = `p9_owner_${ts}@aqari.test`;
  const userBEmail = `p9_other_${ts}@aqari.test`;
  const userALeakedSecret = 'sk-supersecretkey1234567890';

  await seedTestStoreUser(userAEmail, {
    email: userAEmail,
    name: 'Phase9 Owner A',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 100,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(userBEmail, {
    email: userBEmail,
    name: 'Phase9 Other B',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 100,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  const cookieA = await createTestSessionCookie(userAEmail, 'Phase9 Owner A');
  const cookieB = await createTestSessionCookie(userBEmail, 'Phase9 Other B');
  clearAiTestCache();
  await clearMarketDataCache('Muscat', 'Oman');

  t.after(async () => {
    setAiTestGenerator(null);
    clearAiTestCache();
    await deleteTestUsers(userAEmail, userBEmail);
  });

  const p9Inputs = {
    priceUSD: 1_400_000,
    rentUSD: 10_500,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 16,
    vacancyRatePct: 4,
  };
  const expectedUw = calculateUnderwriting(p9Inputs);

  setAiTestGenerator(async () =>
    JSON.stringify({
      summary: `Verified Cap Rate ${expectedUw.capRate?.toFixed(2)}% with ${userALeakedSecret} masked.`,
      strengths: ['Strong debt coverage ratio'],
      risks: ['Market data unavailable for Muscat'],
      recommendation: 'HOLD',
      confidence: 'LOW',
      assumptions: expectedUw.assumptions,
      warnings: ['Market data unavailable'],
    })
  );

  // Create an authoritative analysis owned by User A
  const createRes = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: cookieA },
    body: {
      propertyTitle: `Phase9 Sovereign Villa ${userALeakedSecret}`,
      city: 'Muscat',
      ...p9Inputs,
    },
  });
  assert.equal(createRes.statusCode, 200);
  const analysisId = String(createRes.data?.analysisId || '');
  assert.ok(analysisId.startsWith('ana_'), `run-analysis must return analysisId, got: ${analysisId}`);

  // 1. Export without login -> 401
  const noAuthRes = await invokeApi({
    action: 'exportPDF',
    body: { analysisId },
  });
  assert.equal(noAuthRes.statusCode, 401, 'exportPDF without session cookie must return 401');

  // 2. Export another user's analysisId -> 403; nonexistent ID -> 404
  const crossUserRes = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: cookieB },
    body: { analysisId },
  });
  assert.equal(crossUserRes.statusCode, 403, 'User B exporting User A analysisId must return 403');

  const notFoundRes = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: cookieB },
    body: { analysisId: `ana_nonexistent_${ts}` },
  });
  assert.equal(notFoundRes.statusCode, 404, 'Unknown analysisId must return 404');

  // 3. Owner export succeeds (200), matches Dashboard/underwriting math, filename & headers strict, zero secret leak
  const exportRes = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: cookieA },
    body: {
      analysisId,
      // Attempt client-side tampering in request body — server must ignore it completely
      capRate: 99.99,
      noiUSD: 99999999,
      userEmail: userBEmail,
    },
  });
  assert.equal(exportRes.statusCode, 200, 'Owner exportPDF must succeed with 200');
  assert.equal(
    exportRes.headers['Content-Type'] ?? exportRes.headers['content-type'],
    'application/pdf'
  );
  const cd = String(
    exportRes.headers['Content-Disposition'] ?? exportRes.headers['content-disposition'] ?? ''
  );
  assert.ok(
    new RegExp(`^attachment; filename="AQARI-Analysis-${analysisId}-\\d{4}-\\d{2}-\\d{2}\\.pdf"$`).test(cd),
    `Content-Disposition must be strictly AQARI-Analysis-{id}-{YYYY-MM-DD}.pdf without email/userId, got: ${cd}`
  );
  assert.ok(!cd.includes('@') && !cd.includes(userAEmail), 'Filename must NOT contain email');

  assert.ok(Buffer.isBuffer(exportRes.data), 'Response body must be binary PDF Buffer');
  const pdfUtf8 = (exportRes.data as Buffer).toString('utf8');
  assert.ok(pdfUtf8.startsWith('%PDF-1.4'), 'PDF buffer must start with %PDF-1.4');

  // Check exact parity with underwriting.ts numbers (ignores tampered 99.99%)
  assert.ok(pdfUtf8.includes(`${expectedUw.capRate!.toFixed(2)}%`), 'PDF Cap Rate must match underwriting.ts');
  assert.ok(pdfUtf8.includes(`${expectedUw.cashOnCash!.toFixed(2)}%`), 'PDF CoC must match underwriting.ts');
  assert.ok(pdfUtf8.includes(`${expectedUw.dscr}x`), 'PDF DSCR must match underwriting.ts');
  assert.ok(!pdfUtf8.includes('99.99%'), 'PDF must never trust client-submitted metric overrides');

  // Check required metadata, assumptions, market status, & EN+AR disclaimers
  assert.ok(pdfUtf8.includes(analysisId), 'PDF must include Analysis ID');
  assert.ok(pdfUtf8.includes(userAEmail), 'PDF must include Owner Email');
  assert.ok(pdfUtf8.includes('UTC'), 'PDF must include Date & Time (UTC)');
  assert.ok(pdfUtf8.includes('Assumption:'), 'PDF must include Assumptions');
  assert.ok(
    pdfUtf8.includes('Market data not available') || pdfUtf8.includes('Timestamp:'),
    'PDF must include Market Source + Timestamp or Market data not available'
  );
  assert.ok(pdfUtf8.includes(PDF_AI_DISCLAIMER_EN), 'PDF must contain English disclaimer');
  assert.ok(pdfUtf8.includes(PDF_AI_DISCLAIMER_AR), 'PDF must contain Arabic disclaimer');

  // Check no secrets or other users' data leaked into PDF
  assert.ok(!pdfUtf8.includes(userALeakedSecret), 'Secret token pattern must be redacted from PDF');
  assert.ok(!pdfUtf8.includes(userBEmail), 'Other user email must NOT appear in Owner A PDF');

  // Direct unit check on buildServerAnalysisPdfBytes with live marketData Source + Timestamp
  const liveBuilt = buildServerAnalysisPdfBytes({
    analysisId: 'ana_live_unit',
    userEmail: userAEmail,
    planDisplay: 'PRO',
    title: 'Live Source Tower',
    city: 'Muscat',
    inputs: p9Inputs,
    marketData: {
      available: true,
      source: 'World Bank / FRED / ExchangeRate-API',
      timestamp: '2026-11-28T00:00:00Z',
    },
  });
  const livePdfText = Buffer.from(liveBuilt.pdfBytes).toString('utf8');
  assert.ok(
    livePdfText.includes('World Bank / FRED / ExchangeRate-API') && livePdfText.includes('2026-11-28T00:00:00Z'),
    'PDF must display Source + Timestamp when marketData is available'
  );

  // 4. Rate limit: 20 PDF exports / user / hour -> 21st request returns 429 (1st already counted above)
  for (let i = 2; i <= 20; i++) {
    const rlOk = await invokeApi({
      action: 'exportPDF',
      headers: { cookie: cookieA },
      body: { analysisId },
    });
    assert.equal(rlOk.statusCode, 200, `PDF export #${i} within 20/hr limit must return 200`);
  }
  const rlBlocked = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: cookieA },
    body: { analysisId },
  });
  assert.equal(rlBlocked.statusCode, 429, '21st PDF export within 1 hour must return 429');
});

test('Phase 13 — Admin Advanced Customer Management (Search/Pagination, Activate/Deactivate Plan, Audit Log, 401/403) & Paddle Refund/Chargeback/Cancel Revocation', async (t) => {
  const cryptoMod = await import('node:crypto');
  const { saveAnalysis, savePayment } = await import('../lib/serverStore');

  const ts = Date.now();
  const adminEmail = `p13_admin_${ts}@aqari.test`;
  const customerEmail = `p13_customer_${ts}@aqari.test`;
  const extraUsers: string[] = [];

  const prevEnv = {
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    PADDLE_WEBHOOK_SECRET: process.env.PADDLE_WEBHOOK_SECRET,
    PADDLE_ENVIRONMENT: process.env.PADDLE_ENVIRONMENT,
    PADDLE_PRICE_ID_PRO: process.env.PADDLE_PRICE_ID_PRO,
    PADDLE_PRICE_ID_STARTER: process.env.PADDLE_PRICE_ID_STARTER,
  };

  const webhookSecret = 'p13_test_paddle_webhook_secret_2026';
  process.env.ADMIN_EMAIL = adminEmail;
  process.env.PADDLE_WEBHOOK_SECRET = webhookSecret;
  process.env.PADDLE_ENVIRONMENT = 'sandbox';
  process.env.PADDLE_PRICE_ID_PRO = 'pri_p13_pro_199';
  process.env.PADDLE_PRICE_ID_STARTER = 'pri_p13_starter_75';

  const signPaddle = (rawBody: string, timestampSec: number) => {
    const h1 = cryptoMod
      .createHmac('sha256', webhookSecret)
      .update(`${timestampSec}:${rawBody}`)
      .digest('hex');
    return `ts=${timestampSec};h1=${h1}`;
  };

  // Seed admin, target customer (with 12 analyses + 6 payments + secret api_key_token that MUST NEVER leak), and 22 extra users for pagination test
  await seedTestStoreUser(adminEmail, {
    email: adminEmail,
    name: 'Phase 13 Admin',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  await seedTestStoreUser(customerEmail, {
    email: customerEmail,
    name: 'Phase 13 Customer',
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 20,
    analyses_used: 10,
    license_start: Date.now() - 10 * 86_400_000,
    license_end: Date.now() + 20 * 86_400_000,
    api_key_token: 'aqari_live_should_never_leak_to_admin_ui_12345',
    status: 'active',
  });

  for (let i = 1; i <= 22; i++) {
    const e = `p13_bulk_${i}_${ts}@aqari.test`;
    extraUsers.push(e);
    await seedTestStoreUser(e, {
      email: e,
      name: `Bulk ${i}`,
      plan: i % 2 === 0 ? 'pro' : 'free',
      analyses_total: i % 2 === 0 ? 100 : 3,
      analyses_left: i % 2 === 0 ? 90 : 2,
      analyses_used: 1,
      license_start: Date.now() - 5000,
      license_end: Date.now() + 25 * 86_400_000,
      status: 'active',
    });
  }

  // Seed 12 analyses for customerEmail -> adminGetUser must cap at last 10
  for (let i = 1; i <= 12; i++) {
    await saveAnalysis(customerEmail, {
      id: `ana_p13_${ts}_${String(i).padStart(2, '0')}`,
      city: `City-${i}`,
      inputs: { priceUSD: 500_000 + i * 10_000 },
      timestamp: new Date(ts - (15 - i) * 60_000).toISOString(),
    });
  }

  // Seed 6 payments for customerEmail -> adminGetUser must cap at last 5
  const baseTxn = `txn_p13_${ts}`;
  for (let i = 1; i <= 6; i++) {
    await savePayment(`${baseTxn}_${i}`, {
      order_id: `${baseTxn}_${i}`,
      login_email: customerEmail,
      payment_email: customerEmail,
      plan: 'starter',
      plan_display: 'STARTER',
      purchase_type: 'plan',
      analyses: 30,
      amount: 75,
      status: 'completed',
      test_mode: true,
      used_at: ts - (10 - i) * 60_000,
    });
  }

  const adminCookie = await createTestSessionCookie(adminEmail, 'Phase 13 Admin');
  const customerCookie = await createTestSessionCookie(customerEmail, 'Phase 13 Customer');

  t.after(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await deleteTestUsers(adminEmail, customerEmail, ...extraUsers);
  });

  // 1. Access control: unauthenticated -> 401; normal non-admin -> 403
  for (const act of ['adminSearchUsers', 'adminGetUser', 'adminActivatePlan', 'adminDeactivatePlan', 'adminGetAuditLog']) {
    const unauth = await invokeApi({
      method: act.includes('Plan') ? 'POST' : 'GET',
      action: act,
      query: { email: customerEmail },
      body: { email: customerEmail, plan: 'STARTER', reason: 'test' },
    });
    assert.equal(unauth.statusCode, 401, `${act} without auth must return 401`);

    const nonAdmin = await invokeApi({
      method: act.includes('Plan') ? 'POST' : 'GET',
      action: act,
      headers: { cookie: customerCookie },
      query: { email: customerEmail },
      body: { email: customerEmail, plan: 'STARTER', reason: 'test' },
    });
    assert.equal(nonAdmin.statusCode, 403, `${act} for non-admin user must return 403`);
  }

  // 2. adminSearchUsers: search + filter + 20/page pagination + zero secret leak + fast (<5s)
  const t0 = Date.now();
  const page1Res = await invokeApi({
    method: 'GET',
    action: 'adminSearchUsers',
    headers: { cookie: adminCookie },
    query: { query: `${ts}@aqari.test`, filter: 'all', page: '1' },
  });
  const elapsedMs = Date.now() - t0;
  assert.equal(page1Res.statusCode, 200);
  assert.ok(elapsedMs < 5000, `adminSearchUsers took too long: ${elapsedMs}ms`);
  assert.equal(page1Res.data.limit, 20);
  assert.equal(page1Res.data.users.length, 20, 'Page 1 must cap at 20 users');
  assert.ok(page1Res.data.total >= 24);
  assert.ok(!JSON.stringify(page1Res.data).includes('aqari_live_'), 'adminSearchUsers must NOT expose api_key_token');

  const searchSpecific = await invokeApi({
    method: 'GET',
    action: 'adminSearchUsers',
    headers: { cookie: adminCookie },
    query: { query: customerEmail, filter: 'paid', page: '1' },
  });
  assert.equal(searchSpecific.statusCode, 200);
  assert.equal(searchSpecific.data.users.length, 1);
  assert.equal(searchSpecific.data.users[0].email, customerEmail);
  assert.equal(searchSpecific.data.users[0].plan, 'STARTER');

  // 3. adminGetUser: returns customer + last 10 analyses + last 5 payments, zero secrets or other users
  const userDetailRes = await invokeApi({
    method: 'GET',
    action: 'adminGetUser',
    headers: { cookie: adminCookie },
    query: { email: customerEmail },
  });
  assert.equal(userDetailRes.statusCode, 200);
  assert.equal(userDetailRes.data.user.email, customerEmail);
  assert.equal(userDetailRes.data.analyses.length, 10, 'Must return strictly last 10 analyses');
  assert.equal(userDetailRes.data.payments.length, 5, 'Must return strictly last 5 payments');
  assert.equal(userDetailRes.data.payments[0].status, 'PAID');
  assert.ok(!JSON.stringify(userDetailRes.data).includes('aqari_live_'), 'adminGetUser must NOT leak api_key_token');

  // 4. adminActivatePlan: empty reason -> 400; FREE -> 400; expiry > 30d -> 400; valid -> activates 30d & resets quota
  const emptyReasonAct = await invokeApi({
    method: 'POST',
    action: 'adminActivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, plan: 'PROFESSIONAL', reason: '   ' },
  });
  assert.equal(emptyReasonAct.statusCode, 400, 'Empty reason must return 400');

  const freePlanAct = await invokeApi({
    method: 'POST',
    action: 'adminActivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, plan: 'FREE', reason: 'Invalid target' },
  });
  assert.equal(freePlanAct.statusCode, 400, 'FREE plan activation must be rejected with 400');

  const over30Act = await invokeApi({
    method: 'POST',
    action: 'adminActivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, plan: 'PROFESSIONAL', reason: 'Custom test', expiryDays: 45 },
  });
  assert.equal(over30Act.statusCode, 400, 'Expiry > 30 days must be rejected with 400');

  const validActivate = await invokeApi({
    method: 'POST',
    action: 'adminActivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, plan: 'PROFESSIONAL', reason: 'Support reconciliation #991' },
  });
  assert.equal(validActivate.statusCode, 200);
  assert.equal(validActivate.data.plan, 'PROFESSIONAL');
  assert.equal(validActivate.data.analysesCount, 0);
  assert.equal(validActivate.data.totalAnalyses, 100);
  assert.ok(validActivate.data.planExpiresAt);

  // 5. adminDeactivatePlan: empty reason -> 400; valid -> FREE, planExpiresAt=null, analysesCount=0
  const emptyReasonDeact = await invokeApi({
    method: 'POST',
    action: 'adminDeactivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, reason: '' },
  });
  assert.equal(emptyReasonDeact.statusCode, 400, 'Deactivate without reason must return 400');

  const validDeactivate = await invokeApi({
    method: 'POST',
    action: 'adminDeactivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, reason: 'Compliance manual deactivation' },
  });
  assert.equal(validDeactivate.statusCode, 200);
  assert.equal(validDeactivate.data.plan, 'FREE');
  assert.equal(validDeactivate.data.planExpiresAt, null);
  assert.equal(validDeactivate.data.analysesCount, 0);

  // 6. Paddle webhook refund / chargeback / canceled -> immediate removal to FREE + payment status update + audit log
  // Re-activate customer cleanly, record a txn, then hit chargeback & transaction.canceled
  const chargeTxnId = `${baseTxn}_6`;
  const completedBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: `${baseTxn}_live_${ts}`,
      currency_code: 'USD',
      customer: { email: customerEmail },
      items: [{ price: { id: 'pri_p13_pro_199', name: 'AQARI PRO' }, quantity: 1 }],
      details: { totals: { total: '19900' } },
      custom_data: { email: customerEmail, login_email: customerEmail, plan: 'pro' },
    },
  });
  const whComp = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signPaddle(completedBody, Math.floor(Date.now() / 1000)) },
    body: completedBody,
  });
  assert.equal(whComp.statusCode, 200);
  assert.equal(whComp.data.plan, 'pro');

  // 6a. Chargeback via adjustment.created
  const cbBody = JSON.stringify({
    event_type: 'adjustment.created',
    data: {
      action: 'chargeback',
      status: 'approved',
      transaction_id: `${baseTxn}_live_${ts}`,
      customer: { email: customerEmail },
      custom_data: { login_email: customerEmail },
    },
  });
  const whCb = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signPaddle(cbBody, Math.floor(Date.now() / 1000)) },
    body: cbBody,
  });
  assert.equal(whCb.statusCode, 200);
  assert.equal(whCb.data.status, 'chargeback');
  assert.equal(whCb.data.plan, 'free');

  const afterCbDetail = await invokeApi({
    method: 'GET',
    action: 'adminGetUser',
    headers: { cookie: adminCookie },
    query: { email: customerEmail },
  });
  assert.equal(afterCbDetail.data.user.plan, 'FREE');
  assert.equal(afterCbDetail.data.user.planExpiresAt, null);
  assert.equal(afterCbDetail.data.payments[0].status, 'CHARGEBACK');

  // 6b. transaction.canceled on another payment -> marks CANCELED and enforces FREE
  await invokeApi({
    method: 'POST',
    action: 'adminActivatePlan',
    headers: { cookie: adminCookie },
    body: { email: customerEmail, plan: 'STARTER', reason: 'Before cancel webhook test' },
  });
  const cancelTxnBody = JSON.stringify({
    event_type: 'transaction.canceled',
    data: {
      id: chargeTxnId,
      transaction_id: chargeTxnId,
      customer: { email: customerEmail },
      custom_data: { login_email: customerEmail },
    },
  });
  const whCancelTxn = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signPaddle(cancelTxnBody, Math.floor(Date.now() / 1000)) },
    body: cancelTxnBody,
  });
  assert.equal(whCancelTxn.statusCode, 200);
  assert.equal(whCancelTxn.data.status, 'canceled');
  assert.equal(whCancelTxn.data.plan, 'free');

  const afterCancelDetail = await invokeApi({
    method: 'GET',
    action: 'adminGetUser',
    headers: { cookie: adminCookie },
    query: { email: customerEmail },
  });
  assert.equal(afterCancelDetail.data.user.plan, 'FREE');
  assert.equal(afterCancelDetail.data.user.planExpiresAt, null);
  const canceledPayment = afterCancelDetail.data.payments.find((p: any) => p.orderId === chargeTxnId);
  assert.equal(canceledPayment?.status, 'CANCELED');

  // 7. adminGetAuditLog: returns paginated entries with timestamp, adminEmail, action, targetEmail, reason, ZERO secrets
  const auditRes = await invokeApi({
    method: 'GET',
    action: 'adminGetAuditLog',
    headers: { cookie: adminCookie },
    query: { page: '1', limit: '100' },
  });
  assert.equal(auditRes.statusCode, 200);
  assert.ok(Array.isArray(auditRes.data.logs) && auditRes.data.logs.length > 0);
  assert.ok(
    auditRes.data.logs.some(
      (l: any) =>
        l.action === 'adminActivatePlan' &&
        l.targetEmail === customerEmail &&
        l.adminEmail === adminEmail &&
        l.reason === 'Support reconciliation #991'
    ),
    'Audit log must record adminActivatePlan with adminEmail, targetEmail, and reason'
  );
  assert.ok(
    auditRes.data.logs.some(
      (l: any) =>
        l.action === 'adminDeactivatePlan' &&
        l.targetEmail === customerEmail &&
        l.reason === 'Compliance manual deactivation'
    ),
    'Audit log must record adminDeactivatePlan with reason'
  );
  assert.ok(
    auditRes.data.logs.some(
      (l: any) =>
        l.action === 'PAYMENT_CHARGEBACK' && l.targetEmail === customerEmail
    ) &&
      auditRes.data.logs.some(
        (l: any) =>
          l.action === 'PAYMENT_CANCELED' && l.targetEmail === customerEmail
      ),
    'Audit log must record Paddle chargeback & cancellation revocations'
  );
  assert.ok(!JSON.stringify(auditRes.data).includes('aqari_live_'), 'Audit log must contain zero secrets/tokens');
});

test('Phase 17 — Curated Market Benchmarks (Comparison, Missing Area Safety, PDF Parity & Admin adminUpdateBenchmark)', async (t) => {
  const ts = Date.now();
  const adminEmail = `p17_admin_${ts}@aqari.test`;
  const userEmail = `p17_user_${ts}@aqari.test`;
  const prevAdminEnv = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = adminEmail;

  await seedTestStoreUser(adminEmail, {
    email: adminEmail,
    name: 'Phase 17 Admin',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(userEmail, {
    email: userEmail,
    name: 'Phase 17 User',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 90,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  const adminCookie = await createTestSessionCookie(adminEmail, 'Phase 17 Admin');
  const userCookie = await createTestSessionCookie(userEmail, 'Phase 17 User');

  t.after(async () => {
    if (prevAdminEnv === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEnv;
    await deleteTestUsers(adminEmail, userEmail);
  });

  // 1. Curated seed matches user-provided benchmark structure and values
  const muscatSeed = findMarketBenchmark(CURATED_MARKET_BENCHMARKS, {
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
  });
  assert.ok(muscatSeed, 'Curated seed must include Muscat / Al Khuwair / Apartment');
  assert.equal(muscatSeed.avgPricePerSqm, 1612);
  assert.equal(muscatSeed.avgRentYield, 8.4);
  assert.equal(muscatSeed.source, 'Oman MoHUP / Property Finder');
  assert.equal(muscatSeed.lastUpdated, BENCHMARK_SOURCE_DATE);
  assert.equal(muscatSeed.confidence, 'Medium');

  // 2. Unit comparison verdicts: Above (> +5%), Below (< -5%), In Range ([-5%, +5%]), missing areaSqm, missing area
  const cmpAbove = compareWithMarketBenchmark({
    benchmark: muscatSeed,
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
    priceUSD: 250_000,
    areaSqm: 120, // 2083.33 $/sqm vs 1612 => Above
  });
  assert.equal(cmpAbove.available, true);
  assert.equal(cmpAbove.isLivePrice, false);
  assert.equal(cmpAbove.verdict, 'Above');
  assert.ok(cmpAbove.differencePct !== null && cmpAbove.differencePct > 25);

  const cmpBelow = compareWithMarketBenchmark({
    benchmark: muscatSeed,
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
    priceUSD: 140_000,
    areaSqm: 120, // 1166.67 $/sqm vs 1612 => Below
  });
  assert.equal(cmpBelow.available, true);
  assert.equal(cmpBelow.verdict, 'Below');

  const cmpRange = compareWithMarketBenchmark({
    benchmark: muscatSeed,
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
    priceUSD: 193_440,
    areaSqm: 120, // exact 1612 $/sqm => In Range
  });
  assert.equal(cmpRange.available, true);
  assert.equal(cmpRange.verdict, 'In Range');
  assert.equal(cmpRange.differencePct, 0);

  const cmpNoSqm = compareWithMarketBenchmark({
    benchmark: muscatSeed,
    city: 'Muscat',
    area: 'Al Khuwair',
    type: 'Apartment',
    priceUSD: 193_440,
    areaSqm: 0,
  });
  assert.equal(cmpNoSqm.available, true);
  assert.equal(cmpNoSqm.userPricePerSqm, null);
  assert.equal(cmpNoSqm.verdict, null);

  const unmappedLookup = findMarketBenchmark(CURATED_MARKET_BENCHMARKS, {
    city: 'Muscat',
    area: 'Unknown District XYZ',
    type: 'Apartment',
  });
  assert.equal(unmappedLookup, null);

  const cmpMissing = compareWithMarketBenchmark({
    benchmark: unmappedLookup,
    city: 'Muscat',
    area: 'Unknown District XYZ',
    type: 'Apartment',
    priceUSD: 250_000,
    areaSqm: 120,
  });
  assert.deepEqual(cmpMissing, {
    available: false,
    isLivePrice: false,
    city: 'Muscat',
    area: 'Unknown District XYZ',
    type: 'Apartment',
    message: NO_BENCHMARK_MESSAGE,
  });
  assert.equal(NO_BENCHMARK_MESSAGE, 'No benchmark for this area yet. Analysis based on your inputs only.');

  // 3. API integration: run-analysis + exportPDF with matched benchmark (Muscat / Al Khuwair)
  const matchedRun = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: userCookie },
    body: {
      propertyTitle: 'Al Khuwair Curated Benchmark Apt',
      city: 'Muscat',
      area: 'Al Khuwair',
      type: 'Apartment',
      areaSqm: 120,
      priceUSD: 240_000,
      rentUSD: 1_800,
      downPaymentPct: 25,
      interestRatePct: 5.5,
      operatingExpensePct: 18,
      vacancyRatePct: 5,
    },
  });
  assert.equal(matchedRun.statusCode, 200);
  assert.equal(matchedRun.data.benchmarkComparison?.available, true);
  assert.equal(matchedRun.data.benchmarkComparison?.isLivePrice, false);
  assert.equal(matchedRun.data.benchmarkComparison?.benchmarkAvgPricePerSqm, 1612);
  assert.equal(matchedRun.data.benchmarkComparison?.verdict, 'Above');
  assert.equal(
    matchedRun.data.benchmarkComparison?.source,
    'Oman MoHUP / Property Finder'
  );
  assert.equal(matchedRun.data.benchmarkComparison?.lastUpdated, BENCHMARK_SOURCE_DATE);

  const matchedPdfRes = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: userCookie },
    body: { analysisId: matchedRun.data.analysisId },
  });
  assert.equal(matchedPdfRes.statusCode, 200);
  const matchedPdfText = (matchedPdfRes.data as Buffer).toString('utf8');
  assert.ok(matchedPdfText.includes('CURATED AREA BENCHMARK COMPARISON'));
  assert.ok(matchedPdfText.includes('Oman MoHUP / Property Finder'));
  assert.ok(matchedPdfText.includes(BENCHMARK_SOURCE_DATE));
  assert.ok(matchedPdfText.includes('Above'));

  // 4. API integration: run-analysis + exportPDF with unmapped area -> NEVER invents prices
  const missingRun = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: userCookie },
    body: {
      propertyTitle: 'Unmapped Area Apt',
      city: 'Muscat',
      area: 'Unmapped District 999',
      type: 'Apartment',
      areaSqm: 120,
      priceUSD: 240_000,
      rentUSD: 1_800,
      downPaymentPct: 25,
      interestRatePct: 5.5,
      operatingExpensePct: 18,
      vacancyRatePct: 5,
    },
  });
  assert.equal(missingRun.statusCode, 200);
  assert.deepEqual(missingRun.data.benchmarkComparison, {
    available: false,
    isLivePrice: false,
    city: 'Muscat',
    area: 'Unmapped District 999',
    type: 'Apartment',
    message: 'No benchmark for this area yet. Analysis based on your inputs only.',
  });

  const missingPdfRes = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: userCookie },
    body: { analysisId: missingRun.data.analysisId },
  });
  assert.equal(missingPdfRes.statusCode, 200);
  const missingPdfText = (missingPdfRes.data as Buffer).toString('utf8');
  assert.ok(missingPdfText.includes('No benchmark for this area yet. Analysis based on your inputs only.'));

  // 5. Admin action=adminUpdateBenchmark RBAC + validation + persistence + audit log
  const unauthUpdate = await invokeApi({
    method: 'POST',
    action: 'adminUpdateBenchmark',
    body: {
      city: 'Dubai',
      area: 'Business Bay',
      type: 'Apartment',
      avgPricePerSqm: 4300,
      avgRentYield: 7.1,
      source: 'Dubai Land Department / Property Finder',
      lastUpdated: '2026-11-15',
      confidence: 'High',
    },
  });
  assert.equal(unauthUpdate.statusCode, 401);

  const nonAdminUpdate = await invokeApi({
    method: 'POST',
    action: 'adminUpdateBenchmark',
    headers: { cookie: userCookie },
    body: {
      city: 'Dubai',
      area: 'Business Bay',
      type: 'Apartment',
      avgPricePerSqm: 4300,
      avgRentYield: 7.1,
      source: 'Dubai Land Department / Property Finder',
      lastUpdated: '2026-11-15',
      confidence: 'High',
    },
  });
  assert.equal(nonAdminUpdate.statusCode, 403);

  const badInputs = [
    { city: 'Dubai', area: 'Business Bay', type: 'Apartment', avgPricePerSqm: -50, avgRentYield: 7.1, source: 'DLD', lastUpdated: '2026-11-15', confidence: 'High' },
    { city: 'Dubai', area: 'Business Bay', type: 'Apartment', avgPricePerSqm: 4300, avgRentYield: 7.1, source: '', lastUpdated: '2026-11-15', confidence: 'High' },
    { city: 'Dubai', area: 'Business Bay', type: 'Apartment', avgPricePerSqm: 4300, avgRentYield: 7.1, source: 'DLD', lastUpdated: '15-11-2026', confidence: 'High' },
    { city: 'Dubai', area: '<script>alert(1)</script>', type: 'Apartment', avgPricePerSqm: 4300, avgRentYield: 7.1, source: 'DLD', lastUpdated: '2026-11-15', confidence: 'High' },
    { city: 'Dubai', area: 'Business Bay', type: 'Apartment', avgPricePerSqm: 4300, avgRentYield: 7.1, source: 'DLD', lastUpdated: '2026-11-15', confidence: 'Ultra' },
  ];
  for (const invalidBody of badInputs) {
    const badRes = await invokeApi({
      method: 'POST',
      action: 'adminUpdateBenchmark',
      headers: { cookie: adminCookie },
      body: invalidBody,
    });
    assert.equal(badRes.statusCode, 400, `Invalid benchmark payload should return 400: ${JSON.stringify(invalidBody)}`);
  }

  const validUpdate = await invokeApi({
    method: 'POST',
    action: 'adminUpdateBenchmark',
    headers: { cookie: adminCookie },
    body: {
      city: 'Dubai',
      area: 'Business Bay',
      type: 'Apartment',
      avgPricePerSqm: 4300,
      avgRentYield: 7.1,
      source: 'Dubai Land Department / Property Finder',
      lastUpdated: '2026-11-15',
      confidence: 'High',
    },
  });
  assert.equal(validUpdate.statusCode, 200);
  assert.equal(validUpdate.data.benchmark?.avgPricePerSqm, 4300);

  // Confirm getMarketBenchmarks returns both Muscat seed and newly persisted Dubai benchmark
  const listRes = await invokeApi({
    method: 'GET',
    action: 'getMarketBenchmarks',
  });
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.data.isLivePrice, false);
  assert.ok(
    Array.isArray(listRes.data.benchmarks) &&
      listRes.data.benchmarks.some((b: any) => b.city === 'Dubai' && b.area === 'Business Bay' && b.avgPricePerSqm === 4300)
  );

  // Confirm subsequent run-analysis & PDF use the admin-updated benchmark with Source + Date
  const dubaiRun = await invokeApi({
    action: 'run-analysis',
    headers: { cookie: userCookie },
    body: {
      propertyTitle: 'Business Bay Executive Unit',
      city: 'Dubai',
      area: 'Business Bay',
      type: 'Apartment',
      areaSqm: 100,
      priceUSD: 430_000, // 4300 $/sqm -> exact In Range
      rentUSD: 2_600,
      downPaymentPct: 25,
      interestRatePct: 5.5,
      operatingExpensePct: 18,
      vacancyRatePct: 5,
    },
  });
  assert.equal(dubaiRun.statusCode, 200);
  assert.equal(dubaiRun.data.benchmarkComparison?.available, true);
  assert.equal(dubaiRun.data.benchmarkComparison?.verdict, 'In Range');
  assert.equal(dubaiRun.data.benchmarkComparison?.benchmarkAvgPricePerSqm, 4300);
  assert.equal(dubaiRun.data.benchmarkComparison?.source, 'Dubai Land Department / Property Finder');
  assert.equal(dubaiRun.data.benchmarkComparison?.lastUpdated, '2026-11-15');

  const dubaiPdf = await invokeApi({
    action: 'exportPDF',
    headers: { cookie: userCookie },
    body: { analysisId: dubaiRun.data.analysisId },
  });
  assert.equal(dubaiPdf.statusCode, 200);
  const dubaiPdfText = (dubaiPdf.data as Buffer).toString('utf8');
  assert.ok(dubaiPdfText.includes('Dubai Land Department / Property Finder'));
  assert.ok(dubaiPdfText.includes('2026-11-15'));

  // Confirm audit log entry recorded adminUpdateBenchmark
  const auditRes = await invokeApi({
    method: 'GET',
    action: 'adminGetAuditLog',
    headers: { cookie: adminCookie },
    query: { page: '1', limit: '50' },
  });
  assert.equal(auditRes.statusCode, 200);
  assert.ok(
    auditRes.data.logs.some(
      (l: any) =>
        l.action === 'adminUpdateBenchmark' &&
        l.adminEmail === adminEmail &&
        String(l.reason || l.details || '').includes('Dubai / Business Bay')
    ),
    'Audit log must record adminUpdateBenchmark changes'
  );
});

test('API resilience & CSP: /api/app?action=pricing returns 200 during Redis outage, migrates $75->$79, and vercel.json allows Profitwell/Paddle without *', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  // 1. Simulate stale Redis pricing config from schemaVersion 6 with $75 STARTER price
  mockRedisState.kv.set(
    'aqari:pricing_config:v1',
    JSON.stringify({
      schemaVersion: 6,
      launchDiscountActive: true,
      launchBadgeText: 'OLD BADGE',
      launchEndsAt: Date.now() + 86400000,
      updatedAt: Date.now() - 86400000,
      plans: {
        starter: { key: 'starter', displayName: 'STARTER', originalPrice: 129, launchPrice: 75, analysesLimit: 30, savedLimit: 30, features: [] },
      },
    })
  );

  const prevC25 = process.env.PADDLE_PRICE_ID_CREDIT_25;
  const prevC100 = process.env.PADDLE_PRICE_ID_CREDIT_100;
  const prevC500 = process.env.PADDLE_PRICE_ID_CREDIT_500;
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_test_resilience_c25';
  process.env.PADDLE_PRICE_ID_CREDIT_100 = 'pri_test_resilience_c100';
  process.env.PADDLE_PRICE_ID_CREDIT_500 = 'pri_test_resilience_c500';
  try {
    const migratedPricing = await invokeApi({ method: 'GET', action: 'pricing' });
    assert.equal(migratedPricing.statusCode, 200);
    assert.equal(migratedPricing.data.plansMap?.starter?.activePrice, 79);
    assert.equal(migratedPricing.data.plansMap?.starter?.launchPrice, 79);
    assert.equal(migratedPricing.data.plansMap?.pro?.activePrice, 199);
    assert.equal(migratedPricing.data.plansMap?.enterprise?.activePrice, 599);
    assert.equal(migratedPricing.data.availableCreditPacks?.pack_25, true);
    assert.equal(migratedPricing.data.availableCreditPacks?.pack_100, true);
    assert.equal(migratedPricing.data.availableCreditPacks?.pack_500, true);
  } finally {
    if (prevC25 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_25;
    else process.env.PADDLE_PRICE_ID_CREDIT_25 = prevC25;
    if (prevC100 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_100;
    else process.env.PADDLE_PRICE_ID_CREDIT_100 = prevC100;
    if (prevC500 === undefined) delete process.env.PADDLE_PRICE_ID_CREDIT_500;
    else process.env.PADDLE_PRICE_ID_CREDIT_500 = prevC500;
  }

  // 2. Even if Redis env vars are missing/down, ?action=pricing returns 200 (NEVER 500)
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN;
  const prevKvUrl = process.env.KV_REST_API_URL;
  const prevKvTok = process.env.KV_REST_API_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;

  try {
    const fallbackPricing = await invokeApi({ method: 'GET', action: 'pricing' });
    assert.equal(fallbackPricing.statusCode, 200);
    assert.equal(fallbackPricing.data.success, true);
    assert.equal(fallbackPricing.data.plansMap?.starter?.activePrice, 79);
    assert.equal(JSON.stringify(fallbackPricing.data).includes('pri_'), false);

    // 3. Unauthenticated ?action=me returns 401 cleanly (never 500)
    const unauthMe = await invokeApi({ method: 'GET', action: 'me' });
    assert.equal(unauthMe.statusCode, 401);

    // 4. Unauthenticated ?action=createCheckout returns 401 cleanly (never 500)
    const unauthCheckout = await invokeApi({ method: 'POST', action: 'createCheckout', body: { plan: 'starter' } });
    assert.equal(unauthCheckout.statusCode, 401);
  } finally {
    if (prevUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevTok !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevTok;
    if (prevKvUrl !== undefined) process.env.KV_REST_API_URL = prevKvUrl;
    if (prevKvTok !== undefined) process.env.KV_REST_API_TOKEN = prevKvTok;
  }

  // 5. Verify vercel.json CSP allows Profitwell/Paddle/Google without unsafe wildcard '*'
  const vercelCfg = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  const cspHeader = vercelCfg.headers?.[0]?.headers?.find((h: any) => h.key === 'Content-Security-Policy');
  assert.ok(cspHeader?.value, 'Content-Security-Policy header must exist');
  assert.ok(cspHeader.value.includes('https://public.profitwell.js'));
  assert.ok(cspHeader.value.includes('https://*.profitwell.com'));
  assert.ok(cspHeader.value.includes('https://*.paddle.com'));
  assert.ok(cspHeader.value.includes('https://cdn.paddle.com'));
  assert.ok(cspHeader.value.includes('https://accounts.google.com'));
  assert.ok(cspHeader.value.includes('https://open.er-api.com'));
  assert.equal(/\s\*\s|\s\*;/.test(cspHeader.value), false, 'CSP must never use wildcard *');

  // 6. Verify /health and /api/health rewrites + /api/app?action=health payload (booleans only, no secrets)
  assert.ok(
    vercelCfg.rewrites?.some(
      (r: any) => r.source === '/health' && r.destination === '/api/app?action=health'
    ),
    'vercel.json must rewrite /health to /api/app?action=health'
  );
  const prevPaddleKey = process.env.PADDLE_API_KEY;
  const prevPaddleClientTok = process.env.VITE_PADDLE_CLIENT_TOKEN;
  const prevPaddleEnv = process.env.PADDLE_ENVIRONMENT;
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_API_KEY = 'pdl_live_apikey_secret_must_not_leak';
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'live_token_must_not_leak';
  try {
    const healthRes = await invokeApi({ method: 'GET', action: 'health' });
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.data.status, 'ok');
    assert.equal(healthRes.data.paddleEnv, 'live');
    assert.equal(healthRes.data.hasPaddleKey, true);
    assert.equal(healthRes.data.hasClientToken, true);
    assert.equal(healthRes.data.paddleApiKeyType, 'live');
    assert.equal(healthRes.data.clientTokenPresent, true);
    assert.equal(JSON.stringify(healthRes.data).includes('pdl_live_apikey_secret_must_not_leak'), false);
    assert.equal(JSON.stringify(healthRes.data).includes('live_token_must_not_leak'), false);
  } finally {
    if (prevPaddleKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = prevPaddleKey;
    if (prevPaddleClientTok === undefined) delete process.env.VITE_PADDLE_CLIENT_TOKEN;
    else process.env.VITE_PADDLE_CLIENT_TOKEN = prevPaddleClientTok;
    if (prevPaddleEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevPaddleEnv;
  }
});

test('CORS + adminGetStats + Crash Resilience: health/adminGetStats/error responses always include exact Origin CORS headers and JSON INTERNAL code', async (t) => {
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  const prevNodeEnv = process.env.NODE_ENV;
  const adminEmail = 'cors_stats_admin@aqari.test';
  process.env.ADMIN_EMAIL = adminEmail;
  process.env.NODE_ENV = 'test';
  t.after(() => {
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  });

  // 1. /api/app?action=health from main app origin returns 200 + CORS headers
  const healthRes = await invokeApi({
    method: 'GET',
    action: 'health',
    headers: { origin: 'https://aqari-ai-rho.vercel.app' },
  });
  assert.equal(healthRes.statusCode, 200);
  assert.equal(healthRes.data.status, 'ok');
  assert.equal(healthRes.headers['Access-Control-Allow-Origin'], 'https://aqari-ai-rho.vercel.app');
  assert.equal(healthRes.headers['Access-Control-Allow-Credentials'], 'true');

  // 2. /api/app?action=adminGetStats from new Vercel admin origins gets CORS + 200 when authenticated
  const adminCookie = await createTestSessionCookie(adminEmail);
  for (const adminOrigin of [
    'https://admin-jomg638m3-aqari2.vercel.app',
    'https://admin-eight-beige-99.vercel.app',
  ]) {
    const preflight = await invokeApi({
      method: 'OPTIONS',
      action: 'adminGetStats',
      headers: { origin: adminOrigin },
    });
    assert.equal(preflight.statusCode, 200);
    assert.equal(preflight.headers['Access-Control-Allow-Origin'], adminOrigin);
    assert.equal(
      preflight.headers['Access-Control-Allow-Headers'],
      'Content-Type, Authorization, x-admin-token'
    );

    const statsRes = await invokeApi({
      method: 'GET',
      action: 'adminGetStats',
      headers: { origin: adminOrigin, cookie: adminCookie },
    });
    assert.equal(statsRes.statusCode, 200);
    assert.equal(statsRes.data.success, true);
    assert.equal(typeof statsRes.data.totalUsers, 'number');
    assert.equal(statsRes.headers['Access-Control-Allow-Origin'], adminOrigin);
    assert.equal(statsRes.headers['Access-Control-Allow-Credentials'], 'true');
  }

  // 3. Unhandled internal error still returns CORS headers + clean JSON { error: "Server error", code: "INTERNAL" }
  const errRes = await invokeApi({
    method: 'GET',
    action: '__test_unhandled_error',
    headers: { origin: 'https://admin-jomg638m3-aqari2.vercel.app' },
  });
  assert.equal(errRes.statusCode, 500);
  assert.equal(errRes.data.error, 'Server error');
  assert.equal(errRes.data.code, 'INTERNAL');
  assert.equal(errRes.headers['Access-Control-Allow-Origin'], 'https://admin-jomg638m3-aqari2.vercel.app');
  assert.equal(errRes.headers['Access-Control-Allow-Credentials'], 'true');
  assert.equal(JSON.stringify(errRes.data).includes('test_secret_leak_value'), false);
});

test('Frontend createServerCheckoutSession calls /api/app?action=createCheckout without priceId and surfaces real error details', async (t) => {
  const { createServerCheckoutSession } = await import('../src/utils/paddleClient.ts');
  const origFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = origFetch;
  });

  // 1. Happy path: exact action URL, no priceId in body, returns transactionId & checkoutUrl
  let capturedUrl = '';
  let capturedBody: any = null;
  globalThis.fetch = (async (input: any, init?: any) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body || '{}'));
    return new Response(
      JSON.stringify({
        success: true,
        provider: 'paddle',
        environment: 'production',
        purchaseType: 'plan',
        transactionId: 'txn_01livefrontcheck',
        checkoutUrl: 'https://buy.paddle.com/checkout?_ptxn=txn_01livefrontcheck',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as any;

  const session = await createServerCheckoutSession({ plan: 'starter' });
  assert.equal(capturedUrl, '/api/app?action=createCheckout');
  assert.equal(capturedBody.plan, 'starter');
  assert.equal(capturedBody.priceId, undefined);
  assert.equal(session.transactionId, 'txn_01livefrontcheck');
  assert.equal(session.checkoutUrl, 'https://buy.paddle.com/checkout?_ptxn=txn_01livefrontcheck');
  assert.equal(session.environment, 'production');

  // 2. 502 with paddleErrorCode surfaces clear diagnostic instead of generic swallow
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: false,
        error: 'Checkout unavailable, please try again',
        code: 'CHECKOUT_FAILED',
        paddleErrorCode: 'entity_not_found',
        paddleStatus: 404,
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    )) as any;

  await assert.rejects(
    () => createServerCheckoutSession({ plan: 'starter' }),
    /entity_not_found/i
  );

  // 3. 401 surfaces clear sign-in requirement
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: false,
        error: 'Authentication required for checkout',
      }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    )) as any;

  await assert.rejects(
    () => createServerCheckoutSession({ plan: 'pro' }),
    /Authentication required for checkout/i
  );
});

test('Prompt 10 — sw.js bypasses /api/ and cross-origin and never returns null inside respondWith', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const swSrc = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');

  assert.match(swSrc, /aqari-cache-v2/);
  assert.match(swSrc, /url\.origin !== self\.location\.origin \|\| url\.pathname\.startsWith\('\/api\/'\)/);
  assert.equal(swSrc.includes('return null;'), false);
  assert.match(swSrc, /new Response\(/);
});

test('Prompt 10 — Paddle key hygiene, sandbox Price ID rejection, authentication_malformed UI surfacing, and client token guard', async (t) => {
  const { cleanPaddleApiKey, validatePaddleServerCredentials, getPaddleKeyPrefixType } = await import('../lib/paddle');
  const {
    createServerCheckoutSession,
    getPaddleClient,
    classifyPaddleClientTokenPrefix,
  } = await import('../src/utils/paddleClient.ts');

  // 1. Escaped \n / Bearer / whitespace cleaned properly
  assert.equal(cleanPaddleApiKey('  "Bearer pdl_live_apikey_abc123\\n"  '), 'pdl_live_apikey_abc123');
  assert.equal(getPaddleKeyPrefixType('pdl_live_apikey_abc123'), 'pdl_live_apikey');
  assert.equal(getPaddleKeyPrefixType('live_client_123'), 'client_token_not_api_key');
  assert.equal(classifyPaddleClientTokenPrefix('pdl_live_apikey_abc'), 'api_key_not_allowed');
  assert.equal(classifyPaddleClientTokenPrefix('live_client_xyz'), 'live');

  const envKeys = [
    'PADDLE_ENVIRONMENT',
    'VITE_PADDLE_ENVIRONMENT',
    'PADDLE_API_KEY',
    'VITE_PADDLE_CLIENT_TOKEN',
    'PADDLE_CLIENT_SIDE_TOKEN',
    'PADDLE_PRICE_ID_STARTER',
  ] as const;
  const savedEnv: Record<string, string | undefined> = {};
  for (const k of envKeys) savedEnv[k] = process.env[k];
  const prevFetch = globalThis.fetch;

  t.after(() => {
    globalThis.fetch = prevFetch;
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  // 2. Reject client token or webhook secret mistakenly placed in PADDLE_API_KEY
  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.VITE_PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_API_KEY = 'live_accidentally_pasted_client_token';
  const badKeyCreds = validatePaddleServerCredentials();
  assert.equal(badKeyCreds.ok, false);
  if (!badKeyCreds.ok) {
    assert.equal(badKeyCreds.code, 'WRONG_PADDLE_API_KEY_TYPE');
    assert.equal(badKeyCreds.error, 'WRONG_PADDLE_API_KEY_TYPE');
    assert.match(String(badKeyCreds.fix), /Replace it with API Key/);
  }

  // 3. Reject Sandbox Price ID when PADDLE_ENVIRONMENT=live
  process.env.PADDLE_API_KEY = 'pdl_live_apikey_valid_for_test';
  process.env.PADDLE_PRICE_ID_STARTER = 'pri_01m7qwqceh520nd4we9pg90f8m';
  const buyerEmail = `p10_checkout_${Date.now()}@aqari.test`;
  await seedTestStoreUser(buyerEmail, { email: buyerEmail, plan: 'free' });
  const buyerCookie = await createTestSessionCookie(buyerEmail);
  t.after(async () => {
    await deleteTestUsers(buyerEmail);
  });

  const sdbxPriceRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter' },
  });
  assert.equal(sdbxPriceRes.statusCode, 400);
  assert.equal(sdbxPriceRes.data.code, 'SANDBOX_PRICE_ID');
  assert.equal(sdbxPriceRes.data.error, 'Price ID is Sandbox, need Live Price ID');

  // 4. Frontend createServerCheckoutSession surfaces authentication_malformed explicitly
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: false,
        error: 'Checkout unavailable, please try again',
        code: 'CHECKOUT_FAILED',
        paddleErrorCode: 'authentication_malformed',
        paddleStatus: 401,
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    )) as any;

  await assert.rejects(
    () => createServerCheckoutSession({ plan: 'starter' }),
    /authentication_malformed/i
  );

  // 5. Frontend getPaddleClient rejects pdl_ API key in VITE_PADDLE_CLIENT_TOKEN & rejects test_ in Live mode
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'pdl_live_apikey_secret_never_allowed';
  await assert.rejects(
    () => getPaddleClient({ environment: 'production' }),
    /secret API key prefix \(pdl_\)/i
  );

  process.env.VITE_PADDLE_CLIENT_TOKEN = 'test_sandbox_token_in_live';
  await assert.rejects(
    () => getPaddleClient({ environment: 'production' }),
    /Sandbox client token/i
  );
});

test('Prompt 10 — en-GB dates, Arabic comma/decimal parsing, Cap Rate >25% guard, My Analyses dedup & pre-2026-12-01 cleanup, and sidebar endpoints', async (t) => {
  const { formatAnalysisDateGB, parseEnglishNumber } = await import('../src/utils/formatters');

  // 1. Dates always format cleanly as DD MMM YYYY ("22 Nov 2026"), never flipped digits
  assert.equal(formatAnalysisDateGB('2026-11-22T12:00:00.000Z'), '22 Nov 2026');
  assert.equal(formatAnalysisDateGB('2026-11-20T08:30:00.000Z'), '20 Nov 2026');

  // 2. Price parser handles Latin commas & Arabic thousands/digits cleanly
  assert.equal(parseEnglishNumber('4,200,000'), 4_200_000);
  assert.equal(parseEnglishNumber('٤٬٢٠٠٬٠٠٠'), 4_200_000);

  // 3. Seed user with 7x duplicate Tribeca Loft, pre-2026-12-01 unsaved demo entries, saved pre-cutoff item, and Pro credits
  const proEmail = `p10_pro_${Date.now()}@aqari.test`;
  const preCutoffIso = '2026-11-22T12:00:00.000Z';
  const postCutoffIso = '2026-12-02T01:00:00.000Z';
  const duplicateLogs = Array.from({ length: 7 }, (_, idx) => ({
    id: `ana_dup_${idx}`,
    timestamp: postCutoffIso,
    property: 'Tribeca Cast-Iron Architectural Loft',
    city: 'New York',
    priceUSD: 4_200_000,
    capRate: 4.2,
    cashOnCash: 2.1,
    resultSummary: 'Cap 4.2% | CoC 2.1%',
  }));
  duplicateLogs.push({
    id: 'ana_old_unsaved_corrupt',
    timestamp: preCutoffIso,
    property: 'Tribeca Cast-Iron Architectural Loft',
    city: 'New York',
    priceUSD: 42_000,
    capRate: 371.45,
    cashOnCash: 900,
    resultSummary: 'Cap 371.45%',
  });

  await seedTestStoreUser(proEmail, {
    email: proEmail,
    name: 'Prompt 10 Tester',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 50,
    analyses_used: 0,
    license_start: Date.now() - 86_400_000,
    license_end: Date.now() + 29 * 86_400_000,
    status: 'active',
    analyses_log: duplicateLogs,
    saved_analyses: [
      {
        id: 'ana_saved_pre',
        property: 'Muscat Qurum Villa',
        city: 'Muscat',
        price: 520_000,
        rent: 3_600,
        capRate: 6.9,
        cashOnCash: 5.2,
        irr: 9.8,
        dscr: '1.42',
        monthlyCashflow: 650,
        date: Date.parse('2026-11-20T10:00:00.000Z'),
      },
    ],
  });
  const proCookie = await createTestSessionCookie(proEmail, 'Prompt 10 Tester');
  t.after(async () => {
    await deleteTestUsers(proEmail);
  });

  // 4. /api/app?action=me deduplicates Tribeca 7x -> 1x, removes pre-2026-12-01 unsaved corrupt entry, keeps user-saved pre-cutoff entry
  const meRes = await invokeApi({
    action: 'me',
    method: 'GET',
    headers: { cookie: proCookie },
  });
  assert.equal(meRes.statusCode, 200);
  const hist: any[] = meRes.data.analyses_history || [];
  const tribecaCount = hist.filter((h) => h.propertyTitle === 'Tribeca Cast-Iron Architectural Loft').length;
  assert.equal(tribecaCount, 1);
  assert.equal(hist.some((h) => h.id === 'ana_old_unsaved_corrupt'), false);
  assert.equal(hist.some((h) => h.id === 'ana_saved_pre'), true);

  // 5. /api/app?action=run-analysis rejects >25% Cap Rate ($42k price, $16.1k rent -> 371.45%) with 'Check inputs' and does NOT charge credits
  const badCapRes = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: proCookie },
    body: {
      propertyTitle: 'Tribeca Typo Price',
      city: 'New York',
      priceUSD: 42_000,
      rentUSD: 16_100,
      downPaymentPct: 30,
      interestRatePct: 5.5,
      operatingExpensePct: 15,
      vacancyRatePct: 5,
    },
  });
  assert.equal(badCapRes.statusCode, 400);
  assert.equal(badCapRes.data.code, 'CAP_RATE_OUT_OF_RANGE');
  assert.match(String(badCapRes.data.error), /Check inputs/i);

  const meAfterBadCap = await invokeApi({ action: 'me', method: 'GET', headers: { cookie: proCookie } });
  assert.equal(meAfterBadCap.data.analyses_left, 50);

  // 6. All sidebar tool endpoints respond with valid HTTP 200 JSON payloads (never unhandled 500)
  const sidebarCalls: Array<{ action: string; body: Record<string, any> }> = [
    { action: 'find-deals', body: { city: 'Muscat', budget: 600_000, minCapRate: 5 } },
    { action: 'get-forecast', body: { city: 'Muscat', propertyType: 'Apartment', period: '3 years' } },
    { action: 'run-due-diligence', body: { city: 'Muscat', propertyType: 'Apartment', price: 400_000, monthlyRent: 2_800, buildingAge: 5 } },
    { action: 'optimize-portfolio', body: { totalCapital: 1_500_000, cities: ['Muscat', 'Dubai'], risk: 'Medium' } },
    { action: 'ask-advisor', body: { city: 'Muscat', budget: 500_000, question: 'Compare Muscat vs Dubai net rental yields.' } },
    { action: 'scenario-compare', body: { scenarios: [{ id: 's1', label: 'A', city: 'Muscat', priceUSD: 500_000, monthlyRentUSD: 3_500 }] } },
  ];

  for (const call of sidebarCalls) {
    const res = await invokeApi({
      action: call.action,
      method: 'POST',
      headers: { cookie: proCookie },
      body: call.body,
    });
    assert.equal(res.statusCode, 200, `${call.action} expected 200, got ${res.statusCode}: ${JSON.stringify(res.data)}`);
    assert.equal(res.data.success, true);
  }
});

test('Paddle config validation returns exact MISSING_PADDLE_API_KEY, WRONG_PADDLE_API_KEY_TYPE, WRONG_CLIENT_TOKEN + fix and health diagnostic types', async (t) => {
  const { createServerCheckoutSession, getPaddleClient } = await import('../src/utils/paddleClient.ts');

  const envKeys = [
    'PADDLE_ENVIRONMENT',
    'VITE_PADDLE_ENVIRONMENT',
    'PADDLE_API_KEY',
    'VITE_PADDLE_CLIENT_TOKEN',
    'PADDLE_CLIENT_SIDE_TOKEN',
    'PADDLE_CLIENT_TOKEN',
  ] as const;
  const saved: Record<string, string | undefined> = {};
  for (const k of envKeys) saved[k] = process.env[k];
  const prevFetch = globalThis.fetch;

  const buyerEmail = `p11_cfg_${Date.now()}@aqari.test`;
  await seedTestStoreUser(buyerEmail, { email: buyerEmail, plan: 'free' });
  const buyerCookie = await createTestSessionCookie(buyerEmail);

  t.after(async () => {
    globalThis.fetch = prevFetch;
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await deleteTestUsers(buyerEmail);
  });

  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.VITE_PADDLE_ENVIRONMENT = 'live';

  // 1. Missing PADDLE_API_KEY -> createCheckout + health
  delete process.env.PADDLE_API_KEY;
  delete process.env.VITE_PADDLE_CLIENT_TOKEN;
  delete process.env.PADDLE_CLIENT_SIDE_TOKEN;
  delete process.env.PADDLE_CLIENT_TOKEN;

  const hMissing = await invokeApi({ method: 'GET', action: 'health' });
  assert.equal(hMissing.statusCode, 200);
  assert.equal(hMissing.data.paddleApiKeyType, 'missing');
  assert.equal(hMissing.data.clientTokenPresent, false);

  const coMissing = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter' },
  });
  assert.equal(coMissing.statusCode, 400);
  assert.equal(coMissing.data.error, 'MISSING_PADDLE_API_KEY');
  assert.equal(coMissing.data.fix, 'Add PADDLE_API_KEY in Vercel Production');

  // 2. Client token or wrong prefix placed in PADDLE_API_KEY -> health shows 'client_token_wrong', createCheckout shows exact fix, frontend surfaces exact fix
  for (const badKey of ['live_client_token_in_api_key', 'test_sdbx_client', 'pdl_ntfset_webhook_sec', 'pdl_live_no_apikey_tag']) {
    process.env.PADDLE_API_KEY = badKey;
    const hBad = await invokeApi({ method: 'GET', action: 'health' });
    assert.equal(hBad.data.paddleApiKeyType, 'client_token_wrong');
    assert.equal(JSON.stringify(hBad.data).includes(badKey), false);

    const coBad = await invokeApi({
      action: 'createCheckout',
      method: 'POST',
      headers: { cookie: buyerCookie },
      body: { plan: 'starter' },
    });
    assert.equal(coBad.statusCode, 400);
    assert.equal(coBad.data.error, 'WRONG_PADDLE_API_KEY_TYPE');
    assert.equal(
      coBad.data.fix,
      'PADDLE_API_KEY in Vercel is a Client Token. Replace it with API Key from Paddle > Developer Tools > API keys, starting with pdl_live_apikey_'
    );
  }

  // Frontend createServerCheckoutSession must surface exact fix text verbatim (never generic "Checkout unavailable")
  globalThis.fetch = (async (url: any, opts?: any) => {
    if (String(url).includes('/api/app?action=createCheckout')) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'WRONG_PADDLE_API_KEY_TYPE',
          code: 'WRONG_PADDLE_API_KEY_TYPE',
          fix: 'PADDLE_API_KEY in Vercel is a Client Token. Replace it with API Key from Paddle > Developer Tools > API keys, starting with pdl_live_apikey_',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as any;

  await assert.rejects(
    () => createServerCheckoutSession({ plan: 'starter' }),
    (err: any) =>
      String(err?.message || '').includes('Replace it with API Key from Paddle > Developer Tools > API keys, starting with pdl_live_apikey_') &&
      !String(err?.message || '').includes('Checkout unavailable')
  );
  globalThis.fetch = prevFetch;

  // 3. Sandbox API key prefix health check ('pdl_sandbox_apikey_' and 'pdl_sdbx_apikey_')
  process.env.PADDLE_API_KEY = 'pdl_sandbox_apikey_health_test';
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'live_ok_client_tok';
  const hSdbx = await invokeApi({ method: 'GET', action: 'health' });
  assert.equal(hSdbx.data.paddleApiKeyType, 'sandbox');
  assert.equal(hSdbx.data.clientTokenPresent, true);
  assert.equal(JSON.stringify(hSdbx.data).includes('pdl_sandbox_apikey_health_test'), false);
  assert.equal(JSON.stringify(hSdbx.data).includes('live_ok_client_tok'), false);

  // 4. API key placed in VITE_PADDLE_CLIENT_TOKEN -> WRONG_CLIENT_TOKEN + fix on both backend & frontend
  process.env.PADDLE_API_KEY = 'pdl_live_apikey_valid_server_key';
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'pdl_live_apikey_wrongly_set_in_client_token';
  const coWrongClient = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter' },
  });
  assert.equal(coWrongClient.statusCode, 400);
  assert.equal(coWrongClient.data.error, 'WRONG_CLIENT_TOKEN');
  assert.equal(
    coWrongClient.data.fix,
    'VITE_PADDLE_CLIENT_TOKEN must be Client Token from Paddle > Client-side tokens, NOT API Key'
  );

  await assert.rejects(
    () => getPaddleClient({ environment: 'production' }),
    /WRONG_CLIENT_TOKEN: VITE_PADDLE_CLIENT_TOKEN must be Client Token from Paddle > Client-side tokens, NOT API Key/
  );
});

test('DIAGNOSE authentication_malformed: createCheckout logs prefix-only server/price/client diagnostics and surfaces Server vs Client status in UI', async (t) => {
  const { createServerCheckoutSession, getPaddleClient } = await import('../src/utils/paddleClient.ts');

  const envKeys = [
    'PADDLE_ENVIRONMENT',
    'VITE_PADDLE_ENVIRONMENT',
    'PADDLE_API_KEY',
    'VITE_PADDLE_CLIENT_TOKEN',
    'PADDLE_PRICE_ID_STARTER',
  ] as const;
  const saved: Record<string, string | undefined> = {};
  for (const k of envKeys) saved[k] = process.env[k];
  const prevFetch = globalThis.fetch;

  const buyerEmail = `diag_auth_${Date.now()}@aqari.test`;
  await seedTestStoreUser(buyerEmail, { email: buyerEmail, plan: 'free' });
  const buyerCookie = await createTestSessionCookie(buyerEmail);

  t.after(async () => {
    globalThis.fetch = prevFetch;
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await deleteTestUsers(buyerEmail);
  });

  process.env.PADDLE_ENVIRONMENT = 'live';
  process.env.VITE_PADDLE_ENVIRONMENT = 'live';
  process.env.PADDLE_API_KEY = 'pdl_live_apikey_diag_secret_never_logged';
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'live_diag_client_tok_never_logged';
  process.env.PADDLE_PRICE_ID_STARTER = 'pri_01live_starter_diag_full_id';

  globalThis.fetch = (async (url: any, opts?: any) => {
    const s = String(url);
    if (s === 'https://api.paddle.com/transactions' && opts?.method === 'POST') {
      return new Response(
        JSON.stringify({
          error: {
            type: 'request_error',
            code: 'authentication_malformed',
            detail: 'Authentication header included, but incorrectly formatted.',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  const coRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter' },
  });
  assert.equal(coRes.statusCode, 502);
  assert.equal(coRes.data.code, 'CHECKOUT_FAILED');
  assert.equal(coRes.data.paddleErrorCode, 'authentication_malformed');
  assert.equal(coRes.data.paddleStatus, 401);
  assert.equal(coRes.data.diagnostics?.startsWithPdlLiveApiKey, true);
  assert.equal(coRes.data.diagnostics?.serverKeyOk, false);
  assert.equal(coRes.data.diagnostics?.serverKeyType, 'live');
  assert.equal(coRes.data.diagnostics?.clientTokenType, 'live');
  assert.equal(coRes.data.diagnostics?.priceIdPrefix, 'pri_01li');
  assert.equal(coRes.data.diagnostics?.priceIdSource, 'env');
  assert.equal(JSON.stringify(coRes.data).includes('pdl_live_apikey_diag_secret_never_logged'), false);
  assert.equal(JSON.stringify(coRes.data).includes('live_diag_client_tok_never_logged'), false);
  assert.equal(JSON.stringify(coRes.data).includes('pri_01live_starter_diag_full_id'), false);

  // Frontend surfaces exact Server key WRONG + Client token OK + price prefix diagnostics
  globalThis.fetch = (async (url: any, opts?: any) => {
    if (String(url).includes('/api/app?action=createCheckout')) {
      return new Response(JSON.stringify(coRes.data), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  await assert.rejects(
    () => createServerCheckoutSession({ plan: 'starter' }),
    (err: any) => {
      const msg = String(err?.message || '');
      return (
        msg.includes('authentication_malformed') &&
        msg.includes('Server key WRONG') &&
        msg.includes('Client token OK') &&
        msg.includes('pri_01li')
      );
    }
  );
  globalThis.fetch = prevFetch;

  // Frontend rejects invalid client token format cleanly before Paddle.Initialize
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'not_a_live_client_token';
  await assert.rejects(
    () => getPaddleClient({ environment: 'production' }),
    /Server key OK \/ Client token WRONG/
  );
});

test('Honest Benchmarks, Dynamic PRICING_CONFIG, AI/PDF Disclaimers, FAQ Truth, and Roadmap Verification', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    BENCHMARKS,
    BENCHMARK_SOURCE_NAME,
    BENCHMARK_SOURCE_DATE,
    VALUATION_DISCLAIMER,
    compareWithCityBenchmark,
  } = await import('../lib/marketBenchmarks');
  const {
    PRICING_CONFIG,
    formatDynamicFaqPricingAnswer,
    getPlanPricingSnapshot,
  } = await import('../lib/plans');
  const { validateAiAnalysisOutput } = await import('../lib/ai');
  const { calculateUnderwriting } = await import('../lib/underwriting');
  const { buildInstitutionalMemorandumBytes } = await import('../lib/pdfGenerator');

  // 1. All 10 verified cities in single-source BENCHMARKS with honest source/date
  const expectedCities = [
    'Muscat',
    'Dubai',
    'Abu Dhabi',
    'Riyadh',
    'Jeddah',
    'Doha',
    'London',
    'New York',
    'Miami',
    'Singapore',
  ];
  assert.deepEqual(
    BENCHMARKS.map((b) => b.city),
    expectedCities
  );
  for (const b of BENCHMARKS) {
    assert.equal(b.sourceName, b.source);
    assert.equal(b.sourceDate, BENCHMARK_SOURCE_DATE);
    assert.equal(b.confidence, 'Verified');
    assert.ok(/^https?:\/\//.test(b.sourceUrl));
    assert.ok(b.avgCapRate > 0);
    assert.ok(b.avgRentYield > 0);
    assert.ok(b.currency.length === 3);
  }

  // 2. GET /api/app?action=getMarketBenchmarks returns 10 cityBenchmarks + dynamic Benchmark label
  const bmRes = await invokeApi({ method: 'GET', action: 'getMarketBenchmarks' });
  assert.equal(bmRes.statusCode, 200);
  assert.equal(bmRes.data.success, true);
  assert.equal(bmRes.data.benchmarkLabel, `Benchmark - ${BENCHMARK_SOURCE_DATE}`);
  assert.equal(bmRes.data.cityBenchmarks.length, 10);

  // 3. run-analysis returns benchmark, comparison, cityBenchmarkComparison & honest disclaimer
  const anaEmail = `honest_${Date.now()}@aqari.test`;
  await seedTestStoreUser(anaEmail, {
    email: anaEmail,
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 20,
    license_end: Date.now() + 20 * 86_400_000,
    status: 'active',
  });
  const anaCookie = await createTestSessionCookie(anaEmail);
  t.after(async () => {
    await deleteTestUsers(anaEmail);
  });

  const runMapped = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: anaCookie },
    body: {
      propertyTitle: 'Al Mouj Marina Suite',
      country: 'Oman',
      city: 'Muscat',
      priceUSD: 400_000,
      rentUSD: 3_200,
      downPaymentPct: 30,
      interestRatePct: 5.5,
      operatingExpensePct: 15,
      disableLiveMarket: true,
    },
  });
  assert.equal(runMapped.statusCode, 200);
  assert.equal(runMapped.data.benchmark?.city, 'Muscat');
  assert.equal(runMapped.data.benchmark?.avgCapRate, 7.4);
  assert.equal(runMapped.data.benchmark?.date, BENCHMARK_SOURCE_DATE);
  assert.match(String(runMapped.data.comparison), /Your Cap Rate .* vs Muscat avg 7\.40%/);
  assert.equal(runMapped.data.cityBenchmarkComparison?.available, true);
  assert.match(
    String(runMapped.data.disclaimer?.valuation),
    /Investment analysis from your inputs, not an official valuation\. Benchmark source:/
  );

  // 4. Unmapped city does NOT invent a city benchmark
  const runUnmapped = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: anaCookie },
    body: {
      propertyTitle: 'Tokyo Ginza Test',
      country: 'Japan',
      city: 'Tokyo',
      priceUSD: 600_000,
      rentUSD: 3_200,
      downPaymentPct: 30,
      interestRatePct: 2.5,
      operatingExpensePct: 20,
      disableLiveMarket: true,
    },
  });
  assert.equal(runUnmapped.statusCode, 200);
  assert.equal(runUnmapped.data.benchmark, null);
  assert.equal(runUnmapped.data.cityBenchmarkComparison?.available, false);
  assert.equal(runUnmapped.data.disclaimer?.valuation, VALUATION_DISCLAIMER);

  // 5. AI validation + PDF export include city benchmark comparison and valuation disclaimer
  const uw = calculateUnderwriting({
    priceUSD: 400_000,
    rentUSD: 3_200,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });
  const muscatBench = BENCHMARKS.find((b) => b.city === 'Muscat')!;
  const aiOut = validateAiAnalysisOutput(
    JSON.stringify({
      summary: `Deal Cap Rate is ${uw.capRate}% with NOI $${uw.netOperatingIncomeUSD}. Compared to Muscat benchmark (${muscatBench.avgCapRate}% cap rate).`,
      strengths: ['Positive cashflow'],
      risks: ['Vacancy sensitivity'],
      recommendation: 'BUY',
      confidence: 'MEDIUM',
      assumptions: ['User assumptions'],
      warnings: [],
    }),
    uw,
    false,
    muscatBench
  );
  assert.equal(aiOut.ok, true);
  if (aiOut.ok) {
    assert.match(aiOut.analysis.summary, /Compared to Muscat benchmark/i);
    assert.match(
      aiOut.analysis.summary,
      /Investment analysis from your inputs, not an official valuation\. Benchmark source:/
    );
  }

  const cityCmp = compareWithCityBenchmark({
    city: 'Muscat',
    country: 'Oman',
    userCapRate: uw.capRate,
    userGrossYield: uw.grossYieldPct,
  });
  const { pdfBytes } = buildInstitutionalMemorandumBytes({
    title: 'Al Mouj Marina Suite',
    city: 'Muscat',
    country: 'Oman',
    userEmail: anaEmail,
    planDisplay: 'STARTER',
    valuationUSD: 400_000,
    monthlyRentUSD: 3_200,
    noiUSD: uw.netOperatingIncomeUSD,
    capRate: uw.capRate,
    cashOnCash: uw.cashOnCash,
    irr5Yr: uw.irr5Yr,
    dscr: uw.dscr,
    monthlyCashflowUSD: uw.monthlyCashflowUSD,
    cityBenchmarkComparison: cityCmp,
  });
  const pdfText = Buffer.from(pdfBytes).toString('utf8');
  assert.match(pdfText, /Investment analysis from your inputs, not an official valuation\./);
  assert.ok(pdfText.includes(BENCHMARK_SOURCE_DATE));

  // 6. Dynamic PRICING_CONFIG + FAQ answer updates immediately with Admin price overrides
  assert.equal(PRICING_CONFIG.starter.price, 79);
  assert.equal(PRICING_CONFIG.professional.price, 199);
  assert.equal(PRICING_CONFIG.sovereign.price, 599);

  const customPricing = {
    launchDiscountActive: true,
    launchBadgeText: 'Custom',
    launchEndsAt: Date.now() + 86_400_000,
    daysRemaining: 1,
    updatedAt: Date.now(),
    plans: [
      { key: 'free', displayName: 'FREE', originalPrice: 0, launchPrice: 0, activePrice: 0, analysesLimit: 5, savedLimit: 5, features: [] },
      { key: 'starter', displayName: 'STARTER', originalPrice: 149, launchPrice: 89, activePrice: 89, analysesLimit: 40, savedLimit: 40, features: [] },
      { key: 'pro', displayName: 'PROFESSIONAL', originalPrice: 399, launchPrice: 229, activePrice: 229, analysesLimit: 120, savedLimit: 2000, features: [] },
      { key: 'enterprise', displayName: 'SOVEREIGN', originalPrice: 1099, launchPrice: 649, activePrice: 649, analysesLimit: 350, savedLimit: 5000, features: [] },
      { key: 'institutional', displayName: 'ENTERPRISE', originalPrice: 2999, launchPrice: 1799, activePrice: 1799, analysesLimit: 0, savedLimit: 0, features: [] },
    ],
  } as any;
  const faqAnswer = formatDynamicFaqPricingAnswer(customPricing);
  assert.match(faqAnswer, /Starter \(\$89 launch \/ \$149 regular, 40 analyses\)/);
  assert.match(faqAnswer, /Professional \(\$229 launch \/ \$399 regular, 120 analyses\)/);
  assert.match(faqAnswer, /Sovereign \(\$649 launch \/ \$1,099 regular, 350 analyses\)/);
  assert.equal(getPlanPricingSnapshot(customPricing).institutional.activePrice, 1799);

  // 7. Static source scan: zero hardcoded prices / fake ticker metrics in src/, Roadmap labeled NOT YET AVAILABLE
  const srcFiles = [
    'src/App.tsx',
    'src/components/Hero.tsx',
    'src/components/MarqueeTicker.tsx',
    'src/components/TerminalDashboard.tsx',
    'src/components/PricingSection.tsx',
    'src/components/AdminDashboard.tsx',
    'src/components/LegalPages.tsx',
    'src/components/LimitModal.tsx',
    'src/constants.ts',
  ];
  for (const rel of srcFiles) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(
      /\$79|\$129|\$199|\$349|\$599|\$999|\$1,499|\$2,499|20\.8x|184\.2/.test(content),
      false,
      `Found hardcoded price or fake index literal in ${rel}`
    );
  }

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(appSrc, /Roadmap - Coming Soon/);
  assert.match(appSrc, /NOT YET AVAILABLE/);
  assert.match(appSrc, /Full Arabic Version/);
  assert.match(appSrc, /Mobile App \(iOS & Android\)/);
  assert.match(appSrc, /Broker API/);
  assert.match(appSrc, /Referral & Coupon Program/);
});

test('Monthly + Yearly One-Time Billing (30d / 360d), Enterprise Contact-Only, Upgrade Rules, Admin & FAQ/UI Parity', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const crypto = await import('node:crypto');
  const {
    PRICING_CONFIG,
    THREE_SIXTY_DAYS_MS,
    THIRTY_DAYS_MS,
    getBillingPlanTerms,
    formatDynamicFaqPricingAnswer,
  } = await import('../lib/plans');
  const { isPlaceholderPriceId, getServerPrices } = await import('../lib/paddle');

  // 1. PRICING_CONFIG + getBillingPlanTerms cover Monthly (30d) + Yearly (360d) + Enterprise noPublicPrice/noCheckout
  assert.equal(PRICING_CONFIG.starter.price, 79);
  assert.equal(PRICING_CONFIG.starter.analyses, 30);
  assert.equal(PRICING_CONFIG.starter.days, 30);
  assert.equal(PRICING_CONFIG.starter.yearly.price, 790);
  assert.equal(PRICING_CONFIG.starter.yearly.analyses, 300);
  assert.equal(PRICING_CONFIG.starter.yearly.days, 360);
  assert.equal(PRICING_CONFIG.starter.yearly.priceId, '[الصق هنا Starter Yearly pri_...]');

  assert.equal(PRICING_CONFIG.professional.price, 199);
  assert.equal(PRICING_CONFIG.professional.analyses, 100);
  assert.equal(PRICING_CONFIG.professional.days, 30);
  assert.equal(PRICING_CONFIG.professional.yearly.price, 1990);
  assert.equal(PRICING_CONFIG.professional.yearly.analyses, 1000);
  assert.equal(PRICING_CONFIG.professional.yearly.days, 360);
  assert.equal(PRICING_CONFIG.professional.yearly.priceId, '[الصق هنا Professional Yearly pri_...]');

  assert.equal(PRICING_CONFIG.sovereign.price, 599);
  assert.equal(PRICING_CONFIG.sovereign.analyses, 300);
  assert.equal(PRICING_CONFIG.sovereign.days, 30);
  assert.equal(PRICING_CONFIG.sovereign.yearly.price, 5990);
  assert.equal(PRICING_CONFIG.sovereign.yearly.analyses, 3000);
  assert.equal(PRICING_CONFIG.sovereign.yearly.days, 360);
  assert.equal(PRICING_CONFIG.sovereign.yearly.priceId, '[الصق هنا Sovereign Yearly pri_...]');

  assert.equal(PRICING_CONFIG.institutional.noPublicPrice, true);
  assert.equal(PRICING_CONFIG.institutional.noCheckout, true);
  assert.equal(isPlaceholderPriceId('[الصق هنا Starter Yearly pri_...]'), true);
  assert.equal(isPlaceholderPriceId('pri_01testyearlystarterlive'), false);

  const starterMonthlyTerms = getBillingPlanTerms('starter', 'monthly');
  assert.equal(starterMonthlyTerms.price, 79);
  assert.equal(starterMonthlyTerms.analyses, 30);
  assert.equal(starterMonthlyTerms.days, 30);

  const starterYearlyTerms = getBillingPlanTerms('starter', 'yearly');
  assert.equal(starterYearlyTerms.price, 790);
  assert.equal(starterYearlyTerms.analyses, 300);
  assert.equal(starterYearlyTerms.days, 360);

  const proYearlyTerms = getBillingPlanTerms('pro', 'yearly');
  assert.equal(proYearlyTerms.price, 1990);
  assert.equal(proYearlyTerms.analyses, 1000);
  assert.equal(proYearlyTerms.days, 360);

  const sovYearlyTerms = getBillingPlanTerms('enterprise', 'yearly');
  assert.equal(sovYearlyTerms.price, 5990);
  assert.equal(sovYearlyTerms.analyses, 3000);
  assert.equal(sovYearlyTerms.days, 360);

  // 2. Dynamic FAQ answer includes Monthly + Yearly pricing, one-time payment disclosure, and Enterprise WhatsApp/Admin contact
  const faqAnswer = formatDynamicFaqPricingAnswer();
  assert.match(faqAnswer, /One-time 30-day passes.*Starter.*79.*30 analyses/i);
  assert.match(faqAnswer, /Yearly 360-day.*Starter Yearly.*790.*300 analyses/i);
  assert.match(faqAnswer, /One-time payment, no renewal/i);
  assert.match(faqAnswer, /via WhatsApp or Admin only/i);

  // 3. GET /api/app?action=pricing exposes yearly fields, strips pri_ IDs, and marks institutional noCheckout/noPublicPrice
  const pricingRes = await invokeApi({ method: 'GET', action: 'pricing' });
  assert.equal(pricingRes.statusCode, 200);
  assert.equal(pricingRes.data.institutionalCheckoutAvailable, false);
  const pricingJsonStr = JSON.stringify(pricingRes.data);
  assert.equal(pricingJsonStr.includes('pri_'), false);
  const starterPublic = (pricingRes.data.plans || []).find((p: any) => p.key === 'starter');
  const institutionalPublic = (pricingRes.data.plans || []).find((p: any) => p.key === 'institutional');
  assert.equal(starterPublic?.yearlyPrice, 790);
  assert.equal(starterPublic?.yearlyAnalysesLimit, 300);
  assert.equal(starterPublic?.yearlyLicensingDays, 360);
  assert.equal(institutionalPublic?.noPublicPrice, true);
  assert.equal(institutionalPublic?.noCheckout, true);

  // 4. Checkout validation & purchase rules + Paddle one-time quantity:1
  const ts = Date.now();
  const buyerEmail = `yearly_buyer_${ts}@aqari.test`;
  const adminEmail = `yearly_admin_${ts}@aqari.test`;

  await seedTestStoreUser(buyerEmail, {
    email: buyerEmail,
    plan: 'free',
    analyses_total: 3,
    analyses_left: 3,
    status: 'active',
  });
  await seedTestStoreUser(adminEmail, {
    email: adminEmail,
    role: 'ADMIN',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    license_end: ts + THIRTY_DAYS_MS,
    status: 'active',
  });

  const buyerCookie = await createTestSessionCookie(buyerEmail);
  const adminCookie = await createTestSessionCookie(adminEmail);

  const prevFetch = globalThis.fetch;
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  const prevApiKey = process.env.PADDLE_API_KEY;
  const prevEnv = process.env.PADDLE_ENVIRONMENT;
  const prevViteEnv = process.env.VITE_PADDLE_ENVIRONMENT;
  const prevClientTok = process.env.VITE_PADDLE_CLIENT_TOKEN;
  const prevStarterYearly = process.env.PADDLE_PRICE_ID_STARTER_YEARLY;
  const prevProYearly = process.env.PADDLE_PRICE_ID_PRO_YEARLY;
  const prevWhSecret = process.env.PADDLE_WEBHOOK_SECRET;

  t.after(async () => {
    globalThis.fetch = prevFetch;
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    if (prevApiKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = prevApiKey;
    if (prevEnv === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = prevEnv;
    if (prevViteEnv === undefined) delete process.env.VITE_PADDLE_ENVIRONMENT;
    else process.env.VITE_PADDLE_ENVIRONMENT = prevViteEnv;
    if (prevClientTok === undefined) delete process.env.VITE_PADDLE_CLIENT_TOKEN;
    else process.env.VITE_PADDLE_CLIENT_TOKEN = prevClientTok;
    if (prevStarterYearly === undefined) delete process.env.PADDLE_PRICE_ID_STARTER_YEARLY;
    else process.env.PADDLE_PRICE_ID_STARTER_YEARLY = prevStarterYearly;
    if (prevProYearly === undefined) delete process.env.PADDLE_PRICE_ID_PRO_YEARLY;
    else process.env.PADDLE_PRICE_ID_PRO_YEARLY = prevProYearly;
    if (prevWhSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevWhSecret;
    await deleteTestUsers(buyerEmail, adminEmail);
  });

  process.env.ADMIN_EMAIL = adminEmail;
  process.env.PADDLE_ENVIRONMENT = 'production';
  process.env.VITE_PADDLE_ENVIRONMENT = 'production';
  process.env.PADDLE_API_KEY = 'pdl_live_apikey_test_yearly_server_key';
  process.env.VITE_PADDLE_CLIENT_TOKEN = 'live_test_yearly_client_token';
  delete process.env.PADDLE_PRICE_ID_STARTER_YEARLY;
  process.env.PADDLE_PRICE_ID_PRO_YEARLY = 'pri_01testyearlyprolive';
  const testWhSecret = 'pdl_ntfset_test_yearly_secret';
  process.env.PADDLE_WEBHOOK_SECRET = testWhSecret;

  // 4a. Institutional / Enterprise is strictly blocked from self-serve checkout
  const enterpriseBlocked = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'institutional', period: 'yearly' },
  });
  assert.equal(enterpriseBlocked.statusCode, 400);
  assert.equal(enterpriseBlocked.data.code, 'INVALID_PLAN');

  // 4b. Placeholder yearly priceId fails cleanly with 400 PADDLE_CONFIG_ERROR (never 500)
  const placeholderRes = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter', period: 'yearly' },
  });
  assert.equal(placeholderRes.statusCode, 400);
  assert.equal(placeholderRes.data.code, 'PADDLE_CONFIG_ERROR');

  // 4c. Configured live yearly priceId succeeds with quantity=1, period='yearly', licensingDays=360, oneTimeOnly=true
  process.env.PADDLE_PRICE_ID_STARTER_YEARLY = 'pri_01testyearlystarterlive';
  assert.equal(getServerPrices(false).yearlyPlans.starter.priceId, 'pri_01testyearlystarterlive');

  const paddlePayloads: any[] = [];
  globalThis.fetch = (async (url: any, opts?: any) => {
    if (String(url).includes('paddle.com/transactions')) {
      const sent = JSON.parse(String(opts?.body || '{}'));
      paddlePayloads.push(sent);
      return new Response(
        JSON.stringify({
          data: {
            id: `txn_yearly_${paddlePayloads.length}`,
            checkout: { url: `https://checkout.paddle.com/txn_yearly_${paddlePayloads.length}` },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return prevFetch(url, opts);
  }) as typeof fetch;

  const starterMonthlyCheckout = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter', period: 'monthly' },
  });
  assert.equal(starterMonthlyCheckout.statusCode, 200);
  assert.equal(starterMonthlyCheckout.data.period, 'monthly');
  assert.equal(starterMonthlyCheckout.data.licensingDays, 30);
  assert.equal(starterMonthlyCheckout.data.quantity, 1);
  assert.equal(starterMonthlyCheckout.data.oneTimeOnly, true);
  assert.equal(paddlePayloads[0]?.items?.[0]?.quantity, 1);

  // 5. Webhook activates Starter Monthly, then check Monthly->Monthly block vs Monthly->Yearly upgrade ALLOWED
  const sign = (body: string) => {
    const tSec = String(Math.floor(Date.now() / 1000));
    const h1 = crypto.createHmac('sha256', testWhSecret).update(`${tSec}:${body}`).digest('hex');
    return `ts=${tSec};h1=${h1}`;
  };

  const monthlyWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: `txn_m_starter_${ts}`,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: PRICING_CONFIG.starter.priceId, name: 'AQARI STARTER' }, quantity: 1 }],
      details: { totals: { total: '7900' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'starter', period: 'monthly' },
    },
  });
  const monthlyWhRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(monthlyWhBody) },
    body: monthlyWhBody,
  });
  assert.equal(monthlyWhRes.statusCode, 200);
  assert.equal(monthlyWhRes.data.plan, 'starter');
  assert.equal(monthlyWhRes.data.period, 'monthly');

  // Same tier + same period (Starter Monthly -> Starter Monthly) -> BLOCKED (400 SAME_PLAN_ACTIVE)
  const samePeriodBlock = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter', period: 'monthly' },
  });
  assert.equal(samePeriodBlock.statusCode, 400);
  assert.equal(samePeriodBlock.data.code, 'SAME_PLAN_ACTIVE');

  // Same tier Monthly -> Yearly (Starter Monthly -> Starter Yearly) -> ALLOWED!
  const upgradeToYearlySameTier = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter', period: 'yearly' },
  });
  assert.equal(upgradeToYearlySameTier.statusCode, 200);
  assert.equal(upgradeToYearlySameTier.data.period, 'yearly');
  assert.equal(upgradeToYearlySameTier.data.licensingDays, 360);
  assert.equal(upgradeToYearlySameTier.data.analysesLimit, 300);
  assert.equal(upgradeToYearlySameTier.data.oneTimeOnly, true);

  // Higher tier Monthly -> Pro Monthly -> ALLOWED!
  const upgradeToHigherTier = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'pro', period: 'monthly' },
  });
  assert.equal(upgradeToHigherTier.statusCode, 200);

  // Activate Starter Yearly via webhook -> sets 360 days + 300 analyses + period='yearly'
  const yearlyWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: `txn_y_starter_${ts}`,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01testyearlystarterlive', name: 'AQARI STARTER YEARLY' }, quantity: 1 }],
      details: { totals: { total: '79000' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, plan: 'starter', period: 'yearly' },
    },
  });
  const yearlyWhRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': sign(yearlyWhBody) },
    body: yearlyWhBody,
  });
  assert.equal(yearlyWhRes.statusCode, 200);
  assert.equal(yearlyWhRes.data.plan, 'starter');
  assert.equal(yearlyWhRes.data.period, 'yearly');
  const yearlyExpiryMs = Date.parse(String(yearlyWhRes.data.expiry_date));
  assert.ok(yearlyExpiryMs > Date.now() + 350 * 86_400_000, 'Yearly webhook must set ~360 day expiry');
  assert.ok(yearlyExpiryMs <= Date.now() + THREE_SIXTY_DAYS_MS + 120_000);

  const meAfterYearly = await invokeApi({
    action: 'me',
    method: 'GET',
    headers: { cookie: buyerCookie },
  });
  assert.equal(meAfterYearly.statusCode, 200);
  assert.equal(meAfterYearly.data.period, 'yearly');
  assert.equal(meAfterYearly.data.user.period, 'yearly');
  assert.equal(meAfterYearly.data.license.period, 'yearly');
  assert.equal(meAfterYearly.data.license.analysesLeft, 300);
  assert.equal(meAfterYearly.data.license.analysesLimit, 300);
  assert.equal(meAfterYearly.data.license.daysTotal, 360);

  // Same tier Yearly -> Yearly -> BLOCKED
  const sameYearlyBlock = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter', period: 'yearly' },
  });
  assert.equal(sameYearlyBlock.statusCode, 400);
  assert.equal(sameYearlyBlock.data.code, 'SAME_PLAN_ACTIVE');

  // Downgrade Yearly -> Monthly of same tier -> BLOCKED
  const downgradePeriodBlock = await invokeApi({
    action: 'createCheckout',
    method: 'POST',
    headers: { cookie: buyerCookie },
    body: { plan: 'starter', period: 'monthly' },
  });
  assert.equal(downgradePeriodBlock.statusCode, 400);
  assert.equal(downgradePeriodBlock.data.code, 'SAME_PLAN_ACTIVE');

  // 6. Admin search/detail & adminActivatePlan yearly support (plan, period, analysesLeft, expiryDate)
  const adminActivateYearly = await invokeApi({
    method: 'POST',
    action: 'adminActivatePlan',
    headers: { cookie: adminCookie },
    body: { email: buyerEmail, plan: 'PROFESSIONAL', period: 'yearly', reason: 'Yearly wire upgrade' },
  });
  assert.equal(adminActivateYearly.statusCode, 200);
  assert.equal(adminActivateYearly.data.plan, 'PROFESSIONAL');
  assert.equal(adminActivateYearly.data.period, 'yearly');
  assert.equal(adminActivateYearly.data.totalAnalyses, 1000);
  assert.ok(Date.parse(String(adminActivateYearly.data.planExpiresAt)) > Date.now() + 350 * 86_400_000);

  const searchRes = await invokeApi({
    method: 'GET',
    action: 'adminSearchUsers',
    headers: { cookie: adminCookie },
    query: { query: buyerEmail, filter: 'all', page: '1' },
  });
  assert.equal(searchRes.statusCode, 200);
  assert.equal(searchRes.data.users.length, 1);
  assert.equal(searchRes.data.users[0].plan, 'PROFESSIONAL');
  assert.equal(searchRes.data.users[0].period, 'yearly');
  assert.equal(searchRes.data.users[0].analysesLeft, 1000);
  assert.ok(searchRes.data.users[0].expiryDate);

  const detailRes = await invokeApi({
    method: 'GET',
    action: 'adminGetUser',
    headers: { cookie: adminCookie },
    query: { email: buyerEmail },
  });
  assert.equal(detailRes.statusCode, 200);
  assert.equal(detailRes.data.user.period, 'yearly');
  assert.equal(detailRes.data.user.analysesLeft, 1000);
  assert.ok(detailRes.data.user.expiryDate);

  // 7. Frontend components parity & security scan
  const pricingSrc = fs.readFileSync(path.resolve('src/components/PricingSection.tsx'), 'utf8');
  const adminSrc = fs.readFileSync(path.resolve('src/components/AdminDashboard.tsx'), 'utf8');
  assert.match(pricingSrc, /Contact via WhatsApp \/ Admin/);
  assert.match(pricingSrc, /One-time payment, no renewal/);
  assert.match(pricingSrc, /Save 2 months/);
  assert.match(pricingSrc, /Monthly \(30d\)/);
  assert.match(pricingSrc, /Yearly \(360d\)/);
  assert.equal(/pri_/.test(pricingSrc), false, 'PricingSection must never expose Paddle price IDs');
  assert.match(adminSrc, /activatePeriodChoice/);
  assert.match(adminSrc, /Period/);
});

test('67. Free plan full taste: 3 analyses quota unchanged, full metrics + AI/Benchmark + Save + 1-page "AQARI - Free Preview" PDF + paid Excel/Sensitivity gates', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { PRICING_CONFIG, PLANS } = await import('../lib/plans');
  const { setAiTestGenerator, clearAiTestCache } = await import('../lib/ai');
  const ts = Date.now();
  const freeEmail = `free.taste.${ts}@aqari-test.com`;
  const starterEmail = `starter.taste.${ts}@aqari-test.com`;

  await deleteTestUsers(freeEmail, starterEmail);
  await seedTestStoreUser(freeEmail, {
    email: freeEmail,
    name: 'Free Taste Investor',
    plan: 'free',
    analyses_total: 3,
    analyses_left: 3,
    analyses_used: 0,
    status: 'active',
  });
  await seedTestStoreUser(starterEmail, {
    email: starterEmail,
    name: 'Starter Taste Investor',
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 30,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  const freeCookie = await createTestSessionCookie(freeEmail, 'Free Taste Investor');
  const starterCookie = await createTestSessionCookie(starterEmail, 'Starter Taste Investor');

  t.after(async () => {
    setAiTestGenerator(null);
    clearAiTestCache();
    await deleteTestUsers(freeEmail, starterEmail);
  });

  const sampleDeal = {
    propertyTitle: 'Muscat Qurum Boutique Residence',
    country: 'Oman',
    city: 'Muscat',
    priceUSD: 400_000,
    rentUSD: 2_800,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
    vacancyRatePct: 5,
  };
  const expected = calculateUnderwriting(sampleDeal);

  setAiTestGenerator(async () =>
    JSON.stringify({
      summary: `Compared to Muscat benchmark, Cap Rate ${expected.capRate?.toFixed(2)}% shows steady income yield. Investment analysis from your inputs, not an official valuation.`,
      strengths: ['Healthy DSCR above 1.25x'],
      risks: ['Monitor interest rate resets'],
      recommendation: 'PROCEED',
      confidence: 'MEDIUM',
      assumptions: expected.assumptions,
      warnings: [],
    })
  );

  // 1. Free plan stays strictly 3 analyses total
  assert.equal(PRICING_CONFIG.free.analyses, 3);
  assert.equal(PLANS.free.analysesLimit, 3);

  // 2. First Free run-analysis returns FULL metrics (NOI, Cap Rate, Cash Flow, DSCR, 5Y IRR) + AI + Benchmark, while Sensitivity stays null
  const freeRun1 = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { ...sampleDeal, disableLiveMarket: true },
  });
  assert.equal(freeRun1.statusCode, 200);
  assert.equal(freeRun1.data.analyses_left, 2);
  assert.equal(freeRun1.data.result.netOperatingIncomeUSD, expected.netOperatingIncomeUSD);
  assert.equal(freeRun1.data.result.capRate, expected.capRate);
  assert.equal(freeRun1.data.result.monthlyCashflowUSD, expected.monthlyCashflowUSD);
  assert.equal(freeRun1.data.result.annualCashflowUSD, expected.annualCashflowUSD);
  assert.equal(freeRun1.data.result.dscr, expected.dscr);
  assert.equal(freeRun1.data.result.irr5Yr, expected.irr5Yr);
  assert.equal(freeRun1.data.result.sensitivity, null, 'Sensitivity matrix must remain gated on Free');
  assert.ok(freeRun1.data.aiAnalysis?.summary?.length > 10, 'Free must receive short AI summary');
  assert.ok(freeRun1.data.cityBenchmarkComparison?.available, 'Free must receive City Benchmark comparison');
  const freeAnalysisId = String(freeRun1.data.analysisId || '');
  assert.ok(freeAnalysisId.startsWith('ana_'));

  // 3. Free Save to My Analyses works (up to 3)
  const freeSave = await invokeApi({
    action: 'save-to-portfolio',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: {
      analysis: {
        id: `saved_${ts}`,
        property: sampleDeal.propertyTitle,
        city: 'Muscat',
        price: sampleDeal.priceUSD,
        rent: sampleDeal.rentUSD,
        noi: expected.netOperatingIncomeUSD,
        capRate: expected.capRate,
        cashOnCash: expected.cashOnCash,
        irr: expected.irr5Yr,
        dscr: expected.dscr,
        monthlyCashflow: expected.monthlyCashflowUSD,
      },
    },
  });
  assert.equal(freeSave.statusCode, 200);
  assert.equal(freeSave.data.saved_count, 1);

  // 4. Free PDF is strictly 1-page Free Preview with "AQARI - Free Preview" watermark
  const freePdfRes = await invokeApi({
    action: 'exportPDF',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { analysisId: freeAnalysisId },
  });
  assert.equal(freePdfRes.statusCode, 200);
  const freePdfText = Buffer.from(freePdfRes.data).toString('utf8');
  assert.ok(freePdfText.startsWith('%PDF-1.4'));
  assert.ok(freePdfText.includes('/Count 1 >>'), `Free PDF must be strictly 1 page (/Count 1), got: ${freePdfText.slice(0, 600)}`);
  assert.ok(freePdfText.includes('AQARI - Free Preview'), 'Free PDF must include "AQARI - Free Preview" watermark');
  assert.ok(freePdfText.includes('Upgrade to remove watermark'), 'Free PDF must prompt upgrade to remove watermark');

  // 5. Free Excel export is blocked (403 FEATURE_LOCKED)
  const freeExcelRes = await invokeApi({
    action: 'export',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: {
      format: 'excel',
      propertyTitle: sampleDeal.propertyTitle,
      city: 'Muscat',
      priceUSD: sampleDeal.priceUSD,
    },
  });
  assert.equal(freeExcelRes.statusCode, 403);
  assert.equal(freeExcelRes.data.code, 'FEATURE_LOCKED');

  // 6. Exhaust remaining 2 free analyses -> 4th is locked (no quota increase)
  const freeRun2 = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { ...sampleDeal, disableLiveMarket: true },
  });
  assert.equal(freeRun2.statusCode, 200);
  assert.equal(freeRun2.data.analyses_left, 1);

  const freeRun3 = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { ...sampleDeal, disableLiveMarket: true },
  });
  assert.equal(freeRun3.statusCode, 200);
  assert.equal(freeRun3.data.analyses_left, 0);

  const freeRun4 = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { ...sampleDeal, disableLiveMarket: true },
  });
  assert.equal(freeRun4.statusCode, 403);
  assert.equal(freeRun4.data.locked, true);

  // 7. Starter unlocks multi-page unwatermarked PDF, Excel export, and Sensitivity
  const starterRun = await invokeApi({
    action: 'run-analysis',
    method: 'POST',
    headers: { cookie: starterCookie },
    body: { ...sampleDeal, disableLiveMarket: true },
  });
  assert.equal(starterRun.statusCode, 200);
  assert.ok(Array.isArray(starterRun.data.result.sensitivity) && starterRun.data.result.sensitivity.length === 3);

  const starterPdfRes = await invokeApi({
    action: 'exportPDF',
    method: 'POST',
    headers: { cookie: starterCookie },
    body: { analysisId: starterRun.data.analysisId },
  });
  assert.equal(starterPdfRes.statusCode, 200);
  const starterPdfText = Buffer.from(starterPdfRes.data).toString('utf8');
  assert.ok(!starterPdfText.includes('AQARI - Free Preview'), 'Paid PDF must NOT contain Free Preview watermark');
  assert.ok(!starterPdfText.includes('/Count 1 >>'), 'Paid PDF must be multi-page (>= 2 pages)');

  const starterExcelRes = await invokeApi({
    action: 'export',
    method: 'POST',
    headers: { cookie: starterCookie },
    body: {
      format: 'excel',
      propertyTitle: sampleDeal.propertyTitle,
      city: 'Muscat',
      priceUSD: sampleDeal.priceUSD,
    },
  });
  assert.equal(starterExcelRes.statusCode, 200);
  assert.equal(starterExcelRes.data.format, 'excel');
  assert.ok(String(starterExcelRes.data.csvContent).includes('Purchase Price (USD)'));

  // 8. Pricing Free card + Terminal UI parity checks
  const pricingSrc = fs.readFileSync(path.resolve('src/components/PricingSection.tsx'), 'utf8');
  const terminalSrc = fs.readFileSync(path.resolve('src/components/TerminalDashboard.tsx'), 'utf8');
  assert.ok(pricingSrc.includes('Upgrade to remove watermark'), 'Pricing Free card must have CTA "Upgrade to remove watermark"');
  assert.ok(PLANS.free.features.some((f) => f.includes('NOI, Cap Rate, Cash Flow, DSCR, 5-Year IRR')));
  assert.ok(PLANS.free.features.some((f) => f.includes('Save to My Analyses')));
  assert.ok(PLANS.free.features.some((f) => f.includes('1-page Free Preview')));
  assert.ok(terminalSrc.includes('EXPORT 1-PAGE FREE PREVIEW PDF'), 'Terminal must show 1-page Free Preview PDF label for Free');
  assert.ok(terminalSrc.includes('EXPORT EXCEL MODEL (.CSV)'), 'Terminal must expose Excel export for paid tiers');
});

test('68. Prompt 6 Homepage & Gating: 16 requirements (Sidebar Nav, Expiry Lock, Simulator Limits 1/2/3/4/5, 10 FEATURES, Extra Pieces, 6h News, Dynamic Macro, Dual Benchmarks, Security/UI cleanup)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    SIMULATOR_OPEN_LIMITS,
    FEATURES,
    EXTRA_CREDIT_PACKS,
    isUserPlanExpiredLocked,
    getUserExtraPiecesBalance,
    computeLicenseStatus,
  } = await import('../lib/plans');
  const { NEWS_CACHE_MS, MAX_NEWS_ITEMS } = await import('../lib/marketNews');

  // 1. Simulator open limits: 1 / 2 / 3 / 4 / 5
  assert.equal(SIMULATOR_OPEN_LIMITS.free, 1);
  assert.equal(SIMULATOR_OPEN_LIMITS.starter, 2);
  assert.equal(SIMULATOR_OPEN_LIMITS.pro, 3);
  assert.equal(SIMULATOR_OPEN_LIMITS.enterprise, 4);
  assert.equal(SIMULATOR_OPEN_LIMITS.institutional, 5);

  // 2. All 10 real FEATURES + Pieces terminology
  assert.equal(FEATURES.length, 10);
  assert.equal(EXTRA_CREDIT_PACKS.length, 3);
  assert.ok(EXTRA_CREDIT_PACKS.every((p) => p.label.includes('Pieces')));
  const freeLicense = computeLicenseStatus({ plan: 'free', analysesLeft: 3 });
  assert.ok(freeLicense.sidebarText.includes('3 Pieces left'));

  // 3. Plan expiry lock logic + standalone Extra Pieces bypass
  const expiredNoExtras = {
    plan: 'starter',
    subscriptionStatus: 'expired',
    subscriptionEndsAt: Date.now() - 86_400_000,
    creditsBalance: 0,
  };
  assert.equal(isUserPlanExpiredLocked(expiredNoExtras), true);

  const expiredWithExtras = {
    plan: 'starter',
    subscriptionStatus: 'expired',
    subscriptionEndsAt: Date.now() - 86_400_000,
    creditsBalance: 25,
  };
  assert.equal(isUserPlanExpiredLocked(expiredWithExtras), false);
  assert.equal(getUserExtraPiecesBalance(expiredWithExtras), 25);
  assert.equal(isUserPlanExpiredLocked({ plan: 'free', creditsBalance: 0 }), false);

  // 4. Real Estate News 6-hour cache & 12-item max
  assert.equal(NEWS_CACHE_MS, 6 * 60 * 60 * 1000);
  assert.equal(MAX_NEWS_ITEMS, 12);

  // 5. Verify source files satisfy Prompt 6 UI, security & honesty requirements
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const navSrc = fs.readFileSync(path.resolve('src/components/Navbar.tsx'), 'utf8');
  const heroSrc = fs.readFileSync(path.resolve('src/components/Hero.tsx'), 'utf8');
  const portfolioSrc = fs.readFileSync(path.resolve('src/components/PortfolioSummary.tsx'), 'utf8');
  const matrixSrc = fs.readFileSync(path.resolve('src/components/CrossBorderMatrix.tsx'), 'utf8');
  const simSrc = fs.readFileSync(path.resolve('src/components/YieldSimulator.tsx'), 'utf8');
  const pricingSrc = fs.readFileSync(path.resolve('src/components/PricingSection.tsx'), 'utf8');

  // Distrust string removed from homepage/app/footer
  assert.equal(appSrc.includes('AI-assisted estimate, not financial advice'), false);
  assert.ok(appSrc.includes('Based on verified benchmarks + your inputs. Full methodology in Terms.'));

  // AdminModal & AnnouncementBanner & forget-device button removed from main app
  assert.equal(appSrc.includes('<AdminModal'), false);
  assert.equal(appSrc.includes('<AnnouncementBanner'), false);
  assert.equal(navSrc.includes('Terminal Admin Config'), false);
  assert.equal(navSrc.includes('Sign out and forget this device'), false);

  // Sticky sidebar nav has all 7 section anchors
  for (const href of ['#properties', '#yield-simulator', '#matrix', '#portfolio', '#pricing', '#news', '#faq']) {
    assert.ok(navSrc.includes(href), `Navbar must link to ${href}`);
  }

  // Hero has Install App CTA button & dynamic macro feed without hardcoded 184.2
  assert.ok(heroSrc.includes('PWAInstallButton'));
  assert.equal(heroSrc.includes('184.2'), false);
  assert.ok(heroSrc.includes('Last synced:'));

  // Dual Dubai + London benchmarks present in App.tsx (Sample - Not real investment advice removed per Prompt 8 cleanup)
  assert.ok(appSrc.includes('Sample - Dubai Benchmark'));
  assert.ok(appSrc.includes('Sample - London Benchmark'));
  assert.equal(appSrc.includes('Sample - Not real investment advice'), false);

  // PortfolioSummary uses Benchmark attribution and removes [DEMO] & fake numbers
  assert.equal(portfolioSrc.includes('[DEMO]'), false);
  assert.equal(portfolioSrc.includes('1612'), false);
  assert.ok(portfolioSrc.includes('Benchmark -'));

  // CrossBorderMatrix enforces 2-city lock when free/signed-out/expired & YieldSimulator enforces persisted limits
  assert.ok(matrixSrc.includes('Upgrade to unlock all markets'));
  assert.ok(simSrc.includes('Simulator limit reached for your plan - Upgrade or buy Extra Pieces'));
  assert.ok(simSrc.includes('Plan expired - Renew to continue'));

  // Standalone Extra Pieces enabled in PricingSection
  assert.ok(pricingSrc.includes('openPaddleCreditPackCheckout'));
  assert.equal(pricingSrc.includes('Coming Soon'), false);
});

test('69. Prompt 7 Analysis page: cleanups, subtle EN/AR footer, 9-city Deal Finder, and plan feature parity across Free/Starter/Pro/Sovereign', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { setAiTestGenerator, clearAiTestCache } = await import('../lib/ai');
  const { findCityBenchmark } = await import('../lib/marketBenchmarks');
  const ts = Date.now();
  const freeEmail = `p7_free_${ts}@example.com`;
  const starterEmail = `p7_starter_${ts}@example.com`;
  const proEmail = `p7_pro_${ts}@example.com`;
  const sovEmail = `p7_sov_${ts}@example.com`;

  await seedTestStoreUser(freeEmail, {
    email: freeEmail,
    name: 'P7 Free User',
    plan: 'free',
    analyses_total: 3,
    analyses_left: 3,
    analyses_used: 0,
    status: 'active',
  });
  await seedTestStoreUser(starterEmail, {
    email: starterEmail,
    name: 'P7 Starter User',
    plan: 'starter',
    analyses_total: 30,
    analyses_left: 30,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(proEmail, {
    email: proEmail,
    name: 'P7 Pro User',
    plan: 'pro',
    analyses_total: 100,
    analyses_left: 100,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(sovEmail, {
    email: sovEmail,
    name: 'P7 Sovereign User',
    plan: 'enterprise',
    analyses_total: 300,
    analyses_left: 300,
    analyses_used: 0,
    license_start: Date.now() - 1000,
    license_end: Date.now() + 30 * 86_400_000,
    status: 'active',
  });

  const freeCookie = await createTestSessionCookie(freeEmail, 'P7 Free User');
  const starterCookie = await createTestSessionCookie(starterEmail, 'P7 Starter User');
  const proCookie = await createTestSessionCookie(proEmail, 'P7 Pro User');
  const sovCookie = await createTestSessionCookie(sovEmail, 'P7 Sovereign User');

  t.after(async () => {
    setAiTestGenerator(null);
    clearAiTestCache();
    await deleteTestUsers(freeEmail, starterEmail, proEmail, sovEmail);
  });

  setAiTestGenerator(async () =>
    JSON.stringify({
      summary: 'Compared to city benchmark, asset income profile aligns with current assumptions. Investment analysis from your inputs, not an official valuation.',
      strengths: ['DSCR coverage above 1.25x'],
      risks: ['Validate local HOA & tax updates'],
      recommendation: 'PROCEED',
      confidence: 'MEDIUM',
      assumptions: ['User supplied base assumptions'],
      warnings: [],
    })
  );

  // 1. AI Deal Finder works on Free (5 deals) & works for ALL 9 BENCHMARKS cities on paid
  const freeLondonDf = await invokeApi({
    action: 'find-deals',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { city: 'London', budget: 900000, minCapRate: 4, propertyType: 'Apartment', risk: 'Medium' },
  });
  assert.equal(freeLondonDf.statusCode, 200);
  assert.equal(freeLondonDf.data.city, 'London');
  assert.equal(freeLondonDf.data.deals.length, 5, 'Free Deal Finder should return 5 ranked benchmark deals');
  assert.equal(freeLondonDf.data.currency, findCityBenchmark('London')!.currency);
  assert.equal(freeLondonDf.data.avgCapRate, findCityBenchmark('London')!.avgCapRate);

  const proFindAllBenchCities = [
    'Muscat',
    'Dubai',
    'Abu Dhabi',
    'Riyadh',
    'Jeddah',
    'Doha',
    'London',
    'New York',
    'Miami',
    'Singapore',
  ];
  for (const benchCity of proFindAllBenchCities) {
    const dfRes = await invokeApi({
      action: 'find-deals',
      method: 'POST',
      headers: { cookie: proCookie },
      body: { city: benchCity, budget: 800000, minCapRate: 4.5, propertyType: 'All', risk: 'Medium' },
    });
    assert.equal(dfRes.statusCode, 200, `Deal Finder must succeed for benchmark city ${benchCity}`);
    assert.equal(dfRes.data.city, benchCity);
    assert.equal(dfRes.data.deals.length, 5, `${benchCity} must return 5 ranked deals`);
    const bench = findCityBenchmark(benchCity)!;
    assert.equal(dfRes.data.avgCapRate, bench.avgCapRate);
    assert.equal(dfRes.data.avgRentYield, bench.avgRentYield);
    assert.equal(dfRes.data.currency, bench.currency);
    assert.ok(String(dfRes.data.disclaimer || '').includes('NOT LIVE MLS'));
  }

  // 2. Plan capability parity checks (Free vs Starter vs Pro vs Sovereign)
  const baseDeal = {
    propertyTitle: 'Dubai Business Bay Tower Unit',
    country: 'UAE',
    city: 'Dubai',
    priceUSD: 600_000,
    rentUSD: 4_500,
    downPaymentPct: 30,
    interestRatePct: 5.0,
    operatingExpensePct: 16,
    vacancyRatePct: 5,
    disableLiveMarket: true,
  };

  // Free Monte Carlo & Forecast & Excel blocked
  const freeMc = await invokeApi({
    action: 'monte-carlo',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: baseDeal,
  });
  assert.equal(freeMc.statusCode, 403);

  const freeFc = await invokeApi({
    action: 'get-forecast',
    method: 'POST',
    headers: { cookie: freeCookie },
    body: { city: 'Dubai', propertyType: 'Apartment', period: '12 months' },
  });
  assert.equal(freeFc.statusCode, 403);

  // Starter unlocks Monte Carlo (1000 cycles), Forecast 12M, Sensitivity, Excel, Portfolio
  const starterMc = await invokeApi({
    action: 'monte-carlo',
    method: 'POST',
    headers: { cookie: starterCookie },
    body: baseDeal,
  });
  assert.equal(starterMc.statusCode, 200);
  assert.equal(starterMc.data.monteCarlo.cycles, 1000);

  const starterFc = await invokeApi({
    action: 'get-forecast',
    method: 'POST',
    headers: { cookie: starterCookie },
    body: { city: 'Dubai', propertyType: 'Apartment', period: '12 months' },
  });
  assert.equal(starterFc.statusCode, 200);

  const starterDD = await invokeApi({
    action: 'run-due-diligence',
    method: 'POST',
    headers: { cookie: starterCookie },
    body: { city: 'Dubai', price: 600_000, monthlyRent: 4_500, propertyType: 'Apartment', ownershipType: 'Freehold', buildingAge: 5 },
  });
  assert.equal(starterDD.statusCode, 403, 'Due Diligence requires Professional+');

  // Pro unlocks Monte Carlo 5000, Due Diligence, Optimizer, Advisor
  const proMc = await invokeApi({
    action: 'monte-carlo',
    method: 'POST',
    headers: { cookie: proCookie },
    body: baseDeal,
  });
  assert.equal(proMc.statusCode, 200);
  assert.equal(proMc.data.monteCarlo.cycles, 5000);

  const proAdv = await invokeApi({
    action: 'ask-advisor',
    method: 'POST',
    headers: { cookie: proCookie },
    body: { question: 'Muscat vs Dubai yield?', city: 'Dubai', budget: 600_000 },
  });
  assert.equal(proAdv.statusCode, 200);

  // Sovereign unlocks 10,000 Monte Carlo cycles
  const sovMc = await invokeApi({
    action: 'monte-carlo',
    method: 'POST',
    headers: { cookie: sovCookie },
    body: baseDeal,
  });
  assert.equal(sovMc.statusCode, 200);
  assert.equal(sovMc.data.monteCarlo.cycles, 10000);

  // 3. Static verification of Analysis page UI (TerminalDashboard & feature tabs)
  const tdSrc = fs.readFileSync(path.resolve('src/components/TerminalDashboard.tsx'), 'utf8');
  const studioSrc = fs.readFileSync(path.resolve('src/components/features/PropertyStudioTab.tsx'), 'utf8');
  const fileSrc = fs.readFileSync(path.resolve('src/components/features/AnalyzeFromFileTab.tsx'), 'utf8');
  const docDdSrc = fs.readFileSync(path.resolve('src/components/features/DocumentDueDiligencePanel.tsx'), 'utf8');

  // Deletions verified
  assert.equal(tdSrc.includes('<DropdownMenu'), false, 'Top header DropdownMenu must be removed');
  assert.equal(tdSrc.includes('You locked Launch Price'), false, 'Launch Price banner must be removed from Analysis page');

  // Asset count fixed 7 -> 6
  assert.ok(tdSrc.includes('6 Prime Global Assets'));
  assert.equal(tdSrc.includes('7 Prime Global Assets'), false);
  assert.ok(tdSrc.includes('lg:grid-cols-6'));
  assert.equal(tdSrc.includes('lg:grid-cols-7'), false);

  // Subtle grey EN + AR disclaimer footer present across result views & references Terms
  assert.ok(tdSrc.includes('Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in'));
  assert.ok(tdSrc.includes('تقدير مدعوم بمعايير موثّقة + مدخلاتك. تحقق من الإيجارات والقوانين من مصادر محلية قبل الاستثمار.'));
  assert.ok(fileSrc.includes('Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in'));
  assert.ok(docDdSrc.includes('Based on verified benchmarks + your inputs. Verify rents, laws with local sources before investing. Full methodology in'));

  // Deal Finder copy & 9 Benchmark Cities wording
  assert.ok(tdSrc.includes('Benchmark Cities'));
  assert.ok(tdSrc.includes('Pieces Remaining:'));
  assert.ok(tdSrc.includes('FIND DEALS (-1 Piece)'));
  assert.equal(tdSrc.includes('2 SAMPLE DEALS'), false);
  assert.equal(tdSrc.includes('Free tier returns 2 preview deals'), false);

  // Plan locks explicit copy
  assert.ok(tdSrc.includes('Upgrade to Starter to unlock'));
  assert.ok(tdSrc.includes('Upgrade to Professional to unlock'));
  assert.ok(tdSrc.includes('Upgrade to Sovereign to unlock'));
  assert.ok(studioSrc.includes('Upgrade to Professional to unlock'));
});

test('70. Prompt 8 FINAL: email fallback auth, timing-safe admin code gate + lockout, qty=1 & duplicate_refund_needed webhook, extra pieces coming soon, maintenance & cleanups', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const crypto = await import('node:crypto');
  const { signEmailLoginToken } = await import('../api/app');
  const { clearRateLimitKey } = await import('../lib/serverStore');

  const ts = Date.now();
  const userEmail = `p8_user_${ts}@example.com`;
  const dupEmail = `p8_dup_${ts}@example.com`;
  const testCode = 'AQARI-TEST-ADMIN-CODE-99';
  const testAdminToken = 'AQARI-TEST-ADMIN-TOK-99';
  const testWhSecret = 'pdl_ntfset_test_prompt8_secret';

  const prevEnv = {
    ADMIN_CODE: process.env.ADMIN_CODE,
    ADMIN_TOKEN: process.env.ADMIN_TOKEN,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    PADDLE_WEBHOOK_SECRET: process.env.PADDLE_WEBHOOK_SECRET,
    PADDLE_ENVIRONMENT: process.env.PADDLE_ENVIRONMENT,
    PADDLE_API_KEY: process.env.PADDLE_API_KEY,
    PADDLE_CLIENT_SIDE_TOKEN: process.env.PADDLE_CLIENT_SIDE_TOKEN,
    PADDLE_PRICE_ID_CREDIT_25: process.env.PADDLE_PRICE_ID_CREDIT_25,
    PADDLE_PRICE_ID_CREDIT_100: process.env.PADDLE_PRICE_ID_CREDIT_100,
    PADDLE_PRICE_ID_CREDIT_500: process.env.PADDLE_PRICE_ID_CREDIT_500,
    VITE_PADDLE_CREDIT_25: process.env.VITE_PADDLE_CREDIT_25,
    NEXT_PUBLIC_PADDLE_CREDIT_25_PRICE: process.env.NEXT_PUBLIC_PADDLE_CREDIT_25_PRICE,
  };

  t.after(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await clearRateLimitKey('admin_login_fail:203.0.113.88');
    await clearRateLimitKey('admin_login_fail:127.0.0.1');
    await clearRateLimitKey('admin_login_fail:unknown');
    await deleteTestUsers(userEmail, dupEmail, 'admin@aqari.local');
  });

  const extractCookie = (resHeaders: Record<string, any>): string => {
    const raw = resHeaders['Set-Cookie'] || resHeaders['set-cookie'] || '';
    const arr = Array.isArray(raw) ? raw : [String(raw)];
    return arr
      .map((c) => String(c).split(';')[0])
      .filter((c) => c.includes('='))
      .join('; ');
  };

  // 1. Missing ADMIN_CODE yields actionable diagnostic (503), NOT generic 500
  delete process.env.ADMIN_CODE;
  delete process.env.ADMIN_TOKEN;
  const missingCodeRes = await invokeApi({
    action: 'adminLogin',
    method: 'POST',
    body: { code: 'anything' },
  });
  assert.equal(missingCodeRes.statusCode, 503);
  assert.equal(missingCodeRes.data.error, 'ADMIN_CODE missing in Main Vercel - Redeploy Main');

  // 2. Valid ADMIN_CODE unlocks signed admin session & Maintenance Mode persistence
  process.env.ADMIN_CODE = testCode;
  process.env.ADMIN_TOKEN = testAdminToken;
  await clearRateLimitKey('admin_login_fail:203.0.113.88');
  await clearRateLimitKey('admin_login_fail:127.0.0.1');
  await clearRateLimitKey('admin_login_fail:unknown');

  const validAdminRes = await invokeApi({
    action: 'adminLogin',
    method: 'POST',
    body: { code: testCode },
  });
  assert.equal(validAdminRes.statusCode, 200);
  assert.equal(validAdminRes.data.isAdmin, true);
  assert.equal(validAdminRes.data.authMethod, 'admin_code');
  const adminCookie = extractCookie(validAdminRes.headers);
  assert.ok(adminCookie.includes('aqari_session='));

  const diagRes = await invokeApi({
    action: 'adminGetEnvDiagnostics',
    method: 'GET',
    headers: { cookie: adminCookie },
  });
  assert.equal(diagRes.statusCode, 200);
  assert.equal(diagRes.data.configured.ADMIN_CODE, true);

  // Toggle Maintenance Mode ON -> /api/app?action=appconfig reflects maintenance: true -> turn back OFF
  const maintOn = await invokeApi({
    action: 'adminSetMaintenance',
    method: 'POST',
    headers: { cookie: adminCookie },
    body: { maintenance: true },
  });
  assert.equal(maintOn.statusCode, 200);
  assert.equal(maintOn.data.maintenance, true);

  const cfgOn = await invokeApi({ action: 'appconfig', method: 'GET' });
  assert.equal(cfgOn.statusCode, 200);
  assert.equal(cfgOn.data.maintenance, true);

  const maintOff = await invokeApi({
    action: 'adminSetMaintenance',
    method: 'POST',
    headers: { cookie: adminCookie },
    body: { maintenance: false },
  });
  assert.equal(maintOff.statusCode, 200);
  assert.equal(maintOff.data.maintenance, false);

  // 3. 5 failed admin attempts trigger HTTP 429 5-minute lockout
  await clearRateLimitKey('admin_login_fail:203.0.113.88');
  for (let i = 1; i <= 4; i++) {
    const failTry = await invokeApi({
      action: 'adminLogin',
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.88' },
      body: { code: 'wrong-code' },
    });
    assert.equal(failTry.statusCode, 401);
  }
  const lockedTry = await invokeApi({
    action: 'adminLogin',
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.88' },
    body: { code: 'wrong-code' },
  });
  assert.equal(lockedTry.statusCode, 429);
  assert.equal(lockedTry.data.code, 'ADMIN_LOCKED_OUT');
  assert.match(String(lockedTry.data.error), /5 minutes/i);

  // 4. Fallback logins: Email + Admin Code (/api/app?action=session) + One-time Email Link (/api/app?action=verify-email-login)
  const fallbackSession = await invokeApi({
    action: 'session',
    method: 'POST',
    body: { email: userEmail, adminCode: testCode },
  });
  assert.equal(fallbackSession.statusCode, 200);
  assert.equal(fallbackSession.data.authenticated, true);
  assert.equal(fallbackSession.data.email, userEmail);

  const loginToken = signEmailLoginToken(userEmail);
  const linkVerify1 = await invokeApi({
    action: 'verify-email-login',
    method: 'POST',
    body: { token: loginToken },
  });
  assert.equal(linkVerify1.statusCode, 200);
  assert.equal(linkVerify1.data.authenticated, true);
  assert.equal(linkVerify1.data.email, userEmail);

  const linkVerifyReplay = await invokeApi({
    action: 'verify-email-login',
    method: 'POST',
    body: { token: loginToken },
  });
  assert.equal(linkVerifyReplay.statusCode, 401, 'One-time email link token cannot be replayed');

  // 5. Extra Pieces checkout clean EXTRA_PIECES_NOT_CONFIGURED (no crash / 500) + configured checkout qty=1
  process.env.PADDLE_ENVIRONMENT = 'sandbox';
  process.env.PADDLE_API_KEY = 'pdl_sandbox_apikey_prompt8_test_key';
  process.env.PADDLE_CLIENT_SIDE_TOKEN = 'test_prompt8_client_token';
  delete process.env.PADDLE_PRICE_ID_CREDIT_25;
  delete process.env.PADDLE_PRICE_ID_CREDIT_100;
  delete process.env.PADDLE_PRICE_ID_CREDIT_500;
  delete process.env.VITE_PADDLE_CREDIT_25;
  delete process.env.NEXT_PUBLIC_PADDLE_CREDIT_25_PRICE;

  const userCookie = await createTestSessionCookie(userEmail, 'Prompt8 User');
  const unconfExtra = await invokeApi({
    action: 'createExtraPiecesCheckout',
    method: 'POST',
    headers: { cookie: userCookie },
    body: { pack: 25 },
  });
  assert.equal(unconfExtra.statusCode, 400);
  assert.equal(unconfExtra.data.code, 'EXTRA_PIECES_NOT_CONFIGURED');

  // 6. Webhook duplicate payment guard: duplicate_refund_needed flagged for distinct txn_id on already-active same plan+period
  process.env.PADDLE_WEBHOOK_SECRET = testWhSecret;
  await seedTestStoreUser(dupEmail, {
    email: dupEmail,
    name: 'Dup Buyer',
    plan: 'starter',
    billing_period: 'monthly',
    analyses_total: 30,
    analyses_left: 30,
    analyses_used: 0,
    license_start: Date.now() - 10_000,
    license_end: Date.now() + 29 * 86_400_000,
    status: 'active',
  });

  const signWh = (raw: string) => {
    const tSec = String(Math.floor(Date.now() / 1000));
    const h1 = crypto.createHmac('sha256', testWhSecret).update(`${tSec}:${raw}`).digest('hex');
    return `ts=${tSec};h1=${h1}`;
  };

  const dupTxnId = `txn_p8_dup_${ts}`;
  const dupWhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: dupTxnId,
      currency_code: 'USD',
      customer: { email: dupEmail },
      items: [{ price: { id: 'pri_01kn80z425420k9f77w4sq67w4', name: 'AQARI STARTER' }, quantity: 1 }],
      details: { totals: { total: '7900' } },
      custom_data: { email: dupEmail, login_email: dupEmail, plan: 'starter', billing_period: 'monthly' },
    },
  });

  const dupWhRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signWh(dupWhBody) },
    body: dupWhBody,
  });
  assert.equal(dupWhRes.statusCode, 200);
  assert.equal(dupWhRes.data.duplicateRefundNeeded, true);

  // Exact same txn_id replayed -> ignored
  const replayWhRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signWh(dupWhBody) },
    body: dupWhBody,
  });
  assert.equal(replayWhRes.statusCode, 200);
  assert.equal(replayWhRes.data.duplicate, true);

  // Admin getpayments surfaces Duplicate - Refund needed label
  const adminPayments = await invokeAdminApi({
    action: 'getpayments',
    method: 'GET',
    headers: { authorization: `Bearer ${testAdminToken}` },
  });
  assert.equal(adminPayments.statusCode, 200);
  const flaggedPayment = (adminPayments.data.payments || []).find(
    (p: any) => p.transaction_id === dupTxnId
  );
  assert.ok(flaggedPayment, 'Duplicate payment must be recorded for audit');
  assert.equal(flaggedPayment.status, 'duplicate_refund_needed');
  assert.equal(flaggedPayment.refundNeeded, true);
  assert.equal(flaggedPayment.label, 'Duplicate - Refund needed');

  // 7. Source assertions for frontend Prompt 8 guarantees
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const authSrc = fs.readFileSync(path.resolve('src/components/AuthModal.tsx'), 'utf8');
  const oauthSrc = fs.readFileSync(path.resolve('src/utils/oauthConfig.ts'), 'utf8');
  const pricingSrc = fs.readFileSync(path.resolve('src/components/PricingSection.tsx'), 'utf8');
  const portfolioSrc = fs.readFileSync(path.resolve('src/components/PortfolioSummary.tsx'), 'utf8');
  const navSrc = fs.readFileSync(path.resolve('src/components/Navbar.tsx'), 'utf8');
  const tdSrc = fs.readFileSync(path.resolve('src/components/TerminalDashboard.tsx'), 'utf8');

  assert.ok(oauthSrc.includes('https://aqari-ai-rho.vercel.app'));
  assert.ok(oauthSrc.includes('https://*.vercel.app'));
  assert.ok(oauthSrc.includes('http://localhost:5173'));
  assert.ok(oauthSrc.includes('Google login unavailable, please use Email login.'));

  assert.ok(authSrc.includes('Continue with Email Link'));
  assert.ok(authSrc.includes('Continue with Email + Admin Code'));
  assert.equal(authSrc.includes('localStorage.setItem'), false, 'AuthModal must not store OAuth client ID in localStorage');

  assert.ok(pricingSrc.includes('Extra Pieces coming soon - Contact Support'));
  assert.ok(pricingSrc.includes('{extraPiecesBalance} Pieces'));
  assert.equal(pricingSrc.includes('+{extraPiecesBalance}'), false);

  assert.equal(portfolioSrc.split('benchmarkLabel').length - 1, 2, 'PortfolioSummary should use single benchmarkLabel citation (1 prop/var + 1 render)');
  assert.ok(tdSrc.includes('AQARI Support'));
  assert.ok(appSrc.includes('AQARI Support'));
  assert.ok(navSrc.includes('Toggle language'));
  assert.ok(appSrc.includes("matchMedia?.('(display-mode: standalone)')"));
  assert.ok(appSrc.includes('pwaSplashOverlay'));
});

test('AI Benchmark Updater Queue, Single-Source 10 Cities, Search Any City, Freshness Tiers, Sensitivity Buffer & 7d In-App News', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { PRICING_CONFIG } = await import('../lib/plans');
  const {
    BENCHMARKS,
    BENCHMARK_SOURCE_DATE,
    computeBenchmarkFreshness,
    computeSensitivityBuffer,
  } = await import('../lib/marketBenchmarks');
  const {
    BENCHMARK_UNAVAILABLE_MESSAGE,
    clearSearchedCityMemoryCache,
    runAiBenchmarkResearch,
    searchAnyCityBenchmark,
    setBenchmarkAiTestOverride,
    setCitySearchAiTestOverride,
  } = await import('../lib/benchmarkUpdater');
  const { getDeterministicMarketData } = await import('../lib/marketData');
  const { parseRssItemsXml } = await import('../lib/marketNews');
  const { getLiveCityBenchmarksFromDb, saveAiResearchQueueToDb, saveLiveCityBenchmarkInDb } = await import('../lib/serverStore');

  process.env.AQARI_ALLOW_AI_TEST_OVERRIDE = '1';

  t.after(async () => {
    setBenchmarkAiTestOverride(null);
    setCitySearchAiTestOverride(null);
    delete process.env.AQARI_ALLOW_AI_TEST_OVERRIDE;
    clearSearchedCityMemoryCache();
    await saveAiResearchQueueToDb([]);
    const muscatBase = BENCHMARKS.find((b) => b.city === 'Muscat')!;
    await saveLiveCityBenchmarkInDb('Muscat', {
      pricePerSqmUSD: muscatBase.pricePerSqmUSD,
      grossYield: muscatBase.grossYield,
      avgRentYield: muscatBase.avgRentYield,
      avgCapRate: muscatBase.avgCapRate,
      lastUpdated: BENCHMARK_SOURCE_DATE,
      sourceDate: BENCHMARK_SOURCE_DATE,
    });
  });

  // 1. Regular pricing values in PRICING_CONFIG + zero stale '2026-04-01' date literals across codebase
  assert.equal(PRICING_CONFIG.starter.regularPrice, 129);
  assert.equal(PRICING_CONFIG.professional.regularPrice, 349);
  assert.equal(PRICING_CONFIG.sovereign.regularPrice, 999);
  assert.equal(PRICING_CONFIG.starter.yearly.regularPrice, 1290);
  assert.equal(PRICING_CONFIG.professional.yearly.regularPrice, 3490);
  assert.equal(PRICING_CONFIG.sovereign.yearly.regularPrice, 9990);

  const checkZeroDateDirs = ['api/app.ts', 'lib/marketBenchmarks.ts', 'lib/marketData.ts', 'src/constants.ts', 'src/components/TerminalDashboard.tsx', 'src/components/AdminDashboard.tsx', 'src/components/PropertyGrid.tsx', 'src/components/DemoAnalysisView.tsx', 'src/components/InstitutionalPdfScreen.tsx', 'src/components/CrossBorderMatrix.tsx'];
  for (const rel of checkZeroDateDirs) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(content.includes('2026-04-01'), false, `${rel} must not contain stale date 2026-04-01`);
  }

  // 2. Single-source 10 cities across BENCHMARKS and deterministic market data
  const detMarket = getDeterministicMarketData();
  assert.equal(BENCHMARKS.length, 10);
  assert.equal(detMarket.cities.length, 10);
  assert.deepEqual(
    detMarket.cities.map((c) => c.city),
    BENCHMARKS.map((b) => b.city)
  );

  // 3. Search Any Global City: verified city -> Verified; arbitrary city -> Estimated + cached
  const verifiedSearch = await searchAnyCityBenchmark({ city: 'Muscat', country: 'Oman' });
  assert.equal(verifiedSearch.success, true);
  if (verifiedSearch.success) {
    assert.equal(verifiedSearch.isVerified, true);
    assert.equal(verifiedSearch.confidence, 'Verified');
  }

  clearSearchedCityMemoryCache();
  let aiCallCount = 0;
  setCitySearchAiTestOverride(async ({ city }) => {
    aiCallCount += 1;
    return {
      city,
      country: 'Japan',
      currency: 'JPY',
      pricePerSqmUSD: 9200,
      grossYield: 4.1,
      avgCapRate: 3.4,
      transferTax: 4.0,
      capitalGainsTax: '20.315% Long-term',
      goldenVisa: 'None (Business Manager)',
      rentalGrowthYoY: 3.8,
      source: 'MLIT Japan / Real Estate Economic Institute',
      confidencePct: 68,
    };
  });
  const tokyoFirst = await searchAnyCityBenchmark({ city: 'Tokyo', country: 'Japan' });
  assert.equal(tokyoFirst.success, true);
  if (tokyoFirst.success) {
    assert.equal(tokyoFirst.isVerified, false);
    assert.equal(tokyoFirst.confidence, 'Estimated');
    assert.match(tokyoFirst.label, /Estimated - Public Sources \+ AI/);
  }
  const tokyoCached = await searchAnyCityBenchmark({ city: 'Tokyo', country: 'Japan' });
  assert.equal(tokyoCached.success, true);
  if (tokyoCached.success && !tokyoCached.isVerified) {
    assert.equal(tokyoCached.estimate.cached, true);
  }
  assert.equal(aiCallCount, 1, 'Second lookup for Tokyo should return cached 7d estimate without re-calling AI');

  // 4. Freshness Badge Tiers: Green (<=7d), Amber (8-30d), Red (>30d blocks Buy)
  const fixedNow = Date.parse('2026-12-07T12:00:00Z');
  const freshGreen = computeBenchmarkFreshness('2026-12-05', fixedNow);
  assert.equal(freshGreen.color, 'green');
  assert.equal(freshGreen.tier, 'fresh');
  assert.equal(freshGreen.blockBuy, false);

  const freshAmber = computeBenchmarkFreshness('2026-11-20', fixedNow);
  assert.equal(freshAmber.color, 'amber');
  assert.equal(freshAmber.tier, 'verify');
  assert.equal(freshAmber.blockBuy, false);
  assert.match(freshAmber.badgeLabel, /days old - verify rents locally/);

  const freshRed = computeBenchmarkFreshness('2026-10-01', fixedNow);
  assert.equal(freshRed.color, 'red');
  assert.equal(freshRed.tier, 'stale');
  assert.equal(freshRed.blockBuy, true);
  assert.match(freshRed.badgeLabel, /Stale - Do not rely, verify with local agent/);

  // 5. Sensitivity Buffer (+/- 10% Price, +/- 1% Yield, +/- 0.5% Cap Rate): robust hold vs MARGINAL flip
  const strongBuffer = computeSensitivityBuffer({
    priceUSD: 400_000,
    rentUSD: 4_500,
    downPaymentPct: 40,
    interestRatePct: 5.0,
    operatingExpensePct: 15,
  });
  assert.equal(strongBuffer.decisionHolds, true);
  assert.equal(strongBuffer.verdictLabel, 'Decision holds even if price moves 10%');
  assert.equal(strongBuffer.priceRange.minus10USD, 360_000);
  assert.equal(strongBuffer.priceRange.plus10USD, 440_000);

  const marginalBuffer = computeSensitivityBuffer({
    priceUSD: 500_000,
    rentUSD: 2_550,
    downPaymentPct: 30,
    interestRatePct: 5.5,
    operatingExpensePct: 15,
  });
  assert.equal(marginalBuffer.isMarginal, true);
  assert.equal(marginalBuffer.verdictLabel, 'MARGINAL - High sensitivity, verify');

  // 6. AI Benchmark Updater Queue + Review Workflow (Never auto-publishes, Needs Review on null/URL, Suspicious >30%, Urgent Law Alert, Unavailable fallback)
  process.env.AQARI_ADMIN_CODE = process.env.AQARI_ADMIN_CODE || 'test_admin_code_2026';
  const adminToken = process.env.ADMIN_TOKEN || 'test_admin_token_71';
  process.env.ADMIN_TOKEN = adminToken;

  const unavailableOut = await runAiBenchmarkResearch({ force: true, disableAi: true });
  assert.equal(unavailableOut.unavailable, true);
  assert.equal(unavailableOut.message, BENCHMARK_UNAVAILABLE_MESSAGE);

  setBenchmarkAiTestOverride(async () => [
    // Valid verified slight bump -> Pending Review -> Eligible for Approve All Verified
    {
      city: 'Muscat',
      pricePerSqmUSD: 1690,
      grossYield: 8.5,
      avgCapRate: 7.5,
      transferTax: 3.0,
      capitalGainsTax: '0% (Tax-Free)',
      goldenVisa: '$650K',
      source: 'Oman MoHUP Q4 Report',
      sourceUrl: 'https://www.mohup.gov.om/report-2026',
    },
    // Null fields + missing URL -> Needs Review + blocked from Approve All
    {
      city: 'Dubai',
      pricePerSqmUSD: null,
      grossYield: 8.9,
      transferTax: 4.0,
      capitalGainsTax: '0% (Tax-Free)',
      goldenVisa: '$545K',
      source: 'DLD Bulletin',
      sourceUrl: '',
    },
    // >30% Suspicious shift + Tax law change -> Urgent Law Change + blocked from Approve All
    {
      city: 'London',
      pricePerSqmUSD: 22000,
      grossYield: 4.5,
      transferTax: 10.0,
      capitalGainsTax: '24% Non-Resident',
      goldenVisa: 'None',
      source: 'UK HMRC Budget Update',
      sourceUrl: 'https://www.gov.uk/stamp-duty-land-tax',
      lawChangeDetected: true,
      lawChangeSummary: 'UK SDLT surcharge adjusted in Autumn Statement',
    },
  ]);

  const aiRun = await invokeApi({
    action: 'refreshBenchmarksAI',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { force: true },
  });
  assert.equal(aiRun.statusCode, 200);
  assert.equal(aiRun.data.unavailable, false);
  assert.equal(aiRun.data.queue.length, 3);
  assert.equal(aiRun.data.urgentLawAlerts.length, 1);

  const dubaiQueue = aiRun.data.queue.find((q: any) => q.city === 'Dubai');
  assert.equal(dubaiQueue.hasNullFields, true);
  assert.equal(dubaiQueue.missingSourceUrl, true);
  assert.equal(dubaiQueue.status, 'Needs Review');

  const londonQueue = aiRun.data.queue.find((q: any) => q.city === 'London');
  assert.equal(londonQueue.suspiciousChange, true);
  assert.equal(londonQueue.lawChangeUrgent, true);

  // Confirm live Muscat price did NOT change automatically before Admin approval
  const preApproveLive = await getLiveCityBenchmarksFromDb();
  assert.equal(preApproveLive.find((b) => b.city === 'Muscat')?.pricePerSqmUSD, 1612);

  // Approve All Verified approves ONLY Muscat, skipping Dubai (null/URL) & London (>30%)
  const approveAllRes = await invokeApi({
    action: 'adminReviewAiBenchmark',
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: { decision: 'approveAllVerified' },
  });
  assert.equal(approveAllRes.statusCode, 200);
  assert.deepEqual(approveAllRes.data.approvedCities, ['Muscat']);
  assert.equal(approveAllRes.data.skippedCities.includes('Dubai'), true);
  assert.equal(approveAllRes.data.skippedCities.includes('London'), true);

  const postApproveLive = await getLiveCityBenchmarksFromDb();
  assert.equal(postApproveLive.find((b) => b.city === 'Muscat')?.pricePerSqmUSD, 1690);

  // 7. News 7-day filter + summary + city tag & Frontend In-App Reader / Simulator / Admin / Terms checks
  const recentPub = new Date(Date.now() - 2 * 86_400_000).toUTCString();
  const oldPub = new Date(Date.now() - 12 * 86_400_000).toUTCString();
  const sampleRss = `<rss><channel>
    <item>
      <title>Muscat Freehold Zones Expand Residential Supply - Zawya</title>
      <link>https://example.com/muscat-news</link>
      <pubDate>${recentPub}</pubDate>
      <description>&lt;p&gt;New coastal ITC development adds rental inventory in Muscat.&lt;/p&gt;</description>
      <source>Zawya</source>
    </item>
    <item>
      <title>Old 12-Day-Ago Dubai Property Story</title>
      <link>https://example.com/old-dubai</link>
      <pubDate>${oldPub}</pubDate>
      <description>Outdated news item that must be purged.</description>
    </item>
  </channel></rss>`;
  const parsedNews = parseRssItemsXml(sampleRss, 'Gulf Real Estate', 'Real Estate', 12, Date.now());
  assert.equal(parsedNews.length, 1, 'News older than 7 days must be filtered out');
  assert.equal(parsedNews[0].city, 'Muscat');
  assert.match(parsedNews[0].summary, /New coastal ITC development adds rental inventory in Muscat/);

  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const legalSrc = fs.readFileSync(path.resolve('src/components/LegalPages.tsx'), 'utf8');
  const simSrc = fs.readFileSync(path.resolve('src/components/YieldSimulator.tsx'), 'utf8');
  const adminSrc = fs.readFileSync(path.resolve('src/components/AdminDashboard.tsx'), 'utf8');

  assert.ok(appSrc.includes('selectedNewsArticle') && appSrc.includes('External Source'));
  assert.ok(legalSrc.includes('Analysis is screening based on benchmarks dated {BENCHMARK_SOURCE_DATE}, not a guarantee.'));
  assert.ok(simSrc.includes('Sensitivity Buffer') && simSrc.includes('computeBenchmarkFreshness'));
  assert.ok(adminSrc.includes('Run AI Research') && adminSrc.includes('Approve All Verified') && adminSrc.includes('AI Benchmark Research Queue'));
});

test('Prompt 9: Two-Row Navbar, City Autocomplete (1273 Cities), Paddle Qty=1 Lock, All 9 Paddle Prices Diagnostics, Extra Pieces & Opaque Modals', async (t) => {
  const crypto = await import('node:crypto');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { WORLD_CITIES_AUTOCOMPLETE, searchGlobalCitiesAutocomplete } = await import('../data/cities');
  const {
    REQUIRED_PADDLE_PRICE_ENVS,
    PADDLE_QUANTITY_LOCK_MESSAGE,
    getMissingServerEnvDiagnostics,
  } = await import('../lib/paddle');
  const { getUserFromDb } = await import('../lib/serverStore');

  // 1. City Autocomplete dataset (>= 1000 cities, NO benchmark numbers, first-letter match)
  assert.ok(
    WORLD_CITIES_AUTOCOMPLETE.length >= 1000,
    `Expected >= 1000 autocomplete cities, got ${WORLD_CITIES_AUTOCOMPLETE.length}`
  );
  const sampleEntry = WORLD_CITIES_AUTOCOMPLETE[0];
  assert.deepEqual(
    Object.keys(sampleEntry).sort(),
    ['city', 'country', 'countryCode'],
    'Autocomplete entries must not include benchmark numbers'
  );
  const dMatches = searchGlobalCitiesAutocomplete('D', 20).map((e) => e.city);
  for (const expectedCity of ['Dubai', 'Doha', 'Dallas', 'Delhi', 'Dhaka']) {
    assert.ok(dMatches.includes(expectedCity), `Expected "D" autocomplete to include ${expectedCity}`);
  }

  // 2. All 9 Required Paddle Price Envs + Pricing Public Payload dynamic booleans (no pri_ leaks)
  assert.equal(REQUIRED_PADDLE_PRICE_ENVS.length, 9);
  const savedEnv: Record<string, string | undefined> = {};
  for (const k of [
    'PADDLE_ENVIRONMENT',
    'PADDLE_API_KEY',
    'PADDLE_WEBHOOK_SECRET',
    'PADDLE_CLIENT_SIDE_TOKEN',
    'ADMIN_TOKEN',
    'AQARI_ADMIN_CODE',
    ...REQUIRED_PADDLE_PRICE_ENVS,
    'PADDLE_PRICE_ID_STARTER',
    'PADDLE_PRICE_ID_PRO',
    'PADDLE_PRICE_ID_SOVEREIGN',
  ]) {
    savedEnv[k] = process.env[k];
  }

  const origFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  process.env.PADDLE_ENVIRONMENT = 'sandbox';
  process.env.PADDLE_API_KEY = 'pdl_sandbox_apikey_prompt9_test_key';
  process.env.PADDLE_WEBHOOK_SECRET = 'pdl_ntfset_prompt9_wh_secret';
  process.env.PADDLE_CLIENT_SIDE_TOKEN = 'test_prompt9_client_token';
  process.env.AQARI_ADMIN_CODE = 'test_admin_code_p9';
  process.env.ADMIN_TOKEN = 'test_admin_token_p9';

  process.env.PADDLE_PRICE_ID_STARTER_MONTHLY = 'pri_01p9startermonthly000001';
  process.env.PADDLE_PRICE_ID_PRO_MONTHLY = 'pri_01p9promonthly0000000001';
  process.env.PADDLE_PRICE_ID_SOVEREIGN_MONTHLY = 'pri_01p9sovereignmonthly0001';
  delete process.env.PADDLE_PRICE_ID_STARTER_YEARLY;
  delete process.env.PADDLE_PRICE_ID_PRO_YEARLY;
  delete process.env.PADDLE_PRICE_ID_SOVEREIGN_YEARLY;
  process.env.PADDLE_PRICE_ID_CREDIT_25 = 'pri_01p9credit25pack00000001';
  process.env.PADDLE_PRICE_ID_CREDIT_100 = 'pri_01p9credit100pack0000001';
  delete process.env.PADDLE_PRICE_ID_CREDIT_500;

  const diag = getMissingServerEnvDiagnostics();
  assert.equal(diag.allPaddlePricesConfigured, false);
  assert.equal(diag.paddlePricesConfigured.PADDLE_PRICE_ID_STARTER_MONTHLY, true);
  assert.equal(diag.paddlePricesConfigured.PADDLE_PRICE_ID_CREDIT_25, true);
  assert.equal(diag.paddlePricesConfigured.PADDLE_PRICE_ID_CREDIT_500, false);
  assert.ok(diag.missingPaddlePrices.includes('PADDLE_PRICE_ID_PRO_YEARLY'));
  assert.ok(diag.missingPaddlePrices.includes('PADDLE_PRICE_ID_CREDIT_500'));

  const pricingRes = await invokeApi({
    action: 'pricing',
    method: 'GET',
  });
  assert.equal(pricingRes.statusCode, 200);
  const pricingJson = JSON.stringify(pricingRes.data);
  assert.equal(pricingJson.includes('pri_'), false, 'Public pricing must never expose raw pri_ IDs');
  assert.equal(pricingRes.data.plansMap.starter.monthlyAvailable, true);
  assert.equal(pricingRes.data.plansMap.pro.yearlyAvailable, false);
  assert.equal(pricingRes.data.availableCreditPacks.pack_25, true);
  assert.equal(pricingRes.data.availableCreditPacks.pack_100, true);
  assert.equal(pricingRes.data.availableCreditPacks.pack_500, false);

  const adminDiagRes = await invokeApi({
    action: 'admingetenvdiagnostics',
    method: 'GET',
    headers: { 'x-admin-token': 'test_admin_token_p9' },
  });
  assert.equal(adminDiagRes.statusCode, 200);
  assert.equal(adminDiagRes.data.diagnostics.paddlePricesConfigured.PADDLE_PRICE_ID_CREDIT_500, false);

  // 3. Paddle Quantity=1 Lock in both webhook and verify-payment
  const ts = Date.now();
  const buyerEmail = `qtylock_${ts}@example.com`;
  await seedTestStoreUser(buyerEmail, {
    email: buyerEmail,
    name: 'Qty Lock User',
    plan: 'free',
    analyses_total: 3,
    analyses_left: 3,
    extra_credits: 0,
  });

  const signWh = (raw: string) => {
    const tSec = String(Math.floor(Date.now() / 1000));
    const h1 = crypto
      .createHmac('sha256', 'pdl_ntfset_prompt9_wh_secret')
      .update(`${tSec}:${raw}`)
      .digest('hex');
    return `ts=${tSec};h1=${h1}`;
  };

  const qty2WhTxn = `txn_p9_qty2_wh_${ts}`;
  const qty2WhBody = JSON.stringify({
    event_type: 'transaction.completed',
    data: {
      id: qty2WhTxn,
      currency_code: 'USD',
      customer: { email: buyerEmail },
      items: [{ price: { id: 'pri_01p9credit25pack00000001', name: '+25 Pieces' }, quantity: 2 }],
      details: { totals: { total: '3800' } },
      custom_data: { email: buyerEmail, login_email: buyerEmail, purchase_type: 'credit_pack', packId: 'pack_25' },
    },
  });

  const qty2WhRes = await invokeApi({
    action: 'paddle-webhook',
    method: 'POST',
    headers: { 'paddle-signature': signWh(qty2WhBody) },
    body: qty2WhBody,
  });
  assert.equal(qty2WhRes.statusCode, 200);
  assert.equal(qty2WhRes.data.quantityMismatch, true);
  assert.equal(qty2WhRes.data.refundNeeded, true);
  assert.equal(qty2WhRes.data.code, 'QUANTITY_LOCKED_TO_ONE');
  assert.equal(qty2WhRes.data.warning, PADDLE_QUANTITY_LOCK_MESSAGE);

  const buyerAfterWh = await getUserFromDb(buyerEmail);
  assert.equal(buyerAfterWh?.extra_credits || 0, 0, 'Multi-quantity webhook must not add credits');
  assert.equal(buyerAfterWh?.plan, 'free', 'Multi-quantity webhook must not upgrade plan');

  // Admin getpayments surfaces Quantity > 1 - Refund / Manual Review
  const adminPayments = await invokeAdminApi({
    action: 'getpayments',
    method: 'GET',
    headers: { authorization: 'Bearer test_admin_token_p9' },
  });
  assert.equal(adminPayments.statusCode, 200);
  const flaggedQtyPay = (adminPayments.data.payments || []).find(
    (p: any) => p.transaction_id === qty2WhTxn
  );
  assert.ok(flaggedQtyPay);
  assert.equal(flaggedQtyPay.status, 'quantity_mismatch_refund_needed');
  assert.equal(flaggedQtyPay.refundNeeded, true);
  assert.equal(flaggedQtyPay.label, 'Quantity > 1 - Refund / Manual Review');

  // Verify-payment rejects quantity > 1 and Extra Pieces +25 opens checkout with quantity: 1
  const userCookie = await createTestSessionCookie(buyerEmail, 'Qty Lock User');
  let capturedPaddlePayload: any = null;
  globalThis.fetch = (async (input: any, init?: any) => {
    const u = String(input);
    if (u.includes('/transactions/') && (!init?.method || init.method === 'GET')) {
      return new Response(
        JSON.stringify({
          data: {
            id: `txn_p9_verify_qty3_${ts}`,
            status: 'completed',
            currency_code: 'USD',
            customer: { email: buyerEmail },
            custom_data: { login_email: buyerEmail, email: buyerEmail, plan: 'pro', period: 'monthly' },
            items: [{ price: { id: 'pri_01p9promonthly0000000001' }, quantity: 3 }],
            details: { totals: { grand_total: '59700' } },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.endsWith('/transactions') && init?.method === 'POST') {
      capturedPaddlePayload = JSON.parse(String(init.body || '{}'));
      return new Response(
        JSON.stringify({
          data: {
            id: `txn_p9_created_${ts}`,
            checkout: { url: 'https://sandbox-buy.paddle.com/checkout/test' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(input, init);
  }) as any;

  const verifyQty3Res = await invokeApi({
    action: 'verify-payment',
    method: 'POST',
    headers: { cookie: userCookie },
    body: { transactionId: `txn_p9_verify_qty3_${ts}` },
  });
  assert.equal(verifyQty3Res.statusCode, 400);
  assert.equal(verifyQty3Res.data.quantityMismatch, true);
  assert.equal(verifyQty3Res.data.code, 'QUANTITY_LOCKED_TO_ONE');
  assert.equal(verifyQty3Res.data.error, PADDLE_QUANTITY_LOCK_MESSAGE);

  const extra25Checkout = await invokeApi({
    action: 'createExtraPiecesCheckout',
    method: 'POST',
    headers: { cookie: userCookie },
    body: { pack: 25 },
  });
  assert.equal(extra25Checkout.statusCode, 200);
  assert.equal(extra25Checkout.data.quantity, 1);
  assert.equal(extra25Checkout.data.credits, 25);
  assert.equal(capturedPaddlePayload?.items?.[0]?.quantity, 1);

  // 4. Frontend Prompt 9 Source Checks (Two-Row Navbar, Autocomplete, Opaque #0A0A0A Modals, EN Default + notranslate)
  const navSrc = fs.readFileSync(path.resolve('src/components/Navbar.tsx'), 'utf8');
  const matrixSrc = fs.readFileSync(path.resolve('src/components/CrossBorderMatrix.tsx'), 'utf8');
  const pricingSrc = fs.readFileSync(path.resolve('src/components/PricingSection.tsx'), 'utf8');
  const authModalSrc = fs.readFileSync(path.resolve('src/components/AuthModal.tsx'), 'utf8');
  const limitModalSrc = fs.readFileSync(path.resolve('src/components/LimitModal.tsx'), 'utf8');
  const analysisModalSrc = fs.readFileSync(path.resolve('src/components/AnalysisModal.tsx'), 'utf8');
  const renewalModalSrc = fs.readFileSync(path.resolve('src/components/RenewalModal.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');

  assert.ok(navSrc.includes('flex-wrap') && navSrc.includes('HOMEPAGE_NAV_LINKS'));
  assert.ok(matrixSrc.includes('searchGlobalCitiesAutocomplete') && matrixSrc.includes('role="listbox"'));
  assert.ok(pricingSrc.includes('PADDLE_QUANTITY_LOCK_MESSAGE') || pricingSrc.includes('Quantity is locked to 1. Multiple quantities will be refunded.'));
  assert.ok(pricingSrc.includes('bg-[#0A0A0A]') && pricingSrc.includes("document.body.style.overflow = 'hidden'"));
  assert.ok(pricingSrc.includes('Coming soon'));
  assert.ok(authModalSrc.includes('bg-[#0A0A0A]') && authModalSrc.includes("document.body.style.overflow = 'hidden'"));
  assert.ok(limitModalSrc.includes('bg-[#0A0A0A]') && limitModalSrc.includes("document.body.style.overflow = 'hidden'"));
  assert.ok(analysisModalSrc.includes('bg-[#0A0A0A]') && analysisModalSrc.includes("document.body.style.overflow = 'hidden'"));
  assert.ok(renewalModalSrc.includes('bg-[#0A0A0A]') && renewalModalSrc.includes("document.body.style.overflow = 'hidden'"));
  assert.ok(appSrc.includes('bg-[#0A0A0A]') && appSrc.includes("localStorage.getItem('aqari_lang') === 'ar' ? 'ar' : 'en'"));
  assert.ok(indexHtml.includes('<html lang="en" dir="ltr"') && indexHtml.includes('content="notranslate"'));
});

test('PROMPT 11: Real DCF IRR solver, editable assumptions, and Mobile (<768px) Top Bar + Right Drawer', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  // 1. Validation: missing Purchase Price or Annual Rent blocks IRR cleanly
  const emptyInputsIrr = calculateRealPropertyIrr({
    purchasePriceUSD: 0,
    annualRentUSD: 0,
    holdingPeriodYears: 5,
  });
  assert.equal(emptyInputsIrr.valid, false);
  assert.equal(emptyInputsIrr.irrPct, null);
  assert.equal(emptyInputsIrr.irrStatus, 'insufficient_data');
  assert.equal(emptyInputsIrr.validationError, 'أدخل السعر والإيجار لحساب IRR الحقيقي');

  const missingRentIrr = calculateRealPropertyIrr({
    purchasePriceUSD: 500000,
    annualRentUSD: 0,
    holdingPeriodYears: 5,
  });
  assert.equal(missingRentIrr.valid, false);
  assert.equal(missingRentIrr.irrPct, null);
  assert.equal(missingRentIrr.validationError, 'أدخل السعر والإيجار لحساب IRR الحقيقي');

  // 2. Real DCF Cash Flow & Solver Check against verified city benchmark defaults (Dubai & London)
  const dubaiBench = findCityBenchmark('Dubai');
  assert.ok(dubaiBench);
  const dubaiDefaults = getCityBenchmarkIrrDefaults(dubaiBench!);
  assert.equal(dubaiDefaults.transferTaxPct, 4);
  assert.equal(dubaiDefaults.capitalGainsTaxPct, 0);

  const realDubai5Yr = calculateRealPropertyIrr({
    purchasePriceUSD: 500000,
    annualRentUSD: 44000,
    serviceChargeAnnualUSD: 2500,
    maintenanceAnnualUSD: 1500,
    vacancyPct: 5,
    annualPropertyTaxUSD: 0,
    transferTaxPct: dubaiDefaults.transferTaxPct,
    capitalGainsTaxPct: dubaiDefaults.capitalGainsTaxPct,
    closingCostsPct: 2,
    sellingCostsPct: 3,
    annualRentGrowthPct: dubaiDefaults.rentGrowthPct,
    annualAppreciationPct: dubaiDefaults.annualAppreciationPct,
    holdingPeriodYears: 5,
  });

  assert.equal(realDubai5Yr.valid, true);
  assert.equal(realDubai5Yr.irrStatus, 'ok');
  assert.ok(realDubai5Yr.irrPct !== null && Number.isFinite(realDubai5Yr.irrPct));
  assert.ok(realDubai5Yr.iterations <= 100);
  assert.equal(realDubai5Yr.cashFlows.length, 6); // Year 0..5

  // Verify Year 0 outflow = -Purchase - Transfer Tax - Closing Costs
  const expectedYear0 = -(500000 + 500000 * 0.04 + 500000 * 0.02);
  assert.ok(Math.abs(realDubai5Yr.cashFlows[0] - expectedYear0) < 1);

  // Verify NPV(IRR) brackets 0 around 2-decimal rounded irrPct (exact within +/- 0.0001 tolerance)
  const r = (realDubai5Yr.irrPct || 0) / 100;
  const npvAtSolvedIrr = realDubai5Yr.cashFlows.reduce(
    (sum, cf, t) => sum + cf / Math.pow(1 + r, t),
    0
  );
  const npvLower = realDubai5Yr.cashFlows.reduce(
    (sum, cf, t) => sum + cf / Math.pow(1 + (r - 0.0001), t),
    0
  );
  const npvUpper = realDubai5Yr.cashFlows.reduce(
    (sum, cf, t) => sum + cf / Math.pow(1 + (r + 0.0001), t),
    0
  );
  assert.ok(
    Math.abs(npvAtSolvedIrr) < 250 && npvLower >= 0 && npvUpper <= 0,
    `Solved IRR ${realDubai5Yr.irrPct}% should bracket NPV=0 within 0.0001, got ${npvAtSolvedIrr} (${npvLower}..${npvUpper})`
  );
  assert.ok(realDubai5Yr.npvAt8PctUSD !== null);
  assert.ok(realDubai5Yr.cashOnCashYear1Pct !== null);
  assert.ok(realDubai5Yr.totalProfitUSD !== null);
  assert.ok(realDubai5Yr.breakEvenYear !== null && realDubai5Yr.breakEvenYear >= 1);

  // Changing Exit Price Override or Holding Period changes calculated IRR immediately (no hardcoded numbers)
  const realDubai10Yr = calculateRealPropertyIrr({
    purchasePriceUSD: 500000,
    annualRentUSD: 44000,
    serviceChargeAnnualUSD: 2500,
    maintenanceAnnualUSD: 1500,
    vacancyPct: 5,
    transferTaxPct: dubaiDefaults.transferTaxPct,
    capitalGainsTaxPct: dubaiDefaults.capitalGainsTaxPct,
    annualRentGrowthPct: dubaiDefaults.rentGrowthPct,
    annualAppreciationPct: dubaiDefaults.annualAppreciationPct,
    holdingPeriodYears: 10,
  });
  assert.equal(realDubai10Yr.cashFlows.length, 11);
  assert.notEqual(realDubai10Yr.irrPct, realDubai5Yr.irrPct);

  const overrideExitIrr = calculateRealPropertyIrr({
    purchasePriceUSD: 500000,
    annualRentUSD: 44000,
    vacancyPct: 5,
    transferTaxPct: dubaiDefaults.transferTaxPct,
    capitalGainsTaxPct: dubaiDefaults.capitalGainsTaxPct,
    annualRentGrowthPct: dubaiDefaults.rentGrowthPct,
    annualAppreciationPct: dubaiDefaults.annualAppreciationPct,
    exitPriceOverrideUSD: 720000,
    holdingPeriodYears: 5,
  });
  assert.equal(overrideExitIrr.exitPriceUSD, 720000);
  assert.ok((overrideExitIrr.irrPct || 0) > (realDubai5Yr.irrPct || 0));

  // 3. Negative cash flows across entire horizon -> no valid IRR
  const allNegativeIrr = calculateRealPropertyIrr({
    purchasePriceUSD: 500000,
    annualRentUSD: 5000,
    serviceChargeAnnualUSD: 8000,
    maintenanceAnnualUSD: 5000,
    vacancyPct: 10,
    exitPriceOverrideUSD: 0,
    sellingCostsPct: 0,
    holdingPeriodYears: 5,
  });
  assert.equal(allNegativeIrr.valid, true);
  assert.equal(allNegativeIrr.irrPct, null);
  assert.equal(allNegativeIrr.irrStatus, 'negative_cashflows');
  assert.equal(allNegativeIrr.irrError, 'IRR: لا يمكن حسابه - التدفقات سالبة');

  // 4. YieldSimulator UI checks: starts empty, real DCF IRR, assumptions box, negative cashflow guard
  const yieldSimSrc = fs.readFileSync(path.resolve('src/components/YieldSimulator.tsx'), 'utf8');
  assert.ok(yieldSimSrc.includes("useState<string>('')"), 'Price/Rent drafts must start empty');
  assert.ok(!yieldSimSrc.includes('capRate + 4.5') && !yieldSimSrc.includes('cityAvgCapRate + 4.8'));
  assert.ok(yieldSimSrc.includes('calculateRealPropertyIrr'));
  assert.ok(yieldSimSrc.includes('أدخل السعر والإيجار لحساب IRR الحقيقي'));
  assert.ok(yieldSimSrc.includes('IRR: لا يمكن حسابه - التدفقات سالبة'));
  assert.ok(yieldSimSrc.includes('sim-assumptions-box'));
  assert.ok(yieldSimSrc.includes('NPV @ 8%'));
  assert.ok(yieldSimSrc.includes('Cash-on-Cash Year 1'));
  assert.ok(yieldSimSrc.includes('Break-even'));
  assert.ok(yieldSimSrc.includes('[1, 3, 5, 10]'));

  // 5. TerminalDashboard no longer uses fake capRate+4.5 / cityAvgCapRate+4.8 formulas
  const termDashSrc = fs.readFileSync(path.resolve('src/components/TerminalDashboard.tsx'), 'utf8');
  assert.ok(!termDashSrc.includes('optResult.blendedCapRate + 4.5'));
  assert.ok(!termDashSrc.includes('advResult.cityAvgCapRate + 4.8'));
  assert.ok(!termDashSrc.includes('forecastCap5Y + fcResult.priceGrowth12M * 1.4'));
  assert.ok(termDashSrc.includes('computeSavedBenchmarkIrr'));

  // 6. Mobile (<768px) Two-Row Top Bar + Right Drawer + Desktop (>768px) untouched + no overflow
  const navSrc = fs.readFileSync(path.resolve('src/components/Navbar.tsx'), 'utf8');
  const pwaBtnSrc = fs.readFileSync(path.resolve('src/components/PWAInstallButton.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

  assert.ok(navSrc.includes('md:hidden flex flex-col gap-2 w-full min-w-0'));
  assert.ok(navSrc.includes('hidden md:flex flex-col gap-2 w-full min-w-0'));
  assert.ok(navSrc.includes('<PWAInstallButton />'));
  assert.ok(navSrc.includes('fixed top-0 right-0 bottom-0') && navSrc.includes('border-l border-white/15'));
  assert.ok(navSrc.includes('h-[44px]') && navSrc.includes('handleCopyEmail') && navSrc.includes('text-[12px]'));
  assert.ok(pwaBtnSrc.includes("'navbar-icon'"));
  assert.ok(appSrc.includes('overflow-x-clip'));
  assert.ok(!navSrc.includes('®') && !yieldSimSrc.includes('®'));
});

test('PROMPT MAIN FIX: Link Admin — CORS preflight/headers, missing ADMIN_TOKEN error, health, adminGetStats, adminGetUsers, and all Admin POST actions', async (t) => {
  const prevEnv = {
    ADMIN_TOKEN: process.env.ADMIN_TOKEN,
    ADMIN_CODE: process.env.ADMIN_CODE,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
  };
  const ts = Date.now();
  const token = `tok_link_admin_${ts}`;
  const adminEmail = `owner_link_${ts}@aqari.test`;
  const userActive = `user_active_${ts}@aqari.test`;
  const userExpiring24h = `user_exp24_${ts}@aqari.test`;
  const userExpiring5d = `user_exp5d_${ts}@aqari.test`;

  process.env.ADMIN_TOKEN = token;
  process.env.ADMIN_CODE = `code_${ts}`;
  process.env.ADMIN_EMAIL = adminEmail;

  await seedTestStoreUser(userActive, {
    email: userActive,
    name: 'Active User',
    plan: 'pro',
    analyses_total: 100,
    analyses_used: 10,
    analyses_left: 90,
    extra_credits: 25,
    license_start: ts - 5 * 86_400_000,
    license_end: ts + 25 * 86_400_000,
    status: 'active',
  });
  await seedTestStoreUser(userExpiring24h, {
    email: userExpiring24h,
    name: 'Exp24 User',
    plan: 'starter',
    analyses_total: 30,
    analyses_used: 5,
    analyses_left: 25,
    license_start: ts - 29 * 86_400_000,
    license_end: ts + 12 * 3600_000,
    status: 'active',
  });
  await seedTestStoreUser(userExpiring5d, {
    email: userExpiring5d,
    name: 'Exp5d User',
    plan: 'starter',
    analyses_total: 30,
    analyses_used: 0,
    analyses_left: 30,
    license_start: ts - 25 * 86_400_000,
    license_end: ts + 5 * 86_400_000,
    status: 'active',
  });

  t.after(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await deleteTestUsers(adminEmail, userActive, userExpiring24h, userExpiring5d);
  });

  const adminOrigin = 'https://admin-aqari2.vercel.app';
  const localOrigin = 'http://localhost:5173';

  // 1. OPTIONS preflight returns 200 with CORS headers & zero auth check
  for (const orig of [adminOrigin, localOrigin]) {
    const preflight = await invokeApi({
      action: 'adminGetStats',
      method: 'OPTIONS',
      headers: { origin: orig },
    });
    assert.equal(preflight.statusCode, 200);
    assert.equal(preflight.headers['Access-Control-Allow-Origin'], orig);
    assert.equal(preflight.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
    assert.equal(
      preflight.headers['Access-Control-Allow-Headers'],
      'Content-Type, Authorization, x-admin-token'
    );
  }

  // 2. health returns { ok: true, time } + CORS headers
  const healthRes = await invokeApi({
    action: 'health',
    method: 'GET',
    headers: { origin: adminOrigin },
  });
  assert.equal(healthRes.statusCode, 200);
  assert.equal(healthRes.headers['Access-Control-Allow-Origin'], adminOrigin);
  assert.equal(healthRes.data.ok, true);
  assert.ok(typeof healthRes.data.time === 'string' && healthRes.data.time.length > 10);

  // 3. Missing ADMIN_TOKEN in Vercel Main returns clear error WITH CORS headers (never Failed to fetch)
  process.env.ADMIN_TOKEN = '';
  const missingTokenRes = await invokeApi({
    action: 'adminGetStats',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': 'some-client-token' },
    body: {},
  });
  assert.equal(missingTokenRes.statusCode, 503);
  assert.equal(missingTokenRes.headers['Access-Control-Allow-Origin'], adminOrigin);
  assert.equal(missingTokenRes.data.ok, false);
  assert.equal(missingTokenRes.data.error, 'ADMIN_TOKEN missing in Vercel Main');
  process.env.ADMIN_TOKEN = token;

  // 4. adminGetStats via POST with x-admin-token returns full stats + CORS
  const { clearAdminStatsCacheForTest } = await import('../api/app');
  clearAdminStatsCacheForTest();
  const statsRes = await invokeApi({
    action: 'adminGetStats',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: {},
  });
  assert.equal(statsRes.statusCode, 200);
  assert.equal(statsRes.headers['Access-Control-Allow-Origin'], adminOrigin);
  assert.equal(statsRes.data.ok, true);
  assert.ok(typeof statsRes.data.totalUsers === 'number' && statsRes.data.totalUsers >= 3);
  assert.ok(typeof statsRes.data.activePlans === 'number' && statsRes.data.activePlans >= 3);
  assert.ok(typeof statsRes.data.expiring24h === 'number' && statsRes.data.expiring24h >= 1);
  assert.ok(typeof statsRes.data.expiring7d === 'number' && statsRes.data.expiring7d >= 2);
  assert.ok(typeof statsRes.data.totalRevenue === 'number');
  assert.ok(typeof statsRes.data.totalPieces === 'number' && statsRes.data.totalPieces >= 145);
  assert.ok(typeof statsRes.data.pendingEnterprise === 'number');
  assert.ok(typeof statsRes.data.unreadInbox === 'number');

  // 5. adminGetUsers via POST with x-admin-token returns { ok: true, users }
  const usersRes = await invokeApi({
    action: 'adminGetUsers',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { query: `${ts}@aqari.test` },
  });
  assert.equal(usersRes.statusCode, 200);
  assert.equal(usersRes.headers['Access-Control-Allow-Origin'], adminOrigin);
  assert.equal(usersRes.data.ok, true);
  assert.ok(Array.isArray(usersRes.data.users) && usersRes.data.users.length === 3);

  // 6. All Admin POST actions succeed with x-admin-token + return { ok: true } + CORS
  const actPlanRes = await invokeApi({
    action: 'admin-activate-plan',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { email: userActive, plan: 'SOVEREIGN', period: 'monthly', reason: 'Link test activation' },
  });
  assert.equal(actPlanRes.statusCode, 200);
  assert.equal(actPlanRes.headers['Access-Control-Allow-Origin'], adminOrigin);
  assert.equal(actPlanRes.data.ok, true);

  const extendRes = await invokeApi({
    action: 'admin-extend',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { email: userActive, days: 15, reason: 'Link test extend' },
  });
  assert.equal(extendRes.statusCode, 200);
  assert.equal(extendRes.data.ok, true);

  const entRes = await invokeApi({
    action: 'admin-add-entitlement',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { email: userActive, pieces: 40, days: 5, reason: 'Link test entitlement' },
  });
  assert.equal(entRes.statusCode, 200);
  assert.equal(entRes.data.ok, true);
  assert.equal(entRes.data.credits_added, 40);

  const lockRes = await invokeApi({
    action: 'admin-lock',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { email: userExpiring5d, locked: true, reason: 'Link test lock' },
  });
  assert.equal(lockRes.statusCode, 200);
  assert.equal(lockRes.data.ok, true);
  assert.equal(lockRes.data.locked, true);

  const maintRes = await invokeApi({
    action: 'admin-set-maintenance',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { maintenance: false, reason: 'Link test maintenance check' },
  });
  assert.equal(maintRes.statusCode, 200);
  assert.equal(maintRes.data.ok, true);

  const replyRes = await invokeApi({
    action: 'admin-reply-inbox',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { email: userActive, message: 'Analyst desk test reply', reason: 'Link test reply' },
  });
  assert.equal(replyRes.statusCode, 200);
  assert.equal(replyRes.data.ok, true);

  const manualVerifyRes = await invokeApi({
    action: 'admin-manual-verify',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: {
      email: userExpiring24h,
      transaction_id: `txn_link_verify_${ts}`,
      packId: 'pack_25',
      reason: 'Link test manual verify',
    },
  });
  assert.equal(manualVerifyRes.statusCode, 200);
  assert.equal(manualVerifyRes.data.ok, true);

  const auditRes = await invokeApi({
    action: 'adminGetAuditLog',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { page: 1, limit: 20 },
  });
  assert.equal(auditRes.statusCode, 200);
  assert.equal(auditRes.data.ok, true);
  assert.ok(Array.isArray(auditRes.data.logs) && auditRes.data.logs.length > 0);
  assert.ok(Array.isArray(auditRes.data.entries) && auditRes.data.entries.length === auditRes.data.logs.length);

  const benchAiRes = await invokeApi({
    action: 'refreshBenchmarksAI',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { disableAi: true, reason: 'Link test AI refresh' },
  });
  assert.equal(benchAiRes.statusCode, 200);
  assert.equal(benchAiRes.data.ok, true);

  // 7. ADMIN_TOKEN_MISMATCH returns 401 with CORS (never empty / Failed to fetch)
  const mismatchHdr = await invokeApi({
    action: 'adminGetStats',
    method: 'GET',
    headers: { origin: 'https://new-admin-preview.vercel.app', 'x-admin-token': 'wrong-token-xyz' },
  });
  assert.equal(mismatchHdr.statusCode, 401);
  assert.equal(mismatchHdr.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(mismatchHdr.data.ok, false);
  assert.equal(mismatchHdr.data.error, 'ADMIN_TOKEN_MISMATCH');

  const mismatchBody = await invokeApi({
    action: 'adminGetStats',
    method: 'POST',
    headers: { origin: 'https://some-random-domain.example' },
    body: { adminToken: 'wrong-body-token' },
  });
  assert.equal(mismatchBody.statusCode, 401);
  assert.equal(mismatchBody.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(mismatchBody.data.ok, false);
  assert.equal(mismatchBody.data.error, 'ADMIN_TOKEN_MISMATCH');

  // 8. body.adminToken succeeds and returns nested { ok: true, stats: { ... } }
  const bodyAuthStats = await invokeApi({
    action: 'adminGetStats',
    method: 'POST',
    headers: { origin: 'https://some-random-domain.example' },
    body: { adminToken: token },
  });
  assert.equal(bodyAuthStats.statusCode, 200);
  assert.equal(bodyAuthStats.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(bodyAuthStats.data.ok, true);
  assert.ok(bodyAuthStats.data.stats);
  assert.equal(typeof bodyAuthStats.data.stats.totalUsers, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.activePlans, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.expiring24h, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.expiring7d, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.totalRevenue, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.totalPieces, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.pendingEnterprise, 'number');
  assert.equal(typeof bodyAuthStats.data.stats.unreadInbox, 'number');

  // 9. adminGetUsers pagination (limit 20 default, page, hasMore)
  const pagedUsers = await invokeApi({
    action: 'adminGetUsers',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { query: `${ts}@aqari.test`, page: 1, limit: 2 },
  });
  assert.equal(pagedUsers.statusCode, 200);
  assert.equal(pagedUsers.data.ok, true);
  assert.equal(pagedUsers.data.limit, 2);
  assert.equal(pagedUsers.data.total, 3);
  assert.equal(pagedUsers.data.hasMore, true);
  assert.equal(pagedUsers.data.users.length, 2);

  // 10. .npmrc + 30s clock + Mobile Clear Top Bar & 2-line Launch Offer + 2-line Benchmark checks
  const fs = await import('node:fs');
  const path = await import('node:path');
  const npmrc = fs.readFileSync(path.resolve('.npmrc'), 'utf8');
  assert.ok(npmrc.includes('legacy-peer-deps=true'));
  const heroSrc = fs.readFileSync(path.resolve('src/components/Hero.tsx'), 'utf8');
  assert.ok(heroSrc.includes('setInterval(updateTimes, 30000)'));
  assert.ok(!heroSrc.includes('setInterval(updateTimes, 1000)'));
  const navSrc = fs.readFileSync(path.resolve('src/components/Navbar.tsx'), 'utf8');
  assert.ok(navSrc.includes('h-[44px]') && navSrc.includes('break-all') && navSrc.includes('handleCopyEmail'));
  assert.ok(navSrc.includes('text-[13px] leading-snug font-semibold py-2 px-3 text-center'));
  const marqueeSrc = fs.readFileSync(path.resolve('src/components/MarqueeTicker.tsx'), 'utf8');
  assert.ok(marqueeSrc.includes('md:hidden px-3 py-1 text-center'));
  assert.ok(marqueeSrc.includes('PUBLIC MARKET REPORTS / NUMBEO / GLOBAL PROPERTY GUIDE'));

  // 11. vercel.json /api/(.*) CORS headers & Access-Control-Max-Age: 86400
  const vercelJson = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  const apiCorsRule = vercelJson.headers?.find((h: any) => h.source === '/api/(.*)');
  assert.ok(apiCorsRule, 'vercel.json must define /api/(.*) CORS headers');
  assert.ok(apiCorsRule.headers.some((h: any) => h.key === 'Access-Control-Allow-Origin' && h.value === '*'));
  assert.ok(apiCorsRule.headers.some((h: any) => h.key === 'Access-Control-Allow-Methods' && h.value === 'GET, POST, OPTIONS'));
  assert.ok(
    apiCorsRule.headers.some(
      (h: any) => h.key === 'Access-Control-Allow-Headers' && h.value.includes('x-admin-token')
    )
  );
  assert.equal(mismatchBody.headers['Access-Control-Max-Age'], '86400');

  // 12. adminDemoAnalyze: wrong token -> 401 w/ CORS; valid token -> demo:true, watermark, all packages unlocked, 0 pieces deducted
  const demoBad = await invokeApi({
    action: 'adminDemoAnalyze',
    method: 'POST',
    headers: { origin: 'https://some-random-domain.example', 'x-admin-token': 'wrong-tok' },
    body: { city: 'Dubai', price: 650000, area: 140, type: 'Apartment' },
  });
  assert.equal(demoBad.statusCode, 401);
  assert.equal(demoBad.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(demoBad.data.error, 'ADMIN_TOKEN_MISMATCH');

  const demoOk = await invokeApi({
    action: 'adminDemoAnalyze',
    method: 'POST',
    headers: { origin: 'https://some-random-domain.example', 'x-admin-token': token },
    body: { city: 'Dubai', price: 650000, area: 140, type: 'Apartment', title: 'Demo Marina Tower' },
  });
  assert.equal(demoOk.statusCode, 200);
  assert.equal(demoOk.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(demoOk.headers['Access-Control-Max-Age'], '86400');
  assert.equal(demoOk.data.ok, true);
  assert.equal(demoOk.data.demo, true);
  assert.equal(demoOk.data.watermark, 'نسخة تجريبية - للعرض فقط');
  assert.equal(demoOk.data.piecesDeducted, 0);
  assert.equal(demoOk.data.expiryChecked, false);
  assert.equal(demoOk.data.paddleRequired, false);
  assert.deepEqual(demoOk.data.unlockedPackages, ['starter', 'professional', 'sovereign']);
  assert.equal(demoOk.data.unlockedFeatures.starter, true);
  assert.equal(demoOk.data.unlockedFeatures.professional, true);
  assert.equal(demoOk.data.unlockedFeatures.sovereign, true);
  assert.equal(demoOk.data.result.title, 'Demo Marina Tower');
  assert.equal(demoOk.data.result.demo, true);
  assert.equal(demoOk.data.result.realIrr.valid, true);
  assert.equal(demoOk.data.analysis.realIrr.valid, true);
  assert.ok(typeof demoOk.data.result.capRate === 'number');
  assert.ok(typeof demoOk.data.result.cashOnCash === 'number');
  assert.ok(demoOk.data.result.priceEstimate && demoOk.data.result.benchmark);
  assert.ok(demoOk.data.result.risk && demoOk.data.result.charts);

  // 13. Real Enterprise request -> adminGetEnterpriseRequests -> admin-approve-enterprise -> admin-reject-enterprise
  const { appendEnterpriseInquiryToDb } = await import('../lib/serverStore');
  const entReqId = `ent_req_${ts}`;
  const entEmail = `corp_ent_${ts}@aqari.test`;
  await appendEnterpriseInquiryToDb({
    id: entReqId,
    corporateEmail: entEmail,
    company: 'Test Institutional Holdings',
    status: 'pending',
    createdAt: new Date(ts).toISOString(),
  });

  const entListRes = await invokeApi({
    action: 'adminGetEnterpriseRequests',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { page: 1, limit: 20 },
  });
  assert.equal(entListRes.statusCode, 200);
  assert.equal(entListRes.data.ok, true);
  assert.ok(entListRes.data.requests.some((r: any) => r.id === entReqId));

  const approveRes = await invokeApi({
    action: 'admin-approve-enterprise',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { requestId: entReqId, email: entEmail, plan: 'Enterprise Custom', pieces: 999, days: 30 },
  });
  assert.equal(approveRes.statusCode, 200);
  assert.equal(approveRes.data.ok, true);
  assert.equal(approveRes.data.activated, true);
  assert.equal(approveRes.data.pieces, 999);
  assert.equal(approveRes.data.request?.status, 'approved');
  assert.equal(approveRes.data.user?.plan, 'enterprise');
  await deleteTestUsers(entEmail);

  const rejectReqId = `ent_rej_${ts}`;
  await appendEnterpriseInquiryToDb({
    id: rejectReqId,
    corporateEmail: `rej_${ts}@aqari.test`,
    company: 'Reject Corp',
    status: 'pending',
    createdAt: new Date(ts).toISOString(),
  });
  const rejectRes = await invokeApi({
    action: 'admin-reject-enterprise',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { requestId: rejectReqId, reason: 'Duplicate inquiry' },
  });
  assert.equal(rejectRes.statusCode, 200);
  assert.equal(rejectRes.data.ok, true);
  assert.equal(rejectRes.data.status, 'rejected');

  // 14. admin-unlock + adminGetInbox + admin-set-maintenance {on} + AdminDashboard no auto-logout
  const unlockRes = await invokeApi({
    action: 'admin-unlock',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { email: userExpiring5d, reason: 'Verified active' },
  });
  assert.equal(unlockRes.statusCode, 200);
  assert.equal(unlockRes.data.ok, true);
  assert.equal(unlockRes.data.locked, false);
  assert.equal(unlockRes.data.status, 'active');

  const inboxRes = await invokeApi({
    action: 'adminGetInbox',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { page: 1, limit: 20 },
  });
  assert.equal(inboxRes.statusCode, 200);
  assert.equal(inboxRes.data.ok, true);
  assert.ok(Array.isArray(inboxRes.data.messages) && inboxRes.data.messages.length >= 1);

  const maintOnRes = await invokeApi({
    action: 'admin-set-maintenance',
    method: 'POST',
    headers: { origin: adminOrigin, 'x-admin-token': token },
    body: { on: false },
  });
  assert.equal(maintOnRes.statusCode, 200);
  assert.equal(maintOnRes.data.ok, true);

  const adminDashSrc = fs.readFileSync(path.resolve('src/components/AdminDashboard.tsx'), 'utf8');
  const unauthFnMatch = adminDashSrc.match(/const handleAdminUnauthorized =[\s\S]{0,220};/);
  assert.ok(unauthFnMatch && !unauthFnMatch[0].includes('setAdminAuthenticated(false)'), 'AdminDashboard must NOT auto-logout on API error');
});





