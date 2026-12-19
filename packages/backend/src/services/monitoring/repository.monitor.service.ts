import { config } from '../../config.js';
import { githubClient, GitHubClient } from '../github/github.client.js';
import { githubAccountService, GitHubAccountService } from '../github/github.account.service.js';
import {
  monitoringRepository,
  MonitoringRepository,
  StoredMonitoredRepo,
  StoredMonitoredBranch
} from '../../database/repositories/monitoring.repository.js';
import { aiQueueService, AiQueueService } from '../../modules/ai/ai-queue.service.js';
import type {
  MonitoredRepository,
  MonitoredBranch,
  MonitoringStatusResponse,
  MonitoringRepositoriesResponse,
  MonitoringEventsResponse,
  SyncMonitoringResponse,
  RateLimitInfo,
  ChangedFileDetail,
  AiAnalysisPolicy
} from '@deploypulse/shared';

interface RawGitHubBranch {
  name: string;
  commit: {
    sha: string;
  };
  protected?: boolean;
}

interface RawGitHubCommitListItem {
  sha: string;
  commit: {
    author: {
      name: string;
      email: string;
      date: string;
    };
    message: string;
  };
  parents: Array<{ sha: string }>;
}

interface RawGitHubCommitDetail {
  sha: string;
  commit: {
    author: {
      name: string;
      email: string;
      date: string;
    };
    message: string;
  };
  parents: Array<{ sha: string }>;
  stats?: {
    total: number;
    additions: number;
    deletions: number;
  };
  files?: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    changes: number;
    patch?: string;
  }>;
}

export class RepositoryMonitorService {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private isSyncing = false;
  private lastSyncAt: string | null = null;
  private lastSuccessfulSyncAt: string | null = null;
  private lastSyncError: string | null = null;
  private lastRateLimit: RateLimitInfo | undefined;
  private lastDiscoveryAt = 0;
  private etagCache = new Map<string, string>();
  private branchEtagCache = new Map<number, string>();
  private rateLimitPausedUntil = 0;
  private pollIntervalSeconds: number = config.githubPollIntervalSeconds;
  private readonly DISCOVERY_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  constructor(
    private readonly client: GitHubClient = githubClient,
    private readonly accountService: GitHubAccountService = githubAccountService,
    private readonly repository: MonitoringRepository = monitoringRepository,
    private readonly queue: AiQueueService = aiQueueService
  ) {
    try {
      this.rateLimitPausedUntil = this.repository.getRateLimitPausedUntil();
    } catch {
      this.rateLimitPausedUntil = 0;
    }
  }

  public getPollIntervalSeconds(): number {
    return this.pollIntervalSeconds;
  }

  public setPollIntervalSeconds(seconds: number): void {
    const clamped = Math.min(3600, Math.max(10, Math.round(seconds)));
    this.pollIntervalSeconds = clamped;
    if (this.isRunning) {
      this.scheduleNextSync(clamped * 1000);
    }
  }

  /**
   * Start continuous background monitoring scheduler
   */
  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log(`[DeployPulse Monitoring] Starting all-repository continuous monitoring (interval: ${this.pollIntervalSeconds}s)...`);

    // Perform initial synchronization immediately
    this.scheduleNextSync(100);
  }

  /**
   * Stop continuous monitoring gracefully
   */
  public stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    console.log('[DeployPulse Monitoring] Continuous repository monitoring stopped.');
  }

  /**
   * Schedule the next polling cycle using self-scheduling timeout to prevent cycle overlap
   */
  private scheduleNextSync(delayMs: number): void {
    if (!this.isRunning) return;
    if (this.timer) {
      clearTimeout(this.timer);
    }

    // Never schedule earlier than persistent rate limit recovery time
    if (this.rateLimitPausedUntil > Date.now()) {
      delayMs = Math.max(delayMs, this.rateLimitPausedUntil - Date.now() + 500);
    }

    this.timer = setTimeout(async () => {
      try {
        await this.sync();
      } catch (err) {
        console.error('[DeployPulse Monitoring] Unhandled error during monitoring cycle:', err);
      } finally {
        if (this.isRunning) {
          const nextIntervalMs = Math.max(this.pollIntervalSeconds, 10) * 1000;
          this.scheduleNextSync(nextIntervalMs);
        }
      }
    }, delayMs);
  }

  /**
   * Check if an upstream GitHub error represents a primary or secondary rate limit.
   * If so, sets a persistent non-blocking pause timestamp.
   */
  private checkSecondaryRateLimit(err: any): void {
    if (err && (err.statusCode === 403 || err.statusCode === 429)) {
      const retryAfterHeader = err.headers?.['retry-after'] || err.headers?.['Retry-After'];
      const resetHeader = err.headers?.['x-ratelimit-reset'] || err.headers?.['X-RateLimit-Reset'];

      let retrySeconds = 60;
      if (retryAfterHeader) {
        const parsed = parseInt(retryAfterHeader, 10);
        if (!isNaN(parsed) && parsed > 0) {
          retrySeconds = parsed;
        }
      } else if (err.resetEpochSeconds && typeof err.resetEpochSeconds === 'number') {
        const diffSeconds = Math.ceil(err.resetEpochSeconds - (Date.now() / 1000));
        retrySeconds = diffSeconds > 0 ? diffSeconds : 60;
      } else if (resetHeader) {
        const resetEpoch = parseInt(resetHeader, 10);
        if (!isNaN(resetEpoch) && resetEpoch > 0) {
          const diffSeconds = Math.ceil(resetEpoch - (Date.now() / 1000));
          retrySeconds = diffSeconds > 0 ? diffSeconds : 60;
        }
      }

      this.rateLimitPausedUntil = Date.now() + (retrySeconds * 1000) + 1000;
      try {
        this.repository.setRateLimitPausedUntil(this.rateLimitPausedUntil);
      } catch {
        // In-memory fallback
      }
      console.warn(`[DeployPulse Monitoring] Rate limit encountered (${err.statusCode}). Polling paused for ${retrySeconds}s.`);
    }
  }

  /**
   * Execute a full synchronization cycle:
   * 1. Check rate-limit pause status.
   * 2. Discover accessible repositories under authenticated account.
   * 3. For every active monitored repository, discover branches (with ETag & pagination completeness).
   * 4. For every active monitored branch, check for new commits using conditional requests (304 = 0 quota).
   * 5. Atomically persist new observations, advance branch heads, update checkpoints, and enqueue AI.
   */
  public async sync(options?: { forceDiscovery?: boolean }): Promise<SyncMonitoringResponse> {
    if (this.isSyncing) {
      return {
        success: false,
        message: 'A monitoring synchronization cycle is already running.',
        discoveredCount: 0,
        monitoredCount: 0,
        newEventsCount: 0,
        syncedAt: this.lastSyncAt || new Date().toISOString(),
        rateLimit: this.lastRateLimit
      };
    }

    if (Date.now() < this.rateLimitPausedUntil) {
      const waitSeconds = Math.ceil((this.rateLimitPausedUntil - Date.now()) / 1000);
      console.warn(`[DeployPulse Monitoring] Paused for rate limit recovery (${waitSeconds}s remaining).`);
      return {
        success: false,
        message: `Paused for rate limit recovery (${waitSeconds}s remaining)`,
        discoveredCount: 0,
        monitoredCount: 0,
        newEventsCount: 0,
        syncedAt: this.lastSyncAt || new Date().toISOString(),
        rateLimit: this.lastRateLimit
      };
    }

    this.isSyncing = true;
    let discoveredCount = 0;
    let newEventsCount = 0;

    try {
      const shouldRunDiscovery =
        options?.forceDiscovery ||
        this.lastDiscoveryAt === 0 ||
        Date.now() - this.lastDiscoveryAt > this.DISCOVERY_CACHE_TTL_MS;

      // Step 1: Discover accessible repositories (periodic or forced)
      if (shouldRunDiscovery) {
        const { repositories: liveRepos, rateLimit } = await this.accountService.getAllRepositories();
        this.lastRateLimit = rateLimit;
        this.lastDiscoveryAt = Date.now();

        discoveredCount = this.repository.upsertDiscoveredRepositories(
          liveRepos.map((r) => ({
            id: r.id,
            owner: r.owner,
            name: r.name,
            fullName: r.fullName,
            defaultBranch: r.defaultBranch || 'main',
            visibility: r.visibility,
            htmlUrl: r.htmlUrl,
            private: r.private,
            archived: r.archived,
            disabled: r.disabled
          }))
        );
      } else {
        discoveredCount = this.repository.getAllRepositories().length;
      }

      // Step 2: Poll active monitored repositories across branches
      const activeRepos = this.repository.getActiveRepositories();

      for (const repo of activeRepos) {
        // Skip archived or disabled repositories from active polling
        if (repo.is_archived || repo.is_disabled) {
          continue;
        }

        // Primary rate limit circuit breaker (< 50 remaining)
        if (this.lastRateLimit && this.lastRateLimit.remaining < 50) {
          console.warn(`[DeployPulse Monitoring] Rate limit low (${this.lastRateLimit.remaining} remaining). Pausing remaining repository checks.`);
          if (this.lastRateLimit.reset) {
            const pauseUntil = (this.lastRateLimit.reset * 1000) + 5000;
            if (pauseUntil > this.rateLimitPausedUntil) {
              this.rateLimitPausedUntil = pauseUntil;
              try {
                this.repository.setRateLimitPausedUntil(this.rateLimitPausedUntil);
              } catch {
                // In-memory fallback
              }
            }
          }
          break;
        }

        if (Date.now() < this.rateLimitPausedUntil) {
          break;
        }

        try {
          const detectedCount = await this.pollRepository(repo);
          newEventsCount += detectedCount;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          this.repository.updateRepositoryPollStatus(repo.repo_id, new Date().toISOString(), undefined, message);
        }

        // Stagger requests slightly (30ms) to avoid local event loop congestion
        await new Promise((resolve) => setTimeout(resolve, 30));
      }

      const completedAt = new Date().toISOString();
      this.lastSyncAt = completedAt;
      this.lastSuccessfulSyncAt = completedAt;
      this.lastSyncError = null;

      return {
        success: true,
        message: `Synchronized ${discoveredCount} repositories. Checked ${activeRepos.length} monitored repositories. Detected ${newEventsCount} new event(s).`,
        discoveredCount,
        monitoredCount: activeRepos.length,
        newEventsCount,
        syncedAt: this.lastSyncAt,
        rateLimit: this.lastRateLimit
      };
    } catch (err: unknown) {
      this.checkSecondaryRateLimit(err);
      const message = err instanceof Error ? err.message : String(err);
      this.lastSyncError = message;
      this.lastSyncAt = new Date().toISOString();
      console.error('[DeployPulse Monitoring] Failed synchronization cycle:', message);
      throw err;
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Discover branches for a repository:
   * 1. Conditional request with ETag on page 1 (HTTP 304 = 0 rate limit consumed).
   * 2. Bounded pagination up to MAX_BRANCH_PAGES (5 pages = 500 branches).
   * 3. Deletion Guard: mark missing branches DELETED ONLY if enumeration was completely successful and not truncated.
   * 4. Zero-Ingestion Baseline: seeds checkpoint and head observation without AI enqueue for new branches.
   * 5. Branch Recreation: detects recreated branches and records BRANCH_RECREATED event without historical backfill.
   */
  public async discoverRepositoryBranches(
    repo: StoredMonitoredRepo,
    options?: { force?: boolean }
  ): Promise<{
    branches: Array<{ name: string; commitSha: string; isProtected: boolean }>;
    enumerationComplete: boolean;
    isTruncated: boolean;
    notModified: boolean;
  }> {
    const cachedEtag = this.branchEtagCache.get(repo.repo_id);
    const MAX_BRANCH_PAGES = 5;
    const allBranches: Array<{ name: string; commitSha: string; isProtected: boolean }> = [];
    let enumerationComplete = false;
    let isTruncated = false;
    let notModified = false;
    let allPagesSucceeded = true;

    try {
      for (let page = 1; page <= MAX_BRANCH_PAGES; page++) {
        if (this.lastRateLimit && this.lastRateLimit.remaining < 50) {
          allPagesSucceeded = false;
          break;
        }

        let res;
        try {
          res = await this.client.get<RawGitHubBranch[]>(
            `/repos/${repo.repo_owner}/${repo.repo_name}/branches`,
            { per_page: 100, page },
            { headers: page === 1 && cachedEtag && !options?.force ? { 'If-None-Match': cachedEtag } : undefined }
          );
        } catch (err: any) {
          this.checkSecondaryRateLimit(err);
          allPagesSucceeded = false;
          break;
        }

        this.lastRateLimit = res.rateLimit;

        if (page === 1 && res.notModified) {
          notModified = true;
          enumerationComplete = true;
          break;
        }

        if (page === 1 && res.etag) {
          this.branchEtagCache.set(repo.repo_id, res.etag);
        }

        const items = Array.isArray(res.data) ? res.data : [];
        for (const item of items) {
          if (item?.name && item?.commit?.sha) {
            allBranches.push({
              name: item.name,
              commitSha: item.commit.sha,
              isProtected: Boolean(item.protected)
            });
          }
        }

        if (items.length < 100) {
          enumerationComplete = true;
          break;
        }

        if (page === MAX_BRANCH_PAGES) {
          isTruncated = true;
          enumerationComplete = false;
          break;
        }
      }
    } catch {
      allPagesSucceeded = false;
    }

    if (notModified) {
      return { branches: [], enumerationComplete: true, isTruncated: false, notModified: true };
    }

    if (allBranches.length > 0) {
      const now = new Date().toISOString();

      // Check for recreated branches before upsert
      for (const b of allBranches) {
        const existingBranch = this.repository.getBranch(repo.repo_id, b.name);
        if (existingBranch && existingBranch.status === 'DELETED') {
          // Branch was recreated on remote GitHub!
          console.log(`[DeployPulse Monitoring] Branch '${b.name}' on ${repo.full_name} was recreated at ${b.commitSha.slice(0, 7)}.`);

          // Re-baseline checkpoint immediately (Zero-Backfill Invariant)
          this.repository.setCheckpoint(repo.repo_id, b.name, b.commitSha);
          this.repository.advanceBranchHead(repo.repo_id, b.name, b.commitSha, now);

          // Record BRANCH_RECREATED event
          this.repository.insertMonitoringEvent({
            id: `evt_recreate_${repo.repo_id}_${b.commitSha.slice(0, 10)}`,
            repoId: repo.repo_id,
            repoOwner: repo.repo_owner,
            repoName: repo.repo_name,
            eventType: 'BRANCH_RECREATED',
            commitSha: b.commitSha,
            commitMessage: `Branch '${b.name}' recreated at commit ${b.commitSha.slice(0, 7)}`,
            authorName: 'GitHub System',
            authorEmail: 'support@github.com',
            commitTimestamp: now,
            parentSha: null,
            branch: b.name,
            changedFilesCount: 0,
            additions: 0,
            deletions: 0,
            files: []
          });
        }
      }

      // Upsert discovered branches into SQLite
      this.repository.upsertDiscoveredBranches(
        repo.repo_id,
        repo.repo_owner,
        repo.repo_name,
        allBranches,
        repo.default_branch || 'main'
      );

      // Zero-Ingestion Baseline: initialize checkpoint and head observation for newly discovered branches
      for (const b of allBranches) {
        const existingCheckpoint = this.repository.getCheckpoint(repo.repo_id, b.name);
        if (!existingCheckpoint) {
          this.repository.setCheckpoint(repo.repo_id, b.name, b.commitSha);
          this.repository.recordBranchObservation({
            repoId: repo.repo_id,
            branchName: b.name,
            commitSha: b.commitSha,
            observedAt: now,
            isHead: true
          });
          this.repository.updateBranchPollStatus(repo.repo_id, b.name, now, b.commitSha, null);
        }
      }

      // Deletion Guard: Mark missing branches DELETED ONLY if enumeration was completely successful and not truncated
      if (allPagesSucceeded && enumerationComplete && !isTruncated) {
        const activeNames = allBranches.map((b) => b.name);
        this.repository.markBranchesDeletedExcept(repo.repo_id, activeNames);
      } else {
        console.warn(
          `[DeployPulse Monitoring] Branch discovery for ${repo.full_name} was incomplete (succeeded=${allPagesSucceeded}, complete=${enumerationComplete}, truncated=${isTruncated}). Deletion Guard active: no branches marked DELETED.`
        );
      }

      // Update repository branch statistics
      const monitoredCount = this.repository.getMonitoredBranchesByRepoId(repo.repo_id).length;
      this.repository.updateRepoBranchDiscoveryStatus(
        repo.repo_id,
        allBranches.length,
        monitoredCount,
        isTruncated,
        now
      );
    }

    return { branches: allBranches, enumerationComplete, isTruncated, notModified };
  }

  /**
   * Poll an individual repository across its active monitored branches
   */
  private async pollRepository(repo: StoredMonitoredRepo): Promise<number> {
    const now = new Date().toISOString();
    let newEventsCount = 0;

    // Step 1: Discover branches (with ETag conditional requests, bounded pagination, and deletion guard)
    try {
      await this.discoverRepositoryBranches(repo);
    } catch (err: any) {
      console.warn(`[DeployPulse Monitoring] Branch discovery skipped/failed for ${repo.full_name}:`, err?.message);
    }

    // Step 2: Retrieve all active monitored branches
    let monitoredBranches = this.repository.getMonitoredBranchesByRepoId(repo.repo_id);

    // Fallback: If no branches in monitored_branches yet, seed default branch
    if (monitoredBranches.length === 0) {
      const defaultBranchName = repo.default_branch || 'main';
      this.repository.upsertDiscoveredBranches(
        repo.repo_id,
        repo.repo_owner,
        repo.repo_name,
        [{ name: defaultBranchName, commitSha: repo.last_commit_sha || '', isProtected: false }],
        defaultBranchName
      );
      monitoredBranches = this.repository.getMonitoredBranchesByRepoId(repo.repo_id);
    }

    // Step 3: Poll each active monitored branch
    for (const branch of monitoredBranches) {
      if (this.lastRateLimit && this.lastRateLimit.remaining < 50) {
        console.warn(`[DeployPulse Monitoring] Rate limit low (${this.lastRateLimit.remaining} remaining). Pausing branch checks.`);
        if (this.lastRateLimit.reset) {
          const pauseUntil = (this.lastRateLimit.reset * 1000) + 5000;
          if (pauseUntil > this.rateLimitPausedUntil) {
            this.rateLimitPausedUntil = pauseUntil;
            try {
              this.repository.setRateLimitPausedUntil(this.rateLimitPausedUntil);
            } catch {
              // In-memory fallback
            }
          }
        }
        break;
      }

      if (Date.now() < this.rateLimitPausedUntil) {
        break;
      }

      try {
        const detected = await this.pollBranch(repo, branch);
        if (detected) {
          newEventsCount++;
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.repository.updateBranchPollStatus(repo.repo_id, branch.branch_name, now, undefined, message);
      }

      await new Promise((r) => setTimeout(r, 20));
    }

    return newEventsCount;
  }

  /**
   * Poll an individual branch for new commits using conditional requests and atomic transactional persistence
   */
  public async pollBranch(repo: StoredMonitoredRepo, branch: StoredMonitoredBranch): Promise<boolean> {
    const branchName = branch.branch_name;
    const now = new Date().toISOString();
    const cacheKey = `${repo.repo_id}:${branchName}`;
    const cachedEtag = this.etagCache.get(cacheKey);

    let listRes;
    try {
      listRes = await this.client.get<RawGitHubCommitListItem[]>(
        `/repos/${repo.repo_owner}/${repo.repo_name}/commits`,
        { sha: branchName, per_page: 1 },
        { headers: cachedEtag ? { 'If-None-Match': cachedEtag } : undefined }
      );
    } catch (err: any) {
      this.checkSecondaryRateLimit(err);
      if (err.statusCode === 409 || err.message?.includes('empty')) {
        this.repository.updateBranchPollStatus(repo.repo_id, branchName, now, undefined, 'Git repository is empty');
        return false;
      }
      throw err;
    }

    this.lastRateLimit = listRes.rateLimit;

    // HTTP 304 Not Modified: 0 rate limit consumed
    if (listRes.notModified) {
      this.repository.updateBranchPollStatus(repo.repo_id, branchName, now, undefined, null);
      return false;
    }

    if (listRes.etag) {
      this.etagCache.set(cacheKey, listRes.etag);
    }

    const commits = Array.isArray(listRes.data) ? listRes.data : [];
    if (commits.length === 0) {
      this.repository.updateBranchPollStatus(repo.repo_id, branchName, now, undefined, null);
      return false;
    }

    const latestCommit = commits[0];
    const latestSha = latestCommit.sha;
    const checkpoint = this.repository.getCheckpoint(repo.repo_id, branchName);

    // If checkpoint exists and matches latestSha, no new commit was made
    if (checkpoint && checkpoint.last_commit_sha === latestSha) {
      this.repository.updateBranchPollStatus(repo.repo_id, branchName, now, latestSha, null);
      return false;
    }

    // Zero-Ingestion Baseline: If no checkpoint exists yet for this branch, baseline it without AI enqueue
    if (!checkpoint) {
      this.repository.setCheckpoint(repo.repo_id, branchName, latestSha);
      this.repository.advanceBranchHead(repo.repo_id, branchName, latestSha, now);
      this.repository.updateBranchPollStatus(repo.repo_id, branchName, now, latestSha, null);

      // In legacy mode: record event so event stream contains the initial detected commit
      const eventId = `evt_${repo.repo_id}_${latestSha.slice(0, 12)}`;
      this.repository.insertMonitoringEvent({
        id: eventId,
        repoId: repo.repo_id,
        repoOwner: repo.repo_owner,
        repoName: repo.repo_name,
        eventType: 'COMMIT',
        commitSha: latestSha,
        commitMessage: latestCommit.commit?.message || 'Initial baseline commit',
        authorName: latestCommit.commit?.author?.name || 'Unknown Author',
        authorEmail: latestCommit.commit?.author?.email || '',
        commitTimestamp: latestCommit.commit?.author?.date || now,
        parentSha: latestCommit.parents?.[0]?.sha || null,
        branch: branchName,
        changedFilesCount: 0,
        additions: 0,
        deletions: 0,
        files: []
      });

      console.log(`[DeployPulse Monitoring] Baselined branch ${branchName} on ${repo.full_name} at ${latestSha.slice(0, 7)} (Zero-Ingestion Baseline).`);
      return true;
    }

    // Subsequent New Commit Detected! Fetch detailed commit info
    let detailRes;
    try {
      detailRes = await this.client.get<RawGitHubCommitDetail>(
        `/repos/${repo.repo_owner}/${repo.repo_name}/commits/${latestSha}`
      );
      this.lastRateLimit = detailRes.rateLimit;
    } catch {
      detailRes = { data: latestCommit, rateLimit: this.lastRateLimit } as any;
    }

    const commitData: RawGitHubCommitDetail = detailRes.data;
    const authorName = commitData.commit?.author?.name || 'Unknown Author';
    const authorEmail = commitData.commit?.author?.email || '';
    const commitDate = commitData.commit?.author?.date || now;
    const message = commitData.commit?.message || 'No commit message';
    const parentSha = commitData.parents && commitData.parents.length > 0 ? commitData.parents[0].sha : null;

    const files: ChangedFileDetail[] = (commitData.files || []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      changes: f.changes,
      patch: f.patch
    }));

    // ATOMIC PERSISTENCE TRANSACTION (Step D)
    const txResult = this.repository.atomicCommitObservationTransaction({
      repoId: repo.repo_id,
      repoOwner: repo.repo_owner,
      repoName: repo.repo_name,
      branchName,
      commitSha: latestSha,
      commitMessage: message,
      authorName,
      authorEmail,
      commitDate,
      parentSha,
      files,
      additions: commitData.stats?.additions || 0,
      deletions: commitData.stats?.deletions || 0,
      now
    });

    // If branch was disabled during polling, abort and write nothing
    if (!txResult.persisted) {
      console.warn(`[DeployPulse Monitoring] Commit ${latestSha.slice(0, 7)} on ${branchName} discarded: ${txResult.reason}`);
      return false;
    }

    // Update parent repository status
    this.repository.updateRepositoryPollStatus(repo.repo_id, now, latestSha, null);

    console.log(`[DeployPulse Monitoring] Detected commit ${latestSha.slice(0, 7)} on ${repo.full_name} (${branchName}): "${message.split('\n')[0]}"`);

    // AI Analysis Policy & Bounded Queue Backpressure Enforcement (Step E)
    if (txResult.shouldEnqueueAi && config.aiAnalysisEnabled) {
      if (this.queue.isQueueFull()) {
        console.warn(`[DeployPulse Monitoring] AI analysis queue full (capacity 50). Marking commit ${latestSha.slice(0, 7)} as SKIPPED_QUEUE_FULL.`);
        this.repository.updateEventAiStatus(repo.repo_id, latestSha, 'SKIPPED_QUEUE_FULL');
      } else {
        try {
          await this.queue.enqueueCommit({
            repoId: repo.repo_id,
            repoOwner: repo.repo_owner,
            repoName: repo.repo_name,
            commitSha: latestSha,
            branch: branchName
          });
          this.repository.updateEventAiStatus(repo.repo_id, latestSha, 'PENDING');
        } catch (err: any) {
          if (err?.message?.includes('capacity limit')) {
            this.repository.updateEventAiStatus(repo.repo_id, latestSha, 'SKIPPED_QUEUE_FULL');
          } else {
            console.warn(`[DeployPulse Monitoring] Could not enqueue commit ${latestSha.slice(0, 7)} for AI analysis:`, err?.message);
          }
        }
      }
    }

    return true;
  }

  /**
   * Retrieve current monitoring service status and metrics
   */
  public getStatus(): MonitoringStatusResponse {
    const metrics = this.repository.getStatusMetrics();
    return {
      isRunning: this.isRunning,
      pollIntervalSeconds: this.pollIntervalSeconds,
      monitoredCount: metrics.monitoredCount,
      totalRepositories: metrics.totalRepositories,
      lastSyncAt: this.lastSyncAt || metrics.lastPolledAt,
      lastSuccessfulSyncAt: this.lastSuccessfulSyncAt || metrics.lastPolledAt,
      lastError: this.lastSyncError,
      rateLimitPausedUntil: this.rateLimitPausedUntil > Date.now()
        ? new Date(this.rateLimitPausedUntil).toISOString()
        : null,
      isSyncing: this.isSyncing,
      rateLimit: this.lastRateLimit
    };
  }

  /**
   * Retrieve all repositories with monitoring state
   */
  public getRepositories(): MonitoringRepositoriesResponse {
    const repos = this.repository.getAllRepositories();
    const domainRepos: MonitoredRepository[] = repos.map((r) => this.repository.toDomainRepo(r));
    const monitoredCount = domainRepos.filter((r) => r.isMonitored).length;

    return {
      repositories: domainRepos,
      totalCount: domainRepos.length,
      monitoredCount
    };
  }

  /**
   * Find a repository by ID or full name
   */
  public findRepository(idOrFullName: string | number): MonitoredRepository | null {
    const raw = this.repository.findRepository(idOrFullName);
    if (!raw) return null;
    return this.repository.toDomainRepo(raw);
  }

  /**
   * Retrieve all branches for a repository
   */
  public getBranches(repoId: number): MonitoredBranch[] {
    const branches = this.repository.getBranchesByRepoId(repoId);
    return branches.map((b) => this.repository.toDomainBranch(b));
  }

  /**
   * Retrieve a specific branch for a repository
   */
  public getBranch(repoId: number, branchName: string): MonitoredBranch | null {
    const raw = this.repository.getBranch(repoId, branchName);
    if (!raw) return null;
    return this.repository.toDomainBranch(raw);
  }

  /**
   * Toggle monitoring on or off for a repository
   */
  public toggleRepository(idOrFullName: string, isMonitored?: boolean): MonitoredRepository | null {
    const updated = this.repository.toggleRepositoryMonitoring(idOrFullName, isMonitored);
    if (!updated) return null;
    return this.repository.toDomainRepo(updated);
  }

  /**
   * Toggle monitoring on or off for a specific branch
   */
  public toggleBranch(repoId: number, branchName: string, isMonitored?: boolean): MonitoredBranch | null {
    const updated = this.repository.toggleBranchMonitoring(repoId, branchName, isMonitored);
    if (!updated) return null;
    return this.repository.toDomainBranch(updated);
  }

  /**
   * Set AI analysis policy for a specific branch
   */
  public setBranchAiPolicy(repoId: number, branchName: string, policy: AiAnalysisPolicy): MonitoredBranch | null {
    const updated = this.repository.setBranchAiPolicy(repoId, branchName, policy);
    if (!updated) return null;
    return this.repository.toDomainBranch(updated);
  }

  /**
   * Retrieve recent detected monitoring events
   */
  public getEvents(options?: { repoId?: number; branch?: string; page?: number; perPage?: number }): MonitoringEventsResponse {
    const { events, totalCount } = this.repository.listEvents(options);
    const page = options?.page || 1;
    const perPage = options?.perPage || 30;

    return {
      events: events.map((e) => this.repository.toDomainEvent(e)),
      totalCount,
      page,
      perPage
    };
  }
}

export const repositoryMonitorService = new RepositoryMonitorService();
