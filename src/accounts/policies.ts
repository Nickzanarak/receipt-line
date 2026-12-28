/**
 * The versions people accept when they sign up. A date once a lawyer has checked
 * the text: with anything else a build for customers stops. Whoever accepted
 * an older version is asked in the web app. Imported by next.config.ts, so
 * without "@/".
 */
export const POLICY_VERSIONS = { privacy: "draft-3", terms: "draft-2" };
export type PolicyDocument = keyof typeof POLICY_VERSIONS;
