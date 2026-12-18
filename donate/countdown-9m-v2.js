(() => {
  'use strict';

  const DURATION_MS = 9 * 60 * 1000;
  const FINAL_STATUS_GRACE_MS = 3500;
  let activeModal = null;
  let deadline = 0;

  function formatTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
  }

  function isPaid(modal) {
    if (modal.querySelector('.success-state')) return true;
    return [...modal.querySelectorAll('.pending-note strong')]
      .some((node) => /đã xác nhận giao dịch/i.test(node.textContent || ''));
  }

  function returnToDonatePage(modal) {
    if (document.querySelector('.payment-modal') !== modal || isPaid(modal)) return;
    const close = modal.querySelector('.modal-close');
    if (close) close.click();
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
    if (!note || isPaid(modal)) return;

    if (!note.querySelector('.donate-countdown-time')) {
      note.innerHTML = [
        '<span class="donate-countdown-indicator" aria-hidden="true"></span>',
        '<div class="donate-countdown-copy">',
        '<strong>Thời gian còn lại</strong>',
        '<small>SePay sẽ tự xác nhận khi nhận được khoản chuyển phù hợp.</small>',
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

    if (remaining === 0) {
      const title = note.querySelector('.donate-countdown-copy strong');
      const detail = note.querySelector('.donate-countdown-copy small');
      if (title && title.textContent !== 'Đang kiểm tra giao dịch cuối cùng') {
        title.textContent = 'Đang kiểm tra giao dịch cuối cùng';
      }
      if (detail && detail.textContent !== 'Nếu SePay chưa xác nhận, trang sẽ tự quay lại ngay.') {
        detail.textContent = 'Nếu SePay chưa xác nhận, trang sẽ tự quay lại ngay.';
      }
      if (modal.dataset.finalCheckStarted !== 'true') {
        modal.dataset.finalCheckStarted = 'true';
        window.setTimeout(() => returnToDonatePage(modal), FINAL_STATUS_GRACE_MS);
      }
    }
  }

  const observer = new MutationObserver(render);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.setInterval(render, 1000);
  render();
})();
