---
name: diff-review
description: >-
  Reviews the current branch diff against its plan doc and writes findings to a new review doc without fixing code.
  Use only when explicitly invoked with /diff-review.
---
Review the diff between this branch and main against the latest plan doc for the feature specified in the user's message. Report bugs, missed tasks, and changes outside the plan, with file:line.

Write the findings as a numbered list in a new review doc in `docs/`, with the feature as its topic. Leave a heading "My review" at the end for me to add my own items. Don't fix anything.
