import type { Metadata } from "next";
import { LegalDocument } from "../_components/LegalDocument";

export const metadata: Metadata = {
  title: "Conditions d’utilisation — Publish My Vidéo",
  description: "Conditions d’utilisation du service Publish My Vidéo de préparation et de programmation de vidéos TikTok.",
};

export default function TermsPage() {
  return (
    <LegalDocument title="Conditions d’utilisation">
      <p className="legal-lead">Ces conditions encadrent l’accès au service Publish My Vidéo, édité par Théo sous le nom Lyviia TV, depuis la France. En créant un compte ou en utilisant le service, vous les acceptez.</p>

      <h2>1. Le service</h2>
      <p>Publish My Vidéo permet de préparer une vidéo, sa légende et ses paramètres, puis de planifier son envoi vers un compte TikTok connecté. La publication dépend de l’accès accordé par TikTok, de la disponibilité de ses services et du fonctionnement des prestataires techniques. La publication est déclenchée automatiquement par lots : elle peut démarrer environ un quart d’heure après l’heure choisie. Publish My Vidéo ne garantit ni une heure exacte de traitement par TikTok, ni l’acceptation ou la visibilité d’une publication.</p>

      <h2>2. Compte et accès TikTok</h2>
      <p>Vous devez utiliser un compte que vous êtes autorisé à gérer et protéger vos moyens de connexion. La connexion TikTok et l’accès à la publication sont distincts. Vous pouvez retirer l’accès de Publish My Vidéo en déconnectant TikTok dans l’application ou dans les paramètres de TikTok. Le retrait peut empêcher l’exécution des publications programmées.</p>

      <h2>3. Vos vidéos et vos obligations</h2>
      <p>Vous restez responsable des vidéos, légendes, musiques, déclarations commerciales et paramètres que vous choisissez. Vous devez disposer des droits et autorisations nécessaires, respecter les règles de TikTok et ne pas envoyer de contenu illicite ou portant atteinte aux droits d’autrui. Vous choisissez la visibilité de chaque publication et confirmez explicitement son envoi avant de la programmer.</p>

      <h2>4. Programmation, annulation et erreurs</h2>
      <p>Une programmation peut être modifiée ou annulée depuis l’application tant que son traitement par TikTok n’a pas commencé. Dès que TikTok traite une vidéo, l’annulation peut ne plus être possible dans Publish My Vidéo. En cas d’échec, l’application peut proposer une nouvelle tentative lorsque celle-ci est sûre. Vérifiez le statut dans TikTok avant de relancer une publication dont le résultat est incertain afin d’éviter un doublon.</p>

      <h2>5. Conservation des vidéos</h2>
      <p>Les fichiers vidéo sont conservés dans un stockage privé afin de permettre l’envoi à TikTok. Après confirmation de publication par TikTok, Publish My Vidéo supprime le fichier de son stockage. Les fichiers associés à une publication en échec sont conservés au maximum 30 jours, puis supprimés. Les fichiers téléversés mais non programmés expirent après une courte période de préparation.</p>

      <h2>6. Disponibilité et évolution</h2>
      <p>Le service peut être temporairement interrompu pour maintenance, incident ou évolution technique. Certaines fonctions dépendent des autorisations, limites et décisions de TikTok. Publish My Vidéo peut suspendre l’accès en cas d’utilisation abusive, de risque pour la sécurité ou de violation des présentes conditions.</p>

      <h2>7. Responsabilité</h2>
      <p>Dans les limites prévues par la loi, Publish My Vidéo ne répond pas des interruptions, refus de publication, changements de règles ou décisions de TikTok, ni des conséquences d’un contenu ou d’un paramètre choisi par l’utilisateur. Cette clause ne limite pas les droits auxquels la loi interdit de renoncer.</p>

      <h2>8. Données personnelles</h2>
      <p>Le traitement des données est décrit dans la <a href="/privacy">Politique de confidentialité</a>. Pour toute question ou demande, contactez <a href="mailto:myolfbasket@gmail.com">myolfbasket@gmail.com</a>.</p>

      <h2>9. Droit applicable</h2>
      <p>Les présentes conditions sont régies par le droit français, sans priver un consommateur des protections impératives qui lui sont applicables. En cas de difficulté, contactez d’abord l’éditeur afin de rechercher une solution amiable.</p>
    </LegalDocument>
  );
}
