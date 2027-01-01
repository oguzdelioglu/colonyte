// The small script of the pages about the law. They are complete without it, only the form that deletes an account needs
// it. Nothing is counted here.
import { startContents } from '../guide/contents.ts';
import { startErasing } from './erase.ts';

startContents();
const form = document.querySelector<HTMLElement>('#erase');
if (form) startErasing(form);
