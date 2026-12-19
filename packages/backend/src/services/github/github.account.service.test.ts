import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GitHubAccountService } from './github.account.service.js';
import {
  GitHubAuthError,
  GitHubForbiddenError,
  GitHubRateLimitError,
  GitHubNetworkError,
  GitHubNotFoundError,
  sanitizeGitHubMessage
} from './github.errors.js';
import { config } from '../../config.js';
import type { GitHubClient } from './github.client.js';

const mockRateLimit = { limit: 5000, remaining: 4990, reset: 1800000000, used: 10 };

const mockUser = {
  login: 'YashwanthNavari',
  id: 1,
  name: 'Yashwanth',
  avatar_url: 'https://avatars.githubusercontent.com/u/1',
  html_url: 'https://github.com/YashwanthNavari',
  type: 'User',
  public_repos: 10,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z'
};

describe('GitHubAccountService runtime verification', () => {
  const originalUsername = config.githubUsername;
  const originalTargetRepo = config.githubTargetRepo;

  beforeEach(() => {
    vi.restoreAllMocks();
    config.githubUsername = undefined;
    config.githubTargetRepo = undefined;
  });

  afterEach(() => {
    config.githubUsername = originalUsername;
    config.githubTargetRepo = originalTargetRepo;
  });

  it('returns NOT_CONFIGURED when GITHUB_TOKEN is missing', async () => {
    const client = { getToken: () => undefined } as unknown as GitHubClient;
    const service = new GitHubAccountService(client);

    const status = await service.getConnectionStatus();
    expect(status.connected).toBe(false);
    expect(status.state).toBe('NOT_CONFIGURED');
    expect(status.requiredEnvVar).toBe('GITHUB_TOKEN');
    expect(status.minimumPermissions?.length).toBeGreaterThan(0);
  });

  it('returns CONNECTED when token authenticates and repository + Actions checks succeed', async () => {
    config.githubUsername = 'YashwanthNavari';
    const client = {
      getToken: () => 'github_pat_test_secret_123456',
      get: vi.fn().mockImplementation((path: string) => {
        if (path === '/user') {
          return Promise.resolve({ data: mockUser, rateLimit: mockRateLimit, status: 200, oauthScopes: null });
        }
        if (path === '/repos/YashwanthNavari/releascope') {
          return Promise.resolve({
            data: {
              full_name: 'YashwanthNavari/releascope',
              private: false,
              visibility: 'public',
              default_branch: 'main',
              permissions: { admin: true, push: true, pull: true }
            },
            rateLimit: mockRateLimit,
            status: 200
          });
        }
        if (path.endsWith('/actions/workflows')) {
          return Promise.resolve({ data: { total_count: 3, workflows: [] }, rateLimit: mockRateLimit, status: 200 });
        }
        if (path.endsWith('/actions/runs')) {
          return Promise.resolve({ data: { total_count: 6, workflow_runs: [] }, rateLimit: mockRateLimit, status: 200 });
        }
        throw new Error(`Unexpected path: ${path}`);
      })
    } as unknown as GitHubClient;

    const service = new GitHubAccountService(client);
    const status = await service.getConnectionStatus({ owner: 'YashwanthNavari', repo: 'releascope' });

    expect(status.connected).toBe(true);
    expect(status.state).toBe('CONNECTED');
    expect(status.authenticatedUser).toBe('YashwanthNavari');
    expect(status.usernameMatches).toBe(true);
    expect(status.repositoryAccess?.accessible).toBe(true);
    expect(status.actionsAccess?.workflowsAccessible).toBe(true);
    expect(status.actionsAccess?.runsAccessible).toBe(true);
    expect(status.actionsAccess?.workflowCount).toBe(3);
    expect(status.actionsAccess?.recentRunCount).toBe(6);
    expect(status.actionsAccess?.logsAccessStatus).toBe('UNVERIFIED');
    expect(JSON.stringify(status)).not.toContain('github_pat_test_secret_123456');

    const cached = await service.getConnectionStatus({ owner: 'YashwanthNavari', repo: 'releascope' });
    expect(cached.cached).toBe(true);
  });

  it('returns ACCOUNT_MISMATCH when token user differs from GITHUB_USERNAME', async () => {
    config.githubUsername = 'YashwanthNavari';
    const client = {
      getToken: () => 'ghp_test_token_1234567890',
      get: vi.fn().mockResolvedValue({
        data: { ...mockUser, login: 'RishvinReddy' },
        rateLimit: mockRateLimit,
        status: 200,
        oauthScopes: ['read:user']
      })
    } as unknown as GitHubClient;

    const service = new GitHubAccountService(client);
    const status = await service.getConnectionStatus();

    expect(status.connected).toBe(false);
    expect(status.state).toBe('ACCOUNT_MISMATCH');
    expect(status.authenticatedUser).toBe('RishvinReddy');
    expect(status.usernameMatches).toBe(false);
  });

  it('returns AUTHENTICATION_FAILED on 401 and redacts token', async () => {
    const fakeToken = 'ghp_supersecret9876543210';
    const client = {
      getToken: () => fakeToken,
      get: vi.fn().mockRejectedValue(new GitHubAuthError(`Bad credentials for ${fakeToken}`))
    } as unknown as GitHubClient;

    const service = new GitHubAccountService(client);
    const status = await service.getConnectionStatus();

    expect(status.connected).toBe(false);
    expect(status.state).toBe('AUTHENTICATION_FAILED');
    expect(status.message).not.toContain(fakeToken);
    expect(status.message).toContain('[REDACTED]');
  });

  it('returns RATE_LIMITED on GitHubRateLimitError', async () => {
    const client = {
      getToken: () => 'ghp_token_1234567890',
      get: vi.fn().mockRejectedValue(new GitHubRateLimitError(1800000000, 5000))
    } as unknown as GitHubClient;

    const service = new GitHubAccountService(client);
    const status = await service.getConnectionStatus();

    expect(status.connected).toBe(false);
    expect(status.state).toBe('RATE_LIMITED');
  });

  it('returns NETWORK_ERROR on GitHubNetworkError', async () => {
    const client = {
      getToken: () => 'ghp_token_1234567890',
      get: vi.fn().mockRejectedValue(new GitHubNetworkError('ENOTFOUND api.github.com'))
    } as unknown as GitHubClient;

    const service = new GitHubAccountService(client);
    const status = await service.getConnectionStatus();

    expect(status.connected).toBe(false);
    expect(status.state).toBe('NETWORK_ERROR');
  });

  it('returns INSUFFICIENT_PERMISSIONS when repository is inaccessible or Actions returns 403', async () => {
    const clientRepo404 = {
      getToken: () => 'github_pat_token_123456',
      get: vi.fn().mockImplementation((path: string) => {
        if (path === '/user') return Promise.resolve({ data: mockUser, rateLimit: mockRateLimit, status: 200 });
        return Promise.reject(new GitHubNotFoundError('GitHub resource', path));
      })
    } as unknown as GitHubClient;

    const resRepo = await new GitHubAccountService(clientRepo404).getConnectionStatus({
      owner: 'YashwanthNavari',
      repo: 'private-repo'
    });
    expect(resRepo.connected).toBe(false);
    expect(resRepo.state).toBe('INSUFFICIENT_PERMISSIONS');
    expect(resRepo.repositoryAccess?.accessible).toBe(false);

    const clientActions403 = {
      getToken: () => 'github_pat_token_123456',
      get: vi.fn().mockImplementation((path: string) => {
        if (path === '/user') return Promise.resolve({ data: mockUser, rateLimit: mockRateLimit, status: 200 });
        if (path === '/repos/YashwanthNavari/releascope') {
          return Promise.resolve({
            data: { full_name: 'YashwanthNavari/releascope', private: false, visibility: 'public', default_branch: 'main' },
            rateLimit: mockRateLimit,
            status: 200
          });
        }
        return Promise.reject(new GitHubForbiddenError('Resource not accessible by personal access token'));
      })
    } as unknown as GitHubClient;

    const resActions = await new GitHubAccountService(clientActions403).getConnectionStatus({
      owner: 'YashwanthNavari',
      repo: 'releascope'
    });
    expect(resActions.connected).toBe(false);
    expect(resActions.state).toBe('INSUFFICIENT_PERMISSIONS');
    expect(resActions.repositoryAccess?.accessible).toBe(true);
    expect(resActions.actionsAccess?.workflowsAccessible).toBe(false);
    expect(resActions.actionsAccess?.logsAccessStatus).toBe('FORBIDDEN');
  });

  it('derives getPermissions from real headers instead of hardcoding scopes', async () => {
    const fineGrainedClient = {
      getToken: () => 'github_pat_1234567890',
      get: vi.fn().mockResolvedValue({ data: mockUser, rateLimit: mockRateLimit, status: 200, oauthScopes: null })
    } as unknown as GitHubClient;

    const fgPerms = await new GitHubAccountService(fineGrainedClient).getPermissions();
    expect(fgPerms.scopesHeaderAvailable).toBe(false);
    expect(fgPerms.scopes).toEqual([]);
    expect(fgPerms.readOnly).toBeNull();
    expect(fgPerms.actionsLogAccess).toBeNull();

    const classicClient = {
      getToken: () => 'ghp_1234567890',
      get: vi.fn().mockResolvedValue({ data: mockUser, rateLimit: mockRateLimit, status: 200, oauthScopes: ['repo', 'read:user'] })
    } as unknown as GitHubClient;

    const classicPerms = await new GitHubAccountService(classicClient).getPermissions();
    expect(classicPerms.scopesHeaderAvailable).toBe(true);
    expect(classicPerms.scopes).toEqual(['repo', 'read:user']);
    expect(classicPerms.readOnly).toBe(false);
  });

  it('reports NOT_CONFIGURED for getRateLimitStatus without token and redacts tokens in helper', async () => {
    const client = { getToken: () => undefined } as unknown as GitHubClient;
    const rl = await new GitHubAccountService(client).getRateLimitStatus();
    expect(rl.state).toBe('NOT_CONFIGURED');
    expect(rl.rateLimit).toBeNull();

    expect(sanitizeGitHubMessage('Failed with ghp_abcdefghijklmnop1234')).toBe('Failed with [REDACTED]');
    expect(sanitizeGitHubMessage('Failed with github_pat_11ABCDEF1234567890')).toBe('Failed with [REDACTED]');
  });
});
