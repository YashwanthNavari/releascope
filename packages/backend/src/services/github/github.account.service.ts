import { config } from '../../config.js';
import { getEnvLoadResult } from '../../env.js';
import { githubClient, GitHubClient } from './github.client.js';
import {
  GitHubAuthError,
  GitHubForbiddenError,
  GitHubRateLimitError,
  GitHubNotFoundError,
  GitHubTimeoutError,
  GitHubNetworkError,
  GitHubApiError,
  sanitizeGitHubMessage
} from './github.errors.js';
import { validateRepoParams } from './github.validation.js';
import type {
  GitHubRawWorkflowsResponse,
  GitHubRawWorkflowRunsResponse
} from './github.types.js';
import type {
  GitHubAccountInfo,
  GitHubConnectionResponse,
  GitHubConnectionState,
  GitHubAccountResponse,
  GitHubRepositoryItem,
  GitHubRepositoriesResponse,
  GitHubPermissionsResponse,
  GitHubRepositoryAccessVerification,
  GitHubActionsAccessVerification,
  GitHubRateLimitResponse,
  RateLimitInfo
} from '@deploypulse/shared';

const MINIMUM_REQUIRED_PERMISSIONS = [
  'Metadata: Read-only (required)',
  'Actions: Read-only (required for workflows, runs, and job logs)',
  'Contents: Read-only (optional, required for commit diff analysis)'
];

const WRITE_SCOPE_PATTERNS = [
  /^repo$/,
  /^public_repo$/,
  /^repo:status$/,
  /^repo_deployment$/,
  /^workflow$/,
  /^delete_repo$/,
  /^write:/,
  /^admin:/
];

const STATUS_CACHE_TTL_MS = 30_000;

interface RawGitHubUser {
  login: string;
  id: number;
  name: string | null;
  avatar_url: string;
  html_url: string;
  type: string;
  public_repos: number;
  total_private_repos?: number;
  created_at: string;
  updated_at: string;
}

interface RawGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner: {
    login: string;
  };
  private: boolean;
  visibility?: 'public' | 'private' | 'internal';
  description: string | null;
  default_branch: string;
  html_url: string;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  permissions?: {
    admin?: boolean;
    push?: boolean;
    pull?: boolean;
  };
  fork: boolean;
  archived?: boolean;
  disabled?: boolean;
  open_issues_count: number;
  stargazers_count: number;
}

export class GitHubAccountService {
  private statusCache: { key: string; expiresAt: number; value: GitHubConnectionResponse } | null = null;
  private lastKnownStatus: GitHubConnectionResponse | null = null;

  constructor(private readonly client: GitHubClient = githubClient) {}

  /**
   * Clear cached connection verification state (useful for tests or manual refresh)
   */
  public clearStatusCache(): void {
    this.statusCache = null;
  }

  /**
   * Return the most recently checked status without making outbound network requests
   */
  public getCachedStatus(): GitHubConnectionResponse | null {
    return this.lastKnownStatus;
  }

  /**
   * Parse and validate an optional owner/repo slug string
   */
  public parseTargetRepository(raw?: string): { owner: string; repo: string } | null {
    const candidate = (raw ?? config.githubTargetRepo ?? '').trim();
    if (!candidate) return null;
    const parts = candidate.split('/');
    if (parts.length !== 2) {
      throw new GitHubApiError(
        `Invalid target repository format '${candidate}'. Expected 'owner/repo'.`,
        400,
        'INVALID_PARAMETER'
      );
    }
    const [owner, repo] = parts.map((p) => p.trim());
    validateRepoParams(owner, repo);
    return { owner, repo };
  }

  /**
   * Evaluate read-only status from actual GitHub x-oauth-scopes header (classic PAT/OAuth).
   * Returns null when GitHub does not return x-oauth-scopes (fine-grained PATs).
   */
  private isReadOnlyFromScopes(scopes: string[] | null | undefined): boolean | null {
    if (scopes === null || scopes === undefined) return null;
    return !scopes.some((scope) => WRITE_SCOPE_PATTERNS.some((pattern) => pattern.test(scope)));
  }

  /**
   * Map a thrown error into an explicit GitHubConnectionState and sanitized message
   */
  private classifyError(err: unknown, token?: string): { state: GitHubConnectionState; message: string } {
    if (err instanceof GitHubAuthError) {
      return {
        state: 'AUTHENTICATION_FAILED',
        message: sanitizeGitHubMessage(err.message, token)
      };
    }
    if (err instanceof GitHubRateLimitError) {
      return {
        state: 'RATE_LIMITED',
        message: sanitizeGitHubMessage(err.message, token)
      };
    }
    if (err instanceof GitHubForbiddenError) {
      return {
        state: 'INSUFFICIENT_PERMISSIONS',
        message: sanitizeGitHubMessage(err.message, token)
      };
    }
    if (err instanceof GitHubTimeoutError || err instanceof GitHubNetworkError) {
      return {
        state: 'NETWORK_ERROR',
        message: sanitizeGitHubMessage(err.message, token)
      };
    }
    if (err instanceof GitHubApiError) {
      return {
        state: 'API_UNAVAILABLE',
        message: sanitizeGitHubMessage(err.message, token)
      };
    }
    const fallback = err instanceof Error ? err.message : 'Unable to reach GitHub API.';
    return {
      state: 'NETWORK_ERROR',
      message: sanitizeGitHubMessage(fallback, token)
    };
  }

  /**
   * Determine token category from prefix format
   */
  private detectTokenType(token?: string): string {
    if (!token) return 'none';
    if (token.startsWith('github_pat_')) return 'fine-grained-pat';
    if (token.startsWith('ghp_')) return 'classic-pat';
    if (token.startsWith('gho_')) return 'oauth-token';
    return 'bearer-token';
  }

  /**
   * Map raw GitHub repo payload to validated domain item
   */
  private mapRepoItem(r: RawGitHubRepo, oauthScopes?: string[] | null): GitHubRepositoryItem {
    const accountPerms = {
      admin: !!r.permissions?.admin,
      push: !!r.permissions?.push,
      pull: r.permissions ? !!r.permissions.pull : false
    };
    const readOnly = this.isReadOnlyFromScopes(oauthScopes);
    const canReadActions = oauthScopes ? oauthScopes.includes('repo') || oauthScopes.includes('public_repo') || oauthScopes.includes('workflow') : null;

    return {
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      owner: r.owner.login,
      private: r.private,
      visibility: r.visibility || (r.private ? 'private' : 'public'),
      description: r.description,
      defaultBranch: r.default_branch || 'main',
      htmlUrl: r.html_url,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      pushedAt: r.pushed_at,
      accountPermissions: accountPerms,
      permissions: accountPerms, // alias for backwards compatibility
      tokenEffectiveAccess: {
        readOnly,
        canReadActions
      },
      fork: !!r.fork,
      archived: !!r.archived,
      disabled: !!r.disabled,
      openIssuesCount: r.open_issues_count || 0,
      stargazersCount: r.stargazers_count || 0
    };
  }

  /**
   * Verify repository access and GitHub Actions workflows/runs visibility for a specific repository.
   */
  public async verifyRepositoryAccess(
    owner: string,
    repo: string
  ): Promise<{
    repositoryAccess: GitHubRepositoryAccessVerification;
    actionsAccess: GitHubActionsAccessVerification;
    rateLimit?: RateLimitInfo;
  }> {
    validateRepoParams(owner, repo);
    const fullName = `${owner}/${repo}`;
    const token = this.client.getToken();

    let latestRateLimit: RateLimitInfo | undefined;
    let repositoryAccess: GitHubRepositoryAccessVerification;

    try {
      const repoRes = await this.client.get<RawGitHubRepo>(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
      );
      latestRateLimit = repoRes.rateLimit;
      const r = repoRes.data;
      repositoryAccess = {
        repository: r.full_name || fullName,
        accessible: true,
        private: Boolean(r.private),
        visibility: r.visibility || (r.private ? 'private' : 'public'),
        defaultBranch: r.default_branch || 'main',
        permissions: r.permissions
          ? {
              admin: Boolean(r.permissions.admin),
              push: Boolean(r.permissions.push),
              pull: Boolean(r.permissions.pull)
            }
          : undefined
      };
    } catch (err: unknown) {
      const message = sanitizeGitHubMessage(err instanceof Error ? err.message : 'Repository check failed.', token);
      const errorCode = err instanceof GitHubApiError ? err.code : 'UPSTREAM_ERROR';
      repositoryAccess = {
        repository: fullName,
        accessible: false,
        errorCode,
        message
      };
      return {
        repositoryAccess,
        actionsAccess: {
          repository: fullName,
          workflowsAccessible: false,
          runsAccessible: false,
          logsAccessStatus: 'UNAVAILABLE',
          errorCode,
          message: 'Skipped Actions verification because repository metadata could not be accessed.'
        },
        rateLimit: latestRateLimit
      };
    }

    let workflowsAccessible = false;
    let workflowCount: number | undefined;
    let runsAccessible = false;
    let recentRunCount: number | undefined;
    let actionsErrorCode: string | undefined;
    let actionsErrorMessage: string | undefined;
    let logsAccessStatus: GitHubActionsAccessVerification['logsAccessStatus'] = 'UNVERIFIED';

    try {
      const wfRes = await this.client.get<GitHubRawWorkflowsResponse>(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows`,
        { per_page: 1 }
      );
      latestRateLimit = wfRes.rateLimit;
      workflowsAccessible = true;
      workflowCount = wfRes.data.total_count ?? (wfRes.data.workflows?.length ?? 0);
    } catch (err: unknown) {
      actionsErrorCode = err instanceof GitHubApiError ? err.code : 'UPSTREAM_ERROR';
      actionsErrorMessage = sanitizeGitHubMessage(
        err instanceof Error ? err.message : 'Actions workflows endpoint could not be read.',
        token
      );
      if (err instanceof GitHubForbiddenError) {
        logsAccessStatus = 'FORBIDDEN';
      } else if (err instanceof GitHubNotFoundError) {
        logsAccessStatus = 'UNAVAILABLE';
      }
    }

    try {
      const runsRes = await this.client.get<GitHubRawWorkflowRunsResponse>(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs`,
        { per_page: 1 }
      );
      latestRateLimit = runsRes.rateLimit;
      runsAccessible = true;
      recentRunCount = runsRes.data.total_count ?? (runsRes.data.workflow_runs?.length ?? 0);
      if (recentRunCount === 0) {
        logsAccessStatus = 'NO_RUNS';
      }
    } catch (err: unknown) {
      if (!actionsErrorCode) {
        actionsErrorCode = err instanceof GitHubApiError ? err.code : 'UPSTREAM_ERROR';
        actionsErrorMessage = sanitizeGitHubMessage(
          err instanceof Error ? err.message : 'Actions workflow runs endpoint could not be read.',
          token
        );
      }
      if (err instanceof GitHubForbiddenError) {
        logsAccessStatus = 'FORBIDDEN';
      } else if (logsAccessStatus === 'UNVERIFIED') {
        logsAccessStatus = 'UNAVAILABLE';
      }
    }

    const actionsAccess: GitHubActionsAccessVerification = {
      repository: repositoryAccess.repository,
      workflowsAccessible,
      runsAccessible,
      workflowCount,
      recentRunCount,
      logsAccessStatus,
      ...(actionsErrorCode ? { errorCode: actionsErrorCode } : {}),
      ...(actionsErrorMessage ? { message: actionsErrorMessage } : {})
    };

    return {
      repositoryAccess,
      actionsAccess,
      rateLimit: latestRateLimit
    };
  }

  /**
   * Non-throwing runtime verification returning an explicit GitHubConnectionState.
   * Includes identity verification, optional repository + Actions access checks, and caching.
   */
  public async getConnectionStatus(options?: {
    owner?: string;
    repo?: string;
    forceRefresh?: boolean;
  }): Promise<GitHubConnectionResponse> {
    const token = this.client.getToken();
    const configuredUsername = (config.githubUsername || '').trim();
    const emptyRateLimit: RateLimitInfo = { limit: 0, remaining: 0, reset: 0, used: 0 };

    let target: { owner: string; repo: string } | null = null;
    if (options?.owner && options?.repo) {
      validateRepoParams(options.owner, options.repo);
      target = { owner: options.owner.trim(), repo: options.repo.trim() };
    } else if (config.githubTargetRepo) {
      target = this.parseTargetRepository(config.githubTargetRepo);
    }
    const targetSlug = target ? `${target.owner}/${target.repo}` : null;

    if (!token) {
      const envInfo = getEnvLoadResult();
      const missingHint = envInfo.envFileDetected
        ? `Environment file loaded (${envInfo.loadedEnvFile}), but GITHUB_TOKEN is empty or unset.`
        : `No .env file found at ${envInfo.expectedRootEnvPath} and GITHUB_TOKEN is not set in process environment.`;
      const result: GitHubConnectionResponse = {
        connected: false,
        state: 'NOT_CONFIGURED',
        message: `${missingHint} Set GITHUB_TOKEN in your local .env or server environment to enable authenticated GitHub verification.`,
        authenticatedUser: '',
        configuredUsername,
        configuredRepository: targetSlug,
        usernameMatches: false,
        tokenType: 'none',
        oauthScopes: null,
        scopesHeaderAvailable: false,
        rateLimit: emptyRateLimit,
        requiredEnvVar: 'GITHUB_TOKEN',
        minimumPermissions: MINIMUM_REQUIRED_PERMISSIONS,
        cached: false,
        checkedAt: new Date().toISOString()
      };
      this.lastKnownStatus = result;
      return result;
    }

    const cacheKey = `${configuredUsername}|${targetSlug || ''}|${this.detectTokenType(token)}`;
    if (
      !options?.forceRefresh &&
      this.statusCache &&
      this.statusCache.key === cacheKey &&
      this.statusCache.expiresAt > Date.now()
    ) {
      return { ...this.statusCache.value, cached: true };
    }

    const checkedAt = new Date().toISOString();
    const tokenType = this.detectTokenType(token);

    try {
      const userRes = await this.client.get<RawGitHubUser>('/user');
      const user = userRes.data;
      const effectiveConfiguredUser = configuredUsername || user.login;
      const usernameMatches = !configuredUsername || configuredUsername.toLowerCase() === user.login.toLowerCase();
      const oauthScopes = userRes.oauthScopes ?? null;
      const scopesHeaderAvailable = oauthScopes !== null;

      let state: GitHubConnectionState = 'CONNECTED';
      let message = `Authenticated as ${user.login}.`;
      let repositoryAccess: GitHubRepositoryAccessVerification | undefined;
      let actionsAccess: GitHubActionsAccessVerification | undefined;
      let latestRateLimit = userRes.rateLimit;

      if (!usernameMatches) {
        state = 'ACCOUNT_MISMATCH';
        message = `Token authenticates as '${user.login}', which does not match configured GITHUB_USERNAME '${configuredUsername}'.`;
      }

      if (target) {
        const verification = await this.verifyRepositoryAccess(target.owner, target.repo);
        repositoryAccess = verification.repositoryAccess;
        actionsAccess = verification.actionsAccess;
        if (verification.rateLimit) {
          latestRateLimit = verification.rateLimit;
        }

        if (!repositoryAccess.accessible) {
          state = repositoryAccess.errorCode === 'RATE_LIMIT_EXCEEDED'
            ? 'RATE_LIMITED'
            : repositoryAccess.errorCode === 'GITHUB_INSUFFICIENT_PERMISSIONS' || repositoryAccess.errorCode === 'RESOURCE_NOT_FOUND'
              ? 'INSUFFICIENT_PERMISSIONS'
              : 'API_UNAVAILABLE';
          message = repositoryAccess.message || `Repository '${targetSlug}' could not be accessed with the configured token.`;
        } else if (!actionsAccess.workflowsAccessible || !actionsAccess.runsAccessible) {
          if (state === 'CONNECTED') {
            state = actionsAccess.errorCode === 'RATE_LIMIT_EXCEEDED' ? 'RATE_LIMITED' : 'INSUFFICIENT_PERMISSIONS';
            message = actionsAccess.message || `Repository '${targetSlug}' is reachable, but Actions read access is restricted.`;
          }
        } else if (state === 'CONNECTED') {
          message = `Authenticated as ${user.login} with verified repository and Actions read access for ${repositoryAccess.repository}.`;
        }
      }

      const result: GitHubConnectionResponse = {
        connected: state === 'CONNECTED',
        state,
        message,
        authenticatedUser: user.login,
        configuredUsername: effectiveConfiguredUser,
        configuredRepository: targetSlug,
        usernameMatches,
        tokenType,
        oauthScopes,
        scopesHeaderAvailable,
        repositoryAccess,
        actionsAccess,
        rateLimit: latestRateLimit,
        minimumPermissions: MINIMUM_REQUIRED_PERMISSIONS,
        cached: false,
        checkedAt
      };

      this.statusCache = { key: cacheKey, expiresAt: Date.now() + STATUS_CACHE_TTL_MS, value: result };
      this.lastKnownStatus = result;
      return result;
    } catch (err: unknown) {
      const { state, message } = this.classifyError(err, token);
      const result: GitHubConnectionResponse = {
        connected: false,
        state,
        message,
        authenticatedUser: '',
        configuredUsername,
        configuredRepository: targetSlug,
        usernameMatches: false,
        tokenType,
        oauthScopes: null,
        scopesHeaderAvailable: false,
        rateLimit: err instanceof GitHubRateLimitError
          ? { limit: (err.details as { limit?: number })?.limit ?? 0, remaining: 0, reset: err.resetEpochSeconds, used: 0 }
          : emptyRateLimit,
        minimumPermissions: MINIMUM_REQUIRED_PERMISSIONS,
        cached: false,
        checkedAt
      };
      this.lastKnownStatus = result;
      return result;
    }
  }

  /**
   * Fetch live GitHub REST API rate-limit buckets
   */
  public async getRateLimitStatus(): Promise<GitHubRateLimitResponse> {
    const token = this.client.getToken();
    const checkedAt = new Date().toISOString();

    if (!token) {
      return {
        state: 'NOT_CONFIGURED',
        rateLimit: null,
        checkedAt,
        message: 'GITHUB_TOKEN is not configured. Authenticated rate-limit quota cannot be inspected.'
      };
    }

    try {
      const res = await this.client.getRateLimit();
      const core = res.data.resources?.core || res.data.rate || res.rateLimit;
      return {
        state: core.remaining === 0 ? 'RATE_LIMITED' : 'CONNECTED',
        rateLimit: core,
        resources: res.data.resources,
        checkedAt
      };
    } catch (err: unknown) {
      const { state, message } = this.classifyError(err, token);
      return {
        state,
        rateLimit: null,
        checkedAt,
        message
      };
    }
  }

  /**
   * Verify whether the configured token establishes an authenticated connection
   */
  public async verifyConnection(): Promise<GitHubConnectionResponse> {
    const token = this.client.getToken();
    if (!token) {
      throw new GitHubAuthError('No GitHub Personal Access Token (GITHUB_TOKEN) is configured.');
    }

    const res = await this.client.get<RawGitHubUser>('/user');
    const user = res.data;
    const configuredUser = config.githubUsername || user.login;
    const usernameMatches = configuredUser.toLowerCase() === user.login.toLowerCase();
    const oauthScopes = res.oauthScopes ?? null;

    return {
      connected: true,
      state: usernameMatches ? 'CONNECTED' : 'ACCOUNT_MISMATCH',
      authenticatedUser: user.login,
      configuredUsername: configuredUser,
      configuredRepository: config.githubTargetRepo || null,
      usernameMatches,
      tokenType: this.detectTokenType(token),
      oauthScopes,
      scopesHeaderAvailable: oauthScopes !== null,
      rateLimit: res.rateLimit,
      checkedAt: new Date().toISOString()
    };
  }

  /**
   * Retrieve authenticated user profile identity
   */
  public async getAccount(): Promise<GitHubAccountResponse> {
    const token = this.client.getToken();
    if (!token) {
      throw new GitHubAuthError('No GitHub Personal Access Token (GITHUB_TOKEN) is configured.');
    }

    const res = await this.client.get<RawGitHubUser>('/user');
    const user = res.data;

    const account: GitHubAccountInfo = {
      login: user.login,
      id: user.id,
      name: user.name,
      avatarUrl: user.avatar_url,
      htmlUrl: user.html_url,
      type: user.type,
      publicRepos: user.public_repos,
      totalPrivateRepos: user.total_private_repos,
      createdAt: user.created_at,
      updatedAt: user.updated_at
    };

    return {
      account,
      rateLimit: res.rateLimit
    };
  }

  /**
   * Retrieve all repositories accessible under the authenticated account across all pages
   */
  public async getAllRepositories(): Promise<{ repositories: GitHubRepositoryItem[]; rateLimit?: any }> {
    const token = this.client.getToken();
    if (!token) {
      throw new GitHubAuthError('No GitHub Personal Access Token (GITHUB_TOKEN) is configured.');
    }

    const allRepos: GitHubRepositoryItem[] = [];
    let page = 1;
    const perPage = 100;
    let latestRateLimit: any;

    while (true) {
      const res = await this.client.get<RawGitHubRepo[]>('/user/repos', {
        page,
        per_page: perPage,
        affiliation: 'owner,collaborator',
        sort: 'updated',
        direction: 'desc'
      });

      latestRateLimit = res.rateLimit;
      const rawRepos = Array.isArray(res.data) ? res.data : [];
      if (rawRepos.length === 0) break;

      allRepos.push(...rawRepos.map((r) => this.mapRepoItem(r, res.oauthScopes)));

      // If fewer items returned than page size, we reached the end
      if (rawRepos.length < perPage) break;
      page++;
      // Circuit breaker to avoid infinite loops
      if (page > 50) break;
    }

    return {
      repositories: allRepos,
      rateLimit: latestRateLimit
    };
  }

  /**
   * Retrieve repositories accessible under the authenticated account with pagination support
   */
  public async getRepositories(options?: {
    page?: number;
    perPage?: number;
    all?: boolean;
  }): Promise<GitHubRepositoriesResponse> {
    const token = this.client.getToken();
    if (!token) {
      throw new GitHubAuthError('No GitHub Personal Access Token (GITHUB_TOKEN) is configured.');
    }

    if (options?.all) {
      const { repositories, rateLimit } = await this.getAllRepositories();
      return {
        repositories,
        totalCount: repositories.length,
        page: 1,
        perPage: repositories.length,
        totalPages: 1,
        rateLimit: rateLimit || { limit: 5000, remaining: 5000, reset: 0, used: 0 }
      };
    }

    const page = options?.page || 1;
    const perPage = options?.perPage || 30;

    // Retrieve repositories associated with the authenticated account (owner & collaborator)
    const res = await this.client.get<RawGitHubRepo[]>('/user/repos', {
      page,
      per_page: perPage,
      affiliation: 'owner,collaborator',
      sort: 'updated',
      direction: 'desc'
    });

    const rawRepos = Array.isArray(res.data) ? res.data : [];
    const repositories: GitHubRepositoryItem[] = rawRepos.map((r) => this.mapRepoItem(r, res.oauthScopes));

    return {
      repositories,
      totalCount: repositories.length,
      page,
      perPage,
      rateLimit: res.rateLimit
    };
  }

  /**
   * Retrieve validated token permissions and access boundaries
   */
  public async getPermissions(): Promise<GitHubPermissionsResponse> {
    const token = this.client.getToken();
    if (!token) {
      throw new GitHubAuthError('No GitHub Personal Access Token (GITHUB_TOKEN) is configured.');
    }

    const res = await this.client.get<RawGitHubUser>('/user');
    const user = res.data;
    const configuredUser = config.githubUsername || user.login;
    const usernameMatches = configuredUser.toLowerCase() === user.login.toLowerCase();
    const oauthScopes = res.oauthScopes ?? null;
    const scopesHeaderAvailable = oauthScopes !== null;
    const readOnly = this.isReadOnlyFromScopes(oauthScopes);
    const tokenType = this.detectTokenType(token);

    return {
      authenticatedUser: user.login,
      configuredUsername: configuredUser,
      usernameMatches,
      scopes: oauthScopes ?? [],
      scopesHeaderAvailable,
      tokenType,
      readOnly,
      actionsLogAccess: null,
      rateLimit: res.rateLimit,
      note: scopesHeaderAvailable
        ? 'Scopes read directly from GitHub x-oauth-scopes response header. Actions log access is verified only per repository/run.'
        : 'Fine-grained PATs do not expose x-oauth-scopes headers. Verify repository and Actions access explicitly via /api/github/verify-repository.'
    };
  }
}

export const githubAccountService = new GitHubAccountService();
