import { useEffect, useState } from 'react';

export const AI_GENERATION_TIMEOUT_MS = 120_000;
export const AI_GENERATION_FAILED_MESSAGE =
  'Generation with AI failed. Can you try changing the original issue to try again.';

export class AiGenerationTimeoutError extends Error {
  constructor(message = AI_GENERATION_FAILED_MESSAGE) {
    super(message);
    this.name = 'AiGenerationTimeoutError';
  }
}

/**
 * Races an async AI generation call against a strict client-side timeout.
 * Cleans up the timer immediately when the task settles.
 */
export async function runWithAiTimeout<T>(
  task: () => Promise<T>,
  timeoutMs: number = AI_GENERATION_TIMEOUT_MS
): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new AiGenerationTimeoutError());
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(), timeoutPromise]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }
}

/**
 * Tracks elapsed progress (0–95%) across the active AI generation window.
 * Caps at 95% until the upstream response resolves or times out.
 */
export function useAiGenerationProgress(
  isLoading: boolean,
  durationMs: number = AI_GENERATION_TIMEOUT_MS
): { progress: number; elapsedSeconds: number } {
  const [state, setState] = useState<{ progress: number; elapsedSeconds: number }>({
    progress: 0,
    elapsedSeconds: 0,
  });

  useEffect(() => {
    if (!isLoading) {
      setState({ progress: 0, elapsedSeconds: 0 });
      return;
    }

    const startedAt = Date.now();
    // Initial immediate tick so the bar starts visibly moving right away
    setState({ progress: 4, elapsedSeconds: 0 });

    const intervalId = setInterval(() => {
      const elapsedMs = Math.max(0, Date.now() - startedAt);
      const ratio = Math.min(1, elapsedMs / Math.max(1, durationMs));
      // Ease-out curve from 4% -> 95% over the timeout duration
      const eased = 4 + Math.round(91 * (1 - Math.pow(1 - ratio, 1.45)));
      setState({
        progress: Math.min(95, eased),
        elapsedSeconds: Math.min(Math.floor(durationMs / 1000), Math.floor(elapsedMs / 1000)),
      });
    }, 400);

    return () => {
      clearInterval(intervalId);
    };
  }, [isLoading, durationMs]);

  return state;
}

export function formatElapsedSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
