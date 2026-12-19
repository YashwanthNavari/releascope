import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Activity,
  GitBranch,
  Radio,
  Cpu,
  TerminalSquare,
  Database,
  Shield,
  Bell,
  FolderArchive,
  Stethoscope,
  RefreshCw,
  Copy,
  Check,
  Download
} from 'lucide-react';
import {
  fetchSettingsOverview,
  fetchGitHubStatus,
  verifyGitHubRepository,
  fetchMonitoringSettings,
  updateMonitoringSettings,
  triggerMonitoringSync,
  fetchAiStatus,
  fetchDiagnosticRulesRegistry,
  fetchAwsStatus,
  fetchSecuritySettings,
  fetchNotificationSettings,
  fetchDataManagementSettings,
  fetchDiagnosticsSummary,
  API_BASE_URL,
  type SettingsOverviewResponse,
  type MonitoringSettingsResponse,
  type DiagnosticRulesRegistryResponse,
  type SecuritySettingsResponse,
  type NotificationSettingsResponse,
  type DataManagementResponse,
  type DiagnosticsSummaryResponse
} from '../../config/api';
import type { AiStatusResponse, AwsEvidenceVaultStatus, GitHubConnectionResponse } from '@deploypulse/shared';
import { DemoScenarioAction } from '../demo/DemoScenarioAction';
import './settings-center.css';

type SettingsSectionId =
  | 'overview'
  | 'github'
  | 'monitoring'
  | 'ai'
  | 'diagnostic-engine'
  | 'storage'
  | 'security'
  | 'notifications'
  | 'data'
  | 'diagnostics';

const SECTIONS: Array<{ id: SettingsSectionId; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'System Overview', icon: <Activity size={14} aria-hidden="true" /> },
  { id: 'github', label: 'GitHub Integration', icon: <GitBranch size={14} aria-hidden="true" /> },
  { id: 'monitoring', label: 'Monitoring', icon: <Radio size={14} aria-hidden="true" /> },
  { id: 'ai', label: 'AI Configuration', icon: <Cpu size={14} aria-hidden="true" /> },
  { id: 'diagnostic-engine', label: 'Diagnostic Engine', icon: <TerminalSquare size={14} aria-hidden="true" /> },
  { id: 'storage', label: 'Evidence Storage', icon: <Database size={14} aria-hidden="true" /> },
  { id: 'security', label: 'Security & Privacy', icon: <Shield size={14} aria-hidden="true" /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={14} aria-hidden="true" /> },
  { id: 'data', label: 'Data Management', icon: <FolderArchive size={14} aria-hidden="true" /> },
  { id: 'diagnostics', label: 'Diagnostics & Logs', icon: <Stethoscope size={14} aria-hidden="true" /> }
];

export const SettingsCenter: React.FC = () => {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('overview');

  // Overview state
  const [overview, setOverview] = useState<SettingsOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewStale, setOverviewStale] = useState(false);
  const overviewReqRef = useRef(0);

  // GitHub test state
  const [githubConn, setGithubConn] = useState<GitHubConnectionResponse | null>(null);
  const [githubTesting, setGithubTesting] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [verifyOwner, setVerifyOwner] = useState('');
  const [verifyRepo, setVerifyRepo] = useState('');

  // Monitoring state
  const [monSettings, setMonSettings] = useState<MonitoringSettingsResponse | null>(null);
  const [pollInput, setPollInput] = useState<string>('30');
  const [monSaving, setMonSaving] = useState(false);
  const [monFeedback, setMonFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [syncing, setSyncing] = useState(false);

  // AI state
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Rules catalog state
  const [rulesData, setRulesData] = useState<DiagnosticRulesRegistryResponse | null>(null);
  const [ruleSearch, setRuleSearch] = useState('');
  const [ruleCategory, setRuleCategory] = useState('ALL');

  // Storage / S3 state
  const [awsStatus, setAwsStatus] = useState<AwsEvidenceVaultStatus | null>(null);
  const [s3Testing, setS3Testing] = useState(false);
  const [s3Error, setS3Error] = useState<string | null>(null);

  // Security, Notifications, Data, Diagnostics
  const [securityData, setSecurityData] = useState<SecuritySettingsResponse | null>(null);
  const [notifData, setNotifData] = useState<NotificationSettingsResponse | null>(null);
  const [dataMgmt, setDataMgmt] = useState<DataManagementResponse | null>(null);
  const [diagSummary, setDiagSummary] = useState<DiagnosticsSummaryResponse | null>(null);
  const [diagCopied, setDiagCopied] = useState(false);

  const loadOverview = useCallback(async () => {
    const reqId = ++overviewReqRef.current;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await fetchSettingsOverview();
      if (reqId !== overviewReqRef.current) return;
      setOverview(data);
      setOverviewStale(false);
    } catch (err: unknown) {
      if (reqId !== overviewReqRef.current) return;
      setOverviewError(err instanceof Error ? err.message : 'Failed to refresh overview.');
      setOverviewStale(true);
    } finally {
      if (reqId === overviewReqRef.current) {
        setOverviewLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    return () => {
      overviewReqRef.current += 1;
    };
  }, [loadOverview]);

  useEffect(() => {
    if (activeSection === 'monitoring' && !monSettings) {
      void fetchMonitoringSettings()
        .then((res) => {
          setMonSettings(res);
          setPollInput(String(res.pollIntervalSeconds));
        })
        .catch(() => {});
    }
    if (activeSection === 'ai' && !aiStatus) {
      void fetchAiStatus().then(setAiStatus).catch(() => {});
    }
    if (activeSection === 'diagnostic-engine' && !rulesData) {
      void fetchDiagnosticRulesRegistry().then(setRulesData).catch(() => {});
    }
    if (activeSection === 'storage' && !awsStatus) {
      void fetchAwsStatus(false).then(setAwsStatus).catch(() => {});
    }
    if (activeSection === 'security' && !securityData) {
      void fetchSecuritySettings().then(setSecurityData).catch(() => {});
    }
    if (activeSection === 'notifications' && !notifData) {
      void fetchNotificationSettings().then(setNotifData).catch(() => {});
    }
    if (activeSection === 'data' && !dataMgmt) {
      void fetchDataManagementSettings().then(setDataMgmt).catch(() => {});
    }
    if (activeSection === 'diagnostics' && !diagSummary) {
      void fetchDiagnosticsSummary().then(setDiagSummary).catch(() => {});
    }
  }, [activeSection, monSettings, aiStatus, rulesData, awsStatus, securityData, notifData, dataMgmt, diagSummary]);

  const handleTestGitHub = async () => {
    setGithubTesting(true);
    setGithubError(null);
    try {
      const conn = await fetchGitHubStatus({ refresh: true });
      setGithubConn(conn);
    } catch (err: unknown) {
      setGithubConn(null);
      setGithubError(err instanceof Error ? err.message : 'GitHub connection check failed.');
    } finally {
      setGithubTesting(false);
    }
  };

  const handleVerifyRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    const owner = verifyOwner.trim();
    const repo = verifyRepo.trim();
    if (!owner || !repo) {
      setGithubError('Enter both repository owner and name to verify access.');
      return;
    }
    setGithubTesting(true);
    setGithubError(null);
    try {
      const conn = await verifyGitHubRepository(owner, repo);
      setGithubConn(conn);
    } catch (err: unknown) {
      setGithubError(err instanceof Error ? err.message : 'Repository verification failed.');
    } finally {
      setGithubTesting(false);
    }
  };

  const statusBadgeClass = (status?: string): string => {
    switch (status) {
      case 'HEALTHY':
      case 'CONNECTED':
      case 'VERIFIED':
        return 'sc-badge-ok';
      case 'DEGRADED':
      case 'ACCOUNT_MISMATCH':
      case 'INSUFFICIENT_PERMISSIONS':
      case 'RATE_LIMITED':
      case 'UNAVAILABLE':
      case 'UNVERIFIED':
        return 'sc-badge-warn';
      case 'ERROR':
      case 'AUTHENTICATION_FAILED':
      case 'NETWORK_ERROR':
      case 'API_UNAVAILABLE':
      case 'FORBIDDEN':
        return 'sc-badge-err';
      default:
        return 'sc-badge-muted';
    }
  };

  const handleSaveMonitoring = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(pollInput);
    if (!Number.isInteger(parsed) || parsed < 10 || parsed > 3600) {
      setMonFeedback({ ok: false, msg: 'Poll interval must be an integer between 10 and 3600 seconds.' });
      return;
    }
    setMonSaving(true);
    setMonFeedback(null);
    try {
      await updateMonitoringSettings(parsed);
      const refreshed = await fetchMonitoringSettings();
      setMonSettings(refreshed);
      setPollInput(String(refreshed.pollIntervalSeconds));
      setMonFeedback({ ok: true, msg: `Saved poll interval: ${refreshed.pollIntervalSeconds}s.` });
    } catch (err: unknown) {
      setMonFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Failed to save monitoring settings.' });
    } finally {
      setMonSaving(false);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    setMonFeedback(null);
    try {
      const res = await triggerMonitoringSync();
      setMonFeedback({ ok: true, msg: res.message });
    } catch (err: unknown) {
      setMonFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Manual sync failed.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleTestAi = async () => {
    setAiTesting(true);
    setAiError(null);
    try {
      const res = await fetchAiStatus();
      setAiStatus(res);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Failed to reach AI status endpoint.');
    } finally {
      setAiTesting(false);
    }
  };

  const handleTestS3 = async () => {
    setS3Testing(true);
    setS3Error(null);
    try {
      const res = await fetchAwsStatus(true);
      setAwsStatus(res);
    } catch (err: unknown) {
      setS3Error(err instanceof Error ? err.message : 'S3 connectivity check failed.');
    } finally {
      setS3Testing(false);
    }
  };

  const handleCopyDiagnostics = async () => {
    if (!diagSummary) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(diagSummary, null, 2));
      setDiagCopied(true);
      setTimeout(() => setDiagCopied(false), 1800);
    } catch {
      setDiagCopied(false);
    }
  };

  const filteredRules = (rulesData?.rules || []).filter((r) => {
    const matchesCat = ruleCategory === 'ALL' || r.category === ruleCategory;
    const q = ruleSearch.trim().toLowerCase();
    const matchesQuery =
      !q || r.id.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  return (
    <div className="sc-root" role="region" aria-label="Settings and Runtime Administration Center">
      <div className="sc-header">
        <div>
          <div className="sc-eyebrow">RELEASCOPE / SYSTEM ADMINISTRATION</div>
          <h1 className="sc-title">Settings &amp; Runtime</h1>
          <p className="sc-subtitle">Configuration · Integrations · Security · Diagnostics</p>
        </div>

        <button
          type="button"
          className="sc-btn"
          onClick={() => void loadOverview()}
          disabled={overviewLoading}
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span>{overviewLoading ? 'Refreshing...' : 'Refresh Overview'}</span>
        </button>
      </div>

      <div className="sc-layout">
        {/* Nested Settings Navigation */}
        <nav className="sc-nav" aria-label="Settings sections">
          {SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              className={`sc-nav-btn${activeSection === sec.id ? ' active' : ''}`}
              aria-current={activeSection === sec.id ? 'page' : undefined}
              onClick={() => setActiveSection(sec.id)}
            >
              {sec.icon}
              <span>{sec.label}</span>
            </button>
          ))}
        </nav>

        {/* Active Panel */}
        <div className="sc-panel">
          {activeSection === 'overview' && (
            <div>
              <h2 className="sc-panel-title">System Overview</h2>
              <p className="sc-panel-desc">
                Real-time backend health, dependency availability, and verified runtime boundaries.
              </p>

              {overviewError && (
                <div className="sc-feedback-err" role="alert" style={{ marginBottom: 16 }}>
                  {overviewError} {overviewStale ? '(Displaying last known snapshot — stale)' : ''}
                </div>
              )}

              {overview ? (
                <>
                  <div className="sc-cards-grid">
                    <div className="sc-card">
                      <span className="sc-card-label">Backend API</span>
                      <span className="sc-badge sc-badge-ok">HEALTHY</span>
                      <span className="sc-card-value">
                        v{overview.runtime.version} · {overview.runtime.nodeVersion} · {overview.runtime.environment}
                      </span>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">Database</span>
                      <span className={`sc-badge ${overview.database.healthy ? 'sc-badge-ok' : 'sc-badge-err'}`}>
                        {overview.database.healthy ? 'HEALTHY' : 'ERROR'}
                      </span>
                      <span className="sc-card-value">
                        {overview.database.type} ({overview.database.journalMode} mode)
                      </span>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">GitHub Integration</span>
                      <span className={`sc-badge ${statusBadgeClass(overview.github.status || (overview.github.tokenConfigured ? 'UNKNOWN' : 'NOT_CONFIGURED'))}`}>
                        {overview.github.state || (overview.github.tokenConfigured ? 'UNKNOWN' : 'NOT_CONFIGURED')}
                      </span>
                      <span className="sc-card-value">
                        {overview.github.authenticatedUser
                          ? `User: ${overview.github.authenticatedUser}`
                          : overview.github.tokenConfigured
                            ? 'Token present — run verification'
                            : 'GITHUB_TOKEN not set'}
                      </span>
                      <button type="button" className="sc-btn" onClick={() => setActiveSection('github')}>
                        Inspect GitHub
                      </button>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">Monitoring Engine</span>
                      <span className={`sc-badge ${overview.monitoring.running ? 'sc-badge-ok' : 'sc-badge-muted'}`}>
                        {overview.monitoring.status || (overview.monitoring.running ? 'HEALTHY' : 'DISCONNECTED')}
                      </span>
                      <span className="sc-card-value">
                        {overview.monitoring.pollIntervalSeconds}s cadence · ETag enabled
                      </span>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">Ollama Runtime</span>
                      <span className={`sc-badge ${statusBadgeClass(overview.ai.status || (overview.ai.runtimeAvailable ? 'HEALTHY' : 'UNAVAILABLE'))}`}>
                        {overview.ai.status || (overview.ai.runtimeAvailable ? 'HEALTHY' : 'UNAVAILABLE')}
                      </span>
                      <span className="sc-card-value">{overview.ai.modelName}</span>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">Diagnostic Engine</span>
                      <span className="sc-badge sc-badge-ok">{overview.diagnostics.status || 'HEALTHY'}</span>
                      <span className="sc-card-value">{overview.diagnostics.registeredRulesCount} registered rules</span>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">AWS S3 Vault (Optional)</span>
                      <span className={`sc-badge ${statusBadgeClass(overview.storage.awsStatus || (overview.storage.awsConfigured ? 'HEALTHY' : 'NOT_CONFIGURED'))}`}>
                        {overview.storage.awsStatus || (overview.storage.awsConfigured ? 'HEALTHY' : 'NOT_CONFIGURED')}
                      </span>
                      <span className="sc-card-value">Region: {overview.storage.awsRegion}</span>
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">Server Uptime</span>
                      <span className="sc-card-value">{overview.runtime.uptimeSeconds}s</span>
                      <span className="sc-card-label">Checked: {new Date(overview.checkedAt).toLocaleTimeString()}</span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="sc-card-label">{overviewLoading ? 'Loading system overview...' : 'Overview unavailable.'}</div>
              )}
            </div>
          )}

          {activeSection === 'github' && (
            <div>
              <h2 className="sc-panel-title">GitHub Integration</h2>
              <p className="sc-panel-desc">
                GitHub tokens are managed exclusively server-side via environment configuration (<code>GITHUB_TOKEN</code>) and are never returned to the browser.
              </p>

              <div className="sc-form-row">
                <button type="button" className="sc-btn sc-btn-primary" onClick={() => void handleTestGitHub()} disabled={githubTesting}>
                  {githubTesting ? 'Verifying...' : 'Test GitHub Connection'}
                </button>
              </div>

              <form onSubmit={(e) => void handleVerifyRepository(e)} className="sc-form-row" style={{ marginTop: 12 }}>
                <div>
                  <label htmlFor="gh-verify-owner" className="sc-card-label" style={{ display: 'block', marginBottom: 4 }}>
                    Repository Owner
                  </label>
                  <input
                    id="gh-verify-owner"
                    type="text"
                    className="sc-input"
                    placeholder="e.g. YashwanthNavari"
                    value={verifyOwner}
                    onChange={(e) => setVerifyOwner(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="gh-verify-repo" className="sc-card-label" style={{ display: 'block', marginBottom: 4 }}>
                    Repository Name
                  </label>
                  <input
                    id="gh-verify-repo"
                    type="text"
                    className="sc-input"
                    placeholder="e.g. releascope"
                    value={verifyRepo}
                    onChange={(e) => setVerifyRepo(e.target.value)}
                  />
                </div>
                <button type="submit" className="sc-btn" disabled={githubTesting}>
                  Verify Repository &amp; Actions
                </button>
              </form>

              {githubError && <div className="sc-feedback-err" role="alert">{githubError}</div>}

              {githubConn && (
                <>
                  {githubConn.message && (
                    <div
                      className={githubConn.connected ? 'sc-feedback-ok' : 'sc-feedback-err'}
                      role="status"
                      style={{ marginTop: 12 }}
                    >
                      {githubConn.message}
                    </div>
                  )}

                  <div className="sc-cards-grid" style={{ marginTop: 16 }}>
                    <div className="sc-card">
                      <span className="sc-card-label">Connection State</span>
                      <span className={`sc-badge ${statusBadgeClass(githubConn.state || (githubConn.connected ? 'CONNECTED' : 'ERROR'))}`}>
                        {githubConn.state || (githubConn.connected ? 'CONNECTED' : 'DISCONNECTED')}
                      </span>
                      <span className="sc-card-value">
                        User: {githubConn.authenticatedUser || 'Not authenticated'}
                      </span>
                      {githubConn.configuredUsername && (
                        <span className="sc-card-label">
                          Configured: {githubConn.configuredUsername} ({githubConn.usernameMatches ? 'matches' : 'mismatch'})
                        </span>
                      )}
                    </div>

                    <div className="sc-card">
                      <span className="sc-card-label">Token Type &amp; Rate Limit</span>
                      <span className="sc-card-value">
                        {githubConn.tokenType} · {githubConn.rateLimit.remaining}/{githubConn.rateLimit.limit} remaining
                      </span>
                      <span className="sc-card-label">
                        Checked: {new Date(githubConn.checkedAt).toLocaleString()}
                        {githubConn.cached ? ' (cached)' : ''}
                      </span>
                    </div>

                    {githubConn.repositoryAccess && (
                      <div className="sc-card">
                        <span className="sc-card-label">Repository Access</span>
                        <span className={`sc-badge ${githubConn.repositoryAccess.accessible ? 'sc-badge-ok' : 'sc-badge-err'}`}>
                          {githubConn.repositoryAccess.accessible ? 'ACCESSIBLE' : 'INACCESSIBLE'}
                        </span>
                        <span className="sc-card-value">{githubConn.repositoryAccess.repository}</span>
                        {githubConn.repositoryAccess.visibility && (
                          <span className="sc-card-label">
                            {githubConn.repositoryAccess.visibility} · default branch: {githubConn.repositoryAccess.defaultBranch || 'main'}
                          </span>
                        )}
                      </div>
                    )}

                    {githubConn.actionsAccess && (
                      <div className="sc-card">
                        <span className="sc-card-label">Actions Visibility</span>
                        <span className={`sc-badge ${statusBadgeClass(githubConn.actionsAccess.workflowsAccessible && githubConn.actionsAccess.runsAccessible ? 'HEALTHY' : 'DEGRADED')}`}>
                          Logs: {githubConn.actionsAccess.logsAccessStatus}
                        </span>
                        <span className="sc-card-value">
                          Workflows: {githubConn.actionsAccess.workflowsAccessible ? `${githubConn.actionsAccess.workflowCount ?? 0}` : 'blocked'} · Runs: {githubConn.actionsAccess.runsAccessible ? `${githubConn.actionsAccess.recentRunCount ?? 0}` : 'blocked'}
                        </span>
                      </div>
                    )}
                  </div>

                  {githubConn.minimumPermissions && githubConn.minimumPermissions.length > 0 && (
                    <div className="sc-card" style={{ marginTop: 8 }}>
                      <span className="sc-card-label">Minimum Recommended Permissions</span>
                      <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13.5, color: '#4B5565' }}>
                        {githubConn.minimumPermissions.map((perm) => (
                          <li key={perm}>{perm}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeSection === 'monitoring' && (
            <div>
              <h2 className="sc-panel-title">Continuous Monitoring</h2>
              <p className="sc-panel-desc">
                Configure the background polling interval (10–3600 seconds). Changes are validated server-side and persisted to SQLite.
              </p>

              <form onSubmit={(e) => void handleSaveMonitoring(e)} className="sc-form-row">
                <div>
                  <label htmlFor="poll-interval-input" className="sc-card-label" style={{ display: 'block', marginBottom: 6 }}>
                    Poll Interval (Seconds)
                  </label>
                  <input
                    id="poll-interval-input"
                    type="number"
                    min={10}
                    max={3600}
                    className="sc-input"
                    value={pollInput}
                    onChange={(e) => setPollInput(e.target.value)}
                  />
                </div>
                <button type="submit" className="sc-btn sc-btn-primary" disabled={monSaving}>
                  {monSaving ? 'Saving...' : 'Save Interval'}
                </button>
                <button type="button" className="sc-btn" onClick={() => void handleManualSync()} disabled={syncing}>
                  {syncing ? 'Syncing...' : 'Trigger Manual Sync'}
                </button>
              </form>

              {monFeedback && (
                <div className={monFeedback.ok ? 'sc-feedback-ok' : 'sc-feedback-err'} role="status">
                  {monFeedback.msg}
                </div>
              )}

              {monSettings && (
                <div className="sc-cards-grid" style={{ marginTop: 16 }}>
                  <div className="sc-card">
                    <span className="sc-card-label">Scheduler State</span>
                    <span className="sc-card-value">{monSettings.running ? 'Running' : 'Idle'}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">ETag Conditional Requests</span>
                    <span className="sc-card-value">{monSettings.etagConditionalRequests ? 'Enabled (304 Not Modified)' : 'Disabled'}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Last Synchronization</span>
                    <span className="sc-card-value">{monSettings.lastSyncAt || 'Not yet synced'}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Last Successful Poll</span>
                    <span className="sc-card-value">{monSettings.lastSuccessfulSyncAt || 'None recorded'}</span>
                  </div>
                  {monSettings.lastError && (
                    <div className="sc-card">
                      <span className="sc-card-label">Last API Error</span>
                      <span className="sc-badge sc-badge-err">ERROR</span>
                      <span className="sc-card-value">{monSettings.lastError}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeSection === 'ai' && (
            <div>
              <h2 className="sc-panel-title">AI Configuration (Local Ollama)</h2>
              <p className="sc-panel-desc">
                Repository code analysis runs through locally hosted Ollama. GitHub and optional AWS S3 integrations still communicate externally.
              </p>

              <div className="sc-form-row">
                <button type="button" className="sc-btn sc-btn-primary" onClick={() => void handleTestAi()} disabled={aiTesting}>
                  {aiTesting ? 'Checking Ollama...' : 'Test Ollama Connection'}
                </button>
              </div>

              {aiError && <div className="sc-feedback-err" role="alert">{aiError}</div>}

              {aiStatus && (
                <div className="sc-cards-grid" style={{ marginTop: 16 }}>
                  <div className="sc-card">
                    <span className="sc-card-label">Ollama Runtime</span>
                    <span className={`sc-badge ${aiStatus.runtimeAvailable ? 'sc-badge-ok' : 'sc-badge-warn'}`}>
                      {aiStatus.runtimeAvailable ? 'AVAILABLE' : 'UNAVAILABLE'}
                    </span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Configured Model (Read-Only)</span>
                    <span className="sc-card-value">{aiStatus.modelName}</span>
                    <span className="sc-card-label">Model Ready: {aiStatus.modelAvailable ? 'Yes' : 'No'}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Inference Queue</span>
                    <span className="sc-card-value">
                      {aiStatus.queue.pendingJobs} pending · {aiStatus.queue.runningJobs} running · {aiStatus.queue.completedJobs} completed
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeSection === 'diagnostic-engine' && (
            <div>
              <h2 className="sc-panel-title">Diagnostic Engine (Read-Only Registry)</h2>
              <p className="sc-panel-desc">
                Registered deterministic pattern rules. Rule toggling is read-only to preserve reproducible diagnostics.
              </p>

              <div className="sc-form-row">
                <input
                  type="search"
                  className="sc-input"
                  placeholder="Search rule ID or name..."
                  aria-label="Search diagnostic rules"
                  value={ruleSearch}
                  onChange={(e) => setRuleSearch(e.target.value)}
                />
                <select
                  className="sc-input"
                  aria-label="Filter rules by category"
                  value={ruleCategory}
                  onChange={(e) => setRuleCategory(e.target.value)}
                >
                  <option value="ALL">All Categories ({rulesData?.totalRules ?? 0})</option>
                  {Object.entries(rulesData?.byCategory || {}).map(([cat, count]) => (
                    <option key={cat} value={cat}>{cat} ({count})</option>
                  ))}
                </select>
              </div>

              <div className="sc-cards-grid">
                {filteredRules.slice(0, 24).map((rule) => (
                  <div key={rule.id} className="sc-card">
                    <span className="sc-badge sc-badge-ok">{rule.category}</span>
                    <span className="sc-card-value">{rule.id} — {rule.name}</span>
                    <span style={{ fontSize: 13.5, color: '#4B5565' }}>{rule.description}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'storage' && (
            <div>
              <h2 className="sc-panel-title">Evidence Storage</h2>
              <p className="sc-panel-desc">
                Local SQLite WAL persistence with optional Amazon S3 archival. S3 archival generates SHA-256 integrity digests for canonical evidence bundles with AES256 server-side encryption (WORM Object Lock and retrieval-side hash verification are not implemented).
              </p>

              <div className="sc-form-row">
                <button type="button" className="sc-btn sc-btn-primary" onClick={() => void handleTestS3()} disabled={s3Testing}>
                  {s3Testing ? 'Testing S3...' : 'Test S3 Connectivity'}
                </button>
              </div>

              {s3Error && <div className="sc-feedback-err" role="alert">{s3Error}</div>}

              {awsStatus && (
                <div className="sc-cards-grid" style={{ marginTop: 16 }}>
                  <div className="sc-card">
                    <span className="sc-card-label">S3 Configuration</span>
                    <span className={`sc-badge ${awsStatus.configured ? 'sc-badge-ok' : 'sc-badge-muted'}`}>
                      {awsStatus.configured ? 'CONFIGURED' : 'NOT_CONFIGURED'}
                    </span>
                    <span className="sc-card-value">{awsStatus.message}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Region &amp; Encryption</span>
                    <span className="sc-card-value">{awsStatus.region} · SSE-S3 (AES256)</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeSection === 'security' && (
            <div>
              <h2 className="sc-panel-title">Security &amp; Privacy Boundaries</h2>
              <p className="sc-panel-desc">
                Verified safeguards and explicit deployment limitations. Secrets are never exposed to the client.
              </p>

              <div className="sc-cards-grid">
                {(securityData?.controls || []).map((ctrl) => (
                  <div key={ctrl.id} className="sc-card">
                    <span className={`sc-badge ${ctrl.status === 'IMPLEMENTED' ? 'sc-badge-ok' : 'sc-badge-warn'}`}>
                      {ctrl.status}
                    </span>
                    <span className="sc-card-value">{ctrl.name}</span>
                    <span style={{ fontSize: 13.5, color: '#4B5565' }}>{ctrl.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'notifications' && (
            <div>
              <h2 className="sc-panel-title">Notifications</h2>
              <p className="sc-panel-desc">
                {notifData?.message || 'Outbound notification channels are not implemented in this release.'}
              </p>

              <div className="sc-cards-grid">
                {(notifData?.channels || []).map((ch) => (
                  <div key={ch.id} className="sc-card">
                    <span className="sc-badge sc-badge-muted">{ch.status}</span>
                    <span className="sc-card-value">{ch.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'data' && (
            <div>
              <h2 className="sc-panel-title">Data Management &amp; Demo Controls</h2>
              <p className="sc-panel-desc">
                Inspect SQLite record counts, export sanitized analysis history as JSON, or seed the Winter Hacks 2026 simulated demo scenario.
              </p>

              {dataMgmt && (
                <div className="sc-cards-grid">
                  <div className="sc-card">
                    <span className="sc-card-label">Stored Analyses</span>
                    <span className="sc-card-value">{dataMgmt.counts.analyses}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Monitored Repositories</span>
                    <span className="sc-card-value">{dataMgmt.counts.monitoredRepositories}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">AI Commit Analyses</span>
                    <span className="sc-card-value">{dataMgmt.counts.aiCommitAnalyses}</span>
                  </div>
                  <div className="sc-card">
                    <span className="sc-card-label">Code Studio Workspaces</span>
                    <span className="sc-card-value">{dataMgmt.counts.codeWorkspaces}</span>
                  </div>
                </div>
              )}

              <div className="sc-form-row">
                <a
                  href={`${API_BASE_URL}/settings/data/export`}
                  download="releascope-analyses-export.json"
                  className="sc-btn sc-btn-primary"
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Export Analysis History (JSON)</span>
                </a>
              </div>

              <DemoScenarioAction />
            </div>
          )}

          {activeSection === 'diagnostics' && (
            <div>
              <h2 className="sc-panel-title">Diagnostics &amp; Sanitized Summary</h2>
              <p className="sc-panel-desc">
                Sanitized runtime diagnostics without secrets, authorization headers, or internal filesystem paths.
              </p>

              <div className="sc-form-row">
                <button type="button" className="sc-btn sc-btn-primary" onClick={() => void handleCopyDiagnostics()} disabled={!diagSummary}>
                  {diagCopied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  <span>{diagCopied ? 'Copied Summary' : 'Copy Diagnostic Summary'}</span>
                </button>
              </div>

              {diagSummary && (
                <pre className="sc-code-box">
                  {JSON.stringify(diagSummary, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
