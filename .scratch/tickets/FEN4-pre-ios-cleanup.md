# FEN4: Pre-iOS cleanup

- Start from the merged Clear Signal colors and charts. Preserve the four tabs, existing hierarchy, and drag-only Board editing.
- Review the browser spacing matrix and correct demonstrable clipping, overlap, or alignment defects.
- Remove verified residual code and fix low-risk correctness and module-boundary problems without changing financial behavior or the storage format.
- Run type checking, lint, the production build, all repository test suites, and the Chromium/WebKit spacing matrix. Keep phone and desktop evidence for each mode.
- Leave physical iPhone and native storage validation as separate checks.
