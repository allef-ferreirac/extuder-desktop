import { useState } from 'react';

/** Converte "dd/mm/aaaa" em "aaaa-mm-dd"; data inválida → ''. */
export function brParaIso(texto: string): string {
  const m = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const [, d, mes, a] = m;
  const dt = new Date(Date.UTC(+a, +mes - 1, +d));
  if (dt.getUTCFullYear() !== +a || dt.getUTCMonth() !== +mes - 1 || dt.getUTCDate() !== +d) return '';
  return `${a}-${mes}-${d}`;
}

function isoParaBr(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Campo de data sempre em dd/mm/aaaa, independente do idioma do Windows. Devolve aaaa-mm-dd (ou '' se incompleta). */
export default function CampoData({
  valor,
  aoMudar,
  rotulo,
  style,
}: {
  valor: string;
  aoMudar: (iso: string) => void;
  rotulo?: string;
  style?: React.CSSProperties;
}) {
  const [texto, setTexto] = useState(isoParaBr(valor));
  const invalida = texto.length === 10 && brParaIso(texto) === '';
  return (
    <input
      aria-label={rotulo}
      aria-invalid={invalida}
      placeholder="dd/mm/aaaa"
      inputMode="numeric"
      maxLength={10}
      value={texto}
      style={{ ...style, ...(invalida ? { borderColor: '#D9480F' } : {}) }}
      onChange={(e) => {
        const dig = e.target.value.replace(/\D/g, '').slice(0, 8);
        const fmt = [dig.slice(0, 2), dig.slice(2, 4), dig.slice(4, 8)].filter(Boolean).join('/');
        setTexto(fmt);
        aoMudar(brParaIso(fmt));
      }}
    />
  );
}
