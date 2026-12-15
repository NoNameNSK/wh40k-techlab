const artwork = {
  fly: <>
    <path d="M10 9C5 5 1 5 2 10c.4 2 4 2 8 1m4-2c5-4 9-4 8 1-.4 2-4 2-8 1M9 12l-4 4v3m10-7 4 4v3M10 8 8 3m6 5 2-5" />
    <path d="M10 11q-2 6 2 10 4-4 2-10M10 15h4" /><circle cx="12" cy="9" r="2.7" />
  </>,
  duel: <path d="m3 3 4 1 11 12-2 2L4 7zM14 20l6-6m-3 3 4 4M14 8l3-4 4-1-1 4-4 4M10 14l-3 4-2-2 3-4m2 8-6-6m3 3-4 4" />,
  watch: <><path d="M1.5 12Q12-2.5 22.5 12Q12 26.5 1.5 12Z" /><circle cx="12" cy="12" r="3.5" /></>,
  replay: <path d="M3 9a9 9 0 1 1 1 8M3 4v5h5m2 0 5 3-5 3z" />,
};

export function LobbyIcon({ icon }: { icon: keyof typeof artwork }) {
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.55"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{artwork[icon]}</svg>;
}
