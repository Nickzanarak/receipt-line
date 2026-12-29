import { webLogin } from "@/auth/inside-line";
import { addOnLine, site } from "@/site/site";

/** How somebody begins: with a code in the chat, or without one in the queue. */
export function Start({ className = "" }: { className?: string }) {
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {site.lineId && (
          <a href={addOnLine(site.lineId)} className="btn btn-main min-h-13 grow px-6 sm:grow-0">
            เพิ่มเพื่อนใน LINE
          </a>
        )}
        {/* A plain link: a <Link> would fetch the login ahead of the click. */}
        <a href={webLogin("/waiting")} className="inline-flex min-h-11 items-center">
          <span className="link">ยังไม่มีรหัสเชิญ ลงชื่อรอคิว</span>
        </a>
      </div>
      <p className="mt-2 text-quiet">ช่วงแรกใช้ฟรี เปิดรับจำนวนจำกัดด้วยรหัสเชิญ</p>
    </div>
  );
}
