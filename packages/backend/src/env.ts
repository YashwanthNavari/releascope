import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface EnvLoadResult {
  envFileDetected: boolean;
  loadedEnvFile: string | null;
  expectedRootEnvPath: string;
  checkedPaths: string[];
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const MONOREPO_ROOT = path.resolve(currentDir, '..', '..', '..');

let lastEnvLoadResult: EnvLoadResult | null = null;

/**
 * Deterministically resolve and load `.env` without overwriting existing process.env variables.
 * Checks cwd first (for direct invocations or tests) and falls back to the monorepo root
 * (needed when npm workspace scripts run with cwd = packages/backend).
 */
export function loadEnvironment(options?: {
  cwd?: string;
  monorepoRoot?: string;
  skipInTest?: boolean;
}): EnvLoadResult {
  const cwd = options?.cwd ?? process.cwd();
  const rootDir = options?.monorepoRoot ?? MONOREPO_ROOT;
  const expectedRootEnvPath = path.resolve(rootDir, '.env');

  const candidates = Array.from(
    new Set([
      path.resolve(cwd, '.env'),
      expectedRootEnvPath
    ])
  );

  // In test runs without explicit options, do not accidentally pick up a developer's local .env
  if (options?.skipInTest ?? (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST))) {
    const result: EnvLoadResult = {
      envFileDetected: false,
      loadedEnvFile: null,
      expectedRootEnvPath,
      checkedPaths: candidates
    };
    lastEnvLoadResult = result;
    return result;
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      dotenv.config({ path: candidate, override: false });
      const result: EnvLoadResult = {
        envFileDetected: true,
        loadedEnvFile: candidate,
        expectedRootEnvPath,
        checkedPaths: candidates
      };
      lastEnvLoadResult = result;
      return result;
    }
  }

  const result: EnvLoadResult = {
    envFileDetected: false,
    loadedEnvFile: null,
    expectedRootEnvPath,
    checkedPaths: candidates
  };
  lastEnvLoadResult = result;
  return result;
}

export function getEnvLoadResult(): EnvLoadResult {
  if (!lastEnvLoadResult) {
    return loadEnvironment();
  }
  return lastEnvLoadResult;
}

// Initialize immediately on module import before downstream config consumers evaluate
loadEnvironment();
