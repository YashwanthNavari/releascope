import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SettingsCenter } from './SettingsCenter';
import * as api from '../../config/api';

const mockOverview: api.SettingsOverviewResponse = {
  checkedAt: '2026-12-20T00:00:00.000Z',
  runtime: { version: '1.0.0', nodeVersion: 'v22.0.0', environment: 'test', uptimeSeconds: 42 },
  database: { healthy: true, type: 'SQLite', journalMode: 'wal' },
  github: { tokenConfigured: false, configuredUsername: null },
  monitoring: { running: false, pollIntervalSeconds: 30, lastSyncAt: null, etagEnabled: true, monitoredReposCount: 0 },
  ai: {
    enabled: true,
    runtimeAvailable: false,
    modelAvailable: false,
    modelName: 'qwen2.5-coder:3b',
    baseUrl: 'http://127.0.0.1:11434',
    queue: { pendingJobs: 0, runningJobs: 0, completedJobs: 0, failedJobs: 0 }
  },
  diagnostics: { registeredRulesCount: 47 },
  storage: {
    awsConfigured: false,
    awsRegion: 'us-east-1',
    awsBucketConfigured: false,
    awsPrefix: 'evidence/',
    awsArchivedCount: 0,
    awsLastArchiveAt: null
  }
};

describe('SettingsCenter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'fetchSettingsOverview').mockResolvedValue(mockOverview);
    vi.spyOn(api, 'fetchMonitoringSettings').mockResolvedValue({
      running: false,
      pollIntervalSeconds: 30,
      minPollIntervalSeconds: 10,
      maxPollIntervalSeconds: 3600,
      etagConditionalRequests: true,
      lastSyncAt: null,
      monitoredReposCount: 0,
      totalReposCount: 0,
      tokenConfigured: false
    });
    vi.spyOn(api, 'fetchDiagnosticRulesRegistry').mockResolvedValue({
      totalRules: 2,
      activeRules: 2,
      mutable: false,
      byCategory: { TEST_FAILURE: 1, TYPESCRIPT_ERROR: 1 },
      rules: [
        {
          id: 'TEST_ASSERTION',
          name: 'Assertion Failure',
          category: 'TEST_FAILURE',
          description: 'Detects assertion mismatch.',
          specificity: 95,
          matchStrength: 'HIGH',
          patternsCount: 2,
          active: true,
          recommendations: ['Check expected vs received.']
        },
        {
          id: 'TS_COMPILE',
          name: 'TypeScript Error',
          category: 'TYPESCRIPT_ERROR',
          description: 'Detects TS compiler errors.',
          specificity: 90,
          matchStrength: 'HIGH',
          patternsCount: 1,
          active: true,
          recommendations: ['Run tsc --noEmit.']
        }
      ]
    });
    vi.spyOn(api, 'fetchSecuritySettings').mockResolvedValue({
      credentialsExposedToClient: false,
      controls: [
        { id: 'redaction', name: 'Credential Redaction', status: 'IMPLEMENTED', detail: 'Redacts tokens from logs.' },
        { id: 'multi_user_auth', name: 'Multi-User Authentication', status: 'NOT_IMPLEMENTED', detail: 'Single-team deployment only.' }
      ]
    });
    vi.spyOn(api, 'fetchNotificationSettings').mockResolvedValue({
      implemented: false,
      message: 'Outbound notification delivery is not implemented.',
      channels: [
        { id: 'webhook', label: 'Outbound Webhooks', status: 'NOT_IMPLEMENTED' }
      ]
    });
    vi.spyOn(api, 'fetchDataManagementSettings').mockResolvedValue({
      databaseHealthy: true,
      storageType: 'sqlite',
      counts: {
        analyses: 4,
        monitoredRepositories: 1,
        monitoredBranches: 2,
        aiCommitAnalyses: 1,
        codeWorkspaces: 0
      },
      exportSupported: true,
      bulkClearSupported: false
    });
    vi.spyOn(api, 'fetchDiagnosticsSummary').mockResolvedValue({
      generatedAt: '2026-12-20T00:00:00.000Z',
      application: 'Releascope',
      version: '1.0.0',
      nodeVersion: 'v22.0.0',
      environment: 'test',
      checks: { databaseHealthy: true },
      registeredRulesCount: 47
    });
  });

  it('loads system overview on mount and retains stale snapshot if refresh fails', async () => {
    const overviewSpy = vi.spyOn(api, 'fetchSettingsOverview');
    render(<SettingsCenter />);

    await waitFor(() => {
      expect(screen.getByText('v1.0.0 · v22.0.0 · test')).toBeInTheDocument();
    });
    expect(screen.getByText('47 registered rules')).toBeInTheDocument();

    overviewSpy.mockRejectedValueOnce(new Error('Network offline'));
    fireEvent.click(screen.getByRole('button', { name: /Refresh Overview/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Network offline/i);
      expect(screen.getByRole('alert')).toHaveTextContent(/Displaying last known snapshot — stale/i);
    });
    expect(screen.getByText('v1.0.0 · v22.0.0 · test')).toBeInTheDocument();
  });

  it('validates monitoring poll interval client-side and persists valid interval via PUT', async () => {
    const updateSpy = vi.spyOn(api, 'updateMonitoringSettings').mockResolvedValue({
      success: true,
      pollIntervalSeconds: 45,
      updatedAt: '2026-12-20T00:01:00.000Z'
    });
    const monSpy = vi.spyOn(api, 'fetchMonitoringSettings');

    render(<SettingsCenter />);
    fireEvent.click(screen.getByRole('button', { name: /^Monitoring$/i }));

    const input = await screen.findByLabelText(/Poll Interval \(Seconds\)/i);
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/between 10 and 3600/i)).toBeInTheDocument();
    });
    expect(updateSpy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '45' } });
    monSpy.mockResolvedValueOnce({
      running: false,
      pollIntervalSeconds: 45,
      minPollIntervalSeconds: 10,
      maxPollIntervalSeconds: 3600,
      etagConditionalRequests: true,
      lastSyncAt: null,
      monitoredReposCount: 0,
      totalReposCount: 0,
      tokenConfigured: false
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Interval/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(45);
      expect(screen.getByText(/Saved poll interval: 45s/i)).toBeInTheDocument();
    });
  });

  it('navigates across sections, filters diagnostic rules, shows honest Notifications NOT_IMPLEMENTED, and copies diagnostics summary', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<SettingsCenter />);

    // GitHub Integration
    fireEvent.click(screen.getByRole('button', { name: /GitHub Integration/i }));
    expect(await screen.findByRole('button', { name: /Test GitHub Connection/i })).toBeInTheDocument();

    // AI Configuration
    fireEvent.click(screen.getByRole('button', { name: /AI Configuration/i }));
    expect(await screen.findByRole('button', { name: /Test Ollama Connection/i })).toBeInTheDocument();

    // Diagnostic Engine search & category filter
    fireEvent.click(screen.getByRole('button', { name: /Diagnostic Engine/i }));
    expect(await screen.findByText(/TEST_ASSERTION — Assertion Failure/i)).toBeInTheDocument();
    expect(screen.getByText(/TS_COMPILE — TypeScript Error/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Search diagnostic rules/i), { target: { value: 'TypeScript' } });
    expect(screen.queryByText(/TEST_ASSERTION — Assertion Failure/i)).not.toBeInTheDocument();
    expect(screen.getByText(/TS_COMPILE — TypeScript Error/i)).toBeInTheDocument();

    // Evidence Storage
    fireEvent.click(screen.getByRole('button', { name: /Evidence Storage/i }));
    expect(await screen.findByRole('button', { name: /Test S3 Connectivity/i })).toBeInTheDocument();

    // Security & Privacy
    fireEvent.click(screen.getByRole('button', { name: /Security & Privacy/i }));
    expect(await screen.findByText('Credential Redaction')).toBeInTheDocument();

    // Notifications (honest NOT_IMPLEMENTED)
    fireEvent.click(screen.getByRole('button', { name: /Notifications/i }));
    expect(await screen.findByText('Outbound Webhooks')).toBeInTheDocument();
    expect(screen.getAllByText('NOT_IMPLEMENTED').length).toBeGreaterThanOrEqual(1);

    // Data Management
    fireEvent.click(screen.getByRole('button', { name: /Data Management/i }));
    expect(await screen.findByText(/Export Analysis History \(JSON\)/i)).toBeInTheDocument();

    // Diagnostics & Logs + Copy Summary
    fireEvent.click(screen.getByRole('button', { name: /Diagnostics & Logs/i }));
    const copyBtn = await screen.findByRole('button', { name: /Copy Diagnostic Summary/i });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
  });

  it('tests GitHub status and explicit repository verification via Settings Center', async () => {
    const statusSpy = vi.spyOn(api, 'fetchGitHubStatus').mockResolvedValueOnce({
      connected: false,
      state: 'NOT_CONFIGURED',
      message: 'GITHUB_TOKEN is not configured on the backend.',
      authenticatedUser: '',
      configuredUsername: '',
      usernameMatches: false,
      tokenType: 'none',
      rateLimit: { limit: 0, remaining: 0, reset: 0, used: 0 },
      requiredEnvVar: 'GITHUB_TOKEN',
      minimumPermissions: ['Metadata: Read-only (required)', 'Actions: Read-only (required for workflows, runs, and job logs)'],
      checkedAt: '2026-12-20T00:00:00.000Z'
    });

    const verifySpy = vi.spyOn(api, 'verifyGitHubRepository').mockResolvedValueOnce({
      connected: true,
      state: 'CONNECTED',
      message: 'Authenticated as YashwanthNavari with verified repository and Actions read access for YashwanthNavari/releascope.',
      authenticatedUser: 'YashwanthNavari',
      configuredUsername: 'YashwanthNavari',
      configuredRepository: 'YashwanthNavari/releascope',
      usernameMatches: true,
      tokenType: 'fine-grained-pat',
      repositoryAccess: { repository: 'YashwanthNavari/releascope', accessible: true, visibility: 'public', defaultBranch: 'main' },
      actionsAccess: { repository: 'YashwanthNavari/releascope', workflowsAccessible: true, runsAccessible: true, workflowCount: 3, recentRunCount: 6, logsAccessStatus: 'UNVERIFIED' },
      rateLimit: { limit: 5000, remaining: 4990, reset: 1800000000, used: 10 },
      checkedAt: '2026-12-20T00:00:05.000Z'
    });

    render(<SettingsCenter />);
    fireEvent.click(screen.getByRole('button', { name: /GitHub Integration/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Test GitHub Connection/i }));

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith({ refresh: true });
      expect(screen.getByText('NOT_CONFIGURED')).toBeInTheDocument();
      expect(screen.getByText(/GITHUB_TOKEN is not configured on the backend\./i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Repository Owner/i), { target: { value: 'YashwanthNavari' } });
    fireEvent.change(screen.getByLabelText(/Repository Name/i), { target: { value: 'releascope' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify Repository & Actions/i }));

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith('YashwanthNavari', 'releascope');
      expect(screen.getByText('CONNECTED')).toBeInTheDocument();
      expect(screen.getByText('YashwanthNavari/releascope')).toBeInTheDocument();
      expect(screen.getByText(/Logs: UNVERIFIED/i)).toBeInTheDocument();
    });
  });
});
