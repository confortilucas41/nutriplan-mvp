# NutriPlan MVP

Sistema web (HTML, CSS e JavaScript puros) que gera um plano alimentar semanal com apoio de IA. O usuário pode **falar** suas restrições, enviar uma **foto** dos alimentos que tem em casa e receber um cardápio de 7 dias com lista de compras.

## IS Canvas (evolução)

| Elemento | Antes | MVP |
|---|---|---|
| Proposição de valor | Cardápio semanal em minutos | + entrada por voz e foto, com revisão humana obrigatória |
| Público | Nutricionistas autônomos e pacientes adultos | Mantido; o sistema recusa menores de 18 anos |
| Entradas | Idade, peso, altura, restrições, orçamento, objetivo | + áudio (voz) e foto dos alimentos |
| Saídas | Cardápio, calorias, lista de compras, PDF | + transcrição, alimentos identificados, plano com aviso de IA |
| IA | 1 LLM via API | 3 serviços de tipos diferentes (abaixo) |
| Riscos | Não mapeados | Privacidade, vieses, alucinação e supervisão humana (abaixo) |

## Serviços de IA (provedor Groq, uma única chave)

| # | Tipo | Modelo | Onde é usado | Chamada |
|---|---|---|---|---|
| 1 | Áudio (transcrição) | `whisper-large-v3-turbo` | Seção 2: transforma a fala em texto | `POST /audio/transcriptions` |
| 2 | Visão computacional | `meta-llama/llama-4-scout-17b-16e-instruct` | Seção 3: lista os alimentos da foto | `POST /chat/completions` com imagem |
| 3 | LLM de texto | `llama-3.3-70b-versatile` | Seção 4: gera o cardápio | `POST /chat/completions` |

Fluxo: voz vira texto (campo editável) → foto vira lista de alimentos (campo editável) → o LLM recebe dados + restrições + alimentos e gera o plano. Cada serviço tem tratamento próprio de erro (chave inválida, limite excedido, arquivo grande, sem conexão, microfone negado). Os nomes dos modelos ficam no topo de `script.js` caso o provedor os altere.

## Cuidados éticos

| Risco | Controle no produto |
|---|---|
| Privacidade e dados sensíveis | Bloqueio de CPF, e-mail e telefone antes do envio; confirmação ao citar condições de saúde; avisos para não falar dados pessoais nem enviar fotos com pessoas; chave só na memória da página, sem armazenamento |
| Vieses | Resultados de voz e foto ficam em campos editáveis; o usuário corrige restrições e alimentos; o cardápio pode não refletir cultura e orçamento locais |
| Alucinação e erros | Aviso fixo no topo de que o conteúdo é gerado por IA e pode ter erros; mensagem de revisão ao final de cada serviço |
| Supervisão humana e escopo | Checkbox obrigatório de revisão por nutricionista; prompt que recusa diagnóstico, tratamento de doenças, dietas extremas, menos de 1200 kcal e assuntos fora de alimentação; recusa de menores de 18 anos |

## Como configurar e executar

1. Crie uma chave em https://console.groq.com (camada gratuita).
2. Abra `index.html` no navegador (ou use a versão publicada no GitHub Pages). O microfone exige HTTPS ou `localhost`/arquivo local, conforme o navegador.
3. Cole a chave no campo da seção 0. Ela não é salva em lugar nenhum.

## Estrutura

`index.html` (interface), `style.css` (estilo), `script.js` (chamadas às APIs, validações e controles éticos), `.gitignore`.

## Uso de IA no desenvolvimento

- **Ferramenta:** Claude (Anthropic).
- **Onde a IA apoiou:** auxilio no código de `index.html`, `style.css` e `script.js` (chamadas aos três serviços, tratamento de erros, controles éticos), deste README e dos slides.
- **O que o aluno validou e ajustou:** Revisão do código e teste do projeto.
