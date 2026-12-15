/**
 * Results celebration confetti and SVG score ring animator.
 */

export function animateScoreRing(ringEl, percentage) {
  if (!ringEl) return;
  const pctNum = parseFloat(percentage) || 0;
  const circumference = 283;
  const offset = circumference - (pctNum / 100) * circumference;
  requestAnimationFrame(() => {
    ringEl.style.strokeDashoffset = String(offset);
  });
}

export function launchConfetti(containerEl, percentage) {
  if (!containerEl || parseFloat(percentage) < 50) return;
  containerEl.innerHTML = '';
  const colors = ['#2563eb', '#7c3aed', '#db2777', '#059669', '#f59e0b', '#06b6d4'];
  for (let i = 0; i < 28; i += 1) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.6}s`;
    containerEl.appendChild(piece);
  }
}
