import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import type {
  AnalysesFilterQuery,
  PaginatedAnalysesResponse,
  AnalysisDetailResponse,
  WorkflowAnalyzeResponse,
  AnalysisResult
} from '@deploypulse/shared';
import { AppError } from '../middleware/errorHandler.js';
import { validateRepoParams, validateRunId } from '../services/github/github.validation.js';
import { githubJobService } from '../services/github/github.job.service.js';
import { githubWorkflowService } from '../services/github/github.workflow.service.js';
import { logProcessor } from '../services/logs/log.processor.js';
import { analyzerEngine } from '../services/analyzer/analyzer.engine.js';
import { analysisPersistenceService } from '../services/analysis/analysis.persistence.service.js';
import { aiService } from '../modules/ai/ai.service.js';

export const analysisRouter = Router();

/**
 * GET /api/analyses
 * Retrieve paginated and filtered failure analysis history.
 */
import { ANALYZER_CONSTANTS } from '../services/analyzer/analyzer.constants.js';

const VALID_CATEGORIES = ANALYZER_CONSTANTS.ALL_CATEGORIES as readonly string[];
const VALID_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

analysisRouter.get('/analyses', (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawPage = req.query.page;
    const rawPerPage = req.query.perPage;

    if (rawPage !== undefined) {
      const raw = String(rawPage).trim();
      if (!/^\d+$/.test(raw)) {
        throw new AppError('Page must be a positive integer.', 400, 'INVALID_PARAMETER');
      }
    }
    const page = rawPage ? parseInt(String(rawPage), 10) : 1;
    if (isNaN(page) || page < 1) {
      throw new AppError('Page must be a positive integer.', 400, 'INVALID_PARAMETER');
    }

    if (rawPerPage !== undefined) {
      const raw = String(rawPerPage).trim();
      if (!/^\d+$/.test(raw)) {
        throw new AppError('PerPage must be an integer between 1 and 100.', 400, 'INVALID_PARAMETER');
      }
    }
    const perPage = rawPerPage ? parseInt(String(rawPerPage), 10) : 20;
    if (isNaN(perPage) || perPage < 1 || perPage > 100) {
      throw new AppError('PerPage must be an integer between 1 and 100.', 400, 'INVALID_PARAMETER');
    }

    if (req.query.failureCategory) {
      const cat = String(req.query.failureCategory).trim();
      if (!VALID_CATEGORIES.includes(cat)) {
        throw new AppError(`Unsupported failureCategory filter value: "${cat}".`, 400, 'INVALID_PARAMETER');
      }
    }

    if (req.query.severity) {
      const sev = String(req.query.severity).trim();
      if (!VALID_SEVERITIES.includes(sev)) {
        throw new AppError(`Unsupported severity filter value: "${sev}".`, 400, 'INVALID_PARAMETER');
      }
    }

    if (req.query.sort) {
      const sort = String(req.query.sort).trim();
      if (sort !== 'newest' && sort !== 'oldest') {
        throw new AppError('Sort must be either "newest" or "oldest".', 400, 'INVALID_PARAMETER');
      }
    }

    if (req.query.repoOwner) {
      const owner = String(req.query.repoOwner).trim();
      if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(owner)) {
        throw new AppError('Invalid repoOwner query parameter format.', 400, 'INVALID_PARAMETER');
      }
    }

    if (req.query.repoName) {
      const repo = String(req.query.repoName).trim();
      if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(repo)) {
        throw new AppError('Invalid repoName query parameter format.', 400, 'INVALID_PARAMETER');
      }
    }

    const query: AnalysesFilterQuery = {
      page,
      perPage,
      repoOwner: req.query.repoOwner ? String(req.query.repoOwner).trim() : undefined,
      repoName: req.query.repoName ? String(req.query.repoName).trim() : undefined,
      failureCategory: req.query.failureCategory ? (String(req.query.failureCategory).trim() as any) : undefined,
      severity: req.query.severity ? (String(req.query.severity).trim() as any) : undefined,
      sort: req.query.sort === 'oldest' ? 'oldest' : 'newest'
    };

    const result: PaginatedAnalysesResponse = analysisPersistenceService.listAnalyses(query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/analyses/:analysisId
 * Retrieve a specific stored failure analysis by its unique identifier.
 */
analysisRouter.get('/analyses/:analysisId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { analysisId } = req.params;

    if (!analysisId || !/^[a-zA-Z0-9_-]{1,64}$/.test(analysisId)) {
      throw new AppError('Invalid analysis ID format.', 400, 'INVALID_PARAMETER');
    }

    const analysis = analysisPersistenceService.getAnalysisById(analysisId);
    if (!analysis) {
      throw new AppError(`Analysis #${analysisId} not found.`, 404, 'RESOURCE_NOT_FOUND');
    }

    const response: AnalysisDetailResponse = { analysis };
    res.status(200).json(response);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/repos/:owner/:repo/runs/:runId/analyze
 * POST /api/repos/:owner/:repo/runs/:runId/jobs/:jobId/analyze
 * Analyze failed jobs in a workflow run, sanitize logs, classify root failure, and persist report.
 */
const handleAnalyze = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { owner, repo, runId: runIdParam, jobId: jobIdParam } = req.params;
    validateRepoParams(owner, repo);
    const runId = validateRunId(runIdParam);

    if (req.body !== undefined && req.body !== null && (typeof req.body !== 'object' || Array.isArray(req.body))) {
      throw new AppError('Invalid request body. Expected a JSON object.', 400, 'INVALID_PARAMETER');
    }

    const specificJobId = jobIdParam ? validateRunId(jobIdParam) : req.body?.jobId ? validateRunId(req.body.jobId) : null;

    // Retrieve jobs for this workflow run
    const jobsResponse = await githubJobService.getWorkflowJobs(owner, repo, runId);

    // Identify target jobs
    let targetJobs = jobsResponse.jobs;
    if (specificJobId) {
      targetJobs = targetJobs.filter(j => j.id === specificJobId);
      if (targetJobs.length === 0) {
        throw new AppError(`Job #${specificJobId} does not belong to workflow run #${runId}.`, 400, 'JOB_RUN_MISMATCH');
      }
    } else {
      // Find all failed jobs
      targetJobs = targetJobs.filter(j => j.conclusion === 'failure');
      if (targetJobs.length === 0) {
        throw new AppError(`Workflow run #${runId} contains no failed jobs to analyze.`, 400, 'JOB_NOT_FAILED');
      }
    }

    // Attempt to fetch exact run details for metadata (workflowName, branch, commitSha)
    let workflowName = `${repo}-workflow`;
    let branch = 'main';
    let commitSha = 'unknown';

    try {
      const currentRun = await githubWorkflowService.getWorkflowRun(owner, repo, runId);
      workflowName = currentRun.name;
      branch = currentRun.branch;
      commitSha = currentRun.commitSha;
    } catch {
      try {
        const runsResponse = await githubWorkflowService.getWorkflowRuns(owner, repo, { page: 1, perPage: 100 });
        const currentRun = runsResponse.runs.find(r => r.id === runId);
        if (currentRun) {
          workflowName = currentRun.name;
          branch = currentRun.branch;
          commitSha = currentRun.commitSha;
        }
      } catch {
        // Fallback to defaults if run metadata fetch encounters transient errors
      }
    }

    const analyses: AnalysisResult[] = [];

    for (const job of targetJobs) {
      // Step 1: Check if this job has already been analyzed
      const existing = analysisPersistenceService.getAnalysisByJob(owner, repo, runId, job.id);
      if (existing && req.query.force !== 'true') {
        analyses.push(existing);
        continue;
      }

      // Step 2: Download, stream (10MB limit), normalize, and redact job log
      const processedLog = await logProcessor.processFailedJobLog(owner, repo, runId, job.id);

      // Step 3: Run explainable rule-based failure analysis
      const analysisResult = analyzerEngine.analyzeJobLog(processedLog, {
        workflowName,
        branch,
        commitSha,
        htmlUrl: job.htmlUrl
      });

      // Step 4: Persist result to SQLite
      const saved = analysisPersistenceService.saveAnalysis(analysisResult);
      analyses.push(saved);

      // Step 5: Advance AI commit intelligence lifecycle with correlated CI log failure
      if (commitSha && commitSha !== 'unknown') {
        try {
          aiService.correlateWorkflowRun({
            owner,
            repo,
            sha: commitSha,
            runId,
            workflowName,
            conclusion: 'failure'
          });
        } catch {
          // Non-blocking
        }
      }
    }

    const response: WorkflowAnalyzeResponse = {
      runId,
      repoOwner: owner,
      repoName: repo,
      analyses
    };

    res.status(200).json(response);
  } catch (err) {
    next(err);
  }
};

analysisRouter.post('/repos/:owner/:repo/runs/:runId/analyze', handleAnalyze);
analysisRouter.post('/repos/:owner/:repo/runs/:runId/jobs/:jobId/analyze', handleAnalyze);
