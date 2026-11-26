(() => {
  const consent = document.querySelector('#use-case-consent');
  let optedIn = false;

  if (consent) consent.addEventListener('change', () => { optedIn = consent.checked; });

  window.LAUseCases = {
    async record(event, path, topic = 'none', issue = 'none') {
      if (!optedIn) return false;
      const payload = { event, path, topic, issue };
      try {
        const response = await fetch('/beta/api/use-cases', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'same-origin',
          referrerPolicy: 'no-referrer',
          keepalive: true,
        });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
})();
