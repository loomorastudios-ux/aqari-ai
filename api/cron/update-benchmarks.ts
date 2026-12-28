// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import { requireAdmin } from '../../lib/auth.js';
import { runAiBenchmarkResearch } from '../../lib/benchmarkUpdater.js';
import { BENCHMARKS } from '../../lib/marketBenchmarks.js';
import {
  getLiveCityBenchmarksFromDb,
  appendBenchmarkChangeLogToDb,
  appendAdminAuditLogToDb,
  createNotificationInDb,
} from '../../lib/serverStore.js';

function getEnv(key: string): string {
  try {
    return typeof process !== 'undefined' && process?.env ? String(process.env[key] || '') : '';
  } catch {
    return '';
  }
}

function verifyCronAuth(req: any): boolean {
  const cronSecret = getEnv('CRON_SECRET').replace(/^["']|["']$/g, '').trim();
  if (!cronSecret) return false;
  const rawAuth = String(req?.headers?.authorization || req?.headers?.Authorization || '');
  if (!rawAuth.startsWith('Bearer ')) return false;
  const token = rawAuth.slice(7).trim();
  if (!token) return false;
  try {
    const a = Buffer.from(token, 'utf8');
    const b = Buffer.from(cronSecret, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export default async function handler(req: any, res: any) {
  try {
    res?.setHeader?.('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (!verifyCronAuth(req)) {
      const adminAuth = await requireAdmin(req);
      if (!adminAuth.ok) {
        return res.status(401).json({ ok: false, success: false, error: 'unauthorized' });
      }
    }

    const beforeList = await getLiveCityBenchmarksFromDb().catch(() => [...BENCHMARKS]);
    const force = req?.query?.force === 'true' || req?.body?.force === true;
    const result = await runAiBenchmarkResearch({ force });
    const afterList = result.liveBenchmarks || beforeList;

    const changes: Array<{ city: string; field: string; old: any; new: any; source: string; date: string }> = [];
    for (const after of afterList) {
      const prev = beforeList.find((b) => b.city.toLowerCase() === after.city.toLowerCase());
      if (!prev) continue;
      const fields: Array<keyof typeof after> = [
        'pricePerSqmUSD',
        'grossYield',
        'avgCapRate',
        'avgRentYield',
        'transferTax',
        'benchmarkInflationPct',
        'goldenVisa',
        'rentalGrowthYoY',
      ];
      for (const f of fields) {
        if (
          (prev as any)[f] !== undefined &&
          (after as any)[f] !== undefined &&
          String((prev as any)[f]) !== String((after as any)[f])
        ) {
          const entry = {
            city: after.city,
            field: String(f),
            old: (prev as any)[f],
            new: (after as any)[f],
            source: after.sourceName || 'Verified Benchmark',
            date: new Date().toISOString(),
          };
          changes.push(entry);
          await appendBenchmarkChangeLogToDb(entry).catch(() => {});
        }
      }
    }

    await appendAdminAuditLogToDb({
      action: 'benchmark_auto_update',
      adminEmail: 'cron:update-benchmarks',
      targetEmail: 'system:benchmarks',
      reason: result.unavailable
        ? '7-day benchmark cron kept previous verified values (fetch unavailable)'
        : `7-day benchmark cron finished (${result.queue.length} queued, ${changes.length} changed)`,
      details: { unavailable: result.unavailable, skipped: Boolean(result.skipped), changesCount: changes.length },
    }).catch(() => {});

    await createNotificationInDb({
      user_email: 'loomorastudios@gmail.com',
      type: 'benchmark_update',
      title: result.unavailable
        ? 'Weekly Benchmarks Warning'
        : `Weekly Benchmarks Checked (${result.queue.length} queued)`,
      body: result.message,
      link: '/admin',
    }).catch(() => {});

    return res.status(200).json({
      ok: true,
      success: true,
      ranAt: new Date().toISOString(),
      unavailable: result.unavailable,
      skipped: Boolean(result.skipped),
      queued: result.queue.length,
      changesCount: changes.length,
      message: result.message,
    });
  } catch (err: any) {
    console.error('/api/cron/update-benchmarks error:', err);
    return res.status(500).json({ ok: false, success: false, error: err?.message || 'Benchmark cron failed' });
  }
}
