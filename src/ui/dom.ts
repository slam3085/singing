export function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Element #${id} not found`);
  return node as T;
}

export function setStatus(msg: string, cls = ''): void {
  const bar = el('statusBar');
  bar.textContent = msg;
  bar.className = `status-bar ${cls}`.trim();
}
