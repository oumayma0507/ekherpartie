# Rapport d'Incident — ENOSPC : Plus d'espace disque disponible
**Projet :** `partie_finale` (Next.js + Payload CMS + MongoDB)
**Sévérité :** CRITIQUE
**Date d'analyse :** 2026-04-09
**Destinataire :** Développeur Junior
**Contexte d'exécution :** `npm run dev` directement sur Windows 11 — **sans Docker**
**Stack :** Next.js 16.2.2 · Payload CMS 3.82.1 · MongoDB 8.0 (WiredTiger, installation locale) · pnpm

---

## Comment lire ce rapport

Chaque problème est présenté selon ce format :

```
🔴 PROBLÈME N° X — Titre du problème
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Score de criticité : X/10

📖 Explication simple (pour un junior)
⚠️  Effet sur l'application et la scalabilité
🔧 Correction(s) avec le code
```

**Échelle de criticité :**

| Score | Niveau | Signification |
|-------|--------|---------------|
| 9–10 | 🔴 CRITIQUE | Cause directe de l'incident, à corriger immédiatement |
| 7–8  | 🟠 ÉLEVÉ    | Causera un prochain incident si non corrigé |
| 4–6  | 🟡 MOYEN    | Dégrade les performances et la stabilité |
| 1–3  | 🔵 FAIBLE   | Bonne pratique, à adresser quand possible |

---

## Données Disque Mesurées (réelles, au moment de l'analyse)

Avant d'aller dans les détails, voici exactement ce qui occupait le disque C: de ta machine :

```
C:\Users\msi\AppData\Local\pnpm\store\v10\      →  4,3  Go  ← DOMINANT
C:\Users\msi\Desktop\partie_finale\node_modules →  845  Mo
C:\Program Files\MongoDB\Server\8.0\data\       →  455  Mo total
  ├── diagnostic.data\                          →  255  Mo  ← écrit chaque seconde
  ├── journal\                                  →  201  Mo  ← journal d'écriture
  └── *.wt (les vraies données)                →  ~250 Ko  ← toutes tes données
C:\Program Files\MongoDB\Server\8.0\log\
  └── mongod.log                               →   41  Mo  ← SANS rotation ← déclencheur
C:\Users\msi\Desktop\partie_finale\.next\      →  334  Mo total
  └── dev\cache\turbopack\52faae3d\            →  232  Mo  ← grossit chaque session
C:\Users\msi\AppData\Local\Temp                →   99  Mo
─────────────────────────────────────────────────────────
TOTAL IDENTIFIÉ                                →  ~6,1 Go
```

> **Observation clé :** Les vraies données de ton application (tes documents MongoDB) = **250 Ko**.
> Tout le reste, soit **6,1 Go**, c'est de l'infrastructure, des caches, des logs.
> Le disque n'a pas été rempli par tes données — il a été rempli par les outils qui les gèrent.

---

## Table des Matières

**Problèmes CRITIQUES (🔴 Score 9–10)**
- [Problème 1 — `mongod.log` sans rotation](#problème-1--mongodlog-sans-rotation-de-logs)
- [Problème 2 — Mauvais identifiant de modèle Groq](#problème-2--mauvais-identifiant-de-modèle-groq)
- [Problème 3 — Uploads de médias sans limite de taille](#problème-3--uploads-de-médias-sans-limite-de-taille)

**Problèmes ÉLEVÉS (🟠 Score 7–8)**
- [Problème 4 — MongoDB `diagnostic.data` : écriture chaque seconde](#problème-4--mongodb-diagnosticdata--écriture-chaque-seconde)
- [Problème 5 — Cache Turbopack `.next/` non borné](#problème-5--cache-turbopack-next-non-borné)
- [Problème 6 — Store pnpm global de 4,3 Go](#problème-6--store-pnpm-global-de-43-go)
- [Problème 7 — Collection `messages` sans TTL ni limite de taille](#problème-7--collection-messages-sans-ttl-ni-limite-de-taille)
- [Problème 8 — `getPayload()` appelé à chaque requête](#problème-8--getpayload-appelé-à-chaque-requête)
- [Problème 9 — CORS ouvert sur toutes les routes API](#problème-9--cors-ouvert-sur-toutes-les-routes-api)
- [Problème 10 — Accès public aux médias sans authentification](#problème-10--accès-public-aux-médias-sans-authentification)

**Problèmes MOYENS (🟡 Score 4–6)**
- [Problème 11 — Stream de réponse Groq non fermé en cas d'erreur](#problème-11--stream-de-réponse-groq-non-fermé-en-cas-derreur)
- [Problème 12 — Pas de gestionnaire SIGTERM](#problème-12--pas-de-gestionnaire-sigterm)
- [Problème 13 — Requête `messages` sans index MongoDB](#problème-13--requête-messages-sans-index-mongodb)
- [Problème 14 — Sessions jamais fermées](#problème-14--sessions-jamais-fermées)

**Problèmes FAIBLES (🔵 Score 1–3)**
- [Problème 15 — `console.error()` non structuré](#problème-15--consoleerror-non-structuré)
- [Problème 16 — `--no-deprecation` masque les avertissements Node.js](#problème-16----no-deprecation-masque-les-avertissements-nodejs)

**[Plan de correction priorisé](#plan-de-correction-priorisé)**

---

---

# PROBLÈMES CRITIQUES 🔴

---

## Problème 1 — `mongod.log` sans rotation de logs

**Fichier concerné :** `C:\Program Files\MongoDB\Server\8.0\log\mongod.log`
**Taille mesurée :** 41 Mo (et c'est APRÈS l'incident — il était plus grand avant)
**Score de criticité : 🔴 10/10**

---

### 📖 Explication simple (pour un junior)

Imagine un journal papier dans lequel MongoDB écrit **chaque action** qu'il fait :
- "J'ai reçu une connexion"
- "J'ai exécuté cette requête"
- "J'ai sauvegardé un document"
- "J'ai fait une vérification interne"

Le problème, c'est que ce journal n'a **qu'un seul cahier** et que ce cahier **n'a pas de nombre de pages maximum**. MongoDB continue d'écrire à la fin, indéfiniment.

Quand tu fais `npm run dev` et que ton application tourne pendant des heures, MongoDB peut écrire des **centaines de milliers de lignes** dans ce fichier. Sans qu'on lui dise jamais "stop, recommence un nouveau fichier".

Résultat : `mongod.log` grossit jusqu'à remplir le disque.

C'est exactement là que s'est produit le message **"cannot write more logs"** — MongoDB a essayé d'écrire la prochaine ligne dans son journal, le disque était plein à 100%, et Windows a répondu `ENOSPC` (No Space Left On Device).

---

### ⚠️ Effet sur l'application et la scalabilité

**Immédiat :**
- Quand le log ne peut plus écrire → MongoDB panique et arrête d'accepter les écritures
- Payload CMS ne peut plus créer de documents → toutes tes API retournent des erreurs 500
- Next.js ne peut plus écrire dans `.next/cache/` → l'application s'effondre

**À l'échelle (scalabilité) :**
- Sur un serveur de production avec des centaines d'utilisateurs, ce fichier grossit **10x plus vite**
- Sans rotation, tu dois manuellement vider le log (ce qui veut dire surveiller le disque 24h/24)
- Impossible de déployer de façon fiable sans cette configuration

**Pourquoi c'est particulièrement grave ici :**
Chaque appel API de ton application génère plusieurs lignes dans `mongod.log` :

```
// POST /api/coaching/smart-reply → génère ~6 lignes dans mongod.log
{"t":"...","s":"I","c":"NETWORK","msg":"client metadata","attr":{"...connexion..."}}
{"t":"...","s":"I","c":"QUERY","msg":"Planificateur de requête","attr":{"...find..."}}
{"t":"...","s":"I","c":"WRITE","msg":"Insertion","attr":{"collection":"messages",...}}
{"t":"...","s":"I","c":"QUERY","msg":"Requête lente","attr":{"durationMillis":234}}
// ... etc.
```

---

### 🔧 Correction

**Étape 1 — Libérer de l'espace immédiatement** (PowerShell en administrateur) :

```powershell
# Arrêter MongoDB temporairement
Stop-Service -Name MongoDB

# Vider le log (le fichier reste, il est juste vidé)
Clear-Content "C:\Program Files\MongoDB\Server\8.0\log\mongod.log"

# Redémarrer MongoDB
Start-Service -Name MongoDB
```

**Étape 2 — Configurer la rotation dans MongoDB**

Trouve ou crée le fichier de configuration MongoDB :
`C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg`

```yaml
# mongod.cfg — Configuration MongoDB avec rotation des logs
systemLog:
  destination: file
  path: "C:\\Program Files\\MongoDB\\Server\\8.0\\log\\mongod.log"
  logAppend: true
  logRotate: reopen        # Permet la rotation sans redémarrer MongoDB

  # IMPORTANT : réduis la verbosité — tu n'as pas besoin de chaque requête dans les logs
  verbosity: 0             # Niveau 0 = uniquement les avertissements et erreurs
  component:
    query:
      verbosity: -1        # Désactive complètement les logs de requêtes
    write:
      verbosity: -1        # Désactive les logs d'écriture
    network:
      verbosity: -1        # Désactive les logs réseau

storage:
  dbPath: "C:\\Program Files\\MongoDB\\Server\\8.0\\data"

operationProfiling:
  slowOpThresholdMs: 2000  # Log uniquement les requêtes > 2 secondes (pas toutes)
  mode: slowOp
```

**Étape 3 — Automatiser la rotation (tâche planifiée Windows)**

Crée un fichier `rotate-mongo-logs.ps1` sur ton bureau :

```powershell
# rotate-mongo-logs.ps1
# Lance MongoDB pour faire pivoter son log
$mongosh = "C:\Program Files\MongoDB\Server\8.0\bin\mongosh.exe"
& $mongosh --quiet --eval "db.adminCommand({logRotate:1})" admin

# Garde uniquement les 5 derniers fichiers de log (supprime les plus anciens)
Get-ChildItem "C:\Program Files\MongoDB\Server\8.0\log\" -Filter "mongod.log.*" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 5 |
  Remove-Item -Force

Write-Host "Rotation des logs MongoDB effectuée : $(Get-Date)"
```

Configure une tâche planifiée pour l'exécuter chaque jour.

---

## Problème 2 — Mauvais identifiant de modèle Groq

**Fichier :** [src/app/api/coaching/smart-reply/route.ts](src/app/api/coaching/smart-reply/route.ts)
**Ligne :** 43
**Score de criticité : 🔴 9/10**

---

### 📖 Explication simple (pour un junior)

Quand tu commandes une pizza par téléphone, tu dois dire exactement le nom du produit au menu. Si tu demandes une "Margherita Super Spéciale", mais que ce produit n'existe pas au menu, la pizzeria te répond "désolé, on ne connaît pas ce produit".

Ici, ton application demande à l'API Groq d'utiliser un modèle d'IA appelé :

```typescript
// src/app/api/coaching/smart-reply/route.ts — ligne 43
model: 'openai/gpt-oss-20b',   // ← Ce modèle n'existe PAS chez Groq
```

`openai/gpt-oss-20b` n'est pas un identifiant valide sur la plateforme Groq. Résultat : **chaque fois qu'un utilisateur envoie un message à l'IA**, Groq répond avec une erreur 400 ou 404, et ton application :
1. Tombe dans le bloc `if (!groqResponse.ok)` → ligne 61
2. Appelle `console.error('Erreur Groq:', groqData)` → ligne 62 — en loggant **tout le corps de la réponse d'erreur**
3. Retourne une erreur 500 à l'utilisateur

**Le smart coach ne fonctionne jamais.** Pas une fois. Et à chaque tentative, il génère des logs d'erreur en masse.

---

### ⚠️ Effet sur l'application et la scalabilité

**Immédiat :**
- La fonctionnalité principale de l'application (le smart coach IA) **ne fonctionne pas du tout**
- Chaque requête `/api/coaching/smart-reply` est un échec garanti
- Chaque échec logge un gros objet JSON (la réponse d'erreur Groq) → stdout

**À l'échelle :**
- 100 utilisateurs × 10 messages IA = 1000 requêtes → 1000 erreurs → 1000 gros logs
- Les erreurs Groq contiennent des métadonnées détaillées, parfois plusieurs Ko par erreur
- Chaque requête rate aussi consomme inutilement du temps CPU et de la mémoire (connexion HTTP ouverte vers Groq, parsing JSON de la réponse d'erreur)
- Le quota API de Groq est gaspillé sur des requêtes vouées à l'échec

---

### 🔧 Correction

**Fichier :** [src/app/api/coaching/smart-reply/route.ts:43](src/app/api/coaching/smart-reply/route.ts#L43)

```typescript
// AVANT (ne fonctionne pas — modèle inexistant chez Groq) :
model: 'openai/gpt-oss-20b',

// APRÈS — Choisis l'un des modèles Groq valides :
model: 'llama-3.3-70b-versatile',    // ✅ Meilleure qualité, recommandé pour un coach
// ou
model: 'llama3-8b-8192',             // ✅ Plus rapide et moins coûteux
// ou
model: 'mixtral-8x7b-32768',         // ✅ Bon équilibre qualité/vitesse
```

**Aussi : améliore la gestion d'erreur sur la même route**

```typescript
// src/app/api/coaching/smart-reply/route.ts — version corrigée (lignes 36–68)

const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
  },
  body: JSON.stringify({
    model: 'llama-3.3-70b-versatile',   // ← corrigé
    temperature: 0.7,
    messages: [
      { role: 'system', content: '...' },
      { role: 'user', content },
    ],
  }),
})

if (!groqResponse.ok) {
  // Ne logge PAS tout l'objet groqData — juste le code d'erreur et le message
  const errorText = await groqResponse.text()
  console.error(`Erreur Groq [${groqResponse.status}]: ${errorText.slice(0, 200)}`)
  return Response.json(
    { error: 'Le service IA est temporairement indisponible.' },
    { status: 503, headers: corsHeaders },
  )
}

const groqData = await groqResponse.json()
```

---

## Problème 3 — Uploads de médias sans limite de taille

**Fichier :** [src/collections/Media.ts](src/collections/Media.ts)
**Lignes :** 5–15
**Score de criticité : 🔴 9/10**

---

### 📖 Explication simple (pour un junior)

Imagine que tu as une boîte aux lettres dans ton couloir (le dossier `media/` sur ton disque). Tu laisses ta porte d'entrée ouverte et tu poses une pancarte : **"Tout le monde peut déposer ce qu'il veut, sans limite de taille"**.

N'importe qui sur internet peut envoyer un fichier de 10 Go, ou 100 fichiers de 1 Go, et ils seront tous stockés sur ton disque C: sans aucun contrôle.

C'est exactement ce que dit ton code actuel :

```typescript
// src/collections/Media.ts — lignes 3–16
export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read: () => true,    // ← N'importe qui peut lire TOUS les fichiers
  },
  fields: [
    { name: 'alt', type: 'text', required: true },
  ],
  upload: true,    // ← Upload activé, SANS limite de taille, SANS filtre de type de fichier
}
```

`upload: true` avec aucune option = accepte tout, n'importe quelle taille, n'importe quel type de fichier.

---

### ⚠️ Effet sur l'application et la scalabilité

**Sécurité :**
- Un attaquant peut uploader des fichiers `.exe`, `.sh`, `.php` ou tout autre fichier malveillant
- `read: () => true` signifie que ces fichiers sont publiquement accessibles à tous

**Disque :**
- Un seul utilisateur malveillant peut uploader 10 Go → disque plein → ENOSPC à nouveau
- En production avec plusieurs utilisateurs, le dossier média peut exploser en quelques heures

**Scalabilité :**
- Sans CDN ni stockage externe (S3, Cloudflare R2), chaque fichier uploadé est stocké localement
- Chaque fichier uploadé passe aussi par `sharp` pour le redimensionnement → fichiers temporaires dans `%TEMP%`
- Plus d'utilisateurs = plus d'uploads = disque plein plus vite

---

### 🔧 Correction

**Fichier :** [src/collections/Media.ts](src/collections/Media.ts)

```typescript
import type { CollectionConfig } from 'payload'

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    // Lecture : uniquement les utilisateurs connectés
    read: ({ req }) => !!req.user,
    // Création : uniquement les utilisateurs connectés
    create: ({ req }) => !!req.user,
    // Mise à jour et suppression : uniquement les admins
    update: ({ req }) => req.user?.role === 'admin',
    delete: ({ req }) => req.user?.role === 'admin',
  },
  upload: {
    staticDir: 'media',           // Dossier de stockage
    mimeTypes: [                  // Types de fichiers autorisés uniquement
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',          // Si tu veux aussi les PDFs
    ],
    // Limite de taille : 5 Mo maximum par fichier
    // À configurer via la validation Payload ou un middleware Next.js
    imageSizes: [
      {
        name: 'thumbnail',
        width: 300,
        height: 300,
        position: 'centre',
      },
      {
        name: 'card',
        width: 800,
        height: 600,
        position: 'centre',
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
      label: 'Texte alternatif',
    },
  ],
}
```

**Pour limiter la taille des fichiers via Next.js**, dans [next.config.ts](next.config.ts) :

```typescript
const nextConfig: NextConfig = {
  // Limite la taille des corps de requêtes (uploads inclus)
  experimental: {
    serverActions: {
      bodySizeLimit: '5mb',    // Maximum 5 Mo par upload
    },
  },
}
```

---

---

# PROBLÈMES ÉLEVÉS 🟠

---

## Problème 4 — MongoDB `diagnostic.data` : écriture chaque seconde

**Emplacement :** `C:\Program Files\MongoDB\Server\8.0\data\diagnostic.data\`
**Taille mesurée :** 255 Mo
**Score de criticité : 🟠 8/10**

---

### 📖 Explication simple (pour un junior)

MongoDB a un système de surveillance interne appelé **FTDC** (Full Time Diagnostic Data Capture). C'est comme un médecin qui prend la tension de MongoDB **toutes les secondes** et note les résultats dans un carnet.

Ce carnet est automatiquement divisé en fichiers et normalement limité à 200 Mo au total. Mais sur ta machine, le dossier `diagnostic.data/` fait déjà **255 Mo** — au-dessus de la limite théorique. Cela veut dire que le nettoyage automatique n'a pas fonctionné correctement, ou que MongoDB a eu des difficultés à faire le ménage.

En plus, c'est une écriture **continue** : même quand personne n'utilise l'application, MongoDB écrit dans `diagnostic.data/` toutes les secondes. Ton disque est constamment sollicité en arrière-plan.

---

### ⚠️ Effet sur l'application et la scalabilité

**Disque :**
- Écriture constante de ~1 Mo/minute même sans activité utilisateur
- Si le nettoyage automatique rate (comme ici), le dossier peut dépasser 200 Mo
- Sur un disque SSD, les écritures constantes accélèrent l'usure

**Performance :**
- Ces écritures continues se battent pour les I/O disque avec tes requêtes applicatives
- Sur un disque HDD, cela peut créer de la latence sur les vraies requêtes MongoDB

---

### 🔧 Correction

**Option 1 — Réduire la fréquence de collecte** dans `mongod.cfg` :

```yaml
# mongod.cfg
setParameter:
  # Intervalle de collecte FTDC : toutes les 30s au lieu de 1s (en développement)
  diagnosticDataCollectionPeriodMillis: 30000

  # Limite de taille du dossier diagnostic.data : 100 Mo au lieu de 200 Mo
  diagnosticDataCollectionDirectorySizeMB: 100
```

**Option 2 — Désactiver FTDC complètement en développement** (tu n'as pas besoin de métriques de prod en dev) :

```yaml
# mongod.cfg
setParameter:
  enableDiagnosticDataCollection: false    # Désactive complètement FTDC
```

**Nettoyage immédiat :**

```powershell
# Arrêter MongoDB, vider le dossier, redémarrer
Stop-Service -Name MongoDB
Remove-Item "C:\Program Files\MongoDB\Server\8.0\data\diagnostic.data\*" -Force
Start-Service -Name MongoDB
```

---

## Problème 5 — Cache Turbopack `.next/` non borné

**Emplacement :** `C:\Users\msi\Desktop\partie_finale\.next\dev\cache\turbopack\`
**Taille mesurée :** 232 Mo (et grossit à chaque session `npm run dev`)
**Score de criticité : 🟠 8/10**

---

### 📖 Explication simple (pour un junior)

Turbopack (le bundler de Next.js) garde en mémoire sur le disque tout ce qu'il a compilé, pour aller plus vite au prochain démarrage. C'est utile ! Mais le problème, c'est qu'il **n'efface jamais les anciens fichiers de cache**.

C'est comme si tu faisais des brouillons pour un devoir : tu en fais un nouveau chaque jour, mais tu ne jettes jamais les anciens. Au bout de 6 mois, ta chambre est pleine de brouillons.

Les fichiers `.sst` que tu vois dans `.next/dev/cache/turbopack/52faae3d/` (il y en a plus de 100 visibles, et probablement beaucoup plus) sont des fichiers de cache au format **LevelDB** (une base de données clé-valeur). Turbopack en écrit de nouveaux à chaque session, sans supprimer les anciens de façon agressive.

Nota : ton `package.json` dit `next dev --webpack`, mais le cache sur le disque est au format **Turbopack**. Cela veut dire que Next.js 16 a ignoré le flag `--webpack` et a utilisé Turbopack quand même.

---

### ⚠️ Effet sur l'application et la scalabilité

**Disque :**
- 232 Mo après quelques sessions → potentiellement 1–2 Go après des semaines
- Le dossier `.next/` complet fait 334 Mo et est intégralement sur le disque local (C:)

**Temps de démarrage :**
- Paradoxalement, un cache trop grand peut **ralentir** le démarrage de Turbopack car il doit parcourir plus de fichiers pour trouver les entrées valides

---

### 🔧 Correction

**Étape 1 — Nettoyage immédiat** (à faire maintenant, libère 334 Mo) :

```powershell
# Dans PowerShell, dans le dossier du projet
Remove-Item -Recurse -Force "C:\Users\msi\Desktop\partie_finale\.next"
```

**Étape 2 — Ajouter des scripts de nettoyage dans `package.json`**

```json
// package.json
{
  "scripts": {
    "dev": "cross-env NODE_OPTIONS=--no-deprecation next dev",
    "dev:clean": "rimraf .next && cross-env NODE_OPTIONS=--no-deprecation next dev",
    "clean": "rimraf .next",
    "build": "cross-env NODE_OPTIONS=--no-deprecation next build"
  }
}
```

**Étape 3 — Ajouter `.next/` dans `.gitignore`** (si pas déjà fait) :

```gitignore
# .gitignore
.next/
node_modules/
```

**Bonne pratique :** Utilise `npm run dev:clean` au lieu de `npm run dev` quand tu as des comportements étranges. Le cache Turbopack se reconstruira proprement.

---

## Problème 6 — Store pnpm global de 4,3 Go

**Emplacement :** `C:\Users\msi\AppData\Local\pnpm\store\v10\files`
**Taille mesurée :** 4,3 Go
**Score de criticité : 🟠 7/10**

---

### 📖 Explication simple (pour un junior)

pnpm est intelligent : au lieu de télécharger la même bibliothèque 10 fois pour 10 projets différents, il la stocke **une seule fois** dans un endroit central (le "store"), puis crée des liens depuis chaque projet vers cet endroit central.

Le problème : ce store grandit à chaque `pnpm install`, et **n'est jamais nettoyé automatiquement**. Les anciennes versions de bibliothèques restent dans le store même si aucun projet ne les utilise plus.

Résultat : 4,3 Go de packages sur ton disque C: qui s'accumulent depuis des mois.

---

### ⚠️ Effet sur l'application et la scalabilité

**Disque :**
- 4,3 Go est le **plus gros consommateur de disque** identifié sur ta machine
- Chaque `pnpm install` (y compris les mises à jour) ajoute de nouveaux fichiers sans en supprimer

**Développement :**
- Sur un disque C: limité (ex: 256 Go SSD), le store peut devenir un problème récurrent
- Sur un PC de développeur avec plusieurs projets, 10–15 Go est courant après 1 an

---

### 🔧 Correction

**Étape 1 — Nettoyage des packages orphelins** (libère 1–2 Go probablement) :

```powershell
# Supprime les packages dans le store qui ne sont liés à aucun projet actif
pnpm store prune
```

**Étape 2 — Déplacer le store vers un disque plus grand** (si tu as un disque D:) :

```powershell
# Configurer pnpm pour utiliser D: pour son store
pnpm config set store-dir D:\.pnpm-store

# La prochaine fois que tu fais pnpm install, le store se reconstruit sur D:
# Tu peux ensuite supprimer l'ancien store sur C:
Remove-Item -Recurse -Force "C:\Users\msi\AppData\Local\pnpm\store\v10"
```

**Étape 3 — Ajouter le nettoyage à ta routine** :

```powershell
# À faire une fois par mois
pnpm store prune
```

---

## Problème 7 — Collection `messages` sans TTL ni limite de taille

**Fichier :** [src/collections/Messages.ts](src/collections/Messages.ts)
**Lignes :** 43–58
**Score de criticité : 🟠 8/10**

---

### 📖 Explication simple (pour un junior)

Ta collection `messages` dans MongoDB conserve **absolument tous les messages** de toutes les conversations de coaching, **pour toujours**, sans jamais les supprimer.

De plus, les champs `content` et `transcript` sont de type `textarea` sans limite de longueur. Un utilisateur pourrait coller un texte de 100 000 caractères dans un message, et MongoDB le sauvegarderait en entier.

Multiplie ça par des milliers d'utilisateurs sur des années → la collection grossit indéfiniment.

Regardons le code :

```typescript
// src/collections/Messages.ts — lignes 43–58
{
  name: 'content',
  type: 'textarea',
  required: true,
  // ← Pas de maxLength ! Un message peut avoir 1 million de caractères
  label: 'Contenu',
},
{
  name: 'transcript',
  type: 'textarea',
  // ← Même problème pour les transcriptions audio
  label: 'Transcription',
},
```

---

### ⚠️ Effet sur l'application et la scalabilité

**Disque :**
- Chaque échange AI = 2 documents MongoDB (le message étudiant + la réponse IA)
- Sans TTL : dans 2 ans, tu as des millions de messages qui ne servent plus à personne
- Les fichiers `.wt` de MongoDB pour la collection `messages` grossissent sans limite

**Performance :**
- Les requêtes sur cette collection deviennent de plus en plus lentes (voir Problème 13)
- MongoDB doit garder plus de données en mémoire (cache WiredTiger)

**Légal/RGPD :**
- Conserver indéfiniment des conversations de coaching d'étudiants pose des questions de conformité RGPD

---

### 🔧 Correction

**Étape 1 — Ajouter des limites de longueur** dans [src/collections/Messages.ts](src/collections/Messages.ts) :

```typescript
// src/collections/Messages.ts — version corrigée
import type { CollectionConfig } from 'payload'

export const Messages: CollectionConfig = {
  slug: 'messages',
  admin: {
    useAsTitle: 'content',
  },
  fields: [
    {
      name: 'session',
      type: 'relationship',
      relationTo: 'coaching-sessions',
      required: true,
      label: 'Session',
    },
    {
      name: 'senderType',
      type: 'select',
      required: true,
      options: [
        { label: 'Étudiant', value: 'student' },
        { label: 'Coach',    value: 'coach' },
        { label: 'IA',       value: 'ai' },
      ],
      label: 'Type expéditeur',
    },
    {
      name: 'senderUser',
      type: 'relationship',
      relationTo: 'users',
      required: false,
      label: 'Utilisateur expéditeur',
    },
    {
      name: 'content',
      type: 'textarea',
      required: true,
      maxLength: 10000,     // ← Maximum 10 000 caractères par message
      label: 'Contenu',
    },
    {
      name: 'audioUrl',
      type: 'text',
      label: 'URL audio',
    },
    {
      name: 'transcript',
      type: 'textarea',
      maxLength: 50000,     // ← Les transcriptions audio peuvent être plus longues
      label: 'Transcription',
    },
    {
      name: 'createdAt',
      type: 'date',
      required: true,
      defaultValue: () => new Date().toISOString(),
      label: 'Date de création',
    },
  ],
}
```

**Étape 2 — Créer un index TTL dans MongoDB** (suppression automatique après 90 jours) :

Crée un fichier `scripts/create-indexes.js` :

```javascript
// scripts/create-indexes.js
// Exécute avec : mongosh < scripts/create-indexes.js

use('partie_finale');   // Remplace par ton nom de base de données

// Index TTL : supprime automatiquement les messages de plus de 90 jours
db.messages.createIndex(
  { createdAt: 1 },
  {
    expireAfterSeconds: 90 * 24 * 3600,   // 90 jours
    name: 'messages_auto_delete_90j'
  }
);

// Index de performance pour la requête la plus courante (voir Problème 13)
db.messages.createIndex(
  { session: 1, createdAt: 1 },
  { name: 'messages_session_date_idx' }
);

print('Index créés avec succès.');
```

```powershell
# Exécuter le script
mongosh "mongodb://127.0.0.1/partie_finale" scripts/create-indexes.js
```

---

## Problème 8 — `getPayload()` appelé à chaque requête

**Fichiers :** Toutes les routes API :
- [start-session/route.ts:36](src/app/api/coaching/start-session/route.ts#L36)
- [send-message/route.ts:33](src/app/api/coaching/send-message/route.ts#L33)
- [save-note/route.ts:29](src/app/api/coaching/save-note/route.ts#L29)
- [smart-reply/route.ts:74](src/app/api/coaching/smart-reply/route.ts#L74)
- [messages/route.ts:34](src/app/api/coaching/session/[sessionId]/messages/route.ts#L34)

**Score de criticité : 🟠 7/10**

---

### 📖 Explication simple (pour un junior)

`getPayload({ config })` est censé être un **singleton** — c'est-à-dire qu'il crée une connexion à MongoDB **une seule fois** et la réutilise pour toutes les requêtes suivantes.

Le problème : en mode développement (`npm run dev`), Next.js recharge les modules très souvent (HMR - Hot Module Replacement). Quand un module est rechargé, l'ancienne instance de Payload peut être détruite par le garbage collector de Node.js, **sans fermer proprement la connexion MongoDB**.

Quand la prochaine requête arrive, `getPayload()` crée une **nouvelle** connexion. L'ancienne est toujours ouverte du côté MongoDB (elle reste "fantôme" pendant ~10 minutes).

Avec beaucoup de rechargements HMR pendant une session de développement, tu peux te retrouver avec des dizaines de connexions fantômes ouvertes vers MongoDB.

```typescript
// Ce pattern est dans les 5 routes — exemple dans start-session/route.ts:36
export async function POST(req: Request) {
  try {
    const body = await req.json()
    // ...
    const payload = await getPayload({ config })   // ← Potentiellement une nouvelle connexion à chaque HMR
    const createdSession = await payload.create({ ... })
```

---

### ⚠️ Effet sur l'application et la scalabilité

**Mémoire :**
- Chaque connexion Mongoose = un pool de 5 sockets TCP + buffers associés
- 10 rechargements HMR × 5 connexions = 50 connexions ouvertes en même temps
- MongoDB a une limite de connexions simultanées (par défaut ~1 million, mais chaque connexion consomme ~1 Mo de RAM côté serveur)

**Stabilité :**
- MongoDB peut refuser de nouvelles connexions si trop d'anciennes sont encore "en vie"
- En production, les rollbacks de déploiement peuvent laisser des connexions fantômes de l'ancienne version

---

### 🔧 Correction

**Limite la taille du pool de connexions** dans [src/payload.config.ts:31](src/payload.config.ts#L31) :

```typescript
// src/payload.config.ts
db: mongooseAdapter({
  url: process.env.DATABASE_URL || '',
  mongooseOptions: {
    maxPoolSize: 5,                    // Maximum 5 connexions simultanées
    minPoolSize: 1,                    // Garde 1 connexion toujours ouverte
    serverSelectionTimeoutMS: 5000,    // Timeout si MongoDB ne répond pas en 5s
    socketTimeoutMS: 45000,            // Ferme les sockets inactifs après 45s
  },
}),
```

---

## Problème 9 — CORS ouvert sur toutes les routes API

**Fichiers :** Les 5 routes API dans `src/app/api/coaching/`
**Lignes :** 4–8 dans chaque fichier
**Score de criticité : 🟠 7/10**

---

### 📖 Explication simple (pour un junior)

**CORS** (Cross-Origin Resource Sharing) est une règle de sécurité des navigateurs qui dit : "Ce site web a-t-il le droit d'appeler cette API ?"

Avec `Access-Control-Allow-Origin: *`, tu dis : **"Tout le monde, depuis n'importe quel site web, peut appeler mes APIs"**.

Cela veut dire qu'un site malveillant (ex: `pirate.com`) peut appeler `/api/coaching/send-message` en se faisant passer pour un utilisateur de ton application, si cet utilisateur visite `pirate.com` en étant connecté à ton site.

```typescript
// Présent dans les 5 routes — exemple start-session/route.ts:4–8
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',    // ← N'importe quel domaine peut appeler
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}
```

---

### ⚠️ Effet sur l'application et la scalabilité

**Sécurité :**
- Attaques CSRF (Cross-Site Request Forgery) possibles
- Les données de coaching (privées, sensibles) peuvent être lues par des tiers
- Un bot peut automatiquement appeler tes APIs depuis n'importe où

**Scalabilité :**
- En production, des scrapers ou bots peuvent bombarder tes APIs sans restriction
- Sans limitation par domaine, impossible de détecter les appels suspects par origine

---

### 🔧 Correction

Remplace le `*` par la liste des domaines autorisés :

```typescript
// Crée un fichier src/lib/cors.ts
const ALLOWED_ORIGINS = [
  'http://localhost:3000',               // Développement local
  'https://ton-domaine-production.com',  // Production (à adapter)
]

export function getCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get('origin') || ''
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',    // Important pour les caches intermédiaires
  }
}
```

Puis dans chaque route, remplace `corsHeaders` par :

```typescript
// Avant (dans toutes les routes) :
import { getCorsHeaders } from '@/lib/cors'

export async function POST(req: Request) {
  const corsHeaders = getCorsHeaders(req)   // ← dynamique selon l'origine
  // ... reste du code inchangé
}
```

---

## Problème 10 — Accès public aux médias sans authentification

**Fichier :** [src/collections/Media.ts:5–7](src/collections/Media.ts#L5)
**Score de criticité : 🟠 7/10**

---

### 📖 Explication simple (pour un junior)

Imagine que tu ranges tous les documents confidentiels de tes étudiants (photos de profil, fichiers audio de sessions, PDFs) dans un tiroir. Puis tu laisses ce tiroir ouvert, avec une pancarte : **"Accessible sans mot de passe, pour tout le monde sur internet"**.

```typescript
// src/collections/Media.ts:5–7
access: {
  read: () => true,    // ← true = tout le monde, sans connexion, sans vérification
},
```

N'importe qui connaissant ou devinant l'URL d'un fichier peut le télécharger. Pire : si un attaquant connaît le pattern des URLs Payload (ex: `/media/audio-session-123.mp3`), il peut énumérer tous les fichiers.

---

### ⚠️ Effet sur l'application et la scalabilité

**RGPD / légal :**
- Les enregistrements audio de sessions de coaching sont des données personnelles sensibles
- Les rendre publics est potentiellement illégal selon le RGPD (Article 9 — données sensibles)

**Sécurité :**
- Un concurrent ou attaquant peut télécharger tout le contenu pédagogique de ta plateforme

**Disque :**
- Des bots peuvent indexer et télécharger tous tes médias en boucle, générant une charge serveur inutile

---

### 🔧 Correction

Déjà présentée dans le Problème 3 ci-dessus. Résumé :

```typescript
// src/collections/Media.ts
access: {
  read:   ({ req }) => !!req.user,   // Doit être connecté pour lire
  create: ({ req }) => !!req.user,   // Doit être connecté pour uploader
},
```

---

---

# PROBLÈMES MOYENS 🟡

---

## Problème 11 — Stream de réponse Groq non fermé en cas d'erreur

**Fichier :** [src/app/api/coaching/smart-reply/route.ts:59–68](src/app/api/coaching/smart-reply/route.ts#L59)
**Score de criticité : 🟡 5/10**

---

### 📖 Explication simple (pour un junior)

Quand ton application appelle l'API Groq, elle ouvre une sorte de **tuyau de communication** (un stream) pour recevoir la réponse. Quand la réponse est une erreur, tu lis le contenu de l'erreur (`.json()`), puis tu retournes immédiatement sans **fermer proprement le tuyau**.

C'est comme ouvrir un robinet, en prendre un verre, et partir sans fermer le robinet. Le tuyau reste "actif" en mémoire jusqu'à ce que Node.js le nettoie automatiquement — ce qui peut prendre un moment.

```typescript
// smart-reply/route.ts:59–68
const groqData = await groqResponse.json()    // ← Lit le contenu (robinet ouvert)

if (!groqResponse.ok) {
  console.error('Erreur Groq:', groqData)
  return Response.json(...)                   // ← On part sans fermer le robinet
  // groqResponse jamais .cancel() ou détruit explicitement
}
```

---

### ⚠️ Effet sur l'application et la scalabilité

**Mémoire :**
- Chaque requête en erreur laisse un objet `Response` en mémoire jusqu'au prochain cycle GC
- Avec de nombreuses erreurs Groq (comme maintenant à cause du Problème 2), la mémoire RAM de Node.js croît lentement
- Sur un serveur avec 2 Go de RAM et 100 erreurs/minute, cela peut saturer la mémoire en quelques heures

---

### 🔧 Correction

```typescript
// smart-reply/route.ts — version corrigée
const groqResponse = await fetch('https://api.groq.com/...', { ... })

if (!groqResponse.ok) {
  // Lire le texte d'erreur (limité à 500 chars pour ne pas logger trop)
  const errorText = await groqResponse.text()
  console.error(`Erreur Groq [${groqResponse.status}]: ${errorText.slice(0, 500)}`)

  // Le stream est maintenant complètement consommé → pas de fuite
  return Response.json(
    { error: 'Service IA indisponible.' },
    { status: 503, headers: corsHeaders },
  )
}

// Seulement ici on parse le JSON (réponse OK garantie)
const groqData = await groqResponse.json()
```

---

## Problème 12 — Pas de gestionnaire SIGTERM

**Fichier :** Aucun fichier ne gère les signaux de fermeture
**Score de criticité : 🟡 5/10**

---

### 📖 Explication simple (pour un junior)

Quand tu fais `Ctrl+C` pour arrêter `npm run dev`, Windows envoie un signal au processus Node.js : **"Hey, il est temps de t'arrêter"** (signal SIGINT).

Sans gestionnaire de ce signal, Node.js s'arrête **brutalement**, sans prendre le temps de :
- Dire à MongoDB "je me déconnecte"
- Finir les requêtes en cours
- Fermer proprement les fichiers ouverts

Du côté MongoDB, la connexion reste "en vie" pendant environ 10 minutes avant que MongoDB réalise que le client est parti. Pendant ce temps, les ressources sont gaspillées.

En développement, tu fais peut-être 20–30 `Ctrl+C` par jour. Ça fait 20–30 connexions fantômes qui traînent.

---

### ⚠️ Effet sur l'application et la scalabilité

**Mémoire côté MongoDB :**
- Chaque connexion fantôme consomme ~1 Mo de RAM côté MongoDB
- Sur un serveur MongoDB partagé, cela peut cumuler rapidement

**Stabilité :**
- En production, lors des déploiements, les anciennes instances peuvent laisser des connexions ouvertes qui bloquent les nouvelles

---

### 🔧 Correction

Crée un nouveau fichier [src/lib/shutdown.ts](src/lib/shutdown.ts) :

```typescript
// src/lib/shutdown.ts
import { getPayload } from 'payload'
import config from '@payload-config'

let arretEnCours = false

async function fermerGracieusement(signal: string): Promise<void> {
  // Évite d'exécuter deux fois si plusieurs signaux arrivent
  if (arretEnCours) return
  arretEnCours = true

  console.log(`\n[Arrêt] Signal ${signal} reçu — fermeture des connexions...`)

  try {
    const payload = await getPayload({ config })
    await payload.db.destroy()    // Ferme proprement le pool MongoDB
    console.log('[Arrêt] Connexions MongoDB fermées proprement.')
  } catch (erreur) {
    console.error('[Arrêt] Erreur lors de la fermeture :', erreur)
  }

  process.exit(0)
}

// Écoute les signaux d'arrêt
process.on('SIGTERM', () => fermerGracieusement('SIGTERM'))   // Docker stop, kill
process.on('SIGINT',  () => fermerGracieusement('SIGINT'))    // Ctrl+C
```

Puis importe ce fichier dans ton point d'entrée principal (ou dans `src/payload.config.ts`) :

```typescript
// En bas de src/payload.config.ts
import './lib/shutdown'    // Active les gestionnaires de signal
```

---

## Problème 13 — Requête `messages` sans index MongoDB

**Fichier :** [src/app/api/coaching/session/\[sessionId\]/messages/route.ts:36–45](src/app/api/coaching/session/[sessionId]/messages/route.ts#L36)
**Score de criticité : 🟡 6/10**

---

### 📖 Explication simple (pour un junior)

Imagine que tu cherches le numéro de téléphone de "Dupont" dans un annuaire téléphonique. S'il est **trié par nom de famille**, tu l'ouvres directement à la lettre D → 2 secondes.

S'il n'est **pas du tout trié**, tu dois lire chaque page du début à la fin → 2 heures.

Un **index MongoDB** c'est pareil : c'est un tri préparé à l'avance pour une recherche spécifique.

Ta requête cherche tous les messages d'une `session` triés par `createdAt`. Mais il n'existe aucun index sur `(session, createdAt)` dans la collection `messages`. MongoDB doit donc **parcourir TOUS les documents** de la collection pour trouver ceux de la bonne session, puis les trier.

```typescript
// messages/route.ts:36–45 — requête exécutée à chaque ouverture de chat
const messages = await payload.find({
  collection: 'messages',
  where: {
    session: { equals: sessionId },    // ← Pas d'index sur ce champ
  },
  sort: 'createdAt',                   // ← Tri en mémoire, sans index
  limit: 100,
})
```

---

### ⚠️ Effet sur l'application et la scalabilité

**Performance :**

| Nombre de messages dans la collection | Temps de requête sans index | Temps avec index |
|---------------------------------------|----------------------------|-----------------|
| 1 000 | ~5 ms | ~1 ms |
| 100 000 | ~500 ms | ~2 ms |
| 1 000 000 | ~5 000 ms (5s !) | ~3 ms |

**Mémoire MongoDB :**
- Sans index, MongoDB doit charger tous les documents en mémoire pour les trier
- Avec 100 000 messages, ça peut allouer des centaines de Mo de RAM pour chaque requête

---

### 🔧 Correction

Crée les index via le script MongoDB (voir aussi Problème 7) :

```javascript
// scripts/create-indexes.js
use('partie_finale');

// Index composé pour la requête la plus fréquente
db.messages.createIndex(
  { session: 1, createdAt: 1 },
  {
    name: 'messages_session_date_idx',
    background: true    // Crée l'index sans bloquer la base
  }
);

// Index pour recherche par session uniquement (pour d'éventuelles suppressions)
db.messages.createIndex(
  { session: 1 },
  { name: 'messages_session_idx', background: true }
);

print('Index créés.');
```

---

## Problème 14 — Sessions jamais fermées

**Fichier :** [src/collections/CoachingSessions.ts:70–73](src/collections/CoachingSessions.ts#L70)
**Score de criticité : 🟡 4/10**

---

### 📖 Explication simple (pour un junior)

Chaque fois qu'un étudiant commence une session de coaching, un document est créé dans MongoDB. La session a un champ `status` (`open` ou `closed`) et un champ `endedAt` (date de fin) — mais `endedAt` n'est pas obligatoire et il n'y a **aucune API pour fermer une session**.

Résultat : toutes les sessions restent en statut `open` pour toujours. Les messages continuent de s'y rattacher même après que l'étudiant soit parti.

```typescript
// CoachingSessions.ts:70–73
{
  name: 'endedAt',
  type: 'date',
  label: 'Fin',
  // required: false — optionnel, jamais rempli automatiquement
}
// Il n'y a aucune route POST /api/coaching/close-session
```

---

### ⚠️ Effet sur l'application et la scalabilité

- Les messages s'accumulent sur des sessions "ouvertes" qui ne le sont plus vraiment
- Impossible de faire des statistiques fiables (durée moyenne de session, sessions actives, etc.)
- En production : impossible de savoir combien d'utilisateurs sont vraiment actifs

---

### 🔧 Correction

Crée une nouvelle route API pour fermer les sessions :

**Nouveau fichier :** `src/app/api/coaching/close-session/route.ts`

```typescript
// src/app/api/coaching/close-session/route.ts
import { getPayload } from 'payload'
import config from '@payload-config'
import { getCorsHeaders } from '@/lib/cors'

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: getCorsHeaders(req) })
}

export async function POST(req: Request) {
  const corsHeaders = getCorsHeaders(req)
  try {
    const body = await req.json()
    const { sessionId } = body

    if (!sessionId) {
      return Response.json(
        { error: 'sessionId est obligatoire.' },
        { status: 400, headers: corsHeaders },
      )
    }

    const payload = await getPayload({ config })

    const sessionMiseAJour = await payload.update({
      collection: 'coaching-sessions',
      id: sessionId,
      data: {
        status: 'closed',
        endedAt: new Date().toISOString(),
      },
    })

    return Response.json(
      { message: 'Session fermée avec succès.', session: sessionMiseAJour },
      { status: 200, headers: corsHeaders },
    )
  } catch (error) {
    console.error('Erreur close-session:', error)
    return Response.json(
      { error: 'Erreur serveur lors de la fermeture de la session.' },
      { status: 500, headers: corsHeaders },
    )
  }
}
```

---

---

# PROBLÈMES FAIBLES 🔵

---

## Problème 15 — `console.error()` non structuré

**Fichiers :** Les 5 routes API (6 appels `console.error` au total)
**Score de criticité : 🔵 3/10**

---

### 📖 Explication simple (pour un junior)

`console.error()` c'est comme crier "IL Y A UNE ERREUR !" dans une pièce bondée sans dire :
- Qui a crié
- À quelle heure
- Quel était le problème exact
- Pour quelle session / quel utilisateur

Un log structuré ressemble à :
```json
{"level":"error","time":"2026-04-09T14:23:11Z","route":"smart-reply","sessionId":"abc123","err":"Model not found"}
```

Un `console.error()` ressemble à :
```
Erreur smart-reply: Error: Model not found at Object.<anonymous> (route.ts:43:12) ...
```

Le premier est parseable par des outils de monitoring. Le second n'est utile que si tu lis le terminal en direct.

---

### ⚠️ Effet sur l'application et la scalabilité

- Impossible de centraliser les logs (Datadog, Grafana, etc.) sans format structuré
- Impossible de filtrer "toutes les erreurs pour la session X"
- En production avec des milliers d'erreurs par heure, le terminal est illisible

---

### 🔧 Correction

`pino` est **déjà installé** dans `node_modules/` (via Payload CMS). Zéro nouvelle dépendance :

**Crée** [src/lib/logger.ts](src/lib/logger.ts) :

```typescript
// src/lib/logger.ts
import pino from 'pino'

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'warn',    // En dev: 'debug', en prod: 'warn'
  ...(process.env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty' } }    // Joli affichage en dev
    : {}),
})
```

**Remplace dans chaque route :**

```typescript
// AVANT
console.error('Erreur start-session:', error)

// APRÈS — avec contexte utile
import { logger } from '@/lib/logger'

logger.error(
  { err: error, route: 'start-session', studentId, mode },
  'Erreur lors de la création de session'
)
```

---

## Problème 16 — `--no-deprecation` masque les avertissements Node.js

**Fichier :** [package.json:7–12](package.json#L7)
**Score de criticité : 🔵 1/10**

---

### 📖 Explication simple (pour un junior)

Node.js affiche des **avertissements de dépréciation** quand tu utilises des fonctions qui vont bientôt être supprimées. C'est comme un message sur ton tableau de bord de voiture : "Révision dans 500 km". Tu peux l'ignorer un moment, mais c'est utile de le voir.

```json
// package.json:7–12
"dev": "cross-env NODE_OPTIONS=--no-deprecation next dev"
//                              ↑ Supprime TOUS les avertissements Node.js
```

Avec `--no-deprecation`, ces avertissements sont complètement silencieux. Tu ne sais pas si une bibliothèque que tu utilises est en train de devenir obsolète.

---

### 🔧 Correction

```json
// package.json — simplement retirer le flag
"scripts": {
  "dev": "next dev",
  "build": "next build"
}
```

Si des avertissements de dépréciation apparaissent après le retrait, note-les et mets à jour les bibliothèques concernées. Ne pas les voir ne les fait pas disparaître.

---

---

# Plan de Correction Priorisé

## Résumé de tous les problèmes

| # | Problème | Fichier | Score | Effort |
|---|---------|---------|-------|--------|
| 1 | `mongod.log` sans rotation | `mongod.cfg` (à créer) | 🔴 10/10 | 15 min |
| 2 | Mauvais modèle Groq | [smart-reply/route.ts:43](src/app/api/coaching/smart-reply/route.ts#L43) | 🔴 9/10 | 2 min |
| 3 | Media sans limite ni auth | [Media.ts](src/collections/Media.ts) | 🔴 9/10 | 20 min |
| 4 | FTDC MongoDB écrit chaque seconde | `mongod.cfg` | 🟠 8/10 | 10 min |
| 5 | Cache Turbopack non borné | `.next/` + `package.json` | 🟠 8/10 | 5 min |
| 6 | pnpm store 4,3 Go | Terminal | 🟠 7/10 | 5 min |
| 7 | Messages sans TTL ni maxLength | [Messages.ts](src/collections/Messages.ts) + script | 🟠 8/10 | 30 min |
| 8 | `getPayload()` par requête | [payload.config.ts](src/payload.config.ts) | 🟠 7/10 | 10 min |
| 9 | CORS ouvert `*` | Toutes les routes | 🟠 7/10 | 20 min |
| 10 | Médias publics sans auth | [Media.ts](src/collections/Media.ts) | 🟠 7/10 | (inclus P3) |
| 11 | Stream Groq non fermé | [smart-reply/route.ts:59](src/app/api/coaching/smart-reply/route.ts#L59) | 🟡 5/10 | 10 min |
| 12 | Pas de gestionnaire SIGTERM | `src/lib/shutdown.ts` (à créer) | 🟡 5/10 | 15 min |
| 13 | Pas d'index sur `messages` | Script MongoDB | 🟡 6/10 | 10 min |
| 14 | Sessions jamais fermées | Route à créer | 🟡 4/10 | 20 min |
| 15 | `console.error()` non structuré | Toutes les routes | 🔵 3/10 | 45 min |
| 16 | `--no-deprecation` | [package.json](package.json) | 🔵 1/10 | 1 min |

---

## Ordre d'exécution recommandé

### Aujourd'hui — Arrêter l'hémorragie (1h30 max)

```powershell
# 1. Libérer de l'espace maintenant (30 secondes)
Remove-Item -Recurse -Force "C:\Users\msi\Desktop\partie_finale\.next"
pnpm store prune

# 2. Corriger le modèle Groq (2 minutes)
# Édite smart-reply/route.ts ligne 43 :
# 'openai/gpt-oss-20b' → 'llama-3.3-70b-versatile'

# 3. Configurer MongoDB (15 minutes)
# Crée mongod.cfg avec rotation + verbosité réduite
# Vide mongod.log

# 4. Vider diagnostic.data (5 minutes)
Stop-Service MongoDB
Remove-Item "C:\Program Files\MongoDB\Server\8.0\data\diagnostic.data\*" -Force
Start-Service MongoDB
```

### Cette semaine — Sécuriser l'application

- [ ] Problème 3 — Limiter les uploads (Media.ts)
- [ ] Problème 7 — Ajouter maxLength sur messages + créer les index MongoDB
- [ ] Problème 9 — Restreindre CORS à ton domaine
- [ ] Problème 8 — Ajouter `maxPoolSize` dans payload.config.ts
- [ ] Problème 13 — Créer l'index composé `(session, createdAt)`

### Ce mois — Améliorer la robustesse

- [ ] Problème 11 — Corriger le stream Groq
- [ ] Problème 12 — Ajouter le gestionnaire SIGTERM
- [ ] Problème 14 — Créer la route `close-session`
- [ ] Problème 15 — Remplacer `console.error` par `pino`
- [ ] Problème 16 — Retirer `--no-deprecation`

---

## Espace récupérable immédiatement

```
Suppression de .next/                 →  + 334 Mo libérés
pnpm store prune                      →  + ~1–2 Go libérés (estimation)
Vidage de mongod.log                  →  + 41 Mo libérés
Vidage de diagnostic.data/            →  + 255 Mo libérés
─────────────────────────────────────────────────────────
TOTAL RÉCUPÉRABLE IMMÉDIATEMENT       →  ~1,6 – 2,6 Go
```

---

*Rapport généré le : 2026-04-09*
*Corrigé pour refléter l'exécution directe via `npm run dev` sur Windows 11 (sans Docker)*
*Toutes les tailles de fichiers sont issues de mesures réelles effectuées pendant cette analyse*
