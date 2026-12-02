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
    return (
        <div className="w-full border-2 border-gray-400/20 p-2 flex flex-row itmes-center justify-evenly">
            {
                stats.map((s) => (
                    <div className="flex flex-col text-center border-2 p-1 rounded-lg bg-gray-500/15">
                        <h1 key={s.chiffre} className="text-3xl text-black font-bold">{s.chiffre}</h1>
                        <p key={s.texte} className="font-semibold text-gray-700">{s.texte}</p>
                    </div>
                ))
            }
            <h1 className="text-xl"></h1>
        </div>
    )
}
