// Utilidades de interface. O DOM é montado com h() (sem innerHTML), para que texto vindo da
// transcrição ou de comentários nunca seja interpretado como HTML.

type Filho = Node | string | number | null | undefined | false;
type Atributos = Record<string, string | number | boolean | EventListener | null | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  atributos: Atributos = {},
  ...filhos: (Filho | Filho[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [chave, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (chave.startsWith("on") && typeof valor === "function") {
      el.addEventListener(chave.slice(2).toLowerCase(), valor);
    } else if (chave === "class") {
      el.className = String(valor);
    } else if (valor === true) {
      el.setAttribute(chave, "");
    } else {
      el.setAttribute(chave, String(valor));
    }
  }
  for (const filho of filhos.flat()) {
    if (filho === null || filho === undefined || filho === false) continue;
    el.append(typeof filho === "number" ? String(filho) : filho);
  }
  return el;
}

export function trocar(alvo: Element, ...filhos: (Filho | Filho[])[]): void {
  alvo.replaceChildren();
  for (const filho of filhos.flat()) {
    if (filho === null || filho === undefined || filho === false) continue;
    alvo.append(typeof filho === "number" ? String(filho) : filho);
  }
}

export function el<T extends HTMLElement = HTMLElement>(seletor: string): T {
  const achado = document.querySelector<T>(seletor);
  if (!achado) throw new Error(`Elemento não encontrado: ${seletor}`);
  return achado;
}

export function mmss(segundos: number): string {
  const total = Math.max(0, Math.round(segundos));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const dois = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dois(m)}:${dois(s)}` : `${dois(m)}:${dois(s)}`;
}

export function dataHora(iso: string | null | undefined): string {
  if (!iso) return "";
  // A API grava em UTC; datas sem fuso vindas do SQLite também são UTC.
  const data = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  return data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export const ROTULO_GRAVIDADE: Record<string, string> = { baixa: "baixa", media: "média", alta: "alta" };

export const ROTULO_STATUS: Record<string, string> = {
  recebida: "Recebida",
  transcrita: "Transcrita",
  avaliada: "Avaliada",
  pronta: "Pronta para revisão",
  publicada: "Publicada",
  erro: "Erro",
};

export function aviso(mensagem: string, tipo: "ok" | "erro" = "ok"): void {
  const caixa = h("div", { class: `aviso aviso-${tipo}`, role: "status" }, mensagem);
  document.body.append(caixa);
  setTimeout(() => caixa.remove(), tipo === "erro" ? 6000 : 3000);
}

// localStorage pode não existir (modo privado, contexto embutido): falha em silêncio.
export const memoria = {
  ler(chave: string): string {
    try {
      return localStorage.getItem(chave) ?? "";
    } catch {
      return "";
    }
  },
  gravar(chave: string, valor: string): void {
    try {
      localStorage.setItem(chave, valor);
    } catch {
      /* sem armazenamento: o valor vale só nesta aba */
    }
  },
};

export function mensagemDeErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}
