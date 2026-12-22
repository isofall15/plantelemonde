// Les nouvelles de « Mon espace » quand « Marquer comme lu » n'aboutit pas.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationList } from "@/components/dashboard/notification-list";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const actions = vi.hoisted(() => ({ markAllNotificationsReadAction: vi.fn(), markNotificationReadAction: vi.fn() }));
vi.mock("@/services/dashboard/actions", () => actions);
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));

const t = messages.fr.dashboard;
const item = { id: "n1", kind: "approved", read: false, plantationId: null, date: "22 décembre" } as const;

beforeEach(() => vi.clearAllMocks());

async function markAll() {
  const user = userEvent.setup();
  renderWithIntl(<NotificationList items={[item]} unread={1} />);
  await user.click(screen.getByRole("button", { name: t.notifications.markAllRead }));
}

describe("nouvelles de mes arbres", () => {
  it("dit que cela n'a pas marché quand le réseau manque", async () => {
    actions.markAllNotificationsReadAction.mockRejectedValue(new TypeError("réseau"));
    await markAll();

    expect(await screen.findByRole("alert")).toHaveTextContent(t.failed);
  });

  it("après une mise à jour du site, propose de recharger la page", async () => {
    actions.markAllNotificationsReadAction.mockRejectedValue(new UnrecognizedActionError("Server Action was not found"));
    await markAll();

    expect(await screen.findByText(t.outdated)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.reload })).toBeInTheDocument();
  });
});
