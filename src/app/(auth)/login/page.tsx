import { Suspense } from "react";
import { LineButton } from "@/components/line-button";
import { Notice } from "@/components/notice";

export const metadata = { title: "เข้าสู่ระบบ" };

const PROBLEMS: Record<string, string> = {
  expired: "หมดเวลาเข้าสู่ระบบ หรือเปิดไว้หลายหน้า กรุณาลองอีกครั้ง",
  cancelled: "คุณกดยกเลิกที่ LINE จึงยังไม่ได้เข้าสู่ระบบ",
  line: "LINE ยืนยันตัวตนไม่สำเร็จ กรุณาลองอีกครั้ง",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <h1 className="text-4xl leading-snug font-bold">เข้าสู่ระบบ</h1>
      <Suspense fallback={<LineButton>เข้าสู่ระบบด้วย LINE</LineButton>}>
        <Login searchParams={searchParams} />
      </Suspense>
      <p className="mt-4 text-sm text-quiet">
        ยังไม่เคยใช้? กดปุ่มเดียวกันนี้ แล้วสมัครด้วยรหัสเชิญ
      </p>
    </>
  );
}

async function Login({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { problem, next } = await searchParams;
  const message = typeof problem === "string" ? PROBLEMS[problem] : undefined;
  return (
    <>
      {message && (
        <Notice role="alert" className="mt-4">
          {message}
        </Notice>
      )}
      <LineButton next={typeof next === "string" ? next : null}>เข้าสู่ระบบด้วย LINE</LineButton>
    </>
  );
}
