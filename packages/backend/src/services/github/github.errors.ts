import { AppError } from '../../middleware/errorHandler.js';

export class GitHubApiError extends AppError {
  constructor(message: string, statusCode = 502, code = 'GITHUB_API_ERROR', details?: unknown) {
    super(message, statusCode, code, details);
    this.name = 'GitHubApiError';
  }
}

export class GitHubValidationError extends GitHubApiError {
  constructor(message: string, details?: unknown) {
    super(message, 400, 'INVALID_PARAMETER', details);
    this.name = 'GitHubValidationError';
  }
}

export class GitHubNotFoundError extends GitHubApiError {
  constructor(resource: string, identifier?: string) {
    const msg = identifier
      ? `${resource} '${identifier}' was not found on GitHub.`
      : `${resource} was not found on GitHub.`;
    super(msg, 404, 'RESOURCE_NOT_FOUND', { resource, identifier });
    this.name = 'GitHubNotFoundError';
  }
}

export class GitHubRateLimitError extends GitHubApiError {
  public readonly resetEpochSeconds: number;

  constructor(resetEpochSeconds: number, limit: number) {
    const resetDate = new Date(resetEpochSeconds * 1000).toISOString();
    super(
      `GitHub API rate limit exceeded. Reset expected at ${resetDate}.`,
      429,
      'RATE_LIMIT_EXCEEDED',
      { resetEpochSeconds, resetDate, limit }
    );
    this.name = 'GitHubRateLimitError';
    this.resetEpochSeconds = resetEpochSeconds;
  }
}

export function sanitizeGitHubMessage(message: string, token?: string): string {
  let sanitized = message;
  if (token && token.length >= 4) {
    sanitized = sanitized.split(token).join('[REDACTED]');
  }
  return sanitized
    .replace(/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{10,}\b/g, '[REDACTED]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{10,}\b/g, '[REDACTED]');
}

export class GitHubAuthError extends GitHubApiError {
  constructor(message = 'GitHub authentication credentials are invalid.') {
    super(message, 401, 'GITHUB_AUTH_FAILED');
    this.name = 'GitHubAuthError';
  }
}

export class GitHubForbiddenError extends GitHubApiError {
  constructor(message = 'GitHub credentials lack the required permissions for this resource.') {
    super(message, 403, 'GITHUB_INSUFFICIENT_PERMISSIONS');
    this.name = 'GitHubForbiddenError';
  }
}

export class GitHubTimeoutError extends GitHubApiError {
  constructor(timeoutMs: number) {
    super(
      `GitHub API request timed out after ${timeoutMs}ms.`,
      504,
      'UPSTREAM_TIMEOUT',
      { timeoutMs }
    );
    this.name = 'GitHubTimeoutError';
  }
}

export class GitHubNetworkError extends GitHubApiError {
  constructor(originalError: string) {
    super(
      `Failed to connect to GitHub REST API: ${originalError}`,
      502,
      'UPSTREAM_NETWORK_ERROR',
      { originalError }
    );
    this.name = 'GitHubNetworkError';
  }
}
