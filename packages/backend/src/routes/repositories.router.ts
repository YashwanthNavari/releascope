import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { githubRepositoryService } from '../services/github/github.repository.service.js';
import { githubWorkflowService } from '../services/github/github.workflow.service.js';
import { githubJobService } from '../services/github/github.job.service.js';

export const repositoriesRouter = Router();

/**
 * GET /api/repos/:owner/:repo
 * Validate and retrieve public repository metadata
 */
repositoriesRouter.get(
  '/repos/:owner/:repo',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { owner, repo } = req.params;
      const data = await githubRepositoryService.getRepository(owner, repo);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/repos/:owner/:repo/workflows
 * Retrieve GitHub Actions workflows configured for a repository
 */
repositoriesRouter.get(
  '/repos/:owner/:repo/workflows',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { owner, repo } = req.params;
      const data = await githubWorkflowService.getWorkflows(owner, repo);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/repos/:owner/:repo/runs
 * Retrieve recent workflow runs with pagination, conclusion filtering, and branch filtering
 */
repositoriesRouter.get(
  '/repos/:owner/:repo/runs',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { owner, repo } = req.params;
      const { page, perPage, conclusion, branch } = req.query;

      const data = await githubWorkflowService.getWorkflowRuns(owner, repo, {
        page: page ? String(page) : undefined,
        perPage: perPage ? String(perPage) : undefined,
        conclusion: conclusion ? String(conclusion) : undefined,
        branch: branch ? String(branch) : undefined
      });

      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/repos/:owner/:repo/runs/:runId/jobs
 * Retrieve jobs belonging to a workflow run
 */
repositoriesRouter.get(
  '/repos/:owner/:repo/runs/:runId/jobs',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { owner, repo, runId } = req.params;
      const { page, perPage } = req.query;

      const data = await githubJobService.getWorkflowJobs(owner, repo, runId, {
        page: page ? String(page) : undefined,
        perPage: perPage ? String(perPage) : undefined
      });

      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  }
);
