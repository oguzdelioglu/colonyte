# Points for legal review

**These documents have not been checked or approved by a lawyer.** They were written with the help of an AI tool, on the basis of the published text of the laws named below. They are a starting point and not legal advice. An intellectual property lawyer should check them before the first contribution is accepted and before anyone relies on them in a dispute.

## 1. Information that is still missing

| Placeholder          | Meaning                                                       |
| -------------------- | ------------------------------------------------------------- |
| `[OWNER LEGAL NAME]` | full legal name of the person or company that owns the rights |
| `[CONTACT EMAIL]`    | public contact address                                        |
| `[GOVERNING LAW]`    | law that governs the license and the CLA                      |
| `[VENUE]`            | competent court or arbitration                                |

The Owner's address is entered only in the signed documents. The data-protection notice in CLA.md, section 13, must be completed as well.

## 2. Statements about Turkish law that were checked against the law text

Source: consolidated texts published at mevzuat.gov.tr, read in December 2026. "Checked" means that the article says this. It does not mean that a court would apply it to this project in the same way.

| Provision                    | Content used here                                                                                                                                       | Where             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Law No. 5846, Arts. 1/B, 2   | computer programs and their preparatory design are protected; ideas and principles are not                                                              | LICENSE 5         |
| Arts. 8 to 10                | the creator is the author; joint works                                                                                                                  | CLA 2             |
| Arts. 14 to 16               | disclosure, name, changes; advance waiver of the right to object to harmful disclosure or changes is void                                               | CLA 8             |
| Art. 18                      | rights in works made by employees are exercised by the employer unless agreed otherwise                                                                 | Annex B           |
| Art. 20                      | economic rights are independent of each other                                                                                                           | CLA 5             |
| Arts. 21 to 25               | adaptation, reproduction, distribution, performance, communication to the public                                                                        | CLA 5, Schedule 3 |
| Arts. 26, 27                 | limited term, generally life plus 70 years                                                                                                              | CLA 6             |
| Art. 38                      | certain uses of a lawfully acquired program cannot be prevented by contract                                                                             | LICENSE 12.1      |
| Art. 48                      | rights can be transferred with or without limits and consideration; dispositions over works that do not exist yet or are still to be completed are void | CLA 4, 6          |
| Art. 49                      | passing on acquired rights needs the author's written consent                                                                                           | CLA 6             |
| Art. 50                      | undertakings for future works are valid; general ones can be ended with one year's notice                                                               | CLA 4             |
| Art. 51                      | no transfer of rights that future legislation may grant                                                                                                 | CLA 6             |
| Art. 52                      | contracts and dispositions must be in writing and show each right separately                                                                            | CLA 5, Schedule 3 |
| Art. 54                      | acquiring from someone without authority is not protected, even in good faith                                                                           | reason for CLA 2  |
| Art. 55                      | unless agreed otherwise, a transfer does not cover translations and other adaptations                                                                   | CLA 6             |
| Art. 58                      | right of withdrawal, which cannot be waived in advance                                                                                                  | CLA 14            |
| Law No. 5070, Arts. 4, 5, 14 | secure electronic signature, its effect, foreign certificates                                                                                           | CLA 11            |
| Law No. 6098, Arts. 12 to 15 | consequences of missing written form, changes, signatures                                                                                               | CLA 11            |
| Law No. 6698, Arts. 5, 10    | legal grounds and content of the data-protection notice                                                                                                 | CLA 13            |

## 3. Questions for the lawyer

**Contributions**

1. Do the Schedule and the way it identifies the work (commit SHA, file list, patch hash) meet Arts. 48 and 52? Should the source code or a printout be attached?
2. Is the undertaking in CLA 4 suitable, given Art. 50 and the contributor's freedom to withdraw?
3. How can contributors abroad sign? Which signatures and which law apply? Are certificates from other countries, such as those under the EU's eIDAS Regulation, acceptable? Some countries, for example Germany, do not allow the assignment of copyright as such. The fallback license in CLA 10 is meant for such cases and needs review.
4. Is an assignment without payment and with worldwide, unlimited scope enforceable against private individuals? Do rules on standard terms or consumer protection apply?
5. Is the wording on moral rights (CLA 8) appropriate, especially the consent to changes?
6. What do contributions by minors, employees, students and public servants require?
7. Art. 53 (warranty of the transferor) refers to the former Code of Obligations. Which provisions apply today?
8. Does the Owner want to give contributors a license to use their own contribution elsewhere? CLA.md does not grant one at present. Many contributors would welcome it.

**License**

9. Are the restrictions effective against anyone who only views a public repository, and how is acceptance established?
10. Is section 5, which permits forks only for contributions, compatible with section D.5 of GitHub's Terms of Service, which allows users to view and fork public repositories?
11. Do the termination, liability and venue clauses hold, especially toward consumers?
12. Should videos and streams of the official game be regulated? The license does not mention them, and creators may earn money with them.

**Project**

13. **Origin of the game.** The Owner must confirm that the original bee scene (`ari-saf-webgl.html`) and everything built on it were created by the Owner or were acquired with sufficient rights.
14. **AI assistance.** Large parts of the code and the generated assets were created with AI tools. To what extent are they protected, who is the author, and what do the tools' terms say?
15. **Name.** Has the name COLONYTE been searched and should it be registered as a trademark? These documents claim no registration.
16. **Mandatory registration of games.** The Turkish Ministry of Culture and Tourism lists domestic and imported computer games among the works subject to mandatory registration ([page of the Ministry](https://telifhaklari.ktb.gov.tr/TR-333823/zorunlu-kayit-tescil-basvurulari.html)). The page does not say whether this covers a free browser game. Art. 13 of Law No. 5846 itself names producers of films and phonograms, and says that registration does not create rights.
17. **Data protection.** Complete the notice, define how long documents are kept, and check transfers abroad (GitHub and, for contributors in the EU, the GDPR).
18. **Third-party formulas.** Is the attribution in THIRD_PARTY_NOTICES.md sufficient? Some short formulas have no recorded source.

## 4. Not verified

- the regulation on registration behind point 16 (its text could not be retrieved);
- Law No. 6698, Art. 9 on transfers abroad and the details of Art. 11;
- court decisions, legal commentary, and any law other than the Turkish acts above; the remark about Germany in point 3 is general knowledge;
- the probable origin of the short formulas listed in THIRD_PARTY_NOTICES.md;
- the current terms of the AI tools that were used.

## 5. What the technical measures cannot do

The code is public. The license gives the Owner legal claims against misuse, but it cannot technically prevent copying. The status check documents that signed papers exist. It cannot prove that they are valid.
