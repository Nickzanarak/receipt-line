import { useEffect, useRef } from "react";

/** Brings the first wrong field into view: on a phone it can be far above the button. */
export function useShowProblem(fields: Record<string, string>) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid=true]")?.focus();
  }, [fields]);
  return form;
}
