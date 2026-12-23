// Quand relire la messagerie : au signal, au retour du réseau ou sur la page, et à intervalles quand
// le temps réel n'est pas branché — plus espacés en économie de données.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messagingLimits } from "@/constants/messaging";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { announceMessages, realtimeStatus } from "@/lib/messaging/signals";

const saver = vi.hoisted(() => ({ on: false }));
vi.mock("@/hooks/use-data-saver", () => ({ useDataSaver: () => [saver.on, () => {}] }));

const refresh = vi.fn();
const pass = (milliseconds: number) => act(async () => vi.advanceTimersByTime(milliseconds));

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
  saver.on = false;
  realtimeStatus.set(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useLiveRefresh", () => {
  it("relit à intervalles sans temps réel, et s'arrête à la sortie de la page", async () => {
    const view = renderHook(() => useLiveRefresh(refresh));
    await pass(messagingLimits.pollMs - 1);
    expect(refresh).not.toHaveBeenCalled();
    await pass(1);
    expect(refresh).toHaveBeenCalledOnce();
    view.unmount();
    await pass(messagingLimits.pollMs * 2);
    announceMessages();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("espace les relectures en économie de données", async () => {
    saver.on = true;
    renderHook(() => useLiveRefresh(refresh));
    await pass(messagingLimits.saverPollMs - 1);
    expect(refresh).not.toHaveBeenCalled();
    await pass(1);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("n'interroge ni un onglet que personne ne regarde, ni sans réseau", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    renderHook(() => useLiveRefresh(refresh));
    await pass(messagingLimits.pollMs);
    visibility.mockReturnValue("visible");
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await pass(messagingLimits.pollMs);
    expect(refresh).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    await pass(messagingLimits.pollMs);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("avec le temps réel, ne relit qu'au branchement et aux signaux", async () => {
    realtimeStatus.set(true);
    renderHook(() => useLiveRefresh(refresh));
    expect(refresh).toHaveBeenCalledOnce();
    await pass(messagingLimits.saverPollMs * 3);
    expect(refresh).toHaveBeenCalledOnce();

    await act(async () => {
      announceMessages();
      window.dispatchEvent(new Event("online"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refresh).toHaveBeenCalledTimes(4);
  });
});
