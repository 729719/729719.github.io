(() => {
  'use strict';

  const DURATION_MS = 9 * 60 * 1000;
  let activeModal = null;
  let deadline = 0;

  function formatTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function render() {
    const modal = document.querySelector('.payment-modal');
    if (!modal) {
      activeModal = null;
      deadline = 0;
      return;
    }
    if (modal !== activeModal) {
      activeModal = modal;
      deadline = Date.now() + DURATION_MS;
    }

    const note = modal.querySelector('.pending-note');
    if (!note) return;

    if (!note.querySelector('.donate-countdown-time')) {
      note.innerHTML = [
        '<span class="donate-countdown-indicator" aria-hidden="true"></span>',
        '<div class="donate-countdown-copy">',
        '<strong>Thời gian còn lại</strong>',
        '<small>Hoàn tất chuyển khoản hoặc tạo mã mới khi cần.</small>',
        '</div>',
        '<time class="donate-countdown-time" role="timer" aria-live="off">09:00</time>'
      ].join('');
    }

    const remaining = Math.max(0, deadline - Date.now());
    const timer = note.querySelector('.donate-countdown-time');
    const formatted = formatTime(remaining);
    if (timer.textContent !== formatted) timer.textContent = formatted;
    timer.setAttribute('datetime', `PT${Math.ceil(remaining / 1000)}S`);
    note.classList.toggle('is-countdown-finished', remaining === 0);

    const title = note.querySelector('.donate-countdown-copy strong');
    const detail = note.querySelector('.donate-countdown-copy small');
    if (remaining === 0) {
      if (title.textContent !== 'Đã hết 9 phút') title.textContent = 'Đã hết 9 phút';
      if (detail.textContent !== 'Bạn có thể tạo mã mới để bắt đầu lại bộ đếm.') {
        detail.textContent = 'Bạn có thể tạo mã mới để bắt đầu lại bộ đếm.';
      }
    }
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('.payment-modal .new-code')) {
      activeModal = document.querySelector('.payment-modal');
      deadline = Date.now() + DURATION_MS;
      window.setTimeout(render, 0);
    }
  }, true);

  const observer = new MutationObserver(render);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.setInterval(render, 1000);
  render();
})();
