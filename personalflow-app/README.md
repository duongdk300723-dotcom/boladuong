# PersonalFlow

PersonalFlow là ứng dụng quản lý năng suất cá nhân bằng tiếng Việt. Dự án sử dụng React, TypeScript, Vite, IndexedDB và PWA; dữ liệu nghiệp vụ được lưu cục bộ trên từng thiết bị.

## Nguyên tắc hoạt động

- Không cần tài khoản hoặc backend để sử dụng các chức năng cốt lõi.
- Không cần Gemini API key hoặc API AI trả phí.
- Dữ liệu được lưu trong IndexedDB của trình duyệt.
- Có thể xuất/nhập bản sao lưu JSON để chuyển dữ liệu thủ công giữa các thiết bị.
- PWA có thể cache ứng dụng để sử dụng ngoại tuyến sau khi được tải và cài đặt thành công.
- Dữ liệu trên điện thoại và laptop không tự đồng bộ. Cần xuất JSON từ thiết bị này rồi nhập vào thiết bị kia.

## Công nghệ

- React + TypeScript
- Vite
- Tailwind CSS 4
- IndexedDB
- vite-plugin-pwa
- lucide-react
- jsPDF và xlsx cho một số định dạng xuất dữ liệu

## Yêu cầu môi trường

- Node.js 20.19 trở lên trong nhánh 20, hoặc Node.js 22.12 trở lên.
- npm đi kèm Node.js.
- Kết nối Internet trong lần đầu cài thư viện bằng `npm install`.

## Chạy trên Windows

1. Cài Node.js LTS từ https://nodejs.org/.
2. Giải nén thư mục dự án.
3. Mở thư mục `PersonalFlow` trong File Explorer.
4. Nhấn vào thanh địa chỉ của File Explorer, gõ `powershell`, rồi nhấn Enter để mở PowerShell tại thư mục đó.
5. Chạy lần lượt:

```powershell
npm install
npm run dev
```

6. Mở địa chỉ được Vite hiển thị, mặc định là `http://localhost:3000`.

Để dừng máy chủ phát triển, quay lại PowerShell và nhấn `Ctrl + C`.

## Kiểm tra và build bản triển khai

```powershell
npm run typecheck
npm run build
```

Nếu cả hai lệnh hoàn thành thành công, Vite tạo thư mục `dist/`. Đây là thư mục cần đưa lên Netlify Drop hoặc cấu hình làm thư mục publish trên Netlify.

Có thể xem trước bản build bằng:

```powershell
npm run preview
```

## Netlify

Dự án có `netlify.toml` với cấu hình:

- Build command: `npm run build`
- Publish directory: `dist`
- SPA fallback về `index.html`

Khi triển khai thủ công, chỉ kéo thả thư mục `dist/` sau khi build thành công. Không kéo thả thư mục source chưa build.

## PWA và ngoại tuyến

Sau lần mở ứng dụng trực tuyến đầu tiên, trình duyệt có thể lưu các tài nguyên frontend qua Service Worker. Khả năng mở ứng dụng khi ngoại tuyến phụ thuộc trình duyệt đã cài/đăng ký Service Worker và cache hoàn tất.

Không xóa dữ liệu trình duyệt hoặc website storage nếu chưa xuất bản sao lưu.

## Sao lưu và chuyển thiết bị

1. Trên thiết bị nguồn, mở Cài đặt và xuất bản sao lưu JSON.
2. Chuyển file JSON sang thiết bị đích.
3. Trên thiết bị đích, mở Cài đặt và nhập bản sao lưu.
4. Đọc kỹ lựa chọn gộp hoặc thay thế trước khi xác nhận.

Nên giữ một bản JSON dự phòng trước khi nhập dữ liệu từ thiết bị khác.

## Thông báo

Ứng dụng có nhắc nhở trong giao diện và có thể sử dụng Notification API khi trình duyệt hỗ trợ, được cấp quyền và ứng dụng/trình duyệt còn chạy. Vì dự án không có máy chủ Web Push, không đảm bảo thông báo đúng giờ khi đã đóng hoàn toàn trình duyệt hoặc thiết bị ngoại tuyến.

## Lưu ý về kiểm thử

Các mô tả chức năng trong giao diện và mã nguồn không thay thế cho việc kiểm thử trên thiết bị thực tế. Trước khi sử dụng thường xuyên, hãy thử tạo/sửa/xóa công việc, tải lại trang, xuất/nhập JSON và kiểm tra PWA trên chính điện thoại/laptop của bạn.

## Tiện ích chạy nhanh trên Windows

- Nhấp đúp `START-PERSONALFLOW.bat` để cài dependencies lần đầu (nếu chưa có) và chạy ứng dụng.
- Nhấp đúp `BUILD-NETLIFY.bat` để chạy typecheck, build production và mở thư mục `dist` khi thành công.

Hai file `.bat` chỉ chạy các lệnh npm cục bộ trong dự án; chúng không bật dịch vụ trả phí hoặc cấu hình thanh toán.
