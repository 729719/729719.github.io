# Lịch ca nhân viên — mã nguồn giao diện

Đây là mã nguồn React/Vite dùng để build frontend tĩnh cho `https://729719.github.io/lichca/`. GitHub Pages không chạy Express hoặc database; build bằng `VITE_DEPLOY_TARGET=github-pages VITE_API_BASE=https://lichca-api.phaivan6593.workers.dev pnpm exec vite build --base=/lichca/`. Cờ target bỏ cấu hình Manus khỏi artifact Pages.

## Backend đang sử dụng

API chạy trên Cloudflare Worker `lichca-api`; dữ liệu lịch, phiên đăng nhập, login attempts và revision history nằm trong Cloudflare D1 `lichca-db` qua binding `DB`. Worker source và migration được quản lý tại `../cloudflare/`. API có login, đọc lịch và ghi lịch chỉ dành cho manager; CORS cho origin `https://729719.github.io` và `http://localhost:5173`.

Mã quản lý được lưu riêng trong Worker secret `CA_MANAGER_CODE` (32 ký tự), không đặt trong client bundle, file `.env` công khai hoặc GitHub. Dữ liệu roster thật nằm trong D1, không commit vào source.

Các tệp Express/Drizzle trong bản source chỉ phản ánh backend cũ của ứng dụng và không được GitHub Pages dùng làm API. Không triển khai chúng như dịch vụ lịch ca mới.
