import { useState, useEffect, useRef, useCallback } from 'react';

export function useSynthesisProgress(chapterId) {
  const [progressState, setProgressState] = useState({
    status: 'idle', // 'idle' | 'parsing' | 'synthesizing' | 'stitching' | 'complete' | 'failed'
    percentComplete: 0,
    currentSegment: null,
    totalSegments: null,
    message: '',
    error: null,
    isConnected: false,
    isComplete: false,
    isFailed: false,
  });

  const wsRef = useRef(null);
  const sseRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const pingIntervalRef = useRef(null);
  const isMountedRef = useRef(true);
  const connGenRef = useRef(0);

  const applyProgressPayload = useCallback((data) => {
    if (!isMountedRef.current || !data || typeof data !== 'object') return;
    const rawStatus = String(data.status || 'synthesizing').toLowerCase();
    const status = rawStatus === 'completed' ? 'complete' : rawStatus;
    const percent = typeof data.percent_complete === 'number' ? data.percent_complete : 0;
    const currentSeg = data.current_segment !== undefined ? data.current_segment : null;
    const totalSegs = data.total_segments !== undefined ? data.total_segments : null;
    const errorMsg = data.error || (status === 'failed' ? 'Synthesis encountered an error' : null);

    let msg = '';
    if (status === 'parsing') {
      msg = 'Parsing text & attributing character voices...';
    } else if (status === 'synthesizing' || status === 'processing') {
      msg = currentSeg && totalSegs
        ? `Synthesizing audio segment ${currentSeg} of ${totalSegs} (${percent}%)`
        : `Synthesizing audio (${percent}%)`;
    } else if (status === 'stitching') {
      msg = 'Stitching audio segments with 250ms silence frames...';
    } else if (status === 'complete') {
      msg = 'Audio synthesis completed successfully!';
    } else if (status === 'failed') {
      msg = errorMsg || 'Synthesis failed';
    }

    const isTerminal = status === 'complete' || status === 'failed' || status === 'idle' || status === 'draft';
    setProgressState({
      status,
      percentComplete: percent,
      currentSegment: currentSeg,
      totalSegments: totalSegs,
      message: msg,
      error: errorMsg,
      isConnected: !isTerminal,
      isComplete: status === 'complete',
      isFailed: status === 'failed',
    });

    if (isTerminal) {
      clearInterval(pingIntervalRef.current);
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
      if (sseRef.current) {
        try { sseRef.current.close(); } catch (_) {}
        sseRef.current = null;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try { wsRef.current.close(); } catch (_) {}
      }
    }
  }, []);

  const startHttpFallback = useCallback(async (id) => {
    if (!id || typeof window === 'undefined' || !isMountedRef.current) return;
    const apiBase = (
      (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL) ||
      '/api'
    ).replace(/\/$/, '');

    const ACTIVE_STATUSES = new Set(['parsing', 'synthesizing', 'processing', 'stitching']);
    const fetchOnce = async () => {
      try {
        const resp = await fetch(`${apiBase}/chapters/${id}/progress`, { credentials: 'include' });
        if (!resp.ok) return null;
        return await resp.json();
      } catch (_) {
        return null;
      }
    };

    // Initial check: only open SSE / poll if a synthesis job is actually active (eliminates idle polling)
    const connGen = connGenRef.current;
    const initial = await fetchOnce();
    if (!isMountedRef.current || connGen !== connGenRef.current) return;
    const initialStatus = String(initial?.status || 'idle').toLowerCase();
    if (!ACTIVE_STATUSES.has(initialStatus)) {
      return;
    }
    applyProgressPayload(initial);

    if (typeof EventSource !== 'undefined' && !sseRef.current) {
      try {
        const es = new EventSource(`${apiBase}/chapters/${id}/progress/sse`, { withCredentials: true });
        sseRef.current = es;
        es.onmessage = (evt) => {
          if (connGen !== connGenRef.current) return;
          try {
            const payload = JSON.parse(evt.data);
            applyProgressPayload(payload);
          } catch (_) {}
        };
        es.onerror = () => {
          try { es.close(); } catch (_) {}
          if (sseRef.current === es) sseRef.current = null;
        };
      } catch (_) {}
    }

    if (!pollIntervalRef.current) {
      pollIntervalRef.current = setInterval(async () => {
        if (!isMountedRef.current || connGen !== connGenRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
          return;
        }
        const payload = await fetchOnce();
        if (!payload || !isMountedRef.current || connGen !== connGenRef.current) return;
        const st = String(payload.status || 'idle').toLowerCase();
        if (ACTIVE_STATUSES.has(st)) {
          applyProgressPayload(payload);
        } else {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
          if (st === 'complete' || st === 'completed' || st === 'failed') {
            applyProgressPayload(payload);
          }
        }
      }, 2500);
    }
  }, [applyProgressPayload]);

  const connect = useCallback(() => {
    if (!chapterId || typeof window === 'undefined') return;
    const connGen = ++connGenRef.current;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch (_) {}
    }
    if (sseRef.current) {
      try {
        sseRef.current.close();
      } catch (_) {}
      sseRef.current = null;
    }
    clearInterval(pingIntervalRef.current);
    pingIntervalRef.current = null;
    clearInterval(pollIntervalRef.current);
    pollIntervalRef.current = null;

    const envWsBase =
      typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_WS_BASE_URL
        ? String(import.meta.env.VITE_WS_BASE_URL).trim().replace(/\/$/, '')
        : '';
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = envWsBase
      ? `${envWsBase.replace(/^http/i, 'ws')}/api/ws/progress/${chapterId}`
      : `${protocol}//${host}/api/ws/progress/${chapterId}`;

    let openedOnce = false;
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws || !isMountedRef.current || connGen !== connGenRef.current) return;
        openedOnce = true;
        setProgressState((prev) => ({ ...prev, isConnected: true }));

        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = setInterval(() => {
          if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send('ping');
            } catch (_) {}
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws || !isMountedRef.current) return;
        if (event.data === 'pong') return;

        try {
          const data = JSON.parse(event.data);
          applyProgressPayload(data);
        } catch (_) {}
      };

      ws.onerror = () => {
        if (wsRef.current !== ws || !isMountedRef.current) return;
        setProgressState((prev) => ({ ...prev, isConnected: false }));
        if (!openedOnce) {
          startHttpFallback(chapterId);
        }
      };

      ws.onclose = () => {
        if (wsRef.current !== ws || !isMountedRef.current) return;
        clearInterval(pingIntervalRef.current);
        setProgressState((prev) => ({ ...prev, isConnected: false }));
      };
    } catch (_) {
      startHttpFallback(chapterId);
    }
  }, [chapterId, applyProgressPayload, startHttpFallback]);

  const reset = useCallback(() => {
    setProgressState({
      status: 'idle',
      percentComplete: 0,
      currentSegment: null,
      totalSegments: null,
      message: '',
      error: null,
      isConnected: false,
      isComplete: false,
      isFailed: false,
    });
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    reset();
    if (chapterId) {
      connect();
    }

    return () => {
      isMountedRef.current = false;
      connGenRef.current += 1;
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
      clearTimeout(reconnectTimeoutRef.current);
      if (sseRef.current) {
        try {
          sseRef.current.close();
        } catch (_) {}
      }
      if (wsRef.current) {
        const closingWs = wsRef.current;
        wsRef.current = null;
        try {
          closingWs.close();
        } catch (_) {}
      }
    };
  }, [chapterId, connect, reset]);

  return {
    ...progressState,
    reconnect: connect,
    reset,
  };
}

export default useSynthesisProgress;
