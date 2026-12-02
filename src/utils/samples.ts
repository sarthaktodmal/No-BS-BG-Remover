export interface SampleAsset {
  id: string;
  filename: string;
  label: string;
  dataUrl: string;
}

function toSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

export const SAMPLE_ASSETS: SampleAsset[] = [
  {
    id: 'lens',
    filename: 'camera-lens.svg',
    label: 'Optics',
    dataUrl: toSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 240 240" fill="none">
        <circle cx="120" cy="120" r="88" fill="#141416"/>
        <circle cx="120" cy="120" r="76" stroke="#3A3A3C" stroke-width="2"/>
        <circle cx="120" cy="120" r="62" fill="#0A0A0A" stroke="#525257" stroke-width="1.5"/>
        <circle cx="120" cy="120" r="42" fill="#1C1C1E" stroke="#6E6E73" stroke-width="1.5"/>
        <circle cx="120" cy="120" r="24" fill="#050505"/>
        <ellipse cx="105" cy="103" rx="12" ry="7" transform="rotate(-32 105 103)" fill="#FFFFFF" fill-opacity="0.22"/>
        <circle cx="136" cy="134" r="4" fill="#FFFFFF" fill-opacity="0.18"/>
      </svg>
    `),
  },
  {
    id: 'vessel',
    filename: 'ceramic-vessel.svg',
    label: 'Object',
    dataUrl: toSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 240 240" fill="none">
        <defs>
          <linearGradient id="v" x1="80" y1="45" x2="165" y2="205" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#2C2C2E"/>
            <stop offset="50%" stop-color="#141416"/>
            <stop offset="100%" stop-color="#050505"/>
          </linearGradient>
        </defs>
        <path d="M98 46H142L136 74C160 88 172 118 166 154C161 182 146 198 120 198C94 198 79 182 74 154C68 118 80 88 104 74L98 46Z" fill="url(#v)"/>
        <ellipse cx="120" cy="46" rx="22" ry="5" fill="#48484A"/>
        <path d="M96 98C90 120 90 148 97 172" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="4" stroke-linecap="round"/>
      </svg>
    `),
  },
  {
    id: 'arch',
    filename: 'monolith-arch.svg',
    label: 'Geometry',
    dataUrl: toSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 240 240" fill="none">
        <path d="M56 196V104C56 68.6538 84.6538 40 120 40C155.346 40 184 68.6538 184 104V196H146V110C146 95.6406 134.359 84 120 84C105.641 84 94 95.6406 94 110V196H56Z" fill="#0A0A0A"/>
        <circle cx="120" cy="144" r="14" fill="#8E8E93"/>
      </svg>
    `),
  },
  {
    id: 'headphones',
    filename: 'studio-audio.svg',
    label: 'Product',
    dataUrl: toSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 240 240" fill="none">
        <path d="M58 128V114C58 79.7583 85.7583 52 120 52C154.242 52 182 79.7583 182 114V128" stroke="#1C1C1E" stroke-width="12" stroke-linecap="round"/>
        <rect x="44" y="114" width="32" height="62" rx="16" fill="#0A0A0A"/>
        <rect x="164" y="114" width="32" height="62" rx="16" fill="#0A0A0A"/>
        <rect x="72" y="122" width="10" height="46" rx="5" fill="#48484A"/>
        <rect x="158" y="122" width="10" height="46" rx="5" fill="#48484A"/>
      </svg>
    `),
  },
];

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
