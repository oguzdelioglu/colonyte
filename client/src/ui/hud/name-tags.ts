// Names above other players, and above the bots that have one: those are marked. Whoever is among the best hundred
// of the week carries the sign of that place before the name, and every player the level of the lineage and the seal of the
// family behind it.
import { plainBotName } from '../../../../shared/bots.ts';
import { Kind, MOVE } from '../../../../shared/constants.ts';
import { styleOf } from '../../../../shared/lineage.ts';
import { EntFlag, type SelfState } from '../../../../shared/protocol.ts';
import { clamp } from '../../engine/math.ts';
import { t } from '../../i18n/index.ts';
import type { Remote } from '../../net/net.ts';
import { createElement, setText, setVisible } from '../dom.ts';
import { createSmallSeal } from '../family/seal.ts';
import { icon } from '../icons.ts';
import { createBadge } from '../league/badge.ts';
import { createKinMark } from '../lineage/dress.ts';
import { type Box, hidesName } from '../place.ts';
import { settings } from '../store.ts';
import type { HudContext } from './context.ts';

const MAX_DISTANCE = 190;

/** Hornets see each other's names; bees do not see the names of hornets. */
function hasTag({ net: { flags, kind, name } }: Remote, self: SelfState): boolean {
  // without the mark it is the body of a player who has left, on its way home
  if ((flags & EntFlag.bot && plainBotName(name) === null) || kind > Kind.hornet) return false;
  return kind !== Kind.hornet || self.kind === Kind.hornet;
}

/** How far a name is above the middle of the body. */
const tagHeight = (kind: number) => (kind === Kind.hornet ? 1.7 : 1) * (MOVE[kind]?.scale ?? 0.4) * 2.2 + 0.2;

export class NameTags {
  readonly root = createElement('div');
  private readonly context: HudContext;
  private readonly tags = new Map<number, HTMLElement>();
  /** Name of the own best flight in a race. */
  private readonly ghostTag = createElement('div', 'nm gh', {}, createElement('span', 'sh'));

  constructor(context: HudContext) {
    this.context = context;
    this.root.append(this.ghostTag);
  }

  /** covered: where the interface is. Names do not lie over it. */
  update(self: SelfState, hide: boolean, covered: Box[]) {
    const { game } = this.context;
    const { w: width, h: height } = game.view;
    const seen = new Set<number>();
    if (!hide && settings.names) {
      for (const [id, remote] of game.net.remotes) {
        if (!hasTag(remote, self)) continue;
        const bee = game.seen(id);
        if (!bee) continue;
        const range = Math.hypot(bee.x - self.x, bee.y - self.y, bee.z - self.z);
        if (range > MAX_DISTANCE) continue;
        const point = game.project(bee.x, bee.y + tagHeight(remote.net.kind), bee.z);
        if (!point || point[0] < 0 || point[0] > width || point[1] < 0 || point[1] > height) continue;
        seen.add(id);
        const tag = this.tagOf(id, remote);
        this.showPlace(tag, id);
        this.showLineage(tag, remote);
        this.showSeal(tag, id);
        this.showShield(tag, self.kind === Kind.hornet && !!(remote.net.flags & EntFlag.spared));
        this.showCold(tag, !!game.party.mateOf(id)?.isCold);
        this.colorMate(tag, id);
        const { style } = tag;
        style.transform = `translate(${point[0].toFixed(1)}px,${point[1].toFixed(1)}px)`;
        const strength = hidesName(covered, point[0], point[1])
          ? 0
          : clamp((this.isClose(id) ? 1.9 : 1.3) - range / 150);
        style.opacity = strength.toFixed(2);
      }
    }
    for (const [id, tag] of this.tags) {
      if (seen.has(id)) continue;
      tag.remove();
      this.tags.delete(id);
    }
    this.updateGhost(self, hide);
  }

  private updateGhost(self: SelfState, hide: boolean) {
    const { game } = this.context;
    const { place, opacity } = game.ghost;
    const point = hide || opacity < 0.05 ? null : game.project(place.x, place.y - tagHeight(Kind.bee), place.z);
    setVisible(this.ghostTag, !!point);
    if (!point) return;
    const range = Math.hypot(place.x - self.x, place.y - self.y, place.z - self.z);
    setText(this.ghostTag.firstElementChild as HTMLElement, t('play.ghost'));
    this.ghostTag.style.transform = `translate(${point[0].toFixed(1)}px,${point[1].toFixed(1)}px)`;
    this.ghostTag.style.opacity = (clamp(range / 6) * opacity * 1.4).toFixed(2);
  }

  /** The names of the party and the family are seen from further away. */
  private isClose(id: number): boolean {
    const { party, family } = this.context.game;
    return party.mateOf(id) !== undefined || family.relativeOf(id) !== undefined;
  }

  private colorMate(tag: HTMLElement, id: number) {
    const color = this.context.game.party.mateOf(id)?.color ?? '';
    if ((tag.dataset.mate ?? '') === color) return;
    tag.dataset.mate = color;
    tag.style.color = color;
    tag.classList.toggle('mt', !!color);
  }

  private showPlace(tag: HTMLElement, id: number) {
    const place = this.context.session.placeOf(id);
    if (Number(tag.dataset.place ?? 0) === place) return;
    tag.dataset.place = String(place);
    tag.querySelector('.bdg')?.remove();
    if (place) tag.firstElementChild!.prepend(createBadge(place));
  }

  /** Bots have no lineage, and a player without a level has no mark yet. */
  private showLineage(tag: HTMLElement, { net: { kin, style } }: Remote) {
    const crest = styleOf(style, 'crest');
    const shown = kin ? `${kin}:${crest}` : '';
    if ((tag.dataset.kin ?? '') === shown) return;
    tag.dataset.kin = shown;
    tag.querySelector('.kin-mark')?.remove();
    if (kin) tag.querySelector('.nn')!.after(createKinMark(kin, crest));
  }

  private showSeal(tag: HTMLElement, id: number) {
    const seal = this.context.game.family.sealOf(id);
    const shown = seal ? `${seal.emblem}:${seal.color}` : '';
    if ((tag.dataset.seal ?? '') === shown) return;
    tag.dataset.seal = shown;
    tag.querySelector('.seal')?.remove();
    if (seal) (tag.querySelector('.kin-mark') ?? tag.querySelector('.nn'))!.after(createSmallSeal(seal));
  }

  /** Hornets see who cannot be hunted yet. */
  private showShield(tag: HTMLElement, isSpared: boolean) {
    if (tag.classList.contains('sp') === isSpared) return;
    tag.classList.toggle('sp', isSpared);
    tag.querySelector('.sd')?.closest('.iw')?.remove();
    if (isSpared) tag.firstElementChild!.append(icon('guard', 'ic sd'));
  }

  /** A friend who is too cold to take off can be warmed. */
  private showCold(tag: HTMLElement, isCold: boolean) {
    if (tag.classList.contains('chill') === isCold) return;
    tag.classList.toggle('chill', isCold);
    tag.querySelector('.flake')?.closest('.iw')?.remove();
    if (isCold) tag.firstElementChild!.prepend(icon('snow', 'ic flake'));
  }

  private tagOf(id: number, { net }: Remote): HTMLElement {
    let tag = this.tags.get(id);
    if (!tag) {
      const friendClass = net.flags & EntFlag.friend ? ' fr' : '';
      const hornetClass = net.kind === Kind.hornet ? ' hr' : '';
      const botName = net.flags & EntFlag.bot ? plainBotName(net.name) : null;
      const isBot = botName !== null;
      const label = createElement('span', 'sh', {}, createElement('span', 'nn', {}, isBot ? botName : net.name));
      if (isBot) label.append(createElement('i', 'bt', {}, 'bot'));
      tag = createElement('div', `nm${friendClass}${hornetClass}${isBot ? ' bo' : ''}`, {}, label);
      this.tags.set(id, tag);
      this.root.append(tag);
    }
    return tag;
  }
}
