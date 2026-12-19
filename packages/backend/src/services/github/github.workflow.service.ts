import type {
  PaginatedRunsResponse,
  WorkflowRun,
  RunStatus,
  RunConclusion,
  GitHubWorkflowSummary,
  WorkflowsListResponse
} from '@deploypulse/shared';
import { githubClient, GitHubClient } from './github.client.js';
import { validateRepoParams, validateRunId, validatePaginationParams } from './github.validation.js';
import { GitHubValidationError } from './github.errors.js';
import type {
  GitHubRawWorkflowRunsResponse,
  GitHubRawWorkflowRun,
  GitHubRawWorkflowsResponse,
  GitHubRawWorkflow
} from './github.types.js';

const VALID_CONCLUSIONS: ReadonlySet<string> = new Set([
  'success',
  'failure',
  'neutral',
  'cancelled',
  'timed_out',
  'action_required',
  'skipped'
]);

export interface GetWorkflowRunsOptions {
  page?: number | string;
  perPage?: number | string;
  conclusion?: string;
  branch?: string;
}

export class GitHubWorkflowService {
  constructor(private readonly client: GitHubClient = githubClient) {}

  private mapWorkflowRun(owner: string, repo: string, raw: GitHubRawWorkflowRun): WorkflowRun {
    let durationSeconds: number | null = null;
    const startTime = raw.run_started_at || raw.created_at;
    if (startTime && raw.updated_at && raw.status === 'completed') {
      const start = new Date(startTime).getTime();
      const end = new Date(raw.updated_at).getTime();
      if (!isNaN(start) && !isNaN(end) && end >= start) {
        durationSeconds = Math.floor((end - start) / 1000);
      }
    }

    return {
      id: raw.id,
      name: raw.name || `Run #${raw.run_number}`,
      workflowId: raw.workflow_id,
      status: (raw.status as RunStatus) || 'completed',
      conclusion: (raw.conclusion as RunConclusion) ?? null,
      branch: raw.head_branch || 'unknown',
      commitSha: raw.head_sha || '',
      commitMessage: raw.head_commit?.message?.split('\n')[0] || '',
      author: raw.actor?.login || raw.head_commit?.author?.name || 'unknown',
      event: raw.event || 'push',
      createdAt: raw.created_at,
      updatedAt: raw.updated_at,
      runStartedAt: raw.run_started_at ?? null,
      durationSeconds,
      htmlUrl: raw.html_url || `https://github.com/${owner}/${repo}/actions/runs/${raw.id}`,
      runNumber: raw.run_number
    };
  }

  public async getWorkflows(owner: string, repo: string): Promise<WorkflowsListResponse> {
    validateRepoParams(owner, repo);
    const endpoint = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows`;
    const response = await this.client.get<GitHubRawWorkflowsResponse>(endpoint, { per_page: 100 });
    const rawWorkflows = response.data.workflows || [];

    const workflows: GitHubWorkflowSummary[] = rawWorkflows.map((wf: GitHubRawWorkflow) => ({
      id: wf.id,
      name: wf.name,
      path: wf.path,
      state: wf.state,
      htmlUrl: wf.html_url || `https://github.com/${owner}/${repo}/actions/workflows/${encodeURIComponent(wf.path)}`,
      badgeUrl: wf.badge_url,
      createdAt: wf.created_at,
      updatedAt: wf.updated_at
    }));

    return {
      workflows,
      totalCount: response.data.total_count ?? workflows.length,
      rateLimit: response.rateLimit
    };
  }

  public async getWorkflowRun(owner: string, repo: string, runIdParam: string | number): Promise<WorkflowRun> {
    validateRepoParams(owner, repo);
    const runId = validateRunId(runIdParam);
    const endpoint = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${runId}`;
    const response = await this.client.get<GitHubRawWorkflowRun>(endpoint);
    return this.mapWorkflowRun(owner, repo, response.data);
  }

  public async getWorkflowRuns(
    owner: string,
    repo: string,
    options?: GetWorkflowRunsOptions
  ): Promise<PaginatedRunsResponse> {
    validateRepoParams(owner, repo);

    const { page, perPage } = validatePaginationParams(options?.page, options?.perPage);

    const queryParams: Record<string, string | number | undefined> = {
      page,
      per_page: perPage
    };

    if (options?.conclusion) {
      const cleanConclusion = options.conclusion.trim().toLowerCase();
      if (!VALID_CONCLUSIONS.has(cleanConclusion)) {
        throw new GitHubValidationError(
          `Invalid conclusion filter '${options.conclusion}'. Valid values are: ${Array.from(VALID_CONCLUSIONS).join(', ')}.`
        );
      }
      // GitHub actions API accepts 'status' query for conclusion like 'success', 'failure', 'cancelled'
      queryParams['status'] = cleanConclusion;
    }

    if (options?.branch) {
      const cleanBranch = options.branch.trim();
      if (cleanBranch.length > 0) {
        queryParams['branch'] = cleanBranch;
      }
    }

    const endpoint = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs`;
    const response = await this.client.get<GitHubRawWorkflowRunsResponse>(endpoint, queryParams);

    const rawRuns = response.data.workflow_runs || [];
    const totalCount = response.data.total_count ?? 0;
    const totalPages = totalCount > 0 ? Math.ceil(totalCount / perPage) : 0;

    const runs: WorkflowRun[] = rawRuns.map((raw: GitHubRawWorkflowRun) => this.mapWorkflowRun(owner, repo, raw));

    return {
      runs,
      totalCount,
      page,
      perPage,
      totalPages,
      rateLimit: response.rateLimit
    };
  }
}

export const githubWorkflowService = new GitHubWorkflowService();
