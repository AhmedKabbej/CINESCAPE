# Brief Blender : fond animé de l'écran de chargement « Pathé – The Magic of Cinema »

## Contexte

Cinescape est une page web qui affiche une salle de cinéma en 3D. Pendant le chargement de la 3D, un écran d'ouverture s'affiche, dans l'esprit d'un générique de cinéma argentique : lumière ambrée, bobines, pellicule, ambiance vintage.

**Ta mission :** rendre dans Blender **le décor de fond** de cet écran, sous forme de vidéo qui boucle sans coupure.

Le site ajoute lui-même, par-dessus ta vidéo :
- le logo Pathé au centre, avec son halo lumineux ;
- le texte de chargement et la barre de progression dorée ;
- le faisceau lumineux, les poussières en suspension, le grain et les light leaks.

**Ne rends donc aucun de ces éléments.** Ta vidéo est uniquement le plateau : la bobine, la pellicule, le sol et la lumière d'ambiance.

## Références (dossier `refs/`)

| Fichier | À quoi il sert |
|---|---|
| `01_resultat_vise.png` | **Le résultat final visé**, logo compris. Reproduis tout sauf le logo, le texte, la barre et le faisceau. |
| `04_guide_composition_16x9.png` | **Le plan de placement à respecter** : où mettre chaque objet, et quelle zone laisser vide. |
| `05_guide_composition_mobile.png` | Le même plan au format vertical, pour la version mobile (optionnelle). |
| `03_lumiere_poussieres.png` | La couleur et la douceur de la lumière ambrée. Le projecteur et le faisceau ne sont **pas** à rendre. |
| `02_texture_pellicule.png` | L'esprit de la texture argentique, pour le livrable 2 (optionnel). |
| `logo_pathe.svg` | Le logo, pour juger l'échelle et les contrastes. **Ne pas l'intégrer au rendu.** |

## Livrable 1, prioritaire : `bg_loop.mp4`

### La scène
- **Fond :** un vide noir. Aucun décor de salle, aucun mur.
- **Bobine (à gauche) :** bobine 35 mm vintage en métal, avec 3 à 5 ouvertures entre les rayons, comme sur la référence 01. Elle est grande (environ 60 % de la hauteur de l'image), au premier plan, et coupée par le bord gauche. Elle est **très floue** grâce à la profondeur de champ.
  - Animation : rotation lente et régulière autour de son axe.
- **Pellicule (à droite) :** une bande 35 mm courbée, avec des perforations des deux côtés. Elle arrive du fond et décrit une courbe vers la droite de l'image. Ses bords brillants accrochent la lumière ambrée.
  - Animation : défilement lent le long de la courbe. La méthode la plus simple est une bande déformée par un Curve Modifier, dont on anime le décalage.
- **Pellicule au premier plan (en bas à gauche) :** une portion de bande très proche de la caméra, très floue, qui traverse le coin inférieur gauche.
- **Sol :** un plan noir brillant et réfléchissant. L'horizon se situe vers 80 % de la hauteur de l'image. Au centre, sous la zone du logo, on voit une petite flaque de lumière ambrée qui se reflète.

### Lumière et couleur
- **Lumière principale :** ambrée et chaude. Vise environ 2700 K, ou une teinte proche de `#F5A33A`, qui est la couleur du logo et des LED de la salle 3D. Elle vient du haut à gauche, comme sur la référence 01.
- **Contraste :** des noirs profonds. L'image doit rester **sombre dans son ensemble**, entre clair-obscur et film noir.
- **Zone du logo (rectangle orange sur le guide 04) :** elle doit rester **vide et la plus sombre de l'image**, autour de `#0A0705`. Aucun objet, aucun reflet fort, aucun point brillant. Le logo, ambre et crème, doit ressortir nettement dessus.
- **Étalonnage :** teinte chaude, sépia et ambre, avec une saturation modérée. Couleurs en AgX ou Filmic, contraste réglé sur Medium High.

### Caméra
- Focale de 35 à 50 mm, placée basse et légèrement inclinée vers le haut, comme sur la référence 01.
- **Caméra fixe**, sans aucun mouvement : la boucle doit être parfaite.
- Profondeur de champ forte : la bobine et la pellicule du premier plan sont très floues, la pellicule de droite est un peu plus nette.

### Boucle parfaite (indispensable)
- **Durée :** 24 images/s, 240 images, soit 10 s. Les images vont de 1 à 240, et l'image 241 doit être identique à l'image 1.
- **Interpolation :** toutes les courbes d'animation en **Linear**, sans accélération ni ralentissement.
- **Bobine :** si elle a N ouvertures identiques, une rotation de 360°/N sur 240 images suffit pour que la boucle soit invisible. Garde une vitesse lente, entre 1 et 3 s par ouverture.
- **Pellicule :** le défilement doit avancer d'un **nombre entier de perforations** sur 240 images. Le pas réel d'une perforation 35 mm est de 4,75 mm, à adapter à l'échelle de ta scène. Le motif retombe ainsi exactement sur lui-même.
- Rien d'autre ne bouge : pas de bruit animé, pas de flicker, pas de variation de lumière. Le site s'occupe de ces effets.

### Rendu
- **Résolution :** 1920×1080.
- **Moteur :** Cycles ou Eevee. Le rendu doit être **propre et sans bruit**, car le site ajoute son propre grain.
  - En Cycles : assez d'échantillons, et un débruitage temporellement stable, pour éviter tout scintillement d'une image à l'autre.
- **Sortie :** une séquence PNG, `frame_0001.png` à `frame_0240.png`.

### Encodage
Le fichier doit **peser moins de 4 Mo**, car il s'affiche pendant le chargement et doit lui-même charger vite :

```bash
ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p -crf 26 -preset slow -tune film -movflags +faststart -an bg_loop.mp4
```

S'il dépasse 4 Mo, monte le `-crf` vers 28 ou 30. Comme l'image est sombre et floue, elle se compresse bien.

Image fixe, affichée le temps que la vidéo arrive :

```bash
ffmpeg -i frame_0001.png -q:v 4 bg_poster.jpg
```

### Vérification de la boucle
Assemble la vidéo deux fois de suite, puis regarde le raccord à 10 s : aucun saut ne doit être visible.

```bash
printf "file 'bg_loop.mp4'\nfile 'bg_loop.mp4'\n" > l.txt && ffmpeg -f concat -i l.txt -c copy test_boucle.mp4
```

## Livrable 1 bis, optionnel : `bg_loop_mobile.mp4`
- La même scène, recomposée en 1080×1920 selon `05_guide_composition_mobile.png` : bobine en haut à gauche, zone du logo au centre, pellicule en bas à droite, sol en bas.
- Même boucle, même encodage, moins de 4 Mo. Image fixe : `bg_poster_mobile.jpg`.

## Livrable 2, optionnel : `film_overlay.mp4`
- **Contenu :** une texture de pellicule usée, sur un **fond noir pur** (`#000000`). Des rayures verticales fines et quelques poussières, dans l'esprit de `02_texture_pellicule.png`, **mais sans le cadre orange à gauche ni les grandes zones lumineuses**.
- **Usage :** le site la superpose en mode « screen ». Le noir disparaît et seules les imperfections claires restent visibles. Elles doivent donc être claires, discrètes et clairsemées.
- **Format :** 1920×1080, 24 images/s, 120 images (5 s), en boucle. Encodage identique, moins de 2 Mo.
- **Méthode :** le Compositor de Blender, ou une vidéo de stock libre de droits.

## À ne pas faire
- Ne pas mettre de logo, de texte, de barre de chargement ni de faisceau lumineux.
- Ne pas ajouter de poussières, de grain ou de light leaks animés. Le site les ajoute lui-même.
- Ne rien placer dans la zone du logo, ni objet ni reflet brillant.
- Ne pas faire bouger la caméra et ne pas utiliser d'easing : la boucle doit être parfaite.
- Ne pas livrer une vidéo de plus de 4 Mo.

## Fichiers à livrer
À déposer dans `public/loader/` du projet Cinescape :

```
bg_loop.mp4            obligatoire
bg_poster.jpg          obligatoire
bg_loop_mobile.mp4     optionnel
bg_poster_mobile.jpg   optionnel
film_overlay.mp4       optionnel
```

Garde aussi le fichier `.blend` à côté, pour pouvoir faire des retouches.
