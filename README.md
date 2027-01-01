# DayQuest

DayQuest is a personal and family productivity app for daily planning, tasks, goals, habits, focus sessions and shared rewards. It uses Firebase Authentication and Cloud Firestore for account data and a server-side Gemini integration for optional planning assistance.

[![CI](https://github.com/Mos2d/dayquest-development/actions/workflows/ci.yml/badge.svg)](https://github.com/Mos2d/dayquest-development/actions/workflows/ci.yml)

## Development

```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run test:rules
bun run build
bun run test:smoke
```

The smoke test checks the production bundle and mobile viewport/overflow safeguards. Firebase and Gemini tests must use emulators or mocks; do not use production credentials or data.

## Deployment workflow

Develop → GitHub pull request → CI checks → Merge → Google AI Studio pull → Preview → Deploy.

The existing Firebase configuration and manual Google AI Studio deployment are intentionally preserved.

## Screenshots

Product screenshots and launch assets are available in [`launch-assets/screenshots/`](./launch-assets/screenshots/).
