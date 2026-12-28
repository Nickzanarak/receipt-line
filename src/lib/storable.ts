/** Text that Postgres takes: without the character NUL and without halves of characters. */
export const storable = (text: string) => text.replaceAll("\0", "").toWellFormed();
