BELTRIP QA500 — Windows auth-file compatibility fix

Распаковать прямо в C:\vandrouka с заменой файла.
Меняется только qa\load\k6-platform-500.js — код платформы не меняется.

Исправление:
- принимает UTF-8 JSON с BOM из Windows PowerShell 5.1;
- принимает как JSON-массив, так и один JSON-объект;
- не меняет сценарии/thresholds нагрузочного теста.
