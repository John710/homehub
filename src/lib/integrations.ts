import type { AuthType } from "@/lib/connections";

/**
 * Integration pack contract (finapp, familee, etc.). From it the panel
 * prefills a connection; widgets call the pack's API through /api/proxy.
 *
 * Human-readable texts are message keys (see messages/*.json), rendered by the
 * component through its translator.
 */
export interface IntegrationPack {
  id: string;
  name: string;
  descriptionKey: string;
  defaultBaseUrl: string;
  authType: AuthType;
  defaultExtra: Record<string, string>;
  secretLabelKey?: string;
  secretPlaceholder?: string;
  secretPlaceholderKey?: string;
  secretHelpKey?: string;
  docsUrl?: string;
}

export const INTEGRATION_PACKS: IntegrationPack[] = [
  {
    id: "finapp",
    name: "finapp",
    descriptionKey: "connections.packs.finapp.description",
    defaultBaseUrl: "http://finapp.local:6253",
    authType: "bearer",
    defaultExtra: {},
    secretLabelKey: "connections.packs.finapp.secretLabel",
    secretHelpKey: "connections.packs.finapp.secretHelp",
  },
  {
    id: "immich",
    name: "immich",
    descriptionKey: "connections.packs.immich.description",
    defaultBaseUrl: "http://immich.local:2283",
    authType: "apikey_header",
    defaultExtra: { headerName: "x-api-key" },
    secretLabelKey: "connections.packs.immich.secretLabel",
    secretHelpKey: "connections.packs.immich.secretHelp",
  },
  {
    id: "familee",
    name: "familee",
    descriptionKey: "connections.packs.familee.description",
    defaultBaseUrl: "http://familee.local:3000",
    authType: "bearer",
    defaultExtra: {},
    secretLabelKey: "connections.packs.familee.secretLabel",
    secretHelpKey: "connections.packs.familee.secretHelp",
  },
];

export function findIntegrationPack(id: string): IntegrationPack | undefined {
  return INTEGRATION_PACKS.find((pack) => pack.id === id);
}
