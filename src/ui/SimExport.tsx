// Janela "Exportar ensaio" (3.1.1, plano §10.9, regra M17): escolhe o vídeo, roda o ensaio de novo num motor próprio,
// desenha as duas vistas fora da tela quadro a quadro e baixa o MP4 e o resumo em PDF.
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { advance, type RootState } from "@react-three/fiber";
import { ballAt } from "../core/sim/table";
import { gfToN, nToGf, SIDES, type Side } from "../core/sim/setup";
import { femLive } from "../render/SimDeformed";
import { live, redrawAll, SimCanvas, useTableRun } from "../render/SimScene";
import { AxialInput } from "./AxialScale";
import { axialLimits } from "./simScale";
import { createFem, type Fem } from "./femClient";
import { fileNameOf } from "./files";
import { tr } from "./i18n";
import { Cancelled, computeTake, MAX_VIDEO_S, videoSeconds, type Shot, type Take } from "./simExportRun";
import { drawVideoFrame, summaryPdf, themeColors } from "./simExportDraw";
import { canVideo, openVideo, type VideoOut } from "./simExportVideo";
import { Field, SIDE_NAME } from "./SimolarView";
import { useSim } from "./simStore";
import { useApp, workingModel } from "./store";

type View = "iso" | "plan" | Side;
const VIEW_NAME: Record<View, string> = { iso: "Isométrica", plan: "Planta superior", ...SIDE_NAME };
const viewTitle = (v: View) => (v === "iso" || v === "plan" ? tr(VIEW_NAME[v]) : `${tr("Elevação")} ${tr(SIDE_NAME[v])}`);

/** Deixa o navegador respirar (progresso, Cancelar) sem depender de quadros da tela: segue com a aba escondida. */
const breathe = () =>
  new Promise<void>((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => (c.port1.close(), ok());
    c.port2.postMessage(0);
  });

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function Pick<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <select value={value} aria-label={label} onChange={(e) => onChange(options[e.target.selectedIndex][0])}>
      {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select>
  );
}

export function SimExport({ onClose }: { onClose: () => void }) {
  const tool = useSim((s) => s.tool) ?? "forca";
  const setup = useSim((s) => s.setup);
  const run = useTableRun();
  const model = useApp((s) => workingModel(s));
  const name = useApp((s) => s.name);
  const dyn = tool === "mesa" || tool === "vibracao";
  const [video, setVideo] = useState(canVideo());
  const [pdf, setPdf] = useState(true);
  const [height, setHeight] = useState<720 | 1080>(1080);
  const [fps, setFps] = useState<30 | 60>(30);
  const [speed, setSpeed] = useState(useSim.getState().speed);
  const [exag, setExag] = useState(useSim.getState().exag);
  const [seconds, setSeconds] = useState(6);
  // cores: se a pessoa mudou as pontas na tela, o vídeo começa com elas
  const screen = useSim.getState();
  const [colors, setColors] = useState<"auto" | "fixa" | "sinal" | "sem">(screen.axialSign ? "sinal" : screen.axialLim.some((v) => v !== null) ? "fixa" : "auto");
  const [lim, setLim] = useState<[number, number]>(() => axialLimits(screen.axialLim, screen.res?.axialMax || gfToN(100)));
  const [left, setLeft] = useState<View>("plan");
  const [right, setRight] = useState<View>(useSim.getState().side);
  const [job, setJob] = useState<{ label: string; done: number; total: number } | null>(null);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const roots = useRef<(RootState | null)[]>([]);
  const stop = useRef(false);
  const engine = useRef<Fem | null>(null);

  const W = (height * 16) / 9;
  const viewH = height * 0.7;
  // modo 2D: uma vista só, a elevação, na largura toda (T7)
  const flat = model.flat !== undefined;
  const shown: View[] = flat ? ["iso"] : [left, right];
  const opts = { fps, speed: dyn ? speed : 1, exag, seconds, axialLim: (colors === "fixa" ? lim : [null, null]) as [number | null, number | null], axialHidden: colors === "sem", axialSign: colors === "sinal" || (colors === "sem" && screen.axialSign) };
  const length = videoSeconds(tool, setup, run, opts);
  const tooLong = length > MAX_VIDEO_S;

  const cancel = useCallback(() => {
    stop.current = true;
    engine.current?.close();
  }, []);
  // sair no meio (ou fechar o Simolar) para tudo
  useEffect(() => cancel, [cancel]);
  const busy = !!job;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // as teclas do ambiente (Espaço, Delete, Esc) não chegam nele com a janela aberta
      e.stopImmediatePropagation();
      if (e.key === "Escape") busy ? cancel() : onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [busy, cancel, onClose]);

  /** Põe um quadro nas cenas e desenha as duas vistas agora. */
  const render = (take: Take, shot: Shot, i: number) => {
    const e = shot.exag ?? take.exag;
    const b = shot.frame.base;
    femLive.frame = shot.frame;
    femLive.exag = e;
    femLive.lim = take.axial.lim;
    femLive.sign = take.axial.sign;
    femLive.rev++;
    live.base.set(b[0] * e, b[1] * e, b[2] * e);
    if (take.tool === "mesa") live.ball = new THREE.Vector3(...ballAt(take.run, shot.x, (b[0] * take.run.push[0] + b[2] * take.run.push[2]) * e));
    for (const r of roots.current) if (r) advance(i / fps, true, r);
  };

  const go = async () => {
    if (shown.some((_, i) => !roots.current[i])) return;
    stop.current = false;
    setNote(null);
    // o que a tela mostrava volta no fim
    const before = { frame: femLive.frame, exag: femLive.exag, lim: femLive.lim, sign: femLive.sign, base: live.base.clone(), ball: live.ball?.clone() ?? null };
    const fem = (engine.current = createFem());
    let out: VideoOut | null = null;
    const check = () => {
      if (stop.current) throw new Cancelled();
    };
    try {
      setJob({ label: "Calculando o ensaio", done: 0, total: 1 });
      const take = await computeTake(fem, model, tool, setup, run, opts, (done, total) => setJob({ label: "Calculando o ensaio", done, total }), () => stop.current);
      check();
      await document.fonts.ready;
      const file = fileNameOf(name).replace(/\.mola$/, "");
      const stem = `${file} - ensaio ${{ mesa: "mesa", vibracao: "vibracao", vento: "vento" }[take.tool as string] ?? "carga"}`;
      const canvases = roots.current.map((r) => r!.gl.domElement);
      const names = flat ? [tr("Elevação")] : shown.map(viewTitle);
      let kind = "avc";
      if (video) {
        out = await openVideo(W, height, fps);
        kind = out.kind;
        const c = document.createElement("canvas");
        c.width = W;
        c.height = height;
        const g = c.getContext("2d", { alpha: false })!;
        const colors = themeColors();
        const total = take.shots.length;
        for (let i = 0; i < total; i++) {
          render(take, take.shots[i], i);
          drawVideoFrame(g, W, height, viewH, canvases.map((canvas, k) => ({ canvas, name: names[k] })), take, take.shots[i], model, name, opts.speed, colors);
          await out.add(c);
          if (i % 4 === 0) setJob({ label: "Gravando o vídeo", done: i, total });
          await breathe();
          check();
        }
        save(await out.finish(), `${stem}.mp4`);
        out = null;
      }
      if (pdf) {
        setJob({ label: "Fazendo o PDF", done: 1, total: 1 });
        render(take, take.shots[take.critical], 0);
        const views = canvases.map((canvas, k) => {
          const c = document.createElement("canvas");
          c.width = canvas.width;
          c.height = canvas.height;
          c.getContext("2d")!.drawImage(canvas, 0, 0);
          return { url: c.toDataURL("image/jpeg", 0.92), name: names[k], ratio: canvas.width / canvas.height };
        });
        save(await summaryPdf(take, model, name, views), `${stem}.pdf`);
      }
      setNote({ bad: false, text: kind === "vp9" ? "Pronto. Este navegador não grava H.264: se o vídeo não abrir, exporte pelo Chrome ou Edge." : "Pronto: os arquivos foram para os downloads." });
    } catch (err) {
      if (!stop.current) setNote({ bad: true, text: (err as Error).message });
    } finally {
      out?.close();
      fem.close();
      engine.current = null;
      femLive.frame = before.frame;
      femLive.exag = before.exag;
      femLive.lim = before.lim;
      femLive.sign = before.sign;
      femLive.rev++;
      live.base.copy(before.base);
      live.ball = before.ball;
      redrawAll();
      setJob(null);
    }
  };

  const views: [View, string][] = [["plan", VIEW_NAME.plan], ["iso", VIEW_NAME.iso], ...SIDES.map((s): [View, string] => [s, `Elevação ${SIDE_NAME[s]}`])];
  return (
    <div className="simx-back" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      {/* as vistas do vídeo, no tamanho dele, fora da tela */}
      <div className="simx-stage" aria-hidden>
        {shown.map((v, i) => (
          <div key={`${i}-${v}-${height}`} style={{ width: W / shown.length, height: viewH }}>
            <SimCanvas view={v} capture={(s) => (roots.current[i] = s)} />
          </div>
        ))}
      </div>
      <div className="simx simv-card" role="dialog" aria-label="Exportar ensaio">
        <p className="simv-title">Exportar ensaio</p>
        <fieldset disabled={busy}>
          <Field label="Arquivos">
            <span className="simx-row">
              <label title={canVideo() ? undefined : "Este navegador não grava vídeo: use o Chrome ou o Edge"}><input type="checkbox" checked={video} disabled={!canVideo()} onChange={(e) => setVideo(e.target.checked)} /> Vídeo</label>
              <label><input type="checkbox" checked={pdf} onChange={(e) => setPdf(e.target.checked)} /> Resumo em PDF</label>
            </span>
          </Field>
          {!flat && <Field label="Vistas">
            <span className="simx-row">
              <Pick label="Vista da esquerda" value={left} options={views} onChange={setLeft} />
              <Pick label="Vista da direita" value={right} options={views} onChange={setRight} />
            </span>
          </Field>}
          <Field label="Qualidade">
            <span className="simx-row">
              <Pick label="Resolução" value={height} options={[[1080, "1080p"], [720, "720p"]]} onChange={setHeight} />
              <Pick label="Quadros por segundo" value={fps} options={[[30, "30 qps"], [60, "60 qps"]]} onChange={setFps} />
            </span>
          </Field>
          {dyn && (
            <Field label="Velocidade">
              <Pick label="Velocidade do vídeo" value={speed} options={[[1, "1× real"], [0.5, "½×"], [0.25, "¼× lenta"], [0.125, "⅛× lenta"]]} onChange={setSpeed} />
            </Field>
          )}
          <Field label="Escala">
            <Pick label="Escala da deformada" value={exag} options={[[0, "Automática"], [1, "1× real"], [5, "5×"], [20, "20×"], [100, "100×"]]} onChange={setExag} />
          </Field>
          <Field label="Cores">
            <span className="simx-row">
              <Pick label="Escala de cores" value={colors} options={[["auto", "Pela maior força"], ["fixa", "Definir valores"], ["sinal", "Só compressão ou tração"], ["sem", "Sem a barra"]]} onChange={setColors} />
            </span>
          </Field>
          {colors === "fixa" && (
            <Field label="">
              <span className="simx-row">
                <label className="simx-lim">Compressão <AxialInput g={nToGf(lim[0])} manual label="Compressão no vídeo (g)" onChange={(g) => g && setLim([gfToN(g), lim[1]])} /> g</label>
                <label className="simx-lim">Tração <AxialInput g={nToGf(lim[1])} manual label="Tração no vídeo (g)" onChange={(g) => g && setLim([lim[0], gfToN(g)])} /> g</label>
              </span>
            </Field>
          )}
          {tool === "vibracao" && setup.shake.mode === "seno" && (
            <Field label="Duração">
              <Pick label="Duração do ensaio" value={seconds} options={[[3, "3 s"], [6, "6 s"], [10, "10 s"], [20, "20 s"]]} onChange={setSeconds} />
            </Field>
          )}
        </fieldset>
        {job ? (
          <div className="simx-job" role="status">
            <progress value={job.done} max={job.total} />
            <span>{job.label}</span>
            <b>{`${Math.round((100 * job.done) / Math.max(1, job.total))} %`}</b>
          </div>
        ) : note ? (
          <p className={note.bad ? "simv-broke" : "simv-muted"} role="status">{note.text}</p>
        ) : (
          <p className={tooLong ? "simv-warn" : "simv-note"}>{tooLong ? `Vídeo de ${Math.round(length)} s: o máximo é ${MAX_VIDEO_S} s. Aumente a velocidade.` : video ? `Vídeo de até ${Math.ceil(length)} s` : ""}</p>
        )}
        <div className="simv-row">
          <button onClick={busy ? cancel : onClose}>{busy ? "Cancelar" : "Fechar"}</button>
          <button className="on" disabled={busy || tooLong || (!video && !pdf)} onClick={() => void go()}>Exportar</button>
        </div>
      </div>
    </div>
  );
}
