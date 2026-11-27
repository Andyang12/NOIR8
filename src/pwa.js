const isSecureContext = window.isSecureContext
  || window.location.protocol === 'https:'
  || ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

if ('serviceWorker' in navigator && isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(new URL('./sw.js', document.baseURI), { scope: './' })
      .catch(() => {
        // Offline shell is optional; the game still runs normally.
      });
  }, { once: true });
}
