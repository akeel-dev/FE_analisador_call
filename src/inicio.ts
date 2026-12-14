import "./estilo.css";
import { api } from "./api";
import { el } from "./ui";

const estado = el("#estado");
api
  .saude()
  .then((s) => {
    const avaliador = s.avaliador === "openrouter" ? `OpenRouter (${s.modelo})` : "regras de demonstração (sem LLM)";
    estado.textContent = `API no ar · transcrição: ${s.transcricao} · avaliação: ${avaliador} · orquestração: ${s.orquestracao}`;
  })
  .catch(() => {
    estado.textContent = "A API não respondeu. Suba com: cd api && uvicorn app.main:app --reload --port 8000";
  });
