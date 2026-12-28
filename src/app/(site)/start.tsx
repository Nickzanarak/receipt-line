import { webLogin } from "@/auth/inside-line";
import { addOnLine, site } from "@/site/site";

const BUTTON = "flex min-h-13 items-center justify-center rounded-control px-6 font-semibold";

/** How somebody begins: with a code in the chat, or without one in the queue. */
export function Start() {
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {site.lineId && (
          <a href={addOnLine(site.lineId)} className={`${BUTTON} grow bg-[#06C755] text-white sm:grow-0`}>
            เพิ่มเพื่อนใน LINE
          </a>
        )}
        {/* A plain link: a <Link> would fetch the login ahead of the click. */}
        <a href={webLogin("/waiting")} className={`${BUTTON} grow bg-card text-brand sm:grow-0`}>
          ลงชื่อรอคิว
        </a>
      </div>
      <p className="mt-3 text-quiet">ช่วงแรกใช้ฟรี เปิดรับจำนวนจำกัดด้วยรหัสเชิญ ถ้ายังไม่มีรหัส ลงชื่อรอคิวไว้ก่อน</p>
    </div>
  );
}
