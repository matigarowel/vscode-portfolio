'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import LiveBrowser from '@/components/LiveBrowser';
import LiveBrowserVNC from '@/components/LiveBrowserVNC';
import SmokeTestingChat from '@/components/SmokeTestingChat';
import styles from '@/styles/SmokeChatSplit.module.css';

export default function SmokeTestingChatPage() {
  const [browserUrl, setBrowserUrl] = useState('https://demoqa.com');
  const [chatWidthPercent, setChatWidthPercent] = useState(20);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [activeBrowserView, setActiveBrowserView] = useState<'mcp' | 'vnc'>('mcp');

  useEffect(() => {
    const syncView = () => {
      setActiveBrowserView(
        new URLSearchParams(window.location.search).get('view') === 'vnc'
          ? 'vnc'
          : 'mcp',
      );
    };

    const changeView = (event: Event) => {
      const customEvent = event as CustomEvent<{ view?: 'mcp' | 'vnc' }>;
      setActiveBrowserView(customEvent.detail?.view === 'vnc' ? 'vnc' : 'mcp');
    };

    syncView();
    window.addEventListener('popstate', syncView);
    window.addEventListener('browser-view-change', changeView);

    const openBrowser = (event: Event) => {
      const customEvent = event as CustomEvent<{ url?: string }>;
      setBrowserUrl(customEvent.detail?.url || 'https://demoqa.com');
    };

    window.addEventListener('smoke-browser-open', openBrowser);
    return () => {
      window.removeEventListener('popstate', syncView);
      window.removeEventListener('browser-view-change', changeView);
      window.removeEventListener('smoke-browser-open', openBrowser);
    };
  }, []);

  const updateSplit = (clientX: number) => {
    const workspace = workspaceRef.current;
    if (!workspace) return;

    const bounds = workspace.getBoundingClientRect();
    const nextPercent = ((clientX - bounds.left) / bounds.width) * 100;
    setChatWidthPercent(Math.min(35, Math.max(15, nextPercent)));
  };

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSplit(event.clientX);
  };

  const continueResize = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) updateSplit(event.clientX);
  };

  const stopResize = () => {
    draggingRef.current = false;
  };

  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    setChatWidthPercent((current) =>
      Math.min(35, Math.max(15, current + direction * 2)),
    );
  };

  return (
    <div
      ref={workspaceRef}
      className={styles.workspace}
      style={{
        gridTemplateColumns: `${chatWidthPercent}% 4px calc(${100 - chatWidthPercent}% - 4px)`,
      }}
    >
      <section className={styles.chatPane} aria-label="Smoke testing chat">
        <SmokeTestingChat />
      </section>
      <div
        className={styles.splitter}
        role="separator"
        aria-label="Resize smoke testing chat and live browser"
        aria-orientation="vertical"
        aria-valuemin={15}
        aria-valuemax={35}
        aria-valuenow={Math.round(chatWidthPercent)}
        tabIndex={0}
        onPointerDown={startResize}
        onPointerMove={continueResize}
        onPointerUp={stopResize}
        onPointerCancel={stopResize}
        onKeyDown={handleResizeKeyDown}
      />
      <section className={styles.browserPane} aria-label="Live browser">
        {activeBrowserView === 'vnc' ? (
          <LiveBrowserVNC initialUrl={browserUrl} />
        ) : (
          <LiveBrowser initialUrl={browserUrl} />
        )}
      </section>
    </div>
  );
}
