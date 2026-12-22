'use client';

import { RefObject, useEffect, useRef, useState } from 'react';

export interface BrowserAction {
  id: string;
  type: string;
  target?: {
    role?: string;
    name?: string;
  };
  value?: string;
  url?: string;
  timestamp: string;
}

export interface BrowserSocketMessage {
 type: string;
 action: ResponseAction;
}

export interface CobrowseParentMessage {
  source: 'cobrowse';
  sessionId: string;
  direction: 'sent' | 'received';
  frame: BrowserSocketMessage;
}

export interface BrowserInputFrame {
  type: 'browser_input';
  event: 'mouse' | 'key' | 'wheel' | 'paste';
  fields: Record<string, unknown>;
}

export interface ViewerSmokeTestMessage {
  direction: 'sent' | 'received';
  frame: BrowserSocketMessage;
  timestamp: string;
  raw: CobrowseParentMessage;
}

export interface ResponseAction {
  id: string;
  action: string;
  selector: string;
  tabId: string;
  url: string;
  timestamp: string;
  value: string;
}

function createActionId(prefix: string, timestamp: string, sequence: number) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${timestamp}-${sequence}`;
}

function stringField(fields: Record<string, unknown>, name: string) {
  const value = fields[name];
  return value === undefined || value === null ? '' : String(value);
}

// function convertBrowserInput(frame: BrowserSocketMessage, timestamp: string, sequence: number): BrowserAction | null {
//   if (frame.type !== 'browser_input') return null;

//   const fields = frame.fields ?? {};

//   if (frame.event === 'mouse') {
//     const kind = stringField(fields, 'kind').toLowerCase();
//     const x = stringField(fields, 'x');
//     const y = stringField(fields, 'y');
//     const coordinates = `${x},${y}`;

//     if (kind === 'down') {
//       return {
//         id: createActionId('mouse-down', timestamp, sequence),
//         type: 'mouseDown',
//         target: { role: 'coordinates', name: coordinates },
//         timestamp,
//       };
//     }

//     if (kind === 'up' || kind === 'click') {
//       return {
//         id: createActionId('click', timestamp, sequence),
//         type: 'click',
//         target: { role: 'coordinates', name: coordinates },
//         timestamp,
//       };
//     }
//   }

//   if (frame.event === 'key') {
//     const kind = stringField(fields, 'kind').toLowerCase();
//     if (kind !== 'down') return null;

//     const key = stringField(fields, 'key');
//     const code = stringField(fields, 'code') || key;
//     const insertedText = stringField(fields, 'text');
//     const specialKeys = new Set([
//       'Backspace',
//       'Delete',
//       'Enter',
//       'Tab',
//       'Escape',
//       'Shift',
//       'Control',
//       'Alt',
//       'Meta',
//       'ArrowUp',
//       'ArrowDown',
//       'ArrowLeft',
//       'ArrowRight',
//       'PageUp',
//       'PageDown',
//       'Home',
//       'End',
//       'Insert',
//     ]);

//     if (insertedText) {
//       return {
//         id: createActionId('type', timestamp, sequence),
//         type: 'type',
//         value: insertedText,
//         timestamp,
//       };
//     }

//     if (key.length === 1 && !specialKeys.has(key)) {
//       return {
//         id: createActionId('type', timestamp, sequence),
//         type: 'type',
//         value: key,
//         timestamp,
//       };
//     }

//     if (key || code) {
//       return {
//         id: createActionId('key', timestamp, sequence),
//         type: 'key',
//         value: key || code,
//         target: { role: 'keyboard', name: code },
//         timestamp,
//       };
//     }
//   }

//   if (frame.event === 'paste') {
//     return {
//       id: createActionId('paste', timestamp, sequence),
//       type: 'paste',
//       value: stringField(fields, 'text'),
//       timestamp,
//     };
//   }

//   if (frame.event === 'wheel') {
//     return {
//       id: createActionId('scroll', timestamp, sequence),
//       type: 'scroll',
//       value: `${stringField(fields, 'deltaX')},${stringField(fields, 'deltaY')}`,
//       target: {
//         role: 'coordinates',
//         name: `${stringField(fields, 'x')},${stringField(fields, 'y')}`,
//       },
//       timestamp,
//     };
//   }

//   return null;
// }

export function useBrowserRecording(
  sessionId: string,
  iframeRef?: RefObject<HTMLIFrameElement | null>,
  viewerOrigin?: string | null,
) {
  const [actions, setActions] = useState<ResponseAction[]>([]);
  const [latestResponse, setLatestResponse] = useState<BrowserSocketMessage | null>(null);
  const [latestViewerMessage, setLatestViewerMessage] = useState<ViewerSmokeTestMessage | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const sequenceRef = useRef(0);

  useEffect(() => {
    const configuredUrl = `${process.env.NEXT_PUBLIC_BROWSER_VIEWER_URL}/stream`;
    let socketUrl = '';

    if (configuredUrl) {
      const url = new URL(configuredUrl, window.location.origin);

      if (url.protocol === 'http:' || url.protocol === 'https:') {
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      }

      // url.pathname = `/${encodeURIComponent(sessionId)}`;
      // url.search = '';
      // url.hash = '';
      socketUrl = url.toString();
    } else {
      socketUrl = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//localhost:33001`;
    }

    let socket: WebSocket;

    try {
      socket = new WebSocket(socketUrl);
    } catch (socketError) {
      setError(socketError instanceof Error ? socketError.message : 'Could not create the co-browse socket.');
      return;
    }

    socket.onopen = () => {
      setConnected(true);
      setError('');
    };
    socket.onclose = () => setConnected(false);
    socket.onerror = () => setError('Could not connect to the co-browse socket.');

    socket.onmessage = (event) => {

      try {
        const message = JSON.parse(event.data) as BrowserSocketMessage;
        setLatestResponse(message);

        // if (message.type === 'browser_frame') {
        //   if (socket.readyState === WebSocket.OPEN && typeof message.frame_id === 'number') {
        //     socket.send(JSON.stringify({ type: 'browser_frame_ack', frame_id: message.frame_id }));
        //   }
        //   return;
        // }

        const timestamp = new Date().toISOString();
        sequenceRef.current += 1;
        // let action: BrowserAction | null = null;

        // if (message.type === 'browser_nav') {
        //   action = { id: createActionId('nav', timestamp, sequenceRef.current), type: 'navigate', url: message.url, timestamp };
        // } else if (message.type === 'browser_agent_state') {
        //   action = {
        //     id: createActionId('agent', timestamp, sequenceRef.current),
        //     type: 'agentState',
        //     value: message.state,
        //     target: message.lastActor ? { role: 'actor', name: message.lastActor } : undefined,
        //     timestamp,
        //   };
        // } else if (message.type === 'browser_tabs') {
        //   action = {
        //     id: createActionId('tabs', timestamp, sequenceRef.current),
        //     type: 'tabs',
        //     target: { role: 'tabCount', name: String(message.tabs?.length ?? 0) },
        //     timestamp,
        //   };
        // }

        // if (action) {
        //   setActions((current) => [...current.slice(-499), action]);
        // }

        if (message.type === 'action') {
          // Handle browser input messages
          setActions((current) => [...current.slice(-499), message.action]);
        }
      } catch (socketError) {
        console.error('Invalid co-browse event:', socketError);
      }
    };

    return () => {
      socket.onopen = null;
      socket.onclose = null;
      socket.onerror = null;
      socket.onmessage = null;
      socket.close();
    };
  }, [sessionId]);

  useEffect(() => {
    const handleViewerMessage = (event: MessageEvent<unknown>) => {
      if (!event.data || typeof event.data !== 'object') return;
      const message = event.data as Partial<CobrowseParentMessage>;

      if (
        message.source !== 'cobrowse' ||
        message.sessionId !== sessionId ||
        message.direction !== 'sent'
      ) {
        return;
      }

      if (!viewerOrigin) {
        setError('Viewer origin is not configured.');
        return;
      }

      if (event.origin !== viewerOrigin) {
        setError(`Ignored viewer message from unexpected origin: ${event.origin || 'unknown'}`);
        return;
      }

      if (!iframeRef?.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }

      const frame = message.frame;
      if (!frame || frame.type !== 'browser_input') return;

      const timestamp = new Date().toISOString();
      sequenceRef.current += 1;
      // const action = convertBrowserInput(frame, timestamp, sequenceRef.current);
      const raw = message as CobrowseParentMessage;
      setLatestResponse(frame);
      setLatestViewerMessage({ direction: raw.direction, frame, timestamp, raw });

      // if (action) {
      //   setActions((current) => [...current.slice(-499), action]);
      // }
    };

    window.addEventListener('message', handleViewerMessage);
    return () => window.removeEventListener('message', handleViewerMessage);
  }, [iframeRef, sessionId, viewerOrigin]);

  const clearActions = () => setActions([]);

  return {
    actions,
    latestResponse,
    latestViewerMessage,
    connected,
    error,
    clearActions,
  };
}
