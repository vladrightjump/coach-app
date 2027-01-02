/** The first letters of the first two words: "Ana's coaching" is AC. A name without any letter gives its first sign. */
export function letters(name: string): string {
  const firsts = name.trim().split(/\s+/).flatMap((word) => word.match(/[\p{L}\p{N}]/u) ?? []).slice(0, 2);
  return (firsts.join('') || [...name.trim()].slice(0, 1).join('')).toLocaleUpperCase();
}
