import { API_BASE_URL } from '../config/api';
import type {
  CodeStudioRepository,
  CodeStudioBranch,
  CodeStudioTreeNode,
  CodeStudioWorkspace,
  CodeStudioFileChange,
  CodeStudioFinding,
  CodeStudioPatch,
  CodeStudioValidationReport
} from '../types/codeStudio';

const BASE_URL = `${API_BASE_URL}/code-studio`;

export async function fetchAccessibleRepositories(): Promise<CodeStudioRepository[]> {
  const res = await fetch(`${BASE_URL}/repositories`);
  if (!res.ok) throw new Error(`Failed to fetch repositories (${res.status})`);
  const data = await res.json();
  return data.repositories || [];
}

export async function fetchRepositoryBranches(owner: string, repo: string): Promise<CodeStudioBranch[]> {
  const res = await fetch(`${BASE_URL}/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`);
  if (!res.ok) throw new Error(`Failed to fetch branches (${res.status})`);
  const data = await res.json();
  return data.branches || [];
}

export async function createOrOpenWorkspace(options: {
  repoId: number;
  repoOwner: string;
  repoName: string;
  branchName: string;
  title?: string;
}): Promise<CodeStudioWorkspace> {
  const res = await fetch(`${BASE_URL}/workspaces`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options)
  });
  if (!res.ok) throw new Error(`Failed to initialize workspace (${res.status})`);
  const data = await res.json();
  return data.workspace;
}

export async function fetchWorkspaceTree(workspaceId: string): Promise<{
  tree: CodeStudioTreeNode[];
  totalFiles: number;
  truncated: boolean;
}> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/tree`);
  if (!res.ok) throw new Error(`Failed to load directory tree (${res.status})`);
  return res.json();
}

export async function fetchFileContent(
  workspaceId: string,
  filePath: string,
  _preferWorkingCopy = true
): Promise<{
  filePath: string;
  content: string;
  isModified: boolean;
  baselineSha?: string;
}> {
  const res = await fetch(
    `${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/file?path=${encodeURIComponent(filePath)}`
  );
  if (!res.ok) throw new Error(`Failed to load file content (${res.status})`);
  return res.json();
}

export async function saveFileEdit(
  workspaceId: string,
  filePath: string,
  content: string
): Promise<{
  filePath: string;
  diffText: string;
  isModified: boolean;
}> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/file`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath, content, changeType: 'MODIFIED' })
  });
  if (!res.ok) throw new Error(`Failed to save file edit (${res.status})`);
  return res.json();
}

export async function revertWorkspaceFile(workspaceId: string, filePath?: string): Promise<{ revertedCount: number }> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/revert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath, all: !filePath })
  });
  if (!res.ok) throw new Error(`Failed to revert file changes (${res.status})`);
  return res.json();
}

export async function fetchWorkspaceChanges(workspaceId: string): Promise<CodeStudioFileChange[]> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/changes`);
  if (!res.ok) throw new Error(`Failed to fetch changes (${res.status})`);
  const data = await res.json();
  return data.changes || [];
}

async function handleResponseJson<T>(res: Response, fallbackError: string): Promise<T> {
  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    throw new Error(errorData?.error || `${fallbackError} (${res.status})`);
  }
  return res.json();
}

export async function aiExplainCode(
  workspaceId: string,
  options: {
    path: string;
    code: string;
    selectedLines?: { start: number; end: number };
    instruction?: string;
  }
): Promise<{ answer: string; model: string }> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/ai/explain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options)
  });
  return handleResponseJson<{ answer: string; model: string }>(res, 'AI Explain request failed');
}

export async function aiAnalyzeCode(
  workspaceId: string,
  options: {
    path: string;
    code: string;
    scope?: string;
  }
): Promise<{
  summary: string;
  findings: CodeStudioFinding[];
}> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/ai/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options)
  });
  return handleResponseJson<{ summary: string; findings: CodeStudioFinding[] }>(res, 'AI Analysis failed');
}

export async function aiGeneratePatch(
  workspaceId: string,
  options: {
    path: string;
    code: string;
    prompt: string;
    operation?: string;
  }
): Promise<{
  patchId: string;
  patch: any;
  diffText: string;
  validation: any;
}> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/ai/generate-patch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options)
  });
  return handleResponseJson<{ patchId: string; patch: any; diffText: string; validation: any }>(res, 'Patch generation failed');
}

export async function fetchWorkspacePatches(workspaceId: string): Promise<CodeStudioPatch[]> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/patches`);
  if (!res.ok) throw new Error(`Failed to fetch patches (${res.status})`);
  const data = await res.json();
  return data.patches || [];
}

export async function reviewPatchProposal(
  workspaceId: string,
  patchId: string,
  action: 'ACCEPT' | 'REJECT',
  rejectionReason?: string
): Promise<{ success: boolean; targetFile?: string }> {
  const res = await fetch(
    `${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/patches/${encodeURIComponent(patchId)}/review`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, rejectionReason })
    }
  );
  if (!res.ok) throw new Error(`Failed to review patch (${res.status})`);
  return res.json();
}

export async function runStaticValidation(
  workspaceId: string,
  paths?: string[]
): Promise<{
  allPassed: boolean;
  validatedFilesCount: number;
  reports: CodeStudioValidationReport[];
}> {
  const res = await fetch(`${BASE_URL}/workspaces/${encodeURIComponent(workspaceId)}/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths })
  });
  if (!res.ok) throw new Error(`Static validation request failed (${res.status})`);
  return res.json();
}
