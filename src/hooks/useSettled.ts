import { useEffect, useState } from "react";

/** A value, a moment after it stops changing: what a plan sheet asks the server about while she taps a stepper. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
