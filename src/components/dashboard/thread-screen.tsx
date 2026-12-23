import { ClientMessages } from "@/components/layout/client-messages";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import type { Thread } from "@/lib/messaging/types";

import { MessageThread } from "./message-thread";

/** Une conversation : toute la hauteur de la page, la saisie en bas. */
export function ThreadScreen({ thread, userId }: { thread: Thread; userId: string }) {
  return (
    <div className="flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center pt-4 outline-none">
        <div className="flex w-full max-w-2xl flex-1 flex-col">
          <ClientMessages namespaces={["messaging", "social.report", "social.errors"]}>
            <MessageThread key={thread.conversation.id} initial={thread} userId={userId} />
          </ClientMessages>
        </div>
      </main>
    </div>
  );
}
