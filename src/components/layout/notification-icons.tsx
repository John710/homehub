import {
  Activity,
  Archive,
  BatteryLow,
  Bell,
  Cake,
  CircleCheck,
  Container,
  Gauge,
  Globe,
  HardDrive,
  HeartPulse,
  Home,
  KeyRound,
  Package,
  PiggyBank,
  Repeat,
  Router,
  Scale,
  Server,
  ShieldAlert,
  Siren,
  TriangleAlert,
  UserPlus,
  Wallet,
  Wifi,
} from "lucide-react";

export function TypeIcon({ type }: { type: string }) {
  const className = "size-4 shrink-0";
  switch (type) {
    case "image_update":
      return <Package className={className} />;
    case "container_down":
      return <Container className={className} />;
    case "status_down":
      return <Activity className={className} />;
    case "status_up":
      return <CircleCheck className={className} />;
    case "status_slow":
      return <Gauge className={className} />;
    case "cert_expiring":
      return <TriangleAlert className={className} />;
    case "host_down":
      return <Server className={className} />;
    case "disk_full":
      return <HardDrive className={className} />;
    case "app_update":
      return <Package className={className} />;
    case "ha_unavailable":
      return <Wifi className={className} />;
    case "ha_battery":
      return <BatteryLow className={className} />;
    case "ha_critical":
      return <Siren className={className} />;
    case "ha_presence":
      return <Home className={className} />;
    case "finapp_budget_warn":
    case "finapp_budget_over":
      return <PiggyBank className={className} />;
    case "finapp_negative":
      return <Wallet className={className} />;
    case "finapp_debt_due":
      return <Scale className={className} />;
    case "familee_birthday":
      return <Cake className={className} />;
    case "security_new_login":
      return <ShieldAlert className={className} />;
    case "security_new_user":
      return <UserPlus className={className} />;
    case "security_password":
    case "security_2fa":
      return <KeyRound className={className} />;
    case "proxmox_node":
    case "proxmox_vm":
      return <Server className={className} />;
    case "network_new_device":
    case "openwrt_down":
      return <Router className={className} />;
    case "proxmox_storage":
      return <HardDrive className={className} />;
    case "proxmox_backup":
      return <Archive className={className} />;
    case "proxmox_replication":
      return <Repeat className={className} />;
    case "proxmox_ha":
      return <HeartPulse className={className} />;
    case "xui_down":
      return <Globe className={className} />;
    default:
      return <Bell className={className} />;
  }
}
