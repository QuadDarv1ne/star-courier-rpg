# Star Courier

![Главная страница](https://github.com/QuadDarv1ne/star-courier-rpg/blob/4c4057291bbba4c13c3dac9a927956d2f19d6b7c/img/Star%20Courier.png)

![О проекте](https://github.com/QuadDarv1ne/star-courier-rpg/blob/1ac4548def1fc2babf79771282e274c8f6522a39/img/Star%20Courier%20-%20%D0%BA%D0%BE%D0%B4%D0%B5%D0%BA%D1%81%20%D0%BF%D1%80%D0%BE%D0%B5%D0%BA%D1%82%D0%B0.png)

Космическая RPG, в которой вы играете за капитана Макса Велла, командующего звездолётом «Элея» с живым ядром и ИИ-сознанием по имени Афина. После тринадцати лет крио-сна капитан просыпается в пустом корабле, без экипажа и без памяти о последних событиях.

## Особенности

- **6 глав** с развилками, диалогами и боями
- **4 финала**: «Хороший», «Любимый», «Нейтральный» и «Плохой»
- **15 персонажей** с эмоциональной глубиной (childhoodMemory, definingMoment, secretJoy, vulnerability, bonds)
- **18 способностей** в трёх ветках (Алхимия, Биотика, Психея) + free
- **11 типов врагов** + 2 мини-босса
- **32 достижения** за боевые, романтические и сюжетные успехи
- **100 статей кодекса**, включая 24 философские медитации
- **21 разговор экипажа** (banter)
- **8 записей журнала капитана** (2 flag-gated alt entries)
- AI-чат с NPC через Groq (или любой OpenAI-совместимый API)

## Технологии

- Next.js 16 (App Router, Turbopack)
- React 18, TypeScript
- Tailwind CSS v4
- framer-motion для анимаций
- zustand для state management (с persist middleware)
- Web Audio API для процедурного звука

## Аудио движок

- **33 типа SFX** (синтезированных через Web Audio API)
- **14 музыкальных треков** (10 процедурных + 3 MP3 + 1 эпический)
- Full mastering chain: EQ → Compressor → Reverb → Destination
- Dynamic ducking, stereo panning, chord voicing variation, arp octave variation
- Drum fills + crash cymbals, fade-in, crossfade
- 4 кинематографических стингера (reveal, choice, mystery, boss_warning)
- **Музыка ВЫКЛЮЧЕНА по умолчанию** — пользователь включает через MusicPlayer или Settings

## Установка

```bash
npm install
npm run dev
```

Откройте http://localhost:3000

### База данных (аналитика и админка)

Prisma использует SQLite, путь берётся из `DATABASE_URL`. Файл `.env` не попадает в git, шаблон — в `.env.example`:

```bash
# .env
DATABASE_URL="file:./dev.db"
```

После этого сгенерируйте клиент и создайте файл базы:

```bash
npm run db:generate
npm run db:push
```

Без этих шагов `/api/analytics` отвечает `500` с ошибкой `@prisma/client did not initialize yet`.

`npm install` сам запускает `prisma generate` через скрипт `postinstall`, так что на чистой копии проекта этих команд можно не выполнять. Если `postinstall` сообщит «Prisma client was NOT generated» — см. пункт про Windows ниже.

> Почему это вообще происходит: npm 11 по умолчанию блокирует install-скрипты зависимостей (`npm warn allow-scripts`), в том числе `postinstall` у `@prisma/client`, который обычно и генерирует клиент. Клиент остаётся заглушкой из `npm pack`, и любой роут, импортирующий `@/lib/db`, падает с `500`. Собственный `postinstall` проекта этим ограничением не затронут — он и закрывает проблему.

**Windows:** `prisma generate` не может перезаписать `node_modules\.prisma\client\query_engine-windows.dll.node`, пока запущен dev-сервер (процесс держит DLL) — будет `EPERM: operation not permitted, rename ...`. Сначала остановите `npm run dev`, затем генерируйте. Оставшиеся файлы `query_engine-windows.dll.node.tmp*` — безвредный мусор неудачной перезаписи, их можно удалить.

### AI-чат с экипажем

`/api/chat` обращается к любому OpenAI-совместимому API через обычный `fetch` (без SDK).

**Чат работает из коробки, без ключа.** Если не задан ни один `AI_API_KEY`, используется [Pollinations](https://pollinations.ai) — бесплатный OpenAI-совместимый API без регистрации (текст + стриминг). Лёгкой модели там достаточно для ролевого разговора с экипажем.

Чтобы чат был быстрее и стабильнее, добавьте ключ(и) в `.env` (файл не в git, шаблон — `.env.example`). Заданные ключи идут первыми, Pollinations остаётся запасным:

```bash
AI_API_KEY="gsk_..."                                   # ключ с console.groq.com/keys
AI_BASE_URL="https://api.groq.com/openai/v1"           # можно не указывать
AI_CHAT_MODEL="llama-3.1-8b-instant"                   # можно не указывать
AI_VISION_MODEL="meta-llama/llama-4-scout-17b-16e-instruct"
```

### AI-модели (лёгкие по умолчанию)

Чат экипажа использует легковесные модели — дешёвые и быстрые, чего достаточно для ролевого чата:

- **Текстовый чат** (с ключом): `llama-3.1-8b-instant` на Groq — ~200 токенов/с
- **Текстовый чат** (без ключа): модель Pollinations — работает сразу
- **Распознавание фото**: `meta-llama/llama-4-scout-17b-16e-instruct` (нужен ключ; Pollinations фото не принимает)

Провайдер и модель меняются переменными окружения без правки кода. Ответы стримятся, так что даже длинный текст появляется мгновенно.

**Fallback-цепочка**: код пробует `AI_*` → `AI2_*` → `AI3_*` → Pollinations. Если основной провайдер недоступен (ошибка сети, лимит, 5xx), чат автоматически переключается на следующий и в крайнем случае отвечает без ИИ — но не падает. Достаточно указать несколько ключей:

```bash
AI_API_KEY="gsk_..."           # Groq — основной
AI2_API_KEY="..."              # Gemini — резерв
AI3_API_KEY="sk-or-..."        # OpenRouter — второй резерв
# Pollinations — без ключа, всегда в конце цепочки
```

Бесплатные ключи:

| Провайдер | Где ключ | `AI_BASE_URL` | `AI_CHAT_MODEL` |
| --- | --- | --- | --- |
| Pollinations | не нужен | `https://text.pollinations.ai/openai` | `openai` |
| Groq | [console.groq.com/keys](https://console.groq.com/keys) | `https://api.groq.com/openai/v1` | `llama-3.1-8b-instant` |
| Google Gemini | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.0-flash-001` |
| OpenRouter | [openrouter.ai/keys](https://openrouter.ai/settings/keys) | `https://openrouter.ai/api/v1` | `meta-llama/llama-3.1-8b-instruct:free` |

## Сборка

```bash
npm run build
npm start
```

## Деплой на Netlify (серверлесс, ветка `netlify`)

На серверлесс-платформах локальный SQLite-файл недоступен для записи, поэтому используется [Turso](https://turso.tech) (libSQL over HTTP, есть бесплатный tier):

1. Создайте БД: `turso db create star-courier` → `turso db show star-courier` (URL) → `turso db tokens create star-courier` (токен).
2. Переменные окружения (Site settings → Environment variables): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `AI_API_KEY` (резервные провайдеры — по желанию, см. `.env.example`).
3. Примените миграции один раз локально: `TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... npm run db:turso:migrate`.
4. `netlify deploy --prod` или подключите репозиторий в дашборде, ветка `netlify`. Build-команда из `netlify.toml` применит миграции Turso перед сборкой автоматически; Next.js распознаётся платформой сам (OpenNext adapter встроен).

Код слоя данных универсален (`src/lib/db.ts`): есть `TURSO_DATABASE_URL` → Turso через driver adapter `@prisma/adapter-libsql`; нет → обычный SQLite-файл.

## Управление

- **1-9** — выбор способности в бою
- **Пробел** — пропустить ход / продолжить диалог
- **I** — переключить предметы/способности в бою
- **Esc** — меню / назад на всех экранах
- **Enter** — отправить сообщение в чате
- **Shift+Enter** — новая строка в чате

## Структура проекта

```
src/
├── components/game/
│   ├── combat/           # Combat module (10 files)
│   │   ├── CombatView.tsx
│   │   ├── CombatHeader.tsx
│   │   ├── CombatScene.tsx
│   │   ├── PlayerPanel.tsx
│   │   ├── EnemyPanel.tsx
│   │   ├── AbilityGrid.tsx
│   │   ├── CombatEffectsLayer.tsx
│   │   ├── helpers.ts
│   │   ├── useCombatEffects.ts
│   │   └── index.ts
│   ├── MainMenu.tsx
│   ├── Bridge.tsx
│   ├── DialogueView.tsx
│   ├── CharacterSheet.tsx
│   ├── CodexScreen.tsx
│   ├── CaptainLogScreen.tsx
│   ├── SettingsScreen.tsx
│   ├── EndingScreen.tsx
│   ├── ChatScreen.tsx
│   ├── Starfield.tsx
│   ├── MusicPlayer.tsx
│   └── ...
├── game/
│   ├── store.ts          # Zustand store
│   ├── types.ts          # TypeScript types
│   └── data/
│       ├── story.ts      # 6 chapters, ~90 nodes, 4 endings
│       ├── characters.ts # 15 characters
│       ├── abilities.ts  # 18 abilities
│       ├── enemies.ts    # 11 enemies + 2 bosses
│       ├── achievements.ts # 32 achievements
│       ├── codex.ts      # 100 entries (24 philosophy)
│       ├── banter.ts     # 21 crew banters
│       └── captain_log.ts # 8 journal entries
├── lib/
│   └── audio.ts          # Procedural audio engine (1164 lines)
└── app/
    ├── globals.css       # CSS + keyframes + theme overrides
    ├── layout.tsx
    └── page.tsx
```

## Оптимизация

- **9 React.memo** компонентов
- **useCallback** для всех handlers в CombatView, Bridge, DialogueView
- **useMemo** для expensive computations
- **Lazy loading** для ChatScreen
- **Memory leak fixes** во всех setTimeout
- **Combat guards**: endCombat double-call, turn validation

## Авторы

- QuadDarv1ne · 2025

## Лицензия

Проект создан для образовательных целей.
