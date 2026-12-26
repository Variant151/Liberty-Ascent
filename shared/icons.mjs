const paths = {
  food: 'M4 11h16a8 8 0 0 1-5 7.4V20H9v-1.6A8 8 0 0 1 4 11Zm4-3c0-2 2-2 2-4m4 4c0-2 2-2 2-4',
  health: 'M20.5 8.6c0 3.8-8.5 9.9-8.5 9.9s-8.5-6.1-8.5-9.9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2Z',
  heat: 'M12 3s6 5 6 11a6 6 0 0 1-12 0c0-2.4 1.3-4 2.5-5 .2 1.7 1 2.6 2 3C10 9 10.700 6 12 3Z',
  child: 'M12 8a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Zm-6 4 6-1.500L18 12m-6-1.500V15m0 0-3 6m3-6 3 6',
  notice: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  alert: 'M12 4 2.500 20h19zm0 6v4.500m0 2.800h.01',
  check: 'm5 12.500 4.500 4.500L19 7',
  tax: 'M12 3v18m4-14.500C15 5.300 13.700 5 12 5c-2.200 0-4 1.200-4 3.200 0 4.600 8.400 2.400 8.400 7.200 0 2.200-2 3.400-4.400 3.400-2 0-3.600-.6-4.600-2',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  bolt: 'M13 3 5 13.500h6L10 21l8-10.500h-6z',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  shield: 'M12 3 5 6v5.500c0 4.500 3 7.700 7 9.500 4-1.800 7-5 7-9.500V6z',
  scales: 'M12 4v16m-4 0h8M5 7h14M5 7l-2.500 6h5zm14 0-2.500 6h5z',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 8c0-3.300 2.700-5 6-5s6 1.700 6 5m0-13.700a3 3 0 0 1 0 5.400m2.500 3.800c2.200.7 3.500 2.200 3.500 4.500',
  arrow: 'M4.500 12h14M13 6.500l5.500 5.500-5.500 5.500',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
