// A short visual accent on a played key or a verified score note. Never point
// out a hidden note in a memory test, or move the music to make room for it.
export function noteAccent(target) {
  if (!target?.isConnected || target.closest('.concealed')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const bounds = target.getBoundingClientRect();
  if (!bounds.width || !bounds.height || bounds.bottom < 0 || bounds.top > innerHeight) return;
  const layer = target.closest('dialog') || document.body;
  const spark = document.createElement('span');
  spark.className = 'note-accent';
  spark.setAttribute('aria-hidden', 'true');
  spark.style.left = bounds.left + bounds.width / 2 + 'px';
  spark.style.top = bounds.top + (target.matches('button') ? bounds.height * 0.78 : 0) + 'px';
  layer.append(spark);
  spark.addEventListener('animationend', () => spark.remove(), { once: true });
  // Also clean up when the OS motion preference changes during an animation.
  setTimeout(() => spark.remove(), 520);
}

export function keyAccent(keys, midi) {
  noteAccent(keys.querySelector('[data-midi="' + midi + '"]'));
}
