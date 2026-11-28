# Barre d'usage pour Claude Code

[English](README.md)

Un mod pour l'onglet Code de l'appli Claude. Au-dessus de la zone de saisie, il affiche tes limites 5 h et semaine sous forme de compteurs, avec ton rythme, l'heure de remise à zéro et une alerte si tu vas être à sec avant.

> Le code a été écrit par Claude (Claude Code). Les idées, les choix et les tests sont de moi. Je le partage pour ceux que ça intéresse.

![La barre au-dessus de la zone de saisie](docs/screenshot.png)

## Installer

Dans un terminal :

```
claude plugin marketplace add Lilian-Clabecq/claude-usage-bar
claude plugin install barre-usage@claude-usage-bar
```

La barre apparaît dès ton prochain message, même dans une conversation déjà ouverte.

Mettre à jour :

```
claude plugin marketplace update claude-usage-bar
claude plugin update barre-usage@claude-usage-bar
```

## Ce qu'il affiche

- **5h** et **Week** : le pourcentage utilisé, et une jauge où le temps écoulé est hachuré jusqu'à un trait (là où tu serais à rythme régulier).
- Une couleur qui passe du vert au rouge selon ton avance sur le trait.
- À droite, l'heure de remise à zéro, puis « dans 5 j 19 h », ou « à sec Dim. 3h » si à ce rythme tu atteins la limite avant.
- Au survol : ton rythme et l'heure du dernier relevé.

## En images

**Sous le rythme** : tout va bien, en vert.

![Sous le rythme](docs/under-pace.png)

**Pile sur le rythme** : en jaune.

![Pile sur le rythme](docs/on-pace.png)

**Au-dessus du rythme** : orange puis rouge, la part en trop est rayée et l'heure où tu seras à sec s'affiche.

![Au-dessus du rythme](docs/over-pace.png)

**Limite atteinte** : rouge jusqu'à la remise à zéro.

![Limite atteinte](docs/limit-reached.png)

**Chiffres pas à jour** (hors ligne) : grisés, avec leur âge.

![Chiffres pas à jour](docs/stale.png)

**En thème clair** :

![Sous le rythme, thème clair](docs/under-pace-light.png)
![Pile sur le rythme, thème clair](docs/on-pace-light.png)
![Au-dessus du rythme, thème clair](docs/over-pace-light.png)
![Limite atteinte, thème clair](docs/limit-reached-light.png)
![Chiffres pas à jour, thème clair](docs/stale-light.png)

**En anglais puis en français**, avec les mêmes chiffres :

![La barre en anglais](docs/language-en.png)
![La barre en français](docs/language-fr.png)

## Bon à savoir

- Les textes sont en français si Windows est en français, en anglais sinon. La barre utilise la police Bahnschrift de Windows.
- La barre n'apparaît qu'après le premier message d'une conversation : l'appli ne la dessine pas avant.
- Hors ligne, elle garde le dernier chiffre, grisé au-delà de 3 min.

## Ce qui sort de ton PC

Le mod lit tes chiffres d'usage sur `https://api.anthropic.com/api/oauth/usage`, par la connexion de Claude Code (le mod ne voit jamais ton jeton). C'est l'adresse que j'ai trouvée, mais Anthropic pourrait la changer un jour ou la supprimer. Sa limite de requêtes est stricte et partagée avec Claude Code, donc le mod la lit au plus une fois toutes les 50 s pour toutes les conversations, et s'arrête 5 min s'il est refusé. Ne baisse pas ce délai.

## Licence

MIT
