import "./estilo.css";
import { api, type CallAluno } from "./api";
import { dataHora, el, h, memoria, mensagemDeErro, ROTULO_GRAVIDADE, trocar } from "./ui";

const seletor = el<HTMLSelectElement>("#aluno");
const alvo = el("#calls");
let temporizador: number | undefined;

function cartaoCall(c: CallAluno): HTMLElement {
  const titulo = c.titulo || `Call ${c.id}`;
  if (!c.publicada) {
    return h(
      "div",
      { class: "cartao" },
      h("h2", {}, titulo),
      h("p", { class: "discreto" }, `Enviada ${dataHora(c.enviada_em)} · em análise pelo mentor`),
    );
  }
  const itens = c.itens ?? [];
  return h(
    "div",
    { class: "cartao" },
    h(
      "div",
      { class: "linha", style: "justify-content:space-between;align-items:flex-start" },
      h("div", {}, h("h2", {}, titulo), h("p", { class: "discreto" }, `Feedback de ${c.mentor} · ${dataHora(c.publicada_em)}`)),
      h("div", { style: "text-align:right" }, h("div", { class: "nota-grande" }, (c.nota_final ?? 0).toFixed(1)), h("div", { class: "discreto" }, "de 10")),
    ),
    h("p", {}, c.feedback ?? ""),
    c.video_url
      ? h("video", { controls: true, preload: "metadata", src: c.video_url, style: "margin:0.75rem 0" })
      : h("p", { class: "discreto" }, "O vídeo com os seus trechos está sendo gerado…"),
    h("h3", { style: "margin-top:1rem" }, itens.length ? `Pontos para trabalhar (${itens.length})` : "Nenhum ponto fora do framework nesta call."),
    itens.map((i) =>
      h(
        "div",
        { class: "item-aluno" },
        h("div", { class: "linha", style: "gap:0.5rem" }, h("strong", {}, i.minuto), h("span", {}, i.etapa), h("span", { class: `selo ${i.gravidade}` }, ROTULO_GRAVIDADE[i.gravidade])),
        i.o_que_aconteceu ? h("p", { style: "margin-top:0.35rem" }, i.o_que_aconteceu) : null,
        i.o_esperado ? h("p", { class: "discreto" }, "O esperado: ", i.o_esperado) : null,
        i.comentario_mentor ? h("p", {}, h("em", {}, `${c.mentor}: `), i.comentario_mentor) : null,
      ),
    ),
  );
}

async function mostrar(nome: string): Promise<void> {
  window.clearTimeout(temporizador);
  if (!nome) {
    trocar(alvo);
    return;
  }
  memoria.gravar("aluno", nome);
  history.replaceState(null, "", `?aluno=${encodeURIComponent(nome)}`);
  try {
    const calls = await api.callsDoAluno(nome);
    trocar(alvo, calls.length ? calls.map(cartaoCall) : h("p", { class: "discreto" }, "Nenhuma call enviada ainda."));
    // Atualiza sozinho enquanto houver call em análise ou vídeo sendo gerado
    if (calls.some((c) => !c.publicada || !c.video_url)) temporizador = window.setTimeout(() => mostrar(nome), 5000);
  } catch (erro) {
    trocar(alvo, h("p", { class: "discreto" }, mensagemDeErro(erro)));
  }
}

async function iniciar(): Promise<void> {
  let nomes: string[] = [];
  try {
    nomes = await api.alunos();
  } catch (erro) {
    trocar(alvo, h("p", { class: "discreto" }, `API fora do ar: ${mensagemDeErro(erro)}`));
    return;
  }
  const pedido = new URLSearchParams(location.search).get("aluno") || memoria.ler("aluno");
  trocar(
    seletor,
    h("option", { value: "" }, nomes.length ? "Escolha…" : "Nenhum aluno ainda"),
    nomes.map((n) => h("option", { value: n, selected: n === pedido }, n)),
  );
  seletor.addEventListener("change", () => mostrar(seletor.value));
  if (pedido && nomes.includes(pedido)) await mostrar(pedido);
}

void iniciar();
