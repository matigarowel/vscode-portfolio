'use client';

import {
  useEffect,
  useRef,
  useState,
} from 'react';

import styles from '@/styles/LiveBrowser.module.css';
import { useBrowserRecording } from '@/hooks/useBrowserRecording';

interface LiveBrowserProps {
  initialUrl?: string;
  sessionId?: string;
}

export default function LiveBrowser({
  initialUrl = 'https://demoqa.com',
  sessionId = process.env.NEXT_PUBLIC_BROWSER_CHAT_ID || 'local',
}: LiveBrowserProps) {
  const [viewerUrl, setViewerUrl] = useState('');
  const [viewerOrigin, setViewerOrigin] = useState<string | null>(null);
  const [showDebugPanel, setShowDebugPanel] = useState(
    process.env.NEXT_PUBLIC_BROWSER_RECORDING_DEBUG !== 'false',
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { actions, latestResponse, latestViewerMessage, connected, error, clearActions } =
    useBrowserRecording(sessionId, iframeRef, viewerOrigin);

  useEffect(() => {
    const baseUrl =
      `${process.env.NEXT_PUBLIC_BROWSER_VIEWER_URL}/stream` ||
      `http://localhost:33001/stream`;
    const configuredOrigin = process.env.NEXT_PUBLIC_BROWSER_VIEWER_ORIGIN;
    const resolvedOrigin = configuredOrigin
      ? new URL(configuredOrigin, window.location.origin).origin
      : new URL(baseUrl, window.location.origin).origin;

    setViewerOrigin(resolvedOrigin);
    setViewerUrl(
      `${baseUrl.replace(/\/$/, '')}/?session=${encodeURIComponent(sessionId)}`
    );
  }, [sessionId]);

  return (
    <div className={styles.browser}>
      <div className={styles.recordingBar}>
        <div className={styles.recordingStatus}>
          <span
            className={`${styles.recordingDot} ${connected ? styles.connected : ''}`}
            aria-hidden="true"
          />
          <span>{connected ? 'Co-browse socket connected' : 'Co-browse socket disconnected'}</span>
        </div>

        <button
          type="button"
          className={styles.clearRecording}
          onClick={() => setShowDebugPanel((visible) => !visible)}
          aria-pressed={showDebugPanel}
        >
          Debug {showDebugPanel ? 'On' : 'Off'}
        </button>

        <button
          type="button"
          className={styles.clearRecording}
          onClick={clearActions}
          disabled={actions.length === 0}
        >
          Clear ({actions.length})
        </button>
      </div>

      {error && (
        <p className={styles.recordingError} role="alert">
          {error}
        </p>
      )}

      {actions.length > 0 && (
        <div className={styles.latestAction} title={JSON.stringify(actions.at(-1), null, 2)}>
          <span>Latest:</span>{' '}
          {actions.at(-1)?.action ||
            actions.at(-1)?.id ||
            actions.at(-1)?.url ||
            actions.at(-1)?.value ||
            actions.at(-1)?.selector ||
            'Action'}
        </div>
      )}

      {latestResponse && (
        <div
          className={styles.latestAction}
          title={JSON.stringify(latestResponse, null, 2)}
        >
          <span>Socket:</span>{' '}
          {latestResponse.type === 'action' ? JSON.stringify(latestResponse.action) : 'Unknown response'}
        </div>
      )}

      {showDebugPanel && (
        <section className={styles.smokeTestPanel} aria-label="Browser input smoke test">
          <div className={styles.smokeTestHeader}>
            <strong>Browser input smoke test</strong>
          </div>
          {actions.length > 0 ? (
            <dl className={styles.smokeTestFields}>
              <div className={styles.smokeTestRaw}><dt>Raw JSON</dt><dd><pre>{JSON.stringify(actions.at(-1), null, 2)}</pre></dd></div>
            </dl>
          ) : (
            <p className={styles.smokeTestEmpty}>Waiting for a sent browser input frame.</p>
          )}
        </section>
      )}

      <div className={styles.viewport}>
        {viewerUrl ? (
          <iframe
            ref={iframeRef}
            src={viewerUrl}
            title="Live AI Browser"
            allow="fullscreen"
          />
        ) : (
          <div className={styles.emptyState}>
            <p>Connecting to live browser...</p>
          </div>
        )}
      </div>
    </div>
  );
}