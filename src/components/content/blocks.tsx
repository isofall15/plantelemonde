import type { Block } from "@/lib/content/blocks";
import { cn } from "@/lib/utils/cn";

/** Un texte structuré : titres, paragraphes et listes. React échappe tout, aucun HTML n'entre. */
export function Blocks({ blocks, className }: { blocks: readonly Block[]; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-4 text-start break-words", className)}>
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h2 key={index} className="text-h3">
              {block.text}
            </h2>
          );
        }
        if (block.type === "list") {
          return (
            <ul key={index} className="list-disc ps-6 text-body">
              {block.items.map((item, position) => (
                <li key={position}>{item}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index} className="text-body">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
