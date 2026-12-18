# Hướng dẫn Cài đặt & Triển khai Ứng dụng di động CC & CNCH (iPhone / iPad / Android)

Ứng dụng được xây dựng theo kiến trúc **1 mã nguồn duy nhất (Single Source of Truth)** — tự động đồng bộ giữa bản Web, bản Offline PC (`TAILIEUCCVACNCH`), bản Mobile PWA và bản iOS Native (`.ipa` / TestFlight).

---

## CÁCH 1 (KHUYÊN DÙNG): Cài App Di Động Trực Tiếp — MIỄN PHÍ 100%, KHÔNG HẾT HẠN, CHẠY OFFLINE

Không cần trả phí Apple Developer ($99/năm), không giới hạn số người trong đội, cài xong trong 5 giây và tự động cập nhật mỗi khi bạn cập nhật tài liệu:

1. **Trên iPhone / iPad (Safari)**:
   - Mở link: `https://classy-klepon-4c6bda.netlify.app/`
   - Nhấn nút **Chia sẻ** (biểu tượng mũi tên lên ở thanh dưới cùng Safari) → chọn **“Thêm vào MH chính” (Add to Home Screen)** → **Thêm**.
   - Ứng dụng có icon riêng (**CC & CNCH – PC07 Đắk Lắk**), thanh điều hướng đáy kiểu iOS (Tổng quan • Thư mục • Tìm nhanh • Trợ lý AI • Cài App), chạy toàn màn hình và **tra cứu Offline 100%** nhờ Service Worker.
2. **Trên Android (Chrome)**:
   - Mở link trên Chrome → nhấn nút **Cài App ngay** (hoặc dấu `⋮` → *Cài đặt ứng dụng*).

---

## CÁCH 2: Xuất file `.ipa` iOS MIỄN PHÍ trên đám mây (Không cần máy Mac)

1. Mở kho GitHub của bạn → tab **Actions** → chọn workflow **`Build iOS App (.ipa) & Upload to TestFlight`**.
2. Nhấn **Run workflow** → giữ `upload_testflight = false` → nhấn **Run workflow**.
3. Sau ~3 phút, tải file **`TaiLieuPCCC-iOS-Offline.ipa`** ở mục **Artifacts**.
4. Cài miễn phí vào iPhone qua **AltStore / SideStore / Sideloadly** (chỉ cần Apple ID miễn phí).

---

## CÁCH 3: Đẩy chính thức lên Apple TestFlight (Tối đa 10.000 người dùng iPhone)

> **Lưu ý quy định của Apple**: Apple TestFlight bắt buộc tài khoản **Apple Developer Program ($99/năm)** — không hỗ trợ miễn phí. Tuy nhiên bạn **không cần mua máy Mac** vì GitHub Actions macOS runner chạy build & upload hoàn toàn miễn phí!

Khi đã có tài khoản Apple Developer Program:
1. Tạo App mới trên [App Store Connect](https://appstoreconnect.apple.com) với Bundle ID `vn.daklak.pc07.tailieupccc`.
2. Vào GitHub Repo → **Settings → Secrets and variables → Actions** → thêm 7 Secrets sau:
   - `APPLE_TEAM_ID`: Team ID (10 ký tự trên developer.apple.com)
   - `APPLE_CERT_P12_BASE64`: Chứng chỉ Apple Distribution `.p12` mã hóa Base64
   - `APPLE_CERT_PASSWORD`: Mật khẩu file `.p12`
   - `APPLE_PROVISIONING_PROFILE_BASE64`: App Store Provisioning Profile `.mobileprovision` mã hóa Base64
   - `KEYCHAIN_PASSWORD`: Chuỗi mật khẩu tạm bất kỳ
   - `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_API_KEY_P8_BASE64`: Khóa API App Store Connect (`.p8` Base64)
3. Vào tab **Actions** → chạy workflow **`Build iOS App (.ipa) & Upload to TestFlight`** với `upload_testflight = true`.
4. Sau ~5 phút, bản dựng xuất hiện trên **TestFlight** → tạo **Public Link TestFlight** gửi thẳng vào nhóm Zalo của đội!
