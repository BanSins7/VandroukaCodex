# BELTRIP — единый финальный overlay 2026-08-24

Этот архив уже объединяет **оба последних изменения**:

1. основной PUSH-ready релиз: Admin/Auth, официальный каталог Belarus.by/UNESCO/заповедники, фото pipeline, Alesya/RAG, 179 событий из документа 05.05.2024, новый календарь, production release gates;
2. более новый CMS UX pass: нормальные переключатели вместо голых checkbox, правильные кнопки Save/Publish, смысловые блоки форм, удобный редактор Catalog/Events/Pages/Blog/Media/Site content.

При пересечении файлов используется более новая CMS UX версия.

## Важно перед применением

Скрипт применения требует:

- настоящий Git worktree BELTRIP;
- ветку `deploy`;
- чистый `git status`.

Он также удаляет из release-tree локальные secret-файлы `client/.env.local`, `server/.env.local`, `server/landing/.env.local`, `server/geoapify.local.key`, поэтому если они нужны для локальной разработки — **сначала сохраните их копию вне репозитория**.

## Применение

```bash
cd /path/to/extracted/beltrip_final_combined_overlay_2026-08-24
./APPLY_TO_GIT_WORKTREE.sh /absolute/path/to/real/beltrip-repository
```

Дальше в реальном репозитории:

```bash
cd /absolute/path/to/real/beltrip-repository
./scripts/pre-push-release-check.sh
git status --short --branch
git diff --check
git diff --stat
```

Если доступен исходный DOCX 05.05.2024:

```bash
EVENT_DOCX_PATH=/absolute/path/to/source.docx ./scripts/pre-push-release-check.sh
```

После проверки — commit и обычный `git push origin deploy`, без force-push.

Production deployment описан в `payload/docs/git-push-deploy-2026-08-24.md` и `payload/docs/production-deployment-runbook.md`.
