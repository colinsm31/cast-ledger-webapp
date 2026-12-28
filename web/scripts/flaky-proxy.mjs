// A bad connection on demand, for trying the register against one. Sits
// between the app and the local Supabase stack; only ever talks to this machine.
//
//   node scripts/flaky-proxy.mjs                  listens on 54330, passes to 54321
//   VITE_SUPABASE_URL=http://127.0.0.1:54330 npm run dev -- --mode localdb
//   curl 'http://127.0.0.1:54330/__mode?set=down' switches how it behaves
//
// Modes:
//   ok          passes everything through
//   down        drops every connection before it reaches the server
//   503         answers with a gateway's error page, without asking the server
//   lose-reply  the server does the work, then the connection drops
//   slow        the server does the work, then nothing is sent back for a minute
//
// `&only=record_sale` limits a mode to requests whose path contains that text,
// and `&times=1` goes back to `ok` after that many requests.
import http from 'node:http';

const LISTEN_PORT = Number(process.env.FLAKY_PORT ?? 54330);
const TARGET_PORT = Number(process.env.TARGET_PORT ?? 54321);
const HOST = '127.0.0.1';
const SLOW_MS = 60_000;
const MODES = ['ok', 'down', '503', 'lose-reply', 'slow'];

let state = { mode: 'ok', only: '', times: Infinity };

function setMode(query, response) {
  const mode = query.get('set');
  if (mode && MODES.includes(mode)) {
    state = { mode, only: query.get('only') ?? '', times: Number(query.get('times') ?? Infinity) };
  }
  response.writeHead(mode && !MODES.includes(mode) ? 400 : 200, { 'content-type': 'text/plain' });
  response.end(`${state.mode} ${state.only}\n`);
}

/** The mode for this request. A browser's OPTIONS check before a request isn't counted. */
function modeFor(request) {
  if (state.mode === 'ok' || !request.url.includes(state.only)) return 'ok';
  if (request.method === 'OPTIONS') return state.mode === 'down' ? 'down' : 'ok';
  const { mode } = state;
  state.times -= 1;
  if (state.times <= 0) state = { mode: 'ok', only: '', times: Infinity };
  return mode;
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${HOST}`);
  if (url.pathname === '/__mode') {
    setMode(url.searchParams, response);
    return;
  }
  const mode = modeFor(request);
  if (mode !== 'ok') console.log(`${mode}: ${request.method} ${url.pathname}`);
  if (mode === 'down') {
    request.socket.destroy();
    return;
  }
  if (mode === '503') {
    response.writeHead(503, { 'content-type': 'text/html', 'access-control-allow-origin': '*' });
    response.end('<html><body>503 Service Unavailable</body></html>');
    return;
  }
  const forwarded = http.request(
    { host: HOST, port: TARGET_PORT, path: request.url, method: request.method, headers: request.headers },
    (answer) => {
      if (mode === 'ok') {
        response.writeHead(answer.statusCode, answer.headers);
        answer.pipe(response);
        return;
      }
      // The server has done the work by the time its answer is complete.
      answer.resume();
      answer.on('end', () => {
        if (mode === 'lose-reply') request.socket.destroy();
        else setTimeout(() => request.socket.destroy(), SLOW_MS).unref();
      });
    },
  );
  forwarded.on('error', () => request.socket.destroy());
  request.pipe(forwarded);
});

server.listen(LISTEN_PORT, HOST, () => console.log(`Flaky proxy on http://${HOST}:${LISTEN_PORT} → ${TARGET_PORT}`));
