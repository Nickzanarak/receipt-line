import { connect, DEV_URL } from "@/db/client";
import { nameOwner } from "@/service/name-owner";
import { readable } from "./online/settings";

/** Says who may open the owner's page: `npm run owner:online -- U1234…`, or without an ID when only one person has signed up. */
async function main() {
  const url = readable(process.env.DATABASE_ADMIN_URL || DEV_URL);
  const db = connect(url);
  try {
    const business = await nameOwner(db, process.argv[2]);
    console.log(`เจ้าของระบบใน${url === DEV_URL ? "ฐานข้อมูลในเครื่องนี้" : "ระบบที่ออนไลน์"}คือเจ้าของ “${business}” เปิดหน้าได้จาก ตั้งค่า`);
  } finally {
    await db.$client.end();
  }
}

main().catch((error: Error) => {
  // An error of the database repeats what was asked. Ours are in Thai.
  console.error(/[ก-๙]/.test(error.message) ? error.message : `ไม่สำเร็จ: ${error.name}`);
  process.exitCode = 1;
});
