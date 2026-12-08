import { describe, it, expect, vi } from "vitest";
import { createFirstInteractionGate } from "../first-interaction-gate";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createFirstInteractionGate", () => {
  it("holds payloads until the first interaction", async () => {
    const target = new EventTarget();
    const hold = createFirstInteractionGate(target);
    const sent = vi.fn();

    hold({ url: "/a" }).then(sent);
    hold({ url: "/b", name: "view" }).then(sent);
    await flush();

    expect(sent).not.toHaveBeenCalled();
  });

  it.each(["pointermove", "scroll", "touchstart", "keydown"])(
    "releases held payloads in order on %s",
    async (signal) => {
      const target = new EventTarget();
      const hold = createFirstInteractionGate(target);
      const sent = vi.fn();

      hold({ url: "/a" }).then(sent);
      hold({ url: "/b", name: "view" }).then(sent);
      target.dispatchEvent(new Event(signal));
      await flush();

      expect(sent.mock.calls).toEqual([
        [{ url: "/a" }],
        [{ url: "/b", name: "view" }],
      ]);
    },
  );

  it("ignores events that are not interaction signals", async () => {
    const target = new EventTarget();
    const hold = createFirstInteractionGate(target);
    const sent = vi.fn();

    hold({ url: "/a" }).then(sent);
    target.dispatchEvent(new Event("load"));
    target.dispatchEvent(new Event("resize"));
    await flush();

    expect(sent).not.toHaveBeenCalled();
  });

  it("releases once and removes its listeners", async () => {
    const target = new EventTarget();
    const add = vi.spyOn(target, "addEventListener");
    const hold = createFirstInteractionGate(target);
    const sent = vi.fn();
    const listenerSignals = add.mock.calls.map(
      ([, , options]) => (options as AddEventListenerOptions).signal,
    );

    hold({ url: "/a" }).then(sent);
    expect(listenerSignals.some((signal) => signal?.aborted)).toBe(false);
    target.dispatchEvent(new Event("pointermove"));
    target.dispatchEvent(new Event("keydown"));
    await flush();

    expect(sent).toHaveBeenCalledTimes(1);
    expect(listenerSignals).toHaveLength(4);
    expect(listenerSignals.every((signal) => signal?.aborted)).toBe(true);
  });

  it("passes payloads through immediately after release", async () => {
    const target = new EventTarget();
    const hold = createFirstInteractionGate(target);
    target.dispatchEvent(new Event("scroll"));

    await expect(hold({ url: "/second" })).resolves.toEqual({
      url: "/second",
    });
  });
});
