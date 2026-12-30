// Rehberin küçük betiği: arama, içindekiler vurgusu ve telefonda bölüm listesi. Betik olmadan da sayfa eksiksiz okunur.
const $ = <E extends Element>(q: string) => document.querySelector<E>(q)!;
const toc = $<HTMLElement>('#toc');
const tb = $<HTMLButtonElement>('.toc-b');
const q = $<HTMLInputElement>('#q');
const hits = $<HTMLUListElement>('#hits');
/** Türkçe harfler ve büyük küçük farkı aramayı bozmaz. */
const plain = (s: string) =>
  s
    .toLocaleLowerCase(document.documentElement.lang)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('\u0131', 'i');

// ---- içindekiler ----
const links = new Map([...toc.querySelectorAll('a')].map((a) => [a.hash.slice(1), a]));
const secs = [...document.querySelectorAll<HTMLElement>('main>section')];
const label = tb.querySelector('span')!;
const title = label.textContent!;
let now = '';
/** The section a link just led to. It stays marked until the reader scrolls: near the end of the page it may never reach the top. */
let pin = '';
/** A section counts as open once it is where a link would put it (scroll padding + margin), with a little slack. */
const line = () =>
  (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) +
  (parseFloat(getComputedStyle(secs[0]!).scrollMarginTop) || 0) +
  24;
const spy = () => {
  let id = '';
  if (pin) id = pin;
  else {
    const y = line();
    for (const s of secs) if (s.getBoundingClientRect().top < y) id = s.id;
    if (innerHeight + scrollY > document.documentElement.scrollHeight - 4) id = secs.at(-1)!.id;
  }
  if (id === now) return;
  links.get(now)?.removeAttribute('aria-current');
  now = id;
  const a = links.get(id);
  a?.setAttribute('aria-current', 'true');
  label.textContent = a?.textContent ?? title;
  if (a && getComputedStyle(toc).position === 'sticky') {
    const t = a.offsetTop - toc.clientHeight / 2;
    if (Math.abs(t - toc.scrollTop) > toc.clientHeight / 3) toc.scrollTop = t;
  }
};
let wait = false;
addEventListener(
  'scroll',
  () => {
    if (wait) return;
    wait = true;
    requestAnimationFrame(() => {
      wait = false;
      spy();
    });
  },
  { passive: true },
);
const hold = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  pin = links.has(id) ? id : '';
  spy();
};
const free = () => {
  if (pin) {
    pin = '';
    spy();
  }
};
addEventListener('hashchange', hold);
toc.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (a) {
    pin = a.hash.slice(1);
    spy();
  }
});
addEventListener('wheel', free, { passive: true });
addEventListener('touchmove', free, { passive: true });
document.addEventListener('keydown', (e) => {
  if (/^(Arrow|Page|Home|End| )/.test(e.key) && document.activeElement !== q) free();
});
document.addEventListener('pointerdown', (e) => {
  if (e.clientX >= document.documentElement.clientWidth) free();
});
hold();
const list = (on: boolean) => {
  toc.classList.toggle('on', on);
  tb.setAttribute('aria-expanded', String(on));
};
tb.addEventListener('click', () => list(!toc.classList.contains('on')));
toc.addEventListener('click', (e) => {
  if ((e.target as Element).closest('a')) list(false);
});
// dil değişince aynı bölümde kal
const other = $<HTMLAnchorElement>('.lang');
other.addEventListener('click', () => {
  if (now) other.hash = now;
  try {
    localStorage.setItem('colonyte.lang', other.lang);
  } catch {
    /* gizli pencere */
  }
});

// ---- arama: başlıklar, tablo satırları, maddeler ve paragraflar ----
interface Entry {
  el: HTMLElement;
  sec: string;
  head: string;
  text: string;
  find: string;
  top: boolean;
}
let index: Entry[] | null = null;
let sel = -1;
let found: Entry[] = [];
const build = (): Entry[] =>
  secs.flatMap((s) => {
    const sec = s.querySelector('h2')!.textContent!;
    return [...s.querySelectorAll<HTMLElement>('h2,h3,tbody tr,li,p,.cal-r,.beast,.zones article,details,.facts>div')]
      .filter(
        (e) => !(e.matches('h3,p,li') && e.closest('.beast,.zones article,details') && !e.matches('.beast,article')),
      )
      .map((el) => {
        const h = el.querySelector('th,summary,h3,b,[role=rowheader]') ?? el;
        const head = (el.matches('h2,h3') ? el : h).textContent!.trim();
        const text = el.innerText.replace(/\s+/g, ' ').trim();
        return {
          el,
          sec,
          head: head.length > 60 ? `${head.slice(0, 58)}…` : head,
          text,
          find: plain(text),
          top: el.matches('h2,h3') || h !== el,
        };
      });
  });
const search = () => {
  const w = plain(q.value).split(/\s+/).filter(Boolean);
  sel = -1;
  q.removeAttribute('aria-activedescendant');
  if (!w.length) {
    hits.hidden = true;
    q.setAttribute('aria-expanded', 'false');
    return;
  }
  index ??= build();
  found = index
    .map((e) => {
      if (!w.every((x) => e.find.includes(x))) return [0, e] as const;
      const h = plain(e.head);
      return [
        (w.every((x) => h.includes(x)) ? 4 : 1) +
          (h.startsWith(w[0]!) ? 2 : 0) +
          (e.top ? 1 : 0) +
          (e.el.matches('h2') ? 2 : 0),
        e,
      ] as const;
    })
    .filter((x) => x[0] > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 8)
    .map((x) => x[1]);
  hits.replaceChildren(
    ...(found.length
      ? found.map((e, i) => {
          const li = document.createElement('li');
          const b = document.createElement('b');
          const s = document.createElement('span');
          li.role = 'option';
          li.id = `hit${i}`;
          b.textContent = e.head;
          const rest = e.text.startsWith(e.head) ? e.text.slice(e.head.length).trim() : e.text;
          s.textContent = e.el.matches('h2') ? '' : `${e.sec}${rest ? ` · ${rest}` : ''}`;
          li.append(b, s);
          li.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            go(i);
          });
          return li;
        })
      : [Object.assign(document.createElement('li'), { className: 'none', textContent: hits.dataset.none })]),
  );
  hits.hidden = false;
  q.setAttribute('aria-expanded', 'true');
};
const go = (i: number) => {
  const e = found[i];
  if (!e) return;
  if (e.el instanceof HTMLDetailsElement) e.el.open = true;
  hits.hidden = true;
  q.setAttribute('aria-expanded', 'false');
  q.blur();
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  e.el.scrollIntoView({ block: e.el.matches('h2,h3') ? 'start' : 'center', behavior: still ? 'auto' : 'smooth' });
  e.el.classList.remove('lit');
  void e.el.offsetWidth;
  e.el.classList.add('lit');
  setTimeout(() => e.el.classList.remove('lit'), 2600);
};
q.addEventListener('input', search);
q.addEventListener('focus', () => {
  if (q.value) search();
});
q.addEventListener('blur', () => {
  hits.hidden = true;
  q.setAttribute('aria-expanded', 'false');
});
(q as HTMLElement).addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    q.value = '';
    search();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    go(Math.max(0, sel));
    return;
  }
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !found.length) return;
  e.preventDefault();
  sel = (sel + (e.key === 'ArrowDown' ? 1 : found.length - 1 + (sel < 0 ? 1 : 0))) % found.length;
  [...hits.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === sel)));
  q.setAttribute('aria-activedescendant', `hit${sel}`);
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== q) {
    e.preventDefault();
    q.focus();
  }
});
