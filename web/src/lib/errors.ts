export const CONNECTION_MESSAGE = "Can't reach the server: check the internet connection, then try again";

// How each browser words a request that never got an answer, or ran out of time.
const CONNECTION_FAILURE =
  /failed to fetch|load failed|networkerror|fetch failed|network request failed|^(AbortError|TimeoutError)|signal timed out|operation timed out/i;

// Turn an unknown thrown value into a user-facing message.
export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message: unknown }).message);
    // A gateway's error page (an HTML document) means the same to staff.
    if (CONNECTION_FAILURE.test(message) || /^\s*<(!doctype|html)/i.test(message)) return CONNECTION_MESSAGE;
    if (message.toLowerCase().includes('duplicate') || message.includes('23505')) {
      return 'That already exists (duplicate key).';
    }
    if (message.toLowerCase().includes('numeric field overflow')) {
      return 'That number is too large to save.';
    }
    return message || 'Something went wrong.';
  }
  return 'Something went wrong.';
}
