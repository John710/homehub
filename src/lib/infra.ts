import type { AuthType } from "@/lib/connections";

/** The provider id of the HomeHub agent (a remote host: metrics and, optionally, its containers). */
export const AGENT_PROVIDER_ID = "agent";

/** The kind of machine behind an agent connection; picks the built-in icon. */
export const HOST_TYPES = [
  "server",
  "raspberry",
  "nas",
  "router",
  "pc",
  "laptop",
  "other",
] as const;
export type HostType = (typeof HOST_TYPES)[number];

export function isHostType(value: unknown): value is HostType {
  return typeof value === "string" && (HOST_TYPES as readonly string[]).includes(value);
}

/**
 * Infra provider contract. Extensible: a new provider is an entry in the list.
 * Used to prefill connections and the reference status URLs.
 */
export interface InfraProvider {
  id: string;
  name: string;
  description: string;
  defaultBaseUrl: string;
  /** The authorization type is predefined for the service. */
  authType: AuthType;
  defaultExtra: Record<string, string>;
  /** The path that returns the service status/version. */
  statusPath: string;
  /** What to enter in the secret field (human-readable). */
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
    // docker-socket-proxy is recommended (see docker-compose.yml), not the direct socket.
    defaultBaseUrl: "http://docker-socket-proxy:2375",
    authType: "none",
    defaultExtra: {},
    statusPath: "/version",
    secretLabel: "Токен",
    secretHelp: "Оставьте пустым для socket-proxy без авторизации.",
    docsUrl: "https://docs.docker.com/engine/api/",
  },
  {
    id: AGENT_PROVIDER_ID,
    name: "HomeHub агент",
    description: "Другой хост: метрики и контейнеры",
    defaultBaseUrl: "http://host.local:9101",
    authType: "bearer",
    defaultExtra: {},
    statusPath: "/health",
    secretLabel: "Токен агента",
    secretPlaceholder: "AGENT_TOKEN хоста",
    secretHelp:
      "Значение переменной AGENT_TOKEN, заданной при запуске агента (оставьте пустым, если агент без токена).",
  },
];

export function findInfraProvider(id: string): InfraProvider | undefined {
  return INFRA_PROVIDERS.find((p) => p.id === id);
}
