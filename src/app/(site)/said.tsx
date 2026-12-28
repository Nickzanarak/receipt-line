/** What somebody types in the chat. */
export const Said = ({ children }: { children: string }) => (
  <span className="inline-block rounded-2xl rounded-br-sm bg-brand px-4 py-2 font-semibold text-white">{children}</span>
);
