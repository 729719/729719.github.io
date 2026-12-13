# Lịch ca — Android cho nhân viên

Đây là APK Android dạng WebView gọn nhẹ, mở giao diện nhân viên đang chạy tại `https://729719.github.io/lichca/`. APK dùng chính website và API hiện tại; không sao chép, tạo bản lưu hay thay đổi dữ liệu lịch. App quản lý Expo/React Native ở `../mobile` được giữ nguyên.

## Giao diện

- Màn mở app nền trắng tối giản với logo và tên “Lịch ca”; tự mờ nhẹ khi lịch tải xong.
- Thanh tiến độ mảnh chỉ hiện khi cần; lỗi mạng có màn thử lại gọn, cùng tông đen-trắng.
- Không thêm thanh điều hướng hay bước giới thiệu riêng; giao diện lịch và đăng nhập vẫn là giao diện web hiện tại.

## Build APK thử nghiệm

Yêu cầu JDK 17 trở lên, Android SDK Platform 36, Build Tools 36.0.0 và Gradle 9.6.0. Đặt `sdk.dir` trong `local.properties` (tệp này không đưa lên Git), sau đó chạy:

```sh
./gradlew assembleDebug
```

APK thử nghiệm được tạo tại `app/build/outputs/apk/debug/app-debug.apk`. Đây là bản debug-signed để cài trực tiếp lên Android, **không phải** bản phát hành Google Play. Bản Google Play cần khóa ký riêng do chủ app quản lý và cấu hình target SDK theo yêu cầu phát hành lúc đăng tải.

## Hành vi và quyền riêng tư

- Cần Internet; nội dung, đăng nhập và lịch luôn lấy từ website/API hiện tại, không hoạt động ngoại tuyến.
- WebView bật JavaScript và DOM Storage vì website dùng React và lưu trạng thái phiên đăng nhập trong trình duyệt.
- Cookie bên thứ ba được bật cho WebView vì các lệnh API có gửi credentials tới Cloudflare Worker khác origin; cookie vẫn được lưu trong vùng riêng của ứng dụng Android.
- Chỉ điều hướng bên trong trang `/lichca` trên `729719.github.io`; liên kết HTTP(S) bên ngoài mở bằng trình duyệt hệ thống.
- Chỉ xin quyền Internet; không yêu cầu quyền ảnh, tệp, danh bạ hoặc vị trí.
- Build APK không đăng nhập API và không tải dữ liệu lịch; app chỉ kết nối với dịch vụ khi người dùng mở APK.
