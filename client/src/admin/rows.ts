// Lists that are shown anew every second. What stays in a list stays the same element in its place, so that its buttons can
// be used and its text can be selected while the values change.

/** Keeps the parts of a list by their keys from one time to the next. */
export class Keeper<Key, Part> {
  private readonly parts = new Map<Key, Part>();
  private readonly wanted = new Set<Key>();

  /** The part with this key: that of the last time, or a new one. */
  get(key: Key, create: () => Part): Part {
    const part = this.parts.get(key) ?? create();
    this.parts.set(key, part);
    this.wanted.add(key);
    return part;
  }

  /** Forgets what nobody has asked for since the last time. */
  tidy() {
    for (const key of this.parts.keys()) if (!this.wanted.has(key)) this.parts.delete(key);
    this.wanted.clear();
  }

  values(): Iterable<Part> {
    return this.parts.values();
  }
}

/** Leaves exactly these elements in the list, in this order. Only what is not in its place is moved. */
export function arrange(list: HTMLElement, elements: readonly HTMLElement[]) {
  const wanted = new Set<Element>(elements);
  for (const element of [...list.children]) if (!wanted.has(element)) element.remove();
  for (const [index, element] of elements.entries())
    if (list.children[index] !== element) list.insertBefore(element, list.children[index] ?? null);
}
