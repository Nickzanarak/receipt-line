import { createHash, createHmac, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

/** Something a person does in the chat. */
export type Doing =
  | { type: "text"; text: string; replyTo?: string }
  | { type: "image" | "file"; bytes: Uint8Array }
  | { type: "sticker" }
  | { type: "button"; data: string }
  | { type: "follow" }
  | { type: "unsend"; messageId: string };

export interface SentMessage {
  id: string;
  to: string;
  via: "reply" | "push";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  message: any;
}

const MAX_BUBBLE_BYTES = 30_000;

/**
 * LINE's Messaging API for one-to-one chats, as its reference describes it:
 * reply tokens work once, a push with a used key is not sent twice.
 */
export function createMessaging(channel: { channelId: string; channelSecret: string }) {
  const tokens = new Set<string>();
  const replyTokens = new Map<string, string>();
  const files = new Map<string, Uint8Array>();
  const richMenus = new Map<string, { menu: unknown; image?: Buffer }>();
  let count = 0;
  const nextId = () => `4${String(Date.now()).slice(-9)}${String(++count).padStart(6, "0")}`;

  const state = {
    sent: [] as SentMessage[],
    /** What was pushed under each retry key. LINE forgets them after a day. */
    pushed: new Map<string, unknown>(),
    loading: [] as string[],
    /** Set to answer the next calls with these statuses instead. */
    failures: [] as number[],
    quotaUsedUp: false,
    tokensIssued: 0,
    richMenus,
    defaultMenu: null as string | null,
    calls: [] as string[],
    webhook: null as string | null,
    /** The switch "Use webhook" in the console. */
    webhookActive: true,
    /** What our site would answer to LINE's test. */
    webhookAnswers: 200,
  };

  /** What LINE would post to our webhook for this. */
  function event(sender: string, doing: Doing, { at = Date.now() } = {}) {
    const replyToken = randomBytes(16).toString("hex");
    const base = {
      mode: "active",
      timestamp: at,
      source: { type: "user", userId: sender },
      webhookEventId: `01${randomBytes(12).toString("hex").toUpperCase()}`,
      deliveryContext: { isRedelivery: false },
    };
    if (doing.type === "unsend") {
      files.delete(doing.messageId);
      return { ...base, type: "unsend", unsend: { messageId: doing.messageId } };
    }
    replyTokens.set(replyToken, sender);
    if (doing.type === "follow") return { ...base, replyToken, type: "follow", follow: { isUnblocked: false } };
    if (doing.type === "button") {
      return { ...base, replyToken, type: "postback", postback: { data: doing.data } };
    }
    const id = nextId();
    if ("bytes" in doing) files.set(id, doing.bytes);
    const message = {
      id,
      type: doing.type,
      ...(doing.type === "text" ? { text: doing.text, quoteToken: "q" } : {}),
      ...(doing.type === "text" && doing.replyTo ? { quotedMessageId: doing.replyTo } : {}),
      ...(doing.type === "file" ? { fileName: "bill.pdf", fileSize: doing.bytes.byteLength } : {}),
    };
    return { ...base, replyToken, type: "message", message };
  }

  /** The delivery and its signature. */
  function delivery(...events: unknown[]) {
    const body = JSON.stringify({ destination: "Ubot", events });
    const signature = createHmac("sha256", channel.channelSecret).update(body).digest("base64");
    return { method: "POST", body, headers: { "x-line-signature": signature } };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function problemWith(messages: any): string | null {
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 5) return "Size must be between 1 and 5";
    for (const message of messages) {
      if (message.type === "text" && !(message.text?.length >= 1 && message.text.length <= 5000)) return "text";
      if (message.type === "flex") {
        if (!(message.altText?.length >= 1 && message.altText.length <= 1500)) return "altText";
        if (Buffer.byteLength(JSON.stringify(message.contents)) > MAX_BUBBLE_BYTES) return "too large";
        const bad = JSON.stringify(message.contents, (key, value) => {
          if (key === "text" && value === "") throw new Error("empty text");
          return value;
        });
        if (!bad) return "contents";
      }
    }
    return null;
  }
  const send = (to: string, via: SentMessage["via"], messages: unknown[]) => ({
    sentMessages: messages.map((message) => {
      const id = nextId();
      state.sent.push({ id, to, via, message });
      return { id, quoteToken: "q" };
    }),
  });

  async function answer(req: IncomingMessage, res: ServerResponse, url: URL, body: Buffer) {
    const path = `${req.method} ${url.pathname}`;
    const json = (status: number, value: unknown) =>
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));

    if (path === "POST /oauth2/v3/token") {
      const form = new URLSearchParams(body.toString());
      if (form.get("client_id") !== channel.channelId || form.get("client_secret") !== channel.channelSecret) {
        return json(400, { error: "invalid_client" });
      }
      const token = randomBytes(12).toString("hex");
      tokens.add(token);
      state.tokensIssued++;
      return json(200, { token_type: "Bearer", access_token: token, expires_in: 900 });
    }

    state.calls.push(path);
    if (!tokens.has((req.headers.authorization ?? "").replace("Bearer ", ""))) {
      return json(401, { message: "Authentication failed due to the following reason: invalid token" });
    }
    const failure = state.failures.shift();
    if (failure) return json(failure, { message: "Internal error" });

    const content = /^GET \/v2\/bot\/message\/([^/]+)\/content$/.exec(path);
    if (content) {
      const bytes = files.get(content[1]);
      if (!bytes) return json(410, { message: "The content is gone" });
      return res.writeHead(200, { "content-type": "application/octet-stream" }).end(bytes);
    }
    const image = /^POST \/v2\/bot\/richmenu\/([^/]+)\/content$/.exec(path);
    if (image) {
      const menu = richMenus.get(image[1]);
      if (!menu) return json(404, { message: "Not found" });
      menu.image = body;
      return json(200, {});
    }
    const standard = /^POST \/v2\/bot\/user\/all\/richmenu\/([^/]+)$/.exec(path);
    if (standard) {
      if (!richMenus.get(standard[1])?.image) return json(400, { message: "must upload richmenu image before applying it to user" });
      state.defaultMenu = standard[1];
      return json(200, {});
    }
    const removed = /^DELETE \/v2\/bot\/richmenu\/([^/]+)$/.exec(path);
    if (removed) return json(richMenus.delete(removed[1]) ? 200 : 404, {});
    if (path === "GET /v2/bot/richmenu/list") {
      return json(200, { richmenus: [...richMenus].map(([richMenuId, { menu }]) => ({ richMenuId, ...(menu as object) })) });
    }

    const input = body.length > 0 ? JSON.parse(body.toString()) : {};
    switch (path) {
      case "POST /v2/bot/richmenu": {
        const richMenuId = `richmenu-${randomBytes(8).toString("hex")}`;
        richMenus.set(richMenuId, { menu: input });
        return json(200, { richMenuId });
      }
      case "PUT /v2/bot/channel/webhook/endpoint":
        state.webhook = input.endpoint;
        return json(200, {});
      case "GET /v2/bot/channel/webhook/endpoint":
        if (!state.webhook) return json(404, { message: "Webhook endpoint not found" });
        return json(200, { endpoint: state.webhook, active: state.webhookActive });
      case "POST /v2/bot/channel/webhook/test":
        return json(200, { success: state.webhookAnswers === 200, statusCode: state.webhookAnswers });
      case "POST /v2/bot/message/validate/reply": {
        const problem = problemWith(input.messages);
        return problem ? json(400, { message: problem }) : json(200, {});
      }
      case "POST /v2/bot/chat/loading/start":
        if (input.loadingSeconds % 5 !== 0 || input.loadingSeconds > 60) return json(400, { message: "loadingSeconds" });
        state.loading.push(input.chatId);
        return json(202, {});
      case "POST /v2/bot/message/reply": {
        const to = replyTokens.get(input.replyToken);
        const problem = problemWith(input.messages);
        if (problem) return json(400, { message: problem });
        if (!to) return json(400, { message: "Invalid reply token" });
        replyTokens.delete(input.replyToken);
        return json(200, send(to, "reply", input.messages));
      }
      case "POST /v2/bot/message/push": {
        const key = String(req.headers["x-line-retry-key"] ?? "");
        if (key && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return json(400, { message: "Invalid retry key" });
        const before = state.pushed.get(key);
        if (before) return json(409, { message: "The retry key is already accepted", ...(before as object) });
        const problem = problemWith(input.messages);
        if (problem) return json(400, { message: problem });
        if (state.quotaUsedUp) return json(429, { message: "You have reached your monthly limit." });
        const result = send(input.to, "push", input.messages);
        if (key) state.pushed.set(key, result);
        return json(200, result);
      }
      default:
        return json(404, { message: "Not found" });
    }
  }

  return { state, event, delivery, answer };
}

/** A made-up LINE user ID that is always the same for the same name. */
export const madeUpId = (name: string) => `U${createHash("md5").update(name).digest("hex")}`;
