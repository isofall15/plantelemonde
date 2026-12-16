// Position du téléphone : une réponse dans tous les cas, y compris quand le navigateur se tait.
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentPosition } from "@/lib/geolocation/browser-position";

type Get = Geolocation["getCurrentPosition"];

const at = (latitude: number, longitude: number, accuracy: number): Get => (success) =>
  success({ coords: { latitude, longitude, accuracy } } as GeolocationPosition);
const failing = (code: number): Get => (_success, error) => error?.({ code } as GeolocationPositionError);

afterEach(() => {
  vi.useRealTimers();
});

describe("currentPosition", () => {
  it("rend le point arrondi et sa précision en mètres", async () => {
    const result = await currentPosition({ getCurrentPosition: at(12.923456789, -16.743219876, 11.6) });

    expect(result).toEqual({ ok: true, latitude: 12.923457, longitude: -16.74322, accuracy: 12 });
  });

  it.each([
    [250_000.4, 100_000],
    [-1, 0],
  ])("borne une précision de %d m à %d", async (measured, kept) => {
    expect(await currentPosition({ getCurrentPosition: at(0, 0, measured) })).toMatchObject({ accuracy: kept });
  });

  it.each([
    [1, "denied"],
    [2, "unavailable"],
    [3, "timeout"],
  ])("code %d : « %s »", async (code, reason) => {
    expect(await currentPosition({ getCurrentPosition: failing(code) })).toEqual({ ok: false, reason });
  });

  it("navigateur sans géolocalisation : « unavailable »", async () => {
    // jsdom n'en a pas.
    expect(await currentPosition()).toEqual({ ok: false, reason: "unavailable" });
  });

  it("demande une mesure fraîche et précise, avec un délai", async () => {
    const get = vi.fn<Get>(at(0, 0, 5));

    await currentPosition({ getCurrentPosition: get });

    expect(get.mock.calls[0]![2]).toEqual({ enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 });
  });

  it("navigateur qui ne répond jamais : « timeout »", async () => {
    vi.useFakeTimers();

    const result = currentPosition({ getCurrentPosition: () => {} });
    await vi.advanceTimersByTimeAsync(35_000);

    expect(await result).toEqual({ ok: false, reason: "timeout" });
  });
});
