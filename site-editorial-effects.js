(() => {
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  let audioContext = null;
  const playTap = () => {
    if (localStorage.getItem('site-sound') === 'off' || !AudioContextCtor) return;
    audioContext ||= new AudioContextCtor();
    if (audioContext.state === 'suspended') void audioContext.resume();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.026, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    oscillator.connect(gain); gain.connect(audioContext.destination);
    oscillator.start(now); oscillator.stop(now + 0.06);
  };
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('button, a') : null;
    if (target && !target.hasAttribute('data-silent')) playTap();
  }, true);
  window.addEventListener('pointermove', event => {
    document.documentElement.style.setProperty('--cursor-x', `${event.clientX}px`);
    document.documentElement.style.setProperty('--cursor-y', `${event.clientY}px`);
  }, { passive: true });
  const reveal = () => {
    const elements = document.querySelectorAll('.hero,.section-heading,.donate-card,.category-title,.ios-list,#quiz-container');
    elements.forEach((element, index) => { element.classList.add('editorial-reveal'); element.style.transitionDelay = `${Math.min(index * 45, 360)}ms`; });
    if (!('IntersectionObserver' in window)) { elements.forEach(element => element.classList.add('is-visible')); return; }
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } }), { threshold: 0.08 });
    elements.forEach(element => observer.observe(element));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reveal, { once: true }); else reveal();
})();
