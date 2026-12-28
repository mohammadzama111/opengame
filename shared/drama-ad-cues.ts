import lexicon from './drama-ad-lexicon.json' with { type: 'json' };

// Only structural headings are skipped. A job title may belong to a speaker.
const DIRECTION = /^(?:画面(?:描述)?|场景(?:说明|描述|要求)?|镜头|动作|音效|字幕|背景音乐|标题|脚本|时间|注意(?:事项)?|备注|说明|导演(?:提示|要求)|服装(?:要求)?|人物设定|scene|camera|sfx|music|title|action|directions?|notes?)\s*\d*$/iu;
const GROUP = /^(?:(?:[两二三四五六七八九十百千几多\d]+|众|所有|全体)(?:个)?人|大家|全员|全体|众|二位|两位|合|齐声|合说|合唱|异口同声|all|together)(?:一起|齐|同声|同时|齐声|合|共|异口同声|一同|喊|说|道|举|欢呼|祝|唱|$)/iu;
// A list of speakers can run straight into a collective action, without punctuation.
const TOGETHER = /(?:[两二三四五六七八九十百千几多\d]+(?:个)?人)?(?:一起|一同|同时|共同|齐声|异口同声|合声|合说|合唱)/u;
const PAIR = /[、&＆]|\s+and\s+/iu;
const ADDRESS = /(?:对着?|跟|向着?|冲着).+(?:说(?:道)?|问道?|喊道?)$/u;
const SPEAKS = /(?:说(?:道)?|问道?|喊道?|答道|回答|says?|asks?)$/iu;

export function isDramaDirection(cue: string): boolean {
  return DIRECTION.test(cue.trim());
}

/** Unwrap complete dialogue rows or speaker labels, never strip a trailing aside from spoken words. */
export function unwrapDialogueRow(row: string): string {
  const pair = ['（）', '()', '【】', '[]'].find(([open]) => row[0] === open);
  if (!pair || !/[：:]/u.test(row)) return row;
  let depth = 1;
  for (let i = 1; i < row.length; i++) {
    if (row[i] === pair[0]) depth++;
    if (row[i] !== pair[1] || --depth > 0) continue;
    const inner = row.slice(1, i).trim();
    const tail = row.slice(i + 1).trimStart();
    if (!tail && /^[^：:]+[：:]\s*\S/u.test(inner)) return inner;
    return inner && /^[：:]\s*\S/u.test(tail) ? inner + tail : row;
  }
  return row;
}

/** A joint line has one timing and subtitle even when several actors speak. */
export function dramaCastMembers(speaker: string): string[] {
  if (!speaker) return [];
  for (const { chorus, join, suffix } of Object.values(lexicon)) {
    if (speaker === chorus) return [];
    if (speaker.endsWith(suffix)) return speaker.slice(0, -suffix.length).split(join);
  }
  return [speaker];
}

/** Leave uncertain prose to the director rather than inventing compulsory cast members. */
export function dialogueSubject(cue: string, single: (label: string) => string): string {
  const parts = cue.replace(/[（(][^（）()]*[）)]/gu, '').split(/[,，]/u).map(p => p.trim()).filter(Boolean);
  const first = parts[0];
  if (!first) return '';
  const last = parts.at(-1)!;
  const terms = /\p{Script=Han}/u.test(cue) ? lexicon.zh : lexicon.en;
  const group = parts.some(p => GROUP.test(p) || TOGETHER.test(p));
  const names = parts.find(p => !ADDRESS.test(p) && (PAIR.test(p) || (group && /[和与]/u.test(p))));
  if (names) {
    const list = names.split(TOGETHER, 1)[0].replace(SPEAKS, '').split(PAIR)
      .flatMap(name => group ? name.split(/[和与]/u) : [name]).map(single);
    const actors = [...new Set(list)];
    if (actors.length > 1 && actors.every(Boolean)) return actors.join(terms.join) + terms.suffix;
    return '';
  }
  if (GROUP.test(last) || GROUP.test(first)) return terms.chorus;
  if (parts.length > 1) {
    const subject = single(first);
    if (subject && subject !== first) return subject;
    if (SPEAKS.test(last)) {
      // A trailing action without its own subject belongs to the initial speaker.
      const named = single(last);
      if (named) return named;
      if (subject && !/[上下里内外旁前后中边处时]$/u.test(first)) return subject;
    }
    if (parts.length > 2 || /[上下里内外旁前后中边处时]$/u.test(first)) return '';
  }
  return single(cue);
}
