// © 2026 Loomora Studios - AQARI TERMINAL - All rights reserved. Unauthorized copying prohibited.
import crypto from 'crypto';
import fs from 'node:fs';
import { requireAdmin } from '../../lib/auth.js';
import {
  healthCheckStorage,
  getAllServerUsersFromDb,
  getFeedbackListFromDb,
  getOrdersListFromDb,
  getEnterpriseInquiriesFromDb,
  saveAuditReportToDb,
  getLastDailyAuditRunAtFromDb,
  saveLastDailyAuditRunAtToDb,
  appendAdminAuditLogToDb,
  createNotificationInDb,
  clearClientMaintenanceNotificationsInDb,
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

    const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;
    const force = req?.query?.force === 'true' || req?.body?.force === true;
    const lastRunIso = await getLastDailyAuditRunAtFromDb();
    if (!force && lastRunIso) {
      const lastRunMs = Date.parse(lastRunIso);
      if (Number.isFinite(lastRunMs) && Date.now() - lastRunMs < DAILY_INTERVAL_MS) {
        return res.status(200).json({
          ok: true,
          success: true,
          skipped: true,
          lastRunAt: lastRunIso,
          nextRunAt: new Date(lastRunMs + DAILY_INTERVAL_MS).toISOString(),
          message: 'Daily 24h security audit already ran within the last 24 hours.',
        });
      }
    }

    const started_at = new Date().toISOString();
    type AuditCheck = {
      name: string;
      category: 'internal' | 'external';
      status: 'pass' | 'fail' | 'warn';
      details: string;
      ms: number;
    };
    const checks: AuditCheck[] = [];
    const runCheck = async (
      name: string,
      category: 'internal' | 'external',
      fn: () => Promise<{ status: 'pass' | 'fail' | 'warn'; details: string }>
    ) => {
      const t0 = Date.now();
      try {
        const out = await fn();
        checks.push({ name, category, status: out.status, details: out.details, ms: Date.now() - t0 });
      } catch (err: any) {
        checks.push({ name, category, status: 'fail', details: String(err?.message || err).slice(0, 180), ms: Date.now() - t0 });
      }
    };

    await runCheck('redis_health', 'internal', async () => {
      const hc = await healthCheckStorage();
      return { status: hc.ok ? 'pass' : 'fail', details: hc.ok ? 'Redis reachable' : String(hc.error || 'Redis error') };
    });

    await runCheck('users_count', 'internal', async () => {
      const users = await getAllServerUsersFromDb();
      return { status: 'pass', details: `${users.length} users in database` };
    });

    await runCheck('orders_ledger', 'internal', async () => {
      const orders = await getOrdersListFromDb(500);
      return { status: 'pass', details: `${orders.length} orders recorded` };
    });

    await runCheck('feedback_split', 'internal', async () => {
      const fb = await getFeedbackListFromDb(200);
      return { status: 'pass', details: `${fb.length} isolated feedback records` };
    });

    await runCheck('enterprise_pending', 'internal', async () => {
      const ent = await getEnterpriseInquiriesFromDb();
      const pending = ent.filter((r: any) => String(r?.status || 'pending').toLowerCase() === 'pending').length;
      return { status: 'pass', details: `${pending} pending / ${ent.length} total enterprise inquiries` };
    });

    await runCheck('logo_assets', 'external', async () => {
      const reqFiles = ['public/logo-main.png', 'public/darzoniq-icon-v3-192.png', 'public/darzoniq-icon-v3-512.png'];
      const missing = reqFiles.filter((f) => !fs.existsSync(f));
      return {
        status: missing.length === 0 ? 'pass' : 'fail',
        details: missing.length === 0 ? 'DARZONIQ v3 icons verified' : `Missing: ${missing.join(', ')}`,
      };
    });

    // Clear stale client maintenance alerts after automated cycle
    await clearClientMaintenanceNotificationsInDb().catch(() => 0);

    const counts = checks.reduce(
      (acc, c) => {
        acc[c.status] += 1;
        return acc;
      },
      { pass: 0, fail: 0, warn: 0 }
    );
    const failedChecks = checks.filter((c) => c.status === 'fail');
    const warnChecks = checks.filter((c) => c.status === 'warn');
    const failedNames = failedChecks.map((c) => c.name);
    const failedDetails = failedChecks.map((c) => ({ name: c.name, details: c.details }));
    const failedSummaryText = failedChecks
      .map((c) => `${c.name}: ${c.details}`)
      .join('; ');
    const warnNames = warnChecks.map((c) => c.name);

    const finished_at = new Date().toISOString();
    const report = {
      id: `aud_rep_auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      created_at: finished_at,
      started_at,
      finished_at,
      summary: { total: checks.length, ...counts },
      checks,
      failed_checks: failedNames,
      failed_details: failedDetails,
      warn_checks: warnNames,
      triggered_by: 'cron:daily-audit',
      seen_at: null,
      hidden_from_security: false,
    };
    await saveAuditReportToDb(report);
    // Only the 24h server cron updates LAST_DAILY_AUDIT_RUN_KEY (manual audits never reset this timer)
    await saveLastDailyAuditRunAtToDb(finished_at);

    await appendAdminAuditLogToDb({
      action: 'auto_maintenance_audit',
      adminEmail: 'cron:daily-audit',
      targetEmail: 'system:audit',
      reason:
        failedChecks.length > 0
          ? `Daily 24h audit FAILED [${failedNames.join(', ')}]: ${failedSummaryText}`
          : `Daily 24h audit finished: ${counts.pass} pass, ${counts.warn} warn, ${counts.fail} fail`,
      details: {
        reportId: report.id,
        summary: report.summary,
        failed_checks: failedNames,
        failed_details: failedDetails,
        warn_checks: warnNames,
      },
    }).catch(() => {});

    await createNotificationInDb({
      user_email: 'loomorastudios@gmail.com',
      type: 'audit_report',
      title:
        failedChecks.length > 0
          ? `Daily Audit FAILED: ${failedNames.join(', ')}`
          : warnChecks.length > 0
          ? `Daily Audit Warning: ${warnNames.join(', ')}`
          : 'Daily Audit Report: All systems healthy',
      body:
        failedChecks.length > 0
          ? `Failed: ${failedSummaryText} | Pass: ${counts.pass} | Warn: ${counts.warn}`
          : `Pass: ${counts.pass} | Warn: ${counts.warn} | Fail: ${counts.fail}`,
      link: '/admin',
    }).catch(() => {});

    return res.status(200).json({ ok: true, success: true, report });
  } catch (err: any) {
    console.error('/api/cron/daily-audit error:', err);
    return res.status(500).json({ ok: false, success: false, error: err?.message || 'Daily audit cron failed' });
  }
}
