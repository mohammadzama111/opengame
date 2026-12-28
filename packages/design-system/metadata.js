import { brand, designSystemAsset } from './index.js';
import { resolveStudioRouteKey, studioRouteMetadata } from './route-metadata.js';

export { resolveStudioRouteKey, studioRouteMetadata } from './route-metadata.js';

// Product copy only: never derive share metadata from a project, session or local URL.
// Tuple: [ossIntro, cloudIntro, details, ogLocale, keywords]
const copy = {
  en: [
    'Open-source AI Creative Suite',
    'AI Creative Suite',
    '. Create UI designs, editable motion videos, playable games, images, and audio in one workspace.',
    'en_US',
    'OpenDesign, open-source AI creative suite, AI design workspace, AI video editor, AI game maker',
  ],
  'zh-CN': [
    '开源 AI 创意套件',
    'AI 创意套件',
    '。在一个云端工作台完成 UI 设计、可编辑动效视频、可玩小游戏、图片与音频创作。',
    'zh_CN',
    'OpenDesign, 开源 AI 创意套件, AI 设计工作台, AI 视频编辑, AI 做游戏',
  ],
  ja: [
    'オープンソース AI 創作スイート',
    'AI 創作スイート',
    '。UI デザイン、編集可能な動画、遊べるゲーム、画像、音声をひとつのワークスペースで制作できます。',
    'ja_JP',
    'OpenDesign, オープンソース AI 創作スイート, AI デザイン, AI 動画編集, AI ゲーム制作',
  ],
  ko: [
    '오픈소스 AI 크리에이티브 스위트',
    'AI 크리에이티브 스위트',
    '. UI 디자인, 편집 가능한 모션 영상, 플레이 가능한 게임, 이미지, 오디오를 하나의 워크스페이스에서 제작하세요.',
    'ko_KR',
    'OpenDesign, 오픈소스 AI 크리에이티브 스위트, AI 디자인, AI 영상 편집, AI 게임 제작',
  ],
  de: [
    'Open-Source-KI-Kreativsuite',
    'KI-Kreativsuite',
    '. Erstelle UI-Designs, editierbare Motion-Videos, spielbare Games, Bilder und Audio in einem Workspace.',
    'de_DE',
    'OpenDesign, Open-Source KI-Kreativsuite, KI Design Workspace, KI Videoeditor, KI Spiele',
  ],
  fr: [
    'Suite créative IA open source',
    'Suite créative IA',
    '. Créez interfaces UI, vidéos animées éditables, jeux jouables, images et audio dans un seul espace.',
    'fr_FR',
    'OpenDesign, suite créative IA open source, design UI IA, vidéo IA, jeux IA',
  ],
  ru: [
    'Открытый AI-пакет для творчества',
    'AI-пакет для творчества',
    '. Создавайте UI-дизайн, редактируемые видео, браузерные игры, изображения и аудио в едином рабочем пространстве.',
    'ru_RU',
    'OpenDesign, открытый AI-пакет, ИИ-дизайн, видеоредактор ИИ, создание игр ИИ',
  ],
  es: [
    'Suite creativa de IA open source',
    'Suite creativa de IA',
    '. Crea diseños UI, vídeos editables, juegos jugables, imágenes y audio en un solo espacio de trabajo.',
    'es_ES',
    'OpenDesign, suite creativa de IA open source, diseño UI IA, vídeo IA, juegos IA',
  ],
  'pt-BR': [
    'Suíte criativa de IA open source',
    'Suíte criativa de IA',
    '. Crie designs de UI, vídeos editáveis, jogos jogáveis, imagens e áudio em um só workspace.',
    'pt_BR',
    'OpenDesign, suíte criativa de IA open source, design UI IA, vídeo IA, jogos IA',
  ],
  it: [
    'Suite creativa IA open source',
    'Suite creativa IA',
    '. Crea interfacce UI, video modificabili, giochi giocabili, immagini e audio in un unico workspace.',
    'it_IT',
    'OpenDesign, suite creativa IA open source, design UI IA, video IA, giochi IA',
  ],
  tr: [
    'Açık kaynaklı AI yaratıcı paketi',
    'AI yaratıcı paketi',
    '. Tek çalışma alanında UI tasarımları, düzenlenebilir videolar, oynanabilir oyunlar, görseller ve sesler üretin.',
    'tr_TR',
    'OpenDesign, açık kaynaklı AI yaratıcı paketi, AI tasarım, AI video, AI oyun',
  ],
};

// Shared OpenDesign creative suite Open Graph / Twitter artwork (aligned with od-landing PR #777).
export const socialImage = Object.freeze({
  url: 'https://r.open-design.ai/files/5c295d283b05b17f6e6ae90bd82c71a08673cf5c178151a4f93c9c43cb0bc987',
  width: 2000, height: 1050, type: 'image/jpeg',
  alt: 'OpenDesign — AI Creative Suite',
});

export function pageMetadata(locale = 'zh-CN', cloudDiskless = false, pathname = '/') {
  const [ossIntro, cloudIntro, details, ogLocale, rootKeywords] = copy[locale] ?? copy.en;
  const routeKey = resolveStudioRouteKey(pathname);
  const routeEntry = routeKey !== '/' ? (studioRouteMetadata[routeKey]?.[locale] ?? studioRouteMetadata[routeKey]?.en) : undefined;

  const description = routeEntry ? routeEntry[1] : (cloudDiskless ? cloudIntro : ossIntro) + details;
  const keywords = routeEntry
    ? routeEntry[2]
    : (cloudDiskless ? rootKeywords.replace(/open-source |开源 |オープンソース |오픈소스 |Open-Source |open source|открытый |açık kaynaklı /gi, '') : rootKeywords);
  const tagline = cloudDiskless ? cloudIntro : brand.website.tagline;
  const title = routeEntry ? routeEntry[0] : `${brand.website.name} — ${tagline}`;
  const shareTitle = routeEntry ? routeEntry[0] : title;

  return {
    title,
    name: {
      description,
      keywords,
      'application-name': brand.website.name,
      'apple-mobile-web-app-title': brand.website.name,
      robots: 'noindex, nofollow',
      'color-scheme': 'light dark',
      'twitter:card': 'summary_large_image',
      'twitter:title': shareTitle,
      'twitter:description': description,
      'twitter:image': socialImage.url,
      'twitter:image:alt': socialImage.alt,
    },
    property: {
      'og:type': 'website',
      'og:site_name': brand.website.name,
      'og:title': shareTitle,
      'og:description': description,
      'og:locale': ogLocale,
      'og:image': socialImage.url,
      'og:image:secure_url': socialImage.url,
      'og:image:type': socialImage.type,
      'og:image:width': String(socialImage.width),
      'og:image:height': String(socialImage.height),
      'og:image:alt': socialImage.alt,
    },
  };
}

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
/** Replace the product copy in the built Studio head before it is served by Cloud. */
const supportedLocales = Object.keys(copy);

export function matchStudioLocale(preferred) {
  for (const value of preferred) {
    if (!value) continue;
    const normalized = value.replaceAll('_', '-').toLowerCase();
    const exact = supportedLocales.find(locale => locale.toLowerCase() === normalized);
    if (exact) return exact;
    const primary = normalized.split('-')[0];
    const match = supportedLocales.find(locale => locale.toLowerCase().split('-')[0] === primary);
    if (match) return match;
  }
  return undefined;
}

export function injectCloudPageMetadata(html, locale = 'en', pathname = '/') {
  const meta = pageMetadata(locale, true, pathname);
  return html
    .replace(/(<html\b[^>]*\blang=")[^"]*"/, `$1${escape(locale)}"`)
    .replace(/(<meta property="og:locale" content=")[^"]*"/, `$1${meta.property['og:locale']}"`)
    .replace(
      /<title>[^<]*<\/title>|(<meta (?:name|property)="(description|keywords|og:title|og:description|twitter:title|twitter:description)" content=")[^"]*(")/g,
      (_match, prefix, key, suffix) => {
        if (!prefix) return `<title>${escape(meta.title)}</title>`;
        if (key === 'keywords') return `${prefix}${escape(meta.name.keywords)}${suffix}`;
        if (key === 'og:title' || key === 'twitter:title') return `${prefix}${escape(meta.property['og:title'])}${suffix}`;
        return `${prefix}${escape(meta.name.description)}${suffix}`;
      },
    );
}

export const faviconLinks = () => [
  `<link rel="icon" type="image/png" sizes="32x32" href="${designSystemAsset('brand/favicon-32.png')}" />`,
  `<link rel="icon" type="image/svg+xml" sizes="any" href="${designSystemAsset(brand.favicon)}?v=2" />`,
  `<link rel="apple-touch-icon" sizes="180x180" href="${designSystemAsset('brand/apple-touch-icon.png')}" />`,
].join('\n');

/** Static HTML and the hydrated UI use the same copy, including no-JS startup/errors. */
export function renderPageMetadata(locale = 'zh-CN', surface = 'studio') {
  const meta = pageMetadata(locale);
  if (surface === 'design-system') {
    meta.title = `${brand.website.name} · Design System`;
    meta.name.description = `${brand.website.name} 共享设计系统：颜色、字体、组件、图标与品牌资源。`;
    meta.name['twitter:title'] = meta.property['og:title'] = meta.title;
    meta.name['twitter:description'] = meta.property['og:description'] = meta.name.description;
  }
  return [
    `<title>${escape(meta.title)}</title>`,
    ...['name', 'property'].flatMap(attribute => Object.entries(meta[attribute]).map(([key, value]) =>
      `<meta ${attribute}="${key}" content="${escape(value)}" />`)),
    faviconLinks(),
  ].join('\n');
}
