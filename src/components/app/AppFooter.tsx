import { Icon } from "@/components/app/Icon";

export function AppFooter() {
  return (
    <footer className="page-footer">
      <span>Fait pour publier avec intention. <span className="legal-links"><a href="/terms">Conditions</a><a href="/privacy">Confidentialité</a></span></span>
      <span><Icon name="lock" />Vos contenus vous appartiennent</span>
    </footer>
  );
}
