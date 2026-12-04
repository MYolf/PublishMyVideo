const stats = [
  { chiffre: "6", texte: "Projets max" },
  { chiffre: "+ 70%", texte: "De temps gagné" },
  { chiffre: "3x", texte: "Plus rapide pour percer" },
  { chiffre: "100%", texte: "Gagné" },
];

export default function Stats() {
  return (
    <div className="w-full border-2 border-gray-400/20 p-2 flex flex-row items-center justify-evenly">
      {stats.map(s => (
        <div key={s.chiffre} className="flex flex-col text-center border-2 p-1 rounded-lg bg-gray-500/15">
          <h2 className="text-3xl text-black font-bold">{s.chiffre}</h2>
          <p className="font-semibold text-gray-700">{s.texte}</p>
        </div>
      ))}
    </div>
  );
}
 