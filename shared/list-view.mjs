/** Short lists with a "Show more" button. The library, the forms list and the letters page all use this. */

export const FIRST = 6;
const STEP = 12;
/** A button that reveals only one or two items isn't worth a tap, so those just show. */
const TAIL = 2;

export const visibleCount = (total, shown) => (total - shown <= TAIL ? total : shown);

export function countText(shown, total, one, many) {
  return shown < total ? `Showing ${shown} of ${total} ${many}` : `${total} ${total === 1 ? one : many}`;
}

export const byText = key => (a, b) => key(a).localeCompare(key(b));

/** Fills `list` a few items at a time. `one` and `many` name the items in the count. */
export function shortList({ list, count, create, one, many }) {
  let items = [];
  let shown = FIRST;
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'button button-outline show-more';
  list.after(more);

  function draw() {
    const visible = visibleCount(items.length, shown);
    list.replaceChildren(...items.slice(0, visible).map(create));
    count.textContent = countText(visible, items.length, one, many);
    more.hidden = visible === items.length;
    more.textContent = `Show ${visibleCount(items.length, visible + STEP) - visible} more`;
  }

  more.addEventListener('click', () => {
    const next = list.children.length;
    shown = next + STEP;
    draw();
    // Keep keyboard and screen reader users where the new items start.
    list.children[next].tabIndex = -1;
    list.children[next].focus({ preventScroll: true });
  });

  return {
    /** Pass `keep` to leave the list open as far as the person had it. */
    show(next, { keep = false } = {}) {
      items = next;
      if (!keep) shown = FIRST;
      draw();
    },
  };
}
