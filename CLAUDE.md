# CLAUDE.md — portfolio.nblab.id.vn

Portfolio + blog cá nhân của **Nguyễn Nhật Bằng (AI Engineer)**. Site public: https://portfolio.nblab.id.vn
Repo: `github.com/Lilkremxxxx/lilkremxxxx.github.io`, nhánh `main`. Thư mục cha `nhatbang_web/` là một git repo rỗng khác — chỉ làm việc trong thư mục này.

## Kiến trúc (3 phần)

```
Browser ──► https://portfolio.nblab.id.vn  (Cloudflare Tunnel, unit: blog-api-verbaa-cloudflared, hostname cấu hình trên dashboard Cloudflare)
              └─► server-rs/ (Rust, axum)  127.0.0.1:8787  (systemd user unit: blog-backend, chạy từ ~/nhatbang_web/nblab-live)
                    ├─► nblab-live/site/   index.html (site) · admin/index.html (admin) · assets/
                    ├─► uploads/           ảnh + CV
                    └─► PostgreSQL  100.82.138.69:5432 (chính máy minipc này, qua Tailscale)
```

- Bản cũ https://lilkremxxxx.github.io (GitHub Pages) vẫn chạy song song và gọi API qua https://blog-api.verbaa.pp.ua. Hostname này trỏ vào cùng server; **không được bỏ**, vì bài viết và CV trong DB lưu URL tuyệt đối tới nó.
- `api.js`: trên `portfolio.nblab.id.vn` gọi API cùng domain, nơi khác gọi `blog-api.verbaa.pp.ua`.
- DNS của `nblab.id.vn` quản lý trên Cloudflare (nameserver ở Tenten đã trỏ sang Cloudflare).
- `nblab.id.vn` chuyển hướng tạm (307) sang `portfolio.nblab.id.vn` trong `moved()` ở `server-rs/src/main.rs`. Muốn dùng domain gốc cho việc khác: đổi route `nblab.id.vn` của tunnel trên dashboard.

### 1. Frontend public — `index.html` + `assets/`
- **Không có build step, không Tailwind.** CSS thuần: `assets/css/tokens.css` (tokens, `.lens` = vật liệu kính, `.btn`, `.chip`), `site.css` (layout), `article.css` (render block bài viết, dùng chung với admin). JS là ES module: `assets/js/site.js` (router, render, motion), `content.js` (nội dung mặc định EN/VN + `mergeSections`), `blocks.js` (render block, dùng chung), `api.js` (fetch + API base), `scene.js` (nền three.js).
- Thư viện qua CDN có pin version: GSAP 3.13.0 (+ScrollTrigger, SplitText), three 0.170.0 (import động, chỉ tải khi rảnh). Font Nunito (chữ), JetBrains Mono (code), Material Symbols Rounded (subset qua `icon_names=`, **phải sắp xếp abc**; thêm icon mới thì thêm vào danh sách).
- **Trang chủ `/` = "đường hầm" trưng bày sản phẩm và skill cho AI** (`showcase.js` + `tunnel.js`): một đường cuộn cao, màn hình `sticky`; vị trí cuộn → `settle` (dừng ở từng mục) → `spring` → một giá trị `x` duy nhất mà cả chữ lẫn camera 3D cùng đi theo. Mỗi mục trong `projects.items` và `tools.items` là một điểm dừng, link thẳng `/#<slug tên>`. `tunnel.js` vẽ bằng **renderer của `scene.js`** (`setHost`), không tạo WebGL context thứ hai. Đổi giữa đường hầm và nền thường luôn đi qua `setHost`: canvas mờ đi rồi mới đổi hình và sáng lại (`state.fade`), không gán thẳng `host`. Rời trang từ điểm dừng cuối: `leaveTunnel` mở trang mới khi camera còn đang bay. Việc nặng không được rơi vào lúc bay: trang About được dàn sẵn khi đứng ở điểm cuối (`.is-ready`), chỉ section đang mở được gắn reveal ngay, phần còn lại gắn sau khi trang đứng yên (`armReveals`), kính mờ tắt trong lúc trang hiện ra (`.is-arriving`). Không có GSAP hoặc reduced-motion, hoặc màn hình thấp hơn 480px (điện thoại nằm ngang) → `.tunnel--flat`: danh sách thường, video không tự chạy.
- **Các trang nội dung** nằm trong view `#view-about`: `#about #education #project #papers #skill #writing`. Routes `/about` (menu: Experience) `/education` `/project` `/research` (`/papers` là địa chỉ cũ) `/skill` cuộn tới section; `/projects/<slug tên>` là trang riêng của một dự án (`showProject`), dùng để gửi link; `/contact` cuộn tới chân trang (`#site-footer`, có ở mọi trang trừ trang chủ); `/blog`, `/blog/:slug` là view riêng. `/admin/blog` (cũ) chuyển tới `/admin/`. Link nội bộ cần class `nav-link`.
- **`tools` ("AI developer tools", skill tự làm cho AI agent) khác `skills` (kỹ năng chuyên môn)**: hai section và hai form admin riêng. Mỗi công cụ có ví dụ `input`/`output`.
- **Số ở đầu trang chủ** (`hero.stats`) phải khớp với dự án và danh sách bài báo bên dưới (`check-showcase.mjs` kiểm tra hai số đếm được). Tác giả, abstract, DOI của bài báo chỉ ghi khi có bản thật; thiếu thì để trống, trang tự ẩn.
- **Clip giới thiệu**: `assets/demo/<tên>.mp4` tỉ lệ 2:1, 1920×960, kèm ảnh bìa cùng tên `.webp`. Dự án lưu trong DB trước khi có field mới (`shape`, `video`, `liveUrl`, `facts`) tự lấy từ mặc định theo tên (`mergeSections`).
- **Thẻ project** (`/project`): ảnh bìa của clip, số chính `facts: [{ value, label }]` (2–3 số, chỉ lấy từ `bullets`; dự án không có số liệu thật thì bỏ trống), rồi tới `bullets`. Thẻ dính phải đọc được trọn trên màn hình 1366×768.
- **Nguồn clip** ở `clips/` (không lên web): mỗi clip một file HTML, dựng bằng HyperFrames. Bố cục viết trên khung 1200×600, `common.css` phóng 1,6 lần khi xuất để chữ nét. Sân khấu 3D dùng chung ở `stage.js` + `stage.css` (máy tính bảng, điện thoại, tờ giấy, thẻ; máy quay đứng yên ở từng nhịp; chữ lớn bên trái): mỗi clip chỉ khai báo màn hình HTML, `beats`, `taps` và `draw(t)`. Mọi hình là hàm của thời gian, khung cuối phải trùng khung đầu. Chữ và số trên màn hình lấy từ app/skill thật (ghi nguồn ở đầu mỗi script); không đưa tên tài khoản vào clip.
- **Hai clip có cách dựng riêng** (chữ trong clip đều bằng tiếng Anh): Verba (`verba.html`) là hai mảng màu trượt, iPad và iPhone phẳng, không dùng `stage.play`; Invera (`invera.html` + `desk.js`) là bàn luyện phỏng vấn nhìn từ trên xuống bằng three.js: iPad, giấy nhớ, bút chì, laptop có webcam và mic. Màn hình vẫn là HTML thật nằm dưới canvas, canvas khoét lỗ đúng chỗ màn hình.
- **Xuất clip**: cài ngoài repo `npm i hyperframes@0.10.74 esbuild@0.28.2 three@0.188.0`, chạy `sh clips/stage.build.sh <chỗ cài>`, rồi `cd clips && HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 <chỗ cài>/node_modules/.bin/hyperframes render . -c verba.html --fps 60 --crf 6 -w 2 -o <chỗ tạm>/verba.mp4 --quiet` (vẽ 3D bằng CPU, khoảng 10 phút một clip, Invera lâu hơn), nén cho web `ffmpeg -i <chỗ tạm>/verba.mp4 -c:v libx264 -preset slower -crf 26 -refs 4 -level 4.2 -x264-params aq-mode=3 -pix_fmt yuv420p -movflags +faststart -an ../assets/demo/verba.mp4`, rồi cắt khung ở giây 1,5 của bản tạm làm ảnh bìa `.webp`. Xem lại từng khung sau khi xuất: đôi khi một khung bị vẽ thiếu màn hình; xuất lại đoạn đó bằng `--start`/`--end` rồi ghép vào.
- **Clip Deck** (`clips/deck.*`) là bản gốc của sân khấu đó, dùng giao diện thật của repo `Your_own_stream_deck`: tải repo đó về, cài thêm `motion@15.0.3`, chạy `sh clips/deck.build.sh <repo Deck> <chỗ cài>`, rồi xuất và nén như trên.
- **Project mới**: danh sách project trên web thật nằm trong DB (section `projects`) và thay hẳn danh sách mặc định; thêm vào `content.js` xong phải thêm cả trong trang quản trị.
- **Cách cài skill**: `tools.install` là danh sách công cụ `{name, hint, commands[]}`; mỗi công cụ một ô, lệnh chỉ hiện khi bấm. Chỉ ghi lệnh đã chạy thử.
- **Dừng cuộn trang chủ**: `armSnap()` (site.js) cho trang trôi nốt tới mục kế theo hướng cuộn khi tay dừng giữa hai mục; gần một mục thì đứng yên. Khi bấm link, `state.jump` giữ đích đến: máy chậm làm cuộn bị khựng, không có nó trang sẽ dừng ở mục kế bên. `paint()` (showcase.js) bỏ qua độ lệch nhỏ để chữ không bị nghiêng/mờ khi đứng yên. Chữ mở đầu (`playHeroIntro`) dùng chung một kiểu trượt; cảnh 3D chỉ nạp sau khi chữ hiện xong.
- **Cảnh kết trang chủ** (`.stop--end`): điểm dừng cuối là vòng cổng với các liên kết và trang chủ hết ở đó: khối liên hệ (`#site-footer`) chỉ có ở cuối các trang khác, `/contact` mở cuối trang About; bấm thì `leaveTunnel()` bay qua vòng rồi mới mở trang.
- **Trang About**: điểm sáng ở dòng thời gian chạy theo cuộn (`REVEALS.about`), thẻ project dính và xếp chồng trên màn hình từ 901×700 (`REVEALS.project`). Hiệu ứng theo cuộn ở đây chỉ đổi `transform`/`opacity` trên lớp riêng (`will-change`); đổi biến CSS hay màu theo cuộn làm cả thẻ bị vẽ lại mỗi khung hình. `experience[].description`: mỗi dòng là một ý.
- **Tìm kiếm** (`search.js`, phím `/` hoặc Ctrl+K): MiniSearch 7.3.0 qua CDN, chỉ tải khi mở; bỏ dấu tiếng Việt, tìm cả hai ngôn ngữ. Kiểm tra nhanh logic: `node scripts/check-showcase.mjs`.
- **Deep link:** server Rust trả thẳng `index.html` cho các route trong `SPA_ROUTES` (`server-rs/src/files.rs`; **thêm route mới ở `parseRoute` thì thêm cả ở đó**). Path lạ, và mọi path trên GitHub Pages, đi qua `404.html`: lưu path vào `sessionStorage['spa:redirect']`, `site.js` khôi phục.
- **Nội dung trang chủ**: render từ `SITE_DEFAULTS` ngay lập tức; intro chỉ chờ font, không chờ API. `GET /api/site` trả lời lúc nào thì `applySiteContent()` ghép đè lúc đó (đang chạy intro thì đợi intro xong), chỉ vẽ lại section có HTML thay đổi (`draw()`). API lỗi → vẫn hiện nội dung mặc định.
- **Motion**: intro hero (SplitText), reveal riêng cho từng section (ScrollTrigger, `once`), chuyển view bằng GSAP. Mọi thứ tắt khi `prefers-reduced-motion`; nội dung không bao giờ bị ẩn nếu JS lỗi (lớp `motion-ok` + failsafe 2.5s trong `<head>`).
- **Nền 3D (`scene.js`)**: point cloud morph **theo vị trí cuộn** (scroll-scrub, `updateSceneFromScroll()` trong site.js) giữa các hình theo `data-shape` của từng `<section>` (aizawa → network → thomas → helix → galaxy; trang chủ dùng `tunnel.js`; blog/bài viết dùng một `galaxy` xuyên suốt ở chế độ calm (`setCalm`, `READING_FOCUS` trong site.js: chậm, ít glow, không sóng/không hiệu ứng chuột); `core` lúc khởi động — điểm sinh theo thứ tự quỹ đạo để xung sáng chạy dọc đường cong; preview từng hình: tạo trang tạm import `startScene` rồi `scrub(name, name, 0)`). Có sóng "forward pass" khi đổi section, con trỏ đẩy điểm, click tạo gợn sóng, camera "lao vào" khi đổi route. Vị trí/độ sáng từng section ở `SECTION_FOCUS`. Tạm dừng khi tab ẩn, ít điểm hơn trên mobile/máy ≤2 nhân, khung tĩnh khi reduced-motion. Không có WebGL 2, không tải được three.js hoặc mất context → `showStill()` thay canvas bằng ảnh `assets/scene/*.webp`.
- **Hiệu năng cảm ứng** (`pointer: coarse`): ít điểm hơn (nền: 2800 điện thoại / 3600 tablet; đường hầm: 3500 + 1500 mỗi biểu tượng), DPR ≤1.25, vẽ cách frame khi đang vuốt, tự hạ DPR nếu frame chậm; panel nội dung dùng kính tint không `backdrop-filter` (chỉ nav/dock còn blur) — mỗi lớp backdrop-filter là một pass đọc-lại mỗi frame, chi phí gần như không phụ thuộc bán kính. Đo bằng Chrome giả lập + CPU throttle 4×: điện thoại 64→196 frame/lượt cuộn, iPad 37→131.
- **Kính (liquid glass)**: `.lens` gần trong suốt (3.5% trắng, `blur(7px) saturate(185%) brightness(0.78)`), viền sáng `::before` xoay theo `--sheen-angle` (site.js cập nhật khi cuộn). Thẻ trong `#view-about` mờ và tối hơn (`brightness(0.5)`, blur 16px; cảm ứng: nền 70%) để đám điểm 3D chạy phía sau không tranh với chữ. Nav/dock/bài đọc dùng biến `--glass`/`--glass-blur` riêng, đậm hơn để dễ đọc.
- **Reveal khi cuộn**: mỗi section một `gsap.context` (`REVEALS` + `setupReveals(ids)`). Render lại section nào thì gọi `setupReveals(['id'])` cho đúng section đó — không gọi lại `gsap.from()` trên phần tử đang ẩn.
- **Blog**: code block chỉ hiện dưới heading kiểu Method/Implementation/… (`isCodeVisibleInSection`). Thứ tự ghim và bài ẩn lấy từ section `blog` (`{ featured: [slug], hidden: [slug] }`, chỉnh ở admin "Blog listing"; mặc định trong `content.js`).
- **Bài viết song ngữ**: bản tiếng Việt là một bài riêng có slug kết thúc bằng `-vi` (ví dụ `finstar` và `finstar-vi`). Danh sách chỉ hiện bản đúng ngôn ngữ đang chọn (`postVersion` trong site.js); ghim/ẩn dùng slug gốc. Số phút đọc trên trang bài viết tính từ block (`estimateReadingMinutes`); số lưu trong DB chỉ dùng khi bài không có block.
- **i18n**: field nội dung là chuỗi hoặc `{ en, vn }` (`localize`), chuỗi giao diện ở `UI` trong `content.js`. Lưu lựa chọn ở `localStorage['preferred_lang']`.

### 2. Admin — `admin/index.html` + `assets/js/admin.js` + `assets/css/admin.css`
- Đăng nhập mật khẩu → token có hạn (12h) lưu `localStorage['admin_session']`. Hash routes: `#/posts`, `#/posts/new`, `#/posts/edit/:slug`, `#/tags`, `#/media`, `#/site/:key` (gồm `#/site/blog` = Blog listing).
- **Ảnh**: upload trong block ảnh, ô cover, hoặc trang Media → lưu trên mini PC ở `uploads/` (gitignored, đổi bằng `UPLOAD_DIR`), phục vụ tại `https://blog-api.verbaa.pp.ua/uploads/<file>`; URL tuyệt đối được ghi vào bài. Thư mục `uploads/` không nằm trong git; được backup hằng ngày cùng database (xem Trạng thái vận hành).
- **CV/Resume** (`#/cv`): upload PDF (≤10MB, kiểm tra `%PDF-`) → lưu `uploads/cv/<yyyymmdd>-<hex>--<Ten_file>.pdf`, phục vụ với `Content-Disposition: attachment` theo tên sau `--`; trang admin tự đặt `social.cvUrl` = URL bản mới. Trên `portfolio.nblab.id.vn` mọi nút Resume/Download CV trỏ tới `/cv.pdf`: server (`active_cv` trong `files.rs`) đọc `social.cvUrl` rồi trả đúng bản đó, nên địa chỉ không đổi khi thay CV. Trên GitHub Pages các nút đọc thẳng `social.cvUrl` (nút hero dùng nó khi link trống hoặc là đường dẫn PDF cũ trong repo). "Use repo file" quay về `/Nguyen_Nhat_Bang_AI_Engineer.pdf`.
- Form section sinh từ schema `SECTIONS` trong `admin.js` — **thêm field vào trang chủ thì sửa cả `SITE_DEFAULTS` (content.js), `SECTIONS` (admin.js) và hàm render trong site.js.**
- `?api=` chỉ có hiệu lực trên localhost (chặn phishing đổi API khi đăng nhập).

### 3. Backend — `server-rs/` (Rust: axum + tokio-postgres)
- `main.rs` (route, bài viết, tag, section; JSON do Postgres dựng sẵn), `auth.rs` (mật khẩu, token, giới hạn đăng nhập), `files.rs` (upload, phục vụ file tĩnh). Chỉ nghe trên localhost. `server/` là bản Express cũ, chỉ giữ để quay lại khi cần.
- Public: `GET /api/health` · `GET /api/blog/posts?status=published` · `GET /api/blog/posts/:slug` (chỉ bài published) · `GET /api/blog/tags` · `GET /api/site` · `GET /uploads/:file`
- CV (admin): `POST /api/admin/cv?name=` (body = PDF), `GET /api/admin/cv`, `DELETE /api/admin/cv/:name`.
- Media (admin): `POST /api/admin/uploads?name=` (body = file ảnh, Content-Type ảnh, ≤6MB, kiểm tra magic bytes PNG/JPG/WebP/GIF), `GET /api/admin/uploads`, `DELETE /api/admin/uploads/:name`.
- Admin (`Authorization: Bearer <token>` hoặc `x-admin-key` nếu đặt `ADMIN_API_KEY`): `POST /api/admin/login` (giới hạn 5 lần sai/15 phút/IP), `GET /api/admin/session`, posts `status=draft|archived|all`, `POST/PUT/DELETE /api/blog/posts`, `GET /api/blog/tags?scope=all`, `PATCH/DELETE /api/blog/tags/:slug` (đổi tên trùng = gộp), `PUT/DELETE /api/site/:key`.
- Không cấu hình auth → các route admin trả 503 (fail closed). CORS theo `CORS_ORIGINS`. Lỗi trả JSON qua `ApiError`.
- Đặt mật khẩu: `npm run admin:set-password` (ghi `ADMIN_PASSWORD_HASH` scrypt + `ADMIN_TOKEN_SECRET` vào `.env`). Đổi mật khẩu = thu hồi mọi token.
- Server **không** tự đọc `.env` — systemd dùng `EnvironmentFile` (file `.env` và `uploads/` vẫn nằm ở `~/nhatbang_web/Lilkremxxx.github.io`). Chạy tay cần thêm `SITE_DIR` và `UPLOAD_DIR`.

### 4. Database — `db/`
- `schema.sql`: `blog_posts`, `blog_tags`, `blog_post_tags`, `blog_assets` (chưa dùng), `site_sections (key, data JSONB, updated_at)`.
- Migrations: `001_add_content_blocks.sql`, `002_site_sections.sql`. `seed.sql`: 3 bài (seed không gắn tag vào bài).
- Lệnh: `npm run db:schema` / `db:migrate:content-blocks` / `db:migrate:site-sections` / `db:seed`.

### Dev local
- `npm run dev:static` (cổng 5500, giả lập GitHub Pages) + API ở 8787, mở `http://localhost:5500/?api=http://localhost:8787`. Chi tiết: `docs/blog-admin.md`.

### Deploy
- **portfolio.nblab.id.vn**: trên minipc, trong `~/nhatbang_web/nblab` (clone sạch của repo): `git pull --ff-only`, rồi `bash scripts/deploy.sh` (chỉ file tĩnh, có hiệu lực ngay) hoặc `bash scripts/deploy.sh --server` (test + build Rust trong container, thay binary, restart). Script lấy từ commit `HEAD`, không lấy file chưa commit. Bản trước nằm ở `nblab-live/site.old` và `nblab-live/nblab-server.old`.
- Cache: trình duyệt luôn hỏi lại HTML/JS/CSS, Cloudflare giữ bản sao JS/CSS/ảnh 10 phút, nên bản mới có thể lên chậm tới 10 phút (muốn ngay thì Purge Cache trên dashboard). Zone `nblab.id.vn` phải để Browser Cache TTL = *Respect Existing Headers*, nếu không Cloudflare đè thành 4 giờ.
- **GitHub Pages** (bản cũ): push `main` → workflow `.github/workflows/pages.yml` copy `index.html 404.html admin assets *.pdf *.png` sang nhánh `gh-pages`.
- File/thư mục frontend mới ở gốc repo (ngoài `assets/`, `admin/`) **phải thêm vào cả `scripts/deploy.sh` và bước `cp` của workflow**. `docs/`, `db/`, `server/`, `server-rs/`, các file .md không được phục vụ trên site.
- Repo public — không bao giờ ghi secret vào bất kỳ file nào được commit.

## Phạm vi (tránh out of scope)

**Trong phạm vi**
- UI/UX trang chính (home, about, education, project, skill, contact, blog list, blog post).
- Trang admin quản trị nội dung: bài viết blog, tag, và nội dung các section của trang chính.
- API Express + schema Postgres phục vụ hai mục trên.
- Redesign: **glassmorphism là chủ đạo + motion đẹp** (GSAP), responsive, tôn trọng `prefers-reduced-motion`.

**Ngoài phạm vi — không đụng nếu không được yêu cầu rõ**
- `Project/` (2.8 GB, untracked): code ML/paper gốc (stroke prediction, lung cancer). Chỉ đọc để lấy nội dung bài viết; **không commit, không sửa**.
- Các service khác trên minipc (invera, verbaa, taskmanage, nextcloud, cloudflared của project khác…), cấu hình `~/.config/*/cloudflared.yml`.
- Vercel, đổi framework/thêm build tool (React, Vite…) khi chưa được đồng ý.
- Nội dung CV/kinh nghiệm/học vấn: giữ nguyên chữ, chỉ đổi trình bày — trừ khi được bảo sửa.
- `.env`: không đọc giá trị, không in, không commit.

## Quy ước
- Commit theo kiểu `feat: …` / `fix: …` / `chore: …` / `ci: …` (xem `git log`).
- Kế hoạch nhiều bước lưu ở `docs/superpowers/plans/YYYY-MM-DD-<tên>.md` — nhưng nhớ thư mục này bị publish.
- Chuỗi giao diện mới: thêm vào cả `UI.en` và `UI.vn` (content.js), gắn bằng `data-ui` hoặc `ui()`.
- Escape mọi dữ liệu từ API bằng `escapeHtml` / `escapeAttribute` trước khi chèn vào `innerHTML`.
- Trước khi báo "xong": mở site thật bằng trình duyệt (xem skill `playwright-cli` / `browser-use`), chụp màn hình desktop + mobile.

## Skill dùng cho dự án — `.agents/skills/`
| Việc | Skill |
|---|---|
| Định hướng/đánh giá/polish UI | `impeccable`, `make-interfaces-feel-better`, `design-system` |
| Motion | `motion-design` (nguyên tắc), `gsap-core`, `gsap-timeline`, `gsap-scrolltrigger`, `gsap-plugins` (SplitText, Flip…), `gsap-utils`, `gsap-performance` |
| Nền 3D sau lớp kính | `threejs-fundamentals`, `threejs-geometry`, `threejs-materials`, `threejs-shaders`, `threejs-interaction` |
| Admin API / DB / auth | `backend-patterns`, `api-design`, `postgres-patterns`, `security-review` |
| Kiểm tra trên trình duyệt | `playwright-cli`, `browser-use` (Chrome headless sẵn ở `127.0.0.1:9222`, env `BU_CDP_URL`) |
| Trước khi báo hoàn thành | `verification-before-completion` |

GSAP dùng bản vanilla qua CDN (không có skill React/Vue vì dự án không dùng framework).

## Quyết định đã chốt với chủ repo (2026-10-17)
- Admin tách thành trang riêng `/admin/` (file `admin/index.html`), có màn đăng nhập mật khẩu → server cấp token có hạn. Bỏ kiểu dán API key vào localStorage.
- Admin sửa được **blog + mọi section trang chính** (hero, about/kinh nghiệm, education/chứng chỉ, project, skill, contact). Nội dung lưu DB; trang chính giữ nội dung tĩnh làm fallback khi API lỗi.
- Style: giữ palette tối + cyber lime + xanh, glassmorphism chủ đạo, motion GSAP, **nền 3D three.js** nhẹ sau lớp kính (có fallback tĩnh cho mobile yếu / `prefers-reduced-motion`).
- Chủ repo **tự xử lý database** — không tự tạo lại / seed DB production.

## Trạng thái vận hành (2026-10-17)
- Database `nhatbang-web` đã tạo lại từ `schema.sql` + `seed.sql`, owner là user riêng `nhatbang_web` (không phải superuser). Blog không còn dùng user `cloud`.
- **Backup tự động**: `blog-backup.timer` (systemd user, 03:30 hằng ngày, chạy bù khi máy tắt) gọi `scripts/backup.sh` → `~/backups/nhatbang-web/`: `db-<stamp>.dump` (pg_dump custom) + `uploads-<stamp>.tar.gz` (ảnh + CV), giữ 14 ngày. Unit nằm trong `systemd/`. Đã thử khôi phục thành công (2026-10-17). Backup cùng ổ đĩa — chưa có bản sao ngoài máy.
- Mật khẩu admin lưu ở `~/.config/blog/admin-password.txt` (quyền 600, ngoài repo). Đổi bằng `npm run admin:set-password` rồi restart `blog-backend`.
- `ADMIN_API_KEY` đã đổi; key cũ bị lộ không còn hiệu lực.
- Postgres (container `postgres`, `~/docker/docker-compose.yml`) chỉ còn nghe trên `127.0.0.1` và IP Tailscale `100.82.138.69` (đã bỏ cổng công khai IPv4/IPv6). User service `postgres-tailscale-guard` khởi động lại container sau khi Tailscale có IP lúc boot.
- **Còn mở (chủ repo quyết định để sau):** mật khẩu superuser `cloud` từng lộ trong lịch sử git vẫn chưa đổi vì nhiều dự án khác dùng chung; hiện chỉ truy cập được từ máy này và tailnet.
- Tunnel công khai `blog-api.verbaa.pp.ua` chạy bằng unit `blog-api-verbaa-cloudflared` (ngoài repo); repo chỉ còn `systemd/blog-backend.service` + `blog.target`. Từ 2027-01-01 cùng tunnel này phục vụ `nblab.id.vn`.
