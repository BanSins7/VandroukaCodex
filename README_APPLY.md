# BELTRIP release overlay — CMS UX final

1. Start from the real BELTRIP Git worktree on branch `deploy` with a clean status.
2. Run `./APPLY_TO_GIT_WORKTREE.sh /absolute/path/to/repository`.
3. In the repository run `EVENT_DOCX_PATH=/absolute/path/to/source.docx ./scripts/pre-push-release-check.sh`.
4. Review `git status`, `git diff --check`, and the diff before committing.
5. Push only with normal `git push origin deploy`; never force-push.

The overlay does not contain local `.env.local` files or the Geoapify key file. Production runtime env remains on the VPS and is not copied from this archive.
