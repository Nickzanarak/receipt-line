import type { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/** Lets programs connect to an embedded database as if it were a Postgres server. */
export async function serve(client: PGlite, port: number) {
  keepQueriesWhole(client);
  const server = new PGLiteSocketServer({ db: client, host: "127.0.0.1", port, maxConnections: 20 });
  await server.start();
  return { address: server.getServerConn(), stop: () => server.stop() };
}

// Parse, Bind, Describe, Execute, Close and Flush. The last message is a Sync.
const PARTS_OF_A_QUERY = new Set("PBDECH");

/**
 * A query arrives as several messages. All connections share one session, and
 * outside of a transaction the server would let another connection in between
 * them, which then replaces the query. So we call an unfinished query a
 * transaction: that makes the others wait.
 */
function keepQueriesWhole(client: PGlite) {
  const run = client.execProtocolRawStream.bind(client);
  const inTransaction = client.isInTransaction.bind(client);
  let unfinished = false;
  client.execProtocolRawStream = (message, options) => {
    unfinished = PARTS_OF_A_QUERY.has(String.fromCharCode(message[0]));
    return run(message, options);
  };
  client.isInTransaction = () => unfinished || inTransaction();
}
