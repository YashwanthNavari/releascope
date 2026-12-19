/**
 * Raw GitHub REST API response shapes for actions and repositories
 */

export interface GitHubRawRepository {
  id?: number;
  name: string;
  full_name: string;
  owner: {
    login: string;
    id: number;
    avatar_url: string;
  };
  private: boolean;
  visibility?: string;
  html_url: string;
  description: string | null;
  default_branch: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  created_at: string;
  updated_at: string;
}

export interface GitHubRawWorkflowRun {
  id: number;
  name: string;
  workflow_id: number;
  status: string;
  conclusion: string | null;
  head_branch: string;
  head_sha: string;
  head_commit?: {
    id: string;
    message: string;
    author?: {
      name: string;
      email: string;
    };
  } | null;
  actor?: {
    login: string;
  } | null;
  event: string;
  created_at: string;
  updated_at: string;
  run_started_at?: string | null;
  html_url: string;
  run_number: number;
}

export interface GitHubRawWorkflowRunsResponse {
  total_count: number;
  workflow_runs: GitHubRawWorkflowRun[];
}

export interface GitHubRawJobStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
  started_at: string | null;
  completed_at: string | null;
}

export interface GitHubRawJob {
  id: number;
  run_id: number;
  name: string;
  status: string;
  conclusion: string | null;
  started_at: string | null;
  completed_at: string | null;
  html_url: string;
  runner_name?: string | null;
  runner_group_name?: string | null;
  steps?: GitHubRawJobStep[];
}

export interface GitHubRawJobsResponse {
  total_count: number;
  jobs: GitHubRawJob[];
}

export interface GitHubRawWorkflow {
  id: number;
  name: string;
  path: string;
  state: string;
  created_at: string;
  updated_at: string;
  html_url: string;
  badge_url?: string;
}

export interface GitHubRawWorkflowsResponse {
  total_count: number;
  workflows: GitHubRawWorkflow[];
}

export interface GitHubRawRateLimitBucket {
  limit: number;
  remaining: number;
  reset: number;
  used: number;
}

export interface GitHubRawRateLimitResponse {
  resources?: {
    core?: GitHubRawRateLimitBucket;
    search?: GitHubRawRateLimitBucket;
    graphql?: GitHubRawRateLimitBucket;
  };
  rate?: GitHubRawRateLimitBucket;
}

export interface GitHubClientResponse<T> {
  data: T;
  rateLimit: {
    limit: number;
    remaining: number;
    reset: number;
    used: number;
  };
  status: number;
  etag?: string | null;
  notModified?: boolean;
  oauthScopes?: string[] | null;
  acceptedOauthScopes?: string[] | null;
}

export interface GitHubTreeItem {
  path: string;
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
  url: string;
}

export interface GitHubTreeResponse {
  sha: string;
  url: string;
  tree: GitHubTreeItem[];
  truncated: boolean;
}

export interface GitHubBlobResponse {
  sha: string;
  node_id: string;
  size: number;
  url: string;
  content: string;
  encoding: 'base64' | 'utf-8';
}

export interface GitHubBranchSummary {
  name: string;
  commit: {
    sha: string;
    url: string;
  };
  protected: boolean;
}

