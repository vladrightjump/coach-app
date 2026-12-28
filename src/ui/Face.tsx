const TINTS = ['warm_up', 'strength', 'engine', 'easy'];
const tint = (name: string) => TINTS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % 4];

/** The first letter of a name on a color that stays with the name. */
export const Face = ({ name, className = tint(name) }: { name: string; className?: string }) => (
  <span className={`face ${className}`} aria-hidden="true">{[...name][0]?.toUpperCase()}</span>
);
