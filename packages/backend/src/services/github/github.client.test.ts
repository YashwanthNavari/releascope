import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GitHubClient } from './github.client.js';
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubAuthError,
  GitHubForbiddenError,
  GitHubTimeoutError,
  GitHubNetworkError,
  GitHubApiError
} from './github.errors.js';

describe('GitHubClient', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('rejects arbitrary outbound URLs for security', async () => {
    const client = new GitHubClient();
    await expect(client.get('https://malicious.com/api')).rejects.toThrow(
      'Arbitrary outbound URLs are not permitted. Use relative GitHub API paths.'
    );
    await expect(client.get('http://internal.service/api')).rejects.toThrow(
      'Arbitrary outbound URLs are not permitted. Use relative GitHub API paths.'
    );
  });

  it('sends correct default GitHub headers', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'x-ratelimit-limit': '60',
        'x-ratelimit-remaining': '59',
        'x-ratelimit-reset': '1700000000',
        'x-ratelimit-used': '1'
      }),
      json: async () => ({ success: true })
    });
    global.fetch = mockFetch;

    const client = new GitHubClient({ token: 'test-token' });
    const result = await client.get('/test/endpoint', { page: 1 });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl.toString()).toBe('https://api.github.com/test/endpoint?page=1');
    expect(calledInit.headers['Accept']).toBe('application/vnd.github+json');
    expect(calledInit.headers['X-GitHub-Api-Version']).toBe('2022-11-28');
    expect(calledInit.headers['User-Agent']).toBe('DeployPulse-Server/1.0');
    expect(calledInit.headers['Authorization']).toBe('Bearer test-token');
    expect(result.data).toEqual({ success: true });
    expect(result.rateLimit.remaining).toBe(59);
  });

  it('throws GitHubNotFoundError on HTTP 404', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
      json: async () => ({ message: 'Not Found' })
    });

    const client = new GitHubClient();
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubNotFoundError);
  });

  it('throws GitHubRateLimitError on HTTP 403 with 0 remaining or rate limit message', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers: new Headers({
        'x-ratelimit-limit': '60',
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': '1700001000'
      }),
      json: async () => ({ message: 'API rate limit exceeded for IP' })
    });

    const client = new GitHubClient();
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubRateLimitError);
  });

  it('throws GitHubRateLimitError on HTTP 429', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      headers: new Headers({
        'x-ratelimit-limit': '60',
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': '1700001000'
      }),
      json: async () => ({ message: 'Too Many Requests' })
    });

    const client = new GitHubClient();
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubRateLimitError);
  });

  it('throws GitHubAuthError on HTTP 401', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
      json: async () => ({ message: 'Bad credentials' })
    });

    const client = new GitHubClient();
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubAuthError);
  });

  it('throws GitHubTimeoutError when request aborts due to timeout', async () => {
    global.fetch = vi.fn().mockImplementation(() => {
      const error = new Error('The operation was aborted');
      error.name = 'AbortError';
      return Promise.reject(error);
    });

    const client = new GitHubClient({ timeoutMs: 100 });
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubTimeoutError);
  });

  it('throws GitHubNetworkError on network failure', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND api.github.com'));

    const client = new GitHubClient();
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubNetworkError);
  });

  it('throws GitHubApiError with GITHUB_MALFORMED_RESPONSE on invalid JSON body', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => {
        throw new Error('Unexpected token < in JSON at position 0');
      }
    });

    const client = new GitHubClient();
    await expect(client.get('/repos/foo/bar')).rejects.toThrow(GitHubApiError);
  });

  it('throws GitHubForbiddenError on HTTP 403 when rate limit is not exhausted', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers: new Headers({
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4999',
        'x-ratelimit-reset': '1800000000'
      }),
      json: async () => ({ message: 'Resource not accessible by personal access token' })
    });

    const client = new GitHubClient({ token: 'github_pat_secret123456' });
    await expect(client.get('/repos/foo/bar/actions/runs')).rejects.toThrow(GitHubForbiddenError);
  });

  it('parses x-oauth-scopes header when present and returns null when absent', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'x-oauth-scopes': 'read:user, repo' }),
        json: async () => ({ login: 'tester' })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ login: 'tester' })
      });

    const client = new GitHubClient({ token: 'test-token' });
    const classic = await client.get('/user');
    expect(classic.oauthScopes).toEqual(['read:user', 'repo']);

    const fineGrained = await client.get('/user');
    expect(fineGrained.oauthScopes).toBeNull();
  });

  it('redacts active token from upstream error messages', async () => {
    const secret = 'ghp_thisshouldneverleak999999';
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: new Headers(),
      json: async () => ({ message: `Invalid token ${secret}` })
    });

    const client = new GitHubClient({ token: secret });
    await expect(client.get('/user')).rejects.toSatisfy((err: Error) => {
      return err instanceof GitHubAuthError && !err.message.includes(secret) && err.message.includes('[REDACTED]');
    });
  });
});
