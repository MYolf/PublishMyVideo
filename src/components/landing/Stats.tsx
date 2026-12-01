const stats = [
    {
        chiffre: "6",
        texte: "Projets max"
    },
    {
        chiffre: "+ 70%",
        texte: "De temps gagné"
    },
    {
        chiffre: "3x",
        texte: "Plus rapide de percé"
    },
    {
        chiffre: "100%",
        texte: "Gagné"
    }
]

export default function Stats() {
    return(
        <div className="w-full border-2 border-gray-400/20 p-2 flex flex-row itmes-center justify-evenly">
            {
                stats.map((s) => (
                    <h1 key={s.texte}>{s.chiffre} {s.texte}</h1>
                ))
            }
            <h1 className="text-xl"></h1>
        </div>
    )
}
