import { features, title } from "process"

const Etapes = [
    {
        title: "Etape 1",
        feature: "Drag and drop ta vidéo"
    },
    {
        title: "Etape 2",
        feature: "Ajoute un titre"
    },
    {
        title: "Etape 3",
        feature: "Ajoute ta descritption et n'oublie pas les HASHTAGS !"
    },
    {
        title: "Etape 4",
        feature: "Choisit la date et l'heure"
    },
    {
        title: "Etape 5",
        feature: "Ajoute ta descritption et n'oublie pas les HASHTAGS !"
    },
]

export default function HowUse() {
    return (
        <div className="flex flex-row">
            { 
                Etapes.map((etape) => (
                    <div className="flex flex-col">
                        <h2> {etape.title} </h2>
                        <p> {etape.feature} </p>
                    </div>
                ))
            }
        </div>
    )
}