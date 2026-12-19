export type PublicationType = 'linkedin' | 'article' | 'announcement' | 'engineering';

export type PublicationCategory =
  | 'All Publications'
  | 'LinkedIn'
  | 'Engineering'
  | 'Technical Blogs'
  | 'Product Updates'
  | 'Research & Development'
  | 'Community';

export interface Publication {
  id: string;
  title: string;
  description: string;
  category: Exclude<PublicationCategory, 'All Publications'>;
  type: PublicationType;
  author?: string;
  publishedAt?: string;
  sourceUrl: string;
  embedUrl?: string;
  featured?: boolean;
  coverImage?: string;
}

export interface EngineeringStoryTopic {
  id: string;
  title: string;
  domain: string;
  summary: string;
  status: 'PLANNED';
}

export const FEATURED_LINKEDIN_EMBED_URL =
  'https://www.linkedin.com/embed/feed/update/urn:li:share:7540142386279235585';

export const PUBLICATION_CATEGORIES: PublicationCategory[] = [
  'All Publications',
  'LinkedIn',
  'Engineering',
  'Technical Blogs',
  'Product Updates',
  'Research & Development',
  'Community'
];

export const PUBLICATIONS: Publication[] = [
  {
    id: 'linkedin-featured-7540142386279235585',
    title: 'Featured LinkedIn publication',
    description:
      'Original Releascope community update shared on LinkedIn. Open directly on LinkedIn for full post reactions and discussion.',
    category: 'LinkedIn',
    type: 'linkedin',
    sourceUrl: FEATURED_LINKEDIN_EMBED_URL,
    embedUrl: FEATURED_LINKEDIN_EMBED_URL,
    featured: true
  }
];

export const ENGINEERING_STORY_TOPICS: EngineeringStoryTopic[] = [
  {
    id: 'deterministic-diagnostics',
    title: 'Deterministic CI/CD Diagnostics',
    domain: '47-Rule Engine',
    summary: 'How Releascope separates deterministic pattern ground truth from probabilistic LLM reasoning.',
    status: 'PLANNED'
  },
  {
    id: 'evidence-grounded-remediation',
    title: 'Evidence-Grounded Remediation',
    domain: 'Validation',
    summary: 'Constraining remediation suggestions to verifiable log lines and repository context instead of ungrounded guesses.',
    status: 'PLANNED'
  },
  {
    id: 'directional-diff-grounding',
    title: 'Directional Diff Grounding',
    domain: 'Code Intelligence',
    summary: 'Preventing reversed +/- diff interpretations by grounding Qwen2.5-Coder against git patch directionality.',
    status: 'PLANNED'
  },
  {
    id: 'local-ollama-inference',
    title: 'Local Ollama Inference & Queuing',
    domain: 'AI Runtime',
    summary: 'Serialized prompt sanitization and single-concurrency queue design for predictable local inference.',
    status: 'PLANNED'
  },
  {
    id: 'github-actions-integration',
    title: 'GitHub Actions & ETag Polling',
    domain: 'Telemetry',
    summary: 'Conditional 304 polling and branch discovery safeguards for rate-limit-aware repository monitoring.',
    status: 'PLANNED'
  },
  {
    id: 'release-assurance-architecture',
    title: 'Release Assurance Architecture',
    domain: 'Policy Gate',
    summary: 'Designing explicit evidence-backed release blocking where AI assists, evidence validates, and engineers decide.',
    status: 'PLANNED'
  },
  {
    id: 'evidence-integrity-s3',
    title: 'Evidence Integrity & Optional S3 Archival',
    domain: 'Storage',
    summary: 'SQLite WAL primary persistence paired with SHA-256 canonical bundles and SSE-S3 archival.',
    status: 'PLANNED'
  }
];
