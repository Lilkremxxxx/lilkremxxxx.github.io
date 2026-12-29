// Default home-page content. The admin overrides any section through the API;
// these values are shown whenever a section was never saved or the API is unreachable.
// Text fields are either a plain string or { en, vn } (vn falls back to en when empty).

export const SITE_DEFAULTS = {
  hero: {
    status: { en: 'Available for new opportunities', vn: 'Sẵn sàng cho cơ hội mới' },
    name: 'Nguyen Nhat Bang',
    role: { en: 'AI Engineer', vn: 'Kỹ sư AI' },
    claim: {
      en: 'Building scalable LLM architectures, computer vision systems, and autonomous agents for next-generation digital ecosystems.',
      vn: 'Xây dựng kiến trúc LLM có khả năng mở rộng, hệ thống thị giác máy tính và các AI agent tự trị cho hệ sinh thái kỹ thuật số thế hệ mới.'
    },
    // Empty href = the active CV (social.cvUrl, managed on the admin Resume / CV page).
    primaryCta: { label: { en: 'Download CV', vn: 'Tải CV' }, href: '' },
    secondaryCta: { label: { en: 'Contact me', vn: 'Liên hệ' }, href: '/contact' }
  },
  about: {
    title: { en: 'About me & experience', vn: 'Giới thiệu & kinh nghiệm' },
    intro: {
      en: 'AI Engineer transitioning from no-code workflows to pure-code AI development. Experienced in building ML/DL models, custom LLM architectures (DeepSeek), Speech-to-Text pipelines, and scalable FastAPI microservices.',
      vn: 'Kỹ sư AI chuyển đổi từ quy trình làm việc no-code sang phát triển AI pure-code. Có kinh nghiệm xây dựng các mô hình ML/DL, kiến trúc LLM tùy chỉnh (DeepSeek), đường ống Speech-to-Text và các microservices FastAPI có khả năng mở rộng.'
    },
    experience: [
      {
        role: { en: 'AI Engineer', vn: 'Kỹ sư AI' },
        org: '10 Group Vietnam',
        period: 'Jul 2025 – Dec 2025',
        place: 'Remote, Part-time',
        description: {
          en: 'Sales and internal chatbots with RAG and LangGraph\n10+ n8n workflows moved to Python in two weeks, about 20 APIs\nBackend for file upload, data processing and database queries',
          vn: 'Chatbot bán hàng và nội bộ bằng RAG, LangGraph\nChuyển hơn 10 workflow n8n sang Python trong hai tuần, khoảng 20 API\nBackend tải tệp, xử lý dữ liệu và truy vấn database'
        }
      },
      {
        role: { en: 'Data Scientist / AI Automation Intern', vn: 'Thực tập sinh Khoa học Dữ liệu / Tự động hóa AI' },
        org: 'Insight Data',
        period: 'Aug 2025 – Dec 2025',
        place: 'Hanoi, Vietnam',
        description: {
          en: 'Models that predict house prices per square metre\nChatbot that answers questions about company policy\nAutomatic CV screening, about 30 CVs a day',
          vn: 'Mô hình dự đoán giá nhà theo mét vuông\nChatbot trả lời về chính sách công ty\nTự động sàng lọc CV, khoảng 30 CV mỗi ngày'
        }
      },
      {
        role: { en: 'Computer Vision Data Annotator', vn: 'Gắn nhãn dữ liệu thị giác máy tính' },
        org: 'Alchera Vietnam',
        period: 'Sep 2025 – Oct 2025',
        place: 'Remote, Freelance',
        description: {
          en: 'Labelled parking spaces in Korean image datasets\nDrew bounding boxes with LiDAR data',
          vn: 'Gắn nhãn chỗ đậu xe trong bộ ảnh Hàn Quốc\nVẽ bounding box với dữ liệu LiDAR'
        }
      }
    ]
  },
  projects: {
    title: { en: 'Featured projects', vn: 'Dự án nổi bật' },
    items: [
      {
        name: 'FinSTAR',
        url: 'https://github.com/Lilkremxxxx/Finstar',
        postUrl: '/blog/finstar',
        liveUrl: '',
        shape: 'market',
        video: '/assets/demo/finstar.mp4',
        caption: { en: 'Real numbers from the FinSTAR web app, redrawn larger', vn: 'Số liệu thật từ web FinSTAR, vẽ lại cho to' },
        badge: '',
        role: 'Tech Lead / AI Engineer',
        period: 'Sep 2026 – Dec 2026',
        stack: ['Python', 'PyTorch', 'LightGBM', 'Qwen2.5', 'LoRA'],
        bullets: [
          { en: 'Forecasts whether 48 HOSE stocks beat or lag the market over 5 sessions, with Vietnamese explanations.', vn: 'Dự báo 48 cổ phiếu HOSE mạnh hơn hay yếu hơn thị trường trong 5 phiên, kèm lời giải thích tiếng Việt.' },
          { en: 'Built a leakage-safe, point-in-time dataset of 79,676 stock-days from prices, news, macro, financial and ESG reports.', vn: 'Xây bộ dữ liệu point-in-time chống rò rỉ gồm 79.676 mẫu cổ phiếu-ngày từ giá, tin tức, vĩ mô, báo cáo tài chính và ESG.' },
          { en: 'Trained LightGBM and multi-task Qwen2.5 LoRA models; fine-tuned an explainer passing 97.4% of automatic format and number checks.', vn: 'Huấn luyện LightGBM và Qwen2.5 LoRA đa nhiệm; tinh chỉnh mô hình giải thích đạt 97,4% bộ kiểm tra tự động về cấu trúc và số liệu.' },
          { en: 'Benchmarked 500+ neural time-series runs (LSTM, TCN, PatchTST) against LightGBM on walk-forward folds.', vn: 'So sánh hơn 500 lượt chạy mạng chuỗi thời gian (LSTM, TCN, PatchTST) với LightGBM trên các fold walk-forward.' },
          { en: 'Deployed a nightly live benchmark with SHA-256-sealed forecasts, scored against a Gemini web-search agent.', vn: 'Triển khai benchmark trực tiếp hằng đêm, dự báo được niêm phong bằng SHA-256 và so với agent Gemini có tìm kiếm web.' }
        ]
      },
      {
        name: 'Invera',
        url: 'https://github.com/Lilkremxxxx/Invera-AI_Interview_Practice_Platform',
        postUrl: '',
        liveUrl: 'https://invera.pp.ua',
        shape: 'mic',
        video: '/assets/demo/invera.mp4',
        caption: { en: 'Real session from the app, redrawn larger', vn: 'Phiên dùng thật trong ứng dụng, vẽ lại cho to' },
        badge: '',
        role: 'Tech Lead / AI Engineer',
        period: 'Jan 2026 – Jun 2026',
        stack: ['Python', 'FastAPI', 'DeepSeek', 'Vosk', 'MediaPipe'],
        bullets: [
          { en: 'AI mock-interview platform with speech-to-text and LLM scoring, with 400+ registered users.', vn: 'Nền tảng phỏng vấn thử bằng AI với chuyển giọng nói thành văn bản và chấm điểm bằng LLM, hơn 400 người dùng đăng ký.' },
          { en: 'Built FastAPI services for DeepSeek scoring and streaming Vosk speech-to-text at under 300 ms p95 latency.', vn: 'Xây các dịch vụ FastAPI cho chấm điểm bằng DeepSeek và nhận dạng giọng nói Vosk dạng luồng, độ trễ p95 dưới 300 ms.' },
          { en: 'Designed prompt pipelines, scoring algorithms, transcript cleaning, and MediaPipe/NLP telemetry for evaluation.', vn: 'Thiết kế luồng prompt, thuật toán chấm điểm, làm sạch bản ghi và telemetry MediaPipe/NLP để đánh giá.' },
          { en: 'Added MediaPipe webcam telemetry (gaze, blinking, posture) and spoken Vietnamese/English TTS feedback.', vn: 'Thêm telemetry webcam bằng MediaPipe (ánh nhìn, chớp mắt, tư thế) và phản hồi giọng nói TTS tiếng Việt/Anh.' }
        ]
      },
      {
        name: 'Verba',
        url: 'https://github.com/Lilkremxxxx/Verba-AI-Meeting-Recognition',
        postUrl: '',
        liveUrl: '',
        shape: 'voice',
        video: '/assets/demo/verba.mp4',
        caption: { en: 'Real session from the app, redrawn larger', vn: 'Phiên dùng thật trong ứng dụng, vẽ lại cho to' },
        badge: '',
        role: 'AI Engineer',
        period: 'Jan 2026 – Apr 2026',
        stack: ['Python', 'FastAPI', 'PostgreSQL', 'PhoWhisper', 'Gemini API'],
        bullets: [
          { en: 'Users register, upload meeting audio, track processing, and use a synchronized player to edit/export results.', vn: 'Người dùng đăng ký, tải lên âm thanh cuộc họp, theo dõi quá trình xử lý và sử dụng trình phát đồng bộ để chỉnh sửa/xuất kết quả.' },
          { en: 'Integrated PhoWhisper/faster-whisper for speech-to-text, stored in PostgreSQL.', vn: 'Tích hợp PhoWhisper/faster-whisper để chuyển đổi giọng nói thành văn bản, lưu trữ trong PostgreSQL.' },
          { en: 'Speech is summarized via Gemini API into summary, decisions, tasks, and deadlines.', vn: 'Giọng nói được tóm tắt qua Gemini API thành tóm tắt, quyết định, công việc và thời hạn.' }
        ]
      },
      {
        name: 'Deck',
        url: 'https://github.com/Lilkremxxxx/Your_own_stream_deck',
        postUrl: '',
        liveUrl: '',
        shape: 'deck',
        video: '/assets/demo/deck.mp4',
        caption: { en: 'The real interface with sample data', vn: 'Giao diện thật với dữ liệu mẫu' },
        badge: '',
        role: 'Personal project',
        period: 'Dec 2026',
        stack: ['Rust', 'JavaScript', 'Axum', 'WebSocket', 'WebView2'],
        bullets: [
          { en: 'Turns an old iPad, iPhone or Android device into a Stream Deck for a Windows PC, over home Wi-Fi.', vn: 'Biến iPad, iPhone hoặc máy Android cũ thành Stream Deck, bảng điều khiển cho PC Windows qua Wi-Fi nhà.' },
          { en: 'Controls the mic, volume and media, runs shortcuts and multi-step macros, and switches pages when an app comes to the front.', vn: 'Điều khiển mic, âm lượng, nhạc; chạy phím tắt và macro nhiều bước; tự đổi trang khi một ứng dụng lên phía trước.' },
          { en: 'Watches several computers, their services, links and unread Gmail, and alerts every device when something stops answering.', vn: 'Theo dõi nhiều máy tính, dịch vụ, đường link và Gmail chưa đọc; báo lên mọi thiết bị khi có thứ ngừng trả lời.' },
          { en: 'Devices need only a browser: they send button IDs, while shortcuts, macros and links stay on the PC.', vn: 'Thiết bị chỉ cần trình duyệt: chúng chỉ gửi mã nút, còn phím tắt, macro và đường link nằm lại trên PC.' }
        ]
      }
    ]
  },
  // AI skills made by the owner (repo Bang-Skills). Not the same thing as `skills`, the technical skill list.
  tools: {
    title: { en: 'AI skills', vn: 'Skill cho AI' },
    install: [
      { name: 'Codex', hint: { en: 'Run these in a terminal, then open a new Codex session.', vn: 'Chạy lần lượt trong terminal, rồi mở phiên Codex mới.' }, commands: ['codex plugin marketplace add Lilkremxxxx/Bang-Skills', 'codex plugin add bang-skills@bang-skills'] },
      { name: 'Antigravity', hint: { en: 'Run this in a terminal (Antigravity CLI), then open a new session.', vn: 'Chạy trong terminal (Antigravity CLI), rồi mở phiên mới.' }, commands: ['agy plugin install https://github.com/Lilkremxxxx/Bang-Skills'] },
      { name: 'Claude', hint: { en: 'Send these to Claude Code one at a time, then open a new session.', vn: 'Gửi từng dòng cho Claude Code, rồi mở phiên mới.' }, commands: ['/plugin marketplace add Lilkremxxxx/Bang-Skills', '/plugin install bang-skills@bang-skills'] }
    ],
    items: [
      {
        name: 'Bang-Humanizer',
        url: 'https://github.com/Lilkremxxxx/Bang-Skills/tree/main/skills/bang-humanizer',
        summary: { en: 'Rewrites AI-sounding text so it reads naturally, in English or Vietnamese. Numbers, names and quotes stay as they are.', vn: 'Viết lại văn bản có giọng AI cho tự nhiên, tiếng Anh hoặc tiếng Việt. Số liệu, tên và trích dẫn giữ nguyên.' },
        shape: 'rewrite',
        video: '/assets/demo/humanizer.mp4',
        caption: { en: 'The worked example from the skill', vn: 'Ví dụ mẫu có sẵn trong skill' }
      },
      {
        name: 'Bang-Reviewer-Report',
        url: 'https://github.com/Lilkremxxxx/Bang-Skills/tree/main/skills/bang-reviewer-report',
        summary: { en: 'Checks, scores and corrects theses, reports and paper drafts written in LaTeX, Word or Markdown.', vn: 'Soát, chấm điểm và sửa luận văn, báo cáo, bản thảo paper viết bằng LaTeX, Word hoặc Markdown.' },
        shape: 'review',
        video: '/assets/demo/reviewer.mp4',
        caption: { en: 'Sample draft; both issue counts come from its check script', vn: 'Bản nháp mẫu; số lỗi trước và sau đều do script soát lỗi đếm' }
      },
      {
        name: 'Bang-process',
        url: 'https://github.com/Lilkremxxxx/Bang-Skills/tree/main/skills/bang-process',
        summary: { en: 'Takes a website, app or AI product from idea to maintenance in 11 stages: what is missing and what to do next.', vn: 'Quy trình 11 bước đưa web, app hoặc sản phẩm AI từ ý tưởng tới vận hành: còn thiếu gì, nên làm gì tiếp.' },
        shape: 'process',
        video: '/assets/demo/process.mp4',
        caption: { en: 'Illustrated example; the stages and checks come from the skill', vn: 'Ví dụ minh họa; các bước và điều kiện lấy từ skill' }
      }
    ]
  },
  papers: {
    title: { en: 'Accepted papers', vn: 'Bài báo được nhận' },
    items: [
      {
        title: 'FinSTAR-Data: An Auditable, Leakage-Resistant Multimodal Data Engineering Pipeline for Quantitative Finance in Emerging Markets',
        venue: 'IEEE COMNETSAT 2026',
        note: { en: 'Accepted at the IEEE Intl. Conference on Communication, Networks and Satellite.', vn: 'Được nhận tại hội nghị IEEE Intl. Conference on Communication, Networks and Satellite.' },
        url: ''
      },
      {
        title: 'An Integrated Multi-Source Machine Learning Framework for Stroke Risk Prediction with Synthetic Energy Expenditure Estimation',
        venue: 'BIOXPLORE 2026',
        note: { en: 'Accepted for conference presentation.', vn: 'Được nhận trình bày tại hội nghị.' },
        url: ''
      }
    ]
  },
  skills: {
    title: { en: 'Technical skills', vn: 'Kỹ năng kỹ thuật' },
    groups: [
      { name: 'Programming', items: ['Python', 'C++', 'SQL'] },
      { name: 'AI/ML', items: ['PyTorch', 'Hugging Face Transformers', 'PEFT/LoRA', 'Unsloth', 'LightGBM', 'scikit-learn'] },
      { name: 'LLM/Agents', items: ['RAG', 'LangGraph', 'AI Agents', 'Vector Search', 'Prompt Engineering'] },
      { name: 'Data/CV', items: ['Pandas', 'NumPy', 'Matplotlib', 'MediaPipe'] },
      { name: 'Backend/Tools', items: ['FastAPI', 'PostgreSQL', 'ScyllaDB', 'Docker', 'Git', 'Linux', 'n8n'] }
    ]
  },
  education: {
    title: { en: 'Education', vn: 'Học vấn' },
    schools: [
      { name: 'FPT University', location: 'Hanoi, Vietnam', degree: { en: 'Bachelor of Artificial Intelligence', vn: 'Cử nhân Trí tuệ Nhân tạo' }, period: 'Oct 2023 – Dec 2026' },
      { name: 'Hanoi University', location: 'Hanoi, Vietnam', degree: { en: 'Bachelor of Arts in English Language', vn: 'Cử nhân Ngôn ngữ Anh' }, period: 'Oct 2024 – Dec 2027' }
    ],
    certTitle: { en: 'Certifications', vn: 'Chứng chỉ' },
    certifications: [
      { name: 'Samsung Innovation Campus – Artificial Intelligence Course 2026', url: '/sic_ai_2026.pdf' },
      { name: 'Deep Learning', url: 'https://www.coursera.org/account/accomplishments/specialization/R0H3228D8BIW' },
      { name: 'Natural Language Processing', url: 'https://www.coursera.org/account/accomplishments/specialization/7ZKMSIDH9BME' },
      { name: 'IBM Introduction to Machine Learning', url: 'https://www.coursera.org/account/accomplishments/specialization/8SF9DW8VCNVD' },
      { name: 'Digital Ecosystem: From Governance to Business', url: 'https://www.coursera.org/account/accomplishments/badge/o42QDBg9SEiNkAwYPahIww' },
      { name: 'Key Activities of Digital Transformation', url: 'https://www.coursera.org/account/accomplishments/badge/InW0A-xTSpe1tAPsU7qXnQ' },
      { name: 'Fundamentals of Deep Learning', url: '/nvidia_dl.pdf' }
    ]
  },
  contact: {
    title: { en: 'Get in touch', vn: 'Liên hệ' },
    intro: { en: 'Open to AI Engineer roles and collaborations.', vn: 'Sẵn sàng cho vị trí AI Engineer và các dự án hợp tác.' },
    phone: '0345535911',
    phoneLabel: { en: 'Phone / Zalo', vn: 'Điện thoại / Zalo' },
    email: 'nhatbang.work@gmail.com',
    facebookLabel: 'Bằng Nguyễn',
    facebookUrl: 'https://www.facebook.com/dangtimrieulop/',
    closing: { en: 'Thanks for watching my portfolio', vn: 'Cảm ơn vì đã xem portfolio' }
  },
  // Blog listing: pinned posts show first in this order; hidden posts stay reachable by URL but leave the lists.
  blog: {
    featured: ['finstar', 'healthcare-stroke-prediction', 'lung-cancer-aff-cpp-inference'],
    hidden: ['welcome-to-my-blog']
  },
  social: {
    cvUrl: '/Nguyen_Nhat_Bang_AI_Engineer.pdf',
    github: 'https://github.com/Lilkremxxxx',
    linkedin: 'https://www.linkedin.com/in/nhatbang/',
    facebook: 'https://www.facebook.com/dangtimrieulop/'
  }
};

export const SECTION_KEYS = Object.keys(SITE_DEFAULTS);

// Interface strings (not admin-editable).
export const UI = {
  en: {
    nav_about: 'About', nav_work: 'Work', nav_projects: 'Projects', nav_skills: 'Skills', nav_education: 'Education', nav_blog: 'Blog', nav_search: 'Search', close: 'Close',
    products: 'Products', try_live: 'Try it live', details: 'Full details', copy: 'Copy', install_with: 'Install it in', next_title: 'Where to next?',
    search_placeholder: 'Search projects, skills, posts…', search_empty: 'Nothing matches that. Try a shorter word.', search_failed: 'Search could not load. Check the connection and try again.', search_loading: 'Loading search…',
    kind_product: 'Product', kind_tool: 'AI skill', kind_post: 'Post', kind_paper: 'Paper', kind_job: 'Experience', kind_skill: 'Technical skill', kind_education: 'Education', kind_contact: 'Contact',
    resume: 'Resume', lang_switch: 'Tiếng Việt', lang_short: 'VN',
    view_repo: 'View on GitHub', read_post: 'Read the write-up', experience: 'Experience',
    writing: 'Latest writing', all_posts: 'All posts', blog_title: 'Writing', blog_intro: 'Paper-style notes on the models I build: method, evidence, and what I would change next.',
    min_read: 'min read', back_to_blog: 'All posts', next_post: 'Next', contents: 'Contents',
    loading_posts: 'Loading posts…', posts_failed: 'Posts could not be loaded right now.', retry: 'Try again', no_posts: 'No posts published yet.',
    post_failed: 'This article could not be loaded.', not_found: 'This article does not exist or is not published.',
    copied: 'Copied', email: 'Email', phone: 'Phone', certificates: 'Certificates', open: 'Open',
    footer_rights: 'AI Engineer portfolio', skip: 'Skip to content', menu: 'Menu', now: 'Now', based: 'Based in'
  },
  vn: {
    nav_about: 'Giới thiệu', nav_work: 'Sản phẩm', nav_projects: 'Dự án', nav_skills: 'Kỹ năng', nav_education: 'Học vấn', nav_blog: 'Blog', nav_search: 'Tìm kiếm', close: 'Đóng',
    products: 'Sản phẩm', try_live: 'Dùng thử', details: 'Xem chi tiết', copy: 'Chép', install_with: 'Cài vào', next_title: 'Đi đâu tiếp?',
    search_placeholder: 'Tìm dự án, skill, bài viết…', search_empty: 'Không có kết quả. Thử từ ngắn hơn xem.', search_failed: 'Chưa tải được phần tìm kiếm. Kiểm tra mạng rồi thử lại.', search_loading: 'Đang tải phần tìm kiếm…',
    kind_product: 'Sản phẩm', kind_tool: 'Skill cho AI', kind_post: 'Bài viết', kind_paper: 'Bài báo', kind_job: 'Kinh nghiệm', kind_skill: 'Kỹ năng', kind_education: 'Học vấn', kind_contact: 'Liên hệ',
    resume: 'Hồ sơ', lang_switch: 'English', lang_short: 'EN',
    view_repo: 'Xem trên GitHub', read_post: 'Đọc bài viết', experience: 'Kinh nghiệm',
    writing: 'Bài viết mới', all_posts: 'Tất cả bài viết', blog_title: 'Bài viết', blog_intro: 'Ghi chép kiểu paper về các mô hình tôi xây dựng: phương pháp, kết quả và điều sẽ cải thiện tiếp.',
    min_read: 'phút đọc', back_to_blog: 'Tất cả bài viết', next_post: 'Tiếp', contents: 'Mục lục',
    loading_posts: 'Đang tải bài viết…', posts_failed: 'Chưa tải được bài viết.', retry: 'Thử lại', no_posts: 'Chưa có bài viết nào.',
    post_failed: 'Không tải được bài viết này.', not_found: 'Bài viết không tồn tại hoặc chưa được xuất bản.',
    copied: 'Đã sao chép', email: 'Email', phone: 'Điện thoại', certificates: 'Chứng chỉ', open: 'Mở',
    footer_rights: 'Portfolio AI Engineer', skip: 'Bỏ qua tới nội dung', menu: 'Menu', now: 'Hiện tại', based: 'Nơi ở'
  }
};

export function localize(value, lang) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return String((lang === 'vn' && value.vn) || value.en || '');
  }
  return String(value ?? '');
}

// Saved sections replace defaults key by key, so a partial save never blanks other fields.
export function mergeSections(saved = {}) {
  const merged = {};
  for (const key of SECTION_KEYS) {
    const stored = saved[key]?.data;
    merged[key] = stored && typeof stored === 'object' ? { ...SITE_DEFAULTS[key], ...stored } : SITE_DEFAULTS[key];
  }
  // A project saved before the showcase fields existed (shape, video, …) takes them from the default of the same name.
  merged.projects = {
    ...merged.projects,
    items: (merged.projects.items || []).map((item) => ({ ...SITE_DEFAULTS.projects.items.find((base) => base.name === item.name), ...item }))
  };
  return merged;
}
