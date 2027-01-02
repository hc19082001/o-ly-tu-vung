# Ô Ly: app học từ vựng tiếng Anh lặp lại ngắt quãng

Web app tĩnh, không cần máy chủ, không cần khóa API. `app/` là toàn bộ phần chạy được.

- Chạy thử: `python3 -m http.server -d app 8000`, mở http://localhost:8000
- Đưa lên mạng: đặt nội dung `app/` lên một chỗ chứa web tĩnh có HTTPS. Khi đó app cài được lên điện thoại và chạy khi mất mạng, sổ từ lưu trong IndexedDB của trình duyệt.
- GitHub Pages: vào Settings → Pages, chọn Source là **GitHub Actions**, rồi vào Actions → "Đưa app lên GitHub Pages" → Run workflow. Từ đó mỗi lần đẩy mã lên `main` app tự cập nhật. Gói GitHub miễn phí cần kho công khai.
- Trên claude.ai: sổ từ lưu trong vùng riêng của người xem (`data/users/<id>/lists/cards`) và đồng bộ giữa các thiết bị. Không có chế độ mất mạng, phát âm bằng giọng đọc của máy.

| File | Việc |
|---|---|
| `app/lib.js` | Lịch ôn FSRS, hàng đợi, chấm đáp án, chọn từ cho game, sao lưu |
| `app/store.js` | Lưu trữ: db của claude.ai hoặc IndexedDB |
| `app/dict.js` | Tra từ điển theo mảnh |
| `app/app.js` | Giao diện |
| `app/sw.js` | Chạy khi mất mạng (chỉ bản tự đặt) |
| `app/photos.js` | Tìm ảnh chụp trên Wikimedia Commons (chỉ bản web riêng) |
| `app/pics.js` | Gợi ý và hiển thị hình minh họa |
| `tools/build_pics.mjs`, `tools/build_syn.py` | Dựng lại `app/pics` |
| `tools/build_dict.py` | Dựng lại `app/dict` từ `eve.jsonl.gz` của [EVE](https://github.com/quangnd159/eve-dictionary/releases) |

Kiểm thử: `node --test test/lib.test.mjs` và `node test/e2e.cjs` (cần Playwright).

Nguồn dữ liệu và giấy phép: [NGUON-DU-LIEU.md](NGUON-DU-LIEU.md).

## Máy tìm ảnh Bing (tùy chọn)

`may-tim-anh/` là chương trình nhỏ chạy trên máy của bạn, dùng thư viện [ddgs](https://github.com/deedy5/ddgs) (MIT) để lấy ảnh từ Bing. Web tĩnh không gọi thẳng Bing được nên cần phần này.

- Windows: mở `Chay-may-tim-anh.bat`, giữ cửa sổ mở, rồi vào Cài đặt → Bật ảnh Bing trong app.
- macOS, Linux: `pip install -r requirements.txt` rồi `python3 may_tim_anh.py`.
- Chỉ nghe ở `127.0.0.1:8777` và chỉ trả lời trang `hc19082001.github.io`. Đổi địa chỉ web thì sửa `ORIGINS`.
- Đây không phải API chính thức của Bing, có thể ngừng chạy khi Bing thay đổi. Ảnh thường có bản quyền, chỉ nên dùng để tự học.
- App không có ảnh Bing thì tự dùng ảnh Wikimedia Commons.
