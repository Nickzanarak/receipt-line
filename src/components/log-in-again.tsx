/** For somebody whose login ended while they were typing. In another tab, so that this page stays as it is. */
export const LogInAgain = ({ then = "แล้วกลับมากดบันทึกอีกครั้ง" }: { then?: string }) => (
  <p role="alert" className="mt-5 text-problem">
    ออกจากระบบไปแล้ว ข้อมูลที่กรอกยังอยู่{" "}
    <a href="/login" target="_blank" className="font-semibold underline">
      เข้าสู่ระบบใหม่
    </a>{" "}
    {then}
  </p>
);
