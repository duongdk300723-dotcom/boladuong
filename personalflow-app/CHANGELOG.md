# Nhật ký thay đổi PersonalFlow

## 1.0.1 – Chuẩn hóa source project

- Đổi tên package từ `react-example` thành `personalflow` và đặt phiên bản dự án `1.0.0`.
- Chuyển các công cụ build (`vite`, plugin React, Tailwind, PWA và TypeScript) sang `devDependencies`.
- Loại bỏ các dependency khai báo nhưng không thấy được import trong mã nguồn ứng dụng: `@google/genai`, `express`, `dotenv`, `@types/express`, `motion`, `autoprefixer`, `tsx`, `esbuild`.
- Sửa đường dẫn dự án trong `vite.config.ts` để không phụ thuộc biến CommonJS `__dirname` trong dự án ES Module.
- Bổ sung kiểu Node cho cấu hình TypeScript.
- Thay lệnh clean phụ thuộc Unix bằng script Node chạy được trên Windows, macOS và Linux.
- Gỡ metadata khai báo khả năng Gemini server-side không được ứng dụng sử dụng.
- Gỡ `.env.example` chứa biến Gemini/API URL không cần thiết cho bản frontend.
- Bổ sung hướng dẫn cài đặt/chạy/build trên Windows và làm rõ cách sao lưu, triển khai Netlify.
- Loại bỏ `dev-dist` được sinh tự động; thư mục này sẽ được tạo lại trong quá trình phát triển/build thích hợp.

## Trạng thái kiểm tra

- Đã kiểm tra cú pháp/transpile TypeScript/TSX bằng TypeScript compiler có sẵn: 63 file, 0 lỗi cú pháp.
- Chưa chạy được typecheck đầy đủ hoặc production build vì môi trường chỉnh sửa hiện tại không truy cập được npm registry để cài dependencies (`EAI_AGAIN`).
- Vì vậy, chưa có thư mục `dist` được xác minh và không tuyên bố bản này đã sẵn sàng triển khai. Hãy chạy `npm install`, `npm run typecheck`, `npm run build` trên máy có Internet trước khi đưa lên Netlify.
