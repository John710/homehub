import type { AuthType } from "@/lib/connections";

/** The provider id of the HomeBro agent (a remote host: metrics and, optionally, its containers). */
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
 *
 * Human-readable texts are message keys (see messages/*.json): the component
 * renders them through its translator, so this module stays language-neutral.
 * Technical placeholders (a token format example) stay literal.
 */
export interface InfraProvider {
  id: string;
  name?: string;
  /** Message key for the name, when it is not a proper noun (the agent). */
  nameKey?: string;
  descriptionKey: string;
  defaultBaseUrl: string;
  /** The authorization type is predefined for the service. */
  authType: AuthType;
  defaultExtra: Record<string, string>;
  /** The path that returns the service status/version. */
  statusPath: string;
  /** Message key: what to enter in the secret field (human-readable). */
  secretLabelKey?: string;
  /** A literal example of the secret format, when it needs no translation. */
  secretPlaceholder?: string;
  /** Message key for a human-readable placeholder. */
  secretPlaceholderKey?: string;
  secretHelpKey?: string;
  docsUrl?: string;
}

export const INFRA_PROVIDERS: InfraProvider[] = [
  {
    id: "homeassistant",
    name: "Home Assistant",
    descriptionKey: "connections.providers.homeassistant.description",
    defaultBaseUrl: "http://homeassistant.local:8123",
    authType: "bearer",
    defaultExtra: {},
    statusPath: "/api/config",
    secretLabelKey: "connections.providers.homeassistant.secretLabel",
    secretPlaceholder: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    secretHelpKey: "connections.providers.homeassistant.secretHelp",
    docsUrl: "https://developers.home-assistant.io/docs/api/rest/",
  },
  {
    id: "proxmox",
    name: "Proxmox VE",
    descriptionKey: "connections.providers.proxmox.description",
    defaultBaseUrl: "https://proxmox.local:8006",
    authType: "apikey_header",
    defaultExtra: { headerName: "Authorization" },
    statusPath: "/api2/json/version",
    secretLabelKey: "connections.providers.proxmox.secretLabel",
    secretPlaceholder: "PVEAPIToken=user@pam!tokenid=xxxxxxxx-xxxx-xxxx",
    secretHelpKey: "connections.providers.proxmox.secretHelp",
  },
  {
    id: "openwrt",
    name: "OpenWrt",
    descriptionKey: "connections.providers.openwrt.description",
    defaultBaseUrl: "http://openwrt.local",
    authType: "basic",
    defaultExtra: {},
    statusPath: "/cgi-bin/luci",
    secretLabelKey: "connections.providers.openwrt.secretLabel",
    secretPlaceholderKey: "connections.providers.openwrt.secretPlaceholder",
    secretHelpKey: "connections.providers.openwrt.secretHelp",
  },
  {
    id: "3x-ui",
    name: "3x-ui",
    descriptionKey: "connections.providers.three-x-ui.description",
    defaultBaseUrl: "http://3x-ui.local:2053",
    // The panel logs in with username:password (our client does the /login itself).
    authType: "none",
    defaultExtra: {},
    statusPath: "/panel/api/server/status",
    secretLabelKey: "connections.providers.three-x-ui.secretLabel",
    secretPlaceholderKey: "connections.providers.three-x-ui.secretPlaceholder",
    secretHelpKey: "connections.providers.three-x-ui.secretHelp",
  },
  {
    id: "traefik",
    name: "Traefik",
    descriptionKey: "connections.providers.traefik.description",
    defaultBaseUrl: "http://traefik.local:8080",
    authType: "none",
    defaultExtra: {},
    statusPath: "/api/version",
  },
  {
    id: "crowdsec",
    name: "CrowdSec",
    descriptionKey: "connections.providers.crowdsec.description",
    defaultBaseUrl: "http://crowdsec.local:8080",
    authType: "apikey_header",
    defaultExtra: { headerName: "X-Api-Key" },
    statusPath: "/v1/decisions/stream?startup=true",
    secretLabelKey: "connections.providers.crowdsec.secretLabel",
    secretHelpKey: "connections.providers.crowdsec.secretHelp",
  },
  {
    id: "anchor",
    name: "Anchor",
    descriptionKey: "connections.providers.anchor.description",
    defaultBaseUrl: "http://anchor.local:3000",
    authType: "bearer",
    defaultExtra: {},
    statusPath: "/api/health",
    secretLabelKey: "connections.providers.anchor.secretLabel",
    secretHelpKey: "connections.providers.anchor.secretHelp",
    docsUrl: "https://github.com/ZhFahim/anchor",
  },
  {
    id: "speedtest-tracker",
    name: "Speedtest Tracker",
    descriptionKey: "connections.providers.speedtest-tracker.description",
    defaultBaseUrl: "http://speedtest.local",
    authType: "bearer",
    defaultExtra: {},
    statusPath: "/api/v1/results/latest",
    secretLabelKey: "connections.providers.speedtest-tracker.secretLabel",
    secretHelpKey: "connections.providers.speedtest-tracker.secretHelp",
    docsUrl: "https://docs.speedtest-tracker.dev/",
  },
  {
    id: "adguard",
    name: "AdGuard Home",
    descriptionKey: "connections.providers.adguard.description",
    defaultBaseUrl: "http://adguard.local",
    authType: "basic",
    defaultExtra: {},
    statusPath: "/control/status",
    secretLabelKey: "connections.providers.adguard.secretLabel",
    secretHelpKey: "connections.providers.adguard.secretHelp",
    docsUrl: "https://adguard.com/kb/adguard-home/",
  },
  {
    id: "databasus",
    name: "Databasus",
    descriptionKey: "connections.providers.databasus.description",
    defaultBaseUrl: "http://databasus.local:4005",
    authType: "none",
    defaultExtra: {},
    statusPath: "/api/v1/databases",
    secretLabelKey: "connections.providers.databasus.secretLabel",
    secretPlaceholderKey: "connections.providers.databasus.secretPlaceholder",
    secretHelpKey: "connections.providers.databasus.secretHelp",
  },
  {
    id: "zerobyte",
    name: "Zerobyte",
    descriptionKey: "connections.providers.zerobyte.description",
    defaultBaseUrl: "http://zerobyte.local:4096",
    authType: "none",
    defaultExtra: {},
    statusPath: "/api/v1/repositories",
    secretLabelKey: "connections.providers.zerobyte.secretLabel",
    secretPlaceholderKey: "connections.providers.zerobyte.secretPlaceholder",
    secretHelpKey: "connections.providers.zerobyte.secretHelp",
  },
  {
    id: "immich",
    name: "Immich",
    descriptionKey: "connections.providers.immich.description",
    defaultBaseUrl: "http://immich.local:2283",
    authType: "apikey_header",
    defaultExtra: { headerName: "x-api-key" },
    statusPath: "/api/server/ping",
    secretLabelKey: "connections.providers.immich.secretLabel",
    secretHelpKey: "connections.providers.immich.secretHelp",
  },
  {
    id: "docker",
    name: "Docker",
    descriptionKey: "connections.providers.docker.description",
    // docker-socket-proxy is recommended (see docker-compose.yml), not the direct socket.
    defaultBaseUrl: "http://docker-socket-proxy:2375",
    authType: "none",
    defaultExtra: {},
    statusPath: "/version",
    secretLabelKey: "connections.providers.docker.secretLabel",
    secretHelpKey: "connections.providers.docker.secretHelp",
    docsUrl: "https://docs.docker.com/engine/api/",
  },
  {
    id: AGENT_PROVIDER_ID,
    nameKey: "connections.providers.agent.name",
    descriptionKey: "connections.providers.agent.description",
    defaultBaseUrl: "http://host.local:9101",
    authType: "bearer",
    defaultExtra: {},
    statusPath: "/health",
    secretLabelKey: "connections.providers.agent.secretLabel",
    secretPlaceholderKey: "connections.providers.agent.secretPlaceholder",
    secretHelpKey: "connections.providers.agent.secretHelp",
  },
];

export function findInfraProvider(id: string): InfraProvider | undefined {
  return INFRA_PROVIDERS.find((p) => p.id === id);
}
