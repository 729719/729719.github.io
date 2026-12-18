(() => {
  'use strict';

  const copy = [
    ['.brand strong', 'Góc nhỏ của mình'],
    ['.brand small', 'Trang ủng hộ cá nhân'],
    ['.top-cta', 'Gửi một chút'],
    ['.hero .eyebrow', 'TRANG CÁ NHÂN · ỦNG HỘ TÙY TÂM'],
    ['.hero h1', 'Gửi mình một chút yêu thương'],
    ['.hero-intro', 'Đây là góc nhỏ để bạn gửi chút ủng hộ tùy tâm. Mỗi lời chúc và sự sẻ chia đều được mình trân trọng.'],
    ['.trust-note', 'Chuyển khoản trực tiếp · Không cần đăng nhập'],
    ['.section-heading .eyebrow', 'MỘT LỜI CHÚC NHỎ'],
    ['.section-heading h2', 'Bạn muốn gửi mình bao nhiêu?'],
    ['.custom-gift-copy strong', 'Ủng hộ tùy tâm'],
    ['.custom-gift-copy small', 'Không có mức bắt buộc — hãy chọn số tiền bạn thấy thoải mái.'],
    ['.custom-gift-chip', 'TÙY BẠN'],
  ];

  function applyPersonalCopy() {
    for (const [selector, value] of copy) {
      const node = document.querySelector(selector);
      if (node && node.textContent.trim() !== value) node.textContent = value;
    }
  }

  const root = document.getElementById('root');
  if (root) {
    const observer = new MutationObserver(applyPersonalCopy);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
  }
  applyPersonalCopy();
})();
