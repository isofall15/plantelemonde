"use client";

import { unstable_isUnrecognizedActionError as isUnknownAction } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { ActionResult } from "@/lib/security/action-handler";
import type { ErrorCode } from "@/lib/security/errors";

/**
 * Ce qui a empêché l'envoi d'aboutir. `network` : la requête n'a pas reçu de réponse.
 * `outdated` : le site a été mis à jour depuis que la page est ouverte, et le serveur ne connaît
 * plus l'action demandée ; réessayer ne sert à rien, il faut recharger.
 */
export type Failure = { code: ErrorCode | "network" | "outdated"; retryAfterSeconds?: number | undefined };

type Data = { redirectTo: string } | null;

/**
 * Envoi d'un formulaire vers une action serveur : une requête à la fois, une panne de réseau
 * traitée comme les autres échecs, et la navigation vers `redirectTo` en cas de succès.
 */
export function useSubmission() {
  const [failure, setFailure] = useState<Failure | null>(null);
  const [leaving, setLeaving] = useState(false);
  const running = useRef(false);

  // Retour par le bouton « précédent » : le navigateur peut rendre la page telle qu'on l'a
  // quittée, formulaire bloqué compris.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      running.current = false;
      setLeaving(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  /** Rend `true` si l'action a réussi. */
  async function submit<T extends Data>(
    call: () => Promise<ActionResult<T>>,
    onFailure?: (failure: Failure) => void,
  ): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setFailure(null);

    let outcome: Failure;
    try {
      const result = await call();
      if (result.ok) {
        if (result.data?.redirectTo) {
          // Le formulaire reste bloqué jusqu'à ce que la page suivante s'affiche.
          setLeaving(true);
          // Chargement complet : l'en-tête et les pages privées repartent avec les nouveaux cookies.
          window.location.assign(result.data.redirectTo);
        } else {
          running.current = false;
        }
        return true;
      }
      outcome = result.error;
    } catch (error) {
      outcome = { code: isUnknownAction(error) ? "outdated" : "network" };
    }

    running.current = false;
    setFailure(outcome);
    onFailure?.(outcome);
    return false;
  }

  return { failure, leaving, submit, fail: setFailure };
}
