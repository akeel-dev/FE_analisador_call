import "./estilo.css";
import { api } from "./api";
import { el, h, memoria, mensagemDeErro, trocar } from "./ui";

const form = el<HTMLFormElement>("#form");
const botao = el<HTMLButtonElement>("#enviar");
const progresso = el("#progresso");
const resultado = el("#resultado");
const campoAluno = el<HTMLInputElement>("#aluno");
const campoNegocio = el<HTMLInputElement>("#negocio");

campoAluno.value = memoria.ler("aluno");
campoNegocio.value = memoria.ler("negocio");

form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const dados = new FormData(form);
  const transcricao = dados.get("transcricao");
  if (transcricao instanceof File && transcricao.size === 0) dados.delete("transcricao");
  for (const campo of ["negocio", "titulo"]) if (!String(dados.get(campo) ?? "").trim()) dados.delete(campo);

  botao.disabled = true;
  progresso.textContent = "Enviando…";
  try {
    const { id } = await api.enviarCall(dados);
    memoria.gravar("aluno", campoAluno.value.trim());
    memoria.gravar("negocio", campoNegocio.value.trim());
    form.reset();
    campoAluno.value = memoria.ler("aluno");
    campoNegocio.value = memoria.ler("negocio");
    const nome = encodeURIComponent(memoria.ler("aluno"));
    trocar(
      resultado,
      h(
        "div",
        { class: "cartao" },
        h("h2", {}, "Call recebida"),
        h("p", {}, `Número ${id}. Seu mentor vai revisar e você recebe a nota e o feedback na sua página.`),
        h("p", {}, h("a", { href: `/aluno.html?aluno=${nome}` }, "Ver meus resultados")),
      ),
    );
  } catch (erro) {
    trocar(resultado, h("div", { class: "cartao" }, h("p", {}, `Não foi possível enviar: ${mensagemDeErro(erro)}`)));
  } finally {
    botao.disabled = false;
    progresso.textContent = "";
  }
});
