// KEI -> KI connection check. Public endpoint only: no token in the app.
const KI_URL = "http://127.0.0.1:5001"; // KI runs on this same phone

export type KiStatus = "checking" | "online" | "offline";

export async function checkKi(timeoutMs = 3000): Promise<KiStatus> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${KI_URL}/api/healthz`, { signal: ctrl.signal });
    return res.ok ? "online" : "offline";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}
