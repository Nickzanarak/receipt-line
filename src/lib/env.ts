export type Env = Record<string, string | undefined>;

/** On this computer, where stand-ins and a fixed secret are fine. Never on a server. */
export const isLocal = (env: Env) => env.NODE_ENV === "development" || env.NODE_ENV === "test";
