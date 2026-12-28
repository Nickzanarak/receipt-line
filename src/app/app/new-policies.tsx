import { policiesToAccept } from "@/accounts/accept-policies";
import { POLICY_VERSIONS, type PolicyDocument } from "@/accounts/policies";
import { AcceptButton } from "@/app/app/accept-button";
import { currentActor } from "@/auth/current";
import { Notice } from "@/components/notice";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";

const NAMES: Record<PolicyDocument, string> = { privacy: "นโยบายข้อมูลส่วนบุคคล", terms: "ข้อกำหนดการใช้งาน" };

/** Shown on every page of the web app until the new version is accepted. Nothing is blocked by it. */
export async function NewPolicies() {
  const actor = await currentActor();
  if (!actor) return null;
  const { userId } = actor;
  const documents = await withScope(getDb(), { userId }, (tx) => policiesToAccept(tx, userId));
  if (documents.length === 0) return null;
  return (
    <Notice className="mb-4">
      <p>
        มีฉบับใหม่ของ
        {documents.map((document, i) => (
          <span key={document}>
            {i > 0 && "และ"}
            <a href={`/${document}`} target="_blank" className="font-semibold underline">
              {NAMES[document]}
            </a>
          </span>
        ))}{" "}
        อ่านแล้วกดยอมรับได้ที่นี่
      </p>
      <AcceptButton shown={Object.fromEntries(documents.map((document) => [document, POLICY_VERSIONS[document]]))} />
    </Notice>
  );
}
