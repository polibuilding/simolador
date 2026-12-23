// Service worker de saída da antiga BETA (2.0.0, equipe 23/12/2026). Quem tinha a BETA guardada recebe este arquivo
// no lugar do antigo: ele entra na hora (sem esperar o "Atualizar"), apaga o guardado da BETA, sai do navegador e
// leva as abas abertas para a versão principal.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("simolador-beta-")).map((k) => caches.delete(k)));
      await self.registration.unregister();
      const tabs = await self.clients.matchAll({ type: "window" });
      const main = new URL("../", self.registration.scope).href;
      for (const t of tabs) t.navigate(main).catch(() => {});
    })(),
  );
});
