import { useEffect, useState } from "react";
import { useT } from "@/lib/use-t";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { supabase } from "@/supabaseClient";
import { loadDeviceItems, parseDeviceMinutes, readDeviceMinutes, saveDeviceMinutes } from "@/lib/device-time";

// Items of the period + reference minutes (kept in this browser), shared by section 03 and the « Efficacité » figures.
export function useDeviceData(from, to) {
  const t = useT();
  const [state, setState] = useState(null);
  const [refs, setRefs] = useState(() => readDeviceMinutes());
  const [texts, setTexts] = useState(() => Object.fromEntries(Object.entries(readDeviceMinutes()).map(([c, v]) => [c, String(v).replace(".", ",")])));
  const key = `${from}|${to}`;

  useEffect(() => {
    if (!from || !to) return undefined;
    let cancelled = false;
    loadDeviceItems(supabase, { from, to })
      .then((items) => { if (!cancelled) setState({ key, items }); })
      .catch((e) => { if (!cancelled) setState({ key, error: friendlyErrorMessage(e, t, "stats.loadFailed") }); });
    return () => { cancelled = true; };
  }, [key, from, to, t]);

  const setRef = (code, text) => {
    setTexts((prev) => ({ ...prev, [code]: text }));
    const value = parseDeviceMinutes(text);
    setRefs((prev) => {
      const next = { ...prev };
      if (value === null) delete next[code]; else next[code] = value;
      saveDeviceMinutes(next);
      return next;
    });
  };

  return { state, loading: state?.key !== key, items: state?.key === key ? state.items || [] : [], refs, texts, setRef };
}

