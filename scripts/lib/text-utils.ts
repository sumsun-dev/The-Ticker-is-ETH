/** 본문에서 EIP/ERC 번호를 뽑는다 (중복 제거, 등장 순) */
export function extractEipNumbers(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\b(?:EIP|ERC|RIP)[-\s]?(\d{2,5})\b/gi)) {
    const n = Number(m[1]);
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

/** 헤드리스 응답에서 JSON 객체만 추출 (코드펜스·앞뒤 설명 제거) */
export function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('no JSON object in response');
  return JSON.parse(trimmed.slice(start, end + 1));
}
