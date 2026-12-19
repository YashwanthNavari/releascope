import { describe, it, expect, vi } from 'vitest';
import { validateRepoParams, validateRunId, validatePaginationParams } from './github.validation.js';
import { GitHubValidationError } from './github.errors.js';
import { GitHubRepositoryService } from './github.repository.service.js';
import { GitHubWorkflowService } from './github.workflow.service.js';
import { GitHubJobService } from './github.job.service.js';
import type { GitHubClient } from './github.client.js';

describe('GitHub Services & Parameter Validation', () => {
  describe('Parameter Validation', () => {
    it('accepts valid repo owners and names', () => {
      expect(() => validateRepoParams('octocat', 'Hello-World')).not.toThrow();
      expect(() => validateRepoParams('facebook', 'react.dev')).not.toThrow();
      expect(() => validateRepoParams('deploy_pulse-user', 'my_app_v2.0')).not.toThrow();
    });

    it('rejects invalid repository characters or empty strings', () => {
      expect(() => validateRepoParams('', 'repo')).toThrow(GitHubValidationError);
      expect(() => validateRepoParams('owner', '')).toThrow(GitHubValidationError);
      expect(() => validateRepoParams('bad/owner', 'repo')).toThrow(GitHubValidationError);
      expect(() => validateRepoParams('owner', 'bad repo')).toThrow(GitHubValidationError);
      expect(() => validateRepoParams('owner', 'repo$#*')).toThrow(GitHubValidationError);
      expect(() => validateRepoParams('a'.repeat(101), 'repo')).toThrow(GitHubValidationError);
    });

    it('validates run ID strictly', () => {
      expect(validateRunId(12345)).toBe(12345);
      expect(validateRunId('98765')).toBe(98765);
      expect(() => validateRunId(0)).toThrow(GitHubValidationError);
      expect(() => validateRunId(-5)).toThrow(GitHubValidationError);
      expect(() => validateRunId('abc')).toThrow(GitHubValidationError);
      expect(() => validateRunId(1.5)).toThrow(GitHubValidationError);
    });

    it('validates pagination params with safe bounds', () => {
      expect(validatePaginationParams()).toEqual({ page: 1, perPage: 20 });
      expect(validatePaginationParams(2, 50)).toEqual({ page: 2, perPage: 50 });
      expect(validatePaginationParams('3', '100')).toEqual({ page: 3, perPage: 100 });
      expect(() => validatePaginationParams(0, 20)).toThrow(GitHubValidationError);
      expect(() => validatePaginationParams(1, 0)).toThrow(GitHubValidationError);
      expect(() => validatePaginationParams(1, 101)).toThrow(GitHubValidationError);
      expect(() => validatePaginationParams('bad', 20)).toThrow(GitHubValidationError);
    });
  });

  describe('GitHubRepositoryService', () => {
    it('normalizes repository data and returns rate limit headers', async () => {
      const mockClient = {
        get: vi.fn().mockResolvedValue({
          status: 200,
          rateLimit: { limit: 60, remaining: 58, reset: 1700000000, used: 2 },
          data: {
            name: 'DeployPulse',
            full_name: 'test-org/DeployPulse',
            owner: { login: 'test-org' },
            description: 'An intelligent CI analyzer',
            default_branch: 'main',
            private: false,
            visibility: 'public',
            html_url: 'https://github.com/test-org/DeployPulse',
            language: 'TypeScript',
            stargazers_count: 142,
            forks_count: 12,
            open_issues_count: 3,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-02T00:00:00Z'
          }
        })
      } as unknown as GitHubClient;

      const service = new GitHubRepositoryService(mockClient);
      const result = await service.getRepository('test-org', 'DeployPulse');

      expect(result.repo.fullName).toBe('test-org/DeployPulse');
      expect(result.repo.language).toBe('TypeScript');
      expect(result.repo.starsCount).toBe(142);
      expect(result.repo.isPrivate).toBe(false);
      expect(result.rateLimit?.remaining).toBe(58);
    });
  });

  describe('GitHubWorkflowService', () => {
    it('normalizes workflow runs and calculates duration', async () => {
      const mockClient = {
        get: vi.fn().mockResolvedValue({
          status: 200,
          rateLimit: { limit: 60, remaining: 55, reset: 1700000000, used: 5 },
          data: {
            total_count: 1,
            workflow_runs: [
              {
                id: 101,
                name: 'CI Workflow',
                workflow_id: 55,
                status: 'completed',
                conclusion: 'failure',
                head_branch: 'feat/test',
                head_sha: 'abcdef123456',
                head_commit: {
                  message: 'fix: broken import\n\nExtended commit message',
                  author: { name: 'Dev User' }
                },
                actor: { login: 'dev-user' },
                event: 'push',
                created_at: '2026-02-01T10:00:00Z',
                run_started_at: '2026-02-01T10:00:05Z',
                updated_at: '2026-02-01T10:02:05Z',
                html_url: 'https://github.com/org/repo/actions/runs/101',
                run_number: 14
              }
            ]
          }
        })
      } as unknown as GitHubClient;

      const service = new GitHubWorkflowService(mockClient);
      const result = await service.getWorkflowRuns('org', 'repo', { page: 1, perPage: 20 });

      expect(result.runs.length).toBe(1);
      const run = result.runs[0];
      expect(run.id).toBe(101);
      expect(run.conclusion).toBe('failure');
      expect(run.commitMessage).toBe('fix: broken import');
      expect(run.durationSeconds).toBe(120); // 10:02:05 - 10:00:05 = 120s
      expect(result.totalCount).toBe(1);
      expect(result.totalPages).toBe(1);
    });

    it('normalizes workflow list from getWorkflows and single run from getWorkflowRun', async () => {
      const mockClient = {
        get: vi.fn().mockImplementation((path: string) => {
          if (path.endsWith('/actions/workflows')) {
            return Promise.resolve({
              status: 200,
              rateLimit: { limit: 60, remaining: 54, reset: 1700000000, used: 6 },
              data: {
                total_count: 1,
                workflows: [
                  {
                    id: 55,
                    name: 'DeployPulse CI',
                    path: '.github/workflows/ci.yml',
                    state: 'active',
                    created_at: '2026-01-01T00:00:00Z',
                    updated_at: '2026-01-02T00:00:00Z',
                    html_url: 'https://github.com/org/repo/actions/workflows/ci.yml'
                  }
                ]
              }
            });
          }
          return Promise.resolve({
            status: 200,
            rateLimit: { limit: 60, remaining: 53, reset: 1700000000, used: 7 },
            data: {
              id: 777,
              name: 'DeployPulse CI',
              workflow_id: 55,
              status: 'completed',
              conclusion: 'failure',
              head_branch: 'main',
              head_sha: 'deadbeef1234',
              event: 'push',
              created_at: '2026-02-01T10:00:00Z',
              updated_at: '2026-02-01T10:01:00Z',
              html_url: 'https://github.com/org/repo/actions/runs/777',
              run_number: 42
            }
          });
        })
      } as unknown as GitHubClient;

      const service = new GitHubWorkflowService(mockClient);
      const wfList = await service.getWorkflows('org', 'repo');
      expect(wfList.totalCount).toBe(1);
      expect(wfList.workflows[0].name).toBe('DeployPulse CI');

      const singleRun = await service.getWorkflowRun('org', 'repo', 777);
      expect(singleRun.id).toBe(777);
      expect(singleRun.commitSha).toBe('deadbeef1234');
    });

    it('rejects invalid conclusion filter', async () => {
      const service = new GitHubWorkflowService({} as GitHubClient);
      await expect(
        service.getWorkflowRuns('org', 'repo', { conclusion: 'invalid_status' })
      ).rejects.toThrow(GitHubValidationError);
    });
  });

  describe('GitHubJobService', () => {
    it('normalizes workflow jobs and steps', async () => {
      const mockClient = {
        get: vi.fn().mockResolvedValue({
          status: 200,
          rateLimit: { limit: 60, remaining: 50, reset: 1700000000, used: 10 },
          data: {
            total_count: 1,
            jobs: [
              {
                id: 201,
                run_id: 101,
                name: 'build-and-test',
                status: 'completed',
                conclusion: 'failure',
                started_at: '2026-02-01T10:00:10Z',
                completed_at: '2026-02-01T10:01:40Z',
                html_url: 'https://github.com/org/repo/actions/runs/101/job/201',
                runner_name: 'GitHub Actions 4',
                steps: [
                  {
                    name: 'Set up Node',
                    status: 'completed',
                    conclusion: 'success',
                    number: 1,
                    started_at: '2026-02-01T10:00:10Z',
                    completed_at: '2026-02-01T10:00:15Z'
                  },
                  {
                    name: 'Run Tests',
                    status: 'completed',
                    conclusion: 'failure',
                    number: 2,
                    started_at: '2026-02-01T10:00:16Z',
                    completed_at: '2026-02-01T10:01:40Z'
                  }
                ]
              }
            ]
          }
        })
      } as unknown as GitHubClient;

      const service = new GitHubJobService(mockClient);
      const result = await service.getWorkflowJobs('org', 'repo', 101);

      expect(result.jobs.length).toBe(1);
      const job = result.jobs[0];
      expect(job.id).toBe(201);
      expect(job.conclusion).toBe('failure');
      expect(job.durationSeconds).toBe(90);
      expect(job.runnerName).toBe('GitHub Actions 4');
      expect(job.steps.length).toBe(2);
      expect(job.steps[1].conclusion).toBe('failure');
    });
  });
});
