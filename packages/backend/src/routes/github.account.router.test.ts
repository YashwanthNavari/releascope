import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { githubAccountService } from '../services/github/github.account.service.js';
import { GitHubAuthError } from '../services/github/github.errors.js';

describe('GitHub Account API Routes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/github/connection', () => {
    it('returns 200 with verified connection metadata when token is valid', async () => {
      vi.spyOn(githubAccountService, 'verifyConnection').mockResolvedValueOnce({
        connected: true,
        authenticatedUser: 'YashwanthNavari',
        configuredUsername: 'YashwanthNavari',
        usernameMatches: true,
        tokenType: 'fine-grained-pat',
        rateLimit: { limit: 5000, remaining: 4990, reset: 1793380000, used: 10 },
        checkedAt: '2026-10-31T00:00:00.000Z'
      });

      const res = await request(app).get('/api/github/connection');

      expect(res.status).toBe(200);
      expect(res.body.connected).toBe(true);
      expect(res.body.authenticatedUser).toBe('YashwanthNavari');
      expect(res.body.usernameMatches).toBe(true);
      expect(res.body.tokenType).toBe('fine-grained-pat');
      expect(res.body.rateLimit.limit).toBe(5000);
    });

    it('returns 401 when token is missing or unauthorized', async () => {
      vi.spyOn(githubAccountService, 'verifyConnection').mockRejectedValueOnce(
        new GitHubAuthError('No GitHub Personal Access Token (GITHUB_TOKEN) is configured.')
      );

      const res = await request(app).get('/api/github/connection');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('GITHUB_AUTH_FAILED');
      expect(res.body.error.message).toContain('No GitHub Personal Access Token');
    });
  });

  describe('GET /api/github/account', () => {
    it('returns 200 with account profile details', async () => {
      vi.spyOn(githubAccountService, 'getAccount').mockResolvedValueOnce({
        account: {
          login: 'YashwanthNavari',
          id: 131976690,
          name: 'NAVARI YASHWANTH REDDY',
          avatarUrl: 'https://avatars.githubusercontent.com/u/131976690',
          htmlUrl: 'https://github.com/YashwanthNavari',
          type: 'User',
          publicRepos: 30,
          createdAt: '2023-04-28T05:40:00Z',
          updatedAt: '2026-10-30T18:00:00Z'
        },
        rateLimit: { limit: 5000, remaining: 4995, reset: 1793380000, used: 5 }
      });

      const res = await request(app).get('/api/github/account');

      expect(res.status).toBe(200);
      expect(res.body.account.login).toBe('YashwanthNavari');
      expect(res.body.account.id).toBe(131976690);
      expect(res.body.account.name).toBe('NAVARI YASHWANTH REDDY');
      expect(res.body.account.publicRepos).toBe(30);
    });
  });

  describe('GET /api/github/repositories', () => {
    it('returns 200 with repository list and pagination', async () => {
      vi.spyOn(githubAccountService, 'getRepositories').mockResolvedValueOnce({
        repositories: [
          {
            id: 80001,
            name: 'SupportSphere-AI',
            fullName: 'YashwanthNavari/SupportSphere-AI',
            owner: 'YashwanthNavari',
            private: false,
            visibility: 'public',
            description: 'Customer Support Automation',
            defaultBranch: 'main',
            htmlUrl: 'https://github.com/YashwanthNavari/SupportSphere-AI',
            createdAt: '2026-08-01T00:00:00Z',
            updatedAt: '2026-10-25T00:00:00Z',
            pushedAt: '2026-10-25T00:00:00Z',
            accountPermissions: { admin: true, push: true, pull: true },
            permissions: { admin: true, push: true, pull: true },
            tokenEffectiveAccess: { readOnly: true, canReadActions: true },
            fork: false,
            archived: false,
            disabled: false,
            openIssuesCount: 2,
            stargazersCount: 5
          }
        ],
        totalCount: 1,
        page: 1,
        perPage: 30,
        rateLimit: { limit: 5000, remaining: 4990, reset: 1793380000, used: 10 }
      });

      const res = await request(app).get('/api/github/repositories?page=1&perPage=30');

      expect(res.status).toBe(200);
      expect(res.body.repositories).toHaveLength(1);
      expect(res.body.repositories[0].fullName).toBe('YashwanthNavari/SupportSphere-AI');
      expect(res.body.repositories[0].defaultBranch).toBe('main');
      expect(res.body.totalCount).toBe(1);
    });

    it('returns 200 with all repositories across all pages when all=true', async () => {
      vi.spyOn(githubAccountService, 'getRepositories').mockResolvedValueOnce({
        repositories: [
          {
            id: 80001,
            name: 'SupportSphere-AI',
            fullName: 'YashwanthNavari/SupportSphere-AI',
            owner: 'YashwanthNavari',
            private: false,
            visibility: 'public',
            description: 'Customer Support Automation',
            defaultBranch: 'main',
            htmlUrl: 'https://github.com/YashwanthNavari/SupportSphere-AI',
            createdAt: '2026-08-01T00:00:00Z',
            updatedAt: '2026-10-25T00:00:00Z',
            pushedAt: '2026-10-25T00:00:00Z',
            accountPermissions: { admin: true, push: true, pull: true },
            tokenEffectiveAccess: { readOnly: true, canReadActions: true },
            fork: false,
            archived: false,
            disabled: false,
            openIssuesCount: 2,
            stargazersCount: 5
          }
        ],
        totalCount: 1,
        page: 1,
        perPage: 1,
        totalPages: 1,
        rateLimit: { limit: 5000, remaining: 4990, reset: 1793380000, used: 10 }
      });

      const res = await request(app).get('/api/github/repositories?all=true');

      expect(res.status).toBe(200);
      expect(res.body.repositories).toHaveLength(1);
      expect(res.body.totalPages).toBe(1);
      expect(githubAccountService.getRepositories).toHaveBeenCalledWith({ all: true });
    });

    it('returns 400 for invalid page parameter', async () => {
      const res = await request(app).get('/api/github/repositories?page=abc');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PAGINATION_PARAM');
    });

    it('returns 400 for out-of-bounds perPage parameter (> 100)', async () => {
      const res = await request(app).get('/api/github/repositories?perPage=150');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PAGINATION_PARAM');
    });
  });

  describe('GET /api/github/status, /rate-limit, /verify-repository', () => {
    it('returns 200 with NOT_CONFIGURED state from GET /api/github/status', async () => {
      vi.spyOn(githubAccountService, 'getConnectionStatus').mockResolvedValueOnce({
        connected: false,
        state: 'NOT_CONFIGURED',
        message: 'GITHUB_TOKEN is not configured.',
        authenticatedUser: '',
        configuredUsername: '',
        usernameMatches: false,
        tokenType: 'none',
        rateLimit: { limit: 0, remaining: 0, reset: 0, used: 0 },
        requiredEnvVar: 'GITHUB_TOKEN',
        checkedAt: '2026-12-20T00:00:00.000Z'
      });

      const res = await request(app).get('/api/github/status');
      expect(res.status).toBe(200);
      expect(res.body.state).toBe('NOT_CONFIGURED');
      expect(res.body.requiredEnvVar).toBe('GITHUB_TOKEN');
    });

    it('returns 400 from GET /api/github/status when only owner is passed', async () => {
      const res = await request(app).get('/api/github/status?owner=YashwanthNavari');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PARAMETER');
    });

    it('returns 200 from GET /api/github/rate-limit', async () => {
      vi.spyOn(githubAccountService, 'getRateLimitStatus').mockResolvedValueOnce({
        state: 'NOT_CONFIGURED',
        rateLimit: null,
        checkedAt: '2026-12-20T00:00:00.000Z'
      });

      const res = await request(app).get('/api/github/rate-limit');
      expect(res.status).toBe(200);
      expect(res.body.state).toBe('NOT_CONFIGURED');
    });

    it('returns 400 from GET /api/github/verify-repository when owner/repo are omitted and unset', async () => {
      const res = await request(app).get('/api/github/verify-repository');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PARAMETER');
    });
  });

  describe('GET /api/github/permissions', () => {
    it('returns 200 with verified read-only scopes and actions log access', async () => {
      vi.spyOn(githubAccountService, 'getPermissions').mockResolvedValueOnce({
        authenticatedUser: 'YashwanthNavari',
        configuredUsername: 'YashwanthNavari',
        usernameMatches: true,
        scopes: ['read:all_repositories', 'actions:read', 'metadata:read'],
        readOnly: true,
        actionsLogAccess: true,
        rateLimit: { limit: 5000, remaining: 4980, reset: 1793380000, used: 20 }
      });

      const res = await request(app).get('/api/github/permissions');

      expect(res.status).toBe(200);
      expect(res.body.authenticatedUser).toBe('YashwanthNavari');
      expect(res.body.readOnly).toBe(true);
      expect(res.body.actionsLogAccess).toBe(true);
      expect(res.body.scopes).toContain('actions:read');
    });
  });
});
