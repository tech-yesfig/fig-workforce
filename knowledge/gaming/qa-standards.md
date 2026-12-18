# Game QA standards

Owner: QA lead. Last reviewed: 2026-12-13. Status: draft.

## Bug severity
| Severity | Meaning |
|---|---|
| S1 Critical | Crash, data loss, progress loss, purchase failure, security issue, or game cannot start |
| S2 Major | Core feature broken or a softlock with a workaround; affects many players |
| S3 Minor | Feature works with a visible defect; limited impact |
| S4 Cosmetic | Visual or text issue with no gameplay impact |

## A good bug ticket
- Title: `[game][platform] short description`
- Build/version and platform (web, Android, iOS)
- Steps to reproduce (numbered), expected result, actual result
- Evidence: log lines, stack trace, screenshot or clip reference, seed if a test bot found it
- Frequency (always / sometimes / once) and severity
- If it cannot be reproduced from the evidence, say so; do not invent steps.

## Deduplication
Treat findings as duplicates when they share the same stack trace top frames, or the same
screen and the same failing action. Link duplicates in one ticket.
