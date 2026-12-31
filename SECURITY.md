# Security Policy

## Reporting a problem

Please do **not** open a public issue for security problems or for cheats that others could exploit.

Report privately through [**Security → Report a vulnerability**](https://github.com/oguzdelioglu/colonyte/security/advisories/new) in this repository. Only the maintainers can read these reports.

Please include the affected part, the steps to reproduce it, the possible effect and, if you have one, a proposed fix. You can expect a first answer within 7 days as a rule. Please give us a reasonable time to correct the problem before you publish anything.

## What is supported

Only the version that currently runs at https://colonyte.com and the `main` branch receive security fixes.

## Rules for testing

- Test on **your own local copy** (`npm run dev`). The license allows this.
- Do not attack, overload or scan https://colonyte.com or its infrastructure, and do not run automated clients there.
- Do not access or change other players' data. If this happens by accident, stop and tell us.
- Do not use social engineering.

Of interest are, for example: actions that the server accepts although the rules forbid them, takeover of another player's identity or recovery code, crashes caused by crafted messages, bypassed connection limits or bans, access to the admin page without its password, and script injection through names or chat.

There is no bug bounty and no payment for reports. If you want to submit a fix as a pull request, first agree with us on the time, because pull requests are public. [CONTRIBUTING.md](CONTRIBUTING.md) applies to the fix.
