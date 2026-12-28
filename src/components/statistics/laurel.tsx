// Couronne de laurier dessinée en quelques octets : deux branches de feuilles en miroir.

const LEAF = "M0 0C3.6-3 3.6-10 0-15C-3.6-10-3.6-3 0 0Z";

// Une branche monte du bas vers le haut, côté gauche : l'angle part du bas du cercle.
const leaves = [28, 52, 76, 100, 124, 148].flatMap((angle) => {
  const radians = (angle * Math.PI) / 180;
  const x = Math.round((50 - 36 * Math.sin(radians)) * 10) / 10;
  const y = Math.round((50 + 36 * Math.cos(radians)) * 10) / 10;
  return [-38, 34].map((tilt) => `translate(${x} ${y}) rotate(${angle - 90 + tilt})`);
});

function Branch({ mirrored }: { mirrored?: boolean }) {
  return (
    <g transform={mirrored ? "translate(100 0) scale(-1 1)" : undefined}>
      <path d="M45 88C24 85 10 66 15 41" fill="none" strokeWidth="2.5" strokeLinecap="round" />
      {leaves.map((transform) => (
        <path key={transform} d={LEAF} transform={transform} strokeWidth="0.75" />
      ))}
    </g>
  );
}

/** Les couleurs viennent de la classe : `fill-*` et `stroke-*`. */
export function Laurel({ className }: { className: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 100 100" className={className}>
      <Branch />
      <Branch mirrored />
    </svg>
  );
}
