# Hưng Trí Design

Ứng dụng CAD/BIM nhẹ chạy trực tiếp trong trình duyệt, được xây dựng theo mô hình chức năng của OpenConstructionDesign và mang thương hiệu **Hưng Trí Design**.

## Chức năng đã triển khai

- Vẽ và chỉnh sửa mặt bằng: tường, cửa đi, cửa sổ, phòng, sàn, cột, dầm, ống và ống gió.
- Lưới 500 mm, bắt điểm 100 mm, chọn, kéo di chuyển, chỉnh thuộc tính.
- Quản lý nhiều tầng và cây cấu kiện.
- Phối cảnh 3D dạng axonometric được tạo trực tiếp từ mô hình 2D.
- Bảng thống kê cấu kiện và xuất CSV.
- Lịch sử hoàn tác/làm lại, tự động lưu cục bộ.
- Định dạng dự án `.htd` (JSON), nhập/xuất dự án và xuất mặt bằng SVG.
- Trợ lý lệnh tiếng Việt với quy trình **Bản nháp → Áp dụng/Hủy**.
- PWA/offline sau lần tải đầu tiên.

## Chạy ứng dụng

Không cần cài thư viện:

```bash
python3 -m http.server 8080
```

Mở `http://localhost:8080`. Không nên mở thẳng `index.html` bằng `file://` vì trình duyệt có thể chặn ES modules.

Hoặc:

```bash
npm start
```

## Kiểm thử

```bash
npm test
npm run check
```

## Cấu trúc

- `index.html`: khung giao diện.
- `src/model.js`: mô hình dữ liệu, phép đo, tạo dự án mẫu, bộ phân tích lệnh trợ lý.
- `src/app.js`: canvas 2D/3D, công cụ tương tác, lưu/mở/xuất.
- `src/style.css`: hệ thống giao diện responsive.
- `test/model.test.js`: kiểm thử lõi bằng Node test runner.

## Phạm vi

Đây là bản ứng dụng web độc lập có các quy trình cốt lõi tương đương về ý tưởng; không phải bản sao toàn bộ engine Rust, 144 công cụ, IFC/DWG kernel, MCP hay bộ kiểm tra kỹ thuật của OpenConstructionDesign. Các phần đó là lộ trình phát triển tiếp theo.

## Giấy phép và ghi công

Mã nguồn này phát hành theo **GNU Affero General Public License v3.0 only**. Xem `LICENSE`, `NOTICE` và `ATTRIBUTION.md`.
