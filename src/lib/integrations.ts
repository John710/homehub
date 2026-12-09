import type { AuthType } from "@/lib/connections";

/**
 * Контракт пакета интеграций (finapp, familee и т.п.). По нему панель
 * предзаполняет подключение; виджеты обращаются к API пакета через /api/proxy.
 */
export interface IntegrationPack {
  id: string;
  name: string;
  description: string;
  defaultBaseUrl: string;
  authType: AuthType;
  defaultExtra: Record<string, string>;
  secretLabel?: string;
  secretPlaceholder?: string;
  secretHelp?: string;
  docsUrl?: string;
}

export const INTEGRATION_PACKS: IntegrationPack[] = [
  {
    id: "finapp",
    name: "finapp",
    description: "Финансы",
    defaultBaseUrl: "http://finapp.local:3000",
    authType: "bearer",
    defaultExtra: {},
    secretLabel: "API-токен",
    secretHelp: "Токен доступа к API finapp.",
  },
  {
    id: "familee",
    name: "familee",
    description: "Семья",
    defaultBaseUrl: "http://familee.local:3000",
    authType: "bearer",
    defaultExtra: {},
    secretLabel: "API-токен",
    secretHelp: "Токен доступа к API familee.",
  },
];

export function findIntegrationPack(id: string): IntegrationPack | undefined {
  return INTEGRATION_PACKS.find((pack) => pack.id === id);
}
