// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Reply = { data: unknown; error: unknown; status: number };
const LOST: Reply = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
const refused = (code: string, status = 400): Reply => ({ data: null, error: { message: `no: ${code}`, code }, status });
// Answers in order; when they run out, the request is saved.
let replies: Reply[] = [];
const sent: { id: string; action: string; args: unknown; headers: Record<string, string> }[] = [];
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (name: string, body: { p_request_id: string; p_action: string; p_args: unknown }) => {
      expect(name).toBe('run_once');
      const headers: Record<string, string> = {};
      sent.push({ id: body.p_request_id, action: body.p_action, args: body.p_args, headers });
      const reply = replies.shift() ?? { data: { id: body.p_request_id, result: 'saved' }, error: null, status: 200 };
      const builder = {
        setHeader: (header: string, value: string) => {
          headers[header] = value;
          return builder;
        },
        abortSignal: () => builder,
        then: (resolve: (value: unknown) => void) => resolve(reply),
      };
      return builder;
    },
  },
}));
const { forgetUnanswered, NO_ANSWER_MESSAGE, sendOnce } = await import('./sendOnce');
const { rememberLocation } = await import('./deviceStore');

const add = (qty: number) => sendOnce('adjust_stock', { p_qty: qty });
/** Runs a request through its waits. */
async function run<T>(request: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(5_000);
  return request;
}
const ids = () => sent.map((request) => request.id);

beforeEach(() => {
  vi.useFakeTimers();
  replies = [];
  sent.length = 0;
  forgetUnanswered();
});
afterEach(() => vi.useRealTimers());

it('sends an action with its own id, store and headers, and gives back its answer', async () => {
  rememberLocation('main');
  expect(await sendOnce('record_refund', { p_note: null }, { headers: { 'x-acestock-drawer': 'd1' } })).toEqual({ data: 'saved', error: null });
  expect(sent[0]).toMatchObject({ action: 'record_refund', args: { p_note: null }, headers: { 'x-acestock-location': 'main', 'x-acestock-drawer': 'd1' } });
  await add(1);
  expect(sent[1].id).not.toBe(sent[0].id);
});

it('repeats the same request by itself after a lost reply, to the same store', async () => {
  rememberLocation('main');
  replies = [LOST, { data: '<html>Sign in to Wi-Fi</html>', error: null, status: 200 }];
  const request = add(1);
  rememberLocation('east');
  expect(await run(request)).toEqual({ data: 'saved', error: null });
  expect(new Set(ids()).size).toBe(1);
  expect(sent.map((s) => s.headers['x-acestock-location'])).toEqual(['main', 'main', 'main']);
});

it('repeats it when the button is pressed again, until the page is left', async () => {
  replies = [LOST, LOST, LOST];
  expect((await run(add(1))).error?.message).toBe(NO_ANSWER_MESSAGE);
  await add(1);
  expect(new Set(ids()).size).toBe(1);
  await add(1);
  expect(sent[4].id).not.toBe(sent[0].id);

  replies = [LOST, LOST, LOST];
  await run(add(1));
  forgetUnanswered();
  await add(1);
  expect(sent[8].id).not.toBe(sent[7].id);
});

it("doesn't remember a request that's answered with silence after the page is left", async () => {
  replies = [LOST, LOST, LOST];
  const request = add(1);
  forgetUnanswered();
  await run(request);
  await add(1);
  expect(sent[3].id).not.toBe(sent[0].id);
});

it('a form changed after no answer is the same entry: refused if the first was saved, then free', async () => {
  replies = [LOST, LOST, LOST, refused('P0001')];
  await run(add(1));
  expect((await add(2)).error?.message).toBe('no: P0001');
  expect(sent[3].id).toBe(sent[0].id);
  await add(2);
  expect(sent[4].id).not.toBe(sent[0].id);
});

it('keeps scans of different codes apart', async () => {
  const scan = (code: string) => sendOnce('count_stock_scan', { p_code: code }, { eachContentsApart: true });
  replies = [LOST, LOST, LOST];
  await run(scan('A'));
  await scan('B');
  await scan('A');
  expect(sent[3].id).not.toBe(sent[0].id);
  expect(sent[4].id).toBe(sent[0].id);
});

it('shows a refusal at once', async () => {
  for (const reply of [refused('22023'), refused('42501', 403), refused('PGRST202', 404)]) {
    replies = [reply];
    expect((await add(1)).error).toBe(reply.error);
  }
  expect(new Set(ids()).size).toBe(3);
});

it('keeps the request through a sign-in problem or a busy database on a repeat', async () => {
  replies = [LOST, refused('PGRST301', 401)];
  expect((await run(add(1))).error?.message).toBe('no: PGRST301');
  replies = [refused('57014', 500)];
  await run(add(1));
  expect(sent).toHaveLength(4);
  expect(new Set(ids()).size).toBe(1);
});
