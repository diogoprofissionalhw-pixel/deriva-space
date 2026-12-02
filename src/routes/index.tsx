import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DERIVA — sobrevivência no espaço" },
      {
        name: "description",
        content:
          "Jogo 3D de sobrevivência em primeira pessoa no Cinturão de Destroços Aurora. Jogue sozinho ou em dupla.",
      },
      { property: "og:title", content: "DERIVA — sobrevivência no espaço" },
      {
        property: "og:description",
        content: "Jogo 3D de sobrevivência no espaço, sozinho ou em dupla, direto no navegador.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || el.dataset["started"]) return;
    el.dataset["started"] = "1";
    // O jogo (Three.js) só existe no navegador: carrega aqui, nunca durante o SSR.
    void (async () => {
      const [{ supabase }, { startDeriva }] = await Promise.all([
        import("@/integrations/supabase/client"),
        import("@/game/main"),
      ]);
      // Modo dupla entre computadores diferentes via Realtime do Lovable Cloud.
      (window as unknown as { DERIVA_SUPABASE?: unknown }).DERIVA_SUPABASE = supabase;
      startDeriva(el);
    })();
  }, []);

  return <div id="app" ref={ref} />;
}
