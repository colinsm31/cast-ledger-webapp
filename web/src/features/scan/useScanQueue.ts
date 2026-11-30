import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../lib/errors';

// MARK: - Types

export interface ScanQueueHandlers<T> {
  /** Checked before the lookup: a message here refuses the code without looking it up. */
  precheck?: (code: string) => string | null;
  /** Looks the code up (or, when `lookupChangesData`, records it on the server). */
  lookup: (code: string) => Promise<T>;
  /** Uses the lookup's answer. Called only while the screen is still showing. */
  onResult: (code: string, result: T) => void;
  /**
   * A refused code, with why (a failed lookup reads "<code>: <error>", or just
   * the error when it names the code), and the lookup's error when it failed.
   */
  onRefuse: (message: string, error?: unknown) => void;
  /** Told when codes start and stop being looked up. */
  onCheckingChange?: (checking: boolean) => void;
  /**
   * The lookup records the scan on the server (counting): it leaves the queue
   * as it's sent, so it can never be sent twice. A plain lookup leaves the
   * queue once answered.
   */
  lookupChangesData?: boolean;
}

// MARK: - Helpers

/** Whether a message names the code as a word of its own (not inside another, like "12" in "SC-1012"). */
export function messageNamesCode(message: string, code: string): boolean {
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s(])${escaped}($|[\\s),.:;])`).test(message);
}

// MARK: - Hook

/**
 * A queue for scanned codes: a fast scanner can send several codes before the
 * first lookup finishes, so they wait their turn and are looked up one at a
 * time, in order, each against the screen as it is by then. Nothing is lost
 * or doubled. React's development mode (and Fast Refresh) unmount and mount
 * again: the new mount takes over a loop that's still running rather than
 * starting a second one (4C review), and a loop left behind by a real
 * unmount stops, so a later mount picks up anything still queued. Used by
 * the frame scan list (receiving) and by stock counts.
 */
export function useScanQueue<T>(handlers: ScanQueueHandlers<T>) {
  // Always use the latest handlers (they read the screen's current state).
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const queueRef = useRef<string[]>([]);
  const workingRef = useRef(false);
  // Counts mounts, and which mount the running loop works for: a mount that
  // finds the loop still running takes it over; a loop whose mount has gone
  // (unmounted, not taken over) stops at its next step.
  const mountRef = useRef(0);
  const loopMountRef = useRef(0);
  // Told when the queue next runs dry (whenIdle).
  const idleWaitersRef = useRef<(() => void)[]>([]);
  const [checking, setChecking] = useState(false);

  function settleIdleWaiters() {
    const waiters = idleWaitersRef.current;
    idleWaitersRef.current = [];
    for (const resolve of waiters) resolve();
  }

  function setCheckingBoth(value: boolean) {
    setChecking(value);
    handlersRef.current.onCheckingChange?.(value);
  }

  async function drainQueue() {
    if (workingRef.current) return;
    loopMountRef.current = mountRef.current;
    const abandoned = () => mountRef.current !== loopMountRef.current;
    // Stops a loop whose screen has gone, so a later mount can start afresh.
    const stop = () => {
      workingRef.current = false;
    };
    workingRef.current = true;
    setCheckingBoth(true);
    while (queueRef.current.length > 0) {
      const code = queueRef.current[0];
      const handler = handlersRef.current;
      const refusal = handler.precheck?.(code) ?? null;
      if (refusal) {
        queueRef.current.shift();
        handler.onRefuse(refusal);
        continue;
      }
      const changesData = handler.lookupChangesData ?? false;
      if (changesData) queueRef.current.shift();
      try {
        const result = await handler.lookup(code);
        // Unmounted mid-lookup: a plain lookup stays queued for a later mount.
        if (abandoned()) return stop();
        if (!changesData) queueRef.current.shift();
        handlersRef.current.onResult(code, result);
      } catch (err) {
        if (abandoned()) return stop();
        if (!changesData) queueRef.current.shift();
        // Named once: "<code>: <error>", unless the error already names the code.
        const message = errorMessage(err);
        handlersRef.current.onRefuse(messageNamesCode(message, code) ? message : `${code}: ${message}`, err);
      }
    }
    workingRef.current = false;
    setCheckingBoth(false);
    settleIdleWaiters();
  }

  useEffect(() => {
    mountRef.current += 1;
    // Mounted again while the loop is mid-lookup (development mode): take it over.
    if (workingRef.current) loopMountRef.current = mountRef.current;
    else if (queueRef.current.length > 0) void drainQueue();
    return () => {
      mountRef.current += 1;
      // Nothing more is looked up for this mount; don't leave anyone waiting.
      settleIdleWaiters();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    /** Adds a code (already trimmed, not empty) to the queue. */
    enqueue(code: string) {
      queueRef.current.push(code);
      void drainQueue();
    },
    /** Nothing waiting or being looked up. */
    isIdle(): boolean {
      return !workingRef.current && queueRef.current.length === 0;
    },
    /** Resolves once nothing is waiting or being looked up (at once if that's now). */
    whenIdle(): Promise<void> {
      if (!workingRef.current && queueRef.current.length === 0) return Promise.resolve();
      return new Promise((resolve) => idleWaitersRef.current.push(resolve));
    },
    checking,
  };
}
