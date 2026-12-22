# Contributing

Bug fixes and clearer docs are welcome. For a bigger change, open an issue first.

Before opening a pull request, run:

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

- Never commit `.env.local` or real keys. If a key leaks, revoke it straight away.
- `supabase/functions/_shared/` is used by both Next.js and the worker, so keep it free of dependencies.
- Change the database with a new file in `supabase/migrations/`. Don't edit one that has been released.
