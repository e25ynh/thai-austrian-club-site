# เว็บสมาชิก THAI-AUSTRIAN CLUB

เว็บสมาชิกของชมรมนักวิทยุสมัครเล่น วิทยาลัยเทคนิคสัตหีบ เป็นไฟล์เดียว (`index.html`) ใช้กับ GitHub Pages
ข้อมูลสมาชิกเก็บใน Google Sheet ผ่าน Apps Script (`apps-script/site-api.gs`)

## โครงสร้าง
- `index.html` หน้าเว็บทั้งหมด รวมหลังบ้านที่ `#admin` ตั้งค่าที่บล็อก `CONFIG`
- `apps-script/site-api.gs` สคริปต์ฝั่งเซิร์ฟเวอร์ (วางใน Apps Script ของ Google Sheet ไม่ได้รันบน GitHub)
- `.nojekyll` ให้ GitHub Pages ส่งไฟล์ตรง ๆ

## ติดตั้ง Apps Script
1. สร้าง Google Sheet แล้วเปิด ส่วนขยาย > Apps Script วางโค้ดจาก `apps-script/site-api.gs`
2. ตั้ง `timeZone` เป็น `Asia/Bangkok` ใน `appsscript.json`
3. Project Settings > Script properties เพิ่ม `ADMIN_PASSWORD` (รหัสผ่านเจ้าหน้าที่)
4. รันฟังก์ชัน `setup()` หนึ่งครั้ง (สร้างแท็บ สมาชิก, ใบสมัคร, ตั้งค่า)
5. Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone)
6. คัดลอกลิงก์ `/exec` ไปใส่ `API_URL` ใน `CONFIG` ของ `index.html`
7. แก้โค้ดสคริปต์เมื่อไร ต้อง Deploy เวอร์ชันใหม่ทุกครั้ง

## ขึ้น GitHub Pages
Settings > Pages > Source: Deploy from a branch > Branch: `main` / root แล้วเปิดลิงก์ที่ GitHub ให้
(ถ้าใส่ `siteUrl` ใน `CONFIG` QR บนบัตรจะชี้ไปที่ลิงก์นี้)

## ข้อควรระวัง
- อย่าใส่รหัสผ่านหรือข้อมูลสมาชิกในไฟล์ใน repo รหัสผ่านอยู่ใน Script properties เท่านั้น
- ไม่เก็บเบอร์โทร เลขบัตรประชาชน หรือบัญชีธนาคารของสมาชิก
- ถ้า `API_URL` ว่าง เว็บจะเป็นโหมดตัวอย่าง (ข้อมูลสมมติ)
