# Lịch ca

Thư mục này chứa bản frontend tĩnh được phục vụ tại [https://729719.github.io/lichca/](https://729719.github.io/lichca/) và cấu hình/API Cloudflare trong `cloudflare/`. Frontend gọi Worker `https://lichca-api.phaivan6593.workers.dev`; dữ liệu lịch không được commit vào GitHub.

## Backend

- Cloudflare Worker: `lichca-api`; các endpoint `/api/health`, `/api/login`, `/api/schedule` (GET/PUT).
- Cloudflare D1: `lichca-db`, binding Worker `DB`; lưu lịch hiện hành, phiên đăng nhập (hash token), giới hạn đăng nhập và lịch sử revision.
- CORS chỉ cho `https://729719.github.io` và `http://localhost:5173`. Nhân viên chỉ xem; Worker kiểm tra vai trò manager trước khi cho phép PUT.
- Lịch kỳ 21/11–20/12/2026 đã được nhập vào D1 từ PDF sau khi đối chiếu đủ 76 mã/tên/bộ phận và 30 ô ca mỗi nhân viên. Tổng ca 08:30 in cuối PDF còn lệch ở 26/30 ngày (tối đa 2 ca), cần xác nhận bằng workbook trước khi coi tổng cộng là chuẩn.
- Mã quản lý được lưu riêng dưới dạng Worker secret `CA_MANAGER_CODE` (32 ký tự); không lưu trong repository hoặc frontend.

## Build và triển khai

Từ thư mục mã nguồn React/Vite, chạy `VITE_DEPLOY_TARGET=github-pages VITE_API_BASE=https://lichca-api.phaivan6593.workers.dev pnpm exec vite build --base=/lichca/`, sau đó đồng bộ nội dung `dist/public/` vào thư mục Pages `lichca/`. Cờ `VITE_DEPLOY_TARGET=github-pages` loại bỏ cấu hình Manus không cần khỏi build tĩnh. Mã Worker và migration nằm tại `cloudflare/`; không đặt roster thật trong mã nguồn hoặc file tĩnh.
