import { config } from '../../config.js';
import { LOG_CONSTANTS } from './log.constants.js';
import type { LogDownloadResult } from './log.types.js';
import {
  LogNotFoundError,
  UnsafeRedirectError,
  LogDownloadTimeoutError,
  LogDownloadError
} from './log.errors.js';
import { GitHubRateLimitError, GitHubForbiddenError, GitHubApiError, sanitizeGitHubMessage } from '../github/github.errors.js';

export class LogDownloader {
  private readonly maxSizeBytes: number;
  private readonly timeoutMs: number;
  private readonly token?: string;

  constructor(options?: { maxSizeBytes?: number; timeoutMs?: number; token?: string }) {
    this.maxSizeBytes = options?.maxSizeBytes ?? LOG_CONSTANTS.MAX_LOG_SIZE_BYTES;
    this.timeoutMs = options?.timeoutMs ?? LOG_CONSTANTS.DOWNLOAD_TIMEOUT_MS;
    this.token = options?.token;
  }

  private getActiveToken(): string | undefined {
    return this.token ?? config.githubToken;
  }

  /**
   * Safely download job logs following GitHub's temporary 302 redirect.
   * Strips authorization headers before following external redirect URLs.
   * Streams content to enforce strict byte caps while downloading.
   */
  public async downloadJobLog(owner: string, repo: string, jobId: number): Promise<LogDownloadResult> {
    const initialEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/jobs/${jobId}/logs`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const initialHeaders: Record<string, string> = {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'DeployPulse-Server/1.0'
      };

      const activeToken = this.getActiveToken();
      if (activeToken) {
        initialHeaders['Authorization'] = `Bearer ${activeToken}`;
      }

      // Step 1: Request initial job-log endpoint with manual redirect handling
      const initialResponse = await fetch(initialEndpoint, {
        method: 'GET',
        headers: initialHeaders,
        redirect: 'manual',
        signal: controller.signal
      });

      // Handle 404 or 410 (logs expired or not found)
      if (initialResponse.status === 404 || initialResponse.status === 410) {
        throw new LogNotFoundError(jobId);
      }

      // Handle rate limits
      if (initialResponse.status === 403 || initialResponse.status === 429) {
        const rateLimitRemaining = initialResponse.headers.get('x-ratelimit-remaining');
        const rateLimitReset = parseInt(initialResponse.headers.get('x-ratelimit-reset') || '0', 10);
        const rateLimitLimit = parseInt(initialResponse.headers.get('x-ratelimit-limit') || '60', 10);
        if (rateLimitRemaining === '0' || initialResponse.status === 429) {
          throw new GitHubRateLimitError(rateLimitReset, rateLimitLimit);
        }
        throw new GitHubForbiddenError('GitHub Actions log access is forbidden. Confirm the backend token grants Actions: Read-only permission.');
      }

      let downloadResponse: Response;
      let reportedContentLength: number | null = null;

      // Check if GitHub returned a redirect (HTTP 302, 301, 307)
      if (
        initialResponse.status === 302 ||
        initialResponse.status === 301 ||
        initialResponse.status === 307 ||
        initialResponse.status === 308
      ) {
        const redirectUrlString = initialResponse.headers.get('location');
        if (!redirectUrlString) {
          throw new LogDownloadError('GitHub redirect response missing Location header.');
        }

        // Validate redirect host security
        const redirectUrl = new URL(redirectUrlString);
        if (redirectUrl.protocol !== 'https:') {
          throw new UnsafeRedirectError(redirectUrl.hostname);
        }

        const isAllowedHost = LOG_CONSTANTS.ALLOWED_LOG_HOST_SUFFIXES.some(suffix =>
          redirectUrl.hostname === suffix || redirectUrl.hostname.endsWith(`.${suffix}`)
        );

        if (!isAllowedHost) {
          throw new UnsafeRedirectError(redirectUrl.hostname);
        }

        // IMPORTANT SECURITY: DO NOT forward GitHub Authorization header to redirect host!
        // The signed redirect URL already contains its own scoped SAS/S3 signature.
        downloadResponse = await fetch(redirectUrlString, {
          method: 'GET',
          headers: {
            'User-Agent': 'DeployPulse-Server/1.0'
          },
          signal: controller.signal
        });
      } else if (initialResponse.status === 200) {
        // In rare environments, log may be returned directly
        downloadResponse = initialResponse;
      } else {
        throw new LogDownloadError(
          `Unexpected response status ${initialResponse.status} while initiating log retrieval.`,
          initialResponse.status
        );
      }

      if (!downloadResponse.ok) {
        if (downloadResponse.status === 404 || downloadResponse.status === 410) {
          throw new LogNotFoundError(jobId);
        }
        throw new LogDownloadError(
          `Failed to download log stream: HTTP ${downloadResponse.status}`,
          downloadResponse.status
        );
      }

      const contentLengthHeader = downloadResponse.headers.get('content-length');
      if (contentLengthHeader) {
        const parsed = parseInt(contentLengthHeader, 10);
        if (!isNaN(parsed) && parsed >= 0) {
          reportedContentLength = parsed;
        }
      }

      // Step 2: Stream response body enforcing strict memory size limits
      const reader = downloadResponse.body?.getReader();
      if (!reader) {
        // Fallback for mock environments without streaming body
        const text = await downloadResponse.text();
        const textBytes = Buffer.byteLength(text, 'utf8');
        const isTruncated = textBytes > this.maxSizeBytes;
        const boundedText = isTruncated ? text.slice(-this.maxSizeBytes) : text;
        return {
          content: boundedText,
          originalSizeBytes: reportedContentLength ?? textBytes,
          downloadedSizeBytes: Math.min(textBytes, this.maxSizeBytes),
          isTruncated
        };
      }

      const chunks: Uint8Array[] = [];
      let totalBytesRead = 0;
      let isTruncated = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        if (value) {
          totalBytesRead += value.length;
          if (totalBytesRead > this.maxSizeBytes) {
            isTruncated = true;
            // Retain up to allowed cap and abort further stream consumption
            const allowedInChunk = value.length - (totalBytesRead - this.maxSizeBytes);
            if (allowedInChunk > 0) {
              chunks.push(value.slice(0, allowedInChunk));
            }
            try {
              await reader.cancel('Max log size exceeded');
            } catch {
              // Ignore reader cancel errors
            }
            break;
          }
          chunks.push(value);
        }
      }

      clearTimeout(timeoutId);

      const combinedBuffer = Buffer.concat(chunks);
      const decodedText = combinedBuffer.toString('utf8');

      return {
        content: decodedText,
        originalSizeBytes: reportedContentLength ?? totalBytesRead,
        downloadedSizeBytes: combinedBuffer.length,
        isTruncated
      };
    } catch (err: unknown) {
      clearTimeout(timeoutId);

      if (
        err instanceof LogNotFoundError ||
        err instanceof UnsafeRedirectError ||
        err instanceof GitHubRateLimitError ||
        err instanceof GitHubApiError ||
        err instanceof LogDownloadError
      ) {
        throw err;
      }

      if (err instanceof Error) {
        if (err.name === 'AbortError') {
          throw new LogDownloadTimeoutError(this.timeoutMs);
        }
        throw new LogDownloadError(`Network error downloading log: ${sanitizeGitHubMessage(err.message, this.getActiveToken())}`);
      }

      throw new LogDownloadError('An unknown error occurred while downloading log.');
    }
  }
}

export const logDownloader = new LogDownloader();
