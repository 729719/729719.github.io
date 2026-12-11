# Lịch ca

Thư mục này chứa bản frontend tĩnh được phục vụ tại [https://729719.github.io/lichca/](https://729719.github.io/lichca/) và cấu hình/API Cloudflare trong `cloudflare/`. Frontend gọi Worker `https://lichca-api.phaivan6593.workers.dev`; dữ liệu lịch không được commit vào GitHub.

## Backend

- Cloudflare Worker: `lichca-api`; các endpoint `/api/health`, `/api/login`, `/api/schedule` (GET/PUT).
- Cloudflare D1: `lichca-db`, binding Worker `DB`; lưu lịch hiện hành, phiên đăng nhập (hash token, hết hạn sau 30 ngày), giới hạn đăng nhập và lịch sử revision.
- CORS chỉ cho `https://729719.github.io` và `http://localhost:5173`. Nhân viên chỉ xem; Worker kiểm tra vai trò manager trước khi cho phép PUT.
- Lịch kỳ 21/11–20/12/2026 đã được nhập vào D1 từ PDF sau khi đối chiếu đủ 76 mã/tên/bộ phận và cả 2.280 ô ca với workbook mẫu. Tổng ca 08:30 in cuối PDF vẫn lệch ở 26/30 ngày (tối đa 2 ca); phần tổng hợp cuối trang không được parser nhập và cần rà soát riêng trước khi coi tổng cộng là chuẩn.
- Mã quản lý được lưu riêng dưới dạng Worker secret `CA_MANAGER_CODE` (32 ký tự); không lưu trong repository hoặc frontend.

## Nhập lịch từ PDF

- Trong giao diện quản lý, chọn **PDF → Excel** để đọc tệp lịch một trang có text layer. Tệp được xử lý trực tiếp trong trình duyệt, tối đa 20 MB; PDF không được tải lên máy chủ.
- Hãy rà soát kỳ, mã ca, bộ phận, mã nhân viên và toàn bộ bảng xem trước. Có thể tải workbook `.xlsx` để tiếp tục dùng theo cấu trúc mẫu: sheet `LichCa`, 3 cột thông tin và các cột ngày của kỳ.
- Riêng luồng PDF, chỉ nút **Xác nhận đồng bộ** mới thay lịch hiện tại và gửi lịch trích xuất lên `/api/schedule`; hủy hoặc tải Excel không đồng bộ. Các chỉnh sửa thủ công trong bảng quản lý vẫn tự lưu như trước.
- PDF scan/ảnh và PDF nhiều trang chưa được hỗ trợ. Chỉ các ô ca theo từng dòng nhân viên được nhập; tổng số ca/chú giải nằm ngoài các cột ngày được bỏ qua. Nếu hệ thống báo lỗi hoặc còn sai khác, hãy sửa workbook và xác nhận dữ liệu trước khi dùng làm lịch chính thức.

## Build và triển khai

Từ `source/`, chạy `pnpm install --frozen-lockfile`, sau đó `VITE_DEPLOY_TARGET=github-pages VITE_API_BASE=https://lichca-api.phaivan6593.workers.dev pnpm exec vite build --base=/lichca/`. Đồng bộ nội dung `source/dist/public/` vào thư mục Pages `lichca/`. Cờ `VITE_DEPLOY_TARGET=github-pages` loại bỏ cấu hình Manus không cần khỏi build tĩnh. Mã Worker và migration nằm tại `cloudflare/`; không đặt roster thật trong mã nguồn hoặc file tĩnh.
