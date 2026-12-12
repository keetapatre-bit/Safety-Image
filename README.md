# Safety Image Tracker (Mobile & Web App on Google Apps Script)

เว็บแอปและแอปมือถือ (Mobile-first Web App) สำหรับบันทึกและติดตามกิจกรรม **Safety Promotion Activities** โดยรันทั้งหมดบน **Google Apps Script**, เก็บฐานข้อมูลใน **Google Sheets**, เก็บไฟล์รูปภาพใน **Google Drive** และจัดการซอร์สโค้ดบน **GitHub**

## โครงสร้างโปรเจกต์

```text
safety-image-app/
├── src/
│   ├── appsscript.json      # ค่าคอนฟิกโปรเจกต์ Google Apps Script (Asia/Bangkok)
│   ├── Code.gs              # Backend API, จัดการ Google Sheets และอัปโหลดรูปลง Google Drive
│   ├── Index.html           # โครงสร้างหน้าเว็บ Mobile & Desktop
│   ├── Styles.html          # CSS แบบ Responsive (Mobile Bottom Nav + Desktop Top Nav)
│   └── AppScript.html       # Client-side JS + ระบบย่อขนาดภาพจากกล้องมือถือก่อนอัปโหลด
├── tools/
│   └── extract_excel_images.py  # สคริปต์เสริมสำหรับแตกข้อมูล/รูปภาพจากไฟล์ .xlsx เดิม
├── .github/workflows/
│   └── deploy-appsscript.yml    # GitHub Actions สำหรับ push โค้ดขึ้น Apps Script อัตโนมัติ
├── .clasp.json.example
├── package.json
└── README.md
```

---

## วิธีติดตั้งและรันใช้งานบน Google Apps Script (แบบเร็วที่สุด)

### ขั้นตอนที่ 1: สร้างโปรเจกต์ Google Apps Script
1. เปิด [script.google.com](https://script.google.com) แล้วกด **New project** (หรือเปิด Google Sheet ที่ต้องการใช้แล้วไปที่เมนู **Extensions -> Apps Script**)
2. ตั้งชื่อโปรเจกต์ เช่น `Safety Image Tracker`

### ขั้นตอนที่ 2: นำไฟล์โค้ดในโฟลเดอร์ `src/` ไปวาง
1. ในไฟล์ `Code.gs` เดิม ให้วางเนื้อหาจาก `src/Code.gs` ทับทั้งหมด
2. กดปุ่ม `+` ข้างคำว่า Files เลือก **HTML** แล้วสร้างไฟล์ให้ชื่อตรงกัน 3 ไฟล์:
   - `Index` (วางโค้ดจาก `src/Index.html`)
   - `Styles` (วางโค้ดจาก `src/Styles.html`)
   - `AppScript` (วางโค้ดจาก `src/AppScript.html`)
3. (แนะนำ) เปิด **Project Settings -> Show "appsscript.json" manifest file in editor** แล้ววางเนื้อหาจาก `src/appsscript.json`

### ขั้นตอนที่ 3: สร้างฐานข้อมูล Google Sheets และโฟลเดอร์ Drive อัตโนมัติ
1. ใน Apps Script Editor เลือกฟังก์ชัน **`setupDatabase`** จากแถบด้านบนแล้วกด **Run**
2. ระบบจะขออนุญาตสิทธิ์เข้าถึง Google Sheets และ Google Drive ให้กด **Review permissions -> Allow**
3. เมื่อรันเสร็จ ระบบจะสร้าง:
   - Google Sheet ชื่อ **`Safety Image Promotion Database`** (มีแท็บ `Safety_Records` และ `Master_Config`)
   - โฟลเดอร์ Google Drive ชื่อ **`Safety_Image_Uploads`** สำหรับเก็บรูปภาพทั้งหมด

### ขั้นตอนที่ 4: Deploy เป็น Web App
1. กด **Deploy -> New deployment**
2. เลือกประเภทเป็น **Web app**
3. ตั้งค่า:
   - **Execute as:** `Me` (บัญชีเจ้าของ Google Sheet)
   - **Who has access:** `Anyone` (หรือ `Anyone with Google account` / คนในองค์กรตามนโยบายความปลอดภัย)
4. กด **Deploy** แล้วคัดลอก **Web app URL** ไปเปิดใช้งานได้ทั้งบนคอมพิวเตอร์และมือถือ

### ขั้นตอนที่ 5: ติดตั้งเป็นแอปบนหน้าจอมือถือ
- **Android (Chrome):** เปิด Web app URL -> แตะเมนู `⋮` -> เลือก **Add to Home screen / ติดตั้งแอป**
- **iPhone / iPad (Safari):** เปิด Web app URL -> แตะปุ่ม **Share** -> เลือก **Add to Home Screen**

---

## การนำโค้ดขึ้น GitHub และการ Sync ด้วย Clasp

### Push โค้ดขึ้น GitHub
รันคำสั่งในโฟลเดอร์ `d:\App\safety-image-app`:
```powershell
git init
git add .
git commit -m "feat: initial Safety Image Tracker on Google Apps Script"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

### Push โค้ดจากเครื่องเข้า Google Apps Script ด้วย `clasp` (ทางเลือก)
```powershell
npm install
npx clasp login
copy .clasp.json.example .clasp.json
# แก้ scriptId ใน .clasp.json ให้ตรงกับ Apps Script Project ID
npm run clasp:push
```

---

## การแตกข้อมูลจากไฟล์ `Safety Image 2026_Jan.xlsx` (ถ้าต้องการนำเข้าข้อมูลเดิม)
ไฟล์ `.xlsx` ที่มีภาพฝังอยู่ขนาดใหญ่ สามารถใช้สคริปต์เสริมในเครื่องเพื่อแตกไฟล์ CSV และรูปภาพออกมาตรวจสอบก่อนนำเข้า Google Sheets ได้:
```powershell
pip install openpyxl
python tools/extract_excel_images.py "s:\Drive T\QMR\QMPM Department\Safety Data\S-Safety promotion activities\2025-2026\1.Jan\Safety Image 2026_Jan.xlsx"
```
