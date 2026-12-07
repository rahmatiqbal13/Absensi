import { CheckCircle2, CircleDashed, Clock, LogOut, MapPin, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DisplayStatus } from "@/lib/attendance/status";

const CONFIG: Record<
  DisplayStatus,
  {
    label: string;
    variant: "success" | "warning" | "info" | "early" | "danger" | "neutral";
    Icon: typeof Clock;
  }
> = {
  tepat_waktu: { label: "Tepat Waktu", variant: "success", Icon: CheckCircle2 },
  terlambat: { label: "Terlambat", variant: "warning", Icon: Clock },
  pulang_cepat: { label: "Pulang Cepat", variant: "early", Icon: LogOut },
  alpa: { label: "Alpa", variant: "danger", Icon: XCircle },
  di_luar_lokasi: { label: "Di Luar Lokasi", variant: "info", Icon: MapPin },
  tidak_lengkap: { label: "Tidak Lengkap", variant: "danger", Icon: CircleDashed },
};

export function AttendanceStatusBadge({ status }: { status: DisplayStatus }) {
  const { label, variant, Icon } = CONFIG[status];
  return (
    <Badge variant={variant} className="gap-1">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </Badge>
  );
}
