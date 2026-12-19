import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnvironment } from './env.js';

describe('loadEnvironment deterministic .env resolution', () => {
  let tempRoot: string;
  let tempBackendCwd: string;
  const originalToken = process.env.GITHUB_TOKEN;
  const originalTarget = process.env.GITHUB_TARGET_REPO;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'releascope-env-test-'));
    tempBackendCwd = path.join(tempRoot, 'packages', 'backend');
    fs.mkdirSync(tempBackendCwd, { recursive: true });
    delete process.env.GITHUB_TOKEN;
    delete process.env.GITHUB_TARGET_REPO;
  });

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env.GITHUB_TOKEN;
    } else {
      process.env.GITHUB_TOKEN = originalToken;
    }
    if (originalTarget === undefined) {
      delete process.env.GITHUB_TARGET_REPO;
    } else {
      process.env.GITHUB_TARGET_REPO = originalTarget;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('loads monorepo root .env when cwd is packages/backend', () => {
    const rootEnv = path.join(tempRoot, '.env');
    fs.writeFileSync(
      rootEnv,
      'GITHUB_TOKEN=synthetic_test_token_value\nGITHUB_TARGET_REPO=YashwanthNavari/releascope\n',
      'utf8'
    );

    const result = loadEnvironment({
      cwd: tempBackendCwd,
      monorepoRoot: tempRoot,
      skipInTest: false
    });

    expect(result.envFileDetected).toBe(true);
    expect(result.loadedEnvFile).toBe(rootEnv);
    expect(process.env.GITHUB_TOKEN).toBe('synthetic_test_token_value');
    expect(process.env.GITHUB_TARGET_REPO).toBe('YashwanthNavari/releascope');
  });

  it('preserves existing process.env variables without overwriting them', () => {
    const rootEnv = path.join(tempRoot, '.env');
    fs.writeFileSync(rootEnv, 'GITHUB_TOKEN=from_env_file\n', 'utf8');
    process.env.GITHUB_TOKEN = 'existing_process_env_token';

    const result = loadEnvironment({
      cwd: tempBackendCwd,
      monorepoRoot: tempRoot,
      skipInTest: false
    });

    expect(result.envFileDetected).toBe(true);
    expect(process.env.GITHUB_TOKEN).toBe('existing_process_env_token');
  });

  it('reports envFileDetected: false and expectedRootEnvPath when no .env exists', () => {
    const result = loadEnvironment({
      cwd: tempBackendCwd,
      monorepoRoot: tempRoot,
      skipInTest: false
    });

    expect(result.envFileDetected).toBe(false);
    expect(result.loadedEnvFile).toBeNull();
    expect(result.expectedRootEnvPath).toBe(path.join(tempRoot, '.env'));
  });
});
