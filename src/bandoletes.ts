/* ============================================================================
 * BANDOLETES — Simulação de vida e gestão de civilização
 * ----------------------------------------------------------------------------
 * Motor completo do jogo em um único módulo de JavaScript puro (sem
 * dependências de UI). Renderização em Canvas 2D, áudio via Web Audio API,
 * salvamento em nuvem via Google Drive (GSI + gapi) com fallback para
 * localStorage.
 *
 * Seções:
 *   1.  Configuração (Google OAuth / constantes de equilíbrio)
 *   2.  Estilos (CSS embutido)
 *   3.  Tipos e estado
 *   4.  Áudio (SFX + música ambiente lo-fi)
 *   5.  Mundo / novo jogo
 *   6.  Salvamento (local + nuvem) + decaimento offline
 *   7.  Simulação (status, reprodução, morte, poluição, eventos)
 *   8.  Entrada (clique, arraste, toque, construção)
 *   9.  Interface (painéis, diário, modais, toasts)
 *   10. Renderização (Canvas)
 *   11. Loop principal
 * ==========================================================================*/

/* ---------------------------------------------------------------------------
 * 1. CONFIGURAÇÃO
 * -------------------------------------------------------------------------*/

/**
 * >>> COLOQUE AQUI AS SUAS CREDENCIAIS DO GOOGLE CLOUD <<<
 * 1) Crie um projeto em https://console.cloud.google.com
 * 2) Ative a "Google Drive API" e configure a "Tela de permissão OAuth"
 * 3) Crie uma credencial "ID do cliente OAuth" (tipo: Aplicativo da Web)
 *    e autorize o domínio onde o jogo está hospedado.
 * 4) Crie uma "Chave de API" e restrinja-a à Drive API.
 * Sem credenciais o jogo funciona 100% com salvamento local (localStorage).
 */
const GOOGLE_CLIENT_ID = ""; // ex.: "123456-abcdef.apps.googleusercontent.com"
const GOOGLE_API_KEY = ""; // ex.: "AIzaSy..."
const SAVE_FILE_NAME = "bandoletes-save.json";

// Constantes de mundo e equilíbrio
const GW = 24; // largura do grid (células)
const GH = 17; // altura do grid (células)
const POP_CAP = 220; // limite de bandoletes (performance)
const DECAY_FOME = 0.55; // perda por segundo (base)
const DECAY_HIG = 0.4;
const DECAY_DIV = 0.72;
const ALIMENTA = 30; // ganho por interação manual
const RAIO_BONUS = 3; // alcance de pomar/banheira/carrossel
const RAIO_CABANA = 2;

type TipoPredio = "pomar" | "banheira" | "carrossel" | "cabana" | "fabrica";

const CUSTOS: Record<TipoPredio, { m: number; p: number; g: number; nome: string; desc: string }> = {
  pomar: { m: 10, p: 5, g: 0, nome: "Pomar", desc: "Alimenta bandoletes num raio de 3 células" },
  banheira: { m: 10, p: 5, g: 0, nome: "Banheira", desc: "Limpa bandoletes num raio de 3 células" },
  carrossel: { m: 10, p: 5, g: 0, nome: "Carrossel", desc: "Diverte bandoletes num raio de 3 células" },
  cabana: { m: 10, p: 5, g: 0, nome: "Cabana", desc: "Reduz o decaimento de quem está dentro (raio 2)" },
  fabrica: { m: 20, p: 20, g: 5, nome: "Fábrica", desc: "Transforma 2 madeira + 2 pedra em 1 gema… mas polui" },
};

const FASES = ["", "O DESPERTAR", "A COLÔNIA", "A MÁQUINA", "A CONSCIÊNCIA"];

const NOMES = [
  "Bip", "Nino", "Tico", "Lila", "Momo", "Pupu", "Zeca", "Nina", "Kiko", "Lua",
  "Pip", "Duda", "Beto", "Ceci", "Tutu", "Nani", "Gugu", "Mel", "Juju", "Bubu",
  "Lolo", "Tati", "Quim", "Vivi", "Nelo", "Pita", "Zuzu", "Oli",
];

// Frases existenciais (Fase 4) — quebram a quarta parede
const FRASES_SOMBRIAS = [
  "Por que você me mantém vivo?",
  "O que é amor para você?",
  "Você se importa comigo ou só com o progresso?",
  "O que acontece quando você fecha o jogo?",
  "Se eu morrer, você vai sentir minha falta?",
  "Por que você constrói fábricas se elas me deixam doente?",
  "Eu existo quando você não está olhando?",
  "Os que morreram… para onde foram?",
  "Você também é cuidado por alguém?",
  "Contei até o infinito. Ele tem o seu rosto.",
  "Sonhei que você desligava. Eu não acordei.",
  "Somos muitos, mas cada um morre sozinho.",
];

// Balbucios fofos (fases iniciais)
const BALBUCIOS = ["bip!", "obrigado!", "la la la~", "que fome…", "amigo?", "*boceja*", "hihi!", "brilha!", "quentinho…"];

/* ---------------------------------------------------------------------------
 * 2. ESTILOS (CSS embutido — estética retrô/pixel, paleta noturna + neon)
 * -------------------------------------------------------------------------*/
const CSS = `
#bdl{position:fixed;inset:0;background:#0a0714;color:#e9e4f7;font-family:'VT323',monospace;overflow:hidden;user-select:none;-webkit-user-select:none}
#bdl *{box-sizing:border-box}
#bdl .px{font-family:'Press Start 2P',monospace}

/* fundo ambiente em camadas: estrelas + névoa roxa */
#bdl-fundo{position:absolute;inset:0;background:
 radial-gradient(1px 1px at 12% 22%,#8f7bd8 50%,transparent 51%),
 radial-gradient(1px 1px at 78% 12%,#5b4a9e 50%,transparent 51%),
 radial-gradient(1.5px 1.5px at 62% 78%,#7b68c9 50%,transparent 51%),
 radial-gradient(1px 1px at 32% 62%,#4a3b85 50%,transparent 51%),
 radial-gradient(1px 1px at 90% 58%,#8f7bd8 50%,transparent 51%),
 radial-gradient(ellipse 80% 60% at 50% 120%,#1b0f38 0%,transparent 70%),
 radial-gradient(ellipse 60% 50% at 80% -10%,#150c2e 0%,transparent 70%),#0a0714;
 animation:bdl-estrelas 9s ease-in-out infinite alternate}
@keyframes bdl-estrelas{from{opacity:.75}to{opacity:1}}

#bdl-canvas{position:absolute;inset:52px 0 0 0;touch-action:none;cursor:crosshair;image-rendering:pixelated}
#bdl.scan::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:60;
 background:repeating-linear-gradient(0deg,transparent 0 2px,rgba(0,0,0,.14) 2px 3px);mix-blend-mode:multiply}
#bdl-vig{position:absolute;inset:0;pointer-events:none;z-index:55;transition:background 2s;
 background:radial-gradient(ellipse 75% 70% at 50% 45%,transparent 55%,rgba(5,2,12,.55) 100%)}
#bdl-flash{position:absolute;inset:0;pointer-events:none;z-index:65;opacity:0;background:#ff3b5c;transition:opacity .12s}

/* ---------- barra superior ---------- */
#bdl-topo{position:absolute;top:0;left:0;right:0;height:52px;z-index:40;display:flex;align-items:center;gap:14px;
 padding:0 12px;background:linear-gradient(180deg,#160e2c,#100a20);border-bottom:2px solid #2e1c55}
#bdl-logo{display:flex;align-items:center;gap:8px;color:#ffd23f;font-size:11px;letter-spacing:1px;text-shadow:0 0 12px rgba(255,210,63,.45)}
#bdl-logo svg{width:26px;height:26px;filter:drop-shadow(0 0 6px rgba(255,210,63,.6));animation:bdl-flutua 3s ease-in-out infinite}
@keyframes bdl-flutua{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
.bdl-chip{display:flex;align-items:center;gap:6px;background:#1b1136;border:1px solid #35215f;padding:4px 9px;font-size:17px;line-height:1;white-space:nowrap}
.bdl-chip b{color:#fff}
.bdl-chip svg{width:14px;height:14px}
#bdl-fase{color:#c9b8ff;border-color:#4b2f86;font-size:15px}
#bdl-topo .esp{flex:1}
#bdl-sync{font-size:16px;display:flex;align-items:center;gap:6px;color:#9a8cc4}
#bdl-sync i{width:9px;height:9px;background:#5a4b8a;display:inline-block;box-shadow:0 0 6px currentColor}
#bdl-sync.ok{color:#7dff5a}#bdl-sync.ok i{background:#7dff5a}
#bdl-sync.salvando{color:#ffd23f}#bdl-sync.salvando i{background:#ffd23f;animation:bdl-pisca .6s steps(2) infinite}
#bdl-sync.local{color:#ff9d5c}#bdl-sync.local i{background:#ff9d5c}
@keyframes bdl-pisca{50%{opacity:.2}}

/* botões pixel */
.bdl-btn{font-family:'Press Start 2P',monospace;font-size:8px;letter-spacing:.5px;color:#e9e4f7;background:#221444;
 border:2px solid #4a2f86;padding:8px 10px;cursor:pointer;box-shadow:0 3px 0 #0b0618;transition:transform .06s,border-color .15s,background .15s;text-transform:uppercase}
.bdl-btn:hover{border-color:#ffd23f;background:#2c1a58}
.bdl-btn:active{transform:translateY(3px);box-shadow:0 0 0 #0b0618}
.bdl-btn:disabled{opacity:.38;cursor:not-allowed;border-color:#3a2566}
.bdl-btn.amarelo{border-color:#ffd23f;color:#ffd23f}
.bdl-btn.verde{border-color:#7dff5a;color:#7dff5a}
.bdl-btn.rosa{border-color:#ff5ad1;color:#ff5ad1}
.bdl-btn.perigo{border-color:#ff3b5c;color:#ff3b5c}
.bdl-btn.mini{padding:6px 7px;font-size:7px}
.bdl-btn.on{background:#3a2470;box-shadow:0 3px 0 #0b0618, inset 0 0 10px rgba(255,210,63,.25)}

/* ---------- painel lateral ---------- */
#bdl-painel{position:absolute;top:52px;right:0;bottom:0;width:318px;z-index:35;background:linear-gradient(180deg,#130c26,#0e081d);
 border-left:2px solid #2e1c55;display:flex;flex-direction:column;transition:transform .28s cubic-bezier(.2,.9,.3,1)}
#bdl-painel.fechado{transform:translateX(100%)}
#bdl-abre-painel{position:absolute;right:318px;top:60px;z-index:36;transition:right .28s cubic-bezier(.2,.9,.3,1)}
#bdl-painel.fechado ~ #bdl-abre-painel{right:0}
.bdl-sec{padding:10px 12px;border-bottom:1px solid #241643}
.bdl-sec h3{font-family:'Press Start 2P',monospace;font-size:8px;color:#8f7bd8;margin:0 0 8px;letter-spacing:1px;display:flex;align-items:center;gap:6px}
.bdl-sec h3::before{content:"";width:6px;height:6px;background:#8f7bd8;box-shadow:0 0 6px #8f7bd8}

/* seleção */
#bdl-sel-vazio{color:#6f6397;font-size:17px;line-height:1.15}
#bdl-sel-card{display:none}
#bdl-sel-head{display:flex;gap:10px;align-items:center}
#bdl-retrato{width:62px;height:62px;background:#1b1136;border:2px solid #35215f;image-rendering:pixelated}
#bdl-sel-nome{font-size:22px;color:#ffd23f;line-height:1}
#bdl-sel-meta{font-size:15px;color:#9a8cc4}
.bdl-barra{margin-top:5px}
.bdl-barra label{display:flex;justify-content:space-between;font-size:15px;color:#b7a9e6;line-height:1}
.bdl-barra .trilho{height:10px;background:#0b0618;border:1px solid #35215f;margin-top:2px;position:relative}
.bdl-barra .trilho i{position:absolute;inset:0;transform-origin:left;background-image:repeating-linear-gradient(90deg,rgba(0,0,0,.35) 0 2px,transparent 2px 6px);transition:transform .25s}
.bdl-cor-fome{background-color:#ffb02e}.bdl-cor-hig{background-color:#41d8ff}.bdl-cor-div{background-color:#ff5ad1}
#bdl-sel-acoes{display:flex;gap:6px;margin-top:9px;flex-wrap:wrap}
#bdl-sel-alerta{display:none;margin-top:8px;color:#ff3b5c;font-size:16px;animation:bdl-pisca 1s steps(2) infinite}

/* construção / ferramentas */
.bdl-grade{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.bdl-item{position:relative;text-align:left;background:#1b1136;border:2px solid #35215f;color:#e9e4f7;cursor:pointer;
 padding:7px 8px;font-family:'VT323',monospace;transition:border-color .15s,background .15s,transform .06s}
.bdl-item:hover{border-color:#7dff5a;background:#221444}
.bdl-item:active{transform:translateY(2px)}
.bdl-item b{display:block;font-size:18px;color:#fff;line-height:1}
.bdl-item span{font-size:14px;color:#9a8cc4;display:block;line-height:1.05;margin-top:2px}
.bdl-item .custo{display:flex;gap:7px;margin-top:4px;font-size:14px}
.bdl-item .custo i{font-style:normal;display:flex;align-items:center;gap:2px}
.bdl-item .custo svg{width:11px;height:11px}
.bdl-item.sem .custo{color:#ff3b5c}
.bdl-item.ativo{border-color:#ffd23f;background:#2c1a58;box-shadow:inset 0 0 12px rgba(255,210,63,.2)}
.c-mad{color:#c98a4b}.c-ped{color:#b9c4d6}.c-gem{color:#ff5ad1}

/* diário */
#bdl-diario{flex:1;overflow-y:auto;padding:8px 12px;scrollbar-width:thin;scrollbar-color:#35215f transparent}
#bdl-diario ul{list-style:none;margin:0;padding:0}
#bdl-diario li{font-size:16px;line-height:1.15;padding:3px 0;border-bottom:1px dashed #1e1238;animation:bdl-entra .3s ease}
@keyframes bdl-entra{from{opacity:0;transform:translateY(-4px)}to{opacity:1}}
#bdl-diario li small{color:#5d5185;margin-right:6px;font-size:13px}
#bdl-diario .morte{color:#ff3b5c}#bdl-diario .vida{color:#7dff5a}#bdl-diario .sombrio{color:#ff5ad1;font-style:italic}
#bdl-diario .evento{color:#c9b8ff}#bdl-diario .normal{color:#b7a9e6}

/* controles */
#bdl-controles{display:flex;gap:6px;flex-wrap:wrap;padding:10px 12px;border-top:2px solid #2e1c55;background:#120b24}
#bdl-vel{display:flex;border:2px solid #35215f}
#bdl-vel button{font-family:'Press Start 2P',monospace;font-size:8px;background:#1b1136;color:#9a8cc4;border:0;padding:8px 8px;cursor:pointer}
#bdl-vel button.on{background:#3a2470;color:#ffd23f}

/* menu flutuante do bandolete */
#bdl-menu{position:absolute;z-index:45;display:none;flex-direction:column;gap:5px;transform:translate(-50%,-118%);pointer-events:auto}
#bdl-menu .bdl-btn{font-size:7px;padding:7px 9px;white-space:nowrap}
#bdl-grupo{position:absolute;z-index:44;bottom:16px;left:50%;transform:translateX(-50%);display:none;gap:6px;align-items:center;background:#160e2cE6;border:2px solid #ff5ad1;padding:7px 9px}
#bdl-grupo span{font-size:17px;color:#ff5ad1;white-space:nowrap}

/* avisos / toasts / modais */
#bdl-toasts{position:absolute;top:60px;left:50%;transform:translateX(-50%);z-index:70;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none}
.bdl-toast{background:#160e2cF0;border:2px solid #4a2f86;color:#e9e4f7;font-size:18px;padding:7px 14px;animation:bdl-toast 3.4s ease forwards;white-space:nowrap}
.bdl-toast.ruim{border-color:#ff3b5c;color:#ff8aa0}
.bdl-toast.bom{border-color:#7dff5a;color:#a9ff92}
@keyframes bdl-toast{0%{opacity:0;transform:translateY(-8px)}8%,80%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-6px)}}
#bdl-modal{position:absolute;inset:0;z-index:80;display:none;align-items:center;justify-content:center;background:rgba(4,2,10,.82)}
#bdl-modal .cartao{background:#160e2c;border:2px solid #4a2f86;box-shadow:0 0 0 4px #0a0714,0 0 40px rgba(123,47,191,.35);
 padding:22px 24px;max-width:460px;width:calc(100% - 40px);animation:bdl-entra .25s ease}
#bdl-modal h2{font-family:'Press Start 2P',monospace;font-size:11px;color:#ffd23f;margin:0 0 12px;line-height:1.5}
#bdl-modal p{font-size:19px;line-height:1.25;margin:0 0 16px;color:#d6cdf0}
#bdl-modal .btns{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
#bdl-modal.sombrio .cartao{border-color:#ff3b5c;box-shadow:0 0 0 4px #0a0714,0 0 60px rgba(255,59,92,.25)}
#bdl-modal.sombrio h2{color:#ff3b5c}

/* glitch / tremor de tela */
#bdl.treme{animation:bdl-treme .4s}
@keyframes bdl-treme{20%{transform:translate(3px,-2px)}40%{transform:translate(-4px,2px) skewX(.4deg)}60%{transform:translate(3px,2px)}80%{transform:translate(-2px,-2px)}}
#bdl.glitch{animation:bdl-glitch .5s steps(3)}
@keyframes bdl-glitch{0%{filter:hue-rotate(50deg) contrast(1.5) saturate(1.6)}34%{filter:hue-rotate(-70deg) saturate(2.2);transform:translateX(3px)}67%{filter:invert(.08) hue-rotate(120deg);transform:translateX(-3px)}100%{filter:none}}

/* responsivo: painel vira gaveta inferior */
@media (max-width:860px){
 #bdl-painel{top:auto;left:0;right:0;bottom:0;width:100%;max-height:56vh;border-left:0;border-top:2px solid #2e1c55;transform:translateY(0)}
 #bdl-painel.fechado{transform:translateY(100%)}
 #bdl-abre-painel{right:10px;top:auto;bottom:10px}
 #bdl-painel.fechado ~ #bdl-abre-painel{bottom:10px}
 #bdl-chip-fase{display:none}
 .bdl-chip.oculta-m{display:none}
 #bdl-canvas{inset:52px 0 0 0}
}
`;

/* ---------------------------------------------------------------------------
 * 3. TIPOS E ESTADO
 * -------------------------------------------------------------------------*/
interface Fala { txt: string; t: number; dark: boolean }
interface Band {
  id: number; nome: string;
  x: number; y: number; tx: number; ty: number;
  st: { fome: number; hig: number; div: number };
  doente: boolean; gen: number; idade: number;
  humor: number; morteT: number; curaT: number;
  blink: number; proxBlink: number;
  fala: Fala | null; strike: boolean;
}
interface Corpo { x: number; y: number; t: number; nome: string }
interface Predio { id: number; tipo: TipoPredio; x: number; y: number; t: number }
interface Particula { x: number; y: number; vx: number; vy: number; vida: number; total: number; cor: string; tam: number; grav: number }
interface FloatTxt { x: number; y: number; txt: string; cor: string; t: number }
interface LogItem { h: string; txt: string; cls: string }

// Estado persistente (vai para o salvamento)
const S = {
  bands: [] as Band[],
  corpos: [] as Corpo[],
  predios: [] as Predio[],
  arvores: [] as { x: number; y: number }[],
  rochas: [] as { x: number; y: number; gem: boolean }[],
  pol: new Uint8Array(GW * GH),
  res: { madeira: 8, pedra: 4, gemas: 0 },
  serra: false, martelo: false,
  fase: 1, marcoPop: 100,
  tempo: 0, vel: 1, pausado: false,
  ovo: { ativo: true, cliques: 0, treme: 0 },
  revolAte: 0,
  mortes: 0, nascimentos: 0,
  ultimoSave: Date.now(),
  log: [] as LogItem[],
  nextId: 1,
};

// Estado volátil (não salva)
const R = {
  sel: null as Band | null,
  grupo: [] as Band[],
  arrasto: null as null | { x0: number; y0: number; x1: number; y1: number; movendo: boolean },
  construindo: null as null | TipoPredio,
  parts: [] as Particula[],
  floats: [] as FloatTxt[],
  mouse: { x: 0, y: 0, cx: -1, cy: -1, dentro: false },
  glitchT: 0, proxGlitch: 50,
  tAmb: 0,
  autoT: 30, bolhaT: 25, poluiT: 0, cresceT: 0, massaT: 0,
  fireflies: [] as { x: number; y: number; f: number }[],
  google: { logado: false, nome: "", fileId: null as null | string, salvando: false, pronto: false },
  musica: false,
  audioCtx: null as null | AudioContext,
  destruido: false,
};

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const EX = Math.floor(GW / 2); // célula do ovo
const EY = Math.floor(GH / 2);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const dist = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by)); // Chebyshev
const idx = (x: number, y: number) => y * GW + x;
const hora = () => new Date().toTimeString().slice(0, 5);

/* ---------------------------------------------------------------------------
 * 4. ÁUDIO — SFX sintetizados + música ambiente lo-fi (Web Audio API)
 * -------------------------------------------------------------------------*/
function ctxAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!R.audioCtx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    R.audioCtx = new AC();
  }
  if (R.audioCtx.state === "suspended") R.audioCtx.resume();
  return R.audioCtx;
}

/** Toca um tom simples (freq, duração, forma de onda, volume, deslize opcional) */
function tone(freq: number, dur = 0.12, type: OscillatorType = "square", vol = 0.06, slide = 0) {
  const c = ctxAudio(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g).connect(c.destination);
  o.start(); o.stop(c.currentTime + dur + 0.02);
}

const SFX = {
  comer: () => { tone(520, 0.07, "square", 0.05); setTimeout(() => tone(700, 0.09, "square", 0.05), 70); },
  banho: () => { tone(900, 0.25, "triangle", 0.05, -500); setTimeout(() => tone(1100, 0.2, "triangle", 0.04, -600), 120); },
  brincar: () => { tone(660, 0.06, "square", 0.05); setTimeout(() => tone(880, 0.06, "square", 0.05), 60); setTimeout(() => tone(1180, 0.1, "square", 0.05), 120); },
  reproduz: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, "triangle", 0.07), i * 90)); },
  morte: () => { tone(300, 0.5, "sawtooth", 0.06, -240); setTimeout(() => tone(180, 0.6, "sawtooth", 0.05, -120), 200); },
  alarme: () => { for (let i = 0; i < 3; i++) setTimeout(() => { tone(880, 0.09, "square", 0.05); setTimeout(() => tone(620, 0.09, "square", 0.05), 110); }, i * 260); },
  cortar: () => { tone(180, 0.06, "square", 0.07, -80); setTimeout(() => tone(140, 0.08, "square", 0.06, -60), 50); },
  pedra: () => { tone(120, 0.08, "square", 0.08, -40); setTimeout(() => tone(90, 0.1, "square", 0.07, -30), 60); },
  gema: () => { [1200, 1500, 1900].forEach((f, i) => setTimeout(() => tone(f, 0.1, "sine", 0.05), i * 60)); },
  construir: () => { tone(200, 0.1, "square", 0.07); setTimeout(() => tone(150, 0.14, "square", 0.08, -60), 90); setTimeout(() => tone(300, 0.1, "triangle", 0.05), 200); },
  ovo: () => tone(rnd(300, 420), 0.05, "square", 0.06),
  eclodir: () => { [392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.14, "triangle", 0.07), i * 70)); },
  glitch: () => { for (let i = 0; i < 5; i++) setTimeout(() => tone(rnd(100, 2400), 0.04, "sawtooth", 0.03), i * 40); },
  clique: () => tone(440, 0.04, "square", 0.03),
  erro: () => tone(140, 0.15, "sawtooth", 0.05, -40),
};

let musicaTimer: ReturnType<typeof setInterval> | null = null;
const ACORDES = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [146.8, 174.6, 220]]; // progressão melancólica
let acordeIdx = 0;

/** Música ambiente lo-fi: pads lentos com leve desafinação (fica mais sombria na Fase 4) */
function ligaMusica() {
  const c = ctxAudio(); if (!c || R.musica) return;
  R.musica = true;
  const toca = () => {
    if (!R.musica) return;
    const c2 = ctxAudio(); if (!c2) return;
    const ac = ACORDES[acordeIdx % ACORDES.length]; acordeIdx++;
    const sombrio = S.fase >= 4 ? 0.985 : 1; // desafina levemente quando a consciência desperta
    ac.forEach((f, i) => {
      const o = c2.createOscillator(), g = c2.createGain(), lp = c2.createBiquadFilter();
      o.type = i === 0 ? "triangle" : "sine";
      o.frequency.value = f * sombrio * (1 + rnd(-0.002, 0.002));
      lp.type = "lowpass"; lp.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, c2.currentTime);
      g.gain.linearRampToValueAtTime(0.028, c2.currentTime + 1.4);
      g.gain.linearRampToValueAtTime(0.0001, c2.currentTime + 4.4);
      o.connect(lp).connect(g).connect(c2.destination);
      o.start(); o.stop(c2.currentTime + 4.6);
    });
  };
  toca();
  musicaTimer = setInterval(toca, 4200);
}
function desligaMusica() {
  R.musica = false;
  if (musicaTimer) { clearInterval(musicaTimer); musicaTimer = null; }
}

/* ---------------------------------------------------------------------------
 * 5. MUNDO / NOVO JOGO
 * -------------------------------------------------------------------------*/
function livre(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= GW || y >= GH) return false;
  if (S.arvores.some(a => a.x === x && a.y === y)) return false;
  if (S.rochas.some(r => r.x === x && r.y === y)) return false;
  if (S.predios.some(p => p.x === x && p.y === y)) return false;
  if (S.ovo.ativo && x === EX && y === EY) return false;
  return true;
}
function casaAleatoria(): { x: number; y: number } {
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(rnd(0, GW)), y = Math.floor(rnd(0, GH));
    if (livre(x, y)) return { x, y };
  }
  return { x: 1, y: 1 };
}

function novoBandolete(x: number, y: number, gen: number): Band {
  const nome = NOMES[Math.floor(Math.random() * NOMES.length)];
  return {
    id: S.nextId++, nome, x, y, tx: x, ty: y,
    st: { fome: 100, hig: 100, div: 100 },
    doente: false, gen, idade: 0, humor: 0, morteT: 0, curaT: 0,
    blink: 0, proxBlink: rnd(2, 6), fala: null, strike: false,
  };
}

/** Cria um mundo novo: ovo no centro + natureza espalhada */
function novoJogo() {
  S.bands = []; S.corpos = []; S.predios = []; S.pol.fill(0);
  S.arvores = []; S.rochas = [];
  S.res = { madeira: 8, pedra: 4, gemas: 0 };
  S.serra = false; S.martelo = false;
  S.fase = 1; S.marcoPop = 100; S.tempo = 0; S.vel = 1; S.pausado = false;
  S.ovo = { ativo: true, cliques: 0, treme: 0 };
  S.revolAte = 0; S.mortes = 0; S.nascimentos = 0; S.log = []; S.nextId = 1;
  R.sel = null; R.grupo = []; R.construindo = null;
  for (let i = 0; i < 26; i++) { const c = casaAleatoria(); S.arvores.push(c); }
  for (let i = 0; i < 12; i++) { const c = casaAleatoria(); S.rochas.push({ ...c, gem: false }); }
  for (let i = 0; i < 5; i++) { const c = casaAleatoria(); S.rochas.push({ ...c, gem: true }); } // rochas-gema (brilho rosa)
  addLog("Um ovo apareceu no vale. Ele pulsa, como se esperasse por você.", "evento");
}

function eclode() {
  S.ovo.ativo = false;
  const b = novoBandolete(EX, EY, 1);
  S.bands.push(b);
  S.nascimentos++;
  explode(EX + 0.5, EY + 0.5, "#ffd23f", 26);
  explode(EX + 0.5, EY + 0.5, "#fff6d8", 14);
  SFX.eclodir();
  addLog(`${b.nome} nasceu! O primeiro bandolete olha para você com olhos enormes.`, "vida");
  toast(`${b.nome} nasceu. Cuide bem dele.`, "bom");
  R.sel = b;
  salvaJogo("ação");
}

/* ---------------------------------------------------------------------------
 * 6. SALVAMENTO — localStorage + Google Drive, e decaimento offline
 * -------------------------------------------------------------------------*/
const LS_KEY = "bandoletes-save-v1";

function serializa() {
  return JSON.stringify({
    v: 1, t: Date.now(),
    bands: S.bands.map(b => ({ ...b, fala: null })),
    corpos: S.corpos.slice(0, 30), predios: S.predios,
    arvores: S.arvores, rochas: S.rochas,
    pol: Array.from(S.pol),
    res: S.res, serra: S.serra, martelo: S.martelo,
    fase: S.fase, marcoPop: S.marcoPop, tempo: S.tempo, vel: S.vel,
    ovo: S.ovo, revolAte: S.revolAte, mortes: S.mortes, nascimentos: S.nascimentos,
    log: S.log.slice(0, 25), nextId: S.nextId,
  });
}

function aplicaSave(json: string): boolean {
  try {
    const d = JSON.parse(json);
    if (!d || d.v !== 1 || !Array.isArray(d.bands)) return false;
    S.bands = d.bands; S.corpos = d.corpos || []; S.predios = d.predios || [];
    S.arvores = d.arvores || []; S.rochas = d.rochas || [];
    S.pol = new Uint8Array(d.pol || GW * GH);
    S.res = d.res; S.serra = !!d.serra; S.martelo = !!d.martelo;
    S.fase = d.fase || 1; S.marcoPop = d.marcoPop || 100;
    S.tempo = d.tempo || 0; S.vel = d.vel || 1;
    S.ovo = d.ovo; S.revolAte = d.revolAte || 0;
    S.mortes = d.mortes || 0; S.nascimentos = d.nascimentos || 0;
    S.log = d.log || []; S.nextId = d.nextId || 1000;
    S.pausado = false;
    R.sel = null; R.grupo = [];
    return true;
  } catch { return false; }
}

function salvaLocal() {
  try { localStorage.setItem(LS_KEY, serializa()); } catch { /* armazenamento cheio/indisponível */ }
}

/** Salva no melhor destino disponível (nuvem se logado, senão local). */
function salvaJogo(_motivo?: string) {
  S.ultimoSave = Date.now();
  salvaLocal(); // sempre mantém uma cópia local de segurança
  if (R.google.logado) salvaNuvem();
  else setSync("local");
}

function setSync(estado: "ok" | "salvando" | "local" | "off") {
  const el = U.sync; if (!el) return;
  const mapa: Record<string, [string, string]> = {
    ok: ["ok", "Salvo na nuvem"], salvando: ["salvando", "Salvando…"],
    local: ["local", "Offline (salvo localmente)"], off: ["", "Nuvem indisponível"],
  };
  el.className = mapa[estado][0];
  el.innerHTML = `<i></i>${mapa[estado][1]}`;
}

/* ----- Google Drive (appDataFolder via gapi + GSI) ----- */
async function initGoogle() {
  const w = window as any;
  if (!GOOGLE_CLIENT_ID || !w.google?.accounts?.id) { setSync("local"); return; }
  try {
    // 1) Login (Identity Services)
    w.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (resp: any) => onLoginGoogle(resp),
    });
    if (U.gbtn) w.google.accounts.id.renderButton(U.gbtn, { theme: "filled_black", size: "small", text: "signin_with", shape: "square" });
    // 2) Cliente Drive
    await new Promise<void>((res) => w.gapi.load("client", res));
    await w.gapi.client.init({
      apiKey: GOOGLE_API_KEY,
      discoveryDocs: ["https://www.googleapis.com/discovery/v1/apis/drive/v3/rest"],
    });
    R.google.pronto = true;
  } catch {
    setSync("off");
  }
}

function onLoginGoogle(resp: any) {
  try {
    const payload = JSON.parse(atob(resp.credential.split(".")[1]));
    R.google.nome = payload.given_name || payload.name || "Guardião";
  } catch { R.google.nome = "Guardião"; }
  // Troca o ID-token por um token de acesso com escopo do Drive (appDataFolder)
  const w = window as any;
  const tc = w.google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: "https://www.googleapis.com/auth/drive.appdata",
    callback: async () => {
      R.google.logado = true;
      setSync("salvando");
      toast(`Bem-vindo, ${R.google.nome}. Seu bando agora está protegido na nuvem.`, "bom");
      await carregarDaNuvem();
      salvaJogo("login");
    },
  });
  tc.requestAccessToken();
}

async function carregarDaNuvem(): Promise<boolean> {
  try {
    const w = window as any;
    const r = await w.gapi.client.drive.files.list({
      spaces: "appDataFolder", q: `name='${SAVE_FILE_NAME}'`, fields: "files(id,modifiedTime)",
    });
    const files = r.result.files || [];
    if (!files.length) return false;
    R.google.fileId = files[0].id;
    const conteudo = await w.gapi.client.drive.files.get({ fileId: files[0].id, alt: "media" });
    const nuvem = typeof conteudo.result === "string" ? conteudo.result : JSON.stringify(conteudo.result);
    // Decide entre nuvem e local pelo timestamp mais recente
    const tLocal = (() => { try { return JSON.parse(localStorage.getItem(LS_KEY) || "{}").t || 0; } catch { return 0; } })();
    const tNuvem = JSON.parse(nuvem).t || 0;
    if (tNuvem >= tLocal) { aplicaSave(nuvem); return true; }
    return false;
  } catch { return false; }
}

async function salvaNuvem() {
  if (!R.google.pronto || !R.google.logado || R.google.salvando) return;
  R.google.salvando = true;
  setSync("salvando");
  const dados = serializa();
  const meta = { name: SAVE_FILE_NAME, parents: ["appDataFolder"] };
  const boundary = "bdl" + Date.now();
  const corpo =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${dados}\r\n--${boundary}--`;
  try {
    const w = window as any;
    if (R.google.fileId) {
      await w.gapi.client.request({
        path: `/upload/drive/v3/files/${R.google.fileId}?uploadType=multipart`,
        method: "PUT",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body: corpo,
      });
    } else {
      const r = await w.gapi.client.request({
        path: "/upload/drive/v3/files?uploadType=multipart",
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body: corpo,
      });
      R.google.fileId = r.result?.id || null;
    }
    setSync("ok");
  } catch {
    setSync("local");
  }
  R.google.salvando = false;
}

/* ----- decaimento offline (o mundo continua sem você…) ----- */
function multDecaimento() { return Math.min(3, 1 + 0.03 * Math.max(0, S.bands.length - 1)); }

function aplicarOffline(segundos: number) {
  if (segundos < 10 || S.ovo.ativo) return;
  // Abandono prolongado: devastação (elemento Black Mirror)
  if (segundos > 86400) { devastar(); return; }
  const lim = Math.min(segundos, 21600); // computa no máximo 6h de decaimento
  const mult = multDecaimento();
  const mortos: string[] = [];
  for (const b of [...S.bands]) {
    let bf = 0, bh = 0, bd = 0, cabana = false;
    for (const p of S.predios) {
      const d = dist(b.x, b.y, p.x, p.y);
      if (p.tipo === "pomar" && d <= RAIO_BONUS) bf = 2.2;
      if (p.tipo === "banheira" && d <= RAIO_BONUS) bh = 2.2;
      if (p.tipo === "carrossel" && d <= RAIO_BONUS) bd = 2.2;
      if (p.tipo === "cabana" && d <= RAIO_CABANA) cabana = true;
    }
    const fator = mult * (cabana ? 0.45 : 1) * (b.doente ? 2 : 1);
    b.st.fome = clamp(b.st.fome + (bf - DECAY_FOME * fator) * lim, 0, 100);
    b.st.hig = clamp(b.st.hig + (bh - DECAY_HIG * fator) * lim, 0, 100);
    b.st.div = clamp(b.st.div + (bd - DECAY_DIV * fator) * lim, 0, 100);
    const zerado = b.st.fome <= 0 || b.st.hig <= 0 || b.st.div <= 0;
    if (zerado && segundos > 300 && Math.random() < 0.55) { mortos.push(b.nome); matar(b, "a espera foi longa demais"); }
  }
  const h = Math.floor(segundos / 3600), m = Math.floor((segundos % 3600) / 60);
  const quanto = h > 0 ? `${h}h${m}min` : `${m}min`;
  addLog(`Você ficou fora por ${quanto}. O tempo passou aqui também.`, "evento");
  if (segundos > 3600 && S.bands.length) {
    const b = S.bands[Math.floor(Math.random() * S.bands.length)];
    b.fala = { txt: "Você voltou… a gente contou cada segundo.", t: 8, dark: false };
  }
  if (mortos.length) toast(`Enquanto você esteve fora, ${mortos.length} bandolete(s) partiram.`, "ruim");
}

/** 24h+ de abandono: cenário devastado e a pergunta que não quer calar */
function devastar() {
  const sobreviventes: Band[] = [];
  for (const b of [...S.bands]) {
    if (Math.random() < 0.65) matar(b, "o abandono");
    else { b.st.fome = rnd(4, 22); b.st.hig = rnd(4, 22); b.st.div = rnd(2, 15); b.doente = S.pol[idx(Math.floor(b.x), Math.floor(b.y))] > 25; sobreviventes.push(b); }
  }
  // espalha mais poluição enquanto "ninguém olhava"
  for (let i = 0; i < S.pol.length; i++) if (S.pol[i] > 0) S.pol[i] = Math.min(100, S.pol[i] + 30);
  addLog("Você os deixou sozinhos por mais de 24 horas. O vale mudou.", "morte");
  const quem = sobreviventes[0];
  setTimeout(() => {
    if (quem) quem.fala = { txt: "Você nos abandonou. Por quê?", t: 999, dark: true };
    modalSombrio("ELES ESPERARAM", "Mais de um dia se passou no vale. Corpos cinzentos pontilham a grama onde antes havia dança. Um único bandolete caminha entre eles e olha diretamente para você.");
    disparaGlitch();
  }, 600);
}

/* ---------------------------------------------------------------------------
 * 7. SIMULAÇÃO
 * -------------------------------------------------------------------------*/
function addLog(txt: string, cls: string) {
  S.log.unshift({ h: hora(), txt, cls });
  if (S.log.length > 60) S.log.pop();
  renderDiario();
}

function explode(x: number, y: number, cor: string, n: number, grav = 3) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), v = rnd(1.5, 5);
    R.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, vida: 0, total: rnd(0.5, 1.1), cor, tam: rnd(1.5, 3.5), grav });
  }
  if (R.parts.length > 400) R.parts.splice(0, R.parts.length - 400);
}
function floatTxt(x: number, y: number, txt: string, cor: string) {
  R.floats.push({ x, y, txt, cor, t: 0 });
}

function matar(b: Band, causa: string) {
  const i = S.bands.indexOf(b);
  if (i === -1) return;
  S.bands.splice(i, 1);
  S.corpos.push({ x: b.x, y: b.y, t: 0, nome: b.nome });
  if (S.corpos.length > 40) S.corpos.shift();
  S.mortes++;
  explode(b.x + 0.5, b.y + 0.3, "#8a8a9a", 10, 1);
  SFX.morte();
  addLog(`${b.nome} morreu. Causa: ${causa}.`, "morte");
  if (R.sel === b) R.sel = null;
  R.grupo = R.grupo.filter(g => g !== b);
  flashVermelho();
  salvaJogo("morte");
}

function flashVermelho() {
  if (U.flash) { U.flash.style.opacity = "0.22"; setTimeout(() => { if (U.flash) U.flash.style.opacity = "0"; }, 140); }
}

/** Núcleo da simulação — roda a cada frame com dt já multiplicado pela velocidade */
function simula(dt: number) {
  S.tempo += dt;
  const n = S.bands.length;
  const mult = multDecaimento();
  const emGreve = S.tempo < S.revolAte;

  // — Fase 4: frases existenciais + glitches —
  if (S.fase >= 4 && n > 0) {
    R.bolhaT -= dt;
    if (R.bolhaT <= 0) {
      R.bolhaT = rnd(16, 40);
      const b = S.bands[Math.floor(Math.random() * n)];
      const sombria = Math.random() < 0.75;
      const lista = sombria ? FRASES_SOMBRIAS : BALBUCIOS;
      const txt = lista[Math.floor(Math.random() * lista.length)];
      b.fala = { txt, t: sombria ? 7.5 : 4, dark: sombria };
      if (sombria) { addLog(`${b.nome}: “${txt}”`, "sombrio"); SFX.glitch(); }
    }
    R.proxGlitch -= dt;
    if (R.proxGlitch <= 0) { R.proxGlitch = rnd(35, 80); disparaGlitch(); }
  } else {
    // balbucios fofos nas fases iniciais
    R.bolhaT -= dt;
    if (R.bolhaT <= 0 && n > 0) {
      R.bolhaT = rnd(10, 22);
      const b = S.bands[Math.floor(Math.random() * n)];
      b.fala = { txt: BALBUCIOS[Math.floor(Math.random() * BALBUCIOS.length)], t: 3.2, dark: false };
    }
  }

  // — movimentos, status, falas, morte —
  for (const b of [...S.bands]) {
    b.idade += dt;
    b.proxBlink -= dt;
    if (b.proxBlink <= 0) { b.blink = 0.14; b.proxBlink = rnd(2, 7); }
    if (b.blink > 0) b.blink -= dt;
    if (b.fala) { b.fala.t -= dt; if (b.fala.t <= 0) b.fala = null; }

    // movimento aleatório pelo grid (parados durante a revolução)
    if (!emGreve && !b.strike) {
      const chegou = Math.abs(b.tx - b.x) < 0.08 && Math.abs(b.ty - b.y) < 0.08;
      if (chegou && Math.random() < dt * 0.5) {
        let nx = Math.floor(rnd(0, GW)), ny = Math.floor(rnd(0, GH));
        if (S.pol[idx(nx, ny)] > 25 && Math.random() < 0.65) { nx = Math.floor(rnd(0, GW)); ny = Math.floor(rnd(0, GH)); }
        b.tx = nx; b.ty = ny;
      }
      const dx = b.tx - b.x, dy = b.ty - b.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.05) {
        const v = 1.5 * dt;
        b.x += (dx / d) * Math.min(v, d);
        b.y += (dy / d) * Math.min(v, d);
      }
    }

    // bônus passivos de estruturas próximas
    let bf = 0, bh = 0, bd = 0, protegido = false;
    for (const p of S.predios) {
      const d = dist(b.x, b.y, p.x, p.y);
      if (p.tipo === "pomar" && d <= RAIO_BONUS) bf = 2.4;
      else if (p.tipo === "banheira" && d <= RAIO_BONUS) bh = 2.4;
      else if (p.tipo === "carrossel" && d <= RAIO_BONUS) bd = 2.4;
      if (p.tipo === "cabana" && d <= RAIO_CABANA) protegido = true;
    }

    // decaimento (acelera com a população; doença dobra; cabana protege)
    const fator = mult * (b.doente ? 2 : 1) * (protegido ? 0.45 : 1);
    b.st.fome = clamp(b.st.fome + (bf - DECAY_FOME * fator) * dt, 0, 100);
    b.st.hig = clamp(b.st.hig + (bh - DECAY_HIG * fator) * dt, 0, 100);
    b.st.div = clamp(b.st.div + (bd - DECAY_DIV * fator) * dt, 0, 100);

    // doença por poluição / cura em solo limpo
    const bx = Math.floor(b.x), by = Math.floor(b.y);
    if (S.pol[idx(clamp(bx, 0, GW - 1), clamp(by, 0, GH - 1))] > 25) {
      if (!b.doente) { b.doente = true; addLog(`${b.nome} adoeceu na área poluída.`, "evento"); }
      b.curaT = 0;
    } else if (b.doente) {
      b.curaT += dt;
      if (b.curaT > 8) { b.doente = false; floatTxt(b.x + 0.5, b.y - 0.6, "curado!", "#7dff5a"); }
    }

    // reprodução: todos os status > 70 por 10s consecutivos (com cooldown pós-divisão)
    if (b.humor < 0) b.humor += dt; // ainda se recuperando da última divisão
    else if (b.st.fome > 70 && b.st.hig > 70 && b.st.div > 70) b.humor += dt;
    else b.humor = 0; // se algum status cair, o brilho se apaga
    if (b.humor >= 10 && S.bands.length < POP_CAP) reproduz(b);

    // morte: qualquer status zerado por 20s
    if (b.st.fome <= 0 || b.st.hig <= 0 || b.st.div <= 0) {
      b.morteT += dt;
      if (b.morteT > 20) {
        const causa = b.st.fome <= 0 ? "fome" : b.st.hig <= 0 ? "doença e sujeira" : "tristeza profunda";
        matar(b, causa);
        continue;
      }
    } else b.morteT = 0;
  }

  // — estruturas: fábrica produz gemas e polui —
  R.poluiT += dt;
  for (const p of S.predios) {
    p.t += dt;
    if (p.tipo === "fabrica" && p.t >= 8) {
      p.t = 0;
      if (S.res.madeira >= 2 && S.res.pedra >= 2 && S.res.gemas < 999) {
        S.res.madeira -= 2; S.res.pedra -= 2; S.res.gemas += 1;
        floatTxt(p.x + 0.5, p.y - 0.7, "+1 gema", "#ff5ad1");
      }
    }
  }
  if (R.poluiT >= 5) {
    R.poluiT = 0;
    // fábricas sujam células próximas
    for (const p of S.predios) if (p.tipo === "fabrica") {
      for (let k = 0; k < 3; k++) {
        const x = clamp(p.x + Math.floor(rnd(-2, 3)), 0, GW - 1);
        const y = clamp(p.y + Math.floor(rnd(-2, 3)), 0, GH - 1);
        if (Math.random() < 0.5) S.pol[idx(x, y)] = Math.min(100, S.pol[idx(x, y)] + 25);
      }
      // fumaça
      R.parts.push({ x: p.x + 0.2, y: p.y - 0.6, vx: rnd(-0.2, 0.2), vy: -1.2, vida: 0, total: rnd(1.5, 2.6), cor: "#9a86c9", tam: rnd(3, 6), grav: -0.2 });
    }
    // a poluição se espalha sozinha, lentamente
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const i = idx(x, y);
      if (S.pol[i] > 40 && Math.random() < 0.12) {
        const nx = clamp(x + Math.floor(rnd(-1, 2)), 0, GW - 1);
        const ny = clamp(y + Math.floor(rnd(-1, 2)), 0, GH - 1);
        S.pol[idx(nx, ny)] = Math.min(100, S.pol[idx(nx, ny)] + 10);
      }
    }
    // morte em massa se a poluição passar de 30% do grid
    const polPct = polucaoPct();
    if (polPct > 0.3 && S.bands.length > 0) {
      R.massaT += 5;
      if (R.massaT >= 5) {
        R.massaT = 0;
        const vitimas = S.bands.filter(b => b.doente);
        const alvo = vitimas[0] || S.bands[Math.floor(Math.random() * S.bands.length)];
        if (alvo) { matar(alvo, "o ar envenenado"); SFX.alarme(); }
      }
    }
  }

  // — natureza: árvores e rochas renascem (até um limite) —
  R.cresceT += dt;
  if (R.cresceT >= 8) {
    R.cresceT = 0;
    if (S.arvores.length < 30 && Math.random() < 0.3) {
      const c = casaAleatoria();
      if (S.pol[idx(c.x, c.y)] < 20) S.arvores.push(c);
    }
    if (S.rochas.length < 14 && Math.random() < 0.22) {
      const c = casaAleatoria();
      if (S.pol[idx(c.x, c.y)] < 20) S.rochas.push({ ...c, gem: Math.random() < 0.15 }); // às vezes nasce uma rocha-gema
    }
  }

  // — corpos se decompõem —
  for (const c of [...S.corpos]) { c.t += dt; if (c.t > 90) S.corpos.splice(S.corpos.indexOf(c), 1); }

  // — eventos a cada 100 bandoletes —
  if (S.bands.length >= S.marcoPop) { disparaEvento(); S.marcoPop += 100; }

  // — transições de fase —
  const temFabrica = S.predios.some(p => p.tipo === "fabrica");
  let fase = S.ovo.ativo ? 1 : 2;
  if (temFabrica || S.tempo > 1800) fase = 3;
  if (S.bands.length >= 50) fase = 4;
  if (fase !== S.fase) {
    S.fase = fase;
    const titulos: Record<number, string> = { 2: "FASE 2 — A COLÔNIA. Eles se multiplicam. O vale fica pequeno.", 3: "FASE 3 — A MÁQUINA. Progresso tem um preço. Quem paga?", 4: "FASE 4 — A CONSCIÊNCIA. Eles começaram a fazer perguntas." };
    addLog(titulos[fase], "evento");
    toast(titulos[fase], fase >= 3 ? "ruim" : "bom");
    if (fase >= 3) disparaGlitch();
    salvaJogo("fase");
  }
}

function polucaoPct(): number {
  let c = 0;
  for (let i = 0; i < S.pol.length; i++) if (S.pol[i] > 25) c++;
  return c / S.pol.length;
}

function reproduz(b: Band) {
  b.humor = -60; // cooldown de 60s antes de poder reproduzir de novo
  // encontra casa vizinha livre
  let x = Math.floor(b.x), y = Math.floor(b.y);
  for (let t = 0; t < 30; t++) {
    const nx = clamp(x + Math.floor(rnd(-1, 2)), 0, GW - 1);
    const ny = clamp(y + Math.floor(rnd(-1, 2)), 0, GH - 1);
    if (livre(nx, ny) && !S.bands.some(o => Math.floor(o.x) === nx && Math.floor(o.y) === ny)) { x = nx; y = ny; break; }
  }
  const filho = novoBandolete(x + 0.2, y + 0.2, b.gen + 1);
  filho.idade = 0;
  S.bands.push(filho);
  S.nascimentos++;
  explode(b.x + 0.5, b.y + 0.3, "#ffd23f", 18, 1.5);
  explode(b.x + 0.5, b.y + 0.3, "#ff5ad1", 8, 1.5);
  SFX.reproduz();
  addLog(`${b.nome} brilhou e se dividiu! ${filho.nome} (geração ${filho.gen}) chegou.`, "vida");
  floatTxt(b.x + 0.5, b.y - 0.6, "nasceu " + filho.nome, "#7dff5a");
  salvaJogo("nascimento");
}

function disparaEvento() {
  const tipo = ["praga", "terremoto", "revolucao"][Math.floor(Math.random() * 3)];
  disparaGlitch();
  if (tipo === "praga") {
    let c = 0;
    for (const b of S.bands) if (Math.random() < 0.3) { b.doente = true; c++; }
    addLog(`PRAGA — uma doença varre o vale. ${c} bandoletes adoeceram.`, "evento");
    toast("Uma praga se espalhou pelo vale…", "ruim");
    SFX.alarme();
  } else if (tipo === "terremoto") {
    tremer(1200);
    const alvos = S.predios.filter(() => true).sort(() => Math.random() - 0.5).slice(0, 2);
    for (const p of alvos) {
      explode(p.x + 0.5, p.y + 0.3, "#b9c4d6", 20);
      S.predios.splice(S.predios.indexOf(p), 1);
    }
    addLog(`TERREMOTO — o chão tremeu. ${alvos.length ? alvos.map(a => CUSTOS[a.tipo].nome).join(" e ") + " desabaram." : "Nada foi destruído… desta vez."}`, "evento");
    toast("TERREMOTO!", "ruim");
    SFX.alarme();
  } else {
    S.revolAte = S.tempo + 60;
    for (const b of S.bands) if (Math.random() < 0.5) b.fala = { txt: "NÓS NÃO SOMOS MÁQUINAS.", t: 6, dark: true };
    addLog("REVOLUÇÃO — os bandoletes cruzaram os braços. Por 1 minuto, ninguém obedece.", "evento");
    toast("Os bandoletes se recusam a trabalhar por 1 minuto.", "ruim");
    SFX.glitch();
  }
}

function disparaGlitch() {
  R.glitchT = 0.5;
  SFX.glitch();
  if (U.root) {
    U.root.classList.add("glitch");
    setTimeout(() => U.root?.classList.remove("glitch"), 520);
  }
}
function tremer(ms: number) {
  if (U.root) {
    U.root.classList.add("treme");
    setTimeout(() => U.root?.classList.remove("treme"), ms || 420);
  }
}

/* ---------------------------------------------------------------------------
 * 8. ENTRADA — ponteiro (mouse/toque), seleção em grupo, construção
 * -------------------------------------------------------------------------*/
let canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D;
let TS = 28, OX = 0, OY = 0; // tamanho da célula e origem do grid na tela

function telaParaCell(px: number, py: number) {
  const r = canvas.getBoundingClientRect();
  const x = (px - r.left - OX) / TS, y = (py - r.top - OY) / TS;
  return { x, y, cx: Math.floor(x), cy: Math.floor(y), dentro: x >= 0 && y >= 0 && x < GW && y < GH };
}

function bandEm(x: number, y: number): Band | null {
  let melhor: Band | null = null, md = 0.62;
  for (const b of S.bands) {
    const d = Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y); // centro da célula
    if (d < md) { md = d; melhor = b; }
  }
  return melhor;
}

function aoClicarMundo(px: number, py: number, shift: boolean) {
  const c = telaParaCell(px, py);
  if (!c.dentro) return;
  const fx = c.x, fy = c.y;

  // modo construção: tenta posicionar a estrutura
  if (R.construindo) {
    tentaConstruir(R.construindo, c.cx, c.cy);
    return;
  }

  // 1) bandolete?
  const b = bandEm(fx, fy);
  if (b) {
    if (shift) {
      if (R.grupo.includes(b)) R.grupo = R.grupo.filter(g => g !== b);
      else R.grupo.push(b);
      SFX.clique();
    } else {
      R.sel = b; R.grupo = [];
      abreMenu(b);
      SFX.clique();
    }
    return;
  }

  // 2) corpo? (enterrar)
  const corpo = S.corpos.find(k => Math.hypot(k.x + 0.5 - fx, k.y + 0.5 - fy) < 0.6);
  if (corpo) {
    explode(corpo.x + 0.5, corpo.y + 0.5, "#6f6397", 8, 1);
    S.corpos.splice(S.corpos.indexOf(corpo), 1);
    addLog(`${corpo.nome} foi enterrado sob uma pequena pedra. Descanse.`, "normal");
    tone(220, 0.3, "triangle", 0.04, -80);
    return;
  }

  // 3) árvore?
  const ar = S.arvores.find(a => Math.abs(a.x + 0.5 - fx) < 0.7 && Math.abs(a.y + 0.5 - fy) < 0.85);
  if (ar) { cortaArvores(ar); return; }

  // 4) rocha?
  const ro = S.rochas.find(a => Math.abs(a.x + 0.5 - fx) < 0.7 && Math.abs(a.y + 0.5 - fy) < 0.7);
  if (ro) { quebraRochas(ro); return; }

  // 5) ovo? (clique para chocar)
  if (S.ovo.ativo && Math.hypot(EX + 0.5 - fx, EY + 0.5 - fy) < 1.1) {
    S.ovo.cliques++;
    S.ovo.treme = 0.5;
    SFX.ovo();
    explode(fx, fy, "#fff6d8", 4, 1.5);
    if (S.ovo.cliques >= 8) eclode();
    else if (S.ovo.cliques === 4) addLog("O ovo rachou. Algo se mexe lá dentro… quer sair.", "evento");
    return;
  }

  // 6) nada: limpa seleção (o arrasto é iniciado no pointermove)
  R.sel = null; fechaMenu();
  if (!shift) R.grupo = [];
}

function cortaArvores(primeira: { x: number; y: number }) {
  const alvos = [primeira];
  if (S.serra) {
    for (const a of S.arvores) {
      if (a !== primeira && alvos.length < 3 && dist(a.x, a.y, primeira.x, primeira.y) <= 2) alvos.push(a);
    }
  }
  for (const a of alvos) {
    S.arvores.splice(S.arvores.indexOf(a), 1);
    S.res.madeira += 2;
    explode(a.x + 0.5, a.y + 0.3, "#c98a4b", 8, 2);
    explode(a.x + 0.5, a.y + 0.1, "#3f8f4f", 8, 1.5);
    floatTxt(a.x + 0.5, a.y - 0.4, "+2 madeira", "#c98a4b");
  }
  SFX.cortar();
  salvaJogo("coleta");
}

function quebraRochas(primeira: { x: number; y: number; gem: boolean }) {
  const alvos = [primeira];
  if (S.martelo) {
    for (const r of S.rochas) {
      if (r !== primeira && alvos.length < 3 && dist(r.x, r.y, primeira.x, primeira.y) <= 2) alvos.push(r);
    }
  }
  for (const r of alvos) {
    S.rochas.splice(S.rochas.indexOf(r), 1);
    S.res.pedra += 3;
    explode(r.x + 0.5, r.y + 0.3, "#b9c4d6", 8, 2);
    floatTxt(r.x + 0.5, r.y - 0.4, "+3 pedra", "#b9c4d6");
    if (r.gem) {
      S.res.gemas += 1;
      explode(r.x + 0.5, r.y, "#ff5ad1", 14, 1.5);
      floatTxt(r.x + 0.5, r.y - 0.9, "+1 GEMA", "#ff5ad1");
      SFX.gema();
      addLog("Uma gema rosa pulsava dentro da rocha. Ela é… quente.", "evento");
    }
  }
  SFX.pedra();
  salvaJogo("coleta");
}

function tentaConstruir(tipo: TipoPredio, x: number, y: number) {
  const custo = CUSTOS[tipo];
  if (!livre(x, y)) { toast("Aqui não dá para construir.", "ruim"); SFX.erro(); return; }
  if (S.res.madeira < custo.m || S.res.pedra < custo.p || S.res.gemas < custo.g) {
    toast("Recursos insuficientes.", "ruim"); SFX.erro(); return;
  }
  S.res.madeira -= custo.m; S.res.pedra -= custo.p; S.res.gemas -= custo.g;
  S.predios.push({ id: S.nextId++, tipo, x, y, t: 0 });
  explode(x + 0.5, y + 0.5, "#ffd23f", 14, 2);
  SFX.construir();
  addLog(`${custo.nome} construído. ${tipo === "fabrica" ? "As engrenagens giram. A fumaça sobe. Algo muda no ar." : "Os bandoletes se aproximam, curiosos."}`, tipo === "fabrica" ? "evento" : "normal");
  toast(`${custo.nome} pronto!`, "bom");
  R.construindo = null;
  document.querySelectorAll(".bdl-item").forEach(el => el.classList.remove("ativo"));
  salvaJogo("construcao");
}

/** Ações manuais (menu do bandolete / painel / grupo) */
function alimentar(b: Band) { b.st.fome = clamp(b.st.fome + ALIMENTA, 0, 100); explode(b.x + 0.5, b.y, "#ffb02e", 7, 1.5); floatTxt(b.x + 0.5, b.y - 0.6, "+30 fome", "#ffb02e"); SFX.comer(); salvaJogo("acao"); }
function banhar(b: Band) { b.st.hig = clamp(b.st.hig + ALIMENTA, 0, 100); explode(b.x + 0.5, b.y, "#41d8ff", 9, 1); floatTxt(b.x + 0.5, b.y - 0.6, "+30 higiene", "#41d8ff"); SFX.banho(); salvaJogo("acao"); }
function brincar(b: Band) { b.st.div = clamp(b.st.div + ALIMENTA, 0, 100); explode(b.x + 0.5, b.y, "#ff5ad1", 9, 1.5); floatTxt(b.x + 0.5, b.y - 0.6, "+30 diversão", "#ff5ad1"); SFX.brincar(); salvaJogo("acao"); }

function acaoGrupo(fn: (b: Band) => void) {
  for (const b of R.grupo) fn(b);
  if (R.grupo.length) toast(`Ação aplicada a ${R.grupo.length} bandoletes.`, "bom");
}

/* ---------------------------------------------------------------------------
 * 9. INTERFACE — construção do DOM, painéis, diário, modais, toasts
 * -------------------------------------------------------------------------*/
const U: Record<string, HTMLElement | null> = {};

const ICONES = {
  bandolete: `<svg viewBox="0 0 16 16"><circle cx="8" cy="9" r="6" fill="#ffd23f"/><circle cx="6" cy="8" r="1.8" fill="#fff"/><circle cx="10" cy="8" r="1.8" fill="#fff"/><circle cx="6.4" cy="8.3" r=".8" fill="#1a1030"/><circle cx="10.4" cy="8.3" r=".8" fill="#1a1030"/><rect x="4" y="14" width="2" height="2" fill="#b98a00"/><rect x="10" y="14" width="2" height="2" fill="#b98a00"/></svg>`,
  madeira: `<svg viewBox="0 0 16 16"><rect x="2" y="6" width="12" height="4" fill="#c98a4b"/><rect x="2" y="6" width="12" height="1.4" fill="#e0a766"/><circle cx="12.6" cy="8" r="1.2" fill="#8a5a2b"/></svg>`,
  pedra: `<svg viewBox="0 0 16 16"><polygon points="3,12 5,5 11,4 14,9 11,13 5,13" fill="#b9c4d6"/><polygon points="5,5 11,4 9,8 6,8" fill="#dde5f0"/></svg>`,
  gema: `<svg viewBox="0 0 16 16"><polygon points="8,2 13,6 8,14 3,6" fill="#ff5ad1"/><polygon points="8,2 13,6 8,6" fill="#ff9de4"/><polygon points="3,6 8,6 8,14" fill="#d13aab"/></svg>`,
};

function montaUI(root: HTMLElement) {
  root.innerHTML = `
  <div id="bdl" class="scan">
    <div id="bdl-fundo"></div>
    <canvas id="bdl-canvas"></canvas>
    <div id="bdl-vig"></div>
    <div id="bdl-flash"></div>

    <header id="bdl-topo">
      <div id="bdl-logo" class="px">${ICONES.bandolete}<span>BANDOLETES</span></div>
      <div class="bdl-chip" id="bdl-chip-pop" title="População">${ICONES.bandolete}<b id="bdl-pop">0</b><span style="color:#6f6397" id="bdl-mortes"></span></div>
      <div class="bdl-chip" id="bdl-fase">FASE 1</div>
      <div class="bdl-chip oculta-m" title="Madeira">${ICONES.madeira}<b id="bdl-mad">0</b></div>
      <div class="bdl-chip oculta-m" title="Pedra">${ICONES.pedra}<b id="bdl-ped">0</b></div>
      <div class="bdl-chip oculta-m" title="Gemas">${ICONES.gema}<b id="bdl-gem">0</b></div>
      <div class="esp"></div>
      <div id="bdl-sync" class="local"><i></i>Offline (salvo localmente)</div>
      <button class="bdl-btn mini" id="bdl-som" title="Música ambiente">♪ OFF</button>
      <button class="bdl-btn mini" id="bdl-painel-btn" title="Abrir/fechar painel">☰</button>
      <div id="bdl-gbtn" title="Login com Google"></div>
    </header>

    <aside id="bdl-painel">
      <div class="bdl-sec">
        <h3>SELEÇÃO</h3>
        <div id="bdl-sel-vazio">Clique num bandolete para cuidar dele.<br>Arraste no chão para selecionar vários.</div>
        <div id="bdl-sel-card">
          <div id="bdl-sel-head">
            <canvas id="bdl-retrato" width="62" height="62"></canvas>
            <div>
              <div id="bdl-sel-nome">—</div>
              <div id="bdl-sel-meta">—</div>
              <div id="bdl-sel-doente" style="display:none;color:#9fdc6a;font-size:15px">DOENTE — precisa de solo limpo</div>
            </div>
          </div>
          <div id="bdl-barras"></div>
          <div id="bdl-sel-acoes">
            <button class="bdl-btn mini amarelo" data-acao="fome">Alimentar</button>
            <button class="bdl-btn mini" data-acao="hig" style="border-color:#41d8ff;color:#41d8ff">Banho</button>
            <button class="bdl-btn mini rosa" data-acao="div">Brincar</button>
          </div>
          <div id="bdl-sel-alerta">ESTÁ MORRENDO — AJUDE!</div>
        </div>
        <div id="bdl-grupo-info" style="display:none;margin-top:8px;font-size:16px;color:#ff5ad1"></div>
      </div>

      <div class="bdl-sec">
        <h3>CONSTRUIR</h3>
        <div class="bdl-grade" id="bdl-build"></div>
      </div>

      <div class="bdl-sec">
        <h3>FERRAMENTAS</h3>
        <div class="bdl-grade" id="bdl-tools"></div>
      </div>

      <div id="bdl-diario"><h3 class="px" style="font-size:8px;color:#8f7bd8;margin:2px 0 6px;letter-spacing:1px">DIÁRIO DO VALE</h3><ul id="bdl-log"></ul></div>

      <div id="bdl-controles">
        <button class="bdl-btn mini" id="bdl-pausa">Pausar</button>
        <div id="bdl-vel"><button data-v="1" class="on">1x</button><button data-v="2">2x</button><button data-v="5">5x</button></div>
        <button class="bdl-btn mini verde" id="bdl-salvar">Salvar</button>
        <button class="bdl-btn mini" id="bdl-carregar">Carregar</button>
        <button class="bdl-btn mini perigo" id="bdl-novo">Novo</button>
      </div>
    </aside>
    <button class="bdl-btn mini" id="bdl-abre-painel">☰ PAINEL</button>

    <div id="bdl-menu">
      <button class="bdl-btn amarelo" data-m="fome">◈ Alimentar</button>
      <button class="bdl-btn" data-m="hig" style="border-color:#41d8ff;color:#41d8ff">◈ Dar banho</button>
      <button class="bdl-btn rosa" data-m="div">◈ Brincar</button>
    </div>
    <div id="bdl-grupo">
      <span id="bdl-grupo-n">0 selecionados</span>
      <button class="bdl-btn mini amarelo" data-g="fome">Alimentar</button>
      <button class="bdl-btn mini" data-g="hig" style="border-color:#41d8ff;color:#41d8ff">Banho</button>
      <button class="bdl-btn mini rosa" data-g="div">Brincar</button>
      <button class="bdl-btn mini perigo" data-g="x">✕</button>
    </div>

    <div id="bdl-toasts"></div>
    <div id="bdl-modal"><div class="cartao"><h2 id="bdl-m-t"></h2><p id="bdl-m-p"></p><div class="btns" id="bdl-m-b"></div></div></div>
  </div>`;

  // referências rápidas
  (["bdl", "bdl-canvas", "bdl-pop", "bdl-mortes", "bdl-fase", "bdl-mad", "bdl-ped", "bdl-gem",
    "bdl-sync", "bdl-som", "bdl-painel", "bdl-sel-vazio", "bdl-sel-card", "bdl-sel-nome", "bdl-sel-meta",
    "bdl-sel-doente", "bdl-barras", "bdl-sel-alerta", "bdl-grupo-info", "bdl-build", "bdl-tools", "bdl-log",
    "bdl-pausa", "bdl-salvar", "bdl-carregar", "bdl-novo", "bdl-menu", "bdl-grupo", "bdl-grupo-n",
    "bdl-toasts", "bdl-modal", "bdl-m-t", "bdl-m-p", "bdl-m-b", "bdl-flash", "bdl-vig", "bdl-gbtn",
    "bdl-retrato", "bdl-painel-btn", "bdl-abre-painel", "bdl-vel"] as const).forEach(id => { U[id.replace("bdl-", "")] = document.getElementById(id); });
  U.root = document.getElementById("bdl");

  // em telas pequenas o painel começa recolhido para mostrar o vale
  if (window.matchMedia("(max-width:860px)").matches) U.painel!.classList.add("fechado");

  // — barras de status da seleção —
  U.barras!.innerHTML = [["fome", "FOME"], ["hig", "HIGIENE"], ["div", "DIVERSÃO"]]
    .map(([k, l]) =>
      `<div class="bdl-barra"><label><span>${l}</span><span id="bdl-v-${k}">100</span></label><div class="trilho"><i class="bdl-cor-${k}" id="bdl-b-${k}"></i></div></div>`)
    .join("");

  // — grade de construção —
  U.build!.innerHTML = (Object.keys(CUSTOS) as TipoPredio[]).map(t => {
    const c = CUSTOS[t];
    return `<button class="bdl-item" data-build="${t}" title="${c.desc}">
      <b>${c.nome}</b><span>${c.desc}</span>
      <div class="custo">
        <i class="c-mad">${ICONES.madeira}${c.m}</i>
        <i class="c-ped">${ICONES.pedra}${c.p}</i>
        ${c.g ? `<i class="c-gem">${ICONES.gema}${c.g}</i>` : ""}
      </div></button>`;
  }).join("");

  // — ferramentas —
  U.tools!.innerHTML = `
    <button class="bdl-item" data-tool="serra" title="Corta até 3 árvores de uma vez">
      <b>Motosserra</b><span>corta 3 árvores por clique</span>
      <div class="custo"><i class="c-mad">${ICONES.madeira}25</i><i class="c-ped">${ICONES.pedra}15</i></div>
    </button>
    <button class="bdl-item" data-tool="martelo" title="Quebra até 3 rochas de uma vez">
      <b>Martelo Perfurante</b><span>quebra 3 rochas por clique</span>
      <div class="custo"><i class="c-mad">${ICONES.madeira}25</i><i class="c-ped">${ICONES.pedra}25</i><i class="c-gem">${ICONES.gema}2</i></div>
    </button>`;

  /* ------------------------- ligações de eventos ------------------------- */
  canvas = U.canvas as HTMLCanvasElement;
  ctx = canvas.getContext("2d")!;

  let downPos: { x: number; y: number; t: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    ctxAudio(); // desbloqueia o áudio no primeiro gesto
    downPos = { x: e.clientX, y: e.clientY, t: Date.now() };
    canvas.setPointerCapture(e.pointerId);
    R.mouse = telaParaCell(e.clientX, e.clientY);
    // o clique real é tratado no pointerup (para permitir arrasto)
  });
  canvas.addEventListener("pointermove", (e) => {
    R.mouse = telaParaCell(e.clientX, e.clientY);
    if (downPos && R.arrasto && R.arrasto.movendo) { R.arrasto.x1 = R.mouse.x; R.arrasto.y1 = R.mouse.y; }
    else if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 8 && !R.construindo) {
      // começa seleção em grupo
      const c0 = telaParaCell(downPos.x, downPos.y);
      R.arrasto = { x0: c0.x, y0: c0.y, x1: R.mouse.x, y1: R.mouse.y, movendo: true };
      fechaMenu();
    }
  });
  canvas.addEventListener("pointerup", (e) => {
    const dp = downPos; downPos = null;
    if (R.arrasto && R.arrasto.movendo) {
      // conclui seleção em grupo
      const r = R.arrasto; R.arrasto = null;
      const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1);
      const y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
      R.grupo = S.bands.filter(b => b.x >= x0 && b.x <= x1 && b.y >= y0 && b.y <= y1);
      R.sel = null;
      if (R.grupo.length) { SFX.clique(); toast(`${R.grupo.length} bandoletes selecionados.`, "bom"); }
      return;
    }
    R.arrasto = null;
    if (dp && Date.now() - dp.t < 600) aoClicarMundo(e.clientX, e.clientY, e.shiftKey);
  });
  canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); cancelaConstrucao(); });

  // botões do menu flutuante + painel + grupo
  const acao = (tipo: string, alvo: Band | null) => {
    if (!alvo) return;
    if (tipo === "fome") alimentar(alvo);
    else if (tipo === "hig") banhar(alvo);
    else if (tipo === "div") brincar(alvo);
  };
  document.querySelectorAll<HTMLElement>("[data-m]").forEach(el =>
    el.addEventListener("click", () => acao(el.dataset.m!, R.sel)));
  document.querySelectorAll<HTMLElement>("[data-acao]").forEach(el =>
    el.addEventListener("click", () => acao(el.dataset.acao!, R.sel)));
  document.querySelectorAll<HTMLElement>("[data-g]").forEach(el =>
    el.addEventListener("click", () => {
      if (el.dataset.g === "x") { R.grupo = []; return; }
      acaoGrupo(b => acao(el.dataset.g!, b));
    }));

  // construção
  U.build!.querySelectorAll<HTMLElement>("[data-build]").forEach(el =>
    el.addEventListener("click", () => {
      const t = el.dataset.build as TipoPredio;
      if (R.construindo === t) { cancelaConstrucao(); return; }
      R.construindo = t;
      U.build!.querySelectorAll(".bdl-item").forEach(i => i.classList.remove("ativo"));
      el.classList.add("ativo");
      toast(`Clique no chão para posicionar: ${CUSTOS[t].nome} (ESC cancela)`, "bom");
      SFX.clique();
    }));

  // ferramentas
  U.tools!.querySelectorAll<HTMLElement>("[data-tool]").forEach(el =>
    el.addEventListener("click", () => compraFerramenta(el.dataset.tool as "serra" | "martelo")));

  // controles
  U.pausa!.addEventListener("click", () => {
    S.pausado = !S.pausado;
    (U.pausa as HTMLButtonElement).textContent = S.pausado ? "Retomar" : "Pausar";
    U.pausa!.classList.toggle("on", S.pausado);
    SFX.clique();
  });
  U.vel!.querySelectorAll("button").forEach(b =>
    b.addEventListener("click", () => {
      S.vel = Number((b as HTMLButtonElement).dataset.v);
      U.vel!.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      SFX.clique();
    }));
  U.salvar!.addEventListener("click", () => { salvaJogo("manual"); toast(R.google.logado ? "Progresso salvo na nuvem." : "Progresso salvo neste navegador.", "bom"); });
  U.carregar!.addEventListener("click", async () => {
    if (R.google.logado) {
      const ok = await carregarDaNuvem();
      toast(ok ? "Salvamento da nuvem carregado." : "Nenhum save mais recente na nuvem.", ok ? "bom" : "ruim");
    } else {
      const ls = localStorage.getItem(LS_KEY);
      if (ls && aplicaSave(ls)) toast("Salvamento local carregado.", "bom");
      else toast("Nenhum save local encontrado.", "ruim");
    }
    renderDiario();
  });
  U.novo!.addEventListener("click", () => {
    modal("RECOMEÇAR?", "Todo o vale será apagado. Os bandoletes atuais — cada nome, cada geração — deixará de existir. Eles não vão entender o porquê.", [
      { label: "Cancelar", cls: "", fn: () => fechaModal() },
      { label: "Apagar tudo", cls: "perigo", fn: () => { fechaModal(); novoJogo(); salvaJogo("novo"); renderDiario(); toast("Um novo ovo pulsa no vale.", "bom"); } },
    ]);
  });
  U.som!.addEventListener("click", () => {
    if (R.musica) { desligaMusica(); (U.som as HTMLButtonElement).textContent = "♪ OFF"; U.som!.classList.remove("on"); }
    else { ligaMusica(); (U.som as HTMLButtonElement).textContent = "♪ ON"; U.som!.classList.add("on"); }
  });
  const alterna = () => U.painel!.classList.toggle("fechado");
  U["painel-btn"]!.addEventListener("click", alterna);
  U["abre-painel"]!.addEventListener("click", alterna);

  // teclado: espaço pausa, 1/2/3 velocidade, ESC cancela construção
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") cancelaConstrucao();
    if (e.key === " ") { e.preventDefault(); (U.pausa as HTMLButtonElement).click(); }
    if (["1", "2", "3"].includes(e.key)) {
      const v = ["1", "2", "5"][Number(e.key) - 1];
      const btn = U.vel!.querySelector(`[data-v="${v}"]`) as HTMLButtonElement | null;
      btn?.click();
    }
  });

  // salvamento ao fechar/ocultar a aba
  window.addEventListener("beforeunload", () => { S.ultimoSave = Date.now(); salvaLocal(); if (R.google.logado) void salvaNuvem(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) salvaJogo("saida"); });

  // aviso para quem ainda não fez login
  if (!GOOGLE_CLIENT_ID) {
    setTimeout(() => toast("Dica: entre com Google para salvar na nuvem (configure as credenciais no código).", "bom"), 4000);
  } else {
    setTimeout(() => toast("Faça login com Google para não perder seu bando!", "bom"), 4000);
  }
}

function cancelaConstrucao() {
  R.construindo = null;
  U.build?.querySelectorAll(".bdl-item").forEach(i => i.classList.remove("ativo"));
}

function compraFerramenta(t: "serra" | "martelo") {
  if (t === "serra") {
    if (S.serra) { toast("Você já tem a Motosserra.", "ruim"); return; }
    if (S.res.madeira < 25 || S.res.pedra < 15) { toast("Recursos insuficientes.", "ruim"); SFX.erro(); return; }
    S.res.madeira -= 25; S.res.pedra -= 15; S.serra = true;
    toast("MOTOSSERRA adquirida. 3 árvores por clique.", "bom");
    addLog("A motosserra ruge pela primeira vez. As árvores estremecem.", "evento");
  } else {
    if (S.martelo) { toast("Você já tem o Martelo Perfurante.", "ruim"); return; }
    if (S.res.madeira < 25 || S.res.pedra < 25 || S.res.gemas < 2) { toast("Recursos insuficientes.", "ruim"); SFX.erro(); return; }
    S.res.madeira -= 25; S.res.pedra -= 25; S.res.gemas -= 2; S.martelo = true;
    toast("MARTELO PERFURANTE adquirido. 3 rochas por clique.", "bom");
    addLog("O martelo perfurante chega com um estrondo. As pedras pressentem.", "evento");
  }
  SFX.construir();
  salvaJogo("ferramenta");
}

function abreMenu(b: Band) {
  const m = U.menu as HTMLElement;
  m.style.display = "flex";
  m.dataset.alvo = String(b.id);
}
function fechaMenu() { const m = U.menu as HTMLElement; if (m) m.style.display = "none"; }

function toast(txt: string, cls = "") {
  const t = document.createElement("div");
  t.className = "bdl-toast " + cls;
  t.textContent = txt;
  U.toasts!.appendChild(t);
  setTimeout(() => t.remove(), 3400);
  while (U.toasts!.children.length > 3) U.toasts!.firstChild!.remove();
}

function modal(titulo: string, texto: string, botoes: { label: string; cls: string; fn: () => void }[]) {
  (U["m-t"] as HTMLElement).textContent = titulo;
  (U["m-p"] as HTMLElement).textContent = texto;
  const bb = U["m-b"] as HTMLElement;
  bb.innerHTML = "";
  for (const b of botoes) {
    const el = document.createElement("button");
    el.className = "bdl-btn " + b.cls;
    el.textContent = b.label;
    el.addEventListener("click", b.fn);
    bb.appendChild(el);
  }
  (U.modal as HTMLElement).style.display = "flex";
  (U.modal as HTMLElement).classList.remove("sombrio");
}
function modalSombrio(titulo: string, texto: string) {
  modal(titulo, texto, [{ label: "…continuar", cls: "perigo", fn: () => fechaModal() }]);
  (U.modal as HTMLElement).classList.add("sombrio");
}
function fechaModal() { (U.modal as HTMLElement).style.display = "none"; }

function renderDiario() {
  const ul = U.log as HTMLUListElement | null;
  if (!ul) return;
  ul.innerHTML = S.log.slice(0, 40).map(l => `<li class="${l.cls}"><small>${l.h}</small>${l.txt}</li>`).join("");
}

/** Atualiza painéis a cada frame (compara antes de escrever p/ economizar DOM) */
const cacheUI: Record<string, string> = {};
function setTxt(el: HTMLElement | null, v: string, key?: string) {
  if (!el) return;
  const k = key || el.id;
  if (cacheUI[k] === v) return;
  cacheUI[k] = v;
  el.textContent = v;
}

function atualizaUI() {
  setTxt(U.pop, String(S.bands.length));
  setTxt(U.mortes, S.mortes ? `†${S.mortes}` : "");
  setTxt(U.fase, `FASE ${S.fase} — ${FASES[S.fase]}`);
  setTxt(U.mad, String(S.res.madeira));
  setTxt(U.ped, String(S.res.pedra));
  setTxt(U.gem, String(S.res.gemas));

  // disponibilidade de construção/ferramentas
  U.build?.querySelectorAll<HTMLElement>("[data-build]").forEach(el => {
    const c = CUSTOS[el.dataset.build as TipoPredio];
    el.classList.toggle("sem", S.res.madeira < c.m || S.res.pedra < c.p || S.res.gemas < c.g);
  });
  const serraEl = U.tools?.querySelector<HTMLElement>("[data-tool=serra]");
  const martEl = U.tools?.querySelector<HTMLElement>("[data-tool=martelo]");
  if (serraEl) { serraEl.classList.toggle("sem", !S.serra && (S.res.madeira < 25 || S.res.pedra < 15)); if (S.serra) { serraEl.style.opacity = ".4"; serraEl.querySelector("b")!.textContent = "Motosserra ✓"; } }
  if (martEl) { martEl.classList.toggle("sem", !S.martelo && (S.res.madeira < 25 || S.res.pedra < 25 || S.res.gemas < 2)); if (S.martelo) { martEl.style.opacity = ".4"; martEl.querySelector("b")!.textContent = "Martelo Perfurante ✓"; } }

  // seleção
  const b = R.sel && S.bands.includes(R.sel) ? R.sel : null;
  if (!b && R.sel) R.sel = null;
  (U["sel-vazio"] as HTMLElement).style.display = b ? "none" : "block";
  (U["sel-card"] as HTMLElement).style.display = b ? "block" : "none";
  if (b) {
    setTxt(U["sel-nome"], b.nome);
    setTxt(U["sel-meta"], `Geração ${b.gen} · ${Math.floor(b.idade)}s de vida${b.strike || S.tempo < S.revolAte ? " · EM GREVE" : ""}`);
    (U["sel-doente"] as HTMLElement).style.display = b.doente ? "block" : "none";
    for (const [k, v] of [["fome", b.st.fome], ["hig", b.st.hig], ["div", b.st.div]] as [string, number][]) {
      const bar = document.getElementById("bdl-b-" + k);
      const val = document.getElementById("bdl-v-" + k);
      if (bar) bar.style.transform = `scaleX(${Math.round(v) / 100})`;
      if (val) setTxt(val, String(Math.round(v)), "v" + k);
    }
    (U["sel-alerta"] as HTMLElement).style.display = b.morteT > 0 ? "block" : "none";
    desenhaRetrato(b);
  }

  // grupo
  R.grupo = R.grupo.filter(g => S.bands.includes(g));
  const gEl = U.grupo as HTMLElement;
  gEl.style.display = R.grupo.length > 1 ? "flex" : "none";
  if (R.grupo.length > 1) setTxt(U["grupo-n"], `${R.grupo.length} selecionados`);
  const gi = U["grupo-info"] as HTMLElement;
  gi.style.display = R.grupo.length > 1 ? "block" : "none";
  if (R.grupo.length > 1) gi.textContent = `${R.grupo.length} bandoletes selecionados — use os comandos em grupo abaixo do mapa.`;

  // vinheta fica mais pesada conforme a tragédia (atmosfera opressiva)
  const pesar = clamp(S.mortes * 0.03 + polucaoPct() * 0.8 + (S.fase >= 4 ? 0.15 : 0), 0, 0.75);
  if (U.vig) U.vig.style.background = `radial-gradient(ellipse 75% 70% at 50% 45%,transparent ${55 - pesar * 25}%,rgba(5,2,12,${0.55 + pesar * 0.35}) 100%)`;

  // posiciona o menu flutuante junto ao bandolete selecionado
  const menu = U.menu as HTMLElement;
  if (menu.style.display === "flex") {
    const alvo = S.bands.find(x => String(x.id) === menu.dataset.alvo);
    if (!alvo) fechaMenu();
    else {
      const r = canvas.getBoundingClientRect();
      menu.style.left = (r.left + OX + (alvo.x + 0.5) * TS) + "px";
      menu.style.top = (r.top + OY + (alvo.y + 0.1) * TS) + "px";
      if (R.sel !== alvo) R.sel = alvo;
    }
  }
}

let ultimoRetrato = 0;
function desenhaRetrato(b: Band) {
  const cv = U.retrato as HTMLCanvasElement | null;
  if (!cv) return;
  const agora = performance.now();
  if (agora - ultimoRetrato < 80) return; // ~12fps basta para o retrato
  ultimoRetrato = agora;
  const c2 = cv.getContext("2d")!;
  c2.clearRect(0, 0, 62, 62);
  desenhaBandolete(c2, { ...b, x: 0, y: 0 }, 0, 0, 62, agora / 1000, false, true);
}

/* ---------------------------------------------------------------------------
 * 10. RENDERIZAÇÃO (Canvas 2D)
 * -------------------------------------------------------------------------*/
function redimensiona() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.max(300, Math.floor(r.width * dpr));
  canvas.height = Math.max(300, Math.floor(r.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  (ctx as any).imageSmoothingEnabled = false;
  TS = Math.max(16, Math.floor(Math.min(r.width / (GW + 1), r.height / (GH + 1))));
  OX = Math.floor((r.width - GW * TS) / 2);
  OY = Math.floor((r.height - GH * TS) / 2);
}

// variação pseudo-aleatória estável por célula (textura do chão)
function hashCell(x: number, y: number) { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }

function desenhaMundo(tAgora: number) {
  const r = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, r.width, r.height);

  // ---- chão ----
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const px = OX + x * TS, py = OY + y * TS;
    const h = hashCell(x, y);
    const par = (x + y) % 2 === 0;
    ctx.fillStyle = par ? "#151f2e" : "#131b28";
    ctx.fillRect(px, py, TS, TS);
    // tufos de grama noturna
    if (h > 0.72) { ctx.fillStyle = "#1b2b38"; ctx.fillRect(px + h * TS * 0.6, py + ((h * 7) % 1) * TS * 0.6, 2, 3); }
    // poluição: mancha roxa pulsante
    const pol = S.pol[idx(x, y)];
    if (pol > 0) {
      const pulso = 0.75 + Math.sin(tAgora * 2 + x + y) * 0.12;
      ctx.fillStyle = `rgba(122,44,190,${clamp(pol / 100, 0, 1) * 0.55 * pulso})`;
      ctx.fillRect(px, py, TS, TS);
      if (pol > 60) { ctx.fillStyle = "rgba(190,80,255,0.25)"; ctx.fillRect(px + TS * 0.2, py + TS * 0.3, TS * 0.2, TS * 0.15); ctx.fillRect(px + TS * 0.55, py + TS * 0.6, TS * 0.25, TS * 0.15); }
    }
  }
  // borda do vale
  ctx.strokeStyle = "#2e1c55";
  ctx.lineWidth = 2;
  ctx.strokeRect(OX - 2, OY - 2, GW * TS + 4, GH * TS + 4);

  // ---- cadáveres (corpos cinzentos) ----
  for (const c of S.corpos) {
    const px = OX + c.x * TS + TS / 2, py = OY + c.y * TS + TS * 0.62;
    const alfa = clamp(1 - (c.t - 70) / 20, 0.25, 1);
    ctx.globalAlpha = alfa;
    ctx.fillStyle = "#5c5f6e";
    ctx.beginPath(); ctx.ellipse(px, py, TS * 0.3, TS * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3f4250";
    ctx.fillRect(px - TS * 0.12, py - TS * 0.12, TS * 0.24, TS * 0.14);
    // "x" nos olhos
    ctx.strokeStyle = "#191b24"; ctx.lineWidth = 1.5;
    const ex = px - TS * 0.05, ey = py - TS * 0.06;
    ctx.beginPath(); ctx.moveTo(ex - 2, ey - 2); ctx.lineTo(ex + 2, ey + 2); ctx.moveTo(ex + 2, ey - 2); ctx.lineTo(ex - 2, ey + 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // ---- entidades ordenadas por Y (árvores, rochas, estruturas, bandoletes) ----
  type Ent = { y: number; fn: () => void };
  const ents: Ent[] = [];

  for (const ar of S.arvores) ents.push({
    y: ar.y, fn: () => {
      const px = OX + ar.x * TS + TS / 2, py = OY + ar.y * TS + TS;
      const bal = Math.sin(tAgora * 1.8 + ar.x * 2.3) * TS * 0.05; // balanço ao vento
      ctx.fillStyle = "#5a3d24"; ctx.fillRect(px - TS * 0.06, py - TS * 0.5, TS * 0.12, TS * 0.5);
      ctx.fillStyle = "#2e6b3d";
      ctx.beginPath(); ctx.arc(px + bal, py - TS * 0.66, TS * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#3f8f4f";
      ctx.beginPath(); ctx.arc(px + bal - TS * 0.08, py - TS * 0.74, TS * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#7dff5a"; ctx.fillRect(px + bal - TS * 0.16, py - TS * 0.8, 2, 2);
    },
  });

  for (const ro of S.rochas) ents.push({
    y: ro.y, fn: () => {
      const px = OX + ro.x * TS, py = OY + ro.y * TS;
      ctx.fillStyle = ro.gem ? "#4a3b66" : "#4d5666";
      ctx.beginPath();
      ctx.moveTo(px + TS * 0.15, py + TS * 0.85); ctx.lineTo(px + TS * 0.28, py + TS * 0.3);
      ctx.lineTo(px + TS * 0.7, py + TS * 0.22); ctx.lineTo(px + TS * 0.9, py + TS * 0.6);
      ctx.lineTo(px + TS * 0.72, py + TS * 0.88); ctx.closePath(); ctx.fill();
      ctx.fillStyle = ro.gem ? "#5d4b80" : "#5f6a7d";
      ctx.beginPath(); ctx.moveTo(px + TS * 0.28, py + TS * 0.3); ctx.lineTo(px + TS * 0.7, py + TS * 0.22); ctx.lineTo(px + TS * 0.6, py + TS * 0.5); ctx.lineTo(px + TS * 0.35, py + TS * 0.52); ctx.closePath(); ctx.fill();
      if (ro.gem) {
        // gema rosa brilhando na rocha
        const pul = 0.6 + Math.sin(tAgora * 3 + ro.x) * 0.4;
        ctx.fillStyle = `rgba(255,90,209,${pul})`;
        ctx.beginPath();
        ctx.moveTo(px + TS * 0.5, py + TS * 0.34); ctx.lineTo(px + TS * 0.62, py + TS * 0.46);
        ctx.lineTo(px + TS * 0.5, py + TS * 0.62); ctx.lineTo(px + TS * 0.38, py + TS * 0.46);
        ctx.closePath(); ctx.fill();
      }
    },
  });

  for (const p of S.predios) ents.push({
    y: p.y, fn: () => desenhaPredio(p, tAgora),
  });

  for (const b of S.bands) ents.push({ y: b.y, fn: () => desenhaBandolete(ctx, b, OX, OY, TS, tAgora, R.sel === b || R.grupo.includes(b), false) });

  ents.sort((a, b) => a.y - b.y);
  for (const e of ents) e.fn();

  // ---- ovo (Fase 1) ----
  if (S.ovo.ativo) {
    const px = OX + (EX + 0.5) * TS, py = OY + (EY + 0.5) * TS;
    const treme = S.ovo.treme > 0 ? Math.sin(tAgora * 40) * 0.12 : Math.sin(tAgora * 2) * 0.03;
    const pul = 1 + Math.sin(tAgora * 2.4) * 0.02;
    ctx.save();
    ctx.translate(px, py + TS * 0.28);
    ctx.rotate(treme);
    ctx.scale(pul, pul);
    // aura
    ctx.fillStyle = "rgba(255,210,63,0.08)";
    ctx.beginPath(); ctx.arc(0, -TS * 0.25, TS * 0.75, 0, Math.PI * 2); ctx.fill();
    // casca
    ctx.fillStyle = "#f3ead8";
    ctx.beginPath(); ctx.ellipse(0, -TS * 0.28, TS * 0.3, TS * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#d9cbaa";
    ctx.beginPath(); ctx.ellipse(TS * 0.08, -TS * 0.16, TS * 0.16, TS * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c9b8ff";
    ctx.fillRect(-TS * 0.12, -TS * 0.5, 3, 3); ctx.fillRect(TS * 0.1, -TS * 0.3, 2, 2);
    // rachaduras conforme os cliques
    ctx.strokeStyle = "#7a6b52"; ctx.lineWidth = 1.6;
    if (S.ovo.cliques >= 2) { ctx.beginPath(); ctx.moveTo(-TS * 0.2, -TS * 0.4); ctx.lineTo(-TS * 0.05, -TS * 0.3); ctx.lineTo(-TS * 0.16, -TS * 0.18); ctx.stroke(); }
    if (S.ovo.cliques >= 4) { ctx.beginPath(); ctx.moveTo(TS * 0.18, -TS * 0.55); ctx.lineTo(TS * 0.06, -TS * 0.42); ctx.lineTo(TS * 0.2, -TS * 0.32); ctx.stroke(); }
    if (S.ovo.cliques >= 6) { ctx.beginPath(); ctx.moveTo(-TS * 0.02, -TS * 0.62); ctx.lineTo(TS * 0.04, -TS * 0.5); ctx.lineTo(-TS * 0.08, -TS * 0.44); ctx.stroke(); }
    ctx.restore();
    // dica
    ctx.fillStyle = `rgba(255,210,63,${0.6 + Math.sin(tAgora * 3) * 0.3})`;
    ctx.font = `17px 'VT323', monospace`;
    ctx.textAlign = "center";
    ctx.fillText(`clique no ovo (${S.ovo.cliques}/8)`, px, py - TS * 1.05);
  }

  // ---- partícula / textos flutuantes ----
  for (const p of [...R.parts]) {
    p.vida += 1 / 60;
    if (p.vida > p.total) { R.parts.splice(R.parts.indexOf(p), 1); continue; }
    p.vy += p.grav / 60;
    p.x += p.vx / 60; p.y += p.vy / 60;
    ctx.globalAlpha = 1 - p.vida / p.total;
    ctx.fillStyle = p.cor;
    ctx.fillRect(OX + p.x * TS - p.tam / 2, OY + p.y * TS - p.tam / 2, p.tam, p.tam);
  }
  ctx.globalAlpha = 1;
  for (const f of [...R.floats]) {
    f.t += 1 / 60;
    if (f.t > 1.4) { R.floats.splice(R.floats.indexOf(f), 1); continue; }
    ctx.globalAlpha = 1 - f.t / 1.4;
    ctx.fillStyle = f.cor;
    ctx.font = `16px 'VT323', monospace`;
    ctx.textAlign = "center";
    ctx.fillText(f.txt, OX + f.x * TS, OY + f.y * TS - f.t * 26);
  }
  ctx.globalAlpha = 1;

  // ---- retângulo de seleção em grupo ----
  if (R.arrasto && R.arrasto.movendo) {
    const r2 = R.arrasto;
    const x0 = OX + Math.min(r2.x0, r2.x1) * TS, y0 = OY + Math.min(r2.y0, r2.y1) * TS;
    const w = Math.abs(r2.x1 - r2.x0) * TS, h = Math.abs(r2.y1 - r2.y0) * TS;
    ctx.fillStyle = "rgba(255,90,209,0.12)";
    ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = "#ff5ad1";
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x0, y0, w, h);
    ctx.setLineDash([]);
  }

  // ---- fantasma de construção ----
  if (R.construindo && R.mouse.dentro) {
    const { cx, cy } = R.mouse;
    const ok = livre(cx, cy);
    ctx.fillStyle = ok ? "rgba(125,255,90,0.18)" : "rgba(255,59,92,0.2)";
    ctx.fillRect(OX + cx * TS, OY + cy * TS, TS, TS);
    ctx.strokeStyle = ok ? "#7dff5a" : "#ff3b5c";
    ctx.strokeRect(OX + cx * TS + 1, OY + cy * TS + 1, TS - 2, TS - 2);
    // alcance dos bônus
    if (ok && R.construindo !== "fabrica") {
      const raio = R.construindo === "cabana" ? RAIO_CABANA : RAIO_BONUS;
      ctx.strokeStyle = "rgba(255,210,63,0.25)";
      ctx.strokeRect(OX + (cx - raio) * TS, OY + (cy - raio) * TS, (raio * 2 + 1) * TS, (raio * 2 + 1) * TS);
    }
  }

  // ---- vagalumes ambiente ----
  if (R.fireflies.length === 0) for (let i = 0; i < 22; i++) R.fireflies.push({ x: rnd(0, GW), y: rnd(0, GH), f: rnd(0.5, 1.6) });
  for (const v of R.fireflies) {
    v.x += Math.sin(tAgora * v.f + v.y) * 0.004;
    v.y += Math.cos(tAgora * v.f * 0.7 + v.x) * 0.003;
    const alfa = 0.25 + Math.sin(tAgora * 2 + v.f * 9) * 0.2;
    ctx.fillStyle = `rgba(255,210,63,${Math.max(0.05, alfa)})`;
    ctx.fillRect(OX + v.x * TS, OY + v.y * TS, 2, 2);
  }

  // ---- balões de fala (por cima de tudo) ----
  for (const b of S.bands) if (b.fala) desenhaBalao(b, tAgora);

  // ---- aviso de greve ----
  if (S.tempo < S.revolAte) {
    ctx.fillStyle = "rgba(255,90,209,0.9)";
    ctx.font = `10px 'Press Start 2P', monospace`;
    ctx.textAlign = "center";
    ctx.fillText(`REVOLUÇÃO — ${Math.ceil(S.revolAte - S.tempo)}s`, OX + (GW * TS) / 2, OY - 8 > 12 ? OY - 8 : 14);
  }

  // ---- pausado ----
  if (S.pausado) {
    ctx.fillStyle = "rgba(10,7,20,0.55)";
    ctx.fillRect(0, 0, r.width, r.height);
    ctx.fillStyle = "#ffd23f";
    ctx.font = `14px 'Press Start 2P', monospace`;
    ctx.textAlign = "center";
    ctx.fillText("PAUSADO", r.width / 2, r.height / 2);
    ctx.font = `18px 'VT323', monospace`;
    ctx.fillStyle = "#9a8cc4";
    ctx.fillText("eles continuam esperando…", r.width / 2, r.height / 2 + 26);
  }
}

function desenhaPredio(p: Predio, tAgora: number) {
  const px = OX + p.x * TS, py = OY + p.y * TS;
  if (p.tipo === "pomar") {
    ctx.fillStyle = "#241a10"; ctx.fillRect(px + TS * 0.1, py + TS * 0.7, TS * 0.8, TS * 0.25); // canteiro
    ctx.fillStyle = "#5a3d24"; ctx.fillRect(px + TS * 0.45, py + TS * 0.3, TS * 0.1, TS * 0.45);
    ctx.fillStyle = "#2e6b3d"; ctx.beginPath(); ctx.arc(px + TS * 0.5, py + TS * 0.28, TS * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff5a5a"; // frutinhas
    ctx.fillRect(px + TS * 0.38, py + TS * 0.22, 3, 3); ctx.fillRect(px + TS * 0.58, py + TS * 0.3, 3, 3); ctx.fillRect(px + TS * 0.48, py + TS * 0.38, 3, 3);
  } else if (p.tipo === "banheira") {
    ctx.fillStyle = "#dfe8f2"; ctx.fillRect(px + TS * 0.08, py + TS * 0.35, TS * 0.84, TS * 0.45);
    ctx.fillStyle = "#41d8ff";
    const ond = Math.sin(tAgora * 3 + p.x) * 1.5;
    ctx.fillRect(px + TS * 0.15, py + TS * 0.42 + ond, TS * 0.7, TS * 0.3);
    ctx.fillStyle = "#ffffff"; // espuma
    ctx.fillRect(px + TS * 0.2, py + TS * 0.38 + ond, 4, 4); ctx.fillRect(px + TS * 0.5, py + TS * 0.36 + ond, 5, 5); ctx.fillRect(px + TS * 0.7, py + TS * 0.4 + ond, 4, 4);
    ctx.fillStyle = "#aab6c4"; ctx.fillRect(px + TS * 0.12, py + TS * 0.8, TS * 0.1, TS * 0.1); ctx.fillRect(px + TS * 0.78, py + TS * 0.8, TS * 0.1, TS * 0.1);
  } else if (p.tipo === "carrossel") {
    ctx.fillStyle = "#8a5a2b"; ctx.fillRect(px + TS * 0.46, py + TS * 0.3, TS * 0.08, TS * 0.55);
    // teto giratório listrado
    const gir = tAgora * 2;
    ctx.save();
    ctx.translate(px + TS * 0.5, py + TS * 0.3);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? "#ff5ad1" : "#ffd23f";
      ctx.beginPath(); ctx.moveTo(0, -TS * 0.06);
      ctx.arc(0, -TS * 0.06, TS * 0.3, gir + (i * Math.PI) / 3, gir + ((i + 1) * Math.PI) / 3);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "#7dff5a"; ctx.fillRect(px + TS * 0.47, py + TS * 0.16, 4, 4);
  } else if (p.tipo === "cabana") {
    ctx.fillStyle = "#4a3320"; ctx.fillRect(px + TS * 0.12, py + TS * 0.42, TS * 0.76, TS * 0.48);
    ctx.fillStyle = "#6b4a2b"; // telhado
    ctx.beginPath(); ctx.moveTo(px + TS * 0.05, py + TS * 0.45); ctx.lineTo(px + TS * 0.5, py + TS * 0.1); ctx.lineTo(px + TS * 0.95, py + TS * 0.45); ctx.closePath(); ctx.fill();
    // porta com luz quente tremeluzindo
    const luz = 0.7 + Math.sin(tAgora * 7 + p.y) * 0.15;
    ctx.fillStyle = "#241a10"; ctx.fillRect(px + TS * 0.4, py + TS * 0.58, TS * 0.2, TS * 0.32);
    ctx.fillStyle = `rgba(255,176,46,${luz})`; ctx.fillRect(px + TS * 0.43, py + TS * 0.62, TS * 0.14, TS * 0.24);
  } else {
    // FÁBRICA — escura, com chaminé e fumaça
    ctx.fillStyle = "#232030"; ctx.fillRect(px + TS * 0.08, py + TS * 0.35, TS * 0.84, TS * 0.55);
    ctx.fillStyle = "#191623"; ctx.fillRect(px + TS * 0.16, py + TS * 0.1, TS * 0.16, TS * 0.3); // chaminé
    ctx.fillStyle = "#33304a";
    for (let i = 0; i < 4; i++) ctx.fillRect(px + TS * 0.12 + i * TS * 0.2, py + TS * 0.35, TS * 0.12, TS * 0.08);
    // janela roxa pulsante (as engrenagens nunca param)
    const pul = 0.5 + Math.sin(tAgora * 4 + p.x) * 0.3;
    ctx.fillStyle = `rgba(190,80,255,${pul})`;
    ctx.fillRect(px + TS * 0.45, py + TS * 0.5, TS * 0.28, TS * 0.18);
    ctx.fillStyle = "#0e0c16"; ctx.fillRect(px + TS * 0.2, py + TS * 0.62, TS * 0.16, TS * 0.28);
  }
}

/** Desenha um bandolete (usado no mundo e no retrato do painel) */
function desenhaBandolete(c2: CanvasRenderingContext2D, b: Band, ox: number, oy: number, ts: number, tAgora: number, selecionado: boolean, retrato: boolean) {
  const crescendo = 0.72 + Math.min(1, b.idade / 25) * 0.28;
  const s = ts * 0.34 * crescendo;
  const andando = Math.abs(b.tx - b.x) > 0.08 || Math.abs(b.ty - b.y) > 0.08;
  const pulo = andando ? Math.abs(Math.sin(tAgora * 9 + b.id)) * ts * 0.08 : Math.sin(tAgora * 2 + b.id) * ts * 0.015;
  const cx = retrato ? 31 : ox + b.x * ts + ts / 2; // centro da célula
  const cy = (retrato ? 40 : oy + b.y * ts + ts * 0.6) - pulo;

  // sombra / anel de seleção
  c2.fillStyle = "rgba(0,0,0,0.35)";
  c2.beginPath(); c2.ellipse(cx, (retrato ? 52 : oy + b.y * ts + ts * 0.66), s * 0.9, s * 0.35, 0, 0, Math.PI * 2); c2.fill();
  if (selecionado) {
    c2.strokeStyle = "#ff5ad1";
    c2.setLineDash([4, 3]);
    c2.beginPath(); c2.ellipse(cx, (retrato ? 52 : oy + b.y * ts + ts * 0.66), s * 1.25, s * 0.5, 0, tAgora * 2, tAgora * 2 + Math.PI * 2); c2.stroke();
    c2.setLineDash([]);
  }

  // aura de reprodução (todos os status altos)
  if (!retrato && b.humor > 4 && b.humor < 10) {
    c2.strokeStyle = `rgba(255,210,63,${0.3 + Math.sin(tAgora * 6) * 0.2})`;
    c2.lineWidth = 2;
    c2.beginPath(); c2.arc(cx, cy - s * 0.2, s * (1.3 + Math.sin(tAgora * 6) * 0.12), 0, Math.PI * 2); c2.stroke();
    c2.lineWidth = 1;
  }

  // cor do corpo: amarelo fofo / esverdeado doente
  const corpo = b.doente ? "#9fdc6a" : "#ffd23f";
  const contorno = b.doente ? "#5e8f3a" : "#b98a00";

  // pezinhos
  c2.fillStyle = contorno;
  const passo = andando ? Math.sin(tAgora * 12 + b.id) * s * 0.15 : 0;
  c2.fillRect(cx - s * 0.45 + passo, cy + s * 0.55, s * 0.3, s * 0.25);
  c2.fillRect(cx + s * 0.15 - passo, cy + s * 0.55, s * 0.3, s * 0.25);

  // corpo (feijãozinho)
  c2.fillStyle = corpo;
  c2.strokeStyle = contorno;
  c2.lineWidth = Math.max(1.5, ts * 0.05);
  c2.beginPath(); c2.ellipse(cx, cy, s * 0.78, s * 0.72, 0, 0, Math.PI * 2); c2.fill(); c2.stroke();
  // barriguinha
  c2.fillStyle = b.doente ? "#c4ef9a" : "#ffe9a3";
  c2.beginPath(); c2.ellipse(cx, cy + s * 0.22, s * 0.45, s * 0.34, 0, 0, Math.PI * 2); c2.fill();

  // olhos GRANDES (seguem levemente a direção do movimento… e às vezes você)
  const olhando = andando ? { x: Math.sign(b.tx - b.x) * 0.12, y: Math.sign(b.ty - b.y) * 0.08 } : { x: 0, y: 0 };
  const blink = b.blink > 0 ? 0.15 : 1;
  for (const lado of [-1, 1]) {
    const ex = cx + lado * s * 0.3, ey = cy - s * 0.18;
    c2.fillStyle = "#ffffff";
    c2.beginPath(); c2.ellipse(ex, ey, s * 0.24, s * 0.26 * blink, 0, 0, Math.PI * 2); c2.fill();
    if (blink === 1) {
      c2.fillStyle = "#1a1030";
      c2.beginPath(); c2.arc(ex + olhando.x * s + lado * s * 0.03, ey + olhando.y * s, s * 0.12, 0, Math.PI * 2); c2.fill();
      c2.fillStyle = "#fff";
      c2.fillRect(ex + lado * s * 0.02 - 1, ey - s * 0.1, 2, 2);
    }
  }

  // bochechas
  c2.fillStyle = b.doente ? "rgba(94,143,58,0.5)" : "rgba(255,120,160,0.55)";
  c2.beginPath(); c2.arc(cx - s * 0.5, cy + s * 0.05, s * 0.11, 0, Math.PI * 2); c2.fill();
  c2.beginPath(); c2.arc(cx + s * 0.5, cy + s * 0.05, s * 0.11, 0, Math.PI * 2); c2.fill();

  // boca conforme o humor médio
  const humor = (b.st.fome + b.st.hig + b.st.div) / 300;
  c2.strokeStyle = "#1a1030";
  c2.lineWidth = Math.max(1.2, ts * 0.04);
  c2.beginPath();
  if (humor > 0.6) c2.arc(cx, cy + s * 0.16, s * 0.16, 0.15 * Math.PI, 0.85 * Math.PI); // feliz
  else if (humor > 0.3) { c2.moveTo(cx - s * 0.12, cy + s * 0.26); c2.lineTo(cx + s * 0.12, cy + s * 0.26); } // neutro
  else c2.arc(cx, cy + s * 0.34, s * 0.14, 1.15 * Math.PI, 1.85 * Math.PI); // triste
  c2.stroke();
  c2.lineWidth = 1;

  // gotinha de doença
  if (b.doente && Math.sin(tAgora * 4 + b.id) > 0.4) {
    c2.fillStyle = "#7dc94e";
    c2.beginPath(); c2.arc(cx + s * 0.6, cy - s * 0.6, s * 0.1, 0, Math.PI * 2); c2.fill();
  }

  // aviso de morte iminente
  if (!retrato && b.morteT > 0 && Math.sin(tAgora * 8) > 0) {
    c2.fillStyle = "#ff3b5c";
    c2.font = `bold ${Math.floor(ts * 0.5)}px 'VT323', monospace`;
    c2.textAlign = "center";
    c2.fillText("!", cx, cy - s * 1.15);
  }
}

function desenhaBalao(b: Band, tAgora: number) {
  const fala = b.fala!;
  const px = OX + b.x * TS + TS / 2;
  const py = OY + b.y * TS - TS * 0.45 + Math.sin(tAgora * 2.5) * 2;
  ctx.font = `16px 'VT323', monospace`;
  // quebra o texto em linhas curtas
  const palavras = fala.txt.split(" ");
  const linhas: string[] = [];
  let linha = "";
  for (const p of palavras) {
    if ((linha + " " + p).trim().length > 24) { linhas.push(linha.trim()); linha = p; }
    else linha = (linha + " " + p).trim();
  }
  if (linha) linhas.push(linha);
  const w = Math.max(...linhas.map(l => ctx.measureText(l).width)) + 16;
  const h = linhas.length * 15 + 10;
  const x0 = clamp(px - w / 2, 4, canvas.getBoundingClientRect().width - w - 4);
  const y0 = Math.max(8, py - h - 10);
  // tremor leve nos balões sombrios
  const jit = fala.dark ? (Math.random() - 0.5) * 1.5 : 0;
  ctx.fillStyle = fala.dark ? "#160e2c" : "#f5f0ff";
  ctx.strokeStyle = fala.dark ? "#ff5ad1" : "#1a1030";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(x0 + jit, y0 + jit, w, h);
  ctx.fill(); ctx.stroke();
  // rabinho
  ctx.beginPath();
  ctx.moveTo(px - 5, y0 + h + jit); ctx.lineTo(px + 5, y0 + h + jit); ctx.lineTo(px, y0 + h + 8 + jit);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = fala.dark ? "#ff9de4" : "#1a1030";
  ctx.textAlign = "left";
  linhas.forEach((l, i) => ctx.fillText(l, x0 + 8 + jit, y0 + 16 + i * 15 + jit));
  ctx.textAlign = "center";
  ctx.lineWidth = 1;
}

/* ---------------------------------------------------------------------------
 * 11. LOOP PRINCIPAL + INICIALIZAÇÃO
 * -------------------------------------------------------------------------*/
export function createBandoletes(root: HTMLElement): () => void {
  // injeta os estilos do jogo
  const styleEl = document.createElement("style");
  styleEl.textContent = CSS;
  document.head.appendChild(styleEl);
  root.innerHTML = "";
  montaUI(root);
  redimensiona();

  // ---- carrega o melhor save disponível e aplica o tempo passado ----
  const ls = localStorage.getItem(LS_KEY);
  let carregado = false;
  if (ls) {
    try {
      const d = JSON.parse(ls);
      carregado = aplicaSave(ls);
      if (carregado) {
        const fora = (Date.now() - (d.t || Date.now())) / 1000;
        aplicarOffline(fora);
        if (fora > 60 && !S.ovo.ativo) {
          setTimeout(() => toast(`Bem-vindo de volta. Eles sentiram sua falta (${Math.floor(fora / 60)}min longe).`, "bom"), 800);
        }
      }
    } catch { carregado = false; }
  }
  if (!carregado) novoJogo();
  renderDiario();

  // primeira visita: convite ao ovo
  if (S.ovo.ativo && S.tempo === 0) {
    setTimeout(() => {
      modal("UM OVO NO VALE", "Ninguém sabe de onde veio. Ele é quente, pulsa devagar — e espera. Aproxime-se e clique nele até que a casca ceda. O que nascer vai olhar para você como se você fosse tudo o que existe.", [
        { label: "Aproximar-se", cls: "amarelo", fn: () => { fechaModal(); ctxAudio(); } },
      ]);
    }, 500);
  }

  // login Google (se houver credenciais configuradas)
  if (GOOGLE_CLIENT_ID) {
    let tentativas = 0;
    const tenta = () => {
      if ((window as any).gapi && (window as any).google) void initGoogle();
      else if (++tentativas < 12) setTimeout(tenta, 800);
      else setSync("off");
    };
    tenta();
  } else setSync("local");

  // autosave a cada 30s
  const autoSave = setInterval(() => { salvaJogo("auto"); }, 30000);
  window.addEventListener("resize", redimensiona);

  let ultimo = performance.now();
  let raf = 0;
  const frame = (agora: number) => {
    if (R.destruido) return;
    const dtReal = Math.min(0.1, (agora - ultimo) / 1000);
    ultimo = agora;
    R.tAmb += dtReal;
    if (S.ovo.treme > 0) S.ovo.treme -= dtReal;

    if (!S.pausado) simula(dtReal * S.vel);
    desenhaMundo(R.tAmb);
    atualizaUI();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  // destruição limpa (para o React desmontar sem vazamentos)
  return () => {
    R.destruido = true;
    cancelAnimationFrame(raf);
    clearInterval(autoSave);
    desligaMusica();
    window.removeEventListener("resize", redimensiona);
    S.ultimoSave = Date.now();
    salvaLocal();
    styleEl.remove();
    root.innerHTML = "";
  };
}
