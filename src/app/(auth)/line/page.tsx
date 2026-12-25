"use client";

import { useEffect, useState } from "react";
import { logInInsideLine, webLogin } from "@/auth/inside-line";

const LIFF_ID = process.env.NEXT_PUBLIC_LIFF_ID;
const TRIED = "line-login-tried";
const next = () => new URLSearchParams(window.location.search).get("next");

/** Where every link from the LINE chat opens. Logs in and goes on. */
export default function InsideLinePage() {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const logIn = async () => {
      if (!LIFF_ID) return window.location.replace(webLogin(next()));
      const { default: liff } = await import("@line/liff");
      const secondTry = sessionStorage.getItem(TRIED) !== null;
      sessionStorage.removeItem(TRIED);
      const result = await logInInsideLine({ liff, liffId: LIFF_ID, next, secondTry });
      if (result !== "start again") return window.location.replace(result.go);
      sessionStorage.setItem(TRIED, "1");
      window.location.reload();
    };
    logIn().catch(() => setFailed(true));
  }, []);

  if (!failed) return <p role="status">กำลังเข้าสู่ระบบ…</p>;
  return (
    <>
      <p role="alert">
        เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง ถ้ายังไม่ได้ ให้ปิดหน้านี้แล้วเปิดใหม่จากแชท LINE
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-6 w-full rounded-lg bg-neutral-900 px-4 py-3 font-semibold text-white"
      >
        ลองอีกครั้ง
      </button>
    </>
  );
}
