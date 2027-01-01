// What the tabs of the settings window contain.

import type { Session } from '../../game/session.ts';
import { WayArrowsMode } from '../../game/way-arrows.ts';
import { amount, language, type MessageKey, percent, setLanguage, t } from '../../i18n/index.ts';
import { LANGUAGE_CODES, LANGUAGES } from '../../i18n/languages.ts';
import { createElement, type IconName, usesPad, usesTouch } from '../dom.ts';
import { chatOpensAt, isChild } from '../people.ts';
import { change, type GROUPS, settings } from '../store.ts';
import { createAccountRows } from './account-rows.ts';
import { keyBinder } from './key-binder.ts';
import { createPadRows } from './pad-settings.ts';
import { createPlayerRows, hasPlayerRows } from './player-rows.ts';
import { choiceRow, type NumberSetting, sliderRow, subheading, switchRow, toggleRow } from './setting-rows.ts';
import { paragraph } from './sheet.ts';

export type Tab = keyof typeof GROUPS | 'players' | 'account';
const TABS: { name: Tab; icon: IconName; label: MessageKey }[] = [
  { name: 'camera', icon: 'camera', label: 'settings.tabCamera' },
  { name: 'view', icon: 'screen', label: 'settings.tabGraphics' },
  { name: 'control', icon: 'keys', label: 'settings.tabControls' },
  { name: 'sound', icon: 'note', label: 'settings.tabSound' },
  { name: 'hud', icon: 'layers', label: 'settings.tabInterface' },
  { name: 'players', icon: 'friend', label: 'settings.tabPlayers' },
  { name: 'account', icon: 'key', label: 'settings.tabAccount' },
];
/** A phone has no room for a second player. */
export const listTabs = () => (hasPlayerRows() ? TABS : TABS.filter(({ name }) => name !== 'players'));

const asFactor = (value: number) => `${amount(value, 2)}×`;

/** -1..1 as -100..+100. */
function asOffset(value: number): string {
  if (Math.abs(value) < 0.005) return '0';
  return `${value > 0 ? '+' : '−'}${Math.round(Math.abs(value) * 100)}`;
}

export interface PageActions {
  /** Runs after a change of a setting that may need a reload. */
  onChange: () => void;
  /** Opens the settings again after another window. */
  reopen: () => void;
}

/** The switch of the chat, or why there is none. */
function createChatRow(): HTMLElement[] {
  if (isChild()) return [];
  const n = chatOpensAt();
  return [
    n
      ? createElement('p', '', {}, t('settings.chatLater', { n }))
      : toggleRow('settings.chat', 'chat', 'settings.chatNote'),
  ];
}

/** Creates the rows of a tab. */
export function createSettingsPage(tab: Tab, session: Session, { onChange, reopen }: PageActions): HTMLElement[] {
  const slider = (name: MessageKey, setting: NumberSetting, format: (value: number) => string, note?: MessageKey) =>
    sliderRow(name, { setting, format, note, onChange });

  const pages: Record<Tab, () => HTMLElement[]> = {
    camera: () => [
      slider('settings.distance', 'dist', asFactor),
      slider('settings.fieldOfView', 'fov', asFactor),
      slider('settings.height', 'height', asOffset),
      slider('settings.shoulder', 'side', asOffset, 'settings.shoulderNote'),
      slider('settings.smoothness', 'soft', percent, 'settings.smoothnessNote'),
      slider('settings.follow', 'follow', percent, 'settings.followNote'),
      subheading('settings.lookHeading'),
      slider('settings.lookSpeed', 'sens', asFactor),
      slider('settings.lookSpeedVertical', 'sensY', asFactor),
      ...(usesTouch() ? [slider('settings.lookSpeedTouch', 'sensT', asFactor)] : []),
      toggleRow('settings.invertVertical', 'invert'),
      toggleRow('settings.invertHorizontal', 'invertX'),
      subheading('settings.motionHeading'),
      toggleRow('settings.cameraMotion', 'shake', 'settings.cameraMotionNote'),
      slider('settings.shakeStrength', 'shakeK', percent),
      slider('settings.speedEffect', 'rush', percent, 'settings.speedEffectNote'),
      slider('settings.banking', 'bank', percent),
    ],
    view: () => [
      choiceRow(
        'settings.quality',
        settings.quality,
        [
          ['', t('settings.qualityAuto')],
          ['high', t('settings.qualityHigh')],
          ['mid', t('settings.qualityMedium')],
          ['low', t('settings.qualityLow')],
        ],
        (quality) => {
          change({ quality });
          onChange();
        },
      ),
      slider('settings.resolution', 'res', percent),
      toggleRow('settings.adaptive', 'auto', 'settings.adaptiveNote'),
      slider('settings.brightness', 'light', percent),
      slider('settings.bloom', 'bloom', percent),
      toggleRow('settings.depthOfField', 'dof', 'settings.depthOfFieldNote'),
      switchRow('settings.shadows', {
        isOn: () => settings.shadow >= 1,
        set: (on) => change({ shadow: on ? 1 : 0 }),
        note: 'settings.shadowsNote',
      }),
      slider('settings.grass', 'grass', percent),
      slider('settings.fur', 'hair', percent),
      subheading('settings.performanceHeading'),
      choiceRow(
        'settings.frameLimit',
        settings.fps,
        [
          [0, t('settings.frameLimitNone')],
          [30, '30'],
          [60, '60'],
          [120, '120'],
        ],
        (fps) => change({ fps }),
      ),
      toggleRow('settings.meter', 'meter', 'settings.meterNote'),
    ],
    control: () => [
      toggleRow('settings.landingAssist', 'aidLand', 'settings.landingAssistNote'),
      toggleRow('settings.attackAssist', 'aidFoe', 'settings.attackAssistNote'),
      toggleRow('settings.vibration', 'buzz', 'settings.vibrationNote'),
      ...rowsOfDevice(),
    ],
    sound: () => [
      slider('settings.volume', 'vol', percent),
      slider('settings.volumeEffects', 'vFx', percent),
      slider('settings.volumeWings', 'vWing', percent),
      slider('settings.volumeNature', 'vAmb', percent),
      slider('settings.volumeInterface', 'vUi', percent),
    ],
    hud: () => [
      choiceRow(
        'pause.language',
        language(),
        LANGUAGE_CODES.map((code) => [code, LANGUAGES[code].name]),
        setLanguage,
      ),
      slider('settings.displaySize', 'hud', percent),
      toggleRow('settings.markers', 'marks', 'settings.markersNote'),
      choiceRow(
        'settings.wayArrows',
        settings.arrows,
        [
          [WayArrowsMode.off, t('settings.wayArrowsOff')],
          [WayArrowsMode.sometimes, t('settings.wayArrowsSometimes')],
          [WayArrowsMode.always, t('settings.wayArrowsAlways')],
        ],
        (arrows) => change({ arrows }),
      ),
      toggleRow('settings.playerNames', 'names'),
      ...createChatRow(),
      toggleRow('settings.damageNumbers', 'nums'),
      toggleRow('settings.compass', 'compass'),
      toggleRow('settings.minimap', 'minimap', 'settings.minimapNote'),
      toggleRow('settings.tips', 'tips'),
      subheading('settings.accessibilityHeading'),
      toggleRow('settings.colourBlind', 'cb', 'settings.colourBlindNote'),
      toggleRow('settings.reducedMotion', 'calm', 'settings.reducedMotionNote'),
    ],
    players: createPlayerRows,
    account: () => createAccountRows(session, reopen),
  };
  const touchRows = () => [
    subheading('settings.touchHeading'),
    slider('settings.buttonSize', 'pad', percent),
    slider('settings.buttonOpacity', 'padA', percent),
    toggleRow('settings.leftHanded', 'lefty', 'settings.leftHandedNote'),
  ];
  const padRows = () => {
    const sliders = [
      slider('settings.lookSpeedGamepad', 'sensP', asFactor),
      slider('pad.deadZone', 'padDead', percent, 'pad.deadZoneNote'),
    ];
    return createPadRows(sliders, reopen);
  };
  /** The device in use comes first. The keys are only of use to those who have them in front of them. */
  const rowsOfDevice = () => {
    if (usesPad()) return padRows();
    return usesTouch() ? [...touchRows(), ...padRows()] : [...keyToggles(), ...padRows(), ...keyRows()];
  };
  const keyToggles = () => [
    toggleRow('settings.sprintLock', 'runLock', 'settings.sprintLockNote'),
    toggleRow('settings.doubleTapDash', 'tap2', 'settings.doubleTapDashNote'),
  ];
  const keyRows = () => [subheading('settings.keysHeading'), paragraph('settings.keysNote'), keyBinder()];
  return pages[tab]();
}
