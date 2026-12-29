import type { ReactNode } from "react";
import { POLICY_VERSIONS, type PolicyDocument } from "@/accounts/policies";
import { Notice } from "@/components/notice";
import { Turn } from "@/components/turn";
import { formatThaiDate } from "@/lib/thai-date";

/** A long text that people accept. Says itself that it is a draft, as long as it is one. */
export function Policy({ document, title, children }: { document: PolicyDocument; title: string; children: ReactNode }) {
  const version = POLICY_VERSIONS[document];
  const isDraft = version.startsWith("draft");
  return (
    <Turn>
      <article className="max-w-3xl leading-relaxed">
        <h1 className="text-[clamp(2rem,6vw,3rem)] leading-snug font-bold">{title}</h1>
        {isDraft ? (
          <Notice className="mt-5">
            ฉบับร่าง ยังไม่ได้ให้ผู้รู้กฎหมายตรวจ เขียนสำหรับระบบที่จะเปิดให้ลูกค้าใช้ ระบบทดสอบต่างไปสองข้อ คือเก็บข้อมูลในเกาหลีใต้
            และยังไม่มีชุดสำรอง
          </Notice>
        ) : (
          <p className="mt-2 text-quiet">มีผลตั้งแต่วันที่ {formatThaiDate(version)}</p>
        )}
        {children}
      </article>
    </Turn>
  );
}

export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="slip mt-9 space-y-3">
    <h2 className="text-xl font-bold">{title}</h2>
    {children}
  </section>
);

export const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-2 pl-6">{children}</ul>;

/** Two columns that become one on a phone, where a table would be too wide. */
export const Pairs = ({ of }: { of: [what: string, more: ReactNode][] }) => (
  <dl className="divide-y divide-line border-y-[1.5px] border-ink">
    {of.map(([what, more]) => (
      <div key={what} className="py-3 sm:grid sm:grid-cols-[14rem_1fr] sm:gap-6">
        <dt className="font-semibold">{what}</dt>
        <dd>{more}</dd>
      </div>
    ))}
  </dl>
);

export const Missing = ({ children }: { children: string }) => (
  <span className="font-semibold text-check">[{children}]</span>
);
