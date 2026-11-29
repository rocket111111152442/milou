# Sillage — la secrétaire IA des commerciaux

App web installable (PWA) vendue par Lullin Web. Elle lit les emails, crée et tient à jour les fiches clients,
gère l'agenda, prépare les appels et les itinéraires en un appui, et répond seule aux demandes simples.

## Ce qui marche aujourd'hui
- **Commande vocale ou écrite** (« appelle Alain », « itinéraire chez la comptable », « mes rendez-vous aujourd'hui »).
  Dictée via le navigateur (Chrome, Safari iOS), réponses lues à voix haute.
- **Appel** : bouton `tel:` → l'app Téléphone s'ouvre, l'utilisateur appuie (un iPhone n'autorise pas une app web à appeler seule).
- **Itinéraire** : ouvre Plans (iPhone) ou Google Maps (Android) depuis la position actuelle.
- **Emails → fiches clients** : nom, entreprise, téléphone, adresse, besoins et historique extraits automatiquement.
- **Réponses automatiques encadrées** : l'IA propose, des règles fixes décident (`src/lib/server/decide.ts`).
  Part seul uniquement si : catégorie autorisée, certitude ≥ seuil, aucun sujet sensible (prix, devis, contrat,
  paiement, réclamation…) et, pour un rendez-vous, créneau réellement libre et en heures ouvrées.
  Délai d'annulation avant envoi (20 s par défaut). Le reste attend une validation d'un appui.
- **Siri** : raccourci iOS « Dicter le texte » → ouvrir `https://…/?q=<texte>` (instructions dans Réglages).

## Configuration (variables d'environnement)
Voir `.env.example`.
- `ANTHROPIC_API_KEY` : sans elle, **mode démo** (compréhension par mots-clés, nettement moins fine).
- `APP_ACCESS_CODE` : à mettre dès que la clé est en place, sinon n'importe qui consomme les crédits.
- `MAIL_*` : boîte IMAP/SMTP (Hostinger, OVH, Ionos, iCloud, Gmail avec mot de passe d'application).
  Sans elle, emails de démonstration et envois simulés.

## Limites actuelles (à faire avant de vendre)
1. **Données stockées sur l'appareil** (localStorage) : pas encore de compte, de base de données ni de partage
   d'équipe. Il faut une base hébergée en UE (ex. Postgres/Neon Francfort) + authentification.
2. **Une seule boîte mail par déploiement**, configurée par variables d'environnement.
3. **Gmail OAuth et Outlook / Microsoft 365** : non faits. Microsoft a coupé l'IMAP par mot de passe → OAuth obligatoire
   (application Azure à enregistrer). Gmail OAuth demande une validation Google (audit de sécurité pour l'accès aux mails).
4. **Agenda interne** : pas encore synchronisé avec Google Agenda / Outlook.
5. RGPD : registre des traitements, mentions, contrat de sous-traitance avec Anthropic et l'hébergeur.

## Développement
```bash
npm install
npm run dev
```
