/**
 * A database request given up on after `ms`, so a dead connection shows as an
 * error instead of waiting for as long as the browser does.
 */
export function withTimeLimit<T>(request: T, ms: number): T {
  const builder = request as { abortSignal?: (signal: AbortSignal) => T };
  return typeof builder.abortSignal === 'function' ? builder.abortSignal(AbortSignal.timeout(ms)) : request;
}
