const Etapes = [
  { title: "Étape 1", feature: "Drag and drop ta vidéo" },
  { title: "Étape 2", feature: "Ajoute un titre" },
  { title: "Étape 3", feature: "Ajoute ta description et n’oublie pas les HASHTAGS !" },
  { title: "Étape 4", feature: "Choisis la date et l’heure" },
  { title: "Étape 5", feature: "Confirme ton consentement et programme !" },
];

export default function HowUse() {
  return (
    <div className="flex flex-row">
      {Etapes.map(etape => (
        <div key={etape.title} className="flex flex-col">
          <h2>{etape.title}</h2>
          <p>{etape.feature}</p>
        </div>
      ))}
    </div>
  );
}
