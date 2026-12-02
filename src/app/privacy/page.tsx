import type { Metadata } from "next";
import { LegalDocument } from "../_components/LegalDocument";

export const metadata: Metadata = {
  title: "Politique de confidentialité — Publish My Vidéo",
  description: "Informations sur les données personnelles traitées par Publish My Vidéo.",
};

export default function PrivacyPage() {
  return (
    <LegalDocument title="Politique de confidentialité">
      <p className="legal-lead">Le responsable du traitement est Théo, qui édite Publish My Vidéo sous le nom Lyviia TV, depuis la France. Pour exercer vos droits ou poser une question, écrivez à <a href="mailto:myolfbasket@gmail.com">myolfbasket@gmail.com</a>.</p>

      <h2>1. Données traitées</h2>
      <ul>
        <li>Compte et connexion : nom, adresse e-mail et avatar transmis par le fournisseur de connexion Google ou TikTok, ainsi que l’identifiant nécessaire à la reconnaissance du compte.</li>
        <li>Compte TikTok connecté : identifiant TikTok, nom d’affichage, avatar, autorisations accordées et jetons d’accès. Les jetons sont chiffrés côté serveur.</li>
        <li>Programmations : vidéo, nom et caractéristiques du fichier, légende, date, fuseau horaire, visibilité, réglages d’interaction, déclarations de contenu commercial ou généré par IA, consentement et état de publication.</li>
        <li>Adresse IP transmise avec les requêtes, utilisée pour limiter les abus et conservée dans un compteur technique de sécurité.</li>
      </ul>

      <h2>2. Pourquoi et sur quelle base</h2>
      <ul>
        <li>Créer et sécuriser votre compte et fournir les fonctions demandées : exécution du service que vous demandez.</li>
        <li>Stocker et envoyer la vidéo à TikTok à la date et avec les paramètres choisis : exécution de la programmation, après votre consentement explicite à l’envoi.</li>
        <li>Prévenir les abus, protéger le service et diagnostiquer les erreurs : intérêt légitime de sécurité et de fiabilité.</li>
        <li>Répondre aux obligations légales : respect d’une obligation applicable lorsqu’elle existe.</li>
      </ul>

      <h2>3. Destinataires et services</h2>
      <p>Les données sont accessibles à l’éditeur et aux prestataires techniques nécessaires à l’application, notamment l’hébergement du site, la base de données, le stockage privé des vidéos et les fournisseurs de connexion. Google reçoit les demandes de connexion Google. TikTok reçoit les informations nécessaires à la connexion, les autorisations demandées et, après votre consentement, la vidéo, la légende et les paramètres de publication.</p>
      <p>Ces prestataires peuvent traiter des données dans différents pays selon la configuration et leurs engagements contractuels. Les transferts éventuels hors de l’Espace économique européen sont encadrés par les mécanismes de transfert applicables aux prestataires concernés. Pour connaître le prestataire et la région effectivement configurés pour votre instance, contactez l’éditeur.</p>

      <h2>4. Durées de conservation</h2>
      <ul>
        <li>Jetons TikTok : jusqu’à la déconnexion du compte, la révocation de l’autorisation ou la suppression du compte ; ils sont alors révoqués ou effacés de la base de l’application.</li>
        <li>Vidéos publiées : supprimées du stockage de Publish My Vidéo après confirmation de publication par TikTok.</li>
        <li>Vidéos liées à une publication en échec : conservées au maximum 30 jours après l’échec pour permettre une nouvelle tentative, puis supprimées.</li>
        <li>Téléversements non programmés : liens et fichiers temporaires expirent après une courte période, normalement deux heures.</li>
        <li>Compteurs de sécurité associés aux adresses IP : supprimés après deux jours.</li>
        <li>Données du compte et historique : conservés pendant l’utilisation du service et supprimés à la demande de suppression du compte, sous réserve d’une obligation légale ou d’un délai technique de nettoyage du stockage.</li>
      </ul>

      <h2>5. Vos droits</h2>
      <p>Selon les conditions prévues par la réglementation, vous pouvez demander l’accès à vos données, leur rectification, leur effacement, la limitation du traitement, leur portabilité ou vous opposer à certains traitements. Vous pouvez retirer l’accès TikTok depuis Publish My Vidéo ou TikTok. Pour exercer vos droits, écrivez à <a href="mailto:myolfbasket@gmail.com">myolfbasket@gmail.com</a>. Vous pouvez également déposer une réclamation auprès de la CNIL.</p>

      <h2>6. Sécurité</h2>
      <p>Les sessions utilisent un cookie de session protégé. Les jetons TikTok sont chiffrés côté serveur, les fichiers sont placés dans un stockage privé et les liens de transfert sont temporaires et signés. Aucun système ne peut toutefois garantir une sécurité absolue.</p>

      <h2>7. Cookies et traceurs</h2>
      <p>Publish My Vidéo utilise les cookies nécessaires à la session et au retour sécurisé des fournisseurs de connexion. L’application n’intègre pas de publicité ciblée ni d’outil d’analyse d’audience dans sa version actuelle.</p>

      <h2>8. Réclamation et contact</h2>
      <p>Responsable du traitement : Théo, sous le nom Lyviia TV, France. E-mail : <a href="mailto:myolfbasket@gmail.com">myolfbasket@gmail.com</a>. Autorité de contrôle française : <a href="https://www.cnil.fr/fr/plaintes">CNIL — déposer une plainte</a>.</p>
    </LegalDocument>
  );
}
