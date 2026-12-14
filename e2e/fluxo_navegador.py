"""Fluxo completo no navegador: aluno envia -> mentor revisa e publica -> aluno vê.

Pré-requisitos: API e páginas rodando (ver README), e  pip install playwright && playwright install chromium
Uso:  python e2e/fluxo_navegador.py        (prints em e2e/prints/)
Variáveis opcionais: BASE (padrão http://localhost:5173), CHROME (caminho de um Chrome já instalado)
"""

import os
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("BASE", "http://localhost:5173")
AMOSTRAS = Path(__file__).resolve().parents[1] / "amostras"
SAIDA = Path(__file__).resolve().parent / "prints"
SAIDA.mkdir(parents=True, exist_ok=True)

erros_console: list[str] = []

with sync_playwright() as p:
    navegador = p.chromium.launch(executable_path=os.getenv("CHROME") or None, args=["--autoplay-policy=no-user-gesture-required"])
    pagina = navegador.new_page(viewport={"width": 1440, "height": 1000})
    pagina.on("console", lambda m: m.type == "error" and erros_console.append(m.text))
    pagina.on("pageerror", lambda e: erros_console.append(str(e)))

    # 1) Aluno envia
    pagina.goto(f"{BASE}/enviar.html")
    pagina.fill("#aluno", "Marina Souza")
    pagina.fill("#negocio", "Software de agenda para clínicas de estética")
    pagina.fill("#titulo", "Carlos, Clínica Bella")
    pagina.set_input_files("#video", str(AMOSTRAS / "call-exemplo.mp4"))
    pagina.click("summary")
    pagina.set_input_files("#transcricao", str(AMOSTRAS / "call-exemplo.transcricao.json"))
    pagina.screenshot(path=SAIDA / "1_enviar.png", full_page=True)
    pagina.click("#enviar")
    expect(pagina.get_by_text("Call recebida")).to_be_visible(timeout=20000)

    # 2) Mentor abre a call e espera o processamento
    pagina.goto(f"{BASE}/mentor.html")
    pagina.fill("#mentor", "Ana Mentora")
    pagina.locator("#mentor").dispatch_event("change")
    pagina.locator(".lista button.item").first.click()
    expect(pagina.get_by_text("Apontados pela IA")).to_be_visible(timeout=120000)
    pagina.wait_for_function("document.querySelector('video') && document.querySelector('video').readyState >= 1", timeout=20000)
    time.sleep(0.5)
    pagina.screenshot(path=SAIDA / "2_mentor_avaliada.png", full_page=True)

    def cartao(etapa: str):
        return pagina.locator(".desvio").filter(has=pagina.locator("strong", has_text=etapa)).first

    # 3) Revisão
    cartao("Descoberta").get_by_role("button", name="Concordo").click()
    expect(cartao("Descoberta").locator(".veredito")).to_be_visible()

    c = cartao("Objeções")
    c.locator("textarea").fill("Desconto cedo, mas pelo menos ela ouviu a objeção até o fim.")
    c.get_by_role("button", name="É outra coisa").click()
    c.locator("select[name=gravidade]").select_option("media")
    c.get_by_role("button", name="Salvar").click()
    expect(cartao("Objeções").locator(".veredito")).to_contain_text("reclassificou")

    c = cartao("Fechamento")
    c.locator("textarea").fill("O cliente citou a sócia: era a hora de marcar a reunião com as duas.")
    c.get_by_role("button", name="Concordo").click()
    expect(cartao("Fechamento").locator(".veredito")).to_be_visible()

    # Erro que a IA não viu: posiciona o vídeo em 0:30 e marca
    pagina.evaluate("document.querySelector('video').currentTime = 30")
    time.sleep(0.6)
    pagina.locator("#botao-faltou").click()
    form = pagina.locator("#form-faltou")
    form.locator("select[name=etapa]").select_option("Descoberta")
    form.locator("textarea").nth(0).fill("Não perguntou quanto a confusão na agenda custa para a clínica.")
    form.locator("textarea").nth(1).fill("Perguntar o impacto: quantos horários se perdem por mês e quanto isso custa.")
    form.get_by_role("button", name="Salvar").click()
    expect(pagina.get_by_text("Marcados por mentores (1)")).to_be_visible()
    pagina.screenshot(path=SAIDA / "3_mentor_revisada.png", full_page=True)

    # 4) Publicar
    pagina.locator("#publicar input[type=number]").fill("6.5")
    pagina.locator("#publicar textarea").fill(
        "Abertura muito boa, com pauta combinada. O ponto principal agora é a descoberta: "
        "faça pelo menos três perguntas e pergunte o impacto antes de apresentar o produto."
    )
    pagina.get_by_role("button", name="Publicar para o aluno").click()
    expect(pagina.get_by_text("Publicado para o aluno")).to_be_visible(timeout=20000)
    expect(pagina.get_by_role("link", name="vídeo do aluno")).to_be_visible(timeout=180000)
    pagina.screenshot(path=SAIDA / "4_mentor_publicada.png", full_page=True)

    # 5) Aluno vê o resultado
    pagina.goto(f"{BASE}/aluno.html?aluno=Marina%20Souza")
    expect(pagina.locator(".nota-grande").first).to_have_text("6.5", timeout=20000)
    pagina.wait_for_function("document.querySelector('video') && document.querySelector('video').readyState >= 1", timeout=30000)
    pagina.screenshot(path=SAIDA / "5_aluno.png", full_page=True)

    navegador.close()

print("ERROS NO CONSOLE:", erros_console or "nenhum")
sys.exit(1 if erros_console else 0)
