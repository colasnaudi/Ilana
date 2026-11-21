# Ilana

Ilana estime les parcelles forestières : nombre d'arbres, hauteurs, volume de bois, rendement et valeur. Elle s'adresse à des propriétaires forestiers qui ne sont pas techniciens, et à des experts qui veulent aller vite. Le design doit rassurer les premiers sans ralentir les seconds.

Le nom vient de l'hébreu _ilan_, « arbre ». Le logo montre des houppiers vus du ciel, chacun percé de sa cime : c'est exactement ce que l'algorithme détecte dans le relevé LiDAR.

## Ton et rédaction

Ilana parle comme un bon gestionnaire forestier : clair, posé, concret. Elle tutoie le propriétaire dans le produit, vouvoie dans les documents officiels et les exports.

- Phrases courtes, verbe d'action d'abord : « Estimer la parcelle », « Changer d'essence ».
- Des chiffres avec leur unité et leur incertitude : « 412 arbres », « 38 à 46 m³/ha », jamais un chiffre sec qui sonne comme une certitude.
- Toujours rappeler qu'il s'agit d'une **estimation indicative**, pas d'une expertise forestière.
- Le vocabulaire du métier quand il est utile (houppier, H0, surface terrière), expliqué la première fois en une ligne.
- Pas de points d'exclamation, pas d'emoji, pas de tirets cadratins.

## Fondations visuelles

**Couleurs.** Deux thèmes, Clair (par défaut) et Sombre. Le vert sapin `brand` porte la marque : bouton principal, en-têtes, icône d'app. Le vert vivant `accent` sert aux liens, à la sélection et au focus. L'orange résine `resin` est le seul signal chaud : graphiques, icônes, points d'attention. En texte sur fond clair, on utilise `resin-ink`, jamais `resin`. Le fond crème `surface-sunken` accueille la carte et les zones de saisie ; `night` est le fond de la scène 3D.

**Rampe de hauteur.** `canopy-1` (plus haut) à `canopy-5` (plus bas) colorent les arbres dans la scène 3D et les histogrammes de hauteur. Les mêmes cinq verts dessinent le logo. Elles varient en luminosité, pas seulement en teinte, et restent lisibles pour les daltoniens.

**États.** `success`, `warning`, `danger` servent aussi à l'indicateur de confiance (élevée, moyenne, faible). Un état n'est jamais porté par la couleur seule : il a toujours un libellé.

**Typographie.** Nunito (800) pour les titres d'affichage et le logo : des terminaisons arrondies, chaleureuses. Manrope pour tout le reste : interface, données, textes. Les valeurs clés utilisent le style `kpi`, avec l'unité en `kpi-unit` à côté.

**Formes.** La marque est souple : pas d'angles vifs. Boutons et champs en `radius-md`, cartes en `radius-lg`, grandes surfaces en `radius-xl`, pastilles en `radius-pill`. Les ombres restent discrètes et teintées de vert (`shadow-sm` au repos, `shadow-md` pour un panneau qui flotte au-dessus de la carte ou de la 3D).

**Espacements.** Grille de 4 px : `space-1` à `space-12`. Padding des cartes en `space-6`, sections séparées par `space-8`.

**Accessibilité.** Tout texte atteint 4,5:1 sur ses fonds dans les deux thèmes (les notes de chaque token disent sur quels fonds). Les bordures de contrôles utilisent `line-strong` (3:1). Le focus clavier est un anneau `focus-ring` de 2 px, décalé de 2 px.

## Logo

Le logo principal est la variante « quatre cimes » : quatre houppiers de verts différents et le nom en Nunito. La version monochrome sert sous 48 px, à l'impression et partout où une seule encre est possible.

- `ilana-logo.svg` sur fond clair, `ilana-logo-reverse.svg` sur fond sombre ou sur `brand`.
- `ilana-logo-mono.svg` et `ilana-mark-mono.svg` : une seule encre, en `currentColor`. On les colore avec la propriété CSS `color`.
- Sous 48 px (favicon, petites icônes), toujours le signe monochrome : les quatre verts se confondent à cette taille.
- Zone de protection : la hauteur d'une cime tout autour du logo. Ne pas déformer, recolorer ni ajouter d'effet.

## Iconographie

Pas encore de jeu d'icônes dédié. En attendant : icônes au trait, 24 px, épaisseur 1,75, bouts et angles arrondis, en `currentColor`, pour rester cohérent avec la souplesse de la marque.

## Utiliser ce design system

Les couleurs sont des tokens sémantiques avec un thème clair et un thème sombre ; le premier thème sert de valeur de repli. Le texte posé sur `brand` est `on-brand`, celui posé sur `accent` est `on-accent`. Les polices sont chargées depuis Google Fonts (Nunito 800, Manrope 500 à 700). Il n'y a pas encore de composants : ils viendront avec l'interface de l'application (bouton, champ, carte de résultat, indicateur de confiance, légende de hauteur).
