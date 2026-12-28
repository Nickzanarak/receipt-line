import { type FormEvent, useLayoutEffect, useState } from "react";

/**
 * Whether a form says something that is not saved. Pages that were left stay as
 * they were, so a number that nobody saved would look like a saved one.
 * `version` is another one whenever the fields are filled anew, `saved` is what
 * was saved, and `isRefused` tells that the fields hold what could not be saved.
 */
export function useUnsaved(version: string, saved: Record<string, string>, isRefused: boolean) {
  const [changedIn, setChangedIn] = useState<string | null>(null);
  const [leftIn, setLeftIn] = useState<string | null>(null);
  const isUnsaved = isRefused || changedIn === version;
  useLayoutEffect(() => (isUnsaved ? () => setLeftIn(version) : undefined), [isUnsaved, version]);
  return {
    isUnsaved,
    /** They went to another page and came back. */
    cameBack: isUnsaved && leftIn === version,
    onChange: ({ currentTarget }: FormEvent<HTMLFormElement>) => {
      const typed = [...new FormData(currentTarget)];
      const isDifferent = typed.some(([name, value]) => name in saved && saved[name] !== value);
      setChangedIn(isDifferent ? version : null);
    },
  };
}
