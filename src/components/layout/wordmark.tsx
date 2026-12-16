import { SITE_NAME_PARTS } from "@/constants/site";

// Le nom en un seul mot, avec « le » en vert comme sur le logo officiel.
export function Wordmark() {
  const [start, middle, end] = SITE_NAME_PARTS;

  return (
    <>
      {start}
      <span className="text-primary">{middle}</span>
      {end}
    </>
  );
}
