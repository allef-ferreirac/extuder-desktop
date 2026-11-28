/** Hoje no fuso de São Paulo, em aaaa-mm-dd. */
export function hojeISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

/** Lê número digitado em pt-BR ("7,5" ou "7.5"). Vazio ou inválido → null. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Número para mostrar num campo de texto: 7.5 → "7,5". */
export function numeroParaCampo(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}
