# Guide for maintainers

## Before the first outside contribution

1. Choose a private channel, for example an e-mail address, through which contributors send signed documents. Name it to a contributor when their change is ready to merge. The public documents name you only by your GitHub account; your legal name and address go on the copies that are signed.
2. Have a lawyer check the points in [LEGAL_REVIEW.md](LEGAL_REVIEW.md).
3. Decide where signed originals are kept (safe place, backup, limited access). Never in this repository.
4. Set up the repository (next section).

Until then you can publish the repository and take issues, but you should not merge outside work.

## Repository settings on GitHub

These settings cannot be stored in the repository. An administrator has to make them.

- **Ruleset for `main`:** require a pull request with one approval; dismiss approvals when new commits arrive; require the status checks **`cla/assignment`** and **`Typecheck, unit tests, build`**; block force pushes and deletion. A required check can only be selected after it has run once.
- **The only administrator** can add themselves to the bypass list to commit records directly. Never use the bypass to merge outside work.
- **Actions → General:** default token permission *read*; require approval for workflows of all outside contributors; allow only the actions that the workflows use.
- **Merging:** allow merge commits or squash. Turn off auto-merge. Do not use the merge queue, because it tests a commit that the check has not seen.
- **Security:** turn on private vulnerability reporting, secret scanning and push protection.
- **Releases:** build official releases only from `main`.

Commits by maintainers must use an e-mail address linked to their GitHub account. Otherwise the check cannot identify the author and stays red.

## Accepting a contribution

1. **Review as usual.** Pay attention to the origin of the work, co-authors, AI use, employers and licenses. The check stays yellow.
2. **Run the browser tests** that CI cannot run (table in [CONTRIBUTING.md](../CONTRIBUTING.md)). Read outside code before you execute it on your computer.
3. **Fix the final state.** Tell the contributor the exact head commit and ask them not to push again.
4. **Create the Schedule:**
   ```sh
   npm run cla:record -- schedule --pr 12 > ~/somewhere-private/pr12.md
   ```
   It contains the pull request, the commit, the files and the patch hash. Create a PDF from it. For a first contribution, add the Framework Agreement from `CLA.md`, and Annex B if an employer is involved. Each contributor in the pull request gets their own Schedule.
5. **Have it signed.** The contributor initials every right separately and signs, by hand or with a qualified electronic signature. Check the name, the commit SHA, all five initials, the AI and third-party fields and the signature. Then fill in your own legal name and address, countersign and send a copy back.
6. **Store the original** outside the repository and scan it if it is on paper.
7. **Record it.** The tool reads from GitHub, calculates the hash of the document and writes only to `registry.json`:
   ```sh
   npm run cla:record -- agreement --login ada --signed-on 2027-01-31 --method wet-ink --document /private/ada-cla.pdf
   npm run cla:record -- assignment --pr 12 --login ada --head <signed commit SHA> \
     --rights adaptation,reproduction,distribution,performance,communication \
     --signed-on 2027-01-31 --method wet-ink --document /private/pr12-ada.pdf
   ```
   Enter only the rights that are really initialled. Commit `registry.json` to `main`. The check runs again for all open pull requests and turns green.
8. **Merge exactly this commit.** If something was pushed or `main` was merged into the branch, the check turns red and a new Schedule is needed. A conflict with `main` should therefore be resolved before step 3.

## What the check does and does not do

It turns green only if, for every author who is not a maintainer, `registry.json` contains the current Framework Agreement and a Schedule for the same pull request, the same commit, the same content and all five rights. It turns red if outsiders change protected files or if the recorded state no longer matches.

It does **not** check signatures, identities or legal validity, and it cannot see co-authors who are only named in a commit message. It lists those names, and you must clarify them. Pull requests from tools such as Dependabot also need your judgment: apply the update in a pull request of your own.

It never downloads or runs code from a pull request. It uses the script, the rules and the records from the default branch only, and its token can only read the content, write the status and write the comment. Pull requests to other branches are not checked. Protect the default branch, and do not merge outside work through other branches.

## Why no external CLA service

Services such as CLA Assistant record that somebody clicked a button after signing in to GitHub. That does not show each economic right separately for one finished contribution, and it is neither a handwritten nor a qualified electronic signature. They would also need access to the repository and would process contributors' data. The check here needs no additional service and costs nothing. A paid signing service would only help if it offers qualified signatures that are recognized under the applicable law. That is a question for your lawyer.

## Corrections

Do not delete records of merged contributions. If an entry is wrong, correct it in a separate commit with an explanation. If a signed contribution is not merged and the contributor asks for the rights back, sign a written transfer back and note it in your private files.
