# Design system de PlanteleMonde

Une seule échelle typographique, un seul jeu de rayons, des images toujours cadrées de la même façon. Ce document fixe les règles ; le code les applique.

| Quoi | Où |
|---|---|
| Jetons (couleurs, rayons, ombres, typographie) | [src/styles/globals.css](../src/styles/globals.css) |
| Couleurs et paires texte/fond autorisées | [src/constants/color-pairs.ts](../src/constants/color-pairs.ts) |
| Composants | [src/components/ui/](../src/components/ui/) |
| Police | [src/styles/fonts.ts](../src/styles/fonts.ts) |
| Aperçu vivant | `npm run dev`, puis http://localhost:3000/fr/styleguide |

## 1. Couleurs

### Palette officielle

Valeurs du cahier des charges (section 14.2). **Elles ne se modifient jamais** ; un test compare chacune au cahier des charges.

| Nom au cahier des charges | Jeton | Valeur | Usage |
|---|---|---|---|
| Primary | `primary` | `#1A7A4A` | Boutons pleins, liens, anneau de focus |
| Primary Light | `primary-light` | `#2E9E65` | Surfaces sans texte, icônes, soulignements, accents décoratifs |
| Background | `background` | `#F8FAF9` | Fond de page |
| Surface | `surface` | `#FFFFFF` | Cartes, champs, modales ; texte sur fond `primary` |
| Text Dark | `dark` | `#1A2B22` | Texte principal |
| Text Gray | `gray` | `#4A5568` | Texte secondaire |
| Accent | `accent` | `#F0A500` | **Fond uniquement**, avec du texte `dark` (« Sponsoriser un arbre ») |
| Border | `border` | `#C0D9CB` | Bordures et séparateurs |
| Error | `error` | `#E53E3E` | Bordure d'un champ ou d'un bloc en erreur |
| Success | `success` | `#38A169` | Bordure ou icône de succès |

### Variantes dérivées

Elles n'existent que pour atteindre WCAG AA là où la couleur officielle ne suffit pas. Ne pas les employer pour autre chose.

| Jeton | Valeur | Usage réservé | Ratio réel |
|---|---|---|---|
| `primary-dark` | `#14613B` | Survol des boutons pleins, fond du pied de page | blanc dessus : **7,49:1** |
| `error-text` | `#C53030` | Texte d'erreur (`error` seul n'atteint que 4,13:1) | sur `surface` : **5,47:1** ; sur `background` : **5,22:1** ; sur `error-soft` : **4,79:1** |
| `success-text` | `#276749` | Texte de succès (`success` seul n'atteint que 3,25:1) | sur `surface` : **6,73:1** ; sur `background` : **6,42:1** ; sur `success-soft` : **6,01:1** |
| `field` | `#6B9A7F` | Contour des champs de saisie (`border` seul n'atteint que 1,50:1) | sur `surface` : **3,20:1** ; sur `background` : **3,06:1** |
| `primary-soft` | `#E8F3ED` | Fond d'information, survol des boutons clairs, attente | `primary` dessus : **4,70:1** ; `dark` dessus : **13,08:1** |
| `accent-soft` | `#FEF3DC` | Fond d'avertissement | `dark` dessus : **13,50:1** |
| `error-soft` | `#FDECEC` | Fond d'erreur | `error-text` dessus : **4,79:1** ; `dark` dessus : **13,02:1** |
| `success-soft` | `#E9F5EE` | Fond de succès | `success-text` dessus : **6,01:1** ; `dark` dessus : **13,28:1** |
| `silver` | `#BCCAC3` | Podium des planteurs seul : deuxième place (couronne, disque du rang) | `dark` dessus : **8,7:1** |
| `bronze` | `#C7864F` | Podium des planteurs seul : troisième place | `dark` dessus : **4,9:1** |

### Paires autorisées

Seuils WCAG 2.1 AA : 4,5:1 pour le texte, 3:1 pour les grands textes et les composants d'interface. Ratios calculés par [src/lib/utils/contrast.ts](../src/lib/utils/contrast.ts) et vérifiés par `tests/unit/design-tokens.test.ts`.

| Premier plan | Fond | Ratio | Seuil | Usage |
|---|---|---:|---:|---|
| `dark` | `background` | 14,18 | 4,5 | Texte principal sur la page |
| `dark` | `surface` | 14,87 | 4,5 | Texte principal sur une carte |
| `gray` | `background` | 7,18 | 4,5 | Texte secondaire sur la page |
| `gray` | `surface` | 7,53 | 4,5 | Texte secondaire sur une carte |
| `primary` | `background` | 5,10 | 4,5 | Lien sur la page |
| `primary` | `surface` | 5,35 | 4,5 | Lien sur une carte, bouton secondaire |
| `surface` | `primary` | 5,35 | 4,5 | Bouton principal |
| `surface` | `primary-dark` | 7,49 | 4,5 | Bouton principal au survol |
| `dark` | `accent` | 7,14 | 4,5 | Bouton « Sponsoriser un arbre » |
| `primary` | `primary-soft` | 4,70 | 4,5 | Bouton clair au survol, badge d'information, initiales d'avatar |
| `error-text` | `surface` | 5,47 | 4,5 | Bouton destructif, erreur sur une carte |
| `error-text` | `background` | 5,22 | 4,5 | Erreur sur la page |
| `error-text` | `error-soft` | 4,79 | 4,5 | Bouton destructif au survol, badge d'erreur |
| `success-text` | `surface` | 6,73 | 4,5 | Succès sur une carte |
| `success-text` | `background` | 6,42 | 4,5 | Succès sur la page |
| `success-text` | `success-soft` | 6,01 | 4,5 | Badge de succès |
| `dark` | `primary-soft` | 13,08 | 4,5 | Texte d'une alerte d'information |
| `dark` | `accent-soft` | 13,50 | 4,5 | Badge et alerte d'avertissement |
| `dark` | `error-soft` | 13,02 | 4,5 | Texte d'une alerte d'erreur |
| `dark` | `success-soft` | 13,28 | 4,5 | Texte d'une alerte de succès |
| `field` | `background` | 3,06 | 3 | Contour d'un champ de saisie, sur la page |
| `field` | `surface` | 3,20 | 3 | Contour d'un champ de saisie, sur une carte |
| `primary` | `background` | 5,10 | 3 | Anneau de focus sur la page |
| `primary` | `surface` | 5,35 | 3 | Anneau de focus sur une carte |
| `primary-light` | `background` | 3,23 | 3 | Icône ou accent sans texte |
| `primary-light` | `surface` | 3,39 | 3 | Icône ou accent sans texte |
| `error` | `background` | 3,94 | 3 | Bordure d'un champ en erreur |
| `error` | `surface` | 4,13 | 3 | Bordure d'un champ en erreur |
| `success` | `background` | 3,10 | 3 | Bordure ou icône de succès |
| `success` | `surface` | 3,25 | 3 | Bordure ou icône de succès |

Une nouvelle combinaison texte/fond s'ajoute d'abord à `color-pairs.ts`, où le test la mesure, puis seulement dans l'interface.

`border` sur `surface` ne fait que **1,50:1**. Elle convient aux séparateurs et aux cartes, mais ne suffit pas à signaler un champ : `Input`, `Select` et `Textarea` ont donc un contour `field`, à plus de 3:1 (voir D-044 dans [DECISIONS.md](DECISIONS.md)). Un champ garde dans tous les cas un libellé visible au-dessus de lui.

### Règles d'usage

- Texte principal en `dark`, texte secondaire en `gray`. **Jamais de gris plus clair pour un texte utile**, texte indicatif des champs compris.
- Boutons pleins : fond `primary`, texte blanc, survol `primary-dark`.
- `primary-light` ne porte jamais de texte et ne sert jamais de couleur de texte.
- `accent` est un fond, avec du texte `dark`. Jamais en couleur de texte sur fond clair.
- Liens en `primary`, **soulignés au repos**, avec un focus visible. Les entrées d'un menu (en-tête, menu mobile, barre du bas) font exception : elles ne sont pas soulignées.
- Erreur : bordure `error`, message en `error-text`, **toujours une icône et un texte**. Succès : de même, avec `success-text`. La couleur ne porte jamais seule une information.
- Bordures et séparateurs en `border`. Seule exception : le contour des champs de saisie, en `field`.
- Focus clavier : anneau de 3 px en `primary`, à 2 px de l'élément, sur tout élément interactif. Il est posé globalement ; ne pas le retirer. Sur un fond foncé, `data-on-dark` sur le conteneur le passe en blanc ; sur le pied de page, c'est la paire `surface` sur `primary-dark`, déjà mesurée.

## 2. Typographie

Poppins, auto-hébergée par `next/font` (sous-ensembles latin et latin-ext, `display: swap`), en 400, 500, 600 et 700 seulement.

| Classe | < 768 px | ≥ 768 px | ≥ 1024 px | Graisse | Interligne |
|---|---:|---:|---:|---:|---:|
| `text-h1` | 32 px | 48 px | 56 px | 700 | 1,2 |
| `text-h2` | 26 px | 32 px | 36 px | 600 | 1,25 |
| `text-h3` | 22 px | 24 px | 28 px | 600 | 1,3 |
| `text-body` | 16 px | 18 px | 18 px | 400 | 1,6 |
| `text-button` | 16 px | 16 px | 16 px | 600 | 1,5 |
| `text-caption` | 14 px | 14 px | 14 px | 400 | 1,5 |

- **Aucune autre taille n'est autorisée** : ni `text-[17px]`, ni `text-sm` ou `text-2xl`, ni `style={{ fontSize }}`. ESLint les refuse.
- La classe porte déjà la graisse, l'interligne et les variantes d'écran : ne pas écrire `md:text-h1`.
- `font-medium` (500) est réservé aux libellés de champ et aux mises en valeur courtes.
- Les tailles sont en `rem` : elles suivent le réglage de taille de texte du navigateur.
- Titres en `text-balance`, paragraphes en `text-pretty` et limités à 65 caractères par ligne. C'est posé globalement.
- Le niveau de titre se choisit pour la structure de la page (`h1`, `h2`, `h3`), la classe pour l'apparence.

## 3. Grille et espacements

- Grille de 4 px : les espacements sont ceux de l'échelle de Tailwind (`gap-2` = 8 px, `p-4` = 16 px, `p-6` = 24 px). Pas de demi-pas (`p-0.5`, `mt-1.5`) ni de valeur arbitraire.
- Conteneur de page : `container-page`, soit 1200 px au maximum, avec des marges latérales de 16 px (mobile), 24 px (tablette) et 32 px (desktop, ≥ 1024 px).
- Espacement vertical d'une section : `section-y`, soit 48 px (mobile et tablette) et 80 px (desktop, ≥ 1024 px).
- Propriétés logiques partout (`ms-`, `pe-`, `text-start`, `end-4`), pour que l'arabe fonctionne en RTL.

## 4. Rayons et ombres

| Classe | Valeur | Pour |
|---|---:|---|
| `rounded-sm` | 8 px | Petits éléments, étiquettes |
| `rounded-md` | 12 px | Boutons, champs |
| `rounded-lg` | 16 px | Cartes **et images** |
| `rounded-xl` | 24 px | Modales, grandes illustrations |
| `rounded-full` | cercle | Avatars, pastilles |

Il n'existe pas d'autre rayon ; les rayons arbitraires sont refusés par ESLint.

Deux ombres, toutes deux douces : `shadow-card` pour les cartes, `shadow-modal` pour les modales et les messages flottants.

## 5. Images

`MediaFrame` est **la seule façon d'afficher une image**. Les portraits passent par `Avatar`, et l'emblème du logo par `SiteLogo` (détouré, donc sans cadre : voir la section 10). ESLint refuse la balise `<img>` partout ailleurs, ainsi que l'import de `next/image`.

`MediaFrame` impose :

- débordement masqué, rayon de 16 px, bordure de 1 px en `border` ;
- un ratio fixe, `1/1`, `4/3` ou `16/9`, et `object-cover` ;
- `width` et `height` : les dimensions intrinsèques du fichier ;
- `loading="lazy"` et `decoding="async"`, sauf avec `priority`, réservé à l'image principale de la page ;
- un `srcset` dès que des déclinaisons sont passées dans `variants` (donner alors `sizes`) ;
- un fond `primary-soft` pendant le chargement ;
- un `alt` obligatoire : requis par le typage, et une valeur vide lève une erreur.

`Avatar` est un cercle au ratio 1/1, en 48, 64 ou 96 px. Sans photo, il affiche les initiales.

## 6. Composants

| Composant | Fichier | À savoir |
|---|---|---|
| `Button` | `button.tsx` | Variantes `primary`, `secondary`, `accent` (don), `ghost`, `destructive` ; tailles `md` (48 px) et `lg` (56 px) ; props `loading` et `icon`. Pour un lien : `className={buttonVariants()}`. `type="button"` par défaut. |
| `Input`, `Textarea`, `Select` | `input.tsx`, `textarea.tsx`, `select.tsx` | 48 px au minimum. `Select` est la liste native du navigateur. |
| `Label` | `label.tsx` | Libellé visible, au-dessus du champ. |
| `FormField` | `form-field.tsx` | React Hook Form : relie libellé, aide et erreur au champ (`aria-describedby`, `aria-invalid`), annonce l'erreur. |
| `Card` | `card.tsx` | Surface blanche, rayon 16, `shadow-card`. |
| `Badge` | `badge.tsx` | Statut : icône obligatoire + texte + couleur. |
| `Modal` | `modal.tsx` | Radix Dialog : piège à focus, Échap, retour du focus. `closeLabel` obligatoire. |
| `Toast` | `toast.tsx` | Contrôlé par `open`. Reste affiché jusqu'à sa fermeture. |
| `Alert` | `alert.tsx` | `info`, `success`, `warning`, `error`, chacune avec son icône. |
| `Skeleton`, `Spinner` | `skeleton.tsx`, `spinner.tsx` | Attente. `Spinner` exige un libellé pour les lecteurs d'écran. |
| `Avatar`, `MediaFrame` | `avatar.tsx`, `media-frame.tsx` | Voir la section 5. |
| `StepIndicator` | `step-indicator.tsx` | Étapes d'un parcours, avec pictogramme ; une étape terminée porte une coche. Au-delà de quatre étapes, `compact` : sur téléphone, pastilles de 40 px et libellés réservés aux lecteurs d'écran, avec le nom de l'étape en cours affiché dessous. |
| `EmptyState` | `empty-state.tsx` | Icône, titre, description, action. |
| `IconLabel` | `icon-label.tsx` | Pictogramme de 32 px au minimum et libellé court, pour les actions principales. À placer dans un bouton ou un lien. |
| `SpeakButton` | `speak-button.tsx` | Lit un texte avec une voix **installée sur l'appareil**, dans la langue de la page. Absent si aucune voix locale n'existe pour cette langue : rien n'est téléchargé. |

Les composants ne contiennent aucun texte : libellés et noms accessibles arrivent en props, depuis next-intl.

### Règles communes

- Zone tactile de 48 × 48 px au minimum pour tout ce qui se touche (les liens au fil d'un texte font exception).
- États survol, focus, appui, désactivé et chargement visibles. Le survol n'existe que sur les appareils qui savent survoler.
- Aucune information par la couleur seule.
- Icônes Lucide importées une à une : `import { Sprout } from "lucide-react"`.
- Les classes se combinent avec `cn()` ([src/lib/utils/cn.ts](../src/lib/utils/cn.ts)), qui connaît l'échelle typographique.

## 7. Exemples

### Taille de texte

```tsx
// ✅ Correct
<h2 className="text-h2">Nos plantations</h2>

// ❌ Incorrect : taille hors échelle
<h2 className="text-[30px] font-semibold md:text-4xl">Nos plantations</h2>
```

### Image

```tsx
// ✅ Correct
<MediaFrame src={photo.url} alt={t("photoAlt", { species })} ratio="4/3" width={800} height={600} />

// ❌ Incorrect : balise directe, sans cadre, sans dimensions
<img src={photo.url} className="rounded-2xl" />
```

### Erreur de formulaire

```tsx
// ✅ Correct : icône, texte, lien avec le champ
<FormField control={control} name="city" label={t("city")}>
  {(field, attributes) => <Input {...field} {...attributes} />}
</FormField>

// ❌ Incorrect : la couleur porte seule l'erreur, et rien ne la relie au champ
<Input className="border-error" />
<span className="text-error">{message}</span>
```

### Couleur d'accent

```tsx
// ✅ Correct : l'accent en fond, texte dark
<Button variant="accent" icon={Gift}>{t("donate")}</Button>

// ❌ Incorrect : l'accent en texte sur fond clair est illisible
<span className="text-accent">{t("donate")}</span>
```

### Action principale

```tsx
// ✅ Correct : pictogramme et mot
<button type="button" className={buttonVariants()}>
  <IconLabel icon={Sprout} label={t("plant")} />
</button>

// ❌ Incorrect : icône seule, de 16 px, sans nom accessible
<button type="button" className="p-1"><Sprout className="size-4" /></button>
```

## 8. Ce qui est vérifié automatiquement

| Règle | Contrôle |
|---|---|
| Couleurs officielles identiques au cahier des charges ; jetons CSS identiques à `color-pairs.ts` ; contraste de chaque paire | `tests/unit/design-tokens.test.ts` |
| Tailles de texte et rayons arbitraires, `<img>` directe, `next/image` | ESLint (`npm run lint`), et `tests/unit/design-lint.test.ts` qui teste ces règles |
| Comportement et accessibilité des composants | `tests/unit/ui/` |
| Aucune violation axe (WCAG 2.2 AA), échelle typographique, rayons, conteneur, zones de 48 px, anneau de focus | `tests/e2e/styleguide.spec.ts`, à 375, 768 et 1280 px |
| Aspect général | `tests/e2e/*.visual.spec.ts` (styleguide, accueil), captures comparées sous Linux, dans la CI |
| Habillage des pages : couleurs et poids des illustrations, texte jamais sur le paysage, pas de débordement à 320 px | `tests/unit/design-assets.test.ts`, `tests/unit/page-design.test.tsx`, `tests/e2e/page-design.spec.ts` |
| En-tête, pied de page et navigation : bouton de don toujours visible, pas de défilement horizontal, menu mobile, aucun lien mort, axe sur chaque page | `tests/e2e/base-pages.spec.ts`, `layout.spec.ts`, `mobile-menu.spec.ts`, `links.spec.ts`, à 375, 768 et 1280 px |

## 9. La page `/styleguide`

- Visible avec `npm run dev`. Dans un build de production, elle répond 404, sauf si `STYLEGUIDE_ENABLED=1` est défini **au moment du build**, ce que seuls les tests Playwright font.
- Elle n'est pas indexée (`noindex`), et ses textes sont en français, hors next-intl.
- Elle est « nue » : `data-site-bare` retire l'en-tête, le pied de page et la barre de navigation.
- Tout nouveau composant de `src/components/ui/` y est ajouté.

### Mettre à jour les captures de référence

Les références vivent dans `tests/e2e/__screenshots__/` et sont produites **sous Linux**, le rendu des polices différant d'un système à l'autre. Il en faut trois par fichier `*.visual.spec.ts`, une par taille d'écran.

1. Quand il en manque, la CI produit les manquantes, sans toucher aux autres, et les publie dans l'artefact « references-visuelles » de l'exécution.
2. Télécharger l'artefact, **regarder les nouvelles images**, puis les committer dans ce dossier.
3. Après un changement visuel voulu, supprimer dans la même branche les captures concernées : la CI les reproduit.

## 10. Habillage des pages publiques

Sobre au centre, luxuriant sur les bords : de l'air autour du contenu, la nature en haut et en bas de la page. Une nouvelle page publique reprend ces éléments plutôt que d'en inventer d'autres.

| Élément | Comment | Poids transféré |
|---|---|---:|
| Lumière douce et feuillage dans les deux coins du haut | classe `page-ambiance` sur l'élément qui englobe la page | 0,3 Ko |
| Paysage de Casamance : baobab, palmiers, collines, soleil levant | `<div aria-hidden className="scenery" />`, après le contenu | 1,1 Ko |
| Emblème du logo officiel | `<SiteLogo />` | 8 ou 13 Ko selon l'écran |
| Nom de la plateforme en deux tons, comme sur le logo | `<Wordmark />`, dans le titre | rien |
| Filet doré entre l'accroche et la phrase secondaire | `h-1 w-16 rounded-full bg-accent`, en `aria-hidden` | rien |
| Entrée discrète du contenu | `motion-safe:animate-rise` : rien ne bouge pour qui demande moins de mouvement | rien |

Règles :

- Un texte ne repose que sur `surface` ou `background`. Le paysage vient **après** le contenu, jamais derrière lui.
- Une illustration est un SVG dans les seules couleurs de la charte. Les variantes dérivées y sont permises, puisqu'elle ne porte aucun texte.
- Une illustration est décorative (fond CSS ou `aria-hidden`) : elle ne porte jamais seule une information.
- L'habillage ne coûte aucun JavaScript : ni bibliothèque d'animation, ni photo de décor.
- Une page de travail (formulaire, carte, espace personnel, administration) reste sobre : pas de paysage.

## 11. En-tête, pied de page et navigation

Ils viennent du layout racine : une page ne rend que son `<main id="contenu">`.

| Largeur | En-tête | Navigation | Langue |
|---|---|---|---|
| < 768 px | emblème, « Sponsoriser un arbre », menu hamburger | barre du bas, 5 entrées ; le reste dans le menu | menu et pied de page |
| 768 à 1023 px | emblème et nom, « Sponsoriser un arbre », menu hamburger | tout dans le menu | menu et pied de page |
| ≥ 1024 px | emblème et nom, langue, Connexion, Inscription, « Sponsoriser un arbre » | seconde ligne de l'en-tête | en-tête |

Règles :

- « Sponsoriser un arbre » est visible à toutes les tailles, sur toutes les pages, et n'entre jamais dans le menu hamburger.
- L'en-tête tient à **320 px**, personne connectée comprise (la cloche des nouvelles s'y ajoute) : sous 360 px, ses espaces et les marges du bouton se resserrent. Rien n'est retiré et les zones tactiles restent de 48 px (`tests/e2e/layout.spec.ts`).
- Une nouvelle entrée se déclare dans `src/constants/navigation.ts`, jamais dans un composant. Une entrée dont le module n'existe pas encore porte un indicateur de `src/constants/features.ts`.
- L'entrée active de la barre du bas se voit à la couleur **et** à la forme.
- Les coordonnées et les réseaux sociaux se lisent dans `src/constants/site.ts`. Un réseau sans adresse réelle ne s'affiche pas.
- Une page sans en-tête ni pied de page pose `data-site-bare` sur son conteneur.
