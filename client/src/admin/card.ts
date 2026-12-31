// A part of the admin page: a heading and a content.
import { createElement, logo } from '../ui/dom.ts';

export function createCard(className: string, title: string, ...content: (Node | string | null)[]): HTMLElement {
  return createElement('section', `card ${className}`, {}, createElement('h2', '', {}, title), ...content);
}

/** A button that asks once more before it acts. */
export function createSureButton(label: string, question: string, act: () => void): HTMLButtonElement {
  let isAsking = false;
  const button = createElement('button', 'small', {
    type: 'button',
    onclick: () => {
      if (isAsking) act();
      isAsking = !isAsking;
      button.textContent = isAsking ? question : label;
      button.classList.toggle('sure', isAsking);
    },
    onblur: () => {
      isAsking = false;
      button.textContent = label;
      button.classList.remove('sure');
    },
  });
  button.textContent = label;
  return button;
}

export function createLogo(): HTMLElement {
  const frame = createElement('div', 'brand');
  frame.innerHTML = logo();
  return frame;
}
