import { useEffect, useRef } from "react";
import { createBandoletes } from "./bandoletes";

/**
 * Casca mínima de React: o jogo inteiro vive em src/bandoletes.ts
 * (JavaScript puro + Canvas 2D), montado neste contêiner.
 */
export default function App() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const destruir = createBandoletes(ref.current);
    return destruir;
  }, []);

  return <div ref={ref} style={{ width: "100%", height: "100%" }} />;
}
