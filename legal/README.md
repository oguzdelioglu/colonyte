# Contribution records

| File                               | Purpose                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| [registry.json](registry.json)     | which signed documents the Owner holds, without names, addresses or the documents themselves |
| [config.json](config.json)         | current CLA version, maintainers who need no assignment, protected files, open placeholders  |
| [MAINTAINERS.md](MAINTAINERS.md)   | how to accept a contribution, step by step, and the repository settings                      |
| [LEGAL_REVIEW.md](LEGAL_REVIEW.md) | what was checked, what was not, and what a lawyer has to decide                              |

**A record is not an assignment.** The assignment is the signed [Contribution Assignment Schedule](../CLA.md#annex-a-contribution-assignment-schedule), which the Owner keeps outside this repository. Signed documents must never be committed here.

## Records

`agreements`: one entry per person and CLA version.
`login`, `githubId`, `claVersion`, `signedOn`, `method`, `documentSha256`, `recordedBy`

`assignments`: one entry per contributor and pull request.
`schedule`, `pr`, `login`, `githubId`, `headSha`, `patchHash`, `files`, `rights`, `signedOn`, `method`, `documentSha256`, `recordedBy`

`rights` names each assigned right: `adaptation` (Art. 21), `reproduction` (22), `distribution` (23), `performance` (24), `communication` (25). `method` is `wet-ink` or `qualified-esignature`. `files` counts the lines of the file list in the Schedule, where a renamed file counts as one deletion and one addition.

## Patch hash

The patch hash identifies the changed files and their exact content, independently of GitHub:

1. Take the difference between the merge base and the head commit. A renamed file counts as a deletion and an addition.
2. Write one line per file as a JSON array: `["A","path","blob"]` for an added file, `["M","path","blob"]` for a changed one, and `["D","path"]` for a deleted one. `blob` is the Git object ID of the new content. The arrays contain no spaces, the text is UTF-8, and each line ends with a line feed.
3. Sort the lines by their bytes, join them, and calculate SHA-256. The result is written as `sha256:<hex>`.

Anyone with a copy of the repository can check it:

```sh
npm run cla:record -- hash --base main --head <commit>
```

After a merge, use the commit before the merge as `--base`.
