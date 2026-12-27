import { z } from "zod";
import { openSigned } from "@/auth/signed";
import { mediaTypeOf } from "@/bill/prepare-file";
import { isLocal } from "@/lib/env";
import { billFiles, type LocalFile } from "@/storage/bill-files";

// Stands in for the addresses of the storage while developing on this computer.

const Schema = z.object({ path: z.string(), may: z.enum(["read", "write"]) });
type Context = { params: Promise<{ token: string }> };
const notFound = () => new Response(null, { status: 404 });

async function pathFor(may: LocalFile["may"], { params }: Context): Promise<string | null> {
  if (!isLocal(process.env)) return null;
  const file = await openSigned("local-file", (await params).token, Schema);
  return file?.may === may ? file.path : null;
}

export async function GET(_: Request, context: Context) {
  const path = await pathFor("read", context);
  const bytes = path && (await billFiles().get(path));
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": mediaTypeOf(bytes) ?? "application/octet-stream" },
  });
}

export async function PUT(request: Request, context: Context) {
  const path = await pathFor("write", context);
  if (!path) return notFound();
  await billFiles().put(path, new Uint8Array(await request.arrayBuffer()), "");
  return new Response(null, { status: 200 });
}
