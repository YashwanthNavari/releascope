/**
 * DeployPulse Shared Contracts and Types
 */

export type HealthStatus = 'ok' | 'degraded' | 'error';
export type DatabaseStatus = 'connected' | 'uninitialized' | 'error';

export interface HealthResponse {
  status: HealthStatus;
  version: string;
  timestamp: string;
  uptime: number;
  database: DatabaseStatus;
}

export type FailureCategory =
  | 'DEPENDENCY_ERROR'
  | 'TEST_FAILURE'
  | 'BUILD_OR_COMPILATION'
  | 'LINT_OR_FORMATTING'
  | 'DOCKER_BUILD'
  | 'MISSING_CONFIGURATION'
  | 'PERMISSION_OR_AUTH'
  | 'NETWORK_OR_TIMEOUT'
  | 'RESOURCE_LIMIT'
  | 'UNKNOWN';

export type MatchStrength = 'HIGH' | 'MEDIUM' | 'LOW';
export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
  used: number;
}

export interface RepoInfo {
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  visibility: string;
  isPrivate: boolean;
  htmlUrl: string;
  language: string | null;
  starsCount: number;
  forksCount: number;
  openIssuesCount: number;
  createdAt: string;
  updatedAt: string;
}

export type RunStatus = 'completed' | 'in_progress' | 'queued' | 'requested' | 'waiting' | 'pending';
export type RunConclusion =
  | 'success'
  | 'failure'
  | 'neutral'
  | 'cancelled'
  | 'timed_out'
  | 'action_required'
  | 'skipped'
  | null;

export interface WorkflowRun {
  id: number;
  name: string;
  workflowId: number;
  status: RunStatus;
  conclusion: RunConclusion;
  branch: string;
  commitSha: string;
  commitMessage: string;
  author: string;
  event: string;
  createdAt: string;
  updatedAt: string;
  runStartedAt: string | null;
  durationSeconds: number | null;
  htmlUrl: string;
  runNumber: number;
}

export interface WorkflowJobStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
  startedAt: string | null;
  completedAt: string | null;
}

export interface WorkflowJob {
  id: number;
  runId: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationSeconds: number | null;
  htmlUrl: string;
  runnerName: string | null;
  runnerGroupName: string | null;
  steps: WorkflowJobStep[];
}

export type EvidenceContribution = 'DIRECT' | 'SUPPORTING' | 'INFERENCE';

export const FAILURE_CATEGORY_LABELS: Record<FailureCategory, string> = {
  DEPENDENCY_ERROR: 'Dependency',
  TEST_FAILURE: 'Test',
  BUILD_OR_COMPILATION: 'Build/Compilation',
  LINT_OR_FORMATTING: 'Lint/Formatting',
  DOCKER_BUILD: 'Docker Build',
  MISSING_CONFIGURATION: 'Missing Configuration',
  PERMISSION_OR_AUTH: 'Permission/Authorization',
  NETWORK_OR_TIMEOUT: 'Network/Timeout',
  RESOURCE_LIMIT: 'Resource Limits',
  UNKNOWN: 'Unknown'
};

export interface EvidenceSnippet {
  lineNumber: number;
  content: string;
  matchedPattern: string;
  ruleId?: string;
  category?: FailureCategory;
  contribution?: EvidenceContribution;
  isTruncated?: boolean;
}

export interface AnalysisResult {
  id: string;
  repoOwner: string;
  repoName: string;
  runId: number;
  jobId: number;
  workflowName: string;
  branch: string;
  commitSha: string;
  jobName: string;
  failureCategory: FailureCategory;
  categoryDisplayName?: string;
  severity: Severity;
  matchStrength: MatchStrength;
  summary: string;
  evidence: EvidenceSnippet[];
  recommendations: string[];
  createdAt: string;
  isLogTruncated: boolean;
  htmlUrl: string;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
  timestamp: string;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}

export interface RunsFilterQuery {
  page?: number;
  perPage?: number;
  conclusion?: RunConclusion;
  branch?: string;
}

export interface PaginatedRunsResponse {
  runs: WorkflowRun[];
  totalCount: number;
  page: number;
  perPage: number;
  totalPages: number;
  rateLimit?: RateLimitInfo;
}

export interface JobsResponse {
  jobs: WorkflowJob[];
  totalCount: number;
  rateLimit?: RateLimitInfo;
}

export interface RepoDetailsResponse {
  repo: RepoInfo;
  rateLimit?: RateLimitInfo;
}

export interface AnalysesFilterQuery {
  page?: number;
  perPage?: number;
  repoOwner?: string;
  repoName?: string;
  failureCategory?: FailureCategory;
  severity?: Severity;
  sort?: 'newest' | 'oldest';
}

export interface PaginatedAnalysesResponse {
  analyses: AnalysisResult[];
  totalCount: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export interface AnalysisDetailResponse {
  analysis: AnalysisResult;
}

export interface WorkflowAnalyzeResponse {
  runId: number;
  repoOwner: string;
  repoName: string;
  analyses: AnalysisResult[];
}

// ==============================================================================
// Phase 11 — Real GitHub Account Integration Contracts
// ==============================================================================

export interface GitHubAccountInfo {
  login: string;
  id: number;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
  type: string;
  publicRepos: number;
  totalPrivateRepos?: number;
  createdAt: string;
  updatedAt: string;
}

export type GitHubConnectionState =
  | 'NOT_CONFIGURED'
  | 'CONNECTED'
  | 'AUTHENTICATION_FAILED'
  | 'INSUFFICIENT_PERMISSIONS'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'API_UNAVAILABLE'
  | 'ACCOUNT_MISMATCH';

export type SystemHealthStatus =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'NOT_CONFIGURED'
  | 'DISCONNECTED'
  | 'UNAVAILABLE'
  | 'ERROR'
  | 'UNKNOWN';

export interface GitHubRepositoryAccessVerification {
  repository: string;
  accessible: boolean;
  private?: boolean;
  visibility?: string;
  defaultBranch?: string;
  permissions?: {
    admin: boolean;
    push: boolean;
    pull: boolean;
  };
  errorCode?: string;
  message?: string;
}

export interface GitHubActionsAccessVerification {
  repository: string;
  workflowsAccessible: boolean;
  runsAccessible: boolean;
  workflowCount?: number;
  recentRunCount?: number;
  logsAccessStatus: 'VERIFIED' | 'UNVERIFIED' | 'FORBIDDEN' | 'UNAVAILABLE' | 'NO_RUNS';
  errorCode?: string;
  message?: string;
}

export interface GitHubRateLimitResponse {
  state: GitHubConnectionState;
  rateLimit: RateLimitInfo | null;
  resources?: {
    core?: RateLimitInfo;
    search?: RateLimitInfo;
    graphql?: RateLimitInfo;
  };
  checkedAt: string;
  message?: string;
}

export interface GitHubWorkflowSummary {
  id: number;
  name: string;
  path: string;
  state: string;
  htmlUrl: string;
  badgeUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowsListResponse {
  workflows: GitHubWorkflowSummary[];
  totalCount: number;
  rateLimit?: RateLimitInfo;
}

export interface GitHubConnectionResponse {
  connected: boolean;
  state?: GitHubConnectionState;
  message?: string;
  authenticatedUser: string;
  configuredUsername: string;
  configuredRepository?: string | null;
  usernameMatches: boolean;
  tokenType: string;
  oauthScopes?: string[] | null;
  scopesHeaderAvailable?: boolean;
  repositoryAccess?: GitHubRepositoryAccessVerification;
  actionsAccess?: GitHubActionsAccessVerification;
  rateLimit: RateLimitInfo;
  requiredEnvVar?: string;
  minimumPermissions?: string[];
  cached?: boolean;
  checkedAt: string;
}

export interface GitHubAccountResponse {
  account: GitHubAccountInfo;
  rateLimit: RateLimitInfo;
}

export interface GitHubRepositoryItem {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  visibility: 'public' | 'private' | 'internal';
  description: string | null;
  defaultBranch: string;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  /** Account-level repository permissions on GitHub */
  accountPermissions: {
    admin: boolean;
    push: boolean;
    pull: boolean;
  };
  /** Legacy alias for backwards compatibility */
  permissions?: {
    admin: boolean;
    push: boolean;
    pull: boolean;
  };
  /** Verified effective token boundary — read-only status derived from GitHub headers when exposed */
  tokenEffectiveAccess: {
    readOnly: boolean | null;
    canReadActions: boolean | null;
  };
  fork: boolean;
  archived: boolean;
  disabled: boolean;
  openIssuesCount: number;
  stargazersCount: number;
}

export interface GitHubRepositoriesResponse {
  repositories: GitHubRepositoryItem[];
  totalCount: number;
  page: number;
  perPage: number;
  totalPages?: number;
  rateLimit: RateLimitInfo;
}

export interface GitHubPermissionsResponse {
  authenticatedUser: string;
  configuredUsername: string;
  usernameMatches: boolean;
  scopes: string[];
  scopesHeaderAvailable?: boolean;
  tokenType?: string;
  readOnly: boolean | null;
  actionsLogAccess: boolean | null;
  rateLimit: RateLimitInfo;
  note?: string;
}

// ==============================================================================
// Phase 11B — Continuous Repository Monitoring Contracts
// ==============================================================================

export interface MonitoredRepository {
  id: string;
  repoId: number;
  repoOwner: string;
  repoName: string;
  fullName: string;
  isMonitored: boolean;
  defaultBranch: string;
  visibility: string;
  htmlUrl: string;
  isPrivate: boolean;
  isArchived: boolean;
  isDisabled: boolean;
  lastPolledAt: string | null;
  lastCommitSha: string | null;
  lastError: string | null;
  monitoredBranchesCount?: number;
  totalBranchesCount?: number;
  isBranchDiscoveryTruncated?: boolean;
  lastBranchDiscoveryAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonitoringStatusResponse {
  isRunning: boolean;
  pollIntervalSeconds: number;
  monitoredCount: number;
  totalRepositories: number;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt?: string | null;
  lastError?: string | null;
  rateLimitPausedUntil?: string | null;
  isSyncing: boolean;
  rateLimit?: RateLimitInfo;
}

export interface MonitoringRepositoriesResponse {
  repositories: MonitoredRepository[];
  totalCount: number;
  monitoredCount: number;
}

export interface ChangedFileDetail {
  filename: string;
  status: 'added' | 'modified' | 'removed' | 'renamed' | string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

export interface MonitoringEventItem {
  id: string;
  repoId: number;
  repoOwner: string;
  repoName: string;
  eventType: 'COMMIT' | 'WORKFLOW_TRIGGER' | 'DEPLOYMENT' | 'BRANCH_RECREATED';
  commitSha: string;
  commitMessage: string;
  authorName: string;
  authorEmail: string;
  commitTimestamp: string;
  parentSha: string | null;
  branch: string;
  initialBranch?: string;
  allObservedBranches?: string[];
  aiStatus?: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED_QUEUE_FULL' | null;
  changedFilesCount: number;
  additions: number;
  deletions: number;
  files: ChangedFileDetail[];
  createdAt: string;
}

export interface MonitoringEventsResponse {
  events: MonitoringEventItem[];
  totalCount: number;
  page: number;
  perPage: number;
}

export type AiAnalysisPolicy = 'DEFAULT_BRANCH_ONLY' | 'ALL_NEW' | 'MANUAL_ONLY';

export type BranchLifecycleStatus = 'ACTIVE' | 'DELETED' | 'INACTIVE';

export interface MonitoredBranch {
  id: string;
  repoId: number;
  repoOwner: string;
  repoName: string;
  branchName: string;
  isDefault: boolean;
  isMonitored: boolean;
  isProtected: boolean;
  status: BranchLifecycleStatus;
  lastCommitSha: string | null;
  lastPolledAt: string | null;
  lastError: string | null;
  aiAnalysisPolicy: AiAnalysisPolicy;
  createdAt: string;
  updatedAt: string;
}

export interface BranchObservation {
  id: string;
  repoId: number;
  branchName: string;
  commitSha: string;
  observedAt: string;
  isHead: boolean;
}

export interface MonitoredBranchesResponse {
  repoId: number;
  fullName: string;
  branches: MonitoredBranch[];
  totalBranches: number;
  monitoredBranches: number;
  isTruncated: boolean;
}

export interface ToggleBranchResponse {
  branch: MonitoredBranch;
  message: string;
}

export interface UpdateBranchPolicyResponse {
  branch: MonitoredBranch;
  message: string;
}

export interface ToggleMonitoringResponse {
  repository: MonitoredRepository;
  message: string;
}

export interface SyncMonitoringResponse {
  success: boolean;
  message: string;
  discoveredCount: number;
  monitoredCount: number;
  newEventsCount: number;
  syncedAt: string;
  rateLimit?: RateLimitInfo;
}

// ==============================================================================
// DeployPulse AI — Commit Intelligence Engine Contracts
// ==============================================================================

export type AiFindingCategory =
  | 'correctness'
  | 'security'
  | 'performance'
  | 'maintainability'
  | 'architecture';

export type AiFindingSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export type AiFindingConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export type AiLifecycleStage =
  | 'DETECTED'
  | 'ANALYZING'
  | 'REVIEWED'
  | 'CI_VERIFIED'
  | 'DEPLOYMENT_VERIFIED'
  | 'FINAL_ASSESSMENT';

export type AiCiStatus =
  | 'QUEUED'
  | 'IN_PROGRESS'
  | 'SUCCESS'
  | 'FAILURE'
  | 'CANCELLED'
  | 'SKIPPED'
  | 'NO_WORKFLOW';

export type AiDeploymentStatus =
  | 'SUCCESS'
  | 'FAILURE'
  | 'IN_PROGRESS'
  | 'UNKNOWN_OR_NOT_CONFIGURED';

export type RemediationStatus = 'VALID' | 'INVALID' | 'INCOMPLETE' | 'UNSUPPORTED';

export interface RemediationChecks {
  hasRecommendation: boolean;
  isSpecific: boolean;
  hasValidFilePath: boolean;
  hasDiffSyntax: boolean;
  hasDirectionalCorrectness: boolean;
  isSafeAdvisory: boolean;
}

export interface RemediationValidationResult {
  status: RemediationStatus;
  isValid: boolean;
  reason: string;
  checks: RemediationChecks;
  warnings?: string[];
  suggestedPatchCleaned?: string | null;
}

export interface AiFinding {
  id: string;
  title: string;
  category: AiFindingCategory;
  severity: AiFindingSeverity;
  confidence: AiFindingConfidence;
  filePath: string;
  lineStart: number | null;
  lineEnd: number | null;
  evidence: string;
  explanation: string;
  whyItMatters?: string;
  recommendation: string;
  suggestedPatch: string | null;
  verification: string[];
  remediationStatus?: RemediationStatus;
  remediationReason?: string;
  remediationChecks?: RemediationChecks;
  requiresHumanReview?: boolean;
}

export interface AiCommitSummary {
  title: string;
  description: string;
  filesChanged: number;
  changeType: Array<'feature' | 'bug_fix' | 'refactor' | 'docs' | 'config' | 'test' | 'dependency' | 'other'>;
}

export interface AiFunctionalChange {
  area: string;
  summary: string;
  impact: string;
}

export interface AiArchitectureReview {
  assessment: string;
  concerns: string[];
}

export interface DeterministicOverrideInfo {
  overridden: boolean;
  originalStatus: 'READY_TO_SHIP' | 'REVIEW_REQUIRED' | 'CHANGES_REQUESTED' | 'BLOCKED_BY_FAILURE';
  originalSummary: string;
  policyReason: string;
  triggeringEvidence: string[];
}

export interface AiOverallAssessment {
  status: 'READY_TO_SHIP' | 'REVIEW_REQUIRED' | 'CHANGES_REQUESTED' | 'BLOCKED_BY_FAILURE';
  summary: string;
  recommendedNextStep?: string;
  deterministicOverride?: DeterministicOverrideInfo;
}

export interface DeterministicDiagnosticItem {
  id: string;
  jobId?: number;
  jobName: string;
  workflowName: string;
  runId: number;
  failureCategory: string;
  categoryDisplayName?: string;
  severity: string;
  matchStrength: string;
  summary: string;
  evidence: Array<{
    lineNumber: number;
    content: string;
    matchedPattern: string;
    ruleId?: string;
    category?: string;
  }>;
  htmlUrl?: string;
}

export interface GroundedDiffOperatorDelta {
  previousCode: string;
  introducedCode: string;
  previousOperator: string;
  introducedOperator: string;
  description: string;
}

export interface GroundedDiffHunk {
  header: string;
  oldStart: number;
  newStart: number;
  previousCode: string[];
  introducedCode: string[];
  operatorDeltas: GroundedDiffOperatorDelta[];
}

export interface GroundedDiffFile {
  oldPath: string;
  newPath: string;
  changeType: string;
  hunks: GroundedDiffHunk[];
  allOperatorDeltas: GroundedDiffOperatorDelta[];
}

export interface GroundedDiffSummary {
  files: GroundedDiffFile[];
  totalFiles: number;
  totalHunks: number;
  hasOperatorChanges: boolean;
  formattedExplanation: string;
}

export interface AiCommitAnalysis {
  id: string;
  repoId: number;
  repoOwner: string;
  repoName: string;
  commitSha: string;
  parentSha: string | null;
  branch: string;
  commitMessage: string;
  authorName: string;
  commitTimestamp: string;
  modelName: string;
  modelVersion: string;
  lifecycleStage: AiLifecycleStage;
  commitSummary: AiCommitSummary;
  functionalChanges: AiFunctionalChange[];
  findings: AiFinding[];
  architectureReview: AiArchitectureReview;
  ciStatus: AiCiStatus;
  ciWorkflowName?: string;
  ciRunId?: number;
  ciJobFailuresCount?: number;
  deterministicCorrelation?: {
    hasDeterministicMatch: boolean;
    primaryCategory?: string;
    correlationSummary?: string;
    diagnostics?: DeterministicDiagnosticItem[];
  };
  directionalDiff?: GroundedDiffSummary;
  deploymentStatus: AiDeploymentStatus;
  deploymentEnvironment?: string;
  deploymentDetails?: string;
  finalAssessment: AiOverallAssessment;
  limitations: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AiAnalysisJob {
  id: string;
  repoId: number;
  repoOwner: string;
  repoName: string;
  commitSha: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'WAITING_FOR_MODEL';
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface AiStatusResponse {
  runtimeAvailable: boolean;
  modelAvailable: boolean;
  modelName: string;
  modelVersion?: string;
  lastSuccessfulInferenceAt: string | null;
  queue: {
    pendingJobs: number;
    runningJobs: number;
    completedJobs: number;
    failedJobs: number;
  };
  stats: {
    totalAnalyses: number;
    totalFindings: number;
    criticalFindings: number;
    highFindings: number;
    mediumFindings: number;
    lowFindings: number;
  };
}

export interface AiAnalysesResponse {
  analyses: AiCommitAnalysis[];
  totalCount: number;
  page: number;
  perPage: number;
}

export interface AwsEvidenceVaultStatus {
  configured: boolean;
  provider: 'aws-s3';
  region: string;
  bucket: string | null;
  prefix: string;
  endpoint: string | null;
  reachable: boolean | null;
  lastArchiveAt: string | null;
  archivedCount: number;
  message: string;
}

export interface EvidenceArchiveResult {
  archived: boolean;
  status: 'ARCHIVED' | 'NOT_CONFIGURED' | 'FAILED';
  bucket: string | null;
  key: string | null;
  region: string;
  etag: string | null;
  sha256: string;
  archivedAt: string;
  error?: string;
}

export interface AwsEvidenceObjectSummary {
  key: string;
  size: number;
  lastModified: string | null;
  etag: string | null;
}


