"use client";

import { Ban, Check, UserCheck, UserMinus, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useRouter } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/security/action-handler";
import { REASON_MAX_LENGTH, type AssignableRole } from "@/lib/validations/admin";
import {
  grantRoleAction,
  reactivateAccountAction,
  revokeRoleAction,
  suspendAccountAction,
} from "@/services/admin/actions";
import type { AccountDetails } from "@/services/admin/accounts";

import { ConfirmDialog, thrownCodeOf } from "./confirm-dialog";

type Change =
  | { kind: "suspend" }
  | { kind: "reactivate" }
  | { kind: "grant"; role: AssignableRole }
  | { kind: "revoke"; role: AssignableRole };

const notices = { suspend: "status.suspended", reactivate: "status.reactivated", grant: "roles.granted", revoke: "roles.revoked" } as const;

function send(id: string, change: Change, self: boolean, reason: string): Promise<ActionResult<null>> {
  switch (change.kind) {
    case "suspend":
      return suspendAccountAction({ id, reason });
    case "reactivate":
      return reactivateAccountAction({ id, reason });
    case "grant":
      return grantRoleAction({ id, role: change.role });
    case "revoke":
      return revokeRoleAction({ id, role: change.role, ...(self ? { confirm_self: true } : {}) });
  }
}

type AccountControlsProps = {
  account: Pick<AccountDetails, "id" | "status" | "roles" | "self" | "canChangeStatus" | "manageableRoles">;
};

/** L'état et les rôles d'un compte, avec ce que la personne qui regarde peut y changer. */
export function AccountControls({ account }: AccountControlsProps) {
  const t = useTranslations("admin.account");
  const common = useTranslations("admin.accounts.status");
  const router = useRouter();
  const [change, setChange] = useState<Change | null>(null);
  const [done, setDone] = useState<Change["kind"] | null>(null);
  const [lastSuperadmin, setLastSuperadmin] = useState(false);

  function open(next: Change) {
    setDone(null);
    setLastSuperadmin(false);
    setChange(next);
  }

  async function submit(current: Change, reason: string): Promise<string | null> {
    let code: string | null;
    try {
      const result = await send(account.id, current, account.self, reason);
      code = result.ok ? null : result.error.code;
    } catch (error) {
      return thrownCodeOf(error);
    }

    if (code === "UNAUTHENTICATED") {
      router.replace("/connexion");
      return null;
    }
    if (code === "CONFLICT" && current.kind === "revoke" && current.role === "superadmin") {
      setChange(null);
      setLastSuperadmin(true);
      return null;
    }
    if (code !== null) return code;

    setChange(null);
    setDone(current.kind);
    // Qui vient de se retirer un rôle n'a peut-être plus le droit de voir cette page.
    if (current.kind === "revoke" && account.self) router.replace("/dashboard");
    else router.refresh();
    return null;
  }

  const suspended = account.status === "suspended";

  return (
    <>
      {done && <Alert variant="success" title={t(notices[done])} />}
      {lastSuperadmin && <Alert variant="error" title={t("roles.lastSuperadmin")} />}

      <section aria-labelledby="etat" className="flex flex-col gap-3">
        <h2 id="etat" className="text-h3">
          {t("status.title")}
        </h2>
        <Card className="flex flex-col items-start gap-3 p-4">
          <Badge variant={suspended ? "error" : "success"} icon={suspended ? Ban : Check}>
            {common(account.status)}
          </Badge>
          {!account.canChangeStatus ? (
            <p className="text-body text-gray">{t("status.locked")}</p>
          ) : suspended ? (
            <Button variant="secondary" size="lg" icon={UserCheck} onClick={() => open({ kind: "reactivate" })} className="px-4">
              {t("status.reactivate")}
            </Button>
          ) : (
            <Button variant="destructive" size="lg" icon={Ban} onClick={() => open({ kind: "suspend" })} className="px-4">
              {t("status.suspend")}
            </Button>
          )}
        </Card>
      </section>

      <section aria-labelledby="roles" className="flex flex-col gap-3">
        <h2 id="roles" className="text-h3">
          {t("roles.title")}
        </h2>
        <ul className="flex flex-wrap gap-2" data-roles>
          {account.roles.map((role) => (
            <li key={role}>
              <Badge variant="info" icon={Check}>
                {t(`roles.names.${role}`)}
              </Badge>
            </li>
          ))}
        </ul>
        {account.manageableRoles.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {account.manageableRoles.map((role) => {
              const held = account.roles.includes(role);
              return (
                <li key={role}>
                  <Card className="flex flex-col gap-3 p-4" data-role={role}>
                    <div className="flex flex-col gap-1">
                      <span className="text-button">{t(`roles.names.${role}`)}</span>
                      <span className="text-caption text-gray">{t(`roles.can.${role}`)}</span>
                    </div>
                    <Button
                      variant={held ? "destructive" : "secondary"}
                      icon={held ? UserMinus : UserPlus}
                      onClick={() => open({ kind: held ? "revoke" : "grant", role })}
                      className="self-start px-4"
                    >
                      {t(held ? "roles.revoke" : "roles.grant")}
                    </Button>
                  </Card>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-body text-gray">{t("roles.locked")}</p>
        )}
      </section>

      {change?.kind === "suspend" && (
        <ConfirmDialog
          title={t("status.suspendTitle")}
          description={t("status.suspendDescription")}
          submitLabel={t("status.suspendSubmit")}
          icon={Ban}
          destructive
          field={{ label: t("status.reasonLabel"), maxLength: REASON_MAX_LENGTH, required: true }}
          onSubmit={(reason) => submit(change, reason)}
          onClose={() => setChange(null)}
        />
      )}
      {change?.kind === "reactivate" && (
        <ConfirmDialog
          title={t("status.reactivateTitle")}
          description={t("status.reactivateDescription")}
          submitLabel={t("status.reactivateSubmit")}
          icon={UserCheck}
          field={{ label: t("status.reasonLabel"), maxLength: REASON_MAX_LENGTH, required: true }}
          onSubmit={(reason) => submit(change, reason)}
          onClose={() => setChange(null)}
        />
      )}
      {(change?.kind === "grant" || change?.kind === "revoke") && (
        <ConfirmDialog
          title={t(change.kind === "grant" ? "roles.grantTitle" : "roles.revokeTitle", { role: t(`roles.names.${change.role}`) })}
          description={t(`roles.can.${change.role}`)}
          submitLabel={t("roles.confirm")}
          icon={change.kind === "grant" ? UserPlus : UserMinus}
          destructive={change.kind === "revoke"}
          confirmation={change.kind === "revoke" && account.self ? t("roles.revokeSelf") : undefined}
          onSubmit={(reason) => submit(change, reason)}
          onClose={() => setChange(null)}
        />
      )}
    </>
  );
}
