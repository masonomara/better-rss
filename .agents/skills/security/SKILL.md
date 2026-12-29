---
name: security
description: >-
  Audits the codebase for security issues and writes findings to a new security review doc without fixing code.
  Use only when explicitly invoked with /security.
---
Audit this codebase for security issues: missing auth checks on writes, data visible across roles, secrets in code or logs, unvalidated input at system boundaries, and unsafe dependencies. Apply any extra focus named in the user's message.

Write each finding as a numbered item with file:line, severity (high, medium, low), and a proposed fix, in a new review doc in `docs/` with topic `security`. Don't fix anything.
