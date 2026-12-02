export function AppIntro({ description }: { description: string }) {
  return (
    <section className="intro" id="home">
      <div className="eyebrow"><span className="eyebrow-line" />VOTRE STUDIO DE PUBLICATION</div>
      <h1>Vos idées, au bon<br className="desktop-break" /> moment.</h1>
      <p>{description}</p>
    </section>
  );
}
