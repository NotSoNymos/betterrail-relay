# BetterRail Relay · R9.2

Сервер соединяет [ПК с BetterRail](https://github.com/NotSoNymos/betterrail/blob/main/deploy/remote/README.md) и [телефон](https://github.com/NotSoNymos/betterrail-mobile). Оба устройства открывают исходящие WSS-соединения. Внутренний TLS завершается на самих устройствах. Relay видит сетевые адреса, маршруты и объём обмена и может прервать связь.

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

Сохраните путь из pwd. Перейдите к [установке Remote на ПК](https://github.com/NotSoNymos/betterrail/blob/main/deploy/remote/README.md). Понадобятся домен и защищённый перенос host_token по SSH. Запускать BetterRail на сервере не нужно.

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

Для [хоста Remote](https://github.com/NotSoNymos/betterrail/blob/main/deploy/remote/README.md) используйте локальный абсолютный путь к host_token вместо копирования через SSH. Адаптер проверяет сертификат ПК через TLS 1.3. До истечения lan.crt через 365 дней обновите пару ключей и публичную копию сертификата на сервере и пересоздайте контейнеры. Внешним сертификатом управляет ваш nginx.

## Проверка исходников

При использовании Docker на сервере не требуется локальная установка Node.js. Для разработки на Node.js 22.18+ выполните `npm ci --ignore-scripts` и `npm test`. Проверки с настоящим клиентом находятся в репозитории BetterRail.

Исходный код перенесён из [BetterRail R9.1](https://github.com/NotSoNymos/betterrail/tree/bcf4c2a5b0d787ddb1b831bcb6e2d7eee9097108/deploy/remote).

## Защита перед публикацией

На сервере нужен только ваш действующий nginx-proxy с ACME. Создайте выделенную сеть для nginx и Relay. Не подключайте к ней чужие контейнеры. На участке nginx → Relay внутри Docker передаются служебные заголовки, включая Bearer. Доступ к nginx, Docker или к серверу следует считать доступом к этому ключу. Извне оставьте только HTTPS и необходимый ACME порт.

1. Добавьте содержимое nginx-http.conf один раз в контекст http вашего nginx. Удобно смонтировать файл read-only в /etc/nginx/conf.d/00-betterrail.conf.
2. Добавьте nginx-vhost.conf в серверный блок домена Relay. Если используете nginx-proxy с vhost.d, дополните существующий файл /etc/nginx/vhost.d/relay.example.org с вашим доменом. Сохраните имеющиеся настройки, особенно ACME. Проверьте сгенерированный конфиг через nginx -T локально, затем nginx -t и nginx -s reload внутри контейнера. Убедитесь, что реальный адрес клиента корректен и proxy_set_header X-Real-IP $remote_addr перезаписывает входной заголовок.
3. Только при фиксированном IP nginx в выделенной сети можно задать BR_PROXY_IP в .env равным этому точному IP. Иначе оставьте пустым. По умолчанию Relay считает клиентов по адресу TCP-соседа, поэтому они делят лимит прокси. Для схемы с LAN-адаптером оставьте пустым. На самом nginx действуют отдельные лимиты по адресу клиента.
4. Проверьте подключение по мобильной сети, отзыв устройства и отказ старого приглашения. Не оставляйте debug-логи прокси. Наблюдайте за частотой 429 и событиями limited, route_limit и traffic_limit через docker compose logs. При отказах проверьте общую квоту NAT и адрес nginx.

Пределы Relay — 128 TCP-соединений, 48 WebSocket на адрес, 5 новых в секунду с запасом 48, 12 в секунду суммарно с запасом 96. На маршрут допускается одна новая регистрация в секунду с запасом 10. У каждого WebSocket срок до часа, до 256 КиБ на сообщение, 8 МиБ/с с запасом 16 МиБ. Контейнер пишет только тип события и время, до трёх файлов по 2 МБ. Эти меры ограничивают расход ресурсов, но не гарантируют доступность при перегрузке канала.

## Замена host_token

Остановите Remote на ПК. В каталоге сервера выполните команды ниже. Они заменяют действующий ключ и прерывают соединения.

```bash
(umask 077; set -C; openssl rand -hex 32 > host_token.next) &&
mv -f host_token.next host_token &&
docker compose -f compose.yaml -f compose.local.yaml up -d --force-recreate
```

На ПК в терминале с функцией brremote из [инструкции хоста](https://github.com/NotSoNymos/betterrail/blob/main/deploy/remote/README.md) выполните следующие команды.

```bash
sudo -v
ssh user@server 'cat /полный/путь/betterrail-relay/host_token' | brremote rotate /dev/stdin &&
sudo systemctl restart betterrail-remote
```

Если Relay стоит на ПК, замените compose.local.yaml на compose.lan.yaml, а SSH-команду на чтение местного файла. Телефоны сохраняют сопряжение. При потере телефона нужен отдельный revoke на хосте. Смена служебного ключа не отзывает телефон.

## Проверка образа при обновлении

```bash
docker build --pull -t betterrail-relay:check .
trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 betterrail-relay:check
```

Dockerfile фиксирует digest сборщика. В runtime переносятся Node, загрузчик musl, libgcc, libstdc++ и приложение с ws. Оболочка, npm, Yarn и BusyBox остаются в сборщике. У scratch нет базы пакетов ОС. Проверяйте отдельно исходный образ, версии перенесённых библиотек и Node, обновляйте digest при выпуске исправлений. Не используйте непроверенные lock-файлы.
