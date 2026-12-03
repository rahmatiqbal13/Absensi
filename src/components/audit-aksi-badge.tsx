import { Badge } from "@/components/ui/badge";

type BadgeVariant = "success" | "info" | "danger" | "neutral";

const CONFIG: Record<string, { label: string; variant: BadgeVariant }> = {
  employee_created: { label: "Karyawan Dibuat", variant: "success" },
  employee_updated: { label: "Karyawan Diubah", variant: "info" },
  employee_deactivated: { label: "Karyawan Dinonaktifkan", variant: "danger" },
  employee_reactivated: { label: "Karyawan Diaktifkan", variant: "success" },
  employee_deleted: { label: "Karyawan Dihapus", variant: "danger" },
  attendance_correction_approved: { label: "Koreksi Absensi Disetujui", variant: "success" },
  attendance_correction_rejected: { label: "Koreksi Absensi Ditolak", variant: "danger" },
  payroll_paid: { label: "Payroll Dibayar", variant: "success" },
  payroll_paid_undone: { label: "Status Dibayar Dibatalkan", variant: "neutral" },
  payroll_reopened: { label: "Payroll Dibuka Kembali", variant: "info" },
  password_reset_link: { label: "Link Reset Sandi Dibuat", variant: "info" },
  leave_approved: { label: "Cuti Disetujui", variant: "success" },
  leave_rejected: { label: "Cuti Ditolak", variant: "danger" },
  leave_cancelled: { label: "Cuti Dibatalkan", variant: "neutral" },
  branch_location_update: { label: "Lokasi Kantor Diubah", variant: "info" },
  mesin_absensi_import: { label: "Impor Mesin Absensi", variant: "info" },
  employee_pin_mesin_set: { label: "PIN Mesin Diatur", variant: "info" },
  branch_created: { label: "Cabang Dibuat", variant: "success" },
  branch_updated: { label: "Cabang Diubah", variant: "info" },
  branch_deleted: { label: "Cabang Dihapus", variant: "danger" },
  branch_qr_update: { label: "Absen QR Diubah", variant: "info" },
  branch_kiosk_reset: { label: "Link & Kode Kiosk Diganti", variant: "info" },
  contract_added: { label: "Kontrak Ditambahkan", variant: "success" },
  contract_deleted: { label: "Kontrak Dihapus", variant: "danger" },
  contract_number_set: { label: "Nomor Surat Kontrak Diisi", variant: "info" },
  contract_terms_updated: { label: "Klausul/Gaji Kontrak Diubah", variant: "info" },
  contract_signed_uploaded: { label: "Scan Kontrak Diunggah", variant: "success" },
  contract_signed_removed: { label: "Scan Kontrak Dihapus", variant: "danger" },
  personal_data_updated_by_hr: { label: "Data Diri Diubah HR", variant: "info" },
  identity_updated: { label: "Identitas/Rekening Diubah", variant: "info" },
  mesin_bridge_config_downloaded: { label: "Konfigurasi Jembatan Diunduh", variant: "neutral" },
  mfa_verified: { label: "Login Terverifikasi (Kode Email)", variant: "neutral" },
  mfa_failed: { label: "Kode Login Salah Berulang", variant: "danger" },
  mfa_enabled: { label: "Verifikasi 2 Langkah Diaktifkan", variant: "success" },
  mfa_disabled: { label: "Verifikasi 2 Langkah Dinonaktifkan", variant: "danger" },
  identity_verified: { label: "Identitas/Rekening Diverifikasi", variant: "success" },
  identity_revealed: { label: "Nomor Identitas Dibuka", variant: "neutral" },
  identity_file_uploaded: { label: "Foto Berkas Diunggah", variant: "info" },
  identity_file_viewed: { label: "Foto Berkas Dibuka", variant: "neutral" },
  identity_file_removed: { label: "Foto Berkas Dihapus", variant: "danger" },
  work_request_approved: { label: "Pengajuan Disetujui", variant: "success" },
  work_request_rejected: { label: "Pengajuan Ditolak", variant: "danger" },
  birth_date_corrected: { label: "Tanggal Lahir Dikoreksi", variant: "info" },
  consent_withdrawn: { label: "Persetujuan Data Ditarik", variant: "neutral" },
  attendance_evidence_viewed: { label: "Foto & Lokasi Absen Dibuka", variant: "neutral" },
};

export function AuditAksiBadge({ aksi }: { aksi: string }) {
  const c = CONFIG[aksi] ?? { label: aksi, variant: "neutral" as const };
  return <Badge variant={c.variant}>{c.label}</Badge>;
}
