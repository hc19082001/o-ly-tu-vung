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

## Ảnh cho từ

App gọi thẳng từ trình duyệt, không cần khóa hay máy chủ:

- Bing: địa chỉ ảnh thu nhỏ theo từ khóa (`tse1.mm.bing.net/th?q=…`). Địa chỉ này không có bộ lọc an toàn kiểm chứng được, app chỉ tự bỏ qua một số từ nhạy cảm. Đây không phải API được Microsoft công bố, có thể ngừng chạy bất cứ lúc nào. Ảnh thường có bản quyền, chỉ nên dùng để tự học.
- Wikimedia Commons: API chính thức, dùng khi xem thêm hoặc khi Bing không trả lời.

## Từ theo trình độ

`app/dict/levels.json` dùng cho phần gợi ý từ mới, dựng bằng `python3 tools/build_levels.py` sau khi dựng từ điển.
