"use client";

import Form from "next/form";
import type { ReactNode } from "react";

/** Choosing from a list searches at once. Without JavaScript the button does. */
export function FilterForm({ children }: { children: ReactNode }) {
  return (
    <Form
      action="/app/entries"
      role="search"
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) event.currentTarget.requestSubmit();
      }}
      className="grid grid-cols-2 gap-2 lg:grid-cols-[1fr_13rem_15rem]"
    >
      {children}
    </Form>
  );
}
