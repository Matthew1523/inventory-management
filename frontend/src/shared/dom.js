export const $ = (s) => document.querySelector(s);

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid != null && kid !== false) {
      el.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
  }
  return el;
}

let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

export function fillSelect(sel, options, emptyLabel, currentValue) {
  const list = [...options];
  if (currentValue && !list.includes(currentValue)) list.push(currentValue);
  sel.replaceChildren(
    h('option', { value: '' }, emptyLabel),
    ...list.map((val) => h('option', { value: val }, val))
  );
  sel.value = currentValue || '';
}
