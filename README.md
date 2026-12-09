# KEVIN YOUNG — оптовый магазин школьной формы 2027

Статичный сайт (`site/`) + Supabase (база заказов, функция `order`, вход в админку).

- `site/index.html` — каталог, карточка товара, корзина, оформление заказа
- `site/admin.html` — админка: заказы, статусы, заметки, CSV, ссылка на WhatsApp клиента
- `site/catalog.json`, `site/img/` — собираются из Excel скриптом `tools/extract.py`
- `supabase/schema.sql` — таблицы `orders`, `admins` и RLS
- `supabase/functions/order/` — принимает заказ, пересчитывает цены по каталогу, сохраняет и шлёт в Telegram

## Обновить каталог из нового Excel

```
pip install openpyxl pillow
python tools/extract.py "C:/путь/KEVINYOUNG ШКОЛА 2027.xlsx"
```
После этого заново задеплоить функцию `order`: в ней своя копия каталога для проверки цен.

## Запуск Supabase (один раз)

1. Создать проект на supabase.com.
2. SQL Editor: выполнить `supabase/schema.sql`, затем добавить админа:
   `insert into admins values ('ваш@email');`
3. Authentication → Users → Add user: тот же email и пароль.
   Authentication → Sign In / Providers: выключить «Allow new users to sign up».
4. Telegram: создать бота у @BotFather, написать ему (или добавить в группу), узнать chat_id
   (`https://api.telegram.org/bot<TOKEN>/getUpdates`).
5. Edge Functions → Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
6. Задеплоить функцию:
   ```
   npx supabase login
   npx supabase functions deploy order --project-ref <ref> --no-verify-jwt
   ```
7. В `site/config.js` вписать `supabaseUrl` и `supabaseAnonKey` (Project Settings → API).

## Локально

```
cd site && python -m http.server 8765
```
Каталог: http://127.0.0.1:8765, админка: http://127.0.0.1:8765/admin.html

## Хостинг

GitHub Pages из ветки `gh-pages` (содержимое папки `site/`): https://muraton.github.io/kevinyoung/
Supabase-проект: `nplhrmecqacprgczwqvw`, Telegram-бот @kevinyoung_orders_bot.

Выложить изменения сайта (сначала поднять `?v=N` у css/js в index.html и admin.html, иначе браузеры 10 минут держат старые файлы):
```
git push origin main
git subtree split --prefix site -b gh-pages && git push -f origin gh-pages
```
