# CHANGELOG — tablet-launcher (Lungpee Remote)

## 1.0.0 — 2026-12-15 โดย ลุงพี
- เขียนแอปแท็บเล็ตใหม่เป็นหน้าเลือกเครื่อง: ปุ่ม OpenCode Laptop, ปุ่ม OpenCode Home, ปุ่ม RustDesk, ปุ่ม Tailscale (แทนแอป Lungpee Duo เดิมที่เปิดแบบแยกจอแล้วจบตัวเองทันทีและชี้ไปเครื่องเดียว)
- OpenCode ของทั้งสองเครื่องเปิดผ่าน proxy เล็ก (oc-proxy/proxy.js พอร์ต 3088) ผูก IP Tailscale ของแต่ละเครื่อง ใช้เฉพาะใน tailnet, ส่งต่อไปตัว `opencode serve` แยกต่างหากของแต่ละเครื่อง (laptop พอร์ต 4098, home พอร์ต 4096) และ proxy เติม Basic-auth ของ server ให้ฝั่ง upstream เอง แท็บเล็ตจึงไม่ติดหน้าล็อกอิน: laptop http://100.96.219.112:3088/ และ home http://100.118.18.110:3088/ (ใช้ IP ตรงเพราะ MagicDNS ไม่ resolve ใน Chrome ของแท็บเล็ต) — โค้ด proxy เก็บไว้ในโฟลเดอร์ oc-proxy/ ของโปรแกรมนี้ ส่วนไฟล์สั่งสตาร์ทตัว serve (มีรหัสผ่านของ server) เก็บไว้เฉพาะในแต่ละเครื่อง ไม่ขึ้น git
- ทุกปุ่มที่เปิดไม่สำเร็จแสดง Toast บอกเหตุผลบนหน้าจอ ไม่เงียบ
