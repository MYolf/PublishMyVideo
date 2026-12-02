import Sections from "./Sections"

export default function Hero() {
    return(
        <Sections title="Publish My Vidéo" description="Automatise tes publications TikTok en moins de 2 minutes. Importe ta vidéo, met ton titre, ta description et choisis la date et l'heure à la quelle tu veux publier ta vidéo sur TikTok" > 
        <div className="flex items-center justify-center">
            <img draggable="false" src="/hero.png" alt="Démonstration de l'application Publish My Vidéo" width={600} />
        </div>
        </Sections>
    )
}