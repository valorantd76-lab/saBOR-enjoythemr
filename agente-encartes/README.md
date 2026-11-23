# Agente de Encartes

Aplicativo desktop para Windows que automatiza a rotina de ofertas de supermercado:
captura → leitura → legenda → **aprovação** → WhatsApp + VR → histórico.

## Baixar e usar

- **`release/Agente-de-Encartes-Portatil-1.0.0.exe`**: execute direto, sem instalar.
- Instalador (com atalhos e desinstalador): gerado pelo workflow
  `.github/workflows/agente-encartes-windows.yml` no Windows (aba *Actions* → artefato).

Ao fechar a janela, o agente **continua rodando na bandeja** (ícone perto do relógio).
Para sair: clique com o botão direito no ícone → *Sair*. Os dados ficam em
`%APPDATA%\Agente de Encartes\dados` (botão *Abrir pasta de dados* em Configurações).

## Funcionalidades

| Módulo | O que faz | Como integra |
|---|---|---|
| **Compre Sem Fila** | Lê nome, preço, preço "de", imagem, EAN e condição promocional das ofertas | Navegador Chromium embutido abre a página pública de ofertas e lê dados estruturados (JSON-LD), as respostas JSON que a página baixa e os cards visíveis. Seletores CSS opcionais. As imagens são baixadas localmente. |
| **Leitura de encartes** | Transforma texto colado (WhatsApp, PDF, planilha) em ofertas editáveis | Leitor local offline (preço "de/por", "2 por R$ X", "leve 3 pague 2", validade) + leitura com IA opcional |
| **Legendas com IA** | Legenda com emojis, preço, validade e chamada para compra | Claude (API oficial da Anthropic). Sem chave, usa um modelo automático, e o app mostra isso em cada oferta. |
| **Central de aprovação** | Cards com imagem, preço e legenda; aprovar, editar ou rejeitar (também em lote) | Nada sai sem aprovação. Ao aprovar, o app gera uma arte 1080×1080 para o post. |
| **WhatsApp** | Envia arte e legenda ao grupo configurado | **API oficial** (WhatsApp Business Cloud API + Groups API) ou **envio assistido** |
| **Cadastro no VR** | Registra as ofertas aprovadas | **Planilha CSV** para importação, ou **endpoint HTTP autorizado** |
| **Histórico** | Registra capturas, importações, legendas, aprovações, envios, cadastros e erros | Filtros por tipo |
| **Agente contínuo** | Ciclo a cada N minutos: captura → legendas → despacho do que foi aprovado | Botão Ativar/Pausar, ícone na bandeja, opção de iniciar com o Windows |

## Limitações reais (nada é simulado)

- **Compre Sem Fila**: não tem API pública para parceiros. A captura lê a página
  pública como um navegador. Use em páginas da sua loja ou com autorização. Se o
  layout mudar, ajuste os seletores CSS na tela *Compre Sem Fila*.
- **WhatsApp**: a API oficial **não acessa grupos criados no celular**. Para envio
  automático a grupo, o grupo precisa ser criado pela sua conta WhatsApp Business
  via Groups API. Pode haver cobrança por mensagem e exigência de modelos aprovados
  fora da janela de 24h. No modo **assistido**, o app copia a arte, abre o WhatsApp com
  a legenda preenchida e só marca "enviado" quando o operador confirma.
  Não usamos automação não oficial do WhatsApp Web, que viola os termos e pode banir o número.
- **VR**: a VR Software não publica API aberta de cadastro de ofertas. O padrão é
  exportar a planilha `ofertas-vr-AAAA-MM-DD.csv` (status **exportado**, nunca
  "cadastrado"). Se a VR ou a sua TI liberar um endpoint, configure URL, cabeçalhos e
  modelo de corpo: o status só vira **cadastrado** quando o endpoint responde 2xx.

## Desenvolvimento

```bash
cd agente-encartes
npm install
npm start            # abre o app (Electron)
npm run server       # só o servidor em http://127.0.0.1:3210 (captura sem navegador)
npm test             # testes do leitor de encartes
npm run dist:win     # gera os executáveis Windows em dist/
```

No Linux, o instalador NSIS precisa do Wine. O executável portátil e o zip não precisam.
O ícone e a versão do .exe são gravados por `build/afterPack.js` (resedit, sem Wine).

Estrutura: `src/main.js` (janela, bandeja, navegador de captura) ·
`src/server/` (API local, agente, parser, IA, WhatsApp, VR, armazenamento JSON) ·
`src/ui/` (interface).
