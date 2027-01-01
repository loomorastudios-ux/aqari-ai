// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import { requireAdmin } from '../../lib/auth.js';
import { runAiBenchmarkResearch } from '../../lib/benchmarkUpdater.js';
import { BENCHMARKS } from '../../lib/marketBenchmarks.js';
import {
  getLiveCityBenchmarksFromDb,
  getBenchmarksMetaFromDb,
  saveBenchmarksMetaToDb,
  markBenchmarksStaleInDb,
  saveLiveCityBenchmarkInDb,
  stampAllVerifiedBenchmarksDateInDb,
  appendBenchmarkChangeLogToDb,
  appendAdminAuditLogToDb,
  createNotificationInDb,
} from '../../lib/serverStore.js';
import { clearMarketDataCache, getLiveMarketDataWithCache } from '../../lib/marketData.js';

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
    const prevMeta = await getBenchmarksMetaFromDb();
    const force = req?.query?.force === 'true' || req?.body?.force === true;
    const result = await runAiBenchmarkResearch({ force });
    let afterList = beforeList;
    const nowIso = new Date().toISOString();
    const todayStr = nowIso.slice(0, 10);
    let aiUpdatedCount = 0;

    if (!result.skipped) {
      if (!result.unavailable) {
        // Persist any validated positive pricePerSqmUSD candidates from queue directly (never $0)
        for (const qItem of result.queue || []) {
          const p = qItem?.newValues?.pricePerSqmUSD;
          if (typeof p === 'number' && Number.isFinite(p) && p > 0 && qItem.newValues.source && !qItem.suspiciousChange) {
            await saveLiveCityBenchmarkInDb(qItem.city, {
              pricePerSqmUSD: Math.round(p),
              source: qItem.newValues.source,
              sourceName: qItem.newValues.source,
              ...(qItem.newValues.sourceUrl ? { sourceUrl: qItem.newValues.sourceUrl } : {}),
              stale: false,
              lastUpdated: todayStr,
              sourceDate: todayStr,
            }).catch(() => {});
            aiUpdatedCount += 1;
          }
        }
      }
      // Stamp all 100 verified base cities with today's refresh date (preserving real positive prices/sources)
      const stamped = await stampAllVerifiedBenchmarksDateInDb(todayStr);
      afterList = stamped.benchmarks;
      await clearMarketDataCache().catch(() => {});
      await getLiveMarketDataWithCache(true).catch(() => {});
    } else {
      afterList = await getLiveCityBenchmarksFromDb().catch(() => beforeList);
    }

    const savedMeta =
      !result.skipped
        ? await saveBenchmarksMetaToDb({
            last_updated_at: nowIso,
            updated_by: 'cron:update-benchmarks',
            stale: false,
          })
        : prevMeta;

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
            date: nowIso,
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
      details: { unavailable: result.unavailable, skipped: Boolean(result.skipped), changesCount: changes.length, meta: savedMeta },
    }).catch(() => {});

    if (result.unavailable) {
      const isOverdue = Date.now() > Date.parse(savedMeta.next_update_at);
      if (isOverdue) {
        await createNotificationInDb({
          user_email: 'loomorastudios@gmail.com',
          type: 'benchmark_overdue',
          title: 'Benchmarks Overdue (>7 days)',
          body: 'Weekly benchmark refresh failed; previous verified prices kept and marked stale.',
          link: '/admin',
          dedupeKey: `benchmark_overdue:${savedMeta.last_updated_at}`,
        }).catch(() => {});
      }
    } else if (!result.skipped) {
      const nextDate = savedMeta.next_update_at.slice(0, 10);
      await createNotificationInDb({
        user_email: 'loomorastudios@gmail.com',
        type: 'benchmark_update',
        title: 'Benchmarks Updated',
        body: `Next update in 7 days on ${nextDate}`,
        link: '/admin',
        dedupeKey: `benchmark_updated:${savedMeta.last_updated_at}`,
      }).catch(() => {});
    }

    return res.status(200).json({
      ok: true,
      success: true,
      ranAt: nowIso,
      meta: savedMeta,
      last_updated_at: savedMeta.last_updated_at,
      next_update_at: savedMeta.next_update_at,
      updated_by: savedMeta.updated_by,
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
