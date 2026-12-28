# BetterRail Relay · R9.1

Сервер соединяет [ПК с BetterRail](https://github.com/NotSoNymos/betterrail/blob/betterrail/r9/deploy/remote/README.md) и [телефон](https://github.com/NotSoNymos/betterrail-mobile). Оба устройства открывают исходящие WSS-соединения. Внутренний TLS завершается на самих устройствах. Relay видит сетевые адреса, маршруты и объём обмена и может прервать связь.

Обычный вариант — один контейнер на сервере рядом с вашим nginx-proxy. Второй вариант для Relay на ПК описан ниже. Они взаимоисключающие.

## Сервер с уже работающим nginx-proxy

Нужны Git, Docker Compose v2 и OpenSSL. DNS поддомена должен указывать на ваш nginx. Используйте обычного пользователя с правом запуска Docker. Рекомендуется отдельная сеть nginx и Relay без посторонних контейнеров.

```bash
git clone https://github.com/NotSoNymos/betterrail-relay.git
cd betterrail-relay
docker network ls
id -u
id -g
cp -n compose.manual.yaml compose.local.yaml
nano compose.local.yaml
```

В локальном файле вручную замените четыре значения.

| Поле | Что вписать |
|---|---|
| x-domain | Поддомен Relay без https и пути |
| x-mail | Ваша почта для ACME |
| services.relay.user | UID:GID владельца файла host_token из id выше |
| networks.proxy.name | Имя внешней сети, к которой подключён nginx-proxy |

Остальные переменные берут домен и почту из этих полей через YAML anchors. Порт 8080 доступен внутри Docker. Не добавляйте ports, второй nginx или проброс порта 24242. Прокси должен передавать WebSocket Upgrade, Authorization и X-BR-Route. Не записывайте эти заголовки в журналы. Убедитесь, что nginx не заменяет Authorization своей Basic Auth.

### Создание служебного ключа

Однократно из корня betterrail-relay выполните следующие команды. Режим noclobber предотвращает случайную перезапись. При существующем файле сохраните текущий ключ.

```bash
(umask 077; set -C; openssl rand -hex 32 > host_token)
chmod 600 host_token
grep -Eq '^[0-9a-f]{64}$' host_token && echo OK
pwd
```

Это 32 случайных байта для регистрации хоста на Relay. Ключи самого сквозного соединения создаются отдельно на ПК и в Android Keystore. Телефону host_token не передаётся. Не публикуйте его в Git или переменных контейнера.

### Запуск

```bash
docker compose -f compose.yaml -f compose.local.yaml config -q &&
docker compose -f compose.yaml -f compose.local.yaml up -d --build
docker compose -f compose.yaml -f compose.local.yaml ps
curl -fsS -o /dev/null -w '%{http_code}\n' https://relay.example.org/healthz
```

Ожидается 204 после выдачи сертификата. Подставьте свой домен. Если из дома адрес недоступен, настройте локальную DNS-запись того же имени на LAN-адрес nginx. Проверка healthz подтверждает доступ к Relay, но ещё не сопряжение с ПК.

При обновлении выполните git pull --ff-only и повторите команды запуска. compose.local.yaml, host_token, lan.key и lan.crt исключены из Git и контекста сборки. Не пересоздавайте ключ при каждом обновлении.

## После запуска

Сохраните путь из pwd. Перейдите к [установке Remote на ПК](https://github.com/NotSoNymos/betterrail/blob/betterrail/r9/deploy/remote/README.md). Понадобятся домен и защищённый перенос host_token по SSH. Запускать BetterRail на сервере не нужно.

## Альтернатива — Relay на ПК

Клонируйте этот репозиторий на обе машины. На ПК в корне betterrail-relay выполните следующие команды. В редакторе задайте RELAY_UID, RELAY_GID и RELAY_LAN_IP компьютера.

```bash
cp -n .env.example .env
nano .env
(umask 077; set -C; openssl rand -hex 32 >host_token)
(umask 077; test ! -e lan.key && test ! -e lan.crt && \
 openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 365 \
 -subj /CN=relay.internal -addext subjectAltName=DNS:relay.internal -keyout lan.key -out lan.crt)
docker compose -f compose.yaml -f compose.lan.yaml up -d --build
```

Ограничьте доступ к порту 18080 только сервером nginx с учётом правил Docker. Не публикуйте его в интернете. На сервер передайте по SSH только публичный lan.crt. На сервере скопируйте .env.example в .env, укажите RELAY_LAN_IP ПК, сделайте локальную копию compose.manual.yaml и отредактируйте её как выше. Команда запуска адаптера на сервере:

```bash
docker compose -f compose.edge.yaml -f compose.local.yaml up -d --build
```

Для [хоста Remote](https://github.com/NotSoNymos/betterrail/blob/betterrail/r9/deploy/remote/README.md) используйте локальный абсолютный путь к host_token вместо копирования через SSH. Адаптер проверяет сертификат ПК через TLS 1.3. До истечения lan.crt через 365 дней обновите пару ключей и публичную копию сертификата на сервере и пересоздайте контейнеры. Внешним сертификатом управляет ваш nginx.

## Проверка исходников

При использовании Docker на сервере не требуется локальная установка Node.js. Для разработки на Node.js 22.18+ выполните `npm ci --ignore-scripts` и `npm test`. Проверки с настоящим клиентом находятся в репозитории BetterRail.

Исходный код перенесён из [BetterRail R9.1](https://github.com/NotSoNymos/betterrail/tree/bcf4c2a5b0d787ddb1b831bcb6e2d7eee9097108/deploy/remote).
