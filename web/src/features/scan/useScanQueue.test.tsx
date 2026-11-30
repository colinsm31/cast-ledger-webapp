// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { StrictMode, useEffect, useRef } from 'react';
import { messageNamesCode, useScanQueue } from './useScanQueue';

afterEach(cleanup);

// Each lookup waits until the test lets it finish, like a slow network.
function slowLookups() {
  const sent: string[] = [];
  const pending: (() => void)[] = [];
  const lookup = (code: string) =>
    new Promise<string>((resolve) => {
      sent.push(code);
      pending.push(() => resolve(code.toUpperCase()));
    });
  async function finishAll() {
    while (pending.length > 0) {
      await act(async () => {
        pending.shift()?.();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  }
  return { sent, lookup, finishAll };
}

function Harness({
  codes,
  lookup,
  results,
  refusals,
  changesData,
}: {
  codes: string[];
  lookup: (code: string) => Promise<string>;
  results: string[];
  refusals: string[];
  changesData?: boolean;
}) {
  const queue = useScanQueue<string>({
    precheck: (code) => (code === 'bad' ? 'bad is refused' : null),
    lookup,
    onResult: (_code, result) => results.push(result),
    onRefuse: (message) => refusals.push(message),
    lookupChangesData: changesData,
  });
  // Queued once, even though development mode runs the effect twice.
  const queuedRef = useRef(false);
  useEffect(() => {
    if (queuedRef.current) return;
    queuedRef.current = true;
    for (const code of codes) queue.enqueue(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <p>{queue.checking ? 'checking' : 'idle'}</p>;
}

describe('useScanQueue', () => {
  it('looks codes up one at a time, in order, and refuses a precheck failure without a lookup', async () => {
    const { sent, lookup, finishAll } = slowLookups();
    const results: string[] = [];
    const refusals: string[] = [];
    render(<Harness codes={['a', 'bad', 'b']} lookup={lookup} results={results} refusals={refusals} />);
    expect(sent).toEqual(['a']);
    await finishAll();
    expect(sent).toEqual(['a', 'b']);
    expect(results).toEqual(['A', 'B']);
    expect(refusals).toEqual(['bad is refused']);
  });

  it('never sends a recorded scan twice when development mode mounts the screen again mid-lookup', async () => {
    const { sent, lookup, finishAll } = slowLookups();
    const results: string[] = [];
    render(
      <StrictMode>
        <Harness codes={['a', 'b']} lookup={lookup} results={results} refusals={[]} changesData />
      </StrictMode>,
    );
    await finishAll();
    // 'a' was being recorded when the screen remounted: the new mount takes
    // the running loop over, so 'a' isn't sent again and its answer is kept.
    expect(sent).toEqual(['a', 'b']);
    expect(results).toEqual(['A', 'B']);
  });

  it('runs one loop after a remount, so a plain lookup is neither repeated nor lost', async () => {
    const { sent, lookup, finishAll } = slowLookups();
    const results: string[] = [];
    render(
      <StrictMode>
        <Harness codes={['a', 'b']} lookup={lookup} results={results} refusals={[]} />
      </StrictMode>,
    );
    await finishAll();
    expect(sent).toEqual(['a', 'b']);
    expect(results).toEqual(['A', 'B']);
  });

  it('stops looking up once the screen is gone', async () => {
    const { sent, lookup, finishAll } = slowLookups();
    const results: string[] = [];
    const view = render(<Harness codes={['a', 'b']} lookup={lookup} results={results} refusals={[]} />);
    view.unmount();
    await finishAll();
    expect(sent).toEqual(['a']);
    expect(results).toEqual([]);
  });

  it('names a refused code once', async () => {
    const refusals: string[] = [];
    const failing = (code: string) =>
      Promise.reject(new Error(code === 'x' ? 'No product or frame has the barcode x' : 'Network down'));
    render(<Harness codes={['x', 'y']} lookup={failing} results={[]} refusals={refusals} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(refusals).toEqual(['No product or frame has the barcode x', 'y: Network down']);
  });
});

describe('messageNamesCode', () => {
  it('finds the code only as a word of its own', () => {
    expect(messageNamesCode('No product or frame has the barcode 1012', '1012')).toBe(true);
    expect(messageNamesCode('RC-1 (Pure Aero) was already counted', 'RC-1')).toBe(true);
    expect(messageNamesCode('SC-1012 is posted; nothing more can be counted in it', '1012')).toBe(false);
    expect(messageNamesCode('Code a.b refused', 'a+b')).toBe(false);
  });
});

describe('useScanQueue whenIdle', () => {
  it('resolves once every queued code has been looked up', async () => {
    const { lookup, finishAll } = slowLookups();
    let queueApi: { enqueue: (code: string) => void; whenIdle: () => Promise<void> } | null = null;
    function IdleHarness() {
      const queue = useScanQueue<string>({ lookup, onResult: () => {}, onRefuse: () => {}, lookupChangesData: true });
      queueApi = queue;
      return null;
    }
    render(<IdleHarness />);
    await expect(queueApi!.whenIdle()).resolves.toBeUndefined();
    let idle = false;
    act(() => {
      queueApi!.enqueue('one');
      queueApi!.enqueue('two');
    });
    void queueApi!.whenIdle().then(() => {
      idle = true;
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(idle).toBe(false);
    await finishAll();
    expect(idle).toBe(true);
  });
});
