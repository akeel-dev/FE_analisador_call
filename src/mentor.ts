import "./estilo.css";
import { api, type CallDetalhe, type CallResumo, type Desvio, type Gravidade, type Revisao } from "./api";
import { aviso, dataHora, el, h, memoria, mensagemDeErro, mmss, ROTULO_GRAVIDADE, ROTULO_STATUS, trocar } from "./ui";

const EM_PROCESSAMENTO = new Set(["recebida", "transcrita", "avaliada"]);
const GRAVIDADES: Gravidade[] = ["alta", "media", "baixa"];

const lista = el("#lista");
const detalhe = el("#detalhe");
const campoMentor = el<HTMLInputElement>("#mentor");
const painelMetricas = el("#metricas");

let etapas: string[] = [];
let atual: CallDetalhe | null = null;
let video: HTMLVideoElement | null = null;
let aba: "original" | "resumo" = "original";
let temporizador: number | undefined;
let esperaVideoAluno: number | undefined;

campoMentor.value = memoria.ler("mentor");
campoMentor.addEventListener("change", () => memoria.gravar("mentor", campoMentor.value.trim()));

function mentor(): string | null {
  const nome = campoMentor.value.trim();
  if (!nome) {
    aviso("Preencha seu nome no topo da página antes de revisar.", "erro");
    campoMentor.focus();
    return null;
  }
  memoria.gravar("mentor", nome);
  return nome;
}

async function executar(acao: () => Promise<unknown>, sucesso?: string): Promise<boolean> {
  try {
    await acao();
    if (sucesso) aviso(sucesso);
    return true;
  } catch (erro) {
    aviso(mensagemDeErro(erro), "erro");
    return false;
  }
}

// ------------------------------------------------------------------ lista e métricas

async function carregarLista(): Promise<void> {
  let calls: CallResumo[];
  try {
    calls = await api.listarCalls();
  } catch {
    trocar(lista, h("p", { class: "discreto", style: "padding:1rem" }, "API fora do ar."));
    return;
  }
  if (!calls.length) {
    trocar(lista, h("p", { class: "discreto", style: "padding:1rem" }, "Nenhuma call ainda. ", h("a", { href: "/enviar.html" }, "Enviar uma")));
  } else {
    trocar(
      lista,
      calls.map((c) =>
        h(
          "button",
          { class: `item${atual?.id === c.id ? " ativo" : ""}`, onclick: () => abrir(c.id) },
          h("div", { class: "nome" }, c.aluno),
          h("div", { class: "discreto" }, c.titulo || `Call ${c.id}`, " · ", dataHora(c.enviada_em)),
          h(
            "div",
            { class: "linha", style: "margin-top:0.3rem;gap:0.4rem" },
            h("span", { class: `selo status-${c.status}` }, ROTULO_STATUS[c.status] ?? c.status),
            EM_PROCESSAMENTO.has(c.status) && c.progresso ? h("span", { class: "discreto" }, `${Math.round(c.progresso.geral * 100)}%`) : null,
            c.desvios ? h("span", { class: "discreto" }, `${c.revisados}/${c.desvios} revisados`) : null,
            c.holdout ? h("span", { class: "selo" }, "teste") : null,
          ),
        ),
      ),
    );
  }
  // Também conta a call aberta: o status pode mudar entre a busca do detalhe e a da lista.
  const processando = calls.some((c) => EM_PROCESSAMENTO.has(c.status)) || (atual !== null && EM_PROCESSAMENTO.has(atual.status));
  window.clearTimeout(temporizador);
  if (processando) temporizador = window.setTimeout(atualizarTudo, 2500);
}

async function carregarMetricas(): Promise<void> {
  try {
    const m = await api.metricas();
    const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
    trocar(
      painelMetricas,
      h("span", {}, "Cobertura ", h("strong", {}, pct(m.geral.cobertura))),
      h("span", {}, "Precisão ", h("strong", {}, pct(m.geral.precisao))),
      h("span", {}, h("strong", {}, m.calls.publicadas), " publicadas"),
    );
  } catch {
    trocar(painelMetricas);
  }
}

async function atualizarTudo(): Promise<void> {
  await Promise.all([carregarLista(), carregarMetricas()]);
  if (atual && EM_PROCESSAMENTO.has(atual.status)) await abrir(atual.id);
}

// ------------------------------------------------------------------ detalhe

async function abrir(id: number): Promise<void> {
  try {
    const call = await api.call(id);
    const mesmaCall = atual?.id === id;
    const mudouDeEstado = !mesmaCall || atual?.status !== call.status;
    atual = call;
    history.replaceState(null, "", `?call=${id}`);
    if (mudouDeEstado || !video) {
      aba = "original";
      montarDetalhe();
    } else {
      redesenharRevisao();
    }
    void carregarLista();
  } catch (erro) {
    aviso(mensagemDeErro(erro), "erro");
  }
}

async function recarregarAtual(): Promise<void> {
  if (!atual) return;
  atual = await api.call(atual.id);
  redesenharRevisao();
  void carregarLista();
  void carregarMetricas();
}

function cabecalho(c: CallDetalhe): HTMLElement {
  const holdout = h("input", { type: "checkbox", id: "holdout", checked: c.holdout }) as HTMLInputElement;
  holdout.addEventListener("change", () =>
    executar(() => api.marcarHoldout(c.id, holdout.checked), holdout.checked ? "Call marcada para o conjunto de teste." : "Call removida do conjunto de teste."),
  );
  return h(
    "div",
    { class: "linha", style: "justify-content:space-between;margin-bottom:1rem" },
    h(
      "div",
      {},
      h("h1", {}, c.aluno, c.titulo ? ` · ${c.titulo}` : ""),
      h(
        "div",
        { class: "linha discreto", style: "gap:0.5rem" },
        h("span", { class: `selo status-${c.status}` }, ROTULO_STATUS[c.status] ?? c.status),
        c.duracao_s ? h("span", {}, `${mmss(c.duracao_s)} de call`) : null,
        h("span", {}, `enviada ${dataHora(c.enviada_em)}`),
        c.negocio ? h("span", {}, `vende: ${c.negocio}`) : null,
      ),
    ),
    h(
      "div",
      { class: "linha" },
      h("label", { for: "holdout", class: "linha discreto", style: "margin:0;font-weight:400;gap:0.35rem", title: "Calls do conjunto de teste nunca viram exemplo para a IA; servem para medir se ela melhorou." }, holdout, "Conjunto de teste"),
      !c.publicada_em && !EM_PROCESSAMENTO.has(c.status)
        ? h("button", { onclick: () => reprocessar(c.id), title: "Roda a IA de novo, já com os casos revisados mais recentes. As revisões desta avaliação ficam no histórico." }, "Reavaliar")
        : null,
    ),
  );
}

async function reprocessar(id: number): Promise<void> {
  if (!confirm("Reavaliar a call? As revisões já feitas nesta avaliação continuam na base de casos, mas a lista de desvios será nova.")) return;
  if (await executar(() => api.reprocessar(id), "Reavaliação iniciada.")) await abrir(id);
}

function blocoProgresso(c: CallDetalhe): HTMLElement {
  const p = c.progresso;
  if (!p) return h("p", {}, "Na fila: aguardando o início do processamento…");
  const porcento = Math.round(p.geral * 100);
  const decorrido = p.agora - p.passo_iniciado_em;
  const partes = [`Passo ${p.numero} de ${p.total_passos}`, `${mmss(decorrido)} neste passo`];
  // Só a transcrição avança aos poucos; nos passos do Claude não há como estimar o que falta.
  if (p.passo === "transcricao" && p.fracao_passo >= 0.05) {
    const falta = (decorrido * (1 - p.fracao_passo)) / p.fracao_passo;
    partes.push(`${Math.round(p.fracao_passo * 100)}% do áudio`, `faltam ~${mmss(falta)} na transcrição`);
  }
  return h(
    "div",
    { class: "progresso" },
    h("div", { class: "linha progresso-titulo" }, h("strong", {}, `${p.rotulo}…`), h("span", {}, `${porcento}%`)),
    h("progress", { max: "100", value: String(porcento), "aria-label": "Progresso do processamento" }),
    h("p", { class: "discreto" }, partes.join(" · ")),
  );
}

function montarDetalhe(): void {
  const c = atual;
  if (!c) return;
  video = null;

  if (c.status === "erro") {
    trocar(detalhe, cabecalho(c), h("div", { class: "cartao" }, h("h2", {}, "O processamento falhou"), h("pre", { style: "white-space:pre-wrap" }, c.erro ?? ""), h("button", { class: "primario", onclick: () => reprocessar(c.id) }, "Tentar de novo")));
    return;
  }
  if (EM_PROCESSAMENTO.has(c.status)) {
    trocar(
      detalhe,
      cabecalho(c),
      h("div", { class: "cartao" }, h("h2", {}, "Processando"), blocoProgresso(c), h("p", { class: "discreto" }, "A página atualiza sozinha.")),
    );
    return;
  }

  video = h("video", { controls: true, preload: "metadata", src: c.video_url }) as HTMLVideoElement;
  const botaoOriginal = h("button", { "aria-pressed": "true", onclick: () => trocarAba("original") }, "Call completa");
  const botaoResumo = h("button", { "aria-pressed": "false", onclick: () => trocarAba("resumo"), disabled: !c.resumo_url }, "Resumo da IA");
  const linhaTempo = h("div", { class: "linha-tempo", id: "linha-tempo", "aria-label": "Momentos apontados" });
  const botaoFaltou = h("button", { class: "faltou", id: "botao-faltou", onclick: abrirFormFaltou, disabled: !!c.publicada_em }, "Marcar erro aqui (00:00)");

  video.addEventListener("timeupdate", aoAvancarVideo);
  video.addEventListener("loadedmetadata", desenharMarcas);

  function trocarAba(nova: "original" | "resumo"): void {
    if (!video || !atual || aba === nova) return;
    aba = nova;
    botaoOriginal.setAttribute("aria-pressed", String(nova === "original"));
    botaoResumo.setAttribute("aria-pressed", String(nova === "resumo"));
    video.src = nova === "original" ? atual.video_url : (atual.resumo_url ?? "");
    linhaTempo.hidden = nova !== "original";
    botaoFaltou.hidden = nova !== "original";
  }

  trocar(
    detalhe,
    cabecalho(c),
    h(
      "div",
      { class: "colunas" },
      h(
        "div",
        {},
        h(
          "div",
          { class: "cartao" },
          h("div", { class: "abas" }, botaoOriginal, botaoResumo),
          video,
          linhaTempo,
          h("div", { class: "linha", style: "justify-content:space-between" }, h("span", { class: "discreto" }, "Clique numa marca para ir ao momento."), botaoFaltou),
          h("div", { id: "form-faltou" }),
        ),
        h("div", { class: "cartao" }, h("h2", {}, "Transcrição"), h("p", { class: "discreto" }, c.modelo_asr ? `Modelo: ${c.modelo_asr}` : ""), transcricao(c)),
      ),
      h("div", {}, h("div", { id: "painel-ia" }), h("div", { id: "desvios" }), h("div", { id: "publicar" })),
    ),
  );
  redesenharRevisao();
}

function transcricao(c: CallDetalhe): HTMLElement {
  return h(
    "div",
    { class: "transcricao", id: "transcricao" },
    c.transcricao.map((s) =>
      h(
        "button",
        { class: "fala", "data-inicio": s.inicio, "data-fim": s.fim, onclick: () => irPara(s.inicio, 0) },
        h("span", { class: "t" }, mmss(s.inicio)),
        h("span", { class: "quem" }, s.falante),
        s.texto,
      ),
    ),
  );
}

function irPara(segundo: number, folga = 3): void {
  if (!video) return;
  if (aba !== "original") (detalhe.querySelector<HTMLButtonElement>(".abas button") as HTMLButtonElement).click();
  const destino = Math.max(0, segundo - folga);
  const tocar = () => {
    if (!video) return;
    video.currentTime = destino;
    void video.play().catch(() => undefined);
  };
  if (video.readyState >= 1) tocar();
  else video.addEventListener("loadedmetadata", tocar, { once: true });
}

function aoAvancarVideo(): void {
  if (!video || aba !== "original") return;
  const t = video.currentTime;
  const botao = document.getElementById("botao-faltou");
  if (botao) botao.textContent = `Marcar erro aqui (${mmss(t)})`;
  const cursor = document.getElementById("cursor");
  if (cursor && video.duration) cursor.style.left = `${(t / video.duration) * 100}%`;
  for (const fala of document.querySelectorAll<HTMLElement>("#transcricao .fala")) {
    const dentro = t >= Number(fala.dataset.inicio) && t <= Number(fala.dataset.fim) + 0.5;
    fala.classList.toggle("atual", dentro);
  }
}

function desenharMarcas(): void {
  const linha = document.getElementById("linha-tempo");
  const c = atual;
  if (!linha || !c) return;
  const duracao = video?.duration || c.duracao_s || 1;
  const pos = (s: number) => `${Math.min(100, (s / duracao) * 100)}%`;
  const marcas: HTMLElement[] = [];
  for (const d of c.avaliacao?.desvios ?? []) {
    marcas.push(
      h("button", {
        class: `marca ${d.gravidade}${d.revisao ? " revisado" : ""}`,
        style: `left:${pos(d.inicio_s)}`,
        title: `${d.minuto} · ${d.etapa} · ${d.problema}`,
        "aria-label": `${d.minuto} ${d.etapa}`,
        onclick: () => irPara(d.inicio_s),
      }),
    );
  }
  for (const r of c.faltou) {
    marcas.push(
      h("button", {
        class: "marca faltou",
        style: `left:${pos(r.inicio_s)}`,
        title: `${r.minuto} · ${r.etapa} · marcado pelo mentor`,
        "aria-label": `${r.minuto} ${r.etapa} marcado pelo mentor`,
        onclick: () => irPara(r.inicio_s),
      }),
    );
  }
  trocar(linha, marcas, h("div", { class: "cursor", id: "cursor" }));
}

// ------------------------------------------------------------------ revisão

function redesenharRevisao(): void {
  desenharMarcas();
  desenharPainelIa();
  desenharDesvios();
  desenharPublicar();
}

function desenharPainelIa(): void {
  const alvo = document.getElementById("painel-ia");
  const aval = atual?.avaliacao;
  if (!alvo || !aval) return;
  trocar(
    alvo,
    h(
      "div",
      { class: "cartao" },
      h("h2", {}, "Leitura da IA"),
      aval.resumo ? h("p", {}, aval.resumo) : null,
      aval.notas_etapas.length
        ? h(
            "div",
            { class: "notas" },
            aval.notas_etapas.map((n) => h("div", { class: "nota", title: n.comentario }, h("div", { class: "discreto" }, n.etapa), h("div", { class: "valor" }, n.nota.toFixed(1)))),
          )
        : null,
      h(
        "p",
        { class: "discreto", style: "margin-top:0.6rem" },
        `Rubrica ${aval.rubrica_versao} · ${aval.modelo_llm} · ${aval.casos_usados.length} caso(s) revisado(s) usados como exemplo`,
        aval.descartados ? ` · ${aval.descartados} apontamento(s) descartados por trecho não encontrado` : "",
      ),
    ),
  );
}

function desenharDesvios(): void {
  const alvo = document.getElementById("desvios");
  const c = atual;
  if (!alvo || !c) return;
  const desvios = c.avaliacao?.desvios ?? [];
  const pendentes = desvios.filter((d) => !d.revisao).length;
  trocar(
    alvo,
    h(
      "div",
      { class: "cartao" },
      h("h2", {}, `Apontados pela IA (${desvios.length})`),
      h("p", { class: "discreto" }, pendentes ? `${pendentes} para revisar.` : desvios.length ? "Todos revisados." : "A IA não apontou nenhum desvio. Use “Marcar erro aqui” se algo passou."),
      desvios.map((d) => cartaoDesvio(d, !!c.publicada_em)),
    ),
    c.faltou.length
      ? h("div", { class: "cartao" }, h("h2", {}, `Marcados por mentores (${c.faltou.length})`), c.faltou.map((r) => cartaoFaltou(r, !!c.publicada_em)))
      : null,
  );
}

function rotuloVeredito(r: Revisao, d: Desvio): string {
  switch (r.veredito) {
    case "concordo":
      return `${r.mentor} concordou`;
    case "discordo":
      return `${r.mentor} discordou: não é desvio`;
    case "outra_coisa": {
      const mudancas = [];
      if (r.etapa !== d.etapa) mudancas.push(`etapa ${r.etapa}`);
      if (r.gravidade !== d.gravidade) mudancas.push(`gravidade ${ROTULO_GRAVIDADE[r.gravidade]}`);
      return `${r.mentor} reclassificou${mudancas.length ? `: ${mudancas.join(", ")}` : ""}`;
    }
    default:
      return r.veredito;
  }
}

function seletor(nome: string, opcoes: string[], valor: string, rotulos: Record<string, string> = {}): HTMLSelectElement {
  return h("select", { name: nome, "aria-label": nome }, opcoes.map((o) => h("option", { value: o, selected: o === valor }, rotulos[o] ?? o))) as HTMLSelectElement;
}

function cartaoDesvio(d: Desvio, travado: boolean): HTMLElement {
  const topo = h(
    "div",
    { class: "linha", style: "justify-content:space-between" },
    h("div", { class: "linha", style: "gap:0.5rem" }, h("button", { class: "link", onclick: () => irPara(d.inicio_s) }, d.minuto), h("strong", {}, d.etapa), h("span", { class: `selo ${d.gravidade}` }, ROTULO_GRAVIDADE[d.gravidade])),
    h("span", { class: "discreto", title: "Confiança do modelo" }, `${Math.round(d.confianca * 100)}%`),
  );
  const corpo = [h("p", { class: "trecho" }, `“${d.trecho}”`), h("p", {}, d.problema), h("p", { class: "discreto" }, "Esperado: ", d.esperado)];

  if (d.revisao) {
    const r = d.revisao;
    return h(
      "div",
      { class: `desvio ${d.gravidade} revisado` },
      topo,
      corpo,
      h(
        "div",
        { class: "veredito linha", style: "justify-content:space-between" },
        h("span", {}, rotuloVeredito(r, d), r.comentario ? ` · “${r.comentario}”` : ""),
        travado ? null : h("button", { class: "link", onclick: () => executar(() => api.desfazer(r.id)).then((ok) => { if (ok) void recarregarAtual(); }) }, "Desfazer"),
      ),
    );
  }

  const comentario = h("textarea", { placeholder: "Comentário para o aluno (opcional; obrigatório para discordar)", "aria-label": "Comentário" }) as HTMLTextAreaElement;
  const etapa = seletor("etapa", etapas, d.etapa);
  const gravidade = seletor("gravidade", GRAVIDADES, d.gravidade, ROTULO_GRAVIDADE);
  const reclassificar = h(
    "div",
    { class: "linha", hidden: true, style: "margin-top:0.5rem" },
    h("div", { style: "flex:1" }, etapa),
    h("div", { style: "flex:1" }, gravidade),
    h("button", { class: "outra", onclick: () => enviar("outra_coisa") }, "Salvar"),
  );

  async function enviar(veredito: "concordo" | "discordo" | "outra_coisa"): Promise<void> {
    const nome = mentor();
    if (!nome) return;
    const texto = comentario.value.trim();
    if (veredito === "discordo" && !texto) {
      aviso("Ao discordar, escreva em uma frase por quê: é isso que ensina a IA.", "erro");
      comentario.focus();
      return;
    }
    const dados = {
      mentor: nome,
      veredito,
      comentario: texto || undefined,
      ...(veredito === "outra_coisa" ? { etapa: etapa.value, gravidade: gravidade.value as Gravidade } : {}),
    };
    if (await executar(() => api.revisar(d.id, dados))) await recarregarAtual();
  }

  return h(
    "div",
    { class: `desvio ${d.gravidade}` },
    topo,
    corpo,
    travado
      ? null
      : [
          comentario,
          h(
            "div",
            { class: "acoes" },
            h("button", { class: "ok", onclick: () => enviar("concordo") }, "Concordo"),
            h("button", { class: "nao", onclick: () => enviar("discordo") }, "Discordo"),
            h("button", { class: "outra", onclick: () => { reclassificar.hidden = !reclassificar.hidden; } }, "É outra coisa"),
          ),
          reclassificar,
        ],
  );
}

function cartaoFaltou(r: Revisao, travado: boolean): HTMLElement {
  return h(
    "div",
    { class: "desvio faltou revisado" },
    h(
      "div",
      { class: "linha", style: "justify-content:space-between" },
      h("div", { class: "linha", style: "gap:0.5rem" }, h("button", { class: "link", onclick: () => irPara(r.inicio_s) }, r.minuto), h("strong", {}, r.etapa), h("span", { class: `selo ${r.gravidade}` }, ROTULO_GRAVIDADE[r.gravidade]), h("span", { class: "selo faltou" }, "a IA não viu")),
      travado ? null : h("button", { class: "link", onclick: () => executar(() => api.desfazer(r.id)).then((ok) => { if (ok) void recarregarAtual(); }) }, "Remover"),
    ),
    h("p", { class: "trecho" }, `“${r.trecho}”`),
    h("p", {}, r.comentario ?? ""),
    r.esperado ? h("p", { class: "discreto" }, "Esperado: ", r.esperado) : null,
    h("p", { class: "discreto" }, `Marcado por ${r.mentor}`),
  );
}

function abrirFormFaltou(): void {
  const encontrado = document.getElementById("form-faltou");
  const c = atual;
  if (!encontrado || !video || !c) return;
  const alvo: HTMLElement = encontrado;
  video.pause();
  const instante = video.currentTime;
  const etapa = seletor("etapa", etapas, etapas[0] ?? "");
  const gravidade = seletor("gravidade", GRAVIDADES, "media", ROTULO_GRAVIDADE);
  const comentario = h("textarea", { placeholder: "O que o aluno fez de errado (uma frase)", required: true }) as HTMLTextAreaElement;
  const esperado = h("textarea", { placeholder: "O que deveria ter feito (opcional)" }) as HTMLTextAreaElement;

  async function salvar(): Promise<void> {
    const nome = mentor();
    if (!nome || !c) return;
    if (comentario.value.trim().length < 3) {
      aviso("Descreva o erro em uma frase.", "erro");
      comentario.focus();
      return;
    }
    const ok = await executar(
      () =>
        api.marcarFaltou(c.id, {
          mentor: nome,
          inicio_s: instante,
          etapa: etapa.value,
          gravidade: gravidade.value as Gravidade,
          comentario: comentario.value.trim(),
          esperado: esperado.value.trim() || undefined,
        }),
      "Erro marcado. Ele vai servir de exemplo nas próximas avaliações.",
    );
    if (ok) {
      trocar(alvo);
      await recarregarAtual();
    }
  }

  trocar(
    alvo,
    h(
      "div",
      { class: "desvio faltou", style: "margin-top:0.75rem" },
      h("h3", {}, `Erro que a IA não viu, em ${mmss(instante)}`),
      h("div", { class: "linha" }, h("div", { style: "flex:1" }, h("label", {}, "Etapa"), etapa), h("div", { style: "flex:1" }, h("label", {}, "Gravidade"), gravidade)),
      h("label", {}, "O que aconteceu"),
      comentario,
      h("label", {}, "O esperado"),
      esperado,
      h("div", { class: "acoes" }, h("button", { class: "faltou", onclick: salvar }, "Salvar"), h("button", { onclick: () => trocar(alvo) }, "Cancelar")),
    ),
  );
  comentario.focus();
}

function desenharPublicar(): void {
  const alvo = document.getElementById("publicar");
  const c = atual;
  if (!alvo || !c) return;

  if (c.publicada_em) {
    trocar(
      alvo,
      h(
        "div",
        { class: "cartao" },
        h("h2", {}, "Publicado para o aluno"),
        h("p", {}, `Nota ${c.nota_final?.toFixed(1)} · por ${c.mentor} · ${dataHora(c.publicada_em)}`),
        h("p", {}, c.feedback_mentor ?? ""),
        h(
          "p",
          {},
          h("a", { href: `/aluno.html?aluno=${encodeURIComponent(c.aluno)}` }, "Ver como o aluno vê"),
          c.resumo_aluno_url ? [" · ", h("a", { href: c.resumo_aluno_url, target: "_blank" }, "vídeo do aluno")] : h("span", { class: "discreto" }, " · vídeo do aluno sendo gerado…"),
        ),
      ),
    );
    window.clearTimeout(esperaVideoAluno);
    if (!c.resumo_aluno_url) {
      esperaVideoAluno = window.setTimeout(() => {
        if (atual?.id === c.id) void recarregarAtual();
      }, 3000);
    }
    return;
  }

  const desvios = c.avaliacao?.desvios ?? [];
  const pendentes = desvios.filter((d) => !d.revisao).length;
  const notas = c.avaliacao?.notas_etapas ?? [];
  const sugestao = notas.length ? Math.round((notas.reduce((s, n) => s + n.nota, 0) / notas.length) * 2) / 2 : 7;
  const nota = h("input", { type: "number", min: 0, max: 10, step: 0.5, value: sugestao, style: "width:90px" }) as HTMLInputElement;
  const feedback = h("textarea", { placeholder: "Feedback geral para o aluno", style: "min-height:5rem" }) as HTMLTextAreaElement;

  async function publicar(): Promise<void> {
    const nome = mentor();
    if (!nome || !c) return;
    const valor = Number(nota.value);
    if (Number.isNaN(valor) || valor < 0 || valor > 10) {
      aviso("A nota vai de 0 a 10.", "erro");
      return;
    }
    if (feedback.value.trim().length < 3) {
      aviso("Escreva o feedback para o aluno.", "erro");
      feedback.focus();
      return;
    }
    if (await executar(() => api.publicar(c.id, { mentor: nome, nota_final: valor, feedback: feedback.value.trim() }), "Publicado. O aluno já vê a nota e o feedback.")) {
      await abrir(c.id);
    }
  }

  trocar(
    alvo,
    h(
      "div",
      { class: "cartao" },
      h("h2", {}, "Feedback para o aluno"),
      pendentes ? h("p", { class: "discreto" }, `Revise os ${pendentes} desvio(s) pendentes para liberar a publicação.`) : h("p", { class: "discreto" }, "O aluno vê só o que você confirmou ou marcou, sem a leitura da IA."),
      h("label", {}, "Nota final (0 a 10)"),
      h("div", { class: "linha" }, nota, notas.length ? h("span", { class: "discreto" }, `sugestão pela média das etapas: ${sugestao.toFixed(1)}`) : null),
      h("label", {}, "Feedback"),
      feedback,
      h("div", { style: "margin-top:0.75rem" }, h("button", { class: "primario", onclick: publicar, disabled: pendentes > 0 }, "Publicar para o aluno")),
    ),
  );
}

// ------------------------------------------------------------------ início

async function iniciar(): Promise<void> {
  try {
    etapas = (await api.rubrica()).etapas;
  } catch (erro) {
    aviso(`Não foi possível ler a rubrica: ${mensagemDeErro(erro)}`, "erro");
  }
  await Promise.all([carregarLista(), carregarMetricas()]);
  const id = Number(new URLSearchParams(location.search).get("call"));
  if (id) await abrir(id);
}

void iniciar();
