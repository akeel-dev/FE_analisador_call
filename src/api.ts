// Tipos e chamadas da API Python. Todas as rotas ficam em /api (proxy do Vite em desenvolvimento).

export type Gravidade = "baixa" | "media" | "alta";
export type Veredito = "concordo" | "discordo" | "outra_coisa" | "faltou";

export interface Revisao {
  id: number;
  veredito: Veredito;
  mentor: string;
  etapa: string;
  gravidade: Gravidade;
  comentario: string | null;
  esperado: string | null;
  trecho: string;
  inicio_s: number;
  fim_s: number;
  minuto: string;
}

export interface Desvio {
  id: number;
  etapa: string;
  tipo: string;
  gravidade: Gravidade;
  inicio_s: number;
  fim_s: number;
  minuto: string;
  trecho: string;
  problema: string;
  esperado: string;
  confianca: number;
  revisao: Revisao | null;
}

export interface NotaEtapa {
  etapa: string;
  nota: number;
  comentario: string;
}

export interface Avaliacao {
  id: number;
  rubrica_versao: string;
  modelo_llm: string;
  notas_etapas: NotaEtapa[];
  resumo: string | null;
  casos_usados: number[];
  descartados: number;
  desvios: Desvio[];
}

export interface Segmento {
  id: number;
  inicio: number;
  fim: number;
  falante: string;
  texto: string;
}

export type StatusCall = "recebida" | "transcrita" | "avaliada" | "pronta" | "publicada" | "erro";

/** Onde o processamento está. Tempos em segundos desde 1970 (relógio da API). */
export interface Progresso {
  passo: string;
  rotulo: string;
  numero: number;
  total_passos: number;
  fracao_passo: number;
  geral: number;
  passo_iniciado_em: number;
  agora: number;
}

export interface CallResumo {
  progresso: Progresso | null;
  id: number;
  aluno: string;
  titulo: string | null;
  status: StatusCall;
  erro: string | null;
  enviada_em: string;
  duracao_s: number | null;
  holdout: boolean;
  desvios: number;
  revisados: number;
  publicada_em: string | null;
}

export interface CallDetalhe extends CallResumo {
  negocio: string | null;
  video_url: string;
  resumo_url: string | null;
  resumo_aluno_url: string | null;
  mentor: string | null;
  nota_final: number | null;
  feedback_mentor: string | null;
  transcricao: Segmento[];
  modelo_asr: string | null;
  avaliacao: Avaliacao | null;
  faltou: Revisao[];
}

export interface ItemAluno {
  minuto: string;
  inicio_s: number;
  etapa: string;
  gravidade: Gravidade;
  o_que_aconteceu: string | null;
  o_esperado: string | null;
  comentario_mentor: string | null;
}

export interface CallAluno {
  id: number;
  titulo: string | null;
  enviada_em: string;
  publicada: boolean;
  publicada_em?: string;
  mentor?: string;
  nota_final?: number;
  feedback?: string;
  itens?: ItemAluno[];
  video_url?: string | null;
}

export interface ResumoMetricas {
  vp: number;
  fp: number;
  fn: number;
  cobertura: number | null;
  precisao: number | null;
  por_etapa: { etapa: string; vp: number; fp: number; fn: number; cobertura: number | null; precisao: number | null }[];
}

export interface Metricas {
  geral: ResumoMetricas;
  tempo_do_mentor: { call_id: number; minutos_revisao: number; minutos_call: number; fracao_da_call: number }[];
  calls: { total: number; publicadas: number; holdout: number };
}

export interface Saude {
  ok: boolean;
  transcricao: string;
  avaliador: string;
  modelo: string | null;
  orquestracao: string;
}

export class ErroApi extends Error {}

async function pedir<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  const resposta = await fetch(caminho, opcoes);
  if (!resposta.ok) {
    let mensagem = `${resposta.status} ${resposta.statusText}`;
    try {
      const corpo = await resposta.json();
      if (typeof corpo.detail === "string") mensagem = corpo.detail;
      else if (Array.isArray(corpo.detail)) mensagem = corpo.detail.map((d: { msg: string }) => d.msg).join("; ");
    } catch {
      /* resposta sem JSON */
    }
    throw new ErroApi(mensagem);
  }
  if (resposta.status === 204) return undefined as T;
  return (await resposta.json()) as T;
}

function json(metodo: string, corpo: unknown): RequestInit {
  return { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) };
}

export const api = {
  saude: () => pedir<Saude>("/api/saude"),
  rubrica: () => pedir<{ versao: string; etapas: string[]; conteudo: string }>("/api/rubrica"),
  enviarCall: (dados: FormData) => pedir<{ id: number; status: string }>("/api/calls", { method: "POST", body: dados }),
  listarCalls: () => pedir<CallResumo[]>("/api/calls"),
  call: (id: number) => pedir<CallDetalhe>(`/api/calls/${id}`),
  marcarHoldout: (id: number, holdout: boolean) => pedir<CallResumo>(`/api/calls/${id}`, json("PATCH", { holdout })),
  reprocessar: (id: number) => pedir(`/api/calls/${id}/processar`, { method: "POST" }),
  revisar: (
    desvioId: number,
    dados: { mentor: string; veredito: "concordo" | "discordo" | "outra_coisa"; comentario?: string; etapa?: string; gravidade?: Gravidade },
  ) => pedir<Revisao>(`/api/desvios/${desvioId}/revisao`, json("POST", dados)),
  marcarFaltou: (
    callId: number,
    dados: { mentor: string; inicio_s: number; etapa: string; gravidade: Gravidade; comentario: string; esperado?: string },
  ) => pedir<Revisao>(`/api/calls/${callId}/faltou`, json("POST", dados)),
  desfazer: (revisaoId: number) => pedir<void>(`/api/revisoes/${revisaoId}`, { method: "DELETE" }),
  publicar: (callId: number, dados: { mentor: string; nota_final: number; feedback: string }) =>
    pedir(`/api/calls/${callId}/publicar`, json("POST", dados)),
  alunos: () => pedir<string[]>("/api/alunos"),
  callsDoAluno: (nome: string) => pedir<CallAluno[]>(`/api/aluno/${encodeURIComponent(nome)}/calls`),
  metricas: () => pedir<Metricas>("/api/metricas"),
};
