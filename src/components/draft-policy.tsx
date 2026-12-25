/** Stands in for the real texts, which come in part F. */
export function DraftPolicy({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-4 rounded-lg bg-amber-100 px-4 py-3 text-amber-950">
        ฉบับร่าง ใช้ระหว่างทดสอบระบบเท่านั้น ฉบับเต็มจะเผยแพร่ก่อนเปิดให้ลูกค้าใช้งาน
        และจะขอให้ยอมรับใหม่อีกครั้ง
      </p>
    </main>
  );
}
