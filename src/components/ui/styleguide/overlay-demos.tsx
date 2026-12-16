"use client";

import { useState } from "react";

import { Button } from "../button";
import { Modal } from "../modal";
import { Toast } from "../toast";

export function OverlayDemos() {
  const [modalOpen, setModalOpen] = useState(false);
  const [toastOpen, setToastOpen] = useState(false);

  return (
    <div className="flex flex-wrap gap-4">
      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Confirmer la plantation"
        description="Votre arbre sera visible sur la carte après vérification."
        closeLabel="Fermer"
        trigger={<Button variant="secondary">Ouvrir la modale</Button>}
      >
        <div className="flex flex-wrap justify-end gap-4">
          <Button variant="ghost" onClick={() => setModalOpen(false)}>
            Annuler
          </Button>
          <Button onClick={() => setModalOpen(false)}>Confirmer</Button>
        </div>
      </Modal>

      <Button variant="secondary" onClick={() => setToastOpen(true)}>
        Afficher le message
      </Button>
      <Toast
        open={toastOpen}
        onClose={() => setToastOpen(false)}
        variant="success"
        closeLabel="Fermer le message"
      >
        Votre arbre a bien été enregistré.
      </Toast>
    </div>
  );
}
