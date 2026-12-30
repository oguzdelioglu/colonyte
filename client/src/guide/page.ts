// Oyun rehberi: Türkçe ve İngilizce durağan sayfa. Derlemede üretilir; sayılar, adlar, harita ve çiçek takvimi
// oyunun kendi modüllerinden gelir. Kural değişince rehber de değişir.
import {
  AUTUMN_S,
  BALL,
  BEE_DAY_S,
  DASH,
  DAY_S,
  DOWN_S,
  HEAT,
  HORNET_RATIO,
  JOBS,
  JOB_AGE,
  Kind,
  LIFE_DAYS,
  MAX_PERKS,
  MAX_PLAYERS,
  MIN_BEES,
  PERKS,
  SPRING_S,
  SUMMER_S,
  WINTER_S,
  WORLD_HALF,
  YEAR_S,
} from '../../../shared/constants.ts';
import { BROOD } from '../../../shared/comb.ts';
import { AREAS, GROUNDS, WILD, dewSpots } from '../../../shared/wild.ts';
import { FLOWERS, HIVE, NEST, POND, World, ZONES } from '../../../shared/world.ts';
import { DUTY_RISK, REST, REWARDS, type Risk } from '../../../shared/rules.ts';
import { ICON, logo, svg, type IconName } from '../ui/dom.ts';
import { TABLES, type Key, type Lang } from '../ui/i18n.ts';
import { PATHS, REPO } from '../links.ts';
import { DEFAULTS, type Action } from '../game/keys.ts';

let W: World | null = null;
const world = () => (W ??= new World());
/** Kareler sayfanın kendi klasöründen çağrılır; derleyici adlarına özet ekler. */
const IMG = '../src/guide/img/';

export function render(lang: Lang): string {
  const o = lang === 'tr' ? 0 : 1,
    _ = (tr: string, en: string) => (o ? en : tr),
    T = (k: Key) => TABLES.text[k][o]!,
    duty = (k: string) => TABLES.duty[k]!,
    zone = (z: number) => ZONES[z]![o],
    job = (k: string) => TABLES.job[k]![o]!;
  const nf = (v: number, d = 0) => v.toLocaleString(o ? 'en-US' : 'tr-TR', { maximumFractionDigits: d }),
    pct = (v: number) => (o ? `${v}%` : `%${v}`),
    sec = (v: number, d = 1) => `${nf(v, d)}\u00a0${_('sn', 's')}`,
    min = (s: number) => `${nf(s / 60)}\u00a0${_('dk', 'min')}`;
  // ---- tuşlar: klavyede tuş kutusu, dokunmatikte düğme simgesi ----
  const NAME: Record<string, string> = {
      Space: 'Space',
      ShiftLeft: 'Shift',
      ShiftRight: 'Shift',
      ControlLeft: 'Ctrl',
      Tab: 'Tab',
      Escape: 'Esc',
      Mouse0: T('lmb'),
      Mouse1: T('mmb'),
      Mouse2: T('rmb'),
      ArrowUp: '↑',
      ArrowDown: '↓',
      ArrowLeft: '←',
      ArrowRight: '→',
    },
    kn = (c: string) => NAME[c] ?? c.replace('Key', '');
  const TK: Partial<Record<Action, IconName>> = {
    use: 'use',
    up: 'up',
    down: 'down',
    attack: 'sting',
    guard: 'guard',
    warm: 'warm',
    dance: 'dance',
    dash: 'dash',
    vision: 'eye',
    wheel: 'wheel',
    sprint: 'sprint',
    colony: 'hex',
    skip: 'skip',
  };
  const k = (a: Action) =>
      `<span class="k"><kbd>${kn(DEFAULTS[a][0]!)}</kbd>${TK[a] ? `<i class="tk" role="img" aria-label="${kn(DEFAULTS[a][0]!)}">${svg(TK[a]!)}</i>` : ''}</span>`,
    wasd = '<span class="k"><kbd>WASD</kbd><i class="tk" role="img" aria-label="WASD">' + svg('up') + '</i></span>';
  /** Oyun metnindeki {use} gibi yer tutucular tuşa döner. */
  const rich = (s: string, z = '') =>
      s.replace(/\{(\w+)\}/g, (m, q: string) =>
        q === 'wasd' ? wasd : q === 'z' ? z : q in DEFAULTS ? k(q as Action) : m,
      ),
    ic = (n: IconName) => svg(n);
  const risk = (r: Risk) => `<span class="risk r${r}">${T(`risk${r}` as Key)}</span>`;
  const img = (n: string, alt: string, w: number, h: number, cls = '') =>
    `<img class="${cls}" src="${IMG}${n}.webp" alt="${alt}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
  const p = (...s: string[]) => s.map((x) => `<p>${x}</p>`).join(''),
    ul = (...s: string[]) => `<ul>${s.map((x) => `<li>${x}</li>`).join('')}</ul>`,
    h3 = (id: string, s: string) => `<h3 id="${id}">${s}</h3>`;
  const table = (head: string[], rows: string[][], cls = '') =>
    `<div class="scroll"><table class="${cls}"><thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
  const facts = (...f: [string, string][]) =>
      `<dl class="facts">${f.map(([a, b]) => `<div><dt>${b}</dt><dd>${a}</dd></div>`).join('')}</dl>`,
    note = (s: string) => `<p class="note">${s}</p>`;

  // ---- harita ----
  const map = () => {
    const w = world(),
      s = 0.25,
      X = (v: number) => +((v + WORLD_HALF) * s).toFixed(1),
      dots = FLOWERS.map((f, i) => {
        let d = '';
        for (const q of w.flowers)
          if (q.sp === i && (q.id % 2 === 0 || f.key === 'sunflower' || f.key === 'geranium'))
            d += `M${X(q.x)} ${X(q.z)}h0`;
        return `<path class="f-${f.key}" d="${d}"/>`;
      }).join('');
    const A = AREAS.slice(0, 8)
        .map(
          (a, z) =>
            `<a href="#zone-${z}" class="za r${GROUNDS[z]!.risk}"><circle cx="${X(a.x)}" cy="${X(a.z)}" r="${a.r * s}"/><text x="${X(a.x)}" y="${X(a.z) + (z === 0 ? 62 : z === 7 ? -72 : 5)}">${zone(z)}</text></a>`,
        )
        .join(''),
      pin = (x: number, z: number, n: IconName, t: string, dy = 26) =>
        `<g class="pin" transform="translate(${X(x)} ${X(z)})"><path class="hx" d="M0-15 13-7.500v15L0 15-13 7.500v-15z"/><g transform="translate(-9 -9) scale(.75)"><path fill-rule="evenodd" d="${ICON[n]}"/></g><text y="${dy}">${t}</text></g>`;
    const D = dewSpots(w),
      dx = D.reduce((q, c) => q + c.x, 0) / D.length,
      dz = D.reduce((q, c) => q + c.z, 0) / D.length;
    return `<figure class="map wide"><svg viewBox="0 0 1000 1000" role="img" aria-label="${_('Çayırın haritası', 'Map of the meadow')}"><rect class="bg" width="1000" height="1000" rx="18"/><g class="trees">${w.trees.map((t) => `<circle cx="${X(t.x)}" cy="${X(t.z)}" r="${t.pine ? 11 : 17}"/>`).join('')}</g><circle class="pond" cx="${X(POND.x)}" cy="${X(POND.z)}" r="${POND.r * s}"/><g class="fl">${dots}</g>${A}<g class="webs">${w.webs.map((q) => `<circle cx="${X(q.x)}" cy="${X(q.z)}" r="4"/>`).join('')}</g>${pin(HIVE.x, HIVE.z, 'home', T('hive'))}${pin(NEST.x, NEST.z, 'hornet', T('nest'))}${pin(dx, dz, 'drop', _('Çam balı', 'Honeydew'))}<g class="north"><path d="M950 28l9 24-9-6-9 6z"/><text x="950" y="70">${_('K', 'N')}</text></g></svg>
<figcaption>${_('Harita oyundaki dünyanın kendisinden çizildi. Noktalar gerçek çiçekler, beyaz noktalar örümcek ağları. Bir bölgeye dokununca açıklamasına gidersin.', 'Drawn from the world itself: every dot is a real flower, and the white dots are spider webs. Select a zone to jump to its description.')}</figcaption></figure>`;
  };
  // ---- çiçek takvimi ----
  const SE = [T('spring'), T('summer'), T('autumn'), T('winter')],
    bloom = () => {
      const bar = (a: number, b: number, c: string) =>
          `<i class="f-${c}" style="left:${(a * 25).toFixed(1)}%;width:${((b - a) * 25).toFixed(1)}%"></i>`,
        dots = (v: number, full: number, cls: string) =>
          `<span class="lvl ${cls}" style="--v:${Math.min(1, v / full).toFixed(2)}">${v ? nf(v, 1) : _('yok', 'none')}</span>`;
      return `<div class="cal wide" role="table" aria-label="${_('Çiçek takvimi', 'Bloom calendar')}"><div class="cal-h" role="row"><span role="columnheader">${_('Çiçek', 'Flower')}</span><span class="cal-s" role="columnheader">${SE.map((x) => `<b>${x}</b>`).join('')}</span><span role="columnheader">${T('nectar')}</span><span role="columnheader">${T('pollen')}</span></div>${FLOWERS.map(
        (f) => {
          const [a, b] = f.bloom;
          return `<div class="cal-r" role="row"><b role="rowheader">${o ? f.en : f.tr}</b><span class="cal-b" role="cell">${a > b ? bar(a, 4, f.key) + bar(0, b, f.key) : bar(a, b, f.key)}</span><span role="cell">${dots(f.nectar, 4.2, 'ln')}</span><span role="cell">${dots(f.pollen, 3.4, 'lp')}</span></div>`;
        },
      ).join('')}</div>`;
    };
  // ---- ömür çubuğu ----
  const life = () =>
    `<div class="life wide">${JOBS.map((j) => {
      const [a, b] = JOB_AGE[j],
        e = Math.min(b, LIFE_DAYS);
      return `<div class="j-${j}" style="flex-grow:${e - a}"><b>${job(j)}</b><span>${_(`${a}–${e}. gün`, `days ${a}–${e}`)}</span><em>${min((e - a) * BEE_DAY_S)}</em></div>`;
    }).join('')}</div>`;
  const year = () => {
    const S: [string, number, string][] = [
      [SE[3]!, WINTER_S, 'wi'],
      [SE[0]!, SPRING_S, 'sp'],
      [SE[1]!, SUMMER_S, 'su'],
      [SE[2]!, AUTUMN_S, 'au'],
    ];
    return `<div class="life yr wide">${S.map(([n, s, c]) => `<div class="${c}" style="flex-grow:${s / 60}"><b>${n}</b><span>${min(s)}</span></div>`).join('')}</div>`;
  };
  // ---- canlılar ----
  const beast = (n: string, name: string, text: string, rows: [string, string][]) =>
    `<article class="beast" id="foe-${n}">${img(n, name, 720, 480)}<div><h3>${name}</h3><p>${text}</p><dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></div></article>`;
  const home = (kind: number) =>
      GROUNDS.map((g, z) => (g.foes.some((f) => f[0] === kind) ? zone(z) : ''))
        .filter(Boolean)
        .join(', '),
    wild = (kind: number, name: Key, en: Key) => {
      const w = WILD[kind]!;
      return beast(w.key, T(name), rich(T(en)), [
        [
          _('Yeri', 'Where'),
          kind === Kind.dragonfly ? `${zone(6)}, ${_('yusufçuk sürüsü olayı', 'dragonfly swarm event')}` : home(kind),
        ],
        [_('Darbesi', 'Damage'), String(w.dmg)],
        [_('Uyarı payı', 'Warning'), sec(w.aim, 2)],
        [_('Canı', 'Health'), String(w.hp)],
        [_('Ustalık', 'Skill'), `+${w.xp}`],
      ]);
    };
  // ---- görevler ----
  const DU: Record<string, string[]> = {
    cleaner: ['clean', 'groom', 'trash', 'moth'],
    nurse: ['feed', 'queen', 'give', 'warm'],
    builder: ['build', 'honey'],
    guard: ['guard', 'patrol', 'resin', 'ant', 'crab', 'dodge', 'mantis', 'lizard', 'dragonfly'],
    forager: [
      'nectar',
      'pollen',
      'flowers',
      'taste',
      'visit',
      'field',
      'trip',
      'race',
      'dew',
      'dance',
      'follow',
      'water',
    ],
  };
  const HOW: Record<string, string> = {
    clean: _(
      'Koyu tabanlı gözler kirlidir. Her göz için yeniden bas, parlak bölümde bırak.',
      'Dark cells are dirty. Press again for each one and release in the bright part.',
    ),
    groom: _(
      'Işıldayan arıya yaklaşman yeter, o da seni bekler.',
      'Just walk up to the glowing bee. It waits for you.',
    ),
    trash: _(
      'Çöpü al, ağızdan çık, ışık sütununa uç. Kendiliğinden düşer.',
      'Take the waste, leave through the entrance and fly to the light beam. It drops by itself.',
    ),
    moth: _(
      'Güve petekte gezer. Üstüne yürüyüp saldırı tuşunu basılı tut.',
      'The moth wanders on the comb. Walk up and hold attack.',
    ),
    feed: _(
      'Arı sütü gerekir. Bittiyse önce polen gözünden ye.',
      'You need royal jelly. If you run out, eat pollen first.',
    ),
    queen: _(
      'Orta petekteki kraliçeye yaklaş. Yakınındayken başka hücre işi araya girmez.',
      'Approach the queen on the middle comb. No other cell work gets in the way while she is near.',
    ),
    give: _(
      'Kursağında nektar varken aç bir arının yanına git. Her basış bir yudum verir.',
      'With nectar in your crop, go to a hungry bee. Each press gives one sip.',
    ),
    warm: _(
      'Kışın ve soğukta çıkar. Peteğin ortasında titre.',
      'Appears in winter and cold spells. Shiver in the middle of the comb.',
    ),
    build: _('Örülmüş gözlerin bittiği kenarda çalışılır.', 'Work at the edge where finished cells end.'),
    honey: _('Yarıdan dolu nektar gözünün üstünde kanat çırp.', 'Fan over a nectar cell that is more than half full.'),
    guard: _('Kovan ağzına kon ve bekle.', 'Land at the entrance and hold your post.'),
    resin: _(
      'Orman kenarındaki reçineyi al, kovan ağzına sür.',
      'Take resin at the forest edge and spread it at the entrance.',
    ),
    ant: _('İki iğne bir karıncaya yeter.', 'Two stings stop an ant.'),
    crab: _('Arı görüşünü aç, çiçekteki kızıl izi ara.', 'Turn on bee vision and look for the red trace on a flower.'),
    dodge: _('Uyarı halkası daralırken atıl. İki kez başar.', 'Dash while the warning ring closes. Do it twice.'),
    mantis: _('Arkasından yaklaş, sıyrıldıktan sonra vur.', 'Come from behind and strike after a dodge.'),
    lizard: _('Yüksekten yaklaş, zıplayınca sıyrıl.', 'Approach from above and dodge its leap.'),
    dragonfly: _('Üstüne gelmesini bekle, sıyrıl, peşinden vur.', 'Let it come, slip aside, then strike.'),
    nectar: _('En çok nektar ayçiçeğinde, sarmaşıkta ve lavantada.', 'Sunflowers, ivy and lavender hold the most.'),
    pollen: _('En çok polen gelincikte ve ayçiçeğinde.', 'Poppies and sunflowers carry the most.'),
    trip: _('Kursağın ya da sepetlerin dolunca yük tamamdır.', 'A full crop or full baskets complete the load.'),
    race: _('İlk halkayı geçince süre başlar.', 'The clock starts at the first ring.'),
    dew: _('Çam gövdesine konulur, çiçek açmasa da bulunur.', 'Found on pine trunks, even when flowers are scarce.'),
    dance: _('Önce verimli bir çiçek yeri bulmuş olmalısın.', 'You must have found a good patch first.'),
    water: _('Kuş banyosu insan bahçesindedir.', 'The bird bath is in the human garden.'),
    defend: _('Kovana saldırı olunca kendiliğinden gelir.', 'Comes by itself when the hive is attacked.'),
    rescue: _(
      'Yakında biri yaralanınca gelir. Süre {s} saniyedir.',
      'Comes when someone nearby is hurt. You have {s} seconds.',
    ).replace('{s}', String(DOWN_S)),
  };
  const dutyRow = (q: string) => {
    const d = duty(q),
      z = _('uzak bölge', 'far zone');
    return [
      `<b>${rich(d[o * 2]!, z)}</b>`,
      `${rich(d[o * 2 + 1]!, z)} ${HOW[q] ? `<span class="how">${HOW[q]}</span>` : ''}`,
      q === 'field' || q === 'visit'
        ? _('Bölgeye göre', 'By zone')
        : q === 'trip'
          ? `${risk(2)} ${risk(3)}`
          : risk(DUTY_RISK[q] ?? 1),
    ];
  };
  const duties = () =>
    JOBS.map(
      (j) =>
        h3(`duty-${j}`, job(j)) +
        table(
          [_('Görev', 'Task'), _('Ne yapılır', 'What to do'), _('Tehlike', 'Danger')],
          DU[j]!.map(dutyRow),
          'duties',
        ),
    ).join('');
  // ---- yetenekler ----
  const TR: Record<string, [IconName, string]> = {
    wings: ['wing', 'Wings'],
    sting: ['sting', 'Sting'],
    crop: ['drop', 'Crop'],
    warm: ['warm', 'Warm'],
    wise: ['book', 'Wise'],
    armor: ['guard', 'Armor'],
    quick: ['dash', 'Quick'],
    thrift: ['bolt', 'Thrift'],
    scout: ['eye', 'Scout'],
    healer: ['heart', 'Healer'],
    swift: ['sprint', 'Swift'],
  };
  const perks = () =>
    `<ul class="perks wide">${PERKS.map((x) => {
      const [i, n] = TR[x]!;
      return `<li>${ic(i)}<b>${T(`tr${n}` as Key)}</b><span>${T(`tr${n}D` as Key)}</span></li>`;
    }).join('')}</ul>`;
  const keyRows: [Action[], Key, string][] = [
    [['fwd', 'left', 'back', 'right'], 'kMove', _('Sol çubuk', 'Left stick')],
    [['up'], 'kUp', 'A'],
    [['down'], 'kDown', 'B'],
    [['sprint'], 'kSprint', 'RB'],
    [['dash'], 'kDash', 'LB'],
    [['use'], 'kUse', 'X'],
    [['attack'], 'kAttack', 'RT'],
    [['guard'], 'kGuard', 'LT'],
    [['warm'], 'kWarm', _('Yön tuşu ↓', 'D-pad ↓')],
    [['dance'], 'kDance', 'Y'],
    [['vision'], 'kVision', '–'],
    [['wheel'], 'kWheel', '–'],
    [['colony'], 'kColony', '–'],
    [['skip'], 'kSkip', '–'],
    [['give'], 'kGive', '–'],
    [['pause'], 'kPause', '–'],
  ];
  const controls = () =>
    table(
      [
        _('İş', 'Action'),
        _('Klavye ve fare', 'Keyboard and mouse'),
        _('Dokunmatik', 'Touch'),
        _('Oyun kolu', 'Gamepad'),
      ],
      keyRows.map(([a, n, g]) => [
        T(n),
        a.map((x) => `<kbd>${kn(DEFAULTS[x][0]!)}</kbd>`).join('') +
          (a.length === 1 && DEFAULTS[a[0]!][1] && kn(DEFAULTS[a[0]!][1]!) !== kn(DEFAULTS[a[0]!][0]!)
            ? ` ${_('ya da', 'or')} <kbd>${kn(DEFAULTS[a[0]!][1]!)}</kbd>`
            : ''),
        a[0] === 'fwd'
          ? _('Sol başparmak', 'Left thumb')
          : TK[a[0]!]
            ? `<i class="tk on">${ic(TK[a[0]!]!)}</i>`
            : a[0] === 'pause'
              ? `<i class="tk on">${ic('pause')}</i>`
              : _('Ekrandaki düğme', 'On-screen button'),
        g,
      ]),
      'keys',
    );
  const hud = () => {
    const L: [number, number, string, string][] = [
      [
        22.2,
        9,
        _('Görev kartı', 'Task card'),
        _(
          'Ne yapacağın, ne kadarının bittiği ve hedefin uzaklığı.',
          'What to do, your progress and the distance to the target.',
        ),
      ],
      [63.4, 3.2, T('compL'), _('Görevin ve kovanın yönü.', 'Where your task and the hive are.')],
      [
        86.6,
        5,
        _('Koloni', 'Colony'),
        _('Mevsim, saat, nüfus, bal ve çevredeki eşek arıları.', 'Season, time, population, honey and hornets around.'),
      ],
      [
        13,
        91,
        _('Beden göstergeleri', 'Body gauges'),
        _('Enerji, can, ısı; üstte kursak ve polen sepeti.', 'Energy, health, heat; crop and pollen baskets above.'),
      ],
      [
        19.8,
        91,
        _('Atılma', 'Dash'),
        _('Hücre dolunca yeniden atılabilirsin.', 'When the cell is full you can dash again.'),
      ],
      [
        37.4,
        82,
        _('Hedef işareti', 'Target marker'),
        _(
          'Yapılacak yeri gösterir. Çiçek ya da hücre de yanıp söner.',
          'Marks the spot. The flower or cell itself blinks too.',
        ),
      ],
      [
        58.8,
        95,
        _('Yapabileceğin iş', 'What you can do'),
        _(
          'Yakınındaki şeyle ne yapacağın ve hangi tuşa basacağın.',
          'What you can do with the thing nearby, and which key does it.',
        ),
      ],
    ];
    return `<figure class="hud wide"><div class="shot">${img(_('hud', 'hud-en'), _('Oyun ekranı', 'The game screen'), 1600, 900)}${L.map(([x, y], i) => `<b style="left:${x}%;top:${y}%">${i + 1}</b>`).join('')}</div><ol>${L.map(([, , a, b]) => `<li><b>${a}</b> ${b}</li>`).join('')}</ol></figure>`;
  };
  const signals = (['come', 'food', 'danger', 'empty', 'thanks', 'follow'] as const)
    .map((s, i) => {
      const key = (['sigCome', 'sigFood', 'sigDanger', 'sigEmpty', 'sigThanks', 'sigFollow'] as const)[i]!;
      return `<li>${ic(s === 'danger' ? 'alarm' : s === 'food' ? 'flower' : s)}<b>${T(key)}</b></li>`;
    })
    .join('');
  const perkLevels = [1, 2, 3, 4, 5].map((l) => 12 * l * l);

  // ---- bölümler ----
  interface Sec {
    id: string;
    t: string;
    b: string;
  }
  const G: [string, Sec[]][] = [
    [
      _('Başlangıç', 'Getting started'),
      [
        {
          id: 'start',
          t: _('İlk üç dakika', 'Your first three minutes'),
          b:
            p(
              _(
                'Üyelik yok. Ad yazıp doğarsın ve bir petek gözünün içinde uyanırsın. Oyun ilk işleri sırayla öğretir. Birini kendiliğinden yaparsan ders sonrakine geçer.',
                'There is no sign-up. Type a name, be born, and wake up inside a comb cell. The game teaches the first jobs in order. If you do one on your own, it moves on.',
              ),
            ) +
            `<ol class="steps">${TABLES.first.map((f) => `<li><b>${f[o * 2]}</b><span>${rich(f[o * 2 + 1]!)}</span></li>`).join('')}</ol>` +
            note(
              _(
                `İşler ${k('use')} ile yapılır ve her iş yeni bir basış ister. Tuşu basılı tut, halka parlak bölüme girince bırak: iş hemen biter, daha çok ustalık ve biraz enerji kazanırsın. Bırakmazsan iş yavaş biter ve az kazandırır, erken bırakırsan boşa gider. Çiçeğe ya da göze kendin gidersin; son adımda ${k('use')} arını kondurur.`,
                `Work is done with ${k('use')}, and every job needs a new press. Hold the key and let go when the ring enters the bright part: the job finishes at once and earns more skill and a little energy. Keep holding and it finishes slowly for less; let go early and it is lost. You get to the flower or cell yourself; for the last step ${k('use')} lands your bee.`,
              ),
            ),
        },
        {
          id: 'controls',
          t: T('controls'),
          b:
            controls() +
            p(
              _(
                'Klavye tuşlarını Ayarlar → Kontrol bölümünden değiştirebilirsin. Fare tekerleği ya da ekranın sağında iki parmak kamerayı yakınlaştırır.',
                'You can rebind the keyboard under Settings → Controls. The mouse wheel, or a two-finger pinch on the right half of the screen, zooms the camera.',
              ),
            ),
        },
        { id: 'screen', t: _('Ekranda ne var', 'Reading the screen'), b: hud() },
        {
          id: 'survive',
          t: _('Hayatta kalmak', 'Staying alive'),
          b:
            p(
              _(
                'Bir arının üç derdi vardır: yakıtı, ısısı ve kanatları.',
                'A bee worries about three things: fuel, heat and wings.',
              ),
            ) +
            table(
              [_('Belirti', 'Symptom'), _('Neden', 'Why'), _('Ne yapmalı', 'What to do')],
              [
                [
                  T('energy') + ' ↓',
                  _(
                    'Uçmak enerji yakar, hızlanmak yaklaşık üç kat fazla yakar. Yük de tüketimi artırır.',
                    'Flying burns energy, sprinting burns about three times as much. Cargo adds to it.',
                  ),
                  _(
                    `Çiçekten nektar iç, kovanda bal ye ya da bir bakıcıdan besin iste. Hiçbiri yakında değilse kon ve ${k('use')} basılı tut: arın çiy yalayıp ${REST} enerjiye kadar toparlanır. Bu ${25} saniye kadar sürer.`,
                    `Drink nectar, eat honey in the hive, or ask a nurse for food. If none is near, land and hold ${k('use')}: your bee sips dew and recovers up to ${REST} energy in about ${25} seconds.`,
                  ),
                ],
                [
                  _('Üşüme', 'Cold'),
                  _(
                    `Göğüs ${HEAT.takeoff} °C altındaysa kalkamazsın, ${nf(HEAT.sustain, 1)} °C altında havada kalamazsın.`,
                    `Below ${HEAT.takeoff} °C you cannot take off; below ${nf(HEAT.sustain, 1)} °C you cannot stay in the air.`,
                  ),
                  _(
                    `${k('warm')} basılı tutup titre. Gece ve kışın kovanda kal.`,
                    `Hold ${k('warm')} to shiver. Stay in the hive at night and in winter.`,
                  ),
                ],
                [
                  _('Aşırı ısınma', 'Overheating'),
                  _('Sıcak günde uzun süre hızlı uçmak.', 'Sprinting for long on a hot day.'),
                  _(
                    'Konup dinlen ya da su al. Kursağındaki su seni soğutur.',
                    'Land and rest, or collect water. Water in your crop cools you.',
                  ),
                ],
                [
                  _('Islanma', 'Wet wings'),
                  _('Yağmur ve göl. Çok ıslanan arı uçamaz.', 'Rain and the pond. A soaked bee cannot fly.'),
                  _('Ağaç altına ya da kovana sığın.', 'Shelter under a tree or in the hive.'),
                ],
                [
                  T('hp') + ' ↓',
                  _('Saldırı, zehir, soğuk ve aşırı ısı.', 'Attacks, poison, cold and extreme heat.'),
                  _(
                    'Kovanda hızla iyileşirsin. Başka bir arının seni temizlemesi ya da beslemesi de can verir.',
                    'You heal quickly in the hive. Being groomed or fed by another bee helps too.',
                  ),
                ],
                [
                  _('Kanat yıpranması', 'Wing wear'),
                  _(
                    'Uçtukça birikir, geri gelmez. Hızlı uçuş ve erken yaşta tarlacılık hızlandırır.',
                    'It builds up with every flight and never heals. Sprinting and foraging too young speed it up.',
                  ),
                  _(
                    'Gerekmedikçe hızlanma. Yaşlı arı daha yavaş uçar.',
                    'Sprint only when you need to. Old bees fly slower.',
                  ),
                ],
              ],
              'sym',
            ) +
            note(
              _(
                'Açlık tek başına oyuncuyu öldürmez. Canın 15’in altına açlıktan inmez, konup dinlenerek her zaman toparlanabilirsin.',
                'Hunger alone cannot kill a player. It never takes you below 15 health, so you can always land and recover.',
              ),
            ),
        },
      ],
    ],
    [
      _('Kovan', 'The hive'),
      [
        {
          id: 'life',
          t: _('Ömür ve meslekler', 'Life and jobs'),
          b:
            p(
              _(
                `Bir arı günü ${min(BEE_DAY_S)}, bütün ömür ${LIFE_DAYS} arı günü, yani ${min(LIFE_DAYS * BEE_DAY_S)} etkin oyundur. Çıkınca arın hücresinde uyur ve yaşlanmaz.`,
                `One bee day is ${min(BEE_DAY_S)} and a whole life is ${LIFE_DAYS} bee days: ${min(LIFE_DAYS * BEE_DAY_S)} of active play. When you leave, your bee sleeps in its cell and does not age.`,
              ),
            ) +
            life() +
            p(
              _(
                'Yaş işleri kilitlemez, verimi belirler. Yaşına uygun işi tam hızda, diğerlerini dörtte üç hızda yaparsın. Üçüncü dakikadan sonra istediğin zaman uçabilirsin.',
                'Age never locks a job, it sets how well you do it. Work that fits your age goes at full speed, anything else at about three quarters. After the first few minutes you may fly whenever you like.',
              ),
            ),
        },
        {
          id: 'cells',
          t: _('Petek gözleri', 'Comb cells'),
          b:
            `<figure class="wide">${img('cells', _('Kuluçka gözleri: yumurtalar, kıvrık larvalar ve kapalı gözler', 'Brood cells: eggs, curled larvae and capped cells'), 960, 600)}<figcaption>${_('Kuluçka: küçük beyaz yumurtalar, kıvrık larvalar, mumla kapanmış gözler. Sarı çerçeve görevinin gösterdiği gözdür.', 'Brood: small white eggs, curled larvae and wax-capped cells. The yellow frame marks the cell your task points to.')}</figcaption></figure>` +
            table(
              [_('Göz', 'Cell'), _('Nasıl görünür', 'What it looks like'), _('Ne yapılır', 'What you can do')],
              [
                [
                  _('Temiz', 'Clean'),
                  _('Boş ve parlak.', 'Empty and shiny.'),
                  _(
                    'Nektar ya da polen boşalt. Kraliçe buraya yumurtlar.',
                    'Unload nectar or pollen. The queen lays here.',
                  ),
                ],
                [
                  _('Kirli', 'Dirty'),
                  _('Koyu taban, mum kırıntısı.', 'Dark floor with wax debris.'),
                  _('Temizle ya da çöpünü dışarı taşı.', 'Clean it, or carry the waste out.'),
                ],
                [
                  _('Yumurta', 'Egg'),
                  _('Küçük beyaz çubuk.', 'A small white rod.'),
                  _(`${min(BROOD.egg)} sonra larva olur.`, `Becomes a larva after ${min(BROOD.egg)}.`),
                ],
                [
                  _('Larva', 'Larva'),
                  _('Kıvrık ve beyaz. Aç olan küçülür.', 'Curled and white. Hungry ones shrink.'),
                  _(
                    `Arı sütüyle besle. ${min(BROOD.larva)} sürer, bakımsız kalan ölür.`,
                    `Feed it royal jelly. Lasts ${min(BROOD.larva)}; neglected larvae die.`,
                  ),
                ],
                [
                  _('Kapalı kuluçka', 'Capped brood'),
                  _('Mat mum kapak.', 'Matte wax cap.'),
                  _(`${min(BROOD.pupa)} sonra yeni bir arı çıkar.`, `A new bee emerges after ${min(BROOD.pupa)}.`),
                ],
                [
                  T('pollen'),
                  _('Renkli, taneli.', 'Colourful and grainy.'),
                  _('Ye: arı sütü üretirsin.', 'Eat it to make royal jelly.'),
                ],
                [
                  T('nectar'),
                  _('Parlak ve sıvı.', 'Shiny and liquid.'),
                  _('Üstünde kanat çırp, bala dönsün. Açsan iç.', 'Fan over it to ripen honey. Drink it when hungry.'),
                ],
                [
                  T('honey'),
                  _('Sırlı, altın rengi.', 'Sealed and golden.'),
                  _('Koloninin kışlığı. Açsan ye.', 'The winter store. Eat it when hungry.'),
                ],
              ],
            ),
        },
        {
          id: 'queen',
          t: _('Kraliçe, kuluçka ve bal', 'Queen, brood and honey'),
          b:
            `<figure class="wide">${img('queen', _('Kraliçe bir göze yumurtluyor', 'The queen laying an egg'), 960, 600)}<figcaption>${_('Kraliçe orta petekte gezer ve temiz gözlere yumurtlar.', 'The queen walks the middle comb and lays into clean cells.')}</figcaption></figure>` +
            ul(
              _(
                'Kraliçe acıktıkça bakıcılara iş çıkar. Arı sütünle besle.',
                'The hungrier the queen, the more nurses are needed. Feed her with royal jelly.',
              ),
              _(
                'Kraliçe ölürse koloni yenisini yetiştirir. Bu 8 dakika sürer ve o arada yumurta olmaz.',
                'If the queen dies, the colony raises a new one. It takes 8 minutes, with no eggs until then.',
              ),
              _(
                'Kuluçka 34–35 °C ister. Yazın peteğe su yay, kışın titreyerek ısıt.',
                'Brood needs 34–35 °C. Spread water on the comb in summer, shiver in winter.',
              ),
              _(
                'Beslediğin larvadan doğan oyuncu daha güçlü başlar ve seni tanır.',
                'A player born from a larva you fed starts stronger and learns your name.',
              ),
              _(
                'Koloni ilkbaharda çok kalabalıklaşırsa oğul verir: bir kısmı ayrılır, yeni bir kuşak başlar.',
                'A crowded colony swarms in spring: part of it leaves and a new generation begins.',
              ),
              _(
                'Kış başında yeterli bal yoksa koloni küçülür. Yeterli olup olmadığı koloni panelinde yazar.',
                'Without enough honey the colony shrinks in winter. The colony panel tells you if there is enough.',
              ),
            ) +
            p(
              _(
                `${k('colony')} koloni panelini açar: nüfus, bal, kuluçka, kovan ısısı, giriş sıvası ve en çalışkanlar.`,
                `${k('colony')} opens the colony panel: population, honey, brood, temperature, entrance seal and the hardest workers.`,
              ),
            ),
        },
        {
          id: 'dance',
          t: _('Dans ve işaretler', 'Dances and signals'),
          b:
            p(
              _(
                'Metin sohbeti yok. Arılar gibi dansla ve kokuyla anlaşırsınız.',
                'There is no text chat. You communicate as bees do, by dance and scent.',
              ),
            ) +
            h3('waggle', T('kDance')) +
            `<div class="split"><svg class="wag" viewBox="0 0 240 200" role="img" aria-label="${_('Salınım dansı şeması', 'Waggle dance diagram')}"><path class="loop" d="M120 160C60 160 40 40 120 40M120 160c60 0 80-120 0-120"/><path class="run" d="M120 160q8-10 0-20t0-20 0-20 0-20 0-20 0-20"/><path class="arr" d="M120 24l10 18h-20z"/><text x="120" y="190">${_('Yukarı = güneşin yönü', 'Up = direction of the sun')}</text></svg><div>${ul(_('Verimli bir çiçek yeri bul, kovana dön.', 'Find a good patch and return to the hive.'), _(`Peteğin ortasında ${k('dance')} ile başla.`, `Start in the middle of the comb with ${k('dance')}.`), _('Sallanarak yürünen çizginin yönü güneşe göre besinin yönünü, süresi uzaklığını anlatır.', 'The angle of the waggle run shows the direction relative to the sun; its length shows the distance.'), _('Arkanda yürüyen oyuncunun haritasında o yer işaretlenir.', 'Players walking behind you get the spot marked on their compass.'))}</div></div>` +
            h3('wheel', T('kWheel')) +
            p(
              _(
                `${k('wheel')} çarkı açar. Seçtiğin işaret yakındaki herkese kendi dilinde görünür.`,
                `${k('wheel')} opens the wheel. Everyone nearby sees your signal in their own language.`,
              ),
            ) +
            `<ul class="sig">${signals}</ul>`,
        },
      ],
    ],
    [
      _('Çayır', 'The meadow'),
      [
        {
          id: 'map',
          t: _('Harita ve bölgeler', 'Map and zones'),
          b:
            map() +
            `<div class="zones wide">${AREAS.slice(0, 8)
              .map((_a, z) => {
                const g = GROUNDS[z]!,
                  Z: [string, string][] = [
                    ['Kovanın önü. Nektar için en güvenli yer.', 'Right outside the hive. The safest nectar.'],
                    [
                      'Bol nektar, ama çiçeklerin arasında peygamberdeveleri bekler.',
                      'Rich nectar, but mantises wait among the flowers.',
                    ],
                    [
                      'Nektarı yok, poleni çok. Kertenkele alçaktan uçanı kapar.',
                      'No nectar, plenty of pollen. A lizard snaps up low flyers.',
                    ],
                    [
                      'En verimli çiçekler. Boyları uzun, yolu uzak.',
                      'The most rewarding flowers. Tall, and far from home.',
                    ],
                    [
                      'Hem nektar hem polen. Yengeç örümceklerine dikkat.',
                      'Both nectar and pollen. Watch for crab spiders.',
                    ],
                    [
                      'Saksılar, çit ve kuş banyosu. Bazı sabahlar ilaçlanır.',
                      'Pots, a fence and a bird bath. Sprayed on some mornings.',
                    ],
                    [
                      'Su burada. Kurbağalar nilüferlerde, yusufçuklar havada.',
                      'Water is here. Frogs on the lilies, dragonflies above.',
                    ],
                    [
                      'Reçine, çam balı ve sarmaşık. Ağlar, karıncalar ve eşek arısı yuvası da burada.',
                      'Resin, honeydew and ivy, along with webs, ants and the hornet nest.',
                    ],
                  ];
                return `<article id="zone-${z}">${img(`zone${z}`, zone(z), 800, 500)}<h3>${zone(z)} ${risk(g.risk)}</h3><p>${Z[z]![o]}</p></article>`;
              })
              .join('')}</div>` +
            p(
              _(
                `Dünya ${nf(WORLD_HALF / 50)} × ${nf(WORLD_HALF / 50)} metre. Arı 1,4 santimetre olduğu için bir uçtan bir uca uçmak yaklaşık bir buçuk dakika sürer.`,
                `The world is ${nf(WORLD_HALF / 50)} by ${nf(WORLD_HALF / 50)} metres. You are 1.4 centimetres long, so crossing it takes about a minute and a half.`,
              ),
            ),
        },
        {
          id: 'flowers',
          t: _('Çiçekler', 'Flowers'),
          b:
            p(
              _(
                `Her çiçek kendi mevsiminde açar. Boşalan çiçek birkaç dakikada yeniden dolar. ${k('vision')} arı görüşünü açar: dolu çiçeklerin morötesi izleri parlar.`,
                `Every flower has its season. An empty one refills within minutes. ${k('vision')} switches on bee vision: full flowers glow with ultraviolet guides.`,
              ),
            ) + bloom(),
        },
        {
          id: 'seasons',
          t: _('Gün, hava ve mevsimler', 'Day, weather and seasons'),
          b:
            p(
              _(
                `Bir gün ${min(DAY_S)}, bir yıl ${nf(YEAR_S / 3600)} saat sürer ve herkes için aynıdır. Kış Türkiye saatiyle 01, 05, 09, 13, 17 ve 21’de başlar.`,
                `A day lasts ${min(DAY_S)} and a year ${nf(YEAR_S / 3600)} hours, the same for everyone. Winter starts every four hours, at 02:00, 06:00, 10:00, 14:00, 18:00 and 22:00 UTC.`,
              ),
            ) +
            year() +
            ul(
              _(
                'Gece soğuktur ve çiçek görevi verilmez. Kovanda çalış ya da güve avla.',
                'Nights are cold and bring no flower tasks. Work in the hive or hunt moths.',
              ),
              _(
                'Yağmur kanatları ağırlaştırır. Gökyüzü kararınca dönmeye başla.',
                'Rain weighs wings down. Head home when the sky darkens.',
              ),
              _(
                'Kışın çiçek yoktur. Koloni salkım olur, herkes sırayla titreyip ısıtır.',
                'Winter has no flowers. The colony clusters and takes turns shivering.',
              ),
            ),
        },
      ],
    ],
    [
      _('Görevler ve gelişim', 'Tasks and growth'),
      [
        {
          id: 'duties',
          t: _('Bütün görevler', 'Every task'),
          b:
            p(
              _(
                'Görev bitince üç seçenek gelir. Rakam tuşuyla ya da dokunarak seçersin; seçmezsen ilki başlar. Görevler yaşına, mevsime, havaya ve koloninin ihtiyacına göre değişir.',
                'After each task you get three options. Pick one with a number key or a tap; if you do nothing, the first one starts. Tasks follow your age, the season, the weather and what the colony needs.',
              ),
            ) +
            table(
              [_('Tehlike', 'Danger'), T('energy'), T('hp'), _('Ustalık', 'Skill')],
              ([1, 2, 3] as const).map((r) => [
                risk(r),
                `+${REWARDS[r].energy}`,
                `+${REWARDS[r].hp}`,
                `+${REWARDS[r].xp}`,
              ]),
              'num',
            ) +
            p(
              _(
                `Art arda görev bitirmek seri yapar, her halka ödülü ${pct(10)} artırır (en çok 5). Görev atlamak ya da yere düşmek seriyi sıfırlar. Beğenmediğin görevi ${k('skip')} ile değiştir.`,
                `Finishing tasks in a row builds a streak worth ${pct(10)} more reward per step, up to 5. Skipping or being knocked down resets it. Swap a task you dislike with ${k('skip')}.`,
              ),
            ) +
            duties() +
            h3('duty-urgent', T('urgent')) +
            table(
              [_('Görev', 'Task'), _('Ne yapılır', 'What to do'), _('Tehlike', 'Danger')],
              ['defend', 'rescue'].map(dutyRow),
              'duties',
            ),
        },
        {
          id: 'perks',
          t: _('Düzey ve yetenekler', 'Levels and abilities'),
          b:
            p(
              _(
                `Her meslekte 5 düzey vardır (${perkLevels.join(', ')} ustalık). Her düzey o işi ${pct(10)} hızlandırır ve üç yetenekten birini seçtirir. Bir ömürde en çok ${MAX_PERKS} yetenek taşırsın.`,
                `Each job has 5 levels (${perkLevels.join(', ')} skill). A level makes that work ${pct(10)} faster and lets you choose one of three abilities. You can carry up to ${MAX_PERKS} in a lifetime.`,
              ),
            ) + perks(),
        },
        {
          id: 'events',
          t: _('Koloni olayları', 'Colony events'),
          b:
            p(
              _(
                'Birkaç dakikada bir bütün koloninin ortak işi başlar. Hedef oyuncu sayısına göre büyür. Başarıya katkın varsa ödülü alırsın: +30 enerji, +25 can, +14 ustalık.',
                'Every few minutes the whole colony gets a shared goal that scales with the number of players. If you helped and it succeeds, you earn +30 energy, +25 health and +14 skill.',
              ),
            ) +
            table(
              [_('Olay', 'Event'), _('Ne olur', 'What happens'), _('Süre', 'Time')],
              (
                [
                  ['flow', 180],
                  ['ants', 160],
                  ['moths', 150],
                  ['swarm', 130],
                ] as const
              ).map(([e, s]) => {
                const E = TABLES.event[e]!;
                return [
                  `<b>${E[o * 2]}</b>`,
                  E[o * 2 + 1]!.replace('{z}', _('Bir tarla', 'A field')).replace('over the A field', 'over a field'),
                  sec(s, 0),
                ];
              }),
            ),
        },
      ],
    ],
    [
      _('Tehlikeler', 'Danger'),
      [
        {
          id: 'foes',
          t: _('Avcılar ve avlar', 'Hunters and prey'),
          b:
            p(
              _(
                `Saldırıya hazırlanan her hayvanın üstünde daralan bir halka belirir. Halka kapanmadan ${k('dash')} ile sıyrıl. Kırmızı işaretli olan senin peşindedir.`,
                `A closing ring appears over any animal about to strike. Slip away with ${k('dash')} before it closes. A red marker means it is after you.`,
              ),
            ) +
            `<div class="beasts wide">${[
              beast('hornet', T('thHornet'), rich(T('enHornetD')), [
                [_('Yeri', 'Where'), _('Kovan girişi, çayır', 'Hive entrance, meadow')],
                [_('Darbesi', 'Damage'), '34'],
                [_('Canı', 'Health'), '100'],
              ]),
              wild(Kind.crab, 'thCrab', 'enCrabD'),
              wild(Kind.mantis, 'thMantis', 'enMantisD'),
              wild(Kind.lizard, 'thLizard', 'enLizardD'),
              wild(Kind.dragonfly, 'thDragonfly', 'enDragonflyD'),
              beast('frog', T('thFrog'), rich(T('enFrogD')), [
                [_('Yeri', 'Where'), zone(6)],
                [_('Darbesi', 'Damage'), '72'],
              ]),
              beast('spider', T('enWeb'), rich(T('enWebD')), [
                [_('Yeri', 'Where'), zone(7)],
                [_('Darbesi', 'Damage'), _('saniyede 13', '13 per second')],
              ]),
              beast('bird', T('thBird'), rich(T('enBirdD')), [
                [_('Yeri', 'Where'), _('2,3 metrenin üstü, gündüz', 'Above 2.3 metres, by day')],
                [_('Darbesi', 'Damage'), '78'],
              ]),
              wild(Kind.ant, 'thAnt', 'enAntD'),
              beast(
                'moth',
                T('thMoth'),
                _(
                  'Peteği kemirir, sana saldırmaz. Yaklaşınca kaçar.',
                  'It chews the comb and does not attack. It flees when you come close.',
                ),
                [
                  [_('Yeri', 'Where'), _('Kovan, çoğunlukla gece', 'The hive, mostly at night')],
                  [_('Canı', 'Health'), String(WILD[Kind.moth]!.hp)],
                  [_('Ustalık', 'Skill'), `+${WILD[Kind.moth]!.xp}`],
                ],
              ),
              beast(
                'grub',
                T('thGrub'),
                _('Eşek arılarının avı. Arılar ona dokunmaz.', 'Prey for hornets. Bees leave it alone.'),
                [
                  [_('Yeri', 'Where'), home(Kind.grub)],
                  [_('Canı', 'Health'), String(WILD[Kind.grub]!.hp)],
                ],
              ),
            ].join('')}</div>` +
            h3('spray', _('İlaç bulutu', 'Pesticide cloud')) +
            p(
              _(
                'İnsan bahçesi bazı sabahlar ilaçlanır. 12 saniye önce uyarı gelir, bulut bir buçuk dakikaya yakın kalır. İçindeysen yüksel ya da bahçeden çık.',
                'The human garden is sprayed on some mornings. You are warned 12 seconds ahead, and the cloud lasts almost a minute and a half. If you are inside, climb or leave the garden.',
              ),
            ),
        },
        {
          id: 'combat',
          t: _('Dövüş', 'Combat'),
          b:
            facts(
              [sec(DASH.safe, 2), _('dokunulmazlık penceresi', 'untouchable window')],
              [sec(DASH.cool), _('atılma beklemesi', 'dash cooldown')],
              ['×1,6'.replace(',', o ? '.' : ','), _('karşı vuruş gücü', 'counter damage')],
              [sec(2.4), _('karşı vuruş fırsatı', 'counter window')],
            ) +
            ul(
              _(
                `${k('attack')} basılı tut: arın baktığın düşmana yönelir ve menzile girince vurur.`,
                `Hold ${k('attack')}: your bee steers to the enemy you look at and strikes once in reach.`,
              ),
              _(
                `Tam zamanında ${k('dash')}: saldırı boşa gider ve kısa bir süre daha sert vurursun.`,
                `${k('dash')} at the right moment: the attack misses and you hit harder for a moment.`,
              ),
              _(
                `Yürürken ${k('guard')} basılı tutmak nöbettir. Isırık ${pct(40)} az acıtır.`,
                `Holding ${k('guard')} while walking means standing guard. Bites hurt ${pct(40)} less.`,
              ),
              _(
                'Yakalanırsan ya da ağa düşersen tuşlara art arda bas.',
                'If you are grabbed or caught in a web, tap repeatedly to break free.',
              ),
            ) +
            h3('ball', T('ballT')) +
            p(
              _(
                `Tek arı eşek arısını zor yener. ${k('guard')} ile ona sarıl; sekiz arı olunca topun içi ${BALL.lethal} °C’yi aşar ve eşek arısı ölür. Yedi arı yetmez. Sarılıyken ${k('warm')} basılı tutmak ısınmayı hızlandırır.`,
                `A single bee rarely beats a hornet. Cling to it with ${k('guard')}: once eight bees hold on, the ball passes ${BALL.lethal} °C and the hornet dies. Seven are not enough. Holding ${k('warm')} while clinging heats the ball faster.`,
              ),
            ),
        },
        {
          id: 'death',
          t: _('Yaralanma, ölüm ve yeniden doğuş', 'Injury, death and rebirth'),
          b: ul(
            _(
              `Canın bitince ${DOWN_S} saniye yaralı kalırsın. Başka bir arı yanında ${k('use')} basılı tutup seni 4 saniyede kaldırır ya da ${k('guard')} ile taşıyıp kovana götürür.`,
              `At zero health you stay down for ${DOWN_S} seconds. Another bee can revive you in 4 seconds by holding ${k('use')}, or carry you home with ${k('guard')}.`,
            ),
            _(`Yaralıyken ${k('wheel')} ile yardım çağırabilirsin.`, `While down, call for help with ${k('wheel')}.`),
            _(
              'Kurtulmazsan ömrün biter ve Yaşam Kartın çıkar. Kartı görsel olarak kaydedebilirsin.',
              'If nobody comes, that life ends and you get a Life Card you can save as an image.',
            ),
            _(
              'Yeni yumurtadan doğarsın. Ustalığının dörtte biri ve seçtiğin bir yetenek yavruna geçer.',
              'You are born again from a new egg. A quarter of your skill and one ability of your choice carry over.',
            ),
            _(
              'Bağlantın dışarıda koparsa arın 60 saniye boyunca kendisi eve döner.',
              'If you disconnect outside, your bee flies home by itself for 60 seconds.',
            ),
          ),
        },
      ],
    ],
    [
      _('Eşek arısı', 'The hornet'),
      [
        {
          id: 'hornet',
          t: _('Eşek arısı olarak oynamak', 'Playing as a hornet'),
          b:
            p(
              _(
                `Girişte eşek arısını seçebilirsin. Her ${HORNET_RATIO} arıya 1 yer vardır. Arın ve eşek arın ayrı karakterlerdir, ikisi de saklanır.`,
                `You can choose the hornet at the start. There is one place for every ${HORNET_RATIO} bees. Your bee and your hornet are separate characters and both are saved.`,
              ),
            ) +
            `<figure class="wide">${img('nest', _('Devrik kütükteki eşek arısı yuvası', 'The hornet nest in a fallen log'), 800, 500)}<figcaption>${_('Yuva orman kenarındaki devrik kütüğün içinde.', 'The nest is inside the fallen log at the forest edge.')}</figcaption></figure>` +
            `<ol class="steps"><li><b>${_('Avlan', 'Hunt')}</b><span>${_(`Kovan girişinde bir arıya bakıp ${k('guard')} basılı tut. Yaralı arı daha kolay yakalanır; önce ${k('attack')} ile ısır.`, `At the hive entrance, look at a bee and hold ${k('guard')}. Hurt bees are easier to grab, so bite first with ${k('attack')}.`)}</span></li><li><b>${_('Bırakma', 'Hold on')}</b><span>${_('Avın çırpınır. On saniye tutarsan av senindir.', 'Your prey struggles. Hold it for ten seconds and it is yours.')}</span></li><li><b>${_('Yuvayı doyur', 'Feed the nest')}</b><span>${_('Avını larvalara götür. Karşılığında salgılarını içersin: en hızlı enerji kaynağın budur.', 'Bring it to the larvae. In return you drink their secretion, your fastest source of energy.')}</span></li><li><b>${_('Bal çal', 'Steal honey')}</b><span>${_('Kovana girip bal gözlerinde çalış. En ölümcül işin bu.', 'Enter the hive and work on honey cells. This is your deadliest job.')}</span></li></ol>` +
            ul(
              _(
                'Sana sarılan arıları hemen ısır ya da hızla uzaklaş. Sekizi birden ölüm demektir.',
                'Bite off bees that cling to you, or fly away fast. Eight at once means death.',
              ),
              _(
                'Arılar girişi reçineyle daraltır. Sıva arttıkça içeri girerken yavaşlarsın.',
                'Bees seal the entrance with resin. The more there is, the slower you squeeze through.',
              ),
              _(
                'Uzaktaysan ağaç özsuyu ya da çiçek de enerji verir.',
                'Far from the nest, tree sap and flowers also give energy.',
              ),
            ),
        },
      ],
    ],
    [
      _('Diğer', 'More'),
      [
        {
          id: 'settings',
          t: T('settings'),
          b:
            p(
              _(
                'Ayarlar oyun içinde açılınca oyun görüntüsü yanda kalır, değişikliği anında görürsün.',
                'When you open settings in the game, the view stays beside them so you see each change at once.',
              ),
            ) +
            table(
              [_('Sekme', 'Tab'), _('Neler var', 'What is there')],
              [
                [
                  T('tabCam'),
                  _(
                    'Uzaklık, görüş açısı, yükseklik, omuz kayması, takip yumuşaklığı, bakış hızları, sarsıntı ve yana yatma.',
                    'Distance, field of view, height, shoulder offset, follow smoothness, look speeds, shake and banking.',
                  ),
                ],
                [
                  T('tabView'),
                  _(
                    'Kalite, çözünürlük, gölge, çimen, tüy, alan derinliği, kare hızı sınırı ve ölçer.',
                    'Quality, resolution, shadows, grass, fur, depth of field, frame limit and meter.',
                  ),
                ],
                [
                  T('tabCtl'),
                  _(
                    'Tuş atama, konma ve saldırı yardımı, hızlanma kilidi, düğme boyu, solak düzen.',
                    'Key binding, landing and attack assist, sprint lock, button size, left-handed layout.',
                  ),
                ],
                [
                  T('tabSnd'),
                  _(
                    'Efekt, vızıltı, doğa ve arayüz sesleri ayrı ayrı.',
                    'Separate levels for effects, wing buzz, nature and interface.',
                  ),
                ],
                [
                  T('tabHud'),
                  _(
                    'Gösterge boyu, adlar, hasar sayıları, pusula, ipuçları, renk körlüğü renkleri, az hareket.',
                    'Display size, names, damage numbers, compass, tips, colour-blind colours, reduced motion.',
                  ),
                ],
              ],
            ),
        },
        {
          id: 'faq',
          t: _('Sık sorulanlar', 'Questions'),
          b: (
            [
              [
                _('Ücretli mi, üyelik gerekir mi?', 'Is it paid? Do I need an account?'),
                _(
                  'Hayır. Arın bu tarayıcıda saklanır. Başka cihazda sürdürmek için mola ekranından kurtarma kodu al.',
                  'No. Your bee is stored in this browser. To continue on another device, get a recovery code from the pause screen.',
                ),
              ],
              [
                _('Arkadaşımla nasıl oynarım?', 'How do I play with a friend?'),
                _(
                  'Mola ekranındaki “Arkadaş çağır” bağlantısını gönder. Bağlantıyla gelen, komşu hücrende doğar.',
                  'Send the “Invite a friend” link from the pause screen. Whoever opens it is born in the cell next to yours.',
                ),
              ],
              [
                _('Kaç kişi oynayabilir?', 'How many can play?'),
                _(
                  `Bir kovanda ${MAX_PLAYERS} oyuncu. Boş yerleri botlar doldurur, dünyada en az ${MIN_BEES} arı bulunur.`,
                  `${MAX_PLAYERS} players per hive. Bots fill the gaps, so there are always at least ${MIN_BEES} bees.`,
                ),
              ],
              [
                _('Takılıyor, ne yapayım?', 'It runs slowly. What can I do?'),
                _(
                  'Ayarlar → Görüntü bölümünde kaliteyi düşür. Çimen ve tüy ayarı en çok kazandırandır.',
                  'Lower the quality under Settings → Graphics. Grass and fur make the biggest difference.',
                ),
              ],
              [
                _('Görevin yerini bulamıyorum.', 'I cannot find my task.'),
                _(
                  'Pusuladaki simgeyi izle. Uzaktaysa ışık sütunu, yakındaysa yanıp sönen çiçek ya da göz görürsün. Bir türlü olmuyorsa başka görev iste.',
                  'Follow the icon on the compass. From afar you see a beam of light, up close a blinking flower or cell. If it does not work out, ask for another task.',
                ),
              ],
              [
                _('Hangi tarayıcılar çalışır?', 'Which browsers work?'),
                _(
                  'WebGL 2 destekleyen güncel Chrome, Safari, Firefox ve Edge.',
                  'Current versions of Chrome, Safari, Firefox and Edge with WebGL 2.',
                ),
              ],
            ] as [string, string][]
          )
            .map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`)
            .join(''),
        },
        {
          id: 'source',
          t: _('Kaynak kodu', 'Source code'),
          b:
            p(
              _(
                'COLONYTE’nin kaynak kodu GitHub’da herkese açık. İnceleyebilir, kendi bilgisayarında çalıştırabilir ve geliştirme önerebilirsin.',
                'The source code of COLONYTE is public on GitHub. You can read it, run it on your own computer and propose improvements.',
              ),
              _(
                'Lisans kaynağı açık ama ticari olmayan bir lisanstır: oyunun kopyası yayımlanamaz, satılamaz ve gelir için kullanılamaz.',
                'It is source-available under a non-commercial license: copies of the game may not be published, sold or used to earn money.',
              ),
            ) +
            `<p class="acts"><a class="btn" href="${REPO}">${ic('github')}GitHub</a><a class="link" href="${REPO}/blob/main/LICENSE">${_('Lisans', 'License')}</a><a class="link" href="${REPO}/blob/main/CONTRIBUTING.md">${_('Nasıl katkı yapılır', 'How to contribute')}</a><a class="link" href="/licenses.txt">${_('Üçüncü taraf bildirimleri', 'Third-party notices')}</a></p>`,
        },
      ],
    ],
  ];
  const other: Lang = lang === 'tr' ? 'en' : 'tr',
    L = G.flatMap((g) => g[1]),
    toc = G.map(
      ([t, s]) => `<li><b>${t}</b><ul>${s.map((x) => `<li><a href="#${x.id}">${x.t}</a></li>`).join('')}</ul></li>`,
    ).join('');
  return `<a class="skip" href="#start">${_('İçeriğe geç', 'Skip to content')}</a>
<header class="top"><a class="mark" href="/" aria-label="COLONYTE">${logo()}</a><button class="toc-b" type="button" aria-expanded="false" aria-controls="toc">${ic('layers')}<span>${_('Bölümler', 'Chapters')}</span></button><div class="find"><label class="sr" for="q">${_('Rehberde ara', 'Search the guide')}</label><input id="q" type="search" autocomplete="off" placeholder="${_('Rehberde ara', 'Search the guide')}" role="combobox" aria-expanded="false" aria-controls="hits"><ul id="hits" role="listbox" hidden data-none="${_('Sonuç yok', 'No results')}"></ul></div><a class="lang" href="${PATHS[other]}" hreflang="${other}" lang="${other}">${lang === 'tr' ? 'English' : 'Türkçe'}</a><a class="btn go" href="/">${_('Oyna', 'Play')}</a></header>
<div class="hero">${`<img src="${IMG}hero.webp" alt="" width="1920" height="900" fetchpriority="high">`}<div><h1>${_('Oyun rehberi', 'Game guide')}</h1><p>${_('Kovanda ve çayırda bilmen gereken her şey: görevler, hayvanlar, mevsimler ve hayatta kalmanın yolları.', 'Everything you need in the hive and the meadow: tasks, animals, seasons and ways to stay alive.')}</p></div></div>
<div class="page"><nav id="toc" aria-label="${_('Bölümler', 'Chapters')}"><ol>${toc}</ol></nav><main>${L.map((s) => `<section id="${s.id}"><h2>${s.t}</h2>${s.b}</section>`).join('\n')}</main></div>
<footer><a class="btn go" href="/">${_('Kovana dön ve oyna', 'Back to the hive and play')}</a><p><a class="link" href="${REPO}">${_('Kaynak kodu açık · GitHub', 'Source available · GitHub')}</a></p></footer>`;
}
/** Sayfanın başlığı ve arama motoru bilgileri. */
export const head = (lang: Lang) => {
  const [t, d] =
    lang === 'tr'
      ? [
          'COLONYTE Rehberi: görevler, hayvanlar, harita',
          'COLONYTE oyun rehberi: kontroller, bütün görevler, bölgeler, çiçek takvimi, avcılar, yetenekler, eşek arısı ve hayatta kalma.',
        ]
      : [
          'COLONYTE Guide: tasks, animals, map',
          'The COLONYTE game guide: controls, every task, zones, bloom calendar, hunters, abilities, hornets and survival.',
        ];
  return `<title>${t}</title><meta name="description" content="${d}"><link rel="canonical" href="https://colonyte.com${PATHS[lang]}"><link rel="alternate" hreflang="tr" href="https://colonyte.com${PATHS.tr}"><link rel="alternate" hreflang="en" href="https://colonyte.com${PATHS.en}"><meta property="og:type" content="article"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:image" content="/og.jpg"><meta name="twitter:card" content="summary_large_image">`;
};
