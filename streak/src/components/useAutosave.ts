import { useEffect, useRef, useState } from "react";

/** Local-first text state that autosaves after `delay` ms idle and on flush
 *  (journal cards save on blur/idle — design spec §4.3, debounce per spec §5). */
export function useAutosave(serverValue: string, save: (text: string) => void, delay = 800) {
  const [value, setValue] = useState(serverValue);
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setValue(serverValue);
  }, [serverValue]);

  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      save(value);
    }, delay);
    return () => clearTimeout(t);
  }, [value, save, delay]);

  return {
    value,
    onChange: (v: string) => {
      dirty.current = true;
      setValue(v);
    },
    flush: () => {
      if (dirty.current) {
        dirty.current = false;
        save(value);
      }
    },
  };
}
