# เปิดใช้บอท LINE

โค้ดพร้อมแล้ว เหลือขั้นตอนที่ต้องทำด้วยบัญชีของคุณ ทำตามลำดับ

**กฎข้อเดียว:** ห้ามส่งรหัสหรือคีย์ในแชท ใส่เฉพาะในไฟล์ `.env.online` หรือหน้าเว็บที่บอกไว้

## 1. สร้างบัญชีบอท (LINE Official Account)
1. เข้า https://manager.line.biz ด้วยบัญชี LINE เดียวกับที่ใช้ตอนตั้งค่าล็อกอิน แล้วสร้าง Official Account ใหม่ (แพ็กเกจฟรี)
2. เปิด **Settings > Messaging API** กด **Enable Messaging API**
3. ตอนให้เลือก provider ให้เลือก **ตัวเดียวกับช่อง LINE Login ที่สร้างไว้** ข้อนี้เปลี่ยนทีหลังไม่ได้ ถ้าเลือกผิด บอทจะไม่รู้จักลูกค้าที่สมัครผ่านเว็บ
4. เปิด **Settings > Response settings** ปิด **Greeting message** และ **Auto-response messages** แล้วเปิด **Webhooks**
5. เข้า https://developers.line.biz/console เลือกช่อง **Messaging API** > แท็บ **Messaging API** แล้วเปิด **Webhook redelivery** (LINE ปิดไว้ให้ตั้งแต่แรก ถ้าไม่เปิด ข้อความที่ส่งมาตอนเว็บล่มจะหาย)

## 2. กรอกค่าในไฟล์ `.env.online`
สั่งคำสั่งนี้ก่อนหนึ่งครั้ง มันจะเพิ่มช่องที่ยังขาดไว้ท้ายไฟล์

```powershell
npm run online:setup
```

| ช่อง | เอามาจาก |
|---|---|
| `LINE_BOT_CHANNEL_ID`, `LINE_BOT_CHANNEL_SECRET` | https://developers.line.biz/console > ช่อง **Messaging API** > แท็บ Basic settings |
| `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET` | หน้าเดียวกัน > ช่อง **LINE Login** > แท็บ Basic settings (ค่าเดียวกับที่เคยใส่ใน Vercel) |
| `NEXT_PUBLIC_LIFF_ID` | ช่อง **LINE Login** > แท็บ LIFF > LIFF ID |
| `SUPABASE_SECRET_KEY` | Supabase > Settings > API Keys > Secret keys |
| `OPENAI_API_KEY` | https://platform.openai.com > API keys |

บันทึกไฟล์ แล้วสั่ง `npm run online:setup` อีกครั้ง คำสั่งนี้จะเตรียมที่เก็บรูปบิล และสร้างไฟล์ `.env.vercel`

## 3. ใส่ค่าใน Vercel
1. Settings > Environment Variables > นำเข้าไฟล์ `.env.vercel` เลือกเฉพาะ **Production** (ห้ามนำเข้า `.env.online`)
2. ถ้าถามว่ามีชื่อซ้ำ ให้เขียนทับได้ ค่าเดิมในไฟล์นี้เหมือนกับที่ใช้อยู่
3. เปิด https://github.com/Nickzanarak/receipt-line/actions/workflows/ci.yml กดรายการล่าสุดของ `main` แล้วกด **Re-run all jobs** รอจนขึ้นเครื่องหมายถูกสีเขียว (ค่าใหม่จะใช้ได้หลังจากนี้ อย่าใช้ปุ่ม Redeploy ของ Vercel เพราะอาจได้ค่าเก่า)

## 4. เชื่อม LINE กับเว็บ
```powershell
npm run line:setup -- https://receipt-line-lake.vercel.app
```

คำสั่งนี้ตั้งที่อยู่รับข้อความ ติดตั้งเมนูล่างแชท ให้ LINE ตรวจหน้าตาการ์ด และบอกว่ายังเหลืออะไร ถ้าเหลือเรื่อง **Use webhook** ให้เปิดสวิตช์ในแท็บ Messaging API ของ LINE Developers Console แล้วสั่งซ้ำอีกครั้ง

## 5. ลองใช้
เพิ่มบอทเป็นเพื่อนด้วย QR ในแท็บ Messaging API แล้วลอง

1. พิมพ์ `กาแฟ 65` ต้องได้การ์ด
2. กดค้างที่การ์ด เลือก **ตอบกลับ** แล้วพิมพ์ `ยอด 70` การ์ดใหม่ต้องเป็น 70 บาท **ข้อนี้ทดสอบกับ LINE จริงเท่านั้นถึงจะรู้**
3. กด **แก้ไข** บนการ์ด ช่องพิมพ์ต้องขึ้น `แก้ #…` ให้พิมพ์ต่อ
4. กด **ลบ** แล้ว **เลิกทำ**
5. ส่งรูปบิลหรือสลิป
6. กดเมนูล่างครบทั้ง 5 ปุ่ม

## ข้อจำกัดช่วงทดสอบ
- ข้อความที่ตอบทันทีฟรี ข้อความที่ส่งทีหลัง (เช่น หลังระบบ AI ล่ม) นับโควตาข้อความของ LINE
- Vercel แบบฟรีเรียกงานที่ค้างอัตโนมัติวันละครั้ง (ตีสามถึงตีสี่) และทุกครั้งที่มีข้อความใหม่เข้ามา
