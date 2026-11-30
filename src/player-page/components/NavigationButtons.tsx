interface Props {
  direction: 'prev' | 'next';
  onNavigate: () => void;
}

export function NavigationButtons({ direction, onNavigate }: Props) {
  const previous = direction === 'prev';
  const label = previous ? 'Önceki bölüm' : 'Sonraki bölüm';
  return (
    <button type="button" className="vds-button" aria-label={label} title={label} onClick={onNavigate}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" width="22" height="22">
        <path d={previous ? 'M6 6h2v12H6zm3.5 6l8.5 6V6z' : 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z'} />
      </svg>
    </button>
  );
}
