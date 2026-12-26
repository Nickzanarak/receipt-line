# ขึ้นระบบทดสอบออนไลน์

ทำทีละข้อตามลำดับ ทุกบริการเริ่มแบบฟรีได้ ไม่ต้องใส่บัตร

**กฎข้อเดียว:** ห้ามส่งรหัสผ่านหรือคีย์ในแชท ใส่เฉพาะในไฟล์หรือหน้าเว็บที่บอกไว้

## 1. GitHub (ที่เก็บโค้ด)
1. สมัครหรือเข้าสู่ระบบที่ https://github.com
2. เปิด https://github.com/new ตั้งชื่อ `receipt-line` เลือก Public หรือ Private (ของเราเป็น **Public** ทุกคนเห็นโค้ดและเอกสารได้ จึงห้ามมีคีย์หรือข้อมูลลูกค้าในโค้ด)
3. ไม่ต้องติ๊กเพิ่ม README, .gitignore หรือ license แล้วกด **Create repository**
4. ส่งลิงก์ของ repository มาในแชทได้ ลิงก์ไม่ใช่ความลับ

## 2. Supabase (ฐานข้อมูล)
1. สมัครที่ https://supabase.com ด้วยปุ่ม GitHub
2. ถ้ายังไม่มี organization ให้สร้างก่อน ชื่อ `receipt-line` แบบ **Free** แล้วกด **New project** ตั้งชื่อ `receipt-line-test`
3. รหัสผ่านฐานข้อมูล: กดปุ่มให้ระบบสร้างให้ แล้วคัดลอกเก็บไว้ในที่ปลอดภัย
4. Region: ข้อนี้เปลี่ยนทีหลังไม่ได้ ระบบทดสอบของเราอยู่ที่ **Seoul (ap-northeast-2)** ถ้าสร้างใหม่แล้วได้ที่อื่น ต้องแก้ `regions` ใน `vercel.json` ให้ตรงกัน (โซล `icn1`, สิงคโปร์ `sin1`)
5. เมื่อสร้างเสร็จ เปิด Integrations > Data API แล้วปิด **Enable Data API**
6. กด **Connect** ด้านบน เลือก **Session pooler** คัดลอกที่อยู่
7. เปิดไฟล์ `.env.online` ในโฟลเดอร์โปรเจกต์ วางหลัง `DATABASE_ADMIN_URL=` แทน `[YOUR-PASSWORD]` ด้วยรหัสผ่าน แล้วบันทึก
8. สั่ง `npm run online:setup` จะได้ไฟล์ `.env.vercel`

แบบฟรี: โปรเจกต์หยุดเองถ้าไม่มีคนใช้ 1 สัปดาห์ (กดเปิดต่อได้) และไม่มีการสำรองข้อมูล จึงใช้ได้แค่ทดสอบ

## 3. Vercel (ที่ตั้งเว็บ)
1. สมัครที่ https://vercel.com แบบ **Hobby** ด้วยปุ่ม GitHub บัญชีเดียวกับข้อ 1
2. ในโฟลเดอร์โปรเจกต์ สั่ง `vercel login` แล้ว `vercel link` ตอบว่าสร้างโปรเจกต์ใหม่ชื่อ `receipt-line` และไม่ต้องเชื่อม Git repository
3. ในหน้าโปรเจกต์ของ Vercel เปิด Settings > Environment Variables นำเข้าไฟล์ `.env.vercel` เลือกเฉพาะ **Production** (ห้ามนำเข้า `.env.online`)
4. สร้าง token ที่ https://vercel.com/account/tokens

## 4. กุญแจสำหรับอัปขึ้นเว็บอัตโนมัติ
ใน GitHub: Settings > Environments > New environment ชื่อ `test-site` จำกัดให้ใช้ได้เฉพาะ branch `main` ถ้าแพ็กเกจของคุณมีให้ตั้ง แล้วเพิ่ม secret 4 ตัว
ถ้าไม่มีเมนู Environments ให้เพิ่มที่ Settings > Secrets and variables > Actions แทน

| ชื่อ | เอามาจาก |
|---|---|
| `DATABASE_ADMIN_URL` | `.env.online` |
| `VERCEL_TOKEN` | ข้อ 3.4 |
| `VERCEL_ORG_ID` | `orgId` ใน `.vercel/project.json` |
| `VERCEL_PROJECT_ID` | `projectId` ในไฟล์เดียวกัน |

จากนั้นส่งโค้ดขึ้น branch `main` แล้วจดที่อยู่เว็บที่ได้

## 5. LINE (ล็อกอิน)
1. เข้า https://developers.line.biz/console ด้วย **บัญชี LINE** ของตัวเอง ครั้งแรกจะให้กรอกชื่อกับอีเมล
2. กด **Create a new provider** ตั้งชื่อธุรกิจหรือชื่อบริการ (ห้ามมีคำว่า LINE)
3. ใน provider นั้น สร้าง channel แบบ **LINE Login**: Region **Thailand**, App types **Web app**
4. แท็บ **LINE Login** ใส่ Callback URL: `https://<ที่อยู่เว็บ>/api/auth/line/callback`
5. แท็บ **LIFF** กด **Add**: Size `Full`, Endpoint URL `https://<ที่อยู่เว็บ>/line`, Scopes `openid` และ `profile`
6. ใน Vercel > Settings > Environment Variables เพิ่ม 3 ค่า เฉพาะ **Production**: `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET` (แท็บ Basic settings) และ `NEXT_PUBLIC_LIFF_ID` (แท็บ LIFF) แล้ว deploy ใหม่

ช่องที่ยังเป็นสถานะ **Developing** มีแค่คุณกับคนที่เพิ่มเป็น Tester ที่ล็อกอินได้ ให้คงไว้แบบนี้ระหว่างทดสอบ (เปลี่ยนเป็น Published แล้วย้อนกลับไม่ได้)

LINE Official Account ทำตาม [คู่มือเปิดใช้บอท](setup-line-bot.md) และต้องเลือก **provider เดียวกันนี้** ตอนเปิด Messaging API เพราะเปลี่ยนทีหลังไม่ได้

## 6. รหัสเชิญ
`npm run invites:online -- 1`
