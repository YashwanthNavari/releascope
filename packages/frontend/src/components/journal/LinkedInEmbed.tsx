import React, { useState } from 'react';
import { ExternalLink, AlertCircle } from 'lucide-react';

export interface LinkedInEmbedProps {
  embedUrl: string;
  sourceUrl: string;
  title?: string;
}

function isAllowedLinkedInEmbedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'www.linkedin.com' && parsed.pathname.startsWith('/embed/');
  } catch {
    return false;
  }
}

export const LinkedInEmbed: React.FC<LinkedInEmbedProps> = ({
  embedUrl,
  sourceUrl,
  title = 'Featured Releascope LinkedIn publication'
}) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const safeUrl = isAllowedLinkedInEmbedUrl(embedUrl) ? embedUrl : null;

  return (
    <div className="jn-embed-shell">
      <div className="jn-embed-header">
        <span className="jn-badge jn-badge-blue">LinkedIn Embed</span>
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="jn-link-inline jn-mono"
          style={{ fontSize: 12 }}
        >
          <span>Open on LinkedIn</span>
          <ExternalLink size={12} aria-hidden="true" />
        </a>
      </div>

      {!safeUrl || failed ? (
        <div className="jn-embed-fallback" role="region" aria-label="LinkedIn embed fallback">
          <AlertCircle size={22} color="#526077" style={{ marginBottom: 10 }} aria-hidden="true" />
          <p>LinkedIn could not load this publication in the embedded viewer.</p>
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="jn-btn-primary"
          >
            <span>View original post on LinkedIn</span>
            <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      ) : (
        <div className="jn-embed-frame-wrap">
          {!loaded && (
            <div className="jn-embed-loading" role="status">
              <span>Loading embedded LinkedIn publication...</span>
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="jn-link-inline"
              >
                <span>View original post on LinkedIn</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
          )}
          <iframe
            src={safeUrl}
            title={title}
            loading="lazy"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="jn-linkedin-iframe"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
          />
        </div>
      )}

      <div className="jn-embed-footer">
        <span>Nominal embed dimensions: 504 × 1491</span>
        {!failed && safeUrl && (
          <button
            type="button"
            className="jn-link-inline"
            style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}
            onClick={() => setFailed(true)}
          >
            Having trouble viewing? Open fallback
          </button>
        )}
      </div>
    </div>
  );
};
