(() => {
  const consent = document.querySelector('#use-case-consent');
  let optedIn = false;

  if (consent) consent.addEventListener('change', () => { optedIn = consent.checked; });

  window.LAUseCases = {
    hasConsent: () => optedIn,
    async record(event, path, topic = 'none', issue = 'none') {
      if (!optedIn) return false;
      const payload = { event, path, topic, issue };
      try {
        const response = await fetch('/api/use-cases', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          keepalive: true,
        });
        return response.ok;
      } catch {
        return false;
      }
    },
    async recordDocumentSelection(method, fileType, outcome) {
      if (!optedIn) return false;
      try {
        const response = await fetch('/api/document-uploads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ method, file_type: fileType, outcome }),
          credentials: 'omit',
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
