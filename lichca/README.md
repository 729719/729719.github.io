# Lịch ca

Thư mục này chứa frontend đã build để GitHub Pages phục vụ tại `/lichca/` và mã nguồn trong `source/`. Frontend gọi API tại `https://ca-lam-viec-8aieatwp.manus.space`; dữ liệu lịch được giữ ở backend/database, không đưa roster thật vào repository công khai.

GitHub Pages chỉ phục vụ file tĩnh; xác thực và đồng bộ cần backend API hoạt động. Backend hiện đã cấu hình CORS cho origin `https://729719.github.io`, nhưng nhân viên chỉ dùng được sau khi chủ sở hữu chuyển visibility của app backend sang Public trên thẻ publish. Nhân viên chỉ được đọc lịch; thao tác ghi vẫn do API kiểm tra quyền quản lý.
