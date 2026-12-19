import { serializeStructuredData } from "@/lib/seo/structured-data";

/** Des données structurées dans la page : invisibles, et que le navigateur n'exécute pas. */
export function JsonLd({ data }: { data: object }) {
  // React échapperait le JSON en entités HTML : serializeStructuredData le rend sûr autrement.
  // eslint-disable-next-line react/no-danger
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(data) }} />;
}
