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
  /** A refused code, with why (a failed lookup reads "<code>: <error>", or just the error when it names the code). */
  onRefuse: (message: string) => void;
  /** Told when codes start and stop being looked up. */
  onCheckingChange?: (checking: boolean) => void;
  /**
   * The lookup records the scan on the server (counting). A code whose lookup
   * was cut off by the screen remounting is then never sent again, so it can't
   * count twice; a plain lookup is retried instead, so no scan is lost.
   */
  lookupChangesData?: boolean;
}

// MARK: - Hook

/**
 * A queue for scanned codes: a fast scanner can send several codes before the
 * first lookup finishes, so they wait their turn and are looked up one at a
 * time, in order, each against the screen as it is by then. Nothing is lost
 * or doubled. React's development mode (and Fast Refresh) unmount and mount
 * again; the busy flag is reset on every mount and anything still queued is
 * picked up again (4C lesson). Used by the frame scan list (receiving) and by
 * stock counts.
 */
export function useScanQueue<T>(handlers: ScanQueueHandlers<T>) {
  // Always use the latest handlers (they read the screen's current state).
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const queueRef = useRef<string[]>([]);
  const workingRef = useRef(false);
  // Counts mounts: a lookup that finishes after the screen remounted belongs to
  // a run that's been replaced, so its answer is dropped.
  const mountRef = useRef(0);
  const [checking, setChecking] = useState(false);

  function setCheckingBoth(value: boolean) {
    setChecking(value);
    handlersRef.current.onCheckingChange?.(value);
  }

  async function drainQueue() {
    if (workingRef.current) return;
    const mount = mountRef.current;
    const replaced = () => mountRef.current !== mount;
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
        // Remounted (or unmounted) mid-lookup: a plain lookup stays queued for
        // the next mount to look up again.
        if (replaced()) return;
        if (!changesData) queueRef.current.shift();
        handlersRef.current.onResult(code, result);
      } catch (err) {
        if (replaced()) return;
        if (!changesData) queueRef.current.shift();
        // Named once: "<code>: <error>", unless the error already names the code.
        const message = errorMessage(err);
        handlersRef.current.onRefuse(message.includes(code) ? message : `${code}: ${message}`);
      }
    }
    workingRef.current = false;
    setCheckingBoth(false);
  }

  useEffect(() => {
    mountRef.current += 1;
    const wasWorking = workingRef.current;
    workingRef.current = false;
    if (queueRef.current.length > 0) void drainQueue();
    else if (wasWorking) setCheckingBoth(false);
    return () => {
      mountRef.current += 1;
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
    checking,
  };
}
