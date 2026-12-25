import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

// A database for development on this computer: no Docker, no account, made-up
// data only. Delete the folder to start over.
const FOLDER = "private/dev-db";
const HOST = "127.0.0.1";
const PORT = 54329;

async function main() {
  // Two programs writing to the same folder would ruin it.
  if (!(await isFree(PORT))) {
    console.error(`พอร์ต ${PORT} ถูกใช้อยู่ ฐานข้อมูลอาจเปิดไว้แล้วในหน้าต่างอื่น`);
    process.exit(1);
  }

  await mkdir(FOLDER, { recursive: true });
  const client = await PGlite.create(FOLDER);
  await migrate(drizzle(client), { migrationsFolder: "src/db/migrations" });

  const server = new PGLiteSocketServer({ db: client, host: HOST, port: PORT, maxConnections: 20 });
  await server.start();
  console.log(`ฐานข้อมูลพร้อมใช้ที่ postgres://postgres@${HOST}:${PORT}/postgres (กด Ctrl+C เพื่อปิด)`);

  const stop = async () => {
    await server.stop();
    await client.close();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, HOST, () => probe.close(() => resolve(true)));
  });
}

void main();
