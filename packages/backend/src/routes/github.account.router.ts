import { Router, Request, Response, NextFunction } from 'express';
import { githubAccountService } from '../services/github/github.account.service.js';
import { AppError } from '../middleware/errorHandler.js';

export const githubAccountRouter = Router();

/**
 * GET /api/github/connection
 * Verify whether the configured GitHub token is active and valid.
 */
githubAccountRouter.get('/github/connection', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await githubAccountService.verifyConnection();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/github/account
 * Retrieve profile metadata for the authenticated GitHub user.
 */
githubAccountRouter.get('/github/account', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await githubAccountService.getAccount();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/github/repositories
 * List all repositories accessible under the authenticated account.
 */
githubAccountRouter.get('/github/repositories', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { page, perPage, all } = req.query;

    const fetchAll = all === 'true' || all === '1';
    if (fetchAll) {
      const result = await githubAccountService.getRepositories({ all: true });
      return res.json(result);
    }

    let parsedPage = 1;
    let parsedPerPage = 30;

    if (page !== undefined) {
      if (typeof page !== 'string' || !/^\d+$/.test(page) || parseInt(page, 10) < 1) {
        throw new AppError('The "page" query parameter must be a positive integer.', 400, 'INVALID_PAGINATION_PARAM');
      }
      parsedPage = parseInt(page, 10);
    }

    if (perPage !== undefined) {
      if (typeof perPage !== 'string' || !/^\d+$/.test(perPage) || parseInt(perPage, 10) < 1 || parseInt(perPage, 10) > 100) {
        throw new AppError('The "perPage" query parameter must be an integer between 1 and 100.', 400, 'INVALID_PAGINATION_PARAM');
      }
      parsedPerPage = parseInt(perPage, 10);
    }

    const result = await githubAccountService.getRepositories({
      page: parsedPage,
      perPage: parsedPerPage
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/github/status
 * Return explicit runtime GitHub connection state without leaking credentials or failing on NOT_CONFIGURED.
 */
githubAccountRouter.get('/github/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const owner = typeof req.query.owner === 'string' && req.query.owner.trim() ? req.query.owner.trim() : undefined;
    const repo = typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo.trim() : undefined;
    const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';

    if ((owner && !repo) || (!owner && repo)) {
      throw new AppError('Both "owner" and "repo" query parameters are required when specifying a repository.', 400, 'INVALID_PARAMETER');
    }

    const result = await githubAccountService.getConnectionStatus({ owner, repo, forceRefresh });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/github/rate-limit
 * Return GitHub REST API rate-limit buckets for the configured backend token.
 */
githubAccountRouter.get('/github/rate-limit', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await githubAccountService.getRateLimitStatus();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/github/verify-repository
 * Verify authenticated repository access and GitHub Actions workflow/run visibility.
 */
githubAccountRouter.get('/github/verify-repository', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerParam = typeof req.query.owner === 'string' && req.query.owner.trim() ? req.query.owner.trim() : undefined;
    const repoParam = typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo.trim() : undefined;

    let target: { owner: string; repo: string } | null = null;
    if (ownerParam || repoParam) {
      if (!ownerParam || !repoParam) {
        throw new AppError('Both "owner" and "repo" query parameters are required.', 400, 'INVALID_PARAMETER');
      }
      target = { owner: ownerParam, repo: repoParam };
    } else {
      target = githubAccountService.parseTargetRepository();
    }

    if (!target) {
      throw new AppError(
        'Specify "owner" and "repo" query parameters or set GITHUB_TARGET_REPO in the backend environment.',
        400,
        'INVALID_PARAMETER'
      );
    }

    const result = await githubAccountService.getConnectionStatus({
      owner: target.owner,
      repo: target.repo,
      forceRefresh: true
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/github/permissions
 * Inspect token scopes, rate limit allowance, and read-only status.
 */
githubAccountRouter.get('/github/permissions', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await githubAccountService.getPermissions();
    res.json(result);
  } catch (err) {
    next(err);
  }
});
