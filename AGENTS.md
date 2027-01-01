# DayQuest development workflow

## Scope and safety

- Preserve the existing Firebase project/database, Authentication, Firestore data, Gemini server integration, security rules and Google AI Studio deployment.
- Never commit credentials, personal data, production exports or real user records.
- Use fictional data, local emulators and mocked Gemini responses for tests.
- Do not enable billing, deploy automatically, change repository visibility or modify production data.

## Development process

1. Identify or create a focused GitHub Issue.
2. Create a descriptive branch from `main`.
3. Implement the smallest compatible change and update regression tests alongside it.
4. Run `bun run lint`, `bun run test`, `bun run test:rules`, `bun run build` and `bun run test:smoke`.
5. Push the branch and open a pull request targeting `main`, linking the issue with `Closes #<number>` when applicable.
6. Merge only after review and successful CI checks.
7. After merge, pull the approved `main` changes into Google AI Studio, verify the preview, and deploy manually.

Avoid unrelated refactors and dependency changes. Investigate failing tests; never weaken or remove a test merely to make CI pass.
