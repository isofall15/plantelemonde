// La cloche : temps réel quand il est là, relecture espacée sinon, plus rare en économie de données.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { socialLimits } from "@/constants/social";
import { useNotificationFeed } from "@/hooks/use-notification-feed";
import { NOTIFICATIONS_CHANGED } from "@/lib/social/notification-kinds";
import type { RealtimeLike } from "@/lib/social/realtime";

const saver = vi.hoisted(() => ({ on: false }));
vi.mock("@/hooks/use-data-saver", () => ({ useDataSaver: () => [saver.on, () => {}] }));

const channel = "notifications:secret";
let unread = 0;
const request = vi.fn(async () => Response.json({ data: { unread, channel } }));

function fakeRealtime() {
  const state = { signal: () => {}, status: (() => {}) as (status: string) => void, joined: [] as string[], left: 0 };
  const client: RealtimeLike = {
    channel: (name) => {
      state.joined.push(name);
      const self = {
        on: (_type: string, _filter: object, callback: () => void) => {
          state.signal = callback;
          return self;
        },
        subscribe: (callback: (status: string) => void) => {
          state.status = callback;
        },
      };
      return self;
    },
    removeChannel: () => {
      state.left += 1;
    },
  };
  return { state, connect: vi.fn(async () => client) };
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request);
  request.mockClear();
  unread = 0;
  saver.on = false;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useNotificationFeed", () => {
  it("se branche sur le canal de la personne, relit à chaque signal et n'interroge plus à intervalles", async () => {
    const { state, connect } = fakeRealtime();
    const { result, unmount } = renderHook(() => useNotificationFeed(connect));
    await pass(0);
    expect(state.joined).toEqual([channel]);

    await act(async () => state.status("SUBSCRIBED"));
    unread = 3;
    await act(async () => state.signal());
    await pass(0);
    expect(result.current).toBe(3);

    const calls = request.mock.calls.length;
    await pass(socialLimits.pollMs * 3);
    expect(request).toHaveBeenCalledTimes(calls);

    unmount();
    expect(state.left).toBe(1);
  });

  it("reprend la relecture espacée quand le temps réel tombe ou ne se charge pas", async () => {
    const { state, connect } = fakeRealtime();
    renderHook(() => useNotificationFeed(connect));
    await pass(0);
    await act(async () => state.status("SUBSCRIBED"));
    await act(async () => state.status("CHANNEL_ERROR"));
    request.mockClear();
    await pass(socialLimits.pollMs);
    expect(request).toHaveBeenCalledTimes(1);

    request.mockClear();
    const broken = vi.fn(async (): Promise<RealtimeLike> => Promise.reject(new Error("module absent")));
    const { result } = renderHook(() => useNotificationFeed(broken));
    unread = 1;
    await pass(socialLimits.pollMs);
    expect(result.current).toBe(1);
  });

  it("en économie de données, ne charge pas le temps réel et relit bien moins souvent", async () => {
    saver.on = true;
    const { connect } = fakeRealtime();
    renderHook(() => useNotificationFeed(connect));
    await pass(0);
    expect(connect).not.toHaveBeenCalled();

    request.mockClear();
    await pass(socialLimits.pollMs);
    expect(request).not.toHaveBeenCalled();
    await pass(socialLimits.saverPollMs - socialLimits.pollMs);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("ne relit rien pour un onglet caché", async () => {
    saver.on = true;
    renderHook(() => useNotificationFeed());
    await pass(0);
    request.mockClear();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await pass(socialLimits.saverPollMs * 2);
    expect(request).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("relit son compte quand des nouvelles sont marquées comme lues", async () => {
    saver.on = true;
    unread = 4;
    const { result } = renderHook(() => useNotificationFeed());
    await pass(0);
    expect(result.current).toBe(4);
    unread = 0;
    await act(async () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED)));
    await pass(0);
    expect(result.current).toBe(0);
  });

  it("garde le dernier compte connu quand la lecture échoue", async () => {
    saver.on = true;
    unread = 2;
    const { result } = renderHook(() => useNotificationFeed());
    await pass(0);
    request.mockRejectedValueOnce(new TypeError("réseau"));
    await pass(socialLimits.saverPollMs);
    expect(result.current).toBe(2);
  });
});
