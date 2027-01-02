// How an account is deleted: on the page itself, with the script in ../erase.ts, or in the game.
import { definitions, list, paragraphs, steps } from '../../guide/page/html.ts';
import { createOwner, type Section } from './parts.ts';
import type { LegalText } from './text.ts';

/** The script fills this in. Every text that it can need is here already, so that it knows no language. */
function createForm({ legal: { erase } }: LegalText): string {
  const answers = (['sure', 'done', 'wrong', 'many', 'offline'] as const).map(
    (name) => `data-${name}="${erase[name]}"`,
  );
  const row = `<li><span><b></b><small data-about="${erase.about}" data-child="${erase.child}"></small></span><button class="btn danger" type="button">${erase.now}</button></li>`;
  return [
    `<div id="erase" ${answers.join(' ')} hidden>`,
    `<p id="open">${erase.open}</p><p id="none">${erase.none} <a class="link" href="/#sign-in">${erase.signIn}</a></p><ul id="accounts"></ul>`,
    `<form id="by-code"><label for="code">${erase.code}</label>`,
    `<div><input id="code" name="code" required maxlength="14" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="code-note">`,
    `<button class="btn">${erase.find}</button></div><small id="code-note">${erase.codeNote}</small></form>`,
    '<p id="answer" role="status"></p>',
    `<template id="account">${row}</template>`,
    `</div><noscript><p class="note">${erase.noScript}</p></noscript>`,
  ].join('');
}

export function createErase(text: LegalText): Section[] {
  const { legal, fill, t } = text;
  const { erase } = legal;
  const owner = createOwner(text);
  return [
    { id: 'here', title: erase.hereTitle, body: createForm(text) },
    { id: 'in-the-game', title: erase.gameTitle, body: steps(erase.steps) },
    {
      id: 'gone',
      title: erase.goneTitle,
      body: list(erase.keys, t('account.eraseLives'), t('account.eraseOthers'), t('account.eraseTraces')),
    },
    {
      id: 'stays',
      title: erase.staysTitle,
      body: definitions(erase.stays.map(({ name, text: about }) => [name, fill(about)] as const)),
    },
    { ...owner, id: 'help', title: erase.helpTitle, body: paragraphs(erase.help) + owner.body },
  ];
}
