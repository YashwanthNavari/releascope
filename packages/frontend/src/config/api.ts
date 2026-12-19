import type {
  HealthResponse,
  RepoDetailsResponse,
  PaginatedRunsResponse,
  JobsResponse,
  ApiErrorResponse,
  WorkflowAnalyzeResponse,
  PaginatedAnalysesResponse,
  AnalysisDetailResponse,
  AnalysesFilterQuery,
  AiStatusResponse,
  AiAnalysesResponse,
  AiCommitAnalysis,
  AiFinding,
  AiAnalysisJob,
  AwsEvidenceVaultStatus
} from '@deploypulse/shared';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export class FrontendApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'FrontendApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Accept': 'application/json',
      ...options?.headers
    }
  });

  if (!response.ok) {
    let errorCode = 'API_ERROR';
    let errorMessage = `Request failed with status ${response.status}`;
    let details: unknown;

    try {
      const errorJson = (await response.json()) as ApiErrorResponse;
      if (errorJson && errorJson.error) {
        errorCode = errorJson.error.code || errorCode;
        errorMessage = errorJson.error.message || errorMessage;
        details = errorJson.error.details;
      }
    } catch {
      // Non-JSON error body fallback
    }

    throw new FrontendApiError(errorMessage, response.status, errorCode, details);
  }

  return response.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/health');
}

export async function fetchRepository(owner: string, repo: string): Promise<RepoDetailsResponse> {
  return request<RepoDetailsResponse>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
}

export async function fetchWorkflowRuns(
  owner: string,
  repo: string,
  options?: {
    page?: number;
    perPage?: number;
    conclusion?: string;
    branch?: string;
  }
): Promise<PaginatedRunsResponse> {
  const queryParams = new URLSearchParams();
  if (options?.page) queryParams.set('page', String(options.page));
  if (options?.perPage) queryParams.set('perPage', String(options.perPage));
  if (options?.conclusion) queryParams.set('conclusion', options.conclusion);
  if (options?.branch) queryParams.set('branch', options.branch);

  const queryString = queryParams.toString();
  const endpoint = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/runs${queryString ? `?${queryString}` : ''}`;
  return request<PaginatedRunsResponse>(endpoint);
}

export async function fetchWorkflowJobs(
  owner: string,
  repo: string,
  runId: number
): Promise<JobsResponse> {
  return request<JobsResponse>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/runs/${runId}/jobs`
  );
}

// ==============================================================================
// Phase 11 — Real GitHub & Continuous Monitoring API Calls
// ==============================================================================

import type {
  GitHubConnectionResponse,
  GitHubRateLimitResponse,
  GitHubAccountResponse,
  GitHubRepositoriesResponse,
  WorkflowsListResponse,
  MonitoringStatusResponse,
  MonitoringRepositoriesResponse,
  MonitoringEventsResponse,
  ToggleMonitoringResponse,
  SyncMonitoringResponse,
  MonitoredBranchesResponse,
  ToggleBranchResponse,
  UpdateBranchPolicyResponse,
  AiAnalysisPolicy,
  SystemHealthStatus
} from '@deploypulse/shared';

export async function fetchGitHubConnection(): Promise<GitHubConnectionResponse> {
  return request<GitHubConnectionResponse>('/github/connection');
}

export async function fetchGitHubStatus(options?: {
  owner?: string;
  repo?: string;
  refresh?: boolean;
}): Promise<GitHubConnectionResponse> {
  const query = new URLSearchParams();
  if (options?.owner) query.set('owner', options.owner);
  if (options?.repo) query.set('repo', options.repo);
  if (options?.refresh) query.set('refresh', 'true');
  const qs = query.toString();
  return request<GitHubConnectionResponse>(`/github/status${qs ? `?${qs}` : ''}`);
}

export async function fetchGitHubRateLimit(): Promise<GitHubRateLimitResponse> {
  return request<GitHubRateLimitResponse>('/github/rate-limit');
}

export async function verifyGitHubRepository(owner: string, repo: string): Promise<GitHubConnectionResponse> {
  const query = new URLSearchParams({ owner, repo });
  return request<GitHubConnectionResponse>(`/github/verify-repository?${query.toString()}`);
}

export async function fetchRepositoryWorkflows(owner: string, repo: string): Promise<WorkflowsListResponse> {
  return request<WorkflowsListResponse>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/workflows`);
}

export async function fetchGitHubAccount(): Promise<GitHubAccountResponse> {
  return request<GitHubAccountResponse>('/github/account');
}

export async function fetchGitHubRepositories(options?: {
  all?: boolean;
  page?: number;
  perPage?: number;
}): Promise<GitHubRepositoriesResponse> {
  const query = new URLSearchParams();
  if (options?.all) query.set('all', 'true');
  if (options?.page) query.set('page', String(options.page));
  if (options?.perPage) query.set('perPage', String(options.perPage));
  const qs = query.toString();
  return request<GitHubRepositoriesResponse>(`/github/repositories${qs ? `?${qs}` : ''}`);
}

export async function fetchMonitoringStatus(): Promise<MonitoringStatusResponse> {
  return request<MonitoringStatusResponse>('/monitoring/status');
}

export async function fetchMonitoredRepositories(): Promise<MonitoringRepositoriesResponse> {
  return request<MonitoringRepositoriesResponse>('/monitoring/repositories');
}

export async function fetchMonitoringEvents(options?: {
  page?: number;
  perPage?: number;
  repoId?: number;
  branch?: string;
}): Promise<MonitoringEventsResponse> {
  const query = new URLSearchParams();
  if (options?.page) query.set('page', String(options.page));
  if (options?.perPage) query.set('perPage', String(options.perPage));
  if (options?.repoId) query.set('repoId', String(options.repoId));
  if (options?.branch && options.branch.trim()) query.set('branch', options.branch.trim());
  const qs = query.toString();
  return request<MonitoringEventsResponse>(`/monitoring/events${qs ? `?${qs}` : ''}`);
}

export async function fetchRepositoryBranches(repoId: string | number): Promise<MonitoredBranchesResponse> {
  return request<MonitoredBranchesResponse>(`/monitoring/repositories/${encodeURIComponent(String(repoId))}/branches`);
}

export async function toggleBranchMonitoring(
  repoId: string | number,
  branchName: string,
  isMonitored?: boolean
): Promise<ToggleBranchResponse> {
  return request<ToggleBranchResponse>(
    `/monitoring/repositories/${encodeURIComponent(String(repoId))}/branches/${encodeURIComponent(branchName)}/toggle`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ isMonitored })
    }
  );
}

export async function setBranchAiPolicy(
  repoId: string | number,
  branchName: string,
  policy: AiAnalysisPolicy
): Promise<UpdateBranchPolicyResponse> {
  return request<UpdateBranchPolicyResponse>(
    `/monitoring/repositories/${encodeURIComponent(String(repoId))}/branches/${encodeURIComponent(branchName)}/policy`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ policy })
    }
  );
}

export async function toggleRepositoryMonitoring(id: string, enabled?: boolean): Promise<ToggleMonitoringResponse> {
  return request<ToggleMonitoringResponse>(`/monitoring/repositories/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ enabled })
  });
}

export async function triggerMonitoringSync(): Promise<SyncMonitoringResponse> {
  return request<SyncMonitoringResponse>('/monitoring/sync', {
    method: 'POST'
  });
}

// ==============================================================================
// Failure Diagnosis & Analysis API Calls
// ==============================================================================

export async function analyzeWorkflowRun(
  owner: string,
  repo: string,
  runId: number,
  options?: { forceReanalysis?: boolean; jobId?: number }
): Promise<WorkflowAnalyzeResponse> {
  return request<WorkflowAnalyzeResponse>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/runs/${runId}/analyze`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(options || {})
    }
  );
}

export async function fetchAnalyses(filter?: AnalysesFilterQuery): Promise<PaginatedAnalysesResponse> {
  const query = new URLSearchParams();
  if (filter?.page) query.set('page', String(filter.page));
  if (filter?.perPage) query.set('perPage', String(filter.perPage));
  if (filter?.failureCategory) query.set('failureCategory', filter.failureCategory);
  if (filter?.severity) query.set('severity', filter.severity);
  if (filter?.sort) query.set('sort', filter.sort);
  if (filter?.repoOwner) query.set('repoOwner', filter.repoOwner);
  if (filter?.repoName) query.set('repoName', filter.repoName);
  const qs = query.toString();
  return request<PaginatedAnalysesResponse>(`/analyses${qs ? `?${qs}` : ''}`);
}

export async function fetchAnalysisById(id: string): Promise<AnalysisDetailResponse> {
  return request<AnalysisDetailResponse>(`/analyses/${encodeURIComponent(id)}`);
}

// ==============================================================================
// AI Commit Intelligence Engine API Calls
// ==============================================================================

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  return request<AiStatusResponse>('/ai/status');
}

export async function fetchAiAnalyses(options?: {
  repoOwner?: string;
  repoName?: string;
  page?: number;
  perPage?: number;
}): Promise<AiAnalysesResponse> {
  const query = new URLSearchParams();
  if (options?.repoOwner) query.set('repoOwner', options.repoOwner);
  if (options?.repoName) query.set('repoName', options.repoName);
  if (options?.page) query.set('page', String(options.page));
  if (options?.perPage) query.set('perPage', String(options.perPage));
  const qs = query.toString();
  return request<AiAnalysesResponse>(`/ai/analyses${qs ? `?${qs}` : ''}`);
}

export async function fetchAiAnalysisById(id: string): Promise<AiCommitAnalysis> {
  return request<AiCommitAnalysis>(`/ai/analyses/${encodeURIComponent(id)}`);
}

export async function fetchAiAnalysisByCommit(
  owner: string,
  repo: string,
  sha: string
): Promise<AiCommitAnalysis> {
  return request<AiCommitAnalysis>(
    `/ai/commits/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(sha)}`
  );
}

export async function triggerCommitAnalysis(
  owner: string,
  repo: string,
  sha: string,
  options?: { sync?: boolean; repoId?: number; branch?: string; forceRefresh?: boolean }
): Promise<{ status: string; job?: AiAnalysisJob; analysis?: AiCommitAnalysis }> {
  const query = new URLSearchParams();
  if (options?.sync) query.set('sync', 'true');
  if (options?.forceRefresh) query.set('forceRefresh', 'true');
  const qs = query.toString();

  return request<{ status: string; job?: AiAnalysisJob; analysis?: AiCommitAnalysis }>(
    `/ai/commits/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(sha)}/analyze${qs ? `?${qs}` : ''}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        repoId: options?.repoId,
        branch: options?.branch
      })
    }
  );
}

export async function fetchAiFindings(options?: {
  analysisId?: string;
  severity?: string;
  category?: string;
  limit?: number;
}): Promise<{ findings: AiFinding[]; total: number }> {
  const query = new URLSearchParams();
  if (options?.analysisId) query.set('analysisId', options.analysisId);
  if (options?.severity) query.set('severity', options.severity);
  if (options?.category) query.set('category', options.category);
  if (options?.limit) query.set('limit', String(options.limit));
  const qs = query.toString();
  return request<{ findings: AiFinding[]; total: number }>(`/ai/findings${qs ? `?${qs}` : ''}`);
}

export async function fetchAiQueue(): Promise<{
  isProcessing: boolean;
  pendingCount: number;
  currentJob: any;
}> {
  return request<{ isProcessing: boolean; pendingCount: number; currentJob: any }>('/ai/queue');
}

export async function retryAiJob(jobId: string): Promise<{ success: boolean; message: string }> {
  return request<{ success: boolean; message: string }>(`/ai/analyses/${encodeURIComponent(jobId)}/retry`, {
    method: 'POST'
  });
}

export async function fetchAwsStatus(verify = false): Promise<AwsEvidenceVaultStatus> {
  return request<AwsEvidenceVaultStatus>(`/aws/status${verify ? '?verify=true' : ''}`);
}

export async function seedWinterReliefDemo(): Promise<{
  simulated: boolean;
  analysis: { id: string; repoOwner: string; repoName: string; failureCategory: string };
}> {
  return request('/demo/winter-relief', {
    method: 'POST'
  });
}

export interface SettingsOverviewResponse {
  checkedAt: string;
  runtime: { version: string; nodeVersion: string; environment: string; uptimeSeconds: number };
  database: { healthy: boolean; status?: SystemHealthStatus; type: string; journalMode: string; sizeBytes?: number | null };
  github: {
    tokenConfigured: boolean;
    configuredUsername: string | null;
    configuredRepository?: string | null;
    state?: string;
    status?: SystemHealthStatus;
    authenticatedUser?: string | null;
    lastCheckedAt?: string | null;
  };
  monitoring: {
    running: boolean;
    status?: SystemHealthStatus;
    pollIntervalSeconds: number;
    lastSyncAt: string | null;
    lastSuccessfulSyncAt?: string | null;
    lastError?: string | null;
    rateLimitPausedUntil?: string | null;
    etagEnabled: boolean;
    monitoredReposCount: number;
  };
  ai: {
    enabled: boolean;
    status?: SystemHealthStatus;
    runtimeAvailable: boolean;
    modelAvailable: boolean;
    modelName: string;
    baseUrl: string;
    lastSuccessfulInferenceAt?: string | null;
    queue: { pendingJobs: number; runningJobs: number; completedJobs: number; failedJobs: number };
  };
  diagnostics: {
    status?: SystemHealthStatus;
    analyzerVersion?: string;
    registeredRulesCount: number;
    categoriesCount?: number;
    lastAnalysisAt?: string | null;
  };
  storage: {
    status?: SystemHealthStatus;
    sqliteSizeBytes?: number | null;
    awsConfigured: boolean;
    awsStatus?: SystemHealthStatus;
    awsRegion: string;
    awsBucketConfigured: boolean;
    awsPrefix: string;
    awsArchivedCount: number;
    awsLastArchiveAt: string | null;
    wormSupported?: boolean;
  };
}

export interface MonitoringSettingsResponse {
  running: boolean;
  pollIntervalSeconds: number;
  minPollIntervalSeconds: number;
  maxPollIntervalSeconds: number;
  etagConditionalRequests: boolean;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt?: string | null;
  lastError?: string | null;
  rateLimitPausedUntil?: string | null;
  monitoredReposCount: number;
  totalReposCount: number;
  tokenConfigured: boolean;
}

export interface DiagnosticRuleMetadata {
  id: string;
  category: string;
  name: string;
  description: string;
  specificity: number;
  matchStrength: string;
  patternsCount: number;
  active: boolean;
  recommendations: string[];
}

export interface DiagnosticRulesRegistryResponse {
  totalRules: number;
  activeRules: number;
  mutable: boolean;
  byCategory: Record<string, number>;
  rules: DiagnosticRuleMetadata[];
}

export interface SecuritySettingsResponse {
  controls: Array<{ id: string; name: string; status: 'IMPLEMENTED' | 'NOT_IMPLEMENTED'; detail: string }>;
  credentialsExposedToClient: boolean;
}

export interface NotificationSettingsResponse {
  implemented: boolean;
  channels: Array<{ id: string; label: string; status: string }>;
  message: string;
}

export interface DataManagementResponse {
  databaseHealthy: boolean;
  storageType: string;
  counts: {
    analyses: number;
    monitoredRepositories: number;
    monitoredBranches: number;
    aiCommitAnalyses: number;
    codeWorkspaces: number;
  };
  exportSupported: boolean;
  bulkClearSupported: boolean;
}

export interface DiagnosticsSummaryResponse {
  generatedAt: string;
  application: string;
  version: string;
  analyzerVersion?: string;
  nodeVersion: string;
  environment: string;
  checks: Record<string, unknown>;
  registeredRulesCount: number;
  recentEvents?: Array<{
    id: string;
    timestamp: string;
    source: string;
    level: string;
    code: string;
    message: string;
  }>;
}

export async function fetchSettingsOverview(): Promise<SettingsOverviewResponse> {
  return request<SettingsOverviewResponse>('/settings/overview');
}

export async function fetchMonitoringSettings(): Promise<MonitoringSettingsResponse> {
  return request<MonitoringSettingsResponse>('/settings/monitoring');
}

export async function updateMonitoringSettings(pollIntervalSeconds: number): Promise<{ success: boolean; pollIntervalSeconds: number; updatedAt: string }> {
  return request('/settings/monitoring', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pollIntervalSeconds })
  });
}

export async function fetchDiagnosticRulesRegistry(): Promise<DiagnosticRulesRegistryResponse> {
  return request<DiagnosticRulesRegistryResponse>('/settings/diagnostics/rules');
}

export async function fetchSecuritySettings(): Promise<SecuritySettingsResponse> {
  return request<SecuritySettingsResponse>('/settings/security');
}

export async function fetchNotificationSettings(): Promise<NotificationSettingsResponse> {
  return request<NotificationSettingsResponse>('/settings/notifications');
}

export async function fetchDataManagementSettings(): Promise<DataManagementResponse> {
  return request<DataManagementResponse>('/settings/data');
}

export async function fetchDiagnosticsSummary(): Promise<DiagnosticsSummaryResponse> {
  return request<DiagnosticsSummaryResponse>('/settings/diagnostics');
}


