/** Contents of bridge.env for the mesin bridge (see scripts/mesin-bridge/bridge.env.example). */
export function buildBridgeEnv(v: {
  appUrl: string;
  token: string;
  port: number | null;
  mesinId: string | null;
  mesinIp: string | null;
  dibuat: Date;
}): string {
  const clean = (s: string | null) => (s ?? "").replace(/[\r\n]/g, "").trim();
  const ip = clean(v.mesinIp);
  // The bridge must call https: over http the host redirects and the token header is dropped.
  let url = clean(v.appUrl).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (!/^http:\/\/(localhost|127\.)/i.test(url)) url = url.replace(/^http:\/\//i, "https://");
  return [
    "# Konfigurasi jembatan mesin absensi tapabsen.",
    `# Diunduh dari aplikasi ${v.dibuat.toISOString()}. RAHASIA: berisi token jembatan.`,
    "# Jangan dibagikan; hapus dari folder Downloads setelah dipasang.",
    "MODE=push",
    `APP_URL=${url}`,
    `MESIN_ABSENSI_TOKEN=${clean(v.token)}`,
    `PUSH_PORT=${v.port && v.port > 0 && v.port < 65536 ? v.port : 8014}`,
    `MESIN_ID=${clean(v.mesinId)}`,
    "KIRIM_DETIK=15",
    "CMD_FORMAT=fk",
    "# IP mesin terakhir yang terlihat oleh jembatan. Aktifkan (hapus tanda #) setelah",
    "# mesin diberi IP tetap di router: kiriman dari perangkat lain lalu ditolak.",
    `# MESIN_IP=${ip}`,
    "",
  ].join("\r\n");
}
