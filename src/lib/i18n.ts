/**
 * Минимальный i18n: плоский словарь и типобезопасный ключ.
 * Пока единственная локаль — русская; добавление новых — отдельный словарь.
 */
const ru = {
  "app.name": "HomeHub",

  "common.email": "Email",
  "common.password": "Пароль",
  "common.genericError": "Не удалось выполнить запрос",

  "login.title": "Вход",
  "login.subtitle": "Войдите, чтобы открыть свою панель",
  "login.submit": "Войти",
  "login.pending": "Вход…",
  "login.noAccount": "Нет аккаунта?",
  "login.toRegister": "Зарегистрироваться",

  "register.title": "Регистрация",
  "register.subtitle": "Создайте аккаунт HomeHub",
  "register.name": "Имя",
  "register.inviteCode": "Код приглашения",
  "register.submit": "Создать аккаунт",
  "register.pending": "Создание…",
  "register.haveAccount": "Уже есть аккаунт?",
  "register.toLogin": "Войти",
  "register.closed": "Регистрация закрыта. Обратитесь к администратору.",
  "register.bootstrapNote":
    "Вы первый пользователь: после регистрации этот аккаунт станет администратором.",

  signOut: "Выйти",

  "pages.title": "Страницы",
  "pages.subtitle": "Ваши страницы панели. Дальше появятся конструктор и виджеты.",
  "pages.empty": "Пока нет страниц. Создайте первую.",
  "pages.titlePlaceholder": "Название страницы",
  "pages.template": "Шаблон",
  "pages.create": "Создать",
  "pages.creating": "Создание…",
  "pages.open": "Открыть",
  "pages.rename": "Переименовать",
  "pages.save": "Сохранить",
  "pages.saving": "Сохранение…",
  "pages.cancel": "Отмена",
  "pages.delete": "Удалить",
  "pages.confirmDelete": "Удалить эту страницу?",

  "pageView.placeholder": "Конструктор этой страницы появится на следующем этапе.",

  "builder.add": "Добавить виджет",
  "builder.empty": "Пусто. Добавьте первый виджет.",
  "builder.edit": "Изменить",
  "builder.delete": "Удалить",
  "builder.confirmDelete": "Удалить виджет?",
  "builder.save": "Сохранить",
  "builder.cancel": "Отмена",

  "field.url": "URL",
  "field.label": "Подпись",
  "field.icon": "Иконка",
  "field.text": "Текст",
  "field.tz": "Часовой пояс",
  "field.format": "Формат",
  "field.title": "Заголовок",
  "field.method": "Метод",
  "field.expectStatus": "Ожидаемый статус",
  "field.connection": "Подключение",
  "field.connectionNone": "Без подключения",
  "field.body": "Тело запроса",

  "nav.dashboard": "Страницы",
  "nav.connections": "Подключения",
  "nav.invites": "Приглашения",

  "connections.title": "Подключения",
  "connections.subtitle": "Сервисы, к которым обращается панель. Секреты шифруются (AES-256-GCM).",
  "connections.empty": "Подключений пока нет.",
  "connections.new": "Новое подключение",
  "connections.kind": "Тип",
  "connections.kind.pack": "Пакет",
  "connections.kind.infra": "Инфраструктура",
  "connections.kind.generic": "Прочее",
  "connections.provider": "Провайдер",
  "connections.providerId": "Идентификатор",
  "connections.baseUrl": "Базовый URL",
  "connections.authType": "Авторизация",
  "connections.authPreset": "Тип авторизации задан провайдером",
  "connections.secret": "Секрет",
  "connections.secretKeep": "Оставьте пустым, чтобы не менять",
  "connections.headerName": "Имя заголовка",
  "connections.paramName": "Имя параметра",
  "connections.username": "Пользователь",
  "connections.create": "Создать",
  "connections.save": "Сохранить",
  "connections.cancel": "Отмена",
  "connections.edit": "Изменить",
  "connections.delete": "Удалить",
  "connections.confirmDelete": "Удалить подключение?",
  "connections.hasSecret": "секрет задан",

  "invites.title": "Приглашения",
  "invites.subtitle": "Коды регистрации. Режим регистрации — invite.",
  "invites.empty": "Приглашений нет.",
  "invites.create": "Создать приглашение",
  "invites.role": "Роль",
  "invites.roleUser": "Пользователь",
  "invites.roleAdmin": "Администратор",
  "invites.expiresDays": "Срок (дней, 0 — бессрочно)",
  "invites.code": "Код",
  "invites.status": "Статус",
  "invites.statusUsed": "Использован",
  "invites.statusActive": "Активен",
  "invites.statusExpired": "Истёк",
  "invites.copy": "Копировать",
  "invites.delete": "Удалить",
  "invites.confirmDelete": "Удалить приглашение?",
  "invites.adminOnly": "Доступно только администратору.",
} as const;

export type MessageKey = keyof typeof ru;

export function t(key: MessageKey): string {
  return ru[key];
}
