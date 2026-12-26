import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { jwtVerify, SignJWT } from "jose";
import { createMessaging } from "./messaging";

/**
 * Answers in LINE's place, for tests and for trying the site without a LINE
 * account. As strict as LINE's documentation for LINE Login v2.1 and the
 * Messaging API describes it.
 */
export const STAND_IN_CHANNEL = { channelId: "stand-in", channelSecret: "stand-in-secret" };

const ISSUER = "https://access.line.me";
export const PEOPLE = ["สมชาย ใจดี", "มาลี มีสุข", "John Smith"].map((name, i) => ({
  id: `U${String(i + 1).repeat(32)}`,
  name,
}));
type Person = (typeof PEOPLE)[number];

interface Grant {
  person: Person;
  redirectUri: string;
  nonce?: string;
  challenge: string;
}

const secret = new TextEncoder().encode(STAND_IN_CHANNEL.channelSecret);

/** The proof of who somebody is, as LINE signs it. */
export function idToken(
  person: Person,
  { nonce, channelId = STAND_IN_CHANNEL.channelId, expiresIn = 3600 }: { nonce?: string; channelId?: string; expiresIn?: number } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ name: person.name, ...(nonce ? { nonce } : {}) })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(ISSUER)
    .setSubject(person.id)
    .setAudience(channelId)
    .setIssuedAt(now)
    .setExpirationTime(now + expiresIn)
    .sign(secret);
}

export async function startLine(port: number) {
  const grants = new Map<string, Grant>();
  const messaging = createMessaging(STAND_IN_CHANNEL);

  const routes: Record<string, (q: URLSearchParams, res: ServerResponse, url: URL) => unknown> = {
    "GET /oauth2/v2.1/authorize": (query, res, url) => {
      const redirectUri = query.get("redirect_uri");
      const scopes = (query.get("scope") ?? "").split(" ");
      if (
        query.get("response_type") !== "code" ||
        query.get("client_id") !== STAND_IN_CHANNEL.channelId ||
        !query.get("state") ||
        !redirectUri ||
        !scopes.includes("openid") ||
        // LINE allows a login without this one. Ours must always have it.
        !query.get("code_challenge") ||
        query.get("code_challenge_method") !== "S256"
      ) {
        return json(res, 400, { error: "invalid_request" });
      }
      const back = new URL(redirectUri);
      back.searchParams.set("state", query.get("state")!);
      if (query.has("cancel")) {
        back.searchParams.set("error", "ACCESS_DENIED");
        return res.writeHead(302, { location: back.href }).end();
      }
      const person = PEOPLE[Number(query.get("person") ?? NaN)];
      if (!person) return page(res, url);

      const code = randomBytes(12).toString("hex");
      grants.set(code, {
        person,
        redirectUri,
        nonce: query.get("nonce") ?? undefined,
        challenge: query.get("code_challenge")!,
      });
      back.searchParams.set("code", code);
      return res.writeHead(302, { location: back.href }).end();
    },

    "POST /oauth2/v2.1/token": async (form, res) => {
      const grant = grants.get(form.get("code") ?? "");
      grants.delete(form.get("code") ?? "");
      const challenge = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
      if (
        form.get("client_id") !== STAND_IN_CHANNEL.channelId ||
        form.get("client_secret") !== STAND_IN_CHANNEL.channelSecret
      ) {
        return json(res, 401, { error: "invalid_client" });
      }
      if (
        form.get("grant_type") !== "authorization_code" ||
        !grant ||
        grant.redirectUri !== form.get("redirect_uri") ||
        grant.challenge !== challenge
      ) {
        return json(res, 400, { error: "invalid_grant" });
      }
      return json(res, 200, {
        access_token: randomBytes(12).toString("hex"),
        expires_in: 2_592_000,
        id_token: await idToken(grant.person, { nonce: grant.nonce }),
        refresh_token: randomBytes(12).toString("hex"),
        scope: "openid profile",
        token_type: "Bearer",
      });
    },

    "POST /oauth2/v2.1/verify": async (form, res) => {
      try {
        const { payload } = await jwtVerify(form.get("id_token") ?? "", secret, {
          issuer: ISSUER,
          audience: form.get("client_id") ?? "",
        });
        if (form.has("nonce") && form.get("nonce") !== payload.nonce) throw new Error("nonce");
        return json(res, 200, payload);
      } catch {
        return json(res, 400, { error: "invalid_request", error_description: "Invalid IdToken." });
      }
    },
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname.startsWith("/v2/bot/") || url.pathname === "/oauth2/v3/token") {
      return void (await messaging.answer(req, res, url, await body(req)));
    }
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) return json(res, 404, { error: "not_found" });
    const form = req.method === "POST" ? new URLSearchParams((await body(req)).toString()) : url.searchParams;
    await route(form, res, url);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    messaging,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
}

/** Where LINE would ask for the password, this asks who you want to be. */
function page(res: ServerResponse, url: URL) {
  const link = (label: string, name: string, value: string) => {
    const to = new URL(url);
    to.searchParams.set(name, value);
    const href = (to.pathname + to.search).replaceAll("&", "&amp;").replaceAll('"', "%22");
    return `<p><a href="${href}">${label}</a></p>`;
  };
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html>
<html lang="th"><meta name="viewport" content="width=device-width"><title>LINE จำลอง</title>
<body style="font: 18px/1.6 sans-serif; max-width: 24rem; margin: 3rem auto; padding: 0 1rem">
<h1 style="font-size: 1.4rem">LINE จำลอง (ไม่ใช่ LINE จริง)</h1>
<p>เลือกคนที่จะเข้าสู่ระบบ</p>
${PEOPLE.map(({ name }, i) => link(name, "person", String(i))).join("\n")}
${link("ยกเลิก", "cancel", "1")}
</body></html>`);
}
