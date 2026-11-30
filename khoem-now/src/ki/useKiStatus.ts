import { useCallback, useEffect, useState } from "react";
import { checkKi, KiStatus } from "./kiClient";

export function useKiStatus() {
  const [status, setStatus] = useState<KiStatus>("checking");
  const refresh = useCallback(async () => {
    setStatus("checking");
    setStatus(await checkKi());
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { status, refresh };
}
