import { startLine } from "./stand-in";

const PORT = 54330;

startLine(PORT).then(
  ({ url }) => console.log(`LINE จำลองพร้อมใช้ที่ ${url} (กด Ctrl+C เพื่อปิด)`),
  () => {
    console.error(`พอร์ต ${PORT} ถูกใช้อยู่ LINE จำลองอาจเปิดไว้แล้วในหน้าต่างอื่น`);
    process.exit(1);
  },
);
