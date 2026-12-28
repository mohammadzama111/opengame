/**
 * Route-specific localized TDK (Title, Description, Keywords) for Studio routes.
 * Brand suffixes:
 * - General / Design / Audio / Create / Account routes -> OpenDesign
 * - Motion & video studio routes -> OpenMotion
 * - Game studio routes -> OpenGame
 * - Short-drama / OpenTV routes -> OpenTV
 */

const ROUTE_ALIASES = Object.freeze({
  '/studios/design': '/design',
  '/studios/motion': '/motion',
  '/studios/game': '/game',
  '/studios/shorts': '/shorts',
  '/studios/marketing': '/marketing',
  '/studios/explainer': '/explainer',
  '/studios/3d': '/3d',
  '/studios/tv': '/short-drama',
  '/tv': '/short-drama',
  '/open-tv': '/short-drama',
  '/settings': '/settings/general',
});

/**
 * Normalize a raw browser or server pathname (with or without `/studio` mount prefix
 * and trailing slash) into a canonical route key in `studioRouteMetadata`.
 */
export function resolveStudioRouteKey(pathname) {
  if (!pathname || typeof pathname !== 'string') return '/';
  let path = pathname.split(/[?#]/, 1)[0].trim();
  if (!path.startsWith('/')) path = `/${path}`;
  if (path === '/studio' || path === '/studio/') return '/';
  if (path.startsWith('/studio/')) path = path.slice('/studio'.length);
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  const lower = path.toLowerCase();
  if (ROUTE_ALIASES[lower]) return ROUTE_ALIASES[lower];
  if (studioRouteMetadata[lower]) return lower;
  // Prefix matches for nested route params (e.g. /agent/:chatId, /design/:scene, /explore/:community)
  if (lower.startsWith('/agent/')) return '/agent';
  if (lower.startsWith('/explore/')) return '/explore';
  if (lower.startsWith('/design/')) return '/design';
  if (lower.startsWith('/motion/')) return '/motion';
  if (lower.startsWith('/game/') || lower.startsWith('/studios/game/')) return '/game';
  if (lower.startsWith('/short-drama/') || lower.startsWith('/studios/tv/')) return '/short-drama';
  if (lower.startsWith('/cinema/')) return '/cinema';
  if (lower.startsWith('/sound/')) return '/sound';
  if (lower.startsWith('/shorts/') || lower.startsWith('/studios/shorts/')) return '/shorts';
  if (lower.startsWith('/marketing/') || lower.startsWith('/studios/marketing/')) return '/marketing';
  if (lower.startsWith('/explainer/') || lower.startsWith('/studios/explainer/')) return '/explainer';
  if (lower.startsWith('/3d/') || lower.startsWith('/studios/3d/')) return '/3d';
  if (lower.startsWith('/settings/')) return '/settings/general';
  return '/';
}

/**
 * Tuple format per locale: [title, description, keywords]
 */
export const studioRouteMetadata = Object.freeze({
  '/agent': Object.freeze({
    en: [
      'AI Agent Workspace — OpenDesign',
      'Describe your idea once and let OpenDesign AI Agent build web interfaces, motion videos, playable games, and marketing assets in the cloud.',
      'OpenDesign AI agent, AI creative agent, prompt to app, prompt to video, prompt to game',
    ],
    'zh-CN': [
      'AI 智能体工作区 — OpenDesign',
      '一句话描述创意，让 OpenDesign AI 智能体在云端一站式生成网页界面、可编辑动效视频、可玩小游戏与营销素材。',
      'OpenDesign AI 智能体, AI 创意助手, 一句话生成网页, AI 生成视频, AI 生成游戏',
    ],
    ja: [
      'AI エージェントワークスペース — OpenDesign',
      'アイデアを一度伝えるだけで、OpenDesign の AI エージェントが Web UI、編集可能な動画、遊べるゲーム、マーケティング素材をクラウド上で制作します。',
      'OpenDesign AI エージェント, AI クリエイティブ, プロンプトから動画, プロンプトからゲーム',
    ],
    ko: [
      'AI 에이전트 워크스페이스 — OpenDesign',
      '아이디어를 한 번만 설명하면 OpenDesign AI 에이전트가 클라우드에서 웹 UI, 편집 가능한 모션 영상, 플레이 가능한 게임과 마케팅 에셋을 제작합니다.',
      'OpenDesign AI 에이전트, AI 크리에이티브 에이전트, 프롬프트 영상 생성, 프롬프트 게임 제작',
    ],
    de: [
      'KI-Agent-Workspace — OpenDesign',
      'Beschreibe deine Idee einmal und lass den OpenDesign KI-Agenten Web-Oberflächen, editierbare Motion-Videos, spielbare Games und Marketing-Assets erstellen.',
      'OpenDesign KI-Agent, AI Creative Agent, Prompt zu Video, Prompt zu Spiel',
    ],
    fr: [
      'Espace Agent IA — OpenDesign',
      'Décrivez votre idée une seule fois et laissez l’agent IA OpenDesign créer interfaces web, vidéos animées, jeux jouables et visuels marketing dans le cloud.',
      'Agent IA OpenDesign, agent créatif IA, prompt vers vidéo, prompt vers jeu',
    ],
    ru: [
      'Рабочее пространство ИИ-агента — OpenDesign',
      'Опишите идею один раз — ИИ-агент OpenDesign создаст веб-интерфейсы, редактируемые видео, браузерные игры и маркетинговые материалы в облаке.',
      'ИИ-агент OpenDesign, креативный ИИ-агент, промпт в видео, промпт в игру',
    ],
    es: [
      'Espacio de Agente IA — OpenDesign',
      'Describe tu idea una vez y deja que el agente IA de OpenDesign cree interfaces web, vídeos editables, juegos jugables y piezas de marketing en la nube.',
      'Agente IA OpenDesign, agente creativo IA, prompt a vídeo, prompt a juego',
    ],
    'pt-BR': [
      'Espaço de Agente de IA — OpenDesign',
      'Descreva sua ideia uma vez e deixe o agente de IA do OpenDesign criar interfaces web, vídeos editáveis, jogos jogáveis e peças de marketing na nuvem.',
      'Agente de IA OpenDesign, agente criativo IA, prompt para vídeo, prompt para jogo',
    ],
    it: [
      'Workspace Agente IA — OpenDesign',
      'Descrivi la tua idea una volta e lascia che l’agente IA di OpenDesign crei interfacce web, video modificabili, giochi giocabili e asset marketing nel cloud.',
      'Agente IA OpenDesign, agente creativo IA, prompt in video, prompt in gioco',
    ],
    tr: [
      'Yapay Zekâ Ajanı Çalışma Alanı — OpenDesign',
      'Fikrinizi bir kez anlatın; OpenDesign yapay zekâ ajanı bulutta web arayüzleri, düzenlenebilir videolar, oynanabilir oyunlar ve pazarlama varlıkları üretsin.',
      'OpenDesign AI ajanı, yapay zekâ yaratıcı ajan, metinden video, metinden oyun',
    ],
  }),

  '/explore': Object.freeze({
    en: [
      'Explore Templates & Creations — OpenDesign',
      'Browse community templates, playable games, motion presets, and design starting points you can remix directly in OpenDesign.',
      'OpenDesign templates, AI templates, remix templates, motion presets, game templates',
    ],
    'zh-CN': [
      '探索模板与精选作品 — OpenDesign',
      '浏览社区设计模板、可玩小游戏、动效预设与创意案例，在 OpenDesign 中一键 Remix 二次创作。',
      'OpenDesign 模板, AI 创意模板, 一键 Remix, 动效模板, 小游戏模板',
    ],
    ja: [
      'テンプレートと作品を探索 — OpenDesign',
      'コミュニティのテンプレート、遊べるゲーム、モーションプリセット、デザインの出発点を閲覧し、OpenDesign でそのままリミックスできます。',
      'OpenDesign テンプレート, AI テンプレート, リミックス, 動画プリセット, ゲームテンプレート',
    ],
    ko: [
      '템플릿 및 작품 탐색 — OpenDesign',
      '커뮤니티 템플릿, 플레이 가능한 게임, 모션 프리셋, 디자인 스타터를 둘러보고 OpenDesign에서 바로 리믹스하세요.',
      'OpenDesign 템플릿, AI 템플릿, 템플릿 리믹스, 모션 프리셋, 게임 템플릿',
    ],
    de: [
      'Vorlagen & Kreationen entdecken — OpenDesign',
      'Entdecke Community-Vorlagen, spielbare Games, Motion-Presets und Design-Starter zum direkten Remixen in OpenDesign.',
      'OpenDesign Vorlagen, KI-Vorlagen, Templates remixen, Motion-Presets, Spielvorlagen',
    ],
    fr: [
      'Explorer les modèles et créations — OpenDesign',
      'Parcourez les modèles de la communauté, jeux jouables, préréglages motion et bases de design à remixer directement dans OpenDesign.',
      'Modèles OpenDesign, templates IA, remix de modèles, presets motion, modèles de jeux',
    ],
    ru: [
      'Шаблоны и работы сообщества — OpenDesign',
      'Просматривайте шаблоны сообщества, браузерные игры, пресеты анимации и дизайн-заготовки с мгновенным ремиксом в OpenDesign.',
      'Шаблоны OpenDesign, ИИ-шаблоны, ремикс шаблонов, пресеты видео, шаблоны игр',
    ],
    es: [
      'Explorar plantillas y creaciones — OpenDesign',
      'Explora plantillas de la comunidad, juegos jugables, presets de movimiento y bases de diseño listas para remezclar en OpenDesign.',
      'Plantillas OpenDesign, plantillas IA, remezclar plantillas, presets motion, plantillas de juegos',
    ],
    'pt-BR': [
      'Explorar templates e criações — OpenDesign',
      'Explore templates da comunidade, jogos jogáveis, presets de movimento e pontos de partida de design para remixar direto no OpenDesign.',
      'Templates OpenDesign, templates IA, remixar templates, presets de vídeo, templates de jogos',
    ],
    it: [
      'Esplora template e creazioni — OpenDesign',
      'Sfoglia template della community, giochi giocabili, preset motion e basi di design da remixare subito in OpenDesign.',
      'Template OpenDesign, template IA, remix template, preset motion, template giochi',
    ],
    tr: [
      'Şablonları ve Eserleri Keşfet — OpenDesign',
      'Topluluk şablonlarına, oynanabilir oyunlara, hareket ön ayarlarına ve tasarım başlangıçlarına göz atıp OpenDesign içinde hemen remix yapın.',
      'OpenDesign şablonları, AI şablonları, şablon remix, video ön ayarları, oyun şablonları',
    ],
  }),

  '/design': Object.freeze({
    en: [
      'Design Studio — AI UI, Web & Brand Workspace | OpenDesign',
      'Generate brand-consistent websites, product UI, slides, and posters in OpenDesign with live editing and design systems.',
      'OpenDesign, AI UI design, AI web design, brand design workspace, design systems',
    ],
    'zh-CN': [
      '设计工作室 — AI 界面、网页与品牌设计 | OpenDesign',
      '在 OpenDesign 中结合设计系统生成品牌一致的网页、产品 UI、演示文稿与海报，并支持实时在线编辑。',
      'OpenDesign, AI UI 设计, AI 网页设计, 品牌设计工作台, 设计系统',
    ],
    ja: [
      'デザインスタジオ — AI UI・Web・ブランド制作 | OpenDesign',
      'デザインシステムを活用し、ブランドに一貫した Web サイト、UI、スライド、ポスターを OpenDesign で生成・リアルタイム編集できます。',
      'OpenDesign, AI UI デザイン, AI Web デザイン, ブランドデザイン, デザインシステム',
    ],
    ko: [
      '디자인 스튜디오 — AI UI·웹·브랜드 디자인 | OpenDesign',
      '디자인 시스템을 기반으로 브랜드 일관성을 갖춘 웹사이트, 제품 UI, 슬라이드, 포스터를 OpenDesign에서 생성하고 실시간 편집하세요.',
      'OpenDesign, AI UI 디자인, AI 웹 디자인, 브랜드 디자인, 디자인 시스템',
    ],
    de: [
      'Design Studio — KI-UI-, Web- & Markendesign | OpenDesign',
      'Erstelle markenkonsistente Websites, Produkt-UIs, Präsentationen und Poster in OpenDesign mit Live-Bearbeitung und Design-Systemen.',
      'OpenDesign, KI-UI-Design, KI-Webdesign, Markendesign, Design-Systeme',
    ],
    fr: [
      'Design Studio — UI, Web et identité de marque IA | OpenDesign',
      'Générez des sites web, interfaces produit, présentations et affiches cohérents avec votre marque grâce aux design systems d’OpenDesign.',
      'OpenDesign, design UI IA, design web IA, identité de marque, design systems',
    ],
    ru: [
      'Дизайн-студия — ИИ-интерфейсы, веб и бренд | OpenDesign',
      'Создавайте сайты, продуктовые интерфейсы, презентации и постеры в едином стиле бренда с дизайн-системами и онлайн-редактированием в OpenDesign.',
      'OpenDesign, ИИ UI-дизайн, веб-дизайн ИИ, дизайн-системы, бренд-дизайн',
    ],
    es: [
      'Design Studio — UI, Web y Marca con IA | OpenDesign',
      'Genera sitios web, interfaces de producto, presentaciones y pósteres coherentes con tu marca mediante sistemas de diseño en OpenDesign.',
      'OpenDesign, diseño UI IA, diseño web IA, diseño de marca, sistemas de diseño',
    ],
    'pt-BR': [
      'Design Studio — UI, Web e Marca com IA | OpenDesign',
      'Crie sites, interfaces de produto, apresentações e pôsteres alinhados à sua marca com sistemas de design e edição ao vivo no OpenDesign.',
      'OpenDesign, design de UI com IA, web design IA, design de marca, design systems',
    ],
    it: [
      'Design Studio — UI, Web e Brand con IA | OpenDesign',
      'Genera siti web, interfacce prodotto, presentazioni e poster coerenti con il tuo brand grazie ai design system e all’editing live di OpenDesign.',
      'OpenDesign, design UI IA, web design IA, brand design, design system',
    ],
    tr: [
      'Tasarım Stüdyosu — AI UI, Web ve Marka Tasarımı | OpenDesign',
      'OpenDesign tasarım sistemleri ve canlı düzenleme ile markanızla uyumlu web siteleri, ürün arayüzleri, slaytlar ve afişler oluşturun.',
      'OpenDesign, AI UI tasarımı, AI web tasarımı, marka tasarımı, tasarım sistemleri',
    ],
  }),

  '/motion': Object.freeze({
    en: [
      'Motion Studio — AI Video & Motion Graphics | OpenMotion',
      'Turn prompts, references, and templates into editable motion graphics and promo videos on a live timeline in OpenMotion.',
      'OpenMotion, AI motion graphics, editable AI video, online motion editor, promo video maker',
    ],
    'zh-CN': [
      '动效视频工作室 — AI 动效与可编辑视频 | OpenMotion',
      '在 OpenMotion 中将提示词、参考视频与模板转化为可编辑时间轴动效与宣传视频，随时精修并导出。',
      'OpenMotion, AI 动效视频, 可编辑 AI 视频, 在线动效编辑器, 宣传视频制作',
    ],
    ja: [
      'モーションスタジオ — AI 動画・モーショングラフィックス | OpenMotion',
      'プロンプトや参考動画、テンプレートから編集可能なモーショングラフィックスやプロモ動画を OpenMotion のタイムライン上で制作できます。',
      'OpenMotion, AI モーショングラフィックス, 編集可能な AI 動画, 動画エディタ',
    ],
    ko: [
      '모션 스튜디오 — AI 영상 및 모션 그래픽 | OpenMotion',
      '프롬프트, 레퍼런스 영상, 템플릿을 OpenMotion 라이브 타임라인에서 편집 가능한 모션 그래픽과 홍보 영상으로 완성하세요.',
      'OpenMotion, AI 모션 그래픽, 편집 가능한 AI 영상, 온라인 모션 에디터',
    ],
    de: [
      'Motion Studio — KI-Videos & Motion Graphics | OpenMotion',
      'Verwandle Prompts, Referenzen und Vorlagen auf einer Live-Timeline in OpenMotion in editierbare Motion Graphics und Promo-Videos.',
      'OpenMotion, KI Motion Graphics, editierbare KI-Videos, Online Motion Editor',
    ],
    fr: [
      'Motion Studio — Vidéo IA et Motion Design | OpenMotion',
      'Transformez prompts, références et modèles en vidéos animées et motion design éditables sur une timeline en direct dans OpenMotion.',
      'OpenMotion, motion design IA, vidéo IA éditable, éditeur motion en ligne',
    ],
    ru: [
      'Моушн-студия — ИИ-видео и моушн-графика | OpenMotion',
      'Превращайте промпты, референсы и шаблоны в редактируемую моушн-графику и промо-видео на живом таймлайне в OpenMotion.',
      'OpenMotion, ИИ моушн-графика, редактируемое ИИ-видео, онлайн видеоредактор',
    ],
    es: [
      'Motion Studio — Vídeo IA y Motion Graphics | OpenMotion',
      'Convierte prompts, referencias y plantillas en motion graphics y vídeos promocionales editables en una línea de tiempo en OpenMotion.',
      'OpenMotion, motion graphics IA, vídeo IA editable, editor de movimiento online',
    ],
    'pt-BR': [
      'Motion Studio — Vídeo IA e Motion Graphics | OpenMotion',
      'Transforme prompts, referências e templates em motion graphics e vídeos promocionais editáveis em linha do tempo ao vivo no OpenMotion.',
      'OpenMotion, motion graphics IA, vídeo IA editável, editor motion online',
    ],
    it: [
      'Motion Studio — Video IA e Motion Graphics | OpenMotion',
      'Trasforma prompt, riferimenti e template in motion graphics e video promozionali modificabili su timeline live con OpenMotion.',
      'OpenMotion, motion graphics IA, video IA modificabile, editor motion online',
    ],
    tr: [
      'Motion Studio — AI Video ve Hareketli Grafikler | OpenMotion',
      'OpenMotion canlı zaman çizelgesinde istemleri, referansları ve şablonları düzenlenebilir hareketli grafiklere ve tanıtım videolarına dönüştürün.',
      'OpenMotion, AI hareketli grafik, düzenlenebilir AI video, çevrimiçi video düzenleyici',
    ],
  }),

  '/game': Object.freeze({
    en: [
      'Game Studio — Build & Remix Playable AI Games | OpenGame',
      'Create, test, and remix playable browser games and interactive ads from prompts or templates in OpenGame.',
      'OpenGame, AI game maker, playable game creator, remix browser games, interactive ads',
    ],
    'zh-CN': [
      '游戏工作室 — AI 创建与改编可玩小游戏 | OpenGame',
      '在 OpenGame 中用提示词或模板快速创建、试玩并改编可运行的网页小游戏与试玩广告。',
      'OpenGame, AI 做游戏, 可玩网页游戏, 游戏模板改编, 试玩广告制作',
    ],
    ja: [
      'ゲームスタジオ — 遊べる AI ゲームを制作・リミックス | OpenGame',
      'プロンプトやテンプレートから遊べるブラウザゲームやプレイアブル広告を OpenGame で制作・テスト・リミックスできます。',
      'OpenGame, AI ゲーム制作, ブラウザゲーム, ゲームリミックス, プレイアブル広告',
    ],
    ko: [
      '게임 스튜디오 — 플레이 가능한 AI 게임 제작·리믹스 | OpenGame',
      '프롬프트나 템플릿으로 플레이 가능한 브라우저 게임과 인터랙티브 광고를 OpenGame에서 제작하고 바로 테스트·리믹스하세요.',
      'OpenGame, AI 게임 제작, 브라우저 게임, 게임 템플릿 리믹스, 플레이어블 광고',
    ],
    de: [
      'Game Studio — Spielbare KI-Games erstellen & remixen | OpenGame',
      'Erstelle, teste und remixe spielbare Browsergames und interaktive Playable Ads aus Prompts oder Vorlagen in OpenGame.',
      'OpenGame, KI-Spiele erstellen, Browsergame-Generator, Spielvorlagen remixen',
    ],
    fr: [
      'Game Studio — Créez et remixez des jeux IA jouables | OpenGame',
      'Créez, testez et remixez des jeux navigateur jouables et des publicités interactives à partir de prompts ou de modèles dans OpenGame.',
      'OpenGame, créateur de jeux IA, jeux navigateur, remix de jeux, playable ads',
    ],
    ru: [
      'Игровая студия — Создавайте и ремиксите ИИ-игры | OpenGame',
      'Создавайте, тестируйте и ремиксите браузерные игры и интерактивную рекламу по промптам или шаблонам в OpenGame.',
      'OpenGame, создание ИИ-игр, браузерные игры, ремикс игр, playable ads',
    ],
    es: [
      'Game Studio — Crea y remezcla juegos IA jugables | OpenGame',
      'Crea, prueba y remezcla juegos de navegador jugables y anuncios interactivos desde prompts o plantillas en OpenGame.',
      'OpenGame, creador de juegos IA, juegos de navegador, remezclar juegos, playable ads',
    ],
    'pt-BR': [
      'Game Studio — Crie e remixe jogos de IA jogáveis | OpenGame',
      'Crie, teste e remixe jogos de navegador jogáveis e anúncios interativos a partir de prompts ou templates no OpenGame.',
      'OpenGame, criador de jogos IA, jogos de navegador, remixar jogos, playable ads',
    ],
    it: [
      'Game Studio — Crea e remixa giochi IA giocabili | OpenGame',
      'Crea, testa e remixa giochi browser giocabili e annunci interattivi partendo da prompt o template con OpenGame.',
      'OpenGame, creatore giochi IA, giochi browser, remix giochi, playable ads',
    ],
    tr: [
      'Oyun Stüdyosu — Oynanabilir AI Oyunlar Üret ve Remixle | OpenGame',
      'OpenGame ile istemlerden veya şablonlardan oynanabilir tarayıcı oyunları ve etkileşimli reklamlar oluşturun, test edin ve remixleyin.',
      'OpenGame, AI oyun yapıcı, tarayıcı oyunu üretici, oyun şablonu remix',
    ],
  }),

  '/short-drama': Object.freeze({
    en: [
      'Short Drama & Motion Comic Studio | OpenTV',
      'Produce AI short dramas, motion comics, and multi-shot vertical episodes with character consistency and node workflows in OpenTV.',
      'OpenTV, AI short drama studio, AI motion comic, vertical drama generator, AI filmmaking',
    ],
    'zh-CN': [
      '短剧与漫剧创作工作室 | OpenTV',
      '在 OpenTV 中使用节点画布与角色一致性工作流，高效制作 AI 短剧、漫剧与多分镜竖屏剧集。',
      'OpenTV, AI 短剧制作, AI 漫剧工作室, 竖屏短剧生成, 分镜工作流',
    ],
    ja: [
      'ショートドラマ＆モーションコミックスタジオ | OpenTV',
      'キャラクターの一貫性とノードワークフローを活用し、OpenTV で AI ショートドラマやモーションコミック、縦型エピソードを制作できます。',
      'OpenTV, AI ショートドラマ, モーションコミック, 縦型ドラマ制作, AI 映像制作',
    ],
    ko: [
      '숏폼 드라마 & 모션 코믹 스튜디오 | OpenTV',
      '캐릭터 일관성과 노드 워크플로로 OpenTV에서 AI 숏폼 드라마, 모션 코믹, 멀티 샷 세로 에피소드를 제작하세요.',
      'OpenTV, AI 숏폼 드라마, 모션 코믹, 세로 드라마 제작, AI 영상 워크플로',
    ],
    de: [
      'Short-Drama- & Motion-Comic-Studio | OpenTV',
      'Produziere KI-Kurzdramen, Motion Comics und vertikale Multi-Shot-Episoden mit konsistenten Figuren und Node-Workflows in OpenTV.',
      'OpenTV, KI-Kurzdrama, Motion Comic Studio, vertikale Episoden, KI-Filmproduktion',
    ],
    fr: [
      'Studio Short Drama & Motion Comic | OpenTV',
      'Produisez des dramas courts IA, motion comics et épisodes verticaux multi-plans avec cohérence des personnages dans OpenTV.',
      'OpenTV, studio short drama IA, motion comic IA, épisodes verticaux, création vidéo IA',
    ],
    ru: [
      'Студия коротких драм и моушн-комиксов | OpenTV',
      'Создавайте ИИ-короткометражные драмы, моушн-комиксы и вертикальные серии с сохранением персонажей и нодовыми сценариями в OpenTV.',
      'OpenTV, ИИ короткие драмы, моушн-комиксы, вертикальные сериалы, ИИ-видео',
    ],
    es: [
      'Estudio de Dramas Cortos y Motion Comics | OpenTV',
      'Produce dramas cortos con IA, motion comics y episodios verticales multiplano con coherencia de personajes y flujos por nodos en OpenTV.',
      'OpenTV, dramas cortos IA, motion comic IA, episodios verticales, cine IA',
    ],
    'pt-BR': [
      'Estúdio de Dramas Curtos e Motion Comics | OpenTV',
      'Produza dramas curtos com IA, motion comics e episódios verticais multiplano com consistência de personagens e fluxos em nós no OpenTV.',
      'OpenTV, dramas curtos IA, motion comic IA, episódios verticais, produção audiovisual IA',
    ],
    it: [
      'Studio Short Drama e Motion Comic | OpenTV',
      'Produci short drama IA, motion comic ed episodi verticali multi-scena con coerenza dei personaggi e workflow a nodi in OpenTV.',
      'OpenTV, short drama IA, motion comic IA, episodi verticali, video IA',
    ],
    tr: [
      'Kısa Drama ve Hareketli Çizgi Roman Stüdyosu | OpenTV',
      'OpenTV ile karakter tutarlılığı ve düğüm iş akışlarıyla yapay zekâ kısa dramaları, hareketli çizgi romanlar ve dikey bölümler üretin.',
      'OpenTV, AI kısa drama, hareketli çizgi roman, dikey dizi üretici, AI film yapımı',
    ],
  }),

  '/cinema': Object.freeze({
    en: [
      'Cinema Studio — AI Film & Cinematic Video | OpenMotion',
      'Direct cinematic shots, storyboards, and film-style sequences with camera control and multi-model generation in OpenMotion.',
      'OpenMotion, AI cinema studio, cinematic AI video, AI film generator, storyboard to video',
    ],
    'zh-CN': [
      '电影镜头工作室 — AI 电影级视频创作 | OpenMotion',
      '在 OpenMotion 中通过导演运镜控制与多模型生成，制作电影级镜头、分镜与影视短片序列。',
      'OpenMotion, AI 电影工作室, 电影级 AI 视频, AI 影视生成, 分镜转视频',
    ],
    ja: [
      'シネマスタジオ — AI 映画・シネマティック動画 | OpenMotion',
      'カメラ制御とマルチモデル生成で、シネマティックなショットやストーリーボード映像を OpenMotion で演出・制作できます。',
      'OpenMotion, AI シネマスタジオ, シネマティック動画, AI 映画制作, ストーリーボード動画',
    ],
    ko: [
      '시네마 스튜디오 — AI 영화 및 시네마틱 영상 | OpenMotion',
      '카메라 제어와 멀티 모델 생성으로 OpenMotion에서 영화 같은 샷, 스토리보드, 시네마틱 시퀀스를 연출하세요.',
      'OpenMotion, AI 시네마 스튜디오, 시네마틱 AI 영상, AI 영화 제작, 스토리보드 영상',
    ],
    de: [
      'Cinema Studio — KI-Film & Kino-Sequenzen | OpenMotion',
      'Inszeniere filmreife Einstellungen, Storyboards und Kino-Sequenzen mit Kamerasteuerung und Multi-Modell-Generierung in OpenMotion.',
      'OpenMotion, KI Cinema Studio, filmische KI-Videos, Storyboard zu Video',
    ],
    fr: [
      'Cinema Studio — Film IA et vidéo cinématographique | OpenMotion',
      'Réalisez des plans cinématographiques, storyboards et séquences filmiques avec contrôle caméra et génération multi-modèles dans OpenMotion.',
      'OpenMotion, studio cinéma IA, vidéo cinématographique IA, storyboard vers vidéo',
    ],
    ru: [
      'Киностудия — ИИ-кино и кинематографичное видео | OpenMotion',
      'Режиссируйте кинематографичные кадры, раскадровки и видеосцены с управлением камерой и мультимодельной генерацией в OpenMotion.',
      'OpenMotion, ИИ киностудия, кинематографичное видео, раскадровка в видео',
    ],
    es: [
      'Cinema Studio — Cine y vídeo cinematográfico IA | OpenMotion',
      'Dirige planos cinematográficos, storyboards y secuencias de cine con control de cámara y generación multimodelo en OpenMotion.',
      'OpenMotion, estudio de cine IA, vídeo cinematográfico IA, storyboard a vídeo',
    ],
    'pt-BR': [
      'Cinema Studio — Cinema e vídeo cinematográfico IA | OpenMotion',
      'Dirija planos cinematográficos, storyboards e sequências de filme com controle de câmera e geração multimodelo no OpenMotion.',
      'OpenMotion, estúdio de cinema IA, vídeo cinematográfico IA, storyboard para vídeo',
    ],
    it: [
      'Cinema Studio — Film e video cinematografici IA | OpenMotion',
      'Dirigi inquadrature cinematografiche, storyboard e sequenze filmiche con controllo camera e generazione multimodello in OpenMotion.',
      'OpenMotion, cinema studio IA, video cinematografico IA, storyboard in video',
    ],
    tr: [
      'Sinema Stüdyosu — AI Film ve Sinematik Video | OpenMotion',
      'OpenMotion ile kamera kontrolü ve çoklu model üretimi kullanarak sinematik çekimler, storyboard ve film sekansları yönetin.',
      'OpenMotion, AI sinema stüdyosu, sinematik AI video, storyboarddan video',
    ],
  }),

  '/sound': Object.freeze({
    en: [
      'Sound Studio — AI Audio, Music & Sound Design | OpenDesign',
      'Compose background music, voiceovers, and custom sound effects for videos and games directly inside OpenDesign.',
      'OpenDesign, AI sound studio, AI audio workspace, video sound design, AI music and voice',
    ],
    'zh-CN': [
      '音频工作室 — AI 配乐、配音与音效设计 | OpenDesign',
      '在 OpenDesign 中一站式创作视频与游戏所需的背景音乐、多语种配音与定制音效。',
      'OpenDesign, AI 音频工作室, 视频配乐, AI 配音, 音效生成',
    ],
    ja: [
      'サウンドスタジオ — AI 音楽・ナレーション・効果音 | OpenDesign',
      '動画やゲーム向けの BGM、ナレーション、カスタム効果音を OpenDesign 内でまとめて制作できます。',
      'OpenDesign, AI サウンドスタジオ, AI 音楽生成, ナレーション, 効果音制作',
    ],
    ko: [
      '사운드 스튜디오 — AI 음악·보이스오버·사운드 디자인 | OpenDesign',
      '영상과 게임에 필요한 배경음악, 다국어 내레이션, 맞춤형 효과음을 OpenDesign 안에서 한 번에 제작하세요.',
      'OpenDesign, AI 사운드 스튜디오, AI 음악, 보이스오버, 효과음 생성',
    ],
    de: [
      'Sound Studio — KI-Audio, Musik & Sounddesign | OpenDesign',
      'Komponiere Hintergrundmusik, Voiceovers und individuelle Soundeffekte für Videos und Spiele direkt in OpenDesign.',
      'OpenDesign, KI Sound Studio, KI-Audio, Video-Sounddesign, KI-Musik',
    ],
    fr: [
      'Sound Studio — Audio, musique et design sonore IA | OpenDesign',
      'Composez musiques de fond, voix off et effets sonores sur mesure pour vos vidéos et jeux directement dans OpenDesign.',
      'OpenDesign, studio audio IA, design sonore vidéo, musique IA, voix off IA',
    ],
    ru: [
      'Аудиостудия — ИИ-музыка, озвучка и саунд-дизайн | OpenDesign',
      'Создавайте фоновую музыку, озвучку и звуковые эффекты для видео и игр прямо в OpenDesign.',
      'OpenDesign, ИИ аудиостудия, саунд-дизайн, ИИ-музыка, озвучка видео',
    ],
    es: [
      'Sound Studio — Audio, música y diseño sonoro IA | OpenDesign',
      'Compón música de fondo, locuciones y efectos de sonido a medida para vídeos y juegos directamente en OpenDesign.',
      'OpenDesign, estudio de sonido IA, diseño sonoro, música IA, locución IA',
    ],
    'pt-BR': [
      'Sound Studio — Áudio, música e design de som IA | OpenDesign',
      'Componha trilhas sonoras, narrações e efeitos sonoros personalizados para vídeos e jogos diretamente no OpenDesign.',
      'OpenDesign, estúdio de som IA, design de som, música IA, narração IA',
    ],
    it: [
      'Sound Studio — Audio, musica e sound design IA | OpenDesign',
      'Componi musiche di sottofondo, voiceover ed effetti sonori personalizzati per video e giochi direttamente in OpenDesign.',
      'OpenDesign, studio audio IA, sound design video, musica IA, voiceover IA',
    ],
    tr: [
      'Ses Stüdyosu — AI Müzik, Seslendirme ve Ses Tasarımı | OpenDesign',
      'Videolar ve oyunlar için arka plan müziği, seslendirme ve özel ses efektlerini doğrudan OpenDesign içinde üretin.',
      'OpenDesign, AI ses stüdyosu, ses tasarımı, AI müzik, AI seslendirme',
    ],
  }),

  '/shorts': Object.freeze({
    en: [
      'Shorts Studio — AI Short-Form Video Creator | OpenMotion',
      'Create vertical short-form videos, reels, and social clips with editable scenes, captions, and pacing in OpenMotion.',
      'OpenMotion, AI shorts maker, vertical video generator, AI reels creator, short-form video',
    ],
    'zh-CN': [
      '短视频工作室 — AI 竖屏短视频创作 | OpenMotion',
      '在 OpenMotion 中快速制作竖屏短视频、Reels 与社媒爆款片段，支持可编辑分镜、字幕与节奏控制。',
      'OpenMotion, AI 短视频制作, 竖屏视频生成, 社媒短视频, 字幕动效',
    ],
    ja: [
      'ショート動画スタジオ — AI 縦型ショート動画制作 | OpenMotion',
      '編集可能なシーン、字幕、テンポ調整を備えた縦型ショート動画や Reels、SNS クリップを OpenMotion で制作できます。',
      'OpenMotion, AI ショート動画, 縦型動画制作, Reels 作成, SNS 動画',
    ],
    ko: [
      '쇼츠 스튜디오 — AI 숏폼 세로 영상 제작 | OpenMotion',
      '편집 가능한 씬, 자막, 템포 제어로 세로형 숏폼 영상, 릴스, 소셜 클립을 OpenMotion에서 빠르게 제작하세요.',
      'OpenMotion, AI 쇼츠 제작, 세로 영상 생성, 릴스 제작, 숏폼 비디오',
    ],
    de: [
      'Shorts Studio — KI-Kurzvideos & Reels erstellen | OpenMotion',
      'Erstelle vertikale Kurzvideos, Reels und Social Clips mit editierbaren Szenen, Untertiteln und präzisem Timing in OpenMotion.',
      'OpenMotion, KI-Kurzvideos, vertikale Videos, Reels erstellen, Social Clips',
    ],
    fr: [
      'Shorts Studio — Créateur de vidéos courtes IA | OpenMotion',
      'Créez des vidéos verticales courtes, Reels et clips sociaux avec scènes éditables, sous-titres et rythme maîtrisé dans OpenMotion.',
      'OpenMotion, vidéos courtes IA, vidéo verticale, créateur de Reels, clips sociaux',
    ],
    ru: [
      'Студия Shorts — Создание вертикальных ИИ-роликов | OpenMotion',
      'Создавайте вертикальные короткие видео, Reels и клипы для соцсетей с редактируемыми сценами, субтитрами и динамичным монтажом в OpenMotion.',
      'OpenMotion, создание Shorts ИИ, вертикальное видео, Reels генератор, короткие ролики',
    ],
    es: [
      'Shorts Studio — Creador de vídeos cortos IA | OpenMotion',
      'Crea vídeos verticales cortos, Reels y clips sociales con escenas editables, subtítulos y ritmo preciso en OpenMotion.',
      'OpenMotion, creador de Shorts IA, vídeo vertical, creador de Reels, clips sociales',
    ],
    'pt-BR': [
      'Shorts Studio — Criador de vídeos curtos IA | OpenMotion',
      'Crie vídeos verticais curtos, Reels e clipes sociais com cenas editáveis, legendas e ritmo ajustável no OpenMotion.',
      'OpenMotion, criador de Shorts IA, vídeo vertical, criador de Reels, vídeos curtos',
    ],
    it: [
      'Shorts Studio — Creatore di video brevi IA | OpenMotion',
      'Crea video verticali brevi, Reels e clip social con scene modificabili, sottotitoli e ritmo curato in OpenMotion.',
      'OpenMotion, creatore Shorts IA, video verticali, creatore Reels, clip social',
    ],
    tr: [
      'Shorts Stüdyosu — AI Kısa Dikey Video Üretici | OpenMotion',
      'OpenMotion ile düzenlenebilir sahneler, altyazılar ve tempo kontrolüyle dikey kısa videolar, Reels ve sosyal medya klipleri üretin.',
      'OpenMotion, AI kısa video, dikey video üretici, Reels oluşturucu, sosyal medya videosu',
    ],
  }),

  '/marketing': Object.freeze({
    en: [
      'Marketing Studio — AI Ads, Banners & Promo Videos | OpenMotion',
      'Produce campaign visuals, product launch videos, social banners, and ad variations at scale in OpenMotion.',
      'OpenMotion, AI marketing studio, AI ad creator, product launch video, campaign visuals',
    ],
    'zh-CN': [
      '营销工作室 — AI 广告、海报与产品发布视频 | OpenMotion',
      '在 OpenMotion 中批量制作活动主视觉、产品发布视频、社媒横幅与多版本广告素材。',
      'OpenMotion, AI 营销工作室, 广告视频制作, 产品发布视频, 活动视觉设计',
    ],
    ja: [
      'マーケティングスタジオ — AI 広告・バナー・プロモ動画 | OpenMotion',
      'キャンペーンビジュアル、製品ローンチ動画、SNS バナー、広告バリエーションを OpenMotion で効率よく量産できます。',
      'OpenMotion, AI マーケティング, 広告動画制作, ローンチ動画, キャンペーンバナー',
    ],
    ko: [
      '마케팅 스튜디오 — AI 광고·배너·프로모션 영상 | OpenMotion',
      '캠페인 비주얼, 제품 런칭 영상, 소셜 배너, 다양한 광고 소재를 OpenMotion에서 빠르게 제작하세요.',
      'OpenMotion, AI 마케팅 스튜디오, AI 광고 영상, 제품 런칭 영상, 캠페인 배너',
    ],
    de: [
      'Marketing Studio — KI-Anzeigen, Banner & Promo-Videos | OpenMotion',
      'Produziere Kampagnen-Visuals, Produktlaunch-Videos, Social-Banner und Anzeigenvarianten im großen Maßstab mit OpenMotion.',
      'OpenMotion, KI-Marketing-Studio, Werbevideos erstellen, Produktlaunch-Video',
    ],
    fr: [
      'Marketing Studio — Publicités, bannières et vidéos promo IA | OpenMotion',
      'Produisez visuels de campagne, vidéos de lancement produit, bannières sociales et déclinaisons publicitaires à grande échelle dans OpenMotion.',
      'OpenMotion, studio marketing IA, créateur de publicités, vidéo de lancement',
    ],
    ru: [
      'Маркетинг-студия — ИИ-реклама, баннеры и промо-видео | OpenMotion',
      'Создавайте визуалы для кампаний, ролики запуска продуктов, баннеры для соцсетей и варианты рекламы в OpenMotion.',
      'OpenMotion, ИИ маркетинг-студия, рекламные видео, промо-ролики, баннеры',
    ],
    es: [
      'Marketing Studio — Anuncios, banners y vídeos promo IA | OpenMotion',
      'Produce visuales de campaña, vídeos de lanzamiento, banners sociales y variaciones de anuncios a escala en OpenMotion.',
      'OpenMotion, estudio de marketing IA, creador de anuncios, vídeo de lanzamiento',
    ],
    'pt-BR': [
      'Marketing Studio — Anúncios, banners e vídeos promo IA | OpenMotion',
      'Produza visuais de campanha, vídeos de lançamento de produto, banners sociais e variações de anúncios em escala no OpenMotion.',
      'OpenMotion, estúdio de marketing IA, criador de anúncios, vídeo de lançamento',
    ],
    it: [
      'Marketing Studio — Annunci, banner e video promo IA | OpenMotion',
      'Produci visual di campagna, video di lancio prodotto, banner social e varianti pubblicitarie su scala con OpenMotion.',
      'OpenMotion, marketing studio IA, creatore annunci, video di lancio',
    ],
    tr: [
      'Pazarlama Stüdyosu — AI Reklam, Banner ve Tanıtım Videoları | OpenMotion',
      'OpenMotion ile kampanya görselleri, ürün lansman videoları, sosyal medya bannerları ve reklam varyasyonlarını ölçekli üretin.',
      'OpenMotion, AI pazarlama stüdyosu, reklam videosu, ürün lansman videosu, kampanya görseli',
    ],
  }),

  '/explainer': Object.freeze({
    en: [
      'Explainer Studio — AI Product Explainer Videos | OpenMotion',
      'Turn product features, docs, and scripts into clear animated explainer videos with editable scenes in OpenMotion.',
      'OpenMotion, AI explainer video maker, product demo video, SaaS explainer, animated explainer',
    ],
    'zh-CN': [
      '解说视频工作室 — AI 产品演示与动画解说视频 | OpenMotion',
      '在 OpenMotion 中将产品功能、文档与脚本转化为清晰易懂的动画解说与产品演示视频，场景全程可编辑。',
      'OpenMotion, AI 解说视频, 产品演示视频, SaaS 介绍动画, 动效解说',
    ],
    ja: [
      '解説動画スタジオ — AI 製品紹介・解説アニメーション | OpenMotion',
      '製品機能やドキュメント、台本をわかりやすいアニメーション解説動画に変換し、OpenMotion で各シーンを自在に編集できます。',
      'OpenMotion, AI 解説動画, 製品デモ動画, SaaS 紹介動画, アニメーション解説',
    ],
    ko: [
      '설명 영상 스튜디오 — AI 제품 소개·애니메이션 영상 | OpenMotion',
      '제품 기능, 문서, 스크립트를 명확한 애니메이션 설명 영상으로 바꾸고 OpenMotion에서 장면을 자유롭게 편집하세요.',
      'OpenMotion, AI 설명 영상, 제품 데모 영상, SaaS 소개 영상, 애니메이션 설명',
    ],
    de: [
      'Explainer Studio — KI-Erklärvideos für Produkte | OpenMotion',
      'Verwandle Produktfunktionen, Dokumentationen und Skripte in klare animierte Erklärvideos mit editierbaren Szenen in OpenMotion.',
      'OpenMotion, KI-Erklärvideo, Produktdemo-Video, SaaS-Erklärvideo, animierte Erklärung',
    ],
    fr: [
      'Explainer Studio — Vidéos explicatives produit IA | OpenMotion',
      'Transformez fonctionnalités produit, documentations et scripts en vidéos explicatives animées et éditables dans OpenMotion.',
      'OpenMotion, vidéo explicative IA, démo produit, vidéo SaaS, animation explicative',
    ],
    ru: [
      'Студия эксплейнеров — ИИ-видеообзоры продуктов | OpenMotion',
      'Превращайте функции продукта, документацию и сценарии в понятные анимированные эксплейнеры с редактируемыми сценами в OpenMotion.',
      'OpenMotion, ИИ эксплейнер, демо-видео продукта, анимация для SaaS',
    ],
    es: [
      'Explainer Studio — Vídeos explicativos de producto IA | OpenMotion',
      'Convierte funciones de producto, documentación y guiones en vídeos explicativos animados con escenas editables en OpenMotion.',
      'OpenMotion, vídeo explicativo IA, demo de producto, vídeo SaaS, explicación animada',
    ],
    'pt-BR': [
      'Explainer Studio — Vídeos explicativos de produto IA | OpenMotion',
      'Transforme recursos do produto, documentação e roteiros em vídeos explicativos animados com cenas editáveis no OpenMotion.',
      'OpenMotion, vídeo explicativo IA, demo de produto, vídeo SaaS, animação explicativa',
    ],
    it: [
      'Explainer Studio — Video esplicativi prodotto IA | OpenMotion',
      'Trasforma funzionalità prodotto, documentazione e script in chiari video esplicativi animati con scene modificabili in OpenMotion.',
      'OpenMotion, video esplicativo IA, demo prodotto, video SaaS, animazione esplicativa',
    ],
    tr: [
      'Açıklayıcı Video Stüdyosu — AI Ürün Tanıtım Videoları | OpenMotion',
      'OpenMotion ile ürün özelliklerini, dokümanları ve senaryoları düzenlenebilir sahnelere sahip net animasyonlu açıklayıcı videolara dönüştürün.',
      'OpenMotion, AI açıklayıcı video, ürün demo videosu, SaaS tanıtım videosu',
    ],
  }),

  '/3d': Object.freeze({
    en: [
      '3D Studio — AI 3D Assets, Scenes & Motion | OpenMotion',
      'Generate and animate 3D visuals, product showcases, and stylized 3D scenes for web, video, and games in OpenMotion.',
      'OpenMotion, AI 3D studio, AI 3D scene generator, 3D motion graphics, 3D product video',
    ],
    'zh-CN': [
      '3D 工作室 — AI 3D 场景、产品展示与动效 | OpenMotion',
      '在 OpenMotion 中生成并驱动 3D 视觉、产品展示与风格化 3D 场景，适配网页、视频与游戏创作。',
      'OpenMotion, AI 3D 工作室, 3D 场景生成, 3D 动效视频, 3D 产品展示',
    ],
    ja: [
      '3D スタジオ — AI 3D アセット・シーン・モーション | OpenMotion',
      'Web・動画・ゲーム向けの 3D ビジュアル、製品ショーケース、スタイライズド 3D シーンを OpenMotion で生成・アニメーション化できます。',
      'OpenMotion, AI 3D スタジオ, 3D シーン生成, 3D モーショングラフィックス, 3D 製品動画',
    ],
    ko: [
      '3D 스튜디오 — AI 3D 에셋·씬·모션 | OpenMotion',
      '웹, 영상, 게임을 위한 3D 비주얼, 제품 쇼케이스, 스타일리시한 3D 씬을 OpenMotion에서 생성하고 애니메이션화하세요.',
      'OpenMotion, AI 3D 스튜디오, 3D 씬 생성, 3D 모션 그래픽, 3D 제품 영상',
    ],
    de: [
      '3D Studio — KI-3D-Assets, Szenen & Motion | OpenMotion',
      'Erzeuge und animiere 3D-Visuals, Produkt-Showcases und stilisierte 3D-Szenen für Web, Video und Spiele in OpenMotion.',
      'OpenMotion, KI 3D Studio, 3D-Szenen-Generator, 3D Motion Graphics, 3D Produktvideo',
    ],
    fr: [
      '3D Studio — Scènes, visuels et animations 3D IA | OpenMotion',
      'Générez et animez des visuels 3D, présentations produit et scènes 3D stylisées pour le web, la vidéo et les jeux dans OpenMotion.',
      'OpenMotion, studio 3D IA, générateur de scènes 3D, motion design 3D, vidéo produit 3D',
    ],
    ru: [
      '3D-студия — ИИ 3D-сцены, ассеты и анимация | OpenMotion',
      'Создавайте и анимируйте 3D-визуалы, презентации продуктов и стилизованные 3D-сцены для веба, видео и игр в OpenMotion.',
      'OpenMotion, ИИ 3D-студия, генератор 3D-сцен, 3D моушн-графика, 3D презентация',
    ],
    es: [
      '3D Studio — Escenas, activos y movimiento 3D IA | OpenMotion',
      'Genera y anima visuales 3D, vitrinas de producto y escenas 3D estilizadas para web, vídeo y juegos en OpenMotion.',
      'OpenMotion, estudio 3D IA, generador de escenas 3D, motion 3D, vídeo producto 3D',
    ],
    'pt-BR': [
      '3D Studio — Cenas, ativos e animação 3D IA | OpenMotion',
      'Gere e anime visuais 3D, vitrines de produtos e cenas 3D estilizadas para web, vídeo e jogos no OpenMotion.',
      'OpenMotion, estúdio 3D IA, gerador de cenas 3D, motion 3D, vídeo de produto 3D',
    ],
    it: [
      '3D Studio — Asset, scene e animazioni 3D IA | OpenMotion',
      'Genera e anima visual 3D, vetrine prodotto e scene 3D stilizzate per web, video e giochi in OpenMotion.',
      'OpenMotion, studio 3D IA, generatore scene 3D, motion graphics 3D, video prodotto 3D',
    ],
    tr: [
      '3D Stüdyosu — AI 3D Varlıklar, Sahneler ve Hareket | OpenMotion',
      'OpenMotion ile web, video ve oyunlar için 3D görseller, ürün vitrinleri ve stilize 3D sahneler üretip canlandırın.',
      'OpenMotion, AI 3D stüdyo, 3D sahne üretici, 3D hareketli grafik, 3D ürün videosu',
    ],
  }),

  '/create/text-to-image': Object.freeze({
    en: [
      'AI Text to Image Generator | OpenDesign',
      'Generate high-resolution illustrations, product visuals, and concept art from text prompts with multiple flagship models in OpenDesign.',
      'AI text to image, AI image generator, prompt to image, multi-model image generator, OpenDesign',
    ],
    'zh-CN': [
      'AI 文生图工具 | OpenDesign',
      '在 OpenDesign 中调用多款旗舰生图模型，通过文字提示词生成高清插画、产品视觉与概念设计图。',
      'AI 文生图, AI 生图工具, 提示词生图, 多模型生图, OpenDesign',
    ],
    ja: [
      'AI テキストから画像生成 | OpenDesign',
      '複数のフラッグシップモデルを使い、テキストプロンプトから高解像度イラスト、製品ビジュアル、コンセプトアートを OpenDesign で生成できます。',
      'AI テキストから画像, AI 画像生成, プロンプト画像生成, OpenDesign',
    ],
    ko: [
      'AI 텍스트 투 이미지 생성기 | OpenDesign',
      'OpenDesign에서 여러 플래그십 모델로 텍스트 프롬프트만으로 고해상도 일러스트, 제품 비주얼, 콘셉트 아트를 생성하세요.',
      'AI 텍스트 투 이미지, AI 이미지 생성기, 프롬프트 이미지, OpenDesign',
    ],
    de: [
      'KI Text-zu-Bild-Generator | OpenDesign',
      'Erstelle hochauflösende Illustrationen, Produktvisuals und Konzeptkunst aus Text-Prompts mit führenden Modellen in OpenDesign.',
      'KI Text zu Bild, KI Bildgenerator, Prompt zu Bild, OpenDesign',
    ],
    fr: [
      'Générateur Texte vers Image IA | OpenDesign',
      'Générez des illustrations haute résolution, visuels produit et concept arts à partir de texte avec plusieurs modèles phares dans OpenDesign.',
      'Texte vers image IA, générateur d’images IA, prompt vers image, OpenDesign',
    ],
    ru: [
      'ИИ-генератор изображений по тексту | OpenDesign',
      'Создавайте иллюстрации высокого разрешения, продуктовые визуалы и концепт-арт по текстовым описаниям на базе ведущих моделей в OpenDesign.',
      'Текст в изображение ИИ, генератор изображений ИИ, промпт в картинку, OpenDesign',
    ],
    es: [
      'Generador de Texto a Imagen IA | OpenDesign',
      'Genera ilustraciones en alta resolución, visuales de producto y arte conceptual desde texto con múltiples modelos líderes en OpenDesign.',
      'Texto a imagen IA, generador de imágenes IA, prompt a imagen, OpenDesign',
    ],
    'pt-BR': [
      'Gerador de Texto para Imagem IA | OpenDesign',
      'Gere ilustrações em alta resolução, visuais de produto e arte conceitual a partir de texto com múltiplos modelos de ponta no OpenDesign.',
      'Texto para imagem IA, gerador de imagens IA, prompt para imagem, OpenDesign',
    ],
    it: [
      'Generatore Testo in Immagine IA | OpenDesign',
      'Genera illustrazioni ad alta risoluzione, visual di prodotto e concept art da prompt testuali con i migliori modelli in OpenDesign.',
      'Testo in immagine IA, generatore immagini IA, prompt in immagine, OpenDesign',
    ],
    tr: [
      'AI Metinden Görsel Üretici | OpenDesign',
      'OpenDesign içinde önde gelen çoklu modellerle metin istemlerinden yüksek çözünürlüklü illüstrasyonlar, ürün görselleri ve konsept sanat üretin.',
      'AI metinden görsel, AI görsel üretici, istemden görsel, OpenDesign',
    ],
  }),

  '/create/image-edit': Object.freeze({
    en: [
      'AI Image Editor — Prompt-Based Editing | OpenDesign',
      'Edit existing images with natural language prompts—replace objects, refine details, and adjust styles while keeping composition intact.',
      'AI image editor, prompt image editing, AI photo retouch, edit image with AI, OpenDesign',
    ],
    'zh-CN': [
      'AI 智能改图 — 提示词精准修图 | OpenDesign',
      '在 OpenDesign 中用自然语言精准编辑现有图片：替换物体、精修细节、调整风格，同时保持原有构图自然连贯。',
      'AI 改图, AI 图片编辑, 提示词修图, 智能抠改图, OpenDesign',
    ],
    ja: [
      'AI 画像編集 — プロンプトベース編集 | OpenDesign',
      '構図を保ったまま、自然言語プロンプトでオブジェクト置換・細部修正・スタイル変更まで OpenDesign で直感的に画像を編集できます。',
      'AI 画像編集, プロンプト画像編集, AI レタッチ, OpenDesign',
    ],
    ko: [
      'AI 이미지 편집기 — 프롬프트 기반 수정 | OpenDesign',
      '구도를 유지한 채 자연어 프롬프트로 오브젝트 교체, 디테일 보정, 스타일 변경까지 OpenDesign에서 간편하게 편집하세요.',
      'AI 이미지 편집, 프롬프트 사진 수정, AI 리터치, OpenDesign',
    ],
    de: [
      'KI-Bildeditor — Bearbeitung per Prompt | OpenDesign',
      'Bearbeite Bilder mit natürlicher Sprache – ersetze Objekte, verfeinere Details und passe Stile an, ohne die Komposition zu verlieren.',
      'KI Bildeditor, Prompt-Bildbearbeitung, KI Fotoretusche, OpenDesign',
    ],
    fr: [
      'Éditeur d’images IA — Retouche par prompt | OpenDesign',
      'Modifiez vos images en langage naturel : remplacez des objets, affinez les détails et ajustez le style tout en préservant la composition.',
      'Éditeur d’images IA, retouche photo IA, édition par prompt, OpenDesign',
    ],
    ru: [
      'ИИ-редактор изображений по промпту | OpenDesign',
      'Редактируйте изображения естественным языком: заменяйте объекты, уточняйте детали и меняйте стиль, сохраняя композицию в OpenDesign.',
      'ИИ редактор изображений, редактирование фото по промпту, ИИ ретушь, OpenDesign',
    ],
    es: [
      'Editor de Imágenes IA — Edición por Prompt | OpenDesign',
      'Edita imágenes con lenguaje natural: reemplaza objetos, perfecciona detalles y ajusta estilos manteniendo intacta la composición en OpenDesign.',
      'Editor de imágenes IA, edición por prompt, retoque fotográfico IA, OpenDesign',
    ],
    'pt-BR': [
      'Editor de Imagens IA — Edição por Prompt | OpenDesign',
      'Edite imagens com linguagem natural: substitua objetos, refine detalhes e ajuste estilos preservando a composição original no OpenDesign.',
      'Editor de imagens IA, edição por prompt, retoque de foto IA, OpenDesign',
    ],
    it: [
      'Editor Immagini IA — Modifica con Prompt | OpenDesign',
      'Modifica immagini esistenti con linguaggio naturale: sostituisci oggetti, rifinisci dettagli e cambia stile mantenendo la composizione in OpenDesign.',
      'Editor immagini IA, modifica immagini con prompt, ritocco foto IA, OpenDesign',
    ],
    tr: [
      'AI Görsel Düzenleyici — İstem Tabanlı Düzenleme | OpenDesign',
      'Kompozisyonu bozmadan doğal dil istemleriyle nesneleri değiştirin, detayları iyileştirin ve stilleri OpenDesign içinde düzenleyin.',
      'AI görsel düzenleyici, istemle fotoğraf düzenleme, AI rötuş, OpenDesign',
    ],
  }),

  '/create/remove-background': Object.freeze({
    en: [
      'AI Background Remover — Instant Cutouts | OpenDesign',
      'Remove image backgrounds cleanly in one click for products, portraits, and design assets with transparent PNG export in OpenDesign.',
      'AI background remover, remove background online, transparent PNG cutout, OpenDesign',
    ],
    'zh-CN': [
      'AI 一键抠图 — 智能去背景工具 | OpenDesign',
      '在 OpenDesign 中一键精准去除商品图、人像与设计素材背景，快速导出边缘干净的透明底 PNG。',
      'AI 抠图, 一键去背景, 透明背景 PNG, 在线抠图工具, OpenDesign',
    ],
    ja: [
      'AI 背景透過・切り抜きツール | OpenDesign',
      '商品写真、人物、デザイン素材の背景をワンクリックできれいに切り抜き、透過 PNG として OpenDesign からすぐ書き出せます。',
      'AI 背景透過, 背景削除オンライン, 透過 PNG 切り抜き, OpenDesign',
    ],
    ko: [
      'AI 배경 제거 — 원클릭 누끼 도구 | OpenDesign',
      '제품 사진, 인물, 디자인 에셋의 배경을 클릭 한 번으로 깔끔하게 제거하고 투명 PNG로 바로 내보내세요.',
      'AI 배경 제거, 누끼 따기, 투명 PNG, 온라인 배경 삭제, OpenDesign',
    ],
    de: [
      'KI-Hintergrundentferner — Sofort freistellen | OpenDesign',
      'Entferne Bildhintergründe für Produkte, Porträts und Design-Assets mit einem Klick und exportiere saubere transparente PNGs in OpenDesign.',
      'KI Hintergrund entfernen, Bild freistellen online, transparentes PNG, OpenDesign',
    ],
    fr: [
      'Suppression d’arrière-plan IA — Détourage instantané | OpenDesign',
      'Supprimez proprement l’arrière-plan de vos produits, portraits et visuels en un clic avec export PNG transparent dans OpenDesign.',
      'Supprimer arrière-plan IA, détourage en ligne, PNG transparent, OpenDesign',
    ],
    ru: [
      'ИИ-удаление фона — Мгновенная вырезка | OpenDesign',
      'Аккуратно удаляйте фон с товаров, портретов и дизайн-ассетов в один клик с экспортом прозрачного PNG в OpenDesign.',
      'Удаление фона ИИ, убрать фон онлайн, прозрачный PNG, OpenDesign',
    ],
    es: [
      'Eliminador de Fondos IA — Recortes al Instante | OpenDesign',
      'Elimina fondos de productos, retratos y recursos de diseño en un clic con exportación en PNG transparente limpio desde OpenDesign.',
      'Eliminar fondo IA, quitar fondo online, PNG transparente, OpenDesign',
    ],
    'pt-BR': [
      'Removedor de Fundo IA — Recorte Instantâneo | OpenDesign',
      'Remova fundos de produtos, retratos e ativos de design em um clique com exportação limpa em PNG transparente no OpenDesign.',
      'Remover fundo IA, recortar fundo online, PNG transparente, OpenDesign',
    ],
    it: [
      'Rimozione Sfondo IA — Ritaglio Istantaneo | OpenDesign',
      'Rimuovi lo sfondo da prodotti, ritratti e asset grafici con un clic ed esporta PNG trasparenti puliti in OpenDesign.',
      'Rimuovi sfondo IA, scontorno online, PNG trasparente, OpenDesign',
    ],
    tr: [
      'AI Arka Plan Kaldırıcı — Anında Dekupe | OpenDesign',
      'Ürün, portre ve tasarım görsellerinin arka planını tek tıkla temizce kaldırıp OpenDesign içinden şeffaf PNG olarak dışa aktarın.',
      'AI arka plan kaldırma, çevrimiçi dekupe, şeffaf PNG, OpenDesign',
    ],
  }),

  '/create/relight': Object.freeze({
    en: [
      'AI Relight — Adjust Scene Lighting Online | OpenDesign',
      'Re-light portraits, products, and scenes with custom light direction, mood, and color temperature directly in OpenDesign.',
      'AI relight, AI lighting editor, relight image online, photo lighting tool, OpenDesign',
    ],
    'zh-CN': [
      'AI 智能打光 — 在线重塑画面光影 | OpenDesign',
      '在 OpenDesign 中自定义光源方向、氛围与色温，为人像、商品图与场景画面重塑真实自然的光影效果。',
      'AI 打光, AI 光影编辑, 图片重打光, 商业摄影布光, OpenDesign',
    ],
    ja: [
      'AI リライト — 光源・ライティング調整 | OpenDesign',
      'ポートレートや商品写真、シーンの光の方向・雰囲気・色温度を OpenDesign 上で自在に再ライティングできます。',
      'AI リライト, ライティング編集, 画像の光調整, OpenDesign',
    ],
    ko: [
      'AI 리라이트 — 온라인 조명·광원 보정 | OpenDesign',
      '인물, 제품, 장면 사진의 빛 방향과 분위기, 색온도를 OpenDesign에서 원하는 대로 다시 비추고 보정하세요.',
      'AI 리라이트, 이미지 조명 편집, 광원 보정 도구, OpenDesign',
    ],
    de: [
      'KI-Relight — Szenenbeleuchtung online anpassen | OpenDesign',
      'Beleuchte Porträts, Produkte und Szenen mit individueller Lichtrichtung, Stimmung und Farbtemperatur direkt in OpenDesign neu.',
      'KI Relight, Beleuchtungseditor, Bild neu beleuchten, OpenDesign',
    ],
    fr: [
      'Relight IA — Ajustez l’éclairage en ligne | OpenDesign',
      'Rééclairez portraits, produits et scènes en choisissant la direction, l’ambiance et la température de lumière directement dans OpenDesign.',
      'Relight IA, éditeur d’éclairage IA, rééclairer une image, OpenDesign',
    ],
    ru: [
      'ИИ-переосвещение — Настройка света на фото | OpenDesign',
      'Меняйте направление света, атмосферу и цветовую температуру на портретах, товарах и сценах прямо в OpenDesign.',
      'ИИ переосвещение, редактор освещения, свет на фото онлайн, OpenDesign',
    ],
    es: [
      'Relight IA — Ajusta la iluminación de escenas | OpenDesign',
      'Reilumina retratos, productos y escenas con dirección de luz, ambiente y temperatura de color personalizados en OpenDesign.',
      'Relight IA, editor de iluminación IA, reiluminar imagen online, OpenDesign',
    ],
    'pt-BR': [
      'Relight IA — Ajuste a iluminação de cenas online | OpenDesign',
      'Reilumine retratos, produtos e cenas definindo direção da luz, clima e temperatura de cor diretamente no OpenDesign.',
      'Relight IA, editor de iluminação IA, reiluminar imagem online, OpenDesign',
    ],
    it: [
      'Relight IA — Regola l’illuminazione online | OpenDesign',
      'Reillumina ritratti, prodotti e scene personalizzando direzione della luce, atmosfera e temperatura colore direttamente in OpenDesign.',
      'Relight IA, editor illuminazione IA, modifica luci foto, OpenDesign',
    ],
    tr: [
      'AI Yeniden Işıklandırma — Sahne Işığını Ayarla | OpenDesign',
      'Portre, ürün ve sahneleri özel ışık yönü, atmosfer ve renk sıcaklığıyla doğrudan OpenDesign içinde yeniden ışıklandırın.',
      'AI relight, sahne ışık düzenleyici, fotoğraf ışıklandırma, OpenDesign',
    ],
  }),

  '/create/text-to-video': Object.freeze({
    en: [
      'AI Text to Video Generator | OpenDesign',
      'Turn text prompts into high-definition AI videos with selectable models, aspect ratios, and durations in OpenDesign.',
      'AI text to video, AI video generator, prompt to video, multi-model video generator, OpenDesign',
    ],
    'zh-CN': [
      'AI 文生视频工具 | OpenDesign',
      '在 OpenDesign 中选择多款旗舰视频模型、画幅与时长，将文字提示词直接生成高清 AI 视频。',
      'AI 文生视频, AI 视频生成, 提示词生视频, 多模型视频工具, OpenDesign',
    ],
    ja: [
      'AI テキストから動画生成 | OpenDesign',
      'モデル・アスペクト比・尺を自由に選び、テキストプロンプトから高精細な AI 動画を OpenDesign で生成できます。',
      'AI テキストから動画, AI 動画生成, プロンプト動画生成, OpenDesign',
    ],
    ko: [
      'AI 텍스트 투 비디오 생성기 | OpenDesign',
      'OpenDesign에서 원하는 모델, 화면 비율, 길이를 선택해 텍스트 프롬프트만으로 고화질 AI 영상을 생성하세요.',
      'AI 텍스트 투 비디오, AI 영상 생성기, 프롬프트 영상, OpenDesign',
    ],
    de: [
      'KI Text-zu-Video-Generator | OpenDesign',
      'Verwandle Text-Prompts mit wählbaren Modellen, Seitenverhältnissen und Längen in hochauflösende KI-Videos in OpenDesign.',
      'KI Text zu Video, KI Videogenerator, Prompt zu Video, OpenDesign',
    ],
    fr: [
      'Générateur Texte vers Vidéo IA | OpenDesign',
      'Transformez vos prompts texte en vidéos IA haute définition en choisissant le modèle, le format et la durée dans OpenDesign.',
      'Texte vers vidéo IA, générateur de vidéos IA, prompt vers vidéo, OpenDesign',
    ],
    ru: [
      'ИИ-генератор видео по тексту | OpenDesign',
      'Превращайте текстовые промпты в HD-видео с выбором модели, соотношения сторон и длительности в OpenDesign.',
      'Текст в видео ИИ, генератор видео ИИ, промпт в видео, OpenDesign',
    ],
    es: [
      'Generador de Texto a Vídeo IA | OpenDesign',
      'Convierte prompts de texto en vídeos IA en alta definición eligiendo modelo, relación de aspecto y duración en OpenDesign.',
      'Texto a vídeo IA, generador de vídeo IA, prompt a vídeo, OpenDesign',
    ],
    'pt-BR': [
      'Gerador de Texto para Vídeo IA | OpenDesign',
      'Transforme prompts de texto em vídeos de IA em alta definição escolhendo modelo, proporção e duração no OpenDesign.',
      'Texto para vídeo IA, gerador de vídeo IA, prompt para vídeo, OpenDesign',
    ],
    it: [
      'Generatore Testo in Video IA | OpenDesign',
      'Trasforma prompt testuali in video IA ad alta definizione scegliendo modello, formato e durata direttamente in OpenDesign.',
      'Testo in video IA, generatore video IA, prompt in video, OpenDesign',
    ],
    tr: [
      'AI Metinden Video Üretici | OpenDesign',
      'OpenDesign içinde seçilebilir modeller, en-boy oranları ve sürelerle metin istemlerini yüksek çözünürlüklü AI videolara dönüştürün.',
      'AI metinden video, AI video üretici, istemden video, OpenDesign',
    ],
  }),

  '/create/image-to-video': Object.freeze({
    en: [
      'AI Image to Video Generator | OpenDesign',
      'Animate still images, illustrations, and product shots into smooth motion videos with camera and motion control in OpenDesign.',
      'AI image to video, animate image with AI, photo to video generator, OpenDesign',
    ],
    'zh-CN': [
      'AI 图生视频工具 | OpenDesign',
      '在 OpenDesign 中将静态图片、插画与商品图转化为丝滑流畅的动态视频，支持镜头运镜与运动控制。',
      'AI 图生视频, 图片转视频, 静态图变动画, AI 视频运镜, OpenDesign',
    ],
    ja: [
      'AI 画像から動画生成 | OpenDesign',
      '静止画やイラスト、商品写真をカメラ・モーション制御付きで滑らかな AI 動画へアニメーション化できます。',
      'AI 画像から動画, 画像アニメーション, 写真から動画生成, OpenDesign',
    ],
    ko: [
      'AI 이미지 투 비디오 생성기 | OpenDesign',
      '정지 이미지, 일러스트, 제품 사진을 카메라 및 모션 제어와 함께 부드러운 AI 영상으로 변환하세요.',
      'AI 이미지 투 비디오, 사진 영상 변환, 이미지 애니메이션, OpenDesign',
    ],
    de: [
      'KI Bild-zu-Video-Generator | OpenDesign',
      'Animiere Standbilder, Illustrationen und Produktfotos mit Kamera- und Bewegungssteuerung zu flüssigen Videos in OpenDesign.',
      'KI Bild zu Video, Bild animieren KI, Foto zu Video, OpenDesign',
    ],
    fr: [
      'Générateur Image vers Vidéo IA | OpenDesign',
      'Animez images fixes, illustrations et photos produit en vidéos fluides avec contrôle de caméra et de mouvement dans OpenDesign.',
      'Image vers vidéo IA, animer une image, photo vers vidéo, OpenDesign',
    ],
    ru: [
      'ИИ-генератор видео из изображения | OpenDesign',
      'Оживляйте статичные изображения, иллюстрации и фото товаров в плавные видеоролики с управлением камерой и движением в OpenDesign.',
      'Изображение в видео ИИ, оживить фото, картинка в видео, OpenDesign',
    ],
    es: [
      'Generador de Imagen a Vídeo IA | OpenDesign',
      'Anima imágenes fijas, ilustraciones y fotos de producto en vídeos fluidos con control de cámara y movimiento en OpenDesign.',
      'Imagen a vídeo IA, animar imagen con IA, foto a vídeo, OpenDesign',
    ],
    'pt-BR': [
      'Gerador de Imagem para Vídeo IA | OpenDesign',
      'Anime imagens estáticas, ilustrações e fotos de produto em vídeos fluidos com controle de câmera e movimento no OpenDesign.',
      'Imagem para vídeo IA, animar imagem com IA, foto para vídeo, OpenDesign',
    ],
    it: [
      'Generatore Immagine in Video IA | OpenDesign',
      'Anima immagini statiche, illustrazioni e scatti di prodotto in video fluidi con controllo camera e movimento in OpenDesign.',
      'Immagine in video IA, animare foto con IA, foto in video, OpenDesign',
    ],
    tr: [
      'AI Görselden Video Üretici | OpenDesign',
      'Sabit görselleri, illüstrasyonları ve ürün çekimlerini kamera ve hareket kontrolüyle OpenDesign içinde akıcı videolara dönüştürün.',
      'AI görselden video, görsel canlandırma, fotoğraftan video, OpenDesign',
    ],
  }),

  '/audio/music': Object.freeze({
    en: [
      'AI Music Generator — Custom Tracks Online | OpenDesign',
      'Generate royalty-free background music, loops, and custom soundtracks for videos and games from text prompts in OpenDesign.',
      'AI music generator, text to music, custom video soundtrack, royalty-free AI music, OpenDesign',
    ],
    'zh-CN': [
      'AI 音乐生成 — 定制视频与游戏配乐 | OpenDesign',
      '在 OpenDesign 中通过文字提示词生成免版税背景音乐、循环乐段与定制配乐，适配视频与游戏项目。',
      'AI 音乐生成, 文字生成音乐, 视频背景音乐, 游戏配乐生成, OpenDesign',
    ],
    ja: [
      'AI 音楽生成 — カスタムトラック作成 | OpenDesign',
      '動画やゲーム向けのロイヤリティフリー BGM、ループ音源、オリジナルサウンドトラックをプロンプトから OpenDesign で生成できます。',
      'AI 音楽生成, テキストから音楽, 動画 BGM 作成, OpenDesign',
    ],
    ko: [
      'AI 음악 생성기 — 맞춤형 배경음악 제작 | OpenDesign',
      '텍스트 프롬프트만으로 영상과 게임에 사용할 배경음악, 루프, 맞춤형 사운드트랙을 OpenDesign에서 생성하세요.',
      'AI 음악 생성, 텍스트 투 뮤직, 영상 배경음악, 게임 사운드트랙, OpenDesign',
    ],
    de: [
      'KI-Musikgenerator — Eigene Tracks online erstellen | OpenDesign',
      'Erstelle lizenzfreie Hintergrundmusik, Loops und individuelle Soundtracks für Videos und Spiele per Text-Prompt in OpenDesign.',
      'KI Musikgenerator, Text zu Musik, Video-Soundtrack, OpenDesign',
    ],
    fr: [
      'Générateur de Musique IA — Pistes sur mesure | OpenDesign',
      'Générez des musiques de fond libres de droits, boucles et bandes-son sur mesure pour vos vidéos et jeux à partir de texte dans OpenDesign.',
      'Générateur de musique IA, texte vers musique, bande-son vidéo, OpenDesign',
    ],
    ru: [
      'ИИ-генератор музыки — Треки и саундтреки онлайн | OpenDesign',
      'Создавайте фоновую музыку, лупы и саундтреки для видео и игр по текстовому описанию прямо в OpenDesign.',
      'ИИ генератор музыки, текст в музыку, музыка для видео, OpenDesign',
    ],
    es: [
      'Generador de Música IA — Pistas a Medida | OpenDesign',
      'Genera música de fondo libre de derechos, bucles y bandas sonoras a medida para vídeos y juegos desde texto en OpenDesign.',
      'Generador de música IA, texto a música, banda sonora para vídeo, OpenDesign',
    ],
    'pt-BR': [
      'Gerador de Música IA — Trilhas Personalizadas | OpenDesign',
      'Gere músicas de fundo livres de royalties, loops e trilhas personalizadas para vídeos e jogos a partir de texto no OpenDesign.',
      'Gerador de música IA, texto para música, trilha sonora para vídeo, OpenDesign',
    ],
    it: [
      'Generatore di Musica IA — Tracce Personalizzate | OpenDesign',
      'Genera musica di sottofondo royalty-free, loop e colonne sonore personalizzate per video e giochi da prompt testuali in OpenDesign.',
      'Generatore musica IA, testo in musica, colonna sonora video, OpenDesign',
    ],
    tr: [
      'AI Müzik Üretici — Özel Parçalar Oluşturun | OpenDesign',
      'Videolar ve oyunlar için metin istemlerinden telifsiz arka plan müzikleri, döngüler ve özel müzikler OpenDesign içinde üretin.',
      'AI müzik üretici, metinden müzik, video arka plan müziği, OpenDesign',
    ],
  }),

  '/audio/speech': Object.freeze({
    en: [
      'AI Text to Speech — Natural Voiceovers | OpenDesign',
      'Convert scripts into natural, expressive multilingual voiceovers for explainer videos, shorts, and games in OpenDesign.',
      'AI text to speech, AI voiceover generator, multilingual TTS, narration generator, OpenDesign',
    ],
    'zh-CN': [
      'AI 文字转语音 — 自然多语种配音 | OpenDesign',
      '在 OpenDesign 中将脚本文案转化为自然富有表现力的多语种配音，适用于解说视频、短视频与游戏旁白。',
      'AI 文字转语音, AI 配音工具, 多语种 TTS, 视频旁白生成, OpenDesign',
    ],
    ja: [
      'AI テキスト読み上げ — 自然な多言語ナレーション | OpenDesign',
      '解説動画、ショート動画、ゲーム向けに台本を自然で表現力豊かな多言語ナレーションへ OpenDesign で変換できます。',
      'AI テキスト読み上げ, AI ナレーション, 多言語 TTS, OpenDesign',
    ],
    ko: [
      'AI 텍스트 음성 변환 — 자연스러운 다국어 보이스오버 | OpenDesign',
      '설명 영상, 쇼츠, 게임을 위해 스크립트를 자연스럽고 생생한 다국어 보이스오버로 변환하세요.',
      'AI 텍스트 음성 변환, AI 보이스오버, 다국어 TTS, 내레이션 생성, OpenDesign',
    ],
    de: [
      'KI Text-zu-Sprache — Natürliche Voiceovers | OpenDesign',
      'Verwandle Skripte in natürliche, ausdrucksstarke mehrsprachige Voiceovers für Erklärvideos, Shorts und Spiele in OpenDesign.',
      'KI Text zu Sprache, KI Voiceover, mehrsprachiges TTS, OpenDesign',
    ],
    fr: [
      'Synthèse Vocale IA — Voix off naturelles | OpenDesign',
      'Convertissez vos scripts en voix off multilingues naturelles et expressives pour vidéos explicatives, shorts et jeux dans OpenDesign.',
      'Synthèse vocale IA, générateur de voix off, TTS multilingue, OpenDesign',
    ],
    ru: [
      'ИИ-озвучка текста — Естественные голоса | OpenDesign',
      'Превращайте сценарии в естественную выразительную многоязычную озвучку для эксплейнеров, Shorts и игр в OpenDesign.',
      'Текст в речь ИИ, генератор озвучки, многоязычный TTS, OpenDesign',
    ],
    es: [
      'Texto a Voz IA — Locuciones Naturales | OpenDesign',
      'Convierte guiones en locuciones multilingües naturales y expresivas para vídeos explicativos, shorts y juegos en OpenDesign.',
      'Texto a voz IA, generador de locuciones, TTS multilingüe, OpenDesign',
    ],
    'pt-BR': [
      'Texto para Fala IA — Narrações Naturais | OpenDesign',
      'Converta roteiros em narrações multilíngues naturais e expressivas para vídeos explicativos, shorts e jogos no OpenDesign.',
      'Texto para fala IA, gerador de narração, TTS multilíngue, OpenDesign',
    ],
    it: [
      'Sintesi Vocale IA — Voiceover Naturali | OpenDesign',
      'Trasforma gli script in voiceover multilingue naturali ed espressivi per video esplicativi, shorts e giochi in OpenDesign.',
      'Sintesi vocale IA, generatore voiceover, TTS multilingue, OpenDesign',
    ],
    tr: [
      'AI Metinden Sese — Doğal Seslendirmeler | OpenDesign',
      'Açıklayıcı videolar, kısa videolar ve oyunlar için senaryoları OpenDesign içinde doğal ve çok dilli seslendirmelere dönüştürün.',
      'AI metinden sese, AI seslendirme üretici, çok dilli TTS, OpenDesign',
    ],
  }),

  '/audio/voice-clone': Object.freeze({
    en: [
      'AI Voice Cloning — Custom Voices | OpenDesign',
      'Create consistent custom voice profiles from short audio samples for brand narration and video localization in OpenDesign.',
      'AI voice cloning, custom AI voice, voice clone tool, brand narration voice, OpenDesign',
    ],
    'zh-CN': [
      'AI 声音克隆 — 定制专属音色 | OpenDesign',
      '在 OpenDesign 中仅需简短音频样本即可创建稳定的定制声线，用于品牌旁白与视频多语种本地化。',
      'AI 声音克隆, 音色克隆, 定制 AI 声音, 品牌配音, OpenDesign',
    ],
    ja: [
      'AI ボイスクローン — カスタム音声作成 | OpenDesign',
      '短い音声サンプルから一貫したカスタム音声プロファイルを作成し、ブランドナレーションや動画ローカライズに活用できます。',
      'AI ボイスクローン, カスタム AI 音声, ナレーション音声, OpenDesign',
    ],
    ko: [
      'AI 보이스 클로닝 — 맞춤형 음성 생성 | OpenDesign',
      '짧은 오디오 샘플만으로 일관된 맞춤형 음성 프로필을 만들어 브랜드 내레이션과 영상 현지화에 활용하세요.',
      'AI 보이스 클로닝, 음성 복제, 맞춤형 AI 음성, OpenDesign',
    ],
    de: [
      'KI-Stimmenklonen — Individuelle Stimmen | OpenDesign',
      'Erstelle aus kurzen Audioproben konsistente Stimmprofile für Markensprecher und Video-Lokalisierung in OpenDesign.',
      'KI Stimmenklonen, eigene KI-Stimme, Voice Clone Tool, OpenDesign',
    ],
    fr: [
      'Clonage Vocal IA — Voix personnalisées | OpenDesign',
      'Créez des profils vocaux sur mesure et cohérents à partir de courts extraits audio pour la narration de marque et la localisation vidéo.',
      'Clonage vocal IA, voix IA personnalisée, outil voice clone, OpenDesign',
    ],
    ru: [
      'ИИ-клонирование голоса — Персональные голоса | OpenDesign',
      'Создавайте стабильные голосовые профили из коротких аудиозаписей для брендовой озвучки и локализации видео в OpenDesign.',
      'Клонирование голоса ИИ, персональный ИИ-голос, локализация видео, OpenDesign',
    ],
    es: [
      'Clonación de Voz IA — Voces Personalizadas | OpenDesign',
      'Crea perfiles de voz personalizados y consistentes desde breves muestras de audio para narración de marca y localización de vídeo en OpenDesign.',
      'Clonación de voz IA, voz IA personalizada, narración de marca, OpenDesign',
    ],
    'pt-BR': [
      'Clonagem de Voz IA — Vozes Personalizadas | OpenDesign',
      'Crie perfis de voz personalizados e consistentes a partir de pequenas amostras de áudio para narração de marca e localização de vídeos.',
      'Clonagem de voz IA, voz IA personalizada, narração de marca, OpenDesign',
    ],
    it: [
      'Clonazione Vocale IA — Voci Personalizzate | OpenDesign',
      'Crea profili vocali coerenti e su misura da brevi campioni audio per narrazione di brand e localizzazione video in OpenDesign.',
      'Clonazione vocale IA, voce IA personalizzata, narrazione brand, OpenDesign',
    ],
    tr: [
      'AI Ses Klonlama — Özel Ses Profilleri | OpenDesign',
      'Kısa ses örneklerinden marka anlatımı ve video yerelleştirme için tutarlı özel ses profilleri oluşturun.',
      'AI ses klonlama, özel yapay zekâ sesi, marka seslendirme, OpenDesign',
    ],
  }),

  '/audio/voice-changer': Object.freeze({
    en: [
      'AI Voice Changer — Transform Audio Voices | OpenDesign',
      'Transform recorded speech into different voice styles, tones, and characters while preserving timing and emotion in OpenDesign.',
      'AI voice changer, voice style transfer, audio voice converter, character voice AI, OpenDesign',
    ],
    'zh-CN': [
      'AI 变声工具 — 保留情绪与节奏的语音转换 | OpenDesign',
      '在 OpenDesign 中将录制的人声转换为不同音色、语气与角色声线，同时完整保留原有节奏与情感表达。',
      'AI 变声, 语音风格转换, 角色配音转换, 音频变声器, OpenDesign',
    ],
    ja: [
      'AI ボイスチェンジャー — 音声スタイル変換 | OpenDesign',
      'タイミングや感情表現を保ったまま、録音した音声を多彩な声質・トーン・キャラクターボイスへ OpenDesign で変換できます。',
      'AI ボイスチェンジャー, 音声変換, キャラクターボイス AI, OpenDesign',
    ],
    ko: [
      'AI 보이스 체인저 — 오디오 음성 스타일 변환 | OpenDesign',
      '타이밍과 감정을 유지한 채 녹음된 음성을 다양한 목소리 스타일, 톤, 캐릭터 보이스로 변환하세요.',
      'AI 보이스 체인저, 음성 변환기, 캐릭터 보이스 AI, OpenDesign',
    ],
    de: [
      'KI-Stimmenverzerrer — Stimmen & Klangfarben wandeln | OpenDesign',
      'Verwandle aufgenommene Sprache in andere Stimmstile, Klangfarben und Charaktere – bei vollem Erhalt von Timing und Emotion.',
      'KI Stimmenverzerrer, Stimmkonverter, Charakterstimme KI, OpenDesign',
    ],
    fr: [
      'Modificateur de Voix IA — Transformez vos voix | OpenDesign',
      'Transformez une voix enregistrée en différents styles, tons et personnages tout en conservant le rythme et l’émotion dans OpenDesign.',
      'Modificateur de voix IA, changement de voix, voix de personnage IA, OpenDesign',
    ],
    ru: [
      'ИИ-изменение голоса — Смена тембра и стиля | OpenDesign',
      'Преобразуйте записанную речь в разные голоса, интонации и персонажей, сохраняя ритм и эмоции оригинала в OpenDesign.',
      'ИИ изменение голоса, смена голоса онлайн, голос персонажа ИИ, OpenDesign',
    ],
    es: [
      'Cambiador de Voz IA — Transforma Voces de Audio | OpenDesign',
      'Transforma grabaciones de voz en distintos estilos, tonos y personajes conservando el ritmo y la emoción originales en OpenDesign.',
      'Cambiador de voz IA, transformador de voz, voz de personaje IA, OpenDesign',
    ],
    'pt-BR': [
      'Modificador de Voz IA — Transforme Vozes em Áudio | OpenDesign',
      'Transforme falas gravadas em diferentes estilos, tons e personagens preservando o ritmo e a emoção originais no OpenDesign.',
      'Modificador de voz IA, conversor de voz, voz de personagem IA, OpenDesign',
    ],
    it: [
      'Cambia Voce IA — Trasforma Stili Vocali | OpenDesign',
      'Trasforma il parlato registrato in diversi stili vocali, toni e personaggi mantenendo intatti tempi ed espressività in OpenDesign.',
      'Cambia voce IA, trasferimento stile vocale, voce personaggio IA, OpenDesign',
    ],
    tr: [
      'AI Ses Değiştirici — Konuşma Seslerini Dönüştür | OpenDesign',
      'Zamanlama ve duyguyu koruyarak kaydedilmiş konuşmaları farklı ses stillerine, tonlara ve karakterlere dönüştürün.',
      'AI ses değiştirici, ses stili dönüştürme, karakter sesi AI, OpenDesign',
    ],
  }),

  '/assets': Object.freeze({
    en: [
      'My Assets | OpenDesign',
      'Manage your generated images, videos, audio tracks, and uploaded media across projects in OpenDesign.',
      'OpenDesign assets, media library, cloud creative assets',
    ],
    'zh-CN': [
      '我的资产库 | OpenDesign',
      '在 OpenDesign 中集中管理跨项目生成的图片、视频、音频与上传的媒体素材。',
      'OpenDesign 资产库, 媒体素材管理, 云端创作素材',
    ],
    ja: [
      'マイアセット | OpenDesign',
      'プロジェクト横断で生成した画像・動画・音声トラックやアップロード済みメディアを OpenDesign で一元管理できます。',
      'OpenDesign アセット, メディアライブラリ, クラウド素材管理',
    ],
    ko: [
      '내 에셋 | OpenDesign',
      '프로젝트 전반에서 생성한 이미지, 영상, 오디오 트랙과 업로드한 미디어를 OpenDesign에서 한눈에 관리하세요.',
      'OpenDesign 에셋, 미디어 라이브러리, 클라우드 크리에이티브 에셋',
    ],
    de: [
      'Meine Assets | OpenDesign',
      'Verwalte deine generierten Bilder, Videos, Audiospuren und hochgeladenen Medien projektübergreifend in OpenDesign.',
      'OpenDesign Assets, Mediathek, Cloud-Kreativ-Assets',
    ],
    fr: [
      'Mes ressources | OpenDesign',
      'Gérez vos images, vidéos, pistes audio générées et médias importés dans tous vos projets OpenDesign.',
      'Ressources OpenDesign, médiathèque, actifs créatifs cloud',
    ],
    ru: [
      'Мои материалы | OpenDesign',
      'Управляйте сгенерированными изображениями, видео, аудиодорожками и загруженными медиафайлами во всех проектах OpenDesign.',
      'Материалы OpenDesign, медиатека, облачные ассеты',
    ],
    es: [
      'Mis recursos | OpenDesign',
      'Gestiona tus imágenes, vídeos, pistas de audio generadas y archivos multimedia subidos entre proyectos en OpenDesign.',
      'Recursos OpenDesign, biblioteca multimedia, activos creativos en la nube',
    ],
    'pt-BR': [
      'Meus ativos | OpenDesign',
      'Gerencie imagens, vídeos, faixas de áudio geradas e mídias enviadas em todos os seus projetos no OpenDesign.',
      'Ativos OpenDesign, biblioteca de mídia, ativos criativos na nuvem',
    ],
    it: [
      'I miei asset | OpenDesign',
      'Gestisci immagini, video, tracce audio generate e file multimediali caricati nei tuoi progetti OpenDesign.',
      'Asset OpenDesign, libreria media, asset creativi cloud',
    ],
    tr: [
      'Varlıklarım | OpenDesign',
      'Projeleriniz genelinde oluşturulan görselleri, videoları, ses parçalarını ve yüklediğiniz medyaları OpenDesign içinde yönetin.',
      'OpenDesign varlıkları, medya kütüphanesi, bulut yaratıcı varlıklar',
    ],
  }),

  '/mcp-setup': Object.freeze({
    en: [
      'MCP Setup — Connect Coding Agents | OpenDesign',
      'Configure OpenDesign Cloud MCP to connect Codex, Claude Code, Cursor, and other coding agents directly to your workspace.',
      'OpenDesign MCP, Cloud MCP setup, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    'zh-CN': [
      'MCP 配置 — 连接编程智能体 | OpenDesign',
      '配置 OpenDesign Cloud MCP，将 Codex、Claude Code、Cursor 等编程智能体直接接入你的云端工作台。',
      'OpenDesign MCP, Cloud MCP 配置, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    ja: [
      'MCP セットアップ — コーディングエージェント連携 | OpenDesign',
      'OpenDesign Cloud MCP を設定し、Codex、Claude Code、Cursor などのコーディングエージェントをワークスペースに直接接続できます。',
      'OpenDesign MCP, Cloud MCP 設定, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    ko: [
      'MCP 설정 — 코딩 에이전트 연결 | OpenDesign',
      'OpenDesign Cloud MCP를 구성해 Codex, Claude Code, Cursor 등 코딩 에이전트를 워크스페이스에 바로 연결하세요.',
      'OpenDesign MCP, Cloud MCP 설정, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    de: [
      'MCP-Einrichtung — Coding-Agents verbinden | OpenDesign',
      'Konfiguriere OpenDesign Cloud MCP, um Codex, Claude Code, Cursor und weitere Coding-Agents direkt mit deinem Workspace zu verbinden.',
      'OpenDesign MCP, Cloud MCP Einrichtung, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    fr: [
      'Configuration MCP — Connecter vos agents de code | OpenDesign',
      'Configurez OpenDesign Cloud MCP pour connecter Codex, Claude Code, Cursor et d’autres agents de code directement à votre espace de travail.',
      'OpenDesign MCP, configuration Cloud MCP, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    ru: [
      'Настройка MCP — Подключение кодинг-агентов | OpenDesign',
      'Настройте OpenDesign Cloud MCP, чтобы подключить Codex, Claude Code, Cursor и другие кодинг-агенты напрямую к рабочему пространству.',
      'OpenDesign MCP, настройка Cloud MCP, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    es: [
      'Configuración MCP — Conecta Agentes de Código | OpenDesign',
      'Configura OpenDesign Cloud MCP para conectar Codex, Claude Code, Cursor y otros agentes de código directamente a tu espacio de trabajo.',
      'OpenDesign MCP, configuración Cloud MCP, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    'pt-BR': [
      'Configuração MCP — Conecte Agentes de Código | OpenDesign',
      'Configure o OpenDesign Cloud MCP para conectar Codex, Claude Code, Cursor e outros agentes de código diretamente ao seu workspace.',
      'OpenDesign MCP, configuração Cloud MCP, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    it: [
      'Configurazione MCP — Collega Coding Agent | OpenDesign',
      'Configura OpenDesign Cloud MCP per collegare Codex, Claude Code, Cursor e altri coding agent direttamente al tuo workspace.',
      'OpenDesign MCP, configurazione Cloud MCP, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
    tr: [
      'MCP Kurulumu — Kodlama Ajanlarını Bağlayın | OpenDesign',
      'Codex, Claude Code, Cursor ve diğer kodlama ajanlarını doğrudan çalışma alanınıza bağlamak için OpenDesign Cloud MCP kurulumunu yapın.',
      'OpenDesign MCP, Cloud MCP kurulumu, Codex MCP, Claude Code MCP, Cursor MCP',
    ],
  }),

  '/settings/general': Object.freeze({
    en: [
      'Workspace Settings | OpenDesign',
      'Manage language, theme, workspace preferences, and account settings in OpenDesign.',
      'OpenDesign settings, workspace preferences',
    ],
    'zh-CN': [
      '工作台设置 | OpenDesign',
      '在 OpenDesign 中管理界面语言、深浅色主题、工作区偏好与账号设置。',
      'OpenDesign 设置, 工作区偏好设置',
    ],
    ja: [
      'ワークスペース設定 | OpenDesign',
      'OpenDesign の表示言語、テーマ、ワークスペース環境設定、アカウント設定を管理できます。',
      'OpenDesign 設定, ワークスペース設定',
    ],
    ko: [
      '워크스페이스 설정 | OpenDesign',
      'OpenDesign에서 언어, 테마, 워크스페이스 환경설정 및 계정 설정을 관리하세요.',
      'OpenDesign 설정, 워크스페이스 환경설정',
    ],
    de: [
      'Workspace-Einstellungen | OpenDesign',
      'Verwalte Sprache, Design-Theme, Workspace-Präferenzen und Kontoeinstellungen in OpenDesign.',
      'OpenDesign Einstellungen, Workspace-Präferenzen',
    ],
    fr: [
      'Paramètres de l’espace de travail | OpenDesign',
      'Gérez la langue, le thème, les préférences d’espace de travail et les paramètres de compte dans OpenDesign.',
      'Paramètres OpenDesign, préférences espace de travail',
    ],
    ru: [
      'Настройки рабочего пространства | OpenDesign',
      'Управляйте языком интерфейса, темой, параметрами рабочего пространства и настройками аккаунта в OpenDesign.',
      'Настройки OpenDesign, параметры рабочего пространства',
    ],
    es: [
      'Configuración del espacio de trabajo | OpenDesign',
      'Gestiona el idioma, el tema, las preferencias del espacio de trabajo y la configuración de cuenta en OpenDesign.',
      'Configuración OpenDesign, preferencias del espacio de trabajo',
    ],
    'pt-BR': [
      'Configurações do Workspace | OpenDesign',
      'Gerencie idioma, tema, preferências do workspace e configurações da conta no OpenDesign.',
      'Configurações OpenDesign, preferências do workspace',
    ],
    it: [
      'Impostazioni Workspace | OpenDesign',
      'Gestisci lingua, tema, preferenze del workspace e impostazioni dell’account in OpenDesign.',
      'Impostazioni OpenDesign, preferenze workspace',
    ],
    tr: [
      'Çalışma Alanı Ayarları | OpenDesign',
      'OpenDesign içinde dil, tema, çalışma alanı tercihleri ve hesap ayarlarını yönetin.',
      'OpenDesign ayarları, çalışma alanı tercihleri',
    ],
  }),
});
