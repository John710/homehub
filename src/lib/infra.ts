import type { AuthType } from "@/lib/connections";

/**
 * Контракт инфра-провайдера. Расширяемо: новый провайдер — запись в списке.
 * Используется для предзаполнения подключений и эталонных URL статуса.
 */
export interface InfraProvider {
  id: string;
  name: string;
  description: string;
  defaultBaseUrl: string;
  /** Тип авторизации предопределён для сервиса. */
  authType: AuthType;
  defaultExtra: Record<string, string>;
  /** Путь, возвращающий статус/версию сервиса. */
  statusPath: string;
  /** Что вводить в поле секрета (человекочитаемо). */
  secretLabel?: string;
  secretPlaceholder?: string;
  secretHelp?: string;
  docsUrl?: string;
}

export const INFRA_PROVIDERS: InfraProvider[] = [
  {
    id: "homeassistant",
    name: "Home Assistant",
    description: "Умный дом",
    defaultBaseUrl: "http://homeassistant.local:8123",
    authType: "bearer",
    defaultExtra: {},
    statusPath: "/api/config",
    secretLabel: "Long-lived access token",
    secretPlaceholder: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    secretHelp: "Профиль → Security → Long-lived access tokens → Create token.",
    docsUrl: "https://developers.home-assistant.io/docs/api/rest/",
  },
  {
    id: "proxmox",
    name: "Proxmox VE",
    description: "Виртуализация",
    defaultBaseUrl: "https://proxmox.local:8006",
    authType: "apikey_header",
    defaultExtra: { headerName: "Authorization" },
    statusPath: "/api2/json/version",
    secretLabel: "API token",
    secretPlaceholder: "PVEAPIToken=user@pam!tokenid=xxxxxxxx-xxxx-xxxx",
    secretHelp:
      "Datacenter → Permissions → API Tokens. Вставьте строку целиком, начиная с PVEAPIToken=.",
  },
  {
    id: "openwrt",
    name: "OpenWrt",
    description: "Роутер",
    defaultBaseUrl: "http://openwrt.local",
    authType: "basic",
    defaultExtra: {},
    statusPath: "/cgi-bin/luci",
    secretLabel: "Пароль root",
    secretPlaceholder: "пароль от LuCI",
    secretHelp: "HTTP Basic: имя пользователя ниже + пароль.",
  },
  {
    id: "docker",
    name: "Docker",
    description: "Контейнеры",
    // Рекомендуется docker-socket-proxy (см. docker-compose.yml), а не прямой сокет.
    defaultBaseUrl: "http://docker-socket-proxy:2375",
    authType: "none",
    defaultExtra: {},
    statusPath: "/version",
    secretLabel: "Токен",
    secretHelp: "Оставьте пустым для socket-proxy без авторизации.",
    docsUrl: "https://docs.docker.com/engine/api/",
  },
];

export function findInfraProvider(id: string): InfraProvider | undefined {
  return INFRA_PROVIDERS.find((p) => p.id === id);
}
