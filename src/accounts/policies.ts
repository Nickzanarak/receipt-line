/**
 * The versions people accept when they sign up. "draft" at the beginning: no
 * lawyer has checked the text, and a build for customers stops. Whoever accepted
 * an older version is asked in the web app. Imported by next.config.ts, so
 * without "@/".
 */
export const POLICY_VERSIONS = { privacy: "draft-2", terms: "draft-2" };
export type PolicyDocument = keyof typeof POLICY_VERSIONS;
