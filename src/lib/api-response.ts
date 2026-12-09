export const requestFailedMessage = 'Something went wrong. Please try again.';

export async function fetchFromApp(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new Error('Couldn’t connect. Check your internet connection and try again.');
  }
}

export async function readApiJson<T>(response: Response): Promise<T> {
  try {
    const result: unknown = await response.json();
    if (result !== null && typeof result === 'object' && !Array.isArray(result)) {
      return result as T;
    }
  } catch {
    // An upstream error can return an HTML page or an empty response.
  }
  throw new Error(requestFailedMessage);
}
