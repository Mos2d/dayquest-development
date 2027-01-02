# DayQuest development workflow

## Scope and safety

- Preserve the existing Firebase project/database, Authentication, Firestore data, Gemini server integration, security rules and Google AI Studio deployment.
- Never commit credentials, personal data, production exports or real user records.
- Use fictional data, local emulators and mocked Gemini responses for tests.
- Do not enable billing, deploy automatically, change repository visibility or modify production data.

## UI and UX standards

Preserve DayQuest’s visual identity and the mobile-first baseline established in [issue #6](https://github.com/Mos2d/dayquest-development/issues/6). Apply these standards to new features and edits to existing screens:

- Design for narrow phones first, then adapt layouts for larger screens. Keep actions reachable with touch and keyboard, respect safe areas, and prevent horizontal overflow or content hiding under fixed controls.
- Keep layouts clean and calm. Reuse shared components and tokens for typography, icons, spacing, colors, surfaces, and interaction states in light and dark mode. Align related fields and controls; give them space without padding out empty rows.
- Show only the text and metadata needed to understand the current state or take the next action. Keep essential labels visible and put secondary details, advanced settings, and infrequent actions behind clearly named disclosures or menus.
- Keep navigation predictable and make the destination or result clear before interaction. Use recognizable controls with visible hover, focus, press, and selected states. Label icon-only buttons and use text when an icon would be ambiguous.
- Give fields persistent labels, meaningful units, and explicit submit and cancel actions. Don’t rely on placeholders or prefilled values to explain a field. Keep primary actions distinct from secondary or destructive actions.
- Use consistent, purposeful transitions for sheets, menus, and disclosures. Respect reduced motion, preserve focus and keyboard dismissal, and keep scrollable modal content separate from its actions.
- Verify affected screens on narrow mobile and desktop, in light and dark modes. Cover key touch and keyboard flows and responsive regressions with browser smoke tests where applicable.
- In the same change, update affected walkthrough steps, contextual explanations, and Settings help whenever a workflow, label, entry point, or permission changes. Remove stale guidance and verify that help still matches the current experience, without adding unnecessary inline copy.

## Development process

1. Identify or create a focused GitHub Issue.
2. Create a descriptive branch from `main`.
3. Implement the smallest compatible change and update regression tests alongside it.
4. Run `bun run lint`, `bun run test`, `bun run test:rules`, `bun run build` and `bun run test:smoke`.
5. Push the branch and open a pull request targeting `main`, linking the issue with `Closes #<number>` when applicable.
6. Merge only after review and successful CI checks.
7. After merge, pull the approved `main` changes into Google AI Studio, verify the preview, and deploy manually.

Avoid unrelated refactors and dependency changes. Investigate failing tests; never weaken or remove a test merely to make CI pass.
