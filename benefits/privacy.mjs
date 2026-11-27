export function clearOnLeave(clear) {
  window.addEventListener('pagehide', clear);
}

export function downloadReport(report) {
  const url = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'liberty-ascent-benefits.txt';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
