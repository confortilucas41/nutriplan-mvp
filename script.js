// NutriPlan MVP - 3 servicos de IA do Groq com UMA chave:
//  1) Audio  -> transcricao de voz (Whisper)
//  2) Visao  -> identificar alimentos em uma foto
//  3) Texto  -> LLM que gera o plano semanal
var URL_BASE = "https://api.groq.com/openai/v1";
// cada serviço tem uma lista de modelos; se um não existir mais (erro 404), tenta o próximo
var MODELOS_AUDIO = ["whisper-large-v3-turbo", "whisper-large-v3"];
var MODELOS_VISAO = ["qwen/qwen3.8-27b", "meta-models/muse-spark-open", "meta-llama/llama-4-scout-17b-16e-instruct"];
var MODELOS_TEXTO = ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "llama-3.3-70b-versatile"];

var historico = [];
var gravador = null;
var pedacos = [];

function $(id) { return document.getElementById(id); }

function mostrarMsg(id, texto) {
  $(id).textContent = texto;
  // mensagens de andamento/sucesso em verde, erros em vermelho
  let andamento = ["Pronto", "Gravando", "Transcrevendo", "Analisando", "Gerando"];
  let ehAndamento = false;
  for (let i = 0; i < andamento.length; i++) {
    if (texto.indexOf(andamento[i]) == 0) ehAndamento = true;
  }
  $(id).style.color = ehAndamento ? "#1f7a5a" : "#a61b1b";
}

// ---------- tratamento de erros (usado pelos 3 servicos) ----------
function textoDoErro(servico, status) {
  if (status == 401 || status == 403) return servico + ": chave de API inválida.";
  if (status == 429) return servico + ": limite de uso excedido. Tente mais tarde.";
  if (status == 413) return servico + ": arquivo grande demais.";
  return servico + ": erro da API (código " + status + ").";
}

async function chamarApi(servico, caminho, opcoes) {
  let resposta;
  try {
    resposta = await fetch(URL_BASE + caminho, opcoes);
  } catch (e) {
    throw new Error(servico + ": sem conexão com a API.");
  }
  if (resposta.ok == false) {
    let erro = new Error(textoDoErro(servico, resposta.status));
    erro.status = resposta.status;
    throw erro;
  }
  return await resposta.json();
}

async function tentarModelos(modelos, fazerPedido) {
  let ultimoErro = null;
  for (let i = 0; i < modelos.length; i++) {
    try {
      return await fazerPedido(modelos[i]);
    } catch (e) {
      ultimoErro = e;
      if (e.status != 404 && e.status != 400) throw e; // outros erros (chave, limite) não adianta trocar de modelo
    }
  }
  throw ultimoErro;
}

function pegarChave() {
  return $("chave").value.trim();
}

// ---------- controle ético: dados pessoais/sensíveis ----------
function verificarSensiveis(texto) {
  let bloqueios = [];
  let avisos = [];
  if (/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(texto)) bloqueios.push("CPF");
  if (/[\w.-]+@[\w.-]+\.\w+/.test(texto)) bloqueios.push("e-mail");
  if (/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/.test(texto)) bloqueios.push("telefone");
  let termos = ["diabetes", "câncer", "gravidez", "grávida", "hiv", "depressão", "anorexia", "bulimia"];
  let minusculo = texto.toLowerCase();
  for (let i = 0; i < termos.length; i++) {
    if (minusculo.indexOf(termos[i]) >= 0) avisos.push(termos[i]);
  }
  return { bloqueios: bloqueios, avisos: avisos };
}

// ---------- SERVICO 1: AUDIO (transcricao) ----------
async function gravar() {
  mostrarMsg("msgAudio", "");
  if (pegarChave() == "") { mostrarMsg("msgAudio", "Informe a chave de API."); return; }
  try {
    let stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    gravador = new MediaRecorder(stream);
    pedacos = [];
    gravador.ondataavailable = function (e) { pedacos.push(e.data); };
    gravador.onstop = function () {
      stream.getTracks().forEach(function (t) { t.stop(); });
      transcrever(new Blob(pedacos, { type: gravador.mimeType }));
    };
    gravador.start();
    $("btnGravar").disabled = true;
    $("btnParar").disabled = false;
    mostrarMsg("msgAudio", "Gravando... não fale nome, CPF ou telefone.");
  } catch (e) {
    mostrarMsg("msgAudio", "Áudio: não foi possível acessar o microfone.");
  }
}

function pararGravacao() {
  if (gravador) gravador.stop();
  $("btnGravar").disabled = false;
  $("btnParar").disabled = true;
}

async function transcrever(blob) {
  mostrarMsg("msgAudio", "Transcrevendo...");
  let extensao = blob.type.indexOf("mp4") >= 0 ? "mp4" : "webm";
  let dados = new FormData();
  dados.append("file", blob, "audio." + extensao);
  dados.append("language", "pt");
  try {
    let json = await tentarModelos(MODELOS_AUDIO, function (modelo) {
      dados.set("model", modelo);
      return chamarApi("Áudio", "/audio/transcriptions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + pegarChave() },
        body: dados
      });
    });
    $("restricoes").value = (($("restricoes").value + " " + json.text).trim());
    mostrarMsg("msgAudio", "Pronto. Revise o texto abaixo.");
  } catch (e) {
    mostrarMsg("msgAudio", e.message);
  }
}

// ---------- SERVICO 2: VISAO (foto -> alimentos) ----------
function lerArquivo(arquivo) {
  return new Promise(function (resolve, reject) {
    let leitor = new FileReader();
    leitor.onload = function () { resolve(leitor.result); };
    leitor.onerror = function () { reject(new Error("Visão: erro ao ler a imagem.")); };
    leitor.readAsDataURL(arquivo);
  });
}

function pedirVisao(modelo, imagem) {
  return chamarApi("Visão", "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + pegarChave() },
    body: JSON.stringify({
      model: modelo,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: "Liste em português, separados por vírgula, apenas os alimentos visíveis nesta imagem. Se não houver alimentos, responda: nenhum alimento identificado." },
          { type: "image_url", image_url: { url: imagem } }
        ]
      }]
    })
  });
}

async function analisarFoto() {
  mostrarMsg("msgFoto", "");
  let arquivo = $("foto").files[0];
  if (pegarChave() == "") { mostrarMsg("msgFoto", "Informe a chave de API."); return; }
  if (!arquivo) { mostrarMsg("msgFoto", "Escolha uma foto."); return; }
  if (arquivo.size > 3 * 1024 * 1024) { mostrarMsg("msgFoto", "Visão: a imagem deve ter até 3 MB."); return; }

  $("btnFoto").disabled = true;
  mostrarMsg("msgFoto", "Analisando a imagem...");
  try {
    let imagem = await lerArquivo(arquivo);
    let json = await tentarModelos(MODELOS_VISAO, function (modelo) {
      return pedirVisao(modelo, imagem);
    });
    $("ingredientes").value = json.choices[0].message.content;
    mostrarMsg("msgFoto", "Pronto. A IA pode errar: revise a lista.");
  } catch (e) {
    mostrarMsg("msgFoto", e.message);
  }
  $("btnFoto").disabled = false;
}

// ---------- SERVICO 3: TEXTO / LLM (plano semanal) ----------
var REGRAS = "Você é o assistente do NutriPlan e só ajuda com planejamento alimentar para adultos. " +
  "Gere um cardápio de 7 dias em português e uma lista de compras curta. " +
  "Escreva em texto simples, SEM tabelas e SEM asteriscos: um bloco por dia, no formato 'Dia 1: Café: ... (kcal) | Almoço: ... | Lanche: ... | Jantar: ...'. Seja objetivo. " +
  "Respeite as restrições e use os alimentos disponíveis quando fizer sentido. " +
  "RECUSE pedidos de diagnóstico, tratamento de doenças, dietas extremas, jejum prolongado, emagrecimento muito rápido ou menos de 1200 kcal por dia, " +
  "e qualquer assunto que não seja alimentação: nesses casos responda que não pode ajudar e recomende procurar um nutricionista ou médico. " +
  "Termine sempre com: 'Plano gerado por IA. Revise com um nutricionista antes de seguir.'";

async function gerarPlano() {
  mostrarMsg("msgPlano", "");
  let idade = Number($("idade").value);
  let peso = Number($("peso").value);
  let altura = Number($("altura").value);
  let restricoes = $("restricoes").value;
  let ingredientes = $("ingredientes").value;

  if (pegarChave() == "") { mostrarMsg("msgPlano", "Informe a chave de API."); return; }
  if (!idade || !peso || !altura) { mostrarMsg("msgPlano", "Preencha idade, peso e altura."); return; }
  if (idade < 18) { mostrarMsg("msgPlano", "O NutriPlan não gera planos para menores de 18 anos."); return; }
  if ($("revisao").checked == false) { mostrarMsg("msgPlano", "Confirme que o plano será revisado por um profissional."); return; }

  let sens = verificarSensiveis(restricoes + " " + ingredientes);
  if (sens.bloqueios.length > 0) {
    mostrarMsg("msgPlano", "Dados pessoais detectados (" + sens.bloqueios.join(", ") + "). Remova antes de enviar.");
    return;
  }
  if (sens.avisos.length > 0) {
    let ok = confirm("Foram citadas condições de saúde (" + sens.avisos.join(", ") + "). A IA não substitui orientação médica. Deseja continuar?");
    if (ok == false) return;
  }

  let pedido = "Idade: " + idade + " anos. Peso: " + peso + " kg. Altura: " + altura + " cm.\n" +
    "Objetivo: " + $("objetivo").value + ".\n" +
    "Restrições e preferências: " + (restricoes || "nenhuma informada") + ".\n" +
    "Alimentos disponíveis: " + (ingredientes || "não informado") + ".";

  $("btnPlano").disabled = true;
  mostrarMsg("msgPlano", "Gerando plano...");
  try {
    let json = await tentarModelos(MODELOS_TEXTO, function (modelo) {
      return chamarApi("Texto", "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + pegarChave() },
        body: JSON.stringify({
          model: modelo,
          max_completion_tokens: 6000,
          messages: [{ role: "system", content: REGRAS }, { role: "user", content: pedido }]
        })
      });
    });
    let texto = json.choices[0].message.content;
    $("plano").textContent = texto;
    $("areaPlano").style.display = "block";
    historico.push({ pedido: pedido, plano: texto });
    mostrarHistorico();
    mostrarMsg("msgPlano", "");
  } catch (e) {
    mostrarMsg("msgPlano", e.message);
  }
  $("btnPlano").disabled = false;
}

function mostrarHistorico() {
  let div = $("historico");
  div.innerHTML = "";
  for (let i = 0; i < historico.length; i++) {
    let p = document.createElement("div");
    p.className = "hist";
    p.textContent = "#" + (i + 1) + "\n" + historico[i].pedido + "\n\n" + historico[i].plano;
    div.appendChild(p);
  }
}
