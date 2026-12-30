# CINESCAPE - réservation de places de ciné en 3D

<p align="center"><img src="docs/pov.gif" alt="CINESCAPE — POV" width="100%" /></p>

Projet front : une salle de cinéma modélisée dans Blender (éclairage baké avec Cycles) et affichée en temps réel avec Three.js. On peut choisir ses places sur un plan 2D ou directement dans la salle en 3D, puis payer et récupérer ses billets.

## Le concept

**Offrir une expérience premium aux spectateurs Pathé, du début de la réservation jusqu'au début du film.**

Aujourd'hui, réserver une place de cinéma revient à cocher des cases sur une grille. CINESCAPE remplace cette grille par un site immersif : on entre dans la salle avant même d'y être, on voit l'écran depuis son propre fauteuil, on choisit son confort (siège chauffant, snacks livrés à sa place) et on repart avec des billets soignés.

- **Pathé** : le cinéma, la salle et la séance. C'est la marque que voit le spectateur.
- **CINESCAPE** : la technologie qui fait tourner l'expérience (rendu 3D temps réel, parcours de réservation, billetterie). Le site est *powered by CINESCAPE*.

> Projet personnel et concept de démonstration : il n'est ni affilié à Pathé, ni validé par l'enseigne. Les marques citées appartiennent à leurs propriétaires.

## Lancer le projet

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build de prod dans dist/
npm run preview  # tester le build
```

## Fonctionnalités

1. **Intro animée (GSAP)** qui suit le vrai chargement du modèle 3D :
   - acte 1 : des mots qui défilent façon machine à sous
   - acte 2 : gros texte avec des objets dans les lettres + collage de rendus Blender
   - acte 3 : « CINE ◉ SCAPE », l'objectif s'ouvre sur la salle 3D
   - bouton « Passer », et anims réduites si `prefers-reduced-motion`
2. **Plan 2D** généré à partir des positions des fauteuils dans le modèle. Au survol on voit quelles places vont être prises selon le nombre de billets.
3. **Vues 3D** : Ma place, Salle, Plan 3D, Côté, Écran. On peut cliquer un fauteuil directement en 3D. Mode film pour éteindre la salle.
4. **Nombre de billets** : le + ajoute une place à côté du groupe et se grise s'il n'y a plus de place libre à côté.
5. **Paiement** : siège chauffant en option, snacks avec quantité (livrés à la place ou retrait au comptoir), animation de la carte.
6. **Billets** avec un vrai QR code, le prix de chaque billet prend en compte les options.

## Fichiers

| Fichier | Rôle |
|---|---|
| `public/models/cinescape_hall.glb` | la salle bakée + les 176 fauteuils (extras glTF : `row`, `number`, `seatId`, `tier`) |
| `public/loader/` | rendus Blender pour l'intro |
| `src/intro.js` / `src/intro.css` | intro animée |
| `src/lens.js` | objectif en SVG de l'intro |
| `src/main.js` | scène three.js, fauteuils, faisceau du projecteur, bloom, caméras |
| `src/seats.js` | données des places, sélection des places côte à côte, prix |
| `src/show.js` | infos de la séance (film, date, salle) |
| `src/ui.js` | plan SVG, barre du bas, paiement, billets |
| `src/style.css` | style de l'interface |

## Pour aller plus loin (TODO)

L'objectif est de proposer cette solution à des cinémas comme Pathé, qui ont une clientèle plutôt aisée et qui cherchent à vendre des expériences premium (salles VIP, fauteuils inclinables, snacks livrés à la place...). Voir sa place en 3D avant de payer met en valeur ces offres et peut aider à vendre les options en plus.

Ce qu'il reste à faire pour une vraie mise en place :

- brancher une vraie API pour les places occupées (pour l'instant c'est généré dans `createSeatStore` dans `seats.js`)
- envoyer la réservation au back au moment du paiement (`store.book()` dans `ui.js`)
- compresser le modèle GLB (meshopt ou draco) pour qu'il charge plus vite

## Améliorations visuelles possibles

<table>
  <tr>
    <th width="50%">Salle 1</th>
    <th width="50%">Salle 2</th>
  </tr>
  <tr>
    <td><img src="docs/ameliorations/salle_1.png" alt="Salle 1" /></td>
    <td><img src="docs/ameliorations/salle_2.png" alt="Salle 2" /></td>
  </tr>
  <tr>
    <td><sub>Écran : courbe<br>Murs : liserés LED<br>Allée : balisée</sub></td>
    <td><sub>Écran : très large<br>Murs : lames rétroéclairées<br>Scène : éclairée</sub></td>
  </tr>
</table>

## Crédits

**Conception, design, 3D et développement** : Ahmed Kebbaj ([GitHub](https://github.com/AhmedKabbej)), créateur de la techno CINESCAPE.

### Inspirations

Le projet part d'un concept de réservation de places de cinéma immersive, une collab entre :

- **Charles Postiaux** pour l'animation de l'UI : [LinkedIn](https://www.linkedin.com/in/charles-postiaux/?locale=fr)
- **Sabbir Ahamed**, product designer (UX, fintech, SaaS) : [LinkedIn](https://www.linkedin.com/in/sabbir-ahamed-10r/)

### Outils et librairies

- [Blender](https://www.blender.org/) + Cycles : modélisation de la salle et éclairage baké
- [Three.js](https://threejs.org/) : rendu 3D temps réel
- [GSAP](https://gsap.com/) : animations de l'intro et de l'interface
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) : QR codes des billets
- [Vite](https://vite.dev/) : serveur de dev et build

## Modèle Blender

Les fichiers sources sont dans `~/Desktop/CinemaPremium/` :
- `cinema_premium.blend` : scène de travail
- `cinema_premium_web.blend` : version pour le web (matériaux bakés, plafond séparé)

Il faut exporter le GLB en gardant les mêmes noms d'objets (`Room_Baked`, `Room_Ceiling`, `Screen`, `Seat_*`, `Wall_*_LEDDots`...) car le code les utilise.