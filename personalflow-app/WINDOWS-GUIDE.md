# Hướng dẫn chạy PersonalFlow trên Windows

## 1. Cài Node.js

- Mở https://nodejs.org/
- Tải bản LTS phù hợp với Windows và cài đặt.
- Đóng rồi mở lại PowerShell sau khi cài.
- Kiểm tra:

```powershell
node -v
npm -v
```

Node cần đáp ứng phiên bản được ghi trong `package.json`.

## 2. Mở thư mục dự án

- Giải nén `PersonalFlow.zip`.
- Mở thư mục vừa giải nén.
- Nhấn thanh địa chỉ của File Explorer, gõ `powershell`, nhấn Enter.

## 3. Cài thư viện và chạy thử

```powershell
npm install
npm run dev
```

Mở địa chỉ local mà Vite in ra trong PowerShell, thường là `http://localhost:3000`.

## 4. Build để đưa lên Netlify

```powershell
npm run typecheck
npm run build
```

Chỉ khi lệnh build kết thúc thành công mới dùng thư mục `dist` để triển khai.

## 5. Netlify Drop

- Mở https://app.netlify.com/drop
- Kéo thả thư mục `dist` vào vùng tải lên.
- Chờ Netlify hoàn tất triển khai và mở URL được cấp.

## 6. Sao lưu dữ liệu

Dữ liệu IndexedDB được lưu theo từng trình duyệt và từng website origin. Hãy xuất JSON trong PersonalFlow định kỳ, đặc biệt trước khi xóa dữ liệu trình duyệt, đổi trình duyệt hoặc chuyển thiết bị.
