import './env.js';
import path from 'node:path';
import fs from 'node:fs';

export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  githubToken?: string;
  githubUsername?: string;
  githubTargetRepo?: string;
  githubMonitoredRepos: string;
  githubPollIntervalSeconds: number;
  databasePath: string;
  frontendDistPath: string;
  corsOrigin: string | boolean;
  appVersion: string;
  maxLogSizeBytes: number;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaEnabled: boolean;
  ollamaTimeoutMs: number;
  ollamaMaxRetries: number;
  aiAnalysisEnabled: boolean;
  aiAnalysisMaxDiffBytes: number;
  aiAnalysisMaxFiles: number;
  awsRegion: string;
  awsS3Bucket?: string;
  awsS3Prefix: string;
  awsS3Endpoint?: string;
  adminApiKey?: string;
}

const resolveFrontendDist = (): string => {
  if (process.env.FRONTEND_DIST_PATH) {
    return path.resolve(process.env.FRONTEND_DIST_PATH);
  }
  const rootPath = path.resolve(process.cwd(), 'packages', 'frontend', 'dist');
  if (fs.existsSync(rootPath)) {
    return rootPath;
  }
  const siblingPath = path.resolve(process.cwd(), '..', 'frontend', 'dist');
  if (fs.existsSync(siblingPath)) {
    return siblingPath;
  }
  return rootPath;
};

export const resolveCorsOrigin = (env: string, envVal?: string): string | boolean => {
  const originVal = envVal !== undefined ? envVal : process.env.CORS_ORIGIN;
  if (originVal !== undefined && originVal !== '') {
    if (originVal === 'false') return false;
    if (originVal === 'true') return true;
    return originVal;
  }
  if (env === 'production') {
    // In production, Express serves both the API and the SPA from the same origin;
    // restrict cross-origin access by default unless explicitly configured.
    return false;
  }
  if (env === 'development') {
    return 'http://localhost:5173';
  }
  return '*';
};

const nodeEnv = (process.env.NODE_ENV as AppConfig['nodeEnv']) || 'development';

export const config: AppConfig = {
  port: process.env.PORT ? parseInt(process.env.PORT, 10) : 3001,
  nodeEnv,
  githubToken: process.env.GITHUB_TOKEN ? process.env.GITHUB_TOKEN.trim() : undefined,
  githubUsername: process.env.GITHUB_USERNAME ? process.env.GITHUB_USERNAME.trim() : undefined,
  githubTargetRepo: process.env.GITHUB_TARGET_REPO ? process.env.GITHUB_TARGET_REPO.trim() : undefined,
  githubMonitoredRepos: process.env.GITHUB_MONITORED_REPOS ? process.env.GITHUB_MONITORED_REPOS.trim() : 'all',
  githubPollIntervalSeconds: process.env.GITHUB_POLL_INTERVAL_SECONDS ? parseInt(process.env.GITHUB_POLL_INTERVAL_SECONDS, 10) : 30,
  databasePath: process.env.DATABASE_PATH || path.resolve(process.cwd(), 'data', 'deploypulse.sqlite'),
  frontendDistPath: resolveFrontendDist(),
  corsOrigin: resolveCorsOrigin(nodeEnv),
  appVersion: '1.0.0',
  maxLogSizeBytes: process.env.MAX_LOG_SIZE_BYTES ? parseInt(process.env.MAX_LOG_SIZE_BYTES, 10) : 10 * 1024 * 1024, // 10MB default
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
  ollamaModel: process.env.OLLAMA_MODEL || 'qwen2.5-coder:3b',
  ollamaEnabled: process.env.OLLAMA_ENABLED !== 'false',
  ollamaTimeoutMs: process.env.OLLAMA_TIMEOUT_MS ? parseInt(process.env.OLLAMA_TIMEOUT_MS, 10) : 180000,
  ollamaMaxRetries: process.env.OLLAMA_MAX_RETRIES ? parseInt(process.env.OLLAMA_MAX_RETRIES, 10) : 1,
  aiAnalysisEnabled: process.env.AI_ANALYSIS_ENABLED !== 'false',
  aiAnalysisMaxDiffBytes: process.env.AI_ANALYSIS_MAX_DIFF_BYTES ? parseInt(process.env.AI_ANALYSIS_MAX_DIFF_BYTES, 10) : 100000,
  aiAnalysisMaxFiles: process.env.AI_ANALYSIS_MAX_FILES ? parseInt(process.env.AI_ANALYSIS_MAX_FILES, 10) : 30,
  awsRegion: process.env.AWS_REGION ? process.env.AWS_REGION.trim() : 'us-east-1',
  awsS3Bucket: process.env.AWS_S3_BUCKET ? process.env.AWS_S3_BUCKET.trim() : undefined,
  awsS3Prefix: process.env.AWS_S3_PREFIX ? process.env.AWS_S3_PREFIX.trim() : 'releascope-evidence',
  awsS3Endpoint: process.env.AWS_S3_ENDPOINT ? process.env.AWS_S3_ENDPOINT.trim() : undefined,
  adminApiKey: process.env.ADMIN_API_KEY ? process.env.ADMIN_API_KEY.trim() : undefined
};
