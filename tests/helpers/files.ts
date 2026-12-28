import type { BillFiles } from "@/storage/bill-files";

/** A storage in memory. */
export function memoryFiles(): BillFiles & { stored: Map<string, Uint8Array> } {
  const stored = new Map<string, Uint8Array>();
  return {
    stored,
    put: async (path, bytes) => void stored.set(path, bytes),
    get: async (path) => stored.get(path) ?? null,
    remove: async (paths) => paths.forEach((path) => stored.delete(path)),
    list: async (folder) => [...stored.keys()].filter((path) => path.startsWith(`${folder}/`)),
    link: async (path, seconds) => `https://storage.example/${path}?for=${seconds}`,
    uploadLink: async (path) => `https://storage.example/upload/${path}`,
  };
}
