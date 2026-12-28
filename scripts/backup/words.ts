const WHAT = ["copy", "check", "restore", "restore-pictures"] as const;

/**
 * What was typed behind `npm run backup --`. Only plain words: on its way through
 * PowerShell, npm keeps everything that begins with "--" to itself, and "restore
 * --from an-older-one" would bring back the newest copy.
 */
export function wanted(words: string[]): { what: (typeof WHAT)[number]; from?: string } {
  const [first, name, ...more] = words;
  const what = WHAT.find((known) => known === first);
  if (!what) throw new Error(`Say what to do: ${WHAT.join(", ")}`);
  const unknown = [name, ...more].find((word, i) => word !== undefined && (i > 0 || what !== "restore" || word.startsWith("-")));
  if (unknown !== undefined) throw new Error(`"${unknown}" is not understood. An older copy is named like this: restore database/<name>`);
  if (name === undefined) return { what };
  return { what, from: name.startsWith("database/") ? name : `database/${name}` };
}
