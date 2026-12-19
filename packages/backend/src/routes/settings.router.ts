import fs from 'node:fs';
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDatabase, isDatabaseHealthy } from '../database/database.js';
import { repositoryMonitorService } from '../services/monitoring/repository.monitor.service.js';
import { githubAccountService } from '../services/github/github.account.service.js';
import { aiService } from '../modules/ai/ai.service.js';
import { s3EvidenceService } from '../services/aws/s3-evidence.service.js';
import { ALL_ANALYSIS_RULES } from '../services/analyzer/rules/index.js';
import { ANALYZER_CONSTANTS } from '../services/analyzer/analyzer.constants.js';
import { getRecentDiagnosticEvents, recordDiagnosticEvent } from '../services/diagnostics/runtime-diagnostics.js';
import { AppError } from '../middleware/errorHandler.js';
import type { SystemHealthStatus } from '@deploypulse/shared';

const UpdateMonitoringSettingsSchema = z.object({
  pollIntervalSeconds: z.number().int().min(10).max(3600)
});

function sanitizeUrlWithoutCredentials(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.username = '';
    parsed.password = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return 'configured';
  }
}

function getSettingValue(key: string): string | null {
  try {
    const db = getDatabase();
    const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  } catch {
    return null;
  }
}

function upsertSettingValue(key: string, value: string): string {
  const updatedAt = new Date().toISOString();
  const db = getDatabase();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, updatedAt);
  return updatedAt;
}

function getTableCount(tableName: string): number {
  try {
    const db = getDatabase();
    const row = db.prepare(`SELECT COUNT(*) as count FROM ${tableName}`).get() as { count: number } | undefined;
    return row?.count ?? 0;
  } catch {
    return 0;
  }
}

function getLatestAnalysisTimestamp(): string | null {
  try {
    const db = getDatabase();
    const row = db.prepare('SELECT MAX(created_at) as latest FROM analyses').get() as { latest: string | null } | undefined;
    return row?.latest ?? null;
  } catch {
    return null;
  }
}

function getDatabaseFileSizeBytes(): number | null {
  try {
    if (!config.databasePath || config.databasePath === ':memory:') return null;
    if (!fs.existsSync(config.databasePath)) return null;
    return fs.statSync(config.databasePath).size;
  } catch {
    return null;
  }
}

function mapGitHubHealthStatus(): SystemHealthStatus {
  if (!config.githubToken) return 'NOT_CONFIGURED';
  const cached = githubAccountService.getCachedStatus();
  if (!cached) return 'UNKNOWN';
  switch (cached.state) {
    case 'CONNECTED':
      return 'HEALTHY';
    case 'NOT_CONFIGURED':
      return 'NOT_CONFIGURED';
    case 'RATE_LIMITED':
    case 'ACCOUNT_MISMATCH':
    case 'INSUFFICIENT_PERMISSIONS':
      return 'DEGRADED';
    case 'AUTHENTICATION_FAILED':
    case 'NETWORK_ERROR':
    case 'API_UNAVAILABLE':
      return 'ERROR';
    default:
      return 'UNKNOWN';
  }
}

export function createSettingsRouter(): Router {
  const router = Router();

  router.get('/settings/overview', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const dbHealthy = isDatabaseHealthy();
      const monitorStatus = repositoryMonitorService.getStatus();
      const aiStatus = await aiService.getStatus();
      const awsStatus = await s3EvidenceService.getStatus(false);
      const savedPoll = getSettingValue('monitoring.pollIntervalSeconds');
      const pollIntervalSeconds = savedPoll ? parseInt(savedPoll, 10) : repositoryMonitorService.getPollIntervalSeconds();
      const cachedGithub = githubAccountService.getCachedStatus();
      const githubStatus = mapGitHubHealthStatus();
      const checkedAt = new Date().toISOString();

      const ollamaHealthStatus: SystemHealthStatus = !config.ollamaEnabled
        ? 'NOT_CONFIGURED'
        : aiStatus.runtimeAvailable && aiStatus.modelAvailable
          ? 'HEALTHY'
          : aiStatus.runtimeAvailable
            ? 'DEGRADED'
            : 'UNAVAILABLE';

      const storageHealthStatus: SystemHealthStatus = !dbHealthy
        ? 'ERROR'
        : awsStatus.configured
          ? awsStatus.reachable === false
            ? 'DEGRADED'
            : 'HEALTHY'
          : 'HEALTHY';

      recordDiagnosticEvent(
        'health',
        dbHealthy ? 'info' : 'error',
        'SETTINGS_OVERVIEW_CHECK',
        `Overview checked (db=${dbHealthy ? 'HEALTHY' : 'ERROR'}, github=${githubStatus}, ollama=${ollamaHealthStatus}).`
      );

      res.json({
        checkedAt,
        runtime: {
          version: config.appVersion,
          nodeVersion: process.version,
          environment: config.nodeEnv,
          uptimeSeconds: Math.floor(process.uptime())
        },
        database: {
          healthy: dbHealthy,
          status: (dbHealthy ? 'HEALTHY' : 'ERROR') as SystemHealthStatus,
          type: 'SQLite',
          journalMode: 'WAL',
          sizeBytes: getDatabaseFileSizeBytes()
        },
        github: {
          tokenConfigured: Boolean(config.githubToken),
          configuredUsername: config.githubUsername || null,
          configuredRepository: config.githubTargetRepo || null,
          state: cachedGithub?.state || (config.githubToken ? 'UNKNOWN' : 'NOT_CONFIGURED'),
          status: githubStatus,
          authenticatedUser: cachedGithub?.authenticatedUser || null,
          lastCheckedAt: cachedGithub?.checkedAt || null
        },
        monitoring: {
          running: monitorStatus.isRunning,
          status: (monitorStatus.isRunning ? 'HEALTHY' : 'DISCONNECTED') as SystemHealthStatus,
          pollIntervalSeconds,
          lastSyncAt: monitorStatus.lastSyncAt,
          lastSuccessfulSyncAt: monitorStatus.lastSuccessfulSyncAt || monitorStatus.lastSyncAt,
          lastError: monitorStatus.lastError || null,
          rateLimitPausedUntil: monitorStatus.rateLimitPausedUntil || null,
          etagEnabled: true,
          monitoredReposCount: monitorStatus.monitoredCount
        },
        ai: {
          enabled: config.ollamaEnabled,
          status: ollamaHealthStatus,
          runtimeAvailable: aiStatus.runtimeAvailable,
          modelAvailable: aiStatus.modelAvailable,
          modelName: aiStatus.modelName,
          baseUrl: sanitizeUrlWithoutCredentials(config.ollamaBaseUrl),
          lastSuccessfulInferenceAt: aiStatus.lastSuccessfulInferenceAt || null,
          queue: aiStatus.queue
        },
        diagnostics: {
          status: 'HEALTHY' as SystemHealthStatus,
          analyzerVersion: ANALYZER_CONSTANTS.VERSION,
          registeredRulesCount: ALL_ANALYSIS_RULES.length,
          categoriesCount: ANALYZER_CONSTANTS.ALL_CATEGORIES.length,
          lastAnalysisAt: getLatestAnalysisTimestamp()
        },
        storage: {
          status: storageHealthStatus,
          sqliteSizeBytes: getDatabaseFileSizeBytes(),
          awsConfigured: awsStatus.configured,
          awsStatus: (awsStatus.configured ? (awsStatus.reachable === false ? 'DEGRADED' : 'HEALTHY') : 'NOT_CONFIGURED') as SystemHealthStatus,
          awsRegion: awsStatus.region,
          awsBucketConfigured: Boolean(awsStatus.bucket),
          awsPrefix: awsStatus.prefix,
          awsArchivedCount: awsStatus.archivedCount,
          awsLastArchiveAt: awsStatus.lastArchiveAt,
          wormSupported: false
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/settings/monitoring', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const status = repositoryMonitorService.getStatus();
      const savedPoll = getSettingValue('monitoring.pollIntervalSeconds');
      const pollIntervalSeconds = savedPoll ? parseInt(savedPoll, 10) : repositoryMonitorService.getPollIntervalSeconds();

      res.json({
        running: status.isRunning,
        pollIntervalSeconds,
        minPollIntervalSeconds: 10,
        maxPollIntervalSeconds: 3600,
        etagConditionalRequests: true,
        lastSyncAt: status.lastSyncAt,
        lastSuccessfulSyncAt: status.lastSuccessfulSyncAt || status.lastSyncAt,
        lastError: status.lastError || null,
        rateLimitPausedUntil: status.rateLimitPausedUntil || null,
        monitoredReposCount: status.monitoredCount,
        totalReposCount: status.totalRepositories,
        tokenConfigured: Boolean(config.githubToken)
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/settings/monitoring', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = UpdateMonitoringSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(new AppError('pollIntervalSeconds must be an integer between 10 and 3600.', 400, 'INVALID_MONITORING_SETTINGS', parsed.error.issues));
      }

      const updatedAt = upsertSettingValue('monitoring.pollIntervalSeconds', String(parsed.data.pollIntervalSeconds));
      repositoryMonitorService.setPollIntervalSeconds(parsed.data.pollIntervalSeconds);

      res.json({
        success: true,
        pollIntervalSeconds: repositoryMonitorService.getPollIntervalSeconds(),
        updatedAt
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/settings/diagnostics/rules', (_req: Request, res: Response) => {
    const rules = ALL_ANALYSIS_RULES.map((r) => ({
      id: r.id,
      category: r.category,
      name: r.name,
      description: r.description,
      specificity: r.specificity,
      matchStrength: r.severity,
      patternsCount: r.patterns.length,
      active: true,
      recommendations: r.defaultRecommendations
    }));

    const byCategory: Record<string, number> = {};
    for (const rule of rules) {
      byCategory[rule.category] = (byCategory[rule.category] || 0) + 1;
    }

    res.json({
      totalRules: rules.length,
      activeRules: rules.length,
      mutable: false,
      byCategory,
      rules
    });
  });

  router.get('/settings/security', (_req: Request, res: Response) => {
    res.json({
      controls: [
        {
          id: 'secret-redaction',
          name: 'CI Log & Prompt Secret Redaction',
          status: 'IMPLEMENTED',
          detail: 'Multi-pattern redaction strips GitHub tokens, AWS keys, Bearer headers, and private keys before persistence or LLM prompts.'
        },
        {
          id: 'input-validation',
          name: 'Schema & Path Validation',
          status: 'IMPLEMENTED',
          detail: 'Zod request validation and Code Studio path-traversal checks reject malformed inputs.'
        },
        {
          id: 'error-masking',
          name: 'Production Error Masking',
          status: 'IMPLEMENTED',
          detail: 'Centralized error handler suppresses raw internal stack traces in production mode.'
        },
        {
          id: 'multi-user-auth',
          name: 'Multi-User Authentication & Authorization',
          status: 'NOT_IMPLEMENTED',
          detail: 'Releascope targets single-team or controlled-network deployments.'
        },
        {
          id: 'os-sandboxing',
          name: 'OS-Level Code Studio Sandboxing',
          status: 'NOT_IMPLEMENTED',
          detail: 'Code Studio relies on path validation and AST/JSON/YAML checks rather than OS container isolation.'
        },
        {
          id: 's3-worm',
          name: 'S3 Object Lock / WORM Retention',
          status: 'NOT_IMPLEMENTED',
          detail: 'S3 archival generates SHA-256 digests with AES256 SSE-S3 encryption; retrieval-side hash verification and WORM retention are not configured.'
        }
      ],
      credentialsExposedToClient: false
    });
  });

  router.get('/settings/notifications', (_req: Request, res: Response) => {
    res.json({
      implemented: false,
      channels: [
        { id: 'email', label: 'Email Alerts', status: 'NOT_IMPLEMENTED' },
        { id: 'slack', label: 'Slack Webhook', status: 'NOT_IMPLEMENTED' },
        { id: 'webhook', label: 'Generic Webhook', status: 'NOT_IMPLEMENTED' }
      ],
      message: 'Outbound notification delivery channels are not implemented in this release.'
    });
  });

  router.get('/settings/data', (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json({
        databaseHealthy: isDatabaseHealthy(),
        storageType: 'SQLite (WAL)',
        counts: {
          analyses: getTableCount('analyses'),
          monitoredRepositories: getTableCount('monitored_repositories'),
          monitoredBranches: getTableCount('monitored_branches'),
          aiCommitAnalyses: getTableCount('ai_commit_analyses'),
          codeWorkspaces: getTableCount('code_workspaces')
        },
        exportSupported: true,
        bulkClearSupported: false
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/settings/data/export', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const db = getDatabase();
      const rows = db.prepare(
        `SELECT id, repo_owner, repo_name, run_id, job_id, workflow_name, branch, commit_sha,
                job_name, failure_category, severity, match_strength, summary, created_at
         FROM analyses
         ORDER BY created_at DESC
         LIMIT 500`
      ).all();

      const payload = {
        exportedAt: new Date().toISOString(),
        schema: 'releascope.analyses.export.v1',
        count: rows.length,
        analyses: rows
      };

      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="releascope-analyses-export.json"');
      res.send(JSON.stringify(payload, null, 2));
    } catch (err) {
      next(err);
    }
  });

  router.get('/settings/diagnostics', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const dbHealthy = isDatabaseHealthy();
      const aiStatus = await aiService.getStatus();
      const awsStatus = await s3EvidenceService.getStatus(false);
      const monitorStatus = repositoryMonitorService.getStatus();

      res.json({
        generatedAt: new Date().toISOString(),
        application: 'Releascope',
        version: config.appVersion,
        analyzerVersion: ANALYZER_CONSTANTS.VERSION,
        nodeVersion: process.version,
        environment: config.nodeEnv,
        checks: {
          database: dbHealthy ? 'HEALTHY' : 'ERROR',
          github: mapGitHubHealthStatus(),
          githubTokenConfigured: Boolean(config.githubToken),
          monitoringRunning: monitorStatus.isRunning,
          ollamaRuntime: !config.ollamaEnabled ? 'NOT_CONFIGURED' : (aiStatus.runtimeAvailable ? 'HEALTHY' : 'UNAVAILABLE'),
          ollamaModel: !config.ollamaEnabled ? 'NOT_CONFIGURED' : (aiStatus.modelAvailable ? 'HEALTHY' : 'UNAVAILABLE'),
          awsS3: awsStatus.configured ? (awsStatus.reachable === false ? 'DEGRADED' : 'HEALTHY') : 'NOT_CONFIGURED',
          awsS3Configured: awsStatus.configured
        },
        registeredRulesCount: ALL_ANALYSIS_RULES.length,
        recentEvents: getRecentDiagnosticEvents(20)
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const settingsRouter = createSettingsRouter();
