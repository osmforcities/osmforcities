const INTERACTION_SIGNALS = [
  "pointermove",
  "scroll",
  "touchstart",
  "keydown",
] as const;

export function createFirstInteractionGate(target: EventTarget) {
  const firstInteraction = new Promise<void>((resolve) => {
    const listeners = new AbortController();
    const release = () => {
      listeners.abort();
      resolve();
    };
    for (const signal of INTERACTION_SIGNALS) {
      target.addEventListener(signal, release, {
        capture: true,
        passive: true,
        signal: listeners.signal,
      });
    }
  });

  return function holdUntilFirstInteraction<T>(payload: T): Promise<T> {
    return firstInteraction.then(() => payload);
  };
}
