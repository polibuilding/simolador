// Botão provisório no canto da tela (equipe, 17/11/2026): da versão oficial vai para a BETA (a 2.x do dia a dia)
// e da BETA volta para a oficial. A estrutura aberta vai junto (fica guardada no navegador, igual para as duas).
import { IS_BETA, otherChannelUrl } from "../channel";
import { catalog, LIGHT_BALL } from "../core/catalog";
import { isRigidConn } from "../core/model";
import { tr } from "./i18n";
import { useApp } from "./store";

export function ChannelButton() {
  const go = () => {
    // a oficial (1.10.9) não conhece as ligações super leves: avisa (ao voltar para a BETA, elas voltam; betaCopy.ts)
    const m = useApp.getState().history.present;
    const lc = IS_BETA && Object.values(m.nodes).some((n) => n.ball === LIGHT_BALL);
    const rc = IS_BETA && Object.values(m.connectors).some((c) => isRigidConn(c.code) && catalog.pieces[c.code]?.origin === "user");
    if ((lc || rc) && !window.confirm(tr("A versão oficial ainda não conhece as ligações super leves nem a RC ajustável: lá as LC aparecem como C e as RC ajustáveis somem. Quando você voltar para a BETA, elas voltam. Ir para a oficial?"))) return;
    window.location.assign(otherChannelUrl());
  };
  return IS_BETA ? (
    <button className="channel-btn beta" onClick={go} title="Você está na BETA: a 2.x em desenvolvimento, com as entregas de cada dia. Clique para voltar à versão oficial.">
      BETA <span className="channel-sub">· ir para a oficial</span>
    </button>
  ) : (
    <button className="channel-btn" onClick={go} title="Abrir a BETA: a 2.x em desenvolvimento, com as entregas de cada dia. A estrutura aberta vai junto.">
      BETA
    </button>
  );
}
